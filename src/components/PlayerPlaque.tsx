import { useEffect, useState } from 'react';
import { Bot, Crown, Star, WifiOff } from 'lucide-react';
import type { PlayerSnapshot } from '../../shared/ludoTypes.ts';
import { HOME_STEP } from '../../shared/ludoTypes.ts';
import { PLAYER_PALETTES } from '../lib/theme.ts';
import { ShapeGlyph } from './BrandMark.tsx';

interface PlayerPlaqueProps {
  player: PlayerSnapshot;
  isCurrentTurn: boolean;
  isMe: boolean;
  canRoll: boolean;
  awaitingAutoPass: boolean;
  isHostViewer: boolean;
  onFillWithBot: (seat: number) => void;
}

function formatOrdinal(n: number): string {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}

export function PlayerPlaque({
  player,
  isCurrentTurn,
  isMe,
  canRoll,
  awaitingAutoPass,
  isHostViewer,
  onFillWithBot,
}: PlayerPlaqueProps) {
  const palette = PLAYER_PALETTES[player.color];
  const homeCount = player.tokens.filter((t) => t >= HOME_STEP).length;
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  useEffect(() => {
    if (player.connected || player.isBot || !player.disconnectDeadline) {
      setSecondsLeft(null);
      return;
    }
    const update = () => {
      const diff = Math.max(0, Math.ceil((player.disconnectDeadline! - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [player.connected, player.isBot, player.disconnectDeadline]);

  let turnLabel = '';
  let labelTone = 'text-[#4e4135]';

  if (player.finishPlace !== null) {
    turnLabel = `${formatOrdinal(player.finishPlace)} Place`;
    labelTone = 'text-[#b45309] font-bold';
  } else if (isCurrentTurn) {
    if (awaitingAutoPass) {
      turnLabel = 'No moves · Passing';
      labelTone = 'text-[#92400e] font-semibold';
    } else if (player.isBot) {
      turnLabel = canRoll ? 'Bot rolling...' : 'Bot moving...';
      labelTone = 'text-[#166534] font-semibold';
    } else if (canRoll) {
      turnLabel = isMe ? 'YOUR TURN · Roll Dice' : 'Rolling dice...';
      labelTone = isMe ? 'text-[#b91c1c] font-bold' : 'text-[#1f1712] font-semibold';
    } else {
      turnLabel = isMe ? 'YOUR TURN · Move token' : 'Choosing a token...';
      labelTone = isMe ? 'text-[#1d4ed8] font-bold' : 'text-[#1f1712] font-semibold';
    }
  } else if (!player.connected && !player.isBot) {
    turnLabel = secondsLeft !== null ? `Reconnecting (${secondsLeft}s)` : 'Disconnected';
    labelTone = 'text-[#b91c1c] font-semibold';
  }

  return (
    <div
      className={[
        'overflow-hidden rounded-2xl transition-transform duration-150',
        isCurrentTurn && player.finishPlace === null
          ? 'player-card-active scale-[1.02]'
          : 'player-card opacity-95',
      ].join(' ')}
    >
      {/* Solid high-visibility color strip header */}
      <div
        className="flex items-center justify-between gap-2 px-3 py-1.5"
        style={{ backgroundColor: palette.primary, color: palette.textOnPrimary }}
      >
        <div className="flex items-center gap-1.5 text-xs font-bold tracking-wide">
          <ShapeGlyph color={player.color} size={12} fill="currentColor" />
          <span>{palette.name}</span>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] font-bold">
          {isMe && <span>YOU</span>}
          {player.isHost && <Crown className="h-3.5 w-3.5" aria-label="Host" />}
          {player.isBot && <Bot className="h-3.5 w-3.5" aria-label="Bot" />}
          {!player.connected && !player.isBot && (
            <WifiOff className="h-3.5 w-3.5" aria-label="Offline" />
          )}
        </div>
      </div>

      {/* Main crystal-clear body */}
      <div className="px-3.5 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-[15px] font-bold text-[#1f1712]">
            {player.name}
          </span>
          <span className="shrink-0 font-mono text-xs font-bold text-[#4a3d31] tabular-nums">
            {homeCount}/4
          </span>
        </div>

        {/* Visual 4-token progress row: hollow = yard, solid = active, gold star = home */}
        <div className="mt-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5" aria-label={`${homeCount} of 4 tokens finished`}>
            {player.tokens.map((pos, idx) => {
              const isHome = pos >= HOME_STEP;
              const isYard = pos === -1;
              return (
                <span
                  key={idx}
                  title={isHome ? 'Home' : isYard ? 'In Yard' : 'On Board'}
                  className="flex h-5 w-5 items-center justify-center rounded-full border-2"
                  style={{
                    backgroundColor: isHome
                      ? '#fef3c7'
                      : isYard
                      ? '#ffffff'
                      : palette.primary,
                    borderColor: isHome ? '#d97706' : palette.primary,
                  }}
                >
                  {isHome ? (
                    <Star className="h-2.5 w-2.5 fill-[#d97706] text-[#d97706]" />
                  ) : isYard ? (
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: palette.primary, opacity: 0.45 }}
                    />
                  ) : null}
                </span>
              );
            })}
          </div>
          {player.captures > 0 && (
            <span className="text-[11px] font-semibold text-[#5c4835] tabular-nums">
              {player.captures} cap
            </span>
          )}
        </div>

        {/* Clear state line */}
        {(turnLabel || (!player.connected && !player.isBot && isHostViewer)) && (
          <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#1f1712]/10 pt-2">
            <span className={`truncate text-xs ${labelTone}`}>{turnLabel}</span>
            {!player.connected && !player.isBot && isHostViewer && (
              <button
                type="button"
                onClick={() => onFillWithBot(player.seat)}
                className="rounded-lg bg-[#16372a] px-2 py-1 text-[11px] font-bold text-white hover:bg-[#1e4a38] cursor-pointer whitespace-nowrap shrink-0"
              >
                Add Bot
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
