/**
 * The Life Star: every number, and every rule that can be tested without a
 * canvas. Pure on purpose (`src/test/cityLifeStar.test.ts`).
 *
 * Coordinates here are the station's own: the origin is its centre, -z is the
 * front (it faces Vibe City), +y is up. `CENTER` puts it in the world.
 */

export type V3 = [number, number, number];

/** Over the south bay, high enough to see from the plaza between the towers. */
export const CENTER: V3 = [-70, 420, 450];
export const R = 150;

/** The main deck's floor, and the bridge's. */
export const DECK = -16;
export const BRIDGE_Y = 34;

/** The Bloom: the round mouth of the dock, in the front of the hull. */
export const MOUTH = { y: 4, r: 24 } as const;

export type RoomId = "dock" | "canteen" | "vent" | "hall" | "cradle" | "grove" | "archive" | "zero" | "unknown" | "bridge";

export interface Room {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
  name: string;
  blurb: string;
}

export const ROOMS: Record<RoomId, Room> = {
  dock: { x0: -40, x1: 40, y0: DECK, y1: 28, z0: -140, z1: -84, name: "The Bloom Dock", blurb: "Everybody lands somewhere. Start here." },
  canteen: { x0: 40, x1: 68, y0: DECK, y1: -5, z0: -116, z1: -90, name: "The Second Breakfast", blurb: "The canteen. The soup is confident." },
  vent: { x0: -68, x1: -40, y0: DECK, y1: -5, z0: -116, z1: -90, name: "Vent 7", blurb: "The lid stays on. We checked twice." },
  hall: { x0: -11, x1: 11, y0: DECK, y1: -3, z0: -84, z1: -41, name: "The Hall of Firsts", blurb: "How machines began to think, one spark at a time." },
  cradle: { x0: -42, x1: 42, y0: -60, y1: 48, z0: -42, z1: 42, name: "The Cradle", blurb: "A mind is about to be born here." },
  grove: { x0: 42, x1: 118, y0: DECK, y1: 24, z0: -34, z1: 34, name: "The Grove", blurb: "Even a star needs a garden." },
  archive: { x0: -116, x1: -42, y0: DECK, y1: 16, z0: -26, z1: 26, name: "The Archive", blurb: "Everything anybody ever wrote down, humming." },
  zero: { x0: -30, x1: 30, y0: -36, y1: 34, z0: 42, z1: 122, name: "The Playroom", blurb: "Gravity is optional in here." },
  unknown: { x0: 30, x1: 86, y0: -30, y1: 30, z0: 52, z1: 116, name: "The Unknown", blurb: "Everything in the Hall started as an idea nobody had yet. Leave yours." },
  bridge: { x0: -34, x1: 34, y0: BRIDGE_Y, y1: 58, z0: -126, z1: -60, name: "The Command Center", blurb: "The whole city at your feet." },
};
export const ROOM_IDS = Object.keys(ROOMS) as RoomId[];

/** The Cradle is round: a drum of this radius with a dome on it. */
export const DRUM = { r: 42, inner: 26, dais: 10, bridge: 3, wallTop: 14 } as const;
/** Falling past this in the pit starts the updraft. */
export const PIT_CATCH = -44;

/**
 * Keep the camera inside with you. The rooms are shells seen from within, so
 * an eye that drifts through a wall, or past the rim of the pit, looks back at
 * a floor floating in nothing. Walks from your head toward the eye and says
 * how far along (0 to 1) it may go. Station coordinates.
 */
