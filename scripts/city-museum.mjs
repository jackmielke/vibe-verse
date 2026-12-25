#!/usr/bin/env node
/**
 * The Life Star's museum: the Hall of Firsts' exhibit cards and the Unknown.
 *
 *   node scripts/city-museum.mjs <dir> [hall|unknown|all]
 *
 * hall:    opens each exhibit card, talks to ELIZA, and photographs the cards
 *          (page screenshots: the HUD is HTML) and the hall (the WebGL frame).
 * unknown: floats into the Unknown, photographs it, leaves an idea at the Star
 *          Desk and checks the star count went up and that the star can be read.
 * Exits 1 if a card does not open, ELIZA does not answer or a star is not left.
 * Dev server on 5184 (BASE to change it). PHONE=1 for a phone.
 */
import { createRequire } from "node:module";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");

const dir = process.argv[2] ?? "/tmp/museum";
const mode = process.argv[3] ?? "all";
const base = process.env.BASE ?? "http://127.0.0.1:5184";
mkdirSync(dir, { recursive: true });
const small = !!process.env.PHONE;
const browser = await chromium.launch({ ...(existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--ignore-gpu-blocklist"] });
const page = await browser.newPage(small ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : { viewport: { width: 1120, height: 700 } });
page.setDefaultTimeout(300000);
const errors = [];
page.on("pageerror", (e) => errors.push(String(e).slice(0, 400)));
page.on("console", (m) => m.type() === "error" && /shader|WebGL|THREE|TypeError|ReferenceError/i.test(m.text()) && errors.push(m.text().slice(0, 400)));
await page.goto(`${base}/city?spawn=hallofirsts&holiday=off&sky=day`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => window.__cityLifeStar && window.__cityDebug?.snapshot && window.__cityLandmarks, null, { polling: 500 });
await page.waitForFunction(() => window.__cityLifeStar.state().room === "hall", null, { polling: 500 });
const frames = (n = 2) => page.evaluate((k) => new Promise((res) => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : res(null)); f(); }), n);
const snap = async (name) => {
  const u = await page.evaluate(() => window.__cityDebug.snapshot());
  writeFileSync(`${dir}/${name}.png`, Buffer.from(u.split(",")[1], "base64"));
  console.log("shot", name);
};
const fails = [];
const check = (ok, what) => {
  console.log(ok ? "ok  " : "FAIL", what);
  if (!ok) fails.push(what);
};
const ui = () => page.evaluate(() => window.__cityLifeStar.ui());
const waitUi = async (pred, arg, secs = 40) => {
  const end = Date.now() + secs * 1000;
  while (Date.now() < end) {
    if (await page.evaluate(([p, a]) => new Function("u", "a", `return (${p})(u, a)`)(window.__cityLifeStar.ui(), a), [pred.toString(), arg])) return true;
    await frames(1);
  }
  return false;
};

if (mode === "hall" || mode === "all") {
  // Stand by each plinth and read it. Station coordinates: firstAt(i) from layout.ts.
  const firsts = await page.evaluate(() => [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => ({ x: (i % 2 === 0 ? -1 : 1) * 8.6, z: -79 + Math.floor(i / 2) * 6.6 })));
  const ids = ["ada", "turing", "dartmouth", "perceptron", "eliza", "backprop", "deepblue", "alexnet", "alphago", "attention", "chat", "next"];
  for (let i = 0; i < firsts.length; i++) {
    const f = firsts[i];
    await page.evaluate(([x, z]) => window.__cityLifeStar.put(x * 0.72, -16, z, x < 0 ? -Math.PI / 2 : Math.PI / 2), [f.x, f.z]);
    await frames(3);
    await page.evaluate(() => window.__cityLifeStar.act());
    const open = await waitUi((u, a) => u && u.exhibit === a, ids[i], 20);
    check(open, `exhibit ${ids[i]} opens`);
    await page.waitForSelector(`[data-star-exhibit="${ids[i]}"]`, { timeout: 20000 }).catch(() => check(false, `card ${ids[i]} drawn`));
    if (ids[i] === "eliza") {
      await page.fill("[data-eliza-input]", "Men are all alike.");
      await page.press("[data-eliza-input]", "Enter");
      await page.waitForFunction(() => (document.querySelector("[data-eliza-log]")?.textContent ?? "").includes("ALIKE"), null, { timeout: 20000 }).then(() => check(true, "ELIZA answers"), () => check(false, "ELIZA answers"));
    }
    if (ids[i] === "perceptron") for (let k = 0; k < 3; k++) await page.getByText("Show it 20 more").click();
    if (ids[i] === "backprop") await page.getByText("Learn 1,000 times").click();
    if (["ada", "turing", "dartmouth", "perceptron", "eliza", "backprop", "deepblue", "next"].includes(ids[i])) {
      if (ids[i] === "ada") for (let k = 0; k < 4; k++) await page.locator("[data-star-exhibit] button").filter({ hasText: /crank|Next number/ }).first().click();
      await page.screenshot({ path: `${dir}/card-${ids[i]}.png` });
      console.log("shot", `card-${ids[i]}`);
    }
    await page.evaluate(() => window.__cityLifeStar.closeExhibit?.());
  }
  await page.evaluate(() => window.__cityLifeStar.put(0, -16, -82, Math.PI));
  await page.evaluate(() => window.__cityLandmarks.shot({ eye: window.__cityLifeStar.world(0, -13, -83), look: window.__cityLifeStar.world(0, -14, -50), fov: 64 }));
  await frames(4);
  await snap("hall");
  await page.evaluate(() => window.__cityLandmarks.shot(null));
}

if (mode === "unknown" || mode === "all") {
  await page.evaluate(() => window.__cityLifeStar.go("unknown"));
  await page.waitForFunction(() => window.__cityLifeStar.state().room === "unknown", null, { polling: 500 });
  await frames(6);
  const W = (x, y, z) => page.evaluate(([a, b, c]) => window.__cityLifeStar.world(a, b, c), [x, y, z]);
  await page.evaluate(async ([e, l]) => window.__cityLandmarks.shot({ eye: e, look: l, fov: 70 }), [await W(33, -12, 84), await W(70, 0, 84)]);
  await frames(5);
  await snap("unknown-from-door");
  await page.evaluate(async ([e, l]) => window.__cityLandmarks.shot({ eye: e, look: l, fov: 70 }), [await W(80, 18, 60), await W(50, -6, 100)]);
  await frames(5);
  await snap("unknown-across");
  await page.evaluate(async ([e, l]) => window.__cityLandmarks.shot({ eye: e, look: l, fov: 60 }), [await W(12, -12, 84), await W(40, -14, 84)]);
  await page.evaluate(() => window.__cityLifeStar.put(0, -16, 84, -Math.PI / 2));
  await frames(5);
  await snap("playroom-door");
  await page.evaluate(() => window.__cityLandmarks.shot(null));
  await page.evaluate(() => window.__cityLifeStar.go("unknown"));
  await frames(4);
  const before = (await ui())?.stars ?? 0;
  await page.evaluate(() => window.__cityLifeStar.act());
  const desk = await waitUi((u) => u && u.ideaDesk, null, 20);
  check(desk, "the Star Desk opens");
  await page.waitForSelector("[data-star-ideas]");
  await page.getByText("why can't", { exact: false }).count();
  await page.locator("[data-star-ideas] button").filter({ hasText: /^Start$/ }).click();
  await page.locator("[data-star-ideas] button").filter({ hasText: /^Someday$/ }).click();
  await page.locator("[data-star-ideas] button").filter({ hasText: /^kids$/ }).click();
  await page.locator("[data-star-ideas] button").filter({ hasText: /^explore$/ }).click();
  await page.locator("[data-star-ideas] button").filter({ hasText: /^the deep sea$/ }).click();
  const text = await page.textContent("[data-idea-text]");
  check(text === "Someday kids could explore the deep sea.", `idea reads "${text}"`);
  await page.screenshot({ path: `${dir}/star-desk.png` });
  await page.click("[data-idea-leave]");
  const more = await waitUi((u, b) => u && u.stars === b + 1, before, 20);
  check(more, `a star is added (${before} before)`);
  for (let k = 0; k < 8; k++) await frames(4);
  await page.screenshot({ path: `${dir}/star-left.png` });
  const mine = await page.evaluate(() => JSON.parse(localStorage.getItem("city.lifestar.ideas") ?? "[]").length);
  check(mine >= 1, "your star is kept on this device");
}

check(errors.length === 0, `no page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
await browser.close();
process.exit(fails.length ? 1 : 0);
