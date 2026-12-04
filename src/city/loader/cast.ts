/**
 * Who the loading screen's carousel offers, without loading the city.
 *
 * This is imported by the app shell's route fallback, so it must stay light:
 * the roster (plain data) and the portrait URLs, nothing that draws. That is
 * what lets the carousel appear within a second or two of clicking, while the
 * multi-megabyte city chunk is still downloading, instead of only once it has
 * arrived. The pictures load five at a time, as they show.
 */
import { CHARACTERS } from "@/lib/characters";

/* Small head-and-shoulders crops of the portraits (168 px WebP, about 3 KB
   each, against about 100 KB for the 640 px portrait), made from
   `characterArt`'s files with sharp: top 72 %, resize 168, webp 78. A slow
   connection fetches five of these while the city downloads; it should not
   spend half a megabyte on pictures that show 112 px wide. Regenerate when
   portraits are re-shot. They live in public/ so the shell bundle carries
   names, not pictures (Vite would inline files this small as data URLs). */
const THUMB_IDS = new Set<string>([
  "BlueSoldier_Female",
  "BlueSoldier_Male",
  "Casual2_Female",
  "Casual2_Male",
  "Casual3_Female",
  "Casual3_Male",
  "Casual_Bald",
  "Casual_Female",
  "Casual_Male",
  "Chef_Female",
  "Chef_Male",
  "Cow",
  "Cowboy_Female",
  "Cowboy_Male",
  "Doctor_Female_Old",
  "Doctor_Female_Young",
  "Doctor_Male_Old",
  "Doctor_Male_Young",
  "Elf",
  "Goblin_Female",
  "Goblin_Male",
  "Kimono_Female",
  "Kimono_Male",
  "Knight_Golden_Female",
  "Knight_Golden_Male",
  "Knight_Male",
  "Ninja_Female",
  "Ninja_Male",
  "Ninja_Sand",
  "Ninja_Sand_Female",
  "OldClassy_Female",
  "OldClassy_Male",
  "Pirate_Anne",
  "Pirate_Captain_Barbarossa",
  "Pirate_Female",
  "Pirate_Henry",
  "Pirate_Mako",
  "Pirate_Male",
  "Pirate_Shark",
  "Pirate_Sharky",
  "Pirate_Skeleton",
  "Pirate_Skeleton_Headless",
  "Pirate_Tentacle",
  "Pug",
  "Soldier_Female",
  "Soldier_Male",
  "Suit_Female",
  "Suit_Male",
  "Viking_Female",
  "Viking_Male",
  "Witch",
  "Wizard",
  "Worker_Female",
  "Worker_Male",
  "Zombie_Female",
  "Zombie_Male",
  "alien",
  "aurora",
  "avalanche",
  "barnacle",
  "basilisk",
  "bloop",
  "bolt",
  "bounty",
  "bramble",
  "bulwark",
  "bumble",
  "chrome",
  "cinder",
  "coral",
  "cosmo",
  "cricket",
  "crimson",
  "dapple",
  "disco",
  "dotty",
  "eddie",
  "elder",
  "emberwing",
  "emerald",
  "flux",
  "frostbite",
  "fuzz",
  "gilt",
  "gonk",
  "gourd",
  "grimlock",
  "grit",
  "harvest",
  "hauler",
  "hermit",
  "hexen",
  "honey",
  "hoot",
  "jelly",
  "kindle",
  "lily",
  "magnate",
  "marshmallow",
  "master-moss",
  "medic",
  "monarch",
  "mothling",
  "moxie",
  "nightcape",
  "nimbus",
  "origami",
  "ovoid",
  "peppermint",
  "phase",
  "pinch",
  "pip",
  "pixel",
  "pogo",
  "prickle",
  "ridgeback",
  "roo",
  "rook",
  "rusty",
  "sable",
  "scarab",
  "scrap",
  "sentry",
  "seraph",
  "space-rex",
  "sprout",
  "stinger",
  "strider",
  "tabby",
  "titan",
  "toadstool",
  "tuxedo",
  "vantablack",
  "vibe-police",
  "vibey",
  "voltaic",
  "warden",
  "webslinger",
  "whiskers",
  "widow",
  "wisp",
]);
const characterArt = (id: string) => (THUMB_IDS.has(id) ? `/characters/thumb/${id}.webp` : undefined);

export type LoaderPick = { id: string; name: string; art?: string };

/* The same first ten as the full picker (CityEntryScreen's featured list). */
const FEATURED = [
  "Pirate_Anne",
  "Wizard",
  "Ninja_Female",
  "Knight_Golden_Male",
  "BlueSoldier_Female",
  "Cowboy_Female",
  "Chef_Male",
  "Kimono_Female",
  "Pug",
  "Cow",
];

const pretty = (raw: string) => raw.replace(/_/g, " ").replace(/\bMale\b|\bFemale\b/g, "").trim();

/** The character this device last played, the way City.tsx reads it. */
export function savedCharacter(): string | null {
  try {
    const v = localStorage.getItem("city.character") ?? localStorage.getItem("lobby.character");
    return v && CHARACTERS.some((c) => c.id === v) ? v : null;
  } catch {
    return null;
  }
}

let cached: LoaderPick[] | null = null;

/** Your last character first (so Enter alone keeps you), then the featured ten, then everyone with a portrait. */
export function loaderCast(): LoaderPick[] {
  if (cached) return cached;
  const byId = new Map(CHARACTERS.map((c) => [c.id, c]));
  const order: string[] = [];
  const add = (id: string | null | undefined) => {
    if (id && byId.has(id) && !order.includes(id)) order.push(id);
  };
  add(savedCharacter());
  FEATURED.forEach(add);
  CHARACTERS.forEach((c) => characterArt(c.id) && add(c.id));
  cached = order.map((id) => {
    const c = byId.get(id)!;
    return { id, name: c.label ?? (pretty(id) || id), art: characterArt(id) };
  });
  return cached;
}

/** `?entry=carousel`: the prototype of choosing while it loads. */
export function carouselRequested(): boolean {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("entry") === "carousel";
}

/**
 * Whether /city shows the in-between loading screen at all. Off by default
 * since Dec 4 2026: Jack found the plain entry (painted backdrop, then the
 * live flyover picker) smoother on his phone than any screen in between.
 * `?entry=carousel` (choose while it loads) and `?loader` (the "Developing"
 * picture) keep both prototypes reachable for comparing.
 */
export function loaderRequested(): boolean {
  if (typeof window === "undefined") return false;
  return carouselRequested() || new URLSearchParams(window.location.search).has("loader");
}
