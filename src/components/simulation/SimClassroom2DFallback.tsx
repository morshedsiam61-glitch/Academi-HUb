import React, { useMemo } from 'react';
import {
  CheckCircle2,
  FastForward,
  FileUp,
  Hand,
  Pause,
  Play,
  ShieldAlert,
  StepForward,
  Vote,
} from 'lucide-react';
import type {
  ClassMember,
  SimEvent,
  SimPersona,
  SimRun,
} from '../../types/academic';
import { useThrottledValue } from '../../hooks/useThrottledValue';

export interface SimClassroom2DFallbackProps {
  members: ClassMember[];
  personas: SimPersona[];
  events: SimEvent[];
  simRun: SimRun;
  isPlaying: boolean;
  isTickRunning: boolean;
  speed: number;
  selectedMemberId: string | null;
  onSelectMember: (memberId: string | null) => void;
  onTogglePlay: () => void;
  onStepTick: () => void;
  onChangeSpeed: (speed: number) => void;
  fallbackReason?: string;
}

const SPEEDS = [0.5, 1, 2, 4];

export const SimClassroom2DFallback = React.memo(function SimClassroom2DFallback({
  members,
  personas,
  events,
  simRun,
  isPlaying,
  isTickRunning,
  speed,
  selectedMemberId,
  onSelectMember,
  onTogglePlay,
  onStepTick,
  onChangeSpeed,
  fallbackReason,
}: SimClassroom2DFallbackProps) {
  const throttledEvents = useThrottledValue(events, 250);
  const teacher = members.find((m) => m.role === 'teacher');
  const memberById = useMemo(() => new Map(members.map((m) => [m.member_id, m])), [members]);

  // Latest event per member (throttled to 250ms batches during fast simulation runs)
  const latestByMember = useMemo(() => {
    const map = new Map<string, SimEvent>();
    for (const ev of throttledEvents) {
      if (ev.member_id && !map.has(ev.member_id)) {
        map.set(ev.member_id, ev);
      }
    }
    return map;
  }, [throttledEvents]);

  const sortedPersonas = useMemo(
    () => [...personas].sort((a, b) => (a.traits.deskIndex ?? 0) - (b.traits.deskIndex ?? 0)),
    [personas],
  );

  const crPersona = sortedPersonas.find((p) => p.traits.role === 'monitor');
  const studentPersonas = sortedPersonas.filter((p) => p.traits.role !== 'monitor');

  const virtualClockLabel = useMemo(() => {
    try {
      return new Date(simRun.virtual_now).toLocaleString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return simRun.virtual_now;
    }
  }, [simRun.virtual_now]);

  const renderSeatCard = (persona: SimPersona) => {
    const member = memberById.get(persona.member_id);
    if (!member) return null;
    const latest = latestByMember.get(persona.member_id);
    const isSelected = selectedMemberId === persona.member_id;
    const isBlocked = latest?.result === 'blocked_by_rls';
    const isRaising = Boolean(latest?.details?.raiseHand);
    const isVoting = latest?.action_type === 'vote_poll';
    const isSubmitting = latest?.action_type === 'submit_assignment';
    const speech = typeof latest?.details?.speech === 'string' ? latest.details.speech : null;

    return (
      <button
        key={persona.persona_id}
        type="button"
        onClick={() => onSelectMember(isSelected ? null : persona.member_id)}
        className={`flex flex-col justify-between rounded-xl border p-2.5 text-left transition-all ${
          isSelected
            ? 'border-violet-500 bg-violet-500/12 ring-1 ring-violet-500/40'
            : isBlocked
              ? 'border-rose-500/40 bg-rose-500/8 hover:border-rose-500/60'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-violet-500/40'
        }`}
      >
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: persona.traits.colorHex }}
            />
            <span className="truncate text-xs font-bold text-[var(--text-primary)]">
              {member.full_name.replace(' (CR Bot)', '')}
            </span>
          </div>
          {isBlocked ? (
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-rose-500" />
          ) : isRaising ? (
            <Hand className="h-3.5 w-3.5 shrink-0 text-amber-500" />
          ) : isVoting ? (
            <Vote className="h-3.5 w-3.5 shrink-0 text-cyan-500" />
          ) : isSubmitting ? (
            <FileUp className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] opacity-50" />
          )}
        </div>

        <p className="mt-1 truncate text-[11px] text-[var(--text-muted)]">
          {persona.persona_type} · {persona.traits.role === 'monitor' ? 'CR Desk' : `Desk ${persona.traits.deskIndex}`}
        </p>

        {speech && (
          <p
            className={`mt-1.5 line-clamp-2 rounded-lg px-2 py-1 text-[11px] leading-snug ${
              isBlocked
                ? 'bg-rose-500/12 text-rose-600 dark:text-rose-300'
                : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
            }`}
          >
            “{speech}”
          </p>
        )}
      </button>
    );
  };

  return (
    <div className="glass-panel flex flex-col justify-between rounded-3xl p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div>
          <p className="text-xs font-semibold text-violet-600 dark:text-violet-400">
            2D Classroom Floorplan{fallbackReason ? ` · ${fallbackReason}` : ''}
          </p>
          <p className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
            Virtual Clock: {virtualClockLabel} · Tick #{simRun.config.tickCount ?? 0}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onTogglePlay}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-500"
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {isPlaying ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            disabled={isTickRunning}
            onClick={onStepTick}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-violet-500/40 disabled:opacity-50"
          >
            <StepForward className="h-3.5 w-3.5" />
            Step
          </button>
          <div className="flex items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
            <FastForward className="ml-1.5 h-3 w-3 text-[var(--text-muted)]" />
            {SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => onChangeSpeed(s)}
                className={`rounded-lg px-2 py-1 font-mono text-[11px] font-semibold transition-colors ${
                  speed === s
                    ? 'bg-violet-600 text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {s}x
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Front Whiteboard + Teacher Lectern + CR Coordinator Desk */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-violet-500/30 bg-violet-500/8 p-3 sm:col-span-2">
          <p className="text-[11px] font-semibold text-violet-600 dark:text-violet-400">
            Front Lectern · Teacher (Sandbox Owner)
          </p>
          <p className="mt-0.5 text-sm font-bold text-[var(--text-primary)]">
            {teacher?.full_name ?? 'Instructor'}
          </p>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Scenario: {simRun.scenario.replace(/_/g, ' ')} · 1 Teacher + 1 CR + {studentPersonas.length} Student Bots
          </p>
        </div>
        {crPersona && renderSeatCard(crPersona)}
      </div>

      {/* 3x4 Student Desks Grid */}
      <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
        {studentPersonas.map((p) => renderSeatCard(p))}
      </div>
    </div>
  );
});
