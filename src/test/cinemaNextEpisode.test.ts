import { describe, expect, it } from "vitest";
import { FILMS, nextEpisode } from "@/city/cinema/films";

describe("nextEpisode", () => {
  it("walks Vibe Life one episode at a time and stops after the last", () => {
    const eps = FILMS.filter((f) => f.key.startsWith("vibe-life-ep"));
    expect(eps.length).toBeGreaterThan(1);
    for (let i = 0; i < eps.length - 1; i++) expect(nextEpisode(eps[i].key)?.key).toBe(eps[i + 1].key);
    expect(nextEpisode(eps[eps.length - 1].key)).toBeNull();
  });
  it("ignores films that are not episodes", () => {
    expect(nextEpisode("six-flag-war-saga")).toBeNull();
  });
});
