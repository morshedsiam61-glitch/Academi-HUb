import React from 'react';

export type PageIllustrationKind =
  | 'live_class'
  | 'coursework'
  | 'notices'
  | 'files'
  | 'ai_tutor'
  | 'routine'
  | 'simulation_lab'
  | 'settings';

interface PageHeaderIllustrationProps {
  variant: PageIllustrationKind;
  reducedMotion?: boolean;
  className?: string;
}

/**
 * Soft-isometric inline SVG hero illustrations for all 8 workspace pages.
 * Zero external image dependencies, crisp gradients, lightweight (< 6 KB each).
 */
export function PageHeaderIllustration({
  variant,
  reducedMotion = false,
  className = 'h-32 w-44 sm:h-36 sm:w-48',
}: PageHeaderIllustrationProps) {
  switch (variant) {
    case 'live_class':
      return (
        <svg
          viewBox="0 0 220 160"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <defs>
            <linearGradient id="ph-live-body" x1="25" y1="30" x2="185" y2="135" gradientUnits="userSpaceOnUse">
              <stop stopColor="#1E293B" />
              <stop offset="1" stopColor="#0F172A" />
            </linearGradient>
            <linearGradient id="ph-live-screen" x1="42" y1="30" x2="178" y2="108" gradientUnits="userSpaceOnUse">
              <stop stopColor="#2B1422" />
              <stop offset="0.55" stopColor="#131D38" />
              <stop offset="1" stopColor="#0B1224" />
            </linearGradient>
            <linearGradient id="ph-live-accent" x1="0" y1="0" x2="1" y2="1">
              <stop stopColor="#FB7185" />
              <stop offset="1" stopColor="#FF6A2B" />
            </linearGradient>
          </defs>

          {/* Ambient glow base */}
          <ellipse cx="110" cy="136" rx="74" ry="14" fill="#FF6A2B" fillOpacity="0.18" />

          {/* Laptop base (isometric slab) */}
          <path d="M26 116 L54 102 L192 102 L166 124 Z" fill="#334155" />
          <path d="M26 116 L166 124 L166 130 L26 122 Z" fill="#1E293B" />
          <path d="M166 124 L192 102 L192 108 L166 130 Z" fill="#0F172A" />
          {/* Keyboard recess */}
          <path d="M56 107 L166 107 L154 118 L46 115 Z" fill="#0B1224" opacity="0.7" />

          {/* Laptop display lid */}
          <rect x="46" y="28" width="134" height="78" rx="10" fill="url(#ph-live-body)" stroke="#475569" strokeWidth="1.5" />
          <rect x="52" y="34" width="122" height="66" rx="6" fill="url(#ph-live-screen)" />

          {/* 4 Video tiles inside screen */}
          <rect x="58" y="42" width="52" height="26" rx="4" fill="#8B5CF6" fillOpacity="0.28" stroke="#A78BFA" strokeOpacity="0.5" />
          <circle cx="84" cy="52" r="5" fill="#C4B5FD" />
          <path d="M74 65 C76 59 92 59 94 65" fill="#A78BFA" opacity="0.85" />

          <rect x="114" y="42" width="54" height="26" rx="4" fill="#22D3EE" fillOpacity="0.22" stroke="#22D3EE" strokeOpacity="0.45" />
          <circle cx="141" cy="52" r="5" fill="#67E8F9" />
          <path d="M131 65 C133 59 149 59 151 65" fill="#22D3EE" opacity="0.85" />

          <rect x="58" y="72" width="52" height="22" rx="4" fill="#34D399" fillOpacity="0.2" stroke="#34D399" strokeOpacity="0.45" />
          <circle cx="84" cy="80" r="4" fill="#6EE7B7" />
          <path d="M76 91 C78 86 90 86 92 91" fill="#34D399" opacity="0.8" />

          <rect x="114" y="72" width="54" height="22" rx="4" fill="#FF6A2B" fillOpacity="0.22" stroke="#FB923C" strokeOpacity="0.45" />
          <circle cx="141" cy="80" r="4" fill="#FDBA74" />
          <path d="M133 91 C135 86 147 86 149 91" fill="#FB923C" opacity="0.8" />

          {/* Glowing LIVE pill badge */}
          <g className={reducedMotion ? '' : 'animate-pulse'}>
            <rect x="28" y="18" width="48" height="20" rx="10" fill="url(#ph-live-accent)" />
            <circle cx="40" cy="28" r="3" fill="#FFFFFF" />
            <text x="48" y="31.5" fill="#FFFFFF" fontSize="9" fontWeight="800" fontFamily="monospace">LIVE</text>
          </g>

          {/* Floating heart */}
          <g transform="translate(178 22)">
            <circle cx="14" cy="14" r="13" fill="#FB7185" fillOpacity="0.18" stroke="#FB7185" strokeOpacity="0.5" />
            <path
              d="M14 20.5 C14 20.5 7.5 16.2 7.5 11.8 C7.5 9.6 9.2 8 11.2 8 C12.5 8 13.5 8.7 14 9.6 C14.5 8.7 15.5 8 16.8 8 C18.8 8 20.5 9.6 20.5 11.8 C20.5 16.2 14 20.5 14 20.5 Z"
              fill="#FB7185"
            />
          </g>

          {/* Floating question mark bubble */}
          <g transform="translate(184 62)">
            <circle cx="12" cy="12" r="11" fill="#F59E0B" fillOpacity="0.2" stroke="#FBBF24" strokeOpacity="0.6" />
            <text x="12" y="16" textAnchor="middle" fill="#FDE68A" fontSize="13" fontWeight="800" fontFamily="monospace">?</text>
          </g>

          {/* Tiny floating sparkle dot */}
          <circle cx="34" cy="74" r="4" fill="#FB923C" opacity="0.85" />
          <circle cx="24" cy="54" r="2.5" fill="#FB7185" opacity="0.65" />
        </svg>
      );

    case 'coursework':
      return (
        <svg viewBox="0 0 220 160" fill="none" aria-hidden="true" className={className}>
          <defs>
            <linearGradient id="ph-cw-board" x1="50" y1="22" x2="150" y2="140" gradientUnits="userSpaceOnUse">
              <stop stopColor="#3B2A1A" />
              <stop offset="1" stopColor="#1E1B2E" />
            </linearGradient>
            <linearGradient id="ph-cw-gold" x1="0" y1="0" x2="1" y2="1">
              <stop stopColor="#FBBF24" />
              <stop offset="1" stopColor="#F59E0B" />
            </linearGradient>
          </defs>

          <ellipse cx="108" cy="142" rx="68" ry="12" fill="#F59E0B" fillOpacity="0.18" />

          {/* Clipboard base */}
          <rect x="52" y="24" width="96" height="114" rx="14" fill="url(#ph-cw-board)" stroke="#F59E0B" strokeOpacity="0.5" strokeWidth="1.5" />
          {/* Paper sheet */}
          <rect x="61" y="34" width="78" height="94" rx="8" fill="#0F172A" stroke="#334155" />
          {/* Clipboard metal clip */}
          <rect x="81" y="16" width="38" height="16" rx="6" fill="url(#ph-cw-gold)" />
          <circle cx="100" cy="24" r="3" fill="#0F172A" />

          {/* Checklist rows */}
          {[48, 70, 92, 112].map((y, idx) => (
            <g key={y}>
              <rect
                x="70"
                y={y}
                width="13"
                height="13"
                rx="3.5"
                fill={idx < 2 ? '#34D399' : idx === 2 ? '#F59E0B' : '#1E293B'}
                fillOpacity={idx < 3 ? 0.25 : 1}
                stroke={idx < 2 ? '#34D399' : idx === 2 ? '#F59E0B' : '#475569'}
              />
              {idx < 2 && (
                <path d={`M73 ${y + 6.5} L75.5 ${y + 9} L80 ${y + 4}`} stroke="#34D399" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              )}
              <rect x="90" y={y + 3} width={idx === 3 ? 28 : 40} height="4" rx="2" fill="#E2E8F0" opacity={idx < 2 ? 0.55 : 0.9} />
              <rect x="90" y={y + 9} width="22" height="2.5" rx="1.2" fill="#94A3B8" opacity="0.55" />
            </g>
          ))}

          {/* Angled pencil */}
          <g transform="translate(152 38) rotate(26)">
            <rect x="0" y="0" width="12" height="68" rx="3" fill="url(#ph-cw-gold)" />
            <rect x="0" y="0" width="12" height="11" rx="3" fill="#FB7185" />
            <rect x="0" y="11" width="12" height="4" fill="#CBD5E1" />
            <path d="M0 68 L6 80 L12 68 Z" fill="#FDE68A" />
            <path d="M4 76 L6 80 L8 76 Z" fill="#0F172A" />
          </g>

          {/* Deadline clock badge */}
          <g transform="translate(148 92)">
            <circle cx="24" cy="24" r="22" fill="#1E293B" stroke="#FBBF24" strokeWidth="2" />
            <circle cx="24" cy="24" r="17" fill="#0F172A" />
            {/* Urgency arc */}
            <path d="M24 9 A15 15 0 0 1 38 28" stroke="#FF6A2B" strokeWidth="3" strokeLinecap="round" />
            <path d="M24 24 L24 14" stroke="#FDE68A" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M24 24 L32 27" stroke="#FB923C" strokeWidth="2" strokeLinecap="round" />
            <circle cx="24" cy="24" r="2.2" fill="#FBBF24" />
          </g>
        </svg>
      );

    case 'notices':
      return (
        <svg viewBox="0 0 220 160" fill="none" aria-hidden="true" className={className}>
          <defs>
            <linearGradient id="ph-nt-cone" x1="36" y1="68" x2="128" y2="96" gradientUnits="userSpaceOnUse">
              <stop stopColor="#FF6A2B" />
              <stop offset="1" stopColor="#F59E0B" />
            </linearGradient>
            <linearGradient id="ph-nt-plane" x1="0" y1="0" x2="1" y2="1">
              <stop stopColor="#F8FAFC" />
              <stop offset="1" stopColor="#94A3B8" />
            </linearGradient>
          </defs>

          <ellipse cx="104" cy="136" rx="68" ry="12" fill="#FF6A2B" fillOpacity="0.18" />

          {/* Sound wave arcs */}
          <path d="M126 56 C138 66 138 88 126 98" stroke="#FB923C" strokeWidth="2.2" strokeLinecap="round" opacity="0.65" />
          <path d="M138 48 C154 64 154 92 138 106" stroke="#FBBF24" strokeWidth="1.8" strokeLinecap="round" opacity="0.4" />

          {/* Megaphone handle */}
          <path d="M56 96 L64 124 C65 128 73 128 74 122 L70 96 Z" fill="#334155" stroke="#64748B" />
          {/* Megaphone body */}
          <path d="M40 72 L114 44 L114 110 L40 90 Z" fill="url(#ph-nt-cone)" />
          <ellipse cx="114" cy="77" rx="10" ry="33" fill="#0F172A" stroke="#FDBA74" strokeWidth="2" />
          <rect x="28" y="70" width="16" height="22" rx="6" fill="#1E293B" stroke="#FB923C" />

          {/* Flying paper planes */}
          <g transform="translate(148 24) rotate(-14)">
            <path d="M0 14 L34 0 L18 22 L12 14 Z" fill="url(#ph-nt-plane)" />
            <path d="M12 14 L34 0 L16 17 Z" fill="#22D3EE" opacity="0.7" />
          </g>
          <g transform="translate(162 66) rotate(8) scale(0.82)">
            <path d="M0 14 L34 0 L18 22 L12 14 Z" fill="url(#ph-nt-plane)" />
            <path d="M12 14 L34 0 L16 17 Z" fill="#FF6A2B" opacity="0.7" />
          </g>

          {/* Small notification bell */}
          <g transform="translate(144 102)">
            <circle cx="18" cy="18" r="17" fill="#1E293B" stroke="#FB923C" strokeOpacity="0.55" />
            <path
              d="M18 9 C14 9 11.5 12 11.5 16 V21 L9.5 23 H26.5 L24.5 21 V16 C24.5 12 22 9 18 9 Z"
              fill="#FBBF24"
            />
            <circle cx="18" cy="25.5" r="2.2" fill="#F59E0B" />
            <circle cx="27" cy="9" r="4" fill="#EF4444" />
          </g>
        </svg>
      );

    case 'files':
      return (
        <svg viewBox="0 0 220 160" fill="none" aria-hidden="true" className={className}>
          <defs>
            <linearGradient id="ph-fl-card" x1="0" y1="0" x2="1" y2="1">
              <stop stopColor="#1E293B" />
              <stop offset="1" stopColor="#0F172A" />
            </linearGradient>
            <linearGradient id="ph-fl-heat" x1="48" y1="128" x2="174" y2="128" gradientUnits="userSpaceOnUse">
              <stop stopColor="#10B981" />
              <stop offset="0.55" stopColor="#F59E0B" />
              <stop offset="1" stopColor="#EF4444" />
            </linearGradient>
          </defs>

          <ellipse cx="110" cy="142" rx="74" ry="12" fill="#22D3EE" fillOpacity="0.18" />

          {/* Back slide card */}
          <rect x="34" y="22" width="112" height="74" rx="10" transform="rotate(-6 34 22)" fill="#16233C" stroke="#22D3EE" strokeOpacity="0.3" />
          {/* Middle slide card */}
          <rect x="46" y="32" width="112" height="74" rx="10" transform="rotate(2 46 32)" fill="#1A2942" stroke="#38BDF8" strokeOpacity="0.45" />
          {/* Front slide card */}
          <rect x="52" y="40" width="112" height="74" rx="10" fill="url(#ph-fl-card)" stroke="#22D3EE" strokeOpacity="0.7" strokeWidth="1.5" />
          {/* Slide mini header & bullets */}
          <rect x="64" y="52" width="52" height="6" rx="3" fill="#22D3EE" />
          <rect x="64" y="64" width="84" height="4" rx="2" fill="#CBD5E1" opacity="0.7" />
          <rect x="64" y="73" width="66" height="4" rx="2" fill="#94A3B8" opacity="0.55" />
          {/* Mini bar chart inside slide */}
          <rect x="64" y="92" width="10" height="12" rx="2" fill="#10B981" />
          <rect x="78" y="86" width="10" height="18" rx="2" fill="#F59E0B" />
          <rect x="92" y="80" width="10" height="24" rx="2" fill="#EF4444" />
          <rect x="106" y="88" width="10" height="16" rx="2" fill="#22D3EE" />

          {/* Magnifier glass overlapping right */}
          <g transform="translate(132 48)">
            <line x1="36" y1="36" x2="54" y2="54" stroke="#67E8F9" strokeWidth="6" strokeLinecap="round" />
            <circle cx="22" cy="22" r="20" fill="#22D3EE" fillOpacity="0.16" stroke="#22D3EE" strokeWidth="3.2" />
            <path d="M13 15 C15 11 21 9 26 11" stroke="#FFFFFF" strokeOpacity="0.65" strokeWidth="2.2" strokeLinecap="round" />
          </g>

          {/* Heat gradient strip */}
          <rect x="48" y="125" width="126" height="8" rx="4" fill="url(#ph-fl-heat)" />
          <circle cx="144" cy="129" r="5" fill="#FFFFFF" stroke="#EF4444" strokeWidth="2" />
        </svg>
      );

    case 'ai_tutor':
      return (
        <svg viewBox="0 0 220 160" fill="none" aria-hidden="true" className={className}>
          <defs>
            <radialGradient id="ph-ai-orb" cx="0.38" cy="0.32" r="0.68">
              <stop stopColor="#DDD6FE" />
              <stop offset="0.45" stopColor="#8B5CF6" />
              <stop offset="1" stopColor="#312E81" />
            </radialGradient>
            <linearGradient id="ph-ai-ring" x1="30" y1="40" x2="180" y2="120" gradientUnits="userSpaceOnUse">
              <stop stopColor="#C4B5FD" />
              <stop offset="1" stopColor="#22D3EE" />
            </linearGradient>
          </defs>

          <ellipse cx="110" cy="138" rx="64" ry="12" fill="#8B5CF6" fillOpacity="0.22" />

          {/* Orbiting ring */}
          <ellipse cx="106" cy="84" rx="64" ry="22" transform="rotate(-14 106 84)" stroke="url(#ph-ai-ring)" strokeWidth="2" strokeDasharray="6 4" opacity="0.7" />

          {/* Glowing owl-orb body */}
          <circle cx="106" cy="82" r="36" fill="url(#ph-ai-orb)" />
          {/* Cute geometric owl ear tufts */}
          <path d="M78 58 L84 40 L97 52 Z" fill="#A78BFA" />
          <path d="M134 58 L128 40 L115 52 Z" fill="#A78BFA" />
          {/* Glowing owl eyes */}
          <circle cx="94" cy="79" r="9" fill="#0F172A" stroke="#DDD6FE" strokeWidth="1.5" />
          <circle cx="118" cy="79" r="9" fill="#0F172A" stroke="#DDD6FE" strokeWidth="1.5" />
          <circle cx="95" cy="78" r="4" fill="#22D3EE" />
          <circle cx="119" cy="78" r="4" fill="#22D3EE" />
          <circle cx="96.5" cy="76.5" r="1.4" fill="#FFFFFF" />
          <circle cx="120.5" cy="76.5" r="1.4" fill="#FFFFFF" />
          {/* Tiny beak */}
          <path d="M102 88 L110 88 L106 94 Z" fill="#FBBF24" />

          {/* Chat bubble top-right */}
          <g transform="translate(148 22)">
            <rect x="0" y="0" width="54" height="30" rx="10" fill="#1E293B" stroke="#A78BFA" strokeOpacity="0.65" />
            <path d="M8 30 L4 38 L16 30 Z" fill="#1E293B" />
            <rect x="10" y="9" width="34" height="4" rx="2" fill="#C4B5FD" />
            <rect x="10" y="17" width="22" height="4" rx="2" fill="#67E8F9" />
          </g>

          {/* Chat bubble bottom-left */}
          <g transform="translate(18 96)">
            <rect x="0" y="0" width="46" height="24" rx="8" fill="#1E293B" stroke="#22D3EE" strokeOpacity="0.55" />
            <rect x="9" y="10" width="28" height="4" rx="2" fill="#E2E8F0" opacity="0.8" />
          </g>

          {/* Four-point sparkles */}
          <path d="M44 38 L47 45 L54 48 L47 51 L44 58 L41 51 L34 48 L41 45 Z" fill="#FDE68A" />
          <path d="M174 88 L176 93 L181 95 L176 97 L174 102 L172 97 L167 95 L172 93 Z" fill="#22D3EE" />
        </svg>
      );

    case 'routine':
      return (
        <svg viewBox="0 0 220 160" fill="none" aria-hidden="true" className={className}>
          <defs>
            <linearGradient id="ph-rt-top" x1="34" y1="26" x2="162" y2="54" gradientUnits="userSpaceOnUse">
              <stop stopColor="#10B981" />
              <stop offset="1" stopColor="#22D3EE" />
            </linearGradient>
          </defs>

          <ellipse cx="110" cy="142" rx="74" ry="12" fill="#34D399" fillOpacity="0.18" />

          {/* Calendar body */}
          <rect x="34" y="30" width="128" height="102" rx="14" fill="#0F172A" stroke="#34D399" strokeOpacity="0.5" strokeWidth="1.5" />
          {/* Calendar header */}
          <path d="M34 44 C34 36.2 40.2 30 48 30 H148 C155.8 30 162 36.2 162 44 V54 H34 V44 Z" fill="url(#ph-rt-top)" />
          {/* Spiral rings */}
          {[56, 84, 112, 140].map((x) => (
            <rect key={x} x={x - 3} y="20" width="6" height="18" rx="3" fill="#E2E8F0" />
          ))}

          {/* Colored time blocks inside calendar */}
          <rect x="46" y="64" width="30" height="18" rx="5" fill="#34D399" fillOpacity="0.3" stroke="#34D399" />
          <rect x="83" y="64" width="30" height="18" rx="5" fill="#22D3EE" fillOpacity="0.26" stroke="#22D3EE" />
          <rect x="120" y="64" width="30" height="18" rx="5" fill="#1E293B" stroke="#334155" />

          <rect x="46" y="90" width="30" height="18" rx="5" fill="#1E293B" stroke="#334155" />
          <rect x="83" y="90" width="30" height="18" rx="5" fill="#8B5CF6" fillOpacity="0.32" stroke="#A78BFA" />
          <rect x="120" y="90" width="30" height="18" rx="5" fill="#F59E0B" fillOpacity="0.3" stroke="#FBBF24" />

          {/* Horizontal "now" pulse bar */}
          <line x1="42" y1="118" x2="154" y2="118" stroke="#34D399" strokeWidth="2" strokeDasharray="4 3" />
          <circle cx="46" cy="118" r="3.5" fill="#34D399" />

          {/* Floating isometric clock */}
          <g transform="translate(142 82)">
            <circle cx="28" cy="28" r="25" fill="#1E293B" stroke="#34D399" strokeWidth="2.2" />
            <circle cx="28" cy="28" r="19" fill="#0B1224" />
            <path d="M28 28 L28 15" stroke="#6EE7B7" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M28 28 L38 32" stroke="#22D3EE" strokeWidth="2.2" strokeLinecap="round" />
            <circle cx="28" cy="28" r="2.5" fill="#FFFFFF" />
          </g>
        </svg>
      );

    case 'simulation_lab':
      return (
        <svg viewBox="0 0 220 160" fill="none" aria-hidden="true" className={className}>
          <defs>
            <linearGradient id="ph-sim-floor" x1="30" y1="74" x2="190" y2="132" gradientUnits="userSpaceOnUse">
              <stop stopColor="#1E1B4B" />
              <stop offset="1" stopColor="#0F172A" />
            </linearGradient>
            <linearGradient id="ph-sim-play" x1="0" y1="0" x2="1" y2="1">
              <stop stopColor="#22D3EE" />
              <stop offset="1" stopColor="#8B5CF6" />
            </linearGradient>
          </defs>

          {/* Isometric classroom floor tile */}
          <path d="M110 42 L194 86 L110 134 L26 86 Z" fill="url(#ph-sim-floor)" stroke="#8B5CF6" strokeOpacity="0.55" strokeWidth="1.5" />
          <path d="M26 86 L110 134 L110 144 L26 96 Z" fill="#1E293B" />
          <path d="M194 86 L110 134 L110 144 L194 96 Z" fill="#0F172A" />

          {/* Floor grid lines */}
          <path d="M68 64 L152 110 M152 64 L68 110" stroke="#22D3EE" strokeOpacity="0.22" strokeWidth="1" />

          {/* 3 mini isometric desks with tiny robot bots */}
          {[
            { x: 78, y: 78, c: '#22D3EE' },
            { x: 112, y: 96, c: '#A78BFA' },
            { x: 142, y: 78, c: '#34D399' },
          ].map((b, idx) => (
            <g key={idx} transform={`translate(${b.x}, ${b.y})`}>
              {/* Desk */}
              <path d="M-14 6 L0 -2 L14 6 L0 14 Z" fill="#334155" stroke="#64748B" strokeWidth="0.8" />
              {/* Robot torso */}
              <rect x="-5" y="-12" width="10" height="11" rx="3" fill={b.c} />
              {/* Robot head */}
              <rect x="-6" y="-22" width="12" height="9" rx="3" fill="#E2E8F0" />
              <circle cx="-2.2" cy="-17.5" r="1.3" fill="#0F172A" />
              <circle cx="2.2" cy="-17.5" r="1.3" fill="#0F172A" />
              {/* Antenna */}
              <line x1="0" y1="-22" x2="0" y2="-26" stroke={b.c} strokeWidth="1.4" />
              <circle cx="0" cy="-27" r="2" fill={b.c} />
            </g>
          ))}

          {/* Floating Play button badge */}
          <g transform="translate(86 14)">
            <circle cx="24" cy="24" r="21" fill="url(#ph-sim-play)" fillOpacity="0.92" />
            <circle cx="24" cy="24" r="24" stroke="#22D3EE" strokeOpacity="0.35" strokeDasharray="4 4" />
            <path d="M19 15 L34 24 L19 33 Z" fill="#FFFFFF" />
          </g>
        </svg>
      );

    case 'settings':
    default:
      return (
        <svg viewBox="0 0 220 160" fill="none" aria-hidden="true" className={className}>
          <defs>
            <linearGradient id="ph-st-shield" x1="120" y1="32" x2="180" y2="112" gradientUnits="userSpaceOnUse">
              <stop stopColor="#94A3B8" />
              <stop offset="1" stopColor="#475569" />
            </linearGradient>
          </defs>

          <ellipse cx="110" cy="142" rx="70" ry="12" fill="#94A3B8" fillOpacity="0.16" />

          {/* Main gear */}
          <g transform="translate(68 78)">
            <circle cx="0" cy="0" r="28" fill="#1E293B" stroke="#94A3B8" strokeWidth="6" strokeDasharray="8 6" />
            <circle cx="0" cy="0" r="16" fill="#0F172A" stroke="#CBD5E1" strokeWidth="2" />
            <circle cx="0" cy="0" r="6" fill="#22D3EE" />
          </g>

          {/* Secondary small gear */}
          <g transform="translate(106 42)">
            <circle cx="0" cy="0" r="14" fill="#1E293B" stroke="#A78BFA" strokeWidth="4" strokeDasharray="5 4" />
            <circle cx="0" cy="0" r="6" fill="#0F172A" />
          </g>

          {/* Sleek sliders card */}
          <rect x="44" y="102" width="92" height="32" rx="10" fill="#0F172A" stroke="#475569" strokeWidth="1.4" />
          <line x1="56" y1="113" x2="124" y2="113" stroke="#334155" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="56" y1="113" x2="96" y2="113" stroke="#8B5CF6" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="96" cy="113" r="4.5" fill="#FFFFFF" />

          <line x1="56" y1="124" x2="124" y2="124" stroke="#334155" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="56" y1="124" x2="80" y2="124" stroke="#22D3EE" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="80" cy="124" r="4.5" fill="#FFFFFF" />

          {/* Security Shield */}
          <g transform="translate(132 38)">
            <path
              d="M28 4 L52 14 V36 C52 54 41 68 28 76 C15 68 4 54 4 36 V14 L28 4 Z"
              fill="#0F172A"
              stroke="url(#ph-st-shield)"
              strokeWidth="2.5"
            />
            <path d="M18 39 L25 46 L39 30" stroke="#34D399" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        </svg>
      );
  }
}
