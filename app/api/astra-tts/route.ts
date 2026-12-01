import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/server/authUser";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Astra's natural voice for video lessons (Gemini text-to-speech). Returns a WAV data URL. */
const TTS_MODELS = ["gemini-3.8-flash-lite-tts", "gemini-2.5-flash-preview-tts"];

function wavFromPcm(pcm: Buffer, rate = 24000) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVE", 8);
  h.write("fmt ", 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return NextResponse.json({ error: "Voice is coming soon." }, { status: 503 });
  let text = "";
  try { const b = await req.json(); text = typeof b?.text === "string" ? b.text.slice(0, 800) : ""; } catch { /* ignore */ }
  if (!text.trim()) return NextResponse.json({ error: "Nothing to say." }, { status: 400 });

  for (const model of TTS_MODELS) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ parts: [{ text: `Read this aloud warmly and clearly, like a friendly young tutor explaining to a student, at a relaxed pace:\n${text}` }] }],
        generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Puck" } } } },
      }),
      signal: AbortSignal.timeout(20_000),
    }).catch(() => null);
    if (!r || !r.ok) continue;
    const d = await r.json().catch(() => null);
    const part = d?.candidates?.[0]?.content?.parts?.find((p: { inlineData?: unknown }) => p.inlineData)?.inlineData as { mimeType?: string; data?: string } | undefined;
    if (!part?.data) continue;
    const mime = part.mimeType || "";
    let wav: Buffer;
    if (mime.includes("wav")) wav = Buffer.from(part.data, "base64");
    else { const rate = Number(/rate=(\d+)/.exec(mime)?.[1] || 24000); wav = wavFromPcm(Buffer.from(part.data, "base64"), rate); }
    return NextResponse.json({ audio: `data:audio/wav;base64,${wav.toString("base64")}` }, { headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json({ error: "busy" }, { status: 502 });
}
