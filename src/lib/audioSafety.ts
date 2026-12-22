/**
 * Audio safety net for the whole Vibe Verse.
 *
 * Sixty-odd files build their own AudioContext and synthesize sound with
 * oscillators. Each one is a chance for a tone to get stuck: a frame loop that
 * stalls with a voice held open, a squeal that never fades, a tab left in the
 * background still ringing. Jack heard one in Vibe Kart (Dec 2026), loud and
 * high pitched, and asked that it never happen anywhere again.
 *
 * Fixing every world by hand cannot promise "never". So this sits between
 * every AudioContext and the speakers, installed once from `main.tsx` before
 * any world loads:
 *
 *   world audio ─► input ─► lowpass 12k ─► notch ─► duck ─► limiter ─► speakers
 *                                 └─► analyser (the stuck tone detector)
 *
 * · **The patch.** `AudioContext.prototype.destination` is redefined to hand
 *   back the chain's input instead of the real destination, so a world that
 *   writes `node.connect(ac.destination)` goes through it without knowing.
 *   OfflineAudioContext (renders to a buffer, nobody hears it) is untouched.
 * · **Lowpass + limiter.** Nothing above 12 kHz reaches the ear, and nothing
 *   louder than about -3 dBFS: a gain spike becomes loud, never painful.
 * · **The stuck tone detector.** Five times a second it looks at 1.2 to 10 kHz
 *   for one narrow peak standing far above everything around it, loud, and
 *   sitting on the same pitch. Real sound effects move; a stuck oscillator does
 *   not. After STUCK_SECONDS of that it notches the pitch out and ducks the
 *   whole context by about 16 dB until the tone goes away.
 * · **Background tabs are silent.** A hidden tab suspends every running
 *   context it knows and resumes exactly those when it comes back.
 *
 * · **World hush.** `hushWorldAudio(key, on)` holds every chained context at
 *   silence while any key is held (Vibe City while it loads and while you
 *   pick who to be: the world is already running around the spawn and Jack
 *   could hear it, Dec 2026). Trusted contexts, i.e. the soundtrack, are not
 *   chained and so keep playing. Release fades back in.
 *
 * · **World sound.** A `master` gain between the duck and the limiter follows
 *   the player's own volume and mute (`worldSound.ts`), so one slider reaches
 *   every world's sound whether or not the world knows about it. Plain
 *   <audio>/<video> elements that start playing while sound is off are muted,
 *   and only those are given their sound back.
 *
 * `window.__audioSafety` reports what it is doing, for a console or a script.
 */
import { onWorldSound, worldGain, worldSound } from "./worldSound";

const LOWPASS_HZ = 12000;
const BAND_LO = 1200;
const BAND_HI = 10000;
/** A peak must be this loud (dBFS, per FFT bin) to count as obnoxious. */
const LOUD_DB = -42;
/** ...and stand this far above the median of the band around it. */
const PEAK_OVER_MEDIAN_DB = 28;
/** Pitch drift allowed between checks and still be "the same tone". */
const SAME_PITCH_BINS = 3;
/** Seconds a tone must sit there before it is treated as stuck. */
const STUCK_SECONDS = 2.6;
/** Seconds of quiet before the duck lets go. */
const RELEASE_SECONDS = 1.2;
const CHECK_MS = 200;
const DUCK_GAIN = 0.16;

interface Chain {
  ac: AudioContext;
  input: GainNode;
  notch: BiquadFilterNode;
  duck: GainNode;
  master: GainNode;
  limiter: DynamicsCompressorNode;
  tap?: MediaStreamAudioDestinationNode;
  analyser: AnalyserNode;
  bins: Float32Array<ArrayBuffer>;
  lastPeak: number;
  stuckFor: number;
  clearFor: number;
  ducked: boolean;
  suspendedByUs: boolean;
}

interface SafetyReport {
  installed: true;
  contexts: number;
  ducked: number;
  hushed: string[];
  events: Array<{ at: string; hz: number; db: number; path: string }>;
}

type Win = Window & {
  __audioSafety?: SafetyReport & { chains: () => Chain[] };
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
};

