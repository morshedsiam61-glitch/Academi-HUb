import React, { createContext, useContext, useEffect, useState } from 'react';
import type Lenis from 'lenis';
import { usePreferences } from '../../context/PreferencesContext';

const LenisContext = createContext<Lenis | null>(null);

/**
 * Provides inertial Lenis smooth scrolling on desktop & long pages.
 * Lazy-loaded via dynamic import so mobile, Low-Data Mode, reduced-motion,
 * and initial page paint never pay the Lenis bundle cost up front.
 */
export function SmoothScrollProvider({ children }: { children: React.ReactNode }) {
  const { capabilities } = usePreferences();
  const [lenisInstance, setLenisInstance] = useState<Lenis | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const isCoarsePointer = window.matchMedia('(pointer: coarse)').matches;
    if (
      capabilities.prefersReducedMotion ||
      capabilities.isLowDataMode ||
      capabilities.isMobileViewport ||
      isCoarsePointer
    ) {
      setLenisInstance(null);
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let instance: Lenis | null = null;

    void import('lenis').then(({ default: LenisCtor }) => {
      if (cancelled) return;

      const lenis = new LenisCtor({
        duration: 1.05,
        easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        smoothWheel: true,
        wheelMultiplier: 0.95,
        prevent: (node) => {
          // Respect elements that manage their own internal scrollbars (modals, code panes, chat lists)
          let current: HTMLElement | null = node;
          while (current && current !== document.body) {
            if (current.hasAttribute('data-lenis-prevent')) return true;
            const style = window.getComputedStyle(current);
            const overflowY = style.overflowY;
            if (
              (overflowY === 'auto' || overflowY === 'scroll') &&
              current.scrollHeight > current.clientHeight + 2
            ) {
              return true;
            }
            current = current.parentElement;
          }
          return false;
        },
      });

      instance = lenis;
      setLenisInstance(lenis);

      const raf = (time: number) => {
        if (cancelled) return;
        lenis.raf(time);
        rafId = requestAnimationFrame(raf);
      };
      rafId = requestAnimationFrame(raf);
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (instance) {
        instance.destroy();
        instance = null;
      }
      setLenisInstance(null);
    };
  }, [
    capabilities.prefersReducedMotion,
    capabilities.isLowDataMode,
    capabilities.isMobileViewport,
  ]);

  return <LenisContext.Provider value={lenisInstance}>{children}</LenisContext.Provider>;
}

export function useLenis(): Lenis | null {
  return useContext(LenisContext);
}
