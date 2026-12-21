import { useEffect, useRef, useState } from 'react';

interface DiceCubeProps {
  value: number | null;
  rollingSeq: number;
  canRoll: boolean;
  onRoll: () => void;
  sizePx?: number;
  accentColor?: string;
}

const PIP_MAP: Record<number, Array<[number, number]>> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [28, 22],
    [72, 22],
    [28, 50],
    [72, 50],
    [28, 78],
    [72, 78],
  ],
};

/**
 * Final cube orientation (deg) bringing each face cleanly to the front camera.
 */
const TARGET_ROTATION: Record<number, { x: number; y: number }> = {
  1: { x: 0, y: 0 },
  6: { x: 0, y: 180 },
  3: { x: 0, y: -90 },
  4: { x: 0, y: 90 },
  2: { x: -90, y: 0 },
  5: { x: 90, y: 0 },
};

function FacePips({ face }: { face: number }) {
  const pips = PIP_MAP[face] ?? [];
  return (
    <svg viewBox="0 0 100 100" className="h-[88%] w-[88%]" aria-hidden="true">
      {pips.map(([cx, cy], idx) => (
        <circle
          key={idx}
          cx={cx}
          cy={cy}
          r={face === 1 ? 13.5 : 9.8}
          fill={face === 1 || face === 6 ? '#dc2626' : '#1b140e'}
        />
      ))}
    </svg>
  );
}

export function DiceCube({
  value,
  rollingSeq,
  canRoll,
  onRoll,
  sizePx = 54,
  accentColor = '#d97706',
}: DiceCubeProps) {
  const initialVal = value && value >= 1 && value <= 6 ? value : 1;
  const rotRef = useRef<{ x: number; y: number }>(TARGET_ROTATION[initialVal]);
  const [rotation, setRotation] = useState<{ x: number; y: number }>(TARGET_ROTATION[initialVal]);
  const [hopping, setHopping] = useState(false);

  // Rotate cleanly forward on every rollSeq update so even repeat rolls (e.g. 6 -> 6) tumble smoothly
  useEffect(() => {
    const face = value && value >= 1 && value <= 6 ? value : 1;
    const base = TARGET_ROTATION[face];

    if (rollingSeq === 0) {
      rotRef.current = base;
      setRotation(base);
      return;
    }

    const prev = rotRef.current;
    // Add 2 full forward revolutions + exact target face alignment
    const nextX = Math.ceil((prev.x + 720) / 360) * 360 + base.x;
    const nextY = Math.ceil((prev.y + 360) / 360) * 360 + base.y;
    rotRef.current = { x: nextX, y: nextY };
    setRotation({ x: nextX, y: nextY });

    setHopping(true);
    const timer = window.setTimeout(() => setHopping(false), 700);
    return () => window.clearTimeout(timer);
  }, [rollingSeq, value]);

  const half = sizePx / 2;

  return (
    <button
      type="button"
      onClick={canRoll ? onRoll : undefined}
      disabled={!canRoll}
      aria-label={canRoll ? 'Click to roll dice' : value ? `Dice shows ${value}` : 'Waiting for roll'}
      className={[
        'dice-scene relative shrink-0 rounded-xl p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#fbbf24] focus-visible:ring-offset-2',
        canRoll
          ? 'cursor-pointer hover:scale-105 active:scale-95 transition-transform duration-150'
          : 'cursor-default',
      ].join(' ')}
      style={{
        width: sizePx + 4,
        height: sizePx + 4,
      }}
    >
      {/* Subtle ready glow ring when clickable */}
      {canRoll && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-1 rounded-[14px] border-2 animate-yard-glow"
          style={{
            borderColor: accentColor,
            boxShadow: `0 0 12px ${accentColor}66`,
          }}
        />
      )}

      <div
        className={[
          'flex h-full w-full items-center justify-center',
          hopping ? 'animate-dice-hop' : canRoll ? 'animate-die-ready' : '',
        ].join(' ')}
      >
        <div
          className="dice-cube-3d"
          style={{
            width: sizePx,
            height: sizePx,
            transform: `rotateX(${rotation.x}deg) rotateY(${rotation.y}deg)`,
          }}
        >
          {/* Face 1 (Front) */}
          <div className="dice-face" style={{ transform: `rotateY(0deg) translateZ(${half}px)` }}>
            <FacePips face={1} />
          </div>
          {/* Face 6 (Back) */}
          <div className="dice-face" style={{ transform: `rotateY(180deg) translateZ(${half}px)` }}>
            <FacePips face={6} />
          </div>
          {/* Face 3 (Right) */}
          <div className="dice-face" style={{ transform: `rotateY(90deg) translateZ(${half}px)` }}>
            <FacePips face={3} />
          </div>
          {/* Face 4 (Left) */}
          <div className="dice-face" style={{ transform: `rotateY(-90deg) translateZ(${half}px)` }}>
            <FacePips face={4} />
          </div>
          {/* Face 2 (Top) */}
          <div className="dice-face" style={{ transform: `rotateX(90deg) translateZ(${half}px)` }}>
            <FacePips face={2} />
          </div>
          {/* Face 5 (Bottom) */}
          <div className="dice-face" style={{ transform: `rotateX(-90deg) translateZ(${half}px)` }}>
            <FacePips face={5} />
          </div>
        </div>
      </div>
    </button>
  );
}
