import type {
  AiChatMessage,
  AiToolKind,
  AssignmentSubmission,
  AttendanceLog,
  AttendanceStatus,
  BroadcastDraft,
  ChatToolCard,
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
  StudentAttendanceMetrics,
  UserProfile,
  VivaQueueEntry,
} from '../types/academic';
import { getPreviewPdfBytes } from '../utils/samplePdfBuilder';
import { computeStudentAttendanceProjection } from '../utils/attendanceCalculator';

const STORAGE_KEY = 'mah_preview_db_v1';
const SESSION_KEY = 'mah_preview_user_v1';

// In-memory store for PDFs uploaded during a Preview Mode session
const uploadedPreviewPdfBytes = new Map<string, Uint8Array>();

interface PreviewPollRow {
  poll_id: string;
  class_id: string;
  created_by: string;
  question: string;
  options: string[];
  is_anonymous: boolean;
  closes_at: string;
  created_at: string;
}

interface PreviewPollVoteRow {
  poll_id: string;
  member_id: string;
  selected_option: number;
}

interface PreviewMuddiestPointRow {
  doubt_id: string;
  file_id: string | null;
  class_id: string;
  topic_note: string;
  created_at: string;
}

interface PreviewMuddiestVoteRow {
  doubt_id: string;
  member_id: string;
}

interface PreviewDB {
  users: UserProfile[];
  classes: Classroom[];
  members: ClassMember[];
  notices: Notice[];
  routines: RoutineSlot[];
  files: ClassroomFile[];
  filePageAnalytics: FilePageAnalytics[];
  polls: PreviewPollRow[];
  pollVotes: PreviewPollVoteRow[];
  assignments: ClassroomAssignment[];
  submissions: AssignmentSubmission[];
  vivaQueue: VivaQueueEntry[];
  mistakeVault: MistakeVaultEntry[];
  projectTeams: ProjectTeam[];
  muddiestPoints: PreviewMuddiestPointRow[];
  muddiestVotes: PreviewMuddiestVoteRow[];
  liveSessions: LiveSession[];
  attendanceLogs: AttendanceLog[];
  confusedSignals: LiveSessionConfusedSignal[];
  attendanceByClass: Record<string, { attended: number; total: number; excused: number; remaining: number }>;
}

export const PREVIEW_ACCOUNTS: Array<UserProfile & { defaultRoleLabel: string; subtitle: string }> = [
  {
    id: 'usr-teacher-01',
    email: 'elena.vance@university.edu',
    fullName: 'Dr. Elena Vance',
    isPreviewUser: true,
    defaultRoleLabel: 'Teacher',
    subtitle: 'Leads CSE-301 Sec A & CSE-304 Sec B',
  },
  {
    id: 'usr-cr-01',
    email: 'tariq.hasan@student.edu',
    fullName: 'Tariq Hasan',
    isPreviewUser: true,
    defaultRoleLabel: 'Class Rep (CR)',
    subtitle: 'CR in CSE-301 Sec A · Student in MAT-210 Sec C',
  },
  {
    id: 'usr-student-01',
    email: 'nadia.rahman@student.edu',
    fullName: 'Nadia Rahman',
    isPreviewUser: true,
    defaultRoleLabel: 'Student',
    subtitle: 'Enrolled across 3 sections · Roll 2104048',
  },
];

function createSeedDB(): PreviewDB {
  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 3600 * 1000).toISOString();

  const classes: Classroom[] = [
    {
      class_id: 'cls-cse301-a',
      course_code: 'CSE-301',
      section_name: 'Section A · Design & Analysis of Algorithms',
      join_code: 'ALG301',
      ai_hint_mode: true,
      cr_needs_approval: true,
      is_simulated: false,
      owner_user_id: 'usr-teacher-01',
      created_at: hoursAgo(240),
    },
    {
      class_id: 'cls-cse304-b',
      course_code: 'CSE-304',
      section_name: 'Section B · Database Systems',
      join_code: 'DBS304',
      ai_hint_mode: false,
      cr_needs_approval: false,
      is_simulated: false,
      owner_user_id: 'usr-teacher-01',
      created_at: hoursAgo(220),
    },
    {
      class_id: 'cls-mat210-c',
      course_code: 'MAT-210',
      section_name: 'Section C · Applied Linear Algebra',
      join_code: 'LIN210',
      ai_hint_mode: false,
      cr_needs_approval: true,
      is_simulated: false,
      owner_user_id: 'usr-teacher-02',
      created_at: hoursAgo(200),
    },
  ];

  const members: ClassMember[] = [
    // CSE-301 Section A
    {
      member_id: 'mem-301-teacher',
      class_id: 'cls-cse301-a',
      auth_user_id: 'usr-teacher-01',
      student_roll: null,
      full_name: 'Dr. Elena Vance',
      email: 'elena.vance@university.edu',
      role: 'teacher',
      is_simulated: false,
      joined_at: hoursAgo(240),
    },
    {
      member_id: 'mem-301-cr',
      class_id: 'cls-cse301-a',
      auth_user_id: 'usr-cr-01',
      student_roll: '2104012',
      full_name: 'Tariq Hasan',
      email: 'tariq.hasan@student.edu',
      role: 'monitor',
      is_simulated: false,
      joined_at: hoursAgo(238),
    },
    {
      member_id: 'mem-301-stu1',
      class_id: 'cls-cse301-a',
      auth_user_id: 'usr-student-01',
      student_roll: '2104048',
      full_name: 'Nadia Rahman',
      email: 'nadia.rahman@student.edu',
      role: 'student',
      is_simulated: false,
      joined_at: hoursAgo(236),
    },
    {
      member_id: 'mem-301-stu2',
      class_id: 'cls-cse301-a',
      auth_user_id: 'usr-student-02',
      student_roll: '2104051',
      full_name: 'Arjun Mehta',
      email: 'arjun.mehta@student.edu',
      role: 'student',
      is_simulated: false,
      joined_at: hoursAgo(235),
    },
    {
      member_id: 'mem-301-stu3',
      class_id: 'cls-cse301-a',
      auth_user_id: 'usr-student-03',
      student_roll: '2104064',
      full_name: 'Maya Lin',
      email: 'maya.lin@student.edu',
      role: 'student',
      is_simulated: false,
      joined_at: hoursAgo(234),
    },
    {
      member_id: 'mem-301-stu4',
      class_id: 'cls-cse301-a',
      auth_user_id: 'usr-student-04',
      student_roll: '2104072',
      full_name: 'Daniel Okafor',
      email: 'daniel.okafor@student.edu',
      role: 'student',
      is_simulated: false,
      joined_at: hoursAgo(230),
    },

    // CSE-304 Section B
    {
      member_id: 'mem-304-teacher',
      class_id: 'cls-cse304-b',
      auth_user_id: 'usr-teacher-01',
      student_roll: null,
      full_name: 'Dr. Elena Vance',
      email: 'elena.vance@university.edu',
      role: 'teacher',
      is_simulated: false,
      joined_at: hoursAgo(220),
    },
    {
      member_id: 'mem-304-stu1',
      class_id: 'cls-cse304-b',
      auth_user_id: 'usr-student-01',
      student_roll: '2104048',
      full_name: 'Nadia Rahman',
      email: 'nadia.rahman@student.edu',
      role: 'student',
      is_simulated: false,
      joined_at: hoursAgo(218),
    },
    {
      member_id: 'mem-304-stu2',
      class_id: 'cls-cse304-b',
      auth_user_id: 'usr-student-02',
      student_roll: '2104051',
      full_name: 'Arjun Mehta',
      email: 'arjun.mehta@student.edu',
      role: 'monitor',
      is_simulated: false,
      joined_at: hoursAgo(215),
    },

    // MAT-210 Section C
    {
      member_id: 'mem-210-teacher',
      class_id: 'cls-mat210-c',
      auth_user_id: 'usr-teacher-02',
      student_roll: null,
      full_name: 'Prof. Samuel Ortiz',
      email: 'samuel.ortiz@university.edu',
      role: 'teacher',
      is_simulated: false,
      joined_at: hoursAgo(200),
    },
    {
      member_id: 'mem-210-cr-as-stu',
      class_id: 'cls-mat210-c',
      auth_user_id: 'usr-cr-01',
      student_roll: '2104012',
      full_name: 'Tariq Hasan',
      email: 'tariq.hasan@student.edu',
      role: 'student',
      is_simulated: false,
      joined_at: hoursAgo(198),
    },
    {
      member_id: 'mem-210-stu1',
      class_id: 'cls-mat210-c',
      auth_user_id: 'usr-student-01',
      student_roll: '2104048',
      full_name: 'Nadia Rahman',
      email: 'nadia.rahman@student.edu',
      role: 'student',
      is_simulated: false,
      joined_at: hoursAgo(195),
    },
  ];

  const notices: Notice[] = [
    {
      notice_id: 'not-301-1',
      class_id: 'cls-cse301-a',
      posted_by: 'mem-301-teacher',
      author_name: 'Dr. Elena Vance',
      author_role: 'teacher',
      title: 'Midterm Dynamic Programming Lab Room Moved to Hall 402',
      body: 'Thursday morning lab evaluation has moved from Lab 204 to Computing Hall 402 due to projector maintenance. Bring your student ID card and arrive 10 minutes early for seating.',
      is_urgent: true,
      created_at: hoursAgo(3),
      read_member_ids: ['mem-301-teacher', 'mem-301-cr', 'mem-301-stu2'],
    },
    {
      notice_id: 'not-301-2',
      class_id: 'cls-cse301-a',
      posted_by: 'mem-301-cr',
      author_name: 'Tariq Hasan',
      author_role: 'monitor',
      title: 'Problem Set 4 Clarification: Memoization Complexity Proofs',
      body: 'Dr. Vance confirmed that Question 3 accepts either top-down recurrence trees or bottom-up DP state transition tables. Submission window closes Friday at 11:59 PM.',
      is_urgent: false,
      created_at: hoursAgo(19),
      read_member_ids: ['mem-301-teacher', 'mem-301-cr', 'mem-301-stu1', 'mem-301-stu2', 'mem-301-stu3'],
    },
    {
      notice_id: 'not-301-3',
      class_id: 'cls-cse301-a',
      posted_by: 'mem-301-teacher',
      author_name: 'Dr. Elena Vance',
      author_role: 'teacher',
      title: 'Office Hours Extended Ahead of Quiz 2',
      body: 'Extra consultation slots are open Tuesday 2:30 PM – 4:00 PM in Faculty Annex 312. Bring specific slide numbers where proofs felt unclear.',
      is_urgent: false,
      created_at: hoursAgo(42),
      read_member_ids: ['mem-301-teacher', 'mem-301-cr', 'mem-301-stu1', 'mem-301-stu2', 'mem-301-stu3', 'mem-301-stu4'],
    },
    {
      notice_id: 'not-304-1',
      class_id: 'cls-cse304-b',
      posted_by: 'mem-304-teacher',
      author_name: 'Dr. Elena Vance',
      author_role: 'teacher',
      title: 'PostgreSQL Indexing & B+ Tree Worksheet Uploaded',
      body: 'Review sections 4.1 through 4.4 before Wednesday lecture. We will benchmark sequential scans versus composite indexes live in class.',
      is_urgent: true,
      created_at: hoursAgo(6),
      read_member_ids: ['mem-304-teacher', 'mem-304-stu2'],
    },
    {
      notice_id: 'not-210-1',
      class_id: 'cls-mat210-c',
      posted_by: 'mem-210-teacher',
      author_name: 'Prof. Samuel Ortiz',
      author_role: 'teacher',
      title: 'Eigenvalues & SVD Practice Sheet Available',
      body: 'Complete exercises 1–6 before Monday recitation. Two worked examples will be covered at the board.',
      is_urgent: false,
      created_at: hoursAgo(14),
      read_member_ids: ['mem-210-teacher', 'mem-210-stu1'],
    },
  ];

  const routines: RoutineSlot[] = [
    {
      routine_id: 'rt-301-1',
      class_id: 'cls-cse301-a',
      day_of_week: 'Monday',
      start_time: '09:30',
      end_time: '11:00',
      room_no: 'AB-304',
      topic_label: 'Algorithm Lecture',
      updated_by: 'mem-301-teacher',
      updated_by_name: 'Dr. Elena Vance',
      updated_by_role: 'teacher',
      status: 'published',
      updated_at: hoursAgo(120),
    },
    {
      routine_id: 'rt-301-2',
      class_id: 'cls-cse301-a',
      day_of_week: 'Wednesday',
      start_time: '09:30',
      end_time: '11:00',
      room_no: 'AB-304',
      topic_label: 'Graph & DP Seminar',
      updated_by: 'mem-301-teacher',
      updated_by_name: 'Dr. Elena Vance',
      updated_by_role: 'teacher',
      status: 'published',
      updated_at: hoursAgo(120),
    },
    {
      routine_id: 'rt-301-3',
      class_id: 'cls-cse301-a',
      day_of_week: 'Thursday',
      start_time: '14:00',
      end_time: '16:00',
      room_no: 'Hall 402',
      topic_label: 'Algorithms Lab (Room Swap)',
      updated_by: 'mem-301-cr',
      updated_by_name: 'Tariq Hasan',
      updated_by_role: 'monitor',
      status: 'pending_approval',
      updated_at: hoursAgo(2),
    },
    {
      routine_id: 'rt-304-1',
      class_id: 'cls-cse304-b',
      day_of_week: 'Tuesday',
      start_time: '11:15',
      end_time: '12:45',
      room_no: 'CS-210',
      topic_label: 'Relational Design & SQL',
      updated_by: 'mem-304-teacher',
      updated_by_name: 'Dr. Elena Vance',
      updated_by_role: 'teacher',
      status: 'published',
      updated_at: hoursAgo(90),
    },
    {
      routine_id: 'rt-304-2',
      class_id: 'cls-cse304-b',
      day_of_week: 'Thursday',
      start_time: '11:15',
      end_time: '12:45',
      room_no: 'Lab-108',
      topic_label: 'PostgreSQL Query Lab',
      updated_by: 'mem-304-stu2',
      updated_by_name: 'Arjun Mehta',
      updated_by_role: 'monitor',
      status: 'published',
      updated_at: hoursAgo(24),
    },
    {
      routine_id: 'rt-210-1',
      class_id: 'cls-mat210-c',
      day_of_week: 'Monday',
      start_time: '13:30',
      end_time: '15:00',
      room_no: 'M-105',
      topic_label: 'Vector Spaces Lecture',
      updated_by: 'mem-210-teacher',
      updated_by_name: 'Prof. Samuel Ortiz',
      updated_by_role: 'teacher',
      status: 'published',
      updated_at: hoursAgo(100),
    },
  ];

  const seedFiles = createSeedFiles(hoursAgo);
  const seedAnalytics = createSeedFileAnalytics(hoursAgo);
  const seedPolls = createSeedPolls(hoursAgo);
  const seedPollVotes = createSeedPollVotes();
  const seedAssignments = createSeedAssignments(hoursAgo);

  return {
    users: PREVIEW_ACCOUNTS.map(({ id, email, fullName, isPreviewUser }) => ({
      id,
      email,
      fullName,
      isPreviewUser,
    })),
    classes,
    members,
    notices,
    routines,
    files: seedFiles,
    filePageAnalytics: seedAnalytics,
    polls: seedPolls,
    pollVotes: seedPollVotes,
    assignments: seedAssignments,
    submissions: createSeedSubmissions(hoursAgo),
    vivaQueue: createSeedVivaQueue(hoursAgo),
    mistakeVault: createSeedMistakeVault(hoursAgo),
    projectTeams: createSeedProjectTeams(hoursAgo),
    muddiestPoints: createSeedMuddiestPoints(hoursAgo),
    muddiestVotes: createSeedMuddiestVotes(),
    liveSessions: createSeedLiveSessions(hoursAgo),
    attendanceLogs: createSeedAttendanceLogs(hoursAgo),
    confusedSignals: createSeedConfusedSignals(hoursAgo),
    attendanceByClass: {
      'cls-cse301-a': { attended: 21, total: 24, excused: 1, remaining: 12 },
      'cls-cse304-b': { attended: 17, total: 20, excused: 0, remaining: 14 },
      'cls-mat210-c': { attended: 14, total: 18, excused: 1, remaining: 10 },
    },
  };
}

