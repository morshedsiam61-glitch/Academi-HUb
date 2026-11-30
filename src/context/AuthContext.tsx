import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  addMistakeVaultAction,
  addMuddiestPointAction,
  approvePostClassNotesAction,
  appointMemberRoleAction,
  createAssignmentAction,
  createClassroomAction,
  createNoticeAction,
  createPollAction,
  createProjectTeamAction,
  deleteClassroomFileAction,
  deleteMistakeVaultAction,
  deleteMuddiestPointAction,
  deleteRoutineSlotAction,
  draftCrBroadcastAction,
  endLiveSessionAction,
  fetchClassroomSnapshot,
  fetchMemberships,
  generatePostClassNotesAction,
  gradeSubmissionAction,
  initializeVivaQueueAction,
  joinClassroomAction,
  markNoticeReadAction,
  recordAttendanceAction,
  requestVivaSwapAction,
  resolveRoutineApprovalAction,
  respondVivaSwapAction,
  runDeadlineRemindersAction,
  setLiveSessionLockAction,
  setProjectTeamLockedAction,
  startLiveSessionAction,
  submitAssignmentAction,
  toggleMuddiestVoteAction,
  toggleProjectTeamMembershipAction,
  toggleSessionConfusedAction,
  triggerProcessFileAction,
  updateClassSettingsAction,
  updateProjectTeamChecklistAction,
  uploadClassroomFileAction,
  upsertRoutineSlotAction,
  votePollAction,
} from '../services/classroomService';
import {
  getPreviewSession,
  PREVIEW_ACCOUNTS,
  previewSignIn,
  setPreviewSession,
} from '../services/previewStore';
import type {
  AttendanceStatus,
  BroadcastDraft,
  ClassroomFile,
  ClassroomMembership,
  ClassroomSnapshot,
  DayOfWeek,
  DeadlineReminderPreview,
  FileProcessingResult,
  LiveSession,
  MemberRole,
  ProjectTeamTask,
  RubricCriterion,
  UserProfile,
} from '../types/academic';

const ACTIVE_CLASS_KEY = 'mah_active_class_id_v1';

