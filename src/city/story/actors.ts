/**
 * Story Mode's cast, built in code.
 *
 * Everybody the story needs that the city does not already have: Vibey (the
 * same GLB the plaza uses, with a procedural stand-in until it loads), Chief
 * Brightwater, Mad Mort and Lunatic Linda (Cannon Chase's own models), the
 * Orange Crew in their jumpsuits, the three penguin generals, a crowd of
 * extra penguins and the three crystals of the Frost Crown.
 *
 * An actor is placed and posed by whoever is running the scene (a cutscene,
 * a mission step); the stage only animates what it is told: an idle bob, a
 * walk cycle while it moves, a talk bounce while its line is up, a cheer.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { buildMort } from "@/cannonrun/models";
import { blankPose, createFlock, type PenguinPose } from "@/city/snow/penguins";
import { CHARACTERS } from "@/lib/characters";
import { loadCharacterRig, type CharacterRig } from "@/lib/characterRig";
import type { CastId } from "./cast";

export type Mood =
  | "idle"
  | "talk"
  | "cheer"
  | "flop"
  | "run"
  | "point"
  /** Gestures Vibey has real clips for; everybody else treats them as their nearest mood. */
  | "wave"
  | "thumbs"
  | "jump"
  | "dance"
  | "yes"
  | "no"
  | "throw"
  | "sit";

/**
 * A mouth that moves like speech rather than like a metronome: syllables at
 * about six a second, louder and softer words, and a breath every so often.
 * `seed` keeps two people talking over each other out of step.
 */
export function mouthAt(t: number, seed = 0): number {
  const syl = Math.max(0, Math.sin(t * 13 + seed + Math.sin(t * 3.1 + seed) * 1.6));
  const word = 0.55 + 0.45 * Math.abs(Math.sin(t * 4.7 + seed * 1.3));
  const breath = Math.sin(t * 1.9 + seed * 2.1) > -0.75 ? 1 : 0.1;
  return Math.min(1, syl * word * breath * 1.25);
}

export interface Actor {
  id: CastId | string;
  root: THREE.Object3D;
  /** Height of the head, for camera framing. */
  head: number;
  visible: boolean;
  mood: Mood;
  place(x: number, y: number, z: number, yaw?: number): void;
  /** Ease toward this spot at `speed` m/s; the walk cycle runs while it moves. */
  walkTo(x: number, z: number, speed?: number): void;
  face(x: number, z: number): void;
  readonly pos: THREE.Vector3;
  /** Which way it faces, radians about y (0 is +z). */
  readonly yaw: number;
  /** Put it exactly here this frame, walking if `moving` (a path driven by the cut clock). */
  track(x: number, y: number, z: number, moving: boolean): void;
  /** Resize (penguins only: a chick, a giant). Reset by `clear()`. */
  resize?(s: number): void;
  /** Its line is up: the mouth moves. Set every frame by the engine from the cut's lines. */
  speaking: boolean;
}

interface Limbs {
  armL?: THREE.Object3D;
  armR?: THREE.Object3D;
  legL?: THREE.Object3D;
  legR?: THREE.Object3D;
  head?: THREE.Object3D;
  /** A mouth that opens on its y scale. */
  mouth?: THREE.Object3D;
}

const mat = (c: number, r = 0.8, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color: c, roughness: r, ...extra });

function part(g: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  g.add(mesh);
  return mesh;
}

