/**
 * Phone canvas cap: keep Vibe City's painted canvases small from the moment
 * they become textures, so a phone never holds all of them at full size.
 *
 * Why (Jack, Dec 14 2026: "still not loading Vibe City on phones", stuck on
 * the loading screen): the city paints about 1,500 signs, posters, facades
 * and screens onto 2D canvases while it builds, and by mid-December they came
 * to about 630 MB of canvas held at once, in one synchronous burst, on top of
 * a ~450 MB script heap. Safari answers that in one of two ways, both of which
 * look like a loading screen that never ends: it kills and reloads the tab
 * for memory (the bar starts over), or it hits its total canvas memory limit
 * and `getContext("2d")` returns null, so the next sign that paints throws
 * and the city build dies. `canvasDiet.ts` shrank canvases only after 15 s of
 * stillness, which is long after that peak.
 *
 * So on a phone, the first time a texture made from a canvas is flagged for
 * upload (`needsUpdate = true`, which `new CanvasTexture(c)` does) the canvas
 * is shrunk to at most CAP px, and it keeps answering to its old size:
 *
 * - `canvas.width` / `height` still report the size the code asked for, and
 *   the context is scaled to match, so code that paints it again later, in
 *   its own coordinates, draws the same picture at a lower resolution. That
 *   includes `setTransform`, `resetTransform` and `getTransform`.
 * - three, and only three, sees the real size: the renderer's entry points
 *   are wrapped (`shareRealSize`) so an upload allocates the texture the size
 *   of the pixels it is given.
 * - A canvas whose pixels are read or written directly (`getImageData`,
 *   `putImageData`) is put back to full size first and never shrunk again.
 * - Setting `width` or `height` (which clears a canvas anyway) drops the
 *   whole disguise and the canvas is an ordinary one again.
 *
 * `?canvascap=0` turns it off, `=1` turns it on anywhere. `window.__cityCanvasCap()`
 * reports what it did; `node scripts/city-memory.mjs` shows the memory.
 */
import * as THREE from "three";

/** Longest side a canvas texture keeps on a phone from the start. */
export const CAP = 384;

interface Disguise {
  lw: number; // the size the code thinks it has
  lh: number;
  sx: number; // real / logical
  sy: number;
  ctx: CanvasRenderingContext2D;
}

const P = typeof HTMLCanvasElement !== "undefined" ? HTMLCanvasElement.prototype : null;
const C2 = typeof CanvasRenderingContext2D !== "undefined" ? CanvasRenderingContext2D.prototype : null;
const W = P ? Object.getOwnPropertyDescriptor(P, "width") : undefined;
const H = P ? Object.getOwnPropertyDescriptor(P, "height") : undefined;

const disguised = new WeakMap<HTMLCanvasElement, Disguise>();
const twoD = new WeakSet<HTMLCanvasElement>();
const pinned = new WeakSet<HTMLCanvasElement>();
/** While > 0, three is uploading and disguised canvases tell the truth. */
let real = 0;
let enabled = false;
let shrunk = 0;
let savedBytes = 0;
let restored = 0;

const realW = (c: HTMLCanvasElement) => W!.get!.call(c) as number;
const realH = (c: HTMLCanvasElement) => H!.get!.call(c) as number;

const STATE = [
  "fillStyle", "strokeStyle", "lineWidth", "lineCap", "lineJoin", "miterLimit", "lineDashOffset",
  "font", "textAlign", "textBaseline", "direction", "globalAlpha", "globalCompositeOperation",
  "shadowBlur", "shadowColor", "shadowOffsetX", "shadowOffsetY", "imageSmoothingEnabled",
  "imageSmoothingQuality", "filter", "letterSpacing", "wordSpacing", "fontKerning",
] as const;

function saveState(ctx: CanvasRenderingContext2D) {
  const s: Record<string, unknown> = {};
  const r = ctx as unknown as Record<string, unknown>;
  for (const k of STATE) if (k in ctx) s[k] = r[k];
  let dash: number[] = [];
  try {
    dash = ctx.getLineDash();
  } catch {
    /* old engines */
  }
  return { s, dash };
}

function loadState(ctx: CanvasRenderingContext2D, st: ReturnType<typeof saveState>) {
  const r = ctx as unknown as Record<string, unknown>;
  for (const k in st.s) {
    try {
      r[k] = st.s[k];
    } catch {
      /* read-only in this engine */
    }
  }
  try {
    ctx.setLineDash(st.dash);
  } catch {
    /* old engines */
  }
}

