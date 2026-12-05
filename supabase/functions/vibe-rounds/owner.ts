// owner.ts — whose wallet is this request allowed to touch?
//
// Until Dec 2026 every action trusted the `ownerRef` in the request body, so
// anybody who knew (or guessed) an account id could spend from it, tip from
// it or read it, and anybody could mint a fresh guest wallet by inventing an
// id. This is the one place that decides instead:
//
//   * A signed-in caller (a real user JWT in Authorization) always gets THEIR
//     OWN wallet, whatever the body says. The browser already sends the
//     session's id there, so for an honest client nothing changes.
//   * A caller without a session is a guest. A guest may use any guest id
//     (that is all a guest wallet is: a key in localStorage), but never an id
//     that belongs to an account. Signing in is the only way into an account's
//     coins.
//
// Copied verbatim into vibe-explore and vibe-rounds: Lovable deploys each
// function folder on its own, so a shared ../_shared import is not safe here.

type Supa = {
  auth: {
    getUser: (jwt: string) => Promise<{ data: { user: { id: string } | null } }>;
    admin: { getUserById: (id: string) => Promise<{ data: { user: unknown } | null }> };
  };
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function bearer(req: Request): string {
  return (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
}

function jwtRole(token: string): string | null {
  const part = token.split(".")[1];
  if (!part) return null;
  try {
    const json = atob(part.replace(/-/g, "+").replace(/_/g, "/"));
    return String(JSON.parse(json)?.role ?? "") || null;
  } catch {
    return null;
  }
}

/** True when the caller holds the service-role key (another edge function). */
export function isServiceCaller(req: Request): boolean {
  const token = bearer(req);
  if (!token) return false;
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  return (key !== "" && token === key) || jwtRole(token) === "service_role";
}

/** The signed-in caller's auth id, or null for a guest (anon key, no header). */
export async function callerId(supabase: Supa, req: Request): Promise<string | null> {
  const token = bearer(req);
  // The anon key is a JWT too; only a session token has role "authenticated".
  if (!token || jwtRole(token) !== "authenticated") return null;
  try {
    const { data } = await supabase.auth.getUser(token);
    return data?.user?.id ?? null;
  } catch {
    return null;
  }
}

const accountCache = new Map<string, boolean>();

export async function isAccountRef(supabase: Supa, ref: string): Promise<boolean> {
  if (!UUID.test(ref)) return false;
  const hit = accountCache.get(ref);
  if (hit !== undefined) return hit;
  let yes = false;
  try {
    const { data } = await supabase.auth.admin.getUserById(ref);
    yes = !!data?.user;
  } catch {
    yes = false;
  }
  if (accountCache.size > 5000) accountCache.clear();
  accountCache.set(ref, yes);
  return yes;
}

export interface Who {
  /** The wallet this request may use. */
  ref: string;
  /** True when it is a signed-in account rather than a guest key. */
  account: boolean;
}

/**
 * Resolve the wallet a player request may touch. `claimed` is the ownerRef
 * from the body; it is only honoured for guests, and only when it is not an
 * account's id.
 */
export async function resolveOwner(supabase: Supa, req: Request, claimed: unknown): Promise<Who> {
  const me = await callerId(supabase, req);
  if (me) return { ref: me, account: true };
  const ref = String(claimed ?? "").trim();
  if (!ref) throw new Error("player wallet required");
  if (ref.length > 80) throw new Error("not a wallet id");
  if (await isAccountRef(supabase, ref)) throw new Error("sign in to use that wallet");
  return { ref, account: false };
}
