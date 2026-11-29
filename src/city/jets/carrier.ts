/**
 * The VVS Daybreak: the Vibe Angels' carrier, moored off the south-east shore.
 *
 * An original ship, not any real carrier: a grey hull with a pointed bow, a
 * flat deck 280 m long, an island on the starboard side with a mast and a
 * radar, and deck markings for two lanes. The Diamond launches from and
 * lands on the west lane (`CARRIER.lane`); the player's jets sit on the
 * other one. Collision is the deck as boxes standing on the sea floor, so
 * people walk on it and jets that fly into the hull hit it.
 */
import * as THREE from "three";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { signTexture } from "../landmarks/common";
import { CARRIER } from "./show";

export interface CarrierBuild {
  /** A good place to stand: near the stern, by the tender. */
  landing: THREE.Vector3;
}

export function buildCarrier(
  group: THREE.Group,
  boxes: WorldBox[],
  keep: <T extends { dispose(): void }>(t: T) => T,
): CarrierBuild {
  const { x: cx, bow, stern, half, top } = CARRIER;
  const hullMat = keep(new THREE.MeshStandardMaterial({ color: 0x5e6670, roughness: 0.8, metalness: 0.15 }));
  const redMat = keep(new THREE.MeshStandardMaterial({ color: 0x8a2a24, roughness: 0.85 }));
  const deckMat = keep(new THREE.MeshStandardMaterial({ color: 0x3a3f47, roughness: 0.95 }));
  const paint = keep(new THREE.MeshBasicMaterial({ color: 0xf2f0e8 }));
  const yellow = keep(new THREE.MeshBasicMaterial({ color: 0xf3c13a }));
  const islandMat = keep(new THREE.MeshStandardMaterial({ color: 0x6b737d, roughness: 0.7, metalness: 0.2 }));
  const glass = keep(new THREE.MeshStandardMaterial({ color: 0x15223a, roughness: 0.2, metalness: 0.5 }));

  // Plan shapes, in (x, z): a hull that narrows to a point, a deck that
  // overhangs it.
  const hullPlan: Array<[number, number]> = [
    [cx - 17, stern],
    [cx - 19, 650],
    [cx - 14, 560],
    [cx, bow - 18],
    [cx + 14, 560],
    [cx + 19, 650],
    [cx + 17, stern],
  ];
  const deckPlan: Array<[number, number]> = [
    [cx - half, stern],
    [cx - half, 565],
    [cx - 14, bow],
    [cx + 14, bow],
    [cx + half, 565],
    [cx + half, stern],
  ];
  const prism = (plan: Array<[number, number]>, y0: number, y1: number) => {
    const shape = new THREE.Shape(plan.map(([x, z]) => new THREE.Vector2(x, z)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false });
    g.rotateX(Math.PI / 2);
    g.translate(0, y1, 0);
    return keep(g);
  };
  const hull = new THREE.Mesh(prism(hullPlan, 2.5, top - 1), hullMat);
  const boot = new THREE.Mesh(prism(hullPlan, -3, 2.5), redMat);
  const deck = new THREE.Mesh(prism(deckPlan, top - 1, top), deckMat);
  deck.receiveShadow = true;
  hull.castShadow = true;
  group.add(hull, boot, deck);

  // Collision: the deck, as boxes from the sea floor up.
  boxes.push({ minX: cx - half, maxX: cx + half, minZ: 565, maxZ: stern, base: -4, height: top });
  boxes.push({ minX: cx - 16, maxX: cx + 16, minZ: bow + 2, maxZ: 565, base: -4, height: top });

  // Markings: a dashed centre line per lane, edge lines, a yellow landing box.
  {
    const marks: THREE.BufferGeometry[] = [];
    const golds: THREE.BufferGeometry[] = [];
    const quad = (list: THREE.BufferGeometry[], x: number, z: number, w: number, d: number) => {
      const g = new THREE.PlaneGeometry(w, d);
      g.rotateX(-Math.PI / 2);
      g.translate(x, top + 0.03, z);
      list.push(g);
    };
    for (const lane of [CARRIER.lane, CARRIER.playerLane]) for (let z = bow + 30; z < stern - 10; z += 14) quad(marks, lane, z, 0.6, 7);
    quad(marks, cx - half + 0.8, 685, 0.5, 225);
    quad(marks, cx + half - 0.8, 685, 0.5, 225);
    // Landing area: the yellow box round the Diamond's touchdown.
    quad(golds, CARRIER.lane - 7, 740, 0.6, 70);
    quad(golds, CARRIER.lane + 7, 740, 0.6, 70);
    // A big gold V on the bow.
    for (const s of [-1, 1]) {
      const g = new THREE.PlaneGeometry(2.2, 24);
      g.rotateX(-Math.PI / 2);
      g.rotateY(s * 0.42);
      g.translate(cx + s * 5, top + 0.03, bow + 32);
      golds.push(g);
    }
    group.add(new THREE.Mesh(keep(mergeFlat(marks)), paint));
    group.add(new THREE.Mesh(keep(mergeFlat(golds)), yellow));
  }

  // The island, starboard side, aft of midships.
  {
    const ix = cx + half - 5;
    const iz = 670;
    const body = new THREE.Mesh(keep(new THREE.BoxGeometry(7, 14, 34)), islandMat);
    body.position.set(ix, top + 7, iz);
    body.castShadow = true;
    const bridge = new THREE.Mesh(keep(new THREE.BoxGeometry(7.4, 3, 16)), islandMat);
    bridge.position.set(ix, top + 15.5, iz - 4);
    const windows = new THREE.Mesh(keep(new THREE.BoxGeometry(7.6, 1.2, 16.2)), glass);
    windows.position.set(ix, top + 15.8, iz - 4);
    const mast = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.35, 0.5, 14, 8)), islandMat);
    mast.position.set(ix, top + 24, iz - 2);
    const yard = new THREE.Mesh(keep(new THREE.BoxGeometry(0.4, 0.4, 9)), islandMat);
    yard.position.set(ix, top + 27, iz - 2);
    const radar = new THREE.Mesh(keep(new THREE.BoxGeometry(5, 1.4, 0.3)), islandMat);
    radar.position.set(ix, top + 31.5, iz - 2);
    radar.name = "carrier/radar";
    group.add(body, bridge, windows, mast, yard, radar);
    boxes.push({ minX: ix - 3.5, maxX: ix + 3.5, minZ: iz - 17, maxZ: iz + 17, base: top, height: top + 14 });
    // The ship's name on the island, both sides.
    const tex = keep(
      signTexture([{ text: "VVS DAYBREAK", size: 120, color: "#f3c13a" }, { text: "VIBE ANGELS", size: 52, color: "#ffffff", font: "600" }], "#2a3340", 1024, 256),
    );
    const signMat = keep(new THREE.MeshBasicMaterial({ map: tex }));
    const signGeo = keep(new THREE.PlaneGeometry(22, 5.5));
    for (const s of [-1, 1]) {
      const sign = new THREE.Mesh(signGeo, signMat);
      sign.position.set(ix + s * 3.55, top + 8, iz);
      sign.rotation.y = s * Math.PI / 2;
      group.add(sign);
    }
  }

  return { landing: new THREE.Vector3(cx + 6, top + 0.1, stern - 14) };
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
