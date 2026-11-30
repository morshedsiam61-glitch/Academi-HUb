-- ============================================================================
-- Multi-Classroom Academic Hub — Phase 4 Live Class, Confused Pings & p_now Radar
-- ============================================================================
-- Run this idempotent migration in the Supabase SQL Editor AFTER schema.sql.
-- Adds:
--   1. live_session_confused_signals table (strict RLS: only teachers see per-desk "?" signals)
--   2. toggle_session_confused(p_session_id) RPC for atomic anonymous counter + desk "?" signal
--   3. get_class_attendance_radar(p_class_id, p_now, p_remaining_sessions) RPC accepting p_now
--   4. Realtime publication registration for live_sessions, attendance_logs, confused signals
-- ============================================================================

-- 1. Per-session confused signals (powers anonymous counter + teacher-only 3D "?" icons)
CREATE TABLE IF NOT EXISTS public.live_session_confused_signals (
  session_id UUID NOT NULL REFERENCES public.live_sessions(session_id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.class_members(member_id) ON DELETE CASCADE,
  flagged_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, member_id)
);

CREATE INDEX IF NOT EXISTS idx_live_confused_session
  ON public.live_session_confused_signals (session_id);

ALTER TABLE public.live_session_confused_signals ENABLE ROW LEVEL SECURITY;

-- Strict privacy: students can ONLY see their own row; ONLY the teacher sees who has a "?" icon
DROP POLICY IF EXISTS "live_confused_select_teacher_or_self" ON public.live_session_confused_signals;
CREATE POLICY "live_confused_select_teacher_or_self"
  ON public.live_session_confused_signals
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.live_sessions ls
      WHERE ls.session_id = live_session_confused_signals.session_id
        AND (
          public.is_teacher(ls.class_id)
          OR member_id = public.current_member_id(ls.class_id)
        )
    )
  );

DROP POLICY IF EXISTS "live_confused_manage_self" ON public.live_session_confused_signals;
CREATE POLICY "live_confused_manage_self"
  ON public.live_session_confused_signals
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.live_sessions ls
      WHERE ls.session_id = live_session_confused_signals.session_id
        AND public.is_member(ls.class_id)
        AND member_id = public.current_member_id(ls.class_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.live_sessions ls
      WHERE ls.session_id = live_session_confused_signals.session_id
        AND public.is_member(ls.class_id)
        AND member_id = public.current_member_id(ls.class_id)
    )
  );

-- 2. Atomic RPC for students/CRs to toggle anonymous Confused signal on a live session
CREATE OR REPLACE FUNCTION public.toggle_session_confused(
  p_session_id UUID
)
RETURNS TABLE (
  confusion_count INT,
  is_confused BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_class_id UUID;
  v_ended_at TIMESTAMPTZ;
  v_member_id UUID;
  v_exists BOOLEAN;
  v_count INT;
BEGIN
  SELECT class_id, ended_at INTO v_class_id, v_ended_at
  FROM public.live_sessions
  WHERE session_id = p_session_id;

  IF v_class_id IS NULL THEN
    RAISE EXCEPTION 'Live session not found';
  END IF;

  IF v_ended_at IS NOT NULL THEN
    RAISE EXCEPTION 'Cannot signal confusion on an ended session';
  END IF;

  v_member_id := public.current_member_id(v_class_id);
  IF v_member_id IS NULL THEN
    RAISE EXCEPTION 'Not a member of this classroom' USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.live_session_confused_signals
    WHERE session_id = p_session_id AND member_id = v_member_id
  ) INTO v_exists;

  IF v_exists THEN
    DELETE FROM public.live_session_confused_signals
    WHERE session_id = p_session_id AND member_id = v_member_id;
  ELSE
    INSERT INTO public.live_session_confused_signals (session_id, member_id)
    VALUES (p_session_id, v_member_id)
    ON CONFLICT (session_id, member_id) DO NOTHING;
  END IF;

  SELECT COUNT(*)::INT INTO v_count
  FROM public.live_session_confused_signals
  WHERE session_id = p_session_id;

  UPDATE public.live_sessions
  SET confusion_count = v_count
  WHERE session_id = p_session_id;

  RETURN QUERY SELECT v_count, (NOT v_exists);
END;
$$;

