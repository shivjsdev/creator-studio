import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { PLATFORM_KEYS, ROOT_DIR } from './master-store.mjs';

export const ACCOUNTS_PATH = path.join(ROOT_DIR, 'data', 'accounts.json');

function emptyCredentials() {
  return {
    youtube: {
      clientId: '',
      clientSecret: '',
      refreshToken: ''
    },
    instagram: {
      userId: '',
      accessToken: ''
    },
    facebook: {
      pageId: '',
      pageAccessToken: ''
    },
    tiktok: {
      clientKey: '',
      clientSecret: '',
      accessToken: ''
    }
  };
}

function defaultPlatforms() {
  return {
    youtube_shorts: true,
    instagram_reels: true,
    facebook_reels: true,
    tiktok: false
  };
}

function slugifyId(input) {
  return String(input || '')
    .toLowerCase()
    .trim()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || `account-${Date.now()}`;
}

function normalizeAccount(raw = {}) {
  const empty = emptyCredentials();
  const rawCreds = raw?.credentials && typeof raw.credentials === 'object' ? raw.credentials : {};
  const rawPlats = raw?.platforms && typeof raw.platforms === 'object' ? raw.platforms : {};
  const defaults = defaultPlatforms();

  const platforms = {};
  for (const key of PLATFORM_KEYS) {
    platforms[key] = rawPlats[key] !== undefined ? Boolean(rawPlats[key]) : Boolean(defaults[key]);
  }

  return {
    id: slugifyId(raw.id || raw.name || raw.handle || 'default'),
    name: String(raw.name || raw.id || 'Account').trim(),
    handle: String(raw.handle || '').trim(),
    description: String(raw.description || '').trim(),
    targetAudience: String(raw.targetAudience || '').trim(),
    appSlug: String(raw.appSlug || raw.id || '').trim(),
    websiteUrl: String(raw.websiteUrl || '').trim(),
    theme: String(raw.theme || 'cyan').trim(),
    credentials: {
      youtube: {
        clientId: String(rawCreds.youtube?.clientId ?? empty.youtube.clientId).trim(),
        clientSecret: String(rawCreds.youtube?.clientSecret ?? empty.youtube.clientSecret).trim(),
        refreshToken: String(rawCreds.youtube?.refreshToken ?? empty.youtube.refreshToken).trim()
      },
      instagram: {
        userId: String(rawCreds.instagram?.userId ?? empty.instagram.userId).trim(),
        accessToken: String(rawCreds.instagram?.accessToken ?? empty.instagram.accessToken).trim()
      },
      facebook: {
        pageId: String(rawCreds.facebook?.pageId ?? empty.facebook.pageId).trim(),
        pageAccessToken: String(rawCreds.facebook?.pageAccessToken ?? empty.facebook.pageAccessToken).trim()
      },
      tiktok: {
        clientKey: String(rawCreds.tiktok?.clientKey ?? empty.tiktok.clientKey).trim(),
        clientSecret: String(rawCreds.tiktok?.clientSecret ?? empty.tiktok.clientSecret).trim(),
        accessToken: String(rawCreds.tiktok?.accessToken ?? empty.tiktok.accessToken).trim()
      }
    },
    platforms,
    createdAt: raw.createdAt || new Date().toISOString(),
    updatedAt: raw.updatedAt || new Date().toISOString()
  };
}

function bootstrapFromEnv(rootDir = ROOT_DIR) {
  const envPath = path.join(rootDir, '.env');
  const envVars = fs.existsSync(envPath) ? dotenv.parse(fs.readFileSync(envPath)) : {};
  const merged = { ...envVars, ...process.env };

  let settingsPlatforms = defaultPlatforms();
  try {
    const settingsPath = path.join(rootDir, 'data', 'settings.json');
    if (fs.existsSync(settingsPath)) {
      const s = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
      if (s?.platforms) settingsPlatforms = { ...settingsPlatforms, ...s.platforms };
    }
  } catch {}

  const now = new Date().toISOString();
  const initialAccount = normalizeAccount({
    id: 'resonance-loops',
    name: 'Resonance Loops',
    handle: '@resonanceloops',
    description: 'Primary procedural audiovisual physics channel',
    targetAudience: 'Audiovisual physics, math art, and relaxing ASMR loop fans',
    appSlug: 'resonance-loops',
    websiteUrl: 'https://resonance-loops-shivjsdevs-projects.vercel.app',
    credentials: {
      youtube: {
        clientId: merged.YOUTUBE_CLIENT_ID || '',
        clientSecret: merged.YOUTUBE_CLIENT_SECRET || '',
        refreshToken: merged.YOUTUBE_REFRESH_TOKEN || ''
      },
      instagram: {
        userId: merged.IG_USER_ID || '',
        accessToken: merged.IG_ACCESS_TOKEN || ''
      },
      facebook: {
        pageId: merged.FB_PAGE_ID || '',
        pageAccessToken: merged.FB_PAGE_ACCESS_TOKEN || ''
      },
      tiktok: {
        clientKey: merged.TIKTOK_CLIENT_KEY || '',
        clientSecret: merged.TIKTOK_CLIENT_SECRET || '',
        accessToken: merged.TIKTOK_ACCESS_TOKEN || ''
      }
    },
    platforms: settingsPlatforms,
    createdAt: now,
    updatedAt: now
  });

  return {
    version: 1,
    updatedAt: now,
    activeAccountId: initialAccount.id,
    accounts: [initialAccount]
  };
}

