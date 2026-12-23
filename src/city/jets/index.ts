/**
 * The Vibe Angels: a stunt jet squadron for Vibe City.
 *
 * Two things live here.
 *
 *  - **The Diamond**: four blue and gold jets flying their show over the city
 *    all day (a loop over the surf, a barrel roll over the towers), drawn from
 *    `show.ts` as a pure function of the wall clock, so everyone sees the same
 *    pass at the same moment.
 *  - **The carrier's flight line** (`fleet.ts`): four planes of several
 *    types and rarities parked on the VVS Daybreak, the only place jets
 *    live. A tender runs out to it from a jetty at the end of the street at
 *    x = 20. Walk up to one, press E (or the button), and it is yours.
 *    `flight.ts` is how it flies.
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
import { buildCometGeometry, buildDartGeometry, buildHoneybugGeometry, buildMantaGeometry, buildOrigamiGeometry, buildSeedshipGeometry, buildSkydiscGeometry } from "./oddballs";
import { buildGearGeometry, buildJetGeometry, buildLancerGeometry, buildNomadGeometry, buildPropGeometry, buildSkylarkGeometry, buildSpearheadGeometry, buildStarwingGeometry, buildTridentGeometry, GOLD } from "./model";
import { BLASTERS, JET_TYPES, LIVERIES, liveryOf, loadLine, refill, RESPAWN_S, rotate, ROTATE_S, saveLine, type JetKind, type JetType, type Livery, type Spot } from "./fleet";
import { createDogfight, type DogfightEvent } from "./dogfight";
import { createRings, type RingEvent, type RingUi } from "./rings";
import { createLasers } from "./lasers";
import { createCartoonBoom, type BoomStyle } from "./cartoonBoom";
import { createSmoke } from "./smoke";
import { CARRIER, DIAMOND, LAP, showClock, showCycle, showLength, squadronAt, type SquadronPose } from "./show";
import { buildCarrier } from "./carrier";
import { countActivity } from "@/lib/activity";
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
export { JET_TYPES, RESPAWN_S } from "./fleet";
export type { JetKind } from "./fleet";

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
  /** The jet you are standing by. */
  nearJet: { name: string; rarity: JetType["rarity"]; blurb: string; livery: string | null } | null;
  /** Standing by an empty spot: seconds until its replacement is up. */
  restockIn: number | null;
  /** What you are flying. */
  jetName: string | null;
  /** 0..1 black over the screen while a crash fades out and back in. */
  fade: number;
  /** Watching your crash play out. */
  wrecked: boolean;
  /** A Sky Rings run in progress. */
  rings: RingUi | null;
  /** A dogfight in progress: your hull, how many Rascals are left, the level, the boss's hull. */
  dogfight: { hp: number; max: number; left: number; level: number; name: string; boss: { hp: number; max: number } | null } | null;
  /** The dogfight level G calls next, and the highest reached on this device. */
  dogLevel: { n: number; name: string; unlocked: number };
  /** 0..1 while P (or the phone's Eject button) is being held in the air. */
  eject: number;
  /** E was pressed in the air: say "hold P to eject" for a moment. */
  ejectHint: boolean;
}

/**
 * How long P has to be held to bail out mid-air. E used to do it on one tap,
 * and E is the key next to W, so people ejected by accident (Jack, Dec 7).
 * Wall clock, not frame time: a hold is a human gesture.
 */
export const EJECT_HOLD_MS = 900;
const EJECT_HINT_MS = 2600;

export type JetEvent =
  | RingEvent
  | DogfightEvent
  | { type: "zap"; x: number; y: number; z: number; wet: boolean; color: number }
  | { type: "drone"; x: number; y: number; z: number; count: number }
  | { type: "board"; kind: JetKind; livery: string | null }
  | { type: "restock"; kind: JetKind }
  | { type: "liftoff" }
  | { type: "touchdown" }
  | { type: "crash"; x: number; y: number; z: number; wet: boolean; kind: JetKind; style: BoomStyle }
  | { type: "ghostBoom"; style: BoomStyle }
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
  /** E: board the nearest parked jet, or climb out on the deck. In the air it only says how to eject. */
  act(player: THREE.Vector3): boolean;
  /** P held down (true) or let go (false). Held for EJECT_HOLD_MS in the air, you bail out. */
  holdEject(on: boolean): void;
  /** In a jet, off the deck: P belongs to the eject handle, not Photo Mode. */
  airborne(): boolean;
  toggleSmoke(): void;
  flying(): boolean;
  ui(player: THREE.Vector3): JetUi;
  /** `first`: from the cockpit, rolling with the jet. */
  cameraShot(first?: boolean): { eye: THREE.Vector3; look: THREE.Vector3; fov: number; up: THREE.Vector3 } | null;
  events(): JetEvent[];
  /**
   * Put the player in a jet that is already in the air: `yaw` is its heading
   * (0 is +z), `home` where a crash puts them. False if they are flying.
   */
  launch(kind: JetKind, paint: number, at: THREE.Vector3, yaw: number, speed: number, home: THREE.Vector3): boolean;
  /** Call the Rascals in (or send them home). Only while flying. Returns whether a fight is on. */
  toggleDogfight(): boolean;
  /** Step the next dogfight's level up or down, within what is unlocked. Not during a fight. */
  stepDogfightLevel(delta: number): number;
  /** Where to put someone who just got out, and how they are moving. */
  exitPoint(): { pos: THREE.Vector3; vel: THREE.Vector3 } | null;
  dev: {
    /** Volleys fired since load. */
    shots(): number;
    state(): unknown;
    /** Board without walking there (spot `i`, default the first with a jet). */
    board(i?: number): void;
    /** Set the flight line's types (and clear waits), for photographs. */
    line(kinds?: JetKind[], paints?: number[]): Spot[];
    /** Bail out now, skipping the hold (scripts run far below real time). */
    eject(): void;
    /** Spot positions on the deck. */
    spots(): number[][];
    /** Put the flying jet somewhere, pointing along `yaw` at `speed`. */
    place(x: number, y: number, z: number, yaw: number, speed?: number): void;
    /** Pin the show clock (seconds) for photographs; null to follow the wall clock. */
    showAt(t: number | null): void;
    show(i: number): { pos: number[]; fwd: number[]; up: number[]; phase: string };
    /** Show length, cycle and where in it we are, in seconds. */
    schedule(): { length: number; cycle: number; clock: number };
    /** Start an airshow now, on this device only. */
    airshow(): void;
    /** The target drones over the bay. */
    drones(): Array<{ up: boolean; pos: number[] }>;
    /** Set off a cartoon boom, for photographs. */
    boom(style: BoomStyle, x: number, y: number, z: number): void;
    /** Live boom particles, and whether an ejected jet is still flying. */
    booms(): { puffs: number; bits: number; words: number; ghost: boolean };
    /** The dogfight: whether it is on, your hull, the Rascals. */
    dogfight(): { on: boolean; hp: number; level: number; unlocked: number; rascals: Array<{ alive: boolean; pos: number[] }> };
    /** Pick a dogfight level for a script (unlocking up to it). */
    dogLevel(n: number): number;
    /** Sky Rings: the course and the run. */
    rings(): { course: Array<{ pos: number[]; dir: number[] }>; ui: RingUi | null; best: number | null };
  };
  /** What a remote player needs to draw your jet, or null when you are not in one. */
  localPose(): { k: JetKind; p: number; q: [number, number, number, number]; b: number } | null;
  /** Draw other players' jets (id, where, and what they sent). Ids not listed are removed. */
  syncRemote(dt: number, list: RemoteJet[]): void;
  /** Hand the jet back to the ground crew from anywhere: no eject, no bang. */
  stow(): void;
  dispose(): void;
}