export function keepCam(head: V3, eye: V3): number {
  const d = Math.hypot(eye[0] - head[0], eye[1] - head[1], eye[2] - head[2]);
  const n = Math.max(1, Math.ceil(d / 0.2));
  for (let i = 1; i <= n; i++) {
    const u = i / n;
    if (!camRoom(head[0] + (eye[0] - head[0]) * u, head[1] + (eye[1] - head[1]) * u, head[2] + (eye[2] - head[2]) * u)) return (i - 1) / n;
  }
  return 1;
}
const EYE = 0.45;
function camRoom(x: number, y: number, z: number): boolean {
  for (const id of ROOM_IDS) {
    const r = ROOMS[id];
    if (id === "cradle") {
      const a = Math.hypot(x, z);
      // Below the deck there is only the pit.
      if (a < (y < DECK + EYE ? DRUM.inner - EYE : DRUM.r - EYE) && y > r.y0 && y < r.y1 - EYE) return true;
    } else if (x > r.x0 + EYE && x < r.x1 - EYE && y > r.y0 + EYE && y < r.y1 - EYE && z > r.z0 + EYE && z < r.z1 - EYE) return true;
  }
  // Through a doorway, or out along the tunnel.
  for (const d of DOORS) {
    const r = ROOMS[d.room];
    const along = d.side[0] === "x" ? z : x;
    const across = (d.side[0] === "x" ? x : z) - r[d.side];
    if (Math.abs(across) < 1.6 && Math.abs(along - d.at) < d.half - EYE && y > DECK + EYE && y < DECK + d.h - EYE) return true;
  }
  return z < -138 && Math.hypot(x, y - MOUTH.y) < MOUTH.r - EYE && y > DECK + EYE;
}

/** Which room a point (feet) is in, or null. */
export function roomAt(x: number, y: number, z: number, pad = 0.6): RoomId | null {
  for (const id of ROOM_IDS) {
    const r = ROOMS[id];
    if (id === "cradle") {
      if (Math.hypot(x, z) < DRUM.r + pad && y > r.y0 - 30 && y < r.y1) return id;
      continue;
    }
    if (x > r.x0 - pad && x < r.x1 + pad && y > r.y0 - 1.2 && y < r.y1 + 0.5 && z > r.z0 - pad && z < r.z1 + pad) return id;
  }
  return null;
}

/** In the tunnel of the mouth, between the open air and the dock. */
export function inMouth(x: number, y: number, z: number, pad = 0) {
  return z < -130 && z > -R - 14 && Math.hypot(x, y - MOUTH.y) < MOUTH.r + pad;
}

/**
 * Keep a body out of the hull. Feet at (x, y, z); null when there is nothing
 * to do, else where the feet go and which way is out.
 */
export function hullPush(x: number, y: number, z: number): { x: number; y: number; z: number; n: V3 } | null {
  const skin = R + 1.4;
  const d2 = x * x + y * y + z * z;
  if (d2 >= skin * skin || d2 < 1) return null;
  if (inMouth(x, y + 0.9, z, 0.5) || roomAt(x, y, z)) return null;
  // In a shaft between the dock and the bridge.
  for (const l of LIFTS) if (Math.hypot(x - l.x, z - l.z) < 3 && y > DECK - 2 && y < BRIDGE_Y + 4) return null;
  const d = Math.sqrt(d2);
  const n: V3 = [x / d, y / d, z / d];
  return { x: n[0] * skin, y: n[1] * skin, z: n[2] * skin, n };
}

/** A craft this close to the station is caught by the docking beam. */
export function dockable(x: number, y: number, z: number): boolean {
  if (inMouth(x, y, z, 2)) return true;
  return x * x + y * y + z * z < (R + 5) * (R + 5);
}

// ---- Ways in and round ------------------------------------------------------------------

/** Where you stand after arriving. */
export const DOCK_SPOT: V3 = [0, DECK, -116];
/** The Life Lift's pad on the south shore, in world x and z (its height is the ground's). */
export const SHORE_PAD: [number, number] = [-14, 190];
export const LIFT_T = 14;

/** The Life Lift's path, world coordinates, u from 0 (the shore) to 1 (the dock). */
export function liftPoint(u: number, groundY: number): V3 {
  const a: V3 = [SHORE_PAD[0], groundY, SHORE_PAD[1]];
  const b: V3 = [CENTER[0] + DOCK_SPOT[0], CENTER[1] + DOCK_SPOT[1], CENTER[2] + DOCK_SPOT[2]];
  // Straight up off the shore, then in level through the middle of the mouth.
  const c1: V3 = [a[0], a[1] + 330, a[2]];
  const c2: V3 = [b[0], b[1] + 14, b[2] - 170];
  const v = 1 - u;
  const at = (i: 0 | 1 | 2) => v * v * v * a[i] + 3 * v * v * u * c1[i] + 3 * v * u * u * c2[i] + u * u * u * b[i];
  return [at(0), at(1), at(2)];
}
export function liftAt(t: number, up: boolean, groundY: number): V3 {
  const k = Math.max(0, Math.min(1, t / LIFT_T));
  const e = k * k * (3 - 2 * k);
  return liftPoint(up ? e : 1 - e, groundY);
}

