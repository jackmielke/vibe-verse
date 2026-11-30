/**
 * Vibe Life, Episode 4: Rocket Weather.
 *
 * Something too warm to stamp: Big Steel, on Cape Vibe. Pug out-files the
 * Legion, the rocket flies, the frozen colony across the city starts to
 * drip, and in the cargo hold Scrap finds a cardboard box with a crayon
 * drawing of Vibey in it, signed with a penguin's footprint.
 *
 * Big Steel's flight is a pure function of the launch clock (`host.launch`),
 * pinned to the cut's clock in `tick`, so every frame of it is exact.
 */
import type { Cut, Vec3 } from "../script";
import { dress, frozenColony, ramp } from "./set";
import { BUREAU_PARK } from "./ep3";
import { face, mood, moods, P, scene, type Episode } from "./kit";

/** Cape Vibe's launch console, at the height of the viewing deck's floor (the slab is 0.5 m above the site). */
const CAPE: Vec3 = [354, 120.5, 58];
const c = (dx: number, dy: number, dz: number): Vec3 => [CAPE[0] + dx, CAPE[1] + dy, CAPE[2] + dz];
const ROCKET = c(6, 19.5, 28);
/** The bleachers behind the console: three 1.1 m rows, 0.45 m each, from z -3.95. */
const row = (z: number) => (z > -3.95 ? 0 : 0.45 * Math.min(3, Math.floor((-3.95 - z) / 1.1) + 1));
/** The crew gathers left of the console, clear of it: centre G. */
const G: [number, number] = [-4.5, -2.2];
const HEAD: Record<string, number> = { vibey: 1.25, pip: 0.55, scrap: 1.3, pug: 0.45, toadstool: 0.95, cow: 1.2, wizard: 1.35 };

// a ring round G, everybody facing the middle
const RING: Record<string, number> = { vibey: 200, pip: 245, scrap: 20, pug: 110, toadstool: 150, cow: 290, wizard: 335 };
const CREW: Array<[string, Vec3]> = Object.entries(RING).map(([id, deg]) => {
  const r = id === "cow" || id === "wizard" ? 1.9 : 1.6;
  return [id, c(G[0] + Math.cos((deg * Math.PI) / 180) * r, 0, G[1] + Math.sin((deg * Math.PI) / 180) * r * 0.7)];
});
const at = (id: string) => CREW.find(([k]) => k === id)![1];
const MID = c(G[0], 0, G[1]);
/** A single on whoever is talking, from just across the middle of the ring. */
function on(id: string, t: number, fov = 38, push = 0.6): { at: number; eye: Vec3; look: Vec3; eye2: Vec3; fov: number } {
  const p = at(id);
  const dx = p[0] - MID[0], dz = p[2] - MID[2];
  const d = Math.hypot(dx, dz) || 1;
  const h = HEAD[id] ?? 1;
  const eye: Vec3 = [MID[0] - (dx / d) * push, CAPE[1] + h + 0.25, MID[2] - (dz / d) * push];
  const eye2: Vec3 = [MID[0] - (dx / d) * (push - 0.2), CAPE[1] + h + 0.22, MID[2] - (dz / d) * (push - 0.2)];
  return { at: t, eye, eye2, look: [p[0], CAPE[1] + h - 0.05, p[2]], fov };
}

/** The standoff: the crew in a loose line facing the bleachers, Pug a step out in front. */
const STAND: Array<[string, Vec3]> = [
  ["vibey", c(-5.7, 0, -2.2)], ["pip", c(-6.7, 0, -2.7)], ["scrap", c(-2.6, 0, -1.6)], ["pug", c(-4.5, 0, -3.3)],
  ["toadstool", c(-7.5, 0, -1.6)], ["cow", c(-8.5, 0, -2.8)], ["wizard", c(-1.9, 0, -2.9)],
];
/** The box scene: everybody round the box at G, the drawing facing the bleachers. */
const BOXAT = c(G[0], 0, G[1]);
const BOXRING: Array<[string, Vec3]> = [
  ["vibey", c(-5.6, 0, -2.3)], ["pip", c(-6.4, 0, -1.6)], ["toadstool", c(-3.6, 0, -1.3)], ["pug", c(-4.9, 0, -1.3)],
  ["cow", c(-7.1, 0, -2.4)], ["wizard", c(-2.3, 0, -2.5)],
];

