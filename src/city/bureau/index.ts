/**
 * The Bureau Strikes, in the world: the inspectors, Stamford, the
 * barricades, the Bureau Report board, and the logic that runs a raid.
 * Every number and rule is in ./layout.ts; the comic page is ./comic.ts.
 *
 * ## Multiplayer without a host
 *
 * Like the Snow War, every client runs its own copy of the raid from the
 * wall clock and the seed (the raid's start time). Snowballs are already
 * broadcast as arcs, so a knockdown on one screen is a knockdown on all of
 * them. The two things that matter beyond one raid, a building stamped ON
 * HOLD and a building freed, are sent as one `play` message each
 * (`{ k: "bureau", t: "mark" }`) and land in the ledger, the latest mark per
 * building winning. The ledger is also saved to one `world_settings` row by
 * the page (no new table), so somebody who arrives an hour later still sees
 * the tape the Bureau left, and the same Bureau Report.
 *
 * Draw cost: one penguin flock for every inspector, three instanced gear
 * meshes (visor, clipboard, stamp), Stamford's hat, a barricade group per
 * building that is only visible while it matters, and the report board.
 * No lights.
 */
import * as THREE from "three";
import type { Ball } from "../snow/snowballs";
import { blankPose, createFlock, type PenguinPose } from "../snow/penguins";
import { drawPage, PAGE_H, PAGE_W } from "./comic";
import {
  DIRECTIVES, DOWN_S, GUARD_R, HP, HQ, HQ_BOARD, LUNCH, PAY, RESPAWN_S, RIP_R, TARGETS,
  alongRoute, cleanName, emptyLedger, forceOffset, heldKeys, lunchOn, mergeLedger, outcomeOf,
  planRaid, raidClock, ripSeconds, routeLength, routeTo, sanitizeLedger, spotOf, stampRate, walkSpeed,
  type DirectiveKey, type Ledger, type Outcome, type RaidClock, type RaidPlan, type RaidRecord,
} from "./layout";

export interface BureauCaption { who: "STAMFORD" | "VIBEY" | "INSPECTOR"; text: string; at: number }

export interface BureauTargetHud {
  key: string;
  name: string;
  state: "free" | "walking" | "stamping" | "held";
  /** 0..1 how stamped. */
  stamp: number;
  guarded: boolean;
}

export interface BureauHud {
  phase: RaidClock["phase"];
  id: number;
  left: number;
  untilNext: number;
  directive: { title: string; rule: string };
  targets: BureauTargetHud[];
  caption: BureauCaption | null;
  /** A held building you are standing at. */
  near: { key: string; name: string; guarded: boolean } | null;
  /** 0..1 through ripping the tape off it. */
  rip: number;
  lunch: boolean;
  outcome: Outcome | null;
  kos: number;
  freed: number;
  paid: number;
  endedAgo: number;
  /** Buildings ON HOLD anywhere in the city right now. */
  held: number;
  /** In the thick of it: near the forecourt or a building in this raid. */
  inField: boolean;
  /** At the Bureau Report board on the forecourt. */
  atBoard: boolean;
}

export interface BureauMark { key: string; held: boolean; at: number; by?: string; raid?: number }

export interface Bureau {
  group: THREE.Group;
  update(dt: number, ctx: { me: THREE.Vector3; nowMs: number; ripping: boolean; name: string }): void;
  aim(out: Array<{ x: number; y: number; z: number; vx?: number; vz?: number }>): void;
  hit(b: Ball, mine: boolean): boolean;
  shotTargets(): Array<{ x: number; y: number; z: number; hit(kind: string): void }>;
  /** There is tape here you could rip (guarded or not). */
  canRip(p: THREE.Vector3): boolean;
  hud(): BureauHud;
  /** A `play` message from somebody else. */
  onPlay(ev: Record<string, unknown>): void;
  /** Fold a copy of the ledger in (the shared row, on arrival). */
  absorb(v: unknown): void;
  ledger(): Ledger;
  /** Inspectors walking the streets, for traffic to brake for. */
  obstacles(): Array<{ x: number; z: number; hx: number; hz: number }>;
  /** The comic page (1024 by 1280), redrawn when the story changes. */
  page: HTMLCanvasElement;
  pageTexture: THREE.CanvasTexture;
  /** Draw the page for one raid (by id) or the newest, for the reader. */
  drawInto(cv: HTMLCanvasElement, raidId?: number): void;
  seek(what: string | null): void;
  debug(): Record<string, unknown>;
  dispose(): void;
}

const MAX_UNITS = 5 * 4 + 1;
const BUREAU_RED = 0x9b1c2c;
const HIT_R = 0.85;
const PAY_KEY = "city.bureau";
const LINES: Array<{ phase: "warning" | "raid"; at: number; who: BureauCaption["who"]; text: string; only?: DirectiveKey }> = [
  { phase: "warning", at: 1, who: "STAMFORD", text: "Attention, Vibe City. This is Undersecretary Stamford of the Bureau. The real Bureau. Your buildings have not been inspected." },
  { phase: "warning", at: 12, who: "VIBEY", text: "The Bureau's back! Snowballs (Z) and paint knock inspectors over. Hold E at the tape to rip it off!" },
  { phase: "warning", at: 26, who: "STAMFORD", text: "" },
  { phase: "warning", at: 46, who: "INSPECTOR", text: "Clipboards up. Stamps inked. Waddle formation." },
  { phase: "raid", at: 0.5, who: "STAMFORD", text: "Begin the inspection." },
  { phase: "raid", at: 60, who: "VIBEY", text: "More squads coming out of the Building Department! Keep the tape off!" },
  { phase: "raid", at: LUNCH.at, who: "STAMFORD", text: "It is two thirty. Sandwiches, everyone. Thirty seconds.", only: "lunch" },
  { phase: "raid", at: LUNCH.at + 3, who: "VIBEY", text: "They're on lunch! Rip off every bit of tape you can!", only: "lunch" },
  { phase: "raid", at: 150, who: "STAMFORD", text: "Out of my way. I shall stamp this one myself.", only: "grand" },
  { phase: "raid", at: 240, who: "VIBEY", text: "One minute left! Count the tape!" },
];

