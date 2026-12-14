/**
 * Odd Jobs: Gigi's kiosk on Vibe Plaza and the three little jobs she hands
 * out. All the numbers and lines are in `jobsRules.ts`.
 *
 * - Walk a dog. A dog on a lead stops at three hydrants round the plaza. A
 *   squirrel now and then sends it bolting and drags you along unless you
 *   hold E to dig your heels in, and once a walk it does its business, which
 *   you bag (or don't, and Gigi hears about it).
 * - Deliver a pizza. A box on your head, an address across town, and heat
 *   that drains once you dawdle. Hotter pizza, bigger tip. Any car will do.
 * - Drive a cab. Get in any car; somebody waves from a curb. Pull up slowly,
 *   drive them where they are going, get paid by the meter plus a tip for
 *   being quick. Fares keep coming until you clock out with Gigi.
 */
import * as THREE from "three";
import { buildCustomer, buildGigi, buildPet, type Pet } from "./npc";
import { dist2, load, save, today, type Dialog, type Prompt, type QuestCtx, type QuestHost, type QuestStep } from "./common";
import {
  ADDRESSES, CUSTOMERS, DOGS, KIOSK, PASSENGER_LINES, SNIFF_STOPS, capRoom, pickAddress, pizzaHeat, pizzaLine, pizzaPar,
  pizzaPay, taxiPar, taxiPay, walkPay, walkRoute, type JobKind,
} from "./jobsRules";

const SAVE = "city.jobs";
interface Saved {
  day: string;
  paid: number;
  walks: number;
  pizzas: number;
  fares: number;
  earned: number;
}

type WalkState = {
  kind: "walk";
  dog: number;
  route: number[];
  leg: number;
  sniff: number;
  /** A squirrel run: seconds left and where the dog is heading. */
  bolt: { left: number; dir: THREE.Vector3 } | null;
  nextBolt: number;
  /** Seconds until it squats, -1 once it has. */
  poopIn: number;
  squat: number;
  poop: THREE.Vector3 | null;
  bagged: boolean | null;
  drags: number;
};
type PizzaState = { kind: "pizza"; to: number; who: string; dist: number; started: number; par: number };
type TaxiState = {
  kind: "taxi";
  phase: "wait" | "hail" | "ride";
  from: number;
  to: number;
  who: string;
  look: number;
  dist: number;
  started: number;
  line: number;
  rides: number;
};
type State = { kind: "idle" } | WalkState | PizzaState | TaxiState;

export interface JobsQuest {
  group: THREE.Group;
  at: THREE.Vector3;
  update(ctx: QuestCtx): QuestStep | null;
  prompt(ctx: QuestCtx): Prompt | null;
  dialog(): Dialog | null;
  choose(id: string): void;
  closeDialog(): void;
  tracker(ctx: QuestCtx): { emoji: string; text: string; sub?: string; target?: THREE.Vector3 } | null;
  log(): { title: string; status: string; extra: string[] };
  dev(op?: string, arg?: string): unknown;
  dispose(): void;
}

/** A tall soft beam over wherever you are headed, seen from blocks away. */
function beam(color: number) {
  const m = new THREE.Mesh(
    new THREE.CylinderGeometry(0.6, 0.6, 40, 12, 1, true),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
  );
  m.geometry.translate(0, 20, 0);
  m.visible = false;
  return m;
}

