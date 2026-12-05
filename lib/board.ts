"use client";

/**
 * The live-class board: an infinite drawing surface with pages, used by the educator
 * studio (/admin/live, where its view can be streamed as a video source) and by the
 * phone / tablet writing pad (/admin/board). Both sides keep the same content by
 * exchanging small operations over a Supabase Realtime broadcast channel.
 *
 * Content lives in world coordinates (1 unit = 1 output pixel at 100% zoom). Each
 * device has its own view of every page (centre + zoom) and renders that view onto
 * `canvas` (W x H output pixels: 1280x720, or 960x720 for "Board + camera (side)").
 * Pen width is in world units, so a line keeps its look relative to the writing.
 * Images (e.g. a screenshot of a question) sit under the ink; their pixels are sent
 * separately (see BoardLink) and appear once they arrive.
 *
 * A pinned image (e.g. the question being solved) stays at a fixed place on screen
 * whatever the pan / zoom: its `pin` box is in output pixels measured from the centre
 * of the frame, so it lands in the same spot on the studio (1280 or 960 wide) and in
 * the studio's frame on the pad. It keeps its world box too (where it was when it was
 * pinned), which is where the notes PDF draws it.
 *
 * The laser pointer is drawn on the canvas (so students see it) but is never stored.
 */

export const OUT_W = 1280;
export const OUT_H = 720;
export const SIDE_W = 960;
export const MIN_Z = 0.1;
export const MAX_Z = 8;

/** "Board + camera (small circle)": the camera circle's size and margin at 1280x720. */
export const CIRCLE_D = 184;
export const CIRCLE_M = 18;
export type Corner = "br" | "bl" | "tr" | "tl";
/** Top-left and diameter of the camera circle in a W x H frame. */
export function circleBox(c: Corner, W = OUT_W, H = OUT_H) {
  const x = c === "bl" || c === "tl" ? CIRCLE_M : W - CIRCLE_D - CIRCLE_M;
  const y = c === "tl" || c === "tr" ? CIRCLE_M : H - CIRCLE_D - CIRCLE_M;
  return { x, y, d: CIRCLE_D };
}

export type DrawTool = "pen" | "hl" | "eraser";
export type Tool = DrawTool | "select" | "hand" | "laser";
export type Bg = "white" | "black" | "grid";
export type Stroke = { id: string; tool: DrawTool; c: string; w: number; p: number[] }; // p = [x,y,pressure, ...] in world units
/** pin = [dx, dy, w, h] in output pixels from the frame centre, when the image is pinned to the screen. */
export type Img = { id: string; x: number; y: number; w: number; h: number; pin?: Box | null };
export type Box = [number, number, number, number];
export type View = { cx: number; cy: number; z: number };
export type PinState = { b: Box; p: Box | null };
type Action =
  | { id: string; k: "add"; s: Stroke }
  | { id: string; k: "clear"; prev: Stroke[]; prevImgs: Img[] }
  | { id: string; k: "img"; img: Img }
  | { id: string; k: "imv"; img: string; from: Box; to: Box; s?: 1 }
  | { id: string; k: "pin"; img: string; from: PinState; to: PinState }
  | { id: string; k: "idel"; img: Img; at: number };
type Page = { bg: Bg; strokes: Stroke[]; images: Img[]; undo: Action[]; redo: Action[]; view: View };

/** One operation sent between the studio and the pad. */
export type Op =
  | { t: "s"; id: string; pg: number; tool?: DrawTool; c?: string; w?: number; p: number[]; d?: 1 } // stroke points (chunk); d=1 ends it
  | { t: "x"; id: string } // stroke cancelled (two-finger gesture etc.)
  | { t: "undo"; pg: number; a: string }
  | { t: "redo"; pg: number; a: string }
  | { t: "clear"; pg: number; a: string }
  | { t: "bg"; pg: number; bg: Bg }
  | { t: "goto"; n: number }
  | { t: "add"; at: number }
  | { t: "img"; pg: number; im: Img } // image added (pixels follow as img-data); action id = image id
  | { t: "im"; pg: number; id: string; b: Box; a?: string; f?: Box; s?: 1 } // image moved / resized; a = final (history), f = where it was; s = pinned (screen) box
  | { t: "pin"; pg: number; id: string; p: Box | null; b: Box; a: string } // image pinned to the screen (p) or unpinned (p = null, back in the world at b)
  | { t: "lz"; id: string; p: number[]; d?: 1 } // laser pointer points [x,y,...] in world units; d=1 released
  | { t: "idel"; pg: number; id: string; a: string }
  | { t: "v"; pg: number; v: View }; // the pad's view (the studio follows it when "Follow pad view" is on)

