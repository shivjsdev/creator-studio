import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { google } from 'googleapis';
import { loadMasterLog, saveMasterLog, PLATFORM_KEYS, ROOT_DIR } from './master-store.mjs';
import { getAccountCredentials } from './accounts-store.mjs';
import { collectStudioStatus } from './status.mjs';

function parseArgs(argv) {
  const args = { id: null, dryRun: false, account: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--id' && argv[i + 1]) args.id = argv[++i];
    if (argv[i] === '--account' && argv[i + 1]) args.account = argv[++i];
    if (argv[i] === '--dry-run') args.dryRun = true;
  }
  return args;
}

async function fetchYouTubeStats(videoId, creds) {
  const { clientId: YOUTUBE_CLIENT_ID, clientSecret: YOUTUBE_CLIENT_SECRET, refreshToken: YOUTUBE_REFRESH_TOKEN } = creds.youtube;
  if (!YOUTUBE_CLIENT_ID || !YOUTUBE_CLIENT_SECRET || !YOUTUBE_REFRESH_TOKEN) {
    return { skipped: `Missing YouTube credentials for account "${creds.account.name}"` };
  }
  const auth = new google.auth.OAuth2(YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET);
  auth.setCredentials({ refresh_token: YOUTUBE_REFRESH_TOKEN });
  const youtube = google.youtube({ version: 'v3', auth });
  const res = await youtube.videos.list({ part: ['statistics'], id: [videoId] });
  const stats = res.data.items?.[0]?.statistics;
  if (!stats) return { skipped: `No statistics returned for video ${videoId}` };
  return {
    views: Number(stats.viewCount || 0),
    likes: Number(stats.likeCount || 0),
    comments: Number(stats.commentCount || 0),
    source: 'api',
    updatedAt: new Date().toISOString()
  };
}

async function fetchInstagramStats(mediaId, creds) {
  const { accessToken: IG_ACCESS_TOKEN } = creds.instagram;
  if (!IG_ACCESS_TOKEN) return { skipped: `Missing Instagram accessToken for account "${creds.account.name}"` };

  // Meta Graph API v21+ transitioned Reels `plays` to `views`; try `views` first and fall back to `plays`.
  const metricSets = [
    'views,likes,comments,shares,ig_reels_avg_watch_time',
    'plays,likes,comments,shares,ig_reels_avg_watch_time'
  ];

  let json = null;
  for (const metricList of metricSets) {
    const url = `https://graph.facebook.com/v21.0/${mediaId}/insights?metric=${metricList}&access_token=${encodeURIComponent(IG_ACCESS_TOKEN)}`;
    const res = await fetch(url);
    json = await res.json();
    if (!json.error) break;
  }

  if (json?.error) return { error: `IG API: ${json.error.message}` };
  const metrics = {};
  for (const item of json?.data || []) {
    metrics[item.name] = item.values?.[0]?.value ?? 0;
  }
  return {
    views: Number(metrics.views ?? metrics.plays ?? 0),
    likes: Number(metrics.likes || 0),
    comments: Number(metrics.comments || 0),
    shares: Number(metrics.shares || 0),
    avgWatchSec: metrics.ig_reels_avg_watch_time ? Number((metrics.ig_reels_avg_watch_time / 1000).toFixed(2)) : undefined,
    source: 'api',
    updatedAt: new Date().toISOString()
  };
}

async function fetchFacebookStats(videoId, creds) {
  const { pageAccessToken: FB_PAGE_ACCESS_TOKEN } = creds.facebook;
  if (!FB_PAGE_ACCESS_TOKEN) return { skipped: `Missing Facebook pageAccessToken for account "${creds.account.name}"` };
  const url = `https://graph.facebook.com/v21.0/${videoId}/video_insights?metric=blue_reels_play_count,post_video_avg_time_watched&access_token=${encodeURIComponent(FB_PAGE_ACCESS_TOKEN)}`;
  const res = await fetch(url);
  const json = await res.json();
  if (json.error) return { error: `FB API: ${json.error.message}` };
  const metrics = {};
  for (const item of json.data || []) {
    metrics[item.name] = item.values?.[0]?.value ?? 0;
  }
  return {
    views: Number(metrics.blue_reels_play_count || 0),
    likes: 0,
    comments: 0,
    avgWatchSec: metrics.post_video_avg_time_watched ? Number((metrics.post_video_avg_time_watched / 1000).toFixed(2)) : undefined,
    source: 'api',
    updatedAt: new Date().toISOString()
  };
}

