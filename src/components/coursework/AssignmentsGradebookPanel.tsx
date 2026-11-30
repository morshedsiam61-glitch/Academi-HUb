import React, { useMemo, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Clock,
  FileUp,
  Lock,
  Mail,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { usePreferences } from '../../context/PreferencesContext';
import { useToast } from '../../context/ToastContext';
import type { DeadlineReminderPreview, RubricCriterion } from '../../types/academic';
import { BandiMascot } from '../mascot/BandiMascot';
import { formatDeadlineCountdown, MiniProgressRing } from '../dashboard/DashboardWidgets';
import { PageEmptyState } from '../ui/PageStates';
import { fireSubmissionConfetti } from '../../utils/confetti';

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function AssignmentsGradebookPanel() {
  const {
    activeMembership,
    snapshot,
    createAssignment,
    submitAssignment,
    gradeSubmission,
    runDeadlineReminders,
  } = useAuth();
  const { capabilities } = usePreferences();
  const { showToast } = useToast();

  // Teacher: create assignment with rubric
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [dueLocal, setDueLocal] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() + 48 * 3600 * 1000)),
  );
  const [rubricDraft, setRubricDraft] = useState<RubricCriterion[]>([
    { id: 'r1', label: 'Correctness & Proofs', maxPoints: 50, description: 'Logical validity and edge cases' },
    { id: 'r2', label: 'Complexity & Implementation', maxPoints: 30, description: 'Runtime bounds and clean structure' },
    { id: 'r3', label: 'Clarity & Presentation', maxPoints: 20, description: 'Readable explanation and references' },
  ]);
  const [creating, setCreating] = useState(false);

  // Student submission state
  const [selectedAssignId, setSelectedAssignId] = useState<string>('');
  const [submitUrl, setSubmitUrl] = useState('');
  const [submitFile, setSubmitFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [justSubmitted, setJustSubmitted] = useState(false);

  // Teacher private grading state
  const [gradeInputs, setGradeInputs] = useState<Record<string, { marks: string; feedback: string }>>({});
  const [savingGradeKey, setSavingGradeKey] = useState<string | null>(null);

  // Hourly pg_cron deadline email tester (p_now)
  const [pNowInput, setPNowInput] = useState(() => toLocalDateTimeInput(new Date()));
  const [cronBusy, setCronBusy] = useState(false);
  const [cronPreview, setCronPreview] = useState<DeadlineReminderPreview[] | null>(null);
  const [cronSummary, setCronSummary] = useState<string | null>(null);

  if (!activeMembership || !snapshot) return null;

  const { member } = activeMembership;
  const isTeacher = member.role === 'teacher';
  const assignments = snapshot.assignments;
  const submissions = snapshot.submissions;

  const activeAssign = useMemo(() => {
    if (selectedAssignId) {
      return assignments.find((a) => a.assign_id === selectedAssignId) ?? assignments[0] ?? null;
    }
    return assignments[0] ?? null;
  }, [assignments, selectedAssignId]);

  const activeSubmissions = useMemo(() => {
    if (!activeAssign) return [];
    return submissions.filter((s) => s.assign_id === activeAssign.assign_id);
  }, [submissions, activeAssign]);

  const mySubmission = useMemo(() => {
    if (!activeAssign) return null;
    return (
      activeSubmissions.find((s) => s.member_id === member.member_id) ?? null
    );
  }, [activeSubmissions, activeAssign, member.member_id]);

  const totalRubricPoints = activeAssign
    ? activeAssign.rubric_rules.reduce((sum, r) => sum + Number(r.maxPoints || 0), 0) || 100
    : 100;

  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    const validRubric = rubricDraft.filter((r) => r.label.trim().length > 0 && r.maxPoints > 0);
    if (!title.trim() || validRubric.length === 0) {
      showToast({ variant: 'error', title: 'Enter an assignment title and at least one rubric criterion.' });
      return;
    }
    setCreating(true);
    try {
      await createAssignment({
        title: title.trim(),
        dueAt: new Date(dueLocal).toISOString(),
        rubricRules: validRubric,
      });
      setTitle('');
      setShowCreate(false);
      showToast({ variant: 'success', title: 'Assignment published with rubric' });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not create assignment',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setCreating(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAssign) return;
    if (!submitUrl.trim() && !submitFile) {
      showToast({ variant: 'error', title: 'Attach a PDF or enter a submission link.' });
      return;
    }
    setSubmitting(true);
    try {
      await submitAssignment({
        assignId: activeAssign.assign_id,
        fileUrl: submitUrl.trim(),
        pdfFile: submitFile,
      });
      setSubmitUrl('');
      setSubmitFile(null);
      fireSubmissionConfetti(capabilities.prefersReducedMotion);
      setJustSubmitted(true);
      window.setTimeout(() => setJustSubmitted(false), 3800);
      showToast({
        variant: 'success',
        title: 'Assignment submitted!',
        description: 'Your submission is locked privately for teacher grading.',
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Submission failed',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveGrade = async (assignId: string, studentMemberId: string) => {
    const key = `${assignId}:${studentMemberId}`;
    const draft = gradeInputs[key];
    const existing = activeSubmissions.find((s) => s.member_id === studentMemberId);
    const marksNum = Number(draft?.marks ?? existing?.marks ?? 0);
    const feedback = draft?.feedback ?? existing?.feedback ?? '';
    if (Number.isNaN(marksNum) || marksNum < 0) {
      showToast({ variant: 'error', title: 'Enter a valid numeric score.' });
      return;
    }
    setSavingGradeKey(key);
    try {
      await gradeSubmission({
        assignId,
        studentMemberId,
        marks: marksNum,
        feedback,
      });
      showToast({ variant: 'success', title: 'Private grade & feedback saved' });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Grade update failed',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setSavingGradeKey(null);
    }
  };

  const handleRunCron = async (dryRun: boolean) => {
    setCronBusy(true);
    try {
      const pNowIso = new Date(pNowInput).toISOString();
      const res = await runDeadlineReminders({ pNowIso, dryRun });
      setCronPreview(res.reminders);
      setCronSummary(res.message);
      showToast({
        variant: dryRun ? 'info' : 'success',
        title: dryRun ? 'Deadline window evaluated' : 'Deadline reminders processed',
        description: res.message,
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Deadline check failed',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setCronBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {justSubmitted && (
        <div className="glass-panel flex flex-col items-center justify-between gap-4 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-5 py-4 sm:flex-row">
          <div className="flex items-center gap-4">
            <BandiMascot pose="jump" size="sm" className="shrink-0" />
            <div>
              <p className="font-display text-sm font-bold text-[var(--text-primary)]">
                Woohoo! Submission locked in!
              </p>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Bandi is cheering for you — your work is saved privately for teacher grading.
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[var(--text-primary)]">
            Assignments, Rubric & Private Gradebook
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Marks and feedback are strictly private to the teacher and submitting student via PostgreSQL RLS.
          </p>
        </div>

        {isTeacher && (
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="primary-gradient-btn inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-semibold"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Assignment</span>
          </button>
        )}
      </div>

      {/* Teacher Assignment + Rubric Creator */}
      {showCreate && isTeacher && (
        <form onSubmit={handleCreateAssignment} className="glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">Create Assignment & Rubric</h3>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                Assignment Title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Problem Set 5: Shortest Paths & Bellman-Ford"
                className="mt-1.5 h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                Due Date & Time
              </label>
              <input
                type="datetime-local"
                required
                value={dueLocal}
                onChange={(e) => setDueLocal(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 font-mono text-xs text-[var(--text-primary)] outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-[var(--text-secondary)]">
                Rubric Criteria (Total:{' '}
                <span className="font-mono text-indigo-500">
                  {rubricDraft.reduce((s, r) => s + Number(r.maxPoints || 0), 0)} pts
                </span>
                )
              </label>
              <button
                type="button"
                onClick={() =>
                  setRubricDraft([
                    ...rubricDraft,
                    { id: `r-${Date.now()}`, label: '', maxPoints: 10, description: '' },
                  ])
                }
                className="text-xs font-semibold text-indigo-500 hover:underline"
              >
                + Add Criterion
              </button>
            </div>
            {rubricDraft.map((rule, idx) => (
              <div key={rule.id} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                <input
                  type="text"
                  value={rule.label}
                  onChange={(e) => {
                    const next = [...rubricDraft];
                    next[idx] = { ...rule, label: e.target.value };
                    setRubricDraft(next);
                  }}
                  placeholder="Criterion name"
                  className="h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs sm:col-span-5"
                />
                <input
                  type="text"
                  value={rule.description ?? ''}
                  onChange={(e) => {
                    const next = [...rubricDraft];
                    next[idx] = { ...rule, description: e.target.value };
                    setRubricDraft(next);
                  }}
                  placeholder="Grading notes (optional)"
                  className="h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs sm:col-span-4"
                />
                <div className="flex items-center gap-2 sm:col-span-3">
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={rule.maxPoints}
                    onChange={(e) => {
                      const next = [...rubricDraft];
                      next[idx] = { ...rule, maxPoints: Number(e.target.value) };
                      setRubricDraft(next);
                    }}
                    className="h-9 w-20 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 font-mono text-xs"
                  />
                  <span className="text-[11px] text-[var(--text-muted)]">pts</span>
                  {rubricDraft.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setRubricDraft(rubricDraft.filter((_, i) => i !== idx))}
                      className="ml-auto rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={creating}
              className="primary-gradient-btn min-h-[40px] rounded-xl px-5 py-2 text-xs font-semibold disabled:opacity-60"
            >
              {creating ? 'Publishing...' : 'Publish Assignment'}
            </button>
          </div>
        </form>
      )}

      {/* Assignment Selector + Detail Split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left List: Restyled Assignment Cards with Urgency Chips & Progress Rings */}
        <div className="space-y-2.5 lg:col-span-4">
          {assignments.length === 0 ? (
            <PageEmptyState
              illustration="coursework"
              title="No assignments posted yet"
              description={
                isTeacher
                  ? 'Create your first assignment with a custom grading rubric to begin collecting submissions.'
                  : 'Your instructor has not posted any assignments for this section yet.'
              }
              actionLabel={isTeacher ? 'New Assignment' : undefined}
              onAction={isTeacher ? () => setShowCreate(true) : undefined}
            />
          ) : (
            assignments.map((a) => {
              const selected = activeAssign?.assign_id === a.assign_id;
              const countdown = formatDeadlineCountdown(a.due_at, Date.now());
              const mySub = submissions.find(
                (s) => s.assign_id === a.assign_id && s.member_id === member.member_id,
              );
              const countForAssign = submissions.filter((s) => s.assign_id === a.assign_id).length;
              const learnerCount = Math.max(
                1,
                snapshot.members.filter((m) => m.role !== 'teacher').length,
              );
              const maxPts =
                a.rubric_rules.reduce((sum, r) => sum + Number(r.maxPoints || 0), 0) || 100;

              const ringPct = isTeacher
                ? Math.min(100, Math.round((countForAssign / learnerCount) * 100))
                : mySub
                  ? mySub.marks !== null
                    ? Math.min(100, Math.round((mySub.marks / maxPts) * 100))
                    : 100
                  : 0;
              const ringColor = isTeacher
                ? ringPct >= 75
                  ? '#10B981'
                  : ringPct >= 35
                    ? '#F59E0B'
                    : '#6366F1'
                : mySub
                  ? '#10B981'
                  : countdown.urgency === 'overdue'
                    ? '#EF4444'
                    : '#F59E0B';

              const urgencyChip = !isTeacher && mySub
                ? {
                    label: mySub.marks !== null ? `Graded ${mySub.marks}/${maxPts}` : 'Submitted',
                    cls: 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
                  }
                : countdown.urgency === 'overdue'
                  ? {
                      label: countdown.label,
                      cls: 'border-rose-500/40 bg-rose-500/12 text-rose-700 dark:text-rose-300',
                    }
                  : countdown.urgency === 'urgent'
                    ? {
                        label: countdown.label,
                        cls: 'border-amber-500/45 bg-amber-500/15 text-amber-700 dark:text-amber-300',
                      }
                    : {
                        label: countdown.label,
                        cls: 'border-cyan-500/35 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300',
                      };

              return (
                <button
                  key={a.assign_id}
                  type="button"
                  onClick={() => setSelectedAssignId(a.assign_id)}
                  className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-4 text-left transition-all ${
                    selected
                      ? 'border-amber-500/60 bg-amber-500/10 shadow-[0_0_24px_-10px_rgba(245,158,11,0.5)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:-translate-y-0.5 hover:border-amber-500/40'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${urgencyChip.cls}`}
                      >
                        <Clock className="h-2.5 w-2.5" />
                        {urgencyChip.label}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--text-muted)]">
                        {new Date(a.due_at).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                        })}
                      </span>
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-sm font-bold text-[var(--text-primary)]">
                      {a.title}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                      {isTeacher
                        ? `${countForAssign}/${learnerCount} submitted · ${maxPts} pts`
                        : mySub
                          ? mySub.marks !== null
                            ? `Score ${mySub.marks} / ${maxPts} pts`
                            : 'Awaiting teacher grade'
                          : `Pending · ${maxPts} pts`}
                    </p>
                  </div>

                  <div className="relative flex shrink-0 items-center justify-center">
                    <MiniProgressRing value={ringPct} color={ringColor} size={42} strokeWidth={4} />
                    <span className="pointer-events-none absolute font-mono text-[10px] font-bold text-[var(--text-primary)] tabular-nums">
                      {ringPct}%
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Right Detail: Rubric + Submission / Private Gradebook */}
        <div className="space-y-5 lg:col-span-8">
          {activeAssign ? (
            <>
              <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-[var(--text-primary)]">
                      {activeAssign.title}
                    </h3>
                    <p className="mt-1 font-mono text-xs text-[var(--text-muted)]">
                      Due{' '}
                      {new Date(activeAssign.due_at).toLocaleString(undefined, {
                        weekday: 'short',
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      · {totalRubricPoints} total points
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    <Lock className="h-3.5 w-3.5" />
                    <span>Private Gradebook</span>
                  </span>
                </div>

                {/* Rubric Table */}
                <div className="overflow-x-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                        <th className="px-3.5 py-2.5 font-semibold">Rubric Criterion</th>
                        <th className="px-3.5 py-2.5 font-semibold">Expectation</th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">Max Points</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {activeAssign.rubric_rules.map((r) => (
                        <tr key={r.id}>
                          <td className="px-3.5 py-2.5 font-semibold text-[var(--text-primary)]">
                            {r.label}
                          </td>
                          <td className="px-3.5 py-2.5 text-[var(--text-secondary)]">
                            {r.description || 'Evaluated per lecture standards'}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono font-bold text-indigo-500 tabular-nums">
                            {r.maxPoints}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Student / CR Submission Box + Own Private Grade */}
                {!isTeacher && (
                  <div className="space-y-4 border-t border-[var(--border-subtle)] pt-4">
                    {mySubmission && (
                      <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/8 p-4 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="h-4 w-4" />
                            <span>Your Private Submission Recorded</span>
                          </span>
                          <span className="font-mono text-[11px] text-[var(--text-muted)]">
                            {new Date(mySubmission.submitted_at).toLocaleString()}
                          </span>
                        </div>
                        <p className="truncate font-mono text-xs text-[var(--text-secondary)]">
                          File / Link: {mySubmission.file_url}
                        </p>
                        <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
                          <span className="font-semibold text-[var(--text-primary)]">
                            Private Grade:{' '}
                            <span className="font-mono text-indigo-500 dark:text-indigo-400">
                              {mySubmission.marks !== null
                                ? `${mySubmission.marks} / ${totalRubricPoints}`
                                : 'Awaiting Teacher Grade'}
                            </span>
                          </span>
                          {mySubmission.similarity_pct !== null && (
                            <span className="font-mono text-[11px] text-[var(--text-muted)]">
                              Similarity: {mySubmission.similarity_pct}%
                            </span>
                          )}
                        </div>
                        {mySubmission.feedback && (
                          <p className="rounded-xl bg-[var(--bg-canvas)] p-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                            <strong className="text-[var(--text-primary)]">Teacher Feedback:</strong>{' '}
                            {mySubmission.feedback}
                          </p>
                        )}
                      </div>
                    )}

                    <form onSubmit={handleSubmit} className="space-y-3">
                      <p className="text-xs font-semibold text-[var(--text-primary)]">
                        {mySubmission ? 'Resubmit Updated Work' : 'Submit Assignment'}
                      </p>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <input
                          type="url"
                          value={submitUrl}
                          onChange={(e) => setSubmitUrl(e.target.value)}
                          placeholder="Paste GitHub / PDF / Drive link..."
                          className="h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] outline-none focus:border-indigo-500"
                        />
                        <label className="flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 text-xs font-medium text-[var(--text-secondary)] hover:border-indigo-500">
                          <FileUp className="h-4 w-4 text-indigo-500" />
                          <span className="truncate">
                            {submitFile ? submitFile.name : 'Or attach PDF file'}
                          </span>
                          <input
                            type="file"
                            accept="application/pdf,.pdf"
                            onChange={(e) => setSubmitFile(e.target.files?.[0] ?? null)}
                            className="hidden"
                          />
                        </label>
                      </div>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="primary-gradient-btn inline-flex min-h-[42px] items-center gap-2 rounded-xl px-5 py-2 text-xs font-semibold disabled:opacity-60"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>{submitting ? 'Submitting...' : mySubmission ? 'Update Submission' : 'Submit Assignment'}</span>
                      </button>
                    </form>
                  </div>
                )}

                {/* Teacher Private Gradebook Table */}
                {isTeacher && (
                  <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
                    <div className="flex items-center justify-between">
                      <h4 className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                        <ShieldCheck className="h-4 w-4 text-indigo-500" />
                        <span>Private Student Submissions ({activeSubmissions.length})</span>
                      </h4>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        Visible only to you & each owner student
                      </span>
                    </div>

                    {activeSubmissions.length === 0 ? (
                      <p className="py-4 text-center text-xs text-[var(--text-muted)]">
                        No student submissions received for this assignment yet.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {activeSubmissions.map((sub) => {
                          const key = `${sub.assign_id}:${sub.member_id}`;
                          const draft = gradeInputs[key] ?? {
                            marks: sub.marks !== null ? String(sub.marks) : '',
                            feedback: sub.feedback ?? '',
                          };

                          return (
                            <div
                              key={key}
                              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-3"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <p className="text-xs font-bold text-[var(--text-primary)]">
                                    {sub.student_name}
                                    {sub.student_roll && (
                                      <span className="ml-2 font-mono text-[11px] text-[var(--text-muted)]">
                                        {sub.student_roll}
                                      </span>
                                    )}
                                  </p>
                                  <p className="mt-0.5 truncate font-mono text-[11px] text-indigo-500 dark:text-indigo-400">
                                    {sub.file_url}
                                  </p>
                                </div>
                                <div className="text-right font-mono text-[11px] text-[var(--text-muted)]">
                                  <p>{new Date(sub.submitted_at).toLocaleDateString()}</p>
                                  {sub.similarity_pct !== null && (
                                    <p className={sub.similarity_pct > 25 ? 'text-red-500 font-bold' : ''}>
                                      Similarity {sub.similarity_pct}%
                                    </p>
                                  )}
                                </div>
                              </div>

                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                                <div className="flex items-center gap-1.5 sm:col-span-3">
                                  <input
                                    type="number"
                                    min={0}
                                    max={totalRubricPoints}
                                    step="0.5"
                                    value={draft.marks}
                                    onChange={(e) =>
                                      setGradeInputs((prev) => ({
                                        ...prev,
                                        [key]: { ...draft, marks: e.target.value },
                                      }))
                                    }
                                    placeholder="Marks"
                                    className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 font-mono text-xs"
                                  />
                                  <span className="shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
                                    /{totalRubricPoints}
                                  </span>
                                </div>
                                <input
                                  type="text"
                                  value={draft.feedback}
                                  onChange={(e) =>
                                    setGradeInputs((prev) => ({
                                      ...prev,
                                      [key]: { ...draft, feedback: e.target.value },
                                    }))
                                  }
                                  placeholder="Private rubric feedback..."
                                  className="h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs sm:col-span-6"
                                />
                                <button
                                  type="button"
                                  disabled={savingGradeKey === key}
                                  onClick={() => void handleSaveGrade(sub.assign_id, sub.member_id)}
                                  className="h-9 rounded-xl bg-indigo-500 px-3 text-xs font-semibold text-white hover:bg-indigo-600 disabled:opacity-60 sm:col-span-3"
                                >
                                  {savingGradeKey === key ? 'Saving...' : 'Save Grade'}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Teacher Hourly pg_cron Deadline Email Dispatcher (p_now) */}
              {isTeacher && (
                <div className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                        <BellRing className="h-4 w-4 text-amber-500" />
                        <span>Hourly pg_cron Deadline Reminders (p_now)</span>
                      </h3>
                      <p className="mt-1 text-xs text-[var(--text-muted)]">
                        Evaluates unsubmitted students in the 48h, 24h, and 2h windows at any p_now timestamp.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-end gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--text-secondary)]">
                        Evaluation Clock (p_now)
                      </label>
                      <input
                        type="datetime-local"
                        value={pNowInput}
                        onChange={(e) => setPNowInput(e.target.value)}
                        className="mt-1 h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 font-mono text-xs text-[var(--text-primary)]"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const targetDue = new Date(activeAssign.due_at).getTime();
                        setPNowInput(toLocalDateTimeInput(new Date(targetDue - 23.5 * 3600 * 1000)));
                      }}
                      className="h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      Jump to 24h Window
                    </button>

                    <button
                      type="button"
                      disabled={cronBusy}
                      onClick={() => void handleRunCron(true)}
                      className="h-9 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] disabled:opacity-60"
                    >
                      Dry-Run Preview
                    </button>

                    <button
                      type="button"
                      disabled={cronBusy}
                      onClick={() => void handleRunCron(false)}
                      className="primary-gradient-btn inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold disabled:opacity-60"
                    >
                      <Mail className="h-3.5 w-3.5" />
                      <span>{cronBusy ? 'Running...' : 'Dispatch Reminders'}</span>
                    </button>
                  </div>

                  {cronSummary && (
                    <p className="text-xs font-medium text-indigo-500 dark:text-indigo-400">
                      {cronSummary}
                    </p>
                  )}

                  {cronPreview && cronPreview.length > 0 && (
                    <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4">
                      {cronPreview.map((r) => (
                        <div
                          key={`${r.assign_id}-${r.member_id}-${r.window_label}`}
                          className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                        >
                          <div>
                            <p className="font-semibold text-[var(--text-primary)]">
                              {r.full_name} <span className="font-mono text-[11px] text-[var(--text-muted)]">({r.email})</span>
                            </p>
                            <p className="text-[11px] text-[var(--text-secondary)]">{r.assign_title}</p>
                          </div>
                          <span className="font-mono text-xs font-bold text-amber-500">
                            {r.window_label} window
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
