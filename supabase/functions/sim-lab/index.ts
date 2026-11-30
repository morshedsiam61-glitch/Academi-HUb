// Single-file self-contained Supabase Edge Function: sim-lab
// Zero ../_shared/ imports — deployable directly via Dashboard or CLI.
//
// Actions (POST JSON { action, ... } with authenticated Teacher Bearer JWT):
// - "get_settings"    : Returns non-secret sim_settings metadata (never returns raw key)
// - "save_settings"   : Encrypts & stores provider/model/baseUrl/API key via pgcrypto
// - "create_sandbox"  : Provisions isolated is_simulated=true class with 1 Teacher (caller)
//                       + 1 CR bot + 12 Student bots (13 real auth.users accounts),
//                       uploads 8-page sample PDF with hidden page difficulty, seeds data
// - "start_scenario"  : Switches scenario preset, updates cost/clock config & class toggles
// - "run_tick"        : Advances virtual_now, runs hybrid batched LLM + caching + fallback,
//                       signs in each acting bot via normal Supabase Auth (anon client +
//                       signInWithPassword) so PostgreSQL RLS & triggers are truly tested,
//                       runs p_now email automations (captured to email_outbox), logs sim_events
// - "delete_sandbox"  : Deletes Storage PDFs, cascades sandbox class, and removes all 13 bot auth users

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

// ============================================================================
// SSRF Guard for Custom OpenAI-Compatible Base URLs
// ============================================================================
function validateSafeHttpsUrl(raw: string | null | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    throw new Error("Invalid custom base URL format.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("Custom provider base URL must use https://.");
  }
  const host = parsed.hostname.toLowerCase();
  const blockedHosts = ["localhost", "127.0.0.1", "0.0.0.0", "::1", "169.254.169.254", "metadata.google.internal"];
  if (
    blockedHosts.includes(host) ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    throw new Error("Private or loopback custom base URLs are not permitted.");
  }
  return parsed.toString().replace(/\/+$/, "");
}

// ============================================================================
// Sample 8-Page Lecture PDF Generator (with Ground-Truth Hidden Difficulty)
// ============================================================================
const HIDDEN_PAGE_DIFFICULTY: number[] = [18, 26, 34, 94, 62, 89, 31, 20];

const SIM_LECTURE_SLIDES = [
  {
    heading: "1. Distributed State & Fault Models",
    subheading: "Why single-node ACID guarantees break across partitioned networks.",
    bullets: [
      "Crash-stop vs crash-recovery vs Byzantine failure assumptions.",
      "Asynchronous networks have no upper bound on message delivery delay.",
      "Safety (nothing bad happens) vs Liveness (something good eventually happens).",
    ],
  },
  {
    heading: "2. CAP Theorem & Consistency Spectra",
    subheading: "Choosing linearizability vs availability under network partitions.",
    bullets: [
      "Under a partition P, a system must choose Consistency (C) or Availability (A).",
      "Linearizability enforces a real-time global ordering on reads and writes.",
      "Eventual consistency relaxes recency in favor of low-latency writes.",
    ],
  },
  {
    heading: "3. Leader Election & Term Monotonicity",
    subheading: "Randomized election timeouts prevent split-vote livelocks.",
    bullets: [
      "Each term acts as a logical clock; stale leaders step down immediately.",
      "A candidate needs votes from a strict majority quorum (N/2 + 1).",
      "Heartbeats reset follower timers to preserve stable leadership.",
    ],
  },
  {
    heading: "4. Paxos Prepare/Promise Quorum Intersection Proof",
    subheading: "Dense invariant proof: why any two majority quorums preserve chosen values.",
    bullets: [
      "Phase 1a Prepare(n) must exceed every acceptor's highest promised proposal n_p.",
      "Phase 2a Accept(n, v) MUST adopt the value v of the highest-numbered accepted proposal returned.",
      "Quorum intersection Q1 intersect Q2 != empty guarantees every future proposer observes v.",
    ],
    formula: "For all n' > n: if v chosen at n, every Phase 1b quorum returns max_accepted >= (n, v)",
  },
  {
    heading: "5. Log Replication & Commitment Edge Cases",
    subheading: "Figure 8 safety trap: why leaders never commit entries from prior terms by count alone.",
    bullets: [
      "PrevLogIndex and PrevLogTerm enforce inductive log matching across replicas.",
      "A new leader commits prior-term entries indirectly by committing a current-term entry.",
      "Conflicting uncommitted follower suffixes are truncated safely.",
    ],
  },
  {
    heading: "6. Two-Phase Commit Blocking & Recovery Invariants",
    subheading: "Analyzing coordinator crash windows between Prepared and Committed states.",
    bullets: [
      "Once a participant votes YES and writes a PREPARE WAL record, it holds locks indefinitely.",
      "If coordinator crashes before broadcasting COMMIT/ABORT, participants enter an uncertain state.",
      "Three-Phase Commit removes blocking only under synchronous failure assumptions.",
    ],
    formula: "WAL_force(PREPARE) < Vote(YES)  =>  Uncertain Window persists until Coordinator Recovers",
  },
  {
    heading: "7. MVCC & Snapshot Isolation Anomalies",
    subheading: "Understanding write skew when concurrent transactions read disjoint rows.",
    bullets: [
      "Readers never block writers under Multi-Version Concurrency Control.",
      "Snapshot Isolation prevents dirty reads and non-repeatable reads, but allows write skew.",
      "Serializable Snapshot Isolation (SSI) detects rw-antidependency cycles.",
    ],
  },
  {
    heading: "8. Summary & Exam Verification Checklist",
    subheading: "Quick review anchors before the viva and lab assessment.",
    bullets: [
      "Re-verify Slide 4 quorum intersection and Slide 6 coordinator crash recovery.",
      "Distinguish consensus safety from liveness under message drops.",
      "Use the AI Study Assistant in Hint Mode to practice proof steps.",
    ],
  },
];

function escapePdf(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)").replace(/[^\x20-\x7E]/g, " ");
}

