/**
 * The photoreal rooms' sounds, all made here: the piano that plays itself (or,
 * through a brass horn, the record somebody made of it), ice in a glass, a whale
 * through the hull, and (only if Calm sounds is off) the sea on the other side of
 * the glass. Nothing starts until you ask for it.
 */
import { trustAudioContext } from "@/lib/audioSafety";
import { calmSounds } from "@/lib/worldSound";

export interface LoungeAudio { toggle(): void; playing(): boolean; /** How far down each of the 88 keys is. */ keys(): Float32Array; ice(): void; /** A whale, heard through iron. */ song(): void; /** A heavy door: the latch, the hinge, and the evening air behind it (not if you are out in it already). `lead` skips the reach for the lever. */ door(lead?: number, air?: boolean): void; /** It falls to behind you. */ shut(): void; /** The map waking, shutting, finding a place, noticing one. */ desk(what: "open" | "shut" | "pick" | "tick"): void; listen(x: number, z: number, yaw: number): void; dispose(): void }

/**
 * A slow waltz, ours. Each bar: the bass, the chord laid on beats two and
 * three, then the tune as [beat, note, beats]. Numbers are MIDI notes.
 */
type Bar = [number, number[], [number, number, number][]];
const A: Bar[] = [
  [43, [59, 62, 66], []], [38, [57, 61, 66], []], [43, [59, 62, 66], []], [38, [57, 61, 66], []],
  [43, [59, 62, 66], [[1, 74, 1], [2, 78, 1]]], [38, [57, 61, 66], [[0, 81, 2], [2, 79, 1]]], [43, [59, 62, 66], [[0, 78, 1], [1, 74, 2]]], [38, [57, 61, 66], [[0, 76, 3]]],
  [40, [59, 62, 67], [[1, 71, 1], [2, 74, 1]]], [45, [55, 61, 64], [[0, 79, 1.5], [1.5, 78, 1.5]]], [42, [57, 61, 64], [[0, 76, 1], [1, 73, 2]]], [47, [57, 62, 66], [[0, 74, 3]]],
];
const B: Bar[] = [
  [40, [59, 62, 67], [[0, 83, 2], [2, 81, 1]]], [45, [55, 61, 67], [[0, 79, 1], [1, 76, 2]]], [42, [57, 61, 64], [[0, 81, 2], [2, 79, 1]]], [47, [57, 62, 66], [[0, 78, 3]]],
  [43, [58, 62, 67], [[1, 79, 1], [2, 82, 1]]], [38, [57, 62, 66], [[0, 81, 2], [2, 78, 1]]], [45, [55, 61, 64], [[0, 76, 1], [1, 78, 1], [2, 73, 1]]], [38, [57, 62, 66], [[0, 74, 3]]],
];
const TUNE: Bar[] = [...A, ...B, ...A.slice(4), ...B.slice(4)];
const BEAT = 60 / 66;

