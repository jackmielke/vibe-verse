import { describe, expect, it } from "vitest";
import { reducePresence } from "@/lib/whoOnline";
import { namesLine } from "@/online/OnlineBox";

describe("who's online", () => {
  it("leaves yourself out and keeps one line per person", () => {
    const list = reducePresence(
      {
        me: [{ name: "Jack", c: "a", w: "", t: 1 }],
        k1: [{ name: "Kai", c: "b", w: "", t: 2 }],
        k2: [{ name: "kai", c: "b", w: "Vibe City", t: 3 }],
        m: [{ name: "Mike", c: "c", w: "Snowline", t: 4 }],
        blank: [{ name: "  ", t: 5 }],
      },
      "me",
    );
    expect(list.map((p) => p.name)).toEqual(["kai", "Mike"]);
    expect(list[0].w).toBe("Vibe City");
  });

  it("says who in a few words", () => {
    const p = (name: string) => ({ id: name, name, c: "", w: "", t: 0 });
    expect(namesLine([p("Kai Mielke")])).toBe("Kai");
    expect(namesLine([p("Kai"), p("Mike")])).toBe("Kai, Mike");
    expect(namesLine([p("Kai"), p("Mike"), p("Ana")])).toBe("Kai +2");
  });
});
