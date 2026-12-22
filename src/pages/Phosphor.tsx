/**
 * PHOSPHOR 77: the page. A woodgrain console under a little CRT, and a shelf
 * of twelve cartridges.
 *
 * A tribute to the late 1970s home consoles and arcades that started all of
 * this. Every game on the shelf is our own: its own name, characters, art,
 * levels and twist, in the genres of the period (paddles, bricks, rocks,
 * invaders, falling stars, a maze, crossing lanes, tanks, a jungle, a night
 * road, a lander, a catch). The engine is `src/phosphor/`.
 *
 * Controls: arrows or WASD and Space (Z, X or Enter also fire). In a
 * two-player cartridge the left player is WASD and Space, the right player
 * the arrows and Enter. Paddle and crosshair games also follow a finger or
 * the mouse on the screen. Esc is SELECT (back to the shelf), R is RESET.
 *
 * `window.__phosphor`: `{ carts, insert(id), start(players), tick(n, keys),
 * state(), snapshot() }`. `?cart=<id>` puts a cartridge in on arrival and
 * `?shot` skips the shelf for a capture.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { CARTS, cartById } from "@/phosphor/carts";
import { C, Fb, H, TICK, W, emptyInput, seeded, type Cart, type Game, type Input, type Pad } from "@/phosphor/core";
import { Chip } from "@/phosphor/audio";

type Phase = "shelf" | "title" | "play" | "over";

const BEST_KEY = "phosphor.best";
const MUTE_KEY = "phosphor.muted";

const readBest = (): Record<string, number> => {
  try { return JSON.parse(localStorage.getItem(BEST_KEY) || "{}") || {}; } catch { return {}; }
};
const params = () => (typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search));

declare global {
  interface Window {
    __phosphor?: {
      carts: string[];
      insert: (id: string) => void;
      start: (players?: 1 | 2) => void;
      tick: (n: number, keys?: Partial<Record<keyof Pad, boolean>>) => void;
      state: () => { cart: string | null; phase: Phase; score: number; over: boolean };
      snapshot: () => string;
    };
  }
}

/** Woodgrain, drawn with gradients so it costs no image. */
const WOOD =
  "repeating-linear-gradient(90deg, rgba(0,0,0,0.0) 0 7px, rgba(0,0,0,0.13) 7px 9px, rgba(0,0,0,0) 9px 23px, rgba(255,220,170,0.06) 23px 25px)," +
  "repeating-linear-gradient(90deg, rgba(0,0,0,0) 0 41px, rgba(40,15,0,0.25) 41px 43px)," +
  "linear-gradient(180deg, #8a5527 0%, #6b3c17 55%, #4e2a0f 100%)";

/** Thumbnails: each cartridge run for a couple of seconds with nobody at the stick. */
function useLabels(): Record<string, string> {
  return useMemo(() => {
    if (typeof document === "undefined") return {};
    const out: Record<string, string> = {};
    const canvas = document.createElement("canvas");
    const fb = new Fb(canvas);
    for (const cart of CARTS) {
      try {
        const g = cart.create({ players: 1, rnd: seeded(77), sfx: () => {} });
        const inp = emptyInput();
        for (let i = 0; i < (cart.id === "hopper" ? 50 : 150); i++) {
          inp.p1.hit = i === 20;
          inp.p1.up = cart.id === "midnight";
          g.tick(inp);
        }
        g.draw(fb);
        out[cart.id] = canvas.toDataURL("image/png");
      } catch {
        out[cart.id] = "";
      }
    }
    return out;
  }, []);
}

