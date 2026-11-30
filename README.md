# Multi-Classroom Academic Hub (Phases 1 – 5)

An isolated, section-based digital classroom workspace (`class_id`) built with **React + Vite + Tailwind CSS + Three.js + PDF.js**, backed by **Supabase (PostgreSQL, Auth, Storage, Edge Functions, pgvector, pg_cron)**.

> **Interactive Local Preview**: If `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (or `VITE_SUPABASE_PUBLISHABLE_KEY`) are not set in `.env.local`, the app runs in an interactive local preview mode so you can immediately explore Teacher, Class Representative (CR), and Student workflows, read multi-page PDF slides, and inspect the 3D Slide Confusion Heatmap and Unopened Students Roster.

---

## Quick Setup with Supabase

### 1. Create a Supabase Project
1. Sign in to [supabase.com](https://supabase.com) and create a new project.
2. Open **Project Settings → API** and copy your **Project URL** and **anon / publishable key**.

### 2. Run Database Migrations
Open the **SQL Editor** in your Supabase dashboard and run these scripts in order:
1. `schema.sql` — enables `vector`, `pg_cron`, and `pgcrypto`, creates all **23 tables**, triggers, HNSW index, `match_chunks()` RPC, and RLS policies.
2. `supabase/phase2_storage_and_triggers.sql` — creates the private `classroom-files` Storage bucket (PDF-only, 25 MB limit), section-scoped Storage RLS policies, atomic `record_file_page_analytics()` RPC, and optional `pg_net` database webhook trigger.
3. `supabase/phase4_live_and_attendance.sql` — creates teacher-private `live_session_confused_signals` RLS table, `toggle_session_confused()` RPC, `get_class_attendance_radar(p_class_id, p_now, p_remaining_sessions)` RPC, and enables Realtime for live attendance & classroom presence.
4. `supabase/phase5_operations_and_cron.sql` — adds deduplicated hourly `pg_cron` deadline reminder tracking (`get_unsent_deadline_reminders(p_now)`), atomic viva swap RPC (`respond_viva_swap`), `initialize_viva_queue`, project team membership RPC, anonymous muddiest point upvote RPC, and Phase 5 Realtime bindings.

### 3. Configure Environment Variables
Copy `.env.example` to `.env.local` and fill in your public Supabase credentials:

```bash
cp .env.example .env.local
```

```env
VITE_SUPABASE_URL="https://YOUR-PROJECT-REF.supabase.co"
VITE_SUPABASE_PUBLISHABLE_KEY="YOUR-SUPABASE-KEY"
```

> **Security**: Never place `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, or `RESEND_API_KEY` in frontend `.env` variables prefixed with `VITE_`.

### 4. Set Edge Function Secrets & Deploy
Install the [Supabase CLI](https://supabase.com/docs/guides/cli), link your project, configure server-only secrets, and deploy:

```bash
supabase login
supabase link --project-ref YOUR-PROJECT-REF

supabase secrets set \
  GEMINI_API_KEY="your-gemini-api-key" \
  RESEND_API_KEY="your-resend-api-key" \
  RESEND_FROM_EMAIL="Academic Hub <noreply@yourdomain.com>" \
  SIM_ENCRYPTION_KEY="a-long-random-32-byte-secret" \
  FILE_WEBHOOK_SECRET="another-long-random-secret" \
  APP_URL="https://your-app-domain.com"

supabase functions deploy dispatch-notice-email
supabase functions deploy process-file-upload
supabase functions deploy class-ai-chat
supabase functions deploy live-class-actions
supabase functions deploy deadline-reminders-cron
supabase functions deploy cr-broadcast-copilot
supabase functions deploy classroom-ics-feed
```

#### Optional: Use a Custom OpenAI-Compatible Provider (e.g. Bluesminds / DeepSeek)
Because all Edge Function AI calls route through `callLLM()` and `embedText()`, you can swap out Gemini using secrets alone—no code edits required:

```bash
supabase secrets set \
  LLM_PROVIDER="openai_compatible" \
  LLM_BASE_URL="https://api.bluesminds.com/v1" \
  LLM_MODEL="deepseek-v4.1-flash-uncen" \
  LLM_API_KEY="your-bluesminds-api-key"

# Optional: if your provider also exposes an OpenAI-compatible /embeddings model
supabase secrets set \
  EMBEDDING_PROVIDER="openai_compatible" \
  EMBEDDING_BASE_URL="https://api.bluesminds.com/v1" \
  EMBEDDING_MODEL="your-embedding-model-id"
```

### 5. Run Locally
```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

### Phase 6: Simulation Lab Activation
1. Run `supabase/phase6_simulation_lab.sql` in the Supabase SQL Editor (adds `custom_base_url` to `sim_settings`, service-role-only encrypted `sim_bot_credentials`, and Realtime bindings).
2. Deploy the single self-contained Edge Function `supabase/functions/sim-lab/index.ts`:
   ```bash
   supabase functions deploy sim-lab
   ```
3. Optional: set `SIM_ENCRYPTION_KEY` via `supabase secrets set SIM_ENCRYPTION_KEY=...` (falls back to `SUPABASE_SERVICE_ROLE_KEY` if unset).

