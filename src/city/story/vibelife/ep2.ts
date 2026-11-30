/**
 * Vibe Life, Episode 2: Everyone's a Builder.
 *
 * The morning after First Light: visitors, a building spree, the Wizard's
 * lesson (a spark grows when it is shared), the colony becoming a city, and
 * at dusk the Penguin Legion walking up out of the sea with a notice.
 *
 * World coordinates throughout (Colony Beach is the north beach, sea at -z).
 * Until the city is built, every camera stands on the land side looking out
 * to sea, so the city that comes later stays behind it.
 */
import type { Cut, Vec3 } from "../script";
import { dress, g, ramp, SPOT, COLONY, type Dress } from "./set";
import { face, mood, moods, P, scene, type Episode } from "./kit";

const V: Vec3 = g(1.5, -198.5);
const PIP: Vec3 = g(-0.5, -199.6);
const TOAD: Vec3 = g(-3.2, -197.6);
const COW: Vec3 = g(-5.4, -198.8);
const PUG: Vec3 = g(-2.0, -196.6);
const SCRAP: Vec3 = g(5.4, -195.6);

/** The Legion walks up out of the sea, and later back into it. */
const LEGION_PATHS = [
  P("frostbeak", 0, g(-3.2, -226), g(-3.4, -201.9), 1.42),
  P("frostbeak", 32.8, g(-3.4, -201.9), g(-3, -232), 1.4),
  ...Array.from({ length: 12 }, (_, i) => {
    const row = Math.floor(i / 4);
    const x = ((i % 4) - 1.5) * 2.6 + (row % 2) * 1.2;
    return [P(`penguin${i}`, 0, g(x, -229 - row * 1.5), g(x, -207 - row * 1.5), 1.1), P(`penguin${i}`, 33.4 + row * 0.4, g(x, -207 - row * 1.5), g(x, -238), 1.2)];
  }).flat(),
];

const morning = (extra: Dress = {}): Dress => ({ lamp: { grow: 1, lit: 0.35 }, house: { grow: 1 }, ...extra });