interface Note { t: number; n: number; d: number; v: number }
export function score(): { notes: Note[]; length: number } {
  const notes: Note[] = []; let t = 0;
  TUNE.forEach(([bass, chord, tune], i) => {
    // Nobody plays a waltz to the clock: bars lean, phrases breathe.
    const beat = BEAT * (1 + (i % 4 === 3 ? 0.07 : 0) + 0.018 * Math.sin(i * 2.4)); const h = (k: number) => ((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1) * 0.5;
    notes.push({ t: t + 0.012 * h(1), n: bass, d: beat * 2.9, v: 0.42 + 0.05 * h(2) });
    chord.forEach((n, k) => notes.push({ t: t + beat + k * 0.013 + 0.01 * h(3 + k), n, d: beat * 1.9, v: 0.24 + 0.05 * h(6 + k) }));
    tune.forEach(([b, n, d], k) => notes.push({ t: t + b * beat + 0.02 + 0.014 * h(9 + k), n, d: d * beat * 1.04, v: 0.6 + 0.12 * h(12 + k) }));
    t += beat * 3;
  });
  return { notes, length: t + 2.5 };
}

/** Where the music stands, and whether it is a gramophone. */
export interface Music { at: readonly [number, number]; horn?: boolean }
export function createLoungeAudio(music: Music = { at: [-3.4, 2.35] }): LoungeAudio {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const down = new Float32Array(88); let on = false, at = 0, next = 0, timer = 0, dead = false; const { notes, length } = score(); notes.sort((a, b) => a.t - b.t);
  let ac: AudioContext | null = null; let struck: AudioNode, groove: GainNode | null = null; let bus: GainNode, dry: StereoPannerNode, piano: GainNode, wet: GainNode, sea: GainNode | null = null; const live = new Set<{ g: GainNode; o: AudioScheduledSourceNode[] }>(); let sounding: { n: number; a: number; b: number }[] = [];
  const noise = (c: AudioContext, s: number) => { const b = c.createBuffer(1, c.sampleRate * s, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; };
  function open(): AudioContext {
    if (ac) { if (ac.state === "suspended") void ac.resume(); return ac; }
    const c = new Ctx(); ac = c; trustAudioContext(c); bus = c.createGain(); bus.gain.value = 0.8; const lim = c.createDynamicsCompressor(); lim.threshold.value = -14; lim.ratio.value = 3; bus.connect(lim).connect(c.destination);
    piano = c.createGain(); dry = c.createStereoPanner(); struck = piano; piano.connect(dry).connect(bus); if (music.horn) struck = horn(c, piano);
    // A wood panelled room, twelve metres by nine, with a rug in it.
    const L = Math.floor(c.sampleRate * 1.5), ir = c.createBuffer(2, L, c.sampleRate); for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); let lp = 0; for (let i = 0; i < L; i++) { const t = i / c.sampleRate; const a = 0.55 * Math.exp(-t * 9); lp += ((Math.random() * 2 - 1) - lp) * (a + 0.08); d[i] = t < 0.011 ? 0 : lp * Math.exp(-t * 4.6); } for (const [ms, g] of [[13, 0.5], [19, 0.42], [27, 0.36], [36, 0.25]]) d[Math.floor(((ms + k * 2.3) / 1000) * c.sampleRate)] += g; }
    const rev = c.createConvolver(); rev.buffer = ir; wet = c.createGain(); wet.gain.value = 0.34; piano.connect(rev).connect(wet).connect(bus);
    if (!calmSounds()) { const s = c.createBufferSource(); s.buffer = noise(c, 7); s.loop = true; const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 420; sea = c.createGain(); sea.gain.value = 0; const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 0.11; lg.gain.value = 0.008; l.connect(lg).connect(sea.gain); s.connect(f).connect(sea).connect(bus); s.start(); l.start(); }
    return c;
  }
  /** An old shellac record: no bottom, no top, a hump where the horn rings, a little too loud for the needle, never quite round, and dust in the groove. */
  function horn(c: AudioContext, out: AudioNode): AudioNode {
    const f = (type: BiquadFilterType, hz: number, q: number, gain = 0) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = hz; n.Q.value = q; n.gain.value = gain; return n; };
    const into = c.createGain(), wow = c.createDelay(0.1), sway = c.createOscillator(), deep = c.createGain(), hot = c.createWaveShaper(), curve = new Float32Array(257); into.gain.value = 1.7; wow.delayTime.value = 0.03; sway.frequency.value = 78 / 60; deep.gain.value = 0.00042; sway.connect(deep).connect(wow.delayTime); sway.start();
    for (let i = 0; i < 257; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 1.5 + 0.12) - Math.tanh(0.12); } hot.curve = curve;
    into.connect(f("highpass", 290, 0.8)).connect(wow); const ring = f("peaking", 1150, 1.4, 7), top = f("lowpass", 3300, 0.9); wow.connect(hot).connect(ring).connect(f("peaking", 2300, 2, 4)).connect(top).connect(out);
    const s = c.createBufferSource(), b = c.createBuffer(1, c.sampleRate * (240 / 78), c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * 0.010;
    for (let i = 0; i < 95; i++) { const at = Math.floor(Math.random() * (d.length - 60)), a = 0.04 + 0.3 * Math.random() ** 6; for (let k = 0; k < 50; k++) d[at + k] += a * Math.exp(-k / 7) * (k % 2 ? -1 : 1); }
    s.buffer = b; s.loop = true; groove = c.createGain(); groove.gain.value = 0; s.connect(groove).connect(ring); s.start(); return into;
  }
  /** One struck string: stretched partials, each dying at its own pace, and the hammer's knock. */
  function strike(c: AudioContext, t: number, n: number, d: number, v: number): void {
    const f = 440 * 2 ** ((n - 69) / 12); const g = c.createGain(); const os: AudioScheduledSourceNode[] = []; const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.setValueAtTime(Math.min(9000, 900 + f * (2.5 + v * 6)), t); lp.frequency.exponentialRampToValueAtTime(Math.min(4000, 500 + f * 2.2), t + 1.6); lp.connect(g); g.connect(struck);
    const long = 5.5 * 2 ** (-(n - 48) / 22), B = 0.00028 * 2 ** ((n - 60) / 14), stop = t + d + 0.7; const N = n > 76 ? 4 : n > 60 ? 6 : 9;
    for (let k = 1; k <= N; k++) {
      const fk = f * k * Math.sqrt(1 + B * k * k); if (fk > 9000) break; const amp = (v * Math.pow(k, -1.25 - (1 - v) * 0.9) * (k === 7 ? 0.35 : 1) * 0.30) / (1 + (n - 40) * 0.008);
      for (const cents of k < 3 ? [-0.7, 0.9] : [0]) { const o = c.createOscillator(), e = c.createGain(); o.frequency.value = fk; o.detune.value = cents; const T = Math.max(0.12, long / (1 + 0.42 * (k - 1))); const a = k < 3 ? amp / 2 : amp; e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(a, t + 0.004 + 0.003 * (1 - v)); e.gain.setTargetAtTime(a * 0.32, t + 0.01, T * 0.16); e.gain.setTargetAtTime(0, t + 0.01 + T * 0.4, T * 0.55); o.connect(e).connect(lp); o.start(t); o.stop(stop); os.push(o); }
    }
    const kn = c.createBufferSource(); kn.buffer = (knock ??= noise(c, 0.06)); const kf = c.createBiquadFilter(), kg = c.createGain(); kf.type = "bandpass"; kf.frequency.value = 260 + n * 9; kf.Q.value = 1.1; kg.gain.setValueAtTime(v * 0.05, t); kg.gain.exponentialRampToValueAtTime(1e-4, t + 0.05); kn.connect(kf).connect(kg).connect(g); kn.start(t); kn.stop(t + 0.06);
    g.gain.setValueAtTime(1, t); g.gain.setTargetAtTime(0, t + d, 0.13); const e = { g, o: os }; live.add(e); os[0].onended = () => { live.delete(e); g.disconnect(); }; sounding.push({ n, a: t, b: t + d * 0.92 });
  }
  let knock: AudioBuffer | null = null, sung = 0;
  const pump = () => { if (!on || !ac || dead) return; while (next < notes.length && at + notes[next].t < ac.currentTime + 0.6) { const q = notes[next++]; strike(ac, Math.max(ac.currentTime + 0.01, at + q.t), q.n, q.d, q.v); } if (next >= notes.length && ac.currentTime > at + length) { at += length + 1.5; next = 0; } sounding = sounding.filter((s) => s.b > ac!.currentTime - 0.1); };
  return {
    toggle() { const c = open(); on = !on; groove?.gain.setTargetAtTime(on ? 0.5 : 0, c.currentTime + (on ? 0.1 : 0), 0.05); if (on) { at = c.currentTime + 0.5; next = 0; pump(); timer = window.setInterval(pump, 180); } else { clearInterval(timer); for (const e of live) { e.g.gain.cancelScheduledValues(c.currentTime); e.g.gain.setTargetAtTime(0, c.currentTime, 0.12); } sounding = []; } },
    playing: () => on,
    keys() { down.fill(0); if (ac && on) for (const s of sounding) if (s.a <= ac.currentTime && s.b > ac.currentTime) { const k = s.n - 21; if (k >= 0 && k < 88) down[k] = 1; } return down; },
    ice() { const c = open(); for (const [dt, f, a] of [[0, 3150, 1], [0.09, 4020, 0.7], [0.15, 3560, 0.5], [0.31, 4480, 0.32]]) for (const [m, g] of [[1, 1], [2.32, 0.5], [3.9, 0.22]]) { const o = c.createOscillator(), e = c.createGain(), t = c.currentTime + 0.02 + dt; o.frequency.value = f * m; e.gain.setValueAtTime(0.028 * a * g, t); e.gain.exponentialRampToValueAtTime(1e-5, t + 0.22 / m); o.connect(e).connect(bus); o.start(t); o.stop(t + 0.3); } },
    song() {
      const c = open(), t0 = c.currentTime + 0.15; if (t0 < sung) return; sung = t0 + 11;
      const out = c.createGain(), lp = c.createBiquadFilter(), far = c.createConvolver(), n = Math.floor(c.sampleRate * 4), ir = c.createBuffer(2, n, c.sampleRate); lp.type = "lowpass"; lp.frequency.value = 760; lp.Q.value = 0.6;
      for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); let s = 0; for (let i = 0; i < n; i++) { s += (Math.random() * 2 - 1 - s) * 0.22; d[i] = s * Math.exp((-i / c.sampleRate) * 1.5); } } far.buffer = ir;
      const near = c.createGain(); near.gain.value = 0.35; out.gain.value = 0.95; out.connect(lp); lp.connect(near).connect(bus); lp.connect(far).connect(bus);
      // Each call: when, how long, how loud, and the pitches it slides through.
      for (const [at, long, a, ...hz] of [[0, 2.3, 0.10, 150, 132, 205, 188], [2.7, 1.5, 0.07, 240, 330, 262], [4.5, 2.9, 0.11, 118, 96, 104, 72], [7.7, 1.1, 0.05, 290, 420], [8.9, 1.9, 0.06, 250, 172, 196]])
        for (const [m, g] of [[1, 1], [2, 0.42], [3, 0.2], [4.02, 0.08]]) {
          const o = c.createOscillator(), e = c.createGain(), t = t0 + at; o.frequency.setValueAtTime(hz[0] * m, t); hz.slice(1).forEach((h, i) => o.frequency.exponentialRampToValueAtTime(h * m, t + (long * (i + 1)) / (hz.length - 1)));
          e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(a * g, t + long * 0.25); e.gain.setValueAtTime(a * g, t + long * 0.6); e.gain.linearRampToValueAtTime(0, t + long); o.connect(e).connect(out); o.start(t); o.stop(t + long + 0.05);
        }
    },
    desk(what) {
      const c = open(), t = c.currentTime + 0.01; const ping = (at: number, f: number, a: number, long: number, to = f) => { const o = c.createOscillator(), e = c.createGain(); o.frequency.setValueAtTime(f, t + at); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + at + long * 0.8); e.gain.setValueAtTime(0, t + at); e.gain.linearRampToValueAtTime(a, t + at + Math.min(0.03, long / 4)); e.gain.exponentialRampToValueAtTime(1e-5, t + at + long); o.connect(e).connect(bus); e.connect(wet); o.start(t + at); o.stop(t + at + long + 0.05); };
      const air = (from: number, to: number, a: number, long: number) => { const s = c.createBufferSource(), f = c.createBiquadFilter(), e = c.createGain(); s.buffer = noise(c, long); f.type = "bandpass"; f.Q.value = 2.2; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + long); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(a, t + long * 0.4); e.gain.linearRampToValueAtTime(0, t + long); s.connect(f).connect(e).connect(bus); s.start(t); };
      if (what === "open") { ping(0, 62, 0.12, 2.4, 93); air(260, 3400, 0.05, 1.9); [587, 880, 1175, 1760].forEach((f, i) => ping(0.35 + i * 0.16, f, 0.022, 1.5)); }
      if (what === "shut") { air(2600, 240, 0.035, 0.6); ping(0, 880, 0.018, 0.5, 440); }
      if (what === "pick") { ping(0, 1175, 0.024, 0.7); ping(0.07, 1760, 0.016, 0.9); } if (what === "tick") ping(0, 2350, 0.006, 0.07);
    },
    shut() {
      const c = open(), t = c.currentTime + 0.01; for (const [at, hz, q, a, long] of [[0, 105, 1, 0.7, 0.2], [0.03, 620, 3, 0.2, 0.07], [0.09, 2300, 6, 0.08, 0.05]]) { const s = c.createBufferSource(), e = c.createGain(), n = c.createBiquadFilter(); n.type = "bandpass"; n.frequency.value = hz; n.Q.value = q; s.buffer = noise(c, long); e.gain.setValueAtTime(a, t + at); e.gain.exponentialRampToValueAtTime(1e-4, t + at + long); s.connect(n).connect(e).connect(bus); s.start(t + at); }
    },
    door(lead = 0, air = true) {
      const c = open(), t = c.currentTime + 0.01 - Math.min(lead, 0.5); const f = (type: BiquadFilterType, hz: number, q = 0.7) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = hz; n.Q.value = q; return n; };
      const hit = (at: number, hz: number, q: number, a: number, long: number) => { const s = c.createBufferSource(), e = c.createGain(); s.buffer = noise(c, long); e.gain.setValueAtTime(a, t + at); e.gain.exponentialRampToValueAtTime(1e-4, t + at + long); s.connect(f("bandpass", hz, q)).connect(e).connect(bus); s.start(t + at); };
      // Brass lever, the bolt drawing back, the seal letting go.
      hit(0.5, 2100, 5, 0.22, 0.05); hit(0.62, 900, 3, 0.35, 0.08); hit(0.68, 3300, 8, 0.1, 0.12); hit(0.95, 130, 1.2, 0.8, 0.22);
      if (!air) return;
      // Air and water, opening up as the gap does.
      const s = c.createBufferSource(), lp = f("lowpass", 240), hp = f("highpass", 90), e = c.createGain(); s.buffer = noise(c, 4); lp.frequency.setValueAtTime(240, t + 0.9); lp.frequency.exponentialRampToValueAtTime(3800, t + 2.7); e.gain.setValueAtTime(0, t + 0.9); e.gain.linearRampToValueAtTime(0.075, t + 2.5); e.gain.linearRampToValueAtTime(0.09, t + 3.4); e.gain.linearRampToValueAtTime(0, t + 3.9); s.connect(hp).connect(lp).connect(e).connect(bus); s.start(t + 0.9); s.stop(t + 4);
      // One gull, a long way off.
      for (const [at, a] of [[2.35, 0.012], [2.72, 0.008]]) for (const [m, g] of [[1, 1], [2, 0.5]]) { const o = c.createOscillator(), v = c.createGain(); o.frequency.setValueAtTime(1250 * m, t + at); o.frequency.exponentialRampToValueAtTime(1720 * m, t + at + 0.07); o.frequency.exponentialRampToValueAtTime(980 * m, t + at + 0.27); v.gain.setValueAtTime(0, t + at); v.gain.linearRampToValueAtTime(a * g, t + at + 0.05); v.gain.linearRampToValueAtTime(0, t + at + 0.29); o.connect(v).connect(bus); o.start(t + at); o.stop(t + at + 0.3); }
      for (const at of [2.1, 2.62, 3.14]) hit(at, 170, 1.5, 0.3, 0.1);
    },
    listen(x, z, yaw) {
      if (!ac) return; const dx = music.at[0] - x, dz = music.at[1] - z, d = Math.hypot(dx, dz); const t = ac.currentTime; piano.gain.setTargetAtTime(Math.min(1, 1.9 / (0.9 + d * 0.55)), t, 0.1); wet.gain.setTargetAtTime(0.26 + Math.min(0.3, d * 0.05), t, 0.1);
      dry.pan.setTargetAtTime(d > 0.3 ? Math.max(-0.7, Math.min(0.7, ((dx * Math.sin(yaw) - dz * Math.cos(yaw)) / d) * 0.7)) : 0, t, 0.08); sea?.gain.setTargetAtTime(0.012 + 0.02 * Math.max(0, (-x - 1) / 5), t, 0.3);
    },
    dispose() { dead = true; clearInterval(timer); void ac?.close().catch(() => undefined); ac = null; },
  };
}
