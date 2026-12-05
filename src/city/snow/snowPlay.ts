/**
 * Snow play for Vibe City: snowball fights, penguins, Penguin Factions and
 * the sled run, behind one object the page mounts once.
 *
 * - **Snowballs** can be thrown wherever snow is lying (a December snowfall,
 *   or the Christmas holiday in God mode) and always on Penguin Point. Every
 *   throw is broadcast as an arc, so the whole room sees it fly. A ball that
 *   reaches *you* is tested by your own client, which then tells the room
 *   who got you: the person who dodged is the one who decides.
 * - **Penguins** waddle round the plaza and Vibe Island when it is snowy, and
 *   fall flat when a snowball finds them.
 * - **Penguin Factions** is ./factions.ts; **the sled run** is ./sled.ts.
 *
 * `window.__citySnowPlay` exposes enough to drive all of it from a script,
 * because under SwiftShader nobody is going to aim a snowball by hand.
 */
import * as THREE from "three";
import type { WorldBox } from "@/components/city/cardboardIsland";
import type { Multiplayer, PlayEvent } from "@/components/city/multiplayer";
import { aimAt, BALL_R, createSnowballs, throwVelocity, type Ball } from "./snowballs";
import { blankPose, createFlock, type PenguinPose } from "./penguins";
import { createFactions, FACTIONS, ISLE } from "./factions";
import { createSled } from "./sled";

export { FACTIONS };

const PENGUIN_LINES = ["🐧 Bonk! Right on the beak.", "🐧 Honk! It flops on its belly.", "🐧 Direct hit! The penguins scatter.", "🐧 Splat! That penguin is not amused."];

export interface SnowHud {
  /** Snowballs are available here and now. */
  canThrow: boolean;
  /** Snow under your feet, so the Press Z hint is worth showing. */
  onSnow: boolean;
  onIsland: boolean;
  /** Players you have hit, and times you have been hit, this visit. */
  hits: number;
  splats: number;
  /** The latest thing worth a line on screen, and when (ms). */
  msg: string;
  msgAt: number;
  faction: number;
  leader: boolean;
  hp: number[];
  members: number[];
  leaders: Array<string | null>;
  winner: number;
  roundLeft: number;
  cmd: Array<number | null>;
  pts: number;
  nearSled: boolean;
  sledding: boolean;
  sledBest: number | null;
  /** The team mat you are standing on, or -1. */
  atGate: number;
}

export interface SnowPlay {
  group: THREE.Group;
  update(dt: number, ctx: {
    me: THREE.Vector3;
    /** On foot and free to throw. */
    free: boolean;
    snowy: boolean;
    /** Standing on snow right now (grounded, outdoors, not on a deck). Only the hint reads it. */
    onSnow?: boolean;
    name: string;
  }): void;
  /** Throw along this direction (from the camera). False if not allowed yet. */
  throw(me: THREE.Vector3, dir: THREE.Vector3): boolean;
  onPlay(ev: PlayEvent, from: string): void;
  hud(): SnowHud;
  join(f: number): void;
  leave(): void;
  command(target: number | null): void;
  sled: ReturnType<typeof createSled>;
  dispose(): void;
}

const TEAM_KEY = "city.penguinTeam";
const SPEED = 21;
const COOLDOWN = 0.38;

