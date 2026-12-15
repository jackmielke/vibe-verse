/**
 * Vibe Park's ride sounds, all synthesised and only while you ride: the lift's
 * chain dogs clacking, the wind and the wheels' roar rising with speed, and a
 * clunk when the drop tower lets go. No music (the park is left to the
 * soundtrack's silence on purpose) and no voices.
 */

export interface ParkAudio {
  /** Called every frame while riding: speed in m/s, on a chain lift, and how loud (0 when not riding). */
  ride(speed: number, lift: boolean, level: number): void;
  clunk(): void;
  setMuted(m: boolean): void;
  dispose(): void;
}

export function createParkAudio(): ParkAudio {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let wind: GainNode | null = null;
  let windF: BiquadFilterNode | null = null;
  let roar: GainNode | null = null;
  let noise: AudioBuffer | null = null;
  let muted = false;
  let level = 0;
  let nextClack = 0;
  let quiet = 0;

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
    master.gain.value = muted ? 0 : 0.9;
    master.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    let b = 0;
    for (let i = 0; i < d.length; i++) {
      // Slightly pink, so the wind is not a hiss.
      b = 0.97 * b + 0.03 * (Math.random() * 2 - 1);
      d[i] = (Math.random() * 2 - 1) * 0.5 + b * 4;
    }
    const loop = (filterType: BiquadFilterType, freq: number, q: number) => {
      const src = ctx!.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      const f = ctx!.createBiquadFilter();
      f.type = filterType;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx!.createGain();
      g.gain.value = 0;
      src.connect(f).connect(g).connect(master!);
      src.start();
      return { g, f };
    };
    const w = loop("bandpass", 700, 0.6);
    wind = w.g;
    windF = w.f;
    roar = loop("lowpass", 160, 0.9).g;
  };

  const clack = (t: number, vol: number) => {
    if (!ctx || !master || !noise) return;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = 1800;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.05);
    src.connect(f).connect(g).connect(master);
    src.start(t, Math.random() * 1.5, 0.07);
  };

  return {
    ride(speed, lift, lv) {
      if (lv <= 0 && !ctx) return;
      start();
      if (!ctx || !wind || !roar || !windF) return;
      if (ctx.state === "suspended" && lv > 0) void ctx.resume();
      level = lv;
      const now = ctx.currentTime;
      const s = Math.min(1, speed / 30);
      wind.gain.setTargetAtTime(level * (0.03 + 0.5 * s * s), now, 0.12);
      windF.frequency.setTargetAtTime(500 + 1400 * s, now, 0.2);
      roar.gain.setTargetAtTime(level * (lift ? 0.12 : 0.05 + 0.4 * s), now, 0.1);
      if (lift && level > 0) {
        if (nextClack < now) nextClack = now;
        while (nextClack < now + 0.2) {
          clack(nextClack, 0.32 * level);
          nextClack += 0.19;
        }
      }
      if (level <= 0) {
        quiet += 1;
        if (quiet > 240 && ctx.state === "running") void ctx.suspend();
      } else quiet = 0;
    },
    clunk() {
      start();
      if (!ctx || !master) return;
      const t = ctx.currentTime;
      const o = ctx.createOscillator();
      o.type = "square";
      o.frequency.setValueAtTime(90, t);
      o.frequency.exponentialRampToValueAtTime(40, t + 0.25);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.35, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      o.connect(g).connect(master);
      o.start(t);
      o.stop(t + 0.32);
    },
    setMuted(m) {
      muted = m;
      if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.05);
    },
    dispose() {
      void ctx?.close();
      ctx = null;
    },
  };
}
