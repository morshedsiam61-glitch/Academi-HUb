import React, { useMemo } from 'react';

interface CoverPalette {
  from: string;
  via: string;
  to: string;
  accent: string;
  pattern: 'isometric-grid' | 'orbit-rings' | 'prism-cubes' | 'wave-strata';
}

const COVER_PALETTES: CoverPalette[] = [
  {
    from: '#1E1B4B',
    via: '#4C1D95',
    to: '#0E7490',
    accent: '#22D3EE',
    pattern: 'isometric-grid',
  },
  {
    from: '#0F172A',
    via: '#312E81',
    to: '#9A3412',
    accent: '#FF6A2B',
    pattern: 'prism-cubes',
  },
  {
    from: '#064E3B',
    via: '#0F766E',
    to: '#312E81',
    accent: '#34D399',
    pattern: 'orbit-rings',
  },
  {
    from: '#1E1B4B',
    via: '#6D28D9',
    to: '#C2410C',
    accent: '#FF6A2B',
    pattern: 'wave-strata',
  },
  {
    from: '#082F49',
    via: '#1D4ED8',
    to: '#6D28D9',
    accent: '#22D3EE',
    pattern: 'prism-cubes',
  },
  {
    from: '#172554',
    via: '#0E7490',
    to: '#047857',
    accent: '#34D399',
    pattern: 'isometric-grid',
  },
];

function hashString(input: string): number {
  let h = 2166136261;
  const normalized = (input || 'COURSE').trim().toUpperCase();
  for (let i = 0; i < normalized.length; i++) {
    h ^= normalized.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function getClassCoverStyle(courseCode: string): CoverPalette & { seed: number } {
  const seed = hashString(courseCode);
  return {
    ...COVER_PALETTES[seed % COVER_PALETTES.length],
    seed,
  };
}

export interface ClassCoverArtProps {
  courseCode: string;
  sectionName?: string;
  compact?: boolean;
  className?: string;
}

/**
 * Deterministic unique class cover banner generated from the course code.
 * Displays layered deep-navy/violet/cyan/orange/emerald gradients with crisp
 * isometric geometric motifs — ready for class cards and the sidebar switcher.
 */
export function ClassCoverArt({
  courseCode,
  sectionName,
  compact = false,
  className = '',
}: ClassCoverArtProps) {
  const { from, via, to, accent, pattern, seed } = useMemo(
    () => getClassCoverStyle(courseCode),
    [courseCode],
  );
  const gradId = `cc-${seed % 99999}`;
  const shortCode = (courseCode || 'CLS').trim().slice(0, 8).toUpperCase();

  return (
    <div
      className={`relative overflow-hidden select-none ${className}`}
      role="img"
      aria-label={`${courseCode}${sectionName ? ` — ${sectionName}` : ''} classroom cover`}
    >
      <svg
        viewBox={compact ? '0 0 80 80' : '0 0 320 120'}
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full"
        fill="none"
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={from} />
            <stop offset="55%" stopColor={via} />
            <stop offset="100%" stopColor={to} />
          </linearGradient>
          <radialGradient id={`${gradId}-glow`} cx="82%" cy="22%" r="60%">
            <stop offset="0%" stopColor={accent} stopOpacity="0.52" />
            <stop offset="100%" stopColor={accent} stopOpacity="0" />
          </radialGradient>
        </defs>

        <rect width="100%" height="100%" fill={`url(#${gradId})`} />
        <rect width="100%" height="100%" fill={`url(#${gradId}-glow)`} />

        {/* Isometric pattern motif */}
        {pattern === 'isometric-grid' && (
          <g stroke="#FFFFFF" strokeOpacity="0.16" strokeWidth="1.2">
            <path d="M-20 70 L90 15 L200 70 L90 125 Z" />
            <path d="M90 15 L200 -40 L310 15 L200 70 Z" />
            <path d="M140 80 L250 25 L360 80 L250 135 Z" fill={accent} fillOpacity="0.12" />
          </g>
        )}

        {pattern === 'orbit-rings' && (
          <g fill="none">
            <ellipse
              cx={compact ? 58 : 250}
              cy={compact ? 24 : 58}
              rx={compact ? 28 : 88}
              ry={compact ? 14 : 34}
              transform={compact ? 'rotate(-20 58 24)' : 'rotate(-16 250 58)'}
              stroke="#FFFFFF"
              strokeOpacity="0.22"
              strokeWidth="1.5"
            />
            <ellipse
              cx={compact ? 58 : 250}
              cy={compact ? 24 : 58}
              rx={compact ? 16 : 52}
              ry={compact ? 8 : 20}
              transform={compact ? 'rotate(-20 58 24)' : 'rotate(-16 250 58)'}
              stroke={accent}
              strokeOpacity="0.65"
              strokeWidth="1.5"
            />
            <circle cx={compact ? 58 : 250} cy={compact ? 24 : 58} r={compact ? 5 : 9} fill={accent} fillOpacity="0.88" />
          </g>
        )}

        {pattern === 'prism-cubes' && (
          <g>
            <g transform={compact ? 'translate(26, 22) scale(0.55)' : 'translate(215, 22) scale(0.95)'}>
              <path d="M40 0 L76 20 L40 40 L4 20 Z" fill="#FFFFFF" fillOpacity="0.24" />
              <path d="M4 20 L40 40 V80 L4 60 Z" fill={accent} fillOpacity="0.34" />
              <path d="M76 20 L40 40 V80 L76 60 Z" fill="#070B14" fillOpacity="0.32" />
            </g>
            {!compact && (
              <g transform="translate(154, 48) scale(0.52)">
                <path d="M40 0 L76 20 L40 40 L4 20 Z" fill={accent} fillOpacity="0.48" />
                <path d="M4 20 L40 40 V80 L4 60 Z" fill="#FFFFFF" fillOpacity="0.18" />
                <path d="M76 20 L40 40 V80 L76 60 Z" fill="#070B14" fillOpacity="0.28" />
              </g>
            )}
          </g>
        )}

        {pattern === 'wave-strata' && (
          <g fill="none">
            <path
              d="M-10 88 Q 80 42, 170 76 T 340 48"
              stroke={accent}
              strokeOpacity="0.52"
              strokeWidth="2.4"
            />
            <path
              d="M-10 104 Q 95 62, 185 92 T 340 66"
              stroke="#FFFFFF"
              strokeOpacity="0.24"
              strokeWidth="1.6"
            />
            <circle cx={compact ? 56 : 264} cy={compact ? 26 : 36} r={compact ? 10 : 18} fill={accent} fillOpacity="0.25" />
          </g>
        )}

        {/* Top-left subtle glass sheen */}
        <path
          d={compact ? 'M0 0 H80 L0 44 Z' : 'M0 0 H210 L0 72 Z'}
          fill="#FFFFFF"
          fillOpacity="0.08"
        />

        {compact && (
          <text
            x="40"
            y="46"
            textAnchor="middle"
            fill="#F4F7FC"
            fontSize="16"
            fontWeight="800"
            fontFamily="var(--font-mono)"
            letterSpacing="0.04em"
          >
            {shortCode.slice(0, 3)}
          </text>
        )}
      </svg>
    </div>
  );
}
