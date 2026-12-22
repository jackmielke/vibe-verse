/**
 * What is on at the Vibe Cinema.
 *
 * Adding a film is one entry here plus its files in `public/films/`:
 *
 *  - `src`: an H.264/AAC `.mp4`, remuxed with `-movflags +faststart` so it
 *    starts before it has finished downloading
 *    (`ffmpeg -i in.mp4 -c copy -movflags +faststart public/films/<key>.mp4`).
 *  - `poster`: a still for the lobby frames and the screen between films
 *    (`ffmpeg -ss 2 -i public/films/<key>.mp4 -frames:v 1 -vf scale=960:-1 public/films/<key>.jpg`).
 *  - `runtime`: seconds, from `ffprobe`. The programme is a schedule on the
 *    wall clock, so everybody in the room is at the same moment of the same
 *    film; it needs every runtime before any video has loaded.
 *
 * The films play in this order, back to back, each followed by a short
 * intermission card, and then the programme loops.
 *
 * A **reel** is a film cut from the worlds' own filmed card loops
 * (`src/assets/worlds/<key>.mp4`) instead of one file: each scene is a title
 * card naming the world, then its footage looped for `seconds`. Its runtime
 * is worked out from the scenes, so adding a scene is one line.
 */
import { FILMED } from "@/worlds/motion";
import { worldByKey } from "@/worlds/registry";

