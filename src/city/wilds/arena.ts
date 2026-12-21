/**
 * The Colosseum's games: watch, or join (Kai, Dec 20 2026). The rules are
 * `arenaRules.ts`; this draws the gladiators, runs a bout, and runs the
 * watching: a seat in the stands where the chariots race (an exhibition with
 * four computer drivers) and then two gladiators fight, round and round
 * until you leave.
 *
 * Join a fight at the weapons racks by the east gate: the sword rack gives
 * you a sword and shield against a spear, the spear rack the other way round.
 * Your city body is hidden while you fight (you are the gold gladiator).
 */
import * as THREE from "three";
import { COL, FLOOR_Y, ARENA } from "./colosseumLayout";
import {
  BOUT_PAY,
  RING,
  WEAPONS,
  botInput,
  newFighter,
  stepBout,
  type Fighter,
  type FighterInput,
  type Weapon,
} from "./arenaRules";

export interface ArenaUi {
  mode: "duel" | "watch";
  event: "gladiators" | "chariots";
  phase: "intro" | "fight" | "done";
  t: number;
  /** [you or the gold side, the other]. */
  side: { name: string; weapon: Weapon; hp: number }[];
  /** 0 the gold side won, 1 the other, null still fighting. */
  winner: 0 | 1 | null;
  /** A short call for the HUD ("Blocked!", "Hit!"). */
  call: string | null;
}

export interface ArenaHost {
  root: THREE.Group;
  mat: <T extends THREE.Material>(m: T) => T;
  geo: <T extends THREE.BufferGeometry>(g: T) => T;
  toast(title: string, description?: string): void;
  sound(kind: "chime" | "fanfare" | "coin" | "rumble" | "whoosh"): void;
  pay(n: number, why: string): void;
  /** The chariots: start an exhibition, is anything running, where the leader is, who won. */
  chariots: {
    idle(): boolean;
    exhibition(): void;
    stop(): void;
    leader(): { x: number; z: number } | null;
    done(): boolean;
  };
}

export const RACKS: { weapon: Weapon; x: number; z: number }[] = [
  { weapon: "sword", x: 27, z: -4.2 },
  { weapon: "spear", x: 27, z: 4.2 },
];

const NAMES = ["Maximus Vibus", "Spartacat", "Crixus the Loud", "Brutus Minimus", "Flamma", "Verus", "Priscus", "Tetraites"];

// ---- A tiny clang, its own context (made on the first hit, after a key press) ----------------------
let actx: AudioContext | null = null;
function clang(blocked: boolean, vol = 1) {
  try {
    actx = actx ?? new AudioContext();
    const ac = actx;
    if (ac.state === "suspended") void ac.resume();
    const t0 = ac.currentTime;
    const out = ac.createGain();
    out.gain.setValueAtTime(0.0001, t0);
    out.gain.exponentialRampToValueAtTime(0.25 * vol, t0 + 0.005);
    out.gain.exponentialRampToValueAtTime(0.0001, t0 + (blocked ? 0.5 : 0.18));
    out.connect(ac.destination);
    const n = ac.createBufferSource();
    const buf = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.12), ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    n.buffer = buf;
    const bp = ac.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = blocked ? 2400 : 700;
    bp.Q.value = blocked ? 6 : 1.2;
    n.connect(bp).connect(out);
    n.start(t0);
    if (blocked) {
      for (const f of [1870, 2710, 3960]) {
        const o = ac.createOscillator();
        o.frequency.value = f;
        const g = ac.createGain();
        g.gain.value = 0.08;
        o.connect(g).connect(out);
        o.start(t0);
        o.stop(t0 + 0.5);
      }
    }
  } catch {
    /* no sound */
  }
}