export function loadAccounts(rootDir = ROOT_DIR) {
  const filePath = path.join(rootDir, 'data', 'accounts.json');
  if (!fs.existsSync(filePath)) {
    const initial = bootstrapFromEnv(rootDir);
    saveAccounts(initial, rootDir);
    return initial;
  }

  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const accounts = Array.isArray(raw.accounts) && raw.accounts.length > 0
    ? raw.accounts.map(normalizeAccount)
    : bootstrapFromEnv(rootDir).accounts;

  const activeAccountId = accounts.some((a) => a.id === raw.activeAccountId)
    ? raw.activeAccountId
    : accounts[0].id;

  return {
    version: 1,
    updatedAt: raw.updatedAt || new Date().toISOString(),
    activeAccountId,
    accounts
  };
}

export function saveAccounts(store, rootDir = ROOT_DIR) {
  const filePath = path.join(rootDir, 'data', 'accounts.json');
  const accounts = (store.accounts || []).map(normalizeAccount);
  const activeAccountId = accounts.some((a) => a.id === store.activeAccountId)
    ? store.activeAccountId
    : (accounts[0]?.id || null);

  const normalized = {
    version: 1,
    updatedAt: new Date().toISOString(),
    activeAccountId,
    accounts
  };

  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(normalized, null, 2));
  return normalized;
}

export function getActiveAccount(accountId = null, rootDir = ROOT_DIR) {
  const store = loadAccounts(rootDir);
  const targetId = accountId || process.env.ACCOUNT_ID || store.activeAccountId;
  const found = store.accounts.find((a) => a.id === targetId);
  if (accountId && !found) {
    throw new Error(`Account "${accountId}" not found in data/accounts.json.`);
  }
  return found || store.accounts[0];
}

export function getAccountCredentials(accountId = null, rootDir = ROOT_DIR) {
  const account = getActiveAccount(accountId, rootDir);
  return {
    account,
    ...account.credentials
  };
}

export function setActiveAccount(accountId, rootDir = ROOT_DIR) {
  const store = loadAccounts(rootDir);
  if (!store.accounts.some((a) => a.id === accountId)) {
    throw new Error(`Account "${accountId}" not found.`);
  }
  store.activeAccountId = accountId;
  return saveAccounts(store, rootDir);
}

