/**
 * DEFEND LONDON, the page. Kai Mielke's idea: the Frostwing penguins raid
 * London by night with zeppelins and bombers, and you hold the city with the
 * anti-aircraft guns, the gun crews, the searchlights, the barrage balloons
 * and a 1917 biplane.
 *
 * Thin like every world here: the engine is `src/london/game.ts`, the rules
 * `src/london/rules.ts`. This file is menus, HUD and touch controls.
 */
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { createLondon, type Hud, type LondonEngine } from "@/london/game";
import { CITY_HP, UPGRADE_INFO, WAVES_TO_WIN } from "@/london/rules";

const MUTE_KEY = "london.muted";
const BEST_KEY = "london.best";

const serif = { fontFamily: "'Playfair Display', Georgia, 'Times New Roman', serif" } as const;

export default function DefendLondon() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<LondonEngine | null>(null);
  const [hud, setHud] = useState<Hud | null>(null);
  const [muted, setMuted] = useState(() => {
    try { return localStorage.getItem(MUTE_KEY) === "1"; } catch { return false; }
  });
  const [best, setBest] = useState(() => {
    try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; }
  });
  const [touch] = useState(() => typeof window !== "undefined" && matchMedia("(pointer: coarse)").matches);
  const stickRef = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const wrap = wrapRef.current, overlay = overlayRef.current;
    if (!wrap || !overlay) return;
    const eng = createLondon(wrap, overlay, setHud);
    engineRef.current = eng;
    return () => {
      eng.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setMuted(muted);
    try { localStorage.setItem(MUTE_KEY, muted ? "1" : "0"); } catch { /* private mode */ }
  }, [muted]);

  useEffect(() => {
    if (!hud) return;
    if ((hud.phase === "over" || hud.phase === "won") && hud.score > best) {
      setBest(hud.score);
      try { localStorage.setItem(BEST_KEY, String(hud.score)); } catch { /* fine */ }
    }
  }, [hud, best]);

  const eng = () => engineRef.current;
  const phase = hud?.phase ?? "title";
  const playing = phase === "siren" || phase === "raid";

  // The touch stick (flying, and slow aiming at the gun).
  const stickMove = (e: React.PointerEvent) => {
    const el = stickRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    let x = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    let y = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    setKnob({ x, y });
    eng()?.setStick(x, y);
  };
  const stickEnd = () => {
    setKnob({ x: 0, y: 0 });
    eng()?.setStick(0, 0);
  };

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#0b1020] text-white select-none">
      <div ref={wrapRef} className="absolute inset-0" />
      <canvas ref={overlayRef} className="absolute inset-0 w-full h-full pointer-events-none" />

      {/* Top bar */}
      <div className="absolute top-0 inset-x-0 flex items-center gap-2 p-2 sm:p-3 pointer-events-none">
        {/* The site's own Home button sits top-left on chromeless worlds; leave it room. */}
        <div className="w-24 sm:w-14 shrink-0" />
        {phase !== "title" && hud && (
          <>
            <div className="flex-1 max-w-xs rounded-full bg-black/50 px-3 py-1.5">
              <div className="flex justify-between text-[11px] uppercase tracking-wider text-sky-100/80">
                <span>City spirit</span><span>{hud.hp}</span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-white/15 overflow-hidden">
                <div className="h-full rounded-full transition-all" style={{ width: `${(hud.hp / CITY_HP) * 100}%`, background: hud.hp > 50 ? "#ffd27a" : hud.hp > 25 ? "#ff9a40" : "#7fd0ff" }} />
              </div>
            </div>
            <div className="rounded-full bg-black/50 px-3 py-1.5 text-sm tabular-nums">Wave {hud.wave}{hud.cleared < WAVES_TO_WIN ? `/${WAVES_TO_WIN}` : ""}</div>
            <div className="rounded-full bg-black/50 px-3 py-1.5 text-sm tabular-nums">⭐ {hud.score}</div>
            {phase === "raid" && <div className="hidden sm:block rounded-full bg-black/50 px-3 py-1.5 text-sm tabular-nums">✈️ {hud.left} left</div>}
          </>
        )}
        <div className="flex-1" />
        <button className="pointer-events-auto rounded-full bg-black/50 px-3 py-1.5 text-sm hover:bg-black/70" onClick={() => setMuted((m) => !m)}>{muted ? "🔇" : "🔊"}</button>
      </div>

      {/* Siren banner and toasts */}
      {hud?.banner && (
        <div className="absolute top-16 inset-x-0 flex justify-center pointer-events-none">
          <div className="animate-pulse rounded-xl border border-red-400/60 bg-red-950/70 px-5 py-3 text-center shadow-2xl">
            <div className="text-2xl sm:text-3xl font-black tracking-wide text-red-200" style={serif}>{hud.banner.split(":")[0]}</div>
            <div className="text-sm text-red-100/90">{hud.banner.split(":").slice(1).join(":").trim()}</div>
          </div>
        </div>
      )}
      {hud?.toast && !hud.banner && playing && (
        <div className="absolute top-16 inset-x-0 flex justify-center pointer-events-none">
          <div className="rounded-full bg-black/60 px-4 py-2 text-sm">{hud.toast}</div>
        </div>
      )}

      {/* Controls while playing */}
      {playing && hud && (
        <div className="absolute bottom-0 inset-x-0 p-2 sm:p-3 flex items-end gap-2 pointer-events-none">
          <div className="pointer-events-auto flex flex-wrap gap-1.5">
            {[0, 1, 2].map((i) => (
              <button key={i} onClick={() => eng()?.setPost(i)}
                className={`rounded-lg px-2.5 py-2 text-xs sm:text-sm ${hud.mode === "gun" && hud.post === i ? "bg-amber-300 text-black" : "bg-black/55 hover:bg-black/75"}`}>
                🎯 {i + 1}<span className="hidden sm:inline">. {["Embankment", "South Bank", "Cathedral Hill"][i]}</span>
              </button>
            ))}
            <button onClick={() => eng()?.setMode(hud.mode === "plane" ? "gun" : "plane")} disabled={hud.mode !== "plane" && hud.scrambleIn > 0}
              className={`rounded-lg px-2.5 py-2 text-xs sm:text-sm ${hud.mode === "plane" ? "bg-sky-300 text-black" : "bg-black/55 hover:bg-black/75"} disabled:opacity-50`}>
              ✈️ {hud.mode === "plane" ? `Land (${hud.planeHp} hp)` : hud.scrambleIn > 0 ? `Scramble in ${hud.scrambleIn}` : "Scramble"}
            </button>
            {hud.mode === "gun" && (
              <button onClick={() => eng()?.toggleZoom()} className={`rounded-lg px-2.5 py-2 text-xs sm:text-sm ${hud.zoom ? "bg-amber-300 text-black" : "bg-black/55"}`}>🔭</button>
            )}
          </div>
          <div className="flex-1" />
          {touch && (
            <div className="pointer-events-auto flex items-end gap-3">
              {hud.mode === "plane" && (
                <div ref={stickRef} className="relative h-28 w-28 rounded-full bg-white/10 border border-white/25 touch-none"
                  onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); stickMove(e); }}
                  onPointerMove={(e) => e.buttons && stickMove(e)} onPointerUp={stickEnd} onPointerCancel={stickEnd}>
                  <div className="absolute h-11 w-11 rounded-full bg-white/60" style={{ left: `calc(50% - 22px + ${knob.x * 34}px)`, top: `calc(50% - 22px + ${knob.y * 34}px)` }} />
                </div>
              )}
              <button className="h-24 w-24 rounded-full bg-red-500/80 active:bg-red-400 text-lg font-black touch-none"
                onPointerDown={() => eng()?.setFiring(true)} onPointerUp={() => eng()?.setFiring(false)} onPointerCancel={() => eng()?.setFiring(false)} onPointerLeave={() => eng()?.setFiring(false)}>
                FIRE
              </button>
            </div>
          )}
          {!touch && (
            <div className="hidden md:block rounded-lg bg-black/45 px-3 py-2 text-[11px] leading-5 text-white/75">
              {hud.mode === "gun"
                ? <>Drag or arrows to aim · hold click or Space to fire · right click or Z to zoom · 1 2 3 posts · F scramble</>
                : <>W S climb and dive · A D bank · Shift faster · Space or click to fire · F to land</>}
            </div>
          )}
        </div>
      )}

      {/* Title */}
      {phase === "title" && (
        <div className="absolute inset-0 flex items-center justify-center p-4 bg-gradient-to-b from-black/30 via-transparent to-black/60">
          <div className="max-w-md w-full rounded-2xl border border-amber-200/30 bg-[#0d1428]/85 p-6 text-center shadow-2xl backdrop-blur">
            <div className="text-xs uppercase tracking-[0.35em] text-amber-200/80">Night raid over the Thames</div>
            <h1 className="mt-2 text-5xl font-black leading-none text-amber-100" style={serif}>Defend London</h1>
            <p className="mt-4 text-sm text-sky-100/85">
              The Admiral's Frostwing are coming with zeppelins, bombers and fighter escorts, and their snow bombs freeze
              whatever they hit. Man the guns, light up the sky, raise the balloons, or scramble a biplane. Hold the city
              for {WAVES_TO_WIN} waves.
            </p>
            <button onClick={() => eng()?.start()} className="mt-5 w-full rounded-xl bg-amber-300 py-3 text-lg font-black text-black hover:bg-amber-200">
              🚨 Sound the siren
            </button>
            {best > 0 && <div className="mt-3 text-xs text-white/60">Best score: {best}</div>}
            <div className="mt-4 text-[11px] text-white/50">An idea by Kai Mielke. Nobody gets hurt: downed crews float home under umbrellas.</div>
          </div>
        </div>
      )}

      {/* Upgrade between waves */}
      {phase === "upgrade" && hud && hud.offer.length > 0 && (
        <div className="absolute inset-0 flex items-center justify-center p-4 bg-black/45">
          <div className="max-w-2xl w-full text-center">
            <div className="text-sm uppercase tracking-[0.3em] text-emerald-200">All clear</div>
            <div className="mt-1 text-3xl font-black" style={serif}>Wave {hud.wave} beaten. Pick one.</div>
            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              {hud.offer.map((id) => (
                <button key={id} onClick={() => eng()?.pick(id)}
                  className="rounded-2xl border border-white/15 bg-[#121a33]/90 p-4 text-left hover:border-amber-300 hover:bg-[#1a2444]">
                  <div className="text-3xl">{UPGRADE_INFO[id].emoji}</div>
                  <div className="mt-2 font-bold">{UPGRADE_INFO[id].name}</div>
                  <div className="mt-1 text-sm text-white/70">{UPGRADE_INFO[id].blurb}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* The end */}
      {(phase === "won" || phase === "over") && hud && (
        <div className="absolute inset-0 flex items-center justify-center p-4 bg-black/55">
          <div className="max-w-md w-full rounded-2xl border border-white/15 bg-[#0d1428]/90 p-6 text-center">
            <div className="text-6xl">{phase === "won" ? ({ gold: "🥇", silver: "🥈", bronze: "🥉", none: "🎖️" } as const)[hud.medal] : "🧊"}</div>
            <h2 className="mt-2 text-3xl font-black" style={serif}>{phase === "won" ? "London holds!" : "London froze solid"}</h2>
            <p className="mt-2 text-sm text-white/75">
              {phase === "won"
                ? `You saw off ${WAVES_TO_WIN} raids with the city at ${hud.hp} spirit. The crews are putting the kettle on.`
                : `The Frostwing turned the city into an ice rink on wave ${hud.wave}. Everyone is fine, just chilly.`}
            </p>
            <div className="mt-3 text-lg tabular-nums">⭐ {hud.score}{hud.score >= best && hud.score > 0 ? "  (best!)" : ""}</div>
            <div className="mt-5 flex flex-col gap-2">
              {phase === "won" && (
                <button onClick={() => eng()?.continueEndless()} className="rounded-xl bg-amber-300 py-3 font-black text-black hover:bg-amber-200">Keep going: endless raids</button>
              )}
              <button onClick={() => eng()?.start()} className="rounded-xl bg-white/10 py-3 font-bold hover:bg-white/20">Play again</button>
              <Link to="/" className="text-sm text-white/60 hover:text-white">Back to the hub</Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
