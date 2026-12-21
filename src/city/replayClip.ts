/**
 * Replay: keep the last half minute of play, and only keep it if you ask
 * (Kai, Dec 20 2026: "record it all the time, then if something cool happens
 * you can save it").
 *
 * A WebM can only start on a keyframe with its header, so a single recorder
 * cannot hand back "the last 30 seconds" of a long take. Instead two
 * recorders run SEG seconds each, half a segment apart, and restart as they
 * finish. Saving stops whichever started first, which always holds between
 * SEG/2 and SEG seconds of play, and starts it again straight away.
 *
 * Off unless the player turns it on (two encoders cost frames on a phone).
 * Sound is what every game AudioContext plays, through audioSafety's taps,
 * mixed in one small context made for the purpose.
 */
import { tapAudioStreams, trustAudioContext, untapAudio } from "@/lib/audioSafety";

export const SEG = 40;
const FPS = 30;

export interface SavedClip {
  url: string;
  blob: Blob;
  seconds: number;
  name: string;
  type: string;
}

interface Lane {
  rec: MediaRecorder | null;
  chunks: Blob[];
  startedAt: number;
  timer: ReturnType<typeof setTimeout> | null;
}

function pickMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const types = ["video/webm;codecs=vp8,opus", "video/webm;codecs=vp8", "video/webm", "video/mp4;codecs=avc1,mp4a", "video/mp4"];
  return types.find((t) => { try { return MediaRecorder.isTypeSupported(t); } catch { return false; } }) ?? "";
}

export function replaySupported(canvas: HTMLCanvasElement | null): boolean {
  return !!canvas && typeof canvas.captureStream === "function" && !!pickMime();
}

export class ReplayBuffer {
  private stream: MediaStream | null = null;
  private mixCtx: AudioContext | null = null;
  private mixDest: MediaStreamAudioDestinationNode | null = null;
  private mixed = new Set<MediaStream>();
  private audioTimer: ReturnType<typeof setInterval> | null = null;
  private lanes: Lane[] = [];
  private stagger: ReturnType<typeof setTimeout> | null = null;
  private readonly mime = pickMime();
  armedAt = 0;

  constructor(private canvas: HTMLCanvasElement) {}

  get armed(): boolean { return !!this.stream; }

  /** Seconds a save right now would hold. */
  available(): number {
    const now = performance.now();
    const ages = this.lanes.filter((l) => l.rec).map((l) => (now - l.startedAt) / 1000);
    return ages.length ? Math.min(SEG, Math.max(...ages)) : 0;
  }

  arm(): boolean {
    if (this.stream || !this.mime) return !!this.stream;
    try {
      const video = this.canvas.captureStream(FPS);
      const tracks: MediaStreamTrack[] = [...video.getVideoTracks()];
      try {
        const ctx = new AudioContext();
        trustAudioContext(ctx);
        this.mixCtx = ctx;
        this.mixDest = ctx.createMediaStreamDestination();
        tracks.push(...this.mixDest.stream.getAudioTracks());
        this.mixAudio();
        // games open their AudioContexts late (the first click, a ride), so
        // keep picking up new ones while armed
        this.audioTimer = setInterval(() => this.mixAudio(), 2000);
      } catch {
        /* video only */
      }
      this.stream = new MediaStream(tracks);
    } catch {
      this.disarm();
      return false;
    }
    this.armedAt = performance.now();
    this.lanes = [this.newLane(), this.newLane()];
    this.startLane(this.lanes[0]);
    this.stagger = setTimeout(() => { if (this.lanes[1]) this.startLane(this.lanes[1]); }, (SEG / 2) * 1000);
    return true;
  }

  disarm(): void {
    if (this.stagger) clearTimeout(this.stagger);
    this.stagger = null;
    for (const l of this.lanes) this.stopLane(l, false);
    this.lanes = [];
    if (this.audioTimer) clearInterval(this.audioTimer);
    this.audioTimer = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    try { void this.mixCtx?.close(); } catch { /* closing */ }
    this.mixCtx = null;
    this.mixDest = null;
    this.mixed.clear();
    untapAudio();
  }

  /** Stop the oldest lane and hand back what it holds; it starts again at once. */
  async save(): Promise<SavedClip | null> {
    const live = this.lanes.filter((l) => l.rec);
    if (!live.length) return null;
    const lane = live.reduce((a, b) => (a.startedAt <= b.startedAt ? a : b));
    const seconds = Math.round((performance.now() - lane.startedAt) / 1000);
    const blob = await this.stopLane(lane, true);
    if (this.stream) this.startLane(lane);
    if (!blob || blob.size < 2000) return null;
    const type = this.mime.split(";")[0];
    const ext = type.includes("mp4") ? "mp4" : "webm";
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const name = `vibe-city-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.${ext}`;
    return { url: URL.createObjectURL(blob), blob, seconds, name, type };
  }

  private mixAudio(): void {
    const ctx = this.mixCtx;
    const dest = this.mixDest;
    if (!ctx || !dest) return;
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    for (const s of tapAudioStreams()) {
      if (this.mixed.has(s)) continue;
      try {
        ctx.createMediaStreamSource(s).connect(dest);
        this.mixed.add(s);
      } catch { /* skip */ }
    }
  }

  private newLane(): Lane {
    return { rec: null, chunks: [], startedAt: 0, timer: null };
  }

  private startLane(l: Lane): void {
    if (!this.stream) return;
    try {
      const rec = new MediaRecorder(this.stream, { mimeType: this.mime, videoBitsPerSecond: 2_500_000 });
      l.chunks = [];
      rec.ondataavailable = (e) => { if (e.data.size) l.chunks.push(e.data); };
      rec.start(1000);
      l.rec = rec;
      l.startedAt = performance.now();
      l.timer = setTimeout(() => { void this.stopLane(l, false).then(() => this.startLane(l)); }, SEG * 1000);
    } catch {
      l.rec = null;
    }
  }

  private stopLane(l: Lane, keep: boolean): Promise<Blob | null> {
    if (l.timer) clearTimeout(l.timer);
    l.timer = null;
    const rec = l.rec;
    l.rec = null;
    if (!rec || rec.state === "inactive") return Promise.resolve(null);
    return new Promise((resolve) => {
      rec.onstop = () => {
        const blob = keep ? new Blob(l.chunks, { type: this.mime.split(";")[0] }) : null;
        l.chunks = [];
        resolve(blob);
      };
      try { rec.stop(); } catch { resolve(null); }
    });
  }
}
