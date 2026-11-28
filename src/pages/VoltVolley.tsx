/**
 * VOLT VOLLEY: the page.
 *
 * A neon paddle duel made for two people and one phone. Lay the phone flat
 * between you: player one's paddle is at the bottom, player two's at the top,
 * and each of you slides a finger along your own end. Every finger is told
 * apart (multitouch), so both can play at once. Turned on its side the court
 * turns with it and the paddles are left and right. There is a computer to
 * play on three levels, and on a keyboard A/D (or W/S) and the arrows.
 *
 * Thin like every world here: the rules are `src/volley/game.ts` (pure,
 * tested in `src/test/volley.test.ts`), the drawing is `render.ts`, the
 * noises `audio.ts`. This file owns the menus, the fingers and the loop.
 *
 * `window.__volley` is the test hook: `state()`, `start(mode, level, target)`,
 * `settle(seconds)` and `steer(side, x)`, because SwiftShader draws a frame a
 * second. `?shot` plays the computer against itself with no menus, for the
 * card art and the moving card.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import {
  newGame, nudge, setLength, step, steer, type Game, type Level, type Side,
} from "@/volley/game";
import {
  burst, COLORS, courtLength, drawFrame, fitView, HOT, newFx, stepFx, toCourt, toScreen, type Fx, type View,
} from "@/volley/render";
import { VolleyAudio } from "@/volley/audio";

type Mode = "duo" | "cpu";
type Screen = "title" | "playing" | "paused" | "over";

const MUTE_KEY = "volley.muted";
const PREFS_KEY = "volley.prefs";
/** Clear space at the top for the global Home button. */
const TOP = 56;

const readMuted = (): boolean => {
  try { return localStorage.getItem(MUTE_KEY) === "1"; } catch { return false; }
};
const readPrefs = (): { level: Level; target: number } => {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
    return {
      level: p.level === "easy" || p.level === "hard" ? p.level : "normal",
      target: [5, 7, 11].includes(p.target) ? p.target : 7,
    };
  } catch {
    return { level: "normal", target: 7 };
  }
};

const params = () => (typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search));

const LEVEL_NAMES: Record<Level, string> = { easy: "Easy", normal: "Normal", hard: "Hard" };

declare global {
  interface Window {
    __volley?: {
      state: () => Game;
      start: (mode?: Mode, level?: Level, target?: number) => void;
      settle: (seconds: number) => void;
      steer: (side: Side, x: number) => void;
      screen: () => Screen;
    };
  }
}

