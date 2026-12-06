/**
 * Dude Heaven's HUD: the E prompt, the elevator panel, the bar menu, the
 * barber's chair, and the game meters (gym, rooftop shootout, ping pong, VR).
 * It polls `hub.ui()` itself, so City.tsx only mounts it.
 *
 * While a game runs, Space (and the big button) is the game button: it is
 * caught at the document in the capture phase so the city never jumps.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FLOORS, floorByKey } from "./layout";
import { CUTS, DRINKS } from "./data";
import type { Hub, HubUi } from "./index";

const GAME_MODES = new Set(["gym", "shoot", "pong", "vr", "stage"]);

const neon = (c: string) => ({
  borderColor: c,
  boxShadow: `0 0 22px ${c}55, inset 0 0 18px ${c}22`,
  background: "rgba(6,6,12,0.82)",
});

export function HubHud(props: { hub: React.MutableRefObject<Hub | null>; isTouch: boolean; onAct: () => void }) {
  const [ui, setUi] = useState<HubUi | null>(null);
  const last = useRef("");
  useEffect(() => {
    let id = 0;
    // Games move fast; the meters want ~20 fps, menus are fine at 4.
    const tick = () => {
      const h = props.hub.current;
      const u = h?.ui() ?? null;
      const show = u && (u.near || u.mode !== "walk" || u.nowPlaying) ? u : null;
      const key = show ? JSON.stringify(show) : "";
      if (key !== last.current) {
        last.current = key;
        setUi(show);
      }
      id = window.setTimeout(tick, show && GAME_MODES.has(show.mode) ? 50 : 250);
    };
    tick();
    return () => window.clearTimeout(id);
  }, [props.hub]);

  const uiRef = useRef(ui);
  uiRef.current = ui;
  useEffect(() => {
    const busy = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
    };
    const down = (e: KeyboardEvent) => {
      const u = uiRef.current;
      const h = props.hub.current;
      if (!u || !h || busy(e) || u.mode === "walk") return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        h.close();
        return;
      }
      if (GAME_MODES.has(u.mode) && (e.code === "Space" || e.key === " ")) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat) h.press();
        return;
      }
      const n = Number(e.key);
      if (!e.repeat && n >= 1 && n <= 9) {
        const list = u.mode === "lift" ? FLOORS.map((f) => f.key) : u.mode === "bar" ? DRINKS.map((d) => d.id) : u.mode === "barber" && u.barber?.phase === "menu" ? CUTS.map((c) => c.id) : null;
        if (list && n <= list.length) {
          e.preventDefault();
          e.stopImmediatePropagation();
          h.pick(list[n - 1]);
        }
      }
      // Movement keys do nothing while you are held at a station.
      if (GAME_MODES.has(u.mode) && u.mode !== "vr" && /^(KeyW|KeyA|KeyS|KeyD|Arrow)/.test(e.code)) e.stopImmediatePropagation();
    };
    const up = (e: KeyboardEvent) => {
      const u = uiRef.current;
      if (!u || busy(e) || !GAME_MODES.has(u.mode)) return;
      if (e.code === "Space" || e.key === " ") {
        e.preventDefault();
        e.stopImmediatePropagation();
        props.hub.current?.release();
      }
    };
    document.addEventListener("keydown", down, true);
    document.addEventListener("keyup", up, true);
    return () => {
      document.removeEventListener("keydown", down, true);
      document.removeEventListener("keyup", up, true);
    };
  }, [props.hub]);

  if (!ui) return null;
  const h = () => props.hub.current;
  const accent = ui.floor ? floorByKey(ui.floor).accent : "#53f3ff";
  const keyHint = (k: string) => (props.isTouch ? "" : ` (${k})`);

  // Walking about: the prompt pill and a now-playing chip in the club.
  if (ui.mode === "walk") {
    return (
      <div className="flex flex-col items-center gap-2" data-dude-heaven>
        {ui.nowPlaying && (
          <div className="rounded-full px-4 py-1 text-[11px] text-white border pointer-events-none backdrop-blur-md" style={neon("#ff4fd8")}>
            🎶 {ui.nowPlaying.inBreak ? `${ui.nowPlaying.band} are tuning up` : `${ui.nowPlaying.band}: ${ui.nowPlaying.title}`}
          </div>
        )}
        {ui.near && (
          <button
            onClick={(e) => {
              props.onAct();
              e.currentTarget.blur();
            }}
            className="rounded-full px-5 py-2.5 text-sm text-white border-2 backdrop-blur-md hover:brightness-125"
            style={neon(accent)}
          >
            {ui.near.emoji} {ui.near.label}
            {keyHint("E")}
          </button>
        )}
      </div>
    );
  }

  const card = "rounded-3xl border-2 text-white w-full backdrop-blur-md pointer-events-auto";
  const closeBtn = (label = "Done", k = "Esc") => (
    <button
      onClick={(e) => {
        h()?.close();
        e.currentTarget.blur();
      }}
      className="rounded-full px-4 py-1.5 text-xs border border-white/40 hover:bg-white/10 text-white pointer-events-auto"
    >
      {label}
      {keyHint(k)}
    </button>
  );
  const bigButton = (label: string, opts: { hold?: boolean } = {}) => (
    <button
      onPointerDown={(e) => {
        e.preventDefault();
        h()?.press();
      }}
      onPointerUp={(e) => {
        e.preventDefault();
        if (opts.hold) h()?.release();
      }}
      onPointerLeave={() => {
        if (opts.hold) h()?.release();
      }}
      className="rounded-full px-8 py-4 text-base font-bold text-white border-2 select-none touch-none pointer-events-auto active:scale-95 transition-transform"
      style={neon(accent)}
    >
      {label}
      {keyHint("Space")}
    </button>
  );

  let body: React.ReactNode = null;

  if (ui.mode === "lift" && ui.lift) {
    const riding = ui.lift.riding;
    body = (
      <div className={`${card} max-w-[22rem] px-5 py-4`} style={neon("#53f3ff")}>
        <div className="text-center">
          <div className="text-[11px] uppercase tracking-[0.3em] text-cyan-200">Dude Heaven</div>
          <div className="text-lg font-bold">{riding ? `Going to ${floorByKey(riding).name}` : "Where to?"}</div>
        </div>
        {riding ? (
          <div className="mt-4 mb-2">
            <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div className="h-full bg-cyan-300 transition-[width] duration-200" style={{ width: `${Math.min(100, (ui.lift.t / 1.6) * 100)}%` }} />
            </div>
            <div className="mt-2 text-center text-xs text-white/60">Smooth jazz. Mirrored ceiling. You look great.</div>
          </div>
        ) : (
          <div className="mt-3 flex flex-col-reverse gap-1.5">
            {FLOORS.map((f, i) => {
              const here = f.key === ui.lift!.from;
              return (
                <button
                  key={f.key}
                  onClick={(e) => {
                    h()?.pick(f.key);
                    e.currentTarget.blur();
                  }}
                  className="flex items-center gap-3 rounded-xl px-3 py-2 text-left border hover:bg-white/10"
                  style={{ borderColor: `${f.accent}88`, background: here ? `${f.accent}22` : undefined }}
                >
                  <span className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border" style={{ borderColor: f.accent, color: f.accent }}>
                    {f.label}
                  </span>
                  <span className="flex-1">
                    <span className="text-sm font-semibold">
                      {f.emoji} {f.name}
                    </span>
                    <span className="block text-[11px] text-white/60">{here ? "You are here" : f.blurb}</span>
                  </span>
                  {!props.isTouch && <span className="text-[11px] text-white/40">{i + 1}</span>}
                </button>
              );
            })}
          </div>
        )}
        {!riding && <div className="mt-3 flex justify-end">{closeBtn("Stay here")}</div>}
      </div>
    );
  }

  if (ui.mode === "bar" && ui.bar) {
    body = (
      <div className={`${card} max-w-[24rem] px-5 py-4`} style={neon("#ff4fd8")}>
        <div className="text-center">
          <div className="text-[11px] uppercase tracking-[0.3em] text-pink-200">The Bar at Dude Heaven</div>
          <div className="text-lg font-bold">What are you having?</div>
          <div className="text-xs text-white/60">Everything's on the house tonight.</div>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-1.5">
          {DRINKS.map((d, i) => (
            <button
              key={d.id}
              onClick={(e) => {
                h()?.pick(d.id);
                e.currentTarget.blur();
              }}
              className="flex items-center gap-3 rounded-xl px-3 py-2 text-left border border-pink-300/30 hover:bg-white/10"
              style={{ background: ui.bar!.served?.id === d.id ? "rgba(255,79,216,0.15)" : undefined }}
            >
              <span className="text-xl">{d.emoji}</span>
              <span className="flex-1">
                <span className="text-sm font-semibold">{d.name}</span>
                <span className="block text-[11px] text-white/60">{d.blurb}</span>
              </span>
              {!props.isTouch && <span className="text-[11px] text-white/40">{i + 1}</span>}
            </button>
          ))}
        </div>
        <div className="mt-3 rounded-xl bg-white/5 px-3 py-2 text-xs">
          <span className="font-semibold text-pink-200">Sal: </span>
          {ui.bar.line}
        </div>
        <div className="mt-3 flex justify-end">{closeBtn("Cheers")}</div>
      </div>
    );
  }

  if (ui.mode === "barber" && ui.barber) {
    const b = ui.barber;
    body = (
      <div className={`${card} max-w-[23rem] px-5 py-4`} style={neon("#53f3ff")}>
        <div className="text-center">
          <div className="text-[11px] uppercase tracking-[0.3em] text-cyan-200">💈 Fade Street Barbers</div>
          <div className="text-lg font-bold">{b.phase === "menu" ? "What are we doing today?" : b.phase === "cutting" ? b.cut?.name ?? "" : "Looking sharp."}</div>
        </div>
        {b.phase === "menu" && (
          <div className="mt-3 grid grid-cols-1 gap-1.5">
            {CUTS.map((c, i) => (
              <button
                key={c.id}
                onClick={(e) => {
                  h()?.pick(c.id);
                  e.currentTarget.blur();
                }}
                className="flex items-center gap-3 rounded-xl px-3 py-2 text-left border border-cyan-200/30 hover:bg-white/10"
              >
                <span className="text-xl">{c.emoji}</span>
                <span className="flex-1">
                  <span className="text-sm font-semibold">{c.name}</span>
                  <span className="block text-[11px] text-white/60">{c.blurb}</span>
                </span>
                {!props.isTouch && <span className="text-[11px] text-white/40">{i + 1}</span>}
              </button>
            ))}
          </div>
        )}
        <div className="mt-3 rounded-xl bg-white/5 px-3 py-2 text-sm leading-snug min-h-[3rem]">{b.line}</div>
        {b.phase === "cutting" && <div className="mt-2 text-center text-[11px] text-white/50">Sit back. Nobody rushes a cut here.</div>}
        {b.phase !== "cutting" && <div className="mt-3 flex justify-end">{closeBtn(b.phase === "done" ? "Thanks, man" : "Maybe later")}</div>}
      </div>
    );
  }

  if (ui.mode === "gym" && ui.gym) {
    const g = ui.gym;
    const run = g.lift === "run";
    const lastWord = g.last && g.last.ago < 0.7 ? (g.last.kind === "clean" ? "Clean!" : g.last.kind === "grind" ? "Grind it out" : "Missed the groove") : "";
    body = (
      <div className="w-full max-w-[26rem] flex flex-col items-center gap-3 pointer-events-none">
        <div className={`${card} px-5 py-3`} style={neon("#ffb547")}>
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[11px] uppercase tracking-[0.3em] text-amber-200">Iron Temple</div>
              <div className="text-base font-bold">{g.name}</div>
            </div>
            <div className="text-right">
              {run ? (
                <div className="text-2xl font-black tabular-nums">
                  {Math.floor(g.dist)}<span className="text-sm text-white/60"> / {g.goal} m</span>
                </div>
              ) : (
                <div className="text-2xl font-black tabular-nums">
                  {g.reps}<span className="text-sm text-white/60"> / {g.target}</span>
                </div>
              )}
              <div className="text-[11px] text-white/50">{run ? `${g.elapsed.toFixed(1)} s` : `${g.clean} clean`}</div>
            </div>
          </div>
          {!g.done && (
            <div className="mt-3">
              {run ? (
                <div className="h-3 rounded-full bg-white/10 overflow-hidden">
                  <div className="h-full bg-amber-300" style={{ width: `${Math.min(100, (g.speed / 9) * 100)}%` }} />
                </div>
              ) : (
                <div className="relative h-4 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="absolute inset-y-0 bg-emerald-400/70"
                    style={{ left: `${(g.zone.c - g.zone.half) * 100}%`, width: `${g.zone.half * 200}%` }}
                  />
                  <div className="absolute inset-y-0 w-1 bg-white shadow-[0_0_8px_white]" style={{ left: `calc(${g.needle * 100}% - 2px)` }} />
                </div>
              )}
              <div className="mt-1 h-4 text-center text-xs text-amber-100">{run ? "Tap to keep your stride up" : lastWord || "Tap when the line is in the green"}</div>
            </div>
          )}
          {g.done && (
            <div className="mt-2 text-center">
              <div className="text-lg font-bold">{run ? `${g.elapsed.toFixed(1)} s sprint` : `Set done, ${g.clean} of ${g.target} clean`}</div>
              <div className="text-xs text-white/60">
                {g.coins > 0 ? `+${g.coins} ✦` : "No more gym coins today, the pump is still free."} Best: {run ? (g.best ? `${g.best.toFixed(1)} s` : "none yet") : g.best}
              </div>
            </div>
          )}
        </div>
        <div className="flex items-center gap-3 pointer-events-auto">
          {bigButton(g.done ? "Rack it" : run ? "Stride" : "Lift")}
          {!g.done && closeBtn("Rack it")}
        </div>
      </div>
    );
  }

  if (ui.mode === "shoot" && ui.shoot) {
    const s = ui.shoot;
    const resWord: Record<string, string> = { swish: "Swish!", "rim-in": "Rattled in", short: "Short", long: "Long", "rim-out": "Rimmed out" };
    body = (
      <div className="w-full max-w-[26rem] flex flex-col items-center gap-3 pointer-events-none">
        <div className={`${card} px-5 py-3`} style={neon("#ff7a3d")}>
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[11px] uppercase tracking-[0.3em] text-orange-200">Rooftop Shootout</div>
              <div className="text-sm text-white/70">
                Spot {Math.min(5, s.spot + 1)} of 5{s.money && !s.done ? ", money ball 💰" : ""}
              </div>
            </div>
            <div className="text-right">
              <div className="text-2xl font-black tabular-nums">{s.score}</div>
              <div className={`text-xs tabular-nums ${s.clock < 10 ? "text-red-300" : "text-white/60"}`}>{Math.ceil(s.clock)} s</div>
            </div>
          </div>
          {!s.done && (
            <div className="mt-3">
              <div className="relative h-4 rounded-full bg-white/10 overflow-hidden">
                <div className="absolute inset-y-0 bg-emerald-400/70" style={{ left: `${(s.ideal - s.sweet) * 100}%`, width: `${s.sweet * 200}%` }} />
                {s.charge >= 0 && <div className="absolute inset-y-0 left-0 bg-orange-400/80" style={{ width: `${s.charge * 100}%` }} />}
              </div>
              <div className="mt-1 h-4 text-center text-xs text-orange-100">
                {s.last ? resWord[s.last.kind] : s.charge >= 0 ? "Let go in the green" : "Hold to shoot"}
              </div>
            </div>
          )}
          {s.done && (
            <div className="mt-2 text-center">
              <div className="text-lg font-bold">{s.score} points, {s.made} made</div>
              <div className="text-xs text-white/60">
                {s.coins > 0 ? `+${s.coins} ✦` : "No more shootout coins today."} Best: {s.best}
              </div>
            </div>
          )}
        </div>
        <div className="flex items-center gap-3 pointer-events-auto">
          {bigButton(s.done ? "Done" : "Shoot", { hold: true })}
          {!s.done && closeBtn("Walk off")}
        </div>
      </div>
    );
  }

  if (ui.mode === "pong" && ui.pong) {
    const p = ui.pong;
    const ring = p.incoming >= 0 ? Math.max(0, 1 - p.incoming) : -1;
    body = (
      <div className="w-full max-w-[24rem] flex flex-col items-center gap-3 pointer-events-none">
        <div className={`${card} px-5 py-3`} style={neon("#7cff6b")}>
          <div className="flex items-center justify-between">
            <div className="text-[11px] uppercase tracking-[0.3em] text-lime-200">Ping pong vs Spin</div>
            <div className="text-[11px] text-white/50">First to {p.to}</div>
          </div>
          <div className="mt-1 flex items-center justify-center gap-6 text-3xl font-black tabular-nums">
            <span>{p.you}</span>
            <span className="text-white/30 text-lg">:</span>
            <span>{p.them}</span>
          </div>
          <div className="text-center text-xs text-lime-100 h-4">{p.call}</div>
          {!p.done && (
            <div className="mt-2 flex justify-center">
              <div className="relative w-12 h-12">
                <div className="absolute inset-0 rounded-full border-2 border-lime-300/70" />
                {ring >= 0 && (
                  <div
                    className="absolute rounded-full border-2 border-white"
                    style={{ inset: `${-ring * 22}px`, opacity: 0.4 + (1 - ring) * 0.6 }}
                  />
                )}
              </div>
            </div>
          )}
          {p.done && <div className="mt-1 text-center text-xs text-white/60">{p.coins > 0 ? `+${p.coins} ✦` : "No more coins from the tables today."}</div>}
          {!p.done && <div className="mt-1 text-center text-[11px] text-white/50">Swing when the white ring meets the green one</div>}
        </div>
        <div className="flex items-center gap-3 pointer-events-auto">
          {bigButton(p.done ? "Good game" : "Swing")}
          {!p.done && closeBtn("Put the paddle down")}
        </div>
      </div>
    );
  }

  if (ui.mode === "vr" && ui.vr) {
    const v = ui.vr;
    body = (
      <>
        {v.buzz > 0 && (
          <div
            className="fixed inset-0 pointer-events-none"
            style={{ boxShadow: `inset 0 0 ${80 + v.buzz * 120}px rgba(255,40,80,${0.25 + v.buzz * 0.5})` }}
          />
        )}
        <div className="w-full max-w-[24rem] flex flex-col items-center gap-3 pointer-events-none self-start mt-16">
          <div className={`${card} px-5 py-3`} style={neon("#b46bff")}>
            <div className="flex items-center justify-between">
              <div className="text-[11px] uppercase tracking-[0.3em] text-violet-200">Haptic Arena</div>
              {v.phase === "run" && <div className={`text-sm tabular-nums ${v.clock < 10 ? "text-red-300" : "text-white/70"}`}>{Math.ceil(v.clock)} s</div>}
            </div>
            {v.phase === "suit" && <div className="mt-1 text-sm">Suiting up. The haptics tingle a bit. That's normal.</div>}
            {v.phase === "run" && (
              <div className="mt-1 flex items-end justify-between">
                <div className="text-3xl font-black tabular-nums">{v.score}</div>
                <div className="text-[11px] text-white/60 text-right">
                  Grab the orbs, dodge the drones
                  <br />
                  {v.collected} orbs, {v.hits} zaps
                </div>
              </div>
            )}
            {v.phase === "done" && (
              <div className="mt-2 text-center">
                <div className="text-lg font-bold">{v.score} points</div>
                <div className="text-xs text-white/60">
                  {v.coins > 0 ? `+${v.coins} ✦` : "No more arena coins today."} Best: {v.best}
                </div>
              </div>
            )}
          </div>
          {v.phase === "done" && <div className="pointer-events-auto">{bigButton("Take off the headset")}</div>}
          {v.phase === "run" && <div className="pointer-events-auto">{closeBtn("Take it off", "Esc")}</div>}
        </div>
      </>
    );
  }

  if (ui.mode === "stage" && ui.stage) {
    body = (
      <div className="w-full max-w-[22rem] flex flex-col items-center gap-3 pointer-events-none">
        <div className={`${card} px-5 py-3 text-center`} style={neon("#ff4fd8")}>
          <div className="text-[11px] uppercase tracking-[0.3em] text-pink-200">On stage with The Night Shift</div>
          <div className="text-lg font-bold">🎸 {ui.stage.song}</div>
          <div className="text-xs text-white/60">The crowd is losing it. You are the solo.</div>
        </div>
        <div className="pointer-events-auto">{bigButton("Take a bow")}</div>
      </div>
    );
  }

  if (!body) return null;
  return createPortal(
    <div className="fixed inset-0 z-[55] flex items-end sm:items-center justify-center p-4 pb-24 sm:pb-4 pointer-events-none select-none" data-dude-heaven-card>
      {body}
    </div>,
    document.body,
  );
}
