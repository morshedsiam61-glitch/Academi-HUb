// ============================================================================
// Edge Function: live-class-actions (SELF-CONTAINED — zero ../_shared/ imports)
// ============================================================================
// Phase 4 server-side actions for Live Classrooms & Attendance Radar:
//   1. action: 'generate_post_class_notes' — Teacher-only AI notes draft from
//      section slides, session attendance, confusion count, and lecture highlights.
//   2. action: 'approve_post_class_notes' — Teacher-only approval that sets
//      notes_approved = true, saves edited notes, and optionally posts a notice.
//   3. action: 'send_low_attendance_warnings' — Teacher-only p_now-aware low
//      attendance warning dispatcher routed through sendEmail() (captures to
//      email_outbox when classes.is_simulated = true; dispatches via Resend otherwise).
//
// Supports both Gemini (default via GEMINI_API_KEY) and OpenAI-compatible
// endpoints (e.g. BluesMinds / DeepSeek via LLM_PROVIDER=openai_compatible).
// ============================================================================

import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

// ----------------------------------------------------------------------------
// CORS helper (explicit allowed origins — never wildcard with credentials)
// ----------------------------------------------------------------------------
function buildCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? '';
  const configuredAppUrl = (Deno.env.get('APP_URL') ?? '').trim();
  const allowed =
    !origin ||
    origin === configuredAppUrl ||
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin) ||
    /^https:\/\/[a-z0-9-]+\.run\.app$/i.test(origin) ||
    /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin) ||
    /^https:\/\/[a-z0-9-]+\.netlify\.app$/i.test(origin);

  return {
    'Access-Control-Allow-Origin': allowed && origin ? origin : configuredAppUrl || 'http://localhost:3000',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

function jsonResponse(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...buildCorsHeaders(req),
      'Content-Type': 'application/json',
    },
  });
}

// ----------------------------------------------------------------------------
// Provider-agnostic LLM helper (Gemini default + OpenAI-compatible/BluesMinds)
// ----------------------------------------------------------------------------
async function callLLM(params: {
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  maxTokens?: number;
}): Promise<string> {
  const provider = (Deno.env.get('LLM_PROVIDER') ?? 'gemini').toLowerCase().trim();
  const temperature = params.temperature ?? 0.35;
  const maxTokens = params.maxTokens ?? 900;

  if (provider === 'openai_compatible' || provider === 'openai' || Deno.env.get('LLM_BASE_URL')) {
    const baseUrl = (Deno.env.get('LLM_BASE_URL') ?? 'https://api.openai.com/v1').replace(/\/+$/, '');
    const apiKey = Deno.env.get('LLM_API_KEY') ?? Deno.env.get('OPENAI_API_KEY') ?? '';
    const model = Deno.env.get('LLM_MODEL') ?? 'deepseek-v4.1-flash-uncen';
    if (!apiKey) throw new Error('LLM_API_KEY is not configured');

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature,
        max_tokens: maxTokens,
        messages: [
          { role: 'system', content: params.systemPrompt },
          { role: 'user', content: params.userPrompt },
        ],
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`OpenAI-compatible LLM error (${res.status}): ${errText.slice(0, 200)}`);
    }

    const payload = await res.json();
    const content = payload?.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.trim()) {
      throw new Error('LLM returned an empty response');
    }
    return content.trim();
  }

  // Default: Google Gemini REST API
  const geminiKey = Deno.env.get('GEMINI_API_KEY') ?? Deno.env.get('LLM_API_KEY') ?? '';
  const geminiModel = Deno.env.get('LLM_MODEL') ?? 'gemini-2.5-flash';
  if (!geminiKey) throw new Error('GEMINI_API_KEY is not configured');

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent?key=${encodeURIComponent(geminiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: params.systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: params.userPrompt }] }],
      generationConfig: {
        temperature,
        maxOutputTokens: maxTokens,
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini error (${res.status}): ${errText.slice(0, 200)}`);
  }

  const payload = await res.json();
  const text = payload?.candidates?.[0]?.content?.parts
    ?.map((p: { text?: string }) => p.text ?? '')
    .join('')
    .trim();

  if (!text) throw new Error('Gemini returned empty output');
  return text;
}

// ----------------------------------------------------------------------------
// Safe sendEmail() — ALWAYS verifies classes.is_simulated from DB!
// ----------------------------------------------------------------------------
async function sendEmail(params: {
  adminClient: SupabaseClient;
  classId: string;
  recipientEmail: string;
  subject: string;
  bodyText: string;
  bodyHtml: string;
  templateType: string;
}): Promise<{ status: 'sent' | 'captured' | 'skipped'; warning?: string }> {
  const { data: cls, error: clsErr } = await params.adminClient
    .from('classes')
    .select('is_simulated')
    .eq('class_id', params.classId)
    .single();

  if (clsErr || !cls) {
    throw new Error('Could not verify classroom simulation status before emailing.');
  }

  // Simulated classroom -> capture safely into email_outbox; NEVER call Resend
  if (cls.is_simulated) {
    await params.adminClient.from('email_outbox').insert({
      class_id: params.classId,
      recipient_email: params.recipientEmail,
      subject: params.subject,
      body_preview: params.bodyText.slice(0, 500),
      template_type: params.templateType,
    });
    return { status: 'captured' };
  }

  const resendKey = Deno.env.get('RESEND_API_KEY') ?? '';
  const fromEmail = Deno.env.get('RESEND_FROM_EMAIL') ?? 'Academic Hub <onboarding@resend.dev>';
  if (!resendKey) {
    return {
      status: 'skipped',
      warning: 'RESEND_API_KEY secret is not configured in Supabase Edge Functions.',
    };
  }

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${resendKey}`,
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [params.recipientEmail],
      subject: params.subject,
      text: params.bodyText,
      html: params.bodyHtml,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    return {
      status: 'skipped',
      warning: `Resend rejected email (${res.status}): ${errText.slice(0, 140)}`,
    };
  }

  return { status: 'sent' };
}

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

