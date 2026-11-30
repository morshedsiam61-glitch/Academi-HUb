import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { usePreferences } from '../../context/PreferencesContext';
import type { MemberRole, WorkspaceRoute } from '../../types/academic';
import { WORKSPACE_ROUTE_META } from './routeMeta';

export type NavigationDirection = 'forward' | 'back';

interface WindowTransitionStageProps {
  activeRoute: WorkspaceRoute;
  role: MemberRole;
  /** Monotonic sequence incremented ONLY on post-initial navigations (0 on direct first load) */
  navigationSeq: number;
  direction: NavigationDirection;
  children: React.ReactNode;
}

interface FlipDelta {
  dx: number;
  dy: number;
  sx: number;
  sy: number;
}

interface ClosingGhost {
  id: number;
  route: WorkspaceRoute;
  targetDelta: FlipDelta;
}

type TransitionTier = 'none' | 'instant' | 'compact' | 'full';

function getRoleWindowTokens(role: MemberRole) {
  if (role === 'teacher') {
    return {
      border: 'rgba(167, 139, 250, 0.48)',
      glow: '0 28px 76px -18px rgba(139, 92, 246, 0.38), 0 0 0 1px rgba(167, 139, 250, 0.34)',
      tabBg: 'rgba(139, 92, 246, 0.16)',
      accentText: 'text-violet-500 dark:text-violet-300',
      barGradient: 'linear-gradient(90deg, #8B5CF6 0%, #22D3EE 65%, #FF6A2B 100%)',
    };
  }
  if (role === 'monitor') {
    return {
      border: 'rgba(34, 211, 238, 0.46)',
      glow: '0 28px 76px -18px rgba(34, 211, 238, 0.36), 0 0 0 1px rgba(34, 211, 238, 0.32)',
      tabBg: 'rgba(34, 211, 238, 0.14)',
      accentText: 'text-cyan-600 dark:text-cyan-300',
      barGradient: 'linear-gradient(90deg, #22D3EE 0%, #8B5CF6 70%, #FF6A2B 100%)',
    };
  }
  return {
    border: 'rgba(52, 211, 153, 0.44)',
    glow: '0 28px 76px -18px rgba(52, 211, 153, 0.32), 0 0 0 1px rgba(52, 211, 153, 0.30)',
    tabBg: 'rgba(52, 211, 153, 0.14)',
    accentText: 'text-emerald-600 dark:text-emerald-300',
    barGradient: 'linear-gradient(90deg, #34D399 0%, #22D3EE 65%, #8B5CF6 100%)',
  };
}

/** Measures transform-only FLIP delta from a sidebar nav item to the workspace stage */
function measureNavDelta(route: WorkspaceRoute, stageEl: HTMLElement | null): FlipDelta {
  const fallback: FlipDelta = { dx: -175, dy: 28, sx: 0.28, sy: 0.14 };
  if (typeof window === 'undefined' || !stageEl) return fallback;

  const stageRect = stageEl.getBoundingClientRect();
  if (stageRect.width < 100) return fallback;

  const navBtn = document.querySelector<HTMLElement>(
    `aside [data-nav-route="${route}"], nav [data-nav-route="${route}"]`,
  );
  if (!navBtn) return fallback;

  const navRect = navBtn.getBoundingClientRect();
  if (navRect.width === 0 && navRect.height === 0) return fallback;

  const dx = Math.max(-440, Math.min(440, navRect.left - stageRect.left));
  const dy = Math.max(-240, Math.min(520, navRect.top - stageRect.top));
  const sx = Math.max(0.22, Math.min(0.42, navRect.width / Math.max(stageRect.width, 320)));
  const sy = Math.max(0.09, Math.min(0.22, navRect.height / Math.max(stageRect.height, 420)));

  return { dx, dy, sx, sy };
}

/**
 * Step 4: "Window-Open" Navigation Transition Stage.
 * - Purely visual wrapper around immediate route changes (never blocks data loading or clicks).
 * - Animates transform & opacity ONLY (zero width/height/top/left animations, zero layout jump).
 * - Synchronous FLIP measurement ensures every single click launches directly from the clicked
 *   sidebar item's exact viewport rect with zero off-by-one frame delay.
 * - Full desktop mode: spring open into rounded theme-aware glass window + slim 38px chrome
 *   that collapses cleanly into the page header + brief boot ribbon on big features + subtle
 *   background zoom/blur (removed when 3D is Off) + reverse shrink ghost.
 * - Mobile (< 768px) & Low-Data Mode: crisp 250ms scale(0.98->1) + fade + slim title bar.
 * - Reduced Motion or Window Animations Off: 150ms opacity-only fade.
 * - Moves focus to page heading & announces navigation via aria-live for accessibility.
 */
