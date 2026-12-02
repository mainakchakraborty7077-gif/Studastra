"use client";

import { useEffect, useRef, useState } from "react";
import { BH, BW, Board, COLORS, Q, SIZES, bid, type Bg, type Tool } from "@/lib/board";
import { boardAction, type BoardLink, type Pen } from "@/lib/boardSync";

/** Re-render whenever the board's pages / page / background change. */
export function useBoardVersion(board: Board | null) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!board) return;
    board.onChange = () => setV((x) => x + 1);
    return () => { board.onChange = () => {}; };
  }, [board]);
  return v;
}

/**
 * The drawing surface. Shows the board's own canvas (the same one the studio streams)
 * and turns pointer input into strokes. Palm-friendly: once a stylus is seen, finger
 * touches are ignored; a second finger cancels a finger stroke instead of drawing.
 */
export function BoardSurface({ board, link, pen, camCorner, className }: { board: Board; link: BoardLink | null; pen: Pen; camCorner?: boolean; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const penRef = useRef(pen);
  penRef.current = pen;
  const linkRef = useRef(link);
  linkRef.current = link;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const canvas = board.canvas;
    canvas.className = "bk-canvas";
    el.prepend(canvas);
    board.dirty();

    let active: { pointer: number; type: string; id: string; lx: number; ly: number } | null = null;
    let penSeen = false;
    const touches = new Set<number>();
    let blockTouch = false;

    const point = (e: PointerEvent): [number, number, number] => {
      const r = canvas.getBoundingClientRect();
      const x = Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * Q);
      const y = Math.round(Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) * Q);
      const pr = e.pointerType === "pen" ? (e.pressure > 0 ? e.pressure : 0.5) : 0.5;
      return [x, y, Math.round(pr * 100)];
    };
    const emit = (op: { id: string; p: number[]; d?: 1; first?: boolean }) => {
      const P = penRef.current;
      const o = op.first
        ? { t: "s" as const, id: op.id, pg: board.cur, tool: P.tool, c: P.color, w: P.size, p: op.p, ...(op.d ? { d: 1 as const } : {}) }
        : { t: "s" as const, id: op.id, pg: board.cur, p: op.p, ...(op.d ? { d: 1 as const } : {}) };
      board.strokePoints(o);
      linkRef.current?.send(o);
    };
    const cancel = () => {
      if (!active) return;
      board.cancelStroke(active.id);
      linkRef.current?.send({ t: "x", id: active.id });
      active = null;
    };

    const down = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (e.pointerType === "pen") { penSeen = true; if (active && active.type === "touch") cancel(); }
      if (e.pointerType === "touch") {
        touches.add(e.pointerId);
        if (penSeen) return; // palm / finger while a stylus is in use
        if (touches.size > 1) { blockTouch = true; if (active?.type === "touch") cancel(); return; }
        if (blockTouch) return;
      }
      if (active) return;
      e.preventDefault();
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      const [x, y, p] = point(e);
      active = { pointer: e.pointerId, type: e.pointerType, id: bid(), lx: x, ly: y };
      emit({ id: active.id, p: [x, y, p], first: true });
    };
    const move = (e: PointerEvent) => {
      if (!active || e.pointerId !== active.pointer) return;
      e.preventDefault();
      const evs = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
      const list = evs.length ? evs : [e];
      const pts: number[] = [];
      for (const ev of list) {
        const [x, y, p] = point(ev);
        // Skip points closer than ~1 board pixel: smoother lines, smaller messages.
        if (Math.abs(x - active.lx) * BW / Q < 1.2 && Math.abs(y - active.ly) * BH / Q < 1.2) continue;
        active.lx = x; active.ly = y;
        pts.push(x, y, p);
      }
      if (pts.length) emit({ id: active.id, p: pts });
    };
    const up = (e: PointerEvent) => {
      if (e.pointerType === "touch") { touches.delete(e.pointerId); if (touches.size === 0) blockTouch = false; }
      if (!active || e.pointerId !== active.pointer) return;
      const id = active.id;
      active = null;
      emit({ id, p: [], d: 1 });
    };

    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    const noMenu = (e: Event) => e.preventDefault();
    canvas.addEventListener("contextmenu", noMenu);
    // iOS Safari: stop the page scrolling / magnifier while writing.
    const noTouch = (e: TouchEvent) => e.preventDefault();
    canvas.addEventListener("touchstart", noTouch, { passive: false });
    canvas.addEventListener("touchmove", noTouch, { passive: false });
    return () => {
      cancel();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("contextmenu", noMenu);
      canvas.removeEventListener("touchstart", noTouch);
      canvas.removeEventListener("touchmove", noTouch);
      if (canvas.parentElement === el) el.removeChild(canvas);
    };
  }, [board]);

  return (
    <div ref={box} className={`bk-surface ${className || ""}`}>
      <style>{surfaceCss}</style>
      {camCorner && <div className="bk-cam" aria-hidden="true">camera</div>}
    </div>
  );
}

