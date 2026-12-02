'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type CSSProperties } from 'react';
import { AccountsModal } from './AccountsModal';
import { ACCOUNT_THEMES, getThemeById, PLATFORM_META } from '@/lib/themes';
import type { DashboardData, JobStatus } from '@/lib/types';

export function StudioShell({
  data,
  setData,
  children
}: {
  data: DashboardData;
  setData: React.Dispatch<React.SetStateAction<DashboardData>>;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [showAccounts, setShowAccounts] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const activeAccount =
    data.accounts.accounts.find((a) => a.id === data.accounts.activeAccountId) ||
    data.accounts.accounts[0];

  const theme = getThemeById(activeAccount?.theme);

  useEffect(() => {
    if (!data.job?.running) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch('/api/job');
        const job: JobStatus = await res.json();
        setData((prev) => ({ ...prev, job }));
        if (!job.running) {
          const dashRes = await fetch('/api/dashboard');
          if (dashRes.ok) setData(await dashRes.json());
        }
      } catch {}
    }, 2000);
    return () => clearInterval(timer);
  }, [data.job?.running, setData]);

  const switchAccount = async (accountId: string) => {
    const res = await fetch('/api/accounts/active', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ accountId })
    });
    const json = await res.json();
    if (res.ok && json.dashboard) setData(json.dashboard);
  };

  const toggleSimSetting = async (simKey: string, enabled: boolean) => {
    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ simulations: { [simKey]: enabled } })
    });
    const json = await res.json();
    if (res.ok && json.dashboard) setData(json.dashboard);
  };

  const toggleAccountPlatform = async (platKey: string, enabled: boolean) => {
    if (!activeAccount) return;
    const res = await fetch('/api/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: activeAccount.id,
        platforms: { ...activeAccount.platforms, [platKey]: enabled }
      })
    });
    const json = await res.json();
    if (res.ok && json.dashboard) setData(json.dashboard);
  };

  const changeAccountTheme = async (themeId: string) => {
    if (!activeAccount) return;
    const res = await fetch('/api/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: activeAccount.id,
        theme: themeId
      })
    });
    const json = await res.json();
    if (res.ok && json.dashboard) setData(json.dashboard);
  };

  const shellStyle = {
    '--accent': theme.accent,
    '--accent-2': theme.accent2,
    '--glow': theme.glow
  } as CSSProperties;

  return (
    <div className="studio-shell" style={shellStyle}>
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div>
            <h1>Social Media Manager</h1>
            <span style={{ fontSize: 11, color: 'var(--muted)' }}>Local Studio</span>
          </div>
          <span className="pill" style={{ color: 'var(--accent)' }}>
            {theme.label}
          </span>
        </div>

        <div className="sidebar-section">
          <div className="sidebar-label">
            <span>Accounts</span>
            <button
              type="button"
              className="btn"
              style={{ padding: '2px 7px', fontSize: 11 }}
              onClick={() => setShowAccounts(true)}
            >
              Manage
            </button>
          </div>
          {data.accounts.accounts.map((acc) => {
            const accTheme = getThemeById(acc.theme);
            const isActive = acc.id === activeAccount?.id;
            return (
              <div
                key={acc.id}
                className={`account-card ${isActive ? 'active' : ''}`}
                onClick={() => !isActive && switchAccount(acc.id)}
                style={{ cursor: isActive ? 'default' : 'pointer' }}
              >
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <div className="row" style={{ gap: 6 }}>
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        background: accTheme.accent
                      }}
                    />
                    <strong style={{ fontSize: 12.5 }}>{acc.name}</strong>
                  </div>
                  {isActive && (
                    <span className="pill pill-ok" style={{ padding: '1px 6px', fontSize: 10 }}>
                      Active
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                  {acc.handle || acc.id}
                </div>
              </div>
            );
          })}
        </div>

        <div className="sidebar-section">
          <div className="sidebar-label">
            <span>Workspace</span>
          </div>
          <Link href="/" className={`nav-item ${pathname === '/' ? 'active' : ''}`}>
            <span>Overview (By Simulation)</span>
          </Link>
        </div>

        <div className="sidebar-section">
          <div className="sidebar-label">
            <span>Simulations</span>
            <span>{data.simulations.length}</span>
          </div>
          {data.simulations.map((sim) => {
            const href = `/simulations/${sim.id}`;
            const enabled = data.settings.simulations?.[sim.id] !== false;
            return (
              <Link
                key={sim.id}
                href={href}
                className={`nav-item ${pathname === href ? 'active' : ''}`}
                style={{ opacity: enabled ? 1 : 0.55 }}
              >
                <span className="row" style={{ gap: 7, minWidth: 0 }}>
                  <span
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: '50%',
                      background: sim.accent,
                      flexShrink: 0
                    }}
                  />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {sim.name}
                  </span>
                </span>
                <span className="pill" style={{ padding: '1px 6px', fontSize: 10 }}>
                  {sim.renderedCount}
                </span>
              </Link>
            );
          })}
        </div>

        <div className="sidebar-section" style={{ marginTop: 'auto' }}>
          <button
            type="button"
            className={`nav-item ${settingsOpen ? 'active' : ''}`}
            onClick={() => setSettingsOpen((o) => !o)}
          >
            <span>Settings</span>
            <span>{settingsOpen ? '−' : '+'}</span>
          </button>

          {settingsOpen && (
            <div className="settings-group">
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)' }}>
                Account Theme
              </div>
              <select
                className="select"
                value={activeAccount?.theme || 'cyan'}
                onChange={(e) => changeAccountTheme(e.target.value)}
              >
                {ACCOUNT_THEMES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>

              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', marginTop: 4 }}>
                Social Media Platforms
              </div>
              {Object.entries(PLATFORM_META).map(([key, meta]) => (
                <label key={key} className="settings-toggle">
                  <span>{meta.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(activeAccount?.platforms?.[key])}
                    onChange={(e) => toggleAccountPlatform(key, e.target.checked)}
                  />
                </label>
              ))}

              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', marginTop: 4 }}>
                Simulations
              </div>
              {data.simulations.map((sim) => (
                <label key={sim.id} className="settings-toggle">
                  <span>{sim.name}</span>
                  <input
                    type="checkbox"
                    checked={data.settings.simulations?.[sim.id] !== false}
                    onChange={(e) => toggleSimSetting(sim.id, e.target.checked)}
                  />
                </label>
              ))}

              <button
                type="button"
                className="btn"
                style={{ marginTop: 4 }}
                onClick={() => setShowAccounts(true)}
              >
                Accounts &amp; API Keys
              </button>
            </div>
          )}
        </div>
      </aside>

      <main className="main-area">{children}</main>

      {showAccounts && (
        <AccountsModal
          accountsStore={data.accounts}
          onClose={() => setShowAccounts(false)}
          onUpdated={(nextDash) => {
            if (nextDash) setData(nextDash as DashboardData);
          }}
        />
      )}
    </div>
  );
}
