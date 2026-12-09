// Event invites: a QR code that makes a guest a builder for one night.
//
// Jack hosts an evening where everybody plays in Vibe City together and each
// guest ships one build through Ask Vibey. An admin makes an invite in the
// panel's Invite tab; guests scan its QR, sign in, and can build until the
// invite runs out.
//
// An invite is a signed claim, not a row (the vibe-mcp token's pattern):
// `vvi_<payload>.<sig>`, payload base64url JSON, sig HMAC-SHA256 with a key
// derived from the service-role key. Joining writes the guest's own auth
// app_metadata (`event_until` ms, `event_credits`, `event_invite`), which only
// the service role can write, so there is no new table and no new secret.
// Who joined, and an invite an admin ended early, are rows in the existing
// `wizard_requests` log under world_id "invite".
//
// Pure WebCrypto, so the same file runs in Deno and in vitest.

export interface InviteClaims {
  /** Invite id: who joined and "end it now" are filed against it. */
  i: string;
  /** Host's auth user id: guests land beside them. */
  h: string;
  /** Host's display name, for the join page. */
  hn: string;
  /** Expires, in seconds. Guests can build until then. */
  e: number;
  /** Build credits each guest gets (Fast 1, Smart 3). */
  c: number;
  /** Where in /city they land (`?spawn=`), "" for the default. */
  s: string;
  /** What the evening is called, shown on the join page. */
  l: string;
  /** Most guests that may join. */
  m: number;
}

export const INVITE_PREFIX = "vvi_";
/** Longest an invite may last. An event, not a membership. */
export const MAX_HOURS = 48;
/** Most credits an invite may hand each guest. */
export const MAX_CREDITS = 10;
/** Most guests on one invite, so a photographed QR cannot run up a bill. */
export const MAX_GUESTS = 100;
/** Spawns an invite may name: the plain words in City's `?spawn=` list. */
const SPAWN = /^[a-z0-9-]{0,24}$/;

const enc = new TextEncoder();

export function b64url(bytes: Uint8Array): string {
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
  const base = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const derived = new Uint8Array(await crypto.subtle.sign("HMAC", base, enc.encode("vibe-event-invite-v1")));
  return await crypto.subtle.importKey("raw", derived, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export interface InviteInput {
  hostId: string;
  hostName: string;
  hours?: unknown;
  credits?: unknown;
  spawn?: unknown;
  label?: unknown;
  guests?: unknown;
}

/** The claims an admin's choices turn into, clamped to the limits above. */
export function inviteClaims(input: InviteInput, now = Date.now(), id?: string): InviteClaims {
  const hours = Math.min(MAX_HOURS, Math.max(0.5, Number(input.hours) || 6));
  const credits = Math.round(Math.min(MAX_CREDITS, Math.max(1, Number(input.credits) || 3)));
  const guests = Math.round(Math.min(MAX_GUESTS, Math.max(1, Number(input.guests) || 40)));
  const spawn = String(input.spawn ?? "").toLowerCase().trim();
  const label = String(input.label ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  let nid = id;
  if (!nid) {
    const n = new Uint8Array(6);
    crypto.getRandomValues(n);
    nid = b64url(n);
  }
  return {
    i: nid,
    h: input.hostId,
    hn: input.hostName.slice(0, 32),
    e: Math.floor(now / 1000 + hours * 3600),
    c: credits,
    s: SPAWN.test(spawn) ? spawn : "",
    l: label,
    m: guests,
  };
}

export async function mintInvite(secret: string, claims: InviteClaims): Promise<string> {
  const payload = b64url(enc.encode(JSON.stringify(claims)));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await key(secret), enc.encode(payload)));
  return `${INVITE_PREFIX}${payload}.${b64url(sig)}`;
}

/** The claims if the invite is genuine and unexpired, else a reason. */
export async function verifyInvite(
  secret: string,
  token: string,
  now = Date.now(),
): Promise<{ ok: true; claims: InviteClaims } | { ok: false; why: string }> {
  const bad = { ok: false as const, why: "That invite link is not right. Scan the code again." };
  if (typeof token !== "string" || !token.startsWith(INVITE_PREFIX)) return bad;
  const [payload, sig, extra] = token.slice(INVITE_PREFIX.length).split(".");
  if (!payload || !sig || extra !== undefined) return bad;
  try {
    if (!(await crypto.subtle.verify("HMAC", await key(secret), unb64url(sig), enc.encode(payload)))) return bad;
  } catch {
    return bad;
  }
  let c: InviteClaims;
  try {
    c = JSON.parse(new TextDecoder().decode(unb64url(payload))) as InviteClaims;
  } catch {
    return bad;
  }
  if (typeof c.i !== "string" || typeof c.h !== "string" || typeof c.e !== "number" || typeof c.c !== "number") return bad;
  if (c.e * 1000 < now) return { ok: false, why: "That invite has ended. Ask the host for a fresh one." };
  return { ok: true, claims: c };
}

/**
 * Read an invite without checking it, for the join page to say whose party
 * it is before anybody signs in. Never trust this for anything else.
 */
export function peekInvite(token: string): InviteClaims | null {
  if (typeof token !== "string" || !token.startsWith(INVITE_PREFIX)) return null;
  const payload = token.slice(INVITE_PREFIX.length).split(".")[0];
  try {
    const c = JSON.parse(new TextDecoder().decode(unb64url(payload))) as InviteClaims;
    return typeof c.i === "string" && typeof c.e === "number" ? c : null;
  } catch {
    return null;
  }
}

/** What an event guest's app_metadata grants right now, if anything. */
export function eventGrant(
  meta: Record<string, unknown> | null | undefined,
  now = Date.now(),
): { until: number; credits: number; invite: string } | null {
  const until = Number(meta?.event_until);
  if (!Number.isFinite(until) || until <= now) return null;
  const credits = Math.round(Math.min(MAX_CREDITS, Math.max(0, Number(meta?.event_credits) || 0)));
  return { until, credits, invite: String(meta?.event_invite ?? "") };
}
