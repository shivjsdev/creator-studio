import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { loadMasterLog, saveMasterLog, PLATFORM_KEYS, ROOT_DIR } from './master-store.mjs';
import { loadSettings, saveSettings } from './settings-store.mjs';
import { loadAccounts, maskAccountsForClient } from './accounts-store.mjs';
import { collectStudioStatus } from './status.mjs';
import { fetchAnalyticsForEntries } from './fetch-analytics.mjs';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp'
};

// Track active background generation job so the UI can show live progress without HTTP timeouts
const activeJob = {
  running: false,
  id: null,
  type: null,
  date: null,
  simulation: null,
  startedAt: null,
  finishedAt: null,
  exitCode: null,
  error: null,
  logs: []
};

function appendJobLog(line) {
  const cleaned = String(line || '').trim();
  if (!cleaned) return;
  activeJob.logs.push(cleaned);
  if (activeJob.logs.length > 80) {
    activeJob.logs.splice(0, activeJob.logs.length - 80);
  }
}

export function getJobStatus() {
  return { ...activeJob, logs: [...activeJob.logs] };
}

export function startGenerationJob({ date = null, simulation = null, entryId = null } = {}) {
  if (activeJob.running) {
    return { started: false, error: 'A generation job is already running.', job: getJobStatus() };
  }

  let scriptPath;
  let args;
  let type;

  if (simulation) {
    if (!/^[a-z0-9-]+$/.test(simulation)) {
      throw new Error('Invalid simulation name.');
    }
    scriptPath = path.join(ROOT_DIR, 'scripts', 'daily-generator.mjs');
    args = ['--simulation', simulation];
    if (entryId) args.push('--entry', String(entryId));
    type = 'single';
  } else {
    scriptPath = path.join(ROOT_DIR, 'scripts', 'generate-all.mjs');
    args = [];
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      args.push('--date', date);
    }
    type = 'daily-all';
  }

  activeJob.running = true;
  activeJob.id = `job-${Date.now()}`;
  activeJob.type = type;
  activeJob.date = date || new Date().toISOString().slice(0, 10);
  activeJob.simulation = simulation || null;
  activeJob.startedAt = new Date().toISOString();
  activeJob.finishedAt = null;
  activeJob.exitCode = null;
  activeJob.error = null;
  activeJob.logs = [`Starting ${type === 'daily-all' ? 'scheduled daily workflow (all simulations)' : simulation}...`];

  const child = spawn(process.execPath, [scriptPath, ...args], {
    cwd: ROOT_DIR,
    stdio: ['ignore', 'pipe', 'pipe']
  });

  const handleChunk = (chunk) => {
    for (const line of chunk.toString().split(/\r?\n/)) {
      appendJobLog(line);
    }
  };

  child.stdout.on('data', handleChunk);
  child.stderr.on('data', handleChunk);

  child.on('close', (code) => {
    activeJob.running = false;
    activeJob.finishedAt = new Date().toISOString();
    activeJob.exitCode = code;
    if (code !== 0) {
      activeJob.error = activeJob.logs[activeJob.logs.length - 1] || `Exited with code ${code}`;
    } else {
      appendJobLog('Workflow completed successfully.');
      try {
        refreshStatusFile();
      } catch {}
    }
  });

  child.on('error', (err) => {
    activeJob.running = false;
    activeJob.finishedAt = new Date().toISOString();
    activeJob.exitCode = -1;
    activeJob.error = err.message;
    appendJobLog(`Error: ${err.message}`);
  });

  return { started: true, job: getJobStatus() };
}

export function runScriptCapture(scriptPath, args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [scriptPath, ...args], {
      cwd: ROOT_DIR,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('close', (code) => {
      resolve({ code, stdout, stderr });
    });
    child.on('error', (err) => {
      resolve({ code: -1, stdout, stderr: err.message });
    });
  });
}

export function runScript(scriptPath, args) {
  return runScriptCapture(scriptPath, args).then(({ code, stdout, stderr }) => {
    if (code === 0) return { stdout, stderr };
    throw new Error(stderr.trim() || stdout.trim() || `Exited with code ${code}`);
  });
}

export function refreshStatusFile() {
  const status = collectStudioStatus(ROOT_DIR);
  const statusPath = path.join(ROOT_DIR, 'output', 'status.json');
  fs.mkdirSync(path.dirname(statusPath), { recursive: true });
  fs.writeFileSync(statusPath, JSON.stringify(status, null, 2));
  return status;
}

