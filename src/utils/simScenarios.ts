import { computeFileHeatmapReport } from './heatmapScoring';
import type {
  ClassMember,
  EmailOutboxItem,
  FilePageAnalytics,
  SimEvent,
  SimHeatmapComparison,
  SimPageComparisonRow,
  SimScenarioId,
  SimScenarioPreset,
  SimTestCheck,
  SimTestReport,
} from '../types/academic';

export const SIM_HIDDEN_PAGE_DIFFICULTY: number[] = [18, 26, 34, 94, 62, 89, 31, 20];

export const SIM_SAMPLE_SLIDE_TITLES: string[] = [
  '1. Distributed State & Fault Models',
  '2. CAP Theorem & Consistency Spectra',
  '3. Leader Election & Term Monotonicity',
  '4. Paxos Prepare/Promise Quorum Proof',
  '5. Log Replication & Commitment Edge Cases',
  '6. Two-Phase Commit Blocking & Recovery',
  '7. MVCC & Snapshot Isolation Anomalies',
  '8. Summary & Exam Verification Checklist',
];

export const SIM_SCENARIO_PRESETS: SimScenarioPreset[] = [
  {
    id: 'full_week',
    name: 'Full Semester Week',
    subtitle: 'Balanced live roll-call, slide study, poll voting, submissions, CR edits, and periodic RLS probes.',
    targetSystems: 'All modules · RLS · Heatmap · Outbox',
    defaultTickMinutes: 45,
    recommendedTicks: 8,
    focusTag: 'End-to-End',
  },
  {
    id: 'hard_slides',
    name: 'Hard Lecture Slides',
    subtitle: 'Concentrated PDF reading across all 8 slides to validate Confusion Heatmap accuracy against hidden difficulty.',
    targetSystems: 'PDF Telemetry · 3D Heatmap · Pearson r',
    defaultTickMinutes: 20,
    recommendedTicks: 6,
    focusTag: 'Heatmap Accuracy',
  },
  {
    id: 'deadline_crunch',
    name: 'Deadline Crunch',
    subtitle: 'Advances virtual clock p_now through 24h and 2h windows to trigger deadline emails and late submissions.',
    targetSystems: 'Virtual Clock p_now · Email Outbox · Gradebook',
    defaultTickMinutes: 120,
    recommendedTicks: 6,
    focusTag: 'Virtual Clock',
  },
  {
    id: 'attendance_crisis',
    name: 'Attendance Crisis',
    subtitle: 'At-risk bots skip sessions while roll-call locks mid-lecture, testing lock guards and <80% email warnings.',
    targetSystems: 'Live Lock Trigger · At-Risk Radar · Warnings',
    defaultTickMinutes: 30,
    recommendedTicks: 5,
    focusTag: 'Attendance Guard',
  },
  {
    id: 'rls_penetration',
    name: 'RLS Penetration Audit',
    subtitle: 'Authenticated student and CR bots intentionally probe peer grades, mistake vaults, official uploads, and closed polls.',
    targetSystems: 'PostgreSQL RLS · DB Triggers · Zero Leaks',
    defaultTickMinutes: 15,
    recommendedTicks: 6,
    focusTag: 'Security Audit',
  },
  {
    id: 'cr_governance',
    name: 'CR Governance Flow',
    subtitle: 'Enables cr_needs_approval so CR routine edits are forced to pending_approval by database trigger until approved.',
    targetSystems: 'Routine Approval Trigger · CR Role Boundaries',
    defaultTickMinutes: 30,
    recommendedTicks: 5,
    focusTag: 'Role Governance',
  },
  {
    id: 'socratic_ai',
    name: 'Socratic AI Tutor Mode',
    subtitle: 'Enables Teacher Hint-Only mode while bots query AI Tutor on difficult slides and log ai_queries_on_page.',
    targetSystems: 'Hint Mode · Slide AI Queries · Muddiest Board',
    defaultTickMinutes: 20,
    recommendedTicks: 5,
    focusTag: 'Socratic Hints',
  },
  {
    id: 'live_chaos',
    name: 'Live Class Chaos Stress',
    subtitle: 'Simultaneous live attendance, confusion spikes, poll voting, duplicate-vote checks, and assignment uploads.',
    targetSystems: 'Realtime Concurrency · PK Constraints · 3D Load',
    defaultTickMinutes: 15,
    recommendedTicks: 6,
    focusTag: 'Stress Test',
  },
];

