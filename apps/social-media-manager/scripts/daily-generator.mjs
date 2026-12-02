import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { loadMasterLog, saveMasterLog, ROOT_DIR, SIMULATIONS_DIR } from './master-store.mjs';

const PLATFORMS_PATH = path.join(ROOT_DIR, 'scripts', 'platforms.json');

const PALETTES = ['cyberpunk', 'sunset', 'monochrome', 'matrix'];
const INSTRUMENTS = ['marimba', 'chiptune', 'glass_bell', 'warm_synth', 'harp', 'kalimba', 'celesta', 'rhodes', 'cello', 'music_box'];

function parseArgs(argv) {
  const args = { day: null, maxSeconds: null, seed: null, simulation: 'orbiting-rings', entry: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--day' && argv[i + 1]) args.day = Number(argv[++i]);
    if (argv[i] === '--max-seconds' && argv[i + 1]) args.maxSeconds = Number(argv[++i]);
    if (argv[i] === '--seed' && argv[i + 1]) args.seed = Number(argv[++i]);
    if (argv[i] === '--simulation' && argv[i + 1]) args.simulation = argv[++i];
    if (argv[i] === '--entry' && argv[i + 1]) args.entry = argv[++i];
  }
  return args;
}

function loadHistory(historyPath) {
  if (!fs.existsSync(historyPath)) return [];
  return JSON.parse(fs.readFileSync(historyPath, 'utf8'));
}

function saveHistory(historyPath, history) {
  fs.mkdirSync(path.dirname(historyPath), { recursive: true });
  fs.writeFileSync(historyPath, JSON.stringify(history, null, 2));
}

function hashConfig(obj) {
  return crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex').slice(0, 16);
}

