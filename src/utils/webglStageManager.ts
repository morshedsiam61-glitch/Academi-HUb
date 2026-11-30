import { useEffect, useState, type RefObject } from 'react';

/**
 * Lightweight zero-dependency WebGL stage coordinator.
 * Ensures only one heavy 3D <Canvas> runs at a time: whenever a foreground 3D scene
 * (Hero, Virtual Classroom, Heatmap, Simulation Lab, Boot Intro, etc.) mounts,
 * the ambient FloatingWorld3D automatically yields to its lightweight 2D CSS layer.
 */
let activeHeavyStages = 0;
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((fn) => fn());
}

export function registerHeavyWebGLStage(): () => void {
  activeHeavyStages += 1;
  notifyListeners();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeHeavyStages = Math.max(0, activeHeavyStages - 1);
    notifyListeners();
  };
}

export function useHasActiveHeavyWebGL(): boolean {
  const [hasActive, setHasActive] = useState(() => activeHeavyStages > 0);

  useEffect(() => {
    const sync = () => setHasActive(activeHeavyStages > 0);
    listeners.add(sync);
    sync();
    return () => {
      listeners.delete(sync);
    };
  }, []);

  return hasActive;
}

export function useRegisterHeavyWebGLStage(active = true): void {
  useEffect(() => {
    if (!active) return;
    return registerHeavyWebGLStage();
  }, [active]);
}

/**
 * Tracks whether a WebGL canvas container is currently visible on screen AND the
 * browser tab is active. 3D scenes use this to pause their frameloop when offscreen
 * or backgrounded, saving battery and GPU cycles.
 */
export function useCanvasActivity(
  containerRef: RefObject<HTMLElement | null>,
  rootMargin = '120px',
): { isActive: boolean; inView: boolean; tabVisible: boolean } {
  const [inView, setInView] = useState(true);
  const [tabVisible, setTabVisible] = useState(
    () => (typeof document === 'undefined' ? true : !document.hidden),
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibility = () => setTabVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setInView(entry.isIntersecting);
        }
      },
      { rootMargin, threshold: 0.01 },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [containerRef, rootMargin]);

  return { isActive: inView && tabVisible, inView, tabVisible };
}