interface Unit {
  sq: number;
  slot: number;
  of: number;
  boss: boolean;
  hp: number;
  state: "wait" | "walk" | "post" | "down" | "gone" | "home";
  d: number;
  downT: number;
  backAt: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  phase: number;
  walk: number;
  stampT: number;
}

function signTexture(name: string): THREE.CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = 512;
  cv.height = 320;
  const x = cv.getContext("2d")!;
  x.fillStyle = "#f4efe2";
  x.fillRect(0, 0, 512, 320);
  x.strokeStyle = "#1b1b1b";
  x.lineWidth = 10;
  x.strokeRect(5, 5, 502, 310);
  x.fillStyle = "#9b1c2c";
  x.fillRect(5, 5, 502, 62);
  x.fillStyle = "#fff";
  x.font = '900 34px "Arial Black", Arial, sans-serif';
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillText("NOTICE OF INSPECTION", 256, 37);
  x.fillStyle = "#1b1b1b";
  x.font = '700 22px Arial, sans-serif';
  x.fillText("BY ORDER OF THE BUREAU, THIS BUILDING:", 256, 98);
  let size = 46;
  x.font = `900 ${size}px "Arial Black", Arial, sans-serif`;
  const label = name.replace(/^the /, "").toUpperCase();
  while (x.measureText(label).width > 460 && size > 20) {
    size -= 2;
    x.font = `900 ${size}px "Arial Black", Arial, sans-serif`;
  }
  x.fillText(label, 256, 150);
  x.font = '700 20px Arial, sans-serif';
  x.fillText("Form 48 / Fun. Appeals take 9 to 12 business centuries.", 256, 292);
  for (let i = 0; i < 4; i++) {
    x.fillStyle = "#bbb";
    x.fillRect(60, 196 + i * 18, 392 - (i % 2) * 90, 6);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function stampTexture(): THREE.CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = 512;
  cv.height = 200;
  const x = cv.getContext("2d")!;
  x.clearRect(0, 0, 512, 200);
  x.strokeStyle = "#d81f26";
  x.fillStyle = "#d81f26";
  x.lineWidth = 14;
  x.strokeRect(14, 14, 484, 172);
  x.lineWidth = 5;
  x.strokeRect(30, 30, 452, 140);
  x.font = '900 104px "Arial Black", Arial, sans-serif';
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillText("ON HOLD", 256, 104);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function tapeTexture(): THREE.CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = 256;
  cv.height = 32;
  const x = cv.getContext("2d")!;
  x.fillStyle = "#ffd23f";
  x.fillRect(0, 0, 256, 32);
  x.fillStyle = "#141414";
  for (let i = -32; i < 256; i += 64) {
    x.beginPath();
    x.moveTo(i, 32);
    x.lineTo(i + 32, 0);
    x.lineTo(i + 56, 0);
    x.lineTo(i + 24, 32);
    x.closePath();
    x.fill();
  }
  x.font = '900 18px "Arial Black", Arial, sans-serif';
  x.fillStyle = "#9b1c2c";
  x.textBaseline = "middle";
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

export function createBureau(o: {
  lowDetail?: boolean;
  force: string | null;
  groundAt: (x: number, z: number, y: number) => number;
  earn: (n: number, why: string) => void;
  toast: (title: string, description?: string) => void;
  sound: (k: "siren" | "stamp" | "rip" | "cheer" | "ko" | "boo") => void;
  /** Send a play message to everybody in the city. */
  send: (ev: Record<string, unknown>) => void;
  /** Save the ledger to the shared row (debounced by the caller). */
  save: (l: Ledger) => void;
}): Bureau {
  const group = new THREE.Group();
  group.name = "bureau";
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);

  let offsetMs = o.force !== null ? forceOffset(Date.now(), o.force || null) : 0;
  let ledger: Ledger = emptyLedger();
  try {
    const raw = localStorage.getItem(PAY_KEY + ".ledger");
    if (raw) ledger = sanitizeLedger(JSON.parse(raw));
  } catch { /* a fresh device */ }
  const saveLocal = () => {
    try { localStorage.setItem(PAY_KEY + ".ledger", JSON.stringify(ledger)); } catch { /* full */ }
  };

  // ---- The inspectors ------------------------------------------------------
  const flock = createFlock(MAX_UNITS);
  group.add(flock.group);
  const poses: PenguinPose[] = Array.from({ length: MAX_UNITS }, () => blankPose());
  const gearMats = {
    visor: keep(new THREE.MeshStandardMaterial({ color: 0x2bbf6a, transparent: true, opacity: 0.85, roughness: 0.3, emissive: 0x0a3a1c, emissiveIntensity: 0.4 })),
    board: keep(new THREE.MeshStandardMaterial({ color: 0xc8945a, roughness: 0.7 })),
    paper: keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 })),
    handle: keep(new THREE.MeshStandardMaterial({ color: 0x6b3f1f, roughness: 0.6 })),
    ink: keep(new THREE.MeshStandardMaterial({ color: 0xd81f26, roughness: 0.5, emissive: 0x400000, emissiveIntensity: 0.3 })),
    hat: keep(new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.4 })),
  };
  for (const m of Object.values(gearMats)) m.userData.noSnow = true;
  const L = (p: [number, number, number], s: [number, number, number] = [1, 1, 1], r: [number, number, number] = [0, 0, 0]) =>
    new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s));
  const gear: Array<{ mesh: THREE.InstancedMesh; local: THREE.Matrix4; stamp?: boolean }> = [];
  const addGear = (geo: THREE.BufferGeometry, mat: THREE.Material, local: THREE.Matrix4, stamp = false) => {
    const mesh = new THREE.InstancedMesh(keep(geo), mat, MAX_UNITS);
    mesh.count = 0;
    mesh.frustumCulled = false;
    group.add(mesh);
    gear.push({ mesh, local, stamp });
  };
  addGear(new THREE.CylinderGeometry(0.27, 0.29, 0.06, 16, 1, true), gearMats.visor, L([0, 1.2, 0.03]));
  addGear(new THREE.CylinderGeometry(0.3, 0.3, 0.015, 16, 1, false, -Math.PI / 2, Math.PI), gearMats.visor, L([0, 1.18, 0.06], [1, 1, 1.25]));
  addGear(new THREE.BoxGeometry(0.05, 0.36, 0.28), gearMats.board, L([-0.44, 0.58, 0.12], [1, 1, 1], [0, 0, 0.15]));
  addGear(new THREE.BoxGeometry(0.02, 0.3, 0.22), gearMats.paper, L([-0.47, 0.6, 0.12], [1, 1, 1], [0, 0, 0.15]));
  addGear(new THREE.CylinderGeometry(0.035, 0.04, 0.26, 8), gearMats.handle, L([0.44, 0.78, 0.2]), true);
  addGear(new THREE.BoxGeometry(0.2, 0.08, 0.14), gearMats.ink, L([0.44, 0.63, 0.2]), true);
  // Stamford's top hat, sash and monocle are plain meshes on one group.
  const hat = new THREE.Group();
  {
    const brim = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.34, 0.34, 0.03, 20)), gearMats.hat);
    brim.position.y = 1.28;
    const crown = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.22, 0.22, 0.44, 20)), gearMats.hat);
    crown.position.y = 1.5;
    const band = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.225, 0.225, 0.07, 20)), gearMats.ink);
    band.position.y = 1.33;
    const sash = new THREE.Mesh(keep(new THREE.TorusGeometry(0.37, 0.035, 6, 24)), gearMats.ink);
    sash.position.set(0, 0.55, 0.02);
    sash.rotation.set(Math.PI / 2, 0.6, 0);
    sash.scale.set(1, 1.25, 1);
    hat.add(brim, crown, band, sash);
  }
  hat.visible = false;
  group.add(hat);

  // ---- The barricades ------------------------------------------------------
  const tapeTex = keep(tapeTexture());
  const tapeMat = keep(new THREE.MeshStandardMaterial({ map: tapeTex, roughness: 0.6, side: THREE.DoubleSide }));
  const stripeTex = keep(tapeTexture());
  stripeTex.repeat.set(2, 1);
  const horseMat = keep(new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.6 }));
  const legMat = keep(new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.7 }));
  const stampTex = keep(stampTexture());
  const unit = keep(new THREE.BoxGeometry(1, 1, 1));
  const planeGeo = keep(new THREE.PlaneGeometry(1, 1));
  for (const m of [tapeMat, horseMat, legMat]) m.userData.noSnow = true;
  interface Barricade {
    g: THREE.Group;
    stamp: THREE.Mesh;
    stampMat: THREE.MeshBasicMaterial;
    tape: THREE.Group;
    x: number;
    z: number;
    pop: number;
  }
  const barricades: Barricade[] = TARGETS.map((t) => {
    const s = spotOf(t);
    const g = new THREE.Group();
    const bx = s.x - s.nx * 1.2;
    const bz = s.z - s.nz * 1.2;
    g.position.set(bx, 0, bz);
    g.rotation.y = Math.atan2(s.nx, s.nz);
    const box = (mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, rz = 0) => {
      const m = new THREE.Mesh(unit, mat);
      m.scale.set(w, h, d);
      m.position.set(x, y, z);
      m.rotation.z = rz;
      m.castShadow = !o.lowDetail;
      g.add(m);
      return m;
    };
    // Two sawhorses either side, the sign on two posts in the middle.
    for (const sx of [-2.6, 2.6]) {
      box(horseMat, 1.6, 0.22, 0.08, sx, 0.95, 0);
      for (const lx of [-0.6, 0.6]) box(legMat, 0.07, 1.0, 0.07, sx + lx, 0.47, 0, lx > 0 ? -0.18 : 0.18);
    }
    for (const px of [-0.95, 0.95]) box(legMat, 0.08, 2.4, 0.08, px, 1.2, -0.05);
    const signMat = keep(new THREE.MeshBasicMaterial({ map: keep(signTexture(t.name)), toneMapped: false }));
    const sign = new THREE.Mesh(planeGeo, signMat);
    sign.scale.set(2.3, 1.44, 1);
    sign.position.set(0, 1.75, 0.0);
    g.add(sign);
    const back = new THREE.Mesh(unit, legMat);
    back.scale.set(2.36, 1.5, 0.04);
    back.position.set(0, 1.75, -0.03);
    g.add(back);
    const stampMat = keep(new THREE.MeshBasicMaterial({ map: stampTex, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
    const stamp = new THREE.Mesh(planeGeo, stampMat);
    stamp.scale.set(2.1, 0.82, 1);
    stamp.position.set(0, 1.62, 0.02);
    stamp.rotation.z = -0.16;
    g.add(stamp);
    // The tape: two bands across the whole front, and an X over the sign.
    const tape = new THREE.Group();
    const band = (w: number, y: number, rz: number, z = 0.12) => {
      const m = new THREE.Mesh(planeGeo, tapeMat);
      m.scale.set(w, 0.16, 1);
      m.position.set(0, y, z);
      m.rotation.z = rz;
      tape.add(m);
    };
    band(6.6, 1.02, 0.02);
    band(6.6, 0.62, -0.015);
    band(2.9, 1.75, 0.5, 0.06);
    band(2.9, 1.75, -0.5, 0.07);
    g.add(tape);
    g.visible = false;
    group.add(g);
    return { g, stamp, stampMat, tape, x: bx, z: bz, pop: 0 };
  });

  // ---- The Bureau Report board on the forecourt -----------------------------
  const page = document.createElement("canvas");
  page.width = PAGE_W;
  page.height = PAGE_H;
  const pageTexture = keep(new THREE.CanvasTexture(page));
  pageTexture.colorSpace = THREE.SRGBColorSpace;
  pageTexture.anisotropy = 4;
  {
    const g = new THREE.Group();
    g.position.set(HQ_BOARD.x, 0, HQ_BOARD.z);
    g.rotation.y = HQ_BOARD.yaw;
    const wood = keep(new THREE.MeshStandardMaterial({ color: 0x5a1220, roughness: 0.55 }));
    for (const px of [-1.25, 1.25]) {
      const post = new THREE.Mesh(unit, wood);
      post.scale.set(0.12, 3.6, 0.12);
      post.position.set(px, 1.8, -0.06);
      g.add(post);
    }
    const back = new THREE.Mesh(unit, wood);
    back.scale.set(2.5, 3.0, 0.08);
    back.position.set(0, 2.05, -0.04);
    g.add(back);
    const pic = new THREE.Mesh(planeGeo, keep(new THREE.MeshBasicMaterial({ map: pageTexture, toneMapped: false })));
    pic.scale.set(2.24, 2.8, 1);
    pic.position.set(0, 2.05, 0.01);
    pic.userData.alwaysDraw = true;
    g.add(pic);
    const roof = new THREE.Mesh(unit, wood);
    roof.scale.set(2.8, 0.14, 0.5);
    roof.position.set(0, 3.62, 0.1);
    g.add(roof);
    group.add(g);
  }
  let pageKey = "";
  const redrawPage = (nowMs: number) => {
    const newest = ledger.raids[ledger.raids.length - 1] ?? null;
    const held = heldKeys(ledger);
    const key = JSON.stringify([newest, held, newest && !newest.outcome ? Math.floor(nowMs / 60000) : 0]);
    if (key === pageKey) return;
    pageKey = key;
    drawPage(page, newest, held, nowMs);
    pageTexture.needsUpdate = true;
  };

  // ---- The raid ------------------------------------------------------------
  let plan: RaidPlan | null = null;
  let routes: Array<Array<{ x: number; z: number }>> = [];
  let lens: number[] = [];
  let units: Unit[] = [];
  /** Stamp on each squad's building, 0..1. */
  let stamp: number[] = [];
  let record: RaidRecord | null = null;
  let lastPhase: RaidClock["phase"] | null = null;
  let lastRaidT = -999;
  let kos = 0;
  let freedByMe = 0;
  let paid = 0;
  let endedAt = 0;
  let outcome: Outcome | null = null;
  let rip = 0;
  let ripKey = "";
  let caption: BureauCaption | null = null;
  let me = new THREE.Vector3();
  let myName = "Somebody";
  let clock = raidClock(Date.now(), offsetMs);
  let warnT = -1;

  const dayKey = () => new Date().toISOString().slice(0, 10);
  const payOut = (n: number, why: string) => {
    let st = { day: "", paid: 0 };
    try { st = { ...st, ...JSON.parse(localStorage.getItem(PAY_KEY) ?? "{}") }; } catch { /* fresh */ }
    if (st.day !== dayKey()) st = { day: dayKey(), paid: 0 };
    const give = Math.max(0, Math.min(n, PAY.dailyCap - st.paid));
    if (give <= 0) return;
    st.paid += give;
    paid += give;
    try { localStorage.setItem(PAY_KEY, JSON.stringify(st)); } catch { /* full */ }
    o.earn(give, why);
  };

  const isHeld = (key: string) => !!ledger.marks[key]?.held;

  const setupRaid = (id: number) => {
    plan = planRaid(id);
    routes = plan.squads.map((s) => routeTo(TARGETS[s.target]));
    lens = routes.map(routeLength);
    stamp = plan.squads.map((s) => (isHeld(TARGETS[s.target].key) ? 1 : 0));
    units = [];
    plan.squads.forEach((s, sq) => {
      const n = s.size + (s.boss ? 1 : 0);
      for (let slot = 0; slot < n; slot++) {
        const boss = s.boss && slot === n - 1;
        units.push({
          sq, slot, of: n, boss, hp: boss ? HP.boss : HP.inspector, state: "wait", d: 0, downT: 0, backAt: 0,
          x: HQ.x, y: -999, z: HQ.z, yaw: 0, phase: Math.random() * 6, walk: 0, stampT: 0,
        });
      }
    });
    record = ledger.raids.find((r) => r.id === id) ?? {
      id, directive: plan.directive, targets: plan.squads.map((s) => TARGETS[s.target].key), stamped: [], freed: [], heldAtEnd: [], outcome: null, kos: 0,
    };
    kos = 0;
    freedByMe = 0;
    paid = 0;
    outcome = record.outcome;
    endedAt = 0;
    lastRaidT = -999;
    warnT = -1;
  };

  const commitRecord = () => {
    if (!record) return;
    record.kos = Math.max(record.kos, kos);
    ledger = mergeLedger(ledger, { v: 1, marks: {}, raids: [record] });
    record = ledger.raids.find((r) => r.id === record!.id) ?? record;
    saveLocal();
  };

  /** A building's mark changed: ours (send it, save it) or somebody else's. */
  const applyMark = (m: BureauMark, mine: boolean) => {
    const cur = ledger.marks[m.key];
    if (cur && cur.at >= m.at) return false;
    ledger.marks[m.key] = { held: m.held, at: m.at, ...(m.by ? { by: cleanName(m.by) } : {}) };
    const bi = TARGETS.findIndex((t) => t.key === m.key);
    if (bi >= 0) barricades[bi].pop = 1;
    if (plan && record) {
      const sq = plan.squads.findIndex((s) => TARGETS[s.target].key === m.key);
      if (sq >= 0) {
        stamp[sq] = m.held ? 1 : 0;
        if (m.held && !record.stamped.includes(m.key)) record.stamped.push(m.key);
      }
    }
    if (!m.held && m.by) {
      // Freed: into this raid's record, or the last raid that left it taped.
      const r = record && (record.targets.includes(m.key) || record.outcome === null)
        ? record
        : [...ledger.raids].reverse().find((x) => x.heldAtEnd.includes(m.key) || x.stamped.includes(m.key));
      if (r && !r.freed.some((f) => f.key === m.key && f.by === m.by)) r.freed.push({ key: m.key, by: cleanName(m.by) });
    }
    if (record) commitRecord();
    else saveLocal();
    if (mine) {
      o.send({ k: "bureau", t: "mark", key: m.key, held: m.held, at: m.at, by: m.by ?? null });
      o.save(ledger);
    }
    return true;
  };

  /** Run the raid without drawing, for a late arrival (or a `seek`). */
  const fastForward = (to: number) => {
    if (!plan) return;
    let t = Math.max(0, lastRaidT);
    for (; t < to; t += 0.5) step(0.5, t, false);
    lastRaidT = to;
  };

  const upright = (u: Unit) => u.state === "walk" || u.state === "post" || u.state === "wait";

  /** Advance every inspector one tick of raid time `rt` (no drawing). */
  const step = (dt: number, rt: number, live: boolean) => {
    if (!plan) return;
    const d = plan.directive;
    const speed = walkSpeed(d);
    const lunch = lunchOn(d, rt);
    const posted = plan.squads.map(() => ({ n: 0, boss: false }));
    for (const u of units) {
      const sq = plan.squads[u.sq];
      if (u.state === "wait" && rt >= sq.leave) {
        u.state = "walk";
        u.d = 0;
      }
      if (u.state === "gone" && rt >= u.backAt && rt < 290) {
        u.state = "walk";
        u.d = 0;
        u.hp = u.boss ? HP.boss : HP.inspector;
      }
      if (u.state === "down") {
        u.downT += dt;
        if (u.downT >= DOWN_S) {
          u.state = "gone";
          u.y = -999;
        }
      }
      if (u.state === "walk") {
        if (!lunch) u.d += speed * (u.boss ? 0.85 : 1) * dt;
        if (u.d - u.slot * 0.8 >= lens[u.sq]) u.state = "post";
      }
      if (u.state === "post") {
        posted[u.sq].n++;
        if (u.boss) posted[u.sq].boss = true;
      }
    }
    if (lunch) return;
    plan.squads.forEach((s, sq) => {
      const key = TARGETS[s.target].key;
      if (isHeld(key)) {
        stamp[sq] = 1;
        return;
      }
      if (stamp[sq] >= 1) stamp[sq] = 0; // freed since
      stamp[sq] += stampRate(posted[sq].n, d, posted[sq].boss) * dt;
      if (stamp[sq] >= 1) {
        stamp[sq] = 1;
        const at = live ? Date.now() : plan!.id + (rt + 60) * 1000;
        applyMark({ key, held: true, at }, live);
        if (live) {
          o.sound("stamp");
          const near = Math.hypot(me.x - barricades[s.target].x, me.z - barricades[s.target].z) < 80;
          if (near) o.toast(`📋 ${TARGETS[s.target].name} is ON HOLD`, "Knock the inspectors over, then hold E at the tape to rip it off.");
        }
      }
    });
  };

  const placeUnits = (dt: number, rt: number, homeward: boolean) => {
    if (!plan) return;
    const lunch = lunchOn(plan.directive, rt);
    let n = 0;
    hat.visible = false;
    for (const u of units) {
      const P = poses[n];
      if (homeward && u.state === "walk") {
        u.state = "home";
        u.d = Math.min(u.d, lens[u.sq]);
      }
      if (homeward && u.state === "down") {
        u.downT += dt;
        if (u.downT >= DOWN_S) u.state = "gone";
      }
      if (u.state === "gone" || (u.state === "wait" && homeward)) continue;
      if (u.state === "wait") {
        // Lined up on the forecourt until their squad goes out.
        const i = units.indexOf(u);
        const tx = HQ.x - 7 + (i % 8) * 1.55;
        const tz = HQ.z - 1.6 + Math.floor(i / 8) * 1.35;
        u.x = tx;
        u.z = tz;
        u.y = o.groundAt(tx, tz, 3);
        Object.assign(P, { x: tx, y: u.y, z: tz, yaw: 0, walk: 0, phase: 0, down: 0, throwT: 0, color: BUREAU_RED, crown: false, scale: u.boss ? 1.35 : 1, nod: 0, talk: 0, turn: Math.sin(rt * 0.9 + i) * 0.25 });
        if (u.boss) {
          hat.visible = true;
          hat.position.set(tx, u.y, tz);
          hat.rotation.set(0, 0, 0);
          hat.scale.setScalar(1.35);
        }
        n++;
        continue;
      }
      const route = routes[u.sq];
      const s = spotOf(TARGETS[plan.squads[u.sq].target]);
      let tx: number;
      let tz: number;
      let yaw: number;
      let moving = false;
      if (u.state === "post") {
        // An arc on the sidewalk, facing the barricade.
        const side = u.slot - (u.of - 1) / 2;
        tx = s.x + s.nx * 1.4 + -s.nz * side * 1.25;
        tz = s.z + s.nz * 1.4 + s.nx * side * 1.25;
        yaw = Math.atan2(-s.nx, -s.nz);
        if (homeward) {
          u.state = "home";
          u.d = lens[u.sq];
        }
      } else {
        const a = alongRoute(route, Math.min(lens[u.sq], u.d - u.slot * 0.8));
        const lat = (u.slot - (u.of - 1) / 2) * 0.9;
        const nx = Math.cos(a.yaw);
        const nz = -Math.sin(a.yaw);
        tx = a.x + nx * lat;
        tz = a.z + nz * lat;
        yaw = u.state === "home" ? a.yaw + Math.PI : a.yaw;
        moving = u.state !== "down" && !lunch;
      }
      if (u.state === "down") {
        tx = u.x;
        tz = u.z;
        yaw = u.yaw;
      }
      u.x = tx;
      u.z = tz;
      u.yaw = yaw;
      u.y = o.groundAt(tx, tz, 3);
      u.walk += ((moving ? 1 : 0) - u.walk) * Math.min(1, dt * 6);
      u.phase += dt * (moving ? 9 : 0);
      const stamping = u.state === "post" && stamp[u.sq] < 1 && !lunch;
      u.stampT = stamping ? (u.stampT + dt * 1.3) % 1 : 0;
      P.x = u.x;
      P.y = u.y;
      P.z = u.z;
      P.yaw = u.yaw;
      P.walk = u.walk;
      P.phase = u.phase;
      P.down = u.state === "down" ? Math.min(1, u.downT * 4) : 0;
      P.throwT = stamping ? u.stampT : 0;
      P.color = BUREAU_RED;
      P.crown = false;
      P.scale = u.boss ? 1.35 : 1;
      P.nod = lunch ? 0.35 : 0;
      P.talk = lunch ? Math.max(0, Math.sin(rt * 7 + u.slot)) : 0;
      P.turn = u.state === "post" && stamp[u.sq] >= 1 ? Math.sin(rt * 0.7 + u.slot * 2) * 0.6 : 0;
      if (u.boss && P.down < 0.5) {
        hat.visible = true;
        hat.position.set(u.x, u.y, u.z);
        hat.rotation.set(0, u.yaw, 0);
        hat.scale.setScalar(1.35);
      }
      if (u.state === "home" && homeward) {
        u.d -= walkSpeed(plan.directive) * dt;
        if (u.d <= 0) u.state = "gone";
      }
      n++;
    }
    flock.draw(poses, n);
    // Gear follows each body (hidden when flat out).
    const base = new THREE.Matrix4();
    const tmp = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    const v = new THREE.Vector3();
    const sc = new THREE.Vector3();
    for (const g of gear) g.mesh.count = n;
    for (let i = 0; i < n; i++) {
      const P = poses[i];
      e.set(0, P.yaw, 0, "YXZ");
      q.setFromEuler(e);
      v.set(P.x, P.y + Math.abs(Math.sin(P.phase)) * 0.05 * P.walk, P.z);
      sc.setScalar(P.scale);
      base.compose(v, q, sc);
      for (const g of gear) {
        if (P.down > 0.3) {
          g.mesh.setMatrixAt(i, zero);
          continue;
        }
        tmp.copy(g.local);
        if (g.stamp && P.throwT > 0) {
          const k = Math.sin(P.throwT * Math.PI);
          tmp.premultiply(new THREE.Matrix4().makeTranslation(0, k * 0.45 - 0.05, k * 0.1));
        }
        g.mesh.setMatrixAt(i, tmp.premultiply(base));
      }
    }
    for (const g of gear) g.mesh.instanceMatrix.needsUpdate = true;
  };

  const knock = (u: Unit, mine: boolean) => {
    if (!upright(u) || u.state === "wait") return;
    u.hp--;
    if (u.hp > 0) return;
    u.state = "down";
    u.downT = 0;
    u.backAt = clock.raidT + RESPAWN_S;
    if (mine) {
      kos++;
      o.sound("ko");
      payOut(u.boss ? 20 : PAY.ko, u.boss ? "You knocked Undersecretary Stamford flat!" : "Inspector down");
      if (u.boss) o.toast("🎩 Stamford is down!", "He'll be back. He always comes back.");
    }
  };

  // ---- Who is guarding what --------------------------------------------------
  const guarded = (ti: number): boolean => {
    if (!plan) return false;
    const b = barricades[ti];
    for (const u of units) {
      if (u.state !== "post" && u.state !== "walk") continue;
      if (Math.hypot(u.x - b.x, u.z - b.z) < GUARD_R) return true;
    }
    return false;
  };
  const nearHeld = (p: THREE.Vector3): number => {
    let best = -1;
    let bd = RIP_R;
    TARGETS.forEach((t, i) => {
      if (!isHeld(t.key)) return;
      const b = barricades[i];
      const d = Math.hypot(p.x - b.x, p.z - b.z);
      if (d < bd && Math.abs(p.y - o.groundAt(b.x, b.z, p.y + 1)) < 3) {
        bd = d;
        best = i;
      }
    });
    return best;
  };

  const speak = (rt: number, phase: "warning" | "raid", t: number, prevT: number) => {
    if (!plan) return;
    for (const l of LINES) {
      if (l.phase !== phase || (l.only && l.only !== plan.directive)) continue;
      if (t >= l.at && prevT < l.at) {
        const text = l.text || DIRECTIVES[plan.directive].line;
        caption = { who: l.who, text, at: performance.now() };
      }
    }
    void rt;
  };

  const bureau: Bureau = {
    group,
    page,
    pageTexture,
    update(dt, ctx) {
      me = ctx.me;
      myName = cleanName(ctx.name);
      clock = raidClock(ctx.nowMs, offsetMs);
      const c = clock;
      const live = c.phase !== "quiet";
      if (live && (!plan || plan.id !== c.id)) setupRaid(c.id);
      if (c.phase === "warning") {
        if (lastPhase !== "warning") o.sound("siren");
        speak(c.raidT, "warning", c.t, warnT);
        warnT = c.t;
      }
      if (c.phase === "raid") {
        if (lastRaidT < c.raidT - 2) fastForward(c.raidT - dt);
        const prev = lastRaidT;
        step(dt, c.raidT, true);
        speak(c.raidT, "raid", c.raidT, prev);
        lastRaidT = c.raidT;
        placeUnits(dt, c.raidT, false);
      } else if (c.phase === "wrap" && plan) {
        // Only somebody who was here for the raid counts the tape: a late
        // arrival takes the ending from the shared ledger instead.
        if (lastPhase !== "raid" && record?.outcome) outcome = record.outcome;
        if (lastPhase === "raid") {
          // The clock ran out: count the tape.
          const heldNow = plan.squads.map((s) => TARGETS[s.target].key).filter(isHeld);
          outcome = outcomeOf(heldNow.length);
          endedAt = performance.now();
          if (record) {
            record.heldAtEnd = heldNow;
            record.outcome = outcome;
            commitRecord();
            o.save(ledger);
          }
          {
            if (outcome === "city") {
              o.sound("cheer");
              if (kos > 0 || freedByMe > 0) payOut(PAY.cityHolds, "The city held off the Bureau!");
            } else o.sound("boo");
          }
        }
        placeUnits(dt, RAID_END, true);
      } else if (c.phase === "warning") {
        placeUnits(dt, -1, false);
      } else {
        flock.draw(poses, 0);
        for (const g of gear) g.mesh.count = 0;
        hat.visible = false;
        if (plan && c.phase === "quiet") plan = null;
      }
      lastPhase = c.phase;

      // Barricades: shown while held, or while a squad is at work on one.
      barricades.forEach((b, i) => {
        const key = TARGETS[i].key;
        const held = isHeld(key);
        const sq = plan ? plan.squads.findIndex((s) => s.target === i) : -1;
        const st = sq >= 0 && c.phase === "raid" ? stamp[sq] : held ? 1 : 0;
        const show = held || st > 0.001;
        b.g.visible = show;
        if (!show) return;
        b.g.position.y = o.groundAt(b.x, b.z, 3);
        b.tape.visible = held;
        b.stampMat.opacity = held ? 1 : Math.min(0.55, st * 0.55);
        b.pop = Math.max(0, b.pop - dt * 2.5);
        const sc = 1 + b.pop * 0.35;
        b.stamp.scale.set(2.1 * sc, 0.82 * sc, 1);
        if (ripKey === key && rip > 0) {
          b.tape.position.x = Math.sin(performance.now() / 30) * 0.04 * rip;
          b.tape.scale.y = 1 - rip * 0.4;
        } else {
          b.tape.position.x = 0;
          b.tape.scale.y = 1;
        }
      });

      // Ripping.
      const ti = nearHeld(ctx.me);
      const key = ti >= 0 ? TARGETS[ti].key : "";
      if (key !== ripKey) {
        ripKey = key;
        rip = 0;
      }
      if (ti >= 0 && ctx.ripping && !guarded(ti)) {
        const was = rip;
        rip += dt / ripSeconds(plan?.directive ?? "rush");
        if (Math.floor(was * 4) !== Math.floor(rip * 4)) o.sound("rip");
        if (rip >= 1) {
          rip = 0;
          freedByMe++;
          applyMark({ key, held: false, at: Date.now(), by: myName }, true);
          o.sound("cheer");
          payOut(PAY.free, `You freed ${TARGETS[ti].name}!`);
          o.toast(`✂️ You freed ${TARGETS[ti].name}`, "You're in the next Bureau Report.");
        }
      } else rip = Math.max(0, rip - dt * 0.5);

      redrawPage(ctx.nowMs);
    },
    aim(out) {
      if (!plan) return;
      for (const u of units) if (upright(u) && u.state !== "wait") out.push({ x: u.x, y: u.y + 0.7 * (u.boss ? 1.35 : 1), z: u.z });
    },
    hit(b, mine) {
      if (!plan) return false;
      for (const u of units) {
        if (!upright(u) || u.state === "wait") continue;
        const s = u.boss ? 1.35 : 1;
        if (Math.hypot(b.x - u.x, b.y - (u.y + 0.65 * s), b.z - u.z) < HIT_R * s) {
          knock(u, mine);
          return true;
        }
      }
      return false;
    },
    shotTargets() {
      if (!plan) return [];
      return units
        .filter((u) => upright(u) && u.state !== "wait")
        .map((u) => ({ x: u.x, y: u.y + 0.7, z: u.z, hit: () => knock(u, true) }));
    },
    canRip(p) {
      return nearHeld(p) >= 0;
    },
    hud() {
      const c = clock;
      const d = plan ? DIRECTIVES[plan.directive] : null;
      const ti = nearHeld(me);
      const targets: BureauTargetHud[] = plan
        ? plan.squads.map((s, sq) => {
            const t = TARGETS[s.target];
            const held = isHeld(t.key);
            const posted = units.some((u) => u.sq === sq && u.state === "post");
            return {
              key: t.key,
              name: t.name,
              state: held ? "held" : c.phase === "raid" && posted ? "stamping" : c.phase === "raid" ? "walking" : "free",
              stamp: held ? 1 : c.phase === "raid" ? stamp[sq] : 0,
              guarded: guarded(s.target),
            };
          })
        : [];
      const inField = Math.hypot(me.x - HQ.x, me.z - HQ.z) < 45
        || (plan ? plan.squads.some((s) => Math.hypot(me.x - barricades[s.target].x, me.z - barricades[s.target].z) < 40) : false);
      return {
        phase: c.phase,
        id: c.id,
        left: c.left,
        untilNext: c.untilNext,
        directive: d ? { title: d.title, rule: d.rule } : { title: "", rule: "" },
        targets,
        caption: caption && performance.now() - caption.at < 8000 ? caption : null,
        near: ti >= 0 ? { key: TARGETS[ti].key, name: TARGETS[ti].name, guarded: guarded(ti) } : null,
        rip,
        lunch: plan ? lunchOn(plan.directive, c.raidT) && c.phase === "raid" : false,
        outcome: c.phase === "wrap" ? outcome : null,
        kos,
        freed: freedByMe,
        paid,
        endedAgo: endedAt ? Math.floor((performance.now() - endedAt) / 1000) : -1,
        held: heldKeys(ledger).length,
        inField,
        atBoard: Math.hypot(me.x - HQ_BOARD.x, me.z - (HQ_BOARD.z + 1.4)) < 2.6 && me.y < 6,
      };
    },
    onPlay(ev) {
      if (ev.k !== "bureau" || ev.t !== "mark") return;
      const key = String(ev.key);
      if (!TARGETS.some((t) => t.key === key)) return;
      const at = Number(ev.at);
      if (!Number.isFinite(at) || at > Date.now() + 60_000) return;
      if (applyMark({ key, held: !!ev.held, at, by: ev.by ? cleanName(ev.by) : undefined }, false) && !ev.held) {
        const b = barricades[TARGETS.findIndex((t) => t.key === key)];
        if (Math.hypot(me.x - b.x, me.z - b.z) < 60) o.sound("cheer");
      }
    },
    absorb(v) {
      const before = JSON.stringify(ledger.marks);
      ledger = mergeLedger(ledger, sanitizeLedger(v));
      if (record) record = ledger.raids.find((r) => r.id === record!.id) ?? record;
      if (plan) plan.squads.forEach((s, sq) => { if (isHeld(TARGETS[s.target].key)) stamp[sq] = 1; });
      saveLocal();
      if (before !== JSON.stringify(ledger.marks)) pageKey = "";
    },
    ledger: () => ledger,
    obstacles() {
      if (!plan) return [];
      return units.filter((u) => u.state === "walk" || u.state === "home" || u.state === "post").map((u) => ({ x: u.x, z: u.z, hx: 0.8, hz: 0.8 }));
    },
    drawInto(cv, raidId) {
      const r = raidId ? ledger.raids.find((x) => x.id === raidId) ?? null : ledger.raids[ledger.raids.length - 1] ?? null;
      drawPage(cv, r, heldKeys(ledger), Date.now());
    },
    seek(what) {
      offsetMs = forceOffset(Date.now(), what);
      plan = null;
      lastPhase = null;
      warnT = -1;
    },
    debug() {
      return {
        clock,
        plan,
        stamp: [...stamp],
        units: units.map((u) => ({ sq: u.sq, state: u.state, hp: u.hp, boss: u.boss, x: +u.x.toFixed(1), z: +u.z.toFixed(1) })),
        held: heldKeys(ledger),
        record,
        rip,
        ripKey,
      };
    },
    dispose() {
      flock.dispose();
      trash.forEach((t) => t.dispose());
      group.removeFromParent();
    },
  };
  return bureau;
}

/** Where placeUnits is told the raid stands while everybody walks home. */
const RAID_END = 300;
