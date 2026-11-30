// Single self-contained Supabase Edge Function: deadline-reminders-cron
// Evaluates pending 48h / 24h / 2h assignment deadline reminders at p_now,
// dispatches emails via DB-verified sendEmail() (capturing to email_outbox for simulated classes),
// and deduplicates via deadline_reminder_dispatches.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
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

async function sendEmail(
  supabaseAdmin: ReturnType<typeof createClient>,
  params: {
    classId: string;
    toMemberId: string | null;
    toEmail: string;
    subject: string;
    htmlBody: string;
    kind: 'file_alert' | 'deadline' | 'attendance_warning' | 'notice' | 'nudge' | 'notes';
  },
): Promise<{ status: 'sent' | 'captured'; warning?: string }> {
  const [{ data: cls }, { data: member }] = await Promise.all([
    supabaseAdmin.from('classes').select('is_simulated').eq('class_id', params.classId).maybeSingle(),
    params.toMemberId
      ? supabaseAdmin
          .from('class_members')
          .select('is_simulated')
          .eq('member_id', params.toMemberId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const isSimulated = Boolean(cls?.is_simulated) || Boolean(member?.is_simulated);

  if (isSimulated) {
    await supabaseAdmin.from('email_outbox').insert({
      class_id: params.classId,
      to_member_id: params.toMemberId,
      to_email: params.toEmail,
      subject: params.subject,
      html_body: params.htmlBody,
      kind: params.kind,
      is_simulated: true,
      status: 'captured',
    });
    return { status: 'captured' };
  }

  const resendKey = Deno.env.get('RESEND_API_KEY')?.trim();
  const fromEmail = Deno.env.get('RESEND_FROM_EMAIL')?.trim() || 'Academic Hub <onboarding@resend.dev>';

  if (!resendKey) {
    await supabaseAdmin.from('email_outbox').insert({
      class_id: params.classId,
      to_member_id: params.toMemberId,
      to_email: params.toEmail,
      subject: params.subject,
      html_body: params.htmlBody,
      kind: params.kind,
      is_simulated: false,
      status: 'captured',
    });
    return { status: 'captured', warning: 'RESEND_API_KEY not configured; captured in email_outbox.' };
  }

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [params.toEmail],
      subject: params.subject,
      html: params.htmlBody,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    await supabaseAdmin.from('email_outbox').insert({
      class_id: params.classId,
      to_member_id: params.toMemberId,
      to_email: params.toEmail,
      subject: params.subject,
      html_body: params.htmlBody,
      kind: params.kind,
      is_simulated: false,
      status: 'captured',
    });
    return { status: 'captured', warning: `Resend failed (${res.status}): ${errText.slice(0, 120)}` };
  }

  await supabaseAdmin.from('email_outbox').insert({
    class_id: params.classId,
    to_member_id: params.toMemberId,
    to_email: params.toEmail,
    subject: params.subject,
    html_body: params.htmlBody,
    kind: params.kind,
    is_simulated: false,
    status: 'sent',
  });

  return { status: 'sent' };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    return jsonResponse({ error: 'Supabase environment variables are missing.' }, 500);
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false },
  });

  let body: { pNow?: string; classId?: string; dryRun?: boolean } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  // Authorize via CRON_SECRET, service role key, OR authenticated Teacher JWT (scoped to body.classId)
  const cronSecret = Deno.env.get('CRON_SECRET')?.trim();
  const incomingCronSecret = req.headers.get('x-cron-secret')?.trim();
  const authHeader = req.headers.get('Authorization') ?? '';
  const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();

  let authorized = false;
  let scopedClassId: string | null = body.classId ?? null;

  if ((cronSecret && incomingCronSecret === cronSecret) || (bearer && bearer === serviceKey)) {
    authorized = true;
  } else if (bearer) {
    const { data: userData } = await supabaseAdmin.auth.getUser(bearer);
    const uid = userData?.user?.id;
    if (uid && scopedClassId) {
      const { data: teacherMember } = await supabaseAdmin
        .from('class_members')
        .select('member_id, role')
        .eq('class_id', scopedClassId)
        .eq('auth_user_id', uid)
        .eq('role', 'teacher')
        .maybeSingle();
      if (teacherMember) {
        authorized = true;
      }
    }
  }

  if (!authorized) {
    return jsonResponse({ error: 'Unauthorized. Provide CRON_SECRET or a Teacher JWT with classId.' }, 401);
  }

  const pNowIso =
    typeof body.pNow === 'string' && !Number.isNaN(Date.parse(body.pNow))
      ? new Date(body.pNow).toISOString()
      : new Date().toISOString();

  const { data: pendingRows, error: rpcErr } = await supabaseAdmin.rpc('get_unsent_deadline_reminders', {
    p_now: pNowIso,
    p_class_id: scopedClassId,
  });

  if (rpcErr) {
    return jsonResponse({ error: rpcErr.message }, 500);
  }

  const rows = Array.isArray(pendingRows) ? pendingRows : [];
  const dryRun = Boolean(body.dryRun);

  if (dryRun) {
    return jsonResponse({
      pNow: pNowIso,
      dryRun: true,
      dueCount: rows.length,
      reminders: rows,
    });
  }

  let sent = 0;
  let captured = 0;
  const warnings: string[] = [];
  const appUrl = Deno.env.get('APP_URL')?.trim() || '';

  // Load course codes for readable subjects
  const classIds = [...new Set(rows.map((r: { class_id: string }) => r.class_id))];
  const courseMap = new Map<string, string>();
  if (classIds.length > 0) {
    const { data: classesData } = await supabaseAdmin
      .from('classes')
      .select('class_id, course_code, section_name')
      .in('class_id', classIds);
    for (const c of classesData ?? []) {
      courseMap.set(c.class_id, `${c.course_code} (${c.section_name})`);
    }
  }

  for (const row of rows) {
    const courseLabel = courseMap.get(row.class_id) ?? 'Your Classroom';
    const dueStr = new Date(row.due_at).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    const subject = `[${row.window_label} Left] Assignment Due: ${row.assign_title}`;
    const htmlBody = `
      <div style="font-family: Inter, system-ui, sans-serif; color: #0f172a; line-height: 1.6;">
        <h2 style="margin: 0 0 12px;">Assignment Deadline Reminder (${escapeHtml(row.window_label)} remaining)</h2>
        <p>Hi ${escapeHtml(row.full_name)},</p>
        <p>You have not yet submitted <strong>${escapeHtml(row.assign_title)}</strong> for <strong>${escapeHtml(courseLabel)}</strong>.</p>
        <p><strong>Due:</strong> ${escapeHtml(dueStr)}</p>
        ${appUrl ? `<p><a href="${escapeHtml(appUrl)}" style="color: #4f46e5; font-weight: 600;">Open Academic Hub to Submit</a></p>` : ''}
      </div>
    `;

    const result = await sendEmail(supabaseAdmin, {
      classId: row.class_id,
      toMemberId: row.member_id,
      toEmail: row.email,
      subject,
      htmlBody,
      kind: 'deadline',
    });

    if (result.status === 'sent') sent += 1;
    else captured += 1;
    if (result.warning) warnings.push(result.warning);

    await supabaseAdmin.from('deadline_reminder_dispatches').upsert(
      {
        assign_id: row.assign_id,
        member_id: row.member_id,
        window_label: row.window_label,
        sent_at: pNowIso,
      },
      { onConflict: 'assign_id,member_id,window_label' },
    );
  }

  return jsonResponse({
    pNow: pNowIso,
    dryRun: false,
    processed: rows.length,
    sent,
    captured,
    warning: warnings[0] ?? null,
  });
});
