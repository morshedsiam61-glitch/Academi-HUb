/**
 * Self-contained Supabase Edge Function: class-ai-chat (Phase 3)
 * Can be deployed via CLI OR pasted directly into the Supabase Dashboard editor.
 *
 * Features:
 * - Class-scoped RAG via public.match_chunks() (pgvector 768-dim) with RLS-safe keyword fallback.
 * - Server-enforced Teacher Hint-Only Mode (reads classes.ai_hint_mode from PostgreSQL).
 * - Function calling / structured tool execution:
 *   1. bring_file      -> "Bring Me the File" card (Signed Download URL, 5-Bullet Summary, Send to Gmail)
 *   2. generate_mcqs   -> Interactive practice MCQs with slide page citations
 *   3. generate_viva   -> Viva / oral exam questions with Socratic hints & rubric points
 *   4. class_polls     -> Live classroom polls & voting (poll_votes)
 *   5. class_reminders -> Upcoming deadlines, routine slots, closing polls & Gmail reminder dispatch
 * - Supports Gemini (default) OR any OpenAI-compatible API (e.g., BluesMinds) via secrets.
 */

import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

// ============================================================================
// CORS & HTTP Helpers
// ============================================================================

function getCorsHeaders(req: Request): Record<string, string> {
  const configuredOrigins = (Deno.env.get('APP_URL') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const reqOrigin = req.headers.get('Origin') ?? '';

  let allowOrigin = configuredOrigins[0] ?? 'http://localhost:3000';
  if (configuredOrigins.length > 0 && configuredOrigins.includes(reqOrigin)) {
    allowOrigin = reqOrigin;
  } else if (
    configuredOrigins.length === 0 &&
    /^https?:\/\/(localhost(:\d+)?|127\.0\.0\.1(:\d+)?|[a-z0-9.-]+\.run\.app)$/i.test(reqOrigin)
  ) {
    allowOrigin = reqOrigin;
  }

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

function jsonResponse(
  req: Request,
  payload: Record<string, unknown>,
  status = 200,
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
  });
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ============================================================================
// Unified AI Gateway: callLLM() & embedText()
// Supports Gemini (default) OR any OpenAI-compatible API (e.g., BluesMinds)
// ============================================================================

type LLMProvider = 'gemini' | 'openai_compatible';

interface CallLLMOptions {
  provider?: LLMProvider;
  model?: string;
  systemInstruction?: string;
  jsonMode?: boolean;
  apiKey?: string;
  baseUrl?: string;
  temperature?: number;
}

const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
const DEFAULT_EMBEDDING_MODEL = 'gemini-embedding-2';
const TARGET_VECTOR_DIMS = 768;

function resolveDefaultProvider(): LLMProvider {
  const envProvider = (Deno.env.get('LLM_PROVIDER') ?? '').trim().toLowerCase();
  if (envProvider === 'openai_compatible' || envProvider === 'openai') {
    return 'openai_compatible';
  }
  if (
    !Deno.env.get('GEMINI_API_KEY') &&
    (Deno.env.get('LLM_API_KEY') || Deno.env.get('OPENAI_API_KEY'))
  ) {
    return 'openai_compatible';
  }
  return 'gemini';
}

async function callLLM(prompt: string, options: CallLLMOptions = {}): Promise<string> {
  const provider: LLMProvider = options.provider ?? resolveDefaultProvider();

  if (provider === 'gemini') {
    const model = options.model ?? Deno.env.get('GEMINI_MODEL') ?? DEFAULT_GEMINI_MODEL;
    const apiKey = options.apiKey ?? Deno.env.get('GEMINI_API_KEY');
    if (!apiKey) {
      throw new Error('Missing server-side GEMINI_API_KEY secret');
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model,
    )}:generateContent`;

    const body: Record<string, unknown> = {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
    };
    if (options.systemInstruction) {
      body.systemInstruction = { parts: [{ text: options.systemInstruction }] };
    }
    const generationConfig: Record<string, unknown> = {};
    if (options.jsonMode) generationConfig.responseMimeType = 'application/json';
    if (typeof options.temperature === 'number') {
      generationConfig.temperature = options.temperature;
    }
    if (Object.keys(generationConfig).length > 0) {
      body.generationConfig = generationConfig;
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
        'User-Agent': 'aistudio-build',
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Gemini API error (${response.status}): ${errText}`);
    }

    const payload = await response.json();
    return (
      payload?.candidates?.[0]?.content?.parts
        ?.map((part: { text?: string }) => part.text ?? '')
        .join('') ?? ''
    );
  }

  const apiKey =
    options.apiKey ?? Deno.env.get('LLM_API_KEY') ?? Deno.env.get('OPENAI_API_KEY');
  if (!apiKey) {
    throw new Error('Missing server-side LLM_API_KEY (or OPENAI_API_KEY) secret');
  }
  const baseUrl = (
    options.baseUrl ??
    Deno.env.get('LLM_BASE_URL') ??
    'https://api.openai.com/v1'
  ).replace(/\/$/, '');
  const model = options.model ?? Deno.env.get('LLM_MODEL') ?? 'gpt-4o-mini';

  const messages: Array<{ role: string; content: string }> = [];
  if (options.systemInstruction) {
    messages.push({ role: 'system', content: options.systemInstruction });
  }
  messages.push({ role: 'user', content: prompt });

  const requestBody: Record<string, unknown> = { model, messages };
  if (typeof options.temperature === 'number') {
    requestBody.temperature = options.temperature;
  }
  if (options.jsonMode) {
    requestBody.response_format = { type: 'json_object' };
  }

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(requestBody),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`LLM provider error (${response.status}): ${errText}`);
  }

  const payload = await response.json();
  return payload?.choices?.[0]?.message?.content ?? '';
}

