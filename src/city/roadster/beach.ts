/**
 * The stunt beach's scenery: the Volt Loop, the Car Hop kicker and its five
 * parked cars, a runway painted on the sand, and the signs that say where
 * the flying car is (a pylon at the Skyport's corner and a beacon over it
 * that you can see from across the city). Numbers in `layout.ts`, motion in
 * `stunt.ts`.
 *
 * Budget: no lights. The loop is one extruded mesh plus two glowing edge
 * tubes, the parked cars are the street fleet's own model, the runway one
 * mesh.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { solid, signTexture } from "../landmarks/common";
import { buildCityCar } from "../traffic";
import { BEACH_Y, HOP, LOOP, TURNTABLE } from "./layout";

export interface StuntBeach {
  group: THREE.Group;
  boxes: WorldBox[];
  /** The ground the loop and the kicker stand on. */
  loopBase: number;
  hopBase: number;
  /** The tall beacon over the Skyport: hide it while you are in the car. */
  beacon: THREE.Object3D;
  /** Paint the runway on the sand. Call once the city's collision exists. */
  paintRunway(): void;
  dispose(): void;
}

export function buildStuntBeach(floor: (x: number, z: number, y: number) => number): StuntBeach {
  const group = new THREE.Group();
  group.name = "roadster/stunt-beach";
  const boxes: WorldBox[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const carDisposers: Array<() => void> = [];
  const add = (g: THREE.BufferGeometry, m: THREE.Material) => {
    const o = new THREE.Mesh(g, m);
    geos.push(g);
    group.add(o);
    return o;
  };
  // The city's collision does not exist yet while this is built (City makes
  // it later), so the structures stand on the surveyed sand height and only
  // the runway, painted on the first frame, follows the dunes.
  const sand = (x: number, z: number) => {
    const y = floor(x, z, 40);
    return Number.isFinite(y) && y > -2 && y < 6 ? y : BEACH_Y;
  };

  const white = new THREE.MeshStandardMaterial({ color: 0xf1f3f6, roughness: 0.32, metalness: 0.15 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x59616d, roughness: 0.45, metalness: 0.6 });
  const glow = new THREE.MeshBasicMaterial({ color: 0x4de8ff, toneMapped: false });
  mats.push(white, steel, glow);

  // ---- The Volt Loop -------------------------------------------------------
  // The ramp is the outside of a circle, extruded across the lane: its
  // curved face is the deck, climbing from the sand, through vertical, to
  // a lip 18 m up that curls back over the run-in.
  const loopBase = BEACH_Y;
  const R = LOOP.r;
  const lip = Math.PI + 0.16;
  const back = R + 3.2;
  {
    const shape = new THREE.Shape();
    // Shape coordinates: X is metres behind the run-in (towards -z), Y is
    // height above the circle's centre.
    const N = 72;
    shape.moveTo(0, -R - 0.8);
    shape.lineTo(0, -R);
    for (let i = 1; i <= N; i++) {
      const th = (i / N) * lip;
      shape.lineTo(R * Math.sin(th), -R * Math.cos(th));
    }
    const lipX = R * Math.sin(lip), lipY = -R * Math.cos(lip);
    shape.lineTo(lipX - 0.1, lipY + 0.7);
    shape.lineTo(back, R + 0.7);
    shape.lineTo(back, -R - 0.8);
    shape.lineTo(0, -R - 0.8);
    const g = new THREE.ExtrudeGeometry(shape, { depth: LOOP.w, bevelEnabled: false, curveSegments: 1 });
    // Shape X -> world -z, extrude depth -> world +x.
    g.rotateY(Math.PI / 2);
    g.translate(LOOP.x - LOOP.w / 2, loopBase + R, LOOP.z0);
    const m = add(g, white);
    m.castShadow = true;
    m.receiveShadow = true;
    // Glowing rails along both edges of the deck, and a band at the lip.
    for (const side of [-1, 1]) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 48; i++) {
        const th = (i / 48) * lip;
        const r = R - 0.06;
        pts.push(new THREE.Vector3(LOOP.x + side * (LOOP.w / 2 - 0.18), loopBase + R - r * Math.cos(th), LOOP.z0 - r * Math.sin(th)));
      }
      const tube = add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 96, 0.09, 6, false), glow);
      tube.userData.alwaysDraw = true;
    }
    // Suction vents: dark bands across the deck every few degrees.
    const ventGeo = new THREE.BoxGeometry(LOOP.w - 1.4, 0.03, 0.22);
    const vents: THREE.BufferGeometry[] = [];
    for (let i = 1; i < 9; i++) {
      const th = (i / 9) * Math.PI;
      const v = ventGeo.clone();
      v.rotateX(th);
      const r = R - 0.02;
      v.translate(LOOP.x, loopBase + R - r * Math.cos(th), LOOP.z0 - r * Math.sin(th));
      vents.push(v);
    }
    ventGeo.dispose();
    add(mergeGeometries(vents), steel);
    vents.forEach((v) => v.dispose());
    // Steel legs at the back, so it reads as a structure, not a wedge of cheese.
    for (const side of [-1, 1]) {
      for (const dz of [back - 0.6]) {
        const leg = add(new THREE.BoxGeometry(0.5, 2 * R + 1.2, 0.5), steel);
        leg.position.set(LOOP.x + side * (LOOP.w / 2 + 0.3), loopBase + R + 0.1, LOOP.z0 - dz);
      }
      const brace = add(new THREE.BoxGeometry(0.3, 0.3, back), steel);
      brace.position.set(LOOP.x + side * (LOOP.w / 2 + 0.3), loopBase + 2 * R + 0.5, LOOP.z0 - back / 2);
    }
    // Collision: the mass behind the deck. A slow car meets it at z0 - 1.
    solid(boxes, LOOP.x, LOOP.z0 - 1 - (back - 1) / 2, LOOP.w + 1, back - 1, loopBase - 1, loopBase + 2 * R + 1);
    // The name, standing on top facing the run-in.
    const tex = signTexture(
      [
        { text: "VOLT LOOP", size: 104, color: "#ffffff", font: "800" },
        { text: "30+ mph  ·  hang on", size: 44, color: "#7ff0ff" },
      ],
      "#0d1117",
      1024,
      256,
      "#4de8ff",
    );
    texs.push(tex);
    const sm = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: THREE.DoubleSide });
    mats.push(sm);
    const sign = add(new THREE.PlaneGeometry(9, 2.25), sm);
    sign.position.set(LOOP.x, loopBase + 2 * R + 2.6, LOOP.z0 - back + 0.4);
    sign.userData.alwaysDraw = true;
  }

  // ---- The Car Hop -----------------------------------------------------------
  const hopBase = BEACH_Y;
  {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(HOP.len, HOP.h);
    s.lineTo(HOP.len + 0.6, HOP.h);
    s.lineTo(HOP.len + 0.6, -0.5);
    s.lineTo(0, -0.5);
    const g = new THREE.ExtrudeGeometry(s, { depth: HOP.w, bevelEnabled: false });
    g.rotateY(Math.PI / 2);
    g.translate(HOP.x - HOP.w / 2, hopBase, HOP.z);
    const kicker = add(g, white);
    kicker.castShadow = true;
    kicker.receiveShadow = true;
    const strip = add(new THREE.BoxGeometry(HOP.w, 0.06, 0.18), glow);
    strip.position.set(HOP.x, hopBase + HOP.h + 0.03, HOP.z - HOP.len - 0.1);
    // Five parked city cars, broadside across the lane: the same fleet that
    // drives the streets, so they belong here.
    const paints = [
      { body: 0xf4f4f4, accent: 0x222831, trim: 0x111111 },
      { body: 0x9aa3ad, accent: 0x30363d, trim: 0x111111 },
      { body: 0xc8102e, accent: 0x1b1b1b, trim: 0x111111 },
      { body: 0x1c2b4a, accent: 0xd0d4da, trim: 0x111111 },
      { body: 0x2f9e5b, accent: 0xf0f0f0, trim: 0x111111 },
    ];
    HOP.cars.forEach((z, i) => {
      const car = buildCityCar(paints[i % paints.length], i);
      car.group.position.set(HOP.x, hopBase, z);
      car.group.rotation.y = i % 2 ? Math.PI / 2 : -Math.PI / 2;
      group.add(car.group);
      carDisposers.push(car.dispose);
      solid(boxes, HOP.x, z, car.halfLong * 2, 2.0, hopBase - 0.5, hopBase + car.roofY);
    });
    const tex = signTexture([{ text: "CAR HOP", size: 104, color: "#ffffff", font: "800" }, { text: "full speed at the kicker", size: 42, color: "#7ff0ff" }], "#0d1117", 1024, 256, "#4de8ff");
    texs.push(tex);
    const sm = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: THREE.DoubleSide });
    mats.push(sm);
    for (const side of [-1, 1]) {
      const post = add(new THREE.BoxGeometry(0.2, 3.6, 0.2), steel);
      post.position.set(HOP.x + side * 4.6, hopBase + 1.8, HOP.z + 1.5);
    }
    const sign = add(new THREE.PlaneGeometry(7, 1.75), sm);
    sign.position.set(HOP.x, hopBase + 3.9, HOP.z + 1.5);
  }

  // ---- The runway on the sand --------------------------------------------------
  let painted = false;
  const paintRunway = () => {
    if (painted) return;
    painted = true;
    const dashes: THREE.BufferGeometry[] = [];
    for (let z = 66; z > LOOP.z0 + 2; z -= 4) {
      if (z < HOP.z + 2 && z > HOP.cars[HOP.cars.length - 1] - 2) continue;
      for (const side of [-1, 1]) {
        const x = LOOP.x + side * 2.6;
        const g = new THREE.PlaneGeometry(0.22, 2.2);
        g.rotateX(-Math.PI / 2);
        g.translate(x, sand(x, z) + 0.04, z);
        dashes.push(g);
      }
    }
    const lanes = add(mergeGeometries(dashes), glow);
    dashes.forEach((d) => d.dispose());
    lanes.userData.alwaysDraw = true;
  };

  // ---- Finding it: a pylon at the Skyport's corner and a beacon over it ----
  {
    const tex = signTexture(
      [
        { text: "FLYING CAR", size: 100, color: "#ffffff", font: "800" },
        { text: "Volt Skyport  ·  Volt Loop on the beach", size: 38, color: "#7ff0ff" },
      ],
      "#0d1117",
      1024,
      256,
      "#4de8ff",
    );
    texs.push(tex);
    const sm = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: THREE.DoubleSide });
    mats.push(sm);
    const px = 148.5, pz = -67.5;
    const pylon = add(new THREE.BoxGeometry(0.6, 9, 0.6), white);
    pylon.position.set(px, 4.5, pz);
    solid(boxes, px, pz, 0.8, 0.8, 0, 9);
    // One face turned to the corner, printed both sides, so it reads from
    // both streets that meet there.
    const face = add(new THREE.PlaneGeometry(7, 1.75), sm);
    face.position.set(px - 0.25, 7.6, pz + 0.25);
    face.rotation.y = -Math.PI / 4;
    face.userData.alwaysDraw = true;
  }
  // The beacon: a slim column of light over the turntable and a label that
  // stays the same size on screen however far away you are.
  const beacon = new THREE.Group();
  {
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x4de8ff,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    mats.push(beamMat);
    const bg = new THREE.CylinderGeometry(0.7, 0.7, 140, 12, 1, true);
    bg.translate(0, 70 + 6.6, 0);
    const beam = new THREE.Mesh(bg, beamMat);
    geos.push(bg);
    beam.userData.alwaysDraw = true;
    beacon.add(beam);
    const lt = signTexture([{ text: "FLYING CAR", size: 120, color: "#ffffff", font: "800" }], "rgba(10,16,24,0.82)", 768, 160, "#4de8ff");
    texs.push(lt);
    const lm = new THREE.SpriteMaterial({ map: lt, toneMapped: false, sizeAttenuation: false, depthWrite: false });
    mats.push(lm);
    const label = new THREE.Sprite(lm);
    label.scale.set(0.16, 0.033, 1);
    label.position.set(0, 36, 0);
    label.renderOrder = 2;
    beacon.add(label);
    beacon.position.set(TURNTABLE.x, 0, TURNTABLE.z);
    group.add(beacon);
  }

  return {
    group,
    boxes,
    loopBase,
    hopBase,
    beacon,
    paintRunway,
    dispose() {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((t) => t.dispose());
      carDisposers.forEach((d) => d());
    },
  };
}
