/**
 * The sea around Vibe City — waves, seabed and the beach they break on.
 *
 * What was here before was a flat disc with three sine waves added to its
 * vertices and a fresnel tint, and it read exactly like that: a shimmering
 * blue bedsheet that stopped dead at the kerb. The city's edge was asphalt
 * meeting water at the same height, with no shore in between, which is the
 * single clearest tell that a world was assembled rather than grown.
 *
 * Three things fix that, and they are all the same idea — **the water has to
 * know where the bottom is**:
 *
 *  - `bedHeight()` is one analytic function of (x, z) giving the height of
 *    the ground: the city plate, then a sand berm, then a beach face that
 *    dives under the waterline and keeps going. It is a pure sum of sines and
 *    a p-norm, deliberately, so it can be evaluated three times over — on the
 *    CPU to build the sand mesh, on the CPU again to let the player walk on
 *    it, and in GLSL for every water fragment — and all three agree to the
 *    centimetre. A noise-based coastline would have been prettier and would
 *    have drifted between float32 and float64, which shows up as water
 *    running a metre inland of the sand it is supposed to meet.
 *
 *  - Wave amplitude is driven by depth, not by distance from the middle. Swell
 *    grows as it shoals into ~4 m of water, then collapses to nothing at the
 *    waterline. That single curve is what makes a set of waves look like it is
 *    arriving somewhere instead of just sitting there oscillating.
 *
 *  - The sea level itself breathes near shore. `swashLift()` raises and lowers
 *    the local waterline by a third of a metre in a slow shorewards-travelling
 *    pulse, so the water's edge actually runs up the sand and drains back down
 *    it. On a 5% beach face that is thirteen metres of travel, and it is the
 *    detail that reads as "real ocean" from a standing camera.
 *
 * The city plate is a 360 m square, so the coast is a rounded square: a p-norm
 * with p=16, which tracks the plate edge to within a tenth of a metre along
 * the flats and trims about 11 m off each corner — enough to lose the four
 * hard creases a Chebyshev ring would have, not enough to bury the corner
 * block in sand.
 */
import * as THREE from "three";
import { AURORA_PANO_ELEV } from "./aurora";

/** Bound to the aurora sampler whenever there is no aurora. */
const BLACK_TEX = (() => {
  const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat);
  t.needsUpdate = true;
  return t;
})();

/** Half-width of the city plate. Must match GRID * (BLOCK + STREET) / 2. */
export const CITY_HALF = 180;
/** Mean width of the dry sand, before the per-bay modulation below. */
const BEACH_BASE = 30;
/** Height of the dune crest behind the beach. */
const BERM = 1.15;
/** How far the waterline swings up and down the beach face, in metres of sea level. */
const SWASH = 0.3;
/** Deep-water amplitude sum of the Gerstner set — kept in sync with WAVES below. */
const SWELL_SUM = 1.66;

/**
 * The coastline's wobble, and the width of the beach at a point.
 *
 * Both are sums of world-space sines rather than noise or `atan`-harmonics.
 * World-space keeps them band-limited (so the shore does not alias into a
 * zigzag where the polar mesh thins out) and keeps them bit-comparable
 * between this file and the shader.
 */
function scallop(x: number, z: number) {
  return (
    Math.sin(x * 0.081 + z * 0.043) * 1.2 +
    Math.sin(x * 0.037 - z * 0.094 + 2.1) * 0.9 +
    Math.sin((x + z) * 0.026 + 4.3) * 0.7
  );
}

/**
 * The islands standing in the sea, as rounded rectangles: centre, half size,
 * corner radius. The radius is where each island's cliff or sea wall meets
 * the water (its top radius plus how far the cliff flares by sea level).
 *
 * The analytic bed above knew only the city plate, so out at the islands the
 * sea was as deep as open water and the swell ran at full height straight
 * through them: on the Vibe Safari the crests rose past the savanna (1.6 m)
 * and showed as blue puddles on the grass. Each island is now a shoal in the
 * bed, rising at 12% to its waterline, so waves feel the island, shrink
 * through a ring of shallow turquoise, break white against the cliff and
 * never reach the top. Sea life and the marina boats read the same bed, so
 * they keep off the shoals for free.
 *
 * Hard-coded rather than imported: this module is loaded by pure tests and
 * the islands' modules are not. Keep in step with WILDS, STATUE, ZOO_AT, ASHRAM_AT,
 * PLACIDA_AT, PRISON_X/Z, ROCK_X/Z, RADIO_AT, CIRCUS_AT and HILL_ISLAND (the ballpark floats, so it has none)
 * (src/city/cableCar/layout.ts). (The airport flies
 * now, so it is not one.) `slope` overrides the 12% for a walled island.
 */
export const SEA_ISLANDS: ReadonlyArray<{ x: number; z: number; hx: number; hz: number; r: number; name: string; slope?: number }> = [
  // The Safari's west rim stands on The Wilds' coast now (ZOO_AT moved Dec 9).
  { x: 515, z: -160, hx: 0, hz: 0, r: 70.6, name: "Vibe Safari" },
  // The Wilds (src/city/wilds/layout.ts WILDS): Vibe City's second land, east
  // over the bridge. Its coast wobbles +-8 m round this rectangle.
  { x: 720, z: -20, hx: 220, hz: 300, r: 60, name: "The Wilds" },
  // The Spirit of Vibes' rock in the strait (wilds/layout.ts STATUE).
  { x: 320, z: -60, hx: 0, hz: 0, r: 24, name: "Spirit of Vibes" },
  { x: 140, z: 252, hx: 0, hz: 0, r: 36, name: "Ashram" },
  { x: 140, z: -400, hx: 0, hz: 0, r: 45.8, name: "Placida" },
  { x: -340, z: -300, hx: 0, hz: 0, r: 35.5, name: "The Rock" },
  { x: -492, z: -134, hx: 0, hz: 0, r: 47.5, name: "Penguin Point" },
  { x: -240, z: 240, hx: 0, hz: 0, r: 24.8, name: "Vibe FM" },
  { x: 285, z: 100, hx: 0, hz: 0, r: 51.2, name: "Vibe Circus" },
  { x: -262, z: 129, hx: 60, hz: 50, r: 4, name: "Vibe Hill" },
  // Vibe Park (src/city/park/layout.ts PARK_AT, ISLE): the theme park island.
  { x: 285, z: 325, hx: 50, hz: 35, r: 45, name: "Vibe Park" },
];
/**
 * Calm water under docks, piers and platforms.
 *
 * Everything built at the waterline (the Sub Pen, the marina's pontoons,
 * island piers, the ferry landings) sits a few tens of centimetres above
 * mean sea level, and the open swell is well over a metre peak to trough. So
 * the crests rose straight up through every deck, and anyone standing on one
 * was told by the swim check that the sea had come up round their knees:
 * they dropped into a swim stroke on dry planks.
 *
 * A harbour is calm because something shelters it, and that is what this
 * is: a field, 1 on and around anything standing in the water near sea
 * level, fading to 0 over open water, that scales the swell and the swash
 * down to nothing. It is built from the collision boxes themselves
 * (`calmRectsFromBoxes`), so a new pier anywhere is covered with no list to
 * keep. The water mesh is coarse out at sea (34 m between rings past 640 m),
 * and a deck between two vertices takes its height from both, so the fully
 * calm pad grows with that spacing (`meshSpacing`).
 *
 * The field is one small texture for the shader and the same bytes on the
 * CPU for `seaSurfaceAt`, sampled the same bilinear way, so a moored boat and
 * the water it sits in agree.
 */
export interface CalmRect { minX: number; maxX: number; minZ: number; maxZ: number }
export interface CalmField { x0: number; z0: number; cell: number; w: number; h: number; data: Uint8Array }

/** Highest a crest can reach: deep swell at its shoaling peak, plus the swash. */
export const MAX_CREST = SWELL_SUM * 1.55 + SWASH;

/** Rough distance between water vertices at this distance from the origin. */
export function meshSpacing(r: number, lowDetail = false) {
  if (r < 380) return lowDetail ? 4.5 : 2.6;
  if (r < 640) return lowDetail ? 18 : 10;
  if (r < 1300) return lowDetail ? 60 : 34;
  return 200;
}

