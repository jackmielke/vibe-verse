/**
 * THAT'S A THING: the page.
 *
 * Good vibes against bad vibes, side on, down one lane. Tap a friendie to send
 * it out of the Vibe Tower; it walks toward the Gloom Fort and fights
 * whatever bad vibe it meets. Knock the fort down to win.
 *
 * Thin like every world here: the rules are `src/thing/game.ts` (pure, tested
 * in `src/test/thatsAThing.test.ts`), the drawing is `draw.ts`, the noises
 * `audio.ts`. This file owns the menus, the buttons and the loop.
 *
 * Keys: 1 to 5 send your squad, Q levels the Vibe Jar, Space fires the Good Vibes Blast,
 * arrows or a drag pan the lane, Esc pauses.
 *
 * `window.__thing` is the test hook: `state()`, `start(stage)`,
 * `settle(seconds, auto)`, `send(kind)`, `screen()`. `?shot` lets the
 * autopilot play with no menus, for the card art. `?stage=0|1|2&go` skips the
 * title.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import {
  autopilot, BADDIES, blast, BLAST, canBlast, canLevelJar, canSend, DEFAULT_SQUAD, drain, FRIENDIES, JAR, levelJar, newGame, send,
  SQUAD_SIZE, STAGES, stars, step, TOWER_HP, UNITS, unlocked, type Game, type Kind,
} from "@/thing/game";
import { absorb, clampLeft, drawFrame, fitView, newFx, portrait, span, stepFx, type Fx, type View } from "@/thing/draw";
import { ThingAudio } from "@/thing/audio";
import { reportArcadeScore } from "@/arcade/report";

type Screen = "title" | "playing" | "paused" | "over";

const MUTE_KEY = "thing.muted";
const BEST_KEY = "thing.best";
const SQUAD_KEY = "thing.squad";
const HUD_BOTTOM = 104;

const params = () => (typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search));

type Best = Record<number, { stars: number; time: number }>;
const readBest = (): Best => {
  try { return JSON.parse(localStorage.getItem(BEST_KEY) || "{}") as Best; } catch { return {}; }
};
const totalStars = (b: Best) => Object.values(b).reduce((n, v) => n + (v?.stars ?? 0), 0);
/** The saved squad, minus anything not unlocked, topped up from the default. */
const readSquad = (stars: number, all: boolean): Kind[] => {
  let saved: Kind[] = [];
  try { saved = JSON.parse(localStorage.getItem(SQUAD_KEY) || "[]") as Kind[]; } catch { /* fine */ }
  const ok = (k: Kind) => FRIENDIES.includes(k) && (all || unlocked(k, stars));
  const out = Array.isArray(saved) ? saved.filter(ok) : [];
  for (const k of DEFAULT_SQUAD) if (out.length < SQUAD_SIZE && !out.includes(k)) out.push(k);
  return out.slice(0, SQUAD_SIZE);
};
const readMuted = (): boolean => {
  try { return localStorage.getItem(MUTE_KEY) === "1"; } catch { return false; }
};

declare global {
  interface Window {
    __thing?: {
      state: () => Game;
      start: (stage?: number) => void;
      settle: (seconds: number, auto?: boolean) => void;
      send: (k: Kind) => boolean;
      screen: () => Screen;
      pan: (left: number) => void;
    };
  }
}


