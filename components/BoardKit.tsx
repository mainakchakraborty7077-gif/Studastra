"use client";

import { useEffect, useRef, useState } from "react";
import { Board, COLORS, SIZES, bid, isDraw, r1, type Bg, type Box, type DrawTool, type Tool, type View } from "@/lib/board";
import { addImageFile, boardAction, type BoardLink, type Pen } from "@/lib/boardSync";

/** Re-render whenever the board's content / page / view changes. */
export function useBoardVersion(board: Board | null, withView = false) {
  const [, setV] = useState(0);
  useEffect(() => {
    if (!board) return;
    return board.subscribe((e) => { if (e === "change" || withView) setV((x) => x + 1); });
  }, [board, withView]);
}

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
};

/**
 * The drawing surface. Shows the board's own canvas (the same one the studio streams)
 * and turns input into strokes, pans / zooms and image moves.
 *
 * Touch: with a stylus in use, one finger is ignored (palm) and two fingers pan / zoom;
 * without a stylus, one finger draws and two fingers pan / zoom.
 * Desktop: wheel pans, ctrl / pinch + wheel zooms, space + drag, middle or right drag,
 * or the Hand tool pans. Image handles are DOM, so they never show in the stream.
 */
/** A guide drawn over the board (DOM only, never streamed), in the board canvas's output pixels. */
export type Guide = { kind: "circle" | "rect"; x: number; y: number; w: number; h: number; label?: string };

