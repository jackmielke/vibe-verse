/**
 * Sounds for the loft, all synthesised: the doorbell, the click of putting
 * something down, a switch, a purr, a piano note, and a lo-fi loop for the
 * record player and the disco ball. No files to fetch.
 */
export interface AptAudio {
  resume(): void;
  bell(): void;
  place(): void;
  pick(): void;
  click(): void;
  purr(): void;
  note(i: number): void;
  /** 0 off, 1 the record player's chill loop, 2 the party loop. */
  music(mode: 0 | 1 | 2): void;
  setMuted(m: boolean): void;
  dispose(): void;
}

export function createAudio(): AptAudio {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let muted = false;
  let mode: 0 | 1 | 2 = 0;
  let loopTimer = 0;
  let step = 0;

  const ensure = () => {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(ctx.destination);
    } catch { ctx = null; }
    return ctx;
  };

  const tone = (freq: number, at: number, dur: number, type: OscillatorType = "sine", vol = 0.3, glide?: number) => {
    const c = ensure();
    if (!c || !master) return;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (glide) o.frequency.exponentialRampToValueAtTime(glide, at + dur);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g); g.connect(master);
    o.start(at); o.stop(at + dur + 0.05);
  };

  const noise = (at: number, dur: number, vol: number, hp = 4000) => {
    const c = ensure();
    if (!c || !master) return;
    const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const s = c.createBufferSource();
    s.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = "highpass"; f.frequency.value = hp;
    const g = c.createGain(); g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(master);
    s.start(at);
  };

  // A little chord loop in D major-ish: Dmaj7, Bm7, Gmaj7, A7.
  const CHORDS = [[146.8, 185, 220, 277.2], [123.5, 146.8, 185, 220], [98, 123.5, 146.8, 185], [110, 138.6, 164.8, 196]];
  const tick = () => {
    const c = ctx;
    if (!c || mode === 0) return;
    const now = c.currentTime + 0.05;
    const party = mode === 2;
    const beat = party ? 0.25 : 0.42;
    const ch = CHORDS[Math.floor(step / 8) % 4];
    if (step % 8 === 0) ch.forEach((f, i) => tone(f * 2, now + i * 0.015, beat * 7.5, "triangle", party ? 0.05 : 0.06));
    if (step % 2 === 0) tone(ch[0] / 2, now, beat * 1.5, party ? "sawtooth" : "sine", party ? 0.12 : 0.18, ch[0] / 2.05);
    if (party || step % 4 === 0) tone(58, now, 0.18, "sine", 0.5, 40); // kick
    if (step % 4 === 2) noise(now, 0.12, party ? 0.25 : 0.12, 1800); // snare
    noise(now + beat / 2, 0.03, party ? 0.08 : 0.04, 7000); // hat
    if (!party && step % 8 === 6) tone(ch[(step / 2) % 4] * 4, now, 0.5, "sine", 0.04);
    step++;
    loopTimer = window.setTimeout(tick, beat * 1000);
  };

  return {
    resume() { const c = ensure(); if (c?.state === "suspended") void c.resume(); },
    bell() { const c = ensure(); if (!c) return; const t = c.currentTime; tone(880, t, 0.8, "sine", 0.35); tone(698.5, t + 0.35, 1.1, "sine", 0.35); },
    place() { const c = ensure(); if (!c) return; tone(180, c.currentTime, 0.12, "sine", 0.3, 90); noise(c.currentTime, 0.05, 0.1, 2000); },
    pick() { const c = ensure(); if (!c) return; tone(500, c.currentTime, 0.08, "sine", 0.15, 800); },
    click() { const c = ensure(); if (!c) return; noise(c.currentTime, 0.03, 0.3, 3000); tone(1400, c.currentTime, 0.03, "square", 0.05); },
    purr() { const c = ensure(); if (!c) return; for (let i = 0; i < 6; i++) tone(38, c.currentTime + i * 0.12, 0.1, "sawtooth", 0.08); },
    note(i) { const c = ensure(); if (!c) return; const f = 261.6 * Math.pow(2, [0, 2, 4, 5, 7, 9, 11, 12][((i % 8) + 8) % 8] / 12); tone(f, c.currentTime, 1.2, "triangle", 0.25); tone(f * 2, c.currentTime, 0.6, "sine", 0.06); },
    music(m) {
      if (m === mode) return;
      mode = m;
      window.clearTimeout(loopTimer);
      if (m !== 0 && ensure()) { step = 0; tick(); }
    },
    setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.5; },
    dispose() { window.clearTimeout(loopTimer); mode = 0; void ctx?.close().catch(() => {}); ctx = null; },
  };
}
