export type MemberRole = 'teacher' | 'monitor' | 'student';

export type DayOfWeek =
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday'
  | 'Saturday'
  | 'Sunday';

export type RoutineStatus = 'published' | 'pending_approval';

export type WorkspaceRoute =
  | 'dashboard'
  | 'live_class'
  | 'coursework'
  | 'notices'
  | 'files'
  | 'ai_tutor'
  | 'routine'
  | 'simulation_lab'
  | 'settings';

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  isPreviewUser?: boolean;
}

export interface Classroom {
  class_id: string;
  course_code: string;
  section_name: string;
  join_code: string;
  ai_hint_mode: boolean;
  cr_needs_approval: boolean;
  is_simulated: boolean;
  owner_user_id: string;
  created_at: string;
}

export interface ClassMember {
  member_id: string;
  class_id: string;
  auth_user_id: string;
  student_roll: string | null;
  full_name: string;
  email: string;
  role: MemberRole;
  is_simulated: boolean;
  joined_at: string;
}

export interface ClassroomMembership {
  classroom: Classroom;
  member: ClassMember;
}

export interface Notice {
  notice_id: string;
  class_id: string;
  posted_by: string;
  author_name?: string;
  author_role?: MemberRole;
  title: string;
  body: string;
  is_urgent: boolean;
  created_at: string;
  read_member_ids: string[];
}

export interface RoutineSlot {
  routine_id: string;
  class_id: string;
  day_of_week: DayOfWeek;
  start_time: string; // HH:MM
  end_time: string; // HH:MM
  room_no: string;
  topic_label: string;
  updated_by: string;
  updated_by_name?: string;
  updated_by_role?: MemberRole;
  status: RoutineStatus;
  updated_at: string;
}

export interface ClassroomFile {
  file_id: string;
  class_id: string;
  title: string;
  file_url: string;
  is_official: boolean;
  ai_summary: string | null;
  uploaded_by: string;
  uploader_name?: string;
  uploader_role?: MemberRole;
  created_at: string;
  /** Optional known page count for preview decks or cached metadata */
  page_count?: number;
}

export interface FilePageAnalytics {
  file_id: string;
  member_id: string;
  page_number: number;
  open_count: number;
  seconds_spent: number;
  revisit_count: number;
  ai_queries_on_page: number;
  flagged_confused: boolean;
  updated_at: string;
}

export type ConfusionTier = 'green' | 'yellow' | 'red';

export interface PageHeatmapDatum {
  pageNumber: number;
  openCount: number;
  uniqueReaders: number;
  totalSeconds: number;
  avgSeconds: number;
  revisitCount: number;
  aiQueriesOnPage: number;
  flaggedConfusedCount: number;
  confusionScore: number; // 0..100
  tier: ConfusionTier;
}

export interface FileHeatmapReport {
  fileId: string;
  totalPages: number;
  enrolledLearnerCount: number;
  openedLearnerCount: number;
  unopenedStudents: ClassMember[];
  pages: PageHeatmapDatum[];
  hotspotCount: number;
  avgConfusionScore: number;
}

export interface FileProcessingResult {
  processed: boolean;
  aiSummary: string | null;
  chunksIndexed?: number;
  emailsSent?: number;
  emailsCaptured?: number;
  warning?: string;
}

export interface ClassroomPoll {
  poll_id: string;
  class_id: string;
  created_by: string;
  question: string;
  options: string[];
  is_anonymous: boolean;
  closes_at: string;
  created_at: string;
  vote_counts: number[];
  total_votes: number;
  my_selected_option: number | null;
}

export interface RubricCriterion {
  id: string;
  label: string;
  maxPoints: number;
  description?: string;
}

export interface ClassroomAssignment {
  assign_id: string;
  class_id: string;
  title: string;
  rubric_rules: RubricCriterion[];
  due_at: string;
  created_at: string;
}

export interface AssignmentSubmission {
  assign_id: string;
  member_id: string;
  student_name?: string;
  student_roll?: string | null;
  file_url: string;
  similarity_pct: number | null;
  marks: number | null;
  feedback: string | null;
  submitted_at: string;
}

export interface VivaQueueEntry {
  queue_id: string;
  class_id: string;
  member_id: string;
  serial_no: number;
  swap_target_id: string | null;
  created_at: string;
}

export interface MistakeVaultEntry {
  mistake_id: string;
  member_id: string;
  file_id: string | null;
  concept_tag: string;
  created_at: string;
}

export interface ProjectTeamTask {
  id: string;
  title: string;
  done: boolean;
  assigneeMemberId?: string | null;
}