/**
 * The boxes that stand in the sea low enough for the swell to reach: a top
 * between just under sea level and the highest crest, with water under some
 * part of it. Islands and the city plate are dry by the bed, so their
 * buildings never count; a pier off an island does.
 */
export function calmRectsFromBoxes(boxes: ReadonlyArray<{ minX: number; maxX: number; minZ: number; maxZ: number; height: number; base: number }>): CalmRect[] {
  const out: CalmRect[] = [];
  for (const b of boxes) {
    if (!(b.height > -0.4 && b.height < MAX_CREST + 0.4)) continue;
    const wx = b.maxX - b.minX;
    const wz = b.maxZ - b.minZ;
    // Degenerate (a moving deck not placed yet) or absurd (a whole world's floor).
    if (!(wx > 0.05 && wz > 0.05) || wx > 400 || wz > 400) continue;
    let wet = false;
    for (let i = 0; i <= 4 && !wet; i++) {
      for (let j = 0; j <= 4 && !wet; j++) {
        const x = b.minX + (wx * i) / 4;
        const z = b.minZ + (wz * j) / 4;
        if (-bedHeight(x, z) > 0.25) wet = true;
      }
    }
    if (wet) out.push({ minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ });
  }
  return out;
}

/** Bake rectangles into a calm field (null when there is nothing to calm). */
export function buildCalmField(rects: ReadonlyArray<CalmRect>, lowDetail = false, cell = 2): CalmField | null {
  if (!rects.length) return null;
  const FADE = 26;
  const pads = rects.map((r) => {
    const far = Math.max(
      Math.hypot(r.minX, r.minZ), Math.hypot(r.maxX, r.minZ),
      Math.hypot(r.minX, r.maxZ), Math.hypot(r.maxX, r.maxZ),
    );
    return 3 + meshSpacing(far, lowDetail);
  });
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  rects.forEach((r, i) => {
    const m = pads[i] + FADE + cell;
    x0 = Math.min(x0, r.minX - m); x1 = Math.max(x1, r.maxX + m);
    z0 = Math.min(z0, r.minZ - m); z1 = Math.max(z1, r.maxZ + m);
  });
  const w = Math.ceil((x1 - x0) / cell);
  const h = Math.ceil((z1 - z0) / cell);
  const data = new Uint8Array(w * h);
  rects.forEach((r, k) => {
    const pad = pads[k];
    const reach = pad + FADE;
    const i0 = Math.max(0, Math.floor((r.minX - reach - x0) / cell));
    const i1 = Math.min(w - 1, Math.ceil((r.maxX + reach - x0) / cell));
    const j0 = Math.max(0, Math.floor((r.minZ - reach - z0) / cell));
    const j1 = Math.min(h - 1, Math.ceil((r.maxZ + reach - z0) / cell));
    for (let j = j0; j <= j1; j++) {
      const z = z0 + (j + 0.5) * cell;
      const dz = Math.max(r.minZ - z, 0, z - r.maxZ);
      for (let i = i0; i <= i1; i++) {
        const x = x0 + (i + 0.5) * cell;
        const dx = Math.max(r.minX - x, 0, x - r.maxX);
        const v = 1 - smoothstep(pad, reach, Math.hypot(dx, dz));
        const b = Math.round(v * 255);
        const o = j * w + i;
        if (b > data[o]) data[o] = b;
      }
    }
  });
  return { x0, z0, cell, w, h, data };
}

let calmField: CalmField | null = null;
/** Install the field `seaSurfaceAt` reads. The ocean's `setCalm` calls this. */
export function setSeaCalm(f: CalmField | null) {
  calmField = f;
}

/** 0 over open water, 1 at a dock. Bilinear between texel centres, like the GPU. */
export function calmAt(x: number, z: number) {
  const f = calmField;
  if (!f) return 0;
  const u = (x - f.x0) / f.cell - 0.5;
  const v = (z - f.z0) / f.cell - 0.5;
  if (u < -0.5 || v < -0.5 || u > f.w - 0.5 || v > f.h - 0.5) return 0;
  const i = Math.max(0, Math.min(f.w - 1, Math.floor(u)));
  const j = Math.max(0, Math.min(f.h - 1, Math.floor(v)));
  const i2 = Math.min(f.w - 1, i + 1);
  const j2 = Math.min(f.h - 1, j + 1);
  const fu = Math.max(0, Math.min(1, u - i));
  const fv = Math.max(0, Math.min(1, v - j));
  const d = f.data;
  const a = d[j * f.w + i] + (d[j * f.w + i2] - d[j * f.w + i]) * fu;
  const b = d[j2 * f.w + i] + (d[j2 * f.w + i2] - d[j2 * f.w + i]) * fu;
  return (a + (b - a) * fv) / 255;
}

/** Shoal slope out from an island's waterline, and its cap under the island. */
const ISLAND_SLOPE = 0.12;
const ISLAND_CAP = 0.4;

/** The bed as the islands alone would make it; -Infinity far from all of them. */
export function islandBed(x: number, z: number) {
  // d is metres of depth the slope has gained by here, per island.
  let d = Infinity;
  for (const i of SEA_ISLANDS) {
    const qx = Math.max(Math.abs(x - i.x) - i.hx, 0);
    const qz = Math.max(Math.abs(z - i.z) - i.hz, 0);
    d = Math.min(d, (Math.hypot(qx, qz) - i.r) * (i.slope ?? ISLAND_SLOPE));
  }
  return Math.min(ISLAND_CAP, -d);
}

/** Signed distance out past the city plate's edge, in metres. */
export function shoreDist(x: number, z: number) {
  const qx = Math.abs(x) / CITY_HALF;
  const qz = Math.abs(z) / CITY_HALF;
  const m = Math.max(qx, qz, 1e-4);
  // p-norm normalised by the max first: (q/m)^16 can never overflow, which
  // matters because this is evaluated out at the 2.6 km horizon too.
  const n = m * Math.pow(Math.pow(qx / m, 16) + Math.pow(qz / m, 16), 0.0625);
  return (n - 1) * CITY_HALF + scallop(x, z);
}

