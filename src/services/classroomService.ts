import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  AiChatMessage,
  AiToolKind,
  AssignmentSubmission,
  AttendanceLog,
  AttendanceStatus,
  BroadcastDraft,
  ClassMember,
  Classroom,
  ClassroomAssignment,
  ClassroomFile,
  ClassroomMembership,
  ClassroomPoll,
  ClassroomSnapshot,
  DayOfWeek,
  DeadlineReminderPreview,
  FilePageAnalytics,
  FileProcessingResult,
  LiveSession,
  LiveSessionConfusedSignal,
  MemberRole,
  MistakeVaultEntry,
  MuddiestPoint,
  Notice,
  ProjectTeam,
  ProjectTeamTask,
  RoutineSlot,
  RubricCriterion,
  UserProfile,
  VivaQueueEntry,
} from '../types/academic';
import {
  buildLocalClassroomAiReply,
  previewAddMistakeEntry,
  previewAddMuddiestPoint,
  previewApprovePostClassNotes,
  previewAppointRole,
  previewCreateAssignment,
  previewCreateClassroom,
  previewCreateNotice,
  previewCreatePoll,
  previewCreateProjectTeam,
  previewDeleteFile,
  previewDeleteMistakeEntry,
  previewDeleteMuddiestPoint,
  previewDeleteRoutine,
  previewDraftCrBroadcast,
  previewEndLiveSession,
  previewEvaluateDeadlineReminders,
  previewGeneratePostClassNotes,
  previewGetFilePageAnalytics,
  previewGetFilePdfBytes,
  previewGetMemberships,
  previewGetSnapshot,
  previewGradeSubmission,
  previewInitializeVivaQueue,
  previewJoinClassroom,
  previewMarkNoticeRead,
  previewRecordAttendance,
  previewRecordPageAnalytics,
  previewRequestVivaSwap,
  previewResolveRoutineApproval,
  previewRespondVivaSwap,
  previewSetLiveSessionLock,
  previewSetProjectTeamLocked,
  previewStartLiveSession,
  previewSubmitAssignment,
  previewToggleConfused,
  previewToggleMuddiestVote,
  previewToggleProjectTeamMembership,
  previewTriggerProcessFile,
  previewUpdateClassSettings,
  previewUpdateProjectTeamChecklist,
  previewUploadFile,
  previewUpsertRoutine,
  previewVotePoll,
} from './previewStore';
import {
  loadClassroomSnapshotOffline,
  saveClassroomSnapshotOffline,
} from './offlineCache';
import { computeStudentAttendanceProjection } from '../utils/attendanceCalculator';

const STORAGE_BUCKET = 'classroom-files';
const MAX_PDF_BYTES = 25 * 1024 * 1024; // 25 MiB

export async function fetchMemberships(user: UserProfile): Promise<ClassroomMembership[]> {
  if (!isSupabaseConfigured || !supabase || user.isPreviewUser) {
    return previewGetMemberships(user.id);
  }

  const { data, error } = await supabase
    .from('class_members')
    .select(
      `
      member_id, class_id, auth_user_id, student_roll, full_name, email, role, is_simulated, joined_at,
      classes (
        class_id, course_code, section_name, join_code, ai_hint_mode, cr_needs_approval, is_simulated, owner_user_id, created_at
      )
    `,
    )
    .eq('auth_user_id', user.id)
    .order('joined_at', { ascending: true });

  if (error) throw new Error(error.message);

  return (data ?? [])
    .map((row) => {
      const clsRaw = Array.isArray(row.classes) ? row.classes[0] : row.classes;
      if (!clsRaw) return null;
      const member: ClassMember = {
        member_id: row.member_id,
        class_id: row.class_id,
        auth_user_id: row.auth_user_id,
        student_roll: row.student_roll,
        full_name: row.full_name,
        email: row.email,
        role: row.role as MemberRole,
        is_simulated: row.is_simulated,
        joined_at: row.joined_at,
      };
      return { classroom: clsRaw as Classroom, member };
    })
    .filter((m): m is ClassroomMembership => m !== null);
}