export function createSnowPlay(o: {
  scene: THREE.Scene;
  boxes: WorldBox[];
  lowDetail: boolean;
  mp: () => Multiplayer | null;
  /** Height of whatever a ball would land on. */
  groundAt: (x: number, z: number, y: number) => number;
  /** Somebody's snowball got you. `dir` is the way it was travelling. */
  onSplat: (by: string, dir: THREE.Vector3) => void;
  /** Places the Christmas penguins potter about: centre, radius, ground. */
  wander: Array<{ x: number; z: number; r: number; y: number }>;
  sound?: (kind: "throw" | "splat" | "honk") => void;
  /**
   * The rest of the city, for snowballs: things worth aiming at (cars,
   * locals) and what a ball strikes (cars, locals, walls). Optional so the
   * snow can stand alone in a test.
   */
  world?: {
    /** `vx`/`vz` is how it is moving, so the throw can lead it. */
    aim(out: Array<{ x: number; y: number; z: number; vx?: number; vz?: number }>): void;
    /** True stops the ball (it splats). `mine` is whether you threw it. */
    hit(b: Ball, mine: boolean): boolean;
  };
}): SnowPlay {
  const group = new THREE.Group();
  group.name = "snow-play";
  o.scene.add(group);
  const balls = createSnowballs();
  group.add(balls.group);

  let msg = "";
  let msgAt = 0;
  const say = (m: string) => {
    msg = m;
    msgAt = performance.now();
  };

  const factions = createFactions({ boxes: o.boxes, balls, lowDetail: o.lowDetail, onEvent: say });
  group.add(factions.group);
  const sled = createSled({ boxes: o.boxes, lowDetail: o.lowDetail });
  group.add(sled.group);

  // ---- Wandering penguins (Christmas / snow) -------------------------------------
  interface Wanderer { home: number; x: number; z: number; yaw: number; gx: number; gz: number; t: number; walk: number; phase: number; down: number; downT: number; slide: number; color: number; flee: number }
  const WCOLS = [0xe23b3b, 0x2fb35a, 0xf2c230, 0x3fa4ff, 0xffffff, 0xff7ad9];
  const wanderers: Wanderer[] = [];
  o.wander.forEach((w, h) => {
    const n = o.lowDetail ? 3 : 5;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * w.r;
      wanderers.push({ home: h, x: w.x + Math.cos(a) * r, z: w.z + Math.sin(a) * r, yaw: a, gx: w.x, gz: w.z, t: Math.random() * 4, walk: 0, phase: Math.random() * 6, down: 0, downT: 0, slide: 0, flee: 0, color: WCOLS[(i + h * 2) % WCOLS.length] });
    }
  });
  const total = factions.poses.length + wanderers.length;
  const flock = createFlock(total);
  group.add(flock.group);
  const poses: PenguinPose[] = [...factions.poses, ...wanderers.map(() => blankPose())];

  // ---- Team rings and crowns over players ------------------------------------------
  const ringGeo = new THREE.RingGeometry(0.55, 0.78, 24).rotateX(-Math.PI / 2);
  const ringMats = FACTIONS.map((f) => new THREE.MeshBasicMaterial({ color: f.color, transparent: true, opacity: 0.8, depthWrite: false }));
  const crownGeo = new THREE.CylinderGeometry(0.22, 0.18, 0.22, 6, 1, true);
  const crownMat = new THREE.MeshStandardMaterial({ color: 0xffd34d, metalness: 0.7, roughness: 0.3, emissive: 0x7a5500, emissiveIntensity: 0.5, side: THREE.DoubleSide });
  const marks: Array<{ ring: THREE.Mesh; crown: THREE.Mesh }> = [];
  const mark = (i: number) => {
    while (marks.length <= i) {
      const ring = new THREE.Mesh(ringGeo, ringMats[0]);
      const crown = new THREE.Mesh(crownGeo, crownMat);
      ring.visible = crown.visible = false;
      group.add(ring, crown);
      marks.push({ ring, crown });
    }
    return marks[i];
  };

  // ---- Who is on which team -------------------------------------------------------
  let myTeam = (() => {
    try {
      const raw = localStorage.getItem(TEAM_KEY);
      const v = raw === null ? NaN : Number(raw);
      return Number.isInteger(v) && v >= 0 && v < 3 ? v : -1;
    } catch {
      return -1;
    }
  })();
  let pts = 0;
  let hits = 0;
  let splats = 0;
  const members = new Map<string, { f: number; pts: number; name: string; at: number }>();
  let myName = "pilot";
  let meOnIsland = false;
  let sendT = 0;
  let pfT = 0;
  let cool = 0;
  let referee = true;
  let lastHeardPf = 0;
  let atGate = -1;
  let gateCool = 0;

  const selfId = () => o.mp()?.selfId ?? "me";
  const send = (ev: PlayEvent) => o.mp()?.sendPlay(ev);

  const leaders = (): Array<string | null> => {
    const out: Array<string | null> = [null, null, null];
    const best: Array<{ id: string; pts: number } | null> = [null, null, null];
    const now = performance.now();
    const consider = (id: string, f: number, p: number) => {
      if (f < 0 || f > 2) return;
      const b = best[f];
      if (!b || p > b.pts || (p === b.pts && id < b.id)) best[f] = { id, pts: p };
    };
    for (const [id, m] of members) if (now - m.at < 8000) consider(id, m.f, m.pts);
    if (myTeam >= 0) consider(selfId(), myTeam, pts);
    best.forEach((b, f) => (out[f] = b ? b.id : null));
    return out;
  };
  const nameOf = (id: string) => (id === selfId() ? myName : members.get(id)?.name ?? "somebody");

  const credit = (what: "palace" | "penguin") => {
    pts += 1;
    if (what === "penguin") o.sound?.("honk");
  };

  /**
   * Auto-aim: the nearest thing worth hitting in front of you (the way the
   * camera looks, give or take 75 degrees, within 30 m), weighted so
   * something dead ahead beats something slightly closer off to the side.
   * Players on another team (or anybody, if you have none), penguins that
   * are not yours, and whatever the city offers: cars and locals.
   */
  const aimPts: Array<{ x: number; y: number; z: number; vx?: number; vz?: number }> = [];
  const aimDest = new THREE.Vector3();
  const pickTarget = (origin: THREE.Vector3, dir: THREE.Vector3): THREE.Vector3 | null => {
    aimPts.length = 0;
    o.mp()?.forEachPeer((id, _l, x, y, z) => {
      const m = members.get(id);
      if (myTeam >= 0 && m && m.f === myTeam) return;
      aimPts.push({ x, y: y + 1.1, z });
    });
    if (Math.hypot(origin.x - ISLE.x, origin.z - ISLE.z) < ISLE.r + 40) factions.aimTargets(myTeam, aimPts);
    if (lastSnowy) {
      wanderers.forEach((w) => {
        if (w.downT <= 0) aimPts.push({ x: w.x, y: o.wander[w.home].y + 0.5, z: w.z });
      });
    }
    o.world?.aim(aimPts);
    const fl = Math.hypot(dir.x, dir.z) || 1;
    const fx = dir.x / fl;
    const fz = dir.z / fl;
    let best = Infinity;
    let found = false;
    for (const t of aimPts) {
      const dx = t.x - origin.x;
      const dz = t.z - origin.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.8 || d > 30 || Math.abs(t.y - origin.y) > 14) continue;
      const cos = (dx * fx + dz * fz) / d;
      if (cos < 0.26) continue;
      const score = d * (1 + (1 - cos) * 2.5);
      if (score < best) {
        best = score;
        // Lead a moving target by roughly the flight time.
        const lead = d / (SPEED * 0.9);
        aimDest.set(t.x + (t.vx ?? 0) * lead, t.y, t.z + (t.vz ?? 0) * lead);
        found = true;
      }
    }
    return found ? aimDest : null;
  };

  const throwFrom = (origin: THREE.Vector3, dir: THREE.Vector3) => {
    const target = pickTarget(origin, dir);
    if (target) {
      const v = aimAt(origin, target, SPEED);
      if (v) return launch(origin, v);
    }
    const yaw = Math.atan2(dir.x, dir.z);
    const pitch = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1)) + 0.32, -0.2, 1.1);
    return launch(origin, throwVelocity(yaw, pitch, SPEED));
  };
  /** Our ball, here and on everybody else's screen. */
  const launch = (origin: THREE.Vector3, v: THREE.Vector3) => {
    const b = balls.throwBall(origin, v, "me", myTeam);
    send({ k: "sb", o: [r2(origin.x), r2(origin.y), r2(origin.z)], v: [r2(v.x), r2(v.y), r2(v.z)], f: myTeam });
    o.sound?.("throw");
    return b;
  };

  const canThrowNow = (snowy: boolean) => snowy || meOnIsland;
  let lastSnowy = false;
  let lastOnSnow = false;
  let lastFree = false;
  const me = new THREE.Vector3();

  const api: SnowPlay = {
    group,
    sled,
    update(dt, ctx) {
      me.copy(ctx.me);
      myName = ctx.name || "pilot";
      lastSnowy = ctx.snowy;
      lastOnSnow = ctx.onSnow ?? ctx.snowy;
      lastFree = ctx.free;
      cool = Math.max(0, cool - dt);
      meOnIsland = factions.onIsland(ctx.me);
      const mp = o.mp();
      const now = performance.now();

      // Referee: the lowest id among the players on (or near) the island.
      const nearIsland = Math.hypot(ctx.me.x - ISLE.x, ctx.me.z - ISLE.z) < ISLE.r + 30;
      if (nearIsland) {
        let lowest = selfId();
        mp?.forEachPeer((id, _l, x, _y, z) => {
          if (Math.hypot(x - ISLE.x, z - ISLE.z) < ISLE.r + 30 && id < lowest) lowest = id;
        });
        referee = lowest === selfId();
        // If whoever should be refereeing has gone quiet, take over.
        if (!referee && now - lastHeardPf > 2500) referee = true;
      } else referee = false;

      // Players with a team, for the penguins to aim at and for rings.
      const players: Array<{ id: string; f: number; x: number; y: number; z: number }> = [];
      if (myTeam >= 0 && meOnIsland) players.push({ id: selfId(), f: myTeam, x: ctx.me.x, y: ctx.me.y, z: ctx.me.z });
      mp?.forEachPeer((id, _label, x, y, z) => {
        const m = members.get(id);
        if (m && now - m.at < 8000 && m.f >= 0 && Math.hypot(x - ISLE.x, z - ISLE.z) < ISLE.r) players.push({ id, f: m.f, x, y, z });
      });
      factions.update(dt, { me: ctx.me, referee: referee && nearIsland, players });

      // Membership heartbeat and the referee's state.
      sendT -= dt;
      if (sendT <= 0 && nearIsland) {
        sendT = 2;
        send({ k: "pm", f: myTeam, p: pts, n: myName.slice(0, 24) });
      }
      if (referee && nearIsland) {
        pfT -= dt;
        if (pfT <= 0) {
          pfT = 0.25;
          send(factions.packet() as PlayEvent);
        }
      }

      // Joining by standing on a team's mat.
      gateCool = Math.max(0, gateCool - dt);
      atGate = -1;
      for (let i = 0; i < 3; i++) {
        const g = factions.gateAt(i);
        if (Math.hypot(ctx.me.x - g.x, ctx.me.z - g.z) < 1.7 && Math.abs(ctx.me.y - g.y) < 1.5) atGate = i;
      }
      if (atGate >= 0 && atGate !== myTeam && gateCool <= 0) {
        api.join(atGate);
        gateCool = 3;
      }

      // Balls: move, then ask what they hit.
      const lead = leaders();
      balls.update(dt, o.groundAt, (b) => hit(b, ctx.me));

      // Wanderers, only while it is snowy.
      const showW = ctx.snowy;
      wanderers.forEach((w, i) => {
        const pose = poses[factions.poses.length + i];
        if (!showW) {
          pose.y = -999;
          return;
        }
        const home = o.wander[w.home];
        if (w.downT > 0) {
          w.downT -= dt;
          w.down += (1 - w.down) * Math.min(1, dt * 9);
          if (w.slide > 0) {
            w.slide = Math.max(0, w.slide - dt * 2.5);
            w.x += Math.sin(w.yaw) * w.slide * dt;
            w.z += Math.cos(w.yaw) * w.slide * dt;
          }
        } else {
          w.down += (0 - w.down) * Math.min(1, dt * 3);
          w.t -= dt;
          if (w.t <= 0) {
            const a = Math.random() * Math.PI * 2;
            const r = Math.random() * home.r;
            w.gx = home.x + Math.cos(a) * r;
            w.gz = home.z + Math.sin(a) * r;
            w.t = 3 + Math.random() * 5;
            // Now and then, a belly slide.
            if (Math.random() < 0.18) {
              w.yaw = Math.atan2(w.gx - w.x, w.gz - w.z);
              w.downT = 1.6;
              w.slide = 4.5;
            }
          }
          const dx = w.gx - w.x;
          const dz = w.gz - w.z;
          const d = Math.hypot(dx, dz);
          if (d > 0.5) {
            const sp = w.flee > 0 ? 3.6 : 1.4;
            w.x += (dx / d) * sp * dt;
            w.z += (dz / d) * sp * dt;
            let dy = Math.atan2(dx, dz) - w.yaw;
            dy = Math.atan2(Math.sin(dy), Math.cos(dy));
            w.yaw += dy * Math.min(1, dt * 5);
            w.walk = Math.min(1, w.walk + dt * 3);
          } else w.walk = Math.max(0, w.walk - dt * 3);
        }
        if (w.flee > 0) w.flee -= dt;
        w.phase += dt * (5 + w.walk * 5 + (w.flee > 0 ? 6 : 0)) * Math.max(0.15, w.walk);
        pose.x = w.x;
        pose.z = w.z;
        pose.y = home.y;
        pose.yaw = w.yaw;
        pose.walk = w.walk;
        pose.phase = w.phase;
        pose.down = w.down;
        pose.throwT = 0;
        pose.color = w.color;
        pose.crown = false;
        pose.scale = 1;
      });
      flock.draw(poses, total);

      // Rings under team players on the island and crowns on leaders.
      let mi = 0;
      const place = (id: string, f: number, x: number, y: number, z: number) => {
        const m = mark(mi++);
        m.ring.visible = true;
        m.ring.material = ringMats[f];
        m.ring.position.set(x, y + 0.05, z);
        const isLead = lead[f] === id;
        m.crown.visible = isLead;
        m.crown.position.set(x, y + 2.25, z);
        m.crown.rotation.y += dt;
      };
      for (const p of players) place(p.id, p.f, p.x, p.y, p.z);
      for (let i = mi; i < marks.length; i++) marks[i].ring.visible = marks[i].crown.visible = false;
    },
    throw(origin, dir) {
      if (!canThrowNow(lastSnowy) || !lastFree || cool > 0) return false;
      cool = COOLDOWN;
      throwFrom(new THREE.Vector3(origin.x + dir.x * 0.5, origin.y + 1.55, origin.z + dir.z * 0.5), dir);
      return true;
    },
    onPlay(ev, from) {
      switch (ev.k) {
        case "sb": {
          const oo = ev.o as number[];
          const vv = ev.v as number[];
          if (!Array.isArray(oo) || !Array.isArray(vv) || oo.length !== 3 || vv.length !== 3) return;
          const team = Number(ev.f);
          balls.throwBall(new THREE.Vector3(oo[0], oo[1], oo[2]), new THREE.Vector3(vv[0], vv[1], vv[2]), from, Number.isInteger(team) ? team : -1);
          return;
        }
        case "pg": {
          // A penguin's throw from a referee somewhere else.
          const oo = ev.o as number[];
          const vv = ev.v as number[];
          if (!Array.isArray(oo) || !Array.isArray(vv)) return;
          balls.throwBall(new THREE.Vector3(oo[0], oo[1], oo[2]), new THREE.Vector3(vv[0], vv[1], vv[2]), "pg:" + from, Number(ev.f));
          return;
        }
        case "hit": {
          const x = Number(ev.x);
          const y = Number(ev.y);
          const z = Number(ev.z);
          if (Number.isFinite(x)) balls.puff(x, y, z, 0.9);
          if (ev.by === selfId()) {
            hits += 1;
            pts += 2;
            say(`❄️ You got ${String(ev.n ?? "somebody").slice(0, 24)}!`);
          }
          return;
        }
        case "pm": {
          const f = Number(ev.f);
          members.set(from, { f: Number.isInteger(f) ? f : -1, pts: Number(ev.p) || 0, name: String(ev.n ?? "").slice(0, 24) || "somebody", at: performance.now() });
          return;
        }
        case "pf": {
          if (from < selfId() || !referee) {
            lastHeardPf = performance.now();
            if (from < selfId()) referee = false;
            factions.receive(ev);
          }
          return;
        }
        case "cmd": {
          const f = Number(ev.f);
          const t = ev.t === null ? null : Number(ev.t);
          if (f >= 0 && f < 3) {
            factions.command(f, t);
            const who = members.get(from)?.name ?? "The leader";
            say(t === null ? `${FACTIONS[f].emoji} ${who} called Team ${FACTIONS[f].name} home` : t < 0 ? `${FACTIONS[f].emoji} ${who}: Team ${FACTIONS[f].name}, defend!` : `${FACTIONS[f].emoji} ${who} sends Team ${FACTIONS[f].name} at ${FACTIONS[t].name}!`);
          }
          return;
        }
      }
    },
    hud() {
      const lead = leaders();
      const counts = [0, 0, 0];
      const now = performance.now();
      for (const m of members.values()) if (now - m.at < 8000 && m.f >= 0) counts[m.f]++;
      if (myTeam >= 0) counts[myTeam]++;
      return {
        canThrow: canThrowNow(lastSnowy) && lastFree,
        onSnow: lastOnSnow || meOnIsland,
        onIsland: meOnIsland,
        hits,
        splats,
        msg: now - msgAt < 4000 ? msg : "",
        msgAt,
        faction: myTeam,
        leader: myTeam >= 0 && lead[myTeam] === selfId(),
        hp: factions.hp(),
        members: counts,
        leaders: lead.map((id) => (id ? nameOf(id) : null)),
        winner: factions.winner(),
        roundLeft: Math.round(factions.roundLeft()),
        cmd: factions.cmd(),
        pts,
        nearSled: sled.near(me),
        sledding: sled.active(),
        sledBest: sled.best(),
        atGate,
      };
    },
    join(f) {
      if (f < 0 || f > 2) return;
      myTeam = f;
      try {
        localStorage.setItem(TEAM_KEY, String(f));
      } catch {
        /* private mode */
      }
      pts = 0;
      say(`${FACTIONS[f].emoji} You joined Team ${FACTIONS[f].name}! Pelt the other palaces.`);
      send({ k: "pm", f: myTeam, p: pts, n: myName.slice(0, 24) });
      sendT = 2;
    },
    leave() {
      myTeam = -1;
      try {
        localStorage.removeItem(TEAM_KEY);
      } catch {
        /* private mode */
      }
      send({ k: "pm", f: -1, p: 0, n: myName.slice(0, 24) });
    },
    command(target) {
      if (myTeam < 0) return;
      factions.command(myTeam, target);
      send({ k: "cmd", f: myTeam, t: target });
      say(target === null ? "Your penguins pick their own fights again" : target < 0 ? `${FACTIONS[myTeam].emoji} Your penguins hold the palace` : `${FACTIONS[myTeam].emoji} Your penguins charge Team ${FACTIONS[target].name}!`);
    },
    dispose() {
      balls.dispose();
      factions.dispose();
      sled.dispose();
      flock.dispose();
      ringGeo.dispose();
      ringMats.forEach((m) => m.dispose());
      crownGeo.dispose();
      crownMat.dispose();
      group.removeFromParent();
    },
  };

  /** For scripts: what your balls have struck this visit. */
  const strikes = { world: 0, penguin: 0 };
  /** What did ball `b` just hit? True stops it. */
  function hit(b: Ball, mePos: THREE.Vector3): boolean {
    const mine = b.owner === "me";
    const penguin = b.owner === "pg" || b.owner.startsWith("pg:");
    // Palaces and Penguin Factions penguins. The referee's world is the real
    // one; everybody else only splats.
    if (factions.hitTest(b, mine ? credit : () => {}, referee)) return true;
    // Wandering penguins.
    for (const w of wanderers) {
      if (w.downT > 0 || !lastSnowy) continue;
      const home = o.wander[w.home];
      const dx = b.x - w.x;
      const dy = b.y - (home.y + 0.5);
      const dz = b.z - w.z;
      if (dx * dx + dy * dy + dz * dz < 0.5) {
        w.downT = 2.6;
        w.yaw = Math.atan2(b.vx, b.vz);
        w.slide = 3;
        // Everybody else nearby scatters, away from the splat.
        for (const n of wanderers) {
          if (n === w || n.downT > 0) continue;
          const ax = n.x - w.x;
          const az = n.z - w.z;
          const d = Math.hypot(ax, az);
          if (d > 6) continue;
          const k = 5 / (d || 1);
          n.gx = n.x + ax * k;
          n.gz = n.z + az * k;
          n.t = 2.5;
          n.flee = 1.6;
        }
        if (mine) {
          strikes.penguin++;
          o.sound?.("honk");
          say(PENGUIN_LINES[Math.floor(Math.random() * PENGUIN_LINES.length)]);
        }
        return true;
      }
    }
    // You. Not your own balls, and not your own team's.
    if (!mine && !(b.team >= 0 && b.team === myTeam)) {
      const dx = b.x - mePos.x;
      const dz = b.z - mePos.z;
      const y = b.y - mePos.y;
      if (dx * dx + dz * dz < (0.42 + BALL_R) ** 2 && y > -0.1 && y < 1.9) {
        splats += 1;
        const by = penguin ? "a penguin" : nameOf(b.owner);
        say(penguin ? "🐧 A penguin got you!" : `❄️ ${by} got you!`);
        o.sound?.("splat");
        o.onSplat(by, new THREE.Vector3(b.vx, 0, b.vz).normalize());
        if (!penguin) send({ k: "hit", by: b.owner, n: myName.slice(0, 24), x: r2(b.x), y: r2(b.y), z: r2(b.z) });
        return true;
      }
    }
    // Other players: your own ball splats on them here; whether it counts is
    // theirs to say.
    if (mine) {
      let struck = false;
      o.mp()?.forEachPeer((_id, _l, x, y, z) => {
        if (struck) return;
        const dx = b.x - x;
        const dz = b.z - z;
        const yy = b.y - y;
        if (dx * dx + dz * dz < 0.5 * 0.5 && yy > -0.1 && yy < 1.9) struck = true;
      });
      if (struck) return true;
    }
    // Cars, locals and walls.
    if (o.world?.hit(b, mine)) {
      if (mine) strikes.world++;
      return true;
    }
    return false;
  }

  // Penguin throws on the referee are local "pg" balls; tell the room about them.
  const origThrow = balls.throwBall.bind(balls);
  balls.throwBall = (oo, v, owner, team = -1) => {
    const b = origThrow(oo, v, owner, team);
    if (owner === "pg") send({ k: "pg", o: [r2(oo.x), r2(oo.y), r2(oo.z)], v: [r2(v.x), r2(v.y), r2(v.z)], f: team });
    return b;
  };

  (window as unknown as Record<string, unknown>).__citySnowPlay = {
    balls: () => balls.balls().length,
    hud: () => api.hud(),
    join: (f: number) => api.join(f),
    damage: (i: number, n: number) => factions.damage(i, n),
    throwAt: (x: number, y: number, z: number) => {
      const from = new THREE.Vector3(me.x, me.y + 1.55, me.z);
      const v = aimAt(from, new THREE.Vector3(x, y, z), SPEED);
      if (v) launch(from, v.clone());
      return !!v;
    },
    /** Throw exactly as the button does, looking along (dx, dz). */
    fire: (dx: number, dz: number) => !!throwFrom(new THREE.Vector3(me.x + dx * 0.5, me.y + 1.55, me.z + dz * 0.5), new THREE.Vector3(dx, 0, dz)),
    strikes: () => ({ ...strikes }),
    /** What the auto-aim would pick, looking along (dx, dz). */
    aim: (dx: number, dz: number) => {
      const t = pickTarget(new THREE.Vector3(me.x, me.y + 1.55, me.z), new THREE.Vector3(dx, 0, dz));
      return t ? { x: t.x, y: t.y, z: t.z } : null;
    },
    palace: (i: number) => factions.palaceAt(i),
    gate: (i: number) => factions.gateAt(i),
    sledStart: () => sled.start.clone(),
    sled: () => sled.begin(),
    penguin: (i: number) => ({ ...poses[i] }),
  };
  return api;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
