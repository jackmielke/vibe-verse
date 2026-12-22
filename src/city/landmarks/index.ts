/**
 * Landmarks — the Space Needle, the Empire State Building, the Eiffel
 * Tower and the CN Tower, standing in Vibe City's district.
 *
 * ## Where they stand
 *
 * Each one owns real blocks. `LANDMARK_RESERVE` is handed to `buildDistrict`,
 * which leaves those blocks empty (and keeps the rest of the city exactly as
 * it was; see `reserve` there). The Empire State is in the tall core north
 * west of the plaza, the Needle east of it in a park, and the Eiffel Tower
 * straddles the crossroads south of the plaza with a leg in each of four
 * blocks and the traffic going under its arches. The CN Tower (`cnTower.ts`)
 * has a block of its own on the north side, the tallest thing on the plate
 * and still under the ceiling Vibe Air flies over.
 *
 * ## What you can do there
 *
 * Walk up to anything with a prompt and press E (or tap the pill):
 *
 *  - ride an elevator. The Needle's two glass cars run up the outside of the
 *    core; the Eiffel's lifts climb a leg to the second platform, and the
 *    central lift goes on to the summit; the Empire State's express elevator
 *    is drawn by the HUD, with the brass floor dial, because its shaft is
 *    inside a solid tower.
 *  - look through the coin binoculars on each deck. The camera goes to the
 *    eyepiece, zoomed, and dragging looks around. Each set is pointed at one
 *    of the other landmarks.
 *  - stand on the Loupe at the top of the Needle, which turns.
 *  - kick the ball about on the soccer pitch at Vibe Commons, the park on
 *    the west side (`park.ts`).
 *  - take a boat out from Vibe Marina in the north-east bay (`marina.ts`,
 *    numbers in `src/city/marina/layout.ts`): the speedboat, the hydroplanes
 *    or the Mielke Way. E at the boat, W/S throttle, A/D steer, E to step off.
 *
 * ## How the player is moved
 *
 * There are no moving collision boxes in this world, so a rider is not
 * carried by physics. `update()` returns a position; the city puts the
 * player's feet there after its own physics step every frame and zeroes
 * their velocity. A ride ends by returning the exit point once.
 */
import * as THREE from "three";
import type { WorldBox } from "@/components/city/cardboardIsland";
import type { Elevator, LandmarkKey, Station, Viewer } from "./common";
import { buildEmpireState } from "./empireState";
import { buildSpaceNeedle } from "./spaceNeedle";
import { buildEiffel } from "./eiffel";
import { buildCnTower } from "./cnTower";
import { buildPark } from "./park";
import { buildMarina, type Boat } from "./marina";
import { GRAND, HOMES } from "@/city/marina/layout";
import type { MatchEvent, MatchUi } from "./match";
import type { Bench } from "../seats";

export type { LandmarkKey } from "./common";

/** Grid cells the landmarks take (9×9 district, plaza at 4,4). */
export const LANDMARK_RESERVE: Array<{ gx: number; gz: number; ground: "park" | "pave"; trees: boolean }> = [
  { gx: 3, gz: 2, ground: "pave", trees: false }, // Empire State
  { gx: 6, gz: 3, ground: "park", trees: true }, // Space Needle
  { gx: 4, gz: 6, ground: "park", trees: true }, // Eiffel Tower, four blocks
  { gx: 5, gz: 6, ground: "park", trees: true },
  { gx: 4, gz: 7, ground: "park", trees: true },
  { gx: 5, gz: 7, ground: "park", trees: true },
  { gx: 1, gz: 6, ground: "park", trees: false }, // Vibe Commons: soccer pitch
  { gx: 2, gz: 6, ground: "park", trees: false }, // Vibe Commons: gardens
  { gx: 1, gz: 1, ground: "pave", trees: false }, // CN Tower
];


export interface LandmarkUi {
  prompt: { emoji: string; label: string } | null;
  /** Up an elevator: which landmark, and how high you are. */
  ride: { name: string; altitude: number; up: boolean; readout?: string } | null;
  /** The Empire State's express elevator, which the HUD draws. */
  express: { up: boolean; progress: number } | null;
  viewing: boolean;
  /** At a boat's helm: the HUD shows the touch helm on a phone. */
  helm: boolean;
  /** The Vibe Commons Cup, while a match is on. */
  match?: MatchUi | null;
}

