/**
 * The Party Bus sound system: a four-on-the-floor groove synthesised on the
 * city's beat, plus the horn.
 *
 * It is on the city clock (`cityBeats`, 120 BPM from the epoch), the same
 * clock every dance in the city runs on, so the kick lands exactly where
 * everybody's floss does, and two friends on the bus hear the same bar.
 *
 * Nothing plays until you are near the bus, and it all stops a few seconds
 * after you walk away.
 */
import { CITY_BPM, cityBeats } from "@/components/city/dances";

const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const SPB = 60 / CITY_BPM;
/** Bass line in A minor, one note per half beat across two bars. */
const BASS = [45, 45, 57, 45, 48, 48, 60, 48, 43, 43, 55, 43, 40, 40, 52, 47];
/** Stab chords, one per bar. */
const CHORDS = [
  [69, 72, 76],
  [72, 76, 79],
  [67, 71, 74],
  [64, 67, 71],
];

export interface BusMusic {
  /** 0..1 how loud, from where you stand. */
  setLevel(v: number): void;
  setMuted(m: boolean): void;
  /** Two-tone party horn. */
  horn(): void;
  /** Rising "woo" when somebody boards. */
  whoop(): void;
  blocked(): boolean;
  /** 0..1 how loud right now (for checks). */
  meter(): number;
  dispose(): void;
}

