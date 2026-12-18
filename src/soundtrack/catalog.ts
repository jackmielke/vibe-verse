/**
 * The Vibe Verse soundtrack: every original cue, one list.
 *
 * All of it was composed for the Vibe Verse with ElevenLabs Music (flow
 * "Vibe Verse Soundtrack", Cy5MC1X6SGonGR2WakIy, Dec 2026) and is ours to
 * ship. The files live in `public/music/` and stream: nothing is fetched until
 * a cue is actually wanted, and then only that one file.
 *
 * Loops are cut so the end crossfades into the start on the beat, and every
 * file is loudness matched (-17 LUFS for loops), so `gain` is only a trim.
 *
 * Adding a cue is a file in `public/music/` and an entry here;
 * `src/test/soundtrack.test.ts` fails if an entry has no file.
 */

export type CueId =
  | "main-theme"
  | "menu-hub"
  | "calm"
  | "loader"
  | "city-day"
  | "city-night"
  | "safari"
  | "snow-war"
  | "cinema-lobby"
  | "space"
  | "deep-blue";

export type StingerId = "stinger-title" | "stinger-victory" | "stinger-suspense" | "stinger-outro";

export interface Cue {
  id: CueId;
  title: string;
  /** Where a player hears it, in player words, for the music panel. */
  where: string;
  /** Loops forever (area music) or plays once and hands over to `then`. */
  loop: boolean;
  then?: CueId;
  /** Per-cue trim so the quiet ambient cues and the brass sit at one level. */
  gain: number;
  /** Plays another cue's file (a softer use of the same recording). */
  file?: CueId;
}

export const CUES: Record<CueId, Cue> = {
  "main-theme": { id: "main-theme", title: "The Vibe Verse (Main Theme, take B)", where: "films, trailers and big moments (Jack picked take B, Dec 4)", loop: false, then: "menu-hub", gain: 0.7 },
  "menu-hub": { id: "menu-hub", title: "Every World at Once", where: "not playing anywhere right now (it was the menus)", loop: true, gain: 0.85 },
  /* What the menus and the character pickers play since Jack's note (Dec 4):
     "more peaceful and calm, and only loud if we go to a loud place". It is
     Low Orbit, the gentlest thing in the score, well under the other cues.
     Dec 18: still too loud on arrival for Jack, so 0.5 -> 0.3, and the first
     cue of a visit eases in over FIRST_FADE_S (director.ts). */
  calm: { id: "calm", title: "Low Orbit (soft)", where: "the front door, menus and Pick your vibe", loop: true, gain: 0.3, file: "space" },
  loader: { id: "loader", title: "Almost There", where: "loading screens", loop: true, gain: 0.85 },
  "city-day": { id: "city-day", title: "Plaza Sunshine", where: "not playing anywhere right now (it was the city streets by day)", loop: true, gain: 0.85 },
  "city-night": { id: "city-night", title: "Neon After Dark", where: "not playing anywhere right now (it was the city streets by night)", loop: true, gain: 0.85 },
  safari: { id: "safari", title: "Golden Giraffe", where: "Vibe Safari", loop: true, gain: 0.85 },
  "snow-war": { id: "snow-war", title: "March of the Frostwing", where: "the Snow War", loop: true, gain: 0.85 },
  "cinema-lobby": { id: "cinema-lobby", title: "Popcorn Swing", where: "not playing anywhere right now (it was the cinema lobby)", loop: true, gain: 0.85 },
  space: { id: "space", title: "Low Orbit", where: "the Moon, Mars and the sky worlds", loop: true, gain: 0.85 },
  "deep-blue": { id: "deep-blue", title: "The Deep Blue", where: "under the sea", loop: true, gain: 0.85 },
};

export const STINGERS: Record<StingerId, { id: StingerId; title: string }> = {
  "stinger-title": { id: "stinger-title", title: "Title Hit" },
  "stinger-victory": { id: "stinger-victory", title: "Victory" },
  "stinger-suspense": { id: "stinger-suspense", title: "Suspense" },
  "stinger-outro": { id: "stinger-outro", title: "Outro" },
};

export const cueUrl = (id: CueId | StingerId): string => {
  const file = (CUES as Record<string, Cue | undefined>)[id]?.file ?? id;
  return `/music/${file}.mp3`;
};