function createSeedLiveSessions(hoursAgo: (h: number) => string): LiveSession[] {
  return [
    {
      session_id: 'sess-301-live',
      class_id: 'cls-cse301-a',
      room_slug: 'AcademicHub-CSE301-SecA-Live',
      confusion_count: 2,
      ai_auto_notes: null,
      notes_approved: false,
      is_locked: false,
      started_at: hoursAgo(0.4),
      ended_at: null,
    },
    {
      session_id: 'sess-301-past-4',
      class_id: 'cls-cse301-a',
      room_slug: 'AcademicHub-CSE301-Lec06-DP',
      confusion_count: 3,
      ai_auto_notes: [
        'CSE-301 Post-Class Recap — Dynamic Programming Foundations',
        '',
        'Core Lecture Takeaways:',
        '- Optimal substructure + overlapping subproblems justify memoization vs bottom-up tabulation.',
        '- 0/1 Knapsack collapses to a 1D DP array when iterating capacity w in reverse (W down to weight[i]).',
        '',
        'Clarifications for Muddy Concepts (3 anonymous confusion signals):',
        '- Reverse loop invariant prevents reusing item i twice in the same row transition.',
        '- Matrix Chain Multiplication fills diagonally by chain length L = 2..n in O(n^3).',
        '',
        'Next Steps:',
        '- Complete Problem Set 4 Q3 recurrence proof before Friday 11:59 PM.',
      ].join('\n'),
      notes_approved: true,
      is_locked: true,
      started_at: hoursAgo(48),
      ended_at: hoursAgo(46.5),
    },
    {
      session_id: 'sess-301-past-3',
      class_id: 'cls-cse301-a',
      room_slug: 'AcademicHub-CSE301-Lec05-Greedy',
      confusion_count: 1,
      ai_auto_notes: 'Covered Huffman coding greedy exchange argument and activity selection proof.',
      notes_approved: true,
      is_locked: true,
      started_at: hoursAgo(96),
      ended_at: hoursAgo(94.5),
    },
    {
      session_id: 'sess-301-past-2',
      class_id: 'cls-cse301-a',
      room_slug: 'AcademicHub-CSE301-Lec04-Graphs',
      confusion_count: 2,
      ai_auto_notes: null,
      notes_approved: false,
      is_locked: true,
      started_at: hoursAgo(144),
      ended_at: hoursAgo(142.5),
    },
    {
      session_id: 'sess-301-past-1',
      class_id: 'cls-cse301-a',
      room_slug: 'AcademicHub-CSE301-Lec03-Recurrence',
      confusion_count: 0,
      ai_auto_notes: null,
      notes_approved: false,
      is_locked: true,
      started_at: hoursAgo(192),
      ended_at: hoursAgo(190.5),
    },
    {
      session_id: 'sess-304-past-1',
      class_id: 'cls-cse304-b',
      room_slug: 'AcademicHub-CSE304-Lec05-Indexes',
      confusion_count: 1,
      ai_auto_notes: 'Reviewed B+ tree page splits, composite index leftmost prefix rule, and EXPLAIN ANALYZE.',
      notes_approved: true,
      is_locked: true,
      started_at: hoursAgo(30),
      ended_at: hoursAgo(28.5),
    },
  ];
}

function createSeedAttendanceLogs(hoursAgo: (h: number) => string): AttendanceLog[] {
  return [
    // Active live session (CSE-301): Tariq (CR), Arjun, Maya already joined; Nadia & Daniel not yet joined
    { session_id: 'sess-301-live', member_id: 'mem-301-teacher', joined_at: hoursAgo(0.4), status: 'present' },
    { session_id: 'sess-301-live', member_id: 'mem-301-cr', joined_at: hoursAgo(0.35), status: 'present' },
    { session_id: 'sess-301-live', member_id: 'mem-301-stu2', joined_at: hoursAgo(0.3), status: 'present' },
    { session_id: 'sess-301-live', member_id: 'mem-301-stu3', joined_at: hoursAgo(0.25), status: 'present' },

    // Past Session 4
    { session_id: 'sess-301-past-4', member_id: 'mem-301-cr', joined_at: hoursAgo(48), status: 'present' },
    { session_id: 'sess-301-past-4', member_id: 'mem-301-stu1', joined_at: hoursAgo(48), status: 'present' },
    { session_id: 'sess-301-past-4', member_id: 'mem-301-stu2', joined_at: hoursAgo(48), status: 'present' },
    { session_id: 'sess-301-past-4', member_id: 'mem-301-stu3', joined_at: hoursAgo(48), status: 'excused' },
    { session_id: 'sess-301-past-4', member_id: 'mem-301-stu4', joined_at: hoursAgo(48), status: 'absent' },

    // Past Session 3
    { session_id: 'sess-301-past-3', member_id: 'mem-301-cr', joined_at: hoursAgo(96), status: 'present' },
    { session_id: 'sess-301-past-3', member_id: 'mem-301-stu1', joined_at: hoursAgo(96), status: 'present' },
    { session_id: 'sess-301-past-3', member_id: 'mem-301-stu2', joined_at: hoursAgo(96), status: 'present' },
    { session_id: 'sess-301-past-3', member_id: 'mem-301-stu3', joined_at: hoursAgo(96), status: 'absent' },
    { session_id: 'sess-301-past-3', member_id: 'mem-301-stu4', joined_at: hoursAgo(96), status: 'present' },

    // Past Session 2
    { session_id: 'sess-301-past-2', member_id: 'mem-301-cr', joined_at: hoursAgo(144), status: 'present' },
    { session_id: 'sess-301-past-2', member_id: 'mem-301-stu1', joined_at: hoursAgo(144), status: 'present' },
    { session_id: 'sess-301-past-2', member_id: 'mem-301-stu2', joined_at: hoursAgo(144), status: 'absent' },
    { session_id: 'sess-301-past-2', member_id: 'mem-301-stu3', joined_at: hoursAgo(144), status: 'present' },
    { session_id: 'sess-301-past-2', member_id: 'mem-301-stu4', joined_at: hoursAgo(144), status: 'present' },

    // Past Session 1
    { session_id: 'sess-301-past-1', member_id: 'mem-301-cr', joined_at: hoursAgo(192), status: 'present' },
    { session_id: 'sess-301-past-1', member_id: 'mem-301-stu1', joined_at: hoursAgo(192), status: 'present' },
    { session_id: 'sess-301-past-1', member_id: 'mem-301-stu2', joined_at: hoursAgo(192), status: 'present' },
    { session_id: 'sess-301-past-1', member_id: 'mem-301-stu3', joined_at: hoursAgo(192), status: 'present' },
    { session_id: 'sess-301-past-1', member_id: 'mem-301-stu4', joined_at: hoursAgo(192), status: 'present' },

    // CSE-304
    { session_id: 'sess-304-past-1', member_id: 'mem-304-stu1', joined_at: hoursAgo(30), status: 'present' },
    { session_id: 'sess-304-past-1', member_id: 'mem-304-stu2', joined_at: hoursAgo(30), status: 'present' },
  ];
}

function createSeedConfusedSignals(hoursAgo: (h: number) => string): LiveSessionConfusedSignal[] {
  return [
    { session_id: 'sess-301-live', member_id: 'mem-301-stu2', flagged_at: hoursAgo(0.12) },
    { session_id: 'sess-301-live', member_id: 'mem-301-stu3', flagged_at: hoursAgo(0.08) },
  ];
}

function createSeedPolls(hoursAgo: (h: number) => string): PreviewPollRow[] {
  const hoursFromNow = (h: number) => new Date(Date.now() + h * 3600 * 1000).toISOString();
  return [
    {
      poll_id: 'poll-301-1',
      class_id: 'cls-cse301-a',
      created_by: 'mem-301-teacher',
      question: 'Which Dynamic Programming topic should we review live on Wednesday?',
      options: [
        'Matrix Chain Multiplication (Slide 6)',
        'Bitmask DP & TSP Reduction (Slide 7)',
        '1D Knapsack Reverse Loop Invariant (Slide 4)',
      ],
      is_anonymous: false,
      closes_at: hoursFromNow(36),
      created_at: hoursAgo(5),
    },
    {
      poll_id: 'poll-304-1',
      class_id: 'cls-cse304-b',
      created_by: 'mem-304-teacher',
      question: 'Preferred slot for extra PostgreSQL EXPLAIN ANALYZE workshop?',
      options: ['Thursday 4:00 PM (Lab-108)', 'Friday 10:30 AM (Online Live)', 'Saturday 11:00 AM'],
      is_anonymous: false,
      closes_at: hoursFromNow(48),
      created_at: hoursAgo(8),
    },
  ];
}

function createSeedPollVotes(): PreviewPollVoteRow[] {
  return [
    { poll_id: 'poll-301-1', member_id: 'mem-301-cr', selected_option: 0 },
    { poll_id: 'poll-301-1', member_id: 'mem-301-stu2', selected_option: 0 },
    { poll_id: 'poll-301-1', member_id: 'mem-301-stu3', selected_option: 1 },
    { poll_id: 'poll-304-1', member_id: 'mem-304-stu2', selected_option: 0 },
  ];
}