export async function fetchClassroomSnapshot(
  classId: string,
  currentMember: ClassMember,
  isPreviewUser?: boolean,
  pNow?: Date | string,
): Promise<ClassroomSnapshot> {
  if (!isSupabaseConfigured || !supabase || isPreviewUser) {
    const snap = previewGetSnapshot(classId, currentMember.member_id);
    saveClassroomSnapshotOffline(classId, snap);
    return snap;
  }

  const pNowIso =
    pNow instanceof Date
      ? pNow.toISOString()
      : typeof pNow === 'string' && !Number.isNaN(Date.parse(pNow))
        ? new Date(pNow).toISOString()
        : new Date().toISOString();

  try {
    const [
      membersRes,
      noticesRes,
      readsRes,
      routinesRes,
      filesRes,
      pollsRes,
      pollVotesRes,
      assignmentsRes,
      vivaRes,
      mistakeRes,
      muddiestRes,
      muddiestVotesRes,
      liveSessionsRes,
      attRes,
    ] = await Promise.all([
      supabase
        .from('class_members')
        .select('*')
        .eq('class_id', classId)
        .order('role', { ascending: true }),
      supabase
        .from('notices')
        .select('*')
        .eq('class_id', classId)
        .order('created_at', { ascending: false }),
      supabase.from('notice_reads').select('notice_id, member_id'),
      supabase
        .from('routines')
        .select('*')
        .eq('class_id', classId)
        .order('start_time', { ascending: true }),
      supabase
        .from('files')
        .select('*')
        .eq('class_id', classId)
        .order('created_at', { ascending: false }),
      supabase
        .from('polls')
        .select('*')
        .eq('class_id', classId)
        .order('closes_at', { ascending: false }),
      supabase.from('poll_votes').select('poll_id, member_id, selected_option'),
      supabase
        .from('assignments')
        .select('assign_id, class_id, title, rubric_rules, due_at, created_at')
        .eq('class_id', classId)
        .order('due_at', { ascending: true }),
      supabase
        .from('viva_queue')
        .select('queue_id, class_id, member_id, serial_no, swap_target_id, created_at')
        .eq('class_id', classId)
        .order('serial_no', { ascending: true }),
      supabase
        .from('student_mistake_vault')
        .select('mistake_id, member_id, file_id, concept_tag, created_at')
        .eq('member_id', currentMember.member_id)
        .order('created_at', { ascending: false }),
      supabase
        .from('muddiest_points')
        .select('doubt_id, file_id, class_id, topic_note, upvote_count, created_at')
        .eq('class_id', classId)
        .order('upvote_count', { ascending: false }),
      supabase
        .from('muddiest_votes')
        .select('doubt_id, member_id')
        .eq('member_id', currentMember.member_id),
      supabase
        .from('live_sessions')
        .select('*')
        .eq('class_id', classId)
        .order('started_at', { ascending: false }),
      supabase.rpc('calculate_member_attendance', {
        p_class_id: classId,
        p_member_id: currentMember.member_id,
        p_now: pNowIso,
      }),
    ]);

    if (membersRes.error) throw new Error(membersRes.error.message);
    if (noticesRes.error) throw new Error(noticesRes.error.message);
    if (routinesRes.error) throw new Error(routinesRes.error.message);
    if (filesRes.error) throw new Error(filesRes.error.message);

  const liveSessions = (liveSessionsRes.data ?? []) as LiveSession[];
  const sessionIds = liveSessions.map((s) => s.session_id);

  let attendanceLogs: AttendanceLog[] = [];
  let confusedSignals: LiveSessionConfusedSignal[] = [];
  if (sessionIds.length > 0) {
    const [logsRes, confRes] = await Promise.all([
      supabase
        .from('attendance_logs')
        .select('session_id, member_id, joined_at, status')
        .in('session_id', sessionIds),
      supabase
        .from('live_session_confused_signals')
        .select('session_id, member_id, flagged_at')
        .in('session_id', sessionIds),
    ]);
    if (!logsRes.error && Array.isArray(logsRes.data)) {
      attendanceLogs = logsRes.data as AttendanceLog[];
    }
    if (!confRes.error && Array.isArray(confRes.data)) {
      confusedSignals = confRes.data as LiveSessionConfusedSignal[];
    }
  }

  const members = (membersRes.data ?? []) as ClassMember[];
  const memberById = new Map(members.map((m) => [m.member_id, m]));

  const readsMap = new Map<string, string[]>();
  for (const r of readsRes.data ?? []) {
    const list = readsMap.get(r.notice_id) ?? [];
    list.push(r.member_id);
    readsMap.set(r.notice_id, list);
  }

  const notices: Notice[] = (noticesRes.data ?? []).map((n) => ({
    notice_id: n.notice_id,
    class_id: n.class_id,
    posted_by: n.posted_by,
    author_name: memberById.get(n.posted_by)?.full_name ?? 'Faculty',
    author_role: memberById.get(n.posted_by)?.role ?? 'teacher',
    title: n.title,
    body: n.body,
    is_urgent: n.is_urgent,
    created_at: n.created_at,
    read_member_ids: readsMap.get(n.notice_id) ?? [],
  }));

  const routines: RoutineSlot[] = (routinesRes.data ?? []).map((r) => ({
    routine_id: r.routine_id,
    class_id: r.class_id,
    day_of_week: r.day_of_week as DayOfWeek,
    start_time: String(r.start_time).slice(0, 5),
    end_time: r.end_time ? String(r.end_time).slice(0, 5) : '',
    room_no: r.room_no,
    topic_label: r.topic_label ?? 'Lecture',
    updated_by: r.updated_by,
    updated_by_name: memberById.get(r.updated_by)?.full_name ?? 'Staff',
    updated_by_role: memberById.get(r.updated_by)?.role ?? 'teacher',
    status: r.status,
    updated_at: r.updated_at,
  }));

  const attRow = Array.isArray(attRes.data) ? attRes.data[0] : null;
  const total = Number(attRow?.total_sessions ?? 0);
  const attended = Number(attRow?.attended_sessions ?? 0);
  const excused = Number(attRow?.excused_sessions ?? 0);
  const percentage = Number(attRow?.attendance_pct ?? 100);
  const effectivePresent = attended + excused;
  const remainingSessions = 14;
  const safeSkipBuffer =
    total === 0
      ? 3
      : Math.max(0, Math.min(remainingSessions, Math.floor(effectivePresent / 0.8 - total)));

  const files: ClassroomFile[] = (filesRes.data ?? []).map((f) => ({
    file_id: f.file_id,
    class_id: f.class_id,
    title: f.title,
    file_url: f.file_url,
    is_official: Boolean(f.is_official),
    ai_summary: f.ai_summary ?? null,
    uploaded_by: f.uploaded_by,
    uploader_name: memberById.get(f.uploaded_by)?.full_name ?? 'Member',
    uploader_role: memberById.get(f.uploaded_by)?.role ?? 'student',
    created_at: f.created_at,
  }));

  const allPollVotes = pollVotesRes.data ?? [];
  const polls: ClassroomPoll[] = (pollsRes.data ?? []).map((p) => {
    const opts: string[] = Array.isArray(p.options)
      ? p.options.map((opt: unknown) => String(opt))
      : [];
    const votes = allPollVotes.filter((v) => v.poll_id === p.poll_id);
    const voteCounts = opts.map(
      (_opt: string, idx: number) => votes.filter((v) => v.selected_option === idx).length,
    );
    const mine = votes.find((v) => v.member_id === currentMember.member_id);
    return {
      poll_id: p.poll_id,
      class_id: p.class_id,
      created_by: p.created_by,
      question: p.question,
      options: opts,
      is_anonymous: Boolean(p.is_anonymous),
      closes_at: p.closes_at,
      created_at: p.created_at,
      vote_counts: voteCounts,
      total_votes: votes.length,
      my_selected_option: mine ? mine.selected_option : null,
    };
  });

    const assignments: ClassroomAssignment[] = (assignmentsRes.data ?? []).map((a) => {
      const rawRules = Array.isArray(a.rubric_rules) ? a.rubric_rules : [];
      const rubric_rules: RubricCriterion[] = rawRules
        .map((r: Record<string, unknown>, idx: number) => ({
          id: typeof r?.id === 'string' ? r.id : `r-${idx + 1}`,
          label: typeof r?.label === 'string' ? r.label : `Criterion ${idx + 1}`,
          maxPoints: Number(r?.maxPoints ?? r?.max_points ?? 25),
          description: typeof r?.description === 'string' ? r.description : undefined,
        }))
        .filter((r: RubricCriterion) => r.label.trim().length > 0);
      return {
        assign_id: a.assign_id,
        class_id: a.class_id,
        title: a.title,
        rubric_rules,
        due_at: a.due_at,
        created_at: a.created_at,
      };
    });

    const assignIds = assignments.map((a) => a.assign_id);
    let submissions: AssignmentSubmission[] = [];
    let projectTeams: ProjectTeam[] = [];
    if (assignIds.length > 0) {
      const [subsRes, teamsRes] = await Promise.all([
        supabase
          .from('submissions')
          .select('assign_id, member_id, file_url, similarity_pct, marks, feedback, submitted_at')
          .in('assign_id', assignIds),
        supabase
          .from('project_teams')
          .select('team_id, assign_id, team_name, member_ids, task_checklist, is_locked, created_at')
          .in('assign_id', assignIds)
          .order('created_at', { ascending: true }),
      ]);
      if (!subsRes.error && Array.isArray(subsRes.data)) {
        submissions = subsRes.data.map((s) => ({
          assign_id: s.assign_id,
          member_id: s.member_id,
          student_name: memberById.get(s.member_id)?.full_name ?? 'Student',
          student_roll: memberById.get(s.member_id)?.student_roll ?? null,
          file_url: s.file_url,
          similarity_pct: s.similarity_pct !== null ? Number(s.similarity_pct) : null,
          marks: s.marks !== null ? Number(s.marks) : null,
          feedback: s.feedback ?? null,
          submitted_at: s.submitted_at,
        }));
      }
      if (!teamsRes.error && Array.isArray(teamsRes.data)) {
        projectTeams = teamsRes.data.map((t) => ({
          team_id: t.team_id,
          assign_id: t.assign_id,
          team_name: t.team_name,
          member_ids: Array.isArray(t.member_ids) ? (t.member_ids as string[]) : [],
          task_checklist: Array.isArray(t.task_checklist) ? (t.task_checklist as ProjectTeamTask[]) : [],
          is_locked: Boolean(t.is_locked),
          created_at: t.created_at,
        }));
      }
    }

    const vivaQueue: VivaQueueEntry[] = (!vivaRes.error && Array.isArray(vivaRes.data))
      ? (vivaRes.data as VivaQueueEntry[])
      : [];

    const mistakeVault: MistakeVaultEntry[] = (!mistakeRes.error && Array.isArray(mistakeRes.data))
      ? (mistakeRes.data as MistakeVaultEntry[])
      : [];

    const myMuddiestVotes = new Set(
      (!muddiestVotesRes.error && Array.isArray(muddiestVotesRes.data)
        ? muddiestVotesRes.data.map((v: { doubt_id: string }) => v.doubt_id)
        : []),
    );
    const muddiestPoints: MuddiestPoint[] = (!muddiestRes.error && Array.isArray(muddiestRes.data))
      ? muddiestRes.data.map((mp) => ({
          doubt_id: mp.doubt_id,
          file_id: mp.file_id ?? null,
          class_id: mp.class_id,
          topic_note: mp.topic_note,
          upvote_count: Number(mp.upvote_count ?? 0),
          has_my_vote: myMuddiestVotes.has(mp.doubt_id),
          created_at: mp.created_at,
        }))
      : [];

    const snapshot: ClassroomSnapshot = {
      members,
      notices,
      routines,
      files,
      polls,
      assignments,
      submissions,
      vivaQueue,
      mistakeVault,
      projectTeams,
      muddiestPoints,
      liveSessions,
      attendanceLogs,
      confusedSignals,
      attendanceMetrics: {
        attended,
        total,
        excused,
        remainingSessions,
        percentage,
        safeSkipBuffer,
      },
      offlineCachedAt: null,
    };

    saveClassroomSnapshotOffline(classId, snapshot);
    return snapshot;
  } catch (err) {
    const cached = loadClassroomSnapshotOffline(classId);
    if (cached) {
      return {
        ...cached.snapshot,
        offlineCachedAt: cached.cachedAt,
      };
    }
    throw err;
  }
}

