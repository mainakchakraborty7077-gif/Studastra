"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import AdminShell from "@/components/AdminShell";
import { createClient } from "@/lib/supabase/client";
import { EDU, LOBBY, Peer, mediaError, newId, readMembers, roomTopic, type ChatMsg, type LiveInfo, type Member, type Signal } from "@/lib/liveClass";
import { Board, OUT_H, OUT_W, SIDE_W, circleBox, type Corner } from "@/lib/board";
import { BoardLink, type LinkPeer, type Pen } from "@/lib/boardSync";
import { BoardSurface, BoardToolbar, defaultPen, type Guide } from "@/components/BoardKit";
import { ClassRecorder } from "@/lib/classRecorder";
import { downloadBlob, fileStamp, jpegsToPdf } from "@/lib/notesPdf";

type Source = "camera" | "screen" | "both" | "board" | "boardcircle" | "boardcam";
const isBoardSrc = (s: Source) => s === "board" || s === "boardcam" || s === "boardcircle";
/** Each student gets their own copy of the video, so the per-student bitrate goes down as the class grows. */
function bitrateFor(n: number) { return n <= 5 ? 1_200_000 : n <= 15 ? 700_000 : n <= 30 ? 450_000 : 300_000; }
function guestBitrateFor(n: number) { return n <= 5 ? 300_000 : n <= 15 ? 200_000 : 150_000; }
async function tuneSender(sender: RTCRtpSender, maxBitrate: number, maxFramerate: number, degradation: string) {
  const prm = sender.getParameters() as RTCRtpSendParameters & { degradationPreference?: string };
  if (!prm.encodings || !prm.encodings.length) return; // not negotiated yet
  prm.encodings[0].maxBitrate = maxBitrate;
  prm.encodings[0].maxFramerate = maxFramerate;
  try { await sender.setParameters({ ...prm, degradationPreference: degradation } as RTCRtpSendParameters); }
  catch {
    // Older browsers refuse degradationPreference: set just the bitrate / frame rate.
    try { const p2 = sender.getParameters(); if (p2.encodings?.length) { p2.encodings[0].maxBitrate = maxBitrate; p2.encodings[0].maxFramerate = maxFramerate; await sender.setParameters(p2); } } catch { /* ignore */ }
  }
}
/** Students' ids start with the first 8 characters of their account id (then a per-tab part). */
const acct = (id: string) => id.split("-")[0];
type Video = { track: MediaStreamTrack; stop: () => void; label: string };
type StudentPeer = { peer: Peer; video: RTCRtpSender; guestA: RTCRtpSender; guestV: RTCRtpSender };
type Hand = { id: string; name: string; at: number };
type Speaker = { id: string; name: string; stream: MediaStream; cam: boolean; mic: boolean };

export default function LiveClassAdminPage() {
  return (
    <AdminShell title="Live Class" subtitle="Teach live with your camera, screen, or both. Students on the dashboard see a Join button while you are live.">
      <Studio />
    </AdminShell>
  );
}

