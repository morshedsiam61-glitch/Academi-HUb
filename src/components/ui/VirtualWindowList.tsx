import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

interface VirtualScrollListProps<T> {
  items: readonly T[];
  estimateRowHeight: number;
  overscan?: number;
  virtualizeThreshold?: number;
  className?: string;
  emptyState?: React.ReactNode;
  getKey: (item: T, index: number) => string | number;
  renderRow: (item: T, index: number) => React.ReactNode;
  role?: string;
  'aria-label'?: string;
}

/**
 * Zero-dependency fixed/estimated-height virtualized scroll container.
 * Renders all rows directly when below `virtualizeThreshold` to preserve exact
 * natural layout, and switches seamlessly to windowed virtualization for large
 * streams (500+ events, outbox emails, etc.) so scrolling stays 60fps.
 */
export function VirtualScrollList<T>({
  items,
  estimateRowHeight,
  overscan = 6,
  virtualizeThreshold = 35,
  className = '',
  emptyState = null,
  getKey,
  renderRow,
  role,
  'aria-label': ariaLabel,
}: VirtualScrollListProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(420);

  const shouldVirtualize = items.length >= virtualizeThreshold;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !shouldVirtualize) return;

    const updateHeight = () => {
      if (el.clientHeight > 0) {
        setViewportHeight(el.clientHeight);
      }
    };
    updateHeight();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateHeight);
      ro.observe(el);
      return () => ro.disconnect();
    }
  }, [shouldVirtualize]);

  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  }, []);

  const { startIndex, endIndex, topSpacer, bottomSpacer } = useMemo(() => {
    if (!shouldVirtualize) {
      return {
        startIndex: 0,
        endIndex: items.length,
        topSpacer: 0,
        bottomSpacer: 0,
      };
    }

    const total = items.length;
    const rawStart = Math.floor(scrollTop / estimateRowHeight) - overscan;
    const start = Math.max(0, rawStart);
    const visibleCount = Math.ceil(viewportHeight / estimateRowHeight) + overscan * 2;
    const end = Math.min(total, start + visibleCount);

    return {
      startIndex: start,
      endIndex: end,
      topSpacer: start * estimateRowHeight,
      bottomSpacer: Math.max(0, (total - end) * estimateRowHeight),
    };
  }, [shouldVirtualize, items.length, scrollTop, estimateRowHeight, overscan, viewportHeight]);

  if (items.length === 0) {
    return (
      <div ref={containerRef} className={className} role={role} aria-label={ariaLabel} data-lenis-prevent>
        {emptyState}
      </div>
    );
  }

  const visibleSlice = shouldVirtualize ? items.slice(startIndex, endIndex) : items;

  return (
    <div
      ref={containerRef}
      onScroll={shouldVirtualize ? handleScroll : undefined}
      className={className}
      role={role}
      aria-label={ariaLabel}
      data-lenis-prevent
    >
      {shouldVirtualize && topSpacer > 0 && (
        <div aria-hidden="true" style={{ height: topSpacer, flexShrink: 0 }} />
      )}
      {visibleSlice.map((item, offset) => {
        const absoluteIndex = startIndex + offset;
        return (
          <React.Fragment key={getKey(item, absoluteIndex)}>
            {renderRow(item, absoluteIndex)}
          </React.Fragment>
        );
      })}
      {shouldVirtualize && bottomSpacer > 0 && (
        <div aria-hidden="true" style={{ height: bottomSpacer, flexShrink: 0 }} />
      )}
    </div>
  );
}

/**
 * Progressive IntersectionObserver windowing hook for responsive grids & card feeds
 * (such as Notices and Files) so 500+ items never choke initial render or scroll,
 * while preserving full responsive CSS Grid layouts and smooth incremental loading.
 */
export function useProgressiveWindow<T>(
  items: readonly T[],
  initialBatch = 24,
  step = 24,
): {
  visibleItems: readonly T[];
  hasMore: boolean;
  remainingCount: number;
  sentinelRef: React.RefObject<HTMLDivElement | null>;
  showMore: () => void;
} {
  const [limit, setLimit] = useState(initialBatch);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  // Reset batch size cleanly when the underlying list shrinks dramatically (e.g., new filter)
  useEffect(() => {
    if (items.length <= initialBatch) {
      setLimit(initialBatch);
    } else if (limit < initialBatch) {
      setLimit(initialBatch);
    }
  }, [items.length, initialBatch, limit]);

  const showMore = useCallback(() => {
    setLimit((prev) => Math.min(items.length, prev + step));
  }, [items.length, step]);

  const hasMore = items.length > limit;

  useEffect(() => {
    if (!hasMore) return;
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setLimit((prev) => Math.min(items.length, prev + step));
        }
      },
      { rootMargin: '320px' },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, items.length, step]);

  const visibleItems = useMemo(
    () => (items.length > limit ? items.slice(0, limit) : items),
    [items, limit],
  );

  return {
    visibleItems,
    hasMore,
    remainingCount: Math.max(0, items.length - visibleItems.length),
    sentinelRef,
    showMore,
  };
}
