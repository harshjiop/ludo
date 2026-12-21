import type { PlayerColor } from '../../shared/ludoTypes.ts';

export function BrandMark({ size = 'lg' }: { size?: 'sm' | 'lg' }) {
  const iconSize = size === 'lg' ? 48 : 30;
  return (
    <div className="flex items-center gap-3">
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0 drop-shadow-md"
      >
        <rect x="2" y="2" width="44" height="44" rx="11" fill="#432618" stroke="#d9a441" strokeWidth="2" />
        <rect x="6" y="6" width="36" height="36" rx="7" fill="#f6f1e6" />
        <rect x="8" y="8" width="14" height="14" rx="3" fill="#c9312b" />
        <rect x="26" y="8" width="14" height="14" rx="3" fill="#1f7a4c" />
        <rect x="26" y="26" width="14" height="14" rx="3" fill="#d49415" />
        <rect x="8" y="26" width="14" height="14" rx="3" fill="#215aa8" />
        <circle cx="24" cy="24" r="6" fill="#f6f1e6" stroke="#432618" strokeWidth="2" />
        <circle cx="24" cy="24" r="2.6" fill="#d9a441" />
      </svg>
      <div className="leading-none">
        <div
          className={size === 'lg' ? 'text-4xl font-bold tracking-tight text-[#f6f1e6]' : 'text-lg font-bold tracking-tight text-[#f6f1e6]'}
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Ludo Table
        </div>
        {size === 'lg' && (
          <div className="mt-1.5 text-xs tracking-wide text-[#d9c7a3]">
            Online Rooms · Same Wi-Fi LAN
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Distinct geometric glyph per seat color so state is never communicated by hue alone.
 */
export function ShapeGlyph({
  color,
  size = 12,
  fill = 'currentColor',
}: {
  color: PlayerColor;
  size?: number;
  fill?: string;
}) {
  if (color === 'RED') {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
        <polygon points="8,1.5 14.5,8 8,14.5 1.5,8" fill={fill} />
      </svg>
    );
  }
  if (color === 'GREEN') {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="8" cy="4.8" r="3" fill={fill} />
        <circle cx="4.8" cy="9.5" r="3" fill={fill} />
        <circle cx="11.2" cy="9.5" r="3" fill={fill} />
        <rect x="6.9" y="9" width="2.2" height="5" rx="0.8" fill={fill} />
      </svg>
    );
  }
  if (color === 'YELLOW') {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
        <polygon points="8,1 10.1,5.7 15.2,6.2 11.4,9.6 12.5,14.6 8,12 3.5,14.6 4.6,9.6 0.8,6.2 5.9,5.7" fill={fill} />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <polygon points="8,1.5 14,5 14,11 8,14.5 2,11 2,5" fill={fill} />
    </svg>
  );
}
