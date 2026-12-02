import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { collectStudioStatus } from './status.mjs';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

function parseArgs(argv) {
  const args = { simulation: null, all: false, day: null, maxSeconds: null, seed: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--simulation' && argv[i + 1]) args.simulation = argv[++i];
    if (argv[i] === '--all') args.all = true;
    if (argv[i] === '--day' && argv[i + 1]) args.day = argv[++i];
    if (argv[i] === '--max-seconds' && argv[i + 1]) args.maxSeconds = argv[++i];
    if (argv[i] === '--seed' && argv[i + 1]) args.seed = argv[++i];
  }
  return args;
}

function runNodeScript(scriptPath, scriptArgs) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [scriptPath, ...scriptArgs], {
      cwd: ROOT_DIR,
      stdio: 'inherit'
    });
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${path.basename(scriptPath)} exited with code ${code}`));
    });
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const status = collectStudioStatus(ROOT_DIR);

  const targets = args.all
    ? status.simulations.map((s) => s.id)
    : [args.simulation || 'orbiting-rings'];

  if (targets.length === 0) {
    throw new Error('No simulations found in simulations/.');
  }

  const generatorScript = path.join(ROOT_DIR, 'scripts', 'daily-generator.mjs');

  for (const sim of targets) {
    const cliArgs = ['--simulation', sim];
    if (args.day) cliArgs.push('--day', args.day);
    if (args.maxSeconds) cliArgs.push('--max-seconds', args.maxSeconds);
    if (args.seed) cliArgs.push('--seed', args.seed);

    console.log(`\n[record] Producing 4-platform videos for simulation "${sim}"...`);
    await runNodeScript(generatorScript, cliArgs);
  }

  const updated = collectStudioStatus(ROOT_DIR);
  const outPath = path.join(ROOT_DIR, 'output', 'status.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(updated, null, 2));
  console.log(`\n[record] Updated ${path.relative(ROOT_DIR, outPath)}`);
}

main().catch((err) => {
  console.error('Record error:', err.message);
  process.exit(1);
});
