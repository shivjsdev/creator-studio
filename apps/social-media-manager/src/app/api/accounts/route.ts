import { NextRequest, NextResponse } from 'next/server';
import {
  loadAccounts,
  maskAccountsForClient,
  upsertAccount
} from '../../../../scripts/accounts-store.mjs';
import { ROOT_DIR } from '../../../../scripts/master-store.mjs';
import { buildUnifiedDashboardData } from '../../../../scripts/dashboard-api.mjs';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return NextResponse.json(maskAccountsForClient(loadAccounts(ROOT_DIR)));
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load accounts' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const store = upsertAccount(body, ROOT_DIR);
    return NextResponse.json({
      ok: true,
      accounts: maskAccountsForClient(store),
      dashboard: buildUnifiedDashboardData()
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save account' },
      { status: 400 }
    );
  }
}
