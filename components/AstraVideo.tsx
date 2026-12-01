"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import AstraMarkdown from "@/components/AstraMarkdown";
import AstraDiagram, { type Shape } from "@/components/AstraDiagram";

/**
 * Free animated video lesson (AhaMotion-style), made from one of Astra's answers.
 * Astra first writes a teaching script: for each scene, what goes on the board,
 * a diagram he draws live, and what he SAYS (plain spoken words, the answer's own language).
 * He speaks with a natural AI voice, falling back to the browser's voice if needed,
 * and always ends with "Any doubt?". Everything plays in the browser; no video server.
 */

type Scene = { board: string; say: string; draw?: Shape[] };
const LANG_CODE: Record<string, string> = { bn: "bn-IN", hi: "hi-IN", en: "en-IN" };

function browserVoice(lang: string) {
  const vs = window.speechSynthesis.getVoices();
  return vs.find((v) => v.lang.toLowerCase() === lang.toLowerCase()) ?? vs.find((v) => v.lang.toLowerCase().startsWith(lang.slice(0, 2))) ?? undefined;
}

export default function AstraVideo({ text, onClose }: { text: string; onClose: () => void }) {
  const [scenes, setScenes] = useState<Scene[] | null>(null);
  const [lang, setLang] = useState("en");
  const [err, setErr] = useState("");
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const [progress, setProgress] = useState(0);
  const [sceneMs, setSceneMs] = useState(6000);
  const audioCache = useRef(new Map<number, Promise<string | null>>());
  const audio = useRef<HTMLAudioElement | null>(null);
  const tick = useRef(0);
  const run = useRef(0);

  // 1. Ask Astra to write the lesson script.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await fetch("/api/astra-video", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !Array.isArray(j.scenes) || !j.scenes.length) throw new Error(j.error || "Astra couldn't make the video right now.");
        if (alive) { setScenes(j.scenes); setLang(j.lang || "en"); }
      } catch (e) { if (alive) setErr(e instanceof Error ? e.message : "Something went wrong."); }
    })();
    return () => { alive = false; };
  }, [text]);

  const voiceFor = useCallback((idx: number) => {
    if (!scenes?.[idx]) return Promise.resolve(null);
    let p = audioCache.current.get(idx);
    if (!p) {
      p = fetch("/api/astra-tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: scenes[idx].say }) })
        .then((r) => (r.ok ? r.json() : null)).then((j) => (j?.audio as string) || null).catch(() => null);
      audioCache.current.set(idx, p);
    }
    return p;
  }, [scenes]);

  const stopSound = useCallback(() => {
    window.clearInterval(tick.current);
    audio.current?.pause();
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setSpeaking(false);
  }, []);

  // 2. Play the current scene: speak it, draw it, then move on.
  useEffect(() => {
    if (!scenes) return;
    const my = ++run.current;
    stopSound();
    setProgress(0);
    if (!playing) return;
    const scene = scenes[i];
    void voiceFor(i + 1); // get the next scene's voice ready
    const next = () => { if (run.current !== my) return; if (i < scenes.length - 1) setI(i + 1); else setPlaying(false); };
    const startTimer = (ms: number) => {
      setSceneMs(ms);
      const t0 = Date.now();
      tick.current = window.setInterval(() => setProgress(Math.min(1, (Date.now() - t0) / ms)), 100);
    };
    (async () => {
      const url = await voiceFor(i);
      if (run.current !== my) return;
      if (url) {
        const a = new Audio(url);
        audio.current = a;
        a.onloadedmetadata = () => startTimer((a.duration || 6) * 1000);
        a.onplay = () => setSpeaking(true);
        a.onended = () => { setSpeaking(false); window.setTimeout(next, 600); };
        a.onerror = () => { setSpeaking(false); window.setTimeout(next, 600); };
        a.play().catch(() => { setPlaying(false); });
        return;
      }
      // Fallback: the browser's own voice in the lesson's language.
      if ("speechSynthesis" in window) {
        const u = new SpeechSynthesisUtterance(scene.say);
        u.lang = LANG_CODE[lang] || "en-IN";
        const v = browserVoice(u.lang); if (v) u.voice = v;
        u.rate = 0.95;
        startTimer(Math.max(4000, scene.say.length * 70));
        u.onstart = () => setSpeaking(true);
        u.onend = () => { setSpeaking(false); window.setTimeout(next, 600); };
        window.speechSynthesis.speak(u);
      } else {
        startTimer(Math.max(4000, scene.say.length * 70));
        globalThis.setTimeout(next, Math.max(4000, scene.say.length * 70));
      }
    })();
    return stopSound;
  }, [i, playing, scenes, lang, voiceFor, stopSound]);

  useEffect(() => () => { run.current++; stopSound(); }, [stopSound]);

  const last = scenes ? i === scenes.length - 1 : false;
  const face = !scenes ? "think" : speaking ? "talk" : last && !playing ? "cheer" : "idle";
  const scene = scenes?.[i];
  const hasDraw = !!scene?.draw?.length;

  return (
    <div className="av-back" role="dialog" aria-label="Video explanation">
      <style>{css}</style>
      <div className="av-screen">
        <div className="av-stars" />
        <div className="av-top">
          <span>▶ Astra explains</span>
          <button type="button" onClick={() => { run.current++; stopSound(); onClose(); }} aria-label="Close">✕</button>
        </div>

        {!scenes && !err && (
          <div className="av-loading"><img src="/astra/think.webp" alt="" /><p>Astra is preparing your video…</p><div className="av-dots"><i /><i /><i /></div></div>
        )}
        {err && <div className="av-loading"><img src="/astra/wow.webp" alt="" /><p>{err}</p></div>}

        {scene && (
          <div className={`av-stage ${hasDraw ? "with-draw" : ""}`}>
            {hasDraw && <div key={`d${i}`} className="av-draw"><AstraDiagram shapes={scene.draw!} sceneMs={sceneMs} /></div>}
            <div key={`b${i}`} className="av-board">
              <span className="av-step">{last ? "Summary" : `Step ${i + 1} of ${scenes!.length}`}</span>
              <AstraMarkdown text={scene.board} />
            </div>
            <img className={`av-astra ${speaking ? "talking" : ""}`} src={`/astra/${face}.webp`} alt="" />
          </div>
        )}
        {scene && <p className="av-sub">{scene.say}</p>}

        <div className="av-bar"><div style={{ width: scenes ? `${((i + progress) / scenes.length) * 100}%` : "0%" }} /></div>
        <div className="av-ctrl">
          <button type="button" disabled={!scenes || i === 0} onClick={() => setI(i - 1)}>⏮</button>
          <button type="button" className="av-play" disabled={!scenes} onClick={() => { if (!playing && last) setI(0); setPlaying(!playing); }}>{playing ? "⏸ Pause" : last ? "↻ Replay" : "▶ Play"}</button>
          <button type="button" disabled={!scenes || last} onClick={() => setI(i + 1)}>⏭</button>
        </div>
      </div>
    </div>
  );
}

