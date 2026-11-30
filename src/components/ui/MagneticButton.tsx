import React, { useRef, useState } from 'react';
import { usePreferences } from '../../context/PreferencesContext';

export interface MagneticButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** Magnetic pull factor (0.15 - 0.35 feels refined). Defaults to 0.24. */
  strength?: number;
  /** Optional custom cursor badge label on hover (e.g., "Open", "View"). */
  cursorLabel?: string;
}

/**
 * Tactile magnetic button that gently pulls toward the cursor on desktop pointers,
 * with crisp press-in feedback and zero motion overhead on touch or reduced-motion.
 */
export function MagneticButton({
  children,
  className = '',
  strength = 0.24,
  cursorLabel,
  onMouseMove,
  onMouseLeave,
  style,
  type = 'button',
  ...rest
}: MagneticButtonProps) {
  const { capabilities } = usePreferences();
  const ref = useRef<HTMLButtonElement>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [hovered, setHovered] = useState(false);

  const canMagnetize =
    !capabilities.prefersReducedMotion &&
    !capabilities.isMobileViewport &&
    !rest.disabled;

  const handleMouseMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    onMouseMove?.(e);
    if (!canMagnetize || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    // Clamp pull distance so wide buttons stay balanced
    const maxShift = 10;
    const x = Math.max(-maxShift, Math.min(maxShift, dx * strength));
    const y = Math.max(-maxShift, Math.min(maxShift, dy * strength));
    setOffset({ x, y });
    if (!hovered) setHovered(true);
  };

  const handleMouseLeave = (e: React.MouseEvent<HTMLButtonElement>) => {
    onMouseLeave?.(e);
    if (!canMagnetize) return;
    setOffset({ x: 0, y: 0 });
    setHovered(false);
  };

  return (
    <button
      ref={ref}
      type={type}
      data-cursor-label={cursorLabel}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{
        ...style,
        transform: canMagnetize
          ? `translate3d(${offset.x.toFixed(2)}px, ${offset.y.toFixed(2)}px, 0)`
          : style?.transform,
        transition: hovered
          ? 'transform 140ms cubic-bezier(0.16, 1, 0.3, 1)'
          : 'transform 420ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
      className={`btn-tactile ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
