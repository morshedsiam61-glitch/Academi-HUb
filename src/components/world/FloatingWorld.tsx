import React, { Suspense, lazy, useState } from 'react';
import { usePreferences } from '../../context/PreferencesContext';
import { useHasActiveHeavyWebGL } from '../../utils/webglStageManager';
import { WebGLErrorBoundary } from '../three/WebGLErrorBoundary';
import { FloatingWorld2D } from './FloatingWorld2D';
import type { FloatingWorldVariant } from './FloatingWorld3D';

const FloatingWorld3D = lazy(() => import('./FloatingWorld3D'));

/**
 * Hybrid Floating World ambient background layer.
 * - Desktop (3D On, hardware WebGL, motion enabled, no foreground heavy WebGL canvas active):
 *   lazy-loaded Three.js instanced world
 * - Mobile / 3D Off / Low-Data Mode / Software WebGL / Reduced Motion / foreground 3D active:
 *   crisp SVG/CSS depth layer (ensures at most one heavy WebGL canvas runs at a time)
 * Strictly pointer-events-none and kept behind content so text remains effortlessly readable.
 */
export function FloatingWorld({ variant = 'workspace' }: { variant?: FloatingWorldVariant }) {
  const { theme, canRender3D, isHighEndDesktop, capabilities } = usePreferences();
  const hasActiveHeavyWebGL = useHasActiveHeavyWebGL();
  const [contextLost, setContextLost] = useState(false);

  const use3D =
    variant === 'workspace' &&
    canRender3D &&
    isHighEndDesktop &&
    !hasActiveHeavyWebGL &&
    !contextLost &&
    !capabilities.isMobileViewport &&
    !capabilities.isLowDataMode &&
    !capabilities.prefersReducedMotion;

  const fallback2D = (
    <FloatingWorld2D
      variant={variant}
      isMobile={capabilities.isMobileViewport}
      isLowData={capabilities.isLowDataMode}
      prefersReducedMotion={capabilities.prefersReducedMotion}
    />
  );

  if (!use3D) {
    return fallback2D;
  }

  return (
    <div
      aria-hidden="true"
      className="window-bg-reactive pointer-events-none fixed inset-0 -z-[5] overflow-hidden select-none"
    >
      <WebGLErrorBoundary fallback={fallback2D}>
        <Suspense fallback={fallback2D}>
          <FloatingWorld3D
            theme={theme}
            variant={variant}
            onContextLost={() => setContextLost(true)}
          />
        </Suspense>
      </WebGLErrorBoundary>
    </div>
  );
}
