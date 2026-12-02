import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { loadMasterLog, ROOT_DIR } from './master-store.mjs';
import { getActiveAccount } from './accounts-store.mjs';
import { getTodayInTimeZone } from './schedule-utils.mjs';
import { loadSettings, getEnabledPlatforms, getEnabledSimulations } from './settings-store.mjs';

function parseArgs(argv) {
  const args = {
    date: getTodayInTimeZone('Europe/London'),
    platforms: null,
    account: null,
    privacy: 'public',
    dryRun: false,
    force: false,
    all: false
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--date' && argv[i + 1]) args.date = argv[++i];
    if (argv[i] === '--account' && argv[i + 1]) args.account = argv[++i];
    if (argv[i] === '--platforms' && argv[i + 1]) {
      args.platforms = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    }
    if (argv[i] === '--privacy' && argv[i + 1]) args.privacy = argv[++i];
    if (argv[i] === '--dry-run') args.dryRun = true;
    if (argv[i] === '--force') args.force = true;
    if (argv[i] === '--all') args.all = true;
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
  const enabledSims = new Set(getEnabledSimulations(settings));
  const platforms = args.platforms ?? getEnabledPlatforms({ ...settings, platforms: account.platforms || settings.platforms });

  if (platforms.length === 0) {
    console.log('[upload-scheduled] No social platforms are enabled in data/settings.json.');
    return;
  }

  const master = loadMasterLog();
  const entries = (master.entries || []).filter(
    (e) =>
      e.date === args.date &&
      (args.all || enabledSims.has(e.simulation)) &&
      e.render?.folder &&
      fs.existsSync(path.resolve(ROOT_DIR, e.render.folder))
  );

  if (entries.length === 0) {
    console.log(`[upload-scheduled] No enabled rendered entries found for ${args.date}.`);
    return;
  }

  console.log(
    `[upload-scheduled] Processing ${entries.length} rendered entr${entries.length === 1 ? 'y' : 'ies'} for ${args.date} | platforms=${platforms.join(', ')}${args.dryRun ? ' (DRY-RUN)' : ''}`
  );

  let failures = 0;
  for (const entry of entries) {
    console.log(`\n=== ${entry.id} (${entry.render.folder}) ===`);
    for (const platform of platforms) {
      const cmdArgs = [
        '--dir', entry.render.folder,
        '--platform', platform,
        '--privacy', args.privacy,
        '--schedule'
      ];
      if (args.account) cmdArgs.push('--account', args.account);
      if (args.dryRun) cmdArgs.push('--dry-run');
      if (args.force) cmdArgs.push('--force');

      const code = await runUpload(cmdArgs);
      if (code !== 0) failures += 1;
    }
  }

  console.log(`\n[upload-scheduled] Finished for ${args.date}. Failures: ${failures}`);
  if (failures > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error('[upload-scheduled] Fatal error:', err.message);
  process.exit(1);
});