export interface LandmarkEvent {
  type: "depart" | "arrive";
  key: LandmarkKey;
  title?: string;
  description?: string;
}

export interface LandmarkSite {
  key: LandmarkKey;
  name: string;
  /** At the foot, for "take me to the Eiffel Tower". */
  entrance: THREE.Vector3;
  deck: THREE.Vector3;
  aliases: string[];
}

export interface Landmarks {
  group: THREE.Group;
  sites: LandmarkSite[];
  /** Benches to sit on (the park's), for src/city/seats.ts. */
  benches: Bench[];
  /**
   * Advance everything. Returns where the player's feet must be this frame,
   * or null to leave them to physics.
   */
  update(
    dt: number,
    now: number,
    ctx: { player: THREE.Vector3; grounded: boolean; busy: boolean; swimming?: boolean; throttle?: number; steer?: number },
  ): THREE.Vector3 | null;
  /** At the helm: the chase-camera yaw to ease toward, so the view follows the bow. */
  followYaw(): number | null;
  /** Locked to a ride of some kind (an elevator, the boat, the binoculars). */
  holding(): boolean;
  /** The phone helm's throttle and wheel, added to the keys and the stick. */
  setTouchHelm(throttle: number, steer: number): void;
  /** E pressed. Returns true if it did something. */
  act(): boolean;
  ui(): LandmarkUi;
  /** Where a `?spawn=` link for a landmark lands you, and which way the camera faces. */
  spawnAt(key: LandmarkKey): { pos: THREE.Vector3; yaw: number } | null;
  /** Inside the Empire State lobby, where the chase camera must come in close. */
  indoors(p: THREE.Vector3): boolean;
  /** Riding or looking: the camera, if the landmarks want it. */
  cameraShot(camYaw: number, camPitch: number): { eye: THREE.Vector3; look: THREE.Vector3; fov: number } | null;
  setDay(day: boolean): void;
  /** Christmas: the holiday tree on the Space Needle's roof. */
  setHoliday(christmas: boolean): void;
  onEvent(cb: (e: LandmarkEvent) => void): void;
  /** Surfaces the snow can settle on. */
  snowMaterials: THREE.Material[];
  /** Dev: the spots a screenshot script needs. */
  devSites(): unknown[];
  /** Dev: hold the camera on a scripted shot (null to release). */
  devShot(shot: { eye: number[]; look: number[]; fov?: number } | null): void;
  /** Dev: put the boat at the helm somewhere, and read the race. */
  devBoat(at?: [number, number, number]): { race: unknown; boat: number[] | null };
  /** A match is on: the player's top speed, m/s, or null for no limit. */
  speedCap(): number | null;
  /** Dev: the Vibe Commons Cup ("start", "stop", "clock", "shoot"). */
  devMatch(op?: string, arg?: number): unknown;
  /** Dev: the soccer ball. */
  devBall(kick?: [number, number, number, number]): { ball: number[]; score: [number, number] };
  dispose(): void;
}

type Ride =
  | { kind: "lift"; e: Elevator; key: LandmarkKey; name: string; up: boolean }
  | { kind: "express"; up: boolean; t: number; dur: number; hold: THREE.Vector3; exit: THREE.Vector3 }
  | { kind: "view"; v: Viewer; hold: THREE.Vector3; yaw0: number | null; pitch0: number }
  | { kind: "boat"; b: Boat };