export function WindowTransitionStage({
  activeRoute,
  role,
  navigationSeq,
  direction,
  children,
}: WindowTransitionStageProps) {
  const { canRender3D, capabilities, windowAnimationsEnabled } = usePreferences();

  const stageRef = useRef<HTMLDivElement>(null);
  const prevRouteRef = useRef<WorkspaceRoute>(activeRoute);
  const visitedRoutesRef = useRef<Set<WorkspaceRoute>>(new Set([activeRoute]));

  const [phase, setPhase] = useState<'idle' | 'opening' | 'settling'>('idle');
  const [showBootRibbon, setShowBootRibbon] = useState(false);
  const [bootDurationMs, setBootDurationMs] = useState(260);
  const [closingGhost, setClosingGhost] = useState<ClosingGhost | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const meta = WORKSPACE_ROUTE_META[activeRoute];
  const Icon = meta.icon;
  const roleTokens = getRoleWindowTokens(role);

  // Determine exact transition tier
  const tier: TransitionTier =
    navigationSeq === 0
      ? 'none'
      : capabilities.prefersReducedMotion || !windowAnimationsEnabled
        ? 'instant'
        : capabilities.isMobileViewport || capabilities.isLowDataMode
          ? 'compact'
          : 'full';

  // When 3D is Off, keep the 2D window transition but strip glow & blur for lean performance
  const allowGlowAndBlur = tier === 'full' && canRender3D;

  // Compute exact FLIP transform synchronously on render so Motion's `initial` uses the real sidebar rect on frame 1
  const flipDelta = useMemo<FlipDelta>(() => {
    if (tier === 'full') {
      return measureNavDelta(activeRoute, stageRef.current);
    }
    if (tier === 'compact') {
      return { dx: 0, dy: 0, sx: 0.98, sy: 0.98 };
    }
    return { dx: 0, dy: 0, sx: 1, sy: 1 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRoute, navigationSeq, tier]);

  // Orchestrate chrome collapse, reverse shrink ghost, background zoom, boot ribbon, and focus management.
  // Any rapid click immediately runs the previous cleanup and starts fresh with zero stuck windows.
  useEffect(() => {
    const outgoingRoute = prevRouteRef.current;
    prevRouteRef.current = activeRoute;

    if (navigationSeq === 0) {
      visitedRoutesRef.current.add(activeRoute);
      return;
    }

    const wasAlreadyVisited = visitedRoutesRef.current.has(activeRoute);
    visitedRoutesRef.current.add(activeRoute);

    setAnnouncement(`Opened ${meta.label}`);

    const focusHeading = () => {
      const container = stageRef.current;
      if (!container) return;
      const heading = container.querySelector<HTMLElement>('h1, [data-page-heading]');
      const target = heading ?? container;
      if (!target.hasAttribute('tabindex')) {
        target.setAttribute('tabindex', '-1');
      }
      target.focus({ preventScroll: true });
    };

    if (tier === 'instant') {
      setPhase('idle');
      setShowBootRibbon(false);
      setClosingGhost(null);
      document.documentElement.removeAttribute('data-window-transition');
      const tFocus = window.setTimeout(focusHeading, 160);
      return () => window.clearTimeout(tFocus);
    }

    if (tier === 'compact') {
      setPhase('opening');
      setShowBootRibbon(false);
      setClosingGhost(null);
      document.documentElement.removeAttribute('data-window-transition');

      const tSettle = window.setTimeout(() => setPhase('settling'), 240);
      const tIdle = window.setTimeout(() => {
        setPhase('idle');
        focusHeading();
      }, 420);
      return () => {
        window.clearTimeout(tSettle);
        window.clearTimeout(tIdle);
      };
    }

    // Full desktop timeline: standard ~740ms, big feature ~980ms
    if (outgoingRoute !== activeRoute) {
      const targetRouteForGhost = direction === 'back' ? outgoingRoute : activeRoute;
      const ghostDelta = measureNavDelta(targetRouteForGhost, stageRef.current);
      setClosingGhost({
        id: navigationSeq,
        route: outgoingRoute,
        targetDelta: ghostDelta,
      });
    } else {
      setClosingGhost(null);
    }

    const isBig = meta.isBigFeature;
    const ribbonMs = wasAlreadyVisited ? 160 : 280;
    setBootDurationMs(ribbonMs);
    setShowBootRibbon(isBig);
    setPhase('opening');

    if (allowGlowAndBlur) {
      document.documentElement.setAttribute('data-window-transition', 'active');
    } else {
      document.documentElement.removeAttribute('data-window-transition');
    }

    const bgResetAt = isBig ? 440 : 340;
    const ghostClearAt = 270;
    const bootHideAt = isBig ? ribbonMs + 130 : 0;
    const settleAt = isBig ? 720 : 530;
    const doneAt = isBig ? 980 : 750;

    const tGhost = window.setTimeout(() => setClosingGhost(null), ghostClearAt);
    const tBg = window.setTimeout(() => {
      document.documentElement.removeAttribute('data-window-transition');
    }, bgResetAt);
    const tBoot = isBig ? window.setTimeout(() => setShowBootRibbon(false), bootHideAt) : 0;
    const tSettle = window.setTimeout(() => setPhase('settling'), settleAt);
    const tDone = window.setTimeout(() => {
      setPhase('idle');
      setShowBootRibbon(false);
      focusHeading();
    }, doneAt);

    return () => {
      window.clearTimeout(tGhost);
      window.clearTimeout(tBg);
      if (tBoot) window.clearTimeout(tBoot);
      window.clearTimeout(tSettle);
      window.clearTimeout(tDone);
      document.documentElement.removeAttribute('data-window-transition');
    };
  }, [activeRoute, navigationSeq, direction, tier, meta.label, meta.isBigFeature, allowGlowAndBlur]);

  const showChrome = phase !== 'idle' && (tier === 'full' || tier === 'compact');
  const chromeCollapsing = phase === 'settling';

  return (
    <div ref={stageRef} className="relative min-h-[58vh] outline-none">
      {/* Screen-reader live region announcing page transitions */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {/* Outgoing Reverse-Shrink Window Ghost (non-interactive, runs simultaneously while new route opens) */}
      {closingGhost && tier === 'full' && (
        <motion.div
          key={`ghost-${closingGhost.id}`}
          aria-hidden="true"
          initial={{ x: 0, y: 0, scaleX: 1, scaleY: 1, opacity: 0.44 }}
          animate={{
            x: closingGhost.targetDelta.dx,
            y: closingGhost.targetDelta.dy,
            scaleX: closingGhost.targetDelta.sx,
            scaleY: closingGhost.targetDelta.sy,
            opacity: 0,
          }}
          transition={{ duration: 0.24, ease: [0.4, 0, 1, 1] }}
          style={{
            transformOrigin: '0 0',
            borderColor: allowGlowAndBlur ? roleTokens.border : 'var(--border-strong)',
          }}
          className="pointer-events-none absolute inset-0 z-10 overflow-hidden rounded-[18px] border bg-[var(--bg-surface)]/75 will-change-transform"
        >
          <div className="flex h-[38px] items-center gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/90 px-3.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-400/70" />
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400/70" />
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/70" />
            <span className="ml-2 font-mono text-[11px] text-[var(--text-muted)]">
              {WORKSPACE_ROUTE_META[closingGhost.route].address}
            </span>
          </div>
        </motion.div>
      )}

      {/* Active Window Container — Strictly GPU transform & opacity ONLY (zero layout jump) */}
      <motion.div
        key={`${activeRoute}-${navigationSeq}`}
        initial={
          tier === 'none'
            ? false
            : tier === 'instant'
              ? { opacity: 0 }
              : tier === 'compact'
                ? { opacity: 0, scale: 0.98 }
                : {
                    x: flipDelta.dx,
                    y: flipDelta.dy,
                    scaleX: flipDelta.sx,
                    scaleY: flipDelta.sy,
                    opacity: 0.45,
                  }
        }
        animate={{
          x: 0,
          y: 0,
          scale: 1,
          scaleX: 1,
          scaleY: 1,
          opacity: 1,
        }}
        transition={
          tier === 'none'
            ? { duration: 0 }
            : tier === 'instant'
              ? { duration: 0.15, ease: 'easeOut' }
              : tier === 'compact'
                ? { duration: 0.25, ease: [0.16, 1, 0.3, 1] }
                : {
                    type: 'spring',
                    stiffness: meta.isBigFeature ? 265 : 310,
                    damping: meta.isBigFeature ? 28 : 30,
                    mass: 0.86,
                  }
        }
        style={{
          transformOrigin: tier === 'full' ? '0 0' : '50% 0%',
        }}
        className="relative will-change-transform"
      >
        {/* Theme-Aware Window Surface Backdrop (visible during opening, fades out seamlessly with 0px shift) */}
        {showChrome && (
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0.92 }}
            animate={{ opacity: chromeCollapsing ? 0 : 0.82 }}
            transition={{ duration: chromeCollapsing ? 0.22 : 0.2, ease: 'easeOut' }}
            className="pointer-events-none absolute -inset-x-2 -top-2 bottom-0 -z-10 rounded-[18px] bg-[var(--bg-surface)] sm:-inset-x-3"
          />
        )}

        {/* Overlay Glass Window Shell (Border + Role Glow + Slim 38px Chrome) — Collapses smoothly with 0px layout shift */}
        {showChrome && (
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0.98 }}
            animate={{ opacity: chromeCollapsing ? 0 : 1 }}
            transition={{ duration: chromeCollapsing ? 0.22 : 0.16, ease: 'easeOut' }}
            style={{
              borderColor: allowGlowAndBlur ? roleTokens.border : 'var(--border-strong)',
              boxShadow: allowGlowAndBlur ? roleTokens.glow : 'var(--shadow-card)',
            }}
            className={`pointer-events-none absolute -inset-x-2 -top-2 bottom-0 z-30 overflow-hidden rounded-[18px] border sm:-inset-x-3 ${
              allowGlowAndBlur ? 'backdrop-blur-[2px]' : ''
            }`}
          >
            {/* Slim 38px Desktop / 32px Mobile Computer Title Bar */}
            <motion.div
              initial={{ y: 0, opacity: 1 }}
              animate={chromeCollapsing ? { y: -38, opacity: 0 } : { y: 0, opacity: 1 }}
              transition={{ duration: 0.22, ease: [0.4, 0, 0.2, 1] }}
              className={`flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)]/95 px-3 ${
                tier === 'compact' ? 'h-8' : 'h-[38px] px-3.5'
              }`}
            >
              {/* Left: Three decorative dots + Active Page Tab */}
              <div className="flex min-w-0 items-center gap-2.5">
                {tier === 'full' && (
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      title="Close (decorative)"
                      className="h-2.5 w-2.5 rounded-full bg-[#FF5F57] shadow-inner"
                    />
                    <span
                      title="Minimize (decorative)"
                      className="h-2.5 w-2.5 rounded-full bg-[#FEBC2E] shadow-inner"
                    />
                    <span
                      title="Maximize (decorative)"
                      className="h-2.5 w-2.5 rounded-full bg-[#28C840] shadow-inner"
                    />
                  </div>
                )}

                <div
                  style={{ backgroundColor: roleTokens.tabBg }}
                  className="inline-flex min-w-0 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-primary)]"
                >
                  <Icon className={`h-3.5 w-3.5 shrink-0 ${roleTokens.accentText}`} />
                  <span className="truncate">{meta.label}</span>
                </div>
              </div>

              {/* Right: Mono Address Bar synced to real current route */}
              <div className="hidden min-w-0 max-w-[240px] items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/85 px-2.5 py-0.5 sm:flex">
                <span className="truncate font-mono text-[10px] font-medium text-[var(--text-muted)]">
                  {meta.address}
                </span>
              </div>
            </motion.div>

            {/* Big Feature Boot Moment (Live Class, Simulation Lab, AI Assistant) — Brief non-blocking progress ribbon */}
            {showBootRibbon && tier === 'full' && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.14 }}
                className="mx-3 mt-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-3.5 py-2 shadow-lg"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="font-mono text-[11px] font-medium text-cyan-600 dark:text-cyan-300">
                    {meta.bootLine}
                  </span>
                  <span className="font-mono text-[10px] text-[var(--text-muted)]">ready</span>
                </div>
                <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: bootDurationMs / 1000, ease: [0.16, 1, 0.3, 1] }}
                    style={{
                      transformOrigin: '0 50%',
                      background: roleTokens.barGradient,
                    }}
                    className="h-full w-full rounded-full"
                  />
                </div>
              </motion.div>
            )}
          </motion.div>
        )}

        {/* Real Page Content — Always mounted immediately; gentle slide-up + staggered children on desktop */}
        <motion.div
          initial={
            tier === 'full'
              ? { opacity: 0, y: 20 }
              : tier === 'compact'
                ? { opacity: 0.2, y: 8 }
                : false
          }
          animate={{ opacity: 1, y: 0 }}
          transition={
            tier === 'full'
              ? {
                  duration: 0.36,
                  delay: meta.isBigFeature ? 0.14 : 0.08,
                  ease: [0.16, 1, 0.3, 1],
                }
              : tier === 'compact'
                ? { duration: 0.22, ease: 'easeOut' }
                : { duration: 0 }
          }
          className={phase !== 'idle' && tier === 'full' ? 'window-content-stagger' : undefined}
        >
          {children}
        </motion.div>
      </motion.div>
    </div>
  );
}
