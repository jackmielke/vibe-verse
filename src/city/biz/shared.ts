/**
 * The shared city's wire: Vibe Biz Row talks to the vibe-biz edge function
 * through a `TownLink`. Two of them:
 *
 *   - `serverLink()`: the real one (supabase.functions.invoke).
 *   - `localLink()`: `?biz=local`, the same rules (town.ts) run in the
 *     browser against localStorage, so two tabs of one browser see one city.
 *     That is how the sandbox (which cannot reach Supabase) and the scripts
 *     check buyouts between two players. `?bizas=<name>` picks who you are.
 *
 * If the server cannot be reached at all (not deployed yet, offline), the row
 * falls back to the per-device game it always was, so nothing breaks.
 */
import { supabase } from "@/integrations/supabase/client";
import { ALL_IDS, DAY_CAP, type BizId } from "../../../supabase/functions/vibe-biz/rules.ts";
import { apply, cleanShop, emptyShop, publicView, type PublicShop, type TownAct, type TownShop } from "../../../supabase/functions/vibe-biz/town.ts";

export type { PublicShop, TownAct };

export interface TownView {
  shops: PublicShop[];
  signedIn: boolean;
  room: number;
  /** Businesses bought out from under you since `since`. */
  lost: Array<{ memo: string; amount: number; at: string }>;
}

export interface ActResult {
  shop: PublicShop;
  msg: string;
  pay: number;
  charge: number;
  balance: number;
  room: number;
}

export interface TownLink {
  kind: "server" | "local";
  list(since: number): Promise<TownView>;
  /** Throws an Error whose message is the reason, in plain words. */
  act(id: BizId, act: TownAct): Promise<ActResult>;
}

async function reason(error: unknown): Promise<string> {
  const ctx = (error as { context?: { json?: () => Promise<{ error?: string }> } })?.context;
  try {
    const j = await ctx?.json?.();
    if (j?.error) return j.error;
  } catch {
    /* not json */
  }
  return "couldn't reach the city, try again";
}

export function serverLink(): TownLink {
  return {
    kind: "server",
    async list(since) {
      const { data, error } = await supabase.functions.invoke("vibe-biz", { body: { action: "list", since } });
      if (error || !data || !Array.isArray(data.shops)) throw new Error(error ? await reason(error) : "bad reply");
      return data as TownView;
    },
    async act(id, act) {
      const { data, error } = await supabase.functions.invoke("vibe-biz", { body: { action: "act", id, act } });
      if (error) throw new Error(await reason(error));
      if (!data?.shop) throw new Error(data?.error ?? "bad reply");
      return data as ActResult;
    },
  };
}

// ---- ?biz=local ---------------------------------------------------------------

const TOWN_KEY = "city.biz.town.local";
const WALLET_KEY = "city.biz.wallets.local";
const LEDGER_KEY = "city.biz.ledger.local";

type FakeLedger = Array<{ to: string; reason: string; amount: number; memo: string; at: number }>;

function readJson<T>(k: string, d: T): T {
  try {
    return (JSON.parse(localStorage.getItem(k) || "null") as T) ?? d;
  } catch {
    return d;
  }
}
const writeJson = (k: string, v: unknown) => localStorage.setItem(k, JSON.stringify(v));

/**
 * The same rules over localStorage. `me` is who this tab is; `wallet` reads and
 * writes this tab's real coin mirror, so a local buyout spends the coins you
 * can see. Other players' wallets live in a side table.
 */
export function localLink(me: { ref: string; name: string }, wallet: { get(): number; add(n: number): void }): TownLink {
  const load = (now: number): TownShop[] => {
    const raw = readJson<Record<string, Partial<TownShop>>>(TOWN_KEY, {});
    return ALL_IDS.map((id) => (raw[id] ? cleanShop(id, raw[id], now) : emptyShop(id)));
  };
  const paidToday = (ref: string, now: number) => {
    const day = new Date(now).toISOString().slice(0, 10);
    return readJson<FakeLedger>(LEDGER_KEY, [])
      .filter((r) => r.to === ref && ["biz_till", "biz_tip", "biz_sell_till"].includes(r.reason) && new Date(r.at).toISOString().slice(0, 10) === day)
      .reduce((a, r) => a + r.amount, 0);
  };
  const log = (to: string, reason: string, amount: number, memo: string, at: number) => {
    if (amount <= 0) return;
    const l = readJson<FakeLedger>(LEDGER_KEY, []);
    l.push({ to, reason, amount, memo, at });
    writeJson(LEDGER_KEY, l.slice(-400));
  };
  return {
    kind: "local",
    async list(since) {
      const now = Date.now();
      const lost = readJson<FakeLedger>(LEDGER_KEY, [])
        .filter((r) => r.to === me.ref && r.reason === "biz_bought_out" && r.at > since)
        .map((r) => ({ memo: r.memo, amount: r.amount, at: new Date(r.at).toISOString() }));
      const paid = paidToday(me.ref, now);
      return { shops: load(now).map((t) => publicView(t, me.ref, now)), signedIn: true, room: Math.max(0, DAY_CAP - paid), lost };
    },
    async act(id, act) {
      const now = Date.now();
      const shops = load(now);
      const t0 = shops.find((t) => t.id === id)!;
      const balance = Math.floor(wallet.get());
      const r = apply(t0, me, act, { now, balance, paidToday: paidToday(me.ref, now), owned: shops.filter((t) => t.owner === me.ref).length });
      if ("error" in r) throw new Error(r.error);
      const raw = readJson<Record<string, unknown>>(TOWN_KEY, {});
      raw[id] = r.next;
      writeJson(TOWN_KEY, raw);
      const capPart = r.capped ? r.pay : r.capPart ?? 0;
      log(me.ref, r.capped ? r.reason : "biz_sell_till", capPart, r.memo, now);
      log(me.ref, r.reason, r.pay - capPart, r.memo, now);
      if (r.payOther) {
        const w = readJson<Record<string, number>>(WALLET_KEY, {});
        w[r.payOther.ref] = (w[r.payOther.ref] ?? 0) + r.payOther.amount;
        writeJson(WALLET_KEY, w);
        log(r.payOther.ref, "biz_bought_out", r.payOther.amount, r.payOther.memo, now);
      }
      wallet.add(r.pay - r.charge);
      return { shop: publicView(r.next, me.ref, now), msg: r.msg, pay: r.pay, charge: r.charge, balance: balance + r.pay - r.charge, room: Math.max(0, DAY_CAP - paidToday(me.ref, now)) };
    },
  };
}

/** Coins a local player was paid while away (a buyout), handed over once. */
export function takeLocalWinnings(ref: string): number {
  const w = readJson<Record<string, number>>(WALLET_KEY, {});
  const n = w[ref] ?? 0;
  if (n > 0) {
    delete w[ref];
    writeJson(WALLET_KEY, w);
  }
  return n;
}
