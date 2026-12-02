import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { chromium } from 'playwright';
import { SIMULATIONS_DIR } from './master-store.mjs';

const args = process.argv.slice(2);
const simulation = args.includes('--simulation') ? args[args.indexOf('--simulation') + 1] : 'orbiting-rings';
if (!simulation || !/^[a-z0-9-]+$/.test(simulation)) throw new Error('Use --simulation <lowercase-name>.');
const htmlPath = path.join(SIMULATIONS_DIR, simulation, 'index.html');
if (!fs.existsSync(htmlPath)) throw new Error(`Simulation not found: ${simulation}`);

function startStaticServer(simulation) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const requestPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      const simulationRoot = path.dirname(htmlPath);
      const filePath = path.resolve(requestPath === '/' ? simulationRoot : SIMULATIONS_DIR, requestPath === '/' ? 'index.html' : `.${requestPath}`);
      const sharedRoot = path.join(SIMULATIONS_DIR, 'shared');
      if (filePath !== simulationRoot && !filePath.startsWith(`${simulationRoot}${path.sep}`) && !filePath.startsWith(`${sharedRoot}${path.sep}`)) { res.writeHead(404).end('Not found'); return; }
      if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) { res.writeHead(404).end('Not found'); return; }
      res.writeHead(200, { 'Content-Type': filePath.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, url: `http://127.0.0.1:${server.address().port}/${simulation}/index.html` });
    });
  });
}

async function main() {
  const { server, url } = await startStaticServer(simulation);
  const browser = await chromium.launch({
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required']
  });
  const errors = [];

  try {
    const page = await browser.newPage();
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });

    await page.goto(url, { waitUntil: 'networkidle' });
    const presets = await page.evaluate(() => (window.__SIM_API__.getDailyPresets ? window.__SIM_API__.getDailyPresets() : []));

    if (presets.length > 0) {
      for (const p of presets) {
        await page.evaluate((preset) => {
          window.__SIM_API__.loadConfig({ seed: 1000 + preset.day, title: preset.title, config: preset.config });
          window.__SIM_API__.start();
        }, p);
        await page.waitForTimeout(120);
        const after = await page.evaluate(() => window.__SIM_API__.getState());
        if (after.elapsed <= 0 || after.ballCount < 1) {
          throw new Error(`Day ${p.day} failed to advance physics: ${JSON.stringify(after)}`);
        }
      }
      if (errors.length > 0) throw new Error(`Browser errors detected:\n${errors.join('\n')}`);
      console.log(`Verified all ${presets.length} presets in ${simulation} with 0 console/page errors.`);
    } else {
      const def = await page.evaluate(() => window.__SIM_API__.getDefaultSetup());
      const modes = ['escape', 'race', 'endless'];
      for (const mode of modes) {
        const cfg = { ...def.config, goalMode: mode };
        const dry = await page.evaluate(({ seed, config }) => window.__SIM_API__.dryRun({ seed, config, maxSeconds: 12 }), { seed: def.seed || 1042, config: cfg });
        if (dry.elapsed <= 0 || dry.ballCount < 1) {
          throw new Error(`Mode ${mode} failed dryRun: ${JSON.stringify(dry)}`);
        }
        await page.evaluate(({ seed, title, config }) => {
          window.__SIM_API__.loadConfig({ seed, title, config });
          window.__SIM_API__.start();
        }, { seed: def.seed || 1042, title: def.title, config: cfg });
        await page.waitForTimeout(150);
        const live = await page.evaluate(() => window.__SIM_API__.getState());
        if (live.elapsed <= 0 || live.ballCount < 1) {
          throw new Error(`Mode ${mode} failed live step: ${JSON.stringify(live)}`);
        }
        console.log(`  [${simulation}] mode=${mode} dryRun: elapsed=${dry.elapsed.toFixed(2)}s completed=${dry.completed} winner=${dry.winner || 'none'} hits=${dry.bounceCount}`);
      }
      if (errors.length > 0) throw new Error(`Browser errors detected:\n${errors.join('\n')}`);
      console.log(`Verified ${modes.length} goal modes in ${simulation} (max 12s) with 0 console/page errors.`);
    }
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