function buildPlatformUrl(key, upload) {
  if (!upload) return null;
  if (upload.url) return upload.url;
  if (key === 'youtube_shorts' && upload.id) {
    return `https://youtube.com/shorts/${upload.id}`;
  }
  return null;
}

export function buildUnifiedDashboardData() {
  const studio = collectStudioStatus(ROOT_DIR);
  const master = loadMasterLog();

  // Index output runs by folderName and outputDir for deduplication with master entries
  const runByFolder = new Map();
  const runByDir = new Map();
  for (const run of studio.runs) {
    runByFolder.set(run.folderName, run);
    runByDir.set(run.outputDir, run);
  }

  const consumedRunDirs = new Set();
  const items = [];

  // 1. Merge master-content-log entries with any matching rendered run on disk
  for (const entry of master.entries || []) {
    const matchedRun =
      (entry.render?.folder && runByDir.get(entry.render.folder)) ||
      runByFolder.get(entry.id) ||
      null;

    if (matchedRun) {
      consumedRunDirs.add(matchedRun.outputDir);
    }

    const platforms = {};
    let producedCount = 0;
    let uploadedCount = 0;
    let totalViews = 0;
    let totalLikes = 0;
    let totalComments = 0;
    let primaryVideo = null;

    for (const key of PLATFORM_KEYS) {
      const mp = entry.platforms?.[key] || {};
      const rp = matchedRun?.platforms?.[key] || null;
      const renderFile = entry.render?.files?.[key] || rp?.file || null;
      let exists = Boolean(rp?.exists);
      if (!exists && renderFile) {
        const abs = path.resolve(ROOT_DIR, renderFile);
        exists = fs.existsSync(abs) && fs.statSync(abs).isFile();
      }
      if (exists) {
        producedCount += 1;
        if (!primaryVideo) primaryVideo = renderFile;
      }

      const uploadObj = mp.upload || (rp?.uploadStatus && rp.uploadStatus !== 'not_uploaded'
        ? { status: rp.uploadStatus, id: rp.id, url: rp.url, scheduledAt: rp.scheduledAt, error: rp.error }
        : null);
      const uploadStatus = uploadObj?.status === 'scheduled'
        ? 'scheduled'
        : uploadObj?.status === 'queued'
          ? 'queued'
          : uploadObj?.status === 'uploaded' || uploadObj?.id
            ? 'uploaded'
            : uploadObj?.status === 'failed' || rp?.uploadStatus === 'failed'
              ? 'failed'
              : rp?.uploadStatus === 'dry-run'
                ? 'dry-run'
                : exists
                  ? 'ready'
                  : 'planned';

      if (uploadStatus === 'uploaded' || uploadStatus === 'scheduled') uploadedCount += 1;

      const analytics = mp.analytics || null;
      if (analytics) {
        totalViews += Number(analytics.views) || 0;
        totalLikes += Number(analytics.likes) || 0;
        totalComments += Number(analytics.comments) || 0;
      }

      platforms[key] = {
        label: rp?.label || key,
        file: exists ? renderFile : null,
        exists,
        title: mp.title || entry.hookTitle || matchedRun?.title || '',
        topic: mp.topic || entry.trendTopic || '',
        caption: mp.caption || matchedRun?.caption || '',
        hashtags: mp.hashtags || matchedRun?.hashtags || [],
        bestTimeToPost: mp.bestTimeToPost || null,
        scheduledAt: uploadObj?.scheduledAt || rp?.scheduledAt || null,
        uploadStatus,
        uploadId: uploadObj?.id || null,
        uploadUrl: buildPlatformUrl(key, uploadObj),
        uploadError: uploadObj?.error || rp?.error || null,
        analytics
      };
    }

    const derivedStatus =
      uploadedCount > 0 ? 'uploaded' : producedCount > 0 ? 'rendered' : (entry.status || 'planned');

    items.push({
      id: entry.id,
      masterEntryId: entry.id,
      date: entry.date || (matchedRun?.generatedAt ? matchedRun.generatedAt.slice(0, 10) : new Date().toISOString().slice(0, 10)),
      timestamp: entry.render?.renderedAt || matchedRun?.generatedAt || `${entry.date}T00:00:00.000Z`,
      simulation: entry.simulation,
      title: entry.hookTitle || matchedRun?.title || entry.id,
      trendTopic: entry.trendTopic || null,
      cta: entry.cta || matchedRun?.ctaText || '',
      status: derivedStatus,
      seed: entry.seed ?? null,
      outputDir: matchedRun?.outputDir || entry.render?.folder || null,
      primaryVideo,
      durationSec: entry.render?.durationSec ?? (matchedRun?.stats?.elapsed ? Number(matchedRun.stats.elapsed.toFixed(1)) : null),
      bounceCount: entry.render?.bounceCount ?? matchedRun?.stats?.bounceCount ?? null,
      winner: entry.render?.winner ?? matchedRun?.stats?.winner ?? null,
      producedCount,
      uploadedCount,
      totalPlatforms: PLATFORM_KEYS.length,
      totals: { views: totalViews, likes: totalLikes, comments: totalComments },
      platforms,
      config: entry.config || null,
      canLogAnalytics: true
    });
  }

  // 2. Include previously generated runs from output/ that aren't in master-content-log.json
  for (const run of studio.runs) {
    if (consumedRunDirs.has(run.outputDir)) continue;

    const platforms = {};
    let primaryVideo = null;
    let totalViews = 0;
    let totalLikes = 0;
    let totalComments = 0;

    for (const key of PLATFORM_KEYS) {
      const rp = run.platforms?.[key];
      const exists = Boolean(rp?.exists);
      if (exists && !primaryVideo) primaryVideo = rp.file;

      const uploadStatus =
        rp?.uploadStatus === 'uploaded'
          ? 'uploaded'
          : rp?.uploadStatus === 'failed'
            ? 'failed'
            : rp?.uploadStatus === 'dry-run'
              ? 'dry-run'
              : exists
                ? 'ready'
                : 'missing';

      const analytics = rp?.analytics || null;
      if (analytics) {
        totalViews += Number(analytics.views) || 0;
        totalLikes += Number(analytics.likes) || 0;
        totalComments += Number(analytics.comments) || 0;
      }

      platforms[key] = {
        label: rp?.label || key,
        file: exists ? rp.file : null,
        exists,
        title: run.title || run.folderName,
        topic: '',
        caption: run.caption || '',
        hashtags: run.hashtags || [],
        bestTimeToPost: null,
        uploadStatus,
        uploadId: rp?.id || null,
        uploadUrl: buildPlatformUrl(key, rp),
        uploadError: rp?.error || null,
        analytics
      };
    }

    const dateStr = run.generatedAt ? run.generatedAt.slice(0, 10) : 'Unknown';
    items.push({
      id: run.id,
      masterEntryId: null,
      date: dateStr,
      timestamp: run.generatedAt || '1970-01-01T00:00:00.000Z',
      simulation: run.simulation,
      title: run.title || run.folderName,
      trendTopic: null,
      cta: run.ctaText || '',
      status: run.uploadedCount > 0 ? 'uploaded' : run.producedCount > 0 ? 'rendered' : 'planned',
      seed: null,
      outputDir: run.outputDir,
      primaryVideo,
      durationSec: run.stats?.elapsed ? Number(run.stats.elapsed.toFixed(1)) : null,
      bounceCount: run.stats?.bounceCount ?? null,
      winner: run.stats?.winner ?? null,
      producedCount: run.producedCount,
      uploadedCount: run.uploadedCount,
      totalPlatforms: run.totalPlatforms,
      totals: { views: totalViews, likes: totalLikes, comments: totalComments },
      platforms,
      config: null,
      canLogAnalytics: false
    });
  }

  // Sort items newest first
  items.sort((a, b) => Date.parse(b.timestamp || 0) - Date.parse(a.timestamp || 0));

  // 3. Compute cumulative stats per simulation
  const emptyPlatformTotals = () =>
    Object.fromEntries(
      PLATFORM_KEYS.map((k) => [k, { views: 0, likes: 0, comments: 0, uploaded: 0, scheduled: 0 }])
    );

  const simMap = new Map();
  for (const sim of studio.simulations) {
    simMap.set(sim.id, {
      ...sim,
      renderedCount: 0,
      plannedCount: 0,
      producedMp4s: 0,
      uploadedSlots: 0,
      totalViews: 0,
      totalLikes: 0,
      totalComments: 0,
      engagementScore: 0,
      lastGeneratedAt: sim.latestRunAt || null,
      platformTotals: emptyPlatformTotals(),
      items: []
    });
  }

  for (const item of items) {
    let sim = simMap.get(item.simulation);
    if (!sim) {
      sim = {
        id: item.simulation,
        name: item.simulation,
        subtitle: 'Simulation',
        description: '',
        accent: '#6ee7ff',
        tags: [],
        url: `simulations/${item.simulation}/index.html`,
        runCount: 0,
        uploadedRuns: 0,
        renderedCount: 0,
        plannedCount: 0,
        producedMp4s: 0,
        uploadedSlots: 0,
        totalViews: 0,
        totalLikes: 0,
        totalComments: 0,
        engagementScore: 0,
        lastGeneratedAt: null,
        platformTotals: emptyPlatformTotals(),
        items: []
      };
      simMap.set(item.simulation, sim);
    }

    sim.items.push(item);
    for (const key of PLATFORM_KEYS) {
      const p = item.platforms?.[key];
      if (!p) continue;
      if (p.uploadStatus === 'uploaded') sim.platformTotals[key].uploaded += 1;
      if (p.uploadStatus === 'scheduled') sim.platformTotals[key].scheduled += 1;
      if (p.analytics) {
        sim.platformTotals[key].views += Number(p.analytics.views) || 0;
        sim.platformTotals[key].likes += Number(p.analytics.likes) || 0;
        sim.platformTotals[key].comments += Number(p.analytics.comments) || 0;
      }
    }

    if (item.status === 'planned') {
      sim.plannedCount += 1;
    } else {
      sim.renderedCount += 1;
    }
    sim.producedMp4s += item.producedCount;
    sim.uploadedSlots += item.uploadedCount;
    sim.totalViews += item.totals.views;
    sim.totalLikes += item.totals.likes;
    sim.totalComments += item.totals.comments;
    sim.engagementScore += item.totals.views + item.totals.likes * 12 + item.totals.comments * 25;
    if (item.status !== 'planned' && item.timestamp && (!sim.lastGeneratedAt || item.timestamp > sim.lastGeneratedAt)) {
      sim.lastGeneratedAt = item.timestamp;
    }
  }

  const simulations = [...simMap.values()];

  // 4. Group timeline items by date (always include Today at the top so user can trigger daily generation)
  const todayStr = new Date().toISOString().slice(0, 10);
  const dayMap = new Map();
  dayMap.set(todayStr, { date: todayStr, isToday: true, items: [] });

  for (const item of items) {
    const key = item.date || todayStr;
    if (!dayMap.has(key)) {
      dayMap.set(key, { date: key, isToday: key === todayStr, items: [] });
    }
    dayMap.get(key).items.push(item);
  }

  const timeline = [...dayMap.values()]
    .sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : 0))
    .map((day) => ({
      date: day.date,
      isToday: day.isToday,
      renderedCount: day.items.filter((i) => i.status !== 'planned').length,
      plannedCount: day.items.filter((i) => i.status === 'planned').length,
      uploadedSlots: day.items.reduce((s, i) => s + i.uploadedCount, 0),
      totalViews: day.items.reduce((s, i) => s + i.totals.views, 0),
      items: day.items
    }));

  // 5. Global cumulative summary
  const totals = {
    simulations: simulations.length,
    renderedVideos: items.filter((i) => i.status !== 'planned').length,
    plannedVideos: items.filter((i) => i.status === 'planned').length,
    producedMp4s: items.reduce((s, i) => s + i.producedCount, 0),
    uploadedSlots: items.reduce((s, i) => s + i.uploadedCount, 0),
    views: items.reduce((s, i) => s + i.totals.views, 0),
    likes: items.reduce((s, i) => s + i.totals.likes, 0),
    comments: items.reduce((s, i) => s + i.totals.comments, 0)
  };

  return {
    today: todayStr,
    updatedAt: master.updatedAt || studio.generatedAt,
    totals,
    feedbackSummary: master.feedbackSummary || {},
    simulations,
    timeline,
    settings: loadSettings(ROOT_DIR),
    accounts: maskAccountsForClient(loadAccounts(ROOT_DIR)),
    schedule: loadScheduleSummary(),
    job: getJobStatus()
  };
}

