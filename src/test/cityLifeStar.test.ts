import { describe, expect, it } from "vitest";
import {
  BEAM,
  BRIDGE_Y,
  BUDS,
  CENTER,
  DECK,
  DOCK_SPOT,
  DOORS,
  DRUM,
  FIRSTS,
  FLOWERS,
  GIGGLES,
  LIFTS,
  LIFT_T,
  MEMORY,
  PIP,
  R,
  ROOMS,
  ROOM_IDS,
  SHORE_PAD,
  SPARKS,
  beamPower,
  boxes,
  dockPath,
  firstAt,
  giggleAt,
  hullPush,
  keepCam,
  liftAt,
  memoryPad,
  memorySong,
  parseSave,
  pipLife,
  roomAt,
  weightless,
} from "@/city/lifestar/layout";

const solids = boxes();
/** Highest top at or under `y`, the way the city's own support works. */
const floor = (x: number, y: number, z: number) =>
  solids.reduce((h, b) => (x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ && b.height <= y + 0.42 && b.height > h ? b.height : h), -999);
const blocked = (x: number, y: number, z: number) => solids.some((b) => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ && b.base < y + 1.7 && b.height > y + 0.42);
/** Walk a straight line on one floor and say where it stopped being walkable. */
const walk = (from: [number, number], to: [number, number], y: number) => {
  for (let i = 0; i <= 200; i++) {
    const x = from[0] + ((to[0] - from[0]) * i) / 200;
    const z = from[1] + ((to[1] - from[1]) * i) / 200;
    if (Math.abs(floor(x, y, z) - y) > 0.05) return `no floor at ${x.toFixed(1)}, ${z.toFixed(1)}`;
    if (blocked(x, y, z)) return `blocked at ${x.toFixed(1)}, ${z.toFixed(1)}`;
  }
  return "ok";
};

