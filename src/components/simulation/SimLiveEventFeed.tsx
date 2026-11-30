import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  MailCheck,
  ShieldAlert,
  X,
} from 'lucide-react';
import { formatActionLabel } from '../../utils/simScenarios';
import type { ClassMember, SimEvent, SimPersona } from '../../types/academic';
import { useThrottledValue } from '../../hooks/useThrottledValue';
import { VirtualScrollList } from '../ui/VirtualWindowList';

export interface SimLiveEventFeedProps {
  events: SimEvent[];
  members: ClassMember[];
  personas: SimPersona[];
  selectedMemberId: string | null;
  onSelectMember: (memberId: string | null) => void;
}

type EventFilter = 'all' | 'rls' | 'academic' | 'emails';

export const SimLiveEventFeed = React.memo(function SimLiveEventFeed({
  events,
  members,
  personas,
  selectedMemberId,
  onSelectMember,
}: SimLiveEventFeedProps) {
  const [filter, setFilter] = useState<EventFilter>('all');
  const throttledEvents = useThrottledValue(events, 250);

  const memberById = useMemo(() => new Map(members.map((m) => [m.member_id, m])), [members]);
  const personaByMemberId = useMemo(
    () => new Map(personas.map((p) => [p.member_id, p])),
    [personas],
  );

  const filteredEvents = useMemo(() => {
    return throttledEvents.filter((ev) => {
      if (selectedMemberId && ev.member_id !== selectedMemberId) return false;
      if (filter === 'rls') {
        return ev.result === 'blocked_by_rls' || ev.action_type.startsWith('rls_probe_');
      }
      if (filter === 'emails') {
        return ev.action_type === 'email_outbox_captured';
      }
      if (filter === 'academic') {
        return !ev.action_type.startsWith('rls_probe_') && ev.action_type !== 'email_outbox_captured';
      }
      return true;
    });
  }, [throttledEvents, filter, selectedMemberId]);

  const selectedMember = selectedMemberId ? memberById.get(selectedMemberId) : null;

  const formatTime = (iso: string) => {
    try {
      return new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    } catch {
      return iso;
    }
  };

  return (
    <div className="glass-panel flex h-[460px] flex-col rounded-3xl p-4 sm:h-[520px]">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div>
          <h2 className="text-sm font-bold text-[var(--text-primary)]">Live Event Feed</h2>
          <p className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
            {filteredEvents.length} of {events.length} sim_events
          </p>
        </div>

        {selectedMember && (
          <button
            type="button"
            onClick={() => onSelectMember(null)}
            className="inline-flex items-center gap-1 rounded-xl border border-violet-500/30 bg-violet-500/10 px-2.5 py-1 text-xs font-semibold text-violet-600 dark:text-violet-300"
          >
            <span className="max-w-[110px] truncate">{selectedMember.full_name}</span>
            <X className="h-3 w-3" />
          </button>
        )}
      </div>

      {/* Interactive Filter Tabs */}
      <div className="mt-2.5 flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'rls', label: 'RLS Blocked' },
            { id: 'academic', label: 'Academic' },
            { id: 'emails', label: 'Emails' },
          ] as Array<{ id: EventFilter; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              filter === tab.id
                ? 'bg-violet-600 text-white'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Virtualized Scrollable Event Stream (smooth for 500+ sim_events) */}
      <VirtualScrollList
        items={filteredEvents}
        estimateRowHeight={92}
        virtualizeThreshold={35}
        className="mt-3 flex-1 space-y-2 overflow-y-auto pr-1"
        aria-label="Live simulation event stream"
        getKey={(ev) => ev.event_id}
        emptyState={
          <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-subtle)] p-6 text-center">
            <Activity className="h-6 w-6 text-[var(--text-muted)]" />
            <p className="mt-2 text-xs font-semibold text-[var(--text-primary)]">
              No matching events yet
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Click Step +1 or Play on the 3D classroom controls to advance the virtual clock.
            </p>
          </div>
        }
        renderRow={(ev) => {
          const actor = ev.member_id ? memberById.get(ev.member_id) : null;
          const persona = ev.member_id ? personaByMemberId.get(ev.member_id) : null;
          const message =
            typeof ev.details?.message === 'string'
              ? ev.details.message
              : typeof ev.details?.speech === 'string'
                ? ev.details.speech
                : formatActionLabel(ev.action_type);

          const isBlocked = ev.result === 'blocked_by_rls';
          const isError = ev.result === 'error';
          const isEmail = ev.action_type === 'email_outbox_captured';

          return (
            <button
              type="button"
              onClick={() => {
                if (ev.member_id) {
                  onSelectMember(selectedMemberId === ev.member_id ? null : ev.member_id);
                }
              }}
              className={`w-full rounded-2xl border p-3 text-left transition-colors ${
                isBlocked
                  ? 'border-rose-500/35 bg-rose-500/8 hover:border-rose-500/55'
                  : isError
                    ? 'border-amber-500/35 bg-amber-500/8'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-violet-500/35'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  {isBlocked ? (
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                  ) : isError ? (
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                  ) : isEmail ? (
                    <MailCheck className="h-3.5 w-3.5 shrink-0 text-cyan-500" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                  )}
                  <span className="truncate text-xs font-bold text-[var(--text-primary)]">
                    {actor ? actor.full_name : 'Virtual Clock Engine'}
                  </span>
                </div>
                <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                  {formatTime(ev.virtual_time)}
                </span>
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                <span className="font-medium text-[var(--text-secondary)]">
                  {formatActionLabel(ev.action_type)}
                </span>
                {persona && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{persona.persona_type}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span
                  className={
                    isBlocked
                      ? 'font-semibold text-rose-500 dark:text-rose-400'
                      : isError
                        ? 'font-semibold text-amber-500'
                        : 'font-semibold text-emerald-600 dark:text-emerald-400'
                  }
                >
                  {isBlocked ? 'Blocked by RLS' : isError ? 'Error' : 'OK'}
                </span>
              </div>

              <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                {message}
              </p>
            </button>
          );
        }}
      />
    </div>
  );
});
