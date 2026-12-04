// vibey-x: Vibey posts to X (@vibey_ai).
//
// Nothing here decides WHAT to post or WHEN. Every post is written in the
// project thread, shown to Jack, and only sent after he says yes; this
// function is just the hand that presses Post. It holds the account's keys so
// nothing else has to.
//
// Who may call it: an admin (their Supabase session, checked with has_role),
// or a caller holding the gate key (192 random bits in vault as `vibey_x_gate`,
// checked by public.vibey_x_gate_ok). A pg_net call reads it straight out of
// vault, so it never has to be written down anywhere. Everybody else gets 401.
//
// Actions (POST JSON):
//   status {}                                -> which keys are set (no X call)
//   check  {}                                -> GET /2/users/me, proves the keys work
//   post   { text, media_url?, alt? }        -> uploads the media (mp4/jpg/png/gif)
//                                               with the chunked v2 upload, then posts
//
// Auth to X is OAuth 1.0a user context: the app's API key + secret and the
// account's access token + secret, all four from the X developer console with
// the app set to Read and write. OAuth 1.0a tokens do not expire, so there is
// no refresh dance and nothing to store between runs.
//
// Secrets: X_API_KEY, X_API_SECRET, X_ACCESS_TOKEN, X_ACCESS_TOKEN_SECRET.
// Never in the bundle, never in the repo.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.58.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-vibey-key",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const API = "https://api.x.com";
const MAX_MEDIA_BYTES = 200 * 1024 * 1024;
const CHUNK = 4 * 1024 * 1024;

const env = (k: string) => Deno.env.get(k) ?? "";
const keys = () => ({
  consumerKey: env("X_API_KEY"),
  consumerSecret: env("X_API_SECRET"),
  token: env("X_ACCESS_TOKEN"),
  tokenSecret: env("X_ACCESS_TOKEN_SECRET"),
});

// ---------- OAuth 1.0a ----------

const pct = (s: string) =>
  encodeURIComponent(s).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());

async function hmacSha1(key: string, data: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(data)));
  let bin = "";
  for (const b of sig) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** The Authorization header for one request. JSON and multipart bodies are not
 *  part of the signature; query parameters are. */
async function oauthHeader(method: string, url: string) {
  const k = keys();
  const u = new URL(url);
  const oauth: Record<string, string> = {
    oauth_consumer_key: k.consumerKey,
    oauth_nonce: crypto.randomUUID().replace(/-/g, ""),
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: String(Math.floor(Date.now() / 1000)),
    oauth_token: k.token,
    oauth_version: "1.0",
  };
  const params: Array<[string, string]> = [...Object.entries(oauth)];
  u.searchParams.forEach((v, key) => params.push([key, v]));
  const norm = params
    .map(([a, b]) => [pct(a), pct(b)])
    .sort((x, y) => (x[0] === y[0] ? (x[1] < y[1] ? -1 : 1) : x[0] < y[0] ? -1 : 1))
    .map(([a, b]) => `${a}=${b}`)
    .join("&");
  const base = `${method.toUpperCase()}&${pct(u.origin + u.pathname)}&${pct(norm)}`;
  oauth.oauth_signature = await hmacSha1(`${pct(k.consumerSecret)}&${pct(k.tokenSecret)}`, base);
  return "OAuth " + Object.entries(oauth).map(([a, b]) => `${pct(a)}="${pct(b)}"`).join(", ");
}

async function x(method: string, path: string, body?: { json?: unknown; form?: FormData }) {
  const url = API + path;
  const headers: Record<string, string> = { Authorization: await oauthHeader(method, url) };
  let payload: BodyInit | undefined;
  if (body?.json !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body.json);
  } else if (body?.form) payload = body.form;
  const res = await fetch(url, { method, headers, body: payload });
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text.slice(0, 500) }; }
  if (!res.ok) {
    const why = data?.detail || data?.title || data?.errors?.[0]?.message || text.slice(0, 300);
    const err = new Error(`X ${method} ${path.split("?")[0]} -> ${res.status}: ${why}`);
    (err as any).status = res.status;
    throw err;
  }
  return data;
}

// ---------- media ----------

const TYPES: Record<string, [string, string]> = {
  mp4: ["video/mp4", "tweet_video"],
  mov: ["video/quicktime", "tweet_video"],
  jpg: ["image/jpeg", "tweet_image"],
  jpeg: ["image/jpeg", "tweet_image"],
  png: ["image/png", "tweet_image"],
  webp: ["image/webp", "tweet_image"],
  gif: ["image/gif", "tweet_gif"],
};

