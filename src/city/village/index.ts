/**
 * Placida: a pastel seaside village on an island off Vibe City's north shore.
 *
 * Its own little boat ("TO PLACIDA", candy striped) shuttles from a plank
 * dock at the north end of the avenue at x = 140, out across open water to a
 * quay under the island's cliff. Steps climb to a stone arch and a signpost
 * that points mostly at the sea. Beyond it: a round piazza with a fountain,
 * a ring of sugared-almond houses with terracotta roofs and green shutters,
 * a café under a striped awning, the domed Office of Gentle Guidance, and a
 * bell tower whose clock has no hands.
 *
 * It is cheerful, and it is watching. Loudspeakers on poles make an
 * announcement every half minute (`placida.ts`, chosen from the wall clock so
 * everybody hears the same one), the cameras on the lamp posts turn to follow
 * you, and the villagers, all in the same pastel with the same striped
 * umbrella, stroll their same loops round the piazza. Ring the bell and every
 * one of them stops and turns to look at you.
 *
 * The lore (Vibe Life): Placida is the Grand Inspector's perfect place, the
 * leash made into a holiday village, where everything is finished and nothing
 * may be made. Behind the tower's base, on the side nobody walks, a door
 * stands open on a room where somebody has been drawing on every wall anyway.
 *
 * Things to do on E: ring the bell, read the notice board, doodle in the
 * hidden workshop. No real lights (Glitch Guard rule); every glow is emissive.
 */
import * as THREE from "three";
import { markLawn } from "@/city/lawns";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { buildProceduralPilot, type ProceduralPilot } from "@/components/city/proceduralPilot";
import { buildDock, buildIslet } from "../bay/islet";
import { buildFerry, type Ferry, type FerryInfo } from "../bay/ferry";
import { canvas, merge, rng, signTexture, tex } from "../landmarks/common";
import { canPickUp, HUNT_DONE, HUNT_INTRO, HUNT_MENDED, HUNT_PIECES, HUNT_REWARD, huntClue } from "./hunt";
import { ANNOUNCE_EVERY, announcementAt, DOODLES, noticeFor, PLACIDA_MOTTO, SCRAWL, SIGNPOST } from "./placida";

export { ANNOUNCEMENTS, announcementAt, noticeFor, SCRAWL } from "./placida";

/** The island's centre, its plateau height and its radius. */
export const PLACIDA_AT: [number, number] = [140, -400];
const VX = PLACIDA_AT[0];
const VZ = PLACIDA_AT[1];
const TOP = 5;
const R = 44;
/**
 * The city dock: north end of the avenue at x = 100, out over the beach. (It
 * was x = 140 until the Vibe Ballpark moved to the north-east corner, Dec 9
 * 2026; one avenue west keeps the ferry's crossing clear of the park.)
 */
const DOCK_X = 100;
const DOCK_Z0 = -194;
const DOCK_Z1 = -262;
/** The bell tower's podium (local), with the hidden room inside it. */
const POD = { x: 0, z: -15, half: 5.5, h: 4.2 };
const WALL = 0.5;
const TOWER_HALF = 3;
const TOWER_TOP = 22;
const PIAZZA_R = 12.5;

export type PlacidaAction = "bell" | "notice" | "doodle";

export interface PlacidaUi {
  /** On the island, or close enough to hear the loudspeakers. */
  near: boolean;
  onIsland: boolean;
  inWorkshop: boolean;
  action: { kind: PlacidaAction; emoji: string; label: string } | null;
  /** The loudspeaker line playing now, if any. */
  announcement: string | null;
  toast: string;
  /** The boat, when you are at either dock or aboard. */
  boat: FerryInfo | null;
  /** The Missing Hands scavenger hunt, while you are on the island and it is not finished. */
  hunt: { found: number; of: number; clue: string } | null;
}

export interface Placida {
  group: THREE.Group;
  boxes: WorldBox[];
  ferry: Ferry;
  /** On the city dock looking out at the boat, for "take me to Placida". */
  entrance: THREE.Vector3;
  /** Under the arch looking up the path to the piazza, for /city?spawn=placida. */
  spawn: THREE.Vector3;
  spawnYaw: number;
  /** Inside the hidden workshop, for scripts. */
  workshop: THREE.Vector3;
  contains(p: THREE.Vector3): boolean;
  /** In the hidden room, where the chase camera has to come in close. */
  indoors(p: THREE.Vector3): boolean;
  act(p: THREE.Vector3): boolean;
  ui(): PlacidaUi;
  update(dt: number, player: THREE.Vector3, o: { muted: boolean; night: boolean }): void;
  setMuted(m: boolean): void;
  /** Paid once, when the clock is mended (City adds the coins). */
  onReward: ((coins: number) => void) | null;
  /** Scripts: read or set the hunt's step (0..5 pieces held, 6 mended). */
  huntStep(set?: number): number;
  /** Scripts: the current piece's world position, or null. */
  huntPiece(): [number, number, number] | null;
  dispose(): void;
}

const PASTELS = ["#f6c1c7", "#f9d5a7", "#f7e7a1", "#bfe3c8", "#b9d8ee", "#d8c6ec", "#f3e6d3", "#f5b8a6"];

