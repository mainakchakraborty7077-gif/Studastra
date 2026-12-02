"use client";

/**
 * The live-class board: a 1280x720 (16:9) drawing surface with pages, used by the
 * educator studio (/admin/live, where it can be streamed as a video source) and by the
 * phone / tablet writing pad (/admin/board). Both sides keep the same state by
 * exchanging small operations over a Supabase Realtime broadcast channel.
 *
 * Coordinates travel as integers 0..10000 (normalised 0-1 x 10000) and pressure 0..100,
 * so a stroke looks the same at any screen size.
 */

export const BW = 1280;
export const BH = 720;
export const Q = 10000;

export type Tool = "pen" | "hl" | "eraser";
export type Bg = "white" | "black" | "grid";
export type Stroke = { id: string; tool: Tool; c: string; w: number; p: number[] }; // p = [x,y,pressure, x,y,pressure, ...]
type Action = { id: string; k: "add"; s: Stroke } | { id: string; k: "clear"; prev: Stroke[] };
type Page = { bg: Bg; strokes: Stroke[]; undo: Action[]; redo: Action[] };

/** One operation sent between the studio and the pad. */
export type Op =
  | { t: "s"; id: string; pg: number; tool?: Tool; c?: string; w?: number; p: number[]; d?: 1 } // stroke points (chunk); d=1 ends it
  | { t: "x"; id: string } // stroke cancelled (two-finger gesture etc.)
  | { t: "undo"; pg: number; a: string }
  | { t: "redo"; pg: number; a: string }
  | { t: "clear"; pg: number; a: string }
  | { t: "bg"; pg: number; bg: Bg }
  | { t: "goto"; n: number }
  | { t: "add"; at: number };

export type SyncPage = { n: number; bg: Bg; strokes: Stroke[] };

export const COLORS = ["#111827", "#ffffff", "#ef4444", "#2563eb", "#16a34a", "#f97316", "#a855f7", "#facc15"];
export const SIZES: Record<Tool, number[]> = { pen: [2, 4, 7, 12], hl: [14, 22, 32, 44], eraser: [18, 36, 64, 110] };

export function bid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

function newPage(bg: Bg): Page { return { bg, strokes: [], undo: [], redo: [] }; }

export class Board {
  canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private layer: HTMLCanvasElement;
  private lg: CanvasRenderingContext2D;
  private scratch: HTMLCanvasElement;
  private sg: CanvasRenderingContext2D;
  private bgCache = new Map<Bg, HTMLCanvasElement>();
  pages: Page[] = [newPage("white")];
  cur = 0;
  /** Strokes still being drawn (local or remote), by id. */
  live = new Map<string, Stroke & { pg: number }>();
  /** Called after any change to pages / current page / background (for React state). */
  onChange: () => void = () => {};
  private raf = 0;
  private worker: Worker | null = null;
  private workerUrl = "";

  constructor() {
    const mk = () => { const c = document.createElement("canvas"); c.width = BW; c.height = BH; return c; };
    this.canvas = mk(); this.layer = mk(); this.scratch = mk();
    this.g = this.canvas.getContext("2d")!;
    this.lg = this.layer.getContext("2d")!;
    this.sg = this.scratch.getContext("2d")!;
    this.render();
  }

  get page() { return this.pages[this.cur]; }

  /**
   * Keep repainting at ~30 fps from a worker timer, so a captured stream keeps
   * sending frames even while this tab is in the background (rAF pauses there).
   */
  startTicker() {
    if (this.worker) return;
    this.workerUrl = URL.createObjectURL(new Blob(["setInterval(function(){postMessage(0)},33)"], { type: "text/javascript" }));
    this.worker = new Worker(this.workerUrl);
    this.worker.onmessage = () => this.render();
  }
  stopTicker() {
    this.worker?.terminate(); this.worker = null;
    if (this.workerUrl) URL.revokeObjectURL(this.workerUrl);
    this.workerUrl = "";
  }
  destroy() { this.stopTicker(); cancelAnimationFrame(this.raf); }