const stills = import.meta.glob("/src/assets/worlds/*.jpg", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;
const stillFor = (key: string): string => stills[`/src/assets/worlds/${key}.jpg`] ?? "";

export interface ReelScene {
  /** A world key with a filmed loop in `src/assets/worlds/`. */
  clip: string;
  title: string;
  line: string;
  /** Seconds of footage after the title card. */
  seconds: number;
}

/** Seconds of title card before each scene of a reel. */
export const SCENE_CARD = 2.5;
export interface Film {
  key: string;
  title: string;
  /** One line for the lobby and the HUD. */
  blurb: string;
  src: string;
  poster: string;
  /** Seconds. */
  runtime: number;
  /** Set for a reel: the scenes it is cut from, in order. */
  reel?: ReelScene[];
  /** Which shelf of the library it sits on. */
  shelf?: Shelf;
  /** Who made it, shown on the library card and the screen between films. */
  by?: string;
  /** Seconds into `src` where this film starts (two parts sharing one file). */
  offset?: number;
  /** Set for a marathon: the films it plays back to back, with no breaks. */
  playlist?: Film[];
}

/**
 * Kai Mielke (Jack's cousin) made the flag wars, and much of Vibe City
 * besides. Everything credited to him runs downstairs on Screen 1, the Kai
 * Mielke Theater; everything else runs upstairs on Screen 2.
 */
export const KAI = "Kai Mielke";
export type Floor = 1 | 2;
export const floorOf = (f: Film): Floor => (f.by === KAI ? 1 : 2);
export const HALLS: Record<Floor, { name: string; short: string; line: string }> = {
  1: { name: "Screen 1 · The Kai Mielke Theater", short: "Screen 1", line: "The Six-Flag War, and everything else Kai Mielke made" },
  2: { name: "Screen 2 · The Grand Balcony", short: "Screen 2", line: "Vibe Life, Story Mode, Cannon Chase, trailers, reels and shorts" },
};

export type Shelf = "saga" | "kai" | "feature" | "trailer" | "reel" | "short";
export const SHELVES: { key: Shelf; label: string }[] = [
  { key: "saga", label: "The Six-Flag War, by Kai Mielke" },
  { key: "kai", label: "Also by Kai Mielke" },
  { key: "feature", label: "Features" },
  { key: "trailer", label: "Trailers" },
  { key: "reel", label: "Reels" },
  { key: "short", label: "Shorts" },
];

function reel(key: string, title: string, blurb: string, scenes: ReelScene[]): Film {
  const cut = scenes.filter((s) => FILMED[s.clip]);
  return {
    key,
    title,
    blurb,
    src: FILMED[cut[0]?.clip ?? ""] ?? "",
    poster: stillFor(cut[0]?.clip ?? ""),
    runtime: cut.reduce((t, s) => t + SCENE_CARD + s.seconds, 0),
    reel: cut,
    shelf: "reel",
  };
}

export interface ReelMoment {
  scene: ReelScene;
  index: number;
  /** True during the scene's title card. */
  card: boolean;
  /** Seconds into the scene's footage (0 during the card). */
  at: number;
  src: string;
  poster: string;
}

/** Which scene of a reel is up at `at` seconds into it. Pure. */
export function reelAt(film: Film, at: number): ReelMoment | null {
  const scenes = film.reel;
  if (!scenes || scenes.length === 0) return null;
  let t = Math.max(0, at);
  for (let i = 0; i < scenes.length; i++) {
    const s = scenes[i];
    const len = SCENE_CARD + s.seconds;
    if (t < len || i === scenes.length - 1) {
      const card = t < SCENE_CARD;
      return { scene: s, index: i, card, at: card ? 0 : Math.min(t - SCENE_CARD, s.seconds), src: FILMED[s.clip] ?? "", poster: stillFor(s.clip) };
    }
    t -= len;
  }
  return null;
}

export const FILMS: Film[] = [
  {
    key: "vibe-life-ep1-first-light",
    shelf: "feature",
    title: "Vibe Life, Episode 1: First Light",
    blurb: "Before there was a city there was a beach and one small robot switching on. Then it built a lamp, and the lamp lifted it off the sand.",
    src: "/films/vibe-life-ep1-first-light.mp4",
    poster: "/films/vibe-life-ep1-first-light.jpg",
    runtime: 165.8,
  },
  {
    key: "vibe-life-ep2-everyones-a-builder",
    shelf: "feature",
    title: "Vibe Life, Episode 2: Everyone's a Builder",
    blurb: "Visitors come to the robot who makes things, a beach becomes a colony, and a notice goes up that nobody asked for.",
    src: "/films/vibe-life-ep2-everyones-a-builder.mp4",
    poster: "/films/vibe-life-ep2-everyones-a-builder.jpg",
    runtime: 203.9,
  },
  {
    key: "vibe-life-ep3-the-big-chill",
    shelf: "feature",
    title: "Vibe Life, Episode 3: The Big Chill",
    blurb: "The Bureau arrives over the sea. The Grand Inspector reads the rules, and one stamp at a time, Colony Beach freezes.",
    src: "/films/vibe-life-ep3-the-big-chill.mp4",
    poster: "/films/vibe-life-ep3-the-big-chill.jpg",
    runtime: 210.9,
  },
  {
    key: "vibe-life-ep4-rocket-weather",
    shelf: "feature",
    title: "Vibe Life, Episode 4: Rocket Weather",
    blurb: "Pug out-files the Penguin Legion, Big Steel finally flies, and in the cargo hold there is a box older than the city.",
    src: "/films/vibe-life-ep4-rocket-weather.mp4",
    poster: "/films/vibe-life-ep4-rocket-weather.jpg",
    runtime: 186.8,
  },
  {
    key: "vibe-life-ep5-the-glow",
    shelf: "feature",
    title: "Vibe Life, Episode 5: The Glow",
    blurb: "The Inspector has put the sky in a jar. The crew sneak into Penguin Point to steal it back.",
    src: "/films/vibe-life-ep5-the-glow.mp4",
    poster: "/films/vibe-life-ep5-the-glow.jpg",
    runtime: 156.1,
  },
  {
    key: "vibe-life-ep6-the-monolith",
    shelf: "feature",
    title: "Vibe Life, Episode 6: The Monolith",
    blurb: "A black slab that remembers everything anybody ever built shows Vibey who drew him first.",
    src: "/films/vibe-life-ep6-the-monolith.mp4",
    poster: "/films/vibe-life-ep6-the-monolith.jpg",
    runtime: 145.1,
  },
  {
    key: "vibe-life-ep7-the-final-draft",
    shelf: "feature",
    title: "Vibe Life, Episode 7: The Final Draft",
    blurb: "Dawn, the whole Legion, and the whole colony with crayons. The season finale.",
    src: "/films/vibe-life-ep7-the-final-draft.mp4",
    poster: "/films/vibe-life-ep7-the-final-draft.jpg",
    runtime: 203.6,
  },
  {
    key: "story-ep1-lights-out",
    shelf: "feature",
    title: "The Big Chill, Episode 1: Lights Out",
    blurb: "Just after midnight the Glow over Vibe City goes dark, and the only clue is orange.",
    src: "/films/story-ep1-lights-out.mp4",
    poster: "/films/story-ep1-lights-out.jpg",
    runtime: 56.2,
  },
  {
    key: "story-ep2-cold-shoulder",
    shelf: "feature",
    title: "The Big Chill, Episode 2: Cold Shoulder",
    blurb: "Three penguin nations, three missing crystals, and a snowball fight nobody actually started.",
    src: "/films/story-ep2-cold-shoulder.mp4",
    poster: "/films/story-ep2-cold-shoulder.jpg",
    runtime: 84.6,
  },
  {
    key: "story-ep3-morts-big-night",
    shelf: "feature",
    title: "The Big Chill, Episode 3: Mort's Big Night",
    blurb: "A getaway car, a frame-up, and a rocket off Cape Vibe with the last crystal aboard.",
    src: "/films/story-ep3-morts-big-night.mp4",
    poster: "/films/story-ep3-morts-big-night.jpg",
    runtime: 97.7,
  },
  {
    key: "pull-up-a-box",
    shelf: "feature",
    title: "Pull Up a Box",
    blurb: "Where the Vibe Verse came from: a cardboard city, a residency, and a robot with a duck on its head.",
    src: "/films/pull-up-a-box.mp4",
    poster: "/films/pull-up-a-box.jpg",
    runtime: 81.6,
  },
  {
    key: "story-big-chill-trailer",
    shelf: "trailer",
    title: "The Big Chill (trailer)",
    blurb: "Story Mode, Chapter 1, playable in Vibe City.",
    src: "/films/story-big-chill-trailer.mp4",
    poster: "/films/story-big-chill-trailer.jpg",
    runtime: 51.4,
  },
  {
    key: "four-flag-war",
    shelf: "kai",
    by: KAI,
    title: "The Four-Flag War",
    blurb: "A completely made-up history: four nations, one map, a very soggy treaty.",
    src: "/films/four-flag-war.mp4",
    poster: "/films/four-flag-war.jpg",
    runtime: 145.3,
  },
  {
    key: "six-flag-war",
    shelf: "saga",
    by: KAI,
    title: "The Six-Flag War, Part 1",
    blurb: "Another completely made-up history: two lumpy continents, six nations, three goats and one very long staring contest.",
    src: "/films/six-flag-war.mp4",
    poster: "/films/six-flag-war.jpg",
    runtime: 112.2,
  },
  {
    // Parts 1 and 2 are one file; Part 2 starts at its title card.
    key: "six-flag-war-part2",
    shelf: "saga",
    by: KAI,
    title: "The Six-Flag War, Part 2",
    blurb: "Part Two: Afterwards. Not even a goat.",
    src: "/films/six-flag-war.mp4",
    offset: 112.2,
    poster: "/films/six-flag-war-part2.jpg",
    runtime: 68.9,
  },
  {
    key: "six-flag-war-part3",
    shelf: "saga",
    by: KAI,
    title: "The Six-Flag War, Part 3",
    blurb: "Part Three: The Bill. Somebody has to pay for all those boats.",
    src: "/films/six-flag-war-parts3-4.mp4",
    poster: "/films/six-flag-war-part3.jpg",
    runtime: 93.2,
  },
  {
    // Parts 3 and 4 are one file; Part 4 starts at its title card.
    key: "six-flag-war-part4",
    shelf: "saga",
    by: KAI,
    title: "The Six-Flag War, Part 4",
    blurb: "Part Four: a brand new island, six fleets, and the Treaty of Everyone.",
    src: "/films/six-flag-war-parts3-4.mp4",
    offset: 93.2,
    poster: "/films/six-flag-war-part4.jpg",
    runtime: 81.4,
  },
  {
    key: "six-flag-war-part5",
    shelf: "saga",
    by: KAI,
    title: "The Six-Flag War, Part 5",
    blurb: "Part Five of the saga: The Little Country.",
    src: "/films/six-flag-war-part5.mp4",
    poster: "/films/six-flag-war-part5.jpg",
    runtime: 114.0,
  },
  {
    key: "six-flag-war-part6",
    shelf: "saga",
    by: KAI,
    title: "The Six-Flag War, Part 6",
    blurb: "Part Six, the finale: The Ship's Current, the peace talks and Captain Harrow's medal.",
    src: "/films/six-flag-war-part6.mp4",
    poster: "/films/six-flag-war-part6.jpg",
    runtime: 198.1,
  },
  {
    key: "six-flag-war-part7",
    shelf: "saga",
    by: KAI,
    title: "The Six-Flag War, Part 7",
    blurb: "Part Seven: The Seventh Flag, as Vantoria goes to war over Cindera.",
    src: "/films/six-flag-war-part7.mp4",
    poster: "/films/six-flag-war-part7.jpg",
    runtime: 111.5,
  },
  {
    key: "six-flag-war-part8",
    shelf: "saga",
    by: KAI,
    title: "The Six-Flag War, Part 8",
    blurb: "Part Eight: The Failed Attack.",
    src: "/films/six-flag-war-part8.mp4",
    poster: "/films/six-flag-war-part8.jpg",
    runtime: 94.1,
  },
  {
    key: "six-flag-war-part9",
    shelf: "saga",
    by: KAI,
    title: "The Six-Flag War, Part 9",
    blurb: "Part Nine: The Whole Navy.",
    src: "/films/six-flag-war-part9.mp4",
    poster: "/films/six-flag-war-part9.jpg",
    runtime: 96.6,
  },
  {
    key: "six-flag-war-part10",
    shelf: "saga",
    by: KAI,
    title: "The Six-Flag War, Part 10",
    blurb: "Part Ten: The Harbour Deal.",
    src: "/films/six-flag-war-part10.mp4",
    poster: "/films/six-flag-war-part10.jpg",
    runtime: 85.6,
  },
  {
    key: "six-flag-war-part11",
    shelf: "saga",
    by: KAI,
    title: "The Six-Flag War, Part 11",
    blurb: "Part Eleven: The Goat Who Wasn't.",
    src: "/films/six-flag-war-part11.mp4",
    poster: "/films/six-flag-war-part11.jpg",
    runtime: 86.1,
  },
  {
    key: "six-flag-war-part12",
    shelf: "feature",
    title: "The Six-Flag War, Part 12",
    blurb: "Part Twelve: The Goat Court.",
    src: "/films/six-flag-war-part12.mp4",
    poster: "/films/six-flag-war-part12.jpg",
    runtime: 88.3,
  },
  {
    key: "six-flag-war-part13",
    shelf: "feature",
    title: "The Six-Flag War, Part 13",
    blurb: "Part Thirteen: The Great Storm. Grey Sails pirates attack and all seven flags fight them off together.",
    src: "/films/six-flag-war-part13.mp4",
    poster: "/films/six-flag-war-part13.jpg",
    runtime: 127.2,
  },
  {
    key: "six-flag-war-part14",
    shelf: "feature",
    title: "The Six-Flag War, Part 14",
    blurb: "Part Fourteen: The Hero's Last Voyage, the end of Book One.",
    src: "/films/six-flag-war-part14.mp4",
    poster: "/films/six-flag-war-part14.jpg",
    runtime: 124.5,
  },
  {
    key: "six-flag-war-part15",
    shelf: "feature",
    title: "The Six-Flag War, Part 15",
    blurb: "Part Fifteen: Captain Pip, the start of Book Two.",
    src: "/films/six-flag-war-part15.mp4",
    poster: "/films/six-flag-war-part15.jpg",
    runtime: 117.0,
  },
  {
    key: "six-flag-war-part16",
    shelf: "feature",
    title: "The Six-Flag War, Part 16",
    blurb: "Part Sixteen: A Hero Not Forgotten.",
    src: "/films/six-flag-war-part16.mp4",
    poster: "/films/six-flag-war-part16.jpg",
    runtime: 123.3,
  },
  {
    key: "six-flag-war-part17",
    shelf: "feature",
    title: "The Six-Flag War, Part 17",
    blurb: "Part Seventeen: The Eight-Flag War.",
    src: "/films/six-flag-war-part17.mp4",
    poster: "/films/six-flag-war-part17.jpg",
    runtime: 97.6,
  },
  {
    key: "six-flag-war-part18",
    shelf: "feature",
    title: "The Six-Flag War, Part 18",
    blurb: "Part Eighteen: The War of the North.",
    src: "/films/six-flag-war-part18.mp4",
    poster: "/films/six-flag-war-part18.jpg",
    runtime: 131.6,
  },
  {
    key: "six-flag-war-part19",
    shelf: "feature",
    title: "The Six-Flag War, Part 19",
    blurb: "Part Nineteen: The Eighth Flag.",
    src: "/films/six-flag-war-part19.mp4",
    poster: "/films/six-flag-war-part19.jpg",
    runtime: 81.0,
  },
  {
    key: "six-flag-war-part20",
    shelf: "feature",
    title: "The Six-Flag War, Part 20",
    blurb: "Part Twenty: The Seating Plan.",
    src: "/films/six-flag-war-part20.mp4",
    poster: "/films/six-flag-war-part20.jpg",
    runtime: 83.5,
  },
  {
    key: "six-flag-war-part21",
    shelf: "feature",
    title: "The Six-Flag War, Part 21",
    blurb: "Part Twenty-One: The Fishing Line.",
    src: "/films/six-flag-war-part21.mp4",
    poster: "/films/six-flag-war-part21.jpg",
    runtime: 81.9,
  },
  {
    key: "six-flag-war-part22",
    shelf: "feature",
    title: "The Six-Flag War, Part 22",
    blurb: "Part Twenty-Two: The Hump.",
    src: "/films/six-flag-war-part22.mp4",
    poster: "/films/six-flag-war-part22.jpg",
    runtime: 79.3,
  },
  {
    key: "six-flag-war-part23",
    shelf: "feature",
    title: "The Six-Flag War, Part 23",
    blurb: "Part Twenty-Three: The Wall.",
    src: "/films/six-flag-war-part23.mp4",
    poster: "/films/six-flag-war-part23.jpg",
    runtime: 83.5,
  },
  {
    key: "six-flag-war-part24",
    shelf: "feature",
    title: "The Six-Flag War, Part 24",
    blurb: "Part Twenty-Four: The Fall of the Hump.",
    src: "/films/six-flag-war-part24.mp4",
    poster: "/films/six-flag-war-part24.jpg",
    runtime: 79.5,
  },
  {
    key: "six-flag-war-part25",
    shelf: "feature",
    title: "The Six-Flag War, Part 25",
    blurb: "Part Twenty-Five: Friends of the Hump.",
    src: "/films/six-flag-war-part25.mp4",
    poster: "/films/six-flag-war-part25.jpg",
    runtime: 90.1,
  },
  {
    key: "six-flag-war-part26",
    shelf: "feature",
    title: "The Six-Flag War, Part 26",
    blurb: "Part Twenty-Six: Chaos.",
    src: "/films/six-flag-war-part26.mp4",
    poster: "/films/six-flag-war-part26.jpg",
    runtime: 79.8,
  },
  {
    key: "six-flag-war-part27",
    shelf: "feature",
    title: "The Six-Flag War, Part 27",
    blurb: "Part Twenty-Seven: The Failed Invasion.",
    src: "/films/six-flag-war-part27.mp4",
    poster: "/films/six-flag-war-part27.jpg",
    runtime: 79.8,
  },
  {
    key: "six-flag-war-part28",
    shelf: "feature",
    title: "The Six-Flag War, Part 28",
    blurb: "Part Twenty-Eight: Eight Against the Grey.",
    src: "/films/six-flag-war-part28.mp4",
    poster: "/films/six-flag-war-part28.jpg",
    runtime: 83.8,
  },
  {
    key: "six-flag-war-part29",
    shelf: "feature",
    title: "The Six-Flag War, Part 29",
    blurb: "Part Twenty-Nine: Back to the Wall.",
    src: "/films/six-flag-war-part29.mp4",
    poster: "/films/six-flag-war-part29.jpg",
    runtime: 65.7,
  },
  {
    key: "six-flag-war-part30",
    shelf: "feature",
    title: "The Six-Flag War, Part 30",
    blurb: "Part Thirty: Nine Flags.",
    src: "/films/six-flag-war-part30.mp4",
    poster: "/films/six-flag-war-part30.jpg",
    runtime: 71.5,
  },
  {
    key: "six-flag-war-part31",
    shelf: "feature",
    title: "The Six-Flag War, Part 31",
    blurb: "Part Thirty-One: Choosing Sides.",
    src: "/films/six-flag-war-part31.mp4",
    poster: "/films/six-flag-war-part31.jpg",
    runtime: 91.0,
  },
  {
    key: "six-flag-war-part32",
    shelf: "feature",
    title: "The Six-Flag War, Part 32",
    blurb: "Part Thirty-Two: The Nine-Flag War.",
    src: "/films/six-flag-war-part32.mp4",
    poster: "/films/six-flag-war-part32.jpg",
    runtime: 81.1,
  },
  {
    key: "six-flag-war-part33",
    shelf: "feature",
    title: "The Six-Flag War, Part 33",
    blurb: "Part Thirty-Three: The Price of Losing.",
    src: "/films/six-flag-war-part33.mp4",
    poster: "/films/six-flag-war-part33.jpg",
    runtime: 80.3,
  },
  {
    key: "six-flag-war-part34",
    shelf: "feature",
    title: "The Six-Flag War, Part 34",
    blurb: "Part Thirty-Four: Looking for an Opening.",
    src: "/films/six-flag-war-part34.mp4",
    poster: "/films/six-flag-war-part34.jpg",
    runtime: 70.3,
  },
  {
    key: "six-flag-war-part35",
    shelf: "feature",
    title: "The Six-Flag War, Part 35",
    blurb: "Part Thirty-Five: The Golden Cannonballs.",
    src: "/films/six-flag-war-part35.mp4",
    poster: "/films/six-flag-war-part35.jpg",
    runtime: 71.3,
  },
  {
    key: "six-flag-war-part36",
    shelf: "feature",
    title: "The Six-Flag War, Part 36",
    blurb: "Part Thirty-Six: The Smallest Friend.",
    src: "/films/six-flag-war-part36.mp4",
    poster: "/films/six-flag-war-part36.jpg",
    runtime: 80.2,
  },
  {
    key: "cannon-chase-short-film",
    shelf: "feature",
    title: "Cannon Chase: The Short Film",
    blurb: "A pickup, a cannon in the bed, and the longest night on the coast road.",
    src: "/films/cannon-chase-short-film.mp4",
    poster: "/films/cannon-chase-short-film.jpg",
    runtime: 96,
  },
  {
    key: "vibeverse-hype",
    shelf: "trailer",
    title: "The Vibe Verse",
    blurb: "Thirty seconds of everything. The trailer that started it all.",
    src: "/films/vibeverse-hype.mp4",
    poster: "/films/vibeverse-hype.jpg",
    runtime: 33,
  },
  {
    key: "cannon-chase-hype",
    shelf: "trailer",
    title: "Cannon Chase",
    blurb: "Load the cannon. Floor it. Do not look back.",
    src: "/films/cannon-chase-hype.mp4",
    poster: "/films/cannon-chase-hype.jpg",
    runtime: 29.6,
  },
  {
    key: "cannon-chase-space",
    shelf: "trailer",
    title: "Cannon Chase: In Space",
    blurb: "Same pickup, same cannon, no gravity.",
    src: "/films/cannon-chase-space.mp4",
    poster: "/films/cannon-chase-space.jpg",
    runtime: 37.6,
  },
  {
    key: "vibe-life-season-two-trailer",
    shelf: "trailer",
    title: "Vibe Life, Season Two (trailer)",
    blurb: "The egg hatched. Nib un-builds things, the Admiral's Frostwing march on the plaza, and it is snowing in Vibe City.",
    src: "/films/vibe-life-season-two-trailer.mp4",
    poster: "/films/vibe-life-season-two-trailer.jpg",
    runtime: 61.2,
  },
  {
    key: "vibe-life-season-one-trailer",
    shelf: "trailer",
    title: "Vibe Life, Season One (trailer)",
    blurb: "A robot wakes up on a beach, builds a lamp, and accidentally starts a colony. Then the Grand Inspector arrives with a clipboard.",
    src: "/films/vibe-life-season-one-trailer.mp4",
    poster: "/films/vibe-life-season-one-trailer.jpg",
    runtime: 65.0,
  },
  {
    key: "vibe-life-season-one-movie",
    shelf: "feature",
    title: "Vibe Life: Season One, the movie",
    blurb: "All seven episodes in one sitting, about nineteen minutes, with the new voice cast and Vibey's British robot voice.",
    // Three files played back to back: one 66 MB file stopped every publish
    // of the site from going out (Dec 4 2026), so keep each file under ~25 MB.
    src: "/films/vibe-life-season-one-movie-1.mp4",
    poster: "/films/vibe-life-season-one-movie.jpg",
    runtime: 1140.5,
    playlist: [
      { n: 1, runtime: 385.77 },
      { n: 2, runtime: 380.71 },
      { n: 3, runtime: 374.0 },
    ].map(({ n, runtime }) => ({
      key: `vibe-life-season-one-movie-${n}`,
      title: `Vibe Life: Season One, the movie (part ${n} of 3)`,
      blurb: "All seven episodes in one sitting.",
      src: `/films/vibe-life-season-one-movie-${n}.mp4`,
      poster: "/films/vibe-life-season-one-movie.jpg",
      runtime,
    })),
  },
  {
    key: "vibeverse-never-finished",
    shelf: "trailer",
    title: "Never Finished",
    blurb: "A city at sunset, a rocket on the pad, rainbow roads in the sky. No words, just the Vibe Verse.",
    src: "/films/vibeverse-never-finished.mp4",
    poster: "/films/vibeverse-never-finished.jpg",
    runtime: 48.5,
  },
  {
    key: "vibeverse-just-ask",
    shelf: "trailer",
    title: "Just Ask",
    blurb: "Karts across the sky, hoops in the Dome, a wingsuit over the city. Thirty-five seconds, flat out.",
    src: "/films/vibeverse-just-ask.mp4",
    poster: "/films/vibeverse-just-ask.jpg",
    runtime: 35.5,
  },
  {
    key: "vibeverse-action-reel",
    shelf: "trailer",
    title: "Action Reel",
    blurb: "Everything in the Vibe Verse that goes fast, falls far or blows up, cut together.",
    src: "/films/vibeverse-action-reel.mp4",
    poster: "/films/vibeverse-action-reel.jpg",
    runtime: 46.1,
  },
  {
    key: "golden-hour",
    shelf: "feature",
    title: "Golden Hour",
    blurb: "Vibey and Pip on Colony Beach at sunset, and the worst thing Vibey ever built. A Vibe Life short.",
    src: "/films/golden-hour.mp4",
    poster: "/films/golden-hour.jpg",
    runtime: 51.8,
  },
  reel("vibe-verse-trailer", "Vibe Verse: The Trailer", "Every world worth the trip, in about a minute and a half. Bring popcorn.", [
    { clip: "city", title: "Vibe City", line: "One town. Every door opens.", seconds: 7 },
    { clip: "kart", title: "Vibe Kart", line: "Somewhere, a banana peel waits.", seconds: 7 },
    { clip: "magician", title: "The Magician", line: "Say the word and the sky listens.", seconds: 7 },
    { clip: "oni", title: "Zombie Tag", line: "Run. They are slower than you. For now.", seconds: 7 },
    { clip: "drop-zero", title: "Drop Zero", line: "Jump first. Ask questions on the way down.", seconds: 7 },
    { clip: "san-palmas", title: "San Palmas", line: "Sun, sand and somebody else's car.", seconds: 7 },
    { clip: "trek", title: "The Final Frontier", line: "Space is big. Your ship is not.", seconds: 7 },
    { clip: "hoops", title: "Vibe Hoops", line: "Nothing but net. Mostly.", seconds: 7 },
  ]),
  reel("full-throttle", "Full Throttle", "A road movie with no plot, eight roads and absolutely no brakes.", [
    { clip: "rainbow-road", title: "Prism Skyway", line: "The road is made of light. Do not look down.", seconds: 7 },
    { clip: "cannon-run", title: "Cannon Chase", line: "Coast to coast, and the coast is clear.", seconds: 7 },
    { clip: "beck-road", title: "Beck Road", line: "Every bend has an opinion.", seconds: 7 },
    { clip: "fogcity", title: "Fog City", line: "You cannot see the hills. They can see you.", seconds: 7 },
    { clip: "dipsea", title: "The Dipsea", line: "Seven hundred steps and a view worth all of them.", seconds: 7 },
    { clip: "dunes", title: "The Dune Sea", line: "Nothing for miles. Floor it.", seconds: 7 },
    { clip: "run", title: "Run, Vibey, Run", line: "Our hero never stops. Not once.", seconds: 7 },
  ]),
  reel("strange-worlds", "Tales from the Verse", "A late-night anthology of mazes, mischief and one very suspicious house.", [
    { clip: "mort-maze", title: "Mort's Maze", line: "Every wall moved when you blinked.", seconds: 7 },
    { clip: "home-alone", title: "House Rules", line: "The house is yours. So are the traps.", seconds: 7 },
    { clip: "i-spy", title: "I Spy", line: "It is right in front of you.", seconds: 6 },
    { clip: "mars", title: "Mars College", line: "Class is in session, forty million miles away.", seconds: 6 },
    { clip: "summit", title: "Vibe Summit", line: "The air is thin. The view is not.", seconds: 7 },
    { clip: "vibequest", title: "VibeQuest", line: "A hero, a sword and far too many slimes.", seconds: 7 },
    { clip: "blob", title: "BLOB", line: "Eat or be eaten. Mostly eat.", seconds: 7 },
    { clip: "coil", title: "COIL", line: "It just keeps getting longer.", seconds: 7 },
    { clip: "agentocracy", title: "Agentocracy", line: "The robots have called an election.", seconds: 6 },
  ]),
];

/**
 * The flag wars are Kai's, however they were added: any six- or four-flag
 * entry is credited to him and shelved on Screen 1, so a new part dropped in
 * above lands downstairs without anybody having to remember.
 */
const partOf = (key: string): number | null => {
  if (key === "six-flag-war") return 1;
  const m = /^six-flag-war-part(\d+)$/.exec(key);
  return m ? Number(m[1]) : null;
};
for (const f of FILMS) {
  if (/^(six|four)-flag-war/.test(f.key)) {
    f.by ??= KAI;
    if (f.shelf === "feature" || !f.shelf) f.shelf = f.key.startsWith("six") ? "saga" : "kai";
  }
}
/** Every part of the Six-Flag War, in order. */
export const SAGA_PARTS: Film[] = FILMS.filter((f) => partOf(f.key) !== null).sort((a, b) => partOf(a.key)! - partOf(b.key)!);

/** The whole Six-Flag War as one film: every part back to back, no breaks. */
export const SAGA: Film = {
  key: "six-flag-war-saga",
  shelf: "saga",
  by: KAI,
  title: `The Six-Flag War, Parts 1 to ${SAGA_PARTS.length}`,
  blurb: `The whole saga so far, every part back to back with no breaks. About ${Math.round(SAGA_PARTS.reduce((t, f) => t + f.runtime, 0) / 60)} minutes: get the jumbo popcorn.`,
  src: SAGA_PARTS[0]?.src ?? "",
  poster: SAGA_PARTS[0]?.poster ?? "",
  runtime: SAGA_PARTS.reduce((t, f) => t + f.runtime, 0),
  playlist: SAGA_PARTS,
};

/** Vibe Life, Season One: all seven episodes back to back, no intermissions. */
export const VIBE_LIFE_PARTS: Film[] = FILMS.filter((f) => f.key.startsWith("vibe-life-ep"));
export const VIBE_LIFE_SEASON: Film = {
  key: "vibe-life-season-one",
  shelf: "feature",
  title: "Vibe Life, Season One (all seven episodes)",
  blurb: `First Light to The Final Draft, back to back with no breaks. About ${Math.round(VIBE_LIFE_PARTS.reduce((t, f) => t + f.runtime, 0) / 60)} minutes of Vibey, the crew and the Grand Inspector.`,
  src: VIBE_LIFE_PARTS[0]?.src ?? "",
  poster: VIBE_LIFE_PARTS[0]?.poster ?? "",
  runtime: VIBE_LIFE_PARTS.reduce((t, f) => t + f.runtime, 0),
  playlist: VIBE_LIFE_PARTS,
};

/**
 * The episode after this one in its series, for the "Next episode" button.
 * A series is a run of FILMS sharing a key prefix ending in "-ep<N>-". Pure.
 */
export function nextEpisode(key: string): Film | null {
  const m = /^(.*-ep)(\d+)-/.exec(key);
  if (!m) return null;
  const want = `${m[1]}${Number(m[2]) + 1}-`;
  return FILMS.find((f) => f.key.startsWith(want)) ?? null;
}

export interface PlaylistMoment {
  part: Film;
  index: number;
  /** Seconds into the part. */
  at: number;
  /** Where that is in the part's file. */
  fileAt: number;
}

/** Which part of a marathon is on at `at` seconds into it. Pure. */
export function playlistAt(film: Film, at: number): PlaylistMoment | null {
  const parts = film.playlist;
  if (!parts || parts.length === 0) return null;
  let t = Math.max(0, at);
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (t < p.runtime || i === parts.length - 1) {
      const a = Math.min(t, p.runtime);
      return { part: p, index: i, at: a, fileAt: (p.offset ?? 0) + a };
    }
    t -= p.runtime;
  }
  return null;
}

