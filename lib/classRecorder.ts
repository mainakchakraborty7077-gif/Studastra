/**
 * Records the live class on the educator's laptop: whatever video students see
 * (camera / screen / board, even when switched mid-class) plus the class audio
 * (mic + screen audio) and a student who is speaking. Saved as a video file at the end.
 */
export class ClassRecorder {
  private cv = document.createElement("canvas");
  private g = this.cv.getContext("2d")!;
  private vid = document.createElement("video");
  private curTrack: MediaStreamTrack | null = null;
  private ctx = new AudioContext();
  private dest = this.ctx.createMediaStreamDestination();
  private guest: MediaStreamAudioSourceNode | null = null;
  private rec: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private worker: Worker | null = null;
  private workerUrl = "";
  mime = "";
  startedAt = 0;

  constructor(private getVideo: () => MediaStreamTrack | null, mainAudio: MediaStreamTrack | null) {
    this.cv.width = 1280; this.cv.height = 720;
    this.vid.muted = true; this.vid.playsInline = true;
    if (mainAudio) this.ctx.createMediaStreamSource(new MediaStream([mainAudio])).connect(this.dest);
  }

  static supported() { return typeof MediaRecorder !== "undefined" && typeof HTMLCanvasElement.prototype.captureStream === "function"; }

  private frame() {
    const t = this.getVideo();
    if (t !== this.curTrack) {
      this.curTrack = t;
      this.vid.srcObject = t ? new MediaStream([t]) : null;
      if (t) void this.vid.play().catch(() => {});
    }
    const g = this.g, W = this.cv.width, H = this.cv.height;
    g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
    const vw = this.vid.videoWidth, vh = this.vid.videoHeight;
    if (t && vw && vh) {
      const k = Math.min(W / vw, H / vh), dw = vw * k, dh = vh * k;
      g.drawImage(this.vid, (W - dw) / 2, (H - dh) / 2, dw, dh);
    }
  }

  start() {
    void this.ctx.resume();
    const types = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];
    this.mime = types.find((t) => MediaRecorder.isTypeSupported(t)) || "";
    this.frame();
    this.workerUrl = URL.createObjectURL(new Blob(["setInterval(function(){postMessage(0)},33)"], { type: "text/javascript" }));
    this.worker = new Worker(this.workerUrl);
    this.worker.onmessage = () => this.frame();
    const stream = new MediaStream([...this.cv.captureStream(30).getVideoTracks(), ...this.dest.stream.getAudioTracks()]);
    this.rec = new MediaRecorder(stream, { ...(this.mime ? { mimeType: this.mime } : {}), videoBitsPerSecond: 1_500_000, audioBitsPerSecond: 96_000 });
    this.chunks = [];
    this.rec.ondataavailable = (e) => { if (e.data.size) this.chunks.push(e.data); };
    this.rec.start(1000);
    this.startedAt = Date.now();
  }

  /** A student's voice while they have the turn (null when it ends). */
  setGuest(track: MediaStreamTrack | null) {
    try { this.guest?.disconnect(); } catch { /* ignore */ }
    this.guest = null;
    if (track) { this.guest = this.ctx.createMediaStreamSource(new MediaStream([track])); this.guest.connect(this.dest); }
  }

  stop(): Promise<Blob | null> {
    const r = this.rec;
    const done = () => {
      this.worker?.terminate(); this.worker = null;
      if (this.workerUrl) URL.revokeObjectURL(this.workerUrl);
      this.vid.srcObject = null;
      void this.ctx.close().catch(() => {});
    };
    if (!r || r.state === "inactive") { done(); return Promise.resolve(null); }
    return new Promise((res) => {
      r.onstop = () => { done(); res(this.chunks.length ? new Blob(this.chunks, { type: (this.mime || "video/webm").split(";")[0] }) : null); };
      r.stop();
    });
  }
}
