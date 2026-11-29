/**
 * The Vibe Angels: a stunt jet squadron for Vibe City.
 *
 * Two things live here.
 *
 *  - **The Diamond**: four blue and gold jets flying their show over the city
 *    all day (a loop over the surf, a barrel roll over the towers), drawn from
 *    `show.ts` as a pure function of the wall clock, so everyone sees the same
 *    pass at the same moment.
 *  - **Angel Field**: an airstrip on a pier off the south shore, at the end of
 *    the street at x = 20, with two more jets parked on it. Walk up to one,
 *    press E (or the button), and it is yours: it lines up, rolls, and you
 *    pull it off the deck over the bay. `flight.ts` is how it flies.
 *
 * The player is locked to the jet the way Cape Vibe locks a rider to the
 * ship: `update` returns where their feet go, City puts them there, and
 * `cameraShot` takes the camera. Nothing here adds a light (Glitch Guard
 * budgets those) or a shader of its own: the jets are one geometry and one
 * `MeshStandardMaterial`, the smoke is one instanced `MeshBasicMaterial`.
 */
import * as THREE from "three";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { solid, signTexture } from "../landmarks/common";
import { buildGearGeometry, buildJetGeometry, GOLD } from "./model";
import { createSmoke } from "./smoke";
import { CARRIER, DIAMOND, LAP, showClock, showCycle, showLength, squadronAt, type SquadronPose } from "./show";
import { buildCarrier } from "./carrier";
import {
  bankOf,
  CRUISE,
  GEAR,
  idleInput,
  parked,
  stepJet,
  type FlightWorld,
  type JetInput,
  type JetState,
  type Runway,
} from "./flight";

export type { JetInput } from "./flight";

export interface JetUi {
  /** Standing by a parked jet. */
  near: boolean;
  flying: boolean;
  rolling: boolean;
  /** Knots, for the HUD. */
  speed: number;
  /** Feet above the sea. */
  alt: number;
  smoke: boolean;
  burner: boolean;
  /** Standing by a tender: where it goes. */
  tender: "carrier" | "field" | null;
  /** The Diamond is up. */
  showOn: boolean;
}

export type JetEvent =
  | { type: "board" }
  | { type: "liftoff" }
  | { type: "touchdown" }
  | { type: "crash"; x: number; y: number; z: number; wet: boolean }
  | { type: "exit"; airborne: boolean }
  | { type: "show"; on: boolean };

export interface AngelJets {
  group: THREE.Group;
  boxes: WorldBox[];
  /** The shore end of Angel Field, for "take me to the jets". */
  entrance: THREE.Vector3;
  /** Feet position while flying (City locks the player there), else null. */
  update(dt: number, ctx: { player: THREE.Vector3; camera: THREE.Camera; input: JetInput }): THREE.Vector3 | null;
  /** The tender's other end, if `player` is standing by one. */
  tender(player: THREE.Vector3): THREE.Vector3 | null;
  /** The carrier's deck, for "take me to the carrier". */
  carrier: THREE.Vector3;
  /** E: board the nearest parked jet, or get out of the one you are in. */
  act(player: THREE.Vector3): boolean;
  toggleSmoke(): void;
  flying(): boolean;
  ui(player: THREE.Vector3): JetUi;
  cameraShot(): { eye: THREE.Vector3; look: THREE.Vector3; fov: number; up: THREE.Vector3 } | null;
  events(): JetEvent[];
  /** Where to put someone who just got out, and how they are moving. */
  exitPoint(): { pos: THREE.Vector3; vel: THREE.Vector3 } | null;
  dev: {
    state(): unknown;
    /** Board without walking there. */
    board(): void;
    /** Put the flying jet somewhere, pointing along `yaw` at `speed`. */
    place(x: number, y: number, z: number, yaw: number, speed?: number): void;
    /** Pin the show clock (seconds) for photographs; null to follow the wall clock. */
    showAt(t: number | null): void;
    show(i: number): { pos: number[]; fwd: number[]; up: number[]; phase: string };
    /** Show length, cycle and where in it we are, in seconds. */
    schedule(): { length: number; cycle: number; clock: number };
    /** Start an airshow now, on this device only. */
    airshow(): void;
  };
  dispose(): void;
}

