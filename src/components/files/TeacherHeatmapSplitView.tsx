import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Box,
  Check,
  Copy,
  RefreshCw,
  Search,
  UserX,
  Users,
} from 'lucide-react';
import type { ClassMember, ClassroomFile, FilePageAnalytics } from '../../types/academic';
import { usePreferences } from '../../context/PreferencesContext';
import { useToast } from '../../context/ToastContext';
import {
  computeFileHeatmapReport,
  formatDurationSeconds,
  getTierColorHex,
  getTierLabel,
} from '../../utils/heatmapScoring';
import { WebGLErrorBoundary } from '../three/WebGLErrorBoundary';
import { CornerTicks } from '../dashboard/DashboardWidgets';
import { UserAvatarArt } from '../art';

const SlideHeatmap3D = lazy(() => import('../three/SlideHeatmap3D'));
const SlideHeatmap2D = lazy(() =>
  import('./SlideHeatmap2D').then((m) => ({ default: m.SlideHeatmap2D })),
);

interface TeacherHeatmapSplitViewProps {
  files: ClassroomFile[];
  selectedFile: ClassroomFile;
  onSelectFile: (file: ClassroomFile) => void;
  members: ClassMember[];
  analytics: FilePageAnalytics[];
  loading: boolean;
  onRefresh: () => void;
  onOpenReaderAtPage: (file: ClassroomFile, pageNumber: number) => void;
}