/** The transform the painting code believes is current. */
function logicalTransform(ctx: CanvasRenderingContext2D, d: Disguise | undefined) {
  const m = C2!.getTransform.call(ctx);
  if (!d) return [m.a, m.b, m.c, m.d, m.e, m.f];
  return [m.a / d.sx, m.b / d.sy, m.c / d.sx, m.d / d.sy, m.e / d.sx, m.f / d.sy];
}

function setActual(ctx: CanvasRenderingContext2D, d: Disguise, t: number[]) {
  C2!.setTransform.call(ctx, t[0] * d.sx, t[1] * d.sy, t[2] * d.sx, t[3] * d.sy, t[4] * d.sx, t[5] * d.sy);
}

/** Put a disguised canvas back to its full size, as an ordinary canvas. */
function undisguise(c: HTMLCanvasElement, keepPicture: boolean) {
  const d = disguised.get(c);
  if (!d) return;
  disguised.delete(c);
  const ctx = d.ctx;
  const t = logicalTransform(ctx, d);
  const st = saveState(ctx);
  let copy: HTMLCanvasElement | null = null;
  if (keepPicture) {
    copy = document.createElement("canvas");
    W!.set!.call(copy, realW(c));
    H!.set!.call(copy, realH(c));
    copy.getContext("2d")?.drawImage(c, 0, 0);
  }
  const o = c as unknown as Record<string, unknown>;
  delete o.width;
  delete o.height;
  const x = ctx as unknown as Record<string, unknown>;
  delete x.setTransform;
  delete x.resetTransform;
  delete x.getTransform;
  delete x.getImageData;
  delete x.putImageData;
  W!.set!.call(c, d.lw);
  H!.set!.call(c, d.lh);
  if (copy) {
    ctx.drawImage(copy, 0, 0, d.lw, d.lh);
    W!.set!.call(copy, 0);
    H!.set!.call(copy, 0);
  }
  loadState(ctx, st);
  C2!.setTransform.call(ctx, t[0], t[1], t[2], t[3], t[4], t[5]);
  restored++;
}

/**
 * Shrink a 2D canvas so its longest side is at most `maxSide`, keeping its
 * picture, its logical size and its context's state. Safe to call again on
 * a canvas already shrunk (it only ever goes smaller). Returns bytes saved.
 */
export function shrinkCanvas(c: HTMLCanvasElement, maxSide: number): number {
  if (!P || !C2 || !W?.get || !W.set || !H?.get || !H.set) return 0;
  if (pinned.has(c) || !twoD.has(c)) return 0;
  const prev = disguised.get(c);
  const lw = prev?.lw ?? realW(c);
  const lh = prev?.lh ?? realH(c);
  const rw = realW(c);
  const rh = realH(c);
  if (!lw || !lh) return 0;
  const s = maxSide / Math.max(lw, lh);
  if (s >= 1) return 0;
  const nw = Math.max(1, Math.round(lw * s));
  const nh = Math.max(1, Math.round(lh * s));
  if (nw >= rw && nh >= rh) return 0;
  const ctx = c.getContext("2d") as CanvasRenderingContext2D | null;
  if (!ctx) return 0;

  const copy = document.createElement("canvas");
  W.set.call(copy, nw);
  H.set.call(copy, nh);
  const cc = copy.getContext("2d");
  if (!cc) return 0;
  cc.drawImage(c, 0, 0, rw, rh, 0, 0, nw, nh);
  const t = logicalTransform(ctx, prev);
  const st = saveState(ctx);

  W.set.call(c, nw); // frees the big backing store and resets the context
  H.set.call(c, nh);
  ctx.drawImage(copy, 0, 0);
  W.set.call(copy, 0);
  H.set.call(copy, 0);
  loadState(ctx, st);

  const d: Disguise = prev ?? { lw, lh, sx: 1, sy: 1, ctx };
  d.sx = nw / lw;
  d.sy = nh / lh;
  setActual(ctx, d, t);

  if (!prev) {
    disguised.set(c, d);
    const size = (key: "width" | "height", desc: PropertyDescriptor, logical: () => number) => ({
      configurable: true,
      get: () => (real > 0 ? desc.get!.call(c) : logical()),
      set: (v: number) => {
        undisguise(c, false); // resizing clears a canvas anyway
        desc.set!.call(c, v);
      },
    });
    Object.defineProperty(c, "width", size("width", W, () => d.lw));
    Object.defineProperty(c, "height", size("height", H, () => d.lh));
    const x = ctx as unknown as Record<string, unknown>;
    x.setTransform = function (a?: number | DOMMatrix2DInit, b?: number, cc?: number, dd?: number, e?: number, f?: number) {
      if (typeof a !== "number") {
        const m: DOMMatrix2DInit = a ?? {};
        setActual(ctx, d, [m.a ?? m.m11 ?? 1, m.b ?? m.m12 ?? 0, m.c ?? m.m21 ?? 0, m.d ?? m.m22 ?? 1, m.e ?? m.m41 ?? 0, m.f ?? m.m42 ?? 0]);
      } else {
        setActual(ctx, d, [a, b!, cc!, dd!, e!, f!]);
      }
    };
    x.resetTransform = () => setActual(ctx, d, [1, 0, 0, 1, 0, 0]);
    x.getTransform = () => new DOMMatrix(logicalTransform(ctx, d));
    x.getImageData = (...args: unknown[]) => {
      pinned.add(c);
      undisguise(c, true);
      return (C2.getImageData as (...a: unknown[]) => ImageData).apply(ctx, args);
    };
    x.putImageData = (...args: unknown[]) => {
      pinned.add(c);
      undisguise(c, true);
      return (C2.putImageData as (...a: unknown[]) => void).apply(ctx, args);
    };
  }
  const saved = (rw * rh - nw * nh) * 4;
  savedBytes += saved;
  shrunk++;
  return saved;
}

