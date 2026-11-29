/**
 * Penguin Factions: three penguin teams on Penguin Point, each with a snow
 * palace, throwing snowballs at each other's palaces until one is left.
 *
 * Players join a team at its palace gate (or from the HUD), and their
 * snowballs then count: a hit on an enemy palace knocks a little off it, a
 * hit on an enemy penguin flattens it for a few seconds. Whoever on a team
 * has scored most is its leader, wears a crown and can send the team's
 * penguins at a palace.
 *
 * Networking follows the room's usual "no host" rule with one twist: the
 * penguins need a brain, so the lowest session id among the players standing
 * on the island is the referee. It runs the penguins and the palaces and
 * says where they are four times a second; everybody else draws what it
 * says. If the referee walks off, the next lowest id takes over from the
 * last packet, so the fight carries on where it was. Hits on a *player* are
 * still decided by that player, as everywhere else in the city.
 */
import * as THREE from "three";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { ROCK_X, ROCK_Z, PENGUIN_TOP, PENGUIN_R } from "../bay";
import { aimAt, type Ball, type Snowballs } from "./snowballs";
import { blankPose, type PenguinPose } from "./penguins";

export const ISLE = { x: ROCK_X, z: ROCK_Z, top: PENGUIN_TOP, r: PENGUIN_R };

export const FACTIONS = [
  { name: "Glacier", color: 0x3fa4ff, css: "#3fa4ff", emoji: "🧊" },
  { name: "Aurora", color: 0xb36bff, css: "#b36bff", emoji: "🌌" },
  { name: "Ember", color: 0xff7a2e, css: "#ff7a2e", emoji: "🔥" },
] as const;

const PALACE_R = 27;
const ANGLES = [Math.PI, Math.PI / 3, -Math.PI / 3];
const HALF = 6;
const WALL_H = 3.2;
const TOWER_H = 5.4;
const KEEP_H = 6.6;
const ROUND_S = 360;
const WIN_S = 10;
const PER_TEAM = 6;
const HP_MAX = 100;

export interface PalaceView {
  hp: number;
  fallen: boolean;
}

export interface Member {
  id: string;
  name: string;
  f: number;
  pts: number;
  at: number;
}

export interface FactionsHud {
  on: boolean;
  hp: number[];
  myFaction: number;
  leader: boolean;
  leaders: Array<string | null>;
  members: number[];
  winner: number;
  roundLeft: number;
  cmd: Array<number | null>;
  pts: number;
  referee: boolean;
}

interface Peng {
  f: number;
  role: 0 | 1; // guard, attacker
  x: number;
  z: number;
  yaw: number;
  gx: number;
  gz: number;
  /** 0 ok, 1 down, 2 sad (palace fell), 3 cheering. */
  st: number;
  t: number;
  cool: number;
  throwT: number;
  down: number;
  walk: number;
  phase: number;
  /** For drawing a remote referee's penguins: where the packet put it. */
  nx: number;
  nz: number;
  nyaw: number;
}

export interface Factions {
  group: THREE.Group;
  /** Poses for the shared flock (first PER_TEAM * 3 slots). */
  poses: PenguinPose[];
  update(dt: number, ctx: {
    me: THREE.Vector3;
    referee: boolean;
    /** Positions of players with a team: me first if I have one. */
    players: Array<{ id: string; f: number; x: number; y: number; z: number }>;
  }): void;
  /** A ball moved; true if it struck a palace or a penguin here (it splats). */
  hitTest(b: Ball, credit: (what: "palace" | "penguin") => void, auth: boolean): boolean;
  /** The referee's state packet. */
  packet(): Record<string, unknown>;
  receive(p: Record<string, unknown>): void;
  command(f: number, target: number | null): void;
  hp(): number[];
  winner(): number;
  roundLeft(): number;
  cmd(): Array<number | null>;
  palaceAt(i: number): THREE.Vector3;
  gateAt(i: number): THREE.Vector3;
  onIsland(p: THREE.Vector3): boolean;
  /** For scripts: knock a palace's hp. */
  damage(i: number, n: number): void;
  /** Standing penguins not on team `f`, for the snowball auto-aim. */
  aimTargets(f: number, out: Array<{ x: number; y: number; z: number }>): void;
  dispose(): void;
}

