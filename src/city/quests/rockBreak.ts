/**
 * Rock Break: bust Lucky Lou out of The Rock.
 *
 * The Rock (src/city/bay/prison.ts) was scenery: a cellhouse, a lighthouse and
 * a searchlight nobody was behind. Now it is guarded, all day, by five guards
 * with water guns (one walks the cellhouse roof), and Lucky Lou sits in a cage
 * in the north yard asking for help.
 *
 * Talk to Lou and the break is on:
 *   1. Three keys are hidden on the island: on the cellhouse roof (the steps
 *      are at the east end), by the lighthouse, and under the guard tower.
 *   2. Two searchlights sweep the ground, in daylight too. Get caught in one,
 *      or walk in front of a guard, and the alarm climbs; a guard who sees you
 *      gives chase and sprays you. Soaked through, you are marched back to the
 *      yard (you keep your keys).
 *   3. Splat a guard (paintball, Super Soaker or a laser) and he sits down
 *      dizzy for a while. No guns? Lou slips you a loaner paintball marker.
 *   4. Three keys open the cage. Lou follows you, the bell rings, and every
 *      guard comes running: get to the getaway boat on the west cliff.
 *   5. The boat runs you both to the Vibe City pier with a guard boat on your
 *      tail. You face backwards; hold fire to swamp it for a bonus.
 *
 * Nothing here is a real gun: the guards carry water guns, and what you
 * shoot them with is whatever mayhem has in your hand. They take hits through
 * mayhem's `extraTargets` (`targets()` below), which adds no heat.
 *
 * Like every quest, the boat ride holds the player by returning `lock`.
 */
import * as THREE from "three";
import { GUNS, type GunKind } from "@/city/mayhem";
import { PRISON_TOP, PRISON_X, PRISON_Z } from "../bay/prison";
import { buildConvict, buildGuard, type Walker } from "./npc";
import { dist2, load, save, today, wrap, type Dialog, type Prompt, type QuestCtx, type QuestHost, type QuestStep } from "./common";

const X = PRISON_X;
const Z = PRISON_Z;
const TOP = PRISON_TOP;
/** The walkable plateau, a little inside its rim. */
const PLATEAU = 31.5;
/** The cellhouse, as in prison.ts. */
const CELL = { minX: X - 21, maxX: X + 15, minZ: Z - 10.5, maxZ: Z + 2.5, roof: TOP + 10 };
const ROUND: Array<[number, number, number]> = [
  [X + 18, Z - 16, 3.8], // water tower
  [X - 20, Z + 14, 2.6], // lighthouse
];
const CAGE = new THREE.Vector3(X - 4, TOP, Z - 19);
const YARD = new THREE.Vector3(X - 4, TOP + 0.2, Z - 14.5);
const RAFT = new THREE.Vector3(X - 31, TOP, Z + 2);
const KEYS: THREE.Vector3[] = [
  new THREE.Vector3(X - 15, CELL.roof + 1, Z - 6),
  new THREE.Vector3(X - 16.5, TOP + 1, Z + 18),
  new THREE.Vector3(X + 20, TOP + 1, Z + 16),
];
const KEY_WHERE = ["on the cellhouse roof", "by the lighthouse", "under the guard tower"];
/** Getaway route, from below the west cliff to the city pier's north side. */
const ROUTE = new THREE.CatmullRomCurve3([
  new THREE.Vector3(X - 42, 0.3, Z + 2),
  new THREE.Vector3(X - 49, 0.3, Z + 34),
  new THREE.Vector3(X - 12, 0.3, Z + 72),
  new THREE.Vector3(-290, 0.3, -196),
  new THREE.Vector3(-246, 0.3, -183),
  new THREE.Vector3(-226, 0.3, -180.6),
]);
const BOAT_SPEED = 12;
const PIER_DROP = new THREE.Vector3(-226, 1.75, -176);

const GUARD_HP = 10;
const DIZZY = 15;
const SEE = 9;
const SPRAY_RANGE = 10;
const SPRAY_EVERY = 0.6;
const SOAK_HIT = 7;
const CHASE_HP = 40;
const SAVE_KEY = "city.quest.rock";
const PAY_FIRST = 150;
const PAY_AGAIN = 50;
const PAY_BOAT = 40;

type Phase = "idle" | "keys" | "escape" | "boat" | "free";

interface Guard {
  w: Walker;
  route: Array<[number, number]>;
  roof: boolean;
  leg: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  /** Seconds left sat down dizzy. */
  down: number;
  /** Seconds left chasing; 0 is patrolling. */
  chase: number;
  cool: number;
  splat: THREE.Mesh | null;
  stars: THREE.Group;
}

export interface RockBreakQuest {
  group: THREE.Group;
  at: THREE.Vector3;
  update(ctx: QuestCtx): QuestStep | null;
  prompt(ctx: QuestCtx): Prompt | null;
  dialog(): Dialog | null;
  choose(id: string): void;
  closeDialog(): void;
  tracker(ctx: QuestCtx): { emoji: string; text: string; sub?: string; target?: THREE.Vector3 } | null;
  /** On the getaway boat. */
  aboard(): boolean;
  /** What a player's round can hit on The Rock (for mayhem's extraTargets). */
  targets(): Array<{ x: number; y?: number; z: number; hit(kind: GunKind): void }>;
  /** Who is where and doing what, for the thought bubbles (`rockMinds.ts`). */
  minds(): RockSnapshot;
  /** A riot in the yard: for this long the guards hurry there and look nowhere else. */
  ruckus(seconds: number): void;
  log(): { title: string; status: string };
  dev(op?: string, arg?: number): unknown;
  dispose(): void;
}

export interface RockSnapshot {
  phase: Phase;
  alarm: number;
  soak: number;
  keys: number;
  guards: Array<{ x: number; y: number; z: number; yaw: number; roof: boolean; state: "patrol" | "chase" | "down" | "riot" }>;
  lou: { x: number; y: number; z: number; out: boolean };
}

/** Where a riot happens: the north yard, between the cellhouse and Lou's cage. */
export const ROCK_YARD = { x: X - 4, z: Z - 14.5, top: TOP, minX: X - 19, maxX: X + 12, minZ: Z - 17.5, maxZ: Z - 12 };

