/**
 * The Rock thinks. Every guard and every inmate is a little agent with a
 * thought bubble over their head, reacting to what the visitor does: walk up
 * and a guard wonders "What is this guy doing?", jump about on the cellhouse
 * roof and the whole yard has opinions, splat a guard and the inmates cheer.
 *
 * And the yard can be stirred. Walk up to an inmate and press E to stir them
 * up; three stirs (or a splatted guard or two) and it boils over into a
 * Pudding Riot: pudding flies, the inmates run riot, and every guard but the
 * one on the roof hurries to the yard to break it up, which is exactly the
 * moment to go after Lucky Lou's keys.
 *
 * Who is here: the guards and Lou are rockBreak's (read through `minds()`),
 * the six notorious inmates in the north yard are built here, and their
 * thoughts are `rockLines.ts`. Montana Jones, digging on the south lawn, is a
 * Vibe City local (`folk/more.ts`) and talks rather than thinks.
 *
 * Thinking is nearly free: scripted lines picked by situation. Now and then
 * (`rockThink.ts`, capped per device and on the server) one call writes a
 * fresh thought for everybody near you at once; those carry a little ✨.
 */
import * as THREE from "three";
import { PRISON_X, PRISON_Z } from "../bay/prison";
import { buildInmate, type Walker } from "./npc";
import { ROCK_YARD, type RockBreakQuest, type RockSnapshot } from "./rockBreak";
import { GUARD_LINES, ROCK_GUARDS, ROCK_INMATES, pickThought, type RockInmate, type Situation } from "./rockLines";
import { canThink, thinkLive } from "./rockThink";
import { dist2, load, save, today, wrap, type Prompt, type QuestCtx, type QuestHost } from "./common";

const X = PRISON_X;
const Z = PRISON_Z;
const TOP = ROCK_YARD.top;
/** Beyond this from the island's centre nothing here runs. */
const AWAKE = 95;
/** Bubbles only for people this close to the player. */
const SHOW = 34;
const MAX_SHOWN = 4;
const STIR_GAIN = 36;
const SPLAT_GAIN = 26;
const RIOT_S = 35;
const RIOT_REST = 120;
const RIOT_PAY = 25;
const SAVE_KEY = "city.rock.riot";
const CAGE = { x: X - 4, z: Z - 19 };
const CELL = { minX: X - 21, maxX: X + 15, minZ: Z - 10.5, maxZ: Z + 2.5 };

const LOU: RockInmate = {
  id: "lou",
  name: "Lucky Lou",
  crime: "Painted the warden's speedboat pink",
  persona: "Cheerful, chatty, always one key away from freedom. Thinks everything will work out.",
  hat: "beanie",
  skin: "#b9805a",
  hair: "#3a2416",
  number: "777",
  lines: {
    idle: ["Three keys. Just three little keys.", "Pink was a GREAT colour for that boat.", "Somebody nice is going to come along. I can feel it."],
    notice: ["Oh! Oh! A visitor! Look friendly, Lou.", "Please talk to me. Please talk to me."],
    cage: ["They're right here! Talk to me! Press the thing!", "Hi. Hello. Yes, you. Hi."],
    louOut: ["I'M OUT! I'm out I'm out I'm out!", "Fresh air never tasted so... salty."],
    riot: ["A riot! Now's our chance!", "Ooh, pudding. Wait, focus, Lou."],
  },
};

interface Mind {
  id: string;
  name: string;
  kind: "guard" | "inmate";
  inmate?: RockInmate;
  /** Feet, refreshed every frame. */
  pos: THREE.Vector3;
  /** How tall, for where the bubble floats. */
  head: number;
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  tex: THREE.CanvasTexture | null;
  text: string;
  live: boolean;
  /** Seconds the current bubble has left (fading in its last half second). */
  life: number;
  /** Seconds until an idle thought is allowed. */
  wait: number;
  /** Live thoughts written for this person, waiting their turn. */
  queue: string[];
  noticed: boolean;
  lastNear: number;
  stare: number;
}