export interface ProjectTeam {
  team_id: string;
  assign_id: string;
  team_name: string;
  member_ids: string[];
  task_checklist: ProjectTeamTask[];
  is_locked: boolean;
  created_at: string;
}

export interface MuddiestPoint {
  doubt_id: string;
  file_id: string | null;
  class_id: string;
  topic_note: string;
  upvote_count: number;
  has_my_vote: boolean;
  created_at: string;
}

export interface BroadcastDraft {
  title: string;
  body: string;
  isUrgent: boolean;
  actionItems: string[];
  fallback?: boolean;
}

export interface DeadlineReminderPreview {
  assign_id: string;
  class_id: string;
  assign_title: string;
  due_at: string;
  window_label: '48h' | '24h' | '2h';
  member_id: string;
  email: string;
  full_name: string;
  is_simulated: boolean;
}

export type AiToolKind =
  | 'bring_file'
  | 'generate_mcqs'
  | 'generate_viva'
  | 'class_polls'
  | 'class_reminders'
  | 'qa';

export interface ChatCitation {
  chunkId: string;
  sourceType: string;
  sourceId: string;
  title: string;
  pageNumber: number | null;
  isOfficial: boolean;
  similarity: number;
  excerpt: string;
}

export interface BringFileCardData {
  type: 'bring_file';
  fileId: string;
  title: string;
  isOfficial: boolean;
  summaryBullets: string[];
  signedDownloadUrl: string | null;
  recommendedPage: number;
  createdAt: string;
}

export interface McqQuestionItem {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  hint: string;
  explanation: string;
  fileId: string | null;
  fileTitle: string;
  pageNumber: number;
}

export interface McqQuizCardData {
  type: 'mcq_quiz';
  topic: string;
  hintMode: boolean;
  questions: McqQuestionItem[];
}

export interface VivaQuestionItem {
  id: string;
  prompt: string;
  difficulty: 'Core' | 'Conceptual' | 'Deep Dive';
  socraticHint: string;
  rubricPoints: string[];
  fileId: string | null;
  fileTitle: string;
  pageNumber: number;
}

export interface VivaQuestionsCardData {
  type: 'viva_questions';
  topic: string;
  hintMode: boolean;
  items: VivaQuestionItem[];
}

export interface PollCardData {
  type: 'poll';
  pollId: string;
  question: string;
  options: string[];
  voteCounts: number[];
  totalVotes: number;
  mySelectedOption: number | null;
  closesAt: string;
  isClosed: boolean;
  isAnonymous: boolean;
}

export interface ReminderItem {
  id: string;
  category: 'assignment' | 'routine' | 'poll' | 'notice';
  title: string;
  dueLabel: string;
  details: string;
}

export interface RemindersCardData {
  type: 'reminders';
  courseCode: string;
  items: ReminderItem[];
}

export type ChatToolCard =
  | BringFileCardData
  | McqQuizCardData
  | VivaQuestionsCardData
  | PollCardData
  | RemindersCardData;

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  hintMode?: boolean;
  toolUsed?: AiToolKind;
  citations?: ChatCitation[];
  cards?: ChatToolCard[];
  fallbackNotice?: string;
}

export type AttendanceStatus = 'present' | 'absent' | 'excused';

export interface LiveSession {
  session_id: string;
  class_id: string;
  room_slug: string;
  confusion_count: number;
  ai_auto_notes: string | null;
  notes_approved: boolean;
  is_locked: boolean;
  started_at: string;
  ended_at: string | null;
}

export interface AttendanceLog {
  session_id: string;
  member_id: string;
  joined_at: string;
  status: AttendanceStatus;
}

export interface LiveSessionConfusedSignal {
  session_id: string;
  member_id: string;
  flagged_at: string;
}

export interface AtRiskStudentRow {
  memberId: string;
  fullName: string;
  email: string;
  studentRoll: string | null;
  role: MemberRole;
  totalSessions: number;
  attendedSessions: number;
  excusedSessions: number;
  absentSessions: number;
  attendancePct: number;
  safeSkipBuffer: number;
  classesNeededFor80: number;
  riskTier: 'safe' | 'warning' | 'at_risk';
}

export interface StudentAttendanceMetrics {
  attended: number;
  total: number;
  excused: number;
  remainingSessions: number;
  percentage: number;
  safeSkipBuffer: number;
}

export interface ClassroomSnapshot {
  members: ClassMember[];
  notices: Notice[];
  routines: RoutineSlot[];
  files: ClassroomFile[];
  polls: ClassroomPoll[];
  assignments: ClassroomAssignment[];
  submissions: AssignmentSubmission[];
  vivaQueue: VivaQueueEntry[];
  mistakeVault: MistakeVaultEntry[];
  projectTeams: ProjectTeam[];
  muddiestPoints: MuddiestPoint[];
  liveSessions: LiveSession[];
  attendanceLogs: AttendanceLog[];
  confusedSignals: LiveSessionConfusedSignal[];
  attendanceMetrics: StudentAttendanceMetrics;
  offlineCachedAt?: string | null;
}

