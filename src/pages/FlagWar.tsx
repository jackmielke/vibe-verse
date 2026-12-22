/**
 * FLAG WAR — the page.
 *
 * A turn-based island strategy game inspired by Jack's Six-Flag War films:
 * six invented nations, an archipelago of squiggly islands, and plan arrows.
 * Drag from your island to another to draw an arrow, press GO, and every
 * nation's arrows fly at once. Trade, ally, gift, make peace, or betray.
 *
 * Rules: `src/flagwar/game.ts`. Map: `map.ts`. Drawing: `render.ts`.
 * `?shot` opens a game several turns in with arrows on the board (card art),
 * and `window.__flagwar` exposes the state for scripts.
 *
 * Online: `?room=ABCD` is a room by link (`src/flagwar/room.ts`); `?net=local`
 * plays it between tabs of one browser, which is how it is checked here.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { LANDS, NATION_DEFS, TRAITS, drawFlag, type FlagKind } from "@/flagwar/data";
import {
  GIFT, RECRUIT_COST, RECRUIT_TROOPS, WIN_SHARE, aiRecruit, answerOffer, canTarget, committed, endTurn, incomeOf,
  islandsOf, newGame, planAll, planFor, propose, recruit, resume, troopsOf, visibleAllyOrders,
  type GameState, type Headline, type Order, type Proposal, type TurnResult,
} from "@/flagwar/game";
import { hitIsland, type MapSize } from "@/flagwar/map";
import { deviceId, openTransport, roomCode, type NetMode, type Transport } from "@/flagwar/net";
import { Room, type Act } from "@/flagwar/room";
import {
  View, arrowCurve, drawArrow, drawBadges, drawIslands, drawOrders, drawSea, nationColor, pointAlong,
} from "@/flagwar/render";

const SAVE_KEY = "flagwar:save:v1";
const PLANS_T = 1.1;
const MARCH_T = 1.5;
const BURST_T = 0.9;

function save(s: GameState) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(s));
  } catch {
    /* private mode */
  }
}
function load(): GameState | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as GameState;
    if (!s.islands || !s.hold || s.winner !== null || s.lost) return null;
    resume(s);
    return s;
  } catch {
    return null;
  }
}
function clearSave() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    /* fine */
  }
}

function FlagIcon({ kind, color, w = 36, h = 24 }: { kind: FlagKind | "native"; color: string; w?: number; h?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const d = Math.min(3, window.devicePixelRatio || 1);
    c.width = w * d;
    c.height = h * d;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.scale(d, d);
    drawFlag(ctx, kind, color, 0.5, 0.5, w - 1, h - 1);
  }, [kind, color, w, h]);
  return <canvas ref={ref} style={{ width: w, height: h, display: "block", flexShrink: 0 }} />;
}

const mood = (t: number) => (t > 40 ? "😃" : t > 12 ? "🙂" : t > -12 ? "😐" : t > -40 ? "😠" : "🤬");

const HEADLINE_STYLE: Record<Headline["kind"], { bg: string; label: string }> = {
  war: { bg: "#b3261e", label: "WAR" },
  betray: { bg: "#111111", label: "BETRAYAL" },
  ally: { bg: "#2e7d32", label: "ALLIANCE" },
  trade: { bg: "#8a6a07", label: "TRADE" },
  peace: { bg: "#1565c0", label: "PEACE" },
  capture: { bg: "#5d4037", label: "CAPTURED" },
  fall: { bg: "#4a148c", label: "FALLEN" },
  info: { bg: "#37474f", label: "NEWS" },
};

interface Anim {
  start: number;
  result: TurnResult;
  /** troops shown while the arrows are in the air */
  departed: number[];
}

