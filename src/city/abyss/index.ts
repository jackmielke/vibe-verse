/**
 * The Deep Blue: Atlantis, Barnacle Bottom and the Vibe Nautilus.
 *
 * One object for the page to hold. It owns the meshes, the submarine, the
 * dock, who is at the helm, and the little bits of state that make arriving
 * somewhere feel like arriving (a toast the first time, coins once ever).
 * Everything about where things are is in layout.ts, which the physics reads
 * too.
 *
 * The page asks it four questions every frame — is the player at the helm
 * (then where is the seat, and where is the camera), is the player in an air
 * pocket (then walk, do not swim), is the floor somewhere other than the bay's
 * (the crater), and how clear is the water here (Atlantis glows, so you can
 * see further in it).
 */
import * as THREE from "three";
import { seaSurfaceAt } from "@/city/ocean";
import {
  ATLANTIS,
  SUB_PEN,
  TOWN,
  airPocketAt,
  atlantisDist,
  deepFloorAt,
  domeArrival,
  inAtlantis,
  type AirPocket,
  type Arrival,
} from "@/city/abyss/layout";
import { buildAtlantis } from "@/city/abyss/atlantis";
import { buildTown } from "@/city/abyss/town";
import { createSubmarine, type SubInput } from "@/city/abyss/submarine";
import { Kit, signTexture, twoSided } from "@/city/abyss/kit";

export { airPocketAt, deepFloorAt, inAtlantis } from "@/city/abyss/layout";

export interface AbyssTarget {
  name: string;
  emoji: string;
  /** Degrees clockwise from the sub's nose, -180..180. */
  bearing: number;
  dist: number;
}

export interface AbyssUi {
  prompt: { emoji: string; label: string } | null;
  sub: {
    depth: number;
    speed: number;
    heading: number;
    lights: boolean;
    surfaced: boolean;
    targets: AbyssTarget[];
  } | null;
  /** Where you are, if it has a name. */
  place: string | null;
  /** True while standing in air under the sea. */
  air: boolean;
}

export type AbyssEvent =
  | { type: "arrive"; place: "atlantis" | "town" | "dome" | "hall"; first: boolean; reward: number }
  | { type: "heart"; reward: number }
  | { type: "board" }
  | { type: "leave" }
  | { type: "recall" };

export interface Abyss {
  group: THREE.Group;
  /** Lit materials, for the caustic patch. */
  materials: THREE.Material[];
  /** Collision boxes (the dock's deck), for the district's list. */
  boxes: Array<{ minX: number; maxX: number; minZ: number; maxZ: number; base: number; height: number }>;
  /** At the helm. */
  piloting(): boolean;
  /** Where the pilot's feet go this frame, or null when not piloting. */
  update(dt: number, timeSec: number, ctx: {
    player: THREE.Vector3;
    eye: THREE.Vector3;
    /** The camera is under the sea surface. */
    under: boolean;
    swimming: boolean;
    input: SubInput;
  }): THREE.Vector3 | null;
  /** E pressed. Returns true if it did something. */
  act(player: THREE.Vector3): boolean;
  /** Toggle the headlamps. */
  toggleLights(): void;
  /** At the helm: the camera. */
  cameraShot(camYaw: number, camPitch: number): { eye: THREE.Vector3; look: THREE.Vector3; fov: number } | null;
  /** At the helm: the yaw the chase camera eases toward. */
  followYaw(): number | null;
  ui(player: THREE.Vector3): AbyssUi;
  events(): AbyssEvent[];
  /** The deep's floor under a point, or null where the bay's applies. */
  floorAt(x: number, z: number, y?: number): number | null;
  /** Inside the crater's footprint: every "nobody is ever below -40" bound must ask. */
  inside(x: number, z: number): boolean;
  air(p: THREE.Vector3): AirPocket | null;
  /** How much clearer the water is here (0..1) and what it clears to. */
  atmosphere(eye: THREE.Vector3): { k: number; far: number; color: THREE.Color };
  /** Spawns. `atlantis` puts you at the helm, hovering over the rim. */
  arrival(where: "atlantis" | "sub" | "dome" | "town" | "hall"): Arrival & { pilot?: boolean };
  /** Take the helm immediately (for the atlantis spawn). */
  board(): void;
  readonly sub: ReturnType<typeof createSubmarine>;
  dispose(): void;
}