export interface RemoteJet {
  id: string;
  x: number;
  y: number;
  z: number;
  k: string;
  p: number;
  q: [number, number, number, number];
  b: number;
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

/** The tender's jetty at the end of the street x = 20, on the south shore. */
const DOCK = { x: 20, shore: 196, end: 232, top: 1.0 };

const Y_UP = new THREE.Vector3(0, 1, 0);

export function buildAngelJets(opts: JetOptions): AngelJets {
  const group = new THREE.Group();
  group.name = "city/vibe-angels";
  const boxes: WorldBox[] = [];
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);
  const events: JetEvent[] = [];

  // ---- The tender dock ---------------------------------------------------------
  // A short jetty off the end of the street at x = 20, with the launch that
  // runs out to the carrier. That is the only thing on this shore now: the
  // jets live on the carrier and nowhere else.
  const fx = DOCK.x;
  const asphalt = keep(new THREE.MeshStandardMaterial({ color: 0x6b5a46, roughness: 0.9 }));
  const blueMat = keep(new THREE.MeshStandardMaterial({ color: 0x1a3d9c, roughness: 0.6 }));
  {
    const top = DOCK.top;
    solid(boxes, fx, (DOCK.shore + DOCK.end) / 2, 5, DOCK.end - DOCK.shore, top - 0.6, top);
    const deckG = keep(new THREE.BoxGeometry(5, 0.6, DOCK.end - DOCK.shore));
    deckG.translate(fx, top - 0.3, (DOCK.shore + DOCK.end) / 2);
    const deckM = new THREE.Mesh(deckG, asphalt);
    deckM.receiveShadow = true;
    group.add(deckM);
    const legs: THREE.BufferGeometry[] = [];
    for (let z = DOCK.shore + 3; z <= DOCK.end; z += 5) {
      for (const x of [fx - 2.2, fx + 2.2]) {
        const c = new THREE.CylinderGeometry(0.22, 0.22, 4, 6);
        c.translate(x, top - 2.4, z);
        legs.push(c);
      }
    }
    group.add(new THREE.Mesh(keep(mergeSimple(legs)), asphalt));
    // A small sign at the head of the jetty.
    const tex = keep(
      signTexture(
        [
          { text: "TENDER TO THE CARRIER", size: 70, color: "#f3c13a" },
          { text: "VVS DAYBREAK · THE VIBE ANGELS", size: 40, color: "#ffffff", font: "600" },
        ],
        "#1a3d9c",
        1024,
        220,
        "#f3c13a",
      ),
    );
    const signMat = keep(new THREE.MeshBasicMaterial({ map: tex }));
    const signGeo = keep(new THREE.PlaneGeometry(6, 1.3));
    const post = new THREE.Mesh(keep(new THREE.BoxGeometry(0.2, 3, 0.2)), blueMat);
    post.position.set(fx + 2.6, top + 1.5, DOCK.shore + 1);
    group.add(post);
    for (const s of [1, -1]) {
      const sign = new THREE.Mesh(signGeo, signMat);
      sign.position.set(fx + 2.6, top + 3.2, DOCK.shore + 1 + s * 0.12);
      sign.rotation.y = s > 0 ? 0 : Math.PI;
      group.add(sign);
    }
  }

  // ---- The carrier -----------------------------------------------------------
  const carrier = buildCarrier(group, boxes, keep);
  const deckRunway: Runway = { minX: CARRIER.x - CARRIER.half, maxX: CARRIER.x + CARRIER.half, minZ: CARRIER.bow + 45, maxZ: CARRIER.stern, top: CARRIER.top };
  const fieldTender = new THREE.Vector3(fx, DOCK.top + 0.05, DOCK.end - 3);
  // The tender itself: a little launch tied up at each end.
  {
    const hullG = keep(new THREE.BoxGeometry(3, 1.2, 8));
    const cabG = keep(new THREE.BoxGeometry(2.4, 1.4, 3));
    const white = keep(new THREE.MeshStandardMaterial({ color: 0xeef1f4, roughness: 0.6 }));
    for (const [x, z] of [[fx + 4.6, DOCK.end - 3], [CARRIER.x + CARRIER.half + 3, CARRIER.stern - 18]]) {
      const hullM = new THREE.Mesh(hullG, blueMat);
      hullM.position.set(x, 0.4, z);
      const cab = new THREE.Mesh(cabG, white);
      cab.position.set(x, 1.6, z - 0.8);
      group.add(hullM, cab);
    }
  }

