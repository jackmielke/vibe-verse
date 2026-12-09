/**
 * Story Mode: Vibe City's campaign.
 *
 * Runs a chapter (`chapter1.ts`) as a list of missions, each a list of
 * steps: a cutscene, talk to somebody, go somewhere, tag Mort's crew with
 * paint, stop a getaway car, pick something up, lose the police. It leans
 * on what the city already has (the locals' routines, the bad guys and
 * cruisers in `mayhem.ts`, the sky, Cape Vibe's launch) and adds only its
 * own cast (`actors.ts`).
 *
 * City.tsx calls `createStory` once, `update` after its physics step (a cut
 * returns where the player's feet go), puts `cameraShot()` ahead of its
 * other camera shots, gives E to `act()` first, feeds `targets()` to the
 * mayhem guns, and mounts `StoryHud`. Nothing runs until the player starts
 * the story from the 📖 Story menu.
 *
 * Dev hook (`window.__cityStory`, set by the page): start(i), skip(),
 * playCut(id), seek(t), ui(), dev().
 */
import * as THREE from "three";
import type { SkyLook } from "@/city/sky";
import type { GunKind, Mayhem } from "@/city/mayhem";
import { CAST, type CastId } from "./cast";
import { createStage, type Actor, type Mood } from "./actors";
import { lineDur, type Chapter, type Cut, type CueApi, type Mission, type Step, type StoryHostLike, type TalkTarget, type Vec3 } from "./script";
import { CHAPTER1, CUTS, SABOTEURS as CHAPTER1_SABOTEURS } from "./chapter1";
import { SEASON_CUTS, hideSeason } from "./vibelife/season";
import { STUDIO_CUTS } from "@/studio/films";
import { createStoryVoice } from "./voice";
import { VIBE_LIFE } from "./firstLight";

/** Film-only cuts (the Vibe Life episodes and the studio's films): playable through the dev hook, never a mission. */
const FILM_CUTS: Record<string, Cut> = { ...SEASON_CUTS, ...STUDIO_CUTS };

export { CHAPTER1, CUTS };

/**
 * The story the 📖 Story button in /city plays: Vibe Life, the campaign that
 * follows Season 1 (`firstLight.ts`; one mission so far). Chapter 1, The Big
 * Chill, is kept for its films and the dev hook but is no longer offered.
 * Tag steps still use Chapter 1's saboteur spots (CHAPTER1_SABOTEURS below).
 */
export const CURRENT_CHAPTER: Chapter = VIBE_LIFE;

export interface StoryHost extends StoryHostLike {
  /** The page's mute switch; voices stay quiet while it is on. */
  muted?(): boolean;
  toast(title: string, description?: string): void;
  earn(n: number, why: string): void;
  warp(x: number, y: number, z: number): void;
  currentSky(): SkyLook;
  folk: {
    where(): Array<{ id: string; x: number; y: number; z: number }>;
    engage(id: string | null): void;
  };
  mayhem(): Mayhem | null;
}

export interface StoryCtx {
  t: number;
  dt: number;
  player: THREE.Vector3;
  camYaw: number;
  driving: boolean;
}

export interface StoryStep {
  lock?: THREE.Vector3 | null;
}

export interface SayLine {
  name: string;
  emoji: string;
  color: string;
  text: string;
}

export interface StoryUi {
  active: boolean;
  chapter: string;
  mission: string | null;
  missionNo: number;
  objective: string | null;
  sub: string | null;
  arrow: number | null;
  dist: number | null;
  cut: { card: { title: string; sub?: string } | null; line: SayLine | null } | null;
  dialog: (SayLine & { i: number; n: number }) | null;
  prompt: string | null;
  banner: { title: string; sub: string } | null;
}

export interface StoryMenu {
  chapter: string;
  blurb: string;
  missions: Array<{ id: string; title: string; blurb: string; done: boolean }>;
  current: number | null;
  next: number;
  complete: boolean;
}

export interface Story {
  group: THREE.Group;
  update(ctx: StoryCtx): StoryStep | null;
  cameraShot(): { eye: THREE.Vector3; look: THREE.Vector3; fov: number; label: string; fade: number; player: boolean } | null;
  /** E or the on-screen button. True if the story took it. */
  act(): boolean;
  /** Start (or replay) mission `i` from its start. */
  start(i: number): void;
  stop(): void;
  reset(): void;
  ui(): StoryUi;
  menu(): StoryMenu;
  /** Things the guns can hit (Mort's crew on Penguin Point). */
  targets(): Array<{ x: number; y: number; z: number; hit(kind: GunKind): void }>;
  dev: Record<string, unknown>;
  dispose(): void;
}

