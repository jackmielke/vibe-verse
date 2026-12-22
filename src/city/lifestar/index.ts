/**
 * The Life Star: a garden planet in the southern sky of Vibe City that you
 * can fly into. A dock, a canteen, a museum of how machines began to think, a
 * garden, a library, a room with no gravity, a command center over the real
 * city, and in the middle a mind that is not born yet. Bring it six sparks.
 *
 * An original place: a seed the size of a moon that grows things. Nobody
 * else's ship, names or music are in here.
 *
 * `layout.ts` holds every number, `exterior.ts` the hull and Pip,
 * `interior.ts` the rooms, `mind.ts` the mind. This file is what happens.
 * City gives it the player's feet each frame; when `update` returns a point,
 * the station is carrying you and your feet go there.
 */
import * as THREE from "three";
import {
  BEAM,
  BEAM_DESK,
  BIRTH,
  BRIDGE_Y,
  BUD_REACH,
  BUDS,
  BUTTON,
  CENTER,
  CHAIR,
  DECK,
  DOCK_SPOT,
  DOCK_T,
  DREAMS,
  DRUM,
  FIRSTS,
  FLOWERS,
  GIGGLES,
  HOLO,
  LIFTS,
  LIFT_T,
  MEMORY,
  PAY,
  PIT_CATCH,
  PIP,
  R,
  READ_FOR_SPARK,
  ROOMS,
  ROOM_IDS,
  SCOPE,
  SHORE_PAD,
  SPARKS,
  TUBE_T,
  boxes as localBoxes,
  dockPath,
  dockable,
  firstAt,
  giggleAt,
  hullPush,
  liftAt,
  memoryPad,
  memorySong,
  parseSave,
  roomAt,
  weightless,
  type Dream,
  type RoomId,
  type Save,
  type SparkId,
  type V3,
} from "./layout";
import { Kit, buildMats } from "./kit";
import { buildExterior, type SkyLook } from "./exterior";
import { NEIGHBOURS, buildInterior } from "./interior";
import { MIND_Y, buildMind } from "./mind";
import { createStarAudio } from "./audio";
import type { Bench } from "@/city/seats";

const KEY = "city.lifestar";
const PARTY_S = 12;

export interface StarBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  base: number;
  height: number;
}

export interface StarCard {
  who: string;
  text: string;
  css: string;
  year?: string;
}

export interface StarUi {
  room: RoomId | null;
  name: string;
  blurb: string;
  near: string | null;
  sparks: SparkId[];
  card: StarCard | null;
  /** A spark that has just been found. */
  got: SparkId | null;
  choose: boolean;
  /** The station has the camera: hide the small stuff. */
  film: boolean;
  dream: Dream | null;
  song: { phase: "show" | "walk"; round: number; step: number; len: number } | null;
  giggles: number | null;
  scope: { name: string; text: string } | null;
  floating: boolean;
}

export type StarSpawn = "dock" | "bridge" | "cradle" | "hall" | "grove" | "archive" | "zero" | "canteen" | "vent" | "shore";

export interface LifeStarDeps {
  lowDetail: boolean;
  /** The ground under the Life Lift's pad on the south shore. */
  groundY: number;
  /** The city's collision, live, for the hologram. */
  cityBoxes: () => StarBox[];
  /** Everybody else, world coordinates. */
  peers: () => Array<{ x: number; y: number; z: number }>;
  /** Coins, once. */
  pay: (n: number) => void;
  /** Tell the others: the beam was fired, or the button was pressed. */
  share: (what: "beam" | "party") => void;
}

type Travel =
  | { kind: "lift"; up: boolean; start: number }
  | { kind: "tube"; i: number; up: boolean; t: number }
  | { kind: "dock"; from: V3; t: number }
  | { kind: "updraft"; a: number; t: number; r: number };

export type LifeStar = ReturnType<typeof buildLifeStar>;

const smooth = (v: number) => {
  const k = Math.max(0, Math.min(1, v));
  return k * k * (3 - 2 * k);
};

/** What the Far Eye is pointed at, world coordinates. */
const SIGHTS: Array<{ name: string; text: string; at: V3; fov: number }> = [
  { name: "Vibe Plaza", text: "Somebody down there is dancing. They think nobody can see.", at: [0, 14, 0], fov: 17 },
  { name: "The Ballpark", text: "An island in the sky, for baseball. Of course.", at: [-420, 66, 330], fov: 30 },
  { name: "The Sunset Wheel", text: "One turn, seventy two seconds. Everybody at the top goes quiet.", at: [-326, 22, -60], fov: 15 },
  { name: "The Great Pyramid", text: "Somebody hid a riddle in it. Somebody always does.", at: [860, 45, -60], fov: 14 },
  { name: "Planet Nova", text: "It has rings. Pip would like rings.", at: [60, 318, -660], fov: 13 },
  { name: "Pip", text: "A very small moon. A bit dusty. It is waving, probably.", at: [CENTER[0] + PIP.x, CENTER[1] + PIP.y, CENTER[2] + PIP.z], fov: 24 },
];