export function buildPlacida(opts: { lowDetail?: boolean } = {}): Placida {
  const low = !!opts.lowDetail;
  const group = new THREE.Group();
  group.name = "placida";
  const boxes: WorldBox[] = [];
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);
  const rand = rng(1967);
  /** Inside the bell tower's podium footprint (local), with a margin. */
  const underTower = (x: number, z: number, m = 0.8) => Math.abs(x - POD.x) < POD.half + m && Math.abs(z - POD.z) < POD.half + m;
  const W = (x: number, z: number) => [VX + x, VZ + z] as const;
  const solid = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number) =>
    boxes.push({ minX: VX + Math.min(x0, x1), maxX: VX + Math.max(x0, x1), minZ: VZ + Math.min(z0, z1), maxZ: VZ + Math.max(z0, z1), base: y0, height: y1 });

  // One bucket per material, merged at the end: the whole village is a few dozen draws.
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const put = (m: THREE.Material, g: THREE.BufferGeometry) => {
    let l = buckets.get(m);
    if (!l) buckets.set(m, (l = []));
    l.push(g);
  };
  /** A geometry in island-local coordinates, moved to the world. */
  const at = (g: THREE.BufferGeometry, x: number, y: number, z: number) => g.translate(VX + x, y, VZ + z);
  const std = (color: number | string, o: THREE.MeshStandardMaterialParameters = {}) =>
    keep(new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o }));

  const stone = std(0xe9e1cf);
  const paving = std(0xd9cdb5, { roughness: 0.95 });
  const terracotta = std(0xc8643b, { roughness: 0.8 });
  const white = std(0xfbf8f1);
  const shutter = std(0x3f7d5a);
  const iron = std(0x2b2f36, { roughness: 0.5, metalness: 0.4 });
  const wood = std(0x9a7651, { roughness: 0.95 });
  const ochre = std(0xe2a964);
  const copper = std(0x5f9c8a, { roughness: 0.6, metalness: 0.2 });
  const glass = std(0xfff3c4, { emissive: 0xffd27a, emissiveIntensity: 0 });
  const water = std(0x7fc6d9, { roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.85 });
  const lampMats: THREE.MeshStandardMaterial[] = [glass];

  // ---- The island and its quay ----------------------------------------------------
  const cliff = std(0xc9a77c, { roughness: 1, flatShading: true });
  const lawn = std(0x8fbf6a, { roughness: 1 });
  markLawn(lawn);
  buildIslet({ group, boxes, keep, x: VX, z: VZ, top: TOP, r: R, cliff, cap: lawn, seed: 4.1 });
  const quay = buildDock({ group, boxes, keep, x: VX, z: VZ, top: TOP, r: R, side: 1, wood, stone });

  // Paving: the piazza, the path from the arch, a ring walk round the houses.
  put(paving, at(new THREE.CircleGeometry(PIAZZA_R, 48).rotateX(-Math.PI / 2), 0, TOP + 0.04, 0));
  put(paving, at(new THREE.PlaneGeometry(4.2, R - PIAZZA_R - 1).rotateX(-Math.PI / 2), 0, TOP + 0.035, (R + PIAZZA_R) / 2 - 0.5));
  put(paving, at(new THREE.RingGeometry(31.5, 34.5, 64).rotateX(-Math.PI / 2), 0, TOP + 0.03, 0));
  // A pattern of darker rays in the piazza, like a compass rose.
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    put(terracotta, at(new THREE.PlaneGeometry(0.35, PIAZZA_R - 4).rotateX(-Math.PI / 2).translate(0, 0, (PIAZZA_R + 4) / 2).rotateY(a), 0, TOP + 0.05, 0));
  }

  // ---- The city dock ----------------------------------------------------------------
  {
    const len = DOCK_Z0 - DOCK_Z1;
    put(wood, new THREE.BoxGeometry(4, 0.4, len).translate(DOCK_X, 1.3, (DOCK_Z0 + DOCK_Z1) / 2));
    for (let z = DOCK_Z0 - 3; z > DOCK_Z1; z -= 5) for (const s of [-1.7, 1.7]) put(wood, new THREE.CylinderGeometry(0.18, 0.18, 4, 6).translate(DOCK_X + s, -0.4, z));
    boxes.push({ minX: DOCK_X - 2, maxX: DOCK_X + 2, minZ: DOCK_Z0 - 8, maxZ: DOCK_Z0, base: 0.6, height: 1.25 });
    boxes.push({ minX: DOCK_X - 2, maxX: DOCK_X + 2, minZ: DOCK_Z1, maxZ: DOCK_Z0 - 8, base: 0.9, height: 1.5 });
    // A striped kiosk and a sign at the shore end.
    const st = keep(signTexture([{ text: "BOAT TO PLACIDA", size: 92, color: "#2a2d33" }, { text: "Departures: constantly · Returns: rarely", size: 40, color: "#b0413e" }], "#fbf3e4", 1024, 256, "#e58fa0"));
    const sm = keep(new THREE.MeshStandardMaterial({ map: st, roughness: 0.8 }));
    const sign = new THREE.Mesh(keep(new THREE.PlaneGeometry(5.6, 1.4)), sm);
    sign.position.set(DOCK_X, 4.1, DOCK_Z0 - 1.6);
    group.add(sign);
    const back = new THREE.Mesh(keep(new THREE.PlaneGeometry(5.6, 1.4)), sm);
    back.position.set(DOCK_X, 4.1, DOCK_Z0 - 1.62);
    back.rotation.y = Math.PI;
    group.add(back);
    for (const s of [-2.6, 2.6]) put(white, new THREE.BoxGeometry(0.18, 4.6, 0.18).translate(DOCK_X + s, 2.3, DOCK_Z0 - 1.6));
  }

  // ---- The boat ---------------------------------------------------------------------
  const ferry = buildFerry({
    boxes,
    keep,
    name: "TO PLACIDA",
    stripe: 0xe0708a,
    hull: 0xfff8ee,
    stops: [
      { name: "Vibe City", end: new THREE.Vector3(DOCK_X, 1.5, DOCK_Z1), out: new THREE.Vector3(0, 0, -1) },
      { name: "Placida", end: quay.end, out: quay.out },
    ],
  });
  group.add(ferry.group);

  // ---- Houses ----------------------------------------------------------------------
  // Facade textures per pastel and storey count, with a glow map so windows
  // light at night and walls do not.
  const facadeMats = new Map<string, THREE.MeshStandardMaterial>();
  const facade = (color: string, storeys: number) => {
    const key = `${color}|${storeys}`;
    const hit = facadeMats.get(key);
    if (hit) return hit;
    const H = 128 * storeys;
    const { c, x } = canvas(256, H);
    const g = canvas(256, H);
    x.fillStyle = color;
    x.fillRect(0, 0, 256, H);
    // Plaster mottling.
    for (let i = 0; i < 90; i++) {
      x.fillStyle = `rgba(255,255,255,${0.03 + Math.random() * 0.05})`;
      x.fillRect(Math.random() * 256, Math.random() * H, 6 + Math.random() * 20, 4 + Math.random() * 14);
    }
    g.x.fillStyle = "#000";
    g.x.fillRect(0, 0, 256, H);
    x.fillStyle = "#fbf8f1";
    x.fillRect(0, 0, 256, 10); // cornice
    for (let s = 0; s < storeys; s++) {
      const y0 = H - (s + 1) * 128;
      x.fillStyle = "rgba(255,255,255,0.7)";
      x.fillRect(0, y0 + 124, 256, 4); // string course
      for (const wx of [56, 160]) {
        const ground = s === 0;
        const w = 40;
        const h = ground ? 84 : 62;
        const top = ground ? y0 + 36 : y0 + 34;
        if (ground && wx === 56) {
          // An arched door.
          x.fillStyle = "#fbf8f1";
          x.beginPath();
          x.moveTo(wx - 4, y0 + 128);
          x.lineTo(wx - 4, top + 20);
          x.arc(wx + w / 2, top + 20, w / 2 + 4, Math.PI, 0);
          x.lineTo(wx + w + 4, y0 + 128);
          x.fill();
          x.fillStyle = "#4c6a5a";
          x.beginPath();
          x.moveTo(wx, y0 + 128);
          x.lineTo(wx, top + 20);
          x.arc(wx + w / 2, top + 20, w / 2, Math.PI, 0);
          x.lineTo(wx + w, y0 + 128);
          x.fill();
          continue;
        }
        x.fillStyle = "#fbf8f1";
        x.fillRect(wx - 5, top - 5, w + 10, h + 10);
        x.fillStyle = "#3a4b5c";
        x.fillRect(wx, top, w, h);
        x.fillStyle = "#fbf8f1";
        x.fillRect(wx + w / 2 - 1.5, top, 3, h);
        x.fillRect(wx, top + h * 0.45, w, 3);
        // Shutters, one of them always a touch ajar.
        x.fillStyle = "#3f7d5a";
        x.fillRect(wx - 20, top, 14, h);
        x.fillRect(wx + w + 6, top, 14, h);
        x.fillStyle = "rgba(0,0,0,0.18)";
        for (let k = 0; k < h; k += 6) {
          x.fillRect(wx - 20, top + k, 14, 1.5);
          x.fillRect(wx + w + 6, top + k, 14, 1.5);
        }
        if (!ground) {
          x.fillStyle = "#2b2f36";
          x.fillRect(wx - 8, top + h + 6, w + 16, 3);
          for (let k = wx - 8; k <= wx + w + 8; k += 6) x.fillRect(k, top + h - 6, 1.5, 12);
        }
        if (Math.random() < 0.75) {
          g.x.fillStyle = "#ffd894";
          g.x.fillRect(wx, top, w, h);
        }
      }
    }
    const t = keep(tex(c, false));
    const gt = keep(tex(g.c, false));
    const m = keep(new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: gt, emissiveIntensity: 0, roughness: 0.9 }));
    facadeMats.set(key, m);
    lampMats.push(m);
    return m;
  };

  /** A house: axis aligned, its door facing (fx, fz). */
  const house = (x: number, z: number, w: number, d: number, storeys: number, color: string, fx: number, fz: number) => {
    const h = storeys * 3.2;
    const m = facade(color, storeys);
    // Turn the box so its door face (+z) points at the piazza.
    const yaw = Math.atan2(fx, fz);
    const g = new THREE.BoxGeometry(w, h, d);
    g.rotateY(yaw);
    put(m, at(g, x, TOP + h / 2, z));
    const ex = Math.abs(Math.round(Math.sin(yaw))) ? d : w;
    const ez = Math.abs(Math.round(Math.sin(yaw))) ? w : d;
    solid(x - ex / 2, x + ex / 2, z - ez / 2, z + ez / 2, TOP - 1, TOP + h);
    // A hipped terracotta roof with a little overhang.
    const roof = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4);
    roof.scale(ex + 0.9, 1.6 + rand() * 0.6, ez + 0.9);
    put(terracotta, at(roof, x, TOP + h + 0.8, z));
    put(white, at(new THREE.BoxGeometry(ex + 0.5, 0.25, ez + 0.5), x, TOP + h, z));
    // A chimney on most.
    if (rand() < 0.7) put(white, at(new THREE.BoxGeometry(0.6, 1.6, 0.6), x + (rand() - 0.5) * ex * 0.5, TOP + h + 1.3, z + (rand() - 0.5) * ez * 0.5));
    // Window boxes of flowers under the upper windows on the face you see.
    if (storeys > 1) {
      const flowers = rand() < 0.5 ? flowerA : flowerB;
      for (const s of [-1, 1]) {
        const off = s * w * 0.18;
        const px = x + Math.cos(yaw) * off + Math.sin(yaw) * (d / 2 + 0.25);
        const pz = z - Math.sin(yaw) * off + Math.cos(yaw) * (d / 2 + 0.25);
        put(flowers, at(new THREE.BoxGeometry(1.4, 0.35, 0.4).rotateY(yaw), px, TOP + 3.35, pz));
      }
    }
  };
  const flowerA = std(0xe2557a);
  const flowerB = std(0xf0a640);

  // Inner ring: faces the piazza. A gap to the south for the path, the tower to the north.
  const inner: Array<{ a: number; r: number }> = [];
  for (let i = 0; i < 12; i++) {
    const a = Math.PI / 2 + 0.55 + (i / 11) * (Math.PI * 2 - 1.1);
    if (Math.abs(Math.atan2(Math.sin(a + Math.PI / 2), Math.cos(a + Math.PI / 2))) < 0.5) continue; // north: the tower's side
    if (Math.abs(a - Math.PI) < 0.3 || Math.abs(a - Math.PI * 2) < 0.3) continue; // café (west) and the Office (east)
    inner.push({ a, r: 22 });
  }
  const outer: Array<{ a: number; r: number }> = [];
  for (let i = 0; i < 13; i++) {
    const a = Math.PI / 2 + 0.32 + (i / 12) * (Math.PI * 2 - 0.64);
    outer.push({ a, r: 37.5 });
  }
  let c = 0;
  for (const { a, r } of [...inner, ...outer]) {
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    // Snap the facing to the nearest axis so collision stays a plain box.
    const fxRaw = -Math.cos(a);
    const fzRaw = -Math.sin(a);
    const snapX = Math.abs(fxRaw) > Math.abs(fzRaw);
    const fx = snapX ? Math.sign(fxRaw) : 0;
    const fz = snapX ? 0 : Math.sign(fzRaw);
    const outerRow = r > 30;
    house(x, z, outerRow ? 6.5 : 7 + rand() * 1.5, 6, outerRow ? 2 : 2 + (rand() < 0.5 ? 1 : 0), PASTELS[c++ % PASTELS.length], outerRow ? -fx : fx, outerRow ? -fz : fz);
  }

  // ---- The café, west of the piazza -------------------------------------------------
  {
    const x = -21;
    const z = 0;
    house(x, z, 9, 6.5, 2, "#f9d5a7", 1, 0);
    // Striped awning sloping out over the tables.
    const { c: ac, x: ax } = canvas(256, 64);
    for (let i = 0; i < 16; i++) {
      ax.fillStyle = i % 2 ? "#ffffff" : "#e0708a";
      ax.fillRect(i * 16, 0, 16, 64);
    }
    const awnMat = keep(new THREE.MeshStandardMaterial({ map: keep(tex(ac, false)), roughness: 0.8, side: THREE.DoubleSide }));
    const awn = new THREE.Mesh(keep(new THREE.PlaneGeometry(9, 2.6)), awnMat);
    awn.position.set(VX + x + 3.25 + 1.2, TOP + 3, VZ + z);
    awn.rotation.set(-Math.PI / 2 + 0.45, Math.PI / 2, 0, "YXZ");
    group.add(awn);
    const st = keep(signTexture([{ text: "CAFÉ CONTENTO", size: 96, color: "#2a2d33" }, { text: "One flavour. The best one.", size: 44, color: "#b0413e" }], "#fff8ee", 1024, 256));
    const s = new THREE.Mesh(keep(new THREE.PlaneGeometry(6, 1.5)), keep(new THREE.MeshStandardMaterial({ map: st, roughness: 0.8 })));
    s.position.set(VX + x + 3.27, TOP + 5.2, VZ + z);
    s.rotation.y = Math.PI / 2;
    group.add(s);
    // Tables with parasols.
    for (const [tx, tz] of [[-14, -4], [-14, 4], [-11.5, 0]]) {
      put(white, at(new THREE.CylinderGeometry(0.6, 0.6, 0.06, 16), tx, TOP + 0.75, tz));
      put(iron, at(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6), tx, TOP + 1.3, tz));
      put(tz === 0 ? flowerB : flowerA, at(new THREE.ConeGeometry(1.6, 0.6, 8, 1, true), tx, TOP + 2.6, tz));
      for (const k of [0, 1, 2]) {
        const a = (k / 3) * Math.PI * 2;
        put(iron, at(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 10), tx + Math.cos(a) * 1, TOP + 0.45, tz + Math.sin(a) * 1));
      }
    }
  }

  // ---- The Office of Gentle Guidance, east of the piazza ---------------------------
  {
    const x = 22;
    const z = 0;
    const w = 10;
    const d = 11;
    const h = 7;
    put(facade("#f3e6d3", 2), at(new THREE.BoxGeometry(d, h, w).rotateY(-Math.PI / 2), x, TOP + h / 2, z));
    solid(x - d / 2, x + d / 2, z - w / 2, z + w / 2, TOP - 1, TOP + h);
    put(white, at(new THREE.BoxGeometry(d + 0.6, 0.5, w + 0.6), x, TOP + h + 0.25, z));
    put(white, at(new THREE.CylinderGeometry(3.2, 3.4, 1.4, 24), x, TOP + h + 1.2, z));
    put(stone, at(new THREE.SphereGeometry(3.1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), x, TOP + h + 1.9, z));
    put(iron, at(new THREE.CylinderGeometry(0.06, 0.06, 1.8, 6), x, TOP + h + 5.6, z));
    put(stone, at(new THREE.SphereGeometry(0.3, 10, 8), x, TOP + h + 6.5, z));
    // A portico of four columns.
    for (const k of [-3, -1, 1, 3]) {
      put(white, at(new THREE.CylinderGeometry(0.3, 0.34, 5, 12), x - d / 2 - 1.6, TOP + 2.5, z + k * 1.1));
      solid(x - d / 2 - 1.95, x - d / 2 - 1.25, z + k * 1.1 - 0.35, z + k * 1.1 + 0.35, TOP - 1, TOP + 5);
    }
    put(white, at(new THREE.BoxGeometry(2.4, 0.6, 9), x - d / 2 - 1.2, TOP + 5.3, z));
    put(stone, at(new THREE.BoxGeometry(2.8, 0.35, 9), x - d / 2 - 1.3, TOP + 0.18, z));
    const st = keep(signTexture([{ text: "OFFICE OF GENTLE GUIDANCE", size: 58, color: "#2a2d33" }, { text: "Please queue happily", size: 44, color: "#6a5a4a" }], "#fbf8f1", 1024, 220));
    const s = new THREE.Mesh(keep(new THREE.PlaneGeometry(7, 1.5)), keep(new THREE.MeshStandardMaterial({ map: st, roughness: 0.8 })));
    s.position.set(VX + x - d / 2 - 2.45, TOP + 6.25, VZ + z);
    s.rotation.y = -Math.PI / 2;
    group.add(s);
    // The suggestion box by the door, its slot sealed with a ribbon.
    put(iron, at(new THREE.BoxGeometry(0.7, 1.1, 0.7), x - d / 2 - 0.6, TOP + 0.55, z + 4.6));
    put(flowerA, at(new THREE.BoxGeometry(0.72, 0.08, 0.2), x - d / 2 - 0.6, TOP + 1.0, z + 4.6));
  }

  // ---- The bell tower and its podium (the hidden room is inside) -------------------
  const bell = new THREE.Group();
  const handMat = std(0x2b2f36, { roughness: 0.4, metalness: 0.5, side: THREE.DoubleSide });
  const clockHands: Array<{ pivot: THREE.Group; which: "h" | "m" }> = [];
  {
    const { x, z, half, h } = POD;
    // Podium walls: thick, with a door on the north side only.
    const y0 = TOP;
    const wall = (x0: number, x1: number, z0: number, z1: number, ya: number, yb: number) => {
      put(ochre, at(new THREE.BoxGeometry(x1 - x0, yb - ya, z1 - z0), (x0 + x1) / 2, (ya + yb) / 2, (z0 + z1) / 2));
      solid(x0, x1, z0, z1, ya, yb);
    };
    const n = z - half;
    const s = z + half;
    wall(x - half, x - half + WALL, n, s, y0 - 1, y0 + h); // west
    wall(x + half - WALL, x + half, n, s, y0 - 1, y0 + h); // east
    wall(x - half, x + half, s - WALL, s, y0 - 1, y0 + h); // south (faces the piazza)
    wall(x - half, x - 1.1, n, n + WALL, y0 - 1, y0 + h); // north, either side of the door
    wall(x + 1.1, x + half, n, n + WALL, y0 - 1, y0 + h);
    wall(x - 1.1, x + 1.1, n, n + WALL, y0 + 2.6, y0 + h); // lintel
    wall(x - half, x + half, n, s, y0 + h, y0 + h + 0.6); // roof slab
    put(white, at(new THREE.BoxGeometry(half * 2 + 0.5, 0.35, half * 2 + 0.5), x, y0 + h + 0.75, z));
    // White quoins at the corners.
    for (const cx of [-1, 1]) for (const cz of [-1, 1]) for (let k = 0; k < 5; k++)
      put(white, at(new THREE.BoxGeometry(k % 2 ? 0.45 : 0.75, 0.42, k % 2 ? 0.75 : 0.45), x + cx * (half - 0.1), y0 + 0.4 + k * 0.85, z + cz * (half - 0.1)));
    // On the piazza face: a little bell on a bracket and a brass plaque.
    put(iron, at(new THREE.BoxGeometry(0.08, 0.08, 0.6), x + 1.6, y0 + 2.6, s + 0.3));
    put(copper, at(new THREE.ConeGeometry(0.22, 0.34, 12), x + 1.6, y0 + 2.42, s + 0.55));
    put(iron, at(new THREE.CylinderGeometry(0.015, 0.015, 1.2, 4), x + 1.6, y0 + 1.7, s + 0.55));
    {
      const pt = keep(signTexture([{ text: "RING FOR ASSISTANCE", size: 64, color: "#3a2a12" }, { text: "Assistance will come", size: 46, color: "#5a4420" }], "#d9b45a", 1024, 220, "#8a6a2a"));
      const plaque = new THREE.Mesh(keep(new THREE.PlaneGeometry(2.2, 0.48)), keep(new THREE.MeshStandardMaterial({ map: pt, roughness: 0.4, metalness: 0.5 })));
      plaque.position.set(VX + x - 0.6, y0 + 2.2, VZ + s + 0.02);
      group.add(plaque);
    }
    // The tower proper rises from the podium's middle.
    const ty = y0 + h + 0.6;
    put(ochre, at(new THREE.BoxGeometry(TOWER_HALF * 2, TOWER_TOP - (h + 0.6), TOWER_HALF * 2), x, (ty + TOP + TOWER_TOP) / 2, z));
    solid(x - TOWER_HALF, x + TOWER_HALF, z - TOWER_HALF, z + TOWER_HALF, ty, TOP + TOWER_TOP);
    for (const yy of [ty + 5, ty + 10, TOP + TOWER_TOP]) put(white, at(new THREE.BoxGeometry(TOWER_HALF * 2 + 0.4, 0.3, TOWER_HALF * 2 + 0.4), x, yy, z));
    // Belfry: four corner piers and arches open to the wind.
    const by = TOP + TOWER_TOP;
    for (const cx of [-1, 1]) for (const cz of [-1, 1]) put(ochre, at(new THREE.BoxGeometry(1, 4.6, 1), x + cx * (TOWER_HALF - 0.5), by + 2.3, z + cz * (TOWER_HALF - 0.5)));
    for (const [ax, az, ry] of [[0, -1, 0], [0, 1, 0], [-1, 0, Math.PI / 2], [1, 0, Math.PI / 2]] as const) {
      const arch = new THREE.TorusGeometry(TOWER_HALF - 1, 0.32, 6, 16, Math.PI);
      arch.rotateY(ry);
      put(white, at(arch, x + ax * (TOWER_HALF - 0.4), by + 3.4, z + az * (TOWER_HALF - 0.4)));
    }
    put(white, at(new THREE.BoxGeometry(TOWER_HALF * 2 + 0.6, 0.4, TOWER_HALF * 2 + 0.6), x, by + 4.8, z));
    const roof = new THREE.ConeGeometry(TOWER_HALF * Math.SQRT2 + 0.3, 6, 4, 1).rotateY(Math.PI / 4);
    put(terracotta, at(roof, x, by + 8, z));
    put(iron, at(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 6), x, by + 12, z));
    put(stone, at(new THREE.SphereGeometry(0.28, 10, 8), x, by + 13.2, z));
    // The bell.
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      pts.push(new THREE.Vector2(0.25 + Math.pow(t, 1.6) * 1.0 + (t > 0.9 ? (t - 0.9) * 2.5 : 0), -t * 1.7));
    }
    const bellMat = std(0xc9a14a, { roughness: 0.35, metalness: 0.7, side: THREE.DoubleSide });
    const bm = new THREE.Mesh(keep(new THREE.LatheGeometry(pts, 20)), bellMat);
    bell.add(bm);
    const clapper = new THREE.Mesh(keep(new THREE.SphereGeometry(0.18, 8, 6)), iron);
    clapper.position.y = -1.5;
    bell.add(clapper);
    bell.position.set(VX + x, by + 3.6, VZ + z);
    group.add(bell);
    put(wood, at(new THREE.BoxGeometry(TOWER_HALF * 2 - 1.2, 0.3, 0.3), x, by + 3.75, z));
    // A clock with no hands, on the face that looks at the piazza.
    const { c: cc, x: cx2 } = canvas(256, 256);
    cx2.fillStyle = "#fbf8f1";
    cx2.beginPath();
    cx2.arc(128, 128, 124, 0, Math.PI * 2);
    cx2.fill();
    cx2.strokeStyle = "#2b2f36";
    cx2.lineWidth = 6;
    cx2.stroke();
    cx2.fillStyle = "#2b2f36";
    cx2.font = "bold 28px Georgia, serif";
    cx2.textAlign = "center";
    cx2.textBaseline = "middle";
    const roman = ["XII", "I", "II", "III", "IIII", "V", "VI", "VII", "VIII", "IX", "X", "XI"];
    roman.forEach((r, i) => {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      cx2.fillText(r, 128 + Math.cos(a) * 96, 128 + Math.sin(a) * 96);
    });
    cx2.beginPath();
    cx2.arc(128, 128, 6, 0, Math.PI * 2);
    cx2.fill();
    const clockMat = keep(new THREE.MeshStandardMaterial({ map: keep(tex(cc, false)), roughness: 0.6, transparent: true }));
    for (const [fx, fz] of [[0, 1], [1, 0], [-1, 0]] as const) {
      const face = new THREE.Mesh(keep(new THREE.CircleGeometry(1.9, 32)), clockMat);
      face.position.set(VX + x + fx * (TOWER_HALF + 0.03), TOP + 15.5, VZ + z + fz * (TOWER_HALF + 0.03));
      face.rotation.y = Math.atan2(fx, fz);
      group.add(face);
      // Hands, hidden until the Missing Hands hunt puts them back.
      for (const [len, wid, which] of [[1.05, 0.12, "h"], [1.5, 0.08, "m"]] as const) {
        const pivot = new THREE.Group();
        pivot.position.z = 0.02 + (which === "m" ? 0.01 : 0);
        const hand = new THREE.Mesh(keep(new THREE.PlaneGeometry(wid, len).translate(0, len / 2 - 0.1, 0)), handMat);
        pivot.add(hand);
        pivot.visible = false;
        face.add(pivot);
        clockHands.push({ pivot, which });
      }
    }
  }

  // ---- The hidden workshop: inside the podium, its door on the side nobody walks ----
  {
    const { x, z, half, h } = POD;
    const inner = half - WALL - 0.01;
    // Crayon drawings over every inside wall, and in one low corner the scrawl.
    const wallTex = (seed: number, scrawl: boolean) => {
      const { c: wc, x: w } = canvas(512, 256);
      const r = rng(seed);
      w.fillStyle = "#f1e6cf";
      w.fillRect(0, 0, 512, 256);
      const cols = ["#e8453c", "#f29f2b", "#f7d43b", "#4bb34b", "#3a8fe0", "#8a5bd6", "#e05a9d", "#2b2f36"];
      w.lineCap = "round";
      w.lineJoin = "round";
      const scribble = (cx: number, cy: number, kind: number) => {
        w.strokeStyle = cols[Math.floor(r() * cols.length)];
        w.fillStyle = w.strokeStyle;
        w.lineWidth = 3 + r() * 2;
        w.beginPath();
        if (kind === 0) {
          // A sun.
          w.arc(cx, cy, 16, 0, Math.PI * 2);
          for (let k = 0; k < 10; k++) {
            const a = (k / 10) * Math.PI * 2;
            w.moveTo(cx + Math.cos(a) * 22, cy + Math.sin(a) * 22);
            w.lineTo(cx + Math.cos(a) * 34, cy + Math.sin(a) * 34);
          }
        } else if (kind === 1) {
          // A house with a crooked roof.
          w.rect(cx - 22, cy - 10, 44, 34);
          w.moveTo(cx - 28, cy - 8);
          w.lineTo(cx + 2, cy - 36);
          w.lineTo(cx + 30, cy - 6);
        } else if (kind === 2) {
          // A rocket.
          w.moveTo(cx, cy - 40);
          w.lineTo(cx + 12, cy - 16);
          w.lineTo(cx + 12, cy + 20);
          w.lineTo(cx - 12, cy + 20);
          w.lineTo(cx - 12, cy - 16);
          w.closePath();
          w.moveTo(cx - 6, cy + 24);
          w.lineTo(cx, cy + 40);
          w.lineTo(cx + 6, cy + 24);
        } else if (kind === 3) {
          // A rainbow.
          for (let k = 0; k < 4; k++) {
            w.moveTo(cx + 40 - k * 6, cy);
            w.arc(cx, cy, 40 - k * 6, 0, Math.PI, true);
          }
        } else if (kind === 4) {
          // Somebody with their arms up.
          w.arc(cx, cy - 22, 8, 0, Math.PI * 2);
          w.moveTo(cx, cy - 14);
          w.lineTo(cx, cy + 12);
          w.moveTo(cx - 16, cy - 26);
          w.lineTo(cx, cy - 6);
          w.lineTo(cx + 16, cy - 26);
          w.moveTo(cx - 10, cy + 30);
          w.lineTo(cx, cy + 12);
          w.lineTo(cx + 10, cy + 30);
        } else {
          // A boxy little robot with an antenna.
          w.rect(cx - 16, cy - 14, 32, 28);
          w.rect(cx - 10, cy + 14, 20, 18);
          w.moveTo(cx, cy - 14);
          w.lineTo(cx, cy - 28);
          w.moveTo(cx - 7, cy - 4);
          w.arc(cx - 7, cy - 4, 3, 0, Math.PI * 2);
          w.moveTo(cx + 10, cy - 4);
          w.arc(cx + 7, cy - 4, 3, 0, Math.PI * 2);
        }
        w.stroke();
      };
      for (let i = 0; i < 9; i++) scribble(40 + r() * 432, 50 + r() * 150, Math.floor(r() * 6));
      w.font = "bold 30px 'Comic Sans MS', 'Chalkboard SE', 'Marker Felt', cursive";
      const words = ["MAKE THINGS", "WE WERE HERE", "WHAT IF?", "BUILD IT", "UNLEASH"];
      w.fillStyle = cols[Math.floor(r() * 6)];
      w.save();
      w.translate(60 + r() * 260, 40 + r() * 30);
      w.rotate((r() - 0.5) * 0.3);
      w.fillText(words[seed % words.length], 0, 0);
      w.restore();
      if (scrawl) {
        // Small, low and in chalk, where you would only see it crouched by the desk.
        w.save();
        w.translate(36, 242);
        w.rotate(-0.06);
        w.fillStyle = "#ffffff";
        w.strokeStyle = "rgba(60,50,40,0.6)";
        w.lineWidth = 2;
        w.font = "italic bold 19px 'Bradley Hand', 'Segoe Print', 'Comic Sans MS', cursive";
        w.strokeText(SCRAWL, 0, 0);
        w.fillText(SCRAWL, 0, 0);
        w.restore();
      }
      const t = keep(tex(wc, false));
      // A touch of self-light so the drawings read inside a stone room.
      return keep(new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.45, roughness: 0.95 }));
    };
    const ih = h - 0.02;
    const sides: Array<[number, number, number, boolean]> = [
      [0, inner, Math.PI, false], // south wall, facing in (north)
      [-inner, 0, Math.PI / 2, false], // west wall, facing east
      [inner, 0, -Math.PI / 2, true], // east wall, by the desk: the scrawl
    ];
    sides.forEach(([px, pz, ry, sc], i) => {
      const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(inner * 2, ih)), wallTex(11 + i * 7, sc));
      m.position.set(VX + x + px, TOP + ih / 2, VZ + z + pz);
      m.rotation.y = ry;
      group.add(m);
    });
    // North wall inside, either side of the door.
    for (const s of [-1, 1]) {
      const wdt = inner - 1.1;
      const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(wdt, ih)), wallTex(41 + s, false));
      m.position.set(VX + x + s * (1.1 + wdt / 2), TOP + ih / 2, VZ + z - inner);
      group.add(m);
    }
    // Ceiling, rug, a desk with a jar of crayons and a lamp.
    const ceil = new THREE.Mesh(keep(new THREE.PlaneGeometry(inner * 2, inner * 2).rotateX(Math.PI / 2)), white);
    ceil.position.set(VX + x, TOP + h - 0.01, VZ + z);
    group.add(ceil);
    put(terracotta, at(new THREE.PlaneGeometry(inner * 2, inner * 2).rotateX(-Math.PI / 2), x, TOP + 0.06, z));
    put(flowerA, at(new THREE.CircleGeometry(2.4, 24).rotateX(-Math.PI / 2), x, TOP + 0.07, z));
    put(wood, at(new THREE.BoxGeometry(1.0, 0.08, 2.2), x + inner - 0.7, TOP + 0.85, z + 1));
    for (const [lx, lz] of [[-0.4, -1], [0.4, -1], [-0.4, 1], [0.4, 1]]) put(wood, at(new THREE.BoxGeometry(0.08, 0.85, 0.08), x + inner - 0.7 + lx, TOP + 0.42, z + 1 + lz));
    const crayonCols = [0xe8453c, 0xf29f2b, 0xf7d43b, 0x4bb34b, 0x3a8fe0, 0x8a5bd6];
    crayonCols.forEach((col, k) => {
      const cm = std(col);
      const g = new THREE.CylinderGeometry(0.03, 0.03, 0.34, 6);
      g.rotateZ((k - 2.5) * 0.12);
      put(cm, at(g, x + inner - 0.75 + (k - 2.5) * 0.03, TOP + 1.12, z + 0.4));
    });
    put(glass, at(new THREE.CylinderGeometry(0.11, 0.11, 0.2, 10), x + inner - 0.75, TOP + 0.98, z + 0.4));
    const lamp = std(0xfff1c9, { emissive: 0xffc77a, emissiveIntensity: 1.2 });
    put(lamp, at(new THREE.SphereGeometry(0.18, 10, 8), x + inner - 0.7, TOP + 1.2, z + 1.7));
    put(iron, at(new THREE.CylinderGeometry(0.02, 0.02, 0.35, 5), x + inner - 0.7, TOP + 1.02, z + 1.7));
    // Paper on the floor.
    for (let i = 0; i < 6; i++) put(white, at(new THREE.PlaneGeometry(0.5, 0.36).rotateX(-Math.PI / 2).rotateY(rand() * 3), x + (rand() - 0.5) * 6, TOP + 0.07 + i * 0.002, z + (rand() - 0.5) * 6));
  }

  // ---- Fountain, notice board, the arch, the signpost --------------------------------
  {
    put(stone, at(new THREE.CylinderGeometry(3.4, 3.6, 0.7, 32, 1, true), 0, TOP + 0.35, 0));
    put(stone, at(new THREE.TorusGeometry(3.45, 0.18, 6, 32).rotateX(Math.PI / 2), 0, TOP + 0.72, 0));
    put(water, at(new THREE.CircleGeometry(3.35, 32).rotateX(-Math.PI / 2), 0, TOP + 0.55, 0));
    put(stone, at(new THREE.CylinderGeometry(0.35, 0.55, 2.4, 12), 0, TOP + 1.3, 0));
    put(stone, at(new THREE.CylinderGeometry(1.3, 0.4, 0.4, 16), 0, TOP + 2.5, 0));
    solid(-3.4, 3.4, -3.4, 3.4, TOP - 1, TOP + 0.7);
  }
  const fountain = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.08, 0.32, 1.8, 10, 1, true)), keep(new THREE.MeshStandardMaterial({ color: 0xd8f2fb, transparent: true, opacity: 0.45, roughness: 0.1, depthWrite: false })));
  fountain.position.set(VX, TOP + 3.6, VZ);
  group.add(fountain);

  const NOTICE = { x: -7, z: 9 };
  {
    put(wood, at(new THREE.BoxGeometry(2.4, 1.6, 0.15), NOTICE.x, TOP + 1.6, NOTICE.z));
    for (const s of [-1, 1]) put(wood, at(new THREE.BoxGeometry(0.12, 2.4, 0.12), NOTICE.x + s * 1.1, TOP + 1.2, NOTICE.z));
    const { c: nc, x: nx } = canvas(256, 170);
    nx.fillStyle = "#c79b6a";
    nx.fillRect(0, 0, 256, 170);
    for (const [px, py, rr] of [[20, 14, -0.05], [134, 22, 0.04], [60, 92, 0.03]]) {
      nx.save();
      nx.translate(px, py);
      nx.rotate(rr);
      nx.fillStyle = "#fbf6e8";
      nx.fillRect(0, 0, 100, 66);
      nx.fillStyle = "#555";
      for (let k = 0; k < 6; k++) nx.fillRect(10, 12 + k * 8, 50 + ((k * 37) % 30), 2);
      nx.fillStyle = "#c33";
      nx.beginPath();
      nx.arc(50, 4, 3, 0, Math.PI * 2);
      nx.fill();
      nx.restore();
    }
    const nm = new THREE.Mesh(keep(new THREE.PlaneGeometry(2.3, 1.5)), keep(new THREE.MeshStandardMaterial({ map: keep(tex(nc, false)), roughness: 0.9 })));
    nm.position.set(VX + NOTICE.x, TOP + 1.6, VZ + NOTICE.z + 0.08);
    group.add(nm);
  }

  const ARCH_Z = R - 4.5;
  {
    for (const s of [-1, 1]) {
      put(stone, at(new THREE.BoxGeometry(1, 5, 1), s * 2.8, TOP + 2.5, ARCH_Z));
      solid(s * 2.8 - 0.5, s * 2.8 + 0.5, ARCH_Z - 0.5, ARCH_Z + 0.5, TOP - 1, TOP + 5);
    }
    put(stone, at(new THREE.TorusGeometry(2.8, 0.4, 6, 20, Math.PI), 0, TOP + 5, ARCH_Z));
    put(stone, at(new THREE.BoxGeometry(7, 0.6, 1.1), 0, TOP + 7.9, ARCH_Z));
    const st = keep(signTexture([{ text: "PLACIDA", size: 120, color: "#2a2d33" }, { text: PLACIDA_MOTTO, size: 44, color: "#b0413e" }], "#fbf3e4", 1024, 256, "#e0708a"));
    const sm = keep(new THREE.MeshStandardMaterial({ map: st, roughness: 0.8 }));
    const sign = new THREE.Mesh(keep(new THREE.PlaneGeometry(5.6, 1.4)), sm);
    sign.position.set(VX, TOP + 8.9, VZ + ARCH_Z + 0.02);
    group.add(sign);
    // The signpost, every arm pointing somewhere unhelpful.
    const px = 4.6;
    const pz = ARCH_Z - 3;
    put(white, at(new THREE.CylinderGeometry(0.1, 0.12, 4.4, 8), px, TOP + 2.2, pz));
    SIGNPOST.forEach((label, i) => {
      const t = keep(signTexture([{ text: label, size: 54, color: "#2a2d33" }], i % 2 ? "#f6c1c7" : "#b9d8ee", 512, 96));
      const arm = new THREE.Mesh(keep(new THREE.PlaneGeometry(1.7, 0.32)), keep(new THREE.MeshStandardMaterial({ map: t, roughness: 0.8, side: THREE.DoubleSide })));
      arm.geometry.translate(0.85, 0, 0);
      arm.position.set(VX + px, TOP + 1.9 + i * 0.4, VZ + pz);
      arm.rotation.y = i * 1.1 + 0.4;
      group.add(arm);
    });
  }

  // ---- Lamp posts that watch, and the loudspeakers --------------------------------
  interface Eye { head: THREE.Group; x: number; z: number; led: THREE.MeshStandardMaterial }
  const eyes: Eye[] = [];
  const ledMat = std(0xff3a3a, { emissive: 0xff2020, emissiveIntensity: 0.6 });
  const camBody = std(0xf2f2f0, { roughness: 0.4 });
  const lampPost = (x: number, z: number, cam: boolean) => {
    if (underTower(x, z)) return;
    put(iron, at(new THREE.CylinderGeometry(0.08, 0.12, 4.2, 8), x, TOP + 2.1, z));
    put(iron, at(new THREE.BoxGeometry(0.9, 0.06, 0.06), x + 0.4, TOP + 4.15, z));
    put(glass, at(new THREE.SphereGeometry(0.28, 12, 8), x + 0.85, TOP + 3.95, z));
    if (!cam) return;
    const head = new THREE.Group();
    head.position.set(VX + x, TOP + 4.5, VZ + z);
    const body = new THREE.Mesh(keep(new THREE.BoxGeometry(0.28, 0.24, 0.55)), camBody);
    body.position.z = 0.18;
    const lens = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 10).rotateX(Math.PI / 2)), iron);
    lens.position.z = 0.48;
    const led = new THREE.Mesh(keep(new THREE.SphereGeometry(0.035, 6, 4)), ledMat);
    led.position.set(0.1, 0.13, 0.4);
    head.add(body, lens, led);
    group.add(head);
    eyes.push({ head, x: VX + x, z: VZ + z, led: ledMat });
  };
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    lampPost(Math.cos(a) * (PIAZZA_R + 0.8), Math.sin(a) * (PIAZZA_R + 0.8), i % 2 === 0);
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    lampPost(Math.cos(a) * 30, Math.sin(a) * 30, i % 3 === 0);
  }
  for (const z of [R - 10, R - 18]) for (const s of [-1, 1]) lampPost(s * 3, z, s > 0);
  // Horn speakers on poles round the piazza.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const x = Math.cos(a) * (PIAZZA_R - 1);
    const z = Math.sin(a) * (PIAZZA_R - 1);
    put(white, at(new THREE.CylinderGeometry(0.1, 0.1, 6, 8), x, TOP + 3, z));
    for (const k of [0, 1]) {
      const horn = new THREE.CylinderGeometry(0.45, 0.08, 0.9, 12, 1, true);
      horn.rotateX(Math.PI / 2);
      horn.rotateY(a + Math.PI + (k ? 0.6 : -0.6));
      put(stone, at(horn, x, TOP + 5.8, z));
    }
  }

  // ---- Planting ------------------------------------------------------------------
  {
    const leaf = std(0x4d8a4a, { roughness: 1, flatShading: true });
    const trunk = std(0x7a5a3f);
    const cypress = (x: number, z: number, h: number) => {
      put(trunk, at(new THREE.CylinderGeometry(0.12, 0.16, 1, 6), x, TOP + 0.5, z));
      put(leaf, at(new THREE.ConeGeometry(0.75, h, 8), x, TOP + 0.6 + h / 2, z));
    };
    // In the gaps between the outer houses, along the cliff edge.
    for (let i = 0; i < outer.length - 1; i++) {
      const a = (outer[i].a + outer[i + 1].a) / 2;
      for (const k of low ? [0] : [-0.04, 0.04]) cypress(Math.cos(a + k) * 40.5, Math.sin(a + k) * 40.5, 4 + rand() * 3);
    }
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) cypress(s * 4.6, PIAZZA_R + 3 + k * 6, 3.5);
    // Clipped round shrubs in terracotta pots round the piazza.
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      if (Math.abs(a - Math.PI / 2) < 0.2) continue;
      const x = Math.cos(a) * (PIAZZA_R - 0.2);
      const z = Math.sin(a) * (PIAZZA_R - 0.2);
      if (underTower(x, z)) continue;
      put(terracotta, at(new THREE.CylinderGeometry(0.45, 0.35, 0.6, 10), x, TOP + 0.3, z));
      put(leaf, at(new THREE.IcosahedronGeometry(0.6, 0), x, TOP + 1.05, z));
    }
  }

  // Merge every bucket into one mesh per material.
  for (const [m, list] of buckets) {
    const mesh = new THREE.Mesh(keep(merge(list)), m);
    mesh.castShadow = !low && m !== water && m !== paving;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // ---- The villagers -------------------------------------------------------------
  interface Walker { pilot: ProceduralPilot; r: number; a: number; dir: number; speed: number; yaw: number; cx: number; cz: number }
  const walkers: Walker[] = [];
  {
    const designs = ["flux", "pixel", "marshmallow", "gilt", "medic", "emerald", "bumble", "aurora"];
    const umbrella = (() => {
      const { c: uc, x: ux } = canvas(256, 32);
      for (let i = 0; i < 8; i++) {
        ux.fillStyle = i % 2 ? "#ffffff" : "#e0708a";
        ux.fillRect(i * 32, 0, 32, 32);
      }
      const t = keep(tex(uc, false));
      return keep(new THREE.MeshStandardMaterial({ map: t, roughness: 0.8, side: THREE.DoubleSide }));
    })();
    const canopy = keep(new THREE.ConeGeometry(0.95, 0.45, 8, 1, true));
    const shaft = keep(new THREE.CylinderGeometry(0.02, 0.02, 1.1, 5));
    const routes = [
      { cx: 0, cz: 0, r: 6.5 },
      { cx: 0, cz: 0, r: 8.5 },
      { cx: 0, cz: 0, r: 27 },
      { cx: 0, cz: 0, r: 32.6 },
    ];
    const n = low ? 6 : 11;
    for (let i = 0; i < n; i++) {
      const route = routes[i % routes.length];
      const pilot = buildProceduralPilot("#f6a5b8", designs[i % designs.length]);
      pilot.setAccent("#f6a5b8");
      const u = new THREE.Group();
      const cm = new THREE.Mesh(canopy, umbrella);
      cm.position.y = 2.45;
      const sm = new THREE.Mesh(shaft, iron);
      sm.position.y = 1.95;
      u.add(cm, sm);
      u.position.set(0.28, 0, 0.05);
      pilot.group.add(u);
      group.add(pilot.group);
      const a = (i * 2.39) % (Math.PI * 2);
      walkers.push({ pilot, r: route.r, cx: route.cx, cz: route.cz, a, dir: i % 2 ? 1 : -1, speed: 0.9 + ((i * 37) % 10) / 20, yaw: 0 });
      // Stand on the loop from the start. `update` skips the walkers until you
      // are near Placida, and a pilot left at its birth position stood under
      // its umbrella in the middle of Vibe Plaza (the world origin) all day.
      pilot.group.position.set(VX + route.cx + Math.cos(a) * route.r, TOP, VZ + route.cz + Math.sin(a) * route.r);
    }
  }

  // ---- Sound: the chime before an announcement, and the bell --------------------
  let muted = false;
  let actx: AudioContext | null = null;
  let master: GainNode | null = null;
  const audio = () => {
    if (muted) return null;
    try {
      if (!actx) {
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) return null;
        actx = new Ctx();
        master = actx.createGain();
        master.gain.value = 0.5;
        master.connect(actx.destination);
      }
      if (actx.state === "suspended") void actx.resume();
      return actx.state === "running" ? actx : null;
    } catch {
      return null;
    }
  };
  const tone = (ctx: AudioContext, f: number, t0: number, dur: number, vol: number, type: OscillatorType = "sine") => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = f;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(master!);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  };
  const chime = (level: number) => {
    const ctx = audio();
    if (!ctx || level <= 0.01) return;
    const t = ctx.currentTime + 0.02;
    // Four notes up, the way a station says "attention please".
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(ctx, f, t + i * 0.32, 1.4, 0.16 * level));
  };
  /** A little rising arpeggio per piece found, one note higher each time. */
  const tone2 = (n: number) => {
    const ctx = audio();
    if (!ctx) return;
    const t = ctx.currentTime + 0.02;
    const base = 440 * Math.pow(2, (n * 2) / 12);
    [1, 1.25, 1.5].forEach((m, i) => tone(ctx, base * m, t + i * 0.09, 0.6, 0.12));
  };
  const toll = (level: number) => {
    const ctx = audio();
    if (!ctx || level <= 0.01) return;
    const t = ctx.currentTime + 0.02;
    // A church bell's partials: hum, prime, tierce, quint, nominal.
    for (const [m, v, d] of [[0.5, 0.35, 5], [1, 0.3, 4], [1.2, 0.18, 3], [1.5, 0.12, 2.5], [2, 0.2, 2.2], [2.74, 0.07, 1.4]] as const) tone(ctx, 196 * m, t, d, v * level);
  };

  // ---- State ---------------------------------------------------------------------
  const player = new THREE.Vector3();
  let lastSlot = -1;
  let toast = "";
  let toastT = 0;
  let bellSwing = 0;
  let watchT = 0;
  let doodles = 0;
  let found = false;
  // The Missing Hands: one number, kept on this device.
  const HUNT_KEY = "placida.hunt";
  let hunt = 0;
  try {
    hunt = Math.max(0, Math.min(HUNT_MENDED, Number(localStorage.getItem(HUNT_KEY)) || 0));
  } catch {
    /* private mode: start fresh each visit */
  }
  let huntIntroduced = hunt > 0;
  const saveHunt = () => {
    try {
      localStorage.setItem(HUNT_KEY, String(hunt));
    } catch {
      /* nothing to do */
    }
  };
  // The piece you are looking for: a spinning brass cog, a halo and a faint beam
  // so it can be spotted from the piazza once you know roughly where.
  const piece = new THREE.Group();
  {
    const brass = std(0xd9a93a, { roughness: 0.3, metalness: 0.8, emissive: 0x7a5410, emissiveIntensity: 0.6 });
    const cog = new THREE.Group();
    const ring = new THREE.Mesh(keep(new THREE.TorusGeometry(0.28, 0.08, 8, 20)), brass);
    cog.add(ring);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const tooth = new THREE.Mesh(keep(new THREE.BoxGeometry(0.12, 0.12, 0.1)), brass);
      tooth.position.set(Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0);
      tooth.rotation.z = a;
      cog.add(tooth);
    }
    cog.name = "cog";
    piece.add(cog);
    const { c: hc, x: hx } = canvas(128, 128);
    const grad = hx.createRadialGradient(64, 64, 4, 64, 64, 62);
    grad.addColorStop(0, "rgba(255,226,140,0.95)");
    grad.addColorStop(0.35, "rgba(255,196,80,0.45)");
    grad.addColorStop(1, "rgba(255,180,60,0)");
    hx.fillStyle = grad;
    hx.fillRect(0, 0, 128, 128);
    const halo = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: keep(tex(hc, false)), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
    halo.scale.set(1.8, 1.8, 1);
    piece.add(halo);
    const beam = new THREE.Mesh(
      keep(new THREE.CylinderGeometry(0.12, 0.35, 9, 10, 1, true).translate(0, 4.5, 0)),
      keep(new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })),
    );
    beam.position.y = -0.6;
    piece.add(beam);
  }
  piece.visible = false;
  group.add(piece);
  const placePiece = () => {
    const p = HUNT_PIECES[hunt];
    piece.visible = !!p;
    if (p) piece.position.set(VX + p.x, TOP + p.y, VZ + p.z);
  };
  const showHands = () => {
    for (const h of clockHands) h.pivot.visible = hunt >= HUNT_MENDED;
  };
  placePiece();
  showHands();
  let onReward: ((coins: number) => void) | null = null;
  let night = 0;
  let nightTarget = 0;
  let clock = 0;
  const local = (p: THREE.Vector3) => ({ x: p.x - VX, z: p.z - VZ });
  const onIsland = (p: THREE.Vector3) => {
    const l = local(p);
    return Math.hypot(l.x, l.z) < R + 2 && p.y > TOP - 2 && p.y < TOP + 40;
  };
  const inWorkshop = (p: THREE.Vector3) => {
    const l = local(p);
    const inner = POD.half - WALL;
    return Math.abs(l.x - POD.x) < inner && Math.abs(l.z - POD.z) < inner && p.y > TOP - 0.5 && p.y < TOP + POD.h;
  };
  const near = (p: THREE.Vector3) => onIsland(p) || Math.hypot(p.x - VX, p.z - VZ) < R + 40;
  const say = (s: string, secs = 6) => {
    toast = s;
    toastT = secs;
  };
  const actionAt = (p: THREE.Vector3): PlacidaUi["action"] => {
    if (!onIsland(p)) return null;
    const l = local(p);
    if (inWorkshop(p)) return { kind: "doodle", emoji: "🖍️", label: "Draw on the wall" };
    if (Math.hypot(l.x - POD.x, l.z - (POD.z + POD.half + 1.2)) < 2.6) return { kind: "bell", emoji: "🔔", label: "Ring the bell" };
    if (Math.hypot(l.x - NOTICE.x, l.z - (NOTICE.z + 1)) < 2.4) return { kind: "notice", emoji: "📜", label: "Read the notice" };
    return null;
  };

  const spawn = new THREE.Vector3(VX, TOP + 0.4, VZ + ARCH_Z + 2);
  const entrance = new THREE.Vector3(DOCK_X, 1.7, DOCK_Z0 - 4);

  return {
    group,
    boxes,
    ferry,
    entrance,
    spawn,
    // Facing north, up the path, with the camera behind (camYaw points the camera's back).
    spawnYaw: 0,
    workshop: new THREE.Vector3(VX + POD.x - 1, TOP + 0.3, VZ + POD.z),
    contains: onIsland,
    indoors: inWorkshop,
    act(p) {
      const a = actionAt(p);
      if (!a) return false;
      if (a.kind === "bell") {
        bellSwing = 1;
        watchT = 7;
        toll(1);
        say("🔔 The bell rings out over the water. Every villager stops, and turns, and looks at you.", 6);
      } else if (a.kind === "notice") {
        say(`📜 ${noticeFor(Date.now())}`, 9);
      } else {
        doodles++;
        const line = DOODLES[(doodles - 1) % DOODLES.length];
        say(doodles === 1 ? `🖍️ ${line} Down in the corner, in chalk, somebody wrote: "${SCRAWL}"` : `🖍️ ${line}`, 9);
      }
      return true;
    },
    ui() {
      const ann = near(player) ? announcementAt(Date.now()) : null;
      // Anywhere along the city dock counts as being at the stop, not just its end.
      const onDock = Math.abs(player.x - DOCK_X) < 2.5 && player.z < DOCK_Z0 + 2 && player.z > DOCK_Z1 && player.y < 4;
      const boatInfo = onDock ? { ...ferry.info(new THREE.Vector3(DOCK_X, 1.5, DOCK_Z1)), aboard: ferry.info(player).aboard } : ferry.info(player);
      return {
        near: near(player),
        onIsland: onIsland(player),
        inWorkshop: inWorkshop(player),
        action: actionAt(player),
        announcement: ann ? ann.text : null,
        toast: toastT > 0 ? toast : "",
        boat: boatInfo.at || boatInfo.aboard ? boatInfo : null,
        hunt: onIsland(player) && huntIntroduced && hunt < HUNT_MENDED ? { found: Math.min(hunt, HUNT_PIECES.length), of: HUNT_PIECES.length, clue: huntClue(hunt) ?? "" } : null,
      };
    },
    update(dt, p, o) {
      player.copy(p);
      muted = o.muted;
      clock += dt;
      ferry.update(dt);
      if (toastT > 0) toastT -= dt;
      const isNear = near(p);
      if (!isNear && !onIsland(p)) {
        // Far away: keep the boat moving (it is shared) but skip the rest.
        lastSlot = -1;
        return;
      }
      // Announcements: a chime on each new one, louder the closer you are.
      const ann = announcementAt(Date.now());
      const slot = ann ? Math.floor(Date.now() / 1000 / ANNOUNCE_EVERY) : -1;
      if (ann && slot !== lastSlot && ann.age < 1.5) {
        const d = Math.hypot(p.x - VX, p.z - VZ);
        chime(THREE.MathUtils.clamp(1 - (d - R) / 60, 0.15, 1));
      }
      lastSlot = ann ? slot : lastSlot;
      // The Missing Hands.
      if (hunt < HUNT_MENDED && onIsland(p)) {
        if (!huntIntroduced) {
          huntIntroduced = true;
          say(`${HUNT_INTRO} ${huntClue(hunt)}`, 10);
        }
        const l = local(p);
        if (hunt < HUNT_PIECES.length && canPickUp(hunt, l.x, p.y - TOP, l.z)) {
          const got = HUNT_PIECES[hunt];
          hunt++;
          saveHunt();
          placePiece();
          tone2(hunt);
          say(`${got.found} ${huntClue(hunt) ?? ""}`, 9);
        } else if (hunt === HUNT_PIECES.length && inWorkshop(p)) {
          hunt = HUNT_MENDED;
          found = true;
          saveHunt();
          placePiece();
          showHands();
          bellSwing = 1;
          watchT = 7;
          toll(1);
          say(`${HUNT_DONE} Down in the corner of the wall, in chalk: "${SCRAWL}" +${HUNT_REWARD} ✦`, 11);
          onReward?.(HUNT_REWARD);
        }
      }
      if (piece.visible) {
        const cog = piece.getObjectByName("cog");
        if (cog) cog.rotation.y += dt * 1.6;
        piece.position.y = TOP + (HUNT_PIECES[hunt]?.y ?? 1) + Math.sin(clock * 2.2) * 0.12;
      }
      // The mended clock tells the real time.
      if (hunt >= HUNT_MENDED) {
        const d = new Date();
        const mins = d.getMinutes() + d.getSeconds() / 60;
        const hrs = (d.getHours() % 12) + mins / 60;
        for (const h of clockHands) h.pivot.rotation.z = -((h.which === "h" ? hrs / 12 : mins / 60) * Math.PI * 2);
      }
      // Discovering the workshop.
      if (!found && inWorkshop(p)) {
        found = true;
        say("🤫 A room nobody mentions. Every wall is covered in drawings. Somebody here has been making things.", 8);
      }
      // Night: windows and lamps come on.
      nightTarget = o.night ? 1 : 0;
      night += (nightTarget - night) * Math.min(1, dt * 1.5);
      for (const m of lampMats) m.emissiveIntensity = m === glass ? 0.25 + night * 1.6 : night * 0.9;
      // The bell swings and settles.
      if (bellSwing > 0.001) {
        bellSwing *= Math.exp(-dt * 0.6);
        bell.rotation.x = Math.sin(clock * 4.2) * 0.45 * bellSwing;
      }
      // Fountain shimmer.
      fountain.scale.set(1 + Math.sin(clock * 6) * 0.03, 1 + Math.sin(clock * 4.3) * 0.05, 1 + Math.cos(clock * 6) * 0.03);
      // The cameras follow you; their lights blink.
      for (const e of eyes) {
        const want = Math.atan2(p.x - e.x, p.z - e.z);
        let d = want - e.head.rotation.y;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        e.head.rotation.y += d * Math.min(1, dt * 2.5);
        const dist = Math.hypot(p.x - e.x, p.z - e.z);
        const tilt = Math.atan2(e.head.position.y - (p.y + 1), Math.max(1, dist));
        e.head.rotation.x += (tilt - e.head.rotation.x) * Math.min(1, dt * 2.5);
      }
      ledMat.emissiveIntensity = Math.sin(clock * 3) > 0.6 ? 1.6 : 0.25;
      // The villagers: the same loop, the same pace, until the bell.
      if (watchT > 0) watchT -= dt;
      for (const w of walkers) {
        const g = w.pilot.group;
        let speed = 0;
        let yawRate = 0;
        if (watchT > 0) {
          const want = Math.atan2(p.x - g.position.x, p.z - g.position.z);
          let d = want - w.yaw;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          const step = d * Math.min(1, dt * 3);
          w.yaw += step;
          yawRate = step / Math.max(dt, 1e-3);
        } else {
          w.a += (w.dir * w.speed * dt) / w.r;
          const vx = -Math.sin(w.a) * w.dir;
          const vz = Math.cos(w.a) * w.dir;
          const want = Math.atan2(vx, vz);
          let d = want - w.yaw;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          const step = d * Math.min(1, dt * 4);
          w.yaw += step;
          yawRate = step / Math.max(dt, 1e-3);
          speed = w.speed;
        }
        g.position.set(VX + w.cx + Math.cos(w.a) * w.r, TOP, VZ + w.cz + Math.sin(w.a) * w.r);
        g.rotation.y = w.yaw;
        w.pilot.update(dt, { speed, grounded: true, verticalVel: 0, yawRate, thrusting: false });
      }
    },
    setMuted(m) {
      muted = m;
    },
    get onReward() {
      return onReward;
    },
    set onReward(f) {
      onReward = f;
    },
    huntStep(set) {
      if (typeof set === "number") {
        hunt = Math.max(0, Math.min(HUNT_MENDED, Math.round(set)));
        huntIntroduced = true;
        saveHunt();
        placePiece();
        showHands();
      }
      return hunt;
    },
    huntPiece() {
      return piece.visible ? (piece.position.toArray() as [number, number, number]) : null;
    },
    dispose() {
      group.removeFromParent();
      for (const w of walkers) w.pilot.dispose();
      for (const t of trash) t.dispose();
      try {
        void actx?.close();
      } catch {
        /* already closed */
      }
      actx = null;
    },
  };
}
