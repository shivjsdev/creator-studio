import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { loadMasterLog, ROOT_DIR, SIMULATIONS_DIR } from './master-store.mjs';
import { loadSettings, getEnabledSimulations } from './settings-store.mjs';

function parseArgs(argv) {
  const args = { date: null, maxSeconds: null, simulation: null, all: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--date' && argv[i + 1]) args.date = argv[++i];
    if (argv[i] === '--max-seconds' && argv[i + 1]) args.maxSeconds = argv[++i];
    if (argv[i] === '--simulation' && argv[i + 1]) args.simulation = argv[++i];
    if (argv[i] === '--all') args.all = true;
  }
  return args;
}

export function discoverSimulations(rootDir = ROOT_DIR) {
  const simsDir = rootDir === ROOT_DIR ? SIMULATIONS_DIR : path.join(rootDir, 'simulations');
  if (!fs.existsSync(simsDir)) return [];
  return fs.readdirSync(simsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== 'shared' && !entry.name.startsWith('.'))
    .filter((entry) => fs.existsSync(path.join(simsDir, entry.name, 'index.html')))
    .map((entry) => entry.name)
    .sort();
}

function runNode(args) {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, args, { cwd: ROOT_DIR, stdio: 'inherit' });
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`node ${args.join(' ')} exited with code ${code}`));
    });
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const master = loadMasterLog();
  const discovered = discoverSimulations(ROOT_DIR);
  const settings = loadSettings(ROOT_DIR);
  const enabledSims = new Set(getEnabledSimulations(settings));
  const targets = args.simulation
    ? [args.simulation]
    : args.all
      ? discovered
      : discovered.filter((sim) => enabledSims.has(sim));

  if (targets.length === 0) {
    console.log('[Resonance Loops] No enabled simulations to generate (check data/settings.json).');
    return;
  }

  for (const sim of targets) {
    const plannedForDate = args.date
      ? master.entries.find((e) => e.simulation === sim && e.status === 'planned' && e.date === args.date)
      : null;
    const plannedAny = master.entries.find((e) => e.simulation === sim && e.status === 'planned');
    const planned = plannedForDate || plannedAny;

    const cmdArgs = ['scripts/daily-generator.mjs', '--simulation', sim];
    if (planned) cmdArgs.push('--entry', planned.id);
    if (args.maxSeconds) cmdArgs.push('--max-seconds', String(args.maxSeconds));

    console.log(`\n=== Running ${sim}${planned ? ` (entry: ${planned.id})` : ''} ===`);
    await runNode(cmdArgs);
  }
  console.log('\n[Resonance Loops] Finished generating all simulations!');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
