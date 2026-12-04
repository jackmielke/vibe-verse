// Builder tokens for the Vibe Verse MCP.
//
// A token is a signed claim, not a row: `vvb_<payload>.<sig>`, where payload
// is base64url JSON { u: user id, i: issued (ms), e: expires (s), n: nonce }
// and sig is HMAC-SHA256 over the payload with a key derived from the
// service-role key. So minting needs no table and no new secret.
//
// Revocation is per person, in their auth app_metadata (writable only with
// the service role): `mcp_not_before` voids every token issued earlier
// ("sign out everywhere"), and `mcp_blocked` shuts them out entirely.
//
// Pure WebCrypto, so the same file runs in Deno and in vitest.

export interface TokenClaims {
  u: string;
  i: number;
  e: number;
  n: string;
}

export const TOKEN_PREFIX = "vvb_";
export const TOKEN_DAYS = 90;

const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function unb64url(s: string): Uint8Array<ArrayBuffer> {
  const pad = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function key(secret: string): Promise<CryptoKey> {
  // Derive a purpose-bound key so the raw service key is never the HMAC key.
  const base = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const derived = new Uint8Array(await crypto.subtle.sign("HMAC", base, enc.encode("vibe-mcp-token-v1")));
  return await crypto.subtle.importKey("raw", derived, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function mintToken(secret: string, userId: string, now = Date.now()): Promise<{ token: string; expires: string }> {
  const nonce = new Uint8Array(9);
  crypto.getRandomValues(nonce);
  const claims: TokenClaims = { u: userId, i: now, e: Math.floor(now / 1000) + TOKEN_DAYS * 86400, n: b64url(nonce) };
  const payload = b64url(enc.encode(JSON.stringify(claims)));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await key(secret), enc.encode(payload)));
  return { token: `${TOKEN_PREFIX}${payload}.${b64url(sig)}`, expires: new Date(claims.e * 1000).toISOString() };
}

/** The claims if the token is genuine and unexpired, else null. Constant-time verify. */
export async function verifyToken(secret: string, token: string, now = Date.now()): Promise<TokenClaims | null> {
  if (!token.startsWith(TOKEN_PREFIX)) return null;
  const [payload, sig, extra] = token.slice(TOKEN_PREFIX.length).split(".");
  if (!payload || !sig || extra !== undefined) return null;
  let ok = false;
  try {
    ok = await crypto.subtle.verify("HMAC", await key(secret), unb64url(sig), enc.encode(payload));
  } catch {
    return null;
  }
  if (!ok) return null;
  try {
    const c = JSON.parse(new TextDecoder().decode(unb64url(payload))) as TokenClaims;
    if (typeof c.u !== "string" || typeof c.e !== "number" || typeof c.i !== "number") return null;
    if (c.e * 1000 < now) return null;
    return c;
  } catch {
    return null;
  }
}

/** Has this person voided tokens issued before a moment, or been shut out? */
export function revoked(claims: TokenClaims, appMeta: Record<string, unknown> | null | undefined): string | null {
  if (appMeta?.mcp_blocked === true) return "This account's Vibe Verse MCP access was switched off by an admin.";
  // Milliseconds, so a token minted the moment after "revoke all" still works.
  const nb = Number(appMeta?.mcp_not_before ?? 0);
  if (nb && claims.i < nb) return "This token was revoked. Make a new one at https://myvibeverse.com/connect";
  return null;
}