export async function createClassroomAction(params: {
  user: UserProfile;
  courseCode: string;
  sectionName: string;
  crNeedsApproval: boolean;
  aiHintMode: boolean;
}): Promise<ClassroomMembership> {
  if (!isSupabaseConfigured || !supabase || params.user.isPreviewUser) {
    return previewCreateClassroom(params);
  }

  const { data: cls, error } = await supabase.rpc('create_classroom', {
    p_course_code: params.courseCode,
    p_section_name: params.sectionName,
    p_full_name: params.user.fullName,
    p_email: params.user.email,
    p_cr_needs_approval: params.crNeedsApproval,
    p_ai_hint_mode: params.aiHintMode,
  });

  if (error || !cls) {
    throw new Error(error?.message ?? 'Could not create classroom');
  }

  const memberships = await fetchMemberships(params.user);
  const created = memberships.find((m) => m.classroom.class_id === cls.class_id);
  if (!created) throw new Error('Classroom created, but membership could not be loaded.');
  return created;
}

export async function joinClassroomAction(params: {
  user: UserProfile;
  joinCode: string;
  studentRoll?: string;
}): Promise<ClassroomMembership> {
  if (!isSupabaseConfigured || !supabase || params.user.isPreviewUser) {
    return previewJoinClassroom(params);
  }

  const { data: memberRow, error } = await supabase.rpc('join_classroom_by_code', {
    p_join_code: params.joinCode,
    p_full_name: params.user.fullName,
    p_email: params.user.email,
    p_student_roll: params.studentRoll ?? null,
  });

  if (error || !memberRow) {
    throw new Error(error?.message ?? 'Could not join classroom with that code.');
  }

  const memberships = await fetchMemberships(params.user);
  const joined = memberships.find((m) => m.classroom.class_id === memberRow.class_id);
  if (!joined) throw new Error('Joined classroom, but details could not be loaded.');
  return joined;
}

export async function updateClassSettingsAction(params: {
  classId: string;
  actorMember: ClassMember;
  updates: Partial<Pick<Classroom, 'ai_hint_mode' | 'cr_needs_approval'>>;
  isPreviewUser?: boolean;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    previewUpdateClassSettings(params.classId, params.actorMember, params.updates);
    return;
  }

  const { error } = await supabase
    .from('classes')
    .update(params.updates)
    .eq('class_id', params.classId);

  if (error) throw new Error(error.message);
}

export async function appointMemberRoleAction(params: {
  classId: string;
  actorMember: ClassMember;
  targetMemberId: string;
  nextRole: Extract<MemberRole, 'monitor' | 'student'>;
  isPreviewUser?: boolean;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    previewAppointRole(
      params.classId,
      params.actorMember,
      params.targetMemberId,
      params.nextRole,
    );
    return;
  }

  const { error } = await supabase
    .from('class_members')
    .update({ role: params.nextRole })
    .eq('class_id', params.classId)
    .eq('member_id', params.targetMemberId);

  if (error) throw new Error(error.message);
}

export async function createNoticeAction(params: {
  classId: string;
  actorMember: ClassMember;
  title: string;
  body: string;
  isUrgent: boolean;
  isPreviewUser?: boolean;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    previewCreateNotice(params);
    return;
  }

  const { data: inserted, error } = await supabase
    .from('notices')
    .insert({
      class_id: params.classId,
      posted_by: params.actorMember.member_id,
      title: params.title.trim(),
      body: params.body.trim(),
      is_urgent: params.isUrgent,
    })
    .select('notice_id')
    .single();

  if (error) throw new Error(error.message);

  if (inserted?.notice_id) {
    await supabase.from('notice_reads').insert({
      notice_id: inserted.notice_id,
      member_id: params.actorMember.member_id,
    });
  }
}

export async function markNoticeReadAction(params: {
  noticeId: string;
  memberId: string;
  isPreviewUser?: boolean;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    previewMarkNoticeRead(params.noticeId, params.memberId);
    return;
  }

  const { error } = await supabase.from('notice_reads').upsert(
    {
      notice_id: params.noticeId,
      member_id: params.memberId,
    },
    { onConflict: 'notice_id,member_id' },
  );

  if (error) throw new Error(error.message);
}

export async function upsertRoutineSlotAction(params: {
  classId: string;
  actorMember: ClassMember;
  routineId?: string;
  dayOfWeek: DayOfWeek;
  startTime: string;
  endTime: string;
  roomNo: string;
  topicLabel: string;
  isPreviewUser?: boolean;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    previewUpsertRoutine(params);
    return;
  }

  const payload = {
    class_id: params.classId,
    day_of_week: params.dayOfWeek,
    start_time: params.startTime,
    end_time: params.endTime || null,
    room_no: params.roomNo.trim(),
    topic_label: params.topicLabel.trim() || 'Lecture',
    updated_by: params.actorMember.member_id,
  };

  if (params.routineId) {
    const { error } = await supabase
      .from('routines')
      .update(payload)
      .eq('routine_id', params.routineId)
      .eq('class_id', params.classId);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase.from('routines').insert(payload);
    if (error) throw new Error(error.message);
  }
}

export async function resolveRoutineApprovalAction(params: {
  classId: string;
  actorMember: ClassMember;
  routineId: string;
  decision: 'approve' | 'reject';
  isPreviewUser?: boolean;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    previewResolveRoutineApproval(params);
    return;
  }

  if (params.decision === 'approve') {
    const { error } = await supabase
      .from('routines')
      .update({
        status: 'published',
        updated_by: params.actorMember.member_id,
      })
      .eq('routine_id', params.routineId)
      .eq('class_id', params.classId);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase
      .from('routines')
      .delete()
      .eq('routine_id', params.routineId)
      .eq('class_id', params.classId);
    if (error) throw new Error(error.message);
  }
}

export async function deleteRoutineSlotAction(params: {
  classId: string;
  actorMember: ClassMember;
  routineId: string;
  isPreviewUser?: boolean;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    previewDeleteRoutine(params.classId, params.actorMember, params.routineId);
    return;
  }

  const { error } = await supabase
    .from('routines')
    .delete()
    .eq('routine_id', params.routineId)
    .eq('class_id', params.classId);
  if (error) throw new Error(error.message);
}

// ============================================================================
// Phase 2: Private Storage PDF Upload, Edge Function Invoke & Page Analytics
// ============================================================================

