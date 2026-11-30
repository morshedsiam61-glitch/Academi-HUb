import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type {
  AttendanceLog,
  ClassMember,
  Classroom,
  LiveSession,
} from '../../types/academic';
import { usePreferences } from '../../context/PreferencesContext';
import {
  computeStudentAttendanceProjection,
  type SafeSkipProjection,
} from '../../utils/attendanceCalculator';
import { evaluateMemberAttendanceAtPNowAction } from '../../services/classroomService';
import { WebGLErrorBoundary } from '../three/WebGLErrorBoundary';
import { AttendanceRing2DFallback } from './AttendanceRing2DFallback';

const AttendanceRing3D = lazy(() => import('./AttendanceRing3D'));

interface SafeSkipCalculatorPanelProps {
  classroom: Classroom;
  member: ClassMember;
  sessions: LiveSession[];
  logs: AttendanceLog[];
  isPreviewUser?: boolean;
}

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

export function SafeSkipCalculatorPanel({
  classroom,
  member,
  sessions,
  logs,
  isPreviewUser,
}: SafeSkipCalculatorPanelProps) {
  const { theme, canRender3D, capabilities } = usePreferences();

  const [pNowInput, setPNowInput] = useState<string>(() => toLocalDateTimeInput(new Date()));
  const [remainingSessions, setRemainingSessions] = useState(12);
  const [simulatedMisses, setSimulatedMisses] = useState(0);
  const [contextLost, setContextLost] = useState(false);

  const pNowDate = useMemo(() => {
    const parsed = new Date(pNowInput);
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  }, [pNowInput]);

  const localProjection = useMemo(
    () =>
      computeStudentAttendanceProjection({
        sessions,
        logs,
        memberId: member.member_id,
        pNow: pNowDate,
        remainingSessions,
        simulatedMisses,
      }),
    [sessions, logs, member.member_id, pNowDate, remainingSessions, simulatedMisses],
  );

  const [projection, setProjection] = useState<SafeSkipProjection>(localProjection);

  useEffect(() => {
    setProjection(localProjection);
    let cancelled = false;
    void evaluateMemberAttendanceAtPNowAction({
      classId: classroom.class_id,
      memberId: member.member_id,
      pNow: pNowDate,
      sessions,
      logs,
      remainingSessions,
      simulatedMisses,
      isPreviewUser,
    }).then((verified) => {
      if (!cancelled) setProjection(verified);
    });
    return () => {
      cancelled = true;
    };
  }, [
    localProjection,
    classroom.class_id,
    member.member_id,
    pNowDate,
    sessions,
    logs,
    remainingSessions,
    simulatedMisses,
    isPreviewUser,
  ]);

  const eligibleSessions = useMemo(() => {
    const cutoff = pNowDate.getTime();
    return sessions
      .filter((s) => Date.parse(s.started_at) <= cutoff)
      .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));
  }, [sessions, pNowDate]);

  const logBySession = useMemo(() => {
    const map = new Map<string, AttendanceLog>();
    for (const l of logs) {
      if (l.member_id === member.member_id) {
        map.set(l.session_id, l);
      }
    }
    return map;
  }, [logs, member.member_id]);

  const show3D = canRender3D && !contextLost;
  const ringFallback = (
    <AttendanceRing2DFallback
      projectedPct={projection.projectedPct}
      safeSkipBuffer={projection.safeSkipBuffer}
    />
  );

  const projectedStatus =
    projection.projectedPct >= 85
      ? { label: 'Safe Buffer', icon: ShieldCheck, cls: 'text-emerald-600 dark:text-emerald-400' }
      : projection.projectedPct >= 80
        ? { label: 'Near 80% Floor', icon: AlertTriangle, cls: 'text-amber-600 dark:text-amber-400' }
        : { label: 'Below 80% At-Risk', icon: ShieldAlert, cls: 'text-red-600 dark:text-red-400' };
  const StatusIcon = projectedStatus.icon;

  return (
    <div className="space-y-6">
      {/* Main 3D Ring + Interactive Controls Card */}
      <section className="glass-panel rounded-3xl p-4 sm:p-7">
        <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
          {/* Left: Animated 3D Attendance Ring */}
          <div className="flex flex-col items-center justify-center lg:col-span-5">
            <div className="h-56 w-full max-w-[280px] sm:h-64">
              {show3D ? (
                <WebGLErrorBoundary fallback={ringFallback}>
                  <Suspense fallback={ringFallback}>
                    <AttendanceRing3D
                      projectedPct={projection.projectedPct}
                      safeSkipBuffer={projection.safeSkipBuffer}
                      theme={theme}
                      prefersReducedMotion={capabilities.prefersReducedMotion}
                      isSoftwareGl={capabilities.isSoftwareGl}
                      isMobileViewport={capabilities.isMobileViewport}
                      onContextLost={() => setContextLost(true)}
                    />
                  </Suspense>
                </WebGLErrorBoundary>
              ) : (
                ringFallback
              )}
            </div>

            <div className="mt-2 text-center">
              <p className="font-mono text-3xl font-extrabold text-[var(--text-primary)] tabular-nums">
                {projection.projectedPct.toFixed(1)}%
              </p>
              <p className={`mt-1 inline-flex items-center gap-1.5 text-xs font-bold ${projectedStatus.cls}`}>
                <StatusIcon className="h-3.5 w-3.5" />
                <span>{projectedStatus.label}</span>
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                {simulatedMisses > 0
                  ? `Projected after missing ${simulatedMisses} upcoming class${simulatedMisses === 1 ? '' : 'es'}`
                  : 'Current attendance standing'}
              </p>
            </div>
          </div>

          {/* Right: Sliders, p_now Clock & KPI Breakdown */}
          <div className="space-y-5 lg:col-span-7">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-mono text-xs font-bold text-indigo-500 dark:text-indigo-400">
                  {classroom.course_code} · Safe Skip-Buffer Calculator
                </p>
                <h2 className="mt-1 text-xl font-extrabold tracking-tight text-[var(--text-primary)]">
                  Stay Above the 80% Attendance Threshold
                </h2>
              </div>

              {/* p_now evaluation timestamp control */}
              <div className="flex w-full items-center gap-2 sm:w-auto">
                <label htmlFor="calc-pnow" className="sr-only">
                  Evaluate attendance as of p_now
                </label>
                <div className="relative flex min-w-0 flex-1 items-center sm:flex-none">
                  <CalendarClock className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" />
                  <input
                    id="calc-pnow"
                    type="datetime-local"
                    value={pNowInput}
                    onChange={(e) => setPNowInput(e.target.value)}
                    className="h-9 w-full min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-8 pr-2.5 font-mono text-[11px] font-semibold text-[var(--text-primary)] outline-none focus:border-indigo-500 sm:w-auto"
                    title="Evaluate attendance strictly for sessions started on or before p_now"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setPNowInput(toLocalDateTimeInput(new Date()))}
                  title="Reset p_now to current time"
                  className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Now</span>
                </button>
              </div>
            </div>

            {/* Interactive Sliders */}
            <div className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-4">
              <div>
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="sim-misses-slider" className="font-semibold text-[var(--text-primary)]">
                    Simulate Upcoming Missed Classes
                  </label>
                  <span className="font-mono font-bold text-indigo-500 dark:text-indigo-400 tabular-nums">
                    +{simulatedMisses} missed
                  </span>
                </div>
                <input
                  id="sim-misses-slider"
                  type="range"
                  min={0}
                  max={10}
                  value={simulatedMisses}
                  onChange={(e) => setSimulatedMisses(Number(e.target.value))}
                  className="mt-2 w-full accent-indigo-500"
                />
              </div>

              <div className="border-t border-[var(--border-subtle)] pt-3">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="remaining-slider" className="font-semibold text-[var(--text-primary)]">
                    Remaining Classes in Term
                  </label>
                  <span className="font-mono font-bold text-[var(--text-secondary)] tabular-nums">
                    {remainingSessions} sessions
                  </span>
                </div>
                <input
                  id="remaining-slider"
                  type="range"
                  min={1}
                  max={28}
                  value={remainingSessions}
                  onChange={(e) => setRemainingSessions(Number(e.target.value))}
                  className="mt-2 w-full accent-cyan-500"
                />
              </div>
            </div>

            {/* 4-Metric Tabular Breakdown */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
                <p className="text-[11px] text-[var(--text-muted)]">Attended</p>
                <p className="mt-1 font-mono text-lg font-extrabold text-[var(--text-primary)] tabular-nums">
                  {projection.attended + projection.excused}/{projection.total}
                </p>
                <p className="text-[10px] text-[var(--text-muted)]">
                  {projection.excused > 0 ? `incl. ${projection.excused} excused` : 'sessions'}
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
                <p className="text-[11px] text-[var(--text-muted)]">Current %</p>
                <p className="mt-1 font-mono text-lg font-extrabold text-[var(--text-primary)] tabular-nums">
                  {projection.percentage.toFixed(1)}%
                </p>
                <p className="text-[10px] text-[var(--text-muted)]">as of p_now</p>
              </div>

              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
                <p className="text-[11px] text-[var(--text-muted)]">Safe Skip Buffer</p>
                <p className="mt-1 font-mono text-lg font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  +{projection.safeSkipBuffer}
                </p>
                <p className="text-[10px] text-[var(--text-muted)]">safe to miss</p>
              </div>

              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
                <p className="text-[11px] text-[var(--text-muted)]">To Reach 80%</p>
                <p
                  className={`mt-1 font-mono text-lg font-extrabold tabular-nums ${
                    projection.classesNeededFor80 > 0
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {projection.classesNeededFor80 > 0
                    ? `${projection.classesNeededFor80} next`
                    : 'On Track'}
                </p>
                <p className="text-[10px] text-[var(--text-muted)]">consecutive</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Session-by-Session Attendance Log Table */}
      <section className="glass-panel rounded-3xl p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[var(--text-primary)]">
              Recorded Session History (≤ p_now)
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Automatically synced from live class roll-call &amp; instructor adjustments
            </p>
          </div>
          <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
            {eligibleSessions.length} session{eligibleSessions.length === 1 ? '' : 's'}
          </span>
        </div>

        {eligibleSessions.length === 0 ? (
          <p className="py-8 text-center text-xs text-[var(--text-muted)]">
            No live sessions have occurred on or before the selected p_now timestamp.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-[var(--border-subtle)]">
            {eligibleSessions.map((sess) => {
              const log = logBySession.get(sess.session_id);
              const status = log?.status ?? 'absent';
              return (
                <div
                  key={sess.session_id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="truncate font-mono font-semibold text-[var(--text-primary)]">
                      {sess.room_slug}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                      {new Date(sess.started_at).toLocaleString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      {sess.ended_at ? ' · Ended' : ' · Live Now'}
                    </p>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 font-semibold ${
                      status === 'present'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : status === 'excused'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {status === 'present' && <CheckCircle2 className="h-3.5 w-3.5" />}
                    {status === 'excused' && <AlertTriangle className="h-3.5 w-3.5" />}
                    {status === 'absent' && <ShieldAlert className="h-3.5 w-3.5" />}
                    <span className="capitalize">{status}</span>
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
