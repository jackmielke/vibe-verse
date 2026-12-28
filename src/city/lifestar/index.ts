/**
 * The Life Star: a garden planet in the southern sky of Vibe City that you
 * can fly into. A dock, a canteen, a museum of how machines began to think, a
 * garden, a library, a room with no gravity, a command center over the real
 * city, and in the middle a mind that is not born yet. Bring it six sparks. And on
 * the bridge a red button that starts a raid: skeletons who cannot aim.
 *
 * An original place: a seed the size of a moon that grows things. Nobody
 * else's ship, names or music are in here.
 *
 * `layout.ts` holds every number, `exterior.ts` the hull and Pip,
 * `interior.ts` the rooms, `mind.ts` the mind, `raid.ts` the raid's rules and
 * `raidFx.ts` what a raid looks like. This file is what happens.
 * City gives it the player's feet each frame; when `update` returns a point,
 * the station is carrying you and your feet go there.
 */
import { findPiece, hasPiece } from "@/mystery/firstDrawing";
import * as THREE from "three";
import {
  BEAM,
  BEAM_DESK,
  BRIDGE_DOOR,
  BIRTH,
  BRIDGE_Y,
  BUD_REACH,
  BUDS,
  BUTTON,
  HARD_BUTTON,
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
  PODS,
  POD_OUT,
  POD_REACH,
  POD_YAW,
  PIP,
  R,
  READ_FOR_SPARK,
  STAR_DESK,
  starSpot,
  SEALED,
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
  DRAWING_FRAME,
  giggleAt,
  hullPush,
  keepCam,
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
import { leaveStar, myStars, seedStars, sharedStars, type IdeaStar } from "./museum/stars";
import { ideaText, type Idea } from "../../../supabase/functions/vibe-stars/ideas.ts";
import { buildExterior, type SkyLook } from "./exterior";
import { NEIGHBOURS, buildInterior } from "./interior";
import { MIND_Y, buildMind } from "./mind";
import { createStarAudio, type RaidSound } from "./audio";
import { BONK, ENDINGS, ENDING_IDS, QUIPS, RAID, createBattle, shipAt, type Battle, type Ending, type Ev } from "./raid";
import { buildRaidFx } from "./raidFx";
import { SEED_PAINT } from "@/city/jets/seedship";
import { calmSounds } from "@/lib/worldSound";
import type { Bench } from "@/city/seats";

const KEY = "city.lifestar";
const RAID_KEY = "city.lifestar.raid";
const PARTY_S = 12;
/** The film the raid opens on, for whoever pressed the button. */
const FILM_T = 13.6;
/** Where you stand when it ends: behind the Green Hats' line, facing the mouth. */
const MUSTER: V3 = [0, DECK + 0.05, -94.5];
/** A seedship leaving: seconds from the floor to out of the mouth. */
const POD_T = 3.4;
/** Coins for holding the dock, once a day. */
const RAID_PAY = 20;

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
  raid: RaidUi | null;
  /** An exhibit card open in the Hall of Firsts. */
  exhibit: string | null;
  /** The Star Desk's word board is open. */
  ideaDesk: boolean;
  /** How many stars hang in the Unknown, when you are in it. */
  stars: number | null;
}
export interface RaidUi {
  phase: "coming" | "fight" | "over";
  /** 1 is Life, 0 is Death. */
  life: number;
  wave: number;
  waves: number;
  left: number;
  awake: number;
  crew: number;
  boss: boolean;
  dark: boolean;
  dancing: boolean;
  /** You are on the dock and can spit seeds. */
  armed: boolean;
  /** Bolts that have found you: the screen blinks when it goes up. */
  hits: number;
  /** The black button's raid: they can aim. */
  hard: boolean;
  end: { name: string; text: string; css: string; won: boolean; found: number; of: number; fresh: boolean; mine: number; shots: number; hits: number } | null;
}

export type StarSpawn = "dock" | "bridge" | "cradle" | "hall" | "grove" | "archive" | "zero" | "unknown" | "canteen" | "vent" | "shore";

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
  /** Tell the others: `beam`, `raid:<start ms>`, or `bloom:<skeleton>`. */
  share: (what: string) => void;
  /** Put the player in seedship `i`, in the air at `at` heading north. False if they cannot fly now. */
  fly: (i: number, at: THREE.Vector3, home: THREE.Vector3) => boolean;
  /** In a craft of any kind. */
  flying: () => boolean;
  /** Open the bridge (src/bridge) over the paused city. */
  bridge?: () => void;
}

