import { describe, expect, it } from "vitest";

import { tooBig } from "../../supabase/functions/vibe-build/limits";

describe("Ask Vibey build size limit", () => {
  it("turns away rewrites of the whole Vibe Verse", () => {
    for (const p of [
      "make Vibe Verse but cooler",
      "Rebuild the whole site from scratch",
      "remake everything with better graphics",
      "rewrite the entire codebase in Svelte",
      "add a jetpack to all the worlds",
      "delete everything and start again",
      "clone Minecraft",
    ]) expect(tooBig(p), p).toBe(true);
  });

  it("lets Circus-sized and smaller asks through", () => {
    for (const p of [
      "Add a big top circus island with a lion you can ride and a knife throwing game",
      "make the zipline twice as fast",
      "replace the car in the kart game with a monster truck",
      "redesign the menu of the pool game",
      "put a lighthouse on the east edge of the whole island",
      "build a skate park next to Vibe Plaza",
    ]) expect(tooBig(p), p).toBe(false);
  });
});
