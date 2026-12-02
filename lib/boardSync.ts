"use client";

import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { Board, bid, type Bg, type Op, type SyncPage, type Tool } from "@/lib/board";

/**
 * Links the studio's board and the writing pad over one Supabase Realtime channel.
 * The channel is named after the educator's own user id, so only someone signed in
 * as that same account finds it, and students on the class channel never receive the
 * (chatty) stroke traffic. The studio is the source of truth (a pad that joins late
 * asks for the full board with "sync-req"), except that a reloaded, empty studio is
 * refilled from the pad.
 */

export type Role = "studio" | "pad";
export type LinkPeer = { id: string; role: Role; title: string; device: string; cam: boolean };
const topic = (uid: string) => `live-board-${uid}`;
const MAX_SYNC_BYTES = 120_000;

export class BoardLink {
  readonly id: string;
  private ch: RealtimeChannel;
  private ops: Op[] = [];
  private outbox: Record<string, unknown>[] = [];
  private timer: number;
  private turn = 0;
  private meta: { title: string; device: string; cam: boolean } = { title: "", device: "", cam: false };
  private subscribed = false;
  private wantSync = false;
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
      .on("broadcast", { event: "studio-here" }, ({ payload }) => {
        if (this.role !== "pad") return;
        const p = payload as { from: string; ink: boolean };
        // A studio that was reloaded comes back empty: give it the pad's writing instead of wiping the pad.
        if (!p.ink && this.board.hasInk() && p.from) this.queueSync(p.from);
        else this.requestSync();
      })
      .on("presence", { event: "sync" }, () => this.onPeers(this.peers()))
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          this.subscribed = true;
          void this.ch.track({ id: this.id, role: this.role, ...this.meta });
          if (this.role === "pad") this.requestSync();
          else this.outbox.push({ event: "studio-here", from: this.id, ink: this.board.hasInk() });
          this.onStatus(true);
        }
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") { this.subscribed = false; this.onStatus(false); }
      });
    // One message every 100 ms at most: stroke points are batched, sync pages take turns with them.
    this.timer = window.setInterval(() => this.flush(), 100);
  }

  peers(): LinkPeer[] {
    const out: LinkPeer[] = [];
    for (const list of Object.values(this.ch.presenceState())) {
      for (const raw of list as unknown[]) {
        const p = raw as Partial<LinkPeer>;
        if (p && typeof p.id === "string" && p.id !== this.id && (p.role === "studio" || p.role === "pad")) {
          out.push({ id: p.id, role: p.role, title: String(p.title || ""), device: String(p.device || ""), cam: !!p.cam });
        }
      }
    }
    return out;
  }

  /** Update what this side shows the other (class title, camera corner on/off). */
  setMeta(m: Partial<{ title: string; device: string; cam: boolean }>) {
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
      let batch: SyncPage = { n: page.n, bg: page.bg, strokes: [] };
      let size = 0, first = true;
      const push = () => { this.outbox.push({ event: "sync-page", to, page: batch, append: !first }); first = false; };
      for (const st of page.strokes) {
        const sz = st.p.length * 5 + 60;
        if (size + sz > MAX_SYNC_BYTES && batch.strokes.length) { push(); batch = { n: page.n, bg: page.bg, strokes: [] }; size = 0; }
        batch.strokes.push(st); size += sz;
      }
      push();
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
    void this.ch.untrack();
    void this.s.removeChannel(this.ch);
  }
}

/** Actions from the toolbar: applied here and sent to the other side. */
export function boardAction(board: Board, link: BoardLink | null, a: { k: "undo" | "redo" | "clear" | "prev" | "next" | "add" } | { k: "bg"; bg: Bg }) {
  const pg = board.cur;
  const out = (op: Op) => link?.send(op);
  switch (a.k) {
    case "undo": { const id = board.topUndo(); if (id && board.undo(pg, id)) out({ t: "undo", pg, a: id }); break; }
    case "redo": { const id = board.topRedo(); if (id && board.redo(pg, id)) out({ t: "redo", pg, a: id }); break; }
    case "clear": { const id = bid(); board.clear(pg, id); out({ t: "clear", pg, a: id }); break; }
    case "prev": if (pg > 0) { board.goto(pg - 1); out({ t: "goto", n: pg - 1 }); } break;
    case "next": if (pg < board.pages.length - 1) { board.goto(pg + 1); out({ t: "goto", n: pg + 1 }); } break;
    case "add": board.addPage(pg + 1); out({ t: "add", at: pg + 1 }); break;
    case "bg": board.setBg(pg, a.bg); out({ t: "bg", pg, bg: a.bg }); break;
  }
}

export type Pen = { tool: Tool; color: string; size: number };
