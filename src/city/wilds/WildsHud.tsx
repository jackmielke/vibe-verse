/**
 * The Wilds' HUD: the E prompt (read a glyph, light a brazier, open the
 * sarcophagus, the star shaft, the Sphinx, a Watcher), the card you are
 * reading, the Sphinx's riddle, and the braziers' count in the Sun Chamber.
 *
 * It polls `wilds.ui()` itself, so City.tsx only has to mount it.
 */
import { useEffect, useRef, useState } from "react";
import type { Wilds, WildsUi } from "./index";
import type { WalkUi } from "./watchers";
import type { RaceUi } from "./colosseum";
import type { ArenaUi } from "./arena";

const PULL_WORDS: Record<string, string> = {
  perfect: "Perfect pull!",
  good: "Good pull",
  early: "Too soon, wait for the lean",
  wrong: "Other rope! She leans the other way",
  again: "Now the other rope",
};

/** Walk the Stone: the lean needle (drawn every frame from the wall clock), the ropes, the way left. */
function WalkPanel(props: { walk: WalkUi; wilds: React.MutableRefObject<Wilds | null>; isTouch: boolean }) {
  const { walk } = props;
  const needle = useRef<HTMLDivElement>(null);
  const leftBtn = useRef<HTMLButtonElement>(null);
  const rightBtn = useRef<HTMLButtonElement>(null);
  const [flash, setFlash] = useState<{ pull: string; at: number } | null>(null);
  const pull = (side: "left" | "right") => {
    const r = props.wilds.current?.pull(side);
    if (r) setFlash({ pull: r, at: performance.now() });
  };
  useEffect(() => {
    let id = 0;
    const draw = () => {
      const lean = Math.sin((2 * Math.PI * ((performance.now() - walk.t0) / 1000)) / walk.period);
      if (needle.current) needle.current.style.left = `${(lean + 1) * 50}%`;
      const on = (el: HTMLButtonElement | null, k: number) => {
        if (el) el.style.boxShadow = k >= walk.good ? `0 0 ${k >= walk.perfect ? 26 : 14}px rgba(255,200,90,${k >= walk.perfect ? 0.95 : 0.55})` : "none";
      };
      on(leftBtn.current, -lean);
      on(rightBtn.current, lean);
      id = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(id);
  }, [walk.t0, walk.period, walk.good, walk.perfect]);
  useEffect(() => {
    if (walk.home) return;
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const side = k === "a" || k === "arrowleft" ? "left" : k === "d" || k === "arrowright" ? "right" : null;
      if (!side) return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) pull(side);
    };
    const swallow = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === "a" || k === "d" || k === "arrowleft" || k === "arrowright") e.stopPropagation();
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("keyup", swallow, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("keyup", swallow, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walk.home]);
  const zone = (1 - walk.good) * 50;
  const best = (1 - walk.perfect) * 50;
  const showFlash = flash && performance.now() - flash.at < 900;
  return (
    <div className="glass-panel backdrop-blur-md border-2 border-amber-300/80 text-white rounded-2xl px-4 py-3 w-[min(460px,94vw)]" style={{ background: "rgba(42,28,12,0.78)" }}>
      <div className="flex items-baseline justify-between text-[11px] uppercase tracking-[0.2em] text-amber-200/90">
        <span>🗿 Walk the Stone</span>
        <span className="tabular-nums normal-case tracking-normal text-xs text-amber-50/90">
          {walk.secs.toFixed(1)} s{walk.best != null ? <span className="opacity-70"> · best {walk.best.toFixed(1)} s</span> : null}
        </span>
      </div>
      {walk.home ? (
        <p className="mt-2 text-sm text-amber-50">She is home. Watch her turn round.</p>
      ) : (
        <>
          <div className="relative mt-3 h-6 rounded-full bg-black/40 overflow-hidden border border-white/15">
            <div className="absolute inset-y-0 left-0 bg-amber-400/35" style={{ width: `${zone}%` }} />
            <div className="absolute inset-y-0 left-0 bg-amber-300/70" style={{ width: `${best}%` }} />
            <div className="absolute inset-y-0 right-0 bg-amber-400/35" style={{ width: `${zone}%` }} />
            <div className="absolute inset-y-0 right-0 bg-amber-300/70" style={{ width: `${best}%` }} />
            <div ref={needle} className="absolute top-0 bottom-0 w-1.5 -ml-[3px] rounded bg-white shadow-[0_0_8px_white]" />
          </div>
          <div className="mt-1 h-4 text-center text-xs text-amber-100">{showFlash ? PULL_WORDS[flash!.pull] ?? "" : "Pull when the needle is in the gold"}</div>
          <div className="mt-2 flex gap-3">
            <button ref={leftBtn} onPointerDown={(e) => { e.preventDefault(); pull("left"); }} className="flex-1 rounded-xl border-2 border-amber-200/70 bg-white/10 py-3 text-base font-semibold active:bg-white/25 touch-none">
              ⟵ Pull left{props.isTouch ? "" : " (A)"}
            </button>
            <button ref={rightBtn} onPointerDown={(e) => { e.preventDefault(); pull("right"); }} className="flex-1 rounded-xl border-2 border-amber-200/70 bg-white/10 py-3 text-base font-semibold active:bg-white/25 touch-none">
              Pull right{props.isTouch ? "" : " (D)"} ⟶
            </button>
          </div>
          <div className="mt-3 h-2 rounded-full bg-black/40 overflow-hidden">
            <div className="h-full bg-gradient-to-r from-amber-500 to-amber-200" style={{ width: `${Math.min(100, (walk.s / walk.len) * 100)}%` }} />
          </div>
          <div className="mt-1 text-[11px] text-amber-100/80">{Math.max(0, walk.len - walk.s).toFixed(0)} m to the platform</div>
        </>
      )}
    </div>
  );
}

