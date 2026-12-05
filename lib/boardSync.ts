"use client";

import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { Board, bid, boxOf, r1, type Bg, type Box, type Img, type Op, type SyncPage, type Tool, type DrawTool } from "@/lib/board";

/**
 * Links the studio's board and the writing pad over one Supabase Realtime channel.
 * The channel is named after the educator's own user id, so only someone signed in
 * as that same account finds it, and students on the class channel never receive the
 * (chatty) stroke traffic. The studio is the source of truth (a pad that joins late
 * asks for the full board with "sync-req"), except that a reloaded, empty studio is
 * refilled from the pad.
 *
 * Image pixels are not in the ops: they go as "img-data" chunks (~120 KB each, under
 * Realtime's per-message limit) and are put back together on the other side. No
 * public Storage bucket exists for this (learning-content and test-question-images
 * are private), so the channel carries them; images are downscaled first.
 */

export type Role = "studio" | "pad";
/** cam = studio streams "Board + camera (side)" (4:3 board); circle = corner of the small round camera ("" when off). */
export type LinkPeer = { id: string; role: Role; title: string; device: string; cam: boolean; circle: string };
const topic = (uid: string) => `live-board-${uid}`;
const MAX_SYNC_BYTES = 120_000;
const CHUNK = 120_000;

export class BoardLink {
  readonly id: string;
  private ch: RealtimeChannel;
  private ops: Op[] = [];
  private outbox: Record<string, unknown>[] = [];
  private timer: number;
  private turn = 0;
  private meta: { title: string; device: string; cam: boolean; circle: string } = { title: "", device: "", cam: false, circle: "" };
  private subscribed = false;
  private wantSync = false;
  private incoming = new Map<string, { n: number; parts: string[]; got: number; at: number }>();
  private asked = new Map<string, number>();
  private checker: number;
  onPeers: (p: LinkPeer[]) => void = () => {};
  onStatus: (ok: boolean) => void = () => {};