export default function FlagWar() {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const shot = params.has("shot");

  const [game, setGame] = useState<GameState | null>(null);
  const [, setTick] = useState(0);
  const rerender = useCallback(() => setTick((t) => t + 1), []);
  const [pick, setPick] = useState(0);
  const [size, setSize] = useState<MapSize>("medium");
  const [saved] = useState(() => load());
  const [selected, setSelected] = useState<number | null>(null);
  const [selOrder, setSelOrder] = useState<Order | null>(null);
  const [landView, setLandView] = useState(false);
  const [panel, setPanel] = useState<"nations" | "log">("nations");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [banners, setBanners] = useState<Headline[]>([]);
  const [help, setHelp] = useState(false);
  const [wide, setWide] = useState(() => window.innerWidth >= 900);
  // online
  const [room, setRoom] = useState<Room | null>(null);
  const [netErr, setNetErr] = useState<string | null>(null);
  const [myName, setMyName] = useState(() => { try { return localStorage.getItem("flagwar:name") || ""; } catch { return ""; } });
  const [fallenSeen, setFallenSeen] = useState(false);
  const roomRef = useRef<Room | null>(null);
  roomRef.current = room;
  const transportRef = useRef<Transport | null>(null);
  const planTimer = useRef(0);

  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewRef = useRef(new View());
  const animRef = useRef<Anim | null>(null);
  const dragRef = useRef<{ from: number; x: number; y: number; moved: boolean; sx: number; sy: number } | null>(null);
  const hoverRef = useRef<number | null>(null);
  const labelsRef = useRef(new Map<Order, [number, number]>());
  const gameRef = useRef<GameState | null>(null);
  gameRef.current = game;
  const uiRef = useRef({ selected, selOrder, landView });
  uiRef.current = { selected, selOrder, landView };

  const toastTimer = useRef(0);
  const flash = useCallback((t: string) => {
    setToast(t);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const start = useCallback((s: GameState) => {
    setGame(s);
    setSelected(null);
    setSelOrder(null);
    setBanners([]);
    save(s);
  }, []);

  // ------------------------------------------------------------------ online
  const netMode: NetMode = params.get("net") === "local" ? "local" : "online";
  const openRoom = useCallback(async (code: string, create: boolean) => {
    setNetErr(null);
    const url = new URL(window.location.href);
    url.searchParams.set("room", code);
    window.history.replaceState(null, "", url.toString());
    const tr = await openTransport(netMode, code);
    if (!tr) {
      setNetErr("Couldn't reach the server. Check your connection and try again.");
      return;
    }
    transportRef.current?.close();
    transportRef.current = tr;
    let name = myName.trim();
    if (!name) {
      name = `Captain ${Math.floor(10 + Math.random() * 89)}`;
      setMyName(name);
    }
    const r = new Room({ id: deviceId(), name, send: (w) => tr.send(w), create, size });
    tr.receive((w) => r.receive(w));
    r.onChange = () => {
      setGame(r.lobby?.started ? r.state : null);
      rerender();
    };
    r.onNote = (t) => flash(t);
    r.onResult = (result, st) => {
      const departed = result.before.map(() => 0);
      for (const o of result.orders) departed[o.from] += o.n;
      animRef.current = { start: performance.now(), result, departed };
      setSelOrder(null);
      setSelected(null);
      const me = st.player;
      const important = result.headlines.filter((h) =>
        h.kind === "betray" || h.kind === "fall" || h.kind === "war" || h.kind === "ally" ||
        (h.nations.includes(me) && h.kind !== "info") || (h.kind === "info" && h.nations.includes(me)));
      window.setTimeout(() => setBanners(important.slice(-4)), (PLANS_T + MARCH_T + BURST_T) * 1000);
    };
    setRoom(r);
  }, [netMode, myName, size, flash, rerender]);

  const leaveRoom = useCallback(() => {
    roomRef.current?.leave();
    transportRef.current?.close();
    transportRef.current = null;
    setRoom(null);
    setGame(null);
    const url = new URL(window.location.href);
    url.searchParams.delete("room");
    window.history.replaceState(null, "", url.toString());
  }, []);

  // a room by link
  useEffect(() => {
    const code = params.get("room");
    if (code) void openRoom(code.toUpperCase().slice(0, 12), false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!room) return;
    const h = window.setInterval(() => room.tick(), 1000);
    const bye = () => room.leave();
    window.addEventListener("pagehide", bye);
    return () => {
      window.clearInterval(h);
      window.removeEventListener("pagehide", bye);
    };
  }, [room]);

  useEffect(() => () => { roomRef.current?.leave(); transportRef.current?.close(); }, []);

  useEffect(() => {
    try { if (myName.trim()) localStorage.setItem("flagwar:name", myName.trim()); } catch { /* fine */ }
  }, [myName]);

  /** Arrows changed: tell the room (and stop being ready). */
  const syncPlan = useCallback(() => {
    const r = roomRef.current;
    if (!r) return;
    window.clearTimeout(planTimer.current);
    planTimer.current = window.setTimeout(() => {
      const s = gameRef.current;
      if (s && r.myNation() !== null) r.setPlan(s.playerOrders, false);
    }, 250);
  }, []);

  // ?shot: a game several turns in, with plans drawn
  useEffect(() => {
    if (!shot) return;
    const s = newGame({ seed: 4242, size: "medium", player: 0 });
    for (let i = 0; i < 7; i++) {
      aiRecruit(s, 0);
      s.playerOrders = planFor(s, 0);
      endTurn(s);
      if (s.winner !== null || s.lost) break;
    }
    // an ally, so its dashed plans show too
    const friend = s.nations.find((n) => n.alive && n.id !== 0 && s.status[0][n.id] !== "war");
    if (friend) {
      s.status[0][friend.id] = s.status[friend.id][0] = "ally";
      planAll(s);
    }
    const plans: Order[] = [];
    s.hold.forEach((h, i) => {
      if (h.owner !== 0 || h.troops < 4 || plans.length >= 3) return;
      const to = s.islands[i].links.find((j) => s.hold[j].owner !== 0 && !plans.some((o) => o.to === j));
      if (to !== undefined) plans.push({ nation: 0, from: i, to, n: h.troops - 1, betray: s.status[0][s.hold[to].owner]?.toString() === "ally" || undefined });
    });
    s.playerOrders = plans;
    s.log = s.log.slice(-12);
    setGame(s);
  }, [shot]);

  useEffect(() => {
    const onR = () => setWide(window.innerWidth >= 900);
    window.addEventListener("resize", onR);
    return () => window.removeEventListener("resize", onR);
  }, []);

  // ------------------------------------------------------------------ draw loop
  useEffect(() => {
    if (!game) return;
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    const t0 = performance.now();
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const s = gameRef.current;
      if (!s) return;
      const rect = wrap.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = Math.max(1, Math.round(rect.width));
      const H = Math.max(1, Math.round(rect.height));
      if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
        canvas.width = W * dpr;
        canvas.height = H * dpr;
        canvas.style.width = `${W}px`;
        canvas.style.height = `${H}px`;
      }
      const v = viewRef.current;
      const narrow = window.innerWidth < 900;
      v.fit(W, H, 56, narrow ? 64 : 8);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const now = performance.now();
      const time = (now - t0) / 1000;
      const ui = uiRef.current;
      const anim = animRef.current;
      let hold = s.hold;
      const bursts = new Map<number, { t: number; color: string }>();
      let at = 0;
      if (anim) {
        at = (now - anim.start) / 1000;
        if (at < PLANS_T + MARCH_T) {
          hold = anim.result.before.map((h, i) => ({ ...h, troops: h.troops - anim.departed[i] }));
        } else {
          const bt = (at - PLANS_T - MARCH_T) / BURST_T;
          for (const b of anim.result.battles) {
            if (b.result === "moved" || b.result === "returned") continue;
            bursts.set(b.island, { t: Math.min(1, bt), color: s.nations[b.order.nation].color });
          }
          if (bt >= 1) {
            animRef.current = null;
            rerender();
          }
        }
      }
      const drag = dragRef.current;
      const dropTargets = new Set<number>();
      if (drag && drag.moved) for (const j of s.islands[drag.from].links) dropTargets.add(j);

      drawSea(ctx, v, s);
      drawIslands(ctx, v, s, { hold, selected: ui.selected, dropTargets, hover: hoverRef.current, landView: ui.landView, time, bursts });
      labelsRef.current.clear();
      if (anim && at < PLANS_T + MARCH_T) {
        const grow = Math.min(1, at / (PLANS_T * 0.8));
        drawOrders(ctx, v, s, anim.result.orders, { grow, ghost: at > PLANS_T, noLabel: at > PLANS_T });
        if (at > PLANS_T) {
          const mt = Math.min(1, (at - PLANS_T) / MARCH_T);
          const ease = mt < 0.5 ? 2 * mt * mt : 1 - (-2 * mt + 2) ** 2 / 2;
          for (const o of anim.result.orders) {
            const pts = arrowCurve(v, s.islands[o.from], s.islands[o.to]);
            const [x, y] = pointAlong(pts, ease);
            const r = (6 + Math.sqrt(o.n) * 1.6) * Math.max(0.7, Math.min(1.2, v.k * 1.6));
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fillStyle = s.nations[o.nation].color;
            ctx.fill();
            ctx.strokeStyle = s.nations[o.nation].dark;
            ctx.lineWidth = 2.5;
            ctx.stroke();
            ctx.fillStyle = "#fff";
            ctx.font = `800 ${Math.round(r * 1.05)}px system-ui, sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(String(o.n), x, y + 0.5);
          }
        }
      } else if (!anim && s.winner === null && !s.lost) {
        drawOrders(ctx, v, s, visibleAllyOrders(s, s.player, roomRef.current?.humanPlans() ?? []), { ghost: true });
        drawOrders(ctx, v, s, s.playerOrders, { selected: ui.selOrder, labels: labelsRef.current });
      }
      drawBadges(ctx, v, s, { hold, selected: ui.selected, dropTargets, hover: hoverRef.current, landView: ui.landView, time, bursts });
      if (drag && drag.moved) {
        const a = s.islands[drag.from];
        const tgt = hoverRef.current;
        const me = s.nations[s.player];
        let pts: [number, number][];
        if (tgt !== null && dropTargets.has(tgt)) pts = arrowCurve(v, a, s.islands[tgt]);
        else {
          const [x0, y0] = v.p(a.x, a.y);
          pts = [[x0, y0], [(x0 + drag.x) / 2, (y0 + drag.y) / 2], [drag.x, drag.y]];
        }
        const avail = s.hold[drag.from].troops - 1 - committed(s.playerOrders, drag.from);
        drawArrow(ctx, pts, { color: me.color, dark: me.dark, n: Math.max(0, avail), ghost: tgt === null || !dropTargets.has(tgt) }, v.k);
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [game, rerender]);

  // ------------------------------------------------------------------ input
  const busy = () => {
    if (animRef.current !== null || !game || game.winner !== null || game.lost) return true;
    const r = roomRef.current;
    return !!r && (r.myNation() === null || !game.nations[game.player].alive);
  };

  const pointerXY = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as [number, number];
  };
  const islandAt = (sx: number, sy: number) => {
    const s = gameRef.current;
    if (!s) return null;
    const [x, y] = viewRef.current.inv(sx, sy);
    return hitIsland(s.islands, x, y)?.id ?? null;
  };

  const onDown = (e: React.PointerEvent) => {
    if (busy()) return;
    const [x, y] = pointerXY(e);
    // arrow labels first
    for (const [o, [lx, ly]] of labelsRef.current) {
      if (Math.hypot(lx - x, ly - y) < 16) {
        setSelOrder(o);
        setSelected(null);
        return;
      }
    }
    const id = islandAt(x, y);
    if (id === null) {
      setSelected(null);
      setSelOrder(null);
      return;
    }
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    dragRef.current = { from: id, x, y, sx: x, sy: y, moved: false };
    hoverRef.current = id;
  };
  const onMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    const [x, y] = pointerXY(e);
    if (!d) return;
    d.x = x;
    d.y = y;
    if (!d.moved && Math.hypot(x - d.sx, y - d.sy) > 10 && game && game.hold[d.from].owner === game.player) d.moved = true;
    hoverRef.current = islandAt(x, y);
  };
  const onUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    const s = gameRef.current;
    if (!d || !s) return;
    const to = hoverRef.current;
    hoverRef.current = null;
    if (!d.moved) {
      setSelected(d.from);
      setSelOrder(null);
      if (!wide) setSheetOpen(false);
      return;
    }
    if (to === null || to === d.from) return;
    const c = canTarget(s, s.player, d.from, to);
    if (!c.ok) {
      if (c.why) flash(c.why);
      return;
    }
    const others = s.playerOrders.filter((o) => !(o.from === d.from && o.to === to));
    const avail = s.hold[d.from].troops - 1 - committed(others, d.from);
    if (avail <= 0) {
      flash("No troops left to send from there");
      return;
    }
    const o: Order = { nation: s.player, from: d.from, to, n: avail, betray: c.betray || undefined };
    s.playerOrders = [...others, o];
    syncPlan();
    if (c.betray) flash(`Betrayal planned! ${s.nations[s.hold[to].owner].name} won't see it coming (+50% surprise).`);
    setSelOrder(o);
    setSelected(null);
    rerender();
  };

  const go = useCallback(() => {
    const s = gameRef.current;
    if (!s || animRef.current || s.winner !== null || s.lost) return;
    const r = roomRef.current;
    if (r) {
      // online: GO means "I'm ready"; the turn goes when everybody is
      if (r.myNation() === null || !s.nations[s.player].alive) return;
      window.clearTimeout(planTimer.current);
      r.setPlan(s.playerOrders, !r.myReady);
      rerender();
      return;
    }
    const result = endTurn(s);
    const departed = result.before.map(() => 0);
    for (const o of result.orders) departed[o.from] += o.n;
    animRef.current = { start: performance.now(), result, departed };
    setSelOrder(null);
    const important = result.headlines.filter((h) =>
      h.kind === "betray" || h.kind === "fall" || h.kind === "war" || h.kind === "ally" ||
      (h.nations.includes(s.player) && h.kind !== "info") || (h.kind === "info" && h.nations.includes(s.player)));
    window.setTimeout(() => setBanners(important.slice(-4)), (PLANS_T + MARCH_T + BURST_T) * 1000);
    save(s);
    if (s.winner !== null || s.lost) clearSave();
    // (online rooms return earlier; nothing of theirs is saved here)
    rerender();
  }, [rerender]);

  useEffect(() => {
    if (!banners.length) return;
    const h = window.setTimeout(() => setBanners((b) => b.slice(1)), 2600);
    return () => window.clearTimeout(h);
  }, [banners]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!gameRef.current) return;
      if (e.key === "Enter") go();
      else if (e.key === "l" || e.key === "L") setLandView((v) => !v);
      else if (e.key === "Escape") {
        setSelected(null);
        setSelOrder(null);
      } else if ((e.key === "Delete" || e.key === "Backspace") && uiRef.current.selOrder) {
        const s = gameRef.current;
        s.playerOrders = s.playerOrders.filter((o) => o !== uiRef.current.selOrder);
        setSelOrder(null);
        syncPlan();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, syncPlan]);

  useEffect(() => {
    (window as unknown as { __flagwar?: unknown }).__flagwar = {
      state: () => gameRef.current,
      go,
      start: (seed = 7, sz: MapSize = "medium", player = 0) => start(newGame({ seed, size: sz, player })),
      plan: () => {
        const s = gameRef.current;
        if (s) s.playerOrders = planFor(s, s.player);
        rerender();
      },
      view: () => viewRef.current,
      room: () => roomRef.current,
      open: (code: string, create = false) => openRoom(code, create),
    };
  }, [go, start, rerender, openRoom]);

  // ------------------------------------------------------------------ setup screen
  if (!game && room) {
    return <OnlineLobby room={room} name={myName} setName={(n) => { setMyName(n); room.rename(n); }} onLeave={leaveRoom} />;
  }
  if (!game) {
    return (
      <div style={{ minHeight: "100dvh", background: "#3d7fc6", color: "#fff", fontFamily: "system-ui, sans-serif", overflowY: "auto" }}>
        <div style={{ maxWidth: 760, margin: "0 auto", padding: "20px 16px 40px" }}>
          <Link to="/" style={{ color: "#fff", opacity: 0.85, textDecoration: "none", fontWeight: 600 }}>← Vibe Verse</Link>
          <h1 style={{ fontSize: "clamp(40px, 9vw, 72px)", fontWeight: 900, letterSpacing: "-0.02em", margin: "18px 0 4px", textShadow: "0 4px 0 rgba(0,0,0,0.2)" }}>FLAG WAR</h1>
          <p style={{ fontSize: 18, margin: "0 0 22px", opacity: 0.92 }}>Six nations. One archipelago. Draw your plan arrows, then everybody moves at once. Conquer, trade, ally... and betray.</p>
          {saved && (
            <button onClick={() => start(saved)} style={btn("#ffffff", "#11296e", true)}>Continue turn {saved.turn} as {saved.nations[saved.player].name} ▶</button>
          )}
          <h2 style={h2}>Pick your flag</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 10 }}>
            {NATION_DEFS.map((n, i) => (
              <button key={n.name} onClick={() => setPick(i)} style={{
                display: "flex", gap: 12, alignItems: "center", padding: 12, borderRadius: 14, cursor: "pointer", textAlign: "left",
                background: pick === i ? "#fff" : "rgba(255,255,255,0.14)", color: pick === i ? "#111" : "#fff",
                border: pick === i ? `3px solid ${n.color}` : "3px solid transparent",
              }}>
                <FlagIcon kind={n.flag} color={n.color} w={54} h={36} />
                <div>
                  <div style={{ fontWeight: 800, fontSize: 17 }}>{n.name}</div>
                  <div style={{ fontSize: 13, opacity: 0.8 }}>{n.motto}</div>
                </div>
              </button>
            ))}
          </div>
          <h2 style={h2}>Map</h2>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {(["small", "medium", "large"] as const).map((z) => (
              <button key={z} onClick={() => setSize(z)} style={btn(size === z ? "#fff" : "rgba(255,255,255,0.14)", size === z ? "#111" : "#fff")}>
                {z === "small" ? "Small, 18 islands" : z === "medium" ? "Medium, 26 islands" : "Large, 34 islands"}
              </button>
            ))}
          </div>
          <div style={{ marginTop: 26 }}>
            <button onClick={() => { clearSave(); start(newGame({ seed: (Math.random() * 1e9) | 0, size, player: pick })); }} style={btn("#ffd23f", "#111", true)}>
              Raise the flag of {NATION_DEFS[pick].name} ▶
            </button>
          </div>
          <h2 style={h2}>Play with friends</h2>
          <div style={{ background: "rgba(0,0,0,0.15)", borderRadius: 16, padding: 16 }}>
            <div style={{ fontSize: 15, opacity: 0.92, marginBottom: 12 }}>Up to six people, one flag each, the computer plays the rest. Everybody draws arrows, presses Ready, and the turn goes at once. Allies see each other's plans. Betrayal still works.</div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <input value={myName} onChange={(e) => setMyName(e.target.value.slice(0, 24))} placeholder="Your name" style={input} />
              <button onClick={() => void openRoom(roomCode(), true)} style={btn("#fff", "#11296e")}>Start a room ▶</button>
              <JoinBox onJoin={(code) => void openRoom(code, false)} />
            </div>
            {netErr && <div style={{ marginTop: 10, color: "#ffe0e0", fontWeight: 700 }}>{netErr}</div>}
          </div>
          <HowTo />
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------------ play screen
  const s = game;
  const me = s.nations[s.player];
  const need = Math.ceil(s.islands.length * WIN_SHARE);
  const animating = animRef.current !== null;
  const selIsl = selected !== null ? s.islands[selected] : null;
  const selHold = selected !== null ? s.hold[selected] : null;

  const online = room !== null;
  const mySeat = room?.mySeat();
  const spectating = online && (mySeat === undefined || !me.alive);
  const send = (a: Act) => room?.act(a);
  const act = (to: number, kind: Proposal) => {
    if (online) return send({ k: "propose", to, kind });
    const r = propose(s, to, kind);
    flash(r.text);
    rerender();
  };
  const myOffers = s.offers.map((o, i) => ({ o, i })).filter(({ o }) => o.to === s.player && !spectating);
  const answer = (i: number, accept: boolean) => {
    const o = s.offers[i];
    if (online) return send({ k: "answer", from: o.from, kind: o.kind, accept });
    flash(answerOffer(s, i, accept));
    rerender();
  };

  const nationsPanel = (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {myOffers.map(({ o, i }) => (
        <div key={`${o.from}-${o.kind}`} style={{ background: "#fff8d6", color: "#3a2c00", borderRadius: 12, padding: 10, border: "2px solid #f2c230" }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", fontWeight: 700, fontSize: 14 }}>
            <FlagIcon kind={s.nations[o.from].flag} color={s.nations[o.from].color} w={27} h={18} />
            {o.text}
          </div>
          <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
            <button style={small("#2e7d32", "#fff")} onClick={() => answer(i, true)}>Accept</button>
            <button style={small("#e0e0e0", "#222")} onClick={() => answer(i, false)}>Decline</button>
          </div>
        </div>
      ))}
      {spectating && online && mySeat === undefined && <div style={{ fontSize: 13, color: "#333", fontWeight: 600 }}>You're watching. Take over any flag the computer is playing.</div>}
      {s.nations.filter((n) => n.id !== s.player || (online && mySeat === undefined)).map((n) => {
        const st = s.status[s.player][n.id];
        const trust = Math.round(s.trust[n.id][s.player]);
        const person = room?.seatOf(n.id);
        const away = person && !room!.live(person.id);
        return (
          <div key={n.id} style={{ background: "#fff", color: "#111", borderRadius: 12, padding: 10, opacity: n.alive ? 1 : 0.45, borderLeft: `6px solid ${n.color}` }}>
            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <FlagIcon kind={n.flag} color={n.color} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 800, display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                  {n.name}
                  {n.alive && <Chip st={st} />}
                  {n.alive && s.trade[s.player][n.id] && <span title="Trade route" style={chip("#8a6a07")}>TRADE</span>}
                  {n.betrayals > 0 && <span title="Has betrayed an ally" style={chip("#111")}>🗡 {n.betrayals}</span>}
                </div>
                {person && <div style={{ fontSize: 12.5, fontWeight: 700, color: "#11296e" }}>👤 {person.name}{away ? " (away, computer steering)" : room!.isReady(n.id) ? " ✓ ready" : " · planning"}</div>}
                <div style={{ fontSize: 12, color: "#555" }}>
                  {n.alive ? `${islandsOf(s, n.id)} islands · ${troopsOf(s, n.id)} troops · ${n.gold} gold` : "Fallen"}
                </div>
              </div>
              {n.alive && !(person && n.isPlayer) && !spectating && <div title={`Feels ${trust} about you`} style={{ fontSize: 22 }}>{mood(trust - me.betrayals * 12)}</div>}
            </div>
            {n.alive && online && mySeat === undefined && !person && (
              <button style={{ ...small("#11296e", "#fff"), marginTop: 6 }} onClick={() => room!.sit(n.id)}>Take over this flag</button>
            )}
            {n.alive && !spectating && (
              <>
                <div style={{ fontSize: 12, color: "#666", margin: "4px 0 6px" }}>{n.motto}</div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {st !== "war" && !s.trade[s.player][n.id] && <button style={small("#f2c230", "#3a2c00")} onClick={() => act(n.id, "trade")}>Trade</button>}
                  {st === "peace" && <button style={small("#2e7d32", "#fff")} onClick={() => act(n.id, "ally")}>Ally</button>}
                  {st === "war" && <button style={small("#1565c0", "#fff")} onClick={() => act(n.id, "peace")}>Peace</button>}
                  <button disabled={me.gold < GIFT} style={small("#eeeeee", "#222", me.gold < GIFT)} onClick={() => act(n.id, "gift")}>Gift {GIFT}g</button>
                  {st === "ally" && <button style={small("#eeeeee", "#b3261e")} onClick={() => act(n.id, "break")}>Break alliance</button>}
                  {s.trade[s.player][n.id] && <button style={small("#eeeeee", "#555")} onClick={() => act(n.id, "endtrade")}>End trade</button>}
                </div>
                {n.isPlayer && st !== "ally" && <div style={{ fontSize: 11.5, color: "#555", marginTop: 6 }}>A person: trade, alliance and peace wait for their answer.</div>}
                {st === "ally" && <div style={{ fontSize: 11.5, color: "#2e7d32", marginTop: 6 }}>Ally: you see their plans as dashed arrows. Attack them and it's a betrayal (+50% surprise, everyone remembers).</div>}
              </>
            )}
          </div>
        );
      })}
    </div>
  );

  const logPanel = (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {[...s.log].reverse().slice(0, 80).map((h, i) => (
        <div key={i} style={{ background: "#fff", color: "#111", borderRadius: 10, padding: "8px 10px", fontSize: 13, borderLeft: `5px solid ${HEADLINE_STYLE[h.kind].bg}` }}>
          <span style={{ fontWeight: 800, color: "#777", marginRight: 6 }}>T{h.turn}</span>{h.text}
        </div>
      ))}
    </div>
  );

  const panelBody = (
    <>
      <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
        <button style={tab(panel === "nations")} onClick={() => setPanel("nations")}>Nations{myOffers.length ? ` (${myOffers.length} offer${myOffers.length > 1 ? "s" : ""})` : ""}</button>
        <button style={tab(panel === "log")} onClick={() => setPanel("log")}>War log</button>
      </div>
      {panel === "nations" ? nationsPanel : logPanel}
    </>
  );

  const won = s.winner === s.player && !(online && !mySeat);
  const done = s.winner !== null || s.lost;

  return (
    <div style={{ position: "fixed", inset: 0, background: "#3d7fc6", fontFamily: "system-ui, sans-serif", color: "#fff", display: "flex", userSelect: "none", touchAction: "none" }}>
      <div ref={wrapRef} style={{ position: "relative", flex: 1, minWidth: 0 }}>
        <canvas
          ref={canvasRef}
          style={{ position: "absolute", inset: 0, touchAction: "none", cursor: "crosshair" }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={() => { dragRef.current = null; hoverRef.current = null; }}
        />
        {/* top bar */}
        <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 56, display: "flex", alignItems: "center", gap: wide ? 10 : 6, padding: "0 10px", background: "linear-gradient(rgba(0,0,0,0.28), rgba(0,0,0,0))" }}>
          <div style={{ width: wide ? 118 : 108, flexShrink: 0 }} />
          {wide && <FlagIcon kind={me.flag} color={me.color} w={33} h={22} />}
          <div style={{ lineHeight: 1.1, minWidth: 0 }}>
            <div style={{ fontWeight: 900, fontSize: 15, whiteSpace: "nowrap" }}>{online && mySeat === undefined ? "Watching · " : wide ? `${me.name} · ` : ""}Turn {s.turn}{online && wide ? ` · Room ${new URL(window.location.href).searchParams.get("room") ?? ""}` : ""}</div>
            <div style={{ fontSize: 12.5, opacity: 0.9, whiteSpace: "nowrap" }}>🪙 {me.gold} (+{incomeOf(s, s.player)}) · 🏝 {islandsOf(s, s.player)}/{need}</div>
          </div>
          <div style={{ flex: 1 }} />
          <button title="Landscape view (L)" onClick={() => setLandView((v) => !v)} style={small(landView ? "#fff" : "rgba(255,255,255,0.2)", landView ? "#111" : "#fff")}>{wide ? (landView ? "Flags" : "Land") : landView ? "🚩" : "🗺"}</button>
          <button title="How to play" onClick={() => setHelp(true)} style={small("rgba(255,255,255,0.2)", "#fff")}>?</button>
          {!spectating && (
            <button onClick={go} disabled={animating || done} style={{
              ...btn(online && room!.myReady ? "#2e7d32" : "#ffd23f", online && room!.myReady ? "#fff" : "#111"), padding: wide ? "10px 18px" : "9px 12px", fontSize: 16, whiteSpace: "nowrap", opacity: animating || done ? 0.5 : 1, boxShadow: "0 3px 0 rgba(0,0,0,0.25)",
            }}>{online ? (room!.myReady ? "READY ✓" : "READY ▶") : "GO ▶"}{!online || !room!.myReady ? (s.playerOrders.length ? ` ${s.playerOrders.length}` : "") : ""}</button>
          )}
        </div>

        {/* online: who are we waiting for */}
        {online && !done && (
          <ReadyStrip room={room!} s={s} top={60} />
        )}

        {/* hint */}
        {s.turn <= 2 && !s.playerOrders.length && !animating && !spectating && (
          <div style={{ position: "absolute", top: online ? 104 : 62, left: "50%", transform: "translateX(-50%)", background: "rgba(0,0,0,0.55)", padding: "8px 14px", borderRadius: 999, fontSize: 14, fontWeight: 600, whiteSpace: "nowrap", pointerEvents: "none", maxWidth: "94%", overflow: "hidden", textOverflow: "ellipsis" }}>
            {online ? "Drag from your island to a neighbour, then READY" : "Drag from your island to a neighbour to draw a plan arrow, then GO"}
          </div>
        )}

        {/* headline banner, like the films' captions */}
        {banners[0] && (
          <div onClick={() => setBanners((b) => b.slice(1))} style={{
            position: "absolute", top: 70, left: "50%", transform: "translateX(-50%)", width: "min(560px, 92%)",
            background: HEADLINE_STYLE[banners[0].kind].bg, borderRadius: 14, padding: "12px 16px", boxShadow: "0 8px 24px rgba(0,0,0,0.35)",
            display: "flex", gap: 12, alignItems: "center", cursor: "pointer", animation: "fwpop .25s ease-out",
          }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {banners[0].nations.filter((x) => x >= 0).slice(0, 2).map((x) => <FlagIcon key={x} kind={s.nations[x].flag} color={s.nations[x].color} w={39} h={26} />)}
            </div>
            <div>
              <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.14em", opacity: 0.8 }}>{HEADLINE_STYLE[banners[0].kind].label}</div>
              <div style={{ fontSize: 17, fontWeight: 800 }}>{banners[0].text}</div>
            </div>
          </div>
        )}

        {/* selected island / arrow card */}
        {(selIsl || selOrder) && !animating && (
          <div style={{ position: "absolute", left: 10, bottom: wide ? 10 : 72, width: "min(300px, calc(100% - 20px))", background: "#fff", color: "#111", borderRadius: 14, padding: 12, boxShadow: "0 8px 24px rgba(0,0,0,0.3)" }}>
            {selIsl && selHold && (
              <>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <FlagIcon kind={selHold.owner < 0 ? "native" : s.nations[selHold.owner].flag} color={nationColor(s, selHold.owner)} />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 900, fontSize: 16 }}>{selIsl.name}</div>
                    <div style={{ fontSize: 12.5, color: "#555" }}>{selHold.owner < 0 ? "Free islanders" : s.nations[selHold.owner].name} · {selHold.troops} troops</div>
                  </div>
                  <button onClick={() => setSelected(null)} style={small("#eee", "#333")}>✕</button>
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center", margin: "8px 0", fontSize: 13 }}>
                  <span style={{ width: 16, height: 16, borderRadius: 5, background: LANDS[selIsl.land].color, border: "1px solid rgba(0,0,0,0.25)" }} />
                  <b>{LANDS[selIsl.land].name}</b> <span style={{ color: "#666" }}>{LANDS[selIsl.land].note}</span>
                </div>
                <div style={{ fontSize: 12.5, color: "#555" }}>
                  Pays {1 + LANDS[selIsl.land].gold} gold, grows {1 + LANDS[selIsl.land].grow} troops a turn. Defence ×{LANDS[selIsl.land].def}.
                </div>
                {selHold.owner === s.player && !spectating && (
                  <button disabled={me.gold < RECRUIT_COST} onClick={() => { if (online) return send({ k: "recruit", island: selIsl.id }); if (recruit(s, selIsl.id)) { flash(`+${RECRUIT_TROOPS} troops on ${selIsl.name}`); save(s); rerender(); } }}
                    style={{ ...small("#2251d6", "#fff", me.gold < RECRUIT_COST), marginTop: 8 }}>
                    Recruit +{RECRUIT_TROOPS} troops ({RECRUIT_COST} gold)
                  </button>
                )}
              </>
            )}
            {selOrder && (
              <>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ fontWeight: 900, flex: 1 }}>
                    {s.islands[selOrder.from].name} → {s.islands[selOrder.to].name}
                  </div>
                  <button onClick={() => setSelOrder(null)} style={small("#eee", "#333")}>✕</button>
                </div>
                <div style={{ fontSize: 12.5, color: selOrder.betray ? "#b3261e" : "#555", margin: "4px 0 8px" }}>
                  {s.hold[selOrder.to].owner === s.player ? "Move troops" : selOrder.betray ? "BETRAYAL: surprise attack on your ally, +50%" : `Attack (${s.hold[selOrder.to].troops} defending, ×${LANDS[s.islands[selOrder.to].land].def})`}
                </div>
                {(() => {
                  const max = Math.max(1, s.hold[selOrder.from].troops - 1 - committed(s.playerOrders.filter((o) => o !== selOrder), selOrder.from));
                  return (
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <input type="range" min={1} max={max} value={Math.min(selOrder.n, max)} onChange={(e) => { selOrder.n = Number(e.target.value); syncPlan(); rerender(); }} style={{ flex: 1 }} />
                      <b style={{ width: 28, textAlign: "right" }}>{selOrder.n}</b>
                    </div>
                  );
                })()}
                <button onClick={() => { s.playerOrders = s.playerOrders.filter((o) => o !== selOrder); setSelOrder(null); syncPlan(); }} style={{ ...small("#b3261e", "#fff"), marginTop: 8 }}>Remove arrow</button>
              </>
            )}
          </div>
        )}

        {toast && (
          <div style={{ position: "absolute", left: "50%", bottom: wide ? 18 : 80, transform: "translateX(-50%)", background: "rgba(20,20,20,0.88)", padding: "10px 16px", borderRadius: 12, fontSize: 14, fontWeight: 600, maxWidth: "90%", textAlign: "center", pointerEvents: "none" }}>{toast}</div>
        )}

        {/* phone: bottom bar */}
        {!wide && (
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 60, display: "flex", gap: 8, alignItems: "center", padding: "0 10px", background: "linear-gradient(rgba(0,0,0,0), rgba(0,0,0,0.3))" }}>
            <button onClick={() => { setPanel("nations"); setSheetOpen(true); }} style={{ ...btn("#fff", "#111"), flex: 1 }}>🤝 Nations{myOffers.length ? ` (${myOffers.length})` : ""}</button>
            <button onClick={() => { setPanel("log"); setSheetOpen(true); }} style={{ ...btn("rgba(255,255,255,0.9)", "#111"), flex: 1 }}>📜 Log</button>
          </div>
        )}
        {!wide && sheetOpen && (
          <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.35)" }} onClick={() => setSheetOpen(false)}>
            <div onClick={(e) => e.stopPropagation()} style={{ position: "absolute", left: 0, right: 0, bottom: 0, maxHeight: "78%", overflowY: "auto", background: "#e9eef5", borderRadius: "18px 18px 0 0", padding: 12, touchAction: "pan-y" }}>
              <div style={{ display: "flex", justifyContent: "flex-end" }}><button onClick={() => setSheetOpen(false)} style={small("#fff", "#111")}>Close</button></div>
              {panelBody}
            </div>
          </div>
        )}

        {done && !animating && (
          <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
            <div style={{ background: "#fff", color: "#111", borderRadius: 18, padding: 22, maxWidth: 420, width: "100%", textAlign: "center" }}>
              {s.winner !== null && <div style={{ display: "flex", justifyContent: "center", marginBottom: 10 }}><FlagIcon kind={s.nations[s.winner].flag} color={s.nations[s.winner].color} w={90} h={60} /></div>}
              <div style={{ fontSize: 30, fontWeight: 900 }}>{spectating && !won ? "THE WAR IS OVER" : won ? "VICTORY" : "DEFEAT"}</div>
              <div style={{ margin: "8px 0 16px", color: "#444" }}>
                {won ? `${me.name} rules the archipelago after ${s.turn - 1} turns.` : s.winner !== null ? `${s.nations[s.winner].name}${online && room!.seatOf(s.winner) ? ` (${room!.seatOf(s.winner)!.name})` : ""} rules the archipelago.` : online ? "Every person's flag has fallen. The computer wins this one." : `The flag of ${me.name} has fallen.`}
              </div>
              {!online && <button onClick={() => { clearSave(); setGame(null); }} style={btn("#ffd23f", "#111", true)}>New war</button>}
              {online && room!.isHost() && <button onClick={() => room!.start()} style={btn("#ffd23f", "#111", true)}>Another war, same room</button>}
              {online && !room!.isHost() && <div style={{ color: "#666", fontSize: 14 }}>The host can start another war in this room.</div>}
              {online && <div style={{ marginTop: 10 }}><button onClick={leaveRoom} style={small("#eee", "#333")}>Leave the room</button></div>}
            </div>
          </div>
        )}

        {online && !done && !animating && mySeat && !me.alive && !fallenSeen && (
          <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
            <div style={{ background: "#fff", color: "#111", borderRadius: 18, padding: 22, maxWidth: 420, width: "100%", textAlign: "center" }}>
              <div style={{ fontSize: 28, fontWeight: 900 }}>YOUR FLAG HAS FALLEN</div>
              <div style={{ margin: "8px 0 16px", color: "#444" }}>The war goes on without {me.name}. Stay and watch who wins.</div>
              <button onClick={() => setFallenSeen(true)} style={btn("#ffd23f", "#111", true)}>Watch the war</button>
            </div>
          </div>
        )}

        {help && (
          <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }} onClick={() => setHelp(false)}>
            <div style={{ background: "#3d7fc6", borderRadius: 18, padding: 18, maxWidth: 520, width: "100%", maxHeight: "86%", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
              <HowTo />
              <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
                <button onClick={() => setHelp(false)} style={btn("#fff", "#111")}>Back to the war</button>
                <button onClick={() => { setHelp(false); if (online) leaveRoom(); else { clearSave(); setGame(null); } }} style={btn("rgba(255,255,255,0.2)", "#fff")}>{online ? "Leave the room" : "Quit to menu"}</button>
              </div>
            </div>
          </div>
        )}
      </div>
      {wide && !shot && (
        <div style={{ width: 340, flexShrink: 0, background: "#e9eef5", overflowY: "auto", padding: 12, color: "#111", touchAction: "pan-y" }}>
          {panelBody}
        </div>
      )}
      <style>{"@keyframes fwpop{from{transform:translateX(-50%) scale(.85);opacity:0}to{transform:translateX(-50%) scale(1);opacity:1}}"}</style>
    </div>
  );
}