-- 3. Teacher p_now-parameterized Attendance & At-Risk Radar RPC
CREATE OR REPLACE FUNCTION public.get_class_attendance_radar(
  p_class_id UUID,
  p_now TIMESTAMPTZ DEFAULT now(),
  p_remaining_sessions INT DEFAULT 14
)
RETURNS TABLE (
  member_id UUID,
  full_name TEXT,
  email TEXT,
  student_roll TEXT,
  role TEXT,
  total_sessions BIGINT,
  attended_sessions BIGINT,
  excused_sessions BIGINT,
  absent_sessions BIGINT,
  attendance_pct NUMERIC,
  safe_skip_buffer INT,
  classes_needed_for_80 INT,
  risk_tier TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_teacher BOOLEAN;
  v_caller_member UUID;
BEGIN
  IF NOT public.is_member(p_class_id) THEN
    RAISE EXCEPTION 'Not authorized for this classroom' USING ERRCODE = '42501';
  END IF;

  v_is_teacher := public.is_teacher(p_class_id);
  v_caller_member := public.current_member_id(p_class_id);

  RETURN QUERY
  WITH eligible_sessions AS (
    SELECT ls.session_id
    FROM public.live_sessions ls
    WHERE ls.class_id = p_class_id
      AND ls.started_at <= p_now
  ),
  session_total AS (
    SELECT COUNT(*)::BIGINT AS cnt FROM eligible_sessions
  ),
  member_stats AS (
    SELECT
      cm.member_id,
      cm.full_name,
      cm.email,
      cm.student_roll,
      cm.role,
      st.cnt AS total_sessions,
      COUNT(al.session_id) FILTER (WHERE al.status = 'present')::BIGINT AS attended_sessions,
      COUNT(al.session_id) FILTER (WHERE al.status = 'excused')::BIGINT AS excused_sessions
    FROM public.class_members cm
    CROSS JOIN session_total st
    LEFT JOIN eligible_sessions es ON TRUE
    LEFT JOIN public.attendance_logs al
      ON al.session_id = es.session_id
     AND al.member_id = cm.member_id
    WHERE cm.class_id = p_class_id
      AND cm.role <> 'teacher'
      AND (v_is_teacher OR cm.member_id = v_caller_member)
    GROUP BY cm.member_id, cm.full_name, cm.email, cm.student_roll, cm.role, st.cnt
  )
  SELECT
    ms.member_id,
    ms.full_name,
    ms.email,
    ms.student_roll,
    ms.role,
    ms.total_sessions,
    ms.attended_sessions,
    ms.excused_sessions,
    GREATEST(0, ms.total_sessions - ms.attended_sessions - ms.excused_sessions) AS absent_sessions,
    CASE
      WHEN ms.total_sessions = 0 THEN 100.0
      ELSE ROUND(((ms.attended_sessions + ms.excused_sessions)::NUMERIC / ms.total_sessions) * 100, 1)
    END AS attendance_pct,
    CASE
      WHEN ms.total_sessions = 0 THEN GREATEST(0, FLOOR(p_remaining_sessions * 0.20)::INT)
      ELSE GREATEST(
        0,
        LEAST(
          p_remaining_sessions,
          FLOOR(((ms.attended_sessions + ms.excused_sessions)::NUMERIC / 0.80) - ms.total_sessions)::INT
        )
      )
    END AS safe_skip_buffer,
    CASE
      WHEN ms.total_sessions = 0 THEN 0
      WHEN ((ms.attended_sessions + ms.excused_sessions)::NUMERIC / ms.total_sessions) >= 0.80 THEN 0
      ELSE GREATEST(0, CEIL((0.80 * ms.total_sessions - (ms.attended_sessions + ms.excused_sessions)) / 0.20)::INT)
    END AS classes_needed_for_80,
    CASE
      WHEN ms.total_sessions = 0 THEN 'safe'
      WHEN ((ms.attended_sessions + ms.excused_sessions)::NUMERIC / ms.total_sessions) >= 0.85 THEN 'safe'
      WHEN ((ms.attended_sessions + ms.excused_sessions)::NUMERIC / ms.total_sessions) >= 0.80 THEN 'warning'
      ELSE 'at_risk'
    END AS risk_tier
  FROM member_stats ms
  ORDER BY attendance_pct ASC, ms.full_name ASC;
END;
$$;

-- 4. Register live tables for Supabase Realtime (idempotent)
DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.live_sessions;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.attendance_logs;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.live_session_confused_signals;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
END $$;
