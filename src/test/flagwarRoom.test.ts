import { describe, expect, it } from "vitest";
import { planFor } from "@/flagwar/game";
import { AUTOPILOT_MS, HOST_GONE_MS, HURRY_MS, LISTEN_MS, Room, type Wire } from "@/flagwar/room";

/** A fake broadcast channel: every message reaches every other room, in order, unless that room is "off". */
function wire() {
  let t = 1_000_000;
  const rooms: Room[] = [];
  const off = new Set<string>();
  const queue: { from: string; w: Wire }[] = [];
  const flush = () => {
    while (queue.length) {
      const { from, w } = queue.shift()!;
      const copy = JSON.parse(JSON.stringify(w)) as Wire;
      for (const r of rooms) if (r.id !== from && !off.has(r.id) && !off.has(from)) r.receive(copy);
    }
  };
  const add = (id: string, opts: { create?: boolean } = {}) => {
    const r = new Room({ id, name: id.toUpperCase(), now: () => t, send: (w) => queue.push({ from: id, w }), ...opts });
    rooms.push(r);
    flush();
    return r;
  };
  const advance = (ms: number, step = 1000) => {
    for (let k = 0; k < ms; k += step) {
      t += step;
      for (const r of rooms) if (!off.has(r.id)) r.tick();
      flush();
    }
  };
  return { add, flush, advance, off, rooms, now: () => t };
}

/** Everybody seated draws the computer's plan for their flag and presses Ready. */
function allReady(rooms: Room[]) {
  for (const r of rooms) {
    const me = r.myNation();
    if (me === null || !r.state || !r.state.nations[me].alive) continue;
    r.setPlan(planFor(r.state, me), true);
  }
}

