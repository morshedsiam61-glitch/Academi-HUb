import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { BandiMascot } from '../mascot/BandiMascot';

interface ComputerBootIntro2DProps {
  progress: number;
  showBandiPeek: boolean;
  onScreenPowerOn?: () => void;
  onComplete: () => void;
}

type Stage2D = 'closed' | 'opening' | 'booting' | 'zoom' | 'fade';

/**
 * Crisp 2D CSS-3D / SVG laptop boot sequence (~4.1s total) used for 3D Off,
 * Low-Data Mode, no WebGL, low-end devices, and mobile viewports (360px safe).
 * Features a physically-hinged double-sided lid: starts visibly closed with the
 * glowing top logo, hinges smoothly open with a bounce, powers on the display,
 * fills the loading counter, dives into the screen, and cross-fades cleanly.
 */
export function ComputerBootIntro2D({
  progress,
  showBandiPeek,
  onScreenPowerOn,
  onComplete,
}: ComputerBootIntro2DProps) {
  const [stage, setStage] = useState<Stage2D>('closed');

  useEffect(() => {
    // 0.00s - 0.65s: Laptop clearly visible closed on the studio desk
    const tOpen = window.setTimeout(() => {
      setStage('opening');
    }, 650);

    // 1.15s: Screen illuminates as lid reaches open position
    const tPower = window.setTimeout(() => {
      onScreenPowerOn?.();
    }, 1150);

    // 1.75s - 3.15s: Subtle push-in while user reads Academic Hub + loading 00%->100%
    const tBoot = window.setTimeout(() => {
      setStage('booting');
    }, 1750);

    // 3.15s - 3.70s: Dive into the glowing screen
    const tZoom = window.setTimeout(() => {
      setStage('zoom');
    }, 3150);

    // 3.70s - 4.15s: Smooth cross-fade into the app underneath
    const tFade = window.setTimeout(() => {
      setStage('fade');
    }, 3700);

    const tDone = window.setTimeout(() => {
      onComplete();
    }, 4180);

    return () => {
      window.clearTimeout(tOpen);
      window.clearTimeout(tPower);
      window.clearTimeout(tBoot);
      window.clearTimeout(tZoom);
      window.clearTimeout(tFade);
      window.clearTimeout(tDone);
    };
  }, [onScreenPowerOn, onComplete]);

  const pctStr = String(Math.round(progress)).padStart(2, '0');
  const isOpen = stage !== 'closed';
  const isBooting = stage === 'booting' || stage === 'zoom' || stage === 'fade';
  const isZoom = stage === 'zoom' || stage === 'fade';

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: stage === 'fade' ? 0 : 1 }}
      transition={{ duration: stage === 'fade' ? 0.45 : 0.3, ease: 'easeOut' }}
      className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#070B14] px-4"
    >
      {/* Ambient studio spotlight cone & soft aurora glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(56% 48% at 50% 42%, rgba(139, 92, 246, 0.28), rgba(34, 211, 238, 0.1) 46%, transparent 74%)',
        }}
      />

      {/* Subtle studio desk horizon plane */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[36%] border-t border-white/[0.06] bg-gradient-to-b from-[#0E172E]/90 to-[#060A13]"
      />

      {/* Responsive CSS 3D Laptop Stage */}
      <motion.div
        animate={{
          scale: isZoom ? 2.9 : isBooting ? 1.07 : 1,
          y: isZoom ? 32 : isOpen ? 6 : 38,
        }}
        transition={{
          duration: isZoom ? 0.62 : 0.95,
          ease: isZoom ? [0.65, 0, 0.35, 1] : [0.22, 1, 0.36, 1],
        }}
        className="relative flex w-full max-w-[330px] flex-col items-center sm:max-w-[470px]"
        style={{ perspective: '1150px' }}
      >
        {/* Optional Bandi peek behind the laptop as it opens */}
        {showBandiPeek && (
          <motion.div
            initial={{ y: 34, opacity: 0, scale: 0.85 }}
            animate={
              stage === 'opening' || stage === 'booting'
                ? { y: -26, opacity: 1, scale: 1 }
                : { y: 34, opacity: 0, scale: 0.85 }
            }
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-none absolute -top-11 right-5 z-0"
          >
            <BandiMascot pose="wave" size="sm" />
          </motion.div>
        )}

        {/* Double-Sided Hinged Laptop Lid (CSS 3D rotateX: closed -74deg -> open 0deg) */}
        <motion.div
          initial={{ rotateX: -74 }}
          animate={{ rotateX: isOpen ? 0 : -74 }}
          transition={{ duration: 1.05, ease: [0.22, 1.12, 0.36, 1] }}
          style={{
            transformOrigin: 'bottom center',
            transformStyle: 'preserve-3d',
          }}
          className="relative z-10 aspect-[16/10] w-full"
        >
          {/* OUTER LID COVER (visible while CLOSED at -80deg, faces upward) */}
          <div
            style={{
              transform: 'rotateX(180deg) translateZ(2px)',
              backfaceVisibility: 'hidden',
              WebkitBackfaceVisibility: 'hidden',
            }}
            className="absolute inset-0 flex flex-col items-center justify-center rounded-2xl border-2 border-[#334873] bg-gradient-to-br from-[#283960] via-[#1B2846] to-[#111B33] shadow-[0_20px_50px_rgba(2,6,23,0.85)]"
          >
            {/* Glowing Hexagonal Lid Emblem */}
            <div className="relative flex items-center justify-center">
              <div className="absolute h-20 w-20 rounded-full bg-violet-500/35 blur-xl" />
              <svg viewBox="0 0 64 64" className="relative h-14 w-14 sm:h-16 sm:w-16" fill="none">
                <polygon
                  points="32,6 54,19 54,45 32,58 10,45 10,19"
                  fill="rgba(139,92,246,0.28)"
                  stroke="#A78BFA"
                  strokeWidth="2.5"
                />
                <circle cx="32" cy="32" r="6.5" fill="#FF6A2B" />
              </svg>
            </div>
            <p className="mt-2 font-mono text-[10px] tracking-[0.26em] text-cyan-300/75 uppercase">
              Academic Hub
            </p>
          </div>

          {/* INNER SCREEN FACE (revealed as lid hinges open to 0deg) */}
          <div
            style={{
              backfaceVisibility: 'hidden',
              WebkitBackfaceVisibility: 'hidden',
            }}
            className="absolute inset-0 rounded-t-2xl border-2 border-[#2D3F68] bg-gradient-to-b from-[#1E2C4D] to-[#0D1529] p-2.5 shadow-[0_24px_65px_-14px_rgba(34,211,238,0.34)] sm:p-3.5"
          >
            {/* Camera dot */}
            <div className="mx-auto mb-1.5 h-1.5 w-1.5 rounded-full bg-cyan-400/50" />

            {/* Glowing Inner Display */}
            <div className="relative flex h-[calc(100%-10px)] w-full flex-col items-center justify-center overflow-hidden rounded-xl border border-cyan-400/30 bg-gradient-to-br from-[#070B14] via-[#0F1933] to-[#081020] px-4 py-3 text-center">
              <motion.div
                initial={{ opacity: 0, scale: 0.94 }}
                animate={isOpen ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.94 }}
                transition={{ duration: 0.5, delay: 0.35, ease: 'easeOut' }}
                className="flex w-full max-w-[260px] flex-col items-center"
              >
                {/* Hexagonal Prism Logo */}
                <svg viewBox="0 0 64 64" className="h-11 w-11 sm:h-14 sm:w-14" fill="none">
                  <defs>
                    <linearGradient id="boot2d-grad" x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor="#8B5CF6" />
                      <stop offset="55%" stopColor="#22D3EE" />
                      <stop offset="100%" stopColor="#FF6A2B" />
                    </linearGradient>
                  </defs>
                  <polygon
                    points="32,6 54,19 54,45 32,58 10,45 10,19"
                    fill="rgba(139,92,246,0.22)"
                    stroke="url(#boot2d-grad)"
                    strokeWidth="2.5"
                  />
                  <circle cx="32" cy="32" r="6" fill="#FF6A2B" />
                </svg>

                <p className="font-display mt-2 text-lg font-bold tracking-tight text-white sm:text-2xl">
                  Academic Hub
                </p>

                {/* Thin Luminous Progress Bar */}
                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/12">
                  <div
                    className="h-full rounded-full transition-[width] duration-150 ease-out"
                    style={{
                      width: `${Math.max(4, Math.min(100, progress))}%`,
                      background: 'linear-gradient(90deg, #8B5CF6 0%, #22D3EE 60%, #FF6A2B 100%)',
                    }}
                  />
                </div>

                <p className="mt-2 font-mono text-xs font-semibold text-cyan-300 tabular-nums sm:text-sm">
                  loading {pctStr}%
                </p>
                <p className="mt-1 font-mono text-[10px] text-slate-300 sm:text-xs">
                  // opening your classroom
                </p>
              </motion.div>
            </div>
          </div>
        </motion.div>

        {/* Angled Metallic Keyboard Deck & Base Chassis */}
        <div className="relative z-10 flex w-[112%] flex-col items-center">
          {/* Perspective Keyboard Top Surface */}
          <div
            className="relative h-7 w-[96%] rounded-t-sm border-x border-t border-white/10 bg-gradient-to-b from-[#16213A] to-[#1F2E4F] px-6 py-1.5"
            style={{
              transform: 'perspective(500px) rotateX(48deg)',
              transformOrigin: 'top center',
            }}
          >
            {/* Minimal keyboard grid lines */}
            <div className="grid h-full grid-cols-12 gap-1 opacity-55">
              {Array.from({ length: 24 }).map((_, i) => (
                <div key={i} className="rounded-[2px] bg-[#090F1E]" />
              ))}
            </div>
            {/* Screen light spill onto keyboard */}
            <motion.div
              animate={{ opacity: isOpen ? 0.78 : 0 }}
              transition={{ duration: 0.55, delay: 0.35 }}
              className="pointer-events-none absolute inset-x-4 -top-2 h-6 rounded-full bg-cyan-400/40 blur-md"
            />
          </div>

          {/* Front Metallic Edge Lip */}
          <div className="-mt-2.5 h-4 w-full rounded-b-2xl border-t border-white/20 bg-gradient-to-b from-[#2B3D63] to-[#111A30] shadow-[0_26px_46px_rgba(2,6,23,0.92)]">
            <div className="mx-auto h-1.5 w-16 rounded-b-md bg-cyan-300/35" />
          </div>
        </div>
      </motion.div>

      {/* Brief light flash on viewport dive */}
      <motion.div
        aria-hidden="true"
        animate={{ opacity: stage === 'zoom' ? [0, 0.52, 0] : 0 }}
        transition={{ duration: 0.58 }}
        className="pointer-events-none absolute inset-0 bg-gradient-to-br from-violet-400/35 via-cyan-300/35 to-white/30"
      />
    </motion.div>
  );
}
