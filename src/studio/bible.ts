/**
 * The Vibe Verse style bible: who everybody is on film, what they sound like,
 * and how a film of each kind looks and reads.
 *
 * One file, so a new episode, trailer or Daily does not have to rediscover
 * Vibey's voice id, the Pip orange or which font the subtitles use. The
 * studio's dump (`scripts/studio/dump.mts`) writes it out as JSON for the
 * recorder and the cutter; the game reads the same `CAST` colours.
 *
 * Voice ids are ElevenLabs ids from Jack's library (memory: vibe-life-voices).
 * Vibey is "British R2" and nothing else: Jack turned down the softer one as
 * "too girly" on Dec 3 2026.
 */
import { CAST, type CastId } from "@/city/story/cast";

export interface Voice {
  /** ElevenLabs voice id. */
  id: string;
  /** What the voice is, in a few words, for whoever casts the next one. */
  note: string;
  model?: "eleven_v4" | "eleven_v3";
}

export interface Player {
  name: string;
  /** Subtitle and name colour, from the game's own cast table. */
  color: string;
  voice?: Voice;
  /** How they are built on screen: a stage actor id, or the roster character. */
  body: string;
  /** One line on how they talk, so the writing stays in character. */
  manner: string;
}

const v = (id: string, note: string): Voice => ({ id, note, model: "eleven_v4" });

/** The speaking cast. Anybody without a voice is captioned only. */
export const PLAYERS: Partial<Record<CastId, Player>> = {
  vibey: { name: "Vibey", color: CAST.vibey.color, body: "stage:vibey (public/models/vibey.glb)", voice: v("EQC5zQOuq9t6MrkD0MPT", "British R2: dry, quick, a little metal"), manner: "Dry and understated, British, never a salesman. Says less than it knows." },
  pip: { name: "Pip", color: CAST.pip.color, body: "roster:pip", voice: v("XJ2fW4ybq7HouelYYGcL", "bright cartoon kid"), manner: "Asks the question everybody else was thinking. Fearless, quick." },
  scrap: { name: "Scrap", color: CAST.scrap.color, body: "roster:scrap", voice: v("wo6udizrrtpIxWGp2qJk", "gravelly tinkerer"), manner: "Grumbles, then builds the thing anyway." },
  toadstool: { name: "Toadstool", color: CAST.toadstool.color, body: "roster:toadstool", voice: v("3bMMFnv44fDwVPsFtKwZ", "small, excitable"), manner: "Excited about everything, slightly too loud." },
  cow: { name: "Cow", color: CAST.cow.color, body: "roster:Cow", voice: v("fGIZlgPQ75MMlvQ6WxgY", "slow, deep, kind"), manner: "Slow, literal, sincere." },
  pug: { name: "Pug", color: CAST.pug.color, body: "roster:Pug", voice: v("yZ3w1DL4ZAxIdOscv2t8", "eager little dog"), manner: "Wants one specific thing, usually a bone." },
  wizard: { name: "The Wizard", color: CAST.wizard.color, body: "roster:Wizard", voice: v("LvmvHEBEmMJBJw9UuhwO", "old, warm, theatrical"), manner: "Speaks in lessons, but knows it is doing it." },
  bones: { name: "Bones", color: CAST.bones.color, body: "roster:Pirate_Skeleton_Headless", voice: v("U4Y0Z2HmYcQYMkJB8hrg", "hollow pirate"), manner: "Cheerful about being dead." },
  dusty: { name: "Dusty", color: CAST.dusty.color, body: "roster:Cowboy_Male", voice: v("B5nXKjaYRMU7hmcu1Fhk", "slow drawl"), manner: "Unhurried, says howdy to buildings." },
  ovoid: { name: "Ovoid", color: CAST.ovoid.color, body: "roster:ovoid", voice: v("ocZQ262SsZb9RIxcQBOj", "strange and soft"), manner: "Speaks rarely and oddly." },
  inspector: { name: "The Grand Inspector", color: CAST.inspector.color, body: "stage:inspector", voice: v("erjfZbWOeOlXoejyglLN", "flat bureaucrat"), manner: "Never raises its voice. Everything is a form." },
  legion: { name: "Penguin Inspector", color: CAST.legion.color, body: "stage:penguin", voice: v("0m71kiyu84bdUcKDzG0L", "clipped, in unison"), manner: "Speaks in regulations." },
  frostbeak: { name: "General Frostbeak", color: CAST.frostbeak.color, body: "stage:frostbeak", voice: v("5hwrYfkFdtVsiDRs66iv", "icy commander"), manner: "Pompous, cold, loves a speech." },
  shimmer: { name: "Admiral Shimmer", color: CAST.shimmer.color, body: "stage:shimmer", voice: v("NXaTw4ifg0LAguvKuIwZ", "grand, theatrical"), manner: "Everything is a spectacle." },
  cinder: { name: "Captain Cinder", color: CAST.cinder.color, body: "stage:cinder", voice: v("wXZKk4EhEzHawTjXbicB", "hot-headed"), manner: "Short fuse, shorter sentences." },
  narrator: { name: "", color: CAST.narrator.color, body: "none", voice: v("jhBzyKbsdeM6F66SZCaK", "calm storyteller"), manner: "Rarely used. Jack dislikes ad-style narration: facts, deadpan, never hype." },
};

