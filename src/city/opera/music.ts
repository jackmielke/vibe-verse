/**
 * The Vibe Opera House orchestra: strings, a bass section, a solo line and a
 * harp, all synthesised from `programme.ts`, plus the applause between
 * pieces. Nothing to download and nothing at all until you come near.
 *
 * Same approach as the Vibe Bowl (`concert/music.ts`): notes are placed on
 * the wall clock, mapped onto the AudioContext's clock through one measured
 * offset, so everybody in the hall hears the same bar.
 */
import { APPLAUSE, operaAt, type Piece } from "./programme";

const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

export interface OperaMusic {
  /** 0..1 how loud, from where you stand. 0 stops scheduling soon after. */
  setLevel(v: number): void;
  setMuted(m: boolean): void;
  setChristmas(on: boolean): void;
  /** The browser has not let us play yet. */
  blocked(): boolean;
  dispose(): void;
}

export function createOperaMusic(): OperaMusic {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let dry: GainNode | null = null;
  let verb: GainNode | null = null;
  let noise: AudioBuffer | null = null;
  let level = 0;
  let muted = false;
  let christmas = false;
  let timer = 0;
  let quietSince = 0;
  let offset = 0;
  /** Wall-clock second up to which everything has been scheduled. */
  let doneTo = -1;

  const wallSec = () => Date.now() / 1000;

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
    dry = c.createGain();
    dry.gain.value = 0.75;
    dry.connect(master);
    // A concert hall: a long, warm tail, darker than the open-air bowl's.
    const conv = c.createConvolver();
    const len = Math.floor(c.sampleRate * 2.8);
    const ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        lp += ((Math.random() * 2 - 1) - lp) * 0.35;
        d[i] = lp * Math.pow(1 - i / len, 2.6);
      }
    }
    conv.buffer = ir;
    verb = c.createGain();
    verb.gain.value = 0.55;
    verb.connect(conv).connect(master);
    noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const nd = noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    offset = wallSec() - c.currentTime;
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", wake);
    wake();
    return c;
  };

  // ---- Voices ---------------------------------------------------------------
  const out = (node: AudioNode, wet: number) => {
    const g = ctx!.createGain();
    g.gain.value = 1;
    node.connect(g);
    g.connect(dry!);
    const w = ctx!.createGain();
    w.gain.value = wet;
    g.connect(w).connect(verb!);
  };

  /** A string section note: two detuned saws, slow bow attack, soft release. */
  const strings = (t: number, m: number, dur: number, peak: number) => {
    const c = ctx!;
    const g = c.createGain();
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1700;
    lp.Q.value = 0.4;
    for (const cents of [-7, 6]) {
      const o = c.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = hz(m);
      o.detune.value = cents;
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.6);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + Math.min(0.25, dur * 0.4));
    g.gain.setValueAtTime(peak, t + dur);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.5);
    lp.connect(g);
    out(g, 0.8);
  };

  /** The solo line: a bowed violin, vibrato arriving a moment after the note. */
  const lead = (t: number, m: number, dur: number, flute: boolean) => {
    const c = ctx!;
    const o = c.createOscillator();
    o.type = flute ? "triangle" : "sawtooth";
    o.frequency.value = hz(m);
    const vib = c.createOscillator();
    vib.frequency.value = 5.6;
    const depth = c.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(hz(m) * 0.006, t + Math.min(0.3, dur));
    vib.connect(depth).connect(o.frequency);
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = flute ? 5000 : 3000;
    const g = c.createGain();
    const peak = flute ? 0.16 : 0.075;
    const end = Math.max(0.08, dur * 0.92);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.05);
    g.gain.setValueAtTime(peak * 0.85, t + end);
    g.gain.exponentialRampToValueAtTime(0.0001, t + end + 0.18);
    o.connect(lp).connect(g);
    out(g, 0.5);
    o.start(t);
    vib.start(t);
    o.stop(t + end + 0.25);
    vib.stop(t + end + 0.25);
  };

  /** Cellos and basses: a round, slightly plucked low note. */
  const bass = (t: number, m: number, dur: number) => {
    const c = ctx!;
    const o = c.createOscillator();
    o.type = "triangle";
    o.frequency.value = hz(m);
    const o2 = c.createOscillator();
    o2.type = "sine";
    o2.frequency.value = hz(m - 12);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.06);
    g.gain.exponentialRampToValueAtTime(0.09, t + Math.max(0.2, dur * 0.8));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.3);
    o.connect(g);
    o2.connect(g);
    out(g, 0.35);
    o.start(t);
    o2.start(t);
    o.stop(t + dur + 0.4);
    o2.stop(t + dur + 0.4);
  };

  /** The harp: a plucked note that rings. */
  const harp = (t: number, m: number) => {
    const c = ctx!;
    const o = c.createOscillator();
    o.type = "triangle";
    o.frequency.value = hz(m);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.08, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    o.connect(g);
    out(g, 0.7);
    o.start(t);
    o.stop(t + 1.3);
  };

  /** A hall full of hands: lots of tiny noise bursts, swelling then thinning. */
  const applause = (t: number, dur: number) => {
    const c = ctx!;
    const src = c.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1800;
    bp.Q.value = 0.7;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.8);
    g.gain.setValueAtTime(0.16, t + dur * 0.5);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    // The clatter: amplitude-modulate with a fast random-ish LFO.
    const am = c.createGain();
    am.gain.value = 0.6;
    const lfo = c.createOscillator();
    lfo.type = "square";
    lfo.frequency.value = 13;
    const lfoG = c.createGain();
    lfoG.gain.value = 0.4;
    lfo.connect(lfoG).connect(am.gain);
    src.connect(bp).connect(am).connect(g);
    out(g, 0.6);
    src.start(t);
    lfo.start(t);
    src.stop(t + dur + 0.1);
    lfo.stop(t + dur + 0.1);
  };

  /** Everything of `piece` (starting at wall second `start`) inside [from, to). */
  const playRange = (piece: Piece, start: number, from: number, to: number) => {
    const spb = 60 / piece.bpm;
    const flute = piece.key === "deck";
    const toCtx = (w: number) => w - offset;
    for (const ch of piece.chords) {
      const w = start + ch.at * spb;
      if (w < from || w >= to) continue;
      for (const n of ch.notes) strings(toCtx(w), n, ch.len * spb, 0.05);
    }
    for (const n of piece.notes) {
      const w = start + n.at * spb;
      if (w < from || w >= to) continue;
      if (n.voice === "lead") lead(toCtx(w), n.midi, n.len * spb, flute);
      else if (n.voice === "bass") bass(toCtx(w), n.midi, n.len * spb);
      else harp(toCtx(w), n.midi);
    }
  };

  const schedule = () => {
    if (!ctx || ctx.state !== "running") return;
    const measured = wallSec() - ctx.currentTime;
    if (Math.abs(measured - offset) > 0.04) offset = measured;
    const now = ctx.currentTime + offset;
    const to = now + 0.35;
    // Never reach back into the past: a note that late would land in a pile.
    const from = doneTo < 0 || doneTo < now - 0.5 ? now : doneTo;
    if (to <= from) return;
    // The window is short, so at most it spans the end of one slot and the
    // start of the next.
    const states = [operaAt(from, christmas)];
    const last = operaAt(to, christmas);
    if (Math.abs(last.startsAt - states[0].startsAt) > 0.01) states.push(last);
    for (const st of states) {
      const applauseAt = st.startsAt - APPLAUSE;
      if (applauseAt >= from && applauseAt < to) applause(applauseAt - offset, APPLAUSE - 0.5);
      playRange(st.piece, st.startsAt, from, to);
    }
    doneTo = to;
  };

  const apply = () => {
    if (!ctx || !master) return;
    master.gain.setTargetAtTime(muted ? 0 : level * 0.9, ctx.currentTime, 0.4);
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
          doneTo = -1;
          timer = window.setInterval(schedule, 90);
        }
      } else if (timer) {
        if (!quietSince) quietSince = performance.now();
        else if (performance.now() - quietSince > 3000) {
          window.clearInterval(timer);
          timer = 0;
        }
      }
    },
    setMuted(m) {
      muted = m;
      apply();
    },
    setChristmas(on) {
      christmas = on;
    },
    blocked: () => !!ctx && ctx.state !== "running",
    dispose() {
      if (timer) window.clearInterval(timer);
      timer = 0;
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", wake);
      void ctx?.close();
      ctx = null;
    },
  };
}
