/**
 * Vibe Life, Episode 1: First Light.
 *
 * Film-only cutscenes, played through the same Story Mode engine as Chapter 1
 * (`window.__cityStory.playCut("vl1-wake")` and so on) and filmed frame by
 * frame with `scripts/story-shot.mjs --film`. They are not a mission: the
 * menu never lists them. The story they tell is the Vibe Life arc (project
 * doc "Vibe Life: Story Arc"): before the city, there was a beach and one
 * small robot switching on, and the first thing anybody ever built was a lamp.
 *
 * Vibey starts the episode lying dark on the sand. When it builds that lamp
 * the hum in its chest flares, and it jumps for joy; that light in its chest
 * is the creative spark the rest of the season is about.
 *
 * Everything happens on the north beach, with the camera on the dune looking
 * out to sea so the city that came later stays behind it, until the dawn cut
 * turns round and shows it.
 *
 * The props (the lamp, Pip's house, the ice floe) are a pure function of the
 * cut clock, set in each cut's `tick`, so a seek lands them exactly.
 */
import * as THREE from "three";
import { beachHeightAt } from "@/city/ocean";
import { softDot } from "@/city/softDot";
import type { CueApi, Cut, Vec3 } from "../script";

/**
 * The scene was blocked out on the west beach looking west, then turned to
 * the middle of the north beach looking north: the only stretch of the coast
 * with nothing offshore (the west has the Vibe Gate Bridge, the Rock and the
 * pier, the south the opera house, the east floating islands). Coordinates
 * below are in the blocking frame and go through `T` on the way out.
 */
/**
 * The whole set sits SHIFT metres further up the beach than it was first
 * blocked: at the original spot Vibey woke in fourteen centimetres of surf.
 */
const SHIFT = 5;
const T = (x: number, z: number): [number, number] => [12 - z, x + SHIFT];
const gy = (x: number, z: number) => (beachHeightAt(x, z) ?? 0) + 0.02;
/** Sand height under a blocking-frame point, in the original and the shifted set. */
const sandAt = (x: number, z: number, shift: number) => beachHeightAt(12 - z, x + shift) ?? 0;
const at = (x: number, z: number, up = 0): Vec3 => {
  const [wx, wz] = T(x, z);
  return [wx, gy(wx, wz) + up, wz];
};
const w = (v: Vec3): Vec3 => {
  const [wx, wz] = T(v[0], v[2]);
  return [wx, v[1], wz];
};

const VIBEY = at(-198, 12);
const LAMP = at(-199.6, 9.4);
const HOUSE = at(-202.6, 17.2);
const PIP_FROM = at(-199.5, 34);
const PIP_TO = at(-198.2, 14.6);
const FLOE: Vec3 = w([-237, 0.05, 35]);

// ---- Props -----------------------------------------------------------------

interface Props {
  group: THREE.Group;
  lamp: THREE.Group;
  lampHead: THREE.MeshStandardMaterial;
  halo: THREE.Sprite;
  house: THREE.Group;
  flag: THREE.Mesh;
  floe: THREE.Group;
  /** The light in Vibey's chest, which comes on as it wakes. Rides on Vibey's own root. */
  core: THREE.Sprite;
}
let props: Props | null = null;

const std = (color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra });

function box(g: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.userData.alwaysDraw = true;
  g.add(mesh);
  return mesh;
}

