/**
 * The ten people who live in Vibe City's streets.
 *
 * Each has a body from the roster, a place they hang out, and a routine: a
 * loop of spots to walk (or jog) to and how long to linger at each. Walk up
 * to one and press T (or tap Talk) and they will chat, through a small AI in
 * `supabase/functions/folk-chat`, which holds their personalities. The lines
 * here are what they say when that is out of reach, so talking always works.
 *
 * Coordinates are world metres. The plaza is the block at the origin; the
 * streets run down x and z = ±20, ±60, ±100, ±140; a sidewalk is about 12.8 m
 * from a block's centre. Keep routes on sidewalks, the plaza or the beach.
 */
export interface FolkStep {
  to: [number, number];
  /** Seconds to linger on arrival. */
  wait?: number;
  /** Emoji to pop while lingering. */
  emote?: string;
}

export interface FolkDef {
  id: string;
  name: string;
  /** Roster character id, see src/lib/characters.ts. */
  char: string;
  /** One line under the name in the chat panel. */
  role: string;
  /** Height of the ground they walk on. */
  y: number;
  /** m/s. */
  speed: number;
  /** Lines when the AI is unreachable, picked in order then at random. */
  lines: string[];
  routine: FolkStep[];
  /** Built in code instead of a roster body (see `bodies.ts`). */
  body?: "sage" | "droid" | "cloud" | "model";
  /** For `body: "model"`: the .glb (rigged, with an idle clip) and how tall to make it. */
  model?: { url: string; height: number };
  /** Which way they face while nobody is talking to them (radians, 0 is +z). */
  face?: number;
  /** A voice character who also answers typed words through folk-chat. */
  typedChat?: boolean;
  /** Height of the name tag; roster bodies are about 1.8 m tall. */
  tagY?: number;
  /**
   * Talks out loud: an ElevenLabs Conversational AI agent with client tools
   * (see `voiceCall.ts`). Swap the agent's voice in the ElevenLabs dashboard,
   * not here; the id stays the same.
   */
  voice?: { agentId: string };
  /** Body scale; 1 is roster size. */
  scale?: number;
  /** A hidden parody character (counts toward the collection) or a street local. */
  kind?: "lookalike" | "local";
}

import { LOCAL_FOLK, LOOKALIKE_FOLK } from "./more";
import { SCIENCE_FOLK } from "@/city/physics/folk";
import { CHINATOWN_FOLK } from "@/city/chinatown/folk";
import { HUB_FOLK } from "@/city/hub/folk";
import { BLUEPRINT_FOLK } from "@/city/blueprint/folk";
import { WORLD_FOLK } from "@/city/cruise/folk";

const S = 0.15; // sidewalk and plaza top

/** Corners of a block's sidewalk loop, clockwise from the north-west. */
const loop = (cx: number, cz: number, inset = 12.8): FolkStep[] => [
  { to: [cx - inset, cz - inset] },
  { to: [cx + inset, cz - inset] },
  { to: [cx + inset, cz + inset] },
  { to: [cx - inset, cz + inset] },
];

