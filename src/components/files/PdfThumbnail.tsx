import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { FileText, ShieldCheck } from 'lucide-react';
import type { ClassroomFile } from '../../types/academic';
import { getFilePdfSourceAction } from '../../services/classroomService';
import { usePreferences } from '../../context/PreferencesContext';

// Configure PDF.js worker once for Vite bundler
if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url,
  ).toString();
}

// Session-scoped cache so thumbnails never re-render when navigating tabs or scrolling
const thumbnailDataUrlCache = new Map<string, string>();

interface PdfThumbnailProps {
  file: ClassroomFile;
  courseCode: string;
  isPreviewUser?: boolean;
  className?: string;
  compact?: boolean;
}

/**
 * Lazy-loaded PDF.js page-1 thumbnail with blur-up placeholder.
 * Automatically stays in lightweight stylized preview mode under Low-Data Mode.
 */
export function PdfThumbnail({
  file,
  courseCode,
  isPreviewUser,
  className = 'h-32 w-full',
  compact = false,
}: PdfThumbnailProps) {
  const { capabilities } = usePreferences();
  const containerRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  const [thumbUrl, setThumbUrl] = useState<string | null>(
    () => thumbnailDataUrlCache.get(file.file_id) ?? null,
  );
  const [failed, setFailed] = useState(false);

  // Lazy-trigger only when scrolled near viewport
  useEffect(() => {
    if (thumbUrl || capabilities.isLowDataMode) return;
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '120px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [thumbUrl, capabilities.isLowDataMode]);

  // Render PDF page 1 offscreen with PDF.js when visible
  useEffect(() => {
    if (!inView || thumbUrl || failed || capabilities.isLowDataMode) return;
    let cancelled = false;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    let pdfDoc: pdfjsLib.PDFDocumentProxy | null = null;

    const renderPageOne = async () => {
      try {
        const source = await getFilePdfSourceAction({
          file,
          courseCode,
          isPreviewUser,
        });
        if (cancelled) return;

        loadingTask = source.bytes
          ? pdfjsLib.getDocument({ data: source.bytes })
          : source.signedUrl
            ? pdfjsLib.getDocument({ url: source.signedUrl })
            : null;
        if (!loadingTask) {
          setFailed(true);
          return;
        }

        pdfDoc = await loadingTask.promise;
        if (cancelled) return;

        const page = await pdfDoc.getPage(1);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const targetWidth = compact ? 180 : 320;
        const scale = Math.max(0.25, Math.min(1.1, targetWidth / baseViewport.width));
        const viewport = page.getViewport({ scale });

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setFailed(true);
          return;
        }

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
        if (cancelled) return;

        const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        thumbnailDataUrlCache.set(file.file_id, dataUrl);
        setThumbUrl(dataUrl);
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        try {
          await loadingTask?.destroy();
        } catch {
          // ignore cleanup errors
        }
      }
    };

    void renderPageOne();

    return () => {
      cancelled = true;
      try {
        void loadingTask?.destroy();
      } catch {
        // ignore
      }
    };
  }, [inView, thumbUrl, failed, capabilities.isLowDataMode, file, courseCode, isPreviewUser, compact]);

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-gradient-to-br from-slate-900 via-slate-900 to-cyan-950/80 ${className}`}
    >
      {/* Stylized blur-up slide placeholder (visible before load or under Low-Data Mode) */}
      <div
        aria-hidden="true"
        className={`absolute inset-0 flex flex-col justify-between p-3 transition-opacity duration-500 ${
          thumbUrl ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-cyan-300/90">
            {courseCode}
          </span>
          <FileText className="h-3.5 w-3.5 text-cyan-400/80" />
        </div>
        <div className="space-y-1.5">
          <div className="h-2 w-4/5 rounded-full bg-white/25" />
          <div className="h-1.5 w-3/5 rounded-full bg-white/15" />
          <div className="h-1.5 w-2/3 rounded-full bg-cyan-400/25" />
        </div>
        {!failed && !capabilities.isLowDataMode && (
          <div className="skeleton-shimmer pointer-events-none absolute inset-0 opacity-35" />
        )}
      </div>

      {/* Rendered PDF Page-1 Image with smooth blur-up transition */}
      {thumbUrl && (
        <img
          src={thumbUrl}
          alt={`Page 1 preview of ${file.title}`}
          loading="lazy"
          className="h-full w-full object-cover object-top transition-all duration-500 ease-out"
        />
      )}

      {/* Subtle top-right page count badge */}
      {file.page_count && file.page_count > 0 && (
        <span className="pointer-events-none absolute bottom-1.5 right-1.5 rounded-md bg-slate-950/80 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-100">
          {file.page_count}p
        </span>
      )}

      {/* Official micro-stamp when compact */}
      {compact && file.is_official && (
        <span className="pointer-events-none absolute left-1.5 top-1.5 inline-flex items-center gap-0.5 rounded-md bg-cyan-500/90 px-1.5 py-0.5 text-[9px] font-bold text-slate-950">
          <ShieldCheck className="h-2.5 w-2.5" />
          Official
        </span>
      )}
    </div>
  );
}
