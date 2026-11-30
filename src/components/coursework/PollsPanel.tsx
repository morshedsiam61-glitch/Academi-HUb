import React, { Suspense, lazy, useState } from 'react';
import { BarChart3, CheckCircle2, Clock, Lock, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { usePreferences } from '../../context/PreferencesContext';
import { useToast } from '../../context/ToastContext';
import { WebGLErrorBoundary } from '../three/WebGLErrorBoundary';
import { EmptyStateIllustration } from '../art';
import { BandiMascot } from '../mascot/BandiMascot';
import { PollChart2DFallback } from './PollChart2DFallback';

const PollChart3D = lazy(() => import('./PollChart3D'));

export function PollsPanel() {
  const { activeMembership, snapshot, votePoll, createPoll } = useAuth();
  const { theme, canRender3D, capabilities } = usePreferences();
  const { showToast } = useToast();

  const [showCreator, setShowCreator] = useState(false);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '', '']);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [hoursOpen, setHoursOpen] = useState(24);
  const [submitting, setSubmitting] = useState(false);
  const [votingId, setVotingId] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [force2D, setForce2D] = useState(false);

  if (!activeMembership || !snapshot) return null;

  const isStaff =
    activeMembership.member.role === 'teacher' || activeMembership.member.role === 'monitor';
  const polls = snapshot.polls;
  const use3DBars = canRender3D && !contextLost && !force2D && !capabilities.isLowDataMode;

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanOpts = options.map((o) => o.trim()).filter(Boolean);
    if (question.trim().length < 3 || cleanOpts.length < 2) {
      showToast({
        variant: 'error',
        title: 'Incomplete poll',
        description: 'Enter a question and at least 2 options.',
      });
      return;
    }
    setSubmitting(true);
    try {
      const closesAt = new Date(Date.now() + hoursOpen * 3600 * 1000).toISOString();
      await createPoll({
        question: question.trim(),
        options: cleanOpts,
        isAnonymous,
        closesAt,
      });
      setQuestion('');
      setOptions(['', '', '']);
      setShowCreator(false);
      showToast({ variant: 'success', title: 'Classroom poll published' });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not create poll',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleVote = async (pollId: string, optionIndex: number) => {
    setVotingId(pollId);
    try {
      await votePoll(pollId, optionIndex);
      showToast({
        variant: 'success',
        title: 'Vote recorded',
        description: 'One-vote-per-student locked in poll_votes.',
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Vote blocked',
        description: err instanceof Error ? err.message : 'You have already voted or this poll is closed.',
      });
    } finally {
      setVotingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[var(--text-primary)]">
            Classroom Polls (One Vote Per Student)
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Composite primary key (poll_id, member_id) enforces single-vote integrity with live 3D/2D bars.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!canRender3D || contextLost}
            onClick={() => setForce2D((v) => !v)}
            title={
              capabilities.isLowDataMode
                ? '3D bars disabled while Low-Data Mode is active'
                : !canRender3D
                  ? 'Enable 3D in the top bar to view 3D poll bars'
                  : contextLost
                    ? 'WebGL context lost; 2D bars active'
                    : undefined
            }
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <BarChart3 className="h-3.5 w-3.5 text-indigo-500" />
            <span>
              {use3DBars
                ? 'Switch to 2D Bars'
                : !canRender3D || contextLost
                  ? '2D Bars (3D Off)'
                  : 'Enable 3D Bars'}
            </span>
          </button>

          {isStaff && (
            <button
              type="button"
              onClick={() => setShowCreator((s) => !s)}
              className="primary-gradient-btn inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-semibold"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Poll</span>
            </button>
          )}
        </div>
      </div>

      {showCreator && isStaff && (
        <form onSubmit={handleCreatePoll} className="glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">Create Classroom Poll</h3>
            <button
              type="button"
              onClick={() => setShowCreator(false)}
              className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              Cancel
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)]">
              Poll Question
            </label>
            <input
              type="text"
              required
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="e.g., Which topic should we prioritize for Friday's lab review?"
              className="mt-1.5 h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-indigo-500"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[var(--text-secondary)]">
              Options (2 to 6)
            </label>
            {options.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <span className="w-6 text-center font-mono text-xs font-bold text-[var(--text-muted)]">
                  {String.fromCharCode(65 + idx)}
                </span>
                <input
                  type="text"
                  value={opt}
                  onChange={(e) => {
                    const next = [...options];
                    next[idx] = e.target.value;
                    setOptions(next);
                  }}
                  placeholder={`Option ${idx + 1}`}
                  className="h-9 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] outline-none focus:border-indigo-500"
                />
                {options.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setOptions(options.filter((_, i) => i !== idx))}
                    aria-label="Remove option"
                    className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
            {options.length < 6 && (
              <button
                type="button"
                onClick={() => setOptions([...options, ''])}
                className="text-xs font-semibold text-indigo-500 hover:underline dark:text-indigo-400"
              >
                + Add option
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border-subtle)] pt-3">
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={isAnonymous}
                  onChange={(e) => setIsAnonymous(e.target.checked)}
                  className="accent-indigo-500"
                />
                <span>Anonymous votes (hide voter names from peers)</span>
              </label>

              <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <span>Closes in:</span>
                <select
                  value={hoursOpen}
                  onChange={(e) => setHoursOpen(Number(e.target.value))}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-xs text-[var(--text-primary)]"
                >
                  <option value={2}>2 hours</option>
                  <option value={12}>12 hours</option>
                  <option value={24}>24 hours</option>
                  <option value={48}>48 hours</option>
                  <option value={72}>72 hours</option>
                </select>
              </label>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="primary-gradient-btn min-h-[40px] rounded-xl px-5 py-2 text-xs font-semibold disabled:opacity-60"
            >
              {submitting ? 'Publishing...' : 'Publish Poll'}
            </button>
          </div>
        </form>
      )}

      {polls.length === 0 ? (
        <div className="glass-panel flex flex-col items-center rounded-2xl p-8 text-center">
          <div className="flex items-end justify-center gap-1">
            <EmptyStateIllustration variant="polls" className="w-40" />
            <BandiMascot pose="sleepy" size="sm" className="-ml-4" />
          </div>
          <p className="mt-2 text-sm font-semibold text-[var(--text-secondary)]">
            No polls published in this section yet.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          {polls.map((poll) => {
            const isClosed = new Date(poll.closes_at).getTime() <= Date.now();
            const hasVoted = poll.my_selected_option !== null;
            const canVote = !isClosed && !hasVoted;

            return (
              <article key={poll.poll_id} className="glass-panel rounded-3xl p-4 sm:p-6 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                      <span className={isClosed ? 'font-bold text-red-500' : 'font-bold text-emerald-500'}>
                        {isClosed ? 'Closed' : 'Open'}
                      </span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Clock className="h-3 w-3" />
                        Closes{' '}
                        {new Date(poll.closes_at).toLocaleString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      {poll.is_anonymous && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1">
                            <Lock className="h-3 w-3" />
                            Anonymous
                          </span>
                        </>
                      )}
                    </div>
                    <h3 className="mt-1.5 text-base font-bold text-[var(--text-primary)]">
                      {poll.question}
                    </h3>
                  </div>

                  <span className="shrink-0 font-mono text-xs font-bold text-indigo-500 dark:text-indigo-400 tabular-nums">
                    {poll.total_votes} vote{poll.total_votes === 1 ? '' : 's'}
                  </span>
                </div>

                {/* Animated 3D Poll Result Bars + 2D Fallback */}
                {use3DBars ? (
                  <WebGLErrorBoundary fallback={<PollChart2DFallback poll={poll} />}>
                    <Suspense fallback={<PollChart2DFallback poll={poll} />}>
                      <PollChart3D
                        poll={poll}
                        theme={theme}
                        prefersReducedMotion={capabilities.prefersReducedMotion}
                        isSoftwareGl={capabilities.isSoftwareGl}
                        isMobileViewport={capabilities.isMobileViewport}
                        canVote={canVote}
                        onVoteOption={(idx) => void handleVote(poll.poll_id, idx)}
                        onContextLost={() => setContextLost(true)}
                      />
                    </Suspense>
                  </WebGLErrorBoundary>
                ) : (
                  <PollChart2DFallback poll={poll} />
                )}

                {/* Interactive Option Voting List */}
                <div className="space-y-2">
                  {poll.options.map((opt, idx) => {
                    const count = poll.vote_counts[idx] ?? 0;
                    const pct = poll.total_votes > 0 ? Math.round((count / poll.total_votes) * 100) : 0;
                    const isMine = poll.my_selected_option === idx;

                    return (
                      <button
                        key={`${poll.poll_id}-opt-${idx}`}
                        type="button"
                        disabled={!canVote || votingId === poll.poll_id}
                        onClick={() => void handleVote(poll.poll_id, idx)}
                        className={`flex w-full min-h-[42px] items-center justify-between gap-3 rounded-xl border px-3.5 py-2 text-left text-xs transition-colors ${
                          isMine
                            ? 'border-emerald-500/60 bg-emerald-500/10 text-[var(--text-primary)]'
                            : canVote
                              ? 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:border-indigo-500/60'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 text-[var(--text-secondary)]'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="font-mono text-[11px] font-bold text-indigo-500 dark:text-indigo-400">
                            {String.fromCharCode(65 + idx)}
                          </span>
                          <span className="truncate font-medium">{opt}</span>
                          {isMine && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />}
                        </span>
                        <span className="shrink-0 font-mono text-[11px] font-bold tabular-nums">
                          {count} ({pct}%)
                        </span>
                      </button>
                    );
                  })}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
