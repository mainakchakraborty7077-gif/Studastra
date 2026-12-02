"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import AstraMarkdown from "@/components/AstraMarkdown";
import { AstraLive, type LiveState } from "@/lib/astraLive";

/**
 * Cosmo, the StudAstra mascot, lives in the corner of every page.
 * He changes expression like a person (smiles, thinks, talks, gets surprised, cheers),
 * drops a small tip now and then, and opens a text chat or a real voice call.
 * Any page can make him celebrate:  window.dispatchEvent(new CustomEvent("astra:celebrate", { detail: { big: true } }))
 */

type Face = "idle" | "think" | "talk" | "cheer" | "wow";
type Mode = "chat" | "test" | "practice";
type Msg = { role: "user" | "assistant"; text: string; error?: boolean; show?: string };

const TIPS: Record<string, string[]> = {
  default: ["Stuck on a doubt? Tap me, I'll explain it simply!", "Small daily practice beats one big night. You've got this! 🚀", "Want to talk? Tap me and choose Speak with Cosmo 🎙️"],
  test: ["All the best! I'll stay quiet on answers till you submit 🤐", "Read every question twice. Calm mind, better marks!"],
  practice: ["Try it yourself first. I'll give hints if you need them!", "Solve it alone and I'll throw confetti 🎉"],
  videos: ["Pause the video and try the example yourself first!", "Didn't get a step? Ask me, I'll make it simple."],
};

const HOME_HELLO = "Hi! Rupam and Mainak made me for you. So share your doubts with me 💫";
// Rotating home-screen lines: study tips, quick facts, and well-known words from real people.
const HOME_LINES = [
  "Tip: close the book and recall what you just read. Active recall beats re-reading! 🧠",
  "Tip: 25 minutes of focus, 5 minutes of rest. Try the Focus Timer ⏱️",
  "Tip: revise today, again in 3 days, again in a week. Spaced revision makes it stick 📅",
  "Tip: explain a topic to a friend. If you can teach it, you know it! 🗣️",
  "Tip: solve past year questions. They show you what the exam really asks 🎯",
  "Tip: a good night's sleep helps your brain save what you studied 😴",
  "Mistakes are just steps. Note them down and you won't repeat them ✍️",
  "Small steps every day add up to big results. Keep going! 🚀",
  "Fun fact: sunlight takes about 8 minutes 20 seconds to reach Earth ☀️",
  "Fun fact: 1729 is the smallest number that is a sum of two cubes in two ways — the famous Hardy–Ramanujan number 🔢",
  "Fun fact: e^(iπ) + 1 = 0 links five of maths' most important numbers ✨",
  "Fun fact: 1 + 3 + 5 + … (first n odd numbers) always equals n² 📐",
  "Fun fact: ice floats because water expands when it freezes 🧊",
  "Fun fact: the DNA in one human cell would stretch about 2 metres if uncoiled 🧬",
  "\"Imagination is more important than knowledge.\" — Albert Einstein",
  "\"Life is like riding a bicycle. To keep your balance you must keep moving.\" — Albert Einstein",
  "\"The first principle is that you must not fool yourself — and you are the easiest person to fool.\" — Richard Feynman",
  "\"Nothing in life is to be feared, it is only to be understood.\" — Marie Curie",
  "\"Arise, awake, and stop not till the goal is reached.\" — Swami Vivekananda",
  "\"Dream, dream, dream. Dreams transform into thoughts and thoughts result in action.\" — A.P.J. Abdul Kalam",
  "\"Where the mind is without fear and the head is held high…\" — Rabindranath Tagore",
  "\"If I have seen further it is by standing on the shoulders of Giants.\" — Isaac Newton",
];

function modeFor(path: string): Mode {
  if (/^\/dashboard\/tests\/[^/]+/.test(path)) return "test";
  if (path.startsWith("/dashboard/pyq-zone") || path.startsWith("/dashboard/practice")) return "practice";
  return "chat";
}

