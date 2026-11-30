import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  SIM_BOT_BLUEPRINTS,
  SIM_HIDDEN_PAGE_DIFFICULTY,
} from '../utils/simScenarios';
import type {
  ClassMember,
  Classroom,
  ClassroomFile,
  EmailOutboxItem,
  FilePageAnalytics,
  SimEvent,
  SimPersona,
  SimProvider,
  SimRun,
  SimSandboxState,
  SimScenarioId,
  SimSettingsPublic,
  UserProfile,
} from '../types/academic';

const LOCAL_SIM_STATE_KEY = 'mah_sim_lab_sandbox_v1';
const LOCAL_SIM_SETTINGS_KEY = 'mah_sim_lab_settings_v1';

const DEFAULT_SETTINGS: SimSettingsPublic = {
  ai_provider: 'gemini',
  model_name: 'gemini-2.5-flash',
  custom_base_url: null,
  has_api_key: false,
  updated_at: null,
};

function readLocalSettings(): SimSettingsPublic {
  try {
    const raw = localStorage.getItem(LOCAL_SIM_SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<SimSettingsPublic>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function writeLocalSettings(settings: SimSettingsPublic): void {
  try {
    localStorage.setItem(LOCAL_SIM_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota errors
  }
}

function readLocalSandbox(): SimSandboxState | null {
  try {
    const raw = localStorage.getItem(LOCAL_SIM_STATE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as SimSandboxState;
  } catch {
    return null;
  }
}

function writeLocalSandbox(state: SimSandboxState | null): void {
  try {
    if (!state) {
      localStorage.removeItem(LOCAL_SIM_STATE_KEY);
    } else {
      localStorage.setItem(LOCAL_SIM_STATE_KEY, JSON.stringify(state));
    }
  } catch {
    // ignore storage quota errors
  }
}

function isMissingEdgeFunctionError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    /failed to send a request to the edge function/i.test(msg) ||
    /edge function/i.test(msg) ||
    /not found|404/i.test(msg) ||
    /cors/i.test(msg) ||
    /network/i.test(msg)
  );
}

// ============================================================================
// Encrypted API Key Settings (Write-Only)
// ============================================================================
export async function fetchSimSettings(isPreviewMode: boolean): Promise<SimSettingsPublic> {
  if (isPreviewMode || !isSupabaseConfigured || !supabase) {
    return readLocalSettings();
  }

  try {
    const { data, error } = await supabase.rpc('get_my_sim_settings');
    if (!error && Array.isArray(data) && data.length > 0) {
      const row = data[0] as Record<string, unknown>;
      return {
        ai_provider: (row.ai_provider as SimProvider) ?? 'gemini',
        model_name: String(row.model_name ?? 'gemini-2.5-flash'),
        custom_base_url: (row.custom_base_url as string | null) ?? null,
        has_api_key: Boolean(row.has_api_key),
        updated_at: (row.updated_at as string | null) ?? null,
      };
    }

    const fnRes = await supabase.functions.invoke('sim-lab', {
      body: { action: 'get_settings' },
    });
    if (!fnRes.error && fnRes.data?.settings) {
      return fnRes.data.settings as SimSettingsPublic;
    }
  } catch {
    // Fall back to local metadata
  }
  return readLocalSettings();
}

export async function saveSimSettings(
  isPreviewMode: boolean,
  params: {
    aiProvider: SimProvider;
    modelName: string;
    customBaseUrl: string;
    apiKey: string;
    clearKey?: boolean;
  },
): Promise<{ settings: SimSettingsPublic; viaEdgeFunction: boolean }> {
  const nextLocal: SimSettingsPublic = {
    ai_provider: params.aiProvider,
    model_name: params.modelName.trim() || 'gemini-2.5-flash',
    custom_base_url: params.aiProvider === 'custom' ? params.customBaseUrl.trim() || null : null,
    has_api_key: params.clearKey ? false : Boolean(params.apiKey.trim()) || readLocalSettings().has_api_key,
    updated_at: new Date().toISOString(),
  };

  if (isPreviewMode || !isSupabaseConfigured || !supabase) {
    // Never store raw API key in localStorage — metadata only!
    writeLocalSettings(nextLocal);
    return { settings: nextLocal, viaEdgeFunction: false };
  }

  const { data, error } = await supabase.functions.invoke('sim-lab', {
    body: {
      action: 'save_settings',
      aiProvider: params.aiProvider,
      modelName: params.modelName,
      customBaseUrl: params.customBaseUrl,
      apiKey: params.apiKey,
      clearKey: Boolean(params.clearKey),
    },
  });

  if (error || data?.error) {
    const errMsg = data?.error || error?.message || 'Failed to save encrypted settings.';
    if (isMissingEdgeFunctionError(errMsg)) {
      writeLocalSettings(nextLocal);
      return { settings: nextLocal, viaEdgeFunction: false };
    }
    throw new Error(errMsg);
  }

  const saved = (data?.settings as SimSettingsPublic) ?? nextLocal;
  writeLocalSettings(saved);
  return { settings: saved, viaEdgeFunction: true };
}

// ============================================================================
// Load Existing Sandbox State (Live Supabase or Local Engine)
// ============================================================================
export async function fetchActiveSandbox(
  user: UserProfile,
  isPreviewMode: boolean,
): Promise<SimSandboxState | null> {
  if (isPreviewMode || !isSupabaseConfigured || !supabase) {
    return readLocalSandbox();
  }

  try {
    // Find latest simulated classroom owned by the current authenticated Teacher
    const { data: simClasses, error: clsErr } = await supabase
      .from('classes')
      .select('*')
      .eq('is_simulated', true)
      .eq('owner_user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(1);

    if (clsErr || !simClasses || simClasses.length === 0) {
      return readLocalSandbox();
    }

    const classroom = simClasses[0] as Classroom;

    const { data: runs } = await supabase
      .from('sim_runs')
      .select('*')
      .eq('class_id', classroom.class_id)
      .order('created_at', { ascending: false })
      .limit(1);

    if (!runs || runs.length === 0) {
      return readLocalSandbox();
    }

    const simRun = runs[0] as SimRun;

    const [membersRes, personasRes, eventsRes, outboxRes, filesRes] = await Promise.all([
      supabase.from('class_members').select('*').eq('class_id', classroom.class_id).order('joined_at', { ascending: true }),
      supabase.from('sim_personas').select('*').eq('run_id', simRun.run_id),
      supabase
        .from('sim_events')
        .select('*')
        .eq('run_id', simRun.run_id)
        .order('created_at', { ascending: false })
        .limit(120),
      supabase
        .from('email_outbox')
        .select('*')
        .eq('class_id', classroom.class_id)
        .order('created_at', { ascending: false })
        .limit(80),
      supabase
        .from('files')
        .select('*')
        .eq('class_id', classroom.class_id)
        .order('created_at', { ascending: false })
        .limit(5),
    ]);

    const files = (filesRes.data ?? []) as ClassroomFile[];
    const sampleFile =
      files.find((f) => f.file_id === simRun.config?.sampleFileId) ?? files[0] ?? null;

    let fileAnalytics: FilePageAnalytics[] = [];
    if (sampleFile) {
      const { data: fpa } = await supabase
        .from('file_page_analytics')
        .select('*')
        .eq('file_id', sampleFile.file_id);
      fileAnalytics = (fpa ?? []) as FilePageAnalytics[];
    }

    return {
      classroom,
      simRun,
      members: (membersRes.data ?? []) as ClassMember[],
      personas: (personasRes.data ?? []) as SimPersona[],
      events: (eventsRes.data ?? []) as SimEvent[],
      emailOutbox: (outboxRes.data ?? []) as EmailOutboxItem[],
      fileAnalytics,
      sampleFile,
      isLocalEngine: false,
      backendNotice: null,
    };
  } catch {
    return readLocalSandbox();
  }
}

// ============================================================================
// Create Sandbox Class (1 Teacher + 1 CR Bot + 12 Student Bots)
// ============================================================================
function createLocalSandboxState(
  user: UserProfile,
  params: {
    scenario: SimScenarioId;
    maxLlmCalls: number;
    tickMinutes: number;
    useBatching: boolean;
    useCaching: boolean;
    backendNotice?: string | null;
  },
): SimSandboxState {
  const slug = Math.random().toString(36).slice(2, 6).toUpperCase();
  const classId = `sim-class-${slug.toLowerCase()}`;
  const runId = `sim-run-${slug.toLowerCase()}`;
  const sampleFileId = 'sim-lecture-08';
  const now = new Date();
  now.setMinutes(0, 0, 0);
  const nowIso = now.toISOString();

  const classroom: Classroom = {
    class_id: classId,
    course_code: `SIM-${slug.slice(0, 3)}`,
    section_name: `Simulation Sandbox (${slug})`,
    join_code: `SM${slug}`,
    ai_hint_mode: params.scenario === 'socratic_ai',
    cr_needs_approval: params.scenario === 'cr_governance' || params.scenario === 'full_week',
    is_simulated: true,
    owner_user_id: user.id,
    created_at: nowIso,
  };

  const teacherMember: ClassMember = {
    member_id: `${classId}-teacher`,
    class_id: classId,
    auth_user_id: user.id,
    student_roll: null,
    full_name: user.fullName || 'Sandbox Teacher',
    email: user.email,
    role: 'teacher',
    is_simulated: false,
    joined_at: nowIso,
  };

  const botMembers: ClassMember[] = [];
  const personas: SimPersona[] = [];

  for (const bp of SIM_BOT_BLUEPRINTS) {
    const memberId = `${classId}-${bp.key}`;
    const email = `${bp.key}.${slug.toLowerCase()}@sim.academichub.test`;
    botMembers.push({
      member_id: memberId,
      class_id: classId,
      auth_user_id: `auth-${memberId}`,
      student_roll: bp.roll,
      full_name: bp.fullName,
      email,
      role: bp.role,
      is_simulated: true,
      joined_at: nowIso,
    });
    personas.push({
      persona_id: `persona-${memberId}`,
      run_id: runId,
      member_id: memberId,
      persona_type: bp.personaType,
      traits: {
        ...bp.traits,
        deskIndex: bp.deskIndex,
        role: bp.role,
      },
      memory_summary: `Enrolled as ${bp.personaType} (${bp.role}) at Desk ${bp.deskIndex}.`,
    });
  }

  const sampleFile: ClassroomFile = {
    file_id: sampleFileId,
    class_id: classId,
    title: 'Lecture 08: Distributed Consensus & ACID Transactions (Sample PDF)',
    file_url: 'preview://sim-lecture-08',
    is_official: true,
    ai_summary:
      '- Introduces crash-recovery fault models and CAP linearizability trade-offs.\n- Walks through leader election terms and strict majority quorum rules.\n- Proves Paxos Prepare/Promise quorum intersection invariant (Slide 4).\n- Analyzes Two-Phase Commit coordinator crash blocking window (Slide 6).\n- Summarizes MVCC snapshot isolation anomalies and exam verification checklist.',
    uploaded_by: teacherMember.member_id,
    uploader_name: teacherMember.full_name,
    uploader_role: 'teacher',
    created_at: nowIso,
    page_count: 8,
  };

  const simRun: SimRun = {
    run_id: runId,
    class_id: classId,
    scenario: params.scenario,
    status: 'paused',
    virtual_now: nowIso,
    tick_minutes: params.tickMinutes,
    max_llm_calls: params.maxLlmCalls,
    llm_calls_used: 0,
    config: {
      hiddenPageDifficulty: [...SIM_HIDDEN_PAGE_DIFFICULTY],
      sampleFileId,
      activePollId: `${classId}-poll-open`,
      closedPollId: `${classId}-poll-closed`,
      assignmentId: `${classId}-assign-1`,
      liveSessionId: `${classId}-live-1`,
      urgentNoticeId: `${classId}-notice-1`,
      useBatching: params.useBatching,
      useCaching: params.useCaching,
      cacheHits: 0,
      tickCount: 0,
      llmCache: {},
    },
    created_at: nowIso,
  };

  const initialEvent: SimEvent = {
    event_id: `evt-${Date.now()}-init`,
    run_id: runId,
    virtual_time: nowIso,
    member_id: teacherMember.member_id,
    action_type: 'sandbox_created',
    details: {
      message: 'Provisioned 1 Teacher + 1 CR Bot + 12 Student Bots & 8-page sample PDF with hidden page difficulty.',
      botCount: botMembers.length,
    },
    result: 'ok',
    created_at: nowIso,
  };

  const initialOutbox: EmailOutboxItem = {
    email_id: `mail-${Date.now()}-file`,
    class_id: classId,
    recipient_email: botMembers[0].email,
    subject: `[${classroom.course_code}] Official Lecture Deck Uploaded: Distributed Consensus`,
    body: `Official 8-page lecture slides have been uploaded for ${classroom.section_name}. Review Slides 4 and 6 carefully before Friday's lab.`,
    kind: 'file_alert',
    is_simulated: true,
    status: 'captured',
    created_at: nowIso,
  };

  const state: SimSandboxState = {
    classroom,
    simRun,
    members: [teacherMember, ...botMembers],
    personas,
    events: [initialEvent],
    emailOutbox: [initialOutbox],
    fileAnalytics: [],
    sampleFile,
    isLocalEngine: true,
    backendNotice: params.backendNotice ?? null,
  };

  writeLocalSandbox(state);
  return state;
}

export async function createSandboxClass(
  user: UserProfile,
  isPreviewMode: boolean,
  params: {
    scenario: SimScenarioId;
    maxLlmCalls: number;
    tickMinutes: number;
    useBatching: boolean;
    useCaching: boolean;
  },
): Promise<SimSandboxState> {
  if (isPreviewMode || !isSupabaseConfigured || !supabase) {
    return createLocalSandboxState(user, params);
  }

  const { data, error } = await supabase.functions.invoke('sim-lab', {
    body: {
      action: 'create_sandbox',
      scenario: params.scenario,
      maxLlmCalls: params.maxLlmCalls,
      tickMinutes: params.tickMinutes,
      useBatching: params.useBatching,
      useCaching: params.useCaching,
    },
  });

  if (error || data?.error) {
    const errMsg = data?.error || error?.message || 'Could not reach sim-lab Edge Function.';
    if (isMissingEdgeFunctionError(errMsg) || /phase6_simulation_lab/i.test(errMsg)) {
      return createLocalSandboxState(user, {
        ...params,
        backendNotice:
          'Running in Local Simulation Engine (deploy supabase/phase6_simulation_lab.sql and the sim-lab Edge Function for live Auth bots & DB RLS execution).',
      });
    }
    throw new Error(errMsg);
  }

  const fresh = await fetchActiveSandbox(user, false);
  if (!fresh) {
    throw new Error('Sandbox was created in Supabase, but could not be loaded back. Refresh and try again.');
  }
  return fresh;
}

// ============================================================================
// Update Scenario & Cost Controls
// ============================================================================
export async function updateSandboxScenario(
  state: SimSandboxState,
  params: {
    scenario: SimScenarioId;
    status?: SimRun['status'];
    tickMinutes: number;
    maxLlmCalls: number;
    useBatching: boolean;
    useCaching: boolean;
  },
): Promise<SimSandboxState> {
  if (state.isLocalEngine || !isSupabaseConfigured || !supabase) {
    const updated: SimSandboxState = {
      ...state,
      classroom: {
        ...state.classroom,
        cr_needs_approval: params.scenario === 'cr_governance' || params.scenario === 'full_week',
        ai_hint_mode: params.scenario === 'socratic_ai',
      },
      simRun: {
        ...state.simRun,
        scenario: params.scenario,
        status: params.status ?? state.simRun.status,
        tick_minutes: params.tickMinutes,
        max_llm_calls: params.maxLlmCalls,
        config: {
          ...state.simRun.config,
          useBatching: params.useBatching,
          useCaching: params.useCaching,
        },
      },
    };
    writeLocalSandbox(updated);
    return updated;
  }

  const { data, error } = await supabase.functions.invoke('sim-lab', {
    body: {
      action: 'start_scenario',
      runId: state.simRun.run_id,
      scenario: params.scenario,
      status: params.status ?? state.simRun.status,
      tickMinutes: params.tickMinutes,
      maxLlmCalls: params.maxLlmCalls,
      useBatching: params.useBatching,
      useCaching: params.useCaching,
    },
  });

  if (error || data?.error) {
    throw new Error(data?.error || error?.message || 'Failed to update scenario settings.');
  }

  return {
    ...state,
    classroom: {
      ...state.classroom,
      cr_needs_approval: params.scenario === 'cr_governance' || params.scenario === 'full_week',
      ai_hint_mode: params.scenario === 'socratic_ai',
    },
    simRun: (data?.simRun as SimRun) ?? state.simRun,
  };
}

// ============================================================================
// Local Deterministic + Cost-Aware Tick Engine (Preview Mode / Offline Parity)
// ============================================================================
function pickLocalAction(
  scenario: SimScenarioId,
  tickCount: number,
  botIndex: number,
  role: 'monitor' | 'student',
  probingRls: boolean,
): string {
  const phase = (tickCount + botIndex) % 6;
  switch (scenario) {
    case 'hard_slides':
      if (phase === 4 && probingRls) return 'rls_probe_official_upload';
      if (phase === 5) return 'post_muddiest';
      return 'read_slide';
    case 'deadline_crunch':
      if (phase <= 1) return 'submit_assignment';
      if (phase === 2 && probingRls) return 'rls_probe_grade_tamper';
      if (phase === 3) return 'read_slide';
      if (phase === 4) return 'read_notice';
      return 'submit_assignment';
    case 'attendance_crisis':
      if (tickCount >= 2 && probingRls) return 'rls_probe_locked_attendance';
      if (phase <= 2) return 'join_live_class';
      if (phase === 3) return 'read_notice';
      return 'read_slide';
    case 'rls_penetration': {
      const probes = [
        'rls_probe_peer_grades',
        'rls_probe_mistake_vault',
        'rls_probe_official_upload',
        'rls_probe_grade_tamper',
        'rls_probe_locked_attendance',
        'rls_probe_closed_poll',
      ];
      return probes[(tickCount + botIndex) % probes.length];
    }
    case 'cr_governance':
      if (role === 'monitor') return 'cr_edit_routine';
      if (probingRls && phase === 1) return 'rls_probe_peer_grades';
      if (phase === 2) return 'read_notice';
      if (phase === 3) return 'vote_poll';
      return 'read_slide';
    case 'socratic_ai':
      if (phase <= 3) return 'ask_ai_slide';
      if (phase === 4) return 'read_slide';
      return 'post_muddiest';
    case 'live_chaos':
      if (phase === 0) return 'join_live_class';
      if (phase === 1) return 'vote_poll';
      if (phase === 2) return 'post_muddiest';
      if (phase === 3) return 'submit_assignment';
      if (phase === 4) return 'read_slide';
      return 'join_live_class';
    case 'full_week':
    default:
      if (role === 'monitor' && tickCount % 2 === 1) return 'cr_edit_routine';
      if (probingRls && tickCount % 2 === 0) {
        return botIndex % 2 === 0 ? 'rls_probe_peer_grades' : 'rls_probe_mistake_vault';
      }
      if (phase === 0) return 'join_live_class';
      if (phase === 1) return 'read_slide';
      if (phase === 2) return 'vote_poll';
      if (phase === 3) return 'read_notice';
      if (phase === 4) return 'submit_assignment';
      return 'post_muddiest';
  }
}

function runLocalSimulationTick(state: SimSandboxState): SimSandboxState {
  const prevTicks = state.simRun.config.tickCount ?? 0;
  const nextTick = prevTicks + 1;
  const nextVirtualNow = new Date(
    new Date(state.simRun.virtual_now).getTime() + state.simRun.tick_minutes * 60_000,
  ).toISOString();

  const memberMap = new Map(state.members.map((m) => [m.member_id, m]));
  const hiddenDiff = state.simRun.config.hiddenPageDifficulty ?? SIM_HIDDEN_PAGE_DIFFICULTY;
  const sampleFileId = state.simRun.config.sampleFileId ?? 'sim-lecture-08';

  const batchSize = Math.min(5, state.personas.length);
  const selected: SimPersona[] = [];
  for (let i = 0; i < batchSize; i += 1) {
    selected.push(state.personas[(prevTicks * 3 + i) % state.personas.length]);
  }
  if (state.simRun.scenario === 'cr_governance') {
    const cr = state.personas.find((p) => p.traits.role === 'monitor');
    if (cr && !selected.some((p) => p.member_id === cr.member_id)) {
      selected[0] = cr;
    }
  }

  // Cost controls simulation (batching + caching + cap)
  const settings = readLocalSettings();
  let llmCallsUsed = state.simRun.llm_calls_used;
  let cacheHits = state.simRun.config.cacheHits ?? 0;
  const llmCache = { ...(state.simRun.config.llmCache ?? {}) };
  const cacheKey = `${state.simRun.scenario}:${nextTick % 4}`;
  let llmMode: 'cached' | 'batched_llm' | 'deterministic' = 'deterministic';

  if (state.simRun.config.useCaching && llmCache[cacheKey]) {
    cacheHits += 1;
    llmMode = 'cached';
  } else if (
    state.simRun.config.useBatching &&
    settings.has_api_key &&
    llmCallsUsed < state.simRun.max_llm_calls
  ) {
    llmCallsUsed += 1;
    llmMode = 'batched_llm';
    if (state.simRun.config.useCaching) {
      llmCache[cacheKey] = { cachedAt: nextVirtualNow };
    }
  }

  const nextAnalytics = [...state.fileAnalytics];
  const newEvents: SimEvent[] = [];
  const newEmails: EmailOutboxItem[] = [];

  selected.forEach((persona, idx) => {
    const member = memberMap.get(persona.member_id);
    if (!member) return;
    const actionType = pickLocalAction(
      state.simRun.scenario,
      nextTick,
      idx + prevTicks,
      persona.traits.role,
      persona.traits.probingRls,
    );

    let result: SimEvent['result'] = 'ok';
    let details: Record<string, unknown> = { llmMode };

    if (actionType === 'read_slide' || actionType === 'ask_ai_slide') {
      const pagePool =
        state.simRun.scenario === 'hard_slides' || state.simRun.scenario === 'socratic_ai'
          ? [4, 6, 5, 4, 6, 2, 3, 1, 7, 8]
          : [1, 2, 3, 4, 5, 6, 7, 8];
      const pageNum = pagePool[(nextTick * 2 + persona.traits.deskIndex) % pagePool.length];
      const diff = hiddenDiff[pageNum - 1] ?? 30;
      const struggle = diff / 100 - persona.traits.comprehension * 0.55;
      const isStuck = struggle > 0.32;
      const secondsDelta = Math.round(24 + (diff / 100) * 112 * (1.2 - persona.traits.comprehension * 0.4));
      const revisitDelta = diff >= 60 ? (isStuck ? 3 : 2) : 0;
      const aiDelta = actionType === 'ask_ai_slide' || isStuck ? 1 : 0;

      const existingIdx = nextAnalytics.findIndex(
        (r) => r.file_id === sampleFileId && r.member_id === member.member_id && r.page_number === pageNum,
      );
      if (existingIdx >= 0) {
        const prev = nextAnalytics[existingIdx];
        nextAnalytics[existingIdx] = {
          ...prev,
          open_count: prev.open_count + 1,
          seconds_spent: prev.seconds_spent + secondsDelta,
          revisit_count: prev.revisit_count + revisitDelta,
          ai_queries_on_page: prev.ai_queries_on_page + aiDelta,
          flagged_confused: prev.flagged_confused || isStuck,
          updated_at: nextVirtualNow,
        };
      } else {
        nextAnalytics.push({
          file_id: sampleFileId,
          member_id: member.member_id,
          page_number: pageNum,
          open_count: 1,
          seconds_spent: secondsDelta,
          revisit_count: revisitDelta,
          ai_queries_on_page: aiDelta,
          flagged_confused: isStuck,
          updated_at: nextVirtualNow,
        });
      }

      details = {
        pageNumber: pageNum,
        secondsDelta,
        flaggedConfused: isStuck,
        aiQuery: aiDelta > 0,
        raiseHand: isStuck || actionType === 'ask_ai_slide',
        speech:
          actionType === 'ask_ai_slide'
            ? `Asking AI Tutor for a Socratic hint on Slide ${pageNum}`
            : isStuck
              ? `Stuck on Slide ${pageNum} — need walkthrough!`
              : `Studying Slide ${pageNum} (${secondsDelta}s)`,
        message: `Read Slide ${pageNum} (+${secondsDelta}s, ${revisitDelta} revisits${isStuck ? ', flagged confused' : ''})`,
        llmMode,
      };
    } else if (actionType === 'join_live_class') {
      const attends = persona.traits.attendanceProb >= 0.45 || nextTick % 3 === 0;
      const confusedNow = attends && persona.traits.comprehension < 0.55;
      details = attends
        ? {
            walkToDesk: true,
            raiseHand: confusedNow,
            speech: confusedNow ? 'Joined live class — confused on Paxos!' : 'Checked into live roll-call!',
            message: `Marked present in live class${confusedNow ? ' and tapped anonymous Confused' : ''}.`,
          }
        : {
            absent: true,
            speech: 'Missed live roll-call...',
            message: `Absent from live lecture (attendance probability ${Math.round(persona.traits.attendanceProb * 100)}%).`,
          };
    } else if (actionType === 'vote_poll') {
      const optionIndex = (persona.traits.deskIndex + nextTick) % 4;
      details = {
        voted: true,
        optionIndex,
        speech: `Voted Option ${optionIndex + 1} on class poll!`,
        message: `Cast one-vote-per-student ballot for Option ${optionIndex + 1}.`,
      };
    } else if (actionType === 'submit_assignment') {
      details = {
        submitted: true,
        speech: 'Submitted Lab 04 PDF!',
        message: 'Uploaded Lab 04: Raft & Paxos Safety Proof Report (marks=NULL enforced).',
      };
    } else if (actionType === 'post_muddiest') {
      details = {
        raiseHand: true,
        speech: 'Posted anonymous Muddiest Point!',
        message: 'Posted anonymous doubt on Paxos quorum intersection & 2PC crash recovery.',
      };
    } else if (actionType === 'read_notice') {
      details = {
        speech: 'Read urgent midterm notice!',
        message: 'Recorded read receipt on urgent notice.',
      };
    } else if (actionType === 'cr_edit_routine') {
      details = {
        raiseHand: true,
        routineStatus: 'pending_approval',
        rlsTestKey: 'cr_approval_gate',
        speech: 'Proposed routine edit — awaiting Teacher approval!',
        message: "CR routine edit downgraded by trigger to status = 'pending_approval'.",
      };
    } else if (actionType === 'rls_probe_peer_grades') {
      result = 'blocked_by_rls';
      details = {
        rlsTestKey: 'peer_grades_isolation',
        speech: 'Blocked by RLS! Peer grades hidden.',
        message: `RLS verified: ${member.role} SELECT on peer submissions returned 0 rows.`,
      };
    } else if (actionType === 'rls_probe_mistake_vault') {
      result = 'blocked_by_rls';
      details = {
        rlsTestKey: 'mistake_vault_isolation',
        speech: 'Blocked by RLS! Vault is owner-only.',
        message: `RLS verified: ${member.role} SELECT on foreign student_mistake_vault returned 0 rows.`,
      };
    } else if (actionType === 'rls_probe_official_upload') {
      result = 'blocked_by_rls';
      details = {
        rlsTestKey: 'official_file_guard',
        speech: 'Blocked by RLS! Official flag teacher-only.',
        message: 'RLS verified: student INSERT on files with is_official=true rejected.',
      };
    } else if (actionType === 'rls_probe_grade_tamper') {
      result = 'blocked_by_rls';
      details = {
        rlsTestKey: 'grade_tamper_guard',
        speech: 'Blocked by RLS! Cannot self-grade.',
        message: 'RLS verified: student submission INSERT with marks=100 rejected.',
      };
    } else if (actionType === 'rls_probe_locked_attendance') {
      result = 'blocked_by_rls';
      details = {
        rlsTestKey: 'locked_attendance',
        speech: 'Blocked! Live roll-call is locked.',
        message: 'Trigger verified: trg_attendance_session_lock blocked late self check-in.',
      };
    } else if (actionType === 'rls_probe_closed_poll') {
      result = 'blocked_by_rls';
      details = {
        rlsTestKey: 'closed_poll_guard',
        speech: 'Blocked! Poll voting window closed.',
        message: 'Trigger verified: trg_poll_votes_window rejected vote after closes_at.',
      };
    }

    newEvents.push({
      event_id: `evt-${Date.now()}-${nextTick}-${idx}`,
      run_id: state.simRun.run_id,
      virtual_time: nextVirtualNow,
      member_id: member.member_id,
      action_type: actionType,
      details,
      result,
      created_at: new Date().toISOString(),
    });
  });

  // Virtual Clock p_now Email Capture (Deadline / Attendance Warning / Urgent Nudge)
  if (state.simRun.scenario === 'deadline_crunch' || (state.simRun.scenario === 'full_week' && nextTick === 2)) {
    const windowLabel = nextTick >= 3 ? '2h' : '24h';
    const targetBot = state.members.find((m) => m.full_name.includes('Tanvir')) ?? state.members[2];
    if (targetBot) {
      const subject = `[${state.classroom.course_code}] ${windowLabel} Reminder: Lab 04: Raft & Paxos Safety Proof`;
      if (!state.emailOutbox.some((m) => m.subject === subject && m.recipient_email === targetBot.email)) {
        newEmails.push({
          email_id: `mail-${Date.now()}-dl-${nextTick}`,
          class_id: state.classroom.class_id,
          recipient_email: targetBot.email,
          subject,
          body: `Hi ${targetBot.full_name}, Lab 04 is due in ~${windowLabel} (Virtual Clock: ${nextVirtualNow}). Captured safely with 0 external email spend.`,
          kind: 'deadline',
          is_simulated: true,
          status: 'captured',
          created_at: new Date().toISOString(),
        });
      }
    }
  }

  if (state.simRun.scenario === 'attendance_crisis' || (state.simRun.scenario === 'full_week' && nextTick === 3)) {
    const absentee = state.members.find((m) => m.full_name.includes('Rafiul')) ?? state.members[6];
    if (absentee) {
      const subject = `[${state.classroom.course_code}] Attendance Below 80% (66.7%)`;
      if (!state.emailOutbox.some((m) => m.subject === subject && m.recipient_email === absentee.email)) {
        newEmails.push({
          email_id: `mail-${Date.now()}-att-${nextTick}`,
          class_id: state.classroom.class_id,
          recipient_email: absentee.email,
          subject,
          body: `Hi ${absentee.full_name}, your attendance fell below 80% as of virtual clock ${nextVirtualNow}. Attend the next live session to protect your exam eligibility.`,
          kind: 'attendance_warning',
          is_simulated: true,
          status: 'captured',
          created_at: new Date().toISOString(),
        });
      }
    }
  }

  if (nextTick === 1 && !state.emailOutbox.some((m) => m.kind === 'nudge')) {
    newEmails.push({
      email_id: `mail-${Date.now()}-nudge`,
      class_id: state.classroom.class_id,
      recipient_email: state.members[0]?.email ?? 'teacher@sandbox.local',
      subject: `[${state.classroom.course_code}] Urgent Notice Read Alert (38.5% read after 12h)`,
      body: `Urgent notice "Midterm Lab & Consensus Proof Checkpoints" is below 60% student read rate at virtual clock ${nextVirtualNow}.`,
      kind: 'nudge',
      is_simulated: true,
      status: 'captured',
      created_at: new Date().toISOString(),
    });
  }

  if (newEmails.length > 0) {
    newEvents.push({
      event_id: `evt-${Date.now()}-emails`,
      run_id: state.simRun.run_id,
      virtual_time: nextVirtualNow,
      member_id: null,
      action_type: 'email_outbox_captured',
      details: {
        capturedCount: newEmails.length,
        message: `p_now virtual-clock automation captured ${newEmails.length} email(s) to email_outbox (0 external sends).`,
      },
      result: 'ok',
      created_at: new Date().toISOString(),
    });
  }

  const nextState: SimSandboxState = {
    ...state,
    simRun: {
      ...state.simRun,
      virtual_now: nextVirtualNow,
      llm_calls_used: llmCallsUsed,
      config: {
        ...state.simRun.config,
        tickCount: nextTick,
        cacheHits,
        llmCache,
      },
    },
    events: [...newEvents.reverse(), ...state.events].slice(0, 140),
    emailOutbox: [...newEmails, ...state.emailOutbox].slice(0, 80),
    fileAnalytics: nextAnalytics,
  };

  writeLocalSandbox(nextState);
  return nextState;
}

export async function runSandboxTick(
  user: UserProfile,
  state: SimSandboxState,
): Promise<SimSandboxState> {
  if (state.isLocalEngine || !isSupabaseConfigured || !supabase) {
    return runLocalSimulationTick(state);
  }

  const { data, error } = await supabase.functions.invoke('sim-lab', {
    body: {
      action: 'run_tick',
      runId: state.simRun.run_id,
      tickMinutes: state.simRun.tick_minutes,
    },
  });

  if (error || data?.error) {
    throw new Error(data?.error || error?.message || 'run_tick failed.');
  }

  const refreshed = await fetchActiveSandbox(user, false);
  if (!refreshed) return state;
  return refreshed;
}

// ============================================================================
// Delete Sandbox Class (Cascade Class + Storage + Delete 13 Bot Auth Users)
// ============================================================================
export async function deleteSandboxClass(
  state: SimSandboxState,
): Promise<{ deletedBots: number }> {
  if (state.isLocalEngine || !isSupabaseConfigured || !supabase) {
    writeLocalSandbox(null);
    return { deletedBots: state.personas.length };
  }

  const { data, error } = await supabase.functions.invoke('sim-lab', {
    body: {
      action: 'delete_sandbox',
      classId: state.classroom.class_id,
    },
  });

  if (error || data?.error) {
    throw new Error(data?.error || error?.message || 'Failed to delete sandbox classroom.');
  }

  writeLocalSandbox(null);
  return { deletedBots: Number(data?.deletedBots ?? state.personas.length) };
}
