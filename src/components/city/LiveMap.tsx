/**
 * The live map: a GPS minimap in the corner and a full map (M, or tap the
 * minimap) showing everybody in Vibe City right now, so friends can find
 * each other. Pure rules are in `src/city/liveMap/layout.ts`, the painted
 * base layer in `basemap.ts`.
 *
 * It sends nothing. Every position on it is a ghost the multiplayer layer
 * is already drawing from the position broadcast it already receives
 * (`mp.mapPeers()`), so the map costs the Realtime budget nothing.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { paintBaseMap, type BaseMap, type MapBox } from "@/city/liveMap/basemap";
import {
  MINI_RANGE, clampView, colorFor, compass, distanceLabel, fromView, headingRot, initials,
  layerOf, pinToRim, shortName, toView, whereLabel, type Place, type View,
} from "@/city/liveMap/layout";
import { characterFace } from "@/lib/characterFaces";
import { useActiveCharacter } from "@/hooks/use-active-character";

/** A player's face in the list: their character's photo, ringed in their map colour. */
function PeerFace({ char, color, size = 28 }: { char?: string | null; color: string; size?: number }) {
  const src = characterFace(char);
  return (
    <span
      className="relative shrink-0 overflow-hidden rounded-full bg-white/10"
      style={{ width: size, height: size, boxShadow: `0 0 0 2px ${color}` }}
    >
      {src ? (
        <img src={src} alt="" className="h-full w-full scale-[1.18] object-contain" loading="lazy" aria-hidden />
      ) : (
        <span className="absolute inset-[30%] rounded-full" style={{ background: color }} />
      )}
    </span>
  );
}

/** A place worth pinning with an icon (the flying car): drawn on both maps, tap to go. */
export interface MapPin { key: string; icon: string; label: string; x: number; z: number }

