import { describe, expect, it } from "vitest";
import { autopilot, drain, FRIENDIES, levelJar, newGame, send, STAGES, step, UNITS, type Game } from "@/thing/game";

function run(g: Game, seconds: number, play: (g: Game) => void) {
  for (let t = 0; t < seconds && !g.over; t += 1 / 30) {
    play(g);
    step(g, 1 / 30);
    drain(g);
  }
  return g;
}

describe("That's a Thing", () => {
  it("has three friendies and three bad vibes", () => {
    expect(FRIENDIES).toHaveLength(3);
    expect(Object.values(UNITS).filter((u) => u.side === "bad")).toHaveLength(3);
  });

  it("loses if you never send anybody", () => {
    const g = run(newGame(0, 7), 600, () => {});
    expect(g.over?.won).toBe(false);
  });

  for (let s = 0; s < STAGES.length; s++) {
    it(`the autopilot clears ${STAGES[s].name} on several seeds`, () => {
      let wins = 0;
      const times: number[] = [];
      for (const seed of [1, 2, 3, 4, 5]) {
        const g = run(newGame(s, seed), 900, autopilot);
        if (g.over?.won) {
          wins++;
          times.push(Math.round(g.over.time));
        }
      }
      console.log(STAGES[s].name, wins, times);
      expect(wins).toBeGreaterThanOrEqual(4);
    });
  }

  it("spending checks the wallet and the cooldown", () => {
    const g = newGame(0, 1);
    g.vibes = 1000;
    expect(send(g, "sunny")).toBe(true);
    expect(send(g, "sunny")).toBe(false); // cooling down
    g.vibes = 10;
    expect(send(g, "fluff")).toBe(false);
    expect(levelJar(g)).toBe(false);
  });

  it("knocks a unit back as it loses health", () => {
    const g = newGame(0, 1);
    g.nextSpawn = 999;
    g.vibes = 1000;
    send(g, "fluff");
    const f = g.units[0];
    f.x = 200;
    let knocked = false;
    for (let i = 0; i < 2000 && f.state !== "dead"; i++) {
      if (i % 90 === 0 && g.units.filter((u) => u.side === "bad").length < 3) {
        g.nextSpawn = 0;
      }
      step(g, 1 / 30);
      if (drain(g).some((e) => e.k === "knock" && e.side === "good")) knocked = true;
      if (g.over) break;
    }
    expect(knocked).toBe(true);
  });
});