/** A simple person: legs and arms hang from pivots so they can swing. Feet at 0, facing +z. */
function person(o: { suit: number; skin?: number; shoes?: number; big?: number; hat?: (head: THREE.Group) => void; extra?: (root: THREE.Group) => void }): { root: THREE.Group; limbs: Limbs } {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.scale.setScalar(o.big ?? 1);
  root.add(body);
  const suit = mat(o.suit, 0.75);
  const skin = mat(o.skin ?? 0xd9a77e);
  const shoe = mat(o.shoes ?? 0x1b1a19);
  const leg = (sx: number) => {
    const p = new THREE.Group();
    p.position.set(sx * 0.13, 0.72, 0);
    part(p, new THREE.BoxGeometry(0.18, 0.66, 0.22), suit, 0, -0.33, 0);
    part(p, new THREE.BoxGeometry(0.2, 0.1, 0.3), shoe, 0, -0.67, 0.04);
    body.add(p);
    return p;
  };
  const arm = (sx: number) => {
    const p = new THREE.Group();
    p.position.set(sx * 0.33, 1.36, 0);
    part(p, new THREE.BoxGeometry(0.14, 0.5, 0.16), suit, 0, -0.25, 0);
    part(p, new THREE.SphereGeometry(0.075, 10, 8), skin, 0, -0.55, 0);
    body.add(p);
    return p;
  };
  const legL = leg(1);
  const legR = leg(-1);
  part(body, new THREE.BoxGeometry(0.52, 0.7, 0.3), suit, 0, 1.05, 0);
  const armL = arm(1);
  const armR = arm(-1);
  const head = new THREE.Group();
  head.position.set(0, 1.58, 0);
  body.add(head);
  part(head, new THREE.SphereGeometry(0.2, 16, 12), skin, 0, 0, 0);
  const eye = new THREE.MeshBasicMaterial({ color: 0x111111 });
  for (const sx of [-0.07, 0.07]) part(head, new THREE.SphereGeometry(0.028, 8, 6), eye, sx, 0.03, 0.18);
  const mouth = part(head, new THREE.BoxGeometry(0.09, 0.05, 0.02), mat(0x3a1414, 0.9), 0, -0.08, 0.18);
  mouth.castShadow = false;
  mouth.scale.y = 0.25;
  o.hat?.(head);
  o.extra?.(body);
  return { root, limbs: { armL, armR, legL, legR, head, mouth } };
}

function chiefBody() {
  return person({
    suit: 0x1d2c4f,
    skin: 0xa8714f,
    hat: (h) => {
      const cap = mat(0x14203a, 0.6);
      part(h, new THREE.CylinderGeometry(0.22, 0.22, 0.12, 18), cap, 0, 0.15, 0);
      const brim = part(h, new THREE.BoxGeometry(0.34, 0.03, 0.18), mat(0x0c1324, 0.5), 0, 0.1, 0.15);
      brim.rotation.x = 0.15;
      part(h, new THREE.BoxGeometry(0.08, 0.08, 0.02), mat(0xffd24a, 0.3, { metalness: 0.7, emissive: 0x332200 }), 0, 0.17, 0.22);
    },
    extra: (b) => {
      // Badge, belt and a tie: reads as police from across the plaza.
      part(b, new THREE.BoxGeometry(0.08, 0.1, 0.02), mat(0xffd24a, 0.3, { metalness: 0.7, emissive: 0x332200 }), 0.13, 1.25, 0.16);
      part(b, new THREE.BoxGeometry(0.54, 0.07, 0.32), mat(0x0a0a0a, 0.5), 0, 0.74, 0);
      part(b, new THREE.BoxGeometry(0.06, 0.3, 0.02), mat(0x0a0a0a, 0.5), 0, 1.2, 0.16);
    },
  });
}

/** The Orange Crew: jumpsuits, and a hat each so they read apart. */
function crewBody(n: number) {
  const hats: Array<(h: THREE.Group) => void> = [
    // Hubcap Hank: black beanie.
    (h) => part(h, new THREE.SphereGeometry(0.21, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), mat(0x141414), 0, 0.03, 0),
    // Rusty Ray: bald, shades.
    (h) => part(h, new THREE.BoxGeometry(0.3, 0.06, 0.04), mat(0x050505, 0.2), 0, 0.04, 0.19),
    // Plain crew: orange cap.
    (h) => {
      part(h, new THREE.SphereGeometry(0.21, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.45), mat(0xd25400), 0, 0.04, 0);
      part(h, new THREE.BoxGeometry(0.26, 0.03, 0.16), mat(0xd25400), 0, 0.08, 0.16);
    },
  ];
  return person({ suit: 0xff7a1a, big: n === 1 ? 1.18 : 1, hat: hats[Math.min(n, 2)] });
}

/** What Vibey's body is told each frame. */
interface VibeyDrive {
  t: number;
  dt: number;
  mood: Mood;
  /** Ground speed this frame, m/s. */
  speed: number;
  /** 0..1 mouth open. */
  mouth: number;
}

/** Which of the GLB's clips plays for a mood, and how. */
const VIBEY_CLIPS: Partial<Record<Mood, { clip: string; once?: boolean }>> = {
  cheer: { clip: "Dance" },
  dance: { clip: "Dance" },
  point: { clip: "Wave" },
  wave: { clip: "Wave" },
  thumbs: { clip: "ThumbsUp" },
  jump: { clip: "Jump" },
  yes: { clip: "Yes" },
  no: { clip: "No" },
  throw: { clip: "Punch" },
  sit: { clip: "Sitting", once: true },
  flop: { clip: "Death", once: true },
};

