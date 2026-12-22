/**
 * /glowtide: ride an orca (or a dolphin) through a neon sea at night. The
 * game is src/glowtide; this page is the door, the HUD and the phone controls.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Joystick } from "@/magician/ui/Joystick";
import { useActiveCharacter } from "@/hooks/use-active-character";
import { useWorldStamp } from "@/hooks/use-world-stamp";
import type { TideGame, TideHud } from "@/glowtide/engine";
import { MOUNTS, type MountKey } from "@/glowtide/physics";
import type { GameMode } from "@/glowtide/game";

type Phase = "splash" | "loading" | "playing" | "failed";
const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";
const DISPLAY = "'Bricolage Grotesque', Inter, system-ui, sans-serif";
const KIND = { surface: { c: "#2ff3ff", t: "ring" }, air: { c: "#ff4fd8", t: "high ring: dive, then let go" }, deep: { c: "#ffc94a", t: "deep ring: hold dive" } };

export default function Glowtide() {
  useWorldStamp("/glowtide", "Glowtide");
  const mountRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<TideGame | null>(null);
  const { character } = useActiveCharacter();
  const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const [phase, setPhase] = useState<Phase>(() => (params.has("go") || params.has("shot") ? "loading" : "splash"));
  const [mount, setMount] = useState<MountKey>(() => {
    const p = params.get("mount") as MountKey;
    if (p && MOUNTS[p]) return p;
    try { const v = localStorage.getItem("glowtide.mount") as MountKey; if (v && MOUNTS[v]) return v; } catch { /* private mode */ }
    return "orca";
  });
  const [mode, setMode] = useState<GameMode>(params.get("mode") === "free" ? "free" : params.get("mode") === "air" ? "air" : "run");
  const [hud, setHud] = useState<TideHud | null>(null);
  const [muted, setMuted] = useState(false);
  const [menu, setMenu] = useState(false);
  const [help, setHelp] = useState(true);
  const [phone] = useState(() => typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)").matches ?? false));
  const [best] = useState(() => { try { return Number(localStorage.getItem("glowtide.best") ?? 0) || 0; } catch { return 0; } });
  const bare = params.has("shot");

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  useEffect(() => {
    if (phase !== "loading") return;
    let game: TideGame | null = null;
    let cancelled = false;
    const t = window.setTimeout(() => {
      void import("@/glowtide/engine").then(({ createGlowtide }) => {
        if (cancelled || !mountRef.current) return;
        try {
          game = createGlowtide(mountRef.current, { charId: character.id, mount, mode, onHud: setHud, onReady: () => setPhase("playing") });
          gameRef.current = game;
        } catch (e) {
          console.error(e);
          setPhase("failed");
        }
      }).catch((e) => { console.error(e); setPhase("failed"); });
    }, 60);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
      game?.dispose();
      gameRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase === "loading" || phase === "playing"]);

  useEffect(() => {
    if (phase !== "playing") return;
    const t = window.setTimeout(() => setHelp(false), 14000);
    return () => window.clearTimeout(t);
  }, [phase]);

  const go = (m: GameMode, k: MountKey = mount) => {
    setMode(m);
    setMount(k);
    setMenu(false);
    try { localStorage.setItem("glowtide.mount", k); } catch { /* private mode */ }
    if (phase === "playing") gameRef.current?.start(m, k);
    else setPhase("loading");
  };

  const g = gameRef.current;
  const onStick = useCallback((x: number, y: number) => gameRef.current?.setStick(x, y), []);
  const holdBtn = (b: "boost" | "dive", label: string, cls: string) => (
    <button
      className={`select-none rounded-full font-bold ring-1 ring-white/40 backdrop-blur-sm active:scale-95 ${cls}`}
      style={{ touchAction: "none", WebkitUserSelect: "none" }}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); gameRef.current?.hold(b, true); }}
      onPointerUp={() => gameRef.current?.hold(b, false)}
      onPointerCancel={() => gameRef.current?.hold(b, false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {label}
    </button>
  );

  const card = "rounded-xl bg-[#060b22]/55 ring-1 ring-cyan-200/20 backdrop-blur-md";
  const toastColor = (tone: string) => tone === "good" ? "bg-cyan-300 text-cyan-950" : tone === "bad" ? "bg-fuchsia-500 text-white" : tone === "trick" ? "bg-gradient-to-r from-cyan-400 via-violet-500 to-fuchsia-500 text-white" : "bg-white/90 text-slate-900";
  const low = hud?.time !== null && hud?.time !== undefined && hud.time < 10;

  return (
    <div className="fixed inset-0 select-none overflow-hidden bg-[#060b22] text-white" style={{ fontFamily: "Inter, system-ui, sans-serif" }}>
      <div ref={mountRef} className="absolute inset-0" />

      {phase === "playing" && hud && !bare ? (
        <>
          {/* Top left: clock and score. */}
          <div className={`pointer-events-none absolute ${card} px-3.5 py-2.5`} style={{ left: "max(env(safe-area-inset-left), 12px)", top: "max(env(safe-area-inset-top), 60px)", minWidth: 130 }}>
            {hud.time !== null ? (
              <>
                <div className="text-[9px] font-bold tracking-[0.28em] text-cyan-100/70">TIDE</div>
                <div className={`mt-0.5 text-[32px] font-semibold leading-none tracking-tight ${low ? "text-fuchsia-300" : ""}`} style={{ fontFamily: MONO }}>{hud.time.toFixed(1)}</div>
              </>
            ) : <div className="text-[13px] font-semibold text-cyan-100">Free swim</div>}
            <div className="mt-1.5 text-[18px] font-semibold leading-none" style={{ fontFamily: MONO }}>{hud.score.toLocaleString()}</div>
            {hud.streak > 1 ? <div className="mt-1 text-[11px] font-bold text-cyan-300">Streak x{hud.streak}</div> : null}
          </div>

          {/* Top right: speed, boost, buttons. */}
          <div className="absolute flex flex-col items-end gap-2" style={{ right: "max(env(safe-area-inset-right), 12px)", top: "max(env(safe-area-inset-top), 12px)" }}>
            <div className="flex gap-2">
              <button className={`${card} px-2.5 py-1.5 text-[13px]`} onClick={(e) => { const v = !muted; setMuted(v); g?.setMuted(v); e.currentTarget.blur(); }}>{muted ? "🔇" : "🔊"}</button>
              <button className={`${card} px-2.5 py-1.5 text-[12px] font-semibold`} onClick={(e) => { g?.setCam(hud.cam === "director" ? "chase" : "director"); e.currentTarget.blur(); }}>{hud.cam === "director" ? "🎬" : "🎥"}</button>
              <button className={`${card} px-3 py-1.5 text-[12px] font-semibold`} onClick={(e) => { setMenu((v) => !v); g?.setPaused(!menu); e.currentTarget.blur(); }}>☰</button>
            </div>
            <div className={`pointer-events-none ${card} px-3 py-2 text-right`}>
              <div className="text-[28px] font-semibold leading-none" style={{ fontFamily: MONO }}>{hud.speed}</div>
              <div className="text-[9px] font-bold tracking-[0.25em] text-cyan-100/60">KM/H{hud.boosting ? " · BOOST" : hud.under ? " · DEEP" : ""}</div>
              <div className="mt-1.5 h-1.5 w-28 overflow-hidden rounded-full bg-white/15">
                <div className="h-full rounded-full" style={{ width: `${Math.round(hud.meter * 100)}%`, background: "linear-gradient(90deg,#2ff3ff,#b36bff)" }} />
              </div>
            </div>
          </div>

          {/* Toast. */}
          <div className="pointer-events-none absolute inset-x-0 flex justify-center px-3" style={{ top: phone ? "max(env(safe-area-inset-top), 120px)" : "max(env(safe-area-inset-top), 22px)" }}>
            {hud.toast ? (
              <div key={hud.toast.id} className={`max-w-[78vw] animate-in fade-in zoom-in-95 rounded-full px-4 py-1.5 text-center text-[14px] font-bold shadow-lg ${toastColor(hud.toast.tone)}`} style={{ fontFamily: hud.toast.tone === "trick" ? DISPLAY : undefined }}>
                {hud.toast.text}
              </div>
            ) : null}
          </div>

          {/* Next ring hint. */}
          {hud.mode !== "air" && hud.nextKind !== "surface" && !hud.result ? (
            <div className="pointer-events-none absolute inset-x-0 flex justify-center" style={{ top: phone ? "max(env(safe-area-inset-top), 160px)" : "max(env(safe-area-inset-top), 64px)" }}>
              <div className="rounded-full bg-[#060b22]/50 px-3 py-1 text-[11px] font-semibold backdrop-blur-sm" style={{ color: KIND[hud.nextKind].c }}>Next: {KIND[hud.nextKind].t}</div>
            </div>
          ) : null}

          {/* Menu. */}
          {menu ? (
            <div className="absolute inset-0 flex items-center justify-center bg-[#02040f]/55 px-4" onClick={() => { setMenu(false); g?.setPaused(false); }}>
              <div className="w-full max-w-md rounded-2xl bg-[#070d2a]/90 p-4 ring-1 ring-cyan-200/20 backdrop-blur-md" onClick={(e) => e.stopPropagation()}>
                <Picker mount={hud.mount} mode={hud.mode} onGo={(m, k) => { go(m, k); g?.setPaused(false); }} />
                <div className="mt-3 flex justify-between text-[12px]">
                  <Link to="/" className="text-white/70 underline-offset-4 hover:underline">← Back to the Vibe Verse</Link>
                  <button className="font-semibold text-white/90" onClick={() => { setMenu(false); g?.setPaused(false); }}>Keep swimming</button>
                </div>
              </div>
            </div>
          ) : null}

          {/* Results. */}
          {hud.result && !menu ? (
            <div className="absolute inset-x-0 flex justify-center px-4" style={{ top: phone ? "16%" : "18%" }}>
              <div className="w-full max-w-sm rounded-2xl bg-[#070d2a]/92 p-5 text-center shadow-2xl ring-1 ring-cyan-200/25 backdrop-blur-md animate-in fade-in zoom-in-95">
                <div className="text-[11px] font-bold tracking-[0.3em] text-cyan-200/70">THE TIDE RAN OUT</div>
                <div className="mt-2 text-[44px] font-black leading-none tracking-tight" style={{ fontFamily: MONO, color: "#9ffcff", textShadow: "0 0 24px rgba(47,243,255,0.55)" }}>{hud.result.score.toLocaleString()}</div>
                <div className="mt-1 text-[14px] font-bold" style={{ fontFamily: DISPLAY }}>{hud.result.rank}{hud.result.best ? " · new best!" : ""}</div>
                <div className="mt-3 grid grid-cols-2 gap-1.5 text-[12px] text-white/80">
                  <div>💫 {hud.result.rings} rings</div>
                  <div>🔥 best streak {hud.result.streak}</div>
                  <div>🌀 {hud.result.tricks.toLocaleString()} trick pts</div>
                  <div>🌊 {(hud.result.dist / 1000).toFixed(1)} km</div>
                </div>
                <div className="mt-2 text-[11px] text-white/50">Best {hud.result.bestScore.toLocaleString()}{hud.result.next ? ` · next rank at ${hud.result.next.toLocaleString()}` : ""}</div>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <button className="rounded-full bg-cyan-300 px-5 py-2 text-[13px] font-bold text-cyan-950" onClick={(e) => { go("run", hud.mount); e.currentTarget.blur(); }}>Again</button>
                  <button className="rounded-full bg-white/10 px-5 py-2 text-[13px] font-semibold ring-1 ring-white/20" onClick={(e) => { go("free", hud.mount); e.currentTarget.blur(); }}>Free swim</button>
                  <button className="rounded-full bg-white/10 px-5 py-2 text-[13px] font-semibold ring-1 ring-white/20" onClick={(e) => { go("run", hud.mount === "orca" ? "dolphin" : "orca"); e.currentTarget.blur(); }}>Ride the {hud.mount === "orca" ? "dolphin" : "orca"}</button>
                </div>
              </div>
            </div>
          ) : null}

          {/* Bottom help. */}
          {!phone && help && !hud.result ? (
            <div className="pointer-events-none absolute inset-x-0 flex justify-center" style={{ bottom: "max(env(safe-area-inset-bottom), 16px)" }}>
              <div className="rounded-full bg-[#060b22]/55 px-3 py-1 text-[11px] text-white/90 backdrop-blur-sm">
                A/D steer · W or Shift boost · hold S to dive, let go to breach · Space hop · in the air: A/D spin, W/S flip · V cameras · R restart
              </div>
            </div>
          ) : null}

          {phone ? (
            <>
              <div className="absolute" style={{ left: "max(env(safe-area-inset-left), 20px)", bottom: "max(env(safe-area-inset-bottom), 24px)" }}>
                <Joystick onMove={onStick} size={132} />
                {help ? <div className="mt-1 text-center text-[10px] text-white/85 drop-shadow">steer · in the air: spin and flip</div> : null}
              </div>
              <div className="absolute flex items-end gap-2.5" style={{ right: "max(env(safe-area-inset-right), 16px)", bottom: "max(env(safe-area-inset-bottom), 24px)" }}>
                <div className="flex flex-col gap-2.5">
                  {holdBtn("boost", "BOOST", "h-14 w-14 bg-cyan-400/40 text-[10px]")}
                  {holdBtn("dive", "DIVE", "h-14 w-14 bg-amber-400/40 text-[10px]")}
                </div>
                <button
                  className="h-20 w-20 select-none rounded-full bg-fuchsia-500/40 text-[13px] font-bold ring-1 ring-white/40 backdrop-blur-sm active:scale-95"
                  style={{ touchAction: "none" }}
                  onPointerDown={() => gameRef.current?.jump()}
                >
                  HOP
                </button>
              </div>
            </>
          ) : null}
        </>
      ) : null}

      {phase === "splash" ? (
        <div className="absolute inset-0 overflow-y-auto" style={{ background: "radial-gradient(120% 80% at 50% 110%, #0d5a6e 0%, #0a1a4a 38%, #060b22 70%), #060b22" }}>
          <div className="mx-auto flex min-h-full max-w-2xl flex-col items-center justify-center px-5 py-10 text-center">
            <div className="text-[11px] font-bold tracking-[0.5em] text-cyan-200/80">A NIGHT SEA IN THE VIBE VERSE</div>
            <h1 className="mt-2 text-[64px] font-black leading-none tracking-tight sm:text-[104px]" style={{ fontFamily: DISPLAY, color: "#c9fdff", textShadow: "0 0 30px rgba(47,243,255,0.6), 0 0 80px rgba(179,107,255,0.45)" }}>
              GLOWTIDE
            </h1>
            <p className="mt-4 max-w-md text-[14px] leading-relaxed text-white/85">
              Ride an orca through a sea that lights up where you swim. Dive deep and let go to breach under the aurora, spin it, land it clean, and keep the tide alive through the rings.
            </p>
            <div className="mt-6 w-full max-w-md">
              <Picker mount={mount} mode={mode} onGo={go} big />
            </div>
            <div className="mt-3 text-[12px] text-white/60">
              Riding as <span className="font-semibold text-white/85">{character.label}</span> · <Link to="/profile?tab=characters" className="underline underline-offset-4">change</Link>
              {best ? <> · best {best.toLocaleString()}</> : null}
            </div>
            <Link to="/" className="mt-6 text-[12px] text-white/50 underline-offset-4 hover:underline">Back to the Vibe Verse</Link>
          </div>
        </div>
      ) : null}

      {phase === "loading" ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-[13px] tracking-[0.3em] text-cyan-100" style={{ background: "#060b22" }}>
          <div className="text-[40px]">{MOUNTS[mount].emoji}</div>
          THE SEA IS WAKING UP
        </div>
      ) : null}

      {phase === "failed" ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#060b22] px-6 text-center">
          <p className="max-w-sm text-[14px] text-white/85">Glowtide could not start on this device. It needs WebGL, which this browser has switched off or does not have.</p>
          <Link to="/" className="rounded-full bg-white px-6 py-2 text-[13px] font-semibold text-black">Back to the Vibe Verse</Link>
        </div>
      ) : null}
    </div>
  );
}