const cuts: Record<string, Cut> = {
  "vl2-visitors": scene({
    id: "vl2-visitors",
    dur: 30,
    player: false,
    shots: [
      { at: 0, eye: [12, 7, -183], eye2: [7, 4.2, -186], look: [-2, 1, -199], look2: [-1, 1, -199], fov: 50 },
      { at: 7.2, eye: [-1.0, 1.0, -193.8], look: [-3.2, 0.7, -197.6], fov: 40 },
      { at: 10.4, eye: [-2.4, 1.7, -194.2], look: [-5.4, 1.3, -198.8], fov: 40 },
      { at: 14.0, eye: [0.2, 0.7, -194.0], look: [-2.0, 0.45, -196.6], fov: 40 },
      { at: 17.4, eye: [3.8, 1.4, -194.8], look: [0.4, 0.9, -199], fov: 44 },
      { at: 22.6, eye: [0.8, 2.4, -192.4], eye2: [0.5, 2.0, -193.4], look: [-1.5, 0.9, -198.5], fov: 50 },
    ],
    lines: [
      { at: 0.8, who: "narrator", mood: "calm", text: "Word travels fast on a beach with only one lamp.", dur: 3.4 },
      { at: 4.4, who: "narrator", mood: "calm", text: "By morning, there were visitors.", dur: 2.6 },
      { at: 7.4, who: "toadstool", mood: "excited", text: "Is this the place? Where the robot makes stuff?", dur: 2.8 },
      { at: 10.6, who: "cow", mood: "calm", text: "I walked here from very far away. I would like a barn.", dur: 3.4 },
      { at: 14.2, who: "pug", mood: "excited", text: "I would like a bone. A big one. To live in.", dur: 3 },
      { at: 17.6, who: "pip", mood: "question", text: "Can they stay, Vibey? Can they?", dur: 2.6 },
      { at: 20.4, who: "vibey", mood: "calm", text: "One at a time, everybody.", dur: 2.2 },
      { at: 23, who: "vibey", mood: "excited", text: "Actually, no. Forget that. Everybody, all at once!", dur: 3.4 },
    ],
    cues: [
      {
        at: 0,
        run: (a) => {
          a.host.sky("day");
          a.put("vibey", V, TOAD, "idle");
          a.put("pip", PIP, TOAD, "idle");
        },
      },
      { at: 7.4, run: (a) => { face(a, "toadstool", V); mood(a, "toadstool", "talk"); } },
      { at: 10.4, run: (a) => { mood(a, "toadstool", "idle"); face(a, "cow", V); mood(a, "cow", "talk"); } },
      { at: 14.2, run: (a) => { mood(a, "cow", "idle"); face(a, "pug", V); mood(a, "pug", "talk"); } },
      { at: 17.6, run: (a) => { mood(a, "pug", "idle"); face(a, "pip", V); mood(a, "pip", "talk"); } },
      { at: 20.4, run: (a) => { mood(a, "pip", "idle"); mood(a, "vibey", "talk"); } },
      { at: 23, run: (a) => { mood(a, "vibey", "cheer"); } },
      { at: 25.4, run: (a) => moods(a, ["toadstool", "pug", "pip"], "cheer") },
    ],
    tick: (a, t) => dress(a, t, morning()),
  }, [P("toadstool", 0, g(-26, -196), TOAD, 3.6), P("cow", 0, g(-30, -199.5), COW, 2.1), P("pug", 0, g(-24, -191), PUG, 2.6)]),

  "vl2-build": scene({
    id: "vl2-build",
    dur: 35,
    player: false,
    shots: [
      { at: 0, eye: [-0.6, 1.3, -194.4], look: [-3, 1.0, -198], fov: 44 },
      { at: 6.2, eye: [-5.5, 2.4, -187.5], eye2: [-6.2, 2.8, -187], look: [-12.5, 3.2, -196.5], fov: 52 },
      { at: 10.8, eye: [8.2, 2.4, -191], eye2: [8.8, 2.2, -191.6], look: [13.5, 2, -199.5], fov: 48 },
      { at: 17.8, eye: [-15.6, 2.2, -191.4], eye2: [-16.0, 2.0, -192], look: [-18, 1.4, -201], fov: 50 },
      { at: 22.8, eye: [11.5, 1.8, -189.6], look: [5.6, 1.2, -195.4], fov: 42 },
      { at: 26.8, eye: [3.4, 1.6, -195.4], look: [1.5, 1.35, -198.5], fov: 38 },
      { at: 30.4, eye: [16.5, 2.2, -188.2], eye2: [16, 2.4, -188.6], look: [7.5, 1.8, -195.5], fov: 46 },
    ],
    lines: [
      { at: 0.5, who: "vibey", mood: "excited", text: "Toadstool, you first. What do you see?", dur: 2.6 },
      { at: 3.2, who: "toadstool", mood: "excited", text: "Mushrooms! But tall! Like, really, really tall!", dur: 2.8 },
      { at: 9, who: "toadstool", mood: "shout", text: "IT'S PERFECT!", dur: 1.6 },
      { at: 13.8, who: "cow", mood: "calm", text: "Yes. That is a barn.", dur: 2 },
      { at: 16, who: "cow", mood: "calm", text: "I am going to stand in it.", dur: 1.8 },
      { at: 20.8, who: "pug", mood: "shout", text: "Best. House. Ever.", dur: 2 },
      { at: 23.2, who: "scrap", mood: "question", text: "Hold on. You built all this without a single blueprint?", dur: 3.4 },
      { at: 27, who: "vibey", mood: "calm", text: "Blueprints are just drawings with rules. We skipped the rules.", dur: 3.4 },
      { at: 30.8, who: "scrap", mood: "calm", text: "Huh.", dur: 1.2 },
      { at: 32.4, who: "scrap", mood: "excited", text: "I like you.", dur: 1.6 },
    ],
    cues: [
      {
        at: 0,
        run: (a) => {
          a.host.sky("day");
          a.put("vibey", V, TOAD, "talk");
          a.put("pip", PIP, V, "idle");
          a.put("toadstool", TOAD, V, "idle");
          a.put("cow", COW, V, "idle");
          a.put("pug", PUG, V, "idle");
        },
      },
      { at: 3.2, run: (a) => { mood(a, "vibey", "idle"); mood(a, "toadstool", "talk"); } },
      { at: 6, run: (a) => { face(a, "vibey", SPOT.toad); mood(a, "vibey", "point"); mood(a, "toadstool", "idle"); } },
      { at: 6.6, run: (a) => a.host.sound("chime") },
      { at: 9, run: (a) => { mood(a, "toadstool", "cheer"); mood(a, "vibey", "idle"); } },
      { at: 10.8, run: (a) => { face(a, "vibey", SPOT.barn); mood(a, "vibey", "point"); a.host.sound("chime"); } },
      { at: 13.8, run: (a) => mood(a, "vibey", "idle") },
      { at: 17.8, run: (a) => { face(a, "vibey", SPOT.bone); mood(a, "vibey", "point"); a.host.sound("chime"); } },
      { at: 20.8, run: (a) => { mood(a, "vibey", "idle"); mood(a, "pug", "cheer"); } },
      { at: 22.8, run: (a) => face(a, "vibey", SCRAP) },
      { at: 23.4, run: (a) => mood(a, "scrap", "talk") },
      { at: 26.8, run: (a) => { a.put("scrap", SCRAP, V, "idle"); mood(a, "vibey", "talk"); } },
      { at: 30.4, run: (a) => { mood(a, "vibey", "idle"); mood(a, "scrap", "talk"); a.host.sound("chime"); } },
      { at: 33.6, run: (a) => moods(a, ["vibey", "scrap"], "cheer") },
    ],
    tick: (a, t) =>
      dress(
        a,
        t,
        morning({
          buildings: {
            toad: { grow: (t - 6.6) / 2.2 },
            barn: { grow: (t - 11.4) / 2.0 },
            bone: { grow: (t - 18.4) / 2.0 },
            shop: { grow: (t - 31) / 2.0 },
          },
        }),
      ),
  }, [
    P("cow", 13.8, COW, g(11.6, -196.6), 1.4),
    P("pug", 19.4, PUG, g(-15.4, -197.4), 3.2),
    P("scrap", 22.8, g(16, -190.5), SCRAP, 2.4),
  ]),

  "vl2-spark": scene({
    id: "vl2-spark",
    dur: 32,
    player: false,
    shots: [
      { at: 0, eye: [38.0, 2.0, -192], eye2: [37.0, 1.9, -192.6], look: [30.0, 1.4, -200], fov: 46 },
      { at: 5.2, eye: [27.5, 1.6, -184.5], eye2: [28, 2.2, -184], look: [21, 5, -192], look2: [21, 7.5, -192], fov: 54 },
      { at: 10.2, eye: [29.6, 1.85, -197.2], look: [32.0, 1.75, -201], fov: 38 },
      { at: 13.8, eye: [31.2, 1.6, -196.2], look: [28.0, 1.35, -198.6], fov: 38 },
      { at: 15.6, eye: [29.6, 1.85, -197.2], look: [32.0, 1.75, -201], fov: 36 },
      { at: 20.2, eye: [30.0, 1.5, -193], eye2: [30.0, 1.5, -195], look: [30.0, 1.3, -200], fov: 44 },
      { at: 25, eye: [29.4, 1.4, -196.4], eye2: [29.1, 1.4, -196.8], look: [28.0, 1.3, -198.6], fov: 34 },
    ],
    lines: [
      { at: 0.8, who: "wizard", mood: "calm", text: "Little robot.", dur: 1.6 },
      { at: 2.6, who: "vibey", mood: "question", text: "Hello? Are you here for a house too?", dur: 2.6 },
      { at: 5.4, who: "wizard", mood: "calm", text: "I brought my own.", dur: 2 },
      { at: 10.4, who: "wizard", mood: "calm", text: "That hum in your chest. Do you know what it is?", dur: 3.2 },
      { at: 14, who: "vibey", mood: "question", text: "Hungry?", dur: 1.2 },
      { at: 15.8, who: "wizard", mood: "calm", text: "It's a spark. Everybody has one. Most of them forget.", dur: 4 },
      { at: 20.4, who: "wizard", mood: "whisper", text: "Here is the strange part. Every time you share it, it grows.", dur: 4.2 },
      { at: 25.2, who: "vibey", mood: "whisper", text: "So if everybody builds...", dur: 2.2 },
      { at: 27.8, who: "wizard", mood: "calm", text: "Then nobody can ever turn the lights out.", dur: 3.2 },
    ],
    cues: [
      {
        at: 0,
        run: (a) => {
          a.host.sky("sunset");
          a.put("wizard", g(32, -201), g(28, -198.5), "idle");
        },
      },
      { at: 0.8, run: (a) => mood(a, "wizard", "talk") },
      { at: 2.6, run: (a) => { mood(a, "wizard", "idle"); face(a, "vibey", g(32, -201)); mood(a, "vibey", "talk"); } },
      { at: 5.4, run: (a) => { mood(a, "vibey", "idle"); mood(a, "wizard", "point"); a.host.sound("chime"); } },
      { at: 10.4, run: (a) => mood(a, "wizard", "talk") },
      { at: 14, run: (a) => { mood(a, "wizard", "idle"); mood(a, "vibey", "talk"); } },
      { at: 15.8, run: (a) => { mood(a, "vibey", "idle"); mood(a, "wizard", "talk"); } },
      { at: 25.2, run: (a) => { mood(a, "wizard", "idle"); mood(a, "vibey", "talk"); } },
      { at: 27.8, run: (a) => { mood(a, "vibey", "idle"); mood(a, "wizard", "talk"); } },
      { at: 31, run: (a) => mood(a, "wizard", "idle") },
    ],
    tick: (a, t) =>
      dress(a, t, {
        ...COLONY,
        buildings: { toad: { grow: 1 }, barn: { grow: 1 }, bone: { grow: 1 }, shop: { grow: 1 }, spire: { grow: (t - 6) / 2.6 } },
        spark: { actor: "vibey", amount: 0.55 + ramp(t, 20.6, 4.5) * 1.1 },
      }),
  }, [P("vibey", 0, g(24, -196.5), g(28, -198.6), 1.4)]),

  "vl2-grow": {
    id: "vl2-grow",
    dur: 22,
    player: false,
    shots: [
      { at: 0, eye: [0, 3, -200], eye2: [0, 34, -176], look: [0, 4, -150], look2: [0, 8, -60], fov: 56 },
      { at: 6.4, eye: [-130, 70, -130], eye2: [-96, 62, -150], look: [0, 10, 0], look2: [10, 10, -10], fov: 52 },
      { at: 11.6, eye: [284, 150, -2], eye2: [276, 146, -14], look: [360, 160, 86], fov: 50 },
      { at: 16.4, eye: [34, 22, -236], eye2: [26, 18, -232], look: [0, 6, -180], fov: 52 },
    ],
    lines: [
      { at: 0.6, who: "narrator", mood: "calm", text: "So they built.", dur: 1.8 },
      { at: 2.8, who: "narrator", mood: "calm", text: "Roads, then towers. Then a rocket, because Pug asked nicely.", dur: 4.6 },
      { at: 8.6, who: "narrator", mood: "calm", text: "The beach became a colony. The colony became a city.", dur: 4.4 },
      { at: 14.2, who: "narrator", mood: "calm", text: "And everybody who arrived brought one more light.", dur: 4 },
    ],
    cues: [{ at: 0, run: (a) => a.host.sky("day") }],
    tick: (a, t) => dress(a, t, { ...COLONY, lamp: { grow: 1, lit: 0.35 } }),
  },

  "vl2-notice": scene({
    id: "vl2-notice",
    dur: 42,
    player: false,
    shots: [
      { at: 0, eye: [2.2, 1.05, -190.6], eye2: [1.8, 1.1, -191.6], look: [0, 1.0, -215], fov: 50 },
      { at: 6, eye: [0.6, 1.15, -193.4], eye2: [0.6, 1.1, -194.2], look: [-1, 1, -212], fov: 46 },
      { at: 11.4, eye: [-1.2, 0.32, -206.8], look: [-2, 0.7, -215], fov: 44 },
      { at: 16.4, eye: [-1.6, 1.5, -198.8], look: [-3.4, 1.4, -203], fov: 40 },
      { at: 18.6, eye: [-2.7, 1.6, -198.4], look: [-3.4, 1.55, -200.2], fov: 32 },
      { at: 19.8, eye: [-2.1, 0.85, -199.6], look: [-3.3, 1.6, -202], fov: 42 },
      { at: 24.2, eye: [-0.4, 0.85, -195.2], look: [-1.6, 0.6, -197.4], fov: 38 },
      { at: 26.0, eye: [-2.6, 1.4, -200.0], look: [-3.3, 1.75, -202], fov: 34 },
      { at: 28.4, eye: [1.4, 1.6, -195.6], look: [0, 1.4, -198], fov: 38 },
      { at: 30.4, eye: [-2.6, 1.4, -200.0], look: [-3.3, 1.75, -202], fov: 30 },
      { at: 33, eye: [0.6, 2.6, -189.6], eye2: [0.4, 3.0, -189], look: [-1, 1, -212], fov: 50 },
      { at: 37.4, eye: [-1.0, 1.5, -195.6], eye2: [-1.6, 1.5, -196.6], look: [-3.4, 1.4, -200.2], fov: 40 },
    ],
    lines: [
      { at: 2.2, who: "pip", mood: "whisper", text: "Vibey? The sea is walking.", dur: 2.4 },
      { at: 5.2, who: "vibey", mood: "whisper", text: "Everybody, stay behind me.", dur: 2.2 },
      { at: 19.6, who: "frostbeak", mood: "calm", text: "By order of the Bureau, all building on this beach now requires a permit.", dur: 4.6 },
      { at: 24.4, who: "pip", mood: "question", text: "Even my slide?", dur: 1.6 },
      { at: 26.2, who: "frostbeak", mood: "calm", text: "Especially the slide.", dur: 2 },
      { at: 28.6, who: "vibey", mood: "question", text: "Who is the Bureau?", dur: 1.8 },
      { at: 30.6, who: "frostbeak", mood: "calm", text: "You'll meet him.", dur: 2 },
    ],
    cues: [
      {
        at: 0,
        run: (a) => {
          a.host.sky("night");
          const crew: Array<[string, Vec3]> = [
            ["vibey", g(0, -198)],
            ["pip", g(-1.6, -197.4)],
            ["toadstool", g(2, -196.8)],
            ["cow", g(-3.8, -196.4)],
            ["pug", g(1, -196.0)],
            ["scrap", g(4, -197)],
          ];
          for (const [id, p] of crew) a.put(id, p, g(p[0], -215), "idle");
        },
      },
      { at: 2.2, run: (a) => mood(a, "pip", "talk") },
      { at: 5.2, run: (a) => { mood(a, "pip", "idle"); mood(a, "vibey", "talk"); } },
      { at: 7.4, run: (a) => mood(a, "vibey", "idle") },
      { at: 17.4, run: (a) => face(a, "frostbeak", SPOT.notice) },
      { at: 18.4, run: (a) => { mood(a, "frostbeak", "point"); a.host.sound("thud"); } },
      { at: 19.6, run: (a) => { face(a, "frostbeak", g(0, -198)); mood(a, "frostbeak", "talk"); } },
      { at: 24.4, run: (a) => { mood(a, "frostbeak", "idle"); face(a, "pip", g(-3.4, -201.9)); mood(a, "pip", "talk"); } },
      { at: 26.2, run: (a) => { mood(a, "pip", "idle"); mood(a, "frostbeak", "talk"); } },
      { at: 28.6, run: (a) => { mood(a, "frostbeak", "idle"); face(a, "vibey", g(-3.4, -201.9)); mood(a, "vibey", "talk"); } },
      { at: 30.6, run: (a) => { mood(a, "vibey", "idle"); mood(a, "frostbeak", "talk"); } },
      { at: 32.8, run: (a) => mood(a, "frostbeak", "idle") },
      { at: 37.4, run: (a) => { a.put("vibey", g(-1.4, -197.8), SPOT.notice, "idle"); } },
    ],
    tick: (a, t) =>
      dress(a, t, {
        ...COLONY,
        notice: (t - 18.4) / 0.5,
        spark: { actor: "vibey", amount: t < 37 ? 1 : 1 - ramp(t, 38.5, 2.5) * 0.55 },
      }),
  }, LEGION_PATHS),
};

export const EP2: Episode = {
  n: 2,
  title: "Everyone's a Builder",
  crawl: [
    "One robot. One friend called Pip. One lamp on one dark beach.",
    "It was not much of a colony. It was not much of anything. But the light could be seen from very far away.",
    "And far out on the cold water, somebody had started taking notes.",
  ],
  cuts,
  order: ["vl2-visitors", "vl2-build", "vl2-spark", "vl2-grow", "vl2-notice"],
  notes: {
    "vl2-visitors": { look: "day", score: "bright" },
    "vl2-build": { look: "day", score: "bright", sfx: [[6.6, "pop"], [11.4, "pop"], [18.4, "pop"], [31, "pop"]] },
    "vl2-spark": { look: "warm", score: "wonder", sfx: [[6, "rumble"], [6.4, "pop"]] },
    "vl2-grow": { look: "day", score: "wonder" },
    "vl2-notice": { look: "night", score: "tense", sfx: [[0, "surf"], [11, "march"], [18.4, "stamp"]] },
  },
};
