import React, { useEffect, useMemo, useRef } from 'react';
import type { FloatingWorldVariant } from './FloatingWorld3D';

type SpriteKind =
  | 'plane'
  | 'book'
  | 'pencil'
  | 'cap'
  | 'bulb'
  | 'star'
  | 'cloud'
  | 'bubble';

interface SpriteItem {
  id: string;
  kind: SpriteKind;
  left: number;
  top: number;
  size: number;
  depth: 'near' | 'mid' | 'far';
  dur: number;
  delay: number;
  rotate: number;
  accent: string;
}

const DESKTOP_SPRITES: SpriteItem[] = [
  { id: 's1', kind: 'plane', left: 7, top: 14, size: 46, depth: 'near', dur: 7.5, delay: -1.2, rotate: -14, accent: '#22D3EE' },
  { id: 's2', kind: 'book', left: 89, top: 18, size: 48, depth: 'near', dur: 8.2, delay: -3.1, rotate: 11, accent: '#8B5CF6' },
  { id: 's3', kind: 'cap', left: 12, top: 68, size: 44, depth: 'mid', dur: 10.5, delay: -2.4, rotate: -9, accent: '#8B5CF6' },
  { id: 's4', kind: 'bulb', left: 91, top: 62, size: 40, depth: 'mid', dur: 9.4, delay: -4.2, rotate: 8, accent: '#FF6A2B' },
  { id: 's5', kind: 'pencil', left: 22, top: 26, size: 38, depth: 'far', dur: 13.5, delay: -0.8, rotate: 28, accent: '#FF6A2B' },
  { id: 's6', kind: 'star', left: 78, top: 12, size: 30, depth: 'mid', dur: 9.8, delay: -5.1, rotate: 15, accent: '#FF6A2B' },
  { id: 's7', kind: 'cloud', left: 4, top: 44, size: 58, depth: 'far', dur: 15.2, delay: -6.0, rotate: 0, accent: '#94A3B8' },
  { id: 's8', kind: 'bubble', left: 84, top: 38, size: 34, depth: 'mid', dur: 11.2, delay: -1.9, rotate: 0, accent: '#22D3EE' },
  { id: 's9', kind: 'star', left: 16, top: 86, size: 28, depth: 'far', dur: 14.0, delay: -3.7, rotate: -18, accent: '#34D399' },
  { id: 's10', kind: 'plane', left: 74, top: 82, size: 42, depth: 'near', dur: 8.6, delay: -2.0, rotate: -10, accent: '#A78BFA' },
  { id: 's11', kind: 'book', left: 6, top: 82, size: 38, depth: 'far', dur: 14.8, delay: -7.1, rotate: -12, accent: '#34D399' },
  { id: 's12', kind: 'bubble', left: 32, top: 10, size: 28, depth: 'far', dur: 13.2, delay: -4.8, rotate: 0, accent: '#8B5CF6' },
  { id: 's13', kind: 'bulb', left: 64, top: 16, size: 32, depth: 'far', dur: 14.5, delay: -2.9, rotate: -6, accent: '#22D3EE' },
  { id: 's14', kind: 'cloud', left: 86, top: 84, size: 54, depth: 'far', dur: 16.0, delay: -9.2, rotate: 0, accent: '#CBD5E1' },
  { id: 's15', kind: 'pencil', left: 93, top: 42, size: 36, depth: 'mid', dur: 10.2, delay: -5.6, rotate: -34, accent: '#22D3EE' },
  { id: 's16', kind: 'star', left: 46, top: 8, size: 24, depth: 'far', dur: 13.6, delay: -1.4, rotate: 22, accent: '#22D3EE' },
  { id: 's17', kind: 'cap', left: 81, top: 52, size: 34, depth: 'far', dur: 15.0, delay: -6.4, rotate: 12, accent: '#34D399' },
  { id: 's18', kind: 'bubble', left: 26, top: 76, size: 30, depth: 'mid', dur: 10.8, delay: -3.3, rotate: 0, accent: '#FF6A2B' },
  { id: 's19', kind: 'star', left: 56, top: 90, size: 26, depth: 'far', dur: 14.2, delay: -8.0, rotate: 10, accent: '#8B5CF6' },
  { id: 's20', kind: 'book', left: 38, top: 88, size: 32, depth: 'far', dur: 15.4, delay: -4.5, rotate: 9, accent: '#FF6A2B' },
  { id: 's21', kind: 'bubble', left: 11, top: 32, size: 24, depth: 'mid', dur: 9.6, delay: -2.2, rotate: 0, accent: '#34D399' },
  { id: 's22', kind: 'plane', left: 52, top: 20, size: 32, depth: 'far', dur: 14.6, delay: -7.5, rotate: -16, accent: '#FF6A2B' },
];

