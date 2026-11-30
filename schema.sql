-- ============================================================================
-- Multi-Classroom Academic Hub — Complete PostgreSQL / Supabase Schema (Phase 1)
-- ============================================================================
-- Run this entire file in the Supabase SQL Editor.
-- Architecture rule: The database enforces isolation, roles, and invariants
-- through Row-Level Security (RLS), composite PKs, CHECK constraints, and
-- triggers. Never rely on frontend checks alone.
-- ============================================================================

-- 1. Extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- ============================================================================
-- 2. Core Tables (1 - 18)
-- ============================================================================

-- 1. classes
CREATE TABLE IF NOT EXISTS public.classes (
  class_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_code TEXT NOT NULL CHECK (char_length(trim(course_code)) BETWEEN 2 AND 32),
  section_name TEXT NOT NULL CHECK (char_length(trim(section_name)) BETWEEN 1 AND 80),
  join_code TEXT NOT NULL UNIQUE CHECK (char_length(trim(join_code)) BETWEEN 4 AND 16),
  ai_hint_mode BOOLEAN NOT NULL DEFAULT FALSE,
  cr_needs_approval BOOLEAN NOT NULL DEFAULT FALSE,
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_classes_join_code ON public.classes (join_code);
CREATE INDEX IF NOT EXISTS idx_classes_owner ON public.classes (owner_user_id);

-- 2. class_members
CREATE TABLE IF NOT EXISTS public.class_members (
  member_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES public.classes(class_id) ON DELETE CASCADE,
  auth_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  student_roll TEXT,
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 1),
  email TEXT NOT NULL CHECK (position('@' in email) > 1),
  role TEXT NOT NULL CHECK (role IN ('teacher', 'monitor', 'student')),
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_class_members_class_user UNIQUE (class_id, auth_user_id),
  CONSTRAINT chk_teacher_null_roll CHECK (role <> 'teacher' OR student_roll IS NULL)
);

CREATE INDEX IF NOT EXISTS idx_class_members_class ON public.class_members (class_id);
CREATE INDEX IF NOT EXISTS idx_class_members_user ON public.class_members (auth_user_id);

-- 3. routines
CREATE TABLE IF NOT EXISTS public.routines (
  routine_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES public.classes(class_id) ON DELETE CASCADE,
  day_of_week TEXT NOT NULL CHECK (
    day_of_week IN ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday')
  ),
  start_time TIME NOT NULL,
  end_time TIME,
  room_no TEXT NOT NULL CHECK (char_length(trim(room_no)) >= 1),
  topic_label TEXT NOT NULL DEFAULT 'Lecture',
  updated_by UUID NOT NULL REFERENCES public.class_members(member_id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'pending_approval')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_routine_time_order CHECK (end_time IS NULL OR end_time > start_time)
);

CREATE INDEX IF NOT EXISTS idx_routines_class_day ON public.routines (class_id, day_of_week, start_time);

