import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { ROOT_DIR } from '../../../../scripts/master-store.mjs';
import {
  buildUnifiedDashboardData,
  refreshStatusFile,
  runScriptCapture
} from '../../../../scripts/dashboard-api.mjs';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const dir = String(body.dir || '');
    const platform = String(body.platform || 'all');
    const privacy = body.privacy === 'public' ? 'public' : 'private';
    const dryRun = Boolean(body.dryRun);
    const force = Boolean(body.force);
    const accountId = body.accountId ? String(body.accountId) : null;

    if (!dir || dir.includes('..')) {
      return NextResponse.json({ error: 'Invalid output directory.' }, { status: 400 });
    }

    const args = ['--dir', dir, '--platform', platform, '--privacy', privacy];
    if (accountId) args.push('--account', accountId);
    if (dryRun) args.push('--dry-run');
    if (force) args.push('--force');
    if (body.schedule) args.push('--schedule');
    if (body.publishAt) args.push('--publish-at', String(body.publishAt));

    const { code, stdout, stderr } = await runScriptCapture(
      path.join(ROOT_DIR, 'scripts', 'upload.mjs'),
      args
    );

    let results: Array<{ status?: string; error?: string }> = [];
    const match = stdout.match(/UPLOAD_RESULTS_JSON:(\[.*\])/);
    if (match) {
      try {
        results = JSON.parse(match[1]);
      } catch {}
    }

    const status = refreshStatusFile();
    const dashboard = buildUnifiedDashboardData();
    const hasFailures =
      results.some((r) => r.status === 'failed') || (results.length === 0 && code !== 0);
    const fallbackErr = stderr.trim() || stdout.trim() || `Exited with code ${code}`;

    return NextResponse.json({
      ok: !hasFailures,
      results,
      error: hasFailures
        ? results.find((r) => r.status === 'failed')?.error || fallbackErr
        : null,
      output: stdout,
      status,
      dashboard
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Upload failed' },
      { status: 500 }
    );
  }
}