function SpriteGlyph({ kind, accent }: { kind: SpriteKind; accent: string }) {
  switch (kind) {
    case 'plane':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="h-full w-full">
          <path d="M56 12L8 31L26 37L56 12Z" fill={accent} fillOpacity="0.88" />
          <path d="M56 12L26 37L31 53L56 12Z" fill="#F4F7FC" fillOpacity="0.65" />
          <path d="M26 37L38 43L31 53L26 37Z" fill="#0C1324" fillOpacity="0.35" />
        </svg>
      );
    case 'book':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="h-full w-full">
          <path d="M12 20L36 10L54 19L30 29L12 20Z" fill={accent} fillOpacity="0.92" />
          <path d="M12 20L30 29V48L12 39V20Z" fill={accent} fillOpacity="0.58" />
          <path d="M30 29L54 19V38L30 48V29Z" fill="#F4F7FC" fillOpacity="0.72" />
          <path d="M34 33L50 26" stroke={accent} strokeWidth="2.5" strokeLinecap="round" strokeOpacity="0.7" />
        </svg>
      );
    case 'pencil':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="h-full w-full">
          <rect x="26" y="10" width="12" height="34" rx="3" fill={accent} fillOpacity="0.88" />
          <rect x="26" y="10" width="12" height="7" rx="2.5" fill="#F4F7FC" fillOpacity="0.78" />
          <path d="M26 44H38L32 56L26 44Z" fill="#FDE68A" fillOpacity="0.88" />
          <path d="M30 52H34L32 56L30 52Z" fill="#0C1324" />
        </svg>
      );
    case 'cap':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="h-full w-full">
          <path d="M32 12L58 24L32 36L6 24L32 12Z" fill={accent} fillOpacity="0.9" />
          <path d="M16 30V43C16 47 23 50 32 50C41 50 48 47 48 43V30L32 37.5L16 30Z" fill={accent} fillOpacity="0.55" />
          <path d="M52 27V40" stroke="#FF6A2B" strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="52" cy="42" r="3" fill="#FF6A2B" />
        </svg>
      );
    case 'bulb':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="h-full w-full">
          <circle cx="32" cy="26" r="15" fill={accent} fillOpacity="0.24" />
          <circle cx="32" cy="26" r="10.5" fill={accent} fillOpacity="0.85" />
          <rect x="26" y="38" width="12" height="8" rx="3" fill="#CBD5E1" fillOpacity="0.82" />
          <path d="M28 48H36" stroke="#94A3B8" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );
    case 'star':
      return (
        <svg viewBox="0 0 64 64" fill="none" className="h-full w-full">
          <path
            d="M32 8L37.8 24.2L54 30L37.8 35.8L32 52L26.2 35.8L10 30L26.2 24.2L32 8Z"
            fill={accent}
            fillOpacity="0.88"
          />
        </svg>
      );
    case 'cloud':
      return (
        <svg viewBox="0 0 80 48" fill="none" className="h-full w-full">
          <rect x="10" y="20" width="60" height="20" rx="10" fill={accent} fillOpacity="0.34" />
          <circle cx="28" cy="22" r="12" fill={accent} fillOpacity="0.38" />
          <circle cx="46" cy="18" r="15" fill={accent} fillOpacity="0.44" />
        </svg>
      );
    case 'bubble':
    default:
      return (
        <svg viewBox="0 0 64 64" fill="none" className="h-full w-full">
          <circle cx="32" cy="32" r="22" fill={accent} fillOpacity="0.16" stroke={accent} strokeOpacity="0.55" strokeWidth="2" />
          <ellipse cx="24" cy="22" rx="6" ry="3.5" transform="rotate(-30 24 22)" fill="#FFFFFF" fillOpacity="0.55" />
        </svg>
      );
  }
}

/**
 * Lightweight layered SVG/CSS Floating World used for mobile, 3D-Off, Low-Data Mode,
 * Reduced Motion (static), and WebGL fallback.
 */
