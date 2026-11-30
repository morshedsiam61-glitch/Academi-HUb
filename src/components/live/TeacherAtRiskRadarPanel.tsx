import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  Loader2,
  Mail,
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
import { buildClassAtRiskRadar } from '../../utils/attendanceCalculator';
import { sendLowAttendanceWarningsAction } from '../../services/classroomService';
import { useToast } from '../../context/ToastContext';

interface TeacherAtRiskRadarPanelProps {
  classroom: Classroom;
  members: ClassMember[];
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

export function TeacherAtRiskRadarPanel({
  classroom,
  members,
  sessions,
  logs,
  isPreviewUser,
}: TeacherAtRiskRadarPanelProps) {
  const { showToast } = useToast();

  const [pNowInput, setPNowInput] = useState<string>(() => toLocalDateTimeInput(new Date()));
  const [sendingBulk, setSendingBulk] = useState(false);
  const [sendingMemberId, setSendingMemberId] = useState<string | null>(null);
  const [emailedIds, setEmailedIds] = useState<Record<string, boolean>>({});

  const pNowDate = useMemo(() => {
    const parsed = new Date(pNowInput);
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  }, [pNowInput]);

  const radar = useMemo(
    () =>
      buildClassAtRiskRadar({
        members,
        sessions,
        logs,
        pNow: pNowDate,
      }),
    [members, sessions, logs, pNowDate],
  );

  const atRiskMemberIds = useMemo(
    () => radar.rows.filter((r) => r.riskTier === 'at_risk').map((r) => r.memberId),
    [radar.rows],
  );

  const handleBulkWarn = async () => {
    if (sendingBulk || atRiskMemberIds.length === 0) return;
    setSendingBulk(true);
    try {
      const res = await sendLowAttendanceWarningsAction({
        classId: classroom.class_id,
        memberIds: atRiskMemberIds,
        pNow: pNowDate,
        isPreviewUser,
      });
      setEmailedIds((prev) => {
        const next = { ...prev };
        for (const id of atRiskMemberIds) next[id] = true;
        return next;
      });
      showToast({
        variant: 'success',
        title: 'Low-attendance warnings processed',
        description: res.message,
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Warning email dispatch failed',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSendingBulk(false);
    }
  };

  const handleWarnSingle = async (memberId: string, fullName: string) => {
    if (sendingMemberId) return;
    setSendingMemberId(memberId);
    try {
      const res = await sendLowAttendanceWarningsAction({
        classId: classroom.class_id,
        memberIds: [memberId],
        pNow: pNowDate,
        isPreviewUser,
      });
      setEmailedIds((prev) => ({ ...prev, [memberId]: true }));
      showToast({
        variant: 'success',
        title: `Advisory sent for ${fullName}`,
        description: res.message,
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not send advisory email',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSendingMemberId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <section className="glass-panel rounded-3xl p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="font-mono text-xs font-bold text-indigo-500 dark:text-indigo-400">
              {classroom.course_code} · Teacher At-Risk Radar
            </p>
            <h2 className="mt-1 text-xl font-extrabold tracking-tight text-[var(--text-primary)]">
              Attendance Standing &amp; Low-Attendance Email Warnings
            </h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Calculated strictly for sessions started on or before <span className="font-mono">p_now</span>.
              {classroom.is_simulated
                ? ' Simulated classroom detected: emails capture safely in email_outbox.'
                : ' Warnings dispatch via Resend through sendEmail().'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex items-center">
              <CalendarClock className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" />
              <input
                type="datetime-local"
                aria-label="Evaluate radar as of p_now"
                value={pNowInput}
                onChange={(e) => setPNowInput(e.target.value)}
                className="h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-8 pr-2.5 font-mono text-xs font-semibold text-[var(--text-primary)] outline-none focus:border-indigo-500"
              />
            </div>
            <button
              type="button"
              onClick={() => setPNowInput(toLocalDateTimeInput(new Date()))}
              className="inline-flex h-10 items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Now</span>
            </button>
            <button
              type="button"
              disabled={sendingBulk || atRiskMemberIds.length === 0}
              onClick={() => void handleBulkWarn()}
              className="primary-gradient-btn inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl px-4 text-xs font-semibold disabled:opacity-45"
            >
              {sendingBulk ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Mail className="h-3.5 w-3.5" />
              )}
              <span>Email All At-Risk ({atRiskMemberIds.length})</span>
            </button>
          </div>
        </div>

        {/* 4-Column Summary KPIs */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-red-500/30 bg-red-500/8 p-4">
            <p className="text-xs font-semibold text-red-600 dark:text-red-400">At-Risk (&lt;80%)</p>
            <p className="mt-1 font-mono text-2xl font-extrabold text-[var(--text-primary)] tabular-nums">
              {radar.atRiskCount}
            </p>
          </div>
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/8 p-4">
            <p className="text-xs font-semibold text-amber-600 dark:text-amber-400">Watchlist (80–84%)</p>
            <p className="mt-1 font-mono text-2xl font-extrabold text-[var(--text-primary)] tabular-nums">
              {radar.warningCount}
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/8 p-4">
            <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">Safe (≥85%)</p>
            <p className="mt-1 font-mono text-2xl font-extrabold text-[var(--text-primary)] tabular-nums">
              {radar.safeCount}
            </p>
          </div>
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-4">
            <p className="text-xs font-semibold text-[var(--text-muted)]">Section Average</p>
            <p className="mt-1 font-mono text-2xl font-extrabold text-[var(--text-primary)] tabular-nums">
              {radar.classAvgPct.toFixed(1)}%
            </p>
          </div>
        </div>
      </section>

      {/* Roster Radar Table */}
      <section className="glass-panel overflow-hidden rounded-3xl">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            Student Attendance Standing ({radar.eligibleSessionCount} eligible sessions)
          </h3>
          <span className="font-mono text-xs text-[var(--text-muted)] tabular-nums">
            Sorted lowest → highest
          </span>
        </div>

        {radar.rows.length === 0 ? (
          <p className="px-6 py-10 text-center text-xs text-[var(--text-muted)]">
            No students enrolled in this classroom yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 text-[11px] font-bold text-[var(--text-muted)]">
                <tr>
                  <th className="px-6 py-3">Learner</th>
                  <th className="px-4 py-3 text-right">Attended</th>
                  <th className="px-4 py-3 text-right">Excused</th>
                  <th className="px-4 py-3 text-right">Attendance %</th>
                  <th className="px-4 py-3">Standing</th>
                  <th className="px-4 py-3">Buffer / Recovery</th>
                  <th className="px-6 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {radar.rows.map((row) => {
                  const sent = Boolean(emailedIds[row.memberId]);
                  const sending = sendingMemberId === row.memberId;

                  return (
                    <tr
                      key={row.memberId}
                      className="transition-colors hover:bg-[var(--bg-surface-muted)]/40"
                    >
                      <td className="px-6 py-3.5">
                        <p className="font-bold text-[var(--text-primary)]">{row.fullName}</p>
                        <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                          <span className="font-mono">{row.studentRoll ?? 'No Roll'}</span> · {row.email}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                        {row.attendedSessions}/{row.totalSessions}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-[var(--text-secondary)] tabular-nums">
                        {row.excusedSessions}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-extrabold tabular-nums">
                        <span
                          className={
                            row.riskTier === 'at_risk'
                              ? 'text-red-600 dark:text-red-400'
                              : row.riskTier === 'warning'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                          }
                        >
                          {row.attendancePct.toFixed(1)}%
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        {row.riskTier === 'at_risk' ? (
                          <span className="inline-flex items-center gap-1 font-bold text-red-600 dark:text-red-400">
                            <ShieldAlert className="h-3.5 w-3.5" />
                            <span>At Risk</span>
                          </span>
                        ) : row.riskTier === 'warning' ? (
                          <span className="inline-flex items-center gap-1 font-bold text-amber-600 dark:text-amber-400">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            <span>Watchlist</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            <span>Safe</span>
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                        {row.classesNeededFor80 > 0
                          ? `Needs ${row.classesNeededFor80} next for 80%`
                          : `+${row.safeSkipBuffer} safe skips`}
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        <button
                          type="button"
                          disabled={sending}
                          onClick={() => void handleWarnSingle(row.memberId, row.fullName)}
                          className={`inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-semibold transition-colors disabled:opacity-45 ${
                            row.riskTier === 'at_risk'
                              ? 'border-red-500/45 bg-red-500/10 text-red-600 hover:bg-red-500/20 dark:text-red-300'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-indigo-500/50 hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {sending ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : sent ? (
                            <Check className="h-3.5 w-3.5 text-emerald-500" />
                          ) : (
                            <Mail className="h-3.5 w-3.5" />
                          )}
                          <span>{sent ? 'Warned' : 'Send Warning'}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