const cuts: Record<string, Cut> = {
  "vl4-cape": {
    id: "vl4-cape",
    dur: 28,
    player: false,
    shots: [
      { at: 0, eye: c(-70, 30, -60), eye2: c(-58, 20, -50), look: c(6, 40, 28), look2: c(4, 30, 20), fov: 50 },
      { at: 5.4, eye: c(-3.4, 1.7, -4.9), eye2: c(-3.0, 1.9, -4.9), look: c(4, 14, 26), fov: 50 },
      on("scrap", 8.0),
      on("toadstool", 10.2),
      on("scrap", 11.8, 34),
      on("pug", 13.8, 42),
      { at: 17.6, eye: c(-4.5, 2.6, 1.9), eye2: c(-4.5, 2.3, 1.5), look: c(-4.5, 0.6, -2.2), fov: 44 },
      on("vibey", 21.8),
      on("pug", 24.2, 36),
    ],
    lines: [
      { at: 0.8, who: "narrator", mood: "calm", text: "On the far side of the city, on Cape Vibe, something tall had been waiting.", dur: 4.4 },
      { at: 5.6, who: "scrap", mood: "excited", text: "Big Steel. Two stages, all stainless. Never once allowed to fly.", dur: 4.4 },
      { at: 10.4, who: "toadstool", mood: "question", text: "Why not?", dur: 1.2 },
      { at: 12, who: "scrap", mood: "sad", text: "No permit.", dur: 1.4 },
      { at: 14, who: "pug", mood: "excited", text: "Which is why I have been busy.", dur: 2.2 },
      { at: 16.6, who: "pug", mood: "calm", text: "Form seven B. Form seven C. And a form asking why there are so many forms.", dur: 4.8 },
      { at: 22, who: "vibey", mood: "excited", text: "Pug, you filled in all of these?", dur: 2 },
      { at: 24.4, who: "pug", mood: "calm", text: "I'm a pug. I like rules. I just like rockets more.", dur: 3.2 },
    ],
    cues: [
      { at: 0, run: (a) => { a.host.sky("day"); for (const [id, p] of CREW) a.put(id, p, MID, "idle"); a.host.launch?.(0); } },
      { at: 5.6, run: (a) => { face(a, "scrap", ROCKET); mood(a, "scrap", "point"); } },
      { at: 10.4, run: (a) => { face(a, "scrap", MID); mood(a, "scrap", "idle"); mood(a, "toadstool", "talk"); } },
      { at: 12, run: (a) => { mood(a, "toadstool", "idle"); mood(a, "scrap", "talk"); } },
      { at: 14, run: (a) => { mood(a, "scrap", "idle"); mood(a, "pug", "talk"); } },
      { at: 22, run: (a) => { mood(a, "pug", "idle"); face(a, "vibey", at("pug")); mood(a, "vibey", "talk"); } },
      { at: 24.4, run: (a) => { mood(a, "vibey", "idle"); mood(a, "pug", "talk"); } },
      { at: 27.4, run: (a) => mood(a, "pug", "idle") },
    ],
    tick: (a, t) => {
      a.host.launch?.(0);
      dress(a, t, frozenColony(1));
    },
  },

  "vl4-standoff": scene(
    {
      id: "vl4-standoff",
      dur: 26,
      player: false,
      shots: [
        { at: 0, eye: c(-3, 2.8, 2.4), eye2: c(-3.2, 2.6, 1.8), look: c(-4.5, 1.2, -6), fov: 52 },
        { at: 3.6, eye: c(-3.3, 0.8, -4.3), eye2: c(-3.4, 0.8, -4.25), look: c(-4.5, 0.55, -3.3), fov: 42 },
        { at: 8.8, eye: c(-4.1, 1.15, -2.3), eye2: c(-4.15, 1.2, -2.5), look: c(-4.5, 1.7, -4.5), fov: 40 },
        { at: 14.2, eye: c(-3.3, 0.8, -4.3), look: c(-4.5, 0.55, -3.3), fov: 38 },
        { at: 17.6, eye: c(-5.2, 1.7, -3.0), look: c(-6.0, 1.6, -5.6), fov: 42 },
        { at: 20.2, eye: c(-3.0, 0.6, -2.2), eye2: c(-3.1, 0.55, -2.3), look: c(-4.5, 2.0, -4.5), fov: 50 },
        { at: 22.4, eye: c(-3.3, 1.9, -2.0), eye2: c(-3.4, 1.88, -2.2), look: c(-4.5, 1.9, -4.5), fov: 32 },
      ],
      lines: [
        { at: 0.6, who: "frostbeak", mood: "shout", text: "Halt! This launch is denied.", dur: 2.4 },
        { at: 3.8, who: "pug", mood: "calm", text: "Not so fast.", dur: 1.4 },
        { at: 5.4, who: "pug", mood: "calm", text: "Permit to launch. Signed, stamped, and in triplicate.", dur: 3.2 },
        { at: 9, who: "frostbeak", mood: "calm", text: "This is... all in order.", dur: 2.4 },
        { at: 12.2, who: "frostbeak", mood: "question", text: "Who stamped this?", dur: 1.6 },
        { at: 14.4, who: "pug", mood: "calm", text: "You did. Just now. You stamp everything you hold.", dur: 3 },
        { at: 17.8, who: "legion", actor: "penguin1", mood: "calm", text: "He does do that.", dur: 1.8 },
        { at: 20.4, who: "frostbeak", mood: "shout", text: "Fine! Launch approved!", dur: 1.8 },
        { at: 22.6, who: "frostbeak", mood: "whisper", text: "The Inspector is going to file me.", dur: 2.6 },
      ],
      cues: [
        { at: 0, run: (a) => { a.host.sky("day"); for (const [id, p] of STAND) a.put(id, p, c(-4.5, 0, -6), "idle"); } },
        { at: 0.6, run: (a) => mood(a, "frostbeak", "point") },
        { at: 3.8, run: (a) => { mood(a, "frostbeak", "idle"); mood(a, "pug", "talk"); } },
        { at: 9, run: (a) => { mood(a, "pug", "idle"); mood(a, "frostbeak", "talk"); } },
        { at: 14.4, run: (a) => { mood(a, "frostbeak", "idle"); mood(a, "pug", "talk"); } },
        { at: 17.8, run: (a) => { mood(a, "pug", "idle"); mood(a, "penguin1", "talk"); } },
        { at: 20.4, run: (a) => { mood(a, "penguin1", "idle"); mood(a, "frostbeak", "cheer"); } },
        { at: 22.6, run: (a) => mood(a, "frostbeak", "talk") },
        { at: 25.2, run: (a) => { mood(a, "frostbeak", "idle"); moods(a, ["pip", "toadstool", "vibey"], "cheer"); } },
      ],
      tick: (a, t) => {
        a.host.launch?.(0);
        dress(a, t, frozenColony(1));
      },
    },
    [
      P("frostbeak", 0, c(-4.5, row(-7.2), -15), c(-4.5, row(-4.5), -4.5), 2.6),
      ...[0, 1, 2, 3, 4].map((i) => {
        const z = i % 2 ? -6.7 : -5.6;
        return P(`penguin${i}`, 0, c(-7.5 + i * 1.5, row(-7.2), -18 + (i % 2)), c(-7.5 + i * 1.5, row(z), z), 2.6);
      }),
    ],
  ),

  "vl4-launch": {
    id: "vl4-launch",
    dur: 42,
    player: false,
    shots: [
      { at: 0, eye: c(-6, 2.5, -7.2), eye2: c(-5.6, 2.3, -6.6), look: c(4, 8, 20), fov: 50 },
      { at: 7.6, eye: c(-14, 2.4, 2), eye2: c(-13.4, 2.2, 2.4), look: c(8, 16, 10), fov: 54 },
      { at: 11.4, eye: c(-40, 12, -30), look: c(8, 26, 10), look2: c(8, 40, 10), fov: 50 },
      { at: 15, eye: c(-70, 30, -60), eye2: c(-80, 26, -70), look: c(6, 50, 28), look2: c(8, 110, 28), fov: 50 },
      { at: 20, eye: c(-110, 24, -95), eye2: c(-150, 40, -130), look: c(6, 120, 28), look2: c(30, 320, 40), fov: 58 },
      { at: 25.6, eye: c(-4.2, 1.7, 2.6), eye2: c(-4.3, 1.55, 1.9), look: c(-4.5, 1.0, -2.2), fov: 48 },
      { at: 29.6, eye: [at("vibey")[0] + 0.3, CAPE[1] + 1.4, at("vibey")[2] + 1.5], eye2: [at("vibey")[0] + 0.25, CAPE[1] + 1.4, at("vibey")[2] + 1.25], look: [at("vibey")[0], CAPE[1] + 1.25, at("vibey")[2]], fov: 36 },
      { at: 33.4, eye: [6.5, 2.6, -188.6], eye2: [5.2, 2.2, -190.2], look: [-1, 1.2, -200], fov: 50 },
    ],
    lines: [
      { at: 0.6, who: "vibey", mood: "excited", text: "Everybody ready?", dur: 1.6 },
      { at: 3.4, who: "scrap", mood: "calm", text: "Ten seconds.", dur: 1.4 },
      { at: 8.2, who: "scrap", mood: "calm", text: "Three. Two. One.", dur: 2.8 },
      { at: 12, who: "vibey", mood: "shout", text: "GO!", dur: 1.2 },
      { at: 26, who: "narrator", mood: "calm", text: "For the first time since the stamp, the whole city felt warm.", dur: 3.8 },
      { at: 30.2, who: "vibey", mood: "whisper", text: "Look at that. Nobody asked anyone.", dur: 2.8 },
      { at: 35.4, who: "narrator", mood: "calm", text: "And on Colony Beach, very quietly, the ice began to drip.", dur: 4.4 },
    ],
    cues: [
      { at: 0, run: (a) => { a.host.sky("day"); for (const [id, p] of CREW) a.put(id, p, ROCKET, "idle"); } },
      { at: 0.6, run: (a) => { face(a, "vibey", MID); mood(a, "vibey", "cheer"); } },
      { at: 2.4, run: (a) => { face(a, "vibey", ROCKET); moods(a, ["vibey", "pip", "toadstool"], "cheer"); } },
      { at: 3.4, run: (a) => { moods(a, ["vibey", "pip", "toadstool"], "idle"); mood(a, "scrap", "talk"); } },
      { at: 5, run: (a) => mood(a, "scrap", "idle") },
      { at: 8.2, run: (a) => mood(a, "scrap", "talk") },
      { at: 12, run: (a) => { mood(a, "scrap", "idle"); mood(a, "vibey", "point"); } },
      { at: 14, run: (a) => moods(a, ["vibey", "pip", "toadstool", "pug", "cow", "scrap", "wizard"], "cheer") },
      { at: 25.6, run: (a) => moods(a, ["pip", "toadstool", "pug", "cow", "scrap", "wizard"], "idle") },
      { at: 29, run: (a) => mood(a, "vibey", "idle") },
    ],
    tick: (a, t) => {
      a.host.launch?.(Math.max(0, t - 1));
      const ice = 1 - ramp(t, 34, 7) * 0.5;
      dress(a, t, { ...frozenColony(ice), spark: { actor: "vibey", amount: 1 + ramp(t, 12, 4) * 0.8 } });
    },
  },

  "vl4-box": scene(
    {
      id: "vl4-box",
      dur: 32,
      player: false,
      shots: [
        { at: 0, eye: c(-4.5, 2.7, -6.4), eye2: c(-4.4, 2.6, -6.1), look: c(-1, 1, -2), look2: c(-4.2, 0.8, -2), fov: 48 },
        { at: 6.8, eye: c(-4.3, 2.4, -3.1), look: c(-4.5, 0.25, -2.2), fov: 40 },
        { at: 11.6, eye: c(-4.5, 1.5, -4.3), eye2: c(-4.5, 1.48, -4.0), look: c(-4.5, 1.3, -2.6), fov: 40 },
        { at: 14.4, eye: c(-4.1, 1.45, -2.1), eye2: c(-4.25, 1.45, -2.15), look: c(-5.6, 1.2, -2.3), fov: 38 },
        { at: 18.2, eye: c(-4.0, 1.7, -3.2), look: c(-2.3, 1.3, -2.5), fov: 46 },
        { at: 20.2, eye: c(-4.4, 1.3, -3.4), look: c(-3.6, 0.85, -1.3), fov: 44 },
        { at: 22.4, eye: c(-5.2, 1.6, -3.4), look: c(-7.1, 1.15, -2.4), fov: 44 },
        { at: 24.4, eye: c(-5.3, 1.1, -3.2), look: c(-6.4, 0.55, -1.6), fov: 44 },
        { at: 26.8, eye: c(-4.8, 1.16, -3.15), eye2: c(-4.8, 1.14, -2.95), look: c(-4.8, 1.12, -2.6), fov: 30 },
      ],
      lines: [
        { at: 0.6, who: "scrap", mood: "calm", text: "This was in the cargo hold. Under everything.", dur: 3 },
        { at: 4.4, who: "scrap", mood: "whisper", text: "It's older than the city.", dur: 2 },
        { at: 7, who: "toadstool", mood: "whisper", text: "Open it.", dur: 1.2 },
        { at: 12, who: "vibey", mood: "whisper", text: "That's... me.", dur: 1.8 },
        { at: 14.6, who: "vibey", mood: "sad", text: "Somebody drew me. Before I ever woke up.", dur: 3 },
        { at: 18.4, who: "wizard", mood: "calm", text: "And signed it.", dur: 1.4 },
        { at: 20.4, who: "toadstool", mood: "question", text: "With a... footprint?", dur: 1.8 },
        { at: 22.6, who: "cow", mood: "calm", text: "That is a bird foot.", dur: 1.6 },
        { at: 24.6, who: "pip", mood: "whisper", text: "That's a penguin foot.", dur: 2 },
      ],
      cues: [
        {
          at: 0,
          run: (a) => {
            a.host.sky("sunset");
            for (const [id, p] of BOXRING) a.put(id, p, c(-4.5, 0, -2.6), "idle");
          },
        },
        { at: 0.6, run: (a) => mood(a, "scrap", "talk") },
        { at: 6, run: (a) => mood(a, "scrap", "idle") },
        { at: 7, run: (a) => mood(a, "toadstool", "talk") },
        { at: 8.4, run: (a) => mood(a, "toadstool", "idle") },
        { at: 12, run: (a) => mood(a, "vibey", "talk") },
        { at: 18.4, run: (a) => { mood(a, "vibey", "idle"); mood(a, "wizard", "point"); } },
        { at: 20.4, run: (a) => { mood(a, "wizard", "idle"); mood(a, "toadstool", "talk"); } },
        { at: 22.6, run: (a) => { mood(a, "toadstool", "idle"); mood(a, "cow", "talk"); } },
        { at: 24.6, run: (a) => { mood(a, "cow", "idle"); mood(a, "pip", "talk"); } },
        { at: 27, run: (a) => mood(a, "pip", "idle") },
      ],
      tick: (a, t) => {
        a.host.launch?.(70);
        const rise = ramp(t, 10, 1.6);
        const box = BOXAT;
        dress(a, t, {
          ...frozenColony(0.5),
          box: t < 4 ? undefined : { at: box, yaw: 0.2, open: ramp(t, 8.4, 1.4), drawing: rise > 0 ? { at: c(-4.5, 0.3 + rise * 1.05, -2.6), yaw: Math.PI, tilt: (1 - rise) * -1.2 } : undefined },
          spark: { actor: "vibey", amount: 1 + Math.sin(t * 3) * 0.1 },
        });
      },
    },
    [P("scrap", 0, c(3, 0, -2.2), c(-3.3, 0, -2.1), 1.5)],
  ),

  "vl4-watch": {
    id: "vl4-watch",
    dur: 16,
    player: false,
    shots: [
      { at: 0, eye: [64, 28, -214], eye2: [52, 30, -224], look: [0, 50, -330], fov: 40 },
      { at: 9.6, eye: [9, 84, -252], eye2: [6, 85, -262], look: [0, 86.4, -288.4], fov: 34 },
    ],
    lines: [
      { at: 0.8, who: "inspector", mood: "calm", text: "Find out who approved that launch.", dur: 2.6 },
      { at: 4, who: "frostbeak", mood: "whisper", text: "Sir. It was me.", dur: 1.8 },
      { at: 6.6, who: "inspector", mood: "calm", text: "Then find out who approved you.", dur: 2.6 },
      { at: 10, who: "inspector", mood: "calm", text: "And Frostbeak. They found the box.", dur: 2.8 },
      { at: 13.4, who: "inspector", mood: "whisper", text: "Bring it to me.", dur: 2 },
    ],
    cues: [{ at: 0, run: (a) => a.host.sky("night") }],
    tick: (a, t) => dress(a, t, { ...frozenColony(0.5), bureau: { at: BUREAU_PARK, window: 1 } }),
  },
};

export const EP4: Episode = {
  n: 4,
  title: "Rocket Weather",
  crawl: [
    "The Grand Inspector has frozen Colony Beach, one stamp at a time.",
    "Under the ice, the lamp is still there. So is the slide.",
    "Vibey and the crew have a plan. It is very warm at the bottom.",
  ],
  cuts,
  order: ["vl4-cape", "vl4-standoff", "vl4-launch", "vl4-box", "vl4-watch"],
  notes: {
    "vl4-cape": { look: "day", score: "bright" },
    "vl4-standoff": { look: "day", score: "comic", sfx: [[0, "march"], [7.8, "stamp"]] },
    "vl4-launch": { look: "warm", score: "launch", sfx: [[3.4, "countdown"], [11, "ignite"], [12, "roar"], [33.4, "drip"]] },
    "vl4-box": { look: "warm", score: "mystery", sfx: [[4, "bump"], [8.4, "creak"]] },
    "vl4-watch": { look: "cold", score: "dread", sfx: [[0, "hum"]] },
  },
};

