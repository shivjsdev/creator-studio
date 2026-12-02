import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { google } from 'googleapis';
import { loadMasterLog, saveMasterLog, ROOT_DIR } from './master-store.mjs';
import { getAccountCredentials } from './accounts-store.mjs';
import { parseBestTimeToPost } from './schedule-utils.mjs';

function parseArgs(argv) {
  const args = {
    dir: null,
    platform: 'all',
    account: null,
    dryRun: false,
    force: false,
    schedule: false,
    publishAt: null,
    privacy: 'private',
    simulation: 'orbiting-rings'
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dir' && argv[i + 1]) args.dir = argv[++i];
    if (argv[i] === '--platform' && argv[i + 1]) args.platform = argv[++i];
    if (argv[i] === '--account' && argv[i + 1]) args.account = argv[++i];
    if (argv[i] === '--privacy' && argv[i + 1]) args.privacy = argv[++i];
    if (argv[i] === '--dry-run') args.dryRun = true;
    if (argv[i] === '--force') args.force = true;
    if (argv[i] === '--schedule') args.schedule = true;
    if (argv[i] === '--publish-at' && argv[i + 1]) args.publishAt = argv[++i];
    if (argv[i] === '--simulation' && argv[i + 1]) args.simulation = argv[++i];
  }
  return args;
}

function resolveTargetDir(dirArg, simulation) {
  if (dirArg) return path.resolve(ROOT_DIR, dirArg);
  if (!/^[a-z0-9-]+$/.test(simulation)) throw new Error('Simulation names may contain lowercase letters, numbers, and hyphens.');

  const master = loadMasterLog();
  const latestRendered = [...(master.entries || [])].reverse().find((e) => e.simulation === simulation && e.render?.folder);
  if (latestRendered) {
    const candidate = path.resolve(ROOT_DIR, latestRendered.render.folder);
    if (fs.existsSync(candidate)) return candidate;
  }

  const rootHistory = path.join(ROOT_DIR, 'output', 'history.json');
  if (fs.existsSync(rootHistory)) {
    const history = JSON.parse(fs.readFileSync(rootHistory, 'utf8'));
    const match = [...history].reverse().find((h) => !h.simulation || h.simulation === simulation);
    if (match?.outputDir) return path.resolve(ROOT_DIR, match.outputDir);
  }

  const legacyHistory = path.join(ROOT_DIR, 'output', simulation, 'history.json');
  if (fs.existsSync(legacyHistory)) {
    const history = JSON.parse(fs.readFileSync(legacyHistory, 'utf8'));
    if (history.length > 0) return path.resolve(ROOT_DIR, history[history.length - 1].outputDir);
  }

  throw new Error(`No rendered output found for ${simulation}. Generate a video first.`);
}

async function uploadYouTube(videoPath, meta, { dryRun, privacy, scheduledDate, creds }) {
  const { clientId: YOUTUBE_CLIENT_ID, clientSecret: YOUTUBE_CLIENT_SECRET, refreshToken: YOUTUBE_REFRESH_TOKEN } = creds.youtube;
  if (!YOUTUBE_CLIENT_ID || !YOUTUBE_CLIENT_SECRET || !YOUTUBE_REFRESH_TOKEN) {
    throw new Error(`Missing YouTube credentials for account "${creds.account.name}"`);
  }

  const title = meta.title.slice(0, 95);
  const description = `${meta.caption}\n#Shorts`;
  const useSchedule = scheduledDate && scheduledDate.getTime() > Date.now() + 60_000;
  const publishAt = useSchedule ? scheduledDate.toISOString() : null;
  // YouTube Data API requires privacyStatus='private' when publishAt is set; it goes public automatically at publishAt.
  const effectivePrivacy = publishAt ? 'private' : privacy;

  if (dryRun) {
    console.log(
      `[YouTube Shorts] DRY-RUN OK -> ${path.basename(videoPath)} | title="${title}" | privacy=${effectivePrivacy}${publishAt ? ` | publishAt=${publishAt}` : ''}`
    );
    return { status: 'dry-run', title, ...(publishAt ? { scheduledAt: publishAt } : {}) };
  }

  const auth = new google.auth.OAuth2(YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET);
  auth.setCredentials({ refresh_token: YOUTUBE_REFRESH_TOKEN });
  const youtube = google.youtube({ version: 'v3', auth });

  const statusBody = {
    privacyStatus: effectivePrivacy,
    selfDeclaredMadeForKids: false,
    ...(publishAt ? { publishAt } : {})
  };

  const res = await youtube.videos.insert({
    part: ['snippet', 'status'],
    requestBody: {
      snippet: {
        title,
        description,
        categoryId: '10' // Music
      },
      status: statusBody
    },
    media: {
      body: fs.createReadStream(videoPath)
    }
  });

  if (publishAt) {
    console.log(`[YouTube Shorts] Scheduled! Video ID: ${res.data.id} | publishAt=${publishAt}`);
    return { status: 'scheduled', scheduledAt: publishAt, id: res.data.id, url: `https://youtube.com/shorts/${res.data.id}` };
  }

  console.log(`[YouTube Shorts] Uploaded! Video ID: ${res.data.id}`);
  return { status: 'uploaded', id: res.data.id, url: `https://youtube.com/shorts/${res.data.id}` };
}

