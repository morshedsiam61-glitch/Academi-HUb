import React from 'react';
import { motion } from 'motion/react';

export type BandiPose =
  | 'idle'
  | 'wave'
  | 'jump'
  | 'thinking'
  | 'sleepy'
  | 'pointing'
  | 'dance';

export interface BandiRigProps {
  pose: BandiPose;
  reducedMotion?: boolean;
  className?: string;
}

/**
 * Original friendly cartoon Bandicoot mascot ("Bandi") — layered 2.5D chibi SVG rig.
 * Proportions: ~56% oversized cute rounded head, big glossy expressive eyes,
 * soft rounded ears, gentle tapered snout, smaller plump body, tiny violet backpack,
 * tilted graduation cap with warm orange tassel, and smooth multi-stop studio shading.
 */
export default function BandiRig({
  pose,
  reducedMotion = false,
  className = 'h-32 w-32',
}: BandiRigProps) {
  const uid = `bandi-${pose}`;
  const anim = !reducedMotion;

  const isHappyClosedEyes = pose === 'jump' || pose === 'dance';
  const isSleepy = pose === 'sleepy';
  const isThinking = pose === 'thinking';
  const isPointing = pose === 'pointing';
  const isWaving = pose === 'wave';
  const isJumping = pose === 'jump';
  const isDancing = pose === 'dance';

  // Root floating / jumping / dancing motion
  const bodyMotion = !anim
    ? undefined
    : isJumping
      ? {
          y: [0, -18, 2, -10, 0],
          scaleY: [1, 1.05, 0.94, 1.03, 1],
          scaleX: [1, 0.96, 1.05, 0.98, 1],
          transition: { duration: 1.15, repeat: Infinity, ease: 'easeInOut' as const },
        }
      : isDancing
        ? {
            y: [0, -7, 0, -7, 0],
            rotate: [-5, 5, -5, 5, -5],
            transition: { duration: 1.2, repeat: Infinity, ease: 'easeInOut' as const },
          }
        : isSleepy
          ? {
              y: [0, 2.5, 0],
              transition: { duration: 3.6, repeat: Infinity, ease: 'easeInOut' as const },
            }
          : {
              y: [0, -6.5, 0],
              transition: { duration: 2.9, repeat: Infinity, ease: 'easeInOut' as const },
            };

  const shadowMotion = !anim
    ? undefined
    : isJumping
      ? {
          scaleX: [1, 0.68, 1.08, 0.78, 1],
          opacity: [0.36, 0.16, 0.42, 0.22, 0.36],
          transition: { duration: 1.15, repeat: Infinity, ease: 'easeInOut' as const },
        }
      : {
          scaleX: [1, 0.88, 1],
          opacity: [0.34, 0.24, 0.34],
          transition: { duration: 2.9, repeat: Infinity, ease: 'easeInOut' as const },
        };

  return (
    <svg
      viewBox="0 0 220 220"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`overflow-visible select-none ${className}`}
    >
      <defs>
        {/* Ambient aura behind Bandi */}
        <radialGradient id={`${uid}-aura`} cx="50%" cy="48%" r="48%">
          <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.28" />
          <stop offset="55%" stopColor="#22D3EE" stopOpacity="0.10" />
          <stop offset="100%" stopColor="#070B14" stopOpacity="0" />
        </radialGradient>

        {/* Warm terracotta-peach plush fur gradient */}
        <radialGradient id={`${uid}-fur-head`} cx="38%" cy="30%" r="68%">
          <stop offset="0%" stopColor="#FFC08A" />
          <stop offset="48%" stopColor="#F88852" />
          <stop offset="86%" stopColor="#D6582D" />
          <stop offset="100%" stopColor="#B5411D" />
        </radialGradient>

        <radialGradient id={`${uid}-fur-body`} cx="42%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#FFB478" />
          <stop offset="56%" stopColor="#EA723E" />
          <stop offset="100%" stopColor="#BA441F" />
        </radialGradient>

        {/* Creamy soft peach snout & belly */}
        <radialGradient id={`${uid}-cream`} cx="45%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#FFF8F0" />
          <stop offset="68%" stopColor="#FDE4CC" />
          <stop offset="100%" stopColor="#F4C5A1" />
        </radialGradient>

        {/* Soft rosy inner ear */}
        <linearGradient id={`${uid}-ear-inner`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFC6C0" />
          <stop offset="100%" stopColor="#F08A8E" />
        </linearGradient>

        {/* Glossy deep eye gradient */}
        <radialGradient id={`${uid}-eye`} cx="38%" cy="32%" r="68%">
          <stop offset="0%" stopColor="#2A2652" />
          <stop offset="62%" stopColor="#12142B" />
          <stop offset="100%" stopColor="#080A18" />
        </radialGradient>

        {/* Violet scholar backpack & grad cap */}
        <linearGradient id={`${uid}-violet`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#A78BFA" />
          <stop offset="55%" stopColor="#7C3AED" />
          <stop offset="100%" stopColor="#4C1D95" />
        </linearGradient>

        <linearGradient id={`${uid}-cap-top`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#6366F1" />
          <stop offset="52%" stopColor="#4F46E5" />
          <stop offset="100%" stopColor="#312E81" />
        </linearGradient>

        <linearGradient id={`${uid}-cyan-rim`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#67E8F9" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0.2" />
        </linearGradient>

        {/* Soft plush shadow filter */}
        <filter id={`${uid}-soft-shadow`} x="-15%" y="-15%" width="130%" height="130%">
          <feDropShadow dx="0" dy="6" stdDeviation="6" floodColor="#070B14" floodOpacity="0.28" />
        </filter>
      </defs>

      {/* Subtle studio glow */}
      <circle cx="110" cy="112" r="94" fill={`url(#${uid}-aura)`} />

      {/* Ground contact shadow */}
      <motion.ellipse
        cx="110"
        cy="202"
        rx="44"
        ry="9"
        fill="#050811"
        opacity="0.32"
        animate={shadowMotion}
        style={{ transformOrigin: '110px 202px' }}
      />

      {/* Main animated character rig */}
      <motion.g
        animate={bodyMotion}
        filter={`url(#${uid}-soft-shadow)`}
        style={{ transformOrigin: '110px 140px' }}
      >
        {/* === SWAYING PLUSH TAIL (behind body) === */}
        <motion.g
          style={{ transformOrigin: '126px 168px' }}
          animate={
            anim
              ? {
                  rotate: isDancing ? [-14, 16, -14] : isSleepy ? [-3, 3, -3] : [-7, 9, -7],
                  transition: {
                    duration: isDancing ? 0.65 : isSleepy ? 3.8 : 2.2,
                    repeat: Infinity,
                    ease: 'easeInOut',
                  },
                }
              : undefined
          }
        >
          <path
            d="M126 168 C154 166, 174 152, 178 134 C180 124, 171 119, 164 127 C157 136, 146 150, 125 154 Z"
            fill={`url(#${uid}-fur-body)`}
          />
          {/* Soft dark bandicoot tail stripe & cream tip */}
          <path
            d="M150 156 C158 152, 164 146, 167 140"
            stroke="#9A3412"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeOpacity="0.45"
          />
          <circle cx="172" cy="129" r="6.5" fill={`url(#${uid}-cream)`} />
        </motion.g>

        {/* === TINY VIOLET SCHOLAR BACKPACK (snugly behind compact body) === */}
        <g>
          <rect
            x="70"
            y="130"
            width="80"
            height="48"
            rx="22"
            fill={`url(#${uid}-violet)`}
            stroke="#C4B5FD"
            strokeOpacity="0.38"
            strokeWidth="1.5"
          />
          {/* Side pocket cyan accent */}
          <rect x="139" y="146" width="12" height="19" rx="6" fill="#22D3EE" fillOpacity="0.82" />
          <rect x="69" y="146" width="12" height="19" rx="6" fill="#22D3EE" fillOpacity="0.65" />
        </g>

        {/* === COMPACT CHIBI FEET === */}
        <g>
          <ellipse cx="93" cy="187" rx="13" ry="8.5" fill="#C44922" />
          <ellipse cx="92" cy="185" rx="10.5" ry="6.5" fill={`url(#${uid}-fur-body)`} />
          <ellipse cx="127" cy="187" rx="13" ry="8.5" fill="#C44922" />
          <ellipse cx="128" cy="185" rx="10.5" ry="6.5" fill={`url(#${uid}-fur-body)`} />
          {/* Cute toe highlights */}
          <circle cx="88" cy="185" r="2.2" fill="#FFE7D1" fillOpacity="0.7" />
          <circle cx="132" cy="185" r="2.2" fill="#FFE7D1" fillOpacity="0.7" />
        </g>

        {/* === SMALLER PLUMP ROUNDED BODY === */}
        <g>
          <path
            d="M78 156 C78 134, 92 124, 110 124 C128 124, 142 134, 142 156 C142 175, 130 186, 110 186 C90 186, 78 175, 78 156 Z"
            fill={`url(#${uid}-fur-body)`}
          />
          {/* Soft cream chibi tummy */}
          <ellipse cx="110" cy="161" rx="22" ry="20" fill={`url(#${uid}-cream)`} />
          {/* Cute backpack straps over tiny shoulders */}
          <path
            d="M89 131 C86 144, 86 156, 89 166"
            stroke="#8B5CF6"
            strokeWidth="5.5"
            strokeLinecap="round"
          />
          <path
            d="M131 131 C134 144, 134 156, 131 166"
            stroke="#8B5CF6"
            strokeWidth="5.5"
            strokeLinecap="round"
          />
          {/* Tiny cyan chest clasp */}
          <rect x="103" y="144" width="14" height="6" rx="3" fill="#22D3EE" />
        </g>

        {/* === LEFT PAW (pose-aware) === */}
        <motion.g
          style={{ transformOrigin: '82px 146px' }}
          animate={
            !anim
              ? undefined
              : isJumping
                ? { rotate: [42, 58, 42], transition: { duration: 0.6, repeat: Infinity } }
                : isDancing
                  ? { rotate: [-12, 34, -12], transition: { duration: 0.6, repeat: Infinity } }
                  : { rotate: [-3, 4, -3], transition: { duration: 2.8, repeat: Infinity } }
          }
          transform={
            isJumping
              ? 'rotate(46 82 146)'
              : isDancing
                ? 'rotate(24 82 146)'
                : isSleepy
                  ? 'rotate(-10 82 146)'
                  : undefined
          }
        >
          <path
            d="M84 141 C72 145, 65 154, 70 162 C74 168, 84 165, 89 156"
            fill={`url(#${uid}-fur-body)`}
            stroke="#B5411D"
            strokeOpacity="0.22"
            strokeWidth="1"
          />
          <circle cx="72" cy="159" r="5" fill={`url(#${uid}-cream)`} />
        </motion.g>

        {/* === RIGHT PAW (waves, points, thinks, jumps, dances) === */}
        <motion.g
          style={{ transformOrigin: '138px 146px' }}
          animate={
            !anim
              ? undefined
              : isWaving
                ? {
                    rotate: [-58, -86, -54, -84, -58],
                    transition: { duration: 1.35, repeat: Infinity, ease: 'easeInOut' },
                  }
                : isJumping
                  ? { rotate: [-46, -64, -46], transition: { duration: 0.6, repeat: Infinity } }
                  : isPointing
                    ? { rotate: [-28, -38, -28], transition: { duration: 1.1, repeat: Infinity } }
                    : isDancing
                      ? { rotate: [12, -38, 12], transition: { duration: 0.6, repeat: Infinity } }
                      : { rotate: [3, -4, 3], transition: { duration: 2.8, repeat: Infinity } }
          }
          transform={
            isWaving
              ? 'rotate(-68 138 146)'
              : isJumping
                ? 'rotate(-52 138 146)'
                : isPointing
                  ? 'rotate(-34 138 146)'
                  : isThinking
                    ? 'translate(-12 -14) rotate(-52 138 146)'
                    : undefined
          }
        >
          <path
            d="M136 141 C148 144, 158 151, 154 160 C150 166, 140 164, 133 156"
            fill={`url(#${uid}-fur-body)`}
            stroke="#B5411D"
            strokeOpacity="0.22"
            strokeWidth="1"
          />
          <circle cx="151" cy="157" r="5" fill={`url(#${uid}-cream)`} />
        </motion.g>

        {/* === OVERSIZED CUTE CHIBI HEAD GROUP === */}
        <motion.g
          style={{ transformOrigin: '110px 118px' }}
          animate={
            !anim
              ? undefined
              : isThinking
                ? { rotate: [-6, -9, -6], transition: { duration: 2.8, repeat: Infinity } }
                : isSleepy
                  ? { rotate: [6, 9, 6], transition: { duration: 3.6, repeat: Infinity } }
                  : isPointing
                    ? { rotate: [3, 6, 3], transition: { duration: 1.8, repeat: Infinity } }
                    : isWaving
                      ? { rotate: [-3, 3, -3], transition: { duration: 1.9, repeat: Infinity } }
                      : { rotate: [-1.5, 1.5, -1.5], transition: { duration: 3.2, repeat: Infinity } }
          }
          transform={
            isThinking
              ? 'rotate(-7 110 118)'
              : isSleepy
                ? 'rotate(7 110 118)'
                : isPointing
                  ? 'rotate(4 110 118)'
                  : undefined
          }
        >
          {/* BIG ROUND BANDICOOT EARS */}
          <g>
            {/* Left ear */}
            <ellipse
              cx="66"
              cy="66"
              rx="23"
              ry="29"
              transform="rotate(-24 66 66)"
              fill={`url(#${uid}-fur-head)`}
            />
            <ellipse
              cx="67"
              cy="68"
              rx="14"
              ry="19"
              transform="rotate(-24 67 68)"
              fill={`url(#${uid}-ear-inner)`}
            />
            {/* Right ear */}
            <ellipse
              cx="154"
              cy="66"
              rx="23"
              ry="29"
              transform="rotate(24 154 66)"
              fill={`url(#${uid}-fur-head)`}
            />
            <ellipse
              cx="153"
              cy="68"
              rx="14"
              ry="19"
              transform="rotate(24 153 68)"
              fill={`url(#${uid}-ear-inner)`}
            />
          </g>

          {/* BIG PLUSH ROUNDED HEAD WITH CHUBBY CHEEKS */}
          <path
            d="M54 96 C54 61, 78 44, 110 44 C142 44, 166 61, 166 96 C166 123, 146 138, 110 138 C74 138, 54 123, 54 96 Z"
            fill={`url(#${uid}-fur-head)`}
          />

          {/* Soft studio cyan-violet rim light along top-left crown */}
          <path
            d="M64 76 C73 56, 92 48, 114 48"
            stroke={`url(#${uid}-cyan-rim)`}
            strokeWidth="3"
            strokeLinecap="round"
            fill="none"
          />

          {/* Cute fluffy forehead tuft */}
          <path
            d="M101 47 C104 37, 112 36, 114 45 C118 39, 125 42, 122 50"
            fill="#FFA870"
          />

          {/* Soft cream cheek & muzzle mask */}
          <path
            d="M66 105 C66 92, 82 88, 110 88 C138 88, 154 92, 154 105 C154 124, 136 136, 110 136 C84 136, 66 124, 66 105 Z"
            fill={`url(#${uid}-cream)`}
          />

          {/* Gentle cute tapered bandicoot snout (soft rounded 3D bridge) */}
          <path
            d="M95 102 C95 93, 125 93, 125 102 C125 113, 118 119, 110 119 C102 119, 95 113, 95 102 Z"
            fill="#FFF7EE"
          />

          {/* Warm rosy cheek blushes */}
          <ellipse cx="76" cy="112" rx="9.5" ry="5.5" fill="#FF7E8A" fillOpacity="0.45" />
          <ellipse cx="144" cy="112" rx="9.5" ry="5.5" fill="#FF7E8A" fillOpacity="0.45" />

          {/* === HUGE EXPRESSIVE GLOSSY EYES === */}
          {isSleepy ? (
            <g stroke="#281B3A" strokeWidth="3.5" strokeLinecap="round" fill="none">
              <path d="M75 93 C80 99, 91 99, 96 93" />
              <path d="M124 93 C129 99, 140 99, 145 93" />
            </g>
          ) : isHappyClosedEyes ? (
            <g stroke="#281B3A" strokeWidth="3.8" strokeLinecap="round" fill="none">
              <path d="M74 94 C80 84, 92 84, 97 94" />
              <path d="M123 94 C128 84, 140 84, 146 94" />
            </g>
          ) : (
            <g>
              {/* Left big glossy eye */}
              <ellipse cx="86" cy="91" rx="14.5" ry="16" fill="#FFFFFF" />
              <ellipse
                cx={isThinking ? 88.5 : isPointing ? 89 : 86.5}
                cy={isThinking ? 88.5 : 91.5}
                rx="11.5"
                ry="13"
                fill={`url(#${uid}-eye)`}
              />
              {/* Warm lower iris bounce light */}
              <ellipse
                cx={isThinking ? 88.5 : isPointing ? 89 : 86.5}
                cy={isThinking ? 95.5 : 98.5}
                rx="6.2"
                ry="3.2"
                fill="#A78BFA"
                fillOpacity="0.58"
              />
              {/* Crisp double specular catchlights */}
              <circle cx={isThinking ? 84.5 : 82.5} cy="85.5" r="4.2" fill="#FFFFFF" />
              <circle cx={isThinking ? 92 : 90.5} cy="94" r="2" fill="#FFFFFF" fillOpacity="0.9" />

              {/* Right big glossy eye */}
              <ellipse cx="134" cy="91" rx="14.5" ry="16" fill="#FFFFFF" />
              <ellipse
                cx={isThinking ? 136.5 : isPointing ? 137 : 133.5}
                cy={isThinking ? 88.5 : 91.5}
                rx="11.5"
                ry="13"
                fill={`url(#${uid}-eye)`}
              />
              <ellipse
                cx={isThinking ? 136.5 : isPointing ? 137 : 133.5}
                cy={isThinking ? 95.5 : 98.5}
                rx="6.2"
                ry="3.2"
                fill="#22D3EE"
                fillOpacity="0.55"
              />
              <circle cx={isThinking ? 132.5 : 129.5} cy="85.5" r="4.2" fill="#FFFFFF" />
              <circle cx={isThinking ? 140 : 138} cy="94" r="2" fill="#FFFFFF" fillOpacity="0.9" />

              {/* Cute expressive soft eyebrows */}
              <path
                d={isThinking ? 'M76 72 Q86 68 95 73' : 'M77 73 Q86 69 94 72'}
                stroke="#9A3412"
                strokeWidth="2.8"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d={isThinking ? 'M125 70 Q135 64 145 70' : 'M126 72 Q134 69 143 73'}
                stroke="#9A3412"
                strokeWidth="2.8"
                strokeLinecap="round"
                fill="none"
              />
            </g>
          )}

          {/* GLOSSY BUTTON NOSE */}
          <ellipse cx="110" cy="105.5" rx="7.2" ry="5.4" fill="#2A1C2E" />
          <ellipse cx="107.8" cy="103.8" rx="2.6" ry="1.5" fill="#FFFFFF" fillOpacity="0.65" />

          {/* EXPRESSIVE MOUTH */}
          {isSleepy ? (
            <path
              d="M105 117 Q110 120 115 117"
              stroke="#5A2B29"
              strokeWidth="2.4"
              strokeLinecap="round"
              fill="none"
            />
          ) : isThinking ? (
            <path
              d="M106 118 Q111 116 116 118"
              stroke="#5A2B29"
              strokeWidth="2.4"
              strokeLinecap="round"
              fill="none"
            />
          ) : isJumping || isDancing ? (
            <g>
              <path
                d="M100 114 Q110 128 120 114 Z"
                fill="#7C2D45"
                stroke="#5A2B29"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
              <path d="M105 120 Q110 125 115 120" fill="#FB7185" />
            </g>
          ) : (
            <path
              d="M101 114 Q105.5 120 110 116 Q114.5 120 119 114"
              stroke="#5A2B29"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          )}

          {/* === CUTE TILTED GRADUATION CAP WITH ORANGE TASSEL === */}
          <g transform="translate(110 47) rotate(-8)">
            {/* Cap base */}
            <path
              d="M-20 -2 C-20 -10, 20 -10, 20 -2 L18 8 C10 12, -10 12, -18 8 Z"
              fill="#312E81"
            />
            {/* Mortarboard diamond top */}
            <path
              d="M0 -20 L38 -5 L0 8 L-38 -5 Z"
              fill={`url(#${uid}-cap-top)`}
              stroke="#A78BFA"
              strokeOpacity="0.6"
              strokeWidth="1.4"
            />
            {/* Center button */}
            <circle cx="0" cy="-6" r="3.5" fill="#FF6A2B" />
            {/* Swaying glowing orange tassel */}
            <motion.g
              style={{ transformOrigin: '30px -3px' }}
              animate={
                anim
                  ? {
                      rotate: [-8, 10, -8],
                      transition: { duration: 2.1, repeat: Infinity, ease: 'easeInOut' },
                    }
                  : undefined
              }
            >
              <path
                d="M0 -6 Q18 -6 30 -3 L31 15"
                stroke="#FF6A2B"
                strokeWidth="2.8"
                strokeLinecap="round"
                fill="none"
              />
              <circle cx="31" cy="17" r="4.2" fill="#FF6A2B" />
            </motion.g>
          </g>
        </motion.g>
      </motion.g>

      {/* === POSE-SPECIFIC EXPRESSIVE EFFECTS === */}

      {/* Thinking "..." Glass Speech Bubble */}
      {isThinking && (
        <g>
          <circle cx="163" cy="64" r="4.2" fill="#172554" stroke="#22D3EE" strokeWidth="1.5" />
          <circle cx="171" cy="54" r="6" fill="#172554" stroke="#22D3EE" strokeWidth="1.5" />
          <rect
            x="156"
            y="16"
            width="54"
            height="30"
            rx="15"
            fill="#0F172A"
            stroke="#22D3EE"
            strokeWidth="1.8"
          />
          {[171, 183, 195].map((cx, i) => (
            <motion.circle
              key={cx}
              cx={cx}
              cy="31"
              r="3.2"
              fill={i === 1 ? '#FF6A2B' : '#22D3EE'}
              animate={
                anim
                  ? {
                      y: [0, -4, 0],
                      opacity: [0.45, 1, 0.45],
                      transition: { duration: 1, repeat: Infinity, delay: i * 0.2 },
                    }
                  : undefined
              }
            />
          ))}
        </g>
      )}

      {/* Sleepy floating "zZz" */}
      {isSleepy && (
        <g fontFamily="var(--font-display)" fontWeight="700">
          <motion.text
            x="162"
            y="62"
            fill="#A78BFA"
            fontSize="14"
            animate={
              anim
                ? {
                    y: [0, -8, 0],
                    opacity: [0.4, 0.95, 0.4],
                    transition: { duration: 2.6, repeat: Infinity },
                  }
                : undefined
            }
          >
            z
          </motion.text>
          <motion.text
            x="175"
            y="46"
            fill="#22D3EE"
            fontSize="18"
            animate={
              anim
                ? {
                    y: [0, -10, 0],
                    opacity: [0.35, 0.95, 0.35],
                    transition: { duration: 2.6, repeat: Infinity, delay: 0.55 },
                  }
                : undefined
            }
          >
            Z
          </motion.text>
          <motion.text
            x="190"
            y="30"
            fill="#FF6A2B"
            fontSize="13"
            animate={
              anim
                ? {
                    y: [0, -8, 0],
                    opacity: [0.3, 0.85, 0.3],
                    transition: { duration: 2.6, repeat: Infinity, delay: 1.1 },
                  }
                : undefined
            }
          >
            z
          </motion.text>
        </g>
      )}

      {/* Pointing tip sparkle star */}
      {isPointing && (
        <motion.g
          animate={
            anim
              ? {
                  scale: [0.85, 1.18, 0.85],
                  rotate: [0, 18, 0],
                  transition: { duration: 1.4, repeat: Infinity },
                }
              : undefined
          }
          style={{ transformOrigin: '184px 124px' }}
        >
          <path
            d="M184 108 L188 120 L200 124 L188 128 L184 140 L180 128 L168 124 L180 120 Z"
            fill="#FF6A2B"
          />
          <circle cx="198" cy="108" r="3.5" fill="#22D3EE" />
        </motion.g>
      )}

      {/* Jump confetti burst */}
      {isJumping && (
        <g>
          {[
            { x: 34, y: 54, c: '#FF6A2B', r: 5 },
            { x: 186, y: 48, c: '#22D3EE', r: 5.5 },
            { x: 46, y: 118, c: '#34D399', r: 4.5 },
            { x: 184, y: 112, c: '#A78BFA', r: 5 },
            { x: 110, y: 18, c: '#F59E0B', r: 4.5 },
          ].map((p, idx) => (
            <motion.circle
              key={idx}
              cx={p.x}
              cy={p.y}
              r={p.r}
              fill={p.c}
              animate={
                anim
                  ? {
                      y: [6, -12, 6],
                      scale: [0.7, 1.25, 0.7],
                      opacity: [0.5, 1, 0.5],
                      transition: { duration: 1.15, repeat: Infinity, delay: idx * 0.14 },
                    }
                  : undefined
              }
            />
          ))}
          <path d="M52 38 L62 46" stroke="#22D3EE" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M168 34 L158 44" stroke="#FF6A2B" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M174 80 L186 84" stroke="#34D399" strokeWidth="3" strokeLinecap="round" />
        </g>
      )}

      {/* Dance cheerful music notes & stars */}
      {isDancing && (
        <g>
          <motion.path
            d="M38 66 L42 54 L46 66 L58 70 L46 74 L42 86 L38 74 L26 70 Z"
            fill="#34D399"
            animate={
              anim
                ? { scale: [0.8, 1.15, 0.8], transition: { duration: 0.9, repeat: Infinity } }
                : undefined
            }
            style={{ transformOrigin: '42px 70px' }}
          />
          <motion.path
            d="M178 52 L181 42 L184 52 L194 55 L184 58 L181 68 L178 58 L168 55 Z"
            fill="#FF6A2B"
            animate={
              anim
                ? {
                    scale: [0.85, 1.2, 0.85],
                    transition: { duration: 0.9, repeat: Infinity, delay: 0.35 },
                  }
                : undefined
            }
            style={{ transformOrigin: '181px 55px' }}
          />
        </g>
      )}

      {/* Wave warm sparkle */}
      {isWaving && (
        <motion.path
          d="M176 92 L179 84 L182 92 L190 95 L182 98 L179 106 L176 98 L168 95 Z"
          fill="#22D3EE"
          animate={
            anim
              ? {
                  scale: [0.8, 1.2, 0.8],
                  opacity: [0.6, 1, 0.6],
                  transition: { duration: 1.5, repeat: Infinity },
                }
              : undefined
          }
          style={{ transformOrigin: '179px 95px' }}
        />
      )}
    </svg>
  );
}
