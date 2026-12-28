/**
 * vibe-stars: idea stars in the Life Star's Unknown, shared by everybody.
 *
 *   { action: "list" }                                  -> { stars: [{ id, words, name }] }
 *   { action: "place", words: [4 ids], device: string } -> { ok: true, id }
 *
 * An idea is four ids from ideas.ts and nothing else, so nothing typed ever
 * reaches the sky. Guests may place too (it is a kind word board), capped
 * per device and per account a day, and for everybody a day.
 */
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";
import { validIdea } from "./ideas.ts";

const JSON_HEADERS = { ...corsHeaders, "Content-Type": "application/json" };
const reply = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: JSON_HEADERS });
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

const SHOW = 500;
const PER_DAY = 5;
const ALL_PER_DAY = 3000;

async function sha(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`vibe-stars:${s}`));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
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

  if (body.action === "list") {
    const { data, error } = await admin.from("vibe_idea_stars").select("id, words, name").order("id", { ascending: false }).limit(SHOW);
    if (error) return reply({ error: "list failed" }, 500);
    return reply({ stars: (data ?? []).filter((r) => validIdea(r.words)) });
  }

  if (body.action === "place") {
    if (!validIdea(body.words)) return reply({ error: "Ideas are made from the word board only" }, 400);
    const deviceKey = typeof body.device === "string" ? body.device.slice(0, 64) : "";
    const jwt = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
    const { data: who } = jwt ? await admin.auth.getUser(jwt) : { data: { user: null } };
    const me = who?.user ?? null;
    if (!me && deviceKey.length < 16) return reply({ error: "no device" }, 400);
    const device = deviceKey ? await sha(deviceKey) : null;
    const since = new Date(Date.now() - 864e5).toISOString();
    const mine = admin.from("vibe_idea_stars").select("id", { count: "exact", head: true }).gte("created_at", since);
    const { count: own } = me ? await mine.eq("account", me.id) : await mine.eq("device", device);
    if ((own ?? 0) >= PER_DAY) return reply({ error: "That is plenty of stars for today. Come back tomorrow." }, 429);
    const { count: all } = await admin.from("vibe_idea_stars").select("id", { count: "exact", head: true }).gte("created_at", since);
    if ((all ?? 0) >= ALL_PER_DAY) return reply({ error: "The sky is full for today." }, 429);
    let name: string | null = null;
    if (me) {
      const { data: u } = await admin.from("users").select("name").eq("auth_user_id", me.id).maybeSingle();
      name = u?.name ? String(u.name).trim().slice(0, 40) || null : null;
    }
    const { data, error } = await admin.from("vibe_idea_stars").insert({ words: body.words, account: me?.id ?? null, device, name }).select("id").single();
    if (error) return reply({ error: "place failed" }, 500);
    return reply({ ok: true, id: data.id });
  }

  return reply({ error: "unknown action" }, 400);
});
