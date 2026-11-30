import React, { useRef, useState } from 'react';
import { motion } from 'motion/react';
import { usePreferences } from '../../context/PreferencesContext';
import { CornerTicks } from '../dashboard/DashboardWidgets';
import {
  PageHeaderIllustration,
  type PageIllustrationKind,
} from '../art/PageHeaderIllustrations';

export interface PageHeaderProps {
  variant: PageIllustrationKind;
  /** Mono label with comment prefix, e.g. "// live class" */
  monoLabel: string;
  /** Main title before accent word (or full title if accentWord omitted) */
  title: string;
  /** Optional italic editorial serif accent word */
  accentWord?: string;
  /** Concise one-line description */
  description: string;
  /** Mono figure caption under right-side illustration, e.g. "fig. 02 · live class" */
  figCaption: string;
  /** Optional action buttons rendered as glowing pills below the description */
  actions?: React.ReactNode;
  /** Optional small extra beside the illustration (e.g. Bandi thinking pose on AI Assistant) */
  illustrationAside?: React.ReactNode;
  /** Optional extra metadata row right next to monoLabel */
  meta?: React.ReactNode;
  /** Optional footer strip inside the header card (e.g. editor tabs) */
  footer?: React.ReactNode;
}

const ACCENT_THEMES: Record<
  PageIllustrationKind,
  {
    border: string;
    labelText: string;
    accentGradient: string;
    darkBg: string;
    lightBg: string;
    glow: string;
    tick: string;
  }
