import type { SeatIndex } from './ludoTypes.ts';
import { HOME_STEP, MAIN_TRACK_LAST_STEP, MAIN_TRACK_LENGTH } from './ludoTypes.ts';

export interface GridCoord {
  row: number;
  col: number;
}

/**
 * Global 52-tile clockwise outer track on the 15x15 Ludo board (row 0..14, col 0..14).
 * 0 = Red start (6,1), 13 = Green start (1,8), 26 = Yellow start (8,13), 39 = Blue start (13,6).
 */
export const MAIN_TRACK_COORDS: readonly GridCoord[] = [
  // 0..4: Red exit strip going right
  { row: 6, col: 1 },
  { row: 6, col: 2 },
  { row: 6, col: 3 },
  { row: 6, col: 4 },
  { row: 6, col: 5 },
  // 5..10: Going up left column of top arm
  { row: 5, col: 6 },
  { row: 4, col: 6 },
  { row: 3, col: 6 },
  { row: 2, col: 6 },
  { row: 1, col: 6 },
  { row: 0, col: 6 },
  // 11..12: Top arm cap
  { row: 0, col: 7 },
  { row: 0, col: 8 },
  // 13..17: Green exit strip going down
  { row: 1, col: 8 },
  { row: 2, col: 8 },
  { row: 3, col: 8 },
  { row: 4, col: 8 },
  { row: 5, col: 8 },
  // 18..23: Going right top row of right arm
  { row: 6, col: 9 },
  { row: 6, col: 10 },
  { row: 6, col: 11 },
  { row: 6, col: 12 },
  { row: 6, col: 13 },
  { row: 6, col: 14 },
  // 24..25: Right arm cap
  { row: 7, col: 14 },
  { row: 8, col: 14 },
  // 26..30: Yellow exit strip going left
  { row: 8, col: 13 },
  { row: 8, col: 12 },
  { row: 8, col: 11 },
  { row: 8, col: 10 },
  { row: 8, col: 9 },
  // 31..36: Going down right column of bottom arm
  { row: 9, col: 8 },
  { row: 10, col: 8 },
  { row: 11, col: 8 },
  { row: 12, col: 8 },
  { row: 13, col: 8 },
  { row: 14, col: 8 },
  // 37..38: Bottom arm cap
  { row: 14, col: 7 },
  { row: 14, col: 6 },
  // 39..43: Blue exit strip going up
  { row: 13, col: 6 },
  { row: 12, col: 6 },
  { row: 11, col: 6 },
  { row: 10, col: 6 },
  { row: 9, col: 6 },
  // 44..49: Going left bottom row of left arm
  { row: 8, col: 5 },
  { row: 8, col: 4 },
  { row: 8, col: 3 },
  { row: 8, col: 2 },
  { row: 8, col: 1 },
  { row: 8, col: 0 },
  // 50..51: Left arm cap
  { row: 7, col: 0 },
  { row: 6, col: 0 },
];

export const SEAT_START_INDEX: Record<SeatIndex, number> = {
  0: 0,  // Red
  1: 13, // Green
  2: 26, // Yellow
  3: 39, // Blue
};

export const SAFE_GLOBAL_INDICES: readonly number[] = [0, 8, 13, 21, 26, 34, 39, 47];

export const SAFE_GLOBAL_SET = new Set<number>(SAFE_GLOBAL_INDICES);

/**
 * Colored 5-tile home stretch lanes (relative steps 51..55).
 * Step 56 is the center home triangle.
 */
export const HOME_LANE_COORDS: Record<SeatIndex, readonly GridCoord[]> = {
  0: [
    { row: 7, col: 1 },
    { row: 7, col: 2 },
    { row: 7, col: 3 },
    { row: 7, col: 4 },
    { row: 7, col: 5 },
  ],
  1: [
    { row: 1, col: 7 },
    { row: 2, col: 7 },
    { row: 3, col: 7 },
    { row: 4, col: 7 },
    { row: 5, col: 7 },
  ],
  2: [
    { row: 7, col: 13 },
    { row: 7, col: 12 },
    { row: 7, col: 11 },
    { row: 7, col: 10 },
    { row: 7, col: 9 },
  ],
  3: [
    { row: 13, col: 7 },
    { row: 12, col: 7 },
    { row: 11, col: 7 },
    { row: 10, col: 7 },
    { row: 9, col: 7 },
  ],
};