export async function uploadClassroomFileAction(params: {
  classId: string;
  actorMember: ClassMember;
  title: string;
  file: File;
  isPreviewUser?: boolean;
}): Promise<{ file: ClassroomFile; processing: FileProcessingResult }> {
  const isPdf =
    params.file.type === 'application/pdf' ||
    params.file.name.toLowerCase().endsWith('.pdf');
  if (!isPdf) {
    throw new Error('Only PDF slide decks (.pdf) are accepted.');
  }
  if (params.file.size <= 0 || params.file.size > MAX_PDF_BYTES) {
    throw new Error('PDF file must be smaller than 25 MB.');
  }

  const trimmedTitle = params.title.trim();
  if (!trimmedTitle) {
    throw new Error('Please enter a title for the lecture slides.');
  }

  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    return previewUploadFile({
      classId: params.classId,
      actorMember: params.actorMember,
      title: trimmedTitle,
      file: params.file,
    });
  }

  const randomId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const storagePath = `${params.classId}/${randomId}.pdf`;

  // 1. Upload binary to private Supabase Storage bucket
  const { error: uploadErr } = await supabase.storage
    .from(STORAGE_BUCKET)
    .upload(storagePath, params.file, {
      contentType: 'application/pdf',
      cacheControl: '3600',
      upsert: false,
    });

  if (uploadErr) {
    throw new Error(
      uploadErr.message.includes('Bucket not found') || uploadErr.message.includes('row-level security')
        ? `Storage upload failed (${uploadErr.message}). Run supabase/phase2_storage_and_triggers.sql in your Supabase SQL Editor first.`
        : uploadErr.message,
    );
  }

  // 2. Insert metadata into public.files (trg_files_enforce_official sets is_official server-side)
  const { data: inserted, error: insertErr } = await supabase
    .from('files')
    .insert({
      class_id: params.classId,
      title: trimmedTitle,
      file_url: storagePath,
      uploaded_by: params.actorMember.member_id,
    })
    .select('*')
    .single();

  if (insertErr || !inserted) {
    // Clean up orphaned Storage object if DB insert fails
    await supabase.storage.from(STORAGE_BUCKET).remove([storagePath]);
    throw new Error(insertErr?.message ?? 'Could not save file metadata.');
  }

  const record: ClassroomFile = {
    file_id: inserted.file_id,
    class_id: inserted.class_id,
    title: inserted.title,
    file_url: inserted.file_url,
    is_official: Boolean(inserted.is_official),
    ai_summary: inserted.ai_summary ?? null,
    uploaded_by: inserted.uploaded_by,
    uploader_name: params.actorMember.full_name,
    uploader_role: params.actorMember.role,
    created_at: inserted.created_at,
  };

  // 3. Auto-invoke process-file-upload Edge Function (non-fatal if not yet deployed)
  const processing = await triggerProcessFileAction({
    fileId: record.file_id,
    isPreviewUser: false,
  });

  if (processing.aiSummary) {
    record.ai_summary = processing.aiSummary;
  }

  return { file: record, processing };
}

export async function triggerProcessFileAction(params: {
  fileId: string;
  isPreviewUser?: boolean;
}): Promise<FileProcessingResult> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    return previewTriggerProcessFile(params.fileId);
  }

  try {
    const { data, error } = await supabase.functions.invoke('process-file-upload', {
      body: { fileId: params.fileId },
    });

    if (error) {
      return {
        processed: false,
        aiSummary: null,
        warning:
          'PDF uploaded, but the process-file-upload Edge Function is not deployed or returned an error. Deploy it to generate Gemini summaries, pgvector chunks, and Resend alerts.',
      };
    }

    return {
      processed: true,
      aiSummary: typeof data?.aiSummary === 'string' ? data.aiSummary : null,
      chunksIndexed: typeof data?.chunksIndexed === 'number' ? data.chunksIndexed : undefined,
      emailsSent: typeof data?.emailsSent === 'number' ? data.emailsSent : undefined,
      emailsCaptured: typeof data?.emailsCaptured === 'number' ? data.emailsCaptured : undefined,
      warning: typeof data?.emailWarning === 'string' ? data.emailWarning : undefined,
    };
  } catch {
    return {
      processed: false,
      aiSummary: null,
      warning:
        'PDF uploaded to private storage. Deploy the process-file-upload Edge Function to enable automated AI summaries and email alerts.',
    };
  }
}

export async function deleteClassroomFileAction(params: {
  classId: string;
  actorMember: ClassMember;
  file: ClassroomFile;
  isPreviewUser?: boolean;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    previewDeleteFile(params.classId, params.actorMember, params.file.file_id);
    return;
  }

  const { error } = await supabase
    .from('files')
    .delete()
    .eq('file_id', params.file.file_id)
    .eq('class_id', params.classId);

  if (error) throw new Error(error.message);

  // Best-effort remove private storage binary after DB delete succeeds
  if (params.file.file_url.startsWith(`${params.classId}/`)) {
    await supabase.storage.from(STORAGE_BUCKET).remove([params.file.file_url]);
  }
}

export async function getFilePdfSourceAction(params: {
  file: ClassroomFile;
  courseCode?: string;
  isPreviewUser?: boolean;
}): Promise<{ signedUrl?: string; bytes?: Uint8Array }> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    return {
      bytes: previewGetFilePdfBytes(params.file, params.courseCode),
    };
  }

  // Private bucket: mint a short-lived signed URL (1 hour) protected by Storage RLS
  const { data, error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .createSignedUrl(params.file.file_url, 3600);

  if (error || !data?.signedUrl) {
    throw new Error(
      error?.message ?? 'Could not create signed URL for this private PDF. Verify Storage RLS policies.',
    );
  }

  return { signedUrl: data.signedUrl };
}

export async function fetchFilePageAnalyticsAction(params: {
  fileId: string;
  actorMember: ClassMember;
  isPreviewUser?: boolean;
}): Promise<FilePageAnalytics[]> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    return previewGetFilePageAnalytics({
      fileId: params.fileId,
      actorMember: params.actorMember,
    });
  }

  let query = supabase
    .from('file_page_analytics')
    .select('*')
    .eq('file_id', params.fileId)
    .order('page_number', { ascending: true });

  if (params.actorMember.role !== 'teacher') {
    query = query.eq('member_id', params.actorMember.member_id);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as FilePageAnalytics[];
}

export async function recordFilePageAnalyticsAction(params: {
  fileId: string;
  memberId: string;
  pageNumber: number;
  openDelta?: number;
  secondsDelta?: number;
  revisitDelta?: number;
  aiQueryDelta?: number;
  flaggedConfused?: boolean;
  isPreviewUser?: boolean;
}): Promise<FilePageAnalytics | null> {
  const openDelta = Math.max(0, Math.round(params.openDelta ?? 0));
  const secondsDelta = Math.max(0, Math.round(params.secondsDelta ?? 0));
  const revisitDelta = Math.max(0, Math.round(params.revisitDelta ?? 0));
  const aiQueryDelta = Math.max(0, Math.round(params.aiQueryDelta ?? 0));
  const hasFlagUpdate = typeof params.flaggedConfused === 'boolean';

  if (
    openDelta === 0 &&
    secondsDelta === 0 &&
    revisitDelta === 0 &&
    aiQueryDelta === 0 &&
    !hasFlagUpdate
  ) {
    return null;
  }

  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    return previewRecordPageAnalytics({
      fileId: params.fileId,
      memberId: params.memberId,
      pageNumber: params.pageNumber,
      openDelta,
      secondsDelta,
      revisitDelta,
      aiQueryDelta,
      flaggedConfused: params.flaggedConfused,
    });
  }

  // Prefer atomic RPC from phase2_storage_and_triggers.sql (SECURITY INVOKER -> enforces RLS)
  const rpcRes = await supabase.rpc('record_file_page_analytics', {
    p_file_id: params.fileId,
    p_member_id: params.memberId,
    p_page_number: params.pageNumber,
    p_open_delta: openDelta,
    p_seconds_delta: secondsDelta,
    p_revisit_delta: revisitDelta,
    p_ai_query_delta: aiQueryDelta,
    p_flagged_confused: hasFlagUpdate ? params.flaggedConfused : null,
  });

  if (!rpcRes.error && rpcRes.data) {
    return rpcRes.data as FilePageAnalytics;
  }

  // Graceful fallback if Phase 2 SQL RPC has not been executed yet: read + upsert directly under RLS
  const { data: existing } = await supabase
    .from('file_page_analytics')
    .select('*')
    .eq('file_id', params.fileId)
    .eq('member_id', params.memberId)
    .eq('page_number', params.pageNumber)
    .maybeSingle();

  const nextRow = {
    file_id: params.fileId,
    member_id: params.memberId,
    page_number: params.pageNumber,
    open_count: (existing?.open_count ?? 0) + openDelta,
    seconds_spent: (existing?.seconds_spent ?? 0) + secondsDelta,
    revisit_count: (existing?.revisit_count ?? 0) + revisitDelta,
    ai_queries_on_page: (existing?.ai_queries_on_page ?? 0) + aiQueryDelta,
    flagged_confused: hasFlagUpdate
      ? Boolean(params.flaggedConfused)
      : Boolean(existing?.flagged_confused ?? false),
    updated_at: new Date().toISOString(),
  };

  const { data: upserted, error: upsertErr } = await supabase
    .from('file_page_analytics')
    .upsert(nextRow, { onConflict: 'file_id,member_id,page_number' })
    .select('*')
    .single();

  if (upsertErr) {
    throw new Error(upsertErr.message);
  }
  return upserted as FilePageAnalytics;
}