/** Metres of dry sand between the plate edge and the mean waterline. */
function beachWidth(x: number, z: number) {
  return (
    BEACH_BASE *
    (1 +
      0.34 * Math.sin(x * 0.0121 + z * 0.0074 + 0.6) +
      0.22 * Math.sin(x * 0.0053 - z * 0.0169 + 2.4) +
      0.12 * Math.sin((x - z) * 0.0281 + 5.1))
  );
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Ground height as the *water* sees it: the city plate is dry land, so the
 * sea never renders over downtown and never fights the asphalt for the depth
 * buffer. `sandHeight` below differs only inside the plate, where the sand
 * mesh has to duck under it instead.
 */
export function bedHeight(x: number, z: number) {
  const s = shoreDist(x, z);
  if (s <= 0) return 0.8;
  const plate = plateBed(x, z, s);
  // Far out (past the berm) the islands raise the floor. Never inside the
  // beach: the plate's own profile is the truth there.
  return s > beachWidth(x, z) ? Math.max(plate, islandBed(x, z)) : plate;
}

function plateBed(x: number, z: number, s: number) {
  const W = beachWidth(x, z);
  const u = s / W;
  // The berm: flush with the road, up to a crest around a third of the way
  // out, back to sea level exactly at the waterline.
  if (u < 1) return BERM * smoothstep(0, 0.3, u) * (1 - u) * 1.43;
  const e = s - W;
  // A 7% beach face easing into a long shelf. The first cut of this dropped
  // at 23%, which is a plunging shore break: depth went past 3 m within 25 m
  // of the sand, so the entire surf zone — where the swell shoals, steepens
  // and turns white — was a band too narrow to see from anywhere.
  return -(1.6 * (1 - Math.exp(-e / 60)) + 0.045 * e);
}

/**
 * The bed as the *water* must see it: the dune is a barrier.
 *
 * `bedHeight` alone is not enough, because the berm comes back down to road
 * level as it meets the asphalt — so the swash lift, which raises local sea
 * level by 30 cm everywhere near the coast, found the low ground on the
 * LANDWARD side of the dune and drew a strip of sea lapping at the kerb, cut
 * off from the actual ocean by a metre of sand. Water only reaches a point if
 * nothing higher stands between it and the sea, and on this profile the only
 * thing that can is the crest. So seal everything shorewards of it.
 */
export function waterBedHeight(x: number, z: number) {
  const s = shoreDist(x, z);
  if (s <= 0) return 0.8;
  // 1 landward of the crest, 0 seaward of it. Guarded rather than a bare
  // `max`, because seaward of the crest the bed is NEGATIVE and max(bed, 0)
  // would flatten the whole sea floor to the waterline.
  const seal = 1 - smoothstep(0.3, 0.44, s / beachWidth(x, z));
  const bed = bedHeight(x, z);
  return seal > 0 ? Math.max(bed, seal) : bed;
}

/** Ground height as the *sand mesh* is built: dips under the plate rather than over it. */
function sandHeight(x: number, z: number) {
  const s = shoreDist(x, z);
  if (s <= 0) return -0.15 + 0.15 * smoothstep(-5, 0, s);
  // 2 cm proud of the asphalt so the seam is a step, not a coplanar band of
  // z-fighting.
  return bedHeight(x, z) + 0.02;
}

/**
 * Walkable ground for the player, or null where the ordinary y=0 plate should
 * win. Only the dry berm is returned: past the waterline the sand is under
 * water, and `CollisionWorld` floors everything at sea level anyway, so
 * wading out stays exactly as forgiving as it was before there was a beach.
 */
export function beachHeightAt(x: number, z: number): number | null {
  const s = shoreDist(x, z);
  if (s <= 0 || s >= beachWidth(x, z)) return null;
  return Math.max(0, bedHeight(x, z));
}

/** Water depth at a point, in metres. Zero or less means dry land. */
export function waterDepthAt(x: number, z: number) {
  return -bedHeight(x, z);
}

/**
 * The sea surface, for anything that has to float on it.
 *
 * A partial mirror of the shader: the swash lift, plus the three longest
 * Gerstner waves, which between them carry about 80% of the vertical motion.
 * The short chop is left out deliberately — a swimmer bobbing to a 7 m wave
 * would judder, and nobody can see a 5 cm disagreement between where a body
 * sits and where the water is drawn.
 *
 * Kept beside the shader constants it copies, and covered by the same test, so
 * retuning the swell in one place and not the other shows up as a failure
 * rather than as a swimmer riding twenty centimetres above the water.
 */
export function seaSurfaceAt(x: number, z: number, t: number) {
  const depth = -bedHeight(x, z);
  if (depth <= 0) return 0;
  const sd = shoreDist(x, z) - beachWidth(x, z);
  let y = 0;
  const still = 1 - calmAt(x, z);
  if (still <= 0) return Math.max(0, -depth + 0.09);
  const near = (1 - smoothstep(0, 90, sd)) * still;
  if (near > 0) {
    const along =
      Math.sin(x * 0.021 + z * 0.013) * 1.7 + Math.sin(x * 0.009 - z * 0.026 + 1.7) * 1.3;
    const ph = t * 0.72 - sd * 0.075 + along;
    y += SWASH * (Math.sin(ph) * 0.64 + Math.sin(ph * 0.57 + 1.7) * 0.36) * near;
  }
  // The same shoaling curve the vertex shader uses: zero at the waterline,
  // taller through the surf zone, deep-water height offshore.
  const rise = 1 + 0.55 * Math.exp(-Math.pow((depth - 4.5) / 3.2, 2));
  const att = smoothstep(0.05, 2.6, depth) * rise * still;
  for (let i = 0; i < 3; i++) {
    const w = WAVES[i];
    const k = (2 * Math.PI) / w.len;
    const omega = Math.sqrt(9.81 * k);
    const len = Math.hypot(w.dx, w.dz);
    const phase = k * ((w.dx / len) * x + (w.dz / len) * z) - omega * t;
    y += w.amp * att * Math.sin(phase);
  }
  // Clamped to the seabed exactly as the vertex shader clamps it. Without
  // this the swell's trough reports a surface below the sand in the shallows,
  // and anything floating on the answer is told it is standing on dry land.
  return Math.max(y, -depth + 0.09);
}

/**
 * The Gerstner set: a long swell out of the south-west with four shorter
 * trains crossing it, so no single wavelength ever reads as "the" wave.
 * Phase speed is the deep-water relation w = sqrt(g·k), which is why the
 * 118 m swell walks across the bay four times faster than the 7 m chop —
 * pick the speeds by hand and the sea looks like a scrolling texture.
 */
const WAVES: Array<{ len: number; amp: number; steep: number; dx: number; dz: number }> = [
  { len: 118, amp: 0.62, steep: 0.72, dx: 0.88, dz: 0.47 },
  { len: 71, amp: 0.4, steep: 0.75, dx: 0.55, dz: -0.84 },
  { len: 41, amp: 0.3, steep: 0.82, dx: 0.97, dz: 0.24 },
  { len: 23, amp: 0.2, steep: 0.86, dx: 0.21, dz: 0.98 },
  { len: 13, amp: 0.14, steep: 0.9, dx: -0.68, dz: 0.73 },
  // Nothing shorter than this is displaced. The mesh resolves about 2.5 m at
  // the shore, and a 7 m wave sampled that coarsely does not read as a 7 m
  // wave — it reads as slow rolling blobs, which is what the sea looked like
  // for two passes. Everything below 13 m lives in the fragment normals
  // instead, where the sampling rate is the screen.
];

/**
 * The terrain functions again, in GLSL. Same constants, same sines, same
 * order of operations — if you change one side, change the other.
 */
/** The islands' shoals (see SEA_ISLANDS), baked in as constants. */
const ISLAND_GLSL = [
  "  float islandBed(vec2 p){",
  "    float d = 1e6;",
  "    vec2 q;",
  ...SEA_ISLANDS.map(
    (i) =>
      "    q = max(abs(p - vec2(" + i.x.toFixed(1) + ", " + i.z.toFixed(1) + ")) - vec2(" + i.hx.toFixed(1) + ", " + i.hz.toFixed(1) +
      "), 0.0); d = min(d, (length(q) - " + i.r.toFixed(2) + ") * " + (i.slope ?? ISLAND_SLOPE).toFixed(3) + ");",
  ),
  "    return min(" + ISLAND_CAP.toFixed(2) + ", -d);",
  "  }",
].join("\n");

/** The calm field (see CalmField), for both water shaders. */
const CALM_GLSL = /* glsl */ `
  uniform sampler2D uCalmTex;
  uniform vec4 uCalmBox; // x0, z0, 1 / width in metres, 1 / depth in metres
  float calmAt(vec2 p){
    if (uCalmBox.z <= 0.0) return 0.0;
    vec2 uv = (p - uCalmBox.xy) * uCalmBox.zw;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
    return texture2D(uCalmTex, uv).r;
  }
`;

const TERRAIN_GLSL = /* glsl */ `
  const float CITY_HALF = ${CITY_HALF.toFixed(1)};
  const float BEACH_BASE = ${BEACH_BASE.toFixed(1)};
  const float BERM = ${BERM.toFixed(3)};
  const float SWASH = ${SWASH.toFixed(3)};

  float scallop(vec2 p){
    return sin(p.x * 0.081 + p.y * 0.043) * 1.2
         + sin(p.x * 0.037 - p.y * 0.094 + 2.1) * 0.9
         + sin((p.x + p.y) * 0.026 + 4.3) * 0.7;
  }
  float shoreDist(vec2 p){
    vec2 q = abs(p) / CITY_HALF;
    float m = max(max(q.x, q.y), 1e-4);
    float n = m * pow(pow(q.x / m, 16.0) + pow(q.y / m, 16.0), 0.0625);
    return (n - 1.0) * CITY_HALF + scallop(p);
  }
  float beachWidth(vec2 p){
    return BEACH_BASE * (1.0
      + 0.34 * sin(p.x * 0.0121 + p.y * 0.0074 + 0.6)
      + 0.22 * sin(p.x * 0.0053 - p.y * 0.0169 + 2.4)
      + 0.12 * sin((p.x - p.y) * 0.0281 + 5.1));
  }
  /**
   * Split from bedHeight so a caller that already has s and W does not pay
   * for them twice. Both shaders need the bed AND the local sea level, and
   * each of those wanted its own shoreDist (two pow, three sin) and its own
   * beachWidth (three sin) — for every vertex and every fragment of a
   * full-screen ocean.
   */
  float bedFrom(float s, float W){
    if (s <= 0.0) return 0.8;
    float u = s / W;
    if (u < 1.0) return BERM * smoothstep(0.0, 0.3, u) * (1.0 - u) * 1.43;
    float e = s - W;
    return -(1.6 * (1.0 - exp(-e / 60.0)) + 0.045 * e);
  }
  float bedHeight(vec2 p){
    return bedFrom(shoreDist(p), beachWidth(p));
  }
${ISLAND_GLSL}
  /**
   * The bed as the water must see it: the dune is a barrier. The berm comes
   * back down to road level where it meets the asphalt, and the swash lift
   * duly found that low ground and drew sea lapping at the kerb, cut off from
   * the ocean by a metre of sand. Water only reaches a point if nothing higher
   * stands between it and the sea; here that is the crest, so seal everything
   * shorewards of it.
   */
  float waterBed(vec2 p, float s, float W){
    if (s <= 0.0) return 0.8;
    if (s > W) return max(bedFrom(s, W), islandBed(p));
    // 1 landward of the crest, 0 seaward. Guarded rather than a bare max:
    // seaward of the crest the bed is NEGATIVE, and max(bed, 0.0) would
    // flatten the entire sea floor up to the waterline.
    float seal = 1.0 - smoothstep(0.3, 0.44, s / W);
    float bed = bedFrom(s, W);
    return seal > 0.0 ? max(bed, seal) : bed;
  }

  /**
   * Where the incoming sets are, as a phase, and the local sea level that
   * follows from it. Out in the bay the sea is flat zero; within ninety
   * metres of the beach it rises and falls as each set arrives, dragging the
   * waterline up the sand and back down again.
   *
   * Keyed off shoreDist, whose iso-lines ARE the coastline — so the bands
   * this drives arrive parallel to the beach whichever way the beach faces,
   * which is the one thing that makes a surf line look refracted rather than
   * pasted on. Two beating periods give sets: a big one every few waves
   * instead of a metronome.
   */
  float surfPhase(vec2 p, float t, float sd){
    // The along-shore offset is what stops the whole coast breaking at once.
    // Without it every set arrives everywhere simultaneously and the surf
    // reads as a white halo ringing the island rather than as waves: real
    // sets land in arcs, a few hundred metres of beach at a time.
    float along = sin(p.x * 0.021 + p.y * 0.013) * 1.7
                + sin(p.x * 0.009 - p.y * 0.026 + 1.7) * 1.3;
    return t * 0.72 - sd * 0.075 + along;
  }
  float surfSwell(float ph){
    return sin(ph) * 0.64 + sin(ph * 0.57 + 1.7) * 0.36;
  }
  float seaFrom(vec2 p, float t, float sd){
    float near = 1.0 - smoothstep(0.0, 90.0, sd);
    if (near <= 0.0) return 0.0;
    return SWASH * surfSwell(surfPhase(p, t, sd)) * near;
  }

  /**
   * How tall the swell is allowed to be here. Zero at the waterline, roughly
   * double in four metres of water — the surf zone — and back to its
   * deep-water height offshore.
   */
  float shoalAtten(float depth){
    float rise = 1.0 + 0.55 * exp(-pow((depth - 4.5) / 3.2, 2.0));
    return smoothstep(0.05, 2.6, depth) * rise;
  }
`;

/** The Gerstner sum, emitted with the wave table baked in as constants. */
function gerstnerGLSL() {
  const lines = WAVES.map((w) => {
    const k = (2 * Math.PI) / w.len;
    const omega = Math.sqrt(9.81 * k);
    const len = Math.hypot(w.dx, w.dz);
    const dx = (w.dx / len).toFixed(5);
    const dz = (w.dz / len).toFixed(5);
    return `  gerstnerWave(p, t, att, lod, vec2(${dx}, ${dz}), ${k.toFixed(6)}, ${w.amp.toFixed(
      4,
    )}, ${w.steep.toFixed(3)}, ${omega.toFixed(5)}, ${w.len >= 20 ? "1.0" : "0.0"}, disp, dPdx, dPdz, fold);`;
  });
  return /* glsl */ `
  void gerstnerWave(
    vec2 p, float t, float att, float lod, vec2 dir, float k, float amp,
    float steep, float omega, float big,
    inout vec3 disp, inout vec3 dPdx, inout vec3 dPdz, inout float fold
  ){
    // Short waves are dropped in the distance rather than aliased into a
    // grey shimmer; the long swell is kept everywhere so the horizon still
    // has a shape to it.
    float a = amp * att * mix(lod, 1.0, big);
    float ph = k * dot(dir, p) - omega * t;
    float c = cos(ph), s = sin(ph);
    float qa = steep * a;
    disp += vec3(qa * dir.x * c, a * s, qa * dir.y * c);
    float ka = k * a;
    dPdx += vec3(-steep * dir.x * dir.x * ka * s, dir.x * ka * c, -steep * dir.x * dir.y * ka * s);
    dPdz += vec3(-steep * dir.x * dir.y * ka * s, dir.y * ka * c, -steep * dir.y * dir.y * ka * s);
    fold += steep * ka * s;
  }

  void gerstner(vec2 p, float t, float att, float lod, out vec3 disp, out vec3 nrm, out float fold){
    disp = vec3(0.0);
    vec3 dPdx = vec3(1.0, 0.0, 0.0);
    vec3 dPdz = vec3(0.0, 0.0, 1.0);
    fold = 0.0;
${lines.join("\n")}
    nrm = normalize(cross(dPdz, dPdx));
    // Into roughly [-1, 1]. The raw sum is Sum(Q*k*A*sin), which for this wave
    // set tops out near 0.17 — thresholding that directly is how the first
    // pass ended up with no whitecaps anywhere at all.
    fold /= 0.17;
  }
  `;
}

/**
 * A shared sky-gradient lookup, matching the dome in City.tsx exactly. The
 * water reflects the sky it is actually standing under; when the two drift
 * apart — and they did, for a while, at dusk — the horizon line turns into a
 * visible join.
 */
const SKY_GLSL = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uGround;
  uniform vec3 uSun;
  uniform vec3 uSunColor;
  uniform float uSunPower;
  vec3 skyColor(vec3 d){
    float up = clamp(d.y, -1.0, 1.0);
    vec3 col = up >= 0.0
      ? mix(uHorizon, uZenith, pow(up, 0.42))
      : mix(uHorizon, uGround, pow(-up, 0.6));
    float s = max(dot(d, normalize(uSun)), 0.0);
    col += uSunColor * pow(s, 6.0) * uSunPower;
    col += uSunColor * pow(s, 1.6) * uSunPower * 0.18;
    return col;
  }
`;

/**
 * Hash-based value noise, for foam lace only — never for anything the CPU also
 * computes: the hash rounds differently in float32 and float64, and anything
 * the sand mesh and the water shader BOTH depend on has to agree exactly.
 */
const noiseGLSL = (octaves: number) => /* glsl */ `
  float hash21(vec2 p){
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p){
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }
  float fbm(vec2 p){
    float v = 0.0, a = 0.5;
    for (int i = 0; i < ${octaves}; i++){ v += a * vnoise(p); p *= 2.03; a *= 0.5; }
    return v;
  }
`;

export interface OceanPalette {
  shallow: string;
  deep: string;
  foam: string;
  /** Warm spill from the city's lighting onto the water at night. */
  cityGlow: string;
  /** Multiplier on the sun glitter — 1 in daylight, near nothing at night. */
  sunStrength: number;
}

export const OCEAN_DAY: OceanPalette = {
  shallow: "#43c2c6",
  deep: "#0d3454",
  foam: "#f4fbff",
  cityGlow: "#000000",
  sunStrength: 1,
};

export const OCEAN_NIGHT: OceanPalette = {
  shallow: "#0d2436",
  deep: "#01060c",
  foam: "#9fb9cf",
  cityGlow: "#1c3a4a",
  sunStrength: 0.18,
};

export interface Ocean {
  group: THREE.Group;
  /** Drive the animation. `fog` is copied in each frame so weather carries. */
  update(timeSec: number, fog: THREE.Fog | null): void;
  setPalette(p: OceanPalette): void;
  /** The palette the water is showing, so a sky crossfade can start from it. */
  getPalette(): OceanPalette;
  /** Mirror the aurora's panorama in the water; null turns it off. */
  setAurora(tex: THREE.Texture | null, amount: number): void;
  /** Sun lighting for the sand, so the beach reacts to day/night with the city. */
  setSandTint(color: THREE.ColorRepresentation): void;
  /**
   * Calm the sea round everything standing in it near sea level (see
   * CalmField). Call once the world's collision boxes are all in; returns
   * how many structures it found.
   */
  setCalm(boxes: ReadonlyArray<{ minX: number; maxX: number; minZ: number; maxZ: number; height: number; base: number }>): number;
  /**
   * The seabed's material, exposed so things that draw ON it — caustics, so
   * far — can patch it after the fact. Handed out rather than accepting
   * another `patch` option because the underwater layer is built after the
   * ocean and would otherwise need the two constructed in the wrong order.
   */
  bedMaterial: THREE.Material;
  /**
   * Draw the offshore shelf, or don't.
   *
   * It is only ever visible to somebody under the water: from above, the sea
   * is fully opaque by three metres of depth and the shelf starts at seven.
   * Drawing it anyway cost 83% of the frame over open water, measured.
   */
  setDeepBedVisible(on: boolean): void;
  /**
   * Render the sea's underside, or cull it.
   *
   * Only the same viewer who needs the offshore shelf needs this, and for the
   * same reason: it is what you see looking up from below. `side` is raster
   * state in three, not a shader define, so flipping it per frame costs a GL
   * call and never a recompile.
   */
  setUnderside(on: boolean): void;
  dispose(): void;
}

/**
 * A radial grid whose rings are packed where the detail is.
 *
 * Most of the sea is a flat blue nothing seen through 900 m of fog, and all of
 * the interest is in the 200 m band where the swell shoals and breaks — so the
 * rings are 2.5 m apart across the surf zone and 200 m apart at the horizon.
 * A uniform `CircleGeometry` fine enough for the shore would have been three
 * million triangles.
 */
function radialRings(lowDetail: boolean) {
  const rings: number[] = [];
  const step = (from: number, to: number, by: number) => {
    for (let r = from; r < to; r += by) rings.push(r);
  };
  step(140, 190, lowDetail ? 12 : 8);
  step(190, 380, lowDetail ? 4.5 : 2.2);
  step(380, 640, lowDetail ? 18 : 10);
  step(640, 1300, lowDetail ? 60 : 34);
  let r = 1300;
  while (r < 2600) {
    rings.push(r);
    r *= 1.14;
  }
  rings.push(2600);
  return rings;
}

/**
 * Build a mesh from a list of ring radii, with each ring's radius scaled so
 * the ring follows an iso-line of `shoreDist` rather than a circle. For the
 * sand that matters a great deal: it means the inner edge of the beach sits
 * exactly on the plate's edge all the way round instead of cutting corners.
 */
function polarGrid(
  radii: number[],
  segments: number,
  /** Given a direction, how much to scale the nominal radius by. 1 = circle. */
  radiusScale: (cos: number, sin: number) => number,
) {
  const rings = radii.length;
  const cols = segments + 1;
  const pos = new Float32Array(rings * cols * 3);
  const idx: number[] = [];
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < cols; j++) {
      const a = (j / segments) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const r = radii[i] * radiusScale(c, s);
      const o = (i * cols + j) * 3;
      pos[o] = c * r;
      pos[o + 1] = 0;
      pos[o + 2] = s * r;
    }
  }
  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < segments; j++) {
      const a = i * cols + j;
      const b = a + cols;
      // Wound so the faces point UP. Angle runs +X toward +Z, which is
      // clockwise seen from above in a Y-up right-handed frame, so the
      // obvious (a, b, a+1) order gives a downward normal — and a sea and a
      // beach that are both perfectly, invisibly back-face culled from every
      // camera anyone will ever put in this world.
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  return geo;
}

/** Sand grain and ripple, as one tiling canvas used for both colour and bump. */
function sandTexture() {
  const S = 256;
  const cv = document.createElement("canvas");
  cv.width = cv.height = S;
  const g = cv.getContext("2d")!;
  // Tileable value noise: a coarse lattice sampled with wrap-around, so the
  // tile seams do not show up as a grid from the air.
  const lattice = (n: number, seed: number) => {
    const v: number[] = [];
    let h = seed;
    for (let i = 0; i < n * n; i++) {
      h = (h * 1664525 + 1013904223) >>> 0;
      v.push(h / 4294967296);
    }
    return (x: number, y: number) => {
      const fx = x * n;
      const fy = y * n;
      const ix = Math.floor(fx) % n;
      const iy = Math.floor(fy) % n;
      const tx = fx - Math.floor(fx);
      const ty = fy - Math.floor(fy);
      const ex = (ix + 1) % n;
      const ey = (iy + 1) % n;
      const sx = tx * tx * (3 - 2 * tx);
      const sy = ty * ty * (3 - 2 * ty);
      const a = v[iy * n + ix];
      const b = v[iy * n + ex];
      const c = v[ey * n + ix];
      const d = v[ey * n + ex];
      return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
    };
  };
  const n1 = lattice(8, 7);
  const n2 = lattice(24, 91);
  const n3 = lattice(64, 314);
  const img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const v = y / S;
      // Ripples: a low-frequency wave field, warped by the coarse lattice so
      // the bands wander the way wind ripples actually do.
      const warp = n1(u, v) * 2 - 1;
      const ripple = Math.sin((v * 26 + warp * 2.4) * Math.PI * 2) * 0.5 + 0.5;
      const grain = n2(u, v) * 0.55 + n3(u, v) * 0.45;
      // Centred on 1.0, not on a sand colour. The hue lives in the vertex
      // colours; if the texture carries it too, the two multiply and the
      // beach comes out the same value as the asphalt next to it — which is
      // exactly how the first version managed to be invisible from the air.
      const t = 0.94 + ripple * 0.09 + (grain - 0.5) * 0.2;
      const o = (y * S + x) * 4;
      img.data[o] = Math.min(255, 255 * t);
      img.data[o + 1] = Math.min(255, 250 * t);
      img.data[o + 2] = Math.min(255, 240 * t);
      img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export interface OceanOptions {
  /** Shared with the sky dome so the reflection can never disagree with the sky. */
  skyUniforms: {
    uZenith: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uGround: { value: THREE.Color };
    uSun: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uSunPower: { value: number };
  };
  /** Halve the mesh density and drop the fragment detail on small screens. */
  lowDetail?: boolean;
  /** Snow accumulation, if the world has weather — the beach takes it too. */
  snow?: { patch(m: THREE.Material | THREE.Material[] | null | undefined): void };
}

export function buildOcean({ skyUniforms, lowDetail = false, snow }: OceanOptions): Ocean {
  const group = new THREE.Group();
  const trash: Array<{ dispose(): void }> = [];
  const segments = lowDetail ? 320 : 576;

  // ---- Seabed and beach ------------------------------------------------
  // One mesh: dry dune, beach face and the shelf under the shallows, so the
  // sand you can see through the water is the same sand you walk on.
  const sandRadii: number[] = [];
  for (let s = -9; s < 78; s += lowDetail ? 3 : 1.6) sandRadii.push(s);
  for (let s = 78; s <= 210; s += lowDetail ? 16 : 9) sandRadii.push(s);
  /**
   * The offshore shelf, and the reason it goes out this far.
   *
   * `bedHeight` is analytic and keeps descending forever, but the MESH used to
   * stop at 210 m out — which was invisible and free right up until you could
   * dive. Then it became: swim 250 m offshore, aim down, sink twelve metres and
   * land, standing, on nothing. The floor was there for the physics and for the
   * water's depth term, and there was simply no geometry to draw. Caustics on a
   * seabed that does not exist look exactly like caustics that are broken.
   *
   * Ten coarse rings out to 760 m. Underwater visibility is forty metres, so
   * nobody will ever resolve the spacing; they will only notice whether there
   * is a bottom.
   */
  /** Index of the last ring of the near mesh; the deep mesh starts on it. */
  const deepFrom = sandRadii.length - 1;
  for (let s = 210; s <= 760; s += lowDetail ? 110 : 55) sandRadii.push(s);
  // The ring at parameter s has to land where shoreDist == s, and shoreDist is
  // the p=16 norm — so scale each direction by the inverse of that norm.
  const pnorm = (c: number, s: number) => Math.pow(Math.pow(Math.abs(c), 16) + Math.pow(Math.abs(s), 16), 0.0625);
  const radiusOf = (s: number) => CITY_HALF + s;
  const buildBed = (rings: number[]) =>
    polarGrid(rings.map(radiusOf), segments, (c, s) => 1 / pnorm(c, s));
  /**
   * Two meshes, one material, sharing a ring.
   *
   * The offshore shelf exists so a diver has a floor. Seen from ABOVE the
   * water it is behind sea that is fully opaque by three metres of depth — the
   * shelf starts at seven — so every triangle of it is drawn and then painted
   * over. That was free when there was no shelf and it is not free now:
   * measured on the same scene, adding it took a frame over open water from
   * 538 ms to 986 ms. Eighty-three percent, to draw a seabed nobody can see.
   *
   * So it is split off and switched by `setDeepBedVisible`, which the world
   * ties to whether the camera is under the surface. The two share their
   * boundary ring (`deepFrom` is an index into one list, used as the last of
   * the near rings and the first of the deep ones) so the seam is exact rather
   * than nearly — a crack in the seabed is a hole through to the sky.
   */
  const sandGeo = buildBed(sandRadii.slice(0, deepFrom + 1));
  const deepGeo = buildBed(sandRadii.slice(deepFrom));
  /** Heights, vertex colours and planar UVs. Run over both halves of the bed. */
  const dressBed = (geo: THREE.BufferGeometry) => {
    const pos = geo.getAttribute("position") as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const uv = new Float32Array(pos.count * 2);
    const dry = new THREE.Color("#f0dcb0");
    const wet = new THREE.Color("#947951");
    const sunk = new THREE.Color("#31544f");
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = sandHeight(x, z);
      pos.setY(i, y);
      // Dry, damp and drowned. The damp band is narrow on purpose: a wide
      // gradient looks like a stain, a narrow one looks like the tide.
      tmp.copy(wet).lerp(dry, smoothstep(-0.05, 0.55, y));
      tmp.lerp(sunk, smoothstep(0.2, 5.5, -y));
      // A little patchiness so the ring is not one flat swatch from the air.
      const v = 1 + 0.07 * Math.sin(x * 0.13 + z * 0.09) + 0.05 * Math.sin(x * 0.041 - z * 0.057 + 2.2);
      colors[i * 3] = tmp.r * v;
      colors[i * 3 + 1] = tmp.g * v;
      colors[i * 3 + 2] = tmp.b * v;
      // Planar UVs in world metres, so the grain does not smear along the
      // polar rings the way a radial UV would.
      uv[i * 2] = x;
      uv[i * 2 + 1] = z;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geo.computeVertexNormals();
  };
  dressBed(sandGeo);
  dressBed(deepGeo);
  const sandTex = sandTexture();
  sandTex.repeat.set(0.16, 0.16);
  const sandMat = new THREE.MeshStandardMaterial({
    map: sandTex,
    bumpMap: sandTex,
    bumpScale: 0.85,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0,
    // The sand runs a few metres UNDER the city plate so the seam is hidden,
    // and from six hundred metres up the depth buffer cannot tell the two
    // apart — the island's whole rim shimmered. Pushed away rather than
    // pulled forward: where they overlap, the asphalt is the one that should
    // win. Out past the kerb there is nothing to fight, so it costs nothing.
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 4,
  });
  // Snow lies on the beach too — a white shoreline against dark water is
  // most of what says the whole world got cold, not just the streets.
  snow?.patch(sandMat);
  const sand = new THREE.Mesh(sandGeo, sandMat);
  sand.receiveShadow = true;
  group.add(sand);
  const deepBed = new THREE.Mesh(deepGeo, sandMat);
  // No shadows out here: it is seven metres under water at its shallowest and
  // the only light reaching it has already been through the surface.
  deepBed.receiveShadow = false;
  deepBed.visible = false;
  group.add(deepBed);
  trash.push(sandGeo, deepGeo, sandMat, sandTex);

  // ---- The sea ---------------------------------------------------------
  const uniforms = {
    uTime: { value: 0 },
    uShallow: { value: new THREE.Color(OCEAN_DAY.shallow) },
    uDeep: { value: new THREE.Color(OCEAN_DAY.deep) },
    uFoam: { value: new THREE.Color(OCEAN_DAY.foam) },
    uCityGlow: { value: new THREE.Color(OCEAN_DAY.cityGlow) },
    uSunStrength: { value: OCEAN_DAY.sunStrength },
    uFogColor: { value: new THREE.Color("#cfe6f5") },
    uFogNear: { value: 170 },
    uFogFar: { value: 1100 },
    uDetail: { value: lowDetail ? 0.55 : 1 },
    // The aurora's panorama, mirrored in the sea. Black and off until the
    // Aurora sky hands one over (src/city/aurora.ts).
    uAuroraTex: { value: BLACK_TEX as THREE.Texture },
    uAuroraAmt: { value: 0 },
    // Calm water round docks and piers; off until `setCalm` hands a field over.
    uCalmTex: { value: BLACK_TEX as THREE.Texture },
    uCalmBox: { value: new THREE.Vector4(0, 0, 0, 0) },
    // Shared objects, not copies: day/night and the weather system mutate
    // these in place and the sea follows without anyone wiring it up.
    uZenith: skyUniforms.uZenith,
    uHorizon: skyUniforms.uHorizon,
    uGround: skyUniforms.uGround,
    uSun: skyUniforms.uSun,
    uSunColor: skyUniforms.uSunColor,
    uSunPower: skyUniforms.uSunPower,
  };

  const waterMat = new THREE.ShaderMaterial({
    uniforms,
    // Starts empty: the underside is compiled in on demand by `setUnderside`.
    defines: {} as Record<string, string>,
    transparent: true,
    depthWrite: false,
    fog: false,
    /**
     * Two-sided only while somebody is under it — see `setUnderside`.
     *
     * Faces are wound upward, so single-sided the entire ocean is culled away
     * the moment the camera drops below the waterline: you swim down and the
     * sky is still there, through the water, because there is no water. The
     * underside is a genuinely different surface (see `gl_FrontFacing` in the
     * fragment shader) and it has to exist.
     *
     * But leaving it two-sided from ABOVE is not free, which is what the
     * comment here used to claim. A flat sheet seen from overhead has no back
     * faces; a Gerstner sea seen at a grazing angle out to the horizon is
     * nothing like flat, and the far side of every wave is back-facing. Culling
     * normally throws all of those away before they are shaded, and this
     * fragment shader — fbm noise, a sky sample, four kinds of foam — is one of
     * the most expensive in the world. Measured over open water, turning
     * culling off cost about a fifth of the frame.
     */
    side: THREE.FrontSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying float vFold;
      varying float vCrest;
      varying float vCamDist;
      ${TERRAIN_GLSL}
      ${CALM_GLSL}
      ${gerstnerGLSL()}
      void main(){
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vec2 p = wp.xz;
        float t = uTime;
        float s = shoreDist(p);
        float W = beachWidth(p);
        // Docks and piers shelter the water round them (see CalmField).
        float still = 1.0 - calmAt(p);
        float sea = seaFrom(p, t, s - W) * still;
        float bed = waterBed(p, s, W);
        float depth = sea - bed;
        float att = shoalAtten(depth) * still;
        vCamDist = length(cameraPosition - vec3(p.x, 0.0, p.y));
        float lod = 1.0 - smoothstep(220.0, 1100.0, vCamDist);
        vec3 disp, nrm; float fold;
        gerstner(p, t, att, lod, disp, nrm, fold);
        wp.xz += disp.xz;
        // Never let the trough cut below the sand it is sitting on — the
        // shore would show a ring of seabed poking through the water every
        // time a set drained back out.
        wp.y = max(sea + disp.y, bed + 0.09);
        vWorld = wp.xyz;
        vNormal = nrm;
        vFold = fold;
        vCrest = att > 0.001 ? disp.y / (${SWELL_SUM.toFixed(3)} * att) : 0.0;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uShallow;
      uniform vec3 uDeep;
      uniform vec3 uFoam;
      uniform vec3 uCityGlow;
      uniform float uSunStrength;
      uniform vec3 uFogColor;
      uniform float uFogNear;
      uniform float uFogFar;
      uniform float uDetail;
      uniform sampler2D uAuroraTex;
      uniform float uAuroraAmt;
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying float vFold;
      varying float vCrest;
      varying float vCamDist;
      ${SKY_GLSL}
      ${noiseGLSL(lowDetail ? 3 : 4)}
      ${TERRAIN_GLSL}
      ${CALM_GLSL}
      void main(){
        float t = uTime;
        vec2 p = vWorld.xz;
        // Re-derived rather than interpolated: the waterline is a hard-ish
        // edge and a 2.5 m triangle's worth of lerp turns it to mush.
        float sd0 = shoreDist(p);
        float W = beachWidth(p);
        float still = 1.0 - calmAt(p);
        float sea = seaFrom(p, t, sd0 - W) * still;
        float bed = waterBed(p, sd0, W);
        float depth = sea - bed;

        // ---- normal ----------------------------------------------------
        vec3 n = normalize(vNormal);
        // Gated on depth only enough to stop ripples appearing on wet sand.
        // The first cut faded them out below 1.6 m, which on a 7% beach face
        // is the nearest thirty metres of water — the whole foreground from a
        // camera standing in the shallows, and it came out as flat teal paint.
        // The swell genuinely does die at the shore; the surface texture does
        // not.
        float det = uDetail * (1.0 - smoothstep(70.0, 620.0, vCamDist)) * smoothstep(0.04, 0.6, depth);
        if (det > 0.001) {
          // Fine chop, as a gradient rather than displacement: it costs two
          // cosines instead of another pass over 90k vertices, and at this
          // scale nobody can tell the surface is not actually moving.
          vec2 g = vec2(0.0);
          g += vec2(0.55, 0.31) * cos(dot(p, vec2(0.55, 0.31)) - t * 2.9) * 0.105;
          g += vec2(-0.37, 0.72) * cos(dot(p, vec2(-0.37, 0.72)) + t * 3.4) * 0.088;
          g += vec2(0.94, -0.63) * cos(dot(p, vec2(0.94, -0.63)) - t * 4.2) * 0.052;
          g += vec2(1.71, 1.22) * cos(dot(p, vec2(1.71, 1.22)) + t * 5.6) * 0.026;
          g += vec2(2.9, -2.1) * cos(dot(p, vec2(2.9, -2.1)) - t * 7.4) * 0.011;
          n = normalize(n + vec3(-g.x, 0.0, -g.y) * det);
        }

        vec3 V = normalize(cameraPosition - vWorld);
        vec3 L = normalize(uSun);
        float ndv = max(dot(V, n), 0.0);

        // ---- body colour -----------------------------------------------
        vec3 body = mix(uShallow, uDeep, smoothstep(0.3, 11.0, depth));
        // Subsurface: crests lit from behind go green-gold. Weighted by how
        // high this fragment is on its wave, which is why it appears as a
        // rim along the tops of the swell rather than a flat wash.
        float back = pow(max(dot(V, -L) * 0.5 + 0.5, 0.0), 4.0);
        body += uShallow * back * max(vCrest, 0.0) * 0.5 * uSunStrength;
        // Crests catch the light, troughs sit in their own shadow. Cheap, and
        // it is most of what makes a swell read as having a shape at all from
        // a camera two metres above the water.
        body *= 1.0 + clamp(vCrest, -1.0, 1.0) * 0.2;

        // ---- reflection ------------------------------------------------
        // Sampled a good way up the dome rather than right on the horizon.
        // The horizon stop is deliberately the palest colour in the sky (it
        // has to match the fog), so a physically-honest grazing reflection
        // paints the whole bay the colour of haze — technically defensible,
        // and it looked like a photograph of nothing.
        vec3 R = reflect(-V, n);
        R.y = abs(R.y) * 0.62 + 0.14;
        vec3 refl = skyColor(R) * 0.94;
        // The aurora, along the honest reflected ray rather than the lifted
        // one above: it sits low over the horizon, which is exactly where a
        // grazing reflection looks. The swell's normals smear it into the
        // long vertical streaks a lit sky makes on moving water.
        if (uAuroraAmt > 0.001) {
          // Far out, a pixel averages many facets: lean the normal toward
          // flat there, or the fine chop turns the mirror into moire.
          vec3 nA = normalize(mix(n, vec3(0.0, 1.0, 0.0), smoothstep(30.0, 420.0, vCamDist) * 0.85));
          vec3 Ra = reflect(-V, nA);
          float el = asin(clamp(abs(Ra.y), 0.0, 1.0)) / ${AURORA_PANO_ELEV.toFixed(4)};
          vec2 auv = vec2(atan(Ra.z, Ra.x) * 0.15915494 + 0.5, min(el, 1.0));
          refl += texture2D(uAuroraTex, auv).rgb * uAuroraAmt * (1.0 - smoothstep(0.8, 1.0, el));
        }
        // Distance widens the effective normal distribution — a pixel a
        // kilometre out averages hundreds of wave facets — so the far sea
        // never reaches the mirror reflectance its mean normal implies. Only
        // ever a gentle knock-down, though: the first attempt at this rolled
        // the ceiling down to 0.52 and made distant water DARKER than close
        // water, which is backwards, and turned the bay into a dark band
        // pasted under the skyline.
        float rough = smoothstep(150.0, 1600.0, vCamDist);
        float fres = clamp(0.02 + 0.98 * pow(1.0 - ndv, 5.0), 0.0, mix(0.86, 0.74, rough));
        vec3 col = mix(body, refl, fres);

        // ---- sun ---------------------------------------------------------
        // Glittered rather than a clean lobe. A 300-power highlight over
        // vertex-interpolated normals draws the mesh: the polar grid showed
        // straight through the sun path as a diamond moire. Real glitter is
        // thousands of individual facets flashing, so breaking the lobe up
        // with noise is both cheaper and more honest than chasing the
        // tessellation.
        vec3 H = normalize(V + L);
        float nh = max(dot(n, H), 0.0);
        float glint = fbm(p * 1.6 + vec2(t * 0.7, -t * 0.5));
        float spec = pow(nh, 150.0) * 2.6 * (0.35 + 1.1 * smoothstep(0.34, 0.74, glint))
                   + pow(nh, 26.0) * 0.14;
        col += uSunColor * spec * uSunStrength;

        // ---- foam ----------------------------------------------------------
        // Four things, and they read as four things: sets marching in and
        // breaking as shore-parallel lines, the broken water they leave
        // behind, the lace at the swash edge, and whitecaps tearing off steep
        // crests out in the bay.
        //
        // The noise is deliberately COARSE — 17 m and 4.5 m features. The
        // first pass sampled it at 2.4 m and finer, which from any camera
        // more than thirty metres away averages to a flat grey: the entire
        // surf zone came out as one milky band with no broken water in it at
        // all.
        float lace = fbm(p * 0.06 + vec2(t * 0.02, -t * 0.035));
        float lace2 = fbm(p * 0.22 - vec2(t * 0.05, t * 0.04));
        float swell = surfSwell(surfPhase(p, t, sd0 - W)) * still;

        // Whitecaps, stretched ALONG the dominant crest direction. Sampled
        // isotropically they come out as round confetti; a 4:1 stretch across
        // the swell turns them into the torn streaks a wind sea actually has.
        vec2 sw = vec2(0.88, 0.47);
        float capN = fbm(vec2(dot(p, sw) * 0.42, dot(p, vec2(-sw.y, sw.x)) * 0.11) + vec2(t * 0.09, 0.0));
        float caps = smoothstep(0.58, 0.98, vFold) * smoothstep(0.52, 0.76, capN) * smoothstep(2.5, 7.0, depth)
                   * (1.0 - smoothstep(700.0, 1900.0, vCamDist)); // fade out rather than alias into speckle

        // Where a set is steep enough to trip over itself: the rule of thumb
        // is that a wave breaks in about 1.3x its own height, which for this
        // swell is the 1-4 m band.
        float breakZone = smoothstep(4.2, 1.6, depth) * smoothstep(0.05, 1.0, depth);
        float line = smoothstep(0.34, 0.78, swell + vCrest * 0.35);
        float breaking = breakZone * line * (0.35 + 0.75 * lace2);

        // Whitewater keeps going after the break, thinning as it runs in.
        float trail = smoothstep(1.9, 0.12, depth) * (0.25 + 0.55 * max(swell, 0.0)) * (0.1 + 1.2 * lace);

        // The swash edge: brightest right at the instantaneous waterline,
        // torn up by the noise so it is a ragged edge, not a contour line.
        float edge = smoothstep(0.5, 0.02, abs(depth - 0.12)) * (0.22 + 1.2 * lace2);

        float foam = clamp(max(max(caps, breaking), max(edge, trail)), 0.0, 1.0);
        col = mix(col, uFoam, foam * 0.95);

        // Neon spill off the waterfront at night — the cheapest possible
        // stand-in for a reflection of the skyline, and it does most of the
        // work a real one would.
        col += uCityGlow * exp(-max(sd0, 0.0) / 55.0) * (0.35 + fres);

        // ---- the ceiling ---------------------------------------------------
        // Everything above was the sea seen from the air. From underneath it is
        // not the same surface dimmed — it is a different optical object, and
        // the difference has a name.
        //
        // Light can only escape water into air within about 48.6 degrees of
        // straight up; past that the surface is a perfect mirror. So a swimmer
        // looking up sees the ENTIRE sky — horizon to horizon, the whole
        // hemisphere — squeezed into a bright circular window overhead, and
        // outside that circle a dark mirror of the water below. That is
        // Snell's window, it is the single most recognisable thing about being
        // underwater, and it is free: it falls straight out of refract().
        #ifdef UNDERSIDE
        if (!gl_FrontFacing) {
          vec3 I = normalize(vWorld - cameraPosition); // travelling up, out
          float ct = dot(I, n);
          // cos(48.6 deg) = 0.661. Softened either side because the surface is
          // rough: a real window has a shimmering, broken rim, not a stencil.
          float win = smoothstep(0.58, 0.74, ct);

          vec3 rd = refract(I, -n, 1.333);
          // Total internal reflection returns zero; so does the numerically
          // ragged band right at the critical angle. Fall back to straight up
          // rather than sampling the sky along a null vector.
          rd = dot(rd, rd) < 1e-5 ? vec3(I.x, abs(I.y) + 0.35, I.z) : rd;
          vec3 sky = skyColor(normalize(rd));
          // The sun through the window, spread by the surface it came through.
          sky += uSunColor * pow(max(dot(normalize(rd), L), 0.0), 90.0) * 1.6 * uSunStrength;

          // Outside the window: the water below, reflected back down at you.
          // Darker than the body colour and slightly green — it is a second
          // pass through the same water.
          vec3 mirror = mix(uDeep, uShallow, 0.25) * 0.55;
          mirror += uCityGlow * exp(-max(sd0, 0.0) / 55.0) * 0.6;

          vec3 under = mix(mirror, sky, win);
          // Foam is bubbles, and bubbles seen from below are the brightest
          // thing down there — broken sets read as lit patches on the ceiling.
          under = mix(under, uFoam, foam * 0.8);

          float fogU = smoothstep(uFogNear, uFogFar, length(cameraPosition - vWorld));
          under = mix(under, uFogColor, fogU);
          // Opaque, unlike the top: there is no seabed to see THROUGH the
          // ceiling. Still faded out at the waterline so it does not paint a
          // lip of sea over the wet sand at the very edge.
          gl_FragColor = vec4(under, smoothstep(-0.10, 0.25, depth));
          return;
        }
        #endif

        // ---- shoreline and depth alpha -------------------------------------
        // Shallow water is see-through, so the beach you built underneath it
        // is visible through the swell; deep water is not.
        float alpha = mix(0.45, 1.0, smoothstep(0.15, 3.2, depth));
        alpha *= smoothstep(-0.30, 0.10, depth);
        alpha = max(alpha, foam * smoothstep(-0.30, 0.02, depth));
        if (alpha < 0.004) discard;

        float fogF = smoothstep(uFogNear, uFogFar, length(cameraPosition - vWorld));
        col = mix(col, uFogColor, fogF);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  let calmTex: THREE.DataTexture | null = null;
  const waterGeo = polarGrid(radialRings(lowDetail), segments, () => 1);
  waterGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 2700);
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.frustumCulled = false;
  // First in the transparent pass. The sea is the lowest and furthest thing
  // in the world, and with depthWrite off it will happily paint over any
  // transparent sprite drawn before it — clouds, glow rings, weather.
  water.renderOrder = -1;
  group.add(water);
  trash.push(waterGeo, waterMat);

  return {
    group,
    update(timeSec, fog) {
      uniforms.uTime.value = timeSec;
      if (fog) {
        uniforms.uFogColor.value.copy(fog.color);
        uniforms.uFogNear.value = fog.near;
        uniforms.uFogFar.value = fog.far;
      }
    },
    setPalette(pal) {
      uniforms.uShallow.value.set(pal.shallow);
      uniforms.uDeep.value.set(pal.deep);
      uniforms.uFoam.value.set(pal.foam);
      uniforms.uCityGlow.value.set(pal.cityGlow);
      uniforms.uSunStrength.value = pal.sunStrength;
    },
    getPalette() {
      return {
        shallow: "#" + uniforms.uShallow.value.getHexString(),
        deep: "#" + uniforms.uDeep.value.getHexString(),
        foam: "#" + uniforms.uFoam.value.getHexString(),
        cityGlow: "#" + uniforms.uCityGlow.value.getHexString(),
        sunStrength: uniforms.uSunStrength.value,
      };
    },
    setAurora(tex, amount) {
      uniforms.uAuroraTex.value = tex ?? BLACK_TEX;
      uniforms.uAuroraAmt.value = tex ? amount : 0;
    },
    setSandTint(color) {
      sandMat.color.set(color);
    },
    setCalm(boxes) {
      const field = buildCalmField(calmRectsFromBoxes(boxes), lowDetail);
      setSeaCalm(field);
      calmTex?.dispose();
      calmTex = null;
      if (!field) {
        uniforms.uCalmTex.value = BLACK_TEX;
        uniforms.uCalmBox.value.set(0, 0, 0, 0);
        return 0;
      }
      calmTex = new THREE.DataTexture(new Uint8Array(field.data), field.w, field.h, THREE.RedFormat, THREE.UnsignedByteType);
      calmTex.magFilter = THREE.LinearFilter;
      calmTex.minFilter = THREE.LinearFilter;
      calmTex.generateMipmaps = false;
      calmTex.needsUpdate = true;
      uniforms.uCalmTex.value = calmTex;
      uniforms.uCalmBox.value.set(field.x0, field.z0, 1 / (field.w * field.cell), 1 / (field.h * field.cell));
      return calmRectsFromBoxes(boxes).length;
    },
    bedMaterial: sandMat,
    setDeepBedVisible(on) {
      deepBed.visible = on;
    },
    setUnderside(on) {
      const want = on ? THREE.DoubleSide : THREE.FrontSide;
      if (waterMat.side === want) return;
      waterMat.side = want;
      /**
       * Recompiled, not branched.
       *
       * The underside is dead code for everybody standing on dry land, and a
       * branch that is never taken is not free in a fragment shader this size —
       * it costs the test on every pixel of a sea that fills the screen, and it
       * spends registers that the rest of the shader wanted. A `#define` moves
       * that cost to a one-off compile at the moment somebody's eyes go under,
       * which is a place where a few milliseconds of hitch is hidden by the
       * splash they are already in the middle of.
       */
      if (on) waterMat.defines.UNDERSIDE = "1";
      else delete waterMat.defines.UNDERSIDE;
      waterMat.needsUpdate = true;
    },
    dispose() {
      trash.forEach((t) => t.dispose());
      calmTex?.dispose();
      setSeaCalm(null);
    },
  };
}