/**
 * Exact center coordinates (in 15x15 unit space, 0..15) for the 4 home yard pedestals.
 */
export const YARD_TOKEN_CENTERS: Record<SeatIndex, readonly GridCoord[]> = {
  0: [
    { row: 1.9, col: 1.9 },
    { row: 1.9, col: 4.1 },
    { row: 4.1, col: 1.9 },
    { row: 4.1, col: 4.1 },
  ],
  1: [
    { row: 1.9, col: 10.9 },
    { row: 1.9, col: 13.1 },
    { row: 4.1, col: 10.9 },
    { row: 4.1, col: 13.1 },
  ],
  2: [
    { row: 10.9, col: 10.9 },
    { row: 10.9, col: 13.1 },
    { row: 13.1, col: 10.9 },
    { row: 13.1, col: 13.1 },
  ],
  3: [
    { row: 10.9, col: 1.9 },
    { row: 10.9, col: 4.1 },
    { row: 13.1, col: 1.9 },
    { row: 13.1, col: 4.1 },
  ],
};

/**
 * Exact center coordinates (in 15x15 unit space) inside each player's finish triangle.
 */
export const FINISH_TOKEN_CENTERS: Record<SeatIndex, readonly GridCoord[]> = {
  0: [
    { row: 7.05, col: 6.45 },
    { row: 7.95, col: 6.45 },
    { row: 7.5, col: 6.72 },
    { row: 7.5, col: 7.06 },
  ],
  1: [
    { row: 6.45, col: 7.05 },
    { row: 6.45, col: 7.95 },
    { row: 6.72, col: 7.5 },
    { row: 7.06, col: 7.5 },
  ],
  2: [
    { row: 7.05, col: 8.55 },
    { row: 7.95, col: 8.55 },
    { row: 7.5, col: 8.28 },
    { row: 7.5, col: 7.94 },
  ],
  3: [
    { row: 8.55, col: 7.05 },
    { row: 8.55, col: 7.95 },
    { row: 8.28, col: 7.5 },
    { row: 7.94, col: 7.5 },
  ],
};

export function toGlobalTrackIndex(seat: SeatIndex, relStep: number): number | null {
  if (relStep < 0 || relStep > MAIN_TRACK_LAST_STEP) {
    return null;
  }
  return (SEAT_START_INDEX[seat] + relStep) % MAIN_TRACK_LENGTH;
}

export function isSafeGlobalIndex(globalIndex: number): boolean {
  return SAFE_GLOBAL_SET.has(globalIndex);
}

/**
 * Returns the continuous board center coordinate (in 0..15 grid units) for any token state.
 */
export function getTokenBoardCenter(
  seat: SeatIndex,
  tokenIndex: number,
  relStep: number
): GridCoord {
  if (relStep < 0) {
    return YARD_TOKEN_CENTERS[seat][tokenIndex];
  }
  if (relStep >= HOME_STEP) {
    return FINISH_TOKEN_CENTERS[seat][tokenIndex];
  }
  if (relStep <= MAIN_TRACK_LAST_STEP) {
    const globalIdx = (SEAT_START_INDEX[seat] + relStep) % MAIN_TRACK_LENGTH;
    const cell = MAIN_TRACK_COORDS[globalIdx];
    return { row: cell.row + 0.5, col: cell.col + 0.5 };
  }
  // Home stretch 51..55
  const laneIdx = relStep - (MAIN_TRACK_LAST_STEP + 1);
  const cell = HOME_LANE_COORDS[seat][laneIdx];
  return { row: cell.row + 0.5, col: cell.col + 0.5 };
}

/**
 * Seat order when filling a room based on maxPlayers.
 * 2-player games seat opposite corners (Red & Yellow).
 */
export function getSeatOrderForMaxPlayers(maxPlayers: 2 | 3 | 4): SeatIndex[] {
  if (maxPlayers === 2) {
    return [0, 2];
  }
  if (maxPlayers === 3) {
    return [0, 1, 2];
  }
  return [0, 1, 2, 3];
}
