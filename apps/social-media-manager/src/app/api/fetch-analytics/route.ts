import { NextRequest, NextResponse } from 'next/server';
import { fetchAnalyticsForEntries } from '../../../../scripts/fetch-analytics.mjs';
import { loadMasterLog } from '../../../../scripts/master-store.mjs';
import { buildUnifiedDashboardData } from '../../../../scripts/dashboard-api.mjs';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const result = await fetchAnalyticsForEntries({
      dryRun: false,
      account: body?.accountId ? String(body.accountId) : null
    });
    return NextResponse.json({
      ok: true,
      ...result,
      master: loadMasterLog(),
      dashboard: buildUnifiedDashboardData()
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to fetch analytics' },
      { status: 500 }
    );
  }
}
