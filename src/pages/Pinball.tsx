/**
 * VIBEY PINBALL: the page.
 *
 * A wide-body pinball table with Vibey the robot as the centre target. The
 * rules and the physics are `src/pinball/game.ts` (pure, tested in
 * `src/test/pinball.test.ts`), the table is `table.ts`, the drawing
 * `render.ts`, the noises `audio.ts`. This file owns the menus, the fingers,
 * the keys and the loop.
 *
 * Controls: on a phone the left half of the screen is the left flipper and
 * the right half the right one; while the ball waits in the shooter lane,
 * holding the right half pulls the plunger and letting go shoots. On a
 * keyboard Z or ← and M or → flip, Space (or ↓, Enter) pulls the plunger,
 * ↑ nudges, P or Escape pauses.
 *
 * `window.__pinball` is the test hook: `state()`, `start(players)`,
 * `settle(seconds, auto)`, `flip(side, on)`, `plunge(power)`, `place(x, y,
 * vx, vy)`. `?shot` runs the attract mode (the autopilot plays) with no
 * menus, for the card art.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import {
  BALLS_PER_GAME, DEFAULT_SPEED, RATINGS, SPEEDS, ballInLane, speedScale, newGame, nudge, pullPlunger, ratingFor, setFlipper, step, summary,
  type Game, type SpeedKey,
} from "@/pinball/game";
import { drawFrame, eventFx, eventQuip, fitView, newFx, paintPlayfield, stepFx, type Fx, type View } from "@/pinball/render";
import { PinballAudio } from "@/pinball/audio";

type Screen = "title" | "playing" | "paused" | "over";

const MUTE_KEY = "pinball.muted";
const BEST_KEY = "pinball.best";
const SPEED_KEY = "pinball.speed";

interface Best { score: number; date: string; players: number; speed?: SpeedKey }

const readSpeed = (): SpeedKey => {
  const q = params().get("speed");
  if (q && SPEEDS.some((s) => s.key === q)) return q as SpeedKey;
  try {
    const v = localStorage.getItem(SPEED_KEY);
    if (v && SPEEDS.some((s) => s.key === v)) return v as SpeedKey;
  } catch { /* fine */ }
  return DEFAULT_SPEED;
};

const readMuted = (): boolean => {
  try { return localStorage.getItem(MUTE_KEY) === "1"; } catch { return false; }
};
const readBest = (): Best[] => {
  try {
    const v = JSON.parse(localStorage.getItem(BEST_KEY) || "[]");
    return Array.isArray(v) ? v.filter((b) => typeof b?.score === "number").slice(0, 5) : [];
  } catch {
    return [];
  }
};
const fmt = (n: number) => n.toLocaleString("en-US");
const params = () => (typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search));

declare global {
  interface Window {
    __pinball?: {
      state: () => Game;
      summary: () => ReturnType<typeof summary>;
      start: (players?: number) => void;
      settle: (seconds: number, auto?: boolean) => void;
      flip: (side: "L" | "R", on: boolean) => void;
      plunge: (power: number) => void;
      place: (x: number, y: number, vx?: number, vy?: number) => void;
      screen: () => Screen;
      snapshot: () => string;
    };
  }
}