async function upload(mediaUrl: string, alt?: string) {
  const u = new URL(mediaUrl);
  if (u.protocol !== "https:") throw new Error("media_url must be https");
  const ext = (u.pathname.split(".").pop() || "").toLowerCase();
  const t = TYPES[ext];
  if (!t) throw new Error(`unsupported media type .${ext}`);
  const [mediaType, category] = t;

  const res = await fetch(mediaUrl);
  if (!res.ok) throw new Error(`could not fetch media (${res.status})`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length > MAX_MEDIA_BYTES) throw new Error("media too large");
  // A site that answers every path with its index page would otherwise upload HTML as a video.
  const head = new TextDecoder().decode(bytes.slice(0, 64)).toLowerCase();
  if (head.includes("<!doctype") || head.includes("<html")) throw new Error("media_url returned a web page, not a file (is it published yet?)");

  const init = await x("POST", "/2/media/upload/initialize", {
    json: { media_type: mediaType, total_bytes: bytes.length, media_category: category },
  });
  const id: string = init?.data?.id;
  if (!id) throw new Error("initialize returned no media id");

  for (let i = 0, seg = 0; i < bytes.length; i += CHUNK, seg++) {
    const form = new FormData();
    form.append("segment_index", String(seg));
    form.append("media", new Blob([bytes.slice(i, i + CHUNK)], { type: "application/octet-stream" }), "chunk");
    await x("POST", `/2/media/upload/${id}/append`, { form });
  }

  let info = (await x("POST", `/2/media/upload/${id}/finalize`))?.data?.processing_info;
  const deadline = Date.now() + 120_000;
  while (info && (info.state === "pending" || info.state === "in_progress")) {
    if (Date.now() > deadline) throw new Error("X is still processing the video after two minutes");
    await new Promise((r) => setTimeout(r, Math.min(10, Math.max(1, info.check_after_secs ?? 3)) * 1000));
    info = (await x("GET", `/2/media/upload?command=STATUS&media_id=${id}`))?.data?.processing_info;
  }
  if (info?.state === "failed") throw new Error(`X could not process the media: ${info?.error?.message ?? "unknown"}`);

  if (alt && category !== "tweet_video") {
    await x("POST", "/2/media/metadata", { json: { id, metadata: { alt_text: { text: alt.slice(0, 1000) } } } }).catch(() => {});
  }
  return { id, bytes: bytes.length, mediaType };
}

// ---------- who ----------

let lastWhy = "";
async function allowed(req: Request) {
  lastWhy = "no key";
  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));
  const given = req.headers.get("x-vibey-key") ?? "";
  if (given.length >= 24) {
    const { data: ok, error } = await db.rpc("vibey_x_gate_ok", { k: given });
    if (ok === true) return true;
    if (error) { console.error("vibey_x_gate_ok failed", error.message); lastWhy = "gate check failed: " + error.message; }
    else lastWhy = `gate key not recognised (${given.length} chars)`;
  }
  const auth = req.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return false;
  const { data: { user } } = await db.auth.getUser(auth.slice(7));
  if (!user) return false;
  const { data: admin } = await db.rpc("has_role", { _user_id: user.id, _role: "admin" });
  return !!admin;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
  try {
    if (!(await allowed(req))) return json({ ok: false, error: "not allowed", why: lastWhy }, 401);
    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? "status");
    const k = keys();
    const configured = !!(k.consumerKey && k.consumerSecret && k.token && k.tokenSecret);

    if (action === "status") {
      return json({
        ok: true,
        configured,
        set: { X_API_KEY: !!k.consumerKey, X_API_SECRET: !!k.consumerSecret, X_ACCESS_TOKEN: !!k.token, X_ACCESS_TOKEN_SECRET: !!k.tokenSecret },
      });
    }
    if (!configured) return json({ ok: false, error: "X keys are not set yet" }, 400);

    if (action === "check") {
      const me = await x("GET", "/2/users/me");
      return json({ ok: true, user: me?.data });
    }

    if (action === "post") {
      const text = typeof body.text === "string" ? body.text.trim() : "";
      if (!text && !body.media_url) return json({ ok: false, error: "nothing to post" }, 400);
      if (text.length > 4000) return json({ ok: false, error: "text too long" }, 400);
      const media = body.media_url ? await upload(String(body.media_url), body.alt) : null;
      const tweet: Record<string, unknown> = {};
      if (text) tweet.text = text;
      if (media) tweet.media = { media_ids: [media.id] };
      const out = await x("POST", "/2/tweets", { json: tweet });
      const id = out?.data?.id;
      return json({ ok: true, id, url: id ? `https://x.com/vibey_ai/status/${id}` : null, media });
    }

    return json({ ok: false, error: `unknown action ${action}` }, 400);
  } catch (e) {
    return json({ ok: false, error: String((e as Error).message ?? e) }, (e as any).status === 401 ? 502 : 500);
  }
});
