/**
 * Chapter 1: The Big Chill.
 *
 * The night the Glow goes out over Vibe City. Mad Mort's Orange Crew steal
 * the three crystals of the Frost Crown from Penguin Point and try to start
 * a war between the penguin nations so nobody looks for the real thieves.
 * The full lore is in the project doc "Vibe City: The Lore Bible".
 *
 * Places, in world metres: the plaza is the block at the origin (top 0.15);
 * Juno and Old Gus are on the west beach near x = -190; the Vibe Gate Bridge
 * leaves the city at (-176, -140) and lands on The Rock, whose penguin
 * palaces stand 27 m round (-492, -134) at 4.2 m up; the warehouse is the
 * block at (80, 0) with its door on the west wall (x = 68); Cape Vibe's
 * console is at (354, 120, 58) up on Vibe Island.
 */
import type { Chapter, CueApi, Cut, Vec3 } from "./script";

/** Penguin Point, on top of The Rock. */
const PP = { x: -492, y: 4.2, z: -134 };
const pp = (dx: number, dz: number, dy = 0): Vec3 => [PP.x + dx, PP.y + dy, PP.z + dz];

const GEN: Record<"frostbeak" | "shimmer" | "cinder", Vec3> = {
  frostbeak: pp(-3.2, 0),
  shimmer: pp(1.6, 2.8),
  cinder: pp(1.6, -2.8),
};
const MID = pp(0, 0);

/** Generals in a ring, each with their own nation's crowd behind them. */
function standGenerals(api: CueApi) {
  for (const id of ["frostbeak", "shimmer", "cinder"] as const) api.put(id, GEN[id], MID);
  const behind: Array<[number, number]> = [
    [-9, 0],
    [5, 8],
    [5, -8],
  ];
  for (let i = 0; i < api.stage.crowdSize; i++) {
    const f = i % 3;
    const k = Math.floor(i / 3);
    const [bx, bz] = behind[f];
    const a = (k - 2.5) * 0.45 + Math.atan2(bz, bx);
    const r = 9 + (k % 2) * 1.6;
    api.stage.crowd(i).place(PP.x + Math.cos(a) * r, PP.y, PP.z + Math.sin(a) * r, 0);
    api.stage.crowd(i).face(PP.x, PP.z);
  }
}

/** Where Mort's crew hide on Penguin Point, between the palaces. */
export const SABOTEURS: Vec3[] = [
  pp(-12, 21),
  pp(-12, -21),
  pp(20, 0),
  pp(23, 30),
  pp(21, -26),
];

/** The west beach, where the New Kid arrives and Juno watches the sky. */
const PLAZA_VIBEY: Vec3 = [-187, 0.2, -30];
const PLAZA_START: Vec3 = [-183, 0.4, -27];

const CAPE: Vec3 = [354, 120, 58];
const cape = (dx: number, dy: number, dz: number): Vec3 => [CAPE[0] + dx, CAPE[1] + dy, CAPE[2] + dz];

