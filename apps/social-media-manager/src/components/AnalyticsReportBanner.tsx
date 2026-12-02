'use client';

import { PLATFORM_META } from '@/lib/themes';

export interface AnalyticsReportItem {
  entryId: string;
  platform: string;
  uploadId?: string;
  status: 'updated' | 'skipped' | 'error' | 'dry-run';
  reason?: string;
}

export function AnalyticsReportBanner({
  report,
  onDismiss
}: {
  report: AnalyticsReportItem[] | null;
  onDismiss: () => void;
}) {
  if (!report) return null;

  const updated = report.filter((r) => r.status === 'updated');
  const errors = report.filter((r) => r.status === 'error');
  const skipped = report.filter((r) => r.status === 'skipped');

  return (
    <section
      className="panel"
      style={{
        borderColor: errors.length > 0 ? 'rgba(251, 113, 133, 0.5)' : 'var(--border)'
      }}
    >
      <div className="panel-head" style={{ marginBottom: 8 }}>
        <div className="row">
          <h3>Analytics Fetch Report</h3>
          <span className="pill pill-ok">{updated.length} updated</span>
          {errors.length > 0 && (
            <span className="pill pill-danger">{errors.length} failed</span>
          )}
          {skipped.length > 0 && (
            <span className="pill pill-warn">{skipped.length} skipped</span>
          )}
        </div>
        <button type="button" className="btn" onClick={onDismiss}>
          Dismiss
        </button>
      </div>

      {report.length === 0 ? (
        <div style={{ color: 'var(--muted)', fontSize: 12.5 }}>
          No uploaded video IDs found in <code>data/master-content-log.json</code> or{' '}
          <code>output/**/meta.json</code> yet.
        </div>
      ) : (
        <div className="log-box" style={{ maxHeight: 220 }}>
          {report.map((item, idx) => {
            const label = PLATFORM_META[item.platform]?.label || item.platform;
            const color =
              item.status === 'error'
                ? 'var(--danger)'
                : item.status === 'skipped'
                  ? 'var(--warn)'
                  : 'var(--ok)';
            return (
              <div key={idx} style={{ marginBottom: 4 }}>
                <span style={{ color, fontWeight: 700 }}>[{item.status.toUpperCase()}]</span>{' '}
                <span>{item.entryId}</span> &bull; <span>{label}</span>
                {item.uploadId ? ` (${item.uploadId})` : ''}
                {item.reason ? ` — ${item.reason}` : ''}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
