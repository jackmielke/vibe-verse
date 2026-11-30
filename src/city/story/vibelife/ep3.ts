/**
 * Vibe Life, Episode 3: The Big Chill.
 *
 * The Bureau arrives: an ice ship the size of a neighbourhood passes over
 * Colony Beach and parks offshore, the Grand Inspector comes ashore on an ice
 * barge, explains why creativity needs a leash, and stamps the colony frozen
 * one building at a time. The Wizard gets everybody out; behind the frozen
 * bone, Pug has the idea.
 */
import type { CueApi, Cut, Vec3 } from "../script";
import { dress, ease, frozenColony, g, ramp, SPOT, COLONY, type Dress } from "./set";
import { face, hide, mood, moods, P, scene, type Episode } from "./kit";

/** Where the Bureau parks: offshore, high, nose to the beach. */
export const BUREAU_PARK: Vec3 = [0, 58, -330];
const bureauAt = (t: number): Vec3 => {
  // Overhead from the city side, then braking hard to its parking spot.
  const k = Math.min(1, Math.max(0, (t - 6) / 20));
  const e = 1 - Math.pow(1 - k, 3);
  return [0, 78 - 20 * e, 140 + (BUREAU_PARK[2] - 140) * e];
};

const INSP: Vec3 = g(0, -204.6);
const CREW: Array<[string, Vec3]> = [
  ["vibey", g(0, -198)],
  ["pip", g(-1.6, -197.4)],
  ["toadstool", g(2.1, -197.0)],
  ["cow", g(-3.8, -196.6)],
  ["pug", g(1.1, -196.2)],
  ["scrap", g(4.2, -197.4)],
  ["wizard", g(3.2, -196.0)],
];
const GENS: Array<[string, Vec3]> = [
  ["frostbeak", g(-3, -206.4)],
  ["shimmer", g(-5.6, -207.4)],
  ["cinder", g(4.2, -206.4)],
];

const standCrew = (a: CueApi, faceTo: Vec3 = INSP) => {
  for (const [id, p] of CREW) a.put(id, p, faceTo, "idle");
};
const standBureau = (a: CueApi) => {
  a.put("inspector", INSP, g(0, -198), "idle");
  for (const [id, p] of GENS) a.put(id, p, g(0, -198), "idle");
  for (let i = 0; i < 8; i++) {
    const x = -9 + (i % 4) * 6 + (i > 3 ? 3 : 0);
    a.put(`penguin${i}`, g(x, -209 - (i > 3 ? 1.6 : 0)), g(x, -198), "idle");
  }
};

const night = (extra: Dress = {}): Dress => ({ ...COLONY, bureau: { at: BUREAU_PARK }, inspector: "inspector", ...extra });

/** The barge from the Bureau to the beach. */
const bargeZ = (t: number) => -262 + 52 * ease(t / 14);

const STAMPED: Array<[number, Vec3, number]> = [
  [0.4, [2.6, 2.4, -199.6], 1.4],
  [2.9, [-5.2, 2.2, -202.6], 2.2],
  [5.9, [-12.5, 4.0, -195.5], 3.0],
  [7.3, [13.5, 3.0, -199], 3.0],
  [8.3, [-18, 1.9, -200.5], 3.0],
  [9.6, [8.5, 2.8, -192.5], 2.6],
  [10.2, [21, 6, -191], 3.2],
];