function createSeedAssignments(hoursAgo: (h: number) => string): ClassroomAssignment[] {
  const hoursFromNow = (h: number) => new Date(Date.now() + h * 3600 * 1000).toISOString();
  return [
    {
      assign_id: 'asgn-301-1',
      class_id: 'cls-cse301-a',
      title: 'Problem Set 4: Dynamic Programming & Memoization Proofs',
      rubric_rules: [
        { id: 'r1', label: 'Recurrence & Base Case Correctness', maxPoints: 40, description: 'Clear state definition and optimal substructure proof' },
        { id: 'r2', label: 'Time & Space Complexity Analysis', maxPoints: 30, description: 'Tight asymptotic bounds including 1D rolling optimization' },
        { id: 'r3', label: 'Worked Trace & Edge Cases', maxPoints: 30, description: 'Complete table trace for boundary inputs' },
      ],
      due_at: hoursFromNow(23.5),
      created_at: hoursAgo(72),
    },
    {
      assign_id: 'asgn-301-2',
      class_id: 'cls-cse301-a',
      title: 'Lab 05 Team Project: Matrix Chain & Bitmask TSP Visualizer',
      rubric_rules: [
        { id: 'r1', label: 'Algorithm Implementation', maxPoints: 50, description: 'O(n^3) Matrix Chain & O(n^2 2^n) Bitmask TSP' },
        { id: 'r2', label: 'Benchmark & Memory Profiling', maxPoints: 30, description: 'Measured runtime curve vs naive recursion' },
        { id: 'r3', label: 'Documentation & Team Checklist', maxPoints: 20, description: 'Clean README and verified task ownership' },
      ],
      due_at: hoursFromNow(47.5),
      created_at: hoursAgo(24),
    },
    {
      assign_id: 'asgn-304-1',
      class_id: 'cls-cse304-b',
      title: 'PostgreSQL Composite Index Benchmark Report',
      rubric_rules: [
        { id: 'r1', label: 'EXPLAIN ANALYZE Evidence', maxPoints: 50, description: 'Before/after buffer counts & query plans' },
        { id: 'r2', label: 'Index Ordering Justification', maxPoints: 50, description: 'Leftmost prefix and selectivity analysis' },
      ],
      due_at: hoursFromNow(64),
      created_at: hoursAgo(48),
    },
  ];
}

function createSeedSubmissions(hoursAgo: (h: number) => string): AssignmentSubmission[] {
  return [
    {
      assign_id: 'asgn-301-1',
      member_id: 'mem-301-cr',
      file_url: 'https://github.com/tariq-hasan/cse301-ps4-dp-proofs.pdf',
      similarity_pct: 6.4,
      marks: 92,
      feedback: 'Excellent 1D knapsack invariant proof; tighten the base case explanation on Q3.',
      submitted_at: hoursAgo(6),
    },
    {
      assign_id: 'asgn-301-1',
      member_id: 'mem-301-stu2',
      file_url: 'https://drive.example.edu/arjun-ps4-submission.pdf',
      similarity_pct: 11.2,
      marks: 84,
      feedback: 'Solid recurrence formulation; missing space complexity trade-off for Bitmask TSP.',
      submitted_at: hoursAgo(9),
    },
  ];
}

function createSeedVivaQueue(hoursAgo: (h: number) => string): VivaQueueEntry[] {
  return [
    { queue_id: 'vq-301-1', class_id: 'cls-cse301-a', member_id: 'mem-301-cr', serial_no: 1, swap_target_id: null, created_at: hoursAgo(20) },
    { queue_id: 'vq-301-2', class_id: 'cls-cse301-a', member_id: 'mem-301-stu1', serial_no: 2, swap_target_id: null, created_at: hoursAgo(20) },
    { queue_id: 'vq-301-3', class_id: 'cls-cse301-a', member_id: 'mem-301-stu2', serial_no: 3, swap_target_id: 'mem-301-stu1', created_at: hoursAgo(20) },
    { queue_id: 'vq-301-4', class_id: 'cls-cse301-a', member_id: 'mem-301-stu3', serial_no: 4, swap_target_id: null, created_at: hoursAgo(20) },
    { queue_id: 'vq-301-5', class_id: 'cls-cse301-a', member_id: 'mem-301-stu4', serial_no: 5, swap_target_id: null, created_at: hoursAgo(20) },
  ];
}

function createSeedMistakeVault(hoursAgo: (h: number) => string): MistakeVaultEntry[] {
  return [
    {
      mistake_id: 'mv-1',
      member_id: 'mem-301-stu1',
      file_id: 'file-301-1',
      concept_tag: '0/1 Knapsack reverse capacity loop (Slide 4)',
      created_at: hoursAgo(14),
    },
    {
      mistake_id: 'mv-2',
      member_id: 'mem-301-stu1',
      file_id: 'file-301-1',
      concept_tag: 'Matrix Chain diagonal split index k bounds (Slide 6)',
      created_at: hoursAgo(7),
    },
    {
      mistake_id: 'mv-3',
      member_id: 'mem-301-cr',
      file_id: 'file-301-1',
      concept_tag: 'Bitmask DP base mask initialization (Slide 7)',
      created_at: hoursAgo(11),
    },
  ];
}

function createSeedProjectTeams(hoursAgo: (h: number) => string): ProjectTeam[] {
  return [
    {
      team_id: 'team-301-1',
      assign_id: 'asgn-301-2',
      team_name: 'Dynamic Solvers',
      member_ids: ['mem-301-cr', 'mem-301-stu2'],
      task_checklist: [
        { id: 't1', title: 'Implement O(n^3) Matrix Chain parenthesization', done: true, assigneeMemberId: 'mem-301-cr' },
        { id: 't2', title: 'Build Bitmask TSP benchmark harness (n = 10..16)', done: false, assigneeMemberId: 'mem-301-stu2' },
        { id: 't3', title: 'Record complexity plots and submit PDF report', done: false, assigneeMemberId: null },
      ],
      is_locked: false,
      created_at: hoursAgo(18),
    },
    {
      team_id: 'team-301-2',
      assign_id: 'asgn-301-2',
      team_name: 'Memoized Graphs',
      member_ids: ['mem-301-stu3'],
      task_checklist: [
        { id: 't1', title: 'Design interactive DP table stepper', done: true, assigneeMemberId: 'mem-301-stu3' },
        { id: 't2', title: 'Write unit tests for edge-case weights', done: false, assigneeMemberId: null },
      ],
      is_locked: false,
      created_at: hoursAgo(12),
    },
  ];
}

function createSeedMuddiestPoints(hoursAgo: (h: number) => string): PreviewMuddiestPointRow[] {
  return [
    {
      doubt_id: 'mp-301-1',
      file_id: 'file-301-1',
      class_id: 'cls-cse301-a',
      topic_note: 'Why does iterating capacity w forwards in 1D 0/1 Knapsack turn it into Unbounded Knapsack?',
      created_at: hoursAgo(10),
    },
    {
      doubt_id: 'mp-301-2',
      file_id: 'file-301-1',
      class_id: 'cls-cse301-a',
      topic_note: 'How do we reconstruct the actual optimal parenthesization from the split table s[i][j] in Matrix Chain Multiplication?',
      created_at: hoursAgo(6),
    },
    {
      doubt_id: 'mp-301-3',
      file_id: 'file-301-2',
      class_id: 'cls-cse301-a',
      topic_note: 'What is the fastest way to tell during an exam whether an interval scheduling problem needs Greedy vs DP?',
      created_at: hoursAgo(3),
    },
  ];
}

function createSeedMuddiestVotes(): PreviewMuddiestVoteRow[] {
  return [
    { doubt_id: 'mp-301-1', member_id: 'mem-301-cr' },
    { doubt_id: 'mp-301-1', member_id: 'mem-301-stu2' },
    { doubt_id: 'mp-301-1', member_id: 'mem-301-stu3' },
    { doubt_id: 'mp-301-2', member_id: 'mem-301-stu1' },
    { doubt_id: 'mp-301-2', member_id: 'mem-301-stu2' },
    { doubt_id: 'mp-301-3', member_id: 'mem-301-stu4' },
  ];
}

function createSeedFiles(hoursAgo: (h: number) => string): ClassroomFile[] {
  return [
    {
      file_id: 'file-301-1',
      class_id: 'cls-cse301-a',
      title: 'Lecture 07: Dynamic Programming & State Transitions',
      file_url: 'cls-cse301-a/lecture-07-dynamic-programming.pdf',
      is_official: true,
      ai_summary: [
        '- Optimal substructure and overlapping subproblems convert exponential recursion into polynomial DP tables.',
        '- Top-down memoization caches reachable states lazily; bottom-up tabulation enables O(W) rolling memory.',
        '- 0/1 Knapsack 1D space compression must iterate capacity in reverse to avoid reusing items.',
        '- Interval DP (Matrix Chain Multiplication) evaluates subproblems by increasing length L in O(n^3).',
        '- Bitmask DP encodes visited subsets as integers, reducing TSP search from O(n!) to O(n^2 * 2^n).',
      ].join('\n'),
      uploaded_by: 'mem-301-teacher',
      uploader_name: 'Dr. Elena Vance',
      uploader_role: 'teacher',
      created_at: hoursAgo(28),
      page_count: 8,
    },
    {
      file_id: 'file-301-2',
      class_id: 'cls-cse301-a',
      title: 'Student Notes: Greedy vs DP Proof Patterns',
      file_url: 'cls-cse301-a/greedy-vs-dp-notes.pdf',
      is_official: false,
      ai_summary: [
        '- Verify greedy choice via exchange arguments before coding a sorting-based heuristic.',
        '- Activity selection succeeds greedily by earliest finish time; weighted intervals require DP.',
        '- Huffman prefix-free trees rely on min-heap merging of the two smallest frequencies.',
        '- Test a 3-item counterexample whenever coin denominations or weights are arbitrary.',
        '- Separate discrete 0/1 constraints (DP) from fractional divisibility (Greedy).',
      ].join('\n'),
      uploaded_by: 'mem-301-cr',
      uploader_name: 'Tariq Hasan',
      uploader_role: 'monitor',
      created_at: hoursAgo(11),
      page_count: 4,
    },
    {
      file_id: 'file-304-1',
      class_id: 'cls-cse304-b',
      title: 'Lecture 05: B+ Trees, Composite Indexes & Query Plans',
      file_url: 'cls-cse304-b/lecture-05-btree-indexes.pdf',
      is_official: true,
      ai_summary: [
        '- High-fanout B+ tree nodes align to 8 KB PostgreSQL pages, keeping lookups within 3-4 disk reads.',
        '- Composite index column order follows the leftmost prefix rule: equality columns first, range/sort second.',
        '- Covering indexes with INCLUDE enable index-only scans using the PostgreSQL visibility map.',
        '- Inspect EXPLAIN (ANALYZE, BUFFERS) to compare planner row estimates against actual heap reads.',
        '- pgvector HNSW graphs accelerate cosine nearest-neighbor RAG queries scoped by class_id.',
      ].join('\n'),
      uploaded_by: 'mem-304-teacher',
      uploader_name: 'Dr. Elena Vance',
      uploader_role: 'teacher',
      created_at: hoursAgo(18),
      page_count: 5,
    },
  ];
}

