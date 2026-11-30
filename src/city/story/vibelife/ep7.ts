/**
 * Vibe Life, Episode 7: The Final Draft.
 *
 * Dawn. The Bureau comes down over Colony Beach and the whole Legion lines
 * the sand. The crew walk down the dune to meet it (Dusty and Bones with
 * them). Vibey tells the Inspector what he made; everybody stands in front
 * of Vibey; then everybody builds at once, faster than any stamp. Cinder
 * switches the cold engine off, the Bureau drifts away, and the Inspector
 * folds a very small cardboard house. It needs a slide. Last, an egg.
 */
import type { Cut, Vec3 } from "../script";
import { COLONY, dress, frozenColony, g, ramp } from "./set";
import { BUREAU_PARK } from "./ep3";
import { face, mood, moods, P, scene, type Episode } from "./kit";

const INSP: Vec3 = g(0, -204.6);
const GENS: Array<[string, Vec3]> = [
  ["frostbeak", g(-3, -206.4)],
  ["shimmer", g(-5.6, -207.4)],
];
/** The crew's line, left to right as the camera on the sea sees it. */
const LINE: Array<[string, number]> = [
  ["bones", -6.4],
  ["dusty", -4.8],
  ["cow", -3.2],
  ["toadstool", -1.6],
  ["vibey", 0],
  ["pip", 1.4],
  ["pug", 2.6],
  ["scrap", 4],
  ["wizard", 5.6],
];
const LZ = -197.6;
const lineAt = (id: string, dz = 0): Vec3 => g(LINE.find(([k]) => k === id)![1], LZ - dz);

const BUREAU_LOW: Vec3 = [0, 34, -262];
const lowering = (t: number): Vec3 => {
  const k = ramp(t, 0, 20);
  return [0, BUREAU_PARK[1] + (BUREAU_LOW[1] - BUREAU_PARK[1]) * k, BUREAU_PARK[2] + (BUREAU_LOW[2] - BUREAU_PARK[2]) * k];
};
const leaving = (t: number): Vec3 => {
  const k = ramp(t, 20, 14);
  return [0, BUREAU_LOW[1] + 70 * k, BUREAU_LOW[2] - 180 * k];
};

/** Where the builds of everybody-at-once stand (the same spiral as the set's). */
const burstSpot = (i: number): Vec3 => {
  const a = i * 2.39996;
  const r = 5 + Math.sqrt(i) * 3.1;
  const x = Math.cos(a) * r * 1.5;
  const z = -197 + Math.sin(a) * r * 0.55;
  return g(x, z, 1.6);
};

function legion(a: Parameters<NonNullable<Cut["tick"]>>[0]) {
  for (let i = 0; i < 18; i++) {
    const row = i % 2;
    const x = -21 + Math.floor(i / 2) * 5.2 + row * 2.6;
    a.put(`penguin${i}`, g(x, -208.4 - row * 1.8), g(x, -190), "idle");
  }
}
const standOff = (a: Parameters<NonNullable<Cut["tick"]>>[0], crew = true) => {
  a.put("inspector", INSP, g(0, -197.6), "idle");
  for (const [id, p] of GENS) a.put(id, p, g(0, -197.6), "idle");
  legion(a);
  if (crew) for (const [id] of LINE) a.put(id, lineAt(id), INSP, "idle");
};

