/**
 * Vibe Life: the campaign. Mission 1, First Light.
 *
 * Story Mode used to play Chapter 1, The Big Chill (`chapter1.ts`), whose
 * plot (Mad Mort framing the penguin generals) is not the story Season 1
 * tells. This is the first mission of the campaign that follows the season
 * instead: the episode's own scenes, with the voices the films were cut with
 * (Vibey is British R2), and you in it as somebody Vibey meets on the beach.
 *
 * It plays: Vibey switches on alone (the episode's cut), then sees you
 * (a new cut), asks you to find three bits on the beach, you bring them back,
 * it builds the first lamp (the episode's cut, with your bits in it), Pip
 * turns up and gets a house, dawn, and a penguin on an ice floe takes notes.
 *
 * Jack (Dec 9 2026) asked for just this first mission for now; the other six
 * episodes become missions once he has played it.
 */
import type { Chapter, CueApi, Cut, Vec3 } from "./script";
import { EP1_CUTS, EP1_SET, ep1Props } from "./vibelife/ep1";

const { at, VIBEY, LAMP } = EP1_SET;

/** Where you arrive: a few metres up the sand from where Vibey wakes. */
const START = at(-191, 12.6);

/** The three bits, spread along the beach either side of Vibey. */
const BITS: Array<{ id: "driftwood" | "shell" | "seaglass"; at: Vec3; name: string }> = [
  { id: "driftwood", at: at(-195, 27), name: "Driftwood" },
  { id: "shell", at: at(-194, -6), name: "A shell" },
  { id: "seaglass", at: at(-197.5, -2), name: "Sea glass" },
];

/** Where the bits lie, in a little pile at the foot of where the lamp will grow. */
const PILE: Vec3[] = [at(-199.2, 9.9, -0.45), at(-199.9, 9.2, -0.45), at(-199.4, 8.7, -0.45)];

const mood = (a: CueApi, id: string, m: Parameters<CueApi["put"]>[3]) => {
  const x = a.stage.actor(id);
  if (x && m) x.mood = m;
};
const faceAt = (a: CueApi, id: string, p: Vec3) => a.stage.actor(id)?.face(p[0], p[2]);

function pile(a: CueApi) {
  BITS.forEach((b, i) => a.put(`item:${b.id}`, PILE[i], 0));
}
function unpile(a: CueApi) {
  for (const b of BITS) {
    const x = a.stage.actor(`item:${b.id}`);
    if (x) x.visible = false;
  }
}

/** The camera for "You found them": over your shoulder, wherever you ended up standing. */
let readyEye: Vec3 = [0, 0, 0];
let readyLook: Vec3 = [0, 0, 0];

const HELLO: Cut = {
  id: "m1-hello",
  dur: 14.2,
  shots: [
    // Wide, from behind you: one small light on the dark sand turns round.
    { at: 0, eye: at(-187.4, 14.6, 1.9), eye2: at(-187.9, 14.2, 1.8), look: at(-197, 12, 0.8), fov: 48 },
    // Vibey, close, delighted.
    { at: 3.3, eye: at(-194.6, 12.9, 1.0), eye2: at(-195.1, 12.8, 0.95), look: at(-198, 12, 0.75), fov: 40 },
    // The two of you, side on, with the long beach behind.
    { at: 7.6, eye: at(-194.4, 3.6, 2.1), eye2: at(-193.8, 2.8, 2.4), look: at(-195, 12.3, 0.8), fov: 50 },
  ],
  lines: [
    { at: 0.6, who: "vibey", mood: "excited", text: "Oh! Somebody's there!", dur: 2.4 },
    { at: 3.3, who: "vibey", mood: "excited", text: "Hello! I'm Vibey. I only just switched on.", dur: 4 },
    { at: 7.6, who: "vibey", mood: "calm", text: "The hum in my chest wants to make something. Can you find me some bits on the beach?", dur: 6.2 },
  ],
  cues: [
    { at: 0, run: (a) => { a.host.sky("night"); a.put("vibey", VIBEY, at(-198, 30), "idle"); } },
    { at: 0.6, run: (a) => { faceAt(a, "vibey", a.anchor); mood(a, "vibey", "jump"); } },
    { at: 3.3, run: (a) => mood(a, "vibey", "wave") },
    { at: 5, run: (a) => mood(a, "vibey", "talk") },
    { at: 11, run: (a) => { faceAt(a, "vibey", at(-195, 27)); mood(a, "vibey", "point"); } },
    { at: 13.4, run: (a) => { faceAt(a, "vibey", a.anchor); mood(a, "vibey", "idle"); } },
  ],
  tick: (a, t) => ep1Props(a, t, { lamp: 0, lit: 0, house: 0, floe: false, core: 1 }),
};

