/**
 * THAT'S A THING: sound. All synthesised, nothing to fetch. The context is
 * made on the first tap, the only moment a browser allows it.
 */
import type { GameEvent } from "./game";

export class ThingAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private last = new Map<string, number>();
  muted = false;

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.4;
      this.master.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
    }
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.4, this.ctx.currentTime, 0.02);
  }

  close() {
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.master = null;
  }

  /** At most one of a kind every `gap` seconds, so a crowd does not roar. */
  private ok(key: string, gap: number) {
    const now = this.ctx?.currentTime ?? 0;
    if (now - (this.last.get(key) ?? -9) < gap) return false;
    this.last.set(key, now);
    return true;
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol: number, freq: number) {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const n = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(this.master);
    src.start();
  }

  click() {
    this.tone("triangle", 660, 990, 0.08, 0.12);
  }

  play(events: GameEvent[]) {
    if (!this.ctx) return;
    for (const e of events) {
      switch (e.k) {
        case "freeze":
          // An icy chime, falling.
          this.tone("sine", 1760, 1320, 0.35, 0.12);
          this.tone("triangle", 2640, 1980, 0.3, 0.06, 0.05);
          break;
        case "spawn":
          if (e.side === "good") {
            const f = e.kind === "sunny" ? 660 : e.kind === "fluff" ? 440 : 520;
            this.tone("triangle", f, f * 1.5, 0.12, 0.14);
            this.tone("sine", f * 1.5, f * 2, 0.1, 0.08, 0.06);
          } else if (this.ok("bspawn", 0.4)) {
            this.tone("sawtooth", 160, 110, 0.18, 0.05);
          }
          break;
        case "hit":
          if (e.kind === "boombox" || e.kind === "chill" || e.kind === "bubbles") {
            if (this.ok("boom", 0.2)) {
              this.tone("sine", 120, 50, 0.3, 0.3);
              this.tone("square", 880, 660, 0.12, 0.05, 0.02);
            }
          } else if (e.kind === "golem" || e.kind === "rex" || e.kind === "king" || e.kind === "hugs") {
            if (this.ok("stomp", 0.2)) {
              this.tone("sine", 90, 40, 0.35, 0.35);
              this.noise(0.25, 0.15, 500);
            }
          } else if (this.ok(`hit${e.side}`, 0.09)) {
            if (e.side === "good") this.tone("square", 520 + Math.random() * 200, 300, 0.06, 0.05);
            else this.tone("square", 220 + Math.random() * 60, 140, 0.07, 0.05);
          }
          break;
        case "pop":
          if (e.side === "bad") {
            if (this.ok("pop", 0.06)) {
              this.tone("sine", 500, 1400, 0.12, 0.14);
              this.tone("triangle", 1200, 1800, 0.1, 0.06, 0.05);
            }
          } else if (this.ok("gpop", 0.1)) {
            this.tone("triangle", 400, 150, 0.25, 0.1);
          }
          break;
        case "knock":
          if (this.ok("knock", 0.12)) this.tone("sine", 300, 180, 0.1, 0.06);
          break;
        case "base":
          if (this.ok(`base${e.side}`, 0.25)) this.noise(0.18, e.side === "good" ? 0.25 : 0.15, 800);
          break;
        case "blast":
          this.tone("sawtooth", 200, 1200, 0.5, 0.12);
          [523, 659, 784, 1047].forEach((f, i) => this.tone("triangle", f, f, 0.25, 0.1, 0.08 * i));
          this.noise(0.6, 0.2, 2000);
          break;
        case "jar":
          [660, 880, 1320].forEach((f, i) => this.tone("sine", f, f, 0.15, 0.1, 0.07 * i));
          break;
        case "rise":
          if (this.ok("rise", 0.15)) [0, 0.05, 0.1, 0.15].forEach((d, i) => this.tone("square", 900 - i * 90, 700 - i * 90, 0.04, 0.05, d));
          break;
        case "rush":
          [220, 207, 196, 185].forEach((f, i) => this.tone("sawtooth", f, f * 0.98, 0.3, 0.07, 0.25 * i));
          break;
        case "over":
          if (e.won) [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone("triangle", f, f, 0.3, 0.12, 0.12 * i));
          else [392, 349, 311, 262].forEach((f, i) => this.tone("triangle", f, f * 0.97, 0.4, 0.1, 0.25 * i));
          break;
      }
    }
  }
}