  constructor(private s: SupabaseClient, uid: string, readonly role: Role, private board: Board, device = "") {
    this.id = `${role}-${bid()}`;
    this.meta.device = device;
    this.ch = s.channel(topic(uid), { config: { broadcast: { self: false }, presence: { key: this.id } } });
    this.ch
      .on("broadcast", { event: "ops" }, ({ payload }) => this.onOps((payload as { ops: Op[] }).ops || []))
      .on("broadcast", { event: "sync-req" }, ({ payload }) => { if (this.role === "studio") this.queueSync(String((payload as { from: string }).from || "")); })
      .on("broadcast", { event: "sync-start" }, ({ payload }) => {
        const p = payload as { to: string; count: number; cur: number };
        if (p.to === this.id) this.board.resetTo(p.count, p.cur);
      })
      .on("broadcast", { event: "sync-page" }, ({ payload }) => {
        const p = payload as { to: string; page: SyncPage; append: boolean };
        if (p.to === this.id) this.board.loadPage(p.page, p.append);
      })
      .on("broadcast", { event: "img-data" }, ({ payload }) => this.onImgData(payload as { to?: string; id: string; i: number; n: number; d: string }))
      .on("broadcast", { event: "img-req" }, ({ payload }) => {
        const p = payload as { id: string; from: string };
        const d = this.board.imgData.get(p.id);
        if (d && p.from) this.queueImage(p.id, d, p.from);
      })
      .on("broadcast", { event: "studio-here" }, ({ payload }) => {
        if (this.role !== "pad") return;
        const p = payload as { from: string; ink: boolean };
        // A studio that was reloaded comes back empty: give it the pad's writing instead of wiping the pad.
        if (!p.ink && this.board.hasInk() && p.from) this.queueSync(p.from);
        else this.requestSync();
        this.sendView();
      })
      .on("presence", { event: "sync" }, () => this.onPeers(this.peers()))
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          this.subscribed = true;
          void this.ch.track({ id: this.id, role: this.role, ...this.meta });
          if (this.role === "pad") { this.requestSync(); this.sendView(); }
          else this.outbox.push({ event: "studio-here", from: this.id, ink: this.board.hasInk() });
          this.onStatus(true);
        }
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") { this.subscribed = false; this.onStatus(false); }
      });
    // One message every 100 ms at most: stroke points are batched, sync pages take turns with them.
    this.timer = window.setInterval(() => this.flush(), 100);
    // The pad tells the studio where it is looking, so the stream can follow it.
    if (role === "pad") board.onUserView = (pg, v) => this.send({ t: "v", pg, v: { cx: r1(v.cx), cy: r1(v.cy), z: Math.round(v.z * 1000) / 1000 } });
    // Ask again for image pixels that never fully arrived.
    this.checker = window.setInterval(() => this.askMissing(), 3000);
  }

  /** Send this pad's current view (after connecting / syncing). */
  sendView() {
    if (this.role !== "pad") return;
    const v = this.board.view;
    this.send({ t: "v", pg: this.board.cur, v: { cx: r1(v.cx), cy: r1(v.cy), z: Math.round(v.z * 1000) / 1000 } });
  }

  /** A new image placed on this side: the op now, its pixels in chunks to everyone. */
  addImage(pg: number, im: Img, data: string) {
    this.send({ t: "img", pg, im });
    this.queueImage(im.id, data);
  }

  private queueImage(id: string, data: string, to?: string) {
    const n = Math.max(1, Math.ceil(data.length / CHUNK));
    for (let i = 0; i < n; i++) this.outbox.push({ event: "img-data", ...(to ? { to } : {}), id, i, n, d: data.slice(i * CHUNK, (i + 1) * CHUNK) });
  }

  private onImgData(p: { to?: string; id: string; i: number; n: number; d: string }) {
    if (p.to && p.to !== this.id) return;
    if (!p.id || typeof p.d !== "string" || this.board.imgData.has(p.id)) return;
    let b = this.incoming.get(p.id);
    if (!b || b.n !== p.n) { b = { n: p.n, parts: new Array(p.n).fill(""), got: 0, at: 0 }; this.incoming.set(p.id, b); }
    if (!b.parts[p.i]) { b.parts[p.i] = p.d; b.got++; }
    b.at = Date.now();
    if (b.got >= b.n) {
      this.incoming.delete(p.id);
      const data = b.parts.join("");
      if (data.startsWith("data:image/")) this.board.setImageData(p.id, data);
    }
  }

  private askMissing() {
    if (!this.subscribed || this.peers().length === 0) return;
    const now = Date.now();
    for (const id of this.board.missingImages()) {
      const inc = this.incoming.get(id);
      if (inc && now - inc.at < 6000) continue; // still arriving
      if (now - (this.asked.get(id) || 0) < 8000) continue;
      this.asked.set(id, now);
      this.outbox.push({ event: "img-req", id, from: this.id });
    }
  }

  peers(): LinkPeer[] {
    const out: LinkPeer[] = [];
    for (const list of Object.values(this.ch.presenceState())) {
      for (const raw of list as unknown[]) {
        const p = raw as Partial<LinkPeer>;
        if (p && typeof p.id === "string" && p.id !== this.id && (p.role === "studio" || p.role === "pad")) {
          out.push({ id: p.id, role: p.role, title: String(p.title || ""), device: String(p.device || ""), cam: !!p.cam, circle: String(p.circle || "") });
        }
      }
    }
    return out;
  }

  /** Update what this side shows the other (class title, camera corner on/off). */
  setMeta(m: Partial<{ title: string; device: string; cam: boolean; circle: string }>) {
    this.meta = { ...this.meta, ...m };
    if (this.subscribed) void this.ch.track({ id: this.id, role: this.role, ...this.meta });
  }

  requestSync() {
    if (this.subscribed) this.outbox.unshift({ event: "sync-req", from: this.id });
    else this.wantSync = true;
  }

  /** Queue an op for the other side. Stroke chunks for the same stroke merge into one. */
  send(op: Op) {
    const last = this.ops[this.ops.length - 1];
    // Only the newest view / live image position matters.
    if (op.t === "v" && last?.t === "v") { this.ops[this.ops.length - 1] = op; return; }
    if (op.t === "im" && !op.a && last?.t === "im" && !last.a && last.id === op.id) { this.ops[this.ops.length - 1] = op; return; }
    if (op.t === "lz") {
      // Laser points: merge into the pending batch of the same pointer.
      const prev = this.ops.find((o) => o.t === "lz" && o.id === op.id && !o.d) as Extract<Op, { t: "lz" }> | undefined;
      if (prev) { for (const v of op.p) prev.p.push(v); if (op.d) prev.d = 1; return; }
      this.ops.push({ ...op, p: [...op.p] });
      return;
    }
    if (op.t === "s" && last && last.t === "s" && last.id === op.id && !last.d) {
      for (const v of op.p) last.p.push(v);
      if (op.d) last.d = 1;
      return;
    }
    this.ops.push(op.t === "s" ? { ...op, p: [...op.p] } : op);
  }

  private onOps(ops: Op[]) {
    let failed = false;
    for (const op of ops) if (!this.board.apply(op)) failed = true;
    if (failed && this.role === "pad") this.requestSync();
  }

  private queueSync(to: string) {
    if (!to) return;
    const snap = this.board.snapshot();
    this.outbox.push({ event: "sync-start", to, count: snap.count, cur: snap.cur });
    // Current page first so the pad shows something useful straight away.
    const order = [snap.pages[snap.cur], ...snap.pages.filter((p) => p.n !== snap.cur)];
    for (const page of order) {
      let batch: SyncPage = { n: page.n, bg: page.bg, strokes: [], images: page.images };
      let size = 0, first = true;
      const push = () => { this.outbox.push({ event: "sync-page", to, page: batch, append: !first }); first = false; };
      for (const st of page.strokes) {
        const sz = st.p.length * 7 + 60;
        if (size + sz > MAX_SYNC_BYTES && batch.strokes.length) { push(); batch = { n: page.n, bg: page.bg, strokes: [], images: [] }; size = 0; }
        batch.strokes.push(st); size += sz;
      }
      push();
    }
    // Then the pixels of every image.
    for (const page of snap.pages) for (const im of page.images) {
      const d = this.board.imgData.get(im.id);
      if (d) this.queueImage(im.id, d, to);
    }
  }

  private flush() {
    if (!this.subscribed) return;
    if (this.wantSync) { this.wantSync = false; this.outbox.unshift({ event: "sync-req", from: this.id }); }
    const sendOps = this.ops.length > 0 && (this.outbox.length === 0 || this.turn % 2 === 0);
    this.turn++;
    if (sendOps) {
      const ops = this.ops; this.ops = [];
      void this.ch.send({ type: "broadcast", event: "ops", payload: { ops } });
    } else if (this.outbox.length) {
      const { event, ...payload } = this.outbox.shift()!;
      void this.ch.send({ type: "broadcast", event: String(event), payload });
    }
  }

  close() {
    window.clearInterval(this.timer);
    window.clearInterval(this.checker);
    this.board.onUserView = () => {};
    void this.ch.untrack();
    void this.s.removeChannel(this.ch);
  }
}