export default function AstraDock() {
  const path = usePathname() || "/";
  const hidden = path.startsWith("/auth") || path.startsWith("/admin") || path.startsWith("/dashboard/ask-ai") || path.startsWith("/dashboard/live");
  const mode = modeFor(path);

  const [face, setFace] = useState<Face>("idle");
  const [bubble, setBubble] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const openRef = useRef(false);
  useEffect(() => { openRef.current = open; }, [open]);
  const helloDone = useRef(false);
  const [panel, setPanel] = useState<"menu" | "chat" | "voice">("menu");

  // Cosmo can be dragged anywhere on the screen; the spot is remembered.
  const [pos, setPos] = useState<{ r: number; b: number }>({ r: 14, b: 10 });
  const drag = useRef<{ x: number; y: number; r: number; b: number; moved: boolean } | null>(null);
  const justDragged = useRef(false);
  useEffect(() => {
    try { const p = JSON.parse(localStorage.getItem("studastra-cosmo-pos") || ""); if (typeof p?.r === "number" && typeof p?.b === "number") setPos(clampPos(p)); } catch { /* default corner */ }
    const onResize = () => setPos((p) => clampPos(p));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const onPointerDown = (e: React.PointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY, r: pos.r, b: pos.b, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 6) return;
    d.moved = true;
    setPos(clampPos({ r: d.r - dx, b: d.b - dy }));
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.moved) {
      justDragged.current = true;
      window.setTimeout(() => { justDragged.current = false; }, 50);
      setPos((p) => { try { localStorage.setItem("studastra-cosmo-pos", JSON.stringify(p)); } catch { /* ignore */ } return p; });
    }
  };
  const onLeft = typeof window !== "undefined" && pos.r > window.innerWidth / 2 - 48;
  const onTop = typeof window !== "undefined" && pos.b > window.innerHeight / 2 - 48;
  const timers = useRef<number[]>([]);

  const hideTimer = useRef<number | null>(null);
  const say = useCallback((text: string, f: Face = "talk", ms = 5000) => {
    setBubble(text); setFace(f);
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    const t = window.setTimeout(() => { setBubble(null); setFace("idle"); }, ms);
    hideTimer.current = t;
    timers.current.push(t);
  }, []);

  // Home screen: a hello first, then a fresh line every ~9 s. Elsewhere: a small tip now and then.
  useEffect(() => {
    if (hidden) return;
    const home = path === "/dashboard" || path === "/";
    const glance = window.setInterval(() => {
      setFace((f) => (f === "idle" ? "think" : f));
      timers.current.push(window.setTimeout(() => setFace((f) => (f === "think" ? "idle" : f)), 1800));
    }, 17000);
    if (home) {
      let i = Math.floor(Math.random() * HOME_LINES.length);
      const first = window.setTimeout(() => { if (!openRef.current && !helloDone.current) { helloDone.current = true; say(HOME_HELLO, "wow", 8000); } }, 1500);
      const every = window.setInterval(() => {
        if (openRef.current) return;
        i = (i + 1) % HOME_LINES.length;
        say(HOME_LINES[i], Math.random() < 0.25 ? "cheer" : "talk", 8000);
      }, 9000);
      return () => { window.clearTimeout(first); window.clearInterval(every); window.clearInterval(glance); };
    }
    const pool = TIPS[mode === "chat" ? (path.includes("videos") ? "videos" : "default") : mode];
    const first = window.setTimeout(() => say(pool[Math.floor(Math.random() * pool.length)]), 4000);
    const every = window.setInterval(() => {
      if (!openRef.current) say(pool[Math.floor(Math.random() * pool.length)], Math.random() < 0.3 ? "wow" : "talk");
    }, 45000);
    return () => { window.clearTimeout(first); window.clearInterval(every); window.clearInterval(glance); };
  }, [path, mode, hidden, say]);

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  // Celebrations from the practice section.
  useEffect(() => {
    const onCelebrate = (e: Event) => {
      const big = !!(e as CustomEvent).detail?.big;
      say(big ? "Sabbash! Nijei korle! 🎉" : "Sabbash! Darun hoyeche! 👏", "cheer", 4500);
      if (big) void import("canvas-confetti").then(({ default: confetti }) => {
        confetti({ particleCount: 140, spread: 80, origin: { y: 0.7 } });
        window.setTimeout(() => confetti({ particleCount: 90, angle: 60, spread: 60, origin: { x: 0, y: 0.8 } }), 250);
        window.setTimeout(() => confetti({ particleCount: 90, angle: 120, spread: 60, origin: { x: 1, y: 0.8 } }), 400);
      });
    };
    window.addEventListener("astra:celebrate", onCelebrate);
    return () => window.removeEventListener("astra:celebrate", onCelebrate);
  }, [say]);

  // Pages can ask Cosmo something directly (e.g. "Hint from Cosmo" in practice).
  const [pending, setPending] = useState<string | null>(null);
  useEffect(() => {
    const onAsk = (e: Event) => {
      const text = (e as CustomEvent).detail?.text;
      if (typeof text !== "string" || !text) return;
      setOpen(true); setPanel("chat"); setPending(text);
    };
    window.addEventListener("astra:ask", onAsk);
    return () => window.removeEventListener("astra:ask", onAsk);
  }, []);

  if (hidden) return null;

  return (
    <div className={`astra-dock ${onLeft ? "left" : ""} ${onTop ? "top" : ""}`} style={dockStyle(pos, onLeft, onTop)}>
      <style>{css}</style>
      {open && (
        <div className="astra-panel" role="dialog" aria-label="Cosmo">
          <div className="astra-head">
            <b>Cosmo</b><span>{mode === "test" ? "Test mode · hints only" : mode === "practice" ? "Tutor mode" : "Your study buddy"}</span>
            <button type="button" aria-label="Close" onClick={() => { setOpen(false); setPanel("menu"); }}>✕</button>
          </div>
          {panel === "menu" && (
            <div className="astra-menu">
              <p>Hi! Ami Cosmo 👋 Ki korbo bolo?</p>
              <button type="button" onClick={() => setPanel("voice")}>🎙️ Speak with Cosmo<small>Talk out loud, share your screen</small></button>
              <button type="button" onClick={() => setPanel("chat")}>💬 Chat with Cosmo<small>Type a doubt or a question</small></button>
              {mode !== "test" && <Link href="/dashboard/ask-ai">📚 Open full Ask Cosmo<small>Photos, saved chats, bigger screen</small></Link>}
              {mode === "test" && <p className="astra-warn">During a test I won&apos;t tell any answers. I can only explain what a word or idea means.</p>}
            </div>
          )}
          {panel === "chat" && <MiniChat mode={mode} setFace={setFace} pending={pending} clearPending={() => setPending(null)} />}
          {panel === "voice" && <Voice mode={mode} setFace={setFace} onEnd={() => setPanel("menu")} />}
        </div>
      )}
      {bubble && !open && <div className="astra-bubble" onClick={() => { setOpen(true); setBubble(null); }}>{bubble}</div>}
      <button type="button" className={`astra-me face-${face}`} aria-label="Talk to Cosmo (drag to move)" title="Tap to talk · drag to move" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onClick={() => { if (justDragged.current) return; setOpen((o) => !o); setBubble(null); setFace(open ? "idle" : "wow"); timers.current.push(window.setTimeout(() => setFace("idle"), 1200)); }}>
        {(["idle", "think", "talk", "cheer", "wow"] as Face[]).map((f) => (
          <img key={f} src={`/astra/${f}.webp`} alt="" className={f === face ? "on" : ""} draggable={false} />
        ))}
      </button>
    </div>
  );
}