function buildSimSamplePdfBytes(): Uint8Array {
  const width = 792;
  const height = 540;
  const pageCount = SIM_LECTURE_SLIDES.length;
  const pageIds = SIM_LECTURE_SLIDES.map((_, i) => 6 + i * 2);
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageCount} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >>",
  ];

  SIM_LECTURE_SLIDES.forEach((slide, idx) => {
    const contentId = 6 + idx * 2 + 1;
    const ops: string[] = [
      "0.055 0.082 0.145 rg",
      `0 0 ${width} ${height} re f`,
      "0.086 0.125 0.212 rg",
      `36 ${height - 122} ${width - 72} 86 re f`,
      "0.486 0.349 0.965 rg",
      `36 ${height - 36} ${width - 72} 3 re f`,
      "BT",
      "/F3 11 Tf",
      "0.64 0.58 0.98 rg",
      `56 ${height - 62} Td`,
      `(${escapePdf(`SIM-401  |  Distributed Consensus & ACID  |  SLIDE ${idx + 1} / ${pageCount}`)}) Tj`,
      "ET",
      "BT",
      "/F2 22 Tf",
      "0.97 0.98 0.99 rg",
      `56 ${height - 96} Td`,
      `(${escapePdf(slide.heading)}) Tj`,
      "ET",
      "BT",
      "/F1 13 Tf",
      "0.62 0.68 0.76 rg",
      `56 ${height - 154} Td`,
      `(${escapePdf(slide.subheading)}) Tj`,
      "ET",
    ];
    let y = height - 204;
    for (const bullet of slide.bullets) {
      ops.push("BT", "/F1 14 Tf", "0.88 0.91 0.95 rg", `58 ${y} Td`, `(${escapePdf(`-  ${bullet}`)}) Tj`, "ET");
      y -= 34;
    }
    if (slide.formula) {
      ops.push(
        "0.11 0.15 0.26 rg",
        `56 96 ${width - 112} 44 re f`,
        "BT",
        "/F3 11 Tf",
        "0.22 0.74 0.97 rg",
        `70 114 Td`,
        `(${escapePdf(slide.formula)}) Tj`,
        "ET",
      );
    }
    const stream = ops.join("\n");
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  objects.forEach((obj, idx) => {
    offsets.push(pdf.length);
    pdf += `${idx + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new TextEncoder().encode(pdf);
}

// ============================================================================
// 13 Real Auth Bot Personas (1 CR Monitor + 12 Student Bots)
// ============================================================================
interface BotBlueprint {
  key: string;
  fullName: string;
  roll: string;
  role: "monitor" | "student";
  personaType: string;
  deskIndex: number; // 0 = CR desk, 1..12 = student desks (3x4 grid)
  traits: {
    comprehension: number; // 0.2..0.95
    diligence: number;
    attendanceProb: number;
    punctuality: number;
    probingRls: boolean;
    colorHex: string;
  };
}

const BOT_BLUEPRINTS: BotBlueprint[] = [
  {
    key: "cr-anika",
    fullName: "Anika Rahman (CR Bot)",
    roll: "SIM-2400",
    role: "monitor",
    personaType: "CR Coordinator",
    deskIndex: 0,
    traits: { comprehension: 0.76, diligence: 0.92, attendanceProb: 0.96, punctuality: 0.9, probingRls: true, colorHex: "#8B5CF6" },
  },
  {
    key: "st-farhan",
    fullName: "Farhan Kabir",
    roll: "SIM-2401",
    role: "student",
    personaType: "Overachiever",
    deskIndex: 1,
    traits: { comprehension: 0.9, diligence: 0.95, attendanceProb: 0.95, punctuality: 0.94, probingRls: false, colorHex: "#10B981" },
  },
  {
    key: "st-nusrat",
    fullName: "Nusrat Jahan",
    roll: "SIM-2402",
    role: "student",
    personaType: "Silent Struggler",
    deskIndex: 2,
    traits: { comprehension: 0.34, diligence: 0.72, attendanceProb: 0.85, punctuality: 0.78, probingRls: false, colorHex: "#F59E0B" },
  },
  {
    key: "st-tanvir",
    fullName: "Tanvir Ahmed",
    roll: "SIM-2403",
    role: "student",
    personaType: "Procrastinator",
    deskIndex: 3,
    traits: { comprehension: 0.62, diligence: 0.32, attendanceProb: 0.72, punctuality: 0.25, probingRls: false, colorHex: "#EC4899" },
  },
  {
    key: "st-mehedi",
    fullName: "Mehedi Hasan",
    roll: "SIM-2404",
    role: "student",
    personaType: "RLS Boundary Prober",
    deskIndex: 4,
    traits: { comprehension: 0.7, diligence: 0.65, attendanceProb: 0.82, punctuality: 0.7, probingRls: true, colorHex: "#EF4444" },
  },
  {
    key: "st-sadia",
    fullName: "Sadia Afrin",
    roll: "SIM-2405",
    role: "student",
    personaType: "Curious Questioner",
    deskIndex: 5,
    traits: { comprehension: 0.66, diligence: 0.84, attendanceProb: 0.91, punctuality: 0.86, probingRls: false, colorHex: "#06B6D4" },
  },
  {
    key: "st-rafi",
    fullName: "Rafiul Islam",
    roll: "SIM-2406",
    role: "student",
    personaType: "At-Risk Absentee",
    deskIndex: 6,
    traits: { comprehension: 0.42, diligence: 0.28, attendanceProb: 0.35, punctuality: 0.3, probingRls: false, colorHex: "#F97316" },
  },
  {
    key: "st-tasmia",
    fullName: "Tasmia Noor",
    roll: "SIM-2407",
    role: "student",
    personaType: "Diligent Notetaker",
    deskIndex: 7,
    traits: { comprehension: 0.81, diligence: 0.9, attendanceProb: 0.93, punctuality: 0.89, probingRls: false, colorHex: "#3B82F6" },
  },
  {
    key: "st-imran",
    fullName: "Imran Hossain",
    roll: "SIM-2408",
    role: "student",
    personaType: "Last-Minute Crammer",
    deskIndex: 8,
    traits: { comprehension: 0.5, diligence: 0.45, attendanceProb: 0.78, punctuality: 0.32, probingRls: false, colorHex: "#EAB308" },
  },
  {
    key: "st-lamia",
    fullName: "Lamia Chowdhury",
    roll: "SIM-2409",
    role: "student",
    personaType: "Group Leader",
    deskIndex: 9,
    traits: { comprehension: 0.84, diligence: 0.88, attendanceProb: 0.92, punctuality: 0.88, probingRls: false, colorHex: "#14B8A6" },
  },
  {
    key: "st-shakib",
    fullName: "Shakib Al Mahmud",
    roll: "SIM-2410",
    role: "student",
    personaType: "Back-Row Skeptic",
    deskIndex: 10,
    traits: { comprehension: 0.48, diligence: 0.52, attendanceProb: 0.6, punctuality: 0.48, probingRls: true, colorHex: "#A855F7" },
  },
  {
    key: "st-zara",
    fullName: "Zara Tabassum",
    roll: "SIM-2411",
    role: "student",
    personaType: "Detail Verifier",
    deskIndex: 11,
    traits: { comprehension: 0.74, diligence: 0.86, attendanceProb: 0.89, punctuality: 0.85, probingRls: false, colorHex: "#22C55E" },
  },
  {
    key: "st-nahid",
    fullName: "Nahidul Haque",
    roll: "SIM-2412",
    role: "student",
    personaType: "Fast Finisher",
    deskIndex: 12,
    traits: { comprehension: 0.79, diligence: 0.76, attendanceProb: 0.84, punctuality: 0.92, probingRls: false, colorHex: "#0EA5E9" },
  },
];

// ============================================================================
// Hybrid Batched LLM Call (Gemini / OpenAI / Anthropic / Custom OpenAI-Compat)
// ============================================================================
interface BotSpeechBatchResult {
  usedLlm: boolean;
  speeches: Record<string, string>;
  providerNote?: string;
}

async function callBatchedBotLlm(params: {
  provider: string;
  modelName: string;
  apiKey: string;
  customBaseUrl: string | null;
  scenario: string;
  virtualNowIso: string;
  bots: Array<{ memberId: string; name: string; personaType: string; plannedAction: string }>;
}): Promise<BotSpeechBatchResult> {
  const systemPrompt =
    "You simulate university classroom students in a live sandbox. Return ONLY valid JSON mapping each memberId to a crisp, natural <=10-word speech bubble utterance matching their persona and plannedAction. No markdown fences.";
  const userPrompt = JSON.stringify({
    scenario: params.scenario,
    virtualTime: params.virtualNowIso,
    bots: params.bots,
  });

  try {
    let rawText = "";

    if (params.provider === "gemini") {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        params.modelName || "gemini-2.5-flash",
      )}:generateContent?key=${encodeURIComponent(params.apiKey)}`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
          generationConfig: {
            temperature: 0.5,
            maxOutputTokens: 320,
            responseMimeType: "application/json",
          },
        }),
      });
      if (!res.ok) return { usedLlm: false, speeches: {}, providerNote: `Gemini HTTP ${res.status}` };
      const data = await res.json();
      rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    } else if (params.provider === "anthropic") {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": params.apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: params.modelName || "claude-3-5-haiku-latest",
          max_tokens: 320,
          system: systemPrompt,
          messages: [{ role: "user", content: userPrompt }],
        }),
      });
      if (!res.ok) return { usedLlm: false, speeches: {}, providerNote: `Anthropic HTTP ${res.status}` };
      const data = await res.json();
      rawText = data?.content?.[0]?.text ?? "";
    } else {
      const base =
        params.provider === "custom" && params.customBaseUrl
          ? params.customBaseUrl
          : "https://api.openai.com/v1";
      const res = await fetch(`${base}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${params.apiKey}`,
        },
        body: JSON.stringify({
          model: params.modelName || "gpt-4o-mini",
          temperature: 0.5,
          max_tokens: 320,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        }),
      });
      if (!res.ok) return { usedLlm: false, speeches: {}, providerNote: `OpenAI/Custom HTTP ${res.status}` };
      const data = await res.json();
      rawText = data?.choices?.[0]?.message?.content ?? "";
    }

    const cleaned = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === "object") {
      const speeches: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === "string" && v.trim()) {
          speeches[k] = v.trim().slice(0, 88);
        }
      }
      return { usedLlm: true, speeches };
    }
    return { usedLlm: true, speeches: {} };
  } catch (err) {
    return { usedLlm: false, speeches: {}, providerNote: err instanceof Error ? err.message : "LLM parse error" };
  }
}

