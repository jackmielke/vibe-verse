import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { WEATHERS } from "@/components/city/weather";
import { sharedWeatherRow, weatherFromRow } from "@/city/sharedWeather";

/*
 * Vibe City's God mode weather, holiday and sky button wrote their shared
 * rows with `void supabase.from("world_settings").upsert(...)`. A supabase-js
 * builder sends nothing until it is awaited or then'd, so for three weeks no
 * pick ever left the picker's page. These hold the fix in place.
 */
describe("shared world settings", () => {
  it("every God mode weather survives the shared row", () => {
    for (const w of WEATHERS) expect(weatherFromRow(sharedWeatherRow(w.kind, 0), 1)).toBe(w.kind);
  });

  it("fog and the Snack Storm are on the menu", () => {
    const kinds = WEATHERS.map((w) => w.kind);
    expect(kinds).toContain("fog");
    expect(kinds).toContain("snacks");
  });

  it("City writes world_settings only through putWorldSetting", () => {
    const src = readFileSync("src/pages/City.tsx", "utf8");
    expect(src).not.toMatch(/\.from\("world_settings"\)\s*\.upsert/);
    expect(src).toMatch(/putWorldSetting\("weather"/);
    expect(src).toMatch(/putWorldSetting\("time_mode"/);
    expect(src).toMatch(/putWorldSetting\("holiday"/);
  });

  it("putWorldSetting actually sends the request", async () => {
    const then = vi.fn((ok: (v: { error: null }) => void) => ok({ error: null }));
    const upsert = vi.fn(() => ({ then }));
    vi.doMock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({ upsert }) } }));
    const { putWorldSetting } = await import("@/city/worldSettings");
    await expect(putWorldSetting("weather", { kind: "fog", until: 1 })).resolves.toBe(true);
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(then).toHaveBeenCalled();
    vi.doUnmock("@/integrations/supabase/client");
  });
});