const css = `
.av-back{position:fixed;inset:0;z-index:1000;background:rgba(3,4,14,.85);backdrop-filter:blur(6px);display:grid;place-items:center;padding:14px}
.av-screen{position:relative;width:min(980px,100%);height:min(620px,92vh);border-radius:22px;overflow:hidden;background:radial-gradient(ellipse at 30% 0%,#2a2170,#0b0e2e 60%,#05061a);border:1px solid rgba(164,139,255,.35);box-shadow:0 30px 90px rgba(0,0,0,.6);display:flex;flex-direction:column;color:#f4f1ff}
.av-stars{position:absolute;inset:0;background-image:radial-gradient(1px 1px at 20% 30%,#fff8,transparent),radial-gradient(1px 1px at 70% 20%,#fff6,transparent),radial-gradient(1.5px 1.5px at 85% 70%,#fff7,transparent),radial-gradient(1px 1px at 40% 80%,#fff5,transparent),radial-gradient(1px 1px at 55% 50%,#fff4,transparent);pointer-events:none}
.av-top{position:relative;display:flex;justify-content:space-between;align-items:center;padding:12px 16px;font-size:13px;letter-spacing:2px;text-transform:uppercase;color:#f2c46d}
.av-top button{background:none;border:0;color:#fff;font-size:18px;cursor:pointer}
.av-loading{position:relative;flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;text-align:center;padding:20px}
.av-loading img{width:150px;height:150px;object-fit:contain;animation:avTalk 1.6s ease-in-out infinite}
.av-dots{display:flex;gap:6px}.av-dots i{width:8px;height:8px;border-radius:50%;background:#f2c46d;animation:avDot 1.2s infinite}.av-dots i:nth-child(2){animation-delay:.2s}.av-dots i:nth-child(3){animation-delay:.4s}
.av-stage{position:relative;flex:1;display:grid;grid-template-columns:1fr auto;align-items:center;gap:12px;padding:0 16px 6px;min-height:0}
.av-stage.with-draw{grid-template-columns:1.1fr 1fr auto}
.av-draw{height:100%;min-height:0;display:flex;align-items:center;justify-content:center;border-radius:18px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.08);animation:avIn .5s ease both}
.adg{width:100%;height:100%;max-height:100%}
.adg-draw{stroke-dasharray:1;stroke-dashoffset:1;stroke-linecap:round;animation-name:adgDraw;animation-fill-mode:forwards;animation-timing-function:ease-in-out}
.adg-fade{opacity:0;animation:adgFade .5s ease forwards}
.av-board{max-height:100%;overflow:auto;padding:16px 20px;border-radius:18px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1);font-size:clamp(14px,1.9vw,19px);line-height:1.6;animation:avIn .6s cubic-bezier(.2,.8,.2,1) both}
.av-board .ai-md p{margin:0 0 8px}.av-board .ai-md ol,.av-board .ai-md ul{padding-left:22px;margin:0}.av-board .ai-md h4{margin:0 0 8px;color:#f2c46d}
.av-board .ai-md li{opacity:0;animation:avLine .5s ease forwards}
.av-board .ai-md li:nth-child(1){animation-delay:.3s}.av-board .ai-md li:nth-child(2){animation-delay:1.3s}.av-board .ai-md li:nth-child(3){animation-delay:2.3s}.av-board .ai-md li:nth-child(4){animation-delay:3.3s}.av-board .ai-md li:nth-child(n+5){animation-delay:4.3s}
.av-step{display:inline-block;margin-bottom:8px;font-size:12px;padding:3px 10px;border-radius:999px;background:rgba(242,196,109,.15);color:#f2c46d}
.av-astra{width:clamp(80px,13vw,150px);align-self:end;object-fit:contain;filter:drop-shadow(0 8px 20px rgba(124,92,255,.5))}
.av-astra.talking{animation:avTalk .9s ease-in-out infinite}
.av-sub{position:relative;margin:0 16px 8px;padding:8px 12px;border-radius:12px;background:rgba(0,0,0,.35);font-size:14px;line-height:1.5;text-align:center;max-height:68px;overflow:auto}
.av-bar{position:relative;height:4px;background:rgba(255,255,255,.1)}.av-bar div{height:100%;background:linear-gradient(90deg,#7c5cff,#f2c46d);transition:width .1s linear}
.av-ctrl{position:relative;display:flex;justify-content:center;gap:10px;padding:10px}
.av-ctrl button{border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.06);color:#fff;border-radius:999px;padding:8px 16px;cursor:pointer;font-size:14px}
.av-ctrl button:disabled{opacity:.35}
.av-ctrl .av-play{background:#f2c46d;color:#2a1d03;border-color:#f2c46d;font-weight:700}
@keyframes avIn{from{opacity:0;transform:translateY(16px) scale(.98)}to{opacity:1;transform:none}}
@keyframes avLine{from{opacity:0;transform:translateX(-10px)}to{opacity:1;transform:none}}
@keyframes avTalk{0%,100%{transform:translateY(0) rotate(0)}50%{transform:translateY(-4px) rotate(-1.5deg)}}
@keyframes avDot{0%,80%,100%{opacity:.3}40%{opacity:1}}
@keyframes adgDraw{to{stroke-dashoffset:0}}
@keyframes adgFade{to{opacity:1}}
@media(max-width:700px){.av-screen{height:92vh}.av-stage,.av-stage.with-draw{grid-template-columns:1fr;grid-template-rows:auto 1fr;align-items:start;overflow:auto}.av-draw{height:200px}.av-astra{position:absolute;right:8px;bottom:0;width:72px}}
`;
