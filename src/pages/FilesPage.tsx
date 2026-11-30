import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  BarChart3,
  BookOpen,
  FileText,
  FileUp,
  Loader2,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { useToast } from '../context/ToastContext';
import type { ClassroomFile, FilePageAnalytics } from '../types/academic';
import { fetchFilePageAnalyticsAction } from '../services/classroomService';
import { InteractiveCard } from '../components/ui/MotionPrimitives';
import { PageHeader } from '../components/ui/PageHeader';
import { PageEmptyState, PageSkeleton } from '../components/ui/PageStates';
import { CornerTicks } from '../components/dashboard/DashboardWidgets';
import { useProgressiveWindow } from '../components/ui/VirtualWindowList';

const PdfThumbnail = lazy(() =>
  import('../components/files/PdfThumbnail').then((m) => ({ default: m.PdfThumbnail })),
);
const PdfSlideReader = lazy(() =>
  import('../components/files/PdfSlideReader').then((m) => ({ default: m.PdfSlideReader })),
);
const TeacherHeatmapSplitView = lazy(() =>
  import('../components/files/TeacherHeatmapSplitView').then((m) => ({
    default: m.TeacherHeatmapSplitView,
  })),
);

export interface ExternalReaderRequest {
  fileId: string;
  pageNumber: number;
  nonce: number;
}

interface FilesPageProps {
  globalSearch: string;
  externalReaderRequest?: ExternalReaderRequest | null;
  onConsumeExternalReaderRequest?: () => void;
  onAskAiAboutSlide?: (file: ClassroomFile, pageNumber: number) => void;
}

type FilesTab = 'library' | 'heatmap';
type LibraryFilter = 'all' | 'official' | 'shared';

