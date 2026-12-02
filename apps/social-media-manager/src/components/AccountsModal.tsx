'use client';

import { useState } from 'react';
import { ACCOUNT_THEMES } from '@/lib/themes';

export interface AccountRecord {
  id: string;
  name: string;
  handle: string;
  description: string;
  targetAudience?: string;
  appSlug?: string;
  websiteUrl?: string;
  theme?: string;
  platforms: Record<string, boolean>;
  status: {
    youtube: boolean;
    instagram: boolean;
    facebook: boolean;
    tiktok: boolean;
  };
  credentials: {
    youtube: { clientId: string; clientSecret: string; refreshToken: string };
    instagram: { userId: string; accessToken: string };
    facebook: { pageId: string; pageAccessToken: string };
    tiktok: { clientKey: string; clientSecret: string; accessToken: string };
  };
}

export interface AccountsStoreView {
  activeAccountId: string;
  accounts: AccountRecord[];
}

function emptyDraft(): AccountRecord {
  return {
    id: '',
    name: '',
    handle: '',
    description: '',
    targetAudience: '',
    appSlug: '',
    websiteUrl: '',
    theme: 'cyan',
    platforms: {
      youtube_shorts: true,
      instagram_reels: true,
      facebook_reels: true,
      tiktok: false
    },
    status: { youtube: false, instagram: false, facebook: false, tiktok: false },
    credentials: {
      youtube: { clientId: '', clientSecret: '', refreshToken: '' },
      instagram: { userId: '', accessToken: '' },
      facebook: { pageId: '', pageAccessToken: '' },
      tiktok: { clientKey: '', clientSecret: '', accessToken: '' }
    }
  };
}

