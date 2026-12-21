import { useEffect, useState } from 'react';
import { Bot, Crown, Star, WifiOff } from 'lucide-react';
import type { PlayerSnapshot, SeatIndex } from '../../shared/ludoTypes.ts';
import { HOME_STEP, SEAT_COLORS } from '../../shared/ludoTypes.ts';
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
  isHostViewer: boolean;
  diceSizePx: number;
  onRoll: () => void;
  onFillWithBot: (seat: number) => void;
}

function PawnPinIcon({
  fill,
  deep,
  size = 38,
}: {
  fill: string;
  deep: string;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 44"
      fill="none"
      aria-hidden="true"
      className="shrink-0 drop-shadow-[0_3px_4px_rgba(0,0,0,0.28)]"
    >
      <path
        d="M20 2C11.16 2 4 9.16 4 18C4 28.4 17.5 40.6 19.1 42C19.62 42.45 20.38 42.45 20.9 42C22.5 40.6 36 28.4 36 18C36 9.16 28.84 2 20 2Z"
        fill="#f8f6f2"
        stroke="#2a2018"
        strokeWidth="2.4"
      />
      <circle cx="20" cy="17.5" r="10.2" fill={fill} stroke={deep} strokeWidth="2" />
      <circle cx="16.5" cy="14" r="3.2" fill="rgba(255,255,255,0.42)" />
    </svg>
  );
}

function TurnArrow({ direction }: { direction: 'left' | 'right' }) {
  return (
    <svg
      width="30"
      height="30"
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
  canSelectTokenHere,
  awaitingAutoPass,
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
    return <div className="h-[58px] sm:h-[74px]" aria-hidden="true" />;
  }

  const color = SEAT_COLORS[seat];
  const palette = PLAYER_PALETTES[color];
  const homeCount = player.tokens.filter((t) => t >= HOME_STEP).length;

  let statusText = `${homeCount}/4 home`;
  if (player.finishPlace !== null) {
    statusText =
      player.finishPlace === 1
        ? '1st Place'
        : player.finishPlace === 2
        ? '2nd Place'
        : player.finishPlace === 3
        ? '3rd Place'
        : `${player.finishPlace}th Place`;
  } else if (canRollHere) {
    statusText = 'Tap die to roll';
  } else if (canSelectTokenHere) {
    statusText = 'Move a token';
  } else if (isCurrentTurn) {
    if (awaitingAutoPass) statusText = 'Passing...';
    else if (player.isBot) statusText = 'Rolling...';
    else statusText = 'Their turn';
  } else if (!player.connected && !player.isBot) {
    statusText = secondsLeft !== null ? `Offline ${secondsLeft}s` : 'Offline';
  }

  const isActiveHighlight = isCurrentTurn && player.finishPlace === null;
  const showTurnArrow = isActiveHighlight && canRollHere;

  const pinBlock = (
    <div className="flex flex-col items-center justify-center shrink-0">
      <PawnPinIcon fill={palette.primary} deep={palette.deep} size={diceSizePx >= 52 ? 36 : 28} />
      <span className="mt-0.5 max-w-[44px] truncate text-[9px] font-bold leading-none text-[#292524] sm:hidden">
        {isMe ? 'You' : player.name}
      </span>
    </div>
  );

  const infoBlock = (
    <div
      className={`hidden sm:flex min-w-0 flex-1 flex-col justify-center ${
        side === 'right' ? 'items-end text-right' : 'items-start text-left'
      }`}
    >
      <div className="flex max-w-full items-center gap-1">
        {player.isHost && <Crown className="h-3.5 w-3.5 shrink-0 text-[#b45309]" />}
        <span className="truncate text-sm font-bold text-[#1f1712]">{player.name}</span>
        {isMe && (
          <span className="shrink-0 text-[10px] font-bold text-[#b45309]">(You)</span>
        )}
        {player.isBot && <Bot className="h-3.5 w-3.5 shrink-0 text-[#15803d]" />}
        {!player.connected && !player.isBot && (
          <WifiOff className="h-3.5 w-3.5 shrink-0 text-[#b91c1c]" />
        )}
      </div>

      <div className="mt-1 flex items-center gap-1">
        {player.tokens.map((pos, idx) => {
          const isHome = pos >= HOME_STEP;
          const isYard = pos === -1;
          return (
            <span
              key={idx}
              className="flex h-3.5 w-3.5 items-center justify-center rounded-full border-[1.5px]"
              style={{
                backgroundColor: isHome ? '#fef3c7' : isYard ? '#ffffff' : palette.primary,
                borderColor: isHome ? '#d97706' : palette.primary,
              }}
            >
              {isHome && <Star className="h-2 w-2 fill-[#d97706] text-[#d97706]" />}
            </span>
          );
        })}
      </div>

      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-semibold text-[#5c4835]">
        <span className={canRollHere ? 'text-[#b91c1c] font-bold' : canSelectTokenHere ? 'text-[#1d4ed8] font-bold' : ''}>
          {statusText}
        </span>
        {!player.connected && !player.isBot && isHostViewer && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onFillWithBot(player.seat);
            }}
            className="rounded bg-[#16372a] px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-[#1f4d3b] cursor-pointer"
          >
            +Bot
          </button>
        )}
      </div>
    </div>
  );

  const dicePocket = (
    <div
      className={[
        'relative flex items-center justify-center rounded-xl p-1',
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
      className={`flex min-w-0 items-center gap-1.5 sm:gap-2 ${
        side === 'left' ? 'justify-start' : 'justify-end'
      }`}
    >
      {/* Arrow on LEFT side of RIGHT-corner pod pointing RIGHT at its die */}
      {side === 'right' && showTurnArrow && <TurnArrow direction="right" />}

      <div
        className={[
          'flex min-w-0 items-center gap-1.5 sm:gap-2.5 rounded-2xl px-2 py-1.5 sm:px-2.5 sm:py-2',
          isActiveHighlight ? 'dice-pod-active' : 'dice-pod opacity-90',
          canRollHere ? 'cursor-pointer hover:-translate-y-0.5' : '',
        ].join(' ')}
        onClick={canRollHere ? onRoll : undefined}
        role={canRollHere ? 'button' : undefined}
        tabIndex={canRollHere ? 0 : undefined}
        aria-label={canRollHere ? `${player.name}: roll dice` : `${player.name}`}
        onKeyDown={
          canRollHere
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onRoll();
                }
              }
            : undefined
        }
      >
        {side === 'left' ? (
          <>
            {pinBlock}
            {dicePocket}
            {infoBlock}
          </>
        ) : (
          <>
            {infoBlock}
            {dicePocket}
            {pinBlock}
          </>
        )}
      </div>

      {/* Arrow on RIGHT side of LEFT-corner pod pointing LEFT at its die */}
      {side === 'left' && showTurnArrow && <TurnArrow direction="left" />}
    </div>
  );
}
