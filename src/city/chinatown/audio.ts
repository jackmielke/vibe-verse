/**
 * Chinatown's sound, all synthesised: the dragon dance's drum, cymbals and
 * gong, and strings of firecrackers. Nothing plays between dances; the
 * context is suspended after a few quiet seconds, and the open street stays
 * silent the rest of the time, as the soundtrack's rules ask.
 *
 * The drum pattern is a steady dance beat in 4/4 (boom, boom, rattle on the
 * rim, cymbals on the off beats), written for this.
 */

export interface ChinatownAudio {
  /** 0..1, by distance; 0 between dances. */
  setLevel(v: number): void;
  setMuted(m: boolean): void;
  /** A one-off big hit (the player drumming). */
  hit(): void;
  gong(): void;
  firecrackers(sec: number): void;
  dispose(): void;
}

/** Sixteen steps a bar: D = big drum, d = small hit, r = rim, c = cymbals. */
const PATTERN = ["D", "", "r", "d", "D", "c", "r", "", "D", "", "r", "d", "D", "c", "d", "c"];
const BPM = 132;

export function createChinatownAudio(): ChinatownAudio {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let noise: AudioBuffer | null = null;
  let level = 0;
  let muted = false;
  let timer = 0;
  let quietSince = 0;
  let next = 0;
  let step = 0;

  const wake = () => {
    void ctx?.resume();
    if (ctx?.state === "running") {
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", wake);
    }
  };

  const ensure = () => {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AC();
    } catch {
      return null;
    }
    const c = ctx;
    master = c.createGain();
    master.gain.value = 0;
    master.connect(c.destination);
    noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    if (c.state !== "running") {
      window.addEventListener("pointerdown", wake);
      window.addEventListener("keydown", wake);
    }
    next = c.currentTime + 0.1;
    timer = window.setInterval(schedule, 100);
    return c;
  };

  const drum = (t: number, big: boolean, vol = 1) => {
    if (!ctx || !master) return;
    const o = ctx.createOscillator();
    o.type = "sine";
    const f0 = big ? 120 : 190;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(big ? 52 : 90, t + 0.18);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime((big ? 0.9 : 0.45) * vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, t + (big ? 0.5 : 0.22));
    o.connect(g);
    g.connect(master);
    o.start(t);
    o.stop(t + 0.55);
    // The skin's slap.
    burst(t, 0.03, big ? 900 : 1600, 0.25 * vol, "bandpass");
  };

  const burst = (t: number, dur: number, freq: number, vol: number, type: BiquadFilterType, q = 1) => {
    if (!ctx || !master || !noise) return;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(master);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  };

  const cymbal = (t: number, vol = 0.32) => {
    burst(t, 0.35, 6500, vol, "highpass");
    burst(t, 0.18, 3200, vol * 0.6, "bandpass", 2);
  };

  const schedule = () => {
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    const want = muted ? 0 : level;
    master.gain.setTargetAtTime(want * 0.55, now, 0.25);
    if (want <= 0.001) {
      if (!quietSince) quietSince = performance.now();
      else if (performance.now() - quietSince > 4000 && ctx.state === "running") void ctx.suspend();
      next = Math.max(next, now + 0.1);
      return;
    }
    quietSince = 0;
    if (ctx.state !== "running") void ctx.resume();
    const stepDur = 60 / BPM / 4;
    while (next < now + 0.3) {
      const k = PATTERN[step % PATTERN.length];
      if (k === "D") drum(next, true);
      else if (k === "d") drum(next, false, 0.8);
      else if (k === "r") burst(next, 0.05, 2400, 0.22, "bandpass", 3);
      else if (k === "c") cymbal(next);
      if (step % 64 === 0) gongAt(next, 0.5);
      step++;
      next += stepDur;
    }
  };

  const gongAt = (t: number, vol: number) => {
    if (!ctx || !master) return;
    for (const [f, a] of [[98, 1], [147.5, 0.5], [211, 0.3], [302, 0.18]] as const) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.setValueAtTime(f * 1.02, t);
      o.frequency.exponentialRampToValueAtTime(f, t + 1.2);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol * a * 0.4, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 3.2);
      o.connect(g);
      g.connect(master);
      o.start(t);
      o.stop(t + 3.3);
    }
  };

  return {
    setLevel(v) {
      level = Math.max(0, Math.min(1, v));
      if (level > 0.001) ensure();
    },
    setMuted(m) {
      muted = m;
    },
    hit() {
      const c = ensure();
      if (!c || muted) return;
      if (c.state !== "running") void c.resume();
      master?.gain.setTargetAtTime(Math.max(0.5, level * 0.55), c.currentTime, 0.02);
      quietSince = 0;
      const t = c.currentTime + 0.01;
      drum(t, true, 1.1);
      cymbal(t + 0.11, 0.25);
    },
    gong() {
      const c = ensure();
      if (!c || muted) return;
      gongAt(c.currentTime + 0.02, 0.8);
    },
    firecrackers(sec) {
      const c = ensure();
      if (!c || muted) return;
      if (c.state !== "running") void c.resume();
      quietSince = 0;
      master?.gain.setTargetAtTime(Math.max(0.45, level * 0.55), c.currentTime, 0.05);
      let t = c.currentTime + 0.02;
      const end = t + sec;
      while (t < end) {
        burst(t, 0.04 + Math.random() * 0.03, 1200 + Math.random() * 2500, 0.35 + Math.random() * 0.3, "bandpass", 0.8);
        t += 0.03 + Math.random() * 0.09;
      }
    },
    dispose() {
      window.clearInterval(timer);
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", wake);
      void ctx?.close();
      ctx = null;
    },
  };
}
