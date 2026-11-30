import React from 'react';

interface Props {
  theme: 'dark' | 'light';
}

export function LandingClassroom2DFallback({ theme }: Props) {
  const isDark = theme === 'dark';

  return (
    <div
      className="relative h-full w-full overflow-hidden"
      style={{
        background: isDark
          ? 'radial-gradient(circle at 25% 20%, rgba(99,102,241,0.22), transparent 55%), radial-gradient(circle at 80% 70%, rgba(34,211,238,0.16), transparent 50%), #070C18'
          : 'radial-gradient(circle at 25% 20%, rgba(99,102,241,0.14), transparent 55%), radial-gradient(circle at 80% 70%, rgba(34,211,238,0.12), transparent 50%), #EEF2F9',
      }}
    >
      <svg
        viewBox="0 0 1200 720"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-full w-full object-cover opacity-85"
        aria-hidden="true"
      >
        {/* Isometric classroom floor grid */}
        <g stroke={isDark ? 'rgba(148,163,184,0.14)' : 'rgba(15,23,42,0.1)'} strokeWidth="1">
          <path d="M180 510 L600 290 L1020 510 L600 710 Z" fill={isDark ? 'rgba(15,23,42,0.55)' : 'rgba(255,255,255,0.65)'} />
          <line x1="320" y1="436" x2="740" y2="636" />
          <line x1="460" y1="363" x2="880" y2="563" />
          <line x1="460" y1="636" x2="880" y2="436" />
          <line x1="320" y1="563" x2="740" y2="363" />
        </g>

        {/* Lecture board */}
        <g transform="translate(390, 120)">
          <rect
            width="420"
            height="170"
            rx="16"
            fill={isDark ? '#0F172A' : '#1E293B'}
            stroke="rgba(99,102,241,0.5)"
            strokeWidth="1.5"
          />
          <rect x="24" y="24" width="110" height="8" rx="4" fill="#6366F1" />
          <rect x="144" y="24" width="46" height="8" rx="4" fill="#22D3EE" />
          <path
            d="M28 128 C 90 120, 130 62, 195 82 C 250 100, 290 52, 386 64"
            stroke="#818CF8"
            strokeWidth="3"
            fill="none"
          />
          <rect x="260" y="102" width="16" height="40" rx="3" fill="#22C55E" />
          <rect x="284" y="88" width="16" height="54" rx="3" fill="#F59E0B" />
          <rect x="308" y="68" width="16" height="74" rx="3" fill="#EF4444" />
          <rect x="332" y="96" width="16" height="46" rx="3" fill="#22C55E" />
        </g>

        {/* Floating slide cards */}
        <g transform="translate(150, 220)">
          <rect
            width="175"
            height="110"
            rx="14"
            fill={isDark ? 'rgba(30,41,59,0.85)' : 'rgba(255,255,255,0.9)'}
            stroke="rgba(139,92,246,0.45)"
          />
          <rect x="18" y="20" width="64" height="6" rx="3" fill="#8B5CF6" />
          <rect x="18" y="38" width="132" height="5" rx="2.5" fill="rgba(148,163,184,0.5)" />
          <rect x="18" y="52" width="104" height="5" rx="2.5" fill="rgba(148,163,184,0.35)" />
          <rect x="18" y="72" width="138" height="22" rx="6" fill="rgba(139,92,246,0.18)" />
        </g>

        <g transform="translate(880, 235)">
          <rect
            width="175"
            height="110"
            rx="14"
            fill={isDark ? 'rgba(30,41,59,0.85)' : 'rgba(255,255,255,0.9)'}
            stroke="rgba(34,211,238,0.45)"
          />
          <rect x="18" y="20" width="58" height="6" rx="3" fill="#22D3EE" />
          <rect x="18" y="38" width="130" height="5" rx="2.5" fill="rgba(148,163,184,0.5)" />
          <rect x="18" y="52" width="96" height="5" rx="2.5" fill="rgba(148,163,184,0.35)" />
          <rect x="18" y="72" width="138" height="22" rx="6" fill="rgba(34,211,238,0.18)" />
        </g>

        {/* Classroom desk nodes */}
        {[
          { cx: 430, cy: 465, fill: '#8B5CF6' },
          { cx: 600, cy: 435, fill: '#22D3EE' },
          { cx: 770, cy: 465, fill: '#34D399' },
          { cx: 480, cy: 545, fill: '#34D399' },
          { cx: 600, cy: 525, fill: '#8B5CF6' },
          { cx: 720, cy: 545, fill: '#22D3EE' },
        ].map((node, i) => (
          <g key={i}>
            <ellipse cx={node.cx} cy={node.cy} rx="46" ry="22" fill={isDark ? '#1E293B' : '#CBD5E1'} />
            <circle cx={node.cx} cy={node.cy - 4} r="7" fill={node.fill} />
          </g>
        ))}
      </svg>
    </div>
  );
}
