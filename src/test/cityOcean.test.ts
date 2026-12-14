/**
 * The sea's terrain is written twice — once in TypeScript, once in GLSL — and
 * the whole design depends on the two agreeing.
 *
 * The sand mesh is built on the CPU from `bedHeight`, the player walks on
 * `beachHeightAt`, and every water fragment decides whether it is water at all
 * by evaluating the same function in the shader. Let those drift and the
 * failure is not a crash: it is water lapping a metre inland of the sand, or a
 * ring of seabed showing through the surf, and nothing in a build or a
 * typecheck says a word about it.
 *
 * So the constants are checked against the emitted shader source, and the
 * shape of the profile is checked against what a beach is supposed to be.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { CITY_HALF, bedHeight, shoreDist, beachHeightAt, waterBedHeight, islandBed, seaSurfaceAt, SEA_ISLANDS } from "@/city/ocean";
import { ZOO_AT, ZOO_R, GY as ZOO_GY } from "@/city/zoo/layout";

const src = readFileSync(join(process.cwd(), "src", "city", "ocean.ts"), "utf8");

/** Points all the way round the coast, at a spread of distances offshore. */
function ring(offset: number, count = 64) {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    // Walk out along the ray until shoreDist reaches `offset`. The p-norm is
    // monotonic along a ray, so bisection always converges.
    let lo = 1;
    let hi = 4000;
    for (let k = 0; k < 60; k++) {
      const mid = (lo + hi) / 2;
      if (shoreDist(Math.cos(a) * mid, Math.sin(a) * mid) < offset) lo = mid;
      else hi = mid;
    }
    const r = (lo + hi) / 2;
    pts.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return pts;
}

