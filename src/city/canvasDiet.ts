/**
 * Canvas diet: give phones their memory back from the city's painted canvases.
 *
 * Vibe City paints hundreds of signs, posters and screens onto 2D canvases
 * and hands them to three as CanvasTextures. three uploads each one to the GPU
 * and then keeps the canvas, so its full backing store (a 1024 x 1024 canvas
 * is 4 MB) stays in the page's memory for good. By Dec 4 2026 that was about
 * 420 MB of canvas on an emulated iPhone, on top of a 350 MB JS heap, and iOS
 * answers a page that big by killing the tab and reloading it: the city flies
 * for ten seconds and starts over, and Enter "bounces you back" to the picker.
 *
 * Most of those canvases are painted once. So on a phone, once a canvas
 * texture has not been repainted for a while, the canvas is shrunk in place
 * to at most MAX_SIDE px and its context is scaled to match, so code that
 * paints it again later still draws the same picture, just smaller. One that
 * is already on the GPU keeps its sharper copy there until it is repainted;
 * one that is not (most of the city is out of view) uploads the small one.
 *
 * `node scripts/city-memory.mjs` reports the before and after.
 */
import * as THREE from "three";
import { capOn, shrinkCanvas } from "./phoneCanvas";

const MAX_SIDE = 384;
/** A texture repainted within this long is a live screen and is left alone. */
const STILL_MS = 15000;

interface Seen {
  version: number;
  since: number;
}

export function createCanvasDiet(scene: THREE.Scene) {
  const seen = new WeakMap<THREE.Texture, Seen>();
  const done = new WeakSet<HTMLCanvasElement>();
  let shrunk = 0;
  let savedBytes = 0;

  const shrink = (canvas: HTMLCanvasElement) => {
    const w = canvas.width;
    const h = canvas.height;
    const s = MAX_SIDE / Math.max(w, h);
    if (s >= 1) return;
    const nw = Math.max(1, Math.round(w * s));
    const nh = Math.max(1, Math.round(h * s));
    const copy = document.createElement("canvas");
    copy.width = nw;
    copy.height = nh;
    const cctx = copy.getContext("2d");
    if (!cctx) return;
    cctx.drawImage(canvas, 0, 0, nw, nh);
    const ctx = canvas.getContext("2d");
    if (!ctx) return; // a WebGL canvas, or one we cannot paint: leave it
    canvas.width = nw; // frees the big backing store
    canvas.height = nh;
    ctx.drawImage(copy, 0, 0);
    // Later paints in the old coordinates land in the same place.
    ctx.setTransform(nw / w, 0, 0, nh / h, 0, 0);
    copy.width = copy.height = 0;
    shrunk++;
    savedBytes += (w * h - nw * nh) * 4;
  };

  const visit = (t: unknown, now: number) => {
    const tex = t as THREE.Texture;
    if (!tex || !tex.isTexture) return;
    const img = tex.image as HTMLCanvasElement | undefined;
    if (!img || typeof HTMLCanvasElement === "undefined" || !(img instanceof HTMLCanvasElement)) return;
    if (done.has(img)) return;
    if (Math.max(img.width, img.height) <= MAX_SIDE) return;
    const s = seen.get(tex);
    if (!s || s.version !== tex.version) {
      seen.set(tex, { version: tex.version, since: now });
      return;
    }
    if (now - s.since < STILL_MS) return;
    done.add(img);
    try {
      // With the phone canvas cap on (phoneCanvas.ts), the canvas is already
      // disguised at 512 px and keeps reporting its old size; take it on down.
      if (capOn()) {
        const saved = shrinkCanvas(img, MAX_SIDE);
        if (saved > 0) {
          shrunk++;
          savedBytes += saved;
        }
      } else shrink(img);
    } catch {
      /* a tainted or odd canvas: keep it as it is */
    }
  };

  let last = 0;
  const startedAt = performance.now();
  return {
    /** Call once a frame; it only walks the scene every few seconds. */
    update(now: number) {
      // Every 3 s for the first two minutes while the world streams in, then every 20 s.
      const every = now - startedAt < 120000 ? 3000 : 20000;
      if (now - last < every) return;
      last = now;
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
        for (const mat of mats) {
          const rec = mat as unknown as Record<string, unknown>;
          for (const v of Object.values(rec)) visit(v, now);
          const u = (mat as THREE.ShaderMaterial).uniforms;
          if (u) for (const k in u) visit(u[k]?.value, now);
        }
      });
    },
    stats: () => ({ shrunk, savedMB: +(savedBytes / 1048576).toFixed(1) }),
  };
}
