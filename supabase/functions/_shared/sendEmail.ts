/**
 * Single email gateway for Supabase Edge Functions.
 * CRITICAL RULE: If the recipient is a simulated member OR the class has
 * is_simulated = true, NEVER call Resend. Always capture the email in
 * email_outbox with status = 'captured'.
 */

import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

export type EmailKind =
  | 'file_alert'
  | 'deadline'
  | 'attendance_warning'
  | 'notice'
  | 'nudge'
  | 'notes';

export interface SendEmailPayload {
  classId: string;
  toMemberId?: string | null;
  toEmail: string;
  subject: string;
  htmlBody: string;
  kind: EmailKind;
  fromAddress?: string;
}

export interface SendEmailResult {
  emailId: string;
  status: 'sent' | 'captured';
  isSimulated: boolean;
}

export async function sendEmail(
  supabaseAdmin: SupabaseClient,
  payload: SendEmailPayload,
): Promise<SendEmailResult> {
  // 1. Verify simulation flags directly from the database (never trust caller flags alone)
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

  // 2. Simulation guard: capture safely without touching Resend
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

  // 3. Real member in a real classroom: deliver via Resend API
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
