/**
 * The Vibe Spaceport.
 *
 * An offshore launch platform at Vibe Marina, up a causeway from the Yacht
 * Club (layout.ts PLATFORM), with a Googie terminal, a gantry and the
 * Starliner on its pad: a chrome retro rocket with red fins and a glass
 * bubble at the nose that you ride in. E at the departures gate flies you to
 * Mars (Jack, Dec 20 2026: "a spaceport where you can just go to a different
 * planet because why not"). E at the ship on Mars flies you home. It flew to
 * Planet Nova, a ringed sky city of its own, until Jack took Nova out on
 * Dec 25 2026, and Kai's Nova Beam went with it.
 *
 * The flight is a pure function of its clock (`flightAt` in layout.ts), so
 * `devSeek(t)` is the same as waiting; under SwiftShader that is the only
 * way to see it. The flight is this player's own, like Cape Vibe's.
 *
 * Budget: no real lights. Lamps, windows, the rim and the flame are emissive
 * or additive; static parts are merged per material.
 */
import * as THREE from "three";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { canvas, merge, rng, signTexture, tex } from "@/city/landmarks/common";
import {
  CAUSEWAY,
  DECK,
  FLIGHT,
  FLIGHT_T,
  GATE,
  MARS,
  MARS_PAD,
  PAD,
  PAD_Y,
  PLATFORM,
  PORT_PAD,
  TERMINAL,
  flightAt,
  type FlightPhase,
  type V3,
} from "./layout";

export interface SpaceportUi {
  /** At the departures gate ("port") or beside the ship on Mars ("mars"). */
  near: "port" | "mars" | null;
  riding: boolean;
  phase: FlightPhase | null;
  headline: string | null;
  caption: string | null;
  /** Where the flight is going. */
  dest: "mars" | "home" | null;
}

export type SpaceportEvent = { type: "liftoff"; dest: "mars" | "home" } | { type: "landed"; dest: "mars" | "home" };

export interface Spaceport {
  group: THREE.Group;
  boxes: WorldBox[];
  /** The departures gate, on the platform. */
  entrance: THREE.Vector3;
  /** Where you stand on Mars after a flight. */
  marsSpawn: THREE.Vector3;
  update(dt: number, player: THREE.Vector3): THREE.Vector3 | null;
  events(): SpaceportEvent[];
  canAct(player: THREE.Vector3): boolean;
  act(player: THREE.Vector3): boolean;
  riding(): boolean;
  /** What a rider adds to their position broadcast: `star:<dest>:<start ms>`. */
  rideTag(): string | null;
  /** Where somebody with that tag stands in their bubble right now. */
  rideAt(tag: string): { x: number; y: number; z: number } | null;
  /** Fly a ship for every friend on a flight (their tags), so you see the
   *  Starliner they are in and not just them in the sky (Kai, Dec 20). */
  syncRemote(tags: string[]): void;
  ui(player: THREE.Vector3): SpaceportUi;
  cameraShot(): { eye: THREE.Vector3; look: THREE.Vector3; fov: number } | null;
  setNight(night: boolean): void;
  devSeek(t: number): void;
  devState(): unknown;
  dispose(): void;
}

const UP = new THREE.Vector3(0, 1, 0);
/** Ship-local: where the bubble's centre is, and the rider's feet under it. */
const BUBBLE_Y = 16;
const FEET_BELOW = 1.25;
/** Most the ship leans over toward its destination, mid-cruise. */
const MAX_LEAN = (72 * Math.PI) / 180;

