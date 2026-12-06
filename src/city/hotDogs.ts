/**
 * Hot dog carts (Kai, Dec 6 2026): vendors in white with chef hats pushing
 * striped carts round the sidewalks of a few blocks, umbrella up. Walk up
 * and E opens the cart's menu like any mini shop.
 *
 * Each cart is a `ShopDef` whose `at` this file moves every frame, so buying
 * goes through the shops' normal menu and wallet; the shops' 🛍️ tag follows
 * `at` (see `createMiniShops`). A cart stops while you stand at it.
 *
 * Budget: no lights, a handful of small meshes per cart, and nothing at all
 * is updated for a cart more than 160 m away.
 */
import * as THREE from "three";
import type { ShopDef } from "@/city/shops";
import { buildInmate, type Walker } from "@/city/quests/npc";

/** Block centres whose sidewalks the carts walk (block 28 m, so 12 m out is mid-sidewalk). */
const LOOPS: Array<[number, number]> = [
  [40, -40],
  [-40, 40],
  [40, 40],
  [-40, -40],
];
const RING = 12;
const SPEED = 1.1;

export interface HotDogs {
  group: THREE.Group;
  shops: ShopDef[];
  update(dt: number, t: number, me: THREE.Vector3): void;
  dispose(): void;
}

function buildCart(trash: Array<{ dispose(): void }>): THREE.Group {
  const K = <T extends { dispose(): void }>(x: T) => (trash.push(x), x);
  const g = new THREE.Group();
  const steel = K(new THREE.MeshStandardMaterial({ color: 0xc9ced6, metalness: 0.7, roughness: 0.3 }));
  const red = K(new THREE.MeshStandardMaterial({ color: 0xd8242f, roughness: 0.6 }));
  const yellow = K(new THREE.MeshStandardMaterial({ color: 0xffc93c, roughness: 0.6 }));
  const dark = K(new THREE.MeshStandardMaterial({ color: 0x22252b, roughness: 0.7 }));
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(K(geo), m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    g.add(mesh);
    return mesh;
  };
  add(new THREE.BoxGeometry(0.9, 0.7, 1.6), steel, 0, 0.75, 0);
  add(new THREE.BoxGeometry(0.92, 0.18, 1.62), red, 0, 0.5, 0);
  add(new THREE.BoxGeometry(0.92, 0.06, 1.62), yellow, 0, 1.12, 0);
  for (const [x, z] of [[-0.42, 0.55], [0.42, 0.55], [-0.42, -0.55], [0.42, -0.55]]) {
    const w = add(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 14), dark, x, 0.2, z);
    w.rotation.z = Math.PI / 2;
  }
  // The handle the vendor pushes, at the back (-z).
  add(new THREE.BoxGeometry(0.7, 0.04, 0.04), steel, 0, 1.0, -0.98);
  // A giant hot dog on top so you can spot one a block away.
  const bun = add(new THREE.CapsuleGeometry(0.16, 0.6, 4, 10), K(new THREE.MeshStandardMaterial({ color: 0xe0a35c, roughness: 0.8 })), 0, 1.3, 0);
  bun.rotation.x = Math.PI / 2;
  const dog = add(new THREE.CapsuleGeometry(0.09, 0.8, 4, 10), K(new THREE.MeshStandardMaterial({ color: 0xb8432a, roughness: 0.5 })), 0, 1.4, 0);
  dog.rotation.x = Math.PI / 2;
  const mustard = add(new THREE.TorusGeometry(0.05, 0.02, 4, 8, Math.PI * 6), yellow, 0, 1.5, 0);
  mustard.rotation.y = Math.PI / 2;
  mustard.scale.set(1, 1, 6);
  // The umbrella: a pole and a striped canopy.
  add(new THREE.CylinderGeometry(0.03, 0.03, 1.6, 6), steel, 0.32, 1.9, 0.5);
  const stripes = 8;
  for (let i = 0; i < stripes; i++) {
    const seg = add(
      new THREE.ConeGeometry(1.15, 0.45, 2 * 3, 1, true, (i / stripes) * Math.PI * 2, (Math.PI * 2) / stripes),
      i % 2 ? red : K(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, side: THREE.DoubleSide })),
      0.32,
      2.85,
      0.5,
    );
    seg.castShadow = false;
    (seg.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  }
  return g;
}

