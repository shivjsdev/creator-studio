import fs from 'node:fs';
import path from 'node:path';

import { ROOT_DIR, SIMULATIONS_DIR } from './master-store.mjs';

const SIMULATION_CATALOG = {
  'orbiting-rings': {
    name: 'Orbiting Rings',
    subtitle: '60 FPS Physics & Ring Escape',
    description: 'Bouncing balls inside rotating geometric rings with Gap Escape & Hit-Counter modes, multiplier spawns, motion tails, and bounce webs.',
    accent: '#6ee7ff',
    tags: ['6 Shapes', '10 Instruments', 'Multiplier Spawns']
  },
  'tongue-drum-field': {
    name: 'Tongue Drum Field',
    subtitle: 'Resonant Steel-Tongue Nodes',
    description: 'Tuned steel-tongue nodes arranged inside circular or hexagonal boundaries; drifting balls collide with nodes to weave layered melodies.',
    accent: '#72f1d1',
    tags: ['Circle & Hex', '5 Scales', 'Steel Drum Synth']
  },
  'bamboo-rain': {
    name: 'Bamboo Rain',
    subtitle: 'Hollow Pitched Bamboo Grid',
    description: 'Falling balls cascade through a configurable bamboo chime grid, turning gravity and collisions into hollow, organic rhythms.',
    accent: '#b8f2a1',
    tags: ['Bamboo Grid', 'Hollow Chimes', 'Gravity Cascade']
  },
  'math-patterns-3d': {
    name: '3D Math Patterns',
    subtitle: 'Exponential Number Line & Multiples',
    description: 'A 3D vertical number line that zooms out exponentially as cascading curved arcs connect multiples of 2, 3, 4..., culminating in a top-down camera reveal.',
    accent: '#c4b5fd',
    tags: ['3D Camera', 'Multiples Arcs', 'Top-Down Reveal']
  },
  'chakra-mandala-3d': {
    name: 'Chakra Mandala Stack 3D',
    subtitle: '7 Vertical Counter-Rotating Mandalas',
    description: 'Seven luminous chakra mandala layers aligned vertically along a glowing central energy pillar, each rotating at its own direction and speed as the camera ascends from bottom to top.',
    accent: '#d8b4fe',
    tags: ['7 Chakra Layers', 'Bottom-to-Top Camera', 'Solfeggio Synth']
  },
  'corner-reflector': {
    name: 'Corner Reflector',
    subtitle: '40°–100° Rainbow Mirror Sweep',
    description: 'Glowing rainbow balls drop sequentially into a hinged V-mirror sweeping linearly from 40° to 100° (+10°), playing a melodic arpeggio as only 60° and 90° bounce straight back.',
    accent: '#38e8ff',
    tags: ['40°-100° Sweep', 'Hinged Mirror', 'Melodic Stagger']
  }
};

function humanizeSlug(slug) {
  return slug
    .split('-')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
    .join(' ');
}

function readTitleFromHtml(htmlPath) {
  try {
    const html = fs.readFileSync(htmlPath, 'utf8');
    const match = html.match(/<title>([^<]+)<\/title>/i);
    return match ? match[1].trim() : null;
  } catch {
    return null;
  }
}