function createSeedFileAnalytics(hoursAgo: (h: number) => string): FilePageAnalytics[] {
  // CSE-301 Lecture 07 (8 slides): Tariq (CR), Nadia (stu1), Arjun (stu2) opened it.
  // Maya Lin (stu3) & Daniel Okafor (stu4) have NOT opened it yet -> appear in Unopened Roster.
  const rows: FilePageAnalytics[] = [
    // Tariq Hasan (CR)
    { file_id: 'file-301-1', member_id: 'mem-301-cr', page_number: 1, open_count: 2, seconds_spent: 38, revisit_count: 0, ai_queries_on_page: 0, flagged_confused: false, updated_at: hoursAgo(16) },
    { file_id: 'file-301-1', member_id: 'mem-301-cr', page_number: 2, open_count: 2, seconds_spent: 44, revisit_count: 0, ai_queries_on_page: 0, flagged_confused: false, updated_at: hoursAgo(16) },
    { file_id: 'file-301-1', member_id: 'mem-301-cr', page_number: 3, open_count: 3, seconds_spent: 62, revisit_count: 1, ai_queries_on_page: 0, flagged_confused: false, updated_at: hoursAgo(15) },
    { file_id: 'file-301-1', member_id: 'mem-301-cr', page_number: 4, open_count: 4, seconds_spent: 118, revisit_count: 3, ai_queries_on_page: 1, flagged_confused: false, updated_at: hoursAgo(15) },
    { file_id: 'file-301-1', member_id: 'mem-301-cr', page_number: 5, open_count: 2, seconds_spent: 52, revisit_count: 0, ai_queries_on_page: 0, flagged_confused: false, updated_at: hoursAgo(14) },
    { file_id: 'file-301-1', member_id: 'mem-301-cr', page_number: 6, open_count: 6, seconds_spent: 185, revisit_count: 5, ai_queries_on_page: 2, flagged_confused: true, updated_at: hoursAgo(14) },
    { file_id: 'file-301-1', member_id: 'mem-301-cr', page_number: 7, open_count: 5, seconds_spent: 164, revisit_count: 4, ai_queries_on_page: 2, flagged_confused: true, updated_at: hoursAgo(14) },
    { file_id: 'file-301-1', member_id: 'mem-301-cr', page_number: 8, open_count: 1, seconds_spent: 31, revisit_count: 0, ai_queries_on_page: 0, flagged_confused: false, updated_at: hoursAgo(13) },

    // Nadia Rahman (stu1)
    { file_id: 'file-301-1', member_id: 'mem-301-stu1', page_number: 1, open_count: 1, seconds_spent: 34, revisit_count: 0, ai_queries_on_page: 0, flagged_confused: false, updated_at: hoursAgo(12) },
    { file_id: 'file-301-1', member_id: 'mem-301-stu1', page_number: 2, open_count: 2, seconds_spent: 49, revisit_count: 0, ai_queries_on_page: 0, flagged_confused: false, updated_at: hoursAgo(12) },
    { file_id: 'file-301-1', member_id: 'mem-301-stu1', page_number: 3, open_count: 2, seconds_spent: 75, revisit_count: 1, ai_queries_on_page: 0, flagged_confused: false, updated_at: hoursAgo(12) },
    { file_id: 'file-301-1', member_id: 'mem-301-stu1', page_number: 4, open_count: 5, seconds_spent: 132, revisit_count: 3, ai_queries_on_page: 1, flagged_confused: true, updated_at: hoursAgo(11) },
    { file_id: 'file-301-1', member_id: 'mem-301-stu1', page_number: 5, open_count: 2, seconds_spent: 48, revisit_count: 1, ai_queries_on_page: 0, flagged_confused: false, updated_at: hoursAgo(11) },
    { file_id: 'file-301-1', member_id: 'mem-301-stu1', page_number: 6, open_count: 7, seconds_spent: 210, revisit_count: 6, ai_queries_on_page: 3, flagged_confused: true, updated_at: hoursAgo(10) },
    { file_id: 'file-301-1', member_id: 'mem-301-stu1', page_number: 7, open_count: 4, seconds_spent: 145, revisit_count: 3, ai_queries_on_page: 1, flagged_confused: false, updated_at: hoursAgo(10) },
    { file_id: 'file-301-1', member_id: 'mem-301-stu1', page_number: 8, open_count: 1, seconds_spent: 26, revisit_count: 0, ai_queries_on_page: 0, flagged_confused: false, updated_at: hoursAgo(10) },

    // Arjun Mehta (stu2)
    { file_id: 'file-301-1', member_id: 'mem-301-stu2', page_number: 1, open_count: 1, seconds_spent: 28, revisit_count: 0, ai_queries_on_page: 0, flagged_confused: false, updated_at: hoursAgo(9) },
    { file_id: 'file-301-1', member_id: 'mem-301-stu2', page_number: 2, open_count: 1, seconds_spent: 41, revisit_count: 0, ai_queries_on_page: 0, flagged_confused: false, updated_at: hoursAgo(9) },
    { file_id: 'file-301-1', member_id: 'mem-301-stu2', page_number: 3, open_count: 3, seconds_spent: 88, revisit_count: 2, ai_queries_on_page: 1, flagged_confused: false, updated_at: hoursAgo(9) },
    { file_id: 'file-301-1', member_id: 'mem-301-stu2', page_number: 4, open_count: 3, seconds_spent: 94, revisit_count: 2, ai_queries_on_page: 1, flagged_confused: false, updated_at: hoursAgo(8) },
    { file_id: 'file-301-1', member_id: 'mem-301-stu2', page_number: 5, open_count: 1, seconds_spent: 39, revisit_count: 0, ai_queries_on_page: 0, flagged_confused: false, updated_at: hoursAgo(8) },
    { file_id: 'file-301-1', member_id: 'mem-301-stu2', page_number: 6, open_count: 5, seconds_spent: 174, revisit_count: 4, ai_queries_on_page: 2, flagged_confused: true, updated_at: hoursAgo(8) },
    { file_id: 'file-301-1', member_id: 'mem-301-stu2', page_number: 7, open_count: 6, seconds_spent: 196, revisit_count: 5, ai_queries_on_page: 2, flagged_confused: true, updated_at: hoursAgo(7) },
    { file_id: 'file-301-1', member_id: 'mem-301-stu2', page_number: 8, open_count: 1, seconds_spent: 22, revisit_count: 0, ai_queries_on_page: 0, flagged_confused: false, updated_at: hoursAgo(7) },

    // CSE-304 Lecture 05
    { file_id: 'file-304-1', member_id: 'mem-304-stu2', page_number: 1, open_count: 2, seconds_spent: 42, revisit_count: 0, ai_queries_on_page: 0, flagged_confused: false, updated_at: hoursAgo(6) },
    { file_id: 'file-304-1', member_id: 'mem-304-stu2', page_number: 2, open_count: 4, seconds_spent: 135, revisit_count: 3, ai_queries_on_page: 1, flagged_confused: true, updated_at: hoursAgo(6) },
    { file_id: 'file-304-1', member_id: 'mem-304-stu2', page_number: 3, open_count: 2, seconds_spent: 54, revisit_count: 1, ai_queries_on_page: 0, flagged_confused: false, updated_at: hoursAgo(5) },
    { file_id: 'file-304-1', member_id: 'mem-304-stu2', page_number: 4, open_count: 3, seconds_spent: 92, revisit_count: 2, ai_queries_on_page: 1, flagged_confused: false, updated_at: hoursAgo(5) },
    { file_id: 'file-304-1', member_id: 'mem-304-stu2', page_number: 5, open_count: 2, seconds_spent: 68, revisit_count: 1, ai_queries_on_page: 0, flagged_confused: false, updated_at: hoursAgo(5) },
  ];
  return rows;
}

function loadDB(): PreviewDB {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PreviewDB>;
      const now = Date.now();
      const hoursAgo = (h: number) => new Date(now - h * 3600 * 1000).toISOString();
      let mutated = false;
      if (!Array.isArray(parsed.files)) {
        parsed.files = createSeedFiles(hoursAgo);
        mutated = true;
      }
      if (!Array.isArray(parsed.filePageAnalytics)) {
        parsed.filePageAnalytics = createSeedFileAnalytics(hoursAgo);
        mutated = true;
      }
      if (!Array.isArray(parsed.polls)) {
        parsed.polls = createSeedPolls(hoursAgo);
        mutated = true;
      }
      if (!Array.isArray(parsed.pollVotes)) {
        parsed.pollVotes = createSeedPollVotes();
        mutated = true;
      }
      if (!Array.isArray(parsed.assignments)) {
        parsed.assignments = createSeedAssignments(hoursAgo);
        mutated = true;
      } else {
        // Ensure legacy seeded assignments have rubric_rules array
        for (const a of parsed.assignments) {
          if (!Array.isArray((a as ClassroomAssignment).rubric_rules)) {
            (a as ClassroomAssignment).rubric_rules = [
              { id: 'r1', label: 'Core Correctness', maxPoints: 60 },
              { id: 'r2', label: 'Analysis & Clarity', maxPoints: 40 },
            ];
            mutated = true;
          }
        }
      }
      if (!Array.isArray(parsed.submissions)) {
        parsed.submissions = createSeedSubmissions(hoursAgo);
        mutated = true;
      }
      if (!Array.isArray(parsed.vivaQueue)) {
        parsed.vivaQueue = createSeedVivaQueue(hoursAgo);
        mutated = true;
      }
      if (!Array.isArray(parsed.mistakeVault)) {
        parsed.mistakeVault = createSeedMistakeVault(hoursAgo);
        mutated = true;
      }
      if (!Array.isArray(parsed.projectTeams)) {
        parsed.projectTeams = createSeedProjectTeams(hoursAgo);
        mutated = true;
      }
      if (!Array.isArray(parsed.muddiestPoints)) {
        parsed.muddiestPoints = createSeedMuddiestPoints(hoursAgo);
        mutated = true;
      }
      if (!Array.isArray(parsed.muddiestVotes)) {
        parsed.muddiestVotes = createSeedMuddiestVotes();
        mutated = true;
      }
      if (!Array.isArray(parsed.liveSessions)) {
        parsed.liveSessions = createSeedLiveSessions(hoursAgo);
        mutated = true;
      }
      if (!Array.isArray(parsed.attendanceLogs)) {
        parsed.attendanceLogs = createSeedAttendanceLogs(hoursAgo);
        mutated = true;
      }
      if (!Array.isArray(parsed.confusedSignals)) {
        parsed.confusedSignals = createSeedConfusedSignals(hoursAgo);
        mutated = true;
      }
      if (mutated) {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
      }
      return parsed as PreviewDB;
    }
  } catch {
    // Fall through to seed
  }
  const seeded = createSeedDB();
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
  return seeded;
}

function saveDB(db: PreviewDB): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
}

function computeAttendanceMetrics(
  raw?: { attended: number; total: number; excused: number; remaining: number },
): StudentAttendanceMetrics {
  const attended = raw?.attended ?? 16;
  const total = raw?.total ?? 18;
  const excused = raw?.excused ?? 0;
  const remainingSessions = raw?.remaining ?? 12;
  const effectivePresent = attended + excused;
  const percentage = total > 0 ? Math.round((effectivePresent / total) * 1000) / 10 : 100;
  // Safe Skip-Buffer: max future classes student can miss while staying >= 80%
  // effectivePresent / (total + skips) >= 0.8 => skips <= floor(effectivePresent / 0.8 - total)
  const rawBuffer = Math.floor(effectivePresent / 0.8 - total);
  const safeSkipBuffer = Math.max(0, Math.min(remainingSessions, rawBuffer));
  return {
    attended,
    total,
    excused,
    remainingSessions,
    percentage,
    safeSkipBuffer,
  };
}

export function getPreviewSession(): UserProfile | null {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as UserProfile) : null;
  } catch {
    return null;
  }
}

export function setPreviewSession(user: UserProfile | null): void {
  if (!user) {
    window.localStorage.removeItem(SESSION_KEY);
    return;
  }
  window.localStorage.setItem(SESSION_KEY, JSON.stringify(user));
}

export function previewSignIn(email: string, fullName?: string): UserProfile {
  const db = loadDB();
  const normalized = email.trim().toLowerCase();
  let existing = db.users.find((u) => u.email.toLowerCase() === normalized);
  if (!existing) {
    existing = {
      id: `usr-custom-${Date.now()}`,
      email: normalized,
      fullName: fullName?.trim() || normalized.split('@')[0].replace(/[._]/g, ' '),
      isPreviewUser: true,
    };
    db.users.push(existing);
    saveDB(db);
  }
  setPreviewSession(existing);
  return existing;
}

export function previewGetMemberships(userId: string): ClassroomMembership[] {
  const db = loadDB();
  return db.members
    .filter((m) => m.auth_user_id === userId)
    .map((member) => {
      const classroom = db.classes.find((c) => c.class_id === member.class_id);
      return classroom ? { classroom, member } : null;
    })
    .filter((item): item is ClassroomMembership => item !== null);
}

