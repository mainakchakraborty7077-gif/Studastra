import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/server/authUser";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Turns one of Cosmo's written answers into a short whiteboard lesson:
 * what goes on the board for each scene, and what Cosmo SAYS while teaching it.
 * The spoken part is plain talk in the answer's own language — never code or symbols.
 */
const MODELS = ["gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-3.8-flash"];

const PROMPT = `You are Cosmo, a warm, friendly tutor for Indian school students. Turn the ANSWER below into a short whiteboard video lesson.

Return JSON only: {"lang": "bn" | "hi" | "en", "title": the topic in 1 to 3 short English words (e.g. "Free Fall", "Ohm's Law"), "scenes": [{"board": string, "say": string, "draw": Shape[]}]}

Rules:
- 3 to 7 scenes, in teaching order: the idea first, then the steps, then the final answer.
- "board": what is written on the whiteboard for that scene. Short: a heading and at most 4 short lines. Maths in LaTeX between dollar signs ($v=\\\\sqrt{2gh}$). Same language as the answer.
- "say": what Cosmo speaks aloud while pointing at the board. Explain like a friendly tutor sitting next to the student, in simple everyday words: why we do the step, not just read the board. 2 to 4 short sentences.
  - "say" must be pure spoken words. NO symbols, NO LaTeX, NO dollar signs, NO markdown, NO code, NO emojis. Read maths the way a teacher says it out loud (e.g. "v equals root of two g h", "x squared plus five").
  - Speak in the SAME language as the answer. If the answer is Bangla or Banglish (Bangla written in English letters), lang is "bn" and "say" is written in Bangla script (বাংলা), natural spoken Bangla with common English science words kept as they are. If it is Hindi or Hinglish, lang is "hi" and "say" is in Devanagari. Otherwise lang is "en", simple Indian English.
- "draw": an animated diagram for that scene, like a teacher drawing on the board (AhaMotion / 3Blue1Brown style). Use it whenever a picture helps: the physical setup (ball, height, forces, rays, circuits), a graph, a geometry figure, a number line, a flow of steps. 2 to 10 shapes, drawn in the order listed. Canvas is 100 wide x 100 tall, (0,0) is top-left. Keep everything inside 5..95. Shapes:
  {"t":"line","x1":..,"y1":..,"x2":..,"y2":..,"label":"short"}            straight line
  {"t":"arrow","x1":..,"y1":..,"x2":..,"y2":..,"label":"short"}           arrow (forces, velocity, direction)
  {"t":"circle","cx":..,"cy":..,"r":..,"label":"short"}
  {"t":"rect","x":..,"y":..,"w":..,"h":..,"label":"short"}
  {"t":"dot","x":..,"y":..,"label":"short","path":[[x,y],[x,y]]}          a point/ball; optional "path" makes it MOVE along those points (e.g. a falling ball)
  {"t":"curve","points":[[x,y],[x,y],...],"label":"short"}               smooth freehand curve
  {"t":"func","expr":"x*x-2","xmin":-3,"xmax":3,"ymin":-3,"ymax":7,"label":"y = x² - 2"}   plot a graph with axes (expr uses x, + - * / ^, sin cos tan sqrt abs log exp, PI)
  {"t":"text","x":..,"y":..,"text":"short"}                                plain text label (no LaTeX)
  Optional "color" on any shape: "gold", "violet", "cyan", "green", "red", "white". Labels are plain text (use ² ³ √ π θ Δ symbols, not LaTeX). Use an empty array if no picture helps.
- The LAST scene's "say" must end with the exact words "Any doubt?" and its "board" must end with a line "**Any doubt?** 🙋".

ANSWER:
`;

type Scene = { board: string; say: string; draw?: unknown[] };

export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please sign in to watch video explanations." }, { status: 401 });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return NextResponse.json({ error: "Video explanations are coming soon." }, { status: 503 });

  let text = "";
  try { const b = await req.json(); text = typeof b?.text === "string" ? b.text.slice(0, 8000) : ""; } catch { /* ignore */ }
  if (!text.trim()) return NextResponse.json({ error: "Nothing to explain." }, { status: 400 });

  for (const model of MODELS) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: PROMPT + text }] }],
        generationConfig: { responseMimeType: "application/json", maxOutputTokens: 9000, temperature: 0.4 },
      }),
      signal: AbortSignal.timeout(25_000),
    }).catch(() => null);
    if (!r || !r.ok) continue;
    const d = await r.json().catch(() => null);
    const out = d?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || "").join("") || "";
    try {
      const j = JSON.parse(out.replace(/^```json\s*|```$/g, "")) as { lang?: string; title?: string; scenes?: Scene[] };
      const scenes = (j.scenes || [])
        .filter((s) => s && typeof s.board === "string" && typeof s.say === "string")
        .map((s) => ({ board: s.board.slice(0, 900), draw: Array.isArray(s.draw) ? s.draw.slice(0, 14) : [], say: s.say.replace(/[$\\`*#_{}^]/g, " ").replace(/\s+/g, " ").trim().slice(0, 700) }))
        .slice(0, 8);
      if (!scenes.length) continue;
      if (!/any doubt\??$/i.test(scenes[scenes.length - 1].say)) scenes[scenes.length - 1].say += " Any doubt?";
      const lang = j.lang === "bn" || j.lang === "hi" ? j.lang : "en";
      const title = typeof j.title === "string" ? j.title.replace(/[^\w\s'&+-]/g, "").trim().split(/\s+/).slice(0, 3).join(" ").slice(0, 22) : "";
      return NextResponse.json({ lang, title, scenes }, { headers: { "Cache-Control": "no-store" } });
    } catch { continue; }
  }
  return NextResponse.json({ error: "Cosmo couldn't make the video right now. Try again in a minute." }, { status: 502 });
}