// ============================================================================
// Phase 3: Class-Scoped AI Chat Agent, Poll Voting & Email Actions
// ============================================================================

export async function votePollAction(params: {
  pollId: string;
  memberId: string;
  optionIndex: number;
  isPreviewUser?: boolean;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    previewVotePoll(params);
    return;
  }

  const { error } = await supabase.from('poll_votes').upsert(
    {
      poll_id: params.pollId,
      member_id: params.memberId,
      selected_option: params.optionIndex,
      voted_at: new Date().toISOString(),
    },
    { onConflict: 'poll_id,member_id' },
  );

  if (error) {
    throw new Error(error.message);
  }
}

export async function sendClassAiChatAction(params: {
  classroom: Classroom;
  member: ClassMember;
  snapshot: ClassroomSnapshot;
  message: string;
  requestedTool?: AiToolKind;
  contextFileId?: string;
  contextPageNumber?: number;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  isPreviewUser?: boolean;
}): Promise<AiChatMessage> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    if (params.contextFileId && params.contextPageNumber) {
      previewRecordPageAnalytics({
        fileId: params.contextFileId,
        memberId: params.member.member_id,
        pageNumber: params.contextPageNumber,
        aiQueryDelta: 1,
      });
    }
    return buildLocalClassroomAiReply({
      classroom: params.classroom,
      member: params.member,
      snapshot: params.snapshot,
      message: params.message,
      requestedTool: params.requestedTool,
      contextFileId: params.contextFileId,
      contextPageNumber: params.contextPageNumber,
    });
  }

  try {
    const { data, error } = await supabase.functions.invoke('class-ai-chat', {
      body: {
        action: 'chat',
        classId: params.classroom.class_id,
        message: params.message,
        requestedTool: params.requestedTool,
        contextFileId: params.contextFileId,
        contextPageNumber: params.contextPageNumber,
        history: params.history.slice(-6),
      },
    });

    if (!error && data && typeof data.reply === 'string') {
      return {
        id: `msg-ai-${Date.now()}`,
        role: 'assistant',
        content: data.reply,
        createdAt: new Date().toISOString(),
        hintMode: Boolean(data.hintMode),
        toolUsed: data.toolUsed as AiToolKind | undefined,
        citations: Array.isArray(data.citations) ? data.citations : [],
        cards: Array.isArray(data.cards) ? data.cards : [],
      };
    }
  } catch {
    // Fall through to resilient local snapshot handler below
  }

  // Graceful fallback if class-ai-chat Edge Function has not been deployed yet:
  // still mint real signed URLs for Bring Me the File cards from private Storage!
  const signedUrlByFileId: Record<string, string | null> = {};
  for (const f of params.snapshot.files.slice(0, 2)) {
    const { data: signed } = await supabase.storage
      .from(STORAGE_BUCKET)
      .createSignedUrl(f.file_url, 3600);
    signedUrlByFileId[f.file_id] = signed?.signedUrl ?? null;
  }

  return buildLocalClassroomAiReply({
    classroom: params.classroom,
    member: params.member,
    snapshot: params.snapshot,
    message: params.message,
    requestedTool: params.requestedTool,
    contextFileId: params.contextFileId,
    contextPageNumber: params.contextPageNumber,
    signedUrlByFileId,
    fallbackNotice:
      'Deploy the class-ai-chat Edge Function in Supabase to enable live pgvector match_chunks RAG & LLM generation.',
  });
}

export async function emailFileCardAction(params: {
  classId: string;
  fileId: string;
  isPreviewUser?: boolean;
}): Promise<{ status: 'sent' | 'captured'; message: string }> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    return {
      status: 'captured',
      message: 'Captured in simulated email_outbox (Preview Mode).',
    };
  }

  const { data, error } = await supabase.functions.invoke('class-ai-chat', {
    body: {
      action: 'email_file_summary',
      classId: params.classId,
      fileId: params.fileId,
    },
  });

  if (error || !data?.ok) {
    throw new Error(
      error?.message ??
        data?.error ??
        'Deploy class-ai-chat with RESEND_API_KEY to send study summaries to Gmail.',
    );
  }

  const status = data.email?.status === 'captured' ? 'captured' : 'sent';
  return {
    status,
    message:
      status === 'captured'
        ? 'Captured safely in email_outbox (simulated classroom).'
        : 'Study summary & signed PDF link emailed to your inbox.',
  };
}

export async function emailReminderCardAction(params: {
  classId: string;
  title: string;
  dueLabel: string;
  details: string;
  isPreviewUser?: boolean;
}): Promise<{ status: 'sent' | 'captured'; message: string }> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    return {
      status: 'captured',
      message: 'Reminder captured in simulated email_outbox (Preview Mode).',
    };
  }

  const { data, error } = await supabase.functions.invoke('class-ai-chat', {
    body: {
      action: 'email_reminder',
      classId: params.classId,
      title: params.title,
      dueLabel: params.dueLabel,
      details: params.details,
    },
  });

  if (error || !data?.ok) {
    throw new Error(
      error?.message ??
        data?.error ??
        'Deploy class-ai-chat with RESEND_API_KEY to email personal reminders.',
    );
  }

  const status = data.email?.status === 'captured' ? 'captured' : 'sent';
  return {
    status,
    message:
      status === 'captured'
        ? 'Captured safely in email_outbox (simulated classroom).'
        : 'Reminder emailed to your inbox.',
  };
}

// ============================================================================
// Phase 4: Embedded Jitsi Live Class, Auto Roll-Call, Confused, Notes & Radar
// ============================================================================