export type SyncPage = { n: number; bg: Bg; strokes: Stroke[]; images: Img[] };

export const COLORS = ["#111827", "#ffffff", "#ef4444", "#2563eb", "#16a34a", "#f97316", "#a855f7", "#facc15"];
export const SIZES: Record<DrawTool, number[]> = { pen: [2, 4, 7, 12], hl: [14, 22, 32, 44], eraser: [18, 36, 64, 110] };
export const isDraw = (t: Tool): t is DrawTool => t === "pen" || t === "hl" || t === "eraser";

export function bid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}
export const r1 = (v: number) => Math.round(v * 10) / 10;
const clampZ = (z: number) => Math.max(MIN_Z, Math.min(MAX_Z, z));
const homeView = (): View => ({ cx: OUT_W / 2, cy: OUT_H / 2, z: 1 });
function newPage(bg: Bg): Page { return { bg, strokes: [], images: [], undo: [], redo: [], view: homeView() }; }
const boxOf = (i: Img): Box => [i.x, i.y, i.w, i.h];

const bboxCache = new WeakMap<Stroke, [number, number, number, number]>();
function strokeBox(s: Stroke) {
  let b = bboxCache.get(s);
  if (b) return b;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i + 1 < s.p.length; i += 3) {
    const x = s.p[i], y = s.p[i + 1];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const m = s.w * 1.4;
  b = [x0 - m, y0 - m, x1 + m, y1 + m];
  bboxCache.set(s, b);
  return b;
}

export type BoardEvent = "change" | "view";

export class Board {
  canvas: HTMLCanvasElement;
  W = OUT_W;
  H = OUT_H;
  private g: CanvasRenderingContext2D;
  private layer: HTMLCanvasElement;
  private lg: CanvasRenderingContext2D;
  private scratch: HTMLCanvasElement;
  private sg: CanvasRenderingContext2D;
  private layerKey = "";
  pages: Page[] = [newPage("white")];
  cur = 0;
  /** Strokes still being drawn (local or remote), by id. */
  live = new Map<string, Stroke & { pg: number }>();
  /** Image pixels (data URLs) and decoded elements, by image id. */
  imgData = new Map<string, string>();
  private imgEl = new Map<string, HTMLImageElement>();
  /** The selected image (select tool); its handles are drawn by the UI, never on `canvas`. */
  selected: string | null = null;
  /** Studio only: follow the views the pad sends. */
  followRemote = false;
  remoteViews = new Map<number, View>();
  /** While this device is drawing / panning, a followed remote view waits (so the board never jumps under the pen). */
  private hold = false;
  private heldView: View | null = null;
  /** Ids of actions made on this device: undo / redo prefer them, so two devices writing at once don't undo each other. */
  mine = new Set<string>();
  /** The area students see (the studio's frame) inside this canvas; the pad's canvas can be bigger. */
  frame: { w: number; h: number } | null = null;
  /** Laser pointers being shown (world points with the time they arrived). */
  lasers = new Map<string, { pts: { x: number; y: number; t: number }[]; up: number }>();
  private exporting = false;
  /** Called when the user of this device changes the view (the pad sends it on). */
  onUserView: (pg: number, v: View) => void = () => {};
  private subs = new Set<(e: BoardEvent) => void>();
  private raf = 0;
  private worker: Worker | null = null;
  private workerUrl = "";

  constructor() {
    const mk = () => { const c = document.createElement("canvas"); c.width = this.W; c.height = this.H; return c; };
    this.canvas = mk(); this.layer = mk(); this.scratch = mk();
    this.g = this.canvas.getContext("2d")!;
    this.lg = this.layer.getContext("2d")!;
    this.sg = this.scratch.getContext("2d")!;
    this.render();
  }

  get page() { return this.pages[this.cur]; }
  get view() { return this.page.view; }
  get frameW() { return Math.min(this.frame?.w ?? this.W, this.W); }
  get frameH() { return Math.min(this.frame?.h ?? this.H, this.H); }

  subscribe(fn: (e: BoardEvent) => void) { this.subs.add(fn); return () => { this.subs.delete(fn); }; }
  private emit(e: BoardEvent) { for (const f of [...this.subs]) f(e); }
  private changed() { this.emit("change"); }

