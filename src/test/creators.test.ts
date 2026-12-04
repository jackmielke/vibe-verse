import { describe, expect, it } from "vitest";
import { allCreators, countMade, ROSTER } from "@/creators/roster";
import type { WhatsNewEntry } from "@/whatsnew";

const build = (id: string, by?: string): WhatsNewEntry => ({
  id, date: "2026-12-04", emoji: "🛠️", title: `Build ${id}`, body: "x", auto: true, route: "/city", ...(by ? { by } : {}),
});

describe("creators", () => {
  it("credits Kai with his films and paintings, from the cinema and the gallery", () => {
    const kai = ROSTER.find((c) => c.id === "kai")!;
    expect(kai.spotlight).toBe(true);
    const shelf = (t: string) => kai.shelves.find((s) => s.title === t)!.items;
    expect(shelf("Films").length).toBeGreaterThan(5);
    expect(shelf("Paintings").every((a) => a.credit?.startsWith("Kai Mielke"))).toBe(true);
  });

  it("files a build under the builder who asked for it", () => {
    const list = allCreators([build("a", "Jack Mielke"), build("b")]);
    const jack = list.find((c) => c.id === "jack")!;
    expect(jack.shelves[0].title).toBe("Built with Ask Vibey");
    expect(jack.shelves[0].items.map((m) => m.title)).toEqual(["Build a"]);
  });

  it("gives a new builder a profile from their builds alone", () => {
    const list = allCreators([build("c", "Robin Q"), build("d", "Robin Q")]);
    const robin = list.find((c) => c.name === "Robin Q")!;
    expect(robin.id).toBe("robin-q");
    expect(countMade(robin)).toBe(2);
    expect(list.filter((c) => c.id === "robin-q")).toHaveLength(1);
  });

  it("never puts an email on the page", () => {
    expect(JSON.stringify(allCreators())).not.toMatch(/@[a-z0-9-]+\.[a-z]/i);
  });
});
