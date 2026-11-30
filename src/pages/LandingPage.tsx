import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Box,
  CalendarClock,
  Cpu,
  FlaskConical,
  Layers,
  Lock,
  MailCheck,
  Moon,
  Play,
  Radio,
  ShieldCheck,
  Sparkles,
  Sun,
  UserCheck,
  Users,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { useToast } from '../context/ToastContext';
import { PREVIEW_ACCOUNTS } from '../services/previewStore';
import { LandingClassroom2DFallback } from '../components/three/LandingClassroom2DFallback';
import { WebGLErrorBoundary } from '../components/three/WebGLErrorBoundary';
import { BandiMascot } from '../components/mascot/BandiMascot';
import { PWAInstallButton } from '../components/ui/PWAControls';

const LandingClassroom3D = lazy(() => import('../components/three/LandingClassroom3D'));

export function LandingPage() {
  const { signInWithEmail, signUpWithEmail, signInAsPreviewAccount, isPreviewMode } = useAuth();
  const {
    theme,
    toggleTheme,
    canRender3D,
    enable3DPreference,
    toggle3D,
    isLowDataOverride,
    setLowDataOverride,
    triggerIntroReplay,
    capabilities,
  } = usePreferences();
  const { showToast } = useToast();

  const [authTab, setAuthTab] = useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [bandiDancing, setBandiDancing] = useState(false);

  const [scrollProgress, setScrollProgress] = useState(0);
  const introActive = false;

  const pageRef = useRef<HTMLDivElement>(null);
  const emailInputRef = useRef<HTMLInputElement>(null);

  // Dynamically load GSAP ScrollTrigger only when motion is enabled
  useEffect(() => {
    if (!pageRef.current || capabilities.prefersReducedMotion) return;
    let cancelled = false;
    let ctx: { revert: () => void } | null = null;

    void Promise.all([import('gsap'), import('gsap/ScrollTrigger')]).then(
      ([{ default: gsap }, { ScrollTrigger }]) => {
        if (cancelled || !pageRef.current) return;
        gsap.registerPlugin(ScrollTrigger);

        ctx = gsap.context(() => {
          ScrollTrigger.create({
            trigger: pageRef.current,
            start: 'top top',
            end: 'bottom bottom',
            scrub: 0.4,
            onUpdate: (self) => {
              setScrollProgress(self.progress);
            },
          });

          gsap.utils.toArray<HTMLElement>('.reveal-section').forEach((section) => {
            gsap.fromTo(
              section,
              { opacity: 0, y: 28 },
              {
                opacity: 1,
                y: 0,
                duration: 0.65,
                ease: 'power3.out',
                scrollTrigger: {
                  trigger: section,
                  start: 'top 84%',
                  once: true,
                },
              },
            );
          });
        }, pageRef);
      },
    );

    return () => {
      cancelled = true;
      ctx?.revert();
    };
  }, [capabilities.prefersReducedMotion]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmitting(true);
    try {
      if (authTab === 'signin') {
        await signInWithEmail(email, password);
        showToast({ variant: 'success', title: 'Signed in to Academic Hub' });
      } else {
        await signUpWithEmail(email, password, fullName);
        showToast({
          variant: 'success',
          title: 'Account created',
          description: isPreviewMode
            ? 'You are signed into local preview mode.'
            : 'Check your email if confirmation is enabled in Supabase.',
        });
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePreviewLaunch = async (previewEmail: string, roleLabel: string) => {
    setSubmitting(true);
    setAuthError(null);
    try {
      await signInAsPreviewAccount(previewEmail);
      showToast({
        variant: 'info',
        title: `Entered as ${roleLabel}`,
        description: 'Interactive local preview active. Switch roles anytime from the top menu.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const focusLogin = () => {
    window.scrollTo({ top: 0, behavior: capabilities.prefersReducedMotion ? 'auto' : 'smooth' });
    window.setTimeout(() => emailInputRef.current?.focus(), 350);
  };

  const show3D = canRender3D && !contextLost;

  const headlineWords = ['Every', 'section,', 'one', 'isolated', 'classroom.'];

  return (
    <div ref={pageRef} className="relative min-h-screen text-[var(--text-primary)]">
      {/* Persistent 3D / 2D Classroom Viewport Backdrop */}
      <div className="pointer-events-none fixed inset-0 -z-20">
        {show3D ? (
          <WebGLErrorBoundary fallback={<LandingClassroom2DFallback theme={theme} />}>
            <Suspense fallback={<LandingClassroom2DFallback theme={theme} />}>
              <LandingClassroom3D
                theme={theme}
                scrollProgress={scrollProgress}
                introActive={introActive}
                prefersReducedMotion={capabilities.prefersReducedMotion}
                isSoftwareGl={capabilities.isSoftwareGl}
                isMobileViewport={capabilities.isMobileViewport}
                onContextLost={() => setContextLost(true)}
              />
            </Suspense>
          </WebGLErrorBoundary>
        ) : (
          <LandingClassroom2DFallback theme={theme} />
        )}
      </div>

      {/* Measured Scrim for WCAG AA Contrast Over 3D Scene */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 bg-gradient-to-b from-[var(--bg-canvas)]/76 via-[var(--bg-canvas)]/58 to-[var(--bg-canvas)]/92"
      />

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-glass)] backdrop-blur-xl shadow-[0_1px_0_rgba(255,255,255,0.8)_inset,0_8px_24px_-16px_rgba(15,23,42,0.12)] dark:shadow-none">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3.5 sm:gap-8 sm:px-6 lg:px-8">
          <a
            href="#hero"
            className="shrink-0 whitespace-nowrap text-base font-extrabold tracking-tight text-[var(--text-primary)] sm:text-lg"
          >
            <span className="sm:hidden">Academic Hub</span>
            <span className="hidden sm:inline">Multi-Classroom Academic Hub</span>
          </a>

          <nav
            aria-label="Product sections"
            className="hidden items-center gap-6 text-sm font-medium text-[var(--text-secondary)] md:flex"
          >
            <a href="#roles" className="shrink-0 whitespace-nowrap transition-colors hover:text-[var(--text-primary)]">
              Roles
            </a>
            <a href="#live-class" className="shrink-0 whitespace-nowrap transition-colors hover:text-[var(--text-primary)]">
              Live Class
            </a>
            <a href="#ai-agent" className="shrink-0 whitespace-nowrap transition-colors hover:text-[var(--text-primary)]">
              AI & Heatmap
            </a>
            <a href="#simulation" className="shrink-0 whitespace-nowrap transition-colors hover:text-[var(--text-primary)]">
              Simulation
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={focusLogin}
              className="primary-gradient-btn min-h-[40px] shrink-0 whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold sm:text-sm"
            >
              Sign In
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* SECTION 1: HERO & GLASS LOGIN CARD */}
        <section id="hero" className="py-12 md:py-20 lg:min-h-[86vh] lg:py-24">
          {/* Compact Workspace Controls Row (Theme, 3D Effects, PWA) */}
          <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
              <span>PostgreSQL RLS Isolated</span>
              <span aria-hidden="true">·</span>
              <span>Teacher, CR & Student Portals</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">
                {isPreviewMode ? 'Interactive Preview Ready' : 'Supabase Live Connected'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={triggerIntroReplay}
                className="canvas-overlay-card inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-cyan-500/60"
                title="Replay opening computer intro"
              >
                <Play className="h-3.5 w-3.5 text-cyan-400" />
                <span>Replay Intro</span>
              </button>
              <PWAInstallButton />
              <button
                type="button"
                aria-pressed={capabilities.isLowDataMode}
                onClick={() => {
                  const next = !isLowDataOverride;
                  setLowDataOverride(next);
                  showToast({
                    variant: 'info',
                    title: next ? 'Low-Data Mode enabled' : 'Standard Mode restored',
                    description: next ? 'Switched 3D backdrop to lightweight 2D SVG.' : undefined,
                  });
                }}
                className="canvas-overlay-card inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-indigo-500/60"
              >
                <WifiOff
                  className={`h-3.5 w-3.5 ${
                    capabilities.isLowDataMode ? 'text-amber-500' : 'text-[var(--text-muted)]'
                  }`}
                />
                <span>Low-Data: {capabilities.isLowDataMode ? 'On' : 'Off'}</span>
              </button>
              <button
                type="button"
                aria-pressed={enable3DPreference && show3D}
                onClick={toggle3D}
                className="canvas-overlay-card inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-indigo-500/60"
                title={
                  capabilities.isLowDataMode
                    ? 'Low-Data Mode is active (2D fallback)'
                    : capabilities.webglSupported
                      ? 'Toggle 3D visual effects'
                      : 'WebGL unavailable; 2D fallback active'
                }
              >
                <Box className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
                <span>3D: {enable3DPreference && show3D ? 'On' : 'Off'}</span>
              </button>
              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle dark and light theme"
                className="canvas-overlay-card inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-[var(--text-primary)] transition-colors hover:border-indigo-500/60"
              >
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12 lg:gap-12">
            {/* Hero Value Proposition */}
            <div className="flex flex-col justify-center lg:col-span-7">
              <h1
                className="text-balance font-extrabold tracking-tight text-[var(--text-primary)]"
                style={{ fontSize: 'clamp(2.25rem, 4.4vw, 3.85rem)', lineHeight: 1.08 }}
              >
                {headlineWords.map((word, idx) => (
                  <motion.span
                    key={word}
                    initial={capabilities.prefersReducedMotion ? false : { opacity: 0, y: 18 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.45,
                      delay: introActive ? 0.15 + idx * 0.08 : idx * 0.04,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    className={`mr-3 inline-block ${
                      idx >= 3
                        ? 'bg-gradient-to-r from-indigo-500 via-violet-500 to-cyan-400 bg-clip-text text-transparent'
                        : ''
                    }`}
                  >
                    {word}
                  </motion.span>
                ))}
              </h1>

              <motion.p
                initial={capabilities.prefersReducedMotion ? false : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.25 }}
                className="mt-6 max-w-2xl text-base leading-relaxed text-[var(--text-secondary)] sm:text-lg"
              >
                University ERP portals store transcripts, while daily notices, room swaps, and slides disappear in chaotic messaging threads. Multi-Classroom Academic Hub gives every section its own Row-Level-Secured workspace for Teachers, Class Representatives, and Students.
              </motion.p>

              {/* Bandi Mascot Welcome Companion + Architecture Strip */}
              <div className="mt-7 flex flex-col gap-5 sm:flex-row sm:items-center">
                <div className="shrink-0">
                  <BandiMascot
                    pose={bandiDancing ? 'dance' : 'wave'}
                    size="md"
                    onClick={() => {
                      setBandiDancing(true);
                      window.setTimeout(() => setBandiDancing(false), 2400);
                    }}
                    caption={
                      bandiDancing
                        ? 'Yay! Ready for class!'
                        : "Hi! I'm Bandi — pick a section or try preview!"
                    }
                  />
                </div>
                <div className="grid flex-1 grid-cols-3 gap-4 border-t border-[var(--border-subtle)] pt-5 sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
                  <div>
                    <p className="font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                      23
                    </p>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">RLS-protected Postgres tables</p>
                  </div>
                  <div>
                    <p className="font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                      3
                    </p>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">Enforced classroom roles</p>
                  </div>
                  <div>
                    <p className="font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                      100%
                    </p>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">Section isolation per class_id</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Frosted Glass Authentication Card (Solid-Translucent over WebGL for smooth 60fps) */}
            <motion.div
              initial={capabilities.prefersReducedMotion ? false : { opacity: 0, x: 22 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.55, delay: introActive ? 0.55 : 0.1, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-5"
            >
              <div className="canvas-overlay-card rounded-3xl p-6 sm:p-8">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xl font-bold text-[var(--text-primary)]">
                      {authTab === 'signin' ? 'Sign in to your sections' : 'Create academic account'}
                    </h2>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      {isPreviewMode
                        ? 'Local preview active — connect Supabase in .env for live auth'
                        : 'Authenticated via Supabase Auth & PostgreSQL RLS'}
                    </p>
                  </div>
                </div>

                {/* Segmented Tab Switcher */}
                <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-[var(--bg-surface-muted)] p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('signin');
                      setAuthError(null);
                    }}
                    className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                      authTab === 'signin'
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab('signup');
                      setAuthError(null);
                    }}
                    className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                      authTab === 'signup'
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Create Account
                  </button>
                </div>

                <form onSubmit={handleAuthSubmit} className="mt-5 space-y-4">
                  {authTab === 'signup' && (
                    <div>
                      <label htmlFor="auth-fullname" className="block text-xs font-semibold text-[var(--text-secondary)]">
                        Full Name
                      </label>
                      <input
                        id="auth-fullname"
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Dr. Elena Vance"
                        className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-sm text-[var(--text-primary)] outline-none focus:border-indigo-500"
                      />
                    </div>
                  )}

                  <div>
                    <label htmlFor="auth-email" className="block text-xs font-semibold text-[var(--text-secondary)]">
                      University Email
                    </label>
                    <input
                      ref={emailInputRef}
                      id="auth-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@university.edu"
                      className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-sm text-[var(--text-primary)] outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div>
                    <label htmlFor="auth-password" className="block text-xs font-semibold text-[var(--text-secondary)]">
                      Password
                    </label>
                    <input
                      id="auth-password"
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-sm text-[var(--text-primary)] outline-none focus:border-indigo-500"
                    />
                  </div>

                  {authError && (
                    <p role="alert" className="text-xs font-medium text-red-500 dark:text-red-400">
                      {authError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="primary-gradient-btn flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
                  >
                    <span>
                      {submitting
                        ? 'Authenticating...'
                        : authTab === 'signin'
                          ? 'Enter Academic Hub'
                          : 'Create Account'}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>

                {/* Instant Preview Role Launchers when Supabase env vars are not yet connected */}
                {isPreviewMode && (
                  <div className="mt-6 border-t border-[var(--border-subtle)] pt-5">
                    <p className="text-xs font-semibold text-[var(--text-secondary)]">
                      Instant Interactive Preview (no Supabase setup required yet)
                    </p>
                    <div className="mt-3 space-y-2">
                      {PREVIEW_ACCOUNTS.map((acc) => {
                        const roleAccent =
                          acc.defaultRoleLabel === 'Teacher'
                            ? 'text-violet-600 dark:text-violet-400'
                            : acc.defaultRoleLabel.includes('CR')
                              ? 'text-cyan-700 dark:text-cyan-400'
                              : 'text-emerald-700 dark:text-emerald-400';
                        return (
                          <button
                            key={acc.id}
                            type="button"
                            disabled={submitting}
                            onClick={() => void handlePreviewLaunch(acc.email, acc.defaultRoleLabel)}
                            className="flex w-full min-h-[48px] items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-left transition-colors hover:border-indigo-500/60 hover:bg-[var(--bg-surface-muted)]"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 text-xs">
                                <span className={`font-bold ${roleAccent}`}>{acc.defaultRoleLabel}</span>
                                <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                                <span className="truncate font-semibold text-[var(--text-primary)]">
                                  {acc.fullName}
                                </span>
                              </div>
                              <p className="mt-0.5 truncate text-[11px] text-[var(--text-muted)]">
                                {acc.subtitle}
                              </p>
                            </div>
                            <ArrowRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        </section>

        {/* SECTION 2: ROLES (TEACHER / CR / STUDENT) */}
        <section id="roles" className="reveal-section py-16 md:py-24">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-indigo-500 dark:text-indigo-400">
              01. Database-Enforced Role Boundaries
            </p>
            <h2 className="mt-2 text-balance text-3xl font-extrabold tracking-tight sm:text-4xl">
              Three distinct workspaces, governed by PostgreSQL RLS
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              Every query checks <span className="font-mono">is_member(class_id)</span>,{' '}
              <span className="font-mono">is_teacher(class_id)</span>, and{' '}
              <span className="font-mono">is_monitor(class_id)</span> inside the database so no section leaks into another.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="canvas-overlay-card rounded-3xl p-7 lg:col-span-5">
              <div className="flex items-center gap-2.5 text-violet-600 dark:text-violet-400">
                <ShieldCheck className="h-5 w-5" />
                <span className="text-sm font-bold">Teacher</span>
              </div>
              <h3 className="mt-3 text-xl font-bold">Full instructional authority</h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                Create isolated sections with unique join codes, upload official slides, approve CR timetable edits, lock live attendance, toggle Socratic Hint-Only mode, and access private gradebooks and confusion analytics.
              </p>
              <p className="mt-4 text-xs text-[var(--text-muted)]">
                Official uploads · Approval queue · At-risk radar · Simulation Lab
              </p>
            </div>

            <div className="canvas-overlay-card rounded-3xl p-7 lg:col-span-4">
              <div className="flex items-center gap-2.5 text-cyan-700 dark:text-cyan-400">
                <UserCheck className="h-5 w-5" />
                <span className="text-sm font-bold">Class Representative (CR)</span>
              </div>
              <h3 className="mt-3 text-xl font-bold">Coordinated daily logistics</h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                Post urgent announcements, manage room swaps (routed to teacher approval whenever{' '}
                <span className="font-mono">cr_needs_approval</span> is active), run viva queues, and nudge unread students without seeing private grades.
              </p>
              <p className="mt-4 text-xs text-[var(--text-muted)]">
                Routine edits · Broadcast notices · Read receipts · Viva queues
              </p>
            </div>

            <div className="canvas-overlay-card rounded-3xl p-7 lg:col-span-3">
              <div className="flex items-center gap-2.5 text-emerald-700 dark:text-emerald-400">
                <Users className="h-5 w-5" />
                <span className="text-sm font-bold">Student</span>
              </div>
              <h3 className="mt-3 text-xl font-bold">Focused daily clarity</h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                Track attendance and Safe Skip-Buffer above 80%, acknowledge urgent notices, join live classes with automatic roll-call, and switch smoothly to Low-Data Mode on mobile.
              </p>
              <p className="mt-4 text-xs text-[var(--text-muted)]">
                Skip-Buffer · Offline PWA · Anonymous confused signal
              </p>
            </div>
          </div>
        </section>

        {/* SECTION 3: LIVE CLASS */}
        <section id="live-class" className="reveal-section py-16 md:py-24">
          <div className="canvas-overlay-card grid grid-cols-1 gap-8 rounded-3xl p-7 sm:p-10 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="flex items-center gap-2 text-xs font-semibold text-cyan-600 dark:text-cyan-400">
                <Radio className="h-4 w-4" />
                <span>02. Embedded Live Classroom</span>
              </div>
              <h2 className="mt-3 text-balance text-2xl font-extrabold tracking-tight sm:text-3xl">
                Jitsi Meet sessions with automatic roll-call and private confusion pacing
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
                Students join directly from their section room while attendance logs atomically into{' '}
                <span className="font-mono">attendance_logs</span> until locked by the teacher. An anonymous Confused / Slow Down signal shows students only the aggregate count while alerting the instructor in real time.
              </p>
            </div>
            <div className="flex flex-col justify-between gap-4 border-t border-[var(--border-subtle)] pt-6 lg:col-span-5 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
              <div>
                <p className="text-xs font-semibold text-[var(--text-muted)]">Low-Data Resilience</p>
                <p className="mt-1 text-sm text-[var(--text-primary)]">
                  Audio-plus-slides mode keeps weak cellular connections stable without dropping attendance tracking.
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-[var(--text-muted)]">Post-Class AI Notes</p>
                <p className="mt-1 text-sm text-[var(--text-primary)]">
                  Structured lecture summaries wait for teacher approval before indexing into section RAG search.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 4 & 5: AI AGENT + SLIDE HEATMAP */}
        <section id="ai-agent" className="reveal-section py-16 md:py-24">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="canvas-overlay-card rounded-3xl p-7 sm:p-9">
              <div className="flex items-center gap-2 text-xs font-semibold text-indigo-500 dark:text-indigo-400">
                <Sparkles className="h-4 w-4" />
                <span>03. Section-Scoped AI Agent</span>
              </div>
              <h2 className="mt-3 text-balance text-2xl font-extrabold tracking-tight">
                RAG search over official slides, notices, and routines
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                Every AI call executes exclusively inside Supabase Edge Functions via a single{' '}
                <span className="font-mono">callLLM()</span> gateway backed by{' '}
                <span className="font-mono">pgvector</span> cosine similarity filtered strictly by{' '}
                <span className="font-mono">class_id</span>. Official teacher slides outrank shared notes, and Hint-Only Tutor mode enforces Socratic guidance before exams.
              </p>
              <div className="mt-6 grid grid-cols-2 gap-4 border-t border-[var(--border-subtle)] pt-5 text-xs">
                <div>
                  <p className="font-mono font-bold text-[var(--text-primary)]">768-dim HNSW</p>
                  <p className="mt-0.5 text-[var(--text-muted)]">Fast section vector retrieval</p>
                </div>
                <div>
                  <p className="font-mono font-bold text-[var(--text-primary)]">Hint-Only Mode</p>
                  <p className="mt-0.5 text-[var(--text-muted)]">Slide references, zero direct spoilers</p>
                </div>
              </div>
            </div>

            <div className="canvas-overlay-card rounded-3xl p-7 sm:p-9">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-600 dark:text-amber-400">
                <Layers className="h-4 w-4" />
                <span>04. Page-Level Slide Confusion Heatmap</span>
              </div>
              <h2 className="mt-3 text-balance text-2xl font-extrabold tracking-tight">
                Pinpoint the exact slide where students get stuck
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                The PDF.js reader records active reading seconds, back-and-forth revisit loops, per-page AI queries, and explicit stuck flags inside{' '}
                <span className="font-mono">file_page_analytics</span>. Teachers inspect weighted Green, Amber, and Crimson page bars before the next lecture.
              </p>
              <div className="mt-6 flex items-end gap-2.5 border-t border-[var(--border-subtle)] pt-5" aria-hidden="true">
                {[
                  { p: 'P1', h: 24, c: 'bg-emerald-500' },
                  { p: 'P2', h: 32, c: 'bg-emerald-500' },
                  { p: 'P3', h: 48, c: 'bg-amber-500' },
                  { p: 'P4', h: 72, c: 'bg-red-500' },
                  { p: 'P5', h: 36, c: 'bg-emerald-500' },
                  { p: 'P6', h: 58, c: 'bg-amber-500' },
                  { p: 'P7', h: 80, c: 'bg-red-500' },
                ].map((bar) => (
                  <div key={bar.p} className="flex flex-1 flex-col items-center gap-1.5">
                    <div
                      className={`w-full rounded-t-md ${bar.c}`}
                      style={{ height: `${bar.h}px` }}
                    />
                    <span className="font-mono text-[10px] text-[var(--text-muted)]">{bar.p}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 6: AUTOMATIONS */}
        <section id="automations" className="reveal-section py-16 md:py-24">
          <div className="canvas-overlay-card rounded-3xl p-7 sm:p-10">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              <MailCheck className="h-4 w-4" />
              <span>05. Virtual-Clock Automations & Gmail Alerts</span>
            </div>
            <h2 className="mt-3 text-balance text-2xl font-extrabold tracking-tight sm:text-3xl">
              Scheduled pg_cron workflows that respect real and simulated sections
            </h2>

            <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
              <div className="border-t border-[var(--border-subtle)] pt-4">
                <div className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                  <CalendarClock className="h-4 w-4 text-indigo-500 dark:text-indigo-400" />
                  <span>48h / 24h / 2h Deadlines</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                  Emails only students without a row in <span className="font-mono">submissions</span>, eliminating unnecessary reminders.
                </p>
              </div>
              <div className="border-t border-[var(--border-subtle)] pt-4">
                <div className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                  <Cpu className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
                  <span>60% Urgent Read Escalation</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                  If under 60% of a section reads an urgent notice within 12 hours, the CR receives an alert and unread students receive a targeted nudge.
                </p>
              </div>
              <div className="border-t border-[var(--border-subtle)] pt-4">
                <div className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                  <Lock className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Safe Outbox Capture</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                  Every alert passes through <span className="font-mono">sendEmail()</span>. Simulated members are always captured in{' '}
                  <span className="font-mono">email_outbox</span> and never hit Resend.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 7: SIMULATION LAB */}
        <section id="simulation" className="reveal-section py-16 md:py-24">
          <div className="canvas-overlay-card rounded-3xl p-7 sm:p-10">
            <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
              <div className="lg:col-span-8">
                <div className="flex items-center gap-2 text-xs font-semibold text-violet-600 dark:text-violet-400">
                  <FlaskConical className="h-4 w-4" />
                  <span>06. Built-In AI Classroom Simulation Lab</span>
                </div>
                <h2 className="mt-3 text-balance text-2xl font-extrabold tracking-tight sm:text-3xl">
                  Stress-test RLS policies, virtual deadlines, and confusion heatmaps with AI personas
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
                  Teachers spin up isolated sandbox classes with 13 real-auth persona bots (1 CR + 12 Students) that authenticate through genuine PostgreSQL RLS paths, animate in a live 3D classroom, and verify every blocked unauthorized attempt in an automated PASS/FAIL report.
                </p>
              </div>
              <div className="lg:col-span-4 lg:text-right">
                <p className="font-mono text-xs text-[var(--text-muted)]">
                  8 test scenarios · Virtual p_now clock · Zero external email spend
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 8: CALL TO ACTION & QUIET FOOTER */}
        <section id="cta" className="reveal-section py-16 md:py-24">
          <div className="canvas-overlay-card flex flex-col items-start justify-between gap-6 rounded-3xl p-6 sm:p-12 md:flex-row md:items-center">
            <div className="max-w-xl">
              <h2 className="text-balance text-2xl font-extrabold tracking-tight sm:text-3xl">
                Ready to organize every section in one isolated academic hub?
              </h2>
              <p className="mt-2 text-sm text-[var(--text-secondary)]">
                Sign in with your Supabase account or launch an instant Teacher, CR, or Student preview session above.
              </p>
            </div>
            <button
              type="button"
              onClick={focusLogin}
              className="primary-gradient-btn inline-flex min-h-[48px] shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-6 py-3 text-sm font-semibold"
            >
              <span>Launch Classroom Hub</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/90 py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-xs text-[var(--text-muted)] sm:flex-row sm:px-6 lg:px-8">
          <span className="font-semibold text-[var(--text-secondary)]">
            Multi-Classroom Academic Hub
          </span>
          <span>Supabase PostgreSQL RLS · React Three Fiber · Offline-First PWA</span>
        </div>
      </footer>
    </div>
  );
}
