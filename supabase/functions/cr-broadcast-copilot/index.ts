// Single self-contained Supabase Edge Function: cr-broadcast-copilot
// Helps Teachers & Class Representatives (CR) transform rough shorthand notes
// into polished, structured classroom notices ready to publish in one click.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

async function callLLM(systemPrompt: string, userPrompt: string): Promise<string | null> {
  const provider = (Deno.env.get('LLM_PROVIDER') || '').trim().toLowerCase();
  const customKey = Deno.env.get('LLM_API_KEY')?.trim();
  const customBase = (Deno.env.get('LLM_BASE_URL') || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const customModel = (Deno.env.get('LLM_MODEL') || 'deepseek-v4.1-flash-uncen').trim();

  if (provider === 'openai_compatible' && customKey) {
    const res = await fetch(`${customBase}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${customKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: customModel,
        temperature: 0.35,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    if (res.ok) {
      const json = await res.json();
      const text = json?.choices?.[0]?.message?.content;
      if (typeof text === 'string' && text.trim()) return text.trim();
    }
  }

  const geminiKey = Deno.env.get('GEMINI_API_KEY')?.trim();
  if (geminiKey) {
    const model = (Deno.env.get('GEMINI_MODEL') || 'gemini-2.5-flash').trim();
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature: 0.35,
            responseMimeType: 'application/json',
          },
        }),
      },
    );
    if (res.ok) {
      const json = await res.json();
      const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (typeof text === 'string' && text.trim()) return text.trim();
    }
  }

  return null;
}

function buildDeterministicDraft(
  courseCode: string,
  sectionName: string,
  roughNotes: string,
  tone: 'formal' | 'urgent' | 'friendly',
) {
  const cleaned = roughNotes.trim().replace(/\s+/g, ' ');
  const isUrgent =
    tone === 'urgent' ||
    /\b(urgent|cancelled|shifted|moved|room change|tomorrow|asap|exam|deadline)\b/i.test(cleaned);
  const titlePrefix = isUrgent ? `[Urgent] ${courseCode}` : `${courseCode} Update`;
  const shortTopic = cleaned.length > 68 ? `${cleaned.slice(0, 65).trim()}...` : cleaned;
  const greeting =
    tone === 'formal'
      ? `Dear ${courseCode} (${sectionName}) students,`
      : tone === 'urgent'
        ? `Attention ${courseCode} (${sectionName}) students — immediate update:`
        : `Hi everyone in ${courseCode} (${sectionName}),`;

  return {
    title: `${titlePrefix}: ${shortTopic.charAt(0).toUpperCase()}${shortTopic.slice(1)}`,
    body: `${greeting}\n\n${cleaned.charAt(0).toUpperCase()}${cleaned.slice(1)}.\n\nPlease acknowledge this notice in Academic Hub once you have seen it so we can track section read coverage.`,
    isUrgent,
    actionItems: [
      'Review the updated schedule or instructions above.',
      'Mark this notice as read in Academic Hub.',
      'Reply in the AI Tutor or Muddiest Point board if you have follow-up questions.',
    ],
    fallback: true,
  };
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
    return jsonResponse({ error: 'Missing Supabase server configuration.' }, 500);
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!bearer) {
    return jsonResponse({ error: 'Authentication required.' }, 401);
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false },
  });

  const { data: userData } = await supabaseAdmin.auth.getUser(bearer);
  const uid = userData?.user?.id;
  if (!uid) {
    return jsonResponse({ error: 'Invalid session token.' }, 401);
  }

  let body: { classId?: string; roughNotes?: string; tone?: 'formal' | 'urgent' | 'friendly' };
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON payload.' }, 400);
  }

  const classId = body.classId?.trim();
  const roughNotes = body.roughNotes?.trim();
  const tone: 'formal' | 'urgent' | 'friendly' =
    body.tone === 'urgent' || body.tone === 'friendly' ? body.tone : 'formal';

  if (!classId || !roughNotes) {
    return jsonResponse({ error: 'classId and roughNotes are required.' }, 400);
  }

  const [{ data: member }, { data: classroom }] = await Promise.all([
    supabaseAdmin
      .from('class_members')
      .select('member_id, role, full_name')
      .eq('class_id', classId)
      .eq('auth_user_id', uid)
      .maybeSingle(),
    supabaseAdmin
      .from('classes')
      .select('course_code, section_name')
      .eq('class_id', classId)
      .maybeSingle(),
  ]);

  if (!member || (member.role !== 'teacher' && member.role !== 'monitor')) {
    return jsonResponse({ error: 'Only teachers or class representatives can use CR Broadcast Copilot.' }, 403);
  }

  const courseCode = classroom?.course_code ?? 'COURSE';
  const sectionName = classroom?.section_name ?? 'Section';

  const systemPrompt = `You are the CR Broadcast Copilot for a university classroom (${courseCode} - ${sectionName}).
Rewrite rough shorthand notes into a clear, crisp, student-ready classroom notice.
Return ONLY valid JSON with this exact schema:
{
  "title": "Concise notice title under 110 characters",
  "body": "Well-structured 2-3 paragraph notice body with clear date/time/room/action details",
  "isUrgent": boolean,
  "actionItems": ["short student action item 1", "short student action item 2"]
}`;

  const userPrompt = `Requested tone: ${tone}
Author role: ${member.role === 'teacher' ? 'Teacher' : 'Class Representative (CR)'}
Rough shorthand notes:
${roughNotes}`;

  const raw = await callLLM(systemPrompt, userPrompt);
  if (raw) {
    try {
      const jsonText = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(jsonText);
      if (typeof parsed?.title === 'string' && typeof parsed?.body === 'string') {
        return jsonResponse({
          title: parsed.title.slice(0, 175),
          body: parsed.body,
          isUrgent: Boolean(parsed.isUrgent ?? tone === 'urgent'),
          actionItems: Array.isArray(parsed.actionItems)
            ? parsed.actionItems.filter((x: unknown) => typeof x === 'string').slice(0, 5)
            : [],
          fallback: false,
        });
      }
    } catch {
      // Fall through to deterministic draft
    }
  }

  return jsonResponse(buildDeterministicDraft(courseCode, sectionName, roughNotes, tone));
});
