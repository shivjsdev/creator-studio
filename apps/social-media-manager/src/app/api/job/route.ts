import { NextResponse } from 'next/server';
import { getJobStatus } from '../../../../scripts/dashboard-api.mjs';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(getJobStatus());
}
