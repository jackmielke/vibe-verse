/**
 * FLAG WAR — drawing.
 *
 * Flat colours, no detail, like the films: blue sea, coloured islands, a
 * thick band of the owner's colour round each coast, a flag and a number.
 * Everything is drawn in screen space through `View.p()`, so on a tall phone
 * the whole map turns ninety degrees while the text stays upright.
 */
import { LANDS, NATIVE_COLOR, NATIVE_DARK, drawFlag } from "./data";
import type { GameState, Holding, Order } from "./game";
import { MAP_H, MAP_W, type Island } from "./map";

export const SEA = "#3d7fc6";

export class View {
  k = 1;
  ox = 0;
  oy = 0;
  rot = false;
  w = 0;
  h = 0;
  fit(w: number, h: number, padTop: number, padBottom: number) {
    this.w = w;
    this.h = h;
    const avH = Math.max(100, h - padTop - padBottom);
    this.rot = avH > w * 1.15;
    const mw = this.rot ? MAP_H : MAP_W;
    const mh = this.rot ? MAP_W : MAP_H;
    this.k = Math.min((w - 16) / mw, (avH - 8) / mh);
    this.ox = (w - mw * this.k) / 2;
    this.oy = padTop + (avH - mh * this.k) / 2;
  }
  p(x: number, y: number): [number, number] {
    return this.rot ? [this.ox + (MAP_H - y) * this.k, this.oy + x * this.k] : [this.ox + x * this.k, this.oy + y * this.k];
  }
  inv(sx: number, sy: number): [number, number] {
    const a = (sx - this.ox) / this.k;
    const b = (sy - this.oy) / this.k;
    return this.rot ? [b, MAP_H - a] : [a, b];
  }
}

export const nationColor = (s: GameState, owner: number) => (owner < 0 ? NATIVE_COLOR : s.nations[owner].color);
export const nationDark = (s: GameState, owner: number) => (owner < 0 ? NATIVE_DARK : s.nations[owner].dark);

function islandPath(ctx: CanvasRenderingContext2D, v: View, isl: Island) {
  const pts = isl.pts.map(([x, y]) => v.p(x, y));
  ctx.beginPath();
  const n = pts.length;
  const mid = (i: number): [number, number] => {
    const a = pts[i % n];
    const b = pts[(i + 1) % n];
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  };
  const m0 = mid(0);
  ctx.moveTo(m0[0], m0[1]);
  for (let i = 1; i <= n; i++) {
    const c = pts[i % n];
    const m = mid(i);
    ctx.quadraticCurveTo(c[0], c[1], m[0], m[1]);
  }
  ctx.closePath();
}

/** A plan arrow's centreline: a gentle curve that always bends to its left. */
export function arrowCurve(v: View, a: Island, b: Island): [number, number][] {
  const [x0, y0] = v.p(a.x, a.y);
  const [x1, y1] = v.p(b.x, b.y);
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const cx = (x0 + x1) / 2 - (dy / len) * len * 0.2;
  const cy = (y0 + y1) / 2 + (dx / len) * len * 0.2;
  const out: [number, number][] = [];
  const ra = a.r * v.k * 0.3;
  const rb = b.r * v.k * 0.55 + 6;
  for (let i = 0; i <= 32; i++) {
    const t = i / 32;
    const x = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * cx + t * t * x1;
    const y = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * cy + t * t * y1;
    if (Math.hypot(x - x0, y - y0) < ra) continue;
    if (Math.hypot(x - x1, y - y1) < rb) break;
    out.push([x, y]);
  }
  if (out.length < 2) out.splice(0, out.length, [x0, y0], [x1, y1]);
  return out;
}

export function pointAlong(pts: [number, number][], t: number): [number, number] {
  const seg: number[] = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    seg.push(d);
    total += d;
  }
  let want = Math.max(0, Math.min(1, t)) * total;
  for (let i = 0; i < seg.length; i++) {
    if (want <= seg[i]) {
      const f = seg[i] ? want / seg[i] : 0;
      return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f];
    }
    want -= seg[i];
  }
  return pts[pts.length - 1];
}

export interface ArrowStyle {
  color: string;
  dark: string;
  n?: number;
  /** 0..1 how much of the arrow is drawn (draw-in animation) */
  grow?: number;
  ghost?: boolean;
  selected?: boolean;
  betray?: boolean;
}

