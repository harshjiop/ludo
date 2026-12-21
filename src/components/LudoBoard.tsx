import { useEffect, useRef, useState } from 'react';
import type { PlayerSnapshot, SeatIndex } from '../../shared/ludoTypes.ts';
import { HOME_STEP, SEAT_COLORS } from '../../shared/ludoTypes.ts';
import {
  getTokenBoardCenter,
  HOME_LANE_COORDS,
  MAIN_TRACK_COORDS,
  SAFE_GLOBAL_INDICES,
  SEAT_START_INDEX,
  YARD_TOKEN_CENTERS,
} from '../../shared/boardMap.ts';
import { BOARD_COLORS, PLAYER_PALETTES } from '../lib/theme.ts';

interface LudoBoardProps {
  players: readonly PlayerSnapshot[];
  mySeat: SeatIndex | null;
  turnIndex: SeatIndex;
  validTokens: readonly number[];
  canSelectToken: boolean;
  onSelectToken: (tokenIndex: number) => void;
  ambientDemo?: boolean;
  sizePx?: number;
}

const CELL = 60; // 15 * 60 = 900 logical viewBox
const BOARD_SIZE = 15 * CELL;

const DEMO_PLAYERS: PlayerSnapshot[] = [
  {
    seat: 0,
    color: 'RED',
    name: 'Red',
    connected: true,
    isBot: false,
    isHost: false,
    disconnectDeadline: null,
    tokens: [-1, 3, 19, -1],
    captures: 0,
    finishPlace: null,
  },
  {
    seat: 1,
    color: 'GREEN',
    name: 'Green',
    connected: true,
    isBot: false,
    isHost: false,
    disconnectDeadline: null,
    tokens: [-1, 8, -1, 52],
    captures: 0,
    finishPlace: null,
  },
  {
    seat: 2,
    color: 'YELLOW',
    name: 'Yellow',
    connected: true,
    isBot: false,
    isHost: false,
    disconnectDeadline: null,
    tokens: [-1, 13, 32, -1],
    captures: 0,
    finishPlace: null,
  },
  {
    seat: 3,
    color: 'BLUE',
    name: 'Blue',
    connected: true,
    isBot: false,
    isHost: false,
    disconnectDeadline: null,
    tokens: [-1, 0, -1, 27],
    captures: 0,
    finishPlace: null,
  },
];

function starPath(cx: number, cy: number, outerR: number, innerR: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    pts.push(`${(cx + r * Math.cos(angle)).toFixed(1)},${(cy + r * Math.sin(angle)).toFixed(1)}`);
  }
  return `M${pts.join('L')}Z`;
}

function getStartTileColor(globalIdx: number): string | null {
  if (globalIdx === SEAT_START_INDEX[0]) return PLAYER_PALETTES.RED.primary;
  if (globalIdx === SEAT_START_INDEX[1]) return PLAYER_PALETTES.GREEN.primary;
  if (globalIdx === SEAT_START_INDEX[2]) return PLAYER_PALETTES.YELLOW.primary;
  if (globalIdx === SEAT_START_INDEX[3]) return PLAYER_PALETTES.BLUE.primary;
  return null;
}

function getStackOffsets(count: number): Array<[number, number]> {
  if (count <= 1) return [[0, 0]];
  if (count === 2) return [[-12, -4], [12, 4]];
  if (count === 3) return [[0, -13], [-13, 10], [13, 10]];
  return [
    [-12, -12],
    [12, -12],
    [-12, 12],
    [12, 12],
  ];
}

function truncateBoardName(name: string, max = 14): string {
  return name.length > max ? `${name.slice(0, max - 1)}…` : name;
}

