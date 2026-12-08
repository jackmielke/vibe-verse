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
//   authorize {}                             -> OAuth 2.0: a one-time link to open
//                                               while signed into @vibey_ai
//   GET /vibey-x/callback                    -> where X sends that link back
//   check  {}                                -> GET /2/users/me, proves the keys work
//   post   { text, media_url?, alt? }        -> uploads the media (mp4/jpg/png/gif)
//                                               with the chunked v2 upload, then posts
//   delete { id }                            -> takes one of Vibey's posts down
//
// Auth to X is OAuth 2.0 (PKCE, offline.access) when X_CLIENT_ID is set.
// Apps created on or after Dec 1 2026 cannot use OAuth 1.0a at all, and
// @vibey_ai's app is one of them. The access token lives two hours and the
// refresh token rotates on every use, so both are kept in the private storage
// bucket `vibey-x` (token.json), never in the database or the repo. One post
// makes many X calls, so the token is also kept in memory (see bearer()).
// Secrets: X_CLIENT_ID, X_CLIENT_SECRET.
//
// Fallback, older apps only: OAuth 1.0a user context: the app's API key + secret and the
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
const db = () => createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));

// ---------- OAuth 2.0 ----------

const BUCKET = "vibey-x";
const SCOPES = "tweet.read tweet.write users.read media.write offline.access";
const redirectUri = () => `${env("SUPABASE_URL")}/functions/v1/vibey-x/callback`;
const oauth2 = () => !!(env("X_CLIENT_ID") && env("X_CLIENT_SECRET"));

async function readJson(name: string): Promise<any | null> {
  const { data, error } = await db().storage.from(BUCKET).download(name);
  if (error || !data) return null;
  try { return JSON.parse(await data.text()); } catch { return null; }
}
async function writeJson(name: string, value: unknown) {
  const s = db().storage;
  const body = new Blob([JSON.stringify(value)], { type: "application/json" });
  let { error } = await s.from(BUCKET).upload(name, body, { upsert: true, contentType: "application/json" });
  if (error) {
    await s.createBucket(BUCKET, { public: false }).catch(() => {});
    ({ error } = await s.from(BUCKET).upload(name, body, { upsert: true, contentType: "application/json" }));
  }
  if (error) throw new Error(`could not save ${name}: ${error.message}`);
}

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const randomToken = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));

