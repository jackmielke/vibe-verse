/**
 * VOLT VOLLEY: sound. All synthesised, nothing to fetch. The context is made
 * on the first tap, the only moment a browser allows it.
 */
import type { GameEvent } from "./game";

export class VolleyAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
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
      this.master.gain.value = this.muted ? 0 : 0.45;
      this.master.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
    }
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.45, this.ctx.currentTime, 0.02);
  }

  close() {
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.master = null;
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.muted) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  play(e: GameEvent) {
    switch (e.type) {
      case "hit": {
        // Each hit of a rally climbs a step of a minor pentatonic.
        const steps = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24];
        const n = steps[Math.min(steps.length - 1, e.rally - 1)];
        const f = (e.side === 0 ? 330 : 294) * Math.pow(2, n / 12);
        this.tone("square", f, f * 0.98, 0.09, 0.28);
        this.tone("sine", f * 2, f * 2, 0.06, 0.12);
        break;
      }
      case "wall":
        this.tone("triangle", 180, 150, 0.06, 0.25);
        break;
      case "serve":
        this.tone("sine", 520, 880, 0.12, 0.15);
        break;
      case "overdrive":
        this.tone("sawtooth", 220, 880, 0.45, 0.16);
        this.tone("square", 440, 1760, 0.4, 0.08, 0.05);
        break;
      case "point":
        this.tone("sawtooth", 660, 110, 0.5, 0.2);
        break;
      case "win":
        [523, 659, 784, 1047].forEach((f, i) => this.tone("square", f, f, 0.16, 0.2, 0.55 + i * 0.12));
        break;
    }
  }
}