export async function startLiveSessionAction(params: {
  classId: string;
  courseCode: string;
  actorMember: ClassMember;
  isPreviewUser?: boolean;
}): Promise<LiveSession> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    return previewStartLiveSession(params);
  }

  const nowIso = new Date().toISOString();
  // End any previously active session in this section cleanly
  await supabase
    .from('live_sessions')
    .update({ ended_at: nowIso, is_locked: true })
    .eq('class_id', params.classId)
    .is('ended_at', null);

  const cleanCode = params.courseCode.replace(/[^A-Za-z0-9]/g, '').slice(0, 12) || 'Class';
  const randSuffix = Math.floor(100000 + Math.random() * 899999);
  const roomSlug = `AcademicHub-${cleanCode}-${randSuffix}`;

  const { data: created, error } = await supabase
    .from('live_sessions')
    .insert({
      class_id: params.classId,
      room_slug: roomSlug,
      is_locked: false,
      started_at: nowIso,
    })
    .select('*')
    .single();

  if (error || !created) {
    throw new Error(error?.message ?? 'Could not start live class session.');
  }

  // Record instructor presence automatically
  await supabase.from('attendance_logs').upsert(
    {
      session_id: created.session_id,
      member_id: params.actorMember.member_id,
      joined_at: nowIso,
      status: 'present',
    },
    { onConflict: 'session_id,member_id' },
  );

  return created as LiveSession;
}

export async function setLiveSessionLockAction(params: {
  sessionId: string;
  actorMember: ClassMember;
  isLocked: boolean;
  isPreviewUser?: boolean;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    previewSetLiveSessionLock(params);
    return;
  }

  const { error } = await supabase
    .from('live_sessions')
    .update({ is_locked: params.isLocked })
    .eq('session_id', params.sessionId);

  if (error) throw new Error(error.message);
}

export async function endLiveSessionAction(params: {
  sessionId: string;
  actorMember: ClassMember;
  isPreviewUser?: boolean;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    previewEndLiveSession(params);
    return;
  }

  const { error } = await supabase
    .from('live_sessions')
    .update({
      ended_at: new Date().toISOString(),
      is_locked: true,
    })
    .eq('session_id', params.sessionId);

  if (error) throw new Error(error.message);
}

export async function recordAttendanceAction(params: {
  sessionId: string;
  memberId: string;
  actorMember: ClassMember;
  status: AttendanceStatus;
  isPreviewUser?: boolean;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    previewRecordAttendance(params);
    return;
  }

  // Note: trg_attendance_session_lock in PostgreSQL enforces lock for non-teachers
  const { error } = await supabase.from('attendance_logs').upsert(
    {
      session_id: params.sessionId,
      member_id: params.memberId,
      joined_at: new Date().toISOString(),
      status: params.status,
    },
    { onConflict: 'session_id,member_id' },
  );

  if (error) {
    if (error.message.toLowerCase().includes('locked')) {
      throw new Error('Attendance is locked by the instructor for this live session.');
    }
    throw new Error(error.message);
  }
}

export async function toggleSessionConfusedAction(params: {
  sessionId: string;
  memberId: string;
  isPreviewUser?: boolean;
}): Promise<{ confusionCount: number; isConfused: boolean }> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    return previewToggleConfused(params);
  }

  const { data, error } = await supabase.rpc('toggle_session_confused', {
    p_session_id: params.sessionId,
  });

  if (error) {
    throw new Error(
      error.message.includes('toggle_session_confused')
        ? 'Run supabase/phase4_live_and_attendance.sql in Supabase SQL Editor to enable the anonymous Confused counter RPC.'
        : error.message,
    );
  }

  const row = Array.isArray(data) ? data[0] : data;
  return {
    confusionCount: Number(row?.confusion_count ?? 0),
    isConfused: Boolean(row?.is_confused),
  };
}

export async function generatePostClassNotesAction(params: {
  classId: string;
  courseCode: string;
  sessionId: string;
  lectureHighlights?: string;
  isPreviewUser?: boolean;
}): Promise<{ notes: string; fallback?: boolean }> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    return { notes: previewGeneratePostClassNotes(params) };
  }

  try {
    const { data, error } = await supabase.functions.invoke('live-class-actions', {
      body: {
        action: 'generate_post_class_notes',
        classId: params.classId,
        sessionId: params.sessionId,
        lectureHighlights: params.lectureHighlights,
      },
    });
    if (!error && data?.ok && typeof data.notes === 'string') {
      return { notes: data.notes };
    }
  } catch {
    // Fall through to clean teacher-editable draft stored directly via RLS
  }

  const fallbackDraft = [
    `${params.courseCode} Post-Class Study Notes (${new Date().toLocaleDateString()})`,
    '',
    'Core Lecture Takeaways:',
    params.lectureHighlights?.trim()
      ? `- ${params.lectureHighlights.trim()}`
      : '- Key derivations and live examples covered in today’s session.',
    '',
    'Confusion Checkpoints:',
    '- Review flagged concepts in the official lecture PDF and ask the AI Tutor for practice MCQs.',
    '',
    'Next Steps:',
    '- Complete upcoming assignments and verify your attendance standing in the Safe Skip-Buffer Calculator.',
  ].join('\n');

  await supabase
    .from('live_sessions')
    .update({ ai_auto_notes: fallbackDraft, notes_approved: false })
    .eq('session_id', params.sessionId)
    .eq('class_id', params.classId);

  return { notes: fallbackDraft, fallback: true };
}

export async function approvePostClassNotesAction(params: {
  classId: string;
  actorMember: ClassMember;
  sessionId: string;
  notes: string;
  publishNotice: boolean;
  isPreviewUser?: boolean;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    previewApprovePostClassNotes(params);
    return;
  }

  try {
    const { data, error } = await supabase.functions.invoke('live-class-actions', {
      body: {
        action: 'approve_post_class_notes',
        classId: params.classId,
        sessionId: params.sessionId,
        notes: params.notes,
        publishNotice: params.publishNotice,
      },
    });
    if (!error && data?.ok) return;
  } catch {
    // Direct teacher RLS fallback below
  }

  const { error: updErr } = await supabase
    .from('live_sessions')
    .update({
      ai_auto_notes: params.notes.trim(),
      notes_approved: true,
    })
    .eq('session_id', params.sessionId)
    .eq('class_id', params.classId);

  if (updErr) throw new Error(updErr.message);

  if (params.publishNotice) {
    const dateStr = new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    await supabase.from('notices').insert({
      class_id: params.classId,
      posted_by: params.actorMember.member_id,
      title: `Approved Post-Class Notes (${dateStr})`,
      body: params.notes.trim().slice(0, 3500),
      is_urgent: false,
    });
  }
}

export async function sendLowAttendanceWarningsAction(params: {
  classId: string;
  memberIds?: string[];
  pNow: Date | string;
  isPreviewUser?: boolean;
}): Promise<{
  sentCount: number;
  capturedCount: number;
  skippedCount: number;
  message: string;
}> {
  const pNowIso =
    params.pNow instanceof Date ? params.pNow.toISOString() : new Date(params.pNow).toISOString();

  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    const count = params.memberIds?.length ?? 1;
    return {
      sentCount: 0,
      capturedCount: count,
      skippedCount: 0,
      message: `${count} low-attendance warning email(s) captured in simulated email_outbox (Preview Mode).`,
    };
  }

  const { data, error } = await supabase.functions.invoke('live-class-actions', {
    body: {
      action: 'send_low_attendance_warnings',
      classId: params.classId,
      memberIds: params.memberIds,
      pNow: pNowIso,
    },
  });

  if (error || !data?.ok) {
    throw new Error(
      error?.message ??
        data?.error ??
        'Deploy live-class-actions Edge Function with RESEND_API_KEY to send low-attendance warning emails.',
    );
  }

  const sentCount = Number(data.sentCount ?? 0);
  const capturedCount = Number(data.capturedCount ?? 0);
  const skippedCount = Number(data.skippedCount ?? 0);
  const warning = typeof data.warning === 'string' ? data.warning : '';

  const message =
    capturedCount > 0
      ? `Captured ${capturedCount} warning email(s) safely in email_outbox (simulated classroom).`
      : sentCount > 0
        ? `Sent ${sentCount} low-attendance warning email(s) via Resend.`
        : warning || 'No students below 80% required a warning email for the selected p_now cutoff.';

  return { sentCount, capturedCount, skippedCount, message };
}

