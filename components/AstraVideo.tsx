"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AstraMarkdown from "@/components/AstraMarkdown";

/**
 * Free "video solution": Astra's answer played as an animated whiteboard lesson,
 * one step at a time, read aloud by the browser's own voice. Nothing is rendered
 * on a server, so it costs nothing and starts instantly.
 */

function splitSteps(text: string): string[] {
  const clean = text.replace(/\*\(Tap Continue[^)]*\)\*/g, "").trim();
  const blocks: string[] = [];
  let cur: string[] = [];
  let inMath = false;
  for (const line of clean.split("\n")) {
    const t = line.trim();
    if (t.startsWith("$$") && !(t.length > 2 && t.endsWith("$$"))) inMath = !inMath;
    const startsStep = !inMath && (/^(\d+[.)]|#{1,4}\s|[-*•]\s)/.test(t) || /^\*\*(final answer|step|answer)/i.test(t));
    if ((!t && !inMath) || startsStep) {
      if (cur.join("").trim()) blocks.push(cur.join("\n"));
      cur = t ? [line] : [];
    } else cur.push(line);
  }
  if (cur.join("").trim()) blocks.push(cur.join("\n"));
  // Merge tiny fragments so each scene has something to say.
  const out: string[] = [];
  for (const b of blocks) {
    if (out.length && (out[out.length - 1].length < 60 || b.length < 25)) out[out.length - 1] += "\n\n" + b;
    else out.push(b);
  }
  return out.slice(0, 14);
}