function Chip({ st }: { st: "peace" | "war" | "ally" }) {
  const c = st === "war" ? "#b3261e" : st === "ally" ? "#2e7d32" : "#78909c";
  return <span style={chip(c)}>{st === "war" ? "AT WAR" : st === "ally" ? "ALLY" : "PEACE"}</span>;
}

function HowTo() {
  return (
    <div style={{ marginTop: 26, background: "rgba(0,0,0,0.15)", borderRadius: 16, padding: 16, color: "#fff" }}>
      <div style={{ fontWeight: 900, fontSize: 18, marginBottom: 8 }}>How to play</div>
      <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.55, fontSize: 15 }}>
        <li><b>Plan:</b> drag from one of your islands to a neighbour (follow the dotted sea lanes) to draw an arrow. Tap the number to change how many troops go.</li>
        <li><b>GO:</b> every nation's arrows fly at the same time. Bigger army wins, but landscape matters: peaks and marshes are hard to take.</li>
        <li><b>Grow:</b> islands pay gold and grow troops each turn. Tap your island to recruit with gold. Press <b>Land</b> to see every landscape.</li>
        <li><b>Diplomacy:</b> trade routes pay both sides, gifts win friends, allies show you their plans (dashed arrows) and won't attack you.</li>
        <li><b>Betrayal:</b> attack an ally for a +50% surprise. Everyone remembers. Watch out for Saffra.</li>
        <li><b>Win:</b> hold {Math.round(WIN_SHARE * 100)}% of the islands, or be the last flag flying.</li>
      </ul>
      <div style={{ fontSize: 12.5, opacity: 0.8, marginTop: 8 }}>
        Personalities: {NATION_DEFS.map((n) => `${n.name} (${n.personality})`).join(", ")}. Treachery is real: {Object.entries(TRAITS).filter(([, t]) => t.treachery > 0.6).length} of them will smile and stab.
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------- online

