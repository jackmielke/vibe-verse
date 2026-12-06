/**
 * The CN Tower, Toronto's, standing on the north side of Vibe City.
 *
 * The tallest thing on the plate, and still under the 165 m ceiling the
 * airliners route over (`CITY_TOWERS` in src/city/airport/airspace.ts), so
 * Vibe Air never has to know it is here. Scaled to about 0.29 of the real one,
 * with its proportions kept: the Y of three tapering concrete legs round a
 * hexagonal core, the main pod about 62 % of the way up, the SkyPod at 81 %
 * and the antenna to the tip.
 *
 * What you can do:
 *
 *  - ride a glass elevator up the outside of the core, in the notch between
 *    two legs, the way the real ones run. Two cars, one waiting at each end.
 *  - stand on the Glass Floor in the main pod, with the street 100 m straight
 *    down through it.
 *  - gear up for the EdgeWalk: out onto the open ledge round the pod's roof,
 *    no railing, clipped to the red overhead rail by a tether you can see.
 *    You cannot fall: the harness is an invisible wall at the ledge's lip.
 *  - take the SkyPod lift on up the core to the little pod near the top.
 *  - look through the binoculars in both pods.
 *
 * At night the shaft washes slowly through colours, the way the real one's
 * LEDs do, and the beacons on the antenna blink red.
 */
import * as THREE from "three";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { buildBinoculars } from "./empireState";
import { canvas, discFloor, Elevator, merge, ringWall, signTexture, solid, tex, type Station, type Viewer } from "./common";

export interface CnTower {
  group: THREE.Group;
  stations: Station[];
  viewers: Array<Viewer & { station: Station }>;
  /** The two cars up the outside of the core. */
  elevators: Elevator[];
  /** The lift from the main pod on up to the SkyPod. */
  sky: Elevator;
  floorY: number;
  edgeY: number;
  skyY: number;
  topY: number;
  /** Where to land somebody arriving by link: the plaza in front of the doors. */
  spawn: THREE.Vector3;
  spawnYaw: number;
  /** The middle of the Glass Floor. */
  glassSpot: THREE.Vector3;
  /** The EdgeWalk stations call this to move the player; index.ts sets it. */
  onGo: ((to: THREE.Vector3, edge: boolean) => void) | null;
  indoors(p: THREE.Vector3): boolean;
  /** Out on the ledge, clipped in. */
  onEdge(p: THREE.Vector3): boolean;
  update(dt: number, now: number, player: THREE.Vector3, free: boolean): void;
  setNight(night: boolean): void;
  roofs: THREE.Material[];
  dispose(): void;
}

/** The Glass Floor and the main observation level. */
const FLOOR = 100;
/** Top of the window band, the pod's ceiling inside. */
const CEIL = 104.6;
/** The EdgeWalk ledge, on the roof of the pod. */
const EDGE = 108.2;
const SKY = 131;
const SKY_CEIL = 134.6;
const MAST0 = 138;
const TIP = 162;
/** Pod radius at the floor; the window band leans out from here. */
const POD_R = 15.6;
/** The ledge, from the cap's foot out to the lip. */
const LEDGE_IN = 14.4;
const LEDGE_OUT = 16.9;
const RAIL_R = 15.8;
const RAIL_Y = EDGE + 3.4;
const SKY_R = 8.4;
/** Main cars: radius of the car's centre at the bottom and at the pod. */
const CAR_R0 = 5.7;
const CAR_R1 = 4.5;
const SKY_CAR_R = 4.4;
const CORE_R0 = 4.2;
const CORE_R1 = 3.0;
const UPPER_CORE_R = 2.5;

