import fs from 'node:fs';
import path from 'node:path';
import { PLATFORM_KEYS, ROOT_DIR, SIMULATIONS_DIR } from './master-store.mjs';

export const SETTINGS_PATH = path.join(ROOT_DIR, 'data', 'settings.json');

const DEFAULT_PLATFORM_ENABLED = {
  youtube_shorts: true,
  instagram_reels: true,
  facebook_reels: true,
  tiktok: false
};

export function discoverSimulationNames(rootDir = ROOT_DIR) {
  const simsDir = rootDir === ROOT_DIR ? SIMULATIONS_DIR : path.join(rootDir, 'simulations');
  if (!fs.existsSync(simsDir)) return [];
  return fs.readdirSync(simsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== 'shared' && !entry.name.startsWith('.'))
    .filter((entry) => fs.existsSync(path.join(simsDir, entry.name, 'index.html')))
    .map((entry) => entry.name)
    .sort();
}

export function normalizeSettings(raw = {}, rootDir = ROOT_DIR) {
  const discoveredSims = discoverSimulationNames(rootDir);
  const rawSims = raw?.simulations && typeof raw.simulations === 'object' ? raw.simulations : {};
  const rawPlats = raw?.platforms && typeof raw.platforms === 'object' ? raw.platforms : {};

  const simulations = {};
  for (const sim of discoveredSims) {
    simulations[sim] = rawSims[sim] !== undefined ? Boolean(rawSims[sim]) : true;
  }
  for (const [sim, val] of Object.entries(rawSims)) {
    if (!(sim in simulations)) simulations[sim] = Boolean(val);
  }

  const platforms = {};
  for (const key of PLATFORM_KEYS) {
    platforms[key] = rawPlats[key] !== undefined ? Boolean(rawPlats[key]) : Boolean(DEFAULT_PLATFORM_ENABLED[key]);
  }

  return {
    version: 1,
    updatedAt: raw?.updatedAt || new Date().toISOString(),
    simulations,
    platforms
  };
}

export function loadSettings(rootDir = ROOT_DIR) {
  const settingsPath = path.join(rootDir, 'data', 'settings.json');
  if (!fs.existsSync(settingsPath)) {
    const initial = normalizeSettings({}, rootDir);
    saveSettings(initial, rootDir);
    return initial;
  }
  const raw = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
  return normalizeSettings(raw, rootDir);
}

export function saveSettings(settings, rootDir = ROOT_DIR) {
  const settingsPath = path.join(rootDir, 'data', 'settings.json');
  const normalized = normalizeSettings(settings, rootDir);
  normalized.updatedAt = new Date().toISOString();
  fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
  fs.writeFileSync(settingsPath, JSON.stringify(normalized, null, 2));
  return normalized;
}

export function getEnabledSimulations(settings = loadSettings()) {
  return Object.entries(settings.simulations || {})
    .filter(([, enabled]) => Boolean(enabled))
    .map(([name]) => name);
}

export function getEnabledPlatforms(settings = loadSettings()) {
  return PLATFORM_KEYS.filter((key) => Boolean(settings.platforms?.[key]));
}