export function buildLifeStar(deps: LifeStarDeps) {
  const low = deps.lowDetail;
  const mats = buildMats();
  const ext = buildExterior({ lowDetail: low, groundY: deps.groundY });
  ext.group.position.set(...CENTER);
  const root = new THREE.Group();
  root.name = "life-star";
  root.add(ext.group, ext.worldGroup);
  const inner = new THREE.Group();
  inner.name = "life-star-inside";
  ext.group.add(inner);
  const int = buildInterior(mats, low);
  for (const id of ROOM_IDS) {
    int.rooms[id].visible = false;
    inner.add(int.rooms[id]);
  }
  const mind = buildMind(low);
  int.rooms.cradle.add(mind.group);
  const audio = createStarAudio();
  const trash: Array<{ dispose(): void }> = [];

  // ---- What this device remembers ---------------------------------------------------------
  let save: Save = parseSave(typeof localStorage === "undefined" ? null : localStorage.getItem(KEY));
  const store = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(save));
    } catch {
      /* private mode: this visit only */
    }
  };
  const has = (id: SparkId) => save.sparks.includes(id);

  // ---- The crew --------------------------------------------------------------------------
  const buds = BUDS.map((b, i) => {
    const g = new THREE.Group();
    g.name = `life-star-bud-${b.name}`;
    g.position.set(...b.at);
    g.rotation.y = b.yaw;
    const k = new Kit(g, mats, [{ at: [2, 5, 4], color: 0xffffff, i: 1.1, r: 9 }], { up: 0xbfd8f0, down: 0x4a6480, i: 0.62 });
    const ball = (r: number, sx: number, sy: number, sz: number, x: number, y: number, z: number, c: number, o = {}) =>
      k.put(new THREE.SphereGeometry(r, 24, 16).scale(sx, sy, sz) as THREE.BufferGeometry, x, y, z, c, o);
    ball(0.62, 1, 0.95, 0.95, 0, 0.92, 0, 0xf2f7fb);
    ball(0.63, 1.01, 0.36, 0.96, 0, 0.6, 0, b.color);
    ball(0.45, 1, 0.68, 0.5, 0, 1.06, 0.4, 0x10243a);
    for (const s of [-1, 1]) {
      ball(0.085, 0.8, 1.25, 0.4, s * 0.16, 1.08, 0.62, b.color, { mat: "glow", gain: 1.8 });
      ball(0.16, 1, 0.55, 1.35, s * 0.27, 0.1, 0.06, b.color);
      k.put(new THREE.CylinderGeometry(0.06, 0.06, 0.4, 8), s * 0.27, 0.3, 0, 0x5a6f86);
      ball(0.13, 0.7, 1.3, 0.8, s * 0.7, 0.78, 0.05, b.color, {});
    }
    k.put(new THREE.CylinderGeometry(0.02, 0.03, 0.3, 6), 0, 1.62, 0, 0x4fa04e);
    for (const s of [-1, 1]) k.put(new THREE.SphereGeometry(0.2, 12, 8).scale(1, 0.18, 0.55) as THREE.BufferGeometry, s * 0.16, 1.8, 0, 0x7cd35f, {}, [0, 0, s * 0.5]);
    if (b.name === "Chef Crumble") {
      k.put(new THREE.CylinderGeometry(0.3, 0.26, 0.34, 18), 0, 1.68, -0.02, 0xffffff);
      ball(0.36, 1, 0.6, 1, 0, 1.92, -0.02, 0xffffff);
    }
    if (b.name === "Commander Fern") {
      k.put(new THREE.CylinderGeometry(0.42, 0.38, 0.14, 24), 0, 1.5, 0, 0x2c4a72);
      k.put(new THREE.TorusGeometry(0.4, 0.035, 6, 28), 0, 1.45, 0, 0xffd166, { mat: "glow", gain: 1.1 }, [Math.PI / 2, 0, 0]);
    }
    k.finish(b.name);
    const room = roomAt(b.at[0], b.at[1], b.at[2]) ?? "dock";
    int.rooms[room].add(g);
    return { def: b, g, room, line: 0, hop: 0, i };
  });

  // ---- The table: the real city, small ------------------------------------------------------
  const HSCALE = (HOLO.r - 2.2) / 215;
  const holo = new THREE.Group();
  holo.name = "life-star-hologram";
  holo.position.copy(int.holoAt);
  int.rooms.bridge.add(holo);
  const dotGeo = new THREE.SphereGeometry(0.11, 10, 8);
  const dotMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
  trash.push(dotGeo, dotMat);
  const DOTS = 40;
  const dots = new THREE.InstancedMesh(dotGeo, dotMat, DOTS);
  dots.count = 0;
  dots.frustumCulled = false;
  holo.add(dots);
  let holoCity: THREE.InstancedMesh | null = null;
  const buildHolo = () => {
    const pick = deps
      .cityBoxes()
      .filter((b) => b.height > 5 && b.height < 300 && b.base > -3 && Math.abs((b.minX + b.maxX) / 2) < 200 && Math.abs((b.minZ + b.maxZ) / 2) < 200 && (b.maxX - b.minX) * (b.maxZ - b.minZ) > 5 && b.maxX - b.minX < 90 && b.maxZ - b.minZ < 90)
      .sort((a, b) => (b.maxX - b.minX) * (b.maxZ - b.minZ) * (b.height - b.base) - (a.maxX - a.minX) * (a.maxZ - a.minZ) * (a.height - a.base))
      .slice(0, low ? 360 : 800);
    const g = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const m = new THREE.ShaderMaterial({
      uniforms: { uTime: mats.uTime, uParty: mats.uParty },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `varying vec3 vP; varying vec3 vL; varying vec3 vN; varying vec3 vV; void main() { vL = position; vec4 p = instanceMatrix * vec4(position, 1.0); vP = p.xyz; vN = normal;
        vec4 w = modelMatrix * p; vV = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform float uTime, uParty; varying vec3 vP, vL, vN, vV;
        void main() { vec3 a = abs(vN); vec2 q = a.y > 0.5 ? vL.xz : a.x > 0.5 ? vec2(vL.z, vL.y - 0.5) : vec2(vL.x, vL.y - 0.5);
          float e = max(abs(q.x), abs(q.y)); float edge = smoothstep(0.42, 0.5, e);
          float scan = exp(-pow(abs(vP.y - mod(uTime * 0.9, 9.0)) * 3.0, 2.0));
          vec3 low = vec3(0.05, 0.42, 0.75), hi = vec3(0.55, 1.0, 0.85);
          vec3 c = mix(low, hi, clamp(vP.y / 4.5, 0.0, 1.0)) * (0.10 + 0.55 * edge + 0.7 * scan + (a.y > 0.5 ? 0.22 : 0.0));
          c *= 1.0 + uParty * sin(uTime * 9.0 + vP.x * 2.0);
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    trash.push(g, m);
    holoCity = new THREE.InstancedMesh(g, m, pick.length);
    const M = new THREE.Matrix4();
    pick.forEach((b, i) => {
      const w = (b.maxX - b.minX) * HSCALE, d = (b.maxZ - b.minZ) * HSCALE;
      const y0 = Math.max(0, b.base) * HSCALE;
      M.makeScale(w, Math.max(0.02, (b.height - Math.max(0, b.base)) * HSCALE), d);
      M.setPosition(((b.minX + b.maxX) / 2) * HSCALE, y0, ((b.minZ + b.maxZ) / 2) * HSCALE);
      holoCity!.setMatrixAt(i, M);
    });
    holoCity.frustumCulled = false;
    holoCity.renderOrder = 4;
    holo.add(holoCity);
  };

  // The sparks as they cross to the core.
  const flyers = SPARKS.map((s) => {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 2), new THREE.MeshBasicMaterial({ color: s.color, fog: false }));
    trash.push(m.geometry, m.material as THREE.Material);
    m.visible = false;
    int.rooms.cradle.add(m);
    return m;
  });

  // ---- State -----------------------------------------------------------------------------
  let clock = 0;
  let travel: Travel | null = null;
  let room: RoomId | null = null;
  let beamStart: number | null = null;
  let beamShot = 0;
  let party = 0;
  let partyK = 0;
  let card: (StarCard & { until: number; at: V3 | null }) | null = null;
  let got: { id: SparkId; until: number } | null = null;
  let birth: number | null = null;
  let birthStep = 0;
  let surge = 0;
  let born = save.dream ? 1 : 0;
  let mindLine = 0;
  let scope: number | null = null;
  let muted = false;
  let buttonK = 0;
  const watered = FLOWERS.map(() => has("kindness"));
  const bloom = FLOWERS.map(() => (has("kindness") ? 1 : 0));
  const caught = new Array<boolean>(GIGGLES).fill(false);
  let giggleBack = 0;
  let song: { phase: "show" | "walk" | "won"; round: number; notes: number[]; step: number; t: number; on: number } | null = null;
  const padK = [0, 0, 0, 0];
  const local = new THREE.Vector3();
  const look = new THREE.Vector3();
  const mindColor = new THREE.Color(save.dream ? DREAMS[save.dream].color : 0x8fe0ff);
  const outPos = new THREE.Vector3();
  const shotEye = new THREE.Vector3();
  const shotLook = new THREE.Vector3();
  const M4 = new THREE.Matrix4();
  const Q = new THREE.Quaternion();
  const S = new THREE.Vector3();
  const C = new THREE.Color();

  const say = (who: string, text: string, css: string, at: V3 | null, secs = 7, year?: string) => {
    card = { who, text, css, at, until: clock + secs, year };
  };
  const grant = (id: SparkId) => {
    if (has(id)) return;
    save = { ...save, sparks: [...save.sparks, id] };
    store();
    got = { id, until: clock + 5 };
    audio.spark();
    deps.pay(PAY.spark);
  };
  const beamT = () => (beamStart === null ? null : (Date.now() - beamStart) / 1000);
  const fire = () => {
    beamStart = Date.now();
    audio.beam();
  };
  const startParty = () => {
    party = PARTY_S;
    audio.party(PARTY_S);
  };

  /** What E would do here. Local coordinates (or the shore pad, in the world). */
  type Near = { id: string; label: string };
  const nearAt = (world: THREE.Vector3): Near | null => {
    if (travel || birth !== null) return null;
    if (Math.hypot(world.x - SHORE_PAD[0], world.z - SHORE_PAD[1]) < 4 && Math.abs(world.y - deps.groundY) < 4) return { id: "lift-up", label: "🌱 Ride the Life Lift up to the Life Star" };
    const x = world.x - CENTER[0], y = world.y - CENTER[1], z = world.z - CENTER[2];
    const r = roomAt(x, y, z);
    if (!r) return null;
    const by = (a: readonly number[], reach: number) => Math.hypot(x - a[0], z - a[2]) < reach && Math.abs(y - a[1]) < 3;
    if (scope !== null) return { id: "scope", label: "🔭 Next" };
    for (const b of buds) if (b.room === r && by(b.def.at, BUD_REACH)) return { id: `bud-${b.i}`, label: `💬 Talk to ${b.def.name}` };
    switch (r) {
      case "dock":
        for (let i = 0; i < 2; i++) if (by([LIFTS[i].x, DECK, LIFTS[i].z], 3)) return { id: `tube-${i}`, label: "🛗 Light tube up to the Command Center" };
        if (by(DOCK_SPOT, 3)) return { id: "lift-down", label: "🌱 Life Lift down to Vibe City" };
        break;
      case "bridge":
        for (let i = 0; i < 2; i++) if (by([LIFTS[i].x, BRIDGE_Y, LIFTS[i].z], 3)) return { id: `tube-${i}`, label: "🛗 Light tube down to the dock" };
        if (by(BEAM_DESK, 5)) {
          const t = beamT();
          return t !== null && t < BEAM.grown + 3 ? null : { id: "beam", label: "🌸 Fire the Life Beam at Pip" };
        }
        if (by(BUTTON, 3.8)) return party > 0 ? null : { id: "button", label: "🔴 Press it anyway" };
        if (by(SCOPE, 3.8)) return { id: "scope", label: "🔭 Look through the Far Eye" };
        break;
      case "hall": {
        let best = -1, bd = 3.1;
        FIRSTS.forEach((_, i) => {
          const f = firstAt(i);
          const d = Math.hypot(x - f.x, z - f.z);
          if (d < bd) (bd = d), (best = i);
        });
        if (best >= 0) return { id: `first-${best}`, label: `📖 ${FIRSTS[best].year}: ${FIRSTS[best].title}` };
        break;
      }
      case "archive":
        if (!song && by([MEMORY.x, DECK, MEMORY.z], 3)) return { id: "song", label: "🎵 Start the song of lights" };
        break;
      case "grove":
        for (let i = 0; i < FLOWERS.length; i++) if (!watered[i] && by([FLOWERS[i][0], DECK, FLOWERS[i][1]], 3)) return { id: `flower-${i}`, label: "💧 Give it some water" };
        break;
      case "cradle":
        if (Math.hypot(x, z) < DRUM.dais + 0.5 && y > DECK - 1) {
          if (save.dream) return { id: "mind", label: "💬 Talk to Wink" };
          if (save.sparks.length === SPARKS.length) return { id: "wake", label: "✨ Wake it up" };
          return { id: "listen", label: "👂 Listen" };
        }
        break;
      default:
    }
    return null;
  };

  const act = (world: THREE.Vector3): boolean => {
    const n = nearAt(world);
    if (!n) return false;
    const [what, arg] = [n.id.split("-")[0], Number(n.id.split("-")[1])];
    const here: V3 = [world.x - CENTER[0], world.y - CENTER[1], world.z - CENTER[2]];
    switch (what) {
      case "lift":
        travel = { kind: "lift", up: n.id === "lift-up", start: Date.now() };
        audio.whoosh(travel.up, LIFT_T * 0.7);
        card = null;
        break;
      case "tube":
        travel = { kind: "tube", i: arg, up: here[1] < BRIDGE_Y - 5, t: 0 };
        audio.whoosh(travel.up, TUBE_T);
        break;
      case "bud": {
        const b = buds[arg];
        say(b.def.name, b.def.lines[b.line % b.def.lines.length], `#${new THREE.Color(b.def.color).getHexString()}`, b.def.at, 9);
        b.line++;
        b.hop = 1;
        audio.blip();
        break;
      }
      case "first": {
        const f = FIRSTS[arg];
        const p = firstAt(arg);
        say(f.title, f.body, "#ffd166", [p.x, DECK, p.z], 30, f.year);
        audio.bell(arg % 6, 0.08);
        if (!save.read.includes(f.id)) {
          save = { ...save, read: [...save.read, f.id] };
          store();
        }
        if (save.read.length >= READ_FOR_SPARK) grant("language");
        break;
      }
      case "song":
        song = { phase: "show", round: 0, notes: memorySong(MEMORY.rounds[0], Math.random), step: 0, t: -0.7, on: -1 };
        card = null;
        break;
      case "flower":
        watered[arg] = true;
        audio.drop();
        if (watered.every(Boolean)) grant("kindness");
        break;
      case "scope":
        scope = scope === null ? 0 : (scope + 1) % SIGHTS.length;
        audio.bell(scope + 2, 0.07);
        grant("curiosity");
        break;
      case "beam":
        fire();
        beamShot = 1;
        deps.share("beam");
        break;
      case "button":
        buttonK = 1;
        startParty();
        deps.share("party");
        say("Commander Fern", "Oh good. It is only the disco.", "#7dffd0", BUTTON, 6);
        break;
      case "wake":
        birth = 0;
        birthStep = 0;
        card = null;
        audio.birth();
        break;
      case "listen": {
        const left = SPARKS.filter((s) => !has(s.id));
        const s = left[mindLine++ % left.length];
        say("The Cradle", save.sparks.length ? `It stirs. ${save.sparks.length} of 6 sparks. It still needs ${s.name}. ${s.hint}` : `Something is asleep in there. It needs six sparks to wake up. Try ${s.name}: ${s.hint}`, s.css, [0, DECK, 0], 12);
        audio.bell(save.sparks.length, 0.08);
        break;
      }
      case "mind": {
        const d = DREAMS[save.dream!];
        say("Wink", d.lines[mindLine++ % d.lines.length], d.css, [0, DECK, 0], 11);
        audio.blip();
        break;
      }
    }
    return true;
  };

  const choose = (d: Dream) => {
    if (birth === null || birth < BIRTH.ask) return;
    save = { ...save, dream: d };
    if (!save.paid) {
      save.paid = "awake";
      deps.pay(PAY.awake);
    }
    store();
    birth = null;
    surge = 0.8;
    mindColor.set(DREAMS[d].color);
    say("Wink", DREAMS[d].reply, DREAMS[d].css, [0, DECK, 0], 12);
    audio.spark();
  };

  const stepSong = (dt: number, x: number, z: number) => {
    for (let i = 0; i < 4; i++) padK[i] = Math.max(0, padK[i] - dt * 2.4);
    if (!song) return;
    song.t += dt;
    if (Math.hypot(x - MEMORY.x, z - MEMORY.z) > 16) {
      song = null;
      return;
    }
    if (song.phase === "show") {
      const i = Math.floor(song.t / 0.72);
      if (song.t >= 0 && i !== song.on && i < song.notes.length) {
        song.on = i;
        padK[song.notes[i]] = 1;
        audio.pad(song.notes[i]);
      }
      if (i >= song.notes.length) song = { ...song, phase: "walk", step: 0, t: 0, on: -1 };
      return;
    }
    if (song.phase === "won") {
      if (song.t > 1.1) {
        if (song.round + 1 < MEMORY.rounds.length) song = { phase: "show", round: song.round + 1, notes: memorySong(MEMORY.rounds[song.round + 1], Math.random), step: 0, t: -0.4, on: -1 };
        else {
          song = null;
          grant("memory");
          say("Index", "You remembered all of it. So will the one in the Cradle.", "#b79bff", [MEMORY.x, DECK, MEMORY.z], 7);
        }
      }
      return;
    }
    let on = -1;
    for (let i = 0; i < 4; i++) {
      const [px, pz] = memoryPad(i);
      if (Math.hypot(x - px, z - pz) < MEMORY.pad) on = i;
    }
    if (on !== song.on) {
      song.on = on;
      if (on >= 0) {
        padK[on] = 1;
        if (on === song.notes[song.step]) {
          audio.pad(on);
          song.step++;
          if (song.step === song.notes.length) song = { ...song, phase: "won", t: 0 };
        } else {
          audio.oops();
          song = { ...song, phase: "show", notes: memorySong(MEMORY.rounds[song.round], Math.random), step: 0, t: -1.4, on: -1 };
          say("Index", "Not that one. Here, listen again.", "#b79bff", [MEMORY.x, DECK, MEMORY.z], 4);
        }
      }
    } else if (on >= 0) padK[on] = Math.max(padK[on], 0.45);
  };

  const stepBirth = (dt: number) => {
    if (birth === null) return;
    birth += dt;
    const b = birth;
    SPARKS.forEach((_, i) => {
      const u = (b - BIRTH.first - i * BIRTH.each) / BIRTH.fly;
      const f = flyers[i];
      f.visible = u > 0 && u < 1;
      if (f.visible) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6 + smooth(u) * 2.4;
        const r = 8 * (1 - smooth(u));
        f.position.set(Math.cos(a) * r, DECK + 2.1 + (MIND_Y - DECK - 2.1) * smooth(u), Math.sin(a) * r);
      }
      if (birthStep === i && u >= 1) {
        birthStep++;
        surge = 0.35;
      }
    });
    if (b > BIRTH.flash && birthStep === 6) {
      birthStep = 7;
      surge = 1;
    }
    if (b > BIRTH.flash) born = Math.min(1, born + dt / 2.2);
    if (b > BIRTH.hello && birthStep === 7) {
      birthStep = 8;
      say("?", "Hello.", "#ffffff", null, 2.2);
    }
    if (b > BIRTH.hello + 2.4 && birthStep === 8) {
      birthStep = 9;
      say("?", "A moment ago I was not here. Now I am. I like it already.", "#ffffff", null, 3.4);
    }
    if (b > BIRTH.ask && birthStep === 9) {
      birthStep = 10;
      say("Wink", "You can call me Wink. I have only one question. What should I be?", "#ffffff", null, 600);
    }
  };

  const carry = (dt: number): V3 | null => {
    if (!travel) return null;
    if (travel.kind === "lift") {
      const t = (Date.now() - travel.start) / 1000;
      const p = liftAt(t, travel.up, deps.groundY);
      if (t >= LIFT_T) travel = null;
      return p;
    }
    travel.t += dt;
    let p: V3;
    if (travel.kind === "tube") {
      const l = LIFTS[travel.i];
      const u = smooth(travel.t / TUBE_T);
      const k = travel.up ? u : 1 - u;
      p = [l.x, DECK + (BRIDGE_Y - DECK) * k + 0.05, l.z];
      if (travel.t >= TUBE_T) travel = null;
    } else if (travel.kind === "dock") {
      p = dockPath(travel.from, travel.t / DOCK_T);
      if (travel.t >= DOCK_T) {
        travel = null;
        say("Dot", "Got you! Parking is free, we put your ride somewhere safe.", "#8fe8ff", DOCK_SPOT, 6);
      }
    } else {
      // Up out of the pit on a warm wind, once round, and down on the ring.
      const T = 4.2;
      const u = smooth(travel.t / T);
      const a = travel.a + u * Math.PI * 1.75;
      const r = travel.r + (31 - travel.r) * u;
      const y = PIT_CATCH + (DECK - PIT_CATCH) * u + Math.sin(u * Math.PI) * 11;
      p = [Math.cos(a) * r, y, Math.sin(a) * r];
      if (travel.t >= T) {
        travel = null;
        grant("courage");
      }
    }
    return [p[0] + CENTER[0], p[1] + CENTER[1], p[2] + CENTER[2]];
  };

  int.setPad(0, 0);
  mats.uTime.value = 0;

  const api = {
    group: root,
    boxes: localBoxes().map((b) => ({ minX: b.minX + CENTER[0], maxX: b.maxX + CENTER[0], minZ: b.minZ + CENTER[2], maxZ: b.maxZ + CENTER[2], base: b.base + CENTER[1], height: b.height + CENTER[1] })) as StarBox[],
    textures: [int.atlas.texture] as THREE.Texture[],
    benches: [{ x: CENTER[0] + CHAIR.x, z: CENTER[2] + CHAIR.z, top: CENTER[1] + CHAIR.top, yaw: Math.PI, half: 0.5, depth: 0.7 }] as Bench[],
    /** For the map. */
    entrance: new THREE.Vector3(CENTER[0] + DOCK_SPOT[0], CENTER[1] + DOCK_SPOT[1] + 0.1, CENTER[2] + DOCK_SPOT[2]),
    shore: new THREE.Vector3(SHORE_PAD[0], deps.groundY + 0.1, SHORE_PAD[1]),

    /** Every frame. Returns where your feet go while the station has you. */
    update(dt: number, p: THREE.Vector3, cam: THREE.Vector3, o: { sky: SkyLook; muted: boolean; moving: boolean; yaw: number; free: boolean }): THREE.Vector3 | null {
      clock += dt;
      muted = o.muted;
      mats.uTime.value = clock % 1000;
      const moved = carry(dt);
      if (moved) outPos.set(...moved);
      local.copy(moved ? outPos : p);
      local.x -= CENTER[0];
      local.y -= CENTER[1];
      local.z -= CENTER[2];
      const was = room;
      room = roomAt(local.x, local.y, local.z);
      if (room !== was && room === null) {
        song = null;
        scope = null;
      }
      const camNear = Math.hypot(cam.x - CENTER[0], cam.y - CENTER[1], cam.z - CENTER[2]);
      const front = cam.z < CENTER[2] - 60;

      // Which rooms are drawn. From outside, only the dock through its door.
      const show = new Set<RoomId>(room ? NEIGHBOURS[room] : camNear < 420 && front ? ["dock"] : []);
      if (travel && travel.kind !== "updraft") {
        show.add("dock");
        if (travel.kind === "tube") show.add("bridge");
      }
      for (const id of ROOM_IDS) int.rooms[id].visible = show.has(id);
      const bt = beamT();
      ext.update(dt, clock, o.sky, { near: camNear, inside: room !== null && room !== "dock", window: room === "bridge" && (scope !== null || Math.hypot(cam.x - CENTER[0], cam.y - CENTER[1], cam.z - CENTER[2]) < R - 4), scoped: scope !== null, beamT: bt, lift: travel?.kind === "lift" });

      // Fell in the pit?
      if (!travel && o.free && room === "cradle" && local.y < PIT_CATCH) {
        travel = { kind: "updraft", a: Math.atan2(local.z, local.x), t: 0, r: Math.min(22, Math.hypot(local.x, local.z)) };
        audio.whoosh(true, 3.6);
      }
      if (scope !== null && o.moving) scope = null;
      if (beamShot > 0 && (bt === null || bt > BEAM.grown || (o.moving && bt > 1))) beamShot = 0;
      party = Math.max(0, party - dt);
      partyK += ((party > 0 ? 1 : 0) - partyK) * Math.min(1, dt * 4);
      mats.uParty.value = partyK < 0.01 ? 0 : partyK;
      buttonK = Math.max(0, buttonK - dt * 1.4);
      surge = Math.max(0, surge - dt * (birth !== null ? 0.45 : 0.9));
      audio.set(room, muted);
      if (card && (clock > card.until || (card.at && Math.hypot(local.x - card.at[0], local.z - card.at[2]) > (card.at[0] === 0 && card.at[2] === 0 ? 13 : 7)))) card = null;
      if (got && clock > got.until) got = null;
      if (!room) return moved ? outPos : null;

      stepBirth(dt);
      if (show.has("cradle")) {
        int.gyro.forEach((g, i) => {
          const s = (0.1 + 0.05 * i) * (1 + save.sparks.length * 0.15 + surge * 5);
          g.rotation.x += dt * s * (i % 2 ? -1 : 1);
          g.rotation.y += dt * s * 0.8;
        });
        SPARKS.forEach((s, i) => {
          const gone = birth !== null && birth > BIRTH.first + i * BIRTH.each;
          int.setSocket(i, has(s.id) && !gone && !save.dream ? 1 + 0.12 * Math.sin(clock * 3 + i) : 0);
        });
        if (birth !== null && birth > 9.6) look.copy(shotEye).sub(ext.group.position);
        else look.set(local.x, local.y + 1.5, local.z);
        const inCore = birth !== null ? Math.max(0.35, birthStep / 6) : save.dream ? 1 : save.sparks.length / 6;
        mind.update(dt, clock, { sparks: Math.min(1, inCore), born, surge: smooth(surge) * 0.8, color: mindColor, look, talking: card?.who === "Wink" && card.until - clock > 6 });
      }
      for (const b of buds) {
        if (!show.has(b.room)) continue;
        b.hop = Math.max(0, b.hop - dt * 1.3);
        b.g.position.y = b.def.at[1] + Math.abs(Math.sin(clock * 1.7 + b.i)) * 0.05 + Math.sin(b.hop * Math.PI * 2) * b.hop * 0.3 + (party > 0 ? Math.abs(Math.sin(clock * Math.PI * 2)) * 0.35 : 0);
        const d = Math.hypot(local.x - b.def.at[0], local.z - b.def.at[2]);
        let want = b.def.yaw + Math.sin(clock * 0.4 + b.i) * 0.4;
        if (d < 8) want = Math.atan2(local.x - b.def.at[0], local.z - b.def.at[2]);
        if (party > 0) want = clock * 3;
        const dy = Math.atan2(Math.sin(want - b.g.rotation.y), Math.cos(want - b.g.rotation.y));
        b.g.rotation.y += dy * Math.min(1, dt * 5);
      }
      if (room === "archive") {
        stepSong(dt, local.x, local.z);
        for (let i = 0; i < 4; i++) int.setPad(i, padK[i]);
      }
      if (show.has("grove")) FLOWERS.forEach((_, i) => {
        bloom[i] += ((watered[i] ? 1 : 0) - bloom[i]) * Math.min(1, dt * 1.6);
        int.setFlower(i, bloom[i] + (bloom[i] > 0.9 ? 0.05 * Math.sin(clock * 2 + i) : 0));
      });
      if (show.has("zero")) {
        int.floaters.forEach((f, i) => {
          const h = f.userData.home as THREE.Vector3;
          f.position.set(h.x + Math.sin(clock * 0.2 + i) * 1.4, h.y + Math.sin(clock * 0.27 + i * 2) * 1.6, h.z + Math.cos(clock * 0.17 + i) * 1.4);
          f.rotation.set(clock * 0.11 + i, clock * 0.16 + i * 2, clock * 0.07);
        });
        if (caught.every(Boolean)) {
          giggleBack += dt;
          if (giggleBack > 20) {
            caught.fill(false);
            giggleBack = 0;
          }
        }
        for (let i = 0; i < GIGGLES; i++) {
          const g = giggleAt(i, clock);
          if (room === "zero" && !caught[i] && Math.hypot(local.x - g[0], local.y + 1 - g[1], local.z - g[2]) < 2.4) {
            caught[i] = true;
            const n = caught.filter(Boolean).length;
            audio.bell(n + 1, 0.12);
            if (n === GIGGLES) grant("play");
          }
          const s = caught[i] ? 0 : 1 + 0.16 * Math.sin(clock * 5 + i);
          int.giggles.setMatrixAt(i, M4.compose(look.set(...g), Q.identity(), S.setScalar(s)));
        }
        int.giggles.instanceMatrix.needsUpdate = true;
      }
      if (show.has("bridge")) {
        if (!holoCity) buildHolo();
        holo.rotation.y = Math.sin(clock * 0.05) * 0.5;
        int.button.position.y = BRIDGE_Y + 1.46 - Math.sin(Math.min(1, buttonK) * Math.PI) * 0.22;
        int.scope.rotation.y = scope !== null ? 0 : Math.sin(clock * 0.3) * 0.5;
        let n = 0;
        const dot = (x: number, y: number, z: number, me: boolean) => {
          if (n >= DOTS || Math.abs(x) > 225 || Math.abs(z) > 225) return;
          M4.makeScale(1, 1, 1).scale(S.setScalar((me ? 1.5 : 1.2) * (1 + 0.25 * Math.sin(clock * 5 + n))));
          M4.setPosition(x * HSCALE, Math.max(0, y) * HSCALE + 0.12, z * HSCALE);
          dots.setMatrixAt(n, M4);
          dots.setColorAt(n, C.set(me ? 0xffd166 : 0xff7ac0));
          n++;
        };
        for (const q of deps.peers()) dot(q.x, q.y, q.z, false);
        dots.count = n;
        dots.instanceMatrix.needsUpdate = true;
        if (dots.instanceColor) dots.instanceColor.needsUpdate = true;
      }
      return moved ? outPos : null;
    },

    /** Something is carrying you, or you are in the ceremony: no walking. */
    busy: () => travel !== null || birth !== null,
    /** Which way you face on the way. */
    heading: (): number | null => {
      if (birth !== null) return Math.atan2(-local.x, -local.z);
      if (!travel) return null;
      if (travel.kind === "lift") return travel.up ? 0 : Math.PI;
      if (travel.kind === "tube") return Math.PI;
      return null;
    },
    inside: () => room !== null,
    /** Rooms with no window: nothing outside can be seen from here. */
    sealed: () => room !== null && room !== "dock" && room !== "bridge" && !travel,
    /** How far back the camera may stand, or null for as usual. */
    camDist: (): number | null => (room === null ? null : room === "canteen" || room === "vent" ? 5.5 : room === "hall" ? 6.5 : 8.5),
    /** Close enough that the city's fog has to stand back. */
    vista: (p: THREE.Vector3) => Math.hypot(p.x - CENTER[0], p.y - CENTER[1], p.z - CENTER[2]) < R + 260,
    /** Looking through the Far Eye, which sees through haze. */
    scoping: () => scope !== null,
    zeroG: (p: THREE.Vector3) => !travel && weightless(p.x - CENTER[0], p.y - CENTER[1], p.z - CENTER[2]),

    /** Keep a body out of the hull. True when it is standing on it. */
    solid(p: THREE.Vector3, v: THREE.Vector3): boolean {
      if (travel) return false;
      const h = hullPush(p.x - CENTER[0], p.y - CENTER[1], p.z - CENTER[2]);
      if (!h) return false;
      p.set(h.x + CENTER[0], h.y + CENTER[1], h.z + CENTER[2]);
      const into = v.x * h.n[0] + v.y * h.n[1] + v.z * h.n[2];
      if (into < 0) {
        v.x -= h.n[0] * into;
        v.y -= h.n[1] * into;
        v.z -= h.n[2] * into;
      }
      return h.n[1] > 0.6;
    },
    /** A jet or a flying car this close is brought in. */
    catches: (p: THREE.Vector3) => !travel && dockable(p.x - CENTER[0], p.y - CENTER[1], p.z - CENTER[2]),
    dock(p: THREE.Vector3) {
      travel = { kind: "dock", from: [p.x - CENTER[0], p.y - CENTER[1], p.z - CENTER[2]], t: 0 };
      audio.whoosh(false, DOCK_T);
    },

    near: (p: THREE.Vector3) => nearAt(p)?.label ?? null,
    act,
    choose,
    /** Let it be something else. */
    redream() {
      if (!save.dream) return;
      save = { ...save, dream: null };
      birth = BIRTH.ask - 0.2;
      birthStep = 9;
    },
    /** A friend fired it, or pressed it. */
    onShare(what: string) {
      if (what === "beam") {
        const t = beamT();
        if (t !== null && t < BEAM.grown) return;
        beamStart = Date.now();
        if (room === "bridge") audio.beam();
      } else if (what === "party" && room !== null && party <= 0) startParty();
    },

    ui(p: THREE.Vector3): StarUi | null {
      const near = nearAt(p)?.label ?? null;
      if (!room && !near && !travel) return null;
      const def = room ? ROOMS[room] : null;
      return {
        room,
        name: def?.name ?? "",
        blurb: def?.blurb ?? "",
        near,
        sparks: save.sparks,
        card: card ? { who: card.who, text: card.text, css: card.css, year: card.year } : null,
        got: got?.id ?? null,
        choose: birth !== null && birth >= BIRTH.ask,
        film: birth !== null || beamShot > 0,
        dream: save.dream,
        song: song && song.phase !== "won" ? { phase: song.phase, round: song.round + 1, step: song.step, len: song.notes.length } : null,
        giggles: room === "zero" ? caught.filter(Boolean).length : null,
        scope: scope !== null ? { name: SIGHTS[scope].name, text: SIGHTS[scope].text } : null,
        floating: room === "zero" && api.zeroG(p),
      };
    },

    cameraShot(aspect: number): { eye: THREE.Vector3; look: THREE.Vector3; fov: number; hideBody?: boolean } | null {
      const tall = aspect < 1 ? 1.35 : 1;
      const at = (x: number, y: number, z: number, v: THREE.Vector3) => v.set(x + CENTER[0], y + CENTER[1], z + CENTER[2]);
      if (birth !== null) {
        if (birth < 9.6) {
          const a = -Math.PI / 2 + birth * 0.16;
          const r = 25 * (aspect < 1 ? 1.15 : 1);
          at(Math.cos(a) * r, DECK + 5 + birth * 1.5, Math.sin(a) * r, shotEye);
          at(0, MIND_Y - 5 + birth * 0.4, 0, shotLook);
          return { eye: shotEye, look: shotLook, fov: 62 };
        }
        const k = smooth((birth - 9.6) / 6);
        at(Math.sin(birth * 0.12) * 2, MIND_Y - 3, -(19 - k * 4.5) * tall, shotEye);
        at(0, MIND_Y - 0.4, 0, shotLook);
        return { eye: shotEye, look: shotLook, fov: 50, hideBody: true };
      }
      if (scope !== null) {
        const s = SIGHTS[scope];
        at(SCOPE[0], 46, -156, shotEye);
        shotLook.set(s.at[0] + Math.sin(clock * 0.23) * 3, s.at[1] + Math.sin(clock * 0.31) * 2, s.at[2]);
        return { eye: shotEye, look: shotLook, fov: Math.min(60, s.fov * tall), hideBody: true };
      }
      const t = beamT();
      if (beamShot > 0 && t !== null) {
        if (t < BEAM.charge) {
          // Out in front, looking back at the whole flower as it gathers light.
          const k = smooth(t / BEAM.charge);
          at(70 - k * 20, 16, -330 + k * 30, shotEye);
          at(0, 10, -150, shotLook);
          return { eye: shotEye, look: shotLook, fov: 62, hideBody: true };
        }
        const k = smooth((t - BEAM.charge) / (BEAM.grown - BEAM.charge));
        at(PIP.x + 62 - k * 22, PIP.y + 14 + k * 6, PIP.z + 52 - k * 10, shotEye);
        at(PIP.x, PIP.y, PIP.z, shotLook);
        return { eye: shotEye, look: shotLook, fov: 46 * tall, hideBody: true };
      }
      return null;
    },

    // ---- Friends on the Life Lift ------------------------------------------------------------
    rideTag: (): string | null => (travel?.kind === "lift" ? `life:${travel.up ? "u" : "d"}:${travel.start}` : null),
    rideAt(tag: string): { x: number; y: number; z: number } | null {
      const m = /^life:(u|d):(\d{12,14})$/.exec(tag);
      if (!m) return null;
      const t = (Date.now() - Number(m[2])) / 1000;
      if (t < 0 || t > LIFT_T + 2) return null;
      const p = liftAt(t, m[1] === "u", deps.groundY);
      return { x: p[0], y: p[1], z: p[2] };
    },

    /** Where to stand, and which way the camera looks (0 looks north, toward the city). */
    spawn(where: StarSpawn = "dock"): { pos: THREE.Vector3; yaw: number } {
      travel = null;
      scope = null;
      const at: Record<Exclude<StarSpawn, "shore">, [number, number, number, number]> = {
        dock: [DOCK_SPOT[0], DECK, DOCK_SPOT[2] - 6, Math.PI],
        bridge: [0, BRIDGE_Y, -71, 0],
        cradle: [0, DECK, -33, Math.PI],
        hall: [0, DECK, -81, Math.PI],
        grove: [48, DECK, 0, -Math.PI / 2],
        archive: [-48, DECK, 0, Math.PI / 2],
        zero: [0, DECK, 45, Math.PI],
        canteen: [43, DECK, -103, -Math.PI / 2],
        vent: [-43, DECK, -103, Math.PI / 2],
      };
      if (where === "shore") return { pos: api.shore.clone(), yaw: Math.PI };
      const a = at[where] ?? at.dock;
      return { pos: new THREE.Vector3(a[0] + CENTER[0], a[1] + CENTER[1] + 0.05, a[2] + CENTER[2]), yaw: a[3] };
    },

    dev: {
      state: () => ({ room, travel: travel?.kind ?? null, save, birth, beam: beamT(), life: ext.life(), song, caught: caught.filter(Boolean).length, party, visible: ROOM_IDS.filter((id) => int.rooms[id].visible) }),
      local: (p: THREE.Vector3) => [p.x - CENTER[0], p.y - CENTER[1], p.z - CENTER[2]],
      world: (x: number, y: number, z: number) => [x + CENTER[0], y + CENTER[1], z + CENTER[2]],
      reset() {
        save = { sparks: [], read: [], dream: null };
        store();
        born = 0;
        birth = null;
        watered.fill(false);
        caught.fill(false);
        mindColor.set(0x8fe0ff);
        scope = null;
      },
      /** Eye off the glass. */
      unscope: () => void (scope = null),
      grant,
      /** Seconds into the beam, for a photo. */
      beamAt: (t: number | null) => {
        beamStart = t === null ? null : Date.now() - t * 1000;
      },
      liftSeek: (t: number) => {
        if (travel?.kind === "lift") travel.start = Date.now() - t * 1000;
      },
      settle(secs: number) {
        for (let i = 0; i < secs * 20; i++) {
          stepBirth(0.05);
          surge = Math.max(0, surge - 0.05 * 0.45);
          clock += 0.05;
        }
      },
      song: () => song && { phase: song.phase, next: song.notes[song.step], pads: [0, 1, 2, 3].map(memoryPad) },
      giggle: (i: number) => giggleAt(i, clock),
    },

    dispose() {
      audio.dispose();
      mind.dispose();
      int.dispose();
      ext.dispose();
      holoCity?.dispose();
      dots.dispose();
      buds.forEach((b) => b.g.traverse((o) => (o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry.dispose()));
      trash.forEach((x) => x.dispose());
      mats.dispose();
      root.removeFromParent();
    },
  };
  return api;
}
