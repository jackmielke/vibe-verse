/**
 * goofy-render — render Sky Explorer's synthesised sounds (src/vibequest/lib/goofyAudio.ts)
 * to WAV files and print how loud each one is, so a sound can be checked
 * without speakers and a sample pack can be handed round.
 *
 *   node scripts/goofy-render.mjs <out dir> [name ...]     (dev server on --base, default :5191)
 *
 * Each recipe runs in its own OfflineAudioContext, through the same buses,
 * compressor and room as in the game. Prints peak and RMS (dBFS) and fails if
 * a sound is silent or clips.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
let base = "http://127.0.0.1:5191";
const bi = args.indexOf("--base");
if (bi >= 0) { base = args[bi + 1]; args.splice(bi, 2); }
const out = args.shift() || "/tmp/goofy";
const only = args;
mkdirSync(out, { recursive: true });

// [file name, method, args, seconds, room]
const RECIPES = [
  ["01-pew", "pew", [{}], 0.6, "arena"],
  ["02-jump", "jump", [{}], 0.6, "arena"],
  ["03-land", "land", [0.9, {}], 0.6, "arena"],
  ["04-ouch", "ouch", [{}, false], 0.8, "arena"],
  ["05-dizzy", "dizzy", [{}], 1, "arena"],
  ["06-heal", "heal", [{}], 1.4, "arena"],
  ["07-bonk-mechanic", "bonk", [{}, 1], 1.4, "arena"],
  ["08-tink-armour", "tink", [{}], 0.8, "arena"],
  ["09-ricochet-shield", "ricochet", [{}], 0.8, "arena"],
  ["10-shield-shatter", "shatter", [{}], 1.2, "arena"],
  ["11-knight-down-dagger", "knightDown", ["dagger", {}], 1.6, "arena"],
  ["12-knight-down-horse", "knightDown", ["horse", {}], 2, "arena"],
  ["13-hoof", "hoof", [{}], 0.4, "arena"],
  ["14-swing-dagger", "swing", ["dagger", {}], 0.6, "arena"],
  ["15-swing-sword", "swing", ["sword", {}], 0.7, "arena"],
  ["16-swing-lance", "swing", ["horse", {}], 0.8, "arena"],
  ["17-windup", "windup", [0.85, {}], 1.4, "arena"],
  ["18-fire-wave", "fireWave", [2.6, 800, 0, 900], 3.6, "arena"],
  ["19-burn", "burn", [{}], 1, "arena"],
  ["20-stomp", "stomp", [{}], 2, "arena"],
  ["21-hatch-creak", "creak", [{}], 1.2, "arena"],
  ["22-fall-whistle", "fallWhistle", [0.6, {}], 1, "arena"],
  ["23-clank-horse", "clank", [true, {}], 1, "arena"],
  ["24-yoink-into-furnace", "yoink", [], 3.6, "arena"],
  ["25-gong-furnace-door", "gong", [{}], 2, "furnace"],
  ["26-smoke-puff", "puff", [{}], 1, "furnace"],
  ["27-cough", "cough", [{}], 0.8, "furnace"],
  ["28-coal-drop", "coalDrop", [{}], 1, "furnace"],
  ["29-coal-land", "coalLand", [true, {}], 1.2, "furnace"],
  ["30-coal-fuse", "fuse", [2.2, {}], 2.5, "furnace"],
  ["31-coal-burst", "coalBurst", [{}], 1.6, "furnace"],
  ["32-hot-foot", "hotFoot", [{}], 1, "furnace"],
  ["33-explosion", "explosion", [1, {}], 2, "furnace"],
  ["34-explosion-big", "explosion", [2.5, {}], 3.5, "furnace"],
  ["35-rivet", "rivet", [{}], 0.6, "furnace"],
  ["36-cork", "cork", [{}], 1, "furnace"],
  ["37-steam-scream", "steamScream", [3, {}], 3.6, "furnace"],
  ["38-plate-splash", "plateSplash", [{}], 1.6, "furnace"],
  ["39-awooga", "awooga", [{}], 1.6, "furnace"],
  ["40-fanfare", "fanfare", [], 3.2, "arena"],
  ["41-sad-trombone", "sadTrombone", [], 3.2, "arena"],
  ["42-coin", "coin", [{}], 0.7, "sky"],
  ["43-power-up", "powerUp", [{}], 1, "sky"],
  ["44-sparkle", "sparkle", [{}], 1.2, "sky"],
  ["45-pratfall", "pratfall", [{}], 1.4, "sky"],
  ["46-splat", "splat", [1, {}], 0.8, "sky"],
  ["47-whoosh", "whoosh", [{}, 0.25], 0.6, "sky"],
  ["48-thwack", "thwack", [{}], 0.6, "sky"],
  ["49-big-zap", "bigZap", [{}], 0.8, "sky"],
  ["50-bubble", "bubble", [{}], 0.6, "sky"],
  ["51-bell", "bell", [{}], 2, "arena"],
  ["60-march-level-1", "march", [1], 16, "arena"],
  ["61-march-level-2", "march", [2], 14, "furnace"],
  ["62-furnace-ambience", "furnaceAmbience", [], 8, "furnace"],
].filter(r => !only.length || only.some(o => r[0].includes(o)));

const exe = ["/opt/pw-browsers/chromium", "/opt/pw-browsers/chromium-1243/chrome-linux/chrome"].find(p => existsSync(p));
const browser = await chromium.launch(exe ? { executablePath: exe } : {});
const page = await browser.newPage();
await page.goto(base + "/", { waitUntil: "domcontentloaded" });
let bad = 0;
for (const [file, method, margs, secs, room] of RECIPES) {
  const r = await page.evaluate(async ({ method, margs, secs, room }) => {
    const { GoofyKit } = await import("/src/vibequest/lib/goofyAudio.ts");
    const sr = 44100;
    const off = new OfflineAudioContext(2, Math.ceil(sr * secs), sr);
    const kit = new GoofyKit(off);
    kit.room(room);
    kit[method](...margs);
    const buf = await off.startRendering();
    const L = buf.getChannelData(0), R = buf.getChannelData(1);
    let peak = 0, sum = 0;
    for (let i = 0; i < L.length; i++) { const a = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (a > peak) peak = a; sum += (L[i] * L[i] + R[i] * R[i]) / 2; }
    const rms = Math.sqrt(sum / L.length);
    // 16-bit WAV
    const n = L.length, bytes = new DataView(new ArrayBuffer(44 + n * 4));
    const w = (o, s) => { for (let i = 0; i < s.length; i++) bytes.setUint8(o + i, s.charCodeAt(i)); };
    w(0, "RIFF"); bytes.setUint32(4, 36 + n * 4, true); w(8, "WAVE"); w(12, "fmt "); bytes.setUint32(16, 16, true);
    bytes.setUint16(20, 1, true); bytes.setUint16(22, 2, true); bytes.setUint32(24, sr, true); bytes.setUint32(28, sr * 4, true);
    bytes.setUint16(32, 4, true); bytes.setUint16(34, 16, true); w(36, "data"); bytes.setUint32(40, n * 4, true);
    for (let i = 0; i < n; i++) {
      bytes.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i])) * 32767, true);
      bytes.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i])) * 32767, true);
    }
    let bin = ""; const u8 = new Uint8Array(bytes.buffer);
    for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
    return { peak, rms, wav: btoa(bin) };
  }, { method, margs, secs, room });
  const db = (x) => (x > 0 ? (20 * Math.log10(x)).toFixed(1) : "-inf");
  writeFileSync(`${out}/${file}.wav`, Buffer.from(r.wav, "base64"));
  const flag = r.peak < 0.01 ? "  SILENT" : r.peak >= 0.999 ? "  CLIPS" : "";
  if (flag) bad++;
  console.log(`${file.padEnd(28)} peak ${db(r.peak).padStart(6)} dB   rms ${db(r.rms).padStart(6)} dB${flag}`);
}
await browser.close();
process.exit(bad ? 1 : 0);