export default function VoltVolley() {
  const shot = params().has("shot");
  const seed0 = Number(params().get("seed")) || (Date.now() & 0xffff);

  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gameRef = useRef<Game>(newGame({ cpu: ["hard", "normal"], seed: seed0, target: 99 }));
  const fxRef = useRef<Fx>(newFx());
  const viewRef = useRef<View>(fitView(390, 800, 1, 16, TOP));
  const audioRef = useRef(new VolleyAudio());
  const screenRef = useRef<Screen>("title");
  const modeRef = useRef<Mode>("duo");
  const keysRef = useRef(new Set<string>());
  const fingersRef = useRef(new Map<number, Side>());

  const [screen, setScreenState] = useState<Screen>("title");
  const [mode, setModeState] = useState<Mode>("duo");
  const [prefs, setPrefs] = useState(readPrefs);
  const [muted, setMuted] = useState(readMuted);
  const [result, setResult] = useState<{ winner: Side; score: [number, number]; longest: number } | null>(null);
  const [sideways, setSideways] = useState(false);

  const setScreen = useCallback((s: Screen) => {
    screenRef.current = s;
    setScreenState(s);
  }, []);

  const desiredLength = () => {
    const v = viewRef.current;
    return courtLength(v.width, v.height - TOP);
  };

  const start = useCallback(
    (m: Mode = modeRef.current, level: Level = prefs.level, target: number = prefs.target) => {
      audioRef.current.unlock();
      modeRef.current = m;
      setModeState(m);
      gameRef.current = newGame({
        H: desiredLength(),
        target,
        cpu: m === "cpu" ? [null, level] : [null, null],
        seed: (Date.now() & 0xffff) + 7,
      });
      fxRef.current = newFx();
      fingersRef.current.clear();
      setResult(null);
      setScreen("playing");
    },
    [prefs, setScreen],
  );

  const toMenu = useCallback(() => {
    gameRef.current = newGame({ H: desiredLength(), cpu: ["hard", "normal"], seed: Date.now() & 0xffff, target: 99 });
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
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* fine */ }
  }, [prefs]);

  // Shot mode: the computer against itself, hard on both ends, no menus.
  useEffect(() => {
    if (!shot) return;
    gameRef.current = newGame({ H: desiredLength(), cpu: ["hard", "hard"], seed: seed0, target: 99 });
    gameRef.current.serveIn = 0.3;
    setScreen("playing");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sizing.
  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const fit = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      viewRef.current = fitView(w, h, dpr, gameRef.current.H, TOP);
      setSideways(viewRef.current.sideways);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(wrap);
    return () => ro.disconnect();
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
      const running = sc === "playing" || sc === "title" || (sc === "over" && g.winner !== null);
      if (running && sc !== "over") {
        // Keyboard.
        const k = keysRef.current;
        const p1 = (k.has("d") || k.has("s") ? 1 : 0) - (k.has("a") || k.has("w") ? 1 : 0);
        const p2 = (k.has("ArrowRight") || k.has("ArrowDown") ? 1 : 0) - (k.has("ArrowLeft") || k.has("ArrowUp") ? 1 : 0);
        if (sc === "playing") {
          if (modeRef.current === "cpu") nudge(g, 0, p1 || p2, dt);
          else {
            nudge(g, 0, p1, dt);
            nudge(g, 1, p2, dt);
          }
        }
        // A phone turned between points: let the court follow.
        if (!g.ball.live) {
          const want = desiredLength();
          if (Math.abs(want - g.H) > 0.05) {
            setLength(g, want);
            const v = viewRef.current;
            viewRef.current = fitView(v.width, v.height, v.dpr, g.H, TOP);
          }
        }
        step(g, dt);
      } else if (sc === "over") {
        step(g, dt); // paddles settle; the ball is dead
      }
      if (viewRef.current.H !== g.H) {
        const v = viewRef.current;
        viewRef.current = fitView(v.width, v.height, v.dpr, g.H, TOP);
      }
      // Events: sound, sparks, shake.
      const quiet = sc === "title";
      for (const e of g.events) {
        if (!quiet) audioRef.current.play(e);
        if (e.type === "hit") {
          const c = g.overdrive ? HOT : COLORS[e.side];
          burst(fx, e.x, e.y, c, 10 + Math.min(20, e.rally * 2), 3 + e.speed * 0.25);
          fx.rings.push({ x: e.x, y: e.y, age: 0, color: c });
          fx.shake = Math.min(1, fx.shake + 0.18 + e.speed / 120);
          if (!quiet && !shot) {
            try { navigator.vibrate?.(12); } catch { /* fine */ }
          }
        } else if (e.type === "wall") {
          burst(fx, e.x === 0 ? 0.05 : 8.95, e.y, "#a66bff", 6, 3);
        } else if (e.type === "point") {
          fx.scored[e.side] = 0;
          fx.shake = 1;
          const end = e.side === 0 ? 0 : g.H;
          burst(fx, Math.min(8.8, Math.max(0.2, g.ball.x)), end, COLORS[e.side === 0 ? 1 : 0], 40, 9);
          if (!quiet && !shot) {
            try { navigator.vibrate?.([30, 40, 30]); } catch { /* fine */ }
          }
        } else if (e.type === "overdrive") {
          fx.od = 0;
        } else if (e.type === "win" && !quiet && !shot) {
          overAt = now + 1100;
        }
      }
      g.events.length = 0;
      if (overAt && now >= overAt && screenRef.current === "playing") {
        overAt = 0;
        setResult({ winner: g.winner ?? 0, score: [g.score[0], g.score[1]], longest: g.longest });
        setScreen("over");
      }
      if (sc !== "paused") stepFx(fx, g, dt);
      const v = viewRef.current;
      const labels: [string, string] =
        sc === "title" || shot
          ? ["", ""]
          : modeRef.current === "cpu"
            ? ["You", `Computer · ${LEVEL_NAMES[g.cpu[1]?.level ?? "normal"]}`]
            : ["Player 1", "Player 2"];
      drawFrame(ctx, v, g, fx, {
        labels,
        hints: sc === "playing" && !shot && g.hits === 0 && !g.ball.live && g.score[0] + g.score[1] === 0 && modeRef.current === "duo",
        faceTop: modeRef.current === "duo" && sc !== "title" && !shot,
        time: now / 1000,
      });
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [setScreen, shot]);

  // Fingers. Each pointer belongs to the half it first touched.
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const local = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return toCourt(viewRef.current, e.clientX - r.left, e.clientY - r.top);
    };
    const down = (e: PointerEvent) => {
      audioRef.current.unlock();
      if (screenRef.current !== "playing" || params().has("shot")) return;
      const c = local(e);
      const side: Side = modeRef.current === "cpu" ? 0 : c.side;
      fingersRef.current.set(e.pointerId, side);
      try { el.setPointerCapture(e.pointerId); } catch { /* fine */ }
      steer(gameRef.current, side, c.x);
      e.preventDefault();
    };
    const move = (e: PointerEvent) => {
      const side = fingersRef.current.get(e.pointerId);
      if (side === undefined || screenRef.current !== "playing") return;
      steer(gameRef.current, side, local(e).x);
      e.preventDefault();
    };
    const up = (e: PointerEvent) => {
      fingersRef.current.delete(e.pointerId);
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
  }, []);

  // Keys.
  useEffect(() => {
    const norm = (k: string) => (k.length === 1 ? k.toLowerCase() : k);
    const down = (e: KeyboardEvent) => {
      const k = norm(e.key);
      if (k === " " || k === "Escape" || k === "p") {
        if (screenRef.current === "playing" || screenRef.current === "paused") {
          togglePause();
          e.preventDefault();
        }
        return;
      }
      if (k.startsWith("Arrow")) e.preventDefault();
      keysRef.current.add(k);
    };
    const up = (e: KeyboardEvent) => keysRef.current.delete(norm(e.key));
    const blur = () => keysRef.current.clear();
    const hide = () => {
      if (document.hidden && screenRef.current === "playing" && !shot) setScreen("paused");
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
  }, [togglePause, setScreen, shot]);

  useEffect(() => () => audioRef.current.close(), []);

  // The test hook.
  useEffect(() => {
    window.__volley = {
      state: () => gameRef.current,
      start: (m = "duo", level = "normal", target = 7) => start(m, level, target),
      settle: (seconds) => {
        const g = gameRef.current;
        for (let t = 0; t < seconds; t += 1 / 60) step(g, 1 / 60);
      },
      steer: (side, x) => steer(gameRef.current, side, x),
      screen: () => screenRef.current,
    };
    return () => {
      delete window.__volley;
    };
  }, [start]);

  const duo = mode === "duo";
  const winnerName = (s: Side) => (duo ? `Player ${s + 1}` : s === 0 ? "You" : "The computer");

  // Where the pause button goes: on the centre line, at the edge.
  const pauseStyle: React.CSSProperties = sideways
    ? { left: "50%", bottom: "max(env(safe-area-inset-bottom), 10px)", transform: "translateX(-50%)" }
    : (() => {
        const v = viewRef.current;
        const [, cy] = toScreen(v, 0, gameRef.current.H / 2);
        return { right: 8, top: cy, transform: "translateY(-50%)" };
      })();

  return (
    <div
      ref={wrapRef}
      className="fixed inset-0 select-none overflow-hidden text-white"
      style={{
        background: "#07031a",
        touchAction: "none",
        fontFamily: "ui-rounded, 'SF Pro Rounded', system-ui, -apple-system, Segoe UI, sans-serif",
        WebkitUserSelect: "none",
        WebkitTouchCallout: "none",
      }}
    >
      <canvas ref={canvasRef} className="absolute inset-0 block" />

      {!shot && (
        <div className="absolute right-3 top-3 z-20 flex gap-1.5">
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/40 backdrop-blur hover:bg-white/15"
            aria-label={muted ? "Sound on" : "Sound off"}
          >
            {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </button>
        </div>
      )}

      {(screen === "playing" || screen === "paused") && !shot && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={togglePause}
          className="absolute z-20 flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/50 backdrop-blur"
          style={pauseStyle}
          aria-label={screen === "paused" ? "Resume" : "Pause"}
        >
          {screen === "paused" ? <Play size={16} /> : <Pause size={16} />}
        </button>
      )}

      {screen === "title" && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#07031a]/55 p-4">
          <div
            className="w-full max-w-sm rounded-3xl border p-5 text-center shadow-2xl backdrop-blur-md"
            style={{ borderColor: "#ff3fd155", background: "rgba(14,6,40,0.86)", boxShadow: "0 0 40px #ff3fd133, inset 0 0 30px #38e8ff14" }}
          >
            <div className="text-[11px] font-extrabold tracking-[0.4em] text-white/50">VIBE ARCADE</div>
            <h1
              className="mt-1 text-[44px] font-black leading-none tracking-tight"
              style={{
                background: "linear-gradient(90deg,#38e8ff,#a66bff 50%,#ff3fd1)",
                WebkitBackgroundClip: "text",
                color: "transparent",
                filter: "drop-shadow(0 0 14px #a66bff99)",
              }}
            >
              VOLT VOLLEY
            </h1>
            <p className="mt-2 text-sm leading-snug text-white/75">
              Slide your paddle, bend the ball with spin, and survive the rally once it hits OVERDRIVE.
            </p>

            <button
              type="button"
              onClick={() => start("duo")}
              className="mt-5 w-full rounded-2xl py-3.5 text-lg font-black text-[#0a0420] active:scale-[0.98]"
              style={{ background: "linear-gradient(90deg,#38e8ff,#ff3fd1)", boxShadow: "0 0 24px #a66bff88" }}
            >
              2 Players · one phone
            </button>
            <p className="mt-1.5 text-[11px] leading-snug text-white/50">
              Lay the phone flat between you. Each of you slides a finger along your own end.
            </p>

            <div className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-3">
              <div className="flex justify-center gap-1.5">
                {(["easy", "normal", "hard"] as Level[]).map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setPrefs((p) => ({ ...p, level: l }))}
                    className="flex-1 rounded-xl py-1.5 text-xs font-extrabold"
                    style={
                      prefs.level === l
                        ? { background: "#ff3fd1", color: "#1a0016" }
                        : { background: "rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.75)" }
                    }
                  >
                    {LEVEL_NAMES[l]}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => start("cpu")}
                className="mt-2 w-full rounded-xl border py-2.5 font-black active:scale-[0.98]"
                style={{ borderColor: "#38e8ff", color: "#38e8ff", boxShadow: "inset 0 0 16px #38e8ff33" }}
              >
                vs Computer
              </button>
            </div>

            <div className="mt-3 flex items-center justify-center gap-1.5 text-xs">
              <span className="font-bold text-white/50">First to</span>
              {[5, 7, 11].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setPrefs((p) => ({ ...p, target: n }))}
                  className="h-7 w-9 rounded-lg font-black"
                  style={
                    prefs.target === n
                      ? { background: "#38e8ff", color: "#001820" }
                      : { background: "rgba(255,255,255,0.08)", color: "rgba(255,255,255,0.75)" }
                  }
                >
                  {n}
                </button>
              ))}
            </div>
            <p className="mt-3 text-[11px] text-white/40">
              Keyboard: A/D for player one, arrows for player two. Space pauses.
            </p>
          </div>
        </div>
      )}

      {screen === "paused" && !shot && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/55 p-4">
          <div className="w-full max-w-[18rem] rounded-3xl border border-white/10 bg-[#0e0628]/95 p-5 text-center">
            <div className="text-2xl font-black">Paused</div>
            <button
              type="button"
              onClick={togglePause}
              className="mt-4 w-full rounded-2xl py-2.5 font-black text-[#0a0420]"
              style={{ background: "linear-gradient(90deg,#38e8ff,#ff3fd1)" }}
            >
              Keep playing
            </button>
            <button type="button" onClick={() => start()} className="mt-2 w-full rounded-2xl bg-white/10 py-2.5 font-bold">
              Restart match
            </button>
            <button type="button" onClick={toMenu} className="mt-2 w-full rounded-2xl bg-white/10 py-2.5 font-bold">
              Change mode
            </button>
            <Link to="/" className="mt-2 block w-full rounded-2xl bg-white/5 py-2.5 text-sm font-bold text-white/70">
              Back to the Vibe Verse
            </Link>
          </div>
        </div>
      )}

      {screen === "over" && result && (
        <div className="absolute inset-0 z-10 flex flex-col bg-black/45">
          {/* Each end gets its own verdict, facing whoever sits there. */}
          {duo && !sideways && (
            <div className="flex flex-1 rotate-180 items-center justify-center">
              <Verdict won={result.winner === 1} color={COLORS[1]} />
            </div>
          )}
          <div className="flex shrink-0 items-center justify-center p-4">
            <div className="w-full max-w-[18rem] rounded-3xl border border-white/10 bg-[#0e0628]/95 p-5 text-center">
              <div className="text-sm font-bold text-white/60">{winnerName(result.winner)} {result.winner === 0 && !duo ? "win" : "wins"}</div>
              <div className="mt-1 text-5xl font-black tabular-nums">
                <span style={{ color: COLORS[0] }}>{result.score[0]}</span>
                <span className="mx-2 text-white/30">:</span>
                <span style={{ color: COLORS[1] }}>{result.score[1]}</span>
              </div>
              <div className="mt-1 text-xs text-white/50">Longest rally {result.longest}</div>
              <button
                type="button"
                onClick={() => start()}
                className="mt-4 w-full rounded-2xl py-3 text-lg font-black text-[#0a0420]"
                style={{ background: "linear-gradient(90deg,#38e8ff,#ff3fd1)" }}
              >
                Rematch
              </button>
              <button type="button" onClick={toMenu} className="mt-2 w-full rounded-2xl bg-white/10 py-2.5 font-bold">
                Change mode
              </button>
            </div>
          </div>
          {duo && !sideways && (
            <div className="flex flex-1 items-center justify-center">
              <Verdict won={result.winner === 0} color={COLORS[0]} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Verdict({ won, color }: { won: boolean; color: string }) {
  return (
    <div
      className="text-center text-4xl font-black tracking-tight"
      style={{ color: won ? color : "rgba(255,255,255,0.55)", textShadow: won ? `0 0 22px ${color}` : "none" }}
    >
      {won ? "YOU WIN!" : "SO CLOSE"}
    </div>
  );
}
