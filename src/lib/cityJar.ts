/**
 * cityJar — Vibe City's coins are the shared Vibey Coin wallet.
 *
 * Vibe City grew its own jar before there was a shared wallet: quests, the
 * Safari, the circus, races, golf, fares, the paint studio and the little
 * shops all moved a number (`vibeBalanceRef` in City.tsx) that lived in the
 * browser and was written straight into `users.vibecoin_balance`. Two jars
 * both drawn as ✦ meant a quest reward could not buy a hat, and anyone could
 * edit the city one.
 *
 * City.tsx still reads and writes `vibeBalanceRef` synchronously, in fifty
 * places, because a shop has to say yes or no in the frame you pressed the
 * button. This module keeps that number as a MIRROR of the shared wallet:
 *
 *   - whatever the city did since the last sync (earned minus spent) is the
 *     difference between the mirror and the last server balance;
 *   - `persist()` sends that difference as one `city_earn` or `city_spend`
 *     after a short pause, and folds the server's answer back in;
 *   - anything that moves the wallet elsewhere (a hat bought in the shop,
 *     a floating coin, another tab) arrives through the shared store and is
 *     folded into the mirror without losing the city's unsent change.
 *
 * The old in-browser jar is brought across once (`city_import`, up to 500)
 * so nobody loses the coins they had the day the jars merged. The old key is
 * left where it is; a flag marks it as moved.
 */
import {
  cityTransfer,
  getVibecoinState,
  refreshVibecoin,
  setVibecoinBalance,
  subscribeVibecoin,
} from "@/lib/vibecoin";

const OLD_KEY = "city.vibecoinBalance";
const MOVED_KEY = "city.vibecoinMerged.v1";
const SYNC_MS = 700;

export interface CityJarOptions {
  /** Read the mirror (City's `vibeBalanceRef.current`). */
  get(): number;
  /** Write the mirror and redraw. */
  put(n: number): void;
  /** The server's daily ceiling on city earnings swallowed some of a payout. */
  onCapped?(lost: number): void;
}

export interface CityJar {
  /** Something in the city changed the mirror: sync it soon. */
  persist(): void;
  /** The signed-in account changed: start again from that wallet's balance. */
  rebase(): void;
  dispose(): void;
}

export function createCityJar(opts: CityJarOptions): CityJar {
  /** The server balance the mirror was last lined up with. null = not known yet. */
  let base: number | null = null;
  /** The change currently on its way to the server. */
  let inflight = 0;
  let busy = false;
  let timer: number | null = null;
  let disposed = false;
  /** Bumped by rebase so a late answer for the old wallet is ignored. */
  let epoch = 0;

  const unsent = () => (base == null ? 0 : opts.get() - base - inflight);

  const schedule = () => {
    if (disposed) return;
    if (timer != null) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = null;
      void flush();
    }, SYNC_MS);
  };

  const adopt = (balance: number) => {
    const rest = unsent();
    base = balance;
    opts.put(Math.max(0, balance + rest));
  };

  async function flush(): Promise<void> {
    if (disposed) return;
    if (busy || base == null) {
      schedule();
      return;
    }
    const delta = Math.round(unsent());
    if (delta === 0) return;
    const mine = epoch;
    busy = true;
    inflight = delta;
    try {
      const r = delta > 0
        ? await cityTransfer("earn", delta)
        : await cityTransfer("spend", -delta);
      if (mine !== epoch || disposed) return;
      const rest = opts.get() - (base ?? 0) - inflight;
      inflight = 0;
      base = Number(r.balance);
      setVibecoinBalance(base);
      opts.put(Math.max(0, base + rest));
      if (delta > 0 && r.capped) opts.onCapped?.(delta - Number(r.amount || 0));
      if (Math.round(rest) !== 0) schedule();
    } catch {
      if (mine !== epoch || disposed) return;
      // Refused (not enough coins) or unreachable. Either way the server's
      // number is the truth: line up with it and drop the change that failed.
      const rest = opts.get() - (base ?? 0) - inflight;
      inflight = 0;
      const fresh = await refreshVibecoin();
      if (mine !== epoch || disposed) return;
      if (fresh != null) base = fresh;
      opts.put(Math.max(0, (base ?? 0) + rest));
    } finally {
      if (mine === epoch) busy = false;
    }
  }

  async function bringOldJarAcross(): Promise<void> {
    try {
      if (localStorage.getItem(MOVED_KEY)) return;
      const old = Math.floor(Number(localStorage.getItem(OLD_KEY) ?? 0) || 0);
      if (old > 0) await cityTransfer("import", old);
      localStorage.setItem(MOVED_KEY, new Date().toISOString());
    } catch {
      /* Try again next visit. */
    }
  }

  async function start(): Promise<void> {
    const mine = epoch;
    await bringOldJarAcross();
    const fresh = await refreshVibecoin();
    if (mine !== epoch || disposed) return;
    const b = fresh ?? getVibecoinState().balance;
    if (b == null) return;
    // Nothing in the city can earn before the world has loaded, which is long
    // after this answers, so the mirror simply takes the wallet's number.
    base = b;
    opts.put(b);
  }

  const off = subscribeVibecoin((s) => {
    if (disposed || busy || base == null || s.balance == null) return;
    if (s.balance === base) return;
    adopt(s.balance);
  });

  void start();

  return {
    persist: schedule,
    rebase() {
      epoch += 1;
      base = null;
      inflight = 0;
      busy = false;
      if (timer != null) window.clearTimeout(timer);
      timer = null;
      void start();
    },
    dispose() {
      disposed = true;
      off();
      if (timer != null) window.clearTimeout(timer);
      // Send what is left rather than lose it.
      const delta = Math.round(unsent());
      if (base != null && !busy && delta !== 0) {
        void (delta > 0 ? cityTransfer("earn", delta) : cityTransfer("spend", -delta))
          .then((r) => setVibecoinBalance(Number(r.balance)))
          .catch(() => undefined);
      }
    },
  };
}
