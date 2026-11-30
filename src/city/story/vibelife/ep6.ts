/**
 * Vibe Life, Episode 6: The Monolith.
 *
 * The Wizard takes Vibey to the slab that remembers everything anybody ever
 * built. Through it, the oldest thing on Colony Beach: a lonely chick, a
 * cardboard city, a cardboard robot, and the grown-ups who stamped it flat
 * and handed him a clipboard. The chick grew up to be the Grand Inspector;
 * the robot is Vibey. Then the Bureau announces that at dawn the whole city
 * will be reviewed.
 *
 * The flashback is the same beach, filmed in daylight and graded sepia in
 * the edit (the cut's notes say so).
 */
import type { Cut, Vec3 } from "../script";
import { dress, frozenColony, g, ramp } from "./set";
import { BUREAU_PARK } from "./ep3";
import { face, mood, moods, P, scene, type Episode } from "./kit";

/** West of the colony, past the bone house: open sand and the sea behind. */
const SX = -26;
const SLAB: Vec3 = g(-6 + SX, -205.6);
const VIBEY: Vec3 = g(-6 + SX, -202.4);
const WIZ: Vec3 = g(-7.8 + SX, -201.8);
const CHICK = "penguin0";
const ADULTS = ["penguin1", "penguin2", "penguin3", "penguin4"];
const CARD_STAMPS: Vec3[] = [
  [-6, 1.6, -197],
  [-4.4, 2.2, -199.5],
  [-2.2, 1.4, -201],
  [2.4, 2.6, -201.5],
  [4.4, 1.8, -199.6],
  [6.2, 1.3, -197.8],
  [-7.6, 1.9, -200.5],
  [7.8, 2.2, -201],
];

const atSlab = (glow = 0) => ({ ...frozenColony(0.3), monolith: { at: SLAB, glow }, bureau: { at: BUREAU_PARK } });

