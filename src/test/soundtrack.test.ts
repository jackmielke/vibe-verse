import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { CUES, STINGERS, cueUrl } from "@/soundtrack/catalog";
import { cityCue, routeCue, type CityWhere } from "@/soundtrack/scene";

const pub = (url: string) => resolve(__dirname, "../../public", url.replace(/^\//, ""));

describe("soundtrack catalog", () => {
  it("every cue and stinger has its file", () => {
    for (const id of [...Object.keys(CUES), ...Object.keys(STINGERS)]) {
      expect(existsSync(pub(cueUrl(id as keyof typeof CUES))), id).toBe(true);
    }
  });
  it("a one-shot cue always hands over to a loop", () => {
    for (const c of Object.values(CUES)) {
      if (!c.loop) expect(c.then && CUES[c.then].loop, c.id).toBe(true);
    }
  });
});

describe("routeCue", () => {
  it("menus get the menu theme, worlds are left alone", () => {
    expect(routeCue("/")).toBe("menu-hub");
    expect(routeCue("/whats-new/")).toBe("menu-hub");
    expect(routeCue("/kart")).toBeNull();
    expect(routeCue("/city")).toBeNull();
  });
});

describe("cityCue", () => {
  const base: CityWhere = { x: 0, y: 1, z: 0, night: false, snowWar: false, safari: false, cinemaLobby: false, otherMusic: false };
  it("day and night in the streets", () => {
    expect(cityCue(base)).toBe("city-day");
    expect(cityCue({ ...base, night: true })).toBe("city-night");
  });
  it("areas", () => {
    expect(cityCue({ ...base, safari: true })).toBe("safari");
    expect(cityCue({ ...base, snowWar: true, safari: true })).toBe("snow-war");
    expect(cityCue({ ...base, cinemaLobby: true })).toBe("cinema-lobby");
    expect(cityCue({ ...base, y: -12 })).toBe("deep-blue");
    expect(cityCue({ ...base, y: -160 })).toBeNull(); // the Metro is not the sea
    expect(cityCue({ ...base, x: 820, z: -640, y: 241 })).toBe("space");
    expect(cityCue({ ...base, x: 330, z: -30, y: 121 })).toBe("city-day"); // Vibe Island is not space
  });
  it("steps aside for other music", () => {
    expect(cityCue({ ...base, otherMusic: true, safari: true })).toBeNull();
  });
});