function Studio() {
  const [title, setTitle] = useState("");
  const [educator, setEducator] = useState("");
  const [source, setSource] = useState<Source>("camera");
  const [cams, setCams] = useState<MediaDeviceInfo[]>([]);
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [camId, setCamId] = useState("");
  const [micId, setMicId] = useState("");
  const [live, setLive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [students, setStudents] = useState<Member[]>([]);
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const [text, setText] = useState("");
  const [hands, setHands] = useState<Hand[]>([]);
  const [speaker, setSpeaker] = useState<Speaker | null>(null);
  const [connected, setConnected] = useState(0);
  const [hasMedia, setHasMedia] = useState(false);

  // Board (whiteboard) and the phone / tablet writing pad.
  const [board, setBoard] = useState<Board | null>(null);
  const [link, setLink] = useState<BoardLink | null>(null);
  const [pads, setPads] = useState<LinkPeer[]>([]);
  const [pen, setPen] = useState<Pen>(defaultPen);
  const [showBoard, setShowBoard] = useState(false);
  const [boardFs, setBoardFs] = useState(false);
  // Recording (saved as a video file on this laptop) and notes (board as PDF).
  const [recOn, setRecOn] = useState(true);
  const [recording, setRecording] = useState(false);
  const [recSecs, setRecSecs] = useState(0);
  const recRef = useRef<ClassRecorder | null>(null);
  const [showPair, setShowPair] = useState(false);
  const [qr, setQr] = useState("");
  const [padUrl, setPadUrl] = useState("");
  const [follow, setFollow] = useState(true);
  const [corner, setCorner] = useState<Corner>("br");
  const cornerRef = useRef<Corner>("br"); cornerRef.current = corner;
  const boardRef = useRef<Board | null>(null);
  const titleRef = useRef(""); titleRef.current = title;
  const eduRef = useRef(""); eduRef.current = educator;

  const preview = useRef<HTMLVideoElement>(null);
  const speakerVideo = useRef<HTMLVideoElement>(null);
  const chatEnd = useRef<HTMLDivElement>(null);

  // Media: one video track (camera / screen / composed) and one mixed audio track (mic + screen audio).
  const video = useRef<Video | null>(null);
  const audio = useRef<{ ctx: AudioContext; dest: MediaStreamAudioDestinationNode; track: MediaStreamTrack; mic?: { stream: MediaStream; node: MediaStreamAudioSourceNode }; sys?: { node: MediaStreamAudioSourceNode; track: MediaStreamTrack } } | null>(null);
  const mainStream = useRef<MediaStream | null>(null);
  const guestStream = useRef<MediaStream | null>(null);

  // Realtime + peers.
  const room = useRef<RealtimeChannel | null>(null);
  const lobby = useRef<RealtimeChannel | null>(null);
  const roomId = useRef("");
  const peers = useRef(new Map<string, StudentPeer>());
  const talk = useRef<{ id: string; peer: Peer } | null>(null);
  const speakerRef = useRef<Speaker | null>(null);
  useEffect(() => { speakerRef.current = speaker; }, [speaker]);
  // Removed students (by account) for this class: their hello / signals are ignored.
  const kicked = useRef(new Set<string>());
  // The speaking student's own mic / camera switches (they send "talk-state").
  const talkState = useRef<{ id: string; mic: boolean; cam: boolean } | null>(null);

  // ---------- devices ----------
  const listDevices = useCallback(async () => {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const v = all.filter((d) => d.kind === "videoinput");
      const a = all.filter((d) => d.kind === "audioinput");
      setCams(v); setMics(a);
      setCamId((c) => c || v[0]?.deviceId || "");
      setMicId((m) => m || a[0]?.deviceId || "");
    } catch { /* not supported */ }
  }, []);

  useEffect(() => {
    if (!navigator.mediaDevices) { setMsg("This browser does not support live video. Use the latest Chrome or Edge."); return; }
    void listDevices();
    const onChange = () => void listDevices();
    navigator.mediaDevices.addEventListener("devicechange", onChange);
    return () => navigator.mediaDevices.removeEventListener("devicechange", onChange);
  }, [listDevices]);

  useEffect(() => {
    void createClient().auth.getUser().then(async ({ data: { user } }) => {
      if (!user) return;
      const s = createClient();
      const { data } = await s.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
      setEducator((e) => e || (data?.full_name as string | undefined)?.trim() || (user.email || "").split("@")[0]);
    });
  }, []);

  // The board lives for the whole visit (it survives ending / restarting a class) and
  // listens for the writing pad on the educator's own board channel.
  useEffect(() => {
    const b = new Board();
    boardRef.current = b; setBoard(b);
    let l: BoardLink | null = null;
    let gone = false;
    const s = createClient();
    void s.auth.getUser().then(({ data: { user } }) => {
      if (!user || gone) return;
      l = new BoardLink(s, user.id, "studio", b);
      l.onPeers = (p) => setPads(p.filter((x) => x.role === "pad"));
      setLink(l);
    });
    setPadUrl(`${window.location.origin}/admin/board`);
    return () => { gone = true; l?.close(); b.destroy(); boardRef.current = null; };
  }, []);

  useEffect(() => {
    if (!showPair || !padUrl || qr) return;
    void import("qrcode").then((QR) => QR.toDataURL(padUrl, { margin: 1, width: 220, color: { dark: "#04222a", light: "#ffffff" } })).then(setQr).catch(() => {});
  }, [showPair, padUrl, qr]);

  // Tell the pad which class it is writing for, and whether the board is the 4:3 "side" layout.
  useEffect(() => { link?.setMeta({ title: live ? title.trim() : "", cam: source === "boardcam", circle: source === "boardcircle" ? corner : "" }); }, [link, live, title, source, corner]);
  // "Board + camera (side)": the board is 960x720 and the camera gets its own strip.
  useEffect(() => { board?.setSize(source === "boardcam" ? SIDE_W : OUT_W, OUT_H); }, [board, source]);
  // Follow the pad's view (pan / zoom on the phone moves the stream) while a pad is connected.
  useEffect(() => { board?.setFollow(follow && pads.length > 0); }, [board, follow, pads.length]);

  async function allowDevices() {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      s.getTracks().forEach((t) => t.stop());
      await listDevices();
      setMsg("");
    } catch (e) { setMsg(mediaError(e)); }
  }

  // ---------- media building ----------
  async function openCamera(id: string) {
    const s = await navigator.mediaDevices.getUserMedia({ video: id ? { deviceId: { exact: id }, width: { ideal: 1280 }, height: { ideal: 720 } } : { width: { ideal: 1280 }, height: { ideal: 720 } } });
    return s.getVideoTracks()[0];
  }

  async function openScreen() {
    const s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 30 } }, audio: true });
    return { video: s.getVideoTracks()[0], audio: s.getAudioTracks()[0] as MediaStreamTrack | undefined };
  }

  function ensureAudio() {
    if (audio.current) return audio.current;
    const ctx = new AudioContext();
    const dest = ctx.createMediaStreamDestination();
    audio.current = { ctx, dest, track: dest.stream.getAudioTracks()[0] };
    return audio.current;
  }

  async function setMic(id: string) {
    const a = ensureAudio();
    void a.ctx.resume();
    const s = await navigator.mediaDevices.getUserMedia({ audio: id ? { deviceId: { exact: id }, echoCancellation: true, noiseSuppression: true } : { echoCancellation: true, noiseSuppression: true } });
    const node = a.ctx.createMediaStreamSource(s);
    node.connect(a.dest);
    if (a.mic) { a.mic.node.disconnect(); a.mic.stream.getTracks().forEach((t) => t.stop()); }
    a.mic = { stream: s, node };
  }

  function setSystemAudio(track?: MediaStreamTrack) {
    const a = ensureAudio();
    if (a.sys) { a.sys.node.disconnect(); a.sys.track.stop(); a.sys = undefined; }
    if (track) {
      const node = a.ctx.createMediaStreamSource(new MediaStream([track]));
      node.connect(a.dest);
      a.sys = { node, track };
    }
  }

  /** Screen with the camera in a small picture-in-picture corner, drawn onto a canvas. */
  function compose(screen: MediaStreamTrack, cam: MediaStreamTrack): Video {
    const mk = (t: MediaStreamTrack) => { const v = document.createElement("video"); v.muted = true; v.playsInline = true; v.srcObject = new MediaStream([t]); void v.play(); return v; };
    const sv = mk(screen), cv = mk(cam);
    const canvas = document.createElement("canvas");
    canvas.width = 1280; canvas.height = 720;
    const g = canvas.getContext("2d")!;
    const draw = () => {
      g.fillStyle = "#05070f"; g.fillRect(0, 0, 1280, 720);
      if (sv.videoWidth) {
        const k = Math.min(1280 / sv.videoWidth, 720 / sv.videoHeight);
        const w = sv.videoWidth * k, h = sv.videoHeight * k;
        g.drawImage(sv, (1280 - w) / 2, (720 - h) / 2, w, h);
      }
      if (cv.videoWidth) {
        const w = 300, h = (300 * cv.videoHeight) / cv.videoWidth;
        const x = 1280 - w - 20, y = 720 - h - 20;
        g.fillStyle = "#f2c46d"; g.fillRect(x - 3, y - 3, w + 6, h + 6);
        g.drawImage(cv, x, y, w, h);
      }
    };
    // A worker timer keeps drawing even when this tab is in the background (rAF would pause).
    const url = URL.createObjectURL(new Blob(["setInterval(function(){postMessage(0)},33)"], { type: "text/javascript" }));
    const worker = new Worker(url);
    worker.onmessage = draw;
    const out = canvas.captureStream(30).getVideoTracks()[0];
    return { track: out, label: "Screen + camera", stop: () => { worker.terminate(); URL.revokeObjectURL(url); screen.stop(); cam.stop(); out.stop(); sv.srcObject = null; cv.srcObject = null; } };
  }

  // Board full screen: the board fills the whole laptop screen (Esc or the button exits).
  useEffect(() => {
    const d = document as Document & { webkitFullscreenElement?: Element };
    const on = () => { if (!(d.fullscreenElement || d.webkitFullscreenElement)) setBoardFs(false); };
    document.addEventListener("fullscreenchange", on);
    document.addEventListener("webkitfullscreenchange", on);
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setBoardFs(false); };
    window.addEventListener("keydown", key);
    return () => { document.removeEventListener("fullscreenchange", on); document.removeEventListener("webkitfullscreenchange", on); window.removeEventListener("keydown", key); };
  }, []);
  useEffect(() => { if (!showBoard) setBoardFs(false); }, [showBoard]);
  useEffect(() => {
    if (!boardFs) return;
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [boardFs]);
  async function toggleBoardFs() {
    const d = document as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    const inFs = !!(d.fullscreenElement || d.webkitFullscreenElement);
    if (boardFs) {
      setBoardFs(false);
      try { if (inFs) { if (d.exitFullscreen) await d.exitFullscreen(); else d.webkitExitFullscreen?.(); } } catch { /* ignore */ }
      return;
    }
    setBoardFs(true); // the board covers the page even if the browser refuses real full screen
    try { if (!inFs) { if (el.requestFullscreen) await el.requestFullscreen(); else el.webkitRequestFullscreen?.(); } } catch { /* ignore */ }
  }

  /** The board as video: its own canvas captured at 30 fps (1280x720, 16:9). */
  function boardVideo(): Video {
    const b = boardRef.current;
    if (!b) throw new Error("The board is still loading. Try again in a moment.");
    b.startTicker();
    const t = b.canvas.captureStream(30).getVideoTracks()[0];
    return { track: t, label: "Board", stop: () => t.stop() };
  }

  /**
   * The board (960x720, left) with a dark side strip (320 px, right): the camera at the
   * top, then the class and educator names. Nothing covers the writing area.
   */
  function boardCamVideo(cam: MediaStreamTrack): Video {
    const b = boardRef.current;
    if (!b) { cam.stop(); throw new Error("The board is still loading. Try again in a moment."); }
    b.setSize(SIDE_W, OUT_H);
    const cv = document.createElement("video"); cv.muted = true; cv.playsInline = true; cv.srcObject = new MediaStream([cam]); void cv.play();
    const canvas = document.createElement("canvas");
    canvas.width = OUT_W; canvas.height = OUT_H;
    const g = canvas.getContext("2d")!;
    const SX = SIDE_W, SW = OUT_W - SIDE_W, CW = SW - 24, CH = (CW * 3) / 4;
    const wrap = (text: string, max: number, lines: number) => {
      const out: string[] = [];
      let line = "";
      for (const word of text.split(/\s+/).filter(Boolean)) {
        const t = line ? `${line} ${word}` : word;
        if (g.measureText(t).width <= max || !line) line = t;
        else { out.push(line); line = word; }
        if (out.length === lines) break;
      }
      if (out.length < lines && line) out.push(line);
      if (out.length === lines && g.measureText(out[lines - 1]).width > max) {
        let l = out[lines - 1];
        while (l.length > 1 && g.measureText(`${l}…`).width > max) l = l.slice(0, -1);
        out[lines - 1] = `${l}…`;
      }
      return out;
    };
    const draw = () => {
      b.render();
      g.drawImage(b.canvas, 0, 0, SIDE_W, OUT_H);
      // Side strip.
      g.fillStyle = "#0b1118"; g.fillRect(SX, 0, SW, OUT_H);
      g.fillStyle = "rgba(34,211,238,.35)"; g.fillRect(SX, 0, 2, OUT_H);
      const x = SX + 12, y = 12;
      g.fillStyle = "#05070f"; g.fillRect(x, y, CW, CH);
      if (cv.videoWidth) {
        // Cover-fit the camera into the 4:3 box.
        const k = Math.max(CW / cv.videoWidth, CH / cv.videoHeight);
        const sw = CW / k, sh = CH / k;
        g.drawImage(cv, (cv.videoWidth - sw) / 2, (cv.videoHeight - sh) / 2, sw, sh, x, y, CW, CH);
      }
      g.strokeStyle = "rgba(242,196,109,.85)"; g.lineWidth = 2; g.strokeRect(x - 1, y - 1, CW + 2, CH + 2);
      let ty = y + CH + 34;
      g.textAlign = "left"; g.textBaseline = "alphabetic";
      g.fillStyle = "#f43f5e"; g.beginPath(); g.arc(x + 6, ty - 6, 5, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#fda4af"; g.font = "600 14px system-ui, -apple-system, Segoe UI, sans-serif"; g.fillText("LIVE CLASS", x + 18, ty);
      ty += 34;
      g.fillStyle = "#e8f1f5"; g.font = "700 22px system-ui, -apple-system, Segoe UI, sans-serif";
      for (const l of wrap(titleRef.current.trim() || "Live class", CW, 4)) { g.fillText(l, x, ty); ty += 28; }
      ty += 10;
      g.fillStyle = "#7fe7f2"; g.font = "500 17px system-ui, -apple-system, Segoe UI, sans-serif";
      for (const l of wrap(eduRef.current.trim(), CW, 2)) { g.fillText(l, x, ty); ty += 22; }
      g.fillStyle = "rgba(232,241,245,.35)"; g.font = "600 13px system-ui, -apple-system, Segoe UI, sans-serif";
      g.fillText("StudAstra", x, OUT_H - 16);
    };
    draw();
    const url = URL.createObjectURL(new Blob(["setInterval(function(){postMessage(0)},33)"], { type: "text/javascript" }));
    const worker = new Worker(url);
    worker.onmessage = draw;
    const out = canvas.captureStream(30).getVideoTracks()[0];
    return { track: out, label: "Board + camera", stop: () => { worker.terminate(); URL.revokeObjectURL(url); cam.stop(); out.stop(); cv.srcObject = null; } };
  }

  /**
   * The board fills the whole 1280x720 frame and the camera is a small circle in a
   * corner (bottom-right by default; the corner can be changed while live).
   */
  function boardCircleVideo(cam: MediaStreamTrack): Video {
    const b = boardRef.current;
    if (!b) { cam.stop(); throw new Error("The board is still loading. Try again in a moment."); }
    b.setSize(OUT_W, OUT_H);
    const cv = document.createElement("video"); cv.muted = true; cv.playsInline = true; cv.srcObject = new MediaStream([cam]); void cv.play();
    const canvas = document.createElement("canvas");
    canvas.width = OUT_W; canvas.height = OUT_H;
    const g = canvas.getContext("2d")!;
    const draw = () => {
      b.render();
      g.drawImage(b.canvas, 0, 0, OUT_W, OUT_H);
      const { x, y, d } = circleBox(cornerRef.current);
      const r = d / 2, cx = x + r, cy = y + r;
      g.save();
      g.shadowColor = "rgba(0,0,0,.35)"; g.shadowBlur = 12;
      g.fillStyle = "#05070f"; g.beginPath(); g.arc(cx, cy, r + 3, 0, Math.PI * 2); g.fill();
      g.restore();
      if (cv.videoWidth) {
        g.save();
        g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();
        // Cover-fit: the middle square of the camera picture.
        const sq = Math.min(cv.videoWidth, cv.videoHeight);
        g.drawImage(cv, (cv.videoWidth - sq) / 2, (cv.videoHeight - sq) / 2, sq, sq, x, y, d, d);
        g.restore();
      }
      g.strokeStyle = "#f2c46d"; g.lineWidth = 4; g.beginPath(); g.arc(cx, cy, r + 1, 0, Math.PI * 2); g.stroke();
    };
    draw();
    const url = URL.createObjectURL(new Blob(["setInterval(function(){postMessage(0)},33)"], { type: "text/javascript" }));
    const worker = new Worker(url);
    worker.onmessage = draw;
    const out = canvas.captureStream(30).getVideoTracks()[0];
    return { track: out, label: "Board + camera circle", stop: () => { worker.terminate(); URL.revokeObjectURL(url); cam.stop(); out.stop(); cv.srcObject = null; } };
  }

  async function buildVideo(src: Source, cam: string): Promise<Video> {
    if (src === "board") { setSystemAudio(undefined); setShowBoard(true); boardRef.current?.setSize(OUT_W, OUT_H); return boardVideo(); }
    if (src === "boardcam") {
      setSystemAudio(undefined); setShowBoard(true);
      return boardCamVideo(await openCamera(cam));
    }
    if (src === "boardcircle") {
      setSystemAudio(undefined); setShowBoard(true);
      return boardCircleVideo(await openCamera(cam));
    }
    if (src === "camera") {
      setSystemAudio(undefined);
      const t = await openCamera(cam);
      return { track: t, label: "Camera", stop: () => t.stop() };
    }
    const scr = await openScreen();
    setSystemAudio(scr.audio);
    if (src === "screen") return { track: scr.video, label: "Screen", stop: () => scr.video.stop() };
    try {
      const c = await openCamera(cam);
      return compose(scr.video, c);
    } catch (e) { scr.video.stop(); throw e; }
  }

  function switchVideo(v: Video) {
    const old = video.current;
    video.current = v;
    for (const p of peers.current.values()) void p.video.replaceTrack(v.track).catch(() => {});
    if (preview.current) { preview.current.srcObject = new MediaStream([v.track]); void preview.current.play().catch(() => {}); }
    // Screen share stopped from the browser's own "Stop sharing" bar.
    if (v.label === "Screen" || v.label === "Screen + camera") v.track.onended = () => { if (video.current === v) setMsg("Screen sharing stopped. Pick a video source to continue."); };
    old?.stop();
    if (v.label !== "Board") boardRef.current?.stopTicker();
    // Board / screen: keep text sharp (lower the frame rate before the resolution).
    try { v.track.contentHint = v.label === "Camera" ? "motion" : "detail"; } catch { /* ignore */ }
    setHasMedia(true);
    tune();
  }

  async function applySource(nextSource: Source, nextCam: string) {
    setBusy(true); setMsg("");
    try { switchVideo(await buildVideo(nextSource, nextCam)); }
    catch (e) { setMsg(mediaError(e)); }
    finally { setBusy(false); }
  }

  async function applyMic(id: string) {
    try { await setMic(id); } catch (e) { setMsg(mediaError(e)); }
  }

  async function prepare() {
    if (!video.current) await applySource(source, camId);
    if (!audio.current?.mic) await applyMic(micId);
    void listDevices();
    return !!video.current;
  }

  // ---------- peers ----------
  const send = useCallback((event: string, payload: Record<string, unknown>) => {
    void room.current?.send({ type: "broadcast", event, payload });
  }, []);

  /** Per-student bitrate / frame rate, re-applied whenever students join or leave or the source changes. */
  const tune = useCallback(() => {
    const n = peers.current.size;
    if (!n) return;
    const detail = video.current?.label !== "Camera";
    const fps = detail ? (n > 15 ? 20 : 24) : (n > 15 ? 24 : 30);
    for (const p of peers.current.values()) {
      void tuneSender(p.video, bitrateFor(n), fps, detail ? "maintain-resolution" : "balanced");
      void tuneSender(p.guestV, guestBitrateFor(n), 15, "balanced");
    }
  }, []);

  const closeStudent = useCallback((id: string) => {
    const p = peers.current.get(id);
    if (p) { p.peer.close(); peers.current.delete(id); }
    setConnected(peers.current.size);
    tune();
  }, [tune]);

  async function connectStudent(id: string) {
    closeStudent(id);
    const v = video.current, a = audio.current;
    if (!v || !a || !mainStream.current || !guestStream.current) return;
    const peer = new Peer();
    const pc = peer.pc;
    const tv = pc.addTransceiver(v.track, { direction: "sendonly", streams: [mainStream.current] });
    pc.addTransceiver(a.track, { direction: "sendonly", streams: [mainStream.current] });
    const ga = pc.addTransceiver("audio", { direction: "sendonly", streams: [guestStream.current] });
    const gv = pc.addTransceiver("video", { direction: "sendonly", streams: [guestStream.current] });
    const sp = speakerRef.current;
    if (sp && sp.id !== id) {
      const at = sp.stream.getAudioTracks()[0], vt = sp.stream.getVideoTracks()[0];
      if (at) void ga.sender.replaceTrack(at);
      if (vt) void gv.sender.replaceTrack(vt);
    }
    peers.current.set(id, { peer, video: tv.sender, guestA: ga.sender, guestV: gv.sender });
    pc.onicecandidate = (e) => { if (e.candidate) send("signal", { from: EDU, to: id, conn: "main", kind: "ice", cand: e.candidate.toJSON() }); };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" || pc.connectionState === "closed") { if (peers.current.get(id)?.peer === peer) closeStudent(id); }
      if (pc.connectionState === "connected") tune();
      setConnected([...peers.current.values()].filter((x) => x.peer.pc.connectionState === "connected").length);
    };
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    tune();
    send("signal", { from: EDU, to: id, conn: "main", kind: "offer", sdp: pc.localDescription?.toJSON() ?? offer, meta: { main: mainStream.current.id, guest: guestStream.current.id } });
  }

  function forwardSpeaker(sp: Speaker | null) {
    const at = sp?.stream.getAudioTracks()[0] ?? null;
    recRef.current?.setGuest(at);
    const vt = sp?.stream.getVideoTracks()[0] ?? null;
    for (const [id, p] of peers.current) {
      const mine = sp && id === sp.id;
      void p.guestA.replaceTrack(mine ? null : at).catch(() => {});
      void p.guestV.replaceTrack(mine ? null : vt).catch(() => {});
    }
  }

  async function onTalkOffer(sig: Signal) {
    talk.current?.peer.close();
    const peer = new Peer();
    const pc = peer.pc;
    talk.current = { id: sig.from, peer };
    const stream = new MediaStream();
    const name = hands.find((h) => h.id === sig.from)?.name || students.find((s) => s.id === sig.from)?.name || "Student";
    pc.ontrack = (e) => {
      stream.addTrack(e.track);
      // The student always sends a video slot (it may be empty); whether the camera is on comes from "talk-state".
      const ts = talkState.current?.id === sig.from ? talkState.current : null;
      const sp: Speaker = { id: sig.from, name: speakerRef.current?.id === sig.from ? speakerRef.current.name : name, stream, cam: ts ? ts.cam : false, mic: ts ? ts.mic : true };
      setSpeaker(sp); speakerRef.current = sp;
      forwardSpeaker(sp);
      send("speaker", { id: sp.id, name: sp.name, cam: sp.cam });
    };
    pc.onicecandidate = (e) => { if (e.candidate) send("signal", { from: EDU, to: sig.from, conn: "talk", kind: "ice", cand: e.candidate.toJSON() }); };
    pc.onconnectionstatechange = () => { if (pc.connectionState === "failed") endTurn(sig.from); };
    await peer.setRemote(sig.sdp!);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    send("signal", { from: EDU, to: sig.from, conn: "talk", kind: "answer", sdp: pc.localDescription?.toJSON() ?? answer });
  }

  function endTurn(id?: string) {
    const cur = talk.current;
    if (id && cur && cur.id !== id) return;
    cur?.peer.close();
    talk.current = null;
    forwardSpeaker(null);
    if (cur) send("end-turn", { to: cur.id });
    else if (speakerRef.current) send("end-turn", { to: speakerRef.current.id });
    setSpeaker(null); speakerRef.current = null;
    send("speaker", { id: null });
  }

  // Handlers read the latest state through refs so the channel subscription never goes stale.
  function onTalkState(p: { from: string; mic: boolean; cam: boolean }) {
    talkState.current = { id: p.from, mic: !!p.mic, cam: !!p.cam };
    const sp = speakerRef.current;
    if (!sp || sp.id !== p.from) return;
    const next: Speaker = { ...sp, mic: !!p.mic, cam: !!p.cam };
    speakerRef.current = next; setSpeaker(next);
    send("speaker", { id: next.id, name: next.name, cam: next.cam });
  }

  /** Remove a student (every tab of that account) from this class. */
  function kick(id: string, name: string) {
    if (!confirm(`Remove ${name} from this class? They will not be able to join this class again.`)) return;
    const a = acct(id);
    kicked.current.add(a);
    send("kick", { to: id, user: a, room: roomId.current });
    if (speakerRef.current && acct(speakerRef.current.id) === a) endTurn();
    for (const pid of [...peers.current.keys()]) if (acct(pid) === a) closeStudent(pid);
    setHands((h) => h.filter((x) => acct(x.id) !== a));
    setStudents((st) => st.filter((x) => acct(x.id) !== a));
  }

  const handlers = useRef<{ onSignal: (s: Signal) => void; onHello: (id: string) => void }>({ onSignal: () => {}, onHello: () => {} });
  handlers.current.onHello = (id) => {
    if (kicked.current.has(acct(id))) { send("kick", { to: id, user: acct(id), room: roomId.current }); return; }
    void connectStudent(id); if (speakerRef.current) send("speaker", { id: speakerRef.current.id, name: speakerRef.current.name, cam: speakerRef.current.cam }); };
  handlers.current.onSignal = (sig) => {
    if (sig.to !== EDU || kicked.current.has(acct(sig.from))) return;
    if (sig.conn === "main") {
      const p = peers.current.get(sig.from);
      if (!p) return;
      if (sig.kind === "answer" && sig.sdp) void p.peer.setRemote(sig.sdp).catch(() => {});
      if (sig.kind === "ice" && sig.cand) void p.peer.addIce(sig.cand);
    } else {
      if (sig.kind === "offer" && sig.sdp && speakerRef.current?.id === sig.from) void onTalkOffer(sig);
      if (sig.kind === "ice" && sig.cand && talk.current?.id === sig.from) void talk.current.peer.addIce(sig.cand);
    }
  };

  // ---------- start / end ----------
  async function start(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || !educator.trim()) { setMsg("Enter the class name and educator name."); return; }
    setBusy(true);
    const ok = await prepare();
    if (!ok) { setBusy(false); return; }
    const s = createClient();
    const id = newId();
    roomId.current = id;
    mainStream.current = new MediaStream();
    guestStream.current = new MediaStream();
    kicked.current = new Set();
    const info: LiveInfo = { room: id, title: title.trim(), educator: educator.trim(), started_at: new Date().toISOString() };

    const ch = s.channel(roomTopic(id), { config: { broadcast: { self: false }, presence: { key: EDU } } });
    ch.on("broadcast", { event: "signal" }, ({ payload }) => handlers.current.onSignal(payload as Signal))
      .on("broadcast", { event: "hello" }, ({ payload }) => { const p = payload as { from?: string }; if (p.from) handlers.current.onHello(p.from); })
      .on("broadcast", { event: "chat" }, ({ payload }) => { const m = payload as ChatMsg; if (!kicked.current.has(acct(String(m.from || "")))) setChat((c) => [...c, m].slice(-200)); })
      .on("broadcast", { event: "talk-state" }, ({ payload }) => onTalkState(payload as { from: string; mic: boolean; cam: boolean }))
      .on("broadcast", { event: "hand" }, ({ payload }) => {
        const p = payload as { from: string; name: string };
        if (kicked.current.has(acct(p.from))) return;
        setHands((h) => (h.some((x) => x.id === p.from) ? h : [...h, { id: p.from, name: p.name, at: Date.now() }]));
      })
      .on("broadcast", { event: "lower-hand" }, ({ payload }) => setHands((h) => h.filter((x) => x.id !== (payload as { from: string }).from)))
      .on("broadcast", { event: "turn-ended" }, ({ payload }) => endTurn((payload as { from: string }).from))
      .on("presence", { event: "sync" }, () => {
        const m = readMembers(ch.presenceState()).filter((x) => x.role === "student" && !kicked.current.has(acct(x.id)));
        setStudents(m);
        const ids = new Set(m.map((x) => x.id));
        for (const id2 of [...peers.current.keys()]) if (!ids.has(id2)) closeStudent(id2);
        if (talk.current && !ids.has(talk.current.id)) endTurn(talk.current.id);
        setHands((h) => h.filter((x) => ids.has(x.id)));
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          void ch.track({ id: EDU, name: info.educator, role: "educator" });
          send("educator-ready", { room: id });
        }
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") setMsg("Live connection is unstable. Retrying…");
      });
    room.current = ch;

    const lb = s.channel(LOBBY, { config: { presence: { key: id } } });
    lb.subscribe((status) => { if (status === "SUBSCRIBED") void lb.track(info); });
    lobby.current = lb;

    setLive(true); setBusy(false); setMsg(""); setChat([]); setHands([]);
    if (recOn) startRecording();
  }

  const stopAll = useCallback(() => {
    for (const p of peers.current.values()) p.peer.close();
    peers.current.clear();
    talk.current?.peer.close(); talk.current = null;
    const s = createClient();
    if (lobby.current) { void lobby.current.untrack(); void s.removeChannel(lobby.current); lobby.current = null; }
    if (room.current) { void s.removeChannel(room.current); room.current = null; }
    video.current?.stop(); video.current = null;
    boardRef.current?.stopTicker();
    const a = audio.current;
    if (a) { a.mic?.stream.getTracks().forEach((t) => t.stop()); a.sys?.track.stop(); a.track.stop(); void a.ctx.close(); audio.current = null; }
  }, []);

  function startRecording() {
    if (recRef.current) return;
    if (!ClassRecorder.supported()) { setMsg("This browser can't record. Use Chrome or Edge on the laptop."); return; }
    try {
      const r = new ClassRecorder(() => video.current?.track ?? null, audio.current?.track ?? null);
      r.start(); recRef.current = r; setRecording(true); setRecSecs(0);
    } catch { setMsg("Recording could not start in this browser."); }
  }
  async function stopRecording() {
    const r = recRef.current;
    if (!r) return;
    recRef.current = null; setRecording(false);
    const blob = await r.stop();
    if (blob) { downloadBlob(blob, `${fileStamp(titleRef.current)}.${blob.type.includes("mp4") ? "mp4" : "webm"}`); setMsg("Recording saved to this laptop's Downloads. Upload it later from Admin → Videos."); }
  }
  useEffect(() => {
    if (!recording) return;
    const t = window.setInterval(() => setRecSecs((x) => x + 1), 1000);
    return () => window.clearInterval(t);
  }, [recording]);
  function saveNotes(quiet = false) {
    const b = boardRef.current;
    if (!b || !b.hasContent()) { if (!quiet) setMsg("The board is empty, nothing to save yet."); return; }
    const pages = b.exportPages();
    downloadBlob(jpegsToPdf(pages), `${fileStamp(titleRef.current)}-notes.pdf`);
    if (!quiet) setMsg(`Notes saved as PDF (${pages.length} ${pages.length === 1 ? "page" : "pages"}) in Downloads.`);
  }

  async function end() {
    if (!confirm("End the class for everyone?")) return;
    send("ended", { room: roomId.current });
    await stopRecording();
    saveNotes(true);
    window.setTimeout(() => {
      stopAll();
      setLive(false); setStudents([]); setSpeaker(null); setHands([]); setConnected(0); setHasMedia(false);
      if (preview.current) preview.current.srcObject = null;
      setMsg("Class ended. The recording and the board notes (PDF) are in this laptop's Downloads.");
    }, 300);
  }

  useEffect(() => () => stopAll(), [stopAll]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (live) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [live]);

  useEffect(() => {
    if (speakerVideo.current) { speakerVideo.current.srcObject = speaker?.stream ?? null; if (speaker) void speakerVideo.current.play().catch(() => {}); }
  }, [speaker]);
  useEffect(() => { chatEnd.current?.scrollIntoView({ block: "nearest" }); }, [chat]);

  function allow(h: Hand) {
    if (talk.current || speakerRef.current) endTurn();
    setHands((x) => x.filter((y) => y.id !== h.id));
    talkState.current = null;
    const sp: Speaker = { id: h.id, name: h.name, stream: new MediaStream(), cam: false, mic: true };
    speakerRef.current = sp; setSpeaker(sp);
    send("allow", { to: h.id });
  }
  function decline(h: Hand) {
    setHands((x) => x.filter((y) => y.id !== h.id));
    send("declined", { to: h.id });
  }

  function sendChat(e: FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t || !live) return;
    const m: ChatMsg = { id: newId(), from: EDU, name: educator.trim() || "Educator", text: t.slice(0, 500), at: Date.now(), role: "educator" };
    send("chat", m);
    setChat((c) => [...c, m].slice(-200));
    setText("");
  }

  const toast = hands[0];
  // Where the camera circle covers the board (shown as a dashed guide, never streamed).
  const guides: Guide[] = [];
  if (source === "boardcircle") { const c = circleBox(corner); guides.push({ kind: "circle", x: c.x, y: c.y, w: c.d, h: c.d, label: "Camera" }); }

  return (
    <div className="lv">
      <style>{css}</style>
      {msg && <p className="ad-msg" role="status">{msg}</p>}

      <div className="ad-card">
        <form onSubmit={start} className="ad-form">
          <div><label htmlFor="lv-title">Class name</label><input id="lv-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="e.g. Rotational Motion — Part 2" disabled={live} required /></div>
          <div><label htmlFor="lv-edu">Educator name</label><input id="lv-edu" value={educator} onChange={(e) => setEducator(e.target.value)} maxLength={80} placeholder="Your name" disabled={live} required /></div>
          <div>
            <label htmlFor="lv-src">Video source</label>
            <select id="lv-src" value={source} disabled={busy} onChange={(e) => { const v = e.target.value as Source; setSource(v); if (isBoardSrc(v)) setShowBoard(true); if (live || hasMedia) void applySource(v, camId); }}>
              <option value="camera">Camera</option>
              <option value="screen">Screen share</option>
              <option value="both">Screen + camera (picture-in-picture)</option>
              <option value="boardcircle">Board + camera (small circle) — best for board</option>
              <option value="board">Board only</option>
              <option value="boardcam">Board + camera (side)</option>
            </select>
          </div>
          <div>
            <label htmlFor="lv-cam">Camera</label>
            <select id="lv-cam" value={camId} disabled={busy || source === "screen" || source === "board"} onChange={(e) => { setCamId(e.target.value); if (live || hasMedia) void applySource(source, e.target.value); }}>
              {cams.length === 0 && <option value="">Default camera</option>}
              {cams.map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{d.label || `Camera ${i + 1}`}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="lv-mic">Microphone</label>
            <select id="lv-mic" value={micId} disabled={busy} onChange={(e) => { setMicId(e.target.value); if (live || hasMedia) void applyMic(e.target.value); }}>
              {mics.length === 0 && <option value="">Default microphone</option>}
              {mics.map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{d.label || `Microphone ${i + 1}`}</option>)}
            </select>
          </div>
          {source === "boardcircle" && (
            <div>
              <label htmlFor="lv-corner">Camera circle corner</label>
              <select id="lv-corner" value={corner} onChange={(e) => setCorner(e.target.value as Corner)}>
                <option value="br">Bottom right</option>
                <option value="bl">Bottom left</option>
                <option value="tr">Top right</option>
                <option value="tl">Top left</option>
              </select>
            </div>
          )}
          <div className="lv-hint">
            {cams.some((c) => !c.label) || cams.length === 0
              ? <button type="button" className="ad-ghost" onClick={() => void allowDevices()}>Allow camera &amp; mic to see device names</button>
              : <span>USB webcams, phone-as-webcam apps, document cameras and OBS Virtual Camera all show up in the camera list.</span>}
          </div>
          <div className="full lv-actions">
            {!live && <button type="button" className="ad-ghost" disabled={busy} onClick={() => void prepare()}>Preview</button>}
            {!live && <button className="ad-btn" disabled={busy}>{busy ? "Starting…" : "🔴 Start Class"}</button>}
            {live && <button type="button" className="ad-btn lv-end" onClick={end}>End Class</button>}
            {!live && <label className="lv-follow"><input type="checkbox" checked={recOn} onChange={(e) => setRecOn(e.target.checked)} /> ⏺ Record this class</label>}
            {live && <span className="lv-live">● LIVE · {students.length} joined · {connected} watching</span>}
            {live && (recording
              ? <button type="button" className="ad-ghost lv-rec" onClick={() => void stopRecording()}>⏹ Stop recording · {Math.floor(recSecs / 60)}:{String(recSecs % 60).padStart(2, "0")}</button>
              : <button type="button" className="ad-ghost" onClick={startRecording}>⏺ Record</button>)}
          </div>
        </form>
      </div>

      <div className="ad-card lv-board">
        <div className="lv-bhead">
          <h3 className="lv-h">🖊️ Board</h3>
          <span className={`lv-pad ${pads.length ? "on" : ""}`}>{pads.length ? `📱 Writing pad connected${pads.length > 1 ? ` (${pads.length})` : ""}` : "No writing pad connected"}</span>
          {pads.length > 0 && (
            <label className="lv-follow" title="When on, panning / zooming on the phone or tablet moves what students see">
              <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} /> Follow pad view (you can still write here too)
            </label>
          )}
          <span className="lv-grow" />
          <button type="button" className="ad-ghost" onClick={() => setShowPair((x) => !x)}>{showPair ? "Hide" : "📱 Connect phone / tablet"}</button>
          <button type="button" className="ad-ghost" onClick={() => saveNotes()}>💾 Save notes (PDF)</button>
          <button type="button" className="ad-ghost" onClick={() => setShowBoard((x) => !x)}>{showBoard ? "Hide board" : "Open board"}</button>
        </div>
        {showPair && (
          <div className="lv-pair">
            {qr ? <img src={qr} alt="QR code for the writing pad page" width={150} height={150} /> : <div className="lv-qr-wait">QR…</div>}
            <div>
              <p><b>Write on your phone or tablet.</b> Scan this, or open the link on the device, and sign in with this same admin account. What you write there appears on this board, and this laptop keeps doing the camera / screen and the streaming.</p>
              <p className="lv-url"><a href={padUrl} target="_blank" rel="noreferrer">{padUrl}</a></p>
              <p className="ad-meta">Pick a “Board” video source so students see the writing. You can write on this laptop and on the phone at the same time. Tip: hold the device in landscape.</p>
            </div>
          </div>
        )}
        {showBoard && board && (
          <div className={`lv-bbody ${boardFs ? "lv-bfs" : ""}`}>
            <div className="lv-btools">
              <BoardToolbar board={board} link={link} pen={pen} setPen={setPen} onError={setMsg} />
              {boardFs && <button type="button" className="ad-ghost lv-fsbtn" onClick={() => saveNotes()}>💾 Save notes</button>}
              <button type="button" className="ad-ghost lv-fsbtn" onClick={() => void toggleBoardFs()}>{boardFs ? "✕ Exit full screen" : "⛶ Full screen"}</button>
            </div>
            <div className="lv-bwrap" style={{ maxWidth: `calc(${boardFs ? "calc(100vh - 90px)" : "72vh"} * ${(source === "boardcam" ? SIDE_W : OUT_W) / OUT_H})` }}>
              <BoardSurface board={board} link={link} pen={pen} setPen={setPen} onError={setMsg} guides={guides} />
            </div>
            <p className="ad-meta">Students see exactly this view. Scroll to pan, Ctrl + scroll (or pinch) to zoom, hold Space and drag to move around. Paste (Ctrl+V) or drop a screenshot to add it; pick 🖱️ Select to move, resize (corner) or delete it, and 📌 Pin to keep a question fixed on screen while you move the board. 🔴 Pointer shows a red laser dot to students (not saved).</p>
            {!isBoardSrc(source) && <p className="ad-meta">Students don’t see the board yet. Switch the video source to a “Board” option — you can switch while live.</p>}
          </div>
        )}
      </div>

      <div className="lv-grid">
        <div className="ad-card lv-stage">
          <video ref={preview} className="lv-video" muted playsInline autoPlay />
          {!hasMedia && <div className="lv-empty">Your preview appears here</div>}
          {speaker && (
            <div className="lv-speaker">
              <video ref={speakerVideo} playsInline autoPlay className={speaker.cam ? "" : "lv-hide"} />
              <div className="lv-speaker-bar"><span>🎙️ {speaker.name} is speaking · {speaker.mic ? "mic on" : "mic off"} · {speaker.cam ? "camera on" : "camera off"}</span><button type="button" className="ad-ghost" onClick={() => endTurn()}>End turn</button></div>
            </div>
          )}
        </div>

        <div className="lv-side">
          <div className="ad-card">
            <h3 className="lv-h">Doubts queue {hands.length > 0 && <em>{hands.length}</em>}</h3>
            {hands.length === 0 ? <p className="ad-meta">No raised hands.</p> : hands.map((h) => (
              <div key={h.id} className="lv-row"><span>✋ {h.name}</span><span><button type="button" className="ad-ghost lv-ok" onClick={() => allow(h)}>Allow</button> <button type="button" className="ad-ghost" onClick={() => decline(h)}>Decline</button> <button type="button" className="ad-ghost lv-kick" title="Remove from class" onClick={() => kick(h.id, h.name)}>Remove</button></span></div>
            ))}
          </div>
          <div className="ad-card">
            <h3 className="lv-h">Students {students.length > 0 && <em>{students.length}</em>}</h3>
            {students.length === 0 ? <p className="ad-meta">{live ? "Waiting for students to join…" : "Start the class to see who joins."}</p> : (
              <ul className="lv-list">{students.map((s) => (
                <li key={s.id}><span>{s.name}{speaker?.id === s.id ? " 🎙️" : ""}</span><button type="button" className="lv-kick" title={`Remove ${s.name} from the class`} onClick={() => kick(s.id, s.name)}>Remove</button></li>
              ))}</ul>
            )}
          </div>
          <div className="ad-card lv-chat">
            <h3 className="lv-h">Chat</h3>
            <div className="lv-msgs">
              {chat.length === 0 && <p className="ad-meta">Messages from the class appear here.</p>}
              {chat.map((m) => <p key={m.id} className={m.role === "educator" ? "me" : ""}><b>{m.name}</b> {m.text}</p>)}
              <div ref={chatEnd} />
            </div>
            <form onSubmit={sendChat} className="lv-send"><input value={text} onChange={(e) => setText(e.target.value)} placeholder={live ? "Message the class" : "Start the class to chat"} disabled={!live} maxLength={500} /><button className="ad-btn" disabled={!live}>Send</button></form>
          </div>
        </div>
      </div>

      {toast && (
        <div className="lv-toast" role="alertdialog" aria-label="Raised hand">
          <p><b>{toast.name}</b> wants to say something</p>
          <div><button type="button" className="ad-btn" onClick={() => allow(toast)}>Allow</button><button type="button" className="ad-ghost" onClick={() => decline(toast)}>Decline</button></div>
        </div>
      )}
    </div>
  );
}

