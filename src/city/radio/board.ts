/**
 * The studio's two live screens, drawn on canvases.
 *
 *  - The "Today on the Verse" board on the back wall: the same anonymous daily
 *    counts DJ Vibey reads out, but exact, because a board can show a number
 *    without it sounding like a spreadsheet.
 *  - The LED ticker over the front window: whatever VIBE FM is doing right
 *    now (Vibey's line, or the song), scrolling.
 *
 * Both are pure drawing; the station decides when to redraw.
 */
import * as THREE from "three";
import type { Today } from "@/radio/today";
import { WORLDS } from "@/worlds/registry";

export function canvasTexture(w: number, h: number): { tex: THREE.CanvasTexture; ctx: CanvasRenderingContext2D | null } {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { tex, ctx };
}

function worldName(key: string | null): string {
  if (!key) return "";
  const k = key.replace(/^\//, "");
  const w = WORLDS.find((x) => x.key === k || x.route === `/${k}` || x.aliases?.includes(`/${k}`));
  return w ? w.name : k.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

const fmt = (n: number) => n.toLocaleString("en-US");

/** The back-wall board. `today` null means it has not been fetched yet. */
export function drawBoard(ctx: CanvasRenderingContext2D, today: Today | null, now = new Date()) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  // Deep navy panel with a faint scanline grid.
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#0b0f2a");
  bg.addColorStop(1, "#150a26");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "rgba(255,255,255,0.025)";
  for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1);
  // Frame.
  ctx.strokeStyle = "#ff4fd8";
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, W - 20, H - 20);
  ctx.strokeStyle = "rgba(90,240,255,0.6)";
  ctx.lineWidth = 2;
  ctx.strokeRect(22, 22, W - 44, H - 44);

  ctx.textBaseline = "middle";
  ctx.font = "800 54px system-ui, -apple-system, Segoe UI, sans-serif";
  ctx.fillStyle = "#ffd36b";
  ctx.shadowColor = "#ff9d2e";
  ctx.shadowBlur = 18;
  ctx.fillText("TODAY ON THE VERSE", 48, 72);
  ctx.shadowBlur = 0;
  ctx.font = "600 26px ui-monospace, Menlo, monospace";
  ctx.fillStyle = "#7af0ff";
  const stamp = now.toISOString().slice(0, 10) + "  UTC";
  ctx.textAlign = "right";
  ctx.fillText(stamp, W - 48, 72);
  ctx.textAlign = "left";

  const rows: Array<[string, string, string]> = today
    ? [
        ["🌍", "Visits", fmt(today.visits)],
        ["👋", "First-time visitors", fmt(today.guests)],
        ["💥", "Car crashes", fmt(today.crashes)],
        ["🧨", "Explosions", fmt(today.explosions)],
        ["✈️", "Jets in the drink", fmt(today.jetCrashes)],
        ["🛬", "Carrier landings", fmt(today.landings)],
        ["🏁", "Kart races", fmt(today.races)],
        ["🔮", "Wishes granted", fmt(today.wishes)],
      ]
    : [];

  if (!today) {
    ctx.font = "600 34px system-ui, sans-serif";
    ctx.fillStyle = "#c9c4ff";
    ctx.fillText("Tuning in…", 48, H / 2);
  } else if (!today.live) {
    ctx.font = "600 32px system-ui, sans-serif";
    ctx.fillStyle = "#c9c4ff";
    ctx.fillText("The wire's gone quiet.", 48, H / 2 - 24);
    ctx.font = "500 26px system-ui, sans-serif";
    ctx.fillStyle = "#8f8ac0";
    ctx.fillText("Numbers come back when the Verse does.", 48, H / 2 + 22);
  } else {
    const top = 136;
    const rowH = (H - top - 96) / 4;
    const colW = (W - 96) / 2;
    rows.forEach(([icon, label, value], i) => {
      const col = Math.floor(i / 4);
      const row = i % 4;
      const x = 48 + col * colW;
      const y = top + row * rowH + rowH / 2;
      ctx.font = "34px system-ui, Apple Color Emoji, Segoe UI Emoji, sans-serif";
      ctx.fillText(icon, x, y);
      ctx.font = "500 26px system-ui, sans-serif";
      ctx.fillStyle = "#b9b4e8";
      ctx.fillText(label, x + 54, y);
      ctx.font = "800 40px ui-monospace, Menlo, monospace";
      ctx.fillStyle = value === "0" ? "#5d5986" : "#ffffff";
      ctx.textAlign = "right";
      ctx.fillText(value, x + colW - 28, y);
      ctx.textAlign = "left";
    });
    const busy = worldName(today.busiest);
    ctx.font = "600 28px system-ui, sans-serif";
    ctx.fillStyle = "#ff8be6";
    ctx.fillText(busy ? `Busiest world: ${busy}` : "Quiet day. Go make some news.", 48, H - 60);
  }
  ctx.font = "600 22px ui-monospace, Menlo, monospace";
  ctx.fillStyle = "#6b6799";
  ctx.textAlign = "right";
  ctx.fillText("VIBE FM 88.8 · NEWSDESK", W - 48, H - 60);
  ctx.textAlign = "left";
}

