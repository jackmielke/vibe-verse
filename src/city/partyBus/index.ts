/**
 * The Party Bus: an open-top double-decker that tours Vibe City on the wall
 * clock, with a light-up dance floor on the roof and Vibey on the decks.
 *
 * Jack (2026-12-04): "Party Bus is also hilarious, where you can hop into the
 * Party Bus with multiple people. I think that's a great place to start."
 *
 * ## How it is shared without being networked
 *
 * Where the bus is comes from `route.ts`, a pure function of `Date.now()`, so
 * every client draws it at the same corner on its own. A rider sends one extra
 * field on the position broadcast they were already sending: `ride`, which is
 * `bus:<x>,<z>`, where they stand on the deck in the bus's own frame.
 * `multiplayer.ts` hands that to `rideAt` here and puts their ghost exactly
 * there, on everybody's copy of the bus, instead of interpolating a point that
 * moves at 8 m/s and trailing it by a body length.
 *
 * ## Riding
 *
 * You are not bolted to a seat: the frame loop moves you with your own input
 * as usual, then `update` takes how far you walked, turns it into the bus's
 * frame, keeps it on the deck, and puts you back on the bus. So you can walk
 * up to the disco ball, dance next to Vibey, or stand at the rail and wave.
 * Boarding starts a dance; walking stops it, like everywhere else.
 *
 * ## Getting friends on
 *
 * "Call the crew" sends a `play` message (`{ k: "bus", t: "call" }`) to the
 * room, and everybody in the city gets a card with a Hop on button that puts
 * them aboard wherever the bus is. "Invite" copies `/city?spawn=bus`, which
 * does the same for somebody who is not in the city yet.
 */
import * as THREE from "three";
import { cityBeats } from "@/components/city/dances";
import type { Traffic } from "@/city/traffic";
import { BUS, PARTY_COLORS, buildBusModel } from "./model";
import { createBusMusic } from "./music";
import { busAt, STOPS, CYCLE, arrivalAfter, type BusState } from "./route";
import { calmSounds } from "@/lib/worldSound";

export { STOPS, CYCLE, busAt, LOOP_LENGTH } from "./route";
export { BUS } from "./model";

export interface PartyBusUi {
  /** Close enough to hop on. */
  canBoard: boolean;
  riding: boolean;
  /** Standing at this stop, or null while driving. */
  at: string | null;
  /** The stop it is heading for. */
  next: string;
  secs: number;
  /** What the tour guide is saying, while it is saying it. */
  guide: string | null;
  /** Metres to the bus, for the "it's over there" hint. */
  dist: number;
}

export type PartyBusEvent =
  | { type: "arrive"; stop: string; riding: boolean }
  | { type: "depart"; riding: boolean }
  | { type: "board"; landed?: boolean }
  | { type: "leave"; flew?: boolean };

export interface PartyBus {
  group: THREE.Group;
  /**
   * Move the bus; and, if you are aboard, put you back on it.
   * Returns the position to hold the player at (and whether that is the
   * deck floor, i.e. grounded), or null when not riding.
   */
  update(
    dt: number,
    player: THREE.Vector3,
    o: { night: boolean; muted: boolean; riders: number; busy: boolean },
  ): { pos: THREE.Vector3; grounded: boolean } | null;
  /** Hop on from where you stand. Returns where you land, or null if too far. */
  board(player: THREE.Vector3, force?: boolean): THREE.Vector3 | null;
  /** Step off onto the kerb. */
  leave(): THREE.Vector3 | null;
  riding(): boolean;
  /** `bus:x,z` for the position broadcast, or null. */
  ride(): string | null;
  /** Where somebody else's `ride` puts them in this world, or null. */
  rideAt(ride: string): { x: number; y: number; z: number } | null;
  /** Yaw of the bus, so a fresh rider can be turned to face forward. */
  yaw(): number;
  /** A burst of confetti over the deck. */
  confetti(): void;
  ui(player: THREE.Vector3): PartyBusUi;
  events(): PartyBusEvent[];
  state(): BusState;
  /** Shift the bus clock by this many seconds (for scripts). */
  seek(s: number): void;
  /** Pin the bus clock where it is (true) or let it run again. */
  freeze(on: boolean): void;
  clock(): number;
  dispose(): void;
}

const BOARD_RADIUS = 7.5;
/** How far past the dance floor's edge a landing still counts (out to the rails). */
const LAND_PAD = 0.35;
/** In the air, this far past the floor's edge (over the rail) and you have left. */
const LEAVE_PAD = 0.45;
/** Climb this high over the deck (a jetpack, not a jump) and you have flown off. */
const FLY_OFF = 3.5;
const CONFETTI = 220;