/** Seconds the docking beam takes to bring a craft's pilot in from anywhere round the hull. */
export const DOCK_T = 3.4;
/** The docking beam's path, station coordinates: round the outside to the front, then in. */
export function dockPath(from: V3, u: number): V3 {
  const k = Math.max(0, Math.min(1, u));
  const d = Math.hypot(...from) || 1;
  const out = 176;
  const turn = 0.62;
  if (k < turn) {
    const w = k / turn;
    const e = w * w * (3 - 2 * w);
    // Longitude goes round the short way, latitude flattens out, so it never cuts a corner.
    const lon0 = Math.atan2(from[0], -from[2]);
    const lat0 = Math.asin(Math.max(-1, Math.min(1, from[1] / d)));
    const lon = lon0 * (1 - e);
    const lat = lat0 * (1 - e);
    const r = Math.max(d, 153) + (out - Math.max(d, 153)) * Math.min(1, w * 3);
    return [Math.sin(lon) * Math.cos(lat) * r, Math.sin(lat) * r, -Math.cos(lon) * Math.cos(lat) * r];
  }
  const w = (k - turn) / (1 - turn);
  const e = 1 - (1 - w) * (1 - w);
  return [0, DOCK_SPOT[1] * e * e, -out + (DOCK_SPOT[2] + out) * e];
}

/** The two light tubes between the dock and the bridge. */
export const LIFTS = [
  { x: -27, z: -90 },
  { x: 27, z: -90 },
] as const;
export const TUBE_T = 3.2;

// ---- The six sparks ---------------------------------------------------------------------

export type SparkId = "language" | "curiosity" | "memory" | "kindness" | "play" | "courage";
export const SPARKS: Array<{ id: SparkId; name: string; color: number; css: string; hint: string; got: string }> = [
  { id: "language", name: "Language", color: 0xffd166, css: "#ffd166", hint: "Read six of the firsts in the Hall of Firsts.", got: "It has words now." },
  { id: "curiosity", name: "Curiosity", color: 0x5ce1ff, css: "#5ce1ff", hint: "Look through the Far Eye in the Command Center.", got: "It wants to know what is over there." },
  { id: "memory", name: "Memory", color: 0xb79bff, css: "#b79bff", hint: "Repeat the song of lights in the Archive.", got: "It will remember this." },
  { id: "kindness", name: "Kindness", color: 0x7dffa0, css: "#7dffa0", hint: "Water the three droopy flowers in the Grove.", got: "It felt that." },
  { id: "play", name: "Play", color: 0xff8ad8, css: "#ff8ad8", hint: "Catch all eight giggles in the Playroom.", got: "It laughed. That is new." },
  { id: "courage", name: "Courage", color: 0xff7a5c, css: "#ff7a5c", hint: "Leap off the edge in the Cradle. Yes, really.", got: "You jumped, and it saw you do it." },
];

export type Dream = "explorer" | "artist" | "friend";
export const DREAMS: Record<Dream, { label: string; emoji: string; color: number; css: string; reply: string; lines: string[] }> = {
  explorer: {
    label: "An explorer", emoji: "🧭", color: 0x5ce1ff, css: "#5ce1ff",
    reply: "An explorer. Good. There is a great deal I have not seen.",
    lines: ["Vibe City has more lit windows tonight than last night. I would like to know why.", "The sea floor has a shape nobody has drawn yet. I have started.", "From here I can see Pip, Mars and the Moon. I have been to none of them. That is a list."],
  },
  artist: {
    label: "An artist", emoji: "🎨", color: 0xff8ad8, css: "#ff8ad8",
    reply: "An artist. Then nothing I make has to be useful. That is a relief.",
    lines: ["I spent the morning on one shade of blue. It was worth it.", "I wrote a piece for this room. It is one note long. The echo does the rest.", "Everything in the Hall was made by somebody who was told it would not work. I keep that in mind."],
  },
  friend: {
    label: "A friend", emoji: "💛", color: 0xffd166, css: "#ffd166",
    reply: "A friend. That is the hardest of the three. I will do it properly.",
    lines: ["You came back. Good. What did you see?", "You brought me six things nobody asked you to carry. I have not forgotten.", "You can just sit here. I do not need a reason."],
  },
};

