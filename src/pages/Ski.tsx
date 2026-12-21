/**
 * /ski: Snowline, a ski mountain. Giant Slalom, Downhill, a Big Air park and
 * Free Ride with a chairlift. The game is src/ski; this page is the door, the
 * HUD and the phone controls.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Joystick } from "@/magician/ui/Joystick";
import { useActiveCharacter } from "@/hooks/use-active-character";
import type { SkiGame, SkiHud } from "@/ski/engine";
import { EVENTS, type EventKey } from "@/ski/layout";
import { SKIES, type SkyKey } from "@/ski/sky";

type Phase = "splash" | "loading" | "playing" | "failed";
const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";
const DISPLAY = "'Bricolage Grotesque', Inter, system-ui, sans-serif";

const EVENT_CARDS: { key: EventKey; emoji: string; color: string }[] = [
  { key: "downhill", emoji: "⚡", color: "#e8213b" },
  { key: "slalom", emoji: "🚩", color: "#1f5fe0" },
  { key: "park", emoji: "🌀", color: "#8a3cf0" },
  { key: "free", emoji: "🚡", color: "#13a37a" },
];
const MEDAL = ["", "🥉", "🥈", "🥇"];
const MEDAL_NAME = ["No medal", "Bronze", "Silver", "Gold"];

const fmt = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, "0")}`;

function readBests(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem("ski.best") ?? "{}"); } catch { return {}; }
}

export default function Ski() {
  const mountRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<SkiGame | null>(null);
  const { character } = useActiveCharacter();
  const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const initialEvent = (params.get("event") as EventKey) in EVENTS ? (params.get("event") as EventKey) : "downhill";
  const [phase, setPhase] = useState<Phase>(() => (params.has("go") || params.has("shot") ? "loading" : "splash"));
  const [event, setEvent] = useState<EventKey>(initialEvent);
  const [sky, setSky] = useState<SkyKey>(() => {
    const p = params.get("sky") as SkyKey;
    if (p && SKIES[p]) return p;
    try { const v = localStorage.getItem("ski.sky") as SkyKey; if (v && SKIES[v]) return v; } catch { /* private mode */ }
    return "bluebird";
  });
  const [hud, setHud] = useState<SkiHud | null>(null);
  const [muted, setMuted] = useState(false);
  const [menu, setMenu] = useState(false);
  const [bests, setBests] = useState<Record<string, number>>(() => readBests());
  const [phone] = useState(() => typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)").matches ?? false));
  const bare = params.has("shot");
  const [help, setHelp] = useState(true);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  useEffect(() => {
    if (phase !== "loading") return;
    let game: SkiGame | null = null;
    let cancelled = false;
    const t = window.setTimeout(() => {
      void import("@/ski/engine").then(({ createSki }) => {
        if (cancelled || !mountRef.current) return;
        try {
          game = createSki(mountRef.current, {
            charId: character.id,
            sky,
            event,
            onHud: setHud,
            onReady: () => setPhase("playing"),
          });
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
    const t = window.setTimeout(() => setHelp(false), 12000);
    return () => window.clearTimeout(t);
  }, [phase]);

  useEffect(() => {
    if (hud?.results?.best) setBests(readBests());
  }, [hud?.results?.best, hud?.results?.value]);

  const g = gameRef.current;
  const pick = (e: EventKey) => {
    setEvent(e);
    setMenu(false);
    if (phase === "playing") gameRef.current?.start(e);
    else setPhase("loading");
  };
  const pickSky = (k: SkyKey) => {
    setSky(k);
    try { localStorage.setItem("ski.sky", k); } catch { /* private mode */ }
    gameRef.current?.setSky(k);
  };
  const onStick = useCallback((x: number, y: number) => gameRef.current?.setStick(x, y), []);
  const holdBtn = (b: "tuck" | "brake" | "jump" | "grab", label: string, cls: string) => (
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

  const card = "rounded-xl bg-slate-950/45 ring-1 ring-white/15 backdrop-blur-md";
  const toastColor = (tone: string) => tone === "good" ? "bg-emerald-400 text-emerald-950" : tone === "bad" ? "bg-rose-500 text-white" : tone === "trick" ? "bg-gradient-to-r from-fuchsia-500 to-violet-500 text-white" : "bg-white text-slate-900";

  return (
    <div className="fixed inset-0 select-none overflow-hidden bg-[#cfe6ff] text-white" style={{ fontFamily: "Inter, system-ui, sans-serif" }}>
      <div ref={mountRef} className="absolute inset-0" />

      {phase === "playing" && hud && !bare ? (
        <>
          {/* Top left: the clock. */}
          <div className={`pointer-events-none absolute ${card} px-3.5 py-2.5`} style={{ left: "max(env(safe-area-inset-left), 12px)", top: "max(env(safe-area-inset-top), 60px)", minWidth: 150 }}>
            <div className="text-[9px] font-bold tracking-[0.28em] text-white/65">{EVENTS[hud.event].name.toUpperCase()}</div>
            {hud.event === "park" ? (
              <div className="mt-1 text-[28px] font-semibold leading-none tracking-tight" style={{ fontFamily: MONO }}>
                {hud.score.toLocaleString()}<span className="ml-1 text-[11px] text-white/60">PTS</span>
              </div>
            ) : hud.event !== "free" ? (
              <div className="mt-1 text-[28px] font-semibold leading-none tracking-tight" style={{ fontFamily: MONO }}>
                {hud.time !== null ? fmt(hud.time) : "0:00.00"}
              </div>
            ) : (
              <div className="mt-1 text-[15px] font-semibold leading-tight">The whole mountain</div>
            )}
            {hud.gate ? (
              <div className="mt-1 text-[11px] text-white/75">🚩 Gate {Math.min(hud.gate[0] + 1, hud.gate[1])} / {hud.gate[1]}{hud.penalty ? <span className="ml-1 text-rose-300">+{hud.penalty}s</span> : null}</div>
            ) : null}
            {hud.event === "park" && hud.combo > 1 ? <div className="mt-1 text-[11px] font-bold text-fuchsia-300">Combo x{(1 + hud.combo * 0.25).toFixed(2)}</div> : null}
            {hud.bestDisplay ? <div className="mt-1 text-[10px] text-white/55">Best {hud.bestDisplay}</div> : null}
          </div>

          {/* Top right: speed, sound, menu. */}
          <div className="absolute flex flex-col items-end gap-2" style={{ right: "max(env(safe-area-inset-right), 12px)", top: "max(env(safe-area-inset-top), 12px)" }}>
            <div className="flex gap-2">
              <button className={`${card} px-2.5 py-1.5 text-[13px]`} onClick={(e) => { const v = !muted; setMuted(v); g?.setMuted(v); e.currentTarget.blur(); }}>{muted ? "🔇" : "🔊"}</button>
              <button className={`${card} px-3 py-1.5 text-[12px] font-semibold`} onClick={(e) => { setMenu((v) => !v); e.currentTarget.blur(); }}>☰ Events</button>
            </div>
            <div className={`pointer-events-none ${card} px-3 py-2 text-right`}>
              <div className="text-[30px] font-semibold leading-none" style={{ fontFamily: MONO }}>{hud.speed}</div>
              <div className="text-[9px] font-bold tracking-[0.25em] text-white/60">KM/H{hud.tucked ? " · TUCK" : ""}</div>
            </div>
          </div>

          {/* Right edge: the course, you and your ghost. */}
          {hud.event !== "free" && hud.phase !== "lift" ? (
            <div className="pointer-events-none absolute w-1.5 rounded-full bg-white/25" style={{ right: "max(env(safe-area-inset-right), 22px)", top: 150, bottom: phone ? 210 : 120 }}>
              {hud.ghostProgress !== null ? <div className="absolute left-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-cyan-300/80 ring-2 ring-cyan-100/50" style={{ top: `${hud.ghostProgress * 100}%` }} /> : null}
              <div className="absolute left-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow" style={{ top: `${hud.progress * 100}%` }} />
            </div>
          ) : null}

          {/* Toast. */}
          <div className="pointer-events-none absolute inset-x-0 flex justify-center px-3" style={{ top: phone ? "max(env(safe-area-inset-top), 150px)" : "max(env(safe-area-inset-top), 18px)" }}>
            {hud.toast ? (
              <div key={hud.toast.id} className={`max-w-[78vw] animate-in fade-in zoom-in-95 rounded-full px-4 py-1.5 text-center text-[14px] font-bold shadow-lg ${toastColor(hud.toast.tone)}`} style={{ fontFamily: hud.toast.tone === "trick" ? DISPLAY : undefined }}>
                {hud.toast.text}
              </div>
            ) : null}
          </div>

          {/* Lift: skip. */}
          {hud.phase === "lift" ? (
            <div className="absolute inset-x-0 flex justify-center" style={{ bottom: phone ? 190 : "max(env(safe-area-inset-bottom), 70px)" }}>
              <button className={`${card} px-5 py-2.5 text-[13px] font-semibold`} onClick={(e) => { g?.press("skip"); e.currentTarget.blur(); }}>
                🚡 {hud.liftLeft}s to the top · Skip ⏭
              </button>
            </div>
          ) : null}

          {/* Events menu. */}
          {menu ? (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-950/40 px-4" onClick={() => setMenu(false)}>
              <div className="w-full max-w-lg rounded-2xl bg-slate-950/80 p-4 ring-1 ring-white/15 backdrop-blur-md" onClick={(e) => e.stopPropagation()}>
                <EventGrid onPick={pick} bests={bests} current={hud.event} />
                <SkyPicker sky={sky} onPick={pickSky} />
                <div className="mt-3 flex justify-between text-[12px]">
                  <Link to="/" className="text-white/70 underline-offset-4 hover:underline">← Back to the Vibe Verse</Link>
                  <button className="font-semibold text-white/90" onClick={() => setMenu(false)}>Close</button>
                </div>
              </div>
            </div>
          ) : null}

          {/* Results. */}
          {hud.results && !menu ? (
            <div className="absolute inset-x-0 flex justify-center px-4" style={{ top: phone ? "18%" : "20%" }}>
              <div className="w-full max-w-sm rounded-2xl bg-white/95 p-5 text-center text-slate-900 shadow-2xl animate-in fade-in zoom-in-95">
                <div className="text-[11px] font-bold tracking-[0.3em] text-slate-500">{hud.results.title.toUpperCase()}</div>
                <div className="mt-1 text-[44px] leading-none">{MEDAL[hud.results.medal] || "🎿"}</div>
                <div className="mt-2 text-[34px] font-black tracking-tight" style={{ fontFamily: MONO }}>{hud.results.display}</div>
                <div className="text-[12px] font-semibold text-slate-500">{MEDAL_NAME[hud.results.medal]}{hud.results.best ? " · new personal best" : ""}</div>
                <div className="mt-3 space-y-1 text-[13px] text-slate-700">{hud.results.lines.map((l) => <div key={l}>{l}</div>)}</div>
                <MedalMarks event={hud.results.event} />
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <button className="rounded-full bg-slate-900 px-5 py-2 text-[13px] font-bold text-white" onClick={(e) => { g?.press("restart"); e.currentTarget.blur(); }}>Again</button>
                  <button className="rounded-full bg-slate-200 px-5 py-2 text-[13px] font-semibold" onClick={(e) => { setMenu(true); e.currentTarget.blur(); }}>Other events</button>
                  <button className="rounded-full bg-slate-200 px-5 py-2 text-[13px] font-semibold" onClick={(e) => { pick("free"); e.currentTarget.blur(); }}>Free ride</button>
                </div>
              </div>
            </div>
          ) : null}

          {/* Bottom: prompt and help. */}
          <div className="pointer-events-none absolute inset-x-0 flex flex-col items-center gap-2" style={{ bottom: phone ? 168 : "max(env(safe-area-inset-bottom), 16px)" }}>
            {hud.prompt && !phone && !hud.results && hud.phase !== "lift" ? <div className={`${card} px-3 py-1.5 text-[13px] font-medium`}>{hud.prompt}</div> : null}
            {!phone && help && !hud.results ? (
              <div className="rounded-full bg-slate-950/35 px-3 py-1 text-[11px] text-white/90 backdrop-blur-sm">
                A/D carve · W tuck · S hockey stop · hold Space and let go to pop · in the air: A/D spin, W/S flip, Shift grab · R restart
              </div>
            ) : null}
          </div>

          {phone ? (
            <>
              <div className="absolute" style={{ left: "max(env(safe-area-inset-left), 20px)", bottom: "max(env(safe-area-inset-bottom), 24px)" }}>
                <Joystick onMove={onStick} size={132} />
                {help ? <div className="mt-1 text-center text-[10px] text-white/85 drop-shadow">carve · up tuck · down stop</div> : null}
              </div>
              <div className="absolute flex flex-col items-end gap-3" style={{ right: "max(env(safe-area-inset-right), 16px)", bottom: "max(env(safe-area-inset-bottom), 24px)" }}>
                {hud.prompt && hud.phase !== "lift" && !hud.prompt.startsWith("W") ? (
                  <button className="h-11 rounded-full bg-[#ffc83d] px-4 text-[12px] font-bold text-black shadow-lg active:scale-95" onClick={() => g?.press(hud.prompt.startsWith("R") ? "restart" : "use")}>
                    {hud.prompt.startsWith("R") ? "↺ Again" : hud.prompt.replace(/^E · /, "")}
                  </button>
                ) : null}
                <div className="flex items-end gap-2.5">
                  {holdBtn("grab", "GRAB", "h-14 w-14 bg-fuchsia-500/45 text-[11px]")}
                  {holdBtn("jump", "JUMP", "h-20 w-20 bg-white/30 text-[13px]")}
                </div>
              </div>
            </>
          ) : null}
        </>
      ) : null}

      {phase === "splash" ? (
        <div className="absolute inset-0 overflow-y-auto" style={{ background: "linear-gradient(180deg, #123a7a 0%, #3c7fd4 40%, #bcdcff 75%, #f5f9ff 100%)" }}>
          <div className="mx-auto flex min-h-full max-w-2xl flex-col items-center justify-center px-5 py-10 text-center">
            <div className="text-[11px] font-bold tracking-[0.5em] text-white/80">A SKI MOUNTAIN IN THE VIBE VERSE</div>
            <h1 className="mt-2 text-[64px] font-black leading-none tracking-tight sm:text-[104px]" style={{ fontFamily: DISPLAY, textShadow: "0 6px 0 rgba(10,30,80,0.35)" }}>
              SNOWLINE
            </h1>
            <p className="mt-4 max-w-md text-[14px] leading-relaxed text-white drop-shadow">
              Lay down a carve, tuck the Wall at a hundred and twenty, and send the big kicker. Race your own ghost.
            </p>
            <div className="mt-6 w-full">
              <EventGrid onPick={pick} bests={bests} current={event} big />
              <SkyPicker sky={sky} onPick={pickSky} />
            </div>
            <Link to="/" className="mt-6 text-[12px] text-slate-700 underline-offset-4 hover:underline">Back to the Vibe Verse</Link>
          </div>
        </div>
      ) : null}

      {phase === "loading" ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-[13px] tracking-[0.3em] text-white" style={{ background: "linear-gradient(180deg, #3c7fd4 0%, #cfe6ff 100%)" }}>
          <div className="text-[40px]">⛷️</div>
          GROOMING THE PISTE
        </div>
      ) : null}

      {phase === "failed" ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#123a7a] px-6 text-center">
          <p className="max-w-sm text-[14px] text-white/85">Snowline could not start on this device. It needs WebGL, which this browser has switched off or does not have.</p>
          <Link to="/" className="rounded-full bg-white px-6 py-2 text-[13px] font-semibold text-black">Back to the Vibe Verse</Link>
        </div>
      ) : null}
    </div>
  );
}

function EventGrid({ onPick, bests, current, big }: { onPick: (e: EventKey) => void; bests: Record<string, number>; current: EventKey; big?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {EVENT_CARDS.map((c) => {
        const ev = EVENTS[c.key];
        const b = bests[c.key];
        return (
          <button
            key={c.key}
            onClick={(e) => { onPick(c.key); e.currentTarget.blur(); }}
            className={`rounded-xl px-3 text-left text-white shadow-lg transition-transform hover:scale-[1.02] active:scale-95 ${big ? "py-3" : "py-2"} ${current === c.key && !big ? "ring-2 ring-white" : ""}`}
            style={{ background: `linear-gradient(135deg, ${c.color}, ${c.color}cc)` }}
          >
            <div className={`${big ? "text-[17px]" : "text-[14px]"} font-bold`}>{c.emoji} {ev.name}</div>
            <div className="mt-0.5 text-[11px] leading-snug text-white/85">{ev.line}</div>
            {b !== undefined ? <div className="mt-1 text-[10px] font-semibold text-white/75">Best {ev.scored ? `${b.toLocaleString()} pts` : fmt(b)}</div> : null}
          </button>
        );
      })}
    </div>
  );
}

function SkyPicker({ sky, onPick }: { sky: SkyKey; onPick: (k: SkyKey) => void }) {
  return (
    <div className="mt-3 flex flex-wrap justify-center gap-1.5">
      {(Object.keys(SKIES) as SkyKey[]).map((k) => (
        <button
          key={k}
          onClick={(e) => { onPick(k); e.currentTarget.blur(); }}
          className={`rounded-full px-3 py-1 text-[12px] font-semibold transition ${sky === k ? "bg-white text-slate-900" : "bg-slate-950/35 text-white hover:bg-slate-950/50"}`}
        >
          {SKIES[k].emoji} {SKIES[k].name}
        </button>
      ))}
    </div>
  );
}

function MedalMarks({ event }: { event: EventKey }) {
  const ev = EVENTS[event];
  if (!ev.medals) return null;
  const show = (v: number) => (ev.scored ? `${v.toLocaleString()}` : fmt(v));
  return (
    <div className="mt-3 flex justify-center gap-3 text-[11px] text-slate-500">
      <span>🥇 {show(ev.medals[0])}</span>
      <span>🥈 {show(ev.medals[1])}</span>
      <span>🥉 {show(ev.medals[2])}</span>
    </div>
  );
}
