import React, { Suspense, lazy } from 'react';
import { usePreferences } from '../../context/PreferencesContext';
import type { BandiPose } from './BandiRig';

export type { BandiPose };

const BandiRig = lazy(() => import('./BandiRig'));

const POSE_LABELS: Record<BandiPose, string> = {
  idle: 'Bandi the bandicoot mascot floating cheerfully',
  wave: 'Bandi the bandicoot mascot waving hello',
  jump: 'Bandi the bandicoot mascot jumping with celebratory confetti',
  thinking: 'Bandi the bandicoot mascot thinking with a speech bubble',
  sleepy: 'Bandi the bandicoot mascot resting peacefully',
  pointing: 'Bandi the bandicoot mascot pointing at a helpful tip',
  dance: 'Bandi the bandicoot mascot celebrating with a cheerful dance',
};

const SIZE_MAP: Record<'xs' | 'sm' | 'md' | 'lg' | 'xl', string> = {
  xs: 'h-12 w-12',
  sm: 'h-20 w-20',
  md: 'h-28 w-28',
  lg: 'h-36 w-36',
  xl: 'h-44 w-44',
};

export interface BandiMascotProps {
  pose?: BandiPose;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  /** Optional short speech caption rendered cleanly beside or below Bandi */
  caption?: string;
  /** Allow clicking Bandi for a playful interaction */
  onClick?: () => void;
  /** Ignore global showBandi setting (e.g., for preview inside Settings toggle) */
  forceVisible?: boolean;
  className?: string;
}

/**
 * Lazy-loaded mascot wrapper that respects the user's "Show Bandi" toggle
 * and Reduced Motion setting automatically.
 */
export function BandiMascot({
  pose = 'idle',
  size = 'md',
  caption,
  onClick,
  forceVisible = false,
  className = '',
}: BandiMascotProps) {
  const { showBandi, capabilities } = usePreferences();

  if (!showBandi && !forceVisible) {
    return null;
  }

  const sizeClass = SIZE_MAP[size];

  const inner = (
    <Suspense
      fallback={
        <div
          aria-hidden="true"
          className={`${sizeClass} rounded-full bg-violet-500/10`}
        />
      }
    >
      <BandiRig
        pose={pose}
        reducedMotion={capabilities.prefersReducedMotion}
        className={sizeClass}
      />
    </Suspense>
  );

  return (
    <div
      className={`inline-flex flex-col items-center justify-center ${className}`}
      role={onClick ? undefined : 'img'}
      aria-label={onClick ? undefined : POSE_LABELS[pose]}
    >
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          aria-label={`${POSE_LABELS[pose]} — click to say hi`}
          className="btn-tactile group relative inline-flex items-center justify-center rounded-full focus-visible:outline-none"
        >
          {inner}
        </button>
      ) : (
        inner
      )}
      {caption && (
        <p className="mt-1 max-w-[220px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-glass-solid)] px-3 py-1 text-center text-[11px] font-medium text-[var(--text-secondary)] shadow-sm">
          {caption}
        </p>
      )}
    </div>
  );
}