function Portrait({ kind, size = 56 }: { kind: Kind; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = size * dpr;
    c.height = size * dpr;
    let raf = 0;
    const t0 = performance.now();
    const tick = () => {
      portrait(c, kind, (performance.now() - t0) / 1000);
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [kind, size]);
  return <canvas ref={ref} style={{ width: size, height: size }} />;
}

export default function ThatsAThing() {
  const p0 = params();
  const shot = p0.has("shot");
  const stage0 = Math.max(0, Math.min(STAGES.length - 1, Number(p0.get("stage")) || 0));

  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game>(newGame(stage0, Date.now() & 0xffff));
  const fxRef = useRef<Fx>(newFx());
  const viewRef = useRef<View>(fitView(800, 500, 1, HUD_BOTTOM));
  const audioRef = useRef(new ThingAudio());
  const screenRef = useRef<Screen>("title");
  const autoRef = useRef(true);
  const userPanAt = useRef(-1e9);

  const [screen, setScreenState] = useState<Screen>("title");
  const [muted, setMuted] = useState(readMuted);
  const [best, setBest] = useState<Best>(readBest);
  // `?all` opens every friendie, legendaries included, for a look.
  const allOpen = p0.has("all");
  const [squad, setSquad] = useState<Kind[]>(() => readSquad(totalStars(readBest()), allOpen));
  const squadRef = useRef(squad);
  squadRef.current = squad;
  const toggleSquad = useCallback((k: Kind) => {
    setSquad((sq) => {
      const next = sq.includes(k) ? sq.filter((x) => x !== k) : sq.length < SQUAD_SIZE ? [...sq, k] : [...sq.slice(0, SQUAD_SIZE - 1), k];
      try { localStorage.setItem(SQUAD_KEY, JSON.stringify(next)); } catch { /* fine */ }
      return next;
    });
  }, []);
  const [stage, setStage] = useState(stage0);
  const [hud, setHud] = useState(() => snapshotHud(gameRef.current));
  const [result, setResult] = useState<null | { won: boolean; time: number; stars: number; pops: number; stage: number }>(null);

  const setScreen = useCallback((s: Screen) => {
    screenRef.current = s;
    setScreenState(s);
  }, []);

  const start = useCallback((st: number) => {
    audioRef.current.unlock();
    gameRef.current = newGame(st, (Date.now() & 0xffff) + 3);
    fxRef.current = newFx();
    autoRef.current = false;
    setStage(st);
    setResult(null);
    setScreen("playing");
    // Start looking at the tower, where your friendies come from.
    const v = viewRef.current;
    v.left = clampLeft(v, 1e9);
  }, [setScreen]);

  const toMenu = useCallback(() => {
    gameRef.current = newGame(stage, Date.now() & 0xffff);
    fxRef.current = newFx();
    autoRef.current = true;
    setResult(null);
    setScreen("title");
  }, [setScreen, stage]);

  const finish = useCallback((g: Game) => {
    if (!g.over) return;
    const won = g.over.won;
    const st = won ? stars(g.stage, g.over.time) : 0;
    setResult({ won, time: g.over.time, stars: st, pops: g.pops, stage: g.stage });
    if (won) {
      setBest((b) => {
        const prev = b[g.stage];
        const next = { ...b, [g.stage]: { stars: Math.max(prev?.stars ?? 0, st), time: Math.min(prev?.time ?? 1e9, g.over!.time) } };
        try { localStorage.setItem(BEST_KEY, JSON.stringify(next)); } catch { /* fine */ }
        return next;
      });
    }
    reportArcadeScore("thing", g.pops * 10 + (won ? 1000 * (g.stage + 1) : 0), won);
    setScreen("over");
  }, [setScreen]);

  useEffect(() => {
    audioRef.current.setMuted(muted);
    try { localStorage.setItem(MUTE_KEY, muted ? "1" : "0"); } catch { /* fine */ }
  }, [muted]);

  // The loop.
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    let last = performance.now();
    let hudT = 0;
    const resize = () => {
      const r = wrap.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(r.height * dpr);
      canvas.style.width = `${r.width}px`;
      canvas.style.height = `${r.height}px`;
      const old = viewRef.current;
      const v = fitView(r.width, r.height, dpr, HUD_BOTTOM);
      v.left = clampLeft(v, old.left);
      viewRef.current = v;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const g = gameRef.current;
      const s = screenRef.current;
      if (s === "playing" || s === "title") {
        if (autoRef.current) autopilot(g, squadRef.current);
        step(g, dt);
        const ev = drain(g);
        absorb(fxRef.current, ev);
        if (s === "playing") audioRef.current.play(ev);
        if (g.over) {
          if (s === "playing") finish(g);
          else {
            gameRef.current = newGame(g.stage, (g.seed + 1) & 0xffff);
          }
        }
      }
      stepFx(fxRef.current, dt);
      follow(viewRef.current, g, dt, now - userPanAt.current > 3500);
      drawFrame(ctx, viewRef.current, gameRef.current, fxRef.current, now / 1000);
      hudT -= dt;
      if (hudT <= 0) {
        hudT = 0.1;
        setHud(snapshotHud(gameRef.current));
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [finish]);

  useEffect(() => () => audioRef.current.close(), []);

  const act = useCallback((what: Kind | "jar" | "blast") => {
    const g = gameRef.current;
    if (screenRef.current !== "playing") return;
    audioRef.current.unlock();
    let ok = false;
    if (what === "jar") ok = levelJar(g);
    else if (what === "blast") ok = blast(g);
    else ok = send(g, what);
    if (ok) {
      const ev = drain(g);
      audioRef.current.play(ev);
      absorb(fxRef.current, ev);
    }
    setHud(snapshotHud(g));
  }, []);

  // Keys.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.repeat && !e.key.startsWith("Arrow")) return;
      const s = screenRef.current;
      if (e.key === "Escape") {
        if (s === "playing") setScreen("paused");
        else if (s === "paused") setScreen("playing");
        return;
      }
      if (s !== "playing") return;
      const slot = "12345".indexOf(e.key);
      const k = slot >= 0 && e.key.length === 1 ? squadRef.current[slot] : undefined;
      if (k) act(k);
      else if (e.key === "q" || e.key === "Q") act("jar");
      else if (e.key === " ") {
        e.preventDefault();
        act("blast");
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        const v = viewRef.current;
        v.left = clampLeft(v, v.left + (e.key === "ArrowLeft" ? -40 : 40));
        userPanAt.current = performance.now();
      }
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [act, setScreen]);

  // Drag or wheel to pan the lane.
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    let drag: { x: number; left: number } | null = null;
    const pd = (e: PointerEvent) => {
      drag = { x: e.clientX, left: viewRef.current.left };
      c.setPointerCapture(e.pointerId);
    };
    const pm = (e: PointerEvent) => {
      if (!drag) return;
      const v = viewRef.current;
      v.left = clampLeft(v, drag.left - (e.clientX - drag.x) / v.scale);
      userPanAt.current = performance.now();
    };
    const pu = () => { drag = null; };
    const wh = (e: WheelEvent) => {
      const v = viewRef.current;
      v.left = clampLeft(v, v.left + (e.deltaX || e.deltaY) / v.scale);
      userPanAt.current = performance.now();
    };
    c.addEventListener("pointerdown", pd);
    c.addEventListener("pointermove", pm);
    c.addEventListener("pointerup", pu);
    c.addEventListener("pointercancel", pu);
    c.addEventListener("wheel", wh, { passive: true });
    return () => {
      c.removeEventListener("pointerdown", pd);
      c.removeEventListener("pointermove", pm);
      c.removeEventListener("pointerup", pu);
      c.removeEventListener("pointercancel", pu);
      c.removeEventListener("wheel", wh);
    };
  }, []);

  // Test hook and ?shot / ?go.
  useEffect(() => {
    window.__thing = {
      state: () => gameRef.current,
      start: (st = 0) => start(st),
      settle: (seconds, auto = false) => {
        const g = gameRef.current;
        for (let t = 0; t < seconds && !g.over; t += 1 / 30) {
          if (auto) autopilot(g, squadRef.current);
          step(g, 1 / 30);
          absorb(fxRef.current, drain(g));
          stepFx(fxRef.current, 1 / 30);
        }
        if (g.over && screenRef.current === "playing") finish(g);
        setHud(snapshotHud(g));
      },
      send: (k) => send(gameRef.current, k),
      screen: () => screenRef.current,
      pan: (left) => {
        const v = viewRef.current;
        v.left = clampLeft(v, left);
        userPanAt.current = performance.now();
      },
    };
    const p = params();
    if (shot) {
      start(stage0);
      autoRef.current = true;
    } else if (p.has("go")) start(stage0);
    return () => { delete window.__thing; };
  }, [finish, shot, stage0, start]);

  const playing = screen === "playing" || screen === "paused";
  const g = gameRef.current;

  return (
    <div className="fixed inset-0 select-none overflow-hidden bg-[#1a1030] text-white" style={{ touchAction: "none" }}>
      <div ref={wrapRef} className="absolute inset-0">
        <canvas ref={canvasRef} className="block" />
      </div>

      {/* Top bar: tower and fort health, Vibes, pause and sound. */}
      {playing && !shot && (
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 px-3 pt-3 sm:px-5">
          <div className="ml-14 min-w-0 flex-1 sm:ml-16">
            <Bar label="Gloom Fort" value={hud.fortHp} max={hud.fortMax} color="#ff4a6b" />
          </div>
          <div className="pointer-events-auto flex shrink-0 gap-2">
            <button aria-label={screen === "paused" ? "Resume" : "Pause"} onClick={() => setScreen(screen === "paused" ? "playing" : "paused")} className="rounded-full bg-black/40 p-2 backdrop-blur">
              {screen === "paused" ? <Play size={18} /> : <Pause size={18} />}
            </button>
            <button aria-label={muted ? "Sound on" : "Sound off"} onClick={() => setMuted(!muted)} className="rounded-full bg-black/40 p-2 backdrop-blur">
              {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
          </div>
          <div className="min-w-0 flex-1">
            <Bar label="Vibe Tower" value={hud.towerHp} max={TOWER_HP} color="#7cff6b" right />
          </div>
        </div>
      )}

      {/* Bottom: Vibe Jar, your squad of five, the Blast. */}
      {playing && !shot && (
        <div className="absolute inset-x-0 bottom-0 mx-auto flex w-full max-w-[760px] items-end justify-center gap-1 px-1.5 pb-[max(10px,env(safe-area-inset-bottom))] sm:gap-2.5">
          <button
            onClick={() => act("jar")}
            disabled={!hud.canJar}
            className="flex h-[84px] min-w-0 max-w-[92px] flex-1 flex-col items-center justify-center rounded-2xl border-2 border-[#ffe14d]/70 bg-[#2a1a50]/85 px-0.5 text-center backdrop-blur disabled:opacity-60 sm:h-[88px]"
          >
            <div className="text-[9px] font-bold uppercase text-[#ffe14d] sm:text-[10px] sm:tracking-wide">Vibe Jar</div>
            <div className="text-lg font-black leading-tight">{Math.floor(hud.vibes)}</div>
            <div className="text-[10px] text-white/70">of {hud.cap}</div>
            <div className="mt-0.5 text-[10px] font-bold text-[#ffe14d]">{hud.jar >= JAR.maxLevel ? "MAX" : `Lv ${hud.jar} → ${hud.jarCost}`}</div>
          </button>
          {squad.map((k, i) => {
            const sp = UNITS[k];
            const ready = hud.ready[k];
            const can = hud.can[k];
            return (
              <button
                key={k}
                onClick={() => act(k)}
                className="relative flex h-[84px] min-w-0 max-w-[92px] flex-1 flex-col items-center justify-end overflow-hidden rounded-2xl border-2 bg-[#2a1a50]/85 pb-1 backdrop-blur sm:h-[88px]"
                style={{ borderColor: can ? (sp.legend ? "#ffd23f" : "#7cff6b") : "rgba(255,255,255,0.25)", boxShadow: can && sp.legend ? "0 0 14px #ffd23f" : undefined }}
                aria-label={`Send ${sp.name}, ${sp.cost} vibes`}
              >
                <div className={can ? "" : "opacity-50"}><Portrait kind={k} size={46} /></div>
                <div className="w-full truncate px-0.5 text-center text-[10px] font-black leading-none sm:text-[11px]">{sp.name}</div>
                <div className={`text-[11px] font-bold ${hud.vibes >= sp.cost ? "text-[#ffe14d]" : "text-[#ff8a8a]"}`}>{sp.cost}</div>
                {ready > 0 && (
                  <div className="absolute inset-x-0 bottom-0 bg-black/55" style={{ height: `${(ready / sp.cooldown) * 100}%` }} />
                )}
                <div className="absolute left-1.5 top-1 hidden text-[10px] font-bold text-white/50 sm:block">{i + 1}</div>
              </button>
            );
          })}
          <button
            onClick={() => act("blast")}
            className="relative flex h-[84px] min-w-0 max-w-[92px] flex-1 flex-col items-center justify-center overflow-hidden rounded-2xl border-2 bg-[#2a1a50]/85 px-0.5 text-center backdrop-blur sm:h-[88px]"
            style={{ borderColor: hud.canBlast ? "#38e8ff" : "rgba(255,255,255,0.25)", boxShadow: hud.canBlast ? "0 0 18px #38e8ff" : undefined }}
          >
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#ff5fa2]/60 via-[#ffe14d]/40 to-[#38e8ff]/40" style={{ height: `${(hud.blast / BLAST.charge) * 100}%` }} />
            <div className="relative text-2xl">🌈</div>
            <div className="relative text-[9px] font-black uppercase leading-tight sm:text-[10px]">Good Vibes Blast</div>
            <div className="relative hidden text-[10px] text-white/60 sm:block">Space</div>
          </button>
        </div>
      )}

      {screen === "paused" && (
        <Overlay>
          <h2 className="text-3xl font-black">Paused</h2>
          <div className="mt-4 flex flex-col gap-2">
            <Btn onClick={() => setScreen("playing")} primary>Keep going</Btn>
            <Btn onClick={toMenu}>Quit to menu</Btn>
          </div>
        </Overlay>
      )}

      {screen === "title" && !shot && (
        <div className="absolute inset-0 overflow-y-auto bg-gradient-to-b from-[#1a1030]/70 via-[#1a1030]/40 to-[#1a1030]/80 px-4 py-16">
          <div className="mx-auto max-w-2xl text-center">
            <h1 className="text-5xl font-black tracking-tight drop-shadow-[0_4px_0_#ff3fd1] sm:text-7xl">That's a Thing</h1>
            <p className="mx-auto mt-3 max-w-md text-base font-semibold text-white/85">
              Good vibes versus bad vibes. Send friendies out of the Vibe Tower, stop the bad vibes, and knock over the Gloom Fort.
            </p>
            <div className="mt-6 grid gap-3 text-left sm:grid-cols-[1.4fr_1fr]">
              <SquadPicker squad={squad} stars={totalStars(best)} all={allOpen} onToggle={toggleSquad} />
              <Team title="Bad vibes" color="#ff4a6b" kinds={BADDIES} />
            </div>
            <div className="mt-6 grid gap-2 sm:grid-cols-3">
              {STAGES.map((s, i) => {
                const b = best[i];
                const locked = i > 0 && !best[i - 1] && !allOpen;
                return (
                  <button
                    key={s.name}
                    disabled={locked || squad.length === 0}
                    onClick={() => start(i)}
                    className="rounded-2xl border-2 border-white/20 bg-[#2a1a50]/90 px-3 py-3 text-left transition hover:border-[#ffe14d] disabled:opacity-40"
                  >
                    <div className="text-xs font-bold uppercase text-white/50">Stage {i + 1}</div>
                    <div className="text-lg font-black">{s.name}</div>
                    <div className="text-xs text-white/70">{locked ? "Clear the stage before it" : s.blurb}</div>
                    <div className="mt-1 text-sm text-[#ffe14d]">{"★".repeat(b?.stars ?? 0)}<span className="text-white/25">{"★".repeat(3 - (b?.stars ?? 0))}</span></div>
                  </button>
                );
              })}
            </div>
            <p className="mt-5 text-xs text-white/55">
              Tap a friendie to send it. Popping bad vibes fills your Vibe Jar; level the jar for more. Rainbow Rex and Captain Chill are legendary: earn stars to unlock them. Keys: 1 to 5 send, Q jar, Space blast, drag or arrows to look around.
            </p>
            <Link to="/" className="mt-4 inline-block text-sm font-bold text-white/60 underline">Back to the Vibe Verse</Link>
          </div>
        </div>
      )}

      {screen === "over" && result && (
        <Overlay>
          <div className="text-5xl">{result.won ? "🎉" : "🌧️"}</div>
          <h2 className="mt-2 text-3xl font-black">{result.won ? "Good vibes win!" : "The bad vibes got the tower"}</h2>
          {result.won && <div className="mt-2 text-3xl text-[#ffe14d]">{"★".repeat(result.stars)}<span className="text-white/25">{"★".repeat(3 - result.stars)}</span></div>}
          <p className="mt-2 text-sm text-white/75">
            {STAGES[result.stage].name} · {fmt(result.time)} · {result.pops} bad vibes popped
          </p>
          <div className="mt-5 flex flex-col gap-2">
            {result.won && result.stage < STAGES.length - 1 && <Btn primary onClick={() => start(result.stage + 1)}>Next stage: {STAGES[result.stage + 1].name}</Btn>}
            <Btn primary={!result.won} onClick={() => start(result.stage)}>Play again</Btn>
            <Btn onClick={toMenu}>Menu</Btn>
          </div>
        </Overlay>
      )}
      <span className="hidden" data-thing-screen={screen} data-thing-stage={g.stage} />
    </div>
  );
}