export function loadScheduleSummary() {
  const home = os.homedir();
  const sidecarPath = path.join(home, '.gemini', 'config', 'sidecars', 'resonance-loops-daily-trends', 'sidecar.json');
  const plistPath = path.join(home, 'Library', 'LaunchAgents', 'com.resonanceloops.ig-publisher.plist');

  let dailyAutomation = null;
  try {
    if (fs.existsSync(sidecarPath)) {
      const sidecar = JSON.parse(fs.readFileSync(sidecarPath, 'utf8'));
      const args = Array.isArray(sidecar.args) ? sidecar.args : [];
      const promptIdx = args.indexOf('--');
      dailyAutomation = {
        id: 'resonance-loops-daily-trends',
        displayName: sidecar.display_name || 'Daily Resonance Loops Trend & Content Generator',
        cron: args[0] || null,
        description: sidecar.description || '',
        prompt: promptIdx >= 0 ? args.slice(promptIdx + 1).join(' ') : '',
        accessGrants: sidecar.agent_permissions?.access_grants || [],
        path: sidecarPath
      };
    }
  } catch {}

  let igPublisher = {
    label: 'com.resonanceloops.ig-publisher',
    installed: false,
    intervalSeconds: null,
    logPath: path.join(ROOT_DIR, 'output', 'ig-publisher.log'),
    path: plistPath
  };
  try {
    if (fs.existsSync(plistPath)) {
      const xml = fs.readFileSync(plistPath, 'utf8');
      const intervalMatch = xml.match(/<key>StartInterval<\/key>\s*<integer>(\d+)<\/integer>/);
      igPublisher.installed = true;
      igPublisher.intervalSeconds = intervalMatch ? Number(intervalMatch[1]) : null;
    }
  } catch {}

  return { dailyAutomation, igPublisher };
}

