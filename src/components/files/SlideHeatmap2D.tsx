import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { PageHeatmapDatum } from '../../types/academic';
import {
  formatDurationSeconds,
  getTierColorHex,
  getTierLabel,
} from '../../utils/heatmapScoring';
import type { ThemeMode } from '../../context/PreferencesContext';

interface SlideHeatmap2DProps {
  pages: PageHeatmapDatum[];
  theme: ThemeMode;
  selectedPage: number | null;
  onSelectPage: (pageNumber: number) => void;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: PageHeatmapDatum }>;
}

function HeatmapTooltipCard({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const datum = payload[0].payload;
  const tierHex = getTierColorHex(datum.tier);

  return (
    <div className="w-[232px] rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3.5 shadow-xl">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs font-bold text-[var(--text-primary)]">
          Slide {datum.pageNumber}
        </span>
        <span className="font-mono text-xs font-bold" style={{ color: tierHex }}>
          {datum.confusionScore}/100 · {getTierLabel(datum.tier)}
        </span>
      </div>
      <dl className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
        <div className="flex items-center justify-between">
          <dt className="text-[var(--text-muted)]">Opens</dt>
          <dd className="font-mono font-semibold text-[var(--text-primary)]">{datum.openCount}</dd>
        </div>
        <div className="flex items-center justify-between">
          <dt className="text-[var(--text-muted)]">Avg Time</dt>
          <dd className="font-mono font-semibold text-[var(--text-primary)]">
            {formatDurationSeconds(datum.avgSeconds)}
          </dd>
        </div>
        <div className="flex items-center justify-between">
          <dt className="text-[var(--text-muted)]">Revisits</dt>
          <dd className="font-mono font-semibold text-[var(--text-primary)]">
            {datum.revisitCount}
          </dd>
        </div>
        <div className="flex items-center justify-between">
          <dt className="text-[var(--text-muted)]">AI Queries</dt>
          <dd className="font-mono font-semibold text-[var(--text-primary)]">
            {datum.aiQueriesOnPage}
          </dd>
        </div>
        <div className="col-span-2 flex items-center justify-between border-t border-[var(--border-subtle)] pt-1.5">
          <dt className="text-[var(--text-muted)]">Flagged Confused</dt>
          <dd
            className="font-mono font-bold"
            style={{ color: datum.flaggedConfusedCount > 0 ? '#EF4444' : '#10B981' }}
          >
            {datum.flaggedConfusedCount} student{datum.flaggedConfusedCount === 1 ? '' : 's'}
          </dd>
        </div>
      </dl>
    </div>
  );
}

export function SlideHeatmap2D({
  pages,
  theme,
  selectedPage,
  onSelectPage,
}: SlideHeatmap2DProps) {
  const axisTickColor = theme === 'dark' ? '#94A3B8' : '#475569';
  const gridStroke = theme === 'dark' ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.1)';

  return (
    <div className="h-[340px] w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3 sm:h-[380px] sm:p-4">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={pages}
          margin={{ top: 16, right: 12, left: -14, bottom: 8 }}
          onClick={(state) => {
            const idx = state?.activeTooltipIndex;
            if (typeof idx === 'number' && pages[idx]) {
              onSelectPage(pages[idx].pageNumber);
            }
          }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
          <XAxis
            dataKey="pageNumber"
            tickFormatter={(val) => `P${val}`}
            tick={{ fill: axisTickColor, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
            axisLine={{ stroke: gridStroke }}
            tickLine={false}
          />
          <YAxis
            domain={[0, 100]}
            ticks={[0, 35, 65, 100]}
            tick={{ fill: axisTickColor, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: theme === 'dark' ? 'rgba(99, 102, 241, 0.1)' : 'rgba(79, 70, 229, 0.08)' }}
            content={<HeatmapTooltipCard />}
          />
          <ReferenceLine y={35} stroke="#F59E0B" strokeDasharray="4 4" strokeOpacity={0.55} />
          <ReferenceLine y={65} stroke="#EF4444" strokeDasharray="4 4" strokeOpacity={0.6} />
          <Bar
            dataKey="confusionScore"
            radius={[8, 8, 2, 2]}
            maxBarSize={44}
            animationDuration={550}
            className="cursor-pointer"
          >
            {pages.map((entry) => {
              const color = getTierColorHex(entry.tier);
              const isSelected = selectedPage === entry.pageNumber;
              return (
                <Cell
                  key={`bar-${entry.pageNumber}`}
                  fill={color}
                  fillOpacity={selectedPage === null || isSelected ? 0.95 : 0.6}
                  stroke={isSelected ? '#FFFFFF' : 'none'}
                  strokeWidth={isSelected ? 2 : 0}
                />
              );
            })}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
