import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  Calculator,
  Check,
  CheckCircle2,
  Clock,
  FileCheck2,
  Hand,
  HelpCircle,
  Loader2,
  Lock,
  Mic,
  MicOff,
  Play,
  Radio,
  Share2,
  ShieldAlert,
  Sparkles,
  Square,
  Unlock,
  Users,
  Video,
  VideoOff,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { useToast } from '../context/ToastContext';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { AttendanceStatus, DayOfWeek, RoutineSlot } from '../types/academic';
import { WebGLErrorBoundary } from '../components/three/WebGLErrorBoundary';
import { PageHeader } from '../components/ui/PageHeader';
import { PageEmptyState, PageSkeleton } from '../components/ui/PageStates';
import { BandiMascot } from '../components/mascot/BandiMascot';
import { UserAvatarArt } from '../components/art';
import { CornerTicks } from '../components/dashboard/DashboardWidgets';
import { VirtualClassroom2DFallback } from '../components/live/VirtualClassroom2DFallback';
import type { VirtualSeatOccupant } from '../components/live/VirtualClassroom3D';
import { SafeSkipCalculatorPanel } from '../components/live/SafeSkipCalculatorPanel';
import { TeacherAtRiskRadarPanel } from '../components/live/TeacherAtRiskRadarPanel';

const VirtualClassroom3D = lazy(() => import('../components/live/VirtualClassroom3D'));

const DAY_TO_INDEX: Record<DayOfWeek, number> = {
  Sunday: 0,
  Monday: 1,
  Tuesday: 2,
  Wednesday: 3,
  Thursday: 4,
  Friday: 5,
  Saturday: 6,
};