-- 4. notices
CREATE TABLE IF NOT EXISTS public.notices (
  notice_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES public.classes(class_id) ON DELETE CASCADE,
  posted_by UUID NOT NULL REFERENCES public.class_members(member_id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 180),
  body TEXT NOT NULL CHECK (char_length(trim(body)) >= 1),
  is_urgent BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notices_class_created ON public.notices (class_id, created_at DESC);

-- 5. notice_reads
CREATE TABLE IF NOT EXISTS public.notice_reads (
  notice_id UUID NOT NULL REFERENCES public.notices(notice_id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.class_members(member_id) ON DELETE CASCADE,
  read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (notice_id, member_id)
);

CREATE INDEX IF NOT EXISTS idx_notice_reads_member ON public.notice_reads (member_id);

-- 6. files
CREATE TABLE IF NOT EXISTS public.files (
  file_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES public.classes(class_id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 1),
  file_url TEXT NOT NULL,
  is_official BOOLEAN NOT NULL DEFAULT FALSE,
  ai_summary TEXT,
  uploaded_by UUID NOT NULL REFERENCES public.class_members(member_id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_files_class_created ON public.files (class_id, created_at DESC);

-- 7. file_page_analytics
CREATE TABLE IF NOT EXISTS public.file_page_analytics (
  file_id UUID NOT NULL REFERENCES public.files(file_id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.class_members(member_id) ON DELETE CASCADE,
  page_number INT NOT NULL CHECK (page_number >= 1),
  open_count INT NOT NULL DEFAULT 1 CHECK (open_count >= 0),
  seconds_spent INT NOT NULL DEFAULT 0 CHECK (seconds_spent >= 0),
  revisit_count INT NOT NULL DEFAULT 0 CHECK (revisit_count >= 0),
  ai_queries_on_page INT NOT NULL DEFAULT 0 CHECK (ai_queries_on_page >= 0),
  flagged_confused BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (file_id, member_id, page_number)
);

-- 8. muddiest_points + muddiest_votes
CREATE TABLE IF NOT EXISTS public.muddiest_points (
  doubt_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  file_id UUID REFERENCES public.files(file_id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES public.classes(class_id) ON DELETE CASCADE,
  topic_note TEXT NOT NULL CHECK (char_length(trim(topic_note)) >= 2),
  upvote_count INT NOT NULL DEFAULT 0 CHECK (upvote_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_muddiest_points_class ON public.muddiest_points (class_id, upvote_count DESC);

CREATE TABLE IF NOT EXISTS public.muddiest_votes (
  doubt_id UUID NOT NULL REFERENCES public.muddiest_points(doubt_id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.class_members(member_id) ON DELETE CASCADE,
  voted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (doubt_id, member_id)
);

-- 9. knowledge_chunks (pgvector 768-dim)
CREATE TABLE IF NOT EXISTS public.knowledge_chunks (
  chunk_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES public.classes(class_id) ON DELETE CASCADE,
  source_type TEXT NOT NULL CHECK (source_type IN ('file', 'notice', 'routine', 'live_note')),
  source_id UUID NOT NULL,
  content_text TEXT NOT NULL,
  embedding VECTOR(768),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_class ON public.knowledge_chunks (class_id);
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_embedding_hnsw
  ON public.knowledge_chunks
  USING hnsw (embedding vector_cosine_ops);

-- 10. polls
CREATE TABLE IF NOT EXISTS public.polls (
  poll_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES public.classes(class_id) ON DELETE CASCADE,
  created_by UUID NOT NULL REFERENCES public.class_members(member_id) ON DELETE CASCADE,
  question TEXT NOT NULL CHECK (char_length(trim(question)) >= 3),
  options JSONB NOT NULL CHECK (jsonb_typeof(options) = 'array' AND jsonb_array_length(options) >= 2),
  is_anonymous BOOLEAN NOT NULL DEFAULT FALSE,
  closes_at TIMESTAMPTZ NOT NULL,
  auto_execute JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_polls_class_closes ON public.polls (class_id, closes_at DESC);

-- 11. poll_votes
CREATE TABLE IF NOT EXISTS public.poll_votes (
  poll_id UUID NOT NULL REFERENCES public.polls(poll_id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.class_members(member_id) ON DELETE CASCADE,
  selected_option INT NOT NULL CHECK (selected_option >= 0),
  voted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (poll_id, member_id)
);

-- 12. live_sessions
CREATE TABLE IF NOT EXISTS public.live_sessions (
  session_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES public.classes(class_id) ON DELETE CASCADE,
  room_slug TEXT NOT NULL UNIQUE,
  confusion_count INT NOT NULL DEFAULT 0 CHECK (confusion_count >= 0),
  ai_auto_notes TEXT,
  notes_approved BOOLEAN NOT NULL DEFAULT FALSE,
  is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_live_sessions_class ON public.live_sessions (class_id, started_at DESC);

-- 13. attendance_logs
CREATE TABLE IF NOT EXISTS public.attendance_logs (
  session_id UUID NOT NULL REFERENCES public.live_sessions(session_id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.class_members(member_id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status TEXT NOT NULL DEFAULT 'present' CHECK (status IN ('present', 'absent', 'excused')),
  PRIMARY KEY (session_id, member_id)
);

CREATE INDEX IF NOT EXISTS idx_attendance_logs_member ON public.attendance_logs (member_id);

-- 14. assignments
CREATE TABLE IF NOT EXISTS public.assignments (
  assign_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES public.classes(class_id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 2),
  rubric_rules JSONB NOT NULL DEFAULT '[]'::jsonb,
  due_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_assignments_class_due ON public.assignments (class_id, due_at ASC);

-- 15. submissions
CREATE TABLE IF NOT EXISTS public.submissions (
  assign_id UUID NOT NULL REFERENCES public.assignments(assign_id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.class_members(member_id) ON DELETE CASCADE,
  file_url TEXT NOT NULL,
  similarity_pct NUMERIC(5,2) CHECK (similarity_pct IS NULL OR (similarity_pct >= 0 AND similarity_pct <= 100)),
  marks NUMERIC(6,2) CHECK (marks IS NULL OR marks >= 0),
  feedback TEXT,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (assign_id, member_id)
);

-- 16. viva_queue
CREATE TABLE IF NOT EXISTS public.viva_queue (
  queue_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES public.classes(class_id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.class_members(member_id) ON DELETE CASCADE,
  serial_no INT NOT NULL CHECK (serial_no >= 1),
  swap_target_id UUID REFERENCES public.class_members(member_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_viva_queue_serial UNIQUE (class_id, serial_no),
  CONSTRAINT uq_viva_queue_member UNIQUE (class_id, member_id)
);

-- 17. student_mistake_vault
CREATE TABLE IF NOT EXISTS public.student_mistake_vault (
  mistake_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id UUID NOT NULL REFERENCES public.class_members(member_id) ON DELETE CASCADE,
  file_id UUID REFERENCES public.files(file_id) ON DELETE CASCADE,
  concept_tag TEXT NOT NULL CHECK (char_length(trim(concept_tag)) >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mistake_vault_member ON public.student_mistake_vault (member_id, created_at DESC);

-- 18. project_teams
CREATE TABLE IF NOT EXISTS public.project_teams (
  team_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assign_id UUID NOT NULL REFERENCES public.assignments(assign_id) ON DELETE CASCADE,
  team_name TEXT NOT NULL CHECK (char_length(trim(team_name)) >= 2),
  member_ids UUID[] NOT NULL DEFAULT '{}',
  task_checklist JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_project_teams_assign ON public.project_teams (assign_id);

-- ============================================================================
-- 3. Simulation Tables (19 - 23) — Provisioned in Phase 1
-- ============================================================================

-- 19. email_outbox
CREATE TABLE IF NOT EXISTS public.email_outbox (
  email_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES public.classes(class_id) ON DELETE CASCADE,
  to_member_id UUID REFERENCES public.class_members(member_id) ON DELETE SET NULL,
  to_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  html_body TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (
    kind IN ('file_alert', 'deadline', 'attendance_warning', 'notice', 'nudge', 'notes')
  ),
  is_simulated BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL CHECK (status IN ('sent', 'captured')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_email_outbox_class_created ON public.email_outbox (class_id, created_at DESC);

-- 20. sim_settings (Write-only encrypted API key; browser can never read it back)
CREATE TABLE IF NOT EXISTS public.sim_settings (
  owner_user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  ai_provider TEXT NOT NULL DEFAULT 'gemini' CHECK (ai_provider IN ('gemini', 'openai', 'anthropic', 'custom')),
  model_name TEXT NOT NULL DEFAULT 'gemini-4-hydrogen',
  encrypted_api_key BYTEA,
  has_api_key BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Safe view excluding encrypted_api_key for browser queries
CREATE OR REPLACE VIEW public.sim_settings_public AS
SELECT owner_user_id, ai_provider, model_name, has_api_key, updated_at
FROM public.sim_settings;

-- 21. sim_runs
CREATE TABLE IF NOT EXISTS public.sim_runs (
  run_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES public.classes(class_id) ON DELETE CASCADE,
  scenario TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'idle' CHECK (status IN ('idle', 'running', 'paused', 'finished')),
  virtual_now TIMESTAMPTZ NOT NULL DEFAULT now(),
  tick_minutes INT NOT NULL DEFAULT 15 CHECK (tick_minutes > 0),
  max_llm_calls INT NOT NULL DEFAULT 50 CHECK (max_llm_calls >= 0),
  llm_calls_used INT NOT NULL DEFAULT 0 CHECK (llm_calls_used >= 0),
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sim_runs_class ON public.sim_runs (class_id, created_at DESC);

-- 22. sim_personas
CREATE TABLE IF NOT EXISTS public.sim_personas (
  persona_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id UUID NOT NULL REFERENCES public.sim_runs(run_id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.class_members(member_id) ON DELETE CASCADE,
  persona_type TEXT NOT NULL,
  traits JSONB NOT NULL DEFAULT '{}'::jsonb,
  memory_summary TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_sim_personas_run ON public.sim_personas (run_id);

-- 23. sim_events
CREATE TABLE IF NOT EXISTS public.sim_events (
  event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id UUID NOT NULL REFERENCES public.sim_runs(run_id) ON DELETE CASCADE,
  virtual_time TIMESTAMPTZ NOT NULL,
  member_id UUID REFERENCES public.class_members(member_id) ON DELETE SET NULL,
  action_type TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  result TEXT NOT NULL CHECK (result IN ('ok', 'blocked_by_rls', 'error')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sim_events_run_time ON public.sim_events (run_id, virtual_time DESC);

-- ============================================================================
-- 4. Security & Role Helper Functions (SECURITY DEFINER, search_path locked)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_member(p_class_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.class_members cm
    WHERE cm.class_id = p_class_id
      AND cm.auth_user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_teacher(p_class_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.class_members cm
    WHERE cm.class_id = p_class_id
      AND cm.auth_user_id = auth.uid()
      AND cm.role = 'teacher'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_monitor(p_class_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.class_members cm
    WHERE cm.class_id = p_class_id
      AND cm.auth_user_id = auth.uid()
      AND cm.role = 'monitor'
  );
$$;

CREATE OR REPLACE FUNCTION public.current_member_id(p_class_id UUID)
RETURNS UUID
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT cm.member_id
  FROM public.class_members cm
  WHERE cm.class_id = p_class_id
    AND cm.auth_user_id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_sim_owner(p_class_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.classes c
    WHERE c.class_id = p_class_id
      AND c.owner_user_id = auth.uid()
  );
$$;

-- ============================================================================
-- 5. Database Triggers & Business Rule Enforcement
-- ============================================================================

-- Auto-set files.is_official based on uploader's role (only teachers create official files)
CREATE OR REPLACE FUNCTION public.enforce_file_official_flag()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
BEGIN
  SELECT role INTO v_role
  FROM public.class_members
  WHERE member_id = NEW.uploaded_by
    AND class_id = NEW.class_id;

  IF v_role IS NULL THEN
    RAISE EXCEPTION 'Uploader does not belong to this classroom';
  END IF;

  NEW.is_official := (v_role = 'teacher');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_files_enforce_official ON public.files;
CREATE TRIGGER trg_files_enforce_official
  BEFORE INSERT OR UPDATE OF uploaded_by, is_official ON public.files
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_file_official_flag();

-- Enforce CR approval workflow on routines at the DB layer
CREATE OR REPLACE FUNCTION public.enforce_routine_approval_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_needs_approval BOOLEAN;
BEGIN
  SELECT cm.role, c.cr_needs_approval
  INTO v_role, v_needs_approval
  FROM public.class_members cm
  JOIN public.classes c ON c.class_id = cm.class_id
  WHERE cm.member_id = NEW.updated_by
    AND cm.class_id = NEW.class_id;

  IF v_role IS NULL THEN
    RAISE EXCEPTION 'Routine editor must be a member of this classroom';
  END IF;

  IF v_role = 'teacher' THEN
    -- Teacher edits can publish directly
    NEW.status := COALESCE(NEW.status, 'published');
  ELSIF v_role = 'monitor' THEN
    -- CR must submit as pending_approval whenever cr_needs_approval is enabled
    IF v_needs_approval THEN
      NEW.status := 'pending_approval';
    ELSE
      NEW.status := 'published';
    END IF;
  ELSE
    RAISE EXCEPTION 'Students are not permitted to modify classroom routines';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_routines_enforce_approval ON public.routines;
CREATE TRIGGER trg_routines_enforce_approval
  BEFORE INSERT OR UPDATE ON public.routines
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_routine_approval_status();

-- Block poll votes after closes_at (respects optional app.virtual_now for simulation)
CREATE OR REPLACE FUNCTION public.enforce_poll_vote_window()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_closes_at TIMESTAMPTZ;
  v_option_count INT;
  v_now TIMESTAMPTZ;
  v_virtual TEXT;
BEGIN
  v_virtual := current_setting('app.virtual_now', TRUE);
  IF v_virtual IS NOT NULL AND v_virtual <> '' THEN
    v_now := v_virtual::TIMESTAMPTZ;
  ELSE
    v_now := now();
  END IF;

  SELECT closes_at, jsonb_array_length(options)
  INTO v_closes_at, v_option_count
  FROM public.polls
  WHERE poll_id = NEW.poll_id;

  IF v_closes_at IS NULL THEN
    RAISE EXCEPTION 'Poll not found';
  END IF;

  IF v_now > v_closes_at THEN
    RAISE EXCEPTION 'Voting is closed for this poll';
  END IF;

  IF NEW.selected_option < 0 OR NEW.selected_option >= v_option_count THEN
    RAISE EXCEPTION 'Selected option index is out of range';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_poll_votes_window ON public.poll_votes;
CREATE TRIGGER trg_poll_votes_window
  BEFORE INSERT OR UPDATE ON public.poll_votes
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_poll_vote_window();

-- Maintain muddiest_points.upvote_count automatically from muddiest_votes
CREATE OR REPLACE FUNCTION public.sync_muddiest_upvote_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.muddiest_points
    SET upvote_count = upvote_count + 1
    WHERE doubt_id = NEW.doubt_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.muddiest_points
    SET upvote_count = GREATEST(0, upvote_count - 1)
    WHERE doubt_id = OLD.doubt_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_muddiest_votes_sync ON public.muddiest_votes;
CREATE TRIGGER trg_muddiest_votes_sync
  AFTER INSERT OR DELETE ON public.muddiest_votes
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_muddiest_upvote_count();

-- Block student self-attendance inserts once a live session is locked
CREATE OR REPLACE FUNCTION public.enforce_live_session_lock()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_locked BOOLEAN;
  v_class_id UUID;
BEGIN
  SELECT is_locked, class_id INTO v_locked, v_class_id
  FROM public.live_sessions
  WHERE session_id = NEW.session_id;

  IF v_locked AND NOT public.is_teacher(v_class_id) THEN
    RAISE EXCEPTION 'Attendance is locked for this live session';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_attendance_session_lock ON public.attendance_logs;
CREATE TRIGGER trg_attendance_session_lock
  BEFORE INSERT OR UPDATE ON public.attendance_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_live_session_lock();

-- ============================================================================
-- 6. RPC Functions (Onboarding, Vector RAG, Virtual-Clock p_now Automations)
-- ============================================================================

-- Create a classroom and enroll the creator as Teacher atomically
CREATE OR REPLACE FUNCTION public.create_classroom(
  p_course_code TEXT,
  p_section_name TEXT,
  p_full_name TEXT,
  p_email TEXT,
  p_cr_needs_approval BOOLEAN DEFAULT FALSE,
  p_ai_hint_mode BOOLEAN DEFAULT FALSE
)
RETURNS public.classes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_code TEXT;
  v_class public.classes;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  -- Generate readable 6-character uppercase join code
  v_code := upper(substr(encode(gen_random_bytes(5), 'hex'), 1, 6));

  INSERT INTO public.classes (
    course_code,
    section_name,
    join_code,
    ai_hint_mode,
    cr_needs_approval,
    is_simulated,
    owner_user_id
  ) VALUES (
    trim(p_course_code),
    trim(p_section_name),
    v_code,
    COALESCE(p_ai_hint_mode, FALSE),
    COALESCE(p_cr_needs_approval, FALSE),
    FALSE,
    v_uid
  )
  RETURNING * INTO v_class;

  INSERT INTO public.class_members (
    class_id,
    auth_user_id,
    student_roll,
    full_name,
    email,
    role,
    is_simulated
  ) VALUES (
    v_class.class_id,
    v_uid,
    NULL,
    trim(p_full_name),
    lower(trim(p_email)),
    'teacher',
    FALSE
  );

  RETURN v_class;
END;
$$;

-- Join an existing non-simulated classroom using join_code
CREATE OR REPLACE FUNCTION public.join_classroom_by_code(
  p_join_code TEXT,
  p_full_name TEXT,
  p_email TEXT,
  p_student_roll TEXT DEFAULT NULL
)
RETURNS public.class_members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_class_id UUID;
  v_member public.class_members;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT class_id INTO v_class_id
  FROM public.classes
  WHERE upper(join_code) = upper(trim(p_join_code))
    AND is_simulated = FALSE;

  IF v_class_id IS NULL THEN
    RAISE EXCEPTION 'Invalid join code';
  END IF;

  INSERT INTO public.class_members (
    class_id,
    auth_user_id,
    student_roll,
    full_name,
    email,
    role,
    is_simulated
  ) VALUES (
    v_class_id,
    v_uid,
    NULLIF(trim(COALESCE(p_student_roll, '')), ''),
    trim(p_full_name),
    lower(trim(p_email)),
    'student',
    FALSE
  )
  ON CONFLICT (class_id, auth_user_id)
  DO UPDATE SET full_name = EXCLUDED.full_name
  RETURNING * INTO v_member;

  RETURN v_member;
END;
$$;

-- Vector RAG retrieval scoped strictly to p_class_id
CREATE OR REPLACE FUNCTION public.match_chunks(
  query_embedding VECTOR(768),
  p_class_id UUID,
  match_count INT DEFAULT 6
)
RETURNS TABLE (
  chunk_id UUID,
  source_type TEXT,
  source_id UUID,
  content_text TEXT,
  is_official BOOLEAN,
  similarity FLOAT
)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    kc.chunk_id,
    kc.source_type,
    kc.source_id,
    kc.content_text,
    COALESCE(f.is_official, FALSE) AS is_official,
    1 - (kc.embedding <=> query_embedding) AS similarity
  FROM public.knowledge_chunks kc
  LEFT JOIN public.files f
    ON kc.source_type = 'file' AND f.file_id = kc.source_id
  WHERE kc.class_id = p_class_id
    AND public.is_member(p_class_id)
    AND kc.embedding IS NOT NULL
  ORDER BY
    -- Prefer official files slightly on near-ties while preserving cosine relevance
    (1 - (kc.embedding <=> query_embedding)) + CASE WHEN COALESCE(f.is_official, FALSE) THEN 0.04 ELSE 0 END DESC
  LIMIT GREATEST(1, LEAST(match_count, 25));
$$;

-- Write-only encrypted API key storage for Simulation Lab (called by Edge Function)
CREATE OR REPLACE FUNCTION public.save_sim_settings_encrypted(
  p_owner_user_id UUID,
  p_ai_provider TEXT,
  p_model_name TEXT,
  p_plain_api_key TEXT,
  p_encryption_secret TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.sim_settings (
    owner_user_id,
    ai_provider,
    model_name,
    encrypted_api_key,
    has_api_key,
    updated_at
  ) VALUES (
    p_owner_user_id,
    p_ai_provider,
    p_model_name,
    CASE
      WHEN p_plain_api_key IS NOT NULL AND length(p_plain_api_key) > 0
      THEN pgp_sym_encrypt(p_plain_api_key, p_encryption_secret)
      ELSE NULL
    END,
    (p_plain_api_key IS NOT NULL AND length(p_plain_api_key) > 0),
    now()
  )
  ON CONFLICT (owner_user_id) DO UPDATE SET
    ai_provider = EXCLUDED.ai_provider,
    model_name = EXCLUDED.model_name,
    encrypted_api_key = COALESCE(EXCLUDED.encrypted_api_key, public.sim_settings.encrypted_api_key),
    has_api_key = (COALESCE(EXCLUDED.encrypted_api_key, public.sim_settings.encrypted_api_key) IS NOT NULL),
    updated_at = now();
END;
$$;

-- Decrypt simulation key (service-role Edge Functions only; revoked from anon/authenticated)
CREATE OR REPLACE FUNCTION public.decrypt_sim_api_key(
  p_owner_user_id UUID,
  p_encryption_secret TEXT
)
RETURNS TEXT
LANGUAGE SQL
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT pgp_sym_decrypt(encrypted_api_key, p_encryption_secret)
  FROM public.sim_settings
  WHERE owner_user_id = p_owner_user_id
    AND encrypted_api_key IS NOT NULL;
$$;

REVOKE ALL ON FUNCTION public.save_sim_settings_encrypted(UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.decrypt_sim_api_key(UUID, TEXT) FROM PUBLIC, anon, authenticated;

-- p_now-ready automation function: pending deadline reminders (48h / 24h / 2h)
CREATE OR REPLACE FUNCTION public.get_pending_deadline_reminders(
  p_now TIMESTAMPTZ DEFAULT now()
)
RETURNS TABLE (
  assign_id UUID,
  class_id UUID,
  assign_title TEXT,
  due_at TIMESTAMPTZ,
  window_label TEXT,
  member_id UUID,
  email TEXT,
  full_name TEXT,
  is_simulated BOOLEAN
)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    a.assign_id,
    a.class_id,
    a.title AS assign_title,
    a.due_at,
    CASE
      WHEN a.due_at BETWEEN p_now + INTERVAL '1 hour' AND p_now + INTERVAL '2 hours' THEN '2h'
      WHEN a.due_at BETWEEN p_now + INTERVAL '23 hours' AND p_now + INTERVAL '24 hours' THEN '24h'
      ELSE '48h'
    END AS window_label,
    cm.member_id,
    cm.email,
    cm.full_name,
    (c.is_simulated OR cm.is_simulated) AS is_simulated
  FROM public.assignments a
  JOIN public.classes c ON c.class_id = a.class_id
  JOIN public.class_members cm ON cm.class_id = a.class_id AND cm.role IN ('student', 'monitor')
  LEFT JOIN public.submissions s ON s.assign_id = a.assign_id AND s.member_id = cm.member_id
  WHERE s.member_id IS NULL
    AND (
      (a.due_at BETWEEN p_now + INTERVAL '1 hour' AND p_now + INTERVAL '2 hours')
      OR (a.due_at BETWEEN p_now + INTERVAL '23 hours' AND p_now + INTERVAL '24 hours')
      OR (a.due_at BETWEEN p_now + INTERVAL '47 hours' AND p_now + INTERVAL '48 hours')
    );
$$;

-- p_now-ready automation function: urgent notices under 60% read after 12h
CREATE OR REPLACE FUNCTION public.get_low_read_urgent_notices(
  p_now TIMESTAMPTZ DEFAULT now()
)
RETURNS TABLE (
  notice_id UUID,
  class_id UUID,
  title TEXT,
  total_students BIGINT,
  read_count BIGINT,
  read_pct NUMERIC
)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH counts AS (
    SELECT
      n.notice_id,
      n.class_id,
      n.title,
      COUNT(DISTINCT cm.member_id) FILTER (WHERE cm.role IN ('student', 'monitor')) AS total_students,
      COUNT(DISTINCT nr.member_id) AS read_count
    FROM public.notices n
    JOIN public.class_members cm ON cm.class_id = n.class_id
    LEFT JOIN public.notice_reads nr ON nr.notice_id = n.notice_id AND nr.member_id = cm.member_id
    WHERE n.is_urgent = TRUE
      AND n.created_at <= p_now - INTERVAL '12 hours'
      AND n.created_at >= p_now - INTERVAL '7 days'
    GROUP BY n.notice_id, n.class_id, n.title
  )
  SELECT
    notice_id,
    class_id,
    title,
    total_students,
    read_count,
    CASE WHEN total_students > 0 THEN ROUND((read_count::NUMERIC / total_students) * 100, 1) ELSE 100 END AS read_pct
  FROM counts
  WHERE total_students > 0
    AND (read_count::NUMERIC / total_students) < 0.60;
$$;

-- p_now-ready attendance summary calculator
CREATE OR REPLACE FUNCTION public.calculate_member_attendance(
  p_class_id UUID,
  p_member_id UUID,
  p_now TIMESTAMPTZ DEFAULT now()
)
RETURNS TABLE (
  total_sessions BIGINT,
  attended_sessions BIGINT,
  excused_sessions BIGINT,
  attendance_pct NUMERIC
)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    COUNT(ls.session_id) AS total_sessions,
    COUNT(al.session_id) FILTER (WHERE al.status = 'present') AS attended_sessions,
    COUNT(al.session_id) FILTER (WHERE al.status = 'excused') AS excused_sessions,
    CASE
      WHEN COUNT(ls.session_id) = 0 THEN 100.0
      ELSE ROUND(
        (COUNT(al.session_id) FILTER (WHERE al.status IN ('present', 'excused'))::NUMERIC / COUNT(ls.session_id)) * 100,
        1
      )
    END AS attendance_pct
  FROM public.live_sessions ls
  LEFT JOIN public.attendance_logs al
    ON al.session_id = ls.session_id AND al.member_id = p_member_id
  WHERE ls.class_id = p_class_id
    AND ls.started_at <= p_now;
$$;

-- ============================================================================
-- 7. Row-Level Security (RLS) Enablement & Policies for ALL 23 Tables
-- ============================================================================

ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.routines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notice_reads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.file_page_analytics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.muddiest_points ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.muddiest_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poll_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.viva_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_mistake_vault ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sim_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sim_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sim_personas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sim_events ENABLE ROW LEVEL SECURITY;

-- 1. classes
CREATE POLICY "classes_select_member_or_sim_owner" ON public.classes
  FOR SELECT USING (
    (is_simulated = FALSE AND public.is_member(class_id))
    OR (is_simulated = TRUE AND owner_user_id = auth.uid())
  );

CREATE POLICY "classes_insert_authenticated" ON public.classes
  FOR INSERT WITH CHECK (owner_user_id = auth.uid());

CREATE POLICY "classes_update_teacher" ON public.classes
  FOR UPDATE USING (public.is_teacher(class_id))
  WITH CHECK (public.is_teacher(class_id));

CREATE POLICY "classes_delete_owner" ON public.classes
  FOR DELETE USING (owner_user_id = auth.uid());

-- 2. class_members
CREATE POLICY "class_members_select_same_class" ON public.class_members
  FOR SELECT USING (public.is_member(class_id) OR public.is_sim_owner(class_id));

CREATE POLICY "class_members_update_teacher_appoint_cr" ON public.class_members
  FOR UPDATE USING (public.is_teacher(class_id))
  WITH CHECK (public.is_teacher(class_id));

CREATE POLICY "class_members_delete_teacher" ON public.class_members
  FOR DELETE USING (public.is_teacher(class_id));

-- 3. routines
CREATE POLICY "routines_select_member" ON public.routines
  FOR SELECT USING (public.is_member(class_id));

CREATE POLICY "routines_insert_teacher_or_monitor" ON public.routines
  FOR INSERT WITH CHECK (
    (public.is_teacher(class_id) OR public.is_monitor(class_id))
    AND updated_by = public.current_member_id(class_id)
  );

CREATE POLICY "routines_update_teacher_or_monitor" ON public.routines
  FOR UPDATE USING (public.is_teacher(class_id) OR public.is_monitor(class_id))
  WITH CHECK (
    public.is_teacher(class_id)
    OR (public.is_monitor(class_id) AND updated_by = public.current_member_id(class_id))
  );

CREATE POLICY "routines_delete_teacher" ON public.routines
  FOR DELETE USING (public.is_teacher(class_id));

-- 4. notices
CREATE POLICY "notices_select_member" ON public.notices
  FOR SELECT USING (public.is_member(class_id));

CREATE POLICY "notices_insert_teacher_or_monitor" ON public.notices
  FOR INSERT WITH CHECK (
    (public.is_teacher(class_id) OR public.is_monitor(class_id))
    AND posted_by = public.current_member_id(class_id)
  );

CREATE POLICY "notices_update_teacher_or_author" ON public.notices
  FOR UPDATE USING (
    public.is_teacher(class_id)
    OR (public.is_monitor(class_id) AND posted_by = public.current_member_id(class_id))
  );

CREATE POLICY "notices_delete_teacher" ON public.notices
  FOR DELETE USING (public.is_teacher(class_id));

-- 5. notice_reads
CREATE POLICY "notice_reads_select_self_or_staff" ON public.notice_reads
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.notices n
      WHERE n.notice_id = notice_reads.notice_id
        AND (
          member_id = public.current_member_id(n.class_id)
          OR public.is_teacher(n.class_id)
          OR public.is_monitor(n.class_id)
        )
    )
  );

CREATE POLICY "notice_reads_insert_self" ON public.notice_reads
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.notices n
      WHERE n.notice_id = notice_reads.notice_id
        AND public.is_member(n.class_id)
        AND member_id = public.current_member_id(n.class_id)
    )
  );

-- 6. files
CREATE POLICY "files_select_member" ON public.files
  FOR SELECT USING (public.is_member(class_id));

CREATE POLICY "files_insert_member" ON public.files
  FOR INSERT WITH CHECK (
    public.is_member(class_id)
    AND uploaded_by = public.current_member_id(class_id)
    AND (is_official = FALSE OR public.is_teacher(class_id))
  );

CREATE POLICY "files_update_teacher" ON public.files
  FOR UPDATE USING (public.is_teacher(class_id));

CREATE POLICY "files_delete_teacher_or_uploader" ON public.files
  FOR DELETE USING (
    public.is_teacher(class_id)
    OR uploaded_by = public.current_member_id(class_id)
  );

-- 7. file_page_analytics
CREATE POLICY "file_page_analytics_select_self_or_teacher" ON public.file_page_analytics
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.files f
      WHERE f.file_id = file_page_analytics.file_id
        AND (
          public.is_teacher(f.class_id)
          OR member_id = public.current_member_id(f.class_id)
        )
    )
  );

CREATE POLICY "file_page_analytics_upsert_self" ON public.file_page_analytics
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.files f
      WHERE f.file_id = file_page_analytics.file_id
        AND public.is_member(f.class_id)
        AND member_id = public.current_member_id(f.class_id)
    )
  );

CREATE POLICY "file_page_analytics_update_self" ON public.file_page_analytics
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM public.files f
      WHERE f.file_id = file_page_analytics.file_id
        AND member_id = public.current_member_id(f.class_id)
    )
  );

-- 8. muddiest_points & muddiest_votes (voters stay anonymous to other students)
CREATE POLICY "muddiest_points_select_member" ON public.muddiest_points
  FOR SELECT USING (public.is_member(class_id));

CREATE POLICY "muddiest_points_insert_member" ON public.muddiest_points
  FOR INSERT WITH CHECK (public.is_member(class_id));

CREATE POLICY "muddiest_points_delete_teacher" ON public.muddiest_points
  FOR DELETE USING (public.is_teacher(class_id));

CREATE POLICY "muddiest_votes_select_self_only" ON public.muddiest_votes
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.muddiest_points mp
      WHERE mp.doubt_id = muddiest_votes.doubt_id
        AND member_id = public.current_member_id(mp.class_id)
    )
  );

CREATE POLICY "muddiest_votes_insert_self" ON public.muddiest_votes
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.muddiest_points mp
      WHERE mp.doubt_id = muddiest_votes.doubt_id
        AND public.is_member(mp.class_id)
        AND member_id = public.current_member_id(mp.class_id)
    )
  );

CREATE POLICY "muddiest_votes_delete_self" ON public.muddiest_votes
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM public.muddiest_points mp
      WHERE mp.doubt_id = muddiest_votes.doubt_id
        AND member_id = public.current_member_id(mp.class_id)
    )
  );

-- 9. knowledge_chunks
CREATE POLICY "knowledge_chunks_select_member" ON public.knowledge_chunks
  FOR SELECT USING (public.is_member(class_id));

CREATE POLICY "knowledge_chunks_manage_teacher" ON public.knowledge_chunks
  FOR ALL USING (public.is_teacher(class_id))
  WITH CHECK (public.is_teacher(class_id));

-- 10. polls
CREATE POLICY "polls_select_member" ON public.polls
  FOR SELECT USING (public.is_member(class_id));

CREATE POLICY "polls_insert_teacher_or_monitor" ON public.polls
  FOR INSERT WITH CHECK (
    (public.is_teacher(class_id) OR public.is_monitor(class_id))
    AND created_by = public.current_member_id(class_id)
  );

CREATE POLICY "polls_manage_teacher" ON public.polls
  FOR UPDATE USING (public.is_teacher(class_id));

CREATE POLICY "polls_delete_teacher" ON public.polls
  FOR DELETE USING (public.is_teacher(class_id));

-- 11. poll_votes
CREATE POLICY "poll_votes_select_member_respect_anon" ON public.poll_votes
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.polls p
      WHERE p.poll_id = poll_votes.poll_id
        AND public.is_member(p.class_id)
        AND (
          p.is_anonymous = FALSE
          OR public.is_teacher(p.class_id)
          OR member_id = public.current_member_id(p.class_id)
        )
    )
  );

CREATE POLICY "poll_votes_insert_self" ON public.poll_votes
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.polls p
      WHERE p.poll_id = poll_votes.poll_id
        AND public.is_member(p.class_id)
        AND member_id = public.current_member_id(p.class_id)
    )
  );

-- 12. live_sessions
CREATE POLICY "live_sessions_select_member" ON public.live_sessions
  FOR SELECT USING (public.is_member(class_id));

CREATE POLICY "live_sessions_manage_teacher" ON public.live_sessions
  FOR ALL USING (public.is_teacher(class_id))
  WITH CHECK (public.is_teacher(class_id));

-- 13. attendance_logs
CREATE POLICY "attendance_logs_select_self_or_teacher" ON public.attendance_logs
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.live_sessions ls
      WHERE ls.session_id = attendance_logs.session_id
        AND (
          public.is_teacher(ls.class_id)
          OR member_id = public.current_member_id(ls.class_id)
        )
    )
  );

CREATE POLICY "attendance_logs_insert_self_or_teacher" ON public.attendance_logs
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.live_sessions ls
      WHERE ls.session_id = attendance_logs.session_id
        AND (
          public.is_teacher(ls.class_id)
          OR (
            public.is_member(ls.class_id)
            AND member_id = public.current_member_id(ls.class_id)
            AND status = 'present'
          )
        )
    )
  );

CREATE POLICY "attendance_logs_update_teacher" ON public.attendance_logs
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM public.live_sessions ls
      WHERE ls.session_id = attendance_logs.session_id
        AND public.is_teacher(ls.class_id)
    )
  );

-- 14. assignments
CREATE POLICY "assignments_select_member" ON public.assignments
  FOR SELECT USING (public.is_member(class_id));

CREATE POLICY "assignments_manage_teacher" ON public.assignments
  FOR ALL USING (public.is_teacher(class_id))
  WITH CHECK (public.is_teacher(class_id));

-- 15. submissions (STRICT: marks & feedback visible ONLY to teacher and owner student; CR and peers blocked)
CREATE POLICY "submissions_select_teacher_or_owner_only" ON public.submissions
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.assignments a
      WHERE a.assign_id = submissions.assign_id
        AND (
          public.is_teacher(a.class_id)
          OR member_id = public.current_member_id(a.class_id)
        )
    )
  );

CREATE POLICY "submissions_insert_owner_student" ON public.submissions
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.assignments a
      WHERE a.assign_id = submissions.assign_id
        AND public.is_member(a.class_id)
        AND member_id = public.current_member_id(a.class_id)
        AND marks IS NULL
        AND feedback IS NULL
    )
  );

CREATE POLICY "submissions_update_teacher_grade_or_owner_resubmit" ON public.submissions
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM public.assignments a
      WHERE a.assign_id = submissions.assign_id
        AND (
          public.is_teacher(a.class_id)
          OR member_id = public.current_member_id(a.class_id)
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.assignments a
      WHERE a.assign_id = submissions.assign_id
        AND (
          public.is_teacher(a.class_id)
          OR (
            member_id = public.current_member_id(a.class_id)
            AND marks IS NULL
            AND feedback IS NULL
          )
        )
    )
  );

-- 16. viva_queue
CREATE POLICY "viva_queue_select_member" ON public.viva_queue
  FOR SELECT USING (public.is_member(class_id));

CREATE POLICY "viva_queue_manage_teacher_or_monitor" ON public.viva_queue
  FOR ALL USING (public.is_teacher(class_id) OR public.is_monitor(class_id))
  WITH CHECK (public.is_teacher(class_id) OR public.is_monitor(class_id));

CREATE POLICY "viva_queue_request_swap_self" ON public.viva_queue
  FOR UPDATE USING (member_id = public.current_member_id(class_id))
  WITH CHECK (member_id = public.current_member_id(class_id));

-- 17. student_mistake_vault
CREATE POLICY "mistake_vault_select_owner_only" ON public.student_mistake_vault
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.class_members cm
      WHERE cm.member_id = student_mistake_vault.member_id
        AND cm.auth_user_id = auth.uid()
    )
  );

CREATE POLICY "mistake_vault_manage_owner_only" ON public.student_mistake_vault
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.class_members cm
      WHERE cm.member_id = student_mistake_vault.member_id
        AND cm.auth_user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.class_members cm
      WHERE cm.member_id = student_mistake_vault.member_id
        AND cm.auth_user_id = auth.uid()
    )
  );

