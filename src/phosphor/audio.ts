/**
 * The console's sound chip: square waves and noise, nothing else.
 *
 * Two voices are enough for the period and keep it from turning to mush:
 * a new beep takes over the oldest voice. Noise is one shared buffer of
 * white noise played through a low-pass for thuds and a high-pass for hiss.
 */
import type { Sfx } from "./core";

export class Chip {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private muted = false;
  private voices: Array<{ stop: (t: number) => void; at: number }> = [];

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.out = this.ctx.createGain();
      this.out.gain.value = this.muted ? 0 : 0.18;
      this.out.connect(this.ctx.destination);
      const n = this.ctx.sampleRate;
      this.noiseBuf = this.ctx.createBuffer(1, n, n);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    } catch {
      this.ctx = null;
    }
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.out && this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 0.18, this.ctx.currentTime, 0.02);
  }

  play(s: Sfx) {
    const ctx = this.ctx;
    const out = this.out;
    if (!ctx || !out || this.muted || ctx.state !== "running") return;
    const t = ctx.currentTime;
    // Two voices: the oldest one gives way.
    if (this.voices.length >= 2) {
      const old = this.voices.shift()!;
      old.stop(t);
    }
    const g = ctx.createGain();
    g.connect(out);
    const v = s.v ?? 0.6;
    g.gain.setValueAtTime(v, t);
    g.gain.setValueAtTime(v, t + s.d * 0.7);
    g.gain.linearRampToValueAtTime(0, t + s.d);
    let node: AudioScheduledSourceNode;
    if (s.k === "beep") {
      const o = ctx.createOscillator();
      o.type = s.wave ?? "square";
      o.frequency.setValueAtTime(s.f, t);
      if (s.to) o.frequency.exponentialRampToValueAtTime(Math.max(20, s.to), t + s.d);
      o.connect(g);
      node = o;
    } else {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = s.lo ? "lowpass" : "highpass";
      f.frequency.value = s.lo ? 600 : 2000;
      src.connect(f);
      f.connect(g);
      node = src;
    }
    node.start(t);
    node.stop(t + s.d + 0.02);
    const voice = {
      at: t,
      stop: (when: number) => {
        try {
          g.gain.cancelScheduledValues(when);
          g.gain.setTargetAtTime(0, when, 0.005);
          node.stop(when + 0.03);
        } catch { /* already stopped */ }
      },
    };
    this.voices.push(voice);
    node.onended = () => {
      const i = this.voices.indexOf(voice);
      if (i >= 0) this.voices.splice(i, 1);
      g.disconnect();
    };
  }

  close() {
    try { void this.ctx?.close(); } catch { /* fine */ }
    this.ctx = null;
  }
}
