/**
 * Dude Heaven's menus and what people say: the bar, the barber's chair, the
 * stage's house band. Plain data, so the HUD and the tests read the same list.
 *
 * The bar is GTA Junior: sodas, floats and mocktails, poured with ceremony.
 */

export interface Drink { id: string; name: string; emoji: string; blurb: string; color: string }

export const DRINKS: Drink[] = [
  { id: "float", name: "Root Beer Float", emoji: "🍺", blurb: "Frosty mug, two scoops, a straw nobody uses.", color: "#6b3a1a" },
  { id: "neon", name: "Neon Lemonade", emoji: "🍋", blurb: "Glows a little. Nobody knows why.", color: "#d6ff3d" },
  { id: "ginger", name: "Ginger Fizz", emoji: "🫚", blurb: "Spicy ginger, lime, lots of bubbles.", color: "#f3c76b" },
  { id: "cola", name: "Vibe Cola", emoji: "🥤", blurb: "The house cola, cherry on the side.", color: "#3a1208" },
  { id: "heaven", name: "The Halo", emoji: "😇", blurb: "House special: coconut, pineapple, a light-up halo stirrer.", color: "#9ff6ff" },
  { id: "smoothie", name: "Mango Smoothie", emoji: "🥭", blurb: "Mango, banana, a scoop of ice. Kai's pick.", color: "#ffb347" },
  { id: "berry", name: "Berry Blast Smoothie", emoji: "🍓", blurb: "Strawberry, blueberry, gym-day fuel.", color: "#d6336c" },
  { id: "cocoa", name: "Hot Cocoa", emoji: "☕", blurb: "For after the courts. Marshmallows, obviously.", color: "#4a2a1a" },
];

export const BARTENDER_LINES = [
  "Coming right up.",
  "On the house. Dude Heaven looks after its regulars.",
  "Good choice. That one's my favourite.",
  "Careful, that one's cold.",
  "Band starts the next song in a minute. Grab a stool.",
  "You hit the gym yet? Floor three. The squat racks face the mirrors, which helps or doesn't.",
];

export interface Cut { id: string; name: string; emoji: string; blurb: string }

export const CUTS: Cut[] = [
  { id: "fade", name: "Fresh Fade", emoji: "💈", blurb: "Skin at the sides, blended up top." },
  { id: "lineup", name: "Line-up", emoji: "📏", blurb: "Sharp edges. Razor clean." },
  { id: "buzz", name: "Buzz Cut", emoji: "⚡", blurb: "Number two all over. Summer ready." },
  { id: "beard", name: "Beard Trim", emoji: "🧔", blurb: "Shaped, oiled, respectable." },
  { id: "towel", name: "Hot Towel Shave", emoji: "♨️", blurb: "Ten minutes of nothing to worry about." },
];

/** What the barber talks about while cutting: a topic each time you sit down. */
export const BARBER_TALK: string[][] = [
  [
    "So, you play? The roof court's open all night.",
    "Spin upstairs at the ping pong table, he talks a big game. He's good though.",
    "Hold still, this is the important bit.",
    "There we go. Look at that.",
  ],
  [
    "Big week in the city. They built a whole rocket on the island.",
    "My cousin rode it to Mars. Says the gift shop's overpriced.",
    "Tilt your head a little. Perfect.",
    "Clean. You could walk into anywhere looking like that.",
  ],
  [
    "You ever try the VR room next door? Haptic suits. You feel every orb.",
    "The red drones though. Those buzz.",
    "Little bit off the back, yeah?",
    "Done. Sharpest guy in the building.",
  ],
  [
    "Best thing about this place? Nobody's in a hurry.",
    "You come in, you sit, you talk. That's the whole thing.",
    "Okay, mirror check coming up.",
    "Looking good. Come back any time, chair's always here.",
  ],
  [
    "Gym tip: the squat rack, slow on the way down.",
    "Trainer Rex says that to everybody, but he's right.",
    "Almost there.",
    "That's a fresh one. You'll be getting compliments.",
  ],
];

/** The house band on Dude Heaven's stage. Same setlist as the Bowl, half a set apart. */
export const HOUSE_BAND = "The Night Shift";
export const HOUSE_ROSTER = [
  { role: "vocals" as const, name: "Dez", design: "magnate" },
  { role: "guitar" as const, name: "Knox", design: "crimson" },
  { role: "bass" as const, name: "Lou", design: "vantablack" },
  { role: "keys" as const, name: "Fern", design: "emerald" },
  { role: "drums" as const, name: "Boomer", design: "titan" },
];