interface AuthContextValue {
  user: UserProfile | null;
  authLoading: boolean;
  isPreviewMode: boolean;
  memberships: ClassroomMembership[];
  activeClassId: string | null;
  activeMembership: ClassroomMembership | null;
  snapshot: ClassroomSnapshot | null;
  snapshotLoading: boolean;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string, fullName: string) => Promise<void>;
  signInAsPreviewAccount: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
  selectClassroom: (classId: string) => void;
  refreshActiveClassroom: () => Promise<void>;
  createClassroom: (params: {
    courseCode: string;
    sectionName: string;
    crNeedsApproval: boolean;
    aiHintMode: boolean;
  }) => Promise<ClassroomMembership>;
  joinClassroom: (joinCode: string, studentRoll?: string) => Promise<ClassroomMembership>;
  updateClassSettings: (updates: {
    ai_hint_mode?: boolean;
    cr_needs_approval?: boolean;
  }) => Promise<void>;
  appointMemberRole: (
    targetMemberId: string,
    nextRole: Extract<MemberRole, 'monitor' | 'student'>,
  ) => Promise<void>;
  createNotice: (params: { title: string; body: string; isUrgent: boolean }) => Promise<void>;
  markNoticeRead: (noticeId: string) => Promise<void>;
  upsertRoutineSlot: (params: {
    routineId?: string;
    dayOfWeek: DayOfWeek;
    startTime: string;
    endTime: string;
    roomNo: string;
    topicLabel: string;
  }) => Promise<void>;
  resolveRoutineApproval: (routineId: string, decision: 'approve' | 'reject') => Promise<void>;
  deleteRoutineSlot: (routineId: string) => Promise<void>;
  uploadClassroomFile: (params: {
    title: string;
    file: File;
  }) => Promise<{ file: ClassroomFile; processing: FileProcessingResult }>;
  triggerProcessFile: (fileId: string) => Promise<FileProcessingResult>;
  deleteClassroomFile: (file: ClassroomFile) => Promise<void>;
  votePoll: (pollId: string, optionIndex: number) => Promise<void>;
  startLiveSession: () => Promise<LiveSession>;
  setLiveSessionLock: (sessionId: string, isLocked: boolean) => Promise<void>;
  endLiveSession: (sessionId: string) => Promise<void>;
  recordAttendance: (sessionId: string, memberId: string, status: AttendanceStatus) => Promise<void>;
  toggleSessionConfused: (sessionId: string) => Promise<{ confusionCount: number; isConfused: boolean }>;
  generatePostClassNotes: (sessionId: string, lectureHighlights?: string) => Promise<{ notes: string; fallback?: boolean }>;
  approvePostClassNotes: (sessionId: string, notes: string, publishNotice: boolean) => Promise<void>;
  createPoll: (params: { question: string; options: string[]; isAnonymous: boolean; closesAt: string }) => Promise<void>;
  createAssignment: (params: { title: string; dueAt: string; rubricRules: RubricCriterion[] }) => Promise<void>;
  submitAssignment: (params: { assignId: string; fileUrl?: string; pdfFile?: File | null }) => Promise<void>;
  gradeSubmission: (params: { assignId: string; studentMemberId: string; marks: number; feedback: string }) => Promise<void>;
  runDeadlineReminders: (params: { pNowIso: string; dryRun: boolean }) => Promise<{
    dueCount: number;
    sent: number;
    captured: number;
    reminders: DeadlineReminderPreview[];
    message: string;
  }>;
  initializeVivaQueue: () => Promise<number>;
  requestVivaSwap: (targetMemberId: string | null) => Promise<void>;
  respondVivaSwap: (requesterMemberId: string, accept: boolean) => Promise<void>;
  addMistakeVault: (params: { fileId: string | null; conceptTag: string }) => Promise<void>;
  deleteMistakeVault: (mistakeId: string) => Promise<void>;
  createProjectTeam: (params: { assignId: string; teamName: string; includeCreator: boolean }) => Promise<void>;
  toggleProjectTeamMembership: (teamId: string, join: boolean) => Promise<void>;
  updateProjectTeamChecklist: (teamId: string, checklist: ProjectTeamTask[]) => Promise<void>;
  setProjectTeamLocked: (teamId: string, isLocked: boolean) => Promise<void>;
  addMuddiestPoint: (params: { fileId: string | null; topicNote: string }) => Promise<void>;
  toggleMuddiestVote: (doubtId: string) => Promise<void>;
  deleteMuddiestPoint: (doubtId: string) => Promise<void>;
  draftCrBroadcast: (params: { roughNotes: string; tone: 'formal' | 'urgent' | 'friendly' }) => Promise<BroadcastDraft>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [memberships, setMemberships] = useState<ClassroomMembership[]>([]);
  const [activeClassId, setActiveClassId] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<ClassroomSnapshot | null>(null);
  const [snapshotLoading, setSnapshotLoading] = useState(false);

  const isPreviewMode = !isSupabaseConfigured || Boolean(user?.isPreviewUser);

  const loadUserMemberships = useCallback(async (profile: UserProfile, preferredClassId?: string) => {
    const list = await fetchMemberships(profile);
    setMemberships(list);
    if (list.length === 0) {
      setActiveClassId(null);
      setSnapshot(null);
      return;
    }

    const stored = preferredClassId ?? window.localStorage.getItem(ACTIVE_CLASS_KEY);
    const valid = list.find((m) => m.classroom.class_id === stored);
    const nextId = valid ? valid.classroom.class_id : list[0].classroom.class_id;
    setActiveClassId(nextId);
    window.localStorage.setItem(ACTIVE_CLASS_KEY, nextId);
  }, []);

  // Initialize auth state
  useEffect(() => {
    let mounted = true;

    async function init() {
      if (isSupabaseConfigured && supabase) {
        const { data } = await supabase.auth.getSession();
        const sessionUser = data.session?.user;
        if (mounted && sessionUser) {
          const profile: UserProfile = {
            id: sessionUser.id,
            email: sessionUser.email ?? '',
            fullName:
              (sessionUser.user_metadata?.full_name as string | undefined) ??
              (sessionUser.email?.split('@')[0] ?? 'Academic Member'),
            isPreviewUser: false,
          };
          setUser(profile);
          await loadUserMemberships(profile);
        }
        if (mounted) setAuthLoading(false);
        return;
      }

      // Preview mode session restore
      const previewUser = getPreviewSession();
      if (mounted && previewUser) {
        setUser(previewUser);
        await loadUserMemberships(previewUser);
      }
      if (mounted) setAuthLoading(false);
    }

    init();

    if (isSupabaseConfigured && supabase) {
      const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
        if (!session?.user) {
          setUser(null);
          setMemberships([]);
          setActiveClassId(null);
          setSnapshot(null);
          return;
        }
        const profile: UserProfile = {
          id: session.user.id,
          email: session.user.email ?? '',
          fullName:
            (session.user.user_metadata?.full_name as string | undefined) ??
            (session.user.email?.split('@')[0] ?? 'Academic Member'),
          isPreviewUser: false,
        };
        setUser(profile);
        void loadUserMemberships(profile);
      });

      return () => {
        mounted = false;
        sub.subscription.unsubscribe();
      };
    }

    return () => {
      mounted = false;
    };
  }, [loadUserMemberships]);

  const activeMembership = useMemo(
    () => memberships.find((m) => m.classroom.class_id === activeClassId) ?? null,
    [memberships, activeClassId],
  );

  const refreshActiveClassroom = useCallback(async () => {
    if (!activeMembership || !user) {
      setSnapshot(null);
      return;
    }
    setSnapshotLoading(true);
    try {
      const next = await fetchClassroomSnapshot(
        activeMembership.classroom.class_id,
        activeMembership.member,
        user.isPreviewUser,
      );
      setSnapshot(next);
    } finally {
      setSnapshotLoading(false);
    }
  }, [activeMembership, user]);

  useEffect(() => {
    void refreshActiveClassroom();
  }, [refreshActiveClassroom]);

  const selectClassroom = useCallback((classId: string) => {
    setActiveClassId(classId);
    window.localStorage.setItem(ACTIVE_CLASS_KEY, classId);
  }, []);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      if (!email.trim() || !password.trim()) {
        throw new Error('Please enter both your email and password.');
      }

      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw new Error(error.message);
        if (data.user) {
          const profile: UserProfile = {
            id: data.user.id,
            email: data.user.email ?? email.trim(),
            fullName:
              (data.user.user_metadata?.full_name as string | undefined) ??
              email.trim().split('@')[0],
            isPreviewUser: false,
          };
          setUser(profile);
          await loadUserMemberships(profile);
        }
        return;
      }

      // Preview mode email login
      const profile = previewSignIn(email);
      setUser(profile);
      await loadUserMemberships(profile);
    },
    [loadUserMemberships],
  );

  const signUpWithEmail = useCallback(
    async (email: string, password: string, fullName: string) => {
      if (!email.trim() || !password.trim() || !fullName.trim()) {
        throw new Error('Full name, email, and password are required.');
      }
      if (password.length < 6) {
        throw new Error('Password must be at least 6 characters.');
      }

      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: fullName.trim() },
          },
        });
        if (error) throw new Error(error.message);
        if (data.user) {
          const profile: UserProfile = {
            id: data.user.id,
            email: data.user.email ?? email.trim(),
            fullName: fullName.trim(),
            isPreviewUser: false,
          };
          setUser(profile);
          await loadUserMemberships(profile);
        }
        return;
      }

      const profile = previewSignIn(email, fullName);
      setUser(profile);
      await loadUserMemberships(profile);
    },
    [loadUserMemberships],
  );

  const signInAsPreviewAccount = useCallback(
    async (email: string) => {
      const target = PREVIEW_ACCOUNTS.find((acc) => acc.email === email);
      const profile = previewSignIn(email, target?.fullName);
      setUser(profile);
      await loadUserMemberships(profile);
    },
    [loadUserMemberships],
  );

  const signOut = useCallback(async () => {
    if (isSupabaseConfigured && supabase && !user?.isPreviewUser) {
      await supabase.auth.signOut();
    }
    setPreviewSession(null);
    setUser(null);
    setMemberships([]);
    setActiveClassId(null);
    setSnapshot(null);
  }, [user]);

  const createClassroom = useCallback(
    async (params: {
      courseCode: string;
      sectionName: string;
      crNeedsApproval: boolean;
      aiHintMode: boolean;
    }) => {
      if (!user) throw new Error('You must be signed in.');
      const created = await createClassroomAction({ user, ...params });
      await loadUserMemberships(user, created.classroom.class_id);
      return created;
    },
    [user, loadUserMemberships],
  );

  const joinClassroom = useCallback(
    async (joinCode: string, studentRoll?: string) => {
      if (!user) throw new Error('You must be signed in.');
      const joined = await joinClassroomAction({ user, joinCode, studentRoll });
      await loadUserMemberships(user, joined.classroom.class_id);
      return joined;
    },
    [user, loadUserMemberships],
  );

  const updateClassSettings = useCallback(
    async (updates: { ai_hint_mode?: boolean; cr_needs_approval?: boolean }) => {
      if (!user || !activeMembership) return;
      await updateClassSettingsAction({
        classId: activeMembership.classroom.class_id,
        actorMember: activeMembership.member,
        updates,
        isPreviewUser: user.isPreviewUser,
      });
      await loadUserMemberships(user, activeMembership.classroom.class_id);
    },
    [user, activeMembership, loadUserMemberships],
  );

  const appointMemberRole = useCallback(
    async (targetMemberId: string, nextRole: Extract<MemberRole, 'monitor' | 'student'>) => {
      if (!user || !activeMembership) return;
      await appointMemberRoleAction({
        classId: activeMembership.classroom.class_id,
        actorMember: activeMembership.member,
        targetMemberId,
        nextRole,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const createNotice = useCallback(
    async (params: { title: string; body: string; isUrgent: boolean }) => {
      if (!user || !activeMembership) return;
      await createNoticeAction({
        classId: activeMembership.classroom.class_id,
        actorMember: activeMembership.member,
        ...params,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const markNoticeRead = useCallback(
    async (noticeId: string) => {
      if (!user || !activeMembership) return;
      await markNoticeReadAction({
        noticeId,
        memberId: activeMembership.member.member_id,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const upsertRoutineSlot = useCallback(
    async (params: {
      routineId?: string;
      dayOfWeek: DayOfWeek;
      startTime: string;
      endTime: string;
      roomNo: string;
      topicLabel: string;
    }) => {
      if (!user || !activeMembership) return;
      await upsertRoutineSlotAction({
        classId: activeMembership.classroom.class_id,
        actorMember: activeMembership.member,
        ...params,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const resolveRoutineApproval = useCallback(
    async (routineId: string, decision: 'approve' | 'reject') => {
      if (!user || !activeMembership) return;
      await resolveRoutineApprovalAction({
        classId: activeMembership.classroom.class_id,
        actorMember: activeMembership.member,
        routineId,
        decision,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const deleteRoutineSlot = useCallback(
    async (routineId: string) => {
      if (!user || !activeMembership) return;
      await deleteRoutineSlotAction({
        classId: activeMembership.classroom.class_id,
        actorMember: activeMembership.member,
        routineId,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const uploadClassroomFile = useCallback(
    async (params: { title: string; file: File }) => {
      if (!user || !activeMembership) {
        throw new Error('Select a classroom before uploading slides.');
      }
      const result = await uploadClassroomFileAction({
        classId: activeMembership.classroom.class_id,
        actorMember: activeMembership.member,
        title: params.title,
        file: params.file,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
      return result;
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const triggerProcessFile = useCallback(
    async (fileId: string) => {
      if (!user || !activeMembership) {
        throw new Error('Select a classroom first.');
      }
      const result = await triggerProcessFileAction({
        fileId,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
      return result;
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const deleteClassroomFile = useCallback(
    async (file: ClassroomFile) => {
      if (!user || !activeMembership) return;
      await deleteClassroomFileAction({
        classId: activeMembership.classroom.class_id,
        actorMember: activeMembership.member,
        file,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const votePoll = useCallback(
    async (pollId: string, optionIndex: number) => {
      if (!user || !activeMembership) return;
      await votePollAction({
        pollId,
        memberId: activeMembership.member.member_id,
        optionIndex,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const startLiveSession = useCallback(async () => {
    if (!user || !activeMembership) throw new Error('Select a classroom first.');
    const created = await startLiveSessionAction({
      classId: activeMembership.classroom.class_id,
      courseCode: activeMembership.classroom.course_code,
      actorMember: activeMembership.member,
      isPreviewUser: user.isPreviewUser,
    });
    await refreshActiveClassroom();
    return created;
  }, [user, activeMembership, refreshActiveClassroom]);

  const setLiveSessionLock = useCallback(
    async (sessionId: string, isLocked: boolean) => {
      if (!user || !activeMembership) return;
      await setLiveSessionLockAction({
        sessionId,
        actorMember: activeMembership.member,
        isLocked,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const endLiveSession = useCallback(
    async (sessionId: string) => {
      if (!user || !activeMembership) return;
      await endLiveSessionAction({
        sessionId,
        actorMember: activeMembership.member,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const recordAttendance = useCallback(
    async (sessionId: string, memberId: string, status: AttendanceStatus) => {
      if (!user || !activeMembership) return;
      await recordAttendanceAction({
        sessionId,
        memberId,
        actorMember: activeMembership.member,
        status,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const toggleSessionConfused = useCallback(
    async (sessionId: string) => {
      if (!user || !activeMembership) throw new Error('Select a classroom first.');
      const res = await toggleSessionConfusedAction({
        sessionId,
        memberId: activeMembership.member.member_id,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
      return res;
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const generatePostClassNotes = useCallback(
    async (sessionId: string, lectureHighlights?: string) => {
      if (!user || !activeMembership) throw new Error('Select a classroom first.');
      const res = await generatePostClassNotesAction({
        classId: activeMembership.classroom.class_id,
        courseCode: activeMembership.classroom.course_code,
        sessionId,
        lectureHighlights,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
      return res;
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const approvePostClassNotes = useCallback(
    async (sessionId: string, notes: string, publishNotice: boolean) => {
      if (!user || !activeMembership) return;
      await approvePostClassNotesAction({
        classId: activeMembership.classroom.class_id,
        actorMember: activeMembership.member,
        sessionId,
        notes,
        publishNotice,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const createPoll = useCallback(
    async (params: { question: string; options: string[]; isAnonymous: boolean; closesAt: string }) => {
      if (!user || !activeMembership) return;
      await createPollAction({
        classId: activeMembership.classroom.class_id,
        actorMember: activeMembership.member,
        ...params,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const createAssignment = useCallback(
    async (params: { title: string; dueAt: string; rubricRules: RubricCriterion[] }) => {
      if (!user || !activeMembership) return;
      await createAssignmentAction({
        classId: activeMembership.classroom.class_id,
        actorMember: activeMembership.member,
        ...params,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const submitAssignment = useCallback(
    async (params: { assignId: string; fileUrl?: string; pdfFile?: File | null }) => {
      if (!user || !activeMembership) return;
      await submitAssignmentAction({
        classId: activeMembership.classroom.class_id,
        actorMember: activeMembership.member,
        ...params,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const gradeSubmission = useCallback(
    async (params: { assignId: string; studentMemberId: string; marks: number; feedback: string }) => {
      if (!user || !activeMembership) return;
      await gradeSubmissionAction({
        actorMember: activeMembership.member,
        ...params,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const runDeadlineReminders = useCallback(
    async (params: { pNowIso: string; dryRun: boolean }) => {
      if (!user || !activeMembership) throw new Error('Select a classroom first.');
      return runDeadlineRemindersAction({
        classId: activeMembership.classroom.class_id,
        ...params,
        isPreviewUser: user.isPreviewUser,
      });
    },
    [user, activeMembership],
  );

  const initializeVivaQueue = useCallback(async () => {
    if (!user || !activeMembership) throw new Error('Select a classroom first.');
    const added = await initializeVivaQueueAction({
      classId: activeMembership.classroom.class_id,
      actorMember: activeMembership.member,
      isPreviewUser: user.isPreviewUser,
    });
    await refreshActiveClassroom();
    return added;
  }, [user, activeMembership, refreshActiveClassroom]);

  const requestVivaSwap = useCallback(
    async (targetMemberId: string | null) => {
      if (!user || !activeMembership) return;
      await requestVivaSwapAction({
        classId: activeMembership.classroom.class_id,
        actorMember: activeMembership.member,
        targetMemberId,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const respondVivaSwap = useCallback(
    async (requesterMemberId: string, accept: boolean) => {
      if (!user || !activeMembership) return;
      await respondVivaSwapAction({
        classId: activeMembership.classroom.class_id,
        actorMember: activeMembership.member,
        requesterMemberId,
        accept,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const addMistakeVault = useCallback(
    async (params: { fileId: string | null; conceptTag: string }) => {
      if (!user || !activeMembership) return;
      await addMistakeVaultAction({
        memberId: activeMembership.member.member_id,
        ...params,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const deleteMistakeVault = useCallback(
    async (mistakeId: string) => {
      if (!user || !activeMembership) return;
      await deleteMistakeVaultAction({
        memberId: activeMembership.member.member_id,
        mistakeId,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const createProjectTeam = useCallback(
    async (params: { assignId: string; teamName: string; includeCreator: boolean }) => {
      if (!user || !activeMembership) return;
      await createProjectTeamAction({
        ...params,
        creatorMemberId: activeMembership.member.member_id,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const toggleProjectTeamMembership = useCallback(
    async (teamId: string, join: boolean) => {
      if (!user || !activeMembership) return;
      await toggleProjectTeamMembershipAction({
        teamId,
        actorMember: activeMembership.member,
        join,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const updateProjectTeamChecklist = useCallback(
    async (teamId: string, checklist: ProjectTeamTask[]) => {
      if (!user || !activeMembership) return;
      await updateProjectTeamChecklistAction({
        teamId,
        actorMember: activeMembership.member,
        checklist,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const setProjectTeamLocked = useCallback(
    async (teamId: string, isLocked: boolean) => {
      if (!user || !activeMembership) return;
      await setProjectTeamLockedAction({
        teamId,
        actorMember: activeMembership.member,
        isLocked,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const addMuddiestPoint = useCallback(
    async (params: { fileId: string | null; topicNote: string }) => {
      if (!user || !activeMembership) return;
      await addMuddiestPointAction({
        classId: activeMembership.classroom.class_id,
        memberId: activeMembership.member.member_id,
        ...params,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const toggleMuddiestVote = useCallback(
    async (doubtId: string) => {
      if (!user || !activeMembership) return;
      await toggleMuddiestVoteAction({
        doubtId,
        memberId: activeMembership.member.member_id,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const deleteMuddiestPoint = useCallback(
    async (doubtId: string) => {
      if (!user || !activeMembership) return;
      await deleteMuddiestPointAction({
        actorMember: activeMembership.member,
        doubtId,
        isPreviewUser: user.isPreviewUser,
      });
      await refreshActiveClassroom();
    },
    [user, activeMembership, refreshActiveClassroom],
  );

  const draftCrBroadcast = useCallback(
    async (params: { roughNotes: string; tone: 'formal' | 'urgent' | 'friendly' }) => {
      if (!user || !activeMembership) throw new Error('Select a classroom first.');
      return draftCrBroadcastAction({
        classId: activeMembership.classroom.class_id,
        courseCode: activeMembership.classroom.course_code,
        sectionName: activeMembership.classroom.section_name,
        ...params,
        isPreviewUser: user.isPreviewUser,
      });
    },
    [user, activeMembership],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      authLoading,
      isPreviewMode,
      memberships,
      activeClassId,
      activeMembership,
      snapshot,
      snapshotLoading,
      signInWithEmail,
      signUpWithEmail,
      signInAsPreviewAccount,
      signOut,
      selectClassroom,
      refreshActiveClassroom,
      createClassroom,
      joinClassroom,
      updateClassSettings,
      appointMemberRole,
      createNotice,
      markNoticeRead,
      upsertRoutineSlot,
      resolveRoutineApproval,
      deleteRoutineSlot,
      uploadClassroomFile,
      triggerProcessFile,
      deleteClassroomFile,
      votePoll,
      startLiveSession,
      setLiveSessionLock,
      endLiveSession,
      recordAttendance,
      toggleSessionConfused,
      generatePostClassNotes,
      approvePostClassNotes,
      createPoll,
      createAssignment,
      submitAssignment,
      gradeSubmission,
      runDeadlineReminders,
      initializeVivaQueue,
      requestVivaSwap,
      respondVivaSwap,
      addMistakeVault,
      deleteMistakeVault,
      createProjectTeam,
      toggleProjectTeamMembership,
      updateProjectTeamChecklist,
      setProjectTeamLocked,
      addMuddiestPoint,
      toggleMuddiestVote,
      deleteMuddiestPoint,
      draftCrBroadcast,
    }),
    [
      user,
      authLoading,
      isPreviewMode,
      memberships,
      activeClassId,
      activeMembership,
      snapshot,
      snapshotLoading,
      signInWithEmail,
      signUpWithEmail,
      signInAsPreviewAccount,
      signOut,
      selectClassroom,
      refreshActiveClassroom,
      createClassroom,
      joinClassroom,
      updateClassSettings,
      appointMemberRole,
      createNotice,
      markNoticeRead,
      upsertRoutineSlot,
      resolveRoutineApproval,
      deleteRoutineSlot,
      uploadClassroomFile,
      triggerProcessFile,
      deleteClassroomFile,
      votePoll,
      startLiveSession,
      setLiveSessionLock,
      endLiveSession,
      recordAttendance,
      toggleSessionConfused,
      generatePostClassNotes,
      approvePostClassNotes,
      createPoll,
      createAssignment,
      submitAssignment,
      gradeSubmission,
      runDeadlineReminders,
      initializeVivaQueue,
      requestVivaSwap,
      respondVivaSwap,
      addMistakeVault,
      deleteMistakeVault,
      createProjectTeam,
      toggleProjectTeamMembership,
      updateProjectTeamChecklist,
      setProjectTeamLocked,
      addMuddiestPoint,
      toggleMuddiestVote,
      deleteMuddiestPoint,
      draftCrBroadcast,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