export default function Pinball() {
  const shot = params().has("shot");

  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const speedRef = useRef<SpeedKey>(readSpeed());
  const gameRef = useRef<Game>(newGame({ attract: true, speed: speedScale(speedRef.current), seed: Number(params().get("seed")) || (Date.now() & 0xffff) }));
  const fxRef = useRef<Fx>(newFx());
  const viewRef = useRef<View>(fitView(390, 800, 1));
  const fieldRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef(new PinballAudio());
  const screenRef = useRef<Screen>("title");
  const fingersRef = useRef(new Map<number, "L" | "R" | "P">());
  const bestRef = useRef<Best[]>(readBest());

  const [screen, setScreenState] = useState<Screen>("title");
  const [muted, setMuted] = useState(readMuted);
  const [best, setBest] = useState<Best[]>(bestRef.current);
  const [result, setResult] = useState<{ scores: number[]; rating: string; record: boolean } | null>(null);
  const [players, setPlayers] = useState(1);
  const [speed, setSpeedState] = useState<SpeedKey>(speedRef.current);
  const setSpeed = useCallback((k: SpeedKey) => {
    speedRef.current = k;
    setSpeedState(k);
    gameRef.current.speed = speedScale(k);
    try { localStorage.setItem(SPEED_KEY, k); } catch { /* fine */ }
  }, []);
  const [wide, setWide] = useState(false);

  const setScreen = useCallback((s: Screen) => {
    screenRef.current = s;
    setScreenState(s);
  }, []);

  const start = useCallback((n: number = players) => {
    audioRef.current.unlock();
    gameRef.current = newGame({ players: n, speed: speedScale(speedRef.current), seed: (Date.now() & 0xffff) + 11 });
    gameRef.current.callout = { text: n > 1 ? "PLAYER 1" : "BALL 1", sub: "Hold right to pull, let go to shoot", t: 0 };
    fxRef.current = newFx();
    fingersRef.current.clear();
    setResult(null);
    setScreen("playing");
  }, [players, setScreen]);

  const toMenu = useCallback(() => {
    gameRef.current = newGame({ attract: true, speed: speedScale(speedRef.current), seed: Date.now() & 0xffff });
    fxRef.current = newFx();
    setResult(null);
    setScreen("title");
  }, [setScreen]);

  const togglePause = useCallback(() => {
    const s = screenRef.current;
    if (s === "playing") setScreen("paused");
    else if (s === "paused") setScreen("playing");
  }, [setScreen]);

  useEffect(() => {
    audioRef.current.setMuted(muted);
    try { localStorage.setItem(MUTE_KEY, muted ? "1" : "0"); } catch { /* fine */ }
  }, [muted]);

  useEffect(() => {
    const a = audioRef.current;
    return () => a.close();
  }, []);

  // Sizing: the playfield art is repainted at the new scale.
  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const fit = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      if (!w || !h) return;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      viewRef.current = fitView(w, h, dpr);
      fieldRef.current = paintPlayfield(viewRef.current);
      setWide(viewRef.current.glass.side);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  const recordGame = useCallback((g: Game) => {
    const top = Math.max(...g.players.map((p) => p.score));
    const prevBest = bestRef.current[0]?.score ?? 0;
    const list = [...bestRef.current, { score: top, date: new Date().toISOString().slice(0, 10), players: g.players.length, speed: speedRef.current }]
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);
    bestRef.current = list;
    setBest(list);
    try { localStorage.setItem(BEST_KEY, JSON.stringify(list)); } catch { /* fine */ }
    setResult({ scores: g.players.map((p) => p.score), rating: ratingFor(top), record: top > prevBest && top > 0 });
  }, []);

  // The loop.
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    let raf = 0;
    let last = performance.now();
    let overAt = 0;
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const g = gameRef.current;
      const fx = fxRef.current;
      const sc = screenRef.current;
      if (sc !== "paused") step(g, dt);
      const quiet = sc === "title" || shot;
      for (const e of g.events) {
        if (!quiet) audioRef.current.play(e);
        eventFx(fx, e);
        if (sc === "playing") eventQuip(fx, e);
        if (!quiet && (e.k === "bumper" || e.k === "kick" || e.k === "boost")) {
          try { navigator.vibrate?.(e.k === "boost" ? [30, 30, 60] : 10); } catch { /* fine */ }
        }
        if (e.k === "over" && sc === "playing") overAt = now + 2200;
      }
      g.events.length = 0;
      if (overAt && now >= overAt && screenRef.current === "playing") {
        overAt = 0;
        recordGame(g);
        setScreen("over");
      }
      if (sc !== "paused") stepFx(fx, dt);
      if (!fieldRef.current) fieldRef.current = paintPlayfield(viewRef.current);
      drawFrame(ctx, viewRef.current, g, fx, fieldRef.current, bestRef.current[0]?.score ?? 0);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [setScreen, shot, recordGame]);

  // Fingers: left half flips left; right half flips right, or pulls the
  // plunger while the ball is waiting in the shooter lane.
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const down = (e: PointerEvent) => {
      audioRef.current.unlock();
      if (screenRef.current !== "playing" || shot) return;
      const g = gameRef.current;
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left;
      let role: "L" | "R" | "P" = x < r.width / 2 ? "L" : "R";
      if (role === "R" && ballInLane(g) && g.phase === "play") role = "P";
      fingersRef.current.set(e.pointerId, role);
      try { el.setPointerCapture(e.pointerId); } catch { /* fine */ }
      if (role === "P") pullPlunger(g, true);
      else setFlipper(g, role, true);
      e.preventDefault();
    };
    const up = (e: PointerEvent) => {
      const role = fingersRef.current.get(e.pointerId);
      if (role === undefined) return;
      fingersRef.current.delete(e.pointerId);
      const g = gameRef.current;
      if (role === "P") pullPlunger(g, false);
      else if (![...fingersRef.current.values()].includes(role)) setFlipper(g, role, false);
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
  }, [shot]);

  // Keys.
  useEffect(() => {
    const LEFT = new Set(["z", "Z", "ArrowLeft", "Shift-left", "a", "A"]);
    const RIGHT = new Set(["m", "M", "/", "ArrowRight", "Shift-right", "l", "L"]);
    const PLUNGE = new Set([" ", "ArrowDown", "Enter"]);
    const keyName = (e: KeyboardEvent) => (e.key === "Shift" ? `Shift-${e.location === 2 ? "right" : "left"}` : e.key);
    const down = (e: KeyboardEvent) => {
      const k = keyName(e);
      const sc = screenRef.current;
      if (k === "Escape" || k === "p" || k === "P") {
        if (sc === "playing" || sc === "paused") {
          togglePause();
          e.preventDefault();
        }
        return;
      }
      if (sc === "title" && (k === "Enter" || k === " ")) {
        start();
        e.preventDefault();
        return;
      }
      if (sc !== "playing") return;
      const g = gameRef.current;
      audioRef.current.unlock();
      if (LEFT.has(k)) { setFlipper(g, "L", true); e.preventDefault(); }
      else if (RIGHT.has(k)) { setFlipper(g, "R", true); e.preventDefault(); }
      else if (PLUNGE.has(k)) { if (!e.repeat) pullPlunger(g, true); e.preventDefault(); }
      else if (k === "ArrowUp" || k === "n" || k === "N") { nudge(g); e.preventDefault(); }
    };
    const up = (e: KeyboardEvent) => {
      const k = keyName(e);
      const g = gameRef.current;
      if (LEFT.has(k)) setFlipper(g, "L", false);
      else if (RIGHT.has(k)) setFlipper(g, "R", false);
      else if (PLUNGE.has(k)) pullPlunger(g, false);
    };
    const blur = () => {
      const g = gameRef.current;
      setFlipper(g, "L", false);
      setFlipper(g, "R", false);
    };
    const hide = () => {
      if (document.hidden && screenRef.current === "playing") setScreen("paused");
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [start, togglePause, setScreen]);

  // Test hook.
  useEffect(() => {
    window.__pinball = {
      state: () => gameRef.current,
      summary: () => summary(gameRef.current),
      start: (n = 1) => start(n),
      settle: (seconds, auto) => {
        const g = gameRef.current;
        const was = g.auto;
        if (auto !== undefined) g.auto = auto;
        const fx = fxRef.current;
        for (let t = 0; t < seconds; t += 1 / 60) {
          step(g, 1 / 60);
          for (const e of g.events) {
            eventFx(fx, e);
            if (screenRef.current === "playing") eventQuip(fx, e);
          }
          g.events.length = 0;
          stepFx(fx, 1 / 60);
        }
        if (auto !== undefined) g.auto = was;
      },
      flip: (side, on) => setFlipper(gameRef.current, side, on),
      plunge: (power) => {
        const g = gameRef.current;
        pullPlunger(g, true);
        g.pull = Math.max(0, Math.min(1, power));
        pullPlunger(g, false);
      },
      place: (x, y, vx = 0, vy = 0) => {
        const g = gameRef.current;
        if (g.balls[0]) Object.assign(g.balls[0], { x, y, vx, vy });
      },
      screen: () => screenRef.current,
      snapshot: () => canvasRef.current?.toDataURL("image/jpeg", 0.9) ?? "",
    };
    return () => { delete window.__pinball; };
  }, [start]);

  const s = screen;
  const overlay = !shot && (s === "title" || s === "paused" || s === "over");

  return (
    <div
      ref={wrapRef}
      className="fixed inset-0 select-none overflow-hidden"
      style={{ background: "#070420", touchAction: "none", WebkitUserSelect: "none" }}
    >
      <canvas ref={canvasRef} className="absolute inset-0 block" />

      {!shot && (s === "playing" || s === "paused") && (
        <div
          className="absolute right-2 z-10 flex gap-2"
          style={wide ? { bottom: "max(10px, env(safe-area-inset-bottom))" } : { top: 10 }}
        >
          <button
            aria-label={muted ? "Sound on" : "Sound off"}
            onClick={() => setMuted((m) => !m)}
            className="grid h-9 w-9 place-items-center rounded-full bg-black/50 text-white/80 backdrop-blur"
          >
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
          <button
            aria-label={s === "paused" ? "Resume" : "Pause"}
            onClick={togglePause}
            className="grid h-9 w-9 place-items-center rounded-full bg-black/50 text-white/80 backdrop-blur"
          >
            {s === "paused" ? <Play size={16} /> : <Pause size={16} />}
          </button>
        </div>
      )}

      {overlay && (
        <div className="absolute inset-0 z-20 grid place-items-center bg-[#070420]/55 p-4 backdrop-blur-[2px]">
          <div
            className="w-full max-w-sm rounded-3xl border-2 p-5 text-center text-white shadow-2xl"
            style={{ borderColor: "#ffd23f", background: "linear-gradient(180deg, #1d0c55 0%, #0b0630 100%)" }}
          >
            {s === "title" && (
              <>
                <div className="text-[11px] font-black uppercase tracking-[0.35em] text-[#38e8ff]">The Vibe Verse presents</div>
                <h1 className="mt-1 text-4xl font-black tracking-tight text-[#ffd23f]" style={{ textShadow: "0 0 18px rgba(255,210,63,0.55)" }}>
                  VIBEY PINBALL
                </h1>
                <p className="mt-2 text-sm text-white/75">
                  Roll through V I B E, light the bonus, and hit Vibey three times for a two-ball boost.
                </p>
                <div className="mt-4 text-xs font-bold uppercase tracking-widest text-white/50">Players</div>
                <div className="mt-2 grid grid-cols-4 gap-2">
                  {[1, 2, 3, 4].map((n) => (
                    <button
                      key={n}
                      onClick={() => setPlayers(n)}
                      className="rounded-xl py-2 text-lg font-black"
                      style={{ background: players === n ? "#38e8ff" : "rgba(255,255,255,0.08)", color: players === n ? "#0b0630" : "white" }}
                    >
                      {n}
                    </button>
                  ))}
                </div>
                <div className="mt-4 text-xs font-bold uppercase tracking-widest text-white/50">Table speed</div>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {SPEEDS.map((o) => (
                    <button
                      key={o.key}
                      onClick={() => setSpeed(o.key)}
                      className="rounded-xl px-1 py-2 text-sm font-black"
                      style={{ background: speed === o.key ? "#38e8ff" : "rgba(255,255,255,0.08)", color: speed === o.key ? "#0b0630" : "white" }}
                    >
                      {o.name}
                    </button>
                  ))}
                </div>
                <div className="mt-1 text-[11px] text-white/55">{SPEEDS.find((o) => o.key === speed)?.blurb}</div>
                <button
                  onClick={() => start(players)}
                  className="mt-4 w-full rounded-2xl py-3 text-lg font-black text-[#0b0630]"
                  style={{ background: "#ffd23f", boxShadow: "0 0 24px rgba(255,210,63,0.5)" }}
                >
                  Press start
                </button>
                <div className="mt-4 rounded-2xl bg-white/5 p-3 text-left text-[12px] leading-relaxed text-white/75">
                  <b className="text-white">Phone:</b> tap the left or right half to flip. Hold the right half to pull the plunger, let go to shoot.
                  <br />
                  <b className="text-white">Keys:</b> Z and M (or the arrows) flip, Space shoots, ↑ nudges.
                </div>
                {best.length > 0 && (
                  <div className="mt-3 text-left text-[12px] text-white/70">
                    <div className="mb-1 text-xs font-bold uppercase tracking-widest text-white/50">Best on this device</div>
                    {best.slice(0, 3).map((b, i) => (
                      <div key={i} className="flex justify-between">
                        <span>{i + 1}. {fmt(b.score)}</span>
                        <span className="text-white/50">{ratingFor(b.score)}{b.speed ? ` · ${SPEEDS.find((o) => o.key === b.speed)?.name ?? ""}` : ""}</span>
                      </div>
                    ))}
                  </div>
                )}
                <Link to="/" className="mt-3 block w-full rounded-2xl bg-white/5 py-2.5 text-sm font-bold text-white/70">
                  Back to the Vibe Verse
                </Link>
              </>
            )}
            {s === "paused" && (
              <>
                <h2 className="text-2xl font-black text-[#ffd23f]">Paused</h2>
                <button onClick={togglePause} className="mt-4 w-full rounded-2xl bg-[#ffd23f] py-3 font-black text-[#0b0630]">
                  Keep playing
                </button>
                <button onClick={toMenu} className="mt-2 w-full rounded-2xl bg-white/10 py-2.5 font-bold">
                  Quit to the menu
                </button>
              </>
            )}
            {s === "over" && result && (
              <>
                <div className="text-xs font-black uppercase tracking-[0.3em] text-[#38e8ff]">Game over</div>
                {result.scores.length === 1 ? (
                  <div className="mt-2 text-4xl font-black tabular-nums text-[#ff5a5a]">{fmt(result.scores[0])}</div>
                ) : (
                  <div className="mt-2 space-y-1">
                    {result.scores.map((sc, i) => (
                      <div key={i} className="flex justify-between text-lg font-black tabular-nums">
                        <span className="text-white/70">Player {i + 1}</span>
                        <span className={sc === Math.max(...result.scores) ? "text-[#ffd23f]" : "text-white"}>{fmt(sc)}</span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="mt-2 text-lg font-black text-[#ffd23f]">Rating: {result.rating}</div>
                {result.record && <div className="mt-1 text-sm font-bold text-[#5dffb0]">New best on this device!</div>}
                <div className="mt-3 space-y-0.5 text-left text-[11px] text-white/55">
                  {RATINGS.map((r) => (
                    <div key={r.name} className="flex justify-between">
                      <span>{r.min > 0 ? `Over ${fmt(r.min)}` : "Under 40,000"}</span>
                      <span>{r.name}</span>
                    </div>
                  ))}
                </div>
                <button onClick={() => start(result.scores.length)} className="mt-4 w-full rounded-2xl bg-[#ffd23f] py-3 font-black text-[#0b0630]">
                  Play again
                </button>
                <button onClick={toMenu} className="mt-2 w-full rounded-2xl bg-white/10 py-2.5 font-bold">
                  Menu
                </button>
              </>
            )}
          </div>
        </div>
      )}
      <span className="sr-only">{`${BALLS_PER_GAME} ball pinball`}</span>
    </div>
  );
}