function fitTo768Dims(values: number[]): number[] {
  if (values.length === TARGET_VECTOR_DIMS) return values;
  if (values.length > TARGET_VECTOR_DIMS) {
    const sliced = values.slice(0, TARGET_VECTOR_DIMS);
    const norm = Math.sqrt(sliced.reduce((acc, v) => acc + v * v, 0)) || 1;
    return sliced.map((v) => v / norm);
  }
  return [...values, ...new Array(TARGET_VECTOR_DIMS - values.length).fill(0)];
}

async function embedText(text: string): Promise<number[] | null> {
  try {
    const envEmbedProvider = (Deno.env.get('EMBEDDING_PROVIDER') ?? '').trim().toLowerCase();
    const provider: LLMProvider =
      envEmbedProvider === 'openai_compatible' || envEmbedProvider === 'openai'
        ? 'openai_compatible'
        : !Deno.env.get('GEMINI_API_KEY') &&
            (Deno.env.get('EMBEDDING_MODEL') || Deno.env.get('EMBEDDING_API_KEY'))
          ? 'openai_compatible'
          : 'gemini';

    if (provider === 'openai_compatible') {
      const apiKey =
        Deno.env.get('EMBEDDING_API_KEY') ??
        Deno.env.get('LLM_API_KEY') ??
        Deno.env.get('OPENAI_API_KEY');
      if (!apiKey) return null;
      const baseUrl = (
        Deno.env.get('EMBEDDING_BASE_URL') ??
        Deno.env.get('LLM_BASE_URL') ??
        'https://api.openai.com/v1'
      ).replace(/\/$/, '');
      const model = Deno.env.get('EMBEDDING_MODEL') ?? 'text-embedding-3-small';

      const response = await fetch(`${baseUrl}/embeddings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ model, input: text, dimensions: TARGET_VECTOR_DIMS }),
      });
      if (!response.ok) return null;
      const payload = await response.json();
      const values: number[] | undefined = payload?.data?.[0]?.embedding;
      return Array.isArray(values) && values.length > 0 ? fitTo768Dims(values) : null;
    }

    const apiKey = Deno.env.get('GEMINI_API_KEY');
    if (!apiKey) return null;
    const model = Deno.env.get('EMBEDDING_MODEL') ?? DEFAULT_EMBEDDING_MODEL;
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model,
    )}:embedContent`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
        'User-Agent': 'aistudio-build',
      },
      body: JSON.stringify({
        content: { parts: [{ text }] },
        outputDimensionality: TARGET_VECTOR_DIMS,
      }),
    });
    if (!response.ok) return null;
    const payload = await response.json();
    const values: number[] | undefined = payload?.embedding?.values;
    return Array.isArray(values) && values.length > 0 ? fitTo768Dims(values) : null;
  } catch {
    return null;
  }
}

// ============================================================================
// Unified Email Gateway: sendEmail()
// CRITICAL: Never calls Resend for simulated classrooms or members
// ============================================================================

