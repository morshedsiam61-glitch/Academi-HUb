import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bell,
  BookMarked,
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  FileText,
  Flame,
  KeyRound,
  Megaphone,
  PlusCircle,
  Radio,
  ShieldCheck,
  Sparkles,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { useToast } from '../context/ToastContext';
import type { WorkspaceRoute } from '../types/academic';
import { DashboardHero2DFallback } from '../components/three/DashboardHero2DFallback';
import { WebGLErrorBoundary } from '../components/three/WebGLErrorBoundary';
import { ClassCoverArt, EmptyStateIllustration, UserAvatarArt } from '../components/art';
import { BandiMascot } from '../components/mascot/BandiMascot';
import { MagneticButton } from '../components/ui/MagneticButton';
import { WorkspaceSkeleton, getRoleDisplay } from '../components/ui/MotionPrimitives';
import {
  AccentHeroTitle,
  ActivityTimelineStrip,
  CornerTicks,
  DashboardStatCard,
  MiniProgressRing,
  MiniSparkline,
  formatDeadlineCountdown,
  formatRelativeTime,
  getNextRoutineSlot,
} from '../components/dashboard/DashboardWidgets';

const DashboardHero3D = lazy(() => import('../components/three/DashboardHero3D'));

interface DashboardPageProps {
  onNavigate: (route: WorkspaceRoute) => void;
  onOpenCreateClass: () => void;
  onOpenJoinClass: () => void;
}

