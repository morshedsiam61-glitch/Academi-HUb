import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  CheckCircle2,
  Clock,
  Cpu,
  FlaskConical,
  KeyRound,
  LayoutGrid,
  Loader2,
  Lock,
  Mail,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  SkipForward,
  SlidersHorizontal,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { useToast } from '../context/ToastContext';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  createSandboxClass,
  deleteSandboxClass,
  fetchActiveSandbox,
  fetchSimSettings,
  runSandboxTick,
  saveSimSettings,
  updateSandboxScenario,
} from '../services/simulationService';
import {
  computeHeatmapDifficultyComparison,
  computeSimulationTestReport,
  SIM_SCENARIO_PRESETS,
} from '../utils/simScenarios';
import { WebGLErrorBoundary } from '../components/three/WebGLErrorBoundary';
import { SimClassroom2DFallback } from '../components/simulation/SimClassroom2DFallback';
import { SimLiveEventFeed } from '../components/simulation/SimLiveEventFeed';
import {
  SimDiagnosticsTabs,
  type SimDiagTab,
} from '../components/simulation/SimDiagnosticsTabs';
import { PageHeader } from '../components/ui/PageHeader';
import { PageErrorState, PageSkeleton } from '../components/ui/PageStates';
import { CornerTicks } from '../components/dashboard/DashboardWidgets';
import type {
  SimCameraMode,
  SimProvider,
  SimSandboxState,
  SimScenarioId,
  SimSettingsPublic,
} from '../types/academic';

const SimClassroom3D = lazy(() => import('../components/simulation/SimClassroom3D'));

export interface SimulationLabPageProps {
  onOpenSamplePdf?: (fileId: string, pageNumber: number) => void;
}

const DEFAULT_SETTINGS: SimSettingsPublic = {
  ai_provider: 'gemini',
  model_name: 'gemini-2.5-flash',
  custom_base_url: null,
  has_api_key: false,
  updated_at: null,
};

