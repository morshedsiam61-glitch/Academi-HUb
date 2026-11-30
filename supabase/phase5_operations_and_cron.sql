-- ============================================================================
-- Multi-Classroom Academic Hub — Phase 5 SQL Migration
-- Polls, Private Gradebook, Hourly pg_cron Deadline Reminders (p_now),
-- Atomic Viva Swaps, Project Team Lobby, Muddiest Point Board & Realtime
-- ============================================================================
-- Run this script in the Supabase SQL Editor AFTER schema.sql,
-- phase2_storage_and_triggers.sql, and phase4_live_and_attendance.sql.
-- Safe to run multiple times (idempotent).
-- ============================================================================

-- 1. Deduplication log for hourly pg_cron deadline reminder emails (48h / 24h / 2h)
CREATE TABLE IF NOT EXISTS public.deadline_reminder_dispatches (
  assign_id UUID NOT NULL REFERENCES public.assignments(assign_id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.class_members(member_id) ON DELETE CASCADE,
  window_label TEXT NOT NULL CHECK (window_label IN ('48h', '24h', '2h')),
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (assign_id, member_id, window_label)
);

ALTER TABLE public.deadline_reminder_dispatches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "deadline_dispatches_select_teacher" ON public.deadline_reminder_dispatches;
CREATE POLICY "deadline_dispatches_select_teacher" ON public.deadline_reminder_dispatches
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.assignments a
      WHERE a.assign_id = deadline_reminder_dispatches.assign_id
        AND public.is_teacher(a.class_id)
    )
  );

