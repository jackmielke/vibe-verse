/**
 * Atomic Acres: a 1950s saucer landing pad on the block west of the plaza
 * (cell 3,4), and Rivet, the household robot who minds it.
 *
 * Rivet is an original character, a deadpan, unfailingly polite robot in
 * seafoam enamel with a glass bubble head. Three things to do with him:
 *
 *  - **The Replicator.** Ten ✦ and he "synthesises" one of eight retro
 *    curios in the glass tube beside him. Each new one goes in the
 *    collection in the Quests menu; the eighth pays back with a bonus.
 *  - **Lost power cells.** The saucer is running on fumes. Five glowing
 *    cells are scattered round the city (a green column marks each from
 *    down the street, and the tracker points to the nearest); walk over one
 *    to pick it up and bring the set back. The first time pays the Bubble
 *    Helmet hat, after that coins.
 *  - **The tractor beam.** Once the saucer is charged, stand on the pad and
 *    the beam lifts you up under the hull, spins you round and sets you
 *    back down. It is done with `QuestStep.lock`, so the walker's physics
 *    never sees a fall.
 *
 * The block is kept empty by `RETRO_RESERVE` in buildDistrict's `reserve`,
 * and `RETRO_BOXES` are the booth's and the sign's colliders.
 */
import * as THREE from "three";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { buildPowerCell, buildReplicator, buildRivet, buildSaucer, disposeTree, REPLICATOR_ITEMS } from "./rivetBody";
import { earnQuestHat, earnedQuestHats, QUEST_HATS } from "./hats";
import { dist2, load, save, type Dialog, type Prompt, type QuestCtx, type QuestHost, type QuestStep } from "./common";

/** World centre of Atomic Acres' block: cell (3,4) with a 40 m pitch. */
export const RETRO_AT: [number, number] = [-40, 0];
export const RETRO_RESERVE = { gx: 3, gz: 4, ground: "pave" as const, trees: false };
/** The block's walking surface. */
const FLOOR = 0;

const [CX, CZ] = RETRO_AT;
/** Rivet stands on the pad's east rim, looking toward the plaza. */
const RIVET = new THREE.Vector3(CX + 7.2, FLOOR, CZ + 2.4);
const BOOTH = new THREE.Vector3(CX + 7.6, FLOOR, CZ - 3.2);
// The north-east corner, clear of the walk up to Rivet so it never blocks the chase camera.
const SIGN = new THREE.Vector3(CX + 11, FLOOR, CZ - 10.5);
const SAUCER_Y = FLOOR + 7.6;
const LAMPS: Array<[number, number]> = [
  [CX - 8.5, CZ - 8.5], [CX - 8.5, CZ + 8.5], [CX + 1, CZ - 10.5], [CX + 2, CZ + 10.5],
];

export const RETRO_BOXES: WorldBox[] = [
  { minX: BOOTH.x - 1.1, maxX: BOOTH.x + 1.1, minZ: BOOTH.z - 1.3, maxZ: BOOTH.z + 1.1, base: 0, height: 2.9 },
  { minX: SIGN.x - 0.2, maxX: SIGN.x + 0.2, minZ: SIGN.z - 0.2, maxZ: SIGN.z + 0.2, base: 0, height: 7.5 },
  ...LAMPS.map(([x, z]) => ({ minX: x - 0.15, maxX: x + 0.15, minZ: z - 0.15, maxZ: z + 0.15, base: 0, height: 3.4 })),
];

/** Where the power cells hide: sidewalk corners and the beach, out of traffic. */
const CELL_SPOTS: Array<{ x: number; z: number; hint: string }> = [
  { x: 27.2, z: 52.8, hint: "by the Eiffel Tower's north-east corner" },
  { x: -52.8, z: -27.2, hint: "a block north of here" },
  { x: 67.2, z: -12.8, hint: "on the sidewalk past the arcade" },
  { x: -92.8, z: 27.2, hint: "out west toward the beach" },
  { x: 12.8, z: -92.8, hint: "up north, past the Empire State" },
  { x: -12.8, z: 52.8, hint: "south of the plaza" },
  { x: 92.8, z: 27.2, hint: "far out east" },
  { x: -27.2, z: -92.8, hint: "near the Empire State's west side" },
  { x: 52.8, z: 67.2, hint: "south-east, near the Vibe Bowl" },
  { x: -67.2, z: 12.8, hint: "just west of the pad" },
];
const CELLS = 5;
const REPLICATE_COST = 10;
const REPEAT_COINS = 25;
const SAVE = "city.quest.rivet";
const HAT = "bubble-helmet";