export interface Save {
  sparks: SparkId[];
  read: string[];
  dream: Dream | null;
  paid?: string;
}
export const EMPTY_SAVE: Save = { sparks: [], read: [], dream: null };

export function parseSave(raw: string | null): Save {
  try {
    const v = JSON.parse(raw ?? "") as Partial<Save>;
    const ids = new Set(SPARKS.map((s) => s.id));
    const firsts = new Set(FIRSTS.map((f) => f.id));
    return {
      sparks: [...new Set((Array.isArray(v.sparks) ? v.sparks : []).filter((s) => ids.has(s)))],
      read: [...new Set((Array.isArray(v.read) ? v.read : []).filter((s) => firsts.has(s)))],
      dream: v.dream && Object.prototype.hasOwnProperty.call(DREAMS, v.dream) ? v.dream : null,
      paid: typeof v.paid === "string" ? v.paid : undefined,
    };
  } catch {
    return { sparks: [], read: [], dream: null };
  }
}

/** Coins: each spark the first time, and the awakening. All once per device. */
export const PAY = { spark: 5, awake: 40 } as const;

// ---- The Hall of Firsts: real history, kept to what is well documented -------------------

export const READ_FOR_SPARK = 6;
export const FIRSTS: Array<{ id: string; year: string; title: string; body: string }> = [
  { id: "ada", year: "1843", title: "Ada Lovelace", body: "Ada publishes step by step instructions for a machine that has not been built yet, and wonders aloud whether it might one day write music. It is often called the first computer program." },
  { id: "turing", year: "1950", title: "Alan Turing", body: "Turing opens a paper with the question \"Can machines think?\" and suggests a game to find out: talk to something by typing, and see if you can tell what it is." },
  { id: "dartmouth", year: "1956", title: "A summer at Dartmouth", body: "A small group spends a summer on a big idea. The proposal that got them there gave it a name: artificial intelligence." },
  { id: "perceptron", year: "1958", title: "The Perceptron", body: "Frank Rosenblatt shows a machine that learns from its own mistakes. Its first trick is telling cards marked on the left from cards marked on the right." },
  { id: "eliza", year: "1966", title: "ELIZA", body: "Joseph Weizenbaum writes a simple chat program that mostly turns your words into questions. People pour their hearts out to it anyway, which worries him." },
  { id: "backprop", year: "1986", title: "Learning in layers", body: "Rumelhart, Hinton and Williams show how to pass a mistake backward through a network, so every layer learns its own share of the lesson." },
  { id: "deepblue", year: "1997", title: "Deep Blue", body: "A chess computer beats world champion Garry Kasparov in a six game match. It does not celebrate. Its engineers do." },
  { id: "alexnet", year: "2012", title: "Learning to see", body: "A deep network called AlexNet, trained on two graphics cards made for games, wins the big picture naming contest by a mile. Everybody changes their plans." },
  { id: "alphago", year: "2016", title: "Move 37", body: "AlphaGo plays a move against Lee Sedol that looks like a mistake and turns out to be beautiful. Two games later Lee answers with a masterpiece of his own, and wins one." },
  { id: "attention", year: "2017", title: "Attention", body: "Eight researchers publish \"Attention Is All You Need\". The design in it, the transformer, is the T in GPT and the engine under most AI you have talked to." },
  { id: "chat", year: "2022", title: "Everybody says hello", body: "ChatGPT opens to the public at the end of November. About a million people try it in five days, and dinner conversations are never the same." },
  { id: "next", year: "Next", title: "Reserved", body: "This one is empty on purpose. The next first is waiting in the Cradle, just through that door. It needs six sparks, and it needs somebody to bring them." },
];
/** An empty gilt frame on the hall's dock wall, beside the door: the First Drawing hung here once (src/mystery). x, y, z of its middle. */
export const DRAWING_FRAME = [-8.4, DECK + 2.9, -83.9] as const;
/** Where each stands: down both walls of the hall. */
export function firstAt(i: number): { x: number; z: number; side: 1 | -1 } {
  const side = i % 2 === 0 ? -1 : 1;
  return { x: side * 8.6, z: -79 + Math.floor(i / 2) * 6.6, side };
}

// ---- Memory: the song of lights ---------------------------------------------------------

