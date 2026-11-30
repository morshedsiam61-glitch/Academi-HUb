import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Bell, CalendarDays, FileText, Sparkles } from 'lucide-react';
import { usePreferences } from '../../context/PreferencesContext';
import { AnimatedNumber, InteractiveCard } from '../ui/MotionPrimitives';
import type { ClassroomFile, DayOfWeek, Notice, RoutineSlot } from '../../types/academic';

const DAY_INDEX: Record<DayOfWeek, number> = {
  Sunday: 0,
  Monday: 1,
  Tuesday: 2,
  Wednesday: 3,
  Thursday: 4,
  Friday: 5,
  Saturday: 6,
};

/** Relative time string ("just now", "12m ago", "2h ago", "3d ago") */
export function formatRelativeTime(iso: string): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 14) return `${diffDay}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** Formats countdown to a future ISO timestamp (assignments / deadlines) */
export function formatDeadlineCountdown(iso: string, nowMs: number): {
  label: string;
  urgency: 'overdue' | 'urgent' | 'soon' | 'calm';
} {
  const target = new Date(iso).getTime();
  if (Number.isNaN(target)) return { label: 'Scheduled', urgency: 'calm' };
  const diffMs = target - nowMs;
  if (diffMs <= 0) {
    const overdueHrs = Math.max(1, Math.floor(Math.abs(diffMs) / 3600000));
    return {
      label: overdueHrs < 24 ? `${overdueHrs}h overdue` : `${Math.floor(overdueHrs / 24)}d overdue`,
      urgency: 'overdue',
    };
  }
  const totalMins = Math.floor(diffMs / 60000);
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hrs < 24) {
    return { label: hrs > 0 ? `${hrs}h ${mins}m left` : `${mins}m left`, urgency: 'urgent' };
  }
  const days = Math.floor(hrs / 24);
  if (days <= 3) {
    return { label: `${days}d ${hrs % 24}h left`, urgency: 'soon' };
  }
  return { label: `in ${days} days`, urgency: 'calm' };
}

/** Finds the next upcoming published routine slot and computes a live countdown */
export function getNextRoutineSlot(
  publishedRoutines: RoutineSlot[],
  nowMs: number,
): { slot: RoutineSlot; countdown: string; startsSoon: boolean } | null {
  if (publishedRoutines.length === 0) return null;
  const now = new Date(nowMs);
  const currentDay = now.getDay();

  let best: { slot: RoutineSlot; diffMs: number } | null = null;

  for (const slot of publishedRoutines) {
    const targetDay = DAY_INDEX[slot.day_of_week];
    if (targetDay === undefined) continue;
    const [hhRaw, mmRaw] = (slot.start_time || '09:00').split(':');
    const hh = Number(hhRaw) || 9;
    const mm = Number(mmRaw) || 0;

    let dayOffset = (targetDay - currentDay + 7) % 7;
    const candidate = new Date(now);
    candidate.setDate(now.getDate() + dayOffset);
    candidate.setHours(hh, mm, 0, 0);

    if (candidate.getTime() <= nowMs) {
      candidate.setDate(candidate.getDate() + 7);
    }

    const diffMs = candidate.getTime() - nowMs;
    if (!best || diffMs < best.diffMs) {
      best = { slot, diffMs };
    }
  }

  if (!best) return null;
  const totalMins = Math.max(1, Math.floor(best.diffMs / 60000));
  const days = Math.floor(totalMins / (60 * 24));
  const hrs = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;

  const countdown =
    days > 0
      ? `in ${days}d ${hrs}h`
      : hrs > 0
        ? `in ${hrs}h ${mins}m`
        : `in ${mins}m`;

  return {
    slot: best.slot,
    countdown,
    startsSoon: days === 0 && hrs < 2,
  };
}

/** Renders the class/section title in large Sora display with one editorial italic serif accent word */
export function AccentHeroTitle({
  title,
  accentGradientClass,
}: {
  title: string;
  accentGradientClass: string;
}) {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) {
    return (
      <h1 className="font-display mt-3 text-balance text-3xl font-extrabold tracking-tight text-[var(--text-primary)] sm:text-4xl lg:text-[2.75rem] lg:leading-[1.06]">
        <span
          className={`bg-gradient-to-r ${accentGradientClass} bg-clip-text font-normal italic text-transparent`}
          style={{ fontFamily: "'Instrument Serif', Georgia, serif" }}
        >
          {title}
        </span>
      </h1>
    );
  }
  const accentIdx = words.length - 1;
  return (
    <h1 className="font-display mt-3 text-balance text-3xl font-extrabold tracking-tight text-[var(--text-primary)] sm:text-4xl lg:text-[2.75rem] lg:leading-[1.06]">
      {words.slice(0, accentIdx).join(' ')}{' '}
      <span
        className={`bg-gradient-to-r ${accentGradientClass} bg-clip-text font-normal italic text-transparent`}
        style={{ fontFamily: "'Instrument Serif', Georgia, serif", letterSpacing: '0.01em' }}
      >
        {words[accentIdx]}
      </span>
    </h1>
  );
}

/** Subtle architectural corner tick marks overlay for dashboard glass panels */
export function CornerTicks({ color = 'rgba(148, 163, 184, 0.35)' }: { color?: string }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[inherit]">
      <span
        className="absolute left-2.5 top-2.5 h-2 w-2 border-l border-t"
        style={{ borderColor: color }}
      />
      <span
        className="absolute right-2.5 top-2.5 h-2 w-2 border-r border-t"
        style={{ borderColor: color }}
      />
      <span
        className="absolute bottom-2.5 left-2.5 h-2 w-2 border-b border-l"
        style={{ borderColor: color }}
      />
      <span
        className="absolute bottom-2.5 right-2.5 h-2 w-2 border-b border-r"
        style={{ borderColor: color }}
      />
    </div>
  );
}

/** Animated SVG Progress Ring for stat cards */
export function MiniProgressRing({
  value,
  color,
  size = 44,
  strokeWidth = 4.5,
  targetMarkerPct,
}: {
  value: number;
  color: string;
  size?: number;
  strokeWidth?: number;
  targetMarkerPct?: number;
}) {
  const { capabilities } = usePreferences();
  const clamped = Math.max(0, Math.min(100, value));
  const [fillPct, setFillPct] = useState(capabilities.prefersReducedMotion ? clamped : 0);

  useEffect(() => {
    if (capabilities.prefersReducedMotion) {
      setFillPct(clamped);
      return;
    }
    const t = window.setTimeout(() => setFillPct(clamped), 80);
    return () => window.clearTimeout(t);
  }, [clamped, capabilities.prefersReducedMotion]);

  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  const offset = c - (fillPct / 100) * c;

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0" aria-hidden="true">
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="var(--border-strong)"
        strokeWidth={strokeWidth}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={offset}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{
          transition: capabilities.prefersReducedMotion
            ? 'none'
            : 'stroke-dashoffset 780ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      />
      {targetMarkerPct !== undefined && (
        <circle
          cx={size / 2 + Math.cos(((targetMarkerPct / 100) * 360 - 90) * (Math.PI / 180)) * r}
          cy={size / 2 + Math.sin(((targetMarkerPct / 100) * 360 - 90) * (Math.PI / 180)) * r}
          r={2.2}
          fill="#FF6A2B"
        />
      )}
    </svg>
  );
}

/** Animated SVG Sparkline drawn cleanly from real data series */
export function MiniSparkline({
  values,
  color,
}: {
  values: number[];
  color: string;
}) {
  const { capabilities } = usePreferences();
  if (values.length < 2) return null;
  const max = Math.max(1, ...values);
  const w = 72;
  const h = 28;
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * (w - 4) + 2;
    const y = h - 4 - (v / max) * (h - 8);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const d = `M ${pts.join(' L ')}`;

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0 overflow-visible" aria-hidden="true">
      <motion.path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={capabilities.prefersReducedMotion ? false : { pathLength: 0, opacity: 0.3 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 0.72, ease: [0.16, 1, 0.3, 1] }}
      />
    </svg>
  );
}

export interface DashboardStatCardProps {
  label: string;
  value?: number;
  valueText?: string;
  suffix?: string;
  decimals?: number;
  subtitle: string;
  icon: React.ReactNode;
  accentColor: string;
  topEdgeGradient: string;
  visual?: React.ReactNode;
  /** Shown whenever value === 0 so no card ever looks like a bare empty "0" */
  zeroHint?: {
    message: string;
    actionLabel?: string;
    onAction?: () => void;
  };
  delay?: number;
}

export function DashboardStatCard({
  label,
  value,
  valueText,
  suffix = '',
  decimals = 0,
  subtitle,
  icon,
  accentColor,
  topEdgeGradient,
  visual,
  zeroHint,
  delay = 0,
}: DashboardStatCardProps) {
  const { capabilities } = usePreferences();
  const isZero = value !== undefined && value === 0 && Boolean(zeroHint);

  return (
    <motion.div
      initial={capabilities.prefersReducedMotion ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.42, delay, ease: [0.16, 1, 0.3, 1] }}
      className="h-full"
    >
      <InteractiveCard className="relative flex h-full flex-col justify-between p-5 transition-transform duration-200 hover:-translate-y-[3px]">
        {/* Colored top highlight bar */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[2.5px]"
          style={{ background: topEdgeGradient }}
        />
        <CornerTicks />

        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[var(--text-muted)]">{label}</p>
            <div className="mt-2.5 flex items-baseline gap-2">
              {valueText !== undefined ? (
                <p className="font-display text-xl font-extrabold tracking-tight text-[var(--text-primary)]">
                  {valueText}
                </p>
              ) : (
                <p className="text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
                  <AnimatedNumber value={value ?? 0} decimals={decimals} suffix={suffix} />
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {visual}
            <div
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15"
              style={{
                backgroundColor: `${accentColor}1E`,
                boxShadow: capabilities.isLowDataMode ? undefined : `0 0 20px -4px ${accentColor}77`,
              }}
            >
              {icon}
            </div>
          </div>
        </div>

        <div className="mt-3">
          {isZero && zeroHint ? (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)]/70 px-2.5 py-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-orange-400" />
                <span className="truncate text-[11px] font-medium text-[var(--text-secondary)]">
                  {zeroHint.message}
                </span>
              </div>
              {zeroHint.actionLabel && zeroHint.onAction && (
                <button
                  type="button"
                  onClick={zeroHint.onAction}
                  className="shrink-0 rounded-lg bg-[var(--bg-surface-muted)] px-2 py-1 text-[10px] font-bold text-cyan-600 transition-colors hover:opacity-85 dark:text-cyan-300"
                >
                  {zeroHint.actionLabel}
                </button>
              )}
            </div>
          ) : (
            <p className="text-xs text-[var(--text-muted)]">{subtitle}</p>
          )}
        </div>
      </InteractiveCard>
    </motion.div>
  );
}

interface TimelineEvent {
  id: string;
  kind: 'file' | 'notice' | 'routine';
  title: string;
  meta: string;
  timestamp: string;
}

/** Thin horizontal activity timeline built strictly from existing notices, files, and routines */
export function ActivityTimelineStrip({
  notices,
  files,
  routines,
  onNavigate,
}: {
  notices: Notice[];
  files: ClassroomFile[];
  routines: RoutineSlot[];
  onNavigate: (route: 'notices' | 'files' | 'routine') => void;
}) {
  const events: TimelineEvent[] = [
    ...notices.slice(0, 4).map((n) => ({
      id: `n-${n.notice_id}`,
      kind: 'notice' as const,
      title: n.title,
      meta: n.is_urgent ? 'Urgent notice' : 'Notice',
      timestamp: n.created_at,
    })),
    ...files.slice(0, 4).map((f) => ({
      id: `f-${f.file_id}`,
      kind: 'file' as const,
      title: f.title,
      meta: 'Slide deck',
      timestamp: f.created_at,
    })),
    ...routines.slice(0, 4).map((r) => ({
      id: `r-${r.routine_id}`,
      kind: 'routine' as const,
      title: `${r.day_of_week} · ${r.topic_label}`,
      meta: r.status === 'pending_approval' ? 'Routine proposal' : `Room ${r.room_no}`,
      timestamp: r.updated_at,
    })),
  ]
    .filter((e) => Boolean(e.timestamp))
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 8);

  if (events.length === 0) return null;

  return (
    <section
      aria-label="Recent section activity"
      className="glass-panel relative overflow-hidden rounded-2xl px-4 py-3.5 sm:px-5"
    >
      <CornerTicks />
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <p className="font-mono text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
          Recent Activity Timeline
        </p>
        <span className="font-mono text-[10px] text-[var(--text-muted)]">
          {events.length} recent events
        </span>
      </div>

      <div className="no-scrollbar flex items-center gap-3 overflow-x-auto pb-1">
        {events.map((ev, idx) => {
          const route = ev.kind === 'notice' ? 'notices' : ev.kind === 'file' ? 'files' : 'routine';
          const Icon = ev.kind === 'notice' ? Bell : ev.kind === 'file' ? FileText : CalendarDays;
          const badgeColor =
            ev.kind === 'notice'
              ? 'text-orange-400 bg-orange-500/12'
              : ev.kind === 'file'
                ? 'text-violet-400 bg-violet-500/12'
                : 'text-cyan-400 bg-cyan-500/12';

          return (
            <React.Fragment key={ev.id}>
              <button
                type="button"
                onClick={() => onNavigate(route)}
                className="group flex min-h-[44px] shrink-0 items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-3 py-2 text-left transition-all hover:-translate-y-0.5 hover:border-cyan-500/40"
              >
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${badgeColor}`}>
                  <Icon className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 max-w-[180px]">
                  <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                    {ev.title}
                  </p>
                  <p className="font-mono text-[10px] text-[var(--text-muted)]">
                    {ev.meta} · {formatRelativeTime(ev.timestamp)}
                  </p>
                </div>
              </button>
              {idx < events.length - 1 && (
                <span aria-hidden="true" className="h-px w-4 shrink-0 bg-[var(--border-strong)]" />
              )}
            </React.Fragment>
          );
        })}
      </div>
    </section>
  );
}