export function BoardSurface({ board, link, pen, setPen, onError, className, fill, guides }: { board: Board; link: BoardLink | null; pen: Pen; setPen?: (p: Pen) => void; onError?: (m: string) => void; className?: string; fill?: boolean; guides?: Guide[] }) {
  const box = useRef<HTMLDivElement>(null);
  const sel = useRef<HTMLDivElement>(null);
  const penRef = useRef(pen);
  penRef.current = pen;
  const linkRef = useRef(link);
  linkRef.current = link;
  const setPenRef = useRef(setPen);
  setPenRef.current = setPen;
  const errRef = useRef(onError);
  errRef.current = onError;
  const [drag, setDrag] = useState(false);
  const cursorRef = useRef<() => void>(() => {});
  useBoardVersion(board, false);
  useEffect(() => { cursorRef.current(); }, [pen.tool]);

  // Leaving the select tool drops the selection.
  useEffect(() => { if (pen.tool !== "select") board.select(null); }, [pen.tool, board]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const canvas = board.canvas;
    canvas.className = "bk-canvas";
    el.prepend(canvas);
    board.dirty();

    const addFile = async (f: Blob) => {
      try {
        await addImageFile(board, linkRef.current, f);
        const P = penRef.current;
        if (P.tool !== "select") setPenRef.current?.({ ...P, tool: "select", draw: isDraw(P.tool) ? P.tool : P.draw });
      } catch (e) { errRef.current?.(e instanceof Error ? e.message : "Could not add that image."); }
    };

    // ---------- selection overlay (DOM only) ----------
    const drawSel = () => {
      const o = sel.current;
      if (!o) return;
      const im = board.selected ? board.page.images.find((x) => x.id === board.selected) : null;
      if (!im) { o.style.display = "none"; return; }
      const [x0, y0, sw, sh] = board.screenRect(im);
      const x1 = x0 + sw, y1 = y0 + sh;
      o.classList.toggle("pinned", !!im.pin);
      o.style.display = "block";
      o.style.left = `${(x0 / board.W) * 100}%`;
      o.style.top = `${(y0 / board.H) * 100}%`;
      o.style.width = `${((x1 - x0) / board.W) * 100}%`;
      o.style.height = `${((y1 - y0) / board.H) * 100}%`;
    };
    const unsub = board.subscribe(drawSel);
    drawSel();

    // ---------- input ----------
    type Pt = { x: number; y: number };
    let active: { pointer: number; type: string; id: string; lx: number; ly: number } | null = null;
    let pan: { pointer: number; x: number; y: number; v: View } | null = null;
    // s = a pinned image: its box is in screen space (output px from the centre), so the move is too.
    let move: { pointer: number; id: string; mode: "move" | "resize"; wx: number; wy: number; sx: number; sy: number; s: boolean; b0: Box; b: Box } | null = null;
    let laser: { pointer: number; id: string; lx: number; ly: number } | null = null;
    let gesture: { a: number; b: number; mid: Pt; dist: number; v: View } | null = null;
    let penSeen = false;
    let blockTouch = false;
    let space = false;
    const touches = new Map<number, Pt>();
    // While this device is drawing / panning, a followed view from the pad waits.
    const syncHold = () => board.setHold(!!(active || pan || move || gesture));

    const px = (e: { clientX: number; clientY: number }): Pt => {
      const r = canvas.getBoundingClientRect();
      return { x: ((e.clientX - r.left) * board.W) / r.width, y: ((e.clientY - r.top) * board.H) / r.height };
    };
    const scale = () => board.W / Math.max(1, canvas.getBoundingClientRect().width); // output px per CSS px
    const point = (e: PointerEvent): [number, number, number] => {
      const p = px(e);
      const [x, y] = board.toWorld(p.x, p.y);
      const pr = e.pointerType === "pen" ? (e.pressure > 0 ? e.pressure : 0.5) : 0.5;
      return [r1(x), r1(y), Math.round(pr * 100)];
    };
    const emit = (op: { id: string; p: number[]; d?: 1; first?: boolean }) => {
      const P = penRef.current;
      const tool: DrawTool = isDraw(P.tool) ? P.tool : "pen";
      const o = op.first
        ? { t: "s" as const, id: op.id, pg: board.cur, tool, c: P.color, w: P.size, p: op.p, ...(op.d ? { d: 1 as const } : {}) }
        : { t: "s" as const, id: op.id, pg: board.cur, p: op.p, ...(op.d ? { d: 1 as const } : {}) };
      board.strokePoints(o);
      linkRef.current?.send(o);
    };
    const endLaser = () => {
      if (!laser) return;
      const o = { t: "lz" as const, id: laser.id, p: [] as number[], d: 1 as const };
      laser = null;
      board.laserPoints(o);
      linkRef.current?.send(o);
    };
    const cancel = () => {
      if (!active) return;
      board.cancelStroke(active.id);
      linkRef.current?.send({ t: "x", id: active.id });
      active = null;
    };
    const endMove = () => {
      if (!move) return;
      const m = move; move = null;
      const pg = board.cur;
      if (m.b.some((v, i) => v !== m.b0[i])) {
        const a = bid();
        board.mine.add(a);
        const s = m.s ? (1 as const) : undefined;
        board.moveImage(pg, m.id, m.b, a, m.b0, s);
        linkRef.current?.send({ t: "im", pg, id: m.id, b: m.b, a, f: m.b0, ...(s ? { s } : {}) });
      }
    };
    const cursor = () => {
      const t = penRef.current.tool;
      canvas.style.cursor = pan ? "grabbing" : space || t === "hand" ? "grab" : t === "select" ? "default" : "crosshair";
    };
    const startGesture = () => {
      const ids = [...touches.keys()];
      const A = touches.get(ids[0])!, B = touches.get(ids[1])!;
      gesture = { a: ids[0], b: ids[1], mid: { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }, dist: Math.max(10, Math.hypot(A.x - B.x, A.y - B.y)), v: { ...board.view } };
    };

    const down = (e: PointerEvent) => {
      const p = px(e);
      const tool = penRef.current.tool;
      if (e.pointerType === "touch") {
        touches.set(e.pointerId, p);
        if (touches.size >= 2) {
          // Two fingers: pan / zoom (never draw).
          if (active?.type === "touch") cancel();
          if (pan && touches.has(pan.pointer)) pan = null;
          if (move && touches.has(move.pointer)) endMove();
          if (laser && touches.has(laser.pointer)) endLaser();
          blockTouch = true;
          startGesture();
          syncHold();
          e.preventDefault();
          return;
        }
        if (blockTouch) return;
        if (penSeen && tool !== "hand" && tool !== "select") return; // palm / finger while a stylus is in use
      }
      if (e.pointerType === "pen") { penSeen = true; if (active && active.type === "touch") cancel(); }
      if (active || pan || move || laser) return;
      const mousePan = e.pointerType === "mouse" && (e.button === 1 || e.button === 2 || (e.button === 0 && space));
      if (e.pointerType === "mouse" && e.button !== 0 && !mousePan) return;
      e.preventDefault();
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      if (mousePan || tool === "hand") { pan = { pointer: e.pointerId, x: p.x, y: p.y, v: { ...board.view } }; cursor(); syncHold(); return; }
      if (tool === "laser") {
        const [x, y] = board.toWorld(p.x, p.y);
        laser = { pointer: e.pointerId, id: bid(), lx: p.x, ly: p.y };
        const o = { t: "lz" as const, id: laser.id, p: [r1(x), r1(y)] };
        board.laserPoints(o);
        linkRef.current?.send(o);
        return;
      }
      if (tool === "select") {
        const [wx, wy] = board.toWorld(p.x, p.y);
        const boxOfIm = (m: { x: number; y: number; w: number; h: number; pin?: Box | null }): Box => (m.pin ? [...m.pin] as Box : [m.x, m.y, m.w, m.h]);
        const cur = board.selected ? board.page.images.find((x) => x.id === board.selected) : null;
        if (cur) {
          const [sx, sy, sw, sh] = board.screenRect(cur);
          const r = 22 * scale();
          if (Math.abs(p.x - (sx + sw)) <= r && Math.abs(p.y - (sy + sh)) <= r) {
            move = { pointer: e.pointerId, id: cur.id, mode: "resize", wx, wy, sx: p.x, sy: p.y, s: !!cur.pin, b0: boxOfIm(cur), b: boxOfIm(cur) };
            syncHold();
            return;
          }
        }
        const hit = board.hitImage(p.x, p.y);
        if (hit) {
          board.select(hit.id);
          move = { pointer: e.pointerId, id: hit.id, mode: "move", wx, wy, sx: p.x, sy: p.y, s: !!hit.pin, b0: boxOfIm(hit), b: boxOfIm(hit) };
        } else {
          board.select(null);
          pan = { pointer: e.pointerId, x: p.x, y: p.y, v: { ...board.view } };
          cursor();
        }
        syncHold();
        return;
      }
      const [x, y, pr] = point(e);
      active = { pointer: e.pointerId, type: e.pointerType, id: bid(), lx: p.x, ly: p.y };
      board.mine.add(active.id);
      emit({ id: active.id, p: [x, y, pr], first: true });
      syncHold();
    };

    const moveH = (e: PointerEvent) => {
      if (e.pointerType === "touch" && touches.has(e.pointerId)) touches.set(e.pointerId, px(e));
      if (gesture && (e.pointerId === gesture.a || e.pointerId === gesture.b)) {
        e.preventDefault();
        const A = touches.get(gesture.a), B = touches.get(gesture.b);
        if (!A || !B) return;
        const mid = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
        const dist = Math.max(10, Math.hypot(A.x - B.x, A.y - B.y));
        const g0 = gesture.v;
        const z = Math.max(0.1, Math.min(8, g0.z * (dist / gesture.dist)));
        const wx = g0.cx + (gesture.mid.x - board.W / 2) / g0.z;
        const wy = g0.cy + (gesture.mid.y - board.H / 2) / g0.z;
        board.setView({ cx: wx - (mid.x - board.W / 2) / z, cy: wy - (mid.y - board.H / 2) / z, z }, true);
        return;
      }
      if (pan && e.pointerId === pan.pointer) {
        e.preventDefault();
        const p = px(e);
        board.setView({ cx: pan.v.cx - (p.x - pan.x) / pan.v.z, cy: pan.v.cy - (p.y - pan.y) / pan.v.z, z: pan.v.z }, true);
        return;
      }
      if (move && e.pointerId === move.pointer) {
        e.preventDefault();
        const p = px(e);
        const [x, y, w, h] = move.b0;
        if (move.s) {
          // Pinned: move / resize in screen pixels.
          if (move.mode === "move") move.b = [r1(x + p.x - move.sx), r1(y + p.y - move.sy), w, h];
          else { const nw = Math.max(40, w + (p.x - move.sx)); move.b = [x, y, r1(nw), r1((nw * h) / w)]; }
        } else {
          const [wx, wy] = board.toWorld(p.x, p.y);
          if (move.mode === "move") move.b = [r1(x + wx - move.wx), r1(y + wy - move.wy), w, h];
          else {
            const nw = Math.max(24 / board.view.z, w + (wx - move.wx));
            move.b = [x, y, r1(nw), r1((nw * h) / w)];
          }
        }
        const s = move.s ? (1 as const) : undefined;
        board.moveImage(board.cur, move.id, move.b, undefined, undefined, s);
        linkRef.current?.send({ t: "im", pg: board.cur, id: move.id, b: move.b, ...(s ? { s } : {}) });
        return;
      }
      if (laser && e.pointerId === laser.pointer) {
        e.preventDefault();
        const evs = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
        const pts: number[] = [];
        for (const ev of evs.length ? evs : [e]) {
          const p = px(ev);
          if (Math.abs(p.x - laser.lx) < 2 && Math.abs(p.y - laser.ly) < 2) continue;
          laser.lx = p.x; laser.ly = p.y;
          const [x, y] = board.toWorld(p.x, p.y);
          pts.push(r1(x), r1(y));
        }
        if (pts.length) { const o = { t: "lz" as const, id: laser.id, p: pts }; board.laserPoints(o); linkRef.current?.send(o); }
        return;
      }
      if (!active || e.pointerId !== active.pointer) return;
      e.preventDefault();
      const evs = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
      const list = evs.length ? evs : [e];
      const pts: number[] = [];
      for (const ev of list) {
        const p = px(ev);
        // Skip points closer than ~1 output pixel: smoother lines, smaller messages.
        if (Math.abs(p.x - active.lx) < 1.2 && Math.abs(p.y - active.ly) < 1.2) continue;
        active.lx = p.x; active.ly = p.y;
        pts.push(...point(ev));
      }
      if (pts.length) emit({ id: active.id, p: pts });
    };

    const up = (e: PointerEvent) => {
      if (e.pointerType === "touch") {
        touches.delete(e.pointerId);
        if (gesture && (e.pointerId === gesture.a || e.pointerId === gesture.b)) {
          gesture = null;
          if (touches.size >= 2) startGesture();
        }
        if (touches.size === 0) blockTouch = false;
      }
      if (laser && e.pointerId === laser.pointer) endLaser();
      if (pan && e.pointerId === pan.pointer) { pan = null; cursor(); syncHold(); return; }
      if (move && e.pointerId === move.pointer) { endMove(); syncHold(); return; }
      if (!active || e.pointerId !== active.pointer) { syncHold(); return; }
      const id = active.id;
      active = null;
      emit({ id, p: [], d: 1 });
      syncHold();
    };

    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      if (e.ctrlKey || e.metaKey) {
        const p = px(e);
        board.zoomAt(Math.exp(-e.deltaY * k * 0.0025 * (e.ctrlKey && Math.abs(e.deltaY) < 40 ? 4 : 1)), p.x, p.y);
      } else {
        const s = scale();
        const dx = (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * k * s;
        const dy = (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * k * s;
        board.panBy(dx, dy);
      }
    };

    // Keys act when nothing else has focus, or focus is on the board / its toolbar.
    const ours = (t: EventTarget | null) => {
      const n = t as HTMLElement | null;
      return !n || n === document.body || n === document.documentElement || el.contains(n) || !!n.closest?.(".bk-bar");
    };
    const keydown = (e: KeyboardEvent) => {
      if (typing(e.target) || !ours(e.target)) return;
      if (e.code === "Space") { if (!space) { space = true; cursor(); } e.preventDefault(); return; }
      if ((e.key === "Delete" || e.key === "Backspace") && board.selected) { e.preventDefault(); boardAction(board, linkRef.current, { k: "delimg" }); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); boardAction(board, linkRef.current, { k: e.shiftKey ? "redo" : "undo" }); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); boardAction(board, linkRef.current, { k: "redo" }); }
    };
    const keyup = (e: KeyboardEvent) => { if (e.code === "Space") { space = false; cursor(); } };

    const paste = (e: ClipboardEvent) => {
      if (typing(e.target)) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const it of items) {
        if (it.kind === "file" && it.type.startsWith("image/")) {
          const f = it.getAsFile();
          if (f) { e.preventDefault(); void addFile(f); return; }
        }
      }
    };
    const dragOver = (e: DragEvent) => {
      if (![...(e.dataTransfer?.types || [])].includes("Files")) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
      setDrag(true);
    };
    const dragLeave = () => setDrag(false);
    const drop = (e: DragEvent) => {
      setDrag(false);
      const files = [...(e.dataTransfer?.files || [])].filter((f) => f.type.startsWith("image/"));
      if (!files.length) return;
      e.preventDefault();
      for (const f of files) void addFile(f);
    };

    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", moveH);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("wheel", wheel, { passive: false });
    const noMenu = (e: Event) => e.preventDefault();
    canvas.addEventListener("contextmenu", noMenu);
    // iOS Safari: stop the page scrolling / zooming / magnifier while writing.
    const noTouch = (e: TouchEvent) => e.preventDefault();
    canvas.addEventListener("touchstart", noTouch, { passive: false });
    canvas.addEventListener("touchmove", noTouch, { passive: false });
    const noGesture = (e: Event) => e.preventDefault();
    el.addEventListener("gesturestart", noGesture);
    el.addEventListener("dragover", dragOver);
    el.addEventListener("dragleave", dragLeave);
    el.addEventListener("drop", drop);
    window.addEventListener("keydown", keydown);
    window.addEventListener("keyup", keyup);
    window.addEventListener("paste", paste);
    cursor();
    cursorRef.current = cursor;
    return () => {
      cancel(); endMove(); endLaser();
      board.setHold(false);
      unsub();
      cursorRef.current = () => {};
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", moveH);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("wheel", wheel);
      canvas.removeEventListener("contextmenu", noMenu);
      canvas.removeEventListener("touchstart", noTouch);
      canvas.removeEventListener("touchmove", noTouch);
      el.removeEventListener("gesturestart", noGesture);
      el.removeEventListener("dragover", dragOver);
      el.removeEventListener("dragleave", dragLeave);
      el.removeEventListener("drop", drop);
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("keyup", keyup);
      window.removeEventListener("paste", paste);
      if (canvas.parentElement === el) el.removeChild(canvas);
    };
  }, [board]);

  return (
    <div ref={box} className={`bk-surface ${fill ? "fill" : ""} ${drag ? "drag" : ""} ${className || ""}`} style={fill ? undefined : { aspectRatio: `${board.W} / ${board.H}` }}>
      <style>{surfaceCss}</style>
      {guides?.map((g, i) => (
        <div key={i} className={`bk-guide ${g.kind}`} aria-hidden="true" style={{ left: `${(g.x / board.W) * 100}%`, top: `${(g.y / board.H) * 100}%`, width: `${(g.w / board.W) * 100}%`, height: `${(g.h / board.H) * 100}%` }}>
          {g.label && <span>{g.label}</span>}
        </div>
      ))}
      <div ref={sel} className="bk-sel" style={{ display: "none" }}>
        <i className="bk-h" aria-hidden="true" />
        <button type="button" className="bk-x" aria-label="Delete image" title="Delete image" onPointerDown={(e) => e.stopPropagation()} onClick={() => boardAction(board, linkRef.current, { k: "delimg" })}>✕</button>
      </div>
      {drag && <div className="bk-drop">Drop image to add it to the board</div>}
    </div>
  );
}