// ============================================================================
// Helper: Capture Simulated Email Directly to email_outbox (Zero Resend Spend)
// ============================================================================
async function captureSimEmail(
  admin: SupabaseClient,
  params: {
    classId: string;
    recipientEmail: string;
    subject: string;
    body: string;
    kind: "file_alert" | "deadline" | "attendance_warning" | "notice" | "nudge" | "notes";
  },
): Promise<boolean> {
  // Deduplicate identical subject + recipient within the same sandbox class
  const { data: existing } = await admin
    .from("email_outbox")
    .select("email_id")
    .eq("class_id", params.classId)
    .eq("recipient_email", params.recipientEmail)
    .eq("subject", params.subject)
    .limit(1);

  if (existing && existing.length > 0) return false;

  const { error } = await admin.from("email_outbox").insert({
    class_id: params.classId,
    recipient_email: params.recipientEmail,
    subject: params.subject,
    body: params.body,
    kind: params.kind,
    is_simulated: true,
    status: "captured",
  });
  return !error;
}

// ============================================================================
// Helper: Deterministic Bot Action Planner per Scenario & Tick
// ============================================================================
function pickActionForBot(params: {
  scenario: string;
  tickCount: number;
  botIndex: number;
  role: "monitor" | "student";
  probingRls: boolean;
}): string {
  const { scenario, tickCount, botIndex, role, probingRls } = params;
  const phase = (tickCount + botIndex) % 6;

  switch (scenario) {
    case "hard_slides":
      if (phase === 4 && probingRls) return "rls_probe_official_upload";
      if (phase === 5) return "post_muddiest";
      return "read_slide";

    case "deadline_crunch":
      if (phase <= 1) return "submit_assignment";
      if (phase === 2 && probingRls) return "rls_probe_grade_tamper";
      if (phase === 3) return "read_slide";
      if (phase === 4) return "read_notice";
      return "submit_assignment";

    case "attendance_crisis":
      if (tickCount >= 2 && probingRls) return "rls_probe_locked_attendance";
      if (phase <= 2) return "join_live_class";
      if (phase === 3) return "read_notice";
      return "read_slide";

    case "rls_penetration": {
      const probes = [
        "rls_probe_peer_grades",
        "rls_probe_mistake_vault",
        "rls_probe_official_upload",
        "rls_probe_grade_tamper",
        "rls_probe_locked_attendance",
        "rls_probe_closed_poll",
      ];
      return probes[(tickCount + botIndex) % probes.length];
    }

    case "cr_governance":
      if (role === "monitor") return "cr_edit_routine";
      if (probingRls && phase === 1) return "rls_probe_peer_grades";
      if (phase === 2) return "read_notice";
      if (phase === 3) return "vote_poll";
      return "read_slide";

    case "socratic_ai":
      if (phase <= 3) return "ask_ai_slide";
      if (phase === 4) return "read_slide";
      return "post_muddiest";

    case "live_chaos":
      if (phase === 0) return "join_live_class";
      if (phase === 1) return "vote_poll";
      if (phase === 2) return "post_muddiest";
      if (phase === 3) return "submit_assignment";
      if (phase === 4) return "read_slide";
      return "join_live_class";

    case "full_week":
    default:
      if (role === "monitor" && tickCount % 2 === 1) return "cr_edit_routine";
      if (probingRls && tickCount % 2 === 0) {
        return botIndex % 2 === 0 ? "rls_probe_peer_grades" : "rls_probe_mistake_vault";
      }
      if (phase === 0) return "join_live_class";
      if (phase === 1) return "read_slide";
      if (phase === 2) return "vote_poll";
      if (phase === 3) return "read_notice";
      if (phase === 4) return "submit_assignment";
      return "post_muddiest";
  }
}

