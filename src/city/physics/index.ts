/**
 * The Vibe Physics Center: a walled courtyard on Vibe City's block (7,6).
 * Six physicists stand on pedestals round a glowing atom. Walk up to one and
 * press E (or tap the pill) to read their lessons; arrows page through them.
 *
 * No real lights, only additive sprites, so the city's materials never
 * recompile. The pill and the lesson card are plain DOM owned by this module.
 */
import * as THREE from "three";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { PHYSICISTS, type Physicist } from "./lessons";

export const PHYSICS_AT: [number, number] = [120, 80];
export const PHYSICS_RESERVE = { gx: 7, gz: 6, ground: "pave" as const, trees: false };

const CX = PHYSICS_AT[0];
const CZ = PHYSICS_AT[1];
const HALF = 13;
const WALL_H = 3;
const T = 0.5;
const GATE = 3;
const NEAR = 4.5;

function label(text: string, sub: string, color: string, w = 512, h = 160): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d")!;
  x.fillStyle = "#0d0d16";
  x.fillRect(0, 0, w, h);
  x.strokeStyle = color;
  x.lineWidth = 6;
  x.strokeRect(3, 3, w - 6, h - 6);
  x.textAlign = "center";
  x.fillStyle = "#fff";
  let size = 56;
  x.font = `800 ${size}px system-ui, sans-serif`;
  while (size > 16 && x.measureText(text).width > w - 40) { size -= 4; x.font = `800 ${size}px system-ui, sans-serif`; }
  x.fillText(text, w / 2, h * 0.5);
  x.fillStyle = color;
  x.font = "600 26px system-ui, sans-serif";
  x.fillText(sub, w / 2, h * 0.82);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export interface PhysicsCenter {
  group: THREE.Group;
  boxes: WorldBox[];
  entrance: THREE.Vector3;
  near(): Physicist | null;
  open(key?: string): void;
  close(): void;
  isOpen(): boolean;
  update(dt: number, player: THREE.Vector3): void;
  dispose(): void;
}

