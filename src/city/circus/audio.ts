/**
 * The Vibe Circus's sound, all synthesised: a steam calliope playing an
 * original waltz (oom-pah-pah under a bright pipe melody), and the noises of
 * the show: the crowd, a roar, a trumpet, a drum roll, a cymbal, a balloon
 * popping, a knife thunking into wood.
 *
 * Nothing plays until you come near; `setLevel(0)` lets it all fall silent
 * and the context is suspended after a few quiet seconds.
 */

const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/**
 * The tune, in beats of a 3/4 bar at 168 BPM. Each entry is [midi, beats];
 * 0 is a rest. Sixteen bars, then round again. Written for this, in C.
 */
const TUNE: Array<[number, number]> = [
  [67, 1], [72, 1], [76, 1], [79, 2], [76, 1], [74, 1], [72, 1], [71, 1], [72, 3],
  [69, 1], [72, 1], [77, 1], [81, 2], [77, 1], [76, 1], [74, 1], [72, 1], [74, 3],
  [67, 1], [71, 1], [74, 1], [77, 2], [74, 1], [79, 1], [77, 1], [76, 1], [74, 2], [71, 1],
  [72, 1], [76, 1], [79, 1], [84, 2], [79, 1], [76, 1], [74, 1], [71, 1], [72, 3],
];
/** One chord root per bar, sixteen bars: C C F F G G C C, twice. */
const BASS = [48, 48, 53, 53, 55, 55, 48, 48, 48, 48, 53, 53, 55, 55, 48, 48];
const CHORD: Record<number, number[]> = { 48: [60, 64, 67], 53: [60, 65, 69], 55: [59, 62, 67] };
const BPM = 168;

export interface CircusAudio {
  setLevel(v: number): void;
  setMuted(m: boolean): void;
  cheer(big?: boolean): void;
  gasp(): void;
  roar(): void;
  trumpet(): void;
  drumroll(sec: number): void;
  cymbal(): void;
  pop(): void;
  thunk(): void;
  whoosh(): void;
  splash(): void;
  blocked(): boolean;
  dispose(): void;
}

