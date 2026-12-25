/**
 * The Build Replay's sounds, synthesised: a soft rising swell when it starts,
 * a bright pluck as each chapter lands (climbing the scale through the
 * replay), and a chord at the end. The player started it, so it always plays
 * (see calmSounds in src/lib/worldSound.ts). No files, no voices.
 */

export interface ReplayAudio {
  play(kind: "pop" | "chapter" | "start" | "end", strength: number): void;
  dispose(): void;
}

const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

export function createReplayAudio(): ReplayAudio {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  const wake = () => {
    if (ctx || typeof window === "undefined") return ctx;
    const AC = (window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) as typeof AudioContext | undefined;
    if (!AC) return null;
    try {
      ctx = new AC();
    } catch {
      return null;
    }
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    return ctx;
  };
  const tone = (freq: number, at: number, len: number, peak: number, type: OscillatorType = "triangle", bend = 1) => {
    if (!ctx || !master) return;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (bend !== 1) o.frequency.exponentialRampToValueAtTime(freq * bend, at + len * 0.6);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g).connect(master);
    o.start(at);
    o.stop(at + len + 0.05);
  };
  return {
    play(kind, strength) {
      const c = wake();
      if (!c) return;
      if (c.state === "suspended") void c.resume();
      const now = c.currentTime + 0.01;
      if (kind === "start") {
        tone(110, now, 2.4, 0.12, "sine", 2);
        tone(165, now + 0.2, 2.2, 0.08, "sine", 2);
      } else if (kind === "chapter") {
        const step = SCALE[Math.min(SCALE.length - 1, Math.round(strength * (SCALE.length - 1)))];
        const f = 392 * Math.pow(2, step / 12);
        tone(f, now, 0.5, 0.14, "triangle", 1.01);
        tone(f * 2, now, 0.25, 0.05, "sine");
        tone(70, now, 0.35, 0.12, "sine", 0.5);
      } else if (kind === "pop") {
        tone(600 + strength * 400, now, 0.12, 0.05, "sine", 1.8);
      } else {
        for (const [i, s] of [0, 4, 7, 12].entries()) tone(262 * Math.pow(2, s / 12), now + i * 0.06, 2.6, 0.08, "triangle");
      }
    },
    dispose() {
      void ctx?.close();
      ctx = null;
    },
  };
}