export function buildPhysicsCenter(): PhysicsCenter {
  const group = new THREE.Group();
  group.name = "vibe-physics-center";
  const boxes: WorldBox[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const mat = <M extends THREE.Material>(m: M) => (mats.push(m), m);
  const geo = <G extends THREE.BufferGeometry>(g: G) => (geos.push(g), g);

  const wallM = mat(new THREE.MeshStandardMaterial({ color: 0x20243a, roughness: 0.8, emissive: 0x0c0e1a }));
  const floorM = mat(new THREE.MeshStandardMaterial({ color: 0x2b3050, roughness: 0.6, emissive: 0x10142a }));
  floorM.polygonOffset = true;
  floorM.polygonOffsetFactor = -4;
  floorM.polygonOffsetUnits = -8;
  const stoneM = mat(new THREE.MeshStandardMaterial({ color: 0xcfd2dc, roughness: 0.7, emissive: 0x2a2c34 }));

  const solid = (m: THREE.Material, x0: number, x1: number, z0: number, z1: number, base: number, top: number, collide = true) => {
    const mesh = new THREE.Mesh(geo(new THREE.BoxGeometry(x1 - x0, top - base, z1 - z0)), m);
    mesh.position.set((x0 + x1) / 2, (base + top) / 2, (z0 + z1) / 2);
    mesh.receiveShadow = true;
    group.add(mesh);
    if (collide) boxes.push({ minX: x0, maxX: x1, minZ: z0, maxZ: z1, base, height: top });
    return mesh;
  };
  const X0 = CX - HALF, X1 = CX + HALF, Z0 = CZ - HALF, Z1 = CZ + HALF;
  // Courtyard walls; the gate is in the east wall.
  solid(wallM, X0, X1, Z0, Z0 + T, 0, WALL_H);
  solid(wallM, X0, X1, Z1 - T, Z1, 0, WALL_H);
  solid(wallM, X0, X0 + T, Z0, Z1, 0, WALL_H);
  solid(wallM, X1 - T, X1, Z0, CZ - GATE, 0, WALL_H);
  solid(wallM, X1 - T, X1, CZ + GATE, Z1, 0, WALL_H);
  solid(floorM, X0 + T, X1 - T, Z0 + T, Z1 - T, 0, 0.05, false);

  // Sign over the gate.
  const signTex = label("PHYSICS CENTER", "learn from the greats", "#7fb2ff", 1024, 220);
  texs.push(signTex);
  const signM = mat(new THREE.MeshBasicMaterial({ map: signTex }));
  const sign = new THREE.Mesh(geo(new THREE.PlaneGeometry(8, 1.7)), signM);
  sign.position.set(X1 + 0.05, WALL_H + 1.4, CZ);
  sign.rotation.y = Math.PI / 2;
  sign.userData.alwaysDraw = true;
  group.add(sign);
  const signBack = sign.clone();
  signBack.position.x = X1 - 0.05;
  signBack.rotation.y = -Math.PI / 2;
  group.add(signBack);

  // The atom: a nucleus and three orbiting electrons, all unlit.
  const atom = new THREE.Group();
  atom.position.set(CX - 1, 3.2, CZ);
  group.add(atom);
  const nucM = mat(new THREE.MeshBasicMaterial({ color: 0xffd36a }));
  atom.add(new THREE.Mesh(geo(new THREE.SphereGeometry(0.45, 20, 14)), nucM));
  const ringM = mat(new THREE.MeshBasicMaterial({ color: 0x7fb2ff, transparent: true, opacity: 0.55 }));
  const ringG = geo(new THREE.TorusGeometry(1.6, 0.025, 6, 64));
  const elG = geo(new THREE.SphereGeometry(0.15, 12, 10));
  const elM = mat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const electrons: Array<{ pivot: THREE.Group; el: THREE.Mesh; speed: number }> = [];
  for (let i = 0; i < 3; i++) {
    const pivot = new THREE.Group();
    pivot.rotation.set(0, (i * Math.PI) / 3, Math.PI / 3 + i * 0.4);
    pivot.add(new THREE.Mesh(ringG, ringM));
    const el = new THREE.Mesh(elG, elM);
    pivot.add(el);
    atom.add(pivot);
    electrons.push({ pivot, el, speed: 1.4 + i * 0.5 });
  }
  const plinthM = stoneM;
  solid(plinthM, CX - 2.2, CX - 0.2, CZ - 1, CZ + 1, 0, 1.2);

  // Six pedestals on a ring.
  const stands: Array<{ p: Physicist; x: number; z: number }> = [];
  const figG = geo(new THREE.CapsuleGeometry(0.4, 1.0, 4, 10));
  const headG = geo(new THREE.SphereGeometry(0.32, 14, 10));
  const skinM = mat(new THREE.MeshStandardMaterial({ color: 0xe8c4a0, roughness: 0.7, emissive: 0x2a1a10 }));
  const haloG = geo(new THREE.CircleGeometry(1.2, 24));
  PHYSICISTS.forEach((p, i) => {
    const a = (i / PHYSICISTS.length) * Math.PI * 2 + Math.PI / 6;
    const x = CX - 1 + Math.cos(a) * 8;
    const z = CZ + Math.sin(a) * 8;
    stands.push({ p, x, z });
    solid(stoneM, x - 1, x + 1, z - 1, z + 1, 0, 0.7);
    const col = new THREE.Color(p.color);
    const bodyM = mat(new THREE.MeshStandardMaterial({ color: col, roughness: 0.6, emissive: col.clone().multiplyScalar(0.35) }));
    const body = new THREE.Mesh(figG, bodyM);
    body.position.set(x, 0.7 + 0.9, z);
    group.add(body);
    const head = new THREE.Mesh(headG, skinM);
    head.position.set(x, 0.7 + 2.05, z);
    group.add(head);
    const hm = mat(new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    const halo = new THREE.Mesh(haloG, hm);
    halo.rotation.x = -Math.PI / 2;
    halo.position.set(x, 0.08, z);
    halo.renderOrder = 2;
    group.add(halo);
    const tex = label(p.name, p.years, p.color);
    texs.push(tex);
    const plaque = new THREE.Mesh(geo(new THREE.PlaneGeometry(2.2, 0.69)), mat(new THREE.MeshBasicMaterial({ map: tex })));
    plaque.position.set(x, 0.45, z);
    // Face the atom/courtyard centre, set just in front of the pedestal.
    const dx = CX - 1 - x, dz = CZ - z, d = Math.hypot(dx, dz);
    plaque.position.set(x + (dx / d) * 1.05, 0.45, z + (dz / d) * 1.05);
    plaque.rotation.y = Math.atan2(dx, dz);
    plaque.userData.alwaysDraw = true;
    group.add(plaque);
  });

  // ---- DOM: pill and lesson card --------------------------------------------
  const root = document.createElement("div");
  root.dataset.physicsHud = "";
  root.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:60;font-family:system-ui,sans-serif;";
  const pill = document.createElement("button");
  pill.type = "button";
  pill.style.cssText = [
    "position:absolute;left:50%;bottom:24%;transform:translateX(-50%);pointer-events:auto;display:none",
    "padding:10px 18px;border-radius:999px;border:2px solid rgba(127,178,255,0.7);color:#fff;font-size:14px;cursor:pointer",
    "background:rgba(10,14,30,0.65);backdrop-filter:blur(10px);box-shadow:0 0 24px rgba(127,178,255,0.4);max-width:86vw",
    "white-space:nowrap;overflow:hidden;text-overflow:ellipsis",
  ].join(";");
  root.appendChild(pill);
  const box = document.createElement("div");
  box.style.cssText = "position:absolute;inset:0;display:none;pointer-events:auto;background:rgba(6,8,18,0.92);flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:20px;color:#fff;text-align:center";
  const hName = document.createElement("div");
  hName.style.cssText = "font-weight:800;font-size:26px";
  const hTag = document.createElement("div");
  hTag.style.cssText = "opacity:0.7;font-style:italic;font-size:15px";
  const lTitle = document.createElement("div");
  lTitle.style.cssText = "font-weight:800;font-size:22px;margin-top:14px";
  const lText = document.createElement("div");
  lText.style.cssText = "max-width:min(640px,90vw);font-size:17px;line-height:1.5;opacity:0.92";
  const count = document.createElement("div");
  count.style.cssText = "font-size:12px;letter-spacing:0.2em;text-transform:uppercase;opacity:0.6;margin-top:10px";
  const btn = (txt: string, css: string) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = txt;
    b.style.cssText = `position:absolute;${css};width:48px;height:48px;border-radius:999px;border:1px solid rgba(255,255,255,0.3);background:rgba(255,255,255,0.08);color:#fff;font-size:22px;cursor:pointer`;
    return b;
  };
  const closeB = btn("✕", "top:16px;right:16px");
  const prevB = btn("‹", "left:12px;top:50%;transform:translateY(-50%)");
  const nextB = btn("›", "right:12px;top:50%;transform:translateY(-50%)");
  box.append(hName, hTag, lTitle, lText, count, closeB, prevB, nextB);
  root.appendChild(box);
  document.body.appendChild(root);

  let cur: Physicist | null = null;
  let idx = 0;
  const show = (p: Physicist, i: number) => {
    cur = p;
    idx = ((i % p.lessons.length) + p.lessons.length) % p.lessons.length;
    const l = p.lessons[idx];
    hName.textContent = p.name;
    hName.style.color = p.color;
    hTag.textContent = `"${p.tagline}"`;
    lTitle.textContent = l.title;
    lText.textContent = l.text;
    count.textContent = `⚛ Physics Center · lesson ${idx + 1} of ${p.lessons.length}`;
    box.style.display = "flex";
    pill.style.display = "none";
    if (document.pointerLockElement) document.exitPointerLock();
  };
  const close = () => { cur = null; box.style.display = "none"; };
  let nearP: Physicist | null = null;
  pill.addEventListener("click", (e) => { e.stopPropagation(); if (nearP) show(nearP, 0); });
  closeB.addEventListener("click", (e) => { e.stopPropagation(); close(); });
  prevB.addEventListener("click", (e) => { e.stopPropagation(); if (cur) show(cur, idx - 1); });
  nextB.addEventListener("click", (e) => { e.stopPropagation(); if (cur) show(cur, idx + 1); });
  box.addEventListener("click", (e) => { if (e.target === box) close(); });
  for (const ev of ["pointerdown", "mousedown", "touchstart", "wheel"] as const) {
    box.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
  }
  const onKey = (e: KeyboardEvent) => {
    if (cur) {
      if (e.code === "Escape" || (e.code === "KeyE" && !e.repeat)) close();
      else if (e.code === "ArrowLeft" || e.code === "KeyA") show(cur, idx - 1);
      else if (e.code === "ArrowRight" || e.code === "KeyD") show(cur, idx + 1);
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (e.code === "KeyE" && !e.repeat && nearP) {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      show(nearP, 0);
    }
  };
  window.addEventListener("keydown", onKey, true);

  const touch = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
  let pillKey = "";
  let t = 0;
  return {
    group,
    boxes,
    entrance: new THREE.Vector3(X1 - 2.5, 0, CZ),
    near: () => nearP,
    open(key) {
      const p = key ? PHYSICISTS.find((q) => q.key === key) : nearP;
      if (p) show(p, 0);
    },
    close,
    isOpen: () => cur !== null,
    update(dt, player) {
      t += dt;
      if (Math.hypot(player.x - CX, player.z - CZ) > 120) { nearP = null; return; }
      atom.rotation.y = t * 0.4;
      for (const e of electrons) e.el.position.set(Math.cos(t * e.speed) * 1.6, Math.sin(t * e.speed) * 0.0, Math.sin(t * e.speed) * 1.6);
      let best: Physicist | null = null;
      let bd = NEAR;
      for (const s of stands) {
        const d = Math.hypot(player.x - s.x, player.z - s.z);
        if (d < bd) { bd = d; best = s.p; }
      }
      nearP = best;
      const k = best && !cur ? best.key : "";
      if (k !== pillKey) {
        pillKey = k;
        if (best) {
          pill.textContent = `⚛ ${best.name}${touch ? " · tap to learn" : " · E to learn"}`;
          pill.style.display = "block";
        } else pill.style.display = "none";
      }
    },
    dispose() {
      window.removeEventListener("keydown", onKey, true);
      root.remove();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((x) => x.dispose());
    },
  };
}