function scanRunDirectory(runDir, fallbackSimulation, rootDir, platformsConfig) {
  const metaPath = path.join(runDir, 'meta.json');
  if (!fs.existsSync(metaPath)) return null;

  let meta;
  try {
    meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  } catch {
    return null;
  }

  const simulation = meta.simulation || fallbackSimulation;
  const relDir = path.relative(rootDir, runDir).split(path.sep).join('/');
  const files = meta.files || {};
  const uploads = meta.uploads || {};
  const metaAnalytics = meta.analytics || {};

  const platformStatus = {};
  let producedCount = 0;
  let uploadedCount = 0;

  for (const [key, profile] of Object.entries(platformsConfig)) {
    const relFile = files[key] || `${relDir}/${profile.filename}`;
    const absFile = path.resolve(rootDir, relFile);
    const exists = fs.existsSync(absFile) && fs.statSync(absFile).isFile();
    const sizeBytes = exists ? fs.statSync(absFile).size : 0;

    if (exists) producedCount += 1;

    const uploadInfo = uploads[key] || null;
    let uploadStatus = 'not_uploaded';
    if (uploadInfo?.status === 'uploaded') {
      uploadStatus = 'uploaded';
      uploadedCount += 1;
    } else if (uploadInfo?.status === 'scheduled') {
      uploadStatus = 'scheduled';
      uploadedCount += 1;
    } else if (uploadInfo?.status === 'queued') {
      uploadStatus = 'queued';
    } else if (uploadInfo?.status === 'dry-run') {
      uploadStatus = 'dry-run';
    } else if (uploadInfo?.status === 'failed') {
      uploadStatus = 'failed';
    }

    platformStatus[key] = {
      label: profile.label,
      filename: profile.filename,
      file: relFile.split(path.sep).join('/'),
      exists,
      sizeBytes,
      uploadStatus,
      id: uploadInfo?.id || null,
      url: uploadInfo?.url || null,
      state: uploadInfo?.state || null,
      scheduledAt: uploadInfo?.scheduledAt || null,
      error: uploadInfo?.error || null,
      analytics: metaAnalytics[key] || null
    };
  }

  return {
    id: `${simulation}:${path.basename(runDir)}`,
    simulation,
    folderName: path.basename(runDir),
    outputDir: relDir,
    day: meta.day ?? null,
    isRemix: Boolean(meta.isRemix),
    slug: meta.slug || path.basename(runDir),
    title: meta.title || path.basename(runDir),
    description: meta.description || '',
    ctaText: meta.ctaText || meta.commentPrompt || '',
    hashtags: Array.isArray(meta.hashtags) ? meta.hashtags : [],
    caption: meta.caption || '',
    generatedAt: meta.generatedAt || null,
    stats: meta.stats || {},
    platforms: platformStatus,
    producedCount,
    uploadedCount,
    totalPlatforms: Object.keys(platformsConfig).length
  };
}

export function collectStudioStatus(rootDir = ROOT_DIR) {
  const platformsPath = path.join(rootDir, 'scripts', 'platforms.json');
  const platformsConfig = JSON.parse(fs.readFileSync(platformsPath, 'utf8'));
  const simulationsDir = rootDir === ROOT_DIR ? SIMULATIONS_DIR : path.join(rootDir, 'simulations');
  const outputDir = path.join(rootDir, 'output');

  const simulations = [];
  if (fs.existsSync(simulationsDir)) {
    const entries = fs.readdirSync(simulationsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name === 'shared' || entry.name.startsWith('.')) continue;
      const indexPath = path.join(simulationsDir, entry.name, 'index.html');
      if (!fs.existsSync(indexPath)) continue;

      const catalog = SIMULATION_CATALOG[entry.name] || {};
      const htmlTitle = readTitleFromHtml(indexPath);
      simulations.push({
        id: entry.name,
        name: catalog.name || humanizeSlug(entry.name),
        subtitle: catalog.subtitle || htmlTitle || 'Interactive Simulation',
        description: catalog.description || 'Procedural audiovisual physics simulation.',
        accent: catalog.accent || '#6ee7ff',
        tags: catalog.tags || ['Interactive', 'Audio + Physics'],
        url: `simulations/${entry.name}/index.html`,
        runCount: 0,
        uploadedRuns: 0,
        latestRunAt: null
      });
    }
  }

  const runs = [];
  const seenDirs = new Set();

  if (fs.existsSync(outputDir)) {
    const topEntries = fs.readdirSync(outputDir, { withFileTypes: true });
    for (const entry of topEntries) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      const fullEntry = path.join(outputDir, entry.name);
      const directMeta = path.join(fullEntry, 'meta.json');

      if (fs.existsSync(directMeta)) {
        // Legacy root-level run (e.g. output/Day01_...)
        const run = scanRunDirectory(fullEntry, 'orbiting-rings', rootDir, platformsConfig);
        if (run && !seenDirs.has(run.outputDir)) {
          seenDirs.add(run.outputDir);
          runs.push(run);
        }
      } else {
        // Per-simulation folder (e.g. output/<simulation>/Day01_...)
        const subEntries = fs.readdirSync(fullEntry, { withFileTypes: true });
        for (const sub of subEntries) {
          if (!sub.isDirectory() || sub.name.startsWith('.')) continue;
          const runDir = path.join(fullEntry, sub.name);
          const run = scanRunDirectory(runDir, entry.name, rootDir, platformsConfig);
          if (run && !seenDirs.has(run.outputDir)) {
            seenDirs.add(run.outputDir);
            runs.push(run);
          }
        }
      }
    }
  }

  runs.sort((a, b) => {
    const tA = a.generatedAt ? Date.parse(a.generatedAt) : 0;
    const tB = b.generatedAt ? Date.parse(b.generatedAt) : 0;
    return tB - tA;
  });

  const simMap = new Map(simulations.map((s) => [s.id, s]));
  for (const run of runs) {
    const sim = simMap.get(run.simulation);
    if (sim) {
      sim.runCount += 1;
      if (run.uploadedCount > 0) sim.uploadedRuns += 1;
      if (!sim.latestRunAt && run.generatedAt) sim.latestRunAt = run.generatedAt;
    }
  }

  const summary = {
    simulationCount: simulations.length,
    runCount: runs.length,
    producedVideos: runs.reduce((sum, r) => sum + r.producedCount, 0),
    uploadedSlots: runs.reduce((sum, r) => sum + r.uploadedCount, 0),
    pendingSlots: runs.reduce((sum, r) => sum + Math.max(0, r.producedCount - r.uploadedCount), 0)
  };

  return {
    generatedAt: new Date().toISOString(),
    platforms: Object.entries(platformsConfig).map(([key, val]) => ({
      key,
      label: val.label,
      filename: val.filename,
      fps: val.fps,
      resolution: `${val.width}x${val.height}`
    })),
    summary,
    simulations,
    runs
  };
}

