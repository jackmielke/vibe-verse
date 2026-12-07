import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";

// Execute the deployed function's actual claim handler, without Deno or credentials.
const source = readFileSync("supabase/functions/vibe-economy/index.ts", "utf8");
const start = source.indexOf("const GUEST_CLAIMS_PER_ACCOUNT =");
const end = source.indexOf("// ---- Vibe City's own coins", start);
const compiled = ts.transpileModule(
  source.slice(start, end) + "\nexport { claimGuest };",
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;

function rig(options: { count?: number; previous?: boolean; countError?: string; lockCode?: string } = {}) {
  const writes = vi.fn();
  const readBalance = vi.fn(async () => 25);
  const setBalance = vi.fn(async () => {});
  const client = {
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: "account" } } })) },
    from: (table: string) => {
      let head = false;
      const chain = {
        select: (_fields: string, opts?: { head?: boolean }) => { head = !!opts?.head; return chain; },
        eq: () => chain,
        maybeSingle: async () => ({ data: table === "vibe_guest_claims" && options.previous ? { guest_ref: "guest" } : null }),
        insert: async (row: unknown) => {
          writes(table, row);
          return { error: options.lockCode ? { code: options.lockCode, message: "write failed" } : null };
        },
        update: (row: unknown) => { writes(table, row); return chain; },
        upsert: async (row: unknown) => { writes(table, row); return { error: null }; },
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(resolve({
          count: head ? options.count ?? 0 : null,
          error: head && options.countError ? { message: options.countError } : null,
        })),
      };
      return chain;
    },
  };
  const exports: { claimGuest?: (db: unknown, req: Request, body: unknown) => Promise<unknown> } = {};
  new Function("exports", "isAccountRef", "balanceOf", "ensureWallet", "setBalance", "ownedKeys", "loadoutOf", compiled)(
    exports, async () => false, readBalance, async () => 100, setBalance,
    async () => [], async () => ({ hat: "none", flame: "mint", jetpack: "stock", character: "vibey" }),
  );
  const claim = exports.claimGuest;
  if (!claim) throw new Error("claimGuest was not loaded");
  return { run: () => claim(client, new Request("https://example.com", { headers: { Authorization: "Bearer test" } }), { guestRef: "guest" }), writes, readBalance, setBalance };
}

describe("guest wallet claim outcomes", () => {
  it("at three claims skips the transfer without touching either balance", async () => {
    const r = rig({ count: 3 });
    expect(await r.run()).toEqual({ claimed: 0, itemsMoved: 0, skipped: "guest_claim_limit" });
    expect(r.writes).not.toHaveBeenCalled();
    expect(r.readBalance).not.toHaveBeenCalled();
    expect(r.setBalance).not.toHaveBeenCalled();
  });
  it("below three claims still transfers the guest's coins", async () => {
    const r = rig({ count: 2 });
    expect(await r.run()).toEqual({ claimed: 25, itemsMoved: 0, balance: 125 });
    expect(r.setBalance).toHaveBeenCalledWith(expect.anything(), "user", "guest", 0);
    expect(r.setBalance).toHaveBeenCalledWith(expect.anything(), "user", "account", 125);
  });
  it("repeating an already claimed key is a no-op even at the limit", async () => {
    const r = rig({ previous: true, count: 3 });
    expect(await r.run()).toEqual({ claimed: 0, itemsMoved: 0, skipped: "already_claimed" });
    expect(r.writes).not.toHaveBeenCalled();
  });
  it("a duplicate-key race never moves money twice", async () => {
    const r = rig({ lockCode: "23505" });
    expect(await r.run()).toEqual({ claimed: 0, itemsMoved: 0, skipped: "already_claimed" });
    expect(r.setBalance).not.toHaveBeenCalled();
  });
  it("a failed count cannot bypass the cap", async () => {
    const r = rig({ countError: "read failed" });
    await expect(r.run()).rejects.toThrow("read failed");
    expect(r.writes).not.toHaveBeenCalled();
  });
  it("real storage failures are not mistaken for duplicate claims", async () => {
    const r = rig({ lockCode: "08006" });
    await expect(r.run()).rejects.toThrow("write failed");
    expect(r.setBalance).not.toHaveBeenCalled();
  });
});