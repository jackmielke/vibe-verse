/**
 * Boomtown's sounds, all synthesised: the marker's pop, a wet splat, the
 * thump of being hit, a slide whistle when you are splatted, a balloon's
 * burst, the hopper's reload, the civil-defence siren for the last twenty
 * seconds, and the Big Flash itself (a soft boom with a shimmer, not a bang).
 */
export type Sfx = ReturnType<typeof createSfx>;

export function createSfx() {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let noise: AudioBuffer | null = null;
  let muted = false;
  let siren: { osc: OscillatorNode; lfo: OscillatorNode; gain: GainNode } | null = null;

  function ac(): AudioContext | null {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.7;
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp).connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch { ctx = null; }
    return ctx;
  }

  function env(g: GainNode, at: number, peak: number, attack: number, decay: number) {
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  }

  function noiseBurst(gain: number, type: BiquadFilterType, freq: number, q: number, decay: number, when = 0) {
    const c = ac(); if (!c || !master || !noise) return;
    const t = c.currentTime + when;
    const n = c.createBufferSource(); n.buffer = noise;
    n.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); env(g, t, gain, 0.003, decay);
    n.connect(f).connect(g).connect(master); n.start(t, Math.random() * 0.5); n.stop(t + decay + 0.05);
  }

  function tone(type: OscillatorType, f0: number, f1: number, gain: number, attack: number, decay: number, when = 0) {
    const c = ac(); if (!c || !master) return;
    const t = c.currentTime + when;
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + attack + decay);
    const g = c.createGain(); env(g, t, gain, attack, decay);
    o.connect(g).connect(master); o.start(t); o.stop(t + attack + decay + 0.05);
  }

  return {
    resume() { const c = ac(); if (c && c.state === "suspended") void c.resume(); },
    setMuted(m: boolean) { muted = m; if (master) master.gain.value = m ? 0 : 0.7; },
    /** The marker: a short pneumatic pop. `far` 0..1 makes other people's quieter. */
    pop(far = 0) {
      const v = 1 - far * 0.85;
      noiseBurst(0.35 * v, "bandpass", 1800, 1.2, 0.05);
      tone("square", 320, 140, 0.08 * v, 0.002, 0.04);
    },
    splat(far = 0) {
      const v = 1 - far * 0.8;
      noiseBurst(0.3 * v, "lowpass", 700, 2, 0.12);
      tone("sine", 260, 90, 0.12 * v, 0.004, 0.09);
    },
    /** You were hit. */
    thud() {
      tone("sine", 140, 60, 0.5, 0.004, 0.16);
      noiseBurst(0.35, "lowpass", 500, 1, 0.12);
    },
    /** You hit somebody: a bright tick. */
    tick() { tone("triangle", 1500, 1300, 0.16, 0.002, 0.06); },
    /** You splatted somebody. */
    ding() { tone("triangle", 880, 880, 0.2, 0.003, 0.25); tone("triangle", 1320, 1320, 0.16, 0.003, 0.3, 0.07); },
    /** You were splatted: a slide whistle down. */
    whistle() { tone("sine", 1400, 260, 0.22, 0.02, 0.7); },
    throwIt() { tone("sine", 300, 700, 0.12, 0.01, 0.15); },
    burst(far = 0) {
      const v = 1 - far * 0.75;
      noiseBurst(0.55 * v, "lowpass", 1200, 0.8, 0.3);
      tone("sine", 180, 60, 0.3 * v, 0.004, 0.2);
    },
    reload() {
      tone("square", 520, 520, 0.06, 0.002, 0.03);
      tone("square", 720, 720, 0.06, 0.002, 0.03, 0.12);
      noiseBurst(0.12, "highpass", 3000, 0.7, 0.05, 0.12);
    },
    empty() { tone("square", 180, 180, 0.05, 0.002, 0.03); },
    beep(high = false) { tone("sine", high ? 1046 : 660, high ? 1046 : 660, 0.25, 0.005, high ? 0.5 : 0.18); },
    jump() { tone("sine", 260, 420, 0.06, 0.01, 0.08); },
    sirenOn() {
      const c = ac(); if (!c || !master || siren) return;
      const osc = c.createOscillator(); osc.type = "sawtooth";
      osc.frequency.value = 520;
      const lfo = c.createOscillator(); lfo.frequency.value = 0.22;
      const depth = c.createGain(); depth.gain.value = 260;
      lfo.connect(depth).connect(osc.frequency);
      const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 1400;
      const gain = c.createGain(); gain.gain.value = 0.0001;
      gain.gain.exponentialRampToValueAtTime(0.06, c.currentTime + 1.5);
      osc.connect(f).connect(gain).connect(master);
      osc.start(); lfo.start();
      siren = { osc, lfo, gain };
    },
    sirenOff() {
      const c = ctx; if (!c || !siren) return;
      const s = siren; siren = null;
      s.gain.gain.cancelScheduledValues(c.currentTime);
      s.gain.gain.setValueAtTime(Math.max(0.0001, s.gain.gain.value), c.currentTime);
      s.gain.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.8);
      s.osc.stop(c.currentTime + 0.9); s.lfo.stop(c.currentTime + 0.9);
    },
    /** The Big Flash: a deep soft whump, then a long glittering wash. */
    flash() {
      tone("sine", 70, 28, 0.7, 0.05, 2.4);
      noiseBurst(0.4, "lowpass", 400, 0.7, 2.2, 0.05);
      for (let i = 0; i < 10; i++) tone("sine", 1800 + i * 240, 2200 + i * 240, 0.03, 0.01, 0.4, 0.6 + i * 0.12);
    },
    fanfare() {
      const notes = [523, 659, 784, 1046];
      notes.forEach((f, i) => tone("triangle", f, f, 0.18, 0.01, 0.35, i * 0.13));
    },
    dispose() {
      try { siren?.osc.stop(); siren?.lfo.stop(); } catch { /* stopped */ }
      siren = null;
      void ctx?.close();
      ctx = null;
    },
  };
}
