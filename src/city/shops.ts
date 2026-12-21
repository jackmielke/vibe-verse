/**
 * Mini shops: the booths around Vibe City that looked like you could buy
 * something now actually sell you something.
 *
 * Each shop is a spot (an existing booth's counter, or the Penguin Shop this
 * file builds next to the cinema) with a floating 🛍️ tag over it so you can
 * tell it is open, and a short menu of little things for ✦:
 *
 * - treats: eaten on the spot for a boost (run faster or jump higher for 30 s),
 * - balloons: a balloon tied to you that bobs along over your head (up to 3),
 * - spawn eggs: hatch a Penguin War penguin (see snow/penguinWar.ts).
 *
 * Paying is the page's job (it owns the ✦ balance); this file only knows
 * what is for sale, where, and what an item does once it is yours.
 */
import * as THREE from "three";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { signTexture } from "@/city/landmarks/common";

export type ShopEffect =
  | { kind: "speed"; secs: number }
  | { kind: "jump"; secs: number }
  | { kind: "balloon"; color: number }
  | { kind: "popcorn"; secs: number; boost?: "speed" | "jump" }
  | { kind: "egg"; faction: number; count?: number };

export interface ShopItem {
  id: string;
  name: string;
  emoji: string;
  price: number;
  blurb: string;
  effect: ShopEffect;
}

export interface ShopDef {
  id: string;
  name: string;
  emoji: string;
  /** What the shopkeeper says when you walk up. */
  hello: string;
  at: THREE.Vector3;
  reach: number;
  items: ShopItem[];
}

const SPEED = (secs = 30): ShopEffect => ({ kind: "speed", secs });
const JUMP = (secs = 30): ShopEffect => ({ kind: "jump", secs });

/** The Vibe Cinema's concession stand, in front of its counter (see city/cinema). */
export const CINEMA_CONCESSIONS_AT = { x: 150.5, z: 149.9 };

/** Where the Penguin Shop stands: the paved forecourt west of the Vibe Cinema. */
export const PENGUIN_SHOP_AT = { x: 141, z: 176 };

