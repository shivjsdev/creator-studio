import { NextRequest, NextResponse } from 'next/server';
import { maskAccountsForClient, setActiveAccount } from '../../../../../scripts/accounts-store.mjs';
import { ROOT_DIR } from '../../../../../scripts/master-store.mjs';
import { buildUnifiedDashboardData } from '../../../../../scripts/dashboard-api.mjs';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (!body?.accountId) {
      return NextResponse.json({ error: 'accountId is required' }, { status: 400 });
    }
    const store = setActiveAccount(String(body.accountId), ROOT_DIR);
    return NextResponse.json({
      ok: true,
      accounts: maskAccountsForClient(store),
      dashboard: buildUnifiedDashboardData()
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to switch account' },
      { status: 400 }
    );
  }
}
