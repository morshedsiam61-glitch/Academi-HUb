import { useEffect, useRef, useState } from 'react';

/**
 * Throttles rapidly changing values (such as 4x simulation ticks or live event streams)
 * so expensive visual trees update at most once every `intervalMs` (default 250ms),
 * while always flushing the final trailing state when updates settle.
 */
export function useThrottledValue<T>(value: T, intervalMs = 250): T {
  const [throttled, setThrottled] = useState<T>(value);
  const lastUpdatedRef = useRef<number>(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const now = Date.now();
    const elapsed = now - lastUpdatedRef.current;

    if (elapsed >= intervalMs) {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      lastUpdatedRef.current = now;
      setThrottled(value);
      return;
    }

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }

    timerRef.current = window.setTimeout(() => {
      lastUpdatedRef.current = Date.now();
      timerRef.current = null;
      setThrottled(value);
    }, Math.max(16, intervalMs - elapsed));

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [value, intervalMs]);

  return throttled;
}
