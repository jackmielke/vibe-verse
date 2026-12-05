/**
 * The moment you buy a home in Vibe Heights: the listing photo gets a SOLD
 * stamp, a gold key drops in on its tag, confetti, a fanfare, "Congrats".
 * Then Move in takes you up. Everything is CSS, one canvas of confetti and
 * a synthesised chord, so it costs nothing to load.
 */
import { useEffect, useRef, useState } from "react";
import { listingPhoto, type Tier } from "@/apartment/tiers";

function fanfare() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    void ctx.resume();
    const now = ctx.currentTime + 0.05;
    const master = ctx.createGain();
    master.gain.value = 0.16;
    master.connect(ctx.destination);
    // A rising arpeggio, then the chord held: C E G C' then C E G C' E'.
    const notes: Array<[number, number, number]> = [
      [523.25, 0, 0.18], [659.25, 0.12, 0.18], [783.99, 0.24, 0.18], [1046.5, 0.36, 1.6],
      [523.25, 0.36, 1.6], [659.25, 0.36, 1.6], [783.99, 0.36, 1.6], [1318.5, 0.5, 1.4],
    ];
    for (const [f, at, dur] of notes) {
      for (const [type, mul, vol] of [["triangle", 1, 1], ["sine", 2, 0.25]] as Array<[OscillatorType, number, number]>) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = type; o.frequency.value = f * mul;
        g.gain.setValueAtTime(0, now + at);
        g.gain.linearRampToValueAtTime(0.5 * vol, now + at + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, now + at + dur);
        o.connect(g).connect(master);
        o.start(now + at); o.stop(now + at + dur + 0.05);
      }
    }
    // Sparkles on top.
    for (let k = 0; k < 14; k++) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      const at = 0.5 + k * 0.07 + Math.random() * 0.05;
      o.type = "sine"; o.frequency.value = 2000 + Math.random() * 2500;
      g.gain.setValueAtTime(0, now + at);
      g.gain.linearRampToValueAtTime(0.12, now + at + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0005, now + at + 0.25);
      o.connect(g).connect(master);
      o.start(now + at); o.stop(now + at + 0.3);
    }
    window.setTimeout(() => void ctx.close(), 4000);
  } catch { /* sound is a nicety */ }
}

function Confetti({ colors }: { colors: string[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const g = c.getContext("2d");
    if (!g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => { c.width = c.clientWidth * dpr; c.height = c.clientHeight * dpr; };
    resize();
    const W = () => c.width, H = () => c.height;
    type P = { x: number; y: number; vx: number; vy: number; r: number; vr: number; w: number; h: number; col: string; life: number };
    const ps: P[] = [];
    const burst = (x: number, y: number, n: number, up: number) => {
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.6;
        const sp = (6 + Math.random() * 10) * dpr * up;
        ps.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, w: (5 + Math.random() * 6) * dpr, h: (3 + Math.random() * 4) * dpr, col: colors[i % colors.length], life: 0 });
      }
    };
    const t0 = performance.now();
    let fired = 0;
    let raf = 0;
    const step = () => {
      const t = (performance.now() - t0) / 1000;
      // Three volleys: both corners, then the middle.
      if (fired === 0 && t > 0.35) { burst(W() * 0.08, H(), 110, 1.15); burst(W() * 0.92, H(), 110, 1.15); fired = 1; }
      if (fired === 1 && t > 1.1) { burst(W() * 0.5, H() * 0.55, 160, 0.8); fired = 2; }
      if (fired === 2 && t > 1.9) { burst(W() * 0.25, H(), 70, 1.05); burst(W() * 0.75, H(), 70, 1.05); fired = 3; }
      g.clearRect(0, 0, W(), H());
      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i];
        p.life += 1 / 60;
        p.vy += 0.28 * dpr; p.vx *= 0.985; p.vy *= 0.985;
        p.x += p.vx; p.y += p.vy; p.r += p.vr;
        if (p.y > H() + 40 || p.life > 7) { ps.splice(i, 1); continue; }
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.r);
        g.scale(1, Math.cos(p.life * 9 + p.r));
        g.fillStyle = p.col;
        g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        g.restore();
      }
      if (fired < 3 || ps.length) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    window.addEventListener("resize", resize);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", resize); };
  }, [colors]);
  return <canvas ref={ref} className="pointer-events-none absolute inset-0 h-full w-full" />;
}