export function upsertAccount(input, rootDir = ROOT_DIR) {
  const store = loadAccounts(rootDir);
  const id = slugifyId(input.id || input.name || input.handle);
  const existingIdx = store.accounts.findIndex((a) => a.id === id);
  const existing = existingIdx >= 0 ? store.accounts[existingIdx] : null;
  const now = new Date().toISOString();

  const mergeSecret = (incoming, prev) => {
    if (incoming === undefined || incoming === null) return prev || '';
    const trimmed = String(incoming).trim();
    if (trimmed.startsWith('••••')) return prev || '';
    return trimmed;
  };

  const prevCreds = existing?.credentials || emptyCredentials();
  const inCreds = input.credentials || {};

  const merged = normalizeAccount({
    id,
    name: input.name ?? existing?.name ?? id,
    handle: input.handle ?? existing?.handle ?? '',
    description: input.description ?? existing?.description ?? '',
    targetAudience: input.targetAudience ?? existing?.targetAudience ?? '',
    appSlug: input.appSlug ?? existing?.appSlug ?? id,
    websiteUrl: input.websiteUrl ?? existing?.websiteUrl ?? '',
    theme: input.theme ?? existing?.theme ?? 'cyan',
    platforms: { ...(existing?.platforms || defaultPlatforms()), ...(input.platforms || {}) },
    credentials: {
      youtube: {
        clientId: mergeSecret(inCreds.youtube?.clientId, prevCreds.youtube.clientId),
        clientSecret: mergeSecret(inCreds.youtube?.clientSecret, prevCreds.youtube.clientSecret),
        refreshToken: mergeSecret(inCreds.youtube?.refreshToken, prevCreds.youtube.refreshToken)
      },
      instagram: {
        userId: mergeSecret(inCreds.instagram?.userId, prevCreds.instagram.userId),
        accessToken: mergeSecret(inCreds.instagram?.accessToken, prevCreds.instagram.accessToken)
      },
      facebook: {
        pageId: mergeSecret(inCreds.facebook?.pageId, prevCreds.facebook.pageId),
        pageAccessToken: mergeSecret(inCreds.facebook?.pageAccessToken, prevCreds.facebook.pageAccessToken)
      },
      tiktok: {
        clientKey: mergeSecret(inCreds.tiktok?.clientKey, prevCreds.tiktok.clientKey),
        clientSecret: mergeSecret(inCreds.tiktok?.clientSecret, prevCreds.tiktok.clientSecret),
        accessToken: mergeSecret(inCreds.tiktok?.accessToken, prevCreds.tiktok.accessToken)
      }
    },
    createdAt: existing?.createdAt || now,
    updatedAt: now
  });

  if (existingIdx >= 0) {
    store.accounts[existingIdx] = merged;
  } else {
    store.accounts.push(merged);
  }

  if (input.setActive) {
    store.activeAccountId = merged.id;
  }

  return saveAccounts(store, rootDir);
}

export function deleteAccount(accountId, rootDir = ROOT_DIR) {
  const store = loadAccounts(rootDir);
  if (store.accounts.length <= 1) {
    throw new Error('Cannot delete the last remaining account.');
  }
  const nextAccounts = store.accounts.filter((a) => a.id !== accountId);
  if (nextAccounts.length === store.accounts.length) {
    throw new Error(`Account "${accountId}" not found.`);
  }
  store.accounts = nextAccounts;
  if (store.activeAccountId === accountId) {
    store.activeAccountId = nextAccounts[0].id;
  }
  return saveAccounts(store, rootDir);
}

function maskSecret(val) {
  if (!val) return '';
  if (val.length <= 6) return '••••••';
  return `••••${val.slice(-4)}`;
}

export function maskAccountsForClient(store) {
  return {
    version: store.version,
    updatedAt: store.updatedAt,
    activeAccountId: store.activeAccountId,
    accounts: (store.accounts || []).map((a) => ({
      id: a.id,
      name: a.name,
      handle: a.handle,
      description: a.description,
      targetAudience: a.targetAudience || '',
      appSlug: a.appSlug || a.id,
      websiteUrl: a.websiteUrl || '',
      theme: a.theme || 'cyan',
      platforms: a.platforms,
      createdAt: a.createdAt,
      updatedAt: a.updatedAt,
      status: {
        youtube: Boolean(a.credentials.youtube.clientId && a.credentials.youtube.clientSecret && a.credentials.youtube.refreshToken),
        instagram: Boolean(a.credentials.instagram.userId && a.credentials.instagram.accessToken),
        facebook: Boolean(a.credentials.facebook.pageId && a.credentials.facebook.pageAccessToken),
        tiktok: Boolean(a.credentials.tiktok.accessToken)
      },
      credentials: {
        youtube: {
          clientId: a.credentials.youtube.clientId,
          clientSecret: maskSecret(a.credentials.youtube.clientSecret),
          refreshToken: maskSecret(a.credentials.youtube.refreshToken)
        },
        instagram: {
          userId: a.credentials.instagram.userId,
          accessToken: maskSecret(a.credentials.instagram.accessToken)
        },
        facebook: {
          pageId: a.credentials.facebook.pageId,
          pageAccessToken: maskSecret(a.credentials.facebook.pageAccessToken)
        },
        tiktok: {
          clientKey: a.credentials.tiktok.clientKey,
          clientSecret: maskSecret(a.credentials.tiktok.clientSecret),
          accessToken: maskSecret(a.credentials.tiktok.accessToken)
        }
      }
    }))
  };
}
