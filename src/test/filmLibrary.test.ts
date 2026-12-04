import { describe, expect, it } from "vitest";
import { nextInRow, prevInRow, VISIBLE_ROWS, isSlot } from "@/films/library";

describe("film library previous / next", () => {
  it("steps through Vibe Life episodes and stops at the ends", () => {
    expect(nextInRow("vibe-life-ep1-first-light")?.key).toBe("vibe-life-ep2-everyones-a-builder");
    expect(prevInRow("vibe-life-ep2-everyones-a-builder")?.key).toBe("vibe-life-ep1-first-light");
    expect(prevInRow("vibe-life-ep1-first-light")).toBeNull();
    expect(nextInRow("vibe-life-ep7-the-final-draft")).toBeNull();
  });
  it("steps through the Six-Flag War parts but not into Four-Flag War", () => {
    expect(nextInRow("six-flag-war")?.key).toBe("six-flag-war-part2");
    expect(prevInRow("six-flag-war-part2")?.key).toBe("six-flag-war");
    const last = VISIBLE_ROWS.find((r) => r.key === "kai")!.items.filter((i) => !isSlot(i) && /part\d+$/.test(i.key)).pop()!;
    expect(nextInRow(last.key)).toBeNull();
    expect(prevInRow("four-flag-war")).toBeNull();
  });
  it("walks a row of trailers in order", () => {
    expect(nextInRow("vibeverse-never-finished")?.key).toBe("vibeverse-just-ask");
    expect(prevInRow("vibeverse-just-ask")?.key).toBe("vibeverse-never-finished");
  });
});