const READY: Cut = {
  id: "m1-ready",
  dur: 9.8,
  shots: [
    { at: 0, eye: [0, 0, 0], look: [0, 0, 0], fov: 46, cam: () => ({ eye: readyEye, look: readyLook }) },
    // Low from the water's edge, across the pile to Vibey.
    { at: 6, eye: at(-204.6, 7.4, 1.3), eye2: at(-204.2, 8.0, 1.3), look: at(-198.8, 10.6, 0.7), fov: 42 },
  ],
  lines: [
    { at: 0.5, who: "vibey", mood: "excited", text: "You found them! Driftwood, a shell, and a bit of sea glass.", dur: 5.4 },
    { at: 6.2, who: "vibey", mood: "whisper", text: "Stand back. I'm going to try something.", dur: 3.2 },
  ],
  cues: [
    {
      at: 0,
      run: (a) => {
        a.host.sky("night");
        a.put("vibey", VIBEY, a.anchor, "cheer");
        pile(a);
        // In front of Vibey, three-quarters on, with you at the edge of the frame.
        const dx = a.anchor[0] - VIBEY[0];
        const dz = a.anchor[2] - VIBEY[2];
        const d = Math.max(0.5, Math.hypot(dx, dz));
        const ang = Math.atan2(dx, dz);
        // Swing 55 degrees off the line to you, toward the land side (world +z here).
        const sw = Math.cos(ang + 0.96) >= Math.cos(ang - 0.96) ? 0.96 : -0.96;
        const ca = ang + sw;
        const r = 3.4 + d * 0.3;
        readyEye = [VIBEY[0] + Math.sin(ca) * r, VIBEY[1] + 1.35, VIBEY[2] + Math.cos(ca) * r];
        readyLook = [VIBEY[0] + (dx / d) * 0.5, VIBEY[1] + 0.75, VIBEY[2] + (dz / d) * 0.5];
        a.host.sound("chime");
      },
    },
    { at: 2.4, run: (a) => mood(a, "vibey", "talk") },
    { at: 6, run: (a) => { faceAt(a, "vibey", LAMP); mood(a, "vibey", "idle"); } },
  ],
  tick: (a, t) => ep1Props(a, t, { lamp: 0, lit: 0, house: 0, floe: false, core: 1 }),
};

/** The episode's lamp scene, with your bits lying where the lamp grows; they go into it. */
const base = EP1_CUTS["vl1-spark"];
const SPARK: Cut = {
  ...base,
  cues: [...(base.cues ?? []), { at: 0, run: pile }, { at: 10.4, run: unpile }].sort((x, y) => x.at - y.at),
};

export const FIRST_LIGHT_CUTS: Record<string, Cut> = { "m1-hello": HELLO, "m1-ready": READY };

export const VIBE_LIFE: Chapter = {
  id: "vl",
  title: "Vibe Life",
  blurb: "Play Season 1. Before the city there was a beach, and one small robot switching on.",
  bonus: 0,
  next: "More of Season 1 is on the way",
  missions: [
    {
      id: "first-light",
      title: "First Light",
      blurb: "Vibey wakes up alone on the beach. Help it build the very first thing.",
      reward: 50,
      start: START,
      sky: "night",
      vibeyHome: VIBEY,
      steps: [
        { kind: "cut", cut: EP1_CUTS["vl1-wake"] },
        { kind: "cut", cut: HELLO },
        { kind: "collect", label: "Find three bits on the beach for Vibey", items: BITS },
        { kind: "goto", label: "Bring them back to Vibey", at: VIBEY, r: 3.2 },
        { kind: "cut", cut: READY },
        { kind: "cut", cut: SPARK },
        { kind: "cut", cut: EP1_CUTS["vl1-pip"] },
        { kind: "cut", cut: EP1_CUTS["vl1-dawn"] },
        { kind: "cut", cut: EP1_CUTS["vl1-watcher"] },
      ],
    },
  ],
};