const TALK_RANGE = 3.6;

interface Saved {
  done: string[];
  at: number | null;
}

/** One save per chapter (Chapter 1's id is "ch1", so its old saves still load). */
let SAVE_KEY = "city.story.ch1";

function load(): Saved {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) return { done: [], at: null, ...JSON.parse(raw) };
  } catch {
    /* private mode */
  }
  return { done: [], at: null };
}

function save(s: Saved) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(s));
  } catch {
    /* quota */
  }
}

/** The stage actor for a collectable: a crystal of the Frost Crown, or a beach bit. */
const itemKey = (id: string) => (id === "ice" || id === "aurora" || id === "ember" ? `crystal:${id}` : `item:${id}`);

const say = (who: CastId, text: string): SayLine => ({ name: CAST[who].name, emoji: CAST[who].emoji, color: CAST[who].color, text });
const smooth = (k: number) => k * k * (3 - 2 * k);
const v3 = (a: Vec3) => new THREE.Vector3(a[0], a[1], a[2]);

function beaconMesh(): THREE.Group {
  const g = new THREE.Group();
  const col = new THREE.Mesh(
    new THREE.CylinderGeometry(0.9, 0.9, 70, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
  );
  col.position.y = 35;
  g.add(col);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.6, 2.2, 40),
    new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.08;
  g.add(ring);
  g.userData.alwaysDraw = true;
  col.userData.alwaysDraw = true;
  ring.userData.alwaysDraw = true;
  g.visible = false;
  return g;
}