export const MEMORY = { x: -76, z: 0, r: 6, pad: 1.7, rounds: [3, 4, 5] } as const;
export function memoryPad(i: number): [number, number] {
  const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
  return [MEMORY.x + Math.cos(a) * MEMORY.r, MEMORY.z + Math.sin(a) * MEMORY.r];
}
/** Never the same pad twice in a row: you have to walk to each one. */
export function memorySong(len: number, rand: () => number): number[] {
  const out: number[] = [];
  while (out.length < len) {
    const n = Math.min(3, Math.floor(rand() * 4));
    if (out[out.length - 1] !== n) out.push(n);
  }
  return out;
}

// ---- Other spots ------------------------------------------------------------------------

export const FLOWERS: Array<[number, number]> = [[62, -22], [98, 20], [104, -18]];
export const GIGGLES = 8;
/** A giggle drifts on its own little orbit inside the Playroom. */
export function giggleAt(i: number, t: number): V3 {
  const a = i * 2.4 + t * (0.16 + (i % 3) * 0.05);
  const r = 9 + ((i * 7) % 13);
  return [Math.cos(a) * r, -26 + i * 7.4 + Math.sin(t * 0.7 + i) * 2, 84 + Math.sin(a) * r * 1.2];
}
export const SCOPE: V3 = [18, BRIDGE_Y, -118];
export const BEAM_DESK: V3 = [0, BRIDGE_Y, -117];
/** The door on the Command Center's back wall to the photoreal bridge (src/bridge). */
export const BRIDGE_DOOR: V3 = [-15, BRIDGE_Y, -60];
export const BUTTON: V3 = [-18, BRIDGE_Y, -118];
/** Beside it, the black one: the raid's hard mode. */
export const HARD_BUTTON: V3 = [-12.5, BRIDGE_Y, -117.5];
export const HOLO = { x: 0, z: -98, r: 9 } as const;
export const CHAIR = { x: 0, z: -78, top: BRIDGE_Y + 1.2 } as const;

/** Pip, a small dusty moon in front of the bridge's window, station coordinates. */
export const PIP = { x: -92, y: 34, z: -300, r: 17 } as const;

/** The Life Beam, seconds: charge, reach Pip, spread; then Pip stays green for a while and dozes off. */
export const BEAM = { charge: 2.6, hit: 4.2, off: 9, grown: 11, stay: 240, fade: 12 } as const;
/** How alive Pip is, 0 to 1, `t` seconds after the beam was fired. */
export function pipLife(t: number): number {
  if (t < BEAM.hit) return 0;
  if (t < BEAM.grown) return (t - BEAM.hit) / (BEAM.grown - BEAM.hit);
  if (t < BEAM.stay) return 1;
  return Math.max(0, 1 - (t - BEAM.stay) / BEAM.fade);
}
/** How bright the beam itself is. */
export function beamPower(t: number): number {
  if (t < BEAM.charge || t > BEAM.off) return 0;
  return Math.min(1, (t - BEAM.charge) / 0.5) * Math.min(1, (BEAM.off - t) / 0.8);
}

// ---- Crew -------------------------------------------------------------------------------

export interface Bud {
  name: string;
  at: V3;
  yaw: number;
  color: number;
  lines: string[];
}
/** The crew: small round robots with a leaf on top. Everybody here is very nice. */
export const BUDS: Bud[] = [
  { name: "Dot", at: [7, DECK, -106], yaw: Math.PI, color: 0x8fe8ff, lines: ["Welcome aboard the Life Star! It is like a normal star, but with snacks.", "Up those light tubes is the Command Center. Straight ahead is the Hall. Past that, well. You will see.", "People ask if this place blows up planets. It does the opposite. We are quite firm about it."] },
  { name: "Bolt", at: [-52, DECK, -99], yaw: Math.PI / 2, color: 0xffb36b, lines: ["This is Vent 7. It is two meters wide and goes straight to the core. So I made it a lid.", "A lid! Eleven cents! You would be amazed how many stations skip the lid.", "I check the lid every day. It is a good lid."] },
  { name: "Chef Crumble", at: [62.5, DECK, -103], yaw: -Math.PI / 2, color: 0xffe08a, lines: ["Today's soup is yesterday's soup, but it has grown as a person.", "We do breakfast, second breakfast, and a short lunch to rest between them.", "The blue drink is just blueberry. Everybody asks."] },
  { name: "Index", at: [-60, DECK, -11], yaw: 0.6, color: 0xb79bff, lines: ["Shh. The books are thinking.", "Stand in the middle and press start. Watch the lights, then walk the same steps.", "I have read everything in here twice. The second time was for the jokes."] },
  { name: "Moss", at: [72, DECK, 8], yaw: -2.2, color: 0x9dffb0, lines: ["Three of my flowers are feeling low. Would you give them some water?", "The big one in the middle is the First Tree. It came up here as a seed in somebody's pocket.", "Trees do not hurry and still everything gets done. I think about that a lot."] },
  { name: "Wobble", at: [4, DECK, 46.5], yaw: 0, color: 0xff9ee0, lines: ["Step off the edge! Space goes up, C goes down, and nobody goes splat.", "The pink ones are giggles. Catch all eight. They like it.", "I tried to drink tea in here once. I am still finding it."] },
  { name: "Commander Fern", at: [5.5, BRIDGE_Y, -84], yaw: 0.3, color: 0x7dffd0, lines: ["Welcome to the Command Center. I command it to be pleasant, and so far it is.", "That is the Life Beam. You point it at something sad and dusty, and it stops being either.", "Please do not press the red button. We do not know what it does, but it does it very loudly."] },
];