> = {
  live_class: {
    border: 'rgba(251, 113, 133, 0.34)',
    labelText: 'text-orange-600 dark:text-orange-400',
    accentGradient: 'from-rose-400 via-orange-400 to-amber-300',
    darkBg:
      'linear-gradient(112deg, rgba(244,63,94,0.16) 0%, rgba(255,106,43,0.12) 48%, rgba(12,19,36,0.72) 100%)',
    lightBg:
      'linear-gradient(112deg, rgba(254,226,226,0.75) 0%, rgba(255,237,213,0.72) 50%, rgba(255,255,255,0.9) 100%)',
    glow: 'radial-gradient(circle at 50% 50%, rgba(255,106,43,0.34), rgba(244,63,94,0.14) 55%, transparent 72%)',
    tick: 'rgba(255, 106, 43, 0.5)',
  },
  coursework: {
    border: 'rgba(245, 158, 11, 0.36)',
    labelText: 'text-amber-700 dark:text-amber-400',
    accentGradient: 'from-amber-400 via-orange-400 to-yellow-300',
    darkBg:
      'linear-gradient(112deg, rgba(245,158,11,0.16) 0%, rgba(251,191,36,0.09) 48%, rgba(12,19,36,0.72) 100%)',
    lightBg:
      'linear-gradient(112deg, rgba(254,243,199,0.78) 0%, rgba(255,247,237,0.72) 50%, rgba(255,255,255,0.92) 100%)',
    glow: 'radial-gradient(circle at 50% 50%, rgba(245,158,11,0.32), rgba(251,191,36,0.12) 55%, transparent 72%)',
    tick: 'rgba(245, 158, 11, 0.5)',
  },
  notices: {
    border: 'rgba(255, 106, 43, 0.36)',
    labelText: 'text-orange-700 dark:text-orange-400',
    accentGradient: 'from-orange-400 via-amber-300 to-rose-400',
    darkBg:
      'linear-gradient(112deg, rgba(255,106,43,0.17) 0%, rgba(245,158,11,0.1) 48%, rgba(12,19,36,0.72) 100%)',
    lightBg:
      'linear-gradient(112deg, rgba(255,237,213,0.82) 0%, rgba(254,243,199,0.68) 52%, rgba(255,255,255,0.92) 100%)',
    glow: 'radial-gradient(circle at 50% 50%, rgba(255,106,43,0.34), rgba(245,158,11,0.12) 55%, transparent 72%)',
    tick: 'rgba(255, 106, 43, 0.5)',
  },
  files: {
    border: 'rgba(34, 211, 238, 0.36)',
    labelText: 'text-cyan-700 dark:text-cyan-400',
    accentGradient: 'from-cyan-400 via-sky-300 to-violet-300',
    darkBg:
      'linear-gradient(112deg, rgba(34,211,238,0.16) 0%, rgba(56,189,248,0.09) 48%, rgba(12,19,36,0.72) 100%)',
    lightBg:
      'linear-gradient(112deg, rgba(207,250,254,0.78) 0%, rgba(224,242,254,0.7) 50%, rgba(255,255,255,0.92) 100%)',
    glow: 'radial-gradient(circle at 50% 50%, rgba(34,211,238,0.34), rgba(56,189,248,0.14) 55%, transparent 72%)',
    tick: 'rgba(34, 211, 238, 0.5)',
  },
  ai_tutor: {
    border: 'rgba(139, 92, 246, 0.38)',
    labelText: 'text-violet-700 dark:text-violet-400',
    accentGradient: 'from-violet-400 via-fuchsia-300 to-cyan-300',
    darkBg:
      'linear-gradient(112deg, rgba(139,92,246,0.18) 0%, rgba(34,211,238,0.08) 52%, rgba(12,19,36,0.72) 100%)',
    lightBg:
      'linear-gradient(112deg, rgba(237,233,254,0.82) 0%, rgba(238,242,255,0.7) 52%, rgba(255,255,255,0.92) 100%)',
    glow: 'radial-gradient(circle at 50% 50%, rgba(139,92,246,0.36), rgba(34,211,238,0.14) 55%, transparent 72%)',
    tick: 'rgba(139, 92, 246, 0.5)',
  },
  routine: {
    border: 'rgba(52, 211, 153, 0.36)',
    labelText: 'text-emerald-700 dark:text-emerald-400',
    accentGradient: 'from-emerald-400 via-teal-300 to-cyan-300',
    darkBg:
      'linear-gradient(112deg, rgba(16,185,129,0.16) 0%, rgba(34,211,238,0.08) 50%, rgba(12,19,36,0.72) 100%)',
    lightBg:
      'linear-gradient(112deg, rgba(209,250,229,0.78) 0%, rgba(204,251,241,0.68) 52%, rgba(255,255,255,0.92) 100%)',
    glow: 'radial-gradient(circle at 50% 50%, rgba(52,211,153,0.32), rgba(34,211,238,0.12) 55%, transparent 72%)',
    tick: 'rgba(52, 211, 153, 0.5)',
  },
  simulation_lab: {
    border: 'rgba(99, 102, 241, 0.38)',
    labelText: 'text-cyan-700 dark:text-cyan-300',
    accentGradient: 'from-cyan-300 via-indigo-400 to-violet-400',
    darkBg:
      'linear-gradient(112deg, rgba(34,211,238,0.16) 0%, rgba(139,92,246,0.18) 52%, rgba(12,19,36,0.76) 100%)',
    lightBg:
      'linear-gradient(112deg, rgba(207,250,254,0.76) 0%, rgba(237,233,254,0.76) 52%, rgba(255,255,255,0.92) 100%)',
    glow: 'radial-gradient(circle at 50% 50%, rgba(34,211,238,0.3), rgba(139,92,246,0.22) 55%, transparent 72%)',
    tick: 'rgba(139, 92, 246, 0.5)',
  },
  settings: {
    border: 'rgba(148, 163, 184, 0.36)',
    labelText: 'text-slate-600 dark:text-slate-300',
    accentGradient: 'from-slate-500 via-slate-400 to-cyan-400 dark:from-slate-200 dark:via-slate-300 dark:to-cyan-300',
    darkBg:
      'linear-gradient(112deg, rgba(100,116,139,0.2) 0%, rgba(51,65,85,0.16) 52%, rgba(12,19,36,0.74) 100%)',
    lightBg:
      'linear-gradient(112deg, rgba(226,232,240,0.76) 0%, rgba(241,245,249,0.76) 52%, rgba(255,255,255,0.92) 100%)',
    glow: 'radial-gradient(circle at 50% 50%, rgba(148,163,184,0.28), rgba(34,211,238,0.1) 55%, transparent 72%)',
    tick: 'rgba(148, 163, 184, 0.55)',
  },
};

