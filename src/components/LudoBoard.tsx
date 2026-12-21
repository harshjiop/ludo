import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { PlayerSnapshot, RoomState, SeatIndex } from '../../shared/ludoTypes.ts';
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
import { soundEngine } from '../lib/sound.ts';

interface LudoBoardProps {
  players: readonly PlayerSnapshot[];
  mySeat: SeatIndex | null;
  turnIndex: SeatIndex;
  validTokens: readonly number[];
  canSelectToken: boolean;
  onSelectToken: (tokenIndex: number) => void;
  ambientDemo?: boolean;
  sizePx?: number;
  lastMove?: RoomState['lastMove'];
}

const CELL = 60; // 15 * 60 = 900 logical viewBox
const BOARD_SIZE = 15 * CELL;
// Leave room around the track for the tall token artwork, which extends past
// the center of an edge square. Without this gutter, SVG clips pieces on the
// top and bottom rows even though their centers are on the board.
const BOARD_GUTTER = 34;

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
  if (count === 2) return [[-15, 0], [15, 0]];
  if (count === 3) return [[0, -13], [-13, 10], [13, 10]];
  return [[-13, -9], [13, -9], [-13, 9], [13, 9]];
}

function truncateBoardName(name: string, max = 14): string {
  return name.length > max ? `${name.slice(0, max - 1)}…` : name;
}

function rotatePoint(x: number, y: number, steps: number): [number, number] {
  const s = ((steps % 4) + 4) % 4;
  if (s === 1) return [BOARD_SIZE - y, x];
  if (s === 2) return [BOARD_SIZE - x, BOARD_SIZE - y];
  if (s === 3) return [y, BOARD_SIZE - x];
  return [x, y];
}

function rotateOffset(x: number, y: number, steps: number): [number, number] {
  const s = ((steps % 4) + 4) % 4;
  if (s === 1) return [-y, x];
  if (s === 2) return [-x, -y];
  if (s === 3) return [y, -x];
  return [x, y];
}

function renderYard(
  seat: SeatIndex,
  player: PlayerSnapshot | undefined,
  isTurn: boolean,
  ambientDemo: boolean
) {
  const color = SEAT_COLORS[seat];
  const palette = PLAYER_PALETTES[color];
  const x = seat === 1 || seat === 2 ? 9 * CELL : 0;
  const y = seat === 2 || seat === 3 ? 9 * CELL : 0;
  const pedestals = YARD_TOKEN_CENTERS[seat];
  const occupied = Boolean(player) || ambientDemo;
  const yardOpacity = ambientDemo ? 1 : !occupied ? 0.42 : isTurn ? 1 : 0.72;

  return (
    <g key={`yard-${seat}`} opacity={yardOpacity}>
      <rect
        x={x}
        y={y}
        width={6 * CELL}
        height={6 * CELL}
        fill={palette.primary}
        stroke={BOARD_COLORS.gridStrong}
        strokeWidth={2.5}
      />

      {/* Strong active turn double highlight inside the yard */}
      {isTurn && !ambientDemo && (
        <g className="animate-yard-glow">
          <rect
            x={x + 4}
            y={y + 4}
            width={6 * CELL - 8}
            height={6 * CELL - 8}
            rx={10}
            fill="rgba(254, 240, 138, 0.2)"
            stroke="#fef08a"
            strokeWidth={11}
          />
          <rect
            x={x + 14}
            y={y + 14}
            width={6 * CELL - 28}
            height={6 * CELL - 28}
            rx={14}
            fill="none"
            stroke="#ffffff"
            strokeWidth={4}
          />
        </g>
      )}

      {/* Bright inner cream tray for tokens */}
      <rect
        x={x + 42}
        y={y + 42}
        width={6 * CELL - 84}
        height={6 * CELL - 84}
        rx={26}
        fill="#ffffff"
        stroke={isTurn && !ambientDemo ? '#f59e0b' : palette.deep}
        strokeWidth={isTurn && !ambientDemo ? 5 : 3.5}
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
    </g>
  );
}

