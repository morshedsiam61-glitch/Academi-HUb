import React from 'react';
import type { ClassroomPoll } from '../../types/academic';

interface PollChart2DFallbackProps {
  poll: ClassroomPoll;
}

const BAR_FILLS = [
  'bg-indigo-500',
  'bg-cyan-500',
  'bg-emerald-500',
  'bg-amber-500',
  'bg-pink-500',
  'bg-violet-500',
];

export function PollChart2DFallback({ poll }: PollChart2DFallbackProps) {
  const total = Math.max(0, poll.total_votes);
  const maxVotes = Math.max(1, ...poll.vote_counts);

  return (
    <div className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
      <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--text-muted)]">
        <span>2D Result Distribution</span>
        <span className="font-mono">{total} total vote{total === 1 ? '' : 's'}</span>
      </div>
      <div className="space-y-2.5">
        {poll.options.map((opt, idx) => {
          const count = poll.vote_counts[idx] ?? 0;
          const pct = total > 0 ? Math.round((count / total) * 100) : 0;
          const isLeader = total > 0 && count === maxVotes;
          const isMine = poll.my_selected_option === idx;

          return (
            <div key={`${poll.poll_id}-2d-${idx}`} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-medium text-[var(--text-primary)]">
                  <span className="mr-1.5 font-mono text-[11px] font-bold text-[var(--text-muted)]">
                    {String.fromCharCode(65 + idx)}
                  </span>
                  {opt}
                  {isMine && (
                    <span className="ml-2 font-mono text-[10px] font-bold text-emerald-500">
                      (Your vote)
                    </span>
                  )}
                </span>
                <span className="shrink-0 font-mono text-[11px] font-bold text-[var(--text-secondary)] tabular-nums">
                  {count} · {pct}%
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-muted)]">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${BAR_FILLS[idx % BAR_FILLS.length]} ${
                    isLeader ? 'opacity-100' : 'opacity-80'
                  }`}
                  style={{ width: `${Math.max(count > 0 ? 4 : 0, pct)}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