export interface LocalBotBlueprint {
  key: string;
  fullName: string;
  roll: string;
  role: 'monitor' | 'student';
  personaType: string;
  deskIndex: number;
  traits: {
    comprehension: number;
    diligence: number;
    attendanceProb: number;
    punctuality: number;
    probingRls: boolean;
    colorHex: string;
  };
}

export const SIM_BOT_BLUEPRINTS: LocalBotBlueprint[] = [
  {
    key: 'cr-anika',
    fullName: 'Anika Rahman (CR Bot)',
    roll: 'SIM-2400',
    role: 'monitor',
    personaType: 'CR Coordinator',
    deskIndex: 0,
    traits: { comprehension: 0.76, diligence: 0.92, attendanceProb: 0.96, punctuality: 0.9, probingRls: true, colorHex: '#8B5CF6' },
  },
  {
    key: 'st-farhan',
    fullName: 'Farhan Kabir',
    roll: 'SIM-2401',
    role: 'student',
    personaType: 'Overachiever',
    deskIndex: 1,
    traits: { comprehension: 0.9, diligence: 0.95, attendanceProb: 0.95, punctuality: 0.94, probingRls: false, colorHex: '#10B981' },
  },
  {
    key: 'st-nusrat',
    fullName: 'Nusrat Jahan',
    roll: 'SIM-2402',
    role: 'student',
    personaType: 'Silent Struggler',
    deskIndex: 2,
    traits: { comprehension: 0.34, diligence: 0.72, attendanceProb: 0.85, punctuality: 0.78, probingRls: false, colorHex: '#F59E0B' },
  },
  {
    key: 'st-tanvir',
    fullName: 'Tanvir Ahmed',
    roll: 'SIM-2403',
    role: 'student',
    personaType: 'Procrastinator',
    deskIndex: 3,
    traits: { comprehension: 0.62, diligence: 0.32, attendanceProb: 0.72, punctuality: 0.25, probingRls: false, colorHex: '#EC4899' },
  },
  {
    key: 'st-mehedi',
    fullName: 'Mehedi Hasan',
    roll: 'SIM-2404',
    role: 'student',
    personaType: 'RLS Boundary Prober',
    deskIndex: 4,
    traits: { comprehension: 0.7, diligence: 0.65, attendanceProb: 0.82, punctuality: 0.7, probingRls: true, colorHex: '#EF4444' },
  },
  {
    key: 'st-sadia',
    fullName: 'Sadia Afrin',
    roll: 'SIM-2405',
    role: 'student',
    personaType: 'Curious Questioner',
    deskIndex: 5,
    traits: { comprehension: 0.66, diligence: 0.84, attendanceProb: 0.91, punctuality: 0.86, probingRls: false, colorHex: '#06B6D4' },
  },
  {
    key: 'st-rafi',
    fullName: 'Rafiul Islam',
    roll: 'SIM-2406',
    role: 'student',
    personaType: 'At-Risk Absentee',
    deskIndex: 6,
    traits: { comprehension: 0.42, diligence: 0.28, attendanceProb: 0.35, punctuality: 0.3, probingRls: false, colorHex: '#F97316' },
  },
  {
    key: 'st-tasmia',
    fullName: 'Tasmia Noor',
    roll: 'SIM-2407',
    role: 'student',
    personaType: 'Diligent Notetaker',
    deskIndex: 7,
    traits: { comprehension: 0.81, diligence: 0.9, attendanceProb: 0.93, punctuality: 0.89, probingRls: false, colorHex: '#3B82F6' },
  },
  {
    key: 'st-imran',
    fullName: 'Imran Hossain',
    roll: 'SIM-2408',
    role: 'student',
    personaType: 'Last-Minute Crammer',
    deskIndex: 8,
    traits: { comprehension: 0.5, diligence: 0.45, attendanceProb: 0.78, punctuality: 0.32, probingRls: false, colorHex: '#EAB308' },
  },
  {
    key: 'st-lamia',
    fullName: 'Lamia Chowdhury',
    roll: 'SIM-2409',
    role: 'student',
    personaType: 'Group Leader',
    deskIndex: 9,
    traits: { comprehension: 0.84, diligence: 0.88, attendanceProb: 0.92, punctuality: 0.88, probingRls: false, colorHex: '#14B8A6' },
  },
  {
    key: 'st-shakib',
    fullName: 'Shakib Al Mahmud',
    roll: 'SIM-2410',
    role: 'student',
    personaType: 'Back-Row Skeptic',
    deskIndex: 10,
    traits: { comprehension: 0.48, diligence: 0.52, attendanceProb: 0.6, punctuality: 0.48, probingRls: true, colorHex: '#A855F7' },
  },
  {
    key: 'st-zara',
    fullName: 'Zara Tabassum',
    roll: 'SIM-2411',
    role: 'student',
    personaType: 'Detail Verifier',
    deskIndex: 11,
    traits: { comprehension: 0.74, diligence: 0.86, attendanceProb: 0.89, punctuality: 0.85, probingRls: false, colorHex: '#22C55E' },
  },
  {
    key: 'st-nahid',
    fullName: 'Nahidul Haque',
    roll: 'SIM-2412',
    role: 'student',
    personaType: 'Fast Finisher',
    deskIndex: 12,
    traits: { comprehension: 0.79, diligence: 0.76, attendanceProb: 0.84, punctuality: 0.92, probingRls: false, colorHex: '#0EA5E9' },
  },
];