const css = `
.lv{display:flex;flex-direction:column;gap:16px}
.lv-hint{display:flex;align-items:flex-end;font-size:13px;color:rgba(232,241,245,.6);line-height:1.45}
.lv-actions{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.lv-end{background:#f43f5e;color:#fff}
.lv-live{font-size:14px;color:#fda4af;font-weight:600}
.lv-grid{display:grid;grid-template-columns:1.7fr 1fr;gap:16px;align-items:start}
.lv-stage{position:relative;padding:10px;overflow:hidden}
.lv-video{display:block;width:100%;aspect-ratio:16/9;background:#05070f;border-radius:14px;object-fit:contain}
.lv-empty{position:absolute;inset:10px;display:grid;place-items:center;color:rgba(232,241,245,.45);font-size:14px;pointer-events:none}
.lv-speaker{margin-top:10px;display:flex;flex-direction:column;gap:8px}
.lv-speaker video{width:220px;aspect-ratio:4/3;background:#05070f;border-radius:12px;object-fit:cover;border:2px solid #22d3ee}
.lv-speaker video.lv-hide{width:0;height:0;border:0;position:absolute}
.lv-speaker-bar{display:flex;align-items:center;gap:12px;font-size:14px;color:#7fe7f2}
.lv-side{display:flex;flex-direction:column;gap:16px}
.lv-side .ad-card{padding:16px}
.lv-h{margin:0 0 10px;font-size:16px;display:flex;align-items:center;gap:8px}
.lv-h em{font-style:normal;font-size:12px;padding:1px 8px;border-radius:99px;background:rgba(34,211,238,.15);color:#7fe7f2}
.lv-row{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 0;border-top:1px solid rgba(255,255,255,.07);font-size:14px}
.lv-ok{border-color:rgba(34,211,238,.5);color:#7fe7f2}
.lv-list{margin:0;padding:0;list-style:none;font-size:14px;line-height:1.7;max-height:220px;overflow:auto}
.lv-list li{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:2px 0}
.lv-kick{padding:2px 9px;border-radius:8px;border:1px solid rgba(244,63,94,.45);background:none;color:#fda4af;font-size:12px;cursor:pointer;font-family:inherit}
.lv-kick:hover{background:rgba(244,63,94,.12)}
.lv-msgs{height:240px;overflow:auto;display:flex;flex-direction:column;gap:6px;font-size:14px}
.lv-msgs p{margin:0;line-height:1.4;word-break:break-word}
.lv-msgs b{color:#7fe7f2;margin-right:4px}
.lv-msgs p.me b{color:#f2c46d}
.lv-send{display:flex;gap:8px;margin-top:10px}
.lv-send input{flex:1;min-width:0;padding:9px 12px;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:#0c141b;color:#e8f1f5;font-family:inherit;font-size:14px}
.lv-send .ad-btn{padding:9px 14px}
.lv-toast{position:fixed;right:20px;bottom:20px;z-index:50;max-width:320px;padding:16px 18px;border-radius:18px;background:#10202b;border:1px solid rgba(34,211,238,.5);box-shadow:0 20px 50px rgba(0,0,0,.5);animation:lvPop .3s cubic-bezier(.2,1.4,.4,1) both}
.lv-toast p{margin:0 0 12px;font-size:15px}
.lv-toast div{display:flex;gap:10px}
.lv-toast .ad-btn{padding:8px 16px}
@keyframes lvPop{from{opacity:0;transform:translateY(12px) scale(.96)}to{opacity:1;transform:none}}
.lv-board{padding:16px}
.lv-bhead{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.lv-bhead .lv-h{margin:0}
.lv-grow{flex:1}
.lv-pad{font-size:13px;padding:3px 10px;border-radius:99px;background:rgba(255,255,255,.06);color:rgba(232,241,245,.6)}
.lv-pad.on{background:rgba(34,197,94,.15);color:#86efac}
.lv-pair{display:flex;gap:16px;align-items:center;margin-top:12px;padding:12px;border-radius:14px;background:rgba(34,211,238,.06);border:1px solid rgba(34,211,238,.2)}
.lv-pair img,.lv-qr-wait{width:150px;height:150px;border-radius:10px;background:#fff;flex:none}
.lv-qr-wait{display:grid;place-items:center;color:#04222a}
.lv-pair p{margin:0 0 8px;font-size:14px;line-height:1.45}
.lv-url a{color:#7fe7f2;word-break:break-all}
.lv-bbody{display:flex;flex-direction:column;gap:10px;margin-top:12px}
.lv-bwrap{width:100%;margin:0 auto}
.lv-rec{color:#fca5a5!important;border-color:rgba(239,68,68,.5)!important}
.lv-btools{display:flex;align-items:flex-start;gap:10px;flex-wrap:wrap}.lv-btools>:first-child{flex:1;min-width:0}.lv-fsbtn{flex:none;white-space:nowrap}
.lv-bfs{position:fixed;inset:0;z-index:1000;margin:0!important;padding:10px 14px;background:#070e15;overflow:auto;gap:8px!important}
.lv-bfs .ad-meta{display:none}
.lv-follow{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:rgba(232,241,245,.8);cursor:pointer}
@media(max-width:860px){.lv-grid{grid-template-columns:1fr}.lv-pair{flex-direction:column;align-items:flex-start}}
`;