describe("the Life Star", () => {
  it("fits every room inside the hull", () => {
    for (const id of ROOM_IDS) {
      const r = ROOMS[id];
      if (id === "cradle") expect(Math.hypot(DRUM.r, r.y0)).toBeLessThan(R);
      else for (const x of [r.x0, r.x1]) for (const y of [r.y0, r.y1]) for (const z of [r.z0, r.z1]) expect(Math.hypot(x, y, z), `${id} ${x},${y},${z}`).toBeLessThan(R);
    }
  });

  it("lets you walk from the dock to every room on the main deck", () => {
    expect(walk([0, -150], [0, -45], DECK)).toBe("ok");
    expect(walk([0, -45], [0, -3], DECK)).toBe("ok");
    expect(walk([30, -103], [50, -103], DECK)).toBe("ok");
    expect(walk([-32, -100], [-50, -100], DECK)).toBe("ok");
    expect(walk([0, 0], [70, 0], DECK)).toBe("ok");
    expect(walk([0, 0], [-90, 0], DECK)).toBe("ok");
    expect(walk([0, 0], [0, 49], DECK)).toBe("ok");
    expect(walk([LIFTS[0].x, LIFTS[0].z], [0, -70], BRIDGE_Y)).toBe("ok");
  });

  it("puts things to do where you can stand next to them", () => {
    for (const [x, z] of FLOWERS) expect(roomAt(x, DECK, z)).toBe("grove");
    for (let i = 0; i < 4; i++) {
      const [x, z] = memoryPad(i);
      expect(floor(x, DECK, z)).toBe(DECK);
      expect(blocked(x, DECK, z)).toBe(false);
      expect(Math.hypot(x - MEMORY.x, z - MEMORY.z)).toBeGreaterThan(MEMORY.pad + 1);
    }
    FIRSTS.forEach((_, i) => expect(roomAt(firstAt(i).x, DECK, firstAt(i).z)).toBe("hall"));
    for (const b of BUDS) {
      expect(roomAt(...b.at), b.name).not.toBeNull();
      expect(b.lines.length).toBeGreaterThan(2);
      for (const l of b.lines) expect(l).not.toMatch(/—/);
    }
    for (let i = 0; i < GIGGLES; i++) for (let t = 0; t < 200; t += 7) expect(weightless(...giggleAt(i, t)), `giggle ${i} at ${t}`).toBe(true);
  });

  it("has an open pit round the dais, and gravity everywhere but the Playroom", () => {
    expect(floor(15, DECK, 15)).toBe(-999);
    expect(weightless(0, DECK, 46)).toBe(false);
    expect(weightless(0, DECK, 60)).toBe(true);
    expect(weightless(0, DECK, 0)).toBe(false);
    expect(DOORS.length).toBe(10);
  });

  it("keeps bodies out of the hull but lets them in at the mouth", () => {
    const h = hullPush(0, 140, 10)!;
    expect(h.n[1]).toBeGreaterThan(0.9);
    expect(Math.hypot(h.x, h.y, h.z)).toBeGreaterThan(R);
    expect(hullPush(0, 200, 0)).toBeNull();
    for (let z = -200; z <= -90; z += 1) expect(hullPush(0, 2, z), `z ${z}`).toBeNull();
    expect(hullPush(90, 0, -100)).not.toBeNull();
  });

  it("lifts you from the south shore into the dock without touching the hull", () => {
    const a = liftAt(0, true, 1.2);
    const b = liftAt(LIFT_T, true, 1.2);
    expect(a).toEqual([SHORE_PAD[0], 1.2, SHORE_PAD[1]]);
    expect(b.map((v, i) => v - CENTER[i])).toEqual(DOCK_SPOT);
    expect(liftAt(LIFT_T, false, 1.2)[1]).toBeCloseTo(1.2);
    for (let t = 0; t <= LIFT_T; t += 0.1) {
      const p = liftAt(t, true, 1.2);
      expect(hullPush(p[0] - CENTER[0], p[1] - CENTER[1], p[2] - CENTER[2]), `t ${t.toFixed(1)}`).toBeNull();
    }
  });

  it("brings a jet in from any side, round the outside", () => {
    for (const from of [[0, 0, 155], [155, 0, 0], [-90, 100, 80], [0, 154, 0], [0, -154, 5], [0, 4, -160]] as const) {
      for (let u = 0; u <= 1; u += 0.01) {
        const p = dockPath([...from], u);
        expect(hullPush(...p), `${from} at ${u.toFixed(2)}`).toBeNull();
      }
      const end = dockPath([...from], 1);
      end.forEach((v, i) => expect(v).toBeCloseTo(DOCK_SPOT[i]));
    }
  });

  it("wakes Pip with the beam, and lets it doze off again", () => {
    expect(pipLife(0)).toBe(0);
    expect(pipLife(BEAM.grown + 1)).toBe(1);
    expect(pipLife(BEAM.stay + BEAM.fade + 1)).toBe(0);
    expect(beamPower(1)).toBe(0);
    expect(beamPower(5)).toBe(1);
    expect(Math.hypot(PIP.x, PIP.y, PIP.z)).toBeGreaterThan(R + PIP.r + 40);
  });

  it("writes songs you have to walk, and reads back only honest saves", () => {
    let s = 1;
    const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 40; i++) {
      const song = memorySong(5, rand);
      expect(song).toHaveLength(5);
      song.forEach((n, j) => j && expect(n).not.toBe(song[j - 1]));
    }
    expect(parseSave(null)).toEqual({ sparks: [], read: [], dream: null });
    const v = parseSave(JSON.stringify({ sparks: ["play", "play", "nope"], read: ["ada", 7], dream: "toString" }));
    expect(v.sparks).toEqual(["play"]);
    expect(v.read).toEqual(["ada"]);
    expect(v.dream).toBeNull();
    expect(SPARKS).toHaveLength(6);
  });

  it("never lets the camera out through the floor, however far it zooms", () => {
    // Where Jack was: the Cradle's ring, the camera pulled back and tipped low.
    const stand: Array<[number, number, number]> = [[0, DECK, -31], [0, DECK, -116], [-6, DECK, -66], [60, DECK, 0], [0, BRIDGE_Y, -80], [52, DECK, -103]];
    for (const p of stand) {
      const head: [number, number, number] = [p[0], p[1] + 1.5, p[2]];
      for (let yaw = 0; yaw < 6.28; yaw += 0.3) {
        for (const pitch of [-0.5, -0.1, 0.1, 0.6, 1.2]) {
          const d = 40;
          const eye: [number, number, number] = [head[0] + Math.sin(yaw) * Math.cos(pitch) * d, head[1] + Math.sin(pitch) * d, head[2] + Math.cos(yaw) * Math.cos(pitch) * d];
          const k = keepCam(head, eye);
          const at = head.map((v, i) => v + (eye[i] - v) * k) as [number, number, number];
          // In a room, or out along the mouth, where there is only sky.
          expect(roomAt(...at) !== null || (at[2] < -138 && Math.hypot(at[0], at[1] - 4) < 24), `${p} ${yaw} ${pitch} -> ${at}`).toBe(true);
          if (Math.hypot(at[0], at[2]) > DRUM.inner || p[1] !== DECK) expect(at[1]).toBeGreaterThan(p[1] + 0.3);
        }
      }
    }
  });
});
