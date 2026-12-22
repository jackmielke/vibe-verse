/**
 * Which cue belongs where. Pure, so it is tested without a browser.
 *
 * The rule of thumb: the soundtrack fills silence and never fights another
 * piece of music. Worlds that bring their own score (Vibe Kart, San Francisco,
 * the Magician, most of the arcade) are left alone; a route only gets a cue
 * here if it has nothing of its own.
 */
import type { CueId } from "./catalog";

/** Pages that are menus rather than worlds. */
const MENU_ROUTES = new Set([
  "/",
  "/game",
  "/games",
  "/worlds",
  "/whats-new",
  "/whatsnew",
  "/changelog",
  "/creators",
  "/builders",
  "/scores",
  "/scoreboard",
  "/passport",
  "/stamps",
  "/about",
  "/manifesto",
  "/future",
  "/characters",
  "/character-select",
]);

/**
 * The cue for a route, or null for silence. `/city` returns null here because
 * the city picks its own cue every frame from where the player is standing
 * (`cityCue`), and the open streets are deliberately silent.
 */
export function routeCue(pathname: string): CueId | null {
  const p = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  // Calm and quiet on every menu (Jack, Dec 4): no main theme fanfare, no
  // busy hub track. Loud music is for loud places.
  if (MENU_ROUTES.has(p)) return "calm";
  return null;
}

export interface CityWhere {
  x: number;
  y: number;
  z: number;
  /** The Snow War is on and the player is on its field. */
  snowWar: boolean;
  /** Inside the zoo's ring. */
  safari: boolean;
  /** Inside the cinema and not sat in front of a film. */
  cinemaLobby: boolean;
  /** Riding Hypernova: the coaster gets the city's sunny cue (Kai, Dec 20: "put the music on"). */
  coaster?: boolean;
  /**
   * Something else is playing music here: the Vibe Bowl's band, the opera,
   * the club, the arcade cabinets, the ashram's class, a film, a dance crowd,
   * the party bus. The soundtrack steps aside.
   */
  otherMusic: boolean;
}

/** The sky worlds over the city, from City.tsx: Moon, second Moon, Mars, Trader Joe's Galaxy. */
const SKY_WORLDS: Array<[number, number]> = [
  [360, -200],
  [-260, -240],
  [820, -640],
  [-780, 540],
  // The Life Star (src/city/lifestar/layout.ts).
  [-70, 450],
  // Planet Blueprint (src/city/blueprint/layout.ts).
  [-520, 120],
];

export function cityCue(w: CityWhere): CueId | null {
  if (w.otherMusic) return null;
  // The sea runs down to about -60 in Atlantis's crater. Far deeper is not sea
  // at all: the Metro is at -160 and the underworld at -300, so they stay quiet.
  if (w.y < -100) return null;
  if (w.y < -3) return "deep-blue";
  if (w.y > 100) {
    for (const [sx, sz] of SKY_WORLDS) {
      if (Math.hypot(w.x - sx, w.z - sz) < 140) return "space";
    }
  }
  if (w.coaster) return "city-day";
  if (w.snowWar) return "snow-war";
  if (w.safari) return "safari";
  // The cinema is quiet apart from its films (Jack, Dec 4): no lobby jazz.
  if (w.cinemaLobby) return null;
  /* The open streets stay quiet. They used to loop "Plaza Sunshine" and "Neon
     After Dark", and a beat under everything, everywhere, with no source you
     could walk up to, was the one sound Jack asked to have taken out (Dec 4).
     Music in the city now belongs to a place you can point at. The two cues
     stay in the catalog for films and the listening page. */
  return null;
}
