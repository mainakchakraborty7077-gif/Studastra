"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Board, OUT_H, OUT_W, SIDE_W } from "@/lib/board";
import { BoardLink, type LinkPeer, type Pen } from "@/lib/boardSync";
import { BoardSurface, BoardToolbar, defaultPen } from "@/components/BoardKit";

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
  const stage = useRef<HTMLDivElement>(null);
  const [boxW, setBoxW] = useState<number | null>(null);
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

  // The studio's "Board + camera (side)" streams a 4:3 board: write on the same shape.
  const studioCam = !!studios[0]?.cam;
  useEffect(() => { board?.setSize(studioCam ? SIDE_W : OUT_W, OUT_H); }, [board, studioCam]);
  const aspect = studioCam ? SIDE_W / OUT_H : OUT_W / OUT_H;

  useEffect(() => { if (!err) return; const t = window.setTimeout(() => setErr(""), 5000); return () => window.clearTimeout(t); }, [err]);

  // Fit the board into whatever space the toolbar leaves.
  useEffect(() => {
    const fit = () => {
      setPortrait(window.innerHeight > window.innerWidth);
      const el = stage.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      setBoxW(Math.floor(Math.min(r.width, r.height * aspect)));
    };
    fit();
    const ro = typeof ResizeObserver !== "undefined" && stage.current ? new ResizeObserver(fit) : null;
    if (ro && stage.current) ro.observe(stage.current);
    window.addEventListener("resize", fit);
    window.addEventListener("orientationchange", fit);
    return () => { ro?.disconnect(); window.removeEventListener("resize", fit); window.removeEventListener("orientationchange", fit); };
  }, [status, aspect]);

  // Stop the page itself from scrolling / bouncing while writing.
  useEffect(() => {
    const html = document.documentElement, body = document.body;
    const prev = [html.style.overflow, body.style.overflow, body.style.overscrollBehavior];
    html.style.overflow = "hidden"; body.style.overflow = "hidden"; body.style.overscrollBehavior = "none";
    return () => { html.style.overflow = prev[0]; body.style.overflow = prev[1]; body.style.overscrollBehavior = prev[2]; };
  }, []);

  useEffect(() => {
    const d = document as Document & { webkitFullscreenElement?: Element };
    const on = () => setFs(!!(d.fullscreenElement || d.webkitFullscreenElement));
    document.addEventListener("fullscreenchange", on);
    document.addEventListener("webkitfullscreenchange", on);
    return () => { document.removeEventListener("fullscreenchange", on); document.removeEventListener("webkitfullscreenchange", on); };
  }, []);

  async function toggleFullscreen() {
    const d = document as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    try {
      if (d.fullscreenElement || d.webkitFullscreenElement) {
        if (d.exitFullscreen) await d.exitFullscreen(); else d.webkitExitFullscreen?.();
        return;
      }
      if (el.requestFullscreen) await el.requestFullscreen(); else el.webkitRequestFullscreen?.();
      const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
      await o?.lock?.("landscape").catch(() => {});
    } catch { /* not supported (e.g. iPhone): the page is already full-screen-ish */ }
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

  const studio = studios[0];
  const state = !online ? "Connecting…" : !studio ? "Waiting for the Live Class studio — open Admin → Live Class on your laptop" : studio.title ? `Connected to ${studio.title}` : "Connected to the studio · class not started yet";

  return (
    <main className={`pd ${portrait ? "portrait" : "landscape"}`}>
      <style>{css}</style>
      <header className="pd-top">
        <Link href="/admin" className="pd-back" aria-label="Back to admin">←</Link>
        <span className={`pd-dot ${online && studio ? "on" : ""}`} />
        <span className="pd-state">{state}</span>
        <button type="button" className="pd-fs" onClick={() => void toggleFullscreen()}>{fs ? "Exit full screen" : "⛶ Full screen"}</button>
      </header>
      {portrait && <p className="pd-rotate">Turn your device sideways for a bigger board.</p>}
      {err && <p className="pd-err" role="alert">{err}</p>}
      <div className="pd-main">
        <aside className="pd-tools"><BoardToolbar board={board} link={link} pen={pen} setPen={setPen} onError={setErr} big /></aside>
        <div className="pd-stage" ref={stage}>
          <div style={{ width: boxW ?? "100%" }}>
            <BoardSurface board={board} link={link} pen={pen} setPen={setPen} onError={setErr} />
          </div>
        </div>
      </div>
    </main>
  );
}

const css = `
.pd,.pd-gate{position:fixed;inset:0;background:#0a1016;color:#e8f1f5;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-user-select:none;user-select:none;overscroll-behavior:none}
.pd{display:flex;flex-direction:column;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
.pd-gate{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;text-align:center;padding:24px}
.pd-gate h1{margin:0;font-size:26px}
.pd-gate p{margin:0;color:rgba(232,241,245,.7);max-width:420px;line-height:1.5}
.pd-btn{margin-top:8px;padding:12px 22px;border-radius:12px;background:#22d3ee;color:#04222a;font-weight:600;text-decoration:none}
.pd-top{display:flex;align-items:center;gap:10px;padding:6px 10px;flex:none}
.pd-back{color:rgba(232,241,245,.75);text-decoration:none;font-size:20px;padding:4px 8px}
.pd-dot{width:10px;height:10px;border-radius:50%;background:#f59e0b;flex:none}
.pd-dot.on{background:#22c55e;box-shadow:0 0 8px #22c55e}
.pd-state{flex:1;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pd-fs{padding:8px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:none;color:#e8f1f5;font-size:14px;font-family:inherit}
.pd-rotate{margin:0 10px 6px;font-size:13px;color:#f2c46d}
.pd-err{margin:0 10px 6px;font-size:13px;color:#fda4af}
.pd-main{flex:1;min-height:0;display:flex;gap:8px;padding:0 8px 8px}
.pd.portrait .pd-main{flex-direction:column}
.pd-tools{flex:none;overflow:auto;-webkit-overflow-scrolling:touch}
.pd.landscape .pd-tools{width:120px}
.pd.landscape .pd-tools .bk-bar{flex-direction:column;flex-wrap:nowrap;align-items:stretch}
.pd.landscape .pd-tools .bk-grp{flex-wrap:wrap;justify-content:center}
.pd.landscape .pd-tools .bk-pg{width:100%}
.pd-stage{flex:1;min-width:0;min-height:0;display:flex;align-items:center;justify-content:center}
`;
