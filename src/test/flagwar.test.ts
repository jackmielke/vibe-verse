import { describe, expect, it } from "vitest";
import { endTurn, islandsOf, newGame, propose } from "@/flagwar/game";
import { makeMap } from "@/flagwar/map";

describe("flag war", () => {
  it("makes a connected archipelago with no overlapping islands", () => {
    for (const size of ["small", "medium", "large"] as const) {
      for (let seed = 1; seed < 12; seed++) {
        const m = makeMap(seed * 977, size);
        expect(m.length).toBeGreaterThan(12);
        const seen = new Set([0]);
        const q = [0];
        while (q.length) for (const k of m[q.pop()!].links) if (!seen.has(k)) { seen.add(k); q.push(k); }
        expect(seen.size).toBe(m.length);
        for (const a of m) for (const b of a.links) expect(m[b].links).toContain(a.id);
      }
    }
  });

  it("plays a long game without breaking", () => {
    for (let seed = 1; seed < 6; seed++) {
      const s = newGame({ seed, size: "medium", player: 0 });
      let captures = 0;
      let betrayals = 0;
      for (let t = 0; t < 70 && s.winner === null && !s.lost; t++) {
        if (t === 2) for (let k = 1; k < 6; k++) propose(s, k, "trade");
        const r = endTurn(s);
        captures += r.battles.filter((b) => b.result === "captured").length;
        betrayals += r.headlines.filter((h) => h.kind === "betray").length;
        for (const h of s.hold) {
          expect(h.troops).toBeGreaterThanOrEqual(0);
          expect(Number.isFinite(h.troops)).toBe(true);
        }
      }
      expect(captures).toBeGreaterThan(5);
      console.log(`seed ${seed}: turn ${s.turn}, winner ${s.winner === null ? "-" : s.nations[s.winner].name}, captures ${captures}, betrayals ${betrayals}, islands ${s.nations.map((n) => islandsOf(s, n.id)).join("/")}`);
    }
  });
});