-- 2. p_now-ready unsent deadline reminders RPC (wraps schema.sql get_pending_deadline_reminders)
CREATE OR REPLACE FUNCTION public.get_unsent_deadline_reminders(
  p_now TIMESTAMPTZ DEFAULT now(),
  p_class_id UUID DEFAULT NULL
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
    r.assign_id,
    r.class_id,
    r.assign_title,
    r.due_at,
    r.window_label,
    r.member_id,
    r.email,
    r.full_name,
    r.is_simulated
  FROM public.get_pending_deadline_reminders(p_now) r
  LEFT JOIN public.deadline_reminder_dispatches d
    ON d.assign_id = r.assign_id
   AND d.member_id = r.member_id
   AND d.window_label = r.window_label
  WHERE d.assign_id IS NULL
    AND (p_class_id IS NULL OR r.class_id = p_class_id);
$$;

-- 3. Initialize Viva Queue for all enrolled students & monitors in a section
CREATE OR REPLACE FUNCTION public.initialize_viva_queue(
  p_class_id UUID
)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_next_serial INT;
  v_inserted INT := 0;
  v_rec RECORD;
BEGIN
  IF NOT (public.is_teacher(p_class_id) OR public.is_monitor(p_class_id)) THEN
    RAISE EXCEPTION 'Only teachers or class representatives can initialize the viva queue';
  END IF;

  SELECT COALESCE(MAX(serial_no), 0) INTO v_next_serial
  FROM public.viva_queue
  WHERE class_id = p_class_id;

  FOR v_rec IN
    SELECT cm.member_id
    FROM public.class_members cm
    WHERE cm.class_id = p_class_id
      AND cm.role IN ('student', 'monitor')
      AND NOT EXISTS (
        SELECT 1 FROM public.viva_queue vq
        WHERE vq.class_id = p_class_id AND vq.member_id = cm.member_id
      )
    ORDER BY COALESCE(cm.student_roll, 'ZZZ'), cm.full_name
  LOOP
    v_next_serial := v_next_serial + 1;
    INSERT INTO public.viva_queue (class_id, member_id, serial_no)
    VALUES (p_class_id, v_rec.member_id, v_next_serial);
    v_inserted := v_inserted + 1;
  END LOOP;

  RETURN v_inserted;
END;
$$;

-- 4. Atomic Viva Queue Swap Request & Accept/Decline RPC
CREATE OR REPLACE FUNCTION public.respond_viva_swap(
  p_class_id UUID,
  p_requester_member_id UUID,
  p_accept BOOLEAN
)
RETURNS TABLE (
  swapped BOOLEAN,
  requester_serial INT,
  target_serial INT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id UUID := public.current_member_id(p_class_id);
  v_is_staff BOOLEAN := public.is_teacher(p_class_id) OR public.is_monitor(p_class_id);
  v_req_queue public.viva_queue%ROWTYPE;
  v_tgt_queue public.viva_queue%ROWTYPE;
  v_temp_serial INT;
BEGIN
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Not a member of this classroom';
  END IF;

  SELECT * INTO v_req_queue
  FROM public.viva_queue
  WHERE class_id = p_class_id
    AND member_id = p_requester_member_id
  FOR UPDATE;

  IF NOT FOUND OR v_req_queue.swap_target_id IS NULL THEN
    RAISE EXCEPTION 'No pending swap request found for this student';
  END IF;

  -- Only the requested target student, the requester (if declining/canceling), or teacher/CR may resolve
  IF NOT v_is_staff AND v_actor_id <> v_req_queue.swap_target_id THEN
    IF NOT p_accept AND v_actor_id = v_req_queue.member_id THEN
      -- Allow requester to cancel their own pending request
      UPDATE public.viva_queue
      SET swap_target_id = NULL
      WHERE queue_id = v_req_queue.queue_id;
      RETURN QUERY SELECT FALSE, v_req_queue.serial_no, NULL::INT;
      RETURN;
    END IF;
    RAISE EXCEPTION 'Only the swap target student or classroom staff can respond to this swap request';
  END IF;

  SELECT * INTO v_tgt_queue
  FROM public.viva_queue
  WHERE class_id = p_class_id
    AND member_id = v_req_queue.swap_target_id
  FOR UPDATE;

  IF NOT FOUND THEN
    UPDATE public.viva_queue
    SET swap_target_id = NULL
    WHERE queue_id = v_req_queue.queue_id;
    RAISE EXCEPTION 'Target student is no longer in the viva queue';
  END IF;

  IF NOT p_accept THEN
    UPDATE public.viva_queue
    SET swap_target_id = NULL
    WHERE queue_id = v_req_queue.queue_id;

    RETURN QUERY SELECT FALSE, v_req_queue.serial_no, v_tgt_queue.serial_no;
    RETURN;
  END IF;

  -- Perform atomic serial swap using an unused high temporary serial to satisfy CHECK (serial_no >= 1) and UNIQUE (class_id, serial_no)
  SELECT COALESCE(MAX(serial_no), 0) + 10000 INTO v_temp_serial
  FROM public.viva_queue
  WHERE class_id = p_class_id;

  UPDATE public.viva_queue
  SET serial_no = v_temp_serial,
      swap_target_id = NULL
  WHERE queue_id = v_req_queue.queue_id;

  UPDATE public.viva_queue
  SET serial_no = v_req_queue.serial_no,
      swap_target_id = CASE WHEN swap_target_id = v_req_queue.member_id THEN NULL ELSE swap_target_id END
  WHERE queue_id = v_tgt_queue.queue_id;

  UPDATE public.viva_queue
  SET serial_no = v_tgt_queue.serial_no
  WHERE queue_id = v_req_queue.queue_id;

  RETURN QUERY SELECT TRUE, v_tgt_queue.serial_no, v_req_queue.serial_no;
END;
$$;

-- 5. Atomic Project Team Join / Leave RPC
CREATE OR REPLACE FUNCTION public.toggle_project_team_membership(
  p_team_id UUID,
  p_join BOOLEAN,
  p_max_size INT DEFAULT 4
)
RETURNS public.project_teams
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_team public.project_teams%ROWTYPE;
  v_class_id UUID;
  v_member_id UUID;
  v_existing_team UUID;
  v_updated public.project_teams%ROWTYPE;
BEGIN
  SELECT pt.*, a.class_id
  INTO v_team.team_id, v_team.assign_id, v_team.team_name, v_team.member_ids, v_team.task_checklist, v_team.is_locked, v_team.created_at, v_class_id
  FROM public.project_teams pt
  JOIN public.assignments a ON a.assign_id = pt.assign_id
  WHERE pt.team_id = p_team_id
  FOR UPDATE;

  IF v_class_id IS NULL THEN
    RAISE EXCEPTION 'Project team not found';
  END IF;

  v_member_id := public.current_member_id(v_class_id);
  IF v_member_id IS NULL THEN
    RAISE EXCEPTION 'Not a member of this classroom';
  END IF;

  IF v_team.is_locked AND NOT public.is_teacher(v_class_id) THEN
    RAISE EXCEPTION 'Teams are locked by the teacher for this assignment';
  END IF;

  IF p_join THEN
    -- Ensure caller is not already in another team for this assignment
    SELECT team_id INTO v_existing_team
    FROM public.project_teams
    WHERE assign_id = v_team.assign_id
      AND team_id <> p_team_id
      AND v_member_id = ANY(member_ids)
    LIMIT 1;

    IF v_existing_team IS NOT NULL THEN
      RAISE EXCEPTION 'Leave your current team for this assignment before joining another team';
    END IF;

    IF NOT (v_member_id = ANY(v_team.member_ids)) THEN
      IF COALESCE(array_length(v_team.member_ids, 1), 0) >= GREATEST(2, p_max_size) THEN
        RAISE EXCEPTION 'This team has reached its maximum size';
      END IF;

      UPDATE public.project_teams
      SET member_ids = array_append(member_ids, v_member_id)
      WHERE team_id = p_team_id
      RETURNING * INTO v_updated;
    ELSE
      v_updated := v_team;
    END IF;
  ELSE
    UPDATE public.project_teams
    SET member_ids = array_remove(member_ids, v_member_id)
    WHERE team_id = p_team_id
    RETURNING * INTO v_updated;
  END IF;

  RETURN v_updated;
END;
$$;

-- 6. Anonymous Muddiest Point Upvote Toggle RPC
CREATE OR REPLACE FUNCTION public.toggle_muddiest_vote(
  p_doubt_id UUID
)
RETURNS TABLE (
  upvote_count INT,
  has_voted BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_class_id UUID;
  v_member_id UUID;
  v_exists BOOLEAN;
  v_count INT;
BEGIN
  SELECT class_id INTO v_class_id
  FROM public.muddiest_points
  WHERE doubt_id = p_doubt_id;

  IF v_class_id IS NULL THEN
    RAISE EXCEPTION 'Muddiest point entry not found';
  END IF;

  v_member_id := public.current_member_id(v_class_id);
  IF v_member_id IS NULL THEN
    RAISE EXCEPTION 'Not a member of this classroom';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.muddiest_votes
    WHERE doubt_id = p_doubt_id AND member_id = v_member_id
  ) INTO v_exists;

  IF v_exists THEN
    DELETE FROM public.muddiest_votes
    WHERE doubt_id = p_doubt_id AND member_id = v_member_id;
  ELSE
    INSERT INTO public.muddiest_votes (doubt_id, member_id)
    VALUES (p_doubt_id, v_member_id);
  END IF;

  SELECT mp.upvote_count INTO v_count
  FROM public.muddiest_points mp
  WHERE mp.doubt_id = p_doubt_id;

  RETURN QUERY SELECT COALESCE(v_count, 0), (NOT v_exists);
END;
$$;

-- 7. Hourly pg_cron schedule for Deadline Reminders (48h / 24h / 2h using p_now)
-- Calls the deployed `deadline-reminders-cron` Edge Function every hour on the hour.
-- Configure your project URL & CRON_SECRET once via Vault or ALTER DATABASE SET:
--   ALTER DATABASE postgres SET app.supabase_url = 'https://YOUR-PROJECT-REF.supabase.co';
--   ALTER DATABASE postgres SET app.cron_secret  = 'YOUR-CRON-SECRET';
CREATE OR REPLACE FUNCTION public.invoke_hourly_deadline_reminders_cron(
  p_now TIMESTAMPTZ DEFAULT now()
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_url TEXT := current_setting('app.supabase_url', TRUE);
  v_secret TEXT := current_setting('app.cron_secret', TRUE);
BEGIN
  IF v_url IS NULL OR v_url = '' OR v_secret IS NULL OR v_secret = '' THEN
    RAISE NOTICE 'Skipping pg_net call: app.supabase_url or app.cron_secret is not configured.';
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    PERFORM net.http_post(
      url := rtrim(v_url, '/') || '/functions/v1/deadline-reminders-cron',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', v_secret
      ),
      body := jsonb_build_object('pNow', p_now)
    );
  END IF;
END;
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF NOT EXISTS (
      SELECT 1 FROM cron.job WHERE jobname = 'academic_hub_hourly_deadline_reminders'
    ) THEN
      PERFORM cron.schedule(
        'academic_hub_hourly_deadline_reminders',
        '0 * * * *',
        'SELECT public.invoke_hourly_deadline_reminders_cron(now());'
      );
    END IF;
  END IF;
END $$;

-- 8. Enable Realtime publication for Phase 5 interactive tables (idempotent)
DO $$
DECLARE
  v_tbl TEXT;
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY[
    'polls',
    'poll_votes',
    'assignments',
    'submissions',
    'viva_queue',
    'project_teams',
    'muddiest_points',
    'muddiest_votes'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = v_tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_tbl);
    END IF;
  END LOOP;
END $$;
