import { buildUnifiedDashboardData } from '../../../../scripts/dashboard-api.mjs';
import { SimulationDetailClient } from '@/components/SimulationDetailClient';
import type { DashboardData } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default async function SimulationDetailPage({
  params
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const initialData = buildUnifiedDashboardData() as unknown as DashboardData;
  return <SimulationDetailClient initialData={initialData} slug={slug} />;
}