export function buildRockBreak(host: QuestHost): RockBreakQuest {
  const group = new THREE.Group();
  group.name = "quest.rock";
  const trash: Array<{ dispose(): void }> = [];
  const K = <T extends { dispose(): void }>(x: T) => (trash.push(x), x);
  const rec = load(SAVE_KEY, { day: "", today: 0, total: 0, best: 0 });

  // ---- Lou's cage ---------------------------------------------------------------
  const steel = K(new THREE.MeshStandardMaterial({ color: 0x4a5058, metalness: 0.6, roughness: 0.45 }));
  const gate = new THREE.Group();
  {
    const bars: THREE.BufferGeometry[] = [];
    const W = 5;
    const D = 4;
    const H = 2.8;
    const bar = (x: number, z: number) => bars.push(new THREE.CylinderGeometry(0.045, 0.045, H, 6).translate(x, H / 2, z));
    for (let i = 0; i <= 10; i++) {
      const x = -W / 2 + (i * W) / 10;
      bar(x, -D / 2);
    }
    for (let i = 1; i < 8; i++) {
      bar(-W / 2, -D / 2 + (i * D) / 8);
      bar(W / 2, -D / 2 + (i * D) / 8);
    }
    // Front (south) wall with a gap for the gate.
    for (const x of [-2.5, -2, -1.5, 1.5, 2, 2.5]) bar(x, D / 2);
    const roof = new THREE.BoxGeometry(W + 0.2, 0.12, D + 0.2).translate(0, H, 0);
    const rail = new THREE.BoxGeometry(W + 0.1, 0.1, 0.1);
    bars.push(roof, rail.clone().translate(0, 0.1, -D / 2), rail.clone().translate(0, 0.1, D / 2));
    rail.dispose();
    const mesh = new THREE.Mesh(K(mergeAll(bars)), steel);
    mesh.castShadow = true;
    mesh.position.copy(CAGE);
    group.add(mesh);
    // The gate: hinged at x = -1.2 on the front wall.
    const gb: THREE.BufferGeometry[] = [];
    for (let i = 0; i <= 5; i++) gb.push(new THREE.CylinderGeometry(0.045, 0.045, H - 0.1, 6).translate(0.1 + i * 0.44, H / 2, 0));
    gb.push(new THREE.BoxGeometry(2.4, 0.08, 0.08).translate(1.2, 0.3, 0), new THREE.BoxGeometry(2.4, 0.08, 0.08).translate(1.2, H - 0.3, 0));
    gb.push(new THREE.BoxGeometry(0.22, 0.3, 0.16).translate(2.1, 1.25, 0));
    gate.add(new THREE.Mesh(K(mergeAll(gb)), steel));
    const lockM = K(new THREE.MeshStandardMaterial({ color: 0xffc531, emissive: 0x8a5a00, emissiveIntensity: 0.5, metalness: 0.7, roughness: 0.3 }));
    const lock = new THREE.Mesh(K(new THREE.BoxGeometry(0.2, 0.24, 0.12)), lockM);
    lock.position.set(2.1, 1.0, 0.12);
    gate.add(lock);
    gate.position.set(CAGE.x - 1.2, CAGE.y, CAGE.z + D / 2);
    group.add(gate);
    // A sign.
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 160;
    const x = c.getContext("2d")!;
    x.fillStyle = "#efe9da";
    x.fillRect(0, 0, 512, 160);
    x.strokeStyle = "#5a1e18";
    x.lineWidth = 10;
    x.strokeRect(6, 6, 500, 148);
    x.fillStyle = "#5a1e18";
    x.font = "bold 56px 'Arial Black', sans-serif";
    x.textAlign = "center";
    x.fillText("SOLITARY", 256, 72);
    x.fillStyle = "#2a2d33";
    x.font = "bold 30px Georgia, serif";
    x.fillText("inmate 777 · do not feed", 256, 124);
    const t = K(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(K(new THREE.PlaneGeometry(2.2, 0.7)), K(new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 })));
    sign.position.set(CAGE.x + 0.4, CAGE.y + 3.3, CAGE.z + D / 2 + 0.02);
    group.add(sign);
  }

  // ---- Lou -----------------------------------------------------------------------
  const lou = buildConvict();
  lou.group.userData.lawnSkip = true;
  group.add(lou.group);
  const louPos = new THREE.Vector3(CAGE.x, TOP, CAGE.z + 0.9);
  let louYaw = 0;
  lou.group.position.copy(louPos);

  // ---- Keys --------------------------------------------------------------------------
  const keyMat = K(new THREE.MeshStandardMaterial({ color: 0xffd34d, emissive: 0xffa000, emissiveIntensity: 0.9, metalness: 0.7, roughness: 0.25 }));
  const beamMat = K(new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  const keyGeo = K(
    mergeAll([
      new THREE.TorusGeometry(0.16, 0.05, 8, 18).translate(0, 0.2, 0),
      new THREE.BoxGeometry(0.07, 0.5, 0.05).translate(0, -0.15, 0),
      new THREE.BoxGeometry(0.16, 0.06, 0.05).translate(0.08, -0.32, 0),
      new THREE.BoxGeometry(0.12, 0.06, 0.05).translate(0.06, -0.2, 0),
    ]),
  );
  const beamGeo = K(new THREE.CylinderGeometry(0.5, 0.5, 9, 14, 1, true).translate(0, 4.5, 0));
  const keyMeshes = KEYS.map((p) => {
    const g = new THREE.Group();
    const k = new THREE.Mesh(keyGeo, keyMat);
    k.scale.setScalar(1.6);
    g.add(k);
    const b = new THREE.Mesh(beamGeo, beamMat);
    b.position.y = -1;
    g.add(b);
    g.position.copy(p);
    g.visible = false;
    group.add(g);
    return g;
  });
  const have = [false, false, false];

  // ---- Guards -----------------------------------------------------------------------------
  const R = (dx: number, dz: number): [number, number] => [X + dx, Z + dz];
  const routes: Array<{ route: Array<[number, number]>; roof?: boolean; start: number }> = [
    { route: [R(14, 6), R(-22, 6), R(-22, -13), R(12, -13)], start: 0 },
    { route: [R(-22, -13), R(-22, 6), R(14, 6), R(12, -13)], start: 0 },
    { route: [R(-10, 10), R(-2, 22), R(-12, 26), R(-15, 15)], start: 1 },
    { route: [R(4, 28), R(20, 24), R(26, 8), R(8, 12)], start: 0 },
    { route: [R(-17, -4), R(11, -4)], roof: true, start: 0 },
  ];
  const splatGeo = K(new THREE.SphereGeometry(0.14, 10, 8));
  const splatMat = K(new THREE.MeshBasicMaterial({ color: 0xff4fd8 }));
  const starGeo = K(new THREE.OctahedronGeometry(0.08));
  const starMat = K(new THREE.MeshBasicMaterial({ color: 0xffe14d, toneMapped: false }));
  const guards: Guard[] = routes.map((r) => {
    const w = buildGuard();
    w.group.userData.lawnSkip = true;
    group.add(w.group);
    const [x, z] = r.route[r.start];
    const stars = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const s = new THREE.Mesh(starGeo, starMat);
      s.position.set(Math.cos((i * Math.PI * 2) / 3) * 0.3, 0, Math.sin((i * Math.PI * 2) / 3) * 0.3);
      stars.add(s);
    }
    stars.visible = false;
    w.group.add(stars);
    // On the Rock from the start: `update` only moves guards while you are
    // near, and one left at its birth position stood in Vibe Plaza.
    w.group.position.set(x, r.roof ? CELL.roof : TOP, z);
    return {
      w,
      route: r.route,
      roof: !!r.roof,
      leg: (r.start + 1) % r.route.length,
      x,
      y: r.roof ? CELL.roof : TOP,
      z,
      yaw: 0,
      hp: GUARD_HP,
      down: 0,
      chase: 0,
      cool: Math.random() * SPRAY_EVERY,
      splat: null,
      stars,
    };
  });

  // ---- Spray (the guards' water) -------------------------------------------------------
  const sprayGeo = K(new THREE.CylinderGeometry(0.05, 0.03, 1, 6).translate(0, 0.5, 0));
  const sprays = Array.from({ length: 10 }, () => {
    const m = new THREE.Mesh(sprayGeo, K(new THREE.MeshBasicMaterial({ color: 0x8fdcff, transparent: true, opacity: 0, depthWrite: false })));
    m.visible = false;
    group.add(m);
    return { m, life: 0 };
  });
  let sprayNext = 0;
  const UP = new THREE.Vector3(0, 1, 0);
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const spray = (from: THREE.Vector3, to: THREE.Vector3) => {
    const s = sprays[sprayNext++ % sprays.length];
    const d = tmpB.subVectors(to, from);
    const len = d.length();
    s.m.position.copy(from);
    s.m.quaternion.setFromUnitVectors(UP, d.multiplyScalar(1 / Math.max(0.001, len)));
    s.m.scale.set(1, len, 1);
    s.m.visible = true;
    s.life = 0.28;
  };

  // ---- Searchlights ------------------------------------------------------------------------
  const lightMat = K(new THREE.MeshBasicMaterial({ color: 0xe8f6ff, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
  const poolMat = K(new THREE.MeshBasicMaterial({ color: 0xf4fbff, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  const coneGeo = K(new THREE.CylinderGeometry(0.25, 3.2, 1, 18, 1, true).translate(0, -0.5, 0));
  const poolGeo = K(new THREE.CircleGeometry(3.2, 28).rotateX(-Math.PI / 2));
  const DOWN = new THREE.Vector3(0, -1, 0);
  const lights = [
    { from: new THREE.Vector3(X + 20, TOP + 9.4, Z + 16), cx: X - 1, cz: Z + 15, ax: 20, az: 9, fx: 0.31, fz: 0.53, ph: 0 },
    { from: new THREE.Vector3(X + 18, TOP + 18.4, Z - 16), cx: X - 4, cz: Z - 18, ax: 18, az: 6, fx: 0.27, fz: 0.47, ph: 1.7 },
  ].map((l) => {
    const cone = new THREE.Mesh(coneGeo, lightMat);
    const pool = new THREE.Mesh(poolGeo, poolMat);
    cone.visible = pool.visible = false;
    group.add(cone, pool);
    return { ...l, cone, pool, at: new THREE.Vector3() };
  });
  // A red alarm light on the guard tower roof.
  const sirenMat = K(new THREE.MeshBasicMaterial({ color: 0xff2a2a, toneMapped: false }));
  const siren = new THREE.Mesh(K(new THREE.SphereGeometry(0.35, 12, 10)), sirenMat);
  siren.position.set(X + 20, TOP + 12.2, Z + 16);
  siren.visible = false;
  group.add(siren);

  // ---- The 30-second breakout (Kai, Dec 6 2026) --------------------------------------
  // Every half minute, while you are near and no Rock Break is on, an inmate
  // bolts from the yard for the cliffs. The guard tower pings BBs at him (never
  // at you), the nearest guard gives chase with his water gun, and usually he
  // is tagged, sits down dizzy and is marched back. Now and then he makes it
  // and dives off the cliff.
  const BREAK_EVERY = 30;
  const TOWER = new THREE.Vector3(X + 20, TOP + 11.6, Z + 16);
  const runner = buildConvict();
  if (runner.marker) runner.marker.visible = false;
  runner.group.userData.lawnSkip = true;
  runner.group.visible = false;
  group.add(runner.group);
  const runnerStars = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const st = new THREE.Mesh(starGeo, starMat);
    st.position.set(Math.cos((i * Math.PI * 2) / 3) * 0.3, 0, Math.sin((i * Math.PI * 2) / 3) * 0.3);
    runnerStars.add(st);
  }
  runnerStars.visible = false;
  runner.group.add(runnerStars);
  const bbMat = K(new THREE.MeshBasicMaterial({ color: 0xffe066, toneMapped: false }));
  const bbs = Array.from({ length: 6 }, () => {
    const m = new THREE.Mesh(K(new THREE.SphereGeometry(0.07, 6, 4)), bbMat);
    m.visible = false;
    group.add(m);
    return { m, from: new THREE.Vector3(), to: new THREE.Vector3(), t: 1 };
  });
  let bbNext = 0;
  type Breakout = {
    x: number; z: number; y: number; yaw: number;
    tx: number; tz: number;
    state: "run" | "dizzy" | "marched" | "dive";
    hits: number; timer: number; bbCool: number;
    hunter: Guard | null;
  };
  let breakout: Breakout | null = null;
  let breakNext = 12;
  let breakouts = 0;
  let breakToastShown = false;
  const endBreakout = () => {
    if (breakout?.hunter) breakout.hunter.chase = 0;
    breakout = null;
    runner.group.visible = false;
    runnerStars.visible = false;
    runner.body.rotation.x = 0;
    runner.body.position.y = 0;
  };

  // ---- Boats ---------------------------------------------------------------------------------
  const routeLen = ROUTE.getLength();
  const raft = buildBoat(K, 0xff7a1a, 0xf4f4f4);
  group.add(raft.group);
  const chase = buildBoat(K, 0xf4f4f4, 0x2b4a7a, true);
  chase.group.visible = false;
  group.add(chase.group);
  const chaseGuards = [buildGuard(), buildGuard()];
  chaseGuards.forEach((g, i) => {
    g.group.position.set(i ? -0.6 : 0.6, 0.55, i ? -0.8 : 0.4);
    g.group.rotation.y = 0;
    chase.group.add(g.group);
  });
  const parkRaft = () => {
    const p = ROUTE.getPointAt(0);
    raft.group.position.copy(p);
    raft.group.rotation.y = Math.atan2(ROUTE.getTangentAt(0).x, ROUTE.getTangentAt(0).z);
  };
  parkRaft();
  // A rope down the cliff to the raft, so it reads as reachable.
  {
    const p = ROUTE.getPointAt(0);
    const rope = new THREE.Mesh(K(new THREE.CylinderGeometry(0.04, 0.04, 1, 5).translate(0, 0.5, 0)), K(new THREE.MeshStandardMaterial({ color: 0xc9a26b })));
    const a = new THREE.Vector3(RAFT.x - 1.5, TOP + 0.6, RAFT.z);
    const d = new THREE.Vector3().subVectors(new THREE.Vector3(p.x + 1, 1.2, p.z), a);
    rope.position.copy(a);
    rope.scale.set(1, d.length(), 1);
    rope.quaternion.setFromUnitVectors(UP, d.normalize());
    group.add(rope);
    const post = new THREE.Mesh(K(new THREE.CylinderGeometry(0.12, 0.12, 1.2, 8)), steel);
    post.position.set(RAFT.x - 1.5, TOP + 0.6, RAFT.z);
    group.add(post);
  }

  // ---- State ---------------------------------------------------------------------------------
  let phase: Phase = "idle";
  let dialogOpen: Dialog | null = null;
  let alarm = 0;
  let soak = 0;
  let soakQuiet = 0;
  let spottedCool = 0;
  let u = 0;
  let chaseHp = CHASE_HP;
  let chaseSunk = 0;
  let chaseT = 0;
  let startedAt = 0;
  let freeT = 0;
  let pendingLock: THREE.Vector3 | null = null;
  /** Seconds the guards leave you alone after marching you back to the yard. */
  let grace = 0;
  let tNow = 0;
  let night = false;
  /** Seconds of yard riot left; the guards are busy with it. */
  let riot = 0;

  const onRock = (p: THREE.Vector3) => dist2(p.x, p.z, X, Z) < PLATEAU + 3 && p.y > TOP - 0.6 && p.y < TOP + 25;
  const keysHeld = () => have.filter(Boolean).length;

  const resetLou = () => {
    louPos.set(CAGE.x, TOP, CAGE.z + 0.9);
    louYaw = 0;
    gate.rotation.y = 0;
  };
  const calmGuards = () => {
    for (const g of guards) g.chase = 0;
  };
  const begin = () => {
    phase = "keys";
    have.fill(false);
    alarm = 0;
    soak = 0;
    startedAt = tNow;
    keyMeshes.forEach((k) => (k.visible = true));
    const loaned = host.arm?.() ?? false;
    host.toast(
      "🔑 Rock Break: find 3 keys",
      `${loaned ? "Lou slipped you a paintball marker. " : ""}One is on the cellhouse roof (steps at the east end), one by the lighthouse, one under the guard tower. Stay out of the searchlights.`,
    );
    host.sound("go");
  };
  const quit = (why: string) => {
    phase = "idle";
    have.fill(false);
    keyMeshes.forEach((k) => (k.visible = false));
    alarm = 0;
    soak = 0;
    calmGuards();
    resetLou();
    chase.group.visible = false;
    parkRaft();
    host.toast("🏝️ Rock Break called off", why);
  };
  const caught = () => {
    host.toast("💦 Soaked through!", "The guards marched you back to the yard. You kept your keys.");
    host.sound("splash");
    soak = 0;
    alarm = 0;
    calmGuards();
    if (phase === "escape") {
      phase = "keys";
      resetLou();
    }
    pendingLock = YARD.clone();
    grace = 6;
  };
  const openGate = () => {
    phase = "escape";
    alarm = 100;
    for (const g of guards) if (g.down <= 0) g.chase = 20;
    host.toast("🚨 The bell is ringing!", "Lou is out. Run for the getaway boat on the west cliff, the rope by the post.");
    host.sound("countdown");
  };
  const board = () => {
    phase = "boat";
    u = 0;
    chaseHp = CHASE_HP;
    chaseSunk = 0;
    chaseT = 0;
    calmGuards();
    alarm = 0;
    soak = 0;
    chase.group.visible = true;
    chase.group.rotation.set(0, 0, 0);
    host.toast("🚤 Go go go!", "A guard boat is coming. You are facing backwards: hold fire to swamp it.");
    host.sound("go");
  };
  const finish = () => {
    phase = "free";
    freeT = 0;
    const d = today();
    if (rec.day !== d) {
      rec.day = d;
      rec.today = 0;
    }
    const secs = Math.round(tNow - startedAt);
    const pay = rec.today === 0 ? PAY_FIRST : PAY_AGAIN;
    rec.today++;
    rec.total++;
    if (!rec.best || secs < rec.best) rec.best = secs;
    save(SAVE_KEY, rec);
    keyMeshes.forEach((k) => (k.visible = false));
    chase.group.visible = false;
    pendingLock = PIER_DROP.clone();
    louPos.set(PIER_DROP.x + 1.6, PIER_DROP.y - 0.05, PIER_DROP.z + 0.4);
    host.sound("fanfare");
    host.earn(pay, `Lucky Lou is free! Escape in ${fmt(secs)}.`);
  };

  // A guard reacts to a hit (or to seeing you): him, and anybody near him.
  const alert = (g: Guard, s: number) => {
    for (const o of guards) {
      if (o.down > 0 || o.roof !== g.roof) continue;
      if (o === g || dist2(o.x, o.z, g.x, g.z) < 16) o.chase = Math.max(o.chase, s);
    }
  };

  const hitGuard = (g: Guard, kind: GunKind) => {
    if (g.down > 0) return;
    g.hp -= GUNS[kind].damage;
    if (kind === "paint" && !g.splat) {
      g.splat = new THREE.Mesh(splatGeo, splatMat);
      g.splat.scale.set(1.4, 1, 0.5);
      g.splat.position.set((Math.random() - 0.5) * 0.2, 1.15, 0.17);
      g.w.body.add(g.splat);
    }
    if (g.hp <= 0) {
      g.down = DIZZY;
      g.chase = 0;
      g.stars.visible = true;
      host.sound("thud", 0.6);
    } else alert(g, 10);
    if (phase === "keys" || phase === "escape") alarm = Math.min(100, alarm + 12);
  };

  const step = (g: Guard, tx: number, tz: number, speed: number, dt: number) => {
    const dx = tx - g.x;
    const dz = tz - g.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.05) return 0;
    const v = Math.min(d, speed * dt);
    g.x += (dx / d) * v;
    g.z += (dz / d) * v;
    const want = Math.atan2(dx, dz);
    g.yaw += wrap(want - g.yaw) * Math.min(1, dt * 8);
    keepOut(g);
    return d;
  };
  const keepOut = (g: { x: number; z: number; roof: boolean }) => {
    if (g.roof) {
      g.x = Math.min(CELL.maxX - 0.6, Math.max(CELL.minX + 0.6, g.x));
      g.z = Math.min(CELL.maxZ - 0.6, Math.max(CELL.minZ + 0.6, g.z));
      return;
    }
    const r = dist2(g.x, g.z, X, Z);
    if (r > PLATEAU) {
      g.x = X + ((g.x - X) * PLATEAU) / r;
      g.z = Z + ((g.z - Z) * PLATEAU) / r;
    }
    // Slide along the cellhouse walls.
    const m = 0.5;
    if (g.x > CELL.minX - m && g.x < CELL.maxX + m && g.z > CELL.minZ - m && g.z < CELL.maxZ + m) {
      const l = g.x - (CELL.minX - m);
      const rr = CELL.maxX + m - g.x;
      const b = g.z - (CELL.minZ - m);
      const f = CELL.maxZ + m - g.z;
      const k = Math.min(l, rr, b, f);
      if (k === l) g.x = CELL.minX - m;
      else if (k === rr) g.x = CELL.maxX + m;
      else if (k === b) g.z = CELL.minZ - m;
      else g.z = CELL.maxZ + m;
    }
    for (const [cx, cz, cr] of ROUND) {
      const d = dist2(g.x, g.z, cx, cz);
      if (d < cr && d > 0.001) {
        g.x = cx + ((g.x - cx) * cr) / d;
        g.z = cz + ((g.z - cz) * cr) / d;
      }
    }
  };

  const chestOf = (p: THREE.Vector3) => tmpA.set(p.x, p.y + 1.2, p.z);
  const muzzle = new THREE.Vector3();

  return {
    group,
    at: CAGE,
    update(ctx) {
      const dt = Math.min(ctx.dt, 0.1);
      tNow = ctx.t;
      night = ctx.night;
      const p = ctx.player;
      const t = ctx.t;
      const active = phase === "keys" || phase === "escape";
      const near = dist2(p.x, p.z, X, Z) < 140;
      const out: QuestStep = {};

      // A long way off, the island stays as it is (and costs nothing).
      if (!near && phase !== "boat" && phase !== "free") {
        if (active) quit("You left The Rock, and Lou is still in his cage.");
        return null;
      }
      if (active && dist2(p.x, p.z, X, Z) > 70) quit("You left The Rock, and Lou is still in his cage.");

      grace = Math.max(0, grace - dt);
      riot = Math.max(0, riot - dt);
      const here = onRock(p) && grace <= 0;
      // ---- Searchlights ----
      const lit = active || night;
      let spotted = false;
      for (const l of lights) {
        l.cone.visible = l.pool.visible = lit;
        if (!lit) continue;
        let sx = l.cx + Math.sin(t * l.fx + l.ph) * l.ax;
        let sz = l.cz + Math.sin(t * l.fz + l.ph * 0.7) * l.az;
        const r = dist2(sx, sz, X, Z);
        if (r > PLATEAU - 2) {
          sx = X + ((sx - X) * (PLATEAU - 2)) / r;
          sz = Z + ((sz - Z) * (PLATEAU - 2)) / r;
        }
        const onRoof = sx > CELL.minX && sx < CELL.maxX && sz > CELL.minZ && sz < CELL.maxZ;
        l.at.set(sx, (onRoof ? CELL.roof : TOP) + 0.06, sz);
        l.pool.position.copy(l.at);
        const d = tmpB.subVectors(l.at, l.from);
        const len = d.length();
        l.cone.position.copy(l.from);
        l.cone.quaternion.setFromUnitVectors(DOWN, d.multiplyScalar(1 / len));
        l.cone.scale.set(1, len, 1);
        if (active && here && dist2(p.x, p.z, sx, sz) < 3.1 && Math.abs(p.y - l.at.y) < 3) spotted = true;
      }

      // ---- The breakout ----
      if (!active && phase !== "boat" && riot <= 0) {
        if (!breakout) {
          breakNext -= dt;
          if (breakNext <= 0) {
            breakNext = BREAK_EVERY;
            // For the cliffs on the north side, away from the cellhouse.
            const a = -2.6 + Math.random() * 1.6;
            let hunter: Guard | null = null;
            let hd = Infinity;
            for (const g of guards) {
              if (g.roof || g.down > 0) continue;
              const d = dist2(g.x, g.z, YARD.x, YARD.z);
              if (d < hd) { hd = d; hunter = g; }
            }
            breakout = {
              x: YARD.x + (Math.random() - 0.5) * 6, z: YARD.z, y: TOP, yaw: 0,
              tx: X + Math.cos(a) * (PLATEAU - 0.5), tz: Z + Math.sin(a) * (PLATEAU - 0.5),
              state: "run", hits: 0, timer: 0, bbCool: 0.6, hunter,
            };
            breakouts++;
            runner.group.visible = true;
            if (!breakToastShown && dist2(p.x, p.z, X, Z) < 70) {
              breakToastShown = true;
              host.toast("🚨 Breakout on The Rock!", "Somebody tries it every 30 seconds. The tower only fires BBs, and never at you.");
            }
          }
        }
      } else if (breakout) endBreakout();
      if (breakout) {
        const b = breakout;
        b.timer += dt;
        if (b.state === "run") {
          const dx = b.tx - b.x;
          const dz = b.tz - b.z;
          const d = Math.hypot(dx, dz);
          const v = Math.min(d, 4.6 * dt);
          b.x += (dx / (d || 1)) * v;
          b.z += (dz / (d || 1)) * v;
          b.yaw += wrap(Math.atan2(dx, dz) - b.yaw) * Math.min(1, dt * 8);
          runner.walk(t, 4.6);
          // The tower: a BB every so often, about one in two lands.
          b.bbCool -= dt;
          if (b.bbCool <= 0) {
            b.bbCool = 0.7 + Math.random() * 0.5;
            const bb = bbs[bbNext++ % bbs.length];
            bb.from.copy(TOWER);
            const hit = Math.random() < 0.5;
            bb.to.set(b.x + (hit ? 0 : (Math.random() - 0.5) * 3), b.y + (hit ? 1.1 : 0.05), b.z + (hit ? 0 : (Math.random() - 0.5) * 3));
            bb.t = 0;
            bb.m.visible = true;
            if (hit) b.hits++;
          }
          if (b.hits >= 4) {
            b.state = "dizzy";
            b.timer = 0;
            runnerStars.visible = true;
          } else if (d < 0.4) {
            b.state = "dive";
            b.timer = 0;
            if (dist2(p.x, p.z, b.x, b.z) < 45) host.toast("🏊 He made it!", "Inmate 777 dived off The Rock. Back in his cell by dinner, probably.");
          }
        } else if (b.state === "dizzy") {
          runner.body.rotation.x = -Math.PI / 2 * Math.min(1, b.timer * 4);
          runner.body.position.y = 0.18;
          runnerStars.position.set(0, 0.55, -1.45);
          runnerStars.rotation.y = t * 4;
          runner.walk(t, 0);
          if (b.timer > 3) {
            b.state = "marched";
            b.timer = 0;
            runnerStars.visible = false;
            runner.body.rotation.x = 0;
            runner.body.position.y = 0;
          }
        } else if (b.state === "marched") {
          const dx = YARD.x - b.x;
          const dz = YARD.z - b.z;
          const d = Math.hypot(dx, dz);
          const v = Math.min(d, 1.5 * dt);
          b.x += (dx / (d || 1)) * v;
          b.z += (dz / (d || 1)) * v;
          b.yaw += wrap(Math.atan2(dx, dz) - b.yaw) * Math.min(1, dt * 6);
          runner.walk(t, 1.5);
          if (d < 0.6 || b.timer > 40) endBreakout();
        } else {
          // Over the edge and down into the bay.
          const k = Math.min(1, b.timer / 1.6);
          b.y = TOP - (TOP - 0.2) * k * k;
          b.x += Math.cos(Math.atan2(b.tz - Z, b.tx - X)) * 2.2 * dt;
          b.z += Math.sin(Math.atan2(b.tz - Z, b.tx - X)) * 2.2 * dt;
          runner.body.rotation.x = Math.PI / 2 * k;
          if (b.timer > 1.8) {
            host.sound("splash");
            endBreakout();
          }
        }
        if (breakout) {
          runner.group.position.set(b.x, b.y, b.z);
          runner.group.rotation.y = b.yaw;
        }
      }
      for (const bb of bbs) {
        if (bb.t >= 1) continue;
        bb.t = Math.min(1, bb.t + dt * 3.5);
        bb.m.position.lerpVectors(bb.from, bb.to, bb.t);
        if (bb.t >= 1) bb.m.visible = false;
      }

      // ---- Guards ----
      let seen = spotted;
      const aimAt = chestOf(p);
      for (const g of guards) {
        if (g.down > 0) {
          g.down -= dt;
          g.w.body.rotation.x = -Math.PI / 2 * Math.min(1, (DIZZY - g.down) * 4);
          g.w.body.position.y = 0.18;
          g.stars.position.set(0, 0.55, -1.45);
          g.stars.rotation.y = t * 4;
          g.w.walk(t, 0);
          if (g.down <= 0) {
            g.hp = GUARD_HP;
            g.w.body.rotation.x = 0;
            g.w.body.position.y = 0;
            g.stars.visible = false;
            if (g.splat) {
              g.w.body.remove(g.splat);
              g.splat = null;
            }
          }
        } else {
          const sameLevel = Math.abs(p.y - g.y) < 2.6 && here;
          const dx = p.x - g.x;
          const dz = p.z - g.z;
          const d = Math.hypot(dx, dz);
          const busy = riot > 0 && !g.roof;
          if (active && sameLevel && (!busy || d < 2.6)) {
            const ang = Math.abs(wrap(Math.atan2(dx, dz) - g.yaw));
            if ((d < SEE && ang < 0.95) || d < 2.6) {
              seen = true;
              g.chase = Math.max(g.chase, 7);
            }
          }
          if (spotted && sameLevel && d < 26 && !busy) g.chase = Math.max(g.chase, 7);
          if (alarm >= 100 && sameLevel) g.chase = Math.max(g.chase, 4);
          if (g.chase > 0 && here && Math.abs(p.y - g.y) < 4) {
            g.chase -= dt;
            const moved = d > 4.5 ? step(g, p.x, p.z, 3.9, dt) : 0;
            if (d <= 4.5) g.yaw += wrap(Math.atan2(dx, dz) - g.yaw) * Math.min(1, dt * 8);
            const aiming = d < SPRAY_RANGE;
            g.w.walk(t, moved ? 3.9 : 0, aiming);
            g.cool -= dt;
            if (aiming && g.cool <= 0) {
              g.cool = SPRAY_EVERY * (0.85 + Math.random() * 0.3);
              g.w.group.updateMatrixWorld(true);
              g.w.muzzle.getWorldPosition(muzzle);
              spray(muzzle, aimAt.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.5)));
              if (active) {
                soak = Math.min(100, soak + SOAK_HIT);
                soakQuiet = 1.4;
              }
            }
          } else if (breakout && breakout.hunter === g && !busy) {
            // After the inmate: run him down and hose him, then walk him back.
            const b = breakout;
            const bd = Math.hypot(b.x - g.x, b.z - g.z);
            if (b.state === "run") {
              const moved = bd > 3.5 ? step(g, b.x, b.z, 4.1, dt) : 0;
              if (bd <= 3.5) g.yaw += wrap(Math.atan2(b.x - g.x, b.z - g.z) - g.yaw) * Math.min(1, dt * 8);
              const aiming = bd < SPRAY_RANGE;
              g.w.walk(t, moved ? 4.1 : 0, aiming);
              g.cool -= dt;
              if (aiming && g.cool <= 0) {
                g.cool = SPRAY_EVERY * 1.4;
                g.w.group.updateMatrixWorld(true);
                g.w.muzzle.getWorldPosition(muzzle);
                spray(muzzle, tmpA.set(b.x, b.y + 1.1, b.z));
                b.hits++;
              }
            } else if (b.state === "marched" || b.state === "dizzy") {
              // Walk a pace behind him.
              const moved = bd > 1.6 ? step(g, b.x, b.z, 1.6, dt) : 0;
              g.w.walk(t, moved ? 1.6 : 0);
            } else {
              g.w.walk(t, 0, Math.sin(t * 3) > 0);
            }
          } else if (busy) {
            // Off to the yard to break up the pudding fight, each to his own corner of it.
            g.chase = Math.max(0, g.chase - dt);
            const k = guards.indexOf(g);
            let tx = ROCK_YARD.x - 10 + k * 6;
            let tz = ROCK_YARD.z + (k % 2 ? 2 : -1.5);
            // South of the cellhouse: out to its nearer end, then up that side, never into its wall.
            if (g.z > CELL.minZ - 0.8) {
              const endX = g.x < (CELL.minX + CELL.maxX) / 2 ? CELL.minX - 2 : CELL.maxX + 2;
              const pastEnd = g.x < CELL.minX - 1.2 || g.x > CELL.maxX + 1.2;
              tx = endX;
              tz = pastEnd ? CELL.minZ - 1.5 : Math.max(g.z, CELL.maxZ + 1.5);
            }
            const moved = step(g, tx, tz, 3.4, dt);
            if (moved < 0.3) g.yaw += wrap(Math.atan2(ROCK_YARD.x - g.x, ROCK_YARD.z - g.z) - g.yaw) * Math.min(1, dt * 4);
            g.w.walk(t, moved > 0.3 ? 3.4 : 0, moved <= 0.3 && Math.sin(t * 2 + k) > 0.3);
          } else {
            g.chase = Math.max(0, g.chase - dt);
            const [tx, tz] = g.route[g.leg];
            const d2 = step(g, tx, tz, 1.5, dt);
            if (d2 < 0.3) g.leg = (g.leg + 1) % g.route.length;
            g.w.walk(t, 1.5);
          }
        }
        g.w.group.position.set(g.x, g.y, g.z);
        g.w.group.rotation.y = g.yaw;
      }
      for (const s of sprays) {
        if (s.life <= 0) continue;
        s.life -= dt;
        (s.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, s.life / 0.28) * 0.85;
        if (s.life <= 0) s.m.visible = false;
      }

      // ---- Alarm and soak ----
      if (active) {
        if (seen) {
          alarm = Math.min(100, alarm + (spotted ? 90 : 55) * dt);
          if (spottedCool <= 0) {
            spottedCool = 6;
            host.sound("countdown");
            host.toast(spotted ? "🔦 Caught in the searchlight!" : "👮 A guard spotted you!", "Get out of sight, or splat him.");
          }
        } else if (phase === "keys") alarm = Math.max(0, alarm - 10 * dt);
        spottedCool -= dt;
        soakQuiet -= dt;
        if (soakQuiet <= 0) soak = Math.max(0, soak - 6 * dt);
        if (soak >= 100) caught();
      }
      siren.visible = active && alarm > 50 && Math.sin(t * 12) > 0;

      // ---- Keys ----
      if (phase === "keys") {
        KEYS.forEach((k, i) => {
          const m = keyMeshes[i];
          m.visible = !have[i];
          if (have[i]) return;
          m.children[0].rotation.y = t * 2;
          m.children[0].position.y = Math.sin(t * 2.5 + i) * 0.12;
          if (p.distanceTo(k) < 1.9) {
            have[i] = true;
            const n = keysHeld();
            host.sound("coin");
            host.toast(`🔑 Key ${n} of 3`, n === 3 ? "That is all three. Back to Lou's cage in the north yard!" : `Found it ${KEY_WHERE[i]}.`);
          }
        });
      }

      // ---- Lou ----
      if (phase === "escape") {
        const dx = p.x - louPos.x;
        const dz = p.z - louPos.z;
        const d = Math.hypot(dx, dz);
        let sp = 0;
        if (d > 2.2) {
          sp = Math.min(8, (d - 2) * 2.5);
          louPos.x += (dx / d) * sp * dt;
          louPos.z += (dz / d) * sp * dt;
          louYaw += wrap(Math.atan2(dx, dz) - louYaw) * Math.min(1, dt * 8);
        }
        // Lou keeps to the ground; he waits below if you go up on the roof.
        const lg = { x: louPos.x, z: louPos.z, roof: false };
        keepOut(lg);
        louPos.x = lg.x;
        louPos.z = lg.z;
        louPos.y = TOP;
        gate.rotation.y = Math.min(1.9, gate.rotation.y + dt * 3);
        lou.walk(t, sp);
      } else if (phase === "idle" || phase === "keys") {
        louYaw = 0;
        lou.walk(t, 0, true);
      } else if (phase === "free") {
        lou.walk(t, 0);
        freeT += dt;
        if (freeT > 40) {
          phase = "idle";
          resetLou();
          parkRaft();
        }
      }
      if (lou.marker) lou.marker.visible = phase === "idle" || (phase === "keys" && keysHeld() === 3);
      lou.group.position.copy(louPos);
      lou.group.rotation.y = louYaw;

      // ---- The boat ride ----
      if (phase === "boat") {
        u = Math.min(1, u + (BOAT_SPEED * dt) / routeLen);
        const pos = ROUTE.getPointAt(u);
        const tan = ROUTE.getTangentAt(u);
        const yaw = Math.atan2(tan.x, tan.z);
        raft.group.position.set(pos.x, 0.3 + Math.sin(t * 3) * 0.06, pos.z);
        raft.group.rotation.set(Math.sin(t * 2.2) * 0.03, yaw, Math.sin(t * 1.7) * 0.04);
        raft.wake(t, 1);
        // You sit at the stern, facing back at the chase.
        const seat = new THREE.Vector3(0, 0.95, -1.1).applyEuler(new THREE.Euler(0, yaw, 0)).add(raft.group.position);
        louPos.copy(new THREE.Vector3(0, 0.95, 1.0).applyEuler(new THREE.Euler(0, yaw, 0)).add(raft.group.position));
        louYaw = yaw;
        lou.group.position.copy(louPos);
        lou.group.rotation.y = yaw;
        lou.walk(t, 0, true);
        out.lock = seat;
        out.face = yaw + Math.PI;
        // The guard boat: out from the ferry dock, then on your tail.
        chaseT += dt;
        if (chaseSunk > 0) {
          chaseSunk += dt;
          chase.group.position.y = 0.3 - chaseSunk * 0.35;
          chase.group.rotation.z = Math.min(0.9, chaseSunk * 0.4);
          chase.group.rotation.y += dt * 1.2;
          chase.wake(t, 0);
          if (chaseSunk > 5) chase.group.visible = false;
        } else {
          const uc = Math.max(0, u - 26 / routeLen);
          const cp = ROUTE.getPointAt(uc);
          const ct = ROUTE.getTangentAt(uc);
          const side = new THREE.Vector3(ct.z, 0, -ct.x).multiplyScalar(5 * Math.sin(t * 0.4));
          const tail = cp.add(side);
          const start = new THREE.Vector3(X + 8, 0.3, Z + 48);
          const k = Math.min(1, chaseT / 7);
          const e = k * k * (3 - 2 * k);
          chase.group.position.lerpVectors(start, tail, e);
          chase.group.position.y = 0.3 + Math.sin(t * 3.4) * 0.07;
          const look = Math.atan2(pos.x - chase.group.position.x, pos.z - chase.group.position.z);
          chase.group.rotation.set(0, look, Math.sin(t * 1.9) * 0.05);
          chase.wake(t, 1);
          chase.siren(t);
          // Its two guards spray at you.
          chaseGuards.forEach((cg, i) => {
            cg.walk(t, 0, true);
            cg.group.rotation.y = 0;
            const far = chase.group.position.distanceTo(pos);
            if (far < 32 && Math.sin(t * 2.6 + i * 2) > 0.92) {
              cg.group.updateMatrixWorld(true);
              cg.muzzle.getWorldPosition(muzzle);
              spray(muzzle, chestOf(seat).clone());
            }
          });
        }
        if (u >= 1) finish();
      } else if (phase !== "free") {
        raft.wake(t, 0);
        raft.group.position.y = 0.3 + Math.sin(t * 1.5) * 0.05;
      }

      if (pendingLock) {
        out.lock = pendingLock;
        pendingLock = null;
      }
      return out.lock || out.face != null ? out : null;
    },
    prompt(ctx) {
      const p = ctx.player;
      if (ctx.vehicle || ctx.busy) return null;
      const dCage = Math.hypot(p.x - CAGE.x, p.z - (CAGE.z + 2)) + Math.abs(p.y - TOP) * 0.5;
      if (phase === "idle" && dCage < 3.6) {
        return {
          emoji: "🟠",
          label: "Talk to Lucky Lou",
          dist: dCage,
          act: () => {
            dialogOpen = {
              speaker: "Lucky Lou",
              emoji: "🟠",
              text:
                "Psst! Over here! They locked me up for painting the warden's speedboat pink. Three keys open this cage: one's on the cellhouse roof, one's by the lighthouse, one's under the guard tower. Dodge the searchlights and don't let the guards soak you. There's a boat on the west cliff. You in?",
              options: [
                { id: "go", label: "🔑 Let's bust you out" },
                { id: "later", label: "Maybe later" },
              ],
            };
          },
        };
      }
      if (phase === "keys" && keysHeld() === 3 && dCage < 3.6) {
        return { emoji: "🔓", label: "Unlock Lou's cage", dist: dCage, act: openGate };
      }
      const dRaft = Math.hypot(p.x - RAFT.x, p.z - RAFT.z) + Math.abs(p.y - TOP) * 0.5;
      if (phase === "escape" && dRaft < 4.5) {
        return { emoji: "🚤", label: "Jump in the getaway boat", dist: dRaft, act: board };
      }
      return null;
    },
    aboard: () => phase === "boat",
    dialog: () => dialogOpen,
    choose(id) {
      dialogOpen = null;
      if (id === "go") begin();
    },
    closeDialog() {
      dialogOpen = null;
    },
    tracker(ctx) {
      const bars = `🚨 Alarm ${Math.round(alarm)}%  ·  💦 Soaked ${Math.round(soak)}%`;
      if (phase === "keys") {
        const n = keysHeld();
        if (n === 3) return { emoji: "🔓", text: "Back to Lou's cage", sub: bars, target: CAGE };
        let best: THREE.Vector3 | undefined;
        let bd = Infinity;
        KEYS.forEach((k, i) => {
          if (have[i]) return;
          const d = k.distanceTo(ctx.player);
          if (d < bd) {
            bd = d;
            best = k;
          }
        });
        return { emoji: "🔑", text: `Rock Break: keys ${n} of 3`, sub: bars, target: best };
      }
      if (phase === "escape") return { emoji: "🏃", text: "Get Lou to the getaway boat", sub: bars, target: RAFT };
      if (phase === "boat") {
        return {
          emoji: "🚤",
          text: chaseSunk > 0 ? "Guard boat swamped! Next stop, the city pier" : "Hold fire to swamp the guard boat",
          sub: chaseSunk > 0 ? undefined : `Guard boat ${Math.max(0, Math.round((chaseHp / CHASE_HP) * 100))}%`,
        };
      }
      return null;
    },
    targets() {
      const out: Array<{ x: number; y?: number; z: number; hit(kind: GunKind): void }> = [];
      for (const g of guards) if (g.down <= 0) out.push({ x: g.x, y: g.y, z: g.z, hit: (k) => hitGuard(g, k) });
      if (phase === "boat" && chase.group.visible && chaseSunk === 0 && chaseT > 2) {
        const c = chase.group.position;
        out.push({
          x: c.x,
          y: 0.2,
          z: c.z,
          hit: (k) => {
            chaseHp -= GUNS[k].damage;
            if (chaseHp <= 0 && chaseSunk === 0) {
              chaseSunk = 0.001;
              host.sound("splash");
              host.earn(PAY_BOAT, "Guard boat swamped!");
            }
          },
        });
      }
      return out;
    },
    minds() {
      return {
        phase,
        alarm,
        soak,
        keys: keysHeld(),
        guards: guards.map((g) => ({
          x: g.x,
          y: g.y,
          z: g.z,
          yaw: g.yaw,
          roof: g.roof,
          state: g.down > 0 ? ("down" as const) : g.chase > 0 ? ("chase" as const) : riot > 0 && !g.roof ? ("riot" as const) : ("patrol" as const),
        })),
        lou: { x: louPos.x, y: louPos.y, z: louPos.z, out: phase === "escape" || phase === "boat" },
      };
    },
    ruckus(seconds) {
      riot = seconds <= 0 ? 0 : Math.max(riot, seconds);
      for (const g of guards) if (!g.roof) g.chase = 0;
    },
    log() {
      const status =
        phase === "idle" || phase === "free"
          ? rec.total
            ? `Busted Lou out ${rec.total} time${rec.total === 1 ? "" : "s"}. Best escape ${fmt(rec.best)}. He keeps getting caught again.`
            : "Lucky Lou is locked in a cage on The Rock. Take the Vibe Ferry out and talk to him."
          : phase === "keys"
            ? `Keys ${keysHeld()} of 3.`
            : phase === "escape"
              ? "Lou is out! Get to the boat on the west cliff."
              : "Speeding for the city pier.";
      return { title: "🟠 Rock Break", status };
    },
    dev(op, arg) {
      if (op === "breakout") {
        breakNext = 0;
        return { breakouts, state: breakout?.state ?? null };
      }
      if (op === "breakoutState") return breakout ? { state: breakout.state, hits: breakout.hits, x: breakout.x, z: breakout.z, breakouts } : { state: null, breakouts };
      if (op === "start") begin();
      else if (op === "keys") {
        if (phase === "idle") begin();
        have.fill(true);
      } else if (op === "escape") {
        if (phase === "idle") begin();
        have.fill(true);
        openGate();
      } else if (op === "boat") {
        if (phase === "idle") begin();
        have.fill(true);
        board();
      } else if (op === "seek" && phase === "boat") u = Math.max(0, Math.min(0.999, arg ?? 0.5));
      else if (op === "hurtGuard") hitGuard(guards[arg ?? 0], "paint");
      else if (op === "quit") quit("Called off.");
      else if (op === "soak") soak = arg ?? 99;
      return {
        phase,
        alarm,
        soak,
        keys: [...have],
        u,
        chaseHp,
        guards: guards.map((g) => ({ x: g.x, y: g.y, z: g.z, down: g.down, chase: g.chase, hp: g.hp })),
        lights: lights.map((l) => l.at.toArray()),
        cage: CAGE.toArray(),
        raft: RAFT.toArray(),
        keySpots: KEYS.map((k) => k.toArray()),
        lou: louPos.toArray(),
        boat: raft.group.position.toArray(),
        chase: chase.group.position.toArray(),
      };
    },
    dispose() {
      lou.dispose();
      runner.dispose();
      guards.forEach((g) => g.w.dispose());
      chaseGuards.forEach((g) => g.dispose());
      trash.forEach((x) => x.dispose());
    },
  };
}

function fmt(s: number) {
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.round(s % 60)).padStart(2, "0")}`;
}

/** Merge plain geometries (all non-indexed, position and normal only). */
function mergeAll(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = parts.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    if (n !== g) g.dispose();
    return n;
  });
  let count = 0;
  for (const g of flat) count += g.attributes.position.count;
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  let o = 0;
  for (const g of flat) {
    pos.set(g.attributes.position.array as Float32Array, o * 3);
    nor.set(g.attributes.normal.array as Float32Array, o * 3);
    o += g.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  return out;
}

/** A small speedboat facing +z: hull, windscreen, outboard, a wake. */
function buildBoat(K: <T extends { dispose(): void }>(x: T) => T, hullC: number, trimC: number, police = false) {
  const group = new THREE.Group();
  const hull = K(new THREE.MeshStandardMaterial({ color: hullC, roughness: 0.5 }));
  const trim = K(new THREE.MeshStandardMaterial({ color: trimC, roughness: 0.5 }));
  const dark = K(new THREE.MeshStandardMaterial({ color: 0x22252b, roughness: 0.5 }));
  const glass = K(new THREE.MeshStandardMaterial({ color: 0x9fd8ff, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.6 }));
  const body = new THREE.Mesh(K(new THREE.BoxGeometry(2.2, 0.7, 4.6)), hull);
  body.position.y = 0.2;
  body.castShadow = true;
  const bow = new THREE.Mesh(K(new THREE.ConeGeometry(1.1, 1.6, 4).rotateX(Math.PI / 2).rotateZ(Math.PI / 4)), hull);
  bow.scale.set(1.41, 0.45, 1);
  bow.position.set(0, 0.2, 3.1);
  const stripe = new THREE.Mesh(K(new THREE.BoxGeometry(2.24, 0.14, 4.62)), trim);
  stripe.position.y = 0.35;
  const deck = new THREE.Mesh(K(new THREE.BoxGeometry(2.0, 0.06, 4.4)), K(new THREE.MeshStandardMaterial({ color: 0xc9a26b, roughness: 0.9 })));
  deck.position.y = 0.56;
  const screen = new THREE.Mesh(K(new THREE.BoxGeometry(1.8, 0.5, 0.06)), glass);
  screen.position.set(0, 0.85, 1.6);
  screen.rotation.x = -0.4;
  const motor = new THREE.Mesh(K(new THREE.BoxGeometry(0.4, 0.9, 0.4)), dark);
  motor.position.set(0, 0.5, -2.5);
  group.add(body, bow, stripe, deck, screen, motor);
  // The wake: two white strips trailing off the stern.
  const wakeMat = K(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
  const wake = new THREE.Mesh(K(new THREE.PlaneGeometry(1.8, 7).rotateX(-Math.PI / 2).translate(0, -0.12, -6)), wakeMat);
  group.add(wake);
  let red: THREE.MeshBasicMaterial | null = null;
  let blue: THREE.MeshBasicMaterial | null = null;
  if (police) {
    red = K(new THREE.MeshBasicMaterial({ color: 0xff2a2a, toneMapped: false }));
    blue = K(new THREE.MeshBasicMaterial({ color: 0x2a6bff, toneMapped: false }));
    const bar = new THREE.Mesh(K(new THREE.BoxGeometry(1.4, 0.12, 0.2)), dark);
    bar.position.set(0, 1.25, 1.55);
    const r = new THREE.Mesh(K(new THREE.BoxGeometry(0.5, 0.16, 0.22)), red);
    r.position.set(-0.45, 1.36, 1.55);
    const b = new THREE.Mesh(K(new THREE.BoxGeometry(0.5, 0.16, 0.22)), blue);
    b.position.set(0.45, 1.36, 1.55);
    group.add(bar, r, b);
  }
  return {
    group,
    wake(t: number, on: number) {
      wakeMat.opacity = on * (0.22 + Math.sin(t * 9) * 0.05);
      wake.visible = on > 0;
    },
    siren(t: number) {
      if (!red || !blue) return;
      const a = Math.sin(t * 10) > 0;
      red.color.setHex(a ? 0xff2a2a : 0x401010);
      blue.color.setHex(a ? 0x101a40 : 0x2a6bff);
    },
  };
}
