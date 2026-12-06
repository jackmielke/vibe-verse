/**
 * Every sound in Defend London, synthesised: the raid siren's wail, the
 * crump of the guns, the whistle of a falling snow bomb, its soft whumpf,
 * the drone of raider engines and the biplane's buzz. No files.
 */
export class LondonAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private drone: { osc: OscillatorNode; osc2: OscillatorNode; gain: GainNode } | null = null;
  private engine: { osc: OscillatorNode; gain: GainNode } | null = null;
  muted = false;

  unlock() {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(ctx.destination);
    const len = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // Raider drone (gain follows how close the nearest raider is).
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = 58;
    const osc2 = ctx.createOscillator();
    osc2.type = "sawtooth";
    osc2.frequency.value = 61.5;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 260;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    osc.connect(lp);
    osc2.connect(lp);
    lp.connect(gain);
    gain.connect(this.master);
    osc.start();
    osc2.start();
    this.drone = { osc, osc2, gain };
    const eo = ctx.createOscillator();
    eo.type = "square";
    eo.frequency.value = 70;
    const el = ctx.createBiquadFilter();
    el.type = "lowpass";
    el.frequency.value = 500;
    const eg = ctx.createGain();
    eg.gain.value = 0;
    eo.connect(el);
    el.connect(eg);
    eg.connect(this.master);
    eo.start();
    this.engine = { osc: eo, gain: eg };
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.5, this.ctx.currentTime, 0.05);
  }

  /** 0..1 how loud the raiders' engines are; plane speed for the biplane buzz (0 = not flying). */
  ambience(raid: number, planeSpeed: number) {
    if (!this.ctx || !this.drone || !this.engine) return;
    const t = this.ctx.currentTime;
    this.drone.gain.gain.setTargetAtTime(Math.min(0.22, raid * 0.22), t, 0.3);
    this.engine.gain.gain.setTargetAtTime(planeSpeed > 0 ? 0.07 : 0, t, 0.2);
    if (planeSpeed > 0) this.engine.osc.frequency.setTargetAtTime(55 + planeSpeed * 1.4, t, 0.1);
  }

  /** The air raid siren: two long wails. */
  siren() {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    o.type = "triangle";
    o2.type = "sine";
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.18, t + 0.6);
    for (let k = 0; k < 2; k++) {
      const s = t + k * 4;
      o.frequency.setValueAtTime(180, s);
      o.frequency.linearRampToValueAtTime(620, s + 1.8);
      o.frequency.linearRampToValueAtTime(600, s + 2.6);
      o.frequency.linearRampToValueAtTime(200, s + 4);
    }
    o2.frequency.value = 3;
    const vib = ctx.createGain();
    vib.gain.value = 6;
    o2.connect(vib);
    vib.connect(o.frequency);
    g.gain.setValueAtTime(0.18, t + 7.4);
    g.gain.linearRampToValueAtTime(0, t + 8);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o2.start(t);
    o.stop(t + 8.1);
    o2.stop(t + 8.1);
  }

  /** The all clear: one steady note. */
  allClear() {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.value = 520;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.12, t + 0.4);
    g.gain.setValueAtTime(0.12, t + 2.6);
    g.gain.linearRampToValueAtTime(0, t + 3.2);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + 3.3);
  }

  private burst(dur: number, freq: number, vol: number, q = 0.7, type: BiquadFilterType = "lowpass") {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noise) return;
    const t = ctx.currentTime;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    s.playbackRate.value = 0.7 + Math.random() * 0.6;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(this.master);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.05);
  }

  gun() { this.burst(0.18, 900, 0.22); }
  flak(dist: number) { this.burst(0.5, 380, Math.max(0.03, 0.3 - dist / 2000)); }
  mg() { this.burst(0.05, 2200, 0.12, 1, "bandpass"); }
  hit() { this.burst(0.12, 3000, 0.18, 2, "bandpass"); }
  /** A raider goes down: a long crump. */
  down(big: boolean) { this.burst(big ? 2.2 : 1.1, big ? 160 : 240, big ? 0.5 : 0.35); }
  /** A snow bomb lands: soft and wide. */
  whumpf(dist: number) { this.burst(0.9, 140, Math.max(0.04, 0.4 - dist / 1500)); }

  whistle() {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(1500, t);
    o.frequency.exponentialRampToValueAtTime(400, t + 1.4);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.04, t);
    g.gain.linearRampToValueAtTime(0, t + 1.5);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + 1.6);
  }

  dispose() {
    void this.ctx?.close();
    this.ctx = null;
  }
}
