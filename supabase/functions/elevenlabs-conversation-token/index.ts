// elevenlabs-conversation-token: mints a short-lived token for one live voice
// call with an ElevenLabs agent (Nimbus, Einstein, Feynman, Vibey).
//
// A live call is the most expensive thing in the Vibe Verse per minute, so
// this function is where the budget is held:
//
// - Only our agents. A caller may not name any agent id in the workspace,
//   or this is a free voice line on Jack's key.
// - Daily caps, per caller (signed-in user, else IP) and for everybody
//   together, counted in `vibe_spend` through `vibe_spend_take`. Admins skip
//   them. If that table is missing, a per-instance counter holds the line.
// - Each call is also capped at five minutes on the agent itself
//   (max_duration_seconds, set in ElevenLabs), so a tab left open cannot run
//   up an hour.
//
// Env: ELEVENLABS_API_KEY (required), ELEVENLABS_AGENT_ID (default agent),
// ELEVENLABS_ALLOWED_AGENTS (extra ids, comma separated),
// VOICE_CALLS_PER_DAY (default 4), VOICE_CALLS_ALL_PER_DAY (default 30).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

/** The Vibe Verse's own voice characters. Anything else is refused. */
const AGENTS = new Set([
  "agent_8301m8t8ekz2eqrshv7tqafmk32w", // Nimbus, Vibe Island plaza
  "agent_5801m8z9yak9fex8hnbkvshg0ys5", // Albert Einstein, Science Center
  "agent_3501m8z9ybq0fvj8k4eaqbesrdb5", // Richard Feynman, Science Center
  "agent_8801kq9f9072fgytesm2dvz4m70j", // Vibey
  ...(Deno.env.get("ELEVENLABS_ALLOWED_AGENTS") ?? "").split(",").map((s) => s.trim()).filter(Boolean),
]);

const PER_CALLER = Number(Deno.env.get("VOICE_CALLS_PER_DAY") ?? 4);
const FOR_EVERYBODY = Number(Deno.env.get("VOICE_CALLS_ALL_PER_DAY") ?? 30);

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

async function sha(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

type Db = ReturnType<typeof createClient>;

/** Fallback when vibe_spend is not there: per instance, resets on restart. */
const memory = new Map<string, number>();
async function take(db: Db, kind: string, who: string, amount: number, cap: number): Promise<boolean> {
  const { data, error } = await db.rpc("vibe_spend_take", { _kind: kind, _who: who, _amount: amount, _cap: cap });
  if (!error) return data === true;
  const key = `${new Date().toISOString().slice(0, 10)}|${kind}|${who}`;
  const used = (memory.get(key) ?? 0) + amount;
  if (used > cap) return false;
  memory.set(key, used);
  return true;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    const apiKey = Deno.env.get("ELEVENLABS_API_KEY");
    if (!apiKey) return reply({ error: "ElevenLabs is not connected to this project" }, 500);

    let agentId: string | null = null;
    if (req.method === "POST") {
      const body = await req.json().catch(() => null);
      if (body && typeof body.agentId === "string") agentId = body.agentId.trim();
    }
    if (!agentId) agentId = new URL(req.url).searchParams.get("agentId");
    if (!agentId) agentId = Deno.env.get("ELEVENLABS_AGENT_ID") ?? null;
    if (!agentId) return reply({ error: "No ElevenLabs agent configured" }, 400);

    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    // Who is calling: a signed-in user if there is one, else the IP.
    let userId: string | null = null;
    let admin = false;
    const auth = req.headers.get("Authorization") ?? "";
    if (auth.startsWith("Bearer ") && auth.split(".").length === 3) {
      const { data } = await db.auth.getUser(auth.slice(7)).catch(() => ({ data: null }));
      userId = data?.user?.id ?? null;
      if (userId) {
        const { data: ok } = await db.rpc("has_role", { _user_id: userId, _role: "admin" });
        admin = !!ok;
      }
    }

    if (!AGENTS.has(agentId) && !admin) {
      return reply({ error: "That voice is not part of the Vibe Verse.", code: "agent" }, 403);
    }

    if (!admin) {
      const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
      const who = userId ? `u:${userId}` : `ip:${await sha(ip)}`;
      if (!(await take(db, "voice-call", who, 1, PER_CALLER))) {
        return reply({ error: "That is all the talking for today. Come back tomorrow!", code: "daily" }, 429);
      }
      if (!(await take(db, "voice-call", "*", 1, FOR_EVERYBODY))) {
        return reply({ error: "Everybody has talked a lot today. The voices are resting until tomorrow.", code: "daycap" }, 429);
      }
    }

    const resp = await fetch(
      `https://api.elevenlabs.io/v1/convai/conversation/token?agent_id=${encodeURIComponent(agentId)}`,
      { headers: { "xi-api-key": apiKey } },
    );
    const text = await resp.text();
    if (!resp.ok) return reply({ error: `ElevenLabs token request failed: ${resp.status} ${text.slice(0, 200)}` }, resp.status);
    return new Response(text, { status: 200, headers: { ...cors, "Content-Type": "application/json" } });
  } catch (err) {
    return reply({ error: err instanceof Error ? err.message : String(err) }, 500);
  }
});
