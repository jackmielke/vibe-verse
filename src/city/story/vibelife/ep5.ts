/**
 * Vibe Life, Episode 5: The Glow.
 *
 * Admiral Shimmer puts the city's aurora in a jar. The crew sneak onto
 * Penguin Point, where the Bureau keeps everything it confiscates, and
 * overhear the first real clue: the Inspector used to build. Vibey's spark
 * gives them away; Captain Cinder lets them go. Last, the Inspector alone,
 * with the crayon drawing.
 */
import type { Cut, Vec3 } from "../script";
import { dress, frozenColony, g, ramp, type Dress } from "./set";
import { BUREAU_PARK } from "./ep3";
import { face, hide, mood, moods, P, scene, type Episode } from "./kit";

/** Penguin Point, on top of The Rock. pp(dx, dz, up). */
const PP = { x: -492, y: 4.2, z: -134 };
const pp = (dx: number, dz: number, dy = 0): Vec3 => [PP.x + dx, PP.y + dy, PP.z + dz];

const SHIM_BEACH: Vec3 = g(4, -204);
const HIDE_BEACH: Array<[string, Vec3]> = [
  ["vibey", g(19, -197.4)],
  ["pip", g(18.4, -198.2)],
  ["toadstool", g(17.4, -197.2)],
  ["scrap", g(18.2, -196.2)],
  ["wizard", g(19.8, -196)],
  ["cow", g(20.4, -197.8)],
  ["pug", g(17.6, -198.6)],
];

const HIDE: Array<[string, Vec3]> = [
  ["vibey", pp(-8, 9)],
  ["pip", pp(-8.8, 9.8)],
  ["pug", pp(-7.2, 9.9)],
  ["wizard", pp(-9.4, 8.2)],
  ["toadstool", pp(-6.8, 8.6)],
];
const PILE = pp(0, 0);
const JAR_ON_PILE = pp(0, 0, 2.15);
const SHIM = pp(-1.6, 2.4);
const CIND = pp(-2.4, -0.6);
const guard = (i: number, r = 11): Vec3 => {
  const a = (i / 10) * Math.PI * 2 + 0.3;
  return pp(Math.cos(a) * r, Math.sin(a) * r);
};

const point = (extra: Dress = {}): Dress => ({ ...frozenColony(0.5), pile: { at: PILE }, box: { at: pp(1.6, 1.4), yaw: 0.6 }, ...extra });