export function AccountsModal({
  accountsStore,
  onClose,
  onUpdated
}: {
  accountsStore: AccountsStoreView;
  onClose: () => void;
  onUpdated: (nextDashboard: unknown) => void;
}) {
  const [editing, setEditing] = useState<AccountRecord | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startEdit = (acc: AccountRecord) => {
    setIsNew(false);
    setError(null);
    setEditing(structuredClone(acc));
  };

  const startNew = () => {
    setIsNew(true);
    setError(null);
    setEditing(emptyDraft());
  };

  const handleSave = async () => {
    if (!editing) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...editing, setActive: isNew })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save account');
      onUpdated(json.dashboard);
      setEditing(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save account');
    } finally {
      setSaving(false);
    }
  };

  const handleSetActive = async (accountId: string) => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/accounts/active', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to switch account');
      onUpdated(json.dashboard);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to switch account');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (accountId: string) => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/accounts/${encodeURIComponent(accountId)}`, {
        method: 'DELETE'
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to delete account');
      onUpdated(json.dashboard);
      setEditing(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete account');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal">
        <div className="panel-head" style={{ marginBottom: 0 }}>
          <div>
            <h2>Social Media Accounts &amp; Credentials</h2>
            <span style={{ color: 'var(--muted)', fontSize: 12 }}>
              Stored locally in <code>data/accounts.json</code> (gitignored). Leave masked fields
              untouched to keep existing tokens.
            </span>
          </div>
          <div className="row">
            {!editing && (
              <button type="button" className="btn btn-primary" onClick={startNew}>
                + Add Account
              </button>
            )}
            <button type="button" className="btn" onClick={onClose}>
              Close
            </button>
          </div>
        </div>

        {error && <div className="pill pill-danger">{error}</div>}

        {!editing ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {accountsStore.accounts.map((acc) => {
              const isActive = acc.id === accountsStore.activeAccountId;
              return (
                <div
                  key={acc.id}
                  className="panel"
                  style={{
                    background: 'var(--surface-2)',
                    borderColor: isActive ? 'var(--accent)' : 'var(--border)'
                  }}
                >
                  <div className="panel-head" style={{ marginBottom: 8 }}>
                    <div>
                      <strong>{acc.name}</strong>{' '}
                      <span style={{ color: 'var(--accent-2)' }}>{acc.handle || acc.id}</span>
                      {isActive && (
                        <span className="pill pill-ok" style={{ marginLeft: 8 }}>
                          Active
                        </span>
                      )}
                      {acc.description && (
                        <div style={{ color: 'var(--muted)', fontSize: 12, marginTop: 2 }}>
                          {acc.description}
                        </div>
                      )}
                    </div>
                    <div className="row">
                      {!isActive && (
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={saving}
                          onClick={() => handleSetActive(acc.id)}
                        >
                          Use Account
                        </button>
                      )}
                      <button type="button" className="btn" onClick={() => startEdit(acc)}>
                        Edit Credentials
                      </button>
                    </div>
                  </div>
                  <div className="row">
                    <span className={`pill ${acc.status.youtube ? 'pill-ok' : ''}`}>
                      YouTube: {acc.status.youtube ? 'Configured' : 'Missing'}
                    </span>
                    <span className={`pill ${acc.status.instagram ? 'pill-ok' : ''}`}>
                      Instagram: {acc.status.instagram ? 'Configured' : 'Missing'}
                    </span>
                    <span className={`pill ${acc.status.facebook ? 'pill-ok' : ''}`}>
                      Facebook: {acc.status.facebook ? 'Configured' : 'Missing'}
                    </span>
                    <span className={`pill ${acc.status.tiktok ? 'pill-ok' : ''}`}>
                      TikTok: {acc.status.tiktok ? 'Configured' : 'Missing'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="field-grid">
              <div className="field">
                <label>Account Name</label>
                <input
                  className="input"
                  value={editing.name}
                  placeholder="e.g. Resonance Loops"
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Handle</label>
                <input
                  className="input"
                  value={editing.handle}
                  placeholder="@resonanceloops"
                  onChange={(e) => setEditing({ ...editing, handle: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Description</label>
                <input
                  className="input"
                  value={editing.description}
                  placeholder="Channel notes"
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Target Audience</label>
                <input
                  className="input"
                  value={editing.targetAudience || ''}
                  placeholder="e.g. Math art & ASMR loop fans"
                  onChange={(e) => setEditing({ ...editing, targetAudience: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Public Website URL</label>
                <input
                  className="input"
                  value={editing.websiteUrl || ''}
                  placeholder="https://resonance-loops-shivjsdevs-projects.vercel.app"
                  onChange={(e) => setEditing({ ...editing, websiteUrl: e.target.value })}
                />
              </div>
              <div className="field">
                <label>App Slug (in apps/)</label>
                <input
                  className="input"
                  value={editing.appSlug || ''}
                  placeholder="resonance-loops"
                  onChange={(e) => setEditing({ ...editing, appSlug: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Account Theme</label>
                <select
                  className="select"
                  style={{ width: '100%' }}
                  value={editing.theme || 'cyan'}
                  onChange={(e) => setEditing({ ...editing, theme: e.target.value })}
                >
                  {ACCOUNT_THEMES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="panel" style={{ background: 'var(--surface-2)' }}>
              <strong style={{ display: 'block', marginBottom: 8 }}>YouTube Data API v3</strong>
              <div className="field-grid">
                <div className="field">
                  <label>Client ID</label>
                  <input
                    className="input"
                    value={editing.credentials.youtube.clientId}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        credentials: {
                          ...editing.credentials,
                          youtube: { ...editing.credentials.youtube, clientId: e.target.value }
                        }
                      })
                    }
                  />
                </div>
                <div className="field">
                  <label>Client Secret</label>
                  <input
                    className="input"
                    type="password"
                    value={editing.credentials.youtube.clientSecret}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        credentials: {
                          ...editing.credentials,
                          youtube: { ...editing.credentials.youtube, clientSecret: e.target.value }
                        }
                      })
                    }
                  />
                </div>
                <div className="field">
                  <label>Refresh Token</label>
                  <input
                    className="input"
                    type="password"
                    value={editing.credentials.youtube.refreshToken}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        credentials: {
                          ...editing.credentials,
                          youtube: { ...editing.credentials.youtube, refreshToken: e.target.value }
                        }
                      })
                    }
                  />
                </div>
              </div>
            </div>

            <div className="panel" style={{ background: 'var(--surface-2)' }}>
              <strong style={{ display: 'block', marginBottom: 8 }}>Instagram Graph API</strong>
              <div className="field-grid">
                <div className="field">
                  <label>IG User ID</label>
                  <input
                    className="input"
                    value={editing.credentials.instagram.userId}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        credentials: {
                          ...editing.credentials,
                          instagram: { ...editing.credentials.instagram, userId: e.target.value }
                        }
                      })
                    }
                  />
                </div>
                <div className="field">
                  <label>Access Token</label>
                  <input
                    className="input"
                    type="password"
                    value={editing.credentials.instagram.accessToken}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        credentials: {
                          ...editing.credentials,
                          instagram: { ...editing.credentials.instagram, accessToken: e.target.value }
                        }
                      })
                    }
                  />
                </div>
              </div>
            </div>

            <div className="panel" style={{ background: 'var(--surface-2)' }}>
              <strong style={{ display: 'block', marginBottom: 8 }}>Facebook Page Reels API</strong>
              <div className="field-grid">
                <div className="field">
                  <label>Page ID</label>
                  <input
                    className="input"
                    value={editing.credentials.facebook.pageId}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        credentials: {
                          ...editing.credentials,
                          facebook: { ...editing.credentials.facebook, pageId: e.target.value }
                        }
                      })
                    }
                  />
                </div>
                <div className="field">
                  <label>Page Access Token</label>
                  <input
                    className="input"
                    type="password"
                    value={editing.credentials.facebook.pageAccessToken}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        credentials: {
                          ...editing.credentials,
                          facebook: {
                            ...editing.credentials.facebook,
                            pageAccessToken: e.target.value
                          }
                        }
                      })
                    }
                  />
                </div>
              </div>
            </div>

            <div className="panel" style={{ background: 'var(--surface-2)' }}>
              <strong style={{ display: 'block', marginBottom: 8 }}>TikTok Content Posting API</strong>
              <div className="field-grid">
                <div className="field">
                  <label>Client Key</label>
                  <input
                    className="input"
                    value={editing.credentials.tiktok.clientKey}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        credentials: {
                          ...editing.credentials,
                          tiktok: { ...editing.credentials.tiktok, clientKey: e.target.value }
                        }
                      })
                    }
                  />
                </div>
                <div className="field">
                  <label>Client Secret</label>
                  <input
                    className="input"
                    type="password"
                    value={editing.credentials.tiktok.clientSecret}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        credentials: {
                          ...editing.credentials,
                          tiktok: { ...editing.credentials.tiktok, clientSecret: e.target.value }
                        }
                      })
                    }
                  />
                </div>
                <div className="field">
                  <label>Access Token</label>
                  <input
                    className="input"
                    type="password"
                    value={editing.credentials.tiktok.accessToken}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        credentials: {
                          ...editing.credentials,
                          tiktok: { ...editing.credentials.tiktok, accessToken: e.target.value }
                        }
                      })
                    }
                  />
                </div>
              </div>
            </div>

            <div className="panel-head" style={{ marginBottom: 0 }}>
              <div>
                {!isNew && accountsStore.accounts.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-danger"
                    disabled={saving}
                    onClick={() => handleDelete(editing.id)}
                  >
                    Delete Account
                  </button>
                )}
              </div>
              <div className="row">
                <button type="button" className="btn" onClick={() => setEditing(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={saving || !editing.name.trim()}
                  onClick={handleSave}
                >
                  {saving ? 'Saving...' : 'Save Account'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
