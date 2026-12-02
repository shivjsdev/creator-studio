import { NextRequest, NextResponse } from 'next/server';
import { deleteAccount, maskAccountsForClient } from '../../../../../scripts/accounts-store.mjs';
import { ROOT_DIR } from '../../../../../scripts/master-store.mjs';
import { buildUnifiedDashboardData } from '../../../../../scripts/dashboard-api.mjs';

export const dynamic = 'force-dynamic';

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const store = deleteAccount(id, ROOT_DIR);
    return NextResponse.json({
      ok: true,
      accounts: maskAccountsForClient(store),
      dashboard: buildUnifiedDashboardData()
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete account' },
      { status: 400 }
    );
  }
}
