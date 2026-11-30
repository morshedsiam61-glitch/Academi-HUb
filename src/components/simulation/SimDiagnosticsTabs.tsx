import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Cpu,
  FileText,
  KeyRound,
  Mail,
  Play,
  ShieldCheck,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import { SIM_SCENARIO_PRESETS } from '../../utils/simScenarios';
import { usePreferences } from '../../context/PreferencesContext';
import { CornerTicks } from '../dashboard/DashboardWidgets';
import { useThrottledValue } from '../../hooks/useThrottledValue';
import { VirtualScrollList } from '../ui/VirtualWindowList';
import type {
  EmailOutboxKind,
  SimHeatmapComparison,
  SimProvider,
  SimSandboxState,
  SimScenarioId,
  SimSettingsPublic,
  SimTestReport,
} from '../../types/academic';

export type SimDiagTab =
  | 'scenarios'
  | 'heatmap'
  | 'report'
  | 'outbox'
  | 'personas'
  | 'api_keys';

export interface SimDiagnosticsTabsProps {
  sandbox: SimSandboxState;
  settings: SimSettingsPublic;
  heatmapComparison: SimHeatmapComparison;
  testReport: SimTestReport;
  selectedMemberId: string | null;
  isBusy: boolean;
  requestedTab?: { tab: SimDiagTab; nonce: number } | null;
  onSelectMember: (memberId: string | null) => void;
  onApplyScenario: (params: {
    scenario: SimScenarioId;
    tickMinutes: number;
    maxLlmCalls: number;
    useBatching: boolean;
    useCaching: boolean;
    autoPlay?: boolean;
  }) => Promise<void>;
  onSaveSettings: (params: {
    aiProvider: SimProvider;
    modelName: string;
    customBaseUrl: string;
    apiKey: string;
    clearKey?: boolean;
  }) => Promise<void>;
  onDeleteSandbox: () => Promise<void>;
  onOpenSamplePdf?: () => void;
}

const PROVIDER_DEFAULTS: Record<SimProvider, { label: string; defaultModel: string }> = {
  gemini: { label: 'Google Gemini', defaultModel: 'gemini-2.5-flash' },
  openai: { label: 'OpenAI', defaultModel: 'gpt-4o-mini' },
  anthropic: { label: 'Anthropic Claude', defaultModel: 'claude-3-5-haiku-latest' },
  custom: { label: 'Custom OpenAI-Compatible (BluesMinds / DeepSeek)', defaultModel: 'deepseek-v4.1-flash-uncen' },
};