export function buildSpaceport(opts: { lowDetail?: boolean }): Spaceport {
  const low = !!opts.lowDetail;
  const group = new THREE.Group();
  group.name = "vibe-spaceport";
  const boxes: WorldBox[] = [];
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);
  const solid = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number) =>
    boxes.push({ minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1), base: y0, height: y1 });

  // Static geometry, merged per material at the end.
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const put = (m: THREE.Material, g: THREE.BufferGeometry, x = 0, y = 0, z = 0) => {
    g.translate(x, y, z);
    if (!parts.has(m)) parts.set(m, []);
    parts.get(m)!.push(g);
    return g;
  };
  const box = (m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => put(m, new THREE.BoxGeometry(w, h, d), x, y, z);

  // ---- Materials ----------------------------------------------------------------------
  const white = keep(new THREE.MeshStandardMaterial({ color: 0xf5f6f7, roughness: 0.4 }));
  const steel = keep(new THREE.MeshStandardMaterial({ color: 0x9aa4ae, metalness: 0.6, roughness: 0.35 }));
  const darkSteel = keep(new THREE.MeshStandardMaterial({ color: 0x3a4048, metalness: 0.5, roughness: 0.5 }));
  const teal = keep(new THREE.MeshStandardMaterial({ color: 0x2ec4b6, roughness: 0.5 }));
  const coral = keep(new THREE.MeshStandardMaterial({ color: 0xff6b5a, roughness: 0.5 }));
  const mustard = keep(new THREE.MeshStandardMaterial({ color: 0xf4c542, roughness: 0.5 }));
  const glass = keep(new THREE.MeshStandardMaterial({ color: 0x2a4a60, metalness: 0.4, roughness: 0.05, emissive: 0x9fe8ff, emissiveIntensity: 0.05 }));
  const glow = keep(new THREE.MeshStandardMaterial({ color: 0x9ff3ff, emissive: 0x6fe8ff, emissiveIntensity: 0.4 }));
  const warm = keep(new THREE.MeshStandardMaterial({ color: 0xfff1c9, emissive: 0xffd27a, emissiveIntensity: 0.2 }));
  const grating = (() => {
    const { c, x } = canvas(256);
    x.fillStyle = "#5d646c";
    x.fillRect(0, 0, 256, 256);
    x.strokeStyle = "#3e444b";
    x.lineWidth = 3;
    for (let i = 0; i <= 256; i += 16) {
      x.beginPath();
      x.moveTo(i, 0);
      x.lineTo(i, 256);
      x.moveTo(0, i);
      x.lineTo(256, i);
      x.stroke();
    }
    const t = keep(tex(c, true));
    t.repeat.set(15, 15);
    return t;
  })();
  const deckMat = keep(new THREE.MeshStandardMaterial({ map: grating, roughness: 0.8, metalness: 0.3 }));
  const padTex = (() => {
    const { c, x } = canvas(512);
    x.fillStyle = "#3a3f45";
    x.fillRect(0, 0, 512, 512);
    x.strokeStyle = "#f4c542";
    x.lineWidth = 18;
    x.beginPath();
    x.arc(256, 256, 236, 0, Math.PI * 2);
    x.stroke();
    // Hazard ring.
    for (let i = 0; i < 36; i++) {
      x.fillStyle = i % 2 ? "#111" : "#f4c542";
      x.beginPath();
      x.arc(256, 256, 212, (i / 36) * Math.PI * 2, ((i + 1) / 36) * Math.PI * 2);
      x.arc(256, 256, 188, ((i + 1) / 36) * Math.PI * 2, (i / 36) * Math.PI * 2, true);
      x.fill();
    }
    x.fillStyle = "#2a2e33";
    x.beginPath();
    x.arc(256, 256, 150, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = "#ffffff";
    x.font = "900 150px system-ui, sans-serif";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText("V", 256, 262);
    return keep(tex(c, false));
  })();
  const padMat = keep(new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.85 }));

  // ---- The platform -------------------------------------------------------------------
  const P = PLATFORM;
  const pcx = (P.x0 + P.x1) / 2;
  const pcz = (P.z0 + P.z1) / 2;
  {
    const w = P.x1 - P.x0;
    const d = P.z1 - P.z0;
    box(deckMat, w, 0.8, d, pcx, PAD_Y - 0.4, pcz);
    box(darkSteel, w + 0.6, 1.6, d + 0.6, pcx, PAD_Y - 1.6, pcz);
    solid(P.x0, P.x1, P.z0, P.z1, PAD_Y - 1, PAD_Y);
    // Legs into the sea, with a brace ring under the deck.
    for (const lx of [P.x0 + 4, pcx, P.x1 - 4]) {
      for (const lz of [P.z0 + 4, P.z1 - 4]) {
        put(darkSteel, new THREE.CylinderGeometry(1.5, 1.9, 18, 14), lx, PAD_Y - 2.4 - 9, lz);
        put(mustard, new THREE.CylinderGeometry(1.95, 1.95, 1.0, 14), lx, 0.6, lz);
      }
    }
    // Railing round the edge (open where the causeway lands), a low wall to walk into.
    const rail = (x0: number, x1: number, z0: number, z1: number) => {
      box(steel, Math.max(0.12, x1 - x0), 0.08, Math.max(0.12, z1 - z0), (x0 + x1) / 2, PAD_Y + 1.1, (z0 + z1) / 2);
      box(white, Math.max(0.12, x1 - x0), 0.35, Math.max(0.12, z1 - z0), (x0 + x1) / 2, PAD_Y + 0.18, (z0 + z1) / 2);
      solid(x0 - 0.06, x1 + 0.06, z0 - 0.06, z1 + 0.06, PAD_Y, PAD_Y + 1.15);
      const n = Math.max(1, Math.round(Math.max(x1 - x0, z1 - z0) / 2.5));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        box(steel, 0.08, 1.1, 0.08, x0 + (x1 - x0) * t, PAD_Y + 0.55, z0 + (z1 - z0) * t);
      }
    };
    rail(P.x0, P.x1, P.z0, P.z0);
    rail(P.x1, P.x1, P.z0, P.z1);
    rail(P.x0, P.x1, P.z1, P.z1);
    rail(P.x0, P.x0, P.z0, CAUSEWAY.z0);
    rail(P.x0, P.x0, CAUSEWAY.z1, P.z1);
    // The launch pad: a raised disc with the hazard ring and the V.
    const pad = new THREE.CylinderGeometry(PAD.r, PAD.r + 0.6, 0.3, 48);
    put(darkSteel, pad, PAD.x, PAD_Y + 0.15, PAD.z);
    const face = new THREE.CircleGeometry(PAD.r - 0.1, 48);
    face.rotateX(-Math.PI / 2);
    put(padMat, face, PAD.x, PAD_Y + 0.31, PAD.z);
    solid(PAD.x - PAD.r * 0.7, PAD.x + PAD.r * 0.7, PAD.z - PAD.r * 0.7, PAD.z + PAD.r * 0.7, PAD_Y, PAD_Y + 0.3);
    // Gantry: a lattice tower east of the pad with an arm to the bubble.
    const gx = PAD.x + PAD.r + 3.5;
    const gz = PAD.z;
    const H = 22;
    for (const sx of [-1.4, 1.4]) for (const sz of [-1.4, 1.4]) put(coral, new THREE.BoxGeometry(0.35, H, 0.35), gx + sx, PAD_Y + H / 2, gz + sz);
    for (let y = 2; y < H; y += 2.5) {
      box(coral, 3.1, 0.2, 0.2, gx, PAD_Y + y, gz - 1.4);
      box(coral, 3.1, 0.2, 0.2, gx, PAD_Y + y, gz + 1.4);
      box(coral, 0.2, 0.2, 3.1, gx - 1.4, PAD_Y + y, gz);
      box(coral, 0.2, 0.2, 3.1, gx + 1.4, PAD_Y + y, gz);
      const brace = new THREE.BoxGeometry(0.12, 3.3, 0.12);
      brace.rotateX(0.75 * ((y / 2.5) % 2 ? 1 : -1));
      put(coral, brace, gx - 1.4, PAD_Y + y + 1.25, gz);
    }
    box(coral, PAD.r + 1.5, 0.5, 1.4, gx - (PAD.r + 1.5) / 2 - 1.4, PAD_Y + BUBBLE_Y - 1.6, gz);
    put(warm, new THREE.SphereGeometry(0.35, 10, 8), gx, PAD_Y + H + 0.5, gz);
    solid(gx - 1.6, gx + 1.6, gz - 1.6, gz + 1.6, PAD_Y, PAD_Y + H);
    // Light masts at the corners (emissive heads).
    for (const [lx, lz] of [[P.x0 + 2, P.z0 + 2], [P.x1 - 2, P.z0 + 2], [P.x1 - 2, P.z1 - 2]]) {
      put(steel, new THREE.CylinderGeometry(0.15, 0.22, 14, 8), lx, PAD_Y + 7, lz);
      box(warm, 1.6, 0.5, 1.6, lx, PAD_Y + 14.2, lz);
    }
  }

  // ---- The causeway: steps from the Club's deck up to the platform -------------------
  {
    const C = CAUSEWAY;
    const run = (C.x1 - C.x0) / C.steps;
    for (let i = 0; i < C.steps; i++) {
      const top = DECK + ((i + 1) / C.steps) * (PAD_Y - DECK);
      solid(C.x0 + i * run, C.x1 + 0.5, C.z0, C.z1, top - 0.6, top);
    }
    const len = Math.hypot(C.x1 - C.x0, PAD_Y - DECK);
    const slab = new THREE.BoxGeometry(len, 0.4, C.z1 - C.z0);
    slab.rotateZ(Math.atan2(PAD_Y - DECK, C.x1 - C.x0));
    put(white, slab, (C.x0 + C.x1) / 2, (DECK + PAD_Y) / 2 - 0.2, (C.z0 + C.z1) / 2);
    // Glowing kerbs both sides, and three piers under it.
    for (const s of [C.z0 + 0.15, C.z1 - 0.15]) {
      const k = new THREE.BoxGeometry(len, 0.25, 0.3);
      k.rotateZ(Math.atan2(PAD_Y - DECK, C.x1 - C.x0));
      put(glow, k, (C.x0 + C.x1) / 2, (DECK + PAD_Y) / 2 + 0.15, s);
    }
    for (const px of [C.x0 + 5, (C.x0 + C.x1) / 2, C.x1 - 4]) put(darkSteel, new THREE.CylinderGeometry(0.8, 1, 12, 10), px, -4, (C.z0 + C.z1) / 2);
  }

  // ---- The terminal: glass under a boomerang roof, and the sign pylon ---------------
  {
    const T = TERMINAL;
    const cx = (T.x0 + T.x1) / 2;
    const cz = (T.z0 + T.z1) / 2;
    const w = T.x1 - T.x0;
    const d = T.z1 - T.z0;
    box(white, w, 0.3, d, cx, PAD_Y + 0.15, cz);
    put(glass, new THREE.BoxGeometry(w - 1, 4, d - 1), cx, PAD_Y + 2.3, cz);
    solid(T.x0 + 0.5, T.x1 - 0.5, T.z0 + 0.5, T.z1 - 0.5, PAD_Y, PAD_Y + T.h);
    // Boomerang roof: two slabs rising to the ends, meeting low in the middle.
    for (const s of [-1, 1]) {
      const r = new THREE.BoxGeometry(w / 2 + 2, 0.35, d + 3);
      r.rotateZ(s * 0.16);
      put(teal, r, cx + s * (w / 4 + 0.6), PAD_Y + 4.9 + 1.0, cz);
    }
    // Slanted columns, Googie style.
    for (const x of [T.x0 + 1, cx, T.x1 - 1]) {
      const c = new THREE.CylinderGeometry(0.18, 0.18, 4.8, 8);
      c.rotateX(0.2);
      put(white, c, x, PAD_Y + 2.4, T.z1 + 0.8);
    }
    // The pylon: a tall fin with a starburst, at the gate.
    const px = GATE.x - 6;
    const pz = GATE.z - 2;
    const fin = new THREE.BoxGeometry(0.6, 16, 3.2);
    put(coral, fin, px, PAD_Y + 8, pz);
    solid(px - 0.3, px + 0.3, pz - 1.6, pz + 1.6, PAD_Y, PAD_Y + 16);
    put(mustard, new THREE.SphereGeometry(0.9, 14, 10), px, PAD_Y + 16.8, pz);
    for (let i = 0; i < 8; i++) {
      const sp = new THREE.CylinderGeometry(0.06, 0.06, 4, 5);
      sp.rotateZ((i / 8) * Math.PI);
      put(mustard, sp, px, PAD_Y + 16.8, pz);
    }
    const sign = new THREE.Mesh(
      keep(new THREE.PlaneGeometry(2.8, 13)),
      keep(new THREE.MeshStandardMaterial({ map: keep(signVertical("VIBE SPACEPORT")), emissive: 0xffffff, emissiveIntensity: 0.12 })),
    );
    sign.position.set(px + 0.32, PAD_Y + 8, pz);
    sign.rotation.y = Math.PI / 2;
    group.add(sign);
    const sign2 = sign.clone();
    sign2.position.x = px - 0.32;
    sign2.rotation.y = -Math.PI / 2;
    group.add(sign2);
  }

  // ---- The departures gate: a kiosk and the board ---------------------------------------
  const boardCanvas = canvas(1024, 512);
  const boardTex = keep(tex(boardCanvas.c, false));
  const drawBoard = (status: string) => {
    const x = boardCanvas.x;
    x.fillStyle = "#0b1020";
    x.fillRect(0, 0, 1024, 512);
    x.fillStyle = "#f4c542";
    x.font = "900 64px ui-monospace, Menlo, monospace";
    x.textAlign = "left";
    x.textBaseline = "top";
    x.fillText("DEPARTURES", 48, 36);
    x.fillStyle = "#9ff3ff";
    x.font = "700 52px ui-monospace, Menlo, monospace";
    x.fillText("VS-1  MARS", 48, 150);
    x.fillStyle = status === "BOARDING" ? "#7dff8a" : "#ffffff";
    x.fillText(status.padStart(12, " "), 560, 150);
    x.fillStyle = "#566078";
    x.fillText("VS-2  BIG STEEL   CAPE VIBE", 48, 240);
    x.fillText("VS-3  THE MOON      JETPACK", 48, 320);
    x.fillStyle = "#ff6b5a";
    x.font = "700 40px ui-monospace, Menlo, monospace";
    x.fillText("PRESS E AT THE GATE TO BOARD", 48, 420);
    boardTex.needsUpdate = true;
  };
  drawBoard("BOARDING");
  {
    const bx = GATE.x;
    const bz = GATE.z - 3.2;
    const board = new THREE.Mesh(keep(new THREE.PlaneGeometry(6, 3)), keep(new THREE.MeshStandardMaterial({ map: boardTex, emissive: 0xffffff, emissiveMap: boardTex, emissiveIntensity: 0.9 })));
    board.position.set(bx, PAD_Y + 4.2, bz);
    group.add(board);
    box(darkSteel, 6.4, 3.4, 0.3, bx, PAD_Y + 4.2, bz - 0.2);
    for (const s of [-1, 1]) box(steel, 0.2, 3, 0.2, bx + s * 2.8, PAD_Y + 1.5, bz - 0.2);
    // The gate: two glowing posts and a turnstile-ish bar.
    for (const s of [-1, 1]) put(glow, new THREE.CylinderGeometry(0.18, 0.18, 1.4, 10), GATE.x + s * 1.4, PAD_Y + 0.7, GATE.z);
    box(white, 2.8, 0.12, 0.3, GATE.x, PAD_Y + 1.2, GATE.z);
  }


  for (const [m, list] of parts) {
    const mesh = new THREE.Mesh(keep(merge(list)), m);
    mesh.castShadow = !low;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // ---- The Starliner -------------------------------------------------------------------
  const ship = new THREE.Group();
  ship.name = "starliner";
  const chrome = keep(new THREE.MeshStandardMaterial({ color: 0xe9eef2, metalness: 0.55, roughness: 0.22 }));
  const red = keep(new THREE.MeshStandardMaterial({ color: 0xe23b3b, roughness: 0.35, metalness: 0.2 }));
  const bubble = keep(new THREE.MeshStandardMaterial({ color: 0xcff3ff, transparent: true, opacity: 0.28, roughness: 0.02, metalness: 0.1, depthWrite: false }));
  const flameMat = keep(new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  const flameCore = keep(new THREE.MeshBasicMaterial({ color: 0xfff6d0, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
  let flame: THREE.Group;
  {
    const prof = [
      [0.01, 1.0],
      [1.7, 1.0],
      [2.25, 2.4],
      [2.45, 5.5],
      [2.35, 9.5],
      [2.0, 12.3],
      [1.55, 13.8],
      [1.25, 14.3],
      [0.01, 14.35],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const body = new THREE.Mesh(keep(new THREE.LatheGeometry(prof, 40)), chrome);
    body.castShadow = !low;
    ship.add(body);
    for (const y of [4.2, 10.4]) {
      const band = new THREE.Mesh(keep(new THREE.CylinderGeometry(2.46, 2.46, 0.55, 40, 1, true)), red);
      band.position.y = y;
      ship.add(band);
    }
    // Portholes round the passenger deck.
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const p = new THREE.Mesh(keep(new THREE.CircleGeometry(0.38, 16)), glass);
      p.position.set(Math.sin(a) * 2.42, 7.4, Math.cos(a) * 2.42);
      p.rotation.y = a;
      ship.add(p);
    }
    // Three swept fins, which are also its legs.
    const fin = new THREE.Shape();
    fin.moveTo(0, 0);
    fin.lineTo(3.6, -1.0);
    fin.lineTo(3.4, 0.4);
    fin.lineTo(0.4, 6.5);
    fin.lineTo(0, 6.5);
    fin.closePath();
    const fg = keep(new THREE.ExtrudeGeometry(fin, { depth: 0.22, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1 }));
    fg.translate(1.9, 1.0, -0.11);
    for (let i = 0; i < 3; i++) {
      const f = new THREE.Mesh(fg, red);
      f.rotation.y = (i / 3) * Math.PI * 2 + Math.PI / 6;
      f.castShadow = !low;
      ship.add(f);
    }
    // Engine bell.
    const bell = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.9, 1.4, 1.2, 24, 1, true)), darkSteel);
    bell.position.y = 0.45;
    ship.add(bell);
    // The bubble, its floor ring and the antenna.
    const b = new THREE.Mesh(keep(new THREE.SphereGeometry(1.85, 28, 20)), bubble);
    b.position.y = BUBBLE_Y;
    b.renderOrder = 2;
    ship.add(b);
    const floor = new THREE.Mesh(keep(new THREE.CylinderGeometry(1.35, 1.35, 0.12, 24)), chrome);
    floor.position.y = BUBBLE_Y - FEET_BELOW - 0.06;
    ship.add(floor);
    const collar = new THREE.Mesh(keep(new THREE.TorusGeometry(1.4, 0.18, 8, 32)), red);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 14.35;
    ship.add(collar);
    const ant = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.04, 0.08, 2.2, 6)), chrome);
    ant.position.y = BUBBLE_Y + 2.8;
    ship.add(ant);
    const tip = new THREE.Mesh(keep(new THREE.SphereGeometry(0.22, 10, 8)), glow);
    tip.position.y = BUBBLE_Y + 4;
    ship.add(tip);
    // Flame: an outer and an inner cone, additive.
    flame = new THREE.Group();
    flame.name = "flame";
    const outer = new THREE.Mesh(keep(new THREE.ConeGeometry(1.2, 9, 20, 1, true).translate(0, -4.5, 0).rotateX(Math.PI)), flameMat);
    outer.rotation.x = Math.PI;
    const inner = new THREE.Mesh(keep(new THREE.ConeGeometry(0.6, 5, 16, 1, true).translate(0, -2.5, 0).rotateX(Math.PI)), flameCore);
    inner.rotation.x = Math.PI;
    flame.add(outer, inner);
    flame.position.y = -0.1;
    flame.visible = false;
    ship.add(flame);
  }
  ship.traverse((o) => (o.frustumCulled = false));
  group.add(ship);

  // Smoke at the pad, as sprites in a pool.
  const SMOKE = low ? 60 : 160;
  const smokeTex = (() => {
    const { c, x } = canvas(64);
    const g = x.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, "rgba(255,255,255,0.9)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    return keep(tex(c, false));
  })();
  const smokePos = new Float32Array(SMOKE * 3).fill(-9999);
  const smokeVel = new Float32Array(SMOKE * 3);
  const smokeAge = new Float32Array(SMOKE).fill(99);
  const smokeGeo = keep(new THREE.BufferGeometry());
  smokeGeo.setAttribute("position", new THREE.BufferAttribute(smokePos, 3));
  const smoke = new THREE.Points(smokeGeo, keep(new THREE.PointsMaterial({ color: 0xe8e8ea, size: 7, map: smokeTex, transparent: true, opacity: 0.6, depthWrite: false })));
  smoke.frustumCulled = false;
  group.add(smoke);
  let smokeNext = 0;
  const puff = (x: number, y: number, z: number) => {
    const i = smokeNext;
    smokeNext = (smokeNext + 1) % SMOKE;
    const a = Math.random() * Math.PI * 2;
    const sp = 6 + Math.random() * 10;
    smokePos.set([x, y + 0.5, z], i * 3);
    smokeVel.set([Math.cos(a) * sp, 1 + Math.random() * 3, Math.sin(a) * sp], i * 3);
    smokeAge[i] = 0;
  };

  // ---- Flight state ----------------------------------------------------------------------
  type Flight = { from: V3; to: V3; t: number; dest: "mars" | "home" };
  let flight: Flight | null = null;
  let shipAt: "port" | "mars" = "port";
  const events: SpaceportEvent[] = [];
  let release: THREE.Vector3 | null = null;
  let lastPhase: FlightPhase | null = null;
  let devFrozen = false;
  const lock = new THREE.Vector3();
  const shipPos = new THREE.Vector3();
  const axis = new THREE.Vector3(0, 1, 0);
  const horiz = new THREE.Vector3(0, 0, -1);
  const q = new THREE.Quaternion();
  const camEye = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  let camLive = false;
  let clock = 0;

  const marsSpawn = new THREE.Vector3(MARS.x - 4, MARS.top + 0.05, MARS.z + 6);
  const portRelease = new THREE.Vector3(GATE.x + 4, PAD_Y + 0.05, PAD.z + PAD.r + 3);
  const marsRelease = new THREE.Vector3(MARS_PAD[0] - 8, MARS.top + 0.05, MARS_PAD[2] + 2);

  /** Pose the ship for a flight at time t: position, lean, flame. */
  const pose = (f: Flight | null) => {
    if (!f) {
      const p = shipAt === "port" ? PORT_PAD : MARS_PAD;
      shipPos.set(p[0], p[1] + 0.3, p[2]);
      axis.copy(UP);
      flame.visible = false;
    } else {
      const { p, phase } = flightAt(f.t, f.from, f.to);
      shipPos.set(p[0], p[1] + 0.3, p[2]);
      horiz.set(f.to[0] - f.from[0], 0, f.to[2] - f.from[2]).normalize();
      if (phase === "cruise") {
        const u = (f.t - FLIGHT.countdown - FLIGHT.climb) / FLIGHT.cruise;
        const lean = Math.sin(Math.PI * u) * MAX_LEAN;
        axis.copy(UP).multiplyScalar(Math.cos(lean)).addScaledVector(horiz, Math.sin(lean));
      } else axis.copy(UP);
      const firing = phase === "climb" || phase === "cruise" || phase === "descent" || (phase === "countdown" && f.t > FLIGHT.countdown - 1.2);
      flame.visible = firing;
      if (firing) {
        const k = phase === "countdown" ? 0.5 : phase === "descent" ? 0.75 : 1;
        flame.scale.set(1 + Math.random() * 0.12, k * (0.9 + Math.random() * 0.25), 1 + Math.random() * 0.12);
      }
    }
    q.setFromUnitVectors(UP, axis);
    ship.position.copy(shipPos);
    ship.quaternion.copy(q);
  };
  pose(null);

  // ---- Friends' flights --------------------------------------------------------------
  // A rider sends when their flight started (wall clock); the flight is a pure
  // function of its clock, so every copy draws the same ship in the same place.
  const remoteAxis = new THREE.Vector3();
  const remoteH = new THREE.Vector3();
  const remoteQ = new THREE.Quaternion();
  const parseTag = (tag: string) => {
    if (!tag.startsWith("star:")) return null;
    const [, dest, ms] = tag.split(":");
    const t0 = Number(ms);
    if ((dest !== "mars" && dest !== "home") || !Number.isFinite(t0)) return null;
    const t = (Date.now() - t0) / 1000;
    if (t < 0 || t >= FLIGHT_T) return null;
    const f: Flight = dest === "mars" ? { from: PORT_PAD, to: MARS_PAD, t, dest } : { from: MARS_PAD, to: PORT_PAD, t, dest };
    return f;
  };
  /** The ship's position and tilt for a flight, without touching our own ship. */
  const poseOf = (f: Flight, pos: THREE.Vector3, quat: THREE.Quaternion) => {
    const { p, phase } = flightAt(f.t, f.from, f.to);
    pos.set(p[0], p[1] + 0.3, p[2]);
    remoteH.set(f.to[0] - f.from[0], 0, f.to[2] - f.from[2]).normalize();
    if (phase === "cruise") {
      const u = (f.t - FLIGHT.countdown - FLIGHT.climb) / FLIGHT.cruise;
      const lean = Math.sin(Math.PI * u) * MAX_LEAN;
      remoteAxis.copy(UP).multiplyScalar(Math.cos(lean)).addScaledVector(remoteH, Math.sin(lean));
    } else remoteAxis.copy(UP);
    quat.setFromUnitVectors(UP, remoteAxis);
    return phase;
  };
  const ghosts: THREE.Object3D[] = [];
  const ghostShip = (i: number) => {
    while (ghosts.length <= i) {
      const g = ship.clone(true);
      g.name = "starliner-friend";
      g.visible = false;
      group.add(g);
      ghosts.push(g);
    }
    return ghosts[i];
  };
  const remotePos = new THREE.Vector3();
  let flightStartMs = 0;

  const bubbleWorld = (out: THREE.Vector3) => out.set(0, BUBBLE_Y, 0).applyQuaternion(ship.quaternion).add(ship.position);

  const start = (dest: "mars" | "home") => {
    flightStartMs = Date.now();
    flight = dest === "mars" ? { from: PORT_PAD, to: MARS_PAD, t: 0, dest } : { from: MARS_PAD, to: PORT_PAD, t: 0, dest };
    lastPhase = "countdown";
    camLive = false;
    drawBoard(dest === "mars" ? "DEPARTING" : "ARRIVING");
  };
  const nearPort = (p: THREE.Vector3) => Math.hypot(p.x - GATE.x, p.z - GATE.z) < 3.2 && Math.abs(p.y - PAD_Y) < 2.5;
  const nearMars = (p: THREE.Vector3) => Math.hypot(p.x - MARS_PAD[0], p.z - MARS_PAD[2]) < 7 && Math.abs(p.y - MARS.top) < 3;

  return {
    group,
    boxes,
    entrance: new THREE.Vector3(GATE.x - 1.5, PAD_Y + 0.05, GATE.z + 1.5),
    marsSpawn,
    update(dt, player) {
      clock += dt;
      // The ship waits on Mars while you are there; once you are home some
      // other way, a second Starliner is on the pad.
      if (!flight && shipAt === "mars" && player.distanceTo(marsSpawn) > 300 && Math.hypot(player.x - PAD.x, player.z - PAD.z) < 300) shipAt = "port";
      if (flight) {
        if (!devFrozen) flight.t += dt;
        const { phase } = flightAt(flight.t, flight.from, flight.to);
        if (phase !== lastPhase) {
          if (phase === "climb") events.push({ type: "liftoff", dest: flight.dest });
          lastPhase = phase;
        }
        // Smoke at the pad for liftoff and touchdown.
        const ft = flight.t;
        const atPad = (phase === "countdown" && ft > FLIGHT.countdown - 1.5) || (phase === "climb" && ft < FLIGHT.countdown + 3) || (phase === "descent" && ft > FLIGHT_T - 3);
        if (atPad) {
          const p = phase === "descent" ? flight.to : flight.from;
          const n = Math.ceil(dt * 70);
          for (let i = 0; i < n; i++) puff(p[0], p[1], p[2]);
        }
        if (phase === "landed") {
          const dest = flight.dest;
          shipAt = dest === "mars" ? "mars" : "port";
          flight = null;
          lastPhase = null;
          release = (dest === "mars" ? marsRelease : portRelease).clone();
          events.push({ type: "landed", dest });
          drawBoard("BOARDING");
          pose(null);
        } else {
          pose(flight);
        }
      } else pose(null);
      // Smoke drifts out and up, and fades by shrinking out of the pool.
      for (let i = 0; i < SMOKE; i++) {
        if (smokeAge[i] > 4) {
          smokePos[i * 3 + 1] = -9999;
          continue;
        }
        smokeAge[i] += dt;
        const k = Math.exp(-1.2 * dt);
        smokeVel[i * 3] *= k;
        smokeVel[i * 3 + 2] *= k;
        smokePos[i * 3] += smokeVel[i * 3] * dt;
        smokePos[i * 3 + 1] += smokeVel[i * 3 + 1] * dt;
        smokePos[i * 3 + 2] += smokeVel[i * 3 + 2] * dt;
      }
      (smokeGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      if (release) {
        const r = release;
        release = null;
        return r;
      }
      if (!flight) return null;
      bubbleWorld(lock);
      lock.y -= FEET_BELOW;
      return lock;
    },
    events() {
      return events.splice(0, events.length);
    },
    canAct(player) {
      if (flight) return false;
      return (shipAt === "port" && nearPort(player)) || (shipAt === "mars" && nearMars(player));
    },
    act(player) {
      if (flight) return false;
      if (shipAt === "port" && nearPort(player)) {
        start("mars");
        return true;
      }
      if (shipAt === "mars" && nearMars(player)) {
        start("home");
        return true;
      }
      return false;
    },
    riding: () => !!flight,
    rideTag() {
      if (!flight) return null;
      // Seeked or frozen by a script: say where the flight really is.
      if (devFrozen) flightStartMs = Date.now() - flight.t * 1000;
      return `star:${flight.dest}:${Math.round(flightStartMs)}`;
    },
    rideAt(tag) {
      const f = parseTag(tag);
      if (!f) return null;
      poseOf(f, remotePos, remoteQ);
      const b = new THREE.Vector3(0, BUBBLE_Y - FEET_BELOW, 0).applyQuaternion(remoteQ).add(remotePos);
      return { x: b.x, y: b.y, z: b.z };
    },
    syncRemote(tags) {
      // One ship per flight: friends who left together share it, and our own
      // flight is drawn by our own ship.
      const mine = flight ? `star:${flight.dest}:${Math.round(flightStartMs)}` : "";
      const seen = new Set<string>();
      let n = 0;
      for (const tag of tags) {
        const f = parseTag(tag);
        if (!f) continue;
        const key = `${f.dest}:${Math.round(f.t)}`;
        if (seen.has(key) || (mine && Math.abs(Number(tag.split(":")[2]) - flightStartMs) < 1500 && tag.split(":")[1] === flight?.dest)) continue;
        seen.add(key);
        const g = ghostShip(n++);
        const phase = poseOf(f, g.position, g.quaternion);
        g.visible = true;
        const fl = g.getObjectByName("flame");
        if (fl) fl.visible = phase === "climb" || phase === "cruise" || phase === "descent";
      }
      for (let i = n; i < ghosts.length; i++) ghosts[i].visible = false;
    },
    ui(player) {
      const near = flight ? null : shipAt === "port" && nearPort(player) ? "port" : shipAt === "mars" && nearMars(player) ? "mars" : null;
      if (!flight) return { near, riding: false, phase: null, headline: null, caption: null, dest: null };
      const { phase } = flightAt(flight.t, flight.from, flight.to);
      const going = flight.dest === "mars" ? "Mars" : "Vibe Marina";
      let headline: string | null = null;
      let caption: string | null = null;
      if (phase === "countdown") {
        headline = `T-${Math.max(1, Math.ceil(FLIGHT.countdown - flight.t))}`;
        caption = `Starliner VS-1 to ${going}. Hold on to your bubble.`;
      } else if (phase === "climb") {
        headline = flight.t < FLIGHT.countdown + 2.5 ? "LIFTOFF" : "CLIMBING";
        caption = flight.dest === "mars" ? "Look down: that is the marina, and the whole city." : "Leaving Mars. The gremlins will not miss you.";
      } else if (phase === "cruise") {
        headline = flight.dest === "mars" ? "NEXT STOP MARS" : "HOMEWARD";
        caption = flight.dest === "mars" ? "Red dust, a lot of gremlins, and a very small welcome sign." : "The city lights are coming up.";
      } else if (phase === "descent") {
        headline = "TOUCHDOWN IN " + Math.max(1, Math.ceil(FLIGHT_T - flight.t));
        caption = `Landing on the pad at ${going}.`;
      }
      return { near: null, riding: true, phase, headline, caption, dest: flight.dest };
    },
    cameraShot() {
      if (!flight) return null;
      const { phase } = flightAt(flight.t, flight.from, flight.to);
      const side = new THREE.Vector3().crossVectors(UP, horiz).normalize();
      const eye = new THREE.Vector3();
      const look = new THREE.Vector3();
      if (phase === "countdown") {
        const p = flight.from;
        eye.set(p[0], p[1], p[2]).addScaledVector(horiz, -30).addScaledVector(side, 18).add(new THREE.Vector3(0, 7, 0));
        look.set(p[0], p[1] + 11, p[2]);
      } else {
        const b = bubbleWorld(new THREE.Vector3());
        eye.copy(shipPos).addScaledVector(horiz, -34).addScaledVector(side, 16).add(new THREE.Vector3(0, phase === "descent" ? 14 : 6, 0));
        look.copy(b).addScaledVector(axis, -4);
        // Mid-flight, lean the view toward where you are going, so the
        // planet (or the marina) is ahead of the ship and not off the
        // bottom of the frame.
        if (phase === "cruise" || phase === "climb") {
          const to = new THREE.Vector3(flight.to[0], flight.to[1], flight.to[2]);
          const k = phase === "cruise" ? 0.2 : Math.max(0, (flight.t - FLIGHT.countdown - FLIGHT.climb + 3) / 3) * 0.2;
          look.lerp(to, k);
        }
      }
      if (!camLive) {
        camEye.copy(eye);
        camLook.copy(look);
        camLive = true;
      } else {
        camEye.lerp(eye, 0.12);
        camLook.lerp(look, 0.2);
      }
      return { eye: camEye.clone(), look: camLook.clone(), fov: 58 };
    },
    setNight(night) {
      warm.emissiveIntensity = night ? 2.2 : 0.2;
      glow.emissiveIntensity = night ? 1.6 : 0.4;
      glass.emissiveIntensity = night ? 0.3 : 0.05;
    },
    devSeek(t) {
      if (!flight) start("mars");
      if (flight) {
        flight.t = t;
        devFrozen = true;
      }
    },
    devState() {
      return {
        shipAt,
        flight: flight ? { t: flight.t, dest: flight.dest, phase: flightAt(flight.t, flight.from, flight.to).phase } : null,
        ship: ship.position.toArray(),
        axis: axis.toArray(),
        friends: ghosts.filter((g) => g.visible).map((g) => g.position.toArray().map(Math.round)),
      };
    },
    dispose() {
      trash.forEach((t) => t.dispose());
    },
  };
}

/** A tall vertical sign: letters stacked, Googie style. */
function signVertical(text: string) {
  const { c, x } = canvas(256, 1200);
  x.fillStyle = "#14233f";
  x.fillRect(0, 0, 256, 1200);
  x.fillStyle = "#f4c542";
  x.font = "900 92px system-ui, sans-serif";
  x.textAlign = "center";
  x.textBaseline = "middle";
  const letters = text.split("");
  const step = 1150 / letters.length;
  letters.forEach((ch, i) => x.fillText(ch, 128, 40 + step * i + step / 2));
  return tex(c, false);
}