/** Whether the cap is installed on this page. */
export const capOn = () => enabled;

/** True when this canvas is shrunk by the cap or the diet. */
export const isShrunk = (c: HTMLCanvasElement) => disguised.has(c);

/**
 * Wrap a renderer's upload entry points so disguised canvases report their
 * real size to three while it works. Call once on the city's renderer.
 */
export function shareRealSize(renderer: THREE.WebGLRenderer) {
  if (!enabled) return;
  const r = renderer as unknown as Record<string, unknown>;
  for (const k of ["render", "initTexture", "compile", "compileAsync", "copyTextureToTexture"]) {
    const fn = r[k] as ((...a: unknown[]) => unknown) | undefined;
    if (typeof fn !== "function") continue;
    r[k] = function (this: unknown, ...a: unknown[]) {
      real++;
      try {
        return fn.apply(this, a);
      } finally {
        real--;
      }
    };
  }
}

/** Turns the cap on (once). Returns whether it is on. */
export function installPhoneCanvasCap(force?: boolean): boolean {
  if (enabled) return true;
  if (!P || !C2 || !W?.get || !W.set || !H?.get || !H.set || typeof window === "undefined") return false;
  const param = new URLSearchParams(window.location.search).get("canvascap");
  const phone = Math.min(window.innerWidth, window.innerHeight) < 700 && !!window.matchMedia?.("(pointer: coarse)").matches;
  if (!(force ?? (param === "1" || (param !== "0" && phone)))) return false;
  enabled = true;

  // Only canvases we have seen given a 2D context are ever touched, so a
  // canvas meant for WebGL is never claimed as 2D by asking.
  const getContext = P.getContext;
  P.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
    const ctx = (getContext as (...a: unknown[]) => RenderingContext | null).call(this, type, ...rest);
    if (ctx && type === "2d") twoD.add(this);
    return ctx;
  } as typeof P.getContext;

  const desc = Object.getOwnPropertyDescriptor(THREE.Texture.prototype, "needsUpdate");
  if (desc?.set) {
    Object.defineProperty(THREE.Texture.prototype, "needsUpdate", {
      configurable: true,
      get: desc.get,
      set(this: THREE.Texture, v: boolean) {
        if (v === true && real === 0) {
          const img = this.image as unknown;
          if (img instanceof HTMLCanvasElement && !disguised.has(img) && !this.userData?.keepSharp) {
            try {
              shrinkCanvas(img, CAP);
            } catch {
              /* an odd canvas: leave it */
            }
          }
        }
        desc.set!.call(this, v);
      },
    });
  }
  (window as unknown as Record<string, unknown>).__cityCanvasCap = () => ({
    on: enabled,
    cap: CAP,
    shrunk,
    restored,
    savedMB: +(savedBytes / 1048576).toFixed(1),
  });
  return true;
}
