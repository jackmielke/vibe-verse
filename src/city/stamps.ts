/**
 * Vibe World stamps: a passport of the places in and around Vibe City.
 *
 * Each place is a stamp; being there once collects it, on this device, for
 * good. The page decides *where* you are (it owns every coordinate) and
 * calls `visit`; this file only keeps the book and says when a page is new.
 */
export const STAMPS = [
  { id: "plaza", name: "Vibe Plaza", emoji: "🎄", hint: "The middle of the city, where you arrive" },
  { id: "arcade", name: "Vibe Arcade", emoji: "🕹️", hint: "Walk in through the arcade doors" },
  { id: "warehouse", name: "Warehouse 13", emoji: "📦", hint: "The big shed east of the arcade" },
  { id: "police", name: "Police Station", emoji: "🚓", hint: "West of the plaza, past the shops" },
  { id: "bowl", name: "Vibe Bowl", emoji: "🎸", hint: "The concert stadium, south east" },
  { id: "bridge", name: "Vibe Gate Bridge", emoji: "🌉", hint: "Walk the orange bridge west over the bay" },
  { id: "penguins", name: "Penguin Point", emoji: "🐧", hint: "The snowy island at the end of the bridge" },
  { id: "sled", name: "Sled Run", emoji: "🛷", hint: "Ride the ice chute on Penguin Point" },
  { id: "rock", name: "The Rock", emoji: "🔦", hint: "The old prison, alone out in the bay" },
  { id: "ferry", name: "Vibe Ferry", emoji: "⛴️", hint: "Catch the boat at the city pier" },
  { id: "metro", name: "Vibe Metro", emoji: "🚇", hint: "The glass kiosk on the plaza goes down" },
  { id: "hollow", name: "The Hollow", emoji: "🦇", hint: "Somewhere under The Rock, past a train nobody runs" },
  { id: "island", name: "Vibe Island", emoji: "🏝️", hint: "The floating island east of the city" },
  { id: "links", name: "Vibe Links", emoji: "⛳", hint: "Mini golf off the island's east rim" },
  { id: "cape", name: "Cape Vibe", emoji: "🚀", hint: "The rocket pad south of the island" },
  { id: "peak", name: "Powder Peak", emoji: "🎿", hint: "The ski mountain far to the north west" },
  { id: "moon", name: "The Moon", emoji: "🌕", hint: "Fly up, way up" },
  { id: "mars", name: "Mars", emoji: "🔴", hint: "Ride Big Steel there" },
] as const;

export type StampId = (typeof STAMPS)[number]["id"];

const KEY = "city.stamps";

export interface Stamps {
  has(id: StampId): boolean;
  /** Collect it. True if it was new. */
  visit(id: StampId): boolean;
  got(): StampId[];
  count(): number;
  total: number;
}

export function createStamps(onNew?: (s: (typeof STAMPS)[number], count: number, total: number) => void): Stamps {
  let got = new Set<StampId>();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (Array.isArray(raw)) got = new Set(raw.filter((x): x is StampId => STAMPS.some((s) => s.id === x)));
  } catch {
    /* a fresh book */
  }
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify([...got]));
    } catch {
      /* private mode: the book lasts the visit */
    }
  };
  return {
    has: (id) => got.has(id),
    visit(id) {
      if (got.has(id)) return false;
      got.add(id);
      save();
      const s = STAMPS.find((x) => x.id === id);
      if (s) onNew?.(s, got.size, STAMPS.length);
      return true;
    },
    got: () => [...got],
    count: () => got.size,
    total: STAMPS.length,
  };
}