  /** Output size (1280x720, or 960x720 when the camera takes a side strip). */
  setSize(w: number, h: number) {
    if (w === this.W && h === this.H) return;
    this.W = w; this.H = h;
    for (const c of [this.canvas, this.layer, this.scratch]) { c.width = w; c.height = h; }
    this.layerKey = "";
    this.render();
    this.emit("view"); this.changed();
  }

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
  destroy() { this.stopTicker(); cancelAnimationFrame(this.raf); this.subs.clear(); }

  /** Repaint on the next animation frame. */
  dirty() {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => { this.raf = 0; this.render(); });
  }
  private dirtyLayer() { this.layerKey = ""; this.dirty(); }

  // ---------- view ----------
  /** Output pixel -> world. */
  toWorld(sx: number, sy: number): [number, number] {
    const v = this.view;
    return [v.cx + (sx - this.W / 2) / v.z, v.cy + (sy - this.H / 2) / v.z];
  }
  /** World -> output pixel. */
  toScreen(x: number, y: number): [number, number] {
    const v = this.view;
    return [(x - v.cx) * v.z + this.W / 2, (y - v.cy) * v.z + this.H / 2];
  }
  setView(v: View, user = false) {
    const nv = { cx: v.cx, cy: v.cy, z: clampZ(v.z) };
    if (!isFinite(nv.cx) || !isFinite(nv.cy) || !isFinite(nv.z)) return;
    this.page.view = nv;
    this.dirtyLayer();
    this.emit("view");
    if (user) this.onUserView(this.cur, nv);
  }
  /** Zoom by `k` keeping the output pixel (sx, sy) fixed (defaults to the centre). */
  zoomAt(k: number, sx = this.W / 2, sy = this.H / 2, user = true) {
    const v = this.view;
    const [wx, wy] = this.toWorld(sx, sy);
    const z = clampZ(v.z * k);
    this.setView({ cx: wx - (sx - this.W / 2) / z, cy: wy - (sy - this.H / 2) / z, z }, user);
  }
  panBy(dx: number, dy: number, user = true) { const v = this.view; this.setView({ cx: v.cx + dx / v.z, cy: v.cy + dy / v.z, z: v.z }, user); }
  resetView(user = true) { this.setView(homeView(), user); }
  /** Fit everything on the page into view (or go home when the page is empty). */
  fitContent(user = true) {
    const p = this.page;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of p.strokes) { const b = strokeBox(s); x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]); }
    for (const i of p.images) { x0 = Math.min(x0, i.x); y0 = Math.min(y0, i.y); x1 = Math.max(x1, i.x + i.w); y1 = Math.max(y1, i.y + i.h); }
    if (!isFinite(x0)) { this.resetView(user); return; }
    const w = Math.max(40, x1 - x0), h = Math.max(40, y1 - y0);
    const z = clampZ(Math.min((this.W * 0.92) / w, (this.H * 0.92) / h, 2));
    this.setView({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, z }, user);
  }
  /**
   * Notes export: every page with something on it, zoomed to fit its content, as JPEG
   * data URLs at the output size. Runs synchronously and puts the view back, so the
   * live stream never shows the in-between frames.
   */
  exportPages(): { url: string; w: number; h: number }[] {
    const cur = this.cur, views = this.pages.map((p) => ({ ...p.view })), sel = this.selected;
    const keep = { W: this.W, H: this.H, canvas: this.canvas, layer: this.layer, scratch: this.scratch, g: this.g, lg: this.lg, sg: this.sg };
    const out: { url: string; w: number; h: number }[] = [];
    this.selected = null;
    this.exporting = true; // pinned images at their world place, no laser
    try {
      for (let pg = 0; pg < this.pages.length; pg++) {
        const p = this.pages[pg];
        if (!p.strokes.length && !p.images.length) continue;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const st of p.strokes) { const b = strokeBox(st); x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]); }
        for (const i of p.images) { x0 = Math.min(x0, i.x); y0 = Math.min(y0, i.y); x1 = Math.max(x1, i.x + i.w); y1 = Math.max(y1, i.y + i.h); }
        const m = 30;
        x0 -= m; y0 -= m; x1 += m; y1 += m;
        const w = Math.max(200, x1 - x0), h = Math.max(120, y1 - y0);
        // Crop to the ink and render it sharp: about 2000 px wide, never more than 6000 px tall.
        let z = Math.min(2000 / w, 4);
        if (h * z > 6000) z = 6000 / h;
        const W = Math.max(1, Math.round(w * z)), H = Math.max(1, Math.round(h * z));
        // Draw on fresh canvases so the live stream's canvas is never touched.
        const mk = () => { const c = document.createElement("canvas"); c.width = W; c.height = H; return c; };
        this.canvas = mk(); this.layer = mk(); this.scratch = mk();
        this.g = this.canvas.getContext("2d")!; this.lg = this.layer.getContext("2d")!; this.sg = this.scratch.getContext("2d")!;
        this.W = W; this.H = H;
        this.cur = pg;
        p.view = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, z };
        this.layerKey = "";
        this.render();
        out.push({ url: this.canvas.toDataURL("image/jpeg", 0.93), w: W, h: H });
      }
    } finally {
      this.exporting = false;
      Object.assign(this, keep);
      this.pages.forEach((p, i) => { p.view = views[i]; });
      this.cur = cur; this.selected = sel; this.layerKey = "";
      this.render();
    }
    return out;
  }
  /** True when any page has ink or a picture. */
  hasContent() { return this.pages.some((p) => p.strokes.length > 0 || p.images.length > 0); }
  setFollow(on: boolean) {
    this.followRemote = on;
    const rv = this.remoteViews.get(this.cur);
    if (on && rv) this.setView(rv);
  }
  /** Busy drawing / panning on this device: hold followed views until it is done. */
  setHold(on: boolean) {
    if (this.hold === on) return;
    this.hold = on;
    if (!on && this.heldView) { const v = this.heldView; this.heldView = null; if (this.followRemote) this.setView(v); }
  }

  // ---------- drawing ----------
  private tf(g: CanvasRenderingContext2D) {
    const v = this.view;
    g.setTransform(v.z, 0, 0, v.z, this.W / 2 - v.cx * v.z, this.H / 2 - v.cy * v.z);
  }

  private background(g: CanvasRenderingContext2D) {
    const bg = this.page.bg;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
    g.fillStyle = bg === "black" ? "#0b0f14" : "#ffffff";
    g.fillRect(0, 0, this.W, this.H);
    if (bg !== "grid") return;
    const v = this.view;
    let s = 40;
    while (s * v.z < 14) s *= 5;
    while (s * v.z > 220 && s > 1.6) s /= 5;
    const [wx0, wy0] = this.toWorld(0, 0);
    const [wx1, wy1] = this.toWorld(this.W, this.H);
    g.lineWidth = 1;
    const lines = (major: boolean) => {
      g.strokeStyle = major ? "rgba(37,99,235,.26)" : "rgba(37,99,235,.13)";
      g.beginPath();
      for (let i = Math.ceil(wx0 / s); i * s <= wx1; i++) {
        if ((Math.round(i) % 5 === 0) !== major) continue;
        const x = Math.round((i * s - v.cx) * v.z + this.W / 2) + 0.5;
        g.moveTo(x, 0); g.lineTo(x, this.H);
      }
      for (let i = Math.ceil(wy0 / s); i * s <= wy1; i++) {
        if ((Math.round(i) % 5 === 0) !== major) continue;
        const y = Math.round((i * s - v.cy) * v.z + this.H / 2) + 0.5;
        g.moveTo(0, y); g.lineTo(this.W, y);
      }
      g.stroke();
    };
    lines(false); lines(true);
  }

  static drawStroke(g: CanvasRenderingContext2D, s: Stroke) {
    const p = s.p;
    const n = Math.floor(p.length / 3);
    if (n === 0) return;
    const X = (i: number) => p[i * 3];
    const Y = (i: number) => p[i * 3 + 1];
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

  private visible(b: [number, number, number, number]) {
    const [x0, y0] = this.toWorld(0, 0);
    const [x1, y1] = this.toWorld(this.W, this.H);
    return b[2] >= x0 && b[0] <= x1 && b[3] >= y0 && b[1] <= y1;
  }

  /** Redraw the committed ink of the current page (in view) onto the cached layer. */
  private rebuild() {
    const v = this.view;
    this.lg.setTransform(1, 0, 0, 1, 0, 0);
    this.lg.clearRect(0, 0, this.W, this.H);
    this.tf(this.lg);
    for (const s of this.page.strokes) if (this.visible(strokeBox(s))) Board.drawStroke(this.lg, s);
    this.lg.setTransform(1, 0, 0, 1, 0, 0);
    this.layerKey = `${this.cur}|${v.cx}|${v.cy}|${v.z}|${this.W}`;
  }

  private drawImages(g: CanvasRenderingContext2D) {
    const imgs = this.page.images;
    if (!imgs.length) return;
    this.tf(g);
    for (const im of imgs) {
      if (im.pin && !this.exporting) continue; // drawn on top, in screen space
      if (!this.visible([im.x, im.y, im.x + im.w, im.y + im.h])) continue;
      const el = this.imgEl.get(im.id);
      if (el && el.complete && el.naturalWidth) g.drawImage(el, im.x, im.y, im.w, im.h);
      else {
        g.fillStyle = this.page.bg === "black" ? "rgba(255,255,255,.08)" : "rgba(15,23,42,.06)";
        g.fillRect(im.x, im.y, im.w, im.h);
        g.setTransform(1, 0, 0, 1, 0, 0);
        const [sx, sy] = this.toScreen(im.x + im.w / 2, im.y + im.h / 2);
        g.fillStyle = this.page.bg === "black" ? "rgba(255,255,255,.5)" : "rgba(15,23,42,.45)";
        g.font = "16px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
        g.fillText("Loading image…", sx, sy);
        this.tf(g);
      }
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }

  render() {
    const g = this.g;
    const v = this.view;
    if (this.layerKey !== `${this.cur}|${v.cx}|${v.cy}|${v.z}|${this.W}`) this.rebuild();
    this.background(g);
    this.drawImages(g);
    g.setTransform(1, 0, 0, 1, 0, 0);
    const live = [...this.live.values()].filter((s) => s.pg === this.cur);
    if (live.length === 0) g.drawImage(this.layer, 0, 0);
    else {
      // Live strokes (an eraser too) are drawn on a copy of the layer, so nothing is committed early.
      this.sg.setTransform(1, 0, 0, 1, 0, 0);
      this.sg.clearRect(0, 0, this.W, this.H);
      this.sg.drawImage(this.layer, 0, 0);
      this.tf(this.sg);
      for (const s of live) Board.drawStroke(this.sg, s);
      this.sg.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(this.scratch, 0, 0);
    }
    if (this.exporting) return;
    this.drawPinned(g);
    this.drawLasers(g);
  }

  /** Screen box of a pinned image on this canvas. */
  pinRect(im: Img): Box {
    const p = im.pin!;
    return [this.W / 2 + p[0], this.H / 2 + p[1], p[2], p[3]];
  }
  /** Where an image shows on this canvas, in output pixels [x, y, w, h]. */
  screenRect(im: Img): Box {
    if (im.pin) return this.pinRect(im);
    const [x0, y0] = this.toScreen(im.x, im.y);
    return [x0, y0, im.w * this.view.z, im.h * this.view.z];
  }

  private drawPinned(g: CanvasRenderingContext2D) {
    const pins = this.page.images.filter((m) => m.pin);
    if (!pins.length) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    for (const im of pins) {
      const [x, y, w, h] = this.pinRect(im);
      const el = this.imgEl.get(im.id);
      g.save();
      g.shadowColor = "rgba(15,23,42,.28)"; g.shadowBlur = 10; g.shadowOffsetY = 2;
      g.fillStyle = "#ffffff"; g.fillRect(x, y, w, h);
      g.restore();
      if (el && el.complete && el.naturalWidth) g.drawImage(el, x, y, w, h);
      else {
        g.fillStyle = "rgba(15,23,42,.45)"; g.font = "16px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
        g.fillText("Loading image…", x + w / 2, y + h / 2);
      }
      g.strokeStyle = "rgba(15,23,42,.25)"; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }
  }

  // ---------- laser pointer (never stored) ----------
  laserPoints(op: Extract<Op, { t: "lz" }>) {
    let l = this.lasers.get(op.id);
    if (!l) { l = { pts: [], up: 0 }; this.lasers.set(op.id, l); }
    const now = performance.now();
    const n = Math.floor(op.p.length / 2);
    // Points of one batch arrive together: spread them over the last ~100 ms so the trail looks smooth.
    for (let i = 0; i < n; i++) l.pts.push({ x: op.p[i * 2], y: op.p[i * 2 + 1], t: now - (n - 1 - i) * (100 / Math.max(1, n)) });
    if (l.pts.length > 80) l.pts.splice(0, l.pts.length - 80);
    if (op.d) l.up = now;
    this.dirty();
  }

  private drawLasers(g: CanvasRenderingContext2D) {
    if (!this.lasers.size) return;
    const now = performance.now();
    const TRAIL = 450, LINGER = 1000;
    g.setTransform(1, 0, 0, 1, 0, 0);
    for (const [id, l] of this.lasers) {
      if (l.up && now - l.up > LINGER) { this.lasers.delete(id); continue; }
      const fade = l.up ? Math.max(0, 1 - (now - l.up) / LINGER) : 1;
      const pts = l.pts.filter((p) => now - p.t < TRAIL);
      const last = l.pts[l.pts.length - 1];
      if (!last) continue;
      g.save();
      g.lineCap = "round"; g.lineJoin = "round";
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const k = 1 - (now - b.t) / TRAIL;
        const [x0, y0] = this.toScreen(a.x, a.y), [x1, y1] = this.toScreen(b.x, b.y);
        g.strokeStyle = `rgba(255,30,30,${(0.6 * k * fade).toFixed(3)})`;
        g.lineWidth = 2 + 5 * k;
        g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      }
      const [x, y] = this.toScreen(last.x, last.y);
      g.globalAlpha = fade;
      g.fillStyle = "rgba(255,40,40,.28)"; g.beginPath(); g.arc(x, y, 17, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#ff1a1a"; g.beginPath(); g.arc(x, y, 8, 0, Math.PI * 2); g.fill();
      g.fillStyle = "rgba(255,255,255,.9)"; g.beginPath(); g.arc(x, y, 2.5, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    // Keep animating the fade on screen (the stream's own ticker repaints too).
    if (this.lasers.size) this.dirty();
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

  private record(page: Page, a: Action) {
    page.undo.push(a);
    if (page.undo.length > 300) page.undo.shift();
    page.redo = [];
  }

  private commit(s: Stroke, pg: number) {
    this.ensure(pg);
    const page = this.pages[pg];
    page.strokes.push(s);
    this.record(page, { id: s.id, k: "add", s });
    if (pg === this.cur && this.layerKey) {
      this.tf(this.lg); Board.drawStroke(this.lg, s); this.lg.setTransform(1, 0, 0, 1, 0, 0);
      this.dirty();
    }
    this.changed();
  }

  // ---------- images ----------
  /** Store an image's pixels (once they have all arrived). */
  setImageData(id: string, data: string) {
    if (this.imgData.get(id) === data) return;
    this.imgData.set(id, data);
    const el = new Image();
    el.onload = () => { this.dirty(); this.changed(); };
    el.src = data;
    this.imgEl.set(id, el);
    this.dirty();
  }
  findImage(id: string): { pg: number; im: Img } | null {
    for (let pg = 0; pg < this.pages.length; pg++) {
      const im = this.pages[pg].images.find((x) => x.id === id);
      if (im) return { pg, im };
    }
    return null;
  }
  addImage(pg: number, im: Img) {
    this.ensure(pg);
    const page = this.pages[pg];
    if (page.images.some((x) => x.id === im.id)) return;
    const copy = { ...im };
    page.images.push(copy);
    this.record(page, { id: im.id, k: "img", img: copy });
    if (pg === this.cur) this.dirty();
    this.changed();
  }
  /** Move / resize. With `a` the move is final and goes into the history (from `f`). */
  moveImage(pg: number, id: string, b: Box, a?: string, f?: Box, s?: 1) {
    const page = this.pages[pg];
    const im = page?.images.find((x) => x.id === id);
    if (!im) return false;
    if (s) im.pin = [...b] as Box;
    else [im.x, im.y, im.w, im.h] = b;
    if (a && f) this.record(page, { id: a, k: "imv", img: id, from: f, to: [...b] as Box, ...(s ? { s } : {}) });
    if (pg === this.cur) this.dirty();
    this.emit("view");
    if (a) this.changed();
    return true;
  }
  deleteImage(pg: number, id: string, a: string) {
    const page = this.pages[pg];
    const at = page?.images.findIndex((x) => x.id === id) ?? -1;
    if (!page || at < 0) return false;
    const [img] = page.images.splice(at, 1);
    this.record(page, { id: a, k: "idel", img, at });
    if (this.selected === id) this.selected = null;
    if (pg === this.cur) this.dirty();
    this.emit("view"); this.changed();
    return true;
  }
  /** Pin an image to the screen (p = its screen box) or unpin it (p = null, back in the world at b). */
  pinImage(pg: number, id: string, p: Box | null, b: Box, a: string) {
    const page = this.pages[pg];
    const im = page?.images.find((x) => x.id === id);
    if (!im) return false;
    const from: PinState = { b: boxOf(im), p: im.pin ? ([...im.pin] as Box) : null };
    const to: PinState = { b: [...b] as Box, p: p ? ([...p] as Box) : null };
    this.setPin(im, to);
    this.record(page, { id: a, k: "pin", img: id, from, to });
    if (pg === this.cur) this.dirty();
    this.emit("view"); this.changed();
    return true;
  }
  private setPin(im: Img, st: PinState) {
    [im.x, im.y, im.w, im.h] = st.b;
    im.pin = st.p ? ([...st.p] as Box) : null;
  }
  select(id: string | null) { if (this.selected !== id) { this.selected = id; this.emit("view"); } }
  /** Topmost image of the current page under a world point. */
  imageAt(x: number, y: number): Img | null {
    const imgs = this.page.images;
    for (let i = imgs.length - 1; i >= 0; i--) {
      const m = imgs[i];
      if (m.pin) continue;
      if (x >= m.x && x <= m.x + m.w && y >= m.y && y <= m.y + m.h) return m;
    }
    return null;
  }

  /** Topmost image under an output pixel: pinned images first (they are on top). */
  hitImage(sx: number, sy: number): Img | null {
    const imgs = this.page.images;
    for (let i = imgs.length - 1; i >= 0; i--) {
      const m = imgs[i];
      if (!m.pin) continue;
      const [x, y, w, h] = this.pinRect(m);
      if (sx >= x && sx <= x + w && sy >= y && sy <= y + h) return m;
    }
    const [wx, wy] = this.toWorld(sx, sy);
    return this.imageAt(wx, wy);
  }

  // ---------- undo / redo ----------
  /**
   * The id of the action an undo / redo on this page would act on, if any: the newest
   * one made on this device, else the newest one (e.g. after a reload).
   */
  topUndo(pg = this.cur) {
    const u = this.pages[pg]?.undo;
    if (!u?.length) return undefined;
    for (let i = u.length - 1; i >= 0; i--) if (this.mine.has(u[i].id)) return u[i].id;
    return u[u.length - 1].id;
  }
  topRedo(pg = this.cur) {
    const r = this.pages[pg]?.redo;
    if (!r?.length) return undefined;
    for (let i = r.length - 1; i >= 0; i--) if (this.mine.has(r[i].id)) return r[i].id;
    return r[r.length - 1].id;
  }

  private setBox(page: Page, id: string, b: Box, s?: 1) {
    const im = page.images.find((x) => x.id === id);
    if (!im) return;
    if (s) im.pin = [...b] as Box;
    else [im.x, im.y, im.w, im.h] = b;
  }

  private revert(page: Page, act: Action) {
    switch (act.k) {
      case "add": page.strokes = page.strokes.filter((s) => s.id !== act.s.id); break;
      case "clear": page.strokes = [...act.prev, ...page.strokes]; page.images = [...act.prevImgs, ...page.images]; break;
      case "img": page.images = page.images.filter((x) => x.id !== act.img.id); break;
      case "imv": this.setBox(page, act.img, act.from, act.s); break;
      case "pin": { const im = page.images.find((x) => x.id === act.img); if (im) this.setPin(im, act.from); break; }
      case "idel": if (!page.images.some((x) => x.id === act.img.id)) page.images.splice(Math.min(act.at, page.images.length), 0, act.img); break;
    }
  }
  private reapply(page: Page, act: Action) {
    switch (act.k) {
      case "add": page.strokes.push(act.s); break;
      case "clear": act.prev = page.strokes; act.prevImgs = page.images; page.strokes = []; page.images = []; break;
      case "img": if (!page.images.some((x) => x.id === act.img.id)) page.images.push(act.img); break;
      case "imv": this.setBox(page, act.img, act.to, act.s); break;
      case "pin": { const im = page.images.find((x) => x.id === act.img); if (im) this.setPin(im, act.to); break; }
      case "idel": page.images = page.images.filter((x) => x.id !== act.img.id); break;
    }
  }
  private afterHistory(pg: number) {
    const page = this.pages[pg];
    if (this.selected && !page.images.some((x) => x.id === this.selected) && pg === this.cur) this.selected = null;
    if (pg === this.cur) this.dirtyLayer();
    this.emit("view"); this.changed();
  }

  /** Undo the action with this id. Returns false when this side does not know it. */
  undo(pg: number, a: string): boolean {
    const page = this.pages[pg];
    if (!page) return false;
    const i = page.undo.findIndex((x) => x.id === a);
    if (i < 0) {
      // Not in our history (e.g. the pad joined later): still remove the stroke / image if we have it.
      const j = page.strokes.findIndex((s) => s.id === a);
      const k = page.images.findIndex((m) => m.id === a);
      if (j < 0 && k < 0) return false;
      if (j >= 0) page.strokes.splice(j, 1);
      if (k >= 0) page.images.splice(k, 1);
    } else {
      const [act] = page.undo.splice(i, 1);
      this.revert(page, act);
      page.redo.push(act);
    }
    this.afterHistory(pg);
    return true;
  }

  redo(pg: number, a: string): boolean {
    const page = this.pages[pg];
    if (!page) return false;
    const i = page.redo.findIndex((x) => x.id === a);
    if (i < 0) return false;
    const [act] = page.redo.splice(i, 1);
    this.reapply(page, act);
    page.undo.push(act);
    this.afterHistory(pg);
    return true;
  }

  clear(pg: number, a: string) {
    this.ensure(pg);
    const page = this.pages[pg];
    if (page.strokes.length === 0 && page.images.length === 0) return;
    page.undo.push({ id: a, k: "clear", prev: page.strokes, prevImgs: page.images });
    page.strokes = []; page.images = []; page.redo = [];
    this.afterHistory(pg);
  }

  setBg(pg: number, bg: Bg) {
    this.ensure(pg);
    this.pages[pg].bg = bg;
    if (pg === this.cur) this.dirty();
    this.changed();
  }

  goto(n: number) {
    this.ensure(n);
    this.cur = Math.max(0, Math.min(n, this.pages.length - 1));
    this.selected = null;
    const rv = this.followRemote ? this.remoteViews.get(this.cur) : undefined;
    if (rv) this.page.view = { ...rv };
    this.dirtyLayer();
    this.emit("view"); this.changed();
  }

  addPage(at: number) {
    const bg = this.pages[Math.min(at - 1, this.pages.length - 1)]?.bg || "white";
    const i = Math.max(0, Math.min(at, this.pages.length));
    this.pages.splice(i, 0, newPage(bg));
    // Pages after the new one shift: so do the remembered pad views.
    const rv = new Map<number, View>();
    for (const [k, v] of this.remoteViews) rv.set(k >= i ? k + 1 : k, v);
    this.remoteViews = rv;
    this.cur = Math.max(0, Math.min(at, this.pages.length - 1));
    this.selected = null;
    this.dirtyLayer();
    this.emit("view"); this.changed();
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
      case "img": this.addImage(op.pg, op.im); return true;
      case "im": return this.moveImage(op.pg, op.id, op.b, op.a, op.f, op.s);
      case "idel": return this.deleteImage(op.pg, op.id, op.a) || true;
      case "v":
        this.remoteViews.set(op.pg, op.v);
        if (this.followRemote && op.pg === this.cur) { if (this.hold) this.heldView = op.v; else this.setView(op.v); }
        return true;
      case "pin": return this.pinImage(op.pg, op.id, op.p, op.b, op.a) || true;
      case "lz": this.laserPoints(op); return true;
    }
  }

  // ---------- full-state sync for a device that joins late ----------
  snapshot(): { cur: number; count: number; pages: SyncPage[] } {
    return { cur: this.cur, count: this.pages.length, pages: this.pages.map((p, n) => ({ n, bg: p.bg, strokes: p.strokes, images: p.images })) };
  }

  /** Start a fresh state of `count` pages; pages are then filled in by loadPage(). */
  resetTo(count: number, cur: number) {
    const views = this.pages.map((p) => p.view);
    this.pages = Array.from({ length: Math.max(1, count) }, (_, i) => ({ ...newPage("white"), view: views[i] || homeView() }));
    this.live.clear();
    this.selected = null;
    this.cur = Math.max(0, Math.min(cur, this.pages.length - 1));
    this.dirtyLayer();
    this.emit("view"); this.changed();
  }

  loadPage(sp: SyncPage, append: boolean) {
    this.ensure(sp.n);
    const page = this.pages[sp.n];
    page.bg = sp.bg;
    page.strokes = append ? [...page.strokes, ...sp.strokes] : [...sp.strokes];
    const imgs = (sp.images || []).map((m) => ({ ...m }));
    page.images = append ? [...page.images, ...imgs.filter((m) => !page.images.some((x) => x.id === m.id))] : imgs;
    page.undo = [
      ...page.images.map((img) => ({ id: img.id, k: "img" as const, img })),
      ...page.strokes.map((s) => ({ id: s.id, k: "add" as const, s })),
    ];
    page.redo = [];
    if (sp.n === this.cur) this.dirtyLayer();
    this.emit("view"); this.changed();
  }

  /** Is anything drawn or placed on any page? */
  hasInk() { return this.pages.some((p) => p.strokes.length > 0 || p.images.length > 0); }

  /** Ids of images on any page whose pixels have not arrived. */
  missingImages(): string[] {
    const out: string[] = [];
    for (const p of this.pages) for (const m of p.images) if (!this.imgData.has(m.id)) out.push(m.id);
    return out;
  }
}

export { boxOf };