export const CUTS: Record<string, Cut> = {
  lightsOut: {
    id: "lightsOut",
    dur: 26,
    card: { title: "Chapter 1: The Big Chill", sub: "Mission 1 · Lights Out" },
    shots: [
      { at: 0, eye: [-330, 16, 60], eye2: [-300, 20, 40], look: [-60, 35, -20], look2: [-40, 28, -20], fov: 50 },
      { at: 10, eye: [-183.5, 2.3, -25.5], eye2: [-184.2, 2.2, -26.4], look: [-187, 1.9, -30], fov: 45 },
      { at: 16.5, eye: [-180, 3, -34], eye2: [-180.6, 2.8, -33], look: [-185.5, 1.4, -28.5], fov: 50 },
    ],
    lines: [
      { at: 0.6, who: "narrator", text: "Vibe City. Where every door opens onto another world." },
      { at: 4.2, who: "narrator", text: "And every night, the Glow tells you how the whole verse is feeling." },
      { at: 7.4, who: "narrator", text: "Tonight, it went out.", dur: 2.4 },
      { at: 10.4, who: "vibey", text: "Oh no. Oh no no no. The Glow never goes out!" },
      { at: 13.6, who: "pip", text: "Zoom! Did everybody see that? The sky just turned OFF!" },
      { at: 16.8, who: "vibey", text: "Pip! And the New Kid's awake too. Juno watches the sky from this beach. Let's ask her." },
      { at: 21.6, who: "vibey", text: "Follow the light!", dur: 3.4 },
    ],
    cues: [
      { at: 0, run: (a) => { a.host.sky("aurora"); a.put("vibey", PLAZA_VIBEY, PLAZA_START); } },
      { at: 6.6, run: (a) => { a.host.sky("night"); a.host.sound("thud"); } },
      { at: 12.4, run: (a) => { a.put("pip", [-176, 0.3, -40], PLAZA_VIBEY); a.stage.actor("pip")!.walkTo(-185.4, -31.6, 6); } },
      { at: 13.6, run: (a) => setMood(a, "pip", "talk") },
      { at: 16.8, run: (a) => { setMood(a, "pip", "idle"); a.put("vibey", PLAZA_VIBEY, PLAZA_START, "talk"); } },
      { at: 21.6, run: (a) => { setMood(a, "vibey", "cheer"); setMood(a, "pip", "cheer"); } },
    ],
  },

  clues: {
    id: "clues",
    dur: 17,
    shots: [
      { at: 0, eye: [3.5, 2.6, 4.5], eye2: [3, 2.4, 3.6], look: [0, 1.4, -1], fov: 48, rel: true },
      { at: 6.4, eye: [-1, 1.6, 1.4], look: [-1.4, 1, -1.8], fov: 44, rel: true },
      { at: 11.4, eye: [4, 2.8, 4.8], look: [0, 1.4, -1.4], fov: 50, rel: true },
    ],
    lines: [
      { at: 0.4, who: "vibey", text: "Orange thread. Orange envelopes. An orange boat." },
      { at: 3.6, who: "pug", text: "Sniff. Sniff. Orange. Definitely orange." },
      { at: 6.6, who: "scrap", text: "My binoculars saw that boat. It went to The Rock. I wrote it down. I always write it down." },
      { at: 11.6, who: "vibey", text: "Somebody wants the penguins to fight. To Penguin Point! Take the Vibe Gate Bridge.", dur: 5 },
    ],
    cues: [
      { at: 0, run: (a) => { a.put("vibey", [a.anchor[0] + 1.6, a.anchor[1], a.anchor[2] - 1.4], a.anchor, "talk"); a.put("pug", [a.anchor[0] + 0.4, a.anchor[1], a.anchor[2] - 2.2], a.anchor); a.put("scrap", [a.anchor[0] - 1.4, a.anchor[1], a.anchor[2] - 1.8], a.anchor); } },
      { at: 3.6, run: (a) => { setMood(a, "vibey", "idle"); setMood(a, "pug", "talk"); } },
      { at: 6.6, run: (a) => { setMood(a, "pug", "idle"); setMood(a, "scrap", "talk"); } },
      { at: 11.6, run: (a) => { setMood(a, "scrap", "idle"); setMood(a, "vibey", "talk"); } },
    ],
  },

  generals: {
    id: "generals",
    dur: 33,
    card: { title: "Mission 3 · Cold Shoulder" },
    shots: [
      { at: 0, eye: pp(16, 7, 6), eye2: pp(11, 5, 4.5), look: pp(0, 0, 1.2), fov: 50 },
      { at: 5, eye: pp(0.4, 1.2, 1.9), eye2: pp(0.2, 0.8, 1.8), look: pp(-3.2, 0, 1.6), fov: 42 },
      { at: 9.6, eye: pp(0.2, -0.4, 1.9), look: pp(1.6, -2.8, 1.2), fov: 42 },
      { at: 12.2, eye: pp(0.4, 1.2, 1.9), look: pp(-3.2, 0, 1.6), fov: 42 },
      { at: 15.4, eye: pp(0.2, -0.4, 1.9), eye2: pp(0.4, -0.8, 1.7), look: pp(1.6, -2.8, 1.2), fov: 42 },
      { at: 20, eye: pp(0.2, 0.4, 1.9), look: pp(1.6, 2.8, 1.3), fov: 42 },
      { at: 24.4, eye: pp(13, -1, 8), eye2: pp(18, -2, 10), look: pp(0, 0, 1), fov: 52 },
    ],
    lines: [
      { at: 5.2, who: "frostbeak", text: "The Ice crystal is GONE. Taken from the Glacier vault. And I know who did it." },
      { at: 9.8, who: "cinder", text: "Oh, here we go.", dur: 2.2 },
      { at: 12.3, who: "frostbeak", text: "Orange tracks in the snow, Captain! ORANGE!" },
      { at: 15.5, who: "cinder", text: "Everything we own is orange! It's our whole thing! And our crystal is missing too!" },
      { at: 20.2, who: "shimmer", text: "So is ours. All three crystals, in one night." },
      { at: 22.6, who: "frostbeak", text: "Then the Snowball Games will settle it!", actor: "frostbeak", dur: 2 },
      { at: 25, who: "vibey", text: "Wait! If the three nations fight, nobody looks for the real thief." },
      { at: 29.2, who: "cow", text: "Moo. That means calm down. In penguin.", dur: 3.6 },
    ],
    cues: [
      { at: 0, run: (a) => { standGenerals(a); a.put("vibey", pp(9, 1, 0), MID); a.put("cow", pp(10, -1.6), MID); } },
      { at: 29.2, run: (a) => { setMood(a, "vibey", "idle"); setMood(a, "cow", "talk"); } },
      { at: 5.2, run: (a) => setMood(a, "frostbeak", "talk") },
      { at: 9.8, run: (a) => { setMood(a, "frostbeak", "idle"); setMood(a, "cinder", "talk"); } },
      { at: 12.3, run: (a) => { setMood(a, "cinder", "idle"); setMood(a, "frostbeak", "point"); } },
      { at: 15.5, run: (a) => { setMood(a, "frostbeak", "idle"); setMood(a, "cinder", "talk"); } },
      { at: 20.2, run: (a) => { setMood(a, "cinder", "idle"); setMood(a, "shimmer", "talk"); } },
      { at: 22.6, run: (a) => { setMood(a, "shimmer", "idle"); setMood(a, "frostbeak", "point"); for (let i = 0; i < a.stage.crowdSize; i++) a.stage.crowd(i).mood = "cheer"; } },
      { at: 25, run: (a) => { setMood(a, "frostbeak", "idle"); for (let i = 0; i < a.stage.crowdSize; i++) a.stage.crowd(i).mood = "idle"; setMood(a, "vibey", "talk"); } },
    ],
  },

  ambush: {
    id: "ambush",
    dur: 20,
    card: { title: "Mission 4 · Snowball Diplomacy" },
    shots: [
      { at: 0, eye: pp(4, -18, 3), eye2: pp(0, -18, 2.4), look: SABOTEURS[1].map((v, i) => v + (i === 1 ? 1.4 : 0)) as Vec3, fov: 40 },
      { at: 5.5, eye: pp(12, 4, 2.6), look: pp(6, 1, 2.2), fov: 45 },
      { at: 12, eye: pp(-14, 15, 3.2), eye2: pp(-15, 18, 3), look: SABOTEURS[0].map((v, i) => v + (i === 1 ? 1.4 : 0)) as Vec3, fov: 40 },
      { at: 15.6, eye: pp(9.2, 3.3, 1.2), look: pp(7.6, 2.4, 0.6), fov: 46 },
    ],
    lines: [
      { at: 0.5, who: "ray", text: "Keep throwing, boys! Mort says keep 'em fighting!", actor: "crew1" },
      { at: 5.8, who: "vibey", text: "Those snowballs aren't coming from the palaces. Orange jumpsuits!" },
      { at: 9.4, who: "vibey", text: "Take this paintball marker. Tag every one of them!" },
      { at: 12.6, who: "vibey", text: "Don't worry. Paint washes off. Mostly.", dur: 3 },
      { at: 15.8, who: "toadstool", text: "Eep! Snowballs! I'm a mushroom, I bruise!", dur: 4 },
    ],
    cues: [
      { at: 0, run: (a) => { standGenerals(a); SABOTEURS.forEach((s, i) => a.put(`crew${i}`, s, MID, "point")); a.put("vibey", pp(7, 1.5, 0), pp(0, -10)); a.put("toadstool", pp(7.6, 2.4), pp(12, 4)); } },
      { at: 15.8, run: (a) => setMood(a, "toadstool", "cheer") },
      { at: 5.8, run: (a) => setMood(a, "vibey", "talk") },
    ],
  },

  truce: {
    id: "truce",
    dur: 20,
    shots: [
      { at: 0, eye: pp(7.5, -11, 2.8), eye2: pp(6.4, -9.6, 2.4), look: pp(0, 0, 1.3), fov: 46 },
      { at: 8, eye: pp(6.5, -9, 1.6), look: pp(4, -6, 0.8), fov: 40 },
    ],
    lines: [
      { at: 0.4, who: "frostbeak", text: "Orange jumpsuits. On MY island." },
      { at: 3.2, who: "cinder", text: "Told you! Not penguins!", dur: 2.2 },
      { at: 5.4, who: "shimmer", text: "Then who has our crystals?", dur: 2.4 },
      { at: 8.2, who: "ray", text: "Hank's got the Ember one. He's driving it to the warehouse right now.", actor: "ray" },
      { at: 13.2, who: "ray", text: "Oops. I wasn't supposed to say that.", actor: "ray" },
      { at: 16.4, who: "vibey", text: "The warehouse! Let's go!", dur: 3 },
    ],
    cues: [
      { at: 0, run: (a) => { standGenerals(a); for (const g of ["frostbeak", "shimmer", "cinder"]) a.stage.actor(g)?.face(pp(4, -6)[0], pp(4, -6)[2]); a.put("ray", pp(4, -6), pp(8, -9), "flop"); a.put("vibey", pp(6.5, -3), pp(0, 0)); setMood(a, "frostbeak", "talk"); } },
      { at: 3.2, run: (a) => { setMood(a, "frostbeak", "idle"); setMood(a, "cinder", "cheer"); } },
      { at: 5.4, run: (a) => { setMood(a, "cinder", "idle"); setMood(a, "shimmer", "talk"); } },
      { at: 8.2, run: (a) => { setMood(a, "shimmer", "idle"); a.put("ray", pp(4, -6), pp(8, -9), "talk"); } },
      { at: 16.4, run: (a) => { setMood(a, "ray", "idle"); setMood(a, "vibey", "cheer"); } },
    ],
  },

  getaway: {
    id: "getaway",
    dur: 13,
    card: { title: "Mission 5 · Follow That Car" },
    shots: [
      { at: 0, eye: [60, 2.2, 7], eye2: [62, 2, 5.5], look: [70, 1.5, 0], fov: 44 },
      { at: 5.5, eye: [72.5, 2.2, 3.2], look: [70, 1.7, 0], fov: 38 },
      { at: 9, eye: [58, 3, 9], look: [66, 1.4, 1], fov: 50 },
    ],
    lines: [
      { at: 0.5, who: "vibey", text: "That's the warehouse. Somebody's in a hurry." },
      { at: 5.6, who: "hank", text: "Ha! Nobody catches Hubcap Hank!", actor: "hank" },
      { at: 9.2, who: "vibey", text: "The Ember crystal is in his car! Stop him!", dur: 3.4 },
    ],
    cues: [
      { at: 0, run: (a) => { a.put("hank", [70, 0, 0], [60, 0, 6]); a.put("vibey", [62, 0, 8], [70, 0, 0]); a.put("crystal:ember", [70.6, -0.1, 0.4]); } },
      { at: 5.6, run: (a) => setMood(a, "hank", "cheer") },
      { at: 9, run: (a) => { a.stage.actor("hank")!.walkTo(80, 0, 4); a.stage.actor("crystal:ember")!.walkTo(80.6, 0.4, 4); setMood(a, "vibey", "talk"); } },
    ],
  },

  caught: {
    id: "caught",
    dur: 12,
    shots: [{ at: 0, eye: [4, 2.4, 4], eye2: [3.2, 2.2, 3.2], look: [0, 1.3, 0], fov: 46, rel: true }],
    lines: [
      { at: 0.4, who: "vibey", text: "The Ember crystal! One back." },
      { at: 3, who: "hank", text: "Aw, man. Mort's gonna be so mad.", actor: "hank" },
      { at: 6.4, who: "vibey", text: "Mort? Mad Mort? From the coast road?" },
      { at: 9.2, who: "vibey", text: "The other two must be in that warehouse.", dur: 2.8 },
    ],
    cues: [
      { at: 0, run: (a) => { a.put("crystal:ember", [a.anchor[0] - 1.2, a.anchor[1], a.anchor[2] + 0.6]); a.put("hank", [a.anchor[0] - 2.4, a.anchor[1], a.anchor[2] - 1.6], a.anchor, "flop"); a.put("vibey", [a.anchor[0] + 1.4, a.anchor[1], a.anchor[2] - 1], a.anchor, "cheer"); } },
      { at: 3, run: (a) => { a.put("hank", [a.anchor[0] - 2.4, a.anchor[1], a.anchor[2] - 1.6], a.anchor, "talk"); setMood(a, "vibey", "idle"); } },
      { at: 6.4, run: (a) => { setMood(a, "hank", "idle"); setMood(a, "vibey", "talk"); } },
    ],
  },

  framed: {
    id: "framed",
    dur: 15,
    shots: [
      { at: 0, eye: [74, 2.4, 4.5], look: [68, 1.5, 0], fov: 46 },
      { at: 5, eye: [3.2, 2.2, -2.8], look: [-1.5, 1.4, 0.8], fov: 44, rel: true },
      { at: 10, eye: [-4.5, 2.4, 2.6], look: [1, 1.4, 0], fov: 46, rel: true },
    ],
    lines: [
      { at: 0.6, who: "chief", text: "Freeze! Vibe City Police!" },
      { at: 2.6, who: "chief", text: "Two missing crystals, and here you are holding them." },
      { at: 6.2, who: "vibey", text: "Chief, wait! It's the Orange Crew! It's Mort!" },
      { at: 9.6, who: "chief", text: "Tell it to the judge, robot. Book 'em!" },
      { at: 12.6, who: "vibey", text: "Run!", dur: 2 },
    ],
    cues: [
      { at: 0, run: (a) => { a.put("chief", [64, 0, 0], [76, 0, 0]); a.stage.actor("chief")!.walkTo(71, 0.4, 2.2); a.put("vibey", [a.anchor[0] + 1.3, a.anchor[1], a.anchor[2] + 1.2], [68, 0, 0]); } },
      { at: 0.6, run: (a) => setMood(a, "chief", "point") },
      { at: 6.2, run: (a) => { setMood(a, "chief", "idle"); setMood(a, "vibey", "talk"); } },
      { at: 9.6, run: (a) => { setMood(a, "vibey", "idle"); setMood(a, "chief", "point"); } },
      { at: 12.6, run: (a) => setMood(a, "vibey", "cheer") },
    ],
  },

  finale: {
    id: "finale",
    dur: 46,
    card: { title: "Meanwhile, on Cape Vibe" },
    player: false,
    // Big Steel's flight is a pure function of its own clock, so pin it to the cut's.
    tick: (a, t) => {
      if (t < 28) a.host.launch?.(Math.max(0, t - 2)); // liftoff lands on the t=13 cut
    },
    shots: [
      { at: 0, eye: cape(-3, 2.2, -6), eye2: cape(-2.4, 2, -4.8), look: cape(0, 1.8, 0), fov: 44 },
      { at: 13, eye: cape(-70, 30, -60), eye2: cape(-80, 26, -70), look: cape(6, 40, 28), fov: 50 },
      { at: 19, eye: cape(-110, 24, -95), eye2: cape(-150, 40, -130), look: cape(6, 60, 28), look2: cape(30, 320, 40), fov: 58 },
      { at: 28, eye: [-2, 3, 5], eye2: [-1.6, 2.8, 4.2], look: [0, 1.6, 0], fov: 46, rel: true },
      { at: 34.4, eye: [0, 2.4, 4.4], eye2: [0, 2.8, 6], look: [0, 1.2, -1.8], fov: 52, rel: true },
    ],
    lines: [
      { at: 0.8, who: "mort", text: "Hello, Vibe City! Mad Mort here. Soon to be Mayor Mort." },
      { at: 4.8, who: "mort", text: "You got two little crystals back. Cute. I kept the one that matters." },
      { at: 9.4, who: "mort", text: "No Aurora crystal, no Glow. See you on Mars, Kid!" },
      { at: 15, who: "narrator", text: "Big Steel lifts off from Cape Vibe.", dur: 3 },
      { at: 28.4, who: "chief", text: "Okay. Maybe it wasn't you." },
      { at: 31.2, who: "vibey", text: "He's taking the Glow to Mars. Then so are we." },
      { at: 34.6, who: "cow", text: "I've been to Mars. The grass is red." },
      { at: 37.4, who: "ovoid", text: "Then we go up.", dur: 2.4 },
      { at: 40.6, who: "narrator", text: "Chapter 2: Red Planet Rumble. Coming soon.", dur: 5 },
    ],
    cues: [
      { at: 0, run: (a) => { a.put("mort", cape(-0.5, 0, -1.4), cape(-3, 0, -6), "talk"); } },
      { at: 9.4, run: (a) => setMood(a, "mort", "cheer") },
      { at: 13, run: (a) => { a.stage.actor("mort")!.visible = false; } },
      { at: 28, run: (a) => { a.put("chief", [a.anchor[0] + 1.6, a.anchor[1], a.anchor[2] - 1.2], a.anchor, "talk"); a.put("vibey", [a.anchor[0] - 1.4, a.anchor[1], a.anchor[2] - 1.2], a.anchor); } },
      { at: 31.2, run: (a) => { setMood(a, "chief", "idle"); setMood(a, "vibey", "talk"); a.put("cow", [a.anchor[0] - 2.6, a.anchor[1], a.anchor[2] - 2.8], a.anchor); a.put("ovoid", [a.anchor[0] + 0.2, a.anchor[1] + 0.4, a.anchor[2] - 3.2], a.anchor); a.put("pip", [a.anchor[0] + 2.8, a.anchor[1], a.anchor[2] - 2.4], a.anchor); } },
      { at: 34.6, run: (a) => { setMood(a, "vibey", "idle"); setMood(a, "cow", "talk"); } },
      { at: 37.4, run: (a) => { setMood(a, "cow", "idle"); setMood(a, "ovoid", "talk"); } },
      { at: 40.6, run: (a) => { setMood(a, "ovoid", "idle"); setMood(a, "pip", "cheer"); setMood(a, "vibey", "cheer"); } },
    ],
  },
};