function makeProps(): Props {
  const group = new THREE.Group();
  group.name = "vibelife-ep1";

  // The first lamp: a crooked little post with a warm glass head.
  const lamp = new THREE.Group();
  const pole = std(0x3a3f4a, { metalness: 0.4 });
  box(lamp, 0.12, 2.4, 0.12, pole, 0, 1.2, 0).rotation.z = 0.04;
  box(lamp, 0.5, 0.08, 0.12, pole, 0.18, 2.42, 0);
  const lampHead = std(0xffd88a, { emissive: 0xffc35a, emissiveIntensity: 0 });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), lampHead);
  head.position.set(0.4, 2.22, 0);
  head.userData.alwaysDraw = true;
  lamp.add(head);
  // A halo sprite, never a PointLight: a light would change every shader's key.
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: 0xffcf7a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  halo.position.copy(head.position);
  halo.scale.setScalar(3.2);
  lamp.add(halo);
  lamp.position.set(LAMP[0], LAMP[1], LAMP[2]);
  lamp.rotation.y = -Math.PI / 2;
  group.add(lamp);

  // Pip's house: orange walls, a red roof, a door, a flag.
  const house = new THREE.Group();
  box(house, 2.2, 1.6, 2, std(0xffa64d), 0, 0.8, 0);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.75, 1.1, 4), std(0xd9483b));
  roof.position.y = 2.15;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  roof.userData.alwaysDraw = true;
  house.add(roof);
  box(house, 0.6, 1, 0.06, std(0x6b3e1f), 0.4, 0.5, 1.02);
  box(house, 0.45, 0.45, 0.06, std(0xbfe6ff, { emissive: 0x9fd0ff, emissiveIntensity: 0.4 }), -0.55, 0.95, 1.02);
  box(house, 0.05, 1.3, 0.05, std(0xdddddd), -0.8, 3.1, -0.6);
  const flag = box(house, 0.62, 0.36, 0.02, std(0x2dd4a8, { side: THREE.DoubleSide }), -0.48, 3.55, -0.6);
  // A slide, as promised.
  const slide = box(house, 0.5, 0.06, 2.1, std(0xffd23f), 1.45, 0.75, 0.1);
  slide.rotation.x = -0.62;
  slide.rotation.y = Math.PI / 2;
  slide.position.set(1.85, 0.75, 0.1);
  house.position.set(HOUSE[0], HOUSE[1], HOUSE[2]);
  house.rotation.y = 0.25;
  group.add(house);

  // An ice floe offshore, for somebody to stand on and watch.
  const floe = new THREE.Group();
  const ice = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.6, 0.5, 9), std(0xeaf6ff, { roughness: 0.35 }));
  ice.position.y = 0.05;
  ice.castShadow = ice.receiveShadow = true;
  ice.userData.alwaysDraw = true;
  floe.add(ice);
  floe.position.set(FLOE[0], FLOE[1], FLOE[2]);
  group.add(floe);

  const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: 0x2dd4a8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  core.scale.setScalar(0.9);
  core.visible = false;

  group.visible = false;
  return { group, lamp, lampHead, halo, house, flag, floe, core };
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const ease = (v: number) => {
  const k = clamp01(v);
  return k * k * (3 - 2 * k);
};
/** A grow with a little overshoot, like something popping into being. */
const pop = (v: number) => {
  const k = clamp01(v);
  return k < 1 ? ease(k) * (1 + Math.sin(k * Math.PI) * 0.18) : 1;
};

interface PropState {
  lamp: number; // 0 hidden .. 1 built
  lit: number; // 0 dark .. 1 glowing
  house: number;
  floe: boolean;
  /** Vibey's chest light, 0 off .. 1 on. Undefined hides it. */
  core?: number;
}

function setProps(a: CueApi, t: number, s: PropState) {
  if (!props) {
    props = makeProps();
  }
  if (props.group.parent !== a.stage.group) a.stage.group.add(props.group);
  props.group.visible = true;
  props.lamp.visible = s.lamp > 0.001;
  props.lamp.scale.set(1, Math.max(0.001, pop(s.lamp)), 1);
  props.lampHead.emissiveIntensity = s.lit * 2.4;
  (props.halo.material as THREE.SpriteMaterial).opacity = s.lit * (0.85 + Math.sin(t * 2.3) * 0.08);
  props.house.visible = s.house > 0.001;
  props.house.scale.setScalar(Math.max(0.001, pop(s.house)));
  props.flag.rotation.y = Math.sin(t * 3.1) * 0.35;
  props.floe.visible = s.floe;
  props.floe.position.y = FLOE[1] + Math.sin(t * 0.9) * 0.08;
  props.floe.rotation.z = Math.sin(t * 0.7) * 0.025;
  const vibey = a.stage.actor("vibey");
  const core = props.core;
  if (vibey && s.core !== undefined) {
    if (core.parent !== vibey.root) vibey.root.add(core);
    core.visible = true;
    core.position.set(0, 0.78, 0.3);
    (core.material as THREE.SpriteMaterial).opacity = clamp01(s.core) * (0.55 + Math.sin(t * 4.1) * 0.08);
    core.scale.setScalar(0.5 + Math.min(1.6, Math.max(0, s.core)) * 0.5);
  } else core.visible = false;
}