function JoinBox({ onJoin }: { onJoin: (code: string) => void }) {
  const [code, setCode] = useState("");
  const ok = code.trim().length >= 4;
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (ok) onJoin(code.trim().toUpperCase()); }} style={{ display: "flex", gap: 6 }}>
      <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8))} placeholder="Room code" style={{ ...input, width: 120, letterSpacing: "0.12em" }} />
      <button type="submit" disabled={!ok} style={{ ...btn("rgba(255,255,255,0.2)", "#fff"), opacity: ok ? 1 : 0.5 }}>Join</button>
    </form>
  );
}

/** Who has pressed Ready, and the hurry clock once half the room has. */
function ReadyStrip({ room, s, top }: { room: Room; s: GameState; top: number }) {
  const [, setT] = useState(0);
  useEffect(() => {
    const h = window.setInterval(() => setT((t) => t + 1), 500);
    return () => window.clearInterval(h);
  }, []);
  const need = room.waitingOn();
  if (!need.length) return null;
  const deadline = room.lobby?.deadline ?? null;
  const left = deadline ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000)) : null;
  const ready = need.filter((n) => room.isReady(n)).length;
  return (
    <div style={{ position: "absolute", top, left: "50%", transform: "translateX(-50%)", display: "flex", gap: 6, alignItems: "center", background: "rgba(0,0,0,0.45)", padding: "5px 10px", borderRadius: 999, fontSize: 12.5, fontWeight: 700, whiteSpace: "nowrap", pointerEvents: "none", maxWidth: "96%", overflow: "hidden" }}>
      {need.map((n) => {
        const seat = room.seatOf(n);
        const r = room.isReady(n);
        return (
          <span key={n} style={{ display: "flex", alignItems: "center", gap: 4, opacity: r ? 1 : 0.6 }}>
            <FlagIcon kind={s.nations[n].flag} color={s.nations[n].color} w={18} h={12} />
            {(seat?.name ?? s.nations[n].name).slice(0, 10)}{r ? " ✓" : ""}
          </span>
        );
      })}
      <span style={{ opacity: 0.85 }}>· {ready}/{need.length} ready{left !== null ? ` · goes in ${left}s` : ""}</span>
    </div>
  );
}