export function SimDiagnosticsTabs({
  sandbox,
  settings,
  heatmapComparison,
  testReport,
  selectedMemberId,
  isBusy,
  requestedTab,
  onSelectMember,
  onApplyScenario,
  onSaveSettings,
  onDeleteSandbox,
  onOpenSamplePdf,
}: SimDiagnosticsTabsProps) {
  const { capabilities } = usePreferences();
  const [activeTab, setActiveTab] = useState<SimDiagTab>('scenarios');

  useEffect(() => {
    if (requestedTab?.tab) {
      setActiveTab(requestedTab.tab);
    }
  }, [requestedTab]);

  // Cost & Clock draft controls
  const [tickMinutes, setTickMinutes] = useState<number>(sandbox.simRun.tick_minutes);
  const [maxLlmCalls, setMaxLlmCalls] = useState<number>(sandbox.simRun.max_llm_calls);
  const [useBatching, setUseBatching] = useState<boolean>(sandbox.simRun.config.useBatching !== false);
  const [useCaching, setUseCaching] = useState<boolean>(sandbox.simRun.config.useCaching !== false);

  // Two-step Delete Sandbox confirmation
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Outbox filter & expanded email
  const [outboxFilter, setOutboxFilter] = useState<'all' | EmailOutboxKind>('all');
  const [expandedEmailId, setExpandedEmailId] = useState<string | null>(null);

  // Encrypted API Key form (Write-Only)
  const [aiProvider, setAiProvider] = useState<SimProvider>(settings.ai_provider);
  const [modelName, setModelName] = useState<string>(settings.model_name);
  const [customBaseUrl, setCustomBaseUrl] = useState<string>(settings.custom_base_url ?? '');
  const [plainApiKey, setPlainApiKey] = useState<string>('');
  const [savingKey, setSavingKey] = useState(false);

  const memberById = useMemo(
    () => new Map(sandbox.members.map((m) => [m.member_id, m])),
    [sandbox.members],
  );

  const throttledOutbox = useThrottledValue(sandbox.emailOutbox, 250);
  const filteredEmails = useMemo(() => {
    if (outboxFilter === 'all') return throttledOutbox;
    return throttledOutbox.filter((m) => m.kind === outboxFilter);
  }, [throttledOutbox, outboxFilter]);

  const budgetPct =
    sandbox.simRun.max_llm_calls > 0
      ? Math.min(100, Math.round((sandbox.simRun.llm_calls_used / sandbox.simRun.max_llm_calls) * 100))
      : 100;

  const tabs: Array<{ id: SimDiagTab; label: string; icon: React.ReactNode }> = [
    { id: 'scenarios', label: 'Scenarios & Controls', icon: <Cpu className="h-3.5 w-3.5" /> },
    { id: 'heatmap', label: 'Heatmap vs Difficulty', icon: <BarChart3 className="h-3.5 w-3.5" /> },
    {
      id: 'report',
      label: `PASS/FAIL Report (${testReport.passed}/${testReport.total})`,
      icon: <ClipboardCheck className="h-3.5 w-3.5" />,
    },
    {
      id: 'outbox',
      label: `Email Outbox (${sandbox.emailOutbox.length})`,
      icon: <Mail className="h-3.5 w-3.5" />,
    },
    {
      id: 'personas',
      label: `Personas (${sandbox.members.length})`,
      icon: <Users className="h-3.5 w-3.5" />,
    },
    { id: 'api_keys', label: 'Encrypted API Key', icon: <KeyRound className="h-3.5 w-3.5" /> },
  ];

  const handleSaveKeySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingKey(true);
    try {
      await onSaveSettings({
        aiProvider,
        modelName,
        customBaseUrl,
        apiKey: plainApiKey,
      });
      setPlainApiKey('');
    } finally {
      setSavingKey(false);
    }
  };

  return (
    <div className="glass-panel relative rounded-3xl p-4 sm:p-6">
      <CornerTicks color="rgba(139, 92, 246, 0.35)" />

      {/* Animated Mission-Control Tab Bar */}
      <div className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto border-b border-[var(--border-subtle)] pb-4 sm:flex-wrap">
        {tabs.map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`relative inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                active
                  ? 'text-white'
                  : 'border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-violet-500/40 hover:text-[var(--text-primary)]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId="simDiagEditorTab"
                  transition={{
                    type: 'spring',
                    stiffness: 420,
                    damping: 32,
                    duration: capabilities.prefersReducedMotion ? 0 : undefined,
                  }}
                  className="absolute inset-0 -z-10 rounded-xl bg-gradient-to-r from-cyan-600 via-indigo-600 to-violet-600 shadow-[0_8px_20px_-8px_rgba(99,102,241,0.75)]"
                />
              )}
              {t.icon}
              {t.label}
            </button>
          );
        })}
      </div>

      {/* ================================================================== */}
      {/* TAB 1: ALL 8 SCENARIO PRESETS + COST CONTROLS + DELETE SANDBOX     */}
      {/* ================================================================== */}
      {activeTab === 'scenarios' && (
        <div className="mt-5 space-y-6">
          {/* Cost Controls & Virtual Clock Settings */}
          <div className="grid grid-cols-1 gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                LLM Cost Controls & Caching
              </p>
              <div className="mt-2 flex items-baseline justify-between font-mono text-xs tabular-nums">
                <span className="text-[var(--text-secondary)]">
                  Calls used: {sandbox.simRun.llm_calls_used} / {sandbox.simRun.max_llm_calls}
                </span>
                <span className="text-emerald-600 dark:text-emerald-400">
                  Cache hits: {sandbox.simRun.config.cacheHits ?? 0}
                </span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--bg-canvas)]">
                <div
                  className="h-full rounded-full bg-violet-500 transition-all"
                  style={{ width: `${budgetPct}%` }}
                />
              </div>
              <p className="mt-2 text-[11px] text-[var(--text-muted)]">
                Hybrid mode batches 5 bots into 1 call, caches repeated phases, and falls back deterministically at cap.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:col-span-5">
              <label className="block">
                <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  Tick (min)
                </span>
                <input
                  type="number"
                  min={5}
                  max={240}
                  value={tickMinutes}
                  onChange={(e) => setTickMinutes(Math.max(5, Number(e.target.value) || 15))}
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--text-primary)]"
                />
              </label>

              <label className="block">
                <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  max_llm_calls
                </span>
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={maxLlmCalls}
                  onChange={(e) => setMaxLlmCalls(Math.max(0, Number(e.target.value) || 0))}
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--text-primary)]"
                />
              </label>

              <label className="flex cursor-pointer flex-col justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2">
                <span className="text-[11px] font-semibold text-[var(--text-secondary)]">Batching</span>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={useBatching}
                    onChange={(e) => setUseBatching(e.target.checked)}
                    className="h-4 w-4 accent-violet-600"
                  />
                  <span className="text-xs text-[var(--text-primary)]">{useBatching ? 'On' : 'Off'}</span>
                </div>
              </label>

              <label className="flex cursor-pointer flex-col justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2">
                <span className="text-[11px] font-semibold text-[var(--text-secondary)]">Caching</span>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={useCaching}
                    onChange={(e) => setUseCaching(e.target.checked)}
                    className="h-4 w-4 accent-violet-600"
                  />
                  <span className="text-xs text-[var(--text-primary)]">{useCaching ? 'On' : 'Off'}</span>
                </div>
              </label>
            </div>

            <div className="flex flex-col justify-between gap-2 lg:col-span-3">
              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  onApplyScenario({
                    scenario: sandbox.simRun.scenario,
                    tickMinutes,
                    maxLlmCalls,
                    useBatching,
                    useCaching,
                  })
                }
                className="min-h-[38px] w-full rounded-xl border border-violet-500/40 bg-violet-500/12 px-3 py-2 text-xs font-semibold text-violet-600 hover:bg-violet-500/20 disabled:opacity-50 dark:text-violet-300"
              >
                Save Clock & Cost Controls
              </button>

              {!confirmDelete ? (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-500/18 disabled:opacity-50 dark:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete Sandbox
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={async () => {
                      await onDeleteSandbox();
                      setConfirmDelete(false);
                    }}
                    className="min-h-[38px] flex-1 rounded-xl bg-rose-600 px-2.5 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="min-h-[38px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs font-semibold text-[var(--text-secondary)]"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* All 8 Scenario Presets Grid */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                8 Scenario Presets
              </h3>
              <span className="text-xs text-[var(--text-muted)]">
                Click any scenario to load its classroom rules and start testing
              </span>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
              {SIM_SCENARIO_PRESETS.map((preset, idx) => {
                const isActive = sandbox.simRun.scenario === preset.id;
                return (
                  <div
                    key={preset.id}
                    className={`flex flex-col justify-between rounded-2xl border p-4 transition-colors ${
                      isActive
                        ? 'border-violet-500 bg-violet-500/10'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-violet-500/35'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                        <span className="font-mono font-semibold tabular-nums">
                          0{idx + 1} · {preset.focusTag}
                        </span>
                        <span className="font-mono tabular-nums">{preset.defaultTickMinutes}m/tick</span>
                      </div>
                      <h4 className="mt-1.5 text-sm font-bold text-[var(--text-primary)]">
                        {preset.name}
                      </h4>
                      <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {preset.subtitle}
                      </p>
                      <p className="mt-2 text-[11px] text-[var(--text-muted)]">
                        {preset.targetSystems}
                      </p>
                    </div>

                    <div className="mt-4 flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setTickMinutes(preset.defaultTickMinutes);
                          onApplyScenario({
                            scenario: preset.id,
                            tickMinutes: preset.defaultTickMinutes,
                            maxLlmCalls,
                            useBatching,
                            useCaching,
                            autoPlay: true,
                          });
                        }}
                        className={`inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                          isActive
                            ? 'bg-violet-600 text-white hover:bg-violet-500'
                            : 'border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:border-violet-500/40'
                        }`}
                      >
                        <Play className="h-3.5 w-3.5" />
                        {isActive ? 'Active · Run' : 'Launch Scenario'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* TAB 2: HEATMAP VS HIDDEN PAGE DIFFICULTY COMPARISON                */}
      {/* ================================================================== */}
      {activeTab === 'heatmap' && (
        <div className="mt-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                Observed Slide Confusion Heatmap vs. Hidden PDF Page Difficulty
              </h3>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Sample PDF: Lecture 08 — Distributed Consensus & ACID Transactions (Hidden Hotspots: Slides 4 & 6)
              </p>
            </div>
            {onOpenSamplePdf && (
              <button
                type="button"
                onClick={onOpenSamplePdf}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-violet-500/40"
              >
                <FileText className="h-3.5 w-3.5 text-violet-500" />
                Open Sample PDF in Reader
              </button>
            )}
          </div>

          {/* Quantitative Accuracy KPI Row */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <p className="text-xs text-[var(--text-muted)]">Pearson Correlation (r)</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                {heatmapComparison.pearsonR !== null ? heatmapComparison.pearsonR.toFixed(2) : '—'}
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                Target ≥ 0.65 alignment
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <p className="text-xs text-[var(--text-muted)]">Top-2 Hotspot Match</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {heatmapComparison.topHotspotMatchPct}%
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                Slides 4 & 6 detection
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <p className="text-xs text-[var(--text-muted)]">Mean Absolute Error</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                {heatmapComparison.meanAbsError} pts
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                Avg |Observed − Hidden|
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <p className="text-xs text-[var(--text-muted)]">Page Telemetry Rows</p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                {heatmapComparison.totalObservations}
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                From bot PDF reads
              </p>
            </div>
          </div>

          {/* Side-by-Side Per-Slide Bars */}
          <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-violet-500" />
                Hidden Ground-Truth Difficulty (0–100)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" />
                Observed Bot Confusion Score (0–100)
              </span>
            </div>

            <div className="space-y-3 pt-1">
              {heatmapComparison.rows.map((row) => (
                <div
                  key={row.pageNumber}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[var(--text-primary)]">
                      {row.slideTitle}
                      {row.isHiddenHotspot ? ' · Hidden Hotspot' : ''}
                    </span>
                    <span className="font-mono tabular-nums text-[var(--text-muted)]">
                      Readers: {row.uniqueReaders} · Stuck: {row.flaggedCount} · Avg: {row.avgSeconds}s
                    </span>
                  </div>

                  <div className="mt-2 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <span className="w-16 text-[11px] text-[var(--text-muted)]">Hidden</span>
                      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[var(--bg-surface)]">
                        <div
                          className="h-full rounded-full bg-violet-500"
                          style={{ width: `${row.hiddenDifficulty}%` }}
                        />
                      </div>
                      <span className="w-9 text-right font-mono text-xs font-semibold tabular-nums text-[var(--text-primary)]">
                        {row.hiddenDifficulty}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="w-16 text-[11px] text-[var(--text-muted)]">Observed</span>
                      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[var(--bg-surface)]">
                        <div
                          className={`h-full rounded-full transition-all ${
                            row.observedConfusion >= 65
                              ? 'bg-rose-500'
                              : row.observedConfusion >= 35
                                ? 'bg-amber-500'
                                : 'bg-emerald-500'
                          }`}
                          style={{ width: `${row.observedConfusion}%` }}
                        />
                      </div>
                      <span className="w-9 text-right font-mono text-xs font-semibold tabular-nums text-[var(--text-primary)]">
                        {row.observedConfusion}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* TAB 3: AUTOMATED PASS / FAIL TEST REPORT                           */}
      {/* ================================================================== */}
      {activeTab === 'report' && (
        <div className="mt-5 space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/8 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                Verified PASS
              </div>
              <p className="mt-1 font-mono text-3xl font-bold tabular-nums text-[var(--text-primary)]">
                {testReport.passed} / {testReport.total}
              </p>
            </div>

            <div className="rounded-2xl border border-rose-500/30 bg-rose-500/8 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-rose-600 dark:text-rose-400">
                <XCircle className="h-4 w-4" />
                Security / Logic FAIL
              </div>
              <p className="mt-1 font-mono text-3xl font-bold tabular-nums text-[var(--text-primary)]">
                {testReport.failed}
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)]">
                <Clock className="h-4 w-4" />
                Pending Verification
              </div>
              <p className="mt-1 font-mono text-3xl font-bold tabular-nums text-[var(--text-primary)]">
                {testReport.pending}
              </p>
            </div>
          </div>

          <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            {testReport.checks.map((check) => (
              <div
                key={check.id}
                className="flex flex-col justify-between gap-2 p-4 sm:flex-row sm:items-center"
              >
                <div>
                  <p className="text-[11px] font-medium text-[var(--text-muted)]">
                    {check.category} · Evidence count: <span className="font-mono tabular-nums">{check.evidenceCount}</span>
                  </p>
                  <p className="mt-0.5 text-sm font-bold text-[var(--text-primary)]">
                    {check.title}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{check.summary}</p>
                </div>

                <div className="flex shrink-0 items-center gap-1.5 font-mono text-xs font-bold">
                  {check.status === 'PASS' ? (
                    <motion.span
                      key={`${check.id}-pass`}
                      initial={capabilities.prefersReducedMotion ? false : { scale: 0.72, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ type: 'spring', stiffness: 460, damping: 22 }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-1 text-emerald-600 dark:text-emerald-400"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      PASS
                    </motion.span>
                  ) : check.status === 'FAIL' ? (
                    <motion.span
                      key={`${check.id}-fail`}
                      initial={capabilities.prefersReducedMotion ? false : { scale: 0.72, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ type: 'spring', stiffness: 460, damping: 22 }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/35 bg-rose-500/12 px-2.5 py-1 text-rose-600 dark:text-rose-400"
                    >
                      <XCircle className="h-4 w-4" />
                      FAIL
                    </motion.span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[var(--text-muted)]">
                      <AlertTriangle className="h-4 w-4" />
                      PENDING
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* TAB 4: EMAIL OUTBOX VIEWER (ZERO EXTERNAL SPEND)                   */}
      {/* ================================================================== */}
      {activeTab === 'outbox' && (
        <div className="mt-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                Simulated Email Outbox
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Every simulated deadline reminder, attendance warning, and file alert is captured here with 0 external sends.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'deadline', label: 'Deadline' },
                  { id: 'attendance_warning', label: 'Attendance' },
                  { id: 'file_alert', label: 'File Alert' },
                  { id: 'nudge', label: 'Nudge' },
                ] as Array<{ id: 'all' | EmailOutboxKind; label: string }>
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setOutboxFilter(f.id)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                    outboxFilter === f.id
                      ? 'bg-violet-600 text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredEmails.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] p-8 text-center">
              <Mail className="mx-auto h-6 w-6 text-[var(--text-muted)]" />
              <p className="mt-2 text-xs font-semibold text-[var(--text-primary)]">
                No captured emails match this filter yet
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Run Deadline Crunch or Attendance Crisis to trigger virtual-clock p_now email captures.
              </p>
            </div>
          ) : (
            <VirtualScrollList
              items={filteredEmails}
              estimateRowHeight={76}
              virtualizeThreshold={30}
              className="max-h-[540px] divide-y divide-[var(--border-subtle)] overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
              aria-label="Simulated email outbox list"
              getKey={(mail) => mail.email_id}
              renderRow={(mail) => {
                const isExpanded = expandedEmailId === mail.email_id;
                return (
                  <div className="p-4">
                    <button
                      type="button"
                      onClick={() => setExpandedEmailId(isExpanded ? null : mail.email_id)}
                      className="flex w-full flex-col justify-between gap-1 text-left sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                          {mail.subject}
                        </p>
                        <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                          To: <span className="font-mono">{mail.recipient_email}</span> · Kind: {mail.kind.replace(/_/g, ' ')}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                        {mail.status === 'captured' ? 'Captured (0 Spend)' : 'Sent'}
                      </span>
                    </button>

                    {isExpanded && (
                      <div className="mt-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {mail.body}
                      </div>
                    )}
                  </div>
                );
              }}
            />
          )}
        </div>
      )}

      {/* ================================================================== */}
      {/* TAB 5: PERSONAS & 14-MEMBER SANDBOX ROSTER                         */}
      {/* ================================================================== */}
      {activeTab === 'personas' && (
        <div className="mt-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                Sandbox Roster: 1 Teacher + 1 CR Bot + 12 Student Bots
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Click any bot persona to highlight their desk in the 3D classroom and filter the Live Event Feed.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {/* Teacher Owner Card */}
            {sandbox.members
              .filter((m) => m.role === 'teacher')
              .map((teacher) => (
                <div
                  key={teacher.member_id}
                  className="rounded-2xl border border-violet-500/35 bg-violet-500/8 p-4"
                >
                  <p className="text-xs font-semibold text-violet-600 dark:text-violet-300">
                    Teacher · Front Lectern · Real Owner Account
                  </p>
                  <p className="mt-1 text-sm font-bold text-[var(--text-primary)]">
                    {teacher.full_name}
                  </p>
                  <p className="mt-0.5 truncate font-mono text-xs text-[var(--text-muted)]">
                    {teacher.email}
                  </p>
                </div>
              ))}

            {/* 13 Bot Personas */}
            {sandbox.personas.map((persona) => {
              const member = memberById.get(persona.member_id);
              if (!member) return null;
              const isSelected = selectedMemberId === persona.member_id;
              return (
                <button
                  key={persona.persona_id}
                  type="button"
                  onClick={() => onSelectMember(isSelected ? null : persona.member_id)}
                  className={`rounded-2xl border p-4 text-left transition-colors ${
                    isSelected
                      ? 'border-violet-500 bg-violet-500/12'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-violet-500/35'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: persona.traits.colorHex }}
                      />
                      <span className="truncate text-sm font-bold text-[var(--text-primary)]">
                        {member.full_name}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-[var(--text-muted)]">
                      {persona.traits.role === 'monitor' ? 'CR Desk' : `Desk ${persona.traits.deskIndex}`}
                    </span>
                  </div>

                  <p className="mt-1 text-xs font-medium text-[var(--text-secondary)]">
                    {persona.persona_type} · {member.student_roll ?? 'Bot'}
                    {persona.traits.probingRls ? ' · RLS Prober' : ''}
                  </p>

                  <div className="mt-2.5 grid grid-cols-3 gap-2 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                    <span>Comp {Math.round(persona.traits.comprehension * 100)}%</span>
                    <span>Attend {Math.round(persona.traits.attendanceProb * 100)}%</span>
                    <span>Dilig {Math.round(persona.traits.diligence * 100)}%</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* TAB 6: WRITE-ONLY ENCRYPTED API KEY SETTINGS                       */}
      {/* ================================================================== */}
      {activeTab === 'api_keys' && (
        <form onSubmit={handleSaveKeySubmit} className="mt-5 max-w-2xl space-y-4">
          <div className="flex items-start gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
            <div>
              <p className="text-sm font-bold text-[var(--text-primary)]">
                Write-Only pgcrypto Encrypted Storage
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                API keys are encrypted server-side inside PostgreSQL and can never be read back by the browser. Leave the key blank to run purely on zero-cost deterministic personas.
              </p>
              <p className="mt-1.5 font-mono text-xs text-[var(--text-muted)]">
                Status:{' '}
                <span
                  className={
                    settings.has_api_key
                      ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                      : 'text-[var(--text-secondary)]'
                  }
                >
                  {settings.has_api_key ? 'Encrypted key stored' : 'No key stored (Deterministic fallback active)'}
                </span>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">AI Provider</span>
              <select
                value={aiProvider}
                onChange={(e) => {
                  const next = e.target.value as SimProvider;
                  setAiProvider(next);
                  setModelName(PROVIDER_DEFAULTS[next].defaultModel);
                }}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 text-xs text-[var(--text-primary)]"
              >
                {(Object.keys(PROVIDER_DEFAULTS) as SimProvider[]).map((p) => (
                  <option key={p} value={p}>
                    {PROVIDER_DEFAULTS[p].label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">Model Name</span>
              <input
                type="text"
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
                placeholder="gemini-2.5-flash"
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 font-mono text-xs text-[var(--text-primary)]"
              />
            </label>
          </div>

          {aiProvider === 'custom' && (
            <label className="block">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                Custom OpenAI-Compatible Base URL (HTTPS)
              </span>
              <input
                type="url"
                value={customBaseUrl}
                onChange={(e) => setCustomBaseUrl(e.target.value)}
                placeholder="https://api.bluesminds.com/v1"
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 font-mono text-xs text-[var(--text-primary)]"
              />
            </label>
          )}

          <label className="block">
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              API Key (Write-Only — Leave empty to keep existing key)
            </span>
            <input
              type="password"
              autoComplete="off"
              value={plainApiKey}
              onChange={(e) => setPlainApiKey(e.target.value)}
              placeholder={settings.has_api_key ? '•••••••••••••••• (stored encrypted)' : 'Paste provider API key…'}
              className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 font-mono text-xs text-[var(--text-primary)]"
            />
          </label>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={savingKey}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
            >
              <KeyRound className="h-3.5 w-3.5" />
              {savingKey ? 'Encrypting & Saving…' : 'Save Encrypted Settings'}
            </button>

            {settings.has_api_key && (
              <button
                type="button"
                disabled={savingKey}
                onClick={async () => {
                  setSavingKey(true);
                  try {
                    await onSaveSettings({
                      aiProvider,
                      modelName,
                      customBaseUrl,
                      apiKey: '',
                      clearKey: true,
                    });
                  } finally {
                    setSavingKey(false);
                  }
                }}
                className="min-h-[40px] rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-500/18 dark:text-rose-400"
              >
                Clear Stored Key
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
