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
    primary: '#b91c2e',
    deep: '#78101c',
    light: '#f28b96',
    yardBg: '#f9e3e6',
    yardBorder: '#8c1422',
    laneBg: '#ecc4c9',
    textOnPrimary: '#ffffff',
    softSurface: '#fdf2f3',
    badgeBg: '#a31727',
    badgeText: '#ffffff',
    name: 'Red',
  },
  GREEN: {
    primary: '#126e43',
    deep: '#0a452a',
    light: '#64c998',
    yardBg: '#dff2e8',
    yardBorder: '#0d5433',
    laneBg: '#bcded0',
    textOnPrimary: '#ffffff',
    softSurface: '#f0f8f4',
    badgeBg: '#0f5c38',
    badgeText: '#ffffff',
    name: 'Green',
  },
  YELLOW: {
    primary: '#c28a0a',
    deep: '#825a04',
    light: '#f5d26e',
    yardBg: '#faf0d7',
    yardBorder: '#9c6e06',
    laneBg: '#f0dda8',
    textOnPrimary: '#ffffff',
    softSurface: '#fdf8eb',
    badgeBg: '#ad7a08',
    badgeText: '#ffffff',
    name: 'Yellow',
  },
  BLUE: {
    primary: '#184fa3',
    deep: '#0e326b',
    light: '#74a7f2',
    yardBg: '#dfeafa',
    yardBorder: '#123e82',
    laneBg: '#bfd6f5',
    textOnPrimary: '#ffffff',
    softSurface: '#f0f5fc',
    badgeBg: '#14448f',
    badgeText: '#ffffff',
    name: 'Blue',
  },
};

export const BOARD_COLORS = {
  paper: '#f5f2eb',
  paperAlt: '#ece7dd',
  gridLine: '#1f2937',
  gridStrong: '#0f172a',
  gold: '#e0a01c',
  goldBright: '#f5c542',
  goldDark: '#8c5e05',
  ink: '#161b18',
};
