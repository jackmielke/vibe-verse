/**
 * The Life Star's sounds, all synthesised: a soft room tone that changes with
 * where you are, bells for the sparks, the Life Beam's rise and bloom, the
 * song of lights, and a small silly tune for the button. The room tone plays
 * on its own, so it obeys Calm sounds; everything else you caused.
 */
import { calmSounds } from "@/lib/worldSound";
import type { RoomId } from "./layout";

export type RaidSound = "siren" | "roar" | "thud" | "door" | "pew" | "zip" | "spit" | "clang" | "rattle" | "bloom" | "nap" | "wake" | "ouch" | "boing" | "splat" | "dark" | "win" | "lose";
/** The least seconds between two of the same, so a volley is not a wall of noise. */
const GAP: Partial<Record<RaidSound, number>> = { pew: 0.09, zip: 0.3, spit: 0.07, splat: 0.14, clang: 0.1, bloom: 0.08, rattle: 0.2 };

export interface StarAudio {
  /** Every frame. */
  set(room: RoomId | null, muted: boolean): void;
  bell(step: number, soft?: number): void;
  spark(): void;
  pad(i: number): void;
  oops(): void;
  whoosh(up: boolean, secs: number): void;
  beam(): void;
  blip(): void;
  birth(): void;
  party(secs: number): void;
  drop(): void;
  /** The raid, one sound each. Rate limited here, so callers just call. */
  raid(what: RaidSound): void;
  dispose(): void;
}

const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
const hz = (semi: number) => 261.63 * Math.pow(2, semi / 12);
/** Two notes and a colour for each room. */
const TONE: Record<RoomId, [number, number, number]> = {
  dock: [-24, -17, 380],
  canteen: [-20, -13, 520],
  vent: [-26, -19, 260],
  hall: [-22, -15, 460],
  cradle: [-24, -12, 640],
  grove: [-17, -10, 900],
  archive: [-21, -14, 560],
  zero: [-12, -5, 800],
  unknown: [-29, -17, 300],
  bridge: [-24, -17, 520],
};