const TOOLS: { t: Tool; label: string; icon: string }[] = [
  { t: "pen", label: "Pen", icon: "✏️" },
  { t: "hl", label: "Highlighter", icon: "🖍️" },
  { t: "eraser", label: "Eraser", icon: "🧽" },
];

export function BoardToolbar({ board, link, pen, setPen, big }: { board: Board; link: BoardLink | null; pen: Pen; setPen: (p: Pen) => void; big?: boolean }) {
  useBoardVersion(board);
  const page = board.page;
  const act = (a: Parameters<typeof boardAction>[2]) => boardAction(board, link, a);
  const pick = (tool: Tool) => {
    const sizes = SIZES[tool];
    const idx = Math.max(0, SIZES[pen.tool].indexOf(pen.size));
    let color = pen.color;
    if (tool === "hl" && pen.tool !== "hl") color = "#facc15";
    if (tool === "pen" && pen.tool === "hl") color = page.bg === "black" ? "#ffffff" : "#111827";
    setPen({ tool, color, size: sizes[Math.min(idx, sizes.length - 1)] });
  };
  const setBg = (bg: Bg) => {
    act({ k: "bg", bg });
    // Keep the pen readable on the new background.
    if (pen.tool === "pen" && bg === "black" && pen.color === "#111827") setPen({ ...pen, color: "#ffffff" });
    if (pen.tool === "pen" && bg !== "black" && pen.color === "#ffffff") setPen({ ...pen, color: "#111827" });
  };
  return (
    <div className={`bk-bar ${big ? "big" : ""}`}>
      <style>{barCss}</style>
      <div className="bk-grp">
        {TOOLS.map((t) => (
          <button key={t.t} type="button" title={t.label} aria-label={t.label} aria-pressed={pen.tool === t.t} className={pen.tool === t.t ? "on" : ""} onClick={() => pick(t.t)}>{t.icon}{big ? "" : <span> {t.label}</span>}</button>
        ))}
      </div>
      {pen.tool !== "eraser" && (
        <div className="bk-grp">
          {COLORS.map((c) => (
            <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={pen.color === c} className={`bk-sw ${pen.color === c ? "on" : ""}`} style={{ background: c }} onClick={() => setPen({ ...pen, color: c })} />
          ))}
        </div>
      )}
      <div className="bk-grp">
        {SIZES[pen.tool].map((s, i) => (
          <button key={s} type="button" aria-label={`Size ${i + 1}`} aria-pressed={pen.size === s} className={pen.size === s ? "on" : ""} onClick={() => setPen({ ...pen, size: s })}>
            <i className="bk-dot" style={{ width: 4 + i * 4, height: 4 + i * 4 }} />
          </button>
        ))}
      </div>
      <div className="bk-grp">
        <button type="button" title="Undo" aria-label="Undo" disabled={!board.topUndo()} onClick={() => act({ k: "undo" })}>↶</button>
        <button type="button" title="Redo" aria-label="Redo" disabled={!board.topRedo()} onClick={() => act({ k: "redo" })}>↷</button>
        <button type="button" title="Clear page" aria-label="Clear page" disabled={page.strokes.length === 0} onClick={() => { if (confirm("Clear this page?")) act({ k: "clear" }); }}>🗑️</button>
      </div>
      <div className="bk-grp">
        <button type="button" aria-label="Previous page" disabled={board.cur === 0} onClick={() => act({ k: "prev" })}>◀</button>
        <span className="bk-pg">{board.cur + 1}/{board.pages.length}</span>
        <button type="button" aria-label="Next page" disabled={board.cur >= board.pages.length - 1} onClick={() => act({ k: "next" })}>▶</button>
        <button type="button" title="New page" aria-label="New page" onClick={() => act({ k: "add" })}>＋{big ? "" : " Page"}</button>
      </div>
      <div className="bk-grp">
        {(["white", "black", "grid"] as Bg[]).map((b) => (
          <button key={b} type="button" title={`${b} background`} aria-label={`${b} background`} aria-pressed={page.bg === b} className={`bk-bg ${b} ${page.bg === b ? "on" : ""}`} onClick={() => setBg(b)} />
        ))}
      </div>
    </div>
  );
}

