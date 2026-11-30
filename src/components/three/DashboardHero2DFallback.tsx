import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import type { MemberRole } from '../../types/academic';

interface Props {
  role: MemberRole;
  attendancePct?: number;
  safeSkipBuffer?: number;
  memberCount?: number;
  memberRoles?: MemberRole[];
  pendingCount?: number;
  prefersReducedMotion?: boolean;
}

/**
 * Soft-isometric 2D SVG hero scenes for all 3 roles (used when 3D is Off,
 * Low-Data Mode, no WebGL, or low-end device). Lightly animated when motion
 * is allowed; completely static with final values under Reduced Motion.
 */
export function DashboardHero2DFallback({
  role,
  attendancePct = 88,
  safeSkipBuffer = 2,
  memberCount = 6,
  memberRoles,
  pendingCount = 0,
  prefersReducedMotion = false,
}: Props) {
  const clamped = Math.max(0, Math.min(100, attendancePct));
  const [ringPct, setRingPct] = useState(prefersReducedMotion ? clamped : 0);

  useEffect(() => {
    if (prefersReducedMotion) {
      setRingPct(clamped);
      return;
    }
    const t = window.setTimeout(() => setRingPct(clamped), 60);
    return () => window.clearTimeout(t);
  }, [clamped, prefersReducedMotion]);

  if (role === 'student') {
    const radius = 60;
    const circumference = 2 * Math.PI * radius;
    const offset = circumference - (ringPct / 100) * circumference;
    const strokeColor = clamped >= 85 ? '#34D399' : clamped >= 80 ? '#F59E0B' : '#F87171';

    return (
      <div className="flex h-full w-full items-center justify-center">
        <svg viewBox="0 0 180 180" className="h-44 w-44 sm:h-48 sm:w-48" aria-label={`Attendance ${clamped.toFixed(0)}%`}>
          <defs>
            <radialGradient id="stu-ring-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={strokeColor} stopOpacity="0.24" />
              <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="90" cy="90" r="80" fill="url(#stu-ring-glow)" />
          <circle
            cx="90"
            cy="90"
            r={radius}
            fill="none"
            stroke="var(--border-strong)"
            strokeWidth="12"
          />
          <circle
            cx="90"
            cy="90"
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            transform="rotate(-90 90 90)"
            style={{
              transition: prefersReducedMotion ? 'none' : 'stroke-dashoffset 850ms cubic-bezier(0.16, 1, 0.3, 1)',
              filter: `drop-shadow(0 0 8px ${strokeColor}66)`,
            }}
          />
          <circle
            cx="90"
            cy="90"
            r="44"
            fill="none"
            stroke="#22D3EE"
            strokeOpacity="0.32"
            strokeWidth="1.5"
            strokeDasharray="4 4"
          />
          <text
            x="90"
            y="88"
            textAnchor="middle"
            fill="var(--text-primary)"
            className="font-mono text-[26px] font-bold"
          >
            {clamped.toFixed(0)}%
          </text>
          <text
            x="90"
            y="108"
            textAnchor="middle"
            fill="var(--text-muted)"
            className="font-mono text-[10px] font-medium uppercase"
          >
            +{safeSkipBuffer} safe skips
          </text>
        </svg>
      </div>
    );
  }

  if (role === 'monitor') {
    const accent = pendingCount > 0 ? '#FF6A2B' : '#22D3EE';
    return (
      <div className="flex h-full w-full items-center justify-center">
        <svg viewBox="0 0 220 180" className="h-44 w-52 sm:h-48 sm:w-56" aria-hidden="true">
          <defs>
            <linearGradient id="cr-mega-grad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#22D3EE" />
              <stop offset="100%" stopColor="#8B5CF6" />
            </linearGradient>
            <radialGradient id="cr-aura" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#22D3EE" stopOpacity="0" />
            </radialGradient>
          </defs>

          <ellipse cx="110" cy="112" rx="88" ry="52" fill="url(#cr-aura)" />

          {/* Isometric Timetable Base */}
          <g transform="translate(30, 108)">
            <path d="M80 0 L156 26 L80 54 L4 26 Z" fill="#13203B" stroke="#22D3EE" strokeOpacity="0.35" strokeWidth="1.4" />
            <path d="M80 10 L114 22 L80 35 L46 22 Z" fill={accent} fillOpacity="0.45" />
            <path d="M120 24 L144 32 L120 42 L96 32 Z" fill="#8B5CF6" fillOpacity="0.35" />
            <path d="M40 24 L64 32 L40 42 L16 32 Z" fill="#22D3EE" fillOpacity="0.3" />
          </g>

          {/* Floating Glowing Megaphone */}
          <motion.g
            animate={prefersReducedMotion ? undefined : { y: [0, -5, 0] }}
            transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
          >
            {/* Handle */}
            <rect x="64" y="84" width="11" height="26" rx="5" transform="rotate(16 64 84)" fill="#1E293B" stroke="#94A3B8" strokeOpacity="0.4" />
            {/* Cone */}
            <path d="M58 76 L118 46 L124 98 L58 84 Z" fill="url(#cr-mega-grad)" stroke="#E0F2FE" strokeOpacity="0.35" strokeWidth="1.5" />
            {/* Orange Bell Rim */}
            <ellipse cx="121" cy="72" rx="7" ry="26" fill="#0F172A" stroke="#FF6A2B" strokeWidth="3.5" />
            {/* Back cap */}
            <rect x="46" y="72" width="16" height="16" rx="6" fill="#8B5CF6" />
          </motion.g>

          {/* Flying Paper Planes */}
          <motion.g
            animate={prefersReducedMotion ? undefined : { x: [0, 8, 0], y: [0, -6, 0] }}
            transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
          >
            <path d="M142 54 L176 42 L156 66 L152 57 Z" fill="#E0F2FE" />
            <path d="M156 66 L176 42 L149 56 Z" fill="#22D3EE" fillOpacity="0.7" />
          </motion.g>
          <motion.g
            animate={prefersReducedMotion ? undefined : { x: [0, 10, 0], y: [0, -4, 0] }}
            transition={{ duration: 3.2, delay: 0.4, repeat: Infinity, ease: 'easeInOut' }}
          >
            <path d="M156 80 L194 74 L170 94 L167 84 Z" fill="#FF6A2B" />
            <path d="M170 94 L194 74 L162 82 Z" fill="#FDBA74" fillOpacity="0.7" />
          </motion.g>
        </svg>
      </div>
    );
  }

  // Teacher 2D soft-isometric Class Cluster (glowing sphere + slide cards + 1 dot per enrolled member)
  const rolesList: MemberRole[] =
    memberRoles && memberRoles.length > 0
      ? memberRoles.slice(0, 20)
      : Array.from({ length: Math.min(16, Math.max(0, memberCount)) }, (_, i) =>
          i === 0 ? 'teacher' : i === 1 ? 'monitor' : 'student',
        );

  return (
    <div className="flex h-full w-full items-center justify-center">
      <svg viewBox="0 0 210 180" className="h-44 w-52 sm:h-48 sm:w-56" aria-hidden="true">
        <defs>
          <radialGradient id="teach-core" cx="40%" cy="35%" r="65%">
            <stop offset="0%" stopColor="#C4B5FD" />
            <stop offset="55%" stopColor="#8B5CF6" />
            <stop offset="100%" stopColor="#4C1D95" />
          </radialGradient>
          <radialGradient id="teach-aura" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0" />
          </radialGradient>
        </defs>

        <circle cx="105" cy="90" r="78" fill="url(#teach-aura)" />
        <ellipse cx="105" cy="90" rx="76" ry="34" transform="rotate(-14 105 90)" fill="none" stroke="#22D3EE" strokeOpacity="0.35" strokeWidth="1.5" />
        <ellipse cx="105" cy="90" rx="58" ry="26" transform="rotate(18 105 90)" fill="none" stroke="#A78BFA" strokeOpacity="0.4" strokeWidth="1.5" strokeDasharray="4 4" />

        {/* Central Glowing Core Sphere */}
        <circle cx="105" cy="90" r="28" fill="url(#teach-core)" />
        <circle cx="96" cy="80" r="8" fill="#FFFFFF" fillOpacity="0.22" />
        <text x="105" y="95" textAnchor="middle" fill="#FFFFFF" className="font-mono text-sm font-bold">
          {memberCount}
        </text>

        {/* Orbiting Slide Cards */}
        <motion.g
          animate={prefersReducedMotion ? undefined : { y: [0, -5, 0] }}
          transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
        >
          <rect x="26" y="42" width="38" height="25" rx="6" fill="#111A30" stroke="#22D3EE" strokeOpacity="0.65" strokeWidth="1.4" />
          <line x1="33" y1="51" x2="52" y2="51" stroke="#22D3EE" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="33" y1="58" x2="57" y2="58" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
        </motion.g>

        <motion.g
          animate={prefersReducedMotion ? undefined : { y: [0, 5, 0] }}
          transition={{ duration: 3.8, delay: 0.4, repeat: Infinity, ease: 'easeInOut' }}
        >
          <rect x="148" y="106" width="38" height="25" rx="6" fill="#111A30" stroke="#FF6A2B" strokeOpacity="0.7" strokeWidth="1.4" />
          <line x1="155" y1="115" x2="174" y2="115" stroke="#FF6A2B" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="155" y1="122" x2="179" y2="122" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
        </motion.g>

        {/* One dot per enrolled member, colored by role */}
        {rolesList.map((r, idx) => {
          const angle = (idx / Math.max(1, rolesList.length)) * Math.PI * 2;
          const rx = idx % 2 === 0 ? 74 : 58;
          const ry = idx % 2 === 0 ? 44 : 36;
          const dotColor = r === 'teacher' ? '#A78BFA' : r === 'monitor' ? '#22D3EE' : '#34D399';
          return (
            <circle
              key={idx}
              cx={105 + Math.cos(angle) * rx}
              cy={90 + Math.sin(angle) * ry}
              r={r === 'teacher' ? 5 : 4}
              fill={dotColor}
            />
          );
        })}
      </svg>
    </div>
  );
}
