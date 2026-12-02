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

export function DashboardClient({ initialData }: { initialData: DashboardData }) {
  const [data, setData] = useState<DashboardData>(initialData);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [analyticsReport, setAnalyticsReport] = useState<AnalyticsReportItem[] | null>(null);

  const activeAccount =
    data.accounts.accounts.find((a) => a.id === data.accounts.activeAccountId) ||
    data.accounts.accounts[0];
  const accountSiteUrl = (activeAccount?.websiteUrl || RESONANCE_LOOPS_URL).replace(/\/+$/, '');

  const triggerGeneration = async (simulation?: string) => {
    setToast(null);
    try {
      const res = await fetch('/api/generate-all', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ simulation: simulation || null })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not start generation');
      setData((prev) => ({ ...prev, job: json.job }));
    } catch (err) {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Generation error' });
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

  return (
    <StudioShell data={data} setData={setData}>
      <div className="page-header">
        <div>
          <h2>Simulations Overview</h2>
          <div style={{ color: 'var(--muted)', fontSize: 13 }}>
            Outputs, upload history, and analytics grouped by simulation for{' '}
            <strong style={{ color: 'var(--accent)' }}>{activeAccount?.name}</strong>.
          </div>
        </div>
        <div className="row">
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
            onClick={() => triggerGeneration()}
          >
            {data.job?.running ? 'Generating...' : 'Generate Daily'}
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

      {data.job?.running && (
        <section className="panel">
          <div className="panel-head">
            <h3>Active Generation Job</h3>
            <span className="pill pill-warn">
              {data.job.simulation || data.job.type || 'Running'}
            </span>
          </div>
          <div className="log-box">
            {data.job.logs.map((line, idx) => (
              <div key={idx}>{line}</div>
            ))}
          </div>
        </section>
      )}

      <section className="stats-strip">
        <div className="stat-card">
          <div className="stat-label">Total Views</div>
          <div className="stat-value" style={{ color: 'var(--accent)' }}>
            {data.totals.views.toLocaleString()}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Simulations</div>
          <div className="stat-value">{data.totals.simulations}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Rendered Runs</div>
          <div className="stat-value">{data.totals.renderedVideos}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Produced MP4s</div>
          <div className="stat-value">{data.totals.producedMp4s}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Uploaded Slots</div>
          <div className="stat-value">{data.totals.uploadedSlots}</div>
        </div>
      </section>

      <section className="sim-group-grid">
        {data.simulations.map((sim) => {
          const totalViews = sim.totalViews || 0;
          const enabled = data.settings.simulations?.[sim.id] !== false;
          return (
            <article key={sim.id} className="sim-group-card">
              <div className="panel-head" style={{ marginBottom: 0 }}>
                <div>
                  <h3 style={{ fontSize: 16 }}>{sim.name}</h3>
                  <div style={{ fontSize: 12, color: sim.accent }}>{sim.subtitle}</div>
                </div>
                <span className={`pill ${enabled ? 'pill-ok' : ''}`}>
                  {enabled ? 'Enabled' : 'Disabled'}
                </span>
              </div>

              <div className="row" style={{ justifyContent: 'space-between', fontSize: 12 }}>
                <span style={{ color: 'var(--muted)' }}>
                  {sim.renderedCount} runs &bull; {sim.uploadedSlots} uploaded
                </span>
                <strong style={{ color: 'var(--accent)' }}>
                  {totalViews.toLocaleString()} views
                </strong>
              </div>

              <div className="contrib-bar" title="Views contribution by platform">
                {Object.entries(PLATFORM_META).map(([key, meta]) => {
                  const views = sim.platformTotals?.[key]?.views || 0;
                  const pct = totalViews > 0 ? (views / totalViews) * 100 : 0;
                  if (pct <= 0) return null;
                  return (
                    <div
                      key={key}
                      style={{
                        width: `${pct}%`,
                        background: meta.color
                      }}
                      title={`${meta.label}: ${views.toLocaleString()} views (${pct.toFixed(1)}%)`}
                    />
                  );
                })}
              </div>

              <div className="row" style={{ gap: 10, fontSize: 11.5, color: 'var(--muted)' }}>
                {Object.entries(PLATFORM_META).map(([key, meta]) => {
                  const views = sim.platformTotals?.[key]?.views || 0;
                  return (
                    <span key={key} className="row" style={{ gap: 4 }}>
                      <span
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: '50%',
                          background: meta.color
                        }}
                      />
                      <span>
                        {meta.label.split(' ')[0]}: {views.toLocaleString()}
                      </span>
                    </span>
                  );
                })}
              </div>

              <div className="row" style={{ marginTop: 'auto', paddingTop: 4 }}>
                <Link href={`/simulations/${sim.id}`} className="btn btn-primary" style={{ flex: 1 }}>
                  History &amp; Analytics
                </Link>
                <a
                  href={`${accountSiteUrl}/simulations/${sim.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn"
                >
                  View &raquo;
                </a>
                <button
                  type="button"
                  className="btn"
                  disabled={data.job?.running}
                  onClick={() => triggerGeneration(sim.id)}
                >
                  Generate
                </button>
              </div>
            </article>
          );
        })}
      </section>
    </StudioShell>
  );
}
