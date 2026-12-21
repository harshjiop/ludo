import type { CSSProperties } from 'react';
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

const CONFETTI_COLORS = ['#fbbf24', '#ef4444', '#22c55e', '#3b82f6', '#f472b6', '#ffffff', '#34d399'];

const BLAST_BURSTS = Array.from({ length: 34 }).map((_, i) => {
  const angle = (Math.PI * 2 * i) / 34 + (i % 3) * 0.08;
  const dist = 120 + (i % 5) * 48;
  return {
    id: i,
    dx: Math.cos(angle) * dist,
    dy: Math.sin(angle) * dist - 20,
    rot: (i * 53) % 360,
    color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
    delay: (i % 6) * 65,
    shape: i % 3 === 0 ? 'circle' : i % 2 === 0 ? 'rect' : 'ribbon',
  };
});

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
      className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-black/68 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="victory-title"
    >
      {/* Celebratory confetti & firework blast radiating behind the podium card */}
      <div className="pointer-events-none fixed inset-0 flex items-center justify-center overflow-hidden" aria-hidden="true">
        <span className="victory-shockwave" />
        <span className="victory-shockwave victory-shockwave-delayed" />
        {BLAST_BURSTS.map((p) => (
          <span
            key={p.id}
            className="victory-confetti"
            style={
              {
                backgroundColor: p.color,
                width: p.shape === 'ribbon' ? '14px' : p.shape === 'rect' ? '10px' : '9px',
                height: p.shape === 'ribbon' ? '5px' : p.shape === 'rect' ? '10px' : '9px',
                borderRadius: p.shape === 'circle' ? '9999px' : '2px',
                '--vx': `${p.dx.toFixed(1)}px`,
                '--vy': `${p.dy.toFixed(1)}px`,
                '--vrot': `${p.rot}deg`,
                animationDelay: `${p.delay}ms`,
              } as CSSProperties
            }
          />
        ))}
      </div>

      <div className="parchment-panel animate-modal-enter relative z-10 w-full max-w-md rounded-3xl p-6 text-[#241913]">
        <div className="flex flex-col items-center text-center">
          <div className="animate-trophy-pop flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-[#1f563e] to-[#0f3425] text-[#f6ca5d] shadow-[0_12px_28px_rgba(15,52,37,0.4)] ring-4 ring-[#fbbf24]/35">
            <Trophy className="h-8 w-8" />
          </div>
          <h2
            id="victory-title"
            className="animate-victory-title mt-4 text-3xl font-bold tracking-tight"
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
