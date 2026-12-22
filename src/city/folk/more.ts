/**
 * Everybody else in Vibe City you can talk to.
 *
 * LOOKALIKES are hidden: affectionate parody characters tucked into corners,
 * beaches, the park, the bridge and The Rock, each an original who happens to
 * look a lot like somebody famous. Finding them is a collection (see
 * `found.ts`). LOCALS are ordinary people walking the downtown blocks, so most
 * of the pavement talks back.
 *
 * Their personalities live in `supabase/functions/folk-chat/people.ts`; the
 * lines here are what they say when that is out of reach. Every stop was
 * checked against the city's walls with `node scripts/city-folk-probe.mjs`.
 *
 * Coordinates as in `cast.ts`: block centres at multiples of 40, a block's
 * sidewalk corner 12.8 m from its centre, +z is south (the carrier side),
 * -x is the west beach.
 */
import type { FolkDef, FolkStep } from "./cast";

const S = 0.15;
const SAND = 0.2;

/** Sidewalk loop round the block centred at (cx, cz); `rev` walks it anticlockwise. */
const loop = (cx: number, cz: number, rev = false, inset = 12.8): FolkStep[] => {
  const c: FolkStep[] = [
    { to: [cx - inset, cz - inset] },
    { to: [cx + inset, cz - inset] },
    { to: [cx + inset, cz + inset] },
    { to: [cx - inset, cz + inset] },
  ];
  return rev ? c.reverse() : c;
};

/** Hang about one spot: linger, shuffle a step, linger again. */
const hang = (x: number, z: number, emotes: [string, string], dx = 1.6, dz = 1.2): FolkStep[] => [
  { to: [x, z], wait: 24, emote: emotes[0] },
  { to: [x + dx, z + dz], wait: 8 },
  { to: [x, z], wait: 20, emote: emotes[1] },
  { to: [x - dx, z + dz * 0.5], wait: 8 },
];

type Look = Omit<FolkDef, "kind">;
const lookalike = (d: Look): FolkDef => ({ ...d, kind: "lookalike" });