async function fetchPlatformStats(key, uploadId, creds) {
  if (key === 'youtube_shorts') return fetchYouTubeStats(uploadId, creds);
  if (key === 'instagram_reels') return fetchInstagramStats(uploadId, creds);
  if (key === 'facebook_reels') return fetchFacebookStats(uploadId, creds);
  return { skipped: 'TikTok requires manual entry or Display API video.list approval' };
}

/** @param {{ id?: string | null, dryRun?: boolean, account?: string | null }} [opts] */
export async function fetchAnalyticsForEntries({ id = null, dryRun = false, account = null } = {}) {
  const creds = getAccountCredentials(account);
  const master = loadMasterLog();
  const studio = collectStudioStatus(ROOT_DIR);
  const report = [];
  const fetchedKeys = new Set();

  // 1. Fetch for entries in data/master-content-log.json
  const targets = id ? master.entries.filter((e) => e.id === id) : master.entries;
  for (const entry of targets) {
    for (const key of PLATFORM_KEYS) {
      const p = entry.platforms?.[key];
      const uploadId = p?.upload?.id;
      if (!uploadId) continue;

      const dedupeKey = `${key}:${uploadId}`;
      fetchedKeys.add(dedupeKey);

      if (dryRun) {
        report.push({ entryId: entry.id, platform: key, status: 'dry-run', uploadId });
        continue;
      }

      try {
        const result = await fetchPlatformStats(key, uploadId, creds);
        if (result.skipped) {
          report.push({ entryId: entry.id, platform: key, uploadId, status: 'skipped', reason: result.skipped });
        } else if (result.error) {
          report.push({ entryId: entry.id, platform: key, uploadId, status: 'error', reason: result.error });
        } else {
          p.analytics = { ...(p.analytics || {}), ...result };
          report.push({ entryId: entry.id, platform: key, uploadId, status: 'updated', analytics: p.analytics });
        }
      } catch (err) {
        report.push({ entryId: entry.id, platform: key, uploadId, status: 'error', reason: err.message });
      }
    }
  }

  // 2. Also fetch for standalone runs in output/**/meta.json that have upload IDs not already fetched via master log
  for (const run of studio.runs) {
    if (id && run.id !== id && run.folderName !== id) continue;
    const metaPath = path.resolve(ROOT_DIR, run.outputDir, 'meta.json');
    let meta = null;
    let metaDirty = false;

    for (const key of PLATFORM_KEYS) {
      const rp = run.platforms?.[key];
      const uploadId = rp?.id;
      if (!uploadId) continue;

      const dedupeKey = `${key}:${uploadId}`;
      if (fetchedKeys.has(dedupeKey)) continue;
      fetchedKeys.add(dedupeKey);

      if (dryRun) {
        report.push({ entryId: run.folderName, platform: key, status: 'dry-run', uploadId });
        continue;
      }

      try {
        const result = await fetchPlatformStats(key, uploadId, creds);
        if (result.skipped) {
          report.push({ entryId: run.folderName, platform: key, uploadId, status: 'skipped', reason: result.skipped });
        } else if (result.error) {
          report.push({ entryId: run.folderName, platform: key, uploadId, status: 'error', reason: result.error });
        } else {
          if (!meta && fs.existsSync(metaPath)) {
            meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
            meta.analytics = meta.analytics || {};
          }
          if (meta) {
            meta.analytics[key] = { ...(meta.analytics[key] || {}), ...result };
            metaDirty = true;
          }
          report.push({ entryId: run.folderName, platform: key, uploadId, status: 'updated', analytics: result });
        }
      } catch (err) {
        report.push({ entryId: run.folderName, platform: key, uploadId, status: 'error', reason: err.message });
      }
    }

    if (metaDirty && meta && !dryRun) {
      fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
    }
  }

  if (!dryRun) saveMasterLog(master);
  return { report, updatedAt: master.updatedAt };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = parseArgs(process.argv.slice(2));
  fetchAnalyticsForEntries(args)
    .then(({ report }) => {
      if (report.length === 0) {
        console.log('No uploaded video IDs found in master log or output runs yet.');
      } else {
        for (const item of report) console.log(JSON.stringify(item));
      }
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
