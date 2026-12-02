import type { AccountsStoreView } from '@/components/AccountsModal';

export interface PlatformEntry {
  label: string;
  file: string | null;
  exists: boolean;
  title: string;
  caption: string;
  hashtags: string[];
  uploadStatus: string;
  uploadId: string | null;
  uploadUrl: string | null;
  uploadError: string | null;
  scheduledAt?: string | null;
  analytics?: { views?: number; likes?: number; comments?: number } | null;
}

export interface TimelineItem {
  id: string;
  masterEntryId: string | null;
  date: string;
  simulation: string;
  title: string;
  status: string;
  outputDir: string | null;
  primaryVideo: string | null;
  durationSec: number | null;
  producedCount: number;
  uploadedCount: number;
  totalPlatforms: number;
  totals: { views: number; likes: number; comments: number };
  platforms: Record<string, PlatformEntry>;
  canLogAnalytics: boolean;
}

export interface PlatformTotals {
  views: number;
  likes: number;
  comments: number;
  uploaded: number;
  scheduled: number;
}

export interface SimulationSummary {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  accent: string;
  renderedCount: number;
  plannedCount: number;
  producedMp4s: number;
  uploadedSlots: number;
  totalViews: number;
  totalLikes: number;
  totalComments: number;
  platformTotals: Record<string, PlatformTotals>;
  items: TimelineItem[];
}

export interface JobStatus {
  running: boolean;
  type: string | null;
  simulation: string | null;
  error: string | null;
  logs: string[];
}

export interface DashboardData {
  today: string;
  totals: {
    simulations: number;
    renderedVideos: number;
    plannedVideos: number;
    producedMp4s: number;
    uploadedSlots: number;
    views: number;
    likes: number;
    comments: number;
  };
  simulations: SimulationSummary[];
  settings: {
    simulations: Record<string, boolean>;
    platforms: Record<string, boolean>;
  };
  accounts: AccountsStoreView;
  job: JobStatus;
}
