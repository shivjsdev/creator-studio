'use client';

import Link from 'next/link';
import { useState } from 'react';
import { StudioShell } from './StudioShell';
import {
  AnalyticsReportBanner,
  type AnalyticsReportItem
} from './AnalyticsReportBanner';
import { PLATFORM_META, RESONANCE_LOOPS_URL } from '@/lib/themes';
import type { DashboardData } from '@/lib/types';

export function SimulationDetailClient({
  initialData,
  slug
}: {
  initialData: DashboardData;
  slug: string;
}) {
  const [data, setData] = useState<DashboardData>(initialData);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [analyticsReport, setAnalyticsReport] = useState<AnalyticsReportItem[] | null>(null);
  const [editingAnalytics, setEditingAnalytics] = useState<{
    entryId: string;
    platform: string;
    views: string;
    likes: string;
    comments: string;
  } | null>(null);

  const sim = data.simulations.find((s) => s.id === slug);
  const activeAccount =
    data.accounts.accounts.find((a) => a.id === data.accounts.activeAccountId) ||
    data.accounts.accounts[0];
  const accountSiteUrl = (activeAccount?.websiteUrl || RESONANCE_LOOPS_URL).replace(/\/+$/, '');

  if (!sim) {
    return (
      <StudioShell data={data} setData={setData}>
        <div className="panel">
          <h3>Simulation not found: {slug}</h3>
          <Link href="/" className="btn" style={{ marginTop: 12 }}>
            &larr; Back to Overview
          </Link>
        </div>
      </StudioShell>
    );
  }

  const totalViews = sim.totalViews || 0;

  const triggerGeneration = async () => {
    setToast(null);
    try {
      const res = await fetch('/api/generate-all', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ simulation: sim.id })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not start generation');
      setData((prev) => ({ ...prev, job: json.job }));
    } catch (err) {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Generation error' });
    }
  };

  const triggerUpload = async (
    outputDir: string,
    platform: string,
    opts: { dryRun?: boolean; privacy?: 'public' | 'private'; schedule?: boolean } = {}
  ) => {
    setBusyMsg(`Uploading (${platform}) via ${activeAccount?.name || 'active account'}...`);
    setToast(null);
    try {
      const res = await fetch('/api/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dir: outputDir,
          platform,
          privacy: opts.privacy || 'public',
          dryRun: Boolean(opts.dryRun),
          schedule: Boolean(opts.schedule),
          accountId: activeAccount?.id
        })
      });
      const json = await res.json();
      if (json.dashboard) setData(json.dashboard);
      if (!json.ok) throw new Error(json.error || 'Upload failed');
      setToast({
        kind: 'ok',
        text: opts.dryRun
          ? `Dry-run OK for ${platform}`
          : `Uploaded ${platform} using ${activeAccount?.name}`
      });
    } catch (err) {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Upload failed' });
    } finally {
      setBusyMsg(null);
    }
  };

  const triggerFetchAnalytics = async () => {
    setBusyMsg(`Fetching analytics for ${activeAccount?.name || 'active account'}...`);
    setToast(null);
    setAnalyticsReport(null);
    try {
      const res = await fetch('/api/fetch-analytics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accountId: activeAccount?.id })
      });
      const json = await res.json();
      if (json.dashboard) setData(json.dashboard);
      if (!res.ok) throw new Error(json.error || 'Failed to fetch analytics');
      const report: AnalyticsReportItem[] = Array.isArray(json.report) ? json.report : [];
      setAnalyticsReport(report);
      const errCount = report.filter((r) => r.status === 'error').length;
      const updCount = report.filter((r) => r.status === 'updated').length;
      const skipCount = report.filter((r) => r.status === 'skipped').length;
      setToast({
        kind: errCount > 0 ? 'err' : 'ok',
        text: `Analytics: ${updCount} updated, ${errCount} failed, ${skipCount} skipped`
      });
    } catch (err) {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Analytics failed' });
    } finally {
      setBusyMsg(null);
    }
  };

  const saveManualAnalytics = async () => {
    if (!editingAnalytics) return;
    setBusyMsg('Saving analytics...');
    try {
      const res = await fetch('/api/analytics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entryId: editingAnalytics.entryId,
          platform: editingAnalytics.platform,
          views: Number(editingAnalytics.views) || 0,
          likes: Number(editingAnalytics.likes) || 0,
          comments: Number(editingAnalytics.comments) || 0
        })
      });
      const json = await res.json();
      if (json.dashboard) setData(json.dashboard);
      if (!res.ok) throw new Error(json.error || 'Failed to save analytics');
      setEditingAnalytics(null);
      setToast({ kind: 'ok', text: 'Analytics saved.' });
    } catch (err) {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Save failed' });
    } finally {
      setBusyMsg(null);
    }
  };

  return (
    <StudioShell data={data} setData={setData}>
      <div className="page-header">
        <div>
          <div className="row" style={{ gap: 10, marginBottom: 4 }}>
            <Link href="/" className="pill">
              &larr; Overview
            </Link>
            <span className="pill" style={{ color: sim.accent }}>
              {sim.subtitle}
            </span>
          </div>
          <h2>{sim.name}</h2>
          <p style={{ margin: '4px 0 0', color: 'var(--muted)', maxWidth: 680 }}>
            {sim.description}
          </p>
        </div>

        <div className="row">
          <a
            href={`${accountSiteUrl}/simulations/${sim.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="btn"
          >
            View on Website &raquo;
          </a>
          <button
            type="button"
            className="btn"
            disabled={Boolean(busyMsg)}
            onClick={triggerFetchAnalytics}
          >
            Fetch Analytics
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={data.job?.running}
            onClick={triggerGeneration}
          >
            {data.job?.running ? 'Generating...' : 'Generate New Run'}
          </button>
        </div>
      </div>

      {toast && (
        <div className={`pill ${toast.kind === 'ok' ? 'pill-ok' : 'pill-danger'}`}>
          {toast.text}
        </div>
      )}
      {busyMsg && <div className="pill pill-warn">{busyMsg}</div>}
      <AnalyticsReportBanner
        report={analyticsReport}
        onDismiss={() => setAnalyticsReport(null)}
      />

      {/* Top Analytics & Platform Contribution */}
      <section className="panel">
        <div className="panel-head">
          <h3>Analytics &amp; Platform View Contribution</h3>
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>
            {totalViews.toLocaleString()} total views &bull; {sim.totalLikes.toLocaleString()} likes
            &bull; {sim.totalComments.toLocaleString()} comments
          </span>
        </div>

        <div className="contrib-bar" style={{ height: 14, marginBottom: 14 }}>
          {Object.entries(PLATFORM_META).map(([key, meta]) => {
            const views = sim.platformTotals?.[key]?.views || 0;
            const pct = totalViews > 0 ? (views / totalViews) * 100 : 0;
            if (pct <= 0) return null;
            return (
              <div
                key={key}
                style={{ width: `${pct}%`, background: meta.color }}
                title={`${meta.label}: ${views.toLocaleString()} views (${pct.toFixed(1)}%)`}
              />
            );
          })}
        </div>

        <div className="contrib-grid">
          {Object.entries(PLATFORM_META).map(([key, meta]) => {
            const stats = sim.platformTotals?.[key] || {
              views: 0,
              likes: 0,
              comments: 0,
              uploaded: 0,
              scheduled: 0
            };
            const sharePct = totalViews > 0 ? ((stats.views / totalViews) * 100).toFixed(1) : '0.0';
            return (
              <div key={key} className="contrib-card">
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="row" style={{ gap: 6 }}>
                    <span
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        background: meta.color
                      }}
                    />
                    <strong style={{ fontSize: 12.5 }}>{meta.label}</strong>
                  </span>
                  <span className="pill">{sharePct}%</span>
                </div>
                <div style={{ fontSize: 20, fontWeight: 700, marginTop: 2 }}>
                  {stats.views.toLocaleString()}{' '}
                  <span style={{ fontSize: 11.5, fontWeight: 400, color: 'var(--muted)' }}>
                    views
                  </span>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                  {stats.likes.toLocaleString()} likes &bull; {stats.comments.toLocaleString()}{' '}
                  comments &bull; {stats.uploaded} uploaded
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Generated & Uploaded History */}
      <section className="panel">
        <div className="panel-head">
          <h3>Generated &amp; Uploaded History ({sim.items.length})</h3>
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>
            Publishing as <strong>{activeAccount?.name}</strong>
          </span>
        </div>

        {sim.items.length === 0 ? (
          <div style={{ color: 'var(--muted)', padding: '12px 0' }}>
            No generated runs for this simulation yet. Click &ldquo;Generate New Run&rdquo; above.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {sim.items.map((item) => (
              <div key={item.id} className="entry-card">
                {item.primaryVideo ? (
                  <video
                    className="entry-video"
                    controls
                    preload="metadata"
                    src={`/api/media/${item.primaryVideo}`}
                  />
                ) : (
                  <div
                    className="entry-video"
                    style={{
                      display: 'grid',
                      placeItems: 'center',
                      color: 'var(--muted)',
                      fontSize: 12
                    }}
                  >
                    Planned
                  </div>
                )}

                <div>
                  <div className="panel-head" style={{ marginBottom: 6 }}>
                    <div>
                      <strong>{item.title}</strong>
                      <div style={{ color: 'var(--muted)', fontSize: 12 }}>
                        {item.date} &bull; {item.producedCount}/{item.totalPlatforms} MP4s &bull;{' '}
                        {item.totals.views.toLocaleString()} views
                      </div>
                    </div>
                    <div className="row">
                      <span className="pill">{item.status}</span>
                      {item.outputDir && (
                        <>
                          <button
                            type="button"
                            className="btn"
                            disabled={Boolean(busyMsg)}
                            onClick={() => triggerUpload(item.outputDir!, 'all', { dryRun: true })}
                          >
                            Dry-Run All
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary"
                            disabled={Boolean(busyMsg)}
                            onClick={() =>
                              triggerUpload(item.outputDir!, 'all', {
                                privacy: 'public',
                                schedule: true
                              })
                            }
                          >
                            Upload All
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="platform-grid">
                    {Object.entries(item.platforms).map(([key, plat]) => (
                      <div key={key} className="platform-box">
                        <div className="panel-head" style={{ marginBottom: 0 }}>
                          <strong style={{ fontSize: 12 }}>
                            {PLATFORM_META[key]?.label || key}
                          </strong>
                          <span
                            className={`pill ${
                              plat.uploadStatus === 'uploaded' ||
                              plat.uploadStatus === 'scheduled'
                                ? 'pill-ok'
                                : plat.uploadStatus === 'failed'
                                  ? 'pill-danger'
                                  : ''
                            }`}
                          >
                            {plat.uploadStatus}
                          </span>
                        </div>
                        {plat.analytics && (
                          <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                            {(plat.analytics.views || 0).toLocaleString()} views &bull;{' '}
                            {(plat.analytics.likes || 0).toLocaleString()} likes
                          </div>
                        )}
                        {plat.uploadUrl && (
                          <a
                            href={plat.uploadUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ fontSize: 11, color: 'var(--accent)' }}
                          >
                            Open Post &raquo;
                          </a>
                        )}
                        {plat.uploadError && (
                          <div style={{ fontSize: 11, color: 'var(--danger)' }}>
                            {plat.uploadError}
                          </div>
                        )}
                        <div className="row" style={{ marginTop: 'auto' }}>
                          {item.outputDir && plat.exists && (
                            <button
                              type="button"
                              className="btn"
                              style={{ flex: 1 }}
                              disabled={Boolean(busyMsg)}
                              onClick={() =>
                                triggerUpload(item.outputDir!, key, {
                                  privacy: 'public',
                                  schedule: true
                                })
                              }
                            >
                              Upload
                            </button>
                          )}
                          {item.masterEntryId && (
                            <button
                              type="button"
                              className="btn"
                              onClick={() =>
                                setEditingAnalytics({
                                  entryId: item.masterEntryId!,
                                  platform: key,
                                  views: String(plat.analytics?.views ?? 0),
                                  likes: String(plat.analytics?.likes ?? 0),
                                  comments: String(plat.analytics?.comments ?? 0)
                                })
                              }
                            >
                              Stats
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {editingAnalytics && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal" style={{ maxWidth: 420 }}>
            <div className="panel-head" style={{ marginBottom: 0 }}>
              <h3>
                Log Analytics ({PLATFORM_META[editingAnalytics.platform]?.label})
              </h3>
              <button
                type="button"
                className="btn"
                onClick={() => setEditingAnalytics(null)}
              >
                Close
              </button>
            </div>
            <div className="field">
              <label>Views</label>
              <input
                className="input"
                type="number"
                value={editingAnalytics.views}
                onChange={(e) =>
                  setEditingAnalytics({ ...editingAnalytics, views: e.target.value })
                }
              />
            </div>
            <div className="field">
              <label>Likes</label>
              <input
                className="input"
                type="number"
                value={editingAnalytics.likes}
                onChange={(e) =>
                  setEditingAnalytics({ ...editingAnalytics, likes: e.target.value })
                }
              />
            </div>
            <div className="field">
              <label>Comments</label>
              <input
                className="input"
                type="number"
                value={editingAnalytics.comments}
                onChange={(e) =>
                  setEditingAnalytics({ ...editingAnalytics, comments: e.target.value })
                }
              />
            </div>
            <button type="button" className="btn btn-primary" onClick={saveManualAnalytics}>
              Save Stats
            </button>
          </div>
        </div>
      )}
    </StudioShell>
  );
}
