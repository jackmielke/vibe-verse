/**
 * The round door on Vibe Island: a little cardboard house in the Grove, by the
 * Dream Tree, the house from the First Drawing. Until all four pieces are found
 * its door is only crayon on the wall; then it is a real blue door with a warm
 * light round it, and it opens The Attic (src/attic). No real lights (Glitch
 * Guard): the glow is emissive and a halo sprite.
 */
import * as THREE from "three";
import type { WorldBox } from "@/components/city/cardboardIsland";

/** In Vibe Island's own coordinates: between Trader Joe's and the Dream Tree, door turned to the plaza. */
export const FIRST_DOOR = { x: -34.5, z: 13.5, yaw: Math.PI / 2, w: 4.0, d: 4.0, wall: 3.0, ridge: 4.7, door: { y: 1.08, r: 1.0 } } as const;

export interface FirstDoorWorld {
  group: THREE.Group; boxes: WorldBox[];
  /** Real or crayon, by whether the drawing is whole. */ setOpen(open: boolean): void;
  /** Within reach of the door, in front of it. */ near(p: { x: number; y: number; z: number }): boolean;
  /** Where to stand to face the door. */ spawn(): { pos: THREE.Vector3; yaw: number };
  update(t: number): void; dispose(): void;
}

function crayonDoor(): THREE.CanvasTexture {
  const s = 256, c = document.createElement("canvas"); c.width = c.height = s; const g = c.getContext("2d")!;
  g.clearRect(0, 0, s, s); g.lineCap = "round"; g.lineJoin = "round";
  const ring = (r: number, col: string, w: number, wob: number) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); for (let i = 0; i <= 64; i++) { const a = (i / 64) * Math.PI * 2, rr = r + Math.sin(a * 5 + wob) * 2 + Math.sin(a * 11) * 1.2; g.lineTo(s / 2 + Math.cos(a) * rr, s / 2 + Math.sin(a) * rr); } g.stroke(); };
  for (let k = 0; k < 3; k++) ring(112 - k * 1.5, "rgba(42,86,196,0.85)", 9, k * 1.7);
  ring(84, "rgba(110,150,235,0.8)", 6, 2.2);
  g.fillStyle = "rgba(232,170,40,0.95)"; g.beginPath(); g.arc(s / 2 + 70, s / 2 + 6, 9, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function haloTexture(): THREE.CanvasTexture {
  const s = 128, c = document.createElement("canvas"); c.width = c.height = s; const g = c.getContext("2d")!; const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  r.addColorStop(0, "rgba(255,210,140,0.9)"); r.addColorStop(0.35, "rgba(255,170,90,0.35)"); r.addColorStop(1, "rgba(255,150,80,0)"); g.fillStyle = r; g.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function buildFirstDoor(o: { cx: number; cz: number; top: number }): FirstDoorWorld {
  const F = FIRST_DOOR, group = new THREE.Group(); group.name = "firstDoor";
  const wx = o.cx + F.x, wz = o.cz + F.z; group.position.set(wx, o.top, wz); group.rotation.y = F.yaw;
  const trash: { dispose(): void }[] = []; const keep = <T extends { dispose(): void }>(x: T) => (trash.push(x), x);
  const kraft = keep(new THREE.MeshStandardMaterial({ color: 0xc09363, roughness: 0.95 })), roofM = keep(new THREE.MeshStandardMaterial({ color: 0xa8432e, roughness: 0.8 })), trim = keep(new THREE.MeshStandardMaterial({ color: 0xefe4cc, roughness: 0.6 }));
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, ry = 0, rz = 0) => { const me = new THREE.Mesh(keep(geo), m); me.position.set(x, y, z); me.rotation.set(0, ry, rz); me.castShadow = me.receiveShadow = true; group.add(me); return me; };
  const hw = F.w / 2, hd = F.d / 2, T = 0.08, WIN_Y = (F.wall + F.ridge) / 2 - 0.05;
  add(new THREE.BoxGeometry(F.w, F.wall, T), kraft, 0, F.wall / 2, -hd + T / 2);                     // back
  add(new THREE.BoxGeometry(T, F.wall, F.d), kraft, -hw + T / 2, F.wall / 2, 0); add(new THREE.BoxGeometry(T, F.wall, F.d), kraft, hw - T / 2, F.wall / 2, 0);
  // The front gable, with the round hole for the door and a round window up top.
  const sh = new THREE.Shape(); sh.moveTo(-hw, 0); sh.lineTo(hw, 0); sh.lineTo(hw, F.wall); sh.lineTo(0, F.ridge); sh.lineTo(-hw, F.wall); sh.lineTo(-hw, 0);
  const hole = (x: number, y: number, r: number) => { const p = new THREE.Path(); p.absarc(x, y, r, 0, Math.PI * 2, true); sh.holes.push(p); };
  hole(0, F.door.y, F.door.r); hole(0, WIN_Y, 0.36);
  add(new THREE.ExtrudeGeometry(sh, { depth: T, bevelEnabled: false, curveSegments: 40 }), kraft, 0, 0, hd - T);
  const back = new THREE.Shape(); back.moveTo(-hw, F.wall); back.lineTo(hw, F.wall); back.lineTo(0, F.ridge); back.lineTo(-hw, F.wall);
  add(new THREE.ExtrudeGeometry(back, { depth: T, bevelEnabled: false }), kraft, 0, 0, -hd);
  // Roof: two cardboard flaps, a little overhang.
  const run = Math.hypot(hw + 0.25, F.ridge - F.wall + 0.17), ang = Math.atan2(F.ridge - F.wall, hw);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(run, 0.07, F.d + 0.5), roofM, (s * (hw + 0.25)) / 2, (F.ridge + F.wall - 0.17) / 2 + 0.05, 0, 0, -s * ang);
  // Rings round the door hole and the window.
  const ringAt = (y: number, r: number, w: number) => add(new THREE.TorusGeometry(r + w / 2, w / 2, 8, 48), trim, 0, y, hd + 0.005);
  ringAt(F.door.y, F.door.r, 0.1); ringAt(WIN_Y, 0.36, 0.07);
  // Inside the hole: the crayon (closed) or the real door (open). Both live here; one shows.
  const backing = add(new THREE.CircleGeometry(F.door.r, 48), kraft, 0, F.door.y, hd - 0.05);
  const crayon = new THREE.Mesh(keep(new THREE.PlaneGeometry(F.door.r * 2.3, F.door.r * 2.3)), keep(new THREE.MeshStandardMaterial({ map: keep(crayonDoor()), transparent: true, roughness: 0.9, depthWrite: false })));
  crayon.position.set(0, F.door.y, hd - 0.045); group.add(crayon);
  const real = new THREE.Group(); group.add(real); real.position.set(0, F.door.y, hd - 0.04);
  const blue = keep(new THREE.MeshStandardMaterial({ color: 0x2f5fb8, roughness: 0.5 }));
  const leaf = new THREE.Mesh(keep(new THREE.CylinderGeometry(F.door.r - 0.02, F.door.r - 0.02, 0.06, 48)), blue); leaf.rotation.x = Math.PI / 2; real.add(leaf);
  for (const k of [1, 2]) { const g = new THREE.Mesh(keep(new THREE.TorusGeometry((F.door.r * k) / 3, 0.012, 6, 48)), keep(new THREE.MeshStandardMaterial({ color: 0x244c96, roughness: 0.6 }))); g.position.z = 0.032; real.add(g); }
  const knob = new THREE.Mesh(keep(new THREE.SphereGeometry(0.05, 16, 12)), keep(new THREE.MeshStandardMaterial({ color: 0xd8a64a, metalness: 1, roughness: 0.3 }))); knob.position.set(0.68, 0, 0.07); real.add(knob);
  // The warm line of light round the door and in the little window, and a halo.
  const glowM = keep(new THREE.MeshBasicMaterial({ color: 0xffb46a, toneMapped: false }));
  const seam = new THREE.Mesh(keep(new THREE.TorusGeometry(F.door.r - 0.005, 0.018, 6, 64)), glowM); seam.position.z = 0.01; real.add(seam);
  const win = add(new THREE.CircleGeometry(0.36, 32), glowM, 0, WIN_Y, hd - 0.05);
  const halo = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: keep(haloTexture()), color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 }))); halo.scale.setScalar(3.4); halo.position.set(0, F.door.y, hd + 0.35); group.add(halo);
  void backing;
  let open = false;
  const setOpen = (v: boolean) => { open = v; crayon.visible = !v; real.visible = v; halo.visible = v; win.visible = v; };
  setOpen(false);
  // Door's front, in the world: where you stand to reach it.
  const front = new THREE.Vector3(0, 0, hd + 1.1).applyAxisAngle(new THREE.Vector3(0, 1, 0), F.yaw).add(new THREE.Vector3(wx, o.top, wz));
  const r = Math.max(hw, hd) + 0.05, boxes: WorldBox[] = [{ minX: wx - r * 0.7, maxX: wx + r * 0.7, minZ: wz - r * 0.7, maxZ: wz + r * 0.7, base: o.top, height: o.top + F.wall }];
  return {
    group, boxes, setOpen,
    near: (p) => Math.hypot(p.x - front.x, p.z - front.z) < 2.0 && Math.abs(p.y - o.top) < 3,
    spawn: () => ({ pos: new THREE.Vector3(front.x, o.top + 1.0, front.z).add(new THREE.Vector3(0, 0, 1.6).applyAxisAngle(new THREE.Vector3(0, 1, 0), F.yaw)), yaw: F.yaw }),
    update(t) { if (!open) return; const k = 0.85 + 0.15 * Math.sin(t * 1.7) * Math.sin(t * 0.63 + 1); (halo.material as THREE.SpriteMaterial).opacity = 0.5 * k; },
    dispose() { for (const x of trash) x.dispose(); },
  };
}
