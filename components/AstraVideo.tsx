"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import AstraMarkdown from "@/components/AstraMarkdown";
import AstraDiagram, { type Shape } from "@/components/AstraDiagram";
import ParticleText from "@/components/ParticleText";
import GalaxySwirl from "@/components/GalaxySwirl";

const GALAXY = ["#ffd27a", "#ff8fc7", "#a48bff", "#7ee8ff", "#ffffff"];
const BLOOM = ["#ffd27a", "#ff9f43", "#ff6b9a", "#c9a7ff", "#fff3c4"];

/**
 * Free animated video lesson (AhaMotion-style), made from one of Cosmo's answers.
 * Cosmo first writes a teaching script: for each scene, what goes on the board,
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
  const [title, setTitle] = useState("");
  // intro: the topic blooms like a flower before the lesson; outro: "Any doubt?" swirls in as a galaxy.
  const [intro, setIntro] = useState(true);
  const [petals, setPetals] = useState(0);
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

  // 1. Ask Cosmo to write the lesson script.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await fetch("/api/astra-video", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !Array.isArray(j.scenes) || !j.scenes.length) throw new Error(j.error || "Cosmo couldn't make the video right now.");
        if (alive) { setScenes(j.scenes); setLang(j.lang || "en"); setTitle(j.title || "Let's learn"); window.setTimeout(() => alive && setIntro(false), 3400); }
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
    if (!scenes || intro) return;
    const my = ++run.current;
    setPetals((n) => n + 1);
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
  }, [i, playing, scenes, lang, voiceFor, stopSound, intro]);

  useEffect(() => () => { run.current++; stopSound(); }, [stopSound]);

  const last = scenes ? i === scenes.length - 1 : false;
  const face = !scenes ? "think" : speaking ? "talk" : last && !playing ? "cheer" : "idle";
  const scene = scenes?.[i];
  const hasDraw = !!scene?.draw?.length;

  return (
    <div className="av-back" role="dialog" aria-label="Video explanation">
      <style>{css}</style>
      <GalaxySwirl colors={GALAXY} arms={5} count={1400} />
      <div className="av-screen">
        <div className="av-nebula" />
        {petals > 0 && !intro && <div key={petals} className="av-petals" aria-hidden>{Array.from({ length: 12 }, (_, k) => <i key={k} style={{ ["--k" as string]: k }} />)}</div>}
        <div className="av-top">
          <span>▶ Cosmo explains</span>
          <button type="button" onClick={() => { run.current++; stopSound(); onClose(); }} aria-label="Close">✕</button>
        </div>

        {!scenes && !err && (
          <div className="av-loading"><img src="/astra/think.webp" alt="" /><p>Cosmo is preparing your video…</p><div className="av-dots"><i /><i /><i /></div></div>
        )}
        {err && <div className="av-loading"><img src="/astra/wow.webp" alt="" /><p>{err}</p></div>}

        {scenes && intro && (
          <div className="av-intro">
            <ParticleText text={title} palette={BLOOM} mode="bloom" height={170} ariaLabel={title} />
            <p>Cosmo explains ✨</p>
          </div>
        )}

        {scene && !intro && last && !playing && (
          <div className="av-outro"><ParticleText text="Any doubt?" palette={GALAXY} mode="galaxy" height={140} ariaLabel="Any doubt?" /></div>
        )}

        {scene && !intro && (
          <div className={`av-stage ${hasDraw ? "with-draw" : ""}`}>
            {hasDraw && <div key={`d${i}`} className="av-draw"><AstraDiagram shapes={scene.draw!} sceneMs={sceneMs} /></div>}
            <div key={`b${i}`} className="av-board">
              <span className="av-step">{last ? "Summary" : `Step ${i + 1} of ${scenes!.length}`}</span>
              <AstraMarkdown text={scene.board} />
            </div>
            <img className={`av-astra ${speaking ? "talking" : ""}`} src={`/astra/${face}.webp`} alt="" />
          </div>
        )}
        {scene && !intro && <p className="av-sub">{scene.say}</p>}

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
.av-back{position:fixed;inset:0;z-index:1000;background:#05040f;display:grid;place-items:center;padding:14px}
.av-screen{position:relative;z-index:1;width:min(980px,100%);height:min(620px,92vh);border-radius:26px;overflow:hidden;background:linear-gradient(160deg,rgba(40,22,80,.72),rgba(16,10,40,.78) 55%,rgba(60,16,60,.7));backdrop-filter:blur(3px);border:1px solid rgba(255,210,122,.28);box-shadow:0 30px 90px rgba(0,0,0,.6);display:flex;flex-direction:column;color:#f4f1ff}
.av-nebula{position:absolute;inset:-20%;background:radial-gradient(closest-side at 25% 30%,rgba(255,111,180,.28),transparent),radial-gradient(closest-side at 80% 25%,rgba(126,232,255,.2),transparent),radial-gradient(closest-side at 60% 85%,rgba(255,210,122,.22),transparent);animation:avNebula 22s ease-in-out infinite alternate;pointer-events:none}
.av-petals{position:absolute;left:50%;top:48%;width:0;height:0;z-index:3;pointer-events:none}
.av-petals i{position:absolute;left:-14px;top:-60px;width:28px;height:60px;border-radius:50% 50% 50% 50%/70% 70% 30% 30%;transform-origin:14px 60px;background:linear-gradient(180deg,#ffd27a,#ff6b9a 60%,rgba(164,139,255,0));opacity:0;filter:blur(.3px) drop-shadow(0 0 10px rgba(255,150,200,.8));animation:avPetal 1.1s cubic-bezier(.2,.8,.2,1) forwards;--r:calc(var(--k) * 30deg)}
.av-intro,.av-outro{position:relative;z-index:2;flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;animation:avIn .6s ease both}
.av-intro p{margin:0;color:#ffd27a;letter-spacing:3px;text-transform:uppercase;font-size:13px}
.av-outro{position:absolute;inset:40px 0 110px;background:radial-gradient(closest-side,rgba(5,4,15,.85),transparent);flex:none}
.av-top{position:relative;z-index:2;display:flex;justify-content:space-between;align-items:center;padding:12px 16px;font-size:13px;letter-spacing:2px;text-transform:uppercase;color:#f2c46d}
.av-top button{background:none;border:0;color:#fff;font-size:18px;cursor:pointer}
.av-loading{position:relative;flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;text-align:center;padding:20px}
.av-loading img{width:150px;height:150px;object-fit:contain;animation:avTalk 1.6s ease-in-out infinite}
.av-dots{display:flex;gap:6px}.av-dots i{width:8px;height:8px;border-radius:50%;background:#f2c46d;animation:avDot 1.2s infinite}.av-dots i:nth-child(2){animation-delay:.2s}.av-dots i:nth-child(3){animation-delay:.4s}
.av-stage{position:relative;z-index:2;flex:1;display:grid;grid-template-columns:1fr auto;align-items:center;gap:12px;padding:0 16px 6px;min-height:0}
.av-stage.with-draw{grid-template-columns:1.1fr 1fr auto}
.av-draw{height:100%;min-height:0;display:flex;align-items:center;justify-content:center;border-radius:20px;background:radial-gradient(circle at 50% 40%,rgba(164,139,255,.16),rgba(255,255,255,.02));border:1px solid rgba(126,232,255,.22);animation:avIn .5s ease both}
.adg{width:100%;height:100%;max-height:100%}
.adg-draw{stroke-dasharray:1;stroke-dashoffset:1;stroke-linecap:round;animation-name:adgDraw;animation-fill-mode:forwards;animation-timing-function:ease-in-out}
.adg-fade{opacity:0;animation:adgFade .5s ease forwards}
.av-board{max-height:100%;overflow:auto;padding:18px 22px;border-radius:20px;background:linear-gradient(150deg,rgba(255,255,255,.1),rgba(255,255,255,.03));border:1px solid rgba(255,210,122,.3);box-shadow:0 0 40px rgba(255,111,180,.12),inset 0 1px 0 rgba(255,255,255,.15);font-size:clamp(14px,1.9vw,19px);line-height:1.6;animation:avIn .6s cubic-bezier(.2,.8,.2,1) both}
.av-board .ai-md p{margin:0 0 8px}.av-board .ai-md ol,.av-board .ai-md ul{padding-left:22px;margin:0}.av-board .ai-md h4{margin:0 0 8px;color:#f2c46d}
.av-board .ai-md li{opacity:0;animation:avLine .5s ease forwards}
.av-board .ai-md li:nth-child(1){animation-delay:.3s}.av-board .ai-md li:nth-child(2){animation-delay:1.3s}.av-board .ai-md li:nth-child(3){animation-delay:2.3s}.av-board .ai-md li:nth-child(4){animation-delay:3.3s}.av-board .ai-md li:nth-child(n+5){animation-delay:4.3s}
.av-step{display:inline-block;margin-bottom:8px;font-size:12px;padding:3px 10px;border-radius:999px;background:rgba(242,196,109,.15);color:#f2c46d}
.av-astra{width:clamp(80px,13vw,150px);align-self:end;object-fit:contain;filter:drop-shadow(0 8px 20px rgba(124,92,255,.5))}
.av-astra.talking{animation:avTalk .9s ease-in-out infinite}
.av-sub{position:relative;z-index:2;margin:0 16px 8px;padding:8px 12px;border-radius:12px;background:rgba(0,0,0,.35);font-size:14px;line-height:1.5;text-align:center;max-height:68px;overflow:auto}
.av-bar{position:relative;z-index:2;height:4px;background:rgba(255,255,255,.1)}.av-bar div{height:100%;background:linear-gradient(90deg,#a48bff,#ff6b9a,#ffd27a);box-shadow:0 0 12px #ff8fc7;transition:width .1s linear}
.av-ctrl{position:relative;z-index:2;display:flex;justify-content:center;gap:10px;padding:10px}
.av-ctrl button{border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.06);color:#fff;border-radius:999px;padding:8px 16px;cursor:pointer;font-size:14px}
.av-ctrl button:disabled{opacity:.35}
.av-ctrl .av-play{background:#f2c46d;color:#2a1d03;border-color:#f2c46d;font-weight:700}
@keyframes avPetal{0%{opacity:0;transform:rotate(var(--r)) translateY(0) scale(.2)}35%{opacity:1}100%{opacity:0;transform:rotate(calc(var(--r) + 40deg)) translateY(-140px) scale(1.3)}}
@keyframes avNebula{to{transform:translate(4%,3%) rotate(8deg) scale(1.08)}}
@keyframes avIn{from{opacity:0;transform:translateY(16px) scale(.98)}to{opacity:1;transform:none}}
@keyframes avLine{from{opacity:0;transform:translateX(-10px)}to{opacity:1;transform:none}}
@keyframes avTalk{0%,100%{transform:translateY(0) rotate(0)}50%{transform:translateY(-4px) rotate(-1.5deg)}}
@keyframes avDot{0%,80%,100%{opacity:.3}40%{opacity:1}}
@keyframes adgDraw{to{stroke-dashoffset:0}}
@keyframes adgFade{to{opacity:1}}
@media(max-width:700px){.av-screen{height:92vh}.av-stage,.av-stage.with-draw{grid-template-columns:1fr;grid-template-rows:auto 1fr;align-items:start;overflow:auto}.av-draw{height:200px}.av-astra{position:absolute;right:8px;bottom:0;width:72px}}
`;
