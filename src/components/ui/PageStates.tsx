import React from 'react';
import { RefreshCw } from 'lucide-react';
import { BandiMascot } from '../mascot/BandiMascot';
import {
  PageHeaderIllustration,
  type PageIllustrationKind,
} from '../art/PageHeaderIllustrations';
import { CornerTicks } from '../dashboard/DashboardWidgets';
import { usePreferences } from '../../context/PreferencesContext';

/** Unified illustrated empty state used across every workspace page */
export function PageEmptyState({
  illustration,
  useBandiSleepy = true,
  title,
  description,
  actionLabel,
  onAction,
}: {
  illustration?: PageIllustrationKind;
  useBandiSleepy?: boolean;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { capabilities } = usePreferences();
  return (
    <div className="glass-panel relative flex flex-col items-center rounded-3xl px-6 py-10 text-center sm:py-12">
      <CornerTicks />
      <div className="flex items-end justify-center gap-1">
        {illustration && (
          <PageHeaderIllustration
            variant={illustration}
            reducedMotion={capabilities.prefersReducedMotion}
            className="h-28 w-40 opacity-95"
          />
        )}
        {useBandiSleepy && (
          <BandiMascot
            pose="sleepy"
            size="sm"
            className={illustration ? '-ml-5' : ''}
          />
        )}
      </div>
      <h2 className="font-display mt-3 text-base font-bold text-[var(--text-primary)]">
        {title}
      </h2>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="primary-gradient-btn btn-tactile mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-full px-5 py-2 text-xs font-semibold"
        >
          <span>{actionLabel}</span>
        </button>
      )}
    </div>
  );
}

/** Friendly error card (never leaks raw technical errors to students) */
export function PageErrorState({
  title = 'Something went wrong',
  message = 'We could not load this section right now. Please try again in a moment.',
  onRetry,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="glass-panel relative flex flex-col items-center rounded-3xl border border-amber-500/30 px-6 py-10 text-center"
    >
      <CornerTicks color="rgba(245, 158, 11, 0.45)" />
      <BandiMascot pose="thinking" size="sm" />
      <h2 className="font-display mt-3 text-base font-bold text-[var(--text-primary)]">
        {title}
      </h2>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
        {message}
      </p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="primary-gradient-btn btn-tactile mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-full px-5 py-2 text-xs font-semibold"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Try again</span>
        </button>
      )}
    </div>
  );
}

/** Layout-matched shimmer skeletons for each page */
export function PageSkeleton({
  variant,
}: {
  variant:
    | 'live'
    | 'coursework'
    | 'notices'
    | 'files'
    | 'ai'
    | 'routine'
    | 'simulation'
    | 'settings';
}) {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading workspace page">
      {/* Header shimmer matching PageHeader */}
      <div className="skeleton-shimmer h-[132px] w-full rounded-[26px] lg:h-[192px]" />

      {variant === 'live' && (
        <>
          <div className="skeleton-shimmer h-[360px] w-full rounded-3xl" />
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <div className="skeleton-shimmer h-[380px] rounded-3xl xl:col-span-8" />
            <div className="skeleton-shimmer h-[380px] rounded-3xl xl:col-span-4" />
          </div>
        </>
      )}

      {variant === 'coursework' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-4">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton-shimmer h-24 rounded-2xl" />
            ))}
          </div>
          <div className="skeleton-shimmer h-96 rounded-3xl lg:col-span-8" />
        </div>
      )}

      {variant === 'notices' && (
        <div className="space-y-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton-shimmer h-36 rounded-2xl" />
          ))}
        </div>
      )}

      {variant === 'files' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton-shimmer h-56 rounded-2xl" />
          ))}
        </div>
      )}

      {variant === 'ai' && <div className="skeleton-shimmer h-[520px] w-full rounded-3xl" />}

      {variant === 'routine' && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-7">
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="skeleton-shimmer h-72 rounded-2xl" />
          ))}
        </div>
      )}

      {variant === 'simulation' && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="skeleton-shimmer h-20 rounded-2xl" />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <div className="skeleton-shimmer h-[460px] rounded-3xl xl:col-span-8" />
            <div className="skeleton-shimmer h-[460px] rounded-3xl xl:col-span-4" />
          </div>
        </>
      )}

      {variant === 'settings' && (
        <div className="space-y-5">
          <div className="skeleton-shimmer h-56 rounded-3xl" />
          <div className="skeleton-shimmer h-56 rounded-3xl" />
        </div>
      )}
    </div>
  );
}
