/**
 * Sky Explorer's sound kit (Jack, Dec 22 2026: "state of the art, highest
 * quality sound design, erring on the side of a little goofy").
 *
 * Every sound is synthesised in Web Audio, nothing is fetched, so a sound is
 * ready on the first frame, costs no credits and never repeats exactly: each
 * recipe draws its pitch, timing and colour a little differently every time.
 *
 * The shape:
 * - One AudioContext for the whole of Vibe Quest (`goofy()`), opened on a
 *   click and closed when the last user lets go (`releaseGoofy`).
 * - master -> compressor -> destination, so audioSafety's limiter and the
 *   Vibe Verse's one sound volume (worldSound) still sit after it.
 * - Three buses (sfx, amb, music) and a reverb send whose room changes
 *   with the scene (`room('arena' | 'furnace' | 'sky')`).
 * - A scene gain: everything a game plays goes through it, and `endScene()`
 *   fades it out and drops it, so a scheduled explosion or a music bar never
 *   outlives the screen that asked for it.
 *
 * Sounds are recipes built from a handful of primitives (`tone`, `hiss`,
 * `metal`, `formant`), so a new sound is a dozen lines, not a sample.
 */

type Bus = 'sfx' | 'amb' | 'music';
type Room = 'arena' | 'furnace' | 'sky' | 'dry';
export interface At { x?: number; width?: number; vol?: number }

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];
/** Semitones to a frequency ratio. */
const st = (n: number) => Math.pow(2, n / 12);

export class GoofyKit {
  /** Realtime in the game; an OfflineAudioContext to render a sound to a file (scripts/goofy-render.mjs). */
  ctx: BaseAudioContext;
  private master: GainNode;
  private buses: Record<Bus, GainNode>;
  private verb: ConvolverNode;
  private verbIn: GainNode;
  private scene: GainNode;
  private sceneBuses: Record<Bus, GainNode>;
  private sceneVerb: GainNode;
  private white: AudioBuffer;
  private pink: AudioBuffer;
  private brown: AudioBuffer;
  private crackle: AudioBuffer;
  private shaper: Float32Array;
  private last = new Map<string, number>();
  private roomName: Room = 'dry';
  private loops = new Map<string, { stop: (fade?: number) => void }>();
  users = 0;