function speakable(md: string): string {
  return md
    .replace(/\$\$?([^$]+)\$\$?/g, (_, tex: string) => tex
      .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, "$1 by $2")
      .replace(/\\sqrt\{([^}]*)\}/g, "root of $1")
      .replace(/\^\{?2\}?/g, " squared").replace(/\^\{?3\}?/g, " cubed").replace(/\^\{?([^}\s]+)\}?/g, " to the power $1")
      .replace(/_\{?([^}\s]+)\}?/g, " $1")
      .replace(/\\times|\\cdot/g, " times ").replace(/\\Rightarrow|\\implies/g, ", so ")
      .replace(/\\(alpha|beta|gamma|theta|lambda|mu|pi|omega|Delta|delta|sigma)/g, " $1 ")
      .replace(/[{}\\]/g, " ").replace(/=/g, " equals ").replace(/\+/g, " plus ").replace(/-/g, " minus "))
    .replace(/[*#`>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function pickVoice(text: string): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  const bn = /[\u0980-\u09FF]/.test(text);
  const hi = /[\u0900-\u097F]/.test(text);
  const want = bn ? "bn" : hi ? "hi" : "en-IN";
  return voices.find((v) => v.lang.toLowerCase().startsWith(want.toLowerCase()))
    ?? voices.find((v) => v.lang.toLowerCase().startsWith(want.slice(0, 2)))
    ?? voices.find((v) => v.lang.startsWith("en"));
}

export default function AstraVideo({ text, onClose }: { text: string; onClose: () => void }) {
  const steps = useMemo(() => splitSteps(text), [text]);
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [progress, setProgress] = useState(0);
  const timer = useRef<number>(0);
  const hasVoice = typeof window !== "undefined" && "speechSynthesis" in window;

  const stopAll = useCallback(() => {
    window.clearInterval(timer.current);
    if (hasVoice) window.speechSynthesis.cancel();
  }, [hasVoice]);

  useEffect(() => {
    stopAll();
    setProgress(0);
    if (!playing) return;
    const said = speakable(steps[i] ?? "");
    const est = Math.max(3500, said.length * 65);
    const startAt = Date.now();
    let spoken = false;
    const next = () => { if (i < steps.length - 1) setI(i + 1); else setPlaying(false); };
    if (hasVoice && said) {
      const u = new SpeechSynthesisUtterance(said);
      const v = pickVoice(said);
      if (v) { u.voice = v; u.lang = v.lang; }
      u.rate = 0.98;
      u.onend = () => { spoken = true; window.setTimeout(next, 700); };
      window.speechSynthesis.speak(u);
    }
    timer.current = window.setInterval(() => {
      const p = Math.min(1, (Date.now() - startAt) / est);
      setProgress(p);
      if (p >= 1 && (!hasVoice || !said)) { window.clearInterval(timer.current); next(); }
      if (p >= 1 && spoken) window.clearInterval(timer.current);
    }, 100);
    return stopAll;
  }, [i, playing, steps, hasVoice, stopAll]);

  useEffect(() => () => stopAll(), [stopAll]);

  return (
    <div className="av-back" role="dialog" aria-label="Video explanation">
      <style>{css}</style>
      <div className="av-screen">
        <div className="av-stars" />
        <div className="av-top">
          <span>▶ Astra explains</span>
          <button type="button" onClick={() => { stopAll(); onClose(); }} aria-label="Close">✕</button>
        </div>
        <div className="av-stage">
          <div key={i} className="av-board">
            <span className="av-step">Step {i + 1} of {steps.length}</span>
            <AstraMarkdown text={steps[i] ?? ""} />
          </div>
          <img className={`av-astra ${playing ? "talking" : ""}`} src={i === steps.length - 1 && !playing ? "/astra/cheer.webp" : playing ? "/astra/talk.webp" : "/astra/idle.webp"} alt="" />
        </div>
        <div className="av-bar"><div style={{ width: `${((i + progress) / steps.length) * 100}%` }} /></div>
        <div className="av-ctrl">
          <button type="button" disabled={i === 0} onClick={() => setI(i - 1)}>⏮</button>
          <button type="button" className="av-play" onClick={() => { if (!playing && i === steps.length - 1) setI(0); setPlaying(!playing); }}>{playing ? "⏸ Pause" : i === steps.length - 1 ? "↻ Replay" : "▶ Play"}</button>
          <button type="button" disabled={i === steps.length - 1} onClick={() => setI(i + 1)}>⏭</button>
        </div>
      </div>
    </div>
  );
}

const css = `
.av-back{position:fixed;inset:0;z-index:1000;background:rgba(3,4,14,.82);backdrop-filter:blur(6px);display:grid;place-items:center;padding:16px}
.av-screen{position:relative;width:min(900px,100%);aspect-ratio:16/9;max-height:92vh;border-radius:22px;overflow:hidden;background:radial-gradient(ellipse at 30% 0%,#2a2170,#0b0e2e 60%,#05061a);border:1px solid rgba(164,139,255,.35);box-shadow:0 30px 90px rgba(0,0,0,.6);display:flex;flex-direction:column;color:#f4f1ff}
.av-stars{position:absolute;inset:0;background-image:radial-gradient(1px 1px at 20% 30%,#fff8,transparent),radial-gradient(1px 1px at 70% 20%,#fff6,transparent),radial-gradient(1.5px 1.5px at 85% 70%,#fff7,transparent),radial-gradient(1px 1px at 40% 80%,#fff5,transparent),radial-gradient(1px 1px at 55% 50%,#fff4,transparent);pointer-events:none}
.av-top{position:relative;display:flex;justify-content:space-between;align-items:center;padding:12px 16px;font-size:13px;letter-spacing:2px;text-transform:uppercase;color:#f2c46d}
.av-top button{background:none;border:0;color:#fff;font-size:18px;cursor:pointer}
.av-stage{position:relative;flex:1;display:flex;align-items:center;gap:12px;padding:0 16px 8px;min-height:0}
.av-board{flex:1;max-height:100%;overflow:auto;padding:18px 22px;border-radius:18px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1);font-size:clamp(14px,2.1vw,20px);line-height:1.6;animation:avIn .6s cubic-bezier(.2,.8,.2,1) both}
.av-board .ai-md p{margin:0 0 8px}.av-board .ai-md ol,.av-board .ai-md ul{padding-left:22px;margin:0}
.av-board .katex{font-size:1.1em}
.av-step{display:inline-block;margin-bottom:8px;font-size:12px;padding:3px 10px;border-radius:999px;background:rgba(242,196,109,.15);color:#f2c46d}
.av-astra{width:clamp(80px,18%,170px);align-self:flex-end;object-fit:contain;filter:drop-shadow(0 8px 20px rgba(124,92,255,.5))}
.av-astra.talking{animation:avTalk .9s ease-in-out infinite}
.av-bar{position:relative;height:4px;background:rgba(255,255,255,.1)}.av-bar div{height:100%;background:linear-gradient(90deg,#7c5cff,#f2c46d);transition:width .1s linear}
.av-ctrl{position:relative;display:flex;justify-content:center;gap:10px;padding:10px}
.av-ctrl button{border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.06);color:#fff;border-radius:999px;padding:8px 16px;cursor:pointer;font-size:14px}
.av-ctrl button:disabled{opacity:.35}
.av-ctrl .av-play{background:#f2c46d;color:#2a1d03;border-color:#f2c46d;font-weight:700}
@keyframes avIn{from{opacity:0;transform:translateY(16px) scale(.98)}to{opacity:1;transform:none}}
@keyframes avTalk{0%,100%{transform:translateY(0) rotate(0)}50%{transform:translateY(-4px) rotate(-1.5deg)}}
@media(max-width:640px){.av-screen{aspect-ratio:auto;height:80vh}.av-stage{flex-direction:column}.av-astra{width:90px;align-self:flex-end}}
`;
