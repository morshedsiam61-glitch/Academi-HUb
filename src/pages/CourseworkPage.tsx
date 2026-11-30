import React, { Suspense, lazy, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowLeftRight,
  BarChart3,
  BookMarked,
  Calendar,
  ClipboardCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { PageHeader } from '../components/ui/PageHeader';
import { PageEmptyState, PageSkeleton } from '../components/ui/PageStates';
import { PollsPanel } from '../components/coursework/PollsPanel';
import type { WorkspaceRoute } from '../types/academic';

const AssignmentsGradebookPanel = lazy(() =>
  import('../components/coursework/AssignmentsGradebookPanel').then((m) => ({
    default: m.AssignmentsGradebookPanel,
  })),
);
const VivaQueuePanel = lazy(() =>
  import('../components/coursework/VivaQueuePanel').then((m) => ({
    default: m.VivaQueuePanel,
  })),
);
const TeamsAndMuddiestPanel = lazy(() =>
  import('../components/coursework/TeamsAndMuddiestPanel').then((m) => ({
    default: m.TeamsAndMuddiestPanel,
  })),
);
const MistakeVaultAndCopilotPanel = lazy(() =>
  import('../components/coursework/MistakeVaultAndCopilotPanel').then((m) => ({
    default: m.MistakeVaultAndCopilotPanel,
  })),
);
const CalendarAndOfflinePanel = lazy(() =>
  import('../components/coursework/CalendarAndOfflinePanel').then((m) => ({
    default: m.CalendarAndOfflinePanel,
  })),
);

type CourseworkTab =
  | 'polls'
  | 'assignments'
  | 'viva'
  | 'teams_muddiest'
  | 'vault_copilot'
  | 'calendar_pwa';

interface CourseworkPageProps {
  onNavigate: (route: WorkspaceRoute) => void;
}

export function CourseworkPage({ onNavigate }: CourseworkPageProps) {
  const { activeMembership, snapshot, snapshotLoading, user, refreshActiveClassroom } = useAuth();
  const { capabilities } = usePreferences();
  const [activeTab, setActiveTab] = useState<CourseworkTab>('polls');

  const classId = activeMembership?.classroom.class_id;

  // Subscribe to Realtime updates for Phase 5 interactive tables
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || user?.isPreviewUser || !classId) {
      return;
    }
    const client = supabase;
    const channel = client
      .channel(`coursework-ops-${classId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'polls', filter: `class_id=eq.${classId}` }, () => {
        void refreshActiveClassroom();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'poll_votes' }, () => {
        void refreshActiveClassroom();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'assignments', filter: `class_id=eq.${classId}` }, () => {
        void refreshActiveClassroom();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'submissions' }, () => {
        void refreshActiveClassroom();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'viva_queue', filter: `class_id=eq.${classId}` }, () => {
        void refreshActiveClassroom();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_teams' }, () => {
        void refreshActiveClassroom();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'muddiest_points', filter: `class_id=eq.${classId}` }, () => {
        void refreshActiveClassroom();
      })
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [classId, user?.isPreviewUser, refreshActiveClassroom]);

  if (!activeMembership) {
    return (
      <PageEmptyState
        illustration="coursework"
        title="No classroom selected"
        description="Select or join a classroom to access polls, assignments, viva queue, and offline calendar tools."
      />
    );
  }

  if (snapshotLoading && !snapshot) {
    return <PageSkeleton variant="coursework" />;
  }

  if (!snapshot) return null;

  const { classroom, member } = activeMembership;
  const isStaff = member.role === 'teacher' || member.role === 'monitor';

  const tabs: Array<{
    id: CourseworkTab;
    label: string;
    count?: number;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'polls', label: 'Polls (3D)', count: snapshot.polls.length, icon: BarChart3 },
    { id: 'assignments', label: 'Assignments & Gradebook', count: snapshot.assignments.length, icon: ClipboardCheck },
    { id: 'viva', label: 'Viva Queue', count: snapshot.vivaQueue.length, icon: ArrowLeftRight },
    { id: 'teams_muddiest', label: 'Teams & Muddiest', count: snapshot.projectTeams.length + snapshot.muddiestPoints.length, icon: Users },
    {
      id: 'vault_copilot',
      label: isStaff ? 'Vault & CR Copilot' : 'Mistake Vault',
      count: snapshot.mistakeVault.length,
      icon: BookMarked,
    },
    { id: 'calendar_pwa', label: '.ics & Offline PWA', icon: Calendar },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        variant="coursework"
        monoLabel="// coursework & ops"
        title="Coursework &"
        accentWord="Ops"
        description="Section-isolated polls, rubric gradebook, viva swaps, project teams, muddiest points, and .ics offline sync."
        figCaption="fig. 03 · coursework"
        meta={
          <>
            <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
            <span className="font-mono font-semibold text-[var(--text-secondary)]">
              {classroom.course_code}
            </span>
            {snapshot.offlineCachedAt && (
              <>
                <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                <span className="font-mono text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                  Offline Cache · {new Date(snapshot.offlineCachedAt).toLocaleTimeString()}
                </span>
              </>
            )}
          </>
        }
        footer={
          /* Editor-Style Tabs with Sliding Animated Accent Bar */
          <div
            role="tablist"
            aria-label="Coursework workspace sections"
            className="no-scrollbar flex flex-nowrap items-center gap-1 overflow-x-auto sm:flex-wrap"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative inline-flex min-h-[44px] shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                    active
                      ? 'text-amber-700 dark:text-amber-300'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]/60 hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                  {typeof tab.count === 'number' && (
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                        active
                          ? 'bg-amber-500/20 text-amber-700 dark:text-amber-200'
                          : 'bg-[var(--bg-surface-muted)] text-[var(--text-muted)]'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                  {active && (
                    <motion.span
                      layoutId={capabilities.prefersReducedMotion ? undefined : 'courseworkEditorTab'}
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-x-2 bottom-0 h-[2.5px] rounded-full bg-gradient-to-r from-amber-500 via-orange-400 to-amber-300 shadow-[0_0_10px_rgba(245,158,11,0.55)]"
                    />
                  )}
                </button>
              );
            })}
          </div>
        }
      />

      {/* Active Workspace Tab */}
      <Suspense fallback={<PageSkeleton variant="coursework" />}>
        {activeTab === 'polls' && <PollsPanel />}
        {activeTab === 'assignments' && <AssignmentsGradebookPanel />}
        {activeTab === 'viva' && <VivaQueuePanel />}
        {activeTab === 'teams_muddiest' && <TeamsAndMuddiestPanel />}
        {activeTab === 'vault_copilot' && (
          <MistakeVaultAndCopilotPanel onOpenAiTutor={() => onNavigate('ai_tutor')} />
        )}
        {activeTab === 'calendar_pwa' && <CalendarAndOfflinePanel />}
      </Suspense>
    </div>
  );
}
