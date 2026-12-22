/**
 * Planet Blueprint's sounds, all synthesised: a drawer, a vine, a splash, the
 * stairs that sing, a small tune when something goes home, and the tree.
 * Wind and water play on their own, so they wait for Calm sounds to be off
 * (then very softly) except on the slide, which you asked for.
 */
import { calmSounds } from "@/lib/worldSound";

export interface BlueprintAudio {
  set(o: { water: number; wind: number; muted: boolean; riding: boolean }): void;
  drawer(): void;
  home(): void;
  step(n: number): void;
  lotus(n: number): void;
  whoosh(up: boolean, secs: number): void;
  splash(): void;
  blip(): void;
  no(): void;
  bloom(): void;
  dispose(): void;
}

const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
const hz = (semi: number) => 261.63 * Math.pow(2, semi / 12);

export function createBlueprintAudio(): BlueprintAudio {
  let ctx: AudioContext | null = null;
  let master: GainNode, wet: GainNode, noise: AudioBuffer;
  let water: GainNode | null = null, wind: GainNode | null = null;
  let muted = false;

  const wake = (): AudioContext | null => {
    if (muted || typeof window === "undefined") return null;
    if (ctx) {
      if (ctx.state === "suspended") void ctx.resume().catch(() => {});
      return ctx;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
    } catch {
      return null;
    }
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const ir = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 1.8), ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const x = ir.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < x.length; i++) {
        lp += (Math.random() * 2 - 1 - lp) * 0.4;
        x[i] = lp * Math.pow(1 - i / x.length, 2.8) * 0.5;
      }
    }
    const conv = ctx.createConvolver();
    conv.buffer = ir;
    wet = ctx.createGain();
    wet.gain.value = 0.5;
    wet.connect(conv).connect(master);
    return ctx;
  };
  const out = (g: GainNode, send: number) => {
    g.connect(master);
    const s = ctx!.createGain();
    s.gain.value = send;
    g.connect(s).connect(wet);
  };
  const note = (f: number, at: number, len: number, vol: number, type: OscillatorType = "sine", bend = 1, send = 0.5) => {
    const o = ctx!.createOscillator(), g = ctx!.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, at);
    if (bend !== 1) o.frequency.exponentialRampToValueAtTime(f * bend, at + len);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g);
    out(g, send);
    o.start(at);
    o.stop(at + len + 0.05);
  };
  const hiss = (at: number, len: number, vol: number, f0: number, f1: number, q = 1, peak = 0.4) => {
    const s = ctx!.createBufferSource(), f = ctx!.createBiquadFilter(), g = ctx!.createGain();
    s.buffer = noise;
    s.loop = true;
    f.type = "bandpass";
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, at);
    f.frequency.exponentialRampToValueAtTime(f1, at + len);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + len * peak);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    s.connect(f).connect(g);
    out(g, 0.35);
    s.start(at);
    s.stop(at + len + 0.05);
  };
  /** A wooden bar, struck. */
  const bar = (semi: number, at: number, vol: number) => {
    const f = hz(semi);
    note(f, at, 0.9, vol, "sine");
    note(f * 3.93, at, 0.12, vol * 0.4, "sine");
    note(f * 2, at, 0.3, vol * 0.2, "triangle");
  };
  const bed = (freq: number, q: number) => {
    const s = ctx!.createBufferSource(), f = ctx!.createBiquadFilter(), g = ctx!.createGain();
    s.buffer = noise;
    s.loop = true;
    f.type = "bandpass";
    f.frequency.value = freq;
    f.Q.value = q;
    g.gain.value = 0;
    s.connect(f).connect(g).connect(master);
    s.start();
    return g;
  };

  return {
    set(o) {
      muted = o.muted;
      if (!ctx) return;
      water ??= bed(900, 0.5);
      wind ??= bed(320, 0.8);
      const loud = o.muted ? 0 : o.riding ? 1 : calmSounds() ? 0 : 0.35;
      water.gain.setTargetAtTime(0.09 * o.water * loud, ctx.currentTime, 0.4);
      wind.gain.setTargetAtTime(0.1 * o.wind * loud, ctx.currentTime, 0.5);
    },
    drawer() {
      const c = wake();
      if (!c) return;
      const t = c.currentTime;
      hiss(t, 0.5, 0.1, 240, 700, 1.4, 0.7);
      note(96, t + 0.44, 0.16, 0.2, "triangle", 0.6, 0.4);
      for (let i = 0; i < 3; i++) hiss(t + 0.55 + i * 0.07, 0.09, 0.04, 3200, 5200, 0.8);
      bar(7, t + 0.62, 0.09);
      bar(12, t + 0.76, 0.09);
    },
    home() {
      const c = wake();
      if (!c) return;
      const t = c.currentTime;
      [0, 4, 7, 12, 9, 12, 16].forEach((s, i) => bar(s, t + i * 0.13, 0.13));
      [-12, 0, 7].forEach((s) => note(hz(s), t + 0.8, 2.2, 0.05, "triangle"));
    },
    step(n) {
      const c = wake();
      if (c) bar(SCALE[((n % 16) + 16) % 16 > 10 ? 20 - (((n % 16) + 16) % 16) : ((n % 16) + 16) % 16], c.currentTime, 0.1);
    },
    lotus(n) {
      const c = wake();
      if (!c) return;
      const s = SCALE[n % SCALE.length] + 12;
      note(hz(s), c.currentTime, 1, 0.09);
      note(hz(s) * 2.01, c.currentTime, 0.5, 0.03);
    },
    whoosh(up, secs) {
      const c = wake();
      if (!c) return;
      hiss(c.currentTime, secs, 0.07, up ? 260 : 1100, up ? 1100 : 260, 0.8);
      for (let i = 0; i < 5; i++) hiss(c.currentTime + (i * secs) / 5, 0.2, 0.03, 2600, 1800, 2);
    },
    splash() {
      const c = wake();
      if (!c) return;
      hiss(c.currentTime, 1.3, 0.26, 1500, 380, 0.5, 0.05);
      for (let i = 0; i < 7; i++) note(500 + Math.random() * 600, c.currentTime + 0.35 + Math.random() * 0.7, 0.1, 0.03, "sine", 1.7);
    },
    blip() {
      const c = wake();
      if (!c) return;
      for (let i = 0; i < 4; i++) note(420 + Math.random() * 480, c.currentTime + i * 0.08, 0.09, 0.04, "triangle", 1 + (Math.random() - 0.4) * 0.5, 0.2);
    },
    no() {
      const c = wake();
      if (!c) return;
      note(110, c.currentTime, 0.12, 0.14, "triangle", 0.8);
      note(104, c.currentTime + 0.14, 0.14, 0.14, "triangle", 0.8);
    },
    bloom() {
      const c = wake();
      if (!c) return;
      const t = c.currentTime;
      hiss(t, 3.6, 0.06, 500, 3600, 0.6);
      [-24, -12, -5, 0, 4, 7, 11, 14].forEach((s, i) => note(hz(s), t + i * 0.22, 7 - i * 0.3, 0.06, i < 2 ? "triangle" : "sine"));
      for (let i = 0; i < 22; i++) bar(SCALE[(i * 4) % SCALE.length] + 12, t + 1.6 + i * 0.17, 0.045);
    },
    dispose() {
      void ctx?.close().catch(() => {});
      ctx = null;
      water = wind = null;
    },
  };
}
