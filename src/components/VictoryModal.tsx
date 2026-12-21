import { Trophy } from 'lucide-react';
import type { PlayerSnapshot, SeatIndex } from '../../shared/ludoTypes.ts';
import { HOME_STEP } from '../../shared/ludoTypes.ts';
import { PLAYER_PALETTES } from '../lib/theme.ts';
import { ShapeGlyph } from './BrandMark.tsx';

interface VictoryModalProps {
  players: readonly PlayerSnapshot[];
  winnerOrder: readonly SeatIndex[];
  isHost: boolean;
  onPlayAgain: () => void;
  onLeave: () => void;
}

function ordinalLabel(place: number): string {
  if (place === 1) return '1st';
  if (place === 2) return '2nd';
  if (place === 3) return '3rd';
  return `${place}th`;
}

export function VictoryModal({
  players,
  winnerOrder,
  isHost,
  onPlayAgain,
  onLeave,
}: VictoryModalProps) {
  const ordered = winnerOrder
    .map((seat) => players.find((p) => p.seat === seat))
    .filter((p): p is PlayerSnapshot => Boolean(p));

  const champion = ordered[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/62 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="victory-title"
    >
      <div className="parchment-panel animate-modal-enter w-full max-w-md rounded-2xl p-6 text-[#241913]">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#16372a] text-[#ebba56] shadow-md">
            <Trophy className="h-7 w-7" />
          </div>
          <h2
            id="victory-title"
            className="mt-4 text-3xl font-bold tracking-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {champion ? `${champion.name} Wins!` : 'Match Complete'}
          </h2>
          <p className="mt-1 text-sm text-[#64503d]">
            Final standings across the table
          </p>
        </div>

        <div className="mt-5 divide-y divide-[#241913]/10 rounded-xl border border-[#241913]/12 bg-white">
          {ordered.map((player, idx) => {
            const palette = PLAYER_PALETTES[player.color];
            const homeCount = player.tokens.filter((t) => t >= HOME_STEP).length;
            return (
              <div
                key={player.seat}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="w-8 font-mono text-sm font-semibold text-[#5c4835] tabular-nums">
                    {ordinalLabel(idx + 1)}
                  </span>
                  <div
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md"
                    style={{
                      backgroundColor: palette.primary,
                      color: palette.textOnPrimary,
                    }}
                  >
                    <ShapeGlyph color={player.color} size={13} fill="currentColor" />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-[#241913]">
                      {player.name}
                    </div>
                    <div className="text-[11px] text-[#6e5a44] tabular-nums">
                      {homeCount}/4 home · {player.captures} captures
                    </div>
                  </div>
                </div>
                {idx === 0 && (
                  <span className="text-xs font-semibold text-[#9e7018]">Champion</span>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-6 flex items-center gap-3">
          {isHost ? (
            <button
              type="button"
              onClick={onPlayAgain}
              className="flex-1 rounded-xl bg-[#16372a] px-4 py-2.5 text-sm font-semibold text-[#f6f1e6] hover:bg-[#1e4938] transition-colors cursor-pointer"
            >
              Play Again
            </button>
          ) : (
            <div className="flex-1 rounded-xl bg-[#ebe4d4] px-4 py-2.5 text-center text-xs font-medium text-[#5c4835]">
              Waiting for host to rematch...
            </div>
          )}
          <button
            type="button"
            onClick={onLeave}
            className="rounded-xl border border-[#241913]/20 px-4 py-2.5 text-sm font-medium text-[#241913] hover:bg-[#ede7da] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Leave
          </button>
        </div>
      </div>
    </div>
  );
}
