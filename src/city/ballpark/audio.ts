/**
 * The Vibe Ballpark's sound, all synthesised: a crowd murmur while you are
 * there, the crack of the bat, a whoosh, a cheer, a splash, and a short
 * ballpark organ riff after a homer (written for this, not anybody's tune).
 *
 * Nothing starts until `wake()` (called from a key press or a tap), and the
 * context is suspended after a few quiet seconds at level 0.
 */

export interface BallparkAudio {
  wake(): void;
  setLevel(v: number): void;
  setMuted(m: boolean): void;
  crack(q: number): void;
  whoosh(): void;
  cheer(big: boolean): void;
  splash(): void;
  organ(long: boolean): void;
  dispose(): void;
}

const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

export function createBallparkAudio(): BallparkAudio {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let murmur: GainNode | null = null;
  let noise: AudioBuffer | null = null;
  let level = 0;
  let muted = false;
  let quiet = 0;
  let timer = 0;

  const ensure = () => {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    } catch {
      return null;
    }
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    const n = ctx.sampleRate * 2;
    noise = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    // The crowd: band-passed noise, low and steady.
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 700;
    bp.Q.value = 0.6;
    murmur = ctx.createGain();
    murmur.gain.value = 0.05;
    src.connect(bp).connect(murmur).connect(master);
    src.start();
    timer = window.setInterval(() => {
      if (!ctx) return;
      if (level <= 0.001) {
        quiet++;
        if (quiet > 6 && ctx.state === "running") void ctx.suspend();
      } else quiet = 0;
    }, 1000);
    return ctx;
  };

  const apply = () => {
    if (ctx && master) master.gain.setTargetAtTime(muted ? 0 : level, ctx.currentTime, 0.3);
  };

  const burst = (dur: number, type: BiquadFilterType, f: number, gain: number, attack = 0.005, q = 0.8) => {
    const c = ctx;
    if (!c || !master || !noise || muted || level <= 0) return;
    const s = c.createBufferSource();
    s.buffer = noise;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const fl = c.createBiquadFilter();
    fl.type = type;
    fl.frequency.value = f;
    fl.Q.value = q;
    const g = c.createGain();
    const t = c.currentTime;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl).connect(g).connect(master);
    s.start(t, Math.random());
    s.stop(t + dur + 0.05);
  };

  return {
    wake() {
      const c = ensure();
      void c?.resume();
    },
    setLevel(v) {
      level = v;
      if (v > 0 && ctx?.state === "suspended") void ctx.resume();
      apply();
    },
    setMuted(m) {
      if (m === muted) return;
      muted = m;
      apply();
    },
    crack(q) {
      const c = ctx;
      if (!c || !master || muted || level <= 0) return;
      burst(0.09, "highpass", 2200, 0.9 * (0.5 + q * 0.5), 0.002);
      const o = c.createOscillator();
      const g = c.createGain();
      const t = c.currentTime;
      o.frequency.setValueAtTime(900 + q * 500, t);
      o.frequency.exponentialRampToValueAtTime(180, t + 0.06);
      g.gain.setValueAtTime(0.5, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
      o.connect(g).connect(master);
      o.start(t);
      o.stop(t + 0.1);
    },
    whoosh() {
      burst(0.22, "bandpass", 1200, 0.18, 0.08, 1.2);
    },
    cheer(big) {
      burst(big ? 3.2 : 1.2, "bandpass", 1100, big ? 0.55 : 0.18, big ? 0.25 : 0.1, 0.5);
      if (big) burst(2.6, "bandpass", 2400, 0.25, 0.3, 0.7);
    },
    splash() {
      burst(0.9, "lowpass", 900, 0.6, 0.01);
      burst(1.4, "bandpass", 3000, 0.2, 0.05, 0.6);
    },
    organ(long) {
      const c = ctx;
      if (!c || !master || muted || level <= 0) return;
      // A rising fanfare in G, then a held chord.
      const riff: Array<[number, number]> = long
        ? [[67, 0.16], [72, 0.16], [76, 0.16], [79, 0.32], [76, 0.16], [79, 0.7]]
        : [[67, 0.14], [71, 0.14], [74, 0.14], [79, 0.5]];
      let t = c.currentTime + 0.05;
      for (const [m, d] of riff) {
        for (const det of [0, 12]) {
          const o = c.createOscillator();
          o.type = det ? "sine" : "triangle";
          o.frequency.value = hz(m + det);
          const g = c.createGain();
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(det ? 0.05 : 0.12, t + 0.02);
          g.gain.setValueAtTime(det ? 0.05 : 0.12, t + d * 0.8);
          g.gain.linearRampToValueAtTime(0, t + d);
          o.connect(g).connect(master);
          o.start(t);
          o.stop(t + d + 0.02);
        }
        t += d;
      }
    },
    dispose() {
      window.clearInterval(timer);
      void ctx?.close();
      ctx = null;
    },
  };
}