export function createCircusAudio(): CircusAudio {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let music: GainNode | null = null;
  let fx: GainNode | null = null;
  let noise: AudioBuffer | null = null;
  let level = 0;
  let muted = false;
  let timer = 0;
  let quietSince = 0;
  let nextNote = 0;
  let noteI = 0;
  let beat = 0;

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
    music = c.createGain();
    music.gain.value = 0.32;
    music.connect(master);
    fx = c.createGain();
    fx.gain.value = 0.8;
    fx.connect(master);
    noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    if (c.state !== "running") {
      window.addEventListener("pointerdown", wake);
      window.addEventListener("keydown", wake);
    }
    nextNote = c.currentTime + 0.1;
    timer = window.setInterval(schedule, 120);
    return c;
  };

  /** A calliope pipe: a square and a sine an octave up, with a steamy wobble. */
  const pipe = (m: number, t: number, dur: number, vol: number) => {
    if (!ctx || !music) return;
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    o1.type = "square";
    o2.type = "sine";
    o1.frequency.value = hz(m);
    o2.frequency.value = hz(m + 12);
    const vib = ctx.createOscillator();
    vib.frequency.value = 6.2;
    const vg = ctx.createGain();
    vg.gain.value = hz(m) * 0.008;
    vib.connect(vg);
    vg.connect(o1.frequency);
    vg.connect(o2.frequency);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 2600;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.02);
    g.gain.setValueAtTime(vol * 0.85, t + dur * 0.7);
    g.gain.linearRampToValueAtTime(0, t + dur);
    const g2 = ctx.createGain();
    g2.gain.value = 0.5;
    o1.connect(lp);
    o2.connect(g2);
    g2.connect(lp);
    lp.connect(g);
    g.connect(music);
    for (const o of [o1, o2, vib]) {
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  };

  const schedule = () => {
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    if (level <= 0.001) {
      if (!quietSince) quietSince = performance.now();
      else if (performance.now() - quietSince > 4000 && ctx.state === "running") void ctx.suspend();
      nextNote = Math.max(nextNote, now + 0.1);
      return;
    }
    quietSince = 0;
    if (ctx.state !== "running") void ctx.resume();
    const spb = 60 / BPM;
    while (nextNote < now + 0.4) {
      const [m, beats] = TUNE[noteI % TUNE.length];
      const dur = beats * spb;
      if (m) pipe(m, nextNote, dur * 0.92, 0.07);
      // The oom-pah-pah: one bass and two chords a bar, under the tune.
      for (let b = 0; b < beats; b++) {
        const t = nextNote + b * spb;
        const bar = Math.floor(beat / 3) % BASS.length;
        const inBar = beat % 3;
        const root = BASS[bar];
        if (inBar === 0) pipe(root - 12, t, spb * 0.8, 0.09);
        else for (const n of CHORD[root]) pipe(n - 12, t, spb * 0.45, 0.022);
        beat++;
      }
      nextNote += dur;
      noteI++;
    }
  };

  const burst = (opts: { dur: number; vol: number; f0: number; f1?: number; q?: number; type?: BiquadFilterType; attack?: number; delay?: number }) => {
    const c = ensure();
    if (!c || !fx || !noise || muted) return;
    const t = c.currentTime + (opts.delay ?? 0);
    const src = c.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = opts.type ?? "bandpass";
    f.frequency.setValueAtTime(opts.f0, t);
    if (opts.f1) f.frequency.exponentialRampToValueAtTime(opts.f1, t + opts.dur);
    f.Q.value = opts.q ?? 1;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(opts.vol, t + (opts.attack ?? 0.01));
    g.gain.exponentialRampToValueAtTime(0.0008, t + opts.dur);
    src.connect(f);
    f.connect(g);
    g.connect(fx);
    src.start(t, Math.random());
    src.stop(t + opts.dur + 0.05);
  };

  const tone = (type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0) => {
    const c = ensure();
    if (!c || !fx || muted) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1800;
    o.connect(lp);
    lp.connect(g);
    g.connect(fx);
    o.start(t);
    o.stop(t + dur + 0.05);
  };

  return {
    setLevel(v) {
      level = Math.max(0, Math.min(1, v));
      if (level > 0) ensure();
      if (ctx && master) master.gain.setTargetAtTime(muted ? 0 : level, ctx.currentTime, 0.4);
    },
    setMuted(m) {
      muted = m;
      if (ctx && master) master.gain.setTargetAtTime(muted ? 0 : level, ctx.currentTime, 0.1);
    },
    cheer(big = false) {
      // A crowd: a wide band of noise that swells and falls, with whistles.
      burst({ dur: big ? 3.2 : 1.8, vol: big ? 0.5 : 0.32, f0: 1400, q: 0.6, attack: 0.25 });
      burst({ dur: big ? 3.0 : 1.6, vol: big ? 0.3 : 0.18, f0: 600, q: 0.8, attack: 0.3 });
      for (let i = 0; i < (big ? 4 : 2); i++) tone("sine", 1800 + Math.random() * 600, 2600 + Math.random() * 500, 0.35, 0.05, 0.2 + i * 0.35);
      for (let i = 0; i < (big ? 14 : 7); i++) burst({ dur: 0.05, vol: 0.18, f0: 2200, q: 2, delay: 0.1 + Math.random() * (big ? 2.4 : 1.2) });
    },
    gasp() {
      burst({ dur: 0.7, vol: 0.25, f0: 900, f1: 1300, q: 0.9, attack: 0.08 });
    },
    roar() {
      burst({ dur: 1.4, vol: 0.55, f0: 260, f1: 120, q: 1.5, attack: 0.08 });
      tone("sawtooth", 120, 70, 1.3, 0.16);
      tone("sawtooth", 95, 60, 1.3, 0.12);
    },
    trumpet() {
      tone("sawtooth", 330, 520, 0.25, 0.14);
      tone("sawtooth", 520, 470, 0.9, 0.16, 0.22);
      tone("square", 262, 236, 0.9, 0.06, 0.22);
    },
    drumroll(sec) {
      const n = Math.floor(sec * 22);
      for (let i = 0; i < n; i++) burst({ dur: 0.06, vol: 0.12 + (i / n) * 0.18, f0: 1800, q: 0.7, delay: i / 22 });
    },
    cymbal() {
      burst({ dur: 1.6, vol: 0.35, f0: 6000, type: "highpass", attack: 0.005 });
    },
    pop() {
      burst({ dur: 0.12, vol: 0.6, f0: 1600, f1: 400, q: 0.7, attack: 0.002 });
      tone("square", 900, 200, 0.06, 0.08);
    },
    thunk() {
      tone("triangle", 220, 90, 0.12, 0.25);
      burst({ dur: 0.05, vol: 0.3, f0: 1200, q: 1.2, attack: 0.002 });
    },
    whoosh() {
      burst({ dur: 0.25, vol: 0.18, f0: 700, f1: 2400, q: 2, attack: 0.04 });
    },
    splash() {
      burst({ dur: 1.4, vol: 0.28, f0: 3000, f1: 1200, q: 0.5, attack: 0.1 });
    },
    blocked() {
      return !!ctx && ctx.state !== "running" && level > 0;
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
