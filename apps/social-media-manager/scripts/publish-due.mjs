import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { loadMasterLog, ROOT_DIR } from './master-store.mjs';
import { getActiveAccount } from './accounts-store.mjs';
import { loadSettings } from './settings-store.mjs';

const MAX_OVERDUE_MS = 36 * 60 * 60 * 1000; // Catch up if Mac slept up to 36h, ignore ancient entries

function parseArgs(argv) {
  const args = { dryRun: false, platform: 'instagram_reels', account: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--dry-run') args.dryRun = true;
    if (argv[i] === '--platform' && argv[i + 1]) args.platform = argv[++i];
    if (argv[i] === '--account' && argv[i + 1]) args.account = argv[++i];
  }
  return args;
}

function runUpload(args) {
  return new Promise((resolve) => {
    const proc = spawn(process.execPath, ['scripts/upload.mjs', ...args], {
      cwd: ROOT_DIR,
      stdio: 'inherit'
    });
    proc.on('close', (code) => resolve(code ?? 1));
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const account = getActiveAccount(args.account);
  const settings = loadSettings(ROOT_DIR);
  if (!account.platforms?.[args.platform] && !settings.platforms?.[args.platform]) {
    if (args.dryRun) {
      console.log(`[publish-due] Platform ${args.platform} is disabled in data/settings.json — skipping.`);
    }
    return;
  }

  const nowMs = Date.now();
  const master = loadMasterLog();

  const due = [];
  for (const entry of master.entries || []) {
    if (!entry.render?.folder) continue;
    if (settings.simulations?.[entry.simulation] === false) continue;
    const p = entry.platforms?.[args.platform];
    if (!p?.upload || p.upload.status !== 'queued' || !p.upload.scheduledAt) continue;

    const scheduledMs = Date.parse(p.upload.scheduledAt);
    if (Number.isNaN(scheduledMs)) continue;
    if (nowMs < scheduledMs) continue;
    if (nowMs - scheduledMs > MAX_OVERDUE_MS) {
      console.warn(`[publish-due] Skipping overdue (>36h) entry ${entry.id} (${p.upload.scheduledAt})`);
      continue;
    }

    const folderPath = path.resolve(ROOT_DIR, entry.render.folder);
    if (!fs.existsSync(folderPath)) {
      console.warn(`[publish-due] Skipping missing folder ${entry.render.folder} for ${entry.id}`);
      continue;
    }

    due.push({ entry, scheduledAt: p.upload.scheduledAt });
  }

  if (due.length === 0) {
    if (args.dryRun) {
      console.log(`[publish-due] ${new Date(nowMs).toISOString()} — No queued ${args.platform} videos due right now.`);
    }
    return;
  }

  console.log(
    `[publish-due] ${new Date(nowMs).toISOString()} — Found ${due.length} due ${args.platform} video(s)${args.dryRun ? ' (DRY-RUN)' : ''}.`
  );

  let failures = 0;
  for (const item of due) {
    console.log(`[publish-due] Publishing ${item.entry.id} (scheduledAt=${item.scheduledAt})...`);
    const cmdArgs = [
      '--dir', item.entry.render.folder,
      '--platform', args.platform,
      '--privacy', 'public'
    ];
    if (args.account) cmdArgs.push('--account', args.account);
    if (args.dryRun) cmdArgs.push('--dry-run');

    const code = await runUpload(cmdArgs);
    if (code !== 0) failures += 1;
  }

  if (failures > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error('[publish-due] Fatal error:', err.message);
  process.exit(1);
});
