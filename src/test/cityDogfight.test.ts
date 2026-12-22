import { beforeEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import { createDogfight, levelFor, LEVEL_KEY, NAMED_LEVELS, PLAYER_HP, RASCALS } from "@/city/jets/dogfight";
import { createLasers } from "@/city/jets/lasers";

const sea = { floor: () => 0 };

describe("dogfight", () => {
  beforeEach(() => localStorage.clear());

  it("the Rascals close in on you, stay above the sea, and shoot you down if you just fly straight", () => {
    const df = createDogfight(new THREE.Group(), sea);
    const pos = new THREE.Vector3(200, 80, 900);
    const fwd = new THREE.Vector3(0, 0, -1);
    df.start(pos, fwd);
    expect(df.active()).toBe(true);
    const start = Math.min(...df.live().map((r) => new THREE.Vector3(...r.pos).distanceTo(pos)));
    let downed = false;
    let closest = Infinity;
    for (let i = 0; i < 1200 && !downed; i++) {
      pos.addScaledVector(fwd, 50 * 0.05);
      if (pos.z < 500) fwd.set(0, 0, 1);
      if (pos.z > 1000) fwd.set(0, 0, -1);
      downed = df.update(0.05, { pos, vel: fwd.clone().multiplyScalar(50) });
      for (const r of df.live()) {
        expect(r.pos[1]).toBeGreaterThanOrEqual(21);
        closest = Math.min(closest, new THREE.Vector3(...r.pos).distanceTo(pos));
      }
    }
    expect(closest).toBeLessThan(start / 3);
    expect(downed).toBe(true);
    const evs = df.events();
    expect(evs.filter((e) => e.phase === "hurt").length).toBe(PLAYER_HP);
    expect(evs.at(-1)).toMatchObject({ phase: "lost" });
    expect(df.active()).toBe(false);
  });

  it("your bolts knock Rascals down, and three down is a win", () => {
    const df = createDogfight(new THREE.Group(), sea);
    const lasers = createLasers(new THREE.Group(), { floor: () => 0, blocked: () => false, wet: () => true });
    lasers.setTargets(df.targets);
    df.start(new THREE.Vector3(200, 80, 900), new THREE.Vector3(0, 0, -1));
    for (let i = 0; i < RASCALS; i++) {
      const target = new THREE.Vector3(...df.live()[i].pos);
      lasers.fire(target.clone().add(new THREE.Vector3(0, 0, -100)), new THREE.Quaternion(), 0, [0, 0, 0], 0xff3a3a);
      for (const h of lasers.update(0.3)) if (h.type === "target") df.hit(h.index);
    }
    const evs = df.events();
    expect(evs.filter((e) => e.phase === "down").length).toBe(RASCALS);
    expect(evs.at(-1)).toMatchObject({ phase: "won" });
    expect(df.active()).toBe(false);
  });

  it("landing or getting out calls it off", () => {
    const df = createDogfight(new THREE.Group(), sea);
    df.start(new THREE.Vector3(200, 80, 900), new THREE.Vector3(0, 0, -1));
    df.update(0.1, null);
    expect(df.active()).toBe(false);
    expect(df.events().at(-1)).toMatchObject({ phase: "off" });
  });

  it("a win unlocks the next level, saved on the device, and G calls it", () => {
    const df = createDogfight(new THREE.Group(), sea);
    expect(df.level().n).toBe(1);
    df.start(new THREE.Vector3(200, 80, 900), new THREE.Vector3(0, 0, -1));
    for (let i = 0; i < RASCALS; i++) df.hit(i);
    const won = df.events().at(-1);
    expect(won).toMatchObject({ phase: "won", level: 1, next: levelFor(2).name });
    expect(df.level().n).toBe(2);
    expect(JSON.parse(localStorage.getItem(LEVEL_KEY) ?? "{}").unlocked).toBe(2);
    // A fresh session starts where you left off, and can step back but not past what is unlocked.
    const again = createDogfight(new THREE.Group(), sea);
    expect(again.level().n).toBe(2);
    expect(again.setLevel(9)).toBe(2);
    expect(again.setLevel(1)).toBe(1);
    again.start(new THREE.Vector3(200, 80, 900), new THREE.Vector3(0, 0, -1));
    expect(again.live().filter((r) => r.alive).length).toBe(RASCALS);
  });

  it("the ladder only gets harder, and Endless keeps going past the named levels", () => {
    for (let n = 2; n <= NAMED_LEVELS + 12; n++) {
      const a = levelFor(n - 1);
      const b = levelFor(n);
      expect(b.speed).toBeGreaterThanOrEqual(a.speed - 2);
      expect(b.turn).toBeGreaterThanOrEqual(a.turn - 0.1);
      expect(b.spread).toBeLessThanOrEqual(a.spread + 0.005);
      expect(b.pay).toBeGreaterThanOrEqual(a.pay);
      expect(b.count + (b.boss ? 1 : 0)).toBeLessThanOrEqual(9);
    }
    expect(levelFor(1).count).toBe(RASCALS);
    expect(levelFor(NAMED_LEVELS + 3).name).toBe("Endless 3");
    expect(levelFor(NAMED_LEVELS).boss && levelFor(NAMED_LEVELS).jink).toBe(true);
  });

  it("the boss takes several hits, and the level is only won when it is down too", () => {
    const df = createDogfight(new THREE.Group(), sea);
    df.unlockTo(4);
    const lv = df.level();
    expect(lv.boss).toBe(true);
    df.start(new THREE.Vector3(200, 80, 900), new THREE.Vector3(0, 0, -1));
    const n = lv.count + 1;
    expect(df.live().filter((r) => r.alive).length).toBe(n);
    for (let i = 0; i < lv.count; i++) df.hit(i);
    expect(df.active()).toBe(true);
    for (let k = 0; k < lv.bossHp - 1; k++) df.hit(n - 1);
    expect(df.bossHp()).toMatchObject({ hp: 1, max: lv.bossHp });
    df.hit(n - 1);
    expect(df.events().at(-1)).toMatchObject({ phase: "won", level: 4 });
  });

  it("on the top level the Rascals still shoot you down if you fly straight, and faster", () => {
    const run = (level: number) => {
      localStorage.clear();
      const df = createDogfight(new THREE.Group(), sea);
      df.unlockTo(level);
      const pos = new THREE.Vector3(200, 80, 900);
      const fwd = new THREE.Vector3(0, 0, -1);
      df.start(pos, fwd);
      for (let i = 0; i < 2400; i++) {
        pos.addScaledVector(fwd, 50 * 0.05);
        if (pos.z < 500) fwd.set(0, 0, 1);
        if (pos.z > 1000) fwd.set(0, 0, -1);
        if (df.update(0.05, { pos, vel: fwd.clone().multiplyScalar(50) })) return i;
      }
      return Infinity;
    };
    const easy = run(1);
    const hard = run(NAMED_LEVELS);
    expect(hard).toBeLessThan(easy);
  });
});
