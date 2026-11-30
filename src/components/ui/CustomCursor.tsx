import React, { useEffect, useRef, useState } from 'react';
import { usePreferences } from '../../context/PreferencesContext';

type CursorMode = 'default' | 'interactive' | 'label' | 'text';

const INTERACTIVE_SELECTOR =
  'a, button, [role="button"], [data-cursor="pointer"], summary, label[for], .cursor-pointer';
const TEXT_INPUT_SELECTOR =
  'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"]):not([type="submit"]), textarea, select, [contenteditable="true"]';

/**
 * Subtle desktop-only custom cursor: precision center dot + smoothly lerped
 * trailing ring that expands on interactive elements and displays contextual
 * labels ("View", "Drag", "Open") on elements with `data-cursor-label`.
 *
 * - Strictly syncs `html.has-custom-cursor` with live visibility so the native
 *   OS pointer is NEVER hidden unless the custom dot+ring is actively rendered,
 *   and NEVER leaks on top of the custom cursor across `cursor-pointer` elements.
 * - Restores immediately on window/iframe re-entry.
 * - Automatically disabled on touch/coarse pointers and reduced-motion.
 */
export function CustomCursor() {
  const { capabilities } = usePreferences();
  const [enabled, setEnabled] = useState(false);
  const [visible, setVisible] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [mode, setMode] = useState<CursorMode>('default');
  const [label, setLabel] = useState<string>('');

  const dotRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const finePointer = window.matchMedia('(pointer: fine) and (hover: hover)');
    const computeEnabled = () =>
      finePointer.matches &&
      !capabilities.isMobileViewport &&
      !capabilities.prefersReducedMotion;

    setEnabled(computeEnabled());

    const onMediaChange = () => setEnabled(computeEnabled());
    finePointer.addEventListener('change', onMediaChange);
    return () => finePointer.removeEventListener('change', onMediaChange);
  }, [capabilities.isMobileViewport, capabilities.prefersReducedMotion]);

  // Only hide the native OS cursor while the custom cursor is actively visible and not in a text field
  useEffect(() => {
    const root = document.documentElement;
    if (enabled && visible && mode !== 'text') {
      root.classList.add('has-custom-cursor');
    } else {
      root.classList.remove('has-custom-cursor');
    }
    return () => {
      root.classList.remove('has-custom-cursor');
    };
  }, [enabled, visible, mode]);

  useEffect(() => {
    if (!enabled) {
      setVisible(false);
      return;
    }

    const target = { x: -100, y: -100 };
    const ring = { x: -100, y: -100 };
    let rafId = 0;
    let isRunning = false;
    let isCurrentlyVisible = false;

    const render = () => {
      const dx = target.x - ring.x;
      const dy = target.y - ring.y;
      ring.x += dx * 0.18;
      ring.y += dy * 0.18;

      if (dotRef.current) {
        dotRef.current.style.transform = `translate3d(${target.x}px, ${target.y}px, 0) translate(-50%, -50%)`;
      }
      if (ringRef.current) {
        ringRef.current.style.transform = `translate3d(${ring.x}px, ${ring.y}px, 0) translate(-50%, -50%)`;
      }

      if (Math.abs(dx) > 0.15 || Math.abs(dy) > 0.15) {
        rafId = requestAnimationFrame(render);
      } else {
        ring.x = target.x;
        ring.y = target.y;
        if (ringRef.current) {
          ringRef.current.style.transform = `translate3d(${ring.x}px, ${ring.y}px, 0) translate(-50%, -50%)`;
        }
        isRunning = false;
      }
    };

    const scheduleRender = () => {
      if (!isRunning) {
        isRunning = true;
        rafId = requestAnimationFrame(render);
      }
    };

    const inspectTarget = (el: EventTarget | null) => {
      if (!(el instanceof Element)) {
        setMode('default');
        setLabel('');
        return;
      }

      const labeledEl = el.closest('[data-cursor-label]') as HTMLElement | null;
      const cursorLabel = labeledEl?.getAttribute('data-cursor-label')?.trim();
      if (cursorLabel) {
        setMode('label');
        setLabel(cursorLabel);
        return;
      }

      if (el.closest(TEXT_INPUT_SELECTOR)) {
        setMode('text');
        setLabel('');
        return;
      }

      if (el.closest(INTERACTIVE_SELECTOR)) {
        setMode('interactive');
        setLabel('');
        return;
      }

      setMode('default');
      setLabel('');
    };

    const syncPosition = (clientX: number, clientY: number, el: EventTarget | null) => {
      target.x = clientX;
      target.y = clientY;

      if (!isCurrentlyVisible) {
        isCurrentlyVisible = true;
        ring.x = clientX;
        ring.y = clientY;
        if (dotRef.current) {
          dotRef.current.style.transform = `translate3d(${clientX}px, ${clientY}px, 0) translate(-50%, -50%)`;
        }
        if (ringRef.current) {
          ringRef.current.style.transform = `translate3d(${clientX}px, ${clientY}px, 0) translate(-50%, -50%)`;
        }
        setVisible(true);
      }

      inspectTarget(el);
      scheduleRender();
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        if (isCurrentlyVisible) {
          isCurrentlyVisible = false;
          setVisible(false);
        }
        return;
      }
      syncPosition(e.clientX, e.clientY, e.target);
    };

    const onMouseMove = (e: MouseEvent) => {
      syncPosition(e.clientX, e.clientY, e.target);
    };

    const onPointerOver = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      inspectTarget(e.target);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      setPressed(true);
    };

    const onPointerUp = () => setPressed(false);

    const onPointerLeave = () => {
      isCurrentlyVisible = false;
      setVisible(false);
      setPressed(false);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('mousemove', onMouseMove, { passive: true });
    window.addEventListener('pointerover', onPointerOver, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    document.documentElement.addEventListener('mouseleave', onPointerLeave);
    window.addEventListener('blur', onPointerLeave);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('pointerover', onPointerOver);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      document.documentElement.removeEventListener('mouseleave', onPointerLeave);
      window.removeEventListener('blur', onPointerLeave);
    };
  }, [enabled]);

  if (!enabled) return null;

  const isHidden = !visible || mode === 'text';
  const showLabel = mode === 'label' && label.length > 0;
  const isInteractive = mode === 'interactive';

  return (
    <>
      {/* Trailing luminous ring or contextual 3D badge (above intro & modals) */}
      <div
        ref={ringRef}
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0 z-[10050] will-change-transform"
        style={{ opacity: isHidden ? 0 : 1, transition: 'opacity 140ms ease' }}
      >
        <div
          className="flex items-center justify-center rounded-full transition-[width,height,background-color,border-color,transform] duration-200 ease-out"
          style={{
            width: showLabel ? '64px' : isInteractive ? '44px' : '30px',
            height: showLabel ? '30px' : isInteractive ? '44px' : '30px',
            border: showLabel
              ? '1px solid rgba(167, 139, 250, 0.5)'
              : isInteractive
                ? '1.5px solid var(--accent-cyan)'
                : '1.5px solid var(--cursor-ring)',
            backgroundColor: showLabel
              ? 'var(--cursor-badge-bg)'
              : isInteractive
                ? 'var(--cursor-ring-bg)'
                : 'transparent',
            boxShadow: showLabel
              ? '0 8px 24px -6px rgba(139, 92, 246, 0.45)'
              : isInteractive
                ? '0 0 20px -4px rgba(34, 211, 238, 0.35)'
                : 'none',
            transform: pressed ? 'scale(0.86)' : 'scale(1)',
          }}
        >
          {showLabel && (
            <span
              className="font-display text-[10px] font-semibold tracking-[0.14em] uppercase"
              style={{ color: 'var(--cursor-badge-text)' }}
            >
              {label}
            </span>
          )}
        </div>
      </div>

      {/* High-contrast precision center dot */}
      <div
        ref={dotRef}
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0 z-[10051] will-change-transform"
        style={{
          opacity: isHidden || showLabel ? 0 : 1,
          transition: 'opacity 120ms ease',
        }}
      >
        <div
          className="rounded-full transition-transform duration-150 ease-out"
          style={{
            width: isInteractive ? '6px' : '7px',
            height: isInteractive ? '6px' : '7px',
            backgroundColor: isInteractive ? 'var(--accent-cyan)' : 'var(--cursor-dot)',
            boxShadow: '0 0 0 1.5px rgba(7, 11, 20, 0.55)',
            transform: pressed ? 'scale(0.7)' : 'scale(1)',
          }}
        />
      </div>
    </>
  );
}