function computeNextClassCountdown(routines: RoutineSlot[], nowMs: number) {
  const published = routines.filter((r) => r.status === 'published');
  if (published.length === 0) return null;
  const now = new Date(nowMs);
  const currentDay = now.getDay();
  let best: { slot: RoutineSlot; diffMs: number } | null = null;

  for (const slot of published) {
    const targetDay = DAY_TO_INDEX[slot.day_of_week];
    if (targetDay === undefined) continue;
    const [hhRaw, mmRaw] = (slot.start_time || '09:00').split(':');
    const hh = Number(hhRaw) || 9;
    const mm = Number(mmRaw) || 0;
    const dayOffset = (targetDay - currentDay + 7) % 7;
    const candidate = new Date(now);
    candidate.setDate(now.getDate() + dayOffset);
    candidate.setHours(hh, mm, 0, 0);
    if (candidate.getTime() <= nowMs) {
      candidate.setDate(candidate.getDate() + 7);
    }
    const diffMs = candidate.getTime() - nowMs;
    if (!best || diffMs < best.diffMs) {
      best = { slot, diffMs };
    }
  }
  if (!best) return null;
  const totalSec = Math.max(0, Math.floor(best.diffMs / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    slot: best.slot,
    hms: `${pad(hrs)}:${pad(mins)}:${pad(secs)}`,
  };
}

type LiveTab = 'live_room' | 'calculator' | 'radar';

export function LiveClassPage() {
  const {
    user,
    activeMembership,
    snapshot,
    snapshotLoading,
    refreshActiveClassroom,
    startLiveSession,
    setLiveSessionLock,
    endLiveSession,
    recordAttendance,
    toggleSessionConfused,
    generatePostClassNotes,
    approvePostClassNotes,
  } = useAuth();
  const {
    theme,
    canRender3D,
    capabilities,
    isLowDataOverride,
    setLowDataOverride,
  } = usePreferences();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<LiveTab>('live_room');
  const [joinedJitsi, setJoinedJitsi] = useState(false);
  const [jitsiPausedForBandwidth, setJitsiPausedForBandwidth] = useState(false);
  const [micMuted, setMicMuted] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [contextLost3D, setContextLost3D] = useState(false);

  // Action loading states
  const [startingSession, setStartingSession] = useState(false);
  const [togglingLock, setTogglingLock] = useState(false);
  const [endingSession, setEndingSession] = useState(false);
  const [loggingJoin, setLoggingJoin] = useState(false);
  const [togglingConfused, setTogglingConfused] = useState(false);
  const [updatingMemberId, setUpdatingMemberId] = useState<string | null>(null);

  // Post-class AI Notes state
  const [highlightsInput, setHighlightsInput] = useState('');
  const [notesDraft, setNotesDraft] = useState('');
  const [publishNotesNotice, setPublishNotesNotice] = useState(true);
  const [generatingNotes, setGeneratingNotes] = useState(false);
  const [approvingNotes, setApprovingNotes] = useState(false);

  // Track recent joins for avatar wave animation (memberId -> waveUntilMs)
  const [waveMap, setWaveMap] = useState<Record<string, number>>({});

  const classroom = activeMembership?.classroom;
  const member = activeMembership?.member;
  const isTeacher = member?.role === 'teacher';

  const members = snapshot?.members ?? [];
  const liveSessions = snapshot?.liveSessions ?? [];
  const attendanceLogs = snapshot?.attendanceLogs ?? [];
  const confusedSignals = snapshot?.confusedSignals ?? [];

  const activeSession = useMemo(
    () => liveSessions.find((s) => !s.ended_at) ?? null,
    [liveSessions],
  );
  const latestSession = activeSession ?? liveSessions[0] ?? null;

  // Reset room state when switching sections
  useEffect(() => {
    setJoinedJitsi(false);
    setJitsiPausedForBandwidth(false);
    setActiveTab('live_room');
  }, [classroom?.class_id]);

  // Live 1-second tick for offline "starts in HH:MM:SS" countdown
  useEffect(() => {
    if (activeSession) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [activeSession]);

  // Sync teacher editable draft when latestSession changes
  useEffect(() => {
    setNotesDraft(latestSession?.ai_auto_notes ?? '');
  }, [latestSession?.session_id, latestSession?.ai_auto_notes]);

  // Trigger a welcome wave when active session loads for already-present members
  useEffect(() => {
    if (!activeSession) return;
    const presentIds = attendanceLogs
      .filter((l) => l.session_id === activeSession.session_id && l.status === 'present')
      .map((l) => l.member_id);
    if (presentIds.length === 0) return;
    const until = Date.now() + 4500;
    setWaveMap((prev) => {
      const next = { ...prev };
      for (const id of presentIds) {
        if (!next[id]) next[id] = until;
      }
      return next;
    });
  }, [activeSession?.session_id]);

  // Live Supabase Realtime subscription for live_sessions, attendance_logs, and confused signals
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || user?.isPreviewUser || !classroom?.class_id) {
      return;
    }
    const client = supabase;
    const channel = client
      .channel(`live-class-${classroom.class_id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'live_sessions',
          filter: `class_id=eq.${classroom.class_id}`,
        },
        () => {
          void refreshActiveClassroom();
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'attendance_logs',
        },
        (payload) => {
          const newMemberId = (payload.new as { member_id?: string } | null)?.member_id;
          if (newMemberId) {
            setWaveMap((prev) => ({ ...prev, [newMemberId]: Date.now() + 5500 }));
          }
          void refreshActiveClassroom();
        },
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'live_session_confused_signals',
        },
        () => {
          void refreshActiveClassroom();
        },
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [classroom?.class_id, user?.isPreviewUser, refreshActiveClassroom]);

  // Build Virtual Classroom seat occupants (strict privacy: isConfusedForTeacher ONLY true when isTeacher)
  const seatOccupants = useMemo<VirtualSeatOccupant[]>(() => {
    const learners = members.filter((m) => m.role !== 'teacher');
    const targetSessionId = activeSession?.session_id ?? latestSession?.session_id;
    const logMap = new Map<string, AttendanceStatus>();
    const confusedSet = new Set<string>();

    if (targetSessionId) {
      for (const log of attendanceLogs) {
        if (log.session_id === targetSessionId) {
          logMap.set(log.member_id, log.status);
        }
      }
      if (isTeacher) {
        for (const sig of confusedSignals) {
          if (sig.session_id === targetSessionId) {
            confusedSet.add(sig.member_id);
          }
        }
      }
    }

    return learners.map((m) => ({
      member: m,
      status: logMap.get(m.member_id) ?? 'absent',
      isConfusedForTeacher: isTeacher && confusedSet.has(m.member_id),
      waveUntilMs: waveMap[m.member_id] ?? 0,
    }));
  }, [members, activeSession, latestSession, attendanceLogs, confusedSignals, isTeacher, waveMap]);

  if (!activeMembership || !classroom || !member) {
    return (
      <PageEmptyState
        illustration="live_class"
        title="No classroom selected"
        description="Select or join a classroom to enter Live Classrooms and Attendance tools."
      />
    );
  }

  if (snapshotLoading && !snapshot) {
    return <PageSkeleton variant="live" />;
  }

  if (!snapshot) return null;

  const myActiveLog = activeSession
    ? attendanceLogs.find(
        (l) => l.session_id === activeSession.session_id && l.member_id === member.member_id,
      )
    : null;
  const amIPresent = myActiveLog?.status === 'present';
  const amIConfused = activeSession
    ? confusedSignals.some(
        (c) => c.session_id === activeSession.session_id && c.member_id === member.member_id,
      )
    : false;

  const jitsiEmbedUrl = activeSession
    ? `https://meet.jit.si/${encodeURIComponent(activeSession.room_slug)}#userInfo.displayName=${encodeURIComponent(
        member.full_name,
      )}&config.prejoinPageEnabled=false&config.startWithAudioMuted=true&config.startWithVideoMuted=${
        capabilities.isLowDataMode ? 'true' : 'false'
      }&config.startAudioOnly=${capabilities.isLowDataMode ? 'true' : 'false'}`
    : '';

  const handleStartLive = async () => {
    setStartingSession(true);
    try {
      const created = await startLiveSession();
      setJoinedJitsi(true);
      setJitsiPausedForBandwidth(false);
      showToast({
        variant: 'success',
        title: 'Live classroom started',
        description: `Room ${created.room_slug} is now open for automatic roll-call.`,
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not start live class',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setStartingSession(false);
    }
  };

  const handleToggleLock = async () => {
    if (!activeSession || togglingLock) return;
    setTogglingLock(true);
    const nextLocked = !activeSession.is_locked;
    try {
      await setLiveSessionLock(activeSession.session_id, nextLocked);
      showToast({
        variant: 'info',
        title: nextLocked ? 'Attendance locked' : 'Attendance unlocked',
        description: nextLocked
          ? 'PostgreSQL trigger now blocks late student self check-ins.'
          : 'Students can check into roll-call again.',
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Lock update failed',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setTogglingLock(false);
    }
  };

  const handleEndLive = async () => {
    if (!activeSession || endingSession) return;
    setEndingSession(true);
    try {
      await endLiveSession(activeSession.session_id);
      setJoinedJitsi(false);
      showToast({
        variant: 'success',
        title: 'Live session ended',
        description: 'Attendance is locked. You can now generate and approve post-class AI notes.',
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not end session',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setEndingSession(false);
    }
  };

  const handleJoinAndRollCall = async () => {
    if (!activeSession || loggingJoin) return;
    setLoggingJoin(true);
    try {
      if (!activeSession.is_locked || isTeacher) {
        await recordAttendance(activeSession.session_id, member.member_id, 'present');
        setWaveMap((prev) => ({ ...prev, [member.member_id]: Date.now() + 6000 }));
        showToast({
          variant: 'success',
          title: 'Joined live class · Roll-call recorded',
          description: 'Marked present in attendance_logs.',
        });
      } else {
        showToast({
          variant: 'info',
          title: 'Joined live stream (attendance locked)',
          description: 'Ask your instructor to update your roll-call status manually.',
        });
      }
      setJoinedJitsi(true);
      setJitsiPausedForBandwidth(false);
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Roll-call check-in blocked',
        description: err instanceof Error ? err.message : undefined,
      });
      // Still allow joining the Jitsi audio/video feed even if roll-call is locked
      setJoinedJitsi(true);
    } finally {
      setLoggingJoin(false);
    }
  };

  const handleToggleConfused = async () => {
    if (!activeSession || togglingConfused) return;
    setTogglingConfused(true);
    try {
      const res = await toggleSessionConfused(activeSession.session_id);
      showToast({
        variant: res.isConfused ? 'info' : 'success',
        title: res.isConfused
          ? 'Anonymous confusion signal sent'
          : 'Confusion signal cleared',
        description: res.isConfused
          ? 'Only your instructor sees the "?" indicator on the 3D classroom view.'
          : undefined,
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not send confusion signal',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setTogglingConfused(false);
    }
  };

  const handleTeacherMarkStatus = async (targetMemberId: string, status: AttendanceStatus) => {
    if (!latestSession || updatingMemberId) return;
    setUpdatingMemberId(targetMemberId);
    try {
      await recordAttendance(latestSession.session_id, targetMemberId, status);
      if (status === 'present') {
        setWaveMap((prev) => ({ ...prev, [targetMemberId]: Date.now() + 5500 }));
      }
      showToast({ variant: 'success', title: `Marked ${status}` });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Attendance update failed',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setUpdatingMemberId(null);
    }
  };

  const handleGenerateNotes = async () => {
    if (!latestSession || generatingNotes) return;
    setGeneratingNotes(true);
    try {
      const res = await generatePostClassNotes(latestSession.session_id, highlightsInput);
      setNotesDraft(res.notes);
      showToast({
        variant: 'success',
        title: 'Post-class AI notes drafted',
        description: res.fallback
          ? 'Draft saved (deploy live-class-actions Edge Function for live LLM generation). Review and approve to publish.'
          : 'Review, edit if needed, and click Approve to release to students.',
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not generate notes',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setGeneratingNotes(false);
    }
  };

  const handleApproveNotes = async () => {
    if (!latestSession || !notesDraft.trim() || approvingNotes) return;
    setApprovingNotes(true);
    try {
      await approvePostClassNotes(latestSession.session_id, notesDraft, publishNotesNotice);
      showToast({
        variant: 'success',
        title: 'Post-class notes approved & published',
        description: publishNotesNotice
          ? 'Visible to all students in Live Class and posted to Notices.'
          : 'Visible to all students inside Live Class.',
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not approve notes',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setApprovingNotes(false);
    }
  };

  const show3DClassroom = canRender3D && !contextLost3D && !capabilities.isLowDataMode;
  const virtualClassroomFallback = (
    <VirtualClassroom2DFallback
      occupants={seatOccupants}
      viewerRole={member.role}
      courseCode={classroom.course_code}
    />
  );

  const nextClassCountdown = computeNextClassCountdown(snapshot.routines, nowMs);
  const confusionRatio = Math.min(
    100,
    activeSession && seatOccupants.length > 0
      ? Math.round((activeSession.confusion_count / Math.max(1, seatOccupants.length)) * 100)
      : 0,
  );

  const handleToggleLowData = () => {
    const next = !isLowDataOverride;
    setLowDataOverride(next);
    showToast({
      variant: 'info',
      title: next ? 'Low-Data Mode enabled' : 'Standard HD Mode restored',
      description: next
        ? 'Jitsi set to audio-only and 3D views switched to 2D.'
        : 'Full video and 3D classroom scenes enabled.',
    });
  };

  const handleCopyRoomShare = async () => {
    const slug = activeSession?.room_slug ?? `${classroom.course_code}-${classroom.join_code}`;
    try {
      await navigator.clipboard.writeText(
        activeSession ? `https://meet.jit.si/${activeSession.room_slug}` : slug,
      );
      showToast({
        variant: 'success',
        title: activeSession ? 'Live room link copied' : 'Section room code copied',
        description: slug,
      });
    } catch {
      showToast({ variant: 'info', title: `Room: ${slug}` });
    }
  };

  const liveTabs: Array<{
    id: LiveTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
  }> = [
    { id: 'live_room', label: 'Live Room & 3D Classroom', icon: Video, visible: true },
    { id: 'calculator', label: 'Safe Skip-Buffer Calculator', icon: Calculator, visible: true },
    { id: 'radar', label: 'Teacher At-Risk Radar', icon: ShieldAlert, visible: isTeacher },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        variant="live_class"
        monoLabel="// live class"
        title={classroom.section_name}
        accentWord="Live"
        description="Embedded live lecture stage, automatic roll-call, anonymous confusion telemetry, and interactive 3D desk presence."
        figCaption="fig. 02 · live class"
        meta={
          <>
            <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
            <span className="font-mono font-semibold text-[var(--text-secondary)]">
              {classroom.course_code}
            </span>
            {activeSession && (
              <>
                <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-rose-600 dark:text-rose-300">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-500" />
                  <span>LIVE NOW</span>
                </span>
              </>
            )}
          </>
        }
        actions={
          <>
            {isTeacher && !activeSession && (
              <button
                type="button"
                disabled={startingSession}
                onClick={() => void handleStartLive()}
                className="primary-gradient-btn btn-tactile inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-full px-5 text-xs font-semibold disabled:opacity-50"
              >
                {startingSession ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
                <span>Start Live Class</span>
              </button>
            )}

            {isTeacher && activeSession && (
              <>
                <button
                  type="button"
                  disabled={togglingLock}
                  onClick={() => void handleToggleLock()}
                  className={`btn-tactile inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-xs font-semibold transition-colors ${
                    activeSession.is_locked
                      ? 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      : 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-amber-500/50'
                  }`}
                >
                  {activeSession.is_locked ? (
                    <>
                      <Unlock className="h-3.5 w-3.5" />
                      <span>Unlock Attendance</span>
                    </>
                  ) : (
                    <>
                      <Lock className="h-3.5 w-3.5" />
                      <span>Lock Attendance</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={endingSession}
                  onClick={() => void handleEndLive()}
                  className="btn-tactile inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-full border border-red-500/45 bg-red-500/12 px-4 text-xs font-semibold text-red-600 transition-colors hover:bg-red-500/20 dark:text-red-300 disabled:opacity-50"
                >
                  {endingSession ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Square className="h-3.5 w-3.5" />
                  )}
                  <span>End Session</span>
                </button>
              </>
            )}

            <button
              type="button"
              aria-pressed={capabilities.isLowDataMode}
              onClick={handleToggleLowData}
              className={`btn-tactile inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-xs font-semibold transition-colors ${
                capabilities.isLowDataMode
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  : 'border-[var(--border-strong)] bg-[var(--bg-surface)]/80 text-[var(--text-primary)] hover:border-orange-500/50'
              }`}
            >
              <WifiOff className="h-3.5 w-3.5" />
              <span>Low-Data: {capabilities.isLowDataMode ? 'On' : 'Off'}</span>
            </button>
          </>
        }
        footer={
          <div className="no-scrollbar flex flex-nowrap items-center gap-1 overflow-x-auto sm:flex-wrap">
            {liveTabs
              .filter((t) => t.visible)
              .map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative inline-flex min-h-[44px] shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'text-orange-600 dark:text-orange-300'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]/60 hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{tab.label}</span>
                    {active && (
                      <motion.span
                        layoutId={capabilities.prefersReducedMotion ? undefined : 'liveClassEditorTab'}
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-x-2 bottom-0 h-[2.5px] rounded-full bg-gradient-to-r from-rose-500 via-orange-400 to-amber-300 shadow-[0_0_10px_rgba(255,106,43,0.55)]"
                      />
                    )}
                  </button>
                );
              })}
          </div>
        }
      />

      {/* ================================================================== */}
      {/* TAB 1: Embedded Jitsi + Anonymous Confused + 3D Classroom + Notes */}
      {/* ================================================================== */}
      {activeTab === 'live_room' && (
        <div className="space-y-6">
          {/* Embedded Jitsi Video Stage + Floating Bottom Glass Control Dock */}
          <section className="glass-panel relative overflow-hidden rounded-3xl">
            <CornerTicks color="rgba(255, 106, 43, 0.35)" />
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3.5">
              <div className="min-w-0">
                <p className="font-mono text-xs font-bold text-[var(--text-primary)]">
                  {activeSession
                    ? activeSession.room_slug
                    : 'Classroom Stream Standby'}
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                  {activeSession
                    ? `Started ${new Date(activeSession.started_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })} · ${
                        activeSession.is_locked ? 'Roll-call locked' : 'Automatic roll-call open'
                      }${capabilities.isLowDataMode ? ' · Audio-Only Low-Data Mode' : ''}`
                    : isTeacher
                      ? 'Start a live session above to open an isolated Jitsi room with automatic roll-call.'
                      : 'Review the next scheduled class countdown below or open approved post-class notes.'}
                </p>
              </div>

              {/* Teacher Private Confusion Meter Pill (live session) */}
              {activeSession && (
                <div
                  className={`inline-flex min-h-[38px] items-center gap-2.5 rounded-full border px-3.5 text-xs font-semibold tabular-nums ${
                    activeSession.confusion_count >= 3
                      ? 'border-rose-500/50 bg-rose-500/12 text-rose-600 dark:text-rose-300'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                  }`}
                >
                  <HelpCircle className="h-3.5 w-3.5 text-amber-500" />
                  <span>Confusion Meter: {activeSession.confusion_count}</span>
                  <span className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-[var(--bg-surface-muted)] sm:inline-block">
                    <span
                      className={`block h-full rounded-full transition-all duration-300 ${
                        confusionRatio >= 40
                          ? 'bg-rose-500'
                          : confusionRatio >= 20
                            ? 'bg-amber-400'
                            : 'bg-emerald-400'
                      }`}
                      style={{ width: `${Math.max(activeSession.confusion_count > 0 ? 14 : 0, confusionRatio)}%` }}
                    />
                  </span>
                </div>
              )}
            </div>

            {/* Video Stage Viewport */}
            <div className="relative bg-gradient-to-b from-slate-50 via-white to-indigo-50/55 pb-20 dark:from-slate-950 dark:via-[#0B1224] dark:to-slate-950 sm:pb-24">
              {!activeSession ? (
                <div className="flex flex-col items-center justify-center px-6 py-12 text-center sm:py-14">
                  <BandiMascot pose="sleepy" size="md" />
                  <h2 className="font-display mt-3 text-lg font-bold text-slate-900 dark:text-slate-100">
                    Classroom Stream Offline
                  </h2>

                  {/* Offline Countdown Card: "starts in HH:MM:SS" */}
                  {nextClassCountdown ? (
                    <div className="mt-4 inline-flex flex-col items-center rounded-2xl border border-orange-300/60 bg-white/85 px-6 py-4 shadow-[0_14px_34px_-12px_rgba(234,88,12,0.18)] backdrop-blur-xl dark:border-orange-400/30 dark:bg-slate-900/80 dark:shadow-[0_0_32px_-8px_rgba(255,106,43,0.4)]">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-orange-600 dark:text-orange-300">
                        <Clock className="h-3.5 w-3.5" />
                        <span>
                          Next class ({nextClassCountdown.slot.day_of_week} · {nextClassCountdown.slot.start_time}) starts in
                        </span>
                      </span>
                      <p className="mt-1.5 font-mono text-3xl font-extrabold tracking-widest text-slate-900 tabular-nums dark:text-white sm:text-4xl">
                        {nextClassCountdown.hms}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {nextClassCountdown.slot.topic_label} · Room {nextClassCountdown.slot.room_no}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {isTeacher
                        ? 'Start a live session to embed a dedicated Jitsi Meet room for this section with automatic roll-call and real-time 3D desk presence.'
                        : 'Your instructor has not opened a live class right now. Check the Safe Skip-Buffer Calculator or approved post-class notes below.'}
                    </p>
                  )}

                  {isTeacher && (
                    <button
                      type="button"
                      disabled={startingSession}
                      onClick={() => void handleStartLive()}
                      className="primary-gradient-btn btn-tactile mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-full px-6 text-xs font-semibold"
                    >
                      <Play className="h-4 w-4" />
                      <span>Launch Embedded Jitsi Room</span>
                    </button>
                  )}
                </div>
              ) : !joinedJitsi ? (
                <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-400/40 bg-emerald-500/12 shadow-[0_8px_24px_-4px_rgba(16,185,129,0.28)] dark:border-emerald-400/35 dark:bg-emerald-500/15 dark:shadow-[0_0_28px_-4px_rgba(16,185,129,0.5)]">
                    <Radio className="h-7 w-7 text-emerald-600 dark:text-emerald-400" />
                  </div>
                  <h2 className="font-display mt-3.5 text-lg font-bold text-slate-900 dark:text-slate-50">
                    {classroom.course_code} Live Lecture Ready
                  </h2>
                  <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {activeSession.is_locked && !isTeacher
                      ? 'Attendance roll-call is currently locked by the instructor, but you can still join the Jitsi stream.'
                      : 'Joining automatically logs your attendance in attendance_logs and waves your avatar at your 3D desk.'}
                  </p>

                  <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      disabled={loggingJoin}
                      onClick={() => void handleJoinAndRollCall()}
                      className="primary-gradient-btn btn-tactile inline-flex min-h-[44px] items-center gap-2 rounded-full px-6 text-xs font-semibold"
                    >
                      {loggingJoin ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Hand className="h-4 w-4" />
                      )}
                      <span>
                        {amIPresent
                          ? 'Enter Jitsi Room (Checked In)'
                          : activeSession.is_locked && !isTeacher
                            ? 'Join Stream (Roll-Call Locked)'
                            : 'Join Live Class & Auto Roll-Call'}
                      </span>
                    </button>
                  </div>
                </div>
              ) : jitsiPausedForBandwidth ? (
                <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
                  <WifiOff className="h-9 w-9 text-amber-500 dark:text-amber-400" />
                  <p className="font-display mt-2.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                    Video Embed Paused for Low-Bandwidth Mode
                  </p>
                  <p className="mt-1 max-w-sm text-xs text-slate-600 dark:text-slate-400">
                    Your attendance stays logged. Tap Camera in the control dock below to resume live audio/video.
                  </p>
                </div>
              ) : (
                <div className="relative h-[400px] w-full bg-slate-950 sm:h-[460px]">
                  <iframe
                    title={`${classroom.course_code} Jitsi Live Class`}
                    src={jitsiEmbedUrl}
                    allow="camera; microphone; fullscreen; display-capture; autoplay"
                    className="h-full w-full border-0"
                  />
                </div>
              )}

              {/* Floating Bottom Glass Control Dock (Mic, Camera, Share, Confused, Low-Data) */}
              <div className="pointer-events-none absolute inset-x-3 bottom-3.5 z-20 flex justify-center">
                <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-slate-200/90 bg-white/88 px-2.5 py-2 shadow-[0_14px_34px_-10px_rgba(15,23,42,0.18)] backdrop-blur-xl dark:border-white/15 dark:bg-slate-950/85 dark:shadow-2xl">
                  <button
                    type="button"
                    aria-pressed={!micMuted}
                    onClick={() => {
                      setMicMuted((m) => !m);
                      showToast({
                        variant: 'info',
                        title: micMuted ? 'Mic preference unmuted' : 'Mic preference muted',
                        description: joinedJitsi
                          ? 'Use the in-stream Jitsi bar to toggle live browser audio.'
                          : 'Applied when you enter the live room.',
                      });
                    }}
                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
                      micMuted
                        ? 'bg-slate-100/90 text-slate-700 hover:bg-slate-200/85 dark:bg-white/8 dark:text-slate-200 dark:hover:bg-white/14'
                        : 'bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/25 dark:bg-emerald-500/25 dark:text-emerald-200 dark:hover:bg-emerald-500/35'
                    }`}
                  >
                    {micMuted ? <MicOff className="h-3.5 w-3.5 text-rose-500 dark:text-rose-400" /> : <Mic className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-300" />}
                    <span>{micMuted ? 'Mic Off' : 'Mic On'}</span>
                  </button>

                  <button
                    type="button"
                    aria-pressed={!jitsiPausedForBandwidth}
                    onClick={() => {
                      if (joinedJitsi) {
                        setJitsiPausedForBandwidth((p) => !p);
                      } else {
                        showToast({
                          variant: 'info',
                          title: 'Join the live stream to toggle camera feed',
                        });
                      }
                    }}
                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
                      jitsiPausedForBandwidth
                        ? 'bg-amber-500/15 text-amber-700 hover:bg-amber-500/25 dark:bg-amber-500/20 dark:text-amber-200 dark:hover:bg-amber-500/30'
                        : 'bg-slate-100/90 text-slate-700 hover:bg-slate-200/85 dark:bg-white/8 dark:text-slate-200 dark:hover:bg-white/14'
                    }`}
                  >
                    {jitsiPausedForBandwidth ? (
                      <VideoOff className="h-3.5 w-3.5 text-amber-600 dark:text-amber-300" />
                    ) : (
                      <Video className="h-3.5 w-3.5 text-sky-600 dark:text-cyan-300" />
                    )}
                    <span>{jitsiPausedForBandwidth ? 'Resume Cam' : 'Camera'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopyRoomShare()}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-slate-100/90 px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-200/85 dark:bg-white/8 dark:text-slate-200 dark:hover:bg-white/14"
                  >
                    <Share2 className="h-3.5 w-3.5 text-sky-600 dark:text-sky-300" />
                    <span>Share</span>
                  </button>

                  {!isTeacher ? (
                    <button
                      type="button"
                      disabled={!activeSession || togglingConfused}
                      onClick={() => void handleToggleConfused()}
                      className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-colors disabled:opacity-45 ${
                        amIConfused
                          ? 'bg-amber-500/20 text-amber-800 ring-1 ring-amber-500/50 dark:bg-amber-500/30 dark:text-amber-200 dark:ring-amber-400/60'
                          : 'bg-slate-100/90 text-slate-800 hover:bg-amber-500/15 dark:bg-white/8 dark:text-slate-100 dark:hover:bg-amber-500/20'
                      }`}
                    >
                      {togglingConfused ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-600 dark:text-amber-300" />
                      ) : (
                        <HelpCircle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                      )}
                      <span>{amIConfused ? 'Confused (Undo)' : 'Confused'}</span>
                    </button>
                  ) : (
                    <div
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-amber-500/15 px-3 text-xs font-semibold text-amber-800 tabular-nums dark:text-amber-200"
                      title="Private instructor confusion signal counter"
                    >
                      <HelpCircle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                      <span>Confused: {activeSession?.confusion_count ?? 0}</span>
                    </div>
                  )}

                  <button
                    type="button"
                    aria-pressed={capabilities.isLowDataMode}
                    onClick={handleToggleLowData}
                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
                      capabilities.isLowDataMode
                        ? 'bg-amber-500/20 text-amber-800 ring-1 ring-amber-500/45 dark:bg-amber-500/25 dark:text-amber-200 dark:ring-amber-400/50'
                        : 'bg-slate-100/90 text-slate-700 hover:bg-slate-200/85 dark:bg-white/8 dark:text-slate-200 dark:hover:bg-white/14'
                    }`}
                  >
                    <WifiOff className="h-3.5 w-3.5" />
                    <span>Low-Data</span>
                  </button>
                </div>
              </div>
            </div>

            {activeSession && isTeacher && activeSession.confusion_count >= 3 && (
              <div className="flex items-center gap-2 border-t border-red-500/30 bg-red-500/10 px-5 py-2.5 text-xs font-semibold text-red-600 dark:text-red-300">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  {activeSession.confusion_count} learners signaled confusion — check the “?” beacons above desks in the 3D Virtual Classroom below and consider a quick recap.
                </span>
              </div>
            )}
          </section>

          {/* 3D Virtual Classroom + Live Roll-Call Roster */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <div className="xl:col-span-8">
              {show3DClassroom ? (
                <WebGLErrorBoundary fallback={virtualClassroomFallback}>
                  <Suspense fallback={virtualClassroomFallback}>
                    <VirtualClassroom3D
                      occupants={seatOccupants}
                      viewerRole={member.role}
                      courseCode={classroom.course_code}
                      theme={theme}
                      prefersReducedMotion={capabilities.prefersReducedMotion}
                      isSoftwareGl={capabilities.isSoftwareGl}
                      isMobileViewport={capabilities.isMobileViewport}
                      onContextLost={() => setContextLost3D(true)}
                    />
                  </Suspense>
                </WebGLErrorBoundary>
              ) : (
                virtualClassroomFallback
              )}
            </div>

            {/* Live Roll-Call Roster Panel */}
            <aside className="glass-panel flex flex-col rounded-3xl p-5 xl:col-span-4">
              <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                <div>
                  <h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
                    <Users className="h-4 w-4 text-indigo-500" />
                    <span>Live Roll-Call Roster</span>
                  </h2>
                  <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    {latestSession ? latestSession.room_slug : 'No session yet'}
                  </p>
                </div>
                <span className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {seatOccupants.filter((o) => o.status === 'present').length}/{seatOccupants.length}
                </span>
              </div>

              <div className="mt-3 max-h-[350px] flex-1 divide-y divide-[var(--border-subtle)] overflow-y-auto">
                {seatOccupants.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                    No learners enrolled in this section yet.
                  </p>
                ) : (
                  seatOccupants.map((occ) => (
                    <div
                      key={occ.member.member_id}
                      className="flex items-center justify-between gap-2.5 py-2.5 text-xs first:pt-0 last:pb-0"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="relative shrink-0">
                          <UserAvatarArt
                            name={occ.member.full_name}
                            role={occ.member.role}
                            size="xs"
                          />
                          <span
                            aria-hidden="true"
                            className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[var(--bg-surface)] ${
                              occ.status === 'present'
                                ? 'bg-emerald-400'
                                : occ.status === 'excused'
                                  ? 'bg-amber-400'
                                  : 'bg-slate-500'
                            }`}
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 truncate font-semibold text-[var(--text-primary)]">
                            <span className="truncate">{occ.member.full_name}</span>
                            {isTeacher && occ.isConfusedForTeacher && (
                              <span
                                title="Signaled confused"
                                className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-amber-500 font-mono text-[10px] font-extrabold text-white"
                              >
                                ?
                              </span>
                            )}
                          </p>
                          <p className="font-mono text-[10px] text-[var(--text-muted)]">
                            {occ.member.student_roll ?? (occ.member.role === 'monitor' ? 'CR' : 'Student')}
                          </p>
                        </div>
                      </div>

                      {isTeacher && latestSession ? (
                        <div className="inline-flex shrink-0 items-center gap-1">
                          {(['present', 'excused', 'absent'] as const).map((st) => (
                            <button
                              key={st}
                              type="button"
                              disabled={updatingMemberId === occ.member.member_id}
                              onClick={() =>
                                void handleTeacherMarkStatus(occ.member.member_id, st)
                              }
                              className={`rounded-lg px-2 py-1 text-[10px] font-bold capitalize transition-colors ${
                                occ.status === st
                                  ? st === 'present'
                                    ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                                    : st === 'excused'
                                      ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                                      : 'bg-red-500/20 text-red-600 dark:text-red-300'
                                  : 'bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              {st === 'present' ? 'P' : st === 'excused' ? 'E' : 'A'}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <span
                          className={`shrink-0 font-semibold capitalize ${
                            occ.status === 'present'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : occ.status === 'excused'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {occ.status}
                        </span>
                      )}
                    </div>
                  ))
                )}
              </div>

              {activeSession && !isTeacher && !amIPresent && !activeSession.is_locked && (
                <button
                  type="button"
                  disabled={loggingJoin}
                  onClick={() => void handleJoinAndRollCall()}
                  className="primary-gradient-btn mt-3 inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl text-xs font-semibold"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Check In Present Now</span>
                </button>
              )}
            </aside>
          </div>

          {/* Post-Class AI Notes with Teacher Approval Workflow */}
          <section className="glass-panel rounded-3xl p-4 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 font-bold text-indigo-600 dark:text-indigo-400">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Post-Class AI Notes</span>
                  </span>
                  {latestSession && (
                    <>
                      <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                      <span
                        className={`font-semibold ${
                          latestSession.notes_approved
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {latestSession.notes_approved
                          ? 'Approved & Published'
                          : latestSession.ai_auto_notes
                            ? 'Awaiting Teacher Approval'
                            : 'Not Generated Yet'}
                      </span>
                    </>
                  )}
                </div>
                <h2 className="mt-1 text-base font-bold text-[var(--text-primary)]">
                  {latestSession
                    ? `Session Notes · ${latestSession.room_slug}`
                    : 'Session Notes Archive'}
                </h2>
              </div>

              {isTeacher && latestSession && (
                <button
                  type="button"
                  disabled={generatingNotes}
                  onClick={() => void handleGenerateNotes()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:border-indigo-500/60 disabled:opacity-50"
                >
                  {generatingNotes ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-500" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
                  )}
                  <span>{notesDraft ? 'Regenerate AI Notes' : 'Generate Post-Class AI Notes'}</span>
                </button>
              )}
            </div>

            {isTeacher && latestSession ? (
              <div className="mt-4 space-y-4">
                <div>
                  <label
                    htmlFor="lecture-highlights"
                    className="block text-xs font-semibold text-[var(--text-secondary)]"
                  >
                    Optional Lecture Highlights / Key Examples (feeds AI summary generator)
                  </label>
                  <input
                    id="lecture-highlights"
                    type="text"
                    value={highlightsInput}
                    onChange={(e) => setHighlightsInput(e.target.value)}
                    placeholder="e.g., Covered 0/1 Knapsack 1D reverse loop invariant and solved Matrix Chain example on board"
                    className="mt-1.5 h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 text-xs text-[var(--text-primary)] outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="post-class-notes-editor"
                    className="block text-xs font-semibold text-[var(--text-secondary)]"
                  >
                    Teacher Review &amp; Approval Draft (hidden from students until approved)
                  </label>
                  <textarea
                    id="post-class-notes-editor"
                    rows={7}
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    placeholder="Click “Generate Post-Class AI Notes” above or type your recap directly..."
                    className="mt-1.5 w-full rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-3.5 text-xs leading-relaxed text-[var(--text-primary)] outline-none focus:border-indigo-500"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
                    <input
                      type="checkbox"
                      checked={publishNotesNotice}
                      onChange={(e) => setPublishNotesNotice(e.target.checked)}
                      className="h-4 w-4 rounded accent-indigo-500"
                    />
                    <span>Also broadcast approved notes to Notices feed</span>
                  </label>

                  <button
                    type="button"
                    disabled={approvingNotes || !notesDraft.trim()}
                    onClick={() => void handleApproveNotes()}
                    className="primary-gradient-btn inline-flex min-h-[42px] items-center gap-1.5 whitespace-nowrap rounded-xl px-4 text-xs font-semibold disabled:opacity-45"
                  >
                    {approvingNotes ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : latestSession.notes_approved ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      <FileCheck2 className="h-4 w-4" />
                    )}
                    <span>
                      {latestSession.notes_approved
                        ? 'Save Updated Approved Notes'
                        : 'Approve & Publish to Students'}
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {liveSessions.filter((s) => s.notes_approved && s.ai_auto_notes).length === 0 ? (
                  <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                    No teacher-approved post-class notes have been published for this section yet.
                  </p>
                ) : (
                  liveSessions
                    .filter((s) => s.notes_approved && s.ai_auto_notes)
                    .slice(0, 3)
                    .map((sess) => (
                      <article
                        key={sess.session_id}
                        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-4"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-mono font-bold text-[var(--text-primary)]">
                            {sess.room_slug}
                          </span>
                          <span className="font-mono text-[11px] text-[var(--text-muted)]">
                            {new Date(sess.started_at).toLocaleDateString(undefined, {
                              month: 'short',
                              day: 'numeric',
                            })}
                          </span>
                        </div>
                        <pre className="mt-2.5 whitespace-pre-wrap font-sans text-xs leading-relaxed text-[var(--text-secondary)]">
                          {sess.ai_auto_notes}
                        </pre>
                      </article>
                    ))
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ================================================================== */}
      {/* TAB 2: Student Safe Skip-Buffer Calculator (Animated 3D Ring)      */}
      {/* ================================================================== */}
      {activeTab === 'calculator' && (
        <SafeSkipCalculatorPanel
          classroom={classroom}
          member={member}
          sessions={liveSessions}
          logs={attendanceLogs}
          isPreviewUser={user?.isPreviewUser}
        />
      )}

      {/* ================================================================== */}
      {/* TAB 3: Teacher At-Risk Radar & Low-Attendance Email Warnings       */}
      {/* ================================================================== */}
      {activeTab === 'radar' && isTeacher && (
        <TeacherAtRiskRadarPanel
          classroom={classroom}
          members={members}
          sessions={liveSessions}
          logs={attendanceLogs}
          isPreviewUser={user?.isPreviewUser}
        />
      )}
    </div>
  );
}