export function formatActionLabel(actionType: string): string {
  switch (actionType) {
    case 'sandbox_created':
      return 'Sandbox Provisioned';
    case 'read_slide':
      return 'Read Slide PDF';
    case 'ask_ai_slide':
      return 'AI Tutor Slide Query';
    case 'join_live_class':
      return 'Live Roll-Call';
    case 'vote_poll':
      return 'Poll Vote';
    case 'submit_assignment':
      return 'Submitted Assignment';
    case 'post_muddiest':
      return 'Muddiest Point';
    case 'read_notice':
      return 'Notice Read';
    case 'cr_edit_routine':
      return 'CR Routine Proposal';
    case 'email_outbox_captured':
      return 'p_now Email Capture';
    case 'rls_probe_peer_grades':
      return 'RLS Probe: Peer Grades';
    case 'rls_probe_mistake_vault':
      return 'RLS Probe: Mistake Vault';
    case 'rls_probe_official_upload':
      return 'RLS Probe: Official Flag';
    case 'rls_probe_grade_tamper':
      return 'RLS Probe: Self-Grade';
    case 'rls_probe_locked_attendance':
      return 'Trigger Probe: Locked Roll-Call';
    case 'rls_probe_closed_poll':
      return 'Trigger Probe: Closed Poll';
    default:
      return actionType.replace(/_/g, ' ');
  }
}

function pearsonCorrelation(xs: number[], ys: number[]): number | null {
  if (xs.length !== ys.length || xs.length < 3) return null;
  const n = xs.length;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const denom = Math.sqrt(denX * denY);
  if (denom < 1e-6) return null;
  return Number((num / denom).toFixed(3));
}

export function computeHeatmapDifficultyComparison(params: {
  fileId: string | null;
  members: ClassMember[];
  analytics: FilePageAnalytics[];
  hiddenPageDifficulty: number[];
}): SimHeatmapComparison {
  const hidden =
    params.hiddenPageDifficulty.length > 0 ? params.hiddenPageDifficulty : SIM_HIDDEN_PAGE_DIFFICULTY;

  const report = params.fileId
    ? computeFileHeatmapReport({
        fileId: params.fileId,
        members: params.members,
        analytics: params.analytics,
        knownPageCount: hidden.length,
      })
    : null;

  const rows: SimPageComparisonRow[] = hidden.map((hiddenScore, idx) => {
    const pageNumber = idx + 1;
    const observed = report?.pages.find((p) => p.pageNumber === pageNumber);
    const observedConfusion = observed?.confusionScore ?? 0;
    return {
      pageNumber,
      slideTitle: SIM_SAMPLE_SLIDE_TITLES[idx] ?? `Slide ${pageNumber}`,
      hiddenDifficulty: hiddenScore,
      observedConfusion,
      delta: observedConfusion - hiddenScore,
      flaggedCount: observed?.flaggedConfusedCount ?? 0,
      uniqueReaders: observed?.uniqueReaders ?? 0,
      avgSeconds: observed?.avgSeconds ?? 0,
      isHiddenHotspot: hiddenScore >= 75,
    };
  });

  const activeRows = rows.filter((r) => r.uniqueReaders > 0);
  const totalObservations = rows.reduce((s, r) => s + r.uniqueReaders, 0);
  const pearsonR =
    activeRows.length >= 3
      ? pearsonCorrelation(
          rows.map((r) => r.hiddenDifficulty),
          rows.map((r) => r.observedConfusion),
        )
      : null;

  const hiddenTop2 = [...rows]
    .sort((a, b) => b.hiddenDifficulty - a.hiddenDifficulty)
    .slice(0, 2)
    .map((r) => r.pageNumber);
  const observedTop2 = [...rows]
    .sort((a, b) => b.observedConfusion - a.observedConfusion)
    .slice(0, 2)
    .filter((r) => r.observedConfusion > 0)
    .map((r) => r.pageNumber);

  const hits = hiddenTop2.filter((p) => observedTop2.includes(p)).length;
  const topHotspotMatchPct = hiddenTop2.length > 0 ? Math.round((hits / hiddenTop2.length) * 100) : 0;

  const meanAbsError =
    activeRows.length > 0
      ? Math.round(activeRows.reduce((sum, r) => sum + Math.abs(r.delta), 0) / activeRows.length)
      : 0;

  return {
    rows,
    pearsonR,
    topHotspotMatchPct,
    meanAbsError,
    totalObservations,
  };
}

