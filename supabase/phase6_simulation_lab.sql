-- ============================================================================
-- Multi-Classroom Academic Hub — Phase 6: Simulation Lab SQL Migration
-- ============================================================================
-- Run this idempotent migration in the Supabase SQL Editor after schema.sql
-- (and Phases 2-5 migrations).
--
-- Adds:
-- 1. Optional custom_base_url column on sim_settings (for OpenAI-compatible
--    providers such as BluesMinds / DeepSeek) + updated write-only encryption RPCs.
-- 2. Strictly service-role-only sim_bot_credentials table (pgcrypto-encrypted)
--    so run_tick authenticates real auth.users bot accounts via normal login
--    and truly tests PostgreSQL RLS policies.
-- 3. Realtime publication bindings for sim_runs, sim_events, email_outbox,
--    and file_page_analytics.
-- ============================================================================

-- 1. Extend sim_settings with optional custom_base_url (never exposes encrypted_api_key)
ALTER TABLE public.sim_settings
  ADD COLUMN IF NOT EXISTS custom_base_url TEXT;

CREATE OR REPLACE VIEW public.sim_settings_public AS
SELECT
  owner_user_id,
  ai_provider,
  model_name,
  custom_base_url,
  has_api_key,
  updated_at
FROM public.sim_settings;

-- Replace write-only encrypted settings RPC with custom_base_url & clear_key support
CREATE OR REPLACE FUNCTION public.save_sim_settings_encrypted(
  p_owner_user_id UUID,
  p_ai_provider TEXT,
  p_model_name TEXT,
  p_plain_api_key TEXT,
  p_encryption_secret TEXT,
  p_custom_base_url TEXT DEFAULT NULL,
  p_clear_key BOOLEAN DEFAULT FALSE
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_url TEXT := NULLIF(trim(COALESCE(p_custom_base_url, '')), '');
  v_has_new_key BOOLEAN := (p_plain_api_key IS NOT NULL AND length(trim(p_plain_api_key)) > 0);
BEGIN
  INSERT INTO public.sim_settings (
    owner_user_id,
    ai_provider,
    model_name,
    custom_base_url,
    encrypted_api_key,
    has_api_key,
    updated_at
  ) VALUES (
    p_owner_user_id,
    p_ai_provider,
    p_model_name,
    v_clean_url,
    CASE
      WHEN p_clear_key THEN NULL
      WHEN v_has_new_key THEN pgp_sym_encrypt(trim(p_plain_api_key), p_encryption_secret)
      ELSE NULL
    END,
    (NOT p_clear_key AND v_has_new_key),
    now()
  )
  ON CONFLICT (owner_user_id) DO UPDATE SET
    ai_provider = EXCLUDED.ai_provider,
    model_name = EXCLUDED.model_name,
    custom_base_url = EXCLUDED.custom_base_url,
    encrypted_api_key = CASE
      WHEN p_clear_key THEN NULL
      WHEN v_has_new_key THEN EXCLUDED.encrypted_api_key
      ELSE public.sim_settings.encrypted_api_key
    END,
    has_api_key = CASE
      WHEN p_clear_key THEN FALSE
      WHEN v_has_new_key THEN TRUE
      ELSE (public.sim_settings.encrypted_api_key IS NOT NULL)
    END,
    updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.save_sim_settings_encrypted(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN)
  FROM PUBLIC, anon, authenticated;

-- Update safe metadata getter for authenticated users (never returns encrypted_api_key)
DROP FUNCTION IF EXISTS public.get_my_sim_settings();

CREATE OR REPLACE FUNCTION public.get_my_sim_settings()
RETURNS TABLE (
  ai_provider TEXT,
  model_name TEXT,
  custom_base_url TEXT,
  has_api_key BOOLEAN,
  updated_at TIMESTAMPTZ
)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    ai_provider,
    model_name,
    custom_base_url,
    has_api_key,
    updated_at
  FROM public.sim_settings
  WHERE owner_user_id = auth.uid();
$$;

GRANT EXECUTE ON FUNCTION public.get_my_sim_settings() TO authenticated;

-- 2. Service-role-only encrypted bot credentials vault (enables genuine bot JWT sign-in in run_tick)
CREATE TABLE IF NOT EXISTS public.sim_bot_credentials (
  bot_user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES public.classes(class_id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.class_members(member_id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  encrypted_password BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sim_bot_credentials_class
  ON public.sim_bot_credentials (class_id);

ALTER TABLE public.sim_bot_credentials ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "sim_bot_credentials_deny_all_clients" ON public.sim_bot_credentials;
CREATE POLICY "sim_bot_credentials_deny_all_clients" ON public.sim_bot_credentials
  FOR ALL USING (FALSE) WITH CHECK (FALSE);

CREATE OR REPLACE FUNCTION public.store_sim_bot_credential(
  p_bot_user_id UUID,
  p_class_id UUID,
  p_member_id UUID,
  p_email TEXT,
  p_plain_password TEXT,
  p_encryption_secret TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.sim_bot_credentials (
    bot_user_id,
    class_id,
    member_id,
    email,
    encrypted_password
  ) VALUES (
    p_bot_user_id,
    p_class_id,
    p_member_id,
    lower(trim(p_email)),
    pgp_sym_encrypt(p_plain_password, p_encryption_secret)
  )
  ON CONFLICT (bot_user_id) DO UPDATE SET
    member_id = EXCLUDED.member_id,
    email = EXCLUDED.email,
    encrypted_password = EXCLUDED.encrypted_password;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_sim_bot_credentials(
  p_class_id UUID,
  p_encryption_secret TEXT
)
RETURNS TABLE (
  bot_user_id UUID,
  member_id UUID,
  email TEXT,
  plain_password TEXT
)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    bot_user_id,
    member_id,
    email,
    pgp_sym_decrypt(encrypted_password, p_encryption_secret) AS plain_password
  FROM public.sim_bot_credentials
  WHERE class_id = p_class_id;
$$;

REVOKE ALL ON FUNCTION public.store_sim_bot_credential(UUID, UUID, UUID, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_sim_bot_credentials(UUID, TEXT)
  FROM PUBLIC, anon, authenticated;

-- 3. Ensure Realtime publication covers Simulation Lab tables
DO $$
DECLARE
  t TEXT;
  target_tables TEXT[] := ARRAY[
    'sim_runs',
    'sim_personas',
    'sim_events',
    'email_outbox',
    'file_page_analytics'
  ];
BEGIN
  FOREACH t IN ARRAY target_tables LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = t
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    END IF;
  END LOOP;
END;
$$;
