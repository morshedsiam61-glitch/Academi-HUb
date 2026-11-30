import React from 'react';
import { ArtPackAsset } from './ArtPackAsset';

export type EmptyStateArtVariant =
  | 'notices'
  | 'routine'
  | 'files'
  | 'polls'
  | 'submissions'
  | 'generic';

const EMPTY_ART_META: Record<EmptyStateArtVariant, { artKey: string; alt: string }> = {
  notices: {
    artKey: 'empty-notices',
    alt: 'Isometric megaphone with paper planes and floating announcement envelope',
  },
  routine: {
    artKey: 'empty-routine',
    alt: 'Isometric desk calendar with floating clock dial and schedule markers',
  },
  files: {
    artKey: 'empty-files',
    alt: 'Isometric floating document deck with glowing cyan magnifying lens',
  },
  polls: {
    artKey: 'empty-polls',
    alt: 'Isometric rising three-dimensional poll bars with floating vote card',
  },
  submissions: {
    artKey: 'empty-submissions',
    alt: 'Isometric assignment clipboard with floating pencil and completion star',
  },
  generic: {
    artKey: 'empty-generic',
    alt: 'Isometric floating academic study platform with glowing light bulb',
  },
};

function EmptySvgArt({ variant }: { variant: EmptyStateArtVariant }) {
  return (
    <svg viewBox="0 0 240 160" fill="none" className="h-full w-full">
      <defs>
        <radialGradient id={`es-glow-${variant}`} cx="50%" cy="55%" r="48%">
          <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.34" />
          <stop offset="60%" stopColor="#22D3EE" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#070B14" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`es-plate-${variant}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#312E81" stopOpacity="0.82" />
          <stop offset="100%" stopColor="#0F172A" stopOpacity="0.92" />
        </linearGradient>
        <linearGradient id={`es-violet-${variant}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#A78BFA" />
          <stop offset="100%" stopColor="#6D28D9" />
        </linearGradient>
        <linearGradient id={`es-cyan-${variant}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#67E8F9" />
          <stop offset="100%" stopColor="#0891B2" />
        </linearGradient>
        <linearGradient id={`es-orange-${variant}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FF925E" />
          <stop offset="100%" stopColor="#FF6A2B" />
        </linearGradient>
      </defs>

      {/* Ambient glow & isometric floating base */}
      <ellipse cx="120" cy="112" rx="92" ry="42" fill={`url(#es-glow-${variant})`} />
      <path
        d="M120 82 L188 112 L120 142 L52 112 Z"
        fill={`url(#es-plate-${variant})`}
        stroke="#A78BFA"
        strokeOpacity="0.32"
        strokeWidth="1.2"
      />
      <path d="M52 112 L120 142 V149 L52 119 Z" fill="#1E1B4B" fillOpacity="0.85" />
      <path d="M188 112 L120 142 V149 L188 119 Z" fill="#0B1120" fillOpacity="0.9" />

      {/* Sparkle stars */}
      <circle cx="52" cy="48" r="3" fill="#22D3EE" fillOpacity="0.85" />
      <circle cx="192" cy="44" r="3.5" fill="#FF6A2B" fillOpacity="0.85" />
      <circle cx="176" cy="76" r="2.2" fill="#34D399" fillOpacity="0.9" />

      {variant === 'notices' && (
        <g>
          {/* Isometric megaphone */}
          <path d="M84 68 L138 44 V92 L84 82 Z" fill={`url(#es-violet-${variant})`} />
          <ellipse cx="138" cy="68" rx="9" ry="24" fill="#22D3EE" fillOpacity="0.85" />
          <rect x="74" y="66" width="14" height="18" rx="5" fill={`url(#es-orange-${variant})`} />
          <path d="M82 84 L89 102 L98 99 L92 82 Z" fill="#CBD5E1" fillOpacity="0.85" />
          {/* Flying paper plane */}
          <path d="M196 34 L152 46 L168 53 L196 34Z" fill="#F4F7FC" />
          <path d="M196 34 L168 53 L172 64 L196 34Z" fill="#22D3EE" />
        </g>
      )}

      {variant === 'routine' && (
        <g>
          {/* Isometric rounded calendar card */}
          <rect x="76" y="34" width="76" height="72" rx="14" fill="#172554" stroke="#8B5CF6" strokeOpacity="0.55" strokeWidth="1.5" />
          <path d="M76 48 C76 40 82 34 90 34 H138 C146 34 152 40 152 48 V54 H76 V48 Z" fill={`url(#es-violet-${variant})`} />
          <rect x="92" y="26" width="8" height="16" rx="4" fill="#22D3EE" />
          <rect x="128" y="26" width="8" height="16" rx="4" fill="#22D3EE" />
          <rect x="90" y="64" width="16" height="12" rx="3" fill="#22D3EE" fillOpacity="0.4" />
          <rect x="112" y="64" width="24" height="12" rx="3" fill="#FF6A2B" fillOpacity="0.7" />
          <rect x="90" y="82" width="46" height="10" rx="3" fill="#34D399" fillOpacity="0.4" />
          {/* Floating clock orb */}
          <circle cx="164" cy="84" r="21" fill="#0C1324" stroke="#22D3EE" strokeWidth="2.5" />
          <path d="M164 73 V84 L172 88" stroke="#FF6A2B" strokeWidth="2.8" strokeLinecap="round" />
        </g>
      )}

      {variant === 'files' && (
        <g>
          {/* Floating stack of glass slide cards */}
          <path d="M70 84 L120 62 L170 84 L120 106 Z" fill="#1E293B" stroke="#8B5CF6" strokeOpacity="0.5" />
          <path d="M70 68 L120 46 L170 68 L120 90 Z" fill={`url(#es-violet-${variant})`} fillOpacity="0.78" />
          <path d="M70 52 L120 30 L170 52 L120 74 Z" fill="#F4F7FC" fillOpacity="0.92" />
          <path d="M100 50 L132 36" stroke="#8B5CF6" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M108 58 L144 43" stroke="#22D3EE" strokeWidth="2.6" strokeLinecap="round" />
          {/* Glowing magnifier */}
          <circle cx="158" cy="84" r="17" fill="#22D3EE" fillOpacity="0.24" stroke="#22D3EE" strokeWidth="3" />
          <path d="M170 96 L184 110" stroke="#FF6A2B" strokeWidth="5" strokeLinecap="round" />
        </g>
      )}

      {variant === 'polls' && (
        <g>
          {/* Rising 3D poll bars */}
          <rect x="78" y="68" width="22" height="44" rx="6" fill="#34D399" />
          <rect x="109" y="42" width="22" height="70" rx="6" fill={`url(#es-cyan-${variant})`} />
          <rect x="140" y="54" width="22" height="58" rx="6" fill={`url(#es-orange-${variant})`} />
          {/* Check badge */}
          <circle cx="166" cy="40" r="14" fill="#8B5CF6" />
          <path d="M160 40 L164.5 44.5 L173 36" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      )}

      {variant === 'submissions' && (
        <g>
          {/* Isometric assignment clipboard */}
          <rect x="82" y="34" width="68" height="82" rx="12" fill="#172554" stroke="#22D3EE" strokeOpacity="0.5" strokeWidth="1.5" />
          <rect x="102" y="26" width="28" height="14" rx="6" fill={`url(#es-violet-${variant})`} />
          <rect x="96" y="54" width="40" height="6" rx="3" fill="#F4F7FC" fillOpacity="0.7" />
          <rect x="96" y="68" width="32" height="6" rx="3" fill="#22D3EE" fillOpacity="0.55" />
          <rect x="96" y="82" width="36" height="6" rx="3" fill="#34D399" fillOpacity="0.55" />
          {/* Completion star & pencil */}
          <path d="M168 42 L173 53 L184 55 L176 63 L178 74 L168 68 L158 74 L160 63 L152 55 L163 53 Z" fill={`url(#es-orange-${variant})`} />
        </g>
      )}

      {variant === 'generic' && (
        <g>
          {/* Floating cube + glowing light bulb */}
          <path d="M120 34 L158 54 L120 74 L82 54 Z" fill={`url(#es-cyan-${variant})`} />
          <path d="M82 54 L120 74 V112 L82 92 Z" fill={`url(#es-violet-${variant})`} />
          <path d="M158 54 L120 74 V112 L158 92 Z" fill="#1E1B4B" />
          <circle cx="158" cy="40" r="14" fill={`url(#es-orange-${variant})`} />
          <circle cx="158" cy="40" r="20" fill="#FF6A2B" fillOpacity="0.18" />
        </g>
      )}
    </svg>
  );
}

export function EmptyStateIllustration({
  variant = 'generic',
  className = 'w-48',
}: {
  variant?: EmptyStateArtVariant;
  className?: string;
}) {
  const meta = EMPTY_ART_META[variant];
  return (
    <ArtPackAsset
      artKey={meta.artKey}
      alt={meta.alt}
      aspectRatio="3 / 2"
      className={`mx-auto ${className}`}
      fallbackSvg={<EmptySvgArt variant={variant} />}
    />
  );
}

export interface EmptyStateCardProps {
  variant?: EmptyStateArtVariant;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Optional custom slot (used in Step 2 to nest Bandi mascot alongside the artwork). */
  companion?: React.ReactNode;
  className?: string;
}

/**
 * Reusable illustrated empty-state card with isometric SVG art,
 * friendly guidance copy, and an accessible primary CTA.
 */
export function EmptyStateCard({
  variant = 'generic',
  title,
  description,
  actionLabel,
  onAction,
  companion,
  className = '',
}: EmptyStateCardProps) {
  return (
    <div
      className={`glass-panel flex flex-col items-center justify-center rounded-2xl px-6 py-8 text-center ${className}`}
    >
      <div className="relative flex items-end justify-center gap-2">
        <EmptyStateIllustration variant={variant} className="w-44 sm:w-52" />
        {companion}
      </div>
      <h3 className="font-display mt-3 text-base font-semibold text-[var(--text-primary)] sm:text-lg">
        {title}
      </h3>
      <p className="mt-1.5 max-w-sm text-sm text-[var(--text-secondary)]">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="primary-gradient-btn mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