export async function evaluateMemberAttendanceAtPNowAction(params: {
  classId: string;
  memberId: string;
  pNow: Date | string;
  sessions: LiveSession[];
  logs: AttendanceLog[];
  remainingSessions: number;
  simulatedMisses: number;
  isPreviewUser?: boolean;
}) {
  // Always compute exact projection locally with p_now, and when online also verify against DB RPC
  const local = computeStudentAttendanceProjection({
    sessions: params.sessions,
    logs: params.logs,
    memberId: params.memberId,
    pNow: params.pNow,
    remainingSessions: params.remainingSessions,
    simulatedMisses: params.simulatedMisses,
  });

  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    return local;
  }

  try {
    const pNowIso =
      params.pNow instanceof Date ? params.pNow.toISOString() : new Date(params.pNow).toISOString();
    const { data, error } = await supabase.rpc('calculate_member_attendance', {
      p_class_id: params.classId,
      p_member_id: params.memberId,
      p_now: pNowIso,
    });
    if (!error && Array.isArray(data) && data[0]) {
      const row = data[0];
      const total = Number(row.total_sessions ?? local.total);
      const attended = Number(row.attended_sessions ?? local.attended);
      const excused = Number(row.excused_sessions ?? local.excused);
      const percentage = Number(row.attendance_pct ?? local.percentage);
      const effectivePresent = attended + excused;
      const absent = Math.max(0, total - effectivePresent);
      const safeSkipBuffer =
        total === 0
          ? Math.floor(params.remainingSessions * 0.2)
          : Math.max(
              0,
              Math.min(params.remainingSessions, Math.floor(effectivePresent / 0.8 - total)),
            );
      const classesNeededFor80 =
        total === 0 || effectivePresent / total >= 0.8
          ? 0
          : Math.max(1, Math.ceil((0.8 * total - effectivePresent) / 0.2));
      const projectedTotal = total + params.simulatedMisses;
      const projectedPct =
        projectedTotal === 0
          ? 100
          : Math.round((effectivePresent / projectedTotal) * 1000) / 10;

      return {
        ...local,
        total,
        attended,
        excused,
        absent,
        percentage,
        safeSkipBuffer,
        classesNeededFor80,
        projectedTotal,
        projectedPct,
        riskTier:
          percentage >= 85 ? ('safe' as const) : percentage >= 80 ? ('warning' as const) : ('at_risk' as const),
      };
    }
  } catch {
    // Use local p_now computation seamlessly
  }

  return local;
}

// ============================================================================
// Phase 5: Polls, Rubric Assignments & Private Gradebook, p_now Cron Deadlines,
// Viva Swaps, Mistake Vault, Project Teams, Muddiest Board, CR Broadcast Copilot
// ============================================================================

export async function createPollAction(params: {
  classId: string;
  actorMember: ClassMember;
  question: string;
  options: string[];
  isAnonymous: boolean;
  closesAt: string;
  isPreviewUser?: boolean;
}): Promise<void> {
  const cleanOptions = params.options.map((o) => o.trim()).filter(Boolean);
  if (cleanOptions.length < 2) {
    throw new Error('Provide at least 2 poll options.');
  }
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    previewCreatePoll({ ...params, options: cleanOptions });
    return;
  }
  const { error } = await supabase.from('polls').insert({
    class_id: params.classId,
    created_by: params.actorMember.member_id,
    question: params.question.trim(),
    options: cleanOptions,
    is_anonymous: params.isAnonymous,
    closes_at: params.closesAt,
  });
  if (error) throw new Error(error.message);
}

export async function createAssignmentAction(params: {
  classId: string;
  actorMember: ClassMember;
  title: string;
  dueAt: string;
  rubricRules: RubricCriterion[];
  isPreviewUser?: boolean;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    previewCreateAssignment(params);
    return;
  }
  const { error } = await supabase.from('assignments').insert({
    class_id: params.classId,
    title: params.title.trim(),
    due_at: params.dueAt,
    rubric_rules: params.rubricRules,
  });
  if (error) throw new Error(error.message);
}

export async function submitAssignmentAction(params: {
  classId: string;
  assignId: string;
  actorMember: ClassMember;
  fileUrl?: string;
  pdfFile?: File | null;
  isPreviewUser?: boolean;
}): Promise<void> {
  let finalUrl = (params.fileUrl ?? '').trim();

  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    if (!finalUrl && params.pdfFile) {
      finalUrl = `submission://${params.assignId}/${params.pdfFile.name}`;
    }
    if (!finalUrl) throw new Error('Attach a PDF or provide a submission link.');
    previewSubmitAssignment({
      assignId: params.assignId,
      actorMember: params.actorMember,
      fileUrl: finalUrl,
    });
    return;
  }

  if (params.pdfFile) {
    const safeName = params.pdfFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `${params.classId}/submissions_${params.assignId}_${params.actorMember.member_id}_${safeName}`;
    const { error: upErr } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(storagePath, params.pdfFile, {
        contentType: params.pdfFile.type || 'application/pdf',
        upsert: true,
      });
    if (upErr) {
      throw new Error(upErr.message);
    }
    finalUrl = storagePath;
  }

  if (!finalUrl) {
    throw new Error('Attach a PDF or enter a submission URL.');
  }

  const { error } = await supabase.from('submissions').upsert(
    {
      assign_id: params.assignId,
      member_id: params.actorMember.member_id,
      file_url: finalUrl,
      submitted_at: new Date().toISOString(),
    },
    { onConflict: 'assign_id,member_id' },
  );
  if (error) throw new Error(error.message);
}

export async function gradeSubmissionAction(params: {
  assignId: string;
  studentMemberId: string;
  actorMember: ClassMember;
  marks: number;
  feedback: string;
  isPreviewUser?: boolean;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    previewGradeSubmission(params);
    return;
  }
  const { error } = await supabase
    .from('submissions')
    .update({
      marks: params.marks,
      feedback: params.feedback.trim() || null,
    })
    .eq('assign_id', params.assignId)
    .eq('member_id', params.studentMemberId);
  if (error) throw new Error(error.message);
}

export async function runDeadlineRemindersAction(params: {
  classId: string;
  pNowIso: string;
  dryRun: boolean;
  isPreviewUser?: boolean;
}): Promise<{
  dueCount: number;
  sent: number;
  captured: number;
  reminders: DeadlineReminderPreview[];
  message: string;
}> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    const reminders = previewEvaluateDeadlineReminders(params.classId, params.pNowIso);
    return {
      dueCount: reminders.length,
      sent: 0,
      captured: params.dryRun ? 0 : reminders.length,
      reminders,
      message: params.dryRun
        ? `${reminders.length} unsubmitted student(s) fall inside the 48h / 24h / 2h reminder windows at p_now.`
        : `Preview Mode: captured ${reminders.length} deadline reminder email(s) at p_now.`,
    };
  }

  const { data, error } = await supabase.functions.invoke('deadline-reminders-cron', {
    body: {
      classId: params.classId,
      pNow: params.pNowIso,
      dryRun: params.dryRun,
    },
  });

  if (error || !data) {
    // Fallback to direct RPC preview for dryRun when Edge Function isn't deployed yet
    if (params.dryRun) {
      const { data: rpcRows, error: rpcErr } = await supabase.rpc('get_pending_deadline_reminders', {
        p_now: params.pNowIso,
      });
      if (!rpcErr && Array.isArray(rpcRows)) {
        const filtered = (rpcRows as DeadlineReminderPreview[]).filter(
          (r) => r.class_id === params.classId,
        );
        return {
          dueCount: filtered.length,
          sent: 0,
          captured: 0,
          reminders: filtered,
          message: `${filtered.length} pending deadline reminder(s) matched at p_now via PostgreSQL RPC.`,
        };
      }
    }
    throw new Error(
      error?.message ||
        'Deploy the deadline-reminders-cron Edge Function and run phase5_operations_and_cron.sql first.',
    );
  }

  const reminders = Array.isArray(data.reminders) ? (data.reminders as DeadlineReminderPreview[]) : [];
  const sent = Number(data.sent ?? 0);
  const captured = Number(data.captured ?? 0);
  const dueCount = Number(data.dueCount ?? data.processed ?? reminders.length);
  const warning = typeof data.warning === 'string' ? ` (${data.warning})` : '';

  return {
    dueCount,
    sent,
    captured,
    reminders,
    message: params.dryRun
      ? `${dueCount} unsent reminder(s) queued for p_now.`
      : `Processed ${dueCount}: ${sent} sent, ${captured} captured in email_outbox.${warning}`,
  };
}