export function buildPartyBus(opts: { traffic?: Traffic | null; lowDetail?: boolean } = {}): PartyBus {
  const group = new THREE.Group();
  group.name = "city/party-bus-root";
  const model = buildBusModel({ lowDetail: opts.lowDetail });
  group.add(model.group);
  const music = createBusMusic();
  let offset = 0;
  /** A pinned clock, for photographs (SwiftShader takes seconds per frame). */
  let frozen: number | null = null;
  const now = () => frozen ?? Date.now() / 1000 + offset;
  let st = busAt(now());

  // ---- Confetti ---------------------------------------------------------------
  const cPos = new Float32Array(CONFETTI * 3);
  const cCol = new Float32Array(CONFETTI * 3);
  const cVel = new Float32Array(CONFETTI * 3);
  const cLife = new Float32Array(CONFETTI);
  const cGeo = new THREE.BufferGeometry();
  cGeo.setAttribute("position", new THREE.BufferAttribute(cPos, 3));
  cGeo.setAttribute("color", new THREE.BufferAttribute(cCol, 3));
  const cMat = new THREE.PointsMaterial({ size: 0.16, vertexColors: true, transparent: true, depthWrite: false, toneMapped: false });
  const confettiPts = new THREE.Points(cGeo, cMat);
  confettiPts.frustumCulled = false;
  confettiPts.visible = false;
  group.add(confettiPts);
  let confettiLive = 0;
  const tmpC = new THREE.Color();
  const burst = () => {
    const c = Math.cos(st.yaw);
    const s = Math.sin(st.yaw);
    for (let i = 0; i < CONFETTI; i++) {
      // From the speaker stacks at the back and the ball at the front.
      const lz = i % 2 ? -BUS.length / 2 + 0.6 : BUS.length / 2 - 1.6;
      const lx = (Math.random() - 0.5) * BUS.width;
      cPos[i * 3] = st.x + lx * c + lz * s;
      cPos[i * 3 + 1] = BUS.deckY + 1.6;
      cPos[i * 3 + 2] = st.z - lx * s + lz * c;
      const a = Math.random() * Math.PI * 2;
      const sp = 1.5 + Math.random() * 3.5;
      cVel[i * 3] = Math.cos(a) * sp + Math.sin(st.yaw) * st.v;
      cVel[i * 3 + 1] = 4 + Math.random() * 5;
      cVel[i * 3 + 2] = Math.sin(a) * sp + Math.cos(st.yaw) * st.v;
      cLife[i] = 2.5 + Math.random() * 1.5;
      tmpC.setHex(PARTY_COLORS[i % PARTY_COLORS.length]);
      cCol[i * 3] = tmpC.r;
      cCol[i * 3 + 1] = tmpC.g;
      cCol[i * 3 + 2] = tmpC.b;
    }
    (cGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    confettiLive = 4;
    confettiPts.visible = true;
  };
  const stepConfetti = (dt: number) => {
    if (confettiLive <= 0) return;
    confettiLive -= dt;
    for (let i = 0; i < CONFETTI; i++) {
      if (cLife[i] <= 0) continue;
      cLife[i] -= dt;
      cVel[i * 3 + 1] -= 6 * dt;
      // Paper flutters: heavy drag once it is falling.
      const drag = cVel[i * 3 + 1] < 0 ? Math.pow(0.15, dt) : Math.pow(0.7, dt);
      cVel[i * 3] *= drag;
      cVel[i * 3 + 2] *= drag;
      cVel[i * 3 + 1] = Math.max(cVel[i * 3 + 1], -1.6);
      cPos[i * 3] += cVel[i * 3] * dt + Math.sin(cLife[i] * 9 + i) * 0.01;
      cPos[i * 3 + 1] = Math.max(0.05, cPos[i * 3 + 1] + cVel[i * 3 + 1] * dt);
      cPos[i * 3 + 2] += cVel[i * 3 + 2] * dt;
      if (cLife[i] <= 0) cPos[i * 3 + 1] = -999;
    }
    (cGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    if (confettiLive <= 0) confettiPts.visible = false;
  };

  // ---- Riding -------------------------------------------------------------------
  let aboard = false;
  /** Your height last frame while not aboard, to catch a landing. */
  let prevY = 0;
  /** Where you stand on the deck, in the bus's frame (x across, z along). */
  const local = new THREE.Vector2();
  const lastWorld = new THREE.Vector3();
  const out = new THREE.Vector3();
  const toWorld = (lx: number, lz: number, s: BusState, into: THREE.Vector3) => {
    const c = Math.cos(s.yaw);
    const sn = Math.sin(s.yaw);
    // Local +z is forward (sin yaw, cos yaw); local +x is (cos yaw, -sin yaw).
    return into.set(s.x + lx * c + lz * sn, BUS.deckY + 0.02, s.z - lx * sn + lz * c);
  };
  const clampDeck = () => {
    const d = BUS.deck;
    local.x = Math.max(d.x0, Math.min(d.x1, local.x));
    local.y = Math.max(d.z0, Math.min(d.z1, local.y));
  };
  const dist = (p: THREE.Vector3) => Math.hypot(p.x - st.x, p.z - st.z);

  const events: PartyBusEvent[] = [];
  let lastAt: number | null = st.at;
  let guide: string | null = null;
  let guideUntil = 0;
  let lastSign = "";
  const bumped = new Map<number, number>();
  const obstacle = [{ x: 0, z: 0, hx: 0, hz: 0 }];

  return {
    group,
    update(dt, player, o) {
      const t = now();
      st = busAt(t);
      model.group.position.set(st.x, 0, st.z);
      model.group.rotation.y = st.yaw;
      // A little bounce on the beat, and a lean into the corners.
      const beat = cityBeats(Date.now() + offset * 1000);
      const frac = beat - Math.floor(beat);
      model.group.position.y = Math.pow(1 - frac, 3) * (aboard || o.riders > 0 ? 0.05 : 0.025);
      model.animate({ dt, beat, speed: st.v, doors: st.doors, night: o.night, riders: o.riders + (aboard ? 1 : 0) });
      stepConfetti(dt);

      // Stops: the tour guide speaks pulling in, the horn plays pulling out.
      if (st.at !== lastAt) {
        if (st.at !== null) {
          const stop = STOPS[st.at];
          events.push({ type: "arrive", stop: stop.name, riding: aboard });
          guide = stop.line;
          guideUntil = performance.now() + 8000;
          if (aboard || dist(player) < 40) burst();
        } else {
          events.push({ type: "depart", riding: aboard });
          // A horn from a bus you are not on is a sound nobody asked for.
          if (aboard || (!calmSounds() && dist(player) < 60)) music.horn();
        }
        lastAt = st.at;
      }
      if (guide && performance.now() > guideUntil) guide = null;
      const sign = st.at !== null ? STOPS[st.at].name : `Next: ${STOPS[st.next].name}`;
      if (sign !== lastSign) {
        lastSign = sign;
        model.setSign(st.at !== null ? STOPS[st.at].name : `> ${STOPS[st.next].name}`);
      }

      // Traffic queues behind the bus, and the bus nudges anyone who doesn't.
      const traffic = opts.traffic;
      if (traffic) {
        const c = Math.abs(Math.cos(st.yaw));
        const s = Math.abs(Math.sin(st.yaw));
        obstacle[0].x = st.x;
        obstacle[0].z = st.z;
        obstacle[0].hx = (BUS.width / 2) * c + (BUS.length / 2) * s;
        obstacle[0].hz = (BUS.width / 2) * s + (BUS.length / 2) * c;
        traffic.brakeFor(obstacle);
        if (st.v > 0.8) {
          const fx = Math.sin(st.yaw);
          const fz = Math.cos(st.yaw);
          const ms = performance.now();
          for (const ahead of [BUS.length / 2 + 0.6, BUS.length / 2 - 2]) {
            const id = traffic.carAt(st.x + fx * ahead, st.z + fz * ahead, 0.6, 0.1);
            if (id < 0 || (bumped.get(id) ?? 0) > ms) continue;
            bumped.set(id, ms + 1500);
            // Out of the way, towards the kerb, with a little hop. Party bus waits for nobody.
            traffic.shove(id, -fz * 0.8 + fx * 0.6, fx * 0.8 + fz * 0.6, 5 + st.v * 0.4);
          }
        }
      }

      // Sound: loud aboard, a block away you can still hear it coming.
      const d = dist(player);
      const level = aboard ? 1 : Math.max(0, 1 - Math.max(0, d - 8) / 25) * 0.6;
      music.setMuted(o.muted);
      music.setLevel(level);

      if (!aboard) {
        // Coming down onto the roof (a jetpack, a jump off a building, a fall
        // from the sky) lands you on the deck: no button needed. Checked
        // against where you were last frame too, so a slow frame that carries
        // you straight through the floor still counts.
        const was = prevY;
        prevY = player.y;
        if (o.busy || was < BUS.deckY - 0.05 || player.y > BUS.deckY + 0.5 || player.y > was + 0.01) return null;
        const c0 = Math.cos(st.yaw);
        const s0 = Math.sin(st.yaw);
        const rx = player.x - st.x;
        const rz = player.z - st.z;
        const lx = rx * c0 - rz * s0;
        const lz = rx * s0 + rz * c0;
        const dk = BUS.deck;
        if (lx < dk.x0 - LAND_PAD || lx > dk.x1 + LAND_PAD || lz < dk.z0 - LAND_PAD || lz > dk.z1 + LAND_PAD) return null;
        local.set(lx, lz);
        clampDeck();
        toWorld(local.x, local.y, st, out);
        lastWorld.copy(out);
        aboard = true;
        events.push({ type: "board", landed: true });
        music.whoop();
        return { pos: out, grounded: true };
      }
      // Something else moved you a long way (fast travel, a car, a portal):
      // you are not on the bus any more.
      const dx = player.x - lastWorld.x;
      const dz = player.z - lastWorld.z;
      if (o.busy || Math.hypot(dx, dz) > 4 || Math.abs(player.y - lastWorld.y) > 6) {
        aboard = false;
        prevY = player.y;
        events.push({ type: "leave" });
        return null;
      }
      // How far you walked this frame, in the bus's frame.
      const c = Math.cos(st.yaw);
      const sn = Math.sin(st.yaw);
      local.x += dx * c - dz * sn;
      local.y += dx * sn + dz * c;
      const airborne = player.y > BUS.deckY + 0.04;
      const dk = BUS.deck;
      const over =
        local.x < dk.x0 - LEAVE_PAD || local.x > dk.x1 + LEAVE_PAD || local.y < dk.z0 - LEAVE_PAD || local.y > dk.z1 + LEAVE_PAD;
      // In the air you can go: jump over the rail, or light the jetpack and
      // climb away. On your feet the rails keep you aboard.
      if (airborne && (over || player.y > BUS.deckY + FLY_OFF)) {
        aboard = false;
        // From where the bus carried you to this frame, on your own from here.
        toWorld(local.x, local.y, st, out);
        out.y = player.y;
        prevY = player.y;
        events.push({ type: "leave", flew: true });
        return { pos: out, grounded: false };
      }
      clampDeck();
      toWorld(local.x, local.y, st, out);
      const grounded = !airborne;
      if (airborne) out.y = player.y;
      lastWorld.copy(out);
      return { pos: out, grounded };
    },
    board(player, force = false) {
      if (!force && (dist(player) > BOARD_RADIUS || player.y > BUS.deckY + 4)) return null;
      // Somewhere on the floor, not on top of anybody in particular.
      local.set((Math.random() - 0.5) * 1.6, -1.5 + (Math.random() - 0.5) * 4);
      clampDeck();
      toWorld(local.x, local.y, st, out);
      lastWorld.copy(out);
      aboard = true;
      events.push({ type: "board" });
      music.whoop();
      burst();
      return out.clone();
    },
    leave() {
      if (!aboard) return null;
      aboard = false;
      events.push({ type: "leave" });
      // Out of the door on the kerb side (local -x), onto the pavement.
      const p = toWorld(-(BUS.width / 2 + 2.2), BUS.length / 2 - 1.3, st, new THREE.Vector3());
      p.y = 0.2;
      return p;
    },
    riding: () => aboard,
    ride: () => (aboard ? `bus:${local.x.toFixed(2)},${local.y.toFixed(2)}` : null),
    rideAt(ride) {
      if (!ride.startsWith("bus:")) return null;
      const [a, b] = ride.slice(4).split(",").map(Number);
      if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
      const d = BUS.deck;
      const p = toWorld(Math.max(d.x0, Math.min(d.x1, a)), Math.max(d.z0, Math.min(d.z1, b)), st, new THREE.Vector3());
      return { x: p.x, y: p.y, z: p.z };
    },
    yaw: () => st.yaw,
    confetti: burst,
    ui(player) {
      return {
        canBoard: !aboard && dist(player) < BOARD_RADIUS && player.y < BUS.deckY + 4,
        riding: aboard,
        at: st.at !== null ? STOPS[st.at].name : null,
        next: STOPS[st.next].name,
        secs: Math.ceil(st.secs),
        guide,
        dist: Math.round(dist(player)),
      };
    },
    events() {
      return events.splice(0, events.length);
    },
    state: () => st,
    seek(s) {
      offset += s;
      if (frozen !== null) frozen += s;
    },
    freeze(on) {
      frozen = on ? now() : null;
    },
    clock: now,
    dispose() {
      music.dispose();
      model.dispose();
      cGeo.dispose();
      cMat.dispose();
      opts.traffic?.brakeFor([]);
      group.removeFromParent();
    },
  };
}

/** Seconds until the bus next stands at stop `i`, from wall-clock time `t`. */
export function secsUntilStop(t: number, i: number): number {
  return arrivalAfter(t, i) - t;
}
export { CYCLE as BUS_CYCLE };
