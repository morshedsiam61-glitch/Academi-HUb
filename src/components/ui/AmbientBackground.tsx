import React from 'react';
import { usePreferences } from '../../context/PreferencesContext';

/**
 * Persistent atmospheric aurora mesh backdrop and subtle analog film-grain overlay.
 * Pure GPU-composited CSS transforms — zero WebGL overhead; automatically static
 * under reduced-motion or Low-Data Mode.
 */
export function AmbientBackground() {
  const { capabilities } = usePreferences();
  const staticBackdrop = capabilities.prefersReducedMotion || capabilities.isLowDataMode;

  return (
    <>
      <div
        aria-hidden="true"
        className="window-bg-reactive pointer-events-none fixed inset-0 -z-30 overflow-hidden bg-[var(--bg-canvas)] transition-colors duration-500"
      >
        <div
          className={`absolute -left-[12%] -top-[18%] h-[62vmax] w-[62vmax] rounded-full blur-[90px] ${
            staticBackdrop ? 'opacity-80' : 'aurora-orb-1'
          }`}
          style={
            staticBackdrop
              ? { background: 'radial-gradient(circle at center, var(--aurora-1) 0%, transparent 66%)' }
              : undefined
          }
        />
        <div
          className={`absolute -right-[14%] top-[6%] h-[54vmax] w-[54vmax] rounded-full blur-[96px] ${
            staticBackdrop ? 'opacity-80' : 'aurora-orb-2'
          }`}
          style={
            staticBackdrop
              ? { background: 'radial-gradient(circle at center, var(--aurora-2) 0%, transparent 68%)' }
              : undefined
          }
        />
        <div
          className={`absolute -bottom-[24%] left-[26%] h-[48vmax] w-[48vmax] rounded-full blur-[110px] ${
            staticBackdrop ? 'opacity-70' : 'aurora-orb-3'
          }`}
          style={
            staticBackdrop
              ? { background: 'radial-gradient(circle at center, var(--aurora-3) 0%, transparent 70%)' }
              : undefined
          }
        />

        {/* Soft volumetric light rays (violet, cyan, warm orange whisper) */}
        <div
          className={`absolute -top-[25%] left-[14%] h-[130vh] w-[26vw] min-w-[220px] blur-[48px] ${
            staticBackdrop ? 'opacity-50 -rotate-[16deg]' : 'light-ray-beam'
          }`}
          style={{
            background:
              'linear-gradient(180deg, var(--light-ray-violet) 0%, var(--light-ray-cyan) 48%, transparent 100%)',
          }}
        />
        <div
          className={`absolute -top-[20%] right-[12%] h-[115vh] w-[20vw] min-w-[180px] blur-[54px] ${
            staticBackdrop ? 'opacity-45 -rotate-[16deg]' : 'light-ray-beam'
          }`}
          style={{
            animationDelay: '-8s',
            background:
              'linear-gradient(180deg, var(--light-ray-orange) 0%, var(--light-ray-violet) 52%, transparent 100%)',
          }}
        />

        {/* Subtle nocturnal vignette in dark mode for spacious focal depth */}
        <div
          className="absolute inset-0 opacity-0 dark:opacity-100"
          style={{
            background:
              'radial-gradient(110% 85% at 50% 42%, transparent 48%, rgba(3, 6, 14, 0.56) 100%)',
          }}
        />
      </div>

      {/* 3-4% subtle film-grain overlay (skipped in Low-Data Mode to keep paint ultra-light) */}
      {!capabilities.isLowDataMode && <div aria-hidden="true" className="film-grain-overlay" />}
    </>
  );
}