const chains: Chain[] = [];
const events: SafetyReport["events"] = [];
let timer: ReturnType<typeof setInterval> | null = null;
const hushKeys = new Set<string>();

function applyHush(c: Chain, fade: boolean): void {
  const t = c.ac.currentTime;
  const g = c.input.gain;
  try {
    g.cancelScheduledValues(t);
    if (hushKeys.size > 0) {
      g.setValueAtTime(0, t);
    } else if (fade) {
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(1, t + 1.2);
    } else {
      g.setValueAtTime(1, t);
    }
  } catch {
    g.value = hushKeys.size > 0 ? 0 : 1;
  }
}

/**
 * Silence (or release) every world AudioContext, now and any created while
 * the key is held. Keys stack, so two callers cannot release each other.
 */
export function hushWorldAudio(key: string, on: boolean): void {
  const before = hushKeys.size > 0;
  if (on) hushKeys.add(key);
  else hushKeys.delete(key);
  const after = hushKeys.size > 0;
  if (before === after) return;
  for (const c of chains) applyHush(c, !after);
}

export function worldAudioHushed(): boolean {
  return hushKeys.size > 0;
}

function buildChain(ac: AudioContext, real: AudioNode): Chain {
  const input = ac.createGain();
  input.gain.value = hushKeys.size > 0 ? 0 : 1;

  const lp = ac.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = Math.min(LOWPASS_HZ, ac.sampleRate * 0.45);
  lp.Q.value = 0; // no resonant bump at the corner

  // Parked at the top of the band, where the lowpass already removed
  // everything, so it is transparent until the detector aims it.
  const notch = ac.createBiquadFilter();
  notch.type = "notch";
  notch.frequency.value = Math.min(19000, ac.sampleRate * 0.45);
  notch.Q.value = 6;

  const duck = ac.createGain();
  duck.gain.value = 1;

  const master = ac.createGain();
  master.gain.value = worldGain();

  const limiter = ac.createDynamicsCompressor();
  limiter.threshold.value = -4;
  limiter.knee.value = 2;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.2;

  const analyser = ac.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.5;

  input.connect(lp);
  lp.connect(notch);
  notch.connect(duck);
  duck.connect(master);
  master.connect(limiter);
  limiter.connect(real);
  lp.connect(analyser);

  return {
    ac,
    input,
    notch,
    duck,
    master,
    limiter,
    analyser,
    bins: new Float32Array(analyser.frequencyBinCount),
    lastPeak: -1,
    stuckFor: 0,
    clearFor: 0,
    ducked: false,
    suspendedByUs: false,
  };
}

/** Pure: is there one loud, narrow peak in the band? Returns its bin or -1. */
export function findTonalPeak(
  db: ArrayLike<number>,
  binHz: number,
  loudDb = LOUD_DB,
  overMedianDb = PEAK_OVER_MEDIAN_DB,
): number {
  const lo = Math.max(1, Math.floor(BAND_LO / binHz));
  const hi = Math.min(db.length - 1, Math.ceil(BAND_HI / binHz));
  if (hi - lo < 8) return -1;
  let peak = -1;
  let peakDb = -Infinity;
  const band: number[] = [];
  for (let i = lo; i <= hi; i++) {
    const v = db[i];
    if (!Number.isFinite(v)) continue;
    band.push(v);
    if (v > peakDb) {
      peakDb = v;
      peak = i;
    }
  }
  if (peak < 0 || peakDb < loudDb || band.length < 8) return -1;
  band.sort((a, b) => a - b);
  const median = band[Math.floor(band.length / 2)];
  return peakDb - median >= overMedianDb ? peak : -1;
}

