import React, { useState } from 'react';
import { X, PlusCircle, KeyRound, Copy, Check } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export function CreateClassModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { createClassroom } = useAuth();
  const { showToast } = useToast();
  const [courseCode, setCourseCode] = useState('');
  const [sectionName, setSectionName] = useState('');
  const [crNeedsApproval, setCrNeedsApproval] = useState(true);
  const [aiHintMode, setAiHintMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdCode, setCreatedCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!courseCode.trim() || !sectionName.trim()) {
      setError('Enter both a course code and section name.');
      return;
    }
    setSubmitting(true);
    try {
      const created = await createClassroom({
        courseCode,
        sectionName,
        crNeedsApproval,
        aiHintMode,
      });
      setCreatedCode(created.classroom.join_code);
      showToast({
        variant: 'success',
        title: `Created ${created.classroom.course_code}`,
        description: `Share join code ${created.classroom.join_code} with your section.`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create classroom.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async () => {
    if (!createdCode) return;
    await navigator.clipboard.writeText(createdCode);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const resetAndClose = () => {
    setCourseCode('');
    setSectionName('');
    setCreatedCode(null);
    setError(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4">
      <div className="glass-panel w-full max-w-md rounded-3xl p-6">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <PlusCircle className="h-5 w-5 text-violet-500 dark:text-violet-400" />
            <h2 className="text-lg font-bold text-[var(--text-primary)]">Create Classroom</h2>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Close modal"
            className="rounded-xl p-2 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {createdCode ? (
          <div className="mt-5 space-y-4">
            <p className="text-sm text-[var(--text-secondary)]">
              Your isolated digital classroom is ready. Students can enroll immediately using this section code:
            </p>
            <div className="flex items-center justify-between rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-3.5">
              <span className="font-mono text-2xl font-bold tracking-widest text-indigo-500 dark:text-indigo-400">
                {createdCode}
              </span>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--bg-surface-muted)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:opacity-90"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Copied' : 'Copy Code'}</span>
              </button>
            </div>
            <button
              type="button"
              onClick={resetAndClose}
              className="primary-gradient-btn w-full min-h-[44px] rounded-xl px-4 py-2.5 text-sm font-semibold"
            >
              Open Classroom Dashboard
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label htmlFor="course-code" className="block text-xs font-semibold text-[var(--text-secondary)]">
                Course Code
              </label>
              <input
                id="course-code"
                type="text"
                value={courseCode}
                onChange={(e) => setCourseCode(e.target.value)}
                placeholder="e.g. CSE-402"
                required
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-sm text-[var(--text-primary)] outline-none transition-colors focus:border-indigo-500"
              />
            </div>

            <div>
              <label htmlFor="section-name" className="block text-xs font-semibold text-[var(--text-secondary)]">
                Section & Subject Title
              </label>
              <input
                id="section-name"
                type="text"
                value={sectionName}
                onChange={(e) => setSectionName(e.target.value)}
                placeholder="e.g. Section A · Distributed Systems"
                required
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-sm text-[var(--text-primary)] outline-none transition-colors focus:border-indigo-500"
              />
            </div>

            <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <label className="flex cursor-pointer items-start justify-between gap-3">
                <div>
                  <span className="block text-sm font-semibold text-[var(--text-primary)]">
                    Require approval for CR routine edits
                  </span>
                  <span className="block text-xs text-[var(--text-muted)]">
                    CR schedule edits wait in your approval queue before publishing.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={crNeedsApproval}
                  onChange={(e) => setCrNeedsApproval(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-indigo-500"
                />
              </label>

              <div className="h-px bg-[var(--border-subtle)]" />

              <label className="flex cursor-pointer items-start justify-between gap-3">
                <div>
                  <span className="block text-sm font-semibold text-[var(--text-primary)]">
                    AI Hint-Only Tutor Mode
                  </span>
                  <span className="block text-xs text-[var(--text-muted)]">
                    Guides students with Socratic hints and slide page references.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={aiHintMode}
                  onChange={(e) => setAiHintMode(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-indigo-500"
                />
              </label>
            </div>

            {error && (
              <p className="text-xs font-medium text-red-500 dark:text-red-400" role="alert">
                {error}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={resetAndClose}
                className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="primary-gradient-btn min-h-[44px] rounded-xl px-5 py-2 text-sm font-semibold disabled:opacity-60"
              >
                {submitting ? 'Creating...' : 'Create Classroom'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export function JoinClassModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { joinClassroom, isPreviewMode } = useAuth();
  const { showToast } = useToast();
  const [joinCode, setJoinCode] = useState('');
  const [studentRoll, setStudentRoll] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!joinCode.trim()) {
      setError('Enter the section join code provided by your teacher.');
      return;
    }
    setSubmitting(true);
    try {
      const joined = await joinClassroom(joinCode, studentRoll);
      showToast({
        variant: 'success',
        title: `Joined ${joined.classroom.course_code}`,
        description: `Enrolled in ${joined.classroom.section_name}.`,
      });
      setJoinCode('');
      setStudentRoll('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to join classroom.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4">
      <div className="glass-panel w-full max-w-md rounded-3xl p-6">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <KeyRound className="h-5 w-5 text-emerald-500 dark:text-emerald-400" />
            <h2 className="text-lg font-bold text-[var(--text-primary)]">Join Classroom</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-xl p-2 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="join-code" className="block text-xs font-semibold text-[var(--text-secondary)]">
              Section Join Code
            </label>
            <input
              id="join-code"
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="e.g. ALG301"
              required
              className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 font-mono text-base uppercase tracking-widest text-[var(--text-primary)] outline-none transition-colors focus:border-indigo-500"
            />
            {isPreviewMode && (
              <p className="mt-1.5 text-xs text-[var(--text-muted)]">
                Preview codes available: <span className="font-mono font-semibold">ALG301</span> ·{' '}
                <span className="font-mono font-semibold">DBS304</span> ·{' '}
                <span className="font-mono font-semibold">LIN210</span>
              </p>
            )}
          </div>

          <div>
            <label htmlFor="student-roll" className="block text-xs font-semibold text-[var(--text-secondary)]">
              Student Roll / ID (Optional)
            </label>
            <input
              id="student-roll"
              type="text"
              value={studentRoll}
              onChange={(e) => setStudentRoll(e.target.value)}
              placeholder="e.g. 2104088"
              className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 font-mono text-sm text-[var(--text-primary)] outline-none transition-colors focus:border-indigo-500"
            />
          </div>

          {error && (
            <p className="text-xs font-medium text-red-500 dark:text-red-400" role="alert">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="primary-gradient-btn min-h-[44px] rounded-xl px-5 py-2 text-sm font-semibold disabled:opacity-60"
            >
              {submitting ? 'Joining...' : 'Join Section'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
