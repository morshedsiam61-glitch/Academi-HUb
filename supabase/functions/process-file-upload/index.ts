/**
 * Self-contained Supabase Edge Function: process-file-upload
 * Can be deployed via CLI OR pasted directly into the Supabase Dashboard editor.
 *
 * Pipeline:
 * 1. Verifies caller JWT + class membership (uploader or Teacher) OR x-webhook-secret.
 * 2. Downloads the private PDF from the `classroom-files` Storage bucket.
 * 3. Extracts per-page text, chunks it, generates 768-dim embeddings via embedText(),
 *    and inserts chunks into `public.knowledge_chunks`.
 * 4. Generates a 5-bullet study summary via callLLM() and saves to `public.files.ai_summary`.
 * 5. Emails enrolled section members via sendEmail() (automatically capturing simulated
 *    classrooms/members to `public.email_outbox` without calling Resend).
 */

import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { extractText, getDocumentProxy } from 'https://esm.sh/unpdf@0.12.1';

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
    'Access-Control-Allow-Headers':
      'authorization, x-client-info, apikey, content-type, x-webhook-secret',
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

interface CallLLMResult {
  text: string;
  model: string;
  provider: LLMProvider;
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
  };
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

async function callLLM(
  prompt: string,
  options: CallLLMOptions = {},
): Promise<CallLLMResult> {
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
      body.systemInstruction = {
        parts: [{ text: options.systemInstruction }],
      };
    }

    const generationConfig: Record<string, unknown> = {};
    if (options.jsonMode) {
      generationConfig.responseMimeType = 'application/json';
    }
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
      const errorText = await response.text();
      throw new Error(`Gemini API error (${response.status}): ${errorText}`);
    }

    const payload = await response.json();
    const text =
      payload?.candidates?.[0]?.content?.parts
        ?.map((part: { text?: string }) => part.text ?? '')
        .join('') ?? '';

    return {
      text,
      model,
      provider,
      usage: {
        promptTokens: payload?.usageMetadata?.promptTokenCount,
        completionTokens: payload?.usageMetadata?.candidatesTokenCount,
      },
    };
  }

  // OpenAI-compatible provider (e.g., BluesMinds, OpenAI, DeepSeek, Groq, OpenRouter)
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

  const requestBody: Record<string, unknown> = {
    model,
    messages,
  };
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
    const errorText = await response.text();
    throw new Error(`LLM provider error (${response.status}): ${errorText}`);
  }

  const payload = await response.json();
  return {
    text: payload?.choices?.[0]?.message?.content ?? '',
    model,
    provider,
    usage: {
      promptTokens: payload?.usage?.prompt_tokens,
      completionTokens: payload?.usage?.completion_tokens,
    },
  };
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

async function embedText(
  text: string,
  options: {
    provider?: LLMProvider;
    apiKey?: string;
    model?: string;
    baseUrl?: string;
  } = {},
): Promise<number[]> {
  const envEmbedProvider = (Deno.env.get('EMBEDDING_PROVIDER') ?? '').trim().toLowerCase();
  const provider: LLMProvider =
    options.provider ??
    (envEmbedProvider === 'openai_compatible' || envEmbedProvider === 'openai'
      ? 'openai_compatible'
      : !Deno.env.get('GEMINI_API_KEY') &&
          (Deno.env.get('EMBEDDING_MODEL') || Deno.env.get('EMBEDDING_API_KEY'))
        ? 'openai_compatible'
        : 'gemini');

  if (provider === 'openai_compatible') {
    const apiKey =
      options.apiKey ??
      Deno.env.get('EMBEDDING_API_KEY') ??
      Deno.env.get('LLM_API_KEY') ??
      Deno.env.get('OPENAI_API_KEY');
    if (!apiKey) {
      throw new Error('Missing server-side EMBEDDING_API_KEY or LLM_API_KEY secret');
    }

    const baseUrl = (
      options.baseUrl ??
      Deno.env.get('EMBEDDING_BASE_URL') ??
      Deno.env.get('LLM_BASE_URL') ??
      'https://api.openai.com/v1'
    ).replace(/\/$/, '');
    const model =
      options.model ?? Deno.env.get('EMBEDDING_MODEL') ?? 'text-embedding-3-small';

    const response = await fetch(`${baseUrl}/embeddings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        input: text,
        dimensions: TARGET_VECTOR_DIMS,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`OpenAI-compatible Embedding API error (${response.status}): ${errorText}`);
    }

    const payload = await response.json();
    const values: number[] | undefined = payload?.data?.[0]?.embedding;
    if (!Array.isArray(values) || values.length === 0) {
      throw new Error('Invalid embedding response from OpenAI-compatible provider');
    }
    return fitTo768Dims(values);
  }

  const apiKey = options.apiKey ?? Deno.env.get('GEMINI_API_KEY');
  if (!apiKey) {
    throw new Error('Missing server-side GEMINI_API_KEY secret for embeddings');
  }

  const model = options.model ?? DEFAULT_EMBEDDING_MODEL;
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

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Gemini Embedding API error (${response.status}): ${errorText}`);
  }

  const payload = await response.json();
  const values: number[] | undefined = payload?.embedding?.values;
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error('Invalid embedding response from Gemini API');
  }
  return fitTo768Dims(values);
}