export function SimulationLabPage({ onOpenSamplePdf }: SimulationLabPageProps) {
  const { user, activeMembership, isPreviewMode, memberships, selectClassroom } = useAuth();
  const { theme, canRender3D, enable3DPreference, capabilities } = usePreferences();
  const { showToast } = useToast();
  const pushToast = useCallback(
    (variant: 'success' | 'error' | 'info' | 'warning', title: string) => {
      showToast({ variant, title });
    },
    [showToast],
  );

  const isTeacher = activeMembership?.member.role === 'teacher' || memberships.some((m) => m.member.role === 'teacher');

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sandbox, setSandbox] = useState<SimSandboxState | null>(null);
  const [settings, setSettings] = useState<SimSettingsPublic>(DEFAULT_SETTINGS);
  const [requestedDiagTab, setRequestedDiagTab] = useState<{
    tab: SimDiagTab;
    nonce: number;
  } | null>(null);

  // Zero-state creation controls
  const [initialScenario, setInitialScenario] = useState<SimScenarioId>('full_week');
  const [initialMaxLlmCalls, setInitialMaxLlmCalls] = useState<number>(30);
  const [initialTickMinutes, setInitialTickMinutes] = useState<number>(45);
  const [initialBatching, setInitialBatching] = useState<boolean>(true);
  const [initialCaching, setInitialCaching] = useState<boolean>(true);
  const [creatingSandbox, setCreatingSandbox] = useState(false);

  // Quick zero-state encrypted key setup
  const [setupProvider, setSetupProvider] = useState<SimProvider>('gemini');
  const [setupModel, setSetupModel] = useState<string>('gemini-2.5-flash');
  const [setupBaseUrl, setSetupBaseUrl] = useState<string>('');
  const [setupApiKey, setSetupApiKey] = useState<string>('');
  const [savingSetupKey, setSavingSetupKey] = useState(false);

  // Live playback & 3D stage controls
  const [isPlaying, setIsPlaying] = useState(false);
  const [isTickRunning, setIsTickRunning] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [cameraMode, setCameraMode] = useState<SimCameraMode>('overview');
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [force2D, setForce2D] = useState(false);

  const tickInFlightRef = useRef(false);
  const sandboxRef = useRef<SimSandboxState | null>(null);
  sandboxRef.current = sandbox;

  const loadLab = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [loadedSettings, loadedSandbox] = await Promise.all([
        fetchSimSettings(isPreviewMode),
        fetchActiveSandbox(user, isPreviewMode),
      ]);
      setSettings(loadedSettings);
      setSetupProvider(loadedSettings.ai_provider);
      setSetupModel(loadedSettings.model_name);
      setSetupBaseUrl(loadedSettings.custom_base_url ?? '');
      setSandbox(loadedSandbox);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Could not load Simulation Lab state.';
      setLoadError(message);
      pushToast('error', message);
    } finally {
      setLoading(false);
    }
  }, [user, isPreviewMode, pushToast]);

  useEffect(() => {
    void loadLab();
  }, [loadLab]);

  // Supabase Realtime subscription when connected to a live Supabase sandbox
  useEffect(() => {
    if (!sandbox || sandbox.isLocalEngine || !isSupabaseConfigured || !supabase || !user) return;
    const client = supabase;
    const runId = sandbox.simRun.run_id;
    const classId = sandbox.classroom.class_id;

    let refreshTimer: number | null = null;
    const scheduleRefresh = () => {
      if (refreshTimer) window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(async () => {
        if (tickInFlightRef.current) return;
        const fresh = await fetchActiveSandbox(user, false);
        if (fresh) setSandbox(fresh);
      }, 350);
    };

    const channel = client
      .channel(`sim-lab-${runId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'sim_events', filter: `run_id=eq.${runId}` },
        scheduleRefresh,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'sim_runs', filter: `run_id=eq.${runId}` },
        scheduleRefresh,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'email_outbox', filter: `class_id=eq.${classId}` },
        scheduleRefresh,
      )
      .subscribe();

    return () => {
      if (refreshTimer) window.clearTimeout(refreshTimer);
      void client.removeChannel(channel);
    };
  }, [sandbox?.simRun.run_id, sandbox?.classroom.class_id, sandbox?.isLocalEngine, user]);

  // Single tick executor with overlap protection
  const handleStepTick = useCallback(async () => {
    const current = sandboxRef.current;
    if (!user || !current || tickInFlightRef.current) return;
    tickInFlightRef.current = true;
    setIsTickRunning(true);
    try {
      const updated = await runSandboxTick(user, current);
      setSandbox(updated);
    } catch (err) {
      setIsPlaying(false);
      pushToast('error', err instanceof Error ? err.message : 'Simulation tick failed.');
    } finally {
      tickInFlightRef.current = false;
      setIsTickRunning(false);
    }
  }, [user, pushToast]);

  // Continuous Play loop paced by speed multiplier (0.5x, 1x, 2x, 4x)
  useEffect(() => {
    if (!isPlaying || !sandbox) return;
    const intervalMs =
      speed >= 4 ? 850 : speed >= 2 ? 1400 : speed <= 0.5 ? 4200 : 2400;

    const timer = window.setInterval(() => {
      void handleStepTick();
    }, intervalMs);

    return () => {
      window.clearInterval(timer);
    };
  }, [isPlaying, speed, sandbox?.simRun.run_id, handleStepTick]);

  const handleSaveSettings = useCallback(
    async (params: {
      aiProvider: SimProvider;
      modelName: string;
      customBaseUrl: string;
      apiKey: string;
      clearKey?: boolean;
    }) => {
      try {
        const res = await saveSimSettings(isPreviewMode, params);
        setSettings(res.settings);
        pushToast(
          'success',
          params.clearKey
            ? 'Stored API key cleared — deterministic fallback active.'
            : res.viaEdgeFunction
              ? 'Provider settings & encrypted API key saved via pgcrypto.'
              : 'Provider settings saved locally (deploy sim-lab Edge Function for pgcrypto encryption).',
        );
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Failed to save API settings.');
      }
    },
    [isPreviewMode, pushToast],
  );

  const handleCreateSandbox = async () => {
    if (!user) return;
    setCreatingSandbox(true);
    try {
      const created = await createSandboxClass(user, isPreviewMode, {
        scenario: initialScenario,
        maxLlmCalls: initialMaxLlmCalls,
        tickMinutes: initialTickMinutes,
        useBatching: initialBatching,
        useCaching: initialCaching,
      });
      setSandbox(created);
      setSelectedMemberId(null);
      pushToast(
        'success',
        created.isLocalEngine
          ? 'Sandbox created with 1 Teacher + 1 CR + 12 Student Bots (Local Engine).'
          : 'Sandbox created in Supabase with 13 real Auth bot accounts & 8-page sample PDF!',
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not create sandbox class.');
    } finally {
      setCreatingSandbox(false);
    }
  };

  const handleApplyScenario = async (params: {
    scenario: SimScenarioId;
    tickMinutes: number;
    maxLlmCalls: number;
    useBatching: boolean;
    useCaching: boolean;
    autoPlay?: boolean;
  }) => {
    if (!sandbox) return;
    setIsUpdating(true);
    try {
      const updated = await updateSandboxScenario(sandbox, {
        scenario: params.scenario,
        status: params.autoPlay ? 'running' : sandbox.simRun.status,
        tickMinutes: params.tickMinutes,
        maxLlmCalls: params.maxLlmCalls,
        useBatching: params.useBatching,
        useCaching: params.useCaching,
      });
      setSandbox(updated);
      pushToast('success', `Scenario configured: ${params.scenario.replace(/_/g, ' ')}.`);
      if (params.autoPlay) {
        setIsPlaying(true);
        void handleStepTick();
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not update scenario.');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDeleteSandbox = async () => {
    if (!sandbox) return;
    setIsPlaying(false);
    setIsUpdating(true);
    try {
      const res = await deleteSandboxClass(sandbox);
      setSandbox(null);
      setSelectedMemberId(null);
      pushToast(
        'success',
        `Sandbox class deleted cleanly (${res.deletedBots} bot account(s) & Storage files purged).`,
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to delete sandbox.');
    } finally {
      setIsUpdating(false);
    }
  };

  const heatmapComparison = useMemo(() => {
    if (!sandbox) {
      return computeHeatmapDifficultyComparison({
        fileId: null,
        members: [],
        analytics: [],
        hiddenPageDifficulty: [],
      });
    }
    return computeHeatmapDifficultyComparison({
      fileId: sandbox.sampleFile?.file_id ?? sandbox.simRun.config.sampleFileId,
      members: sandbox.members,
      analytics: sandbox.fileAnalytics,
      hiddenPageDifficulty: sandbox.simRun.config.hiddenPageDifficulty ?? [],
    });
  }, [sandbox]);

  const testReport = useMemo(() => {
    if (!sandbox) {
      return computeSimulationTestReport({
        events: [],
        emailOutbox: [],
        heatmapComparison,
        botCount: 0,
      });
    }
    return computeSimulationTestReport({
      events: sandbox.events,
      emailOutbox: sandbox.emailOutbox,
      heatmapComparison,
      botCount: sandbox.personas.length,
    });
  }, [sandbox, heatmapComparison]);

  const shouldUse3D =
    canRender3D &&
    !capabilities.isMobileViewport &&
    !capabilities.isLowDataMode &&
    !force2D;

  if (!isTeacher) {
    return (
      <div className="glass-panel rounded-3xl p-10 text-center">
        <Lock className="mx-auto h-8 w-8 text-[var(--text-muted)]" />
        <h1 className="mt-3 text-lg font-bold text-[var(--text-primary)]">
          Teacher & Owner Access Only
        </h1>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-[var(--text-secondary)]">
          The Simulation Lab is restricted to verified classroom teachers and sandbox owners through PostgreSQL RLS policies.
        </p>
      </div>
    );
  }

  if (loading) {
    return <PageSkeleton variant="simulation" />;
  }

  if (loadError && !sandbox) {
    return (
      <PageErrorState
        title="Could not sync Simulation Lab"
        message="We ran into trouble loading your sandbox state right now. Please try syncing again."
        onRetry={() => void loadLab()}
      />
    );
  }

  // ==========================================================================
  // ZERO-STATE: CREATE SANDBOX CLASS + OPTIONAL ENCRYPTED API KEY SETUP
  // ==========================================================================
  if (!sandbox) {
    return (
      <div className="space-y-6">
        <PageHeader
          variant="simulation_lab"
          monoLabel="// simulation lab"
          title="Simulation"
          accentWord="Mission Control"
          description="Provision an isolated sandbox class with 1 Teacher (you), 1 CR bot, and 12 Student bots across 8 scenarios and live 3D playback."
          figCaption="fig. 08 · simulation lab"
          meta={
            <span className="font-mono text-[11px] text-[var(--text-muted)]">
              · Real Auth Bots · True PostgreSQL RLS Verification
            </span>
          }
        />

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Left: Sandbox Creation Form */}
          <div className="glass-panel relative rounded-3xl p-4 sm:p-6 xl:col-span-7">
            <CornerTicks color="rgba(34, 211, 238, 0.35)" />
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-violet-500/15 text-violet-600 dark:text-violet-400">
                <FlaskConical className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-[var(--text-primary)]">
                  Create Sandbox Class
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Provisions 13 real Supabase Auth bot accounts (1 CR + 12 Student personas), uploads the 8-page Distributed Consensus sample PDF with hidden page difficulties, and captures all emails to Email Outbox.
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
                  Starting Scenario Preset (All 8 available anytime)
                </span>
                <select
                  value={initialScenario}
                  onChange={(e) => {
                    const id = e.target.value as SimScenarioId;
                    setInitialScenario(id);
                    const preset = SIM_SCENARIO_PRESETS.find((p) => p.id === id);
                    if (preset) setInitialTickMinutes(preset.defaultTickMinutes);
                  }}
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 text-xs font-semibold text-[var(--text-primary)]"
                >
                  {SIM_SCENARIO_PRESETS.map((p, idx) => (
                    <option key={p.id} value={p.id}>
                      0{idx + 1}. {p.name} — {p.focusTag}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
                  Virtual Clock Step (tick_minutes)
                </span>
                <input
                  type="number"
                  min={5}
                  max={240}
                  value={initialTickMinutes}
                  onChange={(e) => setInitialTickMinutes(Math.max(5, Number(e.target.value) || 30))}
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 font-mono text-xs text-[var(--text-primary)]"
                />
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
                  LLM Call Budget Cap (max_llm_calls)
                </span>
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={initialMaxLlmCalls}
                  onChange={(e) => setInitialMaxLlmCalls(Math.max(0, Number(e.target.value) || 0))}
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 font-mono text-xs text-[var(--text-primary)]"
                />
              </label>

              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5">
                <input
                  type="checkbox"
                  checked={initialBatching}
                  onChange={(e) => setInitialBatching(e.target.checked)}
                  className="h-4 w-4 accent-violet-600"
                />
                <div>
                  <p className="text-xs font-semibold text-[var(--text-primary)]">Prompt Batching</p>
                  <p className="text-[11px] text-[var(--text-muted)]">5 bots per single LLM call</p>
                </div>
              </label>

              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5">
                <input
                  type="checkbox"
                  checked={initialCaching}
                  onChange={(e) => setInitialCaching(e.target.checked)}
                  className="h-4 w-4 accent-violet-600"
                />
                <div>
                  <p className="text-xs font-semibold text-[var(--text-primary)]">Decision Caching</p>
                  <p className="text-[11px] text-[var(--text-muted)]">Reuse cached scenario phases</p>
                </div>
              </label>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-5">
              <div className="text-xs text-[var(--text-muted)]">
                Roster: <span className="font-semibold text-[var(--text-primary)]">1 Teacher · 1 CR · 12 Student Bots</span>
              </div>
              <button
                type="button"
                disabled={creatingSandbox}
                onClick={handleCreateSandbox}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-60"
              >
                {creatingSandbox ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                {creatingSandbox ? 'Provisioning 13 Auth Bots…' : 'Create Sandbox Class'}
              </button>
            </div>
          </div>

          {/* Right: Optional Write-Only Encrypted API Key Card */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSavingSetupKey(true);
              try {
                await handleSaveSettings({
                  aiProvider: setupProvider,
                  modelName: setupModel,
                  customBaseUrl: setupBaseUrl,
                  apiKey: setupApiKey,
                });
                setSetupApiKey('');
              } finally {
                setSavingSetupKey(false);
              }
            }}
            className="glass-panel rounded-3xl p-4 sm:p-6 xl:col-span-5"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  Encrypted API Key Settings (Optional)
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  Write-only pgcrypto storage. Skip to use zero-cost deterministic bot personas.
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              <label className="block">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">Provider</span>
                <select
                  value={setupProvider}
                  onChange={(e) => {
                    const p = e.target.value as SimProvider;
                    setSetupProvider(p);
                    setSetupModel(
                      p === 'gemini'
                        ? 'gemini-2.5-flash'
                        : p === 'openai'
                          ? 'gpt-4o-mini'
                          : p === 'anthropic'
                            ? 'claude-3-5-haiku-latest'
                            : 'deepseek-v4.1-flash-uncen',
                    );
                  }}
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)]"
                >
                  <option value="gemini">Google Gemini</option>
                  <option value="openai">OpenAI</option>
                  <option value="anthropic">Anthropic Claude</option>
                  <option value="custom">Custom OpenAI-Compatible (BluesMinds / DeepSeek)</option>
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">Model</span>
                <input
                  type="text"
                  value={setupModel}
                  onChange={(e) => setSetupModel(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--text-primary)]"
                />
              </label>

              {setupProvider === 'custom' && (
                <label className="block">
                  <span className="text-xs font-semibold text-[var(--text-secondary)]">
                    HTTPS Base URL
                  </span>
                  <input
                    type="url"
                    value={setupBaseUrl}
                    onChange={(e) => setSetupBaseUrl(e.target.value)}
                    placeholder="https://api.bluesminds.com/v1"
                    className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--text-primary)]"
                  />
                </label>
              )}

              <label className="block">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">
                  API Key (Never returned to browser)
                </span>
                <input
                  type="password"
                  autoComplete="off"
                  value={setupApiKey}
                  onChange={(e) => setSetupApiKey(e.target.value)}
                  placeholder={settings.has_api_key ? '•••••••••••• (encrypted key saved)' : 'Optional key…'}
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--text-primary)]"
                />
              </label>

              <button
                type="submit"
                disabled={savingSetupKey}
                className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-violet-500/40 disabled:opacity-50"
              >
                <KeyRound className="h-3.5 w-3.5 text-violet-500" />
                {savingSetupKey ? 'Encrypting…' : settings.has_api_key ? 'Update Encrypted Key' : 'Save Encrypted Key'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // ==========================================================================
  // ACTIVE SANDBOX WORKSPACE (3D Classroom + Live Feed Split, Tabs Below)
  // ==========================================================================
  const activePreset = SIM_SCENARIO_PRESETS.find((p) => p.id === sandbox.simRun.scenario);
  const virtualNowDate = new Date(sandbox.simRun.virtual_now);
  const virtualClockStr = Number.isNaN(virtualNowDate.getTime())
    ? sandbox.simRun.virtual_now
    : virtualNowDate.toLocaleString(undefined, {
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
  const totalTicks = sandbox.simRun.config.tickCount ?? 0;
  const targetTicks = activePreset?.recommendedTicks ?? 24;
  const scrubProgressPct = Math.min(100, Math.round((totalTicks / Math.max(1, targetTicks)) * 100));
  const llmBudgetPct =
    sandbox.simRun.max_llm_calls > 0
      ? Math.min(
          100,
          Math.round((sandbox.simRun.llm_calls_used / sandbox.simRun.max_llm_calls) * 100),
        )
      : 0;

  const jumpToDiagnosticsTab = (tab: SimDiagTab) => {
    setRequestedDiagTab({ tab, nonce: Date.now() });
    const el = document.getElementById('sim-diagnostics');
    el?.scrollIntoView({
      behavior: capabilities.prefersReducedMotion ? 'auto' : 'smooth',
      block: 'start',
    });
  };

  return (
    <div className="space-y-5">
      {/* Illustrated Mission-Control Page Header (Cyan-to-Violet Accent) */}
      <PageHeader
        variant="simulation_lab"
        monoLabel="// simulation lab"
        title="Simulation"
        accentWord="Mission Control"
        description={`Active Scenario: ${activePreset?.name ?? sandbox.simRun.scenario} · PASS/FAIL ${testReport.passed}/${testReport.total} passed · ${sandbox.emailOutbox.length} captured emails (0 external sends).`}
        figCaption="fig. 08 · simulation lab"
        meta={
          <span className="font-mono text-[11px] text-[var(--text-muted)]">
            · {sandbox.classroom.course_code} ·{' '}
            {sandbox.isLocalEngine ? 'Local Engine' : 'Live Supabase Auth + RLS'}
          </span>
        }
        actions={
          <>
            {canRender3D && !capabilities.isMobileViewport && !capabilities.isLowDataMode && (
              <button
                type="button"
                onClick={() => setForce2D((v) => !v)}
                className="btn-tactile inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-cyan-500/35 bg-[var(--bg-canvas)]/80 px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-violet-400"
              >
                {force2D ? (
                  <Box className="h-3.5 w-3.5 text-cyan-400" />
                ) : (
                  <LayoutGrid className="h-3.5 w-3.5 text-violet-400" />
                )}
                <span>{force2D ? 'Switch to 3D Stage' : '2D Floorplan'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void loadLab()}
              className="btn-tactile inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 px-4 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:border-cyan-500/45 hover:text-[var(--text-primary)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Sync</span>
            </button>
          </>
        }
      />

      {/* Top Mission-Control Settings Strip (Provider · Model · Encrypted Key Status) */}
      <div className="glass-panel relative flex flex-col gap-3 rounded-2xl border border-indigo-500/25 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-mono font-bold text-cyan-600 dark:text-cyan-300">
            <Cpu className="h-3.5 w-3.5" />
            <span className="uppercase">{settings.ai_provider}</span>
          </span>
          <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
          <span className="font-mono text-[var(--text-secondary)]">
            model: <strong className="text-[var(--text-primary)]">{settings.model_name}</strong>
          </span>
          <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
          {settings.has_api_key ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Encrypted Key Saved</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
              <KeyRound className="h-3 w-3 text-[var(--text-muted)]" />
              <span>Deterministic Mode</span>
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => jumpToDiagnosticsTab('api_keys')}
          className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 self-start rounded-full border border-violet-500/35 bg-violet-500/10 px-3.5 text-xs font-semibold text-violet-700 transition-colors hover:bg-violet-500/20 dark:text-violet-300 sm:self-auto"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>API Key Settings</span>
        </button>
      </div>

      {/* 4-Card Mission KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="glass-panel rounded-2xl p-3.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--text-muted)]">
            <span>Virtual Clock</span>
            <Clock className="h-3.5 w-3.5 text-cyan-500" />
          </div>
          <p className="mt-1 truncate font-mono text-base font-extrabold tabular-nums text-[var(--text-primary)]">
            {virtualClockStr}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)]">
            +{sandbox.simRun.tick_minutes}m / tick
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-3.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--text-muted)]">
            <span>Simulation Ticks</span>
            <FlaskConical className="h-3.5 w-3.5 text-violet-500" />
          </div>
          <p className="mt-1 font-mono text-base font-extrabold tabular-nums text-[var(--text-primary)]">
            {totalTicks} <span className="text-xs font-medium text-[var(--text-muted)]">ticks</span>
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)]">
            {sandbox.events.length} events logged
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-3.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--text-muted)]">
            <span>LLM Call Budget</span>
            <Cpu className="h-3.5 w-3.5 text-indigo-500" />
          </div>
          <p className="mt-1 font-mono text-base font-extrabold tabular-nums text-[var(--text-primary)]">
            {sandbox.simRun.llm_calls_used} / {sandbox.simRun.max_llm_calls}
          </p>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-muted)]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-violet-500 transition-all"
              style={{ width: `${llmBudgetPct}%` }}
            />
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-3.5">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--text-muted)]">
            <span>Checks & Outbox</span>
            <Mail className="h-3.5 w-3.5 text-emerald-500" />
          </div>
          <p className="mt-1 font-mono text-base font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
            {testReport.passed}/{testReport.total} PASS
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)]">
            {sandbox.emailOutbox.length} emails captured
          </p>
        </div>
      </div>

      {sandbox.backendNotice && (
        <div className="flex items-center gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-700 dark:text-amber-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{sandbox.backendNotice}</span>
        </div>
      )}

      {/* TOP SPLIT: 3D Simulation Classroom (~65%) + Live Event Feed (~35%) */}
      <div className="grid grid-cols-1 items-stretch gap-5 xl:grid-cols-12">
        <div className="xl:col-span-8">
          {(() => {
            const fallbackReason = capabilities.isLowDataMode
              ? 'Low-Data Mode'
              : !enable3DPreference
                ? '3D Disabled'
                : !capabilities.webglSupported
                  ? 'WebGL Unavailable'
                  : capabilities.isMobileViewport
                    ? 'Mobile View'
                    : '2D Mode';
            const sim2DFallback = (
              <SimClassroom2DFallback
                members={sandbox.members}
                personas={sandbox.personas}
                events={sandbox.events}
                simRun={sandbox.simRun}
                isPlaying={isPlaying}
                isTickRunning={isTickRunning}
                speed={speed}
                selectedMemberId={selectedMemberId}
                onSelectMember={setSelectedMemberId}
                onTogglePlay={() => setIsPlaying((p) => !p)}
                onStepTick={() => void handleStepTick()}
                onChangeSpeed={setSpeed}
                fallbackReason={fallbackReason}
              />
            );
            return shouldUse3D ? (
              <WebGLErrorBoundary fallback={sim2DFallback}>
                <Suspense fallback={sim2DFallback}>
                  <SimClassroom3D
                    members={sandbox.members}
                    personas={sandbox.personas}
                    events={sandbox.events}
                    simRun={sandbox.simRun}
                    theme={theme}
                    isPlaying={isPlaying}
                    isTickRunning={isTickRunning}
                    speed={speed}
                    cameraMode={cameraMode}
                    selectedMemberId={selectedMemberId}
                    prefersReducedMotion={capabilities.prefersReducedMotion}
                    isSoftwareGl={capabilities.isSoftwareGl}
                    onSelectMember={setSelectedMemberId}
                    onTogglePlay={() => setIsPlaying((p) => !p)}
                    onStepTick={() => void handleStepTick()}
                    onChangeSpeed={setSpeed}
                    onChangeCameraMode={setCameraMode}
                    onContextLost={() => setForce2D(true)}
                  />
                </Suspense>
              </WebGLErrorBoundary>
            ) : (
              sim2DFallback
            );
          })()}
        </div>

        <div className="xl:col-span-4">
          <SimLiveEventFeed
            events={sandbox.events}
            members={sandbox.members}
            personas={sandbox.personas}
            selectedMemberId={selectedMemberId}
            onSelectMember={setSelectedMemberId}
          />
        </div>
      </div>

      {/* Playback Control & Virtual-Time Scrubber Bar */}
      <div className="glass-panel relative flex flex-col gap-3 rounded-2xl border border-cyan-500/25 px-4 py-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            disabled={isUpdating}
            className={`btn-tactile inline-flex min-h-[42px] items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition-all disabled:opacity-50 ${
              isPlaying
                ? 'bg-amber-500 text-slate-950 shadow-[0_0_20px_-4px_rgba(245,158,11,0.7)] hover:bg-amber-400'
                : 'primary-gradient-btn'
            }`}
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{isPlaying ? 'Pause Run' : 'Play Run'}</span>
          </button>

          <button
            type="button"
            disabled={isTickRunning || isUpdating}
            onClick={() => void handleStepTick()}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-canvas)]/80 px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-cyan-500/55 disabled:opacity-50"
          >
            {isTickRunning ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-500" />
            ) : (
              <SkipForward className="h-3.5 w-3.5 text-cyan-500" />
            )}
            <span>Step +1 Tick</span>
          </button>

          <div
            role="group"
            aria-label="Simulation speed"
            className="inline-flex rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 p-1"
          >
            {[0.5, 1, 2, 4].map((mult) => (
              <button
                key={mult}
                type="button"
                onClick={() => setSpeed(mult)}
                className={`min-h-[32px] rounded-full px-2.5 font-mono text-[11px] font-bold transition-colors ${
                  speed === mult
                    ? 'bg-gradient-to-r from-cyan-500/25 to-violet-500/25 text-cyan-700 dark:text-cyan-300'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {mult}x
              </button>
            ))}
          </div>
        </div>

        {/* Virtual-Time Scrubber Track */}
        <div className="flex flex-1 flex-col gap-1.5 lg:max-w-md">
          <div className="flex items-center justify-between font-mono text-[11px]">
            <span className="text-[var(--text-muted)]">
              Timeline · Tick {totalTicks}
            </span>
            <span className="font-semibold text-cyan-600 dark:text-cyan-300">
              {virtualClockStr}
            </span>
          </div>
          <div className="relative h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface-muted)]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-indigo-400 to-violet-500 transition-all duration-500"
              style={{ width: `${Math.max(4, scrubProgressPct)}%` }}
            />
          </div>
        </div>
      </div>

      {/* BOTTOM DECK: 6-Tab Diagnostics & Controls */}
      <div id="sim-diagnostics">
        <SimDiagnosticsTabs
          sandbox={sandbox}
          settings={settings}
          heatmapComparison={heatmapComparison}
          testReport={testReport}
          selectedMemberId={selectedMemberId}
          isBusy={isUpdating || isTickRunning}
          requestedTab={requestedDiagTab}
          onSelectMember={setSelectedMemberId}
          onApplyScenario={handleApplyScenario}
          onSaveSettings={handleSaveSettings}
          onDeleteSandbox={handleDeleteSandbox}
          onOpenSamplePdf={
            onOpenSamplePdf && sandbox.sampleFile
              ? () => {
                  // Switch to sandbox class if it exists in memberships
                  if (memberships.some((m) => m.classroom.class_id === sandbox.classroom.class_id)) {
                    selectClassroom(sandbox.classroom.class_id);
                  }
                  onOpenSamplePdf(sandbox.sampleFile!.file_id, 4);
                }
              : undefined
          }
        />
      </div>
    </div>
  );
}
