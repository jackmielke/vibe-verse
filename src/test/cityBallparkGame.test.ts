import { describe, expect, it } from "vitest";
import { BALLPARK_R, FENCE, PLATE, WINDUP } from "@/city/ballpark/layout";
import { FIELD_SPOTS, GAME_EVERY, INNINGS, MAX_INNINGS, TEAMS, baseAt, gameAt, liveGame, nextGameIn, playGame } from "@/city/ballpark/game";
import { pitchPose, batPose, runPose } from "@/city/ballpark/figures";

describe("team games at the Vibe Ballpark", () => {
  it("are the Column Killers at the Vibe Signs", () => {
    expect(TEAMS.map((t) => t.name)).toEqual(["Column Killers", "Vibe Signs"]);
  });

  it("play whole, legal games that fit between first pitches", () => {
    for (let seed = 0; seed < 300; seed++) {
      const g = playGame(seed);
      expect(g.pas.length).toBeGreaterThan(8);
      expect(g.length).toBeLessThan(GAME_EVERY - 60);
      // Times run forward, outs never pass three, the score never goes down.
      let t = 0;
      for (const pa of g.pas) {
        expect(pa.t0).toBeGreaterThanOrEqual(t - 1e-9);
        t = pa.t0 + pa.dur;
        expect(pa.outsAfter).toBeLessThanOrEqual(3);
        expect(pa.outsAfter).toBeGreaterThanOrEqual(pa.outsBefore);
        expect(pa.scoreAfter[0]).toBeGreaterThanOrEqual(pa.scoreBefore[0]);
        expect(pa.scoreAfter[1]).toBeGreaterThanOrEqual(pa.scoreBefore[1]);
        expect(pa.inning).toBeLessThanOrEqual(MAX_INNINGS);
        // Runs scored match the runners who crossed the plate.
        const crossed = pa.moves.filter((m) => m.to >= 4 && !m.out).length;
        const runs = pa.scoreAfter[pa.half] - pa.scoreBefore[pa.half];
        if (pa.outsAfter < 3) expect(runs).toBe(crossed);
        if (pa.kind === "homer") expect(runs).toBeGreaterThanOrEqual(1);
        if (pa.hit) expect(["strikeout", "walk"]).not.toContain(pa.kind);
      }
      const last = g.pas[g.pas.length - 1];
      expect(g.final).toEqual(last.scoreAfter);
      // A regulation game goes at least three innings; a decided one ends the moment it is decided.
      expect(last.inning).toBeGreaterThanOrEqual(INNINGS);
      if (last.inning < MAX_INNINGS) expect(g.final[0]).not.toBe(g.final[1]);
    }
  });

  it("look the same to everybody at the same second", () => {
    const now = 1_766_400_000;
    const a = liveGame(now);
    const b = liveGame(now);
    expect(JSON.stringify(a && { ...a, game: null })).toBe(JSON.stringify(b && { ...b, game: null }));
    // Somewhere in every slot there is a game, and between them a countdown.
    let seen = 0;
    for (let t = now; t < now + GAME_EVERY; t += 30) if (liveGame(t)) seen++;
    expect(seen).toBeGreaterThan(5);
    expect(nextGameIn(now)).toBeLessThanOrEqual(GAME_EVERY + 30);
  });

  it("walks through a plate appearance: pitches, then the ball in play", () => {
    const g = playGame(42);
    const pa = g.pas.find((p) => p.hit)!;
    const during = gameAt(g, pa.t0 + 0.5);
    expect(during.stage).toBe("live");
    expect(during.pitch).toBe(0);
    const after = gameAt(g, pa.t0 + pa.dur - 0.5);
    expect(after.pitch).toBe(-1);
    expect(after.tPlay).toBeGreaterThan(0);
    expect(gameAt(g, g.length - 1).stage).toBe("final");
  });

  it("puts everybody on the island and inside the fence", () => {
    for (const [x, z] of FIELD_SPOTS) {
      expect(Math.hypot(x, z)).toBeLessThan(BALLPARK_R);
      expect(Math.hypot(x - PLATE.x, z - PLATE.z)).toBeLessThan(FENCE.cf);
    }
    for (let b = 0; b < 4; b++) expect(Math.hypot(...baseAt(b))).toBeLessThan(BALLPARK_R);
    expect(baseAt(1)[0]).toBeGreaterThan(PLATE.x);
    expect(baseAt(3)[0]).toBeLessThan(PLATE.x);
  });

  it("pitches with a real delivery: kick, the arm back and over the top, follow-through", () => {
    expect(pitchPose(0.42).legL).toBeGreaterThan(1.2);
    // Cocked behind at the stride, over the top at release, finished down and across.
    expect(Math.cos(pitchPose(0.74).armR)).toBeLessThan(0);
    expect(Math.sin(pitchPose(0.74).armR)).toBeLessThan(0);
    expect(Math.sin(pitchPose(1).armR)).toBeGreaterThan(0.8);
    expect(Math.cos(pitchPose(1.35).armR)).toBeGreaterThan(0.8);
    // Smooth: no jumps between frames, and back to set by the next windup.
    for (let u = 0; u < 3.2; u += 1 / 60) {
      const a = pitchPose(u);
      const b = pitchPose(u + 1 / 60);
      expect(Math.abs(b.armR - a.armR)).toBeLessThan(0.5);
      expect(Math.abs(b.legL - a.legL)).toBeLessThan(0.3);
    }
    const end = pitchPose(3.2);
    const start = pitchPose(0);
    expect(Math.cos(end.armR - start.armR)).toBeGreaterThan(0.99);
    expect(WINDUP).toBeGreaterThan(1.4);
    expect(batPose(1, true).twist).toBe(-batPose(1, false).twist);
    expect(runPose(Math.PI / 2).legL).toBe(-runPose(Math.PI / 2).legR);
  });
});
