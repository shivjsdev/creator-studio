import { buildUnifiedDashboardData } from '../../scripts/dashboard-api.mjs';
import { DashboardClient } from '@/components/DashboardClient';
import type { DashboardData } from '@/lib/types';

export const dynamic = 'force-dynamic';

export default function HomePage() {
  const initialData = buildUnifiedDashboardData() as unknown as DashboardData;
  return <DashboardClient initialData={initialData} />;
}