export function drawArrow(ctx: CanvasRenderingContext2D, pts: [number, number][], st: ArrowStyle, k: number): [number, number] {
  const grow = st.grow ?? 1;
  let line = pts;
  if (grow < 1) {
    const end = pointAlong(pts, grow);
    const idx = Math.max(1, Math.floor((pts.length - 1) * grow));
    line = [...pts.slice(0, idx), end];
  }
  const w = Math.max(5, Math.min(15, 4 + Math.sqrt(st.n ?? 4) * 1.8)) * Math.max(0.6, Math.min(1.25, k * 1.6));
  const tip = line[line.length - 1];
  const prev = line[Math.max(0, line.length - 3)];
  const ang = Math.atan2(tip[1] - prev[1], tip[0] - prev[0]);
  const head = w * 1.9;
  ctx.save();
  ctx.globalAlpha = st.ghost ? 0.55 : 1;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const body = () => {
    ctx.beginPath();
    ctx.moveTo(line[0][0], line[0][1]);
    for (const p of line.slice(1, -1)) ctx.lineTo(p[0], p[1]);
    // stop the body under the head
    ctx.lineTo(tip[0] - Math.cos(ang) * head * 0.6, tip[1] - Math.sin(ang) * head * 0.6);
  };
  const headPath = () => {
    ctx.beginPath();
    ctx.moveTo(tip[0] + Math.cos(ang) * head * 0.5, tip[1] + Math.sin(ang) * head * 0.5);
    ctx.lineTo(tip[0] + Math.cos(ang + 2.4) * head, tip[1] + Math.sin(ang + 2.4) * head);
    ctx.lineTo(tip[0] + Math.cos(ang - 2.4) * head, tip[1] + Math.sin(ang - 2.4) * head);
    ctx.closePath();
  };
  if (st.selected) {
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = w + 12;
    body();
    ctx.stroke();
  }
  ctx.strokeStyle = st.dark;
  ctx.lineWidth = w + 5;
  if (st.ghost) ctx.setLineDash([w * 1.2, w * 0.8]);
  body();
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = st.color;
  ctx.lineWidth = w;
  if (st.ghost) ctx.setLineDash([w * 1.2, w * 0.8]);
  body();
  ctx.stroke();
  ctx.setLineDash([]);
  headPath();
  ctx.fillStyle = st.color;
  ctx.fill();
  ctx.strokeStyle = st.dark;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
  // label
  const mid = pointAlong(pts, 0.45);
  if (st.n !== undefined && grow > 0.5) {
    ctx.save();
    ctx.globalAlpha = st.ghost ? 0.7 : 1;
    const r = 11 * Math.max(0.85, Math.min(1.2, k * 1.6));
    ctx.beginPath();
    ctx.arc(mid[0], mid[1], r, 0, Math.PI * 2);
    ctx.fillStyle = st.betray ? "#111" : "#fff";
    ctx.fill();
    ctx.strokeStyle = st.dark;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = st.betray ? "#ff5a5a" : st.dark;
    ctx.font = `800 ${Math.round(r * 1.05)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(st.n), mid[0], mid[1] + 0.5);
    ctx.restore();
  }
  return mid;
}

export interface SceneUi {
  hold: Holding[];
  selected: number | null;
  dropTargets: Set<number>;
  hover: number | null;
  landView: boolean;
  time: number;
  /** islands flashing after a battle, 0..1 */
  bursts: Map<number, { t: number; color: string }>;
}

export function drawSea(ctx: CanvasRenderingContext2D, v: View, s: GameState) {
  ctx.fillStyle = SEA;
  ctx.fillRect(0, 0, v.w, v.h);
  // sea lanes
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = Math.max(1.5, 2.5 * v.k);
  ctx.setLineDash([6, 7]);
  for (const a of s.islands) for (const b of a.links) {
    if (b < a.id) continue;
    const [x0, y0] = v.p(a.x, a.y);
    const [x1, y1] = v.p(s.islands[b].x, s.islands[b].y);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawIslands(ctx: CanvasRenderingContext2D, v: View, s: GameState, ui: SceneUi) {
  const k = v.k;
  // shallows
  for (const isl of s.islands) {
    islandPath(ctx, v, isl);
    ctx.strokeStyle = "rgba(255,255,255,0.2)";
    ctx.lineWidth = 16 * k + 4;
    ctx.stroke();
  }
  for (const isl of s.islands) {
    const h = ui.hold[isl.id];
    const land = LANDS[isl.land];
    islandPath(ctx, v, isl);
    ctx.fillStyle = land.color;
    ctx.fill();
    if (!ui.landView) {
      ctx.save();
      islandPath(ctx, v, isl);
      ctx.clip();
      // owner wash + thick coastal band
      ctx.globalAlpha = h.owner < 0 ? 0.15 : 0.32;
      ctx.fillStyle = nationColor(s, h.owner);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = nationColor(s, h.owner);
      ctx.lineWidth = (h.owner < 0 ? 10 : 30) * k + 2;
      ctx.stroke();
      ctx.restore();
    }
    islandPath(ctx, v, isl);
    ctx.strokeStyle = "rgba(0,0,0,0.25)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const burst = ui.bursts.get(isl.id);
    if (burst) {
      const [cx, cy] = v.p(isl.x, isl.y);
      ctx.save();
      ctx.globalAlpha = 1 - burst.t;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(cx, cy, isl.r * k * (0.5 + burst.t * 1.2), 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = burst.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, isl.r * k * (0.3 + burst.t * 0.9), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (ui.dropTargets.has(isl.id)) {
      ctx.save();
      islandPath(ctx, v, isl);
      ctx.setLineDash([8, 6]);
      ctx.lineDashOffset = -ui.time * 30;
      ctx.strokeStyle = ui.hover === isl.id ? "#ffffff" : "rgba(255,255,255,0.75)";
      ctx.lineWidth = ui.hover === isl.id ? 4 : 2.5;
      ctx.stroke();
      ctx.restore();
    }
    if (ui.selected === isl.id) {
      islandPath(ctx, v, isl);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 4;
      ctx.stroke();
    }
  }
}

export function drawBadges(ctx: CanvasRenderingContext2D, v: View, s: GameState, ui: SceneUi) {
  const k = v.k;
  const sc = Math.max(0.72, Math.min(1.25, k * 1.7));
  for (const isl of s.islands) {
    const h = ui.hold[isl.id];
    const [cx, cy] = v.p(isl.x, isl.y);
    if (ui.landView) {
      ctx.save();
      ctx.font = `700 ${Math.round(11 * sc)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(0,0,0,0.7)";
      ctx.fillText(LANDS[isl.land].name, cx, cy - 2);
      ctx.font = `600 ${Math.round(9.5 * sc)}px system-ui, sans-serif`;
      ctx.fillText(LANDS[isl.land].note, cx, cy + 11 * sc);
      ctx.restore();
      continue;
    }
    const fw = 26 * sc;
    const fh = 17 * sc;
    // pole + flag
    ctx.fillStyle = "#2b2b2b";
    ctx.fillRect(cx - fw / 2 - 2 * sc, cy - fh - 14 * sc, 2 * sc, fh + 6 * sc);
    drawFlag(ctx, h.owner < 0 ? "native" : s.nations[h.owner].flag, nationColor(s, h.owner), cx - fw / 2, cy - fh - 14 * sc, fw, fh);
    // troop pill
    const label = String(h.troops);
    ctx.font = `800 ${Math.round(13 * sc)}px system-ui, sans-serif`;
    const tw = Math.max(22 * sc, ctx.measureText(label).width + 12 * sc);
    const ph = 18 * sc;
    ctx.beginPath();
    ctx.roundRect(cx - tw / 2, cy - 4 * sc, tw, ph, ph / 2);
    ctx.fillStyle = nationDark(s, h.owner);
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, cx, cy - 4 * sc + ph / 2 + 0.5);
    // name
    ctx.font = `600 ${Math.round(9.5 * sc)}px system-ui, sans-serif`;
    ctx.textBaseline = "top";
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillText(isl.name, cx, cy + ph - 1 * sc);
    ctx.textBaseline = "alphabetic";
  }
}

export function drawOrders(
  ctx: CanvasRenderingContext2D,
  v: View,
  s: GameState,
  orders: Order[],
  opts: { ghost?: boolean; grow?: number; selected?: Order | null; labels?: Map<Order, [number, number]>; noLabel?: boolean },
) {
  for (const o of orders) {
    const pts = arrowCurve(v, s.islands[o.from], s.islands[o.to]);
    const mid = drawArrow(ctx, pts, {
      color: s.nations[o.nation].color,
      dark: s.nations[o.nation].dark,
      n: opts.noLabel ? undefined : o.n,
      grow: opts.grow,
      ghost: opts.ghost,
      selected: opts.selected === o,
      betray: o.betray,
    }, v.k);
    opts.labels?.set(o, mid);
  }
}