export function createHotDogs(): HotDogs {
  const group = new THREE.Group();
  group.name = "hot-dogs";
  const trash: Array<{ dispose(): void }> = [];
  const carts = LOOPS.map(([cx, cz], i) => {
    const root = new THREE.Group();
    const cart = buildCart(trash);
    root.add(cart);
    const vendor: Walker = buildInmate({ skin: ["#d9a57c", "#8d5a3b", "#f1c9a5", "#b9805a"][i % 4], suit: "#f4f4f4", hair: "#2a1d14", hat: "chef", number: "🌭" });
    if (vendor.marker) vendor.marker.visible = false;
    vendor.group.position.set(0, 0, -1.55);
    root.add(vendor.group);
    group.add(root);
    // Start each cart somewhere different along its loop.
    return { root, vendor, cx, cz, s: (i * 0.37) % 1, stopped: 0 };
  });
  const shops: ShopDef[] = carts.map((c, i) => ({
    id: `hotdog-${i}`,
    name: ["Frank's Franks", "Top Dog Cart", "Relish This", "The Bun Run"][i],
    emoji: "🌭",
    hello: ["Hot dogs! Get your hot dogs!", "Best dogs in Vibe City, ask anybody.", "Mustard, ketchup, relish, all of it?", "Fresh off the grill, just for you."][i],
    at: new THREE.Vector3(),
    reach: 2.6,
    items: [
      { id: "hotdog", name: "Hot Dog", emoji: "🌭", price: 4, blurb: "Classic with mustard. Run faster for 30 seconds.", effect: { kind: "speed", secs: 30 } },
      { id: "chilidog", name: "Chili Dog", emoji: "🌶️", price: 5, blurb: "So spicy you hop: jump higher for 30 seconds.", effect: { kind: "jump", secs: 30 } },
      { id: "balloon-hotdog", name: "Hot Dog Balloon", emoji: "🎈", price: 10, blurb: "A mustard yellow balloon that follows you around.", effect: { kind: "balloon", color: 0xffd23f } },
    ],
  }));
  // The loop is a square of side 2 * RING around the block centre.
  const perim = RING * 8;
  const at = (c: (typeof carts)[number], s: number) => {
    let d = (((s % 1) + 1) % 1) * perim;
    const side = Math.floor(d / (RING * 2));
    d -= side * RING * 2;
    const u = d - RING;
    // Clockwise seen from above: +x along the south side, then +z...
    if (side === 0) return { x: c.cx + u, z: c.cz - RING, yaw: Math.PI / 2 };
    if (side === 1) return { x: c.cx + RING, z: c.cz + u, yaw: 0 };
    if (side === 2) return { x: c.cx - u, z: c.cz + RING, yaw: -Math.PI / 2 };
    return { x: c.cx - RING, z: c.cz - u, yaw: Math.PI };
  };
  const place = (i: number) => {
    const c = carts[i];
    const p = at(c, c.s);
    c.root.position.set(p.x, 0.02, p.z);
    // Ease round the corners instead of snapping.
    const dy = Math.atan2(Math.sin(p.yaw - c.root.rotation.y), Math.cos(p.yaw - c.root.rotation.y));
    c.root.rotation.y += dy * 0.2;
    // You buy from the side of the cart facing the street.
    const fwd = c.root.rotation.y;
    shops[i].at.set(p.x + Math.cos(fwd) * 1.0, 0, p.z - Math.sin(fwd) * 1.0);
  };
  carts.forEach((_, i) => {
    const c = carts[i];
    c.root.rotation.y = at(c, c.s).yaw;
    place(i);
  });
  return {
    group,
    shops,
    update(dt, t, me) {
      carts.forEach((c, i) => {
        const far = Math.hypot(me.x - c.root.position.x, me.z - c.root.position.z);
        c.root.visible = far < 220;
        if (far > 160) return;
        const atCart = Math.hypot(me.x - shops[i].at.x, me.z - shops[i].at.z) < 4;
        c.stopped = atCart ? 1.5 : Math.max(0, c.stopped - dt);
        const moving = c.stopped <= 0;
        if (moving) c.s += (SPEED * dt) / perim;
        place(i);
        c.vendor.walk(t, moving ? SPEED : 0, !moving && Math.sin(t * 3 + i) > 0.6);
      });
    },
    dispose() {
      carts.forEach((c) => c.vendor.dispose());
      trash.forEach((x) => x.dispose());
    },
  };
}
