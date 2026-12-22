/**
 * The Gravity Gate: a ring in the Vibe Science Center (block 7, 6), against
 * the west wall, straight through the door past the atom. Walk into it and a
 * warp takes you to Gravity Isles (/gravity), the three floating islands
 * where gravity breaks a different way. Coming back (`/city?spawn=gravity`)
 * stands you just in front of it, facing the door.
 *
 * It is a portal rather than another island in the sea on purpose: Jack
 * wants no more scattered small islands round the city (Dec 9 2026), and a
 * gravity lab belongs in the science museum anyway.
 *
 * No real lights: the ring and the swirl are emissive and additive, and the
 * three toys orbiting it (a cube, a donut, a ball) are the isles in little.
 */
import * as THREE from "three";

export const GATE_AT = new THREE.Vector3(109.3, 1.9, 80);
const RING_R = 1.45;
/** Where `?spawn=gravity` stands you, and which way the camera looks (east, at the door). */
export const GATE_SPAWN = new THREE.Vector3(113.2, 0, 80);
export const GATE_SPAWN_YAW = -Math.PI / 2;

export interface GravityGate {
  group: THREE.Group;
  entrance: THREE.Vector3;
  /** True once, on the frame you step into the ring. */
  update(dt: number, player: THREE.Vector3): boolean;
  dispose(): void;
}

function swirl(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const cols = ["#ff5fae", "#7cf2ff", "#ffd23f", "#b18cff"];
  for (let i = 0; i < 16; i++) {
    g.save();
    g.translate(128, 128);
    g.rotate((i / 16) * Math.PI * 2);
    const grad = g.createLinearGradient(0, 0, 128, 0);
    grad.addColorStop(0, cols[i % 4]);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(70, 44, 128, 8);
    g.lineTo(128, 30);
    g.quadraticCurveTo(58, 62, 0, 0);
    g.fill();
    g.restore();
  }
  const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(0.3, "rgba(255,255,255,0.15)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function placard(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#14102e";
  g.fillRect(0, 0, 512, 256);
  g.strokeStyle = "#ff5fae";
  g.lineWidth = 8;
  g.strokeRect(10, 10, 492, 236);
  g.textAlign = "center";
  g.fillStyle = "#ffffff";
  g.font = "800 54px system-ui, sans-serif";
  g.fillText("GRAVITY GATE", 256, 92);
  g.fillStyle = "#7cf2ff";
  g.font = "600 30px system-ui, sans-serif";
  g.fillText("walk on walls · flip the sky", 256, 148);
  g.fillText("float with the cows", 256, 188);
  g.fillStyle = "#ffd23f";
  g.font = "700 24px system-ui, sans-serif";
  g.fillText("walk in", 256, 228);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildGravityGate(): GravityGate {
  const group = new THREE.Group();
  const own: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => { own.push(x); return x; };

  const holder = new THREE.Group();
  holder.position.copy(GATE_AT);
  // Face east, toward the door.
  holder.rotation.y = Math.PI / 2;
  group.add(holder);

  const ringMat = keep(new THREE.MeshStandardMaterial({ color: "#ff5fae", emissive: "#ff5fae", emissiveIntensity: 1.3, roughness: 0.35 }));
  const ring = new THREE.Mesh(keep(new THREE.TorusGeometry(RING_R, 0.13, 12, 56)), ringMat);
  const ring2 = new THREE.Mesh(keep(new THREE.TorusGeometry(RING_R + 0.28, 0.04, 8, 56)), keep(new THREE.MeshBasicMaterial({ color: "#7cf2ff" })));
  const tex = keep(swirl());
  const disc = new THREE.Mesh(
    keep(new THREE.CircleGeometry(RING_R - 0.05, 48)),
    keep(new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })),
  );
  holder.add(ring, ring2, disc);
  // A plinth for the ring to stand in.
  const plinth = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.9, 1.1, 0.3, 24)), keep(new THREE.MeshStandardMaterial({ color: "#2a2550", roughness: 0.6 })));
  plinth.position.set(GATE_AT.x, 0.15, GATE_AT.z);
  plinth.scale.set(0.6, 1, 1.6);
  group.add(plinth);

  // The three isles in little, orbiting the ring.
  const toyMat = (c: string) => keep(new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.35, roughness: 0.5 }));
  const toys = [
    new THREE.Mesh(keep(new THREE.BoxGeometry(0.34, 0.34, 0.34)), toyMat("#ff8fc8")),
    new THREE.Mesh(keep(new THREE.TorusGeometry(0.2, 0.08, 10, 20)), toyMat("#e8b778")),
    new THREE.Mesh(keep(new THREE.SphereGeometry(0.2, 16, 12)), toyMat("#7cf2ff")),
  ];
  for (const t of toys) holder.add(t);

  // The placard beside it, readable from the door.
  const sign = new THREE.Mesh(keep(new THREE.PlaneGeometry(1.6, 0.8)), keep(new THREE.MeshBasicMaterial({ map: keep(placard()) })));
  sign.position.set(GATE_AT.x + 0.4, 1.25, GATE_AT.z + 2.6);
  sign.rotation.y = Math.PI / 2;
  const post = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.04, 0.04, 0.85, 8)), keep(new THREE.MeshStandardMaterial({ color: "#c9a45c", metalness: 0.5, roughness: 0.4 })));
  post.position.set(GATE_AT.x + 0.38, 0.42, GATE_AT.z + 2.6);
  group.add(sign, post);

  let t = 0;
  let armed = false;
  return {
    group,
    entrance: GATE_SPAWN.clone(),
    update(dt, player) {
      t += dt;
      disc.rotation.z = -t * 1.3;
      ring2.rotation.z = t * 0.4;
      toys.forEach((toy, i) => {
        const a = t * 0.8 + (i * Math.PI * 2) / 3;
        toy.position.set(Math.cos(a) * (RING_R + 0.7), Math.sin(a) * (RING_R + 0.7), 0.1);
        toy.rotation.set(t * (1 + i * 0.3), t * 0.7, 0);
      });
      // Walk away to arm it, then walk into the plane of the ring.
      const dx = player.x - GATE_AT.x;
      const dyz = Math.hypot(player.z - GATE_AT.z, player.y + 0.9 - GATE_AT.y);
      const far = Math.hypot(dx, player.z - GATE_AT.z);
      if (far > 3 || player.y > 6) armed = true;
      if (armed && Math.abs(dx) < 0.55 && dyz < RING_R && player.y < 2.5) {
        armed = false;
        return true;
      }
      return false;
    },
    dispose() {
      for (const o of own) o.dispose();
    },
  };
}