const cuts: Record<string, Cut> = {
  "vl6-slab": {
    id: "vl6-slab",
    dur: 21,
    player: false,
    shots: [
      { at: 0, eye: [-30, 0.8, -193], eye2: [-30.6, 1.0, -195], look: [-32, 3, -206], fov: 50 },
      { at: 4.8, eye: [-31.6, 1.25, -203.7], look: [-33.8, 0.95, -201.8], fov: 40 },
      { at: 8.4, eye: [-30.0, 1.45, -204.8], look: [-32.4, 1.2, -202.4], fov: 44 },
      { at: 10.8, eye: [-31.6, 1.25, -203.7], look: [-33.8, 0.95, -201.8], fov: 36 },
      { at: 13, eye: [-29.6, 1.6, -203], look: [-32, 2, -205.2], fov: 42 },
      { at: 17, eye: [-32, 2.4, -202], eye2: [-32, 2.4, -205.0], look: [-32, 2.4, -206], fov: 50 },
    ],
    lines: [
      { at: 0.8, who: "wizard", mood: "calm", text: "This slab was here before the beach. Before the sea, maybe.", dur: 4 },
      { at: 5, who: "wizard", mood: "calm", text: "It remembers everything anybody ever built.", dur: 3 },
      { at: 8.6, who: "vibey", mood: "question", text: "Even the things that got stamped?", dur: 2 },
      { at: 11, who: "wizard", mood: "whisper", text: "Especially those.", dur: 1.6 },
      { at: 15.6, who: "vibey", mood: "whisper", text: "It's warm.", dur: 1.4 },
    ],
    cues: [
      { at: 0, run: (a) => { a.host.sky("aurora"); a.put("vibey", VIBEY, SLAB, "idle"); a.put("wizard", WIZ, VIBEY, "idle"); } },
      { at: 0.8, run: (a) => mood(a, "wizard", "talk") },
      { at: 8.6, run: (a) => { mood(a, "wizard", "idle"); face(a, "vibey", WIZ); mood(a, "vibey", "talk"); } },
      { at: 11, run: (a) => { mood(a, "vibey", "idle"); mood(a, "wizard", "talk"); } },
      { at: 13, run: (a) => { mood(a, "wizard", "idle"); face(a, "vibey", SLAB); mood(a, "vibey", "point"); } },
    ],
    tick: (a, t) => {
      const f = ramp(t, 18.4, 2.2);
      dress(a, t, { ...atSlab(ramp(t, 13.5, 1.6) + f), spark: { actor: "vibey", amount: 1 + ramp(t, 13.5, 3) }, flash: { at: [-32, 2.4, -205.2], amount: f } });
    },
  },

  "vl6-memory": scene(
    {
      id: "vl6-memory",
      dur: 50,
      player: false,
      shots: [
        { at: 0, eye: [6, 2.6, -190], eye2: [5, 2.2, -191], look: [0, 1, -201], fov: 50 },
        { at: 5.2, eye: [2.2, 0.7, -196.4], look: [0.6, 0.45, -198.8], fov: 40 },
        { at: 10.8, eye: [0, 3.4, -191], eye2: [-2, 3.8, -191.4], look: [0, 1.2, -200], fov: 52 },
        { at: 14.4, eye: [2.4, 1.0, -194.8], eye2: [2.2, 1.0, -195.2], look: [0.8, 0.9, -197.4], fov: 40 },
        { at: 21.8, eye: [0, 1.4, -193], look: [0, 1, -212], fov: 46 },
        { at: 25.8, eye: [-1, 0.5, -201.6], look: [0, 1.2, -205.6], fov: 44 },
        { at: 29.6, eye: [0, 3.4, -191], look: [0, 1, -200], fov: 54 },
        { at: 33.2, eye: [2.6, 1.0, -195.8], look: [0.8, 0.5, -198.8], fov: 40 },
        { at: 36.2, eye: [1.2, 0.62, -197.6], look: [0.8, 0.55, -198.8], fov: 36 },
        { at: 40, eye: [0, 6, -192], eye2: [0, 10, -188], look: [0, 0.5, -200], fov: 55 },
        { at: 44.2, eye: [2.6, 0.9, -195.6], eye2: [2.4, 0.9, -195.9], look: [0.8, 0.6, -198], fov: 38 },
      ],
      lines: [
        { at: 0.6, who: "wizard", mood: "calm", text: "Long ago, before anyone, there was a chick on this beach.", dur: 4.2 },
        { at: 5.4, who: "wizard", mood: "calm", text: "He had no friends, and no permit. He had cardboard.", dur: 4.4 },
        { at: 11, who: "wizard", mood: "calm", text: "He built a whole city.", dur: 2.2 },
        { at: 14.6, who: "wizard", mood: "calm", text: "And then he built the one thing every city needs.", dur: 3.6 },
        { at: 19.6, who: "wizard", mood: "whisper", text: "Somebody to live in it.", dur: 2 },
        { at: 26, who: "legion", actor: "penguin1", mood: "calm", text: "This beach is not zoned for cities.", dur: 2.8 },
        { at: 29.8, who: "legion", actor: "penguin1", mood: "calm", text: "Denied.", dur: 1.2 },
        { at: 33.4, who: "wizard", mood: "sad", text: "They flattened it. Every tower.", dur: 2.6 },
        { at: 36.4, who: "wizard", mood: "sad", text: "They gave him a clipboard instead.", dur: 2.8 },
        { at: 40, who: "wizard", mood: "calm", text: "And he decided that if he could not build, nobody would.", dur: 4 },
        { at: 44.4, who: "wizard", mood: "whisper", text: "He kept one thing.", dur: 1.8 },
      ],
      cues: [
        {
          at: 0,
          run: (a) => {
            a.host.sky("day");
            a.stage.actor(CHICK)?.resize?.(0.48);
          },
        },
        { at: 0.2, run: (a) => a.stage.actor(CHICK)?.resize?.(0.48) },
        { at: 21.6, run: (a) => mood(a, CHICK, "cheer") },
        { at: 24, run: (a) => { mood(a, CHICK, "idle"); face(a, CHICK, g(0, -205)); } },
        { at: 26, run: (a) => mood(a, "penguin1", "talk") },
        { at: 29.8, run: (a) => moods(a, ADULTS, "point") },
        { at: 32.6, run: (a) => { moods(a, ADULTS, "idle"); face(a, CHICK, g(1.2, -195)); } },
        { at: 44.6, run: (a) => face(a, CHICK, g(0.8, -197.4)) },
      ],
      tick: (a, t) => {
        a.stage.actor(CHICK)?.resize?.(0.48);
        dress(a, t, {
          cardboard: { amount: ramp(t, 6, 8), robot: ramp(t, 17, 2), flat: ramp(t, 30.6, 2.6) },
          stamps: CARD_STAMPS.map((p, i) => ({ at: p, age: t - (30.2 + i * 0.28), size: 1.3 })),
          inspector: t > 36.2 ? CHICK : undefined,
        });
      },
    },
    [
      P(CHICK, 0, g(-4, -199.6), g(-1.8, -200.2), 0.7),
      P(CHICK, 8, g(-1.8, -200.2), g(1.6, -199.8), 0.6),
      P(CHICK, 15, g(1.6, -199.8), g(0.8, -198.8), 0.5),
      ...ADULTS.map((id, i) => P(id, 21.6, g(-3 + i * 2, -224), g(-3 + i * 2, -205.4), 2.4)),
      ...ADULTS.map((id, i) => P(id, 41, g(-3 + i * 2, -205.4), g(-3 + i * 2, -230), 1.6)),
    ],
  ),

  "vl6-truth": {
    id: "vl6-truth",
    dur: 32,
    player: false,
    shots: [
      { at: 0, eye: [-30.0, 1.45, -204.8], eye2: [-30.2, 1.45, -204.5], look: [-32.4, 1.2, -202.4], fov: 44 },
      { at: 2.8, eye: [-31.6, 1.25, -203.7], look: [-33.8, 0.95, -201.8], fov: 40 },
      { at: 11.4, eye: [-27, 1.6, -202], eye2: [-27.4, 1.6, -202.1], look: [-33, 1.6, -202.2], fov: 40 },
      { at: 14.4, eye: [-31.6, 1.25, -203.7], look: [-33.8, 0.95, -201.8], fov: 36 },
      { at: 17.2, eye: [-32, 1.2, -200], look: [0, 40, -300], fov: 50 },
      { at: 23.8, eye: [9, 84, -252], eye2: [7, 84.6, -258], look: [0, 86.4, -288.4], fov: 34 },
      { at: 28.2, eye: [-31.5, 1.5, -204.0], eye2: [-31.6, 1.48, -203.6], look: [-32, 1.4, -202.4], fov: 34 },
    ],
    lines: [
      { at: 0.6, who: "vibey", mood: "whisper", text: "He made me.", dur: 1.6 },
      { at: 3, who: "wizard", mood: "calm", text: "He made you. And then the world told him to stop.", dur: 3.8 },
      { at: 7.4, who: "wizard", mood: "calm", text: "He has been telling everybody to stop ever since.", dur: 3.4 },
      { at: 11.6, who: "vibey", mood: "sad", text: "And the cardboard robot... woke up?", dur: 2.6 },
      { at: 14.6, who: "wizard", mood: "whisper", text: "Sparks are stubborn. They wait.", dur: 2.4 },
      { at: 17.8, who: "inspector", mood: "shout", text: "Attention, Vibe City.", dur: 2.2 },
      { at: 20.6, who: "inspector", mood: "shout", text: "At dawn, the entire city will be reviewed.", dur: 3.2 },
      { at: 24.4, who: "inspector", mood: "shout", text: "Every lamp. Every tower. Every last slide.", dur: 3.6 },
      { at: 28.6, who: "vibey", mood: "calm", text: "Then at dawn, we'll be ready.", dur: 2.4 },
    ],
    cues: [
      { at: 0, run: (a) => { a.host.sky("aurora"); a.put("vibey", VIBEY, WIZ, "talk"); a.put("wizard", WIZ, VIBEY, "idle"); } },
      { at: 2.2, run: (a) => mood(a, "vibey", "idle") },
      { at: 3, run: (a) => mood(a, "wizard", "talk") },
      { at: 11.6, run: (a) => { mood(a, "wizard", "idle"); mood(a, "vibey", "talk"); } },
      { at: 14.6, run: (a) => { mood(a, "vibey", "idle"); mood(a, "wizard", "talk"); } },
      { at: 17.2, run: (a) => { mood(a, "wizard", "idle"); face(a, "vibey", [0, 40, -300]); face(a, "wizard", [0, 40, -300]); } },
      { at: 28.6, run: (a) => { face(a, "vibey", g(-6 + SX, -190)); mood(a, "vibey", "talk"); } },
      { at: 31, run: (a) => mood(a, "vibey", "idle") },
    ],
    tick: (a, t) =>
      dress(a, t, {
        ...frozenColony(0.3),
        monolith: { at: SLAB, glow: 0.3 },
        bureau: { at: BUREAU_PARK, lit: 0.5 + ramp(t, 17.2, 0.6) * 0.5, window: 0.4 + ramp(t, 17.2, 0.6) * 0.6 },
        spark: { actor: "vibey", amount: 1 + ramp(t, 28.4, 2) * 0.8 },
      }),
  },
};

export const EP6: Episode = {
  n: 6,
  title: "The Monolith",
  crawl: [
    "The crew took back the Glow, and the sky over the city is bright again.",
    "Captain Cinder let them go. He remembers something about cardboard.",
    "And somewhere on the beach, the Wizard has been waiting to show Vibey a very old stone.",
  ],
  cuts,
  order: ["vl6-slab", "vl6-memory", "vl6-truth"],
  notes: {
    "vl6-slab": { look: "aurora", score: "wonder", sfx: [[13.5, "hum"], [18.4, "whoosh"]] },
    "vl6-memory": { look: "sepia", score: "memory", sfx: [[30.2, "stamp"], [30.8, "stamp"], [31.4, "stamp"], [32, "stamp"]] },
    "vl6-truth": { look: "aurora", score: "dread", sfx: [[17.2, "horn"]] },
  },
};
