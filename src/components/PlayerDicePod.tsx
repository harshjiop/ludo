import { useEffect, useState } from 'react';
import { Bot, Crown, WifiOff } from 'lucide-react';
import type { PlayerSnapshot, SeatIndex } from '../../shared/ludoTypes.ts';
import { SEAT_COLORS } from '../../shared/ludoTypes.ts';
import { PLAYER_PALETTES } from '../lib/theme.ts';
import { DiceCube } from './DiceCube.tsx';

interface PlayerDicePodProps {
  seat: SeatIndex;
  player: PlayerSnapshot | undefined;
  side: 'left' | 'right';
  diceValue: number | null;
  rollSeq: number;
  isCurrentTurn: boolean;
  isMe: boolean;
  canRollHere: boolean;
  canSelectTokenHere: boolean;
  awaitingAutoPass: boolean;
  isWaitingForRoll: boolean;
  isHostViewer: boolean;
  diceSizePx: number;
  onRoll: () => void;
  onFillWithBot: (seat: number) => void;
}

function TurnArrow({ direction }: { direction: 'left' | 'right' }) {
  return (
    <svg
      width="26"
      height="26"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 drop-shadow-[0_3px_5px_rgba(0,0,0,0.38)] ${
        direction === 'left' ? 'animate-pointer-left' : 'animate-pointer-right'
      }`}
    >
      {direction === 'left' ? (
        <path
          d="M6 16L21 5V11.5H27V20.5H21V27L6 16Z"
          fill="#fbbf24"
          stroke="#78350f"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      ) : (
        <path
          d="M26 16L11 5V11.5H5V20.5H11V27L26 16Z"
          fill="#fbbf24"
          stroke="#78350f"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

export function PlayerDicePod({
  seat,
  player,
  side,
  diceValue,
  rollSeq,
  isCurrentTurn,
  isMe,
  canRollHere,
  isWaitingForRoll,
  isHostViewer,
  diceSizePx,
  onRoll,
  onFillWithBot,
}: PlayerDicePodProps) {
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  useEffect(() => {
    if (!player || player.connected || player.isBot || !player.disconnectDeadline) {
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
  }, [player?.connected, player?.isBot, player?.disconnectDeadline]);

  if (!player) {
    // Keep corner alignment symmetric for 2- or 3-player matches
    return <div className="h-[54px] sm:h-[64px]" aria-hidden="true" />;
  }

  const color = SEAT_COLORS[seat];
  const palette = PLAYER_PALETTES[color];

  const isActiveHighlight = isCurrentTurn && player.finishPlace === null;
  const showTurnArrow =
    isActiveHighlight && isWaitingForRoll && player.connected && !player.isBot;

  const nameBlock = (
    <div
      className={`flex min-w-0 flex-col justify-center gap-0.5 ${
        side === 'right' ? 'items-end text-right' : 'items-start text-left'
      }`}
    >
      <div className="flex max-w-[92px] sm:max-w-[140px] items-center gap-1.5">
        {side === 'left' && (
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/20"
            style={{ backgroundColor: palette.primary }}
            aria-hidden="true"
          />
        )}
        <span className="truncate text-xs sm:text-sm font-bold leading-tight text-[#1f1712]">
          {isMe ? player.name : player.name}
        </span>
        {player.isHost && (
          <Crown className="hidden sm:inline h-3.5 w-3.5 shrink-0 text-[#b45309]" />
        )}
        {player.isBot && (
          <Bot className="hidden sm:inline h-3.5 w-3.5 shrink-0 text-[#15803d]" />
        )}
        {!player.connected && !player.isBot && (
          <WifiOff className="h-3.5 w-3.5 shrink-0 text-[#b91c1c]" />
        )}
        {side === 'right' && (
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/20"
            style={{ backgroundColor: palette.primary }}
            aria-hidden="true"
          />
        )}
      </div>

      {!player.connected && !player.isBot && isHostViewer && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onFillWithBot(player.seat);
          }}
          className="rounded bg-[#16372a] px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-[#1f4d3b] cursor-pointer"
        >
          +Bot{secondsLeft !== null ? ` (${secondsLeft}s)` : ''}
        </button>
      )}
    </div>
  );

  const dicePocket = (
    <div
      className={[
        'relative flex shrink-0 items-center justify-center rounded-xl p-1',
        canRollHere ? 'bg-[#fef3c7]' : 'bg-[#f4eee2]',
      ].join(' ')}
      style={{
        border: `2px solid ${isActiveHighlight ? palette.primary : 'rgba(67,38,24,0.22)'}`,
      }}
    >
      <DiceCube
        value={diceValue}
        rollingSeq={rollSeq}
        canRoll={canRollHere}
        onRoll={onRoll}
        sizePx={diceSizePx}
        accentColor={palette.primary}
      />
    </div>
  );

  return (
    <div
      className={`flex min-w-0 items-center gap-1.5 ${
        side === 'left' ? 'justify-start' : 'justify-end'
      }`}
    >
      {/* Arrow on LEFT side of RIGHT-corner pod pointing RIGHT at its die */}
      {side === 'right' && showTurnArrow && <TurnArrow direction="right" />}

      <div
        className={[
          'relative flex min-w-0 items-center gap-2 sm:gap-2.5 rounded-2xl px-2.5 py-1.5 sm:px-3 sm:py-1.5',
          isActiveHighlight ? 'dice-pod-active scale-[1.03]' : 'dice-pod opacity-70',
        ].join(' ')}
      >
        {isActiveHighlight && (
          <span className="pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#fbbf24] px-2 py-0.5 text-[9px] font-extrabold tracking-wider text-[#1f1712] uppercase shadow-[0_2px_8px_rgba(251,191,36,0.55)] ring-1 ring-white/80">
            {isMe ? 'Your turn' : 'Turn'}
          </span>
        )}

        {side === 'left' ? (
          <>
            {nameBlock}
            {dicePocket}
          </>
        ) : (
          <>
            {dicePocket}
            {nameBlock}
          </>
        )}
      </div>

      {/* Arrow on RIGHT side of LEFT-corner pod pointing LEFT at its die */}
      {side === 'left' && showTurnArrow && <TurnArrow direction="left" />}
    </div>
  );
}