export function createStory(host: StoryHost, chapter: Chapter = CURRENT_CHAPTER): Story {
  SAVE_KEY = `city.story.${chapter.id}`;
  const group = new THREE.Group();
  group.name = "story";
  const stage = createStage();
  group.add(stage.group);
  const voice = createStoryVoice({ muted: () => host.muted?.() ?? false });
  const beacon = beaconMesh();
  group.add(beacon);
  // A soft key light that rides along with a cutscene's camera, so faces read
  // at night. Parked far below the world when no cut is playing.
  const keyLight = new THREE.PointLight(0xe6eeff, 0, 24, 1.3);
  keyLight.position.set(0, -500, 0);
  group.add(keyLight);

  let saved = load();
  const chapterLabel = chapter.id === "ch1" ? `Chapter 1: ${chapter.title}` : chapter.title;
  let mi = -1; // mission index, -1 when not playing
  let si = 0; // step index
  let prevSky: SkyLook | null = null;
  let lastT = 0;
  const player = new THREE.Vector3();
  let camYaw = 0;

  // Per-step state.
  let cut: { cut: Cut; t0: number; fired: number; anchor: Vec3 } | null = null;
  let talkDone = new Set<number>();
  let dialog: { target: number; lines: TalkTarget["lines"]; i: number } | null = null;
  let tagged = new Map<string, number>(); // actor id -> time tagged
  let chase: { id: number | null; seen: boolean; nextTry: number; started: number } | null = null;
  let collected = new Set<number>();
  let escape: { since: number; peak: boolean } | null = null;
  let banner: { title: string; sub: string; until: number } | null = null;
  let objectiveTarget: THREE.Vector3 | null = null;
  let objectiveSub: string | null = null;
  let prompt: string | null = null;
  let promptAct: (() => void) | null = null;
  let devSeek: number | null = null;

  const shotEye = new THREE.Vector3();
  const shotLook = new THREE.Vector3();
  let shotFov = 50;
  let shotPlayer = true;
  const lockAt = new THREE.Vector3();

  // A film-only cut runs as a one-step mission of its own, so nothing is saved or paid.
  let filmOnly: Mission | null = null;
  const mission = (): Mission | null => filmOnly ?? (mi >= 0 ? chapter.missions[mi] : null);
  const step = (): Step | null => mission()?.steps[si] ?? null;

  const api = (anchor: Vec3): CueApi => ({
    stage,
    host,
    anchor,
    put(id: string, at: Vec3, faceTo?: Vec3 | number, mood: Mood = "idle") {
      const a = stage.actor(id);
      if (!a) return;
      a.place(at[0], at[1], at[2], typeof faceTo === "number" ? faceTo : undefined);
      if (Array.isArray(faceTo)) {
        a.face(faceTo[0], faceTo[2]);
        a.root.rotation.y = Math.atan2(faceTo[0] - at[0], faceTo[2] - at[2]);
      }
      a.mood = mood;
    },
  });

  const here = (): Vec3 => [player.x, player.y, player.z];

  function enterStep() {
    const s = step();
    cut = null;
    talkDone = new Set();
    dialog = null;
    chase = null;
    collected = new Set();
    escape = null;
    if (!s) return finishMission();
    if (s.kind === "cut") {
      cut = { cut: s.cut, t0: lastT, fired: 0, anchor: here() };
      runCues(0);
    } else if (s.kind === "tag") {
      tagged = new Map();
      loan(s.loan);
    } else if (s.kind === "chase") {
      loan(s.loan);
      chase = { id: null, seen: false, nextTry: 0, started: lastT };
    } else if (s.kind === "collect") {
      s.items.forEach((it) => api(here()).put(itemKey(it.id), it.at));
    } else if (s.kind === "escape") {
      host.mayhem()?.setHeat(s.stars);
      escape = { since: lastT, peak: true };
    }
  }

  function loan(kinds: GunKind[]) {
    const m = host.mayhem();
    if (!m) return;
    for (const k of kinds) m.give(k);
    m.select(kinds[0]);
    host.toast(`${kinds.map((k) => (k === "paint" ? "🎨 Paintball Marker" : k === "water" ? "💦 Super Soaker" : k)).join(" and ")} on loan`, "Keys 1 to 5 switch, R or click to fire.");
  }

  function nextStep() {
    si++;
    persist();
    enterStep();
  }

  function persist() {
    if (filmOnly) return;
    saved = { ...saved, at: mi >= 0 ? mi : null };
    save(saved);
  }

  function finishMission() {
    const m = mission();
    if (!m) return;
    if (filmOnly) {
      filmOnly = null;
      endStory();
      return;
    }
    if (!saved.done.includes(m.id)) {
      saved.done = [...saved.done, m.id];
      host.earn(m.reward, `Mission complete: ${m.title}`);
    }
    host.sound("fanfare");
    const last = mi === chapter.missions.length - 1;
    banner = {
      title: last && chapter.missions.length > 1 ? `${chapter.title} complete` : `Mission complete: ${m.title}`,
      sub: last ? chapter.next ?? "" : `Next: ${chapter.missions[mi + 1].title}`,
      until: lastT + 5,
    };
    if (last) {
      if (chapter.bonus > 0 && saved.done.length >= chapter.missions.length) host.earn(chapter.bonus, `Chapter bonus: ${chapter.title}`);
      endStory();
      return;
    }
    mi++;
    si = 0;
    persist();
    beginMission(false);
  }

  function beginMission(warp: boolean) {
    const m = mission();
    if (!m) return;
    stage.clear();
    hideSeason();
    if (warp) {
      host.warp(m.start[0], m.start[1], m.start[2]);
      // Our copy of the player's feet is last frame's; a first-step cut anchors (and holds them) here.
      player.set(m.start[0], m.start[1], m.start[2]);
    }
    if (m.sky) host.sky(m.sky);
    m.setup?.(api(here()));
    stage.actor("vibey")!.place(player.x + 1.5, player.y, player.z - 1.5);
    enterStep();
  }

  function endStory() {
    mi = -1;
    si = 0;
    cut = null;
    dialog = null;
    stage.clear();
    hideSeason();
    beacon.visible = false;
    host.folk.engage(null);
    if (prevSky) host.sky(prevSky);
    prevSky = null;
    saved = { ...saved, at: null };
    save(saved);
  }

  function runCues(t: number) {
    if (!cut) return;
    const cues = [...(cut.cut.cues ?? [])].sort((a, b) => a.at - b.at);
    while (cut.fired < cues.length && cues[cut.fired].at <= t) {
      cues[cut.fired].run(api(cut.anchor));
      cut.fired++;
    }
  }

  function cutT(): number {
    if (!cut) return 0;
    return devSeek ?? lastT - cut.t0;
  }

  function lineAt(c: Cut, t: number) {
    let best = null;
    for (const l of c.lines) if (t >= l.at && t < l.at + lineDur(l)) best = l;
    return best;
  }

  function folkPos(id: string): THREE.Vector3 | null {
    const f = host.folk.where().find((p) => p.id === id);
    return f ? new THREE.Vector3(f.x, f.y, f.z) : null;
  }

  function targetPos(t: TalkTarget): THREE.Vector3 | null {
    if (t.folk) return folkPos(t.folk);
    if (t.actor) {
      const a = stage.actor(t.actor);
      return a && a.visible ? a.pos.clone() : null;
    }
    return null;
  }

  function vibeyFollow(dt: number) {
    const v = stage.actor("vibey");
    if (!v) return;
    const home = mission()?.vibeyHome;
    if (home) {
      // Waits where it woke up, turning to watch you.
      if (!v.visible || Math.hypot(v.pos.x - home[0], v.pos.z - home[2]) > 0.5) v.place(home[0], home[1], home[2]);
      v.face(player.x, player.z);
      if (v.mood !== "cheer") v.mood = "idle";
      return;
    }
    const tx = player.x + Math.sin(camYaw + Math.PI / 2) * 1.8 + Math.sin(camYaw) * 1.2;
    const tz = player.z + Math.cos(camYaw + Math.PI / 2) * 1.8 + Math.cos(camYaw) * 1.2;
    const d = Math.hypot(tx - v.pos.x, tz - v.pos.z);
    if (!v.visible || d > 40 || Math.abs(v.pos.y - player.y) > 6) v.place(tx, player.y, tz);
    else {
      v.pos.y += (player.y - v.pos.y) * Math.min(1, dt * 3);
      if (d > 0.6) v.walkTo(tx, tz, Math.min(30, 2 + d * 2.5));
    }
    if (v.mood !== "cheer") v.mood = dialog && dialog.lines[dialog.i]?.who === "vibey" ? "talk" : "idle";
  }

  function updateStep(ctx: StoryCtx): StoryStep | null {
    const s = step();
    objectiveTarget = null;
    objectiveSub = null;
    prompt = null;
    promptAct = null;
    if (!s) return null;
    if (s.kind === "cut" && cut) {
      const t = cutT();
      runCues(t);
      cut.cut.tick?.(api(cut.anchor), t);
      if (t >= cut.cut.dur) {
        nextStep();
        return null;
      }
      lockAt.set(cut.anchor[0], cut.anchor[1], cut.anchor[2]);
      return { lock: lockAt };
    }
    vibeyFollow(ctx.dt);
    if (s.kind === "talk") {
      let best = -1;
      let bestD = Infinity;
      s.targets.forEach((t, i) => {
        if (talkDone.has(i)) return;
        const p = targetPos(t);
        if (!p) return;
        const d = p.distanceTo(player);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      });
      const left = s.targets.length - talkDone.size;
      objectiveSub = s.targets.length > 1 ? `${talkDone.size} of ${s.targets.length} · nearest: ${best >= 0 ? CAST[s.targets[best].who].name : "?"}` : null;
      if (best >= 0) {
        objectiveTarget = targetPos(s.targets[best]);
        if (!dialog && bestD < TALK_RANGE) {
          const t = s.targets[best];
          prompt = `Talk to ${CAST[t.who].name}`;
          promptAct = () => {
            dialog = { target: best, lines: t.lines, i: 0 };
            if (t.folk) host.folk.engage(t.folk);
            const a = t.actor ? stage.actor(t.actor) : null;
            if (a) {
              a.face(player.x, player.z);
              a.mood = "talk";
            }
            host.sound("chime");
          };
        }
      }
      if (left === 0 && !dialog) nextStep();
    } else if (s.kind === "goto") {
      objectiveTarget = v3(s.at);
      const d = Math.hypot(player.x - s.at[0], player.z - s.at[2]);
      objectiveSub = s.hint && d > 80 ? s.hint : null;
      if (d < s.r) {
        host.sound("chime");
        nextStep();
      }
    } else if (s.kind === "tag") {
      let left = 0;
      let nearest: Actor | null = null;
      let nd = Infinity;
      s.actors.forEach((id, i) => {
        const a = stage.actor(id);
        if (!a) return;
        const at = tagged.get(id);
        if (at !== undefined) {
          a.mood = "flop";
          if (ctx.t - at > 3) a.visible = false;
          return;
        }
        left++;
        if (!a.visible) {
          const sp = (CHAPTER1_SABOTEURS[i] ?? [player.x, player.y, player.z]) as Vec3;
          a.place(sp[0], sp[1], sp[2]);
        }
        // Pace a few metres and lob snowballs.
        const ph = Math.sin(ctx.t * 0.4 + i * 1.7);
        const home = CHAPTER1_SABOTEURS[i];
        if (home) a.walkTo(home[0] + ph * 3, home[2] + Math.cos(ctx.t * 0.3 + i) * 2, 1.4);
        a.mood = "point";
        const d = a.pos.distanceTo(player);
        if (d < nd) {
          nd = d;
          nearest = a;
        }
      });
      objectiveSub = `${s.actors.length - left} of ${s.actors.length} tagged`;
      objectiveTarget = nearest ? (nearest as Actor).pos.clone() : null;
      if (left === 0 && [...tagged.values()].every((at) => ctx.t - at > 1.5)) nextStep();
    } else if (s.kind === "chase" && chase) {
      const m = host.mayhem();
      if (m) {
        if (chase.id === null && ctx.t >= chase.nextTry) {
          const before = new Set(m.bads().map((b) => b.id));
          const r = m.summon();
          const after = m.bads();
          const fresh = after.find((b) => !before.has(b.id));
          if (fresh) chase.id = fresh.id;
          else if (r === "full" && after.length) chase.id = after[0].id;
          chase.nextTry = ctx.t + 1.5;
        }
        if (chase.id !== null) {
          const seat = m.seat(chase.id);
          if (seat) {
            chase.seen = true;
            objectiveTarget = new THREE.Vector3(seat.x, seat.y, seat.z);
            const d = Math.hypot(seat.x - player.x, seat.z - player.z);
            const hp = m.debug().bads.find((b) => b.id === chase!.id)?.hp;
            objectiveSub = `${Math.round(d)} m away${hp !== undefined ? ` · car ${Math.max(0, Math.round(hp))}%` : ""} · ram it, paint it, soak it`;
          } else if (chase.seen) {
            host.sound("coin");
            nextStep();
          }
        } else objectiveSub = "Here he comes...";
      }
    } else if (s.kind === "collect") {
      let left = 0;
      let nearD = Infinity;
      s.items.forEach((it, i) => {
        if (collected.has(i)) return;
        left++;
        const a = stage.actor(itemKey(it.id));
        if (a && !a.visible) a.place(it.at[0], it.at[1], it.at[2]);
        if (a) a.root.rotation.y = ctx.t * 1.5;
        const d = Math.hypot(player.x - it.at[0], player.z - it.at[2]);
        if (d < nearD) {
          nearD = d;
          objectiveTarget = v3(it.at);
        }
        if (Math.hypot(player.x - it.at[0], player.z - it.at[2]) < 2.4 && Math.abs(player.y - it.at[1]) < 3) {
          collected.add(i);
          if (a) a.visible = false;
          host.sound("coin");
          if (it.name) host.toast(`✨ ${it.name}`, `${collected.size} of ${s.items.length}`);
          else host.toast("💎 Got it!", `The ${it.id === "ice" ? "Ice" : it.id === "aurora" ? "Aurora" : "Ember"} crystal of the Frost Crown.`);
        }
      });
      objectiveSub = s.items.length > 1 ? `${collected.size} of ${s.items.length}` : null;
      if (left === 0) nextStep();
    } else if (s.kind === "escape" && escape) {
      const m = host.mayhem();
      const heat = m?.debug().heat ?? 0;
      const stars = heat < 0.05 ? 0 : Math.ceil(heat - 0.001);
      objectiveSub = stars > 0 ? `${"★".repeat(stars)} · stay out of sight and they give up` : "Clear!";
      if (stars === 0 && ctx.t - escape.since > 2) {
        host.sound("chime");
        nextStep();
      }
    }
    return null;
  }

  const story: Story = {
    group,
    update(ctx) {
      lastT = ctx.t;
      player.copy(ctx.player);
      camYaw = ctx.camYaw;
      // Whoever's line is up moves their mouth: a cut's timed lines, or the
      // line on screen in a conversation.
      const cutLine = cut ? lineAt(cut.cut, cutT()) : null;
      const speaking = cut ? cutLine?.who : dialog ? dialog.lines[dialog.i]?.who : null;
      stage.speak(speaking ?? null);
      // And says it out loud, when the line has a recorded take.
      if (cut) {
        voice.preload(cut.cut.id, cut.cut.lines.length);
        voice.line(cut.cut.id, cutLine ? cut.cut.lines.indexOf(cutLine) : null);
      } else voice.line(null, null);
      stage.update(ctx.t, ctx.dt);
      if (banner && ctx.t > banner.until) banner = null;
      if (mi < 0) {
        beacon.visible = false;
        return null;
      }
      const r = updateStep(ctx);
      if (objectiveTarget && !cut) {
        beacon.visible = true;
        beacon.position.copy(objectiveTarget);
        beacon.scale.setScalar(1);
      } else beacon.visible = false;
      return r;
    },
    cameraShot() {
      if (!cut) {
        if (keyLight.intensity) {
          keyLight.intensity = 0;
          keyLight.position.set(0, -500, 0);
        }
        return null;
      }
      const c = cut.cut;
      const t = Math.min(cutT(), c.dur);
      let i = 0;
      for (let k = 0; k < c.shots.length; k++) if (c.shots[k].at <= t) i = k;
      const s = c.shots[i];
      if (!s) return null;
      const end = c.shots[i + 1]?.at ?? c.dur;
      const k = smooth(Math.min(1, Math.max(0, (t - s.at) / Math.max(0.01, end - s.at))));
      const e2 = s.eye2 ?? s.eye;
      const l2 = s.look2 ?? s.look;
      shotEye.set(s.eye[0] + (e2[0] - s.eye[0]) * k, s.eye[1] + (e2[1] - s.eye[1]) * k, s.eye[2] + (e2[2] - s.eye[2]) * k);
      shotLook.set(s.look[0] + (l2[0] - s.look[0]) * k, s.look[1] + (l2[1] - s.look[1]) * k, s.look[2] + (l2[2] - s.look[2]) * k);
      const custom = s.cam?.(k, t);
      if (custom) {
        shotEye.set(custom.eye[0], custom.eye[1], custom.eye[2]);
        shotLook.set(custom.look[0], custom.look[1], custom.look[2]);
      }
      if (s.rel) {
        shotEye.x += cut.anchor[0];
        shotEye.y += cut.anchor[1];
        shotEye.z += cut.anchor[2];
        shotLook.x += cut.anchor[0];
        shotLook.y += cut.anchor[1];
        shotLook.z += cut.anchor[2];
      }
      shotFov = custom?.fov ?? s.fov ?? 50;
      shotPlayer = c.player !== false;
      keyLight.position.copy(shotLook).lerp(shotEye, 0.45);
      keyLight.position.y += 2.2;
      keyLight.intensity = 38;
      return { eye: shotEye, look: shotLook, fov: shotFov, label: "", fade: 0, player: shotPlayer };
    },
    act() {
      if (mi < 0) return false;
      if (cut) {
        // Skip: land every cue so the actors end where the scene left them.
        runCues(Infinity);
        cut = null;
        devSeek = null;
        nextStep();
        return true;
      }
      if (dialog) {
        dialog.i++;
        if (dialog.i >= dialog.lines.length) {
          const s = step();
          if (s?.kind === "talk") {
            const t = s.targets[dialog.target];
            if (t.folk) host.folk.engage(null);
            const a = t.actor ? stage.actor(t.actor) : null;
            if (a) a.mood = "idle";
          }
          talkDone.add(dialog.target);
          dialog = null;
        }
        return true;
      }
      if (promptAct) {
        promptAct();
        return true;
      }
      return false;
    },
    start(i) {
      voice.unlock();
      if (mi < 0) prevSky = host.currentSky();
      mi = Math.max(0, Math.min(chapter.missions.length - 1, i));
      si = 0;
      banner = null;
      persist();
      beginMission(true);
    },
    stop() {
      endStory();
    },
    reset() {
      endStory();
      saved = { done: [], at: null };
      save(saved);
    },
    ui() {
      const m = mission();
      const s = step();
      let cutUi: StoryUi["cut"] = null;
      if (cut) {
        const t = cutT();
        const l = lineAt(cut.cut, t);
        cutUi = {
          card: cut.cut.card && t < 3.6 ? cut.cut.card : null,
          line: l ? say(l.who, l.text) : null,
        };
      }
      let arrow: number | null = null;
      let dist: number | null = null;
      if (objectiveTarget && !cut) {
        const bearing = Math.atan2(objectiveTarget.x - player.x, objectiveTarget.z - player.z);
        arrow = bearing - (camYaw + Math.PI);
        dist = Math.round(Math.hypot(objectiveTarget.x - player.x, objectiveTarget.z - player.z));
      }
      const dl = dialog ? dialog.lines[dialog.i] : null;
      return {
        active: mi >= 0,
        chapter: chapterLabel,
        mission: m ? m.title : null,
        missionNo: mi + 1,
        objective: s && s.kind !== "cut" ? s.label : null,
        sub: objectiveSub,
        arrow,
        dist,
        cut: cutUi,
        dialog: dl && dialog ? { ...say(dl.who, dl.text), i: dialog.i, n: dialog.lines.length } : null,
        prompt: dialog ? null : prompt,
        banner: banner ? { title: banner.title, sub: banner.sub } : null,
      };
    },
    menu() {
      const done = saved.done;
      const next = chapter.missions.findIndex((m) => !done.includes(m.id));
      return {
        chapter: chapterLabel,
        blurb: chapter.blurb,
        missions: chapter.missions.map((m) => ({ id: m.id, title: m.title, blurb: m.blurb, done: done.includes(m.id) })),
        current: mi >= 0 ? mi : null,
        next: next < 0 ? 0 : next,
        complete: next < 0,
      };
    },
    targets() {
      const s = step();
      if (!s || s.kind !== "tag" || cut) return [];
      const out: Array<{ x: number; y: number; z: number; hit(kind: GunKind): void }> = [];
      for (const id of s.actors) {
        if (tagged.has(id)) continue;
        const a = stage.actor(id);
        if (!a || !a.visible) continue;
        out.push({
          x: a.pos.x,
          y: a.pos.y,
          z: a.pos.z,
          hit: () => {
            if (tagged.has(id)) return;
            tagged.set(id, lastT);
            host.sound("splash");
            const n = tagged.size;
            host.toast(n >= s.actors.length ? "🎨 That's all of them!" : `🎨 Tagged! ${n} of ${s.actors.length}`);
          },
        });
      }
      return out;
    },
    dev: {
      start: (i: number) => story.start(i),
      skip: () => story.act(),
      /** Play a cut on its own, for filming. `at` places the player first. */
      playCut(id: string, at?: Vec3) {
        const own = chapter.missions.flatMap((m) => m.steps).find((s): s is Extract<Step, { kind: "cut" }> => s.kind === "cut" && s.cut.id === id)?.cut;
        const film = own ? undefined : FILM_CUTS[id];
        const c = own ?? CUTS[id] ?? film;
        if (!c) return false;
        if (at) host.warp(at[0], at[1], at[2]);
        if (mi < 0) prevSky = host.currentSky();
        hideSeason();
        if (film) {
          filmOnly = { id: `film:${id}`, title: "", blurb: "", reward: 0, start: [0, 0, 0], steps: [{ kind: "cut", cut: film }] };
          mi = 0;
          si = 0;
          stage.clear();
          cut = { cut: film, t0: lastT, fired: 0, anchor: at ?? here() };
          runCues(0);
          return true;
        }
        filmOnly = null;
        mi = Math.max(0, chapter.missions.findIndex((m) => m.steps.some((s) => s.kind === "cut" && s.cut.id === id)));
        si = chapter.missions[mi].steps.findIndex((s) => s.kind === "cut" && s.cut.id === id);
        stage.clear();
        const sky = chapter.missions[mi].sky;
        if (sky) host.sky(sky);
        cut = { cut: c, t0: lastT, fired: 0, anchor: at ?? here() };
        runCues(0);
        return true;
      },
      /** Pin the cut clock (null to let it run). */
      seek(t: number | null) {
        devSeek = t;
      },
      actor: (id: string) => {
        const a = stage.actor(id);
        return a ? { at: a.pos.toArray(), visible: a.visible, mood: a.mood } : null;
      },
      tagAll: () => story.targets().forEach((t) => t.hit("paint")),
      warpToObjective() {
        if (objectiveTarget) host.warp(objectiveTarget.x + 1, objectiveTarget.y + 0.4, objectiveTarget.z + 1);
        return objectiveTarget?.toArray() ?? null;
      },
      state: () => ({ mi, si, step: step()?.kind ?? null, cut: cut ? { id: cut.cut.id, t: cutT() } : null, dialog: !!dialog, saved }),
    },
    dispose() {
      voice.dispose();
      stage.dispose();
      beacon.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.geometry.dispose();
          (m.material as THREE.Material).dispose();
        }
      });
    },
  };
  return story;
}