/** A round badge with an emoji, ringed in cyan. */
function drawPin(ctx: CanvasRenderingContext2D, pin: MapPin, x: number, y: number, r: number, label: boolean, dim = false) {
  ctx.save();
  ctx.globalAlpha = dim ? 0.85 : 1;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(8,14,26,0.92)";
  ctx.fill();
  ctx.lineWidth = Math.max(2, r * 0.22);
  ctx.strokeStyle = "#4de8ff";
  ctx.stroke();
  ctx.font = `${Math.round(r * 1.15)}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(pin.icon, x, y + r * 0.08);
  if (label) {
    ctx.font = "700 12px system-ui, sans-serif";
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(6,10,20,0.85)";
    ctx.strokeText(pin.label, x, y + r + 10);
    ctx.fillStyle = "#7ff0ff";
    ctx.fillText(pin.label, x, y + r + 10);
  }
  ctx.restore();
}

export interface MapPeer { id: string; name: string; x: number; y: number; z: number; mount: string | null; char?: string }
export interface LiveMapFeed {
  /** You, plus the camera's forward on the ground (for the GPS heading). */
  me(): { x: number; y: number; z: number; fx: number; fz: number } | null;
  peers(): MapPeer[];
  places(): Place[];
  boxes(): readonly MapBox[];
  /** Drop the player beside a friend. */
  goTo(id: string): { ok: boolean; reason?: string };
  /** Pinned places, and going to one. */
  pins?(): MapPin[];
  goPin?(key: string): { ok: boolean; reason?: string };
}

interface Props {
  feed: React.MutableRefObject<LiveMapFeed | null>;
  open: boolean;
  setOpen: (open: boolean) => void;
  online: boolean;
  isTouch: boolean;
  /** Hide the minimap (another full-screen thing owns the view) without closing anything. */
  hidden?: boolean;
}

let sharedBase: BaseMap | null = null;
function baseFor(feed: LiveMapFeed): BaseMap {
  if (!sharedBase) {
    const small = Math.min(window.innerWidth, window.innerHeight) < 700;
    sharedBase = paintBaseMap(feed.boxes(), small ? 1536 : 2048);
  }
  return sharedBase;
}

function drawBase(ctx: CanvasRenderingContext2D, base: BaseMap, v: View) {
  ctx.save();
  ctx.translate(v.w / 2, v.h / 2);
  ctx.rotate(v.rot);
  ctx.scale(v.scale / base.ppm, v.scale / base.ppm);
  ctx.translate(-(v.cx - base.x0) * base.ppm, -(v.cz - base.z0) * base.ppm);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(base.canvas, 0, 0);
  ctx.restore();
}

/** You: a white arrow pointing where the camera looks. */
function drawMe(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, size: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.72, size * 0.75);
  ctx.lineTo(0, size * 0.38);
  ctx.lineTo(-size * 0.72, size * 0.75);
  ctx.closePath();
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.shadowBlur = 4;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = Math.max(1.5, size * 0.16);
  ctx.strokeStyle = "#0b1220";
  ctx.stroke();
  ctx.restore();
}

function drawPeer(ctx: CanvasRenderingContext2D, p: MapPeer, x: number, y: number, r: number, opts: { label?: boolean; selected?: boolean; dim?: boolean }) {
  const col = colorFor(p.id);
  const layer = layerOf(p.y);
  ctx.save();
  ctx.globalAlpha = opts.dim ? 0.85 : 1;
  if (opts.selected) {
    ctx.beginPath();
    ctx.arc(x, y, r + 5, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = col;
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 4;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 2;
  ctx.strokeStyle = layer === "ground" ? "#0b1220" : "#ffffff";
  if (layer !== "ground") ctx.setLineDash([3, 2]);
  ctx.stroke();
  ctx.setLineDash([]);
  if (r >= 7) {
    ctx.fillStyle = "#0b1220";
    ctx.font = `800 ${Math.round(r * 0.95)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(initials(p.name), x, y + 0.5);
  }
  if (opts.label) {
    const text = shortName(p.name).slice(0, 18) + (layer === "sky" ? " ☁" : layer === "under" ? " ⬇" : "");
    ctx.font = "700 12px system-ui, sans-serif";
    const w = ctx.measureText(text).width + 12;
    const ly = y - r - 15;
    ctx.fillStyle = "rgba(8,12,22,0.82)";
    ctx.beginPath();
    ctx.roundRect(x - w / 2, ly - 9, w, 18, 9);
    ctx.fill();
    ctx.fillStyle = col;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, x, ly + 0.5);
  }
  ctx.restore();
}

function sizeCanvas(c: HTMLCanvasElement, w: number, h: number) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = Math.round(w * dpr), H = Math.round(h * dpr);
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  const ctx = c.getContext("2d")!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

