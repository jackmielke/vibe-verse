/**
 * launchSite — Cape Vibe, a rocket launch island off Vibe Island's south rim,
 * joined to it by a steel walkway. On the pad stands Big Steel: a stainless
 * two-stage rocket on a ring-shaped launch mount, next to a lattice catch
 * tower with two "chopstick" arms.
 *
 * ## A launch
 *
 * Walk to the console on the viewing deck and press E (or the pill). The
 * whole flight is a pure function of the launch clock `t`, so seeking it is
 * the same as waiting for it (that is what `devSeek` does, and it is how the
 * flight is checked under SwiftShader at one frame a second):
 *
 *    0..10  countdown, vapour venting off the tanks
 *   10      ignition, a steam cloud rolls out across the pad
 *   11      liftoff, pitching over gently toward Mars
 *   25      hot staging: the ship lights up and leaves for Mars
 *   25..43  the booster flips, burns back toward the tower and falls
 *   43..49  landing burn, the chopsticks close and catch it
 *   52..60  the arms lower the booster back onto the mount
 *   63..70  a fresh ship is stacked, the pad is ready again
 *
 * Meanwhile the ship cruises across the sky, belly-flops, flips and lands on
 * the Mars pad at t = 58. Choose "Ride to Mars" and you are aboard: the
 * camera chases the ship and you step out on Mars. The first ship to land
 * stays parked there for the rest of the visit.
 *
 * The page reads where the player must stand (`update` returns it) and where
 * the camera goes (`cameraShot`), the same contract as Vibe Links.
 *
 * Built in world space, +Y up. No real lights: the engine glow is sprites,
 * because a PointLight would change the light count of every material in
 * the city and recompile all of it.
 */
import * as THREE from "three";
import { frustum, type Solid } from "@/city/player/solids";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { calmSounds } from "@/lib/worldSound";

// ---- Timeline (seconds from pressing Launch) --------------------------------
const T_IGNITE = 10;
const T_LIFTOFF = 11;
const T_STAGE = 25;
const T_FLIP_END = 29;
const T_BOOSTBACK_END = 33;
const T_HOVER = 43;
const T_CATCH = 49;
const T_LOWER0 = 52;
const T_LOWER1 = 60;
const T_RESTACK = 63;
const T_READY = 70;
const T_SHIP_BELLY = 44;
const T_SHIP_FLIP = 53;
const T_SHIP_LAND = 58;

// ---- Dimensions (metres) ----------------------------------------------------
const R = 3; // rocket radius
const BOOSTER_H = 36;
const STAGE_RING = 2; // hot-staging ring on top of the booster
const SHIP_BODY = 22;
const SHIP_NOSE = 9;
const MOUNT_H = 14.5; // booster base when stacked, above the islet
const CATCH_BASE = 24; // booster base when held by the arms after a catch
const PIN_Y = 32.7; // underside of the catch pins, booster-local
const ARM_HALF_H = 1.1;
const ARM_STACKED = MOUNT_H + PIN_Y - ARM_HALF_H;
const ARM_PARK = CATCH_BASE + PIN_Y - ARM_HALF_H;
const ARM_SHIP = MOUNT_H + BOOSTER_H + STAGE_RING + 10;
const ARM_OPEN = 1.0;
const TOWER_H = 92;
const TOWER_HALF = 3.5;

const smooth = (a: number, b: number, x: number) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

/** Cubic Hermite on vectors: p0, p1 positions; m0, m1 tangents already scaled by duration. */
function hermite(out: THREE.Vector3, p0: THREE.Vector3, m0: THREE.Vector3, p1: THREE.Vector3, m1: THREE.Vector3, u: number) {
  const u2 = u * u;
  const u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;
  return out
    .copy(p0).multiplyScalar(h00)
    .addScaledVector(m0, h10)
    .addScaledVector(p1, h01)
    .addScaledVector(m1, h11);
}
function bezier(out: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, u: number) {
  const v = 1 - u;
  return out
    .copy(a).multiplyScalar(v * v * v)
    .addScaledVector(b, 3 * v * v * u)
    .addScaledVector(c, 3 * v * u * u)
    .addScaledVector(d, u * u * u);
}
function bezierTangent(out: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, u: number) {
  const v = 1 - u;
  return out
    .copy(b).sub(a).multiplyScalar(3 * v * v)
    .addScaledVector(c.clone().sub(b), 6 * v * u)
    .addScaledVector(d.clone().sub(c), 3 * u * u);
}

export type LaunchPhase =
  | "ready"
  | "countdown"
  | "ignition"
  | "liftoff"
  | "staging"
  | "boostback"
  | "landing"
  | "caught"
  | "restack";

export interface LaunchUi {
  /** Standing at the console with the pad ready. */
  near: boolean;
  /** Close enough to the site that the HUD should show the flight. */
  watching: boolean;
  phase: LaunchPhase;
  /** Big text: "T-7", "LIFTOFF", "CATCH!" */
  headline: string | null;
  /** Small text under it. */
  caption: string | null;
  cine: boolean;
  riding: boolean;
}

export type LaunchEvent =
  | { type: "liftoff" }
  | { type: "stage" }
  | { type: "catch" }
  | { type: "landed"; riding: boolean }
  | { type: "ready" };

export interface LaunchSite {
  group: THREE.Group;
  boxes: WorldBox[];
  entrance: THREE.Vector3;
  update(dt: number, ctx: { player: THREE.Vector3 }): THREE.Vector3 | null;
  events(): LaunchEvent[];
  /** E pressed at the console: launch. `ride` puts you aboard. */
  act(player: THREE.Vector3, ride?: boolean): boolean;
  /** Leave the launch camera (spectators only; riders are committed). */
  freeCam(): void;
  /**
   * The Nightly Show's launch: put the flight at `t` seconds on everybody's
   * copy from the shared clock. No camera grab (nobody pressed anything), and
   * a rider already aboard is left alone. Returns whether it took the flight.
   */
  showSync(t: number): boolean;
  ui(player: THREE.Vector3): LaunchUi;
  cameraShot(): { eye: THREE.Vector3; look: THREE.Vector3; fov: number } | null;
  devSeek(t: number): void;
  devState(): unknown;
  dispose(): void;
}

