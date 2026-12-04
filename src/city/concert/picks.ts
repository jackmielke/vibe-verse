/**
 * One-tap music at the Vibe Bowl: playlists anybody can start without
 * pasting a link or signing in to anything. Each is a Spotify link run
 * through the same parser as a pasted one, so a bad entry is dropped, never
 * framed.
 *
 * JACK_PICKS is Jack's own Spotify. Add a playlist by pasting its share link
 * (Share, Copy link to playlist) as a new line. STATIONS are Spotify's own
 * public playlists, there so the shelf is never empty.
 */
import { parseSpotify, type SpotifyPick } from "./spotify";

export interface Shelf {
  title: string;
  /** Short line under the title. */
  note?: string;
  link: string;
  emoji: string;
}

export const JACK_PICKS: Shelf[] = [
  // { title: "Late night drive", emoji: "🌙", link: "https://open.spotify.com/playlist/..." },
];

export const STATIONS: Shelf[] = [
  { title: "Today's Top Hits", emoji: "🔥", link: "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M" },
  { title: "lofi beats", emoji: "☕", link: "https://open.spotify.com/playlist/37i9dQZF1DWWQRwui0ExPn" },
  { title: "Rock Classics", emoji: "🎸", link: "https://open.spotify.com/playlist/37i9dQZF1DWXRqgorJj26U" },
  { title: "RapCaviar", emoji: "🎤", link: "https://open.spotify.com/playlist/37i9dQZF1DX0XUsuxWHRQd" },
];

export function shelfPick(s: Shelf): SpotifyPick | null {
  return parseSpotify(s.link);
}

/** The shelves with anything on them, entries that do not parse removed. */
export function shelves(): { title: string; items: (Shelf & { pick: SpotifyPick })[] }[] {
  const clean = (list: Shelf[]) =>
    list.flatMap((s) => {
      const pick = shelfPick(s);
      return pick ? [{ ...s, pick }] : [];
    });
  return [
    { title: "Jack's picks", items: clean(JACK_PICKS) },
    { title: "Stations", items: clean(STATIONS) },
  ].filter((s) => s.items.length > 0);
}