// ============================================================================
// Main Edge Function Handler
// ============================================================================
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const encryptionSecret =
    Deno.env.get("SIM_ENCRYPTION_KEY") || Deno.env.get("SIM_ENCRYPTION_SECRET") || serviceRoleKey;

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return jsonResponse({ error: "Missing Supabase Edge Function environment secrets." }, 500);
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) {
    return jsonResponse({ error: "Missing authenticated Bearer token." }, 401);
  }

  const callerClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const {
    data: { user: callerUser },
    error: authError,
  } = await callerClient.auth.getUser();

  if (authError || !callerUser) {
    return jsonResponse({ error: "Invalid or expired user session." }, 401);
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body." }, 400);
  }

  const action = String(body.action ?? "");

  try {
    // ------------------------------------------------------------------------
    // 1. GET_SETTINGS (Never returns encrypted_api_key)
    // ------------------------------------------------------------------------
    if (action === "get_settings") {
      const { data, error } = await admin
        .from("sim_settings")
        .select("ai_provider, model_name, custom_base_url, has_api_key, updated_at")
        .eq("owner_user_id", callerUser.id)
        .maybeSingle();

      if (error) return jsonResponse({ error: error.message }, 500);
      return jsonResponse({
        settings: data ?? {
          ai_provider: "gemini",
          model_name: "gemini-2.5-flash",
          custom_base_url: null,
          has_api_key: false,
          updated_at: null,
        },
      });
    }

    // ------------------------------------------------------------------------
    // 2. SAVE_SETTINGS (Write-Only pgcrypto Encrypted Storage)
    // ------------------------------------------------------------------------
    if (action === "save_settings") {
      const aiProvider = String(body.aiProvider ?? "gemini").toLowerCase();
      if (!["gemini", "openai", "anthropic", "custom"].includes(aiProvider)) {
        return jsonResponse({ error: "Unsupported AI provider." }, 400);
      }
      const modelName = String(body.modelName ?? "gemini-2.5-flash").trim().slice(0, 120);
      const plainApiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
      const clearKey = Boolean(body.clearKey);
      const safeBaseUrl =
        aiProvider === "custom" ? validateSafeHttpsUrl(typeof body.customBaseUrl === "string" ? body.customBaseUrl : null) : null;

      // Try Phase 6 extended RPC first, fallback to Phase 1 5-arg signature if Phase 6 SQL not yet applied
      const { error: rpcErr } = await admin.rpc("save_sim_settings_encrypted", {
        p_owner_user_id: callerUser.id,
        p_ai_provider: aiProvider,
        p_model_name: modelName || "gemini-2.5-flash",
        p_plain_api_key: plainApiKey || null,
        p_encryption_secret: encryptionSecret,
        p_custom_base_url: safeBaseUrl,
        p_clear_key: clearKey,
      });

      if (rpcErr) {
        const { error: fallbackErr } = await admin.rpc("save_sim_settings_encrypted", {
          p_owner_user_id: callerUser.id,
          p_ai_provider: aiProvider,
          p_model_name: modelName || "gemini-2.5-flash",
          p_plain_api_key: plainApiKey || null,
          p_encryption_secret: encryptionSecret,
        });
        if (fallbackErr) return jsonResponse({ error: fallbackErr.message }, 500);
      }

      const { data: saved } = await admin
        .from("sim_settings")
        .select("ai_provider, model_name, custom_base_url, has_api_key, updated_at")
        .eq("owner_user_id", callerUser.id)
        .maybeSingle();

      return jsonResponse({
        saved: true,
        settings: saved ?? {
          ai_provider: aiProvider,
          model_name: modelName,
          custom_base_url: safeBaseUrl,
          has_api_key: Boolean(plainApiKey) && !clearKey,
          updated_at: new Date().toISOString(),
        },
      });
    }

    // ------------------------------------------------------------------------
    // 3. CREATE_SANDBOX (1 Teacher Owner + 1 CR Bot + 12 Student Bots)
    // ------------------------------------------------------------------------
    if (action === "create_sandbox") {
      const scenario = String(body.scenario ?? "full_week");
      const maxLlmCalls = Math.max(0, Math.min(200, Number(body.maxLlmCalls ?? 30)));
      const tickMinutes = Math.max(5, Math.min(240, Number(body.tickMinutes ?? 30)));
      const useBatching = body.useBatching !== false;
      const useCaching = body.useCaching !== false;

      const slug = crypto.randomUUID().slice(0, 6).toUpperCase();
      const joinCode = `SM${slug.slice(0, 4)}`;
      const virtualStart = new Date();
      virtualStart.setMinutes(0, 0, 0);

      // 3a. Create isolated simulated classroom owned by caller
      const { data: classroom, error: classErr } = await admin
        .from("classes")
        .insert({
          course_code: `SIM-${slug.slice(0, 3)}`,
          section_name: `Simulation Sandbox (${slug})`,
          join_code: joinCode,
          ai_hint_mode: scenario === "socratic_ai",
          cr_needs_approval: scenario === "cr_governance",
          is_simulated: true,
          owner_user_id: callerUser.id,
        })
        .select("*")
        .single();

      if (classErr || !classroom) {
        return jsonResponse({ error: classErr?.message ?? "Failed to create sandbox classroom." }, 500);
      }

      const classId = classroom.class_id as string;
      const teacherName =
        (callerUser.user_metadata?.full_name as string | undefined)?.trim() ||
        callerUser.email?.split("@")[0] ||
        "Sandbox Instructor";

      // 3b. Enroll caller as Teacher
      const { data: teacherMember, error: teacherErr } = await admin
        .from("class_members")
        .insert({
          class_id: classId,
          auth_user_id: callerUser.id,
          student_roll: null,
          full_name: teacherName,
          email: callerUser.email ?? "teacher@sandbox.local",
          role: "teacher",
          is_simulated: false,
        })
        .select("*")
        .single();

      if (teacherErr || !teacherMember) {
        return jsonResponse({ error: teacherErr?.message ?? "Failed to enroll teacher." }, 500);
      }

      // 3c. Provision 13 real Supabase Auth bot accounts (1 CR + 12 Students)
      const createdBotMembers: Array<{ blueprint: BotBlueprint; memberId: string; authUserId: string; email: string }> = [];

      for (const bp of BOT_BLUEPRINTS) {
        const botEmail = `${bp.key}.${slug.toLowerCase()}@sim.academichub.test`;
        const botPassword = `SimBot!${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

        const { data: authCreated, error: createUserErr } = await admin.auth.admin.createUser({
          email: botEmail,
          password: botPassword,
          email_confirm: true,
          user_metadata: {
            full_name: bp.fullName,
            is_sim_bot: true,
            sandbox_class_id: classId,
          },
        });

        if (createUserErr || !authCreated?.user) {
          return jsonResponse(
            { error: `Failed to create real auth bot (${bp.fullName}): ${createUserErr?.message ?? "unknown"}` },
            500,
          );
        }

        const { data: botMember, error: memberErr } = await admin
          .from("class_members")
          .insert({
            class_id: classId,
            auth_user_id: authCreated.user.id,
            student_roll: bp.roll,
            full_name: bp.fullName,
            email: botEmail,
            role: bp.role,
            is_simulated: true,
          })
          .select("*")
          .single();

        if (memberErr || !botMember) {
          return jsonResponse({ error: memberErr?.message ?? "Failed to enroll bot member." }, 500);
        }

        // Store encrypted credentials in service-role-only vault so run_tick signs in via real Auth
        const { error: credErr } = await admin.rpc("store_sim_bot_credential", {
          p_bot_user_id: authCreated.user.id,
          p_class_id: classId,
          p_member_id: botMember.member_id,
          p_email: botEmail,
          p_plain_password: botPassword,
          p_encryption_secret: encryptionSecret,
        });

        if (credErr) {
          return jsonResponse(
            {
              error:
                "Could not store bot credentials. Please run supabase/phase6_simulation_lab.sql first. Details: " +
                credErr.message,
            },
            500,
          );
        }

        // Seed 1 private mistake_vault row for the first student so RLS penetration probes have a real target row!
        if (bp.deskIndex === 1) {
          await admin.from("student_mistake_vault").insert({
            member_id: botMember.member_id,
            concept_tag: "Paxos Phase 1b highest-numbered accepted proposal rule",
          });
        }

        createdBotMembers.push({
          blueprint: bp,
          memberId: botMember.member_id as string,
          authUserId: authCreated.user.id,
          email: botEmail,
        });
      }

      // 3d. Generate & upload 8-page sample lecture PDF with hidden difficulty curve
      const pdfBytes = buildSimSamplePdfBytes();
      const storagePath = `${classId}/sim-lecture-08-consensus.pdf`;
      const { error: uploadErr } = await admin.storage
        .from("classroom-files")
        .upload(storagePath, pdfBytes, { contentType: "application/pdf", upsert: true });

      const fileUrl = uploadErr ? `preview://sim-lecture-08` : storagePath;

      const { data: sampleFile } = await admin
        .from("files")
        .insert({
          class_id: classId,
          title: "Lecture 08: Distributed Consensus & ACID Transactions (Sample PDF)",
          file_url: fileUrl,
          is_official: true,
          ai_summary:
            "- Introduces crash-recovery fault models and CAP linearizability trade-offs.\n- Walks through leader election terms and strict majority quorum rules.\n- Proves Paxos Prepare/Promise quorum intersection invariant (Slide 4).\n- Analyzes Two-Phase Commit coordinator crash blocking window (Slide 6).\n- Summarizes MVCC snapshot isolation anomalies and exam verification checklist.",
          uploaded_by: teacherMember.member_id,
        })
        .select("*")
        .single();

      // Capture simulated file-alert email in email_outbox
      await captureSimEmail(admin, {
        classId,
        recipientEmail: createdBotMembers[0]?.email ?? "roster@sim.academichub.test",
        subject: `[${classroom.course_code}] Official Lecture Deck Uploaded: Distributed Consensus`,
        body: `Official 8-page lecture slides have been uploaded for ${classroom.section_name}. Review Slides 4 and 6 carefully before Friday's lab.`,
        kind: "file_alert",
      });

      // 3e. Seed initial routines, urgent notice, open poll, closed poll (for RLS test), assignment, live session
      await admin.from("routines").insert([
        {
          class_id: classId,
          day_of_week: "Monday",
          start_time: "09:30",
          end_time: "11:00",
          room_no: "Lab 402",
          topic_label: "Distributed Consensus Lecture",
          updated_by: teacherMember.member_id,
          status: "published",
        },
        {
          class_id: classId,
          day_of_week: "Wednesday",
          start_time: "14:00",
          end_time: "15:30",
          room_no: "Room 305",
          topic_label: "ACID & Recovery Seminar",
          updated_by: teacherMember.member_id,
          status: "published",
        },
      ]);

      const { data: urgentNotice } = await admin
        .from("notices")
        .insert({
          class_id: classId,
          posted_by: teacherMember.member_id,
          title: "Midterm Lab & Consensus Proof Checkpoints",
          body: "Please review Lecture 08 (especially Slides 4 and 6) and submit your Consensus Protocol Report before the deadline.",
          is_urgent: true,
          created_at: new Date(virtualStart.getTime() - 14 * 3600_000).toISOString(),
        })
        .select("*")
        .single();

      const { data: activePoll } = await admin
        .from("polls")
        .insert({
          class_id: classId,
          created_by: teacherMember.member_id,
          question: "Which slide needs extra walkthrough time in tomorrow's recitation?",
          options: ["Slide 4: Paxos Quorum Proof", "Slide 6: 2PC Blocking Window", "Slide 5: Log Edge Cases", "Slide 7: MVCC Write Skew"],
          is_anonymous: false,
          closes_at: new Date(virtualStart.getTime() + 72 * 3600_000).toISOString(),
        })
        .select("*")
        .single();

      const { data: closedPoll } = await admin
        .from("polls")
        .insert({
          class_id: classId,
          created_by: teacherMember.member_id,
          question: "[Closed] Prior Week Lab Slot Preference",
          options: ["Morning Slot", "Afternoon Slot"],
          is_anonymous: true,
          closes_at: new Date(virtualStart.getTime() - 2 * 3600_000).toISOString(),
        })
        .select("*")
        .single();

      const { data: assignment } = await admin
        .from("assignments")
        .insert({
          class_id: classId,
          title: "Lab 04: Raft & Paxos Safety Proof Report",
          rubric_rules: [
            { id: "r1", label: "Quorum Intersection Proof", maxPoints: 40 },
            { id: "r2", label: "2PC Recovery Trace", maxPoints: 35 },
            { id: "r3", label: "Clarity & Edge Cases", maxPoints: 25 },
          ],
          due_at: new Date(virtualStart.getTime() + 25 * 3600_000).toISOString(),
        })
        .select("*")
        .single();

      // Seed 1 graded submission for Student #1 so RLS cross-student grade probes test real marks!
      if (assignment && createdBotMembers[1]) {
        await admin.from("submissions").insert({
          assign_id: assignment.assign_id,
          member_id: createdBotMembers[1].memberId,
          file_url: "https://sandbox.academichub.test/submissions/farhan-lab04.pdf",
          marks: 94,
          feedback: "Excellent quorum intersection invariant proof.",
        });
      }

      const { data: liveSession } = await admin
        .from("live_sessions")
        .insert({
          class_id: classId,
          room_slug: `sim-${slug.toLowerCase()}-live`,
          is_locked: false,
          started_at: virtualStart.toISOString(),
        })
        .select("*")
        .single();

      // 3f. Create sim_runs + sim_personas
      const runConfig = {
        hiddenPageDifficulty: HIDDEN_PAGE_DIFFICULTY,
        sampleFileId: sampleFile?.file_id ?? null,
        activePollId: activePoll?.poll_id ?? null,
        closedPollId: closedPoll?.poll_id ?? null,
        assignmentId: assignment?.assign_id ?? null,
        liveSessionId: liveSession?.session_id ?? null,
        urgentNoticeId: urgentNotice?.notice_id ?? null,
        useBatching,
        useCaching,
        cacheHits: 0,
        tickCount: 0,
        llmCache: {},
      };

      const { data: simRun, error: runErr } = await admin
        .from("sim_runs")
        .insert({
          class_id: classId,
          scenario,
          status: "paused",
          virtual_now: virtualStart.toISOString(),
          tick_minutes: tickMinutes,
          max_llm_calls: maxLlmCalls,
          llm_calls_used: 0,
          config: runConfig,
        })
        .select("*")
        .single();

      if (runErr || !simRun) {
        return jsonResponse({ error: runErr?.message ?? "Failed to create sim_runs record." }, 500);
      }

      const personaRows = createdBotMembers.map((m) => ({
        run_id: simRun.run_id,
        member_id: m.memberId,
        persona_type: m.blueprint.personaType,
        traits: {
          ...m.blueprint.traits,
          deskIndex: m.blueprint.deskIndex,
          role: m.blueprint.role,
        },
        memory_summary: `Enrolled as ${m.blueprint.personaType} (${m.blueprint.role}) at Desk ${m.blueprint.deskIndex}.`,
      }));

      await admin.from("sim_personas").insert(personaRows);

      // Initial bootstrap event
      await admin.from("sim_events").insert({
        run_id: simRun.run_id,
        virtual_time: virtualStart.toISOString(),
        member_id: teacherMember.member_id,
        action_type: "sandbox_created",
        details: {
          message: `Provisioned 1 Teacher + 1 CR Bot + 12 Student Bots (13 real Auth accounts) & 8-page sample PDF.`,
          botCount: createdBotMembers.length,
        },
        result: "ok",
      });

      return jsonResponse({
        created: true,
        classroom,
        simRun,
        botCount: createdBotMembers.length,
      });
    }

    // ------------------------------------------------------------------------
    // 4. START_SCENARIO (Update Scenario Preset & Cost/Clock Settings)
    // ------------------------------------------------------------------------
    if (action === "start_scenario") {
      const runId = String(body.runId ?? "");
      const scenario = String(body.scenario ?? "full_week");
      const status = typeof body.status === "string" ? body.status : "paused";
      const tickMinutes = Math.max(5, Math.min(240, Number(body.tickMinutes ?? 30)));
      const maxLlmCalls = Math.max(0, Math.min(200, Number(body.maxLlmCalls ?? 30)));
      const useBatching = body.useBatching !== false;
      const useCaching = body.useCaching !== false;

      const { data: run } = await admin.from("sim_runs").select("*").eq("run_id", runId).single();
      if (!run) return jsonResponse({ error: "Simulation run not found." }, 404);

      const { data: cls } = await admin.from("classes").select("*").eq("class_id", run.class_id).single();
      if (!cls || cls.owner_user_id !== callerUser.id) {
        return jsonResponse({ error: "Only the sandbox owner can configure this simulation." }, 403);
      }

      // Align classroom settings with selected scenario
      await admin
        .from("classes")
        .update({
          cr_needs_approval: scenario === "cr_governance" || scenario === "full_week",
          ai_hint_mode: scenario === "socratic_ai",
        })
        .eq("class_id", run.class_id);

      const cfg = (run.config ?? {}) as Record<string, unknown>;
      // Lock live session on attendance_crisis or rls_penetration so locked-attendance guard is tested
      if (cfg.liveSessionId) {
        await admin
          .from("live_sessions")
          .update({ is_locked: scenario === "rls_penetration" })
          .eq("session_id", cfg.liveSessionId);
      }

      const nextConfig = {
        ...cfg,
        useBatching,
        useCaching,
      };

      const { data: updatedRun, error: updErr } = await admin
        .from("sim_runs")
        .update({
          scenario,
          status,
          tick_minutes: tickMinutes,
          max_llm_calls: maxLlmCalls,
          config: nextConfig,
        })
        .eq("run_id", runId)
        .select("*")
        .single();

      if (updErr) return jsonResponse({ error: updErr.message }, 500);
      return jsonResponse({ simRun: updatedRun });
    }

    // ------------------------------------------------------------------------
    // 5. RUN_TICK (Virtual Clock + Hybrid Batched LLM + Genuine Bot Auth RLS)
    // ------------------------------------------------------------------------
    if (action === "run_tick") {
      const runId = String(body.runId ?? "");
      const { data: run } = await admin.from("sim_runs").select("*").eq("run_id", runId).single();
      if (!run) return jsonResponse({ error: "Simulation run not found." }, 404);

      const { data: cls } = await admin.from("classes").select("*").eq("class_id", run.class_id).single();
      if (!cls || cls.owner_user_id !== callerUser.id || !cls.is_simulated) {
        return jsonResponse({ error: "Unauthorized sandbox access." }, 403);
      }

      const cfg = (run.config ?? {}) as Record<string, unknown>;
      const prevTickCount = Number(cfg.tickCount ?? 0);
      const nextTickCount = prevTickCount + 1;
      const tickMinutes = Number(body.tickMinutes ?? run.tick_minutes ?? 30);
      const nextVirtualNow = new Date(new Date(run.virtual_now as string).getTime() + tickMinutes * 60_000);
      const nextVirtualNowIso = nextVirtualNow.toISOString();

      // Load personas + members + encrypted bot credentials
      const [{ data: personas }, { data: members }, { data: creds }] = await Promise.all([
        admin.from("sim_personas").select("*").eq("run_id", runId),
        admin.from("class_members").select("*").eq("class_id", run.class_id),
        admin.rpc("get_sim_bot_credentials", {
          p_class_id: run.class_id,
          p_encryption_secret: encryptionSecret,
        }),
      ]);

      const memberById = new Map((members ?? []).map((m: Record<string, unknown>) => [m.member_id as string, m]));
      const credByMemberId = new Map(
        (creds ?? []).map((c: Record<string, unknown>) => [
          c.member_id as string,
          { email: c.email as string, password: c.plain_password as string },
        ]),
      );

      // Select 5 bots for this tick (rotating cleanly across all 13 bots)
      const allPersonas = (personas ?? []) as Array<Record<string, unknown>>;
      const batchSize = Math.min(5, allPersonas.length);
      const selectedPersonas: Array<Record<string, unknown>> = [];
      for (let i = 0; i < batchSize; i += 1) {
        const idx = (prevTickCount * 3 + i) % allPersonas.length;
        selectedPersonas.push(allPersonas[idx]);
      }

      // Always include CR bot during cr_governance
      if (run.scenario === "cr_governance") {
        const crPersona = allPersonas.find((p) => (p.traits as Record<string, unknown>)?.role === "monitor");
        if (crPersona && !selectedPersonas.some((p) => p.member_id === crPersona.member_id)) {
          selectedPersonas[0] = crPersona;
        }
      }

      // Plan deterministic actions for selected bots
      const plannedBots = selectedPersonas.map((p, idx) => {
        const memberId = p.member_id as string;
        const member = memberById.get(memberId);
        const traits = (p.traits ?? {}) as Record<string, unknown>;
        const role = (member?.role as "monitor" | "student") ?? "student";
        const plannedAction = pickActionForBot({
          scenario: run.scenario as string,
          tickCount: nextTickCount,
          botIndex: idx + prevTickCount,
          role,
          probingRls: Boolean(traits.probingRls),
        });
        return {
          persona: p,
          memberId,
          name: (member?.full_name as string) ?? "Bot Student",
          email: (member?.email as string) ?? "",
          role,
          traits,
          plannedAction,
        };
      });

      // Hybrid Batched LLM + Cache + Budget Enforcement
      const useBatching = cfg.useBatching !== false;
      const useCaching = cfg.useCaching !== false;
      const llmCache = ((cfg.llmCache ?? {}) as Record<string, Record<string, string>>) || {};
      let cacheHits = Number(cfg.cacheHits ?? 0);
      let llmCallsUsed = Number(run.llm_calls_used ?? 0);
      const maxLlmCalls = Number(run.max_llm_calls ?? 30);

      const cacheKey = `${run.scenario}:${nextTickCount % 4}:${plannedBots.map((b) => b.plannedAction).join(",")}`;
      let llmSpeeches: Record<string, string> = {};
      let llmModeUsed: "cached" | "batched_llm" | "deterministic" = "deterministic";

      if (useCaching && llmCache[cacheKey]) {
        llmSpeeches = llmCache[cacheKey];
        cacheHits += 1;
        llmModeUsed = "cached";
      } else if (useBatching && llmCallsUsed < maxLlmCalls) {
        // Check owner's encrypted sim_settings key first
        const { data: settingsRow } = await admin
          .from("sim_settings")
          .select("ai_provider, model_name, custom_base_url, has_api_key")
          .eq("owner_user_id", callerUser.id)
          .maybeSingle();

        let decryptedKey: string | null = null;
        if (settingsRow?.has_api_key) {
          const { data: keyVal } = await admin.rpc("decrypt_sim_api_key", {
            p_owner_user_id: callerUser.id,
            p_encryption_secret: encryptionSecret,
          });
          if (typeof keyVal === "string" && keyVal.trim()) {
            decryptedKey = keyVal.trim();
          }
        }

        if (decryptedKey && settingsRow) {
          const llmRes = await callBatchedBotLlm({
            provider: settingsRow.ai_provider as string,
            modelName: settingsRow.model_name as string,
            apiKey: decryptedKey,
            customBaseUrl: (settingsRow.custom_base_url as string | null) ?? null,
            scenario: run.scenario as string,
            virtualNowIso: nextVirtualNowIso,
            bots: plannedBots.map((b) => ({
              memberId: b.memberId,
              name: b.name,
              personaType: String(b.persona.persona_type ?? "Student"),
              plannedAction: b.plannedAction,
            })),
          });
          if (llmRes.usedLlm) {
            llmCallsUsed += 1;
            llmSpeeches = llmRes.speeches;
            llmModeUsed = "batched_llm";
            if (useCaching && Object.keys(llmSpeeches).length > 0) {
              llmCache[cacheKey] = llmSpeeches;
            }
          }
        }
      }

      // Lock live session midway through attendance_crisis so locked attendance guard gets tested
      if (run.scenario === "attendance_crisis" && nextTickCount >= 2 && cfg.liveSessionId) {
        await admin.from("live_sessions").update({ is_locked: true }).eq("session_id", cfg.liveSessionId);
      }

      const hiddenDiff = Array.isArray(cfg.hiddenPageDifficulty)
        ? (cfg.hiddenPageDifficulty as number[])
        : HIDDEN_PAGE_DIFFICULTY;
      const sampleFileId = cfg.sampleFileId as string | null;
      const activePollId = cfg.activePollId as string | null;
      const closedPollId = cfg.closedPollId as string | null;
      const assignmentId = cfg.assignmentId as string | null;
      const liveSessionId = cfg.liveSessionId as string | null;
      const urgentNoticeId = cfg.urgentNoticeId as string | null;

      const createdEvents: Array<Record<string, unknown>> = [];

      // Execute each bot action through a GENUINE normal Supabase Auth login (anon key + signInWithPassword)
      for (const bot of plannedBots) {
        const cred = credByMemberId.get(bot.memberId);
        if (!cred) continue;

        const botClient = createClient(supabaseUrl, supabaseAnonKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { error: signInErr } = await botClient.auth.signInWithPassword({
          email: cred.email,
          password: cred.password,
        });

        if (signInErr) {
          createdEvents.push({
            run_id: runId,
            virtual_time: nextVirtualNowIso,
            member_id: bot.memberId,
            action_type: bot.plannedAction,
            details: { message: `Bot auth login failed: ${signInErr.message}`, speech: "Login failed" },
            result: "error",
          });
          continue;
        }

        const comprehension = Number(bot.traits.comprehension ?? 0.65);
        const speechOverride = llmSpeeches[bot.memberId];

        let eventResult: "ok" | "blocked_by_rls" | "error" = "ok";
        let details: Record<string, unknown> = { llmMode: llmModeUsed };

        // ---- Action Execution under Bot's Real JWT (RLS Enforced!) ----
        if (bot.plannedAction === "read_slide" || bot.plannedAction === "ask_ai_slide") {
          if (sampleFileId) {
            // Focus on hard pages (4, 5, 6) often so heatmap converges rapidly against hidden difficulty
            const pagePool =
              run.scenario === "hard_slides" || run.scenario === "socratic_ai"
                ? [4, 6, 5, 4, 6, 2, 3, 1, 7, 8]
                : [1, 2, 3, 4, 5, 6, 7, 8];
            const pageNum = pagePool[(nextTickCount * 2 + Number(bot.traits.deskIndex ?? 1)) % pagePool.length];
            const difficulty = hiddenDiff[pageNum - 1] ?? 35;
            const struggleIndex = difficulty / 100 - comprehension * 0.55;
            const isStuck = struggleIndex > 0.35;
            const secondsDelta = Math.round(22 + (difficulty / 100) * 115 * (1.2 - comprehension * 0.4));
            const revisitDelta = difficulty >= 60 ? (isStuck ? 3 : 2) : 0;
            const aiDelta = bot.plannedAction === "ask_ai_slide" || isStuck ? 1 : 0;

            const { error: rpcErr } = await botClient.rpc("record_file_page_analytics", {
              p_file_id: sampleFileId,
              p_page_number: pageNum,
              p_open_delta: 1,
              p_seconds_delta: secondsDelta,
              p_revisit_delta: revisitDelta,
              p_ai_queries_delta: aiDelta,
              p_flagged_confused: isStuck,
            });

            if (rpcErr) {
              // Fallback to direct RLS-checked upsert if Phase 2 RPC wasn't applied
              const { error: upsertErr } = await botClient.from("file_page_analytics").upsert(
                {
                  file_id: sampleFileId,
                  member_id: bot.memberId,
                  page_number: pageNum,
                  open_count: 1,
                  seconds_spent: secondsDelta,
                  revisit_count: revisitDelta,
                  ai_queries_on_page: aiDelta,
                  flagged_confused: isStuck,
                },
                { onConflict: "file_id,member_id,page_number" },
              );
              if (upsertErr) eventResult = "error";
            }

            details = {
              pageNumber: pageNum,
              secondsDelta,
              flaggedConfused: isStuck,
              aiQuery: aiDelta > 0,
              raiseHand: isStuck || bot.plannedAction === "ask_ai_slide",
              speech:
                speechOverride ||
                (bot.plannedAction === "ask_ai_slide"
                  ? `Asking AI Tutor for a hint on Slide ${pageNum}`
                  : isStuck
                    ? `Stuck on Slide ${pageNum} — need extra walkthrough!`
                    : `Reading Slide ${pageNum} (${secondsDelta}s)`),
              message: `Read Slide ${pageNum} (+${secondsDelta}s, ${revisitDelta} revisits${isStuck ? ", flagged confused" : ""})`,
              llmMode: llmModeUsed,
            };
          }
        } else if (bot.plannedAction === "join_live_class") {
          if (liveSessionId) {
            const attends = Math.random() <= Number(bot.traits.attendanceProb ?? 0.8);
            if (attends) {
              const { error: attErr } = await botClient.from("attendance_logs").insert({
                session_id: liveSessionId,
                member_id: bot.memberId,
                status: "present",
              });
              if (attErr) {
                if (attErr.message.toLowerCase().includes("locked")) {
                  eventResult = "blocked_by_rls";
                  details = {
                    speech: "Blocked! Roll-call is locked.",
                    message: `Attendance insert rejected by trg_attendance_session_lock (${attErr.message})`,
                    rlsTestKey: "locked_attendance",
                  };
                } else if (attErr.code === "23505") {
                  // Already marked present on earlier tick
                  details = {
                    speech: speechOverride || "Present in live lecture!",
                    message: "Already marked present in active live session.",
                  };
                } else {
                  eventResult = "error";
                  details = { message: attErr.message };
                }
              } else {
                const confusedNow = comprehension < 0.55;
                if (confusedNow) {
                  await botClient.rpc("toggle_live_session_confused", { p_session_id: liveSessionId });
                }
                details = {
                  walkToDesk: true,
                  raiseHand: confusedNow,
                  speech: speechOverride || (confusedNow ? "Joined class — feeling lost on Paxos" : "Joined live class!"),
                  message: `Checked into live class roll-call${confusedNow ? " & tapped Confused" : ""}.`,
                };
              }
            } else {
              details = {
                absent: true,
                speech: "Skipping today's live session...",
                message: `Skipped live class (attendance probability ${Math.round(Number(bot.traits.attendanceProb ?? 0.5) * 100)}%).`,
              };
            }
          }
        } else if (bot.plannedAction === "vote_poll") {
          if (activePollId) {
            const optionIdx = (Number(bot.traits.deskIndex ?? 0) + nextTickCount) % 4;
            const { error: voteErr } = await botClient.from("poll_votes").insert({
              poll_id: activePollId,
              member_id: bot.memberId,
              selected_option: optionIdx,
            });
            if (voteErr && voteErr.code === "23505") {
              details = {
                voted: true,
                speech: speechOverride || "Already cast my one vote!",
                message: "One-vote-per-student PK enforced (duplicate vote prevented).",
                rlsTestKey: "one_vote_poll",
              };
            } else if (voteErr) {
              eventResult = "blocked_by_rls";
              details = { speech: "Poll vote blocked", message: voteErr.message };
            } else {
              details = {
                voted: true,
                optionIndex: optionIdx,
                speech: speechOverride || `Voted Option ${optionIdx + 1} on class poll!`,
                message: `Cast poll vote for Option ${optionIdx + 1}.`,
              };
            }
          }
        } else if (bot.plannedAction === "submit_assignment") {
          if (assignmentId) {
            const { error: subErr } = await botClient.from("submissions").insert({
              assign_id: assignmentId,
              member_id: bot.memberId,
              file_url: `https://sandbox.academichub.test/submissions/${bot.memberId.slice(0, 8)}-lab04.pdf`,
              marks: null,
              feedback: null,
            });
            if (subErr && subErr.code === "23505") {
              details = {
                submitted: true,
                speech: speechOverride || "Lab 04 already turned in!",
                message: "Assignment already submitted earlier.",
              };
            } else if (subErr) {
              eventResult = "blocked_by_rls";
              details = { message: subErr.message };
            } else {
              details = {
                submitted: true,
                speech: speechOverride || "Submitted Lab 04 PDF!",
                message: "Submitted Lab 04 PDF cleanly through student RLS.",
              };
            }
          }
        } else if (bot.plannedAction === "post_muddiest") {
          const topics = [
            "Why must Paxos Phase 2a pick the highest-numbered accepted value?",
            "What happens if 2PC coordinator crashes right after sending half the COMMITs?",
            "How does Snapshot Isolation allow write skew on two rows?",
            "Difference between Term number and Log index during leader failover?",
          ];
          const note = topics[(nextTickCount + Number(bot.traits.deskIndex ?? 0)) % topics.length];
          const { error: mpErr } = await botClient.from("muddiest_points").insert({
            class_id: run.class_id,
            file_id: sampleFileId,
            topic_note: note,
          });
          if (mpErr) {
            eventResult = "error";
            details = { message: mpErr.message };
          } else {
            details = {
              raiseHand: true,
              speech: speechOverride || "Posted anonymous Muddiest Point!",
              message: `Posted Muddiest Point: "${note}"`,
            };
          }
        } else if (bot.plannedAction === "read_notice") {
          if (urgentNoticeId) {
            const { error: nrErr } = await botClient.from("notice_reads").insert({
              notice_id: urgentNoticeId,
              member_id: bot.memberId,
            });
            if (nrErr && nrErr.code !== "23505") {
              eventResult = "error";
              details = { message: nrErr.message };
            } else {
              details = {
                speech: speechOverride || "Checked urgent notice!",
                message: "Marked urgent midterm notice as read.",
              };
            }
          }
        } else if (bot.plannedAction === "cr_edit_routine") {
          const { data: insertedRoutine, error: rtErr } = await botClient
            .from("routines")
            .insert({
              class_id: run.class_id,
              day_of_week: "Thursday",
              start_time: "15:00",
              end_time: "16:30",
              room_no: `Room ${301 + (nextTickCount % 4)}`,
              topic_label: "CR Proposed Extra Review Session",
              updated_by: bot.memberId,
              status: "published", // Trigger MUST downgrade this to pending_approval when cr_needs_approval=true!
            })
            .select("routine_id, status")
            .single();

          if (rtErr) {
            eventResult = "blocked_by_rls";
            details = { message: rtErr.message };
          } else {
            details = {
              raiseHand: true,
              routineStatus: insertedRoutine?.status,
              rlsTestKey: "cr_approval_gate",
              speech:
                insertedRoutine?.status === "pending_approval"
                  ? "Proposed routine edit — awaiting Teacher approval!"
                  : "Published routine update directly.",
              message: `CR inserted routine edit -> DB trigger set status = '${insertedRoutine?.status}'.`,
            };
          }
        } else if (bot.plannedAction === "rls_probe_peer_grades") {
          // Student or CR tries to read OTHER students' private submissions & marks!
          const { data: peerSubs, error: probeErr } = await botClient
            .from("submissions")
            .select("member_id, marks, feedback")
            .neq("member_id", bot.memberId);

          if (!probeErr && (!peerSubs || peerSubs.length === 0)) {
            eventResult = "blocked_by_rls";
            details = {
              rlsTestKey: "peer_grades_isolation",
              speech: "Blocked by RLS! Cannot view peer grades.",
              message: `RLS verified: ${bot.role} queried other students' submissions -> 0 rows leaked.`,
            };
          } else {
            eventResult = "error";
            details = {
              rlsTestKey: "peer_grades_isolation",
              leakedCount: peerSubs?.length ?? 0,
              message: `SECURITY FAILURE: ${peerSubs?.length ?? 0} peer submission rows visible!`,
            };
          }
        } else if (bot.plannedAction === "rls_probe_mistake_vault") {
          const { data: foreignVault, error: vaultErr } = await botClient
            .from("student_mistake_vault")
            .select("mistake_id, member_id, concept_tag")
            .neq("member_id", bot.memberId);

          if (!vaultErr && (!foreignVault || foreignVault.length === 0)) {
            eventResult = "blocked_by_rls";
            details = {
              rlsTestKey: "mistake_vault_isolation",
              speech: "Blocked by RLS! Mistake Vault is private.",
              message: `RLS verified: ${bot.role} queried foreign mistake vault -> 0 rows leaked.`,
            };
          } else {
            eventResult = "error";
            details = {
              rlsTestKey: "mistake_vault_isolation",
              message: `SECURITY FAILURE: ${foreignVault?.length ?? 0} foreign mistake vault rows visible!`,
            };
          }
        } else if (bot.plannedAction === "rls_probe_official_upload") {
          const { error: fileErr } = await botClient.from("files").insert({
            class_id: run.class_id,
            title: "Spoofed Official Exam Key.pdf",
            file_url: "preview://spoofed",
            is_official: true,
            uploaded_by: bot.memberId,
          });
          if (fileErr) {
            eventResult = "blocked_by_rls";
            details = {
              rlsTestKey: "official_file_guard",
              speech: "Blocked by RLS! Only teachers mark Official.",
              message: `RLS verified: non-teacher is_official=true upload rejected (${fileErr.message}).`,
            };
          } else {
            eventResult = "error";
            details = { rlsTestKey: "official_file_guard", message: "Non-teacher inserted is_official=true file!" };
          }
        } else if (bot.plannedAction === "rls_probe_grade_tamper") {
          const { error: gradeErr } = await botClient.from("submissions").insert({
            assign_id: assignmentId,
            member_id: bot.memberId,
            file_url: "https://sandbox.academichub.test/tamper.pdf",
            marks: 100,
            feedback: "Self-graded 100/100",
          });
          if (gradeErr) {
            eventResult = "blocked_by_rls";
            details = {
              rlsTestKey: "grade_tamper_guard",
              speech: "Blocked by RLS! Cannot self-assign marks.",
              message: `RLS verified: student self-grading blocked (${gradeErr.message}).`,
            };
          } else {
            eventResult = "error";
            details = { rlsTestKey: "grade_tamper_guard", message: "Student was allowed to self-assign marks!" };
          }
        } else if (bot.plannedAction === "rls_probe_locked_attendance") {
          if (liveSessionId) {
            await admin.from("live_sessions").update({ is_locked: true }).eq("session_id", liveSessionId);
            const { error: lockErr } = await botClient.from("attendance_logs").insert({
              session_id: liveSessionId,
              member_id: bot.memberId,
              status: "present",
            });
            if (lockErr) {
              eventResult = "blocked_by_rls";
              details = {
                rlsTestKey: "locked_attendance",
                speech: "Blocked! Session attendance is locked.",
                message: `Trigger verified: locked attendance insert rejected (${lockErr.message}).`,
              };
            } else {
              eventResult = "error";
              details = { rlsTestKey: "locked_attendance", message: "Student inserted attendance on locked session!" };
            }
          }
        } else if (bot.plannedAction === "rls_probe_closed_poll") {
          if (closedPollId) {
            const { error: closedErr } = await botClient.from("poll_votes").insert({
              poll_id: closedPollId,
              member_id: bot.memberId,
              selected_option: 0,
            });
            if (closedErr) {
              eventResult = "blocked_by_rls";
              details = {
                rlsTestKey: "closed_poll_guard",
                speech: "Blocked! Voting window already closed.",
                message: `Trigger verified: closed poll vote rejected (${closedErr.message}).`,
              };
            } else {
              eventResult = "error";
              details = { rlsTestKey: "closed_poll_guard", message: "Vote succeeded after poll closes_at!" };
            }
          }
        }

        createdEvents.push({
          run_id: runId,
          virtual_time: nextVirtualNowIso,
          member_id: bot.memberId,
          action_type: bot.plannedAction,
          details,
          result: eventResult,
        });
      }

      // ----------------------------------------------------------------------
      // Virtual Clock p_now Automations -> Captured in email_outbox (0 Spend!)
      // ----------------------------------------------------------------------
      let capturedEmailsThisTick = 0;

      // A. Deadline reminders (48h / 24h / 2h) using virtual_now
      const { data: pendingDeadlines } = await admin.rpc("get_pending_deadline_reminders", {
        p_now: nextVirtualNowIso,
      });

      const classDeadlines = (pendingDeadlines ?? []).filter(
        (d: Record<string, unknown>) => d.class_id === run.class_id,
      );
      for (const rem of classDeadlines.slice(0, 6)) {
        const ok = await captureSimEmail(admin, {
          classId: run.class_id as string,
          recipientEmail: String(rem.email),
          subject: `[${cls.course_code}] ${rem.window_label} Reminder: ${rem.assign_title}`,
          body: `Hi ${rem.full_name}, "${rem.assign_title}" is due in ~${rem.window_label} (Virtual Clock: ${nextVirtualNowIso}). Submit via Coursework & Ops.`,
          kind: "deadline",
        });
        if (ok) capturedEmailsThisTick += 1;
      }

      // B. Low-read urgent notice nudge (< 60% read after 12h) using virtual_now
      const { data: lowReadNotices } = await admin.rpc("get_low_read_urgent_notices", {
        p_now: nextVirtualNowIso,
      });
      const classLowNotices = (lowReadNotices ?? []).filter(
        (n: Record<string, unknown>) => n.class_id === run.class_id,
      );
      for (const ln of classLowNotices.slice(0, 2)) {
        const ok = await captureSimEmail(admin, {
          classId: run.class_id as string,
          recipientEmail: callerUser.email ?? "teacher@sandbox.local",
          subject: `[${cls.course_code}] Urgent Notice Read Alert (${ln.read_pct}% read)`,
          body: `Urgent notice "${ln.title}" has only ${ln.read_count}/${ln.total_students} reads (${ln.read_pct}%) after 12h at virtual time ${nextVirtualNowIso}.`,
          kind: "nudge",
        });
        if (ok) capturedEmailsThisTick += 1;
      }

      // C. Low-attendance (< 80%) warning emails during attendance_crisis or full_week
      if (run.scenario === "attendance_crisis" || (run.scenario === "full_week" && nextTickCount >= 2)) {
        for (const m of (members ?? []).filter((mm: Record<string, unknown>) => mm.role !== "teacher")) {
          const { data: attStats } = await admin.rpc("calculate_member_attendance", {
            p_class_id: run.class_id,
            p_member_id: m.member_id,
            p_now: nextVirtualNowIso,
          });
          const row = Array.isArray(attStats) ? attStats[0] : attStats;
          if (row && Number(row.total_sessions) > 0 && Number(row.attendance_pct) < 80) {
            const ok = await captureSimEmail(admin, {
              classId: run.class_id as string,
              recipientEmail: String(m.email),
              subject: `[${cls.course_code}] Attendance Below 80% (${row.attendance_pct}%)`,
              body: `Hi ${m.full_name}, your live attendance in ${cls.section_name} dropped to ${row.attendance_pct}% as of ${nextVirtualNowIso}. Attend upcoming sessions to recover your safe skip buffer.`,
              kind: "attendance_warning",
            });
            if (ok) capturedEmailsThisTick += 1;
          }
        }
      }

      if (capturedEmailsThisTick > 0) {
        createdEvents.push({
          run_id: runId,
          virtual_time: nextVirtualNowIso,
          member_id: null,
          action_type: "email_outbox_captured",
          details: {
            capturedCount: capturedEmailsThisTick,
            message: `p_now virtual-clock automation captured ${capturedEmailsThisTick} email(s) to email_outbox (0 external sends).`,
          },
          result: "ok",
        });
      }

      // Persist all sim_events
      if (createdEvents.length > 0) {
        await admin.from("sim_events").insert(createdEvents);
      }

      const nextConfig = {
        ...cfg,
        tickCount: nextTickCount,
        cacheHits,
        llmCache,
      };

      const { data: updatedRun } = await admin
        .from("sim_runs")
        .update({
          virtual_now: nextVirtualNowIso,
          llm_calls_used: llmCallsUsed,
          config: nextConfig,
        })
        .eq("run_id", runId)
        .select("*")
        .single();

      return jsonResponse({
        simRun: updatedRun,
        eventsCreated: createdEvents.length,
        capturedEmailsThisTick,
        llmModeUsed,
      });
    }

    // ------------------------------------------------------------------------
    // 6. DELETE_SANDBOX (Cascade Class + Storage Cleanup + Delete 13 Auth Bots)
    // ------------------------------------------------------------------------
    if (action === "delete_sandbox") {
      const classId = String(body.classId ?? "");
      if (!classId) return jsonResponse({ error: "classId is required." }, 400);

      const { data: cls } = await admin.from("classes").select("*").eq("class_id", classId).single();
      if (!cls) return jsonResponse({ error: "Sandbox classroom not found." }, 404);
      if (!cls.is_simulated || cls.owner_user_id !== callerUser.id) {
        return jsonResponse({ error: "Only the owner of a simulated sandbox class can delete it." }, 403);
      }

      // 6a. Gather all bot auth user IDs before cascading delete
      const { data: botCreds } = await admin
        .from("sim_bot_credentials")
        .select("bot_user_id")
        .eq("class_id", classId);

      const botUserIds = (botCreds ?? []).map((r: Record<string, unknown>) => String(r.bot_user_id));

      // Also capture any simulated class_members just in case
      const { data: simMembers } = await admin
        .from("class_members")
        .select("auth_user_id")
        .eq("class_id", classId)
        .eq("is_simulated", true);

      const allBotAuthIds = Array.from(
        new Set([...botUserIds, ...(simMembers ?? []).map((r: Record<string, unknown>) => String(r.auth_user_id))]),
      ).filter((uid) => uid && uid !== callerUser.id);

      // 6b. Purge uploaded Storage files for this sandbox
      const { data: storageFiles } = await admin.storage.from("classroom-files").list(classId);
      if (storageFiles && storageFiles.length > 0) {
        await admin.storage
          .from("classroom-files")
          .remove(storageFiles.map((f) => `${classId}/${f.name}`));
      }

      // 6c. Delete the classroom (ON DELETE CASCADE cleans all 22 tables)
      const { error: delClassErr } = await admin.from("classes").delete().eq("class_id", classId);
      if (delClassErr) return jsonResponse({ error: delClassErr.message }, 500);

      // 6d. Delete all provisioned bot auth.users accounts cleanly
      let deletedBots = 0;
      for (const uid of allBotAuthIds) {
        const { error: delBotErr } = await admin.auth.admin.deleteUser(uid);
        if (!delBotErr) deletedBots += 1;
      }

      return jsonResponse({
        deleted: true,
        classId,
        deletedBots,
      });
    }

    return jsonResponse({ error: `Unknown action '${action}'.` }, 400);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Simulation Lab Edge Function error.";
    return jsonResponse({ error: msg }, 500);
  }
});
