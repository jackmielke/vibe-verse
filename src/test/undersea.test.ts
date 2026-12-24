import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { BODY, facing, yawTo } from "@/lounge/nav";
import { SPOTS as LOUNGE_SPOTS } from "@/lounge/layout";
import { BAR_LINES, GLASS, GUEST_SEATS, NAV, ROOM, SHOTS, SPOTS, START, SUN, VAULT, mixFor, sunIn } from "@/undersea/layout";

const walkTo = (x: number, z: number) => { const r = NAV.route(START.x, START.z, x, z), e = r[r.length - 1]; return e ? Math.hypot(e.x - x, e.z - z) : Infinity; };

describe("the undersea lounge", () => {
  it("lets you in on open floor, looking down the gallery", () => {
    expect(NAV.clear(START.x, START.z)).toBe(true);
    expect(facing(START.yaw).x).toBeGreaterThan(0.8);
  });

  it("has a way from the hatch to everything there is to do", () => {
    for (const s of SPOTS) {
      expect(walkTo(s.x, s.z), s.id).toBeLessThan(s.r);
      const at = NAV.settleAt(s.x, s.z), l = s.look!;
      expect(NAV.nearSpot(at.x, at.z, yawTo(at.x, at.z, l[0], l[2]))?.id, s.id).toBe(s.id);
    }
  });

  it("lets a guest get to every seat", () => {
    for (const s of GUEST_SEATS) expect(walkTo(s.from[0], s.from[1]), s.id).toBeLessThan(0.35);
  });

  it("never lets a body through the glass, the iron or the furniture", () => {
    for (let x = -8; x <= 8; x += 0.19) for (let z = -4; z <= 4; z += 0.19) {
      const p = NAV.settleAt(x, z);
      expect(Math.abs(p.z)).toBeLessThan(ROOM.z1 - BODY); expect(Math.abs(p.x)).toBeLessThan(VAULT.half - BODY);
    }
  });

  it("keeps every slow shot inside the vault", () => {
    for (const s of SHOTS) for (const p of [s.a, s.b]) expect(Math.hypot(p[1] - VAULT.y, p[2])).toBeLessThan(VAULT.r - 0.3);
  });

  it("lets the sun in through the glass and nowhere else", () => {
    expect(Math.hypot(...SUN)).toBeCloseTo(1, 5);
    let lit = 0, n = 0; for (let x = -6; x <= 6; x += 0.13) for (let z = -2.6; z <= 2.6; z += 0.13) { n++; lit += sunIn(x, 0.02, z); }
    expect(lit / n).toBeGreaterThan(0.25); expect(lit / n).toBeLessThan(0.95);
    expect(GLASS.from).toBeLessThan(GLASS.to);
  });

  it("goes from day to night on the lamps", () => {
    expect(mixFor(0, 1).golden).toBeGreaterThan(0.5); expect(mixFor(1, 1).golden).toBeCloseTo(0, 5); expect(mixFor(1, 1).blue).toBeGreaterThan(1);
    expect(mixFor(1, 1).lamps).toBeGreaterThan(mixFor(0, 1).lamps); expect(mixFor(1, 0).lamps).toBe(0);
  });

  it("opens into the Owner's Lounge and back", () => {
    expect(SPOTS.find((s) => s.to === "lounge")).toBeTruthy(); expect(LOUNGE_SPOTS.find((s) => s.to === "undersea")).toBeTruthy();
  });

  it("ships every file the room asks for", () => {
    const room = JSON.parse(readFileSync("public/undersea/room.json", "utf8")) as { mats: Record<string, { tex?: string; nrm?: string; rmap?: string }>; pieces?: { mat: string }[] };
    for (const f of ["room.bin", "life.bin", "life.json", "light.json", "film.png", "caustics.webp", "polyp.webp"]) expect(existsSync(`public/undersea/${f}`), f).toBe(true);
    for (const m of new Set((room.pieces ?? []).map((p) => p.mat))) for (const t of [room.mats[m]?.tex, room.mats[m]?.nrm, room.mats[m]?.rmap]) if (t) expect(existsSync(`public/undersea/${t}.webp`), `${m}: ${t}`).toBe(true);
  });

  it("speaks plainly", () => {
    for (const l of [...BAR_LINES, ...SPOTS.flatMap((s) => [s.verb, ...(s.lines ?? [])])]) expect(l).not.toMatch(/\u2014/);
  });
});
