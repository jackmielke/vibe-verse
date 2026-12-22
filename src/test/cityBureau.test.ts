import { describe, expect, it } from "vitest";
import {
  DIRECTIVE_ORDER, HQ, LEDGER_KEY, OFFSET_S, RAID_S, TARGETS, TARGETS_PER_RAID, WARN_S,
  alongRoute, emptyLedger, forceOffset, heldKeys, mergeLedger, outcomeOf, planRaid, raidClock,
  routeLength, routeTo, sanitizeLedger, spotOf, stampRate, walkSpeed,
} from "@/city/bureau/layout";
import { scriptFor } from "@/city/bureau/comic";
import { warClock } from "@/city/snowwar/schedule";

const HOUR = 3600_000;
const raidStart = Date.UTC(2026, 11, 22, 9, 30);

describe("The Bureau Strikes: the clock", () => {
  it("raids at half past, never during the Snow War", () => {
    expect(raidClock(raidStart + 1000).phase).toBe("warning");
    expect(raidClock(raidStart + 1000).id).toBe(raidStart);
    expect(raidClock(raidStart + (WARN_S + 10) * 1000).phase).toBe("raid");
    expect(raidClock(raidStart + (WARN_S + RAID_S + 5) * 1000).phase).toBe("wrap");
    expect(raidClock(raidStart + 20 * 60_000).phase).toBe("quiet");
    for (let t = 0; t < HOUR; t += 15_000) {
      const at = raidStart + t;
      const busy = raidClock(at).phase !== "quiet";
      if (busy) expect(warClock(at).phase).toBe("quiet");
    }
    expect(OFFSET_S).toBe(1800);
  });

  it("?bureau pulls the next raid close", () => {
    const now = raidStart + 17 * 60_000;
    const off = forceOffset(now, null);
    const c = raidClock(now, off);
    expect(c.phase).toBe("warning");
    expect(c.left).toBeCloseTo(8, 0);
    expect(raidClock(now, forceOffset(now, "raid")).phase).toBe("raid");
    expect(raidClock(now, forceOffset(now, "wrap")).phase).toBe("wrap");
  });
});

describe("The Bureau Strikes: the plan", () => {
  it("is the same raid for everybody, and differs raid to raid", () => {
    const a = planRaid(raidStart);
    expect(planRaid(raidStart)).toEqual(a);
    expect(new Set(a.squads.map((s) => s.target)).size).toBe(TARGETS_PER_RAID);
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) seen.add(planRaid(raidStart + i * HOUR).directive);
    expect(seen.size).toBe(DIRECTIVE_ORDER.length);
    const keys = new Set<string>();
    for (let i = 0; i < 6; i++) keys.add(planRaid(raidStart + i * HOUR).squads.map((s) => s.target).join());
    expect(keys.size).toBeGreaterThan(4);
  });

  it("walks streets, not through blocks, and gets there in time", () => {
    const onStreet = (v: number) => Math.abs((((v + 180) % 40) + 40) % 40) < 0.01;
    for (const t of TARGETS) {
      const r = routeTo(t);
      expect(r[0]).toEqual({ x: HQ.x, z: HQ.z });
      const s = spotOf(t);
      expect(r[r.length - 1].x).toBeCloseTo(s.x);
      expect(r[r.length - 1].z).toBeCloseTo(s.z);
      // Every leg but the first and last runs along a street centreline.
      for (let i = 2; i < r.length - 1; i++) {
        const a = r[i - 1];
        const b = r[i];
        const alongX = Math.abs(a.z - b.z) < 0.01;
        const alongZ = Math.abs(a.x - b.x) < 0.01;
        expect(alongX || alongZ).toBe(true);
        if (alongX) expect(onStreet(a.z)).toBe(true);
        else expect(onStreet(a.x)).toBe(true);
      }
      expect(alongRoute(r, 1e6).done).toBe(true);
    }
    // Every squad of every raid arrives with over a minute left to stamp (lunch included).
    for (let i = 0; i < 200; i++) {
      const p = planRaid(raidStart + i * HOUR);
      for (const s of p.squads) {
        const arrive = s.leave + routeLength(routeTo(TARGETS[s.target])) / (walkSpeed(p.directive) * (s.boss ? 0.85 : 1)) + (p.directive === "lunch" ? 30 : 0);
        expect(arrive).toBeLessThan(RAID_S - 60);
      }
    }
  });

  it("two inspectors stamp a building well inside the raid, one alone is slower", () => {
    const two = 1 / stampRate(2, "rush", false);
    const one = 1 / stampRate(1, "rush", false);
    expect(two).toBeLessThan(one);
    expect(two).toBeLessThan(40);
    expect(1 / stampRate(3, "triplicate", false)).toBeGreaterThan(two);
    expect(stampRate(0, "rush", true)).toBe(0);
  });

  it("the Bureau wins with three of five on hold", () => {
    expect(outcomeOf(2)).toBe("city");
    expect(outcomeOf(3)).toBe("bureau");
  });
});

