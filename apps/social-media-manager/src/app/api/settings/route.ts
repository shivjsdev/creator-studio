import { NextRequest, NextResponse } from 'next/server';
import { loadSettings, saveSettings } from '../../../../scripts/settings-store.mjs';
import { ROOT_DIR } from '../../../../scripts/master-store.mjs';
import { buildUnifiedDashboardData, loadScheduleSummary } from '../../../../scripts/dashboard-api.mjs';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    settings: loadSettings(ROOT_DIR),
    schedule: loadScheduleSummary()
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const current = loadSettings(ROOT_DIR);
    const next = {
      ...current,
      simulations: {
        ...current.simulations,
        ...(body.simulations && typeof body.simulations === 'object' ? body.simulations : {})
      },
      platforms: {
        ...current.platforms,
        ...(body.platforms && typeof body.platforms === 'object' ? body.platforms : {})
      }
    };
    const saved = saveSettings(next, ROOT_DIR);
    return NextResponse.json({
      ok: true,
      settings: saved,
      schedule: loadScheduleSummary(),
      dashboard: buildUnifiedDashboardData()
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save settings' },
      { status: 400 }
    );
  }
}
