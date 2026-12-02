import fs from 'node:fs';
import path from 'node:path';

const SCRIPT_DIR = typeof import.meta.dirname === 'string' ? import.meta.dirname : null;
export const ROOT_DIR = SCRIPT_DIR && !SCRIPT_DIR.includes(`${path.sep}.next`)
  ? path.resolve(SCRIPT_DIR, '..')
  : process.cwd();
export const SIMULATIONS_DIR = process.env.RESONANCE_LOOPS_SIMULATIONS_DIR
  ? path.resolve(process.env.RESONANCE_LOOPS_SIMULATIONS_DIR)
  : path.resolve(ROOT_DIR, '..', 'resonance-loops', 'public', 'simulations');
export const MASTER_LOG_PATH = path.join(ROOT_DIR, 'data', 'master-content-log.json');
export const PLATFORM_KEYS = ['youtube_shorts', 'instagram_reels', 'tiktok', 'facebook_reels'];

export function loadMasterLog() {
  if (!fs.existsSync(MASTER_LOG_PATH)) {
    return {
      version: 1,
      updatedAt: new Date().toISOString(),
      feedbackSummary: {
        totalEntriesWithAnalytics: 0,
        topSimulations: [],
        topGoalModes: [],
        topScales: [],
        topHashtagsByPlatform: { youtube_shorts: [], instagram_reels: [], tiktok: [], facebook_reels: [] },
        notes: []
      },
      entries: []
    };
  }
  return JSON.parse(fs.readFileSync(MASTER_LOG_PATH, 'utf8'));
}

export function recomputeFeedbackSummary(master) {
  const simScores = new Map();
  const modeScores = new Map();
  const scaleScores = new Map();
  const hashtagScores = {
    youtube_shorts: new Map(),
    instagram_reels: new Map(),
    tiktok: new Map(),
    facebook_reels: new Map()
  };

  let entriesWithAnalytics = 0;

  for (const entry of master.entries || []) {
    let entryViews = 0;
    let entryEngagement = 0;
    let hasAny = false;

    for (const key of PLATFORM_KEYS) {
      const p = entry.platforms?.[key];
      const a = p?.analytics;
      if (a && (Number(a.views) > 0 || Number(a.likes) > 0 || Number(a.comments) > 0)) {
        hasAny = true;
        const views = Number(a.views) || 0;
        const likes = Number(a.likes) || 0;
        const comments = Number(a.comments) || 0;
        const score = views + likes * 12 + comments * 25;
        entryViews += views;
        entryEngagement += score;

        for (const tag of p.hashtags || []) {
          hashtagScores[key].set(tag, (hashtagScores[key].get(tag) || 0) + score);
        }
      }
    }

    if (hasAny) {
      entriesWithAnalytics++;
      const sim = entry.simulation || 'unknown';
      const mode = entry.config?.goalMode || 'default';
      const scale = entry.config?.scale || 'pentatonic_major';
      simScores.set(sim, (simScores.get(sim) || 0) + entryEngagement);
      modeScores.set(mode, (modeScores.get(mode) || 0) + entryEngagement);
      scaleScores.set(scale, (scaleScores.get(scale) || 0) + entryEngagement);
    }
  }

  const sortTop = (map, limit = 5) =>
    [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([name, score]) => ({ name, score: Math.round(score) }));

  master.feedbackSummary = {
    totalEntriesWithAnalytics: entriesWithAnalytics,
    topSimulations: sortTop(simScores, 4),
    topGoalModes: sortTop(modeScores, 4),
    topScales: sortTop(scaleScores, 5),
    topHashtagsByPlatform: {
      youtube_shorts: sortTop(hashtagScores.youtube_shorts, 8),
      instagram_reels: sortTop(hashtagScores.instagram_reels, 8),
      tiktok: sortTop(hashtagScores.tiktok, 8),
      facebook_reels: sortTop(hashtagScores.facebook_reels, 8)
    },
    notes: master.feedbackSummary?.notes || [
      'Target <= 17s duration with a clear race or escape winner for high completion rate.'
    ]
  };
  master.updatedAt = new Date().toISOString();
  return master;
}

export function saveMasterLog(master) {
  recomputeFeedbackSummary(master);
  fs.mkdirSync(path.dirname(MASTER_LOG_PATH), { recursive: true });
  fs.writeFileSync(MASTER_LOG_PATH, JSON.stringify(master, null, 2));
  return master;
}
