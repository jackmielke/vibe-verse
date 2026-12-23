/**
 * vibe-chat: sends Vibe Chat messages, finds people, and emails a person
 * about a new direct message if they turned that on.
 *
 * A message is a list of word ids from `words.ts` and nothing else, so
 * nobody can type a bad word at anybody (Jack, Dec 22 2026). Reading is not
 * here: the browser reads `vibe_chat_messages` directly under RLS.
 *
 *   POST (Authorization: Bearer <user jwt>)
 *     { action: "send", room: "lobby" | "dm:<a>:<b>", words: string[], char? }
 *         -> { ok, message }
 *     { action: "people", q? }        -> { people: [{ id, name }] }
 *     { action: "names", ids }        -> { names: { [id]: name } }
 *     { action: "status" }            -> { emailReady, email, hasEmail }
 *   GET ?unsub=<user id>&t=<sig>      -> a page that turns email alerts off
 *
 * Email goes through Resend when the function secret RESEND_API_KEY is set
 * (and VIBE_CHAT_FROM, a sender on a verified domain). Without it, the
 * switch still saves and the browser says email is not set up yet.
 */
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";
import { cleanWords, dmOther, LOBBY, render } from "./words.ts";

const JSON_HEADERS = { ...corsHeaders, "Content-Type": "application/json" };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });

const SITE = "https://myvibeverse.com";
const EMAIL_EVERY_MS = 15 * 60_000;
const BURST = { n: 4, ms: 10_000 };
const DAILY = 400;

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

