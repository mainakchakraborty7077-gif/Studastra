"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useRouter } from "next/navigation";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import TwinkleStars from "@/components/TwinkleStars";
import { EDU, LOBBY, Peer, displayName, mediaError, newId, readLobby, roomTopic, type ChatMsg, type LiveInfo, type Signal } from "@/lib/liveClass";

type Hand = "none" | "raised" | "allowed" | "speaking";

/** Classes this browser was removed from: never join them again. */
const KICK_KEY = "studastra-live-removed";
function removedRooms(): string[] {
  try { const v = JSON.parse(localStorage.getItem(KICK_KEY) || "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(-50) : []; } catch { return []; }
}
function markRemoved(room: string) {
  try { const list = removedRooms().filter((r) => r !== room); list.push(room); localStorage.setItem(KICK_KEY, JSON.stringify(list.slice(-50))); } catch { /* storage blocked */ }
  try { sessionStorage.setItem(`${KICK_KEY}-${room}`, "1"); } catch { /* ignore */ }
}
function wasRemoved(room: string) {
  try { if (sessionStorage.getItem(`${KICK_KEY}-${room}`)) return true; } catch { /* ignore */ }
  return removedRooms().includes(room);
}

export default function StudentLivePage() {
  const router = useRouter();
  const [me, setMe] = useState<{ id: string; name: string } | null>(null);
  const [classes, setClasses] = useState<LiveInfo[]>([]);
  const [lobbyReady, setLobbyReady] = useState(false);
  const [wanted, setWanted] = useState<string | null>(null);
  const [info, setInfo] = useState<LiveInfo | null>(null);
  const [state, setState] = useState<"waiting" | "connecting" | "watching" | "ended" | "removed">("waiting");
  const [chat, setChat] = useState<ChatMsg[]>([]);
  const [text, setText] = useState("");
  const [hand, setHand] = useState<Hand>("none");
  const [withCam, setWithCam] = useState(false);
  // While talking: the student's own mic / camera switches.
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(false);
  const [speaker, setSpeaker] = useState<{ id: string; name: string; cam: boolean } | null>(null);
  const [note, setNote] = useState("");
  const [needTap, setNeedTap] = useState(false);
  const [fs, setFs] = useState(false);
  const vbox = useRef<HTMLDivElement>(null);
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);

  const mainVideo = useRef<HTMLVideoElement>(null);
  const guestVideo = useRef<HTMLVideoElement>(null);
  const guestAudio = useRef<HTMLAudioElement>(null);
  const selfVideo = useRef<HTMLVideoElement>(null);
  const chatEnd = useRef<HTMLDivElement>(null);

  const room = useRef<RealtimeChannel | null>(null);
  const main = useRef<Peer | null>(null);
  const meta = useRef<{ main: string; guest: string } | null>(null);
  const talk = useRef<{ peer: Peer; stream: MediaStream; vs: RTCRtpSender | null } | null>(null);
  const retry = useRef<number | null>(null);
  const meRef = useRef<{ id: string; name: string } | null>(null);
  const handRef = useRef<Hand>("none");
  useEffect(() => { handRef.current = hand; }, [hand]);
  const withCamRef = useRef(false);
  useEffect(() => { withCamRef.current = withCam; }, [withCam]);

  // Sign-in check and the student's display name. A per-tab suffix lets the same account join from two tabs.
  useEffect(() => {
    void (async () => {
      const s = createClient();
      const { data: { user } } = await s.auth.getUser();
      if (!user) { router.replace("/auth"); return; }
      const name = await displayName(s, user);
      const m = { id: `${user.id.slice(0, 8)}-${newId().slice(0, 6)}`, name };
      meRef.current = m; setMe(m);
    })();
    setWanted(new URLSearchParams(window.location.search).get("room"));
  }, [router]);

  // Which classes are live right now.
  useEffect(() => {
    const s = createClient();
    const ch = s.channel(LOBBY);
    ch.on("presence", { event: "sync" }, () => { setClasses(readLobby(ch.presenceState())); setLobbyReady(true); }).subscribe();
    return () => { void s.removeChannel(ch); };
  }, []);

  // Pick the class: the one in the link, otherwise the newest live one.
  useEffect(() => {
    if (info) return;
    const open = classes.filter((c) => !wasRemoved(c.room));
    const linked = wanted ? classes.find((c) => c.room === wanted) : undefined;
    // A class this student was removed from: say so instead of joining it.
    if (linked && wasRemoved(linked.room)) { setInfo(linked); setState("removed"); return; }
    const pick = linked || (!wanted ? open[0] : undefined) || (wanted && lobbyReady && open.length ? open[0] : undefined);
    if (pick) { setInfo(pick); setState("connecting"); }
  }, [classes, wanted, info, lobbyReady]);

  const send = useCallback((event: string, payload: Record<string, unknown>) => {
    void room.current?.send({ type: "broadcast", event, payload });
  }, []);

  const hello = useCallback(() => {
    const m = meRef.current;
    if (m) send("hello", { from: m.id, name: m.name });
  }, [send]);

  const scheduleRetry = useCallback((ms: number) => {
    if (retry.current) window.clearTimeout(retry.current);
    retry.current = window.setTimeout(() => {
      retry.current = null;
      const st = main.current?.pc.connectionState;
      if (st !== "connected") hello();
    }, ms);
  }, [hello]);

  function stopTalk(tell: boolean) {
    const t = talk.current;
    if (t) { t.peer.close(); t.stream.getTracks().forEach((x) => x.stop()); talk.current = null; }
    if (selfVideo.current) selfVideo.current.srcObject = null;
    if (tell && meRef.current) send("turn-ended", { from: meRef.current.id });
    setHand("none"); setCamOn(false); setMicOn(true);
  }

  function sendTalkState() {
    const t = talk.current, m = meRef.current;
    if (!t || !m) return;
    const a = t.stream.getAudioTracks()[0], v = t.stream.getVideoTracks()[0];
    send("talk-state", { from: m.id, mic: !!a && a.enabled, cam: !!v && v.enabled && v.readyState === "live" });
  }

  function toggleMic() {
    const a = talk.current?.stream.getAudioTracks()[0];
    if (!a) return;
    a.enabled = !a.enabled;
    setMicOn(a.enabled);
    sendTalkState();
  }

  async function toggleCam() {
    const t = talk.current;
    if (!t) return;
    const v = t.stream.getVideoTracks()[0];
    if (v && v.readyState === "live") {
      v.enabled = !v.enabled;
      setCamOn(v.enabled);
      sendTalkState();
      return;
    }
    // Joined with audio only: open the camera now and put it in the video slot (no reconnect needed).
    try {
      const cs = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 } } });
      const track = cs.getVideoTracks()[0];
      if (talk.current !== t) { track.stop(); return; }
      if (v) { t.stream.removeTrack(v); v.stop(); }
      t.stream.addTrack(track);
      if (t.vs) await t.vs.replaceTrack(track);
      if (selfVideo.current) { selfVideo.current.srcObject = t.stream; void selfVideo.current.play().catch(() => {}); }
      setCamOn(true);
      sendTalkState();
    } catch (e) { setNote(mediaError(e)); }
  }

  async function startTalk() {
    const m = meRef.current;
    if (!m) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: withCamRef.current ? { width: { ideal: 640 }, height: { ideal: 480 } } : false });
      const peer = new Peer();
      stream.getAudioTracks().forEach((t) => peer.pc.addTrack(t, stream));
      // Always offer a video slot, so the camera can be turned on later without reconnecting.
      const vt = stream.getVideoTracks()[0];
      const vs = vt ? peer.pc.addTrack(vt, stream) : peer.pc.addTransceiver("video", { direction: "sendonly", streams: [stream] }).sender;
      talk.current = { peer, stream, vs };
      setMicOn(true); setCamOn(!!vt);
      if (selfVideo.current && vt) { selfVideo.current.srcObject = stream; void selfVideo.current.play().catch(() => {}); }
      peer.pc.onicecandidate = (e) => { if (e.candidate) send("signal", { from: m.id, to: EDU, conn: "talk", kind: "ice", cand: e.candidate.toJSON() }); };
      peer.pc.onconnectionstatechange = () => { if (peer.pc.connectionState === "failed") { stopTalk(true); setNote("Your mic connection dropped. Raise your hand again to retry."); } };
      const offer = await peer.pc.createOffer();
      await peer.pc.setLocalDescription(offer);
      send("signal", { from: m.id, to: EDU, conn: "talk", kind: "offer", sdp: peer.pc.localDescription?.toJSON() ?? offer });
      sendTalkState();
      window.setTimeout(sendTalkState, 1500); // again, in case the first one beat the connection
      setHand("speaking");
      setNote("You're live! The educator can hear you.");
    } catch (e) {
      setNote(mediaError(e));
      send("turn-ended", { from: m.id });
      setHand("none");
    }
  }

  async function onOffer(sig: Signal) {
    main.current?.close();
    const peer = new Peer();
    main.current = peer;
    meta.current = sig.meta ?? null;
    const pc = peer.pc;
    pc.ontrack = (e) => {
      const st = e.streams[0];
      const isGuest = !!(meta.current && st && st.id === meta.current.guest);
      if (isGuest) {
        if (e.track.kind === "audio" && guestAudio.current) { guestAudio.current.srcObject = st; void guestAudio.current.play().catch(() => {}); }
        if (e.track.kind === "video" && guestVideo.current) { guestVideo.current.srcObject = new MediaStream([e.track]); void guestVideo.current.play().catch(() => {}); }
      } else if (mainVideo.current && st) {
        if (mainVideo.current.srcObject !== st) mainVideo.current.srcObject = st;
        mainVideo.current.play().catch(() => setNeedTap(true));
      }
    };
    pc.onicecandidate = (e) => { if (e.candidate && meRef.current) send("signal", { from: meRef.current.id, to: EDU, conn: "main", kind: "ice", cand: e.candidate.toJSON() }); };
    pc.onconnectionstatechange = () => {
      if (main.current !== peer) return;
      const st = pc.connectionState;
      if (st === "connected") { setState("watching"); if (retry.current) { window.clearTimeout(retry.current); retry.current = null; } }
      if (st === "failed") { setState("connecting"); scheduleRetry(1500); }
      if (st === "disconnected") scheduleRetry(8000);
    };
    await peer.setRemote(sig.sdp!);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    if (meRef.current) send("signal", { from: meRef.current.id, to: EDU, conn: "main", kind: "answer", sdp: pc.localDescription?.toJSON() ?? answer });
  }

  const handlers = useRef<{ onSignal: (s: Signal) => void }>({ onSignal: () => {} });
  handlers.current.onSignal = (sig) => {
    const m = meRef.current;
    if (!m || sig.to !== m.id) return;
    if (sig.conn === "main") {
      if (sig.kind === "offer" && sig.sdp) void onOffer(sig);
      if (sig.kind === "ice" && sig.cand) void main.current?.addIce(sig.cand);
    } else {
      if (sig.kind === "answer" && sig.sdp) void talk.current?.peer.setRemote(sig.sdp).catch(() => {});
      if (sig.kind === "ice" && sig.cand) void talk.current?.peer.addIce(sig.cand);
    }
  };

  // Join the class room once we know who we are and which class.
  useEffect(() => {
    if (!info || !me || wasRemoved(info.room)) return;
    const s = createClient();
    const ch = s.channel(roomTopic(info.room), { config: { broadcast: { self: false }, presence: { key: me.id } } });
    ch.on("broadcast", { event: "signal" }, ({ payload }) => handlers.current.onSignal(payload as Signal))
      .on("broadcast", { event: "educator-ready" }, () => hello())
      .on("broadcast", { event: "chat" }, ({ payload }) => setChat((c) => [...c, payload as ChatMsg].slice(-200)))
      .on("broadcast", { event: "speaker" }, ({ payload }) => {
        const p = payload as { id: string | null; name?: string; cam?: boolean };
        setSpeaker(p.id ? { id: p.id, name: p.name || "A student", cam: !!p.cam } : null);
      })
      .on("broadcast", { event: "allow" }, ({ payload }) => {
        if ((payload as { to: string }).to !== me.id || handRef.current !== "raised") return;
        setHand("allowed"); void startTalk();
      })
      .on("broadcast", { event: "declined" }, ({ payload }) => {
        if ((payload as { to: string }).to !== me.id) return;
        setHand("none"); setNote("The educator can't take your doubt right now. Try the chat, or raise your hand again later.");
      })
      .on("broadcast", { event: "end-turn" }, ({ payload }) => {
        if ((payload as { to: string }).to !== me.id) return;
        stopTalk(false); setNote("Your turn has ended. Thanks for asking!");
      })
      .on("broadcast", { event: "kick" }, ({ payload }) => {
        const p = payload as { to?: string; user?: string; room?: string };
        if (p.room && p.room !== info.room) return;
        if (p.to !== me.id && p.user !== me.id.split("-")[0]) return;
        markRemoved(info.room);
        if (retry.current) { window.clearTimeout(retry.current); retry.current = null; }
        stopTalk(false); main.current?.close(); main.current = null;
        if (mainVideo.current) mainVideo.current.srcObject = null;
        void ch.untrack(); void s.removeChannel(ch); room.current = null;
        setState("removed"); setSpeaker(null); setNote("");
      })
      .on("broadcast", { event: "ended" }, () => {
        stopTalk(false); main.current?.close(); main.current = null;
        if (mainVideo.current) mainVideo.current.srcObject = null;
        setState("ended"); setSpeaker(null);
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") { void ch.track({ id: me.id, name: me.name, role: "student" }); hello(); scheduleRetry(10000); }
      });
    room.current = ch;
    return () => {
      if (retry.current) window.clearTimeout(retry.current);
      stopTalk(false);
      main.current?.close(); main.current = null;
      void s.removeChannel(ch); room.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info, me, hello, scheduleRetry]);

  // The educator's lobby presence vanishing (tab closed, network lost) also means the class is over.
  useEffect(() => {
    if (!info || !lobbyReady || state === "ended" || state === "removed") return;
    if (!classes.some((c) => c.room === info.room)) {
      const t = window.setTimeout(() => setState((s) => (s === "ended" ? s : "ended")), 15000);
      return () => window.clearTimeout(t);
    }
  }, [classes, info, lobbyReady, state]);

  useEffect(() => { chatEnd.current?.scrollIntoView({ block: "nearest" }); }, [chat]);

  // ---------- fullscreen ----------
  useEffect(() => {
    const d = document as Document & { webkitFullscreenElement?: Element };
    const on = () => {
      const now = !!(d.fullscreenElement || d.webkitFullscreenElement);
      setFs(now);
      if (!now) { const o = screen.orientation as ScreenOrientation & { unlock?: () => void }; try { o?.unlock?.(); } catch { /* ignore */ } }
      // Some browsers pause media when leaving fullscreen: keep the class playing with sound.
      window.setTimeout(() => { void mainVideo.current?.play().catch(() => {}); void guestAudio.current?.play().catch(() => {}); }, 50);
    };
    document.addEventListener("fullscreenchange", on);
    document.addEventListener("webkitfullscreenchange", on);
    const v = mainVideo.current;
    // iPhone: the video's own native fullscreen ends with this event.
    const iosEnd = () => { setFs(false); window.setTimeout(() => void v?.play().catch(() => {}), 50); };
    v?.addEventListener("webkitendfullscreen", iosEnd);
    return () => {
      document.removeEventListener("fullscreenchange", on);
      document.removeEventListener("webkitfullscreenchange", on);
      v?.removeEventListener("webkitendfullscreen", iosEnd);
    };
  }, [info]);

  async function toggleFullscreen() {
    const d = document as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void; webkitFullscreenEnabled?: boolean };
    const box = vbox.current as (HTMLDivElement & { webkitRequestFullscreen?: () => void }) | null;
    const v = mainVideo.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void; webkitSupportsFullscreen?: boolean }) | null;
    if (!box || !v) return;
    if (d.fullscreenElement || d.webkitFullscreenElement) {
      try { if (d.exitFullscreen) await d.exitFullscreen(); else d.webkitExitFullscreen?.(); } catch { /* ignore */ }
      return;
    }
    // Make sure sound is on: this tap counts as the user gesture browsers need.
    v.muted = false;
    void v.play().catch(() => {});
    void guestAudio.current?.play().catch(() => {});
    setNeedTap(false);
    const canBox = !!(document.fullscreenEnabled || d.webkitFullscreenEnabled) && !!(box.requestFullscreen || box.webkitRequestFullscreen);
    try {
      if (!canBox) throw new Error("no element fullscreen");
      if (box.requestFullscreen) await box.requestFullscreen({ navigationUI: "hide" });
      else box.webkitRequestFullscreen?.();
      // Phones: turn to landscape for a wide class video (Android; ignored where unsupported).
      if (window.matchMedia("(pointer: coarse)").matches) {
        const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
        await o?.lock?.("landscape").catch(() => {});
      }
    } catch {
      // iPhone Safari only allows the video element itself to go fullscreen.
      if (v.webkitEnterFullscreen) { try { v.webkitEnterFullscreen(); } catch { /* not ready yet */ } }
    }
  }

  /** Double-tap / double-click on the video toggles fullscreen. */
  function onVideoTap(e: ReactPointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest("button,a,input,label")) return;
    const now = Date.now(), last = lastTap.current;
    if (last && now - last.t < 320 && Math.abs(e.clientX - last.x) < 40 && Math.abs(e.clientY - last.y) < 40) {
      lastTap.current = null;
      void toggleFullscreen();
    } else lastTap.current = { t: now, x: e.clientX, y: e.clientY };
  }

  function sendChat(e: FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t || !me || !info) return;
    const m: ChatMsg = { id: newId(), from: me.id, name: me.name, text: t.slice(0, 500), at: Date.now(), role: "student" };
    send("chat", m);
    setChat((c) => [...c, m].slice(-200));
    setText("");
  }

  function raise() {
    if (!me) return;
    if (hand === "none") { send("hand", { from: me.id, name: me.name }); setHand("raised"); setNote("Hand raised. Waiting for the educator…"); }
    else if (hand === "raised") { send("lower-hand", { from: me.id }); setHand("none"); setNote(""); }
    else { stopTalk(true); setNote("You stopped talking."); }
  }

  function rejoin() {
    setState("waiting"); setInfo(null); setChat([]); setSpeaker(null); setNote("");
    setWanted(null);
  }

  const otherSpeaker = speaker && speaker.id !== me?.id ? speaker : null;

  return (
    <div className="sl-shell">
      <style>{css}</style>
      <TwinkleStars />
      <div className="sl-wrap">
        <Link href="/dashboard" className="sl-back">← Dashboard</Link>

        {!info && (
          <div className="sl-card sl-center">
            <p className="sl-big">📡</p>
            <h1 className="sl-title">No live class right now</h1>
            <p className="sl-sub">{lobbyReady ? "When an educator goes live, the class opens here automatically." : "Looking for live classes…"}</p>
          </div>
        )}

        {info && (
          <>
            <header className="sl-head">
              <div>
                <span className={`sl-badge ${state === "ended" || state === "removed" ? "off" : ""}`}>{state === "ended" ? "ENDED" : state === "removed" ? "REMOVED" : "● LIVE"}</span>
                <h1 className="sl-title">{info.title}</h1>
                <p className="sl-sub">by {info.educator}</p>
              </div>
            </header>

            <div className="sl-grid">
              <div className="sl-card sl-stage">
                <div ref={vbox} className={`sl-vbox ${fs ? "fs" : ""}`} onPointerUp={onVideoTap}>
                  <video ref={mainVideo} className="sl-video" playsInline autoPlay controls={false} disablePictureInPicture onDoubleClick={(e) => e.preventDefault()} />
                  {state !== "watching" && (
                    <div className="sl-overlay">
                      {state === "ended"
                        ? <><p>This class has ended. See you next time! ✨</p><button type="button" className="sl-btn" onClick={rejoin}>Look for another class</button></>
                        : state === "removed"
                          ? <><p>You were removed from the class by the educator.</p><Link className="sl-btn" href="/dashboard">Back to dashboard</Link></>
                          : <p>Connecting to the class…</p>}
                    </div>
                  )}
                  {needTap && state === "watching" && <button type="button" className="sl-tap" onClick={() => { void mainVideo.current?.play(); void guestAudio.current?.play().catch(() => {}); setNeedTap(false); }}>🔊 Tap to turn on sound</button>}
                  <div className={`sl-guest ${otherSpeaker?.cam ? "" : "hide"}`}><video ref={guestVideo} playsInline autoPlay muted /></div>
                  {otherSpeaker && fs && <p className="sl-speaking sl-fs-speaking">🎙️ {otherSpeaker.name} is asking a doubt</p>}
                  <video ref={selfVideo} className={`sl-self ${hand === "speaking" && camOn ? "" : "hide"}`} playsInline autoPlay muted />
                  {state === "watching" && (
                    <button type="button" className="sl-fsbtn" onClick={() => void toggleFullscreen()} aria-label={fs ? "Exit fullscreen" : "Fullscreen"} title={fs ? "Exit fullscreen (double-tap video)" : "Fullscreen (or double-tap the video)"}>
                      {fs ? "✕ Exit" : "⛶ Fullscreen"}
                    </button>
                  )}
                </div>
                <audio ref={guestAudio} autoPlay />
                {otherSpeaker && <p className="sl-speaking">🎙️ {otherSpeaker.name} is asking a doubt</p>}

                {state !== "ended" && state !== "removed" && (
                  <div className="sl-controls">
                    <button type="button" className={`sl-btn ${hand !== "none" ? "on" : ""}`} onClick={raise} disabled={state !== "watching" && hand === "none"}>
                      {hand === "none" ? "✋ Ask a doubt / Raise hand" : hand === "raised" ? "Lower hand" : hand === "allowed" ? "Connecting your mic…" : "⏹ Stop talking"}
                    </button>
                    {hand === "none" && <label className="sl-check"><input type="checkbox" checked={withCam} onChange={(e) => setWithCam(e.target.checked)} /> Turn on my camera when I talk</label>}
                    {hand === "speaking" && (
                      <>
                        <button type="button" className={`sl-btn sl-tog ${micOn ? "" : "off"}`} onClick={toggleMic} aria-pressed={micOn}>{micOn ? "🎙️ Mic on" : "🔇 Mic off"}</button>
                        <button type="button" className={`sl-btn sl-tog ${camOn ? "" : "off"}`} onClick={() => void toggleCam()} aria-pressed={camOn}>{camOn ? "📷 Video on" : "🚫 Video off"}</button>
                      </>
                    )}
                  </div>
                )}
                {note && <p className="sl-note" role="status">{note}</p>}
              </div>

              <div className="sl-card sl-chat">
                <h2 className="sl-h">Class chat</h2>
                <div className="sl-msgs">
                  {chat.length === 0 && <p className="sl-sub">Say hi to the class 👋</p>}
                  {chat.map((m) => <p key={m.id} className={m.role === "educator" ? "edu" : m.from === me?.id ? "me" : ""}><b>{m.name}{m.role === "educator" ? " (Educator)" : ""}</b> {m.text}</p>)}
                  <div ref={chatEnd} />
                </div>
                <form onSubmit={sendChat} className="sl-send">
                  <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message" maxLength={500} disabled={state === "ended" || state === "removed"} />
                  <button className="sl-btn" disabled={state === "ended" || state === "removed" || !text.trim()}>Send</button>
                </form>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const css = `
.sl-shell{position:relative;min-height:100vh;background:radial-gradient(ellipse at 75% -10%,#2a1f66 0%,transparent 45%),radial-gradient(ellipse at 0% 60%,#132a55 0%,transparent 40%),#080a1c;color:#f4f1ff;font-family:"DM Sans",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.sl-wrap{position:relative;z-index:1;max-width:1180px;margin:0 auto;padding:22px 20px 60px;display:flex;flex-direction:column;gap:16px}
.sl-back{color:rgba(244,241,255,.65);text-decoration:none;font-size:14px}
.sl-card{box-sizing:border-box;padding:18px;border-radius:22px;background:linear-gradient(160deg,rgba(255,255,255,.06),rgba(255,255,255,.02));border:1px solid rgba(255,255,255,.09);backdrop-filter:blur(8px)}
.sl-center{text-align:center;padding:50px 20px}
.sl-big{font-size:44px;margin:0}
.sl-title{margin:6px 0 4px;font-size:30px;font-family:"Space Grotesk",sans-serif;letter-spacing:-.5px}
.sl-sub{margin:0;color:rgba(244,241,255,.65);font-size:15px}
.sl-head{display:flex;justify-content:space-between;align-items:flex-end}
.sl-badge{display:inline-block;font-size:12px;font-weight:700;letter-spacing:1px;padding:4px 10px;border-radius:99px;background:rgba(244,63,94,.18);color:#fda4af;border:1px solid rgba(244,63,94,.45)}
.sl-badge.off{background:rgba(255,255,255,.06);color:rgba(244,241,255,.6);border-color:rgba(255,255,255,.12)}
.sl-grid{display:grid;grid-template-columns:1.8fr 1fr;gap:16px;align-items:start}
.sl-stage{position:relative;padding:10px}
.sl-video{display:block;width:100%;aspect-ratio:16/9;background:#03040c;border-radius:16px;object-fit:contain}
.sl-vbox{position:relative;border-radius:16px;overflow:hidden;background:#03040c;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.sl-vbox.fs,.sl-vbox:fullscreen{border-radius:0;width:100vw;height:100vh;height:100dvh;display:flex;align-items:center;justify-content:center;background:#000}
.sl-vbox:-webkit-full-screen{border-radius:0;width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:#000}
.sl-vbox.fs .sl-video,.sl-vbox:fullscreen .sl-video{width:100%;height:100%;aspect-ratio:auto;border-radius:0;object-fit:contain}
.sl-vbox:-webkit-full-screen .sl-video{width:100%;height:100%;aspect-ratio:auto;border-radius:0;object-fit:contain}
.sl-vbox.fs .sl-overlay{aspect-ratio:auto;bottom:0;border-radius:0}
.sl-fsbtn{position:absolute;right:10px;bottom:10px;z-index:3;padding:9px 14px;border-radius:10px;border:1px solid rgba(255,255,255,.25);background:rgba(3,4,12,.6);color:#fff;font-size:14px;font-weight:600;cursor:pointer;font-family:inherit;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}
.sl-fsbtn:hover{background:rgba(3,4,12,.8)}
.sl-vbox.fs .sl-fsbtn{right:max(14px,env(safe-area-inset-right));bottom:max(14px,env(safe-area-inset-bottom))}
.sl-fs-speaking{position:absolute;left:14px;bottom:14px;margin:0;padding:6px 12px;border-radius:10px;background:rgba(3,4,12,.65);z-index:3}
.sl-overlay{position:absolute;left:0;right:0;top:0;aspect-ratio:16/9;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;border-radius:16px;background:rgba(3,4,12,.75);text-align:center;padding:20px;box-sizing:border-box}
.sl-overlay p{margin:0;font-size:16px}
.sl-tap{position:absolute;left:50%;top:40%;transform:translate(-50%,-50%);padding:12px 20px;border-radius:99px;border:0;background:#f2c46d;color:#2a1d03;font-weight:700;cursor:pointer;font-family:inherit}
.sl-guest{position:absolute;right:12px;top:12px;z-index:2;width:24%;border-radius:12px;overflow:hidden;border:2px solid #b9a6ff}
.sl-guest video{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;background:#03040c}
.sl-guest.hide,.sl-self.hide{display:none}
.sl-self{position:absolute;left:12px;top:12px;z-index:2;width:20%;aspect-ratio:4/3;object-fit:cover;border-radius:12px;border:2px solid #f2c46d;background:#03040c}
.sl-speaking{margin:10px 4px 0;font-size:14px;color:#b9a6ff}
.sl-controls{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-top:12px;padding:0 4px}
.sl-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:11px 18px;border:0;border-radius:12px;background:linear-gradient(135deg,#f7d58c,#f2c46d);color:#2a1d03;font-weight:700;font-size:15px;cursor:pointer;font-family:inherit}
.sl-btn.on{background:linear-gradient(135deg,#b9a6ff,#7c5cff);color:#fff}
.sl-btn:disabled{opacity:.55;cursor:default}
.sl-tog{padding:9px 14px;background:rgba(95,227,240,.16);color:#d9fbff;border:1px solid rgba(95,227,240,.45)}
.sl-tog.off{background:rgba(244,63,94,.14);color:#fecdd3;border-color:rgba(244,63,94,.45)}
a.sl-btn{text-decoration:none}
.sl-check{display:flex;align-items:center;gap:8px;font-size:14px;color:rgba(244,241,255,.75)}
.sl-note{margin:12px 4px 0;padding:10px 14px;border-radius:12px;background:rgba(124,92,255,.12);border:1px solid rgba(164,139,255,.3);font-size:14px}
.sl-h{margin:0 0 10px;font-size:17px}
.sl-msgs{height:420px;overflow:auto;display:flex;flex-direction:column;gap:7px;font-size:14px}
.sl-msgs p{margin:0;line-height:1.45;word-break:break-word}
.sl-msgs b{color:#b9a6ff;margin-right:4px}
.sl-msgs p.edu b{color:#f2c46d}
.sl-msgs p.me b{color:#5fe3f0}
.sl-send{display:flex;gap:8px;margin-top:10px}
.sl-send input{flex:1;min-width:0;padding:10px 13px;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:rgba(5,6,20,.6);color:#f4f1ff;font-size:14px;font-family:inherit}
.sl-send .sl-btn{padding:10px 14px}
@media(max-width:860px){.sl-grid{grid-template-columns:1fr}.sl-msgs{height:280px}.sl-title{font-size:24px}}
`;
