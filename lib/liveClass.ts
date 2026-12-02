"use client";

import type { SupabaseClient, User } from "@supabase/supabase-js";

/**
 * Live classes run on Supabase Realtime (broadcast + presence) for signalling
 * and plain browser WebRTC for the media: the educator sends one stream to each
 * student (a small "mesh"). No database tables are used.
 */

export const ICE: RTCConfiguration = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };
export const LOBBY = "live-classes";
export const EDU = "edu";
export const roomTopic = (room: string) => `live-room-${room}`;

export type LiveInfo = { room: string; title: string; educator: string; started_at: string };
export type ChatMsg = { id: string; from: string; name: string; text: string; at: number; role: "educator" | "student" };
export type Conn = "main" | "talk";
export type Signal = {
  from: string; to: string; conn: Conn; kind: "offer" | "answer" | "ice";
  sdp?: RTCSessionDescriptionInit; cand?: RTCIceCandidateInit;
  meta?: { main: string; guest: string };
};
export type Member = { id: string; name: string; role: "educator" | "student" };

export function newId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  return Math.random().toString(36).slice(2, 14);
}

/** Every live class currently announced in the lobby, newest first. */
export function readLobby(state: Record<string, unknown[]>): LiveInfo[] {
  const out: LiveInfo[] = [];
  for (const list of Object.values(state)) {
    for (const raw of list) {
      const p = raw as Partial<LiveInfo>;
      if (p && typeof p.room === "string" && typeof p.title === "string") {
        out.push({ room: p.room, title: p.title, educator: String(p.educator || "Educator"), started_at: String(p.started_at || "") });
      }
    }
  }
  const seen = new Set<string>();
  return out.filter((x) => (seen.has(x.room) ? false : (seen.add(x.room), true))).sort((a, b) => b.started_at.localeCompare(a.started_at));
}

export function readMembers(state: Record<string, unknown[]>): Member[] {
  const map = new Map<string, Member>();
  for (const list of Object.values(state)) {
    for (const raw of list) {
      const p = raw as Partial<Member>;
      if (p && typeof p.id === "string") map.set(p.id, { id: p.id, name: String(p.name || "Student"), role: p.role === "educator" ? "educator" : "student" });
    }
  }
  return [...map.values()];
}

/** The name shown in chat: profile name, then sign-up name, then the email's first part. */
export async function displayName(s: SupabaseClient, user: User): Promise<string> {
  try {
    const { data } = await s.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
    const n = (data?.full_name as string | undefined)?.trim();
    if (n) return n;
  } catch { /* fall through */ }
  const meta = (user.user_metadata?.display_name as string | undefined)?.trim();
  if (meta) return meta;
  return (user.email || "Student").split("@")[0];
}

/** One RTCPeerConnection plus a queue for ICE candidates that arrive before the remote description. */
export class Peer {
  pc: RTCPeerConnection;
  private pending: RTCIceCandidateInit[] = [];
  constructor() { this.pc = new RTCPeerConnection(ICE); }
  async setRemote(desc: RTCSessionDescriptionInit) {
    await this.pc.setRemoteDescription(desc);
    const q = this.pending; this.pending = [];
    for (const c of q) { try { await this.pc.addIceCandidate(c); } catch { /* stale candidate */ } }
  }
  async addIce(c: RTCIceCandidateInit) {
    if (this.pc.remoteDescription) { try { await this.pc.addIceCandidate(c); } catch { /* stale candidate */ } }
    else this.pending.push(c);
  }
  close() { try { this.pc.close(); } catch { /* already closed */ } }
}

export function mediaError(e: unknown): string {
  if (e instanceof DOMException) {
    if (e.name === "NotAllowedError") return "Permission was blocked. Allow camera / microphone / screen access in the browser and try again.";
    if (e.name === "NotFoundError") return "That device was not found. Check it is plugged in and pick it again.";
    if (e.name === "NotReadableError") return "That device is busy in another app. Close the other app and try again.";
    if (e.name === "OverconstrainedError") return "That device could not be opened with these settings. Pick another one.";
  }
  return e instanceof Error ? e.message : "Something went wrong with the media device.";
}
