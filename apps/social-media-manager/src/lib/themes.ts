export interface AccountTheme {
  id: string;
  label: string;
  accent: string;
  accent2: string;
  glow: string;
}

export const ACCOUNT_THEMES: AccountTheme[] = [
  {
    id: 'cyan',
    label: 'Cyan Pulse',
    accent: '#6ee7ff',
    accent2: '#5eead4',
    glow: 'rgba(110, 231, 255, 0.1)'
  },
  {
    id: 'violet',
    label: 'Violet Nebula',
    accent: '#c4b5fd',
    accent2: '#f472b6',
    glow: 'rgba(196, 181, 253, 0.1)'
  },
  {
    id: 'emerald',
    label: 'Emerald Zen',
    accent: '#34d399',
    accent2: '#a7f3d0',
    glow: 'rgba(52, 211, 153, 0.1)'
  },
  {
    id: 'amber',
    label: 'Amber Solar',
    accent: '#fbbf24',
    accent2: '#fb7185',
    glow: 'rgba(251, 191, 36, 0.1)'
  }
];

export function getThemeById(themeId?: string): AccountTheme {
  return ACCOUNT_THEMES.find((t) => t.id === themeId) || ACCOUNT_THEMES[0];
}

export const PLATFORM_META: Record<string, { label: string; color: string }> = {
  youtube_shorts: { label: 'YouTube Shorts', color: '#ff4d4d' },
  instagram_reels: { label: 'Instagram Reels', color: '#e1306c' },
  facebook_reels: { label: 'Facebook Reels', color: '#3b82f6' },
  tiktok: { label: 'TikTok', color: '#00f5d4' }
};

export const RESONANCE_LOOPS_URL =
  process.env.NEXT_PUBLIC_RESONANCE_LOOPS_URL || 'http://localhost:3000';