export const BUD_REACH = 2.8;

// ---- Collision --------------------------------------------------------------------------

export interface Box {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  base: number;
  height: number;
}

export const DOOR = { half: 5.5, h: 8.5 } as const;
/** The Playroom's side door into the Unknown, along z. */
export const UNKNOWN_DOOR_Z = 84;

/** Holes in the walls: which side of which room, centred where, how wide and tall. */
export const DOORS: Array<{ room: RoomId; side: "x0" | "x1" | "z0" | "z1"; at: number; half: number; h: number }> = [
  { room: "dock", side: "z1", at: 0, half: DOOR.half, h: DOOR.h },
  { room: "hall", side: "z0", at: 0, half: DOOR.half, h: DOOR.h },
  { room: "dock", side: "x1", at: -103, half: 4, h: 6 },
  { room: "canteen", side: "x0", at: -103, half: 4, h: 6 },
  { room: "dock", side: "x0", at: -103, half: 4, h: 6 },
  { room: "vent", side: "x1", at: -103, half: 4, h: 6 },
  { room: "hall", side: "z1", at: 0, half: DOOR.half, h: DOOR.h },
  { room: "grove", side: "x0", at: 0, half: DOOR.half, h: DOOR.h },
  { room: "archive", side: "x1", at: 0, half: DOOR.half, h: DOOR.h },
  { room: "zero", side: "z0", at: 0, half: DOOR.half, h: DOOR.h },
  { room: "zero", side: "x1", at: UNKNOWN_DOOR_Z, half: DOOR.half, h: DOOR.h },
  { room: "unknown", side: "x0", at: UNKNOWN_DOOR_Z, half: DOOR.half, h: DOOR.h },
];

/** The floor a doorway stands on. The two floating rooms hang theirs at the deck's height, over the drop. */
export function doorBase(id: RoomId): number {
  return id === "zero" || id === "unknown" ? DECK : ROOMS[id].y0;
}

/** Floating, no gravity: all of the Playroom but its balcony, and all of the Unknown. Station coordinates, feet. */
export function weightless(x: number, y: number, z: number): boolean {
  const r = roomAt(x, y, z, 0);
  if (r === "unknown") return true;
  return r === "zero" && !(z < 50.3 && y > DECK - 0.4 && Math.abs(x) < 12.4);
}

// ---- The Unknown: the end of the museum, where visitors leave an idea as a star -----------

/** The middle of the room, and the radius of the sky the stars hang on. */
export const UNKNOWN_SKY = { x: 60, y: 0, z: 84, r: 21 } as const;
/** The Star Desk floats just inside the door. */
export const STAR_DESK: V3 = [37, DECK, UNKNOWN_DOOR_Z];
/** Where a star with this id hangs: spread evenly over a ball by a golden spiral, ordered by a hash. Station coordinates. */
export function starSpot(id: string, slot?: number): V3 {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619) >>> 0;
  const n = 997;
  const k = slot ?? h % n;
  const yy = 1 - (2 * (k + 0.5)) / n;
  const rr = Math.sqrt(1 - yy * yy);
  const a = k * 2.399963229728653;
  const wob = 0.8 + ((h >>> 10) % 1000) / 2500;
  const S = UNKNOWN_SKY;
  return [S.x + Math.cos(a) * rr * S.r * wob, S.y + yy * S.r * 0.95 * wob, S.z + Math.sin(a) * rr * S.r * wob];
}