function canvasTex(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function buildLaunchSite(opts: {
  cx: number;
  cz: number;
  top: number;
  /** World z where the walkway starts on Vibe Island (at x = cx). */
  bridgeFromZ: number;
  /** Where the ship lands (world, on the Mars pad's surface). */
  mars: THREE.Vector3;
  lowDetail?: boolean;
  muted?: () => boolean;
  /** Round collision solids; the rock under the islet goes in here. */
  solids?: Solid[];
}): LaunchSite {
  const { cx, cz, top } = opts;
  const low = !!opts.lowDetail;
  const group = new THREE.Group();
  group.name = "cape-vibe";
  const boxes: WorldBox[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const mat = <M extends THREE.Material>(m: M) => (mats.push(m), m);
  const geo = <G extends THREE.BufferGeometry>(g: G) => (geos.push(g), g);
  const add = (parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, shadow = true) => {
    const o = new THREE.Mesh(geo(g), m);
    o.position.set(x, y, z);
    o.castShadow = shadow && !low;
    o.receiveShadow = true;
    parent.add(o);
    return o;
  };
  const solid = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number) =>
    boxes.push({ minX: cx + Math.min(x0, x1), maxX: cx + Math.max(x0, x1), minZ: cz + Math.min(z0, z1), maxZ: cz + Math.max(z0, z1), base: top + y0, height: top + y1 });

  // Site-local frame: origin at the islet's centre on its surface.
  const site = new THREE.Group();
  site.position.set(cx, top, cz);
  group.add(site);

  const HX = 34;
  const HZ = 32;
  const ROCKET = new THREE.Vector3(8, 0, 10);
  const TOWER = new THREE.Vector3(ROCKET.x - 14, 0, ROCKET.z);
  const CONSOLE = new THREE.Vector3(2, 0, -18);

  // Toward Mars, flat: the rocket pitches over this way.
  const D = new THREE.Vector3(opts.mars.x - cx, 0, opts.mars.z - cz).normalize();
  const UP = new THREE.Vector3(0, 1, 0);
  const TILT_AXIS = new THREE.Vector3().crossVectors(UP, D).normalize();

  // ---- Materials --------------------------------------------------------------
  const steelTex = canvasTex(256, 512, (x) => {
    x.fillStyle = "#d3d8dd";
    x.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 60; i++) {
      x.fillStyle = `rgba(${i % 2 ? 255 : 120},${i % 2 ? 255 : 128},${i % 2 ? 255 : 138},${0.05 + Math.random() * 0.06})`;
      x.fillRect(Math.random() * 256, 0, 1 + Math.random() * 5, 512);
    }
    // Weld rings, one every 64 px.
    for (let y = 0; y < 512; y += 64) {
      x.fillStyle = "rgba(90,96,104,0.55)";
      x.fillRect(0, y, 256, 3);
      x.fillStyle = "rgba(255,255,255,0.35)";
      x.fillRect(0, y + 3, 256, 1);
    }
  });
  steelTex.wrapS = steelTex.wrapT = THREE.RepeatWrapping;
  steelTex.repeat.set(3, 4);
  texs.push(steelTex);
  const steel = mat(new THREE.MeshStandardMaterial({ map: steelTex, color: 0xffffff, metalness: 0.35, roughness: 0.32 }));
  const tile = mat(new THREE.MeshStandardMaterial({ color: 0x18191c, roughness: 0.85, side: THREE.DoubleSide }));
  const darkSteel = mat(new THREE.MeshStandardMaterial({ color: 0x3b4046, metalness: 0.4, roughness: 0.55 }));
  const engineMat = mat(new THREE.MeshStandardMaterial({ color: 0x2a2c30, metalness: 0.5, roughness: 0.5, side: THREE.DoubleSide }));
  const concrete = mat(new THREE.MeshStandardMaterial({ color: 0x9a9da1, roughness: 0.95 }));
  const concreteDark = mat(new THREE.MeshStandardMaterial({ color: 0x5f6266, roughness: 0.95 }));
  const rock = mat(new THREE.MeshStandardMaterial({ color: 0x7d7468, roughness: 1, flatShading: true }));
  const sand = mat(new THREE.MeshStandardMaterial({ color: 0xd9c9a3, roughness: 1 }));
  const white = mat(new THREE.MeshStandardMaterial({ color: 0xf2f3f5, roughness: 0.4, metalness: 0.1 }));
  const rail = mat(new THREE.MeshStandardMaterial({ color: 0xffcc33, roughness: 0.5 }));
  const red = mat(new THREE.MeshStandardMaterial({ color: 0xe8384f, roughness: 0.35, emissive: 0x6a0f18 }));

  // ---- The islet ----------------------------------------------------------------
  {
    add(site, new THREE.BoxGeometry(HX * 2, 1.2, HZ * 2), sand, 0, -0.6, 0, false);
    solid(-HX, HX, -HZ, HZ, -9, 0);
    // The pad itself: a big concrete apron round the mount and tower.
    add(site, new THREE.BoxGeometry(44, 0.2, 34), concrete, ROCKET.x - 6, 0.1, ROCKET.z + 1, false);
    // Flame trench: a dark scorched square under the mount.
    add(site, new THREE.BoxGeometry(14, 0.06, 14), concreteDark, ROCKET.x, 0.23, ROCKET.z, false);
    const under = add(site, new THREE.ConeGeometry(38, 30, 10, 1), rock, 0, -16, 0, false);
    under.rotation.x = Math.PI;
    under.scale.set(1, 1, HZ / HX);
    // The rock as a solid, under the islet's box (which ends 9 m down).
    opts.solids?.push(frustum(cx, cz, top - 9, top - 31, 38 * (22 / 30) * (HZ / HX) * 0.95, 0, "cape-vibe-rock", "above"));
  }

  // ---- The walkway to Vibe Island -------------------------------------------
  {
    const z0 = opts.bridgeFromZ - cz; // site-local, negative
    const z1 = -HZ + 0.5;
    const len = z1 - z0;
    add(site, new THREE.BoxGeometry(3.2, 0.3, len), darkSteel, 0, -0.15, (z0 + z1) / 2, false);
    solid(-1.7, 1.7, z0 - 2, z1 + 1, -2, 0);
    for (const side of [-1.6, 1.6]) {
      add(site, new THREE.BoxGeometry(0.08, 0.08, len), rail, side, 1.05, (z0 + z1) / 2, false);
      for (let z = z0; z <= z1; z += len / 10) add(site, new THREE.BoxGeometry(0.08, 1.05, 0.08), rail, side, 0.52, z, false);
      solid(side - 0.08, side + 0.08, z0, z1, 0, 1.05);
    }
    // Arch over the walkway's end.
    const az = -HZ + 2;
    add(site, new THREE.BoxGeometry(0.4, 4.4, 0.4), darkSteel, -2.4, 2.2, az);
    add(site, new THREE.BoxGeometry(0.4, 4.4, 0.4), darkSteel, 2.4, 2.2, az);
    const t = canvasTex(1024, 256, (x) => {
      x.fillStyle = "#0b1020";
      x.fillRect(0, 0, 1024, 256);
      x.strokeStyle = "#ffcc33";
      x.lineWidth = 10;
      x.strokeRect(14, 14, 996, 228);
      x.fillStyle = "#ffffff";
      x.font = "900 118px system-ui, sans-serif";
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.fillText("🚀 CAPE VIBE", 512, 136);
    });
    texs.push(t);
    const sm = mat(new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.35 }));
    add(site, new THREE.BoxGeometry(5.4, 1.3, 0.25), sm, 0, 4.8, az);
  }

  // ---- Launch mount: a ring table on six legs ----------------------------------
  {
    const ring = add(site, new THREE.CylinderGeometry(6, 6, 1.6, 32, 1, true), darkSteel, ROCKET.x, MOUNT_H - 0.8, ROCKET.z);
    void ring;
    const deck = new THREE.RingGeometry(R + 0.3, 6, 32);
    deck.rotateX(-Math.PI / 2);
    add(site, deck, darkSteel, ROCKET.x, MOUNT_H, ROCKET.z);
    const deckUnder = new THREE.RingGeometry(R + 0.3, 6, 32);
    deckUnder.rotateX(Math.PI / 2);
    add(site, deckUnder, darkSteel, ROCKET.x, MOUNT_H - 1.6, ROCKET.z);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const lx = ROCKET.x + Math.cos(a) * 6.4;
      const lz = ROCKET.z + Math.sin(a) * 6.4;
      add(site, new THREE.BoxGeometry(1.4, MOUNT_H - 1.6, 1.4), concrete, lx, (MOUNT_H - 1.6) / 2, lz);
      solid(lx - 0.7, lx + 0.7, lz - 0.7, lz + 0.7, 0, MOUNT_H);
    }
  }

  // ---- Tower ----------------------------------------------------------------------
  const carriage = new THREE.Group();
  const armL = new THREE.Group();
  const armR = new THREE.Group();
  const beacon = new THREE.Sprite();
  {
    const parts: THREE.BufferGeometry[] = [];
    const beam = (w: number, h: number, d: number, m: THREE.Matrix4) => parts.push(new THREE.BoxGeometry(w, h, d).applyMatrix4(m));
    const s = TOWER_HALF - 0.3;
    for (const [x, z] of [[-s, -s], [s, -s], [s, s], [-s, s]]) beam(0.7, TOWER_H, 0.7, new THREE.Matrix4().makeTranslation(x, TOWER_H / 2, z));
    const bay = 6;
    const diag = Math.hypot(2 * s, bay);
    const ang = Math.atan2(bay, 2 * s);
    for (let y = 0; y <= TOWER_H - 0.1; y += bay) {
      beam(2 * s, 0.35, 0.35, new THREE.Matrix4().makeTranslation(0, y, -s));
      beam(2 * s, 0.35, 0.35, new THREE.Matrix4().makeTranslation(0, y, s));
      beam(0.35, 0.35, 2 * s, new THREE.Matrix4().makeTranslation(-s, y, 0));
      beam(0.35, 0.35, 2 * s, new THREE.Matrix4().makeTranslation(s, y, 0));
      if (y + bay > TOWER_H) break;
      const yc = y + bay / 2;
      for (const sign of [1, -1]) {
        // Faces at z = ±s (beams run along x), and at x = ±s (along z).
        for (const fz of [-s, s]) {
          const m = new THREE.Matrix4().makeTranslation(0, yc, fz).multiply(new THREE.Matrix4().makeRotationZ(sign * ang));
          beam(diag, 0.22, 0.22, m);
        }
        for (const fx of [-s, s]) {
          const m = new THREE.Matrix4().makeTranslation(fx, yc, 0).multiply(new THREE.Matrix4().makeRotationX(-sign * ang)).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2));
          beam(diag, 0.22, 0.22, m);
        }
      }
    }
    // Crown and lightning mast.
    beam(2 * TOWER_HALF + 0.6, 1.2, 2 * TOWER_HALF + 0.6, new THREE.Matrix4().makeTranslation(0, TOWER_H, 0));
    beam(0.3, 12, 0.3, new THREE.Matrix4().makeTranslation(0, TOWER_H + 6, 0));
    const merged = mergeGeometries(parts.map((p) => p.toNonIndexed()));
    for (const p of parts) p.dispose();
    const towerMesh = add(site, merged, darkSteel, TOWER.x, 0, TOWER.z);
    void towerMesh;
    solid(TOWER.x - TOWER_HALF, TOWER.x + TOWER_HALF, TOWER.z - TOWER_HALF, TOWER.z + TOWER_HALF, 0, TOWER_H);

    // Carriage on the rocket-facing side, with two arms hinged at its corners.
    carriage.position.set(TOWER.x + TOWER_HALF + 0.6, ARM_PARK, TOWER.z);
    add(carriage, new THREE.BoxGeometry(1.2, 3.4, 2 * TOWER_HALF + 2), darkSteel, 0, 0, 0);
    const armLen = 15;
    for (const [arm, side] of [[armL, -1], [armR, 1]] as const) {
      arm.position.set(0.4, 0, side * 3.7);
      add(arm, new THREE.BoxGeometry(armLen, ARM_HALF_H * 2, 1.0), white, armLen / 2, 0, 0);
      // A yellow catch rail along the top.
      add(arm, new THREE.BoxGeometry(armLen - 4, 0.2, 0.9), rail, armLen / 2 + 2, ARM_HALF_H + 0.1, 0, false);
      carriage.add(arm);
    }
    site.add(carriage);

    // Red beacon on the mast.
    const glowTex = canvasTex(128, 128, (x) => {
      const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(0.25, "rgba(255,255,255,0.65)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      x.fillStyle = g;
      x.fillRect(0, 0, 128, 128);
    });
    texs.push(glowTex);
    beacon.material = mat(new THREE.SpriteMaterial({ map: glowTex, color: 0xff3344, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    beacon.scale.setScalar(4);
    beacon.position.set(TOWER.x, TOWER_H + 12.4, TOWER.z);
    site.add(beacon);
  }

  // ---- Sprites shared by the flames, glow and smoke ---------------------------
  const softTex = canvasTex(128, 128, (x) => {
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.45, "rgba(255,255,255,0.55)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
  });
  texs.push(softTex);
  const flameTex = canvasTex(64, 256, (x) => {
    const g = x.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.12, "rgba(255,236,170,1)");
    g.addColorStop(0.45, "rgba(255,150,50,0.75)");
    g.addColorStop(1, "rgba(255,90,20,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 256);
  });
  texs.push(flameTex);
  const flameMat = mat(new THREE.MeshBasicMaterial({ map: flameTex, color: 0xffa860, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
  const coreMat = mat(new THREE.MeshBasicMaterial({ map: flameTex, color: 0xbfd8ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
  const glowMat = mat(new THREE.SpriteMaterial({ map: softTex, color: 0xffc070, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));

  /** A plume hanging below y = 0 of its parent: apex at the nozzles, widening down. */
  const plume = (parent: THREE.Object3D, r: number, len: number) => {
    const g = new THREE.Group();
    g.name = "flame";
    // ConeGeometry points +y; flipped, its narrow end sits at y = 0.
    const flip = new THREE.Mesh(geo(new THREE.ConeGeometry(r, len, 20, 1, true).rotateX(Math.PI).translate(0, -len / 2, 0)), flameMat);
    const core = new THREE.Mesh(geo(new THREE.ConeGeometry(r * 0.55, len * 0.4, 16, 1, true).rotateX(Math.PI).translate(0, -len * 0.2, 0)), coreMat);
    const glow = new THREE.Sprite(glowMat);
    glow.scale.setScalar(r * 7);
    glow.position.y = -1;
    g.add(flip, core, glow);
    g.visible = false;
    parent.add(g);
    return g;
  };

  // ---- Big Steel: booster -------------------------------------------------------
  const booster = new THREE.Group();
  booster.name = "big-steel-booster";
  const boosterFlame = plume(booster, R * 1.05, 30);
  {
    add(booster, new THREE.CylinderGeometry(R, R, BOOSTER_H, 40, 1, true), steel, 0, BOOSTER_H / 2, 0);
    const cap = new THREE.CircleGeometry(R, 40);
    cap.rotateX(Math.PI / 2);
    add(booster, cap, engineMat, 0, 0.6, 0, false);
    // Engine skirt and bells: 3 in the middle, 10 round the edge.
    add(booster, new THREE.CylinderGeometry(R, R * 0.96, 1.2, 40, 1, true), darkSteel, 0, 0.6, 0);
    const bell = new THREE.CylinderGeometry(0.28, 0.5, 1.1, 12, 1, true);
    geo(bell);
    const bellAt = (x: number, z: number) => {
      const b = new THREE.Mesh(bell, engineMat);
      b.position.set(x, 0.15, z);
      booster.add(b);
    };
    for (let i = 0; i < 3; i++) bellAt(Math.cos((i / 3) * Math.PI * 2) * 0.7, Math.sin((i / 3) * Math.PI * 2) * 0.7);
    for (let i = 0; i < 10; i++) bellAt(Math.cos((i / 10) * Math.PI * 2) * 2.1, Math.sin((i / 10) * Math.PI * 2) * 2.1);
    // Hot-staging ring: dark, vented.
    add(booster, new THREE.CylinderGeometry(R, R, STAGE_RING, 40, 1, true), darkSteel, 0, BOOSTER_H + STAGE_RING / 2, 0);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const v = add(booster, new THREE.BoxGeometry(0.9, 1.2, 0.12), engineMat, Math.cos(a) * (R + 0.02), BOOSTER_H + 1, Math.sin(a) * (R + 0.02), false);
      v.rotation.y = -a + Math.PI / 2;
    }
    // Four grid fins on the diagonals.
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i / 4) * Math.PI * 2;
      const f = add(booster, new THREE.BoxGeometry(2.6, 2.2, 0.3), darkSteel, Math.cos(a) * (R + 1.3), BOOSTER_H - 1.8, Math.sin(a) * (R + 1.3));
      f.rotation.y = -a;
    }
    // Catch pins, facing the arms (site ±z).
    for (const side of [-1, 1]) add(booster, new THREE.BoxGeometry(1.2, 0.6, 1.2), darkSteel, 0, PIN_Y + 0.3, side * (R + 0.4));
    // Lettering down the side facing the deck.
    const letters = canvasTex(256, 1024, (x) => {
      x.clearRect(0, 0, 256, 1024);
      x.fillStyle = "#1a1d22";
      x.font = "900 230px system-ui, sans-serif";
      x.textAlign = "center";
      x.textBaseline = "middle";
      "VIBE".split("").forEach((ch, i) => x.fillText(ch, 128, 140 + i * 248));
    });
    texs.push(letters);
    const lm = mat(new THREE.MeshStandardMaterial({ map: letters, transparent: true, roughness: 0.5, metalness: 0.2, depthWrite: false }));
    const theta = Math.atan2(-0.55, -0.83); // facing the deck, a little toward the walkway
    const decal = new THREE.CylinderGeometry(R + 0.03, R + 0.03, 16, 12, 1, true, theta - 0.5, 1.0);
    add(booster, decal, lm, 0, 18, 0, false);
  }
  site.add(booster);

  // ---- Big Steel: ship ------------------------------------------------------------
  const buildShip = () => {
    const ship = new THREE.Group();
    ship.name = "big-steel-ship";
    const flame = plume(ship, R * 0.75, 18);
    add(ship, new THREE.CylinderGeometry(R, R, SHIP_BODY, 40, 1, true), steel, 0, SHIP_BODY / 2, 0);
    const prof: THREE.Vector2[] = [];
    for (let i = 0; i <= 16; i++) {
      const y = (i / 16) * SHIP_NOSE;
      prof.push(new THREE.Vector2(Math.max(0.05, R * Math.pow(1 - Math.pow(y / SHIP_NOSE, 1.9), 0.62)), y));
    }
    add(ship, new THREE.LatheGeometry(prof, 40), steel, 0, SHIP_BODY, 0);
    // Black heat tiles on the windward (+x) half, body and nose.
    add(ship, new THREE.CylinderGeometry(R + 0.03, R + 0.03, SHIP_BODY, 24, 1, true, 0, Math.PI), tile, 0, SHIP_BODY / 2, 0, false);
    const tileProf = prof.map((p) => new THREE.Vector2(p.x + 0.03, p.y));
    add(ship, new THREE.LatheGeometry(tileProf, 24, 0, Math.PI), tile, 0, SHIP_BODY, 0, false);
    // Flaps: forward pair near the nose, bigger aft pair.
    for (const side of [-1, 1]) {
      add(ship, new THREE.BoxGeometry(0.3, 4.5, 2.4), tile, 0.6, SHIP_BODY + 2.2, side * (R + 1.1));
      add(ship, new THREE.BoxGeometry(0.3, 6.5, 3.2), tile, 0.6, 3.8, side * (R + 1.5));
    }
    add(ship, new THREE.CylinderGeometry(R, R * 0.97, 1.0, 40, 1, true), darkSteel, 0, 0.5, 0);
    const bell = geo(new THREE.CylinderGeometry(0.35, 0.65, 1.3, 12, 1, true));
    for (let i = 0; i < 6; i++) {
      const rr = i < 3 ? 0.8 : 2.0;
      const a = (i / 3) * Math.PI * 2 + (i < 3 ? 0 : Math.PI / 3);
      const b = new THREE.Mesh(bell, engineMat);
      b.position.set(Math.cos(a) * rr, 0, Math.sin(a) * rr);
      ship.add(b);
    }
    const cap = new THREE.CircleGeometry(R, 40);
    cap.rotateX(Math.PI / 2);
    add(ship, cap, engineMat, 0, 0.6, 0, false);
    return { ship, flame };
  };
  const { ship, flame: shipFlame } = buildShip();
  site.add(ship);
  // The one that stays on Mars after the first landing.
  const parked = buildShip();
  parked.ship.visible = false;
  parked.ship.position.copy(opts.mars).sub(site.position);
  site.add(parked.ship);
  let parkedOnMars = false;

  // Hot-staging flash.
  const flash = new THREE.Sprite(mat(new THREE.SpriteMaterial({ map: softTex, color: 0xffd9a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, opacity: 0 })));
  flash.scale.setScalar(30);
  flash.visible = false;
  site.add(flash);

  // ---- Viewing deck and console ----------------------------------------------
  const screenCanvas = document.createElement("canvas");
  screenCanvas.width = 512;
  screenCanvas.height = 256;
  const screenTex = new THREE.CanvasTexture(screenCanvas);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  texs.push(screenTex);
  let screenText = "";
  const drawScreen = (big: string, small: string) => {
    const key = big + "|" + small;
    if (key === screenText) return;
    screenText = key;
    const x = screenCanvas.getContext("2d")!;
    x.fillStyle = "#04101c";
    x.fillRect(0, 0, 512, 256);
    x.strokeStyle = "#38e8ff";
    x.lineWidth = 6;
    x.strokeRect(6, 6, 500, 244);
    x.fillStyle = "#ffffff";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.font = "900 96px ui-monospace, monospace";
    x.fillText(big, 256, 112);
    x.fillStyle = "#9fe9ff";
    x.font = "700 32px system-ui, sans-serif";
    x.fillText(small, 256, 202);
    screenTex.needsUpdate = true;
  };
  {
    // Deck: a raised slab with bleachers facing the pad.
    add(site, new THREE.BoxGeometry(22, 0.5, 8), concrete, CONSOLE.x, 0.25, CONSOLE.z - 3);
    solid(CONSOLE.x - 11, CONSOLE.x + 11, CONSOLE.z - 7, CONSOLE.z + 1, 0, 0.5);
    for (let i = 0; i < 3; i++) {
      add(site, new THREE.BoxGeometry(18, 0.45, 1.1), white, CONSOLE.x, 0.5 + 0.45 * (i + 0.5), CONSOLE.z - 4.5 - i * 1.1);
      solid(CONSOLE.x - 9, CONSOLE.x + 9, CONSOLE.z - 5.05 - i * 1.1, CONSOLE.z - 3.95 - i * 1.1, 0, 0.5 + 0.45 * (i + 1));
    }
    // Console desk with a big red button and a screen.
    add(site, new THREE.BoxGeometry(3, 1.1, 1.2), darkSteel, CONSOLE.x, 1.05, CONSOLE.z);
    solid(CONSOLE.x - 1.5, CONSOLE.x + 1.5, CONSOLE.z - 0.6, CONSOLE.z + 0.6, 0, 1.6);
    const btn = add(site, new THREE.CylinderGeometry(0.3, 0.34, 0.18, 20), red, CONSOLE.x + 0.6, 1.7, CONSOLE.z, false);
    void btn;
    const scr = add(site, new THREE.PlaneGeometry(2.4, 1.2), mat(new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false })), CONSOLE.x - 0.3, 2.5, CONSOLE.z + 0.2, false);
    add(site, new THREE.BoxGeometry(0.15, 1.2, 0.15), darkSteel, CONSOLE.x - 0.3, 1.9, CONSOLE.z + 0.35, false);
    drawScreen("READY", "Big Steel is on the pad");
    // The screen faces the walkway (north, -z), where the player arrives.
    scr.rotation.set(0.25, Math.PI, 0, "YXZ");
    scr.position.z = CONSOLE.z - 0.25;
  }

  // ---- Tank farm -------------------------------------------------------------------
  {
    const tanks: Array<[number, number, number, number]> = [[26, -8, 3.2, 14], [26, 2, 3.2, 14], [-24, -14, 2.6, 9], [-26, 24, 4.2, 4.2]];
    for (const [x, z, r, h] of tanks) {
      if (h === r) {
        add(site, new THREE.SphereGeometry(r, 24, 16), white, x, r + 0.6, z);
        add(site, new THREE.CylinderGeometry(r * 0.6, r * 0.7, 0.8, 16), darkSteel, x, 0.4, z);
      } else {
        add(site, new THREE.CylinderGeometry(r, r, h, 24), white, x, h / 2, z);
        add(site, new THREE.SphereGeometry(r, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), white, x, h, z);
      }
      solid(x - r, x + r, z - r, z + r, 0, h === r ? 2 * r + 0.6 : h + r);
    }
    // A pipe from the tank farm to the mount.
    const pipe = add(site, new THREE.CylinderGeometry(0.35, 0.35, 18, 10).rotateZ(Math.PI / 2), darkSteel, 17, 0.6, 2, false);
    void pipe;
  }

  const entrance = new THREE.Vector3(cx + CONSOLE.x, top, cz + CONSOLE.z - 6);

  // ---- Smoke / steam ---------------------------------------------------------------
  const SMOKE_N = low ? 36 : 80;
  type Puff = { s: THREE.Sprite; m: THREE.SpriteMaterial; v: THREE.Vector3; age: number; life: number; size: number; grow: number; peak: number };
  const puffs: Puff[] = [];
  for (let i = 0; i < SMOKE_N; i++) {
    const m = mat(new THREE.SpriteMaterial({ map: softTex, color: 0xf4f4f2, transparent: true, depthWrite: false, opacity: 0 }));
    const s = new THREE.Sprite(m);
    s.visible = false;
    site.add(s);
    puffs.push({ s, m, v: new THREE.Vector3(), age: 0, life: 0, size: 1, grow: 1, peak: 0.6 });
  }
  let puffNext = 0;
  const puff = (p: THREE.Vector3, v: THREE.Vector3, size: number, grow: number, life: number, peak: number, tint = 0xf4f4f2) => {
    const q = puffs[puffNext];
    puffNext = (puffNext + 1) % puffs.length;
    q.s.position.copy(p);
    q.v.copy(v);
    q.age = 0;
    q.life = life;
    q.size = size;
    q.grow = grow;
    q.peak = peak;
    q.m.color.setHex(tint);
    q.s.visible = true;
  };
  const stepPuffs = (dt: number) => {
    for (const q of puffs) {
      if (!q.s.visible) continue;
      q.age += dt;
      if (q.age >= q.life) {
        q.s.visible = false;
        continue;
      }
      const u = q.age / q.life;
      q.s.position.addScaledVector(q.v, dt);
      q.v.multiplyScalar(Math.pow(0.55, dt));
      q.v.y += 0.6 * dt;
      if (q.s.position.y < 0.5) q.s.position.y = 0.5;
      q.s.scale.setScalar(q.size + q.grow * u);
      q.m.opacity = q.peak * Math.min(1, u * 6) * (1 - u);
    }
  };

  // ---- Audio ------------------------------------------------------------------------
  let ac: AudioContext | null = null;
  let rumbleGain: GainNode | null = null;
  let rumbleSrc: AudioBufferSourceNode | null = null;
  const ensureAudio = () => {
    if (ac || typeof window === "undefined") return;
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ac = new Ctx();
      const len = ac.sampleRate * 2;
      const buf = ac.createBuffer(1, len, ac.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; // brown noise
        d[i] = last * 3.5;
      }
      rumbleSrc = ac.createBufferSource();
      rumbleSrc.buffer = buf;
      rumbleSrc.loop = true;
      const lp = ac.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 260;
      rumbleGain = ac.createGain();
      rumbleGain.gain.value = 0;
      rumbleSrc.connect(lp).connect(rumbleGain).connect(ac.destination);
      rumbleSrc.start();
    } catch {
      ac = null;
    }
  };
  const blip = (freq: number, dur: number, vol: number, type: OscillatorType = "sine") => {
    if (!ac || opts.muted?.()) return;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
    o.connect(g).connect(ac.destination);
    o.start();
    o.stop(ac.currentTime + dur + 0.05);
  };

  // ---- State ---------------------------------------------------------------------------
  let t = -1; // < 0: ready on the pad
  let riding = false;
  let cine = false;
  const lockAt = new THREE.Vector3();
  const queue: LaunchEvent[] = [];
  let lastBeep = -1;
  const fired = new Set<string>();
  const once = (k: string) => (fired.has(k) ? false : (fired.add(k), true));

  // Scratch.
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const vD = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const shipPos = new THREE.Vector3();
  const boosterPos = new THREE.Vector3();
  const shipAxis = new THREE.Vector3(0, 1, 0);

  // Ascent of the whole stack, as a function of s = t - T_LIFTOFF.
  const ascent = (s: number, out: THREE.Vector3) => {
    const alt = 0.9 * s * s + 0.035 * s * s * s;
    const dr = 0.03 * Math.pow(Math.max(0, s - 4), 3);
    return out.set(ROCKET.x, MOUNT_H + alt, ROCKET.z).addScaledVector(D, dr);
  };
  const ascentVel = (s: number, out: THREE.Vector3) => {
    const valt = 1.8 * s + 0.105 * s * s;
    const vdr = 0.09 * Math.pow(Math.max(0, s - 4), 2);
    return out.set(0, valt, 0).addScaledVector(D, vdr);
  };
  const ascentTilt = (s: number) => 0.2 * smooth(4, 14, s);
  const sStage = T_STAGE - T_LIFTOFF;
  const stageP = ascent(sStage, new THREE.Vector3());
  const stageV = ascentVel(sStage, new THREE.Vector3());
  const G = 9.8;
  const ballistic = (u: number, out: THREE.Vector3) => out.copy(stageP).addScaledVector(stageV, u).add(vD.set(0, -0.5 * G * u * u, 0));
  const flipP = ballistic(T_FLIP_END - T_STAGE, new THREE.Vector3());
  const flipV = stageV.clone().add(new THREE.Vector3(0, -G * (T_FLIP_END - T_STAGE), 0));
  const hoverP = new THREE.Vector3(ROCKET.x, CATCH_BASE + 70, ROCKET.z);
  const hoverV = new THREE.Vector3(0, -22, 0);

  const boosterAt = (tt: number, out: THREE.Vector3): number => {
    // Returns tilt; writes base position.
    if (tt < T_LIFTOFF) {
      out.set(ROCKET.x, MOUNT_H, ROCKET.z);
      if (tt >= T_IGNITE) out.y += 0.03 * Math.sin(tt * 90); // shudder
      return 0;
    }
    if (tt < T_STAGE) {
      const s = tt - T_LIFTOFF;
      ascent(s, out);
      return ascentTilt(s);
    }
    if (tt < T_FLIP_END) {
      ballistic(tt - T_STAGE, out);
      return lerp(ascentTilt(sStage), -1.4, smooth(T_STAGE + 0.5, T_FLIP_END, tt));
    }
    if (tt < T_HOVER) {
      const dur = T_HOVER - T_FLIP_END;
      const u = (tt - T_FLIP_END) / dur;
      hermite(out, flipP, vA.copy(flipV).multiplyScalar(dur), hoverP, vB.copy(hoverV).multiplyScalar(dur), u);
      return lerp(-1.4, 0, smooth(T_BOOSTBACK_END, T_BOOSTBACK_END + 6, tt));
    }
    if (tt < T_CATCH) {
      const dur = T_CATCH - T_HOVER;
      const u = (tt - T_HOVER) / dur;
      const y = hermite(vC, vA.set(0, hoverP.y, 0), vB.set(0, hoverV.y * dur, 0), vD.set(0, CATCH_BASE, 0), new THREE.Vector3(), u).y;
      out.set(ROCKET.x, y, ROCKET.z);
      return 0;
    }
    if (tt < T_LOWER0) {
      out.set(ROCKET.x, CATCH_BASE - 0.25 * Math.exp(-(tt - T_CATCH) * 3) * Math.sin((tt - T_CATCH) * 14), ROCKET.z);
      return 0;
    }
    out.set(ROCKET.x, lerp(CATCH_BASE, MOUNT_H, smooth(T_LOWER0, T_LOWER1, tt)), ROCKET.z);
    return 0;
  };

  // Ship: rides the stack until staging, then a Bezier to high over Mars,
  // then a Hermite down onto the pad.
  const marsLocal = opts.mars.clone().sub(site.position);
  const shipStage = stageP.clone().add(new THREE.Vector3(0, BOOSTER_H + STAGE_RING, 0).applyAxisAngle(TILT_AXIS, ascentTilt(sStage)));
  const sb1 = shipStage.clone().addScaledVector(stageV, 8);
  const sb3 = marsLocal.clone().add(new THREE.Vector3(0, 200, 0));
  const sb2 = sb3.clone().add(new THREE.Vector3(0, 180, 0)).addScaledVector(D, -120);
  const CRUISE = T_SHIP_BELLY + 5 - T_STAGE; // Bezier ends at 49
  const sbEndV = bezierTangent(new THREE.Vector3(), shipStage, sb1, sb2, sb3, 1).multiplyScalar(1 / CRUISE);

  const shipAt = (tt: number, out: THREE.Vector3): number => {
    if (tt < T_STAGE) {
      const tilt = boosterAt(tt, out);
      out.add(vA.set(0, BOOSTER_H + STAGE_RING, 0).applyAxisAngle(TILT_AXIS, tilt));
      return tilt;
    }
    const tEnd = T_STAGE + CRUISE;
    if (tt < tEnd) {
      const u = (tt - T_STAGE) / CRUISE;
      bezier(out, shipStage, sb1, sb2, sb3, u);
      bezierTangent(vA, shipStage, sb1, sb2, sb3, u);
      const along = vA.dot(D);
      const ang = Math.min(Math.PI / 2, Math.max(0, Math.atan2(along, Math.max(0.001, vA.y))));
      const fly = vA.y < 0 ? Math.PI / 2 : ang;
      return lerp(fly, Math.PI / 2, smooth(T_SHIP_BELLY - 4, T_SHIP_BELLY, tt));
    }
    if (tt < T_SHIP_LAND) {
      const dur = T_SHIP_LAND - tEnd;
      const u = (tt - tEnd) / dur;
      hermite(out, sb3, vA.copy(sbEndV).multiplyScalar(dur), marsLocal, vB.set(0, 0, 0), u);
      return lerp(Math.PI / 2, 0, smooth(T_SHIP_FLIP, T_SHIP_FLIP + 2.2, tt));
    }
    out.copy(marsLocal);
    return 0;
  };

  const carriageAt = (tt: number) => {
    if (tt < T_LOWER0) return ARM_PARK;
    if (tt < T_LOWER1) return lerp(ARM_PARK, ARM_STACKED, smooth(T_LOWER0, T_LOWER1, tt));
    if (tt < T_RESTACK) return lerp(ARM_STACKED, ARM_SHIP, smooth(T_LOWER1 + 0.8, T_RESTACK - 0.2, tt));
    return lerp(ARM_SHIP, ARM_PARK, smooth(T_READY - 3.5, T_READY, tt));
  };
  const armsAt = (tt: number) => {
    if (tt < 0) return ARM_OPEN;
    if (tt < T_CATCH - 2.2) return ARM_OPEN;
    if (tt < T_LOWER1) return lerp(ARM_OPEN, 0, smooth(T_CATCH - 2.2, T_CATCH - 0.3, tt));
    if (tt < T_RESTACK) return lerp(0, ARM_OPEN, smooth(T_LOWER1, T_LOWER1 + 0.8, tt));
    if (tt < T_RESTACK + 1.5) return lerp(ARM_OPEN, 0, smooth(T_RESTACK, T_RESTACK + 1, tt));
    return lerp(0, ARM_OPEN, smooth(T_RESTACK + 3, T_RESTACK + 5, tt));
  };

  const pose = (tt: number) => {
    const bt = boosterAt(Math.max(0, tt), boosterPos);
    booster.position.copy(boosterPos);
    booster.quaternion.setFromAxisAngle(TILT_AXIS, bt);
    const st = shipAt(Math.max(0, tt), shipPos);
    ship.position.copy(shipPos);
    ship.quaternion.setFromAxisAngle(TILT_AXIS, st);
    shipAxis.set(0, 1, 0).applyQuaternion(ship.quaternion);
    // Before the restack the ship on the pad is the one in the sky (or on Mars).
    ship.visible = tt < 0 || tt < T_SHIP_LAND + 0.5 || tt >= T_RESTACK;
    if (tt >= T_RESTACK) {
      ship.position.set(ROCKET.x, MOUNT_H + BOOSTER_H + STAGE_RING, ROCKET.z);
      ship.quaternion.identity();
    }
    carriage.position.y = carriageAt(Math.max(0, tt));
    const a = armsAt(tt);
    armL.rotation.y = a;
    armR.rotation.y = -a;
  };

  const engines = (tt: number) => ({
    booster: (tt >= T_IGNITE && tt < T_STAGE) || (tt >= T_FLIP_END - 0.5 && tt < T_BOOSTBACK_END) || (tt >= T_HOVER - 0.5 && tt < T_CATCH),
    ship: (tt >= T_STAGE + 0.15 && tt < T_SHIP_BELLY - 2) || (tt >= T_SHIP_FLIP - 0.3 && tt < T_SHIP_LAND),
  });

  const phaseAt = (tt: number): LaunchPhase => {
    if (tt < 0) return "ready";
    if (tt < T_IGNITE) return "countdown";
    if (tt < T_LIFTOFF) return "ignition";
    if (tt < T_STAGE) return "liftoff";
    if (tt < T_FLIP_END) return "staging";
    if (tt < T_HOVER) return "boostback";
    if (tt < T_CATCH) return "landing";
    if (tt < T_RESTACK) return "caught";
    return "restack";
  };
  const words = (tt: number): [string | null, string | null] => {
    if (tt < 0) return [null, null];
    if (tt < T_IGNITE) return [`T-${Math.ceil(T_IGNITE - tt)}`, tt < 4 ? "Propellant load complete" : tt < 7 ? "Vapour off the tanks" : "Flight computers in control"];
    if (tt < T_LIFTOFF) return ["IGNITION", "Thirteen engines lighting"];
    if (tt < T_LIFTOFF + 3) return ["LIFTOFF", "Big Steel has cleared the tower"];
    if (tt < T_STAGE) return [`T+${Math.floor(tt - T_IGNITE)}`, tt < 18 ? "Climbing through the clouds" : "Max pressure, holding steady"];
    if (tt < T_STAGE + 3) return ["HOT STAGING", "The ship lights up and leaves for Mars"];
    if (tt < T_BOOSTBACK_END) return ["BOOSTBACK", "The booster flips and burns for home"];
    if (tt < T_HOVER) return ["COMING HOME", "Grid fins steering it back to the tower"];
    if (tt < T_CATCH) return ["LANDING BURN", "Chopsticks closing"];
    if (tt < T_CATCH + 4) return ["CATCH!", "The tower caught the booster"];
    if (tt < T_SHIP_LAND) return [riding ? "TO MARS" : "SHIP TO MARS", tt < T_SHIP_FLIP ? "Belly flop over the red planet" : "Flip and landing burn"];
    if (tt < T_SHIP_LAND + 4) return ["TOUCHDOWN", "Big Steel is on Mars"];
    if (tt < T_RESTACK) return ["SAFING", "Lowering the booster onto the mount"];
    return ["STACKING", "A fresh ship for the next flight"];
  };

  pose(-1);

  // ---- Camera ------------------------------------------------------------------------
  const camEye = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  let camInit = false;
  let fov = 55;
  const shotTarget = (): { eye: THREE.Vector3; look: THREE.Vector3; fov: number } => {
    const R0 = vA.set(ROCKET.x, 0, ROCKET.z);
    const sp = site.position;
    if (riding && t >= T_IGNITE) {
      // Chase the ship from beside and behind its path.
      const c = vB.copy(shipPos).addScaledVector(shipAxis, 14);
      const side = vC.copy(TILT_AXIS);
      const eye = vD.copy(c).addScaledVector(D, -42).addScaledVector(side, 26).add(new THREE.Vector3(0, 10, 0));
      if (t >= T_SHIP_LAND - 6) eye.copy(c).addScaledVector(D, -30).addScaledVector(side, 30).add(new THREE.Vector3(0, -6, 0));
      return { eye: eye.add(sp), look: c.add(sp), fov: 50 };
    }
    if (riding) {
      // Strapped in on the pad: looking up the stack from the deck.
      return { eye: vD.set(R0.x - 22, 9, R0.z - 34).add(sp), look: vB.set(R0.x, 60, R0.z).add(sp), fov: 55 };
    }
    if (t < T_IGNITE) return { eye: vD.set(R0.x - 26, 7, R0.z - 44).add(sp), look: vB.set(R0.x, 44, R0.z).add(sp), fov: 58 };
    // Long lens: keep the rocket about the same size on screen as it climbs.
    const lens = (eye: THREE.Vector3, look: THREE.Vector3, span: number, max: number) =>
      Math.min(max, Math.max(7, THREE.MathUtils.radToDeg(2 * Math.atan(span / eye.distanceTo(look)))));
    if (t < T_STAGE) {
      const look = vB.copy(boosterPos).add(new THREE.Vector3(0, 30, 0));
      const eye = vD.set(R0.x - 34, 5, R0.z - 54);
      return { eye: eye.clone().add(sp), look: look.clone().add(sp), fov: lens(eye, look, 48, 60) };
    }
    if (t < T_HOVER - 2) {
      // Between the two stages until they part, then on the booster.
      const mid = vC.copy(boosterPos).lerp(shipPos, 0.5);
      const bc = vB.copy(boosterPos).addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(booster.quaternion), 18);
      const look = t < T_STAGE + 3 ? mid.lerp(bc, smooth(T_STAGE, T_STAGE + 3, t)) : bc;
      const eye = vD.set(R0.x - 40, 30, R0.z - 70);
      const span = t < T_STAGE + 3 ? 60 + 40 * smooth(T_STAGE, T_STAGE + 3, t) : 60;
      return { eye: eye.clone().add(sp), look: look.clone().add(sp), fov: lens(eye, look, span, 50) };
    }
    // The catch: wide on the tower.
    const look = vB.set(R0.x - 4, lerp(Math.max(boosterPos.y, 40), 48, smooth(T_CATCH - 2, T_CATCH, t)), R0.z);
    return { eye: vD.set(R0.x - 30, 34, R0.z - 64).add(sp), look: look.add(sp), fov: 48 };
  };

  // ---- Public ---------------------------------------------------------------------------
  const cineOn = () => cine && t >= 0 && (riding ? t < T_SHIP_LAND + 0.5 : t < T_CATCH + 4);

  return {
    group,
    boxes,
    entrance,
    update(dt, ctx) {
      dt = Math.min(dt, 0.25);
      if (t >= 0) {
        t += dt;
        // Countdown beeps, for whoever is at the cape.
        if (t < T_IGNITE && (riding || Math.hypot(ctx.player.x - cx, ctx.player.z - cz) < 300)) {
          const sec = Math.floor(t);
          if (sec !== lastBeep) {
            lastBeep = sec;
            blip(sec >= 7 ? 1046 : 784, 0.14, 0.12);
          }
        }
        if (t >= T_LIFTOFF && once("liftoff")) queue.push({ type: "liftoff" });
        if (t >= T_STAGE && once("stage")) {
          queue.push({ type: "stage" });
          blip(90, 0.9, 0.35, "triangle");
        }
        if (t >= T_CATCH && once("catch")) {
          queue.push({ type: "catch" });
          blip(140, 1.2, 0.4, "triangle");
          blip(420, 0.4, 0.12, "square");
        }
        if (t >= T_SHIP_LAND && once("landed")) {
          queue.push({ type: "landed", riding });
          parkedOnMars = true;
          parked.ship.visible = true;
        }
        if (t >= T_READY) {
          t = -1;
          riding = false;
          cine = false;
          queue.push({ type: "ready" });
        }
      }
      pose(t);
      if (parkedOnMars && t >= T_SHIP_LAND) parked.ship.visible = true;
      // The flying ship stands in for the parked one while it is landing.
      if (t >= T_SHIP_LAND && t < T_SHIP_LAND + 0.5) parked.ship.visible = true;

      // Engines, flicker, smoke.
      const e = t >= 0 ? engines(t) : { booster: false, ship: false };
      boosterFlame.visible = e.booster;
      shipFlame.visible = e.ship && ship.visible;
      const fl = 0.9 + Math.random() * 0.2;
      const throttle = t < T_LIFTOFF ? smooth(T_IGNITE, T_LIFTOFF, t) : t > T_HOVER ? 0.75 : 1;
      boosterFlame.scale.set(fl, (0.6 + 0.4 * throttle) * (0.85 + Math.random() * 0.3), fl);
      shipFlame.scale.set(fl, 0.9 + Math.random() * 0.25, fl);
      const bAlt = boosterPos.y;
      if (t >= 0 && t < T_IGNITE && Math.random() < dt * 6) {
        // Vapour venting from the booster's top and the ship's base.
        const a = Math.random() * Math.PI * 2;
        puff(vA.set(ROCKET.x + Math.cos(a) * R, MOUNT_H + BOOSTER_H + Math.random() * 3, ROCKET.z + Math.sin(a) * R), vB.set(Math.cos(a) * 2, -0.5, Math.sin(a) * 2), 2, 6, 3.5, 0.5);
      }
      if (e.booster && bAlt < 90) {
        // Steam cloud rolling out across the pad.
        const n = Math.min(6, Math.ceil(dt * (low ? 14 : 30)));
        for (let i = 0; i < n; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 14 + Math.random() * 16;
          puff(vA.set(ROCKET.x + Math.cos(a) * 3, 1.5 + Math.random() * 2, ROCKET.z + Math.sin(a) * 3), vB.set(Math.cos(a) * sp, 1 + Math.random() * 3, Math.sin(a) * sp), 5, 18 + Math.random() * 10, 7 + Math.random() * 3, 0.75);
        }
      } else if (e.booster && Math.random() < dt * 8) {
        puff(vA.copy(boosterPos), vB.set(0, 0, 0), 4, 14, 4, 0.35);
      }
      if (e.ship && Math.random() < dt * 5 && ship.visible && t < T_SHIP_BELLY) puff(vA.copy(shipPos), vB.set(0, 0, 0), 3, 10, 3, 0.3);
      stepPuffs(dt);

      // Staging flash.
      const fu = t >= T_STAGE ? (t - T_STAGE) / 1.2 : -1;
      flash.visible = fu >= 0 && fu < 1;
      if (flash.visible) {
        flash.position.copy(booster.position).add(vA.set(0, BOOSTER_H + 1, 0).applyQuaternion(booster.quaternion));
        (flash.material as THREE.SpriteMaterial).opacity = 1 - fu;
        flash.scale.setScalar(20 + fu * 30);
      }
      // Beacon blink.
      (beacon.material as THREE.SpriteMaterial).opacity = Math.sin(performance.now() * 0.004) > 0 ? 1 : 0.15;

      // Console screen.
      const [big, small] = words(t);
      if (t < 0) drawScreen("READY", "Press the red button");
      else drawScreen(big ?? "", small ?? "");

      // Rumble: louder with thrust, quieter with distance (riders are aboard).
      if (rumbleGain && ac) {
        let target = 0;
        if (!opts.muted?.() && (e.booster || e.ship)) {
          const src = e.booster ? boosterPos : shipPos;
          const d = riding ? 20 : vA.copy(src).add(site.position).distanceTo(ctx.player);
          target = (e.booster ? 0.9 : 0.5) * Math.min(1, 60 / Math.max(20, d));
          // Calm sounds: the roar dies out by 250 m instead of carrying
          // across the whole city at a tenth.
          if (calmSounds()) target *= Math.max(0, 1 - d / 250);
        }
        rumbleGain.gain.setTargetAtTime(target, ac.currentTime, 0.25);
      }

      // Where the player stands.
      if (riding && t >= 0) {
        if (t >= T_SHIP_LAND + 0.5) {
          riding = false;
          cine = false;
          return vA.copy(opts.mars).add(new THREE.Vector3(-6, 0.4, -6));
        }
        return vA.copy(shipPos).add(site.position).add(vB.copy(shipAxis).multiplyScalar(6));
      }
      if (cineOn()) return lockAt;
      if (cine && t >= T_CATCH + 4) cine = false;
      return null;
    },
    events() {
      return queue.splice(0, queue.length);
    },
    act(player, ride = false) {
      if (t >= 0) return false;
      if (Math.hypot(player.x - (cx + CONSOLE.x), player.z - (cz + CONSOLE.z)) > 6 || Math.abs(player.y - top) > 3) return false;
      ensureAudio();
      void ac?.resume();
      t = 0;
      lastBeep = -1;
      fired.clear();
      riding = ride;
      cine = true;
      camInit = false;
      lockAt.copy(player);
      return true;
    },
    freeCam() {
      if (!riding) cine = false;
    },
    showSync(tt) {
      if (riding || tt < 0 || tt >= T_READY) return false;
      if (t >= 0 && Math.abs(t - tt) < 1.5) return true;
      // A flight somebody started by hand gives way to the show's.
      fired.clear();
      const past: Array<[string, number]> = [["liftoff", T_LIFTOFF], ["stage", T_STAGE], ["catch", T_CATCH], ["landed", T_SHIP_LAND]];
      for (const [k, at] of past) if (tt >= at) fired.add(k);
      if (tt >= T_SHIP_LAND) {
        parkedOnMars = true;
        parked.ship.visible = true;
      }
      ensureAudio();
      void ac?.resume();
      t = tt;
      lastBeep = Math.floor(tt);
      cine = false;
      camInit = false;
      return true;
    },
    ui(player) {
      const dist = Math.hypot(player.x - (cx + CONSOLE.x), player.z - (cz + CONSOLE.z));
      const near = t < 0 && dist < 6 && Math.abs(player.y - top) < 3;
      const watching = t >= 0 && (riding || cine || Math.hypot(player.x - cx, player.z - cz) < 260);
      const [headline, caption] = words(t);
      return { near, watching, phase: phaseAt(t), headline, caption, cine: cineOn(), riding };
    },
    cameraShot() {
      if (!cineOn()) {
        camInit = false;
        return null;
      }
      const s = shotTarget();
      if (!camInit) {
        camEye.copy(s.eye);
        camLook.copy(s.look);
        fov = s.fov;
        camInit = true;
      } else {
        const k = riding ? 0.25 : 0.12;
        camEye.lerp(s.eye, k);
        camLook.lerp(s.look, riding ? 0.5 : 0.25);
        fov += (s.fov - fov) * 0.1;
      }
      return { eye: camEye, look: camLook, fov };
    },
    devSeek(tt) {
      if (t < 0 && tt >= 0) {
        fired.clear();
        cine = true;
        lockAt.set(cx + CONSOLE.x, top, cz + CONSOLE.z - 2);
      }
      // Events between here and there still fire once, in order.
      t = tt;
      camInit = false;
    },
    devState() {
      return {
        t,
        phase: phaseAt(t),
        riding,
        cine: cineOn(),
        booster: booster.getWorldPosition(new THREE.Vector3()).toArray(),
        ship: ship.getWorldPosition(new THREE.Vector3()).toArray(),
        shipVisible: ship.visible,
        parkedOnMars,
        arms: armL.rotation.y,
        carriage: carriage.position.y,
        rocket: [cx + ROCKET.x, top, cz + ROCKET.z],
        console: [cx + CONSOLE.x, top, cz + CONSOLE.z],
        engines: t >= 0 ? engines(t) : null,
        puffs: puffs.filter((p) => p.s.visible).length,
      };
    },
    dispose() {
      try {
        rumbleSrc?.stop();
      } catch {
        /* already stopped */
      }
      void ac?.close();
      ac = null;
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      for (const x of texs) x.dispose();
      group.removeFromParent();
    },
  };
}
