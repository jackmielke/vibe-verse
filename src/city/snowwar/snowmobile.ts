/**
 * Snowmobiles for the Snow War: a short, chunky sled on two skis and a
 * rubber track, ridden standing on the running boards the way people ride
 * them through deep snow.
 *
 * The mesh is a handful of primitives (one material per colour, shared by
 * every sled) and the ride is an arcade model, not a simulation: throttle,
 * a turn rate that falls off with speed, a little drift, a hop on Space.
 * Walls stop it with a bounce. Its headlight is an emissive lens, never a
 * PointLight (see CLAUDE.md: a light count change recompiles the city).
 */
import * as THREE from "three";

export interface SledRide {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  vy: number;
  /** Lean into a turn, radians. */
  bank: number;
  air: boolean;
}

export const RIDER_Y = 0.42;
const MAX = 21;
const ACCEL = 14;
const BRAKE = 22;
const DRAG = 0.9;
const TURN = 2.3;

export function stepSnowmobile(
  s: SledRide,
  input: { throttle: number; steer: number; hop: boolean },
  dt: number,
  groundAt: (x: number, z: number, y: number) => number,
  blocked: (x: number, z: number, y: number) => boolean,
): { bumped: number } {
  const th = Math.max(-1, Math.min(1, input.throttle));
  if (th > 0) s.speed += ACCEL * th * dt;
  else if (th < 0) s.speed += (s.speed > 0.5 ? BRAKE : ACCEL * 0.45) * th * dt;
  s.speed -= s.speed * DRAG * 0.25 * dt;
  if (th === 0) s.speed -= Math.sign(s.speed) * Math.min(Math.abs(s.speed), 3 * dt);
  s.speed = Math.max(-6, Math.min(MAX, s.speed));
  // Steering bites hardest at a cruise, softer flat out, and not at all parked.
  const grip = Math.min(1, Math.abs(s.speed) / 4) * (1 - Math.min(0.45, Math.abs(s.speed) / MAX * 0.45));
  const steer = Math.max(-1, Math.min(1, input.steer));
  s.yaw -= steer * TURN * grip * Math.sign(s.speed || 1) * dt;
  s.bank += (steer * Math.min(1, Math.abs(s.speed) / 10) * 0.32 - s.bank) * Math.min(1, dt * 6);

  let bumped = 0;
  const nx = s.x + Math.sin(s.yaw) * s.speed * dt;
  const nz = s.z + Math.cos(s.yaw) * s.speed * dt;
  if (blocked(nx, nz, s.y + 0.5)) {
    bumped = Math.abs(s.speed);
    s.speed *= -0.3;
  } else {
    s.x = nx;
    s.z = nz;
  }
  const g = Math.max(0, groundAt(s.x, s.z, s.y + 0.6));
  if (!s.air && input.hop) {
    s.vy = 6.2;
    s.air = true;
  }
  if (s.air || s.y > g + 0.05) {
    s.vy -= 22 * dt;
    s.y += s.vy * dt;
    s.air = true;
    if (s.y <= g) {
      s.y = g;
      s.vy = 0;
      s.air = false;
    }
  } else {
    // Ride down kerbs and ramps; climb small steps.
    if (g - s.y < 0.8) s.y = g;
    s.vy = 0;
  }
  return { bumped };
}

export interface SnowmobileMesh {
  group: THREE.Group;
  /** Track belt, scrolled by the caller. */
  setTrack(offset: number): void;
}

const shared: { mats?: Record<string, THREE.Material> } = {};
function mats() {
  if (shared.mats) return shared.mats;
  const m = (c: number, r = 0.5, extra: THREE.MeshStandardMaterialParameters = {}) => {
    const mat = new THREE.MeshStandardMaterial({ color: c, roughness: r, ...extra });
    mat.userData.noSnow = true;
    return mat;
  };
  shared.mats = {
    dark: m(0x16191f, 0.75),
    chrome: m(0xc9d2dc, 0.25, { metalness: 0.8 }),
    seat: m(0x22252c, 0.6),
    glass: new THREE.MeshStandardMaterial({ color: 0x9fd8ff, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.45 }),
    lamp: new THREE.MeshBasicMaterial({ color: 0xfff6d8 }),
    tail: new THREE.MeshBasicMaterial({ color: 0xff3040 }),
  };
  return shared.mats;
}