export const DAYS_OF_WEEK: DayOfWeek[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

// ============================================================================
// Phase 6: Simulation Lab Types
// ============================================================================

export type SimProvider = 'gemini' | 'openai' | 'anthropic' | 'custom';

export interface SimSettingsPublic {
  ai_provider: SimProvider;
  model_name: string;
  custom_base_url: string | null;
  has_api_key: boolean;
  updated_at: string | null;
}

export type SimScenarioId =
  | 'full_week'
  | 'hard_slides'
  | 'deadline_crunch'
  | 'attendance_crisis'
  | 'rls_penetration'
  | 'cr_governance'
  | 'socratic_ai'
  | 'live_chaos';

export interface SimScenarioPreset {
  id: SimScenarioId;
  name: string;
  subtitle: string;
  targetSystems: string;
  defaultTickMinutes: number;
  recommendedTicks: number;
  focusTag: string;
}

export interface SimRunConfig {
  hiddenPageDifficulty: number[];
  sampleFileId: string | null;
  activePollId: string | null;
  closedPollId: string | null;
  assignmentId: string | null;
  liveSessionId: string | null;
  urgentNoticeId: string | null;
  useBatching: boolean;
  useCaching: boolean;
  cacheHits: number;
  tickCount: number;
  llmCache?: Record<string, Record<string, string>>;
}

export interface SimRun {
  run_id: string;
  class_id: string;
  scenario: SimScenarioId;
  status: 'idle' | 'running' | 'paused' | 'finished';
  virtual_now: string;
  tick_minutes: number;
  max_llm_calls: number;
  llm_calls_used: number;
  config: SimRunConfig;
  created_at: string;
}

export interface SimPersonaTraits {
  comprehension: number;
  diligence: number;
  attendanceProb: number;
  punctuality: number;
  probingRls: boolean;
  colorHex: string;
  deskIndex: number;
  role: 'monitor' | 'student';
}

export interface SimPersona {
  persona_id: string;
  run_id: string;
  member_id: string;
  persona_type: string;
  traits: SimPersonaTraits;
  memory_summary: string;
}

export type SimEventResult = 'ok' | 'blocked_by_rls' | 'error';

export interface SimEvent {
  event_id: string;
  run_id: string;
  virtual_time: string;
  member_id: string | null;
  action_type: string;
  details: Record<string, unknown>;
  result: SimEventResult;
  created_at: string;
}

export type EmailOutboxKind =
  | 'file_alert'
  | 'deadline'
  | 'attendance_warning'
  | 'notice'
  | 'nudge'
  | 'notes';

export interface EmailOutboxItem {
  email_id: string;
  class_id: string;
  recipient_email: string;
  subject: string;
  body: string;
  kind: EmailOutboxKind;
  is_simulated: boolean;
  status: 'sent' | 'captured';
  created_at: string;
}

export interface SimPageComparisonRow {
  pageNumber: number;
  slideTitle: string;
  hiddenDifficulty: number;
  observedConfusion: number;
  delta: number;
  flaggedCount: number;
  uniqueReaders: number;
  avgSeconds: number;
  isHiddenHotspot: boolean;
}

export interface SimHeatmapComparison {
  rows: SimPageComparisonRow[];
  pearsonR: number | null;
  topHotspotMatchPct: number;
  meanAbsError: number;
  totalObservations: number;
}

export type SimTestStatus = 'PASS' | 'FAIL' | 'PENDING';

export interface SimTestCheck {
  id: string;
  category: 'RLS & Privacy' | 'Triggers & Guards' | 'Analytics' | 'Virtual Clock & Email';
  title: string;
  status: SimTestStatus;
  summary: string;
  evidenceCount: number;
}

export interface SimTestReport {
  passed: number;
  failed: number;
  pending: number;
  total: number;
  checks: SimTestCheck[];
}

export type SimCameraMode = 'overview' | 'teacher' | 'student';

export interface SimSandboxState {
  classroom: Classroom;
  simRun: SimRun;
  members: ClassMember[];
  personas: SimPersona[];
  events: SimEvent[];
  emailOutbox: EmailOutboxItem[];
  fileAnalytics: FilePageAnalytics[];
  sampleFile: ClassroomFile | null;
  isLocalEngine: boolean;
  backendNotice?: string | null;
}