async function uploadInstagram(videoPath, meta, { dryRun, scheduledDate, creds }) {
  const { userId: IG_USER_ID, accessToken: IG_ACCESS_TOKEN } = creds.instagram;
  if (!IG_USER_ID || !IG_ACCESS_TOKEN) {
    throw new Error(`Missing Instagram credentials for account "${creds.account.name}"`);
  }

  // Instagram Graph API does not support native scheduled_publish_time.
  // If a future scheduledDate is requested, queue it for the local launchd publisher.
  if (scheduledDate && scheduledDate.getTime() > Date.now() + 60_000) {
    const scheduledIso = scheduledDate.toISOString();
    if (dryRun) {
      console.log(`[Instagram Reels] DRY-RUN QUEUE -> ${path.basename(videoPath)} | scheduledAt=${scheduledIso} (via local publisher)`);
      return { status: 'dry-run', scheduledAt: scheduledIso };
    }
    console.log(`[Instagram Reels] Queued for local publisher at ${scheduledIso} (IG Graph API does not support native scheduling).`);
    return { status: 'queued', scheduledAt: scheduledIso };
  }

  if (dryRun) {
    console.log(`[Instagram Reels] DRY-RUN OK -> ${path.basename(videoPath)} | caption=${meta.caption.length} chars`);
    return { status: 'dry-run' };
  }

  const fileSize = fs.statSync(videoPath).size;
  const videoBuffer = fs.readFileSync(videoPath);

  // 1. Create resumable Reels container
  const createRes = await fetch(`https://graph.facebook.com/v21.0/${IG_USER_ID}/media`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      media_type: 'REELS',
      upload_type: 'resumable',
      caption: meta.caption,
      share_to_feed: true,
      access_token: IG_ACCESS_TOKEN
    })
  });
  const container = await createRes.json();
  if (!container.id || !container.uri) {
    throw new Error(`Instagram container init failed: ${JSON.stringify(container)}`);
  }

  // 2. Upload binary video to rupload.facebook.com
  const uploadRes = await fetch(container.uri, {
    method: 'POST',
    headers: {
      Authorization: `OAuth ${IG_ACCESS_TOKEN}`,
      offset: '0',
      file_size: String(fileSize)
    },
    body: videoBuffer
  });
  const uploadJson = await uploadRes.json();
  if (!uploadRes.ok) {
    throw new Error(`Instagram binary upload failed: ${JSON.stringify(uploadJson)}`);
  }

  // 3. Poll until container status is FINISHED
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const statusRes = await fetch(
      `https://graph.facebook.com/v21.0/${container.id}?fields=status_code&access_token=${IG_ACCESS_TOKEN}`
    );
    const statusJson = await statusRes.json();
    if (statusJson.status_code === 'FINISHED') break;
    if (statusJson.status_code === 'ERROR') {
      throw new Error(`Instagram processing error: ${JSON.stringify(statusJson)}`);
    }
  }

  // 4. Publish Reels container
  const pubRes = await fetch(`https://graph.facebook.com/v21.0/${IG_USER_ID}/media_publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      creation_id: container.id,
      access_token: IG_ACCESS_TOKEN
    })
  });
  const pubJson = await pubRes.json();
  if (!pubJson.id) {
    throw new Error(`Instagram publish failed: ${JSON.stringify(pubJson)}`);
  }

  console.log(`[Instagram Reels] Published! Media ID: ${pubJson.id}`);
  return { status: 'uploaded', id: pubJson.id };
}

async function uploadTikTok(videoPath, meta, { dryRun, privacy, creds }) {
  const { accessToken: TIKTOK_ACCESS_TOKEN } = creds.tiktok;
  if (!TIKTOK_ACCESS_TOKEN) {
    throw new Error(`Missing TikTok accessToken for account "${creds.account.name}"`);
  }

  const privacyLevel = privacy === 'public' ? 'PUBLIC_TO_EVERYONE' : 'SELF_ONLY';
  if (dryRun) {
    console.log(`[TikTok] DRY-RUN OK -> ${path.basename(videoPath)} | privacy=${privacyLevel}`);
    return { status: 'dry-run' };
  }

  const fileSize = fs.statSync(videoPath).size;
  const videoBuffer = fs.readFileSync(videoPath);

  // 1. Initialize direct post upload
  const initRes = await fetch('https://open.tiktokapis.com/v2/post/publish/video/init/', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${TIKTOK_ACCESS_TOKEN}`,
      'Content-Type': 'application/json; charset=UTF-8'
    },
    body: JSON.stringify({
      post_info: {
        title: meta.caption.slice(0, 150),
        privacy_level: privacyLevel,
        disable_duet: false,
        disable_comment: false,
        disable_stitch: false
      },
      source_info: {
        source: 'FILE_UPLOAD',
        video_size: fileSize,
        chunk_size: fileSize,
        total_chunk_count: 1
      }
    })
  });
  const initJson = await initRes.json();
  const uploadUrl = initJson?.data?.upload_url;
  const publishId = initJson?.data?.publish_id;
  if (!uploadUrl) {
    throw new Error(`TikTok init failed: ${JSON.stringify(initJson)}`);
  }

  // 2. Upload MP4 chunk
  const putRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': 'video/mp4',
      'Content-Range': `bytes 0-${fileSize - 1}/${fileSize}`
    },
    body: videoBuffer
  });
  if (!putRes.ok) {
    throw new Error(`TikTok upload failed with HTTP ${putRes.status}: ${await putRes.text()}`);
  }

  console.log(`[TikTok] Uploaded! Publish ID: ${publishId}`);
  return { status: 'uploaded', id: publishId };
}