/** Anchor the dock at Cosmo's corner so the chat panel opens toward the middle of the screen. */
function dockStyle(p: { r: number; b: number }, left: boolean, top: boolean): React.CSSProperties {
  if (typeof window === "undefined") return { right: p.r, bottom: p.b };
  const st: React.CSSProperties = {};
  if (left) st.left = window.innerWidth - p.r - 96; else st.right = p.r;
  if (top) st.top = window.innerHeight - p.b - 96; else st.bottom = p.b;
  return st;
}

function clampPos(p: { r: number; b: number }) {
  if (typeof window === "undefined") return p;
  return { r: Math.min(Math.max(4, p.r), window.innerWidth - 100), b: Math.min(Math.max(4, p.b), window.innerHeight - 100) };
}

function MiniChat({ mode, setFace, pending, clearPending }: { mode: Mode; setFace: (f: Face) => void; pending: string | null; clearPending: () => void }) {
  const KEY = "studastra-astra-mini";
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { try { setMsgs(JSON.parse(sessionStorage.getItem(KEY) || "[]")); } catch { /* ignore */ } }, []);
  useEffect(() => { try { sessionStorage.setItem(KEY, JSON.stringify(msgs.slice(-30))); } catch { /* ignore */ } end.current?.scrollIntoView({ block: "end" }); }, [msgs]);

  useEffect(() => {
    if (pending && !busy) { const t = pending; clearPending(); void send(undefined, t, "Hint please 💡"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);

  async function send(e?: FormEvent, override?: string, shown?: string) {
    e?.preventDefault();
    const q = (override ?? input).trim();
    if (!q || busy) return;
    const history = msgs.filter((m) => !m.error).slice(-12).map(({ role, text }) => ({ role, text }));
    setMsgs((m) => [...m, { role: "user", text: q, show: shown }]);
    setInput(""); setBusy(true); setFace("think");
    try {
      const r = await fetch("/api/ask-ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: q, history, mode }) });
      const j = await r.json().catch(() => ({}));
      if (r.status === 401) throw new Error("Sign in first, then I can chat with you! 🙂");
      if (!r.ok) throw new Error(j.error || "Hmm, I couldn't answer right now. Try again?");
      setMsgs((m) => [...m, { role: "assistant", text: j.answer }]);
      setFace("talk"); window.setTimeout(() => setFace("idle"), 2500);
    } catch (err) {
      setMsgs((m) => [...m, { role: "assistant", text: err instanceof Error ? err.message : "Something went wrong.", error: true }]);
      setFace("wow"); window.setTimeout(() => setFace("idle"), 1500);
    } finally { setBusy(false); }
  }

  const last = msgs[msgs.length - 1];
  return (
    <div className="astra-chat">
      <div className="astra-msgs">
        {msgs.length === 0 && <p className="astra-empty">Ask me anything, in English, বাংলা or Banglish!</p>}
        {msgs.map((m, i) => (
          <div key={i} className={`astra-msg ${m.role} ${m.error ? "err" : ""}`}>{m.role === "assistant" ? <AstraMarkdown text={m.text} /> : (m.show ?? m.text)}</div>
        ))}
        {busy && <div className="astra-msg assistant typing">Cosmo is thinking<span>…</span></div>}
        {last?.role === "assistant" && /Tap Continue/.test(last.text) && !busy && (
          <button type="button" className="astra-cont" onClick={() => void send(undefined, "Continue")}>Continue ➜</button>
        )}
        <div ref={end} />
      </div>
      <form className="astra-input" onSubmit={send}>
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder={mode === "test" ? "Ask what a word means…" : "Type your doubt…"} aria-label="Message Cosmo" />
        <button disabled={busy || !input.trim()}>➤</button>
      </form>
    </div>
  );
}

function Voice({ mode, setFace, onEnd }: { mode: Mode; setFace: (f: Face) => void; onEnd: () => void }) {
  const live = useRef<AstraLive | null>(null);
  const [state, setState] = useState<LiveState | "idle">("idle");
  const [err, setErr] = useState("");
  const [caption, setCaption] = useState("");
  const [muted, setMuted] = useState(false);
  const [sharing, setSharing] = useState<"screen" | "camera" | null>(null);
  const astraLine = useRef("");

  const start = useCallback(async () => {
    setErr("");
    const l = new AstraLive({
      onState: (s, detail) => {
        setState(s);
        if (s === "speaking") setFace("talk");
        else if (s === "listening") setFace("idle");
        else if (s === "connecting") setFace("think");
        if (s === "error") setErr(detail || "Cosmo couldn't connect.");
      },
      onCaption: (who, text) => {
        if (who === "astra") { astraLine.current = (astraLine.current + text).slice(-220); setCaption(astraLine.current); }
        else { astraLine.current = ""; }
      },
    });
    live.current = l;
    try { await l.start(mode); }
    catch (e) {
      l.stop();
      setState("error");
      setErr(e instanceof Error ? (e.name === "NotAllowedError" ? "Please allow the microphone so Cosmo can hear you." : e.message) : "Cosmo couldn't connect.");
    }
  }, [mode, setFace]);

  useEffect(() => () => live.current?.stop(), []);

  const end = () => { live.current?.stop(); live.current = null; setFace("idle"); onEnd(); };

  return (
    <div className="astra-voice">
      {state === "idle" || state === "error" || state === "ended" ? (
        <>
          <p>Talk to me like a real tutor. Share your screen (or show your book with the camera) and I&apos;ll explain what&apos;s on it.</p>
          {mode === "test" && <p className="astra-warn">Test mode: I won&apos;t say any answers.</p>}
          {err && <p className="astra-err">{err}</p>}
          <button type="button" className="astra-call" onClick={() => void start()}>🎙️ {state === "idle" ? "Start talking" : "Call again"}</button>
        </>
      ) : (
        <>
          <div className={`astra-wave ${state}`}><i /><i /><i /><i /><i /></div>
          <p className="astra-state">{state === "connecting" ? "Connecting…" : state === "speaking" ? "Cosmo is speaking" : muted ? "You're muted" : "Listening… just talk"}</p>
          {caption && <p className="astra-caption">{caption}</p>}
          {err && <p className="astra-err">{err}</p>}
          {sharing && <p className="astra-warn">{sharing === "screen" ? "Cosmo tomar screen dekhche 👀" : "Cosmo tomar camera dekhche 👀"}</p>}
          <div className="astra-controls">
            <button type="button" onClick={() => { if (live.current) { live.current.muted = !muted; setMuted(!muted); } }}>{muted ? "🔇 Unmute" : "🎤 Mute"}</button>
            {(["screen", "camera"] as const).filter((k) => k === "camera" || AstraLive.canShareScreen()).map((k) => (
              <button key={k} type="button" onClick={async () => {
                if (!live.current) return;
                if (sharing === k) { live.current.stopScreen(); setSharing(null); return; }
                setErr("");
                try { await live.current.shareScreen(() => setSharing(null), k); setSharing(k); }
                catch (e) {
                  const n = e instanceof Error ? e.name : "";
                  if (n === "NotAllowedError" || n === "AbortError") setErr(k === "screen" ? "Screen share cancel hoyeche. Abar chap dao, tarpor 'Share' / 'Allow' dao." : "Camera er permission dao.");
                  else setErr(k === "screen" ? "Ei browser e screen share hochhe na. Camera diye dekhao 📷" : "Camera chalu kora gelo na.");
                }
              }}>{sharing === k ? "⏹ Stop" : k === "screen" ? "🖥️ Share screen" : "📷 Show with camera"}</button>
            ))}
            <button type="button" className="astra-end" onClick={end}>End</button>
          </div>
        </>
      )}
    </div>
  );
}

const css = `
.astra-dock{position:fixed;z-index:900;display:flex;flex-direction:column;align-items:flex-end;gap:8px;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;pointer-events:none}
.astra-dock>*{pointer-events:auto}
.astra-dock.left{align-items:flex-start}
.astra-dock.top{flex-direction:column-reverse}
.astra-me{touch-action:none;user-select:none;-webkit-user-select:none}
.astra-me:active{cursor:grabbing}
.astra-me{position:relative;width:96px;height:96px;border:0;background:none;padding:0;cursor:pointer;animation:astraFloat 3.6s ease-in-out infinite;filter:drop-shadow(0 8px 18px rgba(124,92,255,.45))}
.astra-me img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;opacity:0;transform:scale(.94);transition:opacity .28s ease,transform .28s ease}
.astra-me img.on{opacity:1;transform:scale(1)}
.astra-me.face-cheer{animation:astraHop .5s ease 3}
.astra-me:hover img.on{transform:scale(1.06) rotate(-2deg)}
.astra-bubble{max-width:230px;background:#fff;color:#1b1840;border-radius:16px 16px 4px 16px;padding:10px 13px;font-size:13.5px;line-height:1.4;box-shadow:0 10px 30px rgba(0,0,0,.35);cursor:pointer;animation:astraPop .35s cubic-bezier(.2,1.4,.4,1) both}
.astra-panel{width:min(370px,calc(100vw - 28px));max-height:min(560px,calc(100vh - 140px));display:flex;flex-direction:column;border-radius:20px;overflow:hidden;background:rgba(12,14,40,.97);border:1px solid rgba(160,140,255,.35);box-shadow:0 24px 70px rgba(0,0,0,.55);color:#f2efff;animation:astraPop .3s ease both}
.astra-head{display:flex;align-items:center;gap:8px;padding:12px 14px;background:linear-gradient(90deg,rgba(124,92,255,.35),rgba(242,196,109,.18))}
.astra-head b{font-size:16px}.astra-head span{font-size:12px;opacity:.75;flex:1}
.astra-head button{background:none;border:0;color:#fff;font-size:16px;cursor:pointer}
.astra-menu{padding:14px;display:flex;flex-direction:column;gap:10px}
.astra-menu p{margin:0 0 4px;font-size:14px}
.astra-menu button,.astra-menu a{display:flex;flex-direction:column;text-align:left;gap:2px;padding:12px 14px;border-radius:14px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.05);color:#fff;font-size:15px;font-weight:600;cursor:pointer;text-decoration:none}
.astra-menu button:hover,.astra-menu a:hover{border-color:#a48bff;background:rgba(164,139,255,.12)}
.astra-menu small{font-weight:400;font-size:12px;opacity:.7}
.astra-warn{font-size:12.5px!important;color:#ffd98a;background:rgba(242,196,109,.1);border:1px solid rgba(242,196,109,.3);border-radius:10px;padding:8px 10px}
.astra-err{font-size:13px;color:#ffb3b3}
.astra-chat{display:flex;flex-direction:column;min-height:0;flex:1}
.astra-msgs{flex:1;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:8px;min-height:240px}
.astra-empty{opacity:.65;font-size:13px;text-align:center;margin-top:30px}
.astra-msg{max-width:92%;padding:9px 12px;border-radius:14px;font-size:14px;line-height:1.5;overflow-wrap:anywhere}
.astra-msg.user{align-self:flex-end;background:#7c5cff;color:#fff;border-bottom-right-radius:4px}
.astra-msg.assistant{align-self:flex-start;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.08);border-bottom-left-radius:4px}
.astra-msg.err{color:#ffc9c9}
.astra-msg .ai-md p{margin:0 0 6px}.astra-msg .ai-md ol,.astra-msg .ai-md ul{margin:4px 0 6px;padding-left:18px}
.astra-msg .katex{font-size:1.05em}.am-math{overflow-x:auto;padding:4px 0}
.astra-msg.typing span{animation:astraBlink 1s infinite}
.astra-cont{align-self:flex-start;border:1px solid #a48bff;background:rgba(164,139,255,.15);color:#fff;border-radius:999px;padding:6px 14px;cursor:pointer}
.astra-input{display:flex;gap:8px;padding:10px;border-top:1px solid rgba(255,255,255,.08)}
.astra-input input{flex:1;min-width:0;border-radius:12px;border:1px solid rgba(255,255,255,.15);background:rgba(255,255,255,.06);color:#fff;padding:10px 12px;font-size:14px}
.astra-input button{border:0;border-radius:12px;background:#f2c46d;color:#2a1d03;font-weight:700;padding:0 14px;cursor:pointer}
.astra-input button:disabled{opacity:.5}
.astra-voice{padding:16px;display:flex;flex-direction:column;align-items:center;text-align:center;gap:10px}
.astra-voice p{margin:0;font-size:14px;line-height:1.5}
.astra-call{border:0;border-radius:999px;padding:12px 22px;font-size:16px;font-weight:700;background:linear-gradient(90deg,#7c5cff,#f2c46d);color:#fff;cursor:pointer}
.astra-wave{display:flex;gap:5px;align-items:center;height:40px}
.astra-wave i{width:6px;height:10px;border-radius:4px;background:#a48bff;animation:astraWave 1s ease-in-out infinite}
.astra-wave i:nth-child(2){animation-delay:.1s}.astra-wave i:nth-child(3){animation-delay:.2s}.astra-wave i:nth-child(4){animation-delay:.3s}.astra-wave i:nth-child(5){animation-delay:.4s}
.astra-wave.speaking i{background:#f2c46d;animation-duration:.55s}
.astra-wave.connecting i{animation:none;opacity:.4}
.astra-state{font-weight:600}
.astra-caption{font-size:13px!important;opacity:.85;background:rgba(255,255,255,.05);border-radius:12px;padding:8px 10px;max-height:90px;overflow:auto}
.astra-controls{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}
.astra-controls button{border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.06);color:#fff;border-radius:999px;padding:9px 14px;cursor:pointer;font-size:13.5px}
.astra-controls .astra-end{background:#e5484d;border-color:#e5484d}
@keyframes astraFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-7px)}}
@keyframes astraHop{0%,100%{transform:translateY(0)}50%{transform:translateY(-22px)}}
@keyframes astraPop{from{opacity:0;transform:translateY(10px) scale(.95)}to{opacity:1;transform:none}}
@keyframes astraWave{0%,100%{height:8px}50%{height:34px}}
@keyframes astraBlink{50%{opacity:.2}}
@media(max-width:560px){.astra-me{width:74px;height:74px}}
@media (prefers-reduced-motion: reduce){.astra-me,.astra-me.face-cheer,.astra-wave i{animation:none}}
`;
