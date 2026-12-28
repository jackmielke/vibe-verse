/**
 * The people of The World, for the city's folk runner (src/city/folk).
 *
 * Crew and residents. The lines are theirs whenever typed chat is out of
 * reach; they have no folk-chat persona yet, so these are what they say.
 * Rich, but never mean: the joke is how seriously they take small things.
 */
import type { FolkDef } from "@/city/folk/cast";
import { BRIDGE, JETTY, LOUNGE, MAIN, PLATFORM, POOL, SUN, TERRACES, wx, wz } from "./layout";

const E = Math.PI / 2;
const W = -Math.PI / 2;
const grill = TERRACES[1];

export const WORLD_FOLK: FolkDef[] = [
  {
    id: "tw-pemberton",
    name: "Pemberton",
    char: "OldClassy_Male",
    role: "Chief Concierge of The World",
    y: PLATFORM.top,
    speed: 0.7,
    face: W,
    kind: "local",
    lines: [
      "Welcome aboard The World. Mind the step; it is the only thing on this ship that is not level.",
      "The Grand Stair takes you to the promenade. The terraces climb to the sun deck from there.",
      "Residents only beyond this point, officially. Unofficially, you look like you belong.",
      "If you need anything at all, simply say my name. I am usually already behind you.",
      "Thirty-two years at sea. I have never once been seasick, and I have never once been surprised.",
    ],
    routine: [
      { to: [wx(PLATFORM.x0 + 3), wz(4.5)], wait: 16, emote: "🎩" },
      { to: [wx(PLATFORM.x0 + 4.5), wz(-4.5)], wait: 10, emote: "🛥️" },
    ],
  },
  {
    id: "tw-hollis",
    name: "Hollis",
    char: "Suit_Male",
    role: "Doorman at World Landing",
    y: JETTY.top,
    speed: 0.8,
    face: E,
    kind: "local",
    lines: [
      "Good evening. The tender runs whenever you ask it to. That is rather the point of it.",
      "Press E at the end of the carpet and Pemberton's launch will take you out to her.",
      "She is 210 metres long and she has never once been on time. She does not need to be.",
      "The red carpet is vacuumed eleven times a day. I counted once. Then I stopped counting.",
    ],
    routine: [
      { to: [JETTY.x + 1.9, JETTY.z1 - 10], wait: 14, emote: "🎟️" },
      { to: [JETTY.x + 1.9, JETTY.z1 - 18], wait: 8, emote: "👋" },
    ],
  },
  {
    id: "tw-marrow",
    name: "Captain Isolde Marrow",
    char: "Suit_Female",
    role: "Master of The World",
    y: SUN,
    speed: 0.6,
    face: E,
    kind: "local",
    lines: [
      "Welcome to the bridge. Touch nothing except the horn, and only if I nod.",
      "The residents vote on where we go. I vote on how we get there. I always win my vote.",
      "The Bureau sent us Form 88-W, Notice of Excessive Vessel. I had it framed. It is in the heads.",
      "We have called at every sea in the Vibe Verse. Vibe City is the only port that is different every time we look at it.",
      "Next season is sealed until the vote. I can tell you it is wet.",
    ],
    routine: [
      { to: [wx(BRIDGE.x1 - 3.4), wz(-2.2)], wait: 20, emote: "🧭" },
      { to: [wx(BRIDGE.x0 + 4), wz(3)], wait: 10, emote: "📯" },
    ],
  },
  {
    id: "tw-aurelie",
    name: "Chef Aurélie",
    char: "Chef_Female",
    role: "Executive Chef, The Terrace Grill",
    y: grill.top,
    speed: 0.8,
    face: W,
    kind: "local",
    lines: [
      "Tonight: line-caught Vibe Bay halibut, a beurre blanc, and a lemon tart you will think about for a week.",
      "Every herb on this ship grows on the Garden Terrace, one deck up. I talk to them. They listen.",
      "A resident asked for a hot dog last night. I made him the finest hot dog ever served at sea.",
      "Rosa on the plaza sells hot dogs too. Hers are better. Do not tell anyone I said that.",
    ],
    routine: [
      { to: [wx(grill.x0 + 2), wz(-6)], wait: 15, emote: "🍳" },
      { to: [wx(grill.x0 + 3.5), wz(-9.5)], wait: 9, emote: "🌿" },
    ],
  },
  {
    id: "tw-reginald",
    name: "Sir Reginald Pump-Worthington III",
    char: "magnate",
    role: "Resident, Suite 1101",
    y: SUN,
    speed: 0.55,
    face: W,
    kind: "local",
    lines: [
      "I own a suite, a share of the helicopter, and one-sixteenth of the piano. The good sixteenth.",
      "I voted for Vibe City. I was outvoted. Then Biscuit voted. Biscuit is never outvoted.",
      "The pool is 28 degrees. I asked for 28.5. They gave me a towel instead. It was a very good towel.",
      "Do you know the funny thing about owning a ship that goes everywhere? You still forget your sunglasses.",
    ],
    routine: [
      { to: [wx(POOL.x1 + 1.5), wz(-6)], wait: 22, emote: "🕶️" },
      { to: [wx(POOL.x1 + 8), wz(-3)], wait: 10, emote: "🥤" },
    ],
  },
  {
    id: "tw-biscuit",
    name: "Biscuit",
    char: "Pug",
    role: "Resident, casting vote",
    y: SUN,
    speed: 0.9,
    kind: "local",
    lines: [
      "Snort.",
      "Biscuit sits on your foot. This is, apparently, a great honour.",
      "Biscuit looks at the pool, then at you, then at the pool.",
      "Biscuit cast the deciding vote to winter in Vibe City. Biscuit would like a treat for this.",
    ],
    routine: [
      { to: [wx(POOL.x1 + 2.5), wz(-4.5)], wait: 9, emote: "🐾" },
      { to: [wx(POOL.x1 + 6), wz(-1)], wait: 6, emote: "🦴" },
      { to: [wx(POOL.x1 + 3), wz(2)], wait: 7, emote: "💤" },
    ],
  },
  {
    id: "tw-opaline",
    name: "Madame Opaline Vauclair",
    char: "gilt",
    role: "Resident, founder of the Founders' Circle",
    y: SUN,
    speed: 0.5,
    face: E,
    kind: "local",
    lines: [
      "My dear. Yes, I am made entirely of gold. One does what one can.",
      "We founded the Circle because land is so dreadfully still. The sea is never the same twice.",
      "The piano plays itself when nobody is looking. I am always looking. It has never once played for me.",
      "There are 165 of us and we have agreed on exactly two things: the motto, and the dog.",
    ],
    routine: [
      { to: [wx(LOUNGE.x + 9.6), wz(1.6)], wait: 24, emote: "🥂" },
      { to: [wx(LOUNGE.x + 9.2), wz(7.4)], wait: 12, emote: "🎹" },
    ],
  },
  {
    id: "tw-marisol",
    name: "Marisol",
    char: "Worker_Female",
    role: "Deck Officer and helicopter marshal",
    y: MAIN,
    speed: 1.0,
    face: E,
    kind: "local",
    lines: [
      "The helicopter's fuelled and the pilot's off today. Press E on the pad and she's yours. Bring her back in one piece.",
      "From up there you can see the whole of Vibe City, the Wilds and the Life Star. Wave at the Burj.",
      "I keep this deck so clean the gulls check their reflections in it.",
      "Two crew for every resident. I am the one who actually knows where the life jackets are.",
    ],
    routine: [
      { to: [wx(76), wz(-8)], wait: 14, emote: "🚁" },
      { to: [wx(76), wz(7)], wait: 10, emote: "🧹" },
    ],
  },
];
