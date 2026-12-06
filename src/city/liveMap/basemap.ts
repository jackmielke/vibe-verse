/**
 * Paints the live map's base layer once: sea, beaches, islands, the street
 * grid and every building's footprint, straight from the same seabed and
 * collision boxes the world is built from. So a new landmark or island shows
 * up on the map with no list to keep, and nothing here is a picture of the
 * city that can go stale.
 *
 * One canvas, painted on the first open (not at load) and kept. North is up.
 */
import { bedHeight, shoreDist } from "@/city/ocean";
import { MAP_EXTENT } from "./layout";

export interface MapBox { minX: number; maxX: number; minZ: number; maxZ: number; base: number; height: number }

export interface BaseMap {
  canvas: HTMLCanvasElement;
  /** Pixels per metre on `canvas`. */
  ppm: number;
  /** World x/z at the canvas's top-left corner. */
  x0: number;
  z0: number;
}

const GRID = 9, BLOCK = 28, PITCH = 40;

export function paintBaseMap(boxes: readonly MapBox[], size = 2048): BaseMap {
  const E = MAP_EXTENT;
  const ppm = size / (E * 2);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  // ---- Water and land, from the seabed, at a coarse grid scaled up smooth.
  const N = 420;
  const mask = document.createElement("canvas");
  mask.width = mask.height = N;
  const mctx = mask.getContext("2d")!;
  const img = mctx.createImageData(N, N);
  for (let j = 0; j < N; j++) {
    const z = -E + ((j + 0.5) / N) * E * 2;
    for (let i = 0; i < N; i++) {
      const x = -E + ((i + 0.5) / N) * E * 2;
      const h = bedHeight(x, z);
      const k = (j * N + i) * 4;
      let r: number, g: number, b: number;
      if (h > 0.15) {
        if (shoreDist(x, z) < 0) { r = 52; g = 58; b = 72; } // the city plate
        else if (h > 2.2) { r = 86; g = 140; b = 92; }       // island grass
        else { r = 214; g = 196; b = 150; }                  // sand
      } else {
        // Deeper water is darker.
        const d = Math.min(1, Math.max(0, -h / 26));
        r = Math.round(40 - 22 * d); g = Math.round(132 - 72 * d); b = Math.round(170 - 60 * d);
      }
      img.data[k] = r; img.data[k + 1] = g; img.data[k + 2] = b; img.data[k + 3] = 255;
    }
  }
  mctx.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  // Soften the grid so coasts read as curves, not stairs.
  ctx.filter = `blur(${Math.round(size / N * 0.8)}px)`;
  ctx.drawImage(mask, 0, 0, size, size);
  ctx.filter = "none";

  const X = (x: number) => (x + E) * ppm;
  const Z = (z: number) => (z + E) * ppm;

  // ---- Blocks (pavement between the streets).
  ctx.fillStyle = "#4a5266";
  for (let gx = 0; gx < GRID; gx++) {
    for (let gz = 0; gz < GRID; gz++) {
      const cx = (gx - (GRID - 1) / 2) * PITCH;
      const cz = (gz - (GRID - 1) / 2) * PITCH;
      ctx.fillRect(X(cx - BLOCK / 2), Z(cz - BLOCK / 2), BLOCK * ppm, BLOCK * ppm);
    }
  }
  // A faint centre line down every street.
  ctx.strokeStyle = "rgba(255,226,140,0.18)";
  ctx.lineWidth = Math.max(1, ppm * 0.4);
  ctx.beginPath();
  for (let g = 0; g <= GRID; g++) {
    const s = (g - GRID / 2) * PITCH;
    ctx.moveTo(X(s), Z(-GRID * PITCH / 2)); ctx.lineTo(X(s), Z(GRID * PITCH / 2));
    ctx.moveTo(X(-GRID * PITCH / 2), Z(s)); ctx.lineTo(X(GRID * PITCH / 2), Z(s));
  }
  ctx.stroke();

  // ---- Footprints: decks and piers first, then buildings by height.
  const ground = boxes.filter((b) => {
    if (b.base < -3 || b.base > 30 || b.height > 400) return false; // sky worlds and caves are elsewhere
    const w = b.maxX - b.minX, d = b.maxZ - b.minZ;
    if (w * d < 2 || w * d > 30000) return false;
    return Math.abs(b.minX) < E && Math.abs(b.minZ) < E;
  });
  const decks = ground.filter((b) => b.height - Math.max(0, b.base) < 2.5);
  const blds = ground.filter((b) => b.height - Math.max(0, b.base) >= 2.5).sort((a, b) => a.height - b.height);
  ctx.fillStyle = "#8a7558";
  for (const b of decks) ctx.fillRect(X(b.minX), Z(b.minZ), (b.maxX - b.minX) * ppm, (b.maxZ - b.minZ) * ppm);
  for (const b of blds) {
    const t = Math.min(1, b.height / 110);
    const l = Math.round(150 + t * 80);
    ctx.fillStyle = `rgb(${l - 18},${l - 8},${l + 8})`;
    const x = X(b.minX), y = Z(b.minZ), w = (b.maxX - b.minX) * ppm, h = (b.maxZ - b.minZ) * ppm;
    ctx.fillRect(x, y, w, h);
    // A shadow edge to the south-east so blocks read as raised.
    ctx.fillStyle = "rgba(10,14,24,0.35)";
    const sh = Math.max(1, Math.min(4, ppm * 0.6));
    ctx.fillRect(x + sh, y + h, w, sh);
    ctx.fillRect(x + w, y + sh, sh, h);
  }

  return { canvas, ppm, x0: -E, z0: -E };
}