describe("The Bureau Strikes: the ledger", () => {
  it("keeps the latest mark per building and merges raid records", () => {
    const a = emptyLedger();
    a.marks.burj = { held: true, at: 100 };
    a.raids.push({ id: raidStart, directive: "rush", targets: ["burj"], stamped: ["burj"], freed: [], heldAtEnd: [], outcome: null, kos: 3 });
    const b = emptyLedger();
    b.marks.burj = { held: false, at: 200, by: "Kai" };
    b.raids.push({ id: raidStart, directive: "rush", targets: ["burj"], stamped: [], freed: [{ key: "burj", by: "Kai" }], heldAtEnd: [], outcome: "city", kos: 1 });
    const m = mergeLedger(a, b);
    expect(m.marks.burj).toEqual({ held: false, at: 200, by: "Kai" });
    expect(heldKeys(m)).toEqual([]);
    expect(m.raids).toHaveLength(1);
    expect(m.raids[0].freed).toEqual([{ key: "burj", by: "Kai" }]);
    expect(m.raids[0].outcome).toBe("city");
    expect(m.raids[0].kos).toBe(3);
    expect(mergeLedger(b, a).marks.burj.held).toBe(false);
  });

  it("throws away junk from the shared row", () => {
    const l = sanitizeLedger({
      marks: { burj: { held: true, at: 5 }, nope: { held: true, at: 1 }, arcade: { held: true, at: "x" } },
      raids: [{ id: 1, directive: "evil" }, { id: 2, directive: "lunch", targets: ["burj", "<script>"], freed: [{ key: "burj", by: "<b>Jack</b>" }] }],
    });
    expect(Object.keys(l.marks)).toEqual(["burj"]);
    expect(l.raids).toHaveLength(1);
    expect(l.raids[0].targets).toEqual(["burj"]);
    expect(l.raids[0].freed[0].by).toBe("bJackb");
    expect(sanitizeLedger("garbage")).toEqual(emptyLedger());
    expect(LEDGER_KEY).toBe("bureau");
  });
});

describe("The Bureau Report", () => {
  it("tells what really happened", () => {
    const r = {
      id: raidStart, directive: "lunch" as const, targets: ["burj", "heights", "arcade"], stamped: ["burj", "heights", "arcade"],
      freed: [{ key: "heights", by: "Kai" }], heldAtEnd: ["burj", "arcade"], outcome: "city" as const, kos: 9,
    };
    const s = scriptFor(r, ["burj"]);
    expect(s.directive).toContain("Mandatory Lunch");
    expect(s.stamped.text).toContain("Burj Vibe was stamped ON HOLD");
    expect(s.hero.text).toBe("Kai ripped the tape off Vibe Heights!");
    expect(s.ending.bureau).toBe(false);
    const won = scriptFor({ ...r, outcome: "bureau", freed: [] }, ["burj", "arcade"]);
    expect(won.ending.text).toContain("stay ON HOLD until somebody frees them");
    expect(won.hero.text).toContain("9 inspectors got knocked flat");
    expect(scriptFor(null, []).issue).toBe(0);
    for (const t of [s, won]) for (const v of Object.values(t)) expect(JSON.stringify(v)).not.toContain("\u2014");
  });
});
