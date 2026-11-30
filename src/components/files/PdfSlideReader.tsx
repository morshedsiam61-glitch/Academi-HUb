import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import {
  AlertCircle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Flag,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  PauseCircle,
  Repeat,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  ClassMember,
  ClassroomFile,
  FilePageAnalytics,
} from '../../types/academic';
import {
  fetchFilePageAnalyticsAction,
  getFilePdfSourceAction,
  recordFilePageAnalyticsAction,
} from '../../services/classroomService';
import { useToast } from '../../context/ToastContext';
import { formatDurationSeconds } from '../../utils/heatmapScoring';

// Configure PDF.js worker for Vite bundler
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

const IDLE_THRESHOLD_MS = 60_000; // Pause active seconds after 60s of inactivity
const FLUSH_INTERVAL_MS = 15_000; // Periodic persistence heartbeat

interface PdfSlideReaderProps {
  file: ClassroomFile;
  courseCode: string;
  currentMember: ClassMember;
  isPreviewUser?: boolean;
  initialPage?: number;
  onClose: () => void;
  onReprocessSummary?: (fileId: string) => Promise<void>;
  onAskAiAboutSlide?: (file: ClassroomFile, pageNumber: number) => void;
}

interface PendingPageDelta {
  openDelta: number;
  secondsDelta: number;
  revisitDelta: number;
}

