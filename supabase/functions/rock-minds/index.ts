// rock-minds: one batch of thought bubbles for The Rock in Vibe City.
//
// The page sends who is standing near the player (ids, names, a one-line
// role) and a few plain phrases about what just happened; this answers with
// one short thought per person, in one call to a small model. The page shows
// scripted thoughts the rest of the time (src/city/quests/rockLines.ts), so
// this is seasoning, and it is capped like it:
//
//   - per caller (IP) per day and for everybody per day, counted in
//     `vibe_spend` through `vibe_spend_take` (the voice caps' table);
//   - max_tokens 260, at most 6 people per call, inputs trimmed hard.
//
// Env: OPENROUTER_API_KEY (shared with folk-chat), ROCK_MINDS_PER_DAY
// (per caller, default 8), ROCK_MINDS_ALL_PER_DAY (everybody, default 400).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const MODEL = "anthropic/claude-haiku-4.5";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

type Db = ReturnType<typeof createClient>;
/** Fallback when vibe_spend is not reachable: per instance, resets on restart. */
const memory = new Map<string, number>();
async function take(db: Db | null, kind: string, who: string, amount: number, cap: number): Promise<boolean> {
  if (db) {
    const { data, error } = await db.rpc("vibe_spend_take", { _kind: kind, _who: who, _amount: amount, _cap: cap });
    if (!error) return data === true;
  }
  const key = `${new Date().toISOString().slice(0, 10)}|${kind}|${who}`;
  const used = (memory.get(key) ?? 0) + amount;
  if (used > cap) return false;
  memory.set(key, used);
  return true;
}

const clean = (s: unknown, n: number) => (typeof s === "string" ? s.replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, n) : "");

const SYSTEM = `You write thought bubbles for characters on The Rock, a cartoon island prison in the bay of Vibe City (a kid-friendly, GTA Junior style game: water guns and paintball, nobody gets hurt). Inmates are notorious crooks who are all in for something ridiculous; guards carry water guns and are a bit tired. A visitor (the player) is walking around the island.

For each character listed, write ONE private thought reacting to what just happened, in that character's own voice. Thoughts, not speech: what goes through their head. Under 14 words each. Funny, specific, suitable for kids. No emoji, no em dashes, no quotation marks around the thought. Never mention being an AI.

Answer with JSON only: {"thoughts":[{"id":"<id>","text":"<thought>"}]}`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const cast = (Array.isArray(body.cast) ? body.cast : [])
      .slice(0, 6)
      .map((c: Record<string, unknown>) => ({ id: clean(c?.id, 24), name: clean(c?.name, 40), role: clean(c?.role, 160) }))
      .filter((c) => /^[a-z0-9_-]+$/i.test(c.id) && c.name);
    if (!cast.length) return json({ error: "nobody to think" }, 400);
    const events = (Array.isArray(body.events) ? body.events : []).slice(-6).map((e) => clean(e, 120)).filter(Boolean);

    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const db = url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anon";
    const perDay = Number(Deno.env.get("ROCK_MINDS_PER_DAY") ?? 8);
    const allDay = Number(Deno.env.get("ROCK_MINDS_ALL_PER_DAY") ?? 400);
    if (!(await take(db, "rock-minds", ip, 1, perDay))) return json({ thoughts: [], code: "daily" });
    if (!(await take(db, "rock-minds", "all", 1, allDay))) return json({ thoughts: [], code: "daycap" });

    const apiKey = Deno.env.get("OPENROUTER_API_KEY");
    if (!apiKey) return json({ thoughts: [], error: "no key" }, 503);

    const scene = [
      body.night ? "It is night; the searchlights are sweeping." : "It is daytime.",
      body.riot ? "A pudding food fight riot is happening in the yard right now." : "",
      body.breakOn ? "Somebody is trying to break Lucky Lou out of his cage." : "",
      events.length ? `What just happened, oldest first: ${events.join("; ")}.` : "Nothing much has happened yet; the visitor just arrived.",
    ]
      .filter(Boolean)
      .join(" ");
    const who = cast.map((c) => `- ${c.id}: ${c.name}, ${c.role}`).join("\n");

    const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: MODEL,
        temperature: 1,
        max_tokens: 260,
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: `${scene}\n\nCharacters:\n${who}` },
        ],
      }),
    });
    if (!r.ok) return json({ thoughts: [], error: `upstream ${r.status}` }, 502);
    const j = await r.json();
    const raw = String(j?.choices?.[0]?.message?.content ?? "");
    const m = raw.match(/\{[\s\S]*\}/);
    let thoughts: Array<{ id: string; text: string }> = [];
    try {
      const parsed = JSON.parse(m ? m[0] : raw);
      const ids = new Set(cast.map((c) => c.id));
      thoughts = (Array.isArray(parsed?.thoughts) ? parsed.thoughts : [])
        .filter((t: { id?: unknown; text?: unknown }) => typeof t?.id === "string" && ids.has(t.id) && typeof t?.text === "string")
        .map((t: { id: string; text: string }) => ({ id: t.id, text: t.text.replace(/\s*[—–]\s*/g, ", ").replace(/^["']|["']$/g, "").trim().slice(0, 120) }))
        .filter((t: { text: string }) => t.text);
    } catch {
      thoughts = [];
    }
    return json({ thoughts });
  } catch (e) {
    return json({ thoughts: [], error: String(e).slice(0, 200) }, 500);
  }
});