// ============================================================================
// Unified Email Gateway: sendEmail()
// CRITICAL: Captures simulated classes/members into email_outbox without Resend
// ============================================================================

type EmailKind =
  | 'file_alert'
  | 'deadline'
  | 'attendance_warning'
  | 'notice'
  | 'nudge'
  | 'notes';

interface SendEmailPayload {
  classId: string;
  toMemberId?: string | null;
  toEmail: string;
  subject: string;
  htmlBody: string;
  kind: EmailKind;
  fromAddress?: string;
}

interface SendEmailResult {
  emailId: string;
  status: 'sent' | 'captured';
  isSimulated: boolean;
}

async function sendEmail(
  supabaseAdmin: SupabaseClient,
  payload: SendEmailPayload,
): Promise<SendEmailResult> {
  const { data: cls, error: classErr } = await supabaseAdmin
    .from('classes')
    .select('is_simulated')
    .eq('class_id', payload.classId)
    .single();

  if (classErr) {
    throw new Error(`Failed to resolve class simulation status: ${classErr.message}`);
  }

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

    if (insertErr || !row) {
      throw new Error(`Failed to capture simulated email: ${insertErr?.message}`);
    }

    return {
      emailId: row.email_id,
      status: 'captured',
      isSimulated: true,
    };
  }

  const resendApiKey = Deno.env.get('RESEND_API_KEY');
  if (!resendApiKey) {
    throw new Error('Missing server-side RESEND_API_KEY secret');
  }

  const from =
    payload.fromAddress ??
    Deno.env.get('RESEND_FROM_EMAIL') ??
    'Academic Hub <noreply@academichub.app>';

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

  if (logErr || !row) {
    throw new Error(`Email sent but failed to log outbox record: ${logErr?.message}`);
  }

  return {
    emailId: row.email_id,
    status: 'sent',
    isSimulated: false,
  };
}

// ============================================================================
// PDF Text Extraction & Chunking Helpers
// ============================================================================

const STORAGE_BUCKET = 'classroom-files';
const MAX_CHUNKS_PER_FILE = 48;
const CHUNK_SIZE_CHARS = 950;
const CHUNK_OVERLAP_CHARS = 150;

