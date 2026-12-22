/**
 * VIBEY PINBALL: sound. All synthesised, nothing fetched. A cabinet's chime
 * bells, solenoid thunks and a knocker, plus Vibey's beeps and boops.
 *
 * The context is made on the first tap (the only moment a browser allows
 * it) and closed when the page goes. The Verse-wide volume and mute
 * (`worldSound`) already follow every AudioContext, so nothing to wire here.
 */
import type { GameEvent } from "./game";

export class PinballAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private lastWall = 0;
  muted = false;

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      this.master.connect(comp);
      comp.connect(this.ctx.destination);
      const len = Math.floor(this.ctx.sampleRate * 0.5);
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch {
      this.ctx = null;
    }
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.02);
  }

  close() {
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.master = null;
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.muted) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol: number, freq: number, q = 1, delay = 0, type: BiquadFilterType = "bandpass") {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuf || this.muted) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t, Math.random() * 0.3);
    src.stop(t + dur + 0.02);
  }

  /** A struck chime bar: a few inharmonic partials that ring out. */
  private chime(freq: number, vol = 0.12, delay = 0) {
    this.tone("sine", freq, freq * 0.998, 0.9, vol, delay);
    this.tone("sine", freq * 2.76, freq * 2.75, 0.35, vol * 0.35, delay);
    this.tone("sine", freq * 5.4, freq * 5.4, 0.15, vol * 0.15, delay);
  }

  /** A solenoid firing: a click and a body thump. */
  private thunk(vol = 0.25, body = 110) {
    this.noise(0.05, vol, 2400, 0.8);
    this.tone("sine", body * 1.6, body * 0.6, 0.12, vol * 0.9);
  }

  /** Vibey says something: square-wave blips through a vowel-ish filter. */
  private beeps(notes: number[], step = 0.075, vol = 0.07) {
    notes.forEach((n, i) => {
      this.tone("square", n, n * (i % 2 ? 1.08 : 0.94), step * 1.1, vol, i * step);
    });
  }

  play(e: GameEvent) {
    if (!this.ctx) return;
    switch (e.k) {
      case "flip":
        if (e.up) {
          this.noise(0.04, 0.18, 1800, 0.7);
          this.tone("sine", 140, 70, 0.07, 0.18);
        } else this.noise(0.03, 0.06, 900, 0.7);
        break;
      case "bumper":
        this.thunk(0.22, 95);
        this.chime(e.big ? 1046 : 784, e.big ? 0.13 : 0.09);
        this.tone("square", e.big ? 880 : 660, e.big ? 1320 : 990, 0.05, 0.035);
        break;
      case "sling":
        this.thunk(0.2, 130);
        this.tone("triangle", 520, 260, 0.08, 0.06);
        break;
      case "wall": {
        const now = this.ctx.currentTime;
        if (now - this.lastWall < 0.05) break;
        this.lastWall = now;
        this.noise(0.03, Math.min(0.12, e.speed / 9000), 3200, 1.2);
        break;
      }
      case "lane":
        this.chime(1318, 0.1);
        this.tone("sine", 2637, 2637, 0.1, 0.03, 0.02);
        break;
      case "roll":
        this.chime(1174, 0.08);
        break;
      case "target":
        this.thunk(0.14, 180);
        this.chime(988, 0.1);
        break;
      case "mult":
        this.beeps(e.mult === 3 ? [523, 659, 784, 1046, 1318] : [523, 659, 784, 1046], 0.06, 0.06);
        break;
      case "vibey":
        this.thunk(0.16, 150);
        if (e.jackpot) {
          [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => this.chime(f, 0.1, i * 0.07));
          this.beeps([880, 1175, 1568, 1175, 1568], 0.08, 0.06);
        } else {
          const base = 440 + Math.random() * 180;
          this.beeps([base, base * 1.5, base * 1.25], 0.07, 0.07);
        }
        break;
      case "dunk":
        // A bell from the bullseye, then the seat drops and the water goes everywhere.
        this.chime(1318, 0.12);
        this.tone("triangle", 520, 140, 0.25, 0.08, 0.05);
        this.noise(0.6, 0.22, 900, 0.6, 0.2, "lowpass");
        this.noise(0.35, 0.1, 3200, 1.2, 0.24);
        this.beeps([392, 330, 262], 0.09, 0.05);
        if (e.master) [523, 659, 784, 1046].forEach((f, i) => this.chime(f, 0.1, 0.5 + i * 0.08));
        break;
      case "splash":
        this.noise(0.25, 0.12, 1400, 0.8, 0, "lowpass");
        break;
      case "boost":
        // The robot powers up: a rising sweep, then a fanfare.
        this.tone("sawtooth", 110, 1760, 0.8, 0.07);
        this.noise(0.8, 0.08, 1200, 0.6, 0, "highpass");
        [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => this.chime(f, 0.11, 0.7 + i * 0.09));
        this.beeps([660, 990, 1320, 1760], 0.08, 0.06);
        break;
      case "vibe":
        [659, 784, 988, 1318].forEach((f, i) => this.chime(f, 0.12, i * 0.1));
        this.beeps([784, 988, 1175, 1568], 0.06, 0.04);
        break;
      case "skill":
        [1046, 1318, 1568, 2093].forEach((f, i) => this.chime(f, 0.11, i * 0.06));
        break;
      case "kick":
        this.thunk(0.3, 80);
        this.noise(0.2, 0.1, 600, 0.5);
        break;
      case "launch":
        this.noise(0.18, 0.08 + e.power * 0.12, 700 + e.power * 900, 0.7);
        this.tone("triangle", 90, 260, 0.14, 0.1);
        break;
      case "save":
        this.beeps([784, 988, 1175], 0.08, 0.06);
        break;
      case "extra":
        // The knocker: a loud wooden whack.
        this.noise(0.12, 0.5, 400, 0.6, 0, "lowpass");
        this.tone("sine", 90, 50, 0.25, 0.35);
        this.beeps([1046, 1318, 1568, 2093], 0.09, 0.05);
        break;
      case "drain":
        this.tone("square", 392, 98, 0.9, 0.05);
        this.beeps([523, 440, 349], 0.14, 0.05);
        break;
      case "bonusTick":
        this.chime(e.left % 2 ? 880 : 1046, 0.08);
        break;
      case "nextBall":
        this.beeps([660, 880], 0.08, 0.05);
        break;
      case "over":
        [784, 659, 523, 659, 784, 1046].forEach((f, i) => this.chime(f, 0.1, i * 0.16));
        break;
      default:
        break;
    }
  }
}
