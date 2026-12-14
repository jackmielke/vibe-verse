/**
 * Snowline: sound, all synthesised. Wind that rises with speed, the hiss of
 * a carve, the scrape of a skid, a thump on landing, a ding through a gate
 * and a crowd at the finish. One shared noise buffer, no files.
 */

export interface SkiAudio {
  /** Every frame: speed m/s, carve 0..1, skid m/s, grounded. */
  tick(speed: number, carve: number, skid: number, grounded: boolean): void;
  thump(hard: number): void;
  ding(good: boolean): void;
  cheer(): void;
  whoosh(): void;
  setMuted(m: boolean): void;
  resume(): void;
  dispose(): void;
}

export function makeAudio(): SkiAudio {
  const AC = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
  if (!AC) {
    const nop = () => { /* no audio */ };
    return { tick: nop, thump: nop, ding: nop, cheer: nop, whoosh: nop, setMuted: nop, resume: nop, dispose: nop };
  }
  const ctx = new AC();
  const master = ctx.createGain();
  master.gain.value = 0.55;
  master.connect(ctx.destination);

  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  // Brownish noise: softer than white, reads as air and snow.
  let lastN = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    lastN = (lastN + 0.06 * w) / 1.06;
    d[i] = lastN * 3.2 + w * 0.25;
  }
  const loop = (filterType: BiquadFilterType, freq: number, q: number) => {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g).connect(master);
    src.start();
    return { src, f, g };
  };
  const wind = loop("bandpass", 500, 0.6);
  const carve = loop("highpass", 2400, 0.7);
  const scrape = loop("bandpass", 1300, 1.2);

  const set = (p: AudioParam, v: number, tc = 0.08) => p.setTargetAtTime(v, ctx.currentTime, tc);

  const burst = (dur: number, freq: number, type: BiquadFilterType, gain: number) => {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 1;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + Math.min(0.03, dur / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  };
  const tone = (freq: number, dur: number, gain: number, at = 0) => {
    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.value = freq;
    const g = ctx.createGain();
    const t = ctx.currentTime + at;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + dur + 0.05);
  };

  let muted = false;
  return {
    tick(speed, carveAmt, skid, grounded) {
      const v = Math.min(1, speed / 35);
      set(wind.g.gain, 0.05 + v * v * 0.5);
      set(wind.f.frequency, 380 + v * 900);
      set(carve.g.gain, grounded ? Math.min(0.35, carveAmt * v * 0.6) : 0);
      set(scrape.g.gain, grounded ? Math.min(0.45, skid * 0.05) : 0, 0.05);
      set(scrape.f.frequency, 900 + Math.min(1, skid / 10) * 1400);
    },
    thump(hard) {
      burst(0.25 + hard * 0.02, 180, "lowpass", Math.min(1, 0.25 + hard * 0.05));
      burst(0.35, 1800, "bandpass", Math.min(0.5, 0.1 + hard * 0.03));
    },
    ding(good) {
      if (good) { tone(1320, 0.18, 0.18); tone(1760, 0.22, 0.12, 0.05); }
      else { tone(220, 0.3, 0.2); tone(196, 0.35, 0.18, 0.08); }
    },
    cheer() {
      burst(2.2, 1100, "bandpass", 0.5);
      burst(1.6, 2600, "bandpass", 0.25);
      tone(784, 0.15, 0.12); tone(988, 0.15, 0.12, 0.12); tone(1175, 0.3, 0.14, 0.24);
    },
    whoosh() { burst(0.5, 700, "bandpass", 0.3); },
    setMuted(m) { muted = m; set(master.gain, muted ? 0 : 0.55, 0.05); },
    resume() { if (ctx.state === "suspended") void ctx.resume(); },
    dispose() {
      try { wind.src.stop(); carve.src.stop(); scrape.src.stop(); } catch { /* already stopped */ }
      void ctx.close();
    },
  };
}
