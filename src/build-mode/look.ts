/**
 * What Vibey can see of the page you were on (Jack, Dec 22 2026: "maybe
 * even screenshot our page ... just so it has context of where we're at").
 *
 * Three things go with an ask, all taken in the browser:
 * - the spot (src/lib/vibeSpot.ts): the world's own words for where you are;
 * - the words on screen: a victory card, a menu, a HUD line, read from the
 *   DOM (that is how "VICTORY, The Metal Mechanic is scrap!" reaches the
 *   agent, since it is HTML over the game, not in its canvas);
 * - a picture: the biggest canvas on the page, read inside an animation frame
 *   so a WebGL world's last frame is still in its buffer, shrunk to a JPEG.
 *
 * Nothing here is sent anywhere by itself; the panel shows it and sends it.
 */

import { readSpot } from "@/lib/vibeSpot";

/** Anything of Ask Vibey's own, which must not be read back to it. */
const OURS = '[aria-label="Build mode"], [data-vibey-ui]';

/** The visible words on the page, outside the panel, deduplicated, at most `max` characters. */
export function screenText(max = 600): string {
  if (typeof document === "undefined") return "";
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const seen = new Set<string>();
  const out: string[] = [];
  let len = 0;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode(n) {
      const el = n.parentElement;
      if (!el || !n.nodeValue || !n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
      if (el.closest(`${OURS}, script, style, noscript, template, [aria-hidden="true"]`)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const styleOk = new Map<Element, boolean>();
  const visible = (el: Element): boolean => {
    const hit = styleOk.get(el);
    if (hit !== undefined) return hit;
    const r = el.getBoundingClientRect();
    let ok = r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < vh && r.left < vw;
    if (ok) {
      const cs = getComputedStyle(el);
      ok = cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0.05;
    }
    styleOk.set(el, ok);
    return ok;
  };
  for (let n = walker.nextNode(); n && len < max; n = walker.nextNode()) {
    const el = n.parentElement!;
    if (!visible(el)) continue;
    const t = n.nodeValue!.replace(/\s+/g, " ").trim();
    if (t.length < 2 || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
    len += t.length + 3;
  }
  return out.join(" | ").slice(0, max);
}

/** The biggest canvas that is actually on screen, outside the panel. */
function mainCanvas(): HTMLCanvasElement | null {
  let best: HTMLCanvasElement | null = null;
  let bestArea = 0;
  for (const c of Array.from(document.querySelectorAll("canvas"))) {
    if (c.closest(OURS)) continue;
    const r = c.getBoundingClientRect();
    const w = Math.min(r.right, window.innerWidth) - Math.max(r.left, 0);
    const h = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0);
    const area = w > 0 && h > 0 ? w * h : 0;
    if (area > bestArea && c.width > 32 && c.height > 32) {
      best = c;
      bestArea = area;
    }
  }
  // A thumbnail-sized canvas is a widget, not the world.
  return bestArea > 160 * 120 ? best : null;
}

/** True when the picture is one flat colour (an unreadable WebGL buffer reads back blank). */
function flat(ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
  const d = ctx.getImageData(0, 0, w, h).data;
  const step = Math.max(4, Math.floor(d.length / 4 / 400)) * 4;
  let lo = 255 * 3;
  let hi = 0;
  for (let i = 0; i < d.length; i += step) {
    const v = d[i] + d[i + 1] + d[i + 2];
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return hi - lo < 12;
}

/**
 * A JPEG data URL of the world, long edge at most `edge`, or null when there
 * is no canvas, it is tainted, or it reads back blank.
 */
export function grabScreen(edge = 1024): Promise<string | null> {
  if (typeof document === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const take = () => {
      try {
        const src = mainCanvas();
        if (!src) return resolve(null);
        const k = Math.min(1, edge / Math.max(src.width, src.height));
        const w = Math.max(1, Math.round(src.width * k));
        const h = Math.max(1, Math.round(src.height * k));
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const ctx = c.getContext("2d");
        if (!ctx) return resolve(null);
        ctx.drawImage(src, 0, 0, w, h);
        if (flat(ctx, w, h)) return resolve(null);
        resolve(c.toDataURL("image/jpeg", 0.8));
      } catch {
        resolve(null);
      }
    };
    // Registered now, it runs after the world's own callback for the next
    // frame, while a WebGL canvas still holds what it just drew. A page that
    // is not animating gets a timer instead.
    let done = false;
    const once = () => {
      if (done) return;
      done = true;
      take();
    };
    requestAnimationFrame(once);
    window.setTimeout(once, 600);
  });
}

export interface Where {
  /** The world's own words for where you are, or "". */
  spot: string;
  /** Words visible on the page, or "". */
  screen: string;
}

export const lookAround = (): Where => ({ spot: readSpot(), screen: screenText() });

/**
 * The route the server stores and the agent reads, with where you are added
 * after the world's brackets: "/vibequest (VibeQuest; code: src/vibequest)
 * | at: Metal Mechanics · phase 2 | on screen: VICTORY | Score: 900". The
 * workflow reads the world's name from the first brackets, so this keeps it.
 */
export function routeWithSpot(route: string, w: Where): string {
  let r = route;
  if (w.spot) r += ` | at: ${w.spot}`;
  if (w.screen) r += ` | on screen: ${w.screen}`;
  return r.slice(0, 1000);
}