/** Actions from the toolbar: applied here and sent to the other side. */
export function boardAction(board: Board, link: BoardLink | null, a: { k: "undo" | "redo" | "clear" | "prev" | "next" | "add" | "delimg" | "pin" } | { k: "bg"; bg: Bg }) {
  const pg = board.cur;
  const out = (op: Op) => link?.send(op);
  switch (a.k) {
    case "undo": { const id = board.topUndo(); if (id && board.undo(pg, id)) out({ t: "undo", pg, a: id }); break; }
    case "redo": { const id = board.topRedo(); if (id && board.redo(pg, id)) out({ t: "redo", pg, a: id }); break; }
    case "clear": { const id = bid(); board.mine.add(id); board.clear(pg, id); out({ t: "clear", pg, a: id }); break; }
    case "prev": if (pg > 0) { board.goto(pg - 1); out({ t: "goto", n: pg - 1 }); } break;
    case "next": if (pg < board.pages.length - 1) { board.goto(pg + 1); out({ t: "goto", n: pg + 1 }); } break;
    case "add": board.addPage(pg + 1); out({ t: "add", at: pg + 1 }); break;
    case "bg": board.setBg(pg, a.bg); out({ t: "bg", pg, bg: a.bg }); break;
    case "delimg": {
      const id = board.selected;
      const act = bid();
      board.mine.add(act);
      if (id && board.deleteImage(pg, id, act)) out({ t: "idel", pg, id, a: act });
      break;
    }
    case "pin": {
      const im = board.selected ? board.page.images.find((x) => x.id === board.selected) : null;
      if (!im) break;
      const act = bid();
      board.mine.add(act);
      const z = board.view.z;
      let p: Box | null, b: Box;
      if (im.pin) {
        // Unpin: it drops into the board exactly where it shows now.
        const [sx, sy, sw, sh] = board.pinRect(im);
        const [wx, wy] = board.toWorld(sx, sy);
        b = [r1(wx), r1(wy), r1(sw / z), r1(sh / z)];
        p = null;
      } else {
        // Pin: keep it where it shows now, but inside what students see and not too big.
        const fw = board.frameW, fh = board.frameH;
        const [sx0, sy0] = board.toScreen(im.x, im.y);
        let sw = im.w * z, sh = im.h * z;
        const k = Math.min(1, (fw * 0.6) / sw, (fh * 0.7) / sh);
        sw *= k; sh *= k;
        const cl = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
        const dx = cl(sx0 - board.W / 2, -fw / 2 + 8, fw / 2 - sw - 8);
        const dy = cl(sy0 - board.H / 2, -fh / 2 + 8, fh / 2 - sh - 8);
        p = [r1(dx), r1(dy), r1(sw), r1(sh)];
        b = boxOf(im);
      }
      if (board.pinImage(pg, im.id, p, b, act)) out({ t: "pin", pg, id: im.id, p, b, a: act });
      break;
    }
  }
}

