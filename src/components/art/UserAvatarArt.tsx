import React, { useMemo } from 'react';

export type AvatarRole = 'teacher' | 'monitor' | 'student';

const AVATAR_GRADIENTS: Array<[string, string]> = [
  ['#8B5CF6', '#22D3EE'],
  ['#FF6A2B', '#8B5CF6'],
  ['#10B981', '#22D3EE'],
  ['#6366F1', '#EC4899'],
  ['#0EA5E9', '#8B5CF6'],
  ['#F59E0B', '#EF4444'],
  ['#14B8A6', '#6366F1'],
];

const ROLE_DOT_STYLE: Record<AvatarRole, { color: string; label: string }> = {
  teacher: { color: '#A78BFA', label: 'Teacher' },
  monitor: { color: '#22D3EE', label: 'Class Representative' },
  student: { color: '#34D399', label: 'Student' },
};

function hashName(name: string): number {
  let hash = 5381;
  const clean = (name || 'User').trim().toLowerCase();
  for (let i = 0; i < clean.length; i++) {
    hash = (hash * 33) ^ clean.charCodeAt(i);
  }
  return Math.abs(hash);
}

function getInitials(name: string): string {
  const parts = (name || 'U').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export interface UserAvatarArtProps {
  name: string;
  role?: AvatarRole;
  /** Choose crisp initials monogram or playful geometric SVG face. Defaults to "initials". */
  variant?: 'initials' | 'face';
  size?: 'xs' | 'sm' | 'md' | 'lg';
  showRoleDot?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md' | 'lg', { box: string; dot: string }> = {
  xs: { box: 'h-7 w-7', dot: 'h-2.5 w-2.5 -bottom-0.5 -right-0.5' },
  sm: { box: 'h-9 w-9', dot: 'h-3 w-3 -bottom-0.5 -right-0.5' },
  md: { box: 'h-11 w-11', dot: 'h-3.5 w-3.5 -bottom-0.5 -right-0.5' },
  lg: { box: 'h-14 w-14', dot: 'h-4 w-4 bottom-0 right-0' },
};

/**
 * Deterministic colorful SVG avatar generated locally from a person's name,
 * paired with a role-colored indicator dot (violet Teacher, cyan CR, emerald Student).
 */
export function UserAvatarArt({
  name,
  role,
  variant = 'initials',
  size = 'sm',
  showRoleDot = true,
  className = '',
}: UserAvatarArtProps) {
  const { from, to, initials, seed } = useMemo(() => {
    const h = hashName(name);
    const [gFrom, gTo] = AVATAR_GRADIENTS[h % AVATAR_GRADIENTS.length];
    return { from: gFrom, to: gTo, initials: getInitials(name), seed: h };
  }, [name]);

  const dims = SIZE_CLASSES[size];
  const gradId = `ua-${seed % 99999}-${size}`;
  const roleMeta = role ? ROLE_DOT_STYLE[role] : null;

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center select-none ${dims.box} ${className}`}
      role="img"
      aria-label={roleMeta ? `${name} (${roleMeta.label})` : name}
    >
      <svg
        viewBox="0 0 64 64"
        className="h-full w-full overflow-hidden rounded-2xl shadow-sm ring-1 ring-white/20"
        fill="none"
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={from} />
            <stop offset="100%" stopColor={to} />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="16" fill={`url(#${gradId})`} />
        {/* Soft specular top-left highlight */}
        <ellipse cx="18" cy="14" rx="22" ry="12" fill="#FFFFFF" fillOpacity="0.18" />

        {variant === 'face' ? (
          <g>
            {/* Friendly geometric character face */}
            <circle cx="32" cy="30" r="13" fill="#FFF7ED" fillOpacity="0.92" />
            <circle cx="27" cy="29" r="2.2" fill="#0F172A" />
            <circle cx="37" cy="29" r="2.2" fill="#0F172A" />
            <path
              d="M27.5 34.5 Q32 38.5 36.5 34.5"
              stroke="#0F172A"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <path d="M16 58 C18 46, 46 46, 48 58" fill="#0F172A" fillOpacity="0.28" />
          </g>
        ) : (
          <text
            x="32"
            y="39"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="22"
            fontWeight="700"
            fontFamily="var(--font-display)"
            letterSpacing="-0.02em"
          >
            {initials}
          </text>
        )}
      </svg>

      {showRoleDot && roleMeta && (
        <span
          title={roleMeta.label}
          className={`absolute rounded-full ring-2 ring-[var(--bg-surface)] ${dims.dot}`}
          style={{
            backgroundColor: roleMeta.color,
            boxShadow: `0 0 10px ${roleMeta.color}`,
          }}
        />
      )}
    </div>
  );
}