export function shopDefs(o: { harbourAt: THREE.Vector3; crepeAt: THREE.Vector3; ferryBooth: THREE.Vector3 }): ShopDef[] {
  return [
    {
      id: "harbour",
      name: "Harbour Shack",
      emoji: "⚓",
      hello: "Ahoy! Bait, ice and the best ice cream on the water.",
      at: o.harbourAt.clone(),
      reach: 2.8,
      items: [
        { id: "icecream", name: "Sea Salt Ice Cream", emoji: "🍦", price: 8, blurb: "Brain freeze speed: run faster for 30 seconds.", effect: SPEED() },
        { id: "taffy", name: "Saltwater Taffy", emoji: "🍬", price: 6, blurb: "So chewy you bounce: jump higher for 30 seconds.", effect: JUMP() },
        { id: "balloon-sea", name: "Sea Blue Balloon", emoji: "🎈", price: 12, blurb: "Floats over your head wherever you go.", effect: { kind: "balloon", color: 0x2f9be0 } },
      ],
    },
    {
      id: "crepes",
      name: "Crêpe Cart",
      emoji: "🥞",
      hello: "Bonjour! Fresh off the griddle.",
      at: o.crepeAt,
      reach: 2.8,
      items: [
        { id: "crepe-choc", name: "Chocolate Crêpe", emoji: "🥞", price: 10, blurb: "Sugar rush: run faster for 30 seconds.", effect: SPEED() },
        { id: "crepe-berry", name: "Strawberry Crêpe", emoji: "🍓", price: 10, blurb: "Light as air: jump higher for 30 seconds.", effect: JUMP() },
        { id: "balloon-red", name: "Tour Balloon", emoji: "🎈", price: 12, blurb: "A red balloon, very Paris.", effect: { kind: "balloon", color: 0xe23b3b } },
      ],
    },
    {
      id: "ferry",
      name: "Ferry Kiosk",
      emoji: "⛴️",
      hello: "Tickets are free today! Snacks are not.",
      at: o.ferryBooth,
      reach: 2.8,
      items: [
        { id: "pretzel", name: "Harbour Pretzel", emoji: "🥨", price: 7, blurb: "Salty and fast: run faster for 30 seconds.", effect: SPEED() },
        { id: "cocoa", name: "Hot Cocoa", emoji: "☕", price: 7, blurb: "Warm all the way down: jump higher for 30 seconds.", effect: JUMP() },
        { id: "balloon-gold", name: "Golden Balloon", emoji: "🎈", price: 15, blurb: "Shiny. Everybody will look.", effect: { kind: "balloon", color: 0xffc93c } },
      ],
    },
    {
      id: "concessions",
      name: "Vibe Cinema Concessions",
      emoji: "🍿",
      hello: "Popcorn's hot, the butter's real and the film's about to start.",
      at: new THREE.Vector3(CINEMA_CONCESSIONS_AT.x, 0, CINEMA_CONCESSIONS_AT.z),
      reach: 2.6,
      items: [
        { id: "popcorn", name: "Buttered Popcorn", emoji: "🍿", price: 5, blurb: "A striped bucket of the good stuff to carry into the film. Lasts about ten minutes of munching.", effect: { kind: "popcorn", secs: 600 } },
        { id: "popcorn-big", name: "Jumbo Popcorn", emoji: "🍿", price: 9, blurb: "The bucket that lasts the whole Six-Flag War marathon, about forty minutes.", effect: { kind: "popcorn", secs: 2400 } },
        { id: "cinema-soda", name: "Fizzy Soda", emoji: "🥤", price: 4, blurb: "So many bubbles you bounce: jump higher for 30 seconds.", effect: JUMP() },
        { id: "cinema-candy", name: "Sour Candy", emoji: "🍬", price: 4, blurb: "Pucker up and run faster for 30 seconds.", effect: SPEED() },
      ],
    },
    {
      id: "penguins",
      name: "Penguin Shop",
      emoji: "🐧",
      hello: "Eggs! Fresh eggs! They hatch fighting, so mind your shins.",
      at: new THREE.Vector3(PENGUIN_SHOP_AT.x, 0, PENGUIN_SHOP_AT.z - 2.4),
      reach: 3,
      items: [
        { id: "egg-glacier", name: "Glacier Penguin Egg", emoji: "🧊", price: 20, blurb: "Hatches a blue Glacier penguin that fights the other colours.", effect: { kind: "egg", faction: 0 } },
        { id: "egg-aurora", name: "Aurora Penguin Egg", emoji: "🌌", price: 20, blurb: "Hatches a purple Aurora penguin that fights the other colours.", effect: { kind: "egg", faction: 1 } },
        { id: "egg-ember", name: "Ember Penguin Egg", emoji: "🔥", price: 20, blurb: "Hatches an orange Ember penguin that fights the other colours.", effect: { kind: "egg", faction: 2 } },
        { id: "egg-legion", name: "Red Legion Egg", emoji: "🛡️", price: 25, blurb: "From Kai Mielke's Penguin Legion paintings in the Vibe Gallery: a red-crested legionary with a sword and a tall red shield. Fights hand to hand.", effect: { kind: "egg", faction: 3 } },
        { id: "egg-militia", name: "Brown Militia Egg", emoji: "🔱", price: 25, blurb: "The Legion's old rivals: a spear, a round wooden shield and a bad attitude. Longer reach, lighter armour.", effect: { kind: "egg", faction: 4 } },
        { id: "egg-legion-war", name: "Legion vs Militia Pack", emoji: "⚔️", price: 120, blurb: "Three of each army, hatched face to face. Like the paintings, but it moves.", effect: { kind: "egg", faction: -2, count: 6 } },
        { id: "egg-war", name: "Penguin War Pack", emoji: "⚔️", price: 90, blurb: "Two of every colour. Stand back and watch.", effect: { kind: "egg", faction: -1, count: 6 } },
        { id: "balloon-penguin", name: "Penguin Balloon", emoji: "🎈", price: 12, blurb: "An icy balloon with a penguin's best wishes.", effect: { kind: "balloon", color: 0x9ad8ff } },
      ],
    },
  ];
}

