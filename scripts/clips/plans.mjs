/** The catalog as a world-film plan book: FILM_PLANS=scripts/clips/plans.mjs */
import { CLIPS } from "./catalog.mjs";
import { DEFAULTS } from "./lib.mjs";

export { DEFAULTS };
export const PLANS = Object.fromEntries(CLIPS.filter((c) => c.plan).map((c) => [c.id, c.plan]));
