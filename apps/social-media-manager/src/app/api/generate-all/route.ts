import { NextRequest, NextResponse } from 'next/server';
import { startGenerationJob } from '../../../../scripts/dashboard-api.mjs';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const result = startGenerationJob({
      date: body.date || null,
      simulation: body.simulation || null,
      entryId: body.entryId || null
    });
    return NextResponse.json({ ok: result.started, ...result }, { status: result.started ? 202 : 409 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to start generation' },
      { status: 400 }
    );
  }
}
