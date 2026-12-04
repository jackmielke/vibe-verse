/**
 * The Vibe Ashram's sound: a tanpura drone, a bamboo flute wandering over it,
 * singing bowls, and water. All synthesised, nothing to download, and nothing
 * at all until you come near.
 *
 * Unlike the opera this is not on the city clock. A drone has no bar to be on,
 * and the flute is meant to sound like somebody improvising, so each visitor
 * hears their own morning.
 */

const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/** Sa is D. The tanpura's four strings: Pa, Sa, Sa, and the low Sa. */
const TANPURA = [57, 62, 62, 50];
const TANPURA_CYCLE = 4.6;
/** Raag Yaman over D, from the low Ni to the high Ga: the flute's notes. */
const FLUTE = [61, 62, 64, 66, 68, 69, 71, 73, 74, 76, 78];

export interface AshramMusic {
  /** 0..1 how loud, from where you stand. 0 stops everything soon after. */
  setLevel(v: number): void;
  setMuted(m: boolean): void;
  /** Strike the big singing bowl (the player did). */
  strike(): void;
  /** A small, high bowl: a new pose, a candle on the water. */
  chime(): void;
  /** The browser has not let us play yet. */
  blocked(): boolean;
  /** 0..1 how loud it is right now, after the master volume (for checks). */
  meter(): number;
  dispose(): void;
}

