import type { PlayerSnapshot, SeatIndex } from '../shared/ludoTypes.ts';
import { HOME_STEP, MAIN_TRACK_LAST_STEP } from '../shared/ludoTypes.ts';
import { isSafeGlobalIndex, toGlobalTrackIndex } from '../shared/boardMap.ts';

/**
 * Selects a smart token move for a bot player using positional heuristics:
 * 1. Finish a token into the center home triangle
 * 2. Capture an opponent token on a non-safe tile
 * 3. Unlock a token from the yard on a 6
 * 4. Enter the protected home stretch
 * 5. Land on a safe star square
 * 6. Escape immediate danger or advance the farthest token
 */
export function chooseBotToken(
  players: readonly PlayerSnapshot[],
  seat: SeatIndex,
  dice: number,
  validTokens: readonly number[]
): number {
  const self = players.find((p) => p.seat === seat);
  if (!self || validTokens.length === 0) {
    return validTokens[0] ?? 0;
  }
  if (validTokens.length === 1) {
    return validTokens[0];
  }

  let bestToken = validTokens[0];
  let bestScore = -Infinity;

  for (const tokenIndex of validTokens) {
    const pos = self.tokens[tokenIndex];
    const target = pos === -1 ? 0 : pos + dice;
    let score = 0;

    // 1. Finish token
    if (target === HOME_STEP) {
      score += 500;
    }

    // 2. Capture opponent
    const targetGlobal = toGlobalTrackIndex(seat, target);
    if (targetGlobal !== null && !isSafeGlobalIndex(targetGlobal)) {
      let captures = 0;
      for (const other of players) {
        if (other.seat === seat) continue;
        for (const ot of other.tokens) {
          if (toGlobalTrackIndex(other.seat, ot) === targetGlobal) {
            captures += 1;
          }
        }
      }
      if (captures > 0) {
        score += 360 + captures * 80;
      }
    }

    // 3. Unlock token from yard
    if (pos === -1) {
      const activeCount = self.tokens.filter((t) => t >= 0 && t < HOME_STEP).length;
      score += activeCount === 0 ? 320 : 180;
    }

    // 4. Enter home lane
    if (pos <= MAIN_TRACK_LAST_STEP && target > MAIN_TRACK_LAST_STEP && target < HOME_STEP) {
      score += 140;
    }

    // 5. Land on a safe star square
    if (targetGlobal !== null && isSafeGlobalIndex(targetGlobal)) {
      score += 95;
    }

    // 6. Prefer moving a token currently exposed to capture within 6 steps behind
    const currentGlobal = toGlobalTrackIndex(seat, pos);
    if (currentGlobal !== null && !isSafeGlobalIndex(currentGlobal)) {
      const inDanger = players.some((other) => {
        if (other.seat === seat) return false;
        return other.tokens.some((ot) => {
          const og = toGlobalTrackIndex(other.seat, ot);
          if (og === null) return false;
          const diff = (currentGlobal - og + 52) % 52;
          return diff >= 1 && diff <= 6;
        });
      });
      if (inDanger) {
        score += 75;
      }
    }

    // 7. Avoid landing immediately in front of an opponent when avoidable
    if (targetGlobal !== null && !isSafeGlobalIndex(targetGlobal)) {
      const exposes = players.some((other) => {
        if (other.seat === seat) return false;
        return other.tokens.some((ot) => {
          const og = toGlobalTrackIndex(other.seat, ot);
          if (og === null) return false;
          const diff = (targetGlobal - og + 52) % 52;
          return diff >= 1 && diff <= 6;
        });
      });
      if (exposes) {
        score -= 45;
      }
    }

    // 8. Slight preference for advancing leading tokens
    score += target * 0.6;

    if (score > bestScore) {
      bestScore = score;
      bestToken = tokenIndex;
    }
  }

  return bestToken;
}