function renderYard(
  seat: SeatIndex,
  player: PlayerSnapshot | undefined,
  isTurn: boolean,
  isMe: boolean,
  ambientDemo: boolean
) {
  const color = SEAT_COLORS[seat];
  const palette = PLAYER_PALETTES[color];
  const x = seat === 1 || seat === 2 ? 9 * CELL : 0;
  const y = seat === 2 || seat === 3 ? 9 * CELL : 0;
  const isTop = seat === 0 || seat === 1;
  const pedestals = YARD_TOKEN_CENTERS[seat];
  const occupied = Boolean(player) || ambientDemo;

  const badgeText = player
    ? isMe ? 'You' : player.isBot ? 'Bot' : truncateBoardName(player.name, 12)
    : ambientDemo
    ? palette.name
    : 'Open';

  return (
    <g key={`yard-${seat}`} opacity={occupied ? 1 : 0.58}>
      <rect
        x={x}
        y={y}
        width={6 * CELL}
        height={6 * CELL}
        fill={palette.primary}
        stroke={BOARD_COLORS.gridStrong}
        strokeWidth={2.5}
      />

      {/* Active turn crisp animated outer highlight inside the yard */}
      {isTurn && !ambientDemo && (
        <rect
          x={x + 5}
          y={y + 5}
          width={6 * CELL - 10}
          height={6 * CELL - 10}
          rx={8}
          fill="none"
          stroke="#fef08a"
          strokeWidth={8}
          className="animate-yard-glow"
        />
      )}

      {/* Bright inner cream tray for tokens */}
      <rect
        x={x + 42}
        y={y + 42}
        width={6 * CELL - 84}
        height={6 * CELL - 84}
        rx={26}
        fill="#ffffff"
        stroke={palette.deep}
        strokeWidth={3.5}
      />

      {/* 4 clear home pedestals */}
      {pedestals.map((pt, idx) => (
        <g key={`pedestal-${seat}-${idx}`}>
          <circle
            cx={pt.col * CELL}
            cy={pt.row * CELL}
            r={33}
            fill={palette.yardBg}
            stroke={palette.primary}
            strokeWidth={3}
          />
          <circle
            cx={pt.col * CELL}
            cy={pt.row * CELL}
            r={23}
            fill="none"
            stroke={palette.primary}
            strokeOpacity={0.35}
            strokeWidth={1.8}
          />
        </g>
      ))}

      {/* Crystal-clear corner player name label */}
      <text
        x={x + 3 * CELL}
        y={isTop ? y + 27 : y + 6 * CELL - 14}
        textAnchor="middle"
        fontSize={19}
        fontWeight={700}
        fontFamily="var(--font-sans)"
        fill={palette.textOnPrimary}
        stroke="#111111"
        strokeWidth={4}
        strokeLinejoin="round"
        paintOrder="stroke"
        letterSpacing="0.2"
      >
        {badgeText}
      </text>
    </g>
  );
}

function renderTokenEmblem(color: 'RED' | 'GREEN' | 'YELLOW' | 'BLUE', r: number) {
  const fill = color === 'YELLOW' ? '#2c1d04' : '#ffffff';
  if (color === 'RED') {
    const d = r * 0.45;
    return <polygon points={`0,${-d} ${d},0 0,${d} ${-d},0`} fill={fill} />;
  }
  if (color === 'GREEN') {
    const d = r * 0.32;
    return (
      <g fill={fill}>
        <circle cx={0} cy={-d * 0.8} r={d * 0.72} />
        <circle cx={-d * 0.76} cy={d * 0.56} r={d * 0.66} />
        <circle cx={d * 0.76} cy={d * 0.56} r={d * 0.66} />
      </g>
    );
  }
  if (color === 'YELLOW') {
    return <path d={starPath(0, 0, r * 0.48, r * 0.22)} fill={fill} />;
  }
  const h = r * 0.44;
  const w = h * 0.86;
  return (
    <polygon
      points={`0,${-h} ${w},${-h / 2} ${w},${h / 2} 0,${h} ${-w},${h / 2} ${-w},${-h / 2}`}
      fill={fill}
    />
  );
}