export function PdfSlideReader({
  file,
  courseCode,
  currentMember,
  isPreviewUser,
  initialPage = 1,
  onClose,
  onReprocessSummary,
  onAskAiAboutSlide,
}: PdfSlideReaderProps) {
  const { showToast } = useToast();

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const loadingTaskRef = useRef<pdfjsLib.PDFDocumentLoadingTask | null>(null);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const renderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);

  const [loadingDoc, setLoadingDoc] = useState(true);
  const [docError, setDocError] = useState<string | null>(null);
  const [numPages, setNumPages] = useState(file.page_count ?? 1);
  const [currentPage, setCurrentPage] = useState(Math.max(1, initialPage));
  const [zoom, setZoom] = useState(1.0);
  const [renderingPage, setRenderingPage] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [reprocessing, setReprocessing] = useState(false);
  const [isIdlePaused, setIsIdlePaused] = useState(false);

  // Per-page analytics snapshot for current member (synced with DB + local live ticks)
  const [myAnalytics, setMyAnalytics] = useState<Record<number, FilePageAnalytics>>({});

  // Refs for lossless telemetry accumulation across renders and rapid page flips
  const currentPageRef = useRef(currentPage);
  currentPageRef.current = currentPage;
  const lastActivityRef = useRef(Date.now());
  const visitedPagesRef = useRef<Set<number>>(new Set());
  const pageTrailRef = useRef<number[]>([]);
  const pendingDeltasRef = useRef<Map<number, PendingPageDelta>>(new Map());
  const savingFlagRef = useRef(false);

  const queueDelta = useCallback(
    (pageNumber: number, patch: Partial<PendingPageDelta>) => {
      const existing = pendingDeltasRef.current.get(pageNumber) ?? {
        openDelta: 0,
        secondsDelta: 0,
        revisitDelta: 0,
      };
      existing.openDelta += patch.openDelta ?? 0;
      existing.secondsDelta += patch.secondsDelta ?? 0;
      existing.revisitDelta += patch.revisitDelta ?? 0;
      pendingDeltasRef.current.set(pageNumber, existing);

      // Update live UI counters optimistically
      setMyAnalytics((prev) => {
        const cur = prev[pageNumber] ?? {
          file_id: file.file_id,
          member_id: currentMember.member_id,
          page_number: pageNumber,
          open_count: 0,
          seconds_spent: 0,
          revisit_count: 0,
          ai_queries_on_page: 0,
          flagged_confused: false,
          updated_at: new Date().toISOString(),
        };
        return {
          ...prev,
          [pageNumber]: {
            ...cur,
            open_count: cur.open_count + (patch.openDelta ?? 0),
            seconds_spent: cur.seconds_spent + (patch.secondsDelta ?? 0),
            revisit_count: cur.revisit_count + (patch.revisitDelta ?? 0),
            updated_at: new Date().toISOString(),
          },
        };
      });
    },
    [file.file_id, currentMember.member_id],
  );

  const flushPendingAnalytics = useCallback(
    async (specificPage?: number) => {
      const entries =
        specificPage !== undefined
          ? ([[specificPage, pendingDeltasRef.current.get(specificPage)]] as Array<
              [number, PendingPageDelta | undefined]
            >)
          : Array.from(pendingDeltasRef.current.entries());

      for (const [pageNumber, delta] of entries) {
        if (!delta) continue;
        if (delta.openDelta === 0 && delta.secondsDelta === 0 && delta.revisitDelta === 0) {
          pendingDeltasRef.current.delete(pageNumber);
          continue;
        }
        // Snapshot & clear before async network call so concurrent ticks accumulate cleanly
        const snapshot = { ...delta };
        pendingDeltasRef.current.delete(pageNumber);
        try {
          await recordFilePageAnalyticsAction({
            fileId: file.file_id,
            memberId: currentMember.member_id,
            pageNumber,
            openDelta: snapshot.openDelta,
            secondsDelta: snapshot.secondsDelta,
            revisitDelta: snapshot.revisitDelta,
            isPreviewUser,
          });
        } catch {
          // Restore unsent delta if transient error occurs
          const current = pendingDeltasRef.current.get(pageNumber) ?? {
            openDelta: 0,
            secondsDelta: 0,
            revisitDelta: 0,
          };
          pendingDeltasRef.current.set(pageNumber, {
            openDelta: current.openDelta + snapshot.openDelta,
            secondsDelta: current.secondsDelta + snapshot.secondsDelta,
            revisitDelta: current.revisitDelta + snapshot.revisitDelta,
          });
        }
      }
    },
    [file.file_id, currentMember.member_id, isPreviewUser],
  );

  // Load existing analytics rows for this user + load PDF via signed URL or preview bytes
  useEffect(() => {
    let cancelled = false;
    setLoadingDoc(true);
    setDocError(null);
    visitedPagesRef.current = new Set();
    pageTrailRef.current = [];
    pendingDeltasRef.current.clear();

    async function initReader() {
      try {
        const [source, existingRows] = await Promise.all([
          getFilePdfSourceAction({
            file,
            courseCode,
            isPreviewUser,
          }),
          fetchFilePageAnalyticsAction({
            fileId: file.file_id,
            actorMember: currentMember,
            isPreviewUser,
          }).catch(() => [] as FilePageAnalytics[]),
        ]);

        if (cancelled) return;

        // Hydrate only this member's own rows for reader indicators
        const map: Record<number, FilePageAnalytics> = {};
        for (const row of existingRows) {
          if (row.member_id === currentMember.member_id) {
            map[row.page_number] = row;
          }
        }
        setMyAnalytics(map);

        const loadingTask = source.signedUrl
          ? pdfjsLib.getDocument({ url: source.signedUrl, withCredentials: false })
          : pdfjsLib.getDocument({ data: source.bytes! });
        loadingTaskRef.current = loadingTask;

        const pdf = await loadingTask.promise;
        if (cancelled) {
          void loadingTask.destroy();
          return;
        }

        pdfDocRef.current = pdf;
        setNumPages(pdf.numPages);
        const startPage = Math.min(Math.max(1, initialPage), pdf.numPages);
        setCurrentPage(startPage);
        setLoadingDoc(false);

        // Record initial page open immediately
        visitedPagesRef.current.add(startPage);
        pageTrailRef.current.push(startPage);
        queueDelta(startPage, { openDelta: 1 });
        void flushPendingAnalytics(startPage);
      } catch (err) {
        if (!cancelled) {
          setDocError(
            err instanceof Error ? err.message : 'Unable to load this PDF slide deck.',
          );
          setLoadingDoc(false);
        }
      }
    }

    void initReader();

    return () => {
      cancelled = true;
      void flushPendingAnalytics();
      renderTaskRef.current?.cancel();
      if (loadingTaskRef.current) {
        void loadingTaskRef.current.destroy();
        loadingTaskRef.current = null;
      }
      pdfDocRef.current = null;
    };
  }, [file.file_id, courseCode, currentMember, isPreviewUser, initialPage, queueDelta, flushPendingAnalytics]);

  // Render active PDF page onto DPR-scaled canvas
  useEffect(() => {
    const pdf = pdfDocRef.current;
    const canvas = canvasRef.current;
    if (!pdf || !canvas || loadingDoc) return;

    let cancelled = false;
    setRenderingPage(true);

    async function renderCurrentPage() {
      try {
        renderTaskRef.current?.cancel();
        const page = await pdf!.getPage(currentPage);
        if (cancelled) return;

        const containerWidth = Math.max(300, (stageRef.current?.clientWidth ?? 760) - 32);
        const baseViewport = page.getViewport({ scale: 1 });
        const fitScale = Math.min(1.65, containerWidth / baseViewport.width);
        const effectiveScale = Math.max(0.55, fitScale * zoom);
        const viewport = page.getViewport({ scale: effectiveScale });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        const ctx = canvas!.getContext('2d');
        if (!ctx) return;

        canvas!.width = Math.floor(viewport.width * dpr);
        canvas!.height = Math.floor(viewport.height * dpr);
        canvas!.style.width = `${Math.floor(viewport.width)}px`;
        canvas!.style.height = `${Math.floor(viewport.height)}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const task = page.render({
          canvasContext: ctx,
          viewport,
          canvas: canvas!,
        });
        renderTaskRef.current = task;
        await task.promise;
        if (!cancelled) setRenderingPage(false);
      } catch (err) {
        if (err instanceof Error && err.name === 'RenderingCancelledException') return;
        if (!cancelled) setRenderingPage(false);
      }
    }

    void renderCurrentPage();

    return () => {
      cancelled = true;
    };
  }, [currentPage, zoom, loadingDoc, drawerOpen]);

  // Idle-protected 1-second active timer (pauses after 60s inactivity or hidden tab) + 15s flush heartbeat
  useEffect(() => {
    if (loadingDoc || docError) return;

    const markActive = () => {
      lastActivityRef.current = Date.now();
      setIsIdlePaused(false);
    };

    const events: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'wheel',
      'touchstart',
      'scroll',
    ];
    events.forEach((ev) => window.addEventListener(ev, markActive, { passive: true }));

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        setIsIdlePaused(true);
        void flushPendingAnalytics();
      } else {
        markActive();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    const tickId = window.setInterval(() => {
      const hidden = document.visibilityState === 'hidden';
      const idleMs = Date.now() - lastActivityRef.current;
      if (hidden || idleMs >= IDLE_THRESHOLD_MS) {
        setIsIdlePaused(true);
        return;
      }
      setIsIdlePaused(false);
      queueDelta(currentPageRef.current, { secondsDelta: 1 });
    }, 1000);

    const flushId = window.setInterval(() => {
      void flushPendingAnalytics();
    }, FLUSH_INTERVAL_MS);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, markActive));
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(tickId);
      window.clearInterval(flushId);
    };
  }, [loadingDoc, docError, queueDelta, flushPendingAnalytics]);

  // Page navigation with open_count + back-and-forth revisit loop detection
  const goToPage = useCallback(
    (targetPage: number) => {
      const clamped = Math.min(Math.max(1, targetPage), numPages);
      const prevPage = currentPageRef.current;
      if (clamped === prevPage) return;

      lastActivityRef.current = Date.now();
      setIsIdlePaused(false);

      // Flush accumulated seconds for previous page
      void flushPendingAnalytics(prevPage);

      // Detect back-and-forth revisit loop:
      // 1) A -> B -> A loop (returning to page 2 steps ago) OR
      // 2) Navigating backwards to any slide already visited in this session
      const trail = pageTrailRef.current;
      const isImmediateLoop = trail.length >= 2 && trail[trail.length - 2] === clamped;
      const isBackRevisit = visitedPagesRef.current.has(clamped) && clamped < prevPage;
      const revisitIncrement = isImmediateLoop || isBackRevisit ? 1 : 0;

      visitedPagesRef.current.add(clamped);
      trail.push(clamped);
      if (trail.length > 24) trail.shift();

      setCurrentPage(clamped);
      queueDelta(clamped, { openDelta: 1, revisitDelta: revisitIncrement });
      void flushPendingAnalytics(clamped);
    },
    [numPages, flushPendingAnalytics, queueDelta],
  );

  // Keyboard shortcuts (Left/Right arrow navigation)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        goToPage(currentPageRef.current + 1);
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        goToPage(currentPageRef.current - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goToPage]);

  const activeMetrics = myAnalytics[currentPage] ?? {
    file_id: file.file_id,
    member_id: currentMember.member_id,
    page_number: currentPage,
    open_count: 1,
    seconds_spent: 0,
    revisit_count: 0,
    ai_queries_on_page: 0,
    flagged_confused: false,
    updated_at: '',
  };

  const handleToggleStuck = async () => {
    if (savingFlagRef.current) return;
    savingFlagRef.current = true;
    const nextFlagged = !activeMetrics.flagged_confused;

    // Optimistic update
    setMyAnalytics((prev) => ({
      ...prev,
      [currentPage]: {
        ...activeMetrics,
        flagged_confused: nextFlagged,
      },
    }));

    try {
      await flushPendingAnalytics(currentPage);
      await recordFilePageAnalyticsAction({
        fileId: file.file_id,
        memberId: currentMember.member_id,
        pageNumber: currentPage,
        flaggedConfused: nextFlagged,
        isPreviewUser,
      });
      showToast({
        variant: nextFlagged ? 'info' : 'success',
        title: nextFlagged
          ? `Slide ${currentPage} flagged as confusing`
          : `Cleared confusion flag on Slide ${currentPage}`,
        description: nextFlagged
          ? 'Your instructor’s Slide Confusion Heatmap has been updated.'
          : undefined,
      });
    } catch (err) {
      // Revert on failure
      setMyAnalytics((prev) => ({
        ...prev,
        [currentPage]: {
          ...activeMetrics,
          flagged_confused: !nextFlagged,
        },
      }));
      showToast({
        variant: 'error',
        title: 'Could not save stuck flag',
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      savingFlagRef.current = false;
    }
  };

  const handleReprocess = async () => {
    if (!onReprocessSummary) return;
    setReprocessing(true);
    try {
      await onReprocessSummary(file.file_id);
    } finally {
      setReprocessing(false);
    }
  };

  const summaryBullets = useMemo(() => {
    if (!file.ai_summary) return [];
    return file.ai_summary
      .split('\n')
      .map((line) => line.replace(/^[-*•\d.)\s]+/, '').trim())
      .filter(Boolean)
      .slice(0, 5);
  }, [file.ai_summary]);

  const canReprocess =
    Boolean(onReprocessSummary) &&
    (currentMember.role === 'teacher' || currentMember.member_id === file.uploaded_by);

  return (
    <div className="space-y-4">
      {/* Top Reader Toolbar */}
      <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => {
              void flushPendingAnalytics();
              onClose();
            }}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:border-indigo-500/50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>

          <div className="min-w-0">
            <h1 className="truncate text-sm font-bold text-[var(--text-primary)] sm:text-base">
              {file.title}
            </h1>
            <p className="truncate text-[11px] text-[var(--text-muted)]">
              <span className={file.is_official ? 'font-semibold text-indigo-500 dark:text-indigo-400' : ''}>
                {file.is_official ? 'Official Lecture Slides' : 'Shared Study PDF'}
              </span>{' '}
              · {file.uploader_name ?? 'Member'} · Slide{' '}
              <span className="font-mono font-semibold text-[var(--text-primary)]">
                {currentPage}/{numPages}
              </span>
            </p>
          </div>
        </div>

        {/* Center/Right Controls: Page Nav + Zoom + Collapsible Drawer Toggle */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Page Stepper */}
          <div className="inline-flex items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1">
            <button
              type="button"
              onClick={() => goToPage(currentPage - 1)}
              disabled={currentPage <= 1 || loadingDoc}
              aria-label="Previous slide"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] disabled:opacity-35"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-2.5 font-mono text-xs font-bold text-[var(--text-primary)]">
              {currentPage} / {numPages}
            </span>
            <button
              type="button"
              onClick={() => goToPage(currentPage + 1)}
              disabled={currentPage >= numPages || loadingDoc}
              aria-label="Next slide"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] disabled:opacity-35"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Zoom Controls */}
          <div className="hidden items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1 sm:inline-flex">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.75, Math.round((z - 0.15) * 100) / 100))}
              aria-label="Zoom out"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="px-2 font-mono text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              title="Reset zoom to fit width"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.75, Math.round((z + 0.15) * 100) / 100))}
              aria-label="Zoom in"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Quick Stuck Button (always visible even when drawer is collapsed) */}
          <button
            type="button"
            onClick={() => void handleToggleStuck()}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors ${
              activeMetrics.flagged_confused
                ? 'border border-red-500/60 bg-red-500/15 text-red-600 dark:text-red-300'
                : 'border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-red-500/50 hover:text-red-500'
            }`}
          >
            <Flag className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              {activeMetrics.flagged_confused ? 'Flagged Confusing' : "I'm stuck on this page"}
            </span>
            <span className="sm:hidden">{activeMetrics.flagged_confused ? 'Stuck' : 'Stuck?'}</span>
          </button>

          {/* Collapsible Right Drawer Toggle */}
          <button
            type="button"
            onClick={() => setDrawerOpen((o) => !o)}
            aria-expanded={drawerOpen}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:border-indigo-500/50"
          >
            {drawerOpen ? (
              <>
                <PanelRightClose className="h-4 w-4 text-indigo-500" />
                <span className="hidden md:inline">Hide Info</span>
              </>
            ) : (
              <>
                <PanelRightOpen className="h-4 w-4 text-indigo-500" />
                <span className="hidden md:inline">Slide Info</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Split: PDF.js Slide Canvas + Collapsible Right Info Drawer */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        {/* PDF.js Canvas Stage */}
        <section
          ref={stageRef}
          className="glass-panel relative flex min-h-[440px] flex-1 flex-col items-center justify-center overflow-auto rounded-3xl p-4 sm:min-h-[560px] sm:p-6"
        >
          {loadingDoc ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
              <p className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
                Decrypting signed URL & loading slides…
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Private section storage verified via PostgreSQL RLS
              </p>
            </div>
          ) : docError ? (
            <div className="max-w-md rounded-2xl border border-red-500/30 bg-red-500/8 p-6 text-center">
              <AlertCircle className="mx-auto h-7 w-7 text-red-500" />
              <p className="mt-3 text-sm font-bold text-[var(--text-primary)]">
                Could not render PDF slides
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                {docError}
              </p>
            </div>
          ) : (
            <div className="relative flex flex-col items-center">
              <div className="relative overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-slate-950 shadow-2xl">
                <canvas ref={canvasRef} className="block max-w-full" />
                {renderingPage && (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-950/45">
                    <Loader2 className="h-6 w-6 animate-spin text-indigo-400" />
                  </div>
                )}
              </div>

              {/* Bottom Mobile/Quick Slide Controls */}
              <div className="mt-4 flex items-center gap-3 text-xs text-[var(--text-muted)]">
                <button
                  type="button"
                  onClick={() => goToPage(currentPage - 1)}
                  disabled={currentPage <= 1}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 font-semibold text-[var(--text-primary)] disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Prev Slide</span>
                </button>
                <span className="font-mono text-xs">
                  Use ← / → arrow keys
                </span>
                <button
                  type="button"
                  onClick={() => goToPage(currentPage + 1)}
                  disabled={currentPage >= numPages}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 font-semibold text-[var(--text-primary)] disabled:opacity-40"
                >
                  <span>Next Slide</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Collapsible Right Info Drawer */}
        {drawerOpen && (
          <aside className="glass-panel w-full shrink-0 space-y-5 rounded-3xl p-5 lg:w-[340px] xl:w-[360px]">
            {/* 1. Stuck-on-Page Action Card */}
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/75 p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[var(--text-primary)]">
                  Slide {currentPage} Comprehension Signal
                </p>
                {isIdlePaused && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-500">
                    <PauseCircle className="h-3 w-3" />
                    Idle paused
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                Unsure about a proof or formula on this slide? Flag it so your instructor sees Slide {currentPage} highlighted on the Confusion Heatmap.
              </p>
              <button
                type="button"
                onClick={() => void handleToggleStuck()}
                className={`mt-3 flex w-full min-h-[42px] items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold transition-colors ${
                  activeMetrics.flagged_confused
                    ? 'border border-red-500/60 bg-red-500/18 text-red-600 dark:text-red-300'
                    : 'bg-red-500/12 text-red-600 hover:bg-red-500/20 dark:text-red-400'
                }`}
              >
                <Flag className="h-3.5 w-3.5" />
                <span>
                  {activeMetrics.flagged_confused
                    ? 'Marked: I’m stuck on this page'
                    : "I'm stuck on this page"}
                </span>
              </button>

              {onAskAiAboutSlide && (
                <button
                  type="button"
                  onClick={() => {
                    void flushPendingAnalytics();
                    onAskAiAboutSlide(file, currentPage);
                  }}
                  className="mt-2 flex w-full min-h-[40px] items-center justify-center gap-2 rounded-xl border border-indigo-500/35 bg-indigo-500/10 px-4 text-xs font-semibold text-indigo-600 transition-colors hover:bg-indigo-500/18 dark:text-indigo-300"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Ask AI Tutor about Slide {currentPage}</span>
                </button>
              )}

              {/* Live Page Analytics Readout */}
              <div className="mt-3.5 grid grid-cols-3 gap-2 border-t border-[var(--border-subtle)] pt-3">
                <div>
                  <p className="flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
                    <Eye className="h-3 w-3" />
                    Opens
                  </p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-[var(--text-primary)]">
                    {activeMetrics.open_count}
                  </p>
                </div>
                <div>
                  <p className="flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
                    <Clock className="h-3 w-3" />
                    Active
                  </p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-[var(--text-primary)]">
                    {formatDurationSeconds(activeMetrics.seconds_spent)}
                  </p>
                </div>
                <div>
                  <p className="flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
                    <Repeat className="h-3 w-3" />
                    Revisits
                  </p>
                  <p className="mt-0.5 font-mono text-sm font-bold text-[var(--text-primary)]">
                    {activeMetrics.revisit_count}
                  </p>
                </div>
              </div>
            </div>

            {/* 2. 5-Bullet AI Summary Card */}
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                  <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
                  <span>5-Bullet AI Summary</span>
                </h2>
                {canReprocess && (
                  <button
                    type="button"
                    onClick={() => void handleReprocess()}
                    disabled={reprocessing}
                    className="text-[11px] font-semibold text-indigo-500 hover:underline disabled:opacity-50 dark:text-indigo-400"
                  >
                    {reprocessing ? 'Processing…' : summaryBullets.length > 0 ? 'Refresh' : 'Generate'}
                  </button>
                )}
              </div>

              {summaryBullets.length > 0 ? (
                <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {summaryBullets.map((bullet, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 rounded-xl border border-dashed border-[var(--border-subtle)] p-3 text-xs text-[var(--text-muted)]">
                  Summary pending. Deploy the <span className="font-mono">process-file-upload</span> Edge Function with <span className="font-mono">GEMINI_API_KEY</span> to generate automated 5-bullet study summaries.
                </p>
              )}
            </div>

            {/* 3. Slide Index Grid */}
            <div className="border-t border-[var(--border-subtle)] pt-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[var(--text-primary)]">Slide Navigator</span>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  {Object.keys(myAnalytics).length}/{numPages} visited
                </span>
              </div>
              <div className="mt-2.5 grid grid-cols-5 gap-1.5">
                {Array.from({ length: numPages }, (_, i) => i + 1).map((p) => {
                  const row = myAnalytics[p];
                  const active = p === currentPage;
                  const flagged = Boolean(row?.flagged_confused);
                  const visited = Boolean(row && (row.open_count > 0 || row.seconds_spent > 0));
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => goToPage(p)}
                      className={`relative flex h-9 items-center justify-center rounded-xl font-mono text-xs font-bold transition-colors ${
                        active
                          ? 'bg-indigo-500 text-white'
                          : flagged
                            ? 'border border-red-500/50 bg-red-500/12 text-red-600 dark:text-red-300'
                            : visited
                              ? 'border border-emerald-500/35 bg-emerald-500/10 text-[var(--text-primary)]'
                              : 'border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {p}
                      {flagged && !active && (
                        <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-red-500" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
