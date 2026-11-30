import React from 'react';
import { ArtPackAsset } from './ArtPackAsset';

export type HeroArtKey =
  | 'dashboard'
  | 'live_class'
  | 'files'
  | 'ai_tutor'
  | 'routine'
  | 'notices'
  | 'simulation_lab'
  | 'settings';

const HERO_ART_META: Record<HeroArtKey, { artKey: string; alt: string }> = {
  dashboard: {
    artKey: 'hero-dashboard',
    alt: 'Isometric digital classroom platform with floating glass slide cards and luminous lectern',
  },
  live_class: {
    artKey: 'hero-live-class',
    alt: 'Isometric glowing laptop surrounded by floating live video tiles and broadcast waves',
  },
  files: {
    artKey: 'hero-files',
    alt: 'Isometric stack of floating lecture PDFs with glowing magnifying glass and indexing sparks',
  },
  ai_tutor: {
    artKey: 'hero-ai-tutor',
    alt: 'Glowing crystalline AI owl orb surrounded by floating glass answer bubbles',
  },
  routine: {
    artKey: 'hero-routine',
    alt: 'Isometric weekly schedule board with orbital clock and highlight markers',
  },
  notices: {
    artKey: 'hero-notices',
    alt: 'Isometric announcement megaphone launching paper planes and luminous read-receipt sparks',
  },
  simulation_lab: {
    artKey: 'hero-simulation',
    alt: 'Mini isometric 3D classroom with autonomous student bots and telemetry rings',
  },
  settings: {
    artKey: 'hero-settings',
    alt: 'Isometric floating gears, glowing control sliders, and workspace prism shield',
  },
};