export function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

export function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk.toString();
      if (raw.length > 1024 * 64) reject(new Error('Request body too large'));
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

export function serveFileWithRange(req, res, filePath) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    res.writeHead(404).end('Not found');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const stat = fs.statSync(filePath);

  const range = req.headers.range;
  if (range && (ext === '.mp4' || ext === '.webm')) {
    const match = range.match(/bytes=(\d+)-(\d*)/);
    if (match) {
      const start = Number(match[1]);
      const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1,
        'Content-Type': contentType
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }
  }

  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': stat.size,
    'Accept-Ranges': 'bytes'
  });
  fs.createReadStream(filePath).pipe(res);
}

export async function handleDashboardRequest(req, res, port) {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    const pathname = decodeURIComponent(url.pathname);

    if (req.method === 'GET' && pathname === '/api/dashboard') {
      return sendJson(res, 200, buildUnifiedDashboardData());
    }

    if (req.method === 'GET' && pathname === '/api/master') {
      return sendJson(res, 200, loadMasterLog());
    }

    if (req.method === 'GET' && pathname === '/api/status') {
      return sendJson(res, 200, refreshStatusFile());
    }

    if (req.method === 'GET' && pathname === '/api/job') {
      return sendJson(res, 200, getJobStatus());
    }

    if (req.method === 'GET' && pathname === '/api/settings') {
      return sendJson(res, 200, {
        settings: loadSettings(ROOT_DIR),
        schedule: loadScheduleSummary()
      });
    }

    if (req.method === 'POST' && pathname === '/api/settings') {
      const body = await readJsonBody(req);
      const current = loadSettings(ROOT_DIR);
      const next = {
        ...current,
        simulations: {
          ...current.simulations,
          ...(body.simulations && typeof body.simulations === 'object' ? body.simulations : {})
        },
        platforms: {
          ...current.platforms,
          ...(body.platforms && typeof body.platforms === 'object' ? body.platforms : {})
        }
      };
      const saved = saveSettings(next, ROOT_DIR);
      return sendJson(res, 200, {
        ok: true,
        settings: saved,
        schedule: loadScheduleSummary(),
        dashboard: buildUnifiedDashboardData()
      });
    }

    if (req.method === 'POST' && pathname === '/api/generate-all') {
      const body = await readJsonBody(req);
      const result = startGenerationJob({
        date: body.date || null,
        simulation: body.simulation || null,
        entryId: body.entryId || null
      });
      const statusCode = result.started ? 202 : 409;
      return sendJson(res, statusCode, { ok: result.started, ...result });
    }

    if (req.method === 'POST' && pathname === '/api/analytics') {
      const body = await readJsonBody(req);
      const { entryId, platform, views, likes, comments, avgWatchSec } = body;
      if (!entryId || !PLATFORM_KEYS.includes(platform)) {
        return sendJson(res, 400, { error: 'Valid entryId and platform are required.' });
      }
      const master = loadMasterLog();
      const entry = master.entries.find((e) => e.id === entryId);
      if (!entry) return sendJson(res, 404, { error: `Entry not found: ${entryId}` });
      const p = entry.platforms[platform] || (entry.platforms[platform] = {});
      p.analytics = {
        ...(p.analytics || {}),
        views: Math.max(0, Number(views) || 0),
        likes: Math.max(0, Number(likes) || 0),
        comments: Math.max(0, Number(comments) || 0),
        ...(avgWatchSec !== undefined && avgWatchSec !== '' && !Number.isNaN(Number(avgWatchSec))
          ? { avgWatchSec: Number(avgWatchSec) }
          : {}),
        source: 'manual',
        updatedAt: new Date().toISOString()
      };
      saveMasterLog(master);
      return sendJson(res, 200, { ok: true, master, dashboard: buildUnifiedDashboardData() });
    }

    if (req.method === 'POST' && pathname === '/api/fetch-analytics') {
      const result = await fetchAnalyticsForEntries({ dryRun: false });
      return sendJson(res, 200, { ok: true, ...result, master: loadMasterLog(), dashboard: buildUnifiedDashboardData() });
    }

    if (req.method === 'POST' && pathname === '/api/record') {
      const body = await readJsonBody(req);
      const simulation = String(body.simulation || '');
      if (!/^[a-z0-9-]+$/.test(simulation)) {
        return sendJson(res, 400, { error: 'Invalid simulation name.' });
      }
      const args = ['--simulation', simulation];
      if (body.day) args.push('--day', String(Number(body.day)));
      if (body.maxSeconds) args.push('--max-seconds', String(Number(body.maxSeconds)));
      if (body.entryId) args.push('--entry', String(body.entryId));

      const result = await runScript(path.join(ROOT_DIR, 'scripts', 'daily-generator.mjs'), args);
      const status = refreshStatusFile();
      return sendJson(res, 200, { ok: true, output: result.stdout, status, dashboard: buildUnifiedDashboardData() });
    }

    if (req.method === 'POST' && pathname === '/api/upload') {
      const body = await readJsonBody(req);
      const dir = String(body.dir || '');
      const platform = String(body.platform || 'all');
      const privacy = body.privacy === 'public' ? 'public' : 'private';
      const dryRun = Boolean(body.dryRun);
      const force = Boolean(body.force);

      if (!dir || dir.includes('..')) {
        return sendJson(res, 400, { error: 'Invalid output directory.' });
      }

      const args = ['--dir', dir, '--platform', platform, '--privacy', privacy];
      if (dryRun) args.push('--dry-run');
      if (force) args.push('--force');
      if (body.schedule) args.push('--schedule');
      if (body.publishAt) args.push('--publish-at', String(body.publishAt));

      const { code, stdout, stderr } = await runScriptCapture(path.join(ROOT_DIR, 'scripts', 'upload.mjs'), args);
      let results = [];
      const match = stdout.match(/UPLOAD_RESULTS_JSON:(\[.*\])/);
      if (match) {
        try { results = JSON.parse(match[1]); } catch {}
      }
      const status = refreshStatusFile();
      const dashboard = buildUnifiedDashboardData();
      const hasFailures = results.some((r) => r.status === 'failed') || (results.length === 0 && code !== 0);
      const fallbackErr = stderr.trim() || stdout.trim() || `Exited with code ${code}`;

      return sendJson(res, 200, {
        ok: !hasFailures,
        results,
        error: hasFailures ? (results.find((r) => r.status === 'failed')?.error || fallbackErr) : null,
        output: stdout,
        status,
        dashboard
      });
    }

    if (req.method === 'GET' && (pathname === '/' || pathname === '/dashboard' || pathname === '/dashboard/')) {
      return serveFileWithRange(req, res, path.join(ROOT_DIR, 'index.html'));
    }

    const safeRel = pathname.replace(/^\/+/, '');
    const candidate = path.resolve(ROOT_DIR, safeRel);
    if (candidate !== ROOT_DIR && !candidate.startsWith(`${ROOT_DIR}${path.sep}`)) {
      res.writeHead(403).end('Forbidden');
      return;
    }

    return serveFileWithRange(req, res, candidate);
  } catch (err) {
    sendJson(res, 500, { error: err.message });
  }
}