function check(): void {
  const dt = CHECK_MS / 1000;
  for (let i = chains.length - 1; i >= 0; i--) {
    const c = chains[i];
    if (c.ac.state === "closed") {
      chains.splice(i, 1);
      continue;
    }
    if (c.ac.state !== "running") continue;
    try {
      c.analyser.getFloatFrequencyData(c.bins);
    } catch {
      continue;
    }
    const binHz = c.ac.sampleRate / c.analyser.fftSize;
    const peak = findTonalPeak(c.bins, binHz);
    const same = peak >= 0 && c.lastPeak >= 0 && Math.abs(peak - c.lastPeak) <= SAME_PITCH_BINS;
    if (peak >= 0 && (same || c.ducked)) {
      c.stuckFor += dt;
      c.clearFor = 0;
    } else if (peak >= 0) {
      c.stuckFor = dt;
      c.clearFor = 0;
    } else {
      c.stuckFor = 0;
      c.clearFor += dt;
    }
    if (peak >= 0) c.lastPeak = peak;

    const t = c.ac.currentTime;
    if (!c.ducked && c.stuckFor >= STUCK_SECONDS && peak >= 0) {
      const hz = peak * binHz;
      c.ducked = true;
      c.notch.frequency.setValueAtTime(hz, t);
      c.duck.gain.setTargetAtTime(DUCK_GAIN, t, 0.12);
      const ev = { at: new Date().toISOString(), hz: Math.round(hz), db: Math.round(c.bins[peak]), path: location.pathname };
      events.push(ev);
      if (events.length > 20) events.shift();
      console.warn("[audio safety] stuck tone suppressed", ev);
    } else if (c.ducked && peak >= 0) {
      // Follow the tone if it wanders a little while held down.
      c.notch.frequency.setTargetAtTime(peak * binHz, t, 0.05);
    } else if (c.ducked && c.clearFor >= RELEASE_SECONDS) {
      c.ducked = false;
      c.duck.gain.setTargetAtTime(1, t, 0.4);
      c.notch.frequency.setTargetAtTime(Math.min(19000, c.ac.sampleRate * 0.45), t, 0.4);
    }
  }
  if (chains.length === 0 && timer) {
    clearInterval(timer);
    timer = null;
  }
}

function onVisibility(): void {
  const hidden = document.visibilityState === "hidden";
  for (const c of chains) {
    try {
      if (hidden && c.ac.state === "running") {
        c.suspendedByUs = true;
        void c.ac.suspend().catch(() => {});
      } else if (!hidden && c.suspendedByUs) {
        c.suspendedByUs = false;
        if (c.ac.state === "suspended") void c.ac.resume().catch(() => {});
      }
    } catch {
      /* a context mid-close */
    }
  }
}

/**
 * Contexts that skip the safety chain. A held orchestral note is exactly what
 * the stuck tone detector is built to catch, and a limiter on a mastered mix
 * only squashes it; the roadster's whine is a held tone on purpose. Mark a
 * context before anything reads its `destination`.
 *
 * A trusted context still follows the player's game sound volume and mute
 * through a single gain, unless it has a volume of its own (`ownVolume`: the
 * soundtrack, which has its own slider and fades under on "all sound off").
 */
const trusted = new WeakSet<object>();
const ownVolume = new WeakSet<object>();
const volumeOnly: Array<{ ac: AudioContext; master: GainNode }> = [];
export function trustAudioContext(ctx: BaseAudioContext, opts: { ownVolume?: boolean } = {}): void {
  trusted.add(ctx);
  if (opts.ownVolume) ownVolume.add(ctx);
}

/**
 * One MediaStream per game AudioContext, carrying exactly what it plays (after
 * the limiter), for a recorder to mix. Taps are made on demand and stay until
 * `untapAudio`, so nothing runs while nobody records. Trusted contexts (the
 * soundtrack) are not tapped: they bypass the chain.
 */
export function tapAudioStreams(): MediaStream[] {
  const out: MediaStream[] = [];
  for (const c of chains) {
    if (c.ac.state === "closed") continue;
    try {
      if (!c.tap) {
        c.tap = c.ac.createMediaStreamDestination();
        c.limiter.connect(c.tap);
      }
      out.push(c.tap.stream);
    } catch {
      /* a context that cannot make a stream just is not in the clip */
    }
  }
  return out;
}

export function untapAudio(): void {
  for (const c of chains) {
    if (!c.tap) continue;
    try { c.limiter.disconnect(c.tap); } catch { /* already gone */ }
    c.tap = undefined;
  }
}

/** Glide a running context's master to `g`; a suspended one jumps, since its
 *  clock is stopped and a glide would wait for it. */
