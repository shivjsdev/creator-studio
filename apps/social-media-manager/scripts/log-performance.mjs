import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { loadMasterLog, saveMasterLog, PLATFORM_KEYS } from './master-store.mjs';

function parseArgs(argv) {
  const args = { id: null, platform: null, views: null, likes: null, comments: null, avgWatchSec: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--id' && argv[i + 1]) args.id = argv[++i];
    if (argv[i] === '--platform' && argv[i + 1]) args.platform = argv[++i];
    if (argv[i] === '--views' && argv[i + 1]) args.views = Number(argv[++i]);
    if (argv[i] === '--likes' && argv[i + 1]) args.likes = Number(argv[++i]);
    if (argv[i] === '--comments' && argv[i + 1]) args.comments = Number(argv[++i]);
    if (argv[i] === '--avg-watch' && argv[i + 1]) args.avgWatchSec = Number(argv[++i]);
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const master = loadMasterLog();
  if (!master.entries.length) {
    throw new Error('No entries in data/master-content-log.json.');
  }

  const entry = args.id
    ? master.entries.find((e) => e.id === args.id)
    : master.entries[master.entries.length - 1];
  if (!entry) throw new Error(`Entry not found: ${args.id}`);

  if (args.platform && PLATFORM_KEYS.includes(args.platform)) {
    const p = entry.platforms[args.platform] || (entry.platforms[args.platform] = {});
    p.analytics = {
      ...(p.analytics || {}),
      views: args.views ?? p.analytics?.views ?? 0,
      likes: args.likes ?? p.analytics?.likes ?? 0,
      comments: args.comments ?? p.analytics?.comments ?? 0,
      ...(args.avgWatchSec !== null ? { avgWatchSec: args.avgWatchSec } : {}),
      source: 'manual',
      updatedAt: new Date().toISOString()
    };
    saveMasterLog(master);
    console.log(`Saved ${args.platform} analytics for ${entry.id}:`, p.analytics);
    return;
  }

  const rl = readline.createInterface({ input, output });
  try {
    console.log(`\nLogging end-of-day performance for: ${entry.id} (${entry.simulation})`);
    console.log(`Hook: ${entry.hookTitle}\n(Press Enter to skip a platform)\n`);

    for (const key of PLATFORM_KEYS) {
      const p = entry.platforms[key] || (entry.platforms[key] = {});
      const cur = p.analytics || {};
      const viewsRaw = await rl.question(`[${key}] Views (current ${cur.views ?? 0}): `);
      if (!viewsRaw.trim()) continue;
      const likesRaw = await rl.question(`[${key}] Likes (current ${cur.likes ?? 0}): `);
      const commentsRaw = await rl.question(`[${key}] Comments (current ${cur.comments ?? 0}): `);

      p.analytics = {
        ...cur,
        views: Number(viewsRaw) || 0,
        likes: likesRaw.trim() ? Number(likesRaw) || 0 : (cur.likes ?? 0),
        comments: commentsRaw.trim() ? Number(commentsRaw) || 0 : (cur.comments ?? 0),
        source: 'manual',
        updatedAt: new Date().toISOString()
      };
    }
    saveMasterLog(master);
    console.log('\nUpdated data/master-content-log.json and recomputed feedbackSummary.');
  } finally {
    rl.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