export interface JetOptions {
  lowDetail?: boolean;
  muted: () => boolean;
  /** Ground, building tops and the sea surface under (x, z), below y. */
  floor: (x: number, z: number, y: number) => number;
  blocked: (x: number, z: number, y: number) => boolean;
  wet: (x: number, z: number) => boolean;
  /** Start with an airshow (`?airshow`), on this device only. */
  airshowNow?: boolean;
}

/** Angel Field, in world coordinates. The street it hangs off is x = 20. */
const FIELD = {
  x: 20,
  /** Where the plate ends and the walkway starts. */
  shore: 171,
  /** The runway proper. */
  minZ: 200,
  maxZ: 440,
  half: 18,
  top: 1.8,
};

const Y_UP = new THREE.Vector3(0, 1, 0);

export function buildAngelJets(opts: JetOptions): AngelJets {
  const group = new THREE.Group();
  group.name = "city/vibe-angels";
  const boxes: WorldBox[] = [];
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);
  const events: JetEvent[] = [];

  // ---- Angel Field ---------------------------------------------------------
  const { x: fx, top } = FIELD;
  const runway: Runway = { minX: fx - FIELD.half, maxX: fx + FIELD.half, minZ: FIELD.minZ, maxZ: FIELD.maxZ, top };
  const asphalt = keep(new THREE.MeshStandardMaterial({ color: 0x33373e, roughness: 0.92 }));
  const concrete = keep(new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.9 }));
  const paintMat = keep(new THREE.MeshBasicMaterial({ color: 0xf4f1e6 }));
  const goldMat = keep(new THREE.MeshStandardMaterial({ color: GOLD, emissive: GOLD, emissiveIntensity: 0.6, roughness: 0.5 }));
  const blueMat = keep(new THREE.MeshStandardMaterial({ color: 0x1a3d9c, roughness: 0.6 }));

  // Walkway: steps up off the end of the street, then a deck to the runway.
  const stepRun = 12;
  const steps = Math.ceil(top / 0.15);
  for (let i = 1; i <= steps; i++) {
    const z0 = FIELD.shore + ((i - 1) * stepRun) / steps;
    const y = (top * i) / steps;
    boxes.push({ minX: fx - 6, maxX: fx + 6, minZ: z0, maxZ: FIELD.shore + stepRun + 0.01, base: y - 1.2, height: y });
  }
  const walkStart = FIELD.shore + stepRun;
  solid(boxes, fx, (walkStart + FIELD.minZ) / 2, 12, FIELD.minZ - walkStart + 0.2, top - 1.2, top);
  solid(boxes, fx, (FIELD.minZ + FIELD.maxZ) / 2, FIELD.half * 2, FIELD.maxZ - FIELD.minZ, top - 1.2, top);

  const slabs: THREE.BufferGeometry[] = [];
  {
    // The ramp as one sloped slab.
    const ramp = new THREE.BoxGeometry(12, 0.5, Math.hypot(stepRun, top));
    ramp.rotateX(-Math.atan2(top, stepRun));
    ramp.translate(fx, top / 2 - 0.25, FIELD.shore + stepRun / 2);
    slabs.push(ramp);
    const walk = new THREE.BoxGeometry(12, 1.4, FIELD.minZ - walkStart);
    walk.translate(fx, top - 0.7, (walkStart + FIELD.minZ) / 2);
    slabs.push(walk);
  }
  const deckMesh = new THREE.Mesh(keep(mergeSimple(slabs)), concrete);
  deckMesh.receiveShadow = true;
  group.add(deckMesh);
  const runwayGeo = keep(new THREE.BoxGeometry(FIELD.half * 2, 2.4, FIELD.maxZ - FIELD.minZ));
  runwayGeo.translate(fx, top - 1.2, (FIELD.minZ + FIELD.maxZ) / 2);
  const runwayMesh = new THREE.Mesh(runwayGeo, asphalt);
  runwayMesh.receiveShadow = true;
  group.add(runwayMesh);

  // Pilings, down into the bay.
  {
    const legs: THREE.BufferGeometry[] = [];
    for (let z = FIELD.minZ + 10; z < FIELD.maxZ; z += 24) {
      for (const x of [fx - FIELD.half + 2, fx + FIELD.half - 2]) {
        const c = new THREE.CylinderGeometry(0.7, 0.7, 8, 8);
        c.translate(x, top - 1.2 - 4, z);
        legs.push(c);
      }
    }
    const m = new THREE.Mesh(keep(mergeSimple(legs)), concrete);
    group.add(m);
  }

  // Markings: centre dashes, threshold bars at both ends, edge lines.
  {
    const marks: THREE.BufferGeometry[] = [];
    const quad = (cx: number, cz: number, w: number, d: number) => {
      const g = new THREE.PlaneGeometry(w, d);
      g.rotateX(-Math.PI / 2);
      g.translate(cx, top + 0.03, cz);
      marks.push(g);
    };
    for (let z = FIELD.minZ + 36; z < FIELD.maxZ - 30; z += 16) quad(fx, z, 0.8, 8);
    for (const zEnd of [FIELD.minZ + 22, FIELD.maxZ - 8]) {
      for (let i = -5; i <= 5; i++) if (i !== 0) quad(fx + i * 2.6, zEnd, 1.2, 9);
    }
    quad(fx - FIELD.half + 0.8, (FIELD.minZ + FIELD.maxZ) / 2, 0.5, FIELD.maxZ - FIELD.minZ - 4);
    quad(fx + FIELD.half - 0.8, (FIELD.minZ + FIELD.maxZ) / 2, 0.5, FIELD.maxZ - FIELD.minZ - 4);
    group.add(new THREE.Mesh(keep(mergeSimple(marks)), paintMat));
    // Gold runway-edge lights (emissive, never a real light).
    const lamps: THREE.BufferGeometry[] = [];
    for (let z = FIELD.minZ + 4; z <= FIELD.maxZ; z += 12) {
      for (const x of [fx - FIELD.half + 0.3, fx + FIELD.half - 0.3]) {
        const b = new THREE.BoxGeometry(0.35, 0.25, 0.35);
        b.translate(x, top + 0.12, z);
        lamps.push(b);
      }
    }
    group.add(new THREE.Mesh(keep(mergeSimple(lamps)), goldMat));
  }

  // The sign gantry over the walkway.
  {
    const gz = walkStart + 3;
    const posts: THREE.BufferGeometry[] = [];
    for (const x of [fx - 6.4, fx + 6.4]) {
      const p = new THREE.BoxGeometry(0.5, 7.5, 0.5);
      p.translate(x, top + 3.75, gz);
      posts.push(p);
    }
    const beamG = new THREE.BoxGeometry(13.4, 0.5, 0.5);
    beamG.translate(fx, top + 7.4, gz);
    posts.push(beamG);
    group.add(new THREE.Mesh(keep(mergeSimple(posts)), blueMat));
    const tex = keep(
      signTexture(
        [
          { text: "ANGEL FIELD", size: 104, color: "#f3c13a" },
          { text: "HOME OF THE VIBE ANGELS", size: 44, color: "#ffffff", font: "600" },
        ],
        "#1a3d9c",
        1024,
        256,
        "#f3c13a",
      ),
    );
    const signMat = keep(new THREE.MeshBasicMaterial({ map: tex }));
    const sign = new THREE.Mesh(keep(new THREE.PlaneGeometry(12, 3)), signMat);
    sign.position.set(fx, top + 5.6, gz + 0.3);
    sign.rotation.y = Math.PI;
    group.add(sign);
    // And the same from the runway side: a second plane, its own mesh.
    const back = new THREE.Mesh(sign.geometry, signMat);
    back.position.set(fx, top + 5.6, gz - 0.3);
    group.add(back);
  }

  // A windsock, because every airfield has one.
  {
    const pole = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.08, 0.1, 6, 6)), concrete);
    pole.position.set(fx + FIELD.half - 2, top + 3, FIELD.minZ + 6);
    group.add(pole);
    const sock = new THREE.Mesh(keep(new THREE.ConeGeometry(0.45, 2.4, 10, 1, true)), keep(new THREE.MeshStandardMaterial({ color: 0xff7a1a, side: THREE.DoubleSide })));
    sock.rotation.z = Math.PI / 2;
    sock.position.set(fx + FIELD.half - 2 + 1.2, top + 5.8, FIELD.minZ + 6);
    group.add(sock);
  }

  // ---- The carrier -----------------------------------------------------------
  const carrier = buildCarrier(group, boxes, keep);
  const deckRunway: Runway = { minX: CARRIER.x - CARRIER.half, maxX: CARRIER.x + CARRIER.half, minZ: CARRIER.bow + 45, maxZ: CARRIER.stern, top: CARRIER.top };
  const fieldTender = new THREE.Vector3(fx + FIELD.half - 3, top + 0.05, FIELD.minZ + 10);
  // The tender itself: a little launch tied up at each end.
  {
    const hullG = keep(new THREE.BoxGeometry(3, 1.2, 8));
    const cabG = keep(new THREE.BoxGeometry(2.4, 1.4, 3));
    const white = keep(new THREE.MeshStandardMaterial({ color: 0xeef1f4, roughness: 0.6 }));
    for (const [x, z] of [[fx + FIELD.half + 3, FIELD.minZ + 10], [CARRIER.x + CARRIER.half + 3, CARRIER.stern - 14]]) {
      const hullM = new THREE.Mesh(hullG, blueMat);
      hullM.position.set(x, 0.4, z);
      const cab = new THREE.Mesh(cabG, white);
      cab.position.set(x, 1.6, z - 0.8);
      group.add(hullM, cab);
    }
  }

  // ---- The jets ------------------------------------------------------------
  const jetGeo = keep(buildJetGeometry());
  const gearGeo = keep(buildGearGeometry());
  const jetMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.32 }));
  const flameMat = keep(
    new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  const flameGeo = keep(new THREE.ConeGeometry(0.32, 3.2, 10, 1, true));
  flameGeo.rotateX(-Math.PI / 2);
  flameGeo.translate(0, 0, -1.6);

  const makeJet = (withFlame: boolean) => {
    const root = new THREE.Group();
    const body = new THREE.Mesh(jetGeo, jetMat);
    body.castShadow = true;
    // The squadron is a set piece, not a speck: never culled as "tiny".
    body.userData.alwaysDraw = true;
    root.add(body);
    const gear = new THREE.Mesh(gearGeo, jetMat);
    gear.castShadow = true;
    root.add(gear);
    const flames: THREE.Mesh[] = [];
    if (withFlame) {
      for (const x of [0.38, -0.38]) {
        const f = new THREE.Mesh(flameGeo, flameMat);
        f.position.set(x, -0.05, -7.6);
        f.visible = false;
        root.add(f);
        flames.push(f);
      }
    }
    group.add(root);
    return { root, gear, flames };
  };

  // Parking: two angled along Angel Field's west edge, near the shore end,
  // and two at the carrier's stern. Each knows where it lines up to take off
  // and where a pilot who bent it wakes up.
  const fieldHome = new THREE.Vector3(fx - 6, top + 0.05, FIELD.minZ + 4);
  const fieldLine = { x: fx, z: FIELD.minZ + 8, yaw: 0 };
  const deckLine = { x: CARRIER.playerLane, z: 768, yaw: Math.PI };
  const slots = [
    { x: fx - FIELD.half + 6, z: FIELD.minZ + 18, yaw: 0.75, top, line: fieldLine, home: fieldHome },
    { x: fx - FIELD.half + 6, z: FIELD.minZ + 38, yaw: 0.75, top, line: fieldLine, home: fieldHome },
    { x: CARRIER.x + 14, z: CARRIER.stern - 9, yaw: Math.PI - 0.5, top: CARRIER.top, line: deckLine, home: carrier.landing },
    { x: CARRIER.x - 15, z: CARRIER.stern - 9, yaw: Math.PI + 0.5, top: CARRIER.top, line: deckLine, home: carrier.landing },
  ];
  const parkedJets = slots.map(() => makeJet(true));
  const placeParked = (i: number) => {
    const s = slots[i];
    const j = parkedJets[i];
    j.root.position.set(s.x, s.top + GEAR, s.z);
    j.root.quaternion.setFromAxisAngle(Y_UP, s.yaw);
    j.root.visible = true;
    j.gear.visible = true;
    j.flames.forEach((f) => (f.visible = false));
  };
  slots.forEach((_, i) => placeParked(i));

  const diamond = DIAMOND.map(() => makeJet(false));

  // ---- Smoke -----------------------------------------------------------------
  const smoke = createSmoke(opts.lowDetail ? 900 : 1800, opts.lowDetail ? 6 : 9);
  group.add(smoke.mesh);
  trash.push(smoke);
  const STRIDE = opts.lowDetail ? 4 : 2.4;
  const lastPuff = DIAMOND.map(() => new THREE.Vector3(Infinity, 0, 0));
  const tail = new THREE.Vector3();

  // ---- The flown jet ----------------------------------------------------------
  let flyingSlot = -1;
  let state: JetState | null = null;
  let smokeOn = true;
  let crashCool = 0;
  const playerPuff = new THREE.Vector3(Infinity, 0, 0);
  const world: FlightWorld = {
    floor: (x, z, y) => {
      return Math.max(0, opts.floor(x, z, y));
    },
    blocked: opts.blocked,
    wet: opts.wet,
    runways: [runway, deckRunway],
  };
  const lineUp = (slot: number): JetState => {
    const s = slots[slot];
    return parked(s.line.x, s.line.z, s.top, s.line.yaw);
  };
  let lastInput: JetInput = idleInput();

  // Chase camera, smoothed.
  const camEye = new THREE.Vector3();
  const camUp = new THREE.Vector3(0, 1, 0);
  const camLook = new THREE.Vector3();
  let camFov = 62;
  let camFresh = true;
  const shot = { eye: new THREE.Vector3(), look: new THREE.Vector3(), fov: 62, up: new THREE.Vector3(0, 1, 0) };

  // ---- Engine noise -------------------------------------------------------------
  let ac: AudioContext | null = null;
  let roarGain: GainNode | null = null;
  let roarFilter: BiquadFilterNode | null = null;
  let whine: OscillatorNode | null = null;
  let whineGain: GainNode | null = null;
  const startAudio = () => {
    if (ac) return;
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ac = new Ctx();
      const len = ac.sampleRate * 2;
      const buf = ac.createBuffer(1, len, ac.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        // Brown noise: a rumble, not a hiss.
        last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
        d[i] = last * 3.5;
      }
      const src = ac.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      roarFilter = ac.createBiquadFilter();
      roarFilter.type = "lowpass";
      roarFilter.frequency.value = 500;
      roarGain = ac.createGain();
      roarGain.gain.value = 0;
      src.connect(roarFilter).connect(roarGain).connect(ac.destination);
      src.start();
      whine = ac.createOscillator();
      whine.type = "sawtooth";
      whine.frequency.value = 700;
      const wf = ac.createBiquadFilter();
      wf.type = "bandpass";
      wf.frequency.value = 1400;
      wf.Q.value = 4;
      whineGain = ac.createGain();
      whineGain.gain.value = 0;
      whine.connect(wf).connect(whineGain).connect(ac.destination);
      whine.start();
    } catch {
      ac = null;
    }
  };
  const updateAudio = (dt: number) => {
    if (!ac || !roarGain || !roarFilter || !whine || !whineGain) return;
    const on = !!state && !opts.muted();
    const sp = state ? state.speed : 0;
    const burn = on && lastInput.burner > 0.5 ? 1 : 0;
    const k = Math.min(1, dt * 4);
    const g = on ? 0.16 + 0.1 * burn + Math.min(0.08, sp / 900) : 0;
    roarGain.gain.value += (g - roarGain.gain.value) * k;
    roarFilter.frequency.value += ((on ? 380 + sp * 6 + burn * 500 : 300) - roarFilter.frequency.value) * k;
    whineGain.gain.value += ((on ? 0.012 + 0.01 * burn : 0) - whineGain.gain.value) * k;
    whine.frequency.value += ((600 + sp * 9) - whine.frequency.value) * k;
  };

  const flameOn = (on: boolean, burner: number) => {
    if (flyingSlot < 0) return;
    for (const f of parkedJets[flyingSlot].flames) {
      f.visible = on && burner > 0.05;
      f.scale.set(1, 1, 0.5 + burner * 0.8 + Math.random() * 0.15);
    }
  };

  const nearestSlot = (p: THREE.Vector3): number => {
    let best = -1;
    let bestD = 9;
    slots.forEach((s, i) => {
      if (i === flyingSlot) return;
      const d = Math.hypot(p.x - s.x, p.z - s.z);
      if (d < bestD && Math.abs(p.y - (s.top + 0.5)) < 3) {
        bestD = d;
        best = i;
      }
    });
    return best;
  };

  let exitInfo: { pos: THREE.Vector3; vel: THREE.Vector3 } | null = null;

  const board = (slot: number) => {
    flyingSlot = slot;
    state = lineUp(slot);
    camFresh = true;
    smokeOn = true;
    events.push({ type: "board" });
    startAudio();
    void ac?.resume?.();
  };

  const land = (reason: "exit" | "crash") => {
    if (!state || flyingSlot < 0) return;
    const airborne = !state.rolling;
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(state.q);
    if (reason === "exit") {
      if (airborne) {
        // Eject: up and out, carrying a little of the jet's speed.
        exitInfo = {
          pos: state.pos.clone().add(new THREE.Vector3(0, 3, 0)),
          vel: fwd.multiplyScalar(Math.min(12, state.speed * 0.2)).add(new THREE.Vector3(0, 14, 0)),
        };
      } else {
        // Climb down beside the cockpit.
        const leftV = new THREE.Vector3(1, 0, 0).applyQuaternion(state.q);
        exitInfo = { pos: state.pos.clone().addScaledVector(leftV, 3.5).setY(state.pos.y - GEAR + 0.05), vel: new THREE.Vector3() };
      }
      events.push({ type: "exit", airborne });
    } else {
      exitInfo = { pos: slots[flyingSlot].home.clone(), vel: new THREE.Vector3() };
    }
    // The ground crew has the jet back on its spot.
    placeParked(flyingSlot);
    flyingSlot = -1;
    state = null;
  };

  const writeJet = (root: THREE.Object3D, pos: THREE.Vector3, q: THREE.Quaternion) => {
    root.position.copy(pos);
    root.quaternion.copy(q);
  };

  const basis = new THREE.Matrix4();
  const leftTmp = new THREE.Vector3();
  const pose: SquadronPose = { pos: new THREE.Vector3(), fwd: new THREE.Vector3(), up: new THREE.Vector3(), smoke: true, phase: "straight", gear: true, aloft: false };
  let pinnedShow: number | null = null;
  // `?airshow`: shift this device's clock so a show starts on load.
  let showOffset = opts.airshowNow ? showClock(Date.now() / 1000) : 0;
  const showSeconds = () => (pinnedShow !== null ? pinnedShow : Date.now() / 1000 - showOffset);
  const SHOW_LEN = showLength();
  let showWasOn: boolean | null = null;

  const api: AngelJets = {
    group,
    boxes,
    entrance: new THREE.Vector3(fx, 0.1, FIELD.shore - 4),
    carrier: carrier.landing.clone(),

    tender(player) {
      if (player.distanceTo(fieldTender) < 7) return carrier.landing.clone();
      if (player.distanceTo(carrier.landing) < 7) return fieldTender.clone();
      return null;
    },

    update(dt, ctx) {
      // The Diamond.
      const clock = showClock(showSeconds());
      const showOn = clock < SHOW_LEN;
      if (showWasOn !== null && showOn !== showWasOn) events.push({ type: "show", on: showOn });
      showWasOn = showOn;
      for (let i = 0; i < diamond.length; i++) {
        squadronAt(clock, i, pose);
        diamond[i].gear.visible = pose.gear;
        leftTmp.crossVectors(pose.up, pose.fwd).normalize();
        basis.makeBasis(leftTmp, pose.up, pose.fwd);
        diamond[i].root.position.copy(pose.pos);
        diamond[i].root.quaternion.setFromRotationMatrix(basis);
        tail.copy(pose.pos).addScaledVector(pose.fwd, -7.8);
        if (pose.smoke) {
          if (lastPuff[i].distanceTo(tail) > STRIDE) {
            // Fill the gap with puffs, so a slow frame does not leave beads.
            const gap = lastPuff[i].x === Infinity ? 0 : lastPuff[i].distanceTo(tail);
            const n = Math.min(10, Math.floor(gap / STRIDE));
            for (let k = 1; k <= n; k++) {
              const u = k / n;
              smoke.emit(
                lastPuff[i].x + (tail.x - lastPuff[i].x) * u,
                lastPuff[i].y + (tail.y - lastPuff[i].y) * u,
                lastPuff[i].z + (tail.z - lastPuff[i].z) * u,
              );
            }
            if (n === 0) smoke.emit(tail.x, tail.y, tail.z);
            lastPuff[i].copy(tail);
          }
        } else {
          lastPuff[i].set(Infinity, 0, 0);
        }
      }

      crashCool = Math.max(0, crashCool - dt);
      let lock: THREE.Vector3 | null = null;
      if (state && flyingSlot >= 0) {
        lastInput = ctx.input;
        const out = stepJet(state, ctx.input, world, dt);
        const j = parkedJets[flyingSlot];
        if (out === "crash" || out === "splash") {
          events.push({ type: "crash", x: state.pos.x, y: state.pos.y, z: state.pos.z, wet: out === "splash" });
          land("crash");
          crashCool = 1.5;
        } else {
          if (out === "liftoff" || out === "touchdown") events.push({ type: out });
          writeJet(j.root, state.pos, state.q);
          j.gear.visible = state.rolling || state.pos.y - world.floor(state.pos.x, state.pos.z, state.pos.y) < 12;
          flameOn(true, ctx.input.burner);
          lock = state.pos.clone().setY(state.pos.y - 0.4);
          // Smoke from the flown jet, when it is on and we are airborne.
          const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(state.q);
          tail.copy(state.pos).addScaledVector(fwd, -7.8);
          if (smokeOn && !state.rolling) {
            if (playerPuff.x === Infinity || playerPuff.distanceTo(tail) > STRIDE) {
              const gap = playerPuff.x === Infinity ? 0 : playerPuff.distanceTo(tail);
              const n = Math.min(10, Math.floor(gap / STRIDE));
              for (let k = 1; k <= n; k++) {
                const u = k / n;
                smoke.emit(
                  playerPuff.x + (tail.x - playerPuff.x) * u,
                  playerPuff.y + (tail.y - playerPuff.y) * u,
                  playerPuff.z + (tail.z - playerPuff.z) * u,
                );
              }
              if (n === 0) smoke.emit(tail.x, tail.y, tail.z);
              playerPuff.copy(tail);
            }
          } else playerPuff.set(Infinity, 0, 0);

          // Chase camera: behind, a little above, banking with the jet.
          const upV = new THREE.Vector3(0, 1, 0).applyQuaternion(state.q);
          const want = state.pos.clone().addScaledVector(fwd, -17).addScaledVector(upV, 4.2);
          const lookAt = state.pos.clone().addScaledVector(fwd, 22).addScaledVector(upV, 1.5);
          const k = camFresh ? 1 : 1 - Math.pow(0.002, dt);
          camEye.lerp(want, k);
          camLook.lerp(lookAt, k);
          // Lean with the bank, but only part of the way; full roll is nauseating.
          const wantUp = upV.clone().lerp(Y_UP, state.rolling ? 1 : 0.45).normalize();
          if (wantUp.lengthSq() < 0.01) wantUp.copy(Y_UP);
          camUp.lerp(wantUp, camFresh ? 1 : Math.min(1, dt * 3)).normalize();
          camFov += (62 + Math.max(0, state.speed - CRUISE) * 0.25 - camFov) * Math.min(1, dt * 2);
          camFresh = false;
        }
      }
      if (!state) playerPuff.set(Infinity, 0, 0);
      smoke.update(dt, ctx.camera);
      updateAudio(dt);
      return lock;
    },

    act(player) {
      if (state) {
        land("exit");
        return true;
      }
      if (crashCool > 0) return false;
      const s = nearestSlot(player);
      if (s < 0) return false;
      board(s);
      return true;
    },

    toggleSmoke() {
      smokeOn = !smokeOn;
    },

    flying: () => !!state,

    ui(player) {
      return {
        near: !state && nearestSlot(player) >= 0,
        flying: !!state,
        rolling: !!state?.rolling,
        speed: state ? Math.round(state.speed * 1.944) : 0,
        alt: state ? Math.round((state.pos.y - GEAR) * 3.28) : 0,
        smoke: smokeOn,
        burner: !!state && lastInput.burner > 0.5,
        tender: state ? null : api.tender(player) ? (player.z > CARRIER.bow - 20 ? "field" : "carrier") : null,
        showOn: showClock(showSeconds()) < SHOW_LEN,
      };
    },

    cameraShot() {
      if (!state) return null;
      shot.eye.copy(camEye);
      shot.look.copy(camLook);
      shot.up.copy(camUp);
      shot.fov = camFov;
      return shot;
    },

    events() {
      return events.splice(0, events.length);
    },

    exitPoint() {
      const e = exitInfo;
      exitInfo = null;
      return e;
    },

    dev: {
      state: () => ({
        flying: !!state,
        slot: flyingSlot,
        rolling: state?.rolling ?? null,
        pos: state ? state.pos.toArray() : null,
        speed: state?.speed ?? 0,
        bank: state ? bankOf(state.q) : 0,
        smoke: smoke.live(),
        lap: LAP,
        diamond: diamond.map((j) => j.root.position.toArray().map((v) => Math.round(v))),
      }),
      board: () => {
        if (!state) board(0);
      },
      place: (x, y, z, yaw, speed = CRUISE) => {
        if (!state) return;
        state.pos.set(x, y, z);
        state.q.setFromAxisAngle(Y_UP, yaw);
        state.speed = speed;
        state.rolling = false;
        camFresh = true;
      },
      showAt: (t) => {
        pinnedShow = t;
        lastPuff.forEach((p) => p.set(Infinity, 0, 0));
      },
      show: (i) => {
        const p = squadronAt(showClock(showSeconds()), i);
        return { pos: p.pos.toArray(), fwd: p.fwd.toArray(), up: p.up.toArray(), phase: p.phase };
      },
      schedule: () => ({ length: SHOW_LEN, cycle: showCycle(), clock: showClock(showSeconds()) }),
      airshow: () => {
        pinnedShow = null;
        showOffset = 0;
        showOffset = showClock(Date.now() / 1000);
      },
    },

    dispose() {
      trash.forEach((t) => t.dispose());
      try {
        void ac?.close();
      } catch {
        /* already closed */
      }
      ac = null;
      group.removeFromParent();
    },
  };
  return api;
}

/** Merge plain geometries that share a material (position + normal only). */
function mergeSimple(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  for (const p of parts) {
    const g = p.index ? p.toNonIndexed() : p;
    const a = g.attributes.position.array;
    const n = g.attributes.normal.array;
    for (let i = 0; i < a.length; i++) {
      pos.push(a[i]);
      nor.push(n[i]);
    }
    if (g !== p) g.dispose();
    p.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  return out;
}