function OnlineLobby({ room, name, setName, onLeave }: { room: Room; name: string; setName: (n: string) => void; onLeave: () => void }) {
  const [copied, setCopied] = useState(false);
  const L = room.lobby;
  const code = new URL(window.location.href).searchParams.get("room") ?? "";
  const link = (() => {
    const u = new URL(window.location.href);
    u.search = "";
    u.searchParams.set("room", code);
    const net = new URL(window.location.href).searchParams.get("net");
    if (net) u.searchParams.set("net", net);
    return u.toString();
  })();
  const share = async () => {
    try {
      if (navigator.share && window.innerWidth < 900) await navigator.share({ title: "Flag War", text: "Join my Flag War", url: link });
      else {
        await navigator.clipboard.writeText(link);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      }
    } catch {
      /* cancelled */
    }
  };
  const host = room.isHost();
  const mine = room.myNation();
  const here = [...room.seen.entries()].filter(([id]) => room.live(id));
  return (
    <div style={{ minHeight: "100dvh", background: "#3d7fc6", color: "#fff", fontFamily: "system-ui, sans-serif", overflowY: "auto" }}>
      <div style={{ maxWidth: 760, margin: "0 auto", padding: "20px 16px 40px" }}>
        <button onClick={onLeave} style={{ background: "none", border: "none", color: "#fff", opacity: 0.85, fontWeight: 600, fontSize: 16, cursor: "pointer", padding: 0 }}>← Leave the room</button>
        <h1 style={{ fontSize: "clamp(34px, 8vw, 60px)", fontWeight: 900, letterSpacing: "-0.02em", margin: "14px 0 4px", textShadow: "0 4px 0 rgba(0,0,0,0.2)" }}>FLAG WAR · ONLINE</h1>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", margin: "8px 0 4px" }}>
          <div style={{ background: "#fff", color: "#11296e", borderRadius: 12, padding: "8px 14px", fontWeight: 900, fontSize: 26, letterSpacing: "0.18em" }}>{code}</div>
          <button onClick={() => void share()} style={btn("#ffd23f", "#111")}>{copied ? "Link copied ✓" : "Invite friends"}</button>
        </div>
        <div style={{ fontSize: 14, opacity: 0.85 }}>Send the link, or tell them the code. Anybody who opens it joins this room.</div>

        {!L || L.started ? (
          <div style={{ marginTop: 28, fontSize: 18, fontWeight: 700 }}>{L ? "The war has started. Joining…" : "Looking for the room…"}</div>
        ) : (
          <>
            <h2 style={h2}>Your name</h2>
            <input value={name} onChange={(e) => setName(e.target.value.slice(0, 24))} placeholder="Your name" style={input} />

            <h2 style={h2}>Pick your flag {mine !== null ? "" : "(or just watch)"}</h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 10 }}>
              {NATION_DEFS.map((n, i) => {
                const seat = L.seats.find((x) => x.nation === i);
                const me = seat?.id === room.id;
                const taken = seat && !me;
                return (
                  <button key={n.name} disabled={!!taken} onClick={() => room.sit(me ? null : i)} style={{
                    display: "flex", gap: 12, alignItems: "center", padding: 12, borderRadius: 14, cursor: taken ? "default" : "pointer", textAlign: "left",
                    background: me ? "#fff" : taken ? "rgba(255,255,255,0.32)" : "rgba(255,255,255,0.14)", color: me ? "#111" : "#fff",
                    border: me ? `3px solid ${n.color}` : "3px solid transparent",
                  }}>
                    <FlagIcon kind={n.flag} color={n.color} w={54} h={36} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 800, fontSize: 17 }}>{n.name}</div>
                      <div style={{ fontSize: 13, opacity: 0.85 }}>{seat ? `👤 ${seat.name}${me ? " (you, tap to stand up)" : ""}` : "Computer"}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            <h2 style={h2}>Map</h2>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {(["small", "medium", "large"] as const).map((z) => (
                <button key={z} disabled={!host} onClick={() => room.setSize(z)} style={{ ...btn(L.size === z ? "#fff" : "rgba(255,255,255,0.14)", L.size === z ? "#111" : "#fff"), cursor: host ? "pointer" : "default" }}>
                  {z === "small" ? "Small, 18 islands" : z === "medium" ? "Medium, 26 islands" : "Large, 34 islands"}
                </button>
              ))}
            </div>

            <h2 style={h2}>Here now</h2>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {here.map(([id, p]) => (
                <span key={id} style={{ background: "rgba(255,255,255,0.18)", borderRadius: 999, padding: "6px 12px", fontWeight: 700, fontSize: 14 }}>
                  {id === room.id ? `${name || p.name} (you)` : p.name}{id === L.host ? " · host" : ""}
                </span>
              ))}
            </div>

            <div style={{ marginTop: 26 }}>
              {host ? (
                <button disabled={!L.seats.length} onClick={() => room.start()} style={{ ...btn("#ffd23f", "#111", true), opacity: L.seats.length ? 1 : 0.5 }}>
                  {L.seats.length ? `Start the war, ${L.seats.length} ${L.seats.length === 1 ? "person" : "people"} + ${6 - L.seats.length} computer ▶` : "Pick a flag to start"}
                </button>
              ) : (
                <div style={{ fontSize: 17, fontWeight: 700 }}>Waiting for {room.seen.get(L.host)?.name ?? "the host"} to start the war…</div>
              )}
            </div>
            <HowTo />
          </>
        )}
      </div>
    </div>
  );
}