function startStaticServer(simulation) {
  return new Promise((resolve) => {
    const simulationRoot = path.join(SIMULATIONS_DIR, simulation);
    const server = http.createServer((req, res) => {
      const requestPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      const filePath = path.resolve(requestPath === '/' ? simulationRoot : SIMULATIONS_DIR, requestPath === '/' ? 'index.html' : `.${requestPath}`);
      if (filePath !== simulationRoot && !filePath.startsWith(`${simulationRoot}${path.sep}`) && !filePath.startsWith(`${path.join(SIMULATIONS_DIR, 'shared')}${path.sep}`)) {
        res.writeHead(404).end('Not found');
        return;
      }
      if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) { res.writeHead(404).end('Not found'); return; }
      const type = filePath.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8';
      res.writeHead(200, { 'Content-Type': type });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, url: `http://127.0.0.1:${port}/` });
    });
  });
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with code ${code}:\n${stderr.slice(-800)}`));
    });
  });
}

function selectNextSimulation(presets, history, args) {
  const usedHashes = new Set(history.map((h) => h.configHash));
  const usedDays = new Set(history.map((h) => h.day));

  let chosenPreset;
  let isRemix = false;

  if (args.day !== null) {
    chosenPreset = presets.find((p) => p.day === args.day);
    if (!chosenPreset) throw new Error(`Day ${args.day} not found in presets (1..${presets.length}).`);
  } else {
    chosenPreset = presets.find((p) => !usedDays.has(p.day));
    if (!chosenPreset) {
      isRemix = true;
      chosenPreset = presets[history.length % presets.length];
    }
  }

  let seed = args.seed ?? (1000 + history.length * 137 + chosenPreset.day * 31);
  let config = { ...chosenPreset.config };

  if (isRemix) {
    config.palette = PALETTES[(history.length + 1) % PALETTES.length];
    config.instrument = INSTRUMENTS[(history.length + 3) % INSTRUMENTS.length];
  }

  let configHash = hashConfig({ day: chosenPreset.day, seed, config });
  while (usedHashes.has(configHash)) {
    seed += 1;
    configHash = hashConfig({ day: chosenPreset.day, seed, config });
  }

  const dayStr = String(chosenPreset.day).padStart(2, '0');
  const folderName = isRemix
    ? `Run${String(history.length + 1).padStart(3, '0')}_Day${dayStr}_${chosenPreset.slug}_remix`
    : `Day${dayStr}_${chosenPreset.slug}`;

  return {
    day: chosenPreset.day,
    slug: chosenPreset.slug,
    title: chosenPreset.title,
    cta: chosenPreset.cta,
    targetDuration: args.maxSeconds ?? chosenPreset.targetDuration ?? 35,
    seed,
    config,
    configHash,
    isRemix,
    folderName
  };
}

const MIN_DURATION_SEC = 7;
const MAX_DURATION_SEC = 12;

async function calibrateJob(page, job, usedHashes) {
  let seed = job.seed;
  let config = { ...job.config };

  // Try up to 40 fast dry-run iterations (<1s total) to guarantee 15s..30s duration
  for (let attempt = 0; attempt < 40; attempt++) {
    const res = await page.evaluate(
      ({ seed: s, config: c, maxSec }) => window.__SIM_API__.dryRun({ seed: s, config: c, maxSeconds: maxSec }),
      { seed, config, maxSec: MAX_DURATION_SEC }
    );

    const hash = hashConfig({ day: job.day, seed, config });
    const isLongEnough = !res.completed || res.elapsed >= MIN_DURATION_SEC;

    if (isLongEnough && !usedHashes.has(hash)) {
      return { ...job, seed, config, configHash: hash, dryRunResult: res };
    }

    // Finished too early (< 15s): first try a few seeds, then adjust physics/geometry params
    if (attempt < 10) {
      seed += 17;
    } else {
      if (config.ballCount > 1) {
        config.ballCount = Math.max(1, config.ballCount - 1);
      } else if (config.ringCount < 10) {
        config.ringCount += 1;
      }
      if (config.breakMode === 'escape' && config.gapSize > 16) {
        config.gapSize = Math.max(16, Math.round(config.gapSize * 0.88));
      } else if (config.breakMode === 'hits') {
        config.ringHp = (config.ringHp || 18) + 8;
      }
      seed += 31;
    }
  }

  // Fallback: force 15s..30s by switching to Hit-Counter endurance if escape still clears too fast
  config.ballCount = 1;
  config.ringCount = Math.max(config.ringCount, 5);
  config.breakMode = 'hits';
  config.ringHp = 35;
  const fallbackHash = hashConfig({ day: job.day, seed, config });
  return { ...job, seed, config, configHash: fallbackHash, dryRunResult: null };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!/^[a-z0-9-]+$/.test(args.simulation)) throw new Error('Simulation names may contain lowercase letters, numbers, and hyphens.');
  const simulationDir = path.join(SIMULATIONS_DIR, args.simulation);
  const htmlPath = path.join(simulationDir, 'index.html');
  if (!fs.existsSync(htmlPath)) throw new Error(`Simulation not found: ${args.simulation} (expected ${path.relative(ROOT_DIR, htmlPath)}).`);
  const outputDir = path.join(ROOT_DIR, 'output');
  const historyPath = path.join(outputDir, 'history.json');
  const platforms = JSON.parse(fs.readFileSync(PLATFORMS_PATH, 'utf8'));
  const history = loadHistory(historyPath);
  const usedHashes = new Set(history.map((h) => h.configHash));

  const { server, url } = await startStaticServer(args.simulation);
  const browser = await chromium.launch({
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream']
  });

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
    const page = await context.newPage();
    await page.goto(`${url}${args.simulation}/index.html`, { waitUntil: 'networkidle' });

    const master = loadMasterLog();
    let masterEntry = null;
    if (args.entry) {
      masterEntry = master.entries.find((e) => e.id === args.entry);
      if (!masterEntry) throw new Error(`Entry not found in data/master-content-log.json: ${args.entry}`);
    } else {
      masterEntry = master.entries.find((e) => e.simulation === args.simulation && e.status === 'planned') || null;
    }

    let rawJob;
    if (masterEntry) {
      const seed = args.seed ?? masterEntry.seed ?? (1000 + history.length * 137);
      const config = { ...(masterEntry.config || {}) };
      rawJob = {
        entryId: masterEntry.id,
        day: history.length + 1,
        slug: masterEntry.id,
        title: masterEntry.hookTitle || masterEntry.trendTopic || args.simulation,
        cta: masterEntry.cta || '',
        targetDuration: args.maxSeconds ?? MAX_DURATION_SEC,
        seed,
        config,
        configHash: hashConfig({ id: masterEntry.id, seed, config }),
        isRemix: false,
        folderName: masterEntry.id
      };
    } else {
      const presets = await page.evaluate(() => window.__SIM_API__.getDailyPresets());
      if (presets && presets.length > 0) {
        rawJob = selectNextSimulation(presets, history, args);
      } else {
        const def = await page.evaluate(() => window.__SIM_API__.getDefaultSetup());
        const seed = args.seed ?? def.seed ?? (1000 + history.length * 137);
        const slug = `${args.simulation}-${new Date().toISOString().slice(0, 10)}`;
        rawJob = {
          entryId: null,
          day: history.length + 1,
          slug,
          title: def.title || args.simulation,
          cta: def.cta || '',
          targetDuration: args.maxSeconds ?? MAX_DURATION_SEC,
          seed,
          config: { ...(def.config || {}) },
          configHash: hashConfig({ slug, seed, config: def.config }),
          isRemix: false,
          folderName: `${slug}_${seed}`
        };
      }
    }
    const job = await calibrateJob(page, rawJob, usedHashes);
    const maxDuration = args.maxSeconds ? Math.min(MAX_DURATION_SEC, args.maxSeconds) : MAX_DURATION_SEC;

    console.log(
      `[Resonance Loops] Generating ${job.folderName} (seed=${job.seed}, rings=${job.config.ringCount}, balls=${job.config.ballCount}, gap=${job.config.gapSize}°, window=${MIN_DURATION_SEC}-${maxDuration}s)...`
    );

    await page.evaluate((payload) => {
      window.__SIM_API__.loadConfig(payload);
      window.__SIM_API__.startCapture();
    }, { seed: job.seed, title: job.title, config: job.config });

    let completedAt = null;
    while (true) {
      await page.waitForTimeout(400);
      const state = await page.evaluate(() => window.__SIM_API__.getState());
      if (state.completed && completedAt === null && state.elapsed >= MIN_DURATION_SEC) {
        completedAt = state.elapsed;
      }
      if (completedAt !== null && state.elapsed >= Math.min(maxDuration, completedAt + 1.5)) {
        break;
      }
      if (state.elapsed >= maxDuration) {
        break;
      }
    }

    const finalState = await page.evaluate(() => window.__SIM_API__.getState());
    const base64Webm = await page.evaluate(() => window.__SIM_API__.stopCaptureBase64());
    if (!base64Webm) throw new Error('MediaRecorder returned empty video buffer.');

    const dateStr = (masterEntry?.date && /^\d{4}-\d{2}-\d{2}$/.test(masterEntry.date))
      ? masterEntry.date
      : new Date().toISOString().slice(0, 10);
    const jobDir = path.join(ROOT_DIR, 'output', dateStr, args.simulation);
    fs.mkdirSync(jobDir, { recursive: true });
    const masterWebmPath = path.join(jobDir, 'master.webm');
    fs.writeFileSync(masterWebmPath, Buffer.from(base64Webm, 'base64'));

    const exportedFiles = {};
    for (const [platformKey, profile] of Object.entries(platforms)) {
      const outPath = path.join(jobDir, profile.filename);
      const ffArgs = [
        '-y',
        '-i', masterWebmPath,
        '-vf', `scale=${profile.width}:${profile.height}:flags=lanczos`,
        '-r', String(profile.fps),
        '-c:v', 'libx264',
        '-profile:v', 'high',
        '-pix_fmt', 'yuv420p',
        ...(profile.crf !== undefined ? ['-crf', String(profile.crf)] : ['-b:v', profile.videoBitrate]),
        '-maxrate', profile.maxrate,
        '-bufsize', profile.bufsize,
        '-c:a', 'aac',
        '-b:a', profile.audioBitrate,
        '-ar', String(profile.audioRate),
        '-movflags', '+faststart',
        outPath
      ];
      console.log(`  -> Encoding ${profile.label} (${profile.width}x${profile.height} @ ${profile.fps}fps)...`);
      await runFfmpeg(ffArgs);
      exportedFiles[platformKey] = path.relative(ROOT_DIR, outPath);
    }

    fs.unlinkSync(masterWebmPath);

    const hashtags = ['#resonanceloops', '#satisfying', '#physics', '#musicloop', '#generativeart'];
    const description = `${job.title}\n\n${job.cta}`;
    const meta = {
      project: 'resonance-loops',
      entryId: job.entryId || null,
      simulation: args.simulation,
      account: '@resonanceloops',
      generatedAt: new Date().toISOString(),
      day: job.day,
      isRemix: job.isRemix,
      slug: job.slug,
      seed: job.seed,
      configHash: job.configHash,
      title: job.title,
      description,
      hashtags,
      ctaText: job.cta,
      commentPrompt: job.cta,
      caption: `${description}\n\n${hashtags.join(' ')}`,
      stats: finalState,
      config: job.config,
      files: exportedFiles
    };

    fs.writeFileSync(path.join(jobDir, 'meta.json'), JSON.stringify(meta, null, 2));

    if (masterEntry) {
      masterEntry.seed = job.seed;
      masterEntry.config = job.config;
      masterEntry.status = 'rendered';
      masterEntry.render = {
        folder: path.relative(ROOT_DIR, jobDir),
        durationSec: Number((finalState.elapsed || 0).toFixed(2)),
        winner: finalState.winner || null,
        bounceCount: finalState.bounceCount || 0,
        renderedAt: new Date().toISOString(),
        files: exportedFiles
      };
      saveMasterLog(master);
    }

    history.push({
      date: dateStr,
      simulation: args.simulation,
      day: job.day,
      isRemix: job.isRemix,
      slug: job.slug,
      seed: job.seed,
      configHash: job.configHash,
      outputDir: path.relative(ROOT_DIR, jobDir),
      files: exportedFiles
    });
    saveHistory(historyPath, history);

    console.log(`[Resonance Loops] Done! Saved ${Object.keys(exportedFiles).length} platform videos + meta.json to ${path.relative(ROOT_DIR, jobDir)}`);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