  constructor(ctx?: BaseAudioContext) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = ctx ?? new AC({ latencyHint: 'interactive' });
    const c = this.ctx;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 3.5;
    comp.attack.value = 0.004; comp.release.value = 0.18;
    this.master = c.createGain();
    this.master.gain.value = 0.85;
    this.master.connect(comp).connect(c.destination);
    this.buses = {
      sfx: this.gain(1, this.master),
      amb: this.gain(0.7, this.master),
      music: this.gain(0.3, this.master),
    };
    this.verb = c.createConvolver();
    this.verbIn = this.gain(1, this.verb);
    this.verb.connect(this.gain(0.9, this.master));
    this.white = this.noiseBuffer('white', 2);
    this.pink = this.noiseBuffer('pink', 2);
    this.brown = this.noiseBuffer('brown', 3);
    this.crackle = this.crackleBuffer(4);
    // soft clip for crunch on explosions and the tuba
    this.shaper = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; this.shaper[i] = Math.tanh(x * 2.6) / Math.tanh(2.6); }
    this.scene = this.gain(1, this.master);
    this.sceneBuses = this.makeSceneBuses();
    this.sceneVerb = this.gain(1, this.verbIn);
    this.room('arena');
  }

  // ---------- plumbing ----------
  private gain(v: number, to?: AudioNode) {
    const g = this.ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g;
  }
  private makeSceneBuses(): Record<Bus, GainNode> {
    return { sfx: this.gain(1, this.buses.sfx), amb: this.gain(1, this.buses.amb), music: this.gain(1, this.buses.music) };
  }
  private noiseBuffer(kind: 'white' | 'pink' | 'brown', secs: number) {
    const c = this.ctx, n = Math.floor(c.sampleRate * secs);
    const b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, br = 0;
      for (let i = 0; i < n; i++) {
        const w = Math.random() * 2 - 1;
        if (kind === 'white') d[i] = w * 0.6;
        else if (kind === 'pink') {
          b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
          b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
          d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.09; b6 = w * 0.115926;
        } else { br = (br + 0.02 * w) / 1.02; d[i] = br * 3.2; }
      }
    }
    return b;
  }
  /** Fire crackle: sparse pops of different sizes over a faint hiss. */
  private crackleBuffer(secs: number) {
    const c = this.ctx, n = Math.floor(c.sampleRate * secs);
    const b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let i = 0;
      while (i < n) {
        i += Math.floor(c.sampleRate * (0.004 + Math.random() * Math.random() * 0.12));
        const amp = Math.pow(Math.random(), 2.2) * 0.9;
        const len = 20 + Math.floor(Math.random() * 120);
        for (let k = 0; k < len && i + k < n; k++) d[i + k] += (Math.random() * 2 - 1) * amp * Math.exp(-k / (len * 0.25));
      }
    }
    return b;
  }
  /** A synthetic room: decaying stereo noise, plus ringing iron for the furnace. */
  room(name: Room) {
    if (name === this.roomName) return;
    this.roomName = name;
    if (name === 'dry') { this.verbIn.gain.value = 0; return; }
    this.verbIn.gain.value = 1;
    const c = this.ctx;
    const len = name === 'furnace' ? 1.5 : name === 'arena' ? 2.2 : 1.2;
    const n = Math.floor(c.sampleRate * len);
    const ir = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / c.sampleRate;
        const decay = Math.exp(-t * (name === 'furnace' ? 3.4 : name === 'arena' ? 2.6 : 4.2));
        const w = Math.random() * 2 - 1;
        // darker tail: a one-pole lowpass that closes as it decays
        const k = name === 'sky' ? 0.5 : 0.25 + 0.6 * decay;
        lp += (w - lp) * k;
        let v = lp * decay;
        if (name === 'furnace') v += (Math.sin(t * 2 * Math.PI * 187) * 0.18 + Math.sin(t * 2 * Math.PI * 431) * 0.1) * decay * w;
        // early reflections
        if (i < c.sampleRate * 0.08 && Math.random() < 0.004) v += (Math.random() - 0.5) * 1.6;
        d[i] = v * 0.5;
      }
    }
    this.verb.buffer = ir;
  }
  /** True at most once every `gap` seconds per key: keeps a flurry from stacking into noise. */
  private ok(key: string, gap: number) {
    const now = this.ctx.currentTime, l = this.last.get(key) ?? -1;
    if (now - l < gap) return false;
    this.last.set(key, now);
    return true;
  }
  get now() { return this.ctx.currentTime; }
  resume() { if (this.ctx.state === 'suspended' && this.ctx instanceof AudioContext) void this.ctx.resume().catch(() => {}); }

  /** Ends whatever the current game was playing (fades in 0.25 s) and starts a fresh scene. */
  endScene() {
    const old = this.scene, oldBuses = this.sceneBuses, oldVerb = this.sceneVerb, t = this.now;
    old.gain.setTargetAtTime(0, t, 0.06);
    for (const b of Object.values(oldBuses)) b.gain.setTargetAtTime(0, t, 0.06);
    oldVerb.gain.setTargetAtTime(0, t, 0.06);
    window.setTimeout(() => { try { old.disconnect(); oldVerb.disconnect(); Object.values(oldBuses).forEach(b => b.disconnect()); } catch { /* gone */ } }, 600);
    for (const l of this.loops.values()) l.stop(0.2);
    this.loops.clear();
    this.scene = this.gain(1, this.master);
    this.sceneBuses = this.makeSceneBuses();
    this.sceneVerb = this.gain(1, this.verbIn);
  }

  /** The output stage of one voice: pan by canvas x, dry to its bus, some to the room. */
  private out(node: AudioNode, at: At = {}, bus: Bus = 'sfx', wet = 0.18) {
    const c = this.ctx;
    let last: AudioNode = node;
    if (at.x !== undefined && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = Math.max(-0.85, Math.min(0.85, (at.x / (at.width ?? 900)) * 2 - 1)) * 0.8;
      last.connect(p); last = p;
    }
    const v = at.vol ?? 1;
    const dry = this.gain(v); last.connect(dry); dry.connect(this.sceneBuses[bus]);
    if (wet > 0) { const w = this.gain(v * wet); last.connect(w); w.connect(this.sceneVerb); }
    return last;
  }

  // ---------- primitives ----------
  /**
   * One oscillator with a pitch path and an amplitude envelope.
   * `f` is a list of [time, Hz] points (exponential glides between them).
   */
  private tone(o: {
    type?: OscillatorType; f: [number, number][]; t?: number; a?: number; hold?: number; d: number; peak: number;
    vib?: { rate: number; depth: number; delay?: number }; lp?: number; lpEnd?: number; q?: number; detune?: number;
    to?: AudioNode; drive?: boolean;
  }) {
    const c = this.ctx, t0 = (o.t ?? this.now);
    const osc = c.createOscillator();
    osc.type = o.type ?? 'sine';
    if (o.detune) osc.detune.value = o.detune;
    osc.frequency.setValueAtTime(o.f[0][1], t0 + o.f[0][0]);
    for (let i = 1; i < o.f.length; i++) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f[i][1]), t0 + o.f[i][0]);
    let head: AudioNode = osc;
    if (o.vib) {
      const lfo = c.createOscillator(), lg = c.createGain();
      lfo.frequency.value = o.vib.rate;
      lg.gain.setValueAtTime(0, t0);
      lg.gain.linearRampToValueAtTime(o.vib.depth, t0 + (o.vib.delay ?? 0) + 0.02);
      lfo.connect(lg).connect(osc.detune);
      lfo.start(t0); lfo.stop(t0 + (o.a ?? 0.005) + (o.hold ?? 0) + o.d + 0.05);
    }
    if (o.drive) { const ws = c.createWaveShaper(); ws.curve = this.shaper; head.connect(ws); head = ws; }
    if (o.lp) {
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = o.q ?? 0.7;
      f.frequency.setValueAtTime(o.lp, t0);
      if (o.lpEnd) f.frequency.exponentialRampToValueAtTime(o.lpEnd, t0 + (o.a ?? 0.005) + (o.hold ?? 0) + o.d);
      head.connect(f); head = f;
    }
    const g = c.createGain();
    const a = o.a ?? 0.005, hold = o.hold ?? 0, peak = Math.max(0.0002, o.peak);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + a);
    if (hold) g.gain.setValueAtTime(peak, t0 + a + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + hold + o.d);
    head.connect(g);
    osc.start(t0); osc.stop(t0 + a + hold + o.d + 0.05);
    if (o.to) g.connect(o.to);
    return g;
  }
  /** Filtered noise with a filter sweep and an envelope. */
  private hiss(o: {
    kind?: 'white' | 'pink' | 'brown' | 'crackle'; t?: number; a?: number; hold?: number; d: number; peak: number;
    type?: BiquadFilterType; f: number; fEnd?: number; fMid?: [number, number]; q?: number; rate?: number; to?: AudioNode; drive?: boolean;
  }) {
    const c = this.ctx, t0 = o.t ?? this.now;
    const src = c.createBufferSource();
    const k = o.kind ?? 'white';
    src.buffer = k === 'white' ? this.white : k === 'pink' ? this.pink : k === 'brown' ? this.brown : this.crackle;
    src.loop = true;
    if (o.rate) src.playbackRate.value = o.rate;
    const f = c.createBiquadFilter(); f.type = o.type ?? 'bandpass'; f.Q.value = o.q ?? 1;
    const a = o.a ?? 0.005, hold = o.hold ?? 0, end = t0 + a + hold + o.d;
    f.frequency.setValueAtTime(o.f, t0);
    if (o.fMid) f.frequency.exponentialRampToValueAtTime(o.fMid[1], t0 + o.fMid[0]);
    if (o.fEnd) f.frequency.exponentialRampToValueAtTime(o.fEnd, end);
    let head: AudioNode = f;
    src.connect(f);
    if (o.drive) { const ws = c.createWaveShaper(); ws.curve = this.shaper; f.connect(ws); head = ws; }
    const g = c.createGain(), peak = Math.max(0.0002, o.peak);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + a);
    if (hold) g.gain.setValueAtTime(peak, t0 + a + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    head.connect(g);
    src.start(t0, Math.random() * 1.5); src.stop(end + 0.05);
    if (o.to) g.connect(o.to);
    return g;
  }
  /**
   * Struck metal: inharmonic partials that each ring for their own time,
   * plus the click of the strike. `ratios` picks the object (pan, bell, gong).
   */
  private metal(o: { f: number; t?: number; d: number; peak: number; ratios?: number[]; bend?: number; to?: AudioNode; click?: number }) {
    const c = this.ctx, t0 = o.t ?? this.now;
    const bus = this.gain(1);
    const ratios = o.ratios ?? [1, 2.32, 4.25, 6.63, 9.38];
    ratios.forEach((r, i) => {
      const osc = c.createOscillator(); osc.type = 'sine';
      const f = o.f * r * rand(0.996, 1.004);
      osc.frequency.setValueAtTime(f, t0);
      if (o.bend) osc.frequency.exponentialRampToValueAtTime(f * o.bend, t0 + o.d);
      const g = c.createGain();
      const amp = o.peak / (1 + i * 0.9);
      const life = o.d / (1 + i * 0.55);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(amp, t0 + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + life);
      osc.connect(g).connect(bus);
      osc.start(t0); osc.stop(t0 + life + 0.02);
    });
    if ((o.click ?? 0.8) > 0) this.hiss({ t: t0, d: 0.03, peak: o.peak * (o.click ?? 0.8), type: 'highpass', f: 2500, to: bus });
    if (o.to) bus.connect(o.to);
    return bus;
  }
  /** A buzzy voice through vowel formants: kazoos, robots, squeaks, trombones. */
  private formant(o: {
    f: [number, number][]; t?: number; a?: number; hold?: number; d: number; peak: number;
    vowel?: 'a' | 'o' | 'u' | 'e' | 'i'; vowelEnd?: 'a' | 'o' | 'u' | 'e' | 'i'; vib?: { rate: number; depth: number; delay?: number };
    buzz?: OscillatorType; to?: AudioNode;
  }) {
    const V: Record<string, [number, number, number]> = {
      a: [800, 1150, 2900], o: [450, 800, 2830], u: [325, 700, 2530], e: [400, 1700, 2600], i: [300, 2200, 3000],
    };
    const c = this.ctx, t0 = o.t ?? this.now;
    const src = this.tone({ type: o.buzz ?? 'sawtooth', f: o.f, t: t0, a: o.a ?? 0.02, hold: o.hold, d: o.d, peak: o.peak, vib: o.vib });
    const sum = this.gain(1);
    const v0 = V[o.vowel ?? 'u'], v1 = V[o.vowelEnd ?? o.vowel ?? 'u'];
    const end = t0 + (o.a ?? 0.02) + (o.hold ?? 0) + o.d;
    v0.forEach((fr, i) => {
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = [6, 9, 12][i];
      bp.frequency.setValueAtTime(fr, t0); bp.frequency.exponentialRampToValueAtTime(v1[i], end);
      src.connect(bp).connect(this.gain([1, 0.6, 0.25][i] * 3, sum));
    });
    if (o.to) sum.connect(o.to);
    return sum;
  }
  /** A spring: a pitch that wobbles and settles, the cartoon "boing". */
  private boing(o: { f: number; t?: number; d: number; peak: number; wobble?: number; rate?: number; to?: AudioNode; type?: OscillatorType }) {
    const c = this.ctx, t0 = o.t ?? this.now;
    const osc = c.createOscillator(); osc.type = o.type ?? 'triangle';
    osc.frequency.setValueAtTime(o.f * 0.6, t0);
    osc.frequency.exponentialRampToValueAtTime(o.f, t0 + 0.03);
    const lfo = c.createOscillator(); lfo.frequency.setValueAtTime(o.rate ?? 14, t0);
    lfo.frequency.exponentialRampToValueAtTime((o.rate ?? 14) * 0.6, t0 + o.d);
    const lg = c.createGain();
    lg.gain.setValueAtTime((o.wobble ?? 0.25) * o.f, t0);
    lg.gain.exponentialRampToValueAtTime(1, t0 + o.d);
    lfo.connect(lg).connect(osc.frequency);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(o.peak, t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.d);
    osc.connect(g);
    osc.start(t0); osc.stop(t0 + o.d + 0.05); lfo.start(t0); lfo.stop(t0 + o.d + 0.05);
    if (o.to) g.connect(o.to);
    return g;
  }
  /** One sound = a bus that every layer feeds, panned and sent to the room as a whole. */
  private voice(at: At = {}, bus: Bus = 'sfx', wet = 0.18) {
    const g = this.gain(1);
    this.out(g, at, bus, wet);
    return g;
  }

  // ======================================================================
  // THE PLAYER
  // ======================================================================
  /** Blaster bolt: a rubbery laser "pew" with a twang under it. Four flavours, never twice the same. */
  pew(at: At = {}) {
    if (!this.ok('pew', 0.05)) return;
    const v = this.voice(at, 'sfx', 0.12), t = this.now;
    const p = rand(0.92, 1.1) * pick([1, 1, st(2), st(-2)]);
    this.tone({ type: 'square', f: [[0, 1650 * p], [0.11, 360 * p]], d: 0.11, peak: 0.07, lp: 4200, lpEnd: 900, to: v, t });
    this.tone({ type: 'sine', f: [[0, 1250 * p], [0.14, 300 * p]], d: 0.14, peak: 0.16, to: v, t });
    this.tone({ type: 'triangle', f: [[0, 190 * p], [0.12, 120 * p]], d: 0.12, peak: 0.12, vib: { rate: 38, depth: 120 }, to: v, t });
    this.hiss({ t, d: 0.025, peak: 0.08, type: 'highpass', f: 3000, to: v });
  }
  /** Jump: a slide whistle going up. */
  jump(at: At = {}) {
    if (!this.ok('jump', 0.08)) return;
    const v = this.voice(at, 'sfx', 0.1), t = this.now, p = rand(0.94, 1.08);
    this.tone({ type: 'sine', f: [[0, 420 * p], [0.17, 1150 * p]], a: 0.015, d: 0.17, peak: 0.12, vib: { rate: 9, depth: 25 }, to: v, t });
    this.tone({ type: 'sine', f: [[0, 840 * p], [0.17, 2300 * p]], a: 0.015, d: 0.15, peak: 0.015, to: v, t });
    this.hiss({ t, d: 0.09, peak: 0.05, f: 1800, fEnd: 4200, q: 1.5, to: v });
  }
  /** Landing: a soft squish, bigger the harder you came down (0..1). */
  land(hard: number, at: At = {}) {
    if (hard < 0.15 || !this.ok('land', 0.1)) return;
    const v = this.voice(at, 'sfx', 0.08), t = this.now;
    this.hiss({ kind: 'brown', t, d: 0.12 + hard * 0.1, peak: 0.12 + hard * 0.25, type: 'lowpass', f: 600, fEnd: 120, to: v });
    this.tone({ type: 'sine', f: [[0, 140], [0.12, 55]], d: 0.12, peak: 0.1 + hard * 0.2, to: v, t });
    if (hard > 0.6) this.tone({ type: 'sine', f: [[0, 520], [0.07, 260]], d: 0.07, peak: 0.04, to: v, t: t + 0.01 });
  }
  /** Ow: a squeaky toy squeezed, with a little thud. */
  ouch(at: At = {}, big = false) {
    if (!this.ok('ouch', 0.18)) return;
    const v = this.voice(at, 'sfx', 0.15), t = this.now, p = rand(0.9, 1.12) * (big ? 0.85 : 1);
    this.formant({ buzz: 'square', f: [[0, 820 * p], [0.05, 1450 * p], [0.2, 700 * p]], a: 0.01, d: 0.2, peak: 0.09, vowel: 'i', vowelEnd: 'u', to: v, t });
    this.tone({ type: 'sine', f: [[0, 1600 * p], [0.05, 2600 * p], [0.18, 1200 * p]], a: 0.01, d: 0.16, peak: 0.03, to: v, t });
    this.hiss({ kind: 'brown', t, d: 0.1, peak: 0.25, type: 'lowpass', f: 400, to: v });
    this.tone({ type: 'sine', f: [[0, 160], [0.1, 60]], d: 0.1, peak: 0.2, to: v, t });
  }
  /** Seeing stars: three little birds tweeting round your head. */
  dizzy(at: At = {}) {
    if (!this.ok('dizzy', 0.6)) return;
    const v = this.voice(at, 'sfx', 0.25), t = this.now;
    [0, 0.13, 0.27, 0.45].forEach((dt, i) => {
      const f = [2600, 3100, 2800, 3300][i] * rand(0.95, 1.05);
      this.tone({ type: 'sine', f: [[0, f], [0.03, f * 1.25], [0.09, f * 0.9]], a: 0.005, d: 0.09, peak: 0.035, vib: { rate: 30, depth: 60 }, to: v, t: t + dt });
    });
  }
  /** Healed: a bright bell arpeggio, up. */
  heal(at: At = {}) {
    if (!this.ok('heal', 0.3)) return;
    const v = this.voice(at, 'sfx', 0.35), t = this.now;
    [0, 4, 7, 12, 16].forEach((n, i) => this.metal({ f: 784 * st(n), t: t + i * 0.055, d: 0.6, peak: 0.05, ratios: [1, 2.01, 3.0], click: 0.1, to: v }));
  }

  // ======================================================================
  // HITS
  // ======================================================================
  /** A bolt hitting big iron: a frying-pan BONK. `size` 1 is the Mechanic. */
  bonk(at: At = {}, size = 1) {
    if (!this.ok('bonk', 0.045)) return;
    const v = this.voice(at, 'sfx', 0.22), t = this.now, p = rand(0.9, 1.1) / size;
    this.metal({ f: 260 * p, t, d: 0.5, peak: 0.16, ratios: [1, 2.32, 4.25, 6.63, 9.38], bend: 0.97, to: v });
    this.tone({ type: 'sine', f: [[0, 700 * p], [0.07, 160 * p]], d: 0.08, peak: 0.22, to: v, t });
    this.hiss({ kind: 'brown', t, d: 0.08, peak: 0.2, type: 'lowpass', f: 900, to: v });
  }
  /** A bolt on a knight's armour: a lighter, higher tink. */
  tink(at: At = {}) {
    if (!this.ok('tink', 0.04)) return;
    const v = this.voice(at, 'sfx', 0.15), t = this.now, f = rand(900, 1250);
    this.metal({ f, t, d: 0.25, peak: 0.09, ratios: [1, 2.76, 5.4, 8.93], to: v });
    this.tone({ type: 'sine', f: [[0, 900], [0.05, 300]], d: 0.05, peak: 0.08, to: v, t });
  }
  /** Off a shield: the ricochet "pyeeuw". */
  ricochet(at: At = {}) {
    if (!this.ok('rico', 0.05)) return;
    const v = this.voice(at, 'sfx', 0.2), t = this.now, f = rand(2200, 3000);
    this.metal({ f: f * 0.5, t, d: 0.18, peak: 0.06, ratios: [1, 2.76, 5.4], to: v });
    this.tone({ type: 'sine', f: [[0, f], [0.22, f * 0.35]], a: 0.004, d: 0.22, peak: 0.06, vib: { rate: 22, depth: 40 }, to: v, t: t + 0.01 });
  }
  /** A shield shattering like a dinner plate. */
  shatter(at: At = {}) {
    const v = this.voice(at, 'sfx', 0.3), t = this.now;
    this.metal({ f: 520, t, d: 0.5, peak: 0.12, ratios: [1, 2.76, 5.4, 8.93], to: v });
    for (let i = 0; i < 16; i++) {
      const dt = Math.pow(Math.random(), 1.6) * 0.4;
      this.metal({ f: rand(1800, 4200), t: t + dt, d: rand(0.04, 0.12), peak: rand(0.015, 0.04), ratios: [1, 2.3], click: 0.5, to: v });
    }
    this.hiss({ t, d: 0.35, peak: 0.12, type: 'highpass', f: 3000, to: v });
  }
  /** A knight going down: a goofy wah-wah and a pile of pots and pans. */
  knightDown(kind: 'dagger' | 'sword' | 'horse', at: At = {}) {
    const v = this.voice(at, 'sfx', 0.25), t = this.now, p = kind === 'dagger' ? 1.25 : kind === 'sword' ? 1 : 0.8;
    this.formant({ f: [[0, 330 * p], [0.12, 300 * p]], a: 0.015, d: 0.13, peak: 0.07, vowel: 'u', vowelEnd: 'a', vib: { rate: 6, depth: 20 }, to: v, t });
    this.formant({ f: [[0, 260 * p], [0.4, 175 * p]], a: 0.02, hold: 0.12, d: 0.3, peak: 0.07, vowel: 'a', vowelEnd: 'u', vib: { rate: 7, depth: 45, delay: 0.1 }, to: v, t: t + 0.15 });
    const n = kind === 'horse' ? 9 : 6;
    for (let i = 0; i < n; i++) {
      this.metal({ f: rand(420, 1500), t: t + 0.12 + i * rand(0.04, 0.09), d: rand(0.12, 0.3), peak: rand(0.03, 0.07), ratios: [1, 2.76, 5.4, 8.93], to: v });
    }
    this.hiss({ kind: 'brown', t: t + 0.12, d: 0.3, peak: 0.25, type: 'lowpass', f: 500, to: v });
    if (kind === 'horse') this.whinny(at, t + 0.05);
  }
  /** A horse's whinny, done the way a cartoon would. */
  whinny(at: At = {}, t = this.now) {
    if (!this.ok('whinny', 1.2)) return;
    const v = this.voice(at, 'sfx', 0.25);
    this.formant({ buzz: 'sawtooth', f: [[0, 700], [0.1, 1100], [0.7, 520]], a: 0.03, d: 0.7, peak: 0.05, vowel: 'e', vowelEnd: 'a',
      vib: { rate: 15, depth: 140 }, to: v, t });
  }
  /** Clip clop: coconut shells, one hoof. */
  hoof(at: At = {}) {
    if (!this.ok('hoof', 0.1)) return;
    const v = this.voice({ ...at, vol: (at.vol ?? 1) * 0.6 }, 'sfx', 0.1), t = this.now, f = pick([700, 820]) * rand(0.96, 1.04);
    this.tone({ type: 'sine', f: [[0, f], [0.04, f * 0.8]], d: 0.05, peak: 0.08, to: v, t });
    this.hiss({ t, d: 0.03, peak: 0.08, f: f * 1.8, q: 4, to: v });
  }

  // ======================================================================
  // THE KNIGHTS' WEAPONS
  // ======================================================================
  /** Sword slash: a swish through the air. Dagger: a short shink. Lance: a heavy thwoomp. */
  swing(kind: 'dagger' | 'sword' | 'horse', at: At = {}) {
    const v = this.voice({ ...at, vol: (at.vol ?? 1) * (kind === 'dagger' ? 1.8 : 1.3) }, 'sfx', 0.12), t = this.now;
    if (kind === 'dagger') {
      this.hiss({ t, d: 0.08, peak: 0.12, f: 3000, fEnd: 7000, q: 2, to: v });
      this.metal({ f: rand(2400, 2800), t: t + 0.03, d: 0.2, peak: 0.03, ratios: [1, 2.76], to: v });
    } else if (kind === 'sword') {
      this.hiss({ t, a: 0.04, d: 0.16, peak: 0.2, f: 900, fMid: [0.06, 3600], fEnd: 1500, q: 1.6, to: v });
      this.tone({ type: 'sine', f: [[0, 300], [0.18, 160]], a: 0.04, d: 0.16, peak: 0.04, to: v, t });
    } else {
      this.hiss({ t, a: 0.05, d: 0.22, peak: 0.2, f: 400, fMid: [0.08, 1600], fEnd: 600, q: 1.2, to: v });
      this.boing({ f: 150, t: t + 0.1, d: 0.3, peak: 0.08, wobble: 0.3, rate: 16, to: v });
    }
  }

  // ======================================================================
  // THE METAL MECHANIC (Level 1)
  // ======================================================================
  /** He winds up his fire: a kettle coming to the boil and embers sucked into his glove. */
  windup(seconds: number, at: At = {}) {
    const v = this.voice(at, 'sfx', 0.2), t = this.now, d = seconds;
    this.tone({ type: 'sawtooth', f: [[0, 140], [d, 620]], a: d * 0.6, d: d * 0.4 + 0.05, peak: 0.05, lp: 500, lpEnd: 3200, vib: { rate: 7, depth: 30 }, to: v, t });
    this.tone({ type: 'sine', f: [[0, 880], [d, 1760]], a: d * 0.8, d: d * 0.2 + 0.05, peak: 0.025, vib: { rate: 11, depth: 50 }, to: v, t });
    this.hiss({ kind: 'crackle', t, a: d * 0.7, d: d * 0.3 + 0.05, peak: 0.35, type: 'highpass', f: 1200, to: v });
    this.hiss({ t, a: d * 0.9, d: 0.1, peak: 0.07, f: 1500, fEnd: 5000, q: 1.2, to: v });
  }
  /** The wave of fire rolling out: a whoosh and a roar that travel right to left. */
  fireWave(travel = 2.6, fromX = 800, toX = 0, width = 900) {
    const c = this.ctx, t = this.now;
    const v = this.gain(1);
    let tail: AudioNode = v;
    if (c.createStereoPanner) {
      const pn = c.createStereoPanner();
      pn.pan.setValueAtTime((fromX / width) * 1.6 - 0.8, t);
      pn.pan.linearRampToValueAtTime((toX / width) * 1.6 - 0.8, t + travel);
      v.connect(pn); tail = pn;
    }
    const vg = this.gain(0.7); tail.connect(vg); vg.connect(this.sceneBuses.sfx); const w = this.gain(0.25); tail.connect(w); w.connect(this.sceneVerb);
    // the slam
    this.tone({ type: 'sine', f: [[0, 95], [0.4, 38]], d: 0.45, peak: 0.45, to: v, t });
    this.hiss({ kind: 'brown', t, d: 0.4, peak: 0.6, type: 'lowpass', f: 1800, fEnd: 150, to: v, drive: true });
    // the whoosh, then the roar under it
    this.hiss({ kind: 'pink', t, a: 0.08, d: 0.9, peak: 0.4, f: 400, fMid: [0.15, 2400], fEnd: 500, q: 1.1, to: v });
    this.hiss({ kind: 'brown', t, a: 0.15, hold: travel * 0.6, d: travel * 0.4, peak: 0.45, type: 'lowpass', f: 380, q: 2, to: v });
    this.hiss({ kind: 'crackle', t, a: 0.1, hold: travel * 0.5, d: travel * 0.5, peak: 0.45, type: 'highpass', f: 900, to: v });
  }
  /** A knight catches fire: a sizzle and a tiny "yip!" */
  burn(at: At = {}) {
    if (!this.ok('burn', 0.12)) return;
    const v = this.voice({ ...at, vol: (at.vol ?? 1) * 1.8 }, 'sfx', 0.15), t = this.now, f = rand(1100, 1500);
    this.hiss({ kind: 'crackle', t, d: 0.5, peak: 0.35, type: 'highpass', f: 2000, to: v });
    this.hiss({ t, d: 0.4, peak: 0.08, f: 6000, q: 0.8, to: v });
    this.formant({ buzz: 'square', f: [[0, f], [0.04, f * 1.5], [0.12, f * 1.1]], a: 0.005, d: 0.12, peak: 0.05, vowel: 'i', vowelEnd: 'e', to: v, t: t + 0.04 });
  }
  /** He stomps: a huge spring-loaded THOOM, and the ceiling rattles. */
  stomp(at: At = {}) {
    const v = this.voice({ ...at, vol: (at.vol ?? 1) * 0.75 }, 'sfx', 0.35), t = this.now;
    this.tone({ type: 'sine', f: [[0, 85], [0.7, 28]], d: 0.75, peak: 0.6, to: v, t });
    this.hiss({ kind: 'brown', t, d: 0.6, peak: 0.7, type: 'lowpass', f: 1400, fEnd: 90, to: v, drive: true });
    this.metal({ f: 95, t, d: 0.9, peak: 0.1, ratios: [1, 2.32, 4.25], to: v });
    this.boing({ f: 110, t: t + 0.05, d: 0.7, peak: 0.12, wobble: 0.35, rate: 12, to: v, type: 'sine' });
    // grit and bolts rattling down off the ceiling
    for (let i = 0; i < 10; i++) this.metal({ f: rand(1500, 3500), t: t + 0.15 + Math.random() * 0.7, d: 0.06, peak: rand(0.008, 0.025), ratios: [1, 2.7], click: 0.4, to: v });
  }
  /** The ceiling hatches creak open: an old door, stick-slip. */
  creak(at: At = {}) {
    if (!this.ok('creak', 0.4)) return;
    const c = this.ctx, v = this.voice(at, 'sfx', 0.25), t = this.now;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 6; bp.frequency.value = 900;
    const g = this.gain(1); bp.connect(g).connect(v);
    let dt = 0, f = rand(150, 190);
    const len = rand(0.45, 0.65);
    while (dt < len) {
      const step = rand(0.006, 0.02) * (1 + dt);
      const pulse = c.createOscillator(); pulse.type = 'sawtooth'; pulse.frequency.value = f;
      const pg = c.createGain(); pg.gain.setValueAtTime(0.0001, t + dt); pg.gain.exponentialRampToValueAtTime(0.16, t + dt + 0.002);
      pg.gain.exponentialRampToValueAtTime(0.0001, t + dt + step * 0.9);
      pulse.connect(pg).connect(bp); pulse.start(t + dt); pulse.stop(t + dt + step);
      dt += step; f *= rand(0.99, 1.035);
    }
  }
  /** Something falling a long way: a whistle going down. */
  fallWhistle(secs: number, at: At = {}) {
    if (!this.ok('fall', 0.12)) return;
    const v = this.voice({ ...at, vol: (at.vol ?? 1) * 0.8 }, 'sfx', 0.15), t = this.now, f = rand(1700, 2100);
    this.tone({ type: 'sine', f: [[0, f], [secs, f * 0.32]], a: 0.05, hold: secs * 0.7, d: secs * 0.3, peak: 0.045, vib: { rate: 6, depth: 12 }, to: v, t });
  }
  /** A knight landing in a heap of armour. */
  clank(heavy: boolean, at: At = {}) {
    if (!this.ok('clank', 0.06)) return;
    const v = this.voice(at, 'sfx', 0.2), t = this.now;
    this.hiss({ kind: 'brown', t, d: 0.18, peak: heavy ? 0.5 : 0.3, type: 'lowpass', f: 700, fEnd: 120, to: v });
    this.tone({ type: 'sine', f: [[0, heavy ? 110 : 160], [0.15, 50]], d: 0.16, peak: heavy ? 0.35 : 0.2, to: v, t });
    for (let i = 0; i < (heavy ? 5 : 3); i++) this.metal({ f: rand(500, 1400), t: t + i * rand(0.02, 0.06), d: rand(0.1, 0.25), peak: rand(0.03, 0.06), ratios: [1, 2.76, 5.4], to: v });
    if (heavy) this.hoof(at);
  }
  /** He loses the arena: a huge CLANG, a slide whistle down, a gulp, and the furnace door slams. */
  yoink() {
    const v = this.voice({ vol: 0.6 }, 'sfx', 0.35), t = this.now;
    this.metal({ f: 130, t, d: 1.4, peak: 0.22, ratios: [1, 2.32, 4.25, 6.63], bend: 0.95, to: v });
    this.hiss({ kind: 'brown', t, d: 0.4, peak: 0.6, type: 'lowpass', f: 1500, fEnd: 100, to: v, drive: true });
    this.tone({ type: 'sine', f: [[0, 1500], [0.9, 260]], a: 0.03, d: 0.9, peak: 0.12, vib: { rate: 8, depth: 30 }, to: v, t: t + 0.25 });
    // gulp
    this.tone({ type: 'sine', f: [[0, 180], [0.06, 320], [0.2, 90]], a: 0.01, d: 0.2, peak: 0.25, to: v, t: t + 1.2 });
    this.hiss({ kind: 'brown', t: t + 1.2, d: 0.15, peak: 0.3, type: 'lowpass', f: 500, to: v });
    // door slam
    this.metal({ f: 90, t: t + 1.75, d: 1.2, peak: 0.2, ratios: [1, 2.32, 4.25], to: v });
    this.hiss({ kind: 'brown', t: t + 1.75, d: 0.3, peak: 0.7, type: 'lowpass', f: 1200, fEnd: 90, to: v, drive: true });
    this.tone({ type: 'sine', f: [[0, 90], [0.4, 35]], d: 0.45, peak: 0.5, to: v, t: t + 1.75 });
  }

  // ======================================================================
  // THE FURNACE (Level 2)
  // ======================================================================
  /** The firebox door taking a bolt: a deep iron gong. */
  gong(at: At = {}) {
    if (!this.ok('gong', 0.05)) return;
    const v = this.voice(at, 'sfx', 0.3), t = this.now, p = rand(0.95, 1.05);
    this.metal({ f: 118 * p, t, d: 1.1, peak: 0.16, ratios: [1, 1.48, 2.15, 2.9, 4.1], bend: 0.985, to: v, click: 0.5 });
    this.tone({ type: 'sine', f: [[0, 480 * p], [0.08, 140 * p]], d: 0.09, peak: 0.2, to: v, t });
    this.hiss({ kind: 'crackle', t, d: 0.25, peak: 0.3, type: 'highpass', f: 2500, to: v });
  }
  /** The firebox door puffing one smoke cloud: a fat "pfoomp". */
  puff(at: At = {}) {
    const v = this.voice(at, 'sfx', 0.25), t = this.now;
    this.hiss({ kind: 'pink', t, a: 0.02, d: 0.45, peak: 0.5, type: 'lowpass', f: 1400, fEnd: 200, q: 2, to: v });
    this.tone({ type: 'sine', f: [[0, 220], [0.25, 60]], d: 0.28, peak: 0.35, to: v, t });
    this.metal({ f: 210, t, d: 0.3, peak: 0.05, ratios: [1, 2.32], to: v });
  }
  /** Caught in the smoke: cough, cough. */
  cough(at: At = {}) {
    if (!this.ok('cough', 0.5)) return;
    const v = this.voice({ ...at, vol: (at.vol ?? 1) * 1.8 }, 'sfx', 0.15), t = this.now;
    [0, 0.2].forEach((dt, i) => {
      this.hiss({ kind: 'pink', t: t + dt, a: 0.008, d: 0.13, peak: 0.35 - i * 0.08, f: 900, fEnd: 500, q: 2.5, to: v });
      this.formant({ buzz: 'sawtooth', f: [[0, 260], [0.1, 180]], a: 0.008, d: 0.1, peak: 0.03, vowel: 'a', vowelEnd: 'u', to: v, t: t + dt });
    });
  }
  /** A lump of coal coming down the chute: a whistle, then a heavy thunk. */
  coalDrop(at: At = {}) {
    const v = this.voice(at, 'sfx', 0.2), t = this.now;
    this.tone({ type: 'sine', f: [[0, 1500], [0.5, 520]], a: 0.04, d: 0.5, peak: 0.04, vib: { rate: 7, depth: 12 }, to: v, t });
    for (let i = 0; i < 4; i++) this.hiss({ kind: 'brown', t: t + i * 0.06, d: 0.05, peak: 0.1, f: 600, q: 2, to: v });
  }
  coalLand(inFire: boolean, at: At = {}) {
    if (!this.ok('coalLand', 0.08)) return;
    const v = this.voice(at, 'sfx', 0.2), t = this.now;
    this.tone({ type: 'sine', f: [[0, 120], [0.2, 45]], d: 0.22, peak: 0.4, to: v, t });
    this.hiss({ kind: 'brown', t, d: 0.2, peak: 0.45, type: 'lowpass', f: 900, fEnd: 120, to: v });
    if (inFire) this.hiss({ t, a: 0.02, d: 0.6, peak: 0.12, type: 'highpass', f: 4000, to: v });
  }
  /**
   * The coal's fuse: a hissing spark and a cartoon bomb's tick that speeds up
   * and climbs until it bursts. Returns a stop for a lump that never gets there.
   */
  fuse(secs: number, at: At = {}) {
    const c = this.ctx, v = this.voice({ ...at, vol: (at.vol ?? 1) * 0.85 }, 'sfx', 0.12), t = this.now;
    const fizz = this.hiss({ t, a: 0.05, hold: secs, d: 0.05, peak: 0.05, f: 5200, q: 1.5, to: v });
    let dt = 0.08, i = 0;
    while (dt < secs - 0.04) {
      const k = dt / secs;
      this.tone({ type: 'square', f: [[0, 1200 + 900 * k]], d: 0.025, peak: 0.018 + 0.02 * k, lp: 3000, to: v, t: t + dt });
      dt += Math.max(0.055, 0.32 * (1 - k) * (1 - k) + 0.05);
      i++;
    }
    void fizz; void i;
    return () => { try { v.gain.setTargetAtTime(0, c.currentTime, 0.02); } catch { /* gone */ } };
  }
  /** The coal bursting into eight shards: a crunchy pop and a spray of whizzes. */
  coalBurst(at: At = {}) {
    const v = this.voice(at, 'sfx', 0.3), t = this.now;
    this.explosion(0.6, at);
    for (let i = 0; i < 5; i++) {
      const f = rand(1800, 3200);
      this.tone({ type: 'sine', f: [[0, f], [0.25, f * 0.55]], a: 0.01, d: 0.25, peak: 0.02, to: v, t: t + 0.03 + i * 0.025 });
    }
  }
  /** The fire floor: "HOT!" A sizzle and a spring that throws you back up. */
  hotFoot(at: At = {}) {
    if (!this.ok('hot', 0.25)) return;
    const v = this.voice(at, 'sfx', 0.18), t = this.now;
    this.hiss({ t, d: 0.35, peak: 0.25, type: 'highpass', f: 3500, to: v });
    this.hiss({ kind: 'crackle', t, d: 0.4, peak: 0.4, type: 'highpass', f: 1500, to: v });
    this.tone({ type: 'sine', f: [[0, 220], [0.25, 900]], a: 0.01, d: 0.25, peak: 0.12, vib: { rate: 20, depth: 60 }, to: v, t: t + 0.02 });
    this.formant({ buzz: 'square', f: [[0, 900], [0.05, 1600], [0.18, 1300]], a: 0.005, d: 0.18, peak: 0.05, vowel: 'a', vowelEnd: 'i', to: v, t: t + 0.03 });
  }
  /** Any explosion; `size` 0.5 is a coal, 1 a chain blast, 2.5 the big one. */
  explosion(size = 1, at: At = {}) {
    const k = 'boom' + (size > 1.8 ? 'big' : '');
    if (!this.ok(k, 0.04)) return;
    const v = this.voice({ ...at, vol: (at.vol ?? 1) * 0.72 }, 'sfx', 0.3 + Math.min(0.4, size * 0.1)), t = this.now;
    const d = 0.35 + size * 0.45;
    this.hiss({ kind: 'white', t, a: 0.003, d: d * 0.6, peak: 0.4 * Math.min(1.4, size), type: 'lowpass', f: 5000, fEnd: 300, q: 0.8, to: v, drive: true });
    this.hiss({ kind: 'brown', t, a: 0.005, d, peak: 0.55 * Math.min(1.5, size), type: 'lowpass', f: 900, fEnd: 70, to: v, drive: true });
    this.tone({ type: 'sine', f: [[0, 90 / Math.sqrt(size)], [d, 28]], d, peak: 0.45 * Math.min(1.4, size), to: v, t });
    this.hiss({ kind: 'crackle', t: t + 0.05, a: 0.02, d: d * 1.2, peak: 0.3, type: 'highpass', f: 1500, to: v });
  }
  /** A rivet popping out like a bullet: a ping off into the distance. */
  rivet(at: At = {}) {
    if (!this.ok('rivet', 0.07)) return;
    const v = this.voice({ ...at, vol: (at.vol ?? 1) * 0.7 }, 'sfx', 0.3), t = this.now, f = rand(1800, 2600);
    this.tone({ type: 'sine', f: [[0, f], [0.3, f * 0.45]], a: 0.002, d: 0.3, peak: 0.045, to: v, t });
    this.metal({ f: f * 0.6, t, d: 0.1, peak: 0.03, ratios: [1, 2.76], to: v });
  }
  /** Champagne cork: one of the stacks popping off the top. */
  cork(at: At = {}) {
    const v = this.voice(at, 'sfx', 0.3), t = this.now;
    this.tone({ type: 'sine', f: [[0, 400], [0.04, 1200], [0.1, 900]], a: 0.002, d: 0.12, peak: 0.25, to: v, t });
    this.hiss({ t, d: 0.06, peak: 0.25, type: 'highpass', f: 1500, to: v });
    this.tone({ type: 'sine', f: [[0, 600], [0.6, 1800]], a: 0.04, d: 0.6, peak: 0.05, vib: { rate: 9, depth: 30 }, to: v, t: t + 0.1 });
  }
  /** Steam screaming out of the seams: two kettles, rising, for `secs`. */
  steamScream(secs: number, at: At = {}) {
    const v = this.voice(at, 'sfx', 0.3), t = this.now;
    this.tone({ type: 'sine', f: [[0, 1300], [secs, 2300]], a: secs * 0.4, d: secs * 0.6, peak: 0.035, vib: { rate: 6, depth: 35 }, to: v, t });
    this.tone({ type: 'sine', f: [[0, 1650], [secs, 2700]], a: secs * 0.5, d: secs * 0.5, peak: 0.025, vib: { rate: 7.3, depth: 45 }, to: v, t });
    this.hiss({ t, a: secs * 0.5, d: secs * 0.5, peak: 0.16, type: 'highpass', f: 3000, to: v });
  }
  /** A boiler plate coming down into the fire. */
  plateSplash(at: At = {}) {
    if (!this.ok('plate', 0.08)) return;
    const v = this.voice(at, 'sfx', 0.3), t = this.now;
    this.metal({ f: rand(180, 280), t, d: 0.9, peak: 0.1, ratios: [1, 2.32, 4.25, 6.63], to: v });
    this.hiss({ t, a: 0.01, d: 0.8, peak: 0.12, type: 'highpass', f: 3500, to: v });
    this.hiss({ kind: 'crackle', t, d: 0.7, peak: 0.3, type: 'highpass', f: 1500, to: v });
  }
  /** "Awooga": a car horn that says the furnace is angry now. */
  awooga(at: At = {}) {
    const v = this.voice(at, 'sfx', 0.3), t = this.now;
    for (let i = 0; i < 2; i++) {
      const s = t + i * 0.55;
      this.formant({ buzz: 'sawtooth', f: [[0, 220], [0.18, 330], [0.4, 300]], a: 0.03, d: 0.4, peak: 0.08, vowel: 'u', vowelEnd: 'a', to: v, t: s });
      this.formant({ buzz: 'square', f: [[0, 277], [0.18, 415], [0.4, 378]], a: 0.03, d: 0.4, peak: 0.05, vowel: 'u', vowelEnd: 'a', to: v, t: s });
    }
  }

  // ======================================================================
  // STINGERS
  // ======================================================================
  /** You won: a kazoo band's ta-da with a cymbal. */
  fanfare() {
    const v = this.voice({ vol: 0.7 }, 'music', 0.3), t = this.now + 0.05;
    const notes: [number, number, number][] = [[0, 0, 0.12], [0.14, 0, 0.12], [0.28, 0, 0.12], [0.42, 5, 0.35], [0.8, 4, 0.12], [0.94, 5, 0.12], [1.1, 9, 0.75]];
    const root = 349.23;
    for (const [dt, n, len] of notes) {
      const f = root * st(n);
      this.formant({ buzz: 'sawtooth', f: [[0, f * 0.97], [0.03, f]], a: 0.02, hold: len * 0.6, d: len * 0.5, peak: 0.12, vowel: 'o', vowelEnd: 'a', vib: { rate: 6, depth: len > 0.3 ? 30 : 0, delay: 0.1 }, to: v, t: t + dt });
      this.formant({ buzz: 'sawtooth', f: [[0, f * 1.26 * 0.97], [0.03, f * 1.26]], a: 0.02, hold: len * 0.6, d: len * 0.5, peak: 0.06, vowel: 'e', to: v, t: t + dt });
      this.tone({ type: 'triangle', f: [[0, f / 2]], a: 0.01, hold: len * 0.5, d: len * 0.4, peak: 0.12, to: v, t: t + dt });
    }
    // drum roll into a crash
    for (let i = 0; i < 12; i++) this.hiss({ t: t + i * 0.035, d: 0.05, peak: 0.05 + i * 0.008, f: 1800, q: 0.8, to: v });
    this.hiss({ t: t + 1.1, a: 0.003, d: 1.6, peak: 0.18, type: 'highpass', f: 5000, to: v });
    this.metal({ f: 3200, t: t + 1.1, d: 1.2, peak: 0.03, ratios: [1, 1.41, 1.83, 2.6], to: v });
    this.tone({ type: 'sine', f: [[0, 90], [0.3, 45]], d: 0.35, peak: 0.4, to: v, t: t + 1.1 });
  }
  /** You lost: the sad trombone. Wah, wah, wah, waaaah. */
  sadTrombone() {
    const v = this.voice({}, 'music', 0.3), t = this.now + 0.1;
    const steps: [number, number, number][] = [[0, 233.08, 0.32], [0.4, 220, 0.32], [0.8, 207.65, 0.32], [1.2, 196, 1.3]];
    steps.forEach(([dt, f, len], i) => {
      this.formant({ buzz: 'sawtooth', f: [[0, f * 1.03], [0.06, f], [len, i === 3 ? f * 0.94 : f]], a: 0.04, hold: len * 0.6, d: len * 0.4, peak: 0.16,
        vowel: 'u', vowelEnd: 'a', vib: { rate: 5.5, depth: i === 3 ? 60 : 8, delay: i === 3 ? 0.25 : 0 }, to: v, t: t + dt });
    });
  }
  /** "Ding": a round starts. */
  bell(at: At = {}) {
    const v = this.voice(at, 'sfx', 0.35), t = this.now;
    this.metal({ f: 1046, t, d: 1.6, peak: 0.1, ratios: [1, 2.0, 2.76, 5.4], to: v });
  }
  /** Coin: a two-note chime with a sparkle. */
  coin(at: At = {}) {
    if (!this.ok('coin', 0.03)) return;
    const v = this.voice(at, 'sfx', 0.2), t = this.now, p = rand(0.99, 1.01);
    this.tone({ type: 'square', f: [[0, 988 * p]], d: 0.07, peak: 0.05, lp: 5000, to: v, t });
    this.tone({ type: 'square', f: [[0, 1319 * p]], hold: 0.05, d: 0.25, peak: 0.05, lp: 5000, to: v, t: t + 0.07 });
    this.metal({ f: 2637 * p, t: t + 0.07, d: 0.4, peak: 0.03, ratios: [1, 2.0, 3.0], click: 0, to: v });
  }
  /** Power-up / shield on: a whoosh up into a shimmer. */
  powerUp(at: At = {}) {
    const v = this.voice(at, 'sfx', 0.3), t = this.now;
    this.tone({ type: 'triangle', f: [[0, 300], [0.3, 1200]], a: 0.02, d: 0.3, peak: 0.1, vib: { rate: 16, depth: 40 }, to: v, t });
    this.hiss({ t, a: 0.1, d: 0.3, peak: 0.1, f: 1000, fEnd: 6000, q: 1.5, to: v });
    [0, 4, 7, 12].forEach((n, i) => this.metal({ f: 1046 * st(n), t: t + 0.18 + i * 0.05, d: 0.4, peak: 0.03, ratios: [1, 2.0], click: 0, to: v }));
  }
  /** A secret found: a sparkly glissando. */
  sparkle(at: At = {}) {
    const v = this.voice(at, 'sfx', 0.4), t = this.now;
    for (let i = 0; i < 9; i++) this.metal({ f: 1046 * st([0, 2, 4, 7, 9, 12, 14, 16, 19][i]), t: t + i * 0.04, d: 0.6, peak: 0.03, ratios: [1, 2.0, 3.0], click: 0, to: v });
  }
  /** A cartoon pratfall: a slide whistle down and a bonk. */
  pratfall(at: At = {}) {
    const v = this.voice(at, 'sfx', 0.25), t = this.now;
    this.tone({ type: 'sine', f: [[0, 1200], [0.45, 220]], a: 0.02, d: 0.45, peak: 0.1, vib: { rate: 8, depth: 25 }, to: v, t });
    this.bonk(at, 0.7);
  }
  /** Slime: a wet squelch, `size` 0.5 to 1.5. */
  splat(size = 1, at: At = {}) {
    if (!this.ok('splat', 0.06)) return;
    const v = this.voice(at, 'sfx', 0.15), t = this.now;
    this.hiss({ kind: 'pink', t, a: 0.005, d: 0.18 * size, peak: 0.35, f: 700, fEnd: 200, q: 3, to: v });
    this.tone({ type: 'sine', f: [[0, 300 / size], [0.05, 520 / size], [0.18, 120 / size]], a: 0.005, d: 0.18 * size, peak: 0.2, to: v, t });
    this.boing({ f: 200 / size, t: t + 0.02, d: 0.25 * size, peak: 0.06, wobble: 0.4, rate: 18, to: v });
  }
  /** A quick whoosh (dash, roll, swing). */
  whoosh(at: At = {}, len = 0.2) {
    if (!this.ok('whoosh', 0.06)) return;
    const v = this.voice(at, 'sfx', 0.12), t = this.now;
    this.hiss({ kind: 'pink', t, a: len * 0.3, d: len * 0.7, peak: 0.6, f: 500, fMid: [len * 0.4, 2600], fEnd: 700, q: 1.3, to: v });
  }
  /** A punch or body blow: a meaty thwack. */
  thwack(at: At = {}) {
    if (!this.ok('thwack', 0.05)) return;
    const v = this.voice(at, 'sfx', 0.15), t = this.now;
    this.hiss({ t, d: 0.06, peak: 0.35, f: 1800, q: 0.8, to: v });
    this.tone({ type: 'sine', f: [[0, 200], [0.12, 60]], d: 0.13, peak: 0.4, to: v, t });
    this.hiss({ kind: 'brown', t, d: 0.12, peak: 0.3, type: 'lowpass', f: 600, to: v });
  }
  /** A charged blast: a rising whine that lets go with a fat zap. */
  bigZap(at: At = {}) {
    const v = this.voice(at, 'sfx', 0.2), t = this.now;
    this.tone({ type: 'sawtooth', f: [[0, 900], [0.25, 150]], d: 0.25, peak: 0.12, lp: 5000, lpEnd: 600, to: v, t });
    this.tone({ type: 'sine', f: [[0, 1600], [0.3, 200]], d: 0.3, peak: 0.15, to: v, t });
    this.tone({ type: 'triangle', f: [[0, 110], [0.3, 60]], d: 0.3, peak: 0.25, vib: { rate: 30, depth: 200 }, to: v, t });
    this.hiss({ t, d: 0.2, peak: 0.12, f: 2500, fEnd: 600, to: v });
  }
  /** A bubble shield going up. */
  bubble(at: At = {}) {
    if (!this.ok('bubble', 0.2)) return;
    const v = this.voice(at, 'sfx', 0.3), t = this.now;
    this.tone({ type: 'sine', f: [[0, 400], [0.12, 1300]], a: 0.01, d: 0.14, peak: 0.12, to: v, t });
    this.tone({ type: 'sine', f: [[0, 800], [0.2, 1900]], a: 0.02, d: 0.25, peak: 0.04, vib: { rate: 14, depth: 50 }, to: v, t: t + 0.04 });
  }

  /** Stomping on a baddie's head: a springy squash and a pop. */
  squash(at: At = {}) {
    if (!this.ok('squash', 0.06)) return;
    const v = this.voice(at, 'sfx', 0.15), t = this.now;
    this.boing({ f: 330, t, d: 0.3, peak: 0.12, wobble: 0.3, rate: 20, to: v });
    this.hiss({ kind: 'pink', t, a: 0.004, d: 0.12, peak: 0.3, f: 900, fEnd: 250, q: 2, to: v });
    this.tone({ type: 'sine', f: [[0, 180], [0.1, 60]], d: 0.12, peak: 0.3, to: v, t });
    this.tone({ type: 'sine', f: [[0, 500], [0.05, 900]], d: 0.05, peak: 0.06, to: v, t: t + 0.08 });
  }
  /** Ground rumbling: something coming up from below. */
  rumble(secs = 0.6, at: At = {}) {
    if (!this.ok('rumble', 0.25)) return;
    const v = this.voice(at, 'sfx', 0.2), t = this.now;
    this.hiss({ kind: 'brown', t, a: secs * 0.3, d: secs * 0.7, peak: 0.5, type: 'lowpass', f: 220, q: 2, to: v });
    this.tone({ type: 'triangle', f: [[0, 48], [secs, 62]], a: secs * 0.3, d: secs * 0.7, peak: 0.18, vib: { rate: 9, depth: 60 }, to: v, t });
    for (let i = 0; i < 5; i++) this.hiss({ kind: 'brown', t: t + Math.random() * secs, d: 0.05, peak: 0.12, f: 700, q: 3, to: v });
  }
  /** A little pop (seeds, bubbles, a hop). */
  pop(at: At = {}, pitch = 1) {
    if (!this.ok('pop', 0.03)) return;
    const v = this.voice(at, 'sfx', 0.12), t = this.now, f = 500 * pitch * rand(0.9, 1.1);
    this.tone({ type: 'sine', f: [[0, f], [0.02, f * 2.2], [0.07, f * 1.6]], a: 0.002, d: 0.07, peak: 0.16, to: v, t });
    this.hiss({ t, d: 0.02, peak: 0.08, type: 'highpass', f: 2500, to: v });
  }
  /** Rubber stretching: a slimy wind-up, rising. */
  stretch(secs = 0.6, at: At = {}) {
    if (!this.ok('stretch', 0.2)) return;
    const v = this.voice(at, 'sfx', 0.15), t = this.now;
    this.formant({ buzz: 'sawtooth', f: [[0, 120], [secs, 260]], a: 0.05, d: secs, peak: 0.08, vowel: 'u', vowelEnd: 'i', vib: { rate: 11, depth: 40 }, to: v, t });
    this.hiss({ kind: 'pink', t, a: secs * 0.6, d: secs * 0.4, peak: 0.12, f: 500, fEnd: 1500, q: 3, to: v });
  }

  // ======================================================================
  // LOOPS: ambience and music
  // ======================================================================
  /** Stop a named loop (fade seconds). */
  stopLoop(name: string, fade = 0.6) {
    const l = this.loops.get(name);
    if (l) { l.stop(fade); this.loops.delete(name); }
  }
  /**
   * Inside the furnace: a deep roar that breathes, crackle, and the boiler's
   * chuff on the beat of the march. Sits under everything.
   */
  furnaceAmbience() {
    if (this.loops.has('furnace')) return;
    const c = this.ctx, t = this.now;
    const g = this.gain(0.0001); g.connect(this.sceneBuses.amb);
    const w = this.gain(0.15); g.connect(w); w.connect(this.sceneVerb);
    g.gain.exponentialRampToValueAtTime(1, t + 1.5);
    const srcs: AudioScheduledSourceNode[] = [];
    const loopNoise = (buf: AudioBuffer, type: BiquadFilterType, f: number, q: number, vol: number, lfoRate = 0, lfoDepth = 0, rate = 1) => {
      const s = c.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate;
      const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
      const vg = this.gain(vol);
      s.connect(fl).connect(vg).connect(g);
      if (lfoRate) {
        const l = c.createOscillator(); l.frequency.value = lfoRate;
        const lg = this.gain(lfoDepth); l.connect(lg).connect(fl.frequency); l.start(t); srcs.push(l);
        const l2 = c.createOscillator(); l2.frequency.value = lfoRate * 0.37;
        const lg2 = this.gain(vol * 0.4); l2.connect(lg2).connect(vg.gain); l2.start(t); srcs.push(l2);
      }
      s.start(t, Math.random()); srcs.push(s);
    };
    loopNoise(this.brown, 'lowpass', 170, 1.2, 0.2, 0.23, 60);
    loopNoise(this.pink, 'bandpass', 520, 0.8, 0.035, 0.31, 200);
    loopNoise(this.crackle, 'highpass', 1400, 0.7, 0.1, 0, 0, 0.9);
    loopNoise(this.crackle, 'bandpass', 600, 1, 0.08, 0, 0, 0.6);
    this.loops.set('furnace', { stop: (fade = 0.6) => {
      const n = this.now; g.gain.cancelScheduledValues(n); g.gain.setTargetAtTime(0.0001, n, fade / 3);
      for (const s of srcs) { try { s.stop(n + fade + 0.1); } catch { /* ok */ } }
    } });
  }

  /**
   * The Metal Mechanic's march: a tuba oompah, an accordion "pah", an anvil on
   * the backbeat and a kazoo tune every other time round. `level` 2 is the
   * furnace: up a step, faster, with the boiler chuffing along.
   */
  march(level: 1 | 2) {
    this.stopLoop('march', 0.4);
    const c = this.ctx;
    const bpm = level === 1 ? 126 : 138;
    const beat = 60 / bpm;
    const key = level === 1 ? 110 : 110 * st(2); // A, then B
    // a minor oompah: i, iv, i, V
    const bars: { root: number; chord: number[] }[] = [
      { root: 0, chord: [0, 3, 7] }, { root: 5, chord: [5, 8, 12] }, { root: 0, chord: [0, 3, 7] }, { root: 7, chord: [7, 11, 14] },
      { root: 0, chord: [0, 3, 7] }, { root: 5, chord: [5, 8, 12] }, { root: 7, chord: [7, 11, 14] }, { root: 0, chord: [0, 3, 7] },
    ];
    // kazoo tune, in eighths: [beat in bar-pair, semitone above key*4, length in beats]
    const tune: [number, number, number][] = [
      [0, 12, 1], [1, 15, 0.5], [1.5, 14, 0.5], [2, 12, 1], [3, 7, 1],
      [4, 8, 1], [5, 12, 0.5], [5.5, 10, 0.5], [6, 8, 1.5], [7.5, 7, 0.5],
      [8, 12, 1], [9, 15, 0.5], [9.5, 17, 0.5], [10, 19, 1], [11, 15, 1],
      [12, 14, 1], [13, 11, 1], [14, 12, 2],
    ];
    const bus = this.gain(0.0001); bus.connect(this.sceneBuses.music);
    const wet = this.gain(0.12); bus.connect(wet); wet.connect(this.sceneVerb);
    bus.gain.exponentialRampToValueAtTime(1, this.now + 1);
    let next = this.now + 0.1, barN = 0, alive = true;
    const scheduleBar = (t0: number, n: number) => {
      const b = bars[n % bars.length];
      const cycle = Math.floor(n / bars.length);
      for (let k = 0; k < 4; k++) {
        const t = t0 + k * beat;
        if (k % 2 === 0) {
          // oom: tuba
          const f = key / 2 * st(b.root + (k === 2 ? 7 : 0) - (k === 2 && b.root >= 5 ? 12 : 0));
          this.tone({ type: 'sawtooth', f: [[0, f * 0.97], [0.03, f]], a: 0.015, hold: beat * 0.35, d: beat * 0.35, peak: 0.16, lp: 700, lpEnd: 250, q: 2, drive: true, to: bus, t });
          this.tone({ type: 'sine', f: [[0, f]], a: 0.01, hold: beat * 0.3, d: beat * 0.3, peak: 0.12, to: bus, t });
        } else {
          // pah: accordion chord
          for (const n2 of b.chord) {
            const f = key * st(n2);
            this.tone({ type: 'square', f: [[0, f]], a: 0.01, hold: beat * 0.18, d: beat * 0.2, peak: 0.022, lp: 2400, detune: rand(-8, 8), to: bus, t });
            this.tone({ type: 'sawtooth', f: [[0, f]], a: 0.01, hold: beat * 0.18, d: beat * 0.2, peak: 0.012, lp: 2000, detune: rand(4, 12), to: bus, t });
          }
          // anvil on the backbeat
          if (k === 3) this.metal({ f: 1180, t, d: 0.35, peak: 0.03, ratios: [1, 2.76, 5.4, 8.93], click: 0.4, to: bus });
          else this.hiss({ t, d: 0.06, peak: 0.05, type: 'highpass', f: 6000, to: bus });
        }
        // bass drum on 1 and 3
        if (k % 2 === 0) {
          this.tone({ type: 'sine', f: [[0, 110], [0.12, 45]], d: 0.16, peak: 0.28, to: bus, t });
        }
        if (level === 2) {
          // the boiler chuffs on every beat, on the off-beats too
          for (const off of [0, 0.5]) this.hiss({ kind: 'pink', t: t + off * beat, a: 0.01, d: beat * 0.32, peak: off ? 0.05 : 0.09, f: 1400, fEnd: 500, q: 1.2, to: bus });
        }
      }
      // the kazoo tune on alternate passes, a few bars in
      if (cycle % 2 === 1) {
        const half = (n % bars.length) % 4; // tune is 4 bars long
        for (const [bt, semi, len] of tune) {
          if (bt < half * 4 || bt >= half * 4 + 4) continue;
          const t = t0 + (bt - half * 4) * beat, f = key * 2 * st(semi - 12);
          this.formant({ buzz: 'sawtooth', f: [[0, f * 0.98], [0.04, f]], a: 0.02, hold: len * beat * 0.55, d: len * beat * 0.35, peak: 0.07, vowel: 'u', vowelEnd: 'o',
            vib: { rate: 5.8, depth: len >= 1 ? 25 : 0, delay: 0.12 }, to: bus, t });
        }
      }
    };
    const tick = () => {
      if (!alive) return;
      // offline (rendering to a file) there is no clock to tick, so schedule it all now
      const ahead = this.ctx instanceof AudioContext ? 0.6 : 32;
      while (next < this.now + ahead) { scheduleBar(next, barN++); next += beat * 4; }
    };
    tick();
    const id = window.setInterval(tick, 200);
    void c;
    this.loops.set('march', { stop: (fade = 0.4) => {
      alive = false; window.clearInterval(id);
      const n = this.now; bus.gain.cancelScheduledValues(n); bus.gain.setTargetAtTime(0.0001, n, fade / 3);
      window.setTimeout(() => { try { bus.disconnect(); wet.disconnect(); } catch { /* ok */ } }, (fade + 3) * 1000);
    } });
  }
}

