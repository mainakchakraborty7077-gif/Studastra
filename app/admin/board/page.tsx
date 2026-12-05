"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Board, OUT_H, OUT_W, SIDE_W, circleBox, type Corner } from "@/lib/board";
import { BoardLink, type LinkPeer, type Pen } from "@/lib/boardSync";
import { BoardSurface, BoardToolbar, defaultPen, type Guide } from "@/components/BoardKit";

/**
 * Writing pad: open on a phone or tablet signed in with the educator's admin account.
 * Strokes go to the Live Class studio's board on the laptop (and the laptop's strokes
 * come back here); the laptop does the camera / screen and the streaming.
 */
export default function WritingPadPage() {
  const [status, setStatus] = useState<"checking" | "signin" | "denied" | "ok">("checking");
  const [board, setBoard] = useState<Board | null>(null);
  const [link, setLink] = useState<BoardLink | null>(null);
  const [online, setOnline] = useState(false);
  const [studios, setStudios] = useState<LinkPeer[]>([]);
  const [pen, setPen] = useState<Pen>(defaultPen);
  const [portrait, setPortrait] = useState(false);
  const [fs, setFs] = useState(false);
  const [full, setFull] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    let gone = false;
    let l: BoardLink | null = null;
    let b: Board | null = null;
    void (async () => {
      const s = createClient();
      const { data: { user } } = await s.auth.getUser();
      if (gone) return;
      if (!user) { setStatus("signin"); return; }
      const { data } = await s.from("profiles").select("role").eq("id", user.id).maybeSingle();
      if (gone) return;
      if (data?.role !== "admin") { setStatus("denied"); return; }
      b = new Board();
      const ua = navigator.userAgent;
      const device = /iPad|Macintosh/.test(ua) && navigator.maxTouchPoints > 1 ? "iPad" : /iPhone/.test(ua) ? "iPhone" : /Android/.test(ua) ? (/Mobile/.test(ua) ? "Android phone" : "Android tablet") : "Device";
      l = new BoardLink(s, user.id, "pad", b, device);
      l.onPeers = (p) => setStudios(p.filter((x) => x.role === "studio"));
      l.onStatus = setOnline;
      setBoard(b); setLink(l); setStatus("ok");
    })();
    return () => { gone = true; l?.close(); b?.destroy(); };
  }, []);

  // The studio streams a 1280x720 frame (960x720 for "Board + camera (side)"). The pad's
  // board fills the whole screen around that frame; a dashed box shows what students see.
  const studio = studios[0];
  const studioCam = !!studio?.cam;
  const fw = studioCam ? SIDE_W : OUT_W, fh = OUT_H;
  const [size, setSize] = useState<{ w: number; h: number }>({ w: OUT_W, h: OUT_H });

  useEffect(() => { if (!err) return; const t = window.setTimeout(() => setErr(""), 5000); return () => window.clearTimeout(t); }, [err]);

  // Size the board canvas to the space the toolbar leaves (any shape), keeping the studio frame inside it.
  useEffect(() => {
    const fit = () => {
      setPortrait(window.innerHeight > window.innerWidth);
      const el = stage.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.width < 10 || r.height < 10) return;
      const k = Math.min(r.width / fw, r.height / fh); // CSS px per output px
      setSize({ w: Math.max(fw, Math.round(r.width / k)), h: Math.max(fh, Math.round(r.height / k)) });
    };
    fit();
    const ro = typeof ResizeObserver !== "undefined" && stage.current ? new ResizeObserver(fit) : null;
    if (ro && stage.current) ro.observe(stage.current);
    window.addEventListener("resize", fit);
    window.addEventListener("orientationchange", fit);
    return () => { ro?.disconnect(); window.removeEventListener("resize", fit); window.removeEventListener("orientationchange", fit); };
  }, [status, fw, fh, full]);
  useEffect(() => {
    if (!board) return;
    board.frame = { w: fw, h: fh };
    board.setSize(size.w, size.h);
  }, [board, size, fw, fh]);

  // Stop the page itself from scrolling / bouncing while writing.
  useEffect(() => {
    const html = document.documentElement, body = document.body;
    const prev = [html.style.overflow, body.style.overflow, body.style.overscrollBehavior, html.style.overscrollBehavior];
    html.style.overflow = "hidden"; body.style.overflow = "hidden"; body.style.overscrollBehavior = "none"; html.style.overscrollBehavior = "none";
    return () => { html.style.overflow = prev[0]; body.style.overflow = prev[1]; body.style.overscrollBehavior = prev[2]; html.style.overscrollBehavior = prev[3]; };
  }, []);

  useEffect(() => {
    const d = document as Document & { webkitFullscreenElement?: Element };
    const on = () => { const now = !!(d.fullscreenElement || d.webkitFullscreenElement); setFs(now); if (!now) setFull(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setFull(false); };
    document.addEventListener("fullscreenchange", on);
    document.addEventListener("webkitfullscreenchange", on);
    window.addEventListener("keydown", key);
    return () => { document.removeEventListener("fullscreenchange", on); document.removeEventListener("webkitfullscreenchange", on); window.removeEventListener("keydown", key); };
  }, []);

  async function toggleFullscreen() {
    const d = document as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    const inFs = !!(d.fullscreenElement || d.webkitFullscreenElement);
    if (full || inFs) {
      setFull(false);
      try { if (inFs) { if (d.exitFullscreen) await d.exitFullscreen(); else d.webkitExitFullscreen?.(); } } catch { /* ignore */ }
      return;
    }
    // Hide everything but the board and the tools, even where real full screen is not allowed (iPhone).
    setFull(true);
    try {
      if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: "hide" }); else el.webkitRequestFullscreen?.();
    } catch { /* not supported: the fixed overlay is used */ }
  }

  if (status !== "ok" || !board) {
    return (
      <main className="pd-gate">
        <style>{css}</style>
        {status === "checking" && <p>Checking access…</p>}
        {status === "signin" && <><h1>Writing pad</h1><p>Sign in with your educator (admin) account on this device, then open the Writing pad again.</p><Link className="pd-btn" href="/admin/login">Sign in</Link></>}
        {status === "denied" && <><h1>Admins only</h1><p>This account does not have admin access.</p><Link className="pd-btn" href="/dashboard">Go to dashboard</Link></>}
      </main>
    );
  }

  const state = !online ? "Connecting…" : !studio ? "Waiting for the Live Class studio — open Admin → Live Class on your laptop" : studio.title ? `Connected to ${studio.title}` : "Connected to the studio · class not started yet";
  // Guides (never streamed): the area students see, and the teacher's camera circle in it.
  const ox = (size.w - fw) / 2, oy = (size.h - fh) / 2;
  const guides: Guide[] = [];
  if (size.w - fw > 24 || size.h - fh > 24) guides.push({ kind: "rect", x: ox, y: oy, w: fw, h: fh, label: "Students see this area" });
  if (studio?.circle) { const c = circleBox(studio.circle as Corner, fw, fh); guides.push({ kind: "circle", x: ox + c.x, y: oy + c.y, w: c.d, h: c.d, label: "Camera" }); }
  const isFull = full || fs;

  return (
    <main className={`pd ${portrait ? "portrait" : "landscape"} ${isFull ? "full" : ""}`}>
      <style>{css}</style>
      {!isFull && (
        <header className="pd-top">
          <Link href="/admin" className="pd-back" aria-label="Back to admin">←</Link>
          <span className={`pd-dot ${online && studio ? "on" : ""}`} />
          <span className="pd-state">{state}</span>
          <button type="button" className="pd-fs" onClick={() => void toggleFullscreen()}>⛶ Full screen</button>
        </header>
      )}
      {err && <p className="pd-err" role="alert">{err}</p>}
      <div className="pd-main">
        <aside className="pd-tools">
          {isFull && <span className={`pd-dot pd-dot-in ${online && studio ? "on" : ""}`} title={state} />}
          <BoardToolbar board={board} link={link} pen={pen} setPen={setPen} onError={setErr} big />
        </aside>
        <div className="pd-stage" ref={stage}>
          <BoardSurface board={board} link={link} pen={pen} setPen={setPen} onError={setErr} fill guides={guides} />
          {isFull && <button type="button" className="pd-exit" onClick={() => void toggleFullscreen()} aria-label="Exit full screen">✕</button>}
        </div>
      </div>
    </main>
  );
}

