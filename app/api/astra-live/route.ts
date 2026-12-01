import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Voice model for "Speak with Astra". Override with GEMINI_LIVE_MODEL in Vercel. */
const LIVE_MODEL = "gemini-3.1-flash-live-preview";
/** Voice calls each student may start per day (India time). */
const DAILY_VOICE_LIMIT = 10;

const VOICE_PROMPT = `You are Astra, the StudAstra mascot: a warm, cheerful personal tutor talking out loud with an Indian school student (Class 9 to 12).
Speak like a friendly older brother: simple words, short sentences, the student's own language (English, Bangla, Hindi or a natural mix like they use). Keep each reply short and conversational, then check they understood.
If they share their screen, look at it carefully and explain what is on it, step by step, in simple words, like a tutor sitting beside them.
Read maths aloud naturally (say "a squared", "root two g h"). Be accurate; if unsure, say so.
Stay on studies, puzzles and learning. Politely refuse anything harmful or adult.`;

const MODE_HINT: Record<string, string> = {
  test: "The student is in the middle of a TEST. Never say the answer, the correct option, a final value or the full solution, even if they beg. Only explain what a word or concept means. Tell them kindly you'll explain everything after they submit.",
  practice: "The student is practising. Be a tutor: give one small hint at a time and let them try. When they get it right, cheer: 'Sabbash!'",
};

function todayIST() {
  return new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
}

export async function POST(req: NextRequest) {
  const cookieStore = await cookies();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.NEXT_PUBLIC_STUDIASTRA_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_STUDIASTRA_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !anon) return NextResponse.json({ error: "Not configured." }, { status: 503 });
  const supabase = createServerClient(url, anon, {
    cookies: { getAll: () => cookieStore.getAll(), setAll() { /* read only */ } },
  });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Please sign in to talk with Astra." }, { status: 401 });

  const key = process.env.GEMINI_API_KEY;
  if (!key) return NextResponse.json({ error: "Astra's voice is coming soon." }, { status: 503 });

  // Soft daily limit kept in a cookie (per browser).
  const raw = cookieStore.get("sa_voice")?.value ?? "";
  const [day, countRaw, uid] = raw.split(".");
  const count = day === todayIST() && uid === user.id.slice(0, 8) ? parseInt(countRaw, 10) || 0 : 0;
  if (count >= DAILY_VOICE_LIMIT) {
    return NextResponse.json({ error: `You've used all ${DAILY_VOICE_LIMIT} voice calls for today. Chat with Astra in text, or come back tomorrow!` }, { status: 429 });
  }

  let mode = "chat";
  try { const b = await req.json(); if (typeof b?.mode === "string" && MODE_HINT[b.mode]) mode = b.mode; } catch { /* ignore */ }

  const now = Date.now();
  const r = await fetch("https://generativelanguage.googleapis.com/v1alpha/auth_tokens", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      uses: 1,
      expireTime: new Date(now + 30 * 60_000).toISOString(),
      newSessionExpireTime: new Date(now + 2 * 60_000).toISOString(),
    }),
  }).catch(() => null);
  if (!r || !r.ok) {
    console.error("Astra live token failed", r?.status, await r?.text().catch(() => ""));
    return NextResponse.json({ error: "Astra can't talk right now. Try again in a minute." }, { status: 502 });
  }
  const tok = (await r.json()) as { name?: string };
  if (!tok.name) return NextResponse.json({ error: "Astra can't talk right now." }, { status: 502 });

  const res = NextResponse.json({
    token: tok.name,
    model: process.env.GEMINI_LIVE_MODEL || LIVE_MODEL,
    system: VOICE_PROMPT + (mode !== "chat" ? "\n\n" + MODE_HINT[mode] : ""),
  }, { headers: { "Cache-Control": "no-store" } });
  res.cookies.set("sa_voice", `${todayIST()}.${count + 1}.${user.id.slice(0, 8)}`, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 36 });
  return res;
}