const R = "Rivet";
const E = "🤖";

type State =
  | { kind: "idle" }
  | { kind: "hunt"; spots: number[]; got: boolean[] }
  | { kind: "ride"; t: number; from: THREE.Vector3 };

export interface RivetQuest {
  group: THREE.Group;
  at: THREE.Vector3;
  update(ctx: QuestCtx): QuestStep | null;
  prompt(ctx: QuestCtx): Prompt | null;
  dialog(): Dialog | null;
  choose(id: string): void;
  closeDialog(): void;
  tracker(ctx: QuestCtx): { emoji: string; text: string; sub?: string; target?: THREE.Vector3 } | null;
  log(): { title: string; status: string; extra: string[] };
  dev(op?: string): unknown;
  dispose(): void;
}

function canvasTex(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** The pad, the googie sign and the starburst lamps. */
function buildScenery(lowDetail: boolean): THREE.Group {
  const g = new THREE.Group();
  // The pad: a painted concrete disc with rings, chevrons and a starburst.
  const padTex = canvasTex(1024, 1024, (x) => {
    x.fillStyle = "#e9e2cf";
    x.beginPath();
    x.arc(512, 512, 510, 0, Math.PI * 2);
    x.fill();
    x.strokeStyle = "#3aa58a";
    for (const [r, w] of [[490, 26], [400, 10], [250, 18]] as const) {
      x.lineWidth = w;
      x.beginPath();
      x.arc(512, 512, r, 0, Math.PI * 2);
      x.stroke();
    }
    x.fillStyle = "#e5533d";
    for (let i = 0; i < 8; i++) {
      x.save();
      x.translate(512, 512);
      x.rotate((i / 8) * Math.PI * 2);
      x.beginPath();
      x.moveTo(-34, -440);
      x.lineTo(0, -400);
      x.lineTo(34, -440);
      x.lineTo(34, -415);
      x.lineTo(0, -375);
      x.lineTo(-34, -415);
      x.closePath();
      x.fill();
      x.restore();
    }
    // Starburst in the middle.
    x.fillStyle = "#f2b632";
    x.beginPath();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const r = i % 2 ? 70 : 200;
      x.lineTo(512 + Math.cos(a) * r, 512 + Math.sin(a) * r);
    }
    x.closePath();
    x.fill();
    x.fillStyle = "#2a3138";
    x.font = "900 64px system-ui, sans-serif";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText("A·A", 512, 516);
  });
  const pad = new THREE.Mesh(new THREE.CircleGeometry(7.2, 64), new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.85 }));
  pad.rotation.x = -Math.PI / 2;
  pad.position.set(CX, FLOOR + 0.045, CZ);
  pad.receiveShadow = true;
  g.add(pad);
  // A glowing ring of studs round the rim.
  const studM = new THREE.MeshStandardMaterial({ color: "#9dfcff", emissive: "#3bd6ff", emissiveIntensity: 1.2 });
  const studG = new THREE.CylinderGeometry(0.12, 0.14, 0.06, 10);
  const studs = new THREE.InstancedMesh(studG, studM, 32);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    m4.makeTranslation(CX + Math.cos(a) * 7.0, FLOOR + 0.07, CZ + Math.sin(a) * 7.0);
    studs.setMatrixAt(i, m4);
  }
  g.add(studs);

  // The googie sign: a slanted pylon, a boomerang board and a starburst.
  const sign = new THREE.Group();
  sign.position.copy(SIGN);
  sign.rotation.y = Math.PI / 2 - 0.45;
  const teal = new THREE.MeshStandardMaterial({ color: "#3aa58a", roughness: 0.4, metalness: 0.3 });
  const chrome = new THREE.MeshStandardMaterial({ color: "#e6ebf0", roughness: 0.25, metalness: 0.45 });
  const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.35, 7.4, 0.35), teal);
  pylon.position.y = 3.7;
  pylon.castShadow = true;
  sign.add(pylon);
  const boardTex = canvasTex(1024, 400, (x) => {
    x.fillStyle = "#f4ecd6";
    x.beginPath();
    x.roundRect(10, 40, 1004, 320, 160);
    x.fill();
    x.strokeStyle = "#e5533d";
    x.lineWidth = 16;
    x.stroke();
    x.fillStyle = "#e5533d";
    x.font = "italic 900 150px Georgia, serif";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText("Atomic Acres", 512, 175);
    x.fillStyle = "#2a3138";
    x.font = "700 52px system-ui, sans-serif";
    x.fillText("SAUCER PARKING · ROBOT ON DUTY", 512, 290);
  });
  const boardMat = new THREE.MeshStandardMaterial({ map: boardTex, emissive: "#ffffff", emissiveMap: boardTex, emissiveIntensity: 0.35, roughness: 0.6, side: THREE.DoubleSide });
  const board = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 2.03), boardMat);
  board.position.set(0, 5.4, 0.22);
  board.rotation.z = 0.08;
  sign.add(board);
  const back = board.clone();
  back.position.z = -0.22;
  back.rotation.y = Math.PI;
  sign.add(back);
  // Starburst on top.
  const burstM = new THREE.MeshStandardMaterial({ color: "#f2b632", emissive: "#f2b632", emissiveIntensity: 1.1 });
  const burst = new THREE.Group();
  burst.position.y = 7.7;
  burst.name = "burst";
  for (let i = 0; i < 8; i++) {
    const spike = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.4, 6), burstM);
    spike.rotation.z = (i / 8) * Math.PI;
    burst.add(spike);
  }
  burst.add(new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), burstM));
  sign.add(burst);
  // Two orbiting balls round the pylon, like a model atom.
  const atom = new THREE.Group();
  atom.position.y = 3.2;
  atom.name = "atom";
  for (let i = 0; i < 3; i++) {
    const orbit = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.025, 6, 40), chrome);
    orbit.rotation.set(Math.PI / 2 + (i - 1) * 0.9, 0, i * 0.7);
    atom.add(orbit);
  }
  atom.add(new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), new THREE.MeshStandardMaterial({ color: "#e5533d", emissive: "#e5533d", emissiveIntensity: 0.8 })));
  sign.add(atom);
  g.add(sign);

  // Starburst lamp posts round the pad.
  const postM = new THREE.MeshStandardMaterial({ color: "#2a3138", roughness: 0.5, metalness: 0.6 });
  const lampM = new THREE.MeshStandardMaterial({ color: "#fff3b0", emissive: "#ffe08a", emissiveIntensity: 1.5 });
  for (const [x, z] of LAMPS) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 3.2, 8), postM);
    post.position.set(x, FLOOR + 1.6, z);
    post.castShadow = true;
    g.add(post);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), lampM);
    ball.position.set(x, FLOOR + 3.3, z);
    g.add(ball);
    if (!lowDetail) {
      for (let i = 0; i < 6; i++) {
        const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.9, 4), chrome);
        sp.position.copy(ball.position);
        sp.rotation.set((i / 6) * Math.PI, 0, (i % 3) * 0.9);
        g.add(sp);
      }
    }
  }
  return g;
}