function HeroSvgArt({ scene }: { scene: HeroArtKey }) {
  return (
    <svg viewBox="0 0 360 220" fill="none" className="h-full w-full">
      <defs>
        <radialGradient id={`ha-bg-${scene}`} cx="50%" cy="52%" r="54%">
          <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.34" />
          <stop offset="58%" stopColor="#22D3EE" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#070B14" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`ha-v-${scene}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#A78BFA" />
          <stop offset="100%" stopColor="#6D28D9" />
        </linearGradient>
        <linearGradient id={`ha-c-${scene}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#67E8F9" />
          <stop offset="100%" stopColor="#0891B2" />
        </linearGradient>
        <linearGradient id={`ha-o-${scene}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FF925E" />
          <stop offset="100%" stopColor="#FF6A2B" />
        </linearGradient>
        <linearGradient id={`ha-e-${scene}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#6EE7B7" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
      </defs>

      {/* Soft backdrop glow & isometric floor stage */}
      <ellipse cx="180" cy="130" rx="146" ry="72" fill={`url(#ha-bg-${scene})`} />
      <path
        d="M180 104 L296 152 L180 200 L64 152 Z"
        fill="#111A30"
        fillOpacity="0.88"
        stroke="#8B5CF6"
        strokeOpacity="0.34"
        strokeWidth="1.4"
      />
      <path d="M64 152 L180 200 V209 L64 161 Z" fill="#1E1B4B" />
      <path d="M296 152 L180 200 V209 L296 161 Z" fill="#090F1E" />

      {/* Floating ambient particles */}
      <circle cx="72" cy="52" r="4" fill="#22D3EE" fillOpacity="0.85" />
      <circle cx="294" cy="46" r="4.5" fill="#FF6A2B" fillOpacity="0.9" />
      <circle cx="276" cy="96" r="3" fill="#34D399" fillOpacity="0.85" />
      <circle cx="96" cy="102" r="2.8" fill="#A78BFA" fillOpacity="0.85" />

      {scene === 'dashboard' && (
        <g>
          {/* Floating smart board */}
          <rect x="116" y="34" width="128" height="74" rx="14" fill="#0F172A" stroke="#22D3EE" strokeOpacity="0.65" strokeWidth="2" />
          <rect x="130" y="48" width="54" height="8" rx="4" fill={`url(#ha-v-${scene})`} />
          <rect x="130" y="64" width="96" height="6" rx="3" fill="#CBD5E1" fillOpacity="0.4" />
          <rect x="130" y="76" width="76" height="6" rx="3" fill="#22D3EE" fillOpacity="0.45" />
          {/* Three isometric desks */}
          <path d="M126 134 L154 146 L126 158 L98 146 Z" fill={`url(#ha-v-${scene})`} />
          <path d="M180 144 L208 156 L180 168 L152 156 Z" fill={`url(#ha-c-${scene})`} />
          <path d="M234 134 L262 146 L234 158 L206 146 Z" fill={`url(#ha-e-${scene})`} />
          {/* Orbiting glass slide cards */}
          <rect x="52" y="68" width="48" height="34" rx="8" fill="#1E293B" fillOpacity="0.85" stroke="#FF6A2B" strokeOpacity="0.7" />
          <rect x="60" y="78" width="24" height="5" rx="2.5" fill="#FF6A2B" />
          <rect x="260" y="64" width="48" height="34" rx="8" fill="#1E293B" fillOpacity="0.85" stroke="#34D399" strokeOpacity="0.7" />
          <rect x="268" y="74" width="28" height="5" rx="2.5" fill="#34D399" />
        </g>
      )}

      {scene === 'live_class' && (
        <g>
          {/* Isometric laptop base & screen */}
          <path d="M112 132 L180 162 L252 132 L184 104 Z" fill="#1E293B" stroke="#8B5CF6" strokeOpacity="0.5" />
          <rect x="116" y="42" width="128" height="84" rx="12" fill="#0F172A" stroke="#22D3EE" strokeWidth="2" />
          {/* Video tiles inside screen */}
          <rect x="126" y="52" width="52" height="34" rx="6" fill={`url(#ha-v-${scene})`} fillOpacity="0.85" />
          <rect x="184" y="52" width="50" height="34" rx="6" fill={`url(#ha-c-${scene})`} fillOpacity="0.82" />
          <rect x="126" y="92" width="52" height="24" rx="6" fill={`url(#ha-e-${scene})`} fillOpacity="0.78" />
          <rect x="184" y="92" width="50" height="24" rx="6" fill={`url(#ha-o-${scene})`} fillOpacity="0.82" />
          {/* Floating live signal rings */}
          <circle cx="268" cy="64" r="18" fill="#FF6A2B" fillOpacity="0.2" stroke="#FF6A2B" strokeWidth="2" />
          <circle cx="268" cy="64" r="7" fill="#FF6A2B" />
        </g>
      )}

      {scene === 'files' && (
        <g>
          {/* Floating isometric document stack */}
          <path d="M108 124 L180 94 L252 124 L180 154 Z" fill="#1E293B" stroke="#8B5CF6" strokeOpacity="0.5" />
          <path d="M108 100 L180 70 L252 100 L180 130 Z" fill={`url(#ha-v-${scene})`} fillOpacity="0.82" />
          <path d="M108 76 L180 46 L252 76 L180 106 Z" fill="#F4F7FC" fillOpacity="0.95" />
          <path d="M150 74 L198 54" stroke="#8B5CF6" strokeWidth="4.5" strokeLinecap="round" />
          <path d="M162 86 L216 64" stroke="#22D3EE" strokeWidth="3.5" strokeLinecap="round" />
          {/* Luminous magnifying glass */}
          <circle cx="246" cy="116" r="24" fill="#22D3EE" fillOpacity="0.22" stroke="#22D3EE" strokeWidth="4" />
          <path d="M264 134 L288 156" stroke="#FF6A2B" strokeWidth="7" strokeLinecap="round" />
        </g>
      )}

      {scene === 'ai_tutor' && (
        <g>
          {/* Glowing crystalline AI owl/orb */}
          <circle cx="180" cy="100" r="44" fill={`url(#ha-v-${scene})`} fillOpacity="0.24" />
          <circle cx="180" cy="100" r="32" fill={`url(#ha-v-${scene})`} />
          {/* Stylized owl eyes */}
          <circle cx="168" cy="96" r="8" fill="#070B14" />
          <circle cx="192" cy="96" r="8" fill="#070B14" />
          <circle cx="168" cy="95" r="3.5" fill="#22D3EE" />
          <circle cx="192" cy="95" r="3.5" fill="#22D3EE" />
          <path d="M176 105 L180 111 L184 105 Z" fill="#FF6A2B" />
          {/* Floating chat bubbles */}
          <rect x="64" y="54" width="66" height="36" rx="12" fill="#172554" stroke="#22D3EE" strokeWidth="1.6" />
          <rect x="76" y="68" width="42" height="6" rx="3" fill="#22D3EE" />
          <rect x="234" y="64" width="68" height="38" rx="12" fill="#172554" stroke="#FF6A2B" strokeWidth="1.6" />
          <rect x="246" y="78" width="44" height="6" rx="3" fill="#FF6A2B" />
        </g>
      )}

      {scene === 'routine' && (
        <g>
          <rect x="106" y="42" width="122" height="104" rx="16" fill="#172554" stroke="#8B5CF6" strokeWidth="2" />
          <path d="M106 58 C106 49 113 42 122 42 H212 C221 42 228 49 228 58 V66 H106 V58 Z" fill={`url(#ha-v-${scene})`} />
          <rect x="130" y="30" width="12" height="22" rx="6" fill="#22D3EE" />
          <rect x="192" y="30" width="12" height="22" rx="6" fill="#22D3EE" />
          <rect x="122" y="80" width="40" height="18" rx="5" fill="#22D3EE" fillOpacity="0.45" />
          <rect x="170" y="80" width="42" height="18" rx="5" fill="#FF6A2B" fillOpacity="0.78" />
          <rect x="122" y="106" width="90" height="18" rx="5" fill="#34D399" fillOpacity="0.42" />
          {/* Floating orbital clock */}
          <circle cx="248" cy="116" r="30" fill="#0C1324" stroke="#22D3EE" strokeWidth="3.5" />
          <path d="M248 98 V116 L261 122" stroke="#FF6A2B" strokeWidth="4" strokeLinecap="round" />
        </g>
      )}

      {scene === 'notices' && (
        <g>
          {/* Isometric megaphone */}
          <path d="M110 92 L192 54 V134 L110 116 Z" fill={`url(#ha-v-${scene})`} />
          <ellipse cx="192" cy="94" rx="13" ry="40" fill={`url(#ha-c-${scene})`} />
          <rect x="94" y="88" width="22" height="30" rx="8" fill={`url(#ha-o-${scene})`} />
          <path d="M108 118 L119 148 L134 143 L123 116 Z" fill="#CBD5E1" />
          {/* Paper planes */}
          <path d="M294 42 L226 62 L248 73 L294 42Z" fill="#F4F7FC" />
          <path d="M294 42 L248 73 L254 90 L294 42Z" fill="#22D3EE" />
          <path d="M286 116 L236 124 L252 132 L286 116Z" fill="#FF6A2B" />
        </g>
      )}

      {scene === 'simulation_lab' && (
        <g>
          {/* Telemetry orbit ring */}
          <ellipse cx="180" cy="140" rx="92" ry="38" stroke="#22D3EE" strokeOpacity="0.55" strokeWidth="2" strokeDasharray="6 6" />
          {/* Mini bot avatars */}
          {[
            { x: 126, y: 112, c: '#8B5CF6' },
            { x: 180, y: 92, c: '#22D3EE' },
            { x: 234, y: 112, c: '#34D399' },
            { x: 156, y: 138, c: '#FF6A2B' },
            { x: 208, y: 138, c: '#A78BFA' },
          ].map((b, i) => (
            <g key={i}>
              <rect x={b.x - 10} y={b.y} width="20" height="22" rx="7" fill={b.c} />
              <circle cx={b.x} cy={b.y - 10} r="10" fill="#F4F7FC" />
              <circle cx={b.x - 3.5} cy={b.y - 10} r="2" fill="#070B14" />
              <circle cx={b.x + 3.5} cy={b.y - 10} r="2" fill="#070B14" />
            </g>
          ))}
        </g>
      )}

      {scene === 'settings' && (
        <g>
          {/* Floating gear rings */}
          <circle cx="144" cy="96" r="34" fill="#172554" stroke={`url(#ha-v-${scene})`} strokeWidth="10" strokeDasharray="12 8" />
          <circle cx="144" cy="96" r="14" fill="#22D3EE" />
          <circle cx="218" cy="120" r="24" fill="#172554" stroke={`url(#ha-o-${scene})`} strokeWidth="8" strokeDasharray="9 7" />
          <circle cx="218" cy="120" r="9" fill="#FF6A2B" />
          {/* Luminous toggle sliders */}
          <rect x="196" y="54" width="76" height="22" rx="11" fill="#0F172A" stroke="#34D399" strokeWidth="2" />
          <circle cx="258" cy="65" r="8" fill="#34D399" />
        </g>
      )}
    </svg>
  );
}

/**
 * Cohesive isometric hero banner artwork for each workspace page.
 * Renders inline SVG immediately and automatically picks up `/public/art/hero-{page}.webp` if provided.
 */
export function HeroBannerArt({
  scene,
  className = 'w-full max-w-[320px]',
}: {
  scene: HeroArtKey;
  className?: string;
}) {
  const meta = HERO_ART_META[scene];
  return (
    <ArtPackAsset
      artKey={meta.artKey}
      alt={meta.alt}
      aspectRatio="18 / 11"
      className={className}
      fallbackSvg={<HeroSvgArt scene={scene} />}
    />
  );
}
