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
}

export type Shelf = "feature" | "trailer" | "reel" | "short";
export const SHELVES: { key: Shelf; label: string }[] = [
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
    shelf: "feature",
    title: "The Four-Flag War",
    blurb: "A completely made-up history: four nations, one map, a very soggy treaty.",
    src: "/films/four-flag-war.mp4",
    poster: "/films/four-flag-war.jpg",
    runtime: 145.3,
  },
  {
    key: "six-flag-war",
    shelf: "feature",
    title: "The Six-Flag War, Parts 1 and 2",
    blurb: "Another completely made-up history: two lumpy continents, six nations, one very long staring contest.",
    src: "/films/six-flag-war.mp4",
    poster: "/films/six-flag-war.jpg",
    runtime: 181.1,
  },
  {
    key: "six-flag-war-parts3-4",
    shelf: "feature",
    title: "The Six-Flag War, Parts 3 and 4",
    blurb: "The saga goes on: Part Three, The Bill, and Part Four.",
    src: "/films/six-flag-war-parts3-4.mp4",
    poster: "/films/six-flag-war-parts3-4.jpg",
    runtime: 174.6,
  },
  {
    key: "six-flag-war-part5",
    shelf: "feature",
    title: "The Six-Flag War, Part 5",
    blurb: "Part Five of the saga: The Little Country.",
    src: "/films/six-flag-war-part5.mp4",
    poster: "/films/six-flag-war-part5.jpg",
    runtime: 114.0,
  },
  {
    key: "six-flag-war-part6",
    shelf: "feature",
    title: "The Six-Flag War, Part 6",
    blurb: "Part Six, the finale: The Ship's Current, the peace talks and Captain Harrow's medal.",
    src: "/films/six-flag-war-part6.mp4",
    poster: "/films/six-flag-war-part6.jpg",
    runtime: 198.1,
  },
  {
    key: "six-flag-war-part7",
    shelf: "feature",
    title: "The Six-Flag War, Part 7",
    blurb: "Part Seven: The Seventh Flag, as Vantoria goes to war over Cindera.",
    src: "/films/six-flag-war-part7.mp4",
    poster: "/films/six-flag-war-part7.jpg",
    runtime: 111.5,
  },
  {
    key: "six-flag-war-part8",
    shelf: "feature",
    title: "The Six-Flag War, Part 8",
    blurb: "Part Eight: The Failed Attack.",
    src: "/films/six-flag-war-part8.mp4",
    poster: "/films/six-flag-war-part8.jpg",
    runtime: 94.1,
  },
  {
    key: "six-flag-war-part9",
    shelf: "feature",
    title: "The Six-Flag War, Part 9",
    blurb: "Part Nine: The Whole Navy.",
    src: "/films/six-flag-war-part9.mp4",
    poster: "/films/six-flag-war-part9.jpg",
    runtime: 96.6,
  },
  {
    key: "six-flag-war-part10",
    shelf: "feature",
    title: "The Six-Flag War, Part 10",
    blurb: "Part Ten: The Harbour Deal.",
    src: "/films/six-flag-war-part10.mp4",
    poster: "/films/six-flag-war-part10.jpg",
    runtime: 85.6,
  },
  {
    key: "six-flag-war-part11",
    shelf: "feature",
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
export const LIBRARY: Film[] = [...FILMS, ...SHORTS];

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