export function buildLandmarks(opts: { boxes: WorldBox[]; pitch: number; lowDetail: boolean }): Landmarks {
  const { boxes, pitch } = opts;
  const cell = (g: number) => (g - 4) * pitch;
  const group = new THREE.Group();
  group.name = "landmarks";

  const ES = { x: cell(3), z: cell(2) };
  const SN = { x: cell(6), z: cell(3) };
  const EF = { x: (cell(4) + cell(5)) / 2, z: (cell(6) + cell(7)) / 2 };
  const ang = (from: { x: number; z: number }, to: { x: number; z: number }) => Math.atan2(to.z - from.z, to.x - from.x);
  const PLAZA = { x: 0, z: 0 };
  const ISLAND = { x: 330, z: -30 };

  const empire = buildEmpireState({ boxes, cx: ES.x, cz: ES.z, lowDetail: opts.lowDetail });
  const needle = buildSpaceNeedle({
    boxes,
    cx: SN.x,
    cz: SN.z,
    lowDetail: opts.lowDetail,
    faceAngle: ang(SN, PLAZA),
    lookAt: [ang(SN, ES), ang(SN, EF), ang(SN, ISLAND)],
  });
  const eiffel = buildEiffel({
    boxes,
    cx: EF.x,
    cz: EF.z,
    lowDetail: opts.lowDetail,
    lookAt: [ang(EF, ES), ang(EF, SN), Math.PI / 2],
  });
  const CN = { x: cell(1), z: cell(1) };
  const cn = buildCnTower({
    boxes,
    cx: CN.x,
    cz: CN.z,
    lowDetail: opts.lowDetail,
    faceAngle: ang(CN, PLAZA),
    lookAt: [ang(CN, ES), ang(CN, SN), ang(CN, ISLAND)],
  });
  const park = buildPark({ boxes, pitchAt: { x: cell(1), z: cell(6) }, gardenAt: { x: cell(2), z: cell(6) }, lowDetail: opts.lowDetail });
  const marina = buildMarina({ boxes, lowDetail: opts.lowDetail });
  group.add(empire.group, needle.group, eiffel.group, cn.group, park.group, marina.group);

  const listeners: Array<(e: LandmarkEvent) => void> = [];
  const emit = (e: LandmarkEvent) => listeners.forEach((l) => l(e));

  let ride: Ride | null = null;
  /** A position to put the player at once, at the end of a ride. */
  let release: THREE.Vector3 | null = null;
  let devShot: { eye: THREE.Vector3; look: THREE.Vector3; fov: number } | null = null;
  const player = new THREE.Vector3();
  let busy = false;
  let swimming = false;
  let throttle = 0;
  let steer = 0;

  // ---- Elevators -----------------------------------------------------------
  type Lift = { e: Elevator; key: LandmarkKey; name: string; up: string; down: string; arriveTop?: () => LandmarkEvent; arriveBottom?: () => LandmarkEvent };
  const lifts: Lift[] = [
    ...needle.elevators.map<Lift>((e) => ({
      e,
      key: "needle",
      name: "Space Needle",
      up: "Ride the glass elevator up",
      down: "Ride down to the street",
      arriveTop: () => ({
        type: "arrive",
        key: "needle",
        title: "🚀 Space Needle · 104 m",
        description: "Step onto the Loupe: the glass floor turns. Binoculars are out on the open-air deck.",
      }),
    })),
    ...eiffel.elevators.map<Lift>((e) =>
      e === eiffel.central
        ? {
            e,
            key: "eiffel",
            name: "Tour Eiffel",
            up: "Central lift to the summit",
            down: "Lift down to the 2nd floor",
            arriveTop: () => {
              eiffel.sparkle();
              return {
                type: "arrive",
                key: "eiffel",
                title: "🥂 Le Sommet · 111 m",
                description: "Champagne bar inside, binoculars outside. After dark the whole tower sparkles.",
              };
            },
          }
        : {
            e,
            key: "eiffel",
            name: "Tour Eiffel",
            up: "Ride the lift up the leg",
            down: "Ride down to the ground",
            arriveTop: () => ({
              type: "arrive",
              key: "eiffel",
              title: "🗼 Deuxième étage · 46 m",
              description: "Cross the little bridge to the central lift for the summit.",
            }),
          },
    ),
    ...cn.elevators.map<Lift>((e) => ({
      e,
      key: "cntower",
      name: "CN Tower",
      up: "Ride the glass elevator up",
      down: "Ride down to the street",
      arriveTop: () => ({
        type: "arrive",
        key: "cntower",
        title: "🍁 CN Tower · 100 m",
        description: "The Glass Floor is round the far side. Gear up for the EdgeWalk at the red door.",
      }),
    })),
    {
      e: cn.sky,
      key: "cntower",
      name: "CN Tower",
      up: "Up to the SkyPod",
      down: "Down to the main pod",
      arriveTop: () => ({ type: "arrive", key: "cntower", title: "🛰️ SkyPod · 131 m", description: "The highest deck in the city. The binoculars look out to Vibe Island." }),
    },
  ];
  for (const l of lifts) {
    l.e.onArrive = (top, rider) => {
      if (!rider || ride?.kind !== "lift" || ride.e !== l.e) return;
      release = l.e.exits[top ? 1 : 0].clone();
      ride = null;
      const ev = top ? l.arriveTop?.() : l.arriveBottom?.();
      emit(ev ?? { type: "arrive", key: l.key });
    };
  }

  /** The two landings of every lift as stations. */
  const stations: Station[] = [];
  for (const l of lifts) {
    for (const end of [0, 1] as const) {
      const pos = l.e.pointAt(end === 0 ? 0 : l.e.total, new THREE.Vector3()).add(l.e.origin);
      const here = () => l.e.at === end && !l.e.moving;
      stations.push({
        id: `${l.e.id}-${end}`,
        get label() {
          if (l.e.moving) return "Elevator on its way…";
          return here() ? (end === 0 ? l.up : l.down) : "Call the elevator";
        },
        emoji: "🛗",
        pos,
        radius: 1.5,
        height: 2.5,
        act() {
          if (l.e.moving) return;
          if (here()) {
            ride = { kind: "lift", e: l.e, key: l.key, name: l.name, up: end === 0 };
            l.e.go(true);
            emit({ type: "depart", key: l.key });
          } else {
            l.e.go(false);
          }
        },
      });
    }
  }

  // The Empire State express elevator.
  const EXPRESS_S = 7.5;
  stations.push(
    {
      id: "empire-express-up",
      label: "Express elevator to the 86th floor",
      emoji: "🛗",
      pos: empire.lift.bottom,
      radius: 1.8,
      height: 2.5,
      act() {
        ride = { kind: "express", up: true, t: 0, dur: EXPRESS_S, hold: empire.lift.bottom.clone(), exit: empire.lift.topExit.clone() };
        emit({ type: "depart", key: "empire" });
      },
    },
    {
      id: "empire-express-down",
      label: "Elevator down to the lobby",
      emoji: "🛗",
      pos: empire.lift.top,
      radius: 1.6,
      height: 2.5,
      act() {
        ride = { kind: "express", up: false, t: 0, dur: EXPRESS_S * 0.8, hold: empire.lift.top.clone(), exit: empire.lift.bottomExit.clone() };
        emit({ type: "depart", key: "empire" });
      },
    },
  );

  // The EdgeWalk: out onto the ledge and back in.
  cn.onGo = (to, edge) => {
    if (ride) return;
    release = to;
    emit(
      edge
        ? { type: "arrive", key: "cntower", title: "🧗 EdgeWalk · 108 m", description: "You're clipped to the rail overhead. Walk the ledge all the way round; the harness won't let you fall." }
        : { type: "depart", key: "cntower" },
    );
  };
  stations.push(...cn.stations.filter((s) => !s.id.includes("scope")));

  // Binoculars.
  const viewers = [...empire.viewers, ...needle.viewers, ...eiffel.viewers, ...cn.viewers];
  for (const v of viewers) {
    v.station.act = () => {
      ride = { kind: "view", v, hold: v.station.pos.clone().setY(v.station.pos.y + 0.05), yaw0: null, pitch0: 0 };
    };
    stations.push(v.station);
  }

  // The boats: board one from a pier or out of the water.
  const boats = marina.boats;
  /** Is the player on a boat's deck or within `pad` of her hull (her length by her beam, turned)? */
  const nearHull = (b: Boat, pad: number) => {
    const dx = player.x - b.x;
    const dz = player.z - b.z;
    const s = Math.sin(b.yaw);
    const k = Math.cos(b.yaw);
    return Math.abs(dx * s + dz * k) < b.spec.length / 2 + pad && Math.abs(dx * k - dz * s) < (b.spec.beam ?? 3) / 2 + pad;
  };
  const boatSpots = new Map<Boat, THREE.Vector3>();
  for (const b of boats) {
    const spot = new THREE.Vector3();
    boatSpots.set(b, spot);
    const hydro = b.id.startsWith("hydro");
    const yacht = b.id === "mielke";
    const kind = b.spec.kind;
    const fleet = b.id.startsWith("fleet");
    // A solid boat is boarded from anywhere aboard or right alongside: the
    // spot is her middle, and the reach covers her length.
    const aboard = !!b.spec.slabs;
    const fleetEmoji = kind === "sail" ? "⛵" : kind === "superyacht" ? "🛳️" : "🛥️";
    stations.push({
      id: `marina-${b.id}`,
      label: hydro ? `Race the hydroplane ${b.spec.name}` : yacht ? "Take The Mielke Way out" : fleet ? `Take ${b.spec.name} out` : "Take the speedboat out",
      emoji: hydro ? "🏁" : yacht ? "🛥️" : fleet ? fleetEmoji : "🚤",
      pos: spot,
      radius: hydro ? 4.2 : aboard ? b.spec.length / 2 + 3 : 3.4,
      height: aboard ? 14 : 2.6,
      swim: true,
      available: () => !ride && b.blown <= 0 && (!aboard || nearHull(b, 1.6)),
      act() {
        ride = { kind: "boat", b };
        emit({
          type: "depart",
          key: "marina",
          title: hydro ? `🏁 ${b.spec.name}` : yacht ? "🛥️ The Mielke Way" : fleet ? `${fleetEmoji} ${b.spec.name}` : "🚤 Vibe Runner",
          description: hydro
            ? "Out past the race dock is a loop of orange buoy gates. Go through the start gate to start the clock, take every gate in order, and come back through the start."
            : yacht
              ? "You have the helm up on the flybridge. W and S for the throttles, A and D to steer. She is 21 tonnes: ease her out of the slip, and press E beside a pier to tie up."
              : kind === "superyacht"
                ? "You have the bridge. W and S for the throttles, A and D to steer. She is 40 metres long and turns like it: back her off the breakwater slowly. E steps you off onto her deck."
                : fleet
                  ? "W and S for the throttle, A and D to steer. Back her out of the slip first. E beside a pier ties up, out on the water E steps you off onto her deck."
                  : "W and S for the throttle, A and D to steer. Press E beside a pier to tie up and step off.",
        });
      },
    });
  }
  // The Vibe Commons Cup: E by the scoreboard.
  stations.push({
    id: "park-match",
    label: "Play a match: Vibe Commons Cup",
    emoji: "⚽",
    pos: park.matchSpot,
    radius: 3.2,
    height: 2.5,
    available: () => !park.matchUi(),
    act() {
      emit(matchEvent(park.startMatch()));
    },
  });
  const matchEvent = (e: MatchEvent): LandmarkEvent => ({ type: e.kind === "goal" || e.kind === "full-time" ? "arrive" : "depart", key: "park", title: e.title, description: e.description });
  let touchThrottle = 0;
  let touchSteer = 0;
  const helmBoat = () => (ride?.kind === "boat" ? ride.b : null);
  const boatLanding = () => {
    const b = helmBoat();
    return b ? marina.landing(b.x, b.z, 4.5 + (b.spec.length > 9 ? b.spec.length * 0.45 : 0)) : null;
  };
  const boatReadout = (b: Boat) => {
    const kn = `${Math.round(Math.abs(b.speed) * 1.94)} kn${b.hp < 100 ? ` · hull ${Math.max(0, Math.round(b.hp))}%` : ""}`;
    const r = marina.race();
    if (r.lap === null) return b.id.startsWith("hydro") ? `${kn} · to the start gate` : kn;
    return `${kn} · ${clock(r.lap)} · gate ${r.next === 0 ? r.gates : r.next}/${r.gates}`;
  };
  const clock = (t: number) => {
    const m = Math.floor(t / 60);
    const sec = t - m * 60;
    return `${m}:${sec < 10 ? "0" : ""}${sec.toFixed(1)}`;
  };

  const nearest = (): Station | null => {
    let best: Station | null = null;
    let bestD = Infinity;
    for (const s of stations) {
      if (busy && !(swimming && s.swim)) continue;
      const dy = player.y - s.pos.y;
      if (dy < -0.8 || dy > (s.height ?? 2.5)) continue;
      const d = Math.hypot(player.x - s.pos.x, player.z - s.pos.z);
      if (d < s.radius && d < bestD && (s.available?.() ?? true)) {
        best = s;
        bestD = d;
      }
    }
    return best;
  };

  const altitude = () => {
    if (ride?.kind !== "lift") return 0;
    return Math.round(ride.e.floor.y);
  };

  const exitView = () => {
    if (ride?.kind === "view") {
      release = ride.hold.clone();
      ride = null;
    }
  };

  const FAR = new THREE.Vector3(1e9, 0, 1e9);
  const tmpEye = new THREE.Vector3();
  const tmpLook = new THREE.Vector3();

  return {
    benches: park.benches,
    group,
    sites: [
      {
        key: "empire",
        name: "Empire State Building",
        entrance: new THREE.Vector3(ES.x, 0, ES.z + 14),
        deck: empire.lift.topExit.clone(),
        aliases: ["empire state", "empire state building", "esb", "new york", "86th floor"],
      },
      {
        key: "needle",
        name: "Space Needle",
        entrance: needle.elevators[0].exits[0].clone(),
        deck: needle.elevators[0].exits[1].clone(),
        aliases: ["space needle", "needle", "seattle", "the loupe"],
      },
      {
        key: "eiffel",
        name: "Eiffel Tower",
        entrance: eiffel.elevators[0].exits[0].clone(),
        deck: eiffel.central.exits[1].clone(),
        aliases: ["eiffel", "eiffel tower", "tour eiffel", "paris"],
      },
      {
        key: "cntower",
        name: "CN Tower",
        entrance: cn.spawn.clone(),
        deck: cn.elevators[0].exits[1].clone(),
        aliases: ["cn tower", "cn", "toronto", "canada", "edgewalk", "edge walk", "skypod", "glass floor"],
      },
      {
        key: "park",
        name: "Vibe Commons",
        entrance: park.pitch.clone(),
        deck: park.garden.clone(),
        aliases: ["park", "vibe commons", "soccer", "soccer field", "football", "garden", "fountain"],
      },
      {
        key: "marina",
        name: "Vibe Marina",
        entrance: marina.entrance.clone(),
        deck: new THREE.Vector3(HOMES.mielke.x, 1.5, GRAND.z0 + 6),
        aliases: ["marina", "boat", "speedboat", "harbour", "harbor", "docks", "hydroplane", "boat race", "yacht", "yacht club", "mielke way", "tollycraft", "lighthouse", "breakwater"],
      },
    ],
    update(dt, now, ctx) {
      player.copy(ctx.player);
      busy = ctx.busy;
      swimming = !!ctx.swimming;
      throttle = ctx.throttle ?? 0;
      steer = ctx.steer ?? 0;
      for (const l of lifts) l.e.update(dt);
      const hb = helmBoat();
      const mev = marina.update(
        dt,
        now,
        hb ? { boat: hb, throttle: THREE.MathUtils.clamp(throttle + touchThrottle, -1, 1), steer: THREE.MathUtils.clamp(steer + touchSteer, -1, 1) } : null,
        player,
      );
      for (const b of boats) {
        // A solid boat is boarded from anywhere aboard or alongside: the spot
        // sits low in her middle (the pier, her deck, her roof all count).
        if (b.spec.slabs) boatSpots.get(b)!.set(b.x, -1.2, b.z);
        else boatSpots.get(b)!.set(b.x, b.seat.y - 0.9, b.z);
      }
      if (hb && hb.blown > 0) {
        // The boat blew up under the driver: thrown clear into the water.
        const a = Math.random() * Math.PI * 2;
        release = new THREE.Vector3(hb.x + Math.cos(a) * 5, hb.seat.y - 0.6, hb.z + Math.sin(a) * 5);
        ride = null;
        emit({ type: "arrive", key: "marina", title: "💥 BOOM!", description: `${hb.spec.name} went up in a fireball. You were thrown clear. A new boat will be at the dock in a few seconds.` });
      } else if (mev?.type === "boom") {
        emit({ type: "depart", key: "marina", title: "💥 Boom!", description: `${mev.name} blew up. Ram boats and buoys hard enough and they go off.` });
      }
      if (mev?.type === "start") emit({ type: "depart", key: "marina", title: "🏁 The clock is running", description: "Take every buoy gate in order, then back through the start." });
      else if (mev?.type === "gate") emit({ type: "depart", key: "marina" });
      else if (mev?.type === "lap")
        emit({
          type: "arrive",
          key: "marina",
          title: `🏁 Lap ${clock(mev.time)}`,
          description: mev.best ? "New best lap! The clock is already running on the next one." : `Best ${clock(marina.race().best ?? mev.time)}. Keep going, the next lap has started.`,
        });
      const kick = park.update(dt, now, ctx.player, busy || !!ride);
      if (kick.goal) {
        const [h, a] = park.score();
        emit({ type: "arrive", key: "park", title: "⚽ GOAL!", description: `Vibe Commons FC: Home ${h}, Away ${a}` });
      }
      for (const e of kick.events) emit(matchEvent(e));
      if (kick.place && !ride) release = kick.place;
      empire.update(dt, now, player);
      eiffel.update(dt, now);
      cn.update(dt, now, ctx.player, !ride && !busy);
      // The Loupe turns whoever is on it, unless they are locked to something.
      needle.update(dt, now, ride || busy ? FAR : ctx.player, !ride && !busy && ctx.grounded);

      if (release) {
        const r = release;
        release = null;
        return r;
      }
      if (!ride) return null;
      if (ride.kind === "lift") return ride.e.floor;
      if (ride.kind === "boat") return ride.b.seat;
      if (ride.kind === "express") {
        ride.t += dt;
        if (ride.t >= ride.dur) {
          const exit = ride.exit;
          const up = ride.up;
          ride = null;
          emit(
            up
              ? {
                  type: "arrive",
                  key: "empire",
                  title: "🏙️ 86th Floor Observatory",
                  description: "Walk the terrace all the way round. The blue binoculars at the corners look out over the city.",
                }
              : { type: "arrive", key: "empire" },
          );
          return exit;
        }
        return ride.hold;
      }
      return ride.hold;
    },
    act() {
      if (ride?.kind === "view") {
        exitView();
        return true;
      }
      if (ride?.kind === "boat") {
        const boat = ride.b;
        const land = boatLanding();
        if (land) {
          release = land;
          boat.speed = 0;
        } else if (boat.spec.slabs) {
          // A solid boat: step away from the wheel onto her own deck.
          boat.speed = 0;
          release = boat.seat.clone().setY(boat.seat.y + 0.1);
        } else {
          // Over the side, into the water next to the boat.
          const sx = Math.cos(boat.yaw) * 2.2;
          const sz = -Math.sin(boat.yaw) * 2.2;
          release = new THREE.Vector3(boat.x + sx, boat.seat.y - 0.6, boat.z + sz);
        }
        ride = null;
        emit({ type: "arrive", key: "marina" });
        return true;
      }
      if (ride) return false;
      if (park.matchUi() && !busy) return park.shoot();
      const s = nearest();
      if (!s) return false;
      s.act();
      return true;
    },
    ui() {
      const s = ride ? null : nearest();
      const mu = park.matchUi();
      return {
        match: mu,
        prompt:
          !ride && mu && park.canShoot()
            ? { emoji: "⚽", label: "Shoot" }
            : ride?.kind === "view"
            ? { emoji: "👣", label: "Step back" }
            : ride?.kind === "boat"
              ? boatLanding()
                ? { emoji: "⚓", label: "Tie up and step onto the pier" }
                : { emoji: "🌊", label: "Jump overboard" }
              : s
                ? { emoji: s.emoji, label: s.label }
                : null,
        ride:
          ride?.kind === "lift"
            ? { name: ride.name, altitude: altitude(), up: ride.up }
            : ride?.kind === "boat"
              ? { name: ride.b.spec.name, altitude: 0, up: ride.b.speed >= 0, readout: boatReadout(ride.b) }
              : null,
        express: ride?.kind === "express" ? { up: ride.up, progress: Math.min(1, ride.t / ride.dur) } : null,
        viewing: ride?.kind === "view",
        helm: ride?.kind === "boat",
      };
    },
    setTouchHelm(t, st) {
      touchThrottle = t;
      touchSteer = st;
    },
    followYaw() {
      return ride?.kind === "boat" ? ride.b.yaw + Math.PI : null;
    },
    holding() {
      return !!ride;
    },
    spawnAt(key) {
      if (key === "cntower") return { pos: cn.spawn.clone(), yaw: cn.spawnYaw };
      const site = this.sites.find((s) => s.key === key);
      return site ? { pos: site.entrance.clone(), yaw: 0 } : null;
    },
    indoors(p) {
      return empire.indoors(p) || eiffel.indoors(p) || cn.indoors(p);
    },
    cameraShot(camYaw, camPitch) {
      if (devShot) return devShot;
      if (ride?.kind !== "view") return null;
      if (ride.yaw0 === null) {
        ride.yaw0 = camYaw;
        ride.pitch0 = camPitch;
      }
      const yaw = ride.v.yaw + (camYaw - ride.yaw0);
      const pitch = THREE.MathUtils.clamp(-0.1 - (camPitch - ride.pitch0) * 0.8, -0.7, 0.45);
      tmpEye.copy(ride.v.eye);
      // The chase camera looks along -(sin yaw, cos yaw); keep that meaning.
      tmpLook.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)).add(tmpEye);
      return { eye: tmpEye, look: tmpLook, fov: 22 };
    },
    setDay(day) {
      empire.setNight(!day);
      needle.setNight(!day);
      eiffel.setNight(!day);
      cn.setNight(!day);
      marina.setNight(!day);
    },
    setHoliday(christmas) {
      needle.setHoliday(christmas);
    },
    onEvent(cb) {
      listeners.push(cb);
    },
    snowMaterials: [...empire.roofs, ...needle.roofs, ...eiffel.roofs, ...cn.roofs, ...marina.roofs],
    devSites() {
      const v = (p: THREE.Vector3) => [p.x, p.y, p.z];
      return [
        {
          key: "empire",
          street: [ES.x + 30, 0.2, ES.z + 60],
          lobby: v(empire.lift.bottomExit.clone().add(new THREE.Vector3(0, 0, 8))),
          car: v(empire.lift.bottom),
          binoculars: v(empire.viewers[0].station.pos),
          eye: [ES.x + 95, 30, ES.z + 150],
          look: [ES.x, 85, ES.z],
        },
        {
          key: "needle",
          street: v(needle.elevators[0].exits[0]),
          car: v(needle.elevators[0].floor),
          binoculars: v(needle.viewers[0].station.pos),
          eye: [SN.x - 110, 25, SN.z + 90],
          look: [SN.x, 62, SN.z],
        },
        {
          key: "eiffel",
          street: v(eiffel.elevators[0].exits[0]),
          car: v(eiffel.elevators[0].floor),
          central: v(eiffel.central.exits[0]),
          binoculars: v(eiffel.viewers[0].station.pos),
          eye: [EF.x - 105, 18, EF.z - 115],
          look: [EF.x, 55, EF.z],
        },
        {
          key: "cntower",
          street: v(cn.spawn),
          car: v(cn.elevators[0].floor),
          pod: v(cn.elevators[0].exits[1]),
          glass: v(cn.glassSpot),
          edgeDoor: v(cn.stations.find((s) => s.id === "cntower-edge-out")!.pos),
          ledge: v(cn.stations.find((s) => s.id === "cntower-edge-in")!.pos),
          sky: v(cn.sky.exits[1]),
          skyCar: v(cn.sky.floor),
          binoculars: v(cn.viewers[0].station.pos),
          eye: [CN.x + 120, 40, CN.z + 130],
          look: [CN.x, 80, CN.z],
        },
        {
          key: "park",
          pitch: v(park.pitch),
          garden: v(park.garden),
          ball: park.ball(),
          eye: [cell(1) + 22, 62, cell(6) + 48],
          look: [cell(1) + 20, 0, cell(6) + 2],
        },
        {
          key: "marina",
          entrance: v(marina.entrance),
          boat: [boats[0].x, boats[0].seat.y, boats[0].z],
          hydro: [boats[2].x, boats[2].seat.y, boats[2].z],
          tHead: [HOMES.mielke.x, 1.6, GRAND.z0 + 4],
          gates: marina.gates(),
          finger: [200, 1.6, -250],
          mielke: [boats[1].x, boats[1].seat.y, boats[1].z],
          eye: [262, 18, -300],
          look: [262, 2, -332],
        },
      ];
    },
    devBoat(at) {
      const b = helmBoat();
      if (b && at) {
        b.x = at[0];
        b.z = at[1];
        b.yaw = at[2];
      }
      return { race: { ...marina.race() }, boat: b ? [b.x, b.z, b.yaw, b.speed] : null };
    },
    speedCap: () => (ride ? null : park.speedCap()),
    devMatch: (op, arg) => park.devMatch(op, arg),
    devBall(k) {
      if (k) park.kick(...k);
      return { ball: park.ball(), score: park.score() };
    },
    devShot(shot) {
      devShot = shot
        ? { eye: new THREE.Vector3(...(shot.eye as [number, number, number])), look: new THREE.Vector3(...(shot.look as [number, number, number])), fov: shot.fov ?? 50 }
        : null;
    },
    dispose() {
      empire.dispose();
      needle.dispose();
      eiffel.dispose();
      cn.dispose();
      park.dispose();
      marina.dispose();
      listeners.length = 0;
    },
  };
}