export const defaultPen: Pen = { tool: "pen", color: COLORS[0], size: SIZES.pen[1] };

const surfaceCss = `
.bk-surface{position:relative;width:100%;aspect-ratio:16/9;border-radius:12px;overflow:hidden;background:#fff;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
.bk-canvas{display:block;width:100%;height:100%;touch-action:none;cursor:crosshair}
.bk-cam{position:absolute;right:${(20 / BW) * 100}%;bottom:${(20 / BH) * 100}%;width:${(300 / BW) * 100}%;aspect-ratio:16/9;border:2px dashed rgba(242,196,109,.9);border-radius:6px;display:grid;place-items:center;font-size:11px;color:rgba(160,120,40,.9);pointer-events:none;background:rgba(242,196,109,.08)}
`;

const barCss = `
.bk-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.bk-grp{display:flex;align-items:center;gap:4px;padding:4px;border-radius:12px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.08)}
.bk-bar button{min-width:34px;height:34px;padding:0 8px;border-radius:9px;border:1px solid transparent;background:none;color:#e8f1f5;font-size:15px;cursor:pointer;font-family:inherit;display:inline-flex;align-items:center;justify-content:center;gap:2px}
.bk-bar button span{font-size:13px}
.bk-bar button.on{background:rgba(34,211,238,.18);border-color:rgba(34,211,238,.6)}
.bk-bar button:disabled{opacity:.35;cursor:default}
.bk-bar .bk-sw{min-width:26px;width:26px;height:26px;padding:0;border-radius:50%;border:2px solid rgba(255,255,255,.25)}
.bk-bar .bk-sw.on{border-color:#22d3ee;box-shadow:0 0 0 2px rgba(34,211,238,.4)}
.bk-dot{display:block;border-radius:50%;background:#e8f1f5}
.bk-pg{font-size:13px;min-width:38px;text-align:center;color:rgba(232,241,245,.8)}
.bk-bar .bk-bg{min-width:28px;width:28px;height:28px;padding:0;border-radius:7px;border:2px solid rgba(255,255,255,.25)}
.bk-bg.white{background:#fff}.bk-bg.black{background:#0b0f14}
.bk-bg.grid{background-color:#fff;background-image:linear-gradient(rgba(37,99,235,.45) 1px,transparent 1px),linear-gradient(90deg,rgba(37,99,235,.45) 1px,transparent 1px);background-size:7px 7px}
.bk-bar .bk-bg.on{border-color:#22d3ee}
.bk-bar.big{gap:10px}
.bk-bar.big button{min-width:46px;height:46px;font-size:20px;border-radius:12px}
.bk-bar.big .bk-sw{min-width:34px;width:34px;height:34px}
.bk-bar.big .bk-bg{min-width:36px;width:36px;height:36px}
`;
