/**
 * Glowtide: sound, all synthesised. The rush of water that rises with speed
 * and goes muffled when you dive, wind in the air, a splash on every entry,
 * a whale call on a breach and a chime per ring that climbs with the streak.
 */
export interface TideAudio {
  tick(speed: number, under: boolean, air: boolean, boost: boolean): void;
  splash(power: number): void;
  ring(streak: number, kind: "surface" | "air" | "deep"): void;
  spark(): void;
  call(): void;
  miss(): void;
  setMuted(m: boolean): void;
  resume(): void;
  dispose(): void;
}

const PENT = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24];

export function makeAudio(): TideAudio {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) {
    const nop = () => { /* no audio */ };
    return { tick: nop, splash: nop, ring: nop, spark: nop, call: nop, miss: nop, setMuted: nop, resume: nop, dispose: nop };
  }
  const ctx = new AC();
  const master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);

  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let b = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    b = (b + 0.05 * w) / 1.05;
    d[i] = b * 3 + w * 0.3;
  }
  const loop = (type: BiquadFilterType, freq: number, q: number) => {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g).connect(master);
    src.start();
    return { f, g };
  };
  const water = loop("lowpass", 900, 0.5);
  const wind = loop("bandpass", 700, 0.8);

  // A low pad under it all: two detuned triangles through a slow filter.
  const pad = ctx.createGain();
  pad.gain.value = 0.0;
  const padF = ctx.createBiquadFilter();
  padF.type = "lowpass";
  padF.frequency.value = 500;
  pad.connect(padF).connect(master);
  const oscs = [55, 82.4, 110.3].map((f, i) => {
    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.value = f;
    o.detune.value = (i - 1) * 7;
    o.connect(pad);
    o.start();
    return o;
  });
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoG = ctx.createGain();
  lfoG.gain.value = 250;
  lfo.connect(lfoG).connect(padF.frequency);
  lfo.start();

  const set = (p: AudioParam, v: number, tc = 0.1) => p.setTargetAtTime(v, ctx.currentTime, tc);
  let muted = false;

  const tone = (freq: number, t0: number, dur: number, vol: number, type: OscillatorType = "sine") => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(master);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  };
  const burst = (dur: number, freq: number, vol: number) => {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 1.4;
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(freq, ctx.currentTime);
    f.frequency.exponentialRampToValueAtTime(200, ctx.currentTime + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    src.connect(f).connect(g).connect(master);
    src.start(ctx.currentTime, Math.random());
    src.stop(ctx.currentTime + dur + 0.05);
  };

  return {
    tick(speed, under, air, boost) {
      const s = Math.min(1, speed / 45);
      set(water.g.gain, air ? 0.02 : under ? 0.22 : 0.12 + 0.2 * s);
      set(water.f.frequency, under ? 260 : 700 + 1600 * s + (boost ? 600 : 0));
      set(wind.g.gain, air ? 0.22 : boost ? 0.08 : 0.02);
      set(wind.f.frequency, 500 + 900 * s);
      set(pad.gain, under ? 0.07 : 0.045, 0.6);
    },
    splash(power) { burst(0.5 + power * 0.04, 2500 + power * 120, Math.min(0.9, 0.25 + power * 0.04)); },
    ring(streak, kind) {
      const t0 = ctx.currentTime;
      const base = kind === "deep" ? 330 : kind === "air" ? 523 : 440;
      const n = PENT[Math.min(PENT.length - 1, (streak - 1) % PENT.length)];
      const f = base * Math.pow(2, n / 12);
      tone(f, t0, 0.6, 0.16);
      tone(f * 1.5, t0 + 0.06, 0.5, 0.08, "triangle");
      tone(f * 2, t0 + 0.12, 0.7, 0.05);
    },
    spark() { tone(1760 + Math.random() * 400, ctx.currentTime, 0.18, 0.04); },
    call() {
      // A whale's rising whistle with a wobble.
      const t0 = ctx.currentTime;
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.setValueAtTime(420, t0);
      o.frequency.exponentialRampToValueAtTime(1250, t0 + 0.55);
      o.frequency.exponentialRampToValueAtTime(900, t0 + 1.1);
      const vib = ctx.createOscillator();
      vib.frequency.value = 9;
      const vg = ctx.createGain();
      vg.gain.value = 22;
      vib.connect(vg).connect(o.frequency);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.09, t0 + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.2);
      o.connect(g).connect(master);
      o.start(t0); vib.start(t0);
      o.stop(t0 + 1.3); vib.stop(t0 + 1.3);
    },
    miss() { tone(196, ctx.currentTime, 0.35, 0.06, "triangle"); },
    setMuted(m) { muted = m; set(master.gain, muted ? 0 : 0.5, 0.05); },
    resume() { if (ctx.state === "suspended") void ctx.resume(); },
    dispose() {
      oscs.forEach((o) => { try { o.stop(); } catch { /* already */ } });
      try { lfo.stop(); } catch { /* already */ }
      void ctx.close();
    },
  };
}
