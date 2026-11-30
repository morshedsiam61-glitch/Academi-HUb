// Single self-contained Supabase Edge Function: classroom-ics-feed
// Serves an RFC 5545 .ics calendar feed containing weekly routines (RRULE),
// assignment deadlines, poll closing times, and live sessions for a classroom.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

const DAY_MAP: Record<string, { byDay: string; jsDay: number }> = {
  Sunday: { byDay: 'SU', jsDay: 0 },
  Monday: { byDay: 'MO', jsDay: 1 },
  Tuesday: { byDay: 'TU', jsDay: 2 },
  Wednesday: { byDay: 'WE', jsDay: 3 },
  Thursday: { byDay: 'TH', jsDay: 4 },
  Friday: { byDay: 'FR', jsDay: 5 },
  Saturday: { byDay: 'SA', jsDay: 6 },
};

function escapeIcs(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function formatUtcStamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

function nextOccurrenceDate(targetJsDay: number, hhmm: string): Date {
  const now = new Date();
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr) || 9;
  const m = Number(mStr) || 0;
  const result = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), h, m, 0));
  const diff = (targetJsDay - result.getUTCDay() + 7) % 7;
  result.setUTCDate(result.getUTCDate() + diff);
  return result;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    return new Response('Server misconfigured', { status: 500, headers: corsHeaders });
  }

  const url = new URL(req.url);
  let classId = url.searchParams.get('classId')?.trim() || '';
  if (!classId && req.method === 'POST') {
    try {
      const body = await req.json();
      classId = typeof body?.classId === 'string' ? body.classId.trim() : '';
    } catch {
      classId = '';
    }
  }

  if (!classId) {
    return new Response('Missing classId', { status: 400, headers: corsHeaders });
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!bearer) {
    return new Response('Authorization required', { status: 401, headers: corsHeaders });
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false },
  });

  const { data: userData } = await supabaseAdmin.auth.getUser(bearer);
  const uid = userData?.user?.id;
  if (!uid) {
    return new Response('Invalid session', { status: 401, headers: corsHeaders });
  }

  const { data: member } = await supabaseAdmin
    .from('class_members')
    .select('member_id')
    .eq('class_id', classId)
    .eq('auth_user_id', uid)
    .maybeSingle();

  if (!member) {
    return new Response('Forbidden: not a member of this classroom', { status: 403, headers: corsHeaders });
  }

  const [{ data: classroom }, { data: routines }, { data: assignments }, { data: polls }] = await Promise.all([
    supabaseAdmin.from('classes').select('course_code, section_name').eq('class_id', classId).single(),
    supabaseAdmin
      .from('routines')
      .select('routine_id, day_of_week, start_time, end_time, room_no, topic_label')
      .eq('class_id', classId)
      .eq('status', 'published'),
    supabaseAdmin
      .from('assignments')
      .select('assign_id, title, due_at')
      .eq('class_id', classId)
      .order('due_at', { ascending: true }),
    supabaseAdmin
      .from('polls')
      .select('poll_id, question, closes_at')
      .eq('class_id', classId),
  ]);

  const courseCode = classroom?.course_code ?? 'CLASS';
  const sectionName = classroom?.section_name ?? 'Section';
  const dtStamp = formatUtcStamp(new Date());

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Multi-Classroom Academic Hub//Schedule Feed 1.0//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcs(`${courseCode} — ${sectionName}`)}`,
  ];

  for (const r of routines ?? []) {
    const dayMeta = DAY_MAP[r.day_of_week] ?? DAY_MAP.Monday;
    const startDt = nextOccurrenceDate(dayMeta.jsDay, String(r.start_time).slice(0, 5));
    const endDt = r.end_time
      ? nextOccurrenceDate(dayMeta.jsDay, String(r.end_time).slice(0, 5))
      : new Date(startDt.getTime() + 60 * 60 * 1000);
    if (endDt <= startDt) endDt.setTime(startDt.getTime() + 60 * 60 * 1000);

    lines.push(
      'BEGIN:VEVENT',
      `UID:routine-${r.routine_id}@academichub.local`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${formatUtcStamp(startDt)}`,
      `DTEND:${formatUtcStamp(endDt)}`,
      `RRULE:FREQ=WEEKLY;BYDAY=${dayMeta.byDay};COUNT=16`,
      `SUMMARY:${escapeIcs(`[${courseCode}] ${r.topic_label || 'Lecture'}`)}`,
      `LOCATION:${escapeIcs(`Room ${r.room_no}`)}`,
      `DESCRIPTION:${escapeIcs(`${courseCode} (${sectionName}) recurring weekly class.`)}`,
      'END:VEVENT',
    );
  }

  for (const a of assignments ?? []) {
    const due = new Date(a.due_at);
    const start = new Date(due.getTime() - 30 * 60 * 1000);
    lines.push(
      'BEGIN:VEVENT',
      `UID:assign-${a.assign_id}@academichub.local`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${formatUtcStamp(start)}`,
      `DTEND:${formatUtcStamp(due)}`,
      `SUMMARY:${escapeIcs(`[Due] ${courseCode}: ${a.title}`)}`,
      `DESCRIPTION:${escapeIcs(`Assignment deadline for ${courseCode} (${sectionName}).`)}`,
      'BEGIN:VALARM',
      'TRIGGER:-PT24H',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcs(`24h reminder: ${a.title}`)}`,
      'END:VALARM',
      'END:VEVENT',
    );
  }

  for (const p of polls ?? []) {
    const closes = new Date(p.closes_at);
    const start = new Date(closes.getTime() - 15 * 60 * 1000);
    lines.push(
      'BEGIN:VEVENT',
      `UID:poll-${p.poll_id}@academichub.local`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${formatUtcStamp(start)}`,
      `DTEND:${formatUtcStamp(closes)}`,
      `SUMMARY:${escapeIcs(`[Poll Closes] ${courseCode}: ${p.question}`)}`,
      'END:VEVENT',
    );
  }

  lines.push('END:VCALENDAR');
  const icsContent = `${lines.join('\r\n')}\r\n`;
  const safeFile = courseCode.replace(/[^a-zA-Z0-9_-]/g, '-');

  return new Response(icsContent, {
    status: 200,
    headers: {
      ...corsHeaders,
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': `attachment; filename="${safeFile}-calendar.ics"`,
    },
  });
});