export function FloatingWorld2D({
  variant,
  isMobile,
  isLowData,
  prefersReducedMotion,
}: {
  variant: FloatingWorldVariant;
  isMobile: boolean;
  isLowData: boolean;
  prefersReducedMotion: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  const visibleSprites = useMemo(() => {
    if (isLowData) return DESKTOP_SPRITES.slice(0, 5);
    if (isMobile) return DESKTOP_SPRITES.slice(0, 8);
    return DESKTOP_SPRITES;
  }, [isLowData, isMobile]);

  // Subtle CSS-variable pointer parallax on desktop (zero React state re-renders)
  useEffect(() => {
    if (prefersReducedMotion || isMobile || isLowData) return;
    let rafId = 0;
    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;

    const tick = () => {
      currentX += (targetX - currentX) * 0.08;
      currentY += (targetY - currentY) * 0.08;
      if (containerRef.current) {
        containerRef.current.style.setProperty('--fw-mx', currentX.toFixed(3));
        containerRef.current.style.setProperty('--fw-my', currentY.toFixed(3));
      }
      if (Math.abs(targetX - currentX) > 0.002 || Math.abs(targetY - currentY) > 0.002) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = 0;
      }
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      targetX = (e.clientX / window.innerWidth - 0.5) * 2;
      targetY = (e.clientY / window.innerHeight - 0.5) * 2;
      if (!rafId) rafId = requestAnimationFrame(tick);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [prefersReducedMotion, isMobile, isLowData]);

  const isLanding = variant === 'landing';

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-[5] overflow-hidden select-none"
      style={
        {
          '--fw-mx': 0,
          '--fw-my': 0,
        } as React.CSSProperties
      }
    >
      {/* Dramatic floating glass slide cards & crossing paper plane on Landing/Login */}
      {isLanding && !isLowData && (
        <>
          <div
            className={`absolute left-[4%] top-[16%] hidden h-32 w-52 rounded-2xl border border-white/90 bg-white/70 p-4 shadow-[0_16px_36px_-14px_rgba(30,41,59,0.14)] backdrop-blur-xl dark:border-white/15 dark:bg-violet-500/10 dark:shadow-2xl lg:block ${
              prefersReducedMotion ? '' : 'fw-bob-mid'
            }`}
            style={
              {
                opacity: 0.56,
                '--fw-dur': '11s',
                transform: 'translate3d(calc(var(--fw-mx) * -14px), calc(var(--fw-my) * -10px), 0) rotate(-6deg)',
              } as React.CSSProperties
            }
          >
            <div className="h-2.5 w-16 rounded-full bg-indigo-500/55 dark:bg-violet-400/60" />
            <div className="mt-3 h-2 w-36 rounded-full bg-slate-400/35 dark:bg-white/25" />
            <div className="mt-2 h-2 w-28 rounded-full bg-slate-300/40 dark:bg-white/15" />
            <div className="mt-4 flex gap-2">
              <div className="h-6 w-12 rounded-lg bg-sky-500/20 dark:bg-cyan-400/25" />
              <div className="h-6 w-16 rounded-lg bg-orange-500/20 dark:bg-orange-400/25" />
            </div>
          </div>

          <div
            className={`absolute right-[5%] top-[54%] hidden h-32 w-52 rounded-2xl border border-white/90 bg-white/70 p-4 shadow-[0_16px_36px_-14px_rgba(30,41,59,0.14)] backdrop-blur-xl dark:border-white/15 dark:bg-cyan-500/10 dark:shadow-2xl lg:block ${
              prefersReducedMotion ? '' : 'fw-bob-near'
            }`}
            style={
              {
                opacity: 0.56,
                '--fw-dur': '9.5s',
                '--fw-delay': '-3s',
                transform: 'translate3d(calc(var(--fw-mx) * 16px), calc(var(--fw-my) * 12px), 0) rotate(5deg)',
              } as React.CSSProperties
            }
          >
            <div className="h-2.5 w-20 rounded-full bg-sky-500/55 dark:bg-cyan-400/60" />
            <div className="mt-3 flex items-end gap-1.5">
              <div className="h-6 w-4 rounded-t bg-emerald-500/45 dark:bg-emerald-400/50" />
              <div className="h-10 w-4 rounded-t bg-sky-500/45 dark:bg-cyan-400/50" />
              <div className="h-12 w-4 rounded-t bg-orange-500/50 dark:bg-orange-400/60" />
              <div className="h-8 w-4 rounded-t bg-indigo-500/45 dark:bg-violet-400/50" />
            </div>
          </div>

          {!prefersReducedMotion && (
            <div className="fw-plane-glide absolute left-0 top-[28%] h-12 w-12 opacity-65">
              <SpriteGlyph kind="plane" accent="#FF6A2B" />
            </div>
          )}
        </>
      )}

      {/* Depth-layered academic sprites */}
      {visibleSprites.map((item) => {
        const depthFactor = item.depth === 'near' ? 18 : item.depth === 'mid' ? 10 : 5;
        const baseOpacity = isLanding
          ? item.depth === 'near'
            ? 0.44
            : item.depth === 'mid'
              ? 0.32
              : 0.2
          : item.depth === 'near'
            ? 0.28
            : item.depth === 'mid'
              ? 0.2
              : 0.13;

        const animClass = prefersReducedMotion
          ? ''
          : item.depth === 'near'
            ? 'fw-bob-near'
            : item.depth === 'mid'
              ? 'fw-bob-mid'
              : 'fw-bob-far';

        return (
          <div
            key={item.id}
            className="absolute"
            style={{
              left: `${item.left}%`,
              top: `${item.top}%`,
              width: `${item.size}px`,
              height: `${item.size}px`,
              opacity: baseOpacity,
              filter: item.depth === 'far' ? 'blur(1.4px)' : undefined,
              transform: `translate3d(calc(var(--fw-mx) * ${depthFactor}px), calc(var(--fw-my) * ${depthFactor}px), 0)`,
            }}
          >
            <div
              className={`h-full w-full ${animClass}`}
              style={
                {
                  '--fw-dur': `${item.dur}s`,
                  '--fw-delay': `${item.delay}s`,
                } as React.CSSProperties
              }
            >
              <div
                className="h-full w-full"
                style={{ transform: `rotate(${item.rotate}deg)` }}
              >
                <SpriteGlyph kind={item.kind} accent={item.accent} />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