// ----------------------------------------------------------------------------
// Main Handler
// ----------------------------------------------------------------------------
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: buildCorsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse(req, { error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return jsonResponse(req, { error: 'Supabase environment variables missing' }, 500);
  }

  const authHeader = req.headers.get('authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return jsonResponse(req, { error: 'Missing Authorization Bearer token' }, 401);
  }

  // 1. Authenticate caller JWT BEFORE any DB operations
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const adminClient = createClient(supabaseUrl, serviceKey);

  const { data: userRes, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userRes?.user) {
    return jsonResponse(req, { error: 'Unauthorized caller' }, 401);
  }
  const callerUserId = userRes.user.id;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonResponse(req, { error: 'Invalid JSON request body' }, 400);
  }

  const action = String(body.action ?? '').trim();
  const classId = String(body.classId ?? '').trim();
  if (!classId) {
    return jsonResponse(req, { error: 'classId is required' }, 400);
  }

  // 2. Verify caller is enrolled in this classroom & check teacher role
  const { data: callerMember, error: memErr } = await adminClient
    .from('class_members')
    .select('member_id, role, full_name, email')
    .eq('class_id', classId)
    .eq('auth_user_id', callerUserId)
    .maybeSingle();

  if (memErr || !callerMember) {
    return jsonResponse(req, { error: 'You are not a member of this classroom' }, 403);
  }

  if (callerMember.role !== 'teacher') {
    return jsonResponse(req, { error: 'Only the classroom teacher can perform this action' }, 403);
  }

  const { data: classroom, error: clsErr } = await adminClient
    .from('classes')
    .select('class_id, course_code, section_name, is_simulated')
    .eq('class_id', classId)
    .single();

  if (clsErr || !classroom) {
    return jsonResponse(req, { error: 'Classroom not found' }, 404);
  }

  // ==========================================================================
  // ACTION 1: Generate Post-Class AI Notes (draft, notes_approved = false)
  // ==========================================================================
  if (action === 'generate_post_class_notes') {
    const sessionId = String(body.sessionId ?? '').trim();
    const lectureHighlights = String(body.lectureHighlights ?? '').trim();
    if (!sessionId) {
      return jsonResponse(req, { error: 'sessionId is required' }, 400);
    }

    const { data: session, error: sessErr } = await adminClient
      .from('live_sessions')
      .select('*')
      .eq('session_id', sessionId)
      .eq('class_id', classId)
      .single();

    if (sessErr || !session) {
      return jsonResponse(req, { error: 'Live session not found in this classroom' }, 404);
    }

    const [attRes, filesRes, noticesRes] = await Promise.all([
      adminClient
        .from('attendance_logs')
        .select('status')
        .eq('session_id', sessionId),
      adminClient
        .from('files')
        .select('title, ai_summary, is_official')
        .eq('class_id', classId)
        .order('created_at', { ascending: false })
        .limit(3),
      adminClient
        .from('notices')
        .select('title, body')
        .eq('class_id', classId)
        .order('created_at', { ascending: false })
        .limit(2),
    ]);

    const presentCount = (attRes.data ?? []).filter((r) => r.status === 'present').length;
    const filesContext = (filesRes.data ?? [])
      .map((f) => `- ${f.title}${f.is_official ? ' [Official]' : ''}: ${(f.ai_summary ?? '').slice(0, 320)}`)
      .join('\n');
    const noticesContext = (noticesRes.data ?? [])
      .map((n) => `- ${n.title}: ${n.body.slice(0, 180)}`)
      .join('\n');

    let draftedNotes = '';
    try {
      draftedNotes = await callLLM({
        systemPrompt:
          'You are an academic teaching assistant drafting concise, structured Post-Class Study Notes for university students. Output clean plain-text sections with clear bullet points (no raw HTML). Include: 1) Core Lecture Takeaways, 2) Clarifications for Muddy Concepts, and 3) Preparation & Next Steps.',
        userPrompt: [
          `Course: ${classroom.course_code} — ${classroom.section_name}`,
          `Session Room: ${session.room_slug}`,
          `Started: ${session.started_at}`,
          `Attendance recorded: ${presentCount} present`,
          `Anonymous confusion signals during class: ${session.confusion_count}`,
          lectureHighlights ? `Instructor Highlights / Transcript Notes:\n${lectureHighlights}` : '',
          filesContext ? `Recent Section Slides:\n${filesContext}` : '',
          noticesContext ? `Recent Announcements:\n${noticesContext}` : '',
          'Draft clear post-class review notes ready for teacher review and approval.',
        ]
          .filter(Boolean)
          .join('\n\n'),
      });
    } catch {
      // Structured deterministic fallback if LLM secret isn't set
      draftedNotes = [
        `${classroom.course_code} Post-Class Recap (${new Date(session.started_at).toLocaleDateString()})`,
        '',
        'Core Lecture Takeaways:',
        lectureHighlights
          ? `- ${lectureHighlights}`
          : `- Covered active syllabus topics from ${(filesRes.data?.[0]?.title ?? 'today’s lecture deck')}.`,
        `- Live attendance logged: ${presentCount} participant(s).`,
        '',
        'Confusion Checkpoints:',
        session.confusion_count > 0
          ? `- ${session.confusion_count} anonymous confusion signal(s) were raised during class. Review the derivations and worked examples in the official slides before the next session.`
          : '- No major confusion spikes were reported during this session.',
        '',
        'Next Steps:',
        '- Open the official slide deck in the PDF.js reader and flag any remaining unclear steps.',
        '- Use the section AI Tutor for practice MCQs and viva checkpoints.',
      ].join('\n');
    }

    const { error: updErr } = await adminClient
      .from('live_sessions')
      .update({
        ai_auto_notes: draftedNotes,
        notes_approved: false,
      })
      .eq('session_id', sessionId)
      .eq('class_id', classId);

    if (updErr) {
      return jsonResponse(req, { error: updErr.message }, 500);
    }

    return jsonResponse(req, {
      ok: true,
      sessionId,
      notes: draftedNotes,
      notesApproved: false,
    });
  }

  // ==========================================================================
  // ACTION 2: Teacher Approval of Post-Class Notes (+ optional notice publish)
  // ==========================================================================
  if (action === 'approve_post_class_notes') {
    const sessionId = String(body.sessionId ?? '').trim();
    const approvedText = String(body.notes ?? '').trim();
    const publishNotice = Boolean(body.publishNotice ?? true);

    if (!sessionId || !approvedText) {
      return jsonResponse(req, { error: 'sessionId and notes are required' }, 400);
    }

    const { error: updErr } = await adminClient
      .from('live_sessions')
      .update({
        ai_auto_notes: approvedText,
        notes_approved: true,
      })
      .eq('session_id', sessionId)
      .eq('class_id', classId);

    if (updErr) {
      return jsonResponse(req, { error: updErr.message }, 500);
    }

    if (publishNotice) {
      const dateStr = new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      await adminClient.from('notices').insert({
        class_id: classId,
        posted_by: callerMember.member_id,
        title: `Approved Post-Class Notes (${dateStr})`,
        body: approvedText.slice(0, 3500),
        is_urgent: false,
      });
    }

    return jsonResponse(req, {
      ok: true,
      sessionId,
      notesApproved: true,
      publishedNotice: publishNotice,
    });
  }

  // ==========================================================================
  // ACTION 3: Send Low-Attendance Email Warnings (p_now parameterized!)
  // ==========================================================================
  if (action === 'send_low_attendance_warnings') {
    const pNowIso =
      typeof body.pNow === 'string' && !Number.isNaN(Date.parse(body.pNow))
        ? new Date(body.pNow).toISOString()
        : new Date().toISOString();
    const targetMemberIds = Array.isArray(body.memberIds)
      ? body.memberIds.map((x) => String(x))
      : null;

    const [membersRes, sessionsRes] = await Promise.all([
      adminClient
        .from('class_members')
        .select('member_id, full_name, email, student_roll, role')
        .eq('class_id', classId)
        .neq('role', 'teacher'),
      adminClient
        .from('live_sessions')
        .select('session_id, started_at')
        .eq('class_id', classId)
        .lte('started_at', pNowIso),
    ]);

    const sessions = sessionsRes.data ?? [];
    const sessionIds = sessions.map((s) => s.session_id);
    const totalSessions = sessions.length;

    const logsRes =
      sessionIds.length > 0
        ? await adminClient
            .from('attendance_logs')
            .select('session_id, member_id, status')
            .in('session_id', sessionIds)
        : { data: [] };

    const logs = logsRes.data ?? [];
    const learners = (membersRes.data ?? []).filter((m) =>
      targetMemberIds && targetMemberIds.length > 0
        ? targetMemberIds.includes(m.member_id)
        : true,
    );

    let sentCount = 0;
    let capturedCount = 0;
    let skippedCount = 0;
    let warningMessage: string | undefined;

    for (const learner of learners) {
      const mLogs = logs.filter((l) => l.member_id === learner.member_id);
      const effectivePresent = mLogs.filter(
        (l) => l.status === 'present' || l.status === 'excused',
      ).length;
      const pct =
        totalSessions === 0
          ? 100
          : Math.round((effectivePresent / totalSessions) * 1000) / 10;

      // If bulk dispatch (no explicit memberIds), only warn students strictly below 80%
      if ((!targetMemberIds || targetMemberIds.length === 0) && pct >= 80) {
        continue;
      }

      const neededFor80 =
        pct >= 80
          ? 0
          : Math.max(1, Math.ceil((0.8 * totalSessions - effectivePresent) / 0.2));

      const subject = `[${classroom.course_code}] Attendance Advisory — Current Standing: ${pct.toFixed(1)}%`;
      const bodyText = [
        `Hi ${learner.full_name},`,
        '',
        `This is an attendance check-in for ${classroom.course_code} (${classroom.section_name}) as of ${new Date(pNowIso).toLocaleDateString()}.`,
        '',
        `- Current attendance: ${pct.toFixed(1)}% (${effectivePresent} of ${totalSessions} sessions attended/excused)`,
        `- Required minimum threshold: 80.0%`,
        neededFor80 > 0
          ? `- Recovery target: Attend the next ${neededFor80} consecutive session(s) to restore >= 80% standing.`
          : '- You are currently near the 80% threshold; please plan upcoming classes carefully.',
        '',
        'You can inspect your Safe Skip-Buffer Calculator inside the Live Class workspace.',
        '',
        `— ${callerMember.full_name}`,
      ].join('\n');

      const bodyHtml = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #0f172a; line-height: 1.6; max-width: 560px;">
          <h2 style="margin: 0 0 8px; color: #dc2626;">Attendance Advisory · ${escapeHtml(classroom.course_code)}</h2>
          <p style="margin: 0 0 14px; color: #475569;">${escapeHtml(classroom.section_name)}</p>
          <p>Hi ${escapeHtml(learner.full_name)},</p>
          <p>Your recorded attendance as of <strong>${escapeHtml(new Date(pNowIso).toLocaleDateString())}</strong> is <strong>${pct.toFixed(1)}%</strong> (${effectivePresent} of ${totalSessions} sessions).</p>
          <p>${
            neededFor80 > 0
              ? `To recover above the <strong>80%</strong> requirement, please attend at least the next <strong>${neededFor80} consecutive class(es)</strong>.`
              : 'Please review your Safe Skip-Buffer Calculator to stay above the 80% threshold.'
          }</p>
          <p style="color: #64748b; font-size: 13px; margin-top: 20px;">Sent by ${escapeHtml(callerMember.full_name)} via Multi-Classroom Academic Hub</p>
        </div>
      `;

      const res = await sendEmail({
        adminClient,
        classId,
        recipientEmail: learner.email,
        subject,
        bodyText,
        bodyHtml,
        templateType: 'low_attendance_warning',
      });

      if (res.status === 'sent') sentCount += 1;
      else if (res.status === 'captured') capturedCount += 1;
      else {
        skippedCount += 1;
        if (res.warning) warningMessage = res.warning;
      }
    }

    return jsonResponse(req, {
      ok: true,
      pNow: pNowIso,
      sentCount,
      capturedCount,
      skippedCount,
      warning: warningMessage,
    });
  }

  return jsonResponse(req, { error: `Unknown action: ${action}` }, 400);
});
