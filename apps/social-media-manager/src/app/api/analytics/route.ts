import { NextRequest, NextResponse } from 'next/server';
import {
  loadMasterLog,
  PLATFORM_KEYS,
  saveMasterLog
} from '../../../../scripts/master-store.mjs';
import { buildUnifiedDashboardData } from '../../../../scripts/dashboard-api.mjs';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { entryId, platform, views, likes, comments, avgWatchSec } = body;
    if (!entryId || !PLATFORM_KEYS.includes(platform)) {
      return NextResponse.json({ error: 'Valid entryId and platform are required.' }, { status: 400 });
    }
    const master = loadMasterLog();
    const entry = master.entries.find((e: { id: string }) => e.id === entryId);
    if (!entry) {
      return NextResponse.json({ error: `Entry not found: ${entryId}` }, { status: 404 });
    }
    const p = entry.platforms[platform] || (entry.platforms[platform] = {});
    p.analytics = {
      ...(p.analytics || {}),
      views: Math.max(0, Number(views) || 0),
      likes: Math.max(0, Number(likes) || 0),
      comments: Math.max(0, Number(comments) || 0),
      ...(avgWatchSec !== undefined && avgWatchSec !== '' && !Number.isNaN(Number(avgWatchSec))
        ? { avgWatchSec: Number(avgWatchSec) }
        : {}),
      source: 'manual',
      updatedAt: new Date().toISOString()
    };
    saveMasterLog(master);
    return NextResponse.json({ ok: true, master, dashboard: buildUnifiedDashboardData() });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save analytics' },
      { status: 500 }
    );
  }
}
