import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Edit3,
  MapPin,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { DAYS_OF_WEEK, type DayOfWeek, type RoutineSlot } from '../types/academic';
import { PageHeader } from '../components/ui/PageHeader';
import { PageEmptyState, PageSkeleton } from '../components/ui/PageStates';
import { CornerTicks } from '../components/dashboard/DashboardWidgets';

function getTodayDayOfWeek(): DayOfWeek {
  const name = new Date().toLocaleDateString('en-US', { weekday: 'long' }) as DayOfWeek;
  return DAYS_OF_WEEK.includes(name) ? name : 'Monday';
}

function getNowHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function getSlotVisualTone(slot: RoutineSlot): {
  card: string;
  timeText: string;
  accentBar: string;
} {
  if (slot.status === 'pending_approval') {
    return {
      card: 'border-amber-500/45 bg-amber-500/[0.07]',
      timeText: 'text-amber-600 dark:text-amber-400',
      accentBar: 'bg-amber-500',
    };
  }
  const topic = slot.topic_label.toLowerCase();
  if (/lab|practical|workshop|studio/.test(topic)) {
    return {
      card: 'border-violet-500/30 bg-violet-500/[0.06] hover:border-violet-500/50',
      timeText: 'text-violet-600 dark:text-violet-400',
      accentBar: 'bg-violet-500',
    };
  }
  if (/quiz|exam|test|midterm|final|viva|review/.test(topic)) {
    return {
      card: 'border-amber-500/30 bg-amber-500/[0.05] hover:border-amber-500/50',
      timeText: 'text-amber-600 dark:text-amber-400',
      accentBar: 'bg-amber-500',
    };
  }
  return {
    card: 'border-emerald-500/25 bg-[var(--bg-surface)] hover:border-emerald-500/45',
    timeText: 'text-emerald-600 dark:text-emerald-400',
    accentBar: 'bg-emerald-500',
  };
}