const cuts: Record<string, Cut> = {
  "vl5-jar": {
    id: "vl5-jar",
    dur: 25,
    player: false,
    shots: [
      { at: 0, eye: [8, 3, -187], eye2: [7, 2.4, -188.6], look: [0, 7, -215], fov: 58 },
      { at: 4.8, eye: [5.6, 0.9, -200.8], look: [4, 1.7, -204], fov: 40 },
      { at: 6.8, eye: [2, 1.5, -196], look: [4, 9, -215], fov: 60 },
      { at: 8.8, eye: [4.9, 1.6, -202.3], look: [4, 1.5, -204], fov: 34 },
      { at: 11.8, eye: [16.6, 1.3, -202], look: [18.6, 1.1, -197.4], fov: 44 },
      { at: 15.4, eye: [17.6, 1.5, -200], look: [19, 1.4, -197.4], fov: 36 },
      { at: 18.2, eye: [18.6, 1.9, -199.2], look: [19.8, 1.8, -196], fov: 36 },
      { at: 21.8, eye: [19.2, 1.7, -200.8], look: [20.4, 1.5, -197.8], fov: 36 },
    ],
    lines: [
      { at: 0.8, who: "toadstool", mood: "whisper", text: "Every night, the Glow comes out. Every single night.", dur: 3.6 },
      { at: 5, who: "shimmer", mood: "calm", text: "Not tonight.", dur: 1.6 },
      { at: 9, who: "shimmer", mood: "calm", text: "Confiscated. Pending review.", dur: 2.4 },
      { at: 12, who: "scrap", mood: "whisper", text: "She took the sky. She put the whole sky in a jar.", dur: 3.2 },
      { at: 15.6, who: "vibey", mood: "whisper", text: "Then we go and get it back.", dur: 2.2 },
      { at: 18.4, who: "wizard", mood: "whisper", text: "Penguin Point. That's where they keep everything they take.", dur: 3.2 },
      { at: 22, who: "cow", mood: "calm", text: "I would like it on the record that I do not enjoy sneaking.", dur: 3 },
    ],
    cues: [
      {
        at: 0,
        run: (a) => {
          a.host.sky("aurora");
          for (const [id, p] of HIDE_BEACH) a.put(id, p, SHIM_BEACH, "idle");
          a.put("shimmer", SHIM_BEACH, g(4, -190), "idle");
        },
      },
      { at: 0.8, run: (a) => mood(a, "toadstool", "talk") },
      { at: 5, run: (a) => { mood(a, "toadstool", "idle"); mood(a, "shimmer", "point"); } },
      { at: 7, run: (a) => a.host.sky("night") },
      { at: 9, run: (a) => mood(a, "shimmer", "talk") },
      { at: 12, run: (a) => { mood(a, "shimmer", "idle"); mood(a, "scrap", "talk"); } },
      { at: 15.6, run: (a) => { mood(a, "scrap", "idle"); mood(a, "vibey", "talk"); } },
      { at: 18.4, run: (a) => { mood(a, "vibey", "idle"); mood(a, "wizard", "talk"); } },
      { at: 22, run: (a) => { mood(a, "wizard", "idle"); mood(a, "cow", "talk"); } },
      { at: 24.6, run: (a) => mood(a, "cow", "idle") },
    ],
    tick: (a, t) => {
      const sh = a.stage.actor("shimmer");
      const flash = t < 6.8 ? 0 : t < 7.1 ? (t - 6.8) / 0.3 : Math.max(0, 1 - (t - 7.1) / 1.4);
      dress(a, t, {
        ...frozenColony(0.5),
        bureau: { at: BUREAU_PARK },
        jar: t > 5.4 && sh ? { at: [sh.pos.x, sh.pos.y + 1.5, sh.pos.z + 0.5], glow: ramp(t, 6.8, 0.6) } : undefined,
        flash: { at: [4, 2, -203.6], amount: flash * 0.8 },
        spark: { actor: "vibey", amount: 0.9 },
      });
    },
  },

  "vl5-sneak": scene(
    {
      id: "vl5-sneak",
      dur: 34,
      player: false,
      shots: [
        { at: 0, eye: pp(18, 20, 9), eye2: pp(14, 18, 7), look: pp(-4, 4, 0), fov: 50 },
        { at: 4, eye: pp(-4, 13, 1.3), eye2: pp(-4.4, 12.6, 1.3), look: pp(-8, 9, 1.0), fov: 44 },
        { at: 6.2, eye: pp(3.4, 4, 1.6), eye2: pp(3, 3.6, 1.6), look: pp(-1.6, 0.8, 1.3), fov: 42 },
        { at: 11.8, eye: pp(-0.4, 1.0, 1.6), look: pp(-2.4, -0.6, 1.5), fov: 36 },
        { at: 16.2, eye: pp(-1.0, 0.6, 1.7), look: pp(-1.6, 2.4, 1.6), fov: 36 },
        { at: 21.8, eye: pp(-6.6, 7.4, 1.2), eye2: pp(-6.8, 7.6, 1.2), look: pp(-8, 9, 1.1), fov: 36 },
        { at: 26.4, eye: pp(-2.4, 3.6, 1.6), look: pp(-1.6, 2.4, 1.7), fov: 36 },
        { at: 29.6, eye: pp(-11.5, 13.5, 3.4), eye2: pp(-11, 13, 3.0), look: pp(-5, 5, 0.6), fov: 54 },
      ],
      lines: [
        { at: 1, who: "vibey", mood: "whisper", text: "Okay. Nobody make a sound.", dur: 2.2 },
        { at: 3.4, who: "pug", mood: "whisper", text: "I am a pug. I breathe loud.", dur: 2.2 },
        { at: 6.4, who: "cinder", mood: "calm", text: "Do you remember when he used to build things?", dur: 3.2 },
        { at: 10, who: "shimmer", mood: "calm", text: "Careful, Cinder.", dur: 1.6 },
        { at: 12, who: "cinder", mood: "calm", text: "Little cardboard towers. A whole city of them. He was good at it.", dur: 4 },
        { at: 16.4, who: "shimmer", mood: "calm", text: "And then he grew up.", dur: 1.8 },
        { at: 18.6, who: "shimmer", mood: "calm", text: "That kind of talk gets a penguin reviewed.", dur: 2.8 },
        { at: 22, who: "pip", mood: "whisper", text: "Vibey! Your chest!", dur: 1.6 },
        { at: 24, who: "vibey", mood: "scared", text: "I can't turn it off!", dur: 1.6 },
        { at: 26.6, who: "shimmer", mood: "calm", text: "Well, well. A little robot, with its light on.", dur: 3 },
      ],
      cues: [
        {
          at: 0,
          run: (a) => {
            a.host.sky("night");
            a.put("shimmer", SHIM, CIND, "idle");
            a.put("cinder", CIND, SHIM, "idle");
            for (let i = 0; i < 10; i++) {
              a.put(`penguin${i}`, guard(i), guard(i, 20), "idle");
            }
          },
        },
        { at: 1, run: (a) => mood(a, "vibey", "talk") },
        { at: 3.4, run: (a) => { mood(a, "vibey", "idle"); mood(a, "pug", "talk"); } },
        { at: 5.8, run: (a) => mood(a, "pug", "idle") },
        { at: 6.4, run: (a) => mood(a, "cinder", "talk") },
        { at: 10, run: (a) => { mood(a, "cinder", "idle"); mood(a, "shimmer", "talk"); } },
        { at: 12, run: (a) => { mood(a, "shimmer", "idle"); mood(a, "cinder", "talk"); } },
        { at: 16.4, run: (a) => { mood(a, "cinder", "idle"); mood(a, "shimmer", "talk"); } },
        { at: 21.6, run: (a) => mood(a, "shimmer", "idle") },
        { at: 22, run: (a) => { mood(a, "pip", "talk"); face(a, "pip", pp(-8, 9)); } },
        { at: 24, run: (a) => { mood(a, "pip", "idle"); mood(a, "vibey", "talk"); } },
        { at: 26, run: (a) => { mood(a, "vibey", "idle"); face(a, "shimmer", pp(-8, 9)); } },
        { at: 26.6, run: (a) => mood(a, "shimmer", "talk") },
        { at: 29.8, run: (a) => mood(a, "shimmer", "point") },
      ],
      tick: (a, t) => dress(a, t, point({ jar: { at: JAR_ON_PILE }, spark: { actor: "vibey", amount: 0.7 + ramp(t, 20.6, 2.4) * 1.5 } })),
    },
    [
      ...HIDE.map(([id, p]) => P(id, 0, [p[0] - 7, p[1], p[2] + 11], p, 1.25)),
      ...[0, 1, 2, 3, 4].map((i) => {
        const a = (i / 5) * Math.PI * 2;
        return P(`penguin${i}`, 30, guard(i), pp(-8 + Math.cos(a) * 3.2, 9 + Math.sin(a) * 3.2), 3.2);
      }),
    ],
  ),

  "vl5-escape": scene(
    {
      id: "vl5-escape",
      dur: 35,
      player: false,
      shots: [
        { at: 0, eye: pp(-6.6, 7.6, 1.6), look: pp(-5, 6.2, 1.7), fov: 38 },
        { at: 3.8, eye: pp(-6.4, 7.0, 1.4), look: pp(-5.6, 5.4, 1.6), fov: 36 },
        { at: 6.8, eye: pp(-6.6, 7.6, 1.6), look: pp(-5, 6.2, 1.7), fov: 40 },
        { at: 9.2, eye: pp(-7.4, 8.2, 1.5), look: pp(-6.4, 7.0, 1.5), fov: 32 },
        { at: 13.4, eye: pp(-6.6, 7.6, 1.5), look: pp(-8, 9, 1.4), fov: 32 },
        { at: 15.8, eye: pp(-7.4, 8.2, 1.5), look: pp(-6.4, 7.0, 1.5), fov: 30 },
        { at: 18.8, eye: pp(4, 6, 2.2), eye2: pp(3, 4, 1.8), look: pp(-2, 1, 1.4), fov: 50 },
        { at: 21.8, eye: pp(4.4, -3, 1.6), look: pp(0, 1, 1.8), fov: 52 },
        { at: 26, eye: [0.4, 1.3, -202.6], eye2: [0.3, 1.25, -202.2], look: [0, 1.6, -198], fov: 46 },
        { at: 28.2, eye: [3, 1.1, -194], eye2: [2, 1.8, -193], look: [-1, 7, -215], fov: 64 },
        { at: 30.8, eye: [0.8, 1.5, -200.6], look: [0, 1.4, -198], fov: 36 },
      ],
      lines: [
        { at: 0.6, who: "shimmer", mood: "calm", text: "Do you know what we do with unauthorised lights?", dur: 3 },
        { at: 4, who: "cinder", mood: "calm", text: "Admiral. Let me take them in.", dur: 2.2 },
        { at: 7, who: "shimmer", mood: "calm", text: "Be quick.", dur: 1.4 },
        { at: 9.4, who: "cinder", mood: "whisper", text: "The jar is behind me. Go. Before I change my mind.", dur: 3.6 },
        { at: 13.6, who: "vibey", mood: "whisper", text: "Why are you helping us?", dur: 1.8 },
        { at: 16, who: "cinder", mood: "whisper", text: "Because I remember the cardboard.", dur: 2.4 },
        { at: 20.4, who: "legion", actor: "penguin2", mood: "shout", text: "Unauthorised running!", dur: 1.8 },
        { at: 22.4, who: "wizard", mood: "shout", text: "Everybody, hold on to something!", dur: 2 },
        { at: 29, who: "pip", mood: "excited", text: "The Glow!", dur: 1.4 },
        { at: 31, who: "vibey", mood: "calm", text: "It was never theirs to keep.", dur: 2.4 },
      ],
      cues: [
        {
          at: 0,
          run: (a) => {
            a.host.sky("night");
            for (const [id, p] of HIDE) a.put(id, p, pp(-5, 6.2), "idle");
            a.put("shimmer", pp(-5, 6.2), pp(-8, 9), "idle");
            a.put("cinder", pp(-5.6, 5.4), pp(-8, 9), "idle");
            for (let i = 0; i < 5; i++) {
              const an = (i / 5) * Math.PI * 2;
              a.put(`penguin${i}`, pp(-8 + Math.cos(an) * 3.2, 9 + Math.sin(an) * 3.2), pp(-8, 9), "idle");
            }
            for (let i = 5; i < 10; i++) a.put(`penguin${i}`, guard(i), guard(i, 20), "idle");
          },
        },
        { at: 0.6, run: (a) => mood(a, "shimmer", "talk") },
        { at: 4, run: (a) => { mood(a, "shimmer", "idle"); face(a, "cinder", pp(-5, 6.2)); mood(a, "cinder", "talk"); } },
        { at: 7, run: (a) => { mood(a, "cinder", "idle"); face(a, "cinder", pp(-8, 9)); mood(a, "shimmer", "talk"); } },
        { at: 9.4, run: (a) => { mood(a, "shimmer", "idle"); mood(a, "cinder", "talk"); } },
        { at: 13.6, run: (a) => { mood(a, "cinder", "idle"); mood(a, "vibey", "talk"); } },
        { at: 16, run: (a) => { mood(a, "vibey", "idle"); mood(a, "cinder", "talk"); } },
        { at: 18.6, run: (a) => mood(a, "cinder", "idle") },
        { at: 20.4, run: (a) => mood(a, "penguin2", "point") },
        { at: 22.4, run: (a) => mood(a, "wizard", "point") },
        {
          at: 26,
          run: (a) => {
            hide(a, "shimmer", "cinder", ...Array.from({ length: 10 }, (_, i) => `penguin${i}`));
            a.host.sky("night");
            const crew: Array<[string, Vec3]> = [
              ["vibey", g(0, -198)],
              ["pip", g(-1.6, -197.4)],
              ["toadstool", g(2.1, -197.0)],
              ["pug", g(1.1, -196.2)],
              ["wizard", g(3.2, -196.0)],
              ["scrap", g(4.2, -197.4)],
              ["cow", g(-3.8, -196.6)],
            ];
            for (const [id, p] of crew) a.put(id, p, g(0, -205), "idle");
            face(a, "vibey", g(0, -190));
          },
        },
        { at: 28, run: (a) => a.host.sky("aurora") },
        { at: 29, run: (a) => { moods(a, ["pip", "toadstool", "pug"], "cheer"); } },
        { at: 31, run: (a) => mood(a, "vibey", "talk") },
        { at: 33.6, run: (a) => moods(a, ["vibey", "pip", "toadstool", "pug"], "cheer") },
      ],
      tick: (a, t) => {
        const v = a.stage.actor("vibey");
        let jar: Vec3 = JAR_ON_PILE;
        if (t > 19.6 && v) jar = [v.pos.x, v.pos.y + 1.1, v.pos.z];
        const flash = t < 22.6 ? 0 : t < 23.4 ? (t - 22.6) / 0.8 : Math.max(0, 1 - (t - 23.4) / 2.6);
        const opened = t > 27.4 ? ramp(t, 27.4, 1) : 0;
        dress(a, t, {
          ...(t < 26 ? point() : frozenColony(0.5 - ramp(t, 28, 4) * 0.2)),
          jar: { at: jar, glow: 1 - opened },
          flash: { at: t < 26 ? pp(-8, 9, 1.4) : [0, 1.6, -198.4], amount: t < 26 ? flash : opened * (1 - ramp(t, 28.2, 1.6)) * 0.9 },
          spark: { actor: "vibey", amount: 1.3 },
        });
      },
    },
    [
      P("shimmer", 7.6, pp(-5, 6.2), pp(8, -12), 1.6),
      P("vibey", 18.8, pp(-8, 9), pp(-0.8, 0.9), 4.2, 22.6),
      P("pip", 19.2, pp(-8.8, 9.8), pp(-1.4, 2.2), 4.4, 22.6),
      ...[0, 1, 2].map((i) => P(`penguin${i}`, 20, pp(-8 + Math.cos((i / 5) * Math.PI * 2) * 3.2, 9 + Math.sin((i / 5) * Math.PI * 2) * 3.2), pp(-2 - i, 3 - i), 3, 26)),
    ],
  ),

  "vl5-alone": {
    id: "vl5-alone",
    dur: 18,
    player: false,
    shots: [
      { at: 0, eye: [-23.6, 2.6, -196.8], eye2: [-24.6, 2.5, -197.6], look: [-30, 2.2, -203.4], fov: 44 },
      { at: 6, eye: [-31.6, 3.6, -203.9], eye2: [-31.4, 3.5, -203.8], look: [-28.6, 2.5, -203.2], fov: 36 },
      { at: 11, eye: [-28.1, 2.1, -203.7], eye2: [-28.3, 2.15, -203.65], look: [-30, 3.0, -203.4], fov: 34 },
    ],
    lines: [{ at: 12, who: "inspector", mood: "whisper", text: "I told you to stay in the box.", dur: 3 }],
    cues: [
      { at: 0, run: (a) => { a.host.sky("aurora"); a.put("inspector", g(-30, -203.4), g(0, -203), "idle"); } },
      { at: 12, run: (a) => mood(a, "inspector", "talk") },
      { at: 15, run: (a) => mood(a, "inspector", "idle") },
    ],
    tick: (a, t) =>
      dress(a, t, {
        ...frozenColony(0.3),
        bureau: { at: BUREAU_PARK, lit: 0.6 },
        inspector: "inspector",
        box: { at: g(-29.2, -204.4), yaw: 0.4, open: 1, drawing: { at: [-28.6, 2.4, -203.25], yaw: -Math.PI / 2, tilt: -0.25 } },
        snow: { amount: 0.25, at: [-30, 0, -203] },
      }),
  },
};

export const EP5: Episode = {
  n: 5,
  title: "The Glow",
  crawl: [
    "Big Steel flew, and the ice on Colony Beach began to melt.",
    "But the Bureau has the box, and the Grand Inspector does not like questions.",
    "Tonight, the Legion comes for the sky itself.",
  ],
  cuts,
  order: ["vl5-jar", "vl5-sneak", "vl5-escape", "vl5-alone"],
  notes: {
    "vl5-jar": { look: "aurora", score: "mystery", sfx: [[6.8, "suck"]] },
    "vl5-sneak": { look: "night", score: "sneak", sfx: [[0, "wind"]] },
    "vl5-escape": { look: "night", score: "chase", sfx: [[22.6, "flash"], [27.4, "pop"], [28, "shimmer"]] },
    "vl5-alone": { look: "cold", score: "sad", sfx: [[0, "wind"]] },
  },
};