function normalizeText(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

function chunkPageText(pageNumber: number, pageText: string): string[] {
  const cleaned = normalizeText(pageText);
  if (!cleaned) return [];
  const chunks: string[] = [];
  let start = 0;
  while (start < cleaned.length) {
    const end = Math.min(cleaned.length, start + CHUNK_SIZE_CHARS);
    const slice = cleaned.slice(start, end).trim();
    if (slice.length > 20) {
      chunks.push(`[Page ${pageNumber}] ${slice}`);
    }
    if (end >= cleaned.length) break;
    start = Math.max(0, end - CHUNK_OVERLAP_CHARS);
  }
  return chunks;
}

function fallbackExtractPdfText(bytes: Uint8Array): string[] {
  const latin = new TextDecoder('latin1').decode(bytes);
  const matches = latin.match(/\(([^()\\]{4,300})\)\s*Tj/g) ?? [];
  const pieces = matches
    .map((m) => m.replace(/^\(/, '').replace(/\)\s*Tj$/, ''))
    .map((s) => s.replace(/[^\x20-\x7E]/g, ' ').trim())
    .filter((s) => s.length > 3);
  if (pieces.length === 0) return [];
  return [pieces.join(' ')];
}

async function extractPagesFromPdf(bytes: Uint8Array): Promise<string[]> {
  try {
    const pdf = await getDocumentProxy(bytes);
    const result = await extractText(pdf, { mergePages: false });
    if (Array.isArray(result.text)) {
      const cleaned = result.text.map((p) => normalizeText(String(p ?? '')));
      if (cleaned.some((p) => p.length > 0)) return cleaned;
    } else if (typeof result.text === 'string' && result.text.trim().length > 0) {
      return [normalizeText(result.text)];
    }
  } catch (err) {
    console.warn('unpdf extraction fell back to stream scanner:', err);
  }
  return fallbackExtractPdfText(bytes);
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
      return jsonResponse(req, { error: 'Server Supabase environment is not configured' }, 500);
    }

    const body = await req.json();
    const webhookSecret = Deno.env.get('FILE_WEBHOOK_SECRET');
    const providedWebhookSecret = req.headers.get('x-webhook-secret');
    const isWebhookTrigger =
      Boolean(webhookSecret) &&
      Boolean(providedWebhookSecret) &&
      providedWebhookSecret === webhookSecret &&
      body?.record?.file_id;

    const fileId: string | undefined = isWebhookTrigger
      ? body.record.file_id
      : body?.fileId ?? body?.file_id;

    if (!fileId || typeof fileId !== 'string') {
      return jsonResponse(req, { error: 'fileId is required' }, 400);
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    const { data: fileRow, error: fileErr } = await adminClient
      .from('files')
      .select('file_id, class_id, title, file_url, is_official, uploaded_by, ai_summary')
      .eq('file_id', fileId)
      .single();

    if (fileErr || !fileRow) {
      return jsonResponse(req, { error: 'File record not found' }, 404);
    }

    if (!isWebhookTrigger) {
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

      const { data: member } = await adminClient
        .from('class_members')
        .select('member_id, role')
        .eq('class_id', fileRow.class_id)
        .eq('auth_user_id', user.id)
        .maybeSingle();

      if (!member) {
        return jsonResponse(
          req,
          { error: 'Forbidden: caller is not a member of this classroom' },
          403,
        );
      }

      if (member.role !== 'teacher' && member.member_id !== fileRow.uploaded_by) {
        return jsonResponse(
          req,
          { error: 'Forbidden: only the uploader or Teacher can process this file' },
          403,
        );
      }
    }

    if (!fileRow.file_url.startsWith(`${fileRow.class_id}/`) || fileRow.file_url.includes('..')) {
      return jsonResponse(req, { error: 'Invalid storage path confinement for file' }, 400);
    }

    // 1. Download PDF bytes from private Storage bucket
    const { data: pdfBlob, error: downloadErr } = await adminClient.storage
      .from(STORAGE_BUCKET)
      .download(fileRow.file_url);

    if (downloadErr || !pdfBlob) {
      return jsonResponse(
        req,
        {
          error: `Failed to download PDF from private storage: ${
            downloadErr?.message ?? 'missing object'
          }`,
        },
        500,
      );
    }

    const pdfBytes = new Uint8Array(await pdfBlob.arrayBuffer());
    const pages = await extractPagesFromPdf(pdfBytes);

    // 2. Chunk text per page & embed into knowledge_chunks
    const allChunks: string[] = [];
    for (let i = 0; i < pages.length; i += 1) {
      const pageChunks = chunkPageText(i + 1, pages[i]);
      for (const chunk of pageChunks) {
        if (allChunks.length < MAX_CHUNKS_PER_FILE) {
          allChunks.push(chunk);
        }
      }
    }

    if (allChunks.length === 0) {
      allChunks.push(
        `[Page 1] Slide deck "${fileRow.title}" uploaded to classroom. Document appears image-based or contains minimal selectable text.`,
      );
    }

    await adminClient
      .from('knowledge_chunks')
      .delete()
      .eq('class_id', fileRow.class_id)
      .eq('source_type', 'file')
      .eq('source_id', fileRow.file_id);

    let embeddedCount = 0;
    const chunkRows: Array<{
      class_id: string;
      source_type: 'file';
      source_id: string;
      content_text: string;
      embedding: number[] | null;
    }> = [];

    for (const chunkText of allChunks) {
      let embedding: number[] | null = null;
      try {
        embedding = await embedText(chunkText);
        embeddedCount += 1;
      } catch (embedErr) {
        console.warn('Embedding call failed for chunk, storing text without vector:', embedErr);
      }
      chunkRows.push({
        class_id: fileRow.class_id,
        source_type: 'file',
        source_id: fileRow.file_id,
        content_text: chunkText,
        embedding,
      });
    }

    if (chunkRows.length > 0) {
      const { error: chunkInsertErr } = await adminClient
        .from('knowledge_chunks')
        .insert(chunkRows);
      if (chunkInsertErr) {
        console.error('Failed to insert knowledge_chunks:', chunkInsertErr.message);
      }
    }

    // 3. Generate 5-bullet summary via callLLM()
    const condensedDoc = allChunks.slice(0, 18).join('\n\n').slice(0, 16000);
    const summaryPrompt = [
      `Lecture Deck Title: ${fileRow.title}`,
      `Total Extracted Pages: ${Math.max(1, pages.length)}`,
      '',
      'Slide Excerpts:',
      condensedDoc,
      '',
      'Write exactly 5 concise, high-signal study bullets summarizing the core concepts, formulas, or exam takeaways in this slide deck.',
      'Format each bullet starting with "- " on its own line. Keep each bullet under 26 words. Do not add intro or outro paragraphs.',
    ].join('\n');

    let summaryText = fileRow.ai_summary ?? '';
    try {
      const llmResult = await callLLM(summaryPrompt, {
        systemInstruction:
          'You are an expert university academic summarizer. Output exactly 5 crisp markdown bullet points starting with "- ".',
      });
      summaryText = llmResult.text.trim();
    } catch (llmErr) {
      console.error('callLLM summary generation failed:', llmErr);
      summaryText = [
        `- Slide deck "${fileRow.title}" indexed across ${Math.max(1, pages.length)} page(s).`,
        '- Core text segments have been stored for section-isolated RAG search.',
        '- Open the PDF slide viewer to review equations, diagrams, and worked examples.',
        '- Use the "I\'m stuck on this page" toggle on challenging slides to alert your instructor.',
        '- Configure LLM_API_KEY (or GEMINI_API_KEY) in Supabase Edge Function secrets and click Re-index.',
      ].join('\n');
    }

    await adminClient
      .from('files')
      .update({ ai_summary: summaryText })
      .eq('file_id', fileRow.file_id);

    // 4. Send email alerts to enrolled classroom members via sendEmail()
    const [{ data: classroom }, { data: uploader }, { data: members }] = await Promise.all([
      adminClient
        .from('classes')
        .select('course_code, section_name, is_simulated')
        .eq('class_id', fileRow.class_id)
        .single(),
      adminClient
        .from('class_members')
        .select('full_name, role')
        .eq('member_id', fileRow.uploaded_by)
        .maybeSingle(),
      adminClient
        .from('class_members')
        .select('member_id, full_name, email')
        .eq('class_id', fileRow.class_id),
    ]);

    const bulletHtml = summaryText
      .split('\n')
      .map((line) => line.replace(/^[-*•]\s*/, '').trim())
      .filter(Boolean)
      .slice(0, 5)
      .map((line) => `<li style="margin-bottom:6px;">${escapeHtml(line)}</li>`)
      .join('');

    const courseLabel = classroom
      ? `${classroom.course_code} · ${classroom.section_name}`
      : 'Classroom Update';
    const deckBadge = fileRow.is_official ? 'Official Lecture Slides' : 'Shared Study Material';
    const uploaderLabel = uploader?.full_name ?? 'Classroom Member';

    let emailsSent = 0;
    let emailsCaptured = 0;
    let emailError: string | null = null;

    for (const recipient of members ?? []) {
      if (!recipient.email) continue;
      try {
        const res = await sendEmail(adminClient, {
          classId: fileRow.class_id,
          toMemberId: recipient.member_id,
          toEmail: recipient.email,
          subject: `[${classroom?.course_code ?? 'Academic Hub'}] New ${
            fileRow.is_official ? 'Lecture Slides' : 'Study PDF'
          }: ${fileRow.title}`,
          htmlBody: `
            <div style="font-family:Inter,system-ui,sans-serif;max-width:580px;color:#0f172a;line-height:1.6;">
              <p style="font-size:12px;text-transform:uppercase;letter-spacing:0.06em;color:#4f46e5;font-weight:700;margin:0 0 6px;">
                ${escapeHtml(courseLabel)} · ${escapeHtml(deckBadge)}
              </p>
              <h2 style="margin:0 0 12px;font-size:20px;">${escapeHtml(fileRow.title)}</h2>
              <p style="margin:0 0 14px;color:#475569;">
                Hello ${escapeHtml(recipient.full_name)}, ${escapeHtml(uploaderLabel)} uploaded a new PDF slide deck to your classroom.
              </p>
              <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;margin:16px 0;">
                <p style="margin:0 0 8px;font-size:13px;font-weight:700;color:#1e293b;">5-Bullet AI Study Summary</p>
                <ul style="margin:0;padding-left:18px;font-size:13px;color:#334155;">
                  ${bulletHtml}
                </ul>
              </div>
              <p style="font-size:12px;color:#64748b;margin-top:18px;">
                Open the Multi-Classroom Academic Hub to read the slides and flag any confusing pages for your instructor.
              </p>
            </div>
          `,
          kind: 'file_alert',
        });
        if (res.status === 'captured') emailsCaptured += 1;
        else emailsSent += 1;
      } catch (err) {
        emailError = err instanceof Error ? err.message : 'Email delivery failed';
        console.warn(`Email dispatch skipped for ${recipient.email}:`, emailError);
      }
    }

    return jsonResponse(req, {
      fileId: fileRow.file_id,
      pageCount: Math.max(1, pages.length),
      chunksIndexed: chunkRows.length,
      chunksEmbedded: embeddedCount,
      aiSummary: summaryText,
      emailsSent,
      emailsCaptured,
      emailWarning: emailError,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return jsonResponse(req, { error: message }, 500);
  }
});