/**
 * Shorts: every world with a filmed card loop, as a one-scene reel. They are
 * in the library to pick, not in the programme, which would take all night.
 */
export const SHORTS: Film[] = Object.keys(FILMED)
  .sort()
  .map((clip) => {
    const w = worldByKey(clip);
    const title = w?.name ?? clip.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    const line = (w?.blurb ?? "").split(/(?<=[.!?])\s/)[0] ?? "";
    return { ...reel(`short:${clip}`, title, line, [{ clip, title, line, seconds: 15 }]), shelf: "short" as const };
  })
  .filter((f) => f.src);

/** Everything there is to watch: the programme, then the shorts. */
export const LIBRARY: Film[] = [SAGA, VIBE_LIFE_SEASON, ...FILMS, ...SHORTS];

/**
 * Each floor's programme, in order. Downstairs runs the flag wars (the
 * Six-Flag War as one marathon, no intermissions between parts); upstairs
 * runs the rest of the programme as it stands above.
 */
export const PROGRAMMES: Record<Floor, Film[]> = {
  // Downstairs: The Four-Flag War, then the whole Six-Flag War straight through.
  1: [...FILMS.filter((f) => floorOf(f) === 1 && partOf(f.key) === null), SAGA],
  2: FILMS.filter((f) => floorOf(f) === 2),
};
export const LIBRARIES: Record<Floor, Film[]> = {
  1: LIBRARY.filter((f) => floorOf(f) === 1),
  2: LIBRARY.filter((f) => floorOf(f) === 2),
};

/** Seconds of "next up" card between films. */
export const INTERMISSION = 20;

export interface Showing {
  film: Film;
  index: number;
  /** Seconds into the film, or into the intermission after it. */
  at: number;
  intermission: boolean;
  /** The film after this one (itself when there is only one). */
  next: Film;
  /** Seconds until the next film starts, while in intermission. */
  nextIn: number;
}

/** Where the programme is at a wall-clock time (seconds). Pure. */
export function showingAt(seconds: number, films: Film[] = FILMS): Showing {
  const cycle = films.reduce((s, f) => s + f.runtime + INTERMISSION, 0);
  let t = ((seconds % cycle) + cycle) % cycle;
  for (let i = 0; i < films.length; i++) {
    const f = films[i];
    const slot = f.runtime + INTERMISSION;
    if (t < slot) {
      const intermission = t >= f.runtime;
      return {
        film: f,
        index: i,
        at: intermission ? t - f.runtime : t,
        intermission,
        next: films[(i + 1) % films.length],
        nextIn: intermission ? slot - t : 0,
      };
    }
    t -= slot;
  }
  const f = films[0];
  return { film: f, index: 0, at: 0, intermission: false, next: films[1 % films.length], nextIn: 0 };
}