describe("the ocean's terrain", () => {
  it("keeps the city plate dry, so no water is ever drawn over downtown", () => {
    for (const [x, z] of [[0, 0], [100, 0], [0, -140], [120, 120], [-170, 20]]) {
      expect(shoreDist(x, z)).toBeLessThan(0);
      expect(bedHeight(x, z)).toBeGreaterThan(0.5);
    }
  });

  it("meets the asphalt flush and rises into a berm", () => {
    for (const [x, z] of ring(0.05)) {
      // Flush at the plate edge: any step here is a kerb the player trips on.
      expect(bedHeight(x, z)).toBeLessThan(0.05);
    }
    // Somewhere on every stretch of beach there is a crest to stand on.
    const crests = ring(0.05).map(([x, z], i) => {
      const a = Math.atan2(z, x);
      let best = 0;
      for (let s = 0; s < 40; s += 0.5) {
        const px = Math.cos(a) * (Math.hypot(x, z) + s);
        const pz = Math.sin(a) * (Math.hypot(x, z) + s);
        if (shoreDist(px, pz) > 0) best = Math.max(best, bedHeight(px, pz));
      }
      return { i, best };
    });
    for (const c of crests) expect(c.best).toBeGreaterThan(0.35);
    for (const c of crests) expect(c.best).toBeLessThan(1.6);
  });

  it("drops away under the waterline and keeps dropping", () => {
    for (const [x, z] of ring(0.05, 16)) {
      const a = Math.atan2(z, x);
      const r = Math.hypot(x, z);
      const at = (s: number) => bedHeight(Math.cos(a) * (r + s), Math.sin(a) * (r + s));
      // An island's shoal rises out of the floor on purpose (SEA_ISLANDS);
      // this is about the open bed, so skip the bearings that cross one.
      const crosses = [90, 200, 600].some((s) => islandBed(Math.cos(a) * (r + s), Math.sin(a) * (r + s)) > -60);
      if (crosses) continue;
      // Sampled well past the widest possible beach (30 m mean, up to 68%
      // modulation) so these are all genuinely offshore.
      expect(at(90)).toBeLessThan(-1);
      expect(at(200)).toBeLessThan(at(90));
      expect(at(600)).toBeLessThan(at(200));
      expect(at(2000)).toBeGreaterThan(-200); // still a seabed, not a pit
    }
  });

  it("gives the player the berm to walk on and nothing else", () => {
    // Inside the city the ordinary y=0 plate has to win, or every street
    // within 30 m of the coast picks up a phantom slope.
    expect(beachHeightAt(0, 0)).toBeNull();
    expect(beachHeightAt(150, 20)).toBeNull();
    // Far out to sea it must also decline, so nobody stands on the seabed.
    expect(beachHeightAt(900, 0)).toBeNull();
    let walked = 0;
    for (const [x, z] of ring(6, 48)) {
      const h = beachHeightAt(x, z);
      expect(h).not.toBeNull();
      expect(h!).toBeGreaterThanOrEqual(0);
      expect(h!).toBeLessThan(2);
      walked++;
    }
    expect(walked).toBe(48);
  });

  it("never lets the sea round the back of the dune", () => {
    // The swash raises local sea level by 0.3 m anywhere near the coast, and
    // the berm comes back down to road level where it meets the asphalt — so
    // without a barrier the sea appears at the kerb with a metre of dune
    // between it and the ocean. Everywhere on the landward side of the crest,
    // the water has to be looking at high ground.
    for (const [x, z] of ring(0.05, 48)) {
      const a = Math.atan2(z, x);
      const r = Math.hypot(x, z);
      const at = (s: number) => [Math.cos(a) * (r + s), Math.sin(a) * (r + s)] as const;
      // Walk out to the crest, checking as we go.
      let crest = 0;
      let crestAt = 0;
      for (let s = 0; s < 60; s += 0.25) {
        const h = bedHeight(...at(s));
        if (h > crest) { crest = h; crestAt = s; }
      }
      expect(crest).toBeGreaterThan(0.35);
      for (let s = 0.25; s < crestAt; s += 0.25) {
        expect(waterBedHeight(...at(s))).toBeGreaterThan(0.35);
      }
      // And seaward of the crest the seal must not lift the bed at all, or it
      // would push the waterline out to sea.
      const far = at(crestAt + 25);
      expect(waterBedHeight(...far)).toBeCloseTo(bedHeight(...far), 6);
    }
  });

  it("does not bury the corner blocks in sand", () => {
    // The coast is a p=16 norm, which trims the plate's corners. Push that
    // exponent down and the sand climbs over the outermost block at each
    // corner instead of stopping at the kerb; 174 m is that block's outer
    // face (grid 9 x 40 m pitch, 28 m blocks).
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const s = shoreDist(sx * 174, sz * 174);
        // Either the corner is still inside the plate (the usual case), or the
        // sand has only just started and is still ankle-height.
        if (s > 0) expect(bedHeight(sx * 174, sz * 174)).toBeLessThan(0.5);
        else expect(s).toBeLessThan(0);
      }
    }
    expect(CITY_HALF).toBe(180);
  });
});

describe("the seabed you can dive to", () => {
  /**
   * Everything below the waterline used to be unreachable, so it did not
   * matter that the seabed MESH stopped a long way short of where `bedHeight`
   * keeps descending. Diving made it matter: swim past the last ring, aim
   * down, sink twelve metres and land — standing, solidly — on nothing at all,
   * because the floor existed for the physics and had no geometry to draw.
   *
   * The mesh is built from a list of `shoreDist` parameters, so the check is
   * on how far out that list goes.
   */
  const shelfEnd = (() => {
    const m = src.match(/for \(let s = 210; s <= (\d+); s \+= [^)]*\) sandRadii\.push\(s\);/);
    return m ? Number(m[1]) : 0;
  })();

  it("draws a seabed as far out as a swimmer can realistically get", () => {
    expect(shelfEnd).toBeGreaterThanOrEqual(700);
  });

  it("covers the water that is deep enough to dive in", () => {
    // Anywhere with more than a couple of metres over it, within the shelf,
    // has to have something under it to look at.
    for (const [x, z] of ring(shelfEnd - 20)) {
      // The Wilds is a whole land out there, not water to dive in.
      if (islandBed(x, z) > -6) continue;
      expect(-bedHeight(x, z)).toBeGreaterThan(2);
    }
  });

  it("keeps descending past the shelf rather than flattening out", () => {
    // The far edge is a cut-off, not a bottom — asserted so nobody 'fixes'
    // the gap by clamping the analytic bed and quietly creating a glass floor
    // in the middle of the ocean.
    const a = ring(600, 8).map(([x, z]) => bedHeight(x, z));
    const b = ring(900, 8).map(([x, z]) => bedHeight(x, z));
    for (let i = 0; i < a.length; i++) expect(b[i]).toBeLessThan(a[i]);
  });
});

