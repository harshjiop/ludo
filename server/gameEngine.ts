import crypto from 'node:crypto';
import type { PlayerSnapshot, SeatIndex } from '../shared/ludoTypes.ts';
import { HOME_STEP } from '../shared/ludoTypes.ts';
import { isSafeGlobalIndex, toGlobalTrackIndex } from '../shared/boardMap.ts';

export interface CaptureResult {
  seat: SeatIndex;
  tokenIndex: number;
  globalIndex: number;
}

export interface MoveOutcome {
  from: number;
  to: number;
  captured: CaptureResult[];
  finished: boolean;
  extraTurnReason: 'SIX' | 'CAPTURE' | 'HOME' | null;
  playerWon: boolean;
}

/**
 * Roll a standard six-sided die using Node's cryptographic, uniformly
 * distributed integer generator. The upper bound is exclusive, so each face
 * from 1 through 6 has the same probability (1/6).
 *
 * Keep this server-side: both human and bot turns go through RoomManager's
 * executeRoll path, so neither player type can choose or influence the result.
 */
export function rollServerDie(): number {
  return crypto.randomInt(1, 7);
}

export function getValidTokensForRoll(tokens: readonly number[], dice: number): number[] {
  const valid: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const pos = tokens[i];
    if (pos >= HOME_STEP) {
      continue;
    }
    if (pos === -1) {
      if (dice === 6) {
        valid.push(i);
      }
      continue;
    }
    if (pos + dice <= HOME_STEP) {
      valid.push(i);
    }
  }
  return valid;
}

export function hasPlayerFinishedAll(tokens: readonly number[]): boolean {
  return tokens.every((t) => t >= HOME_STEP);
}

export function getNextActiveTurnSeat(
  players: readonly PlayerSnapshot[],
  currentSeat: SeatIndex
): SeatIndex {
  const sortedSeats = players
    .map((p) => p.seat)
    .sort((a, b) => a - b);
  const idx = sortedSeats.indexOf(currentSeat);
  if (idx === -1) {
    return sortedSeats[0] ?? 0;
  }
  for (let offset = 1; offset <= sortedSeats.length; offset++) {
    const candidateSeat = sortedSeats[(idx + offset) % sortedSeats.length];
    const candidate = players.find((p) => p.seat === candidateSeat);
    if (candidate && candidate.finishPlace === null) {
      return candidateSeat;
    }
  }
  return currentSeat;
}

export function simulateMove(
  players: PlayerSnapshot[],
  actingSeat: SeatIndex,
  tokenIndex: number,
  dice: number
): MoveOutcome | null {
  const player = players.find((p) => p.seat === actingSeat);
  if (!player) return null;
  const from = player.tokens[tokenIndex];
  if (from === undefined || from >= HOME_STEP) return null;

  let to: number;
  if (from === -1) {
    if (dice !== 6) return null;
    to = 0;
  } else {
    to = from + dice;
    if (to > HOME_STEP) return null;
  }

  player.tokens[tokenIndex] = to;

  const captured: CaptureResult[] = [];
  const targetGlobal = toGlobalTrackIndex(actingSeat, to);
  if (targetGlobal !== null && !isSafeGlobalIndex(targetGlobal)) {
    for (const other of players) {
      if (other.seat === actingSeat) continue;
      for (let tIdx = 0; tIdx < other.tokens.length; tIdx++) {
        const otherGlobal = toGlobalTrackIndex(other.seat, other.tokens[tIdx]);
        if (otherGlobal === targetGlobal) {
          other.tokens[tIdx] = -1;
          captured.push({
            seat: other.seat,
            tokenIndex: tIdx,
            globalIndex: targetGlobal,
          });
        }
      }
    }
  }

  if (captured.length > 0) {
    player.captures += captured.length;
  }

  const finished = to === HOME_STEP;
  const playerWon = hasPlayerFinishedAll(player.tokens);

  let extraTurnReason: 'SIX' | 'CAPTURE' | 'HOME' | null = null;
  if (!playerWon) {
    if (captured.length > 0) {
      extraTurnReason = 'CAPTURE';
    } else if (finished) {
      extraTurnReason = 'HOME';
    } else if (dice === 6) {
      extraTurnReason = 'SIX';
    }
  }

  return {
    from,
    to,
    captured,
    finished,
    extraTurnReason,
    playerWon,
  };
}