async function sendEmail(
  supabaseAdmin: SupabaseClient,
  payload: {
    classId: string;
    toMemberId?: string | null;
    toEmail: string;
    subject: string;
    htmlBody: string;
    kind: 'file_alert' | 'deadline' | 'attendance_warning' | 'notice' | 'nudge' | 'notes';
  },
): Promise<{ emailId: string; status: 'sent' | 'captured'; isSimulated: boolean }> {
  const { data: cls, error: classErr } = await supabaseAdmin
    .from('classes')
    .select('is_simulated')
    .eq('class_id', payload.classId)
    .single();
  if (classErr) throw new Error(classErr.message);

  let memberIsSimulated = false;
  if (payload.toMemberId) {
    const { data: member } = await supabaseAdmin
      .from('class_members')
      .select('is_simulated')
      .eq('member_id', payload.toMemberId)
      .maybeSingle();
    memberIsSimulated = Boolean(member?.is_simulated);
  }

  const isSimulated = Boolean(cls?.is_simulated) || memberIsSimulated;

  if (isSimulated) {
    const { data: row, error: insertErr } = await supabaseAdmin
      .from('email_outbox')
      .insert({
        class_id: payload.classId,
        to_member_id: payload.toMemberId ?? null,
        to_email: payload.toEmail,
        subject: payload.subject,
        html_body: payload.htmlBody,
        kind: payload.kind,
        is_simulated: true,
        status: 'captured',
      })
      .select('email_id')
      .single();
    if (insertErr || !row) throw new Error(insertErr?.message ?? 'Failed to capture email');
    return { emailId: row.email_id, status: 'captured', isSimulated: true };
  }

  const resendApiKey = Deno.env.get('RESEND_API_KEY');
  if (!resendApiKey) {
    throw new Error('Missing server-side RESEND_API_KEY secret');
  }
  const from =
    Deno.env.get('RESEND_FROM_EMAIL') ?? 'Academic Hub <noreply@academichub.app>';

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${resendApiKey}`,
    },
    body: JSON.stringify({
      from,
      to: [payload.toEmail],
      subject: payload.subject,
      html: payload.htmlBody,
    }),
  });
  if (!response.ok) {
    const errBody = await response.text();
    throw new Error(`Resend API error (${response.status}): ${errBody}`);
  }

  const { data: row, error: logErr } = await supabaseAdmin
    .from('email_outbox')
    .insert({
      class_id: payload.classId,
      to_member_id: payload.toMemberId ?? null,
      to_email: payload.toEmail,
      subject: payload.subject,
      html_body: payload.htmlBody,
      kind: payload.kind,
      is_simulated: false,
      status: 'sent',
    })
    .select('email_id')
    .single();
  if (logErr || !row) throw new Error(logErr?.message ?? 'Failed to log email');
  return { emailId: row.email_id, status: 'sent', isSimulated: false };
}

// ============================================================================
// Parsing & Tool Helpers
// ============================================================================

function safeParseJson<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T;
  } catch {
    const match = raw.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function extractPageNumber(contentText: string): number | null {
  const m = contentText.match(/\[Page\s+(\d+)\]/i);
  return m ? Number(m[1]) : null;
}

type ToolIntent =
  | 'bring_file'
  | 'generate_mcqs'
  | 'generate_viva'
  | 'class_polls'
  | 'class_reminders'
  | 'qa';

function detectToolIntent(message: string, requestedTool?: string): ToolIntent {
  if (
    requestedTool === 'bring_file' ||
    requestedTool === 'generate_mcqs' ||
    requestedTool === 'generate_viva' ||
    requestedTool === 'class_polls' ||
    requestedTool === 'class_reminders'
  ) {
    return requestedTool;
  }
  const lower = message.toLowerCase();
  if (
    /\b(bring me|find the file|get the slides|download|send.*file|send.*slides|slide deck|pdf for|give me the pdf)\b/.test(
      lower,
    )
  ) {
    return 'bring_file';
  }
  if (/\b(mcq|multiple choice|practice quiz|quiz me|test me|practice questions)\b/.test(lower)) {
    return 'generate_mcqs';
  }
  if (/\b(viva|oral exam|interview question|defend|oral defense)\b/.test(lower)) {
    return 'generate_viva';
  }
  if (/\b(poll|polls|vote|voting|ballot)\b/.test(lower)) {
    return 'class_polls';
  }
  if (
    /\b(reminder|reminders|deadline|deadlines|upcoming|due soon|what is due|next class|schedule reminder)\b/.test(
      lower,
    )
  ) {
    return 'class_reminders';
  }
  return 'qa';
}

// ============================================================================
// Main Edge Function Handler
// ============================================================================

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: getCorsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse(req, { error: 'Method not allowed' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
      return jsonResponse(req, { error: 'Server Supabase environment missing' }, 500);
    }

    // 1. Authenticate caller JWT BEFORE any DB access
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return jsonResponse(req, { error: 'Missing Authorization header' }, 401);
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: authErr,
    } = await userClient.auth.getUser();
    if (authErr || !user) {
      return jsonResponse(req, { error: 'Invalid user session' }, 401);
    }

    const body = await req.json();
    const classId: string | undefined = body?.classId;
    const action: string = body?.action ?? 'chat';

    if (!classId || typeof classId !== 'string') {
      return jsonResponse(req, { error: 'classId is required' }, 400);
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    // 2. Verify classroom membership + read server-truth ai_hint_mode
    const [{ data: member }, { data: classroom }] = await Promise.all([
      adminClient
        .from('class_members')
        .select('member_id, role, full_name, email, is_simulated')
        .eq('class_id', classId)
        .eq('auth_user_id', user.id)
        .maybeSingle(),
      adminClient
        .from('classes')
        .select('class_id, course_code, section_name, ai_hint_mode, is_simulated')
        .eq('class_id', classId)
        .maybeSingle(),
    ]);

    if (!member || !classroom) {
      return jsonResponse(req, { error: 'Forbidden: not enrolled in this classroom' }, 403);
    }

    // ------------------------------------------------------------------------
    // DIRECT TOOL ACTION: Email a "Bring Me the File" card to the user's Gmail
    // ------------------------------------------------------------------------
    if (action === 'email_file_summary') {
      const fileId: string | undefined = body?.fileId;
      if (!fileId) return jsonResponse(req, { error: 'fileId is required' }, 400);

      const { data: fileRow } = await adminClient
        .from('files')
        .select('file_id, title, file_url, is_official, ai_summary')
        .eq('file_id', fileId)
        .eq('class_id', classId)
        .maybeSingle();

      if (!fileRow) return jsonResponse(req, { error: 'File not found in this classroom' }, 404);

      const { data: signed } = await adminClient.storage
        .from('classroom-files')
        .createSignedUrl(fileRow.file_url, 3600);

      const bullets = (fileRow.ai_summary ?? '')
        .split('\n')
        .map((l: string) => l.replace(/^[-*•\d.)\s]+/, '').trim())
        .filter(Boolean)
        .slice(0, 5)
        .map((b: string) => `<li style="margin-bottom:6px;">${escapeHtml(b)}</li>`)
        .join('');

      const emailRes = await sendEmail(adminClient, {
        classId,
        toMemberId: member.member_id,
        toEmail: member.email,
        subject: `[${classroom.course_code}] Study Copy: ${fileRow.title}`,
        htmlBody: `
          <div style="font-family:Inter,system-ui,sans-serif;max-width:580px;color:#0f172a;line-height:1.6;">
            <p style="font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:#4f46e5;font-weight:700;margin:0 0 6px;">
              ${escapeHtml(classroom.course_code)} · ${escapeHtml(classroom.section_name)}
            </p>
            <h2 style="margin:0 0 12px;font-size:20px;">${escapeHtml(fileRow.title)}</h2>
            <p style="margin:0 0 12px;color:#475569;">
              Hi ${escapeHtml(member.full_name)}, here is the slide summary you requested from your Classroom AI Assistant.
            </p>
            ${
              bullets
                ? `<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;margin:14px 0;">
                     <p style="margin:0 0 8px;font-size:13px;font-weight:700;">5-Bullet AI Summary</p>
                     <ul style="margin:0;padding-left:18px;font-size:13px;color:#334155;">${bullets}</ul>
                   </div>`
                : ''
            }
            ${
              signed?.signedUrl
                ? `<p style="margin:16px 0;"><a href="${escapeHtml(
                    signed.signedUrl,
                  )}" style="display:inline-block;background:#4f46e5;color:#ffffff;padding:10px 16px;border-radius:10px;text-decoration:none;font-weight:600;font-size:13px;">Download Private PDF (valid 1 hour)</a></p>`
                : ''
            }
          </div>
        `,
        kind: 'file_alert',
      });

      return jsonResponse(req, { ok: true, email: emailRes });
    }

    // ------------------------------------------------------------------------
    // DIRECT TOOL ACTION: Email a Reminder Digest to the user's Gmail
    // ------------------------------------------------------------------------
    if (action === 'email_reminder') {
      const title = String(body?.title ?? 'Classroom Reminder').slice(0, 140);
      const details = String(body?.details ?? '').slice(0, 600);
      const dueLabel = String(body?.dueLabel ?? '').slice(0, 80);

      const emailRes = await sendEmail(adminClient, {
        classId,
        toMemberId: member.member_id,
        toEmail: member.email,
        subject: `[${classroom.course_code} Reminder] ${title}`,
        htmlBody: `
          <div style="font-family:Inter,system-ui,sans-serif;max-width:560px;color:#0f172a;line-height:1.6;">
            <p style="font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:#4f46e5;font-weight:700;margin:0 0 6px;">
              ${escapeHtml(classroom.course_code)} · Personal Reminder
            </p>
            <h2 style="margin:0 0 10px;font-size:19px;">${escapeHtml(title)}</h2>
            ${dueLabel ? `<p style="margin:0 0 10px;font-weight:600;color:#b45309;">${escapeHtml(dueLabel)}</p>` : ''}
            <p style="margin:0;color:#334155;">${escapeHtml(details)}</p>
          </div>
        `,
        kind: 'deadline',
      });

      return jsonResponse(req, { ok: true, email: emailRes });
    }

    // ------------------------------------------------------------------------
    // CHAT + RAG + FUNCTION CALLING
    // ------------------------------------------------------------------------
    const message: string = String(body?.message ?? '').trim();
    const requestedTool: string | undefined = body?.requestedTool;
    const contextFileId: string | undefined = body?.contextFileId;
    const contextPageNumber: number | undefined =
      typeof body?.contextPageNumber === 'number' ? body.contextPageNumber : undefined;
    const history: Array<{ role: string; content: string }> = Array.isArray(body?.history)
      ? body.history.slice(-6)
      : [];

    if (!message) {
      return jsonResponse(req, { error: 'message is required' }, 400);
    }

    // Increment file_page_analytics.ai_queries_on_page when student asks from/about a specific slide
    if (contextFileId && contextPageNumber && contextPageNumber >= 1) {
      await userClient.rpc('record_file_page_analytics', {
        p_file_id: contextFileId,
        p_member_id: member.member_id,
        p_page_number: contextPageNumber,
        p_open_delta: 0,
        p_seconds_delta: 0,
        p_revisit_delta: 0,
        p_ai_query_delta: 1,
        p_flagged_confused: null,
      });
    }

    const hintMode = Boolean(classroom.ai_hint_mode);
    const intent = detectToolIntent(message, requestedTool);

    // Load section context (files, notices, routines, polls, assignments)
    const [filesRes, noticesRes, routinesRes, pollsRes, assignmentsRes] = await Promise.all([
      adminClient
        .from('files')
        .select('file_id, title, file_url, is_official, ai_summary, created_at')
        .eq('class_id', classId)
        .order('created_at', { ascending: false }),
      adminClient
        .from('notices')
        .select('notice_id, title, body, is_urgent, created_at')
        .eq('class_id', classId)
        .order('created_at', { ascending: false })
        .limit(8),
      adminClient
        .from('routines')
        .select('routine_id, day_of_week, start_time, end_time, room_no, topic_label, status')
        .eq('class_id', classId)
        .eq('status', 'published'),
      adminClient
        .from('polls')
        .select('poll_id, question, options, is_anonymous, closes_at, created_at')
        .eq('class_id', classId)
        .order('closes_at', { ascending: false })
        .limit(5),
      adminClient
        .from('assignments')
        .select('assign_id, title, due_at, created_at')
        .eq('class_id', classId)
        .order('due_at', { ascending: true })
        .limit(8),
    ]);

    const files = filesRes.data ?? [];
    const fileById = new Map(files.map((f) => [f.file_id, f]));

    // 3. RAG Retrieval via match_chunks() using caller JWT (enforces is_member)
    interface MatchedChunk {
      chunk_id: string;
      source_type: string;
      source_id: string;
      content_text: string;
      is_official: boolean;
      similarity: number;
    }

    let matchedChunks: MatchedChunk[] = [];
    const queryVec = await embedText(message);
    if (queryVec) {
      const { data: rpcChunks } = await userClient.rpc('match_chunks', {
        query_embedding: queryVec,
        p_class_id: classId,
        match_count: 6,
      });
      if (Array.isArray(rpcChunks) && rpcChunks.length > 0) {
        matchedChunks = rpcChunks as MatchedChunk[];
      }
    }

    // Fallback keyword match on knowledge_chunks (RLS-scoped via userClient) if vector unavailable
    if (matchedChunks.length === 0) {
      let chunkQuery = userClient
        .from('knowledge_chunks')
        .select('chunk_id, source_type, source_id, content_text')
        .eq('class_id', classId)
        .limit(30);
      if (contextFileId) {
        chunkQuery = chunkQuery.eq('source_id', contextFileId);
      }
      const { data: rawChunks } = await chunkQuery;
      const keywords = message
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3);

      const scored = (rawChunks ?? []).map((c) => {
        const lower = c.content_text.toLowerCase();
        const hits = keywords.reduce((sum, kw) => sum + (lower.includes(kw) ? 1 : 0), 0);
        const fileMeta = fileById.get(c.source_id);
        return {
          ...c,
          is_official: Boolean(fileMeta?.is_official),
          similarity: hits > 0 ? Math.min(0.95, 0.45 + hits * 0.12) : 0.3,
        };
      });
      scored.sort((a, b) => b.similarity - a.similarity);
      matchedChunks = scored.slice(0, 6);
    }

    // Build citations & prompt context
    const citations = matchedChunks
      .map((c) => {
        const fileMeta = c.source_type === 'file' ? fileById.get(c.source_id) : null;
        return {
          chunkId: c.chunk_id,
          sourceType: c.source_type,
          sourceId: c.source_id,
          title: fileMeta?.title ?? (c.source_type === 'file' ? 'Lecture Slides' : c.source_type),
          pageNumber: extractPageNumber(c.content_text),
          isOfficial: Boolean(c.is_official),
          similarity: Math.round((c.similarity ?? 0) * 100) / 100,
          excerpt: c.content_text.slice(0, 180),
        };
      })
      .slice(0, 5);

    const ragContextBlock = [
      matchedChunks.length > 0
        ? 'Matched Knowledge Chunks (with slide pages):\n' +
          matchedChunks
            .map((c) => {
              const title = fileById.get(c.source_id)?.title ?? c.source_type;
              return `- [${title}] ${c.content_text}`;
            })
            .join('\n')
        : 'No indexed PDF chunks yet.',
      files.length > 0
        ? '\nUploaded Classroom Files:\n' +
          files
            .slice(0, 8)
            .map(
              (f) =>
                `- ID:${f.file_id} | "${f.title}" (${f.is_official ? 'Official' : 'Shared'}) | Summary: ${(
                  f.ai_summary ?? 'No summary'
                ).replace(/\n/g, ' ')}`,
            )
            .join('\n')
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    const cards: Array<Record<string, unknown>> = [];

    // ------------------------------------------------------------------------
    // TOOL 1: "Bring Me the File" Card
    // ------------------------------------------------------------------------
    if (intent === 'bring_file') {
      const keywords = message
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3 && !['bring', 'file', 'slide', 'slides', 'pdf', 'give', 'show', 'send'].includes(w));

      const rankedFiles = [...files].sort((a, b) => {
        const scoreFile = (f: typeof a) => {
          let score = f.is_official ? 1.5 : 0;
          if (contextFileId && f.file_id === contextFileId) score += 6;
          if (matchedChunks.some((c) => c.source_id === f.file_id)) score += 4;
          const hay = `${f.title} ${f.ai_summary ?? ''}`.toLowerCase();
          for (const kw of keywords) {
            if (hay.includes(kw)) score += 2;
          }
          return score;
        };
        return scoreFile(b) - scoreFile(a);
      });

      const topFiles = rankedFiles.slice(0, 2);
      for (const f of topFiles) {
        const { data: signed } = await adminClient.storage
          .from('classroom-files')
          .createSignedUrl(f.file_url, 3600);
        const matchedPage =
          matchedChunks
            .filter((c) => c.source_id === f.file_id)
            .map((c) => extractPageNumber(c.content_text))
            .find((p): p is number => p !== null) ?? 1;

        cards.push({
          type: 'bring_file',
          fileId: f.file_id,
          title: f.title,
          isOfficial: Boolean(f.is_official),
          summaryBullets: (f.ai_summary ?? '')
            .split('\n')
            .map((l: string) => l.replace(/^[-*•\d.)\s]+/, '').trim())
            .filter(Boolean)
            .slice(0, 5),
          signedDownloadUrl: signed?.signedUrl ?? null,
          recommendedPage: matchedPage,
          createdAt: f.created_at,
        });
      }

      const reply =
        topFiles.length > 0
          ? hintMode
            ? `I pulled the closest slide deck${topFiles.length > 1 ? 's' : ''} for ${classroom.course_code}. Since Hint-Only Mode is active, review the highlighted slide page first and ask me if a specific derivation step feels stuck.`
            : `Here ${topFiles.length === 1 ? 'is the matching slide deck' : 'are the top matching slide decks'} from ${classroom.course_code}. You can open the PDF.js reader, download a private copy, inspect the 5-bullet summary, or send it straight to your Gmail.`
          : `There are no PDF slide decks uploaded in ${classroom.course_code} yet. Upload a lecture PDF in Files & Slides and I can retrieve, summarize, and quiz you on it.`;

      return jsonResponse(req, {
        reply,
        hintMode,
        toolUsed: 'bring_file',
        citations,
        cards,
      });
    }

    // ------------------------------------------------------------------------
    // TOOL 2: Live Classroom Polls & Voting Card
    // ------------------------------------------------------------------------
    if (intent === 'class_polls') {
      const polls = pollsRes.data ?? [];
      const pollIds = polls.map((p) => p.poll_id);
      const { data: votes } =
        pollIds.length > 0
          ? await adminClient
              .from('poll_votes')
              .select('poll_id, member_id, selected_option')
              .in('poll_id', pollIds)
          : { data: [] };

      for (const p of polls.slice(0, 3)) {
        const opts = Array.isArray(p.options) ? p.options.map(String) : [];
        const pollVotes = (votes ?? []).filter((v) => v.poll_id === p.poll_id);
        const counts = opts.map((_, idx) => pollVotes.filter((v) => v.selected_option === idx).length);
        const myVote = pollVotes.find((v) => v.member_id === member.member_id);
        cards.push({
          type: 'poll',
          pollId: p.poll_id,
          question: p.question,
          options: opts,
          voteCounts: counts,
          totalVotes: pollVotes.length,
          mySelectedOption: myVote ? myVote.selected_option : null,
          closesAt: p.closes_at,
          isClosed: new Date(p.closes_at).getTime() <= Date.now(),
          isAnonymous: Boolean(p.is_anonymous),
        });
      }

      const reply =
        cards.length > 0
          ? `Found ${cards.length} classroom poll${cards.length === 1 ? '' : 's'} for ${classroom.course_code}. Cast or update your vote directly on the card below—results sync to PostgreSQL immediately.`
          : `There are no active polls in ${classroom.course_code} right now. Teachers and CRs can launch live polls for the section in Phase 4.`;

      return jsonResponse(req, {
        reply,
        hintMode,
        toolUsed: 'class_polls',
        citations,
        cards,
      });
    }

    // ------------------------------------------------------------------------
    // TOOL 3: Upcoming Deadlines & Reminders Card
    // ------------------------------------------------------------------------
    if (intent === 'class_reminders') {
      const items: Array<{
        id: string;
        category: 'assignment' | 'routine' | 'poll' | 'notice';
        title: string;
        dueLabel: string;
        details: string;
      }> = [];

      for (const a of assignmentsRes.data ?? []) {
        items.push({
          id: `assign-${a.assign_id}`,
          category: 'assignment',
          title: a.title,
          dueLabel: `Due ${new Date(a.due_at).toLocaleString('en-US', {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })}`,
          details: `Assignment deadline in ${classroom.course_code}.`,
        });
      }

      for (const p of (pollsRes.data ?? []).filter(
        (poll) => new Date(poll.closes_at).getTime() > Date.now(),
      )) {
        items.push({
          id: `poll-${p.poll_id}`,
          category: 'poll',
          title: `Poll: ${p.question}`,
          dueLabel: `Closes ${new Date(p.closes_at).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
          })}`,
          details: 'Open classroom ballot awaiting student votes.',
        });
      }

      for (const r of (routinesRes.data ?? []).slice(0, 3)) {
        items.push({
          id: `routine-${r.routine_id}`,
          category: 'routine',
          title: `${r.topic_label} (${r.day_of_week})`,
          dueLabel: `${String(r.start_time).slice(0, 5)} · Room ${r.room_no}`,
          details: `Published weekly session for ${classroom.course_code}.`,
        });
      }

      for (const n of (noticesRes.data ?? []).filter((x) => x.is_urgent).slice(0, 2)) {
        items.push({
          id: `notice-${n.notice_id}`,
          category: 'notice',
          title: `Urgent: ${n.title}`,
          dueLabel: 'Urgent Notice',
          details: n.body.slice(0, 140),
        });
      }

      cards.push({
        type: 'reminders',
        courseCode: classroom.course_code,
        items,
      });

      return jsonResponse(req, {
        reply:
          items.length > 0
            ? `Here are your active reminders, deadlines, and upcoming sessions for ${classroom.course_code}. Click "Send to Gmail" on any item to email yourself a personal reminder.`
            : `You're all caught up—there are no urgent deadlines or upcoming reminders logged in ${classroom.course_code} yet.`,
        hintMode,
        toolUsed: 'class_reminders',
        citations,
        cards,
      });
    }

    // ------------------------------------------------------------------------
    // TOOL 4: Practice MCQs Generator
    // ------------------------------------------------------------------------
    if (intent === 'generate_mcqs') {
      const prompt = [
        `Classroom: ${classroom.course_code} (${classroom.section_name})`,
        `Student Request: ${message}`,
        `Teacher Hint-Only Mode: ${hintMode ? 'ON (Include a Socratic guiding hint for every question)' : 'OFF'}`,
        '',
        'Grounded Classroom Context:',
        ragContextBlock,
        '',
        'Generate exactly 3 high-quality university-level multiple-choice questions grounded strictly in the classroom context above.',
        'Return ONLY valid JSON with this exact shape:',
        '{"intro":"1 sentence intro","questions":[{"question":"...","options":["A","B","C","D"],"correctIndex":0,"hint":"Socratic hint pointing to the concept and slide page","explanation":"Clear concise explanation","fileTitle":"Exact slide deck title","pageNumber":1}]}',
      ].join('\n');

      const raw = await callLLM(prompt, {
        systemInstruction:
          'You are a university academic quiz generator. Return strict valid JSON only, no markdown fences.',
        jsonMode: true,
        temperature: 0.4,
      });

      const parsed = safeParseJson<{
        intro?: string;
        questions?: Array<{
          question: string;
          options: string[];
          correctIndex: number;
          hint?: string;
          explanation: string;
          fileTitle?: string;
          pageNumber?: number;
        }>;
      }>(raw);

      const questions = (parsed?.questions ?? []).slice(0, 4).map((q, idx) => {
        const matchedFile =
          files.find((f) =>
            q.fileTitle ? f.title.toLowerCase().includes(q.fileTitle.toLowerCase().slice(0, 16)) : false,
          ) ?? files[0];
        return {
          id: `mcq-${Date.now()}-${idx}`,
          question: q.question,
          options: Array.isArray(q.options) && q.options.length >= 2 ? q.options.slice(0, 4) : ['Option A', 'Option B', 'Option C', 'Option D'],
          correctIndex: Math.min(Math.max(0, Number(q.correctIndex ?? 0)), 3),
          hint: q.hint ?? 'Re-check the key recurrence or definition on the referenced slide.',
          explanation: q.explanation ?? 'Review the cited slide for the full derivation.',
          fileId: matchedFile?.file_id ?? null,
          fileTitle: matchedFile?.title ?? q.fileTitle ?? classroom.course_code,
          pageNumber: Number(q.pageNumber ?? 1),
        };
      });

      if (questions.length > 0) {
        cards.push({
          type: 'mcq_quiz',
          topic: message.slice(0, 72),
          hintMode,
          questions,
        });
      }

      return jsonResponse(req, {
        reply:
          parsed?.intro ??
          (hintMode
            ? `I created ${questions.length} practice MCQs grounded in ${classroom.course_code}. Hint-Only Mode is active—use the Socratic hints and slide page citations before revealing answers.`
            : `Here are ${questions.length} practice MCQs grounded in your ${classroom.course_code} slides.`),
        hintMode,
        toolUsed: 'generate_mcqs',
        citations,
        cards,
      });
    }

    // ------------------------------------------------------------------------
    // TOOL 5: Viva / Oral Exam Questions Generator
    // ------------------------------------------------------------------------
    if (intent === 'generate_viva') {
      const prompt = [
        `Classroom: ${classroom.course_code} (${classroom.section_name})`,
        `Student Request: ${message}`,
        `Teacher Hint-Only Mode: ${hintMode ? 'ON' : 'OFF'}`,
        '',
        'Grounded Classroom Context:',
        ragContextBlock,
        '',
        'Generate exactly 4 university oral-exam (viva) questions based on the classroom materials above.',
        'Return ONLY valid JSON with this exact shape:',
        '{"intro":"1 sentence intro","questions":[{"prompt":"Oral question","difficulty":"Core|Conceptual|Deep Dive","socraticHint":"Guiding Socratic question or hint","rubricPoints":["Key point 1","Key point 2"],"fileTitle":"Slide title","pageNumber":1}]}',
      ].join('\n');

      const raw = await callLLM(prompt, {
        systemInstruction:
          'You are a university professor preparing students for an oral viva defense. Output strict valid JSON only.',
        jsonMode: true,
        temperature: 0.45,
      });

      const parsed = safeParseJson<{
        intro?: string;
        questions?: Array<{
          prompt: string;
          difficulty?: string;
          socraticHint?: string;
          rubricPoints?: string[];
          fileTitle?: string;
          pageNumber?: number;
        }>;
      }>(raw);

      const items = (parsed?.questions ?? []).slice(0, 5).map((q, idx) => {
        const matchedFile =
          files.find((f) =>
            q.fileTitle ? f.title.toLowerCase().includes(q.fileTitle.toLowerCase().slice(0, 16)) : false,
          ) ?? files[0];
        return {
          id: `viva-${Date.now()}-${idx}`,
          prompt: q.prompt,
          difficulty:
            q.difficulty === 'Deep Dive' || q.difficulty === 'Conceptual'
              ? q.difficulty
              : 'Core',
          socraticHint:
            q.socraticHint ?? 'Think about what invariant breaks if the boundary condition changes.',
          rubricPoints: Array.isArray(q.rubricPoints) ? q.rubricPoints.slice(0, 4) : [],
          fileId: matchedFile?.file_id ?? null,
          fileTitle: matchedFile?.title ?? q.fileTitle ?? classroom.course_code,
          pageNumber: Number(q.pageNumber ?? 1),
        };
      });

      if (items.length > 0) {
        cards.push({
          type: 'viva_questions',
          topic: message.slice(0, 72),
          hintMode,
          items,
        });
      }

      return jsonResponse(req, {
        reply:
          parsed?.intro ??
          `Prepared ${items.length} viva defense questions grounded in ${classroom.course_code}. Practice explaining each aloud before opening the rubric checkpoints.`,
        hintMode,
        toolUsed: 'generate_viva',
        citations,
        cards,
      });
    }

    // ------------------------------------------------------------------------
    // DEFAULT: Class-Scoped RAG Q&A (with strict Server-Enforced Hint-Only Mode)
    // ------------------------------------------------------------------------
    const systemInstruction = hintMode
      ? [
          `You are the Socratic Academic Tutor for ${classroom.course_code} (${classroom.section_name}).`,
          'CRITICAL POLICY (TEACHER HINT-ONLY MODE IS ENABLED):',
          '1. NEVER give the final direct answer, complete solution, or finished code/proof.',
          '2. Respond ONLY with 2-3 progressive Socratic hints and guiding questions that help the student derive the answer themselves.',
          '3. Always reference the exact slide deck title and [Page N] from the provided classroom context whenever available.',
          '4. Stay strictly scoped to this classroom’s course materials.',
        ].join('\n')
      : [
          `You are the Academic Study Assistant for ${classroom.course_code} (${classroom.section_name}).`,
          '1. Answer clearly, concisely, and accurately using the provided classroom slides, notices, and routine context.',
          '2. Cite exact slide titles and [Page N] references whenever you draw from uploaded lecture slides.',
          '3. Prefer Official Lecture slides over Student Shared notes when both exist.',
        ].join('\n');

    const historyBlock =
      history.length > 0
        ? 'Recent Conversation:\n' +
          history.map((h) => `${h.role === 'user' ? 'Student' : 'Assistant'}: ${h.content}`).join('\n')
        : '';

    const fullPrompt = [
      historyBlock,
      'Classroom RAG Context:',
      ragContextBlock,
      '',
      `Current Question from ${member.full_name} (${member.role}): ${message}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const reply = await callLLM(fullPrompt, {
      systemInstruction,
      temperature: hintMode ? 0.35 : 0.45,
    });

    return jsonResponse(req, {
      reply: reply.trim(),
      hintMode,
      toolUsed: 'qa',
      citations,
      cards,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unexpected AI chat error';
    return jsonResponse(req, { error: msg }, 500);
  }
});
