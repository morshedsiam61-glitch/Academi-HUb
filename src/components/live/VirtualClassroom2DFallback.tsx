import React from 'react';
import { CheckCircle2, Hand, HelpCircle, UserMinus } from 'lucide-react';
import type { MemberRole } from '../../types/academic';
import type { VirtualSeatOccupant } from './VirtualClassroom3D';

interface VirtualClassroom2DFallbackProps {
  occupants: VirtualSeatOccupant[];
  viewerRole: MemberRole;
  courseCode: string;
}

export function VirtualClassroom2DFallback({
  occupants,
  viewerRole,
  courseCode,
}: VirtualClassroom2DFallbackProps) {
  const isTeacher = viewerRole === 'teacher';
  const nowMs = Date.now();
  const presentCount = occupants.filter((o) => o.status === 'present').length;

  return (
    <div className="glass-panel rounded-3xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div>
          <p className="font-mono text-xs font-bold text-indigo-500 dark:text-indigo-400">
            {courseCode} · 2D Classroom Seating (Low-Data / 2D View)
          </p>
          <p className="mt-0.5 text-xs text-[var(--text-muted)] tabular-nums">
            {presentCount} of {occupants.length} learners seated present
            {isTeacher ? ' · Teacher view displays "?" beacons' : ''}
          </p>
        </div>
        <span className="font-mono text-[11px] text-[var(--text-muted)]">Front Whiteboard ↑</span>
      </div>

      {/* Whiteboard Bar */}
      <div className="mt-4 rounded-xl border border-indigo-500/30 bg-indigo-500/8 py-2 text-center font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-300">
        Instructor Podium &amp; Live Lecture Stage
      </div>

      {/* Desk Grid */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {occupants.map((occ) => {
          const isPresent = occ.status === 'present';
          const isExcused = occ.status === 'excused';
          const isWaving = isPresent && nowMs < occ.waveUntilMs;
          const showQuestion = isTeacher && occ.isConfusedForTeacher;

          return (
            <div
              key={occ.member.member_id}
              className={`relative rounded-2xl border p-3.5 transition-colors ${
                isPresent
                  ? 'border-emerald-500/50 bg-emerald-500/10'
                  : isExcused
                    ? 'border-amber-500/45 bg-amber-500/8'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 opacity-75'
              }`}
            >
              {/* Teacher-only "?" icon */}
              {showQuestion && (
                <span
                  title="Student signaled confused"
                  className="absolute right-2.5 top-2.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-amber-500 font-mono text-xs font-extrabold text-white shadow"
                >
                  ?
                </span>
              )}

              <div className="flex items-center gap-2">
                {isPresent ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                ) : (
                  <UserMinus className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                )}
                <p className="truncate pr-6 text-xs font-bold text-[var(--text-primary)]">
                  {occ.member.full_name}
                </p>
              </div>

              <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                <span className="font-mono">
                  {occ.member.student_roll ?? (occ.member.role === 'monitor' ? 'CR' : 'Learner')}
                </span>
                <span className="inline-flex items-center gap-1 font-semibold">
                  {isWaving && <Hand className="h-3 w-3 text-cyan-500" />}
                  {isPresent ? 'Present' : isExcused ? 'Excused' : 'Away'}
                </span>
              </div>

              {showQuestion && (
                <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                  <HelpCircle className="h-3 w-3" />
                  <span>Confused</span>
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