/** A gladiator: body, head, helmet and crest, and an arm that holds the weapon (and a shield). */
function buildGladiator(host: ArenaHost, tunic: number, crest: number) {
  const { mat, geo } = host;
  const g = new THREE.Group();
  const skin = mat(new THREE.MeshStandardMaterial({ color: 0xc89a74, roughness: 0.7 }));
  const cloth = mat(new THREE.MeshStandardMaterial({ color: tunic, roughness: 0.8 }));
  const bronze = mat(new THREE.MeshStandardMaterial({ color: 0xc08a3a, roughness: 0.35, metalness: 0.7 }));
  const steel = mat(new THREE.MeshStandardMaterial({ color: 0xd8dde2, roughness: 0.25, metalness: 0.85 }));
  const wood = mat(new THREE.MeshStandardMaterial({ color: 0x6a4a2a, roughness: 0.8 }));
  const plume = mat(new THREE.MeshStandardMaterial({ color: crest, roughness: 0.9 }));
  const body = new THREE.Group();
  g.add(body);
  const torso = new THREE.Mesh(geo(new THREE.CapsuleGeometry(0.27, 0.6, 4, 10)), cloth);
  torso.position.y = 1.15;
  body.add(torso);
  const belt = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.3, 0.3, 0.1, 12)), bronze);
  belt.position.y = 0.98;
  body.add(belt);
  const legs: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(geo(new THREE.CapsuleGeometry(0.1, 0.55, 3, 8)), skin);
    leg.geometry.translate(0, -0.37, 0);
    leg.position.set(s * 0.13, 0.82, 0);
    body.add(leg);
    legs.push(leg);
  }
  const head = new THREE.Mesh(geo(new THREE.SphereGeometry(0.19, 12, 10)), skin);
  head.position.y = 1.78;
  body.add(head);
  const helm = new THREE.Mesh(geo(new THREE.SphereGeometry(0.215, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62)), bronze);
  helm.position.y = 1.8;
  body.add(helm);
  const crestM = new THREE.Mesh(geo(new THREE.BoxGeometry(0.06, 0.2, 0.46)), plume);
  crestM.position.set(0, 2.05, -0.02);
  body.add(crestM);
  // The weapon arm pivots at the right shoulder.
  const arm = new THREE.Group();
  arm.position.set(-0.33, 1.42, 0);
  body.add(arm);
  const upper = new THREE.Mesh(geo(new THREE.CapsuleGeometry(0.075, 0.5, 3, 8)), skin);
  upper.geometry.translate(0, -0.3, 0);
  arm.add(upper);
  const hand = new THREE.Group();
  hand.position.set(0, -0.6, 0.05);
  arm.add(hand);
  const sword = new THREE.Group();
  {
    const blade = new THREE.Mesh(geo(new THREE.BoxGeometry(0.06, 0.02, 0.85)), steel);
    blade.position.z = 0.52;
    const guard = new THREE.Mesh(geo(new THREE.BoxGeometry(0.22, 0.04, 0.05)), bronze);
    guard.position.z = 0.08;
    sword.add(blade, guard);
  }
  const spear = new THREE.Group();
  {
    const shaft = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.025, 0.025, 2.4, 6).rotateX(Math.PI / 2)), wood);
    shaft.position.z = 0.55;
    const tip = new THREE.Mesh(geo(new THREE.ConeGeometry(0.06, 0.28, 8).rotateX(Math.PI / 2)), steel);
    tip.position.z = 1.88;
    spear.add(shaft, tip);
  }
  hand.add(sword, spear);
  // The shield on the left arm.
  const shieldArm = new THREE.Group();
  shieldArm.position.set(0.36, 1.32, 0.1);
  body.add(shieldArm);
  const shield = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 20).rotateX(Math.PI / 2)), mat(new THREE.MeshStandardMaterial({ color: tunic, roughness: 0.6, metalness: 0.2 })));
  const boss = new THREE.Mesh(geo(new THREE.SphereGeometry(0.1, 10, 8)), bronze);
  boss.position.z = 0.05;
  shield.add(boss);
  shieldArm.add(shield);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  g.visible = false;
  host.root.add(g);

  const set = (f: Fighter) => {
    g.visible = true;
    sword.visible = f.weapon === "sword";
    spear.visible = f.weapon === "spear";
    shieldArm.visible = WEAPONS[f.weapon].shield;
    g.position.set(f.x, FLOOR_Y, f.z);
    g.rotation.y = f.yaw;
    const w = WEAPONS[f.weapon];
    const step = Math.sin(f.stride * 3.2);
    legs[0].rotation.x = step * 0.6;
    legs[1].rotation.x = -step * 0.6;
    body.position.y = Math.abs(step) * 0.04;
    // The arm: held forward, drawn back in the windup, thrust or swung in the strike.
    let pitch = -1.25; // forearm level, pointing ahead
    let yaw = 0;
    let reach = 0;
    if (f.act === "windup") {
      const k = Math.min(1, f.at / w.windup);
      if (f.weapon === "spear") reach = -0.35 * k;
      else { pitch = -1.25 - 1.0 * k; yaw = 0.9 * k; }
    } else if (f.act === "strike") {
      const k = Math.min(1, f.at / w.strike);
      if (f.weapon === "spear") reach = -0.35 + 0.9 * k;
      else { pitch = -2.25 + 1.1 * k; yaw = 0.9 - 1.8 * k; }
    } else if (f.act === "recover") {
      const k = Math.min(1, f.at / w.recover);
      if (f.weapon === "spear") reach = 0.55 * (1 - k);
      else { pitch = -1.15 - 0.1 * k; yaw = -0.9 * (1 - k); }
    }
    arm.rotation.set(pitch, yaw, 0, "YXZ");
    arm.position.z = reach;
    // Undo the arm's pitch so the weapon points ahead (a sword's tip a little up).
    hand.rotation.set(-pitch - (f.weapon === "sword" ? 0.35 : 0), 0, 0);
    shieldArm.rotation.y = f.blocking ? -0.6 : 0;
    shieldArm.position.set(f.blocking ? 0.12 : 0.36, f.blocking ? 1.4 : 1.32, f.blocking ? 0.42 : 0.1);
    // Down and out.
    if (f.hp <= 0) {
      body.rotation.x = Math.min(Math.PI / 2, body.rotation.x + 0.08);
      body.position.y = 0.15;
    } else body.rotation.x = f.stagger > 0 ? -0.2 : 0;
  };
  const hide = () => { g.visible = false; body.rotation.x = 0; };
  return { set, hide };
}