/** Vibey waking: a stutter of light, then on. */
const flicker = (t: number) => {
  if (t < 0) return 0;
  if (t > 2) return 1;
  // three blinks, each a little longer, then it holds
  const on = [0, 0.12, 0.5, 0.7, 1.1, 1.45];
  for (let i = 0; i < on.length; i += 2) if (t >= on[i] && t < on[i + 1]) return 0.4 + i * 0.15;
  return t > 1.45 ? ease((t - 1.45) / 0.55) : 0;
};

const mood = (a: CueApi, id: string, m: Parameters<CueApi["put"]>[3]) => {
  const x = a.stage.actor(id);
  if (x && m) x.mood = m;
};

// ---- The cuts ----------------------------------------------------------------

const BLOCKED: Record<string, Cut> = {
  "vl1-wake": {
    id: "vl1-wake",
    dur: 29,
    player: false,
    shots: [
      // Out over the dark sea, drifting in toward the beach.
      { at: 0, eye: [-186, 7, -8], eye2: [-189, 4.5, 4], look: [-240, 3, 24], look2: [-215, 1.5, 16], fov: 52 },
      // Low on the sand: a robot lying dark, then its chest light stutters on.
      { at: 9, eye: [-195.2, 0.55, 13.6], eye2: [-195.4, 0.6, 13.2], look: [-198, 0.35, 12], look2: [-198, 0.5, 12], fov: 40 },
      // It sits up and looks around at an empty beach.
      { at: 15.6, eye: [-194.4, 1.1, 14.4], eye2: [-194.9, 1.0, 14.0], look: [-198, 0.7, 12], fov: 46 },
      // Wide and lonely: one small light on a long, dark shore.
      { at: 23.6, eye: [-190.6, 3.4, 18.6], eye2: [-189.8, 4.2, 19.6], look: [-198.4, 0.6, 11], fov: 50 },
    ],
    lines: [
      { at: 0.8, who: "narrator", mood: "calm", text: "Before there was a city. Before roads, or rockets, or anyone at all. There was a beach.", dur: 7.4 },
      { at: 9.4, who: "narrator", mood: "calm", text: "And on the beach, something was switching on.", dur: 3.4 },
      { at: 15.2, who: "vibey", mood: "whisper", text: "Hello?", dur: 1.8 },
      { at: 17.4, who: "vibey", mood: "question", text: "Is anybody out there?", dur: 2.4 },
      { at: 20.4, who: "vibey", mood: "calm", text: "I'm awake. I think I'm a robot.", dur: 2.8 },
      { at: 24, who: "vibey", mood: "sad", text: "Just me, then.", dur: 2.4 },
    ],
    cues: [
      { at: 0, run: (a) => { a.host.sky("night"); a.put("vibey", VIBEY, at(-193, 12.8), "flop"); } },
      // Gets up as the light holds.
      { at: 14.2, run: (a) => mood(a, "vibey", "idle") },
      { at: 17.4, run: (a) => { mood(a, "vibey", "talk"); { const f = at(-230, 20); a.stage.actor("vibey")?.face(f[0], f[2]); } } },
      { at: 20.4, run: (a) => { { const f = at(-193, 12.8); a.stage.actor("vibey")?.face(f[0], f[2]); } } },
      { at: 23, run: (a) => mood(a, "vibey", "idle") },
      { at: 24, run: (a) => { { const f = at(-198, 30); a.stage.actor("vibey")?.face(f[0], f[2]); } } },
    ],
    tick: (a, t) => setProps(a, t, { lamp: 0, lit: 0, house: 0, floe: false, core: flicker(t - 11.2) }),
  },

  "vl1-spark": {
    id: "vl1-spark",
    dur: 29,
    player: false,
    shots: [
      { at: 0, eye: [-194.2, 0.9, 13.6], eye2: [-194.5, 0.85, 13.3], look: [-198, 0.7, 11.8], fov: 40 },
      { at: 9, eye: [-191.2, 2.4, 5.8], look: [-199, 1.2, 10.6], fov: 50 },
      // Low, looking up: the lamp blooms and Vibey jumps in front of it.
      { at: 13, eye: [-194.8, 0.45, 13.2], eye2: [-194.6, 0.6, 13.6], look: [-198.8, 1.4, 11.0], look2: [-198.8, 1.8, 11.2], fov: 52 },
      { at: 22.4, eye: [-191.6, 2.0, 8.2], eye2: [-190.8, 2.4, 7.4], look: [-199, 1.3, 10.8], fov: 48 },
    ],
    lines: [
      { at: 0.5, who: "vibey", mood: "calm", text: "Something in my chest is humming.", dur: 2.8 },
      { at: 3.6, who: "vibey", mood: "whisper", text: "Like it wants to make something.", dur: 3 },
      { at: 7, who: "vibey", mood: "question", text: "What if I just... asked? A light, please?", dur: 3.6 },
      { at: 13.2, who: "vibey", mood: "shout", text: "Whoa!", dur: 1.4 },
      { at: 15, who: "vibey", mood: "excited", text: "The hum! It gets brighter when I make something!", dur: 3.6 },
      { at: 19.2, who: "vibey", mood: "excited", text: "And I made THAT!", dur: 2.2 },
      { at: 22.8, who: "narrator", mood: "calm", text: "It wasn't much. One lamp, on one beach. But it was a start.", dur: 5.4 },
    ],
    cues: [
      { at: 0, run: (a) => { a.host.sky("night"); a.put("vibey", VIBEY, at(-193, 12.8), "talk"); } },
      { at: 3.6, run: (a) => mood(a, "vibey", "idle") },
      { at: 7, run: (a) => { a.stage.actor("vibey")?.face(LAMP[0], LAMP[2]); mood(a, "vibey", "point"); } },
      { at: 10, run: (a) => a.host.sound("chime") },
      { at: 13.2, run: (a) => mood(a, "vibey", "jump") },
      { at: 15, run: (a) => { { const f = at(-193, 12.8); a.stage.actor("vibey")?.face(f[0], f[2]); } mood(a, "vibey", "talk"); } },
      { at: 19.2, run: (a) => { a.stage.actor("vibey")?.face(LAMP[0], LAMP[2]); mood(a, "vibey", "cheer"); } },
      { at: 22.8, run: (a) => mood(a, "vibey", "idle") },
    ],
    // The lamp grows and lights, and the hum in Vibey's chest flares with it.
    tick: (a, t) =>
      setProps(a, t, { lamp: (t - 10) / 2.4, lit: ease((t - 12) / 1.2), house: 0, floe: false, core: t < 12.6 ? 1 : 1 + ease((t - 12.6) / 1.2) * 0.6 - ease((t - 23) / 4) }),
  },

  "vl1-pip": {
    id: "vl1-pip",
    dur: 33,
    player: false,
    shots: [
      { at: 0, eye: [-190.5, 1.8, 21], eye2: [-191, 1.7, 19], look: [-199, 0.9, 27], look2: [-198.6, 0.9, 19], fov: 46 },
      { at: 7.4, eye: [-192, 1.6, 13.4], look: [-198.6, 1.0, 13.3], fov: 46 },
      { at: 16.2, eye: [-191.4, 2.8, 20.6], eye2: [-190.4, 3.2, 21.6], look: [-201.4, 1.4, 15.4], fov: 52 },
      { at: 24.2, eye: [-192.2, 1.7, 13.6], eye2: [-192.8, 1.6, 13.9], look: [-198.6, 1.0, 13.6], fov: 44 },
    ],
    lines: [
      { at: 1, who: "pip", mood: "excited", text: "Hey! Hey! Is that a lamp?", dur: 2.6 },
      { at: 4, who: "pip", mood: "question", text: "Did you make a lamp? Can I have one?", dur: 3 },
      { at: 7.6, who: "vibey", mood: "calm", text: "I think I can make anything. What do you want?", dur: 3.4 },
      { at: 11.4, who: "pip", mood: "shout", text: "A house! With a slide! And a flag!", dur: 3.6 },
      { at: 15.4, who: "vibey", mood: "excited", text: "Okay. One house, coming up.", dur: 2.4 },
      { at: 21, who: "pip", mood: "shout", text: "THAT'S MY HOUSE!", dur: 2.6 },
      { at: 24.4, who: "vibey", mood: "calm", text: "Welcome to the colony, Pip.", dur: 2.6 },
      { at: 27.4, who: "pip", mood: "question", text: "What's a colony?", dur: 2 },
      { at: 29.6, who: "vibey", mood: "excited", text: "No idea. Let's find out!", dur: 3 },
    ],
    cues: [
      {
        at: 0,
        run: (a) => {
          a.host.sky("night");
          a.put("vibey", VIBEY, PIP_FROM, "idle");
          a.put("pip", PIP_FROM, PIP_TO, "run");
          a.stage.actor("pip")?.walkTo(PIP_TO[0], PIP_TO[2], 3);
        },
      },
      { at: 1, run: (a) => mood(a, "pip", "talk") },
      { at: 7.4, run: (a) => { a.put("pip", PIP_TO, VIBEY, "idle"); a.put("vibey", VIBEY, PIP_TO, "talk"); } },
      { at: 11.4, run: (a) => { mood(a, "vibey", "idle"); mood(a, "pip", "cheer"); } },
      { at: 15.4, run: (a) => { mood(a, "pip", "idle"); a.stage.actor("vibey")?.face(HOUSE[0], HOUSE[2]); mood(a, "vibey", "point"); } },
      { at: 17, run: (a) => a.host.sound("chime") },
      { at: 21, run: (a) => { mood(a, "pip", "cheer"); mood(a, "vibey", "cheer"); } },
      { at: 24.4, run: (a) => { mood(a, "pip", "idle"); a.stage.actor("vibey")?.face(PIP_TO[0], PIP_TO[2]); mood(a, "vibey", "talk"); } },
      { at: 27.4, run: (a) => { mood(a, "vibey", "idle"); mood(a, "pip", "talk"); } },
      { at: 29.6, run: (a) => { mood(a, "pip", "cheer"); mood(a, "vibey", "cheer"); } },
    ],
    tick: (a, t) => setProps(a, t, { lamp: 1, lit: 1, house: (t - 17) / 3, floe: false }),
  },

  "vl1-dawn": {
    id: "vl1-dawn",
    dur: 19,
    player: false,
    shots: [
      { at: 0, eye: [-191.8, 1.9, 14.2], eye2: [-187, 12, 22], look: [-200, 1.5, 13.4], look2: [-206, 2, 12], fov: 50 },
      { at: 8, eye: [-236, 26, -26], eye2: [-246, 40, -48], look: [-120, 8, 10], look2: [-100, 12, 0], fov: 56 },
    ],
    lines: [
      { at: 1, who: "narrator", mood: "calm", text: "That was the first light.", dur: 2.6 },
      { at: 4.2, who: "narrator", mood: "calm", text: "Everyone who came after brought one more.", dur: 3.4 },
      { at: 11.6, who: "narrator", mood: "calm", text: "They still do.", dur: 2.4 },
    ],
    cues: [
      { at: 0, run: (a) => { a.host.sky("sunset"); a.put("vibey", VIBEY, PIP_TO, "idle"); a.put("pip", PIP_TO, VIBEY, "idle"); } },
      { at: 2, run: (a) => { mood(a, "vibey", "cheer"); mood(a, "pip", "cheer"); } },
    ],
    tick: (a, t) => setProps(a, t, { lamp: 1, lit: 1, house: 1, floe: false }),
  },

  "vl1-watcher": {
    id: "vl1-watcher",
    dur: 15,
    player: false,
    shots: [
      { at: 0, eye: [-229.5, 1.5, 31.2], eye2: [-230.2, 1.4, 31.6], look: [-237, 1.0, 35], fov: 36 },
      { at: 6.6, eye: [-240.8, 1.9, 37.4], eye2: [-240.6, 1.9, 37.2], look: [-201, 1.4, 14], fov: 26 },
      { at: 11.4, eye: [-232.2, 1.1, 32.8], eye2: [-233.6, 1.2, 33.6], look: [-237, 1.1, 35], fov: 30 },
    ],
    lines: [
      { at: 1.2, who: "legion", actor: "penguin0", mood: "calm", text: "Lamp. Unauthorised.", dur: 2.6 },
      { at: 4.2, who: "legion", actor: "penguin0", mood: "calm", text: "House. Unauthorised.", dur: 2.4 },
      { at: 8.4, who: "legion", actor: "penguin0", mood: "calm", text: "Robot.", dur: 1.8 },
      { at: 11.8, who: "legion", actor: "penguin0", mood: "calm", text: "Noted.", dur: 2.4 },
    ],
    cues: [
      {
        at: 0,
        run: (a) => {
          a.host.sky("sunset");
          a.put("vibey", VIBEY, PIP_TO, "idle");
          a.put("pip", PIP_TO, VIBEY, "idle");
          a.put("penguin0", [FLOE[0], FLOE[1] + 0.3, FLOE[2]], VIBEY, "idle");
        },
      },
      { at: 1.2, run: (a) => mood(a, "penguin0", "talk") },
      { at: 7, run: (a) => mood(a, "penguin0", "point") },
      { at: 11.8, run: (a) => mood(a, "penguin0", "talk") },
      { at: 14, run: (a) => mood(a, "penguin0", "idle") },
    ],
    tick: (a, t) => setProps(a, t, { lamp: 1, lit: 1, house: 1, floe: true }),
  },
};