export function DashboardPage({
  onNavigate,
  onOpenCreateClass,
  onOpenJoinClass,
}: DashboardPageProps) {
  const {
    user,
    activeMembership,
    snapshot,
    snapshotLoading,
    markNoticeRead,
    updateClassSettings,
    resolveRoutineApproval,
  } = useAuth();
  const { theme, canRender3D, isHighEndDesktop, capabilities } = usePreferences();
  const { showToast } = useToast();

  const [copiedCode, setCopiedCode] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [simulatedSkips, setSimulatedSkips] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [resolvingRoutineId, setResolvingRoutineId] = useState<string | null>(null);
  const [highlightedNoticeId, setHighlightedNoticeId] = useState<string | null>(null);
  const seenNoticeIdsRef = useRef<Set<string>>(new Set());

  // Tick live countdown every 30s (lightweight, keeps next-class & deadline timers fresh)
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  // Detect brand-new real-time notices arriving at the top and highlight them smoothly
  const noticesList = snapshot?.notices ?? [];
  useEffect(() => {
    if (noticesList.length === 0) return;
    if (seenNoticeIdsRef.current.size === 0) {
      noticesList.forEach((n) => seenNoticeIdsRef.current.add(n.notice_id));
      return;
    }
    const newest = noticesList[0];
    if (newest && !seenNoticeIdsRef.current.has(newest.notice_id)) {
      seenNoticeIdsRef.current.add(newest.notice_id);
      setHighlightedNoticeId(newest.notice_id);
      const t = window.setTimeout(() => setHighlightedNoticeId(null), 3200);
      return () => window.clearTimeout(t);
    }
  }, [noticesList]);

  // Derived data (must stay before early returns if using hooks)
  const members = snapshot?.members ?? [];
  const notices = snapshot?.notices ?? [];
  const routines = snapshot?.routines ?? [];
  const files = snapshot?.files ?? [];
  const polls = snapshot?.polls ?? [];
  const assignments = snapshot?.assignments ?? [];
  const submissions = snapshot?.submissions ?? [];
  const mistakeVault = snapshot?.mistakeVault ?? [];
  const muddiestPoints = snapshot?.muddiestPoints ?? [];
  const liveSessions = snapshot?.liveSessions ?? [];

  const weekdayRoutineCounts = useMemo(() => {
    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const map = new Map<string, number>(days.map((d) => [d, 0]));
    routines
      .filter((r) => r.status === 'published')
      .forEach((r) => map.set(r.day_of_week, (map.get(r.day_of_week) ?? 0) + 1));
    return days.slice(0, 5).map((d) => map.get(d) ?? 0);
  }, [routines]);

  const noticeReadTrend = useMemo(() => {
    if (notices.length < 2 || members.length === 0) return [];
    return notices
      .slice(0, 6)
      .reverse()
      .map((n) => Math.round((n.read_member_ids.length / members.length) * 100));
  }, [notices, members.length]);

  if (!activeMembership) {
    return (
      <div className="mx-auto max-w-2xl py-12">
        <div className="glass-panel relative overflow-hidden rounded-3xl p-8 text-center sm:p-10">
          <CornerTicks />
          <div className="mb-3 flex justify-center">
            <BandiMascot pose="pointing" size="lg" caption="Pick Create or Join below to get started!" />
          </div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
            Welcome to Multi-Classroom Academic Hub
          </h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-[var(--text-secondary)]">
            You are not enrolled in any classroom section yet. Create a new section as a Teacher or join an existing section using your course join code.
          </p>
          <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
            <MagneticButton
              onClick={onOpenCreateClass}
              className="primary-gradient-btn inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full px-6 py-2.5 text-sm font-semibold"
            >
              <PlusCircle className="h-4 w-4" />
              <span>Create Classroom</span>
            </MagneticButton>
            <MagneticButton
              onClick={onOpenJoinClass}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 py-2.5 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
            >
              <KeyRound className="h-4 w-4 text-emerald-500" />
              <span>Join with Code</span>
            </MagneticButton>
          </div>
        </div>
      </div>
    );
  }

  if (snapshotLoading && !snapshot) {
    return <WorkspaceSkeleton />;
  }

  const { classroom, member } = activeMembership;
  const roleInfo = getRoleDisplay(member.role);
  const reduced = capabilities.prefersReducedMotion;

  const att = snapshot?.attendanceMetrics ?? {
    attended: 0,
    total: 0,
    excused: 0,
    remainingSessions: 14,
    percentage: 100,
    safeSkipBuffer: 3,
  };

  const studentAndCrCount = members.filter((m) => m.role !== 'teacher').length;
  const memberRoles = members.map((m) => m.role);
  const pendingRoutines = routines.filter((r) => r.status === 'pending_approval');
  const publishedRoutines = routines.filter((r) => r.status === 'published');
  const unreadNotices = notices.filter((n) => !n.read_member_ids.includes(member.member_id));
  const urgentNotices = notices.filter((n) => n.is_urgent);
  const unreadUrgentNotices = urgentNotices.filter(
    (n) => !n.read_member_ids.includes(member.member_id),
  );
  const activeLiveSession = liveSessions.find((s) => !s.ended_at) ?? null;

  const avgNoticeReadRate =
    notices.length > 0 && members.length > 0
      ? Math.round(
          (notices.reduce((sum, n) => sum + n.read_member_ids.length, 0) /
            (notices.length * members.length)) *
            100,
        )
      : 0;

  // CR specific: latest urgent (or latest) notice unread roster + active polls
  const trackedNoticeForCr = urgentNotices[0] ?? notices[0] ?? null;
  const unreadMembersForCr = trackedNoticeForCr
    ? members.filter(
        (m) => m.role !== 'teacher' && !trackedNoticeForCr.read_member_ids.includes(m.member_id),
      )
    : [];
  const crTrackedReadPct =
    trackedNoticeForCr && members.length > 0
      ? Math.round((trackedNoticeForCr.read_member_ids.length / members.length) * 100)
      : 0;
  const activePolls = polls.filter((p) => new Date(p.closes_at).getTime() > nowMs);

  // Student specific: assignments, due soon, celebration, weak topics
  const mySubmittedAssignIds = new Set(
    submissions.filter((s) => s.member_id === member.member_id).map((s) => s.assign_id),
  );
  const pendingAssignments = assignments
    .filter((a) => !mySubmittedAssignIds.has(a.assign_id))
    .sort((a, b) => new Date(a.due_at).getTime() - new Date(b.due_at).getTime());
  const nearestAssignment = pendingAssignments[0] ?? null;
  const nearestCountdown = nearestAssignment
    ? formatDeadlineCountdown(nearestAssignment.due_at, nowMs)
    : null;
  const allAssignmentsSubmitted = assignments.length > 0 && pendingAssignments.length === 0;
  const myMistakes = mistakeVault.filter((m) => m.member_id === member.member_id);

  // Teacher specific: confusion hotspots from existing muddiestPoints / live sessions
  const topHotspots = [...muddiestPoints]
    .sort((a, b) => b.upvote_count - a.upvote_count)
    .slice(0, 3);
  const totalLiveConfusion = liveSessions.reduce((sum, s) => sum + (s.confusion_count ?? 0), 0);

  // Next upcoming class countdown (CR & Student)
  const nextClass = getNextRoutineSlot(publishedRoutines, nowMs);

  // Interactive Skip-Buffer projection for Student
  const projectedTotal = att.total + simulatedSkips;
  const projectedPct =
    projectedTotal > 0
      ? Math.round(((att.attended + att.excused) / projectedTotal) * 1000) / 10
      : 100;

  const handleCopyJoinCode = async () => {
    try {
      await navigator.clipboard.writeText(classroom.join_code);
      setCopiedCode(true);
      showToast({ variant: 'success', title: `Copied join code ${classroom.join_code}` });
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      showToast({ variant: 'info', title: `Join code: ${classroom.join_code}` });
    }
  };

  const handleToggleSetting = async (field: 'ai_hint_mode' | 'cr_needs_approval') => {
    try {
      const nextVal = !classroom[field];
      await updateClassSettings({ [field]: nextVal });
      showToast({
        variant: 'success',
        title:
          field === 'ai_hint_mode'
            ? `Hint-Only Tutor Mode ${nextVal ? 'enabled' : 'disabled'}`
            : `CR Routine Approval ${nextVal ? 'required' : 'set to auto-publish'}`,
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Setting update failed',
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const handleRoutineDecision = async (routineId: string, decision: 'approve' | 'reject') => {
    setResolvingRoutineId(routineId);
    try {
      await resolveRoutineApproval(routineId, decision);
      showToast({
        variant: decision === 'approve' ? 'success' : 'info',
        title: decision === 'approve' ? 'Routine slot approved & published' : 'Proposal rejected',
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Approval update failed',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setResolvingRoutineId(null);
    }
  };

  const roleTheme =
    member.role === 'teacher'
      ? {
          dotColor: '#7C3AED',
          chipBg: 'rgba(109, 40, 217, 0.11)',
          chipBorder: 'rgba(124, 58, 237, 0.34)',
          glowRadial: 'radial-gradient(circle at 50% 50%, rgba(99,102,241,0.22), rgba(14,165,233,0.12) 55%, transparent 72%)',
          accentGradient: 'from-indigo-600 via-violet-600 to-sky-600 dark:from-violet-400 dark:via-fuchsia-300 dark:to-cyan-300',
          figCaption: `fig. 01 · section cluster · ${members.length} enrolled`,
          description:
            'Direct official announcements, review CR routine proposals, and track comprehension across your section.',
        }
      : member.role === 'monitor'
        ? {
            dotColor: '#0284C7',
            chipBg: 'rgba(2, 132, 199, 0.11)',
            chipBorder: 'rgba(2, 132, 199, 0.34)',
            glowRadial: 'radial-gradient(circle at 50% 50%, rgba(14,165,233,0.22), rgba(234,88,12,0.10) 55%, transparent 72%)',
            accentGradient: 'from-sky-600 via-cyan-600 to-orange-600 dark:from-cyan-300 dark:via-sky-300 dark:to-orange-300',
            figCaption: `fig. 01 · broadcast relay · ${pendingRoutines.length} pending`,
            description: classroom.cr_needs_approval
              ? `Coordinate schedules and urgent broadcasts for ${classroom.course_code}. Routine edits queue for teacher sign-off.`
              : `Coordinate schedules and urgent broadcasts for ${classroom.course_code}. Routine edits publish directly.`,
          }
        : {
            dotColor: '#059669',
            chipBg: 'rgba(5, 150, 105, 0.11)',
            chipBorder: 'rgba(5, 150, 105, 0.34)',
            glowRadial: 'radial-gradient(circle at 50% 50%, rgba(16,185,129,0.22), rgba(14,165,233,0.12) 55%, transparent 72%)',
            accentGradient: 'from-emerald-600 via-teal-600 to-indigo-600 dark:from-emerald-300 dark:via-cyan-300 dark:to-violet-300',
            figCaption: `fig. 01 · attendance standing · ${projectedPct.toFixed(0)}%`,
            description:
              'Stay synced with live classes, track deadlines, and protect your 80% attendance safety buffer.',
          };

  const show3DHero =
    canRender3D &&
    isHighEndDesktop &&
    !contextLost &&
    !capabilities.isMobileViewport &&
    !capabilities.isLowDataMode;

  const heroSkeleton = (
    <div className="flex h-full w-full items-center justify-center">
      <div className="skeleton-shimmer h-40 w-40 rounded-full opacity-60" />
    </div>
  );

  const fallbackHero2D = (
    <DashboardHero2DFallback
      role={member.role}
      attendancePct={member.role === 'student' ? projectedPct : att.percentage}
      safeSkipBuffer={att.safeSkipBuffer}
      memberCount={members.length}
      memberRoles={memberRoles}
      pendingCount={pendingRoutines.length}
      prefersReducedMotion={reduced}
    />
  );

  const quickPillClass =
    'btn-tactile inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)]/85 px-4 py-2 text-xs font-semibold text-[var(--text-primary)] shadow-sm backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-cyan-400/50 hover:bg-[var(--bg-surface-elevated)] sm:text-[13px]';

  return (
    <div className="space-y-6">
      {/* =====================================================================
          1. SHARED ROLE HERO BANNER (280–340px desktop, blurred class cover)
         ===================================================================== */}
      <motion.section
        initial={reduced ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.44, ease: [0.16, 1, 0.3, 1] }}
        className="glass-panel relative overflow-hidden rounded-[28px] p-5 sm:p-7 lg:min-h-[304px] lg:p-8"
      >
        <CornerTicks color={roleTheme.chipBorder} />

        {/* Blurred low-opacity generated Class Cover Art backdrop */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-20 overflow-hidden opacity-[0.22] dark:opacity-[0.26]"
        >
          <ClassCoverArt
            courseCode={classroom.course_code}
            sectionName={classroom.section_name}
            className="h-full w-full scale-110 blur-xl"
          />
        </div>

        {/* Soft contrast scrim & light ray wash so text stays WCAG AA sharp */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10"
          style={{
            background:
              theme === 'dark'
                ? 'linear-gradient(108deg, rgba(7,11,20,0.92) 0%, rgba(12,19,36,0.78) 54%, rgba(12,19,36,0.52) 100%)'
                : 'linear-gradient(108deg, rgba(255,255,255,0.92) 0%, rgba(248,250,255,0.82) 54%, rgba(240,245,255,0.68) 100%)',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-16 -z-10 h-72 w-72 rounded-full blur-3xl"
          style={{ background: roleTheme.glowRadial }}
        />

        <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
          {/* Left: Identity, Join Code, Large Display + Serif Class Name, Description */}
          <div className="lg:col-span-7 xl:col-span-8">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              {/* Role chip with colored dot */}
              <span
                style={{
                  backgroundColor: roleTheme.chipBg,
                  borderColor: roleTheme.chipBorder,
                }}
                className="inline-flex items-center gap-2 rounded-full border px-3 py-1 font-semibold text-[var(--text-primary)]"
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{
                    backgroundColor: roleTheme.dotColor,
                    boxShadow: `0 0 10px ${roleTheme.dotColor}`,
                  }}
                />
                <span>{roleInfo.label}</span>
              </span>

              {/* User's real name */}
              <span className="font-semibold text-[var(--text-secondary)]">
                {user?.fullName ?? member.full_name}
              </span>

              <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>

              {/* Course Code */}
              <span className="font-mono font-bold text-cyan-600 dark:text-cyan-300">
                {classroom.course_code}
              </span>

              {/* Copyable Join Code chip with Copied micro-animation */}
              <motion.button
                type="button"
                whileTap={reduced ? undefined : { scale: 0.94 }}
                onClick={() => void handleCopyJoinCode()}
                className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-canvas)]/80 px-3 py-1 font-mono text-[11px] font-semibold text-[var(--text-primary)] transition-colors hover:border-cyan-400/60"
                title="Copy classroom join code"
              >
                <span>Code: {classroom.join_code}</span>
                <AnimatePresence mode="wait" initial={false}>
                  {copiedCode ? (
                    <motion.span
                      key="copied"
                      initial={{ scale: 0.7, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.7, opacity: 0 }}
                      className="inline-flex items-center gap-1 text-emerald-500"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Copied</span>
                    </motion.span>
                  ) : (
                    <motion.span
                      key="copy"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="text-[var(--text-muted)]"
                    >
                      <Copy className="h-3 w-3" />
                    </motion.span>
                  )}
                </AnimatePresence>
              </motion.button>
            </div>

            {/* Huge Class Name with Italic Serif Accent Word */}
            <AccentHeroTitle
              title={classroom.section_name}
              accentGradientClass={roleTheme.accentGradient}
            />

            <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)]">
              {roleTheme.description}
            </p>

            {/* Quick-Action Glowing Pills Row */}
            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              {member.role === 'teacher' && (
                <>
                  <MagneticButton
                    onClick={() => onNavigate('live_class')}
                    className="primary-gradient-btn inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-full px-5 py-2 text-xs font-semibold sm:text-[13px]"
                    style={{
                      background: 'linear-gradient(135deg, #8B5CF6 0%, #22D3EE 100%)',
                    }}
                  >
                    <Video className="h-4 w-4" />
                    <span>{activeLiveSession ? 'Open Live Class' : 'Start Live Class'}</span>
                  </MagneticButton>
                  <MagneticButton onClick={() => onNavigate('notices')} className={quickPillClass}>
                    <Bell className="h-4 w-4 text-orange-400" />
                    <span>Post Notice</span>
                  </MagneticButton>
                  <MagneticButton onClick={() => onNavigate('routine')} className={quickPillClass}>
                    <CalendarDays className="h-4 w-4 text-cyan-400" />
                    <span>Manage Routine</span>
                  </MagneticButton>
                  <MagneticButton onClick={() => onNavigate('files')} className={quickPillClass}>
                    <FileText className="h-4 w-4 text-violet-400" />
                    <span>Slides & Heatmap</span>
                  </MagneticButton>
                  <MagneticButton onClick={() => onNavigate('ai_tutor')} className={quickPillClass}>
                    <Sparkles className="h-4 w-4 text-cyan-400" />
                    <span>AI Tutor</span>
                  </MagneticButton>

                  {/* Hint Mode Clear Shield Switch (On / Off) */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={classroom.ai_hint_mode}
                    onClick={() => void handleToggleSetting('ai_hint_mode')}
                    className={`inline-flex min-h-[44px] items-center gap-2.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      classroom.ai_hint_mode
                        ? 'border-violet-400/50 bg-violet-500/15 text-[var(--text-primary)]'
                        : 'border-[var(--border-strong)] bg-[var(--bg-canvas)]/75 text-[var(--text-secondary)]'
                    }`}
                  >
                    <ShieldCheck
                      className={`h-4 w-4 ${
                        classroom.ai_hint_mode ? 'text-violet-400' : 'text-[var(--text-muted)]'
                      }`}
                    />
                    <span>Hint Mode</span>
                    <span
                      className={`inline-flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${
                        classroom.ai_hint_mode ? 'bg-violet-500' : 'bg-[var(--border-strong)]'
                      }`}
                    >
                      <span
                        className={`h-4 w-4 rounded-full bg-white shadow transition-transform ${
                          classroom.ai_hint_mode ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </span>
                    <span className="font-mono text-[11px]">
                      {classroom.ai_hint_mode ? 'On' : 'Off'}
                    </span>
                  </button>
                </>
              )}

              {member.role === 'monitor' && (
                <>
                  <MagneticButton
                    onClick={() => onNavigate('routine')}
                    className="primary-gradient-btn inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-full px-5 py-2 text-xs font-semibold sm:text-[13px]"
                    style={{
                      background: 'linear-gradient(135deg, #8B5CF6 0%, #22D3EE 100%)',
                    }}
                  >
                    <CalendarDays className="h-4 w-4" />
                    <span>Update Routine</span>
                  </MagneticButton>
                  <MagneticButton onClick={() => onNavigate('notices')} className={quickPillClass}>
                    <Bell className="h-4 w-4 text-orange-400" />
                    <span>Post Notice</span>
                  </MagneticButton>
                  <MagneticButton onClick={() => onNavigate('notices')} className={quickPillClass}>
                    <Megaphone className="h-4 w-4 text-cyan-400" />
                    <span>Broadcast Copilot</span>
                  </MagneticButton>
                  <MagneticButton onClick={() => onNavigate('coursework')} className={quickPillClass}>
                    <BarChart3 className="h-4 w-4 text-violet-400" />
                    <span>Create Poll</span>
                  </MagneticButton>
                  <MagneticButton onClick={() => onNavigate('coursework')} className={quickPillClass}>
                    <ClipboardList className="h-4 w-4 text-emerald-400" />
                    <span>Viva Queue</span>
                  </MagneticButton>
                </>
              )}

              {member.role === 'student' && (
                <>
                  <MagneticButton
                    onClick={() => onNavigate('live_class')}
                    className="primary-gradient-btn inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-full px-5 py-2 text-xs font-semibold sm:text-[13px]"
                    style={{
                      background: 'linear-gradient(135deg, #8B5CF6 0%, #22D3EE 100%)',
                    }}
                  >
                    <Video className="h-4 w-4" />
                    <span>{activeLiveSession ? 'Join Live Class' : 'Join Live Class'}</span>
                  </MagneticButton>
                  <MagneticButton onClick={() => onNavigate('files')} className={quickPillClass}>
                    <FileText className="h-4 w-4 text-violet-400" />
                    <span>Open Files</span>
                  </MagneticButton>
                  <MagneticButton onClick={() => onNavigate('ai_tutor')} className={quickPillClass}>
                    <Sparkles className="h-4 w-4 text-cyan-400" />
                    <span>Ask AI</span>
                  </MagneticButton>
                  <MagneticButton onClick={() => onNavigate('routine')} className={quickPillClass}>
                    <CalendarDays className="h-4 w-4 text-emerald-400" />
                    <span>View Routine</span>
                  </MagneticButton>
                  <MagneticButton onClick={() => onNavigate('coursework')} className={quickPillClass}>
                    <BookMarked className="h-4 w-4 text-orange-400" />
                    <span>My Mistake Vault</span>
                  </MagneticButton>
                </>
              )}
            </div>
          </div>

          {/* Right: Interactive Role Hero Scene floating over soft glow + mono caption */}
          <div className="relative flex flex-col items-center justify-center lg:col-span-5 xl:col-span-4">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-4 rounded-full blur-2xl"
              style={{ background: roleTheme.glowRadial }}
            />

            <div className="relative flex w-full flex-col items-center sm:flex-row sm:justify-center lg:flex-col">
              <div
                className="relative h-48 w-full max-w-[260px] sm:h-52"
                data-cursor-label={show3DHero ? 'View' : undefined}
              >
                {show3DHero ? (
                  <WebGLErrorBoundary fallback={fallbackHero2D}>
                    <Suspense fallback={heroSkeleton}>
                      <DashboardHero3D
                        role={member.role}
                        theme={theme}
                        attendancePct={member.role === 'student' ? projectedPct : att.percentage}
                        safeSkipBuffer={att.safeSkipBuffer}
                        memberCount={members.length}
                        memberRoles={memberRoles}
                        pendingCount={pendingRoutines.length}
                        prefersReducedMotion={reduced}
                        isSoftwareGl={capabilities.isSoftwareGl}
                        isMobileViewport={capabilities.isMobileViewport}
                        onContextLost={() => setContextLost(true)}
                      />
                    </Suspense>
                  </WebGLErrorBoundary>
                ) : (
                  fallbackHero2D
                )}

                {/* Center attendance readout overlay for Student 3D ring */}
                {member.role === 'student' && show3DHero && (
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span
                      className={`font-mono text-2xl font-extrabold ${
                        projectedPct >= 85
                          ? 'text-emerald-400'
                          : projectedPct >= 80
                            ? 'text-amber-400'
                            : 'text-red-400'
                      }`}
                    >
                      {projectedPct.toFixed(0)}%
                    </span>
                    <span className="font-mono text-[10px] text-[var(--text-muted)] uppercase">
                      standing
                    </span>
                  </div>
                )}
              </div>

              {/* Student Safe Skip-Buffer readout + interactive simulator beside/under the ring */}
              {member.role === 'student' && (
                <div className="mt-2 w-full max-w-[260px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/75 px-3.5 py-2.5 text-center backdrop-blur-sm">
                  <p className="font-mono text-xs font-bold text-emerald-500 dark:text-emerald-400">
                    {att.safeSkipBuffer} {att.safeSkipBuffer === 1 ? 'class' : 'classes'} you can miss
                  </p>
                  <div className="mt-1.5 flex items-center justify-center gap-2">
                    <label htmlFor="skip-sim" className="text-[11px] text-[var(--text-secondary)]">
                      Simulate miss: <span className="font-mono font-bold">{simulatedSkips}</span>
                    </label>
                    <input
                      id="skip-sim"
                      type="range"
                      min={0}
                      max={6}
                      value={simulatedSkips}
                      onChange={(e) => setSimulatedSkips(Number(e.target.value))}
                      className="w-20 accent-emerald-500"
                    />
                  </div>
                </div>
              )}
            </div>

            <p className="mt-2 font-mono text-[11px] tracking-wide text-[var(--text-muted)]">
              {roleTheme.figCaption}
            </p>
          </div>
        </div>
      </motion.section>

      {/* =====================================================================
          2. ROLE-SPECIFIC 4 STAT CARDS (animated counters, rings/sparklines,
             colored top edges, desktop 3D tilt, friendly zero-state hints)
         ===================================================================== */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {member.role === 'teacher' && (
          <>
            <DashboardStatCard
              delay={0.08}
              label="Section Roster"
              value={studentAndCrCount}
              subtitle={`${members.length} total members including instructor`}
              icon={<Users className="h-4 w-4 text-violet-400" />}
              accentColor="#8B5CF6"
              topEdgeGradient="linear-gradient(90deg, #8B5CF6, #22D3EE)"
              zeroHint={{
                message: `Invite your first student · ${classroom.join_code}`,
                actionLabel: copiedCode ? 'Copied' : 'Copy Code',
                onAction: () => void handleCopyJoinCode(),
              }}
            />
            <DashboardStatCard
              delay={0.14}
              label="Notice Read Rate"
              value={avgNoticeReadRate}
              suffix="%"
              subtitle={`${urgentNotices.length} urgent · ${notices.length} posted notices`}
              icon={<CheckCircle2 className="h-4 w-4 text-emerald-400" />}
              accentColor="#34D399"
              topEdgeGradient="linear-gradient(90deg, #34D399, #22D3EE)"
              visual={
                notices.length > 0 ? (
                  <MiniProgressRing value={avgNoticeReadRate} color="#34D399" />
                ) : undefined
              }
              zeroHint={{
                message: 'Post your first notice to track reads',
                actionLabel: 'Post',
                onAction: () => onNavigate('notices'),
              }}
            />
            <DashboardStatCard
              delay={0.2}
              label="Published Routine Slots"
              value={publishedRoutines.length}
              subtitle={
                pendingRoutines.length > 0
                  ? `${pendingRoutines.length} proposal awaiting review`
                  : 'All weekly schedule slots approved'
              }
              icon={<CalendarDays className="h-4 w-4 text-cyan-400" />}
              accentColor="#22D3EE"
              topEdgeGradient="linear-gradient(90deg, #22D3EE, #8B5CF6)"
              visual={
                publishedRoutines.length > 0 ? (
                  <MiniSparkline values={weekdayRoutineCounts} color="#22D3EE" />
                ) : undefined
              }
              zeroHint={{
                message: 'Add your first weekly class slot',
                actionLabel: 'Add Slot',
                onAction: () => onNavigate('routine'),
              }}
            />
            <DashboardStatCard
              delay={0.26}
              label="Governance Policy"
              valueText={classroom.cr_needs_approval ? 'Approval Gated' : 'Auto-publish'}
              subtitle={`AI Hint Mode: ${classroom.ai_hint_mode ? 'On (Socratic)' : 'Off (Direct)'}`}
              icon={<ShieldCheck className="h-4 w-4 text-orange-400" />}
              accentColor="#FF6A2B"
              topEdgeGradient="linear-gradient(90deg, #FF6A2B, #8B5CF6)"
            />
          </>
        )}

        {member.role === 'monitor' && (
          <>
            <DashboardStatCard
              delay={0.08}
              label="Unread Urgent Notices"
              value={unreadUrgentNotices.length}
              subtitle={
                trackedNoticeForCr
                  ? `${crTrackedReadPct}% class read rate · 60% target`
                  : 'No urgent notices active right now'
              }
              icon={<Bell className="h-4 w-4 text-orange-400" />}
              accentColor="#FF6A2B"
              topEdgeGradient="linear-gradient(90deg, #FF6A2B, #8B5CF6)"
              visual={
                <MiniProgressRing
                  value={trackedNoticeForCr ? crTrackedReadPct : 100}
                  color={crTrackedReadPct >= 60 ? '#34D399' : '#FF6A2B'}
                  targetMarkerPct={60}
                />
              }
              zeroHint={{
                message: 'All caught up on urgent alerts',
                actionLabel: 'Broadcast',
                onAction: () => onNavigate('notices'),
              }}
            />
            <DashboardStatCard
              delay={0.14}
              label="Routine Slots"
              value={publishedRoutines.length}
              subtitle={`${routines.length} total slots across the week`}
              icon={<CalendarDays className="h-4 w-4 text-cyan-400" />}
              accentColor="#22D3EE"
              topEdgeGradient="linear-gradient(90deg, #22D3EE, #34D399)"
              visual={
                publishedRoutines.length > 0 ? (
                  <MiniSparkline values={weekdayRoutineCounts} color="#22D3EE" />
                ) : undefined
              }
              zeroHint={{
                message: 'Propose your first timetable slot',
                actionLabel: 'Update',
                onAction: () => onNavigate('routine'),
              }}
            />
            <DashboardStatCard
              delay={0.2}
              label="Active Polls"
              value={activePolls.length}
              subtitle={`${polls.length} total classroom polls`}
              icon={<BarChart3 className="h-4 w-4 text-violet-400" />}
              accentColor="#8B5CF6"
              topEdgeGradient="linear-gradient(90deg, #8B5CF6, #22D3EE)"
              zeroHint={{
                message: 'Start a quick section poll',
                actionLabel: 'Create',
                onAction: () => onNavigate('coursework'),
              }}
            />
            <DashboardStatCard
              delay={0.26}
              label="Pending Approvals"
              value={pendingRoutines.length}
              subtitle={
                classroom.cr_needs_approval
                  ? 'Waiting on teacher review'
                  : 'Auto-publish is enabled'
              }
              icon={<Clock className="h-4 w-4 text-amber-400" />}
              accentColor="#F59E0B"
              topEdgeGradient="linear-gradient(90deg, #F59E0B, #FF6A2B)"
              zeroHint={{
                message: 'No routine edits waiting in queue',
                actionLabel: 'View Grid',
                onAction: () => onNavigate('routine'),
              }}
            />
          </>
        )}

        {member.role === 'student' && (
          <>
            <DashboardStatCard
              delay={0.08}
              label="Attendance Standing"
              value={att.percentage}
              decimals={1}
              suffix="%"
              subtitle={`${att.attended + att.excused} of ${att.total} sessions · Target ≥ 80%`}
              icon={<CheckCircle2 className="h-4 w-4 text-emerald-400" />}
              accentColor="#34D399"
              topEdgeGradient="linear-gradient(90deg, #34D399, #22D3EE)"
              visual={
                <MiniProgressRing
                  value={att.percentage}
                  color={att.percentage >= 85 ? '#34D399' : att.percentage >= 80 ? '#F59E0B' : '#F87171'}
                  targetMarkerPct={80}
                />
              }
            />
            <DashboardStatCard
              delay={0.14}
              label="Safe Skip-Buffer"
              value={att.safeSkipBuffer}
              subtitle={
                att.safeSkipBuffer > 0
                  ? `${att.safeSkipBuffer} classes safe to miss above 80%`
                  : 'Attend upcoming sessions to rebuild buffer'
              }
              icon={<ShieldCheck className="h-4 w-4 text-cyan-400" />}
              accentColor="#22D3EE"
              topEdgeGradient="linear-gradient(90deg, #22D3EE, #8B5CF6)"
              zeroHint={{
                message: 'Attend next class to restore buffer',
                actionLabel: 'Live Room',
                onAction: () => onNavigate('live_class'),
              }}
            />
            <DashboardStatCard
              delay={0.2}
              label="Assignments Due"
              value={pendingAssignments.length}
              subtitle={
                nearestAssignment && nearestCountdown
                  ? `Next: ${nearestAssignment.title} · ${nearestCountdown.label}`
                  : `${assignments.length} total assignments in section`
              }
              icon={<ClipboardList className="h-4 w-4 text-violet-400" />}
              accentColor="#8B5CF6"
              topEdgeGradient="linear-gradient(90deg, #8B5CF6, #FF6A2B)"
              zeroHint={{
                message:
                  assignments.length > 0
                    ? 'Every assignment submitted!'
                    : 'No deadlines assigned yet',
                actionLabel: 'Coursework',
                onAction: () => onNavigate('coursework'),
              }}
            />
            <DashboardStatCard
              delay={0.26}
              label="Unread Notices"
              value={unreadNotices.length}
              subtitle={`${urgentNotices.length} urgent announcements in section`}
              icon={<Bell className="h-4 w-4 text-orange-400" />}
              accentColor="#FF6A2B"
              topEdgeGradient="linear-gradient(90deg, #FF6A2B, #22D3EE)"
              visual={
                noticeReadTrend.length >= 2 ? (
                  <MiniSparkline values={noticeReadTrend} color="#FF6A2B" />
                ) : undefined
              }
              zeroHint={{
                message: 'All notices read — nice work!',
                actionLabel: 'History',
                onAction: () => onNavigate('notices'),
              }}
            />
          </>
        )}
      </section>

      {/* =====================================================================
          3. ROLE-SPECIFIC EXTRA OPERATIONAL CARDS (existing data only)
         ===================================================================== */}

      {/* STUDENT CELEBRATION: All assignments submitted */}
      {member.role === 'student' && allAssignmentsSubmitted && (
        <motion.section
          initial={reduced ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.28 }}
          className="glass-panel relative overflow-hidden rounded-3xl border-emerald-500/35 p-4 sm:p-5"
        >
          <CornerTicks color="rgba(52, 211, 153, 0.45)" />
          <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
            <div className="flex items-center gap-4">
              <BandiMascot pose="jump" size="sm" />
              <div>
                <p className="font-mono text-[11px] font-bold tracking-wider text-emerald-500 uppercase">
                  All Caught Up
                </p>
                <p className="mt-0.5 text-sm font-bold text-[var(--text-primary)]">
                  Every assignment in {classroom.course_code} is submitted!
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  Review your Mistake Vault or explore interactive slides to stay ahead.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('coursework')}
              className="btn-tactile inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/12 px-4 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
            >
              <span>View Gradebook</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </motion.section>
      )}

      {/* TEACHER EXTRA ROW: Pending CR Approvals + Confusion Hotspot Preview */}
      {member.role === 'teacher' && (pendingRoutines.length > 0 || topHotspots.length > 0 || files.length > 0) && (
        <motion.section
          initial={reduced ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.3 }}
          className="grid grid-cols-1 gap-6 lg:grid-cols-12"
        >
          {pendingRoutines.length > 0 && (
            <div className="glass-panel relative overflow-hidden rounded-3xl p-4 sm:p-6 lg:col-span-7">
              <CornerTicks color="rgba(245, 158, 11, 0.45)" />
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[var(--text-primary)]">
                    Needs Your Approval
                  </h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    Pending CR routine proposals for {classroom.course_code}
                  </p>
                </div>
                <span className="rounded-full bg-amber-500/15 px-2.5 py-1 font-mono text-xs font-bold text-amber-600 dark:text-amber-300">
                  {pendingRoutines.length} pending
                </span>
              </div>

              <div className="mt-4 space-y-2.5">
                {pendingRoutines.slice(0, 4).map((slot) => {
                  const busy = resolvingRoutineId === slot.routine_id;
                  return (
                    <div
                      key={slot.routine_id}
                      className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3.5 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-bold text-[var(--text-primary)]">{slot.day_of_week}</span>
                          <span className="font-mono text-cyan-600 dark:text-cyan-300">
                            {slot.start_time}–{slot.end_time}
                          </span>
                          <span className="font-mono text-[var(--text-muted)]">Room {slot.room_no}</span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                          {slot.topic_label} · Proposed by {slot.updated_by_name ?? 'CR'}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRoutineDecision(slot.routine_id, 'approve')}
                          className="btn-tactile inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-500/25 disabled:opacity-50 dark:text-emerald-300"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRoutineDecision(slot.routine_id, 'reject')}
                          className="btn-tactile inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-500/20 disabled:opacity-50 dark:text-red-400"
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>Reject</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Confusion Hotspot Preview linking to Heatmap / Slides */}
          <div
            className={`glass-panel relative overflow-hidden rounded-3xl p-4 sm:p-6 ${
              pendingRoutines.length > 0 ? 'lg:col-span-5' : 'lg:col-span-12'
            }`}
          >
            <CornerTicks color="rgba(255, 106, 43, 0.42)" />
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Flame className="h-4 w-4 text-orange-400" />
                <div>
                  <h2 className="text-base font-bold text-[var(--text-primary)]">
                    Confusion Hotspots
                  </h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    Top muddiest points & live confusion signals
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('files')}
                className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-cyan-600 hover:underline dark:text-cyan-300"
              >
                <span>Open Heatmap</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {topHotspots.length === 0 ? (
              <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)]/60 p-4">
                <p className="text-xs text-[var(--text-secondary)]">
                  {totalLiveConfusion > 0
                    ? `${totalLiveConfusion} live confusion signals recorded. Open Slides & Heatmap to inspect slide-by-slide engagement.`
                    : `No confusion spikes flagged across ${files.length} slide deck${files.length === 1 ? '' : 's'} yet.`}
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('files')}
                  className="shrink-0 rounded-xl bg-[var(--bg-surface-muted)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)]"
                >
                  Inspect Slides
                </button>
              </div>
            ) : (
              <div className="mt-4 space-y-2.5">
                {topHotspots.map((point) => (
                  <button
                    key={point.doubt_id}
                    type="button"
                    onClick={() => onNavigate('files')}
                    className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-3.5 py-2.5 text-left transition-transform hover:-translate-y-0.5 hover:border-orange-400/40"
                  >
                    <p className="min-w-0 flex-1 truncate text-xs font-semibold text-[var(--text-primary)]">
                      {point.topic_note}
                    </p>
                    <span className="shrink-0 rounded-full bg-orange-500/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-orange-500 dark:text-orange-300">
                      {point.upvote_count} votes
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </motion.section>
      )}

      {/* CR EXTRA ROW: "Who has not read it" Avatar Row + Next Class Live Countdown */}
      {member.role === 'monitor' && (
        <motion.section
          initial={reduced ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.3 }}
          className="grid grid-cols-1 gap-6 lg:grid-cols-12"
        >
          {/* Who Has Not Read It */}
          <div className="glass-panel relative overflow-hidden rounded-3xl p-4 sm:p-6 lg:col-span-7">
            <CornerTicks color="rgba(34, 211, 238, 0.42)" />
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  Who Has Not Read It
                </h2>
                <p className="truncate text-xs text-[var(--text-muted)]">
                  {trackedNoticeForCr
                    ? `Tracking: "${trackedNoticeForCr.title}"`
                    : 'No notice posted yet to track receipts'}
                </p>
              </div>
              {trackedNoticeForCr && (
                <span className="shrink-0 rounded-full bg-cyan-500/15 px-2.5 py-1 font-mono text-xs font-bold text-cyan-600 dark:text-cyan-300">
                  {unreadMembersForCr.length} unread
                </span>
              )}
            </div>

            {!trackedNoticeForCr ? (
              <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)]/60 p-4">
                <p className="text-xs text-[var(--text-secondary)]">
                  Post an announcement to monitor real-time read receipts per student.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('notices')}
                  className="shrink-0 rounded-xl bg-[var(--bg-surface-muted)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)]"
                >
                  Post Notice
                </button>
              </div>
            ) : unreadMembersForCr.length === 0 ? (
              <div className="mt-4 flex items-center gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>100% of students have acknowledged this notice!</span>
              </div>
            ) : (
              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                {unreadMembersForCr.slice(0, 8).map((m) => (
                  <div
                    key={m.member_id}
                    className="inline-flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/75 py-1.5 pl-1.5 pr-3"
                  >
                    <UserAvatarArt name={m.full_name} role={m.role} size="xs" />
                    <span className="max-w-[110px] truncate text-xs font-semibold text-[var(--text-primary)]">
                      {m.full_name}
                    </span>
                  </div>
                ))}
                {unreadMembersForCr.length > 8 && (
                  <span className="font-mono text-xs font-semibold text-[var(--text-muted)]">
                    +{unreadMembersForCr.length - 8} more
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Next Class Live Countdown */}
          <div className="glass-panel relative overflow-hidden rounded-3xl p-4 sm:p-6 lg:col-span-5">
            <CornerTicks color="rgba(139, 92, 246, 0.42)" />
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[var(--text-primary)]">Next Class</h2>
              {nextClass && (
                <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/15 px-2.5 py-0.5 font-mono text-xs font-bold text-cyan-600 dark:text-cyan-300">
                  <Radio className="h-3 w-3" />
                  <span>{nextClass.countdown}</span>
                </span>
              )}
            </div>
            {nextClass ? (
              <div className="mt-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/75 p-4">
                <p className="font-mono text-xs font-semibold text-violet-500 dark:text-violet-300">
                  {nextClass.slot.day_of_week} · {nextClass.slot.start_time}–{nextClass.slot.end_time}
                </p>
                <p className="mt-1 text-sm font-bold text-[var(--text-primary)]">
                  {nextClass.slot.topic_label}
                </p>
                <p className="mt-1 font-mono text-xs text-[var(--text-secondary)]">
                  Room {nextClass.slot.room_no}
                </p>
              </div>
            ) : (
              <div className="mt-4 rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)]/60 p-4 text-xs text-[var(--text-secondary)]">
                No published routine slots yet. Add a slot to see live class countdowns.
              </div>
            )}
          </div>
        </motion.section>
      )}

      {/* STUDENT EXTRA ROW: Next Class + Due Soon + Weak Topics Preview */}
      {member.role === 'student' && (
        <motion.section
          initial={reduced ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.3 }}
          className="grid grid-cols-1 gap-6 lg:grid-cols-12"
        >
          {/* Next Class */}
          <div className="glass-panel relative overflow-hidden rounded-3xl p-4 sm:p-5 lg:col-span-4">
            <CornerTicks color="rgba(52, 211, 153, 0.42)" />
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[var(--text-primary)]">Next Class</h2>
              {nextClass && (
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-emerald-600 dark:text-emerald-300">
                  {nextClass.countdown}
                </span>
              )}
            </div>
            {nextClass ? (
              <div className="mt-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3.5">
                <p className="font-mono text-xs font-semibold text-cyan-600 dark:text-cyan-300">
                  {nextClass.slot.day_of_week} · {nextClass.slot.start_time}–{nextClass.slot.end_time}
                </p>
                <p className="mt-1 text-sm font-bold text-[var(--text-primary)]">
                  {nextClass.slot.topic_label}
                </p>
                <p className="mt-1 font-mono text-xs text-[var(--text-muted)]">
                  Room {nextClass.slot.room_no}
                </p>
              </div>
            ) : (
              <p className="mt-3 text-xs text-[var(--text-muted)]">
                No upcoming published class slots scheduled yet.
              </p>
            )}
          </div>

          {/* Due Soon List with Colored Urgency Chips */}
          <div className="glass-panel relative overflow-hidden rounded-3xl p-4 sm:p-5 lg:col-span-4">
            <CornerTicks color="rgba(139, 92, 246, 0.42)" />
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[var(--text-primary)]">Due Soon</h2>
              <button
                type="button"
                onClick={() => onNavigate('coursework')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-600 hover:underline dark:text-cyan-300"
              >
                <span>All</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
            {pendingAssignments.length === 0 ? (
              <p className="mt-3 text-xs text-[var(--text-secondary)]">
                {assignments.length > 0
                  ? 'No pending assignments — every deadline is completed.'
                  : 'No assignments posted in this section yet.'}
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {pendingAssignments.slice(0, 3).map((assign) => {
                  const cd = formatDeadlineCountdown(assign.due_at, nowMs);
                  const chipStyle =
                    cd.urgency === 'overdue'
                      ? 'bg-red-500/15 text-red-500'
                      : cd.urgency === 'urgent'
                        ? 'bg-orange-500/15 text-orange-500'
                        : cd.urgency === 'soon'
                          ? 'bg-amber-500/15 text-amber-500'
                          : 'bg-cyan-500/15 text-cyan-500';
                  return (
                    <button
                      key={assign.assign_id}
                      type="button"
                      onClick={() => onNavigate('coursework')}
                      className="flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-3 py-2 text-left transition-transform hover:-translate-y-0.5"
                    >
                      <span className="min-w-0 flex-1 truncate text-xs font-semibold text-[var(--text-primary)]">
                        {assign.title}
                      </span>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${chipStyle}`}>
                        {cd.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Weak Topics Preview linking to Mistake Vault */}
          <div className="glass-panel relative overflow-hidden rounded-3xl p-4 sm:p-5 lg:col-span-4">
            <CornerTicks color="rgba(255, 106, 43, 0.42)" />
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[var(--text-primary)]">Weak Topics</h2>
              <button
                type="button"
                onClick={() => onNavigate('coursework')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-orange-500 hover:underline dark:text-orange-300"
              >
                <span>Mistake Vault</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
            {myMistakes.length === 0 ? (
              <p className="mt-3 text-xs text-[var(--text-secondary)]">
                Log tricky concepts in your Mistake Vault to drill them before exams.
              </p>
            ) : (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {myMistakes.slice(0, 5).map((entry) => (
                  <button
                    key={entry.mistake_id}
                    type="button"
                    onClick={() => onNavigate('coursework')}
                    className="inline-flex items-center gap-1.5 rounded-full border border-orange-400/35 bg-orange-500/12 px-2.5 py-1 text-[11px] font-semibold text-orange-700 transition-colors hover:bg-orange-500/20 dark:text-orange-300"
                  >
                    <AlertTriangle className="h-3 w-3 shrink-0" />
                    <span className="max-w-[140px] truncate">{entry.concept_tag}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </motion.section>
      )}

      {/* =====================================================================
          4. TWO-COLUMN CONTENT AREA: Recent Notices + Weekly Routine
         ===================================================================== */}
      <motion.section
        initial={reduced ? false : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.46, delay: 0.34, ease: [0.16, 1, 0.3, 1] }}
        className="grid grid-cols-1 gap-6 lg:grid-cols-12"
      >
        {/* Recent Notices */}
        <div className="glass-panel relative overflow-hidden rounded-3xl p-4 transition-transform duration-200 hover:-translate-y-0.5 sm:p-6 lg:col-span-7">
          <CornerTicks />
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">Recent Notices</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Live read receipts & urgent broadcasts
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('notices')}
              className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-cyan-600 hover:underline dark:text-cyan-300"
            >
              <span>All Notices</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-5 divide-y divide-[var(--border-subtle)]">
            {notices.length === 0 ? (
              <div className="flex flex-col items-center py-6 text-center">
                <div className="flex items-end justify-center gap-1">
                  <EmptyStateIllustration variant="notices" className="w-36" />
                  <BandiMascot pose="sleepy" size="sm" className="-ml-4" />
                </div>
                <p className="mt-2 text-sm font-semibold text-[var(--text-secondary)]">
                  Quiet board — no notices posted in this section yet.
                </p>
                {member.role !== 'student' && (
                  <button
                    type="button"
                    onClick={() => onNavigate('notices')}
                    className="btn-tactile mt-3 inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-violet-400/40 bg-violet-500/15 px-5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-violet-500/25"
                  >
                    <Bell className="h-3.5 w-3.5 text-violet-400" />
                    <span>Post First Notice</span>
                  </button>
                )}
              </div>
            ) : (
              notices.slice(0, 4).map((notice, idx) => {
                const isRead = notice.read_member_ids.includes(member.member_id);
                const readPct =
                  members.length > 0
                    ? Math.round((notice.read_member_ids.length / members.length) * 100)
                    : 0;
                const isNewlyArrived = highlightedNoticeId === notice.notice_id;

                return (
                  <motion.article
                    key={notice.notice_id}
                    initial={
                      reduced
                        ? false
                        : isNewlyArrived
                          ? { opacity: 0, y: -14, scale: 0.98 }
                          : { opacity: 0, y: 10 }
                    }
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{
                      duration: 0.34,
                      delay: isNewlyArrived ? 0 : Math.min(0.24, idx * 0.055),
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    className={`rounded-2xl py-4 transition-colors first:pt-0 last:pb-0 ${
                      isNewlyArrived ? 'bg-cyan-500/10 px-3 ring-1 ring-cyan-400/40' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          {!isRead && (
                            <span
                              aria-label="Unread"
                              className="h-2 w-2 shrink-0 rounded-full bg-cyan-400 shadow-[0_0_8px_#22D3EE]"
                            />
                          )}
                          {notice.is_urgent && (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-bold text-red-600 dark:text-red-400 ${
                                reduced ? '' : 'animate-pulse'
                              }`}
                            >
                              Urgent
                            </span>
                          )}
                          <span className="font-medium text-[var(--text-secondary)]">
                            {notice.author_name ?? 'Staff'}
                          </span>
                          <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                          <span className="font-mono text-[11px] text-[var(--text-muted)]">
                            {formatRelativeTime(notice.created_at)}
                          </span>
                        </div>
                        <h3 className="mt-1 text-sm font-bold text-[var(--text-primary)]">
                          {notice.title}
                        </h3>
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                          {notice.body}
                        </p>
                      </div>

                      {!isRead ? (
                        <button
                          type="button"
                          onClick={() => {
                            void markNoticeRead(notice.notice_id);
                            showToast({ variant: 'success', title: 'Notice marked as read' });
                          }}
                          className="btn-tactile min-h-[40px] shrink-0 whitespace-nowrap rounded-full border border-cyan-500/40 bg-cyan-500/10 px-3.5 py-1.5 text-xs font-semibold text-cyan-700 transition-colors hover:bg-cyan-500/20 dark:text-cyan-300"
                        >
                          Mark Read
                        </button>
                      ) : (
                        <span className="shrink-0 font-mono text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                          {member.role === 'student' ? 'Read' : `${readPct}% read`}
                        </span>
                      )}
                    </div>
                  </motion.article>
                );
              })
            )}
          </div>
        </div>

        {/* Weekly Routine Snapshot */}
        <div className="glass-panel relative overflow-hidden rounded-3xl p-4 transition-transform duration-200 hover:-translate-y-0.5 sm:p-6 lg:col-span-5">
          <CornerTicks />
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">Weekly Routine</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Published slots & pending room swaps
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('routine')}
              className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-cyan-600 hover:underline dark:text-cyan-300"
            >
              <span>Full Grid</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-5 divide-y divide-[var(--border-subtle)]">
            {routines.length === 0 ? (
              <div className="flex flex-col items-center py-6 text-center">
                <div className="flex items-end justify-center gap-1">
                  <EmptyStateIllustration variant="routine" className="w-36" />
                  <BandiMascot pose="sleepy" size="sm" className="-ml-4" />
                </div>
                <p className="mt-2 text-sm font-semibold text-[var(--text-secondary)]">
                  No routine slots configured yet.
                </p>
                {member.role !== 'student' && (
                  <button
                    type="button"
                    onClick={() => onNavigate('routine')}
                    className="btn-tactile mt-3 inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-cyan-400/40 bg-cyan-500/15 px-5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-cyan-500/25"
                  >
                    <CalendarDays className="h-3.5 w-3.5 text-cyan-400" />
                    <span>Add First Slot</span>
                  </button>
                )}
              </div>
            ) : (
              routines.slice(0, 5).map((slot, idx) => (
                <motion.div
                  key={slot.routine_id}
                  initial={reduced ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: Math.min(0.24, idx * 0.05) }}
                  className="flex items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-bold text-[var(--text-primary)]">{slot.day_of_week}</span>
                      <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                      <span className="font-mono text-[var(--text-secondary)]">
                        {slot.start_time}
                        {slot.end_time ? `–${slot.end_time}` : ''}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                      {slot.topic_label} · Room <span className="font-mono font-semibold">{slot.room_no}</span>
                    </p>
                  </div>

                  {slot.status === 'pending_approval' ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-600 dark:text-amber-300">
                      <Clock className="h-3 w-3" />
                      <span>Pending</span>
                    </span>
                  ) : (
                    <span className="shrink-0 rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-300">
                      Published
                    </span>
                  )}
                </motion.div>
              ))
            )}
          </div>
        </div>
      </motion.section>

      {/* =====================================================================
          5. HORIZONTAL ACTIVITY TIMELINE STRIP (auto-hidden when empty)
         ===================================================================== */}
      <ActivityTimelineStrip
        notices={notices}
        files={files}
        routines={routines}
        onNavigate={(r) => onNavigate(r)}
      />
    </div>
  );
}