export const LOOKALIKE_FOLK: FolkDef[] = [
  // ---- The west beach, the marina and the bridge ---------------------------
  lookalike({
    id: "wader", name: "Darth Wader", char: "warden", role: "Lifeguard. Breathes heavily.", y: SAND, speed: 0.7,
    lines: [
      "*hhhh-kohhh* I find your lack of sunscreen... disturbing.",
      "No running on the beach. *hhhh-kohhh* I will not ask twice.",
      "Join me, and together we can rule the volleyball court.",
    ],
    routine: hang(-200, -40, ["🏖️", "🌊"], 2, 3),
  }),
  lookalike({
    id: "gandolf", name: "Gandolf the Greyish", char: "Wizard", role: "Guards the bridge. Mostly.", y: S, speed: 0.6,
    lines: [
      "You shall not pass! ...Oh, go on then. It's a public bridge.",
      "A wizard is never late. He simply runs on island time.",
      "Out on The Rock there is a rusty hatch. What lies below, I could not possibly say.",
    ],
    routine: hang(-172.8, -147.2, ["🧙", "✨"], 1.2, 1.4),
  }),
  lookalike({
    id: "grek", name: "Grek", char: "Goblin_Male", role: "Lives under the bridge. Get off his beach.", y: SAND, speed: 0.6,
    lines: [
      "What are ye doin' under ma bridge?",
      "Ogres have layers. Like onions. Or a really good hot dog.",
      "If ye see a talkin' donkey, ye never saw me.",
    ],
    routine: hang(-196, -130, ["🧅", "😤"], 1.5, 1.5),
  }),
  lookalike({
    id: "swallow", name: "Captain Jack Sparrowophagus", char: "Pirate_Captain_Barbarossa", role: "Pirate between ships", y: 1.5, speed: 0.8,
    lines: [
      "You have heard of me. Everyone's heard of me. Captain. Captain Jack Sparrowophagus.",
      "That speedboat? Commandeering. Nautical term. Means borrowing, forever.",
      "My compass points to what I want most. Currently: the hot dog stand.",
    ],
    routine: hang(250, -341, ["🏴‍☠️", "🧭"], 1.5, 0.6),
  }),
  lookalike({
    id: "kermin", name: "Kermin the Frog", char: "lily", role: "Putting on a show. Any minute now.", y: 1.5, speed: 0.9,
    lines: [
      "Hi ho! Kermin the Frog here, live from the marina!",
      "The show starts in five minutes and I have no cast, no stage, and one boat. Yaaay?",
      "It's not easy being green. It's actually fine. Great, even.",
    ],
    routine: hang(160, -290, ["🎤", "🐸"], 1.6, 0.4),
  }),
  lookalike({
    id: "flipper", name: "Captain Flipper", char: "tuxedo", role: "Penguin commando. Classified.", y: 4.4, speed: 1.0,
    lines: [
      "Smile and wave, boys. Smile and wave.",
      "State your security clearance. Fish is an acceptable clearance.",
      "Operation Herring is a go. You didn't hear that.",
    ],
    routine: hang(-456, -128, ["🐧", "🫡"], 1.8, 1.2),
  }),
  // ---- The Rock -------------------------------------------------------------
  lookalike({
    id: "gummy", name: "Gummy", char: "kindle", role: "Dragon hatchling. Loves fish.", y: 4.4, speed: 1.1,
    lines: ["Rrrrp! (Gummy wants a fish.)", "Mrrp mrrp. (Gummy is toothless on purpose. It is a smile.)", "Grrrawr! (Gummy saw an eel. Gummy did not like the eel.)"],
    routine: hang(-318, -302, ["🐟", "🐉"], 2, 1.5),
  }),
  lookalike({
    id: "montana", name: "Montana Jones", char: "Cowboy_Male", role: "Professor of Vibe archaeology", y: 4.4, speed: 0.9,
    lines: [
      "Pigeons. Why'd it have to be pigeons?",
      "There's something under this rock. A base. Maybe a vault. It belongs in a museum.",
      "Fortune and glory, kid. Fortune and glory. Mostly the glory.",
    ],
    routine: hang(-330, -283, ["🤠", "🗺️"], 1.6, 1),
  }),
  // ---- Downtown corners -----------------------------------------------------
  lookalike({
    id: "rex", name: "Rex Lightyear", char: "space-rex", role: "Space ranger. Cannot fly.", y: S, speed: 1.0,
    lines: [
      "To the bay and beyond!",
      "Star Command, this alien planet has hot dogs. Requesting backup.",
      "This tower is clearly my launch pad. Countdown begins... any time now.",
    ],
    routine: hang(67.2, -27.2, ["🚀", "🫡"]),
  }),
  lookalike({
    id: "starkly", name: "Tony Starkly", char: "magnate", role: "Billionaire. Inventor. Show-off.", y: S, speed: 1.0,
    lines: [
      "That tower should have my name on it. I'm working on it.",
      "Your jetpack? Cute. I could add cup holders. And lasers. Mostly cup holders.",
      "Genius, billionaire, part-time hot dog critic.",
    ],
    routine: hang(-27.2, -67.2, ["😎", "🔧"]),
  }),
  lookalike({
    id: "nightcape", name: "The Nightcape", char: "nightcape", role: "Brooding. On a corner. At all hours.", y: S, speed: 0.8,
    lines: [
      "I am the night. ...I also like a good sunset. Don't tell anyone.",
      "Jaywalking. In MY city.",
      "A secret base? Under The Rock? Never heard of it. Go away.",
    ],
    routine: hang(-92.8, -12.8, ["🦇", "🌙"], 0.8, 1.6),
  }),
  lookalike({
    id: "threepeat", name: "Threepeat", char: "gilt", role: "Protocol droid. Very worried.", y: S, speed: 0.7,
    lines: [
      "Oh my. The odds of you crashing a kart today are approximately three thousand to one.",
      "I am fluent in over six million forms of small talk. Lovely weather, isn't it?",
      "We're doomed. Probably. Possibly. Have you seen a short blue droid?",
    ],
    routine: hang(-67.2, 12.8, ["🤖", "😰"]),
  }),
  lookalike({
    id: "stormy", name: "Stormy Trooper", char: "sentry", role: "Guards the warehouse. Misses a lot.", y: S, speed: 0.9,
    lines: [
      "Move along. Move along. Unless you have snacks.",
      "I hit that target. The helmet just makes it look like I missed. Every time.",
      "Have you seen any droids? Doesn't matter. Nobody ever has.",
    ],
    routine: hang(92.8, -12.8, ["🫡", "🎯"]),
  }),
  lookalike({
    id: "webber", name: "Pete Webber", char: "webslinger", role: "Your friendly neighbourhood Webber", y: S, speed: 1.4,
    lines: [
      "Can't stop long, I've got a pizza delivery and a maths test.",
      "My Webber sense is tingling. Somebody just left the warehouse.",
      "With great power comes great... laundry. This suit does not wash itself.",
    ],
    routine: hang(107.2, -12.8, ["🕷️", "🍕"], 0.4, -1.2),
  }),
  lookalike({
    id: "garfunkel", name: "Garfunkel", char: "whiskers", role: "Orange. Lazy. Hungry.", y: S, speed: 0.5,
    lines: ["Is it Monday? I hate Mondays.", "Did you bring lasagna? Then why are we talking?", "I'm not lazy. I'm in energy saving mode."],
    routine: [
      { to: [12.8, 27.2], wait: 60, emote: "😴" },
      { to: [13.6, 28.2], wait: 30, emote: "🍝" },
    ],
  }),
  lookalike({
    id: "beam", name: "Mr. Beam", char: "Suit_Male", role: "Says very little", y: S, speed: 0.9,
    lines: ["Hmm?", "Beeeam.", "Oh! ...Teddy says hello."],
    routine: hang(52.8, 67.2, ["🧸", "🤭"]),
  }),
  lookalike({
    id: "rocco", name: "Rocco Balboni", char: "Casual_Bald", role: "Trains on the tower steps", y: S, speed: 2.6,
    lines: [
      "Yo, Adrienne! ...She's not here. She's at the pet shop.",
      "It ain't about how hard you hit. It's about getting back up. And then a hot dog.",
      "Eiffel steps, every morning. Ding ding, kid.",
    ],
    routine: [
      { to: [-12.8, 67.2], wait: 8, emote: "🥊" },
      { to: [52.8, 67.2] },
      { to: [52.8, 132.8], wait: 4, emote: "💪" },
      { to: [-12.8, 132.8] },
    ],
  }),
  lookalike({
    id: "sherlock", name: "Sherlock Homes", char: "OldClassy_Male", role: "Detective. Also sells houses.", y: S, speed: 0.9,
    lines: [
      "You have driven a kart into the sea, I perceive. Elementary.",
      "Three bedrooms, ocean view, one small mystery. A bargain.",
      "Doctor Whatsit would say I'm wrong. Doctor Whatsit is often right. Annoying.",
    ],
    routine: hang(-52.8, -27.2, ["🔍", "🏠"]),
  }),
  lookalike({
    id: "mando", name: "The Mandolinorian", char: "bounty", role: "Plays the mandolin. That is the way.", y: S, speed: 0.6,
    lines: ["This is the way.", "I don't take off the helmet. Not even for hot dogs. This is the way.", "The little green one? He's napping. Don't wake him."],
    routine: hang(-147.2, -147.2, ["🎸", "🪖"]),
  }),
  lookalike({
    id: "scratchalot", name: "Sir Scratchalot", char: "Knight_Male", role: "None shall pass this corner", y: S, speed: 0.6,
    lines: ["None shall pass! ...You walked round. That's cheating.", "'Tis but a scratch!", "A horseless chariot hit me. Merely a flesh wound."],
    routine: hang(147.2, -12.8, ["⚔️", "🛡️"], 0.6, 0.8),
  }),
  lookalike({
    id: "skelly", name: "Jack Skellingtown", char: "Pirate_Skeleton", role: "The Pumpkin King, on holiday", y: S, speed: 0.9,
    lines: ["What's this? What's this? A hot dog! Glorious!", "In my town it is always Halloween. Here they have neon. Neon!", "Have you seen a little ghost dog with a glowing nose?"],
    routine: hang(-132.8, 147.2, ["🎃", "💀"]),
  }),
  lookalike({
    id: "slurper", name: "Slurper", char: "wisp", role: "A little green ghost. Hungry.", y: S, speed: 1.0,
    lines: ["Blblblbl! Snack? Got a snack?", "Four guys with vacuums are after me. Hide me!", "*slurp* That was your hot dog. Sorry. Not sorry."],
    routine: hang(147.2, 107.2, ["👻", "🌭"], 0, -2),
  }),
  lookalike({
    id: "forrest", name: "Forrest Jump", char: "Casual_Male", role: "Running. Just felt like running.", y: S, speed: 4.2,
    lines: [
      "My mama always said life was like a box of hot dogs.",
      "I just felt like runnin'. So I ran to the plaza. And then I kept goin'.",
      "Hello. My name's Forrest. Forrest Jump. Want a hot dog? I got a whole box.",
    ],
    routine: [
      { to: [-52.8, -52.8], wait: 6, emote: "🏃" },
      { to: [52.8, -52.8] },
      { to: [52.8, 52.8], wait: 6, emote: "🍫" },
      { to: [-52.8, 52.8] },
    ],
  }),
  // ---- The park and its garden ---------------------------------------------
  lookalike({
    id: "steady", name: "Captain Steady", char: "bulwark", role: "Coaches soccer. Says 'language!'", y: S, speed: 1.1,
    lines: ["I could do this all day. Push ups, I mean.", "Great kick! Keep your head up, soldier.", "Language! ...Sorry, reflex."],
    routine: hang(-108, 70, ["⚽", "🫡"], 2, 1),
  }),
  lookalike({
    id: "bulk", name: "The Incredible Bulk", char: "emerald", role: "Big. Green. Calm today.", y: S, speed: 0.8,
    lines: ["Bulk do push ups. Bulk very calm.", "Bulk not angry. Bulk just big.", "Bulk like flowers. Do not tell anyone."],
    routine: hang(-80, 86, ["💪", "🌸"]),
  }),
  lookalike({
    id: "hunny", name: "Hunny Bear", char: "honey", role: "Looking for honey. Always.", y: S, speed: 0.6,
    lines: ["Oh bother. The honey pot is empty again.", "Have you seen a bouncy tiger? He bounced off somewhere.", "A little something to eat fixes most things, I find."],
    routine: hang(-73, 74, ["🍯", "🐝"]),
  }),
  lookalike({
    id: "baemax", name: "Baemax", char: "marshmallow", role: "Your personal vibe companion", y: S, speed: 0.6,
    lines: [
      "Hello. I am Baemax, your personal vibe companion.",
      "On a scale of one to ten, how would you rate your vibe?",
      "I will scan you now. Scan complete. You need a hug. And a hot dog.",
    ],
    routine: hang(-132, 92, ["🤍", "🩹"]),
  }),
  lookalike({
    id: "strangely", name: "Doctor Strangely", char: "crimson", role: "Sorcerer Supreme (self-appointed)", y: S, speed: 0.7,
    lines: [
      "I looked forward in time. Fourteen million futures. In one of them, you buy me a hot dog.",
      "Doormat! I've come to bargain!",
      "Teleporting? Child's play. Parking a kart? Now that's real magic.",
    ],
    routine: hang(-128, 66, ["🌀", "✨"], 1.5, 1.5),
  }),
  lookalike({
    id: "doug", name: "Doug", char: "Pug", role: "Has a talking collar", y: S, speed: 2.2,
    lines: ["Hi! I have just met you and I love you!", "My name is Doug. I have just met you and I love- SQUIRREL!", "Will you be my person? Please? I am a good dog."],
    routine: [
      { to: [-105, 95], wait: 6, emote: "🐶" },
      { to: [-98, 102], wait: 2, emote: "🐿️" },
      { to: [-110, 104], wait: 5 },
      { to: [-104, 90], wait: 3, emote: "❤️" },
    ],
  }),
  // ---- The south beach ------------------------------------------------------
  lookalike({
    id: "wallz", name: "WALL-Z", char: "scrap", role: "Tidies the beach. Lonely.", y: SAND, speed: 0.7,
    lines: ["Wall-Zeeee!", "Ee-vee? ...Ee-vee!", "Found: one spork. Treasure."],
    routine: hang(-8, 190, ["🗑️", "🥄"], 2.5, 1),
  }),
  lookalike({
    id: "evie", name: "EVIE", char: "ovoid", role: "Scanning for plants", y: SAND, speed: 1.4,
    lines: ["Ee-vee. Directive: find plant.", "Have you seen a plant? A small green one?", "Wall-Z is... sweet. Distracting. Hee."],
    routine: [
      { to: [-2, 188], wait: 10, emote: "🌱" },
      { to: [10, 192], wait: 6, emote: "🔍" },
      { to: [4, 196], wait: 8 },
    ],
  }),
  // ---- Up on Vibe Island ----------------------------------------------------
  lookalike({
    id: "zeetee", name: "Zeetee", char: "alien", role: "Wants to phone home", y: 120, speed: 0.6,
    lines: ["Zeetee... phone... home.", "Candy? Round candy?", "Zeetee... be... good."],
    routine: hang(318, -18, ["👽", "☎️"], 1.2, 1),
  }),
];