function snapshotHud(g: Game) {
  return {
    vibes: g.vibes,
    cap: JAR.cap(g.jar),
    jar: g.jar,
    jarCost: JAR.cost(g.jar),
    canJar: canLevelJar(g),
    ready: { ...g.ready },
    can: Object.fromEntries(FRIENDIES.map((k) => [k, canSend(g, k)])) as Record<Kind, boolean>,
    blast: g.blast,
    canBlast: canBlast(g),
    towerHp: g.towerHp,
    fortHp: g.fortHp,
    fortMax: g.fortMax,
  };
}

/** Eases the camera toward where the fighting is, unless somebody panned lately. */
function follow(v: View, g: Game, dt: number, free: boolean) {
  if (!free) return;
  const goods = g.units.filter((u) => u.side === "good" && u.state !== "dead");
  const bads = g.units.filter((u) => u.side === "bad" && u.state !== "dead");
  const lead = goods.length ? Math.min(...goods.map((u) => u.x)) : 1e9;
  const threat = bads.length ? Math.max(...bads.map((u) => u.x)) : -1e9;
  let focus: number;
  if (goods.length && bads.length) focus = (lead + threat) / 2;
  else if (goods.length) focus = lead;
  else focus = 1e9;
  const target = clampLeft(v, focus - span(v) * 0.5);
  v.left += (target - v.left) * Math.min(1, dt * 1.6);
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function Bar({ label, value, max, color, right }: { label: string; value: number; max: number; color: string; right?: boolean }) {
  const k = Math.max(0, Math.min(1, value / max));
  return (
    <div className={right ? "text-right" : ""}>
      <div className="text-[11px] font-black uppercase tracking-wide drop-shadow">{label} <span className="text-white/70">{Math.ceil(value)}</span></div>
      <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-black/40">
        <div className="h-full rounded-full" style={{ width: `${k * 100}%`, background: color, marginLeft: right ? `${(1 - k) * 100}%` : 0 }} />
      </div>
    </div>
  );
}

function SquadPicker({ squad, stars, all, onToggle }: { squad: Kind[]; stars: number; all: boolean; onToggle: (k: Kind) => void }) {
  return (
    <div className="rounded-2xl border-2 border-[#7cff6b] bg-[#2a1a50]/85 p-3">
      <div className="flex items-baseline justify-between gap-2">
        <div className="text-sm font-black uppercase text-[#7cff6b]">Your squad</div>
        <div className="text-[11px] text-white/60">Pick {SQUAD_SIZE} · {squad.length}/{SQUAD_SIZE}</div>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-1.5">
        {FRIENDIES.map((k) => {
          const sp = UNITS[k];
          const open = all || unlocked(k, stars);
          const on = squad.includes(k);
          return (
            <button
              key={k}
              disabled={!open}
              onClick={() => onToggle(k)}
              className="flex items-center gap-2 rounded-xl border-2 px-1.5 py-1 text-left transition disabled:opacity-45"
              style={{ borderColor: on ? (sp.legend ? "#ffd23f" : "#7cff6b") : "rgba(255,255,255,0.12)", background: on ? "rgba(124,255,107,0.08)" : "transparent" }}
              aria-pressed={on}
            >
              <div className={open ? "" : "grayscale"}><Portrait kind={k} size={40} /></div>
              <div className="min-w-0">
                <div className="text-[13px] font-black leading-tight">
                  {sp.name} {sp.legend ? <span className="text-[#ffd23f]">★</span> : null}
                </div>
                <div className="text-[10px] leading-tight text-white/65">
                  {open ? `${sp.cost} vibes · ${sp.blurb.replace(/^Legendary\. /, "")}` : `Legendary. Earn ${sp.legend} stars to unlock (you have ${stars})`}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Team({ title, color, kinds }: { title: string; color: string; kinds: Kind[] }) {

  return (
    <div className="rounded-2xl border-2 bg-[#2a1a50]/85 p-3" style={{ borderColor: color }}>
      <div className="text-sm font-black uppercase" style={{ color }}>{title}</div>
      {kinds.map((k) => (
        <div key={k} className="mt-1 flex items-center gap-2">
          <Portrait kind={k} size={36} />
          <div className="min-w-0">
            <div className="text-sm font-black leading-tight">{UNITS[k].name}</div>
            <div className="text-[11px] leading-tight text-white/70">{UNITS[k].blurb}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

function Overlay({ children }: { children: React.ReactNode }) {
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-[#1a1030]/70 px-6 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-3xl border-2 border-white/15 bg-[#2a1a50]/95 p-6 text-center">{children}</div>
    </div>
  );
}

function Btn({ children, onClick, primary }: { children: React.ReactNode; onClick: () => void; primary?: boolean }) {
  return (
    <button onClick={onClick} className={`w-full rounded-2xl py-3 text-base font-black ${primary ? "bg-[#ffe14d] text-[#2a1450]" : "bg-white/10 text-white"}`}>
      {children}
    </button>
  );
}
