import { describe, expect, it } from "vitest";
import { autopilot, BADDIES, hurt, make, DEFAULT_SQUAD, drain, FRIENDIES, LEGENDS, levelJar, newGame, send, SQUAD_SIZE, STAGES, step, UNITS, type Game, type Kind } from "@/thing/game";

const LEGEND_SQUAD: Kind[] = ["sunny", "fluff", "boombox", "rex", "chill"];

function run(g: Game, seconds: number, play: (g: Game) => void) {
  for (let t = 0; t < seconds && !g.over; t += 1 / 30) {
    play(g);
    step(g, 1 / 30);
    drain(g);
  }
  return g;
}

describe("That's a Thing", () => {
  it("has six common friendies, two legendaries and seven bad vibes", () => {
    expect(FRIENDIES).toHaveLength(8);
    expect(LEGENDS).toEqual(["rex", "chill"]);
    expect(BADDIES).toHaveLength(9);
    for (const k of FRIENDIES) expect(UNITS[k].side).toBe("good");
    for (const k of BADDIES) expect(UNITS[k].side).toBe("bad");
    expect(DEFAULT_SQUAD).toHaveLength(SQUAD_SIZE);
    expect(LEGEND_SQUAD).toHaveLength(SQUAD_SIZE);
  });

  it("loses if you never send anybody", () => {
    const g = run(newGame(0, 7), 600, () => {});
    expect(g.over?.won).toBe(false);
  });

  // The first three stages fall to commons alone; the last three are where
  // the legendaries earn their keep.
  for (let s = 0; s < STAGES.length; s++) {
    const squad = s < 3 ? DEFAULT_SQUAD : LEGEND_SQUAD;
    it(`the autopilot clears ${STAGES[s].name} on several seeds`, () => {
      let wins = 0;
      const times: number[] = [];
      for (const seed of [1, 2, 3, 4, 5]) {
        const g = run(newGame(s, seed), 900, (g) => autopilot(g, squad));
        if (g.over?.won) {
          wins++;
          times.push(Math.round(g.over.time));
        }
      }
      console.log(STAGES[s].name, wins, times);
      expect(wins).toBeGreaterThanOrEqual(4);
    });
  }

  it("the last stage is led by King Gloom", () => {
    expect(STAGES[STAGES.length - 1].boss).toBe("king");
    const g = newGame(STAGES.length - 1, 3);
    g.fortHp = g.fortMax * 0.4;
    step(g, 1 / 30);
    expect(g.units.some((u) => u.kind === "king")).toBe(true);
  });

  it("Rattles pulls itself back together once, and Boo-Hoo shrugs off half a single hit", () => {
    const g = newGame(6, 1);
    const sk = make(g, "bones");
    hurt(g, sk, 9999, false);
    expect(sk.state).not.toBe("dead");
    expect(sk.hp).toBeGreaterThan(0);
    hurt(g, sk, 9999, false);
    expect(sk.state).toBe("dead");
    const gh = make(g, "boohoo");
    const full = gh.hp;
    hurt(g, gh, 40, false);
    expect(full - gh.hp).toBeCloseTo(20);
    hurt(g, gh, 40, true);
    expect(full - gh.hp).toBeCloseTo(60);
  });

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
