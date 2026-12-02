"use client";

/**
 * "Speak with Cosmo": a real-time voice call with Gemini Live, straight from the browser.
 * The server only hands out a short-lived, single-use token, so the API key never reaches the student.
 * Mic audio goes up as 16 kHz PCM, Cosmo's voice comes back as 24 kHz PCM,
 * and a shared screen is sent as one JPEG frame per second.
 */

export type LiveState = "connecting" | "listening" | "speaking" | "ended" | "error";

type Handlers = {
  onState: (s: LiveState, detail?: string) => void;
  onCaption: (who: "astra" | "you", text: string) => void;
};

const WS_URL = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained";

function b64FromBytes(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function bytesFromB64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export class AstraLive {
  private ws: WebSocket | null = null;
  private mic: MediaStream | null = null;
  private micCtx: AudioContext | null = null;
  private proc: ScriptProcessorNode | null = null;
  private outCtx: AudioContext | null = null;
  private playAt = 0;
  private sources: AudioBufferSourceNode[] = [];
  private screen: MediaStream | null = null;
  private screenTimer = 0;
  private screenVideo: HTMLVideoElement | null = null;
  private ready = false;
  private closed = false;
  muted = false;

  constructor(private h: Handlers) {}

  async start(mode: "chat" | "test" | "practice") {
    this.h.onState("connecting");
    const r = await fetch("/api/astra-live", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "Cosmo can't talk right now.");

    this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
    this.outCtx = new AudioContext({ sampleRate: 24000 });

    const ws = new WebSocket(`${WS_URL}?access_token=${encodeURIComponent(j.token)}`);
    this.ws = ws;
    ws.onopen = () => {
      ws.send(JSON.stringify({
        setup: {
          model: `models/${j.model}`,
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Puck" } } },
          },
          systemInstruction: { parts: [{ text: j.system }] },
          outputAudioTranscription: {},
          inputAudioTranscription: {},
        },
      }));
    };
    ws.onmessage = async (ev) => {
      const text = typeof ev.data === "string" ? ev.data : await (ev.data as Blob).text();
      let m: Record<string, unknown>;
      try { m = JSON.parse(text); } catch { return; }
      if (m.setupComplete) {
        this.ready = true;
        this.startMic();
        this.h.onState("listening");
        this.sendText("Say a short, cheerful hello as Cosmo and ask what we should study.");
        return;
      }
      const sc = m.serverContent as {
        modelTurn?: { parts?: { inlineData?: { data: string } }[] };
        interrupted?: boolean; turnComplete?: boolean;
        outputTranscription?: { text?: string }; inputTranscription?: { text?: string };
      } | undefined;
      if (!sc) return;
      if (sc.interrupted) this.stopPlayback();
      for (const p of sc.modelTurn?.parts ?? []) if (p.inlineData?.data) this.play(p.inlineData.data);
      if (sc.outputTranscription?.text) this.h.onCaption("astra", sc.outputTranscription.text);
      if (sc.inputTranscription?.text) this.h.onCaption("you", sc.inputTranscription.text);
    };
    ws.onerror = () => { if (!this.closed) this.h.onState("error", "Connection problem. Please try again."); };
    ws.onclose = (ev) => {
      if (this.closed) return;
      this.h.onState(this.ready ? "ended" : "error", this.ready ? undefined : (ev.reason || "Cosmo couldn't connect."));
      this.stop();
    };
  }

  private send(obj: unknown) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(obj));
  }

  sendText(text: string) {
    this.send({ realtimeInput: { text } });
  }

  private startMic() {
    if (!this.mic) return;
    const ctx = new AudioContext({ sampleRate: 16000 });
    this.micCtx = ctx;
    const src = ctx.createMediaStreamSource(this.mic);
    const proc = ctx.createScriptProcessor(2048, 1, 1);
    this.proc = proc;
    proc.onaudioprocess = (e) => {
      if (!this.ready || this.muted) return;
      const f = e.inputBuffer.getChannelData(0);
      const pcm = new Int16Array(f.length);
      for (let i = 0; i < f.length; i++) pcm[i] = Math.max(-1, Math.min(1, f[i])) * 0x7fff;
      this.send({ realtimeInput: { audio: { data: b64FromBytes(new Uint8Array(pcm.buffer)), mimeType: "audio/pcm;rate=16000" } } });
    };
    src.connect(proc);
    proc.connect(ctx.destination);
  }

  private play(b64: string) {
    const ctx = this.outCtx;
    if (!ctx) return;
    const bytes = bytesFromB64(b64);
    const pcm = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
    const buf = ctx.createBuffer(1, pcm.length, 24000);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) ch[i] = pcm[i] / 0x8000;
    const node = ctx.createBufferSource();
    node.buffer = buf;
    node.connect(ctx.destination);
    const at = Math.max(ctx.currentTime + 0.02, this.playAt);
    node.start(at);
    this.playAt = at + buf.duration;
    this.sources.push(node);
    this.h.onState("speaking");
    node.onended = () => {
      this.sources = this.sources.filter((s) => s !== node);
      if (this.sources.length === 0 && !this.closed) this.h.onState("listening");
    };
  }

  private stopPlayback() {
    this.sources.forEach((s) => { try { s.stop(); } catch { /* ignore */ } });
    this.sources = [];
    this.playAt = 0;
  }

  get sharing() { return !!this.screen; }

  /** Can this browser share its screen? (Phones usually can't; they can show the camera instead.) */
  static canShareScreen() {
    return typeof navigator !== "undefined" && !!navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === "function";
  }

  /**
   * Show Cosmo the screen (or, on phones, the back camera pointed at a book or notebook).
   * Frames go up once a second. The video element sits in the page (invisible) so the browser keeps decoding it
   * even while the student looks at another tab.
   */
  async shareScreen(onStop: () => void, source: "screen" | "camera" = "screen") {
    const stream = source === "screen"
      ? await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 5 }, audio: false })
      : await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } }, audio: false });
    this.stopScreen();
    this.screen = stream;
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.setAttribute("playsinline", "");
    video.style.cssText = "position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:0;pointer-events:none;z-index:-1";
    document.body.appendChild(video);
    this.screenVideo = video;
    video.srcObject = stream;
    await video.play().catch(() => {});
    const canvas = document.createElement("canvas");
    const grab = () => {
      if (!video.videoWidth) return false;
      const scale = Math.min(1, 1024 / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/jpeg", 0.7).split(",")[1];
      this.send({ realtimeInput: { video: { data, mimeType: "image/jpeg" } } });
      return true;
    };
    // Wait for the first real frame, then tell Cosmo to look (so it never says "I can't see anything").
    for (let i = 0; i < 30 && !grab(); i++) await new Promise((r) => setTimeout(r, 100));
    this.screenTimer = window.setInterval(grab, 1000);
    stream.getVideoTracks()[0].addEventListener("ended", () => { this.stopScreen(); onStop(); });
    this.sendText(source === "screen"
      ? "I'm sharing my screen with you now. Look at it carefully, tell me briefly what you see, and help me with it."
      : "I'm showing you my book or notebook with the camera now. Read what you see and help me with it.");
  }

  stopScreen() {
    window.clearInterval(this.screenTimer);
    this.screen?.getTracks().forEach((t) => t.stop());
    this.screen = null;
    this.screenVideo?.remove();
    this.screenVideo = null;
  }

  stop() {
    this.closed = true;
    this.stopScreen();
    this.stopPlayback();
    try { this.proc?.disconnect(); } catch { /* ignore */ }
    this.mic?.getTracks().forEach((t) => t.stop());
    void this.micCtx?.close().catch(() => {});
    void this.outCtx?.close().catch(() => {});
    try { this.ws?.close(); } catch { /* ignore */ }
    this.ws = null;
  }
}