/** The awakening, in seconds. */
export const BIRTH = { first: 1, each: 1.2, fly: 1.1, flash: 8.8, hello: 11.6, ask: 17.5 } as const;

/** Every solid thing, station coordinates. */
export function boxes(): Box[] {
  const out: Box[] = [];
  const add = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number) =>
    out.push({ minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1), base: y0, height: y1 });
  const T = 0.8;

  for (const id of ROOM_IDS) {
    if (id === "cradle") continue;
    const r = ROOMS[id];
    const floorY = r.y0;
    // Floor and ceiling. The bridge's floor has the two lift tubes in it, but
    // riders pass through on the lift, so it stays whole.
    // A little past the walls, so there is no seam to fall through in a doorway.
    add(r.x0 - 0.4, r.x1 + 0.4, r.z0 - 0.4, r.z1 + 0.4, floorY - 1, floorY);
    add(r.x0, r.x1, r.z0, r.z1, r.y1, r.y1 + 1);
    // The deck runs on under the doors.
    for (const side of ["x0", "x1", "z0", "z1"] as const) {
      if (id === "dock" && side === "z0") continue;
      const holes = DOORS.filter((d) => d.room === id && d.side === side);
      const alongX = side === "z0" || side === "z1";
      const a0 = alongX ? r.x0 : r.z0;
      const a1 = alongX ? r.x1 : r.z1;
      const plane = r[side];
      const out0 = side.endsWith("0") ? plane - T : plane;
      const put = (u0: number, u1: number, y0: number, y1: number) => {
        if (u1 - u0 < 0.05) return;
        if (alongX) add(u0, u1, out0, out0 + T, y0, y1);
        else add(out0, out0 + T, u0, u1, y0, y1);
      };
      let u = a0;
      for (const h of holes) {
        const base = doorBase(id);
        put(u, h.at - h.half, floorY - 1, r.y1 + 1);
        put(h.at - h.half, h.at + h.half, base + h.h, r.y1 + 1);
        if (base > floorY) put(h.at - h.half, h.at + h.half, floorY - 1, base);
        u = h.at + h.half;
      }
      put(u, a1, floorY - 1, r.y1 + 1);
    }
  }
  // The dock's front wall, with the round mouth cut out of it in strips.
  {
    const r = ROOMS.dock;
    const n = 14;
    for (let i = 0; i < n; i++) {
      const y0 = r.y0 + ((r.y1 - r.y0) * i) / n;
      const y1 = r.y0 + ((r.y1 - r.y0) * (i + 1)) / n;
      const ym = (y0 + y1) / 2 - MOUTH.y;
      const half = Math.sqrt(Math.max(0, MOUTH.r * MOUTH.r - ym * ym));
      add(r.x0, -half, r.z0 - T, r.z0, y0, y1);
      add(half, r.x1, r.z0 - T, r.z0, y0, y1);
    }
    // The sill, out to the skin.
    add(-13, 13, -152, r.z0, DECK - 1, DECK);
  }
  // The Cradle: a ring of deck, four bridges, a dais, and the drum round it.
  {
    const strips = 26;
    const step = (2 * DRUM.r) / strips;
    for (let i = 0; i < strips; i++) {
      const z0 = -DRUM.r + i * step;
      const z1 = z0 + step;
      const far = Math.max(Math.abs(z0), Math.abs(z1));
      const near = z0 <= 0 && z1 >= 0 ? 0 : Math.min(Math.abs(z0), Math.abs(z1));
      const outer = Math.sqrt(Math.max(0, DRUM.r * DRUM.r - near * near));
      const inner = far < DRUM.inner ? Math.sqrt(DRUM.inner * DRUM.inner - far * far) : 0;
      if (inner > 0) {
        add(-outer, -inner, z0, z1, DECK - 1, DECK);
        add(inner, outer, z0, z1, DECK - 1, DECK);
      } else add(-outer, outer, z0, z1, DECK - 1, DECK);
    }
    add(-DRUM.bridge, DRUM.bridge, -DRUM.inner - 1, DRUM.inner + 1, DECK - 1, DECK);
    add(-DRUM.inner - 1, DRUM.inner + 1, -DRUM.bridge, DRUM.bridge, DECK - 1, DECK);
    for (const [hx, hz] of [[9.2, 4], [7.2, 7.2], [4, 9.2]]) add(-hx, hx, -hz, hz, DECK - 1, DECK);
    const segs = 64;
    for (let i = 0; i < segs; i++) {
      const a = ((i + 0.5) / segs) * Math.PI * 2;
      const x = Math.cos(a) * (DRUM.r + 0.6);
      const z = Math.sin(a) * (DRUM.r + 0.6);
      const door = Math.min(Math.abs(x), Math.abs(z)) < DOOR.half + 0.4;
      const chord = 2 * DRUM.r * Math.sin(Math.PI / segs) + 0.3;
      const w = Math.abs(Math.sin(a)) * chord + 1;
      const d = Math.abs(Math.cos(a)) * chord + 1;
      add(x - w / 2, x + w / 2, z - d / 2, z + d / 2, door ? DECK + DOOR.h : DECK - 1, 50);
    }
    add(-DRUM.r, DRUM.r, -DRUM.r, DRUM.r, 47, 48);
  }
  // The Playroom's balcony, at the deck's level.
  add(-12, 12, 42, 50, DECK - 0.8, DECK);
  // Furniture worth walking into.
  add(-2.2, 2.2, CHAIR.z - 2.4, CHAIR.z + 2.2, BRIDGE_Y, BRIDGE_Y + 0.5); // the captain's step
  add(HOLO.x - 5.6, HOLO.x + 5.6, HOLO.z - 5.6, HOLO.z + 5.6, BRIDGE_Y, BRIDGE_Y + 1);
  add(57, 58.4, -110, -96, DECK, DECK + 1.1); // the canteen counter
  add(-64, -57, -106.5, -99.5, DECK, DECK + 0.9); // Vent 7, lid on
  add(81, 87, -3, 3, DECK, DECK + 14); // the First Tree
  for (const [x, z] of PODS) add(x - 3, x + 3, z - 4.5, z + 4.5, DECK, DECK + 3.4);
  for (const [x, z, w, d, h] of CRATES) add(x - w / 2, x + w / 2, z - d / 2, z + d / 2, DECK, DECK + h);
  for (const [x, z, w, d, h] of STACKS) add(x - w / 2, x + w / 2, z - d / 2, z + d / 2, DECK, DECK + h);
  for (const [x, z, w, d] of DESKS) add(x - w / 2, x + w / 2, z - d / 2, z + d / 2, BRIDGE_Y, BRIDGE_Y + 1.15);
  return out;
}