function setMood(a: CueApi, id: string, mood: "idle" | "talk" | "cheer" | "flop" | "point") {
  const act = a.stage.actor(id);
  if (act) act.mood = mood;
}

export const CHAPTER1: Chapter = {
  id: "ch1",
  title: "The Big Chill",
  blurb: "The night the Glow went out over Vibe City.",
  bonus: 150,
  next: "Chapter 2: Red Planet Rumble",
  missions: [
    {
      id: "lights-out",
      title: "Lights Out",
      blurb: "The Glow has gone out. Find out why.",
      reward: 40,
      start: PLAZA_START,
      sky: "night",
      steps: [
        { kind: "cut", cut: CUTS.lightsOut },
        {
          kind: "talk",
          label: "Find Juno on the beach",
          targets: [
            {
              folk: "juno",
              who: "juno",
              lines: [
                { who: "juno", text: "You saw it too? The Glow didn't fade. It switched off, like somebody pulled a plug." },
                { who: "juno", text: "And it went dark from the bay side first. From The Rock, where the penguins keep the Frost Crown." },
                { who: "vibey", text: "The Frost Crown keeps the Glow alight. If something happened to it..." },
                { who: "juno", text: "Ask around before you go out there. Somebody in this city saw something tonight." },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "word-on-the-street",
      title: "Word on the Street",
      blurb: "Three locals saw something. Find them.",
      reward: 60,
      start: [-184, 0.4, -14],
      sky: "night",
      steps: [
        {
          kind: "talk",
          label: "Ask the locals what they saw",
          targets: [
            {
              folk: "lou",
              who: "lou",
              lines: [
                { who: "lou", text: "Gerald came home at midnight with an orange thread in his beak. Gerald does not do orange." },
                { who: "lou", text: "Somebody in an orange jumpsuit ran across this plaza tonight. In a big hurry." },
              ],
            },
            {
              folk: "benny",
              who: "benny",
              lines: [
                { who: "benny", text: "Extra, extra! PENGUINS AT WAR! Funny thing, though. This is tomorrow's paper." },
                { who: "benny", text: "Somebody paid me to print it yesterday. Cash, in an orange envelope." },
              ],
            },
            {
              folk: "gus",
              who: "gus",
              lines: [
                { who: "gus", text: "Forty years at sea, I never saw a boat run with its lights off. Until tonight." },
                { who: "gus", text: "Orange speedboat. Heading straight for The Rock." },
              ],
            },
          ],
        },
        { kind: "cut", cut: CUTS.clues },
      ],
    },
    {
      id: "cold-shoulder",
      title: "Cold Shoulder",
      blurb: "Cross the bridge and hear the penguins out.",
      reward: 60,
      start: [-178, 0.4, -134],
      sky: "night",
      steps: [
        { kind: "goto", label: "Cross the Vibe Gate Bridge to Penguin Point", at: pp(28, 0), r: 14, hint: "The bridge starts at the west end of the street" },
        { kind: "cut", cut: CUTS.generals },
        {
          kind: "talk",
          label: "Talk to each general",
          targets: [
            { actor: "frostbeak", who: "frostbeak", lines: [{ who: "frostbeak", text: "Glacier holds the line. Bring me proof, Kid, or stay out of the way." }] },
            { actor: "shimmer", who: "shimmer", lines: [{ who: "shimmer", text: "I saw an orange light on the water just before the Glow went out. Not a penguin light." }] },
            { actor: "cinder", who: "cinder", lines: [{ who: "cinder", text: "We didn't do it! Penguins can't even drive boats. Look at these flippers!" }] },
          ],
        },
      ],
      setup: (a) => standGenerals(a),
    },
    {
      id: "snowball-diplomacy",
      title: "Snowball Diplomacy",
      blurb: "Somebody is throwing snowballs to start a war.",
      reward: 80,
      start: pp(12, 1),
      sky: "night",
      setup: (a) => standGenerals(a),
      steps: [
        { kind: "cut", cut: CUTS.ambush },
        { kind: "tag", label: "Tag Mort's crew with paint", actors: SABOTEURS.map((_, i) => `crew${i}`), loan: ["paint", "water"] },
        { kind: "cut", cut: CUTS.truce },
      ],
    },
    {
      id: "follow-that-car",
      title: "Follow That Car",
      blurb: "Hubcap Hank has the Ember crystal.",
      reward: 100,
      start: [58, 0.4, 7],
      sky: "night",
      steps: [
        { kind: "goto", label: "Head to the warehouse on the east side", at: [60, 0.3, 5], r: 7 },
        { kind: "cut", cut: CUTS.getaway },
        { kind: "chase", label: "Stop Hubcap Hank's orange car", loan: ["paint", "water"] },
        { kind: "cut", cut: CUTS.caught },
      ],
    },
    {
      id: "the-big-chill",
      title: "The Big Chill",
      blurb: "Get the crystals back. Then run.",
      reward: 120,
      start: [58, 0.4, 7],
      sky: "night",
      steps: [
        { kind: "goto", label: "Back to the warehouse", at: [60, 0.3, 5], r: 9 },
        { kind: "goto", label: "Sneak into the warehouse", at: [74, 0.2, 0], r: 4 },
        { kind: "collect", label: "Find the Ice crystal", items: [{ id: "ice", at: [88, 0.15, -7] }] },
        { kind: "cut", cut: CUTS.framed },
        { kind: "escape", label: "Lose the police", stars: 3 },
        { kind: "cut", cut: CUTS.finale },
      ],
    },
  ],
};