function Picker({ mount, mode, onGo, big }: { mount: MountKey; mode: GameMode; onGo: (m: GameMode, k: MountKey) => void; big?: boolean }) {
  const [k, setK] = useState<MountKey>(mount);
  return (
    <div>
      <div className="grid grid-cols-2 gap-2.5">
        {(Object.keys(MOUNTS) as MountKey[]).map((key) => {
          const m = MOUNTS[key];
          const on = k === key;
          return (
            <button
              key={key}
              onClick={(e) => { setK(key); e.currentTarget.blur(); }}
              className={`rounded-xl px-3 text-left transition ${big ? "py-3" : "py-2"} ${on ? "bg-cyan-300/20 ring-2 ring-cyan-300" : "bg-white/5 ring-1 ring-white/15 hover:bg-white/10"}`}
            >
              <div className={`${big ? "text-[17px]" : "text-[14px]"} font-bold`}>{m.emoji} {m.name}</div>
              <div className="mt-0.5 text-[11px] leading-snug text-white/70">{m.line}</div>
            </button>
          );
        })}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <button className={`rounded-xl bg-gradient-to-r from-cyan-400 to-violet-500 px-3 font-bold text-white shadow-lg transition hover:scale-[1.02] active:scale-95 ${big ? "py-3 text-[16px]" : "py-2 text-[14px]"} ${mode === "run" && !big ? "ring-2 ring-white" : ""}`} onClick={(e) => { onGo("run", k); e.currentTarget.blur(); }}>
          🌊 Tide Run
          <div className="text-[11px] font-medium text-white/85">Rings keep the clock alive</div>
        </button>
        <button className={`rounded-xl bg-white/10 px-3 font-bold ring-1 ring-white/20 transition hover:bg-white/15 active:scale-95 ${big ? "py-3 text-[16px]" : "py-2 text-[14px]"} ${mode === "free" && !big ? "ring-2 ring-white" : ""}`} onClick={(e) => { onGo("free", k); e.currentTarget.blur(); }}>
          🌌 Free Swim
          <div className="text-[11px] font-medium text-white/70">No clock, just the sea</div>
        </button>
        <button className={`col-span-2 rounded-xl bg-gradient-to-r from-fuchsia-500 to-amber-400 px-3 font-bold text-white shadow-lg transition hover:scale-[1.02] active:scale-95 ${big ? "py-3 text-[16px]" : "py-2 text-[14px]"} ${mode === "air" && !big ? "ring-2 ring-white" : ""}`} onClick={(e) => { onGo("air", k); e.currentTarget.blur(); }}>
          🏄 Big Air
          <div className="text-[11px] font-medium text-white/85">Giant waves. Launch off the crests, 90 seconds</div>
        </button>
      </div>
    </div>
  );
}