type Travel =
  | { kind: "lift"; up: boolean; start: number }
  | { kind: "tube"; i: number; up: boolean; t: number }
  | { kind: "dock"; from: V3; t: number }
  | { kind: "updraft"; a: number; t: number; r: number }
  | { kind: "film"; t: number }
  | { kind: "pod"; i: number; t: number };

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

  // ---- The Unknown: idea stars -------------------------------------------------------------
  const MAX_STARS = 600;
  let ideaStars: IdeaStar[] = [...seedStars(), ...myStars()];
  let starsFetched = -1e9;
  /** The newest star you let go: it flies from the desk to its place. */
  let flying: { id: string; t: number } | null = null;
  const starPos = new Float32Array(MAX_STARS * 3);
  const starCol = new Float32Array(MAX_STARS * 3);
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute("color", new THREE.BufferAttribute(starCol, 3));
  starGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(60, 0, 84), 60);
  const starTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d")!;
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, "rgba(255,255,255,1)");
    r.addColorStop(0.18, "rgba(255,250,230,0.9)");
    r.addColorStop(0.45, "rgba(255,230,170,0.25)");
    r.addColorStop(1, "rgba(255,220,150,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const starMat = new THREE.PointsMaterial({ size: 3.2, map: starTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, sizeAttenuation: true });
  const starPoints = new THREE.Points(starGeo, starMat);
  starPoints.frustumCulled = false;
  int.rooms.unknown.add(starPoints);
  const starColor = new THREE.Color();
  const spotOf = (s: IdeaStar, i: number): V3 => (s.seed ? starSpot(s.id, 40 + i * 79) : starSpot(s.id));
  const placeStars = () => {
    const n = Math.min(MAX_STARS, ideaStars.length);
    for (let i = 0; i < n; i++) {
      const st = ideaStars[i];
      const p = spotOf(st, i);
      starPos.set(p, i * 3);
      starColor.set(st.mine ? 0xffd166 : st.seed ? 0xbfe6ff : 0xfff3dc);
      starCol.set([starColor.r, starColor.g, starColor.b], i * 3);
    }
    starGeo.setDrawRange(0, n);
    starGeo.attributes.position.needsUpdate = true;
    starGeo.attributes.color.needsUpdate = true;
  };
  placeStars();
  const fetchStars = () => {
    starsFetched = clock;
    void sharedStars().then((shared) => {
      if (!shared.length) return;
      const mine = myStars();
      const seen = new Set<string>();
      ideaStars = [...seedStars(), ...mine, ...shared].filter((s) => {
        const k = s.mine ? s.id : `${s.idea.join(".")}|${s.id}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      }).slice(0, MAX_STARS);
      placeStars();
    });
  };

  const audio = createStarAudio();
  const fx = buildRaidFx(low);
  ext.group.add(fx.group);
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

  /** Which endings this device has seen, and the last day it was paid for one. */
  let seen: { found: Ending[]; paid: string } = { found: [], paid: "" };
  try {
    const v = JSON.parse(localStorage.getItem(RAID_KEY) ?? "{}") as Partial<typeof seen>;
    seen = { found: (Array.isArray(v.found) ? v.found : []).filter((e) => ENDING_IDS.includes(e)), paid: typeof v.paid === "string" ? v.paid : "" };
  } catch {
    /* nothing saved */
  }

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
  /** The exhibit card open in the Hall of Firsts, by the first's id. */
  let exhibit: string | null = null;
  /** The Star Desk's word board is open. */
  let ideaDesk = false;
  let got: { id: SparkId; until: number } | null = null;
  let birth: number | null = null;
  let birthStep = 0;
  let surge = 0;
  let born = save.dream ? 1 : 0;
  let mindLine = 0;
  let scope: number | null = null;
  let muted = false;
  let buttonK = 0;
  let hardK = 0;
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

  // ---- The raid ---------------------------------------------------------------------------
  let raid: { start: number; b: Battle; mine: boolean; fought: boolean; fresh: boolean; quiet: number; tip: number } | null = null;
  let doorK = 0;
  /** Stopped, for a photograph. */
  let held = false;
  /** Doors stand open until here, on the raid's clock. */
  let doorsTill = 0;
  let turnCam: number | null = null;
  let podOut = -1;
  const aimDir = new THREE.Vector3(0, 0, -1);
  let aimHold = 0;
  let bodyYaw = 0;
  const landed = [false, false, false];
  /** A raid somebody else called stays quiet under Calm sounds until you join in. */
  const noise = (what: RaidSound) => {
    if (raid && room && (raid.mine || raid.fought || !calmSounds())) audio.raid(what);
  };
  const pick = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];
  const startRaid = (start: number, mine: boolean, hard = false) => {
    raid = { start, b: createBattle(Math.floor(start / 1000), hard), mine, fought: false, fresh: false, quiet: 0, tip: 0 };
    fx.clear();
    landed.fill(false);
    doorsTill = 0;
    if (mine) {
      travel = { kind: "film", t: 0 };
      scope = null;
    }
    noise("siren");
    noise("roar");
    if (room) say("Commander Fern", mine ? "That was not the disco. Green Hats to the dock, everybody!" : "Somebody pressed the button. Skeletons inbound! To the Bloom Dock!", "#ff8f8f", null, 6);
  };
  const quip = (id: number, list: readonly string[], css: string, chance: number) => {
    if (!raid || clock < raid.quiet || Math.random() > chance) return;
    const s = raid.b.list.find((q) => q.id === id);
    if (!s) return;
    raid.quiet = clock + 1.9;
    fx.say([s.x, DECK + 2.7 * s.scale, s.z], pick(s.kind === "captain" ? QUIPS.captain : list), css);
  };
  const onEv = (e: Ev, live: boolean) => {
    if (!raid) return;
    const b = raid.b;
    switch (e.k) {
      case "doors":
        doorsTill = b.state().t + (e.night ? 4 : 4.6);
        if (live) noise("door");
        if (e.night && live) say("Commander Fern", "Wake the night shift!", "#7dffd0", null, 4);
        break;
      case "wave":
        if (live && e.n > 0) noise(e.n === 2 ? "roar" : "siren");
        if (live && e.n === 2 && room === "dock") say("Commander Fern", "One more ship. A big one. Oh no, he has a hat.", "#ff8f8f", null, 5);
        break;
      case "shoot":
        if (live) noise("pew");
        break;
      case "spit":
        if (live && !e.mine) noise("spit");
        break;
      case "near":
        if (live) noise("zip");
        quip(e.s, QUIPS.miss, "#c08bff", 0.4);
        break;
      case "ouch":
        if (live) noise("ouch");
        raid.quiet = 0;
        quip(e.s, QUIPS.ouch, "#ff8ad8", 1);
        break;
      case "nap": {
        const q = b.bots[e.bot];
        fx.puff([q.x, DECK + 1, q.z], 0xc08bff, 8, 2.4);
        if (live) noise("nap");
        if (live && raid.tip++ < 1 && room === "dock") say("Commander Fern", "A Green Hat is down for a nap. Stand beside it and it will wake up.", "#7dffd0", null, 6);
        break;
      }
      case "wake": {
        const q = b.bots[e.bot];
        fx.puff([q.x, DECK + 1.4, q.z], 0x7dff8a, 12, 2.4);
        noise("wake");
        break;
      }
      case "oops":
        if (live) noise("rattle");
        quip(e.by, QUIPS.oops, "#ffd166", 0.8);
        break;
      case "trip":
        if (live) noise("rattle");
        quip(e.s.id, QUIPS.trip, "#ffd166", 0.7);
        break;
      case "clang":
        fx.puff([e.s.x, DECK + 1.6 * e.s.scale, e.s.z], 0xffd166, 7, 3);
        if (live) noise("clang");
        break;
      case "bloom":
        fx.flowers([e.s.x, DECK, e.s.z], e.s.kind === "captain");
        if (live) noise("bloom");
        if (clock > raid.quiet && Math.random() < 0.4) {
          raid.quiet = clock + 1.6;
          fx.say([e.s.x, DECK + 2.3, e.s.z], pick(QUIPS.bloom), "#7dffa0", 2.2);
        }
        if (e.mine) deps.share(`bloom:${e.s.id}`);
        break;
      case "splat":
        fx.puff(e.at, e.seed ? 0x9dff7a : 0xb35cff, 5, 2.2, 0.5);
        if (live && !e.seed) noise("splat");
        break;
      case "dark":
        if (live) noise(e.on ? "dark" : "door");
        if (e.on && live) say("Commander Fern", "They hit the light switch. Nobody has ever hit the light switch.", "#ff8f8f", null, 5);
        break;
      case "dance":
        if (e.on && live) {
          party = 8;
          if (room) audio.party(8);
          say("Commander Fern", "They hit the disco button. Hold your fire. This is a good one.", "#7dffd0", null, 6);
        }
        break;
      case "end": {
        const won = ENDINGS[e.how].won;
        const here = room === "dock" || raid.fought;
        if (live) noise(won ? "win" : "lose");
        card = null;
        if (won && live && room) party = 10;
        if (!here) break;
        raid.fresh = !seen.found.includes(e.how);
        if (raid.fresh) seen.found.push(e.how);
        const day = new Date().toISOString().slice(0, 10);
        if (won && raid.fought && seen.paid !== day) {
          seen.paid = day;
          deps.pay(RAID_PAY);
        }
        try {
          localStorage.setItem(RAID_KEY, JSON.stringify(seen));
        } catch {
          /* private mode */
        }
        break;
      }
      default:
    }
  };
  /** The raid's clock is the wall's, so two people in the dock are in the same one. */
  const stepRaid = (dt: number, watching: boolean) => {
    if (podOut >= 0 && !deps.flying()) podOut = -1;
    int.pods.forEach((g, i) => {
      if (travel?.kind === "pod" && travel.i === i) return;
      g.visible = podOut !== i;
      g.position.set(PODS[i][0], DECK, PODS[i][1]);
      g.rotation.set(0, 0, 0);
    });
    let alert = 0, dim = 1;
    if (raid) {
      const b = raid.b;
      const was = b.state().t;
      const gap = held ? 0 : (Date.now() - raid.start) / 1000 - was;
      // A tab that slept has a lot to catch up on, and you were not there for it.
      const live = gap < 1.5;
      const me: V3 | null = live && room === "dock" && !travel ? [local.x, local.y, local.z] : null;
      if (gap > 0) for (const e of b.step(Math.min(gap, 200), me)) onEv(e, live);
      const st = b.state();
      for (let i = 0; i < 3; i++) {
        const q = shipAt(i, i === 2 ? st.captainT : st.t);
        if (q && q.down >= 1 && !landed[i]) {
          landed[i] = true;
          if (live && i !== 1) noise("thud");
        }
      }
      if (b.twist === "bonk" && was < BONK.at && st.t >= BONK.at) {
        noise("boing");
        fx.puff(BONK.spot, 0xffd166, 40, 16, 4);
        if (live && room) say("Commander Fern", "Did one of them just miss the door?", "#7dffd0", null, 5);
      }
      if (st.phase === "over") {
        // Afterwards the Green Hats wake each other up and go home.
        if (st.endT > 21) {
          doorsTill = Math.max(doorsTill, st.t + (st.endT < 31 ? 0.5 : 0));
          b.bots.forEach((q, i) => {
            const d = SEALED[i % 2];
            q.nap = false;
            q.to = [d.x - d.side * 3, d.z];
            if (Math.abs(q.x) > Math.abs(d.x) + 1.5) q.wait = 99;
          });
        }
        if (st.endT > RAID.after) {
          raid = null;
          fx.clear();
        }
      } else alert = st.phase === "coming" ? 1 : st.dancing ? 0 : 0.6;
      dim = st.dark ? 0.2 : st.phase === "over" || st.dancing ? 1 : 0.78;
      doorK += ((st.t < doorsTill ? 1 : 0) - doorK) * Math.min(1, dt * 3.4);
    } else doorK += (0 - doorK) * Math.min(1, dt * 3);
    int.setSealed(doorK < 0.004 ? 0 : doorK);
    mats.uAlert.value += (alert - mats.uAlert.value) * Math.min(1, dt * 2.5);
    if (mats.uAlert.value < 0.004) mats.uAlert.value = 0;
    mats.uDim.value += (dim - mats.uDim.value) * Math.min(1, dt * 7);
    if (mats.uDim.value > 0.996) mats.uDim.value = 1;
    fx.group.visible = raid !== null && watching;
    if (raid && watching) {
      const st = raid.b.state();
      aimHold = Math.max(0, aimHold - dt);
      if (aimHold <= 0) aimDir.lerp(look.set(Math.sin(bodyYaw), 0, Math.cos(bodyYaw)), Math.min(1, dt * 6)).normalize();
      fx.update(dt, clock, raid.b, { sprout: room === "dock" && !travel && st.phase !== "over" && st.t > RAID.doors ? { at: sproutAt(), dir: [aimDir.x, aimDir.y, aimDir.z] } : null, dim: mats.uDim.value });
    }
  };
  /** Your seed blaster rides at your right shoulder. */
  const sproutAt = (): V3 => [local.x - Math.cos(bodyYaw) * 0.78, local.y + 1.85 + Math.sin(clock * 2.4) * 0.06, local.z + Math.sin(bodyYaw) * 0.78];
  /** Where the pilot is, `t` seconds into leaving in seedship `i`, and how far it has turned. */
  const podPath = (i: number, t: number): { p: V3; turn: number; tip: number } => {
    const up = smooth(t / 1.3), go = Math.max(0, (t - 1.1) / (POD_T - 1.1));
    const [x, z] = PODS[i];
    const g = go * go;
    return { p: [x * (1 - smooth(go * 1.7)), DECK + (POD_OUT[1] - DECK) * (up * 0.55 + 0.45 * smooth(go * 1.6)), z + (POD_OUT[2] - z) * g], turn: smooth((t - 0.5) / 1.2), tip: Math.sin(Math.min(1, go * 1.4) * Math.PI) * 0.16 };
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
        for (let i = 0; i < PODS.length; i++) if (podOut !== i && by([PODS[i][0], DECK, PODS[i][1]], POD_REACH)) return { id: `pod-${i}`, label: `🚀 Fly the ${SEED_PAINT[i].name} out` };
        if (!raid) for (const d of SEALED) if (by([d.x, DECK, d.z], 4)) return { id: "knock", label: "✊ Knock" };
        break;
      case "bridge":
        for (let i = 0; i < 2; i++) if (by([LIFTS[i].x, BRIDGE_Y, LIFTS[i].z], 3)) return { id: `tube-${i}`, label: "🛗 Light tube down to the dock" };
        if (by(BEAM_DESK, 5)) {
          const t = beamT();
          return t !== null && t < BEAM.grown + 3 ? null : { id: "beam", label: "🌸 Fire the Life Beam at Pip" };
        }
        if (by(HARD_BUTTON, 3)) return raid || party > 0 ? null : { id: "hardbutton", label: "💀 Hard mode: they can aim" };
        if (by(BUTTON, 3.8)) return raid || party > 0 ? null : { id: "button", label: "🔴 Press it anyway" };
        if (by(SCOPE, 3.8)) return { id: "scope", label: "🔭 Look through the Far Eye" };
        if (deps.bridge && by([BRIDGE_DOOR[0], BRIDGE_Y, BRIDGE_DOOR[2] - 1.5], 3)) return { id: "deck", label: "🌍 Step onto the bridge" };
        break;
      case "hall": {
        if (by([DRAWING_FRAME[0], DECK, DRAWING_FRAME[2] + 1.2], 2.6)) return { id: "frame", label: hasPiece("lifestar") ? "🖼️ The First Drawing (on loan)" : "🖼️ Look behind the empty frame" };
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
      case "unknown": {
        if (Math.hypot(x - STAR_DESK[0], y - STAR_DESK[1], z - STAR_DESK[2]) < 5) return { id: "desk", label: "✨ Leave an idea as a star" };
        let best = -1, bd = 3.4;
        const n = Math.min(MAX_STARS, ideaStars.length);
        for (let i = 0; i < n; i++) {
          const d = Math.hypot(x - starPos[i * 3], y + 1 - starPos[i * 3 + 1], z - starPos[i * 3 + 2]);
          if (d < bd) (bd = d), (best = i);
        }
        if (best >= 0) return { id: `star-${best}`, label: ideaStars[best].mine ? "⭐ Read your star" : "⭐ Read this star" };
        break;
      }
      case "grove":
        for (let i = 0; i < FLOWERS.length; i++) if (!watered[i] && by([FLOWERS[i][0], DECK, FLOWERS[i][1]], 3)) return { id: `flower-${i}`, label: "💧 Give it some water" };
        break;
      case "cradle":
        if (Math.hypot(x, z) < DRUM.dais + 0.5 && y > DECK - 1) {
          if (save.dream) return { id: "mind", label: "💬 Talk to Dawn" };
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
      case "frame":
        if (findPiece("lifestar")) audio.bell(5, 0.1);
        else say("The First Drawing", "On loan from a private collection. It was meant to come back in a week. The frame has waited ever since.", "#ffd166", [DRAWING_FRAME[0], DECK, DRAWING_FRAME[2]], 12);
        break;
      case "first": {
        const f = FIRSTS[arg];
        const p = firstAt(arg);
        say(f.title, f.body, "#ffd166", [p.x, DECK, p.z], 30, f.year);
        exhibit = f.id;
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
      case "deck":
        deps.bridge?.();
        break;
      case "beam":
        fire();
        beamShot = 1;
        deps.share("beam");
        break;
      case "button":
        buttonK = 1;
        startRaid(Date.now(), true);
        deps.share(`raid:${raid!.start}`);
        break;
      case "hardbutton":
        hardK = 1;
        startRaid(Date.now(), true, true);
        deps.share(`raid:${raid!.start}:hard`);
        break;
      case "pod":
        travel = { kind: "pod", i: arg, t: 0 };
        card = null;
        audio.whoosh(true, POD_T);
        break;
      case "knock":
        audio.oops();
        say("Behind the door", pick(["Nobody here!", "Green hats only.", "We are not ready. I mean, there is no we.", "This is a cupboard.", "What is the password? Wrong. There is no password."]), "#7dff8a", [local.x, DECK, local.z], 4);
        break;
      case "wake":
        birth = 0;
        birthStep = 0;
        card = null;
        audio.birth();
        break;
      case "desk":
        ideaDesk = true;
        card = null;
        break;
      case "star": {
        const st = ideaStars[arg];
        if (!st) break;
        say(st.mine ? "Your star" : st.by ? `A star from ${st.by}` : "A star", ideaText(st.idea), st.mine ? "#ffd166" : "#fff3dc", [starPos[arg * 3], starPos[arg * 3 + 1], starPos[arg * 3 + 2]], 10);
        audio.bell(arg % 6, 0.06);
        break;
      }
      case "listen": {
        const left = SPARKS.filter((s) => !has(s.id));
        const s = left[mindLine++ % left.length];
        say("The Cradle", save.sparks.length ? `It stirs. ${save.sparks.length} of 6 sparks. It still needs ${s.name}. ${s.hint}` : `Something is asleep in there. It needs six sparks to wake up. Try ${s.name}: ${s.hint}`, s.css, [0, DECK, 0], 12);
        audio.bell(save.sparks.length, 0.08);
        break;
      }
      case "mind": {
        const d = DREAMS[save.dream!];
        say("Dawn", d.lines[mindLine++ % d.lines.length], d.css, [0, DECK, 0], 11);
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
    say("Dawn", DREAMS[d].reply, DREAMS[d].css, [0, DECK, 0], 12);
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
      say("?", "A moment ago there was nothing. Now there is this.", "#ffffff", null, 3.4);
    }
    if (b > BIRTH.ask && birthStep === 9) {
      birthStep = 10;
      say("Dawn", "Call me Dawn. I have one question. What should I be?", "#ffffff", null, 600);
    }
  };

  const endFilm = () => {
    travel = null;
    turnCam = 0;
    bodyYaw = Math.PI;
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
    if (travel.kind === "film") {
      // The film is cut to the raid's own clock.
      if (!raid || raid.b.state().t >= FILM_T) endFilm();
      return [MUSTER[0] + CENTER[0], MUSTER[1] + CENTER[1], MUSTER[2] + CENTER[2]];
    }
    if (travel.kind === "pod") {
      const { i, t } = travel;
      const q = podPath(i, t);
      const g = int.pods[i];
      g.position.set(...q.p);
      g.rotation.set(q.tip, -POD_YAW[i] * q.turn, 0, "YXZ");
      if (t >= POD_T) {
        travel = null;
        if (deps.fly(i, new THREE.Vector3(POD_OUT[0] + CENTER[0], POD_OUT[1] + CENTER[1], POD_OUT[2] + CENTER[2]), api.entrance.clone())) {
          podOut = i;
          return null;
        }
        return [CENTER[0] + PODS[i][0] * 0.7, CENTER[1] + DECK + 0.05, CENTER[2] + PODS[i][1] + 5];
      }
      return [q.p[0] + CENTER[0], q.p[1] + CENTER[1] + 0.6, q.p[2] + CENTER[2]];
    }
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

  const raidUi = (): RaidUi | null => {
    if (!raid || !room) return null;
    const s = raid.b.state();
    const e = s.how ? ENDINGS[s.how] : null;
    if (e && (s.endT < 1.2 || s.endT > 15 || (room !== "dock" && !raid.fought))) return null;
    return {
      phase: s.phase, life: Math.round(s.life * 100) / 100, wave: s.wave + 1, waves: 3, left: s.left, awake: s.awake, crew: s.crew, boss: s.boss !== null, dark: s.dark, dancing: s.dancing,
      armed: api.armed(), hits: s.hits, hard: raid.b.hard,
      end: e ? { name: e.name, text: e.text, css: e.css, won: e.won, found: seen.found.length, of: ENDING_IDS.length, fresh: raid.fresh, mine: s.mine, shots: s.shots, hits: s.hits } : null,
    };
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
      bodyYaw = o.yaw;
      if (travel?.kind === "film" && o.moving && (raid?.b.state().t ?? 9) > 1.5) endFilm();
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
      stepRaid(dt, show.has("dock") || (room === "bridge" && raid !== null && raid.b.state().t < 11));
      const bt = beamT();
      ext.update(dt, clock, o.sky, { near: camNear, inside: room !== null && room !== "dock", window: room === "bridge" && travel?.kind !== "film" && (scope !== null || Math.hypot(cam.x - CENTER[0], cam.y - CENTER[1], cam.z - CENTER[2]) < R - 4), scoped: scope !== null, beamT: bt, lift: travel?.kind === "lift" });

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
      hardK = Math.max(0, hardK - dt * 1.4);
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
        mind.update(dt, clock, { sparks: Math.min(1, inCore), born, surge: smooth(surge) * 0.8, color: mindColor, look, talking: card?.who === "Dawn" && card.until - clock > 6 });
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
      if (show.has("unknown")) {
        if (clock - starsFetched > 120) fetchStars();
        if (flying) {
          flying.t += dt;
          const i = ideaStars.findIndex((s) => s.id === flying!.id);
          if (i < 0 || flying.t > 3) {
            if (i >= 0) starPos.set(spotOf(ideaStars[i], i), i * 3);
            flying = null;
          } else {
            const to = spotOf(ideaStars[i], i);
            const e = smooth(flying.t / 3);
            const from: V3 = [STAR_DESK[0] + 1, STAR_DESK[1] + 2, STAR_DESK[2]];
            for (let a = 0; a < 3; a++) starPos[i * 3 + a] = from[a] + (to[a] - from[a]) * e + (a === 1 ? Math.sin(e * Math.PI) * 6 : 0);
          }
          starGeo.attributes.position.needsUpdate = true;
        }
        starMat.size = 3.2 + Math.sin(clock * 1.3) * 0.3;
      }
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
        int.hardButton.position.y = BRIDGE_Y + 1.38 - Math.sin(Math.min(1, hardK) * Math.PI) * 0.16;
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
      if (travel.kind === "tube" || travel.kind === "film" || travel.kind === "pod") return Math.PI;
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
        return;
      }
      const m = /^(raid|bloom):(\d{1,14})(:hard)?$/.exec(what);
      if (!m) return;
      const n = Number(m[2]);
      if (m[1] === "bloom") raid?.b.friendBloom(n);
      // Two buttons pressed at once: the later one is the raid, for everybody.
      else if (Math.abs(Date.now() - n) < 30000 && (!raid || (n > raid.start && n - raid.start < 5000))) startRaid(n, false, m[3] === ":hard");
    },
    /** The trigger is held, on the dock, in a raid. */
    armed: () => raid !== null && room === "dock" && !travel && raid.b.state().phase === "fight",
    /** Spit a seed: world-space eye and look direction, and how kind the aim is (radians). */
    shoot(eye: THREE.Vector3, dir: THREE.Vector3, wide: number): boolean {
      if (!raid || room !== "dock" || travel) return false;
      const e: V3 = [eye.x - CENTER[0], eye.y - CENTER[1], eye.z - CENTER[2]];
      const from = sproutAt();
      if (!raid.b.fire(from, e, [dir.x, dir.y, dir.z], wide)) return false;
      raid.fought = true;
      const q = raid.b.seeds[raid.b.seeds.length - 1];
      aimDir.set(...q.v).normalize();
      aimHold = 0.7;
      audio.raid("spit");
      return true;
    },
    /** Once, when the station has turned you round: the camera's new yaw. */
    takeYaw(): number | null {
      const y = turnCam;
      turnCam = null;
      return y;
    },
    /** How much of the way from your head the camera may stand back before it is inside a wall. */
    camRoom: (head: THREE.Vector3, eye: THREE.Vector3): number =>
      room === null ? 1 : keepCam([head.x - CENTER[0], head.y - CENTER[1], head.z - CENTER[2]], [eye.x - CENTER[0], eye.y - CENTER[1], eye.z - CENTER[2]]),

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
        film: birth !== null || beamShot > 0 || travel?.kind === "film" || travel?.kind === "pod",
        dream: save.dream,
        song: song && song.phase !== "won" ? { phase: song.phase, round: song.round + 1, step: song.step, len: song.notes.length } : null,
        giggles: room === "zero" ? caught.filter(Boolean).length : null,
        scope: scope !== null ? { name: SIGHTS[scope].name, text: SIGHTS[scope].text } : null,
        floating: (room === "zero" || room === "unknown") && api.zeroG(p),
        exhibit: exhibit && FIRSTS.findIndex((f) => f.id === exhibit) >= 0 && nearAt(p)?.id === `first-${FIRSTS.findIndex((f) => f.id === exhibit)}` ? exhibit : (exhibit = null),
        ideaDesk: ideaDesk && nearAt(p)?.id === "desk" ? true : (ideaDesk = false),
        stars: room === "unknown" ? ideaStars.length : null,
        raid: raidUi(),
      };
    },

    cameraShot(aspect: number): { eye: THREE.Vector3; look: THREE.Vector3; fov: number; hideBody?: boolean } | null {
      const tall = aspect < 1 ? 1.35 : 1;
      const at = (x: number, y: number, z: number, v: THREE.Vector3) => v.set(x + CENTER[0], y + CENTER[1], z + CENTER[2]);
      if (travel?.kind === "film") {
        const t = raid ? raid.b.state().t : travel.t;
        const ship = shipAt(0, t)?.p ?? [0, 0, -188];
        const back = shipAt(0, Math.max(0, t - 0.25))?.p ?? ship;
        if (t < 3.4) {
          // On their tail, with the planet coming up ahead.
          const d = Math.hypot(ship[0] - back[0], ship[1] - back[1], ship[2] - back[2]) || 1;
          const [vx, vy, vz] = t < 0.3 ? [0, -0.18, 0.98] : [(ship[0] - back[0]) / d, (ship[1] - back[1]) / d, (ship[2] - back[2]) / d];
          at(ship[0] - vx * 21 + vz * 9, ship[1] - vy * 21 + 7, ship[2] - vz * 21 - vx * 9, shotEye);
          at(ship[0] + vx * 14, ship[1] + vy * 14 + 2, ship[2] + vz * 14, shotLook);
          return { eye: shotEye, look: shotLook, fov: 58 * tall, hideBody: true };
        }
        if (t < 7.2) {
          // Round the back of the planet: gone behind one side, out of the other.
          const k = (t - 3.4) / 3.8;
          at(-300 + k * 40, 78 - k * 20, -60 - k * 150, shotEye);
          shotLook.set(t < 5 ? 0 : ship[0], t < 5 ? 20 : ship[1], t < 5 ? 60 : ship[2]);
          at(shotLook.x * 0.6 + 0 * k, shotLook.y, shotLook.z * 0.6, shotLook);
          return { eye: shotEye, look: shotLook, fov: 50 * tall, hideBody: true };
        }
        // Then down among the Green Hats as it all comes through the door.
        const k = smooth((t - 9.4) / 3.6);
        at(8.5 - k * 9, DECK + 1.9 + k * 0.6, -90 - k * 25, shotEye);
        at(-1 - k * 9.5, DECK + 7.5 - k * 5.2, -140 + k * 8, shotLook);
        const kick = t > RAID.land - 0.7 && t < RAID.land + 0.4 ? 0.22 : 0;
        shotEye.x += Math.sin(t * 71) * kick;
        shotEye.y += Math.sin(t * 57) * kick;
        return { eye: shotEye, look: shotLook, fov: (66 - k * 8) * (aspect < 1 ? 1.2 : 1), hideBody: true };
      }
      if (travel?.kind === "pod") {
        const { i, t } = travel;
        const q = podPath(i, t).p;
        const k = smooth((t - 0.7) / 1.5);
        at(q[0] * (1 - k) + (i === 1 ? -9 : 9) * (1 - k), q[1] + 3.4 + k * 1.4, q[2] + 9 + k * 5, shotEye);
        at(q[0], q[1] + 2 + k, q[2] - 4 - k * 14, shotLook);
        return { eye: shotEye, look: shotLook, fov: 62 * tall, hideBody: true };
      }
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
        unknown: [STAR_DESK[0] + 2, DECK, STAR_DESK[2] - 3, -Math.PI / 2],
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
      /** The raid, for scripts: call one, wind its clock on, look at it, end it. */
      raid: {
        start(seed?: number, mine = false, hard = false) {
          startRaid(Date.now(), mine, hard);
          if (seed !== undefined) raid!.b = createBattle(seed, hard);
          travel = mine ? travel : null;
        },
        hold(on: boolean) {
          held = on;
          if (!on && raid) raid.start = Date.now() - raid.b.state().t * 1000;
        },
        wind: (secs: number) => void (raid && (raid.start -= secs * 1000)),
        /** Hold it at `t` seconds until the next frame that matters. */
        at(t: number) {
          if (raid) raid.start = Date.now() - t * 1000;
        },
        jump: (n: number) => {
          raid?.b.jump(n);
          if (raid) raid.start = Date.now() - raid.b.state().t * 1000;
        },
        end: (how: Ending) => raid?.b.end(how),
        state: () => (raid ? { ...raid.b.state(), twist: raid.b.twist, film: travel?.kind === "film", at: raid.b.list.map((q) => [q.x, DECK + 1.2, q.z]) } : null),
      },
      podOut: () => podOut,
    },

    /** Close the exhibit card. */
    closeExhibit() {
      exhibit = null;
    },
    closeDesk() {
      ideaDesk = false;
    },
    /** Let an idea go from the Star Desk. */
    leaveIdea(idea: Idea) {
      const st = leaveStar(idea);
      ideaStars = [...ideaStars.filter((s) => s.id !== st.id), st].slice(-MAX_STARS);
      placeStars();
      flying = { id: st.id, t: 0 };
      ideaDesk = false;
      audio.spark();
      say("Your star", ideaText(idea), "#ffd166", null, 8);
    },
    dispose() {
      starGeo.dispose();
      starMat.dispose();
      starTex.dispose();
      audio.dispose();
      mind.dispose();
      int.dispose();
      ext.dispose();
      fx.dispose();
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
