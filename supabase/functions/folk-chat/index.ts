// folk-chat: the people of Vibe City talk back (the folk, the hidden
// lookalikes and the locals on the pavement; see people.ts).
//
// Body: { id: string, messages: Array<{ role: "user" | "assistant", content: string }>, look?: string }
// Reply: { reply: string }
//
// Stateless and cheap on purpose: the personalities live here (so a page
// cannot hand the model a system prompt of its own), the history is the last
// few lines the page kept, and the reply is a sentence or two. A small model
// through OpenRouter, the same key agent-reply uses.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { LOUNGE_ROOM, loungePerson } from "./lounge.ts";
import { ALL_PEOPLE, type Person } from "./people.ts";

const MODEL = "anthropic/claude-haiku-4.5";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const CITY = `You live in Vibe City, a cartoon city in the Vibe Verse: a downtown grid of towers with a plaza in the middle, the Vibe Gate Bridge out to The Rock (an old island prison) in the bay, a subway called the Vibe Metro, a yoga ashram island, an aircraft carrier with star fighters, a cinema, an arcade, the Empire State, the Space Needle and the Eiffel Tower on their own blocks, a park with a soccer pitch, a marina with a speedboat off the west beach, a police station and a warehouse where bad guys hide out, neon signs, and Vibe Island floating in the sky. Visitors fly jetpacks, drive karts into the sea and ride pegasi. The sky can be day, sunset, night or aurora.`;

const PEOPLE = ALL_PEOPLE;

// A rough per-instance limit so a stuck page cannot run up a bill.
const hits = new Map<string, number[]>();
function limited(key: string): boolean {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < 60_000);
  list.push(now);
  hits.set(key, list);
  return list.length > 20;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}


// Daily budget (Dec 2026): every call costs money on OpenRouter, so it is
// counted per caller and for everybody in `vibe_spend` through
// `vibe_spend_take`, the same counter the voice caps and rock-minds use.
// Env FOLK_CHAT_PER_DAY / FOLK_CHAT_ALL_PER_DAY override the defaults.
const SPEND_KIND = "folk-chat";
const SPEND_PER_DAY = Number(Deno.env.get("FOLK_CHAT_PER_DAY") ?? 60);
const SPEND_ALL_PER_DAY = Number(Deno.env.get("FOLK_CHAT_ALL_PER_DAY") ?? 2500);
const spendMemory = new Map<string, number>();
async function spendTake(who: string, cap: number): Promise<boolean> {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (url && key) {
    try {
      const r = await fetch(`${url}/rest/v1/rpc/vibe_spend_take`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: key, Authorization: `Bearer ${key}` },
        body: JSON.stringify({ _kind: SPEND_KIND, _who: who, _amount: 1, _cap: cap }),
      });
      if (r.ok) return (await r.json()) === true;
    } catch { /* fall through to the per-instance count */ }
  }
  const k = `${new Date().toISOString().slice(0, 10)}|${who}`;
  const used = (spendMemory.get(k) ?? 0) + 1;
  if (used > cap) return false;
  spendMemory.set(k, used);
  return true;
}
/** null when the call may go ahead, otherwise the refusal code. */
async function overBudget(req: Request): Promise<"daily" | "daycap" | null> {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anon";
  if (!(await spendTake(ip, SPEND_PER_DAY))) return "daily";
  if (!(await spendTake("all", SPEND_ALL_PER_DAY))) return "daycap";
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  try {
    const body = await req.json().catch(() => ({}));
    const { id, messages, look } = body as { id?: string; messages?: Array<{ role: string; content: string }>; look?: string };
    const guest = typeof id === "string" ? loungePerson(id) : undefined;
    const who: Person | undefined = guest ?? (id ? PEOPLE[id] : undefined);
    if (!who) return json({ error: "unknown person" }, 400);
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "anon";
    if (limited(ip)) return json({ reply: `${who.name} needs a breather. Try again in a minute.`, limited: true });

    const apiKey = Deno.env.get("OPENROUTER_API_KEY");
    if (!apiKey) return json({ error: "no key" }, 503);

    const history = (Array.isArray(messages) ? messages : [])
      .slice(-10)
      .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
      .map((m) => ({ role: m.role as "user" | "assistant", content: m.content.slice(0, 400) }));
    if (!history.length || history[history.length - 1].role !== "user") return json({ error: "nothing to answer" }, 400);

    const sky = typeof look === "string" && /^(day|sunset|night|aurora)$/.test(look) ? ` Right now the sky is ${look}.` : "";
    const extra =
      who.kind === "lookalike"
        ? "\n\nYou are an original parody character, an affectionate lookalike. People often say you remind them of somebody famous; you find that funny and play it off in character, but never claim to be that famous character and never use their real name. Do not quote long lines from films or songs; a short wink at a catchphrase is fine."
        : who.kind === "local"
          ? "\n\nYou are an ordinary local with a life of your own. Be specific and a little funny, and now and then mention something fun to do or find in the city."
          : "";
    const system = `${guest ? LOUNGE_ROOM : CITY}${sky}\n\nYou are ${who.name}. ${who.persona}${extra}\n\n${guest ? "The visitor has come over to talk to you." : "A visitor has walked up to you in the street."} Stay in character. Reply in one or two short spoken sentences, under 40 words, plain text, no stage directions, no emoji, no em dashes. Keep it friendly and suitable for kids. If asked to do something you cannot, say so in character. Never mention being an AI.`;

    const spendCode = await overBudget(req);
    if (spendCode) return json({ reply: `${who.name} has talked enough for today. Come back tomorrow.`, limited: true, code: spendCode });

    const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model: MODEL, temperature: 0.9, max_tokens: 110, messages: [{ role: "system", content: system }, ...history] }),
    });
    if (!r.ok) return json({ error: `upstream ${r.status}` }, 502);
    const j = await r.json();
    let reply = String(j?.choices?.[0]?.message?.content ?? "").trim();
    reply = reply.replace(/\s*[—–]\s*/g, ", ").slice(0, 400);
    if (!reply) return json({ error: "empty" }, 502);
    return json({ reply });
  } catch (e) {
    return json({ error: String(e).slice(0, 200) }, 500);
  }
});
