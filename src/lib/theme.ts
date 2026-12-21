import type { PlayerColor } from '../../shared/ludoTypes.ts';

export interface ColorPalette {
  primary: string;
  deep: string;
  light: string;
  yardBg: string;
  yardBorder: string;
  laneBg: string;
  textOnPrimary: string;
  softSurface: string;
  badgeBg: string;
  badgeText: string;
  name: string;
}

export const PLAYER_PALETTES: Record<PlayerColor, ColorPalette> = {
  RED: {
    primary: '#dc2626',
    deep: '#991b1b',
    light: '#fca5a5',
    yardBg: '#fee2e2',
    yardBorder: '#b91c1c',
    laneBg: '#fecaca',
    textOnPrimary: '#ffffff',
    softSurface: '#fff5f5',
    badgeBg: '#dc2626',
    badgeText: '#ffffff',
    name: 'Red',
  },
  GREEN: {
    primary: '#16a34a',
    deep: '#166534',
    light: '#86efac',
    yardBg: '#dcfce7',
    yardBorder: '#15803d',
    laneBg: '#bbf7d0',
    textOnPrimary: '#ffffff',
    softSurface: '#f2fdf5',
    badgeBg: '#16a34a',
    badgeText: '#ffffff',
    name: 'Green',
  },
  YELLOW: {
    primary: '#eab308',
    deep: '#a16207',
    light: '#fde047',
    yardBg: '#fef9c3',
    yardBorder: '#ca8a04',
    laneBg: '#fef08a',
    textOnPrimary: '#1f1606',
    softSurface: '#fefce8',
    badgeBg: '#eab308',
    badgeText: '#1f1606',
    name: 'Yellow',
  },
  BLUE: {
    primary: '#2563eb',
    deep: '#1d4ed8',
    light: '#93c5fd',
    yardBg: '#dbeafe',
    yardBorder: '#1d4ed8',
    laneBg: '#bfdbfe',
    textOnPrimary: '#ffffff',
    softSurface: '#f3f8ff',
    badgeBg: '#2563eb',
    badgeText: '#ffffff',
    name: 'Blue',
  },
};

export const BOARD_COLORS = {
  paper: '#ffffff',
  paperAlt: '#f4f0e8',
  gridLine: 'rgba(30, 24, 18, 0.28)',
  gridStrong: 'rgba(30, 24, 18, 0.58)',
  gold: '#f59e0b',
  goldBright: '#fbbf24',
  goldDark: '#b45309',
  ink: '#1f1712',
};
