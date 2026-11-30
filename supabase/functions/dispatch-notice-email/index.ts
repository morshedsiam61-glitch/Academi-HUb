import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { sendEmail } from '../_shared/sendEmail.ts';

const allowedOrigin = Deno.env.get('APP_URL') ?? 'http://localhost:3000';

const corsHeaders = {
  'Access-Control-Allow-Origin': allowedOrigin,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

/**
 * Authenticated Edge Function example that dispatches a classroom notice email
 * through the unified sendEmail() helper (automatically capturing simulated sections).
 */
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    // Verify caller identity via user JWT
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: authError,
    } = await userClient.auth.getUser();

    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Invalid session' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { classId, noticeId } = await req.json();
    if (!classId || !noticeId) {
      return new Response(JSON.stringify({ error: 'classId and noticeId are required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    // Enforce teacher or monitor role server-side
    const { data: callerMember } = await adminClient
      .from('class_members')
      .select('role')
      .eq('class_id', classId)
      .eq('auth_user_id', user.id)
      .maybeSingle();

    if (!callerMember || !['teacher', 'monitor'].includes(callerMember.role)) {
      return new Response(JSON.stringify({ error: 'Forbidden: Teacher or CR role required' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: notice } = await adminClient
      .from('notices')
      .select('title, body, is_urgent')
      .eq('notice_id', noticeId)
      .eq('class_id', classId)
      .single();

    if (!notice) {
      return new Response(JSON.stringify({ error: 'Notice not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: recipients } = await adminClient
      .from('class_members')
      .select('member_id, email, full_name')
      .eq('class_id', classId);

    const escapeHtml = (input: string) =>
      input
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

    const results = [];
    for (const recipient of recipients ?? []) {
      const result = await sendEmail(adminClient, {
        classId,
        toMemberId: recipient.member_id,
        toEmail: recipient.email,
        subject: `${notice.is_urgent ? '[Urgent] ' : ''}${notice.title}`,
        htmlBody: `<p>Hello ${escapeHtml(recipient.full_name)},</p><p>${escapeHtml(notice.body)}</p>`,
        kind: 'notice',
      });
      results.push(result);
    }

    return new Response(JSON.stringify({ dispatched: results.length, results }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