const cuts: Record<string, Cut> = {
  "vl7-dawn": scene(
    {
      id: "vl7-dawn",
      dur: 37,
      player: false,
      shots: [
        { at: 0, eye: [14, 10, -180], eye2: [10, 8, -183], look: [0, 22, -270], fov: 56 },
        { at: 6, eye: [0, 1, -206], look: [0, 30, -262], look2: [0, 28, -258], fov: 72 },
        { at: 9.2, eye: [-22, 1.4, -203.5], eye2: [-14, 1.4, -203.5], look: [0, 1.2, -208.6], fov: 44 },
        { at: 13.8, eye: [0, 0.6, -201], eye2: [0, 0.6, -200.6], look: [0, 1.7, -190], fov: 52 },
        { at: 24.4, eye: [-4.2, 1.75, -200.4], look: [-4.8, 1.65, -197.6], fov: 36 },
        { at: 30.4, eye: [-5.8, 1.6, -200.4], look: [-6.4, 1.2, -197.6], fov: 36 },
        { at: 33.4, eye: [0.6, 1.5, -200.6], look: [0, 1.4, -197.6], fov: 36 },
      ],
      lines: [
        { at: 0.8, who: "narrator", mood: "calm", text: "Dawn came cold.", dur: 2 },
        { at: 3.6, who: "narrator", mood: "calm", text: "The Bureau came down out of the sky, low enough to touch.", dur: 4.2 },
        { at: 9.4, who: "narrator", mood: "calm", text: "Every penguin in the Legion stood on the sand.", dur: 3.4 },
        { at: 14, who: "narrator", mood: "calm", text: "And on the other side of the beach...", dur: 3 },
        { at: 24.6, who: "dusty", mood: "calm", text: "Heard there was a fight about building.", dur: 2.6 },
        { at: 27.4, who: "dusty", mood: "calm", text: "Me and Bones, we build fences. Real nice fences.", dur: 3 },
        { at: 30.6, who: "bones", mood: "question", text: "Has anybody seen my head? It was confiscated.", dur: 2.8 },
        { at: 33.6, who: "vibey", mood: "calm", text: "Welcome to the colony.", dur: 2.2 },
      ],
      cues: [
        { at: 0, run: (a) => { a.host.sky("sunset"); standOff(a, false); } },
        { at: 24.6, run: (a) => { face(a, "dusty", lineAt("vibey")); mood(a, "dusty", "talk"); } },
        { at: 30.6, run: (a) => { mood(a, "dusty", "idle"); face(a, "bones", lineAt("vibey")); mood(a, "bones", "talk"); } },
        { at: 33.6, run: (a) => { mood(a, "bones", "idle"); face(a, "vibey", lineAt("bones")); mood(a, "vibey", "talk"); } },
        { at: 36, run: (a) => { mood(a, "vibey", "idle"); for (const [id] of LINE) face(a, id, INSP); } },
      ],
      tick: (a, t) =>
        dress(a, t, {
          ...frozenColony(0.3 + ramp(t, 2, 10) * 0.7),
          bureau: { at: lowering(t) },
          inspector: "inspector",
          snow: { amount: 0.3 + ramp(t, 0, 8) * 0.6, at: [0, 0, -200] },
          spark: { actor: "vibey", amount: 1.2 },
        }),
    },
    LINE.map(([id, x], i) => P(id, 17 + (i % 3) * 0.3, g(x * 1.2, -186), g(x, LZ), 1.65)),
  ),

  "vl7-face": scene(
    {
      id: "vl7-face",
      dur: 38,
      player: false,
      shots: [
        { at: 0, eye: [10, 1.8, -201.2], eye2: [9.6, 1.8, -201.2], look: [0, 1.6, -201.2], fov: 40 },
        { at: 2.2, eye: [0.7, 1.5, -200.6], look: [0, 1.4, -197.6], fov: 36 },
        { at: 5.8, eye: [0.4, 1.5, -201.6], look: [0, 2.8, -204.6], fov: 38 },
        { at: 9.8, eye: [0.7, 1.5, -200.6], eye2: [0.6, 1.5, -200.2], look: [0, 1.4, -197.6], fov: 34 },
        { at: 15.8, eye: [0.25, 0.45, -202.4], look: [0, 3.2, -204.6], fov: 52 },
        { at: 19.4, eye: [0.7, 0.8, -202.2], look: [0.2, 0.6, -199.4], fov: 40 },
        { at: 23.8, eye: [0, 1.6, -203.2], eye2: [0, 1.6, -202.8], look: [0, 1.2, -197.6], fov: 62 },
        { at: 32.4, eye: [1.2, 3.6, -206.4], look: [0, 1.4, -198], fov: 44 },
        { at: 35.6, eye: [0.7, 1.5, -200.6], eye2: [0.6, 1.5, -200.3], look: [0, 1.4, -197.6], fov: 34 },
      ],
      lines: [
        { at: 0.6, who: "inspector", mood: "calm", text: "Robot.", dur: 1.4 },
        { at: 2.4, who: "vibey", mood: "calm", text: "You made me.", dur: 1.6 },
        { at: 6, who: "inspector", mood: "calm", text: "I made a mistake. Mistakes get filed.", dur: 3.2 },
        { at: 10, who: "vibey", mood: "calm", text: "You made a builder. That's not a mistake. That's the best thing anybody ever did on this beach.", dur: 5.6 },
        { at: 16, who: "inspector", mood: "calm", text: "Stand aside. All of you. Or be stamped.", dur: 3.2 },
        { at: 19.6, who: "pip", mood: "shout", text: "No!", dur: 1 },
        { at: 21.2, who: "pip", mood: "calm", text: "If you stamp him, you stamp me.", dur: 2.4 },
        { at: 24, who: "toadstool", mood: "shout", text: "And me!", dur: 1.2 },
        { at: 25.4, who: "cow", mood: "calm", text: "And me. Slowly.", dur: 1.8 },
        { at: 27.4, who: "pug", mood: "excited", text: "And me. I have the paperwork.", dur: 2.2 },
        { at: 29.9, who: "bones", mood: "excited", text: "And me, if you can find me.", dur: 2.2 },
        { at: 32.6, who: "inspector", mood: "calm", text: "Very well.", dur: 1.6 },
        { at: 35.8, who: "vibey", mood: "shout", text: "Everybody! BUILD!", dur: 1.8 },
      ],
      cues: [
        { at: 0, run: (a) => { a.host.sky("sunset"); standOff(a); } },
        { at: 0.6, run: (a) => mood(a, "inspector", "talk") },
        { at: 2.4, run: (a) => { mood(a, "inspector", "idle"); mood(a, "vibey", "talk"); } },
        { at: 6, run: (a) => { mood(a, "vibey", "idle"); mood(a, "inspector", "talk"); } },
        { at: 10, run: (a) => { mood(a, "inspector", "idle"); mood(a, "vibey", "talk"); } },
        { at: 16, run: (a) => { mood(a, "vibey", "idle"); mood(a, "inspector", "point"); } },
        { at: 19.6, run: (a) => { mood(a, "inspector", "idle"); mood(a, "pip", "talk"); } },
        { at: 23.6, run: (a) => mood(a, "pip", "idle") },
        { at: 24, run: (a) => mood(a, "toadstool", "cheer") },
        { at: 25.4, run: (a) => { mood(a, "toadstool", "idle"); mood(a, "cow", "talk"); } },
        { at: 27.4, run: (a) => { mood(a, "cow", "idle"); mood(a, "pug", "talk"); } },
        { at: 29.9, run: (a) => { mood(a, "pug", "idle"); mood(a, "bones", "talk"); } },
        { at: 32.6, run: (a) => { mood(a, "bones", "idle"); mood(a, "inspector", "point"); } },
        { at: 35.8, run: (a) => { mood(a, "vibey", "cheer"); } },
      ],
      tick: (a, t) =>
        dress(a, t, {
          ...frozenColony(1),
          bureau: { at: BUREAU_LOW },
          inspector: "inspector",
          snow: { amount: 0.9, at: [0, 0, -200] },
          spark: { actor: "vibey", amount: 1.2 + ramp(t, 35.6, 0.8) * 0.8 },
        }),
    },
    [
      P("pip", 19.4, lineAt("pip"), g(0.2, -199.4), 2.4),
      P("toadstool", 23.8, lineAt("toadstool"), lineAt("toadstool", 1.2), 1.6),
      P("cow", 25.2, lineAt("cow"), lineAt("cow", 1.2), 1.2),
      P("pug", 27.2, lineAt("pug"), lineAt("pug", 1.2), 1.6),
      P("bones", 29.7, lineAt("bones"), lineAt("bones", 1.2), 1.4),
      P("dusty", 30.2, lineAt("dusty"), lineAt("dusty", 1.2), 1.4),
      P("scrap", 30.6, lineAt("scrap"), lineAt("scrap", 1.2), 1.4),
      P("wizard", 31, lineAt("wizard"), lineAt("wizard", 1.2), 1.4),
    ],
  ),

  "vl7-build": scene(
    {
      id: "vl7-build",
      dur: 34,
      player: false,
      shots: [
        { at: 0, eye: [0, 9.5, -184.5], eye2: [0, 11, -183], look: [0, 1, -200], fov: 64 },
        { at: 3.4, eye: [0.4, 1.5, -201.6], look: [0, 2.8, -204.6], fov: 38 },
        { at: 6.2, eye: [-1.2, 1.0, -200.6], look: [-1.6, 0.8, -198.8], fov: 38 },
        { at: 8.4, eye: [4.4, 1.5, -201.2], look: [4, 1.3, -198.8], fov: 38 },
        { at: 11, eye: [-14, 2.6, -188.4], look: [0, 30, -262], fov: 50 },
        { at: 18, eye: [0, 1, -206], look: [0, 30, -262], look2: [0, 60, -330], fov: 70 },
        { at: 21, eye: [-4.4, 2.2, -202.6], look: [-3, 1.6, -206.4], fov: 44 },
        { at: 23.2, eye: [9.5, 1.8, -201.2], look: [0, 1.8, -201.3], fov: 40 },
        { at: 26.4, eye: [6, 1.8, -198], look: [0, 1.6, -203], fov: 46 },
        { at: 29.2, eye: [2.6, 2.0, -202.6], eye2: [2.5, 2.0, -202.9], look: [0, 1.8, -203.8], fov: 40 },
      ],
      lines: [
        { at: 1.2, who: "inspector", mood: "calm", text: "Denied.", dur: 1 },
        { at: 2.6, who: "inspector", mood: "calm", text: "Denied.", dur: 1 },
        { at: 4, who: "inspector", mood: "calm", text: "Denied. Denied!", dur: 1.8 },
        { at: 6.4, who: "toadstool", mood: "excited", text: "He can't keep up!", dur: 1.8 },
        { at: 8.6, who: "scrap", mood: "excited", text: "Nobody can stamp everybody!", dur: 2 },
        { at: 11.2, who: "cinder", mood: "calm", text: "Sir. This is Cinder, on the Bureau. I've switched off the cold engine.", dur: 4.2 },
        { at: 15.6, who: "shimmer", mood: "shout", text: "You did WHAT?", dur: 1.4 },
        { at: 17.4, who: "cinder", mood: "calm", text: "I remembered the cardboard.", dur: 2.2 },
        { at: 21.2, who: "frostbeak", mood: "scared", text: "Sir? The ice is melting.", dur: 1.8 },
        { at: 23.6, who: "inspector", mood: "whisper", text: "Denied.", dur: 1.4 },
        { at: 29.4, who: "vibey", mood: "calm", text: "You don't need a permit. You never did.", dur: 3 },
      ],
      cues: [
        { at: 0, run: (a) => { a.host.sky("sunset"); standOff(a); a.put("pip", g(0.2, -199.4), INSP, "idle"); moods(a, LINE.map(([id]) => id), "point"); } },
        { at: 1.2, run: (a) => mood(a, "inspector", "point") },
        { at: 6.4, run: (a) => moods(a, LINE.map(([id]) => id), "cheer") },
        { at: 15.6, run: (a) => { face(a, "shimmer", BUREAU_LOW); mood(a, "shimmer", "point"); } },
        { at: 20, run: (a) => { a.host.sky("day"); moods(a, LINE.map(([id]) => id), "idle"); mood(a, "shimmer", "idle"); } },
        { at: 21.2, run: (a) => mood(a, "frostbeak", "talk") },
        { at: 23.6, run: (a) => { mood(a, "frostbeak", "idle"); mood(a, "inspector", "point"); } },
        { at: 25, run: (a) => mood(a, "inspector", "idle") },
        { at: 29.4, run: (a) => mood(a, "vibey", "talk") },
        { at: 32.6, run: (a) => mood(a, "vibey", "idle") },
      ],
      tick: (a, t) => {
        const melt = 1 - ramp(t, 12, 9);
        dress(a, t, {
          ...frozenColony(melt),
          burst: t,
          bureau: { at: t < 20 ? BUREAU_LOW : leaving(t), lit: 1 - ramp(t, 17.6, 2.4), engines: 1, window: 1 - ramp(t, 17.6, 2.4) },
          inspector: "inspector",
          stamps: [3, 8, 14, 21].map((k, i) => ({ at: burstSpot(k), age: t - (1.2 + i * 1.2), size: 2 })),
          snow: { amount: 0.9 * (1 - ramp(t, 10, 8)), at: [0, 0, -200] },
          spark: { actor: "vibey", amount: 2 },
        });
      },
    },
    [P("vibey", 26.4, lineAt("vibey"), g(0, -203), 1.3)],
  ),

  "vl7-house": {
    id: "vl7-house",
    dur: 28,
    player: false,
    shots: [
      { at: 0, eye: [1.9, 0.6, -202.2], eye2: [1.8, 0.6, -202.4], look: [0.9, 0.2, -203.9], fov: 38 },
      { at: 6.4, eye: [1.8, 1.6, -201.2], look: [0, 2.8, -204.6], fov: 44 },
      { at: 8.8, eye: [3.0, 1.7, -203.6], look: [0, 1.25, -202.9], fov: 40 },
      { at: 10.8, eye: [1.8, 1.6, -201.2], look: [0, 2.8, -204.6], fov: 42 },
      { at: 13.2, eye: [2.6, 1.3, -199.4], look: [1.2, 0.55, -201.6], fov: 46 },
      { at: 15.2, eye: [0, 3.4, -191], eye2: [0, 3.8, -190.4], look: [0, 1.4, -202], fov: 54 },
      { at: 21.4, eye: [0, 8, -215], eye2: [0, 40, -250], look: [0, 2, -198], look2: [0, 10, -150], fov: 56 },
    ],
    lines: [
      { at: 6.6, who: "inspector", mood: "calm", text: "It's... not very good.", dur: 2 },
      { at: 9, who: "vibey", mood: "calm", text: "It's perfect.", dur: 1.6 },
      { at: 11, who: "inspector", mood: "question", text: "It needs a... slide?", dur: 2 },
      { at: 13.4, who: "pip", mood: "shout", text: "EVERYTHING NEEDS A SLIDE!", dur: 1.8 },
      { at: 18, who: "narrator", mood: "calm", text: "And that is how the Bureau became the Building Department.", dur: 3.8 },
      { at: 22.4, who: "narrator", mood: "calm", text: "They still hand out permits. Every single one of them says yes.", dur: 4.4 },
    ],
    cues: [
      {
        at: 0,
        run: (a) => {
          a.host.sky("day");
          standOff(a);
          a.put("vibey", g(0, -203), INSP, "idle");
          a.put("pip", g(1.2, -201.6), INSP, "idle");
          face(a, "inspector", g(0.9, -203.9));
        },
      },
      { at: 6.6, run: (a) => mood(a, "inspector", "talk") },
      { at: 9, run: (a) => { mood(a, "inspector", "idle"); mood(a, "vibey", "talk"); } },
      { at: 11, run: (a) => { mood(a, "vibey", "idle"); mood(a, "inspector", "talk"); } },
      { at: 13.4, run: (a) => { mood(a, "inspector", "idle"); mood(a, "pip", "cheer"); } },
      { at: 15.2, run: (a) => moods(a, [...LINE.map(([id]) => id), "frostbeak", "shimmer", ...Array.from({ length: 18 }, (_, i) => `penguin${i}`)], "cheer") },
    ],
    tick: (a, t) =>
      dress(a, t, {
        ...COLONY,
        burst: 30,
        inspector: "inspector",
        tiny: { at: g(0.9, -203.9), grow: ramp(t, 2.6, 2.6), yaw: 0.4 },
        spark: { actor: "vibey", amount: 1.6 },
      }),
  },

  "vl7-egg": {
    id: "vl7-egg",
    dur: 25,
    player: false,
    shots: [
      { at: 0, eye: [3, 0.8, -195.6], eye2: [3.2, 0.75, -195.9], look: [4, 0.6, -197.4], fov: 40 },
      { at: 4.8, eye: [4.6, 1.4, -198.2], look: [2.2, 1.3, -196.4], fov: 38 },
      { at: 7, eye: [3.2, 0.8, -195.9], eye2: [3.4, 0.8, -196.2], look: [4, 0.6, -197.4], fov: 36 },
      { at: 9.8, eye: [3, 1.2, -195.8], look: [4, 1.0, -197.4], fov: 38 },
      { at: 12, eye: [4.6, 1.4, -198.2], look: [2.2, 1.3, -196.4], fov: 36 },
      { at: 14.2, eye: [3, 1.2, -195.8], look: [4, 1.0, -197.4], fov: 36 },
      { at: 17.2, eye: [8, 1.6, -190], eye2: [8, 3, -188], look: [3, 1.4, -198], look2: [2, 6, -215], fov: 50 },
    ],
    lines: [
      { at: 5, who: "vibey", mood: "question", text: "Hello?", dur: 1.2 },
      { at: 10, who: "ovoid", mood: "question", text: "Hello?", dur: 1.2 },
      { at: 12, who: "vibey", mood: "calm", text: "Oh. Hello.", dur: 1.6 },
      { at: 14.4, who: "ovoid", mood: "question", text: "Is this where you make stuff?", dur: 2.2 },
      { at: 17.4, who: "vibey", mood: "excited", text: "Yeah. Yeah, it is.", dur: 2 },
      { at: 20.4, who: "narrator", mood: "calm", text: "Vibe Life will return.", dur: 2.6 },
    ],
    cues: [
      { at: 0, run: (a) => { a.host.sky("aurora"); a.put("vibey", g(2.2, -196.4), g(4, -197.4), "idle"); } },
      { at: 5, run: (a) => mood(a, "vibey", "talk") },
      { at: 6.4, run: (a) => mood(a, "vibey", "idle") },
      { at: 8.4, run: (a) => a.put("ovoid", g(4, -197.4), g(2.2, -196.4), "idle") },
      { at: 10, run: (a) => mood(a, "ovoid", "talk") },
      { at: 12, run: (a) => { mood(a, "ovoid", "idle"); mood(a, "vibey", "talk"); } },
      { at: 14.4, run: (a) => { mood(a, "vibey", "idle"); mood(a, "ovoid", "talk"); } },
      { at: 17.4, run: (a) => { mood(a, "ovoid", "idle"); mood(a, "vibey", "cheer"); } },
      { at: 19.4, run: (a) => mood(a, "ovoid", "cheer") },
    ],
    tick: (a, t) =>
      dress(a, t, {
        ...COLONY,
        burst: 30,
        egg: { at: g(4, -197.4), crack: t < 7 ? ramp(t, 1, 5) * 0.5 : 0.5 + ramp(t, 7, 1.2) * 0.5, glow: t < 9 ? ramp(t, 1, 6) : 1 - ramp(t, 9, 3) },
        spark: { actor: "vibey", amount: 1.2 },
      }),
  },
};

export const EP7: Episode = {
  n: 7,
  title: "The Final Draft",
  crawl: [
    "The Grand Inspector was a builder once. He made a city out of cardboard, and a robot to live in it.",
    "Then somebody told him no, and he has been saying it ever since.",
    "Tonight he has promised to review the entire city. Vibey has promised to be ready.",
  ],
  cuts,
  order: ["vl7-dawn", "vl7-face", "vl7-build", "vl7-house", "vl7-egg"],
  notes: {
    "vl7-dawn": { look: "cold", score: "march", sfx: [[0, "wind"], [5.4, "hum"]] },
    "vl7-face": { look: "cold", score: "dread" },
    "vl7-build": {
      look: "warm",
      score: "triumph",
      sfx: [[0, "pop"], [0.6, "pop"], [1.2, "stamp"], [2.4, "stamp"], [3.6, "stamp"], [4.8, "stamp"], [17.6, "powerdown"], [12, "drip"]],
    },
    "vl7-house": { look: "dawn", score: "home", sfx: [[2.6, "fold"]] },
    "vl7-egg": { look: "aurora", score: "wonder", sfx: [[2, "crack"], [7, "crack"]] },
  },
};

