/**
 * VIBE FM: the running order, the news, and that every line Vibey can say
 * has an mp3 behind it (a missing file is a silent gap on air, and nothing
 * else would notice).
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { LINES, hasLine, lineUrl, type LineId } from "@/radio/lines";
import { planBreak, partOfDay, RADIO_ENTRY } from "@/radio/show";
import { bucket, newsLines, summarise, type Today } from "@/radio/today";
import { ENTRIES } from "@/whatsnew/entries";

const quiet: Today = { day: "2026-12-04", visits: 0, guests: 0, crashes: 0, explosions: 0, jetCrashes: 0, landings: 0, races: 0, wishes: 0, busiest: null, worlds: [], live: true };
const busy: Today = { ...quiet, visits: 1843, guests: 212, crashes: 977, explosions: 41, jetCrashes: 5, races: 0, worlds: [{ key: "city", n: 1200 }, { key: "kart", n: 300 }], busiest: "city" };

describe("vibe fm", () => {
  it("has a voiced file for every line, and no line without text", () => {
    for (const id of Object.keys(LINES) as LineId[]) {
      expect(LINES[id].text.length, id).toBeGreaterThan(3);
      expect(LINES[id].text, id).not.toMatch(/—/);
      expect(existsSync(resolve("public", lineUrl(id).slice(1))), id).toBe(true);
    }
  });

  it("plays only songs that exist", () => {
    const list = JSON.parse(readFileSync("public/audio/playlist.json", "utf8")) as { tracks: Array<{ file: string }> };
    expect(list.tracks.length).toBeGreaterThanOrEqual(6);
    for (const t of list.tracks) expect(existsSync(resolve("public/audio", t.file)), t.file).toBe(true);
    for (const j of ["jingle-a", "jingle-b"]) expect(existsSync(`public/radio/${j}.mp3`)).toBe(true);
  });

  it("buckets numbers the way the lines are written", () => {
    expect([0, 3, 42, 420, 4200].map(bucket)).toEqual(["none", "few", "dozens", "hundreds", "thousands"]);
  });

  it("reads a quiet day as quiet and a busy day as news", () => {
    expect(newsLines(quiet)).toEqual(["news-in", "news-quiet"]);
    const n = newsLines(busy);
    expect(n[0]).toBe("news-in");
    expect(n).toContain("crash-hundreds");
    expect(n).toContain("visit-thousands");
    expect(n).toContain("busy-city");
    expect(n[n.length - 1]).toBe("news-out");
    expect(n.length).toBeLessThanOrEqual(7);
    for (const id of n) expect(hasLine(id), id).toBe(true);
  });

  it("sums the anonymous counters into today", () => {
    const t = summarise(
      [
        { day: "2026-12-04", world_key: "city", event: "visit", n: 5 },
        { day: "2026-12-04", world_key: "kart", event: "visit", n: 9 },
        { day: "2026-12-04", world_key: "city", event: "jet_crash", n: 2 },
        { day: "2026-12-04", world_key: "city", event: "jet_splash", n: 1 },
        { day: "2026-12-03", world_key: "city", event: "visit", n: 99 },
      ],
      "2026-12-04",
    );
    expect(t.visits).toBe(14);
    expect(t.jetCrashes).toBe(3);
    expect(t.busiest).toBe("kart");
  });

  it("reads the Daily Vibe once, not every few songs", () => {
    const heard = new Set<string>();
    const first = planBreak({ n: 1, hour: 9, today: busy, heard }).lines;
    expect(first).toContain("news-in");
    first.forEach((l) => heard.add(l));
    const again = planBreak({ n: 4, hour: 9, today: busy, heard }).lines;
    expect(again.some((l) => l.startsWith("news"))).toBe(false);
    expect(again.some((l) => l.startsWith("promo-"))).toBe(true);
    // A new story (the crashes went up a bucket) brings the news back.
    const later = planBreak({ n: 7, hour: 9, today: { ...busy, crashes: busy.crashes * 20 + 200 }, heard }).lines;
    expect(later.some((l) => l.startsWith("news-in"))).toBe(true);
  });

  it("opens with hello, then news, what's new and idents in turn", () => {
    const hello = planBreak({ n: 0, hour: 9, today: busy });
    expect(hello.jingle).toBe(true);
    expect(hello.lines.slice(0, 2)).toEqual(["id-tuned", "time-morning"]);
    expect(planBreak({ n: 1, hour: 9, today: busy }).lines).toContain("news-in");
    // Offline there is no news, just the station being itself.
    expect(planBreak({ n: 1, hour: 9, today: { ...busy, live: false } }).lines.some((l) => l.startsWith("news"))).toBe(false);
    const wn = planBreak({ n: 2, hour: 9, today: busy, recent: [RADIO_ENTRY, "the-daily"] }).lines;
    expect(wn).toEqual(["new-in", "new-radio", "wn-the-daily", "new-board"]);
    const later = planBreak({ n: 2, hour: 9, today: busy, recent: ["the-daily"] }).lines;
    expect(later).not.toContain("new-radio");
    const ident = planBreak({ n: 3, hour: 22, today: busy }).lines;
    expect(ident.some((l) => l.startsWith("id-"))).toBe(true);
    expect(ident.some((l) => l.startsWith("promo-"))).toBe(true);
  });

  it("greets the studio and the car, and never repeats a line in one break", () => {
    const s = planBreak({ n: 4, hour: 14, today: busy, studio: true, nextFile: "fleetwood-mac-dreams.mp3" });
    expect(s.lines[0]).not.toBe("news-in");
    expect(s.lines).toContain("studio-hello");
    expect(s.lines[s.lines.length - 1]).toBe("song-dreams");
    expect(planBreak({ n: 5, hour: 14, today: busy, car: true }).lines).toContain("car-in");
    for (let n = 0; n < 30; n++) {
      const { lines } = planBreak({ n, hour: n % 24, today: n % 2 ? busy : quiet, afterSong: true, nextFile: "vibefm-late-shift.mp3" });
      expect(new Set(lines).size).toBe(lines.length);
    }
    expect(partOfDay(3)).toBe("night");
  });

  it("is announced in What's New under the id the show looks for", () => {
    expect(ENTRIES.some((e) => e.id === RADIO_ENTRY)).toBe(true);
  });
});