const local = (key: string, name: string, char: string, role: string, lines: string[], routine: FolkStep[], speed = 1.25): FolkDef => ({
  id: "local-" + key,
  name,
  char,
  role,
  y: S,
  speed,
  lines,
  routine,
  kind: "local",
});

export const LOCAL_FOLK: FolkDef[] = [
  local("dana", "Dana", "Suit_Female", "Office worker on lunch", ["Lunch break! Forty minutes. Thirty-nine now.", "That meeting could have been an email.", "Rosa's line is short today. Run."], loop(0, -40), 1.6),
  local("marco", "Marco", "Casual_Male", "Walks five (very small) dogs", ["Say hi to Biscuit. And Pickles. They're very small.", "Pickles! Leave it!", "Five dogs, one leash. It's a system."], loop(-40, -40, true)),
  local("ines", "Ines", "Ninja_Female", "Delivery cyclist", ["Shortcut: down the alley by the Needle, never the plaza at lunch.", "Three orders, one bike, zero brakes. Kidding. Mostly.", "Tip: cut through the park."], loop(40, -40), 2.0),
  local("walt", "Walt", "OldClassy_Male", "Retired bus driver", ["This block used to be a bus depot. Or a bakery. One of those.", "Forty years driving the number nine.", "Walk slow. The city's not going anywhere."], loop(-40, 40), 0.9),
  local("tasha", "Tasha", "Casual_Female", "Streaming her walk", ["Chat, say hi! Say hi to chat!", "We're live from Vibe City, it's giving main character.", "Okay chat wants to know your favourite landmark."], loop(0, 40, true)),
  local("omar", "Omar", "Worker_Male", "Taxi driver on a break", ["Who parks a jetpack in a bus lane? Who?", "Karts in the sea every day. Every day!", "Need a ride? I'm on break. Ask again in ten."], loop(40, 40)),
  local("bea", "Bea", "Kimono_Female", "Rooftop beekeeper", ["My bees live on a roof downtown. Very fancy bees.", "A bee visits about a hundred flowers a trip.", "Honey? I'd give you a jar if I had one on me."], loop(-80, -40)),
  local("felix", "Felix", "Suit_Male", "Street magician", ["Pick a card. Any card. ...Seven of hot dogs?", "And for my next trick, I vanish. Any second.", "That was the trick. Getting it wrong. Very advanced."], loop(-40, -80, true)),
  local("hana", "Hana", "Chef_Female", "Barista on her way in", ["Today feels like a double shot day.", "Try the popcorn at the Vibe Cinema. Trust me.", "The ashram is quiet in the mornings. Like a good espresso."], loop(0, -80)),
  local("grant", "Grant", "Suit_Male", "Real estate agent", ["This tower? Great bones. Great bones!", "Ocean view, if you lean. Really lean.", "I can get you a penthouse by Friday."], loop(40, -80, true), 1.5),
  local("ruth", "Ruth", "Doctor_Female_Old", "Speed-walking grandma", ["Lapped that marathon girl twice. Twice!", "Butterscotch? Keeps you quick.", "Swing the arms, dear. Swing the arms."], loop(-80, -80), 2.1),
  local("leo", "Leo", "Casual_Male", "Watches the pigeons. Closely.", ["The pigeons run this city. I have proof.", "Don't look now. Gerald's watching.", "Why do they all fly at once? Coordination."], loop(80, -80)),
  local("ama", "Ama", "Worker_Female", "City gardener", ["The park garden is blooming. Go see.", "Every planter on this street, I planted.", "Talk to the plants. They like it."], loop(-120, 40, true), 1.0),
  local("quinn", "Quinn", "Casual_Female", "Student, exam tomorrow", ["Quick: what's the tallest tower in the city? I keep forgetting.", "Exam tomorrow. I am calm. I am very calm.", "Quiz me! No, don't. Yes, do."], loop(-120, -40)),
  local("sal", "Big Sal", "Chef_Male", "Pizza man with flyers", ["Best slice in the city! Don't tell Rosa I said that.", "Free garlic knot with every flyer!", "Pizza or hot dog? Wrong question. Both."], loop(0, 80, true)),
  local("nora", "Nora", "Doctor_Female_Young", "Bird watcher", ["I saw something huge over the carrier. Wings like a dragon.", "Seagull, seagull, pigeon... Gerald.", "Look up more. The sky is busy here."], loop(-40, 80)),
  local("jules", "Jules", "Worker_Male", "Builder on a break", ["I'm building something. Can't say what.", "Top secret. Big. Shiny. That's all you get.", "Hard hat zone. Well, my head is."], loop(80, 40)),
  local("kai", "Kai", "BlueSoldier_Male", "Helped build the city", ["I built the police station. Look closer next time.", "There are details hidden all over this city. Find them.", "The best spots are the ones nobody looks at."], loop(-80, 40, true)),
  local("pearl", "Pearl", "Kimono_Female", "Yoga teacher", ["Breathe in... and out. Better.", "Class at the ashram island. Come float.", "Your shoulders are up by your ears. Drop them."], loop(-120, 0), 0.9),
  local("dmitri", "Dmitri", "OldClassy_Male", "Chess hustler", ["A game? For a hot dog? Pawn to e4.", "I see six moves ahead. Seven on Sundays.", "Checkmate. Probably. I'll explain later."], loop(-80, 120)),
  local("lola", "Lola", "Chef_Female", "Ice cream from a cooler", ["Mint chip fixes everything.", "Strawberry, vanilla, rocky road, sunset swirl!", "Cold hands, warm heart, sticky everything."], loop(120, -40, true)),
  local("ezra", "Ezra", "Elf", "Poet", ["The towers glow, the karts go slow.", "Oh city bright, in neon light.", "A pigeon lands, on gentle sands."], loop(0, 120), 1.0),
  local("mia", "Mia", "Ninja_Sand_Female", "Has a list of secret characters", ["I've found eleven secret people! There's a pirate on the marina pier.", "There's a big green guy doing push ups by the park. Shh.", "Somebody lives under the bridge. Go look!"], loop(40, 120, true), 1.8),
  local("otto", "Otto", "Cowboy_Female", "Tour guide (group invisible)", ["And to your left: the Eiffel Tower, moved here brick by brick. Last Tuesday.", "Keep up, everyone! ...Everyone?", "No flash photography of the pigeons."], loop(80, -120)),
];