let kit: GoofyKit | null = null;
let closeTimer = 0;

/** The shared kit, made on first use. Call from a click or key so the browser lets it start. */
export function goofy(): GoofyKit | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!kit || kit.ctx.state === 'closed') kit = new GoofyKit();
  } catch { return null; }
  window.clearTimeout(closeTimer);
  kit.resume();
  return kit;
}
/** Leaving Vibe Quest altogether: close the context (browsers cap how many can be open). */
export function closeGoofy() {
  window.clearTimeout(closeTimer);
  if (!kit) return;
  const k = kit; kit = null;
  k.endScene();
  window.setTimeout(() => { void (k.ctx as AudioContext).close().catch(() => {}); }, 400);
}
/** A screen that plays sounds holds the kit while it is up. */
export function holdGoofy(): GoofyKit | null {
  const k = goofy();
  if (k) { k.users++; window.clearTimeout(closeTimer); }
  return k;
}
/** And lets go when it unmounts: its scene fades, and the context closes when nobody holds it. */
export function releaseGoofy() {
  if (!kit) return;
  kit.endScene();
  kit.users = Math.max(0, kit.users - 1);
  if (kit.users === 0) {
    const k = kit;
    window.clearTimeout(closeTimer);
    closeTimer = window.setTimeout(() => { if (k.users === 0) { void (k.ctx as AudioContext).close().catch(() => {}); if (kit === k) kit = null; } }, 1500);
  }
}