describe("flag war online", () => {
  it("seats people, starts, and resolves a turn only when everybody is ready", () => {
    const net = wire();
    const a = net.add("a", { create: true });
    const b = net.add("b");
    const c = net.add("c");
    net.advance(LISTEN_MS + 1000);
    expect(b.lobby?.host).toBe("a");
    expect(c.lobby?.host).toBe("a");
    a.sit(0);
    b.sit(3);
    c.sit(3); // taken
    net.flush();
    expect(c.myNation()).toBe(null);
    c.sit(5);
    net.flush();
    expect(a.lobby?.seats.map((s) => s.nation).sort()).toEqual([0, 3, 5]);
    expect(a.start(1234)).toBe(true);
    net.flush();
    for (const r of [a, b, c]) {
      expect(r.state?.turn).toBe(1);
      expect(r.state?.player).toBe(r.myNation());
      expect(r.state?.nations.filter((n) => n.isPlayer).map((n) => n.id).sort()).toEqual([0, 3, 5]);
    }
    // two of three ready: nothing happens yet
    a.setPlan(planFor(a.state!, 0), true);
    b.setPlan(planFor(b.state!, 3), true);
    net.flush();
    expect(a.state?.turn).toBe(1);
    expect(c.lobby?.deadline).not.toBe(null);
    c.setPlan(planFor(c.state!, 5), true);
    net.flush();
    for (const r of [a, b, c]) expect(r.state?.turn).toBe(2);
    // every device agrees on the world
    expect(JSON.stringify(b.state!.hold)).toBe(JSON.stringify(a.state!.hold));
    expect(JSON.stringify(c.state!.hold)).toBe(JSON.stringify(a.state!.hold));
  });

  it("does not wait forever for a slow player", () => {
    const net = wire();
    const a = net.add("a", { create: true });
    const b = net.add("b");
    net.flush();
    a.sit(1);
    b.sit(2);
    net.flush();
    a.start(77);
    net.flush();
    a.setPlan([], true);
    net.flush();
    net.advance(HURRY_MS - 5000);
    expect(b.state?.turn).toBe(1);
    net.advance(8000);
    expect(b.state?.turn).toBe(2);
  });

  it("passes deals between people through the host", () => {
    const net = wire();
    const a = net.add("a", { create: true });
    const b = net.add("b");
    net.flush();
    a.sit(0);
    b.sit(1);
    net.flush();
    a.start(99);
    net.flush();
    const notes: string[] = [];
    b.onNote = (t) => notes.push(t);
    b.act({ k: "propose", to: 0, kind: "trade" });
    net.flush();
    expect(a.state!.offers.some((o) => o.from === 1 && o.to === 0 && o.kind === "trade")).toBe(true);
    expect(notes.some((n) => n.startsWith("Sent to"))).toBe(true);
    a.act({ k: "answer", from: 1, kind: "trade", accept: true });
    net.flush();
    expect(b.state!.trade[0][1]).toBe(true);
    expect(notes.some((n) => n.includes("accepts"))).toBe(true);
    // a gift lands in the other wallet
    a.state!.nations[0].gold = 30;
    const before = b.state!.nations[1].gold;
    a.act({ k: "propose", to: 1, kind: "gift" });
    net.flush();
    expect(b.state!.nations[1].gold).toBe(before + 10);
  });

  it("hands the war to somebody else when the host leaves, and to the computer when a player does", () => {
    const net = wire();
    const a = net.add("a", { create: true });
    const b = net.add("b");
    const c = net.add("c");
    net.flush();
    a.sit(0);
    b.sit(2);
    c.sit(4);
    net.flush();
    a.start(5);
    net.flush();
    allReady([a, b, c]);
    net.flush();
    expect(b.state?.turn).toBe(2);
    net.off.add("a");
    net.advance(HOST_GONE_MS + 3000);
    expect(b.isHost()).toBe(true);
    expect(c.lobby?.host).toBe("b");
    // b now runs the turns
    allReady([b, c]);
    net.advance(1000);
    // a's flag is still a person's (not long gone): turn waits for the hurry clock
    net.advance(AUTOPILOT_MS);
    expect(b.state!.nations[0].isPlayer).toBe(false);
    allReady([b, c]);
    net.flush();
    expect(c.state!.turn).toBeGreaterThanOrEqual(3);
    // a comes back: gets its flag, and the room, but not the host's chair
    net.off.delete("a");
    net.advance(6000);
    expect(a.lobby?.host).toBe("b");
    expect(a.state?.turn).toBe(c.state?.turn);
    expect(b.state!.nations[0].isPlayer).toBe(true);
  });

  it("lets a latecomer take over a computer flag", () => {
    const net = wire();
    const a = net.add("a", { create: true });
    net.flush();
    a.sit(0);
    a.start(3);
    allReady([a]);
    net.flush();
    expect(a.state?.turn).toBe(2);
    const d = net.add("d");
    net.advance(2000);
    expect(d.state?.turn).toBe(2);
    d.sit(5);
    net.flush();
    expect(d.myNation()).toBe(5);
    expect(a.state!.nations[5].isPlayer).toBe(true);
    // now the turn waits for d too
    a.setPlan([], true);
    net.flush();
    expect(a.state?.turn).toBe(2);
    d.setPlan([], true);
    net.flush();
    expect(d.state?.turn).toBe(3);
  });

  it("plays a long war between three people with every device in step", () => {
    const net = wire();
    const a = net.add("a", { create: true });
    const b = net.add("b");
    const c = net.add("c");
    net.flush();
    a.setSize("small");
    a.sit(0);
    b.sit(1);
    c.sit(2);
    net.flush();
    a.start(2026);
    net.flush();
    for (let t = 0; t < 60 && a.state!.winner === null && !a.state!.lost; t++) {
      allReady([a, b, c]);
      net.flush();
      expect(b.state!.turn).toBe(a.state!.turn);
      expect(JSON.stringify(c.state!.hold)).toBe(JSON.stringify(a.state!.hold));
    }
    const s = a.state!;
    expect(s.turn).toBeGreaterThan(20);
    expect(b.state!.winner).toBe(s.winner);
  });
});