/**
 * Vibey: the plaza's robot GLB (three's RobotExpressive), on its own two feet
 * and played with its own clips: Idle, Walking and Running from the ground
 * speed, and a gesture per mood. Its face has an "open mouth" morph
 * (Surprised), which is what moves when it talks. A procedural stand-in
 * stands there until the file arrives.
 */
function vibeyBody(): { root: THREE.Group; limbs: Limbs; drive: (d: VibeyDrive) => void } {
  const root = new THREE.Group();
  const holder = new THREE.Group();
  root.add(holder);
  const stand = new THREE.Group();
  holder.add(stand);
  part(stand, new THREE.BoxGeometry(0.7, 0.6, 0.55), mat(0xf4f6fb, 0.35), 0, 0.9, 0);
  part(stand, new THREE.BoxGeometry(0.4, 0.6, 0.3), mat(0xd9dde6, 0.4), 0, 0.3, 0);
  const face = part(stand, new THREE.PlaneGeometry(0.5, 0.34), new THREE.MeshBasicMaterial({ color: 0x0d1b2a }), 0, 0.92, 0.28);
  face.castShadow = false;
  for (const sx of [-0.11, 0.11]) {
    const e = part(face, new THREE.CircleGeometry(0.05, 14), new THREE.MeshBasicMaterial({ color: 0x2dd4a8, toneMapped: false }), sx, 0.02, 0.001);
    e.castShadow = false;
  }
  let mixer: THREE.AnimationMixer | null = null;
  const actions = new Map<string, THREE.AnimationAction>();
  let current: THREE.AnimationAction | null = null;
  let headBone: THREE.Object3D | null = null;
  let headOff = 0;
  const mouths: Array<{ m: THREE.Mesh; i: number }> = [];
  new GLTFLoader().load(
    "/models/vibey.glb",
    (gltf) => {
      const model = gltf.scene;
      model.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      model.scale.setScalar(1.5 / Math.max(size.x, size.y, size.z, 0.001));
      model.updateMatrixWorld(true);
      const scaled = new THREE.Box3().setFromObject(model);
      model.position.y = -scaled.min.y;
      model.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.castShadow = true;
          const i = m.morphTargetDictionary?.Surprised;
          if (i !== undefined && m.morphTargetInfluences) mouths.push({ m, i });
        }
        if ((o as THREE.Bone).isBone && o.name === "Head") headBone = o;
      });
      mixer = new THREE.AnimationMixer(model);
      for (const clip of gltf.animations) actions.set(clip.name, mixer.clipAction(clip));
      holder.remove(stand);
      holder.add(model);
    },
    undefined,
    () => {
      /* keep the stand-in */
    },
  );
  const play = (name: string, once: boolean, timeScale: number) => {
    const next = actions.get(name) ?? actions.get("Idle");
    if (!next) return;
    next.timeScale = timeScale;
    if (next === current) return;
    next.reset();
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = once;
    next.fadeIn(0.25).play();
    current?.fadeOut(0.25);
    current = next;
  };
  const drive = (d: VibeyDrive) => {
    if (!mixer) {
      // The stand-in: a little bob so it is not a statue.
      stand.position.y = Math.abs(Math.sin(d.t * (d.speed > 0.1 ? 9 : 1.6))) * (d.speed > 0.1 ? 0.06 : 0.02);
      stand.rotation.x = d.mouth * 0.05;
      return;
    }
    const g = VIBEY_CLIPS[d.mood];
    if (d.mood === "flop") play("Death", true, 1);
    else if (d.speed > 0.15) {
      const run = d.mood === "run" || d.speed > 3.2;
      play(run ? "Running" : "Walking", false, run ? THREE.MathUtils.clamp(d.speed / 5, 0.7, 1.6) : THREE.MathUtils.clamp(d.speed / 1.5, 0.6, 1.7));
    } else if (g) play(g.clip, !!g.once, 1);
    else play("Idle", false, 1);
    // Take last frame's nod off before the mixer runs, so a bone the clip
    // does not drive never accumulates it.
    if (headBone) headBone.rotation.x -= headOff;
    mixer.update(d.dt);
    headOff = d.mouth > 0 ? Math.sin(d.t * 6.3) * 0.07 + d.mouth * 0.05 : 0;
    if (headBone) headBone.rotation.x += headOff;
    for (const { m, i } of mouths) m.morphTargetInfluences![i] = d.mouth * 0.85;
  };
  return { root, limbs: {}, drive };
}

