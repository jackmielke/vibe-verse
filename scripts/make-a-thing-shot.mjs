import { chromium } from "playwright";
/**
 * make-a-thing-shot: Ask Vibey's "Make a thing" end to end on /city, offline.
 *
 *     node scripts/make-a-thing-shot.mjs [outDir] [ask]
 *
 * Opens Ask Vibey (`?buildmode` forces the launcher in dev), asks for a design
 * (`?wizard=local` answers from src/build-mode/samples.ts), photographs the
 * turntable, presses Place, steers and sizes the ghost, places it and
 * photographs the result. Needs a dev server on 5184.
 *
 * page.screenshot() cannot see WebGL under SwiftShader, so before each shot
 * every canvas is swapped for an <img> of its own pixels (the world through
 * `__cityDebug.snapshot()`, the preview through toDataURL, which it keeps
 * readable), and the page is photographed with its HUD on top as normal.
 */
import { mkdirSync } from "node:fs";

const OUT = process.argv[2] ?? "/tmp/make-a-thing";
const ASK = process.argv[3] ?? "a red and white lighthouse";
const PHONE = !!process.env.PHONE;
const YAW = Number(process.env.YAW ?? 0.5);
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: "/opt/pw-browsers/chromium",
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage(
  PHONE ? { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 860 }, deviceScaleFactor: 1 },
);
page.setDefaultTimeout(400000);
page.on("pageerror", (e) => console.log("pageerror", String(e).slice(0, 300)));
await page.addInitScript(() => {
  try {
    localStorage.setItem("vibe.buildMode.kind", "thing");
    localStorage.setItem("vibe.buildMode.layout", "dock");
    localStorage.setItem("city.playerName", "Jack");
  } catch {}
});
await page.goto("http://127.0.0.1:5184/city?spawn=hub&wizard=local&buildmode", { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => !!window.__wizard && !!window.__cityDebug?.snapshot);
await page.waitForTimeout(12000);
await page.evaluate(() => window.__cityDay?.(true));
await page.evaluate(([x, z]) => window.__cityGoto(x, z), (process.env.SPOT ?? "-4,6").split(",").map(Number));
await page.waitForTimeout(2500);

const shot = async (name) => {
  await page.evaluate(() => {
    const swap = (c, url) => {
      const img = document.createElement("img");
      img.src = url;
      img.dataset.shotSwap = "";
      const r = c.getBoundingClientRect();
      Object.assign(img.style, { position: "fixed", left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px", zIndex: getComputedStyle(c).zIndex === "auto" ? "0" : getComputedStyle(c).zIndex, pointerEvents: "none" });
      c.style.visibility = "hidden";
      c.dataset.shotHidden = "";
      c.after(img);
    };
    const world = [...document.querySelectorAll("canvas")].filter((c) => !("thingPreview" in c.dataset)).sort((a, b) => b.width * b.height - a.width * a.height)[0];
    if (world) swap(world, window.__cityDebug.snapshot());
    for (const c of document.querySelectorAll("canvas[data-thing-preview]")) {
      const r = c.getBoundingClientRect();
      const img = document.createElement("img");
      img.src = c.toDataURL();
      img.dataset.shotSwap = "";
      Object.assign(img.style, { position: "fixed", left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px", zIndex: "100000", borderRadius: "8px" });
      document.body.appendChild(img);
    }
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  await page.evaluate(() => {
    document.querySelectorAll("[data-shot-swap]").forEach((e) => e.remove());
    document.querySelectorAll("[data-shot-hidden]").forEach((c) => {
      c.style.visibility = "";
      delete c.dataset.shotHidden;
    });
  });
  console.log("→", name);
};

// Open Ask Vibey and ask.
await page.evaluate(() => window.dispatchEvent(new CustomEvent("vibe-build-open", { detail: {} })));
await page.waitForSelector("text=Make a thing");
await page.waitForTimeout(1500);
await page.locator("textarea").first().fill(ASK);
await page.locator("button", { hasText: "Show me" }).click();
await page.waitForSelector("canvas[data-thing-preview]");
await page.waitForTimeout(9000);
await shot("01-preview");

// A change, then place it.
await page.locator('input[placeholder^="Change it"]').fill("bigger");
await page.locator("button", { hasText: /^Change$/ }).click();
await page.waitForSelector("canvas[data-thing-preview]");
await page.waitForTimeout(6000);
await page.locator("button", { hasText: "Place it" }).first().click();
await page.waitForSelector("[data-placement-hud]");
await page.evaluate((y) => window.__cityCam(30, 0.55, y), YAW);
await page.waitForTimeout(12000);
await shot("02-ghost");

await page.locator('button[aria-label="Turn right"]').click();
await page.locator('button[aria-label="Turn right"]').click();
await page.locator('button[aria-label="Bigger"]').click();
await page.evaluate((y) => window.__cityCam(30, 0.5, y), YAW + 0.4);
await page.waitForTimeout(12000);
await shot("03-ghost-turned");
console.log("ghost", JSON.stringify(await page.evaluate(() => window.__placer.where())));

await page.locator("[data-placement-hud] button", { hasText: "Place it" }).click();
await page.waitForTimeout(2500);
await shot("04-placed");
await page.waitForTimeout(6000);
console.log("things", await page.evaluate(() => window.__wizard.count()));
await page.evaluate((y) => window.__cityCam(32, 0.42, y), YAW + 0.7);
await page.waitForTimeout(10000);
await shot("05-standing");
await browser.close();
