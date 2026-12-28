/**
 * vibe-biz: Vibe Biz as one shared city (Jack, Dec 28 2026).
 *
 *   { action: "list", since?: ms }       -> { shops: PublicShop[], paidToday, room, lost: [...] }
 *   { action: "act", id, act: TownAct }  -> { shop: PublicShop, msg, charge, pay, balance }
 *
 * Every rule is town.ts (pure, the browser runs the same file). This file only
 * reads the row and the wallet, runs it, and writes back:
 *
 *   1. the shop row, only if its `ver` is still the one we read (two people
 *      pressing Buy on the same cart: one wins, the other is told);
 *   2. the caller's wallet, only if its balance is still the one we read;
 *      if that fails the shop row is put back;
 *   3. whatever is owed to somebody else (the old owner, on a buyout), and
 *      the ledger.
 *
 * Owning needs an account; a guest's list still works. Coins move in
 * `vibe_balances` like every other edge function, and the browser folds the
 * change into the city's mirror with refreshVibecoin().
 */
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";
import { callerId } from "./owner.ts";
import { ALL_IDS, DAY_CAP, type BizId } from "./rules.ts";
import { apply, cleanShop, emptyShop, publicView, type TownAct, type TownShop } from "./town.ts";

const JSON_HEADERS = { ...corsHeaders, "Content-Type": "application/json" };
const reply = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: JSON_HEADERS });
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

const ACTS = new Set(["buy", "collect", "serve", "upgrade", "sell", "insure", "rename"]);
const CAPPED = ["biz_till", "biz_tip", "biz_sell_till"];

type Row = { id: string; owner: string | null; owner_name: string | null; state: unknown; since: string | null; tip_at: string | null; ver: number };

const ms = (v: string | null) => (v ? Date.parse(v) || 0 : 0);
const iso = (n: number) => (n ? new Date(n).toISOString() : null);

function fromRow(r: Row | null, id: BizId, now: number): TownShop {
  if (!r) return emptyShop(id);
  return cleanShop(id, { owner: r.owner, ownerName: r.owner_name ?? "", s: r.state as never, since: ms(r.since), tipAt: ms(r.tip_at), ver: r.ver }, now);
}

function toRow(t: TownShop) {
  return { owner: t.owner, owner_name: t.owner ? t.ownerName : null, state: t.s, since: iso(t.since), tip_at: iso(t.tipAt), ver: t.ver, updated_at: new Date().toISOString() };
}

async function displayName(me: string): Promise<string> {
  const { data } = await admin.from("users").select("name").eq("auth_user_id", me).maybeSingle();
  return String(data?.name ?? "").trim().slice(0, 40) || "Somebody";
}

async function paidToday(me: string): Promise<number> {
  const day = new Date().toISOString().slice(0, 10);
  const { data } = await admin.from("vibe_ledger").select("amount").eq("to_kind", "user").eq("to_ref", me).in("reason", CAPPED).gte("created_at", `${day}T00:00:00Z`);
  return (data ?? []).reduce((a: number, r: { amount: number }) => a + Number(r.amount), 0);
}

async function balanceOf(ref: string): Promise<number | null> {
  const { data } = await admin.from("vibe_balances").select("balance").eq("owner_kind", "user").eq("owner_ref", ref).maybeSingle();
  return data ? Number(data.balance) : null;
}

/** Move the balance from `was` to `to`, only if nobody else moved it meanwhile. */
async function setBalance(ref: string, was: number, to: number): Promise<boolean> {
  const { data, error } = await admin.from("vibe_balances")
    .update({ balance: to, updated_at: new Date().toISOString() })
    .eq("owner_kind", "user").eq("owner_ref", ref).eq("balance", was)
    .select("owner_ref");
  return !error && (data?.length ?? 0) === 1;
}

/** Add to a wallet, retrying a few times past anybody else's write. */
async function credit(ref: string, amount: number): Promise<boolean> {
  for (let k = 0; k < 5; k++) {
    const was = await balanceOf(ref);
    if (was == null) {
      const { error } = await admin.from("vibe_balances").insert({ owner_kind: "user", owner_ref: ref, balance: amount });
      if (!error) return true;
      continue;
    }
    if (await setBalance(ref, was, was + amount)) return true;
  }
  return false;
}

async function ledger(from: [string, string], to: [string, string], amount: number, reason: string, memo: string) {
  if (amount <= 0 || !reason) return;
  await admin.from("vibe_ledger").insert({ from_kind: from[0], from_ref: from[1], to_kind: to[0], to_ref: to[1], amount, reason, memo });
}

