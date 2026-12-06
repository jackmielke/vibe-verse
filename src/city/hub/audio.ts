/**
 * Dude Heaven's little sounds, all synthesised: the elevator's ding, a glass
 * set down on the bar, plates clanking, a swish and a rim, ping pong, the
 * clippers, the VR suit's chimes and zaps, an air horn for the DJ. Nothing
 * here plays on its own; the building calls each one when something happens.
 * The music on the stage is the concert synth (src/city/concert/music.ts).
 */
export interface HubAudio {
  play(kind: HubSound): void;
  /** The clippers: a buzz that runs until stopped. */
  clippers(on: boolean): void;
  setMuted(m: boolean): void;
  dispose(): void;
}

export type HubSound =
  | "ding" | "clink" | "pour" | "clank" | "swish" | "rim" | "bounce" | "pock" | "table"
  | "orb" | "gold" | "zap" | "horn" | "cheer" | "whoosh" | "step" | "thud" | "chime" | "spray";

export function createHubAudio(): HubAudio {
  let ctx: AudioContext | null = null;
  let out: GainNode | null = null;
  let noise: AudioBuffer | null = null;
  let muted = false;
  let buzz: { osc: OscillatorNode; g: GainNode; lfo: OscillatorNode } | null = null;

  const ensure = () => {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AC();
    } catch {
      return null;
    }
    out = ctx.createGain();
    out.gain.value = muted ? 0 : 0.5;
    out.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  };

  const tone = (f: number, t: number, dur: number, peak: number, type: OscillatorType = "sine", f2?: number) => {
    const c = ctx!;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out!);
    o.start(t);
    o.stop(t + dur + 0.05);
  };
  const hiss = (t: number, dur: number, peak: number, freq: number, type: BiquadFilterType = "bandpass", q = 0.8) => {
    const c = ctx!;
    const s = c.createBufferSource();
    s.buffer = noise;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + Math.min(0.02, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(out!);
    s.start(t);
    s.stop(t + dur + 0.05);
  };

  return {
    play(kind) {
      const c = ensure();
      if (!c || muted) return;
      if (c.state === "suspended") void c.resume();
      const t = c.currentTime + 0.01;
      switch (kind) {
        case "ding": tone(1318, t, 0.9, 0.18); tone(1046, t + 0.22, 1.1, 0.16); break;
        case "chime": tone(880, t, 0.5, 0.12); tone(1320, t + 0.08, 0.6, 0.1); break;
        case "clink": tone(2600, t, 0.25, 0.08, "triangle"); tone(3900, t + 0.01, 0.18, 0.05); break;
        case "pour": hiss(t, 0.9, 0.06, 900, "lowpass"); tone(400, t, 0.9, 0.02, "sine", 900); break;
        case "clank": tone(180, t, 0.35, 0.18, "square", 120); hiss(t, 0.18, 0.12, 2400); tone(620, t, 0.4, 0.06, "triangle"); break;
        case "thud": tone(90, t, 0.22, 0.3, "sine", 50); hiss(t, 0.08, 0.1, 300, "lowpass"); break;
        case "swish": hiss(t, 0.35, 0.14, 3200, "highpass", 0.5); break;
        case "rim": tone(520, t, 0.5, 0.14, "triangle"); tone(1180, t, 0.3, 0.06); break;
        case "bounce": tone(110, t, 0.16, 0.28, "sine", 70); hiss(t, 0.05, 0.1, 800); break;
        case "pock": tone(1700, t, 0.06, 0.2, "sine", 900); hiss(t, 0.03, 0.08, 4000); break;
        case "table": tone(900, t, 0.05, 0.14, "sine", 600); break;
        case "orb": tone(880, t, 0.25, 0.14, "sine", 1760); tone(1320, t + 0.05, 0.3, 0.08); break;
        case "gold": [0, 0.07, 0.14, 0.21].forEach((d, i) => tone(880 * Math.pow(1.26, i), t + d, 0.35, 0.12)); break;
        case "zap": tone(220, t, 0.4, 0.2, "sawtooth", 55); hiss(t, 0.3, 0.12, 1800, "bandpass", 2); break;
        case "horn": [0, 0.18, 0.36].forEach((d) => { tone(466, t + d, 0.16, 0.16, "sawtooth"); tone(470, t + d, 0.16, 0.12, "square"); }); tone(466, t + 0.54, 0.7, 0.18, "sawtooth"); break;
        case "cheer": for (let i = 0; i < 6; i++) hiss(t + i * 0.08, 1.3, 0.05, 900 + i * 260, "bandpass", 0.5); break;
        case "whoosh": hiss(t, 0.6, 0.1, 600, "bandpass", 0.4); break;
        case "step": hiss(t, 0.05, 0.05, 500, "lowpass"); break;
        case "spray": hiss(t, 0.5, 0.05, 5000, "highpass"); break;
      }
    },
    clippers(on) {
      const c = ensure();
      if (!c) return;
      if (on && !buzz && !muted) {
        if (c.state === "suspended") void c.resume();
        const osc = c.createOscillator();
        osc.type = "sawtooth";
        osc.frequency.value = 118;
        const f = c.createBiquadFilter();
        f.type = "bandpass";
        f.frequency.value = 900;
        f.Q.value = 1.2;
        const g = c.createGain();
        g.gain.value = 0.0001;
        g.gain.exponentialRampToValueAtTime(0.05, c.currentTime + 0.1);
        const lfo = c.createOscillator();
        lfo.frequency.value = 3.1;
        const lg = c.createGain();
        lg.gain.value = 0.018;
        lfo.connect(lg).connect(g.gain);
        osc.connect(f).connect(g).connect(out!);
        osc.start();
        lfo.start();
        buzz = { osc, g, lfo };
      } else if (!on && buzz) {
        const b = buzz;
        buzz = null;
        b.g.gain.setTargetAtTime(0.0001, c.currentTime, 0.05);
        b.osc.stop(c.currentTime + 0.3);
        b.lfo.stop(c.currentTime + 0.3);
      }
    },
    setMuted(m) {
      muted = m;
      if (out && ctx) out.gain.setTargetAtTime(m ? 0 : 0.5, ctx.currentTime, 0.05);
      if (m) this.clippers(false);
    },
    dispose() {
      this.clippers(false);
      void ctx?.close();
      ctx = null;
    },
  };
}
