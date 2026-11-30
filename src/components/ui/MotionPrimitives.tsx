import React, { useEffect, useRef, useState } from 'react';
import { usePreferences } from '../../context/PreferencesContext';

/** Animated numeric counter with tabular numerals */
export function AnimatedNumber({
  value,
  suffix = '',
  decimals = 0,
  className = '',
}: {
  value: number;
  suffix?: string;
  decimals?: number;
  className?: string;
}) {
  const { capabilities } = usePreferences();
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    if (capabilities.prefersReducedMotion) {
      setDisplay(value);
      prevRef.current = value;
      return;
    }

    const start = prevRef.current;
    const diff = value - start;
    if (diff === 0) return;

    const duration = 520;
    const startedAt = performance.now();
    let rafId = 0;

    const step = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(start + diff * eased);
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        prevRef.current = value;
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [value, capabilities.prefersReducedMotion]);

  return (
    <span className={`font-mono tabular-nums ${className}`}>
      {display.toFixed(decimals)}
      {suffix}
    </span>
  );
}

export { MagneticButton } from './MagneticButton';

/** Subtle desktop hover tilt & soft radial glare card (automatically disabled on mobile & reduced-motion) */
export function InteractiveCard({
  children,
  className = '',
  onClick,
}: {
  children: React.ReactNode;
  className?: string;
  onClick?: () => void;
}) {
  const { capabilities } = usePreferences();
  const ref = useRef<HTMLDivElement>(null);
  const [transform, setTransform] = useState('perspective(900px) rotateX(0deg) rotateY(0deg)');
  const [glare, setGlare] = useState({ x: 50, y: 50, visible: false });

  const canTilt = !capabilities.prefersReducedMotion && !capabilities.isMobileViewport;

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!canTilt || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const rx = (py - 0.5) * -4.5;
    const ry = (px - 0.5) * 4.5;
    setTransform(
      `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateY(-2px)`,
    );
    setGlare({ x: px * 100, y: py * 100, visible: true });
  };

  const handleMouseLeave = () => {
    if (!canTilt) return;
    setTransform('perspective(900px) rotateX(0deg) rotateY(0deg) translateY(0px)');
    setGlare((prev) => ({ ...prev, visible: false }));
  };

  return (
    <div
      ref={ref}
      onClick={onClick}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={
        canTilt
          ? { transform, transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)' }
          : undefined
      }
      className={`glass-panel overflow-hidden rounded-2xl ${className}`}
    >
      {canTilt && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-300"
          style={{
            opacity: glare.visible ? 1 : 0,
            background: `radial-gradient(320px circle at ${glare.x.toFixed(1)}% ${glare.y.toFixed(1)}%, rgba(167, 139, 250, 0.14), rgba(34, 211, 238, 0.05) 42%, transparent 72%)`,
          }}
        />
      )}
      {children}
    </div>
  );
}

/** Skeleton loader for workspace cards */
export function WorkspaceSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading classroom content">
      <div className="skeleton-shimmer h-48 w-full rounded-3xl" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton-shimmer h-28 rounded-2xl" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="skeleton-shimmer h-64 rounded-2xl" />
        <div className="skeleton-shimmer h-64 rounded-2xl" />
      </div>
    </div>
  );
}

/** Role accent display helper (never relies on color alone) */
export function getRoleDisplay(role: 'teacher' | 'monitor' | 'student') {
  if (role === 'teacher') {
    return {
      label: 'Teacher',
      accentVar: 'var(--role-teacher)',
      softBgVar: 'var(--role-teacher-soft)',
      textClass: 'text-violet-600 dark:text-violet-400',
    };
  }
  if (role === 'monitor') {
    return {
      label: 'Class Representative',
      shortLabel: 'CR',
      accentVar: 'var(--role-cr)',
      softBgVar: 'var(--role-cr-soft)',
      textClass: 'text-cyan-700 dark:text-cyan-400',
    };
  }
  return {
    label: 'Student',
    accentVar: 'var(--role-student)',
    softBgVar: 'var(--role-student-soft)',
    textClass: 'text-emerald-700 dark:text-emerald-400',
  };
}
