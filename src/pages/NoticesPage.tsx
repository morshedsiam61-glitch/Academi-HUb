import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Plus,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { useToast } from '../context/ToastContext';
import { UserAvatarArt } from '../components/art';
import { CornerTicks, formatRelativeTime } from '../components/dashboard/DashboardWidgets';
import { PageHeader } from '../components/ui/PageHeader';
import { PageEmptyState, PageSkeleton } from '../components/ui/PageStates';
import { useProgressiveWindow } from '../components/ui/VirtualWindowList';

type NoticeFilter = 'all' | 'urgent' | 'unread';

export function NoticesPage({ globalSearch }: { globalSearch: string }) {
  const { activeMembership, snapshot, snapshotLoading, createNotice, markNoticeRead } = useAuth();
  const { capabilities } = usePreferences();
  const { showToast } = useToast();

  const [filter, setFilter] = useState<NoticeFilter>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [isUrgent, setIsUrgent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const members = snapshot?.members ?? [];
  const notices = snapshot?.notices ?? [];
  const currentMember = activeMembership?.member;
  const canPost = currentMember?.role === 'teacher' || currentMember?.role === 'monitor';

  const filteredNotices = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return notices.filter((n) => {
      if (filter === 'urgent' && !n.is_urgent) return false;
      if (filter === 'unread' && currentMember && n.read_member_ids.includes(currentMember.member_id)) {
        return false;
      }
      if (q) {
        const hay = `${n.title} ${n.body} ${n.author_name ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [notices, filter, globalSearch, currentMember]);

  const {
    visibleItems: visibleNotices,
    hasMore: hasMoreNotices,
    remainingCount: remainingNoticesCount,
    sentinelRef: noticesSentinelRef,
    showMore: showMoreNotices,
  } = useProgressiveWindow(filteredNotices, 24, 24);

  if (!activeMembership) {
    return (
      <PageEmptyState
        illustration="notices"
        title="No classroom selected"
        description="Select or join a classroom to view section notices and read receipts."
      />
    );
  }

  if (snapshotLoading && !snapshot) {
    return <PageSkeleton variant="notices" />;
  }

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (title.trim().length < 2 || body.trim().length < 2) {
      setFormError('Enter a clear title and notice body.');
      return;
    }
    setSubmitting(true);
    try {
      await createNotice({ title, body, isUrgent });
      showToast({
        variant: 'success',
        title: isUrgent ? 'Urgent notice published' : 'Notice published',
        description: 'Section members can now view and acknowledge this update.',
      });
      setTitle('');
      setBody('');
      setIsUrgent(false);
      setComposerOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to post notice.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMarkRead = async (noticeId: string) => {
    try {
      await markNoticeRead(noticeId);
      showToast({ variant: 'success', title: 'Read receipt recorded' });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not record read receipt',
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const unreadCount = currentMember
    ? notices.filter((n) => !n.read_member_ids.includes(currentMember.member_id)).length
    : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        variant="notices"
        monoLabel="// notices"
        title="Notices &"
        accentWord="Read Receipts"
        description="Section-scoped announcements with live acknowledgement tracking and urgent alert thresholds."
        figCaption="fig. 04 · notices"
        meta={
          <>
            <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
            <span className="font-mono font-semibold text-[var(--text-secondary)]">
              {activeMembership.classroom.course_code}
            </span>
          </>
        }
        actions={
          canPost ? (
            <button
              type="button"
              onClick={() => setComposerOpen(true)}
              className="primary-gradient-btn btn-tactile inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-full px-5 py-2 text-xs font-semibold sm:text-sm"
            >
              <Plus className="h-4 w-4" />
              <span>Post Notice</span>
            </button>
          ) : undefined
        }
        footer={
          <div className="no-scrollbar flex flex-nowrap items-center gap-1 overflow-x-auto sm:flex-wrap">
            {(
              [
                { id: 'all', label: `All (${notices.length})` },
                { id: 'urgent', label: 'Urgent' },
                { id: 'unread', label: `Unread (${unreadCount})` },
              ] as const
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`relative inline-flex min-h-[40px] shrink-0 items-center whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'text-orange-600 dark:text-orange-300'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]/60 hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span>{tab.label}</span>
                  {active && (
                    <motion.span
                      layoutId={capabilities.prefersReducedMotion ? undefined : 'noticesFilterTab'}
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-x-2 bottom-0 h-[2.5px] rounded-full bg-gradient-to-r from-orange-500 via-amber-400 to-rose-400"
                    />
                  )}
                </button>
              );
            })}
          </div>
        }
      />

      {/* Notices Feed */}
      {filteredNotices.length === 0 ? (
        <PageEmptyState
          illustration="notices"
          title={notices.length === 0 ? 'No notices posted yet' : 'No notices match this filter'}
          description={
            filter === 'unread'
              ? 'You have acknowledged every notice in this classroom.'
              : 'Try switching filters or post a new announcement for the section.'
          }
          actionLabel={canPost ? 'Post Notice' : filter !== 'all' ? 'Show All Notices' : undefined}
          onAction={
            canPost
              ? () => setComposerOpen(true)
              : filter !== 'all'
                ? () => setFilter('all')
                : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          {visibleNotices.map((notice, idx) => {
            const isRead = currentMember
              ? notice.read_member_ids.includes(currentMember.member_id)
              : false;
            const totalMembers = Math.max(1, members.length);
            const readCount = notice.read_member_ids.length;
            const readPct = Math.min(100, Math.round((readCount / totalMembers) * 100));
            const isExpanded = expandedId === notice.notice_id;

            const readMembers = members.filter((m) => notice.read_member_ids.includes(m.member_id));
            const unreadMembers = members.filter((m) => !notice.read_member_ids.includes(m.member_id));

            return (
              <motion.article
                key={notice.notice_id}
                initial={capabilities.prefersReducedMotion ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.34,
                  delay: capabilities.prefersReducedMotion ? 0 : Math.min(idx * 0.05, 0.3),
                  ease: [0.16, 1, 0.3, 1],
                }}
                className={`glass-panel relative overflow-hidden rounded-2xl p-4 sm:p-6 ${
                  notice.is_urgent
                    ? 'border border-orange-500/45 shadow-[0_0_28px_-12px_rgba(255,106,43,0.45)]'
                    : ''
                }`}
              >
                <CornerTicks color={notice.is_urgent ? 'rgba(255, 106, 43, 0.45)' : undefined} />
                {notice.is_urgent && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-rose-500 via-orange-500 to-amber-400"
                  />
                )}

                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {!isRead && (
                        <span
                          title="Unread notice"
                          className="inline-flex h-2 w-2 rounded-full bg-orange-500 shadow-[0_0_8px_#FF6A2B]"
                        />
                      )}
                      {notice.is_urgent && (
                        <>
                          <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/12 px-2 py-0.5 font-bold text-rose-600 dark:text-rose-300">
                            <AlertTriangle className="h-3 w-3 animate-pulse" />
                            <span>Urgent</span>
                          </span>
                        </>
                      )}
                      <span className="font-semibold text-[var(--text-secondary)]">
                        {notice.author_name}
                      </span>
                      <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                      <span className="text-[var(--text-muted)]">
                        {notice.author_role === 'teacher' ? 'Teacher' : 'CR'}
                      </span>
                      <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                      <span
                        title={new Date(notice.created_at).toLocaleString()}
                        className="font-mono text-[var(--text-muted)]"
                      >
                        {formatRelativeTime(notice.created_at)}
                      </span>
                    </div>

                    <h2 className="font-display mt-2 text-lg font-bold text-[var(--text-primary)]">
                      {notice.title}
                    </h2>
                    <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[var(--text-secondary)]">
                      {notice.body}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {isRead ? (
                      <span className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                        <CheckCheck className="h-4 w-4" />
                        <span>Acknowledged</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleMarkRead(notice.notice_id)}
                        className="primary-gradient-btn btn-tactile min-h-[44px] whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold"
                      >
                        Mark as Read
                      </button>
                    )}
                  </div>
                </div>

                {/* Read Receipt Progress Bar + Avatar Stack (Teacher & CR visibility) */}
                {canPost && (
                  <div className="mt-5 border-t border-[var(--border-subtle)] pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="flex flex-wrap items-center gap-2.5">
                        {/* Overlapping Read-Receipt Avatar Stack */}
                        {readMembers.length > 0 && (
                          <div className="flex -space-x-2" aria-label={`${readMembers.length} members read`}>
                            {readMembers.slice(0, 5).map((m) => (
                              <div
                                key={m.member_id}
                                title={m.full_name}
                                className="rounded-full ring-2 ring-[var(--bg-surface)]"
                              >
                                <UserAvatarArt name={m.full_name} role={m.role} size="xs" />
                              </div>
                            ))}
                            {readMembers.length > 5 && (
                              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface-muted)] font-mono text-[10px] font-bold text-[var(--text-primary)] ring-2 ring-[var(--bg-surface)]">
                                +{readMembers.length - 5}
                              </span>
                            )}
                          </div>
                        )}

                        <span className="font-semibold text-[var(--text-secondary)]">
                          Read Receipts
                        </span>
                        <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                        <span className="font-mono tabular-nums text-[var(--text-primary)]">
                          {readCount} / {members.length} ({readPct}%)
                        </span>
                        {notice.is_urgent && readPct < 60 && (
                          <>
                            <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                            <span className="font-semibold text-amber-600 dark:text-amber-400">
                              Below 60% urgent threshold
                            </span>
                          </>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : notice.notice_id)}
                        className="inline-flex min-h-[36px] items-center gap-1 text-xs font-semibold text-orange-600 hover:underline dark:text-orange-400"
                      >
                        <span>{isExpanded ? 'Hide Roster' : 'Inspect Roster'}</span>
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>

                    <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-muted)]">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          readPct >= 80
                            ? 'bg-emerald-500'
                            : readPct >= 60
                              ? 'bg-orange-400'
                              : 'bg-amber-500'
                        }`}
                        style={{ width: `${readPct}%` }}
                      />
                    </div>

                    {isExpanded && (
                      <div className="mt-4 grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
                        <div>
                          <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                            Read ({readMembers.length})
                          </p>
                          <ul className="mt-2 space-y-1.5 text-xs text-[var(--text-secondary)]">
                            {readMembers.map((m) => (
                              <li key={m.member_id} className="flex items-center justify-between gap-2">
                                <span className="flex items-center gap-2 truncate">
                                  <UserAvatarArt name={m.full_name} role={m.role} size="xs" />
                                  <span className="truncate">{m.full_name}</span>
                                </span>
                                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                                  {m.student_roll ?? m.role}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                            Not Yet Read ({unreadMembers.length})
                          </p>
                          {unreadMembers.length === 0 ? (
                            <p className="mt-2 text-xs text-[var(--text-muted)]">
                              Everyone in this section has acknowledged this notice.
                            </p>
                          ) : (
                            <ul className="mt-2 space-y-1.5 text-xs text-[var(--text-secondary)]">
                              {unreadMembers.map((m) => (
                                <li key={m.member_id} className="flex items-center justify-between gap-2">
                                  <span className="flex items-center gap-2 truncate">
                                    <UserAvatarArt name={m.full_name} role={m.role} size="xs" />
                                    <span className="truncate">{m.full_name}</span>
                                  </span>
                                  <span className="font-mono text-[11px] text-[var(--text-muted)]">
                                    {m.student_roll ?? m.role}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </motion.article>
            );
          })}
          {hasMoreNotices && (
            <div ref={noticesSentinelRef} className="flex justify-center pt-2">
              <button
                type="button"
                onClick={showMoreNotices}
                className="min-h-[40px] rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-orange-500/50 hover:text-[var(--text-primary)]"
              >
                Load more notices ({remainingNoticesCount} remaining)
              </button>
            </div>
          )}
        </div>
      )}

      {/* Compose Notice Modal with Floating-Label Inputs & Urgent Switch */}
      {composerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="compose-notice-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
        >
          <div className="glass-panel relative w-full max-w-lg rounded-3xl p-6">
            <CornerTicks color="rgba(255, 106, 43, 0.45)" />
            <div className="flex items-center justify-between">
              <div>
                <p className="font-mono text-[11px] font-bold text-orange-500">
                  // broadcast announcement
                </p>
                <h2 id="compose-notice-title" className="font-display text-lg font-bold text-[var(--text-primary)]">
                  Publish Section Notice
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                aria-label="Close composer"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handlePublish} className="mt-5 space-y-4">
              {/* Floating-Label Headline Input */}
              <div className="relative">
                <input
                  id="notice-title"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder=" "
                  className="peer w-full min-h-[52px] rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 pb-2 pt-5 text-sm text-[var(--text-primary)] outline-none transition-colors focus:border-orange-500"
                />
                <label
                  htmlFor="notice-title"
                  className="pointer-events-none absolute left-4 top-1.5 text-[10px] font-bold uppercase tracking-wider text-orange-500 transition-all peer-placeholder-shown:top-4 peer-placeholder-shown:text-xs peer-placeholder-shown:font-medium peer-placeholder-shown:normal-case peer-placeholder-shown:tracking-normal peer-placeholder-shown:text-[var(--text-muted)] peer-focus:top-1.5 peer-focus:text-[10px] peer-focus:font-bold peer-focus:uppercase peer-focus:tracking-wider peer-focus:text-orange-500"
                >
                  Headline (e.g. Lab Room Relocated to Hall 402)
                </label>
              </div>

              {/* Floating-Label Details Textarea */}
              <div className="relative">
                <textarea
                  id="notice-body"
                  rows={4}
                  required
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder=" "
                  className="peer w-full rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 pb-3 pt-6 text-sm text-[var(--text-primary)] outline-none transition-colors focus:border-orange-500"
                />
                <label
                  htmlFor="notice-body"
                  className="pointer-events-none absolute left-4 top-2 text-[10px] font-bold uppercase tracking-wider text-orange-500 transition-all peer-placeholder-shown:top-4 peer-placeholder-shown:text-xs peer-placeholder-shown:font-medium peer-placeholder-shown:normal-case peer-placeholder-shown:tracking-normal peer-placeholder-shown:text-[var(--text-muted)] peer-focus:top-2 peer-focus:text-[10px] peer-focus:font-bold peer-focus:uppercase peer-focus:tracking-wider peer-focus:text-orange-500"
                >
                  Announcement details, times, or room notes
                </label>
              </div>

              {/* Pill Urgent Switch Toggle */}
              <button
                type="button"
                role="switch"
                aria-checked={isUrgent}
                onClick={() => setIsUrgent((u) => !u)}
                className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition-colors ${
                  isUrgent
                    ? 'border-orange-500/50 bg-orange-500/10'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-orange-500/40'
                }`}
              >
                <div>
                  <span className="block text-sm font-semibold text-[var(--text-primary)]">
                    Mark as Urgent
                  </span>
                  <span className="block text-xs text-[var(--text-muted)]">
                    Highlights notice with an urgent pulse and tracks the 60% read threshold.
                  </span>
                </div>
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    isUrgent ? 'bg-orange-500' : 'bg-[var(--border-strong)]'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                      isUrgent ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </span>
              </button>

              {formError && (
                <p role="alert" className="text-xs font-medium text-red-500 dark:text-red-400">
                  {formError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setComposerOpen(false)}
                  className="min-h-[44px] rounded-full px-4 py-2 text-sm font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="primary-gradient-btn btn-tactile min-h-[44px] rounded-full px-5 py-2 text-sm font-semibold disabled:opacity-60"
                >
                  {submitting ? 'Publishing...' : 'Publish Notice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