const css = `
.pd,.pd-gate{position:fixed;inset:0;height:100vh;height:100dvh;background:#0a1016;color:#e8f1f5;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-user-select:none;user-select:none;overscroll-behavior:none}
.pd{display:flex;flex-direction:column;overflow:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);box-sizing:border-box;z-index:100}
.pd-gate{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;text-align:center;padding:24px}
.pd-gate h1{margin:0;font-size:26px}
.pd-gate p{margin:0;color:rgba(232,241,245,.7);max-width:420px;line-height:1.5}
.pd-btn{margin-top:8px;padding:12px 22px;border-radius:12px;background:#22d3ee;color:#04222a;font-weight:600;text-decoration:none}
.pd-top{display:flex;align-items:center;gap:8px;padding:3px 8px;flex:none;height:36px;box-sizing:border-box}
.pd-back{color:rgba(232,241,245,.75);text-decoration:none;font-size:18px;padding:2px 6px}
.pd-dot{width:10px;height:10px;border-radius:50%;background:#f59e0b;flex:none}
.pd-dot.on{background:#22c55e;box-shadow:0 0 8px #22c55e}
.pd-dot-in{display:block;margin:4px auto}
.pd-state{flex:1;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pd-fs{padding:5px 10px;border-radius:9px;border:1px solid rgba(255,255,255,.18);background:none;color:#e8f1f5;font-size:13px;font-family:inherit;white-space:nowrap}
.pd-err{margin:0 8px 4px;font-size:13px;color:#fda4af;flex:none}
.pd-main{flex:1;min-height:0;min-width:0;display:flex}
.pd.portrait .pd-main{flex-direction:column}
.pd-tools{flex:none;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;scrollbar-width:none}
.pd-tools::-webkit-scrollbar{display:none}
.pd.landscape .pd-tools{width:98px;overflow-y:auto;overflow-x:hidden;touch-action:pan-y;padding:0 4px 4px}
.pd.landscape .pd-tools .bk-bar{flex-direction:column;flex-wrap:nowrap;align-items:stretch;gap:6px}
.pd.landscape .pd-tools .bk-grp{flex-wrap:wrap;justify-content:center;gap:3px;padding:3px}
.pd.landscape .pd-tools .bk-pg{width:100%}
.pd.portrait .pd-tools{overflow-x:auto;overflow-y:hidden;touch-action:pan-x;padding:0 4px 4px}
.pd.portrait .pd-tools .bk-bar{flex-wrap:nowrap;gap:6px;width:max-content}
.pd.portrait .pd-tools .bk-grp{flex:none;padding:3px;gap:3px}
.pd.portrait.full .pd-tools{padding-top:4px;display:flex;align-items:center;gap:6px}
.pd .bk-bar.big button{min-width:40px;height:40px;font-size:18px;border-radius:10px;padding:0 6px}
.pd .bk-bar.big .bk-sw{min-width:28px;width:28px;height:28px}
.pd .bk-bar.big .bk-bg{min-width:30px;width:30px;height:30px}
.pd .bk-bar.big .bk-zoom{font-size:13px;min-width:48px}
.pd-stage{flex:1;min-width:0;min-height:0;position:relative;overflow:hidden;touch-action:none;background:#fff}
.pd-stage .bk-surface{position:absolute;inset:0}
.pd-exit{position:absolute;right:8px;top:8px;z-index:5;width:38px;height:38px;border-radius:50%;border:1px solid rgba(15,23,42,.2);background:rgba(10,16,22,.75);color:#fff;font-size:16px;display:grid;place-items:center;padding:0;cursor:pointer}
`;