const TOOLS: { t: Tool; label: string; icon: string }[] = [
  { t: "pen", label: "Pen", icon: "✏️" },
  { t: "hl", label: "Highlighter", icon: "🖍️" },
  { t: "eraser", label: "Eraser", icon: "🧽" },
  { t: "select", label: "Select / move image", icon: "🖱️" },
  { t: "hand", label: "Hand (pan)", icon: "✋" },
  { t: "laser", label: "Pointer (laser, not saved)", icon: "🔴" },
];

export function BoardToolbar({ board, link, pen, setPen, big, onError }: { board: Board; link: BoardLink | null; pen: Pen; setPen: (p: Pen) => void; big?: boolean; onError?: (m: string) => void }) {
  useBoardVersion(board, true);
  const page = board.page;
  const file = useRef<HTMLInputElement>(null);
  const cam = useRef<HTMLInputElement>(null);
  const act = (a: Parameters<typeof boardAction>[2]) => boardAction(board, link, a);
  const drawTool: DrawTool = isDraw(pen.tool) ? pen.tool : pen.draw || "pen";
  const pick = (tool: Tool) => {
    if (!isDraw(tool)) { setPen({ ...pen, tool, draw: drawTool }); return; }
    const sizes = SIZES[tool];
    const idx = Math.max(0, SIZES[drawTool].indexOf(pen.size));
    let color = pen.color;
    if (tool === "hl" && drawTool !== "hl") color = "#facc15";
    if (tool === "pen" && drawTool === "hl") color = page.bg === "black" ? "#ffffff" : "#111827";
    setPen({ tool, color, size: sizes[Math.min(idx, sizes.length - 1)], draw: tool });
  };
  const setBg = (bg: Bg) => {
    act({ k: "bg", bg });
    // Keep the pen readable on the new background.
    if (drawTool === "pen" && bg === "black" && pen.color === "#111827") setPen({ ...pen, color: "#ffffff" });
    if (drawTool === "pen" && bg !== "black" && pen.color === "#ffffff") setPen({ ...pen, color: "#111827" });
  };
  const onFiles = async (fl: FileList | null) => {
    for (const f of [...(fl || [])]) {
      try { await addImageFile(board, link, f); setPen({ ...pen, tool: "select", draw: drawTool }); }
      catch (e) { onError?.(e instanceof Error ? e.message : "Could not add that image."); }
    }
    if (file.current) file.current.value = "";
    if (cam.current) cam.current.value = "";
  };
  const zoomBy = (k: number) => board.zoomAt(k);
  const selImg = board.selected ? page.images.find((x) => x.id === board.selected) : null;
  return (
    <div className={`bk-bar ${big ? "big" : ""}`}>
      <style>{barCss}</style>
      <div className="bk-grp">
        {TOOLS.map((t) => (
          <button key={t.t} type="button" title={t.label} aria-label={t.label} aria-pressed={pen.tool === t.t} className={pen.tool === t.t ? "on" : ""} onClick={() => pick(t.t)}>{t.icon}{big ? "" : <span> {t.label.split(" ")[0]}</span>}</button>
        ))}
      </div>
      {isDraw(pen.tool) && pen.tool !== "eraser" && (
        <div className="bk-grp">
          {COLORS.map((c) => (
            <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={pen.color === c} className={`bk-sw ${pen.color === c ? "on" : ""}`} style={{ background: c }} onClick={() => setPen({ ...pen, color: c })} />
          ))}
        </div>
      )}
      {isDraw(pen.tool) && (
        <div className="bk-grp">
          {SIZES[pen.tool].map((s, i) => (
            <button key={s} type="button" aria-label={`Size ${i + 1}`} aria-pressed={pen.size === s} className={pen.size === s ? "on" : ""} onClick={() => setPen({ ...pen, size: s })}>
              <i className="bk-dot" style={{ width: 4 + i * 4, height: 4 + i * 4 }} />
            </button>
          ))}
        </div>
      )}
      <div className="bk-grp">
        <button type="button" title="Add image (or paste / drop one on the board)" aria-label="Add image" onClick={() => file.current?.click()}>🖼️{big ? "" : <span> Image</span>}</button>
        {big && <button type="button" title="Take a photo" aria-label="Take a photo" onClick={() => cam.current?.click()}>📷</button>}
        {selImg && (
          <button type="button" className={`bk-pin ${selImg.pin ? "on" : ""}`} title={selImg.pin ? "Unpin: the image goes back on the board and moves with it" : "Pin: keep this image fixed on screen while you move around the board"} aria-label={selImg.pin ? "Unpin image" : "Pin image"} aria-pressed={!!selImg.pin} onClick={() => act({ k: "pin" })}>📌{big ? "" : <span> {selImg.pin ? "Unpin" : "Pin"}</span>}</button>
        )}
        {board.selected && <button type="button" title="Delete selected image" aria-label="Delete selected image" onClick={() => act({ k: "delimg" })}>❌</button>}
        <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => void onFiles(e.target.files)} />
        <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void onFiles(e.target.files)} />
      </div>
      <div className="bk-grp">
        <button type="button" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!board.topUndo()} onClick={() => act({ k: "undo" })}>↶</button>
        <button type="button" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" disabled={!board.topRedo()} onClick={() => act({ k: "redo" })}>↷</button>
        <button type="button" title="Clear page" aria-label="Clear page" disabled={page.strokes.length === 0 && page.images.length === 0} onClick={() => { if (confirm("Clear this page?")) act({ k: "clear" }); }}>🗑️</button>
      </div>
      <div className="bk-grp">
        <button type="button" title="Zoom out" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.25)}>－</button>
        <button type="button" className="bk-zoom" title="Reset to 100%" aria-label="Reset view to 100%" onClick={() => board.resetView()}>{Math.round(board.view.z * 100)}%</button>
        <button type="button" title="Zoom in" aria-label="Zoom in" onClick={() => zoomBy(1.25)}>＋</button>
        <button type="button" title="Fit everything on this page" aria-label="Fit content" onClick={() => board.fitContent()}>⤢{big ? "" : <span> Fit</span>}</button>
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

