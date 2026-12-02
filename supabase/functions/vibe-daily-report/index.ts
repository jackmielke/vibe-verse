// vibe-daily-report: one short AI recap of a day in the Vibe Verse.
//
// Runs once a day from pg_cron (just after midnight UTC) for the day that
// just ended, and reads only aggregates: vibe_daily_counts (anonymous
// tallies) and that day's vibe_builds. It writes one row to
// vibe_daily_reports, which the admin-only Daily tab shows on top.
//
// Safe to call by hand: it only ever writes a day that has ended, at most a
// week back, and never one that already has a recap, so a stranger calling it
// in a loop costs at most seven small completions, once.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.58.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const MODELS: Array<{ model: string; extra: Record<string, unknown> }> = [
  { model: "gpt-5.4-mini", extra: { reasoning_effort: "low" } },
  { model: "gpt-5-mini", extra: { reasoning_effort: "minimal" } },
  { model: "gpt-4.1-mini", extra: {} },
];

const SYSTEM = `You write the nightly recap for the Vibe Verse, a hub of browser game worlds.
You get one day's anonymous activity tallies and the list of builds people asked the AI builder for.
Write 3 to 5 short, warm, slightly playful sentences for the admin who runs it: what got built, what players got up to, anything notable (a spike, a world everyone piled into, a lot of crashes).
Plain text, no lists, no headings, no em dashes (use commas), no emoji spam (one at most). Never invent numbers that are not in the data. If almost nothing happened, say so in one friendly sentence.`;

function utcDay(d: Date) {
  return d.toISOString().slice(0, 10);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  try {
    const body = await req.json().catch(() => ({}));
    const now = new Date();
    const today = utcDay(now);
    const day = typeof body.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.day)
      ? body.day
      : utcDay(new Date(now.getTime() - 86400000));
    const weekAgo = utcDay(new Date(now.getTime() - 7 * 86400000));
    if (day >= today || day < weekAgo) return json({ ok: false, error: "day must be one of the last seven finished days" }, 400);

    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: have } = await db.from("vibe_daily_reports").select("day").eq("day", day).maybeSingle();
    if (have) return json({ ok: true, skipped: "already written" });

    const [{ data: counts }, { data: builds }] = await Promise.all([
      db.from("vibe_daily_counts").select("world_key,event,n").eq("day", day),
      db.from("vibe_builds")
        .select("prompt,status,route")
        .gte("created_at", `${day}T00:00:00Z`)
        .lt("created_at", `${day}T23:59:59.999Z`)
        .order("created_at"),
    ]);

    const facts = {
      day,
      activity: (counts ?? []).filter((c) => c.event !== "last_guest"),
      newest_guest_number: (counts ?? []).find((c) => c.event === "last_guest")?.n ?? null,
      builds: (builds ?? []).map((b) => ({ asked: String(b.prompt).slice(0, 200), outcome: b.status, where: b.route?.split(" ")[0] ?? null })),
    };

    const key = Deno.env.get("OPENAI_API_KEY");
    if (!key) return json({ ok: false, error: "OPENAI_API_KEY is not set" }, 500);
    let last = "no model";
    for (const m of MODELS) {
      const r = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: m.model,
          messages: [{ role: "system", content: SYSTEM }, { role: "user", content: JSON.stringify(facts) }],
          max_completion_tokens: 2000,
          ...m.extra,
        }),
        signal: AbortSignal.timeout(45000),
      }).catch((e) => ({ ok: false, status: 0, text: async () => String(e) }) as Response);
      if (!r.ok) { last = `${m.model} ${r.status} ${(await r.text()).slice(0, 200)}`; continue; }
      const j = await r.json();
      const summary = String(j?.choices?.[0]?.message?.content ?? "").replace(/—/g, ",").trim();
      if (!summary) { last = `${m.model} said nothing`; continue; }
      const { error } = await db.from("vibe_daily_reports").insert({ day, summary: summary.slice(0, 2000), model: m.model });
      if (error && !String(error.message).includes("duplicate")) throw error;
      return json({ ok: true, day, summary, model: m.model });
    }
    return json({ ok: false, error: last }, 502);
  } catch (e) {
    return json({ ok: false, error: String((e as Error).message ?? e) }, 500);
  }
});