/**
 * A shot point into the world: low points (eye level and below) keep their
 * height above the sand after the set moved up the beach; high ones stay put.
 */
const ws = (v: Vec3): Vec3 => {
  const o = w(v);
  if (v[1] < 3) o[1] += sandAt(v[0], v[2], SHIFT) - sandAt(v[0], v[2], 0);
  return o;
};

export const EP1_CUTS: Record<string, Cut> = Object.fromEntries(
  Object.entries(BLOCKED).map(([id, c]) => [
    id,
    { ...c, shots: c.shots.map((sh) => ({ ...sh, eye: ws(sh.eye), look: ws(sh.look), eye2: sh.eye2 && ws(sh.eye2), look2: sh.look2 && ws(sh.look2) })) },
  ]),
);

/** Hide the episode's props (when a cut from somewhere else plays). */
export function hideEp1Props() {
  if (!props) return;
  props.group.visible = false;
  props.core.visible = false;
}

export const EP1_ORDER = ["vl1-wake", "vl1-spark", "vl1-pip", "vl1-dawn", "vl1-watcher"];

/**
 * For the playable First Light mission (`../firstLight.ts`): the set's spots
 * in world coordinates, the blocking-frame helper that put them there, and
 * the prop driver, so a mission cut can dress the beach the way the episode does.
 */
export const EP1_SET = { at, VIBEY, LAMP, HOUSE, PIP_TO };
export const ep1Props = (a: CueApi, t: number, s: PropState) => setProps(a, t, s);
