import React from 'react';

interface AttendanceRing2DFallbackProps {
  projectedPct: number;
  safeSkipBuffer: number;
}

export function AttendanceRing2DFallback({
  projectedPct,
  safeSkipBuffer,
}: AttendanceRing2DFallbackProps) {
  const clamped = Math.max(0, Math.min(100, projectedPct));
  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);
  const stroke = clamped >= 85 ? '#22C55E' : clamped >= 80 ? '#F59E0B' : '#EF4444';

  // 80% threshold marker position on the SVG circle (rotated -90deg)
  const thresholdRad = (0.8 * 360 - 90) * (Math.PI / 180);
  const tx = 86 + Math.cos(thresholdRad) * radius;
  const ty = 86 + Math.sin(thresholdRad) * radius;

  return (
    <div className="flex h-full w-full flex-col items-center justify-center">
      <svg
        viewBox="0 0 172 172"
        className="h-44 w-44"
        role="img"
        aria-label={`Projected attendance ${clamped.toFixed(1)} percent with ${safeSkipBuffer} safe skips`}
      >
        <circle
          cx="86"
          cy="86"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="12"
          className="text-slate-200 dark:text-slate-800"
        />
        <circle
          cx="86"
          cy="86"
          r={radius}
          fill="none"
          stroke={stroke}
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform="rotate(-90 86 86)"
          className="transition-all duration-300"
        />
        {/* 80% Threshold Marker */}
        <circle cx={tx} cy={ty} r="4.5" fill="#F59E0B" stroke="#0F172A" strokeWidth="1.5" />
        <text
          x="86"
          y="83"
          textAnchor="middle"
          className="fill-slate-900 font-mono text-[24px] font-extrabold dark:fill-slate-50"
        >
          {clamped.toFixed(1)}%
        </text>
        <text
          x="86"
          y="103"
          textAnchor="middle"
          className="fill-slate-500 text-[11px] font-semibold dark:fill-slate-400"
        >
          +{safeSkipBuffer} safe skips
        </text>
      </svg>
    </div>
  );
}