const input: React.CSSProperties = { background: "#fff", color: "#111", border: "none", borderRadius: 12, padding: "11px 14px", fontWeight: 700, fontSize: 15, minWidth: 0 };

const h2: React.CSSProperties = { fontSize: 15, fontWeight: 900, letterSpacing: "0.12em", textTransform: "uppercase", margin: "22px 0 10px", opacity: 0.9 };

function btn(bg: string, fg: string, big = false): React.CSSProperties {
  return { background: bg, color: fg, border: "none", borderRadius: 12, padding: big ? "14px 22px" : "10px 14px", fontWeight: 800, fontSize: big ? 18 : 14, cursor: "pointer" };
}
function small(bg: string, fg: string, disabled = false): React.CSSProperties {
  return { background: bg, color: fg, border: "none", borderRadius: 9, padding: "7px 11px", fontWeight: 700, fontSize: 13, cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.45 : 1 };
}
function tab(on: boolean): React.CSSProperties {
  return { flex: 1, background: on ? "#11296e" : "#fff", color: on ? "#fff" : "#11296e", border: "none", borderRadius: 10, padding: "9px 10px", fontWeight: 800, fontSize: 13.5, cursor: "pointer" };
}
function chip(bg: string): React.CSSProperties {
  return { background: bg, color: "#fff", fontSize: 10, fontWeight: 900, padding: "2px 6px", borderRadius: 6, letterSpacing: "0.06em" };
}

