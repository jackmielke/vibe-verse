/**
 * The VVS Daybreak: the Vibe Angels' carrier, moored off the south-east shore.
 *
 * An original ship, not any real carrier, drawn the way a real one reads from
 * the air: a haze grey hull that flares out to a flat, dark flight deck, a
 * narrow stepped island on the starboard side with a mast and radar, a hull
 * number on the bow, white edge and landing lines, arresting wires, catapult
 * tracks and elevator outlines. The Diamond lands on and launches from the
 * port lane (`CARRIER.lane`); the player's jets wait on gold rings on the
 * starboard side, aft of the island (drawn in `index.ts`).
 *
 * Collision is the deck as boxes standing on the sea floor, so people walk
 * on it and jets that fly into the hull hit it.
 */
import * as THREE from "three";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { CARRIER } from "./show";

export interface CarrierBuild {
  /** Where the tender drops you: starboard quarter, a short walk from the jets. */
  landing: THREE.Vector3;
  /** Spin the radar. */
  update(dt: number): void;
}

/** White stencil lettering on a transparent canvas, for paint on steel. */
function stencil(text: string, w: number, h: number, size: number, color = "#f2f2ee"): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d");
  if (x) {
    x.clearRect(0, 0, w, h);
    x.fillStyle = color;
    x.font = `900 ${size}px "Arial Black", "Helvetica Neue", Arial, sans-serif`;
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText(text, w / 2, h / 2 + size * 0.04);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function buildCarrier(
  group: THREE.Group,
  boxes: WorldBox[],
  keep: <T extends { dispose(): void }>(t: T) => T,
): CarrierBuild {
  const { x: cx, bow, stern, half, top } = CARRIER;
  const haze = keep(new THREE.MeshStandardMaterial({ color: 0x7a818a, roughness: 0.75, metalness: 0.12 }));
  const hazeDark = keep(new THREE.MeshStandardMaterial({ color: 0x5c636c, roughness: 0.8, metalness: 0.12 }));
  const boot = keep(new THREE.MeshStandardMaterial({ color: 0x1b1e22, roughness: 0.9 }));
  const redMat = keep(new THREE.MeshStandardMaterial({ color: 0x6e2a26, roughness: 0.9 }));
  const deckMat = keep(new THREE.MeshStandardMaterial({ color: 0x33373d, roughness: 0.97 }));
  const white = keep(new THREE.MeshBasicMaterial({ color: 0xeceee8 }));
  const yellow = keep(new THREE.MeshBasicMaterial({ color: 0xe8b82e }));
  const red = keep(new THREE.MeshBasicMaterial({ color: 0xc23a2c }));
  const wire = keep(new THREE.MeshStandardMaterial({ color: 0x1d2025, roughness: 0.5, metalness: 0.6 }));
  const glass = keep(new THREE.MeshStandardMaterial({ color: 0x0f1a2c, roughness: 0.15, metalness: 0.6 }));
  const lampMat = keep(new THREE.MeshBasicMaterial({ color: 0x9fd2ff }));

  // ---- Hull ---------------------------------------------------------------
  // Plans in (x, z). The lower hull is a ship's shape; the upper hull flares
  // out to meet the deck, which overhangs to port aft (the angled deck).
  const lowerPlan: Array<[number, number]> = [
    [cx - 15, stern - 2],
    [cx - 18, 690],
    [cx - 17, 600],
    [cx - 9, 545],
    [cx, bow + 4],
    [cx + 9, 545],
    [cx + 17, 600],
    [cx + 18, 690],
    [cx + 15, stern - 2],
  ];
  const upperPlan: Array<[number, number]> = [
    [cx - half + 2, stern - 1],
    [cx - half + 1, 600],
    [cx - 12, 548],
    [cx, bow + 1],
    [cx + 12, 548],
    [cx + half - 1, 600],
    [cx + half - 1, stern - 1],
  ];
  const deckPlan: Array<[number, number]> = [
    [cx - half - 6, stern],
    [cx - half - 6, 650],
    [cx - half, 610],
    [cx - half, 575],
    [cx - 13, bow],
    [cx + 13, bow],
    [cx + half, 575],
    [cx + half, stern],
  ];
  const prism = (plan: Array<[number, number]>, y0: number, y1: number) => {
    const shape = new THREE.Shape(plan.map(([x, z]) => new THREE.Vector2(x, z)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false });
    g.rotateX(Math.PI / 2);
    g.translate(0, y1, 0);
    return keep(g);
  };
  const below = new THREE.Mesh(prism(lowerPlan, -3, 0.4), redMat);
  const waterline = new THREE.Mesh(prism(lowerPlan, 0.4, 2.0), boot);
  const lower = new THREE.Mesh(prism(lowerPlan, 2.0, 8.5), haze);
  const upper = new THREE.Mesh(prism(upperPlan, 8.5, top - 2.6), haze);
  // The gallery deck under the flight deck's lip: a darker band.
  const lip = new THREE.Mesh(prism(deckPlan, top - 1.2, top - 0.5), hazeDark);
  const deck = new THREE.Mesh(prism(deckPlan, top - 0.5, top), deckMat);
  deck.receiveShadow = true;
  lower.castShadow = true;
  upper.castShadow = true;
  group.add(below, waterline, lower, upper, lip, deck);

  // Along both sides: the dark hangar-bay openings and boat bays under the
  // flare, so the hull reads as a ship and not a wall.
  {
    const bays: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      for (let z = 612; z < stern - 10; z += 23) {
        const big = z > 650 && z < 760 && (z - 612) % 46 === 0;
        const b = new THREE.BoxGeometry(0.3, big ? 3.2 : 1.6, big ? 12 : 5);
        b.translate(cx + side * (half - 0.9), big ? 11 : 12, z);
        bays.push(b);
      }
    }
    // The stern's open quarterdeck.
    const q = new THREE.BoxGeometry(22, 2.6, 0.4);
    q.translate(cx, 6.8, stern - 1.9);
    bays.push(q);
    group.add(new THREE.Mesh(keep(mergeFlat(bays)), boot));
    // A darker sheer strake right under the deck lip.
    const strake = new THREE.Mesh(prism(upperPlan, top - 2.6, top - 1.2), hazeDark);
    group.add(strake);
  }

  // Collision: the deck, as boxes from the sea floor up.
  boxes.push({ minX: cx - half, maxX: cx + half, minZ: 575, maxZ: stern, base: -4, height: top });
  boxes.push({ minX: cx - half - 6, maxX: cx - half, minZ: 650, maxZ: stern, base: -4, height: top });
  boxes.push({ minX: cx - 14, maxX: cx + 14, minZ: bow + 2, maxZ: 575, base: -4, height: top });

  // ---- Deck markings ---------------------------------------------------------
  {
    const whites: THREE.BufferGeometry[] = [];
    const yellows: THREE.BufferGeometry[] = [];
    const reds: THREE.BufferGeometry[] = [];
    const quad = (list: THREE.BufferGeometry[], x: number, z: number, w: number, d: number, rot = 0) => {
      const g = new THREE.PlaneGeometry(w, d);
      g.rotateX(-Math.PI / 2);
      if (rot) g.rotateY(rot);
      g.translate(x, top + 0.03, z);
      list.push(g);
    };
    // Landing area on the port lane: two solid edge lines, a dashed centre,
    // and the red and white foul stripes across the stern.
    const L = CARRIER.lane;
    for (const dx of [-11, 11]) quad(whites, L + dx, 700, 0.5, 196);
    for (let z = 606; z < stern - 6; z += 12) quad(whites, L, z, 0.45, 6);
    for (let i = 0; i < 10; i++) quad(i % 2 ? whites : reds, L - 10 + i * 2.2 + 1.1, stern - 3, 2.2, 1.2);
    // The player's take-off lane: a dashed yellow line to the bow.
    for (let z = bow + 40; z < stern - 6; z += 14) quad(yellows, CARRIER.playerLane, z, 0.4, 7);
    // Catapult tracks up at the bow, each with a yellow shuttle mark.
    for (const x of [cx - 6, cx + 6]) {
      quad(yellows, x, bow + 60, 0.25, 80);
      quad(yellows, x, bow + 96, 2.0, 0.6);
    }
    // Deck edge line all round the aft deck.
    quad(whites, cx + half - 0.6, 690, 0.4, 216);
    quad(whites, cx - half - 5.4, 725, 0.4, 148);
    // Elevator outlines: two on the starboard edge, one on the port.
    const elevator = (x: number, z: number, w: number, d: number) => {
      quad(whites, x - w / 2, z, 0.3, d);
      quad(whites, x + w / 2, z, 0.3, d);
      quad(whites, x, z - d / 2, w, 0.3);
      quad(whites, x, z + d / 2, w, 0.3);
    };
    elevator(cx + half - 7, 625, 13, 18);
    elevator(cx + half - 7, 790, 13, 16);
    elevator(cx - half - 1, 760, 12, 16);
    // The flight line: a white walkway line between the jets and the lane.
    quad(whites, cx + 9.5, 735, 0.3, 66);
    group.add(new THREE.Mesh(keep(mergeFlat(whites)), white));
    group.add(new THREE.Mesh(keep(mergeFlat(yellows)), yellow));
    group.add(new THREE.Mesh(keep(mergeFlat(reds)), red));

    // Four arresting wires across the landing lane, just proud of the deck.
    const wires: THREE.BufferGeometry[] = [];
    for (const z of [728, 740, 752, 764]) {
      const g = new THREE.CylinderGeometry(0.07, 0.07, 22, 5);
      g.rotateZ(Math.PI / 2);
      g.translate(L, top + 0.1, z);
      wires.push(g);
    }
    group.add(new THREE.Mesh(keep(mergeFlat(wires)), wire));

    // Deck edge lights (emissive, never real lights).
    const lamps: THREE.BufferGeometry[] = [];
    for (let z = 590; z <= stern - 4; z += 15) {
      for (const x of [cx + half - 0.3, z > 650 ? cx - half - 5.7 : cx - half + 0.3]) {
        const b = new THREE.BoxGeometry(0.3, 0.15, 0.3);
        b.translate(x, top + 0.08, z);
        lamps.push(b);
      }
    }
    group.add(new THREE.Mesh(keep(mergeFlat(lamps)), lampMat));
  }

  // ---- Paint: the hull number and the name ----------------------------------
  {
    // "77" big on the bow deck, reading from the stern.
    const deckNum = new THREE.Mesh(
      keep(new THREE.PlaneGeometry(16, 10)),
      keep(new THREE.MeshBasicMaterial({ map: keep(stencil("77", 512, 320, 300)), transparent: true, depthWrite: false })),
    );
    deckNum.rotation.x = -Math.PI / 2;
    deckNum.position.set(cx, top + 0.04, bow + 26);
    group.add(deckNum);
    // "77" on both sides of the bow, high up under the flare.
    const sideNum = keep(new THREE.MeshBasicMaterial({ map: keep(stencil("77", 512, 320, 300)), transparent: true, depthWrite: false }));
    const sideGeo = keep(new THREE.PlaneGeometry(8, 5));
    for (const s of [-1, 1]) {
      const m = new THREE.Mesh(sideGeo, sideNum);
      // Just outside the upper hull's flare at z = 565.
      const xAt = 12 + ((half - 1 - 12) * (565 - 548)) / (600 - 548);
      m.position.set(cx + s * (xAt + 0.15), 11.5, 565);
      m.rotation.y = s * (Math.PI / 2 + 0.2);
      group.add(m);
    }
    // The name across the stern.
    const nameMat = keep(new THREE.MeshBasicMaterial({ map: keep(stencil("VVS DAYBREAK", 1024, 128, 96)), transparent: true, depthWrite: false }));
    const name = new THREE.Mesh(keep(new THREE.PlaneGeometry(28, 3.5)), nameMat);
    name.position.set(cx, 11.5, stern - 0.85);
    group.add(name);
  }

  // ---- The island -----------------------------------------------------------
  let radar: THREE.Object3D | null = null;
  {
    const ix = cx + half - 5;
    const iz = 670;
    const parts: Array<[number, number, number, number, number, number]> = [
      // w, h, d, x offset, y base, z offset
      [7, 9, 32, 0, 0, 2],
      [6.2, 4.5, 24, 0, 9, -1],
      [5.2, 3.2, 14, 0, 13.5, -3],
    ];
    const tiers: THREE.BufferGeometry[] = [];
    for (const [w, h, d, ox, y0, oz] of parts) {
      const b = new THREE.BoxGeometry(w, h, d);
      b.translate(ix + ox, top + y0 + h / 2, iz + oz);
      tiers.push(b);
    }
    const body = new THREE.Mesh(keep(mergeFlat(tiers)), haze);
    body.castShadow = true;
    group.add(body);
    // Window bands: the bridge and, above it, flight control (wrapping round).
    const win: THREE.BufferGeometry[] = [];
    const band = (w: number, d: number, y: number, oz: number) => {
      const b = new THREE.BoxGeometry(w + 0.12, 1.1, d + 0.12);
      b.translate(ix, top + y, iz + oz);
      win.push(b);
    };
    band(6.2, 24, 12.2, -1);
    band(5.2, 14, 15.6, -3);
    group.add(new THREE.Mesh(keep(mergeFlat(win)), glass));
    // The island's hull number, both sides.
    const numMat = keep(new THREE.MeshBasicMaterial({ map: keep(stencil("77", 512, 320, 300)), transparent: true, depthWrite: false }));
    const numGeo = keep(new THREE.PlaneGeometry(6, 3.75));
    for (const s of [-1, 1]) {
      const m = new THREE.Mesh(numGeo, numMat);
      m.position.set(ix + s * 3.52, top + 5.2, iz + 6);
      m.rotation.y = s * Math.PI / 2;
      group.add(m);
    }
    // Mast: a tapered post with a yardarm, a radome and a spinning radar.
    const mastParts: THREE.BufferGeometry[] = [];
    const post = new THREE.CylinderGeometry(0.35, 0.7, 12, 8);
    post.translate(ix, top + 16.7 + 6, iz - 4);
    mastParts.push(post);
    const yard = new THREE.BoxGeometry(0.3, 0.3, 8);
    yard.translate(ix, top + 25, iz - 4);
    mastParts.push(yard);
    const deckHouse = new THREE.BoxGeometry(3.4, 1.2, 3.4);
    deckHouse.translate(ix, top + 17.3, iz + 3);
    mastParts.push(deckHouse);
    for (const dz of [-3.5, 3.5]) {
      const whip = new THREE.CylinderGeometry(0.05, 0.05, 5, 4);
      whip.translate(ix, top + 27.5, iz - 4 + dz);
      mastParts.push(whip);
    }
    group.add(new THREE.Mesh(keep(mergeFlat(mastParts)), hazeDark));
    const dome = new THREE.Mesh(keep(new THREE.SphereGeometry(1.1, 14, 10)), keep(new THREE.MeshStandardMaterial({ color: 0xe8e9e6, roughness: 0.6 })));
    dome.position.set(ix, top + 19.2, iz + 3);
    group.add(dome);
    const r = new THREE.Group();
    const bar = new THREE.Mesh(keep(new THREE.BoxGeometry(5.2, 1.3, 0.25)), hazeDark);
    r.add(bar);
    r.position.set(ix, top + 29.6, iz - 4);
    r.name = "carrier/radar";
    group.add(r);
    radar = r;
    boxes.push({ minX: ix - 3.5, maxX: ix + 3.5, minZ: iz - 14, maxZ: iz + 18, base: top, height: top + 17 });
  }

  return {
    landing: new THREE.Vector3(cx + half - 5, top + 0.1, stern - 18),
    update(dt) {
      if (radar) radar.rotation.y += dt * 1.6;
    },
  };
}

function mergeFlat(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  for (const p of parts) {
    const g = p.index ? p.toNonIndexed() : p;
    pos.push(...(g.attributes.position.array as Float32Array));
    nor.push(...(g.attributes.normal.array as Float32Array));
    if (g !== p) g.dispose();
    p.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  return out;
}