export function TeacherHeatmapSplitView({
  files,
  selectedFile,
  onSelectFile,
  members,
  analytics,
  loading,
  onRefresh,
  onOpenReaderAtPage,
}: TeacherHeatmapSplitViewProps) {
  const { theme, canRender3D, capabilities } = usePreferences();
  const { showToast } = useToast();

  const [contextLost, setContextLost] = useState(false);
  const [viewModeOverride, setViewModeOverride] = useState<'auto' | '3d' | '2d'>('auto');
  const [selectedPage, setSelectedPage] = useState<number | null>(null);
  const [rosterSearch, setRosterSearch] = useState('');
  const [copiedEmails, setCopiedEmails] = useState(false);

  const report = useMemo(
    () =>
      computeFileHeatmapReport({
        fileId: selectedFile.file_id,
        members,
        analytics,
        knownPageCount: selectedFile.page_count,
      }),
    [selectedFile.file_id, selectedFile.page_count, members, analytics],
  );

  // Auto-select the highest confusion slide on file load for instant insight
  useEffect(() => {
    if (report.pages.length === 0) {
      setSelectedPage(null);
      return;
    }
    const hotspot = [...report.pages].sort((a, b) => b.confusionScore - a.confusionScore)[0];
    setSelectedPage(hotspot?.pageNumber ?? 1);
  }, [selectedFile.file_id, report.pages.length]);

  const activePageDatum = useMemo(() => {
    if (report.pages.length === 0) return null;
    return (
      report.pages.find((p) => p.pageNumber === selectedPage) ??
      report.pages[0]
    );
  }, [report.pages, selectedPage]);

  // Automatic 2D fallback on mobile viewport, Low-Data Mode, missing WebGL, or 3D Off
  const default3DEligible = canRender3D && !capabilities.isMobileViewport && !contextLost;
  const render3D =
    viewModeOverride === '2d'
      ? false
      : viewModeOverride === '3d'
        ? canRender3D && !contextLost
        : default3DEligible;

  const filteredUnopened = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    if (!q) return report.unopenedStudents;
    return report.unopenedStudents.filter(
      (s) =>
        s.full_name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        (s.student_roll ?? '').toLowerCase().includes(q),
    );
  }, [report.unopenedStudents, rosterSearch]);

  const openRatePct =
    report.enrolledLearnerCount > 0
      ? Math.round((report.openedLearnerCount / report.enrolledLearnerCount) * 100)
      : 100;

  const handleCopyUnopenedEmails = async () => {
    const emails = report.unopenedStudents.map((s) => s.email).filter(Boolean);
    if (emails.length === 0) return;
    await navigator.clipboard.writeText(emails.join(', '));
    setCopiedEmails(true);
    showToast({
      variant: 'success',
      title: `Copied ${emails.length} unopened student email${emails.length === 1 ? '' : 's'}`,
    });
    window.setTimeout(() => setCopiedEmails(false), 1800);
  };

  const chartSkeleton = (
    <div className="skeleton-shimmer h-[340px] w-full rounded-2xl border border-[var(--border-subtle)] sm:h-[380px]" />
  );

  const fallback2D = (
    <Suspense fallback={chartSkeleton}>
      <SlideHeatmap2D
        pages={report.pages}
        theme={theme}
        selectedPage={selectedPage}
        onSelectPage={setSelectedPage}
      />
    </Suspense>
  );

  return (
    <div className="space-y-5">
      {/* Top Deck Selector & Quick Controls */}
      <div className="glass-panel flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <label
            htmlFor="heatmap-deck-select"
            className="block text-[11px] font-semibold text-[var(--text-muted)]"
          >
            Analyzing Lecture Deck
          </label>
          <select
            id="heatmap-deck-select"
            value={selectedFile.file_id}
            onChange={(e) => {
              const found = files.find((f) => f.file_id === e.target.value);
              if (found) onSelectFile(found);
            }}
            className="mt-1 w-full max-w-md rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm font-semibold text-[var(--text-primary)] outline-none focus:border-indigo-500"
          >
            {files.map((f) => (
              <option key={f.file_id} value={f.file_id}>
                {f.title} {f.is_official ? '(Official)' : '(Shared)'}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1">
            <button
              type="button"
              onClick={() => setViewModeOverride('3d')}
              disabled={!canRender3D || contextLost}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
                render3D
                  ? 'bg-indigo-500/18 text-indigo-500 dark:text-indigo-300'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-40'
              }`}
              title={!canRender3D ? '3D is disabled in Settings or Low-Data Mode' : 'Interactive 3D Bar Chart'}
            >
              <Box className="h-3.5 w-3.5" />
              <span>3D Chart</span>
            </button>
            <button
              type="button"
              onClick={() => setViewModeOverride('2d')}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors ${
                !render3D
                  ? 'bg-indigo-500/18 text-indigo-500 dark:text-indigo-300'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              <span>2D Flat</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:border-indigo-500/50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Split-Screen Layout: 3D/2D Confusion Heatmap (Left 7/12) + Unopened Students Roster (Right 5/12) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* LEFT PANE: Interactive 3D / 2D Slide Confusion Heatmap */}
        <section className="glass-panel relative flex flex-col rounded-3xl p-5 lg:col-span-7 xl:col-span-8">
          <CornerTicks color="rgba(34, 211, 238, 0.35)" />
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                Slide Confusion Heatmap
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                {render3D
                  ? 'Interactive 3D bar chart · Height & color weighted by stuck flags, revisit loops, AI queries & dwell time'
                  : capabilities.isMobileViewport || capabilities.isLowDataMode
                    ? '2D flat chart active (mobile / Low-Data Mode optimization)'
                    : 'Flat 2D chart view · Click any bar to inspect slide metrics'}
              </p>
            </div>

            {/* Compact Color Legend */}
            <div className="flex items-center gap-3 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
                Clear (&lt;35)
              </span>
              <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" />
                Friction (35–64)
              </span>
              <span className="inline-flex items-center gap-1.5 text-red-600 dark:text-red-400">
                <span className="h-2.5 w-2.5 rounded-sm bg-red-500" />
                Hotspot (65+)
              </span>
            </div>
          </div>

          {/* 3-Metric Mini KPI Strip */}
          <div className="mt-4 grid grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-3 py-2.5">
              <p className="text-[11px] text-[var(--text-muted)]">Slides Tracked</p>
              <p className="mt-0.5 font-mono text-lg font-extrabold text-[var(--text-primary)]">
                {report.totalPages}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-3 py-2.5">
              <p className="text-[11px] text-[var(--text-muted)]">Red Hotspots</p>
              <p
                className={`mt-0.5 font-mono text-lg font-extrabold ${
                  report.hotspotCount > 0
                    ? 'text-red-500'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {report.hotspotCount}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-3 py-2.5">
              <p className="text-[11px] text-[var(--text-muted)]">Avg Confusion</p>
              <p className="mt-0.5 font-mono text-lg font-extrabold text-[var(--text-primary)]">
                {report.avgConfusionScore}
                <span className="text-xs font-medium text-[var(--text-muted)]">/100</span>
              </p>
            </div>
          </div>

          {/* 3D Canvas or 2D Recharts Fallback */}
          <div className="mt-4">
            {render3D ? (
              <WebGLErrorBoundary fallback={fallback2D}>
                <Suspense fallback={fallback2D}>
                  <SlideHeatmap3D
                    pages={report.pages}
                    theme={theme}
                    selectedPage={selectedPage}
                    onSelectPage={setSelectedPage}
                    prefersReducedMotion={capabilities.prefersReducedMotion}
                    isSoftwareGl={capabilities.isSoftwareGl}
                    onContextLost={() => setContextLost(true)}
                  />
                </Suspense>
              </WebGLErrorBoundary>
            ) : (
              fallback2D
            )}
          </div>

          {/* Selected Slide Diagnostic Bar */}
          {activePageDatum && (
            <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono font-bold text-[var(--text-primary)]">
                    Slide {activePageDatum.pageNumber}
                  </span>
                  <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                  <span
                    className="font-semibold"
                    style={{ color: getTierColorHex(activePageDatum.tier) }}
                  >
                    {getTierLabel(activePageDatum.tier)} ({activePageDatum.confusionScore}/100)
                  </span>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  <span className="font-mono font-semibold text-[var(--text-primary)]">
                    {activePageDatum.openCount}
                  </span>{' '}
                  opens ·{' '}
                  <span className="font-mono font-semibold text-[var(--text-primary)]">
                    {formatDurationSeconds(activePageDatum.avgSeconds)}
                  </span>{' '}
                  avg active ·{' '}
                  <span className="font-mono font-semibold text-[var(--text-primary)]">
                    {activePageDatum.revisitCount}
                  </span>{' '}
                  revisit loops ·{' '}
                  <span className="font-mono font-semibold text-[var(--text-primary)]">
                    {activePageDatum.aiQueriesOnPage}
                  </span>{' '}
                  AI queries ·{' '}
                  <span className="font-mono font-semibold text-red-500">
                    {activePageDatum.flaggedConfusedCount}
                  </span>{' '}
                  stuck
                </p>
              </div>

              <button
                type="button"
                onClick={() => onOpenReaderAtPage(selectedFile, activePageDatum.pageNumber)}
                className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/12 px-3.5 py-2 text-xs font-semibold text-indigo-600 transition-colors hover:bg-indigo-500/20 dark:text-indigo-300"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Inspect Slide {activePageDatum.pageNumber}</span>
              </button>
            </div>
          )}

          {analytics.length === 0 && !loading && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60 px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
              <span>
                No student page analytics recorded for this deck yet. As students open slides in the PDF.js reader, confusion bars populate live here.
              </span>
            </div>
          )}
        </section>

        {/* RIGHT PANE: Unopened Students Roster */}
        <aside className="glass-panel relative flex flex-col rounded-3xl p-5 lg:col-span-5 xl:col-span-4">
          <CornerTicks color="rgba(34, 211, 238, 0.35)" />
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                Unopened Students Roster
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Enrolled students & CRs with zero reads on this deck
              </p>
            </div>
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-400">
              <UserX className="h-4 w-4" />
            </span>
          </div>

          {/* Section Completion Bar */}
          <div className="mt-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-secondary)]">
                <Users className="h-3.5 w-3.5 text-indigo-500" />
                <span>Section Reach</span>
              </span>
              <span className="font-mono font-bold text-[var(--text-primary)]">
                {report.openedLearnerCount} / {report.enrolledLearnerCount} opened ({openRatePct}%)
              </span>
            </div>
            <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface-muted)]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all duration-500"
                style={{ width: `${openRatePct}%` }}
              />
            </div>
          </div>

          {/* Search & Copy Emails */}
          <div className="mt-4 flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="search"
                value={rosterSearch}
                onChange={(e) => setRosterSearch(e.target.value)}
                placeholder="Filter by name or roll..."
                aria-label="Filter unopened students"
                className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-8 pr-3 text-xs text-[var(--text-primary)] outline-none focus:border-indigo-500"
              />
            </div>
            {report.unopenedStudents.length > 0 && (
              <button
                type="button"
                onClick={() => void handleCopyUnopenedEmails()}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:border-indigo-500/50"
                title="Copy emails of unopened students"
              >
                {copiedEmails ? (
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                )}
                <span>Emails</span>
              </button>
            )}
          </div>

          {/* Unopened Student List */}
          <div className="mt-4 flex-1 overflow-y-auto">
            {report.enrolledLearnerCount === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                No students enrolled in this classroom yet. Share your section join code from the Dashboard.
              </div>
            ) : report.unopenedStudents.length === 0 ? (
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/8 px-4 py-8 text-center">
                <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                  100% Section Coverage
                </p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Every enrolled student and CR has opened this slide deck.
                </p>
              </div>
            ) : filteredUnopened.length === 0 ? (
              <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                No unopened students match &ldquo;{rosterSearch}&rdquo;.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--border-subtle)]">
                {filteredUnopened.map((student) => (
                  <li
                    key={student.member_id}
                    className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <UserAvatarArt
                        name={student.full_name}
                        role={student.role}
                        size="xs"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                          {student.full_name}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-[var(--text-muted)]">
                          {student.student_roll ? (
                            <span className="font-mono">{student.student_roll}</span>
                          ) : (
                            <span>No roll</span>
                          )}{' '}
                          · {student.email}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                      0 opens
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