function mortBody(linda: boolean): { root: THREE.Group; limbs: Limbs } {
  const m = buildMort(linda);
  return { root: m.root, limbs: { armL: m.armL, armR: m.armR, legL: m.legL, legR: m.legR, head: m.head } };
}

/**
 * The Vibe Squad: roster characters (`src/lib/characters.ts`), loaded with the
 * shared rig so they walk and idle exactly as they do when a player picks
 * them. Half of them are built in code (empty url) and appear at once.
 */
export const SQUAD: Record<string, { char: string; height: number }> = {
  pip: { char: "pip", height: 1.1 },
  scrap: { char: "scrap", height: 1.3 },
  ovoid: { char: "ovoid", height: 1.4 },
  toadstool: { char: "toadstool", height: 1.0 },
  cow: { char: "Cow", height: 1.7 },
  pug: { char: "Pug", height: 0.9 },
  wizard: { char: "Wizard", height: 1.8 },
  bones: { char: "Pirate_Skeleton_Headless", height: 1.6 },
  dusty: { char: "Cowboy_Male", height: 1.8 },
};

function rigBody(char: string, height: number): { root: THREE.Group; limbs: Limbs; rig: () => CharacterRig | null } {
  const root = new THREE.Group();
  const limbs: Limbs = {};
  let rig: CharacterRig | null = null;
  const spec = CHARACTERS.find((c) => c.id === char);
  if (spec) {
    loadCharacterRig({ url: spec.url, id: spec.id }, { height })
      .then((r) => {
        rig = r;
        root.add(r.object);
        // The head, so it can nod along with its lines: a bone called
        // "...Head" in a GLB, or a part called head in one built in code.
        let best: THREE.Object3D | null = null;
        r.object.traverse((o) => {
          const n = o.name.toLowerCase();
          if (best || /end|top|neck/.test(n)) return;
          if (((o as THREE.Bone).isBone && /head$/.test(n)) || n === "head") best = o;
        });
        if (best) limbs.head = best;
      })
      .catch(() => {
        /* leave the slot empty rather than break the scene */
      });
  }
  return { root, limbs, rig: () => rig };
}

/** The three crystals of the Frost Crown. */
export const CRYSTAL_COLORS = { ice: 0x6fc8ff, aurora: 0xb36bff, ember: 0xff7a2e } as const;
export type CrystalId = keyof typeof CRYSTAL_COLORS;

function crystalBody(c: CrystalId): THREE.Group {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: CRYSTAL_COLORS[c], emissive: CRYSTAL_COLORS[c], emissiveIntensity: 1.6, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.92 });
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.35, 0), m);
  gem.scale.set(1, 1.6, 1);
  gem.position.y = 1.2;
  g.add(gem);
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({ color: CRYSTAL_COLORS[c], transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, map: haloTex() }),
  );
  halo.scale.setScalar(2.6);
  halo.position.y = 1.2;
  g.add(halo);
  return g;
}

/** Beach finds for First Light: things Vibey can build with. Glowing a little, so they read at night. */
export const BITS = {
  driftwood: { color: 0x9a6b3f, glow: 0xffc27a },
  shell: { color: 0xffc9d6, glow: 0xffd6e2 },
  seaglass: { color: 0x5fe3b0, glow: 0x5fe3b0 },
} as const;
export type BitId = keyof typeof BITS;

function bitBody(b: BitId): THREE.Group {
  const g = new THREE.Group();
  const { color, glow } = BITS[b];
  const m = new THREE.MeshStandardMaterial({ color, emissive: glow, emissiveIntensity: b === "seaglass" ? 1.4 : 0.45, roughness: b === "seaglass" ? 0.15 : 0.8 });
  let mesh: THREE.Mesh;
  if (b === "driftwood") {
    mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.9, 7), m);
    mesh.rotation.z = Math.PI / 2.3;
  } else if (b === "shell") {
    mesh = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.32, 9), m);
    mesh.rotation.x = 0.4;
  } else {
    mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), m);
  }
  mesh.position.y = 0.7;
  mesh.scale.setScalar(1.7);
  mesh.userData.alwaysDraw = true;
  g.add(mesh);
  const h = new THREE.Sprite(new THREE.SpriteMaterial({ color: glow, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, map: haloTex() }));
  h.scale.setScalar(2.6);
  h.position.y = 0.7;
  g.add(h);
  return g;
}