export interface MiniShops {
  group: THREE.Group;
  shops: ShopDef[];
  /** The shop you are standing at, if any. */
  near(p: THREE.Vector3): ShopDef | null;
  /** Apply a bought item that is not an egg (the page hatches eggs). */
  use(item: ShopItem): void;
  speedMul(): number;
  jumpMul(): number;
  /** Seconds of popcorn left in your bucket (0: no bucket). */
  popcorn(): number;
  /** Seconds left on each boost, for the HUD. */
  boosts(): { speed: number; jump: number };
  update(dt: number, me: THREE.Vector3, yaw: number): void;
  dispose(): void;
}

export function createMiniShops(o: { boxes: WorldBox[]; shops: ShopDef[]; lowDetail: boolean }): MiniShops {
  const group = new THREE.Group();
  group.name = "mini-shops";
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);

  // ---- The Penguin Shop: an ice hut with a striped awning and a penguin on top.
  {
    const { x, z } = PENGUIN_SHOP_AT;
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    group.add(g);
    const ice = keep(new THREE.MeshStandardMaterial({ color: 0xdff3ff, roughness: 0.35, metalness: 0.05 }));
    const navy = keep(new THREE.MeshStandardMaterial({ color: 0x1d3557, roughness: 0.6 }));
    const white = keep(new THREE.MeshStandardMaterial({ color: 0xfafafa, roughness: 0.5 }));
    const orange = keep(new THREE.MeshStandardMaterial({ color: 0xff9a1f, roughness: 0.5 }));
    for (const m of [ice, navy, white, orange]) m.userData.noSnow = true;
    const hut = new THREE.Mesh(keep(new THREE.BoxGeometry(4.6, 2.8, 3.2)), ice);
    hut.position.y = 1.4;
    hut.castShadow = true;
    g.add(hut);
    const roof = new THREE.Mesh(keep(new THREE.CylinderGeometry(0, 3.4, 1.3, 4).rotateY(Math.PI / 4)), navy);
    roof.position.y = 3.45;
    roof.scale.set(1.05, 1, 0.75);
    g.add(roof);
    // Counter and awning on the -z face.
    const counter = new THREE.Mesh(keep(new THREE.BoxGeometry(3.6, 1.0, 0.7)), navy);
    counter.position.set(0, 0.5, -1.9);
    g.add(counter);
    const stripes = document.createElement("canvas");
    stripes.width = 256;
    stripes.height = 32;
    const sx = stripes.getContext("2d")!;
    for (let i = 0; i < 8; i++) {
      sx.fillStyle = i % 2 ? "#ffffff" : "#2f9be0";
      sx.fillRect(i * 32, 0, 32, 32);
    }
    const awnTex = keep(new THREE.CanvasTexture(stripes));
    awnTex.colorSpace = THREE.SRGBColorSpace;
    const awn = new THREE.Mesh(keep(new THREE.BoxGeometry(4.2, 0.08, 1.4)), keep(new THREE.MeshStandardMaterial({ map: awnTex, roughness: 0.6 })));
    awn.position.set(0, 2.55, -2.2);
    awn.rotation.x = -0.25;
    g.add(awn);
    const st = keep(signTexture([{ text: "🐧 PENGUIN SHOP", size: 92, color: "#ffffff" }, { text: "SPAWN EGGS · BALLOONS", size: 44, color: "#bfe6ff" }], "#1d3557", 1024, 256, "#9ad8ff"));
    const sign = new THREE.Mesh(keep(new THREE.PlaneGeometry(3.8, 0.95)), keep(new THREE.MeshStandardMaterial({ map: st, emissive: 0xffffff, emissiveMap: st, emissiveIntensity: 0.25 })));
    sign.position.set(0, 3.0, -1.62);
    sign.rotation.y = Math.PI;
    g.add(sign);
    // Eggs on the counter, one per colour, each in a little straw nest. A real
    // egg's shape (wider at the bottom, a point at the top) and speckles, not
    // a stretched ball (Kai, Dec 20: the eggs "look wrong").
    const eggProfile: THREE.Vector2[] = [];
    for (let i = 0; i <= 16; i++) {
      const th = (i / 16) * Math.PI;
      const r = Math.sin(th) * 0.13 * (1 + 0.14 * Math.cos(th));
      eggProfile.push(new THREE.Vector2(Math.max(0.0001, r), -Math.cos(th) * 0.175 + 0.175));
    }
    const eggGeo = keep(new THREE.LatheGeometry(eggProfile, 18));
    const nestGeo = keep(new THREE.TorusGeometry(0.13, 0.055, 6, 14).rotateX(Math.PI / 2));
    const straw = keep(new THREE.MeshStandardMaterial({ color: 0xc9a25a, roughness: 1 }));
    straw.userData.noSnow = true;
    const speckle = (base: string, dot: string, seed: number) => {
      const c = document.createElement("canvas");
      c.width = 128;
      c.height = 64;
      const x = c.getContext("2d")!;
      x.fillStyle = base;
      x.fillRect(0, 0, 128, 64);
      let k = seed * 9301 + 49297;
      const rnd = () => ((k = (k * 9301 + 49297) % 233280) / 233280);
      x.fillStyle = dot;
      for (let i = 0; i < 70; i++) {
        x.globalAlpha = 0.35 + rnd() * 0.5;
        x.beginPath();
        x.arc(rnd() * 128, rnd() * 64, 0.6 + rnd() * 1.8, 0, Math.PI * 2);
        x.fill();
      }
      x.globalAlpha = 1;
      const t = keep(new THREE.CanvasTexture(c));
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const EGGS: [string, string][] = [["#9fcff2", "#2f6f9e"], ["#d2b8f0", "#6a3fa0"], ["#f6c08e", "#a8521c"], ["#ecdccb", "#b0182a"], ["#d9c2a0", "#5a3a1c"]];
    EGGS.forEach(([base, dot], i) => {
      const x0 = -1.2 + i * 0.6;
      const nest = new THREE.Mesh(nestGeo, straw);
      nest.position.set(x0, 1.03, -1.9);
      g.add(nest);
      const egg = new THREE.Mesh(eggGeo, keep(new THREE.MeshStandardMaterial({ map: speckle(base, dot, i + 1), roughness: 0.55 })));
      egg.position.set(x0, 1.02, -1.9);
      egg.rotation.set((i % 2 ? 1 : -1) * 0.12, i * 1.3, (i % 3 - 1) * 0.1);
      egg.castShadow = true;
      g.add(egg);
    });
    // A big penguin statue on the roof ridge.
    const peng = new THREE.Group();
    peng.position.set(0, 4.0, 0);
    peng.rotation.y = Math.PI;
    const body = new THREE.Mesh(keep(new THREE.SphereGeometry(0.6, 16, 12).scale(1, 1.35, 0.95)), navy);
    body.position.y = 0.75;
    peng.add(body);
    const belly = new THREE.Mesh(keep(new THREE.SphereGeometry(0.5, 16, 12).scale(0.9, 1.2, 0.7)), white);
    belly.position.set(0, 0.68, 0.22);
    peng.add(belly);
    const head = new THREE.Mesh(keep(new THREE.SphereGeometry(0.42, 16, 12)), navy);
    head.position.y = 1.65;
    peng.add(head);
    const beak = new THREE.Mesh(keep(new THREE.ConeGeometry(0.12, 0.3, 8).rotateX(Math.PI / 2)), orange);
    beak.position.set(0, 1.6, 0.45);
    peng.add(beak);
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(keep(new THREE.SphereGeometry(0.07, 8, 6)), white);
      eye.position.set(s * 0.16, 1.75, 0.36);
      peng.add(eye);
    }
    g.add(peng);
    o.boxes.push({ minX: x - 2.3, maxX: x + 2.3, minZ: z - 1.6, maxZ: z + 1.6, base: 0, height: 2.8 });
    o.boxes.push({ minX: x - 1.8, maxX: x + 1.8, minZ: z - 2.25, maxZ: z - 1.55, base: 0, height: 1.0 });
  }

  // ---- A floating 🛍️ tag over every shop, so you can tell it is open.
  const tagTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const x = c.getContext("2d")!;
    x.fillStyle = "rgba(255,255,255,0.92)";
    x.beginPath();
    x.arc(64, 64, 58, 0, Math.PI * 2);
    x.fill();
    x.strokeStyle = "#ffc93c";
    x.lineWidth = 8;
    x.stroke();
    x.font = "72px serif";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText("🛍️", 64, 70);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return keep(t);
  })();
  const tagMat = keep(new THREE.SpriteMaterial({ map: tagTex, depthWrite: false }));
  // Over the Penguin Shop the tag floats above the roof penguin, clear of the sign.
  const tagY = (s: ShopDef) => s.at.y + (s.id === "penguins" ? 6.7 : s.id === "concessions" ? 2.9 : 3.4);
  const tags = o.shops.map((s) => {
    const t = new THREE.Sprite(tagMat);
    t.scale.setScalar(0.9);
    t.position.set(s.at.x, tagY(s), s.at.z);
    group.add(t);
    return t;
  });

  // ---- Balloons tied to you.
  const balloons: Array<{ mesh: THREE.Mesh; line: THREE.Line; ph: number; p: THREE.Vector3 }> = [];
  const balloonGeo = keep(new THREE.SphereGeometry(0.32, 16, 12).scale(1, 1.2, 1));
  const lineMat = keep(new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }));
  const addBalloon = (color: number) => {
    if (balloons.length >= 3) {
      const old = balloons.shift()!;
      old.mesh.removeFromParent();
      old.line.removeFromParent();
      (old.mesh.material as THREE.Material).dispose();
      old.line.geometry.dispose();
    }
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.25, metalness: 0.1, emissive: color, emissiveIntensity: 0.15 });
    mat.userData.noSnow = true;
    const mesh = new THREE.Mesh(balloonGeo, mat);
    const geo = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
    const line = new THREE.Line(geo, lineMat);
    line.frustumCulled = false;
    group.add(mesh, line);
    balloons.push({ mesh, line, ph: Math.random() * 6, p: new THREE.Vector3(NaN, 0, 0) });
  };

  // ---- Popcorn: a striped bucket you carry in your left hand until it is gone.
  const popcorn = (() => {
    const g = new THREE.Group();
    const stripes = document.createElement("canvas");
    stripes.width = 128;
    stripes.height = 32;
    const x = stripes.getContext("2d")!;
    for (let i = 0; i < 8; i++) {
      x.fillStyle = i % 2 ? "#ffffff" : "#d61f2c";
      x.fillRect(i * 16, 0, 16, 32);
    }
    const st = keep(new THREE.CanvasTexture(stripes));
    st.colorSpace = THREE.SRGBColorSpace;
    const bucket = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.17, 0.12, 0.32, 16, 1, true)), keep(new THREE.MeshStandardMaterial({ map: st, roughness: 0.6, side: THREE.DoubleSide })));
    g.add(bucket);
    const corn = keep(new THREE.MeshStandardMaterial({ color: 0xffe08a, roughness: 0.9, emissive: 0x3a2a08 }));
    const kernel = keep(new THREE.IcosahedronGeometry(0.06, 0));
    for (let i = 0; i < 14; i++) {
      const k = new THREE.Mesh(kernel, corn);
      const a = (i / 14) * Math.PI * 2 * 2.3;
      const r = (i % 3) * 0.055;
      k.position.set(Math.cos(a) * r, 0.17 + (i % 4) * 0.03, Math.sin(a) * r);
      g.add(k);
    }
    g.visible = false;
    group.add(g);
    return g;
  })();
  let popcornT = 0;

  let speedT = 0;
  let jumpT = 0;
  let t = 0;
  const hand = new THREE.Vector3();
  const want = new THREE.Vector3();

  return {
    group,
    shops: o.shops,
    near(p) {
      for (const s of o.shops) if (Math.hypot(p.x - s.at.x, p.z - s.at.z) < s.reach && Math.abs(p.y - s.at.y) < 2.5) return s;
      return null;
    },
    use(item) {
      const e = item.effect;
      if (e.kind === "speed") speedT = Math.max(speedT, 0) + e.secs;
      else if (e.kind === "jump") jumpT = Math.max(jumpT, 0) + e.secs;
      else if (e.kind === "balloon") addBalloon(e.color);
      else if (e.kind === "popcorn") popcornT = Math.max(popcornT, 0) + e.secs;
    },
    popcorn: () => Math.max(0, Math.ceil(popcornT)),
    speedMul: () => (speedT > 0 ? 1.4 : 1),
    jumpMul: () => (jumpT > 0 ? 1.45 : 1),
    boosts: () => ({ speed: Math.max(0, Math.ceil(speedT)), jump: Math.max(0, Math.ceil(jumpT)) }),
    update(dt, me, yaw) {
      t += dt;
      speedT = Math.max(0, speedT - dt);
      jumpT = Math.max(0, jumpT - dt);
      popcornT = Math.max(0, popcornT - dt);
      // The bucket rides in your left hand and slowly empties.
      popcorn.visible = popcornT > 0;
      if (popcorn.visible) {
        popcorn.position.set(me.x - Math.cos(yaw) * 0.42 + Math.sin(yaw) * 0.12, me.y + 0.95, me.z + Math.sin(yaw) * 0.42 + Math.cos(yaw) * 0.12);
        popcorn.rotation.y = yaw;
        const full = Math.min(1, popcornT / 120);
        for (let i = 1; i < popcorn.children.length; i++) popcorn.children[i].visible = i <= Math.ceil(full * (popcorn.children.length - 1));
      }
      tags.forEach((g, i) => {
        const s = o.shops[i];
        const d = Math.hypot(me.x - s.at.x, me.z - s.at.z);
        g.visible = d < 90;
        // Follow `at`: the hot dog carts (hotDogs.ts) walk.
        g.position.set(s.at.x, tagY(s) + Math.sin(t * 2 + i) * 0.12, s.at.z);
      });
      // Balloons trail from your right hand and drift a little behind you.
      hand.set(me.x + Math.cos(yaw) * 0.35, me.y + 1.0, me.z - Math.sin(yaw) * 0.35);
      balloons.forEach((b, i) => {
        const spread = (i - (balloons.length - 1) / 2) * 0.55;
        want.set(
          hand.x + Math.cos(yaw) * spread - Math.sin(yaw) * 0.5 + Math.sin(t * 1.3 + b.ph) * 0.12,
          hand.y + 1.9 + i * 0.12 + Math.sin(t * 1.7 + b.ph) * 0.08,
          hand.z - Math.sin(yaw) * spread - Math.cos(yaw) * 0.5 + Math.cos(t * 1.1 + b.ph) * 0.12,
        );
        if (Number.isNaN(b.p.x) || b.p.distanceToSquared(want) > 400) b.p.copy(want);
        else b.p.lerp(want, Math.min(1, dt * 5));
        b.mesh.position.copy(b.p);
        const a = b.line.geometry.attributes.position as THREE.BufferAttribute;
        a.setXYZ(0, hand.x, hand.y, hand.z);
        a.setXYZ(1, b.p.x, b.p.y - 0.38, b.p.z);
        a.needsUpdate = true;
      });
    },
    dispose() {
      balloons.forEach((b) => {
        (b.mesh.material as THREE.Material).dispose();
        b.line.geometry.dispose();
      });
      trash.forEach((x) => x.dispose());
      group.removeFromParent();
    },
  };
}