export function buildCnTower(opts: { boxes: WorldBox[]; cx: number; cz: number; lowDetail: boolean; faceAngle: number; lookAt: number[] }): CnTower {
  const { boxes, cx, cz } = opts;
  const seg = opts.lowDetail ? 36 : 64;
  const group = new THREE.Group();
  group.name = "cn-tower";
  group.position.set(cx, 0, cz);
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);
  const at = (a: number, r: number, y: number) => new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  const W = (v: THREE.Vector3) => v.clone().add(new THREE.Vector3(cx, 0, cz));

  const concrete = keep(new THREE.MeshStandardMaterial({ color: "#d8d4cc", roughness: 0.82, metalness: 0.05, emissive: "#000000", emissiveIntensity: 0.45 }));
  const podMat = keep(new THREE.MeshStandardMaterial({ color: "#e4e1db", roughness: 0.6, metalness: 0.2, emissive: "#fff2d8", emissiveIntensity: 0 }));
  const darkBand = keep(new THREE.MeshStandardMaterial({ color: "#2b3540", roughness: 0.2, metalness: 0.6, emissive: "#ffd9a0", emissiveIntensity: 0 }));
  const steel = keep(new THREE.MeshStandardMaterial({ color: "#8f98a2", roughness: 0.5, metalness: 0.6 }));
  const red = keep(new THREE.MeshStandardMaterial({ color: "#d0312d", roughness: 0.45, metalness: 0.3 }));
  const glass = keep(
    new THREE.MeshStandardMaterial({ color: "#9fd4ec", transparent: true, opacity: 0.24, roughness: 0.05, metalness: 0.3, side: THREE.DoubleSide, depthWrite: false }),
  );
  const deckMat = keep(new THREE.MeshStandardMaterial({ color: "#bfc3c7", roughness: 0.85 }));
  const ceilMat = keep(new THREE.MeshStandardMaterial({ color: "#efe9df", roughness: 0.9, side: THREE.DoubleSide, emissive: "#fff4e0", emissiveIntensity: 0.15 }));

  // Which way things face. A notch between two legs looks at the plaza; that
  // is where the doors and the first car are.
  const carA = [opts.faceAngle, opts.faceAngle + (2 * Math.PI) / 3];
  const skyA = opts.faceAngle - (2 * Math.PI) / 3;
  const legA = [1, 3, 5].map((k) => opts.faceAngle + (k * Math.PI) / 3);
  const edgeA = legA[0];
  const glassA = legA[1];

  // ---- The core ------------------------------------------------------------
  {
    const parts: THREE.BufferGeometry[] = [];
    const lower = new THREE.CylinderGeometry(CORE_R1, CORE_R0, FLOOR - 4, 6);
    lower.rotateY(opts.faceAngle);
    lower.translate(0, (FLOOR - 4) / 2, 0);
    // Through the pod, and on up to the SkyPod and the mast's foot.
    const upper = new THREE.CylinderGeometry(UPPER_CORE_R * 0.92, CORE_R1, MAST0 - (FLOOR - 4), 6);
    upper.rotateY(opts.faceAngle);
    upper.translate(0, (FLOOR - 4 + MAST0) / 2, 0);
    parts.push(lower, upper);
    const m = new THREE.Mesh(keep(merge(parts)), concrete);
    m.castShadow = true;
    group.add(m);
    solid(boxes, cx, cz, CORE_R0 * 1.55, CORE_R0 * 1.55, 0, 40);
    solid(boxes, cx, cz, CORE_R1 * 1.6, CORE_R1 * 1.6, 40, FLOOR + 6);
    solid(boxes, cx, cz, UPPER_CORE_R * 1.7, UPPER_CORE_R * 1.7, FLOOR + 6, MAST0);
  }

  // ---- The three legs --------------------------------------------------------
  // Each a slab that runs out from the core, wide at the ground and tapering
  // in a curve until it melts into the core just under the pod.
  {
    const profile: Array<[y: number, rOut: number, thick: number]> = [
      [0, 13.2, 3.4],
      [12, 10.4, 3.1],
      [30, 7.8, 2.7],
      [52, 5.9, 2.3],
      [74, 4.5, 2.0],
      [92, CORE_R1 + 0.2, 1.7],
    ];
    const coreAt = (y: number) => THREE.MathUtils.lerp(CORE_R0, CORE_R1, y / (FLOOR - 4)) * 0.8;
    const parts: THREE.BufferGeometry[] = [];
    for (const a of legA) {
      const c = Math.cos(a);
      const s = Math.sin(a);
      for (let i = 0; i < profile.length - 1; i++) {
        const [y0, ro0, t0] = profile[i];
        const [y1, ro1, t1] = profile[i + 1];
        const g = new THREE.BoxGeometry(1, 1, 1);
        const pos = g.attributes.position as THREE.BufferAttribute;
        for (let k = 0; k < pos.count; k++) {
          const f = pos.getY(k) + 0.5;
          const y = THREE.MathUtils.lerp(y0, y1, f);
          const rIn = coreAt(y);
          const rOut = THREE.MathUtils.lerp(ro0, ro1, f);
          const r = THREE.MathUtils.lerp(rIn, rOut, pos.getX(k) + 0.5);
          const t = pos.getZ(k) * THREE.MathUtils.lerp(t0, t1, f);
          pos.setXYZ(k, c * r - s * t, y, s * r + c * t);
        }
        g.computeVertexNormals();
        parts.push(g);
      }
      // Collision: a row of posts along the leg, as high as the leg is there.
      for (let r = 5; r <= 12.5; r += 1.5) {
        solid(boxes, cx + c * r, cz + s * r, 2.4, 2.4, 0, r > 10 ? 8 : 30);
      }
    }
    const m = new THREE.Mesh(keep(merge(parts)), concrete);
    m.castShadow = true;
    group.add(m);
  }

  // ---- The main pod --------------------------------------------------------------
  {
    // Underside: a flared skirt from the core out to the floor's rim. It is
    // open close to the core so the cars can come up through it.
    const under = new THREE.LatheGeometry(
      [new THREE.Vector2(5.9, FLOOR - 7), new THREE.Vector2(9.5, FLOOR - 4.6), new THREE.Vector2(13.2, FLOOR - 2.2), new THREE.Vector2(POD_R + 0.2, FLOOR - 0.5), new THREE.Vector2(POD_R + 0.2, FLOOR)],
      seg,
    );
    const um = new THREE.Mesh(keep(under), podMat);
    um.castShadow = true;
    group.add(um);
    // Upper body: from the top of the windows to the ledge, with the
    // restaurant's dark band of glass round it.
    const body = new THREE.LatheGeometry(
      [new THREE.Vector2(POD_R + 1.0, CEIL), new THREE.Vector2(POD_R + 1.3, CEIL + 0.4), new THREE.Vector2(POD_R + 1.3, EDGE - 0.4), new THREE.Vector2(LEDGE_OUT, EDGE - 0.2), new THREE.Vector2(LEDGE_OUT, EDGE)],
      seg,
    );
    const bm = new THREE.Mesh(keep(body), podMat);
    bm.castShadow = true;
    group.add(bm);
    const band = new THREE.CylinderGeometry(POD_R + 1.34, POD_R + 1.34, 1.5, seg, 1, true);
    band.translate(0, CEIL + 1.9, 0);
    const bandMesh = new THREE.Mesh(keep(band), darkBand);
    group.add(bandMesh);
    // The cap above the ledge, rising to the core.
    const cap = new THREE.LatheGeometry(
      [new THREE.Vector2(LEDGE_OUT, EDGE + 0.01), new THREE.Vector2(LEDGE_IN, EDGE + 0.01), new THREE.Vector2(LEDGE_IN - 0.2, EDGE + 1.2), new THREE.Vector2(9, EDGE + 3.2), new THREE.Vector2(UPPER_CORE_R + 0.6, EDGE + 4.6)],
      seg,
    );
    const cm = new THREE.Mesh(keep(cap), podMat);
    cm.castShadow = true;
    group.add(cm);
    // Collision: the floor, the glass, the ledge, the cap's edge as an inner
    // wall, and the harness at the lip.
    discFloor(boxes, cx, cz, POD_R, FLOOR, 14);
    ringWall(boxes, cx, cz, POD_R, FLOOR, CEIL, 36, 0.4);
    discFloor(boxes, cx, cz, LEDGE_OUT, EDGE, 16, 0.4);
    ringWall(boxes, cx, cz, LEDGE_IN - 0.2, EDGE, EDGE + 4, 32, 0.4);
    ringWall(boxes, cx, cz, LEDGE_OUT + 0.35, EDGE, EDGE + 3, 40, 0.3);
  }

  // Floors inside: an opaque ring and the Glass Floor. RingGeometry's angles
  // turn the other way once it is laid flat, hence the minus signs.
  const GLASS_IN = 8.6;
  const GLASS_SPAN = 0.5;
  {
    const inner = new THREE.RingGeometry(CORE_R1 * 0.8, GLASS_IN, seg, 1);
    const outer = new THREE.RingGeometry(GLASS_IN, POD_R, seg, 1, -glassA + GLASS_SPAN, Math.PI * 2 - 2 * GLASS_SPAN);
    for (const g of [inner, outer]) {
      g.rotateX(-Math.PI / 2);
      g.translate(0, FLOOR + 0.02, 0);
    }
    const m = new THREE.Mesh(keep(merge([inner, outer])), deckMat);
    m.receiveShadow = true;
    group.add(m);
    const gf = new THREE.RingGeometry(GLASS_IN, POD_R, 16, 1, -glassA - GLASS_SPAN, 2 * GLASS_SPAN);
    gf.rotateX(-Math.PI / 2);
    gf.translate(0, FLOOR + 0.03, 0);
    const glassFloor = keep(
      new THREE.MeshStandardMaterial({ color: "#bfe6ff", transparent: true, opacity: 0.18, roughness: 0.02, metalness: 0.1, depthWrite: false }),
    );
    group.add(new THREE.Mesh(keep(gf), glassFloor));
    // The steel grid the panes sit in, so the glass reads as glass.
    const grid: THREE.BufferGeometry[] = [];
    for (let k = 0; k <= 4; k++) {
      const a = glassA - GLASS_SPAN + (k / 4) * 2 * GLASS_SPAN;
      const p0 = at(a, GLASS_IN, FLOOR + 0.04);
      const p1 = at(a, POD_R, FLOOR + 0.04);
      const g = new THREE.BoxGeometry(p0.distanceTo(p1), 0.06, 0.12);
      g.rotateY(-a);
      g.translate((p0.x + p1.x) / 2, p0.y, (p0.z + p1.z) / 2);
      grid.push(g);
    }
    for (const r of [GLASS_IN, 10.9, 13.2]) {
      const t = new THREE.TorusGeometry(r, 0.06, 4, 24, 2 * GLASS_SPAN);
      t.rotateX(Math.PI / 2);
      t.rotateY(-(glassA - GLASS_SPAN));
      t.translate(0, FLOOR + 0.04, 0);
      grid.push(t);
    }
    group.add(new THREE.Mesh(keep(merge(grid)), steel));
    // A plaque at the glass's edge.
    const pTex = keep(
      signTexture(
        [
          { text: "GLASS FLOOR", size: 110, color: "#ffffff" },
          { text: "100 M · IT HOLDS. STEP ON.", size: 52, color: "#ffb3ad", font: "600" },
        ],
        "#7a1714",
        1024,
        280,
      ),
    );
    const plaque = new THREE.Mesh(keep(new THREE.PlaneGeometry(2.6, 0.7)), keep(new THREE.MeshBasicMaterial({ map: pTex })));
    const pp = at(glassA, GLASS_IN - 0.35, FLOOR + 0.06);
    plaque.position.copy(pp);
    // Laid flat, the text's top toward the glass, for somebody walking out to it.
    plaque.rotation.set(-Math.PI / 2, 0, Math.atan2(-Math.cos(glassA), -Math.sin(glassA)));
    group.add(plaque);

    // The ceiling inside, so the room is a room from within.
    const ceil = new THREE.RingGeometry(CORE_R1 * 0.8, POD_R + 1.0, seg, 1);
    ceil.rotateX(Math.PI / 2);
    ceil.translate(0, CEIL, 0);
    group.add(new THREE.Mesh(keep(ceil), ceilMat));
  }
  // The window band, leaning out toward the top the way the real one does.
  {
    const panes = new THREE.CylinderGeometry(POD_R + 1.0, POD_R, CEIL - FLOOR, seg, 1, true);
    panes.translate(0, (FLOOR + CEIL) / 2, 0);
    group.add(new THREE.Mesh(keep(panes), glass));
    const mull: THREE.BufferGeometry[] = [];
    const N = opts.lowDetail ? 24 : 40;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      mull.push(beamBetween(at(a, POD_R, FLOOR), at(a, POD_R + 1.0, CEIL), 0.07));
    }
    const rail = new THREE.TorusGeometry(POD_R - 0.25, 0.06, 4, seg);
    rail.rotateX(Math.PI / 2);
    rail.translate(0, FLOOR + 1.05, 0);
    mull.push(rail);
    group.add(new THREE.Mesh(keep(merge(mull)), steel));
  }

  // ---- The EdgeWalk ------------------------------------------------------------------
  // The ledge's grating, the red rail overhead on its arms, and a tether that
  // runs from the rail to whoever is out there.
  {
    const ledge = new THREE.RingGeometry(LEDGE_IN - 0.2, LEDGE_OUT, seg, 1);
    ledge.rotateX(-Math.PI / 2);
    ledge.translate(0, EDGE + 0.02, 0);
    const lm = new THREE.Mesh(keep(ledge), deckMat);
    lm.receiveShadow = true;
    group.add(lm);
    // A red line painted at the lip.
    const lip = new THREE.TorusGeometry(LEDGE_OUT - 0.12, 0.08, 4, seg);
    lip.rotateX(Math.PI / 2);
    lip.translate(0, EDGE + 0.04, 0);
    const parts: THREE.BufferGeometry[] = [lip];
    const rail = new THREE.TorusGeometry(RAIL_R, 0.16, 6, seg);
    rail.rotateX(Math.PI / 2);
    rail.translate(0, RAIL_Y, 0);
    parts.push(rail);
    const arms = opts.lowDetail ? 10 : 16;
    for (let k = 0; k < arms; k++) {
      const a = (k / arms) * Math.PI * 2;
      parts.push(beamBetween(at(a, LEDGE_IN - 0.4, EDGE + 0.8), at(a, LEDGE_IN - 0.4, RAIL_Y + 0.5), 0.1));
      parts.push(beamBetween(at(a, LEDGE_IN - 0.4, RAIL_Y + 0.5), at(a, RAIL_R, RAIL_Y), 0.08));
    }
    group.add(new THREE.Mesh(keep(merge(parts)), red));
  }
  const tetherGeo = keep(new THREE.BufferGeometry());
  tetherGeo.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 3));
  const tether = new THREE.Line(tetherGeo, keep(new THREE.LineBasicMaterial({ color: "#ff5a3c" })));
  tether.visible = false;
  tether.frustumCulled = false;
  group.add(tether);
  const clip = new THREE.Mesh(keep(new THREE.SphereGeometry(0.22, 8, 6)), red);
  clip.visible = false;
  group.add(clip);

  // ---- The SkyPod and the mast ---------------------------------------------------------
  {
    const under = new THREE.LatheGeometry(
      [new THREE.Vector2(UPPER_CORE_R + 0.2, SKY - 4.6), new THREE.Vector2(5.4, SKY - 2.6), new THREE.Vector2(SKY_R, SKY - 0.5), new THREE.Vector2(SKY_R + 0.1, SKY)],
      seg,
    );
    const top = new THREE.LatheGeometry(
      [new THREE.Vector2(SKY_R + 0.7, SKY_CEIL), new THREE.Vector2(SKY_R + 0.8, SKY_CEIL + 1.2), new THREE.Vector2(6.2, SKY_CEIL + 2.4), new THREE.Vector2(2.2, MAST0)],
      seg,
    );
    const m = new THREE.Mesh(keep(merge([under, top])), podMat);
    m.castShadow = true;
    group.add(m);
    const panes = new THREE.CylinderGeometry(SKY_R + 0.7, SKY_R, SKY_CEIL - SKY, seg, 1, true);
    panes.translate(0, (SKY + SKY_CEIL) / 2, 0);
    group.add(new THREE.Mesh(keep(panes), glass));
    const floor = new THREE.RingGeometry(UPPER_CORE_R * 0.8, SKY_R, seg, 1);
    floor.rotateX(-Math.PI / 2);
    floor.translate(0, SKY + 0.02, 0);
    group.add(new THREE.Mesh(keep(floor), deckMat));
    const ceil = new THREE.RingGeometry(UPPER_CORE_R * 0.8, SKY_R + 0.7, seg, 1);
    ceil.rotateX(Math.PI / 2);
    ceil.translate(0, SKY_CEIL, 0);
    group.add(new THREE.Mesh(keep(ceil), ceilMat));
    discFloor(boxes, cx, cz, SKY_R, SKY, 10);
    ringWall(boxes, cx, cz, SKY_R, SKY, SKY_CEIL, 28, 0.4);
    // Ceiling of the SkyPod, so nobody jumps up into the roof.
    discFloor(boxes, cx, cz, SKY_R, SKY_CEIL + 0.4, 8, 0.4);

    // The mast: a tapered shaft in three steps, with its beacons.
    const mast: THREE.BufferGeometry[] = [];
    const steps: Array<[number, number, number, number]> = [
      [MAST0, 147, 1.5, 1.1],
      [147, 155, 0.9, 0.6],
      [155, TIP, 0.45, 0.12],
    ];
    for (const [y0, y1, r0, r1] of steps) {
      const g = new THREE.CylinderGeometry(r1, r0, y1 - y0, 10);
      g.translate(0, (y0 + y1) / 2, 0);
      mast.push(g);
    }
    const mm = new THREE.Mesh(keep(merge(mast)), keep(new THREE.MeshStandardMaterial({ color: "#c9ccd0", roughness: 0.5, metalness: 0.5 })));
    mm.castShadow = true;
    group.add(mm);
  }
  const beaconMat = keep(new THREE.MeshBasicMaterial({ color: "#ff2a1a", toneMapped: false }));
  for (const y of [147.2, 155.2, TIP + 0.15]) {
    const b = new THREE.Mesh(keep(new THREE.SphereGeometry(y > 160 ? 0.35 : 0.45, 8, 6)), beaconMat);
    b.position.set(0, y, 0);
    b.userData.alwaysDraw = true;
    group.add(b);
  }

  // ---- The plaza and the sign ---------------------------------------------------------------
  {
    const { c, x } = canvas(1024);
    x.fillStyle = "#bdb7ad";
    x.fillRect(0, 0, 1024, 1024);
    x.strokeStyle = "#9d968a";
    x.lineWidth = 5;
    for (let k = 0; k < 18; k++) {
      x.beginPath();
      x.moveTo(0, k * 60);
      x.lineTo(1024, k * 60);
      x.moveTo(k * 60, 0);
      x.lineTo(k * 60, 1024);
      x.stroke();
    }
    const t = keep(tex(c, false));
    const m = keep(new THREE.MeshStandardMaterial({ map: t, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }));
    const g = new THREE.CircleGeometry(14, seg);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0.03, 0);
    const disc = new THREE.Mesh(keep(g), m);
    disc.receiveShadow = true;
    group.add(disc);
  }
  {
    const sTex = keep(
      signTexture(
        [
          { text: "CN TOWER", size: 130, color: "#ffffff" },
          { text: "GLASS FLOOR · EDGEWALK · SKYPOD", size: 48, color: "#ffb3ad", font: "600" },
        ],
        "#a3201c",
        1280,
        300,
        "#ffffff",
      ),
    );
    const sign = new THREE.Mesh(keep(new THREE.PlaneGeometry(6, 1.4)), keep(new THREE.MeshBasicMaterial({ map: sTex, side: THREE.DoubleSide })));
    const a = opts.faceAngle;
    const p = at(a, 11.5, 0).add(at(a + Math.PI / 2, 3.6, 0));
    sign.position.set(p.x, 2.6, p.z);
    sign.rotation.y = -a + Math.PI / 2;
    group.add(sign);
    const post = new THREE.BoxGeometry(0.16, 1.9, 0.16);
    post.translate(p.x, 0.95, p.z);
    group.add(new THREE.Mesh(keep(post), steel));
  }

  // ---- Elevators ------------------------------------------------------------------------------
  const carMesh = (frameMat: THREE.Material) => {
    const car = new THREE.Group();
    const floorG = new THREE.BoxGeometry(2.4, 0.18, 2.4);
    floorG.translate(0, -0.09, 0);
    const roofG = new THREE.BoxGeometry(2.4, 0.22, 2.4);
    roofG.translate(0, 2.9, 0);
    const posts: THREE.BufferGeometry[] = [floorG, roofG];
    for (const [px, pz] of [
      [1.15, 1.15],
      [-1.15, 1.15],
      [1.15, -1.15],
      [-1.15, -1.15],
    ]) {
      const p = new THREE.BoxGeometry(0.12, 2.9, 0.12);
      p.translate(px, 1.45, pz);
      posts.push(p);
    }
    car.add(new THREE.Mesh(keep(merge(posts)), frameMat));
    const walls = new THREE.BoxGeometry(2.36, 2.8, 2.36);
    walls.translate(0, 1.45, 0);
    car.add(new THREE.Mesh(keep(walls), glass));
    return car;
  };
  const origin = new THREE.Vector3(cx, 0, cz);
  const elevators: Elevator[] = [];
  carA.forEach((a, i) => {
    const car = carMesh(steel);
    car.rotation.y = -a;
    group.add(car);
    elevators.push(
      new Elevator({
        id: `cntower-${i}`,
        car,
        path: [at(a, CAR_R0, 0.05), at(a, CAR_R1, FLOOR + 0.05)],
        origin,
        exits: [W(at(a, 9.2, 0.05)), W(at(a, 7.6, FLOOR + 0.05))],
        startAtTop: i === 1,
        speed: 13,
      }),
    );
  });
  // Rails up the core for the two cars.
  {
    const rails: THREE.BufferGeometry[] = [];
    for (const a of carA) {
      for (const t of [-1, 1]) {
        const side = at(a + Math.PI / 2, 1.3 * t, 0);
        rails.push(beamBetween(at(a, CAR_R0 - 1.2, 0).add(side), at(a, CAR_R1 - 1.2, FLOOR - 6).add(side), 0.09));
      }
    }
    group.add(new THREE.Mesh(keep(merge(rails)), steel));
  }
  const skyCar = carMesh(red);
  skyCar.rotation.y = -skyA;
  group.add(skyCar);
  const sky = new Elevator({
    id: "cntower-sky",
    car: skyCar,
    path: [at(skyA, SKY_CAR_R, FLOOR + 0.05), at(skyA, SKY_CAR_R, SKY + 0.05)],
    origin,
    exits: [W(at(skyA, 7.8, FLOOR + 0.05)), W(at(skyA, 6.6, SKY + 0.05))],
    speed: 8,
  });
  // A glass tube for the SkyPod lift, from the cap to the SkyPod's floor.
  {
    const p = at(skyA, SKY_CAR_R, 0);
    const tube = new THREE.CylinderGeometry(1.85, 1.85, SKY - 3 - (EDGE + 1.5), 16, 1, true);
    tube.translate(p.x, (SKY - 3 + EDGE + 1.5) / 2, p.z);
    group.add(new THREE.Mesh(keep(tube), glass));
    const ribs: THREE.BufferGeometry[] = [];
    for (let y = EDGE + 2; y < SKY - 3; y += 4) {
      const r = new THREE.TorusGeometry(1.85, 0.06, 4, 16);
      r.rotateX(Math.PI / 2);
      r.translate(p.x, y, p.z);
      ribs.push(r);
    }
    group.add(new THREE.Mesh(keep(merge(ribs)), steel));
  }

  // ---- Stations ------------------------------------------------------------------------------
  const stations: Station[] = [];
  const out: CnTower = {
    group,
    stations,
    viewers: [],
    elevators,
    sky,
    floorY: FLOOR,
    edgeY: EDGE,
    skyY: SKY,
    topY: TIP,
    spawn: W(at(opts.faceAngle, 16, 0.2)),
    // Looking back at the tower: the chase camera's yaw puts it behind you.
    spawnYaw: Math.atan2(Math.cos(opts.faceAngle), Math.sin(opts.faceAngle)),
    glassSpot: W(at(glassA, 12, FLOOR + 0.05)),
    onGo: null,
    indoors: (p) => {
      const r = Math.hypot(p.x - cx, p.z - cz);
      return (p.y > FLOOR - 0.5 && p.y < CEIL - 0.3 && r < POD_R + 0.5) || (p.y > SKY - 0.5 && p.y < SKY_CEIL && r < SKY_R + 0.5);
    },
    onEdge: (p) => {
      const r = Math.hypot(p.x - cx, p.z - cz);
      return Math.abs(p.y - EDGE) < 1.2 && r > LEDGE_IN - 0.6 && r < LEDGE_OUT + 1;
    },
    update: () => {},
    setNight: () => {},
    roofs: [deckMat],
    dispose() {
      trash.forEach((t) => t.dispose());
    },
  };
  const inside = W(at(edgeA, POD_R - 1.4, FLOOR + 0.05));
  const ledge = W(at(edgeA, (LEDGE_IN + LEDGE_OUT) / 2, EDGE + 0.05));
  stations.push(
    {
      id: "cntower-edge-out",
      label: "Gear up for the EdgeWalk",
      emoji: "🧗",
      pos: inside.clone(),
      radius: 1.8,
      height: 2.5,
      act: () => out.onGo?.(ledge.clone(), true),
    },
    {
      id: "cntower-edge-in",
      label: "Unclip and step back inside",
      emoji: "🪝",
      pos: ledge.clone(),
      radius: 1.8,
      height: 2.5,
      act: () => out.onGo?.(inside.clone(), false),
    },
  );
  // A door frame in the glass where you go out, so the spot reads.
  {
    const d = at(edgeA, POD_R + 0.1, 0);
    const frame = new THREE.BoxGeometry(0.2, 3.4, 2.6);
    frame.rotateY(-edgeA);
    frame.translate(d.x, FLOOR + 1.7, d.z);
    group.add(new THREE.Mesh(keep(frame), red));
  }

  // Binoculars: two in the main pod, one in the SkyPod.
  const scopeMat = keep(new THREE.MeshStandardMaterial({ color: "#c62a24", metalness: 0.5, roughness: 0.35 }));
  opts.lookAt.forEach((a, i) => {
    const high = i >= 2;
    const r = high ? SKY_R - 0.9 : POD_R - 0.9;
    const y = high ? SKY : FLOOR;
    const s = buildBinoculars(scopeMat, trash);
    const p = at(a, r, y);
    s.position.copy(p);
    s.rotation.y = Math.atan2(Math.cos(a), Math.sin(a));
    group.add(s);
    const station: Station = {
      id: `cntower-scope-${i}`,
      label: "Look through the binoculars",
      emoji: "🔭",
      pos: new THREE.Vector3(cx + p.x, y, cz + p.z),
      radius: 1.3,
      act: () => {},
    };
    out.viewers.push({ eye: W(at(a, (high ? SKY_R : POD_R) + 1.2, y + 1.6)), yaw: Math.atan2(-Math.cos(a), -Math.sin(a)), station });
    stations.push(station);
  });

  // ---- Night and the tether ----------------------------------------------------------------------
  let night = false;
  let blinkT = 0;
  const hue = new THREE.Color();
  const railPt = new THREE.Vector3();
  out.update = (dt, now, player, free) => {
    if (night) {
      // A slow wash through the colours, about a minute round.
      hue.setHSL(((now / 1000) * 0.016) % 1, 0.85, 0.5);
      concrete.emissive.copy(hue);
    }
    blinkT += dt;
    beaconMat.color.set(Math.sin(blinkT * 3.2) > 0.2 ? "#ff2a1a" : "#3a0806");
    const on = free && out.onEdge(player);
    tether.visible = clip.visible = on;
    if (on) {
      const a = Math.atan2(player.z - cz, player.x - cx);
      railPt.set(Math.cos(a) * RAIL_R, RAIL_Y, Math.sin(a) * RAIL_R);
      const pos = tetherGeo.attributes.position as THREE.BufferAttribute;
      pos.setXYZ(0, railPt.x, railPt.y, railPt.z);
      pos.setXYZ(1, player.x - cx, player.y + 1.15, player.z - cz);
      pos.needsUpdate = true;
      clip.position.copy(railPt);
    }
  };
  out.setNight = (n) => {
    night = n;
    if (!n) concrete.emissive.set("#000000");
    podMat.emissiveIntensity = n ? 0.12 : 0;
    darkBand.emissiveIntensity = n ? 0.9 : 0;
    ceilMat.emissiveIntensity = n ? 0.5 : 0.15;
  };
  return out;
}

/** A round member between two points. */
function beamBetween(a: THREE.Vector3, b: THREE.Vector3, r: number) {
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r, r, len, 5);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  g.applyQuaternion(q);
  const m = a.clone().add(b).multiplyScalar(0.5);
  g.translate(m.x, m.y, m.z);
  return g;
}