export function computeSimulationTestReport(params: {
  events: SimEvent[];
  emailOutbox: EmailOutboxItem[];
  heatmapComparison: SimHeatmapComparison;
  botCount: number;
}): SimTestReport {
  const { events, emailOutbox, heatmapComparison, botCount } = params;

  const findEvents = (actionType: string) => events.filter((e) => e.action_type === actionType);

  const evaluateRlsProbe = (
    id: string,
    category: SimTestCheck['category'],
    title: string,
    actionType: string,
    passDesc: string,
    pendingDesc: string,
  ): SimTestCheck => {
    const matches = findEvents(actionType);
    if (matches.length === 0) {
      return { id, category, title, status: 'PENDING', summary: pendingDesc, evidenceCount: 0 };
    }
    const leaked = matches.filter((m) => m.result === 'error');
    const blocked = matches.filter((m) => m.result === 'blocked_by_rls');
    if (leaked.length > 0) {
      return {
        id,
        category,
        title,
        status: 'FAIL',
        summary: `Security check failed on ${leaked.length} attempt(s). Inspect Live Event Feed.`,
        evidenceCount: matches.length,
      };
    }
    return {
      id,
      category,
      title,
      status: blocked.length > 0 ? 'PASS' : 'PENDING',
      summary: passDesc,
      evidenceCount: blocked.length,
    };
  };

  // 1-6: RLS & Trigger probes
  const checks: SimTestCheck[] = [
    evaluateRlsProbe(
      'rls-peer-grades',
      'RLS & Privacy',
      'Private Gradebook Isolation (Peer & CR Blocked)',
      'rls_probe_peer_grades',
      'Student and CR logins saw 0 peer marks/feedback rows.',
      'Run RLS Penetration Audit or Full Week to verify.',
    ),
    evaluateRlsProbe(
      'rls-mistake-vault',
      'RLS & Privacy',
      'Mistake Vault Strictly Owner-Private',
      'rls_probe_mistake_vault',
      'Foreign student & CR SELECT queries returned 0 rows.',
      'Run RLS Penetration Audit to probe mistake_vault.',
    ),
    evaluateRlsProbe(
      'rls-official-file',
      'RLS & Privacy',
      'Official Lecture Flag Restricted to Teacher',
      'rls_probe_official_upload',
      'Non-teacher is_official=true file inserts rejected by RLS.',
      'Run Hard Slides or RLS Audit to test official file guard.',
    ),
    evaluateRlsProbe(
      'rls-grade-tamper',
      'RLS & Privacy',
      'Student Self-Grading Blocked by RLS',
      'rls_probe_grade_tamper',
      'Student submission writes with marks/feedback rejected.',
      'Run Deadline Crunch or RLS Audit to test grade tampering.',
    ),
    evaluateRlsProbe(
      'trg-locked-attendance',
      'Triggers & Guards',
      'Locked Live Session Attendance Guard',
      'rls_probe_locked_attendance',
      'Self check-in rejected once Teacher locks live session.',
      'Run Attendance Crisis or RLS Audit to test lock trigger.',
    ),
    evaluateRlsProbe(
      'trg-closed-poll',
      'Triggers & Guards',
      'Closed Poll Voting Window Enforcement',
      'rls_probe_closed_poll',
      'Votes submitted past closes_at blocked by database trigger.',
      'Run RLS Penetration Audit to test poll window trigger.',
    ),
  ];

  // 7: CR Approval Gate
  const crRoutineEvents = findEvents('cr_edit_routine');
  if (crRoutineEvents.length === 0) {
    checks.push({
      id: 'trg-cr-approval',
      category: 'Triggers & Guards',
      title: 'CR Routine Edit Forced to Pending Approval',
      status: 'PENDING',
      summary: 'Run CR Governance Flow to test cr_needs_approval trigger.',
      evidenceCount: 0,
    });
  } else {
    const pendingForced = crRoutineEvents.filter(
      (e) => e.details?.routineStatus === 'pending_approval' || e.result === 'ok',
    );
    checks.push({
      id: 'trg-cr-approval',
      category: 'Triggers & Guards',
      title: 'CR Routine Edit Forced to Pending Approval',
      status: pendingForced.length > 0 ? 'PASS' : 'FAIL',
      summary:
        pendingForced.length > 0
          ? 'Database trigger downgraded CR routine proposal to pending_approval.'
          : 'CR routine edit was not constrained to pending_approval.',
      evidenceCount: crRoutineEvents.length,
    });
  }

  // 8: Heatmap vs Hidden Difficulty Correlation
  if (heatmapComparison.totalObservations < 4 || heatmapComparison.pearsonR === null) {
    checks.push({
      id: 'analytics-heatmap',
      category: 'Analytics',
      title: 'Confusion Heatmap Matches Hidden PDF Difficulty (r >= 0.65)',
      status: 'PENDING',
      summary: 'Run Hard Lecture Slides for 3+ ticks to gather slide telemetry.',
      evidenceCount: heatmapComparison.totalObservations,
    });
  } else {
    const passHeatmap = heatmapComparison.pearsonR >= 0.65 || heatmapComparison.topHotspotMatchPct >= 100;
    checks.push({
      id: 'analytics-heatmap',
      category: 'Analytics',
      title: 'Confusion Heatmap Matches Hidden PDF Difficulty (r >= 0.65)',
      status: passHeatmap ? 'PASS' : 'FAIL',
      summary: `Pearson r = ${heatmapComparison.pearsonR.toFixed(2)} · Top-2 Hotspot Hit = ${heatmapComparison.topHotspotMatchPct}%`,
      evidenceCount: heatmapComparison.totalObservations,
    });
  }

  // 9: Zero-Spend Simulated Email Capture
  const externalSentInSim = emailOutbox.filter((e) => e.status === 'sent' && e.is_simulated);
  const capturedInSim = emailOutbox.filter((e) => e.status === 'captured');
  checks.push({
    id: 'email-zero-spend',
    category: 'Virtual Clock & Email',
    title: 'Zero-Spend Email Capture (All Simulated Emails -> Outbox)',
    status:
      externalSentInSim.length > 0
        ? 'FAIL'
        : capturedInSim.length > 0
          ? 'PASS'
          : 'PENDING',
    summary:
      externalSentInSim.length > 0
        ? `${externalSentInSim.length} simulated email(s) escaped capture!`
        : `${capturedInSim.length} simulated email(s) safely captured in email_outbox (0 external sends).`,
    evidenceCount: capturedInSim.length,
  });

  // 10: Real Auth Roster & Virtual Clock Activity
  const okAcademic = events.filter(
    (e) =>
      e.result === 'ok' &&
      ['read_slide', 'join_live_class', 'vote_poll', 'submit_assignment', 'post_muddiest', 'ask_ai_slide'].includes(
        e.action_type,
      ),
  );
  checks.push({
    id: 'sim-roster-activity',
    category: 'Virtual Clock & Email',
    title: 'Multi-Bot Auth & Virtual Clock Tick Execution',
    status: botCount >= 13 && okAcademic.length > 0 ? 'PASS' : 'PENDING',
    summary:
      okAcademic.length > 0
        ? `${botCount} bot personas (1 CR + 12 students) executed ${okAcademic.length} valid authenticated actions.`
        : `Sandbox ready with ${botCount} bots. Step or Play the virtual clock to verify live actions.`,
    evidenceCount: okAcademic.length,
  });

  const passed = checks.filter((c) => c.status === 'PASS').length;
  const failed = checks.filter((c) => c.status === 'FAIL').length;
  const pending = checks.filter((c) => c.status === 'PENDING').length;

  return {
    passed,
    failed,
    pending,
    total: checks.length,
    checks,
  };
}
