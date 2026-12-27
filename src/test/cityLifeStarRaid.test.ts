import { describe, expect, it } from "vitest";
import { DECK, MOUTH, R, SEALED, type V3 } from "@/city/lifestar/layout";
import { BERTHS, ENDINGS, RAID, bonkAt, createBattle, inMouthAt, offHull, shipAt, twistOf, type Ending, type Ev } from "@/city/lifestar/raid";

/** Play one to the end. A player strafes behind the line; `rate` is how often a shot is on somebody. */
function play(seed: number, player: "none" | "watch" | "fight", rate = 0.35, hard = false) {
  const b = createBattle(seed, hard);
  const all: Ev[] = [];
  let r = seed % 997;
  const rand = () => (r = (r * 16807 + 11) % 2147483647) / 2147483647;
  for (let i = 0; i < 30 * 400; i++) {
    const me: V3 | null = player === "none" ? null : [Math.sin(i / 60) * 5, DECK, -96];
    all.push(...b.step(1 / 30, me));
    if (player === "fight" && me && i % 9 === 0 && b.list.length && rand() < rate) {
      const s = b.list[0];
      const d: V3 = [s.x - me[0], 0, s.z - me[2]];
      const n = Math.hypot(...d);
      if (b.fire([me[0], DECK + 1.5, me[2]], [me[0], DECK + 1.25, me[2]], [d[0] / n, 0, d[2] / n], 0.12)) all.push({ k: "spit", mine: true });
    }
    if (b.state().phase === "over") break;
  }
  return { b, all, end: b.state() };
}
const SEEDS = Array.from({ length: 60 }, (_, i) => 1766380000000 + i * 137731);

describe("the raid on the Life Star", () => {
  it("does not always end the same way", () => {
    const count = (p: "none" | "watch" | "fight") => {
      const c: Partial<Record<Ending, number>> = {};
      let secs = 0;
      for (const s of SEEDS) {
        const r = play(s, p);
        expect(r.end.phase).toBe("over");
        c[r.end.how!] = (c[r.end.how!] ?? 0) + 1;
        secs += r.end.t;
      }
      return { c, secs: secs / SEEDS.length };
    };
    const fight = count("fight");
    const none = count("none");
    if (process.env.RAID) console.log(JSON.stringify({ fight, none }));
    expect(Object.keys(fight.c).length).toBeGreaterThanOrEqual(3);
    expect(Object.keys(none.c).length).toBeGreaterThanOrEqual(3);
    expect(fight.c.lost ?? 0).toBeLessThan(SEEDS.length * 0.15);
    expect(none.c.lost ?? 0).toBeGreaterThan(SEEDS.length * 0.25);
    expect(none.c.lost ?? 0).toBeLessThan(SEEDS.length * 0.8);
    expect(fight.secs).toBeGreaterThan(55);
    expect(fight.secs).toBeLessThan(170);
    const seen = new Set([...Object.keys(fight.c), ...Object.keys(none.c)]);
    expect(seen.size).toBe(Object.keys(ENDINGS).length);
  });

  it("is fought by people who cannot aim", () => {
    let shots = 0, hits = 0;
    for (const s of SEEDS.slice(0, 12)) {
      const r = play(s, "watch");
      shots += r.end.shots;
      hits += r.end.hits;
    }
    expect(shots).toBeGreaterThan(300);
    expect(hits / shots).toBeLessThan(0.05);
  });

  it("flies the ships round the planet, never through it, and in at the mouth", () => {
    for (let i = 0; i < 3; i++) {
      let inside = false;
      for (let t = 0; t <= RAID.land; t += 0.02) {
        const s = shipAt(i, t)!;
        const off = offHull(s.p);
        if (off < 6 && s.p[2] > -R + 2) expect(inside || inMouthAt(s.p)).toBe(true);
        if (inMouthAt(s.p) && s.p[2] > -R - 12) inside = true;
        if (off < 3) expect(Math.hypot(s.p[0], s.p[1] - MOUTH.y)).toBeLessThan(MOUTH.r - 3);
      }
      const e = shipAt(i, 60)!;
      expect(e.p[0]).toBeCloseTo(BERTHS[i].x, 1);
      expect(e.p[2]).toBeCloseTo(BERTHS[i].z, 1);
    }
    for (let t = 0; t < 16; t += 0.05) expect(offHull(bonkAt(t)!)).toBeGreaterThan(-1);
  });

  it("sends the Green Hats out of the sealed doors, and wakes one you stand by", () => {
    const b = createBattle(SEEDS[0]);
    b.step(RAID.doors - 0.1, null);
    expect(b.bots.length).toBe(0);
    b.step(0.2, null);
    expect(b.bots.length).toBe(8);
    for (const q of b.bots) expect(SEALED.some((d) => Math.abs(q.x - d.x) < 3 && Math.abs(q.z - d.z) < 3)).toBe(true);
    b.jump(0);
    b.bots[0].nap = true;
    const ev = b.step(1.2, [b.bots[0].x + 1, DECK, b.bots[0].z]);
    expect(ev.some((e) => e.k === "wake")).toBe(true);
  });

  it("counts a friend's flower once", () => {
    const b = createBattle(SEEDS[1]);
    b.jump(1);
    b.step(2, null);
    const id = b.list[0].id;
    b.friendBloom(id);
    b.friendBloom(id);
    b.friendBloom(1.5);
    expect(b.state().blooms).toBe(1);
  });

  it("has a hard mode that is really harder", () => {
    const tally = (hard: boolean) => {
      let lost = 0, hits = 0;
      for (const s of SEEDS.slice(0, 30)) {
        const r = play(s, "fight", 0.35, hard);
        expect(r.end.phase).toBe("over");
        if (r.end.how === "lost") lost++;
        hits += r.end.hits;
      }
      return { lost, hits };
    };
    const easy = tally(false);
    const hard = tally(true);
    if (process.env.RAID) console.log(JSON.stringify({ easy, hard }));
    expect(hard.hits).toBeGreaterThan(easy.hits * 2);
    expect(hard.lost).toBeGreaterThan(easy.lost);
    // Harder, not hopeless: somebody fighting still wins most of them.
    expect(hard.lost).toBeLessThan(30 * 0.6);
  });

  it("deals every twist", () => {
    expect(new Set(Array.from({ length: 300 }, (_, i) => twistOf(1766380000000 + i * 7919))).size).toBe(7);
  });
});