function printHumanSummary(status, filterSimulation) {
  const runs = filterSimulation
    ? status.runs.filter((r) => r.simulation === filterSimulation)
    : status.runs;

  console.log('\nResonance Loops — Simulations & Social Media Status');
  console.log('='.repeat(64));
  console.log(
    `Simulations: ${status.summary.simulationCount} | Produced Runs: ${status.summary.runCount} | ` +
    `MP4s: ${status.summary.producedVideos} | Uploaded: ${status.summary.uploadedSlots} | Pending: ${status.summary.pendingSlots}\n`
  );

  for (const sim of status.simulations) {
    if (filterSimulation && sim.id !== filterSimulation) continue;
    console.log(`• ${sim.name} (${sim.id}) -> ${sim.url} [${sim.runCount} runs]`);
  }

  if (runs.length === 0) {
    console.log('\nNo produced video runs found yet.');
    return;
  }

  console.log('\nProduced Videos:');
  for (const run of runs) {
    const badges = Object.entries(run.platforms)
      .map(([key, p]) => {
        const short = key.replace('_reels', '').replace('_shorts', '');
        if (!p.exists) return `${short}:missing`;
        if (p.uploadStatus === 'uploaded') return `${short}:UPLOADED`;
        if (p.uploadStatus === 'scheduled') return `${short}:SCHEDULED`;
        if (p.uploadStatus === 'queued') return `${short}:QUEUED`;
        if (p.uploadStatus === 'dry-run') return `${short}:dry-run`;
        return `${short}:pending`;
      })
      .join(' | ');
    console.log(`  [${run.simulation}] ${run.folderName} (${run.producedCount}/${run.totalPlatforms} mp4s)`);
    console.log(`    Title: ${run.title}`);
    console.log(`    Social: ${badges}`);
  }
  console.log('');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const jsonFlag = args.includes('--json');
  const writeFlag = args.includes('--write');
  const simIdx = args.indexOf('--simulation');
  const filterSimulation = simIdx !== -1 ? args[simIdx + 1] : null;

  const status = collectStudioStatus(ROOT_DIR);

  if (writeFlag) {
    const outPath = path.join(ROOT_DIR, 'output', 'status.json');
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(status, null, 2));
    if (!jsonFlag) console.log(`Wrote ${path.relative(ROOT_DIR, outPath)}`);
  }

  if (jsonFlag) {
    console.log(JSON.stringify(status, null, 2));
  } else {
    printHumanSummary(status, filterSimulation);
  }
}