interface Inmate {
  def: RockInmate;
  w: Walker;
  pos: THREE.Vector3;
  yaw: number;
  goal: THREE.Vector2;
  pause: number;
  tag: THREE.Sprite;
}

export interface RockMinds {
  group: THREE.Group;
  update(ctx: QuestCtx): void;
  prompt(ctx: QuestCtx): Prompt | null;
  tracker(ctx: QuestCtx): { emoji: string; text: string; sub?: string; target?: THREE.Vector3 } | null;
  dev(op?: string, arg?: string): unknown;
  dispose(): void;
}

// ---- Drawing ------------------------------------------------------------------------------

function wrapText(g: CanvasRenderingContext2D, text: string, width: number, max: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (g.measureText(next).width > width && cur) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  if (lines.length > max) {
    lines.length = max;
    lines[max - 1] = lines[max - 1].replace(/\s*\S*$/, "…");
  }
  return lines;
}

/** A cloud with a trail of little puffs: a thought, not a speech bubble. */
function thoughtTexture(text: string, name: string, live: boolean, guard: boolean): { tex: THREE.CanvasTexture; aspect: number } {
  const c = document.createElement("canvas");
  const W = 560;
  const g = c.getContext("2d")!;
  g.font = "600 31px system-ui, sans-serif";
  const lines = wrapText(g, text, W - 120, 3);
  const bodyH = 64 + lines.length * 38;
  const H = bodyH + 70;
  c.width = W;
  c.height = H;
  const cloud = (ctx: CanvasRenderingContext2D) => {
    const x0 = 34;
    const y0 = 22;
    const w = W - 68;
    const h = bodyH - 22;
    ctx.beginPath();
    ctx.roundRect(x0, y0, w, h, 40);
    // Scallops round the edge.
    const bumps = Math.round(w / 58);
    for (let i = 0; i <= bumps; i++) {
      const bx = x0 + 18 + (i * (w - 36)) / bumps;
      ctx.moveTo(bx + 26, y0 + 4);
      ctx.arc(bx, y0 + 4, 26, 0, Math.PI * 2);
      ctx.moveTo(bx + 26, y0 + h - 4);
      ctx.arc(bx, y0 + h - 4, 26, 0, Math.PI * 2);
    }
    for (const sx of [x0 + 4, x0 + w - 4]) {
      ctx.moveTo(sx + 26, y0 + h / 2);
      ctx.arc(sx, y0 + h / 2, Math.min(26, h / 2), 0, Math.PI * 2);
    }
    // The trail of puffs down to the head.
    ctx.moveTo(W / 2 + 18 + 16, bodyH + 14);
    ctx.arc(W / 2 + 18, bodyH + 14, 16, 0, Math.PI * 2);
    ctx.moveTo(W / 2 + 4 + 9, bodyH + 46);
    ctx.arc(W / 2 + 4, bodyH + 46, 9, 0, Math.PI * 2);
  };
  // A dark outline first so it reads against snow and sky alike.
  g.save();
  g.translate(0, 0);
  g.lineWidth = 7;
  g.strokeStyle = "rgba(20,22,30,0.85)";
  cloud(g);
  g.stroke();
  g.restore();
  g.fillStyle = "#ffffff";
  cloud(g);
  g.fill();
  g.fillStyle = guard ? "#2b4a7a" : name === "Lucky Lou" ? "#c25a00" : "#b4410e";
  g.font = "800 23px system-ui, sans-serif";
  g.fillText(`${name}${live ? "  ✨" : ""}`, 74, 64);
  g.fillStyle = "#16181f";
  g.font = "600 31px system-ui, sans-serif";
  lines.forEach((l, i) => g.fillText(l, 74, 102 + i * 38));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { tex, aspect: W / H };
}

