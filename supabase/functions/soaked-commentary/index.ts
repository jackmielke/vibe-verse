// SOAKED Commentary — Supabase Edge Function (Deno runtime)
//
// Turns one line of match commentary into speech and streams the audio back.
//
// Deploy:
//   supabase functions deploy soaked-commentary
// Requires ELEVENLABS_API_KEY (the same secret elevenlabs-conversation-token
// uses). Optionally SOAKED_COMMENTARY_VOICE_ID to override the voice.
//
// WHY THIS EXISTS RATHER THAN REUSING elevenlabs-conversation-token
// -----------------------------------------------------------------
// That function mints a signed URL for ElevenLabs *Conversational AI*: a
// two-way agent session with a microphone, turn-taking and a WebSocket. It is
// the right shape for talking to Vibey and the wrong shape for a commentator,
// who never listens, never takes a turn, and must not touch the mic. This is
// plain one-way text-to-speech: post a sentence, get back an mp3.
//
// THE MISSING-KEY CASE IS NOT AN ERROR
// ------------------------------------
// A project without the secret returns 503 and a reason. The caller treats
// that as "the commentator is off tonight" and the match carries on in
// silence — commentary is the last thing that should be able to break a game.
// THE BUDGET
// ----------
// Every line the booth can say comes from a short fixed list in
// src/royale/audio/commentary.ts, so each line is rendered ONCE, kept in the
// public `voice-cache` bucket under a hash of voice + model + text, and served
// from there forever after. Only a line nobody has heard yet reaches
// ElevenLabs, and those are capped per caller and for everybody each day
// (vibe_spend). The voice is fixed here: a caller cannot pick one, so this is
// not a free text-to-speech line on our key.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const BUCKET = "voice-cache";
/** New (uncached) lines a day: one caller, and everybody together. */
const NEW_PER_CALLER = 20;
const NEW_FOR_EVERYBODY = 60;

/** Adam — a stock ElevenLabs voice that reads as a broadcast booth. */
const FALLBACK_VOICE_ID = "pNInz6obpgDQGcFmaJgB";

/** Fast enough to land while the moment is still on screen. */
const MODEL_ID = "eleven_flash_v2_5";

/** One line of play-by-play. Anything longer is not commentary. */
const MAX_CHARS = 220;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST a { text } body." }, 405);

  const apiKey = Deno.env.get("ELEVENLABS_API_KEY");
  if (!apiKey) {
    // 503, not 500: the service is unavailable, the request was fine.
    return json({ error: "ELEVENLABS_API_KEY is not set, commentary is off." }, 503);
  }

  let text = "";
  // The voice is ours to choose, never the caller's.
  const voiceId = Deno.env.get("SOAKED_COMMENTARY_VOICE_ID") || FALLBACK_VOICE_ID;
  try {
    const body = await req.json();
    if (typeof body?.text === "string") text = body.text.trim().slice(0, MAX_CHARS);
  } catch {
    return json({ error: "Body must be JSON." }, 400);
  }
  if (!text) return json({ error: "Nothing to say." }, 400);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const path = `soaked/${await sha(`${voiceId}|${MODEL_ID}|${text}`)}.mp3`;
  const audioHeaders = { ...CORS, "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=86400" };

  // Heard before? Serve the same take, free.
  const cached = await db.storage.from(BUCKET).download(path);
  if (!cached.error && cached.data) return new Response(cached.data, { headers: audioHeaders });

  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  if (!(await take(db, "tts-line", `ip:${await sha(ip)}`, 1, NEW_PER_CALLER)) ||
      !(await take(db, "tts-line", "*", 1, NEW_FOR_EVERYBODY))) {
    return json({ error: "The commentator has lost their voice for today." }, 429);
  }

  const upstream = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_22050_32`,
    {
      method: "POST",
      headers: {
        "xi-api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "audio/mpeg",
      },
      body: JSON.stringify({
        text,
        model_id: MODEL_ID,
        // Low stability and high style is what makes a commentator sound like
        // one: excitable, uneven, leaning into the moment. A narrator read is
        // stable and would flatten every elimination into the same sentence.
        voice_settings: { stability: 0.32, similarity_boost: 0.75, style: 0.55, use_speaker_boost: true },
      }),
    },
  );

  if (!upstream.ok) {
    const detail = await upstream.text().catch(() => "");
    return json({ error: "ElevenLabs refused the line.", status: upstream.status, detail: detail.slice(0, 400) }, 502);
  }

  const audio = new Uint8Array(await upstream.arrayBuffer());
  let up = await db.storage.from(BUCKET).upload(path, audio, { contentType: "audio/mpeg", upsert: true });
  if (up.error && /not found/i.test(up.error.message)) {
    // First line ever: make the bucket, then keep the take.
    await db.storage.createBucket(BUCKET, { public: true }).catch(() => {});
    up = await db.storage.from(BUCKET).upload(path, audio, { contentType: "audio/mpeg", upsert: true });
  }
  if (up.error) console.error("voice-cache upload:", up.error.message);
  return new Response(audio, { headers: audioHeaders });
});

async function sha(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 40);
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