const CORE: FolkDef[] = [
  {
    id: "rosa",
    name: "Rosa",
    char: "tabby",
    role: "Runs the hot dog stand on the plaza",
    y: S,
    speed: 1.2,
    lines: [
      "Hot dogs! Best on the plaza, only one on the plaza, so also best.",
      "You look hungry. You look like someone who drives cars into the sea.",
      "My secret is the mustard. And the relish. And I sing to the buns.",
    ],
    routine: [
      // The rink's east side, out of the arrival view.
      { to: [13.3, 12.6], wait: 14, emote: "🌭" },
      { to: [13.3, 9.4], wait: 4 },
      { to: [13.3, 12.6], wait: 18, emote: "🎵" },
    ],
  },
  {
    id: "dex",
    name: "Dex",
    char: "bolt",
    role: "Skater, always mid-lap",
    y: S,
    speed: 3.4,
    lines: [
      "Yo! Three laps of the plaza block before lunch, that's the rule.",
      "Somebody parked a monster truck in my line again.",
      "If you see a rail, tell me. This city needs more rails.",
    ],
    routine: loop(0, 0),
  },
  {
    id: "marisol",
    name: "Marisol",
    char: "sprout",
    role: "Paints the skyline every evening",
    y: S,
    speed: 1.1,
    lines: [
      "Hold still, you're in my painting now.",
      "Come back at sunset. The towers go copper and I run out of orange.",
      "On a rainy night the street is a second sky. I paint that one too.",
    ],
    routine: [
      // The plaza's south edge, easel facing the skyline she paints.
      { to: [4, 13.3], wait: 25, emote: "🎨" },
      { to: [5.8, 13.3], wait: 6 },
      { to: [4, 13.3], wait: 25, emote: "🖌️" },
    ],
  },
  {
    id: "lou",
    name: "Lou",
    char: "elder",
    role: "Feeds the plaza pigeons, knows them all by name",
    y: S,
    speed: 0.8,
    lines: [
      "That one's Gerald. He's the bossy one.",
      "Walk slow round the birds, they spook. Like my nephew.",
      "Forty years on this plaza. Used to be a parking lot, you know.",
    ],
    routine: [
      // The plaza's south edge by the town tree, out of the arrival view.
      { to: [-3.6, 13.1], wait: 20, emote: "🐦" },
      { to: [-2.6, 13.4], wait: 15, emote: "🍞" },
      { to: [-3.8, 12.6], wait: 15 },
    ],
  },
  {
    id: "priya",
    name: "Priya",
    char: "strider",
    role: "Training for the Vibe City marathon",
    y: S,
    speed: 3.8,
    lines: [
      "Can't stop, heart rate zone two!",
      "Lap of the downtown blocks is two kilometres. I checked. Twice.",
      "The Eiffel Tower stairs are leg day.",
    ],
    routine: [
      { to: [-12.8, -52.8] },
      { to: [12.8, -52.8] },
      { to: [12.8, 52.8], wait: 3, emote: "💦" },
      { to: [-12.8, 52.8] },
    ],
  },
  {
    id: "kenji",
    name: "Kenji",
    char: "pixel",
    role: "Plays guitar on the corner for tips",
    y: S,
    speed: 1.2,
    lines: [
      "This next one's for you. It's about a guy whose car fell off a pier.",
      "Tips go in the hat. Vibes also accepted.",
      "I know four chords and all of them are emotional.",
    ],
    routine: [
      { to: [27.2, -27.2], wait: 40, emote: "🎸" },
      { to: [27.2, -20.5], wait: 5 },
      { to: [27.2, -27.2], wait: 40, emote: "🎶" },
    ],
  },
  {
    id: "zara",
    name: "Zara",
    char: "pip",
    role: "A tourist seeing every landmark in one day",
    y: S,
    speed: 1.5,
    lines: [
      "Is this the Empire State or the Space Needle? I've done both and I'm confused.",
      "I came for the Eiffel Tower, stayed for the hot dogs.",
      "Can you take my picture? No? That's fine. I'll ask a pigeon.",
    ],
    routine: [
      { to: [-27.2, -52.8], wait: 10, emote: "📸" },
      { to: [-27.2, -27.2] },
      { to: [27.2, -27.2] },
      { to: [52.8, -27.2], wait: 10, emote: "📸" },
      { to: [52.8, 27.2] },
      { to: [12.8, 52.8], wait: 10, emote: "😍" },
      { to: [-12.8, 12.8] },
    ],
  },
  {
    id: "benny",
    name: "Benny",
    char: "eddie",
    role: "Sells the Vibe Times on the corner",
    y: S,
    speed: 1.0,
    lines: [
      "Extra, extra! Local pilot crashes jetpack into own house!",
      "Paper's free. The gossip costs extra.",
      "Word is there's an island out in the bay nobody's supposed to go to.",
    ],
    routine: [
      { to: [-27.2, 27.2], wait: 22, emote: "📰" },
      { to: [-20.5, 27.2], wait: 6 },
      { to: [-27.2, 27.2], wait: 22, emote: "🗞️" },
    ],
  },
  {
    id: "gus",
    name: "Old Gus",
    char: "barnacle",
    role: "Retired sailor, sits on the beach telling stories",
    y: 0.2,
    speed: 0.7,
    lines: [
      "Seen a lot from this beach, kid. Seen a kart sink with the radio still on.",
      "Out past the marina the water goes deep and cold. Respect it.",
      "Sun goes down right there over the Pacific. Never gets old.",
    ],
    routine: [
      { to: [-190, 36], wait: 45, emote: "⚓" },
      { to: [-186, 30], wait: 8 },
      { to: [-190, 36], wait: 45, emote: "🌊" },
    ],
  },
  {
    id: "juno",
    name: "Juno",
    char: "aurora",
    role: "Astronomer, waits for the aurora",
    y: 0.2,
    speed: 1.0,
    lines: [
      "Switch the sky to Aurora and look north. Trust me.",
      "Those green curtains are oxygen glowing a hundred kilometres up.",
      "Best view's from the beach, away from the neon.",
    ],
    routine: [
      { to: [-188, -18], wait: 30, emote: "🔭" },
      { to: [-192, -8], wait: 20, emote: "✨" },
    ],
  },
  // On the carrier VVS Daybreak, forward of the island, clear of the take-off
  // lane (x 207) and the parked jets (x 217 at z 622 and 706). Deck top 16.
  {
    id: "moss",
    name: "Master Moss",
    char: "",
    body: "sage",
    tagY: 1.35,
    role: "Tiny old sage of the star fighters",
    y: 16,
    speed: 0.45,
    lines: [
      "Hmm. Fly a star fighter, you wish? Feel the Vibe first, you must.",
      "Small I am, yes. Small, the Trident is too. Judge by size, do not.",
      "Crashed one, have you? Four minutes, the crew needs. Patience, young pilot.",
      "Blue sky, calm sea. A good day for barrel rolls, this is.",
      "Bloop, my droid, talks too much. In beeps, yes, but too much.",
    ],
    routine: [
      { to: [219.5, 644], wait: 40, emote: "🍵" },
      { to: [221.5, 648], wait: 10 },
      { to: [219.5, 644], wait: 35, emote: "✨" },
      { to: [216.5, 646], wait: 12, emote: "🌀" },
    ],
  },
  {
    id: "bloop",
    name: "Bloop",
    char: "",
    body: "droid",
    tagY: 1.4,
    role: "BL-00P, Master Moss's droid",
    y: 16,
    speed: 0.9,
    lines: [
      "Bweep boo-dip! (Bloop says hello. Bloop says the Spearhead is the fast one.)",
      "Dwoo-woo-weep? (Bloop asks if you have seen the gold one. It is very rare.)",
      "Brrt. Bip bip. (Bloop has polished every ring on this deck. Twice.)",
      "Whee-oo! (Bloop likes the lasers. Bloop is not allowed to use the lasers.)",
    ],
    routine: [
      { to: [217.5, 641], wait: 6, emote: "🔧" },
      { to: [223, 642], wait: 3 },
      { to: [223, 651], wait: 5, emote: "📡" },
      { to: [213, 651], wait: 4 },
      { to: [213, 641], wait: 3, emote: "🛸" },
    ],
  },
  // Vibe Island's plaza, where everybody arrives (SPAWN is local (0, 7) on
  // the island at x 330, z -30, top 120, facing north). Nimbus floats just
  // ahead and to the right of the spawn, in the first frame you see.
  {
    id: "nimbus",
    name: "Nimbus",
    char: "",
    body: "cloud",
    tagY: 2.35,
    role: "Weather-weaver. Talk out loud! 🎙️",
    y: 120,
    speed: 0.6,
    voice: { agentId: "agent_8301m8t8ekz2eqrshv7tqafmk32w" },
    lines: [
      "Psst! Press Talk out loud and just speak to me. I can change the sky, bring a storm, or send you anywhere.",
      "Say 'make it an aurora' and watch what happens. Out loud works best.",
      "I'm a cloud. I do weather. Also teleports, if you ask nicely.",
      "Want to see the Vibe Angels fly? Talk to me and I'll call them in.",
    ],
    routine: [
      { to: [333.5, -27.5], wait: 26, emote: "☁️" },
      { to: [335, -29], wait: 10 },
      { to: [333.5, -27.5], wait: 24, emote: "⚡" },
      { to: [332, -29], wait: 10, emote: "🌈" },
    ],
  },
];

/** Everybody you can talk to: the core cast, the hidden lookalikes and the locals. */
export const FOLK: FolkDef[] = [...CORE, ...SCIENCE_FOLK, ...LOOKALIKE_FOLK, ...LOCAL_FOLK, ...CHINATOWN_FOLK, ...HUB_FOLK, ...BLUEPRINT_FOLK, ...WORLD_FOLK];