export function createBusMusic(): BusMusic {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let analyser: AnalyserNode | null = null;
  let buf: Float32Array<ArrayBuffer> | null = null;
  let noise: AudioBuffer | null = null;
  let level = 0;
  let muted = false;
  let timer = 0;
  /** Next half-beat index (since the epoch) to schedule. */
  let nextStep = -1;
  let quietSince = 0;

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
    // A little glue so the kick and bass sit together.
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    master.connect(comp).connect(c.destination);
    analyser = c.createAnalyser();
    analyser.fftSize = 1024;
    buf = new Float32Array(analyser.fftSize);
    comp.connect(analyser);
    noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const nd = noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", wake);
    wake();
    return c;
  };

  const kick = (t: number) => {
    const c = ctx!;
    const o = c.createOscillator();
    const g = c.createGain();
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.9, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    o.connect(g).connect(master!);
    o.start(t);
    o.stop(t + 0.35);
  };
  const hat = (t: number, open: boolean) => {
    const c = ctx!;
    const s = c.createBufferSource();
    s.buffer = noise;
    const hp = c.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 7000;
    const g = c.createGain();
    const len = open ? 0.18 : 0.05;
    g.gain.setValueAtTime(open ? 0.16 : 0.1, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(hp).connect(g).connect(master!);
    s.start(t);
    s.stop(t + len + 0.02);
  };
  const clap = (t: number) => {
    const c = ctx!;
    const s = c.createBufferSource();
    s.buffer = noise;
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1500;
    bp.Q.value = 0.8;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    for (const d of [0, 0.012, 0.024]) {
      g.gain.setValueAtTime(0.32, t + d);
      g.gain.exponentialRampToValueAtTime(0.05, t + d + 0.01);
    }
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    s.connect(bp).connect(g).connect(master!);
    s.start(t);
    s.stop(t + 0.22);
  };
  const bass = (t: number, m: number) => {
    const c = ctx!;
    const o = c.createOscillator();
    o.type = "sawtooth";
    o.frequency.value = hz(m);
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 8;
    lp.frequency.setValueAtTime(1400, t);
    lp.frequency.exponentialRampToValueAtTime(220, t + SPB * 0.45);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + SPB * 0.48);
    o.connect(lp).connect(g).connect(master!);
    o.start(t);
    o.stop(t + SPB * 0.5);
  };
  const stab = (t: number, notes: number[]) => {
    const c = ctx!;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.07, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 3200;
    for (const m of notes) {
      for (const det of [-9, 9]) {
        const o = c.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = hz(m);
        o.detune.value = det;
        o.connect(lp);
        o.start(t);
        o.stop(t + 0.3);
      }
    }
    lp.connect(g).connect(master!);
  };

  /** Schedule ahead on the wall-clock grid of half beats. */
  const tick = () => {
    if (!ctx || ctx.state !== "running" || !master) return;
    const nowMs = Date.now();
    const halfNow = cityBeats(nowMs) * 2;
    // Audio time that corresponds to "now" on the wall clock.
    const aNow = ctx.currentTime;
    if (nextStep < halfNow || nextStep > halfNow + 8) nextStep = Math.ceil(halfNow);
    const horizon = halfNow + 3; // a beat and a half of look-ahead
    while (nextStep < horizon) {
      const t = aNow + (nextStep - halfNow) * (SPB / 2) + 0.03;
      const step16 = ((nextStep % 16) + 16) % 16; // two bars of half beats
      const onBeat = nextStep % 2 === 0;
      if (onBeat) kick(t);
      else hat(t, step16 % 4 === 3);
      if (onBeat && (step16 % 4 === 2)) clap(t);
      bass(t, BASS[step16]);
      if (step16 % 8 === 1 || step16 % 8 === 4) stab(t, CHORDS[Math.floor(nextStep / 8) % CHORDS.length]);
      nextStep++;
    }
  };

  const setGain = () => {
    if (!ctx || !master) return;
    const v = muted ? 0 : level * 0.55;
    master.gain.setTargetAtTime(v, ctx.currentTime, 0.25);
  };

  const run = () => {
    if (!timer) timer = window.setInterval(tick, 120);
  };
  const stop = () => {
    if (timer) window.clearInterval(timer);
    timer = 0;
  };

  return {
    setLevel(v) {
      level = Math.max(0, Math.min(1, v));
      if (level > 0.01 && !muted) {
        if (!ensure()) return;
        quietSince = 0;
        run();
      } else if (timer) {
        if (!quietSince) quietSince = performance.now();
        else if (performance.now() - quietSince > 4000) stop();
      }
      setGain();
    },
    setMuted(m) {
      muted = m;
      setGain();
    },
    horn() {
      const c = ensure();
      if (!c || c.state !== "running" || muted || !master) return;
      const t = c.currentTime + 0.02;
      // La-di-da: three bright honks, original.
      [[0, 69, 0.16], [0.2, 73, 0.16], [0.4, 76, 0.42]].forEach(([d, m, len]) => {
        for (const det of [0, 7]) {
          const o = c.createOscillator();
          o.type = "square";
          o.frequency.value = hz(m) * (det ? 1.5 : 1);
          const g = c.createGain();
          g.gain.setValueAtTime(0.0001, t + d);
          g.gain.linearRampToValueAtTime(det ? 0.05 : 0.08, t + d + 0.02);
          g.gain.setValueAtTime(det ? 0.05 : 0.08, t + d + len - 0.04);
          g.gain.exponentialRampToValueAtTime(0.0001, t + d + len);
          o.connect(g).connect(c.destination);
          o.start(t + d);
          o.stop(t + d + len + 0.02);
        }
      });
    },
    whoop() {
      const c = ensure();
      if (!c || c.state !== "running" || muted) return;
      const t = c.currentTime + 0.01;
      const o = c.createOscillator();
      o.type = "triangle";
      o.frequency.setValueAtTime(380, t);
      o.frequency.exponentialRampToValueAtTime(1300, t + 0.35);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.12, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      o.connect(g).connect(c.destination);
      o.start(t);
      o.stop(t + 0.5);
    },
    blocked: () => !!ctx && ctx.state !== "running",
    meter() {
      if (!analyser || !buf) return 0;
      analyser.getFloatTimeDomainData(buf);
      let m = 0;
      for (let i = 0; i < buf.length; i++) m = Math.max(m, Math.abs(buf[i]));
      return m;
    },
    dispose() {
      stop();
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", wake);
      void ctx?.close();
      ctx = null;
    },
  };
}
