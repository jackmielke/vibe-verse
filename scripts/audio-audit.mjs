/**
 * audio-audit — what is actually making sound on a route, and how loud.
 *
 *   node scripts/audio-audit.mjs [--secs 20] [--base http://127.0.0.1:5173] /city / /kart ...
 *   node scripts/audio-audit.mjs --at 163,1,80 --at 160,1,160 /city   (listen at spots, via __cityDebug.teleport)
 *
 * Every AudioContext the page makes gets an analyser spliced in front of its
 * real destination, labelled by the source file that created it, and every
 * plain <audio>/<video> that plays with sound is listed by its src. After a
 * key press and a click (to unlock audio like a person would) it samples each
 * context for `--secs` seconds and prints, per source: mean and peak loudness
 * in dBFS, how much of the time it was audible, and a "beat" score (energy
 * jumps per second), which is how a background thump shows up in numbers.
 * Speakers not required; this is the "full audio check" in one command.
 */
import { chromium } from "playwright";
import { existsSync } from "node:fs";

const args = process.argv.slice(2);
let secs = 20;
let base = "http://127.0.0.1:5191";
const routes = [];
const spots = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--secs") secs = Number(args[++i]);
  else if (args[i] === "--base") base = args[++i];
  else if (args[i] === "--at") spots.push(args[++i].split(",").map(Number));
  else routes.push(args[i]);
}
if (!routes.length) routes.push("/city");

const TAP = () => {
  const taps = [];
  window.__audioTaps = taps;
  window.__mediaPlays = [];
  const label = () => {
    const st = (new Error().stack || "").split("\n").slice(2);
    for (const l of st) {
      const m = l.match(/\/src\/([^?:)]+)/);
      if (m && !m[1].includes("lib/audioSafety")) return m[1];
    }
    return "?";
  };
  const Orig = window.AudioContext || window.webkitAudioContext;
  if (!Orig) return;
  const ctxLabel = new WeakMap();
  const tapFor = (ctx) => {
    let t = ctxLabel.get(ctx);
    if (t) return t;
    const realConnect = AudioNode.prototype.__realConnect;
    const an = ctx.createAnalyser();
    an.fftSize = 2048;
    realConnect.call(an, Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, "destination").get.call(ctx));
    t = { label: ctx.__label || "?", an, ctx, buf: new Float32Array(2048), samples: [] };
    ctxLabel.set(ctx, t);
    taps.push(t);
    return t;
  };
  window.AudioContext = class extends Orig {
    constructor(...a) {
      super(...a);
      this.__label = label();
    }
  };
  window.webkitAudioContext = window.AudioContext;
  const rc = AudioNode.prototype.connect;
  AudioNode.prototype.__realConnect = rc;
  AudioNode.prototype.connect = function (dest, ...rest) {
    if (dest instanceof AudioDestinationNode) {
      const t = tapFor(dest.context);
      return rc.call(this, t.an, ...rest);
    }
    return rc.call(this, dest, ...rest);
  };
  document.addEventListener(
    "play",
    (e) => {
      const m = e.target;
      if (m instanceof HTMLMediaElement) window.__mediaPlays.push({ src: (m.currentSrc || m.src || "").slice(-80), muted: m.muted, vol: m.volume, webaudio: !!m.__wa });
    },
    true,
  );
  window.__sampleTaps = () => {
    for (const t of taps) {
      if (t.ctx.state !== "running") { t.samples.push(-120); continue; }
      t.an.getFloatTimeDomainData(t.buf);
      let s = 0;
      for (const v of t.buf) s += v * v;
      const rms = Math.sqrt(s / t.buf.length);
      t.samples.push(rms > 0 ? 20 * Math.log10(rms) : -120);
    }
  };
  window.__tapReport = () =>
    taps.map((t) => {
      const xs = t.samples;
      const lin = xs.map((d) => 10 ** (d / 20));
      const mean = lin.reduce((a, b) => a + b, 0) / Math.max(1, lin.length);
      const peak = Math.max(...xs, -120);
      const audible = xs.filter((d) => d > -50).length / Math.max(1, xs.length);
      let jumps = 0;
      for (let i = 1; i < xs.length; i++) if (xs[i] - xs[i - 1] > 6 && xs[i] > -45) jumps++;
      return { src: t.label, state: t.ctx.state, meanDb: mean > 0 ? +(20 * Math.log10(mean)).toFixed(1) : -120, peakDb: +peak.toFixed(1), audible: +audible.toFixed(2), beatsPerSec: +(jumps / (xs.length / 20)).toFixed(2) };
    });
};