/** The ON AIR box: red letters on black, lit by emissive intensity. */
export function drawOnAir(ctx: CanvasRenderingContext2D) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  ctx.fillStyle = "#1a0306";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "#ff3344";
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, W - 20, H - 20);
  ctx.font = "900 118px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ff2a3c";
  ctx.shadowColor = "#ff2a3c";
  ctx.shadowBlur = 24;
  ctx.fillText("ON AIR", W / 2, H / 2 + 6);
  ctx.shadowBlur = 0;
}

/** The neon "VIBE FM 88.8" sign, on transparent, for the roof and the beach arch. */
export function drawNeon(ctx: CanvasRenderingContext2D, sub: string) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = "rgba(10,6,24,0.92)";
  const r = 40;
  ctx.beginPath();
  ctx.moveTo(r, 0);
  ctx.arcTo(W, 0, W, H, r);
  ctx.arcTo(W, H, 0, H, r);
  ctx.arcTo(0, H, 0, 0, r);
  ctx.arcTo(0, 0, W, 0, r);
  ctx.fill();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const glow = (text: string, font: string, y: number, color: string) => {
    ctx.font = font;
    ctx.shadowColor = color;
    for (const b of [36, 18]) {
      ctx.shadowBlur = b;
      ctx.fillStyle = color;
      ctx.fillText(text, W / 2, y);
    }
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#ffffff";
    ctx.globalAlpha = 0.85;
    ctx.fillText(text, W / 2, y);
    ctx.globalAlpha = 1;
  };
  glow("VIBE FM", "900 210px system-ui, -apple-system, sans-serif", H * 0.4, "#ff4fd8");
  glow(sub, "800 92px system-ui, -apple-system, sans-serif", H * 0.8, "#5af0ff");
}

/**
 * The LED ticker: amber dots on black. Draws `text` once into a canvas wide
 * enough to scroll; the station slides the texture's offset.
 */
export function drawTicker(ctx: CanvasRenderingContext2D, text: string) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  ctx.fillStyle = "#080503";
  ctx.fillRect(0, 0, W, H);
  ctx.font = `700 ${Math.round(H * 0.62)}px ui-monospace, Menlo, monospace`;
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffb43c";
  ctx.shadowColor = "#ff8a00";
  ctx.shadowBlur = 10;
  const spaced = `${text}     ★     `;
  const w = ctx.measureText(spaced).width;
  // A whole number of copies across the canvas, squeezed or stretched a
  // little to fit exactly, so the texture's wrap is seamless.
  const n = Math.max(1, Math.round(W / w));
  const k = W / n / w;
  ctx.save();
  ctx.scale(k, 1);
  for (let i = 0; i < n; i++) ctx.fillText(spaced, (i * W) / n / k, H / 2 + 2);
  ctx.restore();
  ctx.shadowBlur = 0;
  // The dot matrix: a dark grid over everything.
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  for (let x = 0; x < W; x += 4) ctx.fillRect(x, 0, 1, H);
  for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1);
}
