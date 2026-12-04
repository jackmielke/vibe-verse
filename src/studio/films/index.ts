/**
 * Every studio film. Add a film here and its scenes become playable through
 * `window.__cityStory.playCut(<scene id>)` on /city, which is how the
 * recorder films them.
 */
import type { Cut } from "@/city/story/script";
import type { Film } from "../film";
import { GOLDEN_HOUR } from "./golden-hour";

export const FILMS: Record<string, Film> = {
  [GOLDEN_HOUR.id]: GOLDEN_HOUR,
};

export const STUDIO_CUTS: Record<string, Cut> = Object.fromEntries(
  Object.values(FILMS).flatMap((f) => f.scenes.map((s) => [s.cut.id, s.cut])),
);