function nameTag(def: RockInmate): THREE.Sprite {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 104;
  const g = c.getContext("2d")!;
  g.fillStyle = "rgba(14,16,22,0.86)";
  g.beginPath();
  g.roundRect(4, 4, 504, 96, 22);
  g.fill();
  g.fillStyle = "#ffb15a";
  g.font = "800 34px system-ui, sans-serif";
  g.textAlign = "center";
  g.fillText(`${def.name}  #${def.number}`, 256, 44);
  g.fillStyle = "#e9ecf2";
  g.font = "500 22px system-ui, sans-serif";
  const crime = `In for: ${def.crime}`;
  let s = crime;
  while (g.measureText(s).width > 480 && s.length > 10) s = s.slice(0, -2);
  g.fillText(s === crime ? s : `${s.trimEnd()}…`, 256, 80);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, fog: false }));
  sp.scale.set(2.2, 0.45, 1);
  sp.renderOrder = 5;
  return sp;
}

// ---- The minds -----------------------------------------------------------------------------

export function buildRockMinds(host: QuestHost, rock: RockBreakQuest): RockMinds {
  const group = new THREE.Group();
  group.name = "quest.rock.minds";
  group.userData.lawnSkip = true;
  const rand = Math.random;
  const yardPoint = (out: THREE.Vector2) => out.set(ROCK_YARD.minX + rand() * (ROCK_YARD.maxX - ROCK_YARD.minX), ROCK_YARD.minZ + 1 + rand() * (ROCK_YARD.maxZ - ROCK_YARD.minZ - 1.5));

  // ---- The notorious six ----
  const inmates: Inmate[] = ROCK_INMATES.map((def) => {
    const w = buildInmate(def);
    const pos = new THREE.Vector3();
    const goal = yardPoint(new THREE.Vector2());
    pos.set(goal.x, TOP, goal.y);
    yardPoint(goal);
    w.group.position.copy(pos);
    group.add(w.group);
    const tag = nameTag(def);
    tag.visible = false;
    group.add(tag);
    return { def, w, pos, yaw: rand() * 6, goal, pause: rand() * 4, tag };
  });

  // ---- One bubble per person ----
  const minds: Mind[] = [];
  const addMind = (id: string, name: string, kind: Mind["kind"], head: number, inmate?: RockInmate) => {
    // Drawn over the scenery like a comic: a thought half behind the cage roof is no thought at all.
    const mat = new THREE.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false, fog: false, opacity: 0 });
    const sprite = new THREE.Sprite(mat);
    sprite.visible = false;
    sprite.renderOrder = 6;
    group.add(sprite);
    const m: Mind = { id, name, kind, inmate, pos: new THREE.Vector3(), head, sprite, mat, tex: null, text: "", live: false, life: 0, wait: 3 + rand() * 8, queue: [], noticed: false, lastNear: -1e9, stare: 0 };
    minds.push(m);
    return m;
  };
  const guardMinds = ROCK_GUARDS.map((n, i) => addMind(`guard${i}`, n, "guard", 1.9));
  const inmateMinds = inmates.map((im) => addMind(im.def.id, im.def.name, "inmate", (im.def.height ?? 1.7) + 0.25, im.def));
  const louMind = addMind("lou", "Lucky Lou", "inmate", 1.95, LOU);

  // ---- Pudding ----
  const blobGeo = new THREE.SphereGeometry(0.22, 8, 6);
  const blobMats = ["#6b3a1e", "#f3d27a", "#fff4dc", "#c98a3c"].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.35 }));
  const blobs = Array.from({ length: 22 }, (_, i) => {
    const m = new THREE.Mesh(blobGeo, blobMats[i % blobMats.length]);
    m.visible = false;
    group.add(m);
    return { m, v: new THREE.Vector3(), life: 0 };
  });
  let blobNext = 0;
  // Where pudding lands, it stays until the mop comes.
  const splatGeo = new THREE.CircleGeometry(0.45, 12).rotateX(-Math.PI / 2);
  const splats = Array.from({ length: 36 }, (_, i) => {
    const m = new THREE.Mesh(splatGeo, blobMats[i % blobMats.length]);
    m.visible = false;
    m.userData.noSnow = true;
    group.add(m);
    return m;
  });
  let splatNext = 0;
  const throwBlob = (from: THREE.Vector3, to: THREE.Vector3) => {
    const b = blobs[blobNext++ % blobs.length];
    const T = 0.9 + rand() * 0.5;
    b.m.position.set(from.x, from.y + 1.5, from.z);
    b.v.set((to.x - from.x) / T, (to.y + 1.2 - (from.y + 1.5)) / T + 4.9 * T, (to.z - from.z) / T);
    b.life = T;
    b.m.visible = true;
  };

  // ---- State ----
  let trouble = 0;
  let riot = 0;
  let rest = 0;
  let stirCool = 0;
  let throwCool = 0;
  let onRockFor = 0;
  let lastSnap: RockSnapshot | null = null;
  const prevPlayer = new THREE.Vector3();
  let havePrev = false;
  let vy = 0;
  let speed = 0;
  const recent: string[] = [];
  /** Situation cooldowns, so one jump is not ten thoughts. */
  const sitCool = new Map<Situation, number>();
  const events: string[] = [];
  let eventsSinceAsk = 0;
  let firstAskDone = false;
  let shown = 0;
  let idleGate = 0;
  let awake = false;
  const tmp = new THREE.Vector3();

  const note = (e: string) => {
    events.push(e);
    if (events.length > 8) events.shift();
    eventsSinceAsk++;
  };

  const show = (m: Mind, text: string, live = false) => {
    if (m.tex) m.tex.dispose();
    const { tex, aspect } = thoughtTexture(text, m.name, live, m.kind === "guard");
    m.tex = tex;
    m.mat.map = tex;
    m.mat.needsUpdate = true;
    m.sprite.userData.aspect = aspect;
    m.text = text;
    m.live = live;
    const words = text.split(/\s+/).length;
    m.life = Math.min(6.5, Math.max(3.2, 2.4 + words * 0.24));
    m.wait = riot > 0 ? 1.5 + rand() * 2.5 : 6 + rand() * 9;
    recent.push(text);
    if (recent.length > 14) recent.shift();
  };

  const think = (m: Mind, sit: Situation, force = false) => {
    if (!force && m.life > 0.8) return false;
    // A live thought fits the everyday moments; the big ones stay scripted.
    if (m.queue.length && (sit === "idle" || sit === "notice" || sit === "stare" || sit === "night" || sit === "break" || sit === "riot")) {
      show(m, m.queue.shift()!, true);
      return true;
    }
    const who = m.kind === "guard" ? { kind: "guard" as const } : { kind: "inmate" as const, inmate: m.inmate! };
    show(m, pickThought(who, sit, recent, rand));
    return true;
  };

  /** The nearest few who can see the player react to something they did. */
  const react = (sit: Situation, n: number, range: number, filter?: (m: Mind) => boolean, cool = 6) => {
    if ((sitCool.get(sit) ?? 0) > 0) return;
    sitCool.set(sit, cool);
    const ps = lastPlayer;
    const pool = minds
      .filter((m) => m.pos.y > -100 && m.pos.distanceTo(ps) < range && (!filter || filter(m)))
      .sort((a, b) => a.pos.distanceToSquared(ps) - b.pos.distanceToSquared(ps));
    let done = 0;
    for (const m of pool) {
      if (done >= n) break;
      if (think(m, sit)) done++;
    }
  };

  const startRiot = () => {
    riot = RIOT_S;
    trouble = 0;
    rock.ruckus(RIOT_S);
    host.sound("fanfare");
    const rec = load(SAVE_KEY, { day: "", n: 0 });
    const first = rec.day !== today();
    save(SAVE_KEY, { day: today(), n: first ? 1 : rec.n + 1 });
    host.toast("🍮 Pudding Riot!", `The yard has gone bananas, and the guards are busy breaking it up for ${RIOT_S} seconds. Now's your chance at Lou's keys.`);
    if (first) host.earn(RIOT_PAY, "Started a Pudding Riot");
    note("the visitor stirred the yard into a pudding food fight riot");
    for (const m of minds) if (m.pos.distanceTo(lastPlayer) < 45) think(m, "riot", true);
    // Stagger them a little so it is not one wall of bubbles.
    let i = 0;
    for (const m of minds) m.life = m.life > 0 ? Math.max(1.2, m.life - (i++ % 4) * 0.7) : 0;
  };

  const lastPlayer = new THREE.Vector3();

  return {
    group,
    update(ctx) {
      const dt = Math.min(ctx.dt, 0.1);
      const t = ctx.t;
      const p = ctx.player;
      lastPlayer.copy(p);
      const d0 = dist2(p.x, p.z, X, Z);
      awake = d0 < AWAKE;
      group.visible = awake;
      if (!awake) {
        havePrev = false;
        onRockFor = 0;
        return;
      }
      // ---- The player, as seen from the yard ----
      if (havePrev && dt > 0) {
        const dx = p.x - prevPlayer.x;
        const dz = p.z - prevPlayer.z;
        speed = speed * 0.8 + (Math.hypot(dx, dz) / dt) * 0.2;
        vy = vy * 0.6 + ((p.y - prevPlayer.y) / dt) * 0.4;
      }
      prevPlayer.copy(p);
      havePrev = true;
      const onRock = d0 < 34 && p.y > TOP - 1 && p.y < TOP + 30;
      onRockFor = onRock ? onRockFor + dt : 0;
      for (const [k, v] of sitCool) sitCool.set(k, v - dt);
      stirCool = Math.max(0, stirCool - dt);
      rest = Math.max(0, rest - dt);

      // ---- Who is where ----
      const snap = rock.minds();
      snap.guards.forEach((g, i) => {
        const m = guardMinds[i];
        if (!m) return;
        m.pos.set(g.x, g.y, g.z);
        m.head = g.state === "down" ? 0.9 : 1.9;
      });
      louMind.pos.set(snap.lou.x, snap.lou.y, snap.lou.z);

      // ---- The inmates mill about, or riot ----
      if (riot > 0) {
        riot -= dt;
        throwCool -= dt;
        if (throwCool <= 0) {
          throwCool = 0.18 + rand() * 0.25;
          const a = inmates[Math.floor(rand() * inmates.length)];
          const b = rand() < 0.3 ? { pos: p } : inmates[Math.floor(rand() * inmates.length)];
          tmp.set(b.pos.x + (rand() - 0.5) * 2, b.pos.y, b.pos.z + (rand() - 0.5) * 2);
          throwBlob(a.pos, tmp);
        }
        if (riot <= 0) {
          rest = RIOT_REST;
          for (const sp of splats) sp.visible = false;
          host.toast("🧽 The riot's over", "The guards are mopping up. Give the yard a couple of minutes before stirring it again.");
          for (const m of minds) if (m.kind === "guard" && m.pos.distanceTo(p) < 40) think(m, "idle");
        }
      }
      for (const im of inmates) {
        const fast = riot > 0;
        const dx = im.goal.x - im.pos.x;
        const dz = im.goal.y - im.pos.z;
        const d = Math.hypot(dx, dz);
        let sp = 0;
        if (im.pause > 0 && !fast) {
          im.pause -= dt;
          // Turn to watch the visitor when they are close.
          const pd = dist2(p.x, p.z, im.pos.x, im.pos.z);
          if (pd < 9) im.yaw += wrap(Math.atan2(p.x - im.pos.x, p.z - im.pos.z) - im.yaw) * Math.min(1, dt * 3);
        } else if (d < 0.3) {
          yardPoint(im.goal);
          im.pause = fast ? 0 : 2 + rand() * 6;
        } else {
          sp = fast ? 3.4 : 0.9;
          const v = Math.min(d, sp * dt);
          im.pos.x += (dx / d) * v;
          im.pos.z += (dz / d) * v;
          im.yaw += wrap(Math.atan2(dx, dz) - im.yaw) * Math.min(1, dt * 6);
        }
        // Out of Lou's cage, whatever the goal said.
        if (Math.abs(im.pos.x - CAGE.x) < 3.2 && im.pos.z < CAGE.z + 2.6) im.pos.z = CAGE.z + 2.6;
        im.pos.y = TOP + (fast ? Math.abs(Math.sin(t * 7 + im.def.number.charCodeAt(1))) * 0.25 : 0);
        im.w.walk(t, sp, fast || (sp === 0 && trouble > 50 && Math.sin(t * 3 + im.yaw) > 0.4));
        im.w.group.position.copy(im.pos);
        im.w.group.rotation.y = im.yaw;
        im.tag.visible = false;
      }
      // Only the nearest one wears a name tag, so the yard is not a wall of labels.
      {
        let best: Inmate | null = null;
        let bd = 7;
        for (const im of inmates) {
          const d = im.pos.distanceTo(p);
          if (d < bd) {
            bd = d;
            best = im;
          }
        }
        if (best) {
          best.tag.visible = true;
          best.tag.position.set(best.pos.x, best.pos.y + (best.def.height ?? 1.7) + 0.4, best.pos.z);
        }
      }
      inmates.forEach((im, i) => inmateMinds[i].pos.copy(im.pos));

      // ---- Pudding in flight ----
      for (const b of blobs) {
        if (b.life <= 0) continue;
        b.life -= dt;
        b.v.y -= 9.8 * dt;
        b.m.position.addScaledVector(b.v, dt);
        if (b.life <= 0 || b.m.position.y < TOP) {
          b.m.visible = false;
          b.life = 0;
          if (dist2(b.m.position.x, b.m.position.z, X, Z) < 30) {
            const sp = splats[splatNext++ % splats.length];
            sp.position.set(b.m.position.x, TOP + 0.03 + (splatNext % 7) * 0.002, b.m.position.z);
            sp.scale.setScalar(0.6 + rand() * 0.8);
            sp.visible = true;
          }
        }
      }

      // ---- What the visitor is up to ----
      if (onRock) {
        if (speed > 5.5 && ctx.grounded) react("run", 2, 16, undefined, 9);
        if (vy > 2.5 && !ctx.thrusting && !ctx.vehicle) react("jump", 2, 14, undefined, 8);
        if (ctx.thrusting || vy > 7) react("fly", 3, 30, undefined, 12);
        const roof = p.y > TOP + 8 && p.x > CELL.minX && p.x < CELL.maxX && p.z > CELL.minZ && p.z < CELL.maxZ;
        if (roof) {
          if ((sitCool.get("roof") ?? 0) <= 0) note("the visitor climbed onto the cellhouse roof");
          react("roof", 3, 30, undefined, 20);
        }
        if (dist2(p.x, p.z, CAGE.x, CAGE.z + 2) < 4.5) react("cage", 2, 16, (m) => m.id !== "lou" || snap.phase === "idle", 18);
      }
      if (ctx.thrusting && d0 < 50 && (sitCool.get("fly") ?? 0) <= 0) note("the visitor flew in with a jetpack");

      // Per person: noticing, staring.
      const look = ctx.camYaw + Math.PI;
      for (const m of minds) {
        const d = m.pos.distanceTo(p);
        if (d < 7 && onRock) {
          if (!m.noticed && t - m.lastNear > 45) {
            m.noticed = true;
            think(m, "notice");
          }
          m.lastNear = t;
          const bearing = Math.atan2(m.pos.x - p.x, m.pos.z - p.z);
          if (speed < 0.4 && d < 5 && Math.abs(wrap(bearing - look)) < 0.35) {
            m.stare += dt;
            if (m.stare > 3.2) {
              m.stare = -6;
              think(m, "stare", true);
            }
          } else m.stare = Math.max(Math.min(m.stare, 0), m.stare - dt);
        } else if (d > 20) m.noticed = false;
      }

      // ---- What happened to the guards and Lou since last frame ----
      if (lastSnap) {
        snap.guards.forEach((g, i) => {
          const was = lastSnap!.guards[i];
          if (!was || !guardMinds[i]) return;
          if (g.state === "down" && was.state !== "down") {
            think(guardMinds[i], "dizzy", true);
            note(`the visitor splatted ${ROCK_GUARDS[i]} with paint and he sat down dizzy`);
            trouble = Math.min(100, trouble + (riot > 0 || rest > 0 ? 0 : SPLAT_GAIN));
            sitCool.set("splat", 0);
            react("splat", 3, 30, (m) => m !== guardMinds[i], 2);
          }
          if (g.state === "chase" && was.state !== "chase") {
            think(guardMinds[i], "chase");
            note(`${ROCK_GUARDS[i]} spotted the visitor and gave chase with his water gun`);
          }
        });
        if (snap.lou.out && !lastSnap.lou.out) {
          note("Lucky Lou got out of his cage");
          think(louMind, "louOut", true);
          sitCool.set("louOut", 0);
          react("louOut", 4, 40, (m) => m !== louMind, 30);
        }
        if (snap.phase === "keys" && lastSnap.phase === "idle") note("the visitor agreed to break Lucky Lou out");
      }
      lastSnap = snap;
      if (trouble >= 100 && riot <= 0 && rest <= 0) startRiot();
      if (riot <= 0) trouble = Math.max(0, trouble - 1.2 * dt);

      // ---- Idle thoughts, a few at a time ----
      idleGate -= dt;
      shown = 0;
      for (const m of minds) if (m.life > 0 && m.pos.distanceTo(p) < SHOW) shown++;
      if (idleGate <= 0 && shown < (riot > 0 ? MAX_SHOWN + 2 : MAX_SHOWN) && (onRock || d0 < 50)) {
        idleGate = riot > 0 ? 0.5 + rand() * 0.6 : 1.4 + rand() * 1.6;
        const cands = minds.filter((m) => m.life <= 0 && m.wait <= 0 && m.pos.distanceTo(p) < SHOW - 4);
        if (cands.length) {
          const m = cands[Math.floor(rand() * cands.length)];
          const g = m.kind === "guard" ? snap.guards[guardMinds.indexOf(m)] : null;
          const sit: Situation =
            riot > 0
              ? "riot"
              : g?.state === "down"
                ? "dizzy"
                : g?.state === "chase"
                  ? "chase"
                  : m === louMind && snap.lou.out
                    ? "louOut"
                    : trouble > 40 && rand() < 0.6
                      ? "stir"
                      : snap.phase === "keys" && rand() < 0.4
                        ? "break"
                        : ctx.night && rand() < 0.3
                          ? "night"
                          : "idle";
          think(m, sit);
        }
      }

      // ---- A live batch, now and then ----
      if (onRock && onRockFor > 15 && (eventsSinceAsk >= 2 || (!firstAskDone && onRockFor > 25)) && canThink()) {
        const near = minds
          .filter((m) => m.pos.distanceTo(p) < 30 && m.queue.length === 0)
          .sort((a, b) => a.pos.distanceToSquared(p) - b.pos.distanceToSquared(p))
          .slice(0, 6);
        if (near.length >= 2) {
          firstAskDone = true;
          eventsSinceAsk = 0;
          const snapNow = snap;
          void thinkLive({
            cast: near.map((m) => ({
              id: m.id,
              name: m.name,
              role:
                m.kind === "guard"
                  ? `a prison guard with a water gun${snapNow.guards[guardMinds.indexOf(m)]?.state === "down" ? ", currently sat on the ground dizzy from a paint splat" : ""}`
                  : `inmate #${m.inmate!.number}, in for: ${m.inmate!.crime}. ${m.inmate!.persona}`,
            })),
            events: events.slice(-5),
            night: ctx.night,
            riot: riot > 0,
            breakOn: snapNow.phase === "keys" || snapNow.phase === "escape",
          }).then((list) => {
            for (const { id, text } of list) {
              const m = minds.find((x) => x.id === id);
              if (m && m.queue.length < 2) {
                m.queue.push(text);
                m.wait = Math.min(m.wait, 1 + rand() * 6);
              }
            }
          });
        }
      }

      // ---- Bubbles ----
      for (const m of minds) {
        m.wait -= dt;
        if (m.life <= 0) {
          m.sprite.visible = false;
          continue;
        }
        m.life -= dt;
        const d = m.pos.distanceTo(p);
        if (d > SHOW) {
          m.sprite.visible = false;
          continue;
        }
        m.sprite.visible = true;
        m.mat.opacity = Math.min(1, m.life * 2, 1);
        // A touch bigger far off, so a bubble across the yard is still readable.
        const k = Math.min(2.4, Math.max(1, d / 9));
        const w = 2.8 * k;
        const aspect = (m.sprite.userData.aspect as number) || 3;
        m.sprite.scale.set(w, w / aspect, 1);
        // Above the name tag (inmates), clear of the cap (guards).
        const lift = m.kind === "inmate" ? 0.75 : 0.3;
        m.sprite.position.set(m.pos.x, m.pos.y + m.head + lift + w / aspect / 2, m.pos.z);
      }
    },
    prompt(ctx) {
      if (!awake || ctx.vehicle || ctx.busy) return null;
      const p = ctx.player;
      if (Math.abs(p.y - TOP) > 1.5) return null;
      let best: Inmate | null = null;
      let bd = 4.2;
      for (const im of inmates) {
        const d = im.pos.distanceTo(p);
        if (d < bd) {
          bd = d;
          best = im;
        }
      }
      if (!best) return null;
      const who = best;
      if (riot > 0) return null;
      if (rest > 0) return { emoji: "🧽", label: `The yard needs a breather (${Math.ceil(rest)} s)`, dist: bd + 0.5, act: () => {} };
      const stirs = Math.ceil((100 - trouble) / STIR_GAIN);
      return {
        emoji: "📣",
        label: `Stir up ${who.def.name}${stirs > 1 ? ` (${stirs} more for a riot)` : " (riot!)"}`,
        dist: bd + 0.5,
        act: () => {
          if (stirCool > 0) return;
          stirCool = 1.2;
          trouble = Math.min(100, trouble + STIR_GAIN);
          host.sound("chime");
          const m = minds.find((x) => x.id === who.def.id)!;
          think(m, "stir", true);
          note(`the visitor whispered to ${who.def.name} and stirred up the yard`);
          sitCool.set("stir", 0);
          react("stir", 2, 26, (x) => x !== m, 4);
        },
      };
    },
    tracker() {
      if (!awake) return null;
      if (riot > 0) return { emoji: "🍮", text: `Pudding Riot! Guards busy for ${Math.ceil(riot)} s`, sub: "Lucky Lou's keys are unguarded. Go!" };
      if (trouble > 1) return { emoji: "📣", text: `Yard trouble ${Math.round(trouble)}%`, sub: "Stir the inmates (E) or splat a guard. At 100% the yard riots." };
      return null;
    },
    dev(op, arg) {
      if (op === "riot") startRiot();
      else if (op === "trouble") trouble = Number(arg ?? 90);
      else if (op === "think") {
        const m = minds.find((x) => x.id === (arg ?? "guard0"));
        if (m) think(m, "notice", true);
      } else if (op === "say") {
        const [id, ...rest2] = String(arg ?? "").split(":");
        const m = minds.find((x) => x.id === id);
        if (m) show(m, rest2.join(":") || "...", true);
      } else if (op === "all") for (const m of minds) think(m, "idle", true);
      else if (op === "calm") {
        riot = 0;
        rock.ruckus(0);
        rest = 0;
        trouble = 0;
      }
      return {
        awake,
        trouble,
        riot,
        rest,
        events: [...events],
        minds: minds.map((m) => ({ id: m.id, name: m.name, at: m.pos.toArray().map((v) => +v.toFixed(1)), text: m.life > 0 ? m.text : null, live: m.live, queue: m.queue.length })),
        guardLines: Object.keys(GUARD_LINES).length,
      };
    },
    dispose() {
      for (const m of minds) {
        m.tex?.dispose();
        m.mat.dispose();
      }
      for (const im of inmates) {
        im.w.dispose();
        (im.tag.material as THREE.SpriteMaterial).map?.dispose();
        (im.tag.material as THREE.SpriteMaterial).dispose();
      }
      blobGeo.dispose();
      splatGeo.dispose();
      blobMats.forEach((m) => m.dispose());
    },
  };
}