export function FilesPage({
  globalSearch,
  externalReaderRequest,
  onConsumeExternalReaderRequest,
  onAskAiAboutSlide,
}: FilesPageProps) {
  const {
    user,
    activeMembership,
    snapshot,
    snapshotLoading,
    uploadClassroomFile,
    triggerProcessFile,
    deleteClassroomFile,
  } = useAuth();
  const { showToast } = useToast();
  const { capabilities } = usePreferences();

  const [activeTab, setActiveTab] = useState<FilesTab>('library');
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [dropZoneActive, setDropZoneActive] = useState(false);
  const [selectedPdf, setSelectedPdf] = useState<File | null>(null);
  const [titleInput, setTitleInput] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [processingFileId, setProcessingFileId] = useState<string | null>(null);
  const [deletingFileId, setDeletingFileId] = useState<string | null>(null);

  // Active PDF.js reader state
  const [readerFileId, setReaderFileId] = useState<string | null>(null);
  const [readerInitialPage, setReaderInitialPage] = useState(1);

  // Teacher Heatmap state
  const [heatmapFileId, setHeatmapFileId] = useState<string | null>(null);
  const [heatmapAnalytics, setHeatmapAnalytics] = useState<FilePageAnalytics[]>([]);
  const [heatmapLoading, setHeatmapLoading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const files = snapshot?.files ?? [];
  const members = snapshot?.members ?? [];
  const isTeacher = activeMembership?.member.role === 'teacher';

  // Reset reader/selection when switching classrooms
  useEffect(() => {
    setReaderFileId(null);
    setHeatmapFileId(null);
    setActiveTab('library');
  }, [activeMembership?.classroom.class_id]);

  // Honor deep-link slide open requests from AI chat citations or Bring Me the File cards
  useEffect(() => {
    if (!externalReaderRequest) return;
    if (files.some((f) => f.file_id === externalReaderRequest.fileId)) {
      setReaderInitialPage(Math.max(1, externalReaderRequest.pageNumber));
      setReaderFileId(externalReaderRequest.fileId);
      onConsumeExternalReaderRequest?.();
    }
  }, [externalReaderRequest, files, onConsumeExternalReaderRequest]);

  // Keep selected heatmap file valid
  useEffect(() => {
    if (files.length === 0) {
      setHeatmapFileId(null);
      return;
    }
    if (!heatmapFileId || !files.some((f) => f.file_id === heatmapFileId)) {
      const preferred = files.find((f) => f.is_official) ?? files[0];
      setHeatmapFileId(preferred.file_id);
    }
  }, [files, heatmapFileId]);

  const activeReaderFile = useMemo(
    () => files.find((f) => f.file_id === readerFileId) ?? null,
    [files, readerFileId],
  );

  const activeHeatmapFile = useMemo(
    () => files.find((f) => f.file_id === heatmapFileId) ?? files[0] ?? null,
    [files, heatmapFileId],
  );

  const loadHeatmapAnalytics = useCallback(async () => {
    if (!isTeacher || !activeMembership || !activeHeatmapFile) return;
    setHeatmapLoading(true);
    try {
      const rows = await fetchFilePageAnalyticsAction({
        fileId: activeHeatmapFile.file_id,
        actorMember: activeMembership.member,
        isPreviewUser: user?.isPreviewUser,
      });
      setHeatmapAnalytics(rows);
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not load slide analytics',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setHeatmapLoading(false);
    }
  }, [isTeacher, activeMembership, activeHeatmapFile, user?.isPreviewUser, showToast]);

  useEffect(() => {
    if (activeTab === 'heatmap' && isTeacher && activeHeatmapFile) {
      void loadHeatmapAnalytics();
    }
  }, [activeTab, isTeacher, activeHeatmapFile, loadHeatmapAnalytics]);

  const filteredFiles = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return files.filter((f) => {
      if (filter === 'official' && !f.is_official) return false;
      if (filter === 'shared' && f.is_official) return false;
      if (!q) return true;
      return (
        f.title.toLowerCase().includes(q) ||
        (f.uploader_name ?? '').toLowerCase().includes(q) ||
        (f.ai_summary ?? '').toLowerCase().includes(q)
      );
    });
  }, [files, filter, globalSearch]);

  const {
    visibleItems: visibleFiles,
    hasMore: hasMoreFiles,
    remainingCount: remainingFilesCount,
    sentinelRef: filesSentinelRef,
    showMore: showMoreFiles,
  } = useProgressiveWindow(filteredFiles, 20, 20);

  if (!activeMembership) {
    return (
      <PageEmptyState
        illustration="files"
        title="No classroom selected"
        description="Select or join a classroom to browse lecture slides, PDF decks, and slide confusion heatmaps."
      />
    );
  }

  if (snapshotLoading && !snapshot) {
    return <PageSkeleton variant="files" />;
  }

  const { classroom, member } = activeMembership;

  const handleSelectPdfFile = (picked: File | null) => {
    setUploadError(null);
    if (!picked) {
      setSelectedPdf(null);
      return;
    }
    const isPdf = picked.type === 'application/pdf' || picked.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      setUploadError('Only PDF documents (.pdf) are supported for the slide reader.');
      return;
    }
    if (picked.size > 25 * 1024 * 1024) {
      setUploadError('PDF must be 25 MB or smaller.');
      return;
    }
    setSelectedPdf(picked);
    if (!titleInput.trim()) {
      setTitleInput(picked.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' '));
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPdf) {
      setUploadError('Please select a PDF slide deck first.');
      return;
    }
    if (!titleInput.trim()) {
      setUploadError('Please provide a clear title for the slides.');
      return;
    }

    setUploading(true);
    setUploadError(null);
    try {
      const { file, processing } = await uploadClassroomFile({
        title: titleInput.trim(),
        file: selectedPdf,
      });

      setUploadOpen(false);
      setSelectedPdf(null);
      setTitleInput('');

      if (processing.processed) {
        showToast({
          variant: 'success',
          title: `Uploaded "${file.title}"`,
          description: processing.warning
            ? processing.warning
            : `Indexed ${processing.chunksIndexed ?? 0} chunks · 5-bullet AI summary ready${
                processing.emailsCaptured
                  ? ` · ${processing.emailsCaptured} simulated alerts captured`
                  : processing.emailsSent
                    ? ` · ${processing.emailsSent} section emails sent`
                    : ''
              }.`,
        });
      } else {
        showToast({
          variant: 'info',
          title: `Uploaded "${file.title}" to private storage`,
          description: processing.warning,
        });
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleReprocessFile = async (fileId: string) => {
    setProcessingFileId(fileId);
    try {
      const res = await triggerProcessFile(fileId);
      if (res.processed) {
        showToast({
          variant: 'success',
          title: 'AI summary & vector indexing complete',
          description: res.warning ?? `Indexed ${res.chunksIndexed ?? 0} slide chunks into pgvector.`,
        });
      } else {
        showToast({
          variant: 'info',
          title: 'Edge Function not reachable yet',
          description: res.warning,
        });
      }
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'AI processing failed',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setProcessingFileId(null);
    }
  };

  const handleDeleteFile = async (file: ClassroomFile) => {
    setDeletingFileId(file.file_id);
    try {
      await deleteClassroomFile(file);
      showToast({ variant: 'success', title: `Removed "${file.title}"` });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Could not delete file',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setDeletingFileId(null);
    }
  };

  // Full-workspace PDF.js Reader mode
  if (activeReaderFile) {
    return (
      <Suspense fallback={<PageSkeleton variant="files" />}>
        <PdfSlideReader
          file={activeReaderFile}
          courseCode={classroom.course_code}
          currentMember={member}
          isPreviewUser={user?.isPreviewUser}
          initialPage={readerInitialPage}
          onClose={() => {
            setReaderFileId(null);
            if (activeTab === 'heatmap') {
              void loadHeatmapAnalytics();
            }
          }}
          onReprocessSummary={handleReprocessFile}
          onAskAiAboutSlide={onAskAiAboutSlide}
        />
      </Suspense>
    );
  }

  const handleInlineDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDropZoneActive(false);
    const dropped = e.dataTransfer.files?.[0] ?? null;
    if (dropped) {
      handleSelectPdfFile(dropped);
      setUploadOpen(true);
    }
  };

  return (
    <div className="space-y-6">
      {/* Illustrated Page Header (Cyan Accent) */}
      <PageHeader
        variant="files"
        monoLabel="// files & slides"
        title="Files &"
        accentWord="Slides"
        description={
          isTeacher
            ? 'Teacher uploads are automatically marked Official. Track slide comprehension hotspots and unopened rosters.'
            : 'Read lecture slides in-browser with 5-bullet AI summaries and privately flag confusing pages.'
        }
        figCaption="fig. 05 · files & slides"
        meta={
          <span className="font-mono text-[11px] text-[var(--text-muted)]">
            · {classroom.course_code} · {files.length} {files.length === 1 ? 'deck' : 'decks'}
          </span>
        }
        actions={
          <button
            type="button"
            onClick={() => {
              setUploadError(null);
              setUploadOpen(true);
            }}
            className="primary-gradient-btn btn-tactile inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold sm:text-sm"
          >
            <FileUp className="h-4 w-4" />
            <span>Upload PDF</span>
          </button>
        }
        footer={
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            {/* Animated Editor-Style Sub-Tabs */}
            <div className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto sm:flex-wrap">
              {(
                [
                  { id: 'library' as const, label: `Slides Library (${files.length})`, icon: FileText, visible: true },
                  { id: 'heatmap' as const, label: '3D Heatmap & Unopened Roster', icon: BarChart3, visible: isTeacher },
                ] as const
              )
                .filter((t) => t.visible)
                .map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`relative inline-flex min-h-[40px] shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 text-xs font-semibold transition-colors ${
                        active
                          ? 'text-cyan-700 dark:text-cyan-300'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="filesEditorTab"
                          transition={{
                            type: 'spring',
                            stiffness: 420,
                            damping: 32,
                            duration: capabilities.prefersReducedMotion ? 0 : undefined,
                          }}
                          className="absolute inset-0 -z-10 rounded-xl border border-cyan-500/35 bg-cyan-500/12"
                        />
                      )}
                      <Icon className="h-4 w-4" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
            </div>

            {activeTab === 'library' && (
              <div className="no-scrollbar inline-flex max-w-full overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-1 text-xs">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'official', label: 'Official Lectures' },
                    { id: 'shared', label: 'Student Shared' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFilter(opt.id)}
                    className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                      filter === opt.id
                        ? 'bg-cyan-500/16 text-cyan-700 dark:text-cyan-300'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        }
      />

      {/* TAB 1: Slides Library */}
      {activeTab === 'library' && (
        <div className="space-y-5">
          {/* Drag-and-Drop Upload Zone with Animated Dashed Cyan Border */}
          <div
            role="button"
            tabIndex={0}
            aria-label="Drop a PDF lecture deck or click to upload"
            onClick={() => {
              setUploadError(null);
              setUploadOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setUploadError(null);
                setUploadOpen(true);
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              if (!dropZoneActive) setDropZoneActive(true);
            }}
            onDragLeave={() => setDropZoneActive(false)}
            onDrop={handleInlineDrop}
            className={`group relative flex cursor-pointer flex-col items-center justify-between gap-3 rounded-2xl border-2 border-dashed px-5 py-4 transition-all sm:flex-row ${
              dropZoneActive
                ? 'border-cyan-400 bg-cyan-500/12 shadow-[0_0_28px_-8px_rgba(34,211,238,0.55)]'
                : 'border-cyan-500/35 bg-[var(--bg-surface)]/70 hover:border-cyan-400/70 hover:bg-cyan-500/[0.06]'
            }`}
          >
            <div className="flex items-center gap-3.5 text-center sm:text-left">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-cyan-500/30 bg-cyan-500/12 text-cyan-600 transition-transform group-hover:scale-105 dark:text-cyan-300">
                <UploadCloud className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-[var(--text-primary)]">
                  {dropZoneActive
                    ? 'Release to upload your PDF slide deck'
                    : 'Drag & drop a lecture PDF here, or click to browse'}
                </p>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  PDF up to 25 MB · Stored privately in <span className="font-mono">{classroom.course_code}</span> · Auto-generates 5-bullet AI summary
                </p>
              </div>
            </div>
            <span className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border border-cyan-500/35 bg-cyan-500/10 px-3.5 text-xs font-semibold text-cyan-700 dark:text-cyan-300">
              <FileUp className="h-3.5 w-3.5" />
              <span>Choose PDF</span>
            </span>
          </div>

          {filteredFiles.length === 0 ? (
            <PageEmptyState
              illustration="files"
              title={
                files.length === 0
                  ? 'No slide decks uploaded yet'
                  : 'No slide decks match your current filter'
              }
              description="Upload a lecture PDF to store it inside this section’s private Storage bucket, index it for RAG search, and unlock the PDF.js reader and Slide Confusion Heatmap."
              actionLabel="Upload First PDF"
              onAction={() => setUploadOpen(true)}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {visibleFiles.map((file) => {
                const bullets = (file.ai_summary ?? '')
                  .split('\n')
                  .map((line) => line.replace(/^[-*•\d.)\s]+/, '').trim())
                  .filter(Boolean)
                  .slice(0, 5);
                const canDelete = isTeacher || file.uploaded_by === member.member_id;
                const canReprocess = isTeacher || file.uploaded_by === member.member_id;

                return (
                  <InteractiveCard
                    key={file.file_id}
                    className="group relative flex flex-col justify-between overflow-hidden p-4 sm:p-5"
                  >
                    <CornerTicks color="rgba(34, 211, 238, 0.28)" />

                    <div>
                      {/* Lazy-Loaded Page-1 PDF Thumbnail */}
                      <div className="relative mb-4">
                        <Suspense
                          fallback={
                            <div className="skeleton-shimmer h-36 w-full rounded-2xl border border-[var(--border-subtle)]" />
                          }
                        >
                          <PdfThumbnail
                            file={file}
                            courseCode={classroom.course_code}
                            isPreviewUser={user?.isPreviewUser}
                            className="h-36 w-full"
                          />
                        </Suspense>

                        {/* Official / Shared Status Tag over Thumbnail */}
                        <div className="pointer-events-none absolute left-2.5 top-2.5 flex items-center gap-1.5">
                          {file.is_official ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-cyan-400/50 bg-slate-950/75 px-2.5 py-1 text-[11px] font-bold text-cyan-300 shadow-[0_0_16px_-4px_rgba(34,211,238,0.6)]">
                              <ShieldCheck className="h-3.5 w-3.5 text-cyan-400" />
                              <span>Official</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-slate-950/70 px-2.5 py-1 text-[11px] font-semibold text-slate-200">
                              <FileText className="h-3 w-3 text-cyan-300" />
                              <span>Shared</span>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="text-[var(--text-secondary)]">
                              {file.uploader_name ?? 'Member'}
                            </span>
                            <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                            <span className="font-mono text-[var(--text-muted)]">
                              {new Date(file.created_at).toLocaleDateString(undefined, {
                                month: 'short',
                                day: 'numeric',
                              })}
                            </span>
                          </div>
                          <h2 className="mt-1 text-base font-bold text-[var(--text-primary)] transition-colors group-hover:text-cyan-600 dark:group-hover:text-cyan-300">
                            {file.title}
                          </h2>
                        </div>

                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteFile(file)}
                            disabled={deletingFileId === file.file_id}
                            aria-label={`Delete ${file.title}`}
                            className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg p-2 text-[var(--text-muted)] transition-colors hover:bg-red-500/10 hover:text-red-500 disabled:opacity-40"
                          >
                            {deletingFileId === file.file_id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Trash2 className="h-4 w-4" />
                            )}
                          </button>
                        )}
                      </div>

                      {/* 5-Bullet AI Summary Preview */}
                      <div className="mt-3.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3.5 transition-colors group-hover:border-cyan-500/30">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[var(--text-secondary)]">
                            <Sparkles className="h-3.5 w-3.5 text-cyan-500" />
                            <span>5-Bullet AI Summary</span>
                          </span>
                          {canReprocess && (
                            <button
                              type="button"
                              onClick={() => void handleReprocessFile(file.file_id)}
                              disabled={processingFileId === file.file_id}
                              className="text-[11px] font-semibold text-cyan-600 hover:underline disabled:opacity-40 dark:text-cyan-400"
                            >
                              {processingFileId === file.file_id
                                ? 'Processing…'
                                : bullets.length > 0
                                  ? 'Re-index'
                                  : 'Generate Summary'}
                            </button>
                          )}
                        </div>

                        {bullets.length > 0 ? (
                          <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                            {bullets.slice(0, 3).map((b, i) => (
                              <li key={i} className="flex items-start gap-2">
                                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-500" />
                                <span className="line-clamp-2">{b}</span>
                              </li>
                            ))}
                            {bullets.length > 3 && (
                              <li className="pl-3.5 text-[11px] font-medium text-[var(--text-muted)]">
                                +{bullets.length - 3} more takeaways inside Slide Reader
                              </li>
                            )}
                          </ul>
                        ) : (
                          <p className="mt-2 text-xs text-[var(--text-muted)]">
                            Summary awaiting <span className="font-mono">process-file-upload</span> Edge Function run.
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Action Footer */}
                    <div className="mt-4 flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setReaderInitialPage(1);
                          setReaderFileId(file.file_id);
                        }}
                        className="primary-gradient-btn btn-tactile inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        <span>Open PDF.js Reader</span>
                      </button>

                      {isTeacher && (
                        <button
                          type="button"
                          onClick={() => {
                            setHeatmapFileId(file.file_id);
                            setActiveTab('heatmap');
                          }}
                          className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-cyan-500/60"
                        >
                          <BarChart3 className="h-3.5 w-3.5 text-cyan-500" />
                          <span>Heatmap & Roster</span>
                        </button>
                      )}
                    </div>
                  </InteractiveCard>
                );
              })}
              {hasMoreFiles && (
                <div ref={filesSentinelRef} className="col-span-full flex justify-center pt-2">
                  <button
                    type="button"
                    onClick={showMoreFiles}
                    className="min-h-[40px] rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-cyan-500/50 hover:text-[var(--text-primary)]"
                  >
                    Load more slide decks ({remainingFilesCount} remaining)
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Teacher Split-Screen Slide Confusion Heatmap + Unopened Students Roster */}
      {activeTab === 'heatmap' && isTeacher && (
        activeHeatmapFile ? (
          <Suspense fallback={<PageSkeleton variant="files" />}>
            <TeacherHeatmapSplitView
              files={files}
              selectedFile={activeHeatmapFile}
              onSelectFile={(f) => setHeatmapFileId(f.file_id)}
              members={members}
              analytics={heatmapAnalytics}
              loading={heatmapLoading}
              onRefresh={() => void loadHeatmapAnalytics()}
              onOpenReaderAtPage={(f, pageNum) => {
                setReaderInitialPage(pageNum);
                setReaderFileId(f.file_id);
              }}
            />
          </Suspense>
        ) : (
          <PageEmptyState
            illustration="files"
            title="No slide deck to analyze yet"
            description="Upload a lecture PDF first to activate the 3D Slide Confusion Heatmap and Unopened Students Roster."
            actionLabel="Upload PDF"
            onAction={() => setUploadOpen(true)}
          />
        )
      )}

      {/* Upload PDF Modal */}
      {uploadOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="upload-pdf-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
        >
          <div className="glass-panel w-full max-w-lg rounded-3xl p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="upload-pdf-title" className="text-lg font-extrabold text-[var(--text-primary)]">
                  Upload Lecture PDF
                </h2>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Stored privately in <span className="font-mono">classroom-files/{classroom.course_code}</span> ·{' '}
                  {isTeacher
                    ? 'Automatically marked Official by database trigger.'
                    : 'Marked Student Shared automatically by database trigger.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleUploadSubmit(e)} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="pdf-deck-title"
                  className="block text-xs font-semibold text-[var(--text-secondary)]"
                >
                  Slide Deck Title
                </label>
                <input
                  id="pdf-deck-title"
                  type="text"
                  required
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder="e.g., Lecture 08: Graph Shortest Paths & Dijkstra"
                  className="mt-1.5 h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => handleSelectPdfFile(e.target.files?.[0] ?? null)}
                  className="sr-only"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleSelectPdfFile(e.dataTransfer.files?.[0] ?? null);
                  }}
                  className="flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)]/70 px-4 py-8 text-center transition-colors hover:border-indigo-500/70"
                >
                  <UploadCloud className="h-7 w-7 text-indigo-500" />
                  {selectedPdf ? (
                    <>
                      <p className="mt-2 max-w-full truncate text-sm font-bold text-[var(--text-primary)]">
                        {selectedPdf.name}
                      </p>
                      <p className="mt-0.5 font-mono text-xs text-emerald-600 dark:text-emerald-400">
                        {(selectedPdf.size / (1024 * 1024)).toFixed(2)} MB · Ready to upload
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
                        Click to choose or drag a PDF here
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                        PDF only · Max 25 MB · Auto-triggers Gemini summary, embeddings & alerts
                      </p>
                    </>
                  )}
                </button>
              </div>

              {uploadError && (
                <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-300">
                  {uploadError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setUploadOpen(false)}
                  disabled={uploading}
                  className="min-h-[42px] rounded-xl border border-[var(--border-subtle)] px-4 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploading || !selectedPdf}
                  className="primary-gradient-btn inline-flex min-h-[42px] items-center gap-2 rounded-xl px-5 text-xs font-semibold disabled:opacity-50"
                >
                  {uploading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Uploading & Indexing…</span>
                    </>
                  ) : (
                    <>
                      <FileUp className="h-4 w-4" />
                      <span>Upload & Process PDF</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