export function createStarAudio(): StarAudio {
  let ctx: AudioContext | null = null;
  let master: GainNode;
  let wet: GainNode;
  let noise: AudioBuffer;
  let bed: { g: GainNode; a: OscillatorNode; b: OscillatorNode; f: BiquadFilterNode } | null = null;
  let room: RoomId | null = null;
  let muted = false;
  const lastRaid: Partial<Record<RaidSound, number>> = {};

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
    // A big soft room, made of decaying noise.
    const ir = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 2.4), ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const x = ir.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < x.length; i++) {
        lp += ((Math.random() * 2 - 1) - lp) * 0.35;
        x[i] = lp * Math.pow(1 - i / x.length, 2.6) * 0.5;
      }
    }
    const conv = ctx.createConvolver();
    conv.buffer = ir;
    wet = ctx.createGain();
    wet.gain.value = 0.55;
    wet.connect(conv).connect(master);
    return ctx;
  };
  const out = (g: GainNode, send = 0.5) => {
    g.connect(master);
    if (send > 0) {
      const s = ctx!.createGain();
      s.gain.value = send;
      g.connect(s).connect(wet);
    }
  };
  const note = (f: number, at: number, len: number, vol: number, type: OscillatorType = "sine", bend = 1, send = 0.6) => {
    const c = ctx!;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, at);
    if (bend !== 1) o.frequency.exponentialRampToValueAtTime(f * bend, at + len);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g);
    out(g, send);
    o.start(at);
    o.stop(at + len + 0.05);
  };
  const hiss = (at: number, len: number, vol: number, f0: number, f1: number, q = 1.2) => {
    const c = ctx!;
    const s = c.createBufferSource();
    s.buffer = noise;
    s.loop = true;
    const f = c.createBiquadFilter();
    f.type = "bandpass";
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, at);
    f.frequency.exponentialRampToValueAtTime(f1, at + len);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + len * 0.45);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    s.connect(f).connect(g);
    out(g, 0.4);
    s.start(at);
    s.stop(at + len + 0.05);
  };
  const bellAt = (semi: number, at: number, vol: number) => {
    const f = hz(semi);
    note(f, at, 1.8, vol);
    note(f * 2.01, at, 0.9, vol * 0.35);
    note(f * 5.4, at, 0.25, vol * 0.12);
  };

  return {
    set(r, m) {
      muted = m;
      const want = r !== null && !m && calmSounds() === false ? 0.05 : r !== null && !m ? 0.022 : 0;
      if (!ctx) {
        // Only make sound on arrival once something else has made the context.
        return;
      }
      if (want > 0 && !bed) {
        const f = ctx.createBiquadFilter();
        f.type = "lowpass";
        f.frequency.value = 400;
        const g = ctx.createGain();
        g.gain.value = 0;
        const mk = (type: OscillatorType) => {
          const o = ctx!.createOscillator();
          o.type = type;
          o.connect(f);
          o.start();
          return o;
        };
        const a = mk("triangle"), b = mk("sine");
        f.connect(g);
        out(g, 0.5);
        bed = { g, a, b, f };
        room = null;
      }
      if (!bed) return;
      bed.g.gain.setTargetAtTime(want, ctx.currentTime, 0.9);
      if (r && r !== room) {
        room = r;
        const [x, y, c] = TONE[r];
        bed.a.frequency.setTargetAtTime(hz(x), ctx.currentTime, 0.7);
        bed.b.frequency.setTargetAtTime(hz(y) * 1.002, ctx.currentTime, 0.7);
        bed.f.frequency.setTargetAtTime(c, ctx.currentTime, 0.7);
      }
    },
    bell(step, soft = 0.12) {
      const c = wake();
      if (c) bellAt(SCALE[step % SCALE.length], c.currentTime, soft);
    },
    spark() {
      const c = wake();
      if (!c) return;
      [0, 4, 7, 12, 16].forEach((s, i) => bellAt(s + 5, c.currentTime + i * 0.09, 0.11));
      hiss(c.currentTime, 0.9, 0.03, 1800, 7000);
    },
    pad(i) {
      const c = wake();
      if (c) bellAt([0, 4, 7, 11][i], c.currentTime, 0.16);
    },
    oops() {
      const c = wake();
      if (!c) return;
      note(220, c.currentTime, 0.28, 0.1, "triangle", 0.8);
      note(174, c.currentTime + 0.2, 0.45, 0.1, "triangle", 0.72);
    },
    whoosh(up, secs) {
      const c = wake();
      if (!c) return;
      hiss(c.currentTime, secs, 0.09, up ? 260 : 1500, up ? 1700 : 240, 0.8);
      note(up ? 110 : 330, c.currentTime, secs, 0.045, "sine", up ? 3 : 0.33);
    },
    beam() {
      const c = wake();
      if (!c) return;
      const t = c.currentTime;
      // Charge, then a warm chord that opens rather than a bang.
      note(65, t, 2.6, 0.16, "triangle", 4);
      hiss(t, 2.6, 0.06, 300, 5000);
      for (let i = 0; i < 9; i++) note(hz(SCALE[i % 6] + 12), t + 0.6 + i * 0.22, 0.4, 0.04);
      [-24, -12, -5, 0, 4, 7, 12].forEach((s, i) => note(hz(s), t + 2.6 + i * 0.03, 6, 0.07, i < 2 ? "triangle" : "sine"));
      hiss(t + 2.6, 3, 0.08, 900, 3800, 0.6);
      for (let i = 0; i < 16; i++) bellAt(SCALE[(i * 3) % SCALE.length] + 12, t + 4.3 + i * 0.27, 0.05);
    },
    blip() {
      const c = wake();
      if (!c) return;
      for (let i = 0; i < 4; i++) note(520 + Math.random() * 620, c.currentTime + i * 0.075, 0.09, 0.04, "triangle", 1 + (Math.random() - 0.4) * 0.6, 0.2);
    },
    birth() {
      const c = wake();
      if (!c) return;
      const t = c.currentTime;
      for (let i = 0; i < 6; i++) bellAt([0, 2, 4, 7, 9, 12][i], t + 1 + i * 1.2, 0.13);
      hiss(t + 6.8, 1.8, 0.09, 300, 6000);
      note(55, t + 7, 1.8, 0.14, "triangle", 4);
      [-12, 0, 4, 7, 11, 14, 19].forEach((s, i) => note(hz(s), t + 8.8 + i * 0.06, 6.5, 0.07, i < 1 ? "triangle" : "sine"));
      // Its first word, in its own voice: two notes and a question.
      note(392, t + 11.6, 0.22, 0.09, "triangle", 1.2, 0.3);
      note(523, t + 11.86, 0.4, 0.09, "triangle", 1.12, 0.3);
    },
    party(secs) {
      const c = wake();
      if (!c) return;
      const t = c.currentTime;
      const beat = 0.5;
      for (let i = 0; i * beat < secs; i++) {
        note(120, t + i * beat, 0.22, 0.24, "sine", 0.35, 0.05);
        hiss(t + i * beat + 0.25, 0.07, 0.05, 7000, 9000);
        const root = [-12, -12, -7, -5][Math.floor(i / 4) % 4];
        note(hz(root), t + i * beat + 0.25, 0.2, 0.08, "square", 1, 0.1);
        if (i % 2 === 1) for (const s of [0, 4, 7]) note(hz(root + 12 + s), t + i * beat, 0.16, 0.035, "sawtooth", 1, 0.25);
      }
    },
    drop() {
      const c = wake();
      if (!c) return;
      for (let i = 0; i < 6; i++) note(700 + Math.random() * 700, c.currentTime + i * 0.09, 0.1, 0.06, "sine", 1.7, 0.5);
    },
    raid(what) {
      const c = wake();
      if (!c) return;
      const t = c.currentTime;
      if (t - (lastRaid[what] ?? -9) < (GAP[what] ?? 0)) return;
      lastRaid[what] = t;
      const r = Math.random();
      switch (what) {
        case "siren":
          // Two rising calls, a wooden sort of alarm rather than a shriek.
          for (let i = 0; i < 4; i++) {
            note(330, t + i * 0.8, 0.62, 0.1, "triangle", 1.6, 0.6);
            note(165, t + i * 0.8, 0.62, 0.08, "square", 1.6, 0.2);
          }
          break;
        case "roar":
          hiss(t, 4.4, 0.16, 140, 420, 0.7);
          note(48, t, 4.4, 0.13, "sawtooth", 1.5, 0.3);
          break;
        case "thud":
          note(92, t, 0.5, 0.3, "sine", 0.4, 0.5);
          hiss(t, 0.7, 0.1, 900, 160, 0.7);
          break;
        case "door":
          hiss(t, 1.1, 0.1, 500, 1800, 0.9);
          note(70, t, 1.0, 0.13, "square", 1.35, 0.2);
          [0, 4, 7].forEach((s, i) => bellAt(s + 12, t + 0.85 + i * 0.09, 0.06));
          break;
        case "pew":
          // The least frightening blaster ever built.
          note(1250 + r * 500, t, 0.17, 0.05, "square", 0.22, 0.12);
          break;
        case "zip":
          hiss(t, 0.22, 0.05, 3800, 700, 3);
          break;
        case "spit":
          note(260 + r * 60, t, 0.09, 0.13, "sine", 2.5, 0.12);
          break;
        case "clang":
          note(620 + r * 80, t, 0.35, 0.09, "square", 0.98, 0.3);
          note(1490, t, 0.22, 0.05, "triangle", 0.97, 0.3);
          break;
        case "rattle":
          for (let i = 0; i < 9; i++) note(700 + Math.random() * 900, t + i * 0.045 + Math.random() * 0.02, 0.05, 0.07, "triangle", 0.8, 0.15);
          break;
        case "bloom":
          [0, 4, 7, 12].forEach((s, i) => bellAt(s + 7 + Math.floor(r * 3) * 5, t + i * 0.055, 0.07));
          break;
        case "nap":
          note(720, t, 0.5, 0.06, "sine", 0.4, 0.3);
          note(300, t + 0.55, 0.5, 0.035, "sine", 1.4, 0.3);
          break;
        case "wake":
          note(420, t, 0.12, 0.08, "triangle", 1.5, 0.2);
          note(700, t + 0.13, 0.2, 0.08, "triangle", 1.4, 0.2);
          break;
        case "ouch":
          note(200, t, 0.3, 0.16, "square", 0.5, 0.2);
          break;
        case "boing":
          for (let i = 0; i < 5; i++) note(180 * (1 + i * 0.12), t + i * 0.11, 0.16, 0.14 * (1 - i * 0.15), "sine", i % 2 ? 0.6 : 1.8, 0.3);
          break;
        case "splat":
          hiss(t, 0.09, 0.05, 1600, 500, 1);
          break;
        case "dark":
          note(300, t, 1.4, 0.1, "sawtooth", 0.12, 0.3);
          break;
        case "win":
          [0, 4, 7, 12, 7, 12, 16].forEach((s, i) => note(hz(s), t + i * 0.13, i === 6 ? 1.6 : 0.2, 0.12, "triangle", 1, 0.5));
          break;
        case "lose":
          [7, 6, 5, 4].forEach((s, i) => note(hz(s - 12), t + i * 0.34, i === 3 ? 1.5 : 0.3, 0.12, "sawtooth", i === 3 ? 0.9 : 1, 0.3));
          break;
      }
    },
    dispose() {
      void ctx?.close().catch(() => {});
      ctx = null;
      bed = null;
    },
  };
}