export const defaultPen: Pen = { tool: "pen", color: COLORS[0], size: SIZES.pen[1], draw: "pen" };

const surfaceCss = `
.bk-surface{position:relative;width:100%;border-radius:12px;overflow:hidden;background:#fff;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;overscroll-behavior:contain}
.bk-surface.drag{outline:3px dashed #22d3ee;outline-offset:-3px}
.bk-canvas{display:block;width:100%;height:100%;touch-action:none;cursor:crosshair}
.bk-surface.fill{width:100%;height:100%;border-radius:0}
.bk-guide{position:absolute;pointer-events:none;box-sizing:border-box;z-index:1}
.bk-guide.circle{border-radius:50%;border:2px dashed rgba(242,196,109,.9);background:rgba(242,196,109,.08)}
.bk-guide.rect{border:2px dashed rgba(34,211,238,.75)}
.bk-guide span{position:absolute;left:6px;top:4px;font:600 11px system-ui,sans-serif;color:#0e7490;background:rgba(255,255,255,.85);padding:1px 6px;border-radius:6px;white-space:nowrap}
.bk-guide.circle span{left:50%;top:50%;transform:translate(-50%,-50%);color:#92400e}
.bk-sel.pinned{border-color:#f59e0b;border-style:dashed}
.bk-sel{position:absolute;z-index:2;border:2px solid #22d3ee;box-shadow:0 0 0 1px rgba(4,34,42,.5);pointer-events:none;box-sizing:border-box}
.bk-h{position:absolute;right:-9px;bottom:-9px;width:16px;height:16px;border-radius:4px;background:#22d3ee;border:2px solid #04222a;cursor:nwse-resize}
.bk-x{position:absolute;right:-14px;top:-14px;width:28px;height:28px;border-radius:50%;border:2px solid #fff;background:#ef4444;color:#fff;font-size:13px;line-height:1;cursor:pointer;pointer-events:auto;display:grid;place-items:center;padding:0}
.bk-drop{position:absolute;inset:0;display:grid;place-items:center;background:rgba(34,211,238,.12);color:#04222a;font-weight:600;pointer-events:none}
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
.bk-bar .bk-zoom{font-size:12px;min-width:48px}
.bk-bar .bk-pin.on{background:rgba(245,158,11,.2);border-color:rgba(245,158,11,.7)}
.bk-bar .bk-bg{min-width:28px;width:28px;height:28px;padding:0;border-radius:7px;border:2px solid rgba(255,255,255,.25)}
.bk-bg.white{background:#fff}.bk-bg.black{background:#0b0f14}
.bk-bg.grid{background-color:#fff;background-image:linear-gradient(rgba(37,99,235,.45) 1px,transparent 1px),linear-gradient(90deg,rgba(37,99,235,.45) 1px,transparent 1px);background-size:7px 7px}
.bk-bar .bk-bg.on{border-color:#22d3ee}
.bk-bar.big{gap:10px}
.bk-bar.big button{min-width:46px;height:46px;font-size:20px;border-radius:12px}
.bk-bar.big .bk-zoom{font-size:14px;min-width:56px}
.bk-bar.big .bk-sw{min-width:34px;width:34px;height:34px}
.bk-bar.big .bk-bg{min-width:36px;width:36px;height:36px}
`;
