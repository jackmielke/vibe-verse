/**
 * Designs: a thing you can look at before it exists, then put down yourself.
 *
 * Ask Vibey's "Make a thing" asks the Wizard for ONE thing and gets it back
 * without anything being stored. The player turns it round in a preview,
 * asks for changes, then walks into the world and places it where they want.
 * Only then does it become a `wizard_edits` row that everybody sees.
 *
 * The catch is that the browser now holds the thing between the two steps,
 * and a browser can send anything. So a design comes back signed: an HMAC
 * over its content (parts, name, motion, effect, glow), keyed off the
 * service-role key like the MCP tokens are. Placing checks the signature,
 * so what lands in the shared world is exactly what the moderated model
 * drew, and the only things the player chooses are where, which way round
 * and how big. No new secret, no table.
 *
 * Pure WebCrypto, so the same file runs in Deno and in vitest.
 */
import { cleanThing, LIMITS, scopedId, type Thing, type Vec3 } from "./spec.ts";

const enc = new TextEncoder();

/** The bits of a thing that the model decided, in a fixed order. */
export function designContent(t: Thing): string {
  return JSON.stringify({ name: t.name, parts: t.parts, a: t.a ?? null, fx: t.fx ?? null, light: t.light ?? null });
}

/**
 * A model's thing → a design: cleaned, standing at the origin, facing +z,
 * with no owner. The id is kept as a readable hint for the stored id later.
 */
export function normaliseDesign(raw: unknown, maxParts: number = LIMITS.smart.parts): Thing | null {
  const t = cleanThing(raw, maxParts);
  if (!t) return null;
  const out: Thing = { id: t.id, name: t.name, at: [0, 0, 0], yaw: 0, scale: t.scale ?? 1, parts: t.parts };
  if (t.a) out.a = t.a;
  if (t.fx) out.fx = t.fx;
  if (t.light) out.light = t.light;
  return out;
}

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function key(secret: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const derived = new Uint8Array(await crypto.subtle.sign("HMAC", base, enc.encode("vibe-wizard-design-v1")));
  return await crypto.subtle.importKey("raw", derived, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}

export async function signDesign(secret: string, t: Thing): Promise<string> {
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await key(secret), enc.encode(designContent(t))));
  return "d1." + b64url(sig);
}

/** Constant-time comparison of the expected and the offered signature. */
export async function verifyDesign(secret: string, t: Thing, token: unknown): Promise<boolean> {
  if (typeof token !== "string" || !token.startsWith("d1.")) return false;
  const want = await signDesign(secret, t);
  if (want.length !== token.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ token.charCodeAt(i);
  return diff === 0;
}

const round = (n: number) => Math.round(n * 100) / 100;
const finite = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);

/**
 * A verified design + where the player put it → the thing that is stored.
 * `scale` is the player's size dial, on top of the design's own scale.
 */
export function placedThing(design: Thing, opts: { at: unknown; yaw: unknown; scale: unknown; prefix: string; by: string }): Thing {
  const at = Array.isArray(opts.at) ? opts.at : [];
  const pos: Vec3 = [
    round(Math.max(-100000, Math.min(100000, finite(at[0], 0)))),
    round(Math.max(-100000, Math.min(100000, finite(at[1], 0)))),
    round(Math.max(-100000, Math.min(100000, finite(at[2], 0)))),
  ];
  const yaw = Math.round((((finite(opts.yaw, 0) % 360) + 540) % 360 - 180) * 10) / 10;
  const dial = Math.max(0.25, Math.min(4, finite(opts.scale, 1)));
  const scale = Math.round(Math.max(0.05, Math.min(20, (design.scale ?? 1) * dial)) * 1000) / 1000;
  return { ...design, id: scopedId(opts.prefix, design.id, 0), at: pos, yaw, scale, by: opts.by.slice(0, 32) };
}

/** What the Wizard is told on top of his usual persona when a design is asked for. */
export function designBrief(hasBase: boolean): string {
  return `
THIS IS A DESIGN, NOT A WISH. The player is in Build mode: they will see your thing in a turntable preview,
maybe ask for changes, and then place it in the world themselves. So:
- Grant exactly ONE "add" op with ONE thing. No edits, no removes, nothing else.
- Put it at [0,0,0] with yaw 0; the player chooses where it goes and which way it faces.
- Build it around its own origin, base at y=0, front facing +z. Make it as detailed and well made as the budget allows:
  a building has walls, a roof, a door, windows, trim and a few charming details; a creature has a face.
- Give it a short, proper "name" (two or three words, title case) that reads well on a sign.
${hasBase
    ? `- CURRENT_DESIGN is what the player is looking at now. Change it as they ask and return the WHOLE new thing,
  keeping everything they did not ask to change. Keep its id.`
    : ""}
`;
}