async function authorizeUrl() {
  const state = randomToken(18);
  const verifier = randomToken(48);
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  await writeJson("pending.json", { state, verifier, at: Date.now() });
  const q = new URLSearchParams({
    response_type: "code",
    client_id: env("X_CLIENT_ID"),
    redirect_uri: redirectUri(),
    scope: SCOPES,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  return `https://x.com/i/oauth2/authorize?${q}`;
}

async function tokenCall(params: Record<string, string>) {
  const res = await fetch(`${API}/2/oauth2/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: "Basic " + btoa(`${env("X_CLIENT_ID")}:${env("X_CLIENT_SECRET")}`),
    },
    body: new URLSearchParams({ ...params, client_id: env("X_CLIENT_ID") }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(`X token ${params.grant_type} -> ${res.status}: ${data.error_description || data.error || "no token"}`);
  }
  const saved = {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: Date.now() + (Number(data.expires_in) || 7200) * 1000,
    scope: data.scope,
  };
  memo = saved;
  await writeJson("token.json", saved);
  return saved;
}

// X rotates the refresh token on every use, and a storage download can come
// back from cache with the old one. So within one run the token lives here,
// and only one refresh is ever in flight (Dec 8: a post refreshed once for the
// media upload, then re-read a stale token.json and burnt the sign-in).
let memo: any = null;
let refreshing: Promise<any> | null = null;

async function bearer() {
  const t = memo ?? await readJson("token.json");
  if (!t?.access_token) throw new Error("not authorized yet: run action authorize and open the link as @vibey_ai");
  if (Date.now() < t.expires_at - 60_000) return t.access_token as string;
  if (!t.refresh_token) throw new Error("token expired and there is no refresh token; authorize again");
  refreshing ??= tokenCall({ grant_type: "refresh_token", refresh_token: t.refresh_token })
    .catch(async (e) => {
      // Another warm copy may have rotated it since: try what storage holds now.
      const fresh = await readJson("token.json");
      if (!fresh?.refresh_token || fresh.refresh_token === t.refresh_token) throw e;
      if (Date.now() < fresh.expires_at - 60_000) return (memo = fresh);
      return tokenCall({ grant_type: "refresh_token", refresh_token: fresh.refresh_token });
    })
    .finally(() => { refreshing = null; });
  return (await refreshing).access_token as string;
}

async function callback(url: URL) {
  const text = (s: string, status = 200) =>
    new Response(s, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  if (url.searchParams.get("error")) return text(`X said no: ${url.searchParams.get("error")}`, 400);
  const code = url.searchParams.get("code") ?? "";
  const state = url.searchParams.get("state") ?? "";
  const pending = await readJson("pending.json");
  if (!code || !pending?.state || state !== pending.state) return text("This link is stale. Ask for a fresh one.", 400);
  if (Date.now() - pending.at > 15 * 60_000) return text("This link expired (15 minutes). Ask for a fresh one.", 400);
  await writeJson("pending.json", {});
  await tokenCall({ grant_type: "authorization_code", code, redirect_uri: redirectUri(), code_verifier: pending.verifier });
  const me = await x("GET", "/2/users/me").catch(() => null);
  const who = me?.data?.username ? `@${me.data.username}` : "your account";
  return text(`Vibey is connected to X as ${who}. You can close this tab.`);
}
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
  const headers: Record<string, string> = {
    Authorization: oauth2() ? `Bearer ${await bearer()}` : await oauthHeader(method, url),
  };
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
  const url = new URL(req.url);
  if (req.method === "GET" && url.pathname.endsWith("/callback")) {
    try { return await callback(url); }
    catch (e) { return new Response(`Something went wrong: ${(e as Error).message}`, { status: 500 }); }
  }
  if (req.method !== "POST") return json({ ok: false, error: "POST only" }, 405);
  try {
    if (!(await allowed(req))) return json({ ok: false, error: "not allowed", why: lastWhy }, 401);
    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? "status");
    const k = keys();
    const legacy = !!(k.consumerKey && k.consumerSecret && k.token && k.tokenSecret);
    const configured = oauth2() || legacy;

    if (action === "status") {
      const tok = oauth2() ? await readJson("token.json") : null;
      return json({
        ok: true,
        configured,
        mode: oauth2() ? "oauth2" : legacy ? "oauth1" : "none",
        authorized: oauth2() ? !!tok?.refresh_token : legacy,
        scope: tok?.scope ?? null,
        set: {
          X_CLIENT_ID: !!env("X_CLIENT_ID"), X_CLIENT_SECRET: !!env("X_CLIENT_SECRET"),
          X_API_KEY: !!k.consumerKey, X_API_SECRET: !!k.consumerSecret, X_ACCESS_TOKEN: !!k.token, X_ACCESS_TOKEN_SECRET: !!k.tokenSecret,
        },
        redirect_uri: redirectUri(),
      });
    }
    if (!configured) return json({ ok: false, error: "X keys are not set yet" }, 400);

    if (action === "authorize") {
      if (!oauth2()) return json({ ok: false, error: "X_CLIENT_ID and X_CLIENT_SECRET are not set" }, 400);
      return json({ ok: true, url: await authorizeUrl(), expires_in_minutes: 15 });
    }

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

    if (action === "delete") {
      const id = String(body.id ?? "");
      if (!/^\d{5,25}$/.test(id)) return json({ ok: false, error: "id must be a post id" }, 400);
      const out = await x("DELETE", `/2/tweets/${id}`);
      return json({ ok: true, deleted: !!out?.data?.deleted, id });
    }

    return json({ ok: false, error: `unknown action ${action}` }, 400);
  } catch (e) {
    return json({ ok: false, error: String((e as Error).message ?? e) }, (e as any).status === 401 ? 502 : 500);
  }
});