export function buildRivetQuest(host: QuestHost, opts: { lowDetail?: boolean } = {}): RivetQuest {
  const group = new THREE.Group();
  group.name = "quest.rivet";
  const scenery = buildScenery(!!opts.lowDetail);
  group.add(scenery);
  const burst = scenery.getObjectByName("burst");
  const atom = scenery.getObjectByName("atom");

  const rivet = buildRivet();
  rivet.group.position.copy(RIVET);
  rivet.group.rotation.y = Math.PI / 2;
  group.add(rivet.group);

  const booth = buildReplicator();
  booth.group.position.copy(BOOTH);
  booth.group.rotation.y = Math.PI / 2;
  group.add(booth.group);

  const saucer = buildSaucer();
  saucer.group.userData.baseY = SAUCER_Y;
  saucer.group.position.set(CX, SAUCER_Y, CZ);
  group.add(saucer.group);

  const cells = Array.from({ length: CELLS }, () => {
    const c = buildPowerCell();
    c.visible = false;
    group.add(c);
    return c;
  });

  const saved = load(SAVE, { made: [] as string[], runs: 0, charged: false, rides: 0, nextItem: 0 });
  let state: State = { kind: "idle" };
  let dialog: Dialog | null = null;
  let pending: "menu" | "offer" | "thanks" | "replicate" | null = null;
  let talkT = 0;
  const lockP = new THREE.Vector3();
  let rideYaw = 0;

  const say = (text: string, options: Dialog["options"], kind: typeof pending = null) => {
    dialog = { speaker: R, emoji: E, text, options };
    pending = kind;
    talkT = Math.min(6, 1.5 + text.length / 30);
  };

  const menu = () => {
    const canPay = host.balance() >= REPLICATE_COST;
    const first = saved.made.length === 0 && saved.runs === 0;
    const opener = first
      ? "Good day. I am Rivet, a Model R-7 household robot. I speak one hundred and eighty-seven languages and can lift a piano. Nobody has asked me to do either. How may I help?"
      : state.kind === "hunt"
        ? `You have ${state.got.filter(Boolean).length} of ${CELLS} power cells. The saucer is hovering on optimism alone. That is not a recognised fuel.`
        : pickLine();
    const options: Dialog["options"] = [
      { id: "replicate", label: `🧪 Replicate something (${REPLICATE_COST} ✦)`, disabled: canPay ? undefined : `You need ${REPLICATE_COST} ✦` },
    ];
    if (state.kind === "hunt") options.push({ id: "cells", label: "Where were those cells again?" });
    else options.push({ id: "job", label: saved.runs ? "🔋 Need more power cells?" : "🔋 Need a hand with anything?" });
    options.push({ id: "who", label: "What are you, exactly?" }, { id: "bye", label: "Bye, Rivet" });
    say(opener, options, "menu");
  };

  const IDLE_LINES = [
    "Welcome back. I have polished the saucer four times since you left. It did not notice.",
    "Greetings. The weather today is weather. I have checked.",
    "Hello again. I have been standing here. It is a speciality of mine.",
    "Good to see you. Please do not lean on the saucer. It is shy.",
  ];
  let lineIx = 0;
  const pickLine = () => IDLE_LINES[lineIx++ % IDLE_LINES.length];

  const replicate = () => {
    if (!host.spend(REPLICATE_COST)) {
      say("Your account is lighter than a hydrogen balloon. The Replicator runs on ✦, and so, emotionally, do I.", [{ id: "bye", label: "Fair enough" }]);
      return;
    }
    // Something you have not seen yet if there is one, else anything.
    const unseen = REPLICATOR_ITEMS.filter((i) => !saved.made.includes(i.id));
    const pool = unseen.length ? unseen : REPLICATOR_ITEMS;
    const item = pool[(saved.nextItem + Math.floor(Math.random() * pool.length)) % pool.length];
    saved.nextItem++;
    const isNew = !saved.made.includes(item.id);
    if (isNew) saved.made.push(item.id);
    save(SAVE, saved);
    booth.make(item);
    rivet.wave();
    host.sound("chime", 8);
    window.setTimeout(() => host.sound("chime", 9), 1300);
    const tail = isNew
      ? saved.made.length === REPLICATOR_ITEMS.length
        ? " That completes the catalogue. All eight. I am, if a robot can be, delighted."
        : ` (${saved.made.length} of ${REPLICATOR_ITEMS.length} in your collection.)`
      : "";
    say(`${item.line}${tail}`, [{ id: "replicate", label: "🧪 Again!", disabled: host.balance() >= REPLICATE_COST ? undefined : `You need ${REPLICATE_COST} ✦` }, { id: "bye", label: "Thanks, Rivet" }], "replicate");
    host.toast(`${item.emoji} Replicated: ${item.name}`, isNew ? "New for your collection. See the Quests menu." : "You already have one. Now you have two, spiritually.");
    if (isNew && saved.made.length === REPLICATOR_ITEMS.length) host.earn(40, "Completed the Replicator catalogue");
  };

  const offerJob = () => {
    const hatOwned = earnedQuestHats().includes(HAT);
    say(
      saved.runs
        ? `The saucer has drained its cells again. It leaves its headlamps on. Five more are scattered round the city. Bring them back and there are ${REPEAT_COINS} ✦ in it, and another ride in the beam.`
        : "Yes. The saucer has dropped its five power cells somewhere in the city. I would fetch them, but I have been told not to leave the pad, and also I am afraid of pigeons. Bring them back and I will give you a fine helmet and a ride in the tractor beam.",
      [
        { id: "accept", label: hatOwned || saved.runs ? "On it!" : "A ride in the beam? Deal!" },
        { id: "bye", label: "Not right now" },
      ],
      "offer",
    );
  };

  const startHunt = () => {
    const base = (saved.runs * 3 + Math.floor(Date.now() / 60000)) % CELL_SPOTS.length;
    const spots: number[] = [];
    for (let i = 0; spots.length < CELLS && i < CELL_SPOTS.length * 2; i++) {
      const s = (base + i * 3) % CELL_SPOTS.length;
      if (!spots.includes(s)) spots.push(s);
    }
    state = { kind: "hunt", spots, got: spots.map(() => false) };
    spots.forEach((s, i) => {
      cells[i].visible = true;
      cells[i].position.set(CELL_SPOTS[s].x, FLOOR, CELL_SPOTS[s].z);
    });
    host.toast("🔋 Find Rivet's 5 power cells", "Look for the green columns of light. The tracker points to the nearest one.");
    host.sound("chime", 3);
  };

  const finishHunt = () => {
    const first = !earnedQuestHats().includes(HAT);
    saved.runs++;
    saved.charged = true;
    save(SAVE, saved);
    state = { kind: "idle" };
    cells.forEach((c) => (c.visible = false));
    rivet.wave();
    host.sound("fanfare");
    if (first) {
      earnQuestHat(HAT);
      host.wearHat(HAT);
      const hat = QUEST_HATS.find((h) => h.id === HAT);
      host.toast(`${hat?.emoji ?? "🫧"} ${hat?.name ?? "Bubble Helmet"}`, "A thank-you from Rivet. Swap hats in the Quests menu.");
      say(
        "All five. The saucer is fully charged and has stopped sulking. Please accept this helmet. It is airtight, which I recommend in space and do not recommend for long walks. Stand on the pad whenever you like, and the tractor beam will give you a lift.",
        [{ id: "bye", label: "Thanks, Rivet!" }],
        "thanks",
      );
    } else {
      host.earn(REPEAT_COINS, "Charged Rivet's saucer");
      say("Charged again. Thank you. I have had a word with the saucer about its headlamps. It did not listen. They never listen.", [{ id: "bye", label: "Any time" }], "thanks");
    }
  };

  const startRide = (from: THREE.Vector3) => {
    state = { kind: "ride", t: 0, from: from.clone() };
    saved.rides++;
    save(SAVE, saved);
    host.sound("chime", 2);
    host.toast("🛸 Tractor beam engaged", "Please keep your arms inside the beam.");
  };

  const RIDE_UP = 3.2;
  const RIDE_HOLD = 2.4;
  const RIDE_DOWN = 2.6;
  const TOP = SAUCER_Y - 3.0;

  return {
    group,
    at: RIVET,
    update(ctx) {
      const t = ctx.t;
      const dR = dist2(ctx.player.x, ctx.player.z, RIVET.x, RIVET.z);
      if (dialog && dR > 7) dialog = null;
      talkT = Math.max(0, talkT - ctx.dt);
      const face = dR < 9 ? Math.atan2(ctx.player.x - RIVET.x, ctx.player.z - RIVET.z) : Math.PI / 2;
      rivet.animate(t, ctx.dt, talkT > 0, face);
      rivet.marker.visible = state.kind === "idle" && !dialog;
      booth.animate(t, ctx.dt);
      saucer.animate(t);
      if (burst) burst.rotation.z = t * 0.6;
      if (atom) atom.rotation.y = t * 1.4;
      for (const c of cells) {
        if (!c.visible) continue;
        const inner = c.getObjectByName("cell");
        if (inner) {
          inner.position.y = 0.3 + Math.sin(t * 2.2 + c.position.x) * 0.12;
          inner.rotation.y = t * 1.5;
        }
      }

      if (state.kind === "hunt") {
        for (let i = 0; i < state.spots.length; i++) {
          if (state.got[i]) continue;
          const c = cells[i];
          if (dist2(ctx.player.x, ctx.player.z, c.position.x, c.position.z) < 1.8 && Math.abs(ctx.player.y - c.position.y) < 3) {
            state.got[i] = true;
            c.visible = false;
            const n = state.got.filter(Boolean).length;
            host.sound("coin");
            host.toast(`🔋 Power cell ${n} of ${CELLS}`, n === CELLS ? "That is all of them. Take them back to Rivet." : "Keep going, the tracker points to the next.");
          }
        }
      }

      // The beam brightens when there is something to ride.
      const onPad = dist2(ctx.player.x, ctx.player.z, CX, CZ) < 2.6;
      saucer.setBeam(state.kind === "ride" ? 1 : saved.charged ? (onPad ? 0.8 : 0.45) : 0.12);

      if (state.kind === "ride") {
        state.t += ctx.dt;
        const s = state.t;
        const ease = (k: number) => k * k * (3 - 2 * k);
        let y: number;
        if (s < RIDE_UP) y = FLOOR + (TOP - FLOOR) * ease(s / RIDE_UP);
        else if (s < RIDE_UP + RIDE_HOLD) y = TOP + Math.sin((s - RIDE_UP) * 3) * 0.12;
        else if (s < RIDE_UP + RIDE_HOLD + RIDE_DOWN) y = TOP - (TOP - FLOOR) * ease((s - RIDE_UP - RIDE_HOLD) / RIDE_DOWN);
        else {
          state = { kind: "idle" };
          host.sound("thud", 0.3);
          if (saved.rides === 1) host.toast("🛸 Welcome back to the ground", "Rivet says the saucer enjoyed that. It is hard to tell with saucers.");
          return null;
        }
        // Drift into the middle of the beam on the way up, and turn slowly.
        const k = Math.min(1, s / 1.2);
        lockP.set(state.from.x + (CX - state.from.x) * k, y, state.from.z + (CZ - state.from.z) * k);
        rideYaw += ctx.dt * (s > RIDE_UP && s < RIDE_UP + RIDE_HOLD ? 2.2 : 0.8);
        if (Math.abs(s - RIDE_UP) < ctx.dt) host.toast("🛸 Aboard the beam", "The view is complimentary. The saucer asks that you do not touch anything.");
        return { lock: lockP, face: rideYaw };
      }
      return null;
    },
    prompt(ctx) {
      if (ctx.vehicle || ctx.busy || state.kind === "ride") return null;
      const dR = dist2(ctx.player.x, ctx.player.z, RIVET.x, RIVET.z);
      if (dR < 3.4 && !dialog && Math.abs(ctx.player.y - RIVET.y) < 2) {
        if (state.kind === "hunt" && state.got.every(Boolean)) return { emoji: "🔋", label: "Give Rivet the power cells", dist: dR, act: finishHunt };
        return { emoji: E, label: "Talk to Rivet", dist: dR, act: menu };
      }
      const dB = dist2(ctx.player.x, ctx.player.z, BOOTH.x, BOOTH.z);
      if (dB < 2.6 && !dialog) return { emoji: "🧪", label: `Use the Replicator (${REPLICATE_COST} ✦)`, dist: dB, act: replicate };
      const dP = dist2(ctx.player.x, ctx.player.z, CX, CZ);
      if (dP < 2.6 && ctx.grounded && Math.abs(ctx.player.y - FLOOR) < 1.5) {
        if (saved.charged) return { emoji: "🛸", label: "Ride the tractor beam", dist: dP, act: () => startRide(ctx.player) };
        return {
          emoji: "🛸",
          label: "The beam is too weak to lift you",
          dist: dP,
          act: () => say("The saucer is low on power. It can lift a sandwich, and then only a small one. Ask me about the power cells.", [{ id: "job", label: "🔋 Tell me about the cells" }, { id: "bye", label: "OK" }], "menu"),
        };
      }
      return null;
    },
    dialog: () => dialog,
    choose(id) {
      dialog = null;
      const was = pending;
      pending = null;
      if (id === "replicate") return replicate();
      if (id === "job") return offerJob();
      if (id === "accept" && was === "offer") return startHunt();
      if (id === "who")
        return say(
          "I am a domestic robot, built in a garage in 1956 by a man who wanted help with the dishes. I have since outgrown the dishes. I now look after this saucer, which belongs to nobody, and which arrived on a Tuesday.",
          [{ id: "more", label: "Where did the saucer come from?" }, { id: "bye", label: "Nice to meet you" }],
        );
      if (id === "more")
        return say(
          "It landed, it hovered, it has not said a word since. I respect that. If you ask me, it is waiting for somebody. Possibly a better parking spot.",
          [{ id: "bye", label: "Mysterious" }],
        );
      if (id === "cells" && state.kind === "hunt") {
        const left = state.spots.filter((_, i) => !(state as Extract<State, { kind: "hunt" }>).got[i]).map((s) => CELL_SPOTS[s].hint);
        return say(`My sensors put the rest ${left.slice(0, 3).join("; ")}${left.length > 3 ? ", and elsewhere" : ""}. Look for a green glow. You cannot miss it, unless you do.`, [{ id: "bye", label: "Thanks" }, { id: "giveup", label: "I give up" }]);
      }
      if (id === "giveup" && state.kind === "hunt") {
        state = { kind: "idle" };
        cells.forEach((c) => (c.visible = false));
        return say("Understood. I will log this as a strategic retreat.", [{ id: "bye", label: "Bye" }]);
      }
      if (id === "bye" && (was === "thanks" || was === "replicate")) rivet.wave();
    },
    closeDialog() {
      dialog = null;
    },
    tracker(ctx) {
      if (state.kind !== "hunt") return null;
      const got = state.got.filter(Boolean).length;
      if (got === CELLS) {
        const d = Math.round(dist2(ctx.player.x, ctx.player.z, RIVET.x, RIVET.z));
        return { emoji: "🤖", text: "Bring the cells to Rivet", sub: `Atomic Acres, ${d} m`, target: RIVET };
      }
      let best = -1;
      let bestD = Infinity;
      for (let i = 0; i < state.spots.length; i++) {
        if (state.got[i]) continue;
        const d = dist2(ctx.player.x, ctx.player.z, cells[i].position.x, cells[i].position.z);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      return {
        emoji: "🔋",
        text: `Power cells ${got} of ${CELLS}: nearest ${Math.round(bestD)} m`,
        sub: CELL_SPOTS[state.spots[best]].hint,
        target: cells[best].position,
      };
    },
    log() {
      const made = REPLICATOR_ITEMS.filter((i) => saved.made.includes(i.id));
      return {
        title: "🤖 Rivet's saucer",
        status:
          state.kind === "hunt"
            ? `Finding power cells (${state.got.filter(Boolean).length} of ${CELLS})`
            : saved.charged
              ? `Saucer charged ${saved.runs}× · Replicator ${made.length} of ${REPLICATOR_ITEMS.length}`
              : `Talk to Rivet at Atomic Acres, west of the plaza · Replicator ${made.length} of ${REPLICATOR_ITEMS.length}`,
        extra: made.map((i) => `${i.emoji} ${i.name}`),
      };
    },
    dev(op) {
      if (op === "charge") {
        saved.charged = true;
        save(SAVE, saved);
      }
      if (op === "hunt") startHunt();
      if (op === "collect" && state.kind === "hunt") state.got = state.got.map(() => true);
      if (op === "finish" && state.kind === "hunt") finishHunt();
      if (op === "ride") startRide(new THREE.Vector3(CX, FLOOR, CZ));
      if (op === "replicate") {
        const item = REPLICATOR_ITEMS[saved.nextItem++ % REPLICATOR_ITEMS.length];
        booth.make(item);
        say(item.line, [{ id: "bye", label: "Thanks, Rivet" }], "replicate");
      }
      if (op === "menu") menu();
      return { state, saved, rivet: RIVET.toArray(), booth: BOOTH.toArray(), pad: [CX, FLOOR, CZ], cells: cells.filter((c) => c.visible).map((c) => c.position.toArray()) };
    },
    dispose() {
      rivet.dispose();
      booth.dispose();
      saucer.dispose();
      for (const c of cells) disposeTree(c);
      disposeTree(scenery);
    },
  };
}
