import type {
  ClassMember,
  ConfusionTier,
  FileHeatmapReport,
  FilePageAnalytics,
  PageHeatmapDatum,
} from '../types/academic';

export function formatDurationSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins < 60) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hrs}h ${remMins}m`;
}

export function getTierFromScore(score: number): ConfusionTier {
  if (score >= 65) return 'red';
  if (score >= 35) return 'yellow';
  return 'green';
}

export function getTierColorHex(tier: ConfusionTier): string {
  switch (tier) {
    case 'red':
      return '#EF4444';
    case 'yellow':
      return '#F59E0B';
    case 'green':
      return '#10B981';
  }
}

export function getTierLabel(tier: ConfusionTier): string {
  switch (tier) {
    case 'red':
      return 'High Confusion';
    case 'yellow':
      return 'Moderate Friction';
    case 'green':
      return 'Clear';
  }
}

/**
 * Computes weighted per-page confusion scores (0-100) and the Unopened Students Roster.
 *
 * Weights:
 * - Explicit "I'm stuck on this page" flags (up to 48 pts)
 * - Back-and-forth revisit loops per reader (up to 24 pts)
 * - AI queries triggered on page (up to 16 pts)
 * - Excess active reading seconds above deck median (up to 12 pts)
 */
export function computeFileHeatmapReport(params: {
  fileId: string;
  members: ClassMember[];
  analytics: FilePageAnalytics[];
  knownPageCount?: number;
}): FileHeatmapReport {
  const { fileId, members, analytics, knownPageCount } = params;
  const learners = members.filter((m) => m.role !== 'teacher');
  const learnerIds = new Set(learners.map((m) => m.member_id));

  // Members who have at least one analytics row for this file
  const openedMemberIds = new Set<string>();
  const rowsByPage = new Map<number, FilePageAnalytics[]>();
  let maxPageSeen = knownPageCount ?? 1;

  for (const row of analytics) {
    if (row.file_id !== fileId) continue;
    if (learnerIds.has(row.member_id) && (row.open_count > 0 || row.seconds_spent > 0 || row.flagged_confused)) {
      openedMemberIds.add(row.member_id);
    }
    if (row.page_number > maxPageSeen) {
      maxPageSeen = row.page_number;
    }
    const bucket = rowsByPage.get(row.page_number) ?? [];
    bucket.push(row);
    rowsByPage.set(row.page_number, bucket);
  }

  const totalPages = Math.max(1, maxPageSeen);
  const unopenedStudents = learners
    .filter((m) => !openedMemberIds.has(m.member_id))
    .sort((a, b) => (a.student_roll ?? a.full_name).localeCompare(b.student_roll ?? b.full_name));

  // Compute median active reading seconds across active pages to normalize dwell time fairly
  const avgSecList: number[] = [];
  for (let p = 1; p <= totalPages; p += 1) {
    const rows = rowsByPage.get(p) ?? [];
    if (rows.length > 0) {
      const avgSec = rows.reduce((s, r) => s + r.seconds_spent, 0) / rows.length;
      avgSecList.push(avgSec);
    }
  }
  avgSecList.sort((a, b) => a - b);
  const medianSeconds =
    avgSecList.length > 0
      ? Math.max(25, avgSecList[Math.floor(avgSecList.length / 2)])
      : 45;

  const pages: PageHeatmapDatum[] = [];

  for (let p = 1; p <= totalPages; p += 1) {
    const rows = rowsByPage.get(p) ?? [];
    const uniqueReaders = new Set(rows.map((r) => r.member_id)).size;
    const openCount = rows.reduce((s, r) => s + r.open_count, 0);
    const totalSeconds = rows.reduce((s, r) => s + r.seconds_spent, 0);
    const avgSeconds = uniqueReaders > 0 ? Math.round(totalSeconds / uniqueReaders) : 0;
    const revisitCount = rows.reduce((s, r) => s + r.revisit_count, 0);
    const aiQueriesOnPage = rows.reduce((s, r) => s + r.ai_queries_on_page, 0);
    const flaggedConfusedCount = rows.filter((r) => r.flagged_confused).length;

    let confusionScore = 0;
    if (uniqueReaders > 0) {
      const denom = Math.max(1, uniqueReaders);
      const stuckRatio = flaggedConfusedCount / denom;
      const revisitsPerReader = revisitCount / denom;
      const aiPerReader = aiQueriesOnPage / denom;
      const excessTimeRatio = Math.max(0, (avgSeconds - medianSeconds) / medianSeconds);

      const stuckPts = Math.min(48, stuckRatio * 72);
      const revisitPts = Math.min(24, revisitsPerReader * 9.5);
      const aiPts = Math.min(16, aiPerReader * 8);
      const dwellPts = Math.min(12, excessTimeRatio * 8.5);

      confusionScore = Math.round(Math.min(100, Math.max(4, stuckPts + revisitPts + aiPts + dwellPts)));
    }

    pages.push({
      pageNumber: p,
      openCount,
      uniqueReaders,
      totalSeconds,
      avgSeconds,
      revisitCount,
      aiQueriesOnPage,
      flaggedConfusedCount,
      confusionScore,
      tier: getTierFromScore(confusionScore),
    });
  }

  const activePages = pages.filter((p) => p.uniqueReaders > 0);
  const avgConfusionScore =
    activePages.length > 0
      ? Math.round(activePages.reduce((s, p) => s + p.confusionScore, 0) / activePages.length)
      : 0;

  return {
    fileId,
    totalPages,
    enrolledLearnerCount: learners.length,
    openedLearnerCount: openedMemberIds.size,
    unopenedStudents,
    pages,
    hotspotCount: pages.filter((p) => p.tier === 'red').length,
    avgConfusionScore,
  };
}
