import React, { useMemo, useState } from 'react';
import {
  CheckSquare,
  HelpCircle,
  Lock,
  Plus,
  Square,
  ThumbsUp,
  Trash2,
  Unlock,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import type { ProjectTeamTask } from '../../types/academic';

export function TeamsAndMuddiestPanel() {
  const {
    activeMembership,
    snapshot,
    createProjectTeam,
    toggleProjectTeamMembership,
    updateProjectTeamChecklist,
    setProjectTeamLocked,
    addMuddiestPoint,
    toggleMuddiestVote,
    deleteMuddiestPoint,
  } = useAuth();
  const { showToast } = useToast();

  // Project Team Lobby state
  const [selectedAssignId, setSelectedAssignId] = useState('');
  const [teamName, setTeamName] = useState('');
  const [newTaskInputs, setNewTaskInputs] = useState<Record<string, string>>({});
  const [teamBusy, setTeamBusy] = useState(false);

  // Muddiest Point Board state
  const [muddyNote, setMuddyNote] = useState('');
  const [muddyFileId, setMuddyFileId] = useState('');
  const [muddyBusy, setMuddyBusy] = useState(false);

  if (!activeMembership || !snapshot) return null;

  const { member } = activeMembership;
  const isTeacher = member.role === 'teacher';
  const assignments = snapshot.assignments;
  const activeAssign =
    assignments.find((a) => a.assign_id === selectedAssignId) ??
    assignments[assignments.length - 1] ??
    null;

  const memberById = useMemo(
    () => new Map(snapshot.members.map((m) => [m.member_id, m])),
    [snapshot.members],
  );
  const fileById = useMemo(
    () => new Map(snapshot.files.map((f) => [f.file_id, f])),
    [snapshot.files],
  );

  const teamsForAssign = useMemo(() => {
    if (!activeAssign) return [];
    return snapshot.projectTeams.filter((t) => t.assign_id === activeAssign.assign_id);
  }, [snapshot.projectTeams, activeAssign]);

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAssign || teamName.trim().length < 2) return;
    setTeamBusy(true);
    try {
      await createProjectTeam({
        assignId: activeAssign.assign_id,
        teamName: teamName.trim(),
        includeCreator: !isTeacher,
      });
      setTeamName('');
      showToast({ variant: 'success', title: 'Project team created' });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not create team',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setTeamBusy(false);
    }
  };

  const handleToggleJoin = async (teamId: string, join: boolean) => {
    setTeamBusy(true);
    try {
      await toggleProjectTeamMembership(teamId, join);
      showToast({
        variant: 'success',
        title: join ? 'Joined project team' : 'Left project team',
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Membership update blocked',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setTeamBusy(false);
    }
  };

  const handleToggleTask = async (teamId: string, tasks: ProjectTeamTask[], taskId: string) => {
    const next = tasks.map((t) => (t.id === taskId ? { ...t, done: !t.done } : t));
    try {
      await updateProjectTeamChecklist(teamId, next);
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not update checklist',
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const handleAddTask = async (teamId: string, tasks: ProjectTeamTask[]) => {
    const title = (newTaskInputs[teamId] ?? '').trim();
    if (!title) return;
    const next: ProjectTeamTask[] = [
      ...tasks,
      { id: `task-${Date.now()}`, title, done: false, assigneeMemberId: member.member_id },
    ];
    try {
      await updateProjectTeamChecklist(teamId, next);
      setNewTaskInputs((prev) => ({ ...prev, [teamId]: '' }));
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not add task',
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const handleAddMuddiest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (muddyNote.trim().length < 3) return;
    setMuddyBusy(true);
    try {
      await addMuddiestPoint({
        fileId: muddyFileId || null,
        topicNote: muddyNote.trim(),
      });
      setMuddyNote('');
      showToast({
        variant: 'success',
        title: 'Posted anonymously to Muddiest Point board',
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not post doubt',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setMuddyBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* Left 7 cols: Project Team Lobby */}
      <section className="glass-panel rounded-3xl p-5 sm:p-6 space-y-5 xl:col-span-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-[var(--text-primary)]">
              <Users className="h-4 w-4 text-indigo-500" />
              <span>Project Team Lobby</span>
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Form teams up to 4 members, track shared deliverables, and lock rosters once finalized.
            </p>
          </div>

          {assignments.length > 0 && (
            <select
              value={activeAssign?.assign_id ?? ''}
              onChange={(e) => setSelectedAssignId(e.target.value)}
              className="h-9 max-w-[240px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)]"
            >
              {assignments.map((a) => (
                <option key={a.assign_id} value={a.assign_id}>
                  {a.title}
                </option>
              ))}
            </select>
          )}
        </div>

        {activeAssign && (
          <form onSubmit={handleCreateTeam} className="flex flex-wrap items-center gap-2.5">
            <input
              type="text"
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              placeholder="New team name (e.g., Graph Pioneers)..."
              className="h-10 min-w-[200px] flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] outline-none focus:border-indigo-500"
            />
            <button
              type="submit"
              disabled={teamBusy || teamName.trim().length < 2}
              className="primary-gradient-btn inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create Team</span>
            </button>
          </form>
        )}

        {teamsForAssign.length === 0 ? (
          <p className="py-8 text-center text-xs text-[var(--text-muted)]">
            No project teams formed for this assignment yet.
          </p>
        ) : (
          <div className="space-y-4">
            {teamsForAssign.map((team) => {
              const isMember = team.member_ids.includes(member.member_id);
              const canEditChecklist = (isMember && !team.is_locked) || isTeacher;
              const doneCount = team.task_checklist.filter((t) => t.done).length;

              return (
                <div
                  key={team.team_id}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-bold text-[var(--text-primary)]">
                          {team.team_name}
                        </h3>
                        <span className="font-mono text-[11px] text-[var(--text-muted)]">
                          {team.member_ids.length}/4 members
                        </span>
                        {team.is_locked && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-500">
                            <Lock className="h-3 w-3" />
                            Locked
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-[var(--text-secondary)]">
                        {team.member_ids.length > 0
                          ? team.member_ids
                              .map((id) => memberById.get(id)?.full_name ?? 'Member')
                              .join(', ')
                          : 'No members yet'}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {!isTeacher && !team.is_locked && (
                        isMember ? (
                          <button
                            type="button"
                            disabled={teamBusy}
                            onClick={() => void handleToggleJoin(team.team_id, false)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-red-500"
                          >
                            <UserMinus className="h-3.5 w-3.5" />
                            <span>Leave</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={teamBusy || team.member_ids.length >= 4}
                            onClick={() => void handleToggleJoin(team.team_id, true)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-indigo-500/15 px-3 text-[11px] font-semibold text-indigo-600 hover:bg-indigo-500/25 disabled:opacity-40 dark:text-indigo-300"
                          >
                            <UserPlus className="h-3.5 w-3.5" />
                            <span>Join Team</span>
                          </button>
                        )
                      )}

                      {isTeacher && (
                        <button
                          type="button"
                          onClick={() => void setProjectTeamLocked(team.team_id, !team.is_locked)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        >
                          {team.is_locked ? (
                            <>
                              <Unlock className="h-3.5 w-3.5 text-emerald-500" />
                              <span>Unlock</span>
                            </>
                          ) : (
                            <>
                              <Lock className="h-3.5 w-3.5 text-amber-500" />
                              <span>Lock</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Team Task Checklist */}
                  <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                    <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                      <span className="font-semibold">Shared Task Checklist</span>
                      <span className="font-mono">
                        {doneCount}/{team.task_checklist.length} done
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      {team.task_checklist.map((task) => (
                        <button
                          key={task.id}
                          type="button"
                          disabled={!canEditChecklist}
                          onClick={() => void handleToggleTask(team.team_id, team.task_checklist, task.id)}
                          className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-xs hover:bg-[var(--bg-surface)] disabled:cursor-default"
                        >
                          {task.done ? (
                            <CheckSquare className="h-4 w-4 shrink-0 text-emerald-500" />
                          ) : (
                            <Square className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                          )}
                          <span
                            className={
                              task.done
                                ? 'line-through text-[var(--text-muted)]'
                                : 'text-[var(--text-primary)]'
                            }
                          >
                            {task.title}
                          </span>
                        </button>
                      ))}
                    </div>

                    {canEditChecklist && (
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="text"
                          value={newTaskInputs[team.team_id] ?? ''}
                          onChange={(e) =>
                            setNewTaskInputs((prev) => ({ ...prev, [team.team_id]: e.target.value }))
                          }
                          placeholder="Add milestone task..."
                          className="h-8 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs outline-none focus:border-indigo-500"
                        />
                        <button
                          type="button"
                          onClick={() => void handleAddTask(team.team_id, team.task_checklist)}
                          className="h-8 rounded-lg bg-[var(--bg-surface-muted)] px-3 text-[11px] font-semibold text-[var(--text-primary)] hover:opacity-90"
                        >
                          Add
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Right 5 cols: Anonymous Muddiest Point Board */}
      <section className="glass-panel rounded-3xl p-5 sm:p-6 space-y-5 xl:col-span-5">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-[var(--text-primary)]">
            <HelpCircle className="h-4 w-4 text-amber-500" />
            <span>Muddiest Point Board</span>
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Post and upvote confusing topics anonymously. Top-voted doubts surface first for live review.
          </p>
        </div>

        <form onSubmit={handleAddMuddiest} className="space-y-2.5">
          <textarea
            rows={2}
            value={muddyNote}
            onChange={(e) => setMuddyNote(e.target.value)}
            placeholder="Which proof, formula, or concept still feels fuzzy?"
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs text-[var(--text-primary)] outline-none focus:border-indigo-500"
          />
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={muddyFileId}
              onChange={(e) => setMuddyFileId(e.target.value)}
              className="h-9 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-secondary)]"
            >
              <option value="">General course topic</option>
              {snapshot.files.map((f) => (
                <option key={f.file_id} value={f.file_id}>
                  {f.title}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={muddyBusy || muddyNote.trim().length < 3}
              className="primary-gradient-btn h-9 rounded-xl px-4 text-xs font-semibold disabled:opacity-50"
            >
              Post Anonymously
            </button>
          </div>
        </form>

        <div className="space-y-3">
          {snapshot.muddiestPoints.length === 0 ? (
            <p className="py-8 text-center text-xs text-[var(--text-muted)]">
              No muddiest points posted yet. Everything looks clear!
            </p>
          ) : (
            snapshot.muddiestPoints.map((mp) => {
              const linkedFile = mp.file_id ? fileById.get(mp.file_id) : null;
              return (
                <div
                  key={mp.doubt_id}
                  className="flex items-start gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
                >
                  <button
                    type="button"
                    onClick={() => void toggleMuddiestVote(mp.doubt_id)}
                    className={`flex min-h-[44px] min-w-[44px] shrink-0 flex-col items-center justify-center rounded-xl border transition-colors ${
                      mp.has_my_vote
                        ? 'border-indigo-500 bg-indigo-500/15 text-indigo-500 dark:text-indigo-400'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-indigo-500/50'
                    }`}
                    title={mp.has_my_vote ? 'Remove upvote' : 'Upvote anonymously'}
                  >
                    <ThumbsUp className="h-3.5 w-3.5" />
                    <span className="mt-0.5 font-mono text-xs font-bold tabular-nums">
                      {mp.upvote_count}
                    </span>
                  </button>

                  <div className="min-w-0 flex-1">
                    <p className="text-xs leading-relaxed text-[var(--text-primary)]">
                      {mp.topic_note}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                      {linkedFile && <span className="truncate font-medium">{linkedFile.title}</span>}
                      {linkedFile && <span>·</span>}
                      <span className="font-mono">
                        {new Date(mp.created_at).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                        })}
                      </span>
                    </div>
                  </div>

                  {isTeacher && (
                    <button
                      type="button"
                      onClick={() => {
                        void deleteMuddiestPoint(mp.doubt_id);
                        showToast({ variant: 'info', title: 'Marked muddiest point resolved' });
                      }}
                      aria-label="Resolve and clear muddiest point"
                      className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-emerald-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