async function uploadFacebook(videoPath, meta, { dryRun, privacy, scheduledDate, creds }) {
  const { pageId: FB_PAGE_ID, pageAccessToken: FB_PAGE_ACCESS_TOKEN } = creds.facebook;
  if (!FB_PAGE_ID || !FB_PAGE_ACCESS_TOKEN) {
    throw new Error(`Missing Facebook credentials for account "${creds.account.name}"`);
  }

  const nowMs = Date.now();
  const minFbScheduleMs = 10 * 60 * 1000; // Meta requires >= 10 minutes in the future
  const maxFbScheduleMs = 29 * 24 * 60 * 60 * 1000; // Meta allows up to 29 days in the future
  const deltaMs = scheduledDate ? scheduledDate.getTime() - nowMs : -1;
  const useSchedule = Boolean(scheduledDate && deltaMs >= minFbScheduleMs && deltaMs <= maxFbScheduleMs);
  const scheduledUnix = useSchedule ? Math.floor(scheduledDate.getTime() / 1000) : null;
  const scheduledIso = useSchedule ? scheduledDate.toISOString() : null;

  if (scheduledDate && !useSchedule && deltaMs > -Infinity) {
    console.warn(`[Facebook Reels] Requested schedule ${scheduledDate.toISOString()} is outside Meta's 10m..29d window; publishing immediately instead.`);
  }

  const videoState = useSchedule ? 'SCHEDULED' : (privacy === 'public' ? 'PUBLISHED' : 'DRAFT');
  if (dryRun) {
    console.log(
      `[Facebook Reels] DRY-RUN OK -> ${path.basename(videoPath)} | state=${videoState}${scheduledIso ? ` | scheduled_publish_time=${scheduledUnix} (${scheduledIso})` : ''}`
    );
    return { status: 'dry-run', state: videoState, ...(scheduledIso ? { scheduledAt: scheduledIso } : {}) };
  }

  const fileSize = fs.statSync(videoPath).size;
  const videoBuffer = fs.readFileSync(videoPath);

  // 1. Initialize Facebook Reels upload session
  const startRes = await fetch(`https://graph.facebook.com/v21.0/${FB_PAGE_ID}/video_reels`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      upload_phase: 'start',
      access_token: FB_PAGE_ACCESS_TOKEN
    })
  });
  const startJson = await startRes.json();
  if (!startJson.video_id || !startJson.upload_url) {
    throw new Error(`Facebook Reels init failed: ${JSON.stringify(startJson)}`);
  }

  // 2. Upload binary MP4 to rupload.facebook.com
  const uploadRes = await fetch(startJson.upload_url, {
    method: 'POST',
    headers: {
      Authorization: `OAuth ${FB_PAGE_ACCESS_TOKEN}`,
      offset: '0',
      file_size: String(fileSize)
    },
    body: videoBuffer
  });
  const uploadJson = await uploadRes.json();
  if (!uploadRes.ok || !uploadJson.success) {
    throw new Error(`Facebook Reels binary upload failed: ${JSON.stringify(uploadJson)}`);
  }

  // 3. Finish & publish (or schedule / save as draft)
  const finishBody = {
    upload_phase: 'finish',
    video_id: startJson.video_id,
    video_state: videoState,
    description: meta.caption,
    access_token: FB_PAGE_ACCESS_TOKEN,
    ...(useSchedule ? { scheduled_publish_time: scheduledUnix } : {})
  };

  const finishRes = await fetch(`https://graph.facebook.com/v21.0/${FB_PAGE_ID}/video_reels`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(finishBody)
  });
  const finishJson = await finishRes.json();
  if (!finishJson.success) {
    throw new Error(`Facebook Reels finish failed: ${JSON.stringify(finishJson)}`);
  }

  if (useSchedule) {
    console.log(`[Facebook Reels] Scheduled! Video ID: ${startJson.video_id} | scheduledAt=${scheduledIso}`);
    return { status: 'scheduled', scheduledAt: scheduledIso, id: startJson.video_id, state: videoState };
  }

  console.log(`[Facebook Reels] Uploaded! Video ID: ${startJson.video_id} (${videoState})`);
  return { status: 'uploaded', id: startJson.video_id, state: videoState };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const creds = getAccountCredentials(args.account);
  console.log(`[upload] Using account: ${creds.account.name} (${creds.account.id})`);
  const targetDir = resolveTargetDir(args.dir, args.simulation);
  const metaPath = path.join(targetDir, 'meta.json');
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));

  const targets = args.platform === 'all'
    ? ['youtube_shorts', 'instagram_reels', 'tiktok', 'facebook_reels']
    : [args.platform];

  meta.uploads = meta.uploads || {};
  const master = loadMasterLog();
  const masterEntry = meta.entryId ? master.entries.find((e) => e.id === meta.entryId) : null;

  const results = [];

  for (const rawKey of targets) {
    const key =
      rawKey === 'youtube' ? 'youtube_shorts' :
      rawKey === 'instagram' ? 'instagram_reels' :
      rawKey === 'facebook' ? 'facebook_reels' :
      rawKey;

    const relFile = meta.files?.[key];
    if (!relFile) {
      const msg = `File not listed in meta.json for ${key}`;
      console.warn(`Skipping ${key}: ${msg}`);
      results.push({ platform: key, status: 'failed', error: msg });
      continue;
    }

    const videoPath = path.resolve(ROOT_DIR, relFile);
    if (!fs.existsSync(videoPath)) {
      const msg = `Video file missing on disk: ${relFile}`;
      console.warn(`Skipping ${key}: ${msg}`);
      results.push({ platform: key, status: 'failed', error: msg });
      continue;
    }

    const existingStatus = meta.uploads[key]?.status;
    if (!args.dryRun && !args.force && (existingStatus === 'uploaded' || existingStatus === 'scheduled')) {
      console.log(`[${key}] Already ${existingStatus} (id=${meta.uploads[key].id || 'ok'}) — skipping. Pass --force to re-upload.`);
      results.push({
        platform: key,
        status: existingStatus === 'scheduled' ? 'already_scheduled' : 'already_uploaded',
        id: meta.uploads[key].id || null,
        url: meta.uploads[key].url || null,
        scheduledAt: meta.uploads[key].scheduledAt || null
      });
      continue;
    }

    const pMeta = masterEntry?.platforms?.[key];
    const effectiveMeta = pMeta
      ? {
          ...meta,
          title: pMeta.title || meta.title,
          hashtags: pMeta.hashtags?.length ? pMeta.hashtags : meta.hashtags,
          caption: `${pMeta.caption || meta.description}\n\n${(pMeta.hashtags || meta.hashtags || []).join(' ')}`.trim()
        }
      : meta;

    let scheduledDate = null;
    if (args.publishAt) {
      const parsed = new Date(args.publishAt);
      if (Number.isNaN(parsed.getTime())) {
        throw new Error(`Invalid --publish-at timestamp: ${args.publishAt}`);
      }
      scheduledDate = parsed;
    } else if (args.schedule && pMeta?.bestTimeToPost) {
      const dateStr = masterEntry?.date || meta.generatedAt?.slice(0, 10);
      scheduledDate = parseBestTimeToPost(dateStr, pMeta.bestTimeToPost);
    }

    const callOpts = { ...args, scheduledDate, creds };

    try {
      let uploadResult;
      if (key === 'youtube_shorts') {
        uploadResult = await uploadYouTube(videoPath, effectiveMeta, callOpts);
      } else if (key === 'instagram_reels') {
        uploadResult = await uploadInstagram(videoPath, effectiveMeta, callOpts);
      } else if (key === 'tiktok') {
        uploadResult = await uploadTikTok(videoPath, effectiveMeta, callOpts);
      } else if (key === 'facebook_reels') {
        uploadResult = await uploadFacebook(videoPath, effectiveMeta, callOpts);
      } else {
        throw new Error(`Unsupported platform: ${key}`);
      }

      const timestampKey = uploadResult.status === 'queued' ? 'queuedAt' : 'uploadedAt';
      meta.uploads[key] = { ...uploadResult, [timestampKey]: new Date().toISOString() };
      results.push({ platform: key, ...uploadResult });

      if (!args.dryRun) {
        if (masterEntry && masterEntry.platforms?.[key]) {
          masterEntry.platforms[key].upload = { ...meta.uploads[key] };
          if (uploadResult.status === 'uploaded' || uploadResult.status === 'scheduled') {
            masterEntry.status = 'uploaded';
          }
        }
        fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
        if (masterEntry) saveMasterLog(master);
      }
    } catch (err) {
      console.error(`[${key}] Upload failed: ${err.message}`);
      const failRecord = {
        status: 'failed',
        error: err.message,
        failedAt: new Date().toISOString()
      };
      if (!args.dryRun) {
        meta.uploads[key] = failRecord;
        if (masterEntry && masterEntry.platforms?.[key]) {
          masterEntry.platforms[key].upload = failRecord;
        }
        fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2));
        if (masterEntry) saveMasterLog(master);
      }
      results.push({ platform: key, status: 'failed', error: err.message });
    }
  }

  console.log(`UPLOAD_RESULTS_JSON:${JSON.stringify(results)}`);
  if (results.some((r) => r.status === 'failed')) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('Upload error:', err.message);
  process.exit(1);
});
