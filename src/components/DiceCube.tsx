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
    [27, 27],
    [73, 73],
  ],
  3: [
    [27, 27],
    [50, 50],
    [73, 73],
  ],
  4: [
    [27, 27],
    [73, 27],
    [27, 73],
    [73, 73],
  ],
  5: [
    [27, 27],
    [73, 27],
    [50, 50],
    [27, 73],
    [73, 73],
  ],
  6: [
    [27, 22],
    [73, 22],
    [27, 50],
    [73, 50],
    [27, 78],
    [73, 78],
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
  const isAccent = face === 1 || face === 6;
  const r = face === 1 ? 14 : 9.8;

  return (
    <svg viewBox="0 0 100 100" className="relative z-10 h-[86%] w-[86%]" aria-hidden="true">
      <defs>
        <radialGradient id={`pip-red-${face}`} cx="38%" cy="32%" r="72%">
          <stop offset="0%" stopColor="#ff5f56" />
          <stop offset="42%" stopColor="#dc2626" />
          <stop offset="100%" stopColor="#7f1d1d" />
        </radialGradient>
        <radialGradient id={`pip-dark-${face}`} cx="38%" cy="32%" r="72%">
          <stop offset="0%" stopColor="#4b4238" />
          <stop offset="45%" stopColor="#1e1712" />
          <stop offset="100%" stopColor="#050403" />
        </radialGradient>
      </defs>
      {pips.map(([cx, cy], idx) => (
        <g key={idx}>
          {/* Subtle recessed rim highlight below each pip */}
          <circle cx={cx} cy={cy + 1.4} r={r + 0.9} fill="rgba(255, 255, 255, 0.78)" />
          {/* Dark recessed inner rim */}
          <circle cx={cx} cy={cy} r={r + 0.8} fill="rgba(30, 20, 10, 0.24)" />
          {/* Glossy enamel pip core */}
          <circle
            cx={cx}
            cy={cy}
            r={r}
            fill={isAccent ? `url(#pip-red-${face})` : `url(#pip-dark-${face})`}
          />
          {/* Crisp specular glint inside pip */}
          <ellipse
            cx={cx - r * 0.28}
            cy={cy - r * 0.3}
            rx={r * 0.24}
            ry={r * 0.16}
            fill="rgba(255, 255, 255, 0.42)"
          />
        </g>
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
    // Weighty multi-axis 3D tumble (2 full X spins + 2 full Y spins) landing cleanly on the target face
    const nextX = Math.ceil((prev.x + 720) / 360) * 360 + base.x;
    const nextY = Math.ceil((prev.y + 720) / 360) * 360 + base.y;
    rotRef.current = { x: nextX, y: nextY };
    setRotation({ x: nextX, y: nextY });

    setHopping(true);
    const timer = window.setTimeout(() => setHopping(false), 1120);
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
        width: sizePx + 6,
        height: sizePx + 6,
      }}
    >
      {/* Subtle ready glow ring when clickable */}
      {canRoll && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-1 rounded-[14px] border-2 animate-yard-glow"
          style={{
            borderColor: accentColor,
            boxShadow: `0 0 14px ${accentColor}77`,
          }}
        />
      )}

      {/* Ground contact shadow underneath the 3D die */}
      <span
        aria-hidden="true"
        className={[
          'pointer-events-none absolute left-1/2 -bottom-0.5 h-2 w-[78%] -translate-x-1/2 rounded-full bg-black/30 blur-[3px]',
          hopping ? 'animate-dice-shadow' : '',
        ].join(' ')}
      />

      <div
        className={[
          'relative flex h-full w-full items-center justify-center',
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
            <span className="dice-face-gloss" aria-hidden="true" />
            <FacePips face={1} />
          </div>
          {/* Face 6 (Back) */}
          <div className="dice-face" style={{ transform: `rotateY(180deg) translateZ(${half}px)` }}>
            <span className="dice-face-gloss" aria-hidden="true" />
            <FacePips face={6} />
          </div>
          {/* Face 3 (Right) */}
          <div className="dice-face" style={{ transform: `rotateY(90deg) translateZ(${half}px)` }}>
            <span className="dice-face-gloss" aria-hidden="true" />
            <FacePips face={3} />
          </div>
          {/* Face 4 (Left) */}
          <div className="dice-face" style={{ transform: `rotateY(-90deg) translateZ(${half}px)` }}>
            <span className="dice-face-gloss" aria-hidden="true" />
            <FacePips face={4} />
          </div>
          {/* Face 2 (Top) */}
          <div className="dice-face" style={{ transform: `rotateX(90deg) translateZ(${half}px)` }}>
            <span className="dice-face-gloss" aria-hidden="true" />
            <FacePips face={2} />
          </div>
          {/* Face 5 (Bottom) */}
          <div className="dice-face" style={{ transform: `rotateX(-90deg) translateZ(${half}px)` }}>
            <span className="dice-face-gloss" aria-hidden="true" />
            <FacePips face={5} />
          </div>
        </div>
      </div>
    </button>
  );
}
