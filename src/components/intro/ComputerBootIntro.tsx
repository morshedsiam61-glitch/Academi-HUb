import React, { Component, Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { usePreferences } from '../../context/PreferencesContext';
import { playSoftBootTone } from '../../utils/uiSounds';
import { BandiMascot } from '../mascot/BandiMascot';
import { ComputerBootIntro2D } from './ComputerBootIntro2D';

const ComputerBootIntro3D = lazy(() => import('./ComputerBootIntro3D'));

const BOOT_INTRO_SESSION_KEY = 'mah_boot_intro_seen_v1';

/** Crash-proof boundary — if WebGL/3D fails, gracefully switches to the 2D laptop intro instead of cutting off */
class FallbackIntroBoundary extends Component<
  { onFallback2D: () => void; children: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFallback2D();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function safeHasSeenIntro(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.sessionStorage.getItem(BOOT_INTRO_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

function safeMarkIntroSeen(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(BOOT_INTRO_SESSION_KEY, '1');
  } catch {
    // Ignore storage failures in restricted contexts
  }
}

/**
 * Step 3 Cinematic Boot Intro: "The Computer Opens"
 * - Plays once per session (and anytime the user clicks "Replay intro").
 * - Real app mounts and loads underneath so the final cross-fade is instant.
 * - Uses 3D low-poly laptop on desktop when 3D is On & WebGL is hardware-accelerated,
 *   crisp double-sided 2D CSS/SVG laptop fallback otherwise (and automatically falls
 *   back to 2D if WebGL fails to initialize within 2.2s), and simple 400ms logo fade
 *   under Reduced Motion.
 * - Pointer-events active ONLY on the bottom-right Skip button; Esc / Enter / Space also skips.
 */
export function ComputerBootIntro() {
  const {
    canRender3D,
    isHighEndDesktop,
    capabilities,
    playIntroPreference,
    uiSoundsEnabled,
    showBandi,
    theme,
    introReplayNonce,
  } = usePreferences();

  const [active, setActive] = useState<boolean>(() => {
    if (!playIntroPreference) return false;
    return !safeHasSeenIntro();
  });
  const [force2D, setForce2D] = useState(false);
  const [scene3DReady, setScene3DReady] = useState(false);
  const [progress, setProgress] = useState(0);
  const [phaseOverlay, setPhaseOverlay] = useState({
    fadeIn: 1,
    flash: 0,
    fadeOut: 0,
    bandiPeek: false,
  });
  const [reducedFading, setReducedFading] = useState(false);

  const progressRef = useRef(0);
  const elapsedRef = useRef(0);
  const lastReplayRef = useRef(introReplayNonce);
  const finishedRef = useRef(false);

  const use3D =
    !force2D &&
    canRender3D &&
    isHighEndDesktop &&
    !capabilities.isMobileViewport &&
    !capabilities.isLowDataMode &&
    !capabilities.prefersReducedMotion;

  const finishIntro = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    safeMarkIntroSeen();
    setActive(false);
  }, []);

  const fallbackTo2D = useCallback(() => {
    if (finishedRef.current) return;
    setForce2D(true);
    setScene3DReady(false);
    elapsedRef.current = 0;
    progressRef.current = 0;
    setProgress(0);
  }, []);

  const handle3DReady = useCallback(() => {
    setScene3DReady(true);
  }, []);

  // Support on-demand replay from Settings, Landing Page, or Profile Menu
  useEffect(() => {
    if (introReplayNonce === lastReplayRef.current) return;
    lastReplayRef.current = introReplayNonce;
    finishedRef.current = false;
    progressRef.current = 0;
    elapsedRef.current = 0;
    setForce2D(false);
    setScene3DReady(false);
    setProgress(0);
    setReducedFading(false);
    setPhaseOverlay({ fadeIn: 1, flash: 0, fadeOut: 0, bandiPeek: false });
    setActive(true);
  }, [introReplayNonce]);

  // Keyboard shortcuts: Esc skips immediately; Enter/Space skips after brief mount guard
  useEffect(() => {
    if (!active) return;
    const mountedAt = performance.now();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finishIntro();
        return;
      }
      if ((e.key === 'Enter' || e.key === ' ') && performance.now() - mountedAt > 250) {
        e.preventDefault();
        finishIntro();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active, finishIntro]);

  // If 3D lazy chunk or WebGL stalls on mount for >2.2s, automatically switch to 2D laptop intro
  useEffect(() => {
    if (!active || !use3D || scene3DReady) return;
    const tFallback = window.setTimeout(() => {
      fallbackTo2D();
    }, 2200);
    return () => window.clearTimeout(tFallback);
  }, [active, use3D, scene3DReady, fallbackTo2D]);

  // Real asset readiness + synchronized progress counter (00% -> 100%)
  useEffect(() => {
    if (!active) return;
    let rafId = 0;
    let domReady = document.readyState === 'complete';
    let fontsReady = false;
    const startedAt = performance.now();

    const onLoad = () => {
      domReady = true;
    };
    if (!domReady) {
      window.addEventListener('load', onLoad, { once: true });
    }
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready
        .then(() => {
          fontsReady = true;
        })
        .catch(() => {
          fontsReady = true;
        });
    } else {
      fontsReady = true;
    }

    const tick = (now: number) => {
      if (finishedRef.current) return;
      const elapsedMs = now - startedAt;

      if (capabilities.prefersReducedMotion) {
        const frac = Math.min(1, elapsedMs / 500);
        const pct = Math.min(100, Math.round(frac * 100));
        progressRef.current = pct;
        setProgress((prev) => (pct > prev ? pct : prev));
      } else if (use3D) {
        // Sync directly with 3D scene clock so progress counts smoothly while screen is open (1.2s -> 3.4s)
        const s = elapsedRef.current;
        const loadWindow = Math.max(0, Math.min(1, (s - 1.15) / 2.25));
        const eased = 1 - Math.pow(1 - loadWindow, 2.2);
        const readinessCap = domReady && fontsReady ? 100 : 94;
        const pct = Math.min(readinessCap, Math.round(eased * 100));
        progressRef.current = pct;
        setProgress((prev) => (pct > prev ? pct : prev));

        const fadeIn = Math.max(0, 1 - s / 0.45);
        const bandiPeek = showBandi && s > 0.45 && s < 2.15;
        const flash =
          s > 4.0 && s < 4.7 ? Math.sin(((s - 4.0) / 0.7) * Math.PI) * 0.62 : 0;
        const fadeOut = s > 4.48 ? Math.min(1, (s - 4.48) / 0.52) : 0;
        setPhaseOverlay({ fadeIn, flash, fadeOut, bandiPeek });
      } else {
        // 2D mode: count up smoothly while the lid opens and screen is visible (0.9s -> 2.95s)
        const loadWindow = Math.max(0, Math.min(1, (elapsedMs - 900) / 2050));
        const eased = 1 - Math.pow(1 - loadWindow, 2.1);
        const readinessCap = domReady && fontsReady ? 100 : 94;
        const pct = Math.min(readinessCap, Math.round(eased * 100));
        progressRef.current = pct;
        setProgress((prev) => (pct > prev ? pct : prev));
      }

      if (elapsedMs < 9000) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);

    // Generous safety watchdog (never cuts off normal 4.1s 2D or 5.0s 3D playback)
    const hardTimeout = window.setTimeout(
      finishIntro,
      capabilities.prefersReducedMotion ? 1300 : use3D ? 8200 : 5200,
    );

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('load', onLoad);
      window.clearTimeout(hardTimeout);
    };
  }, [active, use3D, showBandi, capabilities.prefersReducedMotion, finishIntro]);

  // Reduced Motion 400ms simple fade lifecycle
  useEffect(() => {
    if (!active || !capabilities.prefersReducedMotion) return;
    const tFade = window.setTimeout(() => setReducedFading(true), 560);
    const tDone = window.setTimeout(finishIntro, 980);
    return () => {
      window.clearTimeout(tFade);
      window.clearTimeout(tDone);
    };
  }, [active, capabilities.prefersReducedMotion, finishIntro]);

  const handleScreenPowerOn = useCallback(() => {
    if (uiSoundsEnabled) {
      playSoftBootTone();
    }
  }, [uiSoundsEnabled]);

  if (!active) return null;

  const isDark = theme === 'dark';

  // === REDUCED MOTION MODE (simple logo + loading 00% + 400ms fade) ===
  if (capabilities.prefersReducedMotion) {
    const pctStr = String(Math.round(progress)).padStart(2, '0');
    return (
      <div
        role="status"
        aria-live="polite"
        aria-label="Opening Academic Hub"
        style={{
          opacity: reducedFading ? 0 : 1,
          transition: 'opacity 400ms ease',
        }}
        className={`pointer-events-none fixed inset-0 z-[10000] flex flex-col items-center justify-center px-6 ${
          isDark
            ? 'bg-[#070B14] text-[#F4F7FC]'
            : 'bg-gradient-to-br from-[#F4F6FB] via-[#FFFFFF] to-[#EEF2FA] text-[#0F172A]'
        }`}
      >
        <div className="flex flex-col items-center gap-4 text-center">
          <svg viewBox="0 0 64 64" className="h-14 w-14" fill="none" aria-hidden="true">
            <polygon
              points="32,6 54,19 54,45 32,58 10,45 10,19"
              fill={isDark ? 'rgba(139,92,246,0.18)' : 'rgba(79,70,229,0.10)'}
              stroke={isDark ? '#8B5CF6' : '#4F46E5'}
              strokeWidth="2.5"
            />
            <circle cx="32" cy="32" r="6" fill={isDark ? '#FF6A2B' : '#0284C7'} />
          </svg>
          <p className={`font-display text-2xl font-bold tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
            Academic Hub
          </p>
          <p className={`font-mono text-sm tabular-nums ${isDark ? 'text-cyan-300' : 'text-indigo-600'}`}>
            loading {pctStr}%
          </p>
        </div>

        <button
          type="button"
          onClick={finishIntro}
          className={`pointer-events-auto fixed bottom-6 right-5 inline-flex min-h-[44px] min-w-[88px] items-center justify-center rounded-full border px-5 text-xs font-semibold tracking-wider uppercase backdrop-blur-md ${
            isDark
              ? 'border-white/20 bg-[#0C1324]/90 text-white hover:border-cyan-400/60'
              : 'border-slate-200/90 bg-white/85 text-slate-900 shadow-lg hover:border-indigo-400/60'
          }`}
        >
          Skip
        </button>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Opening Academic Hub classroom"
      style={{
        opacity: use3D ? 1 - phaseOverlay.fadeOut : 1,
      }}
      className="pointer-events-none fixed inset-0 z-[10000] overflow-hidden"
    >
      {use3D ? (
        <FallbackIntroBoundary onFallback2D={fallbackTo2D}>
          <div
            className="relative h-full w-full"
            style={{
              filter:
                phaseOverlay.flash > 0.15
                  ? `blur(${(phaseOverlay.flash * 3).toFixed(1)}px)`
                  : undefined,
            }}
          >
            <Suspense
              fallback={
                <div className={`h-full w-full ${isDark ? 'bg-[#070B14]' : 'bg-[#EEF2FA]'}`} />
              }
            >
              <ComputerBootIntro3D
                theme={theme}
                progressRef={progressRef}
                elapsedRef={elapsedRef}
                onSceneReady={handle3DReady}
                onScreenPowerOn={handleScreenPowerOn}
                onComplete={finishIntro}
                onContextLost={fallbackTo2D}
              />
            </Suspense>

            {/* Bonus: Bandi peeks playfully behind the laptop during opening */}
            {showBandi && (
              <motion.div
                aria-hidden="true"
                initial={{ opacity: 0, y: 26, scale: 0.88 }}
                animate={
                  phaseOverlay.bandiPeek
                    ? { opacity: 0.96, y: 0, scale: 1 }
                    : { opacity: 0, y: 20, scale: 0.9 }
                }
                transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
                className="pointer-events-none absolute left-1/2 top-[22%] ml-24 hidden -translate-x-1/2 md:block"
              >
                <BandiMascot pose="wave" size="sm" />
              </motion.div>
            )}

            {/* 0.0-0.45s quick smooth fade-in */}
            {phaseOverlay.fadeIn > 0.01 && (
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 ${isDark ? 'bg-[#070B14]' : 'bg-[#F4F6FB]'}`}
                style={{ opacity: phaseOverlay.fadeIn }}
              />
            )}

            {/* Quick viewport dive light flash */}
            {phaseOverlay.flash > 0.01 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  opacity: phaseOverlay.flash,
                  background: isDark
                    ? 'radial-gradient(circle at 50% 50%, rgba(255,255,255,0.82), rgba(34,211,238,0.42) 45%, rgba(139,92,246,0.25) 100%)'
                    : 'radial-gradient(circle at 50% 50%, rgba(255,255,255,0.96), rgba(224,242,254,0.68) 48%, rgba(238,242,255,0.52) 100%)',
                }}
              />
            )}
          </div>
        </FallbackIntroBoundary>
      ) : (
        <ComputerBootIntro2D
          theme={theme}
          progress={progress}
          showBandiPeek={showBandi}
          onScreenPowerOn={handleScreenPowerOn}
          onComplete={finishIntro}
        />
      )}

      {/* Bottom-right Skip button (ONLY interactive pointer-events target on the intro layer, >= 44px touch target) */}
      <button
        type="button"
        onClick={finishIntro}
        className={`pointer-events-auto btn-tactile fixed bottom-6 right-5 z-20 inline-flex min-h-[44px] min-w-[92px] items-center justify-center gap-2 rounded-full border px-5 text-xs font-semibold tracking-wider uppercase shadow-xl backdrop-blur-xl transition-colors sm:bottom-8 sm:right-8 ${
          isDark
            ? 'border-white/20 bg-[#0C1324]/85 text-[#F4F7FC] hover:border-cyan-400/60 hover:bg-[#14203C]'
            : 'border-white/90 bg-white/80 text-slate-900 shadow-[0_10px_28px_-10px_rgba(15,23,42,0.18)] hover:border-indigo-400/60 hover:bg-white'
        }`}
      >
        <span>Skip</span>
        <span className={`hidden font-mono text-[10px] sm:inline ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
          ESC
        </span>
      </button>
    </div>
  );
}