function canvasTex(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildJobs(host: QuestHost): JobsQuest {
  const group = new THREE.Group();
  group.name = "quest.jobs";
  const at = new THREE.Vector3(KIOSK.x, 0, KIOSK.z);
  // Facing the middle of the plaza.
  const face = Math.atan2(-KIOSK.x, -KIOSK.z);

  // ---- The kiosk: a little striped booth, a sign, a job board ----------
  const kiosk = new THREE.Group();
  kiosk.position.copy(at);
  kiosk.rotation.y = face;
  group.add(kiosk);
  {
    const wood = new THREE.MeshStandardMaterial({ color: "#2a3a4a", roughness: 0.7 });
    const counterTop = new THREE.MeshStandardMaterial({ color: "#f4efe6", roughness: 0.6 });
    const awning = new THREE.MeshStandardMaterial({
      map: canvasTex(256, 64, (x) => {
        for (let i = 0; i < 8; i++) {
          x.fillStyle = i % 2 ? "#fff7ea" : "#ff8a2a";
          x.fillRect(i * 32, 0, 32, 64);
        }
      }),
      roughness: 0.8,
    });
    const counter = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.0, 0.7), wood);
    counter.position.set(0, 0.5, -0.9);
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.06, 0.8), counterTop);
    top.position.set(0, 1.03, -0.9);
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.4, 0.08), wood);
    back.position.set(0, 1.2, -1.9);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 1.4), awning);
    roof.position.set(0, 2.45, -1.2);
    roof.rotation.x = 0.18;
    for (const x of [-1.05, 1.05]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.4, 0.08), wood);
      post.position.set(x, 1.2, -0.6);
      kiosk.add(post);
    }
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, 0.55),
      new THREE.MeshStandardMaterial({
        map: canvasTex(512, 128, (x) => {
          x.fillStyle = "#14202c";
          x.fillRect(0, 0, 512, 128);
          x.fillStyle = "#ffb15a";
          x.font = "bold 64px system-ui, sans-serif";
          x.textAlign = "center";
          x.fillText("ODD JOBS", 256, 70);
          x.fillStyle = "#fff7ea";
          x.font = "28px system-ui, sans-serif";
          x.fillText("🐕 walks   🍕 pizza   🚕 cabs", 256, 112);
        }),
        emissive: "#ffffff",
        emissiveIntensity: 0.25,
        roughness: 0.6,
      }),
    );
    sign.material.emissiveMap = (sign.material as THREE.MeshStandardMaterial).map;
    sign.position.set(0, 2.85, -0.55);
    // Pizza boxes stacked on the counter, and a lead on a hook.
    const boxM = new THREE.MeshStandardMaterial({ color: "#e9d3a6", roughness: 0.9 });
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.42), boxM);
      b.position.set(-0.7, 1.09 + i * 0.065, -0.95);
      b.rotation.y = i * 0.2;
      kiosk.add(b);
    }
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.02, 6, 16), new THREE.MeshStandardMaterial({ color: "#d62828" }));
    hook.position.set(0.8, 1.6, -1.84);
    kiosk.add(counter, top, back, roof, sign, hook);
    kiosk.traverse((o) => ((o as THREE.Mesh).castShadow = true));
  }
  const gigi = buildGigi();
  gigi.group.position.set(0, 0, -1.45);
  kiosk.add(gigi.group);
  // Her own dog, asleep on a cushion beside the kiosk. Not for hire.
  const napper = buildPet("pug");
  napper.group.position.set(1.6, 0, -0.9);
  napper.group.rotation.y = -0.6;
  napper.group.scale.setScalar(0.9);
  kiosk.add(napper.group);

  // ---- The dogs ----------------------------------------------------------
  const dogs: Pet[] = DOGS.map((d) => {
    const p = buildPet("pug");
    p.group.scale.set(...d.scale);
    p.group.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (!m?.color) return;
      const hex = m.color.getHexString();
      if (hex === "d8b88a") m.color.set(d.fur);
      else if (hex === "2b231d") m.color.set(d.dark);
    });
    p.group.visible = false;
    group.add(p.group);
    return p;
  });
  const leashGeo = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 10 }, () => new THREE.Vector3()));
  const leash = new THREE.Line(leashGeo, new THREE.LineBasicMaterial({ color: "#d62828" }));
  leash.frustumCulled = false;
  leash.visible = false;
  group.add(leash);
  const hydrantM = new THREE.MeshStandardMaterial({ color: "#e63b2e", roughness: 0.5 });
  const hydrants = SNIFF_STOPS.map((s) => {
    const h = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.55, 10), hydrantM);
    body.position.y = 0.28;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), hydrantM);
    cap.position.y = 0.55;
    const nub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.36, 8), hydrantM);
    nub.rotation.z = Math.PI / 2;
    nub.position.y = 0.38;
    h.add(body, cap, nub);
    h.position.set(s.x + Math.sign(s.x || 1) * 0.5, 0, s.z + Math.sign(s.z || 1) * 0.5);
    h.traverse((o) => ((o as THREE.Mesh).castShadow = true));
    h.visible = false;
    group.add(h);
    return h;
  });
  const squirrel = new THREE.Group();
  {
    const fur = new THREE.MeshStandardMaterial({ color: "#8c7a6b", roughness: 1 });
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), fur);
    b.scale.set(1, 0.9, 1.4);
    b.position.y = 0.12;
    const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.22, 3, 8), fur);
    tail.position.set(0, 0.28, -0.14);
    tail.rotation.x = 0.5;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), fur);
    head.position.set(0, 0.2, 0.13);
    squirrel.add(b, tail, head);
  }
  squirrel.visible = false;
  group.add(squirrel);
  const poopMesh = new THREE.Group();
  {
    const m = new THREE.MeshStandardMaterial({ color: "#5a3a22", roughness: 0.6 });
    for (let i = 0; i < 3; i++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.07 - i * 0.018, 8, 6), m);
      s.position.y = 0.04 + i * 0.05;
      s.scale.y = 0.7;
      poopMesh.add(s);
    }
  }
  poopMesh.visible = false;
  group.add(poopMesh);

  // ---- Pizza and cab bits ---------------------------------------------
  const pizzaBox = new THREE.Group();
  {
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.08, 0.5),
      [
        new THREE.MeshStandardMaterial({ color: "#e9d3a6" }),
        new THREE.MeshStandardMaterial({ color: "#e9d3a6" }),
        new THREE.MeshStandardMaterial({
          map: canvasTex(128, 128, (x) => {
            x.fillStyle = "#e9d3a6";
            x.fillRect(0, 0, 128, 128);
            x.fillStyle = "#c0392b";
            x.font = "bold 30px system-ui";
            x.textAlign = "center";
            x.fillText("VIBE", 64, 56);
            x.fillText("SLICE", 64, 92);
          }),
        }),
        new THREE.MeshStandardMaterial({ color: "#e9d3a6" }),
        new THREE.MeshStandardMaterial({ color: "#e9d3a6" }),
        new THREE.MeshStandardMaterial({ color: "#e9d3a6" }),
      ],
    );
    box.castShadow = true;
    pizzaBox.add(box);
  }
  pizzaBox.visible = false;
  group.add(pizzaBox);
  const steam = new THREE.Points(
    new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(new Array(18).fill(0), 3)),
    new THREE.PointsMaterial({ color: "#ffffff", size: 0.12, transparent: true, opacity: 0.6, depthWrite: false }),
  );
  steam.frustumCulled = false;
  pizzaBox.add(steam);
  const goBeam = beam(0xffb15a);
  group.add(goBeam);
  let customer: ReturnType<typeof buildCustomer> | null = null;
  let customerUntil = 0;
  const showCustomer = (look: number, x: number, z: number, wave: boolean) => {
    hideCustomer();
    customer = buildCustomer(look);
    customer.group.position.set(x, 0, z);
    // Face the road: away from the middle of the nearest block.
    const bx = Math.round(x / 40) * 40;
    const bz = Math.round(z / 40) * 40;
    customer.group.rotation.y = Math.atan2(x - bx, z - bz);
    customer.wave(wave);
    group.add(customer.group);
    customerUntil = 0;
  };
  function hideCustomer() {
    if (!customer) return;
    group.remove(customer.group);
    customer.dispose();
    customer = null;
  }

  // ---- State -----------------------------------------------------------
  const saved = load<Saved>(SAVE, { day: today(), paid: 0, walks: 0, pizzas: 0, fares: 0, earned: 0 });
  const rollDay = () => {
    if (saved.day !== today()) {
      saved.day = today();
      saved.paid = 0;
    }
  };
  let state: State = { kind: "idle" };
  let dialog: Dialog | null = null;
  let seed = Math.floor(Math.random() * 1e6);
  const dogPos = new THREE.Vector3();
  let dogYaw = 0;
  let dogSpeed = 0;
  const sqPos = new THREE.Vector3();
  let clock = 0;
  let lastPlayer = new THREE.Vector3();

  /** Pay, minding today's ceiling. Returns what was actually paid. */
  const pay = (n: number, why: string) => {
    rollDay();
    const room = capRoom(saved.paid);
    const p = Math.min(room, Math.max(0, Math.round(n)));
    if (p > 0) {
      saved.paid += p;
      saved.earned += p;
      host.earn(p, why);
    } else host.toast("Gigi's cash box is empty for today", "Thanks all the same. Odd jobs pay again tomorrow.");
    save(SAVE, saved);
    return p;
  };

  const resetProps = () => {
    dogs.forEach((d) => (d.group.visible = false));
    hydrants.forEach((h) => (h.visible = false));
    leash.visible = false;
    squirrel.visible = false;
    poopMesh.visible = false;
    pizzaBox.visible = false;
    goBeam.visible = false;
    hideCustomer();
  };

  const startWalk = (player: THREE.Vector3) => {
    resetProps();
    const dog = (saved.walks + seed) % DOGS.length;
    const route = walkRoute(seed++);
    dogPos.set(player.x + 0.8, 0, player.z + 0.8);
    dogs[dog].group.visible = true;
    leash.visible = true;
    route.forEach((i) => (hydrants[i].visible = true));
    state = { kind: "walk", dog, route, leg: 0, sniff: 0, bolt: null, nextBolt: clock + 9 + Math.random() * 6, poopIn: -2, squat: 0, poop: null, bagged: null, drags: 0 };
    host.toast(`🐕 Walking ${DOGS[dog].name}`, `Three hydrants round the plaza, then back to Gigi. ${DOGS[dog].bark}`);
    host.sound("chime", 3);
  };

  const startPizza = (player: THREE.Vector3) => {
    resetProps();
    const to = pickAddress(player.x, player.z, seed++, 45, 140);
    const a = ADDRESSES[to];
    const dist = Math.hypot(a.x - player.x, a.z - player.z);
    const who = CUSTOMERS[seed % CUSTOMERS.length];
    state = { kind: "pizza", to, who, dist, started: clock, par: pizzaPar(dist) };
    pizzaBox.visible = true;
    goBeam.position.set(a.x, 0, a.z);
    goBeam.visible = true;
    showCustomer(seed, a.x, a.z, true);
    host.toast(`🍕 One large for ${who}`, `Outside ${a.place}. It stays hot for about ${Math.round(state.par / 2)} s. Any car will do.`);
    host.sound("chime", 3);
  };

  const startTaxi = () => {
    resetProps();
    state = { kind: "taxi", phase: "wait", from: -1, to: -1, who: "", look: 0, dist: 0, started: 0, line: 0, rides: 0 };
    host.toast("🚕 You're on shift", "Hop in any car. Somebody will wave you down. Clock out with Gigi.");
    host.sound("chime", 3);
  };

  const spawnFare = (player: THREE.Vector3) => {
    if (state.kind !== "taxi") return;
    const from = pickAddress(player.x, player.z, seed++, 35, 150);
    const to = pickAddress(ADDRESSES[from].x, ADDRESSES[from].z, seed++, 70, 200, from);
    state.from = from;
    state.to = to;
    state.who = CUSTOMERS[seed % CUSTOMERS.length];
    state.look = seed;
    state.phase = "hail";
    const a = ADDRESSES[from];
    showCustomer(state.look, a.x, a.z, true);
    goBeam.position.set(a.x, 0, a.z);
    goBeam.visible = true;
  };

  const pickup = () => {
    if (state.kind !== "taxi" || state.phase !== "hail") return;
    const a = ADDRESSES[state.from];
    const b = ADDRESSES[state.to];
    state.phase = "ride";
    state.dist = Math.hypot(a.x - b.x, a.z - b.z);
    state.started = clock;
    state.line = 0;
    hideCustomer();
    goBeam.position.set(b.x, 0, b.z);
    host.toast(`🚕 ${state.who} hops in`, `"${b.place}, please." The meter's running.`);
    host.sound("go");
  };

  const dropoff = () => {
    if (state.kind !== "taxi" || state.phase !== "ride") return;
    const b = ADDRESSES[state.to];
    const p = taxiPay(state.dist, clock - state.started);
    const got = pay(p.base + p.tip, p.tip >= 8 ? `Fare to ${b.place}, and a big tip` : p.tip ? `Fare to ${b.place}, plus tip` : `Fare to ${b.place}`);
    void got;
    saved.fares++;
    save(SAVE, saved);
    showCustomer(state.look, b.x, b.z, false);
    customerUntil = clock + 4;
    host.sound("coin");
    state.rides++;
    state.phase = "wait";
    goBeam.visible = false;
  };

  const deliver = () => {
    if (state.kind !== "pizza") return;
    const heat = pizzaHeat(clock - state.started, state.par);
    const p = pizzaPay(state.dist, heat);
    host.toast("🍕 Delivered", pizzaLine(heat, state.who));
    pay(p.base + p.tip, p.tip ? `Pizza run, plus ${p.tip} tip` : "Pizza run");
    saved.pizzas++;
    save(SAVE, saved);
    host.sound("fanfare");
    pizzaBox.visible = false;
    goBeam.visible = false;
    customer?.wave(false);
    customerUntil = clock + 4;
    state = { kind: "idle" };
  };

  const finishWalk = () => {
    if (state.kind !== "walk") return;
    const d = DOGS[state.dog];
    const p = walkPay(state.bagged);
    const msg =
      state.bagged === false
        ? `Gigi: "Somebody saw ${d.name}'s little gift on the sidewalk. No tip today."`
        : state.drags >= 2
          ? `Gigi: "Looks like ${d.name} walked you. Happens to the best of us."`
          : `Gigi: "${d.name} looks thrilled. Come back any time."`;
    host.toast(`🐕 ${d.name} is home`, msg);
    pay(p.base + p.tip, p.tip ? "Dog walk, plus tip" : "Dog walk");
    saved.walks++;
    save(SAVE, saved);
    host.sound("fanfare");
    resetProps();
    state = { kind: "idle" };
  };

  const quit = () => {
    resetProps();
    state = { kind: "idle" };
  };

  const openDialog = () => {
    rollDay();
    const left = capRoom(saved.paid);
    if (state.kind === "idle") {
      dialog = {
        speaker: "Gigi, Odd Jobs",
        emoji: "📋",
        text:
          left > 0
            ? `Need a few coins? I've got dogs that need walking, pizzas that need running and cabs that need drivers. I pay on the spot.`
            : `I'd love to, but today's cash box is empty. Do one for fun if you like, I'll pay again tomorrow.`,
        options: [
          { id: "walk", label: "🐕 Walk a dog (about 30 coins)" },
          { id: "pizza", label: "🍕 Deliver a pizza (10 to 35)" },
          { id: "taxi", label: "🚕 Drive a cab (fares and tips)" },
          { id: "later", label: "Not right now" },
        ],
      };
    } else {
      const what = state.kind === "walk" ? `How's ${DOGS[state.dog].name} doing?` : state.kind === "pizza" ? `That pizza's not getting any warmer!` : `How's the cab life? ${state.rides} ${state.rides === 1 ? "fare" : "fares"} so far.`;
      dialog = {
        speaker: "Gigi, Odd Jobs",
        emoji: "📋",
        text: what,
        options: [
          { id: "bye", label: "Back to it" },
          { id: "quit", label: state.kind === "taxi" ? "Clock out" : "I quit this one" },
        ],
      };
    }
  };

  let playerRef = new THREE.Vector3();
  const hand = new THREE.Vector3();
  const pts = Array.from({ length: 10 }, () => new THREE.Vector3());

  return {
    group,
    at,
    update(ctx) {
      clock = ctx.t;
      playerRef = ctx.player;
      gigi.animate(ctx.t, ctx.dt);
      gigi.marker.visible = state.kind === "idle";
      napper.animate(ctx.t, 0);
      customer?.animate(ctx.t, ctx.dt);
      if (customer && customerUntil && clock > customerUntil) hideCustomer();
      if (dialog && dist2(ctx.player.x, ctx.player.z, at.x, at.z) > 7) dialog = null;
      const teleported = lastPlayer.distanceTo(ctx.player) > 30;
      lastPlayer.copy(ctx.player);
      let step: QuestStep | null = null;

      if (state.kind === "walk") {
        const st = state;
        const dog = dogs[st.dog];
        const stop = SNIFF_STOPS[st.route[Math.min(st.leg, st.route.length - 1)]];
        const home = st.leg >= st.route.length;
        const goal = home ? new THREE.Vector3(at.x, 0, at.z + 1) : new THREE.Vector3(stop.x, 0, stop.z);
        if (teleported) dogPos.set(ctx.player.x + 0.8, 0, ctx.player.z);
        let target: THREE.Vector3;
        let speedCap = 6.5;
        if (st.squat > 0) {
          st.squat -= ctx.dt;
          target = dogPos.clone();
          if (st.squat <= 0 && !st.poop) {
            st.poop = dogPos.clone();
            poopMesh.position.copy(st.poop);
            poopMesh.visible = true;
            host.toast(`💩 ${DOGS[st.dog].name} did a little business`, "Bag it with E before you walk off.");
          }
        } else if (st.bolt) {
          st.bolt.left -= ctx.dt;
          target = dogPos.clone().addScaledVector(st.bolt.dir, 3);
          speedCap = 7.5;
          sqPos.addScaledVector(st.bolt.dir, ctx.dt * 9);
          squirrel.position.copy(sqPos);
          squirrel.rotation.y = Math.atan2(st.bolt.dir.x, st.bolt.dir.z);
          if (st.bolt.left <= 0) {
            st.bolt = null;
            squirrel.visible = false;
            st.nextBolt = clock + 14 + Math.random() * 8;
          }
        } else if (st.sniff > 0) {
          st.sniff -= ctx.dt;
          target = dogPos.clone();
          if (st.sniff <= 0) {
            st.leg++;
            host.sound("chime", 6);
            if (st.leg === 1) st.poopIn = 5 + Math.random() * 8;
            if (st.leg >= st.route.length) host.toast(`🐕 ${DOGS[st.dog].name} is done sniffing`, "Walk back to Gigi's kiosk.");
          }
        } else {
          // Out ahead on the lead, toward wherever we are going.
          const toGoal = new THREE.Vector3(goal.x - ctx.player.x, 0, goal.z - ctx.player.z);
          const dg = toGoal.length();
          toGoal.multiplyScalar(dg > 0.01 ? Math.min(2.3, dg) / dg : 0);
          target = new THREE.Vector3(ctx.player.x, 0, ctx.player.z).add(toGoal);
          // Sniff when it reaches the hydrant.
          if (!home && dist2(dogPos.x, dogPos.z, stop.x, stop.z) < 1.8) {
            st.sniff = 2.2;
          }
          if (home && dist2(ctx.player.x, ctx.player.z, at.x, at.z) < 4) finishWalk();
          if (st.poopIn > 0) {
            st.poopIn -= ctx.dt;
            if (st.poopIn <= 0) {
              st.squat = 2;
              st.poopIn = -1;
            }
          }
          if (!home && clock > st.nextBolt && !ctx.vehicle) {
            // Squirrels live in the plaza: the dog bolts inward, not into the traffic.
            const a = Math.atan2(-dogPos.x, -dogPos.z) + (Math.random() - 0.5) * 2.4;
            const dir = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
            st.bolt = { left: 1.6, dir };
            sqPos.copy(dogPos).addScaledVector(dir, 3);
            squirrel.visible = true;
            host.sound("meow");
          }
        }
        if (state.kind !== "walk") return null; // finished above
        // Move the dog.
        const to = new THREE.Vector3(target.x - dogPos.x, 0, target.z - dogPos.z);
        const len = to.length();
        if (len > 30) dogPos.set(target.x, 0, target.z);
        dogSpeed = len > 0.25 ? Math.min(speedCap, len * 3.5) : 0;
        if (dogSpeed > 0) {
          dogPos.addScaledVector(to.normalize(), Math.min(len, dogSpeed * ctx.dt));
          dogYaw = Math.atan2(to.x, to.z);
        }
        dogPos.y += (Math.max(0, ctx.player.y) - dogPos.y) * Math.min(1, ctx.dt * 5);
        dog.group.position.copy(dogPos);
        dog.group.rotation.y = dogYaw;
        // A squat is a little crouch; a sniff is the nose to the ground.
        dog.group.rotation.x = st.squat > 0 ? -0.35 : st.sniff > 0 ? 0.25 : 0;
        dog.animate(ctx.t, dogSpeed);
        // The lead: taut and straight when it pulls, a sag when it doesn't.
        const lead = dist2(dogPos.x, dogPos.z, ctx.player.x, ctx.player.z);
        if (st.bolt && lead > 3.2 && !ctx.vehicle) {
          // Dragged along. Holding E digs your heels in.
          const pull = ctx.input.hold ? 1.4 : 6.2;
          const dir = new THREE.Vector3(dogPos.x - ctx.player.x, 0, dogPos.z - ctx.player.z).normalize();
          step = { kick: new THREE.Vector3(dir.x * pull, 0, dir.z * pull), face: Math.atan2(dir.x, dir.z) };
          if (!ctx.input.hold && st.bolt.left > 1.5) st.drags++;
        }
        hand.set(ctx.player.x, ctx.player.y + 0.95, ctx.player.z);
        const neck = dogPos.clone().add(new THREE.Vector3(Math.sin(dogYaw) * 0.25 * DOGS[st.dog].scale[2], 0.42 * DOGS[st.dog].scale[1], Math.cos(dogYaw) * 0.25 * DOGS[st.dog].scale[2]));
        const sag = Math.max(0, 3.2 - lead) * 0.25;
        for (let i = 0; i < pts.length; i++) {
          const k = i / (pts.length - 1);
          pts[i].lerpVectors(hand, neck, k);
          pts[i].y -= Math.sin(k * Math.PI) * sag;
        }
        leashGeo.setFromPoints(pts);
        // Walking off without the bag.
        if (st.poop && st.bagged === null && dist2(ctx.player.x, ctx.player.z, st.poop.x, st.poop.z) > 14) {
          st.bagged = false;
          host.toast("🙈 You left it there", "Somebody's going to step in that.");
        }
      } else if (state.kind === "pizza") {
        const a = ADDRESSES[state.to];
        pizzaBox.visible = !ctx.vehicle;
        pizzaBox.position.set(ctx.player.x, ctx.player.y + 1.98, ctx.player.z);
        pizzaBox.rotation.y = ctx.camYaw;
        // A wisp of steam while it is still hot.
        const heat = pizzaHeat(clock - state.started, state.par);
        const arr = steam.geometry.getAttribute("position") as THREE.BufferAttribute;
        for (let i = 0; i < 6; i++) {
          const ph = (ctx.t * 0.6 + i / 6) % 1;
          arr.setXYZ(i, Math.sin(i * 2.1 + ctx.t) * 0.12, 0.05 + ph * 0.5, Math.cos(i * 1.7) * 0.12);
        }
        arr.needsUpdate = true;
        (steam.material as THREE.PointsMaterial).opacity = 0.6 * heat;
        const d = dist2(ctx.player.x, ctx.player.z, a.x, a.z);
        if (d < (ctx.vehicle ? 7 : 3.2)) deliver();
      } else if (state.kind === "taxi") {
        if (state.phase === "wait" && ctx.vehicle && !customerUntil) spawnFare(ctx.player);
        if (state.phase === "wait" && customerUntil && clock > customerUntil && ctx.vehicle) {
          customerUntil = 0;
          spawnFare(ctx.player);
        }
        const v = ctx.vehicle;
        if (state.phase === "hail" && v) {
          const a = ADDRESSES[state.from];
          if (dist2(v.x, v.z, a.x, a.z) < 9 && Math.abs(v.speed) < 5) pickup();
        } else if (state.phase === "ride" && v) {
          const b = ADDRESSES[state.to];
          if (dist2(v.x, v.z, b.x, b.z) < 9 && Math.abs(v.speed) < 5) dropoff();
          state.line = Math.floor((clock - state.started) / 7) % PASSENGER_LINES.length;
        }
      }
      return step;
    },
    prompt(ctx) {
      if (state.kind === "walk" && state.poop && state.bagged === null && !ctx.vehicle) {
        const d = dist2(ctx.player.x, ctx.player.z, state.poop.x, state.poop.z);
        if (d < 2.2) {
          return {
            emoji: "🛍️",
            label: "Bag it",
            dist: 0,
            act: () => {
              if (state.kind !== "walk") return;
              state.bagged = true;
              poopMesh.visible = false;
              host.toast("🛍️ Bagged", "A model citizen. Gigi will hear about this too.");
              host.sound("chime", 7);
            },
          };
        }
      }
      if (ctx.vehicle) return null;
      const d = dist2(ctx.player.x, ctx.player.z, at.x, at.z);
      if (d < 3.4 && !dialog && Math.abs(ctx.player.y) < 2) {
        return { emoji: "📋", label: "Talk to Gigi (Odd Jobs)", dist: d, act: openDialog };
      }
      return null;
    },
    dialog: () => dialog,
    choose(id) {
      dialog = null;
      if (id === "walk") startWalk(playerRef);
      else if (id === "pizza") startPizza(playerRef);
      else if (id === "taxi") startTaxi();
      else if (id === "quit") quit();
    },
    closeDialog() {
      dialog = null;
    },
    tracker(ctx) {
      if (state.kind === "walk") {
        const name = DOGS[state.dog].name;
        if (state.bolt) return { emoji: "🐿️", text: `SQUIRREL! ${name} is off`, sub: "Hold E (or the action button) to dig your heels in" };
        if (state.squat > 0) return { emoji: "🐕", text: `${name} needs a moment`, sub: "Look away politely" };
        if (state.poop && state.bagged === null) return { emoji: "🛍️", text: "Bag it", sub: "Walk over and press E", target: state.poop };
        if (state.leg >= state.route.length) return { emoji: "📋", text: `Bring ${name} back to Gigi`, sub: `${Math.round(dist2(ctx.player.x, ctx.player.z, at.x, at.z))} m`, target: at };
        const s = SNIFF_STOPS[state.route[state.leg]];
        return { emoji: "🐕", text: `Walk ${name}: hydrant ${state.leg + 1} of 3`, sub: state.sniff > 0 ? "Sniff sniff sniff..." : `At ${s.name} of the plaza`, target: new THREE.Vector3(s.x, 0, s.z) };
      }
      if (state.kind === "pizza") {
        const a = ADDRESSES[state.to];
        const heat = Math.round(pizzaHeat(clock - state.started, state.par) * 100);
        const d = Math.round(dist2(ctx.player.x, ctx.player.z, a.x, a.z));
        return { emoji: "🍕", text: `Pizza for ${state.who}: ${heat > 0 ? `🔥 ${heat}%` : "🥶 cold"}`, sub: `Outside ${a.place}, ${d} m`, target: new THREE.Vector3(a.x, 0, a.z) };
      }
      if (state.kind === "taxi") {
        if (!ctx.vehicle && state.phase !== "ride") return { emoji: "🚕", text: "On shift: get in any car", sub: state.rides ? `${state.rides} fares so far. Clock out with Gigi.` : "Fares only wave at cars" };
        if (state.phase === "wait") return { emoji: "🚕", text: "Waiting for a fare...", sub: "Keep driving" };
        if (state.phase === "hail") {
          const a = ADDRESSES[state.from];
          return { emoji: "🙋", text: `${state.who} is waving outside ${a.place}`, sub: `${Math.round(dist2(ctx.player.x, ctx.player.z, a.x, a.z))} m. Pull up slowly.`, target: new THREE.Vector3(a.x, 0, a.z) };
        }
        const b = ADDRESSES[state.to];
        const left = Math.round(dist2(ctx.player.x, ctx.player.z, b.x, b.z));
        const fare = taxiPay(state.dist, clock - state.started);
        if (!ctx.vehicle) return { emoji: "🚕", text: `${state.who} is waiting in the car`, sub: "Get back in and drive", target: new THREE.Vector3(b.x, 0, b.z) };
        const late = clock - state.started > taxiPar(state.dist);
        return { emoji: "🚕", text: `To ${b.place}, ${left} m · meter ${fare.base + fare.tip}`, sub: `${state.who}: "${PASSENGER_LINES[state.line]}"${late ? " (tip shrinking)" : ""}`, target: new THREE.Vector3(b.x, 0, b.z) };
      }
      return null;
    },
    log() {
      rollDay();
      const status =
        state.kind === "walk"
          ? `Walking ${DOGS[state.dog].name}`
          : state.kind === "pizza"
            ? `Delivering a pizza to ${state.who}`
            : state.kind === "taxi"
              ? `Driving a cab, ${state.rides} ${state.rides === 1 ? "fare" : "fares"} this shift`
              : `${saved.walks} walks, ${saved.pizzas} pizzas, ${saved.fares} fares`;
      return {
        title: "📋 Odd Jobs with Gigi",
        status,
        extra: [`Today: ${saved.paid} of ${capRoom(0)} coins`, `All time: ${saved.earned} coins`],
      };
    },
    dev(op, arg) {
      const p = playerRef;
      if (op === "start" && (arg === "walk" || arg === "pizza" || arg === "taxi")) {
        ({ walk: () => startWalk(p), pizza: () => startPizza(p), taxi: () => startTaxi() } as Record<JobKind, () => void>)[arg]();
      } else if (op === "sniff" && state.kind === "walk") {
        // As if the dog just reached the next hydrant (a script cannot walk it there).
        const s = SNIFF_STOPS[state.route[Math.min(state.leg, 2)]];
        dogPos.set(s.x, 0, s.z);
        state.bolt = null;
        state.squat = 0;
        state.sniff = 0.3;
      } else if (op === "bolt" && state.kind === "walk") state.nextBolt = 0;
      else if (op === "poop" && state.kind === "walk") state.poopIn = 0.01;
      else if (op === "fare" && state.kind === "taxi") spawnFare(p);
      else if (op === "pickup") pickup();
      else if (op === "dropoff") dropoff();
      else if (op === "quit") quit();
      const s = state as State;
      return {
        state: s.kind,
        detail: s,
        dog: dogPos.toArray(),
        saved,
        target:
          s.kind === "pizza"
            ? ADDRESSES[s.to]
            : s.kind === "taxi" && s.phase !== "wait"
              ? ADDRESSES[s.phase === "hail" ? s.from : s.to]
              : null,
      };
    },
    dispose() {
      hideCustomer();
      gigi.dispose();
      napper.dispose();
      dogs.forEach((d) => d.dispose());
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh || (o as THREE.Line).isLine || (o as THREE.Points).isPoints) {
          m.geometry?.dispose();
          const mt = m.material as THREE.Material | THREE.Material[];
          (Array.isArray(mt) ? mt : [mt]).forEach((x) => {
            (x as THREE.MeshStandardMaterial)?.map?.dispose();
            x?.dispose?.();
          });
        }
      });
    },
  };
}
