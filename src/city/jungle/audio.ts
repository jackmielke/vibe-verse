/**
 * The Glass Jungle's sounds, synthesised: a little marimba and a bird trill
 * when you log an animal (you caused it, so it always plays), and the falls
 * and the odd far-off call, which play on their own and so wait for Calm
 * sounds to be off.
 */
import { calmSounds } from "@/lib/worldSound";

export interface JungleAudio {
  set(o: { falls: number; inside: boolean; muted: boolean }): void;
  spotted(n: number): void;
  all(): void;
  dispose(): void;
}

const hz = (semi: number) => 392 * Math.pow(2, semi / 12);

export function createJungleAudio(): JungleAudio {
  let ctx: AudioContext | null = null;
  let master: GainNode;
  let noise: AudioBuffer;
  let falls: GainNode | null = null;
  let muted = false;
  let nextCall = 0;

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
    master.gain.value = 0.45;
    master.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  };
  const note = (f: number, at: number, len: number, vol: number, type: OscillatorType = "sine", bend = 1) => {
    const o = ctx!.createOscillator(), g = ctx!.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, at);
    if (bend !== 1) o.frequency.exponentialRampToValueAtTime(f * bend, at + len);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g).connect(master);
    o.start(at);
    o.stop(at + len + 0.05);
  };
  const bar = (semi: number, at: number, vol: number) => {
    note(hz(semi), at, 0.7, vol);
    note(hz(semi) * 3.93, at, 0.1, vol * 0.35);
  };
  const trill = (at: number, base: number, vol: number) => {
    for (let i = 0; i < 6; i++) note(base * (1 + (i % 2) * 0.18), at + i * 0.055, 0.07, vol, "sine", 1.25);
  };

  return {
    set(o) {
      muted = o.muted;
      if (!ctx) return;
      if (!falls) {
        const s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
        falls = ctx.createGain();
        s.buffer = noise;
        s.loop = true;
        f.type = "lowpass";
        f.frequency.value = 1400;
        falls.gain.value = 0;
        s.connect(f).connect(falls).connect(master);
        s.start();
      }
      const loud = o.muted || calmSounds() ? 0 : 0.4;
      falls.gain.setTargetAtTime(0.12 * o.falls * loud, ctx.currentTime, 0.5);
      // Now and then a bird, somewhere in the canopy.
      if (o.inside && loud > 0 && ctx.currentTime > nextCall) {
        nextCall = ctx.currentTime + 6 + Math.random() * 10;
        trill(ctx.currentTime, 1800 + Math.random() * 1400, 0.025);
      }
    },
    spotted(n) {
      const c = wake();
      if (!c) return;
      const t = c.currentTime;
      [0, 4, 7, 12].forEach((s, i) => bar(s + (n % 3) * 2, t + i * 0.09, 0.1));
      trill(t + 0.4, 2400, 0.05);
    },
    all() {
      const c = wake();
      if (!c) return;
      const t = c.currentTime;
      [0, 4, 7, 12, 16, 19, 24].forEach((s, i) => bar(s, t + i * 0.11, 0.12));
      [-12, -5, 0].forEach((s) => note(hz(s), t + 0.8, 2.4, 0.05, "triangle"));
    },
    dispose() {
      void ctx?.close().catch(() => {});
      ctx = null;
      falls = null;
    },
  };
}
