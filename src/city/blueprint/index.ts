/**
 * Planet Blueprint: the ball that did not stay a ball.
 *
 * The Bureau of Finished Things ordered one perfect sphere to file every
 * stopped build in ("Form 1: One (1) ball. Blue. Smooth."). A seed came in on
 * a scrap of its own yellow tape, from the cardboard city that was flattened
 * on the beach, and the tree that grew from it split the ball in three. The
 * people whose builds were in the drawers climbed up to ask for them back,
 * and stayed. So now it is stairs, lawns, houses and a slide.
 *
 * `layout.ts` holds every number and rule, `exterior.ts` and `interior.ts`
 * the place, `things.ts` whatever moves. This file is what happens: ways up,
 * the six builds you can carry home, and the last drawer. City gives it your
 * feet each frame; when `update` returns a point, the planet is carrying you.
 */
import * as THREE from "three";
import {
  BUILDS,
  CENTER,
  DOCK_SPOT,
  DOCK_T,
  DOOR_THETA,
  DRAWERS,
  FLY_T,
  LAST_DRAWER,
  LOTUS,
  LOTUS_REACH,
  PAY,
  PIER_KNOT,
  POUR,
  PROW,
  QUILL,
  R,
  RAFT,
  RAFT_R,
  RETURN_REACH,
  ROOT_LIFT,
  ROOT_T,
  ROOT_TOP,
  SLIDE_T,
  RIDE_SPLASHES,
  SLIDE_TOP,
  SPLASH,
  rideAt,
  rideTime,
  slideFrom,
  slideOn,
  STEER,
  SWING_AT,
  SWING_S,
  SWING_T,
  TUNNEL,
  VINE_T,
  Y1,
  YT,
  ZONES,
  canyonFloor,
  dockPath,
  dockable,
  outYaw,
  ownerSpot,
  parseSave,
  polar,
  rootAt,
  rhoIn,
  sAt,
  slideAt,
  spot,
  swingAt,
  thetaAt,
  vineAt,
  yLine,
  zoneAt,
  doorwayInView,
  FLIGHTS,
  WALK,
  type BuildId,
  type Save,
  type V3,
  type Zone,
} from "./layout";
import { buildLook, type SkyLook } from "./draw";
import { buildSigns } from "./signs";
import { buildExterior } from "./exterior";
import { buildInterior } from "./interior";
import { buildThings } from "./things";
import { buildSpray } from "./spray";
import { createBlueprintAudio } from "./audio";
import type { Bench } from "@/city/seats";
import { blueprintSolid } from "./solid";

/** Seconds a pad loses getting up to speed, so friends see it where it is. */
const PUSH_LOST = 0.4;
const KEY = "city.blueprint";

export interface BlueprintCard {
  who: string;
  text: string;
  css: string;
}
export interface BlueprintUi {
  zone: Zone | null;
  name: string;
  blurb: string;
  near: string | null;
  home: BuildId[];
  carrying: { name: string; emoji: string; owner: string; where: string } | null;
  card: BlueprintCard | null;
  got: { title: string; css: string } | null;
  slide: { lotus: number; of: number; mph: number; air: boolean } | null;
  /** The first form, held up to look at. */
  form: boolean;
  last: boolean;
}
export type BlueprintSpawn = "door" | "steps" | "cut" | "pour" | "hall" | "garden" | "pier" | "yard";

export interface BlueprintDeps {
  lowDetail: boolean;
  /** Coins, once each. */
  pay: (n: number) => void;
}

type Travel =
  | { kind: "vine"; up: boolean; raft: boolean; start: number }
  | { kind: "root"; up: boolean; t: number }
  | { kind: "dock"; from: V3; t: number }
  | { kind: "slide"; t: number; start: number; steer: number; caught: boolean[]; from: number; pitch: number; cam: V3 | null; eye: V3; fwd: V3; turn: number; yaw: number | null }
  | { kind: "swing"; t: number; start: number };

export type Blueprint = ReturnType<typeof buildBlueprint>;

const PLACE = ["the lower yard of the Long Steps", "the upper yard of the Long Steps", "the lower yard of Lantern Cut", "the upper yard of Lantern Cut", "the lower yard of the Pour", "the upper yard of the Pour"];
const QUILL_LINES = [
  "Welcome to the Filing Room. It was going to be the only room. The plan was one ball, blue, smooth, full of drawers.",
  "Then a seed came in, stuck to a bit of our own tape. Nobody filed it. You can see how that went.",
  "Six drawers have come open. Six builds, stopped halfway. The people they belong to live out in the canyons.",
  "Take one, carry it out to whoever built it. I would do it myself, but I am very bad at stairs.",
];

const UP = new THREE.Vector3(0, 1, 0);