export function Celebration({ tier, name, balance, onMoveIn, onLater }: { tier: Tier; name: string; balance: number | null; onMoveIn(): void; onLater(): void }) {
  const [t, setT] = useState(0);
  useEffect(() => {
    fanfare();
    const t0 = performance.now();
    let raf = 0;
    const f = () => { const s = (performance.now() - t0) / 1000; setT(s); if (s < 3.5) raf = requestAnimationFrame(f); };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, []);
  const k = (a: number, d: number) => Math.min(1, Math.max(0, (t - a) / d));
  const back = (x: number) => { const c = 1.70158; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
  const stamp = k(0.45, 0.28);
  const key = k(0.9, 0.7);
  const words = k(1.3, 0.5);
  const btns = k(2.0, 0.4);
  const spent = Math.round(tier.price * (1 - k(0.6, 1.4)));
  const first = (name || "").trim().split(/\s+/)[0];
  const who = first && first.toLowerCase() !== "guest" ? `, ${first}` : "";
  const colors = [tier.accent, "#ffd36e", "#ffffff", "#f6a5c0", "#9fe3ff", "#c9a45c"];

  return (
    <div className="fixed inset-0 z-[90] overflow-hidden" style={{ fontFamily: "'DM Sans', system-ui, sans-serif" }} data-heights-keep>
      <div className="absolute inset-0 bg-[#120e0a]/80 backdrop-blur-md" style={{ opacity: k(0, 0.3) }} />
      <div className="absolute inset-0" style={{ background: `radial-gradient(ellipse at 50% 40%, ${tier.accent}66 0%, transparent 60%)`, opacity: k(0, 0.3) }} />
      {/* Light rays behind the card */}
      <div className="absolute left-1/2 top-[38%] h-[160vmax] w-[160vmax] -translate-x-1/2 -translate-y-1/2" style={{ background: "repeating-conic-gradient(from 0deg, rgba(255,230,170,0.07) 0deg 8deg, transparent 8deg 22deg)", transform: `translate(-50%,-50%) rotate(${t * 12}deg)`, opacity: k(0.3, 0.8) }} />
      <Confetti colors={colors} />

      <div className="relative flex h-full flex-col items-center justify-center gap-5 px-4">
        {/* The listing photo, now SOLD */}
        <div className="relative w-[min(86vw,460px)]" style={{ transform: `scale(${0.85 + 0.15 * back(k(0, 0.45))}) rotate(-1.5deg)`, opacity: k(0, 0.25) }}>
          <div className="overflow-hidden rounded-2xl bg-white p-2 shadow-2xl">
            <img src={listingPhoto(tier.id, "2-view")} alt="" className="aspect-[5/3] w-full rounded-xl object-cover" />
            <div className="flex items-center justify-between px-1.5 pb-0.5 pt-2 text-[#1d1a16]">
              <span className="text-[13px] font-semibold">{tier.emoji} {tier.name} · Unit {tier.unit}</span>
              <span className="text-[13px] font-bold">{tier.price.toLocaleString()} 🪙</span>
            </div>
          </div>
          {stamp > 0 && (
            <div className="absolute left-1/2 top-[38%] rounded-lg border-[5px] border-[#d0302a] px-5 py-1 text-[54px] font-black tracking-[0.12em] text-[#d0302a]" style={{ transform: `translate(-50%,-50%) rotate(-14deg) scale(${3 - 2 * back(stamp)})`, opacity: Math.min(1, stamp * 2) * 0.92, fontFamily: "Georgia, serif", textShadow: "0 0 1px #d0302a", background: "rgba(255,255,255,0.12)" }}>
              SOLD
            </div>
          )}
          {/* The key on its tag */}
          {key > 0 && (
            <div className="absolute -right-4 -top-4 sm:-right-14" style={{ transform: `translateY(${(1 - back(key)) * -160}px) rotate(${(1 - key) * 260 + Math.sin(t * 2.2) * 6}deg)`, opacity: Math.min(1, key * 3) }}>
              <svg width="120" height="120" viewBox="0 0 120 120" aria-hidden>
                <defs>
                  <linearGradient id="vhkey" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#fff1c2" /><stop offset="0.45" stopColor="#e2b85c" /><stop offset="1" stopColor="#9a6a22" />
                  </linearGradient>
                </defs>
                <g transform="rotate(-35 60 60)">
                  <circle cx="34" cy="60" r="20" fill="url(#vhkey)" stroke="#7a521a" strokeWidth="2" />
                  <circle cx="34" cy="60" r="8" fill="#120e0a" />
                  <rect x="52" y="55" width="54" height="10" rx="3" fill="url(#vhkey)" stroke="#7a521a" strokeWidth="2" />
                  <rect x="88" y="63" width="7" height="14" fill="url(#vhkey)" stroke="#7a521a" strokeWidth="1.5" />
                  <rect x="99" y="63" width="6" height="10" fill="url(#vhkey)" stroke="#7a521a" strokeWidth="1.5" />
                </g>
              </svg>
              <div className="absolute left-1 top-[70px] rotate-[18deg] rounded-md px-2 py-0.5 text-[13px] font-bold text-[#1d1a16] shadow" style={{ background: tier.accent }}>{tier.unit}</div>
            </div>
          )}
        </div>

        <div className="text-center" style={{ opacity: words, transform: `translateY(${(1 - words) * 18}px)` }}>
          <div className="text-[12px] font-semibold uppercase tracking-[0.35em] text-[#e6c98a]">Vibe Heights</div>
          <div className="mt-1 text-[44px] font-bold leading-[1.05] text-white sm:text-[56px]" style={{ fontFamily: "Georgia, serif", textShadow: `0 4px 30px ${tier.accent}aa` }}>Congrats{who}!</div>
          <div className="mt-2 text-[16px] text-white/85">You just bought the <b>{tier.name}</b>. It's yours on every device.</div>
          <div className="mt-1 text-[13px] text-white/55">Unit {tier.unit} · {tier.floor === 40 ? "the whole top floor" : `floor ${tier.floor}`} · {tier.area} m²</div>
          <div className="mt-2 font-mono text-[14px] text-[#ffcf6e]">−{(tier.price - spent).toLocaleString()} 🪙{balance != null ? `  ·  ${balance.toLocaleString()} left` : ""}</div>
        </div>

        <div className="flex gap-2" style={{ opacity: btns, transform: `translateY(${(1 - btns) * 12}px)`, pointerEvents: btns > 0.5 ? "auto" : "none" }}>
          <button onClick={onMoveIn} className="rounded-full px-7 py-3 text-[16px] font-bold text-[#1d1a16] shadow-xl transition hover:scale-[1.03]" style={{ background: `linear-gradient(180deg, #fff0c4, ${tier.accent})` }}>🔑 Move in</button>
          <button onClick={onLater} className="rounded-full bg-white/10 px-5 py-3 text-[14px] font-semibold text-white hover:bg-white/20">Later</button>
        </div>
      </div>
    </div>
  );
}