const ORD = ["1st", "2nd", "3rd", "4th"];

/** The chariot race: countdown, lap, place, the horses' wind, and touch reins. */
function RacePanel(props: { race: RaceUi; wilds: React.MutableRefObject<Wilds | null>; isTouch: boolean }) {
  const { race } = props;
  const c = () => props.wilds.current?.chariot;
  const hold = (s: number) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); c()?.steer(s); },
    onPointerUp: () => c()?.steer(0),
    onPointerLeave: () => c()?.steer(0),
    onPointerCancel: () => c()?.steer(0),
  });
  const btn = "rounded-xl border-2 border-amber-200/70 bg-white/10 py-3 text-base font-semibold active:bg-white/25 touch-none";
  return (
    <div className="glass-panel backdrop-blur-md border-2 border-amber-300/80 text-white rounded-2xl px-4 py-3 w-[min(460px,94vw)]" style={{ background: "rgba(42,28,12,0.78)" }}>
      <div className="flex items-baseline justify-between text-[11px] uppercase tracking-[0.2em] text-amber-200/90">
        <span>🏛️ Chariot race</span>
        {race.phase !== "countdown" && (
          <span className="tabular-nums normal-case tracking-normal text-xs text-amber-50/90">
            {(race.result ? race.result.time : race.t).toFixed(1)} s
          </span>
        )}
      </div>
      {race.phase === "countdown" ? (
        <div className="mt-2 text-center text-4xl font-black tabular-nums text-amber-100">{Math.max(1, Math.ceil(race.t))}</div>
      ) : race.phase === "done" && race.result ? (
        <p className="mt-2 text-center text-lg font-semibold text-amber-50">
          {race.result.place === 1 ? "🏆 Victor of the Colosseum!" : `You finished ${ORD[race.result.place - 1] ?? race.result.place}`}
        </p>
      ) : (
        <>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-black text-amber-100">{ORD[race.place - 1] ?? race.place}</span>
            <span className="text-sm tabular-nums text-amber-50">Lap {Math.min(race.lap, race.laps)} / {race.laps}</span>
          </div>
          <div className="mt-2 h-2 rounded-full bg-black/40 overflow-hidden" title="Horses' wind">
            <div className="h-full transition-[width] duration-150" style={{ width: `${Math.round(race.stamina * 100)}%`, background: race.stamina < 0.25 ? "#e06a4a" : "linear-gradient(90deg,#d99a2b,#ffe08a)" }} />
          </div>
          <div className="mt-1 h-4 text-[11px] text-amber-100/85">
            {race.scrape ? "Off the wall! You are scraping" : race.whip ? "Yah!" : race.stamina < 0.25 ? "The horses are blown, ease off the whip" : props.isTouch ? "Whip on the straights, steer round the turns" : "W or Space to whip, A and D to steer, S to brake"}
          </div>
          {props.isTouch && (
            <div className="mt-2 grid grid-cols-4 gap-2">
              <button className={btn} {...hold(-1)}>◀</button>
              <button className={btn} onPointerDown={(e) => { e.preventDefault(); c()?.whip(); }}>Whip</button>
              <button className={btn} onPointerDown={(e) => { e.preventDefault(); c()?.brake(true); }} onPointerUp={() => c()?.brake(false)} onPointerLeave={() => c()?.brake(false)}>Brake</button>
              <button className={btn} {...hold(1)}>▶</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** The Colosseum's games: two health bars, the call, and (in a fight on a phone) the controls. */
function ArenaPanel(props: { arena: ArenaUi; wilds: React.MutableRefObject<Wilds | null>; isTouch: boolean }) {
  const { arena } = props;
  const g = () => props.wilds.current?.gladiator;
  const duel = arena.mode === "duel";
  const hold = (fwd: number, side: number) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); g()?.move(fwd, side); },
    onPointerUp: () => g()?.move(0, 0),
    onPointerLeave: () => g()?.move(0, 0),
    onPointerCancel: () => g()?.move(0, 0),
  });
  const btn = "rounded-xl border-2 border-amber-200/70 bg-white/10 py-3 text-base font-semibold active:bg-white/25 touch-none";
  const W = (w: string) => (w === "sword" ? "🗡️" : "🔱");
  return (
    <div className="glass-panel backdrop-blur-md border-2 border-amber-300/80 text-white rounded-2xl px-4 py-3 w-[min(480px,94vw)]" style={{ background: "rgba(42,28,12,0.78)" }} data-testid="arena-panel">
      <div className="flex items-baseline justify-between text-[11px] uppercase tracking-[0.2em] text-amber-200/90">
        <span>{arena.event === "chariots" ? "🐎 Watching the chariots" : duel ? "🏛️ Gladiator bout" : "🏟️ Watching the gladiators"}</span>
        <button className="rounded-full px-2 py-0.5 text-[11px] normal-case tracking-normal hover:bg-white/15" onClick={(e) => { g()?.leave(); e.currentTarget.blur(); }}>
          Leave (E)
        </button>
      </div>
      {arena.event === "chariots" ? (
        <p className="mt-2 text-center text-sm text-amber-50/90">Four teams, four laps. The gladiators fight after the race.</p>
      ) : (
        <>
          <div className="mt-2 grid grid-cols-2 gap-3">
            {arena.side.map((sd, i) => (
              <div key={i}>
                <div className={`flex justify-between text-xs ${i === 1 ? "flex-row-reverse" : ""}`}>
                  <span className="font-semibold">{W(sd.weapon)} {sd.name}</span>
                  <span className="tabular-nums opacity-80">{sd.hp}</span>
                </div>
                <div className={`mt-1 h-2.5 overflow-hidden rounded-full bg-black/40 ${i === 1 ? "flex justify-end" : ""}`}>
                  <div className="h-full transition-[width] duration-150" style={{ width: `${sd.hp}%`, background: i === 0 ? "linear-gradient(90deg,#d99a2b,#ffe08a)" : "linear-gradient(90deg,#e06a4a,#a32a2a)" }} />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-2 h-5 text-center text-sm font-semibold text-amber-100">
            {arena.phase === "intro"
              ? `Ready... ${Math.max(1, Math.ceil(arena.t))}`
              : arena.phase === "done"
                ? arena.winner === 0
                  ? duel ? "🏆 You win! The crowd roars" : `🏆 ${arena.side[0].name} wins`
                  : duel ? "👍 The Emperor spares you" : `🏆 ${arena.side[1].name} wins`
                : arena.call ?? (duel ? (props.isTouch ? "Hit, block, circle round them" : "Space to strike, hold Shift to block, A and D to circle") : "")}
          </div>
          {duel && props.isTouch && arena.phase !== "done" && (
            <div className="mt-2 grid grid-cols-3 gap-2">
              <button className={btn} {...hold(0, 1)}>⟲</button>
              <button className={btn} {...hold(1, 0)}>▲</button>
              <button className={btn} {...hold(0, -1)}>⟳</button>
              <button className={btn} onPointerDown={(e) => { e.preventDefault(); g()?.block(true); }} onPointerUp={() => g()?.block(false)} onPointerLeave={() => g()?.block(false)}>🛡️ Block</button>
              <button className={btn} {...hold(-1, 0)}>▼</button>
              <button className={btn} onPointerDown={(e) => { e.preventDefault(); g()?.attack(); }}>⚔️ Strike</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function WildsHud(props: { wilds: React.MutableRefObject<Wilds | null>; isTouch: boolean; onAct: () => void }) {
  const [ui, setUi] = useState<WildsUi | null>(null);
  const lastKey = useRef("");
  useEffect(() => {
    let id = 0;
    const tick = () => {
      const u = props.wilds.current?.ui() ?? null;
      const show = u && (u.near || u.card || u.riddle || u.braziers || u.walk || u.race || u.arena) ? u : null;
      const key = show ? JSON.stringify(show) : "";
      if (key !== lastKey.current) {
        lastKey.current = key;
        setUi(show);
      }
      id = window.setTimeout(tick, show?.race || show?.arena ? 100 : 250);
    };
    tick();
    return () => window.clearTimeout(id);
  }, [props.wilds]);

  if (!ui) return null;
  const panel = "glass-panel backdrop-blur-md border text-white";
  const bg = { background: "rgba(42,28,12,0.72)" };
  const ring = "border-amber-300/80 shadow-[0_0_22px_rgba(255,190,90,0.35)]";
  const blur = (e: React.MouseEvent<HTMLButtonElement>) => e.currentTarget.blur();
  return (
    <div className="flex flex-col items-center gap-2 pointer-events-auto select-none max-w-[92vw]" data-wilds>
      {ui.arena && <ArenaPanel arena={ui.arena} wilds={props.wilds} isTouch={props.isTouch} />}
      {ui.race && <RacePanel race={ui.race} wilds={props.wilds} isTouch={props.isTouch} />}
      {ui.walk && <WalkPanel walk={ui.walk} wilds={props.wilds} isTouch={props.isTouch} />}
      {ui.dash && (
        <div className={`${panel} rounded-full px-4 py-1.5 text-sm font-semibold tabular-nums border-amber-200/60`} style={bg}>
          🏃 Pyramid Dash {ui.dash.t.toFixed(1)}s{ui.dash.best != null ? <span className="ml-2 text-xs opacity-70">best {ui.dash.best.toFixed(1)}s</span> : null}
        </div>
      )}
      {ui.scarabs && ui.scarabs.found > 0 && (
        <div className={`${panel} rounded-full px-3 py-1 text-xs border-amber-200/40`} style={bg}>
          🪲 Golden scarabs {ui.scarabs.found} of {ui.scarabs.total}
        </div>
      )}
      {ui.braziers && (
        <div className={`${panel} rounded-full px-4 py-1.5 text-xs border-amber-200/50`} style={bg}>
          {ui.braziers.solved ? "☀️ The way up is open" : `🔥 Braziers lit: ${ui.braziers.lit} of ${ui.braziers.total}`}
        </div>
      )}
      {ui.card && (
        <div className={`${panel} rounded-2xl px-5 py-4 border-2 ${ring} w-[min(440px,92vw)]`} style={bg}>
          <div className="flex items-start justify-between gap-3">
            <div className="text-[11px] uppercase tracking-[0.2em] text-amber-200/90">{ui.card.title}</div>
            <button
              onClick={(e) => {
                props.wilds.current?.closeCard();
                blur(e);
              }}
              className="text-white/60 hover:text-white text-sm leading-none"
              aria-label="Close"
            >
              ✕
            </button>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-amber-50">{ui.card.text}</p>
        </div>
      )}
      {ui.riddle && (
        <div className={`${panel} rounded-2xl px-5 py-4 border-2 ${ring} w-[min(460px,92vw)]`} style={bg}>
          <div className="text-[11px] uppercase tracking-[0.2em] text-amber-200/90">🦁 The Vibe Sphinx asks</div>
          <p className="mt-2 text-sm leading-relaxed text-amber-50">{ui.riddle.q}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {ui.riddle.a.map((a, i) => {
              const picked = ui.riddle!.answered === i;
              const tone = picked ? (ui.riddle!.ok ? "bg-emerald-500/40 border-emerald-300" : "bg-rose-500/40 border-rose-300") : "border-white/30 hover:bg-white/10";
              return (
                <button
                  key={a}
                  disabled={ui.riddle!.answered !== null}
                  onClick={(e) => {
                    props.wilds.current?.answer(i);
                    blur(e);
                  }}
                  className={`rounded-full border px-4 py-1.5 text-sm ${tone}`}
                >
                  {a}
                </button>
              );
            })}
          </div>
          {ui.riddle.answered !== null && (
            <p className="mt-3 text-xs text-amber-100/90">
              {ui.riddle.ok ? "\"Correct. You may pass, small one. The glyphs inside tell the order of the fires.\"" : "\"No.\" The Sphinx closes its eyes. A new riddle comes with tomorrow's sun."}
            </p>
          )}
        </div>
      )}
      {ui.near && !ui.arena && (
        <button
          onClick={(e) => {
            props.onAct();
            blur(e);
          }}
          className={`${panel} rounded-full px-5 py-2.5 text-sm border-2 ${ring} hover:bg-white/10`}
          style={bg}
        >
          {ui.near.emoji} {ui.near.verb}
          {props.isTouch ? "" : " (E)"}
          <span className="ml-2 text-[10px] uppercase tracking-[0.18em] opacity-70">{ui.near.name}</span>
        </button>
      )}
    </div>
  );
}