export function buildBlueprint(deps: BlueprintDeps) {
  let slideFirst = true;
  const lean = new THREE.Vector3();
  const low = deps.lowDetail;
  const look = buildLook();
  const signs = buildSigns(low ? 1024 : 2048);
  look.u.uAtlas.value = signs.atlas.texture;
  const root = new THREE.Group();
  root.name = "planet-blueprint";
  root.position.set(...CENTER);
  const ext = buildExterior(look, signs, low);
  const int = buildInterior(look, signs, low);
  const spray = buildSpray(look, low);
  const things = buildThings(look, low, ext.lamps, int.halos, spray);
  root.add(ext.group, int.group, things.group, spray.group);
  const audio = createBlueprintAudio();

  let save: Save = parseSave(typeof localStorage === "undefined" ? null : localStorage.getItem(KEY));
  const store = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(save));
    } catch {
      /* private mode: this visit only */
    }
  };
  const payOnce = (id: string, n: number) => {
    if (save.paid.includes(id)) return;
    save = { ...save, paid: [...save.paid, id] };
    deps.pay(n);
  };
  const isHome = (id: BuildId) => save.home.includes(id);

  let clock = 0;
  let travel: Travel | null = null;
  let zone: Zone | null = null;
  let carrying: BuildId | null = null;
  let card: (BlueprintCard & { until: number; at: V3 | null }) | null = null;
  let got: { title: string; css: string; until: number } | null = null;
  let quill = 0;
  let form = false;
  let bloomShot = 0;
  let lastStep = -999;
  let petals = save.last ? 1 : 0;
  const shown = Object.fromEntries(BUILDS.map((b) => [b.id, isHome(b.id) ? 1 : 0])) as Record<BuildId, number>;
  const me = new THREE.Vector3(), out = new THREE.Vector3(), camL = new THREE.Vector3(), eye = new THREE.Vector3(), aim = new THREE.Vector3();
  const lastWade = new THREE.Vector3();
  let face: number | null = null;

  const say = (who: string, text: string, css: string, at: V3 | null, secs = 9) => {
    card = { who, text, css, at, until: clock + secs };
  };
  const local = (p: THREE.Vector3): V3 => [p.x - CENTER[0], p.y - CENTER[1], p.z - CENTER[2]];

  type Near = { id: string; label: string };
  const nearAt = (p: THREE.Vector3): Near | null => {
    if (travel) return travel.kind === "swing" && travel.t < SWING_T - 1 ? { id: "hop", label: "Hop off" } : null;
    if (bloomShot > 0) return null;
    if (form) return { id: "form", label: "Put it back" };
    if (Math.hypot(p.x - PIER_KNOT[0], p.z - PIER_KNOT[2]) < 3.4 && Math.abs(p.y - PIER_KNOT[1]) < 3) return { id: "vine-pier", label: "🌿 Climb the Long Vine to Planet Blueprint" };
    if (Math.hypot(p.x - RAFT[0], p.z - RAFT[2]) < RAFT_R + 1.5 && Math.abs(p.y - RAFT[1]) < 3.4) return { id: "vine-raft", label: "🌿 Climb back up" };
    const l = local(p);
    if (Math.abs(l[0]) > R + 4 || Math.abs(l[1]) > R + 4 || Math.abs(l[2]) > R + 4) return null;
    const by = (a: V3, reach: number) => Math.hypot(l[0] - a[0], l[2] - a[2]) < reach && Math.abs(l[1] - a[1]) < 2.6;
    const load = BUILDS.find((b) => b.id === carrying);
    if (load && by(ownerSpot(load), RETURN_REACH)) return { id: `give-${load.id}`, label: `${load.emoji} Give it back to ${load.owner}` };
    if (by(PROW, 3.2)) return { id: "vine-down", label: "🌿 Slide down the vine to Vibe Pier" };
    if (by(SLIDE_TOP, 3.4)) return { id: "slide", label: "🪷 Take a lily pad down the Pour" };
    if (isHome("swing") && by(SWING_AT, 3)) return { id: "swing", label: "🌤️ Ride the Edge Swing" };
    if (by(ROOT_LIFT, 2.6)) return { id: "root-up", label: "🌳 Climb the root up to the First Garden" };
    if (by(ROOT_TOP, 2.6)) return { id: "root-down", label: "🌳 Down the root to the Filing Room" };
    for (let i = 0; i < DRAWERS.length; i++) if (by(DRAWERS[i], 2.9)) {
      const b = BUILDS[i];
      if (isHome(b.id)) return null;
      if (carrying === b.id) return { id: `back-${i}`, label: "Put it back in the drawer" };
      return { id: `take-${i}`, label: `${b.emoji} ${carrying ? "Swap for" : "Carry"} ${b.name}` };
    }
    if (by(LAST_DRAWER, 2.6)) return { id: "last", label: save.last ? "🗄️ Look at the first form again" : save.home.length === BUILDS.length ? "🗄️ Open the last drawer" : "🗄️ Try the last drawer" };
    if (by(QUILL, 3.2)) return { id: "quill", label: "💬 Ask Quill about this place" };
    if (slideFrom(...l) !== null) return { id: "slide", label: "🪷 Hop on a lily pad and slide down" };
    return null;
  };

  const act = (p: THREE.Vector3): boolean => {
    const n = nearAt(p);
    if (!n) return false;
    const k = n.id.indexOf("-"), what = k < 0 ? n.id : n.id.slice(0, k), arg = k < 0 ? "" : n.id.slice(k + 1);
    switch (what) {
      case "vine":
        travel = { kind: "vine", up: arg !== "down", raft: arg === "raft", start: Date.now() };
        audio.whoosh(arg !== "down", VINE_T * 0.8);
        card = null;
        break;
      case "slide":
      {
        // From the top, or from wherever along the water you are standing.
        const from = rideTime(slideFrom(...local(p)) ?? 0);
        travel = { kind: "slide", t: from, start: Date.now() - (from - PUSH_LOST) * 1000, steer: 0, caught: LOTUS.map(() => false), from, pitch: 0, cam: null, eye: [0, 0, 0], fwd: [0, 0, 0], turn: 0, yaw: null };
        audio.whoosh(false, 2);
        audio.splash(0.4);
      }
        card = null;
        break;
      case "swing":
        travel = { kind: "swing", t: 0, start: Date.now() };
        audio.whoosh(true, 3);
        break;
      case "hop":
        travel = null;
        out.set(...SWING_AT).add(root.position);
        p.copy(out);
        break;
      case "root":
        travel = { kind: "root", up: arg === "up", t: 0 };
        audio.whoosh(arg === "up", ROOT_T * 0.8);
        break;
      case "take": {
        const i = Number(arg), b = BUILDS[i];
        carrying = b.id;
        audio.drawer();
        say(b.name, `${b.stamp} It belongs to ${b.owner}, in ${PLACE[i]}. Look for the light.`, b.css, null, 12);
        break;
      }
      case "back":
        carrying = null;
        card = null;
        audio.drawer();
        break;
      case "give": {
        const b = BUILDS.find((x) => x.id === arg)!;
        carrying = null;
        save = { ...save, home: [...save.home, b.id] };
        payOnce(b.id, PAY.build);
        store();
        got = { title: b.got, css: b.css, until: clock + 5.5 };
        say(b.owner, save.home.length === BUILDS.length ? `${b.thanks} That was the last one, was it not? Then the small drawer behind the root should open.` : b.thanks, b.css, ownerSpot(b), 13);
        audio.home();
        break;
      }
      case "quill": {
        const left = BUILDS.filter((b) => !isHome(b.id));
        const line = save.last
          ? "The first form ever filed, and it was a yes. All that time. It was a yes."
          : !left.length
            ? "All six are home. There is one drawer left, behind the root. I was told never to open it. I was told by somebody who has changed their mind."
            : carrying
              ? "That one goes outside. Any of the three doors, then follow the light."
              : quill < QUILL_LINES.length
                ? QUILL_LINES[quill]
                : `${left.length} still in ${left.length === 1 ? "its drawer" : "their drawers"}. ${left[0].name} belongs to ${left[0].owner}.`;
        quill++;
        say("Quill", line, "#ffd98a", QUILL, 11);
        audio.blip();
        break;
      }
      case "last":
        if (save.home.length < BUILDS.length) {
          say("The last drawer", `Stuck. Something inside is holding it shut. ${save.home.length} of 6 builds are home.`, "#ffb3a0", LAST_DRAWER, 7);
          audio.no();
          break;
        }
        form = true;
        audio.drawer();
        break;
      case "form":
        closeForm();
        break;
    }
    return true;
  };
  const closeForm = () => {
    if (!form) return;
    form = false;
    if (!save.last) {
      save = { ...save, last: true };
      payOnce("last", PAY.last);
      store();
      bloomShot = 9;
      audio.bloom();
      got = { title: "Room for everybody.", css: "#ffc2dc", until: clock + 9 };
    }
  };

  /** What a pad does to the water: spray off both bows, more on the side it leans to, and foam behind. */
  let wet = 0, laid = 0;
  const wake = (p: V3, v: number, steer: number, air: number, run: number, next: V3, dt: number) => {
    const fx = (next[0] - p[0]) / run, fz = (next[2] - p[2]) / run, slope = (next[1] - p[1]) / run;
    wet += dt * v * (air > 0.5 ? 1.5 : 17) * (low ? 0.35 : 1);
    for (; wet > 1; wet--) {
      const side = Math.random() < 0.5 + steer * 0.25 ? 1 : -1, a = (Math.random() - 0.3) * 1.1, out = 0.8 + Math.random() * 1.9;
      const b: V3 = [p[0] + fx * a - fz * side * 1.05, p[1] + slope * a + 0.05, p[2] + fz * a + fx * side * 1.05];
      spray.drop(b, [fx * v * 0.62 - fz * side * out, slope * v * 0.62 + 1 + Math.random() * (0.8 + v * 0.17), fz * v * 0.62 + fx * side * out], 0.035 + Math.random() * 0.075, 0.45 + Math.random() * 0.4);
      if (Math.random() < 0.09) spray.drop(b, [fx * v * 0.4 - fz * side * out * 0.6, slope * v * 0.4 + 0.9, fz * v * 0.4 + fx * side * out * 0.6], 0.3 + Math.random() * 0.4, 0.6);
    }
    laid += dt * v;
    if (laid > 1.1 && air < 0.5) {
      laid = 0;
      spray.foam([p[0] - fx * 0.9, p[1] + 0.03 - slope * 0.9, p[2] - fz * 0.9], Math.atan2(fx, fz), slope, 1.15);
    }
  };

  const carry = (dt: number, steer: number, yaw: number): V3 | null => {
    face = null;
    if (!travel) return null;
    const turnTo = (a: V3, b: V3) => {
      if (Math.hypot(b[0] - a[0], b[2] - a[2]) > 1e-3) face = Math.atan2(b[0] - a[0], b[2] - a[2]);
    };
    if (travel.kind === "vine") {
      const t = (Date.now() - travel.start) / 1000, from = travel.raft ? RAFT : PIER_KNOT;
      const p = vineAt(t, travel.up, from);
      turnTo(p, vineAt(t + 0.1, travel.up, from));
      if (t >= VINE_T) {
        travel = null;
        if (p[1] > 30) say("The Long Vine", "It is tied to the pier at the bottom, so the planet does not float off.", "#9dffb0", null, 6);
        else return [p[0] + (from === PIER_KNOT ? 1.6 : 0), p[1] + 0.2, p[2] - (from === PIER_KNOT ? 0 : 1.4)];
      }
      return p;
    }
    // A pad takes a moment to get going, even in the middle of a drop.
    const was = travel.t;
    travel.t += travel.kind === "slide" ? dt * Math.min(1, 0.25 + (travel.t - travel.from) * 1.1) : dt;
    let p: V3;
    if (travel.kind === "root") {
      p = rootAt(travel.t, travel.up);
      turnTo(p, rootAt(travel.t + 0.05, travel.up));
      if (travel.t >= ROOT_T) travel = null;
    } else if (travel.kind === "dock") {
      p = dockPath(travel.from, travel.t / DOCK_T);
      turnTo(p, dockPath(travel.from, travel.t / DOCK_T + 0.02));
      if (travel.t >= DOCK_T) {
        travel = null;
        say("Quill", "We parked it for you. There is a form for that, but I lost it on purpose.", "#ffd98a", null, 7);
      }
    } else if (travel.kind === "swing") {
      const s = swingAt(travel.t);
      p = [s.p[0], s.p[1] - 0.05, s.p[2]];
      face = outYaw(thetaAt(POUR, SWING_S));
      if (travel.t >= SWING_T) {
        travel = null;
        p = SWING_AT;
      }
    } else {
      const tr = travel;
      tr.steer += (Math.max(-1, Math.min(1, steer)) * STEER - tr.steer) * Math.min(1, dt * 3.2);
      p = slideAt(tr.t, tr.steer);
      const next = slideAt(tr.t + 0.08, tr.steer), r = rideAt(tr.t), k = r.k, flying = tr.t >= SLIDE_T;
      // Set down gently if you got on where the ride would be in the air.
      if (!flying) p[1] -= r.up * Math.max(0, 1 - (tr.t - tr.from) / 0.7);
      turnTo(p, next);
      const run = Math.hypot(next[0] - p[0], next[2] - p[2]) || 1;
      tr.pitch += (Math.max(-0.5, Math.min(0.75, -Math.atan2(next[1] - p[1], run))) - tr.pitch) * Math.min(1, dt * 9);
      // Your own eyes, sitting on the pad: down the water, eased so a drop
      // tips you over it instead of snapping. A drag looks round, then lets go.
      {
        const far = slideAt(tr.t + 0.5, tr.steer), dx = far[0] - p[0], dy = (far[1] - p[1]) * 0.8 - 0.35, dz = far[2] - p[2], l = Math.hypot(dx, dy, dz);
        const e = tr.yaw === null ? 1 : Math.min(1, dt * 7);
        // The last half second before the sea has nothing further ahead to look at.
        if (l > 2) tr.fwd = [tr.fwd[0] + (dx / l - tr.fwd[0]) * e, tr.fwd[1] + (dy / l - tr.fwd[1]) * e, tr.fwd[2] + (dz / l - tr.fwd[2]) * e];
        const turned = tr.yaw === null ? 0 : Math.atan2(Math.sin(yaw - tr.yaw), Math.cos(yaw - tr.yaw));
        tr.turn = Math.max(-2.4, Math.min(2.4, tr.turn + turned)) * Math.max(0, 1 - dt * 0.7);
        tr.yaw = yaw;
        tr.eye = [p[0], p[1] + 1.12, p[2]];
      }
      wake(p, r.v, tr.steer, flying ? 1 : Math.min(1, r.up / 0.3), run, next, dt);
      for (const s of RIDE_SPLASHES) if (was < s.t && tr.t >= s.t && tr.t - tr.from > 0.7) {
        audio.splash(s.power);
        spray.burst(p, s.power * 0.75);
      }
      if (was < SLIDE_T && flying) {
        audio.splash(0.5);
        audio.whoosh(false, 2.4);
        spray.burst(p, 0.5);
      }
      if (flying && face !== null) face += Math.PI * 2 * Math.min(1, (tr.t - SLIDE_T) / (FLY_T * 0.7));
      LOTUS.forEach((l, i) => {
        if (tr.caught[i] || Math.abs(l.k - k) > 0.012 || Math.abs(l.side - tr.steer) > LOTUS_REACH) return;
        tr.caught[i] = true;
        audio.lotus(tr.caught.filter(Boolean).length);
      });
      if (tr.t >= SLIDE_T + FLY_T) {
        const n = tr.caught.filter(Boolean).length;
        audio.splash(1);
        spray.burst(SPLASH, 1);
        spray.burst(SPLASH, 1);
        if (n > save.best) {
          save = { ...save, best: n };
          store();
        }
        if (n >= LOTUS.length * 0.75) {
          payOnce("lotus", PAY.lotus);
          store();
        }
        say("The Pour", `${n} of ${LOTUS.length} lotus lights. ${n === LOTUS.length ? "Every single one." : `Your best is ${save.best}.`} The raft has a vine back up.`, "#7de8ff", null, 9);
        travel = null;
        p = [RAFT[0] - CENTER[0], RAFT[1] - CENTER[1] + 0.1, RAFT[2] - CENTER[2] + 2.2];
      }
    }
    return [p[0] + CENTER[0], p[1] + CENTER[1], p[2] + CENTER[2]];
  };

  /** The planet's floors, walls and roofs, for the city's own collision. */
  const solids = blueprintSolid(int.props.map((q) => ({ x: q.p[0], y: q.p[1], z: q.p[2], r: q.r, h: q.h })));

  const D: V3 = [Math.cos(DOOR_THETA), 0, Math.sin(DOOR_THETA)];
  const api = {
    group: root,
    solids,
    texture: signs.atlas.texture as THREE.Texture,
    boxes: [
      { minX: RAFT[0] - 4.2, maxX: RAFT[0] + 4.2, minZ: RAFT[2] - 4.2, maxZ: RAFT[2] + 4.2, base: -0.4, height: RAFT[1] },
      { minX: PIER_KNOT[0] - 0.3, maxX: PIER_KNOT[0] + 0.3, minZ: PIER_KNOT[2] - 0.3, maxZ: PIER_KNOT[2] + 0.3, base: PIER_KNOT[1], height: PIER_KNOT[1] + 0.9 },
    ],
    benches: int.seats.map((s) => ({ x: s.p[0] + CENTER[0], z: s.p[2] + CENTER[2], top: s.p[1] + CENTER[1], yaw: outYaw(s.theta) + Math.PI, half: 1, depth: 0.55 })) as Bench[],
    entrance: new THREE.Vector3(DOCK_SPOT[0] + CENTER[0], DOCK_SPOT[1] + CENTER[1] + 0.05, DOCK_SPOT[2] + CENTER[2]),
    knot: new THREE.Vector3(PIER_KNOT[0] + 2.2, PIER_KNOT[1] + 0.05, PIER_KNOT[2]),

    update(dt: number, p: THREE.Vector3, cam: THREE.Vector3, o: { sky: SkyLook; muted: boolean; steer: number; moving: boolean; grounded: boolean; yaw: number }): THREE.Vector3 | null {
      clock += dt;
      look.u.uTime.value = clock % 3600;
      camL.copy(cam).sub(root.position);
      const dist = camL.length();
      const moved = carry(dt, o.steer, o.yaw);
      if (moved) out.set(...moved);
      me.copy(moved ? out : p).sub(root.position);
      const was = zone;
      zone = zoneAt(me.x, me.y + 0.1, me.z);
      if (was !== null && zone === null && !travel && me.length() > R + 40) carrying = null;
      if (form && o.moving) closeForm();
      bloomShot = Math.max(0, bloomShot - dt);
      if (bloomShot > 0 && bloomShot < 7 && o.moving) bloomShot = 0;

      look.sky(o.sky, dt);
      for (const b of BUILDS) shown[b.id] += ((isHome(b.id) ? 1 : 0) - shown[b.id]) * Math.min(1, dt * (isHome(b.id) ? 0.55 : 4));
      petals += ((save.last ? 1 : 0) - petals) * Math.min(1, dt * 0.5);
      look.u.uBloom.value = petals;
      look.u.uCozy.value = shown.lanterns;

      // Only what could be seen is drawn: the rooms are behind a wall from most places.
      const eye = dist < R + 1 ? zoneAt(camL.x, camL.y, camL.z) : null, inPlanet = eye !== null;
      const front = camL.x * D[0] + camL.z * D[2] > TUNNEL.r && dist < 620;
      const landing = zone !== null && zone.startsWith("canyon") && Math.abs(me.y - YT) < 12;
      int.hall.visible = front || landing || eye === "hall" || eye === "tunnel" || eye === "crown" || doorwayInView("hall", camL.x, camL.y, camL.z) || zone === "hall" || zone === "tunnel" || zone === "crown" || travel?.kind === "root" || travel?.kind === "dock";
      int.crown.visible = camL.y > 58 || eye === "crown" || eye === "hall" || doorwayInView("garden", camL.x, camL.y, camL.z) || zone === "crown" || zone === "hall" || travel?.kind === "root" || (zone !== null && zone.startsWith("canyon") && me.y > Y1 - 14);
      int.canopy.visible = dist < 1500 || int.crown.visible;
      ext.update(camL, dist);
      things.update(dt, clock, {
        home: shown,
        carrying,
        me,
        slide: travel?.kind === "slide" ? { p: [me.x, me.y - 0.06, me.z], yaw: slideFirst ? Math.atan2(travel.fwd[0], travel.fwd[2]) : face ?? 0, pitch: travel.pitch, roll: -travel.steer * 0.3, caught: travel.caught } : null,
        swing: travel?.kind === "swing" ? swingAt(travel.t) : null,
        petals,
        inside: int.hall.visible && (inPlanet || dist < 260),
        near: dist,
        cam: camL,
      });

      spray.update(clock, dist < 330);

      // Feet in the stream splash.
      if (zone === "canyon2" && !travel && o.grounded && slideFrom(me.x, me.y, me.z) !== null) {
        const s = sAt(POUR, Math.atan2(me.z, me.x))!;
        if (me.y < yLine(s) - 0.1 && lastWade.distanceTo(me) > 0.95) {
          lastWade.copy(me);
          audio.splash(0.08 + Math.random() * 0.08);
          spray.burst([me.x, yLine(s) - 0.05, me.z], 0.04);
        }
      }

      // The stairs sing.
      if (isHome("steps") && zone?.startsWith("canyon") && !travel && o.grounded) {
        const i = Number(zone.slice(6)), s = sAt(i, Math.atan2(me.z, me.x));
        if (s !== null) {
          const d = Math.hypot(me.x, me.z) - rhoIn(s);
          if (d > WALK[0] - 0.5 && d < WALK[1] && FLIGHTS.some(([a, b]) => s > a && s < b)) {
            const n = Math.floor((yLine(s) + 50) / 0.66);
            if (n !== lastStep) {
              if (lastStep !== -999) {
                audio.step(n);
                things.tread(spot(i, s, 9));
              }
              lastStep = n;
            }
          }
        }
      }
      const pour = zone === "canyon2" ? 0.8 : 0;
      audio.set({ water: travel?.kind === "slide" ? 1 : pour, wind: travel && travel.kind !== "root" ? 0.8 : zone?.startsWith("canyon") ? 0.4 : 0, muted: o.muted, riding: !!travel, ...(travel?.kind === "slide" ? { rush: Math.min(1, rideAt(travel.t).v / 13), air: travel.t >= SLIDE_T ? 1 : Math.min(1, rideAt(travel.t).up / 0.4) } : { rush: 0, air: 0 }) });
      if (card && (clock > card.until || (card.at && Math.hypot(me.x - card.at[0], me.z - card.at[2]) > 10))) card = null;
      if (got && clock > got.until) got = null;
      return moved ? out : null;
    },

    busy: () => travel !== null || form,
    riding: () => travel?.kind ?? null,
    /** The lily pad opens in first person; the 1st / 3rd switch or V changes it, and it stays changed for the visit. */
    slideFirst: () => slideFirst,
    toggleView() {
      slideFirst = !slideFirst;
    },
    heading: () => face,
    /** Which held pose the body takes on a ride. */
    pose: (): string | null => (travel?.kind === "swing" || travel?.kind === "slide" ? "rest-bench" : null),
    /** Under a roof: no rain in here. */
    roofed: () => zone === "hall" || zone === "tunnel" || (zone !== null && zone.startsWith("canyon")),
    onPlanet: () => zone !== null,
    camDist: (): number | null => (zone === null ? null : zone === "crown" || zone === "hall" || zone === "tunnel" ? 9 : 8),
    vista: (p: THREE.Vector3) => Math.hypot(p.x - CENTER[0], p.y - CENTER[1], p.z - CENTER[2]) < R + 260,

    catches: (p: THREE.Vector3) => !travel && dockable(p.x - CENTER[0], p.y - CENTER[1], p.z - CENTER[2]) && zoneAt(...local(p)) === null,
    dock(p: THREE.Vector3) {
      travel = { kind: "dock", from: local(p), t: 0 };
      audio.whoosh(false, 3);
    },
    near: (p: THREE.Vector3) => nearAt(p)?.label ?? null,
    act,
    closeForm,

    ui(p: THREE.Vector3): BlueprintUi | null {
      const near = nearAt(p)?.label ?? null;
      if (!zone && !near && !travel && !card && !got) return null;
      const def = zone ? ZONES[zone] : null;
      const load = BUILDS.findIndex((b) => b.id === carrying);
      return {
        zone,
        name: def?.name ?? "",
        blurb: def?.blurb ?? "",
        near,
        home: save.home,
        carrying: load >= 0 ? { name: BUILDS[load].name, emoji: BUILDS[load].emoji, owner: BUILDS[load].owner, where: PLACE[load] } : null,
        card: card ? { who: card.who, text: card.text, css: card.css } : null,
        got: got ? { title: got.title, css: got.css } : null,
        slide: travel?.kind === "slide" ? { lotus: travel.caught.filter(Boolean).length, of: LOTUS.length, mph: Math.round((travel.t >= SLIDE_T ? Math.hypot(13, 9.5 * (travel.t - SLIDE_T)) : rideAt(travel.t).v) * 2.237), air: travel.t >= SLIDE_T || rideAt(travel.t).up > 0.5 } : null,
        form,
        last: save.last,
      };
    },

    cameraShot(aspect: number): { eye: THREE.Vector3; look: THREE.Vector3; fov: number; hideBody?: boolean; up?: THREE.Vector3 } | null {
      const tall = aspect < 1 ? 1.3 : 1;
      const at = (p: V3, v: THREE.Vector3) => v.set(p[0] + CENTER[0], p[1] + CENTER[1], p[2] + CENTER[2]);
      if (bloomShot > 0) {
        // Out over the front, and slowly up, while the tree comes into flower.
        const k = 1 - bloomShot / 9, e = k * k * (3 - 2 * k);
        at([D[0] * (185 - 30 * e) * tall + 60 * Math.sin(e), 70 + 62 * e, D[2] * 170 * tall - 70 * e], eye);
        at([0, 38 + 34 * e, 0], aim);
        return { eye, look: aim, fov: 50, hideBody: true };
      }
      if (travel?.kind === "slide") {
        const t = travel.t, st = travel.steer;
        if (slideFirst) {
          const f = travel.fwd, c = Math.cos(travel.turn), s = Math.sin(travel.turn), e = travel.eye;
          at(e, eye);
          at([e[0] + f[0] * c + f[2] * s, e[1] + f[1], e[2] + f[2] * c - f[0] * s], aim);
          // Lean with the pad, a little.
          lean.set(-f[2], 0, f[0]).multiplyScalar(st * 0.1).add(UP).normalize();
          return { eye, look: aim, fov: Math.min(100, (70 + Math.min(16, rideAt(Math.min(t, SLIDE_T)).v * 1.1)) * tall), hideBody: true, up: lean };
        }
        if (t < SLIDE_T - 0.4) {
          // Close behind and low, so the drops open up in front of you. The
          // camera stays nearer the water than you do: a jump goes up the frame.
          const r = rideAt(t), lag = 6.4 / Math.max(5, r.v), b = rideAt(Math.max(0, t - lag));
          const back = slideOn(b.k, st * 0.55), on = slideAt(t + 0.7, st * 0.6), now = slideAt(t, st);
          at([back[0], Math.max(back[1] + b.up * 0.4 + 2.1, now[1] + 0.9), back[2]], eye);
          at([on[0], (on[1] + now[1]) / 2 + 0.9, on[2]], aim);
          if (t < 1.4) {
            const q = slideAt(0), w = slideAt(0.9), dx = q[0] - w[0], dz = q[2] - w[2], n = Math.hypot(dx, dz) || 1, g = 1 - t / 1.4;
            eye.x += (dx / n) * 5 * g;
            eye.z += (dz / n) * 5 * g;
          }
          return { eye, look: aim, fov: 62 + Math.min(20, r.v * 1.35) };
        }
        // Off the end: from the side, with the whole planet behind.
        const p = slideAt(t), a = Math.atan2(p[2], p[0]), c = Math.cos(a), d = Math.sin(a);
        at([p[0] + c * 9 - d * 15 * tall, p[1] + 3.5, p[2] + d * 9 + c * 15 * tall], eye);
        at([p[0], p[1] + 1, p[2]], aim);
        return { eye, look: aim, fov: 58 };
      }
      if (travel?.kind === "swing") {
        const th = thetaAt(POUR, SWING_S), s = swingAt(travel.t).p;
        if (Math.floor(travel.t / 6.2) % 2 === 0) {
          const q = polar(th - 0.16, 88, yLine(SWING_S) + 9);
          at(q, eye);
        } else at(polar(th + 0.05, rhoIn(SWING_S) + 9, yLine(SWING_S) + 4.5), eye);
        at([s[0], s[1] + 0.9, s[2]], aim);
        return { eye, look: aim, fov: 64 * tall };
      }
      return null;
    },

    // ---- Friends on the vine, the slide and the swing ---------------------------------------------
    rideTag: (): string | null =>
      travel?.kind === "vine" ? `bp:v${travel.up ? "u" : "d"}${travel.raft ? "r" : "p"}:${travel.start}` : travel?.kind === "slide" ? `bp:s${Math.round((travel.steer / STEER) * 4) + 4}x:${travel.start}` : travel?.kind === "swing" ? `bp:wxx:${travel.start}` : null,
    rideAt(tag: string): { x: number; y: number; z: number } | null {
      const m = /^bp:(v[ud][rp]|s[0-8]x|wxx):(\d{12,14})$/.exec(tag);
      if (!m) return null;
      const t = (Date.now() - Number(m[2])) / 1000;
      if (t < 0 || t > 40) return null;
      if (m[1][0] === "v") {
        const p = vineAt(t, m[1][1] === "u", m[1][2] === "r" ? RAFT : PIER_KNOT);
        return { x: p[0], y: p[1], z: p[2] };
      }
      const p = m[1][0] === "w" ? swingAt(Math.min(SWING_T, t)).p : slideAt(t, ((Number(m[1][1]) - 4) / 4) * STEER);
      return { x: p[0] + CENTER[0], y: p[1] + CENTER[1], z: p[2] + CENTER[2] };
    },

    /** Where to stand, and which way the camera looks (0 looks north). */
    spawn(where: BlueprintSpawn = "door"): { pos: THREE.Vector3; yaw: number } {
      travel = null;
      form = false;
      const facing = (from: V3, to: V3) => Math.atan2(-(to[0] - from[0]), -(to[2] - from[2]));
      const go = (p: V3, to: V3) => ({ pos: new THREE.Vector3(p[0] + CENTER[0], p[1] + CENTER[1] + 0.05, p[2] + CENTER[2]), yaw: facing(p, to) });
      switch (where) {
        case "steps":
          return go(spot(0, 0.075, 9), spot(0, 0.16, 11));
        case "cut":
          return go(spot(1, 0.075, 9), spot(1, 0.16, 11));
        case "pour":
          return go(spot(2, 0.945, 9), spot(2, 0.85, 12));
        case "yard":
          return go(spot(0, 0.302, 9), spot(0, 0.38, 11));
        case "hall":
          return go(polar(DOOR_THETA, 25, YT), [0, YT, 0]);
        case "garden":
          return go(polar(DOOR_THETA + 0.2, 27, Y1), [0, Y1, 0]);
        case "pier":
          return { pos: new THREE.Vector3(PIER_KNOT[0] + 2.6, PIER_KNOT[1] + 0.05, PIER_KNOT[2] - 0.8), yaw: Math.atan2(-(CENTER[0] - PIER_KNOT[0]), -(CENTER[2] - PIER_KNOT[2])) };
        default:
          return go(DOCK_SPOT, [0, YT, 0]);
      }
    },

    dev: {
      state: () => ({ zone, travel: travel?.kind ?? null, t: travel && "t" in travel ? travel.t : null, carrying, save, petals, form, tris: ext.tris(), shown: { ...shown }, hall: int.hall.visible, crown: int.crown.visible }),
      local: (p: THREE.Vector3) => local(p),
      spots: () => ({ drawers: DRAWERS, last: LAST_DRAWER, quill: QUILL, prow: PROW, slide: SLIDE_TOP, swing: SWING_AT, rootUp: ROOT_LIFT, rootDown: ROOT_TOP, owners: BUILDS.map(ownerSpot) }),
      spot,
      floor: canyonFloor,
      seek(t: number) {
        if (!travel) return;
        if (travel.kind === "vine") travel.start = Date.now() - t * 1000;
        else travel.t = t;
      },
      home(ids: BuildId[] | "all" | "none", last = false) {
        save = { ...save, home: ids === "all" ? BUILDS.map((b) => b.id) : ids === "none" ? [] : ids, last };
        for (const b of BUILDS) shown[b.id] = isHome(b.id) ? 1 : 0;
        petals = last ? 1 : 0;
      },
      reset() {
        save = parseSave(null);
        store();
        carrying = null;
        for (const b of BUILDS) shown[b.id] = 0;
        petals = 0;
      },
    },

    dispose() {
      audio.dispose();
      things.dispose();
      const seen = new Set<THREE.BufferGeometry>();
      root.traverse((q) => {
        const m = q as THREE.Mesh;
        if (m.isMesh && !seen.has(m.geometry)) seen.add(m.geometry);
        if ((m as unknown as THREE.InstancedMesh).isInstancedMesh) (m as unknown as THREE.InstancedMesh).dispose();
      });
      seen.forEach((g) => g.dispose());
      spray.dispose();
      signs.atlas.texture.dispose();
      look.dispose();
      root.removeFromParent();
    },
  };
  return api;
}
