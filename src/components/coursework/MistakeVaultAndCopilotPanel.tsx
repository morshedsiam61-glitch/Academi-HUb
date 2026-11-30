import React, { useMemo, useState } from 'react';
import {
  BookMarked,
  CheckCircle2,
  Lock,
  Megaphone,
  Plus,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import type { BroadcastDraft } from '../../types/academic';

interface MistakeVaultAndCopilotPanelProps {
  onOpenAiTutor?: () => void;
}

export function MistakeVaultAndCopilotPanel({
  onOpenAiTutor,
}: MistakeVaultAndCopilotPanelProps) {
  const {
    activeMembership,
    snapshot,
    addMistakeVault,
    deleteMistakeVault,
    draftCrBroadcast,
    createNotice,
  } = useAuth();
  const { showToast } = useToast();

  // Personal Mistake Vault state
  const [conceptTag, setConceptTag] = useState('');
  const [selectedFileId, setSelectedFileId] = useState('');
  const [vaultBusy, setVaultBusy] = useState(false);

  // CR Broadcast Copilot state
  const [roughNotes, setRoughNotes] = useState('');
  const [tone, setTone] = useState<'formal' | 'urgent' | 'friendly'>('formal');
  const [draft, setDraft] = useState<BroadcastDraft | null>(null);
  const [drafting, setDrafting] = useState(false);
  const [publishing, setPublishing] = useState(false);

  if (!activeMembership || !snapshot) return null;

  const isStaff =
    activeMembership.member.role === 'teacher' || activeMembership.member.role === 'monitor';
  const fileById = useMemo(
    () => new Map(snapshot.files.map((f) => [f.file_id, f])),
    [snapshot.files],
  );

  const handleAddMistake = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!conceptTag.trim()) return;
    setVaultBusy(true);
    try {
      await addMistakeVault({
        fileId: selectedFileId || null,
        conceptTag: conceptTag.trim(),
      });
      setConceptTag('');
      showToast({ variant: 'success', title: 'Saved to your private Mistake Vault' });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not save entry',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setVaultBusy(false);
    }
  };

  const handleGenerateBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (roughNotes.trim().length < 5) return;
    setDrafting(true);
    try {
      const result = await draftCrBroadcast({ roughNotes: roughNotes.trim(), tone });
      setDraft(result);
      showToast({
        variant: 'success',
        title: result.fallback ? 'Draft structured locally' : 'AI Broadcast Copilot draft ready',
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Copilot draft failed',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setDrafting(false);
    }
  };

  const handlePublishDraft = async () => {
    if (!draft) return;
    setPublishing(true);
    try {
      await createNotice({
        title: draft.title.trim(),
        body: draft.body.trim(),
        isUrgent: draft.isUrgent,
      });
      setDraft(null);
      setRoughNotes('');
      showToast({
        variant: 'success',
        title: 'Broadcast published to Classroom Notices!',
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Publish failed',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* Personal Mistake Vault (Owner-only RLS) */}
      <section className={`glass-panel rounded-3xl p-5 sm:p-6 space-y-5 ${isStaff ? 'xl:col-span-6' : 'xl:col-span-12'}`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-[var(--text-primary)]">
              <BookMarked className="h-4 w-4 text-violet-500" />
              <span>Personal Mistake Vault</span>
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Strictly private to your account (RLS owner-only). Track weak concepts before exams.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
            <Lock className="h-3.5 w-3.5" />
            <span>Private to you</span>
          </span>
        </div>

        <form onSubmit={handleAddMistake} className="space-y-2.5">
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={conceptTag}
              onChange={(e) => setConceptTag(e.target.value)}
              placeholder="Log a concept or exam slip-up (e.g., Forgot base case in Bitmask DP)..."
              className="h-10 min-w-[200px] flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] outline-none focus:border-indigo-500"
            />
            <select
              value={selectedFileId}
              onChange={(e) => setSelectedFileId(e.target.value)}
              className="h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-secondary)]"
            >
              <option value="">Link slide deck (optional)</option>
              {snapshot.files.map((f) => (
                <option key={f.file_id} value={f.file_id}>
                  {f.title}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={vaultBusy || !conceptTag.trim()}
              className="primary-gradient-btn inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Log Tag</span>
            </button>
          </div>
        </form>

        {snapshot.mistakeVault.length === 0 ? (
          <p className="py-8 text-center text-xs text-[var(--text-muted)]">
            Your mistake vault is empty. Log tricky proofs or quiz misses here to drill them later.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4">
            {snapshot.mistakeVault.map((entry) => {
              const linked = entry.file_id ? fileById.get(entry.file_id) : null;
              return (
                <div
                  key={entry.mistake_id}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      {entry.concept_tag}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                      {linked ? linked.title : 'General study note'} ·{' '}
                      <span className="font-mono">
                        {new Date(entry.created_at).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                        })}
                      </span>
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {onOpenAiTutor && (
                      <button
                        type="button"
                        onClick={onOpenAiTutor}
                        className="rounded-lg bg-indigo-500/12 px-2.5 py-1 text-[11px] font-semibold text-indigo-500 hover:bg-indigo-500/20 dark:text-indigo-400"
                      >
                        Drill in AI
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        void deleteMistakeVault(entry.mistake_id);
                        showToast({ variant: 'success', title: 'Concept marked mastered' });
                      }}
                      aria-label="Mark mastered and remove"
                      className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-emerald-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* CR Broadcast Copilot (Teacher & CR) */}
      {isStaff && (
        <section className="glass-panel rounded-3xl p-5 sm:p-6 space-y-5 xl:col-span-6">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-[var(--text-primary)]">
              <Megaphone className="h-4 w-4 text-cyan-500" />
              <span>CR Broadcast Copilot</span>
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Turn rough shorthand notes into a clear, structured section notice and publish in one click.
            </p>
          </div>

          <form onSubmit={handleGenerateBroadcast} className="space-y-3">
            <textarea
              rows={3}
              value={roughNotes}
              onChange={(e) => setRoughNotes(e.target.value)}
              placeholder="e.g., tomorrow 10am class shifted to Room 405, bring laptops for Matrix Chain lab, PS4 due Friday midnight..."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs text-[var(--text-primary)] outline-none focus:border-indigo-500"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                {(['formal', 'urgent', 'friendly'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTone(t)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition-colors ${
                      tone === t
                        ? 'bg-indigo-500/15 text-indigo-500 dark:text-indigo-400'
                        : 'bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={drafting || roughNotes.trim().length < 5}
                className="primary-gradient-btn inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-semibold disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{drafting ? 'Drafting...' : 'Draft Notice'}</span>
              </button>
            </div>
          </form>

          {draft && (
            <div className="rounded-2xl border border-indigo-500/35 bg-[var(--bg-canvas)] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-indigo-500 dark:text-indigo-400">
                  Editable Notice Draft
                </span>
                <label className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                  <input
                    type="checkbox"
                    checked={draft.isUrgent}
                    onChange={(e) => setDraft({ ...draft, isUrgent: e.target.checked })}
                    className="accent-red-500"
                  />
                  <span>Mark Urgent</span>
                </label>
              </div>

              <input
                type="text"
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-bold text-[var(--text-primary)]"
              />

              <textarea
                rows={5}
                value={draft.body}
                onChange={(e) => setDraft({ ...draft, body: e.target.value })}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs leading-relaxed text-[var(--text-primary)]"
              />

              {draft.actionItems.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[11px] font-semibold text-[var(--text-muted)]">
                    Suggested Student Checklist:
                  </p>
                  {draft.actionItems.map((item, idx) => (
                    <p key={idx} className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                      <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                      <span>{item}</span>
                    </p>
                  ))}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setDraft(null)}
                  className="h-9 rounded-xl border border-[var(--border-subtle)] px-3 text-xs font-semibold text-[var(--text-secondary)]"
                >
                  Discard
                </button>
                <button
                  type="button"
                  disabled={publishing}
                  onClick={() => void handlePublishDraft()}
                  className="primary-gradient-btn inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold disabled:opacity-60"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{publishing ? 'Publishing...' : 'Publish to Notices'}</span>
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