export function previewGetSnapshot(classId: string, currentMemberId?: string): ClassroomSnapshot {
  const db = loadDB();
  const members = db.members.filter((m) => m.class_id === classId);
  const memberById = new Map(members.map((m) => [m.member_id, m]));

  const notices = db.notices
    .filter((n) => n.class_id === classId)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map((n) => ({
      ...n,
      author_name: n.author_name ?? memberById.get(n.posted_by)?.full_name ?? 'Staff',
      author_role: n.author_role ?? memberById.get(n.posted_by)?.role ?? 'teacher',
    }));

  const routines = db.routines
    .filter((r) => r.class_id === classId)
    .sort((a, b) => a.start_time.localeCompare(b.start_time))
    .map((r) => ({
      ...r,
      updated_by_name: r.updated_by_name ?? memberById.get(r.updated_by)?.full_name ?? 'Staff',
      updated_by_role: r.updated_by_role ?? memberById.get(r.updated_by)?.role ?? 'teacher',
    }));

  const files = db.files
    .filter((f) => f.class_id === classId)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map((f) => ({
      ...f,
      uploader_name: f.uploader_name ?? memberById.get(f.uploaded_by)?.full_name ?? 'Member',
      uploader_role: f.uploader_role ?? memberById.get(f.uploaded_by)?.role ?? 'student',
    }));

  const polls: ClassroomPoll[] = db.polls
    .filter((p) => p.class_id === classId)
    .sort((a, b) => new Date(b.closes_at).getTime() - new Date(a.closes_at).getTime())
    .map((p) => {
      const votes = db.pollVotes.filter((v) => v.poll_id === p.poll_id);
      const voteCounts = p.options.map(
        (_, idx) => votes.filter((v) => v.selected_option === idx).length,
      );
      const mine = currentMemberId
        ? votes.find((v) => v.member_id === currentMemberId)
        : undefined;
      return {
        ...p,
        vote_counts: voteCounts,
        total_votes: votes.length,
        my_selected_option: mine ? mine.selected_option : null,
      };
    });

  const assignments = db.assignments
    .filter((a) => a.class_id === classId)
    .sort((a, b) => new Date(a.due_at).getTime() - new Date(b.due_at).getTime());

  const liveSessions = db.liveSessions
    .filter((s) => s.class_id === classId)
    .sort((a, b) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime());
  const sessionIds = new Set(liveSessions.map((s) => s.session_id));

  const currentMember = currentMemberId ? memberById.get(currentMemberId) : undefined;
  const isTeacher = currentMember?.role === 'teacher';

  const attendanceLogs = db.attendanceLogs.filter((l) => sessionIds.has(l.session_id));
  // Strict privacy parity with RLS: only teacher sees all confused "?" signals; learners only see their own
  const confusedSignals = db.confusedSignals.filter(
    (c) =>
      sessionIds.has(c.session_id) &&
      (isTeacher || (currentMemberId && c.member_id === currentMemberId)),
  );

  const computedAtt =
    liveSessions.length > 0 && currentMemberId
      ? computeStudentAttendanceProjection({
          sessions: liveSessions,
          logs: attendanceLogs,
          memberId: currentMemberId,
          remainingSessions: db.attendanceByClass[classId]?.remaining ?? 12,
        })
      : null;

  const attendanceMetrics: StudentAttendanceMetrics = computedAtt
    ? {
        attended: computedAtt.attended,
        total: computedAtt.total,
        excused: computedAtt.excused,
        remainingSessions: computedAtt.remainingSessions,
        percentage: computedAtt.percentage,
        safeSkipBuffer: computedAtt.safeSkipBuffer,
      }
    : computeAttendanceMetrics(db.attendanceByClass[classId]);

  const assignIds = new Set(assignments.map((a) => a.assign_id));

  // STRICT Private Gradebook RLS parity: Teacher sees all submissions; Student/CR sees ONLY their own!
  const submissions: AssignmentSubmission[] = db.submissions
    .filter(
      (s) =>
        assignIds.has(s.assign_id) &&
        (isTeacher || (currentMemberId && s.member_id === currentMemberId)),
    )
    .map((s) => ({
      ...s,
      student_name: memberById.get(s.member_id)?.full_name ?? 'Student',
      student_roll: memberById.get(s.member_id)?.student_roll ?? null,
    }));

  const vivaQueue: VivaQueueEntry[] = db.vivaQueue
    .filter((v) => v.class_id === classId)
    .sort((a, b) => a.serial_no - b.serial_no);

  // STRICT Mistake Vault RLS parity: owner-only!
  const mistakeVault: MistakeVaultEntry[] = db.mistakeVault
    .filter((m) => currentMemberId && m.member_id === currentMemberId)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  const projectTeams: ProjectTeam[] = db.projectTeams
    .filter((t) => assignIds.has(t.assign_id))
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

  const muddiestPoints: MuddiestPoint[] = db.muddiestPoints
    .filter((mp) => mp.class_id === classId)
    .map((mp) => {
      const votes = db.muddiestVotes.filter((v) => v.doubt_id === mp.doubt_id);
      return {
        ...mp,
        upvote_count: votes.length,
        has_my_vote: Boolean(currentMemberId && votes.some((v) => v.member_id === currentMemberId)),
      };
    })
    .sort((a, b) => b.upvote_count - a.upvote_count || new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  return {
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
    attendanceMetrics,
  };
}

export function previewCreateClassroom(params: {
  user: UserProfile;
  courseCode: string;
  sectionName: string;
  crNeedsApproval: boolean;
  aiHintMode: boolean;
}): ClassroomMembership {
  const db = loadDB();
  const joinCode = `${params.courseCode.replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase()}${Math.floor(
    100 + Math.random() * 899,
  )}`;
  const classId = `cls-${Date.now()}`;
  const classroom: Classroom = {
    class_id: classId,
    course_code: params.courseCode.trim().toUpperCase(),
    section_name: params.sectionName.trim(),
    join_code: joinCode,
    ai_hint_mode: params.aiHintMode,
    cr_needs_approval: params.crNeedsApproval,
    is_simulated: false,
    owner_user_id: params.user.id,
    created_at: new Date().toISOString(),
  };

  const member: ClassMember = {
    member_id: `mem-${Date.now()}`,
    class_id: classId,
    auth_user_id: params.user.id,
    student_roll: null,
    full_name: params.user.fullName,
    email: params.user.email,
    role: 'teacher',
    is_simulated: false,
    joined_at: new Date().toISOString(),
  };

  db.classes.push(classroom);
  db.members.push(member);
  db.attendanceByClass[classId] = { attended: 0, total: 0, excused: 0, remaining: 24 };
  saveDB(db);
  return { classroom, member };
}

export function previewJoinClassroom(params: {
  user: UserProfile;
  joinCode: string;
  studentRoll?: string;
}): ClassroomMembership {
  const db = loadDB();
  const normalizedCode = params.joinCode.trim().toUpperCase();
  const classroom = db.classes.find(
    (c) => c.join_code.toUpperCase() === normalizedCode && !c.is_simulated,
  );
  if (!classroom) {
    throw new Error('No classroom found with that join code. Try ALG301, DBS304, or LIN210.');
  }

  const existing = db.members.find(
    (m) => m.class_id === classroom.class_id && m.auth_user_id === params.user.id,
  );
  if (existing) {
    return { classroom, member: existing };
  }

  const member: ClassMember = {
    member_id: `mem-${Date.now()}`,
    class_id: classroom.class_id,
    auth_user_id: params.user.id,
    student_roll: params.studentRoll?.trim() || '2104099',
    full_name: params.user.fullName,
    email: params.user.email,
    role: 'student',
    is_simulated: false,
    joined_at: new Date().toISOString(),
  };

  db.members.push(member);
  saveDB(db);
  return { classroom, member };
}

export function previewUpdateClassSettings(
  classId: string,
  actorMember: ClassMember,
  updates: Partial<Pick<Classroom, 'ai_hint_mode' | 'cr_needs_approval'>>,
): Classroom {
  if (actorMember.role !== 'teacher') {
    throw new Error('Blocked by RLS: Only the class teacher can modify classroom settings.');
  }
  const db = loadDB();
  const cls = db.classes.find((c) => c.class_id === classId);
  if (!cls) throw new Error('Classroom not found');
  Object.assign(cls, updates);
  saveDB(db);
  return cls;
}

export function previewAppointRole(
  classId: string,
  actorMember: ClassMember,
  targetMemberId: string,
  nextRole: Extract<MemberRole, 'monitor' | 'student'>,
): void {
  if (actorMember.role !== 'teacher') {
    throw new Error('Blocked by RLS: Only the class teacher can appoint a Class Representative.');
  }
  const db = loadDB();
  const target = db.members.find(
    (m) => m.class_id === classId && m.member_id === targetMemberId,
  );
  if (!target || target.role === 'teacher') {
    throw new Error('Cannot change role for this member.');
  }
  target.role = nextRole;
  saveDB(db);
}

export function previewCreateNotice(params: {
  classId: string;
  actorMember: ClassMember;
  title: string;
  body: string;
  isUrgent: boolean;
}): Notice {
  if (!['teacher', 'monitor'].includes(params.actorMember.role)) {
    throw new Error('Blocked by RLS: Only Teachers and CRs can post classroom notices.');
  }
  const db = loadDB();
  const notice: Notice = {
    notice_id: `not-${Date.now()}`,
    class_id: params.classId,
    posted_by: params.actorMember.member_id,
    author_name: params.actorMember.full_name,
    author_role: params.actorMember.role,
    title: params.title.trim(),
    body: params.body.trim(),
    is_urgent: params.isUrgent,
    created_at: new Date().toISOString(),
    read_member_ids: [params.actorMember.member_id],
  };
  db.notices.unshift(notice);
  saveDB(db);
  return notice;
}

export function previewMarkNoticeRead(noticeId: string, memberId: string): void {
  const db = loadDB();
  const notice = db.notices.find((n) => n.notice_id === noticeId);
  if (!notice) return;
  if (!notice.read_member_ids.includes(memberId)) {
    notice.read_member_ids.push(memberId);
    saveDB(db);
  }
}

export function previewUpsertRoutine(params: {
  classId: string;
  actorMember: ClassMember;
  routineId?: string;
  dayOfWeek: DayOfWeek;
  startTime: string;
  endTime: string;
  roomNo: string;
  topicLabel: string;
}): RoutineSlot {
  if (!['teacher', 'monitor'].includes(params.actorMember.role)) {
    throw new Error('Blocked by RLS: Students cannot edit classroom routines.');
  }
  const db = loadDB();
  const cls = db.classes.find((c) => c.class_id === params.classId);
  if (!cls) throw new Error('Classroom not found');

  const status =
    params.actorMember.role === 'monitor' && cls.cr_needs_approval
      ? 'pending_approval'
      : 'published';

  if (params.routineId) {
    const existing = db.routines.find(
      (r) => r.routine_id === params.routineId && r.class_id === params.classId,
    );
    if (!existing) throw new Error('Routine slot not found');
    existing.day_of_week = params.dayOfWeek;
    existing.start_time = params.startTime;
    existing.end_time = params.endTime;
    existing.room_no = params.roomNo.trim();
    existing.topic_label = params.topicLabel.trim() || 'Lecture';
    existing.updated_by = params.actorMember.member_id;
    existing.updated_by_name = params.actorMember.full_name;
    existing.updated_by_role = params.actorMember.role;
    existing.status = status;
    existing.updated_at = new Date().toISOString();
    saveDB(db);
    return existing;
  }

  const slot: RoutineSlot = {
    routine_id: `rt-${Date.now()}`,
    class_id: params.classId,
    day_of_week: params.dayOfWeek,
    start_time: params.startTime,
    end_time: params.endTime,
    room_no: params.roomNo.trim(),
    topic_label: params.topicLabel.trim() || 'Lecture',
    updated_by: params.actorMember.member_id,
    updated_by_name: params.actorMember.full_name,
    updated_by_role: params.actorMember.role,
    status,
    updated_at: new Date().toISOString(),
  };
  db.routines.push(slot);
  saveDB(db);
  return slot;
}

export function previewResolveRoutineApproval(params: {
  classId: string;
  actorMember: ClassMember;
  routineId: string;
  decision: 'approve' | 'reject';
}): void {
  if (params.actorMember.role !== 'teacher') {
    throw new Error('Blocked by RLS: Only the class teacher can approve or reject routine edits.');
  }
  const db = loadDB();
  if (params.decision === 'approve') {
    const slot = db.routines.find(
      (r) => r.routine_id === params.routineId && r.class_id === params.classId,
    );
    if (slot) {
      slot.status = 'published';
      slot.updated_at = new Date().toISOString();
    }
  } else {
    db.routines = db.routines.filter(
      (r) => !(r.routine_id === params.routineId && r.class_id === params.classId),
    );
  }
  saveDB(db);
}

export function previewDeleteRoutine(
  classId: string,
  actorMember: ClassMember,
  routineId: string,
): void {
  if (actorMember.role !== 'teacher') {
    throw new Error('Blocked by RLS: Only the class teacher can delete routine slots.');
  }
  const db = loadDB();
  db.routines = db.routines.filter(
    (r) => !(r.routine_id === routineId && r.class_id === classId),
  );
  saveDB(db);
}

// ============================================================================
// Phase 2: Preview Files, Signed PDF Bytes & Page Analytics
// ============================================================================

export async function previewUploadFile(params: {
  classId: string;
  actorMember: ClassMember;
  title: string;
  file: File;
}): Promise<{ file: ClassroomFile; processing: FileProcessingResult }> {
  const db = loadDB();
  const fileId = `file-${Date.now()}`;
  const isOfficial = params.actorMember.role === 'teacher';
  const bytes = new Uint8Array(await params.file.arrayBuffer());
  uploadedPreviewPdfBytes.set(fileId, bytes);

  const summary = [
    `- Indexed "${params.title.trim()}" into section-isolated pgvector knowledge chunks (Preview Mode).`,
    `- Uploaded by ${params.actorMember.full_name} (${isOfficial ? 'Official Lecture Slides' : 'Student Shared Material'}).`,
    '- Open any slide inside the PDF.js reader to track active reading seconds and revisit loops.',
    '- Click "I\'m stuck on this page" on complex derivations to update the Teacher 3D Confusion Heatmap.',
    '- Connect Supabase Storage + deploy process-file-upload Edge Function for live Gemini summaries & Resend alerts.',
  ].join('\n');

  const record: ClassroomFile = {
    file_id: fileId,
    class_id: params.classId,
    title: params.title.trim(),
    file_url: `${params.classId}/${fileId}.pdf`,
    is_official: isOfficial,
    ai_summary: summary,
    uploaded_by: params.actorMember.member_id,
    uploader_name: params.actorMember.full_name,
    uploader_role: params.actorMember.role,
    created_at: new Date().toISOString(),
  };

  db.files.unshift(record);
  saveDB(db);

  const memberCount = db.members.filter((m) => m.class_id === params.classId).length;
  return {
    file: record,
    processing: {
      processed: true,
      aiSummary: summary,
      chunksIndexed: 12,
      emailsCaptured: memberCount,
    },
  };
}

export function previewTriggerProcessFile(fileId: string): FileProcessingResult {
  const db = loadDB();
  const target = db.files.find((f) => f.file_id === fileId);
  if (!target) {
    throw new Error('File not found in preview classroom.');
  }
  const summary =
    target.ai_summary ||
    [
      `- Summarized "${target.title}" across extracted lecture slides.`,
      '- Key theorems, definitions, and worked examples indexed into knowledge_chunks.',
      '- Ideal for pre-exam revision and slide-cited AI tutor queries.',
      '- Flag unclear pages inside the reader to alert the section instructor.',
      '- Section members alerted via unified sendEmail() pipeline.',
    ].join('\n');
  target.ai_summary = summary;
  saveDB(db);
  return { processed: true, aiSummary: summary, chunksIndexed: 10, emailsCaptured: 4 };
}

export function previewDeleteFile(
  classId: string,
  actorMember: ClassMember,
  fileId: string,
): void {
  const db = loadDB();
  const target = db.files.find((f) => f.file_id === fileId && f.class_id === classId);
  if (!target) return;
  if (actorMember.role !== 'teacher' && target.uploaded_by !== actorMember.member_id) {
    throw new Error('Blocked by RLS: Only the Teacher or original uploader can delete this file.');
  }
  db.files = db.files.filter((f) => !(f.file_id === fileId && f.class_id === classId));
  db.filePageAnalytics = db.filePageAnalytics.filter((a) => a.file_id !== fileId);
  uploadedPreviewPdfBytes.delete(fileId);
  saveDB(db);
}

export function previewGetFilePdfBytes(file: ClassroomFile, courseCode?: string): Uint8Array {
  const uploaded = uploadedPreviewPdfBytes.get(file.file_id);
  if (uploaded) {
    // Return a fresh copy so PDF.js worker transfer does not detach our stored buffer
    return uploaded.slice();
  }
  return getPreviewPdfBytes(file.file_id, file.title, courseCode);
}

export function previewGetFilePageAnalytics(params: {
  fileId: string;
  actorMember: ClassMember;
}): FilePageAnalytics[] {
  const db = loadDB();
  const rows = db.filePageAnalytics.filter((a) => a.file_id === params.fileId);
  if (params.actorMember.role === 'teacher') {
    return rows;
  }
  return rows.filter((a) => a.member_id === params.actorMember.member_id);
}

export function previewRecordPageAnalytics(params: {
  fileId: string;
  memberId: string;
  pageNumber: number;
  openDelta?: number;
  secondsDelta?: number;
  revisitDelta?: number;
  aiQueryDelta?: number;
  flaggedConfused?: boolean;
}): FilePageAnalytics {
  const db = loadDB();
  let row = db.filePageAnalytics.find(
    (a) =>
      a.file_id === params.fileId &&
      a.member_id === params.memberId &&
      a.page_number === params.pageNumber,
  );

  if (!row) {
    row = {
      file_id: params.fileId,
      member_id: params.memberId,
      page_number: params.pageNumber,
      open_count: Math.max(0, params.openDelta ?? 0),
      seconds_spent: Math.max(0, params.secondsDelta ?? 0),
      revisit_count: Math.max(0, params.revisitDelta ?? 0),
      ai_queries_on_page: Math.max(0, params.aiQueryDelta ?? 0),
      flagged_confused: params.flaggedConfused ?? false,
      updated_at: new Date().toISOString(),
    };
    db.filePageAnalytics.push(row);
  } else {
    row.open_count += Math.max(0, params.openDelta ?? 0);
    row.seconds_spent += Math.max(0, params.secondsDelta ?? 0);
    row.revisit_count += Math.max(0, params.revisitDelta ?? 0);
    row.ai_queries_on_page += Math.max(0, params.aiQueryDelta ?? 0);
    if (typeof params.flaggedConfused === 'boolean') {
      row.flagged_confused = params.flaggedConfused;
    }
    row.updated_at = new Date().toISOString();
  }

  saveDB(db);
  return { ...row };
}

// ============================================================================
// Phase 3: Preview Poll Voting & Class-Scoped AI Chat Assistant
// ============================================================================

export function previewVotePoll(params: {
  pollId: string;
  memberId: string;
  optionIndex: number;
}): ClassroomPoll {
  const db = loadDB();
  const poll = db.polls.find((p) => p.poll_id === params.pollId);
  if (!poll) throw new Error('Poll not found.');
  if (new Date(poll.closes_at).getTime() <= Date.now()) {
    throw new Error('This poll is closed for voting.');
  }
  if (params.optionIndex < 0 || params.optionIndex >= poll.options.length) {
    throw new Error('Invalid poll option.');
  }

  const existing = db.pollVotes.find(
    (v) => v.poll_id === params.pollId && v.member_id === params.memberId,
  );
  if (existing) {
    existing.selected_option = params.optionIndex;
  } else {
    db.pollVotes.push({
      poll_id: params.pollId,
      member_id: params.memberId,
      selected_option: params.optionIndex,
    });
  }
  saveDB(db);

  const votes = db.pollVotes.filter((v) => v.poll_id === poll.poll_id);
  const voteCounts = poll.options.map(
    (_, idx) => votes.filter((v) => v.selected_option === idx).length,
  );
  return {
    ...poll,
    vote_counts: voteCounts,
    total_votes: votes.length,
    my_selected_option: params.optionIndex,
  };
}

export function buildLocalClassroomAiReply(params: {
  classroom: Classroom;
  member: ClassMember;
  snapshot: ClassroomSnapshot;
  message: string;
  requestedTool?: AiToolKind;
  contextFileId?: string;
  contextPageNumber?: number;
  signedUrlByFileId?: Record<string, string | null>;
  fallbackNotice?: string;
}): AiChatMessage {
  const { classroom, snapshot, message, requestedTool, contextFileId, contextPageNumber } = params;
  const hintMode = classroom.ai_hint_mode;
  const lower = message.toLowerCase();

  let intent: AiToolKind = requestedTool ?? 'qa';
  if (!requestedTool) {
    if (/\b(bring me|find the file|get the slides|download|slide deck|pdf)\b/.test(lower)) {
      intent = 'bring_file';
    } else if (/\b(mcq|multiple choice|practice quiz|quiz me|test me)\b/.test(lower)) {
      intent = 'generate_mcqs';
    } else if (/\b(viva|oral exam|interview|defend)\b/.test(lower)) {
      intent = 'generate_viva';
    } else if (/\b(poll|polls|vote|ballot)\b/.test(lower)) {
      intent = 'class_polls';
    } else if (/\b(reminder|deadline|due|upcoming|next class|schedule)\b/.test(lower)) {
      intent = 'class_reminders';
    }
  }

  const primaryFile =
    (contextFileId ? snapshot.files.find((f) => f.file_id === contextFileId) : null) ??
    snapshot.files.find((f) => f.is_official) ??
    snapshot.files[0] ??
    null;

  const cards: ChatToolCard[] = [];
  let content = '';

  if (intent === 'bring_file') {
    const matchedFiles = snapshot.files.slice(0, 2);
    for (const f of matchedFiles) {
      cards.push({
        type: 'bring_file',
        fileId: f.file_id,
        title: f.title,
        isOfficial: f.is_official,
        summaryBullets: (f.ai_summary ?? '')
          .split('\n')
          .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
          .filter(Boolean)
          .slice(0, 5),
        signedDownloadUrl: params.signedUrlByFileId?.[f.file_id] ?? null,
        recommendedPage: contextPageNumber ?? 1,
        createdAt: f.created_at,
      });
    }
    content =
      matchedFiles.length > 0
        ? hintMode
          ? `Retrieved ${matchedFiles.length} deck${matchedFiles.length === 1 ? '' : 's'} for ${classroom.course_code}. Hint-Only Mode is active—inspect the slides first and ask a targeted question if a proof step feels stuck.`
          : `Here ${matchedFiles.length === 1 ? 'is the matching slide deck' : 'are the top slide decks'} in ${classroom.course_code}. Open in the PDF.js reader, download a private copy, review the 5-bullet summary, or send it to Gmail.`
        : `No PDF slide decks have been uploaded to ${classroom.course_code} yet. Upload one under Files & Slides first.`;
  } else if (intent === 'class_polls') {
    for (const p of snapshot.polls.slice(0, 3)) {
      cards.push({
        type: 'poll',
        pollId: p.poll_id,
        question: p.question,
        options: p.options,
        voteCounts: p.vote_counts,
        totalVotes: p.total_votes,
        mySelectedOption: p.my_selected_option,
        closesAt: p.closes_at,
        isClosed: new Date(p.closes_at).getTime() <= Date.now(),
        isAnonymous: p.is_anonymous,
      });
    }
    content =
      cards.length > 0
        ? `Showing ${cards.length} classroom poll${cards.length === 1 ? '' : 's'} for ${classroom.course_code}. Select an option directly on the card to cast or update your vote.`
        : `There are no open polls in ${classroom.course_code} right now.`;
  } else if (intent === 'class_reminders') {
    const items = [
      ...snapshot.assignments.map((a) => ({
        id: `assign-${a.assign_id}`,
        category: 'assignment' as const,
        title: a.title,
        dueLabel: `Due ${new Date(a.due_at).toLocaleString(undefined, {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })}`,
        details: `Submitted in ${classroom.course_code}.`,
      })),
      ...snapshot.polls
        .filter((p) => new Date(p.closes_at).getTime() > Date.now())
        .map((p) => ({
          id: `poll-${p.poll_id}`,
          category: 'poll' as const,
          title: `Poll: ${p.question}`,
          dueLabel: `Closes ${new Date(p.closes_at).toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric',
          })}`,
          details: 'Cast your vote before the deadline.',
        })),
      ...snapshot.routines
        .filter((r) => r.status === 'published')
        .slice(0, 3)
        .map((r) => ({
          id: `rt-${r.routine_id}`,
          category: 'routine' as const,
          title: `${r.topic_label} (${r.day_of_week})`,
          dueLabel: `${r.start_time} · Room ${r.room_no}`,
          details: `Weekly published session for ${classroom.course_code}.`,
        })),
      ...snapshot.notices
        .filter((n) => n.is_urgent)
        .slice(0, 2)
        .map((n) => ({
          id: `not-${n.notice_id}`,
          category: 'notice' as const,
          title: `Urgent: ${n.title}`,
          dueLabel: 'Urgent Notice',
          details: n.body.slice(0, 140),
        })),
    ];
    cards.push({
      type: 'reminders',
      courseCode: classroom.course_code,
      items,
    });
    content =
      items.length > 0
        ? `Compiled ${items.length} active reminder${items.length === 1 ? '' : 's'} for ${classroom.course_code}. Use "Send to Gmail" on any item to email yourself a reminder.`
        : `No upcoming assignments, polls, or urgent notices are scheduled in ${classroom.course_code}.`;
  } else if (intent === 'generate_mcqs') {
    const fileTitle = primaryFile?.title ?? `${classroom.course_code} Core Lecture`;
    const fileId = primaryFile?.file_id ?? null;
    cards.push({
      type: 'mcq_quiz',
      topic: primaryFile?.title ?? classroom.course_code,
      hintMode,
      questions: [
        {
          id: `mcq-local-1-${Date.now()}`,
          question: `In ${classroom.course_code}, why must the 1D space-optimized 0/1 Knapsack inner loop iterate capacity w backwards from W down to wt[i]?`,
          options: [
            'To prevent reusing item i multiple times within the same row',
            'To reduce asymptotic time complexity from O(nW) to O(n log W)',
            'To avoid computing base cases at dp[0]',
            'Because negative weights require descending indices',
          ],
          correctIndex: 0,
          hint: 'Trace what row dp[w - wt[i]] holds if w increases left-to-right versus right-to-left (check Slide 4).',
          explanation:
            'Iterating backwards guarantees dp[w - wt[i]] still reflects row (i - 1). Forward iteration reads already-updated values from row i, turning it into Unbounded Knapsack.',
          fileId,
          fileTitle,
          pageNumber: 4,
        },
        {
          id: `mcq-local-2-${Date.now()}`,
          question: 'In Matrix Chain Multiplication interval DP, in what order must subproblems dp[i][j] be evaluated?',
          options: [
            'Increasing interval length L = j - i + 1',
            'Decreasing row index i from n down to 1 with arbitrary j',
            'Alphabetical order of matrix dimensions',
            'Greedy order of smallest p[k] first',
          ],
          correctIndex: 0,
          hint: 'Look at the recurrence dp[i][k] + dp[k+1][j]: how do the sub-interval lengths compare to (j - i + 1)? See Slide 6.',
          explanation:
            'Every split into [i..k] and [k+1..j] strictly shrinks interval length, so computing in increasing order of length L guarantees dependencies are ready.',
          fileId,
          fileTitle,
          pageNumber: 6,
        },
        {
          id: `mcq-local-3-${Date.now()}`,
          question: 'What is the asymptotic time complexity of Bitmask DP for Traveling Salesperson on n cities?',
          options: ['O(n!)', 'O(n^2 * 2^n)', 'O(n^3)', 'O(2^n)'],
          correctIndex: 1,
          hint: 'Count how many (mask, last_city) states exist and how many outgoing transitions each state tests on Slide 7.',
          explanation:
            'There are n * 2^n states (mask, u), and each state tries up to n next cities v, giving O(n^2 * 2^n).',
          fileId,
          fileTitle,
          pageNumber: 7,
        },
      ],
    });
    content = hintMode
      ? `Prepared 3 practice MCQs grounded in ${fileTitle}. Hint-Only Mode is active—open each Socratic hint and verify the cited slide page before checking the answer.`
      : `Generated 3 practice MCQs grounded in ${fileTitle}. Select your answers below to check your understanding.`;
  } else if (intent === 'generate_viva') {
    const fileTitle = primaryFile?.title ?? `${classroom.course_code} Core Lecture`;
    const fileId = primaryFile?.file_id ?? null;
    cards.push({
      type: 'viva_questions',
      topic: primaryFile?.title ?? classroom.course_code,
      hintMode,
      items: [
        {
          id: `viva-local-1-${Date.now()}`,
          prompt:
            'Contrast top-down memoization with bottom-up tabulation: when does memoization outperform tabulation in practice?',
          difficulty: 'Core',
          socraticHint:
            'Think about sparse state graphs where only a small fraction of the DP table is reachable from the initial call (Slide 2).',
          rubricPoints: [
            'Memoization computes only reachable states on demand.',
            'Tabulation avoids recursion depth limits and enables rolling-row space optimization.',
          ],
          fileId,
          fileTitle,
          pageNumber: 2,
        },
        {
          id: `viva-local-2-${Date.now()}`,
          prompt:
            'Explain why an arbitrary coin-denomination set can break a greedy strategy while Dynamic Programming still finds the global minimum.',
          difficulty: 'Conceptual',
          socraticHint:
            'Try coins {1, 3, 4} for target sum 6—what choice does greedy commit to first, and why can it not backtrack?',
          rubricPoints: [
            'Greedy lacks an exchange argument for arbitrary denominations (6 -> 4+1+1 vs optimal 3+3).',
            'DP evaluates all transitions dp[x] = 1 + min(dp[x - c]) over overlapping subproblems.',
          ],
          fileId,
          fileTitle,
          pageNumber: 1,
        },
        {
          id: `viva-local-3-${Date.now()}`,
          prompt:
            'Why is Matrix Chain Multiplication O(n^3) instead of O(n^2), and what boundary term is added at split k?',
          difficulty: 'Deep Dive',
          socraticHint:
            'Count the number of pairs (i, j) and how many split points k lie between them on Slide 6.',
          rubricPoints: [
            'O(n^2) interval states x O(n) split points k = O(n^3) total transitions.',
            'Multiplying resulting (p[i-1] x p[k]) and (p[k] x p[j]) matrices costs p[i-1] * p[k] * p[j] scalar ops.',
          ],
          fileId,
          fileTitle,
          pageNumber: 6,
        },
      ],
    });
    content = `Prepared 3 oral viva defense questions for ${classroom.course_code}. Practice explaining your reasoning aloud before revealing the rubric checkpoints.`;
  } else {
    const refTitle = primaryFile?.title ?? `${classroom.course_code} Lecture Slides`;
    const refPage = contextPageNumber ?? 6;
    if (hintMode) {
      content = [
        `Teacher Hint-Only (Socratic) Mode is active for ${classroom.course_code}, so I will guide you step-by-step instead of giving away the final answer:`,
        '',
        `1. Start by writing down what a single state represents in plain English (see [${refTitle} · Page ${Math.max(1, refPage - 2)}]).`,
        `2. Ask yourself: which smaller subproblems MUST already be solved before computing your current state (check [${refTitle} · Page ${refPage}])?`,
        `3. Test your recurrence on a tiny 2-element base case—does your transition preserve the invariant? Reply with your attempt and I’ll nudge you on the next step.`,
      ].join('\n');
    } else {
      const summaryExcerpt = primaryFile?.ai_summary
        ? primaryFile.ai_summary.split('\n').slice(0, 3).join('\n')
        : `Review the official lecture decks and notices uploaded in ${classroom.course_code}.`;
      content = [
        `Grounded in ${classroom.course_code} (${refTitle} · Page ${refPage}):`,
        '',
        summaryExcerpt,
        '',
        'You can also ask me to "Bring me the slides", "Generate practice MCQs", "Give me viva questions", "Show active polls", or "Show my reminders".',
      ].join('\n');
    }
  }

  return {
    id: `msg-ai-${Date.now()}`,
    role: 'assistant',
    content,
    createdAt: new Date().toISOString(),
    hintMode,
    toolUsed: intent,
    citations: primaryFile
      ? [
          {
            chunkId: `cit-${primaryFile.file_id}-${contextPageNumber ?? 1}`,
            sourceType: 'file',
            sourceId: primaryFile.file_id,
            title: primaryFile.title,
            pageNumber: contextPageNumber ?? (intent === 'qa' ? 6 : 1),
            isOfficial: primaryFile.is_official,
            similarity: 0.91,
            excerpt: primaryFile.ai_summary?.split('\n')[0] ?? primaryFile.title,
          },
        ]
      : [],
    cards,
    fallbackNotice: params.fallbackNotice,
  };
}

// ============================================================================
// Phase 4 Preview Store Actions (Live Class, Roll-Call, Confused, Notes)
// ============================================================================

export function previewStartLiveSession(params: {
  classId: string;
  courseCode: string;
  actorMember: ClassMember;
}): LiveSession {
  if (params.actorMember.role !== 'teacher') {
    throw new Error('Only the classroom teacher can start a live session.');
  }
  const db = loadDB();
  const nowIso = new Date().toISOString();
  // End any still-active session in this class first
  db.liveSessions = db.liveSessions.map((s) =>
    s.class_id === params.classId && !s.ended_at ? { ...s, ended_at: nowIso, is_locked: true } : s,
  );

  const cleanCode = params.courseCode.replace(/[^A-Za-z0-9]/g, '');
  const session: LiveSession = {
    session_id: `sess-${Date.now()}`,
    class_id: params.classId,
    room_slug: `AcademicHub-${cleanCode}-${Math.floor(1000 + Math.random() * 9000)}`,
    confusion_count: 0,
    ai_auto_notes: null,
    notes_approved: false,
    is_locked: false,
    started_at: nowIso,
    ended_at: null,
  };
  db.liveSessions.unshift(session);
  db.attendanceLogs.push({
    session_id: session.session_id,
    member_id: params.actorMember.member_id,
    joined_at: nowIso,
    status: 'present',
  });
  saveDB(db);
  return session;
}

export function previewSetLiveSessionLock(params: {
  sessionId: string;
  actorMember: ClassMember;
  isLocked: boolean;
}): void {
  if (params.actorMember.role !== 'teacher') {
    throw new Error('Only the teacher can lock or unlock live attendance.');
  }
  const db = loadDB();
  db.liveSessions = db.liveSessions.map((s) =>
    s.session_id === params.sessionId ? { ...s, is_locked: params.isLocked } : s,
  );
  saveDB(db);
}

export function previewEndLiveSession(params: {
  sessionId: string;
  actorMember: ClassMember;
}): void {
  if (params.actorMember.role !== 'teacher') {
    throw new Error('Only the teacher can end a live session.');
  }
  const db = loadDB();
  const nowIso = new Date().toISOString();
  db.liveSessions = db.liveSessions.map((s) =>
    s.session_id === params.sessionId ? { ...s, ended_at: nowIso, is_locked: true } : s,
  );
  saveDB(db);
}

export function previewRecordAttendance(params: {
  sessionId: string;
  memberId: string;
  actorMember: ClassMember;
  status: AttendanceStatus;
}): void {
  const db = loadDB();
  const session = db.liveSessions.find((s) => s.session_id === params.sessionId);
  if (!session) throw new Error('Live session not found.');

  if (session.is_locked && params.actorMember.role !== 'teacher') {
    throw new Error('Attendance is locked for this live session.');
  }
  if (params.actorMember.role !== 'teacher' && params.memberId !== params.actorMember.member_id) {
    throw new Error('Students can only log their own attendance.');
  }

  const nowIso = new Date().toISOString();
  const existingIdx = db.attendanceLogs.findIndex(
    (l) => l.session_id === params.sessionId && l.member_id === params.memberId,
  );
  if (existingIdx >= 0) {
    db.attendanceLogs[existingIdx] = {
      ...db.attendanceLogs[existingIdx],
      status: params.status,
      joined_at: nowIso,
    };
  } else {
    db.attendanceLogs.push({
      session_id: params.sessionId,
      member_id: params.memberId,
      joined_at: nowIso,
      status: params.status,
    });
  }
  saveDB(db);
}

export function previewToggleConfused(params: {
  sessionId: string;
  memberId: string;
}): { confusionCount: number; isConfused: boolean } {
  const db = loadDB();
  const session = db.liveSessions.find((s) => s.session_id === params.sessionId);
  if (!session || session.ended_at) {
    throw new Error('This live session is no longer active.');
  }
  const idx = db.confusedSignals.findIndex(
    (c) => c.session_id === params.sessionId && c.member_id === params.memberId,
  );
  let isConfused = false;
  if (idx >= 0) {
    db.confusedSignals.splice(idx, 1);
    isConfused = false;
  } else {
    db.confusedSignals.push({
      session_id: params.sessionId,
      member_id: params.memberId,
      flagged_at: new Date().toISOString(),
    });
    isConfused = true;
  }
  const confusionCount = db.confusedSignals.filter((c) => c.session_id === params.sessionId).length;
  db.liveSessions = db.liveSessions.map((s) =>
    s.session_id === params.sessionId ? { ...s, confusion_count: confusionCount } : s,
  );
  saveDB(db);
  return { confusionCount, isConfused };
}

export function previewGeneratePostClassNotes(params: {
  classId: string;
  courseCode: string;
  sessionId: string;
  lectureHighlights?: string;
}): string {
  const db = loadDB();
  const session = db.liveSessions.find((s) => s.session_id === params.sessionId);
  const files = db.files.filter((f) => f.class_id === params.classId);
  const presentCount = db.attendanceLogs.filter(
    (l) => l.session_id === params.sessionId && l.status === 'present',
  ).length;
  const confused = session?.confusion_count ?? 0;

  const draft = [
    `${params.courseCode} Post-Class AI Study Notes (${new Date().toLocaleDateString()})`,
    '',
    'Core Lecture Takeaways:',
    params.lectureHighlights?.trim()
      ? `- ${params.lectureHighlights.trim()}`
      : `- Synthesized key proofs and transitions from "${files[0]?.title ?? 'today’s live lecture'}".`,
    `- Automated roll-call recorded ${presentCount} active participant(s).`,
    '',
    'Muddy Concepts & Confusion Checkpoints:',
    confused > 0
      ? `- ${confused} anonymous confusion signal(s) were raised during class. Re-read the worked complexity steps and boundary cases before the next quiz.`
      : '- Smooth pacing throughout class with zero unresolved confusion spikes.',
    '',
    'Recommended Next Steps:',
    '- Open the lecture PDF in the slide reader to review highlighted derivations.',
    '- Practice 3 timed MCQs or viva prompts inside the section AI Tutor.',
  ].join('\n');

  db.liveSessions = db.liveSessions.map((s) =>
    s.session_id === params.sessionId ? { ...s, ai_auto_notes: draft, notes_approved: false } : s,
  );
  saveDB(db);
  return draft;
}

export function previewApprovePostClassNotes(params: {
  classId: string;
  actorMember: ClassMember;
  sessionId: string;
  notes: string;
  publishNotice: boolean;
}): void {
  if (params.actorMember.role !== 'teacher') {
    throw new Error('Only the teacher can approve and publish post-class notes.');
  }
  const db = loadDB();
  db.liveSessions = db.liveSessions.map((s) =>
    s.session_id === params.sessionId
      ? { ...s, ai_auto_notes: params.notes.trim(), notes_approved: true }
      : s,
  );

  if (params.publishNotice) {
    const dateStr = new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    db.notices.unshift({
      notice_id: `not-${Date.now()}`,
      class_id: params.classId,
      posted_by: params.actorMember.member_id,
      author_name: params.actorMember.full_name,
      author_role: params.actorMember.role,
      title: `Approved Post-Class Notes (${dateStr})`,
      body: params.notes.trim(),
      is_urgent: false,
      created_at: new Date().toISOString(),
      read_member_ids: [params.actorMember.member_id],
    });
  }
  saveDB(db);
}

// ============================================================================
// Phase 5: Polls, Assignments & Private Gradebook, Viva Swaps, Mistake Vault,
// Project Teams, Muddiest Point Board, CR Broadcast Copilot, p_now Deadlines
// ============================================================================

export function previewCreatePoll(params: {
  classId: string;
  actorMember: ClassMember;
  question: string;
  options: string[];
  isAnonymous: boolean;
  closesAt: string;
}): void {
  if (!['teacher', 'monitor'].includes(params.actorMember.role)) {
    throw new Error('Only Teachers or Class Representatives can create classroom polls.');
  }
  const cleanOpts = params.options.map((o) => o.trim()).filter(Boolean);
  if (cleanOpts.length < 2) {
    throw new Error('A poll requires at least 2 options.');
  }
  const db = loadDB();
  db.polls.unshift({
    poll_id: `poll-${Date.now()}`,
    class_id: params.classId,
    created_by: params.actorMember.member_id,
    question: params.question.trim(),
    options: cleanOpts,
    is_anonymous: params.isAnonymous,
    closes_at: params.closesAt,
    created_at: new Date().toISOString(),
  });
  saveDB(db);
}

export function previewCreateAssignment(params: {
  classId: string;
  actorMember: ClassMember;
  title: string;
  dueAt: string;
  rubricRules: RubricCriterion[];
}): void {
  if (params.actorMember.role !== 'teacher') {
    throw new Error('Blocked by RLS: Only Teachers can create assignments.');
  }
  const db = loadDB();
  db.assignments.push({
    assign_id: `asgn-${Date.now()}`,
    class_id: params.classId,
    title: params.title.trim(),
    rubric_rules: params.rubricRules,
    due_at: params.dueAt,
    created_at: new Date().toISOString(),
  });
  saveDB(db);
}

export function previewSubmitAssignment(params: {
  assignId: string;
  actorMember: ClassMember;
  fileUrl: string;
}): void {
  const db = loadDB();
  const idx = db.submissions.findIndex(
    (s) => s.assign_id === params.assignId && s.member_id === params.actorMember.member_id,
  );
  const nowIso = new Date().toISOString();
  const simPct = Math.round((4 + Math.random() * 14) * 10) / 10;
  if (idx >= 0) {
    db.submissions[idx] = {
      ...db.submissions[idx],
      file_url: params.fileUrl.trim(),
      submitted_at: nowIso,
    };
  } else {
    db.submissions.push({
      assign_id: params.assignId,
      member_id: params.actorMember.member_id,
      file_url: params.fileUrl.trim(),
      similarity_pct: simPct,
      marks: null,
      feedback: null,
      submitted_at: nowIso,
    });
  }
  saveDB(db);
}

export function previewGradeSubmission(params: {
  assignId: string;
  studentMemberId: string;
  actorMember: ClassMember;
  marks: number;
  feedback: string;
}): void {
  if (params.actorMember.role !== 'teacher') {
    throw new Error('Blocked by RLS: Only Teachers can grade submissions.');
  }
  const db = loadDB();
  const sub = db.submissions.find(
    (s) => s.assign_id === params.assignId && s.member_id === params.studentMemberId,
  );
  if (!sub) throw new Error('Submission not found.');
  sub.marks = params.marks;
  sub.feedback = params.feedback.trim() || null;
  saveDB(db);
}

export function previewEvaluateDeadlineReminders(
  classId: string,
  pNowIso?: string,
): DeadlineReminderPreview[] {
  const db = loadDB();
  const pNowMs = pNowIso && !Number.isNaN(Date.parse(pNowIso)) ? Date.parse(pNowIso) : Date.now();
  const cls = db.classes.find((c) => c.class_id === classId);
  const learners = db.members.filter(
    (m) => m.class_id === classId && (m.role === 'student' || m.role === 'monitor'),
  );
  const assignments = db.assignments.filter((a) => a.class_id === classId);
  const out: DeadlineReminderPreview[] = [];

  for (const a of assignments) {
    const diffHours = (Date.parse(a.due_at) - pNowMs) / 3600000;
    let windowLabel: '48h' | '24h' | '2h' | null = null;
    if (diffHours >= 1 && diffHours <= 2) windowLabel = '2h';
    else if (diffHours >= 23 && diffHours <= 24) windowLabel = '24h';
    else if (diffHours >= 47 && diffHours <= 48) windowLabel = '48h';
    if (!windowLabel) continue;

    for (const learner of learners) {
      const hasSubmitted = db.submissions.some(
        (s) => s.assign_id === a.assign_id && s.member_id === learner.member_id,
      );
      if (!hasSubmitted) {
        out.push({
          assign_id: a.assign_id,
          class_id: classId,
          assign_title: a.title,
          due_at: a.due_at,
          window_label: windowLabel,
          member_id: learner.member_id,
          email: learner.email,
          full_name: learner.full_name,
          is_simulated: Boolean(cls?.is_simulated || learner.is_simulated),
        });
      }
    }
  }
  return out;
}

export function previewInitializeVivaQueue(classId: string, actorMember: ClassMember): number {
  if (!['teacher', 'monitor'].includes(actorMember.role)) {
    throw new Error('Only Teachers or CR can initialize the viva queue.');
  }
  const db = loadDB();
  const existing = db.vivaQueue.filter((v) => v.class_id === classId);
  let maxSerial = existing.reduce((max, v) => Math.max(max, v.serial_no), 0);
  const existingIds = new Set(existing.map((v) => v.member_id));

  const learners = db.members
    .filter((m) => m.class_id === classId && m.role !== 'teacher' && !existingIds.has(m.member_id))
    .sort((a, b) => (a.student_roll ?? 'ZZZ').localeCompare(b.student_roll ?? 'ZZZ'));

  let added = 0;
  for (const m of learners) {
    maxSerial += 1;
    db.vivaQueue.push({
      queue_id: `vq-${Date.now()}-${added}`,
      class_id: classId,
      member_id: m.member_id,
      serial_no: maxSerial,
      swap_target_id: null,
      created_at: new Date().toISOString(),
    });
    added += 1;
  }
  saveDB(db);
  return added;
}

export function previewRequestVivaSwap(params: {
  classId: string;
  actorMember: ClassMember;
  targetMemberId: string | null;
}): void {
  const db = loadDB();
  const entry = db.vivaQueue.find(
    (v) => v.class_id === params.classId && v.member_id === params.actorMember.member_id,
  );
  if (!entry) throw new Error('You are not yet assigned a serial in the viva queue.');
  if (params.targetMemberId === params.actorMember.member_id) {
    throw new Error('Select a classmate to request a viva slot swap.');
  }
  entry.swap_target_id = params.targetMemberId;
  saveDB(db);
}

export function previewRespondVivaSwap(params: {
  classId: string;
  actorMember: ClassMember;
  requesterMemberId: string;
  accept: boolean;
}): void {
  const db = loadDB();
  const req = db.vivaQueue.find(
    (v) => v.class_id === params.classId && v.member_id === params.requesterMemberId,
  );
  if (!req || !req.swap_target_id) {
    throw new Error('No pending swap request found.');
  }
  const isStaff = params.actorMember.role === 'teacher' || params.actorMember.role === 'monitor';
  if (!isStaff && params.actorMember.member_id !== req.swap_target_id) {
    if (!params.accept && params.actorMember.member_id === req.member_id) {
      req.swap_target_id = null;
      saveDB(db);
      return;
    }
    throw new Error('Only the target classmate or staff can accept this swap.');
  }
  const tgt = db.vivaQueue.find(
    (v) => v.class_id === params.classId && v.member_id === req.swap_target_id,
  );
  if (!tgt) {
    req.swap_target_id = null;
    saveDB(db);
    return;
  }
  if (params.accept) {
    const tmp = req.serial_no;
    req.serial_no = tgt.serial_no;
    tgt.serial_no = tmp;
    if (tgt.swap_target_id === req.member_id) tgt.swap_target_id = null;
  }
  req.swap_target_id = null;
  saveDB(db);
}

export function previewAddMistakeEntry(params: {
  memberId: string;
  fileId: string | null;
  conceptTag: string;
}): MistakeVaultEntry {
  const db = loadDB();
  const entry: MistakeVaultEntry = {
    mistake_id: `mv-${Date.now()}`,
    member_id: params.memberId,
    file_id: params.fileId,
    concept_tag: params.conceptTag.trim(),
    created_at: new Date().toISOString(),
  };
  db.mistakeVault.unshift(entry);
  saveDB(db);
  return entry;
}

export function previewDeleteMistakeEntry(memberId: string, mistakeId: string): void {
  const db = loadDB();
  db.mistakeVault = db.mistakeVault.filter(
    (m) => !(m.mistake_id === mistakeId && m.member_id === memberId),
  );
  saveDB(db);
}

export function previewCreateProjectTeam(params: {
  assignId: string;
  teamName: string;
  creatorMemberId: string;
  includeCreator: boolean;
}): ProjectTeam {
  const db = loadDB();
  const existingForAssign = db.projectTeams.filter((t) => t.assign_id === params.assignId);
  if (
    params.includeCreator &&
    existingForAssign.some((t) => t.member_ids.includes(params.creatorMemberId))
  ) {
    throw new Error('Leave your current team for this assignment before creating a new one.');
  }
  const team: ProjectTeam = {
    team_id: `team-${Date.now()}`,
    assign_id: params.assignId,
    team_name: params.teamName.trim(),
    member_ids: params.includeCreator ? [params.creatorMemberId] : [],
    task_checklist: [
      { id: `task-${Date.now()}`, title: 'Divide milestones and confirm deliverable scope', done: false, assigneeMemberId: null },
    ],
    is_locked: false,
    created_at: new Date().toISOString(),
  };
  db.projectTeams.push(team);
  saveDB(db);
  return team;
}

export function previewToggleProjectTeamMembership(params: {
  teamId: string;
  actorMember: ClassMember;
  join: boolean;
}): void {
  const db = loadDB();
  const team = db.projectTeams.find((t) => t.team_id === params.teamId);
  if (!team) throw new Error('Project team not found.');
  if (team.is_locked && params.actorMember.role !== 'teacher') {
    throw new Error('Teams are locked by the teacher.');
  }
  if (params.join) {
    const inOther = db.projectTeams.some(
      (t) =>
        t.assign_id === team.assign_id &&
        t.team_id !== team.team_id &&
        t.member_ids.includes(params.actorMember.member_id),
    );
    if (inOther) {
      throw new Error('Leave your current team for this assignment first.');
    }
    if (!team.member_ids.includes(params.actorMember.member_id)) {
      if (team.member_ids.length >= 4) {
        throw new Error('Team is full (maximum 4 members).');
      }
      team.member_ids.push(params.actorMember.member_id);
    }
  } else {
    team.member_ids = team.member_ids.filter((id) => id !== params.actorMember.member_id);
  }
  saveDB(db);
}

export function previewUpdateProjectTeamChecklist(params: {
  teamId: string;
  actorMember: ClassMember;
  checklist: ProjectTeamTask[];
}): void {
  const db = loadDB();
  const team = db.projectTeams.find((t) => t.team_id === params.teamId);
  if (!team) throw new Error('Project team not found.');
  if (team.is_locked && params.actorMember.role !== 'teacher') {
    throw new Error('Teams are locked by the teacher.');
  }
  team.task_checklist = params.checklist;
  saveDB(db);
}

export function previewSetProjectTeamLocked(params: {
  teamId: string;
  actorMember: ClassMember;
  isLocked: boolean;
}): void {
  if (params.actorMember.role !== 'teacher') {
    throw new Error('Only Teachers can lock or unlock project teams.');
  }
  const db = loadDB();
  const team = db.projectTeams.find((t) => t.team_id === params.teamId);
  if (team) {
    team.is_locked = params.isLocked;
    saveDB(db);
  }
}

export function previewAddMuddiestPoint(params: {
  classId: string;
  fileId: string | null;
  topicNote: string;
  memberId: string;
}): void {
  const db = loadDB();
  const doubtId = `mp-${Date.now()}`;
  db.muddiestPoints.unshift({
    doubt_id: doubtId,
    file_id: params.fileId,
    class_id: params.classId,
    topic_note: params.topicNote.trim(),
    created_at: new Date().toISOString(),
  });
  db.muddiestVotes.push({ doubt_id: doubtId, member_id: params.memberId });
  saveDB(db);
}

export function previewToggleMuddiestVote(doubtId: string, memberId: string): void {
  const db = loadDB();
  const idx = db.muddiestVotes.findIndex((v) => v.doubt_id === doubtId && v.member_id === memberId);
  if (idx >= 0) {
    db.muddiestVotes.splice(idx, 1);
  } else {
    db.muddiestVotes.push({ doubt_id: doubtId, member_id: memberId });
  }
  saveDB(db);
}

export function previewDeleteMuddiestPoint(actorMember: ClassMember, doubtId: string): void {
  if (actorMember.role !== 'teacher') {
    throw new Error('Only Teachers can resolve/remove muddiest points.');
  }
  const db = loadDB();
  db.muddiestPoints = db.muddiestPoints.filter((m) => m.doubt_id !== doubtId);
  db.muddiestVotes = db.muddiestVotes.filter((v) => v.doubt_id !== doubtId);
  saveDB(db);
}

export function previewDraftCrBroadcast(params: {
  courseCode: string;
  sectionName: string;
  roughNotes: string;
  tone: 'formal' | 'urgent' | 'friendly';
}): BroadcastDraft {
  const cleaned = params.roughNotes.trim().replace(/\s+/g, ' ');
  const isUrgent =
    params.tone === 'urgent' ||
    /\b(urgent|cancelled|shifted|moved|room|tomorrow|asap|exam|deadline|quiz)\b/i.test(cleaned);
  const shortTopic = cleaned.length > 68 ? `${cleaned.slice(0, 65).trim()}...` : cleaned;
  const capitalized = shortTopic.charAt(0).toUpperCase() + shortTopic.slice(1);
  const greeting =
    params.tone === 'formal'
      ? `Dear ${params.courseCode} (${params.sectionName}) students,`
      : params.tone === 'urgent'
        ? `Immediate update for ${params.courseCode} (${params.sectionName}):`
        : `Hi everyone in ${params.courseCode} (${params.sectionName}),`;

  return {
    title: `${isUrgent ? '[Urgent] ' : ''}${params.courseCode}: ${capitalized}`,
    body: `${greeting}\n\n${cleaned.charAt(0).toUpperCase() + cleaned.slice(1)}.\n\nPlease mark this notice as read in Academic Hub once reviewed so we can verify section coverage.`,
    isUrgent,
    actionItems: [
      'Confirm the updated timing, room, or deliverable requirement.',
      'Acknowledge this announcement with Mark Read.',
      'Post any follow-up confusion on the Muddiest Point board.',
    ],
    fallback: true,
  };
}