export function RoutinePage({ globalSearch }: { globalSearch: string }) {
  const {
    activeMembership,
    snapshot,
    snapshotLoading,
    upsertRoutineSlot,
    resolveRoutineApproval,
    deleteRoutineSlot,
  } = useAuth();
  const { showToast } = useToast();

  const todayName = useMemo(() => getTodayDayOfWeek(), []);
  const [nowHHMM, setNowHHMM] = useState<string>(() => getNowHHMM());
  const [mobileDay, setMobileDay] = useState<DayOfWeek>(() => getTodayDayOfWeek());
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowHHMM(getNowHHMM()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const [editingSlot, setEditingSlot] = useState<RoutineSlot | null>(null);

  const [dayOfWeek, setDayOfWeek] = useState<DayOfWeek>('Monday');
  const [startTime, setStartTime] = useState('09:30');
  const [endTime, setEndTime] = useState('11:00');
  const [roomNo, setRoomNo] = useState('');
  const [topicLabel, setTopicLabel] = useState('Lecture');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const routines = snapshot?.routines ?? [];
  const member = activeMembership?.member;
  const classroom = activeMembership?.classroom;
  const isTeacher = member?.role === 'teacher';
  const canEdit = member?.role === 'teacher' || member?.role === 'monitor';

  const filteredRoutines = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return routines;
    return routines.filter((r) =>
      `${r.day_of_week} ${r.room_no} ${r.topic_label} ${r.start_time}`.toLowerCase().includes(q),
    );
  }, [routines, globalSearch]);

  const pendingSlots = useMemo(
    () => filteredRoutines.filter((r) => r.status === 'pending_approval'),
    [filteredRoutines],
  );

  const slotsByDay = useMemo(() => {
    const map = new Map<DayOfWeek, RoutineSlot[]>();
    for (const day of DAYS_OF_WEEK) {
      map.set(day, []);
    }
    for (const slot of filteredRoutines) {
      const list = map.get(slot.day_of_week) ?? [];
      list.push(slot);
      map.set(slot.day_of_week, list);
    }
    for (const [day, list] of map.entries()) {
      list.sort((a, b) => a.start_time.localeCompare(b.start_time));
      map.set(day, list);
    }
    return map;
  }, [filteredRoutines]);

  if (!activeMembership || !classroom || !member) {
    return (
      <PageEmptyState
        illustration="routine"
        title="No classroom selected"
        description="Select or join a classroom to view the weekly timetable and room schedule."
      />
    );
  }

  if (snapshotLoading && !snapshot) {
    return <PageSkeleton variant="routine" />;
  }

  const openAddModal = (presetDay?: DayOfWeek) => {
    setEditingSlot(null);
    setDayOfWeek(presetDay ?? 'Monday');
    setStartTime('09:30');
    setEndTime('11:00');
    setRoomNo('');
    setTopicLabel('Lecture');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (slot: RoutineSlot) => {
    setEditingSlot(slot);
    setDayOfWeek(slot.day_of_week);
    setStartTime(slot.start_time);
    setEndTime(slot.end_time || '11:00');
    setRoomNo(slot.room_no);
    setTopicLabel(slot.topic_label);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSaveSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!roomNo.trim()) {
      setFormError('Room number or venue is required.');
      return;
    }
    if (endTime && endTime <= startTime) {
      setFormError('End time must be later than start time.');
      return;
    }

    setSubmitting(true);
    try {
      await upsertRoutineSlot({
        routineId: editingSlot?.routine_id,
        dayOfWeek,
        startTime,
        endTime,
        roomNo,
        topicLabel,
      });

      const willWaitApproval = member.role === 'monitor' && classroom.cr_needs_approval;
      showToast({
        variant: willWaitApproval ? 'info' : 'success',
        title: willWaitApproval ? 'Submitted for Teacher Approval' : 'Routine updated',
        description: willWaitApproval
          ? 'Your change is queued as pending_approval until the teacher approves.'
          : `${dayOfWeek} ${startTime} · Room ${roomNo} is live.`,
      });
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save routine slot.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApproval = async (routineId: string, decision: 'approve' | 'reject') => {
    try {
      await resolveRoutineApproval(routineId, decision);
      showToast({
        variant: decision === 'approve' ? 'success' : 'info',
        title: decision === 'approve' ? 'Routine change approved & published' : 'Proposal rejected',
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Action failed',
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const handleDelete = async (routineId: string) => {
    try {
      await deleteRoutineSlot(routineId);
      showToast({ variant: 'info', title: 'Routine slot removed' });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Delete failed',
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const renderNowLine = (key: string) => (
    <div
      key={key}
      aria-label={`Current time ${nowHHMM}`}
      className="my-1 flex items-center gap-1.5"
    >
      <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.9)]" />
      <span className="h-[1.5px] flex-1 bg-gradient-to-r from-emerald-400 via-teal-400/70 to-transparent" />
      <span className="font-mono text-[10px] font-bold tabular-nums text-emerald-600 dark:text-emerald-300">
        NOW {nowHHMM}
      </span>
    </div>
  );

  const renderSlotCard = (slot: RoutineSlot) => {
    const isPending = slot.status === 'pending_approval';
    const tone = getSlotVisualTone(slot);
    return (
      <div
        key={slot.routine_id}
        className={`relative overflow-hidden rounded-2xl border p-3.5 pl-4 transition-colors ${tone.card}`}
      >
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute bottom-2 left-0 top-2 w-1 rounded-r-full ${tone.accentBar}`}
        />

        <div className="flex items-center justify-between gap-2">
          <span className={`font-mono text-xs font-bold tabular-nums ${tone.timeText}`}>
            {slot.start_time}
            {slot.end_time ? `–${slot.end_time}` : ''}
          </span>
          {isPending ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-500" />
              <span>Pending</span>
            </span>
          ) : (
            <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
              Published
            </span>
          )}
        </div>

        <p className="mt-1.5 text-sm font-bold text-[var(--text-primary)]">{slot.topic_label}</p>

        <div className="mt-1.5 flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
          <span className="font-mono font-medium">{slot.room_no}</span>
        </div>

        <div className="mt-3 flex items-center justify-between border-t border-[var(--border-subtle)] pt-2.5 text-[11px] text-[var(--text-muted)]">
          <span className="truncate">By {slot.updated_by_name}</span>
          {canEdit && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => openEditModal(slot)}
                aria-label="Edit routine slot"
                className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
              >
                <Edit3 className="h-3.5 w-3.5" />
              </button>
              {isTeacher && (
                <button
                  type="button"
                  onClick={() => void handleDelete(slot.routine_id)}
                  aria-label="Delete routine slot"
                  className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-red-500/10 hover:text-red-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderDaySlotsWithNowLine = (day: DayOfWeek, daySlots: RoutineSlot[]) => {
    const isToday = day === todayName;
    if (daySlots.length === 0) {
      return (
        <>
          {isToday && renderNowLine(`now-empty-${day}`)}
          <p className="py-8 text-center text-[11px] text-[var(--text-muted)]">Open</p>
        </>
      );
    }

    if (!isToday) {
      return daySlots.map(renderSlotCard);
    }

    const items: React.ReactNode[] = [];
    let inserted = false;
    for (const slot of daySlots) {
      if (!inserted && nowHHMM <= slot.start_time) {
        items.push(renderNowLine(`now-before-${slot.routine_id}`));
        inserted = true;
      }
      items.push(renderSlotCard(slot));
    }
    if (!inserted) {
      items.push(renderNowLine(`now-after-${day}`));
    }
    return items;
  };

  return (
    <div className="space-y-6">
      {/* Illustrated Page Header (Emerald Accent) */}
      <PageHeader
        variant="routine"
        monoLabel="// routine"
        title="Weekly"
        accentWord="Routine"
        description={
          classroom.cr_needs_approval
            ? 'Approval policy active: CR updates require teacher sign-off before publishing.'
            : 'Direct publish active: Teacher and CR routine changes go live immediately.'
        }
        figCaption="fig. 07 · routine"
        meta={
          <span className="font-mono text-[11px] text-[var(--text-muted)]">
            · {classroom.course_code} · Today is {todayName}
          </span>
        }
        actions={
          canEdit ? (
            <button
              type="button"
              onClick={() => openAddModal(todayName)}
              className="primary-gradient-btn btn-tactile inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-full px-5 py-2 text-xs font-semibold sm:text-sm"
            >
              <Plus className="h-4 w-4" />
              <span>
                {member.role === 'monitor' && classroom.cr_needs_approval
                  ? 'Propose Slot'
                  : 'Add Routine Slot'}
              </span>
            </button>
          ) : undefined
        }
      />

      {/* Teacher Approval Queue (Visible whenever pending CR proposals exist) */}
      {pendingSlots.length > 0 && (
        <section className="glass-panel relative rounded-3xl border border-amber-500/35 p-4 sm:p-6">
          <CornerTicks color="rgba(245, 158, 11, 0.45)" />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                {isTeacher ? 'Teacher Approval Queue' : 'Pending Teacher Approval'}
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                {pendingSlots.length} routine{' '}
                {pendingSlots.length === 1 ? 'change' : 'changes'} submitted by Class Representative
              </p>
            </div>
            <span className="font-mono text-xs font-semibold text-amber-600 dark:text-amber-400">
              status: pending_approval
            </span>
          </div>

          <div className="mt-4 divide-y divide-[var(--border-subtle)]">
            {pendingSlots.map((slot) => (
              <div
                key={slot.routine_id}
                className="flex flex-col justify-between gap-4 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold text-[var(--text-primary)]">{slot.day_of_week}</span>
                    <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                    <span className="font-mono font-semibold text-indigo-500 dark:text-indigo-400">
                      {slot.start_time}
                      {slot.end_time ? `–${slot.end_time}` : ''}
                    </span>
                    <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                    <span className="font-mono text-[var(--text-secondary)]">Room {slot.room_no}</span>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                    {slot.topic_label}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    Proposed by {slot.updated_by_name} (CR)
                  </p>
                </div>

                {isTeacher ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleApproval(slot.routine_id, 'reject')}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:border-red-500/50 hover:text-red-500"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Reject</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleApproval(slot.routine_id, 'approve')}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Approve & Publish</span>
                    </button>
                  </div>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
                    <Clock className="h-3.5 w-3.5" />
                    <span>Awaiting Teacher Review</span>
                  </span>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {filteredRoutines.length === 0 ? (
        <PageEmptyState
          illustration="routine"
          title={
            routines.length === 0
              ? 'No weekly routine scheduled yet'
              : 'No routine slots match your search'
          }
          description={
            routines.length === 0
              ? 'Add lecture, lab, or review sessions to build your section’s color-coded weekly timetable.'
              : 'Try clearing the search query to see every scheduled class for this section.'
          }
          actionLabel={
            canEdit && routines.length === 0
              ? member.role === 'monitor' && classroom.cr_needs_approval
                ? 'Propose First Slot'
                : 'Add First Routine Slot'
              : undefined
          }
          onAction={canEdit && routines.length === 0 ? () => openAddModal(todayName) : undefined}
        />
      ) : (
        <>
          {/* Mobile Day Selector (< lg) */}
          <div className="lg:hidden">
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-2">
              {DAYS_OF_WEEK.map((day) => {
                const count = slotsByDay.get(day)?.length ?? 0;
                const active = mobileDay === day;
                const isToday = day === todayName;
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setMobileDay(day)}
                    className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                      active
                        ? 'primary-gradient-btn'
                        : isToday
                          ? 'border border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {day.slice(0, 3)} {isToday ? '· Today' : ''} {count > 0 ? `(${count})` : ''}
                  </button>
                );
              })}
            </div>

            <div className="mt-3 space-y-3">
              {(slotsByDay.get(mobileDay) ?? []).length === 0 ? (
                <div className="glass-panel rounded-2xl p-8 text-center">
                  {mobileDay === todayName && renderNowLine('now-mobile-empty')}
                  <p className="mt-2 text-sm text-[var(--text-secondary)]">
                    No classes scheduled on {mobileDay}.
                  </p>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => openAddModal(mobileDay)}
                      className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--bg-surface-muted)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Add slot for {mobileDay}</span>
                    </button>
                  )}
                </div>
              ) : (
                renderDaySlotsWithNowLine(mobileDay, slotsByDay.get(mobileDay) ?? [])
              )}
            </div>
          </div>

          {/* Desktop 7-Day Visual Weekly Timetable Grid (lg+) */}
          <section className="hidden grid-cols-7 gap-3 lg:grid">
            {DAYS_OF_WEEK.map((day) => {
              const daySlots = slotsByDay.get(day) ?? [];
              const isToday = day === todayName;
              return (
                <div
                  key={day}
                  className={`glass-panel relative flex min-h-[360px] flex-col rounded-2xl p-3.5 transition-shadow ${
                    isToday
                      ? 'border-emerald-500/55 bg-emerald-500/[0.04] shadow-[0_0_28px_-12px_rgba(16,185,129,0.5)]'
                      : ''
                  }`}
                >
                  {isToday && <CornerTicks color="rgba(52, 211, 153, 0.55)" />}

                  <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`text-xs font-bold ${
                          isToday
                            ? 'text-emerald-600 dark:text-emerald-300'
                            : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {day.slice(0, 3)}
                      </span>
                      {isToday && (
                        <span className="rounded-full bg-emerald-500/18 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                          Today
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[11px] text-[var(--text-muted)]">
                      {daySlots.length}
                    </span>
                  </div>

                  <div className="mt-3 flex-1 space-y-2.5">
                    {renderDaySlotsWithNowLine(day, daySlots)}
                  </div>

                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => openAddModal(day)}
                      className="mt-3 inline-flex min-h-[36px] w-full items-center justify-center gap-1 rounded-xl border border-dashed border-[var(--border-strong)] text-[11px] font-semibold text-[var(--text-muted)] transition-colors hover:border-emerald-500/60 hover:text-[var(--text-primary)]"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Add</span>
                    </button>
                  )}
                </div>
              );
            })}
          </section>
        </>
      )}

      {/* Add / Edit Routine Slot Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4">
          <div className="glass-panel w-full max-w-md rounded-3xl p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[var(--text-primary)]">
                {editingSlot ? 'Edit Routine Slot' : 'Add Routine Slot'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close routine modal"
                className="rounded-xl p-2 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSlot} className="mt-5 space-y-4">
              <div>
                <label htmlFor="rt-day" className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Day of Week
                </label>
                <select
                  id="rt-day"
                  value={dayOfWeek}
                  onChange={(e) => setDayOfWeek(e.target.value as DayOfWeek)}
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-sm text-[var(--text-primary)] outline-none focus:border-indigo-500"
                >
                  {DAYS_OF_WEEK.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="rt-start" className="block text-xs font-semibold text-[var(--text-secondary)]">
                    Start Time
                  </label>
                  <input
                    id="rt-start"
                    type="time"
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 font-mono text-sm text-[var(--text-primary)] outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label htmlFor="rt-end" className="block text-xs font-semibold text-[var(--text-secondary)]">
                    End Time
                  </label>
                  <input
                    id="rt-end"
                    type="time"
                    required
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 font-mono text-sm text-[var(--text-primary)] outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="rt-room" className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Room / Venue
                </label>
                <input
                  id="rt-room"
                  type="text"
                  required
                  value={roomNo}
                  onChange={(e) => setRoomNo(e.target.value)}
                  placeholder="e.g. AB-304 or Hall 402"
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-sm text-[var(--text-primary)] outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label htmlFor="rt-topic" className="block text-xs font-semibold text-[var(--text-secondary)]">
                  Session Type / Topic
                </label>
                <input
                  id="rt-topic"
                  type="text"
                  required
                  value={topicLabel}
                  onChange={(e) => setTopicLabel(e.target.value)}
                  placeholder="e.g. Algorithms Lecture or Lab"
                  className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-sm text-[var(--text-primary)] outline-none focus:border-indigo-500"
                />
              </div>

              {member.role === 'monitor' && classroom.cr_needs_approval && (
                <p className="text-xs text-amber-600 dark:text-amber-400">
                  Because teacher approval is enabled for this section, this update will enter as pending approval.
                </p>
              )}

              {formError && (
                <p role="alert" className="text-xs font-medium text-red-500 dark:text-red-400">
                  {formError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="primary-gradient-btn min-h-[44px] rounded-xl px-5 py-2 text-sm font-semibold disabled:opacity-60"
                >
                  {submitting ? 'Saving...' : 'Save Slot'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