const cuts: Record<string, Cut> = {
  "vl3-ship": {
    id: "vl3-ship",
    dur: 32,
    player: false,
    shots: [
      { at: 0, eye: [6.5, 2.6, -188.6], eye2: [5.6, 2.3, -189.8], look: [-1, 1.2, -200], fov: 50 },
      { at: 4, eye: [0.6, 1.3, -201.6], look: [0.4, 1.2, -197.2], fov: 44 },
      { at: 8, eye: [-7, 0.7, -196.6], look: [-3, 46, -250], look2: [-2, 34, -262], fov: 74 },
      { at: 14.2, eye: [0.3, 1.2, -204.4], eye2: [0.3, 1.1, -203.6], look: [0, 2.0, -197], fov: 48 },
      { at: 18.2, eye: [-14, 2.6, -188.4], eye2: [-13, 2.4, -189.4], look: [0, 30, -300], look2: [0, 36, -320], fov: 50 },
      { at: 25.4, eye: [2.2, 1.55, -195.8], eye2: [2.0, 1.55, -196.3], look: [-1, 1.5, -200], fov: 40 },
    ],
    lines: [
      { at: 0.8, who: "toadstool", mood: "whisper", text: "Do you hear that?", dur: 1.8 },
      { at: 3.2, who: "cow", mood: "calm", text: "That is my stomach.", dur: 1.8 },
      { at: 5.4, who: "scrap", mood: "whisper", text: "No. It's coming from the sky.", dur: 2.2 },
      { at: 15, who: "pug", mood: "whisper", text: "That is a very big ice cube.", dur: 2.2 },
      { at: 18.6, who: "scrap", mood: "calm", text: "That's not an ice cube.", dur: 1.8 },
      { at: 21, who: "scrap", mood: "calm", text: "That's an office.", dur: 2 },
      { at: 25.6, who: "vibey", mood: "whisper", text: "Whoever is in there...", dur: 2 },
      { at: 28, who: "vibey", mood: "whisper", text: "...has a lot of paperwork.", dur: 2.4 },
    ],
    cues: [
      { at: 0, run: (a) => { a.host.sky("night"); standCrew(a, g(0, -230)); } },
      { at: 0.8, run: (a) => mood(a, "toadstool", "talk") },
      { at: 3.2, run: (a) => { mood(a, "toadstool", "idle"); mood(a, "cow", "talk"); } },
      { at: 5.4, run: (a) => { mood(a, "cow", "idle"); mood(a, "scrap", "point"); } },
      { at: 15, run: (a) => { mood(a, "scrap", "idle"); mood(a, "pug", "talk"); } },
      { at: 18.6, run: (a) => { mood(a, "pug", "idle"); mood(a, "scrap", "talk"); } },
      { at: 23, run: (a) => mood(a, "scrap", "idle") },
      { at: 25.6, run: (a) => mood(a, "vibey", "talk") },
      { at: 30.4, run: (a) => mood(a, "vibey", "idle") },
    ],
    tick: (a, t) => dress(a, t, { ...COLONY, bureau: { at: bureauAt(t), lit: 1 }, spark: { actor: "vibey", amount: 1 } }),
  },

  "vl3-inspector": scene({
    id: "vl3-inspector",
    dur: 39,
    player: false,
    shots: [
      { at: 0, eye: [1.6, 1.6, -195], look: [0, 3, -250], look2: [0, 1.6, -228], fov: 46 },
      { at: 6, eye: [3, 1.6, -203], eye2: [2.5, 1.5, -204], look: [0, 1.8, -240], look2: [0, 2, -222], fov: 32 },
      { at: 11, eye: [0.6, 0.6, -202.6], look: [0, 3.4, -211], look2: [0, 3.2, -207], fov: 52 },
      { at: 15.2, eye: [0.5, 1.2, -200.8], look: [0, 2.7, -204.6], fov: 44 },
      { at: 21.2, eye: [1.8, 3.2, -201.4], look: [0.4, 1.7, -203.6], fov: 26 },
      { at: 25.2, eye: [-4.6, 2.6, -209], eye2: [-4.2, 2.4, -208.6], look: [0, 1.2, -199], fov: 46 },
      { at: 28, eye: [-1.0, 0.95, -200.6], look: [-1.6, 0.6, -197.4], fov: 38 },
      { at: 30, eye: [0.7, 1.5, -201.0], look: [0, 1.35, -198], fov: 38 },
      { at: 33, eye: [0.4, 1.5, -201.6], eye2: [0.35, 1.6, -202.0], look: [0, 2.8, -204.6], fov: 38 },
    ],
    lines: [
      { at: 5, who: "legion", actor: "penguin0", mood: "calm", text: "Make way for the Grand Inspector.", dur: 2.6 },
      { at: 15.6, who: "inspector", mood: "calm", text: "Good evening.", dur: 1.6 },
      { at: 17.6, who: "inspector", mood: "calm", text: "I am the Grand Inspector. I have reviewed your beach.", dur: 3.6 },
      { at: 21.6, who: "inspector", mood: "calm", text: "Lamp. No permit. House. No permit.", dur: 3.4 },
      { at: 25.4, who: "inspector", mood: "calm", text: "Slide. Frankly alarming.", dur: 2.4 },
      { at: 28.2, who: "pip", mood: "sad", text: "But it's a really good slide.", dur: 1.8 },
      { at: 30.2, who: "vibey", mood: "calm", text: "We didn't know we needed permission.", dur: 2.6 },
      { at: 33.2, who: "inspector", mood: "calm", text: "Nobody needs permission.", dur: 2 },
      { at: 35.6, who: "inspector", mood: "calm", text: "That is what makes it so important to ask.", dur: 3 },
    ],
    cues: [
      {
        at: 0,
        run: (a) => {
          a.host.sky("night");
          standCrew(a, g(0, -240));
          for (let i = 0; i < 8; i++) {
            const x = -9 + (i % 4) * 6 + (i > 3 ? 3 : 0);
            a.put(`penguin${i}`, g(x, -209 - (i > 3 ? 1.6 : 0)), g(x, -198), "idle");
          }
        },
      },
      { at: 5, run: (a) => mood(a, "penguin0", "talk") },
      { at: 7.6, run: (a) => mood(a, "penguin0", "idle") },
      {
        at: 14,
        run: (a) => {
          standCrew(a);
        },
      },
      { at: 15.6, run: (a) => { face(a, "inspector", g(0, -198)); mood(a, "inspector", "talk"); } },
      { at: 21.6, run: (a) => mood(a, "inspector", "point") },
      { at: 25.4, run: (a) => mood(a, "inspector", "talk") },
      { at: 28.2, run: (a) => { mood(a, "inspector", "idle"); mood(a, "pip", "talk"); } },
      { at: 30.2, run: (a) => { mood(a, "pip", "idle"); mood(a, "vibey", "talk"); } },
      { at: 33.2, run: (a) => { mood(a, "vibey", "idle"); mood(a, "inspector", "talk"); } },
      { at: 38.4, run: (a) => mood(a, "inspector", "idle") },
    ],
    tick: (a, t) => {
      const bz = bargeZ(Math.min(t, 14));
      if (t < 14) {
        // Riding the barge in: stood on it, frame by frame.
        a.stage.actor("inspector")?.place(0, 0.45, bz + 1.6, Math.PI);
        a.stage.actor("inspector")?.face(0, -190);
        GENS.forEach(([id], i) => {
          const x = [-2.4, -3.4, 2.6][i];
          a.stage.actor(id)?.place(x, 0.45, bz + 3.6 + i * 0.4);
          a.stage.actor(id)?.face(0, -190);
        });
      }
      dress(a, t, night({ barge: { at: [0, 0, bz] }, spark: { actor: "vibey", amount: 1 } }));
    },
  }, [P("inspector", 14, g(0, -210.4), INSP, 1.0), ...GENS.map(([id, p]) => P(id, 14, [p[0] * 0.6, p[1], -211.5], p, 1.0))]),

  "vl3-leash": {
    id: "vl3-leash",
    dur: 27,
    player: false,
    shots: [
      { at: 0, eye: [0.4, 2.0, -199.4], eye2: [0.3, 2.3, -201.4], look: [0, 2.7, -204.6], fov: 44 },
      { at: 9.2, eye: [0.8, 1.4, -200.6], look: [0, 1.3, -198], fov: 34 },
      { at: 11.8, eye: [0.25, 0.45, -202.4], look: [0, 3.2, -204.6], fov: 52 },
      { at: 15.8, eye: [9.5, 1.8, -201.2], eye2: [9.2, 1.9, -201.2], look: [0, 1.8, -201.3], fov: 40 },
      { at: 18, eye: [4.6, 1.9, -199.2], look: [3.2, 1.75, -196], fov: 36 },
      { at: 20.4, eye: [1.6, 1.2, -201], eye2: [0.8, 1.3, -201.4], look: [0, 2.7, -204.6], fov: 40 },
    ],
    lines: [
      { at: 0.4, who: "inspector", mood: "calm", text: "Creativity is a mess. It goes everywhere. It never asks.", dur: 4.8 },
      { at: 5.6, who: "inspector", mood: "calm", text: "Somebody has to hold the leash.", dur: 2.8 },
      { at: 9.4, who: "vibey", mood: "calm", text: "Sparks don't come with leashes.", dur: 2.2 },
      { at: 12, who: "inspector", mood: "calm", text: "Everything comes with a leash, little robot. Eventually.", dur: 3.6 },
      { at: 16.2, who: "pip", mood: "whisper", text: "Vibey...", dur: 1.4 },
      { at: 18.2, who: "wizard", mood: "whisper", text: "Careful. He means it.", dur: 1.8 },
      { at: 20.6, who: "inspector", mood: "calm", text: "This beach is hereby...", dur: 2.2 },
      { at: 23.6, who: "inspector", mood: "calm", text: "under review.", dur: 2.2 },
    ],
    cues: [
      { at: 0, run: (a) => { a.host.sky("night"); standCrew(a); standBureau(a); mood(a, "inspector", "talk"); } },
      { at: 9.4, run: (a) => { mood(a, "inspector", "idle"); mood(a, "vibey", "talk"); } },
      { at: 12, run: (a) => { mood(a, "vibey", "idle"); mood(a, "inspector", "talk"); } },
      { at: 15.8, run: (a) => { mood(a, "inspector", "point"); } },
      { at: 16.2, run: (a) => mood(a, "pip", "talk") },
      { at: 18.2, run: (a) => { mood(a, "pip", "idle"); mood(a, "wizard", "talk"); } },
      { at: 20.6, run: (a) => { mood(a, "wizard", "idle"); mood(a, "inspector", "talk"); } },
      { at: 25.8, run: (a) => mood(a, "inspector", "point") },
    ],
    tick: (a, t) => dress(a, t, night({ spark: { actor: "vibey", amount: 1 } })),
  },

  "vl3-denied": {
    id: "vl3-denied",
    dur: 37,
    player: false,
    shots: [
      { at: 0, eye: [5.8, 1.8, -194.4], look: [2.6, 1.7, -199.6], fov: 46 },
      { at: 2.6, eye: [-2, 1.8, -196.4], look: [-5.2, 1.5, -202.6], fov: 46 },
      { at: 4.4, eye: [0.8, 1.5, -200.6], look: [0, 1.4, -198], fov: 36 },
      { at: 5.6, eye: [-7, 3.4, -188.6], look: [-12.5, 3.2, -196], fov: 50 },
      { at: 7, eye: [8.8, 2.6, -192.6], look: [13.5, 2, -199.4], fov: 48 },
      { at: 8, eye: [-12.8, 2.0, -193], look: [-18, 1.5, -201], fov: 50 },
      { at: 9.3, eye: [0, 9.5, -184.5], eye2: [0, 10.5, -183], look: [0, 1, -200], fov: 62 },
      { at: 12, eye: [0.9, 1.4, -200.3], eye2: [0.7, 1.4, -200.0], look: [0, 1.3, -198], fov: 32 },
      { at: 16.8, eye: [0.9, 3.5, -205.8], look: [0, 1.4, -198], fov: 38 },
      { at: 21, eye: [3.4, 1.5, -203.8], eye2: [3.5, 1.5, -204.2], look: [4.2, 1.5, -206.4], fov: 34 },
      { at: 24.2, eye: [0.3, 1.5, -201.6], look: [0, 2.8, -204.6], fov: 34 },
      { at: 26.8, eye: [0.2, 2.9, -191], look: [0, 1.5, -203], fov: 54 },
      { at: 30.6, eye: [5.6, 1.5, -199.6], eye2: [5.0, 1.6, -200.2], look: [0, 2.5, -204.6], fov: 42 },
    ],
    lines: [
      { at: 1.6, who: "pip", mood: "scared", text: "Hey!", dur: 1 },
      { at: 4.6, who: "vibey", mood: "shout", text: "Stop!", dur: 1 },
      { at: 5.6, who: "inspector", mood: "calm", text: "Denied.", dur: 1.2 },
      { at: 8.4, who: "pug", mood: "shout", text: "My bone!", dur: 1.2 },
      { at: 14.2, who: "inspector", mood: "calm", text: "There. Isn't that tidier?", dur: 2.4 },
      { at: 17.2, who: "inspector", mood: "calm", text: "And you. You were never approved at all.", dur: 3.2 },
      { at: 21.4, who: "cinder", mood: "whisper", text: "Sir... he's just a little robot.", dur: 2.4 },
      { at: 24.4, who: "inspector", mood: "calm", text: "So was the last one.", dur: 2.2 },
      { at: 27, who: "wizard", mood: "shout", text: "RUN!", dur: 1 },
      { at: 31.4, who: "inspector", mood: "calm", text: "Let them run. Where would they go?", dur: 2.8 },
      { at: 34.4, who: "inspector", mood: "calm", text: "Everywhere they go, there is a form.", dur: 2.6 },
    ],
    cues: [
      { at: 0, run: (a) => { a.host.sky("night"); standCrew(a); standBureau(a); mood(a, "inspector", "point"); } },
      { at: 1.6, run: (a) => mood(a, "pip", "talk") },
      { at: 2.6, run: (a) => mood(a, "pip", "idle") },
      { at: 4.6, run: (a) => mood(a, "vibey", "point") },
      { at: 5.6, run: (a) => { mood(a, "vibey", "idle"); mood(a, "inspector", "point"); } },
      { at: 8.4, run: (a) => mood(a, "pug", "talk") },
      { at: 9.4, run: (a) => moods(a, ["pug", "pip", "toadstool"], "idle") },
      { at: 14.2, run: (a) => mood(a, "inspector", "talk") },
      { at: 20.6, run: (a) => mood(a, "inspector", "point") },
      { at: 21.4, run: (a) => { mood(a, "cinder", "talk"); face(a, "cinder", INSP); } },
      { at: 24.4, run: (a) => { mood(a, "cinder", "idle"); mood(a, "inspector", "talk"); } },
      { at: 26.8, run: (a) => { mood(a, "inspector", "idle"); face(a, "inspector", g(0, -198)); mood(a, "wizard", "point"); } },
      {
        at: 28.6,
        run: (a) => {
          hide(a, ...CREW.map(([id]) => id));
        },
      },
      { at: 30.6, run: (a) => { face(a, "inspector", g(0, -170)); } },
      { at: 31.4, run: (a) => mood(a, "inspector", "talk") },
      { at: 36.6, run: (a) => mood(a, "inspector", "idle") },
    ],
    tick: (a, t) => {
      const ice = (k: number) => ramp(t, STAMPED[k][0], 1.1);
      const flash = t < 27.2 ? 0 : t < 27.7 ? (t - 27.2) / 0.5 : Math.max(0, 1 - (t - 27.7) / 2.2);
      dress(a, t, {
        lamp: { grow: 1, lit: 1, ice: ice(0) },
        house: { grow: 1, ice: ice(1) },
        buildings: {
          toad: { grow: 1, ice: ice(2) },
          barn: { grow: 1, ice: ice(3) },
          bone: { grow: 1, ice: ice(4) },
          shop: { grow: 1, ice: ice(5) },
          spire: { grow: 1, ice: ice(6) },
        },
        bureau: { at: BUREAU_PARK },
        inspector: "inspector",
        stamps: STAMPED.map(([at, p, size]) => ({ at: p, age: t - at, size })),
        snow: { amount: ramp(t, 9.5, 4) * 0.8, at: [0, 0, -198] },
        spark: { actor: "vibey", amount: t < 12 ? 1 : 1 - ramp(t, 12, 2) * 0.65 + Math.sin(t * 23) * 0.06 },
        flash: { at: [3.2, 2, -196], amount: flash },
      });
    },
  },

  "vl3-chill": {
    id: "vl3-chill",
    dur: 33,
    player: false,
    shots: [
      { at: 0, eye: [-20.4, 2.8, -189], eye2: [-21.2, 2.4, -190], look: [-27.0, 1, -197], fov: 50 },
      { at: 3.6, eye: [-27.4, 1.0, -193.4], look: [-28.6, 0.6, -195.8], fov: 36 },
      { at: 5.8, eye: [-26.0, 1.6, -193.8], look: [-27.0, 1.4, -196.4], fov: 36 },
      { at: 8, eye: [-24.0, 1.0, -193.6], look: [-25.4, 0.7, -195.6], fov: 36 },
      { at: 11.2, eye: [-28.2, 1.9, -194], look: [-29.8, 1.8, -197.4], fov: 36 },
      { at: 14.2, eye: [-23.2, 1.5, -194.6], look: [-24.4, 1.3, -197.2], fov: 36 },
      { at: 18, eye: [-26.2, 1.5, -193], eye2: [-26.6, 1.5, -194.2], look: [-27.0, 1.4, -196.4], fov: 38 },
      { at: 24.2, eye: [-29.4, 1.7, -193.2], look: [-30.6, 1.5, -195.6], fov: 36 },
      { at: 26.6, eye: [-26.4, 0.7, -197.2], look: [-26.6, 0.5, -194.8], fov: 38 },
      { at: 30.2, eye: [-27.4, 2.4, -191.4], eye2: [-27.4, 2.8, -190.6], look: [-27.4, 1, -196.5], fov: 52 },
    ],
    lines: [
      { at: 2.4, who: "pip", mood: "sad", text: "He froze my house. With my slide in it.", dur: 2.8 },
      { at: 6, who: "vibey", mood: "sad", text: "I'm sorry, Pip.", dur: 1.6 },
      { at: 8.2, who: "toadstool", mood: "sad", text: "Everything we made. It just... stopped.", dur: 2.6 },
      { at: 11.4, who: "wizard", mood: "calm", text: "Frozen is not broken. Ice melts.", dur: 2.6 },
      { at: 14.4, who: "scrap", mood: "question", text: "Melts with what? He'll stamp anything we build.", dur: 3 },
      { at: 18.2, who: "vibey", mood: "calm", text: "Then we build something he can't stamp.", dur: 2.6 },
      { at: 21.2, who: "vibey", mood: "calm", text: "Something so warm the ice gives up.", dur: 2.6 },
      { at: 24.4, who: "cow", mood: "question", text: "What is warmer than a lamp?", dur: 1.8 },
      { at: 26.8, who: "pug", mood: "excited", text: "A rocket. Rockets are very warm at the bottom.", dur: 3 },
      { at: 30.4, who: "vibey", mood: "excited", text: "Pug. You're a genius.", dur: 1.6 },
      { at: 32.0, who: "pug", mood: "calm", text: "I know.", dur: 0.9 },
    ],
    cues: [
      {
        at: 0,
        run: (a) => {
          a.host.sky("night");
          const C: Vec3 = g(-27.4, -196.2);
          const at: Array<[string, Vec3]> = [
            ["vibey", g(-27.0, -196.4)],
            ["pip", g(-28.6, -195.8)],
            ["toadstool", g(-25.4, -195.6)],
            ["wizard", g(-29.8, -197.4)],
            ["scrap", g(-24.4, -197.2)],
            ["cow", g(-30.6, -195.6)],
            ["pug", g(-26.6, -194.8)],
          ];
          for (const [id, p] of at) a.put(id, p, C, "idle");
          face(a, "vibey", g(-28.6, -195.8));
        },
      },
      { at: 2.4, run: (a) => mood(a, "pip", "talk") },
      { at: 6, run: (a) => { mood(a, "pip", "idle"); mood(a, "vibey", "talk"); } },
      { at: 8.2, run: (a) => { mood(a, "vibey", "idle"); mood(a, "toadstool", "talk"); } },
      { at: 11.4, run: (a) => { mood(a, "toadstool", "idle"); mood(a, "wizard", "talk"); } },
      { at: 14.4, run: (a) => { mood(a, "wizard", "idle"); mood(a, "scrap", "talk"); } },
      { at: 18.2, run: (a) => { mood(a, "scrap", "idle"); face(a, "vibey", g(-27.4, -190)); mood(a, "vibey", "talk"); } },
      { at: 24.4, run: (a) => { mood(a, "vibey", "idle"); mood(a, "cow", "talk"); } },
      { at: 26.8, run: (a) => { mood(a, "cow", "idle"); mood(a, "pug", "talk"); } },
      { at: 30.4, run: (a) => { mood(a, "pug", "idle"); face(a, "vibey", g(-26.6, -194.8)); mood(a, "vibey", "cheer"); } },
      { at: 32, run: (a) => mood(a, "pug", "talk") },
    ],
    tick: (a, t) =>
      dress(a, t, {
        ...frozenColony(1),
        bureau: { at: BUREAU_PARK },
        snow: { amount: 0.6, at: [-27.0, 0, -196] },
        spark: { actor: "vibey", amount: 0.35 + ramp(t, 18.4, 5) * 0.9 + Math.sin(t * 19) * 0.04 },
      }),
  },
};

export const EP3: Episode = {
  n: 3,
  title: "The Big Chill",
  crawl: [
    "The colony is a city now. Mushroom towers, a barn, a bone you can live in, and lights on every street.",
    "Nobody asked permission for any of it.",
    "Somebody noticed.",
  ],
  cuts,
  order: ["vl3-ship", "vl3-inspector", "vl3-leash", "vl3-denied", "vl3-chill"],
  notes: {
    "vl3-ship": { look: "night", score: "dread", sfx: [[0.6, "hum"], [7.5, "flyover"]] },
    "vl3-inspector": { look: "night", score: "dread", sfx: [[0, "surf"], [13.6, "bump"]] },
    "vl3-leash": { look: "cold", score: "dread" },
    "vl3-denied": {
      look: "frozen",
      score: "stamp",
      sfx: [...STAMPED.map(([at]) => [at, "stamp"] as [number, string]), ...STAMPED.map(([at]) => [at + 0.15, "ice"] as [number, string]), [27.2, "flash"], [9.6, "wind"]],
    },
    "vl3-chill": { look: "frozen", score: "low", sfx: [[0, "wind"]] },
  },
};
