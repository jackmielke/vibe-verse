import { describe, expect, it } from "vitest";
import { DECK, FIRSTS, ROOMS, STAR_DESK, UNKNOWN_DOOR_Z, boxes, roomAt, starSpot, weightless } from "@/city/lifestar/layout";
import { EXHIBITS, GAME6, bernoulli, boardAfter, fracText, makeCard, newNet, perceive, trainXor } from "@/city/lifestar/museum/exhibits";
import { startEliza } from "@/city/lifestar/museum/eliza";
import { LISTS, SEED_IDEAS, ideaText, validIdea } from "../../supabase/functions/vibe-stars/ideas.ts";

const solids = boxes();
const blocked = (x: number, y: number, z: number) => solids.some((b) => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ && b.base < y + 1.7 && b.height > y + 0.42);

describe("the museum in the Life Star", () => {
  it("has an exhibit for every first, in plain words", () => {
    for (const f of FIRSTS) {
      const ex = EXHIBITS[f.id];
      expect(ex, f.id).toBeTruthy();
      const words = [ex.who, ...ex.story, ex.quote?.text ?? "", ex.quote?.source ?? "", ex.caption ?? "", ex.note ?? ""].join(" ");
      expect(words, f.id).not.toMatch(/—/);
    }
  });

  it("runs the real ELIZA", async () => {
    const e = startEliza();
    expect(e.hello).toMatch(/I AM THE DOCTOR/);
    expect(await e.reply("Well, my boyfriend made me come here.")).toBe("YOUR BOYFRIEND MADE YOU COME HERE");
  });

  it("works out Ada's numbers and replays Deep Blue's last game", () => {
    expect(fracText(bernoulli(8)[8])).toBe("-1/30");
    const b = boardAfter(GAME6.length).join("");
    expect(b).toBe("r.k....rp..nb.p...b....p.p.n.p....PP.......Q.NB..P...PPPR.....K.");
  });

  it("teaches a perceptron left from right, and two layers XOR", () => {
    let s = 7;
    const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    let w = new Array(26).fill(0);
    let ok = 0;
    for (let i = 0; i < 80; i++) {
      const c = makeCard(rand);
      const r = perceive(w, c.px, c.right);
      w = r.w;
      if (i >= 60 && r.guess === c.right) ok++;
    }
    expect(ok).toBeGreaterThanOrEqual(18);
    let n = newNet(rand), err = 1;
    for (let i = 0; i < 5000; i++) ({ net: n, err } = trainXor(n));
    expect(err).toBeLessThan(0.02);
  });

  it("builds ideas only from the board", () => {
    for (const idea of SEED_IDEAS) expect(validIdea(idea)).toBe(true);
    expect(validIdea(["what_if", "robots", "paint", "the sky"])).toBe(false);
    expect(validIdea(["what_if", "robots", "paint"])).toBe(false);
    expect(ideaText(["what_if", "robots", "paint", "the_sky"])).toBe("What if robots could paint the sky?");
    for (const l of LISTS) expect(new Set(l.map((x) => x.id)).size).toBe(l.length);
  });

  it("opens the Unknown off the Playroom, weightless, with every star inside it", () => {
    expect(roomAt(STAR_DESK[0], STAR_DESK[1], STAR_DESK[2])).toBe("unknown");
    expect(weightless(60, 0, 84)).toBe(true);
    for (let x = ROOMS.zero.x1 - 2; x <= ROOMS.unknown.x0 + 2; x += 0.25) expect(blocked(x, DECK + 1, UNKNOWN_DOOR_Z), `door at ${x}`).toBe(false);
    for (let k = 0; k < 997; k += 13) {
      const p = starSpot("x", k);
      expect(roomAt(...p, 0), `star ${k}`).toBe("unknown");
    }
    for (const id of ["a", "b", "s-1", "m-zz"]) expect(roomAt(...starSpot(id), 0)).toBe("unknown");
  });
});