/** Livery colours, one per sled in the depot. */
export const LIVERIES = [0xff3b5c, 0x22c3ee, 0xffc21f, 0x8b5cf6, 0x34d399];

export function buildSnowmobile(color: number, number: number): SnowmobileMesh {
  const M = mats();
  const body = new THREE.MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.25 });
  body.userData.noSnow = true;
  const g = new THREE.Group();
  g.name = "snowmobile";
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true;
    g.add(mesh);
    return mesh;
  };
  // Skis: long flat blades that curl up at the tip, on short struts.
  for (const sx of [-0.48, 0.48]) {
    add(new THREE.BoxGeometry(0.16, 0.04, 1.25), M.chrome, sx, 0.04, 0.85);
    add(new THREE.BoxGeometry(0.16, 0.04, 0.3), M.chrome, sx, 0.12, 1.55, -0.6);
    add(new THREE.CylinderGeometry(0.035, 0.035, 0.36, 6), M.dark, sx, 0.24, 0.95, 0, 0, 0.25 * Math.sign(sx));
  }
  // The hood: a rounded wedge in the livery colour.
  const hood = new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  hood.scale(0.52, 0.42, 0.95);
  add(hood, body, 0, 0.36, 0.72);
  add(new THREE.BoxGeometry(0.98, 0.28, 1.2), body, 0, 0.42, 0.05);
  // Running boards either side, where you stand.
  for (const sx of [-0.5, 0.5]) add(new THREE.BoxGeometry(0.26, 0.05, 1.05), M.dark, sx, 0.26, -0.35);
  // Track tunnel and belt.
  add(new THREE.BoxGeometry(0.72, 0.22, 1.6), body, 0, 0.42, -0.62);
  const beltTex = (() => {
    const c = document.createElement("canvas");
    c.width = 16;
    c.height = 64;
    const x = c.getContext("2d")!;
    x.fillStyle = "#1b1d22";
    x.fillRect(0, 0, 16, 64);
    x.fillStyle = "#3a3e47";
    for (let i = 0; i < 64; i += 8) x.fillRect(0, i, 16, 3);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1, 3);
    return t;
  })();
  const beltMat = new THREE.MeshStandardMaterial({ map: beltTex, roughness: 0.9 });
  beltMat.userData.noSnow = true;
  add(new THREE.BoxGeometry(0.6, 0.26, 1.7), beltMat, 0, 0.17, -0.6);
  // Seat, handlebars, windshield.
  add(new THREE.BoxGeometry(0.5, 0.16, 0.85), M.seat, 0, 0.62, -0.32);
  add(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 6), M.dark, 0, 0.78, 0.38, -0.35);
  add(new THREE.CylinderGeometry(0.025, 0.025, 0.8, 6), M.chrome, 0, 0.98, 0.3, 0, 0, Math.PI / 2);
  for (const sx of [-0.4, 0.4]) add(new THREE.CylinderGeometry(0.04, 0.04, 0.12, 8), M.dark, sx, 0.98, 0.3, 0, 0, Math.PI / 2);
  add(new THREE.BoxGeometry(0.78, 0.36, 0.03), M.glass, 0, 0.92, 0.6, -0.5);
  // Headlights and a tail light: emissive, no real lights.
  for (const sx of [-0.18, 0.18]) add(new THREE.CircleGeometry(0.08, 14), M.lamp, sx, 0.55, 1.38, -0.55);
  add(new THREE.BoxGeometry(0.4, 0.06, 0.03), M.tail, 0, 0.48, -1.43);
  // A racing number on each flank.
  const numTex = (() => {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const x = c.getContext("2d")!;
    x.fillStyle = "#ffffff";
    x.beginPath();
    x.arc(32, 32, 30, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = "#111";
    x.font = "bold 40px system-ui, sans-serif";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText(String(number), 32, 34);
    return new THREE.CanvasTexture(c);
  })();
  const numMat = new THREE.MeshBasicMaterial({ map: numTex, transparent: true });
  for (const sx of [-1, 1]) add(new THREE.PlaneGeometry(0.3, 0.3), numMat, sx * 0.495, 0.44, 0.1, 0, sx * Math.PI / 2);
  return {
    group: g,
    setTrack(o) {
      beltTex.offset.y = o;
    },
  };
}