export function LudoBoard({
  players,
  mySeat,
  turnIndex,
  validTokens,
  canSelectToken,
  onSelectToken,
  ambientDemo = false,
  sizePx,
}: LudoBoardProps) {
  const activePlayers = ambientDemo ? DEMO_PLAYERS : players;
  const [shownSteps, setShownSteps] = useState<Record<string, number>>({});
  const priorStepsRef = useRef<Record<string, number>>({});
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    for (const player of activePlayers) {
      player.tokens.forEach((step, tokenIndex) => {
        const key = `${player.seat}-${tokenIndex}`;
        const previous = priorStepsRef.current[key];
        if (previous === undefined) {
          priorStepsRef.current[key] = step;
          setShownSteps((current) => ({ ...current, [key]: step }));
          return;
        }
        if (previous === step) return;
        priorStepsRef.current[key] = step;
        const count = step > previous && previous >= 0 ? step - previous : 1;
        let tick = 0;
        const advance = () => {
          tick += 1;
          const next = count > 1 && step > previous ? previous + tick : step;
          setShownSteps((current) => ({ ...current, [key]: next }));
          if (tick < count) timersRef.current.push(window.setTimeout(advance, 105));
        };
        timersRef.current.push(window.setTimeout(advance, 70));
      });
    }
  }, [activePlayers]);

  useEffect(() => () => timersRef.current.forEach(window.clearTimeout), []);

  const tokenRenderList: Array<{
    key: string;
    seat: SeatIndex;
    tokenIndex: number;
    color: 'RED' | 'GREEN' | 'YELLOW' | 'BLUE';
    relStep: number;
    x: number;
    y: number;
    scale: number;
    isMovable: boolean;
  }> = [];

  const buckets = new Map<string, Array<{ seat: SeatIndex; tokenIndex: number; relStep: number }>>();
  for (const player of activePlayers) {
    for (let tIdx = 0; tIdx < 4; tIdx++) {
      const relStep = player.tokens[tIdx];
      const center = getTokenBoardCenter(player.seat, tIdx, relStep);
      const bucketKey =
        relStep >= 0 && relStep < HOME_STEP
          ? `${center.row.toFixed(2)},${center.col.toFixed(2)}`
          : `fixed-${player.seat}-${tIdx}`;
      const list = buckets.get(bucketKey) ?? [];
      list.push({ seat: player.seat, tokenIndex: tIdx, relStep });
      buckets.set(bucketKey, list);
    }
  }

  for (const group of buckets.values()) {
    const offsets = getStackOffsets(group.length);
    const scale = group.length > 1 ? 0.78 : 1;
    const sorted = [...group].sort((a, b) => {
      const aMine = a.seat === turnIndex ? 1 : 0;
      const bMine = b.seat === turnIndex ? 1 : 0;
      return aMine - bMine;
    });
    sorted.forEach((item, idx) => {
        const displayStep = shownSteps[`${item.seat}-${item.tokenIndex}`] ?? item.relStep;
        const center = getTokenBoardCenter(item.seat, item.tokenIndex, displayStep);
      const [ox, oy] = offsets[idx] ?? [0, 0];
      const isTurnOwner = item.seat === turnIndex;
      const isMovable =
        !ambientDemo &&
        canSelectToken &&
        item.seat === mySeat &&
        isTurnOwner &&
        validTokens.includes(item.tokenIndex);

      tokenRenderList.push({
        key: `${item.seat}-${item.tokenIndex}`,
        seat: item.seat,
        tokenIndex: item.tokenIndex,
        color: SEAT_COLORS[item.seat],
        relStep: item.relStep,
        x: center.col * CELL + ox,
        y: center.row * CELL + oy,
        scale,
        isMovable,
      });
    });
  }

  // Paint movable tokens last so they sit clearly on top
  tokenRenderList.sort((a, b) => (a.isMovable ? 1 : 0) - (b.isMovable ? 1 : 0));

  const containerStyle =
    sizePx && sizePx > 0 ? { width: sizePx, height: sizePx } : undefined;

  return (
    <div
      className="walnut-frame relative flex aspect-square items-center justify-center rounded-2xl p-1.5 sm:p-2"
      style={containerStyle ?? { width: '100%', height: '100%' }}
    >
      <svg
        viewBox={`0 0 ${BOARD_SIZE} ${BOARD_SIZE}`}
        className="block h-full w-full rounded-xl bg-white"
        role="img"
        aria-label="Ludo 15 by 15 game board"
      >
        <defs>
          {(['RED', 'GREEN', 'YELLOW', 'BLUE'] as const).map((color) => {
            const palette = PLAYER_PALETTES[color];
            return (
              <radialGradient key={color} id={`token-enamel-${color}`} cx="30%" cy="22%" r="78%">
                <stop offset="0%" stopColor={color === 'YELLOW' ? '#fff8d9' : '#ffffff'} stopOpacity=".5" />
                <stop offset="36%" stopColor={palette.primary} />
                <stop offset="100%" stopColor={palette.deep} />
              </radialGradient>
            );
          })}
        </defs>
        {/* Clean crisp white base */}
        <rect x={0} y={0} width={BOARD_SIZE} height={BOARD_SIZE} fill={BOARD_COLORS.paper} />

        {/* 4 Home Yards with Player Labels & Active Turn Highlight */}
        {([0, 1, 2, 3] as SeatIndex[]).map((seat) => {
          const p = activePlayers.find((pl) => pl.seat === seat);
          return renderYard(
            seat,
            p,
            turnIndex === seat && p?.finishPlace === null,
            mySeat === seat,
            ambientDemo
          );
        })}

        {/* 52-square Outer Main Track */}
        {MAIN_TRACK_COORDS.map((cell, globalIdx) => {
          const startBg = getStartTileColor(globalIdx);
          const isSafe = SAFE_GLOBAL_INDICES.includes(globalIdx);
          const x = cell.col * CELL;
          const y = cell.row * CELL;
          const cx = x + CELL / 2;
          const cy = y + CELL / 2;

          return (
            <g key={`track-${globalIdx}`}>
              <rect
                x={x}
                y={y}
                width={CELL}
                height={CELL}
                fill={startBg ?? (globalIdx % 2 === 0 ? BOARD_COLORS.paper : BOARD_COLORS.paperAlt)}
                stroke={BOARD_COLORS.gridLine}
                strokeWidth={1.8}
              />
              {isSafe && (
                <path
                  d={starPath(cx, cy, 19, 8.2)}
                  fill={startBg ? '#ffffff' : '#fde68a'}
                  stroke={startBg ? 'rgba(20, 16, 12, 0.55)' : BOARD_COLORS.goldDark}
                  strokeWidth={2}
                />
              )}
            </g>
          );
        })}

        {/* Colored 5-tile Home Stretch Lanes */}
        {([0, 1, 2, 3] as SeatIndex[]).map((seat) => {
          const palette = PLAYER_PALETTES[SEAT_COLORS[seat]];
          return HOME_LANE_COORDS[seat].map((cell, laneIdx) => (
            <rect
              key={`lane-${seat}-${laneIdx}`}
              x={cell.col * CELL}
              y={cell.row * CELL}
              width={CELL}
              height={CELL}
              fill={palette.primary}
              stroke="#111111"
              strokeWidth={2}
            />
          ));
        })}

        {/* Bold Directional Entry Arrows pointing into Home Lanes */}
        <polygon
          points={`${0.5 * CELL - 10},${7.5 * CELL - 12} ${0.5 * CELL + 12},${7.5 * CELL} ${0.5 * CELL - 10},${7.5 * CELL + 12}`}
          fill={PLAYER_PALETTES.RED.primary}
        />
        <polygon
          points={`${7.5 * CELL - 12},${0.5 * CELL - 10} ${7.5 * CELL + 12},${0.5 * CELL - 10} ${7.5 * CELL},${0.5 * CELL + 12}`}
          fill={PLAYER_PALETTES.GREEN.primary}
        />
        <polygon
          points={`${14.5 * CELL + 10},${7.5 * CELL - 12} ${14.5 * CELL - 12},${7.5 * CELL} ${14.5 * CELL + 10},${7.5 * CELL + 12}`}
          fill={PLAYER_PALETTES.YELLOW.primary}
        />
        <polygon
          points={`${7.5 * CELL - 12},${14.5 * CELL + 10} ${7.5 * CELL + 12},${14.5 * CELL + 10} ${7.5 * CELL},${14.5 * CELL - 12}`}
          fill={PLAYER_PALETTES.BLUE.primary}
        />

        {/* Center Home 4-Triangle Pocket */}
        <g>
          <polygon
            points={`${6 * CELL},${6 * CELL} ${6 * CELL},${9 * CELL} ${7.5 * CELL},${7.5 * CELL}`}
            fill={PLAYER_PALETTES.RED.primary}
            stroke="#111111"
            strokeWidth={2.5}
          />
          <polygon
            points={`${6 * CELL},${6 * CELL} ${9 * CELL},${6 * CELL} ${7.5 * CELL},${7.5 * CELL}`}
            fill={PLAYER_PALETTES.GREEN.primary}
            stroke="#111111"
            strokeWidth={2.5}
          />
          <polygon
            points={`${9 * CELL},${6 * CELL} ${9 * CELL},${9 * CELL} ${7.5 * CELL},${7.5 * CELL}`}
            fill={PLAYER_PALETTES.YELLOW.primary}
            stroke="#111111"
            strokeWidth={2.5}
          />
          <polygon
            points={`${6 * CELL},${9 * CELL} ${9 * CELL},${9 * CELL} ${7.5 * CELL},${7.5 * CELL}`}
            fill={PLAYER_PALETTES.BLUE.primary}
            stroke="#111111"
            strokeWidth={2.5}
          />
          <circle
            cx={7.5 * CELL}
            cy={7.5 * CELL}
            r={18}
            fill="#ffffff"
            stroke={BOARD_COLORS.goldDark}
            strokeWidth={3}
          />
          <path
            d={starPath(7.5 * CELL, 7.5 * CELL, 11, 4.8)}
            fill={BOARD_COLORS.gold}
          />
        </g>

        {/* Crisp outer grid outline */}
        <rect
          x={0}
          y={0}
          width={BOARD_SIZE}
          height={BOARD_SIZE}
          fill="none"
          stroke={BOARD_COLORS.gridStrong}
          strokeWidth={3.5}
        />

        {/* High-visibility Enamel Game Tokens */}
        {tokenRenderList.map((tok) => {
          const palette = PLAYER_PALETTES[tok.color];
          const baseRadius = tok.relStep >= HOME_STEP ? 15 : 23.5;
          const r = baseRadius * tok.scale;

          return (
            <g
              key={tok.key}
              className={`token-position ${tok.isMovable ? 'token-movable' : ''}`}
              style={{
                transform: `translate(${tok.x}px, ${tok.y}px)`,
              }}
              onClick={tok.isMovable ? () => onSelectToken(tok.tokenIndex) : undefined}
              onKeyDown={
                tok.isMovable
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectToken(tok.tokenIndex);
                      }
                    }
                  : undefined
              }
              role={tok.isMovable ? 'button' : undefined}
              tabIndex={tok.isMovable ? 0 : undefined}
              aria-label={
                tok.isMovable
                  ? `Move ${palette.name} token ${tok.tokenIndex + 1}`
                  : undefined
              }
            >
              {/* Generous invisible tap target for effortless mobile & mouse clicks */}
              {tok.isMovable && <circle cx={0} cy={0} r={32} fill="transparent" />}

              <g className="token-piece">
                {/* Animated golden selection halo for legal movable tokens */}
                {tok.isMovable && (
                  <circle
                    cx={0}
                    cy={-r * 0.38}
                    r={r + 8}
                    fill="none"
                    stroke="#fbbf24"
                    strokeWidth={5}
                    className="animate-token-ring"
                  />
                )}
                {/* Contact drop shadow */}
                <ellipse
                  cx={0}
                  cy={r * 0.88}
                  rx={r * 0.94}
                  ry={r * 0.35}
                  fill="rgba(18, 12, 8, 0.46)"
                />
                {/* Raised location pin with a white enamel shell and colored dome. */}
                <path
                  d={`M 0 ${r * 1.25} C ${-r * 0.24} ${r * 0.92} ${-r * 0.92} ${r * 0.12} ${-r * 0.92} ${-r * 0.42} A ${r * 0.92} ${r * 0.92} 0 1 1 ${r * 0.92} ${-r * 0.42} C ${r * 0.92} ${r * 0.12} ${r * 0.24} ${r * 0.92} 0 ${r * 1.25} Z`}
                  fill="#f8fafc"
                  stroke="#18212a"
                  strokeWidth={3}
                  strokeLinejoin="round"
                />
                <circle cx={0} cy={-r * 0.42} r={r * 0.59} fill={`url(#token-enamel-${tok.color})`} stroke={palette.deep} strokeWidth={2.5} />
                <circle cx={-r * 0.2} cy={-r * 0.62} r={r * 0.13} fill="rgba(255,255,255,.55)" />
                <g transform={`translate(0 ${-r * 0.42}) scale(.65)`}>
                  {renderTokenEmblem(tok.color, r)}
                </g>
                {/* Large crisp keyboard shortcut badge when movable */}
                {tok.isMovable && (
                  <g transform={`translate(${r * 0.7}, ${-r * 1.1})`}>
                    <circle cx={0} cy={0} r={13} fill="#1f1712" stroke="#fbbf24" strokeWidth={2.2} />
                    <text
                      x={0}
                      y={4.5}
                      textAnchor="middle"
                      fontSize="14"
                      fontWeight="700"
                      fontFamily="var(--font-mono)"
                      fill="#fef9c3"
                    >
                      {tok.tokenIndex + 1}
                    </text>
                  </g>
                )}
              </g>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