async function loadAll(now: number): Promise<TownShop[]> {
  const { data, error } = await admin.from("vibe_biz_shops").select("id, owner, owner_name, state, since, tip_at, ver");
  if (error) throw new Error("list failed");
  const rows = new Map((data as Row[]).map((r) => [r.id, r]));
  return ALL_IDS.map((id) => fromRow(rows.get(id) ?? null, id, now));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "POST only" }, 405);
  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return reply({ error: "bad body" }, 400);
  }
  const now = Date.now();
  try {
    const me = await callerId(admin as never, req);

    if (body.action === "list") {
      const shops = await loadAll(now);
      let lost: Array<{ memo: string; amount: number; at: string }> = [];
      let paid = 0;
      if (me) {
        paid = await paidToday(me);
        const since = Math.max(now - 7 * 86_400_000, Number(body.since) || 0);
        const { data } = await admin.from("vibe_ledger").select("memo, amount, created_at")
          .eq("to_kind", "user").eq("to_ref", me).eq("reason", "biz_bought_out").gt("created_at", new Date(since).toISOString())
          .order("created_at", { ascending: false }).limit(10);
        lost = (data ?? []).map((r: { memo: string; amount: number; created_at: string }) => ({ memo: r.memo, amount: Number(r.amount), at: r.created_at }));
      }
      return reply({ shops: shops.map((t) => publicView(t, me, now)), signedIn: !!me, paidToday: paid, room: Math.max(0, DAY_CAP - paid), lost, now });
    }

    if (body.action !== "act") return reply({ error: "unknown action" }, 400);
    if (!me) return reply({ error: "sign in to own a business" }, 401);
    const id = String(body.id ?? "") as BizId;
    if (!ALL_IDS.includes(id)) return reply({ error: "no such business" }, 400);
    const a = (body.act ?? {}) as Record<string, unknown>;
    if (!ACTS.has(String(a.kind))) return reply({ error: "unknown action" }, 400);
    const act = (a.kind === "rename" ? { kind: "rename", name: String(a.name ?? "").slice(0, 60) } : { kind: a.kind }) as TownAct;

    const shops = await loadAll(now);
    const t0 = shops.find((t) => t.id === id)!;
    const balance = await balanceOf(me);
    if (balance == null) return reply({ error: "your wallet is still opening, try again in a moment" }, 409);
    const name = await displayName(me);
    const r = apply(t0, { ref: me, name }, act, { now, balance, paidToday: await paidToday(me), owned: shops.filter((t) => t.owner === me).length });
    if ("error" in r) return reply({ error: r.error }, 409);

    // 1. The shop, on the version we read. A row that does not exist yet is inserted.
    const row = toRow(r.next);
    let { data: hit, error: e1 } = await admin.from("vibe_biz_shops").update(row).eq("id", id).eq("ver", t0.ver).select("id");
    if (!e1 && !hit?.length && t0.ver === 0) ({ data: hit, error: e1 } = await admin.from("vibe_biz_shops").insert({ id, ...row }).select("id"));
    if (e1 || (hit?.length ?? 0) !== 1) return reply({ error: "somebody got there first, have another look" }, 409);

    // 2. The caller's wallet. If it moved under us, put the shop back.
    const delta = r.pay - r.charge;
    if (delta !== 0 && !(await setBalance(me, balance, balance + delta))) {
      await admin.from("vibe_biz_shops").update({ ...toRow({ ...t0, ver: r.next.ver + 1 }) }).eq("id", id).eq("ver", r.next.ver);
      return reply({ error: "your wallet just changed, try again" }, 409);
    }

    // 3. Everybody else, and the ledger.
    if (r.charge > 0) await ledger(["user", me], ["system", "biz"], r.charge, r.reason, r.memo);
    // The part of a payout the day's cap counts is its own ledger row, so paidToday() sees it.
    const capPart = r.capped ? r.pay : r.capPart ?? 0;
    if (capPart > 0) await ledger(["system", "biz"], ["user", me], capPart, r.capped ? r.reason : "biz_sell_till", r.memo);
    if (r.pay - capPart > 0) await ledger(["system", "biz"], ["user", me], r.pay - capPart, r.reason, r.memo);
    if (r.payOther) {
      await credit(r.payOther.ref, r.payOther.amount);
      await ledger(["system", "biz"], ["user", r.payOther.ref], r.payOther.amount, "biz_bought_out", r.payOther.memo);
    }

    return reply({ shop: publicView(r.next, me, now), msg: r.msg, charge: r.charge, pay: r.pay, balance: balance + delta, room: Math.max(0, DAY_CAP - (await paidToday(me))) });
  } catch (e) {
    return reply({ error: String((e as Error).message ?? e) }, 500);
  }
});