-- 18. project_teams
CREATE POLICY "project_teams_select_member" ON public.project_teams
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.assignments a
      WHERE a.assign_id = project_teams.assign_id
        AND public.is_member(a.class_id)
    )
  );

CREATE POLICY "project_teams_manage_member_unlocked_or_teacher" ON public.project_teams
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.assignments a
      WHERE a.assign_id = project_teams.assign_id
        AND (
          public.is_teacher(a.class_id)
          OR (public.is_member(a.class_id) AND is_locked = FALSE)
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.assignments a
      WHERE a.assign_id = project_teams.assign_id
        AND (
          public.is_teacher(a.class_id)
          OR (public.is_member(a.class_id) AND is_locked = FALSE)
        )
    )
  );

-- 19 - 23. Simulation Tables (Visible ONLY to the owner of the sandbox class)
CREATE POLICY "email_outbox_owner_select" ON public.email_outbox
  FOR SELECT USING (public.is_sim_owner(class_id) OR public.is_teacher(class_id));

-- sim_settings: No direct SELECT on encrypted_api_key; only owner can view metadata via view or update provider/model
CREATE POLICY "sim_settings_owner_no_direct_key_read" ON public.sim_settings
  FOR SELECT USING (FALSE);

CREATE POLICY "sim_runs_owner_only" ON public.sim_runs
  FOR ALL USING (public.is_sim_owner(class_id))
  WITH CHECK (public.is_sim_owner(class_id));

CREATE POLICY "sim_personas_owner_only" ON public.sim_personas
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.sim_runs sr
      WHERE sr.run_id = sim_personas.run_id
        AND public.is_sim_owner(sr.class_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.sim_runs sr
      WHERE sr.run_id = sim_personas.run_id
        AND public.is_sim_owner(sr.class_id)
    )
  );

CREATE POLICY "sim_events_owner_only" ON public.sim_events
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.sim_runs sr
      WHERE sr.run_id = sim_events.run_id
        AND public.is_sim_owner(sr.class_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.sim_runs sr
      WHERE sr.run_id = sim_events.run_id
        AND public.is_sim_owner(sr.class_id)
    )
  );

-- Grant safe public metadata view access to authenticated users (filtered to own row)
CREATE OR REPLACE FUNCTION public.get_my_sim_settings()
RETURNS TABLE (
  ai_provider TEXT,
  model_name TEXT,
  has_api_key BOOLEAN,
  updated_at TIMESTAMPTZ
)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT ai_provider, model_name, has_api_key, updated_at
  FROM public.sim_settings
  WHERE owner_user_id = auth.uid();
$$;