const HEART_KEY = "city.atlantis.heart";
const SEEN_KEY = "city.abyss.seen";
const REWARD = { atlantis: 40, town: 15, dome: 10, hall: 10 } as const;
const HEART_REWARD = 100;

function loadSeen(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

export function createAbyss(opts: { lowDetail?: boolean } = {}): Abyss {
  const group = new THREE.Group();
  group.name = "abyss";
  const trash: Array<{ dispose(): void }> = [];
  const atlantis = buildAtlantis(opts);
  const town = buildTown(opts);
  group.add(atlantis.group, atlantis.beacon, town.group);
  const sub = createSubmarine();
  group.add(sub.group, sub.bubbles);

  // ---- The Sub Pen: a floating dock -----------------------------------------
  const dock = new THREE.Group();
  group.add(dock);
  const DECK_TOP = 0.75;
  const dockYaw = SUB_PEN.yaw;
  const dkit = new Kit();
  const dmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
  trash.push(dmat);
  const dp = (lx: number, ly: number, lz: number) => ({
    x: SUB_PEN.x + Math.cos(dockYaw) * lx + Math.sin(dockYaw) * lz,
    y: ly,
    z: SUB_PEN.z - Math.sin(dockYaw) * lx + Math.cos(dockYaw) * lz,
    ry: dockYaw,
  });
  dkit.add("d", new THREE.BoxGeometry(6, 0.5, 16), dp(0, DECK_TOP - 0.25, 0), "#a47148");
  for (let i = -7; i <= 7; i += 1.2) dkit.add("d", new THREE.BoxGeometry(6.1, 0.06, 0.08), dp(0, DECK_TOP + 0.01, i), "#7f5539");
  for (const s of [-2.6, 2.6]) {
    dkit.add("d", new THREE.CylinderGeometry(0.6, 0.6, 15.5, 12), { ...dp(s, 0.1, 0), rx: Math.PI / 2 }, "#f2f2f2");
    for (const e of [-7, 0, 7]) {
      dkit.add("d", new THREE.CylinderGeometry(0.22, 0.26, 0.8, 10), dp(s, DECK_TOP + 0.4, e), "#3d3d3d");
    }
  }
  // A little crane and a hut.
  dkit.add("d", new THREE.BoxGeometry(2.4, 2.4, 2.4), dp(-1.6, DECK_TOP + 1.2, -6), "#e76f51");
  dkit.add("d", new THREE.ConeGeometry(2.0, 1.1, 4), { ...dp(-1.6, DECK_TOP + 2.95, -6), ry: dockYaw + Math.PI / 4 }, "#264653");
  dkit.add("d", new THREE.CylinderGeometry(0.18, 0.18, 6, 8), dp(2.2, DECK_TOP + 3, -5), "#f4a261");
  dkit.add("d", new THREE.BoxGeometry(0.25, 0.25, 6), dp(2.2, DECK_TOP + 6, -2.4), "#f4a261");
  dkit.add("d", new THREE.CylinderGeometry(0.03, 0.03, 3, 4), dp(2.2, DECK_TOP + 4.5, 0.4), "#222");
  dkit.build({ d: dmat }, dock, trash);
  {
    const tex = signTexture(["SUB PEN", "Vibe Nautilus · rides free"], { w: 1024, h: 320, fg: "#ffffff", bg: "#264653" });
    if (tex) {
      trash.push(tex);
      const m = new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.7 });
      const g = new THREE.PlaneGeometry(3.8, 1.2);
      trash.push(m, g);
      const sign = twoSided(new THREE.Mesh(g, m));
      const p = dp(-1.6, DECK_TOP + 1.5, -4.75);
      sign.position.set(p.x, p.y, p.z);
      sign.rotation.y = dockYaw;
      dock.add(sign);
    }
  }
  /** Where the sub parks: alongside the deck, nose out. */
  const berth = (() => {
    const p = dp(5.2, -0.9, 0);
    return { x: p.x, y: -0.9, z: p.z, yaw: dockYaw };
  })();
  const deckBox = (() => {
    const c = [dp(-3, 0, -8), dp(3, 0, 8)];
    return {
      minX: Math.min(c[0].x, c[1].x), maxX: Math.max(c[0].x, c[1].x),
      minZ: Math.min(c[0].z, c[1].z), maxZ: Math.max(c[0].z, c[1].z),
      base: -1, height: DECK_TOP,
    };
  })();
  sub.place(berth.x, berth.y, berth.z, berth.yaw);

  let piloting = false;
  const seat = new THREE.Vector3();
  const queue: AbyssEvent[] = [];
  const seen = loadSeen();
  let heartTaken = false;
  try {
    heartTaken = localStorage.getItem(HEART_KEY) === "1";
  } catch { /* fine */ }
  atlantis.setHeartTaken(heartTaken);
  const present = new Set<string>();
  let lastT = 0;
  let surfacedNow = true;

  const arrive = (place: "atlantis" | "town" | "dome" | "hall", here: boolean) => {
    if (here && !present.has(place)) {
      present.add(place);
      const first = !seen.has(place);
      if (first) {
        seen.add(place);
        try { localStorage.setItem(SEEN_KEY, JSON.stringify([...seen])); } catch { /* fine */ }
      }
      queue.push({ type: "arrive", place, first, reward: first ? REWARD[place] : 0 });
    } else if (!here && present.has(place)) {
      // Re-armed once you are well clear, so hovering on an edge does not spam.
      present.delete(place);
    }
  };

  const nearSub = (p: THREE.Vector3) => p.distanceTo(sub.pos) < 6.5;
  const onDock = (p: THREE.Vector3) =>
    p.x > deckBox.minX - 1 && p.x < deckBox.maxX + 1 && p.z > deckBox.minZ - 1 && p.z < deckBox.maxZ + 1 && p.y > -1 && p.y < 3;
  const nearHeart = (p: THREE.Vector3) => !heartTaken && p.distanceTo(atlantis.heart) < 3.2;
  const subAway = () => Math.hypot(sub.pos.x - berth.x, sub.pos.z - berth.z) > 25;

  const eyeOut = new THREE.Vector3();
  const lookOut = new THREE.Vector3();
  const clear = new THREE.Color();
  const ATL_CLEAR = new THREE.Color("#0b4a6e");
  const TOWN_CLEAR = new THREE.Color("#1f7f8c");

  const abyss: Abyss = {
    group,
    sub,
    materials: [...atlantis.materials, ...town.materials, ...sub.materials, dmat],
    boxes: [deckBox],
    piloting: () => piloting,
    update(dt, t, ctx) {
      lastT = t;
      atlantis.update(dt, t, ctx.eye, ctx.under);
      town.update(dt, t, ctx.eye, ctx.under);
      sub.update(dt, t, piloting ? ctx.input : null);
      surfacedNow = sub.depth(t) < 0.8;
      // Arrivals, judged on the player (the body is what arrives).
      const p = ctx.player;
      const deep = seaSurfaceAt(p.x, p.z, t) - p.y > 2;
      arrive("atlantis", deep && atlantisDist(p.x, p.z) < ATLANTIS.rim - 8);
      arrive("town", deep && Math.hypot(p.x - TOWN.x, p.z - TOWN.z) < TOWN.r - 10);
      const air = airPocketAt(p.x, p.y, p.z);
      arrive("dome", air?.key === "bubble");
      arrive("hall", air?.key === "temple");
      if (!piloting) return null;
      return sub.seat(seat);
    },
    act(p) {
      if (piloting) {
        piloting = false;
        // Out through the hatch: onto the dock if alongside, else into the sea.
        if (surfacedNow && Math.hypot(sub.pos.x - berth.x, sub.pos.z - berth.z) < 9) {
          const d = dp(0, DECK_TOP, 2);
          p.set(d.x, DECK_TOP + 0.05, d.z);
        } else if (surfacedNow) {
          p.set(sub.pos.x, seaSurfaceAt(sub.pos.x, sub.pos.z, lastT) - 0.4, sub.pos.z);
        } else {
          const side = new THREE.Vector3(Math.cos(sub.yaw), 0, -Math.sin(sub.yaw)).multiplyScalar(3.2);
          p.copy(sub.pos).add(side);
        }
        queue.push({ type: "leave" });
        return true;
      }
      if (nearHeart(p) && airPocketAt(p.x, p.y, p.z)?.key === "temple") {
        heartTaken = true;
        atlantis.setHeartTaken(true);
        try { localStorage.setItem(HEART_KEY, "1"); } catch { /* fine */ }
        queue.push({ type: "heart", reward: HEART_REWARD });
        return true;
      }
      if (nearSub(p)) {
        abyss.board();
        return true;
      }
      if (onDock(p) && subAway()) {
        sub.place(berth.x, berth.y, berth.z, berth.yaw);
        queue.push({ type: "recall" });
        return true;
      }
      return false;
    },
    board() {
      piloting = true;
      queue.push({ type: "board" });
    },
    toggleLights() {
      sub.lights = !sub.lights;
    },
    cameraShot(camYaw, camPitch) {
      if (!piloting) return null;
      const D = 11.5;
      const pitch = THREE.MathUtils.clamp(camPitch - 0.15, -0.5, 1.0);
      eyeOut.set(
        sub.pos.x + Math.sin(camYaw) * D * Math.cos(pitch),
        sub.pos.y + 2.2 + D * Math.sin(pitch) * 0.8,
        sub.pos.z + Math.cos(camYaw) * D * Math.cos(pitch),
      );
      const surface = seaSurfaceAt(eyeOut.x, eyeOut.z, lastT);
      // Stay on the sub's side of the surface, so the water does not flicker
      // on and off as the camera bobs through it.
      if (!surfacedNow) eyeOut.y = Math.min(eyeOut.y, surface - 0.7);
      else eyeOut.y = Math.max(eyeOut.y, surface + 1.2);
      const floor = deepFloorAt(eyeOut.x, eyeOut.z, eyeOut.y) ?? -Infinity;
      eyeOut.y = Math.max(eyeOut.y, floor + 0.8);
      lookOut.set(
        sub.pos.x + Math.sin(sub.yaw) * 4,
        sub.pos.y + 0.9,
        sub.pos.z + Math.cos(sub.yaw) * 4,
      );
      return { eye: eyeOut, look: lookOut, fov: 62 };
    },
    followYaw() {
      return piloting ? sub.yaw + Math.PI : null;
    },
    ui(p) {
      const air = airPocketAt(p.x, p.y, p.z);
      let prompt: AbyssUi["prompt"] = null;
      if (piloting) prompt = { emoji: "🚪", label: surfacedNow ? "Climb out" : "Swim out" };
      else if (air?.key === "temple" && nearHeart(p)) prompt = { emoji: "💎", label: "Take the Heart of Atlantis" };
      else if (nearSub(p)) prompt = { emoji: "🚢", label: "Board the Vibe Nautilus" };
      else if (onDock(p) && subAway()) prompt = { emoji: "📣", label: "Call the Nautilus back" };
      const place = air
        ? air.key === "bubble" ? "The Bubble Dome" : "The Hall of Air"
        : inAtlantis(p.x, p.z) && p.y < -10
          ? "Atlantis"
          : Math.hypot(p.x - TOWN.x, p.z - TOWN.z) < TOWN.r && p.y < -6
            ? "Barnacle Bottom"
            : null;
      let subUi: AbyssUi["sub"] = null;
      if (piloting) {
        const targets: AbyssTarget[] = [];
        const add = (name: string, emoji: string, x: number, z: number) => {
          const dx = x - sub.pos.x;
          const dz = z - sub.pos.z;
          let b = Math.atan2(dx, dz) - sub.yaw;
          while (b > Math.PI) b -= Math.PI * 2;
          while (b < -Math.PI) b += Math.PI * 2;
          targets.push({ name, emoji, bearing: -b * (180 / Math.PI), dist: Math.hypot(dx, dz) });
        };
        add("Atlantis", "🔱", ATLANTIS.x, ATLANTIS.z);
        add("Barnacle Bottom", "🍔", TOWN.x, TOWN.z);
        add("Sub Pen", "⚓", berth.x, berth.z);
        let heading = (-(sub.yaw * 180) / Math.PI + 180) % 360;
        if (heading < 0) heading += 360;
        subUi = {
          depth: sub.depth(lastT),
          speed: Math.abs(sub.speed) * 1.94,
          heading,
          lights: sub.lights,
          surfaced: surfacedNow,
          targets,
        };
      }
      return { prompt, sub: subUi, place, air: !!air };
    },
    events() {
      return queue.splice(0);
    },
    floorAt: (x, z, y) => deepFloorAt(x, z, y),
    inside: (x, z) => inAtlantis(x, z),
    air: (p) => airPocketAt(p.x, p.y, p.z),
    atmosphere(eye) {
      const da = atlantisDist(eye.x, eye.z);
      const ka = 1 - THREE.MathUtils.smoothstep(da, ATLANTIS.rim - 20, ATLANTIS.rim + 70);
      const dt = Math.hypot(eye.x - TOWN.x, eye.z - TOWN.z);
      const kt = (1 - THREE.MathUtils.smoothstep(dt, TOWN.r - 10, TOWN.r + 50)) * 0.7;
      if (ka >= kt) {
        clear.copy(ATL_CLEAR);
        return { k: ka, far: 150, color: clear };
      }
      clear.copy(TOWN_CLEAR);
      return { k: kt, far: 110, color: clear };
    },
    arrival(where) {
      if (where === "dome") return domeArrival("bubble");
      if (where === "hall") return domeArrival("temple");
      if (where === "town") {
        return { x: TOWN.x, y: -8, z: TOWN.z - 18, yaw: Math.PI };
      }
      if (where === "sub") {
        const d = dp(0, DECK_TOP, -1);
        // Facing the sub, across the deck.
        return { x: d.x, y: DECK_TOP + 0.05, z: d.z, yaw: dockYaw + Math.PI / 2 };
      }
      // Atlantis: at the helm, hovering just inside the gate, looking in.
      const gx = ATLANTIS.x + Math.sin(ATLANTIS.gate) * (ATLANTIS.rim + 6);
      const gz = ATLANTIS.z + Math.cos(ATLANTIS.gate) * (ATLANTIS.rim + 6);
      return { x: gx, y: -16, z: gz, yaw: ATLANTIS.gate, pilot: true };
    },
    dispose() {
      atlantis.dispose();
      town.dispose();
      sub.dispose();
      trash.forEach((d) => d.dispose());
    },
  };
  return abyss;
}