function renderYardLabel(
  seat: SeatIndex,
  player: PlayerSnapshot | undefined,
  isTurn: boolean,
  isMe: boolean,
  ambientDemo: boolean,
  rotationSteps: number
) {
  const color = SEAT_COLORS[seat];
  const palette = PLAYER_PALETTES[color];
  const visualSeat = ((seat + rotationSteps) % 4) as SeatIndex;
  const x = visualSeat === 1 || visualSeat === 2 ? 9 * CELL : 0;
  const y = visualSeat === 2 || visualSeat === 3 ? 9 * CELL : 0;
  const isTop = visualSeat === 0 || visualSeat === 1;
  const occupied = Boolean(player) || ambientDemo;

  const badgeText = player
    ? isMe
      ? `You · ${truncateBoardName(player.name, 10)}`
      : player.isBot
        ? `${truncateBoardName(player.name, 10)}`
        : truncateBoardName(player.name, 14)
    : ambientDemo
      ? palette.name
      : 'Open';

  const pillWidth = Math.min(6 * CELL - 44, Math.max(108, badgeText.length * 12 + 32));
  const pillHeight = 28;
  const pillCenterX = x + 3 * CELL;
  const pillCenterY = isTop ? y + 21 : y + 6 * CELL - 21;

  return (
    <g key={`yard-label-${seat}`} opacity={occupied ? 1 : 0.7}>
      <rect
        x={pillCenterX - pillWidth / 2}
        y={pillCenterY - pillHeight / 2}
        width={pillWidth}
        height={pillHeight}
        rx={pillHeight / 2}
        fill={isTurn && !ambientDemo ? '#0f172a' : 'rgba(10, 14, 18, 0.55)'}
        stroke={isTurn && !ambientDemo ? '#f5c542' : 'rgba(255, 255, 255, 0.28)'}
        strokeWidth={isTurn && !ambientDemo ? 2.5 : 1.5}
      />
      <text
        x={pillCenterX}
        y={pillCenterY + 0.5}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={16.5}
        fontWeight={700}
        fontFamily="var(--font-sans)"
        fill={isTurn && !ambientDemo ? '#fde68a' : '#ffffff'}
        letterSpacing="0.3"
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
  lastMove = null,
}: LudoBoardProps) {
  const activePlayers = ambientDemo ? DEMO_PLAYERS : players;
  const rotationSteps = !ambientDemo && mySeat !== null ? (3 - mySeat + 4) % 4 : 0;
  const [shownSteps, setShownSteps] = useState<Record<string, number>>({});
  const [hoppingTokens, setHoppingTokens] = useState<Record<string, number>>({});
  const [movingTokens, setMovingTokens] = useState<Record<string, boolean>>({});
  const [capturingTokens, setCapturingTokens] = useState<Record<string, boolean>>({});
  const [blastEvent, setBlastEvent] = useState<{ id: number; color: string; accent: string } | null>(null);
  const priorStepsRef = useRef<Record<string, number>>({});
  const timersRef = useRef<number[]>([]);
  const blastSeqRef = useRef(0);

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
        const isCaptured = step === -1 && previous >= 0;
        const count = isCaptured
          ? previous + 1
          : step > previous && previous >= 0
            ? step - previous
            : 1;
        const captureDelay = isCaptured && lastMove?.capturedSeats.some(
          (captured) => captured.seat === player.seat && captured.tokenIndex === tokenIndex
        )
          ? Math.max(1, lastMove.to - lastMove.from) * 210 + 120
          : 130;
        if (isCaptured) {
          setCapturingTokens((current) => ({ ...current, [key]: true }));
        }
        let tick = 0;
        setMovingTokens((current) => ({ ...current, [key]: true }));
        const advance = () => {
          tick += 1;
          const next = isCaptured
            ? tick <= previous ? previous - tick : -1
            : count > 1 && step > previous ? previous + tick : step;
          if (!ambientDemo) soundEngine.step(isCaptured);
          setShownSteps((current) => ({ ...current, [key]: next }));
          setHoppingTokens((current) => ({ ...current, [key]: (current[key] ?? 0) + 1 }));
          if (isCaptured && tick >= count) {
            setCapturingTokens((current) => ({ ...current, [key]: false }));
          }

          // Trigger a celebratory blast at center Home when a goti finishes its run!
          if (!ambientDemo && next >= HOME_STEP && previous < HOME_STEP) {
            blastSeqRef.current += 1;
            const pal = PLAYER_PALETTES[SEAT_COLORS[player.seat]];
            setBlastEvent({
              id: blastSeqRef.current,
              color: pal.primary,
              accent: pal.light,
            });
            timersRef.current.push(
              window.setTimeout(() => {
                setBlastEvent((cur) => (cur && cur.id === blastSeqRef.current ? null : cur));
              }, 1450)
            );
          }

          if (tick < count) {
            timersRef.current.push(window.setTimeout(advance, isCaptured ? 36 : 210));
          } else {
            timersRef.current.push(
              window.setTimeout(() => {
                setMovingTokens((current) => ({ ...current, [key]: false }));
              }, isCaptured ? 120 : 280)
            );
          }
        };
        timersRef.current.push(window.setTimeout(advance, isCaptured ? captureDelay : 110));
      });
    }
  }, [activePlayers, ambientDemo]);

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
    isReadyForAll: boolean;
    isMoving: boolean;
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
    const scale = group.length === 4 ? 0.46 : group.length > 1 ? 1 / Math.sqrt(group.length) : 1;
    // Keep the stack order fixed across turns so changing the active player
    // never shifts other tokens that happen to share a square.
    const sorted = [...group];
    sorted.forEach((item, idx) => {
      const displayStep = shownSteps[`${item.seat}-${item.tokenIndex}`] ?? item.relStep;
      const center = getTokenBoardCenter(item.seat, item.tokenIndex, displayStep);
      const [rawOx, rawOy] = offsets[idx] ?? [0, 0];
      const [ox, oy] = group.length === 2 || group.length === 4
        ? rotateOffset(rawOx, rawOy, (4 - rotationSteps) % 4)
        : [rawOx, rawOy];
      const isTurnOwner = item.seat === turnIndex;
      const key = `${item.seat}-${item.tokenIndex}`;
      const isReadyForAll =
        !ambientDemo &&
        isTurnOwner &&
        validTokens.includes(item.tokenIndex);
      const isMovable =
        isReadyForAll &&
        canSelectToken &&
        item.seat === mySeat;
      const isMoving = Boolean(movingTokens[key]);

      tokenRenderList.push({
        key,
        seat: item.seat,
        tokenIndex: item.tokenIndex,
        color: SEAT_COLORS[item.seat],
        relStep: item.relStep,
        x: center.col * CELL + ox,
        y: center.row * CELL + oy,
        scale,
        isMovable,
        isReadyForAll,
        isMoving,
      });
    });
  }

  // Paint moving & active/ready tokens last so every user sees them clearly on top
  tokenRenderList.sort((a, b) => {
    const aScore = (a.isMoving ? 4 : 0) + (a.isMovable ? 2 : 0) + (a.isReadyForAll ? 1 : 0);
    const bScore = (b.isMoving ? 4 : 0) + (b.isMovable ? 2 : 0) + (b.isReadyForAll ? 1 : 0);
    return aScore - bScore;
  });

  const containerStyle =
    sizePx && sizePx > 0 ? { width: sizePx, height: sizePx } : undefined;

  // Rotate the board so the local player always sits at the bottom-left corner (visual seat 3)
  const rotationDeg = rotationSteps * 90;
  const boardCenter = BOARD_SIZE / 2;

  return (
    <div
      className="walnut-frame relative flex aspect-square items-center justify-center rounded-2xl p-1.5 sm:p-2"
      style={containerStyle ?? { width: '100%', height: '100%' }}
    >
      <svg
        viewBox={`${-BOARD_GUTTER} ${-BOARD_GUTTER} ${BOARD_SIZE + BOARD_GUTTER * 2} ${BOARD_SIZE + BOARD_GUTTER * 2}`}
        className="block h-full w-full rounded-xl bg-white"
        role="img"
        aria-label="Ludo 15 by 15 game board"
      >
        <defs>
          {/* 3D pearl shell body gradient for sculpted goti pieces */}
          <linearGradient id="goti-shell" x1="15%" y1="10%" x2="88%" y2="92%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="48%" stopColor="#f1efe9" />
            <stop offset="82%" stopColor="#d8d3c8" />
            <stop offset="100%" stopColor="#b9b2a4" />
          </linearGradient>
          {/* Metallic rim ring around the dome */}
          <linearGradient id="goti-rim" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
            <stop offset="50%" stopColor="#cbd5e1" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#475569" stopOpacity="0.7" />
          </linearGradient>
          {/* Glossy curved dome specular highlight */}
          <radialGradient id="goti-specular" cx="35%" cy="22%" r="60%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.88" />
            <stop offset="48%" stopColor="#ffffff" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
          {(['RED', 'GREEN', 'YELLOW', 'BLUE'] as const).map((color) => {
            const palette = PLAYER_PALETTES[color];
            return (
              <radialGradient key={color} id={`token-enamel-${color}`} cx="32%" cy="24%" r="76%">
                <stop offset="0%" stopColor={color === 'YELLOW' ? '#fffbe6' : '#ffffff'} stopOpacity=".72" />
                <stop offset="28%" stopColor={palette.light} stopOpacity=".55" />
                <stop offset="58%" stopColor={palette.primary} />
                <stop offset="100%" stopColor={palette.deep} />
              </radialGradient>
            );
          })}
          {/* Soft realistic cast shadow under every 3D goti */}
          <radialGradient id="goti-shadow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(10, 8, 6, 0.54)" />
            <stop offset="65%" stopColor="rgba(10, 8, 6, 0.24)" />
            <stop offset="100%" stopColor="rgba(10, 8, 6, 0)" />
          </radialGradient>
        </defs>
        {/* Rotated board surface layer so current player sits at bottom-left */}
        <g transform={rotationDeg !== 0 ? `rotate(${rotationDeg} ${boardCenter} ${boardCenter})` : undefined}>
          {/* Clean crisp white base */}
          <rect x={0} y={0} width={BOARD_SIZE} height={BOARD_SIZE} fill={BOARD_COLORS.paper} />

          {/* 4 Home Yards with Active Turn Highlight */}
          {([0, 1, 2, 3] as SeatIndex[]).map((seat) => {
            const p = activePlayers.find((pl) => pl.seat === seat);
            return renderYard(
              seat,
              p,
              turnIndex === seat && p?.finishPlace === null,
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
        </g>

        {/* Upright Player Name Labels matching rotated yard corners */}
        {([0, 1, 2, 3] as SeatIndex[]).map((seat) => {
          const p = activePlayers.find((pl) => pl.seat === seat);
          return renderYardLabel(
            seat,
            p,
            turnIndex === seat && p?.finishPlace === null,
            mySeat === seat,
            ambientDemo,
            rotationSteps
          );
        })}

        {/* High-visibility 3D Sculpted Enamel Gotis / Tokens (always upright) */}
        {tokenRenderList.map((tok) => {
          const palette = PLAYER_PALETTES[tok.color];
          const baseRadius = tok.relStep >= HOME_STEP ? 16 : 24.5;
          const waitingInactiveScale = tok.relStep === -1 && tok.seat !== turnIndex && !tok.isMoving ? 0.88 : 1;
          // Keep ready tokens steady; give only the token that is moving a small size lift.
          const highlightBoost = tok.isMoving ? 1.12 : 1;
          const r = baseRadius * highlightBoost * waitingInactiveScale;
          const hopKey = hoppingTokens[tok.key] ?? 0;
          const isCaptureTraversal = capturingTokens[tok.key] ?? false;
          const isHighlighted = tok.isReadyForAll || tok.isMoving;
          const stackScale = tok.scale;
          const [drawX, drawY] = rotatePoint(tok.x, tok.y, rotationSteps);

          return (
            <g
              key={tok.key}
              className={`token-position ${tok.isMovable ? 'token-movable' : ''}`}
              style={{
                transform: `translate(${drawX}px, ${drawY}px) scale(${stackScale})`,
                transitionDuration: isCaptureTraversal ? '36ms' : undefined,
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
              {tok.isMovable && <circle cx={0} cy={0} r={36} fill="transparent" />}

              {/* Small raised circular base highlighted in dark token color when ready or moving */}
              <circle
                cx={0}
                cy={2}
                r={r * 0.88}
                fill={palette.deep}
                opacity={isHighlighted ? 0.6 : 0.35}
              />
              <circle
                cx={0}
                cy={0}
                r={r * 0.88}
                fill={isHighlighted ? palette.deep : palette.yardBg}
                stroke={isHighlighted ? '#ffffff' : palette.deep}
                strokeWidth={isHighlighted ? 3 : 2.6}
              />
              <circle
                cx={0}
                cy={0}
                r={r * 0.68}
                fill="none"
                stroke={isHighlighted ? palette.light : 'rgba(255,255,255,0.72)'}
                strokeWidth={1.8}
              />

              <g transform={`translate(0 ${-r * 1.24})`}>
                {/* Ground contact shadow stays behind the tip at the cell center */}
                <ellipse
                  cx={2}
                  cy={r * 1.1}
                  rx={r * 1.02}
                  ry={r * 0.42}
                  fill="url(#goti-shadow)"
                />

                <g
                  key={hopKey}
                  className={hopKey > 0 ? 'animate-token-hop' : undefined}
                  style={isCaptureTraversal ? { animationDuration: '42ms' } : undefined}
                >
                  <g className="token-piece">
                    {/* Bold pulsing dark-color ring visible to ALL users when ready or moving */}
                    {isHighlighted && (
                      <>
                        <circle
                          cx={0}
                          cy={-r * 0.42}
                        r={r + 6}
                          fill={palette.deep}
                        fillOpacity={tok.isMoving ? 0.12 : 0.07}
                          stroke={palette.deep}
                        strokeWidth={tok.isMoving ? 4.5 : 3.5}
                          className="animate-token-ring"
                        />
                        <circle
                          cx={0}
                          cy={-r * 0.42}
                        r={r + 3.5}
                          fill="none"
                          stroke="#ffffff"
                          strokeWidth={2.5}
                          className="animate-token-ring"
                        />
                      </>
                    )}
                    {/* Thick 3D base pedestal rim for depth */}
                    <path
                      d={`M 0 ${r * 1.33} C ${-r * 0.25} ${r * 0.98} ${-r * 0.94} ${r * 0.16} ${-r * 0.94} ${-r * 0.4} A ${r * 0.94} ${r * 0.94} 0 1 1 ${r * 0.94} ${-r * 0.4} C ${r * 0.94} ${r * 0.16} ${r * 0.25} ${r * 0.98} 0 ${r * 1.33} Z`}
                      fill="#1e293b"
                      opacity="0.34"
                    />
                    {/* Raised 3D pearl/ivory shell */}
                    <path
                      d={`M 0 ${r * 1.24} C ${-r * 0.24} ${r * 0.9} ${-r * 0.93} ${r * 0.1} ${-r * 0.93} ${-r * 0.44} A ${r * 0.93} ${r * 0.93} 0 1 1 ${r * 0.93} ${-r * 0.44} C ${r * 0.93} ${r * 0.1} ${r * 0.24} ${r * 0.9} 0 ${r * 1.24} Z`}
                      fill="url(#goti-shell)"
                      stroke="#18212a"
                      strokeWidth={2.6}
                      strokeLinejoin="round"
                    />
                    {/* Outer beveled rim highlight */}
                    <circle
                      cx={0}
                      cy={-r * 0.44}
                      r={r * 0.72}
                      fill="url(#goti-rim)"
                    />
                    {/* Deep glossy 3D domed enamel jewel cap */}
                    <circle
                      cx={0}
                      cy={-r * 0.44}
                      r={r * 0.62}
                      fill={`url(#token-enamel-${tok.color})`}
                      stroke={palette.deep}
                      strokeWidth={2.2}
                    />
                    {/* Subtle curved glass dome reflection across upper-left */}
                    <ellipse
                      cx={-r * 0.16}
                      cy={-r * 0.64}
                      rx={r * 0.34}
                      ry={r * 0.2}
                      transform={`rotate(-22 ${-r * 0.16} ${-r * 0.64})`}
                      fill="url(#goti-specular)"
                    />
                    {/* Crisp colored-shape emblem for accessibility */}
                    <g transform={`translate(0 ${-r * 0.42}) scale(.62)`}>
                      {renderTokenEmblem(tok.color, r)}
                    </g>
                    {/* Pinpoint white sparkle glint on top */}
                    <circle
                      cx={-r * 0.24}
                      cy={-r * 0.74}
                      r={r * 0.1}
                      fill="rgba(255, 255, 255, 0.85)"
                    />
                  </g>
                </g>
              </g>
            </g>
          );
        })}

        {/* Celebratory center-home firework/confetti blast when a goti reaches Home */}
        {blastEvent && (
          <g
            key={blastEvent.id}
            transform={`translate(${7.5 * CELL}, ${7.5 * CELL})`}
            pointerEvents="none"
          >
            {/* Golden expanding shockwave rings */}
            <circle
              cx={0}
              cy={0}
              r={26}
              fill="none"
              stroke="#fbbf24"
              strokeWidth={10}
              className="home-blast-ring"
            />
            <circle
              cx={0}
              cy={0}
              r={20}
              fill="none"
              stroke={blastEvent.color}
              strokeWidth={7}
              className="home-blast-ring-delayed"
            />
            {/* Radiant central star flash */}
            <path
              d={starPath(0, 0, 52, 18)}
              fill="#fef08a"
              stroke="#f59e0b"
              strokeWidth={3}
              className="home-blast-flash"
            />
            {/* 18 exploding sparks & confetti particles in 360° */}
            {Array.from({ length: 18 }).map((_, idx) => {
              const angle = (Math.PI * 2 * idx) / 18 + (idx % 2 === 0 ? 0.08 : -0.05);
              const dist = idx % 3 === 0 ? 225 : idx % 2 === 0 ? 175 : 135;
              const dx = Math.cos(angle) * dist;
              const dy = Math.sin(angle) * dist;
              const paletteColors = [blastEvent.color, '#fbbf24', '#ffffff', blastEvent.accent, '#34d399', '#38bdf8'];
              const fill = paletteColors[idx % paletteColors.length];
              const isStar = idx % 3 === 0;
              return (
                <g
                  key={idx}
                  className="home-blast-particle"
                  style={
                    {
                      '--dx': `${dx.toFixed(1)}px`,
                      '--dy': `${dy.toFixed(1)}px`,
                      '--rot': `${(idx * 67) % 360}deg`,
                      animationDelay: `${(idx % 4) * 35}ms`,
                    } as CSSProperties
                  }
                >
                  {isStar ? (
                    <path d={starPath(0, 0, 15, 6)} fill={fill} />
                  ) : idx % 2 === 0 ? (
                    <rect x={-9} y={-5} width={18} height={10} rx={2.5} fill={fill} />
                  ) : (
                    <circle cx={0} cy={0} r={8.5} fill={fill} />
                  )}
                </g>
              );
            })}
          </g>
        )}
      </svg>
    </div>
  );
}