export function PageHeader({
  variant,
  monoLabel,
  title,
  accentWord,
  description,
  figCaption,
  actions,
  illustrationAside,
  meta,
  footer,
}: PageHeaderProps) {
  const { theme, canRender3D, isHighEndDesktop, capabilities } = usePreferences();
  const reduced = capabilities.prefersReducedMotion;
  const allowParallax =
    canRender3D &&
    isHighEndDesktop &&
    !reduced &&
    !capabilities.isMobileViewport &&
    !capabilities.isLowDataMode;

  const palette = ACCENT_THEMES[variant];
  const headerRef = useRef<HTMLElement>(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, hovered: false });

  const handleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (!allowParallax || !headerRef.current) return;
    const rect = headerRef.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: py * -8, ry: px * 10, hovered: true });
  };

  const handleMouseLeave = () => {
    if (!allowParallax) return;
    setTilt({ rx: 0, ry: 0, hovered: false });
  };

  return (
    <motion.header
      ref={headerRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      initial={reduced ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
      style={{ borderColor: palette.border }}
      className="glass-panel relative min-h-[120px] overflow-hidden rounded-[26px] border p-4 sm:p-6 lg:min-h-[188px]"
    >
      <CornerTicks color={palette.tick} />

      {/* Tinted soft accent gradient */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-20"
        style={{ background: theme === 'dark' ? palette.darkBg : palette.lightBg }}
      />

      {/* Faint architectural grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 opacity-[0.14] dark:opacity-[0.18]"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(148,163,184,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.22) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
          maskImage: 'radial-gradient(ellipse at 70% 45%, black 20%, transparent 78%)',
        }}
      />

      {/* Floating ambient decorative ring (Step 1 echo) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-10 -top-14 -z-10 h-56 w-56 rounded-full blur-3xl"
        style={{ background: palette.glow }}
      />

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        {/* Left: Mono Comment Label, Editorial Title, 1-line Description, Glowing Pill Actions */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className={`font-mono font-bold tracking-tight ${palette.labelText}`}>
              {monoLabel}
            </span>
            {meta}
          </div>

          <h1 className="font-display mt-1.5 text-balance text-2xl font-extrabold tracking-tight text-[var(--text-primary)] sm:text-3xl lg:text-[34px] lg:leading-[1.12]">
            <span>{title}</span>
            {accentWord && (
              <>
                {' '}
                <span
                  className={`font-editorial bg-gradient-to-r bg-clip-text font-normal italic text-transparent ${palette.accentGradient}`}
                >
                  {accentWord}
                </span>
              </>
            )}
          </h1>

          <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm">
            {description}
          </p>

          {actions && <div className="mt-4 flex flex-wrap items-center gap-2">{actions}</div>}
        </div>

        {/* Right: Soft-Isometric Illustration (hidden on very small phones so content stays above the fold) */}
        <div className="hidden shrink-0 flex-col items-center sm:flex">
          <div className="relative flex items-center gap-2">
            {illustrationAside}
            <motion.div
              animate={
                reduced
                  ? undefined
                  : {
                      y: [0, -5, 0],
                    }
              }
              transition={
                reduced
                  ? undefined
                  : {
                      duration: 4.8,
                      repeat: Infinity,
                      ease: 'easeInOut',
                    }
              }
              whileHover={reduced ? undefined : { scale: 1.05, rotate: -1.5 }}
              style={
                allowParallax
                  ? {
                      transform: `perspective(700px) rotateX(${tilt.rx.toFixed(1)}deg) rotateY(${tilt.ry.toFixed(1)}deg)`,
                      transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
                    }
                  : undefined
              }
              className="relative"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-3 -z-10 rounded-full blur-2xl"
                style={{ background: palette.glow }}
              />
              <PageHeaderIllustration variant={variant} reducedMotion={reduced} />
            </motion.div>
          </div>
          <p className="mt-1 font-mono text-[10px] tracking-wide text-[var(--text-muted)]">
            {figCaption}
          </p>
        </div>
      </div>

      {footer && (
        <div className="mt-4 border-t border-[var(--border-subtle)] pt-3.5">{footer}</div>
      )}
    </motion.header>
  );
}