/** Colour grades, by name. ffmpeg filter chains applied after the frames are cut. */
export const LOOKS = {
  day: "eq=contrast=1.04:saturation=1.08",
  warm: "eq=contrast=1.05:saturation=1.12:gamma_r=1.03:gamma_b=0.96",
  golden: "eq=contrast=1.06:saturation=1.15:gamma_r=1.06:gamma_g=1.0:gamma_b=0.9",
  dawn: "eq=contrast=1.03:saturation=1.05:gamma_r=1.04:gamma_b=1.02",
  night: "eq=contrast=1.08:saturation=0.95:gamma_b=1.08:brightness=-0.02",
  cold: "eq=contrast=1.06:saturation=0.85:gamma_b=1.1",
  frozen: "eq=contrast=1.05:saturation=0.7:gamma_b=1.14",
  aurora: "eq=contrast=1.08:saturation=1.2:gamma_g=1.04",
  sepia: "colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131",
} as const;
export type Look = keyof typeof LOOKS;

/**
 * Fonts by role. Files live in `scripts/studio/fonts/` (OFL), so a film cuts
 * the same on any machine.
 */
export const FONTS = {
  /** The Vibe Life wordmark and episode titles. */
  title: "Fredoka SemiBold",
  /** Sci-fi accents: chapter numbers, the crawl's heading. */
  tech: "Oxanium SemiBold",
  /** Grand moments: the Inspector's notices, season cards. */
  epic: "Cinzel Bold",
  /** Subtitles: rounded, readable at phone size. */
  subtitle: "Fredoka SemiBold",
  /** Documentary captions (the flight films). */
  doc: "Instrument Serif",
  /** Loud action captions. */
  action: "Big Shoulders",
  /** Station boards, terminals. */
  mono: "JetBrains Mono",
} as const;

export interface Show {
  /** Frame size of the picture as filmed. Letterboxed to 16:9 on output when `bars`. */
  frame: [number, number];
  fps: number;
  bars: boolean;
  titleFont: string;
  subFont: string;
  /** Subtitle style: the speaker's name in their colour above the line, or the line alone. */
  names: boolean;
  /** End card second line. */
  credit: string;
  /** Default grade. */
  look: Look;
  /** Music bed level under dialogue, in dB below full. */
  duckDb: number;
}

const CREDIT = "World built by Jack and Kai Mielke";

/**
 * Film kinds. Jack's standing notes apply to every one: understated, no
 * hype narration or slogans, no em dashes in on-screen text, let the
 * footage carry it.
 */
export const SHOWS: Record<string, Show> = {
  /** The series: 2.39:1 scope, names in colour, Fredoka. */
  "vibe-life": { frame: [1280, 536], fps: 24, bars: true, titleFont: FONTS.title, subFont: FONTS.subtitle, names: true, credit: CREDIT, look: "warm", duckDb: 14 },
  /** The Daily: Vibey's log, 16:9, no names (one speaker). */
  daily: { frame: [1280, 720], fps: 24, bars: false, titleFont: FONTS.tech, subFont: FONTS.subtitle, names: false, credit: CREDIT, look: "day", duckDb: 12 },
  /** Trailers and reels for X: 16:9, title cards only. */
  trailer: { frame: [1280, 720], fps: 24, bars: false, titleFont: FONTS.action, subFont: FONTS.subtitle, names: false, credit: CREDIT, look: "day", duckDb: 10 },
  /** Short films (Deep Blue and friends): scope, documentary captions. */
  short: { frame: [1280, 544], fps: 24, bars: true, titleFont: FONTS.doc, subFont: FONTS.doc, names: false, credit: CREDIT, look: "day", duckDb: 14 },
};

/** Writing rules every script is checked against by the dump. */
export const RULES = [
  "No em dashes in anything a viewer reads or hears.",
  "No hype narration, taglines or slogans. Let the footage carry it.",
  "Vibey walks; it only floats once it has built something (Vibe Life canon).",
  "Credit: World built by Jack and Kai Mielke.",
  "Caricatures only for real people, never a cloned real voice.",
];