async function sign(userId: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(`vibe-chat-unsub:${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(userId)));
  return Array.from(sig.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

async function nameOf(userId: string): Promise<string> {
  const { data } = await admin.from("users").select("name, username").eq("auth_user_id", userId).limit(1).maybeSingle();
  const n = (data?.name || data?.username || "").trim();
  return n ? n.slice(0, 40) : "A friend";
}

async function prefsOf(userId: string): Promise<{ email_on: boolean; blocked: string[] }> {
  const { data } = await admin.from("vibe_chat_prefs").select("email_on, blocked").eq("user_id", userId).maybeSingle();
  return { email_on: !!data?.email_on, blocked: (data?.blocked as string[] | null) ?? [] };
}

async function emailAbout(recipient: string, room: string, from: string, text: string): Promise<void> {
  const key = Deno.env.get("RESEND_API_KEY");
  const sender = Deno.env.get("VIBE_CHAT_FROM") || "Vibe Verse <messages@myvibeverse.com>";
  if (!key) return;
  const prefs = await prefsOf(recipient);
  if (!prefs.email_on) return;

  // One email per conversation per 15 minutes, so a back and forth is not a flood.
  const { data: last } = await admin.from("vibe_chat_emails").select("sent_at").eq("recipient", recipient).eq("room", room).maybeSingle();
  if (last && Date.now() - new Date(last.sent_at as string).getTime() < EMAIL_EVERY_MS) return;
  // Already read it here? Then no email.
  const { data: read } = await admin.from("vibe_chat_reads").select("updated_at").eq("user_id", recipient).eq("room", room).maybeSingle();
  if (read && Date.now() - new Date(read.updated_at as string).getTime() < 60_000) return;

  const { data: u } = await admin.auth.admin.getUserById(recipient);
  const to = u?.user?.email;
  if (!to) return;
  await admin.from("vibe_chat_emails").upsert({ recipient, room, sent_at: new Date().toISOString() });

  const other = dmOther(room, recipient);
  const open = `${SITE}/messages${other ? `?with=${other}` : ""}`;
  const unsub = `${Deno.env.get("SUPABASE_URL")}/functions/v1/vibe-chat?unsub=${recipient}&t=${await sign(recipient)}`;
  const html = `<!doctype html><html><body style="margin:0;background:#f4f4f8;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif">
<div style="max-width:460px;margin:32px auto;background:#fff;border-radius:20px;padding:28px 26px;color:#14142b">
<div style="font-size:13px;color:#8a8aa3;letter-spacing:.08em;text-transform:uppercase">Vibe Verse</div>
<h1 style="font-size:20px;margin:10px 0 18px">${esc(from)} sent you a message</h1>
<div style="background:#efeaff;border-radius:16px 16px 16px 4px;padding:14px 16px;font-size:16px;line-height:1.4">${esc(text)}</div>
<a href="${open}" style="display:inline-block;margin-top:22px;background:#14142b;color:#fff;text-decoration:none;border-radius:999px;padding:12px 20px;font-weight:600;font-size:14px">Reply in the Vibe Verse</a>
<p style="margin-top:26px;font-size:12px;color:#9a9ab0">You turned on email alerts for messages. <a href="${unsub}" style="color:#9a9ab0">Turn them off</a>.</p>
</div></body></html>`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: sender,
      to: [to],
      subject: `${from} sent you a message`,
      html,
      text: `${from} sent you a message in the Vibe Verse:\n\n"${text}"\n\nReply: ${open}\n\nTurn off these emails: ${unsub}`,
      headers: { "List-Unsubscribe": `<${unsub}>` },
    }),
  });
  if (!res.ok) console.error("resend", res.status, await res.text().catch(() => ""));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const url = new URL(req.url);
  if (req.method === "GET" && url.searchParams.has("unsub")) {
    const id = url.searchParams.get("unsub") ?? "";
    const ok = /^[0-9a-f-]{36}$/.test(id) && url.searchParams.get("t") === (await sign(id));
    if (ok) await admin.from("vibe_chat_prefs").upsert({ user_id: id, email_on: false, updated_at: new Date().toISOString() });
    const body = ok
      ? "Done. You will not get emails about Vibe Verse messages any more. You can turn them back on in Messages."
      : "That link did not work. You can turn email alerts off in Messages, in the Vibe Verse.";
    return new Response(
      `<!doctype html><meta name=viewport content="width=device-width"><body style="font-family:sans-serif;max-width:420px;margin:60px auto;padding:0 20px;color:#14142b"><h2>Vibe Verse</h2><p>${body}</p><a href="${SITE}/messages">Open Messages</a></body>`,
      { headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  }
  // Whether email can go out at all; says nothing about anybody.
  if (req.method === "GET" && url.searchParams.has("ready")) {
    return reply({ emailReady: !!Deno.env.get("RESEND_API_KEY"), from: !!Deno.env.get("VIBE_CHAT_FROM") });
  }
  if (req.method !== "POST") return reply({ error: "POST only" }, 405);

  const jwt = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  const { data: who } = jwt ? await admin.auth.getUser(jwt) : { data: { user: null } };
  const me = who?.user;
  if (!me) return reply({ error: "Sign in to chat" }, 401);

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return reply({ error: "bad body" }, 400);
  }

  if (body.action === "status") {
    const prefs = await prefsOf(me.id);
    return reply({ emailReady: !!Deno.env.get("RESEND_API_KEY"), email: prefs.email_on, hasEmail: !!me.email });
  }

  if (body.action === "people") {
    const q = typeof body.q === "string" ? body.q.trim().replace(/[%_,()]/g, "").slice(0, 30) : "";
    if (q.length < 2) return reply({ people: [] });
    const { data } = await admin
      .from("users")
      .select("auth_user_id, name")
      .not("auth_user_id", "is", null)
      .ilike("name", `%${q}%`)
      .neq("auth_user_id", me.id)
      .limit(12);
    const people = (data ?? [])
      .filter((r) => r.name && String(r.name).trim())
      .map((r) => ({ id: r.auth_user_id as string, name: String(r.name).trim().slice(0, 40) }));
    return reply({ people });
  }

  if (body.action === "names") {
    const ids = Array.isArray(body.ids) ? body.ids.filter((x) => typeof x === "string" && /^[0-9a-f-]{36}$/.test(x)).slice(0, 50) : [];
    if (!ids.length) return reply({ names: {} });
    const { data } = await admin.from("users").select("auth_user_id, name, username").in("auth_user_id", ids);
    const names: Record<string, string> = {};
    for (const r of data ?? []) {
      const n = String(r.name || r.username || "").trim();
      if (n) names[r.auth_user_id as string] = n.slice(0, 40);
    }
    return reply({ names });
  }

  if (body.action === "send") {
    const room = typeof body.room === "string" ? body.room : "";
    const other = room === LOBBY ? null : dmOther(room, me.id);
    if (room !== LOBBY && !other) return reply({ error: "no such chat" }, 400);
    if (other === me.id) return reply({ error: "no such chat" }, 400);
    const words = cleanWords(body.words);
    if (!words) return reply({ error: "Pick some words first" }, 400);
    const char = typeof body.char === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(body.char) ? body.char : null;

    // Slow down a stuck finger, and cap a day.
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const { data: mine } = await admin
      .from("vibe_chat_messages")
      .select("created_at")
      .eq("sender", me.id)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(DAILY);
    const recent = (mine ?? []).filter((m) => Date.now() - new Date(m.created_at as string).getTime() < BURST.ms).length;
    if (recent >= BURST.n) return reply({ error: "Whoa, slow down a little" }, 429);
    if ((mine ?? []).length >= DAILY) return reply({ error: "That's a lot of messages for one day. Back tomorrow!" }, 429);

    if (other) {
      const theirs = await prefsOf(other);
      // Blocked: say nothing about it, the message just does not arrive.
      if (theirs.blocked.includes(me.id)) return reply({ ok: true, message: null });
    }

    const name = await nameOf(me.id);
    const { data: row, error } = await admin
      .from("vibe_chat_messages")
      .insert({ room, sender: me.id, sender_name: name, sender_char: char, words })
      .select()
      .single();
    if (error) {
      console.error("insert", error);
      return reply({ error: "Could not send, try again" }, 500);
    }
    if (other) {
      // Do not hold the sender's tap up for the email.
      const p = emailAbout(other, room, name, render(words)).catch((e) => console.error("email", e));
      // deno-lint-ignore no-explicit-any
      (globalThis as any).EdgeRuntime?.waitUntil?.(p);
    }
    return reply({ ok: true, message: row });
  }

  return reply({ error: "unknown action" }, 400);
});