function setMaster(ac: BaseAudioContext, p: AudioParam, g: number): void {
  try {
    const t = ac.currentTime;
    p.cancelScheduledValues(t);
    if (ac.state === "running") p.setTargetAtTime(g, t, 0.06);
    else p.value = g;
  } catch {
    p.value = g;
  }
}

function applyWorldGain(): void {
  const g = worldGain();
  for (let i = volumeOnly.length - 1; i >= 0; i--) {
    const v = volumeOnly[i];
    if (v.ac.state === "closed") {
      volumeOnly.splice(i, 1);
      continue;
    }
    setMaster(v.ac, v.master.gain, g);
  }
  for (const c of chains) setMaster(c.ac, c.master.gain, g);
}

/** Media elements this file muted, so unmuting gives back only what it took. */
const mutedByUs = new Set<HTMLMediaElement>();

function muteMedia(el: HTMLMediaElement): void {
  if (el.muted) return;
  el.muted = true;
  mutedByUs.add(el);
}

function applyWorldMuteToMedia(muted: boolean): void {
  if (muted) {
    document.querySelectorAll("audio, video").forEach((el) => {
      const m = el as HTMLMediaElement;
      if (!m.paused) muteMedia(m);
    });
    return;
  }
  for (const el of mutedByUs) el.muted = false;
  mutedByUs.clear();
}

export function installAudioSafety(): void {
  if (typeof window === "undefined") return;
  const w = window as Win;
  if (w.__audioSafety) return;
  const AC = w.AudioContext ?? w.webkitAudioContext;
  if (!AC) return;

  // `destination` is an accessor on BaseAudioContext.prototype in every
  // current engine; find it wherever it lives.
  let owner: object | null = AC.prototype;
  let desc: PropertyDescriptor | undefined;
  while (owner && !desc) {
    desc = Object.getOwnPropertyDescriptor(owner, "destination");
    if (!desc) owner = Object.getPrototypeOf(owner);
  }
  const realGet = desc?.get;
  if (!realGet) return;

  const byCtx = new WeakMap<AudioContext, Chain | null>();
  try {
    Object.defineProperty(AC.prototype, "destination", {
      configurable: true,
      enumerable: desc?.enumerable ?? true,
      get(this: AudioContext) {
        const real = realGet.call(this) as AudioNode;
        if (!(this instanceof AC) || ownVolume.has(this)) return real;
        if (trusted.has(this)) {
          let v = volumeOnly.find((x) => x.ac === this);
          if (!v) {
            try {
              const master = this.createGain();
              master.gain.value = worldGain();
              master.connect(real);
              v = { ac: this, master };
              volumeOnly.push(v);
            } catch {
              return real;
            }
          }
          return v.master;
        }
        let c = byCtx.get(this);
        if (c === undefined) {
          try {
            c = buildChain(this, real);
            chains.push(c);
            if (!timer) timer = setInterval(check, CHECK_MS);
          } catch {
            c = null; // a context that cannot take the chain plays as before
          }
          byCtx.set(this, c);
        }
        return c ? c.input : real;
      },
    });
  } catch {
    return;
  }

  document.addEventListener("visibilitychange", onVisibility);

  // World sound: every chain's master follows the slider and the mute.
  let wasMuted = worldSound().muted;
  onWorldSound((ws) => {
    applyWorldGain();
    if (ws.muted !== wasMuted) applyWorldMuteToMedia(ws.muted);
    wasMuted = ws.muted;
  });
  // A video or a radio that starts while everything is off starts silent.
  // `play` does not bubble, so listen in the capture phase.
  document.addEventListener(
    "play",
    (e) => {
      const el = e.target;
      if (worldSound().muted && el instanceof HTMLMediaElement) muteMedia(el);
    },
    true,
  );
  const realPlay = HTMLMediaElement.prototype.play;
  // Detached elements (`new Audio(src).play()`) never reach the document.
  HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
    if (worldSound().muted) muteMedia(this);
    return realPlay.call(this);
  };

  w.__audioSafety = {
    installed: true,
    get contexts() {
      return chains.length;
    },
    get ducked() {
      return chains.filter((c) => c.ducked).length;
    },
    events,
    get hushed() {
      return [...hushKeys];
    },
    chains: () => chains.slice(),
  };
}
