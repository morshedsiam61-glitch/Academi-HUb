import type {
  AttendanceLog,
  AtRiskStudentRow,
  ClassMember,
  LiveSession,
  StudentAttendanceMetrics,
} from '../types/academic';

export interface AttendanceCalculationInput {
  sessions: LiveSession[];
  logs: AttendanceLog[];
  memberId: string;
  pNow?: Date | string;
  remainingSessions?: number;
  targetPct?: number;
  simulatedMisses?: number;
}

export interface SafeSkipProjection extends StudentAttendanceMetrics {
  absent: number;
  projectedPct: number;
  projectedTotal: number;
  classesNeededFor80: number;
  riskTier: 'safe' | 'warning' | 'at_risk';
  evaluatedAtIso: string;
}

/**
 * Resolves a p_now timestamp to epoch ms for virtual-clock / simulation parity.
 */
export function resolvePNowMs(pNow?: Date | string): number {
  if (!pNow) return Date.now();
  if (pNow instanceof Date) return pNow.getTime();
  const parsed = Date.parse(pNow);
  return Number.isNaN(parsed) ? Date.now() : parsed;
}

/**
 * Pure p_now-parameterized attendance and Safe Skip-Buffer calculator.
 * Only sessions with `started_at <= p_now` are counted.
 */
export function computeStudentAttendanceProjection(
  input: AttendanceCalculationInput,
): SafeSkipProjection {
  const pNowMs = resolvePNowMs(input.pNow);
  const remainingSessions = Math.max(0, Math.round(input.remainingSessions ?? 14));
  const targetRatio = Math.min(0.95, Math.max(0.5, (input.targetPct ?? 80) / 100));
  const simulatedMisses = Math.max(0, Math.round(input.simulatedMisses ?? 0));

  const eligibleSessions = input.sessions.filter(
    (s) => Date.parse(s.started_at) <= pNowMs,
  );
  const eligibleIds = new Set(eligibleSessions.map((s) => s.session_id));

  const memberLogs = input.logs.filter(
    (l) => l.member_id === input.memberId && eligibleIds.has(l.session_id),
  );

  const total = eligibleSessions.length;
  const attended = memberLogs.filter((l) => l.status === 'present').length;
  const excused = memberLogs.filter((l) => l.status === 'excused').length;
  const effectivePresent = attended + excused;
  const absent = Math.max(0, total - effectivePresent);

  const percentage =
    total === 0 ? 100 : Math.round((effectivePresent / total) * 1000) / 10;

  // Max consecutive future classes that can be missed while staying >= targetRatio (default 80%)
  const rawSkipBuffer =
    total === 0
      ? Math.floor(remainingSessions * (1 - targetRatio))
      : Math.floor(effectivePresent / targetRatio - total);
  const safeSkipBuffer = Math.max(0, Math.min(remainingSessions, rawSkipBuffer));

  // If below 80%, how many consecutive classes must be attended to restore >= 80%?
  const classesNeededFor80 =
    total === 0 || effectivePresent / total >= targetRatio
      ? 0
      : Math.max(
          1,
          Math.ceil((targetRatio * total - effectivePresent) / (1 - targetRatio)),
        );

  const projectedTotal = total + simulatedMisses;
  const projectedPct =
    projectedTotal === 0
      ? 100
      : Math.round((effectivePresent / projectedTotal) * 1000) / 10;

  const riskTier: 'safe' | 'warning' | 'at_risk' =
    percentage >= 85 ? 'safe' : percentage >= targetRatio * 100 ? 'warning' : 'at_risk';

  return {
    attended,
    total,
    excused,
    absent,
    remainingSessions,
    percentage,
    safeSkipBuffer,
    projectedPct,
    projectedTotal,
    classesNeededFor80,
    riskTier,
    evaluatedAtIso: new Date(pNowMs).toISOString(),
  };
}

/**
 * Builds the Teacher At-Risk Radar for all non-teacher classroom members up to p_now.
 */
export function buildClassAtRiskRadar(params: {
  members: ClassMember[];
  sessions: LiveSession[];
  logs: AttendanceLog[];
  pNow?: Date | string;
  remainingSessions?: number;
}): {
  rows: AtRiskStudentRow[];
  atRiskCount: number;
  warningCount: number;
  safeCount: number;
  classAvgPct: number;
  eligibleSessionCount: number;
} {
  const pNowMs = resolvePNowMs(params.pNow);
  const eligibleSessionCount = params.sessions.filter(
    (s) => Date.parse(s.started_at) <= pNowMs,
  ).length;

  const learners = params.members.filter((m) => m.role !== 'teacher');
  const rows: AtRiskStudentRow[] = learners
    .map((member) => {
      const proj = computeStudentAttendanceProjection({
        sessions: params.sessions,
        logs: params.logs,
        memberId: member.member_id,
        pNow: new Date(pNowMs),
        remainingSessions: params.remainingSessions ?? 14,
      });

      return {
        memberId: member.member_id,
        fullName: member.full_name,
        email: member.email,
        studentRoll: member.student_roll,
        role: member.role,
        totalSessions: proj.total,
        attendedSessions: proj.attended,
        excusedSessions: proj.excused,
        absentSessions: proj.absent,
        attendancePct: proj.percentage,
        safeSkipBuffer: proj.safeSkipBuffer,
        classesNeededFor80: proj.classesNeededFor80,
        riskTier: proj.riskTier,
      };
    })
    .sort((a, b) => a.attendancePct - b.attendancePct || a.fullName.localeCompare(b.fullName));

  const atRiskCount = rows.filter((r) => r.riskTier === 'at_risk').length;
  const warningCount = rows.filter((r) => r.riskTier === 'warning').length;
  const safeCount = rows.filter((r) => r.riskTier === 'safe').length;
  const classAvgPct =
    rows.length === 0
      ? 100
      : Math.round((rows.reduce((sum, r) => sum + r.attendancePct, 0) / rows.length) * 10) / 10;

  return {
    rows,
    atRiskCount,
    warningCount,
    safeCount,
    classAvgPct,
    eligibleSessionCount,
  };
}