const exe = [process.env.SF_CHROME, "/opt/pw-browsers/chromium", "/opt/pw-browsers/chromium-1194/chrome-linux/chrome"].filter(Boolean).find((p) => existsSync(p));
const browser = await chromium.launch({
  ...(exe ? { executablePath: exe } : {}),
  args: ["--autoplay-policy=no-user-gesture-required", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
for (const route of routes) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(TAP);
  const page = await ctx.newPage();
  page.on("pageerror", () => {});
  try {
    await page.goto(base + route, { waitUntil: "domcontentloaded", timeout: 60000 });
  } catch (e) {
    console.log(route, "load failed", e.message);
    await ctx.close();
    continue;
  }
  await page.waitForTimeout(Number(process.env.SETTLE || 15000));
  if (process.env.NOCLICK) {
    // Unlock audio the way a first tap on empty page chrome would, without
    // pressing anything that starts a world (NOCLICK=1 listens to the menu).
    await page.mouse.click(4, 4).catch(() => {});
  } else {
    await page.mouse.click(640, 400).catch(() => {});
    await page.keyboard.press("w").catch(() => {});
  }
  await page.waitForTimeout(2000);
  for (const spot of spots.length ? spots : [null]) {
    if (spot) {
      await page.evaluate(([x, y, z]) => window.__cityDebug?.teleport?.(x, y, z), spot).catch(() => {});
      await page.waitForTimeout(Number(process.env.SPOT_SETTLE || 6000));
    }
    // 20 samples a second for `secs` seconds, taken inside the page so a slow
    // frame cannot starve the sampler of round trips.
    await page.evaluate(() => {
      for (const t of window.__audioTaps || []) t.samples = [];
      window.__tapTimer = setInterval(() => window.__sampleTaps && window.__sampleTaps(), 50);
    }).catch(() => {});
    await page.waitForTimeout(secs * 1000);
    await page.evaluate(() => clearInterval(window.__tapTimer)).catch(() => {});
    const rep = await page.evaluate(() => ({ taps: window.__tapReport ? window.__tapReport() : [], media: window.__mediaPlays || [], st: window.__soundtrackState || null })).catch(() => ({ taps: [], media: [] }));
    console.log(`\n== ${route}${spot ? ` at ${spot.join(",")}` : ""}`);
    if (rep.st) console.log("   soundtrack:", JSON.stringify({ playing: rep.st.playing, volume: rep.st.volume, muted: rep.st.muted }));
    for (const t of rep.taps.filter((t) => t.peakDb > -60).sort((a, b) => b.meanDb - a.meanDb)) console.log("  ", t.meanDb.toString().padStart(6), "dB mean", t.peakDb.toString().padStart(6), "peak", `${Math.round(t.audible * 100)}% audible`.padStart(14), `beat ${t.beatsPerSec}/s`.padStart(12), " ", t.src);
    const silent = rep.taps.filter((t) => t.peakDb <= -60).map((t) => t.src);
    if (silent.length) console.log("   silent:", silent.join(", "));
    for (const m of rep.media) if (!m.muted) console.log("   media play:", JSON.stringify(m));
  }
  await ctx.close();
}
await browser.close();
