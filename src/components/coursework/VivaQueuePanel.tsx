import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, Check, RefreshCw, Users, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export function VivaQueuePanel() {
  const {
    activeMembership,
    snapshot,
    initializeVivaQueue,
    requestVivaSwap,
    respondVivaSwap,
  } = useAuth();
  const { showToast } = useToast();

  const [selectedSwapTarget, setSelectedSwapTarget] = useState('');
  const [busy, setBusy] = useState(false);

  if (!activeMembership || !snapshot) return null;

  const { member } = activeMembership;
  const isStaff = member.role === 'teacher' || member.role === 'monitor';
  const queue = snapshot.vivaQueue;

  const memberById = useMemo(
    () => new Map(snapshot.members.map((m) => [m.member_id, m])),
    [snapshot.members],
  );

  const myEntry = queue.find((q) => q.member_id === member.member_id) ?? null;

  // Incoming requests directed at me (or all pending requests if staff)
  const incomingRequests = queue.filter((q) => q.swap_target_id === member.member_id);
  const allPendingSwaps = queue.filter((q) => q.swap_target_id !== null);

  const handleInitQueue = async () => {
    setBusy(true);
    try {
      const added = await initializeVivaQueue();
      showToast({
        variant: 'success',
        title: added > 0 ? `Added ${added} student(s) to the viva queue` : 'All students are already queued',
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not populate viva queue',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRequestSwap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSwapTarget) return;
    setBusy(true);
    try {
      await requestVivaSwap(selectedSwapTarget);
      setSelectedSwapTarget('');
      showToast({
        variant: 'info',
        title: 'Swap request sent',
        description: 'Your classmate or teacher can now accept to swap serial numbers atomically.',
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Swap request failed',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRespondSwap = async (requesterMemberId: string, accept: boolean) => {
    setBusy(true);
    try {
      await respondVivaSwap(requesterMemberId, accept);
      showToast({
        variant: accept ? 'success' : 'info',
        title: accept ? 'Viva slots swapped!' : 'Swap request cleared',
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Swap response failed',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[var(--text-primary)]">
            Viva Queue & Atomic Slot Swaps
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Unique serial order enforced in PostgreSQL; peer swaps execute atomically via RPC.
          </p>
        </div>

        {isStaff && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleInitQueue()}
            className="primary-gradient-btn inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-semibold disabled:opacity-60"
          >
            <Users className="h-3.5 w-3.5" />
            <span>Populate Queue from Roster</span>
          </button>
        )}
      </div>

      {/* Incoming Swap Requests Banner */}
      {incomingRequests.length > 0 && (
        <div className="rounded-2xl border border-indigo-500/40 bg-indigo-500/10 p-4 space-y-3">
          <p className="text-xs font-bold text-indigo-600 dark:text-indigo-300">
            Incoming Viva Swap Request{incomingRequests.length > 1 ? 's' : ''}
          </p>
          {incomingRequests.map((req) => {
            const requester = memberById.get(req.member_id);
            return (
              <div
                key={req.queue_id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[var(--bg-surface)] px-4 py-3"
              >
                <p className="text-xs text-[var(--text-primary)]">
                  <strong>{requester?.full_name ?? 'Classmate'}</strong> (Serial{' '}
                  <span className="font-mono font-bold">#{req.serial_no}</span>) wants to swap with your slot (Serial{' '}
                  <span className="font-mono font-bold">#{myEntry?.serial_no}</span>).
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRespondSwap(req.member_id, true)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Accept Swap</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRespondSwap(req.member_id, false)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-60"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Decline</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Student Request Swap Control */}
      {myEntry && (
        <div className="glass-panel rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-[var(--text-muted)]">Your Viva Position</p>
              <p className="mt-0.5 text-2xl font-extrabold text-[var(--text-primary)] tabular-nums">
                Serial #{myEntry.serial_no}
              </p>
              {myEntry.swap_target_id && (
                <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
                  Pending swap request with{' '}
                  <strong>{memberById.get(myEntry.swap_target_id)?.full_name ?? 'classmate'}</strong>
                </p>
              )}
            </div>

            {myEntry.swap_target_id ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRespondSwap(member.member_id, false)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
              >
                <X className="h-3.5 w-3.5" />
                <span>Cancel Swap Request</span>
              </button>
            ) : (
              <form onSubmit={handleRequestSwap} className="flex flex-wrap items-center gap-2.5">
                <select
                  value={selectedSwapTarget}
                  onChange={(e) => setSelectedSwapTarget(e.target.value)}
                  className="h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)]"
                >
                  <option value="">Choose classmate to swap with...</option>
                  {queue
                    .filter((q) => q.member_id !== member.member_id)
                    .map((q) => {
                      const peer = memberById.get(q.member_id);
                      return (
                        <option key={q.queue_id} value={q.member_id}>
                          #{q.serial_no} — {peer?.full_name ?? 'Student'}
                        </option>
                      );
                    })}
                </select>
                <button
                  type="submit"
                  disabled={!selectedSwapTarget || busy}
                  className="primary-gradient-btn inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                  <span>Request Swap</span>
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Ordered Queue Table */}
      <div className="glass-panel overflow-hidden rounded-3xl">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            Viva Serial Order ({queue.length})
          </h3>
          {allPendingSwaps.length > 0 && (
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-amber-500">
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{allPendingSwaps.length} pending swap(s)</span>
            </span>
          )}
        </div>

        {queue.length === 0 ? (
          <p className="p-8 text-center text-xs text-[var(--text-muted)]">
            Viva queue is empty. Teachers or CRs can click &ldquo;Populate Queue from Roster&rdquo; to assign serial numbers.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                  <th className="px-5 py-3 font-semibold">Serial</th>
                  <th className="px-5 py-3 font-semibold">Student</th>
                  <th className="px-5 py-3 font-semibold">Roll</th>
                  <th className="px-5 py-3 font-semibold">Swap Status</th>
                  {isStaff && <th className="px-5 py-3 text-right font-semibold">Staff Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {queue.map((entry) => {
                  const student = memberById.get(entry.member_id);
                  const target = entry.swap_target_id ? memberById.get(entry.swap_target_id) : null;
                  const isMe = entry.member_id === member.member_id;

                  return (
                    <tr
                      key={entry.queue_id}
                      className={isMe ? 'bg-indigo-500/8' : undefined}
                    >
                      <td className="px-5 py-3.5 font-mono text-sm font-extrabold text-indigo-500 tabular-nums">
                        #{entry.serial_no}
                      </td>
                      <td className="px-5 py-3.5 font-semibold text-[var(--text-primary)]">
                        {student?.full_name ?? 'Student'}
                        {isMe && (
                          <span className="ml-2 font-mono text-[10px] font-bold text-emerald-500">
                            (You)
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-[var(--text-muted)]">
                        {student?.student_roll ?? '—'}
                      </td>
                      <td className="px-5 py-3.5">
                        {target ? (
                          <span className="font-medium text-amber-600 dark:text-amber-400">
                            Requested swap with {target.full_name}
                          </span>
                        ) : (
                          <span className="text-[var(--text-muted)]">Confirmed</span>
                        )}
                      </td>
                      {isStaff && (
                        <td className="px-5 py-3.5 text-right">
                          {target ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleRespondSwap(entry.member_id, true)}
                                className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                              >
                                Approve Swap
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleRespondSwap(entry.member_id, false)}
                                className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                              >
                                Clear
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-[var(--text-muted)]">—</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