let halo: THREE.Texture | null = null;
function haloTex(): THREE.Texture {
  if (halo) return halo;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d")!;
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(0.4, "rgba(255,255,255,0.35)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = gr;
  x.fillRect(0, 0, 64, 64);
  halo = new THREE.CanvasTexture(c);
  return halo;
}

/** Penguin generals and a crowd, drawn by one instanced flock. */
const GENERAL_COLORS: Record<string, number> = { frostbeak: 0x3fa4ff, shimmer: 0xb36bff, cinder: 0xff7a2e };
const CROWD = 18;
/** Flock slots before the crowd: three generals and the Grand Inspector. */
const LEADS = 4;

export interface Stage {
  group: THREE.Group;
  actor(id: string): Actor | null;
  /** Every actor hidden and stood still. */
  clear(): void;
  update(t: number, dt: number): void;
  /** Whose line is up (a cast id, "legion" for the crowd, or null): that mouth moves. */
  speak(id: string | null): void;
  /** A crowd penguin: index 0..CROWD-1. */
  crowd(i: number): Actor;
  readonly crowdSize: number;
  dispose(): void;
}

export function createStage(): Stage {
  const group = new THREE.Group();
  group.name = "story-stage";
  const actors = new Map<string, Actor & { tick(t: number, dt: number): void }>();
  const flock = createFlock(LEADS + CROWD);
  group.add(flock.group);
  const poses: PenguinPose[] = [];
  for (let i = 0; i < LEADS + CROWD; i++) poses.push(blankPose());

  let speaker: string | null = null;
  let seedN = 0;
  const make = (id: string, body: { root: THREE.Object3D; limbs: Limbs; rig?: () => CharacterRig | null; drive?: (d: VibeyDrive) => void }, head: number) => {
    const seed = (seedN++ * 2.39) % 6.28;
    const { root, limbs } = body;
    root.visible = false;
    group.add(root);
    const pos = new THREE.Vector3();
    const goal = new THREE.Vector3();
    let walking = false;
    let speed = 2;
    let phase = 0;
    let yaw = 0;
    let tracked = 0;
    let trackedDist = 0;
    let headOff = 0;
    const a: Actor & { tick(t: number, dt: number): void } = {
      id,
      speaking: false,
      root,
      head,
      get visible() {
        return root.visible;
      },
      set visible(v: boolean) {
        root.visible = v;
      },
      mood: "idle",
      pos,
      get yaw() {
        return root.rotation.y;
      },
      place(x, y, z, yw) {
        pos.set(x, y, z);
        goal.set(x, y, z);
        walking = false;
        if (yw !== undefined) yaw = yw;
        root.rotation.y = yaw;
        root.position.copy(pos);
        root.visible = true;
      },
      walkTo(x, z, s = 2) {
        goal.set(x, pos.y, z);
        speed = s;
        walking = true;
        root.visible = true;
      },
      track(x, y, z, mv) {
        const d = Math.hypot(x - pos.x, z - pos.z);
        if (d > 1e-4 && mv) {
          yaw = Math.atan2(x - pos.x, z - pos.z);
          phase += Math.min(d, 1) * 3.2;
        }
        pos.set(x, y, z);
        goal.copy(pos);
        walking = false;
        tracked = mv ? 1 : 0;
        if (mv) trackedDist += Math.min(d, 2);
        root.visible = true;
      },
      face(x, z) {
        yaw = Math.atan2(x - pos.x, z - pos.z);
      },
      tick(t, dt) {
        if (!root.visible) return;
        let moving = tracked;
        let dist = trackedDist;
        tracked = 0;
        trackedDist = 0;
        if (walking) {
          const dx = goal.x - pos.x;
          const dz = goal.z - pos.z;
          const d = Math.hypot(dx, dz);
          if (d < 0.05) walking = false;
          else {
            const step = Math.min(d, speed * dt);
            pos.x += (dx / d) * step;
            pos.z += (dz / d) * step;
            yaw = Math.atan2(dx, dz);
            moving = Math.min(1, speed / 2);
            phase += step * 3.2;
            dist += step;
          }
        }
        // Turn smoothly toward yaw.
        let dy = yaw - root.rotation.y;
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
        root.rotation.y += dy * Math.min(1, dt * 8);
        const m = a.mood;
        const talking = a.speaking || speaker === id || m === "talk";
        const mouth = talking ? mouthAt(t, seed) : 0;
        if (body.drive) {
          body.drive({ t, dt, mood: m, speed: moving ? Math.max(0.5, dist / Math.max(dt, 1e-3)) : 0, mouth });
          // Vibey's Death clip lies it down itself.
          root.position.set(pos.x, pos.y, pos.z);
          return;
        }
        const rg = body.rig?.();
        if (rg) {
          // Standing still to talk; the old 15% walk read as marching on the spot.
          rg.setLocomotion(moving ? 1 : 0);
          if (limbs.head) limbs.head.rotation.x -= headOff;
          rg.update(dt);
        }
        const swing = moving ? Math.sin(phase) * 0.7 : 0;
        if (limbs.legL) limbs.legL.rotation.x = swing;
        if (limbs.legR) limbs.legR.rotation.x = -swing;
        const talk = talking ? Math.sin(t * 2.6 + seed) * 0.25 : 0;
        const cheer = m === "cheer" || m === "dance" || m === "jump";
        if (limbs.armL) limbs.armL.rotation.x = cheer ? -2.8 + Math.sin(t * 10) * 0.3 : -swing * 0.8 + talk * 0.5;
        if (limbs.armR)
          limbs.armR.rotation.x =
            cheer ? -2.8 + Math.sin(t * 10 + 1) * 0.3 : m === "point" || m === "wave" ? -1.5 : m === "throw" ? -2.6 * Math.sin(((t * 0.8) % 1) * Math.PI) : talking ? -0.45 + talk : swing * 0.8;
        if (limbs.mouth) limbs.mouth.scale.y = 0.25 + mouth * 1.6;
        if (limbs.head) {
          // A nod on the stressed syllables and a slow turn between thoughts.
          headOff = talking ? Math.sin(t * 6.3 + seed) * 0.06 + mouth * 0.04 : 0;
          if (rg) limbs.head.rotation.x += headOff;
          else {
            limbs.head.rotation.x = headOff;
            limbs.head.rotation.y = talking ? Math.sin(t * 0.9 + seed) * 0.18 : 0;
          }
        }
        // Fall over quickly; get back up over about half a second rather than snapping upright.
        root.rotation.z = m === "flop" ? Math.min(Math.PI / 2, root.rotation.z + dt * 6) : Math.max(0, root.rotation.z - dt * 3);
        root.position.set(pos.x, pos.y + (cheer ? Math.abs(Math.sin(t * 8)) * 0.12 : 0), pos.z);
      },
    };
    actors.set(id, a);
    return a;
  };

  make("vibey", vibeyBody(), 1.4);
  make("chief", chiefBody(), 1.6);
  make("mort", mortBody(false), 1.85);
  make("linda", mortBody(true), 1.85);
  make("hank", crewBody(0), 1.6);
  make("ray", crewBody(1), 1.9);
  for (let i = 0; i < 5; i++) make(`crew${i}`, crewBody(2), 1.6);
  for (const [id, sq] of Object.entries(SQUAD)) make(id, rigBody(sq.char, sq.height), sq.height);
  for (const c of Object.keys(CRYSTAL_COLORS) as CrystalId[]) make(`crystal:${c}`, { root: crystalBody(c), limbs: {} }, 1.2);
  for (const b of Object.keys(BITS) as BitId[]) make(`item:${b}`, { root: bitBody(b), limbs: {} }, 0.8);

  // Penguins live in the flock; an Actor wraps each pose.
  const sizes = new Map<string, number>();
  const penguin = (id: string, i: number, color: number, crown: boolean, scale: number) => {
    sizes.set(id, scale);
    const p = poses[i];
    p.color = color;
    p.crown = crown;
    p.scale = scale;
    const pos = new THREE.Vector3(0, -999, 0);
    const goal = new THREE.Vector3();
    let walking = false;
    let speed = 1.2;
    let on = false;
    let tracked = 0;
    const holder = new THREE.Object3D();
    const seed = (i * 1.73) % 6.28;
    const a: Actor & { tick(t: number, dt: number): void } = {
      id,
      speaking: false,
      root: holder,
      head: 1.1 * scale,
      get visible() {
        return on;
      },
      set visible(v: boolean) {
        on = v;
      },
      mood: "idle",
      pos,
      get yaw() {
        return p.yaw;
      },
      resize(k) {
        p.scale = k;
        a.head = 1.1 * k;
      },
      place(x, y, z, yw) {
        pos.set(x, y, z);
        goal.copy(pos);
        walking = false;
        if (yw !== undefined) p.yaw = yw;
        on = true;
      },
      walkTo(x, z, s = 1.2) {
        goal.set(x, pos.y, z);
        speed = s;
        walking = true;
        on = true;
      },
      track(x, y, z, mv) {
        const d = Math.hypot(x - pos.x, z - pos.z);
        if (d > 1e-4 && mv) {
          p.yaw = Math.atan2(x - pos.x, z - pos.z);
          p.phase += Math.min(d, 1) * 6;
        }
        pos.set(x, y, z);
        goal.copy(pos);
        walking = false;
        tracked = mv ? 1 : 0;
        on = true;
      },
      face(x, z) {
        p.yaw = Math.atan2(x - pos.x, z - pos.z);
      },
      tick(t, dt) {
        if (!on) {
          p.y = -999;
          return;
        }
        let walk = tracked;
        tracked = 0;
        if (walking) {
          const dx = goal.x - pos.x;
          const dz = goal.z - pos.z;
          const d = Math.hypot(dx, dz);
          if (d < 0.05) walking = false;
          else {
            const step = Math.min(d, speed * dt);
            pos.x += (dx / d) * step;
            pos.z += (dz / d) * step;
            p.yaw = Math.atan2(dx, dz);
            walk = 1;
            p.phase += step * 6;
          }
        }
        const m = a.mood;
        // Talking is a beak and a nodding head now, not a waddle on the spot.
        const talking = a.speaking || speaker === id || (speaker === "legion" && i >= LEADS) || m === "talk";
        p.talk = talking ? mouthAt(t, seed) : 0;
        p.nod = talking ? Math.sin(t * 6.3 + seed) * 0.07 + p.talk * 0.05 : 0;
        p.turn = talking ? Math.sin(t * 0.9 + seed) * 0.2 : 0;
        p.walk = walk;
        p.down = m === "flop" ? Math.min(1, p.down + dt * 4) : Math.max(0, p.down - dt * 3);
        p.throwT = m === "point" || m === "throw" ? (t * 0.8 + seed * 0.1) % 1 : 0;
        p.x = pos.x;
        p.z = pos.z;
        p.y = pos.y + (m === "cheer" || m === "jump" || m === "dance" ? Math.abs(Math.sin(t * 7 + i)) * 0.35 : 0);
      },
    };
    actors.set(id, a);
    return a;
  };
  penguin("frostbeak", 0, GENERAL_COLORS.frostbeak, true, 1.7);
  penguin("shimmer", 1, GENERAL_COLORS.shimmer, true, 1.6);
  penguin("cinder", 2, GENERAL_COLORS.cinder, true, 1.5);
  // Vibe Life's villain: an emperor twice anybody's height, in a grey scarf.
  penguin("inspector", 3, 0x8b93a1, false, 2.5);
  const crowdActors: Actor[] = [];
  const crowdCols = [0x3fa4ff, 0xb36bff, 0xff7a2e];
  for (let i = 0; i < CROWD; i++) crowdActors.push(penguin(`penguin${i}`, LEADS + i, crowdCols[i % 3], false, 0.95 + ((i * 37) % 10) / 40));

  return {
    group,
    actor: (id) => actors.get(id) ?? null,
    crowd: (i) => crowdActors[i % CROWD],
    crowdSize: CROWD,
    speak(id) {
      speaker = id;
    },
    clear() {
      for (const a of actors.values()) {
        a.visible = false;
        a.mood = "idle";
        a.root.rotation.z = 0;
        a.speaking = false;
        const k = sizes.get(String(a.id));
        if (k !== undefined) a.resize?.(k);
      }
    },
    update(t, dt) {
      for (const a of actors.values()) a.tick(t, dt);
      flock.draw(poses);
    },
    dispose() {
      flock.dispose();
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.geometry?.dispose();
          const mt = m.material as THREE.Material | THREE.Material[];
          if (Array.isArray(mt)) mt.forEach((x) => x.dispose());
          else mt?.dispose();
        }
      });
    },
  };
}
