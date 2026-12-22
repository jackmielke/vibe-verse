/**
 * Gravity Isles: every sound is synthesised here, nothing fetched. A boing,
 * a whoosh for the flip, a chime per gem that climbs the scale, a thud on
 * landing, a moo when you boop a cow in zero-g. All caused by the player,
 * so none of it waits on Calm sounds.
 */
export interface GravityAudio {
  resume(): void;
  jump(): void;
  land(k: number): void;
  flip(sign: 1 | -1): void;
  pad(): void;
  gem(n: number): void;
  fanfare(): void;
  warp(): void;
  boop(): void;
  setMuted(m: boolean): void;
  dispose(): void;
}

const NOTES = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];

export function makeGravityAudio(): GravityAudio {
  let ctx: AudioContext | null = null;
  let out: GainNode | null = null;
  let muted = false;
  let lastBoop = 0;

  const get = () => {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AC();
      out = ctx.createGain();
      out.gain.value = muted ? 0 : 0.5;
      out.connect(ctx.destination);
    } catch { ctx = null; }
    return ctx;
  };

  const tone = (type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0) => {
    const c = get();
    if (!c || !out || c.state !== "running") return;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.02);
  };

  const noise = (dur: number, f0: number, f1: number, vol: number) => {
    const c = get();
    if (!c || !out || c.state !== "running") return;
    const t = c.currentTime;
    const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buf;
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 2.5;
    bp.frequency.setValueAtTime(f0, t);
    bp.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp).connect(g).connect(out);
    src.start(t);
  };

  return {
    resume() { const c = get(); if (c && c.state === "suspended") void c.resume(); },
    jump() { tone("sine", 320, 640, 0.16, 0.18); },
    land(k) { tone("sine", 120, 55, 0.14, 0.12 + 0.2 * k); },
    flip(sign) { noise(0.5, sign < 0 ? 400 : 2400, sign < 0 ? 2600 : 380, 0.3); tone("triangle", sign < 0 ? 220 : 660, sign < 0 ? 660 : 220, 0.45, 0.1); },
    pad() { tone("sine", 160, 900, 0.5, 0.22); tone("square", 80, 300, 0.25, 0.05); },
    gem(n) {
      const f = NOTES[Math.max(0, Math.min(NOTES.length - 1, n - 1))];
      tone("triangle", f, f, 0.18, 0.16);
      tone("triangle", f * 1.5, f * 1.5, 0.3, 0.12, 0.08);
    },
    fanfare() { NOTES.forEach((f, i) => tone("triangle", f, f, 0.32, 0.14, i * 0.09)); },
    warp() { noise(0.9, 300, 4000, 0.25); tone("sine", 200, 1200, 0.8, 0.08); },
    boop() {
      const c = get();
      if (!c) return;
      if (c.currentTime - lastBoop < 0.35) return;
      lastBoop = c.currentTime;
      // A floaty moo: a low saw bending down.
      tone("sawtooth", 150, 95, 0.7, 0.07);
      tone("sine", 300, 190, 0.6, 0.05);
    },
    setMuted(m) {
      muted = m;
      if (out && ctx) out.gain.setTargetAtTime(m ? 0 : 0.5, ctx.currentTime, 0.05);
    },
    dispose() { void ctx?.close(); ctx = null; out = null; },
  };
}
