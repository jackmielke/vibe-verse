import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The shared wallet, faked: a server balance, the store's listeners, and the
// calls the jar makes.
const server = { balance: 200, earnCap: 800, earned: 0 };
const listeners = new Set<(s: { balance: number | null }) => void>();
let storeBalance: number | null = null;
const calls: Array<[string, number]> = [];

vi.mock("@/lib/vibecoin", () => ({
  getVibecoinState: () => ({ balance: storeBalance }),
  subscribeVibecoin: (fn: (s: { balance: number | null }) => void) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  setVibecoinBalance: (n: number) => {
    storeBalance = n;
    for (const l of listeners) l({ balance: n });
  },
  refreshVibecoin: async () => {
    storeBalance = server.balance;
    for (const l of listeners) l({ balance: server.balance });
    return server.balance;
  },
  cityTransfer: async (kind: "earn" | "spend" | "import", amount: number) => {
    calls.push([kind, amount]);
    if (kind === "spend") {
      if (server.balance < amount) throw new Error("not enough vibe");
      server.balance -= amount;
      return { amount, balance: server.balance };
    }
    if (kind === "import") {
      const a = Math.min(500, amount);
      server.balance += a;
      return { amount: a, balance: server.balance };
    }
    const a = Math.min(amount, server.earnCap - server.earned);
    server.earned += a;
    server.balance += a;
    return { amount: a, balance: server.balance, capped: a < amount };
  },
}));

import { createCityJar } from "@/lib/cityJar";

const flush = async () => {
  await vi.advanceTimersByTimeAsync(800);
  await vi.runOnlyPendingTimersAsync();
};

describe("cityJar", () => {
  let mirror = 0;
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    server.balance = 200;
    server.earned = 0;
    server.earnCap = 800;
    storeBalance = null;
    calls.length = 0;
    listeners.clear();
    mirror = 0;
  });
  afterEach(() => vi.useRealTimers());

  const make = (onCapped?: (n: number) => void) =>
    createCityJar({ get: () => mirror, put: (n) => { mirror = n; }, onCapped });

  it("starts from the shared wallet's balance", async () => {
    make();
    await flush();
    expect(mirror).toBe(200);
  });

  it("brings the old city jar across once, capped at 500", async () => {
    localStorage.setItem("city.vibecoinBalance", "900");
    make();
    await flush();
    expect(mirror).toBe(700);
    make();
    await flush();
    expect(calls.filter(([k]) => k === "import")).toHaveLength(1);
    expect(localStorage.getItem("city.vibecoinBalance")).toBe("900");
  });

  it("batches city earnings and spending into one call", async () => {
    const jar = make();
    await flush();
    mirror += 30; jar.persist();
    mirror += 20; jar.persist();
    mirror -= 15; jar.persist();
    await flush();
    expect(calls).toEqual([["earn", 35]]);
    expect(server.balance).toBe(235);
    expect(mirror).toBe(235);
  });

  it("folds in a purchase made elsewhere without losing unsent city coins", async () => {
    const jar = make();
    await flush();
    mirror += 10; jar.persist();
    // A hat bought in the shop moves the wallet before the city has synced.
    server.balance -= 50;
    for (const l of listeners) l({ balance: server.balance });
    expect(mirror).toBe(160);
    await flush();
    expect(server.balance).toBe(160);
    expect(mirror).toBe(160);
  });

  it("lines up with the server when the daily cap eats a payout", async () => {
    server.earnCap = 5;
    const lost: number[] = [];
    const jar = make((n) => lost.push(n));
    await flush();
    mirror += 40; jar.persist();
    await flush();
    expect(mirror).toBe(205);
    expect(lost).toEqual([35]);
  });

  it("undoes a spend the server refuses", async () => {
    const jar = make();
    await flush();
    server.balance = 5; // spent in another tab
    mirror -= 100; jar.persist();
    // The listener is not told about the other tab here; the refusal is what
    // brings the mirror back to the truth.
    await flush();
    expect(mirror).toBe(5);
  });
});
