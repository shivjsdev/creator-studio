import { NextResponse } from 'next/server';
import { buildUnifiedDashboardData } from '../../../../scripts/dashboard-api.mjs';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return NextResponse.json(buildUnifiedDashboardData());
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load dashboard' },
      { status: 500 }
    );
  }
}
