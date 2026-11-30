/**
 * Vibe Life, the season: every episode's cuts in one table for Story Mode's
 * `playCut`, and the running order the edit reads.
 */
import type { Cut } from "../script";
import { EP1_CUTS, EP1_ORDER, hideEp1Props } from "./ep1";
import { EP2 } from "./ep2";
import { EP3 } from "./ep3";
import { EP4 } from "./ep4";
import { EP5 } from "./ep5";
import { EP6 } from "./ep6";
import { EP7 } from "./ep7";
import { hideSet } from "./set";
import type { Episode } from "./kit";

export const EPISODES: Episode[] = [EP2, EP3, EP4, EP5, EP6, EP7];

export const EP1_INFO = { n: 1, title: "First Light", order: EP1_ORDER };

export const SEASON_CUTS: Record<string, Cut> = Object.assign({}, EP1_CUTS, ...EPISODES.map((e) => e.cuts));

/** Hide every Vibe Life prop (before any cut plays; the cut dresses its own). */
export function hideSeason() {
  hideEp1Props();
  hideSet();
}
