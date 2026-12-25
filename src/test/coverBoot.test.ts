import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { clockCover } from "@/city/sfClock";

/**
 * index.html picks Vibe City's cover before any module has loaded, with its
 * own copy of the sun. It must pick what coverArt() will, or the picture
 * changes the moment the app takes over.
 */
const html = readFileSync(resolve(__dirname, "../../index.html"), "utf8");
const script = html.match(/<script>\s*(\(function \(\) \{\s*var T = window\.__vvCoverTiny[\s\S]*?)<\/script>/)?.[1];

function boot(at: number, pathname = "/elsewhere") {
  const win: Record<string, unknown> = { __vvCoverAt: at };
  const fn = new Function("window", "location", "document", "matchMedia", "URLSearchParams", script!);
  fn(win, { pathname, search: "" }, {}, () => ({ matches: false }), URLSearchParams);
  return win as { __vvCoverTime?: string; __vvCoverTiny?: Record<string, string> };
}

describe("index.html's first-paint cover", () => {
  it("is there", () => {
    expect(script).toBeTruthy();
  });

  it("carries a blurred copy of every picture", () => {
    const tiny = boot(Date.UTC(2026, 11, 25, 16)).__vvCoverTiny!;
    for (const t of ["sunrise", "day", "sunset", "night"])
      for (const s of ["wide", "tall"]) expect(tiny[`${t}-${s}`]).toMatch(/^data:image\/jpeg;base64,/);
  });

  it("picks the same time of day as sfClock, all year round", () => {
    const start = Date.UTC(2026, 0, 1);
    for (let t = start; t < start + 365 * 864e5; t += 37 * 60 * 1000 + 11) {
      expect(boot(t).__vvCoverTime, new Date(t).toISOString()).toBe(clockCover(t));
    }
  });
});