export default function Phosphor() {
  const shot = params().has("shot");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fbRef = useRef<Fb | null>(null);
  const chipRef = useRef(new Chip());
  const cartRef = useRef<Cart | null>(null);
  const gameRef = useRef<Game | null>(null);
  const phaseRef = useRef<Phase>("shelf");
  const playersRef = useRef<1 | 2>(1);
  const inputRef = useRef<Input>(emptyInput());
  const keysRef = useRef(new Set<string>());
  const prevFireRef = useRef<[boolean, boolean]>([false, false]);
  const pointerHitRef = useRef(false);
  const overAtRef = useRef(0);
  const bestRef = useRef<Record<string, number>>(readBest());
  const touchRef = useRef<{ left: boolean; right: boolean; up: boolean; down: boolean; fire: boolean }>({ left: false, right: false, up: false, down: false, fire: false });

  const [phase, setPhaseState] = useState<Phase>("shelf");
  const [cartId, setCartId] = useState<string | null>(null);
  const [players, setPlayers] = useState<1 | 2>(1);
  const [muted, setMuted] = useState(() => { try { return localStorage.getItem(MUTE_KEY) === "1"; } catch { return false; } });
  const [touch, setTouch] = useState(false);
  const labels = useLabels();

  const setPhase = useCallback((p: Phase) => { phaseRef.current = p; setPhaseState(p); }, []);

  useEffect(() => {
    document.title = "Phosphor 77 · Vibe Verse";
    setTouch(window.matchMedia?.("(pointer: coarse)").matches ?? false);
  }, []);

  useEffect(() => {
    chipRef.current.setMuted(muted);
    try { localStorage.setItem(MUTE_KEY, muted ? "1" : "0"); } catch { /* fine */ }
  }, [muted]);
  useEffect(() => { const c = chipRef.current; return () => c.close(); }, []);

  const freshGame = useCallback((cart: Cart, n: 1 | 2) => {
    const sfx = (s: Parameters<Chip["play"]>[0]) => { if (phaseRef.current === "play") chipRef.current.play(s); };
    gameRef.current = cart.create({ players: cart.twoPlayer ? n : 1, rnd: seeded((Date.now() & 0xffffff) ^ 0x77), sfx });
    inputRef.current = emptyInput();
  }, []);

  const insert = useCallback((id: string) => {
    const cart = cartById(id);
    if (!cart) return;
    chipRef.current.unlock();
    cartRef.current = cart;
    setCartId(cart.id);
    freshGame(cart, playersRef.current);
    setPhase("title");
    chipRef.current.play({ k: "beep", f: 140, d: 0.08 });
    try {
      const u = new URL(window.location.href);
      u.searchParams.set("cart", cart.id);
      window.history.replaceState(window.history.state, "", u.toString());
    } catch { /* fine */ }
  }, [freshGame, setPhase]);

  const start = useCallback((n: 1 | 2 = playersRef.current) => {
    const cart = cartRef.current;
    if (!cart) return;
    playersRef.current = n;
    setPlayers(n);
    chipRef.current.unlock();
    freshGame(cart, n);
    setPhase("play");
    chipRef.current.play({ k: "beep", f: 392, d: 0.1, to: 784 });
  }, [freshGame, setPhase]);

  const eject = useCallback(() => {
    cartRef.current = null;
    gameRef.current = null;
    setCartId(null);
    setPhase("shelf");
    try {
      const u = new URL(window.location.href);
      u.searchParams.delete("cart");
      window.history.replaceState(window.history.state, "", u.toString());
    } catch { /* fine */ }
  }, [setPhase]);

  useEffect(() => {
    const id = params().get("cart");
    if (id && cartById(id)) insert(id);
    else if (shot) insert(CARTS[0].id);
  }, [insert, shot]);

  // Reads keys, the touch pad and the pointer into this tick's input.
  const readInput = useCallback(() => {
    const k = keysRef.current;
    const two = playersRef.current === 2 && !!cartRef.current?.twoPlayer;
    const tp = touchRef.current;
    const inp = inputRef.current;
    const p1 = inp.p1, p2 = inp.p2;
    const arrows = { left: k.has("ArrowLeft"), right: k.has("ArrowRight"), up: k.has("ArrowUp"), down: k.has("ArrowDown") };
    const wasd = { left: k.has("a"), right: k.has("d"), up: k.has("w"), down: k.has("s") };
    const fireA = k.has(" ") || k.has("z") || k.has("x") || k.has("f");
    const fireB = k.has("Enter") || k.has("/") || k.has("m");
    if (two) {
      Object.assign(p1, { left: wasd.left || tp.left, right: wasd.right || tp.right, up: wasd.up || tp.up, down: wasd.down || tp.down, fire: fireA || tp.fire });
      Object.assign(p2, arrows, { fire: fireB });
    } else {
      Object.assign(p1, {
        left: wasd.left || arrows.left || tp.left, right: wasd.right || arrows.right || tp.right,
        up: wasd.up || arrows.up || tp.up, down: wasd.down || arrows.down || tp.down, fire: fireA || fireB || tp.fire,
      });
      Object.assign(p2, { left: false, right: false, up: false, down: false, fire: false });
    }
    p1.hit = p1.fire && !prevFireRef.current[0];
    p2.hit = p2.fire && !prevFireRef.current[1];
    prevFireRef.current = [p1.fire, p2.fire];
    inp.pointer.hit = pointerHitRef.current;
    pointerHitRef.current = false;
    return inp;
  }, []);

  const record = useCallback((cart: Cart, score: number) => {
    const b = bestRef.current;
    if (score > (b[cart.id] ?? 0)) {
      b[cart.id] = score;
      try { localStorage.setItem(BEST_KEY, JSON.stringify(b)); } catch { /* fine */ }
      return true;
    }
    return false;
  }, []);
  const newBestRef = useRef(false);

  /** One sixtieth of a second of the console. */
  const step = useCallback(() => {
    const g = gameRef.current;
    const cart = cartRef.current;
    const ph = phaseRef.current;
    const inp = readInput();
    if (!g || !cart) return;
    if (ph === "title") {
      if (inp.p1.hit || inp.pointer.hit) start();
      return;
    }
    if (ph === "play") {
      g.tick(inp);
      if (g.over()) {
        overAtRef.current = 0;
        newBestRef.current = record(cart, g.score());
        setPhase("over");
      }
      return;
    }
    if (ph === "over") {
      overAtRef.current++;
      if (overAtRef.current > 60 && (inp.p1.hit || inp.p2.hit || inp.pointer.hit)) start();
    }
  }, [readInput, record, setPhase, start]);

  /** Draws the screen: the game, and the console's own cards over it. */
  const paint = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!fbRef.current || fbRef.current.canvas !== canvas) fbRef.current = new Fb(canvas);
    const fb = fbRef.current;
    const g = gameRef.current;
    const cart = cartRef.current;
    const ph = phaseRef.current;
    if (!g || !cart) {
      fb.clear("black");
      return;
    }
    g.draw(fb);
    if (ph === "title" || ph === "over") {
      fb.x.globalAlpha = 0.72;
      fb.rect(0, 0, W, H, "black");
      fb.x.globalAlpha = 1;
    }
    if (ph === "title") {
      fb.rect(14, 46, W - 28, 92, "black");
      fb.rect(14, 46, W - 28, 3, cart.label === "black" ? "red" : cart.label);
      fb.rect(14, 135, W - 28, 3, cart.stripe);
      const title = cart.title.toUpperCase();
      const scale = title.length * 8 - 2 <= W - 36 ? 2 : 1;
      fb.center(title, 58, "white", scale);
      fb.center("PHOSPHOR 77", 80, "grey");
      if (cart.twoPlayer) fb.center(playersRef.current === 2 ? "2 PLAYERS" : "1 PLAYER VS CPU", 94, "yellow");
      const best = bestRef.current[cart.id];
      if (best) fb.center("BEST " + best, 106, "cyan");
      if (Math.floor(performance.now() / 500) % 2 === 0) fb.center("PRESS FIRE", 120, "white");
    }
    if (ph === "over") {
      fb.center("GAME OVER", 64, "red", 2);
      if (g.verdict) fb.center(g.verdict(), 84, "yellow");
      fb.center("SCORE " + g.score(), 96, "white");
      if (newBestRef.current) fb.center("NEW BEST!", 108, "lime");
      if (overAtRef.current > 60 && Math.floor(performance.now() / 500) % 2 === 0) fb.center("FIRE TO PLAY AGAIN", 124, "grey");
    }
  }, []);

  // The loop: fixed ticks, drawn once per frame.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const frame = (now: number) => {
      acc += Math.min(0.1, (now - last) / 1000);
      last = now;
      while (acc >= TICK) { step(); acc -= TICK; }
      paint();
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [step, paint]);

  // Keys.
  useEffect(() => {
    const norm = (e: KeyboardEvent) => (e.key.length === 1 ? e.key.toLowerCase() : e.key);
    const GAME = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " ", "Enter"]);
    const down = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = norm(e);
      chipRef.current.unlock();
      if (k === "Escape") { if (phaseRef.current !== "shelf") { eject(); e.preventDefault(); } return; }
      if (k === "r" && cartRef.current && phaseRef.current !== "shelf") { start(); e.preventDefault(); return; }
      if (phaseRef.current === "shelf") return;
      keysRef.current.add(k);
      if (GAME.has(k)) e.preventDefault();
    };
    const up = (e: KeyboardEvent) => keysRef.current.delete(norm(e));
    const blur = () => keysRef.current.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [eject, start]);

  // The screen as a paddle, a crosshair, or one big fire button.
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const at = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const p = inputRef.current.pointer;
      p.x = ((e.clientX - r.left) / r.width) * W;
      p.y = ((e.clientY - r.top) / r.height) * H;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === "mouse" || e.buttons) {
        at(e);
        if (cartRef.current?.pointer) inputRef.current.pointer.active = true;
      }
    };
    const down = (e: PointerEvent) => {
      chipRef.current.unlock();
      at(e);
      if (cartRef.current?.pointer) inputRef.current.pointer.active = true;
      pointerHitRef.current = true;
      e.preventDefault();
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerdown", down);
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerdown", down);
    };
  }, [phase]);

  // Test hook.
  useEffect(() => {
    window.__phosphor = {
      carts: CARTS.map((c) => c.id),
      insert,
      start: (n = 1) => start(n),
      tick: (n, keys = {}) => {
        const g = gameRef.current;
        if (!g) return;
        for (let i = 0; i < n; i++) {
          const inp = emptyInput();
          Object.assign(inp.p1, keys);
          inp.p1.hit = !!keys.fire && i % 20 === 0;
          if (phaseRef.current === "play") g.tick(inp);
          if (g.over() && phaseRef.current === "play") { newBestRef.current = false; overAtRef.current = 0; setPhase("over"); }
        }
      },
      state: () => ({ cart: cartRef.current?.id ?? null, phase: phaseRef.current, score: gameRef.current?.score() ?? 0, over: gameRef.current?.over() ?? false }),
      snapshot: () => {
        paint();
        return canvasRef.current?.toDataURL("image/png") ?? "";
      },
    };
    return () => { delete window.__phosphor; };
  }, [insert, start, paint, setPhase]);

  const cart = cartId ? cartById(cartId) : null;
  const pad = (k: keyof typeof touchRef.current, on: boolean) => { touchRef.current[k] = on; if (on) chipRef.current.unlock(); };
  const padProps = (k: keyof typeof touchRef.current) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); (e.target as HTMLElement).setPointerCapture?.(e.pointerId); pad(k, true); },
    onPointerUp: () => pad(k, false),
    onPointerCancel: () => pad(k, false),
    onPointerLeave: () => pad(k, false),
  });

  return (
    <div
      className="min-h-[100dvh] w-full overflow-x-hidden text-[#f3e6cf]"
      style={{ background: "radial-gradient(ellipse at 50% 20%, #2a1c12 0%, #120b07 60%, #070403 100%)", fontFamily: "'Courier New', ui-monospace, monospace" }}
    >
      <div className="mx-auto flex max-w-[980px] flex-col items-center px-3 pb-10 pt-4">
        <header className="flex w-full items-center justify-between gap-2 pb-3 pt-12 sm:pt-0">
          {/* The Vibe Verse's own Home button floats over this corner. */}
          <div className="w-[34px] sm:w-[120px]" />
          <div className="text-center">
            <div className="text-lg font-black tracking-[0.35em] text-[#e8c848] sm:text-2xl">PHOSPHOR 77</div>
            <div className="text-[10px] uppercase tracking-[0.3em] text-[#f3e6cf]/60">a tribute to the woodgrain era</div>
          </div>
          <button
            onClick={() => setMuted((m) => !m)}
            className="rounded border border-[#f3e6cf]/30 p-1.5 text-[#f3e6cf]/80 hover:bg-white/5"
            aria-label={muted ? "Sound on" : "Sound off"}
          >
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
        </header>

        {/* The television. */}
        <div
          className="relative w-full max-w-[720px] rounded-[28px] p-4 sm:p-6"
          style={{ background: "linear-gradient(180deg,#3a2d25,#1d1611)", boxShadow: "0 20px 50px rgba(0,0,0,0.6), inset 0 2px 0 rgba(255,255,255,0.08)" }}
        >
          <div className="relative overflow-hidden rounded-[22px] bg-black" style={{ aspectRatio: "4 / 3", boxShadow: "inset 0 0 40px rgba(0,0,0,0.9)" }}>
            <canvas
              ref={canvasRef}
              className="absolute inset-0 h-full w-full touch-none"
              style={{ imageRendering: "pixelated", filter: "saturate(1.15) contrast(1.05) blur(0.35px)", display: phase === "shelf" ? "none" : "block" }}
            />
            {phase === "shelf" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center" style={{ background: "#18206c" }}>
                <div className="text-2xl font-black tracking-[0.3em] text-[#e8c848] sm:text-4xl" style={{ textShadow: "0 0 12px rgba(232,200,72,0.6)" }}>PHOSPHOR 77</div>
                <div className="text-xs uppercase tracking-[0.25em] text-[#ececec]/80 sm:text-sm">pick a cartridge below</div>
              </div>
            )}
            {/* Scanlines, the glass's curve and its glow. */}
            <div className="pointer-events-none absolute inset-0" style={{ background: "repeating-linear-gradient(180deg, rgba(0,0,0,0) 0px, rgba(0,0,0,0) 2px, rgba(0,0,0,0.28) 3px, rgba(0,0,0,0) 4px)" }} />
            <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(ellipse at center, rgba(0,0,0,0) 60%, rgba(0,0,0,0.55) 100%)" }} />
            <div className="pointer-events-none absolute inset-0 rounded-[22px]" style={{ boxShadow: "inset 0 0 18px rgba(120,200,255,0.12)", background: "linear-gradient(160deg, rgba(255,255,255,0.07) 0%, rgba(255,255,255,0) 35%)" }} />
          </div>
        </div>

        {/* The console. */}
        <div
          className="relative -mt-1 w-full max-w-[760px] rounded-b-xl rounded-t-md px-4 pb-3 pt-3"
          style={{ background: "linear-gradient(180deg,#1b1b1b,#0b0b0b)", boxShadow: "0 12px 30px rgba(0,0,0,0.55)" }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md px-3 py-2" style={{ background: WOOD }}>
            <Switch label="SELECT" onClick={() => eject()} disabled={phase === "shelf"} />
            <Switch label="RESET" onClick={() => start()} disabled={!cart} />
            <div className="flex min-w-[130px] flex-1 items-center justify-center">
              <div className="rounded-sm border border-black/70 px-3 py-1 text-center text-[11px] font-black uppercase tracking-widest" style={{ background: cart ? C[cart.label === "black" ? "coal" : cart.label] : "#111", color: cart && ["white", "yellow", "lime", "cyan", "tan", "grey", "orange", "pink"].includes(cart.label) ? "#111" : "#f3e6cf", minWidth: 120 }}>
                {cart ? cart.title : "no cartridge"}
              </div>
            </div>
            <div className="flex items-center gap-1 rounded bg-black/40 p-1">
              {([1, 2] as const).map((n) => (
                <button
                  key={n}
                  onClick={() => { playersRef.current = n; setPlayers(n); if (phaseRef.current === "title" && cartRef.current) freshGame(cartRef.current, n); }}
                  className="rounded px-2 py-1 text-[11px] font-black"
                  style={{ background: players === n ? "#e8c848" : "transparent", color: players === n ? "#111" : "#f3e6cf" }}
                >
                  {n}P
                </button>
              ))}
            </div>
          </div>
          {cart && (
            <div className="mt-2 text-center text-[11px] leading-relaxed text-[#f3e6cf]/70">
              {cart.howto}
              {cart.twoPlayer && players === 2 ? " Left player: WASD and Space. Right player: arrows and Enter." : ""}
              {!touch ? " Esc puts it back on the shelf, R resets." : ""}
            </div>
          )}
        </div>

        {/* A touch pad for phones. */}
        {touch && phase !== "shelf" && (
          <div className="mt-4 flex w-full max-w-[520px] select-none items-center justify-between px-2">
            <div className="relative h-36 w-36">
              <PadBtn className="left-12 top-0" label="▲" {...padProps("up")} />
              <PadBtn className="left-0 top-12" label="◀" {...padProps("left")} />
              <PadBtn className="left-24 top-12" label="▶" {...padProps("right")} />
              <PadBtn className="left-12 top-24" label="▼" {...padProps("down")} />
            </div>
            <button
              {...padProps("fire")}
              className="h-24 w-24 touch-none rounded-full text-sm font-black tracking-widest text-white"
              style={{ background: "radial-gradient(circle at 35% 30%, #e86a50, #a02414)", boxShadow: "0 6px 0 #5a1206, 0 10px 20px rgba(0,0,0,0.5)" }}
            >
              FIRE
            </button>
          </div>
        )}

        {/* The shelf. */}
        <div className="mt-6 w-full">
          <div className="mb-3 text-center text-xs uppercase tracking-[0.3em] text-[#f3e6cf]/60">The cartridge shelf · {CARTS.length} games</div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {CARTS.map((c) => {
              const best = bestRef.current[c.id];
              const active = c.id === cartId;
              return (
                <button
                  key={c.id}
                  onClick={() => { insert(c.id); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                  className="group relative rounded-t-md rounded-b-sm p-2 pb-3 text-left transition-transform hover:-translate-y-1"
                  style={{ background: "linear-gradient(180deg,#262626,#111)", boxShadow: active ? "0 0 0 2px #e8c848, 0 8px 18px rgba(0,0,0,0.6)" : "0 8px 18px rgba(0,0,0,0.6)" }}
                >
                  {/* Ridges along the top, like a real cartridge shell. */}
                  <div className="mb-1.5 h-1.5 w-full rounded-sm" style={{ background: "repeating-linear-gradient(90deg,#333 0 3px,#1a1a1a 3px 6px)" }} />
                  <div className="overflow-hidden rounded-sm" style={{ background: C[c.label === "black" ? "coal" : c.label] }}>
                    <div className="h-1.5" style={{ background: C[c.stripe] }} />
                    <div className="px-1.5 pt-1 text-[12px] font-black uppercase leading-tight tracking-wider" style={{ color: ["white", "yellow", "lime", "cyan", "tan", "grey", "orange", "pink"].includes(c.label) ? "#111" : "#f3e6cf" }}>
                      {c.title}
                    </div>
                    <div className="m-1.5 overflow-hidden rounded-[2px] border border-black/50 bg-black" style={{ aspectRatio: "4 / 3" }}>
                      {labels[c.id] && <img src={labels[c.id]} alt="" className="h-full w-full" style={{ imageRendering: "pixelated" }} />}
                    </div>
                  </div>
                  <div className="mt-1.5 text-[10px] leading-snug text-[#f3e6cf]/70">{c.blurb}</div>
                  <div className="mt-1 flex justify-between text-[9px] uppercase tracking-widest text-[#f3e6cf]/45">
                    <span>{c.twoPlayer ? "1 or 2 players" : "1 player"}</span>
                    {best ? <span className="text-[#e8c848]/80">best {best}</span> : null}
                  </div>
                </button>
              );
            })}
          </div>
          <p className="mx-auto mt-6 max-w-[620px] text-center text-[11px] leading-relaxed text-[#f3e6cf]/45">
            Phosphor 77 is our love letter to the woodgrain consoles and arcade cabinets of the late 1970s, the machines that made
            us want to build worlds in the first place. Every game here is an original, made for the Vibe Verse in the spirit of that era.
          </p>
        </div>
      </div>
    </div>
  );
}

function Switch({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} className="flex flex-col items-center gap-1 disabled:opacity-40">
      <span className="block h-5 w-3 rounded-sm" style={{ background: "linear-gradient(180deg,#d9d9d9,#7a7a7a)", boxShadow: "0 2px 0 #222" }} />
      <span className="text-[9px] font-black tracking-widest text-[#f3e6cf]">{label}</span>
    </button>
  );
}

function PadBtn({ className, label, ...rest }: { className: string; label: string } & React.HTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...rest}
      className={`absolute h-12 w-12 touch-none rounded-md text-lg text-[#f3e6cf] ${className}`}
      style={{ background: "linear-gradient(180deg,#2c2c2c,#121212)", boxShadow: "0 4px 0 #000" }}
    >
      {label}
    </button>
  );
}