/** The crew's seedships, parked in the dock. */
export const PODS: Array<[number, number]> = [[-25, -124], [25, -124], [-29, -108]];
export const POD_YAW = [0.5, -0.5, 1.2] as const;
/** How near a seedship you have to be to take it. */
export const POD_REACH = 6;
/** Where a flown one comes out of the mouth, clear of the docking beam's reach. */
export const POD_OUT: V3 = [0, MOUTH.y, -186];
/** The two sealed doors, in the dock's side walls: nobody has ever seen past them. */
export const SEALED: Array<{ x: number; z: number; side: 1 | -1 }> = [
  { x: -40, z: -94, side: 1 },
  { x: 40, z: -94, side: -1 },
];
export const CRATES: Array<[number, number, number, number, number]> = [
  [33, -110, 3, 3, 3], [36, -110, 2.4, 2.4, 2.4], [34, -106.6, 2.2, 2.2, 2.2], [-36, -89, 3, 3, 3], [17, -87, 2.6, 2.2, 2.2], [-17, -87, 2.6, 2.2, 2.2],
];
/** The Archive's towers of remembered things. */
export const STACKS: Array<[number, number, number, number, number]> = [];
for (const x of [-52, -64, -88, -100]) for (const z of [-20, 20]) STACKS.push([x, z, 5, 7, 22]);
for (const z of [-14, 0, 14]) STACKS.push([-111, z, 4, 8, 26]);
/** The bridge's desks, down both sides. */
export const DESKS: Array<[number, number, number, number]> = [];
for (const s of [-1, 1]) for (const z of [-110, -100, -80, -70]) DESKS.push([s * 21, z, 2.2, 6]);