export default function LiveMap({ feed, open, setOpen, online, isTouch, hidden }: Props) {
  const { charId: myChar } = useActiveCharacter();
  const miniRef = useRef<HTMLCanvasElement | null>(null);
  const bigRef = useRef<HTMLCanvasElement | null>(null);
  const [peerCount, setPeerCount] = useState(0);
  const [list, setList] = useState<Array<MapPeer & { d: number; dir: string; where: string }>>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [pinSel, setPinSel] = useState<MapPin | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const viewRef = useRef<View | null>(null);
  const followRef = useRef(true);
  const placesRef = useRef<Place[]>([]);
  /** The full map's draw loop reads the pick through refs, not state. */
  const selectedRef = useRef<string | null>(null);
  const selFollow = useRef(false);
  useEffect(() => { selectedRef.current = selected; }, [selected]);
  const miniSize = isTouch ? 112 : 160;

  // ---- The minimap: north turns with the camera, you in the middle.
  useEffect(() => {
    if (hidden || open) return;
    let raf = 0, last = 0, lastList = 0;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      if (document.hidden || t - last < 80) return; // ~12 fps is plenty for a corner map
      last = t;
      const f = feed.current, c = miniRef.current;
      if (!f || !c) return;
      const me = f.me();
      if (!me) return;
      const ctx = sizeCanvas(c, miniSize, miniSize);
      const R = miniSize / 2;
      const v: View = { cx: me.x, cz: me.z, scale: R / MINI_RANGE, rot: headingRot(me.fx, me.fz), w: miniSize, h: miniSize };
      ctx.clearRect(0, 0, miniSize, miniSize);
      ctx.save();
      ctx.beginPath();
      ctx.arc(R, R, R - 1, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "#123a52";
      ctx.fillRect(0, 0, miniSize, miniSize);
      drawBase(ctx, baseFor(f), v);
      // A soft vignette so the rim reads as a lens.
      const g = ctx.createRadialGradient(R, R, R * 0.6, R, R, R);
      g.addColorStop(0, "rgba(0,0,0,0)");
      g.addColorStop(1, "rgba(0,0,0,0.35)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, miniSize, miniSize);
      ctx.restore();

      const peers = f.peers();
      const rim = R - 9;
      for (const pin of f.pins?.() ?? []) {
        const [px, py] = toView(v, pin.x, pin.z);
        const at = pinToRim(px, py, R, R, R - 11);
        drawPin(ctx, pin, at.x, at.y, isTouch ? 8 : 9, false, at.pinned);
      }
      for (const p of peers) {
        const [px, py] = toView(v, p.x, p.z);
        const pin = pinToRim(px, py, R, R, rim);
        drawPeer(ctx, p, pin.x, pin.y, pin.pinned ? 5 : isTouch ? 6 : 7, { dim: pin.pinned });
      }
      drawMe(ctx, R, R, 0, isTouch ? 8 : 9);
      // North marker on the rim.
      const [nx, ny] = toView(v, me.x, me.z - 1000);
      const n = pinToRim(nx, ny, R, R, R - 9);
      ctx.fillStyle = "rgba(8,12,22,0.85)";
      ctx.beginPath();
      ctx.arc(n.x, n.y, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ff6b6b";
      ctx.font = "800 10px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("N", n.x, n.y + 0.5);
      if (t - lastList > 1000) { lastList = t; setPeerCount(peers.length); }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [feed, hidden, open, miniSize, isTouch]);

  // ---- The full map.
  useEffect(() => {
    if (!open) return;
    const f = feed.current;
    if (!f) return;
    placesRef.current = f.places();
    followRef.current = true;
    const me = f.me();
    const c = bigRef.current!;
    const r = c.getBoundingClientRect();
    viewRef.current = {
      cx: me?.x ?? 0, cz: me?.z ?? 0, scale: Math.min(r.width, r.height) / 520, rot: 0, w: r.width, h: r.height,
    };
    let raf = 0, last = 0, lastList = 0;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      if (t - last < 33) return;
      last = t;
      const c2 = bigRef.current, v0 = viewRef.current;
      if (!c2 || !v0) return;
      const box = c2.getBoundingClientRect();
      const me2 = f.me();
      const peers = f.peers();
      const selId = selectedRef.current;
      const sel = selId ? peers.find((p) => p.id === selId) : null;
      if (followRef.current && me2) { v0.cx = me2.x; v0.cz = me2.z; }
      if (sel && !followRef.current && selFollow.current) { v0.cx = sel.x; v0.cz = sel.z; }
      const v: View = { ...v0, w: box.width, h: box.height };
      viewRef.current = v;
      const ctx = sizeCanvas(c2, box.width, box.height);
      ctx.fillStyle = "#0f2f45";
      ctx.fillRect(0, 0, v.w, v.h);
      drawBase(ctx, baseFor(f), v);

      // Place names, larger ones first so they win when they collide.
      ctx.font = "600 11px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      // A pinned place carries its own label; keep the plain one off it.
      const taken: Array<[number, number, number, number]> = (f.pins?.() ?? []).map((pin) => {
        const [x, y] = toView(v, pin.x, pin.z);
        return [x - 48, y - 16, x + 48, y + 26] as [number, number, number, number];
      });
      for (const p of placesRef.current) {
        if (p.y !== undefined && layerOf(p.y) !== "ground") continue;
        const [x, y] = toView(v, p.x, p.z);
        if (x < -40 || y < -20 || x > v.w + 40 || y > v.h + 20) continue;
        const text = shortName(p.name);
        const w = ctx.measureText(text).width;
        const rect: [number, number, number, number] = [x - w / 2 - 4, y - 14, x + w / 2 + 4, y + 8];
        if (taken.some((q) => rect[0] < q[2] && rect[2] > q[0] && rect[1] < q[3] && rect[3] > q[1])) continue;
        taken.push(rect);
        ctx.fillStyle = "rgba(255,255,255,0.9)";
        ctx.beginPath();
        ctx.arc(x, y + 4, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = "rgba(6,10,20,0.75)";
        ctx.strokeText(text, x, y - 5);
        ctx.fillStyle = "#eaf2ff";
        ctx.fillText(text, x, y - 5);
      }

      for (const pin of f.pins?.() ?? []) {
        const [x, y] = toView(v, pin.x, pin.z);
        drawPin(ctx, pin, x, y, 13, true, false);
      }
      for (const p of peers) {
        const [x, y] = toView(v, p.x, p.z);
        drawPeer(ctx, p, x, y, 9, { label: true, selected: p.id === selId });
      }
      if (me2) {
        const [x, y] = toView(v, me2.x, me2.z);
        drawMe(ctx, x, y, -headingRot(me2.fx, me2.fz), 11);
      }

      if (t - lastList > 500 && me2) {
        lastList = t;
        const places = placesRef.current;
        setList(peers.map((p) => ({
          ...p,
          d: Math.hypot(p.x - me2.x, p.z - me2.z),
          dir: compass(p.x - me2.x, p.z - me2.z),
          where: whereLabel(p.x, p.y, p.z, places),
        })).sort((a, b) => a.d - b.d));
        setPeerCount(peers.length);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [open, feed]);


  // ---- Keyboard: M toggles, Escape closes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      if (e.code === "KeyM" && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (hidden && !open) return;
        setOpen(!open);
      } else if (e.key === "Escape" && open) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setOpen, hidden]);

  useEffect(() => { if (!open) { setSelected(null); setPinSel(null); setNote(null); selFollow.current = false; } }, [open]);

  // ---- Panning and zooming the full map.
  const drag = useRef<{ id: number; x: number; y: number; moved: number } | null>(null);
  const pinch = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStart = useRef<{ d: number; scale: number } | null>(null);
  const zoomBy = useCallback((k: number, px?: number, py?: number) => {
    const v = viewRef.current;
    if (!v) return;
    const ax = px ?? v.w / 2, ay = py ?? v.h / 2;
    const [wx, wz] = fromView(v, ax, ay);
    const next = clampView({ ...v, scale: v.scale * k }, 0.12, 6);
    // Keep the point under the cursor where it was.
    const [nx, nz] = fromView(next, ax, ay);
    next.cx += wx - nx; next.cz += wz - nz;
    viewRef.current = clampView(next, 0.12, 6);
    if (px !== undefined) followRef.current = false;
  }, []);

  const pickAt = (px: number, py: number) => {
    const v = viewRef.current, f = feed.current;
    if (!v || !f) return;
    for (const pin of f.pins?.() ?? []) {
      const [x, y] = toView(v, pin.x, pin.z);
      if (Math.hypot(x - px, y - py) < 20) {
        setPinSel(pin);
        setSelected(null);
        selectedRef.current = null;
        return;
      }
    }
    setPinSel(null);
    let best: string | null = null, bd = 18;
    for (const p of f.peers()) {
      const [x, y] = toView(v, p.x, p.z);
      const d = Math.hypot(x - px, y - py);
      if (d < bd) { bd = d; best = p.id; }
    }
    setSelected(best);
    selectedRef.current = best;
  };

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pinch.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current.size === 2) {
      const [a, b] = [...pinch.current.values()];
      pinchStart.current = { d: Math.hypot(a.x - b.x, a.y - b.y), scale: viewRef.current?.scale ?? 1 };
      drag.current = null;
    } else {
      drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
    }
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (pinch.current.has(e.pointerId)) pinch.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const v = viewRef.current;
    if (!v) return;
    if (pinch.current.size === 2 && pinchStart.current) {
      const [a, b] = [...pinch.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      viewRef.current = clampView({ ...v, scale: pinchStart.current.scale * (d / Math.max(1, pinchStart.current.d)) }, 0.12, 6);
      followRef.current = false;
      return;
    }
    const dr = drag.current;
    if (!dr || dr.id !== e.pointerId) return;
    const dx = e.clientX - dr.x, dy = e.clientY - dr.y;
    dr.x = e.clientX; dr.y = e.clientY;
    dr.moved += Math.abs(dx) + Math.abs(dy);
    if (dr.moved > 4) {
      followRef.current = false;
      selFollow.current = false;
      viewRef.current = clampView({ ...v, cx: v.cx - dx / v.scale, cz: v.cz - dy / v.scale }, 0.12, 6);
    }
  };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pinch.current.delete(e.pointerId);
    if (pinch.current.size < 2) pinchStart.current = null;
    const dr = drag.current;
    if (dr && dr.id === e.pointerId && dr.moved <= 4) {
      const r = e.currentTarget.getBoundingClientRect();
      pickAt(e.clientX - r.left, e.clientY - r.top);
    }
    drag.current = null;
  };

  const findPlayer = (id: string) => {
    const f = feed.current, v = viewRef.current;
    const p = f?.peers().find((q) => q.id === id);
    if (!p || !v) return;
    setSelected(id);
    selectedRef.current = id;
    followRef.current = false;
    selFollow.current = true;
    viewRef.current = { ...v, cx: p.x, cz: p.z, scale: Math.max(v.scale, 1.4) };
  };

  const goTo = (id: string) => {
    const r = feed.current?.goTo(id);
    if (!r) return;
    if (r.ok) setOpen(false);
    else setNote(r.reason ?? "Can't go there right now");
  };

  const goPin = (key: string) => {
    const r = feed.current?.goPin?.(key);
    if (!r) return;
    if (r.ok) setOpen(false);
    else setNote(r.reason ?? "Can't go there right now");
  };

  const selectedPeer = useMemo(() => list.find((p) => p.id === selected) ?? null, [list, selected]);

  return (
    <>
      {!hidden && !open && (
        <button
          type="button"
          onClick={(e) => { setOpen(true); e.currentTarget.blur(); }}
          className="absolute z-10 rounded-full p-0 border-2 border-white/70 shadow-[0_4px_18px_rgba(0,0,0,0.45)] bg-[#123a52] overflow-visible"
          style={{ width: miniSize, height: miniSize, left: isTouch ? 12 : 16, top: isTouch ? 64 : 118 }}
          title="Map (M)"
          aria-label={`Open the map, ${peerCount} other ${peerCount === 1 ? "player" : "players"} here`}
          data-testid="live-minimap"
        >
          <canvas ref={miniRef} className="block rounded-full" style={{ width: miniSize, height: miniSize }} />
          <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-white">
            {online ? `${peerCount + 1} online` : "offline"}
            {!isTouch && <span className="ml-1 text-white/50">M</span>}
          </span>
        </button>
      )}

      {open && (
        <div className="fixed inset-0 z-50 flex bg-black/60 backdrop-blur-sm" data-testid="live-map" role="dialog" aria-label="Vibe City map">
          <div className="relative m-2 md:m-6 flex-1 overflow-hidden rounded-2xl border border-white/15 bg-[#0f2f45] shadow-2xl flex flex-col md:flex-row">
            <div className="relative flex-1 min-h-0">
              <canvas
                ref={bigRef}
                className="absolute inset-0 h-full w-full touch-none cursor-grab active:cursor-grabbing"
                onPointerDown={onDown}
                onPointerMove={onMove}
                onPointerUp={onUp}
                onPointerCancel={onUp}
                onWheel={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
                }}
              />
              <div className="absolute left-3 top-3 rounded-full bg-black/70 px-3 py-1.5 text-sm font-bold text-white">
                🗺️ Vibe City
              </div>
              <div className="absolute right-3 top-3 flex flex-col gap-2">
                <button type="button" onClick={() => setOpen(false)} className="h-10 w-10 rounded-full bg-black/75 text-lg text-white hover:bg-black" aria-label="Close map">✕</button>
                <button type="button" onClick={() => zoomBy(1.4)} className="h-10 w-10 rounded-full bg-black/75 text-xl text-white hover:bg-black" aria-label="Zoom in">+</button>
                <button type="button" onClick={() => zoomBy(1 / 1.4)} className="h-10 w-10 rounded-full bg-black/75 text-xl text-white hover:bg-black" aria-label="Zoom out">−</button>
                <button
                  type="button"
                  onClick={() => { followRef.current = true; selFollow.current = false; }}
                  className="h-10 w-10 rounded-full bg-black/75 text-base text-white hover:bg-black"
                  aria-label="Center on me"
                  title="Center on me"
                >◎</button>
              </div>
              {pinSel && !selectedPeer && (
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-3 rounded-2xl bg-black/80 px-4 py-2.5 text-white shadow-xl" data-map-pin={pinSel.key}>
                  <span className="text-2xl leading-none">{pinSel.icon}</span>
                  <div className="text-sm font-bold leading-tight">{pinSel.label}</div>
                  <button type="button" onClick={() => goPin(pinSel.key)} className="rounded-full bg-cyan-300 px-3 py-1.5 text-xs font-bold text-black hover:bg-cyan-200">
                    Go there
                  </button>
                </div>
              )}
              {selectedPeer && (
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-3 rounded-2xl bg-black/80 px-4 py-2.5 text-white shadow-xl">
                  <PeerFace char={selectedPeer.char} color={colorFor(selectedPeer.id)} size={36} />
                  <div className="text-sm leading-tight">
                    <div className="font-bold">{shortName(selectedPeer.name)}</div>
                    <div className="text-white/70 text-xs">
                      {distanceLabel(selectedPeer.d)} {selectedPeer.dir}{selectedPeer.where ? `, ${selectedPeer.where}` : ""}
                    </div>
                  </div>
                  <button type="button" onClick={() => goTo(selectedPeer.id)} className="rounded-full bg-emerald-400 px-3 py-1.5 text-xs font-bold text-black hover:bg-emerald-300">
                    Go to them
                  </button>
                </div>
              )}
              {note && (
                <div className="absolute top-14 left-1/2 -translate-x-1/2 rounded-full bg-amber-300 px-3 py-1 text-xs font-semibold text-black">{note}</div>
              )}
            </div>
            <aside className="md:w-72 max-h-[38vh] md:max-h-none overflow-y-auto border-t md:border-t-0 md:border-l border-white/10 bg-black/40 p-3 text-white">
              <div className="mb-2 text-xs font-bold uppercase tracking-wider text-white/60">
                {online ? `Here now · ${list.length + 1}` : "Offline, just you"}
              </div>
              <div className="flex items-center gap-2 rounded-xl px-2 py-1.5 text-sm">
                <PeerFace char={myChar} color="#ffffff" />
                <span className="font-semibold">You</span>
              </div>
              {list.map((p) => (
                <div
                  key={p.id}
                  className={`flex items-center gap-2 rounded-xl px-2 py-1.5 text-sm ${p.id === selected ? "bg-white/15" : "hover:bg-white/10"}`}
                >
                  <button type="button" onClick={() => findPlayer(p.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                    <PeerFace char={p.char} color={colorFor(p.id)} />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{shortName(p.name)}</span>
                      <span className="block truncate text-[11px] text-white/60">
                        {distanceLabel(p.d)} {p.dir}{p.where ? `, ${p.where}` : ""}
                      </span>
                    </span>
                  </button>
                  <button type="button" onClick={() => goTo(p.id)} className="shrink-0 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-bold hover:bg-emerald-400 hover:text-black" title="Go to them">
                    Go
                  </button>
                </div>
              ))}
              {list.length === 0 && (
                <p className="mt-2 px-2 text-xs leading-relaxed text-white/60">
                  Nobody else is in Vibe City right now. Send a friend the link and they will show up here as a dot you can walk to.
                </p>
              )}
            </aside>
          </div>
        </div>
      )}
    </>
  );
}
