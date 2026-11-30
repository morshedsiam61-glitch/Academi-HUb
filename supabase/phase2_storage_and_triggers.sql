-- ============================================================================
-- Multi-Classroom Academic Hub — Phase 2 Storage, Analytics RPC & DB Webhook
-- ============================================================================
-- Run this additive, idempotent script in the Supabase SQL Editor after
-- running schema.sql from Phase 1.
-- ============================================================================

-- 1. Private Supabase Storage Bucket for Lecture Slides & Study PDFs
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'classroom-files',
  'classroom-files',
  FALSE,
  26214400, -- 25 MiB max per PDF
  ARRAY['application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = FALSE,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2. Storage Row-Level Security Policies (Path must be {class_id}/{filename}.pdf)
-- Safe UUID guard prevents cast errors on malformed object keys.
DROP POLICY IF EXISTS "classroom_files_select_member" ON storage.objects;
CREATE POLICY "classroom_files_select_member"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'classroom-files'
  AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
  AND public.is_member(((storage.foldername(name))[1])::uuid)
);

DROP POLICY IF EXISTS "classroom_files_insert_member" ON storage.objects;
CREATE POLICY "classroom_files_insert_member"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'classroom-files'
  AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
  AND public.is_member(((storage.foldername(name))[1])::uuid)
);

DROP POLICY IF EXISTS "classroom_files_delete_teacher_or_owner" ON storage.objects;
CREATE POLICY "classroom_files_delete_teacher_or_owner"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'classroom-files'
  AND (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
  AND (
    public.has_role(((storage.foldername(name))[1])::uuid, ARRAY['teacher'])
    OR owner = auth.uid()
  )
);

-- 3. Atomic Per-Page Telemetry Upsert RPC (SECURITY INVOKER -> respects RLS)
-- Increments open_count, seconds_spent, revisit_count, ai_queries_on_page and
-- optionally updates flagged_confused for the caller's own membership row.
CREATE OR REPLACE FUNCTION public.record_file_page_analytics(
  p_file_id UUID,
  p_member_id UUID,
  p_page_number INT,
  p_open_delta INT DEFAULT 0,
  p_seconds_delta INT DEFAULT 0,
  p_revisit_delta INT DEFAULT 0,
  p_ai_query_delta INT DEFAULT 0,
  p_flagged_confused BOOLEAN DEFAULT NULL
)
RETURNS public.file_page_analytics
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_row public.file_page_analytics;
BEGIN
  IF p_page_number < 1 THEN
    RAISE EXCEPTION 'page_number must be >= 1';
  END IF;

  INSERT INTO public.file_page_analytics (
    file_id,
    member_id,
    page_number,
    open_count,
    seconds_spent,
    revisit_count,
    ai_queries_on_page,
    flagged_confused,
    updated_at
  )
  VALUES (
    p_file_id,
    p_member_id,
    p_page_number,
    GREATEST(0, COALESCE(p_open_delta, 0)),
    GREATEST(0, COALESCE(p_seconds_delta, 0)),
    GREATEST(0, COALESCE(p_revisit_delta, 0)),
    GREATEST(0, COALESCE(p_ai_query_delta, 0)),
    COALESCE(p_flagged_confused, FALSE),
    now()
  )
  ON CONFLICT (file_id, member_id, page_number) DO UPDATE
  SET
    open_count = public.file_page_analytics.open_count + GREATEST(0, COALESCE(p_open_delta, 0)),
    seconds_spent = public.file_page_analytics.seconds_spent + GREATEST(0, COALESCE(p_seconds_delta, 0)),
    revisit_count = public.file_page_analytics.revisit_count + GREATEST(0, COALESCE(p_revisit_delta, 0)),
    ai_queries_on_page = public.file_page_analytics.ai_queries_on_page + GREATEST(0, COALESCE(p_ai_query_delta, 0)),
    flagged_confused = COALESCE(p_flagged_confused, public.file_page_analytics.flagged_confused),
    updated_at = now()
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_file_page_analytics(UUID, UUID, INT, INT, INT, INT, INT, BOOLEAN) TO authenticated;

-- 4. Optional Database Webhook Trigger via pg_net (fires process-file-upload on files INSERT)
-- Note: The frontend already auto-invokes process-file-upload immediately after upload.
-- To ALSO trigger automatically on server-side or Simulation Lab inserts, enable pg_net
-- and set your project URL + webhook secret in Postgres Vault or app settings:
--   ALTER DATABASE postgres SET app.settings.edge_function_base_url = 'https://<PROJECT_REF>.supabase.co/functions/v1';
--   ALTER DATABASE postgres SET app.settings.file_webhook_secret = '<YOUR_RANDOM_SECRET>';
CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE OR REPLACE FUNCTION public.notify_process_file_upload()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, net
AS $$
DECLARE
  v_base_url TEXT := current_setting('app.settings.edge_function_base_url', true);
  v_secret TEXT := current_setting('app.settings.file_webhook_secret', true);
BEGIN
  IF v_base_url IS NOT NULL AND length(trim(v_base_url)) > 0 THEN
    PERFORM net.http_post(
      url := rtrim(v_base_url, '/') || '/process-file-upload',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-webhook-secret', COALESCE(v_secret, '')
      ),
      body := jsonb_build_object(
        'type', 'INSERT',
        'table', 'files',
        'record', jsonb_build_object(
          'file_id', NEW.file_id,
          'class_id', NEW.class_id,
          'title', NEW.title,
          'file_url', NEW.file_url,
          'is_official', NEW.is_official,
          'uploaded_by', NEW.uploaded_by
        )
      )
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_files_process_upload ON public.files;
CREATE TRIGGER trg_files_process_upload
  AFTER INSERT ON public.files
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_process_file_upload();