export async function initializeVivaQueueAction(params: {
  classId: string;
  actorMember: ClassMember;
  isPreviewUser?: boolean;
}): Promise<number> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    return previewInitializeVivaQueue(params.classId, params.actorMember);
  }
  const { data, error } = await supabase.rpc('initialize_viva_queue', {
    p_class_id: params.classId,
  });
  if (error) {
    throw new Error(
      error.message.includes('initialize_viva_queue')
        ? 'Run supabase/phase5_operations_and_cron.sql in the Supabase SQL Editor first.'
        : error.message,
    );
  }
  return Number(data ?? 0);
}

export async function requestVivaSwapAction(params: {
  classId: string;
  actorMember: ClassMember;
  targetMemberId: string | null;
  isPreviewUser?: boolean;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    previewRequestVivaSwap(params);
    return;
  }
  const { error } = await supabase
    .from('viva_queue')
    .update({ swap_target_id: params.targetMemberId })
    .eq('class_id', params.classId)
    .eq('member_id', params.actorMember.member_id);
  if (error) throw new Error(error.message);
}

export async function respondVivaSwapAction(params: {
  classId: string;
  actorMember: ClassMember;
  requesterMemberId: string;
  accept: boolean;
  isPreviewUser?: boolean;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    previewRespondVivaSwap(params);
    return;
  }
  const { error } = await supabase.rpc('respond_viva_swap', {
    p_class_id: params.classId,
    p_requester_member_id: params.requesterMemberId,
    p_accept: params.accept,
  });
  if (error) throw new Error(error.message);
}

export async function addMistakeVaultAction(params: {
  memberId: string;
  fileId: string | null;
  conceptTag: string;
  isPreviewUser?: boolean;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    previewAddMistakeEntry(params);
    return;
  }
  const { error } = await supabase.from('student_mistake_vault').insert({
    member_id: params.memberId,
    file_id: params.fileId,
    concept_tag: params.conceptTag.trim(),
  });
  if (error) throw new Error(error.message);
}

export async function deleteMistakeVaultAction(params: {
  memberId: string;
  mistakeId: string;
  isPreviewUser?: boolean;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    previewDeleteMistakeEntry(params.memberId, params.mistakeId);
    return;
  }
  const { error } = await supabase
    .from('student_mistake_vault')
    .delete()
    .eq('mistake_id', params.mistakeId)
    .eq('member_id', params.memberId);
  if (error) throw new Error(error.message);
}

export async function createProjectTeamAction(params: {
  assignId: string;
  teamName: string;
  creatorMemberId: string;
  includeCreator: boolean;
  isPreviewUser?: boolean;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    previewCreateProjectTeam(params);
    return;
  }
  const { error } = await supabase.from('project_teams').insert({
    assign_id: params.assignId,
    team_name: params.teamName.trim(),
    member_ids: params.includeCreator ? [params.creatorMemberId] : [],
    task_checklist: [
      { id: `task-${Date.now()}`, title: 'Define milestones and confirm deliverable scope', done: false },
    ],
    is_locked: false,
  });
  if (error) throw new Error(error.message);
}

export async function toggleProjectTeamMembershipAction(params: {
  teamId: string;
  actorMember: ClassMember;
  join: boolean;
  isPreviewUser?: boolean;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    previewToggleProjectTeamMembership(params);
    return;
  }
  const { error } = await supabase.rpc('toggle_project_team_membership', {
    p_team_id: params.teamId,
    p_join: params.join,
    p_max_size: 4,
  });
  if (error) throw new Error(error.message);
}

export async function updateProjectTeamChecklistAction(params: {
  teamId: string;
  actorMember: ClassMember;
  checklist: ProjectTeamTask[];
  isPreviewUser?: boolean;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    previewUpdateProjectTeamChecklist(params);
    return;
  }
  const { error } = await supabase
    .from('project_teams')
    .update({ task_checklist: params.checklist })
    .eq('team_id', params.teamId);
  if (error) throw new Error(error.message);
}

export async function setProjectTeamLockedAction(params: {
  teamId: string;
  actorMember: ClassMember;
  isLocked: boolean;
  isPreviewUser?: boolean;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    previewSetProjectTeamLocked(params);
    return;
  }
  const { error } = await supabase
    .from('project_teams')
    .update({ is_locked: params.isLocked })
    .eq('team_id', params.teamId);
  if (error) throw new Error(error.message);
}

export async function addMuddiestPointAction(params: {
  classId: string;
  fileId: string | null;
  topicNote: string;
  memberId: string;
  isPreviewUser?: boolean;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    previewAddMuddiestPoint(params);
    return;
  }
  const { data, error } = await supabase
    .from('muddiest_points')
    .insert({
      class_id: params.classId,
      file_id: params.fileId,
      topic_note: params.topicNote.trim(),
    })
    .select('doubt_id')
    .single();
  if (error) throw new Error(error.message);

  if (data?.doubt_id) {
    await supabase.rpc('toggle_muddiest_vote', { p_doubt_id: data.doubt_id });
  }
}

export async function toggleMuddiestVoteAction(params: {
  doubtId: string;
  memberId: string;
  isPreviewUser?: boolean;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    previewToggleMuddiestVote(params.doubtId, params.memberId);
    return;
  }
  const { error } = await supabase.rpc('toggle_muddiest_vote', {
    p_doubt_id: params.doubtId,
  });
  if (error) throw new Error(error.message);
}

export async function deleteMuddiestPointAction(params: {
  actorMember: ClassMember;
  doubtId: string;
  isPreviewUser?: boolean;
}): Promise<void> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    previewDeleteMuddiestPoint(params.actorMember, params.doubtId);
    return;
  }
  const { error } = await supabase
    .from('muddiest_points')
    .delete()
    .eq('doubt_id', params.doubtId);
  if (error) throw new Error(error.message);
}

export async function draftCrBroadcastAction(params: {
  classId: string;
  courseCode: string;
  sectionName: string;
  roughNotes: string;
  tone: 'formal' | 'urgent' | 'friendly';
  isPreviewUser?: boolean;
}): Promise<BroadcastDraft> {
  if (!isSupabaseConfigured || !supabase || params.isPreviewUser) {
    return previewDraftCrBroadcast(params);
  }
  try {
    const { data, error } = await supabase.functions.invoke('cr-broadcast-copilot', {
      body: {
        classId: params.classId,
        roughNotes: params.roughNotes,
        tone: params.tone,
      },
    });
    if (!error && data && typeof data.title === 'string' && typeof data.body === 'string') {
      return {
        title: data.title,
        body: data.body,
        isUrgent: Boolean(data.isUrgent),
        actionItems: Array.isArray(data.actionItems) ? data.actionItems : [],
        fallback: Boolean(data.fallback),
      };
    }
  } catch {
    // Graceful local copilot fallback
  }
  return previewDraftCrBroadcast(params);
}


