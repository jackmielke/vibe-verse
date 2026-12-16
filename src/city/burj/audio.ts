/**
 * Burj Vibe's sounds, all synthesised: wind rising with speed on the Sky
 * Jump, the canopy's whump when it fills, the elevator's hum, and the
 * fountains' hiss near the lake while a show runs. No music, no voices.
 */

export interface BurjAudio {
  /** Every frame: wind 0..1, elevator hum 0..1, fountain hiss 0..1. */
  set(wind: number, hum: number, hiss: number): void;
  whump(): void;
  splash(): void;
  setMuted(m: boolean): void;
  /** Make the context (from a key or a tap). */
  wake(): void;
  dispose(): void;
}

export function createBurjAudio(): BurjAudio {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let noise: AudioBuffer | null = null;
  let windG: GainNode | null = null;
  let windF: BiquadFilterNode | null = null;
  let humG: GainNode | null = null;
  let hissG: GainNode | null = null;
  let muted = false;

  const start = () => {
    if (ctx || typeof window === "undefined") return;
    const AC = (window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext) as typeof AudioContext | undefined;
    if (!AC) return;
    try {
      ctx = new AC();
    } catch {
      ctx = null;
      return;
    }
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.8;
    master.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    let b = 0;
    for (let i = 0; i < d.length; i++) {
      b = 0.97 * b + 0.03 * (Math.random() * 2 - 1);
      d[i] = (Math.random() * 2 - 1) * 0.45 + b * 4;
    }
    const loop = (type: BiquadFilterType, freq: number, q: number) => {
      const src = ctx!.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      const f = ctx!.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx!.createGain();
      g.gain.value = 0;
      src.connect(f).connect(g).connect(master!);
      src.start();
      return { f, g };
    };
    const w = loop("bandpass", 500, 0.7);
    windG = w.g;
    windF = w.f;
    hissG = loop("highpass", 2400, 0.5).g;
    // The elevator: a low two-tone hum.
    humG = ctx.createGain();
    humG.gain.value = 0;
    humG.connect(master);
    for (const hz of [96, 144.5]) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = hz;
      const g = ctx.createGain();
      g.gain.value = hz < 100 ? 0.6 : 0.25;
      o.connect(g).connect(humG);
      o.start();
    }
  };

  const ramp = (g: GainNode | null, v: number) => {
    if (!g || !ctx) return;
    g.gain.setTargetAtTime(v, ctx.currentTime, 0.12);
  };

  const burst = (freq: number, len: number, vol: number, type: BiquadFilterType) => {
    if (!ctx || !master || !noise) return;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    src.connect(f).connect(g).connect(master);
    src.start(t, Math.random());
    src.stop(t + len + 0.05);
  };

  return {
    set(wind, hum, hiss) {
      if (!ctx) {
        if (wind + hum + hiss > 0.01) start();
        if (!ctx) return;
      }
      ramp(windG, Math.min(0.7, wind * 0.7));
      if (windF && ctx) windF.frequency.setTargetAtTime(300 + wind * 1400, ctx.currentTime, 0.2);
      ramp(humG, hum * 0.12);
      ramp(hissG, hiss * 0.16);
    },
    whump() {
      start();
      burst(160, 0.5, 0.9, "lowpass");
    },
    splash() {
      start();
      burst(1800, 0.9, 0.6, "bandpass");
    },
    setMuted(m) {
      muted = m;
      if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.1);
    },
    wake() {
      start();
      if (ctx && ctx.state === "suspended") void ctx.resume();
    },
    dispose() {
      try {
        void ctx?.close();
      } catch {
        // gone already
      }
      ctx = null;
    },
  };
}