describe("the city's shaders", () => {
  // Every GLSL literal under src/city, not just the ocean's. The narrower
  // version of this check lives in starfleet-shaders.test.ts and watches only
  // the directory the first accident happened in; the backtick trap has since
  // caught two more files, both of them here.
  const cityFiles = readdirSync(join(process.cwd(), "src", "city"))
    .filter((f) => f.endsWith(".ts"))
    .map((f) => readFileSync(join(process.cwd(), "src", "city", f), "utf8"));
  const shaders = cityFiles.flatMap((text) =>
    [...text.matchAll(/\/\* glsl \*\/\s*`([\s\S]*?)\n\s*`/g)].map((m) => m[1]),
  );

  it("declares some", () => {
    expect(shaders.length).toBeGreaterThan(2);
  });

  it("never puts a backtick inside a GLSL template literal", () => {
    // A stray backtick ends the string early and the parse errors land a
    // hundred lines away from the cause. It has happened twice in this repo.
    for (const g of shaders) expect(g.includes("`")).toBe(false);
  });

  it("balances braces in every shader", () => {
    for (const g of shaders) {
      const opens = (g.match(/{/g) ?? []).length;
      const closes = (g.match(/}/g) ?? []).length;
      expect(opens).toBe(closes);
    }
  });

  it("uses the same terrain constants as the TypeScript", () => {
    const terrain = shaders.find((g) => g.includes("float bedHeight"));
    expect(terrain).toBeDefined();
    // Every coefficient that decides where the water's edge is. If you retune
    // one of these in TS and not here, the sea stops meeting the sand.
    for (const frag of [
      "0.081", "0.043", "1.2", // scallop
      "0.037", "0.094", "2.1", "0.9",
      "0.026", "4.3", "0.7",
      "0.34", "0.0121", "0.0074", "0.6", // beachWidth
      "0.22", "0.0053", "0.0169", "2.4",
      "0.12", "0.0281", "5.1",
      "16.0", "0.0625", // the p-norm
      "1.6", "60.0", "0.045", // the shelf
      "1.43", "0.3", // the berm
      "0.44", // the dune seal
    ]) {
      expect(terrain!.includes(frag), `shader is missing ${frag}`).toBe(true);
    }
    // Read as SOURCE, so this asserts the shader interpolates the TypeScript
    // constant rather than repeating the number — a stronger guarantee than
    // comparing two literals that happen to match today.
    expect(terrain!).toContain("CITY_HALF.toFixed(1)");
    expect(CITY_HALF).toBe(180);
  });
});

describe("the islands in the sea", () => {
  it("lifts the bed to dry land under every island", () => {
    for (const i of SEA_ISLANDS) expect(bedHeight(i.x, i.z)).toBeGreaterThan(0);
  });
  it("keeps the swell off the Vibe Safari's savanna", () => {
    // Jack, Dec 4: the waves were washing over the safari island. Anywhere a
    // metre inside its rim, at any moment, the sea must stay under the grass.
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      const x = ZOO_AT[0] + Math.cos(a) * (ZOO_R - 1);
      const z = ZOO_AT[1] + Math.sin(a) * (ZOO_R - 1);
      for (let t = 0; t < 120; t += 0.7) expect(seaSurfaceAt(x, z, t)).toBeLessThan(ZOO_GY - 0.5);
    }
  });
  it("shoals into open water within a hundred metres", () => {
    const i = SEA_ISLANDS.find((s) => s.name === "Placida")!;
    expect(bedHeight(i.x + i.r + 120, i.z)).toBeLessThan(-6);
    expect(islandBed(i.x + i.r + 20, i.z)).toBeLessThan(-2);
  });
  it("bakes the same islands into the shader", () => {
    for (const i of SEA_ISLANDS) expect(src.includes(i.name)).toBe(true);
  });
});