/**
 * Shrink a picked / pasted / dropped image (max 1600 px, WebP or JPEG ~0.8, white
 * behind transparency) so it travels quickly, and return it as a data URL.
 */
export async function prepareImage(file: Blob): Promise<{ data: string; w: number; h: number }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const el = new Image();
      el.onload = () => res(el);
      el.onerror = () => rej(new Error("That file could not be opened as an image."));
      el.src = url;
    });
    const nw = img.naturalWidth || 1, nh = img.naturalHeight || 1;
    let max = 1600, q = 0.8;
    for (let i = 0; ; i++) {
      const k = Math.min(1, max / Math.max(nw, nh));
      const w = Math.max(1, Math.round(nw * k)), h = Math.max(1, Math.round(nh * k));
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      const g = c.getContext("2d")!;
      g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h);
      g.drawImage(img, 0, 0, w, h);
      let d = c.toDataURL("image/webp", q);
      if (!d.startsWith("data:image/webp")) d = c.toDataURL("image/jpeg", q);
      if (d.length <= 650_000 || i >= 4) return { data: d, w, h };
      max = Math.round(max * 0.78); q = Math.max(0.6, q - 0.06);
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Put an image file on the current page, centred in the current view, and select it. */
export async function addImageFile(board: Board, link: BoardLink | null, file: Blob) {
  const { data, w, h } = await prepareImage(file);
  const v = board.view;
  const vw = board.W / v.z, vh = board.H / v.z;
  const k = Math.min((0.6 * vw) / w, (0.6 * vh) / h, 1 / Math.max(v.z, 0.0001));
  const iw = r1(w * k), ih = r1(h * k);
  const im: Img = { id: bid(), x: r1(v.cx - iw / 2), y: r1(v.cy - ih / 2), w: iw, h: ih };
  const pg = board.cur;
  board.setImageData(im.id, data);
  board.mine.add(im.id);
  board.addImage(pg, im);
  board.select(im.id);
  link?.addImage(pg, im, data);
  return im.id;
}

/** The tool in hand; `draw` remembers the last drawing tool while Select / Hand is picked. */
export type Pen = { tool: Tool; color: string; size: number; draw?: DrawTool };
