/**
 * /gravity: Gravity Isles, three floating islands where gravity breaks a
 * different way. Stickyside (walk on walls), Flipside (flip it upside down)
 * and Floatside (no gravity at all). The world is src/gravity; this page is
 * the door, the HUD and the phone controls. Vibe City's Gravity Gate (in the
 * Science Center) warps here with `?from=city`.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Joystick } from "@/magician/ui/Joystick";
import { useActiveCharacter } from "@/hooks/use-active-character";
import { arrivedByWarp, coverNow, warpOut } from "@/monolith/warp";
import type { GravityGame, GravityHud } from "@/gravity/engine";
import { ISLES, ISLE_ORDER, type IsleKey } from "@/gravity/isles";

type Phase = "splash" | "loading" | "playing" | "failed";
const DISPLAY = "'Bricolage Grotesque', Inter, system-ui, sans-serif";

const HELP: Record<IsleKey, string> = {
  stick: "WASD walk · Shift run · Space jump · drag or arrows to look · walk off any edge and keep going · bounce pads fling you up",
  flip: "WASD walk · Space jump · F flip gravity (on the ground, and once in the air) · drag or arrows to look",
  float: "WASD thrust where you look · Space up (and push off a rock) · C down · X brake · Shift boost · drag to look",
};

export default function Gravity() {
  const mountRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<GravityGame | null>(null);
  const { character } = useActiveCharacter();
  const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const fromCity = params.get("from") === "city";
  const [warped] = useState(() => arrivedByWarp());
  const [phase, setPhase] = useState<Phase>(() => (params.has("go") || params.has("shot") || warped ? "loading" : "splash"));
  const [isle, setIsle] = useState<IsleKey>(() => {
    const p = params.get("isle") as IsleKey;
    if (p && ISLES[p]) return p;
    try { const v = localStorage.getItem("gravity.isle") as IsleKey; if (v && ISLES[v]) return v; } catch { /* private mode */ }
    return "stick";
  });
  const [hud, setHud] = useState<GravityHud | null>(null);
  const [muted, setMuted] = useState(false);
  const [menu, setMenu] = useState(false);
  const [help, setHelp] = useState(true);
  const [phone] = useState(() => typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)").matches ?? false));
  const bare = params.has("shot");
  const backTo = fromCity ? "/city?spawn=gravity" : "/";
  const backLabel = fromCity ? "Back to Vibe City" : "Back to the Vibe Verse";

  useEffect(() => {
    if (warped) coverNow();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [warped]);

  useEffect(() => {
    if (phase !== "loading") return;
    let game: GravityGame | null = null;
    let cancelled = false;
    const t = window.setTimeout(() => {
      void import("@/gravity/engine").then(({ createGravity }) => {
        if (cancelled || !mountRef.current) return;
        try {
          game = createGravity(mountRef.current, {
            charId: character.id,
            isle,
            onHud: setHud,
            onReady: () => { setPhase("playing"); if (warped) void warpOut(); },
          });
          gameRef.current = game;
        } catch (e) {
          console.error(e);
          setPhase("failed");
          if (warped) void warpOut(0.4, false);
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
    setHelp(true);
    const t = window.setTimeout(() => setHelp(false), 16000);
    return () => window.clearTimeout(t);
  }, [phase, hud?.isle]);

  const go = (k: IsleKey) => {
    setIsle(k);
    setMenu(false);
    if (phase === "playing") { gameRef.current?.go(k); gameRef.current?.setPaused(false); }
    else setPhase("loading");
  };

  const g = gameRef.current;
  const onStick = useCallback((x: number, y: number) => gameRef.current?.setStick(x, y), []);
  const holdBtn = (b: "jump" | "flip" | "down" | "boost" | "brake", label: string, cls: string) => (
    <button
      className={`select-none rounded-full font-bold text-white ring-1 ring-white/50 backdrop-blur-sm active:scale-95 ${cls}`}
      style={{ touchAction: "none", WebkitUserSelect: "none" }}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); gameRef.current?.hold(b, true); }}
      onPointerUp={() => gameRef.current?.hold(b, false)}
      onPointerCancel={() => gameRef.current?.hold(b, false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {label}
    </button>
  );

  const cur = ISLES[hud?.isle ?? isle];
  const card = "rounded-2xl bg-[#14102e]/55 ring-1 ring-white/20 backdrop-blur-md";

  return (
    <div className="fixed inset-0 select-none overflow-hidden text-white" style={{ fontFamily: "Inter, system-ui, sans-serif", background: "#1b1446" }}>
      <div ref={mountRef} className="absolute inset-0" />

      {phase === "playing" && hud && !bare ? (
        <>
          {/* The flash when you go through a gate. */}
          {hud.flash > 0 ? <div className="pointer-events-none absolute inset-0 bg-white" style={{ opacity: Math.min(1, hud.flash) }} /> : null}

          {/* Top left: where you are and the gems. */}
          <div className={`pointer-events-none absolute ${card} px-3.5 py-2.5`} style={{ left: "max(env(safe-area-inset-left), 12px)", top: "max(env(safe-area-inset-top), 60px)", minWidth: 150 }}>
            <div className="text-[10px] font-bold tracking-[0.28em]" style={{ color: cur.colors.accent }}>GRAVITY ISLES</div>
            <div className="mt-0.5 text-[20px] font-black leading-tight" style={{ fontFamily: DISPLAY }}>{cur.emoji} {cur.name}</div>
            <div className="mt-1 text-[13px] font-semibold">💎 {hud.found} / {hud.of} <span className="text-white/60">· {hud.total} / {hud.totalOf} in all</span></div>
            {hud.isle === "flip" ? (
              <div className="mt-1 text-[11px] font-bold" style={{ color: hud.canFlip ? cur.colors.accent : "rgba(255,255,255,0.5)" }}>
                {hud.sign === 1 ? "⬇ gravity down" : "⬆ gravity up"} · {hud.canFlip ? "flip ready" : "flip spent, land first"}
              </div>
            ) : null}
          </div>

          {/* Top right: sound and menu. */}
          <div className="absolute flex gap-2" style={{ right: "max(env(safe-area-inset-right), 12px)", top: "max(env(safe-area-inset-top), 12px)" }}>
            <button className={`${card} px-2.5 py-1.5 text-[13px]`} onClick={(e) => { const v = !muted; setMuted(v); g?.setMuted(v); e.currentTarget.blur(); }}>{muted ? "🔇" : "🔊"}</button>
            <button className={`${card} px-3 py-1.5 text-[13px] font-semibold`} onClick={(e) => { setMenu(true); g?.setPaused(true); e.currentTarget.blur(); }}>☰ Isles</button>
          </div>

          {/* Toast. */}
          <div className="pointer-events-none absolute inset-x-0 flex justify-center px-3" style={{ top: phone ? "max(env(safe-area-inset-top), 170px)" : "max(env(safe-area-inset-top), 20px)" }}>
            {hud.toast ? (
              <div
                key={hud.toast.id}
                className={`max-w-[86vw] animate-in fade-in zoom-in-95 rounded-2xl px-4 py-2 text-center font-bold shadow-lg ${hud.toast.tone === "big" ? "text-[15px]" : "text-[14px]"}`}
                style={{
                  background: hud.toast.tone === "good" ? cur.colors.accent : hud.toast.tone === "big" ? "rgba(20,16,46,0.82)" : "rgba(255,255,255,0.92)",
                  color: hud.toast.tone === "big" ? "#fff" : "#14102e",
                  fontFamily: hud.toast.tone === "big" ? DISPLAY : undefined,
                  border: hud.toast.tone === "big" ? `1px solid ${cur.colors.accent}` : undefined,
                }}
              >
                {hud.toast.text}
              </div>
            ) : null}
          </div>

          {/* Menu: pick an isle, or leave. */}
          {menu ? (
            <div className="absolute inset-0 flex items-center justify-center bg-[#0a0820]/55 px-4" onClick={() => { setMenu(false); g?.setPaused(false); }}>
              <div className="w-full max-w-md rounded-2xl bg-[#14102e]/92 p-4 ring-1 ring-white/20 backdrop-blur-md" onClick={(e) => e.stopPropagation()}>
                <IslePicker current={hud.isle} onGo={go} />
                <div className="mt-3 flex items-center justify-between text-[12px]">
                  <Link to={backTo} className="text-white/75 underline-offset-4 hover:underline">← {backLabel}</Link>
                  <button className="text-white/50 hover:text-white/80" onClick={() => { g?.resetGems(); }}>Reset gems</button>
                  <button className="font-semibold text-white/90" onClick={() => { setMenu(false); g?.setPaused(false); }}>Keep playing</button>
                </div>
              </div>
            </div>
          ) : null}

          {/* Bottom help, desktop. */}
          {!phone && help ? (
            <div className="pointer-events-none absolute inset-x-0 flex justify-center px-4" style={{ bottom: "max(env(safe-area-inset-bottom), 16px)" }}>
              <div className="rounded-full bg-[#14102e]/60 px-3 py-1 text-[11px] text-white/90 backdrop-blur-sm">
                {HELP[hud.isle]} · Tab next isle · R restart
              </div>
            </div>
          ) : null}

          {phone ? (
            <>
              <div className="absolute" style={{ left: "max(env(safe-area-inset-left), 20px)", bottom: "max(env(safe-area-inset-bottom), 24px)" }}>
                <Joystick onMove={onStick} size={128} />
                {help ? <div className="mt-1 text-center text-[10px] text-white/85 drop-shadow">{hud.isle === "float" ? "thrust" : "walk"} · drag the screen to look</div> : null}
              </div>
              <div className="absolute flex items-end gap-2.5" style={{ right: "max(env(safe-area-inset-right), 16px)", bottom: "max(env(safe-area-inset-bottom), 24px)" }}>
                {hud.isle === "flip" ? holdBtn("flip", "FLIP", "h-16 w-16 text-[12px] bg-amber-400/45") : null}
                {hud.isle === "float" ? (
                  <div className="flex flex-col gap-2.5">
                    {holdBtn("brake", "STOP", "h-12 w-12 text-[10px] bg-white/25")}
                    {holdBtn("down", "DOWN", "h-14 w-14 text-[10px] bg-violet-400/40")}
                  </div>
                ) : holdBtn("boost", "RUN", "h-14 w-14 text-[10px] bg-white/25")}
                {holdBtn("jump", hud.isle === "float" ? "UP" : "JUMP", "h-20 w-20 text-[13px] bg-pink-500/45")}
              </div>
            </>
          ) : null}
        </>
      ) : null}

      {phase === "splash" ? (
        <div className="absolute inset-0 overflow-y-auto" style={{ background: "radial-gradient(120% 80% at 50% 0%, #7ec8ff 0%, #b18cff 45%, #1b1446 85%)" }}>
          <div className="mx-auto flex min-h-full max-w-2xl flex-col items-center justify-center px-5 py-10 text-center">
            <div className="text-[11px] font-bold tracking-[0.5em] text-white/85">THE VIBE VERSE, WITH THE RULES BENT</div>
            <h1 className="mt-2 text-[56px] font-black leading-[0.9] tracking-tight sm:text-[92px]" style={{ fontFamily: DISPLAY, textShadow: "0 6px 0 rgba(20,16,46,0.35)" }}>
              GRAVITY <span className="inline-block rotate-180">ISLES</span>
            </h1>
            <p className="mt-4 max-w-md text-[14px] leading-relaxed text-white/90">
              Three floating islands where gravity breaks a different way. Walk up walls and round the underside of the world, flip the sky and fall up, or float among the cows with no gravity at all. Find the 18 gravity gems.
            </p>
            <div className="mt-6 w-full max-w-md">
              <IslePicker current={isle} onGo={go} big />
            </div>
            <div className="mt-3 text-[12px] text-white/75">
              Playing as <span className="font-semibold text-white">{character.label}</span> · <Link to="/profile?tab=characters" className="underline underline-offset-4">change</Link>
            </div>
            <Link to={backTo} className="mt-6 text-[12px] text-white/70 underline-offset-4 hover:underline">{backLabel}</Link>
          </div>
        </div>
      ) : null}

      {phase === "loading" ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-[13px] tracking-[0.3em]" style={{ background: "#1b1446" }}>
          <div className="animate-spin text-[40px]" style={{ animationDuration: "2.4s" }}>{ISLES[isle].emoji}</div>
          BENDING GRAVITY
        </div>
      ) : null}

      {phase === "failed" ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#1b1446] px-6 text-center">
          <p className="max-w-sm text-[14px] text-white/85">Gravity Isles could not start on this device. It needs WebGL, which this browser has switched off or does not have.</p>
          <Link to={backTo} className="rounded-full bg-white px-6 py-2 text-[13px] font-semibold text-black">{backLabel}</Link>
        </div>
      ) : null}
    </div>
  );
}

function IslePicker({ current, onGo, big }: { current: IsleKey; onGo: (k: IsleKey) => void; big?: boolean }) {
  return (
    <div className="grid gap-2.5">
      {ISLE_ORDER.map((k) => {
        const s = ISLES[k];
        const on = k === current;
        return (
          <button
            key={k}
            onClick={(e) => { onGo(k); e.currentTarget.blur(); }}
            className={`rounded-xl px-3.5 text-left transition hover:scale-[1.015] active:scale-95 ${big ? "py-3" : "py-2.5"} ${on && !big ? "ring-2 ring-white" : "ring-1 ring-white/25"}`}
            style={{ background: `linear-gradient(100deg, ${s.colors.sky}cc, ${s.colors.horizon}55)` }}
          >
            <div className={`${big ? "text-[18px]" : "text-[15px]"} font-black`} style={{ fontFamily: DISPLAY, textShadow: "0 1px 2px rgba(0,0,0,0.35)" }}>{s.emoji} {s.name}</div>
            <div className="mt-0.5 text-[12px] leading-snug text-white/95" style={{ textShadow: "0 1px 2px rgba(0,0,0,0.35)" }}>{s.line}</div>
          </button>
        );
      })}
    </div>
  );
}
