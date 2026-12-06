/**
 * The people of Dude Heaven, for the city's folk runner (src/city/folk).
 *
 * Press T to talk. Their personalities for typed chat live in folk-chat's
 * people list (`supabase/functions/folk-chat/people.ts`, capped per day like
 * everybody else); the lines here are what they say first and whenever that
 * is out of reach. Regulars, not mascots: they work here and like it.
 */
import type { FolkDef } from "@/city/folk/cast";
import { BAR, BARBER_CHAIRS, C, DESK, ORDER, VR, floorByKey } from "./layout";

const N = Math.PI;
const E = Math.PI / 2;
const Wd = -Math.PI / 2;
const at = (lx: number, lz: number): [number, number] => [C.x + lx, C.z + lz];
const Y = (k: Parameters<typeof floorByKey>[0]) => floorByKey(k).y;

export const HUB_FOLK: FolkDef[] = [
  {
    id: "dh-nova",
    name: "Nova",
    char: "Suit_Female",
    role: "Front desk, Dude Heaven",
    y: Y("lobby"),
    speed: 0.8,
    face: N,
    kind: "local",
    lines: [
      "Welcome to Dude Heaven! Elevator's straight back. Bar's on two, gym's on three, games on four, courts on the roof.",
      "The directory by the door can send you to any floor.",
      "Barber shop and the VR lab are right behind me. Walk-ins welcome at both.",
      "Everything here is on the house. Just be cool to each other.",
    ],
    routine: [
      { to: at(DESK.x, DESK.z + 1.1), wait: 22, emote: "🛎️" },
      { to: at(DESK.x - 1.6, DESK.z + 1.1), wait: 9, emote: "📋" },
    ],
  },
  {
    id: "dh-marcus",
    name: "Marcus",
    char: "Casual_Bald",
    role: "Head barber, Fade Street Barbers",
    y: Y("lobby"),
    speed: 0.7,
    face: Wd,
    kind: "local",
    lines: [
      "Grab a chair. Press E and tell me what you're thinking.",
      "Twenty years cutting hair. The best part is still the talking.",
      "You want a fade? I do the cleanest fade in the city. Ask anybody.",
      "Nobody's in a hurry in here. That's the rule.",
    ],
    routine: [
      { to: at(BARBER_CHAIRS[0].x + 0.9, BARBER_CHAIRS[0].z + 0.8), wait: 18, emote: "✂️" },
      { to: at(BARBER_CHAIRS[1].x + 0.9, BARBER_CHAIRS[1].z + 0.8), wait: 12, emote: "💈" },
    ],
  },
  {
    id: "dh-tony",
    name: "Tony",
    char: "Casual_Male",
    role: "Barber, sports radio in human form",
    y: Y("lobby"),
    speed: 0.8,
    face: Wd,
    kind: "local",
    lines: [
      "You see the Volts last night? A hundred and two. Unreal.",
      "I'll talk your ear off and give you a great cut. Both free.",
      "Sit down, sit down. Marcus is slower but don't tell him I said that.",
      "Hot towel shave. Trust me on this one.",
    ],
    routine: [
      { to: at(BARBER_CHAIRS[2].x + 0.9, BARBER_CHAIRS[2].z - 0.8), wait: 16, emote: "📺" },
      { to: at(-6.2, 10.5), wait: 10, emote: "🗣️" },
    ],
  },
  {
    id: "dh-jade",
    name: "Jade",
    char: "Worker_Female",
    role: "Runs the VR lab",
    y: Y("lobby"),
    speed: 0.8,
    face: N,
    kind: "local",
    lines: [
      "Step on a pod and press E to suit up. The haptic suit buzzes when you grab an orb.",
      "Gold orbs are five points. The red drones take three off. Keep moving.",
      "Sixty seconds a run. Best score this week is somewhere north of fifty.",
      "If your phone buzzes in there, that's the suit. That's the fun part.",
    ],
    routine: [
      { to: at(VR.x0 + 1.4, VR.z0 + 1.4), wait: 18, emote: "🥽" },
      { to: at(8.1, 7.5), wait: 10, emote: "⚡" },
    ],
  },
  {
    id: "dh-sal",
    name: "Sal",
    char: "Suit_Male",
    role: "Bartender, The Bar on two",
    y: Y("club"),
    speed: 0.7,
    face: E,
    kind: "local",
    lines: [
      "What'll it be? Root beer float, Neon Lemonade, the Halo. Press E at the taps.",
      "Everything's soft at this bar. The music's the only thing that's strong.",
      "The Night Shift goes on in a bit. Best seats are the stools, honestly.",
      "Fifteen years behind a bar. Nicest crowd I've ever had.",
    ],
    routine: [
      { to: at(BAR.x - BAR.depth - 0.7, ORDER.z), wait: 20, emote: "🥤" },
      { to: at(BAR.x - BAR.depth - 0.7, ORDER.z - 4), wait: 9, emote: "🧊" },
      { to: at(BAR.x - BAR.depth - 0.7, ORDER.z + 3), wait: 9, emote: "🍋" },
    ],
  },
  {
    id: "dh-rex",
    name: "Trainer Rex",
    char: "BlueSoldier_Male",
    role: "Personal trainer, Iron Temple",
    y: Y("gym"),
    speed: 0.9,
    face: N,
    kind: "local",
    lines: [
      "Pick a station and press E. Tap when the needle's in the green. Slow on the way down.",
      "A clean set gets you pumped. You'll see it in the mirror.",
      "Treadmill sprint is two hundred metres. Tap, tap, tap. Don't stop.",
      "Rest days are part of the program. So is the bar downstairs.",
    ],
    routine: [
      { to: at(-2, -5), wait: 14, emote: "💪" },
      { to: at(4, -5), wait: 12, emote: "📣" },
      { to: at(7.5, 0.5), wait: 10, emote: "⏱️" },
    ],
  },
  {
    id: "dh-dee",
    name: "Dee",
    char: "Casual_Female",
    role: "Regular on the roof court",
    y: Y("roof"),
    speed: 1.0,
    face: E,
    kind: "local",
    lines: [
      "Hit the ball rack for the shootout. Five spots, three balls each, the last one's the money ball.",
      "Want a real game? The scorer's table starts a full three on three.",
      "Best view in the city up here. Shoot at night, the lanterns come on.",
      "Hold to wind up, let go in the green. Swish.",
    ],
    routine: [
      { to: at(2, 2.4), wait: 16, emote: "🏀" },
      { to: at(-6, 2.4), wait: 10, emote: "👟" },
    ],
  },
];