  /** Repaint on the next animation frame. */
  dirty() {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => { this.raf = 0; this.render(); });
  }

  // ---------- drawing ----------
  private background(bg: Bg) {
    let c = this.bgCache.get(bg);
    if (c) return c;
    c = document.createElement("canvas"); c.width = BW; c.height = BH;
    const g = c.getContext("2d")!;
    g.fillStyle = bg === "black" ? "#0b0f14" : "#ffffff";
    g.fillRect(0, 0, BW, BH);
    if (bg === "grid") {
      g.strokeStyle = "rgba(37,99,235,.16)"; g.lineWidth = 1;
      for (let x = 40; x < BW; x += 40) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, BH); g.stroke(); }
      for (let y = 40; y < BH; y += 40) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(BW, y + 0.5); g.stroke(); }
    }
    this.bgCache.set(bg, c);
    return c;
  }

  static drawStroke(g: CanvasRenderingContext2D, s: Stroke) {
    const p = s.p;
    const n = Math.floor(p.length / 3);
    if (n === 0) return;
    const X = (i: number) => (p[i * 3] / Q) * BW;
    const Y = (i: number) => (p[i * 3 + 1] / Q) * BH;
    g.save();
    g.lineCap = "round"; g.lineJoin = "round";
    if (s.tool === "eraser") { g.globalCompositeOperation = "destination-out"; g.strokeStyle = "#000"; g.fillStyle = "#000"; }
    else { g.strokeStyle = s.c; g.fillStyle = s.c; }
    if (s.tool === "hl") g.globalAlpha = 0.35;

    if (s.tool !== "pen") {
      // Constant width, drawn as one path so a translucent highlighter stays even.
      g.lineWidth = s.w;
      g.beginPath();
      g.moveTo(X(0), Y(0));
      if (n === 1) g.lineTo(X(0) + 0.01, Y(0));
      for (let i = 1; i < n - 1; i++) g.quadraticCurveTo(X(i), Y(i), (X(i) + X(i + 1)) / 2, (Y(i) + Y(i + 1)) / 2);
      if (n > 1) g.lineTo(X(n - 1), Y(n - 1));
      g.stroke();
      g.restore();
      return;
    }
    // Pen: width follows pressure (0..100, 50 = mouse / finger), smoothed through midpoints.
    const W = (i: number) => s.w * (0.35 + 1.3 * (p[i * 3 + 2] / 100));
    if (n === 1) { g.beginPath(); g.arc(X(0), Y(0), W(0) / 2, 0, Math.PI * 2); g.fill(); g.restore(); return; }
    let px = X(0), py = Y(0);
    for (let i = 1; i < n; i++) {
      const last = i === n - 1;
      const mx = last ? X(i) : (X(i) + X(i + 1)) / 2;
      const my = last ? Y(i) : (Y(i) + Y(i + 1)) / 2;
      g.lineWidth = (W(i - 1) + W(i)) / 2;
      g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(X(i), Y(i), mx, my); g.stroke();
      px = mx; py = my;
    }
    g.restore();
  }

  /** Redraw the committed strokes of the current page onto the cached layer. */
  private rebuild() {
    this.lg.clearRect(0, 0, BW, BH);
    for (const s of this.page.strokes) Board.drawStroke(this.lg, s);
    this.dirty();
  }

  render() {
    const g = this.g;
    g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
    g.drawImage(this.background(this.page.bg), 0, 0);
    const live = [...this.live.values()].filter((s) => s.pg === this.cur);
    if (live.length === 0) { g.drawImage(this.layer, 0, 0); return; }
    // Live strokes (an eraser too) are drawn on a copy of the layer, so nothing is committed early.
    this.sg.clearRect(0, 0, BW, BH);
    this.sg.drawImage(this.layer, 0, 0);
    for (const s of live) Board.drawStroke(this.sg, s);
    g.drawImage(this.scratch, 0, 0);
  }

  // ---------- state changes (applied the same way on both sides) ----------
  private ensure(pg: number) {
    while (this.pages.length <= pg) this.pages.push(newPage(this.pages[this.pages.length - 1]?.bg || "white"));
  }

  /** Add points to a live stroke, creating it on the first chunk; commit it when done. */
  strokePoints(op: Extract<Op, { t: "s" }>) {
    let s = this.live.get(op.id);
    if (!s) {
      s = { id: op.id, pg: op.pg, tool: op.tool || "pen", c: op.c || "#111827", w: op.w || 4, p: [] };
      this.live.set(op.id, s);
    }
    for (const v of op.p) s.p.push(v);
    if (op.d) {
      this.live.delete(op.id);
      if (s.p.length >= 3) this.commit({ id: s.id, tool: s.tool, c: s.c, w: s.w, p: s.p }, s.pg);
    }
    this.dirty();
  }

  cancelStroke(id: string) { if (this.live.delete(id)) this.dirty(); }

  private commit(s: Stroke, pg: number) {
    this.ensure(pg);
    const page = this.pages[pg];
    page.strokes.push(s);
    page.undo.push({ id: s.id, k: "add", s });
    if (page.undo.length > 300) page.undo.shift();
    page.redo = [];
    if (pg === this.cur) { Board.drawStroke(this.lg, s); this.dirty(); }
    this.onChange();
  }

  /** The id of the action an undo / redo on this page would act on, if any. */
  topUndo(pg = this.cur) { return this.pages[pg]?.undo.at(-1)?.id; }
  topRedo(pg = this.cur) { return this.pages[pg]?.redo.at(-1)?.id; }

  /** Undo the action with this id. Returns false when this side does not know it. */
  undo(pg: number, a: string): boolean {
    const page = this.pages[pg];
    if (!page) return false;
    const i = page.undo.findIndex((x) => x.id === a);
    if (i < 0) {
      // Not in our history (e.g. the pad joined later): still remove the stroke if we have it.
      const j = page.strokes.findIndex((s) => s.id === a);
      if (j < 0) return false;
      page.strokes.splice(j, 1);
    } else {
      const [act] = page.undo.splice(i, 1);
      if (act.k === "add") page.strokes = page.strokes.filter((s) => s.id !== act.s.id);
      else page.strokes = [...act.prev, ...page.strokes];
      page.redo.push(act);
    }
    if (pg === this.cur) this.rebuild();
    this.onChange();
    return true;
  }

  redo(pg: number, a: string): boolean {
    const page = this.pages[pg];
    if (!page) return false;
    const i = page.redo.findIndex((x) => x.id === a);
    if (i < 0) return false;
    const [act] = page.redo.splice(i, 1);
    if (act.k === "add") page.strokes.push(act.s);
    else { act.prev = page.strokes; page.strokes = []; }
    page.undo.push(act);
    if (pg === this.cur) this.rebuild();
    this.onChange();
    return true;
  }

  clear(pg: number, a: string) {
    this.ensure(pg);
    const page = this.pages[pg];
    if (page.strokes.length === 0) return;
    page.undo.push({ id: a, k: "clear", prev: page.strokes });
    page.strokes = []; page.redo = [];
    if (pg === this.cur) this.rebuild();
    this.onChange();
  }

  setBg(pg: number, bg: Bg) {
    this.ensure(pg);
    this.pages[pg].bg = bg;
    if (pg === this.cur) this.dirty();
    this.onChange();
  }

  goto(n: number) {
    this.ensure(n);
    this.cur = Math.max(0, Math.min(n, this.pages.length - 1));
    this.rebuild();
    this.onChange();
  }

  addPage(at: number) {
    const bg = this.pages[Math.min(at - 1, this.pages.length - 1)]?.bg || "white";
    this.pages.splice(Math.max(0, Math.min(at, this.pages.length)), 0, newPage(bg));
    this.cur = Math.max(0, Math.min(at, this.pages.length - 1));
    this.rebuild();
    this.onChange();
  }

  /** Apply an operation received from the other side. Returns false if it could not be applied. */
  apply(op: Op): boolean {
    switch (op.t) {
      case "s": this.strokePoints(op); return true;
      case "x": this.cancelStroke(op.id); return true;
      case "undo": return this.undo(op.pg, op.a);
      case "redo": return this.redo(op.pg, op.a);
      case "clear": this.clear(op.pg, op.a); return true;
      case "bg": this.setBg(op.pg, op.bg); return true;
      case "goto": this.goto(op.n); return true;
      case "add": this.addPage(op.at); return true;
    }
  }

  // ---------- full-state sync for a pad that joins late ----------
  snapshot(): { cur: number; count: number; pages: SyncPage[] } {
    return { cur: this.cur, count: this.pages.length, pages: this.pages.map((p, n) => ({ n, bg: p.bg, strokes: p.strokes })) };
  }

  /** Start a fresh state of `count` pages; pages are then filled in by loadPage(). */
  resetTo(count: number, cur: number) {
    this.pages = Array.from({ length: Math.max(1, count) }, () => newPage("white"));
    this.live.clear();
    this.cur = Math.max(0, Math.min(cur, this.pages.length - 1));
    this.rebuild();
    this.onChange();
  }

  loadPage(sp: SyncPage, append: boolean) {
    this.ensure(sp.n);
    const page = this.pages[sp.n];
    page.bg = sp.bg;
    page.strokes = append ? [...page.strokes, ...sp.strokes] : [...sp.strokes];
    page.undo = page.strokes.map((s) => ({ id: s.id, k: "add" as const, s }));
    page.redo = [];
    if (sp.n === this.cur) this.rebuild();
    this.onChange();
  }

  /** Is anything drawn on any page? */
  hasInk() { return this.pages.some((p) => p.strokes.length > 0); }
}