  // ---- The jets ------------------------------------------------------------
  // One geometry per airframe and paint, built the first time it is parked.
  const geoCache = new Map<string, THREE.BufferGeometry>();
  const geoFor = (kind: JetKind, liv: Livery | null): THREE.BufferGeometry => {
    const key = `${kind}:${liv?.name ?? ""}`;
    let g = geoCache.get(key);
    if (!g) {
      const p = liv?.p;
      g = keep(
        kind === "angel"
          ? buildJetGeometry()
          : kind === "golden"
            ? buildJetGeometry(0xc99a1e, 0xfff3c4)
            : kind === "skylark"
              ? buildSkylarkGeometry()
              : kind === "lancer"
                ? buildLancerGeometry()
                : kind === "starwing"
                  ? buildStarwingGeometry(p)
                  : kind === "spearhead"
                    ? buildSpearheadGeometry(p ?? LIVERIES.crimson.p)
                    : kind === "trident"
                      ? buildTridentGeometry(p ?? LIVERIES.nightfall.p)
                      : kind === "honeybug"
                        ? buildHoneybugGeometry()
                        : kind === "manta"
                          ? buildMantaGeometry(p ?? LIVERIES.nightfall.p)
                          : kind === "dart"
                            ? buildDartGeometry()
                            : kind === "skydisc"
                              ? buildSkydiscGeometry(p ?? JET_TYPES.skydisc.liveries![0].p)
                              : kind === "origami"
                                ? buildOrigamiGeometry()
                                : kind === "comet"
                                  ? buildCometGeometry()
                                  : kind === "seedship"
                                    ? buildSeedshipGeometry(p ?? JET_TYPES.seedship.liveries![0].p)
                                  : buildNomadGeometry(p ?? LIVERIES.desert.p),
      );
      geoCache.set(key, g);
    }
    return g;
  };
  const jetGeo = geoFor("angel", null);
  const gearGeo = keep(buildGearGeometry());
  const propGeo = keep(buildPropGeometry());
  const jetMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.32 }));
  const flameMats = new Map<number, THREE.MeshBasicMaterial>();
  const flameMat = (hex: number) => {
    let m = flameMats.get(hex);
    if (!m) {
      m = keep(new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
      flameMats.set(hex, m);
    }
    return m;
  };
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
    let prop: THREE.Mesh | null = null;
    if (withFlame) {
      for (let k = 0; k < 4; k++) {
        const f = new THREE.Mesh(flameGeo, flameMat(0xffa040));
        f.visible = false;
        root.add(f);
        flames.push(f);
      }
      prop = new THREE.Mesh(propGeo, jetMat);
      prop.position.set(0, 0, 3.75);
      prop.visible = false;
      root.add(prop);
    }
    group.add(root);
    return { root, body, gear, flames, prop };
  };
  type Jet = ReturnType<typeof makeJet>;
  const dress = (j: Jet, spot: Spot) => {
    const kind = spot.kind;
    const t = JET_TYPES[kind];
    const liv = liveryOf(spot);
    j.body.geometry = geoFor(kind, liv);
    j.flames.forEach((f, k) => {
      const n = t.nozzles[k];
      f.userData.on = !!n;
      if (n) f.position.set(n[0], n[1], n[2]);
      f.material = flameMat(liv ? liv.p.glow : t.flame);
      f.scale.setScalar(
        kind === "comet" ? 2.2 : kind === "dart" ? 2.4 : kind === "lancer" ? 1.7 : kind === "nomad" ? 1.6 : kind === "spearhead" ? 1.4 : kind === "skydisc" ? 1.5 : t.space ? 1.1 : 1,
      );
    });
    if (j.prop) j.prop.visible = !!t.propeller;
  };

  // The flight line: eight spots on the carrier's starboard side, four aft of
  // the island and four forward of it, noses angled toward the take-off lane.
  // The carrier is the only place to pick one up.
  const deckLine = { x: CARRIER.playerLane, z: CARRIER.stern - 12, yaw: Math.PI };
  const SPOT_Z = [760, 742, 724, 706, 622, 604, 586, 568];
  const slots = SPOT_Z.map((z) => ({ x: CARRIER.x + 17, z, yaw: Math.PI + 0.6, top: CARRIER.top, line: deckLine, home: carrier.landing }));
  const line: Spot[] = loadLine(slots.length, Math.random);
  // One more, off the ship: whatever `launch` hands you (a seedship from the
  // Life Star). It is never parked here, never restocked and never saved.
  const GUEST = slots.length;
  const NEVER = 1e15;
  slots.push({ x: 0, z: 0, yaw: 0, top: -5000, line: deckLine, home: carrier.landing.clone() });
  line.push({ kind: "seedship", paint: 0, readyAt: NEVER });
  const save = () => saveLine(line.slice(0, GUEST));
  const parkedJets = slots.map(() => makeJet(true));

  // A gold ring painted round each spot, and a name board over the jet.
  const ringGeo = keep(new THREE.RingGeometry(6.2, 6.8, 40));
  ringGeo.rotateX(-Math.PI / 2);
  const ringOn = keep(new THREE.MeshBasicMaterial({ color: GOLD }));
  const ringOff = keep(new THREE.MeshBasicMaterial({ color: 0x5b6068 }));
  const labelTex = (lines: Array<{ text: string; size: number; color: string; font?: string }>, bg: string, edge: string) => keep(signTexture(lines, bg, 512, 160, edge));
  const RARITY_COLOR: Record<JetType["rarity"], string> = { Common: "#ffffff", Uncommon: "#7fe08a", Rare: "#7fc8ff", Legendary: "#f3c13a" };
  const labelMats = new Map<string, THREE.SpriteMaterial>();
  const labelMat = (spot: Spot | "empty") => {
    const liv = spot === "empty" ? null : liveryOf(spot);
    const key = spot === "empty" ? "empty" : `${spot.kind}:${liv?.name ?? ""}`;
    let m = labelMats.get(key);
    if (!m) {
      const t = spot === "empty" ? null : JET_TYPES[spot.kind];
      const tex =
        !t
          ? labelTex([{ text: "PREPPING", size: 56, color: "#c9ced6" }, { text: "replacement on the way", size: 30, color: "#ffffff", font: "600" }], "#2a3340", "#5b6068")
          : labelTex(
              [
                { text: t.name.toUpperCase(), size: 56, color: "#ffffff" },
                { text: t.rarity.toUpperCase() + (liv ? ` · ${liv.name.toUpperCase()}` : ""), size: 32, color: RARITY_COLOR[t.rarity], font: "700" },
              ],
              "#13254f",
              RARITY_COLOR[t.rarity],
            );
      m = keep(new THREE.SpriteMaterial({ map: tex, depthWrite: false }));
      labelMats.set(key, m);
    }
    return m;
  };
  const rings = slots.map((s) => {
    const r = new THREE.Mesh(ringGeo, ringOn);
    r.position.set(s.x, s.top + 0.04, s.z);
    group.add(r);
    return r;
  });
  const labels = slots.map((s) => {
    const sp = new THREE.Sprite(labelMat({ kind: "angel", readyAt: 0 }));
    sp.scale.set(7.2, 2.25, 1);
    sp.position.set(s.x, s.top + 7.2, s.z);
    group.add(sp);
    return sp;
  });

  const placeParked = (i: number) => {
    const s = slots[i];
    const j = parkedJets[i];
    const spot = line[i];
    const ready = !spot.readyAt;
    dress(j, spot);
    j.root.position.set(s.x, s.top + GEAR, s.z);
    j.root.quaternion.setFromAxisAngle(Y_UP, s.yaw);
    j.root.visible = ready;
    j.gear.visible = true;
    j.flames.forEach((f) => (f.visible = false));
    rings[i].material = ready ? ringOn : ringOff;
    labels[i].material = labelMat(ready ? spot : "empty");
  };
  // A jet that is gone (crashed, or left to fall after an eject) leaves its
  // spot empty for a while.
  const lose = (i: number) => {
    line[i] = { kind: line[i].kind, paint: line[i].paint, readyAt: i === GUEST ? NEVER : Date.now() + RESPAWN_S * 1000 };
    save();
  };
  let refillCheck = 0;
  let rotateIn = ROTATE_S;
  slots.forEach((_, i) => placeParked(i));
  save();

  const diamond = DIAMOND.map(() => makeJet(false));

  // ---- Smoke -----------------------------------------------------------------
  const smoke = createSmoke(opts.lowDetail ? 900 : 1800, opts.lowDetail ? 6 : 9);
  group.add(smoke.mesh);
  const lasers = createLasers(group, { floor: (x, z, y) => opts.floor(x, z, y), blocked: opts.blocked, wet: opts.wet }, { drones: 0 });
  let gunCool = 0;
  /** Volleys fired since load, for scripts. */
  let shotsFired = 0;
  const fanQ = new THREE.Quaternion();
  const aimQ = new THREE.Quaternion();
  const fanAxis = new THREE.Vector3(0, 1, 0);
  let gunNext = 0;
  let dronesDown = 0;
  const booms = createCartoonBoom(group);
  const skyRings = createRings(group);
  skyRings.group.visible = false;
  const dogfight = createDogfight(group, { floor: (x, z) => world.floor(x, z, 600) });
  lasers.setTargets(dogfight.targets);
  const ringFrom = new THREE.Vector3();
  const dogVel = new THREE.Vector3();
  /**
   * Which cartoon a wreck gets. Anywhere near the city (z < 420) it is a
   * harmless BOING with no fire or smoke, so nothing ever looks like a plane
   * hitting a tower; out over the bay and on the carrier, a proper KABOOM.
   */
  const wreckStyle = (x: number, y: number, z: number, wet: boolean): BoomStyle => {
    if (wet && y < 3) return "splash";
    if (z < 420) return "boing";
    return "kaboom";
  };
  /** A jet you bailed out of, flying on empty for a moment before it pops. */
  let ghost: { root: THREE.Object3D; pos: THREE.Vector3; q: THREE.Quaternion; speed: number; t: number } | null = null;
  const ghostAxisX = new THREE.Vector3(1, 0, 0);
  const ghostAxisZ = new THREE.Vector3(0, 0, 1);
  const ghostQ = new THREE.Quaternion();
  trash.push(smoke);
  const STRIDE = opts.lowDetail ? 4 : 2.4;
  const lastPuff = DIAMOND.map(() => new THREE.Vector3(Infinity, 0, 0));
  const tail = new THREE.Vector3();

  // ---- The flown jet ----------------------------------------------------------
  let flyingSlot = -1;
  let state: JetState | null = null;
  let smokeOn = true;
  let crashCool = 0;
  let ejectFrom = 0; // performance.now() when the hold began, 0 when not held
  let ejectHintUntil = 0;
  const ejectProgress = () =>
    ejectFrom && state && !state.rolling && !wreck ? Math.min(1, (performance.now() - ejectFrom) / EJECT_HOLD_MS) : 0;
  const rand = (a: number, b: number) => a + Math.random() * (b - a);
  /**
   * A crash plays out before you are put back: the jet bounces and tumbles,
   * pops a second time, the camera swings round to watch, and then the
   * screen fades and you are back on the carrier (fading in again there).
   */
  const WRECK_S = 4.6;
  const FADE_OUT = 0.9;
  const FADE_IN = 0.9;
  let wreck: { t: number; style: BoomStyle; pos: THREE.Vector3; vel: THREE.Vector3; spin: THREE.Vector3; popped: boolean; look: THREE.Vector3; ang: number } | null = null;
  let fadeIn = 0;
  const playerPuff = new THREE.Vector3(Infinity, 0, 0);
  const world: FlightWorld = {
    floor: (x, z, y) => {
      return Math.max(0, opts.floor(x, z, y));
    },
    blocked: opts.blocked,
    wet: opts.wet,
    runways: [deckRunway],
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

  /** A blaster shot: a quick falling zing, a little lower for green bolts. */
  const pew = (color: number, size = 1) => {
    if (!ac || ac.state !== "running" || opts.muted()) return;
    const t0 = ac.currentTime;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = "sawtooth";
    // Fat plasma bolts are lower and longer; rapid ones short and high.
    const f = (color === 0x4dff6a ? 1300 : 1700) / Math.max(0.7, size);
    const len = 0.16 * Math.sqrt(size);
    o.frequency.setValueAtTime(f + Math.random() * 200, t0);
    o.frequency.exponentialRampToValueAtTime(size > 1.5 ? 70 : 180, t0 + len);
    g.gain.setValueAtTime(size < 1 ? 0.03 : 0.05, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + len + 0.02);
    o.connect(g).connect(ac.destination);
    o.start(t0);
    o.stop(t0 + len + 0.04);
  };

  /** Cartoon boom noises: a thump, a splash, or a boing. */
  const boomSound = (style: BoomStyle) => {
    startAudio();
    if (!ac || opts.muted()) return;
    void ac.resume?.();
    const t0 = ac.currentTime;
    const out = ac.createGain();
    out.connect(ac.destination);
    if (style === "boing") {
      const o = ac.createOscillator();
      o.type = "sine";
      o.frequency.setValueAtTime(180, t0);
      o.frequency.exponentialRampToValueAtTime(520, t0 + 0.12);
      o.frequency.exponentialRampToValueAtTime(140, t0 + 0.55);
      const lfo = ac.createOscillator();
      const lg = ac.createGain();
      lfo.frequency.value = 18;
      lg.gain.value = 40;
      lfo.connect(lg).connect(o.frequency);
      out.gain.setValueAtTime(0.18, t0);
      out.gain.exponentialRampToValueAtTime(0.001, t0 + 0.6);
      o.connect(out);
      o.start(t0);
      lfo.start(t0);
      o.stop(t0 + 0.62);
      lfo.stop(t0 + 0.62);
      return;
    }
    // A short noise burst through a filter, plus a dropping thump for the big ones.
    const len = style === "kaboom" ? 1.1 : style === "splash" ? 0.9 : 0.45;
    const buf = ac.createBuffer(1, Math.floor(ac.sampleRate * len), ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2);
    const src = ac.createBufferSource();
    src.buffer = buf;
    const f = ac.createBiquadFilter();
    f.type = style === "splash" ? "highpass" : "lowpass";
    f.frequency.value = style === "splash" ? 900 : style === "kaboom" ? 500 : 1400;
    out.gain.setValueAtTime(style === "kaboom" ? 0.5 : 0.3, t0);
    src.connect(f).connect(out);
    src.start(t0);
    if (style !== "splash") {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(style === "kaboom" ? 140 : 260, t0);
      o.frequency.exponentialRampToValueAtTime(40, t0 + 0.4);
      g.gain.setValueAtTime(0.35, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.45);
      o.connect(g).connect(ac.destination);
      o.start(t0);
      o.stop(t0 + 0.5);
    }
  };

  const remoteJets = new Map<string, { jet: Jet; key: string; init: boolean }>();
  const remoteQ = new THREE.Quaternion();
  let lastBurner = 0;
  const flameOn = (on: boolean, burner: number, dt: number) => {
    if (flyingSlot < 0) return;
    lastBurner = burner;
    const j = parkedJets[flyingSlot];
    const ion = flyingType().sound === "ion";
    for (const f of j.flames) {
      // The star fighter's ion engines always glow; jets only light on the burner.
      f.visible = on && !!f.userData.on && (ion || burner > 0.05);
      const sx = f.scale.x;
      f.scale.set(sx, sx, 0.5 + burner * 0.8 + (ion ? 0.35 : 0) + Math.random() * 0.15);
    }
    if (j.prop && j.prop.visible) j.prop.rotation.z += dt * (on ? 40 + burner * 30 : 0);
  };

  const nearestSlot = (p: THREE.Vector3): number => {
    let best = -1;
    let bestD = 12;
    slots.forEach((s, i) => {
      if (i === flyingSlot || line[i].readyAt) return;
      const d = Math.hypot(p.x - s.x, p.z - s.z);
      if (d < bestD && Math.abs(p.y - (s.top + 0.5)) < 3) {
        bestD = d;
        best = i;
      }
    });
    return best;
  };

  /** The empty spot you are standing by, if any: seconds until its jet is back. */
  const emptyNear = (p: THREE.Vector3): number | null => {
    let best: number | null = null;
    slots.forEach((s, i) => {
      if (!line[i].readyAt || i === flyingSlot) return;
      if (Math.hypot(p.x - s.x, p.z - s.z) < 12 && Math.abs(p.y - (s.top + 0.5)) < 3) {
        const left = Math.max(0, Math.ceil((line[i].readyAt - Date.now()) / 1000));
        best = best === null ? left : Math.min(best, left);
      }
    });
    return best;
  };
  const flyingType = () => JET_TYPES[line[Math.max(0, flyingSlot)].kind];

  let exitInfo: { pos: THREE.Vector3; vel: THREE.Vector3 } | null = null;

  const board = (slot: number) => {
    flyingSlot = slot;
    state = lineUp(slot);
    camFresh = true;
    smokeOn = true;
    events.push({ type: "board", kind: line[slot].kind, livery: liveryOf(line[slot])?.name ?? null });
    labels[slot].visible = false;
    rings[slot].material = ringOff;
    startAudio();
    if (whine) {
      const snd = JET_TYPES[line[slot].kind].sound;
      whine.type = snd === "prop" ? "square" : snd === "ion" ? "sine" : "sawtooth";
    }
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
    // A jet set down safely goes back to its spot with the ground crew; one
    // that crashed, or that you bailed out of, is gone for a while.
    if (reason === "crash" || airborne) lose(flyingSlot);
    if (reason === "exit" && airborne) {
      // Leave an empty copy flying on; it pops a moment later (see update).
      if (ghost) group.remove(ghost.root);
      const j = parkedJets[flyingSlot];
      const root = j.root.clone();
      root.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && o.userData.on !== undefined) o.visible = false;
      });
      group.add(root);
      ghost = { root, pos: state.pos.clone(), q: state.q.clone(), speed: Math.max(25, state.speed * 0.8), t: 0 };
    }
    labels[flyingSlot].visible = true;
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
    entrance: new THREE.Vector3(fx, DOCK.top + 0.1, DOCK.end - 5),
    carrier: carrier.landing.clone(),

    tender(player) {
      if (player.distanceTo(fieldTender) < 8) return carrier.landing.clone();
      if (player.distanceTo(carrier.landing) < 6) return fieldTender.clone();
      return null;
    },

    update(dt, ctx) {
      // P held long enough in the air: pull the handle, as E used to on a tap.
      if (ejectProgress() >= 1) {
        ejectFrom = 0;
        land("exit");
      }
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
      carrier.update(dt);
      // The ground crew brings up replacements.
      refillCheck -= dt;
      if (refillCheck <= 0) {
        refillCheck = 1;
        const changed = refill(line, Date.now(), Math.random);
        if (changed.length) {
          save();
          changed.forEach((i) => {
            if (i !== flyingSlot) placeParked(i);
          });
          events.push({ type: "restock", kind: line[changed[0]].kind });
        }
      }
      // And swaps one parked jet now and then, never one you are flying or
      // standing beside, so the Angels turn up from time to time.
      rotateIn -= dt;
      if (rotateIn <= 0) {
        rotateIn = ROTATE_S;
        const eye = ctx.camera.position;
        const swapped = rotate(line, Math.random, (i) => i >= GUEST || i === flyingSlot || Math.hypot(eye.x - slots[i].x, eye.z - slots[i].z) < 45);
        if (swapped >= 0) {
          save();
          placeParked(swapped);
          events.push({ type: "restock", kind: line[swapped].kind });
        }
      }
      let lock: THREE.Vector3 | null = null;
      fadeIn = Math.max(0, fadeIn - dt);
      let ringFed = false;
      if (state && flyingSlot >= 0 && wreck) {
        // The crash, playing out.
        const w = wreck;
        const j = parkedJets[flyingSlot];
        w.t += dt;
        if (!w.popped) {
          w.vel.y -= 22 * dt;
          w.pos.addScaledVector(w.vel, dt);
          ghostQ.setFromEuler(new THREE.Euler(w.spin.x * dt, w.spin.y * dt, w.spin.z * dt));
          state.q.multiply(ghostQ);
          writeJet(j.root, w.pos, state.q);
          j.gear.visible = false;
          const fl = Math.max(0, opts.floor(w.pos.x, w.pos.z, w.pos.y + 1));
          if ((w.t > 0.35 && w.pos.y < fl + 1) || w.t > 2.0) {
            // Down for good: the second, bigger pop, and the jet is gone.
            w.pos.y = Math.max(w.pos.y, fl + 0.5);
            const wet = w.pos.y < 3 && opts.wet(w.pos.x, w.pos.z);
            const st = w.style === "boing" ? "boing" : wet ? "splash" : "kaboom";
            booms.boom(st, w.pos.x, w.pos.y + 1, w.pos.z, 1.25);
            boomSound(st);
            j.root.visible = false;
            w.popped = true;
          }
        }
        // The camera swings slowly round the wreck, a little way off and up.
        w.ang += dt * 0.35;
        w.look.lerp(w.pos, Math.min(1, dt * 3));
        const want = tail.set(Math.sin(w.ang) * 30, 13, Math.cos(w.ang) * 30).add(w.look);
        want.y = Math.max(want.y, Math.max(0, opts.floor(want.x, want.z, want.y)) + 4);
        camEye.lerp(want, Math.min(1, dt * 1.6));
        camLook.lerp(w.look, Math.min(1, dt * 4));
        camUp.lerp(Y_UP, Math.min(1, dt * 3)).normalize();
        camFov += (55 - camFov) * Math.min(1, dt * 2);
        lock = w.pos.clone();
        if (w.t >= WRECK_S) {
          wreck = null;
          land("crash");
          crashCool = 1.5;
          fadeIn = FADE_IN;
          lock = null;
        }
      } else if (state && flyingSlot >= 0) {
        lastInput = ctx.input;
        ringFrom.copy(state.pos);
        let out = stepJet(state, ctx.input, world, dt, flyingType().spec);
        if (!state.rolling) {
          skyRings.update(dt, ringFrom, state.pos);
          dogVel.set(0, 0, 1).applyQuaternion(state.q).multiplyScalar(state.speed);
          // Shot down by the Rascals: the same crash, just in mid-air.
          if (dogfight.update(dt, { pos: state.pos, vel: dogVel }) && out !== "splash") out = "crash";
          ringFed = true;
        }
        const j = parkedJets[flyingSlot];
        if (out === "crash" || out === "splash") {
          countActivity("city", out === "splash" ? "jet_splash" : "jet_crash");
          const style = wreckStyle(state.pos.x, state.pos.y, state.pos.z, out === "splash");
          booms.boom(style, state.pos.x, state.pos.y + 1, state.pos.z, 1);
          boomSound(style);
          events.push({ type: "crash", x: state.pos.x, y: state.pos.y, z: state.pos.z, wet: out === "splash", kind: line[flyingSlot].kind, style });
          // Bounce back off whatever it hit, spinning, and watch it go.
          const back = tail.set(0, 0, 1).applyQuaternion(state.q).multiplyScalar(-Math.min(30, state.speed * 0.3));
          wreck = {
            t: 0,
            style,
            pos: state.pos.clone(),
            vel: back.clone().setY(style === "splash" ? 9 : 16),
            spin: new THREE.Vector3(rand(-5, 5), rand(-6, 6), rand(-8, 8)),
            popped: false,
            look: state.pos.clone(),
            ang: Math.atan2(camEye.x - state.pos.x, camEye.z - state.pos.z),
          };
          flameOn(false, 0, dt);
          lock = state.pos.clone();
        } else {
          if (out === "liftoff" || out === "touchdown") events.push({ type: out });
          if (out === "touchdown") countActivity("city", "jet_landing");
          writeJet(j.root, state.pos, state.q);
          j.gear.visible = state.rolling || state.pos.y - world.floor(state.pos.x, state.pos.z, state.pos.y) < 12;
          flameOn(true, ctx.input.burner, dt);
          lock = state.pos.clone().setY(state.pos.y - 0.4);
          // Smoke from the flown jet, when it is on and we are airborne.
          const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(state.q);
          tail.copy(state.pos).addScaledVector(fwd, -flyingType().tail);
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
      // The rings only hang in the sky for somebody in an aircraft (Jack,
      // Dec 22 2026: from the ground they were just clutter over the bay).
      skyRings.group.visible = !!state && flyingSlot >= 0;
      if (!ringFed) {
        skyRings.update(dt, null, null);
        dogfight.update(dt, null);
      }
      if (!state) playerPuff.set(Infinity, 0, 0);
      // Blasters: about seven bolts a second, from each gun in turn.
      gunCool = Math.max(0, gunCool - dt);
      if (state && flyingSlot >= 0 && ctx.input.fire && gunCool <= 0) {
        const t = flyingType();
        const bl = BLASTERS[t.blaster ?? "twin"];
        gunCool = bl.cool;
        const gun = t.guns[gunNext++ % t.guns.length];
        if (bl.fan) {
          for (const a of [-bl.fan, 0, bl.fan]) {
            fanQ.setFromAxisAngle(fanAxis, a);
            aimQ.copy(state.q).multiply(fanQ);
            lasers.fire(state.pos, aimQ, state.speed, gun, t.bolt, bl.size);
          }
        } else {
          lasers.fire(state.pos, state.q, state.speed, gun, t.bolt, bl.size);
        }
        pew(t.bolt, bl.size);
        shotsFired++;
      }
      for (const h of lasers.update(dt)) {
        if (h.type === "drone") {
          booms.boom("pow", h.x, h.y, h.z, 1);
          boomSound("pow");
          events.push({ ...h, count: ++dronesDown });
        } else if (h.type === "target") {
          booms.boom("kaboom", h.x, h.y, h.z, 1.1);
          boomSound("kaboom");
          dogfight.hit(h.index);
        } else {
          booms.boom("zap", h.x, h.y, h.z, 1);
        }
      }
      // The empty jet after an eject: noses over, rolls, and pops.
      if (ghost) {
        ghost.t += dt;
        ghostQ.setFromAxisAngle(ghostAxisX, dt * 0.55);
        ghost.q.multiply(ghostQ);
        ghostQ.setFromAxisAngle(ghostAxisZ, dt * 2.4);
        ghost.q.multiply(ghostQ);
        const f = tail.set(0, 0, 1).applyQuaternion(ghost.q);
        ghost.pos.addScaledVector(f, ghost.speed * dt);
        ghost.pos.y -= dt * 6 * ghost.t;
        ghost.root.position.copy(ghost.pos);
        ghost.root.quaternion.copy(ghost.q);
        const fl = Math.max(0, opts.floor(ghost.pos.x, ghost.pos.z, ghost.pos.y + 1));
        if (ghost.t > 1.6 || ghost.pos.y < fl + 1.5 || opts.blocked(ghost.pos.x, ghost.pos.z, ghost.pos.y)) {
          const wet = ghost.pos.y < 3 && opts.wet(ghost.pos.x, ghost.pos.z);
          const style = wreckStyle(ghost.pos.x, ghost.pos.y, ghost.pos.z, wet);
          booms.boom(style, ghost.pos.x, ghost.pos.y, ghost.pos.z, 1);
          boomSound(style);
          events.push({ type: "ghostBoom", style });
          group.remove(ghost.root);
          ghost = null;
        }
      }
      booms.update(dt);
      smoke.update(dt, ctx.camera);
      updateAudio(dt);
      return lock;
    },

    act(player) {
      if (wreck) {
        // Impatient: skip to the fade.
        wreck.t = Math.max(wreck.t, WRECK_S - FADE_OUT);
        return true;
      }
      if (state) {
        if (state.rolling) land("exit");
        // In the air E is no longer the eject handle: one tap of a key beside
        // W is far too easy. It still swallows the press and says what is.
        else ejectHintUntil = performance.now() + EJECT_HINT_MS;
        return true;
      }
      if (crashCool > 0) return false;
      const s = nearestSlot(player);
      if (s < 0) return false;
      board(s);
      return true;
    },

    holdEject(on) {
      if (!on) ejectFrom = 0;
      else if (!ejectFrom && state && !state.rolling && !wreck) ejectFrom = performance.now();
    },

    airborne: () => !!state && !state.rolling && !wreck,

    toggleSmoke() {
      smokeOn = !smokeOn;
    },

    flying: () => !!state,

    localPose: () =>
      state && !wreck
        ? {
            k: line[Math.max(0, flyingSlot)].kind,
            p: line[Math.max(0, flyingSlot)].paint ?? 0,
            q: [state.q.x, state.q.y, state.q.z, state.q.w],
            b: Math.round(lastBurner * 10) / 10,
          }
        : null,

    syncRemote(dt, list) {
      const seen = new Set<string>();
      for (const r of list) {
        if (!(r.k in JET_TYPES)) continue;
        seen.add(r.id);
        let e = remoteJets.get(r.id);
        if (!e) {
          e = { jet: makeJet(true), key: "", init: false };
          remoteJets.set(r.id, e);
        }
        const key = r.k + ":" + r.p;
        if (e.key !== key) {
          e.key = key;
          dress(e.jet, { kind: r.k as JetKind, paint: r.p || undefined, readyAt: 0 });
        }
        const root = e.jet.root;
        root.visible = true;
        e.jet.gear.visible = false;
        // The ghost's position is the pilot's feet, 0.4 m under the jet.
        root.position.set(r.x, r.y + 0.4, r.z);
        remoteQ.set(r.q[0], r.q[1], r.q[2], r.q[3]);
        if (remoteQ.lengthSq() < 0.5) remoteQ.identity();
        remoteQ.normalize();
        if (!e.init) { root.quaternion.copy(remoteQ); e.init = true; }
        else root.quaternion.slerp(remoteQ, 1 - Math.pow(0.001, dt));
        const ion = JET_TYPES[r.k as JetKind].sound === "ion";
        for (const f of e.jet.flames) {
          f.visible = !!f.userData.on && (ion || r.b > 0.05);
          const sx = f.scale.x;
          f.scale.set(sx, sx, 0.5 + r.b * 0.8 + (ion ? 0.35 : 0) + Math.random() * 0.15);
        }
        if (e.jet.prop && e.jet.prop.visible) e.jet.prop.rotation.z += dt * (40 + r.b * 30);
      }
      for (const [id, e] of remoteJets) {
        if (seen.has(id)) continue;
        group.remove(e.jet.root);
        remoteJets.delete(id);
      }
    },

    ui(player) {
      return {
        near: !state && nearestSlot(player) >= 0,
        nearJet: (() => {
          if (state) return null;
          const i = nearestSlot(player);
          if (i < 0) return null;
          const t = JET_TYPES[line[i].kind];
          const liv = liveryOf(line[i]);
          return { name: t.name, rarity: t.rarity, blurb: t.blurb, livery: liv?.name ?? null };
        })(),
        restockIn: state ? null : nearestSlot(player) >= 0 ? null : emptyNear(player),
        jetName: state ? flyingType().name : null,
        fade: wreck ? Math.max(0, Math.min(1, (wreck.t - (WRECK_S - FADE_OUT)) / FADE_OUT)) : fadeIn / FADE_IN,
        wrecked: !!wreck,
        rings: skyRings.ui(),
        dogfight: dogfight.active()
          ? { hp: dogfight.hp(), max: dogfight.level().hp, left: dogfight.live().filter((r) => r.alive).length, level: dogfight.level().n, name: dogfight.level().name, boss: dogfight.bossHp() }
          : null,
        dogLevel: { n: dogfight.level().n, name: dogfight.level().name, unlocked: dogfight.unlocked() },
        flying: !!state,
        rolling: !!state?.rolling,
        eject: ejectProgress(),
        ejectHint: !!state && !state.rolling && performance.now() < ejectHintUntil,
        speed: state ? Math.round(state.speed * 1.944) : 0,
        alt: state ? Math.round((state.pos.y - GEAR) * 3.28) : 0,
        smoke: smokeOn,
        burner: !!state && lastInput.burner > 0.5,
        tender: state ? null : api.tender(player) ? (player.z > CARRIER.bow - 20 ? "field" : "carrier") : null,
        showOn: showClock(showSeconds()) < SHOW_LEN,
      };
    },

    cameraShot(first) {
      if (!state) return null;
      if (first) {
        // Just over the canopy, so the nose is in the picture.
        shot.up.set(0, 1, 0).applyQuaternion(state.q);
        shot.look.set(0, 0, 1).applyQuaternion(state.q);
        shot.eye.copy(state.pos).addScaledVector(shot.up, 1.5).addScaledVector(shot.look, 1.8);
        shot.look.multiplyScalar(30).add(shot.eye).addScaledVector(shot.up, -1.5);
        shot.fov = camFov + 8;
        return shot;
      }
      shot.eye.copy(camEye);
      shot.look.copy(camLook);
      shot.up.copy(camUp);
      shot.fov = camFov;
      return shot;
    },

    stow() {
      if (!state || flyingSlot < 0) return;
      labels[flyingSlot].visible = true;
      placeParked(flyingSlot);
      flyingSlot = -1;
      state = null;
    },

    launch(kind, paint, at, yaw, speed, home) {
      if (state || wreck) return false;
      line[GUEST] = { kind, paint, readyAt: NEVER };
      slots[GUEST].home.copy(home);
      placeParked(GUEST);
      board(GUEST);
      parkedJets[GUEST].root.visible = true;
      state!.pos.copy(at);
      state!.q.setFromAxisAngle(Y_UP, yaw);
      state!.speed = speed;
      state!.rolling = false;
      return true;
    },

    toggleDogfight() {
      if (dogfight.active()) {
        dogfight.stop();
        return false;
      }
      if (!state || state.rolling || wreck) return false;
      dogfight.start(state.pos, dogVel.set(0, 0, 1).applyQuaternion(state.q).setY(0).normalize());
      return true;
    },

    stepDogfightLevel(delta: number) {
      return dogfight.setLevel(dogfight.level().n + delta);
    },

    events() {
      events.push(...skyRings.events(), ...dogfight.events());
      return events.splice(0, events.length);
    },

    exitPoint() {
      const e = exitInfo;
      exitInfo = null;
      return e;
    },

    dev: {
      shots: () => shotsFired,
      eject: () => {
        ejectFrom = 0;
        if (state && !wreck) land("exit");
      },
      state: () => ({
        flying: !!state,
        wrecked: !!wreck,
        wreckT: wreck?.t ?? 0,
        slot: flyingSlot,
        kind: flyingSlot >= 0 ? line[flyingSlot].kind : null,
        rolling: state?.rolling ?? null,
        pos: state ? state.pos.toArray() : null,
        speed: state?.speed ?? 0,
        bank: state ? bankOf(state.q) : 0,
        smoke: smoke.live(),
        lap: LAP,
        diamond: diamond.map((j) => j.root.position.toArray().map((v) => Math.round(v))),
      }),
      board: (i) => {
        if (state) return;
        const k = i ?? line.findIndex((sp) => !sp.readyAt);
        if (k >= 0 && !line[k].readyAt) board(k);
      },
      line: (kinds, paints) => {
        if (kinds) {
          kinds.forEach((k, i) => {
            if (i < GUEST) line[i] = { kind: k, paint: paints?.[i] ?? 0, readyAt: 0 };
          });
          save();
          slots.forEach((_, i) => i !== flyingSlot && placeParked(i));
        }
        return line.slice(0, GUEST).map((sp) => ({ ...sp }));
      },
      spots: () => slots.slice(0, GUEST).map((sl) => [sl.x, sl.top, sl.z]),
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
      drones: () => lasers.drones(),
      boom: (style, x, y, z) => booms.boom(style, x, y, z, 1),
      booms: () => ({ ...booms.live(), ghost: !!ghost }),
      rings: () => ({ course: skyRings.course(), ui: skyRings.ui(), best: skyRings.best() }),
      dogfight: () => ({ on: dogfight.active(), hp: dogfight.hp(), level: dogfight.level().n, unlocked: dogfight.unlocked(), rascals: dogfight.live() }),
      dogLevel: (n: number) => {
        if (n > dogfight.unlocked()) dogfight.unlockTo(n);
        return dogfight.setLevel(n);
      },
    },

    dispose() {
      skyRings.dispose();
      dogfight.dispose();
      lasers.dispose();
      booms.dispose();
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