export function createAshramMusic(): AshramMusic {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let dry: GainNode | null = null;
  let verb: GainNode | null = null;
  let analyser: AnalyserNode | null = null;
  let meterBuf: Float32Array<ArrayBuffer> | null = null;
  let noise: AudioBuffer | null = null;
  let level = 0;
  let muted = false;
  let timer = 0;
  let quietSince = 0;
  let nextPluck = 0;
  let pluckI = 0;
  let nextBowl = 0;
  let nextPhrase = 0;
  let fluteNote = 4;
  let beds: AudioScheduledSourceNode[] = [];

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
    analyser = c.createAnalyser();
    analyser.fftSize = 1024;
    meterBuf = new Float32Array(analyser.fftSize);
    master.connect(analyser);
    dry = c.createGain();
    dry.gain.value = 0.7;
    dry.connect(master);
    // Open air over water: long, soft and bright, more courtyard than hall.
    const conv = c.createConvolver();
    const len = Math.floor(c.sampleRate * 4.2);
    const ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        lp += ((Math.random() * 2 - 1) - lp) * 0.55;
        d[i] = lp * Math.pow(1 - i / len, 3.2);
      }
    }
    conv.buffer = ir;
    verb = c.createGain();
    verb.gain.value = 0.6;
    verb.connect(conv).connect(master);
    noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const nd = noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", wake);
    wake();
    return c;
  };

  const out = (node: AudioNode, wet: number, dryAmt = 1) => {
    const g = ctx!.createGain();
    g.gain.value = dryAmt;
    node.connect(g);
    g.connect(dry!);
    const w = ctx!.createGain();
    w.gain.value = wet;
    node.connect(w).connect(verb!);
  };

  // ---- The beds: a low drone and the water -------------------------------------
  const startBeds = () => {
    const c = ctx!;
    const t = c.currentTime + 0.05;
    // A hum under everything, Sa and Pa, barely there.
    const pad = c.createGain();
    pad.gain.value = 0;
    pad.gain.setTargetAtTime(0.035, t, 3);
    for (const [m, g] of [[38, 1], [45, 0.6], [50, 0.35]] as const) {
      const o = c.createOscillator();
      o.type = "sine";
      o.frequency.value = hz(m);
      const og = c.createGain();
      og.gain.value = g;
      o.connect(og).connect(pad);
      o.start(t);
      beds.push(o);
    }
    out(pad, 0.4, 0.8);
    // The pools: band-passed noise, its level wandering like a fountain does.
    const src = c.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1300;
    bp.Q.value = 0.6;
    const wg = c.createGain();
    wg.gain.value = 0.018;
    const lfo = c.createOscillator();
    lfo.frequency.value = 0.13;
    const lfoG = c.createGain();
    lfoG.gain.value = 0.008;
    lfo.connect(lfoG).connect(wg.gain);
    src.connect(bp).connect(wg);
    out(wg, 0.3, 1);
    src.start(t);
    lfo.start(t);
    beds.push(src, lfo);
  };

  // ---- Voices ---------------------------------------------------------------------
  /** One tanpura string: bright at the pluck, the buzz of the bridge closing down. */
  const pluck = (t: number, m: number) => {
    const c = ctx!;
    const g = c.createGain();
    const bp = c.createBiquadFilter();
    bp.type = "lowpass";
    bp.Q.value = 6;
    bp.frequency.setValueAtTime(3200, t);
    bp.frequency.exponentialRampToValueAtTime(700, t + 3.5);
    for (const [cents, type] of [[-4, "sawtooth"], [5, "sawtooth"], [0, "triangle"]] as const) {
      const o = c.createOscillator();
      o.type = type;
      o.frequency.value = hz(m);
      o.detune.value = cents;
      o.connect(bp);
      o.start(t);
      o.stop(t + 7);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.03, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 6.8);
    bp.connect(g);
    out(g, 0.5, 0.9);
  };

  /** A singing bowl: inharmonic partials, each a slowly beating pair. */
  const bowl = (t: number, f0: number, peak: number, decay: number) => {
    const c = ctx!;
    const partials: Array<[number, number]> = [[1, 1], [2.71, 0.45], [5.15, 0.2], [8.4, 0.08]];
    for (const [ratio, amp] of partials) {
      for (const beat of [-0.7, 0.7]) {
        const o = c.createOscillator();
        o.type = "sine";
        o.frequency.value = f0 * ratio + beat * ratio;
        const g = c.createGain();
        const p = peak * amp * 0.5;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(p, t + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t + decay / Math.sqrt(ratio));
        o.connect(g);
        out(g, 0.7, 0.8);
        o.start(t);
        o.stop(t + decay + 0.1);
      }
    }
  };

  /** A bansuri note: a soft sine with breath in it, gliding in from the last note. */
  const flute = (t: number, from: number, m: number, dur: number) => {
    const c = ctx!;
    const o = c.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(hz(from), t);
    o.frequency.setTargetAtTime(hz(m), t, 0.06);
    const o2 = c.createOscillator();
    o2.type = "triangle";
    o2.frequency.setValueAtTime(hz(from) * 2, t);
    o2.frequency.setTargetAtTime(hz(m) * 2, t, 0.06);
    const o2g = c.createGain();
    o2g.gain.value = 0.12;
    o2.connect(o2g);
    // Vibrato that arrives a moment into the note, as a player's does.
    const vib = c.createOscillator();
    vib.frequency.value = 5.2;
    const vg = c.createGain();
    vg.gain.setValueAtTime(0, t);
    vg.gain.linearRampToValueAtTime(hz(m) * 0.012, t + Math.min(0.6, dur * 0.6));
    vib.connect(vg).connect(o.frequency);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.045, t + 0.12);
    g.gain.setValueAtTime(0.045, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.35);
    o.connect(g);
    o2g.connect(g);
    // Breath.
    const br = c.createBufferSource();
    br.buffer = noise;
    const bf = c.createBiquadFilter();
    bf.type = "bandpass";
    bf.frequency.value = hz(m) * 2;
    bf.Q.value = 2;
    const bg = c.createGain();
    bg.gain.setValueAtTime(0.0001, t);
    bg.gain.linearRampToValueAtTime(0.02, t + 0.05);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.5 + 0.2);
    br.connect(bf).connect(bg);
    bg.connect(g);
    out(g, 0.65, 0.85);
    for (const n of [o, o2, vib]) {
      n.start(t);
      n.stop(t + dur + 0.5);
    }
    br.start(t, Math.random());
    br.stop(t + dur + 0.5);
  };

  /** A phrase: a few notes, a random walk up the raag and a long last note. */
  const phrase = (t: number) => {
    const n = 3 + Math.floor(Math.random() * 5);
    let at = t;
    for (let i = 0; i < n; i++) {
      const from = FLUTE[fluteNote];
      const step = Math.random() < 0.5 ? -1 : 1;
      fluteNote = Math.max(0, Math.min(FLUTE.length - 1, fluteNote + step * (Math.random() < 0.25 ? 2 : 1)));
      // Phrases come home to Sa or Pa.
      if (i === n - 1) fluteNote = Math.random() < 0.5 ? 1 : 5;
      const dur = i === n - 1 ? 2.4 + Math.random() * 1.5 : 0.45 + Math.random() * 0.9;
      flute(at, from, FLUTE[fluteNote], dur);
      at += dur + 0.05;
    }
    return at;
  };

  const schedule = () => {
    if (!ctx) return;
    const now = ctx.currentTime;
    const horizon = now + 1.4;
    if (nextPluck < now) nextPluck = now + 0.1;
    while (nextPluck < horizon) {
      pluck(nextPluck, TANPURA[pluckI % TANPURA.length]);
      pluckI++;
      nextPluck += TANPURA_CYCLE / TANPURA.length;
    }
    if (!nextBowl) nextBowl = now + 3;
    if (nextBowl < horizon) {
      bowl(Math.max(now + 0.05, nextBowl), 196 * (Math.random() < 0.5 ? 1 : 1.5), 0.05, 9);
      nextBowl += 17 + Math.random() * 12;
    }
    if (!nextPhrase) nextPhrase = now + 6;
    if (nextPhrase < horizon) {
      const end = phrase(Math.max(now + 0.05, nextPhrase));
      nextPhrase = end + 5 + Math.random() * 10;
    }
  };

  const apply = () => {
    if (!ctx || !master) return;
    master.gain.setTargetAtTime(muted ? 0 : level * 0.9, ctx.currentTime, 0.6);
  };

  const stopBeds = () => {
    for (const b of beds) {
      try {
        b.stop();
      } catch {
        /* never started */
      }
    }
    beds = [];
  };

  return {
    setLevel(v) {
      const next = Math.max(0, Math.min(1, v));
      if (next > 0.001 && !ctx) ensure();
      level = next;
      apply();
      if (level > 0.001) {
        quietSince = 0;
        if (!timer && ctx) {
          nextPluck = 0;
          nextBowl = 0;
          nextPhrase = 0;
          if (!beds.length) startBeds();
          timer = window.setInterval(schedule, 250);
        }
      } else if (timer) {
        if (!quietSince) quietSince = performance.now();
        else if (performance.now() - quietSince > 4000) {
          window.clearInterval(timer);
          timer = 0;
          stopBeds();
        }
      }
    },
    setMuted(m) {
      muted = m;
      apply();
    },
    strike() {
      const c = ensure();
      if (!c) return;
      wake();
      bowl(c.currentTime + 0.02, 130.8, 0.22, 14);
    },
    chime() {
      if (!ctx || level < 0.05) return;
      bowl(ctx.currentTime + 0.02, 523.3, 0.06, 6);
    },
    blocked: () => !!ctx && ctx.state !== "running",
    meter() {
      if (!analyser || !meterBuf) return 0;
      analyser.getFloatTimeDomainData(meterBuf);
      let sum = 0;
      for (let i = 0; i < meterBuf.length; i++) sum += meterBuf[i] * meterBuf[i];
      return Math.sqrt(sum / meterBuf.length);
    },
    dispose() {
      if (timer) window.clearInterval(timer);
      timer = 0;
      stopBeds();
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", wake);
      void ctx?.close();
      ctx = null;
    },
  };
}