export function buildArena(host: ArenaHost) {
  const { root, mat, geo } = host;
  // ---- The weapon racks by the east gate ------------------------------------------------------------
  {
    const wood = mat(new THREE.MeshStandardMaterial({ color: 0x5b3d22, roughness: 0.85 }));
    const steel = mat(new THREE.MeshStandardMaterial({ color: 0xd0d5da, roughness: 0.3, metalness: 0.8 }));
    for (const r of RACKS) {
      const g = new THREE.Group();
      g.position.set(r.x, FLOOR_Y, r.z);
      g.rotation.y = -Math.PI / 2;
      for (const s of [-0.9, 0.9]) {
        const post = new THREE.Mesh(geo(new THREE.BoxGeometry(0.12, 1.5, 0.12)), wood);
        post.position.set(s, 0.75, 0);
        g.add(post);
      }
      const bar = new THREE.Mesh(geo(new THREE.BoxGeometry(2, 0.1, 0.1)), wood);
      bar.position.y = 1.35;
      g.add(bar);
      for (let i = 0; i < 4; i++) {
        const x = -0.6 + i * 0.4;
        if (r.weapon === "spear") {
          const sp = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.025, 0.025, 2.4, 6)), wood);
          sp.position.set(x, 1.2, 0.08);
          sp.rotation.z = 0.08;
          const tip = new THREE.Mesh(geo(new THREE.ConeGeometry(0.06, 0.28, 8)), steel);
          tip.position.set(x + 0.1, 2.5, 0.08);
          g.add(sp, tip);
        } else {
          const bl = new THREE.Mesh(geo(new THREE.BoxGeometry(0.06, 0.85, 0.02)), steel);
          bl.position.set(x, 0.9, 0.08);
          g.add(bl);
          const sh = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.4, 0.4, 0.05, 18).rotateX(Math.PI / 2)), mat(new THREE.MeshStandardMaterial({ color: [0xc0392b, 0x2e6fbf, 0x2f9a55, 0xe2b23a][i], roughness: 0.6 })));
          sh.position.set(x, 0.45, -0.12);
          if (i % 2) g.add(sh);
        }
      }
      g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
      root.add(g);
    }
  }
  const gold = buildGladiator(host, 0xe2b23a, 0xc0392b);
  const rival = buildGladiator(host, 0x8a2a2a, 0x2a2a2a);

  let mode: "idle" | "duel" | "watch" = "idle";
  let event: "gladiators" | "chariots" = "chariots";
  let phase: "intro" | "fight" | "done" = "intro";
  let t = 0;
  let doneT = 0;
  let a: Fighter = newFighter("sword", -1);
  let b: Fighter = newFighter("spear", 1);
  let names = ["You", NAMES[0]];
  let winner: 0 | 1 | null = null;
  let call: { s: string; at: number } | null = null;
  let seeds = [0.3, 1.7];
  const frozen = new THREE.Vector3();
  const carry = new THREE.Vector3();
  const camEye = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  let camInit = false;
  let orbit = 0;
  const keys = { f: false, bk: false, l: false, r: false, atk: false, blk: false };
  const touch = { fwd: 0, side: 0, atk: false, blk: false };

  const onKey = (down: boolean) => (e: KeyboardEvent) => {
    if (mode !== "duel") {
      if (mode === "watch" && down && e.code === "Escape") { leave(); }
      return;
    }
    const c = e.code;
    if (c === "KeyW" || c === "ArrowUp") keys.f = down;
    else if (c === "KeyS" || c === "ArrowDown") keys.bk = down;
    else if (c === "KeyA" || c === "ArrowLeft") keys.l = down;
    else if (c === "KeyD" || c === "ArrowRight") keys.r = down;
    else if (c === "Space" || c === "KeyJ" || c === "KeyF") { if (down && !e.repeat) keys.atk = true; }
    else if (c === "ShiftLeft" || c === "ShiftRight" || c === "KeyK") keys.blk = down;
    else if (c === "Escape" && down) { leave(); return; }
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const kd = onKey(true);
  const ku = onKey(false);
  if (typeof document !== "undefined") {
    document.addEventListener("keydown", kd, true);
    document.addEventListener("keyup", ku, true);
  }

  const newBout = (you: Weapon | null) => {
    const wa: Weapon = you ?? (Math.random() < 0.5 ? "sword" : "spear");
    const wb: Weapon = you ? (you === "sword" ? "spear" : "sword") : Math.random() < 0.5 ? "sword" : "spear";
    a = newFighter(wa, -1);
    b = newFighter(wb, 1);
    const pick = () => NAMES[Math.floor(Math.random() * NAMES.length)];
    let n1 = pick();
    let n2 = pick();
    while (n2 === n1) n2 = pick();
    names = [you ? "You" : n1, n2];
    seeds = [Math.random() * 6, Math.random() * 6];
    phase = "intro";
    t = 2.5;
    winner = null;
    call = null;
    keys.f = keys.bk = keys.l = keys.r = keys.atk = keys.blk = false;
    touch.fwd = touch.side = 0;
    touch.atk = touch.blk = false;
    camInit = false;
    host.sound("chime");
  };

  const leave = () => {
    if (mode === "idle") return;
    if (mode === "watch" && event === "chariots") host.chariots.stop();
    mode = "idle";
    gold.hide();
    rival.hide();
    camInit = false;
  };

  const stepFight = (dt: number) => {
    if (phase === "intro") {
      t -= dt;
      if (t <= 0) {
        phase = "fight";
        t = 0;
        host.sound("whoosh");
      }
      return;
    }
    if (phase === "done") {
      doneT += dt;
      return;
    }
    t += dt;
    const ia: FighterInput = mode === "duel"
      ? {
          fwd: Math.max(-1, Math.min(1, (keys.f ? 1 : 0) - (keys.bk ? 1 : 0) + touch.fwd)),
          side: Math.max(-1, Math.min(1, (keys.l ? 1 : 0) - (keys.r ? 1 : 0) + touch.side)),
          attack: keys.atk || touch.atk,
          block: keys.blk || touch.blk,
        }
      : botInput(a, b, t, 0.7, seeds[0]);
    keys.atk = false;
    touch.atk = false;
    const ib = botInput(b, a, t, mode === "duel" ? 0.55 : 0.7, seeds[1]);
    for (const h of stepBout(a, b, ia, ib, dt)) {
      clang(h.blocked, mode === "duel" ? 1 : 0.6);
      const youHit = mode === "duel" && h.by === 0;
      const youGotHit = mode === "duel" && h.by === 1;
      call = { s: h.blocked ? (youGotHit ? "Blocked!" : youHit ? "They blocked it" : "Blocked!") : youHit ? `Hit! -${h.dmg}` : youGotHit ? `Ouch! -${h.dmg}` : `Hit! -${h.dmg}`, at: performance.now() };
    }
    if (a.hp <= 0 || b.hp <= 0) {
      winner = a.hp > 0 ? 0 : 1;
      phase = "done";
      doneT = 0;
      if (mode === "duel") {
        if (winner === 0) {
          host.sound("fanfare");
          host.toast("🏛️ The crowd roars your name!", `You beat ${names[1]} with the ${a.weapon}.`);
          host.pay(BOUT_PAY.win, "Won a gladiator bout");
        } else {
          host.sound("rumble");
          host.toast("👍 The Emperor spares you", `${names[1]} wins this one. Try the ${a.weapon === "sword" ? "spear" : "sword"} next time.`);
          host.pay(BOUT_PAY.lose, "Fought in the Colosseum");
        }
      } else host.sound("fanfare");
    }
  };

  const api = {
    /** Advance; returns where your body is held, or null. */
    update(dt: number, player: THREE.Vector3): THREE.Vector3 | null {
      const d = Math.min(dt, 0.1);
      if (mode === "idle") return null;
      if (mode === "watch" && event === "chariots") {
        if (host.chariots.done() || host.chariots.idle()) {
          // Next: the gladiators.
          event = "gladiators";
          newBout(null);
        }
      } else {
        let left = d;
        while (left > 1e-4) {
          const h = Math.min(left, 1 / 60);
          left -= h;
          stepFight(h);
        }
        gold.set(a);
        rival.set(b);
        if (phase === "done" && doneT > 5) {
          if (mode === "duel") leave();
          else {
            gold.hide();
            rival.hide();
            event = "chariots";
            host.chariots.exhibition();
          }
        }
      }
      if (mode === "duel") return carry.set(COL.x + a.x, FLOOR_Y, COL.z + a.z);
      void player;
      return frozen;
    },
    /** The E prompt. */
    spot(p: THREE.Vector3, chariotsIdle: boolean) {
      if (mode !== "idle") {
        return { key: "arena-leave", emoji: "🚪", verb: "Leave", name: mode === "duel" ? "the fight" : "your seat", run: () => { leave(); return null; } };
      }
      if (!chariotsIdle) return null;
      const lx = p.x - COL.x;
      const lz = p.z - COL.z;
      for (const r of RACKS) {
        if (Math.hypot(lx - r.x, lz - r.z) < 2.6 && Math.abs(p.y - FLOOR_Y) < 2) {
          return {
            key: `arena-${r.weapon}`,
            emoji: r.weapon === "sword" ? "🗡️" : "🔱",
            verb: "Fight",
            name: r.weapon === "sword" ? "with a sword and shield" : "with a spear",
            run: () => { mode = "duel"; event = "gladiators"; newBout(r.weapon); return null; },
          };
        }
      }
      // In the stands, or at the west gate on the sand: watch.
      const inStands = p.y > FLOOR_Y + 1.5 && Math.hypot(lx / (ARENA.a + 18), lz / (ARENA.b + 18)) < 1;
      const atGate = lx < -ARENA.a + 6 && lx > -ARENA.a - 4 && Math.abs(lz) < 4 && Math.abs(p.y - FLOOR_Y) < 2;
      if (inStands || atGate) {
        return {
          key: "arena-watch",
          emoji: "🏟️",
          verb: "Watch",
          name: "the games",
          run: () => {
            mode = "watch";
            frozen.copy(p);
            event = "chariots";
            host.chariots.exhibition();
            camInit = false;
            return null;
          },
        };
      }
      return null;
    },
    ui(): ArenaUi | null {
      if (mode === "idle") return null;
      const fresh = call && performance.now() - call.at < 900 ? call.s : null;
      return {
        mode,
        event,
        phase,
        t,
        side: [
          { name: names[0], weapon: a.weapon, hp: a.hp },
          { name: names[1], weapon: b.weapon, hp: b.hp },
        ],
        winner,
        call: fresh,
      };
    },
    active() { return mode !== "idle"; },
    dueling() { return mode === "duel"; },
    excited() { return mode !== "idle" && event === "gladiators" && phase === "fight"; },
    cameraShot(aspect: number): { eye: THREE.Vector3; look: THREE.Vector3; fov: number; hideBody?: boolean } | null {
      if (mode === "idle") return null;
      let eye: THREE.Vector3;
      let look: THREE.Vector3;
      if (mode === "watch" && event === "chariots") {
        const L = host.chariots.leader() ?? { x: 0, z: 0 };
        eye = new THREE.Vector3(COL.x + L.x * 0.55, FLOOR_Y + 16, COL.z - ARENA.b + 1);
        look = new THREE.Vector3(COL.x + L.x, FLOOR_Y + 1, COL.z + L.z);
      } else if (mode === "watch") {
        orbit += 0.004;
        const mx = (a.x + b.x) / 2;
        const mz = (a.z + b.z) / 2;
        const ang = -Math.PI / 2 + Math.sin(orbit) * 0.9;
        eye = new THREE.Vector3(COL.x + mx + Math.cos(ang) * 10, FLOOR_Y + 5.5, COL.z + mz + Math.sin(ang) * 10);
        look = new THREE.Vector3(COL.x + mx, FLOOR_Y + 1.1, COL.z + mz);
      } else {
        // Over your shoulder, toward the foe.
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dd = Math.hypot(dx, dz) || 1;
        const back = aspect < 0.9 ? 5.2 : 4.2;
        eye = new THREE.Vector3(COL.x + a.x - (dx / dd) * back - (dz / dd) * 1.1, FLOOR_Y + 2.9, COL.z + a.z - (dz / dd) * back + (dx / dd) * 1.1);
        look = new THREE.Vector3(COL.x + (a.x + b.x) / 2, FLOOR_Y + 1.2, COL.z + (a.z + b.z) / 2);
      }
      if (!camInit) {
        camEye.copy(eye);
        camLook.copy(look);
        camInit = true;
      } else {
        camEye.lerp(eye, 0.12);
        camLook.lerp(look, 0.18);
      }
      return { eye: camEye, look: camLook, fov: aspect < 0.9 ? 72 : 60, hideBody: mode === "duel" };
    },
    yaw(): number | null {
      return mode === "duel" ? a.yaw : null;
    },
    /** Touch controls and scripts. */
    move(fwd: number, side: number) { touch.fwd = fwd; touch.side = side; },
    attack() { touch.atk = true; },
    block(on: boolean) { touch.blk = on; },
    fight(w: Weapon) { mode = "duel"; event = "gladiators"; newBout(w); },
    watch(p: THREE.Vector3) { mode = "watch"; frozen.copy(p); event = "chariots"; host.chariots.exhibition(); camInit = false; },
    leave,
    /** Scripts: run the bout without frames (the bout's own bots, or yours on autopilot). */
    sim(seconds: number, auto = true): ArenaUi | null {
      const n = Math.ceil(seconds * 60);
      for (let i = 0; i < n; i++) {
        if (mode === "duel" && auto && phase === "fight") {
          const bi = botInput(a, b, t, 0.85, 3.3);
          keys.f = bi.fwd > 0.3; keys.bk = bi.fwd < -0.3;
          keys.l = bi.side > 0; keys.r = bi.side < 0;
          keys.atk = bi.attack; keys.blk = bi.block;
        }
        stepFight(1 / 60);
        if (phase === "done") break;
      }
      keys.f = keys.bk = keys.l = keys.r = keys.blk = false;
      gold.set(a);
      rival.set(b);
      camInit = false;
      return api.ui();
    },
    debug() {
      return { mode, event, phase, t, a: { x: +a.x.toFixed(2), z: +a.z.toFixed(2), hp: a.hp, act: a.act, w: a.weapon }, b: { x: +b.x.toFixed(2), z: +b.z.toFixed(2), hp: b.hp, act: b.act, w: b.weapon } };
    },
    dispose() {
      if (typeof document !== "undefined") {
        document.removeEventListener("keydown", kd, true);
        document.removeEventListener("keyup", ku, true);
      }
    },
  };
  void RING;
  return api;
}

export type Arena = ReturnType<typeof buildArena>;