export function createFactions(o: { boxes: WorldBox[]; balls: Snowballs; lowDetail: boolean; onEvent?: (text: string) => void }): Factions {
  const { boxes, balls } = o;
  const group = new THREE.Group();
  group.name = "penguin-factions";
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);
  const snow = keep(new THREE.MeshStandardMaterial({ color: 0xf6faff, roughness: 0.9 }));
  const ice = keep(new THREE.MeshStandardMaterial({ color: 0xc9ecff, roughness: 0.3, emissive: 0x3d86b8, emissiveIntensity: 0.15 }));
  snow.userData.noSnow = true;
  ice.userData.noSnow = true;

  // ---- Palaces ------------------------------------------------------------------
  interface Palace {
    root: THREE.Group;
    cx: number;
    cz: number;
    gate: THREE.Vector3;
    hp: number;
    shownHp: number;
    fallen: boolean;
    sink: number;
    pieces: Array<{ mesh: THREE.Object3D; at: number; gone: boolean }>;
    flag: THREE.Mesh;
    rubble: THREE.Mesh;
    boxes: Array<{ box: WorldBox; h: number }>;
  }
  const palaces: Palace[] = ANGLES.map((a, i) => {
    const cx = ISLE.x + Math.cos(a) * PALACE_R;
    const cz = ISLE.z + Math.sin(a) * PALACE_R;
    const col = FACTIONS[i].color;
    const team = keep(new THREE.MeshStandardMaterial({ color: col, roughness: 0.55, emissive: col, emissiveIntensity: 0.12 }));
    team.userData.noSnow = true;
    const root = new THREE.Group();
    root.position.set(cx, ISLE.top, cz);
    group.add(root);
    const pieces: Palace["pieces"] = [];
    const pboxes: Palace["boxes"] = [];
    const solid = (minX: number, maxX: number, minZ: number, maxZ: number, h: number) => {
      const box: WorldBox = { minX: cx + minX, maxX: cx + maxX, minZ: cz + minZ, maxZ: cz + maxZ, base: ISLE.top, height: ISLE.top + h };
      boxes.push(box);
      pboxes.push({ box, h });
    };
    // Which side faces the middle of the island: the gate goes there.
    const tx = ISLE.x - cx;
    const tz = ISLE.z - cz;
    const gateAxis: "x" | "z" = Math.abs(tx) > Math.abs(tz) ? "x" : "z";
    const gateSign = gateAxis === "x" ? Math.sign(tx) : Math.sign(tz);
    const wallParts: THREE.BufferGeometry[] = [];
    const crenels: THREE.BufferGeometry[] = [];
    const GAP = 1.7;
    for (const axis of ["x", "z"] as const) {
      for (const s of [-1, 1]) {
        const isGate = axis === gateAxis && s === gateSign;
        const segs: Array<[number, number]> = isGate ? [[-HALF, -GAP], [GAP, HALF]] : [[-HALF, HALF]];
        for (const [a0, a1] of segs) {
          const len = a1 - a0;
          const mid = (a0 + a1) / 2;
          const g = axis === "x" ? new THREE.BoxGeometry(1, WALL_H, len) : new THREE.BoxGeometry(len, WALL_H, 1);
          const px = axis === "x" ? s * HALF : mid;
          const pz = axis === "x" ? mid : s * HALF;
          g.translate(px, WALL_H / 2, pz);
          wallParts.push(g);
          if (axis === "x") solid(px - 0.5, px + 0.5, a0, a1, WALL_H);
          else solid(a0, a1, pz - 0.5, pz + 0.5, WALL_H);
          for (let k = a0 + 0.5; k < a1 - 0.2; k += 1.4) {
            const c = new THREE.BoxGeometry(0.7, 0.6, 0.7);
            c.translate(axis === "x" ? px : k, WALL_H + 0.3, axis === "x" ? k : pz);
            crenels.push(c);
          }
        }
      }
    }
    // An ice arch over the gate.
    {
      const arch = new THREE.TorusGeometry(GAP, 0.35, 6, 12, Math.PI);
      if (gateAxis === "x") arch.rotateY(Math.PI / 2);
      arch.translate(gateAxis === "x" ? gateSign * HALF : 0, WALL_H - 0.6, gateAxis === "x" ? 0 : gateSign * HALF);
      const am = new THREE.Mesh(keep(arch), ice);
      root.add(am);
      pieces.push({ mesh: am, at: 85, gone: false });
    }
    const walls = new THREE.Mesh(keep(merge(wallParts)), snow);
    walls.castShadow = walls.receiveShadow = true;
    root.add(walls);
    const cren = new THREE.Mesh(keep(merge(crenels)), snow);
    cren.castShadow = !o.lowDetail;
    root.add(cren);
    pieces.push({ mesh: cren, at: 92, gone: false });
    // Corner towers with team-coloured roofs.
    const corners: Array<[number, number]> = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const towerGeo = keep(new THREE.CylinderGeometry(1.35, 1.55, TOWER_H, 12));
    const roofGeo = keep(new THREE.ConeGeometry(1.75, 2.2, 12));
    const bandGeo = keep(new THREE.CylinderGeometry(1.42, 1.42, 0.35, 12));
    corners.forEach(([sx, sz], k) => {
      const t = new THREE.Mesh(towerGeo, snow);
      t.position.set(sx * HALF, TOWER_H / 2, sz * HALF);
      t.castShadow = true;
      root.add(t);
      const band = new THREE.Mesh(bandGeo, ice);
      band.position.set(sx * HALF, TOWER_H - 0.6, sz * HALF);
      root.add(band);
      const r = new THREE.Mesh(roofGeo, team);
      r.position.set(sx * HALF, TOWER_H + 1.1, sz * HALF);
      r.castShadow = !o.lowDetail;
      root.add(r);
      pieces.push({ mesh: r, at: 75 - k * 14, gone: false });
      pieces.push({ mesh: band, at: 68 - k * 14, gone: false });
      solid(sx * HALF - 1.4, sx * HALF + 1.4, sz * HALF - 1.4, sz * HALF + 1.4, TOWER_H);
    });
    // The keep: a block with an ice-window band, a pointed roof and a flag.
    const keepM = new THREE.Mesh(keep(new THREE.BoxGeometry(4.4, KEEP_H, 4.4).translate(0, KEEP_H / 2, 0)), snow);
    keepM.castShadow = true;
    root.add(keepM);
    solid(-2.2, 2.2, -2.2, 2.2, KEEP_H);
    const win = new THREE.Mesh(keep(new THREE.BoxGeometry(4.5, 0.8, 4.5).translate(0, KEEP_H - 1.5, 0)), ice);
    root.add(win);
    const kroof = new THREE.Mesh(keep(new THREE.ConeGeometry(3.4, 3, 4).rotateY(Math.PI / 4).translate(0, KEEP_H + 1.5, 0)), team);
    kroof.castShadow = true;
    root.add(kroof);
    pieces.push({ mesh: win, at: 30, gone: false });
    pieces.push({ mesh: kroof, at: 16, gone: false });
    const pole = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.06, 0.06, 3.2, 6).translate(0, KEEP_H + 4.4, 0)), keep(new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: 0.6, roughness: 0.4 })));
    root.add(pole);
    const flagGeo = keep(new THREE.PlaneGeometry(1.8, 1.1, 6, 1).translate(0.9, 0, 0));
    const flag = new THREE.Mesh(flagGeo, keep(new THREE.MeshStandardMaterial({ color: col, side: THREE.DoubleSide, roughness: 0.7, emissive: col, emissiveIntensity: 0.25 })));
    flag.position.set(0.06, KEEP_H + 5.4, 0);
    root.add(flag);
    // Snowy rubble, shown once it falls.
    const rubble = new THREE.Mesh(keep(new THREE.SphereGeometry(7, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.32, 1)), snow);
    rubble.visible = false;
    rubble.position.set(cx, ISLE.top, cz);
    group.add(rubble);
    const gate = new THREE.Vector3(
      cx + (gateAxis === "x" ? gateSign * (HALF + 2.2) : 0),
      ISLE.top,
      cz + (gateAxis === "z" ? gateSign * (HALF + 2.2) : 0),
    );
    // A team-coloured welcome mat outside the gate: stand on it to join.
    const mat = new THREE.Mesh(keep(new THREE.CircleGeometry(1.6, 24).rotateX(-Math.PI / 2)), keep(new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.55, depthWrite: false })));
    mat.position.set(gate.x, ISLE.top + 0.04, gate.z);
    group.add(mat);
    return { root, cx, cz, gate, hp: HP_MAX, shownHp: HP_MAX, fallen: false, sink: 0, pieces, flag, rubble, boxes: pboxes };
  });

  function merge(parts: THREE.BufferGeometry[]) {
    const out = parts[0].clone();
    const pos: number[] = [];
    const nrm: number[] = [];
    const uv: number[] = [];
    for (const p of parts) {
      const n = p.index ? p.toNonIndexed() : p;
      pos.push(...(n.attributes.position.array as Float32Array));
      nrm.push(...(n.attributes.normal.array as Float32Array));
      uv.push(...(n.attributes.uv.array as Float32Array));
      if (n !== p) n.dispose();
      p.dispose();
    }
    out.dispose();
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    return g;
  }

  const applyHp = (p: Palace, i: number) => {
    for (const piece of p.pieces) {
      const gone = p.hp < piece.at;
      if (gone !== piece.gone) {
        piece.gone = gone;
        piece.mesh.visible = !gone;
        if (gone) {
          const w = new THREE.Vector3();
          piece.mesh.getWorldPosition(w);
          // Torus/cone pieces sit at the palace origin with offsets baked in;
          // fall back to the palace centre at roof height.
          if (w.distanceTo(p.root.position) < 0.5) w.set(p.cx, ISLE.top + 5, p.cz);
          balls.puff(w.x, w.y, w.z, 2.2);
        }
      }
    }
    const fallen = p.hp <= 0;
    if (fallen !== p.fallen) {
      p.fallen = fallen;
      for (let k = 0; k < 6; k++) balls.puff(p.cx + (Math.random() - 0.5) * 10, ISLE.top + 2 + Math.random() * 4, p.cz + (Math.random() - 0.5) * 10, 3);
      if (fallen) o.onEvent?.(`${FACTIONS[i].emoji} Team ${FACTIONS[i].name}'s palace has fallen!`);
      for (const b of p.boxes) b.box.height = ISLE.top + (fallen ? 0.6 : b.h);
    }
  };

  // ---- Penguins -------------------------------------------------------------------
  const pengs: Peng[] = [];
  const poses: PenguinPose[] = [];
  for (let f = 0; f < 3; f++) {
    for (let k = 0; k < PER_TEAM; k++) {
      const g = palaces[f].gate;
      const p: Peng = { f, role: k < 2 ? 0 : 1, x: g.x + (Math.random() - 0.5) * 4, z: g.z + (Math.random() - 0.5) * 4, yaw: 0, gx: g.x, gz: g.z, st: 0, t: Math.random() * 3, cool: 2 + Math.random() * 3, throwT: 0, down: 0, walk: 0, phase: Math.random() * 6, nx: 0, nz: 0, nyaw: 0 };
      p.nx = p.x;
      p.nz = p.z;
      pengs.push(p);
      const pose = blankPose();
      pose.color = FACTIONS[f].color;
      poses.push(pose);
    }
  }

  let roundT = 0;
  let winner = -1;
  let winT = 0;
  const cmds: Array<{ t: number; until: number } | null> = [null, null, null];
  const lastTarget: number[] = [1, 2, 0];

  const insideIsle = (x: number, z: number) => Math.hypot(x - ISLE.x, z - ISLE.z) < ISLE.r - 3;
  const clampIsle = (p: { x: number; z: number }) => {
    const dx = p.x - ISLE.x;
    const dz = p.z - ISLE.z;
    const d = Math.hypot(dx, dz);
    const max = ISLE.r - 3;
    if (d > max) {
      p.x = ISLE.x + (dx / d) * max;
      p.z = ISLE.z + (dz / d) * max;
    }
  };
  /** Keep a penguin out of every palace's walls. */
  const pushOut = (p: Peng) => {
    for (const pal of palaces) {
      if (pal.fallen) continue;
      const lx = p.x - pal.cx;
      const lz = p.z - pal.cz;
      const m = HALF + 1.6;
      if (Math.abs(lx) < m && Math.abs(lz) < m) {
        if (Math.abs(lx) > Math.abs(lz)) p.x = pal.cx + Math.sign(lx) * m;
        else p.z = pal.cz + Math.sign(lz) * m;
      }
    }
  };

  const targetFor = (f: number) => {
    const c = cmds[f];
    if (c && c.until > performance.now() && c.t >= 0 && !palaces[c.t].fallen && c.t !== f) return c.t;
    if (c && c.until > performance.now() && c.t < 0) return -1; // defend
    // Otherwise the weakest enemy palace still standing, sticking with it.
    const alive = [0, 1, 2].filter((i) => i !== f && !palaces[i].fallen);
    if (!alive.length) return -1;
    if (alive.includes(lastTarget[f]) && Math.random() > 0.002) return lastTarget[f];
    alive.sort((a, b) => palaces[a].hp - palaces[b].hp);
    lastTarget[f] = alive[0];
    return alive[0];
  };

  const scratch = new THREE.Vector3();
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  const throwFrom = (p: Peng, tx: number, ty: number, tz: number) => {
    from.set(p.x + Math.sin(p.yaw) * 0.4, ISLE.top + 1.1, p.z + Math.cos(p.yaw) * 0.4);
    to.set(tx + (Math.random() - 0.5) * 1.4, ty, tz + (Math.random() - 0.5) * 1.4);
    const v = aimAt(from, to, 15.5, scratch);
    if (!v) return null;
    p.throwT = 0.001;
    return { o: from.clone(), v: v.clone() };
  };

  const thrown: Array<{ o: THREE.Vector3; v: THREE.Vector3; f: number }> = [];

  const think = (dt: number, players: Array<{ id: string; f: number; x: number; y: number; z: number }>) => {
    if (winner >= 0) {
      winT -= dt;
      for (const p of pengs) p.st = p.f === winner ? 3 : 2;
      if (winT <= 0) reset();
      return;
    }
    roundT += dt;
    const alive = palaces.filter((p) => !p.fallen).length;
    if (alive <= 1 || roundT >= ROUND_S) {
      let best = 0;
      for (let i = 1; i < 3; i++) if (palaces[i].hp > palaces[best].hp) best = i;
      winner = best;
      winT = WIN_S;
      o.onEvent?.(`${FACTIONS[best].emoji} Team ${FACTIONS[best].name} wins Penguin Factions!`);
      return;
    }
    for (const p of pengs) {
      if (palaces[p.f].fallen) {
        p.st = 2;
        p.walk = 0;
        continue;
      }
      if (p.st === 1) {
        p.t -= dt;
        if (p.t <= 0) {
          // Back up at home, a little stunned.
          const g = palaces[p.f].gate;
          p.x = g.x;
          p.z = g.z;
          p.st = 0;
          p.cool = 1.5;
        }
        continue;
      }
      p.st = 0;
      p.cool -= dt;
      const target = p.role === 1 ? targetFor(p.f) : -1;
      // Who is worth a snowball within reach?
      let best: { x: number; y: number; z: number } | null = null;
      let bestD = 13;
      for (const q of pengs) {
        if (q.f === p.f || q.st !== 0) continue;
        const d = Math.hypot(q.x - p.x, q.z - p.z);
        if (d < bestD) {
          bestD = d;
          best = { x: q.x, y: ISLE.top + 0.6, z: q.z };
        }
      }
      for (const pl of players) {
        if (pl.f === p.f || pl.f < 0) continue;
        const d = Math.hypot(pl.x - p.x, pl.z - p.z);
        if (d < bestD + 2) {
          bestD = d;
          best = { x: pl.x, y: pl.y + 1, z: pl.z };
        }
      }
      if (target >= 0) {
        const pal = palaces[target];
        const dx = p.x - pal.cx;
        const dz = p.z - pal.cz;
        const d = Math.hypot(dx, dz);
        if (!best && d < 15) best = { x: pal.cx + (Math.random() - 0.5) * 6, y: ISLE.top + 2.5, z: pal.cz + (Math.random() - 0.5) * 6 };
        // March to a ring round the target, on the side facing home.
        p.t -= dt;
        if (p.t <= 0) {
          const home = palaces[p.f];
          const a = Math.atan2(home.cz - pal.cz, home.cx - pal.cx) + (Math.random() - 0.5) * 1.6;
          p.gx = pal.cx + Math.cos(a) * 11;
          p.gz = pal.cz + Math.sin(a) * 11;
          p.t = 4 + Math.random() * 3;
        }
      } else {
        // Guard (or defend): potter about outside the home gate.
        p.t -= dt;
        if (p.t <= 0) {
          const g = palaces[p.f].gate;
          const home = palaces[p.f];
          const out = Math.atan2(g.z - home.cz, g.x - home.cx);
          const a = out + (Math.random() - 0.5) * 2.2;
          const r = 3 + Math.random() * 6;
          p.gx = g.x + Math.cos(a) * r;
          p.gz = g.z + Math.sin(a) * r;
          p.t = 3 + Math.random() * 3;
        }
      }
      if (best && p.cool <= 0) {
        p.yaw = Math.atan2(best.x - p.x, best.z - p.z);
        const t = throwFrom(p, best.x, best.y, best.z);
        if (t) thrown.push({ ...t, f: p.f });
        p.cool = 2.2 + Math.random() * 1.4;
        p.walk = 0;
        continue;
      }
      const dx = p.gx - p.x;
      const dz = p.gz - p.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.6 && p.throwT <= 0) {
        const sp = Math.min(2.4, d * 2);
        p.x += (dx / d) * sp * dt;
        p.z += (dz / d) * sp * dt;
        let dy = Math.atan2(dx, dz) - p.yaw;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        p.yaw += dy * Math.min(1, dt * 6);
        p.walk = Math.min(1, p.walk + dt * 4);
      } else p.walk = Math.max(0, p.walk - dt * 4);
      pushOut(p);
      clampIsle(p);
    }
  };

  const reset = () => {
    winner = -1;
    winT = 0;
    roundT = 0;
    palaces.forEach((p, i) => {
      p.hp = HP_MAX;
      applyHp(p, i);
    });
    for (const p of pengs) {
      const g = palaces[p.f].gate;
      p.x = g.x + (Math.random() - 0.5) * 4;
      p.z = g.z + (Math.random() - 0.5) * 4;
      p.st = 0;
      p.t = 0;
    }
    o.onEvent?.("🐧 New round of Penguin Factions: the palaces are rebuilt!");
  };

  let animT = 0;
  const api: Factions = {
    group,
    poses,
    update(dt, ctx) {
      animT += dt;
      const near = Math.hypot(ctx.me.x - ISLE.x, ctx.me.z - ISLE.z) < 260;
      if (ctx.referee && near) {
        think(dt, ctx.players);
        for (const t of thrown) balls.throwBall(t.o, t.v, "pg", t.f);
        thrown.length = 0;
      } else {
        // Draw what the referee said, easing toward it.
        const k = 1 - Math.exp(-dt * 8);
        for (const p of pengs) {
          const ox = p.x;
          const oz = p.z;
          p.x += (p.nx - p.x) * k;
          p.z += (p.nz - p.z) * k;
          let dy = p.nyaw - p.yaw;
          dy = Math.atan2(Math.sin(dy), Math.cos(dy));
          p.yaw += dy * k;
          const sp = Math.hypot(p.x - ox, p.z - oz) / Math.max(dt, 1e-3);
          p.walk += ((sp > 0.4 ? 1 : 0) - p.walk) * Math.min(1, dt * 5);
        }
        if (winner >= 0) winT -= dt;
      }
      // Animate.
      pengs.forEach((p, i) => {
        p.phase += dt * (6 + p.walk * 5) * Math.max(0.15, p.walk);
        if (p.throwT > 0) p.throwT += dt * 2.6;
        if (p.throwT >= 1) p.throwT = 0;
        const downTarget = p.st === 1 ? 1 : 0;
        p.down += (downTarget - p.down) * Math.min(1, dt * (downTarget ? 9 : 3));
        const pose = poses[i];
        pose.x = p.x;
        pose.z = p.z;
        pose.y = ISLE.top + (p.st === 3 ? Math.abs(Math.sin(animT * 7 + i)) * 0.5 : 0);
        pose.yaw = p.st === 2 ? p.yaw + Math.sin(animT * 0.8 + i) * 0.3 : p.yaw;
        pose.walk = p.st === 3 ? 0.8 : p.walk;
        pose.phase = p.st === 3 ? animT * 10 + i : p.phase;
        pose.down = p.st === 2 ? 0.25 : p.down;
        pose.throwT = p.throwT;
        pose.crown = false;
      });
      // Palaces: flags wave; a fallen palace sinks into rubble.
      palaces.forEach((p, i) => {
        if (p.shownHp !== p.hp) {
          p.shownHp = p.hp;
          applyHp(p, i);
        }
        const target = p.fallen ? 1 : 0;
        p.sink += (target - p.sink) * Math.min(1, dt * (target ? 1.6 : 4));
        p.root.scale.y = 1 - p.sink * 0.86;
        p.root.visible = p.sink < 0.99;
        p.rubble.visible = p.sink > 0.05;
        p.rubble.scale.setScalar(Math.max(0.01, p.sink));
        const pos = p.flag.geometry.attributes.position as THREE.BufferAttribute;
        for (let v = 0; v < pos.count; v++) {
          const x = pos.getX(v);
          pos.setZ(v, Math.sin(x * 2.4 - animT * 5 + i) * 0.12 * x);
        }
        pos.needsUpdate = true;
        p.flag.position.y = KEEP_H + 3.6 + 1.8 * Math.max(0, p.hp / HP_MAX);
      });
    },
    aimTargets(f, out) {
      for (const p of pengs) if (p.st === 0 && p.f !== f) out.push({ x: p.x, y: ISLE.top + 0.55, z: p.z });
    },
    hitTest(b, credit, auth) {
      if (Math.hypot(b.x - ISLE.x, b.z - ISLE.z) > ISLE.r + 8) return false;
      // Penguins first: a flattened penguin is the better reward.
      for (const p of pengs) {
        if (p.st !== 0 || p.f === b.team) continue;
        const dx = b.x - p.x;
        const dy = b.y - (ISLE.top + 0.6);
        const dz = b.z - p.z;
        if (dx * dx + dy * dy * 0.6 + dz * dz < 0.55 * 0.55 + 0.1) {
          if (auth) {
            p.st = 1;
            p.t = 3.5;
            p.yaw = Math.atan2(b.vx, b.vz);
          }
          credit("penguin");
          return true;
        }
      }
      for (let i = 0; i < 3; i++) {
        const pal = palaces[i];
        if (pal.fallen) continue;
        const lx = b.x - pal.cx;
        const lz = b.z - pal.cz;
        const y = b.y - ISLE.top;
        const inSquare = Math.abs(lx) < HALF + 0.6 && Math.abs(lz) < HALF + 0.6;
        const inKeep = Math.abs(lx) < 2.5 && Math.abs(lz) < 2.5 && y < KEEP_H + 2.5;
        let inTower = false;
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) if (Math.hypot(lx - sx * HALF, lz - sz * HALF) < 1.8 && y < TOWER_H + 2) inTower = true;
        if ((inSquare && y < WALL_H + 0.6) || inKeep || inTower) {
          if (b.team !== i && b.team >= 0) {
            const dmg = b.owner.startsWith("pg") ? 1 : 3;
            if (auth) pal.hp = Math.max(0, pal.hp - dmg);
            credit("palace");
          }
          return true;
        }
      }
      return false;
    },
    packet() {
      const p: number[] = [];
      for (const q of pengs) p.push(Math.round((q.x - ISLE.x) * 10), Math.round((q.z - ISLE.z) * 10), Math.round(q.yaw * 100), q.st, q.throwT > 0 ? 1 : 0);
      return { k: "pf", h: palaces.map((q) => q.hp), r: Math.round(roundT), w: winner, wt: Math.round(winT), p, c: cmds.map((c) => (c && c.until > performance.now() ? c.t : null)) };
    },
    receive(m) {
      const h = m.h as number[] | undefined;
      if (Array.isArray(h) && h.length === 3) palaces.forEach((q, i) => (q.hp = Math.max(0, Math.min(HP_MAX, Number(h[i]) || 0))));
      roundT = Number(m.r) || 0;
      const w = Number(m.w);
      if (w !== winner && w >= 0) o.onEvent?.(`${FACTIONS[w].emoji} Team ${FACTIONS[w].name} wins Penguin Factions!`);
      winner = Number.isInteger(w) && w >= -1 && w < 3 ? w : -1;
      winT = Number(m.wt) || 0;
      const p = m.p as number[] | undefined;
      if (Array.isArray(p) && p.length === pengs.length * 5) {
        pengs.forEach((q, i) => {
          q.nx = ISLE.x + p[i * 5] / 10;
          q.nz = ISLE.z + p[i * 5 + 1] / 10;
          q.nyaw = p[i * 5 + 2] / 100;
          q.st = p[i * 5 + 3];
          if (p[i * 5 + 4] && q.throwT <= 0) q.throwT = 0.001;
          // A first packet (or a big jump) snaps rather than skating across.
          if (Math.hypot(q.nx - q.x, q.nz - q.z) > 12) {
            q.x = q.nx;
            q.z = q.nz;
          }
        });
      }
      const c = m.c as Array<number | null> | undefined;
      if (Array.isArray(c)) c.forEach((t, f) => (cmds[f] = t === null || t === undefined ? null : { t: Number(t), until: performance.now() + 60000 }));
    },
    command(f, target) {
      cmds[f] = target === null ? null : { t: target, until: performance.now() + 60000 };
    },
    hp: () => palaces.map((p) => p.hp),
    winner: () => winner,
    roundLeft: () => (winner >= 0 ? Math.max(0, winT) : Math.max(0, ROUND_S - roundT)),
    cmd: () => cmds.map((c) => (c && c.until > performance.now() ? c.t : null)),
    palaceAt: (i) => new THREE.Vector3(palaces[i].cx, ISLE.top, palaces[i].cz),
    gateAt: (i) => palaces[i].gate.clone(),
    onIsland: (p) => insideIsle(p.x, p.z) && p.y > ISLE.top - 1 && p.y < ISLE.top + 30,
    damage(i, n) {
      palaces[i].hp = Math.max(0, palaces[i].hp - n);
    },
    dispose() {
      trash.forEach((t) => t.dispose());
      for (const p of palaces) for (const b of p.boxes) {
        const i = boxes.indexOf(b.box);
        if (i >= 0) boxes.splice(i, 1);
      }
      group.removeFromParent();
    },
  };
  // Start at the reset state, quietly.
  palaces.forEach((p, i) => applyHp(p, i));
  return api;
}