/**
 * Cut the crater out of the bay floor.
 *
 * The seabed is one analytic mesh round the whole city; the crater is its own
 * mesh, sunk below it. Without a hole the bay floor would sit over Atlantis
 * like a lid. Chained onto whatever the material already has (caustics, snow)
 * and keyed so its program is never shared with an unpatched twin.
 */
export function cutSeabed(mat: THREE.Material) {
  const prev = mat.onBeforeCompile?.bind(mat);
  const prevKey =
    mat.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey
      ? mat.customProgramCacheKey.bind(mat)
      : null;
  const prevSrc = String(mat.onBeforeCompile);
  mat.customProgramCacheKey = () => `${prevKey ? prevKey() : prevSrc}|abyss-cut`;
  mat.onBeforeCompile = (shader, renderer) => {
    prev?.(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "varying vec3 vAbyssW;\nvoid main() {")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n  vAbyssW = (modelMatrix * vec4(transformed, 1.0)).xyz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", "varying vec3 vAbyssW;\nvoid main() {")
      .replace(
        "#include <clipping_planes_fragment>",
        `#include <clipping_planes_fragment>
  if (distance(vAbyssW.xz, vec2(${ATLANTIS.x.toFixed(1)}, ${ATLANTIS.z.toFixed(1)})) < ${(ATLANTIS.rim - 4).toFixed(1)}) discard;`,
      );
  };
  mat.needsUpdate = true;
}
