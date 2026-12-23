// vibe-build: the server half of Build mode.
//
// Somebody standing in a world types "make the zipline twice as fast". This
// function checks they are a builder (an admin, or somebody an admin added to
// `vibe_builders`), files a row in `vibe_builds`, and
// dispatches `.github/workflows/build-mode.yml`, where a Claude Code agent
// makes the change on a branch, fenced into that world's files, and ships it
// to main once typecheck and build pass.
//
// Nothing writes back from the runner. Every `list` asks GitHub how the
// unfinished runs are doing and updates the rows, so the runner needs no
// Supabase key and this function needs no webhook.
//
// Actions (builders; a builder who is not an admin may only act on their own
// builds, and only admins manage the builders list):
//   status   {}                                   -> { admin, builder, configured }  (anyone signed in)
//   builders {}                                   -> { builders }           (admin)
//   addBuilder    { email }                       -> { builder }            (admin)
//   removeBuilder { user_id }                     -> {}                     (admin)
//   create   { prompt, mode, ship, billing, route, scope, photos? } -> { build }
//   list     { limit? }                           -> { builds }  (refreshes live ones)
//   ship     { id }                               -> merge a held branch into main
//   discard  { id }                               -> delete a held branch
//   cancel   { id }                               -> stop a queued or running build
//   retry    { id, prompt? }                      -> the same ask again (optionally edited)
//   undo     { id }                               -> a checked revert of a shipped build
//   ask      { text, history?, route?, photos?, screen? } -> { route: thing|code|chat|too_big|clarify, say, prompt, options? }
//   activity { id }                               -> { activity }  (the live log on build-chat/<id8>, or null)
//
// FOLLOW-UPS, LIVE ACTIVITY, QUESTIONS (Jack, Dec 22 2026: "replicate all
// the features Claude Code has in terms of the interface")
// `create { parent }` replies to an earlier build: the row keeps `parent_id`,
// and the workflow resumes that build's Claude Code conversation from the
// transcript it pushed to `build-chat/<parent id8>` (and builds on its branch
// if it never shipped). While a build runs, the workflow pushes a readable
// log of what the agent is doing to `build-chat/<id8>`; `activity` reads it.
// If the agent stops to ask a multiple-choice question instead of building,
// it lands there as question.json and the build's status becomes "question";
// the answer is a follow-up. The router can also answer `clarify` with
// options before any build starts. Still no runner write-back, no new table.
//
// WHERE YOU ARE (Jack, Dec 22 2026)
// `route` carries the world, then "| at: <spot>" (the world's own words for
// which part of it you are in) and "| on screen: <visible words>". `screen`
// is a JPEG of the page taken when the panel opened: the router sees it
// small, and `create` keeps it beside the photos as screen.jpg for the agent.
//
// PHOTOS FOR CONTEXT (Jack, Dec 20 2026)
// `create` takes up to four JPEG/PNG/WebP data URLs (the panel shrinks them
// first). They are committed, through the Git Data API, to an orphan branch
// `build-photos/<first 8 of the build id>`, and the workflow gets that name as
// its `photos` input, fetches it and shows the files to the agent. No table,
// no bucket. A retry reuses the old build's photos branch if it has one. The
// router in `ask` only hears how many there are.
//
// Event invites (invite.ts): an admin mints a QR, a guest who scans it and
// signs in can build until it runs out, on the invite's own small credit
// allowance.
//   invite      { hours, credits, spawn, label, guests } -> { token, claims }  (admin)
//   join        { token }                        -> { until, credits, spawn, host, hostName, label }  (anyone signed in)
//   guests      { invite? }                      -> { guests }               (admin)
//   endInvite   { invite }                       -> {}  nobody new joins and its guests stop building (admin)
//   removeGuest { user_id }                      -> {}                       (admin)
//
// THE BUDGET (Jack, Dec 4 2026)
// Every builder has a daily allowance of build credits: a Fast build costs 1,
// a Smart build 3, an undo nothing. `allowance()` is the one place that says
// how many a person gets, so tying it to Vibey Coins later is one function.
// And no build may be bigger than about the Vibe Circus (one new place with a
// few things to do, ~4,000 lines): `tooBig()` turns away "remake the whole
// Vibe Verse" here, and the workflow enforces a hard cap on the diff and on
// the agent's spend (--max-budget-usd) whatever the prompt said.
//
// Secrets: BUILD_GITHUB_TOKEN, a fine-grained token on the repo with
// Actions: read and write, Contents: read and write. It never leaves here.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { TOO_BIG_SAY, tooBig } from "./limits.ts";
import { checkPhotos, MAX_PHOTOS, type PhotoIn, photosBranch } from "./photos.ts";
import { type Clarify, CLARIFY_RULES, cleanClarify } from "./clarify.ts";
import { eventGrant, inviteClaims, mintInvite, verifyInvite } from "./invite.ts";
import { catalogChunks, type Chunk, cleanGo, notesChunks, notesText, pick } from "./knowledge.ts";

const REPO = Deno.env.get("BUILD_GITHUB_REPO") ?? "jackmielke/vibe-verse";
const WORKFLOW = "build-mode.yml";
const SCOPES = new Set(["island", "verse"]);
/** Build credits a day: Fast costs 1, Smart costs 3, undo is free. */
const COST = { fast: 1, smart: 3 } as const;
const ADMIN_CREDITS = 60;
/** A builder who is not an admin spends somebody else's credits. */
const BUILDER_CREDITS = 10;
/** Ask Vibey messages (chat and routing) a day. */
const ASKS_PER_DAY = 150;
/** Longest prompt a build takes. A Circus-sized ask fits in a paragraph. */
const MAX_PROMPT = 1500;
/** The page plus where on it you are and the words on screen (see WHERE YOU ARE). */
const MAX_ROUTE = 1000;
/** Longest prompt in no-limits mode (admins only). */
const MAX_PROMPT_UNLIMITED = 8000;
/**
 * People with their own daily allowance, by auth user id (Jack, Dec 22 2026:
 * "give Kai 1,000 build credits"). Wins over the role's number.
 */
const CREDITS_FOR: Record<string, number> = {
  "685c53e2-2360-4c64-aa1b-e26756283d05": 1000, // Kai Mielke
};
/**
 * Who may bill a build to the Claude plan (CLAUDE_CODE_OAUTH_TOKEN). Only the
 * plan's own owner: Anthropic does not allow a Pro/Max plan to run other
 * people's requests, so every other builder, admins included, bills the
 * console key.
 */
const PLAN_OWNERS = new Set(["18f08f2d-f922-4c83-83ea-8ce2afdfc520"]); // Jack

/**
 * How many build credits somebody gets a day. V1 is a flat number per role;
 * the plan is that Vibey Coins buy more, which is a change here and nowhere
 * else.
 */
function allowance(who: { id?: string; admin: boolean; event?: { credits: number } | null }): number {
  const own = who.id ? CREDITS_FOR[who.id] : undefined;
  if (own !== undefined && !who.event) return own;
  if (who.admin) return ADMIN_CREDITS;
  // An event guest gets what their invite says, never more than a builder.
  if (who.event) return Math.min(BUILDER_CREDITS, who.event.credits);
  return BUILDER_CREDITS;
}

async function creditsUsed(supabase: Supa, userId: string): Promise<number> {
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { data } = await supabase.from("vibe_builds").select("mode, prompt")
    .eq("requested_by", userId).gte("created_at", since).limit(500);
  return (data ?? []).reduce((n: number, b: { mode: string; prompt: string }) =>
    n + (String(b.prompt).startsWith("Undo: ") ? 0 : b.mode === "smart" ? COST.smart : COST.fast), 0);
}



const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "content-type": "application/json" },
  });
}

type Supa = ReturnType<typeof createClient>;

interface Build {
  id: string;
  scope: string;
  prompt: string;
  route: string | null;
  ship: boolean;
  mode: "fast" | "smart";
  status: string;
  branch: string;
  run_id: number | null;
  run_url: string | null;
  summary: string | null;
  head_sha: string | null;
  requested_by?: string | null;
  requester_name: string | null;
  /** The build this one replies to (a follow-up), if any. */
  parent_id?: string | null;
  created_at: string;
  updated_at: string;
  /** Not stored: what a live run is doing right now. */
  step?: string | null;
}

const LIVE = new Set(["queued", "running"]);

// ---------------------------------------------------------------------------
// GitHub
// ---------------------------------------------------------------------------

function ghToken(): string | null {
  return Deno.env.get("BUILD_GITHUB_TOKEN") ?? null;
}

async function gh(path: string, init: RequestInit = {}): Promise<Response> {
  const token = ghToken();
  if (!token) throw new Error("Build mode is not set up yet: BUILD_GITHUB_TOKEN is missing.");
  return await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${token}`,
      "x-github-api-version": "2022-11-28",
      "user-agent": "vibe-build",
      ...(init.body ? { "content-type": "application/json" } : {}),
      ...((init.headers ?? {}) as Record<string, string>),
    },
  });
}

async function ghJson<T>(path: string): Promise<T | null> {
  const r = await gh(path);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`GitHub ${r.status} on ${path}: ${(await r.text()).slice(0, 200)}`);
  return (await r.json()) as T;
}

interface Run {
  id: number;
  status: string;
  conclusion: string | null;
  html_url: string;
  display_title: string;
}

async function findRun(build: Build): Promise<Run | null> {
  if (build.run_id) return await ghJson<Run>(`/repos/${REPO}/actions/runs/${build.run_id}`);
  const list = await ghJson<{ workflow_runs: Run[] }>(
    `/repos/${REPO}/actions/workflows/${WORKFLOW}/runs?event=workflow_dispatch&per_page=40`,
  );
  return list?.workflow_runs.find((r) => r.display_title === `build ${build.id}`) ?? null;
}

/** Ask GitHub how a live build is doing, and write down what it says. */
async function refresh(supabase: Supa, build: Build): Promise<Build> {
  if (!LIVE.has(build.status)) return build;
  const run = await findRun(build);
  const patch: Partial<Build> = {};

  if (!run) {
    // Dispatch is accepted before the run exists; give it a few minutes.
    if (Date.now() - Date.parse(build.created_at) > 10 * 60_000) {
      patch.status = "failed";
      patch.summary = "The build never started on GitHub.";
    }
  } else {
    patch.run_id = run.id;
    patch.run_url = run.html_url;
    if (run.status !== "completed") {
      patch.status = run.status === "queued" || run.status === "waiting" ? "queued" : "running";
      build.step = await currentStep(run.id).catch(() => null);
    } else {
      const branch = await ghJson<{ commit: { sha: string; commit: { message: string } } }>(
        `/repos/${REPO}/branches/${encodeURIComponent(build.branch)}`,
      );
      if (branch) {
        patch.head_sha = branch.commit.sha;
        patch.summary = branch.commit.commit.message
          .split("\nPrompt:")[0].trim().slice(0, 2000);
      }
      if (run.conclusion === "success") {
        const question = branch ? null : await readQuestion(build.id).catch(() => null);
        if (question) {
          patch.status = "question";
          patch.summary = question.question;
        } else if (!branch) {
          patch.status = "nochange";
          patch.summary = "The agent looked and decided nothing needed changing.";
        } else if (build.ship && (await onMain(branch.commit.sha))) {
          patch.status = "shipped";
        } else {
          patch.status = "ready";
        }
      } else if (branch) {
        // The branch is only pushed after typecheck and build pass, so a
        // failure after that point is the ship step: main moved underneath.
        patch.status = "ready";
        patch.summary = `${patch.summary ?? ""}\n\n(Checks passed but it could not land on main by itself. Ship it to try a merge.)`.trim();
      } else {
        patch.status = "failed";
        patch.summary = run.conclusion === "cancelled"
          ? "The build was cancelled."
          : "The build failed. The run log says why.";
      }
    }
  }

  if (Object.keys(patch).length === 0) return build;
  patch.updated_at = new Date().toISOString();
  const { data } = await supabase.from("vibe_builds").update(patch).eq("id", build.id)
    .select("*").single();
  return data ? { ...(data as Build), step: build.step } : { ...build, ...patch };
}

/** The name of the step a live run is on, in words a person can read. */
async function currentStep(runId: number): Promise<string | null> {
  const jobs = await ghJson<{ jobs: { steps?: { name: string; status: string }[] }[] }>(
    `/repos/${REPO}/actions/runs/${runId}/jobs`,
  );
  const steps = jobs?.jobs?.[0]?.steps ?? [];
  const live = steps.find((s) => s.status === "in_progress");
  const name = live?.name ?? null;
  if (!name) return null;
  return STEP_WORDS[name] ?? name;
}

const STEP_WORDS: Record<string, string> = {
  "Install": "Installing",
  "Pick the fence": "Getting ready",
  "Install Claude Code": "Getting ready",
  "Make the change": "Claude is coding",
  "Undo an earlier build": "Undoing",
  "Stay inside the fence": "Checking what changed",
  "Typecheck": "Typechecking",
  "Build": "Building the site",
  "Commit to the build branch": "Committing",
  "Ship to main": "Shipping to main",
};

/** The branch a build's live log, transcript and question are pushed to. */
const chatBranch = (buildId: string) => `build-chat/${buildId.slice(0, 8)}`;

/** One file off a branch, as text, or null when either is not there. */
async function ghFile(branch: string, path: string): Promise<string | null> {
  const r = await gh(`/repos/${REPO}/contents/${path}?ref=${encodeURIComponent(branch)}`, {
    headers: { accept: "application/vnd.github.raw+json" },
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`GitHub ${r.status} reading ${path}`);
  return await r.text();
}

interface Question {
  question: string;
  options: { label: string; detail: string }[];
  recommended: number;
}

async function readQuestion(buildId: string): Promise<Question | null> {
  const raw = await ghFile(chatBranch(buildId), "question.json");
  if (!raw) return null;
  const q = JSON.parse(raw) as Question;
  return q && typeof q.question === "string" && Array.isArray(q.options) && q.options.length >= 2 ? q : null;
}

/** The live log a build's runner pushed (scripts/build-mode/activity-core.mjs). */
async function activity(body: Record<string, unknown>) {
  const id = String(body.id ?? "");
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("No such build.");
  const raw = await ghFile(chatBranch(id), "activity.json");
  if (!raw) return { activity: null };
  try {
    return { activity: JSON.parse(raw) };
  } catch {
    return { activity: null };
  }
}

async function onMain(sha: string): Promise<boolean> {
  const cmp = await ghJson<{ status: string }>(`/repos/${REPO}/compare/${sha}...main`);
  return cmp?.status === "identical" || cmp?.status === "ahead";
}

// ---------------------------------------------------------------------------
// Who is asking
// ---------------------------------------------------------------------------

type Who = {
  id: string;
  name: string;
  admin: boolean;
  builder: boolean;
  /** Set when they build only because of an event invite that is still on. */
  event: { until: number; credits: number; invite: string } | null;
  email: string | null;
  meta: Record<string, unknown>;
};

async function whoIs(supabase: Supa, req: Request): Promise<Who> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data } = await supabase.auth.getUser(token);
  const user = data?.user;
  if (!user) throw new Error("Sign in first.");
  const { data: admin } = await supabase.rpc("has_role", { _user_id: user.id, _role: "admin" });
  let builder = !!admin;
  if (!builder) {
    const { data: b } = await supabase.from("vibe_builders").select("user_id")
      .eq("user_id", user.id).maybeSingle();
    builder = !!b;
  }
  // Not on the list: an event invite may still let them build tonight.
  const meta = (user.app_metadata ?? {}) as Record<string, unknown>;
  let event = builder ? null : eventGrant(meta);
  if (event && (await inviteEnded(supabase, event.invite))) event = null;
  if (event) builder = true;
  const { data: row } = await supabase.from("users").select("name")
    .eq("auth_user_id", user.id).maybeSingle();
  return {
    id: user.id,
    name: (row?.name as string | null) ?? user.email?.split("@")[0] ?? "builder",
    admin: !!admin,
    builder,
    event,
    email: user.email ?? null,
    meta,
  };
}

// ---------------------------------------------------------------------------
// Event invites
// ---------------------------------------------------------------------------

const INVITE_LOG = "invite";

function inviteSecret(): string {
  const s = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!s) throw new Error("Invites are not set up on this server.");
  return s;
}

async function inviteEnded(supabase: Supa, invite: string): Promise<boolean> {
  if (!invite) return false;
  const { count } = await supabase.from("wizard_requests").select("id", { count: "exact", head: true })
    .eq("world_id", INVITE_LOG).eq("verdict", "ended").eq("prompt", invite);
  return (count ?? 0) > 0;
}

async function makeInvite(who: Who, body: Record<string, unknown>) {
  const claims = inviteClaims({
    hostId: who.id, hostName: who.name, hours: body.hours, credits: body.credits,
    spawn: body.spawn, label: body.label, guests: body.guests,
  });
  return { token: await mintInvite(inviteSecret(), claims), claims };
}

async function join(supabase: Supa, who: Who, body: Record<string, unknown>) {
  const v = await verifyInvite(inviteSecret(), String(body.token ?? ""));
  if (!v.ok) throw new Error(v.why);
  const c = v.claims;
  const out = {
    until: c.e * 1000, credits: c.c, spawn: c.s, host: c.h, hostName: c.hn, label: c.l,
    already: false,
  };
  if (await inviteEnded(supabase, c.i)) throw new Error("The host has closed this invite.");
  // Admins and listed builders already build, with their own allowance.
  const listed = who.admin || (who.builder && !who.event);
  if (listed) return { ...out, already: true };
  const hash = await sha(`invite:${c.i}:${who.id}`);
  const { count: mine } = await supabase.from("wizard_requests").select("id", { count: "exact", head: true })
    .eq("world_id", INVITE_LOG).eq("verdict", "joined").eq("device_hash", hash);
  if (!mine) {
    const { count } = await supabase.from("wizard_requests").select("id", { count: "exact", head: true })
      .eq("world_id", INVITE_LOG).eq("verdict", "joined").eq("prompt", c.i);
    if ((count ?? 0) >= c.m) throw new Error("This invite is full. Ask the host for another.");
  }
  // A guest holding two invites keeps whichever runs later.
  const keep = who.event && who.event.until > out.until;
  if (!keep) {
    const { error } = await supabase.auth.admin.updateUserById(who.id, {
      app_metadata: { ...who.meta, event_until: out.until, event_credits: c.c, event_invite: c.i },
    });
    if (error) throw new Error(`Could not let you in: ${error.message}`);
  }
  if (!mine) {
    await supabase.from("wizard_requests").insert({
      world_id: INVITE_LOG, device_hash: hash, author: who.name.slice(0, 32), prompt: c.i,
      tier: c.l || null, verdict: "joined", reply: who.id, model: who.email, ms: c.c,
    }).then(() => {}, () => {});
  }
  return keep ? { ...out, until: who.event!.until, credits: who.event!.credits } : out;
}

async function guests(supabase: Supa, body: Record<string, unknown>) {
  let q = supabase.from("wizard_requests").select("prompt, author, reply, model, tier, created_at")
    .eq("world_id", INVITE_LOG).eq("verdict", "joined").order("created_at", { ascending: false }).limit(200);
  if (typeof body.invite === "string" && body.invite) q = q.eq("prompt", body.invite);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const { data: ended } = await supabase.from("wizard_requests").select("prompt")
    .eq("world_id", INVITE_LOG).eq("verdict", "ended").limit(500);
  const closed = new Set((ended ?? []).map((r: { prompt: string }) => r.prompt));
  return {
    guests: (data ?? []).map((r: Record<string, string>) => ({
      invite: r.prompt, name: r.author, user_id: r.reply, email: r.model, label: r.tier,
      joined_at: r.created_at, closed: closed.has(r.prompt),
    })),
  };
}

async function endInvite(supabase: Supa, who: Who, body: Record<string, unknown>) {
  const invite = String(body.invite ?? "").slice(0, 32);
  if (!invite) throw new Error("Which invite?");
  if (await inviteEnded(supabase, invite)) return {};
  const { error } = await supabase.from("wizard_requests").insert({
    world_id: INVITE_LOG, device_hash: await sha(`invite-end:${invite}`), author: who.name.slice(0, 32),
    prompt: invite, verdict: "ended", reply: who.id,
  });
  if (error) throw new Error(error.message);
  return {};
}

async function removeGuest(supabase: Supa, body: Record<string, unknown>) {
  const id = String(body.user_id ?? "");
  const { data, error } = await supabase.auth.admin.getUserById(id);
  if (error || !data?.user) throw new Error("No such person.");
  const { error: e2 } = await supabase.auth.admin.updateUserById(id, {
    app_metadata: { ...(data.user.app_metadata ?? {}), event_until: 0 },
  });
  if (e2) throw new Error(e2.message);
  return {};
}

/** A builder may steer their own builds; admins may steer anybody's. */
function mine(who: Who, build: Build) {
  if (!who.admin && build.requested_by !== who.id) {
    throw new Error("Only the person who asked for that build (or an admin) can do that.");
  }
}

async function builders(supabase: Supa) {
  const { data, error } = await supabase.from("vibe_builders")
    .select("user_id, email, name, created_at").order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return { builders: data ?? [] };
}

async function addBuilder(supabase: Supa, who: Who, body: Record<string, unknown>) {
  const email = String(body.email ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("That does not look like an email address.");
  const { data: u } = await supabase.from("users").select("auth_user_id, name")
    .ilike("email", email).not("auth_user_id", "is", null).limit(1).maybeSingle();
  if (!u?.auth_user_id) throw new Error("Nobody has signed in with that email yet. Ask them to sign in once, then add them.");
  const { data, error } = await supabase.from("vibe_builders").upsert({
    user_id: u.auth_user_id, email, name: u.name ?? null, added_by: who.id,
  }).select("user_id, email, name, created_at").single();
  if (error) throw new Error(error.message);
  return { builder: data };
}

async function removeBuilder(supabase: Supa, body: Record<string, unknown>) {
  const { error } = await supabase.from("vibe_builders").delete().eq("user_id", String(body.user_id ?? ""));
  if (error) throw new Error(error.message);
  return {};
}

// ---------------------------------------------------------------------------
// Photos for context
// ---------------------------------------------------------------------------

async function ghPost<T>(path: string, body: unknown): Promise<T> {
  const r = await gh(path, { method: "POST", body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`GitHub ${r.status}: ${(await r.text()).slice(0, 160)}`);
  return (await r.json()) as T;
}

/** Commit the photos (and the screenshot) to their own orphan branch and return its name. */
async function storePhotos(buildId: string, prompt: string, photos: PhotoIn[], screen: PhotoIn | null = null): Promise<string> {
  const tree = [];
  const files = photos.map((p, i) => ({ path: `photo-${i + 1}.${p.ext}`, p }));
  if (screen) files.push({ path: `screen.${screen.ext}`, p: screen });
  for (const f of files) {
    const blob = await ghPost<{ sha: string }>(`/repos/${REPO}/git/blobs`, { content: f.p.b64, encoding: "base64" });
    tree.push({ path: f.path, mode: "100644", type: "blob", sha: blob.sha });
  }
  const t = await ghPost<{ sha: string }>(`/repos/${REPO}/git/trees`, { tree });
  const commit = await ghPost<{ sha: string }>(`/repos/${REPO}/git/commits`, {
    message: `Photos for build ${buildId}\n\n${prompt.slice(0, 300)}`,
    tree: t.sha,
    parents: [],
  });
  const branch = photosBranch(buildId);
  await ghPost(`/repos/${REPO}/git/refs`, { ref: `refs/heads/${branch}`, sha: commit.sha });
  return branch;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

async function create(
  supabase: Supa,
  who: Who,
  body: Record<string, unknown>,
  revertSha = "",
  /** A retry passes the old build's photos branch; a client never can. */
  reusePhotos = "",
) {
  const prompt = String(body.prompt ?? "").trim();
  // No-limits mode (Jack, Dec 22 2026): an admin may lift the daily credits
  // and the size caps for a build. The fences (no database, functions, CI or
  // dependencies, nothing existing deleted) stay on whatever.
  const unlimited = who.admin && body.unlimited === true && !revertSha;
  const photos = revertSha || reusePhotos ? [] : checkPhotos(body.photos);
  // The screenshot is context we took for them; a bad one is dropped, never an error.
  let screen: PhotoIn | null = null;
  if (!revertSha && !reusePhotos && typeof body.screen === "string") {
    try {
      screen = checkPhotos([body.screen])[0] ?? null;
    } catch {
      screen = null;
    }
  }
  if (prompt.length < 3) throw new Error("Say what to change.");
  // A follow-up replies to one of your own builds that has finished; it keeps
  // that build's fence and, unless told otherwise, its place.
  let parent: Build | null = null;
  if (typeof body.parent === "string" && body.parent && !revertSha) {
    parent = await load(supabase, body.parent);
    mine(who, parent);
    if (LIVE.has(parent.status)) throw new Error("That build is still going. Reply once it has finished.");
    body = { ...body, scope: parent.scope, route: typeof body.route === "string" && body.route ? body.route : parent.route };
  }
  const maxPrompt = unlimited ? MAX_PROMPT_UNLIMITED : MAX_PROMPT;
  if (!revertSha && prompt.length > maxPrompt) {
    throw new Error(`Keep it under ${maxPrompt.toLocaleString("en-US")} characters. One idea at a time builds best.`);
  }
  if (!revertSha && !unlimited && tooBig(prompt)) throw new Error(TOO_BIG_SAY);
  const scope = String(body.scope ?? "island");
  if (!SCOPES.has(scope)) throw new Error(`Build mode does not cover "${scope}" yet.`);
  const mode = body.mode === "smart" ? "smart" : "fast";
  const ship = body.ship !== false;
  // Only the plan's owner may bill the plan; everybody else bills the console key.
  const billing = PLAN_OWNERS.has(who.id) && body.billing === "plan" ? "plan" : "api";
  const route = typeof body.route === "string" ? body.route.slice(0, MAX_ROUTE) : null;

  if (!revertSha && !unlimited) {
    const cap = allowance(who);
    const used = await creditsUsed(supabase, who.id);
    const cost = COST[mode];
    if (used + cost > cap) {
      const left = Math.max(0, cap - used);
      throw new Error(
        left > 0 && mode === "smart"
          ? `A Smart build costs ${COST.smart} credits and you have ${left} left today. Try Fast, or come back tomorrow.`
          : `That is all ${cap} build credits for today. They come back tomorrow.`,
      );
    }
  }

  const id = crypto.randomUUID();
  const branch = `build/${id.slice(0, 8)}`;
  const { data: build, error } = await supabase.from("vibe_builds").insert({
    id, scope, prompt, route, ship, mode, branch,
    requested_by: who.id, requester_name: who.name,
    ...(parent ? { parent_id: parent.id } : {}),
  }).select("*").single();
  if (error) throw new Error(error.message);

  let photosRef = reusePhotos;
  if (photos.length || screen) {
    try {
      photosRef = await storePhotos(id, prompt, photos, screen);
    } catch (e) {
      await supabase.from("vibe_builds").update({ status: "failed", summary: `Could not keep the photos: ${(e as Error).message}` })
        .eq("id", id);
      throw new Error(`Could not keep the photos (${(e as Error).message}). Try again, or send it without them.`);
    }
  }

  const r = await gh(`/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`, {
    method: "POST",
    body: JSON.stringify({
      ref: "main",
      inputs: {
        build_id: id,
        prompt,
        scope,
        mode,
        ship: ship ? "true" : "false",
        route: route ?? "",
        requested_by: who.name,
        billing,
        revert_sha: revertSha,
        // Only sent when there are photos, so a workflow without the input still takes every other build.
        ...(photosRef ? { photos: photosRef } : {}),
        // Same: only sent when on, so an older workflow still takes the rest.
        ...(unlimited ? { unlimited: "true" } : {}),
        ...(parent ? { parent: parent.id } : {}),
      },
    }),
  });
  if (!r.ok) {
    const why = (await r.text()).slice(0, 300);
    await supabase.from("vibe_builds").update({ status: "failed", summary: `GitHub refused the dispatch: ${why}` })
      .eq("id", id);
    throw new Error(`GitHub refused the build (${r.status}). ${why}`);
  }
  return { build };
}

async function list(supabase: Supa, body: Record<string, unknown>) {
  const limit = Math.min(Number(body.limit) || 20, 100);
  const offset = Math.max(0, Number(body.offset) || 0);
  const { data, error, count } = await supabase.from("vibe_builds").select("*", { count: "exact" })
    .order("created_at", { ascending: false }).range(offset, offset + limit - 1);
  if (error) throw new Error(error.message);
  const builds = await Promise.all(
    (data as Build[]).map((b) => refresh(supabase, b).catch(() => b)),
  );
  return { builds, total: count ?? builds.length };
}

async function load(supabase: Supa, id: unknown): Promise<Build> {
  const { data } = await supabase.from("vibe_builds").select("*").eq("id", String(id)).maybeSingle();
  if (!data) throw new Error("No such build.");
  return data as Build;
}

async function ship(supabase: Supa, who: Who, body: Record<string, unknown>) {
  const build = await load(supabase, body.id);
  mine(who, build);
  if (build.status !== "ready") throw new Error(`That build is ${build.status}, not waiting to ship.`);
  const r = await gh(`/repos/${REPO}/merges`, {
    method: "POST",
    body: JSON.stringify({
      base: "main",
      head: build.branch,
      commit_message: `Ship build mode ${build.branch}\n\n${(build.summary ?? build.prompt).slice(0, 500)}`,
    }),
  });
  if (r.status === 409) throw new Error("It conflicts with what is on main now. Ask again and it will be rebuilt on top.");
  if (!r.ok && r.status !== 204) throw new Error(`GitHub refused the merge (${r.status}).`);
  const { data } = await supabase.from("vibe_builds")
    .update({ status: "shipped", updated_at: new Date().toISOString() })
    .eq("id", build.id).select("*").single();
  return { build: data };
}

async function discard(supabase: Supa, who: Who, body: Record<string, unknown>) {
  const build = await load(supabase, body.id);
  mine(who, build);
  if (build.status !== "ready") throw new Error(`That build is ${build.status}; only a waiting one can be thrown away.`);
  await gh(`/repos/${REPO}/git/refs/heads/${build.branch}`, { method: "DELETE" });
  const { data } = await supabase.from("vibe_builds")
    .update({ status: "discarded", updated_at: new Date().toISOString() })
    .eq("id", build.id).select("*").single();
  return { build: data };
}

async function cancel(supabase: Supa, who: Who, body: Record<string, unknown>) {
  let build = await load(supabase, body.id);
  mine(who, build);
  if (!LIVE.has(build.status)) throw new Error(`That build is already ${build.status}.`);
  if (!build.run_id) build = await refresh(supabase, build);
  if (!build.run_id) throw new Error("GitHub has not started it yet. Try again in a few seconds.");
  const r = await gh(`/repos/${REPO}/actions/runs/${build.run_id}/cancel`, { method: "POST" });
  if (!r.ok && r.status !== 409) throw new Error(`GitHub refused to stop it (${r.status}).`);
  const { data } = await supabase.from("vibe_builds")
    .update({ status: "failed", summary: "Stopped.", updated_at: new Date().toISOString() })
    .eq("id", build.id).select("*").single();
  return { build: data };
}

async function retry(supabase: Supa, who: Who, body: Record<string, unknown>) {
  const old = await load(supabase, body.id);
  mine(who, old);
  const prompt = typeof body.prompt === "string" && body.prompt.trim() ? body.prompt : old.prompt;
  const oldPhotos = photosBranch(old.id);
  const kept = await ghJson<{ ref: string }>(`/repos/${REPO}/git/ref/heads/${oldPhotos}`).catch(() => null);
  return await create(supabase, who, {
    prompt, mode: body.mode ?? old.mode, ship: body.ship ?? old.ship,
    billing: body.billing, scope: old.scope, route: old.route, unlimited: body.unlimited,
    ...(old.parent_id ? { parent: old.parent_id } : {}),
  }, "", kept ? oldPhotos : "");
}

async function undo(supabase: Supa, who: Who, body: Record<string, unknown>) {
  const old = await load(supabase, body.id);
  mine(who, old);
  if (old.status !== "shipped" || !old.head_sha) throw new Error("Only a build that shipped can be undone.");
  return await create(supabase, who, {
    prompt: `Undo: ${old.prompt}`.slice(0, 1600), mode: "fast", ship: true,
    scope: old.scope, route: old.route,
  }, old.head_sha);
}

// ---------------------------------------------------------------------------
// Ask Vibey: one box, and Vibey decides what to do with it
// ---------------------------------------------------------------------------

const ROUTER = `You are Vibey, the friendly robot who lives in the Vibe Verse, a hub of playable 3D worlds in the browser (Vibe City and its islands, kart racing, a circus, a magician's valley and more).
A player typed into the Ask Vibey box. Decide what to do with it and answer with JSON only:
{"route": "thing" | "code" | "chat" | "too_big" | "clarify", "say": "...", "prompt": "...", "go": "/...", "options": [...], "recommended": 0}

route:
- "thing": they want ONE object, prop, statue, building or decoration to exist in the world ("a lighthouse", "put a dragon statue here", "make a treehouse"). Vibey sketches it in seconds and they place it. Cheapest; prefer it whenever a single static thing would satisfy them.
- "code": they want behaviour or gameplay changed or added: something that moves, reacts, can be ridden, played, scored, a new mini game, a change to how an existing feature works, a fix, a UI change, a new small area with things to do. This starts a real code build that takes minutes.
- "chat": a question, a greeting, an idea to talk through, asking what something does, asking for suggestions, or anything that is not a request to make or change something.
${CLARIFY_RULES}
- "too_big": a rewrite of the whole Vibe Verse or several worlds at once, cloning another game, or anything far bigger than the Vibe Circus (one new island with a big top, two rideable animals and one mini game). Offer one smaller piece they could ask for instead.

say: what Vibey says back, plain words, no markdown, never an em dash. For thing or code, one or two short warm sentences on what you are about to do. For too_big, explain the limit kindly and suggest a Circus-sized piece. For chat, actually answer, as a friend who knows every corner of the Vibe Verse would: specific and useful first (where it is, how to get there, which key or button, what to do), warm second, up to five sentences when the question needs them.
go: only for chat, when the answer is about a place they could go: one link from the notes that puts them there, else leave it out. In the notes "?spawn=a|b|c" under a part of Vibe City means "/city?spawn=a", "/city?spawn=b" and so on each drop you at that spot; a world's own route ("/glowtide") or a What's New "(go: ...)" path are links too. Never make one up.
notes: the message comes with notes about the Vibe Verse picked for this question (the builders' own notes on every world and island, the world list, the latest What's New). They are the truth: answer from them, not from guesses. They are written for developers, so turn them into player words: no file names, code, function names, coordinates or test hooks, and say "E" or "the jump button" rather than a variable. If the notes do not cover it, say plainly you are not sure rather than inventing a place, a key or a feature, and say where they could look (the map with M, What's New). "What's new" means the newest What's New entries, the ones for the world they are on first, with dates in words ("yesterday", "this week").
options and recommended: only for clarify; leave them out otherwise.
prompt: for thing or code, the request rewritten as one clear instruction for the tool (keep their details, drop chatter). Otherwise "".
where: they_are_on is the page they are on, then "| at:" the world's own words for which part of it they are in (a mode, a boss phase, the nearest place in Vibe City), then "| on screen:" words visible on the page (a victory card, a menu, a HUD). A screenshot of what they were looking at may be attached. "Here", "this", "that boss" and "this level" mean exactly that place, so name it in your answer and, for thing or code, write it into the prompt ("in VibeQuest's Metal Mechanics fight, phase 2, the furnace: ..."), so the builder starts in the right spot. Never ask them where they are when this tells you.
photos: if the message says they attached photos, those go to a code build only (a sketched thing cannot see them), so a request that leans on the photos ("make this", "like the picture") is code. Keep "the photo" or "the attached photos" in the prompt so the builder knows to look.`;

// What Vibey knows: CLAUDE.md and the MCP catalog from main, cut into
// chunks once and kept for ten minutes (knowledge.ts says why and how).
let known: { at: number; chunks: Chunk[] } | null = null;
async function mainFile(path: string): Promise<string | null> {
  try {
    if (Deno.env.get("BUILD_GITHUB_TOKEN")) return await ghFile("main", path);
  } catch {
    /* then the public copy */
  }
  const r = await fetch(`https://raw.githubusercontent.com/${REPO}/main/${path}`, { signal: AbortSignal.timeout(5000) })
    .catch(() => null);
  return r?.ok ? await r.text() : null;
}
async function knowledge(): Promise<Chunk[]> {
  if (known && Date.now() - known.at < 10 * 60_000) return known.chunks;
  const [md, cat] = await Promise.all([mainFile("CLAUDE.md"), mainFile("public/mcp/catalog.json")]);
  let catalog = {};
  try {
    catalog = cat ? JSON.parse(cat) : {};
  } catch {
    /* no catalog, then */
  }
  const chunks = [...(md ? notesChunks(md) : []), ...catalogChunks(catalog)];
  // A failed fetch is retried in a minute, not kept for ten.
  if (chunks.length) known = { at: Date.now(), chunks };
  else if (known) known.at = Date.now() - 9 * 60_000;
  return chunks.length ? chunks : known?.chunks ?? [];
}

async function ask(supabase: Supa, who: Who, body: Record<string, unknown>) {
  const unlimited = who.admin && body.unlimited === true;
  const text = String(body.text ?? "").trim().slice(0, unlimited ? MAX_PROMPT_UNLIMITED : MAX_PROMPT);
  if (text.length < 2) throw new Error("Say something to Vibey.");
  const hash = await sha(`ask:${who.id}`);
  if (!who.admin) {
    const since = new Date(Date.now() - 24 * 3600_000).toISOString();
    const { count } = await supabase.from("wizard_requests").select("id", { count: "exact", head: true })
      .eq("world_id", "ask").eq("device_hash", hash).gte("created_at", since);
    if ((count ?? 0) >= ASKS_PER_DAY) {
      return { route: "chat", say: "My circuits need a rest after all that. Talk tomorrow?", prompt: "" };
    }
  }
  const started = Date.now();
  const history = (Array.isArray(body.history) ? body.history : []).slice(-8)
    .map((m: { who?: string; text?: string }) => `${m.who === "vibey" ? "Vibey" : "Player"}: ${String(m.text ?? "").slice(0, 400)}`)
    .join("\n");
  const here = typeof body.route === "string" ? body.route.slice(0, MAX_ROUTE) : "";
  let screen = "";
  if (typeof body.screen === "string") {
    try {
      if (checkPhotos([body.screen]).length) screen = body.screen;
    } catch {
      /* no picture, then */
    }
  }
  const photos = Math.max(0, Math.min(MAX_PHOTOS, Math.floor(Number(body.photos) || 0)));

  // The cheap guard runs first and needs no model.
  let out: { route: string; say: string; prompt: string; go?: string; clarify?: Clarify } | null = !unlimited && tooBig(text)
    ? { route: "too_big", say: TOO_BIG_SAY, prompt: "" }
    : null;
  let model = out ? "rule" : "";
  let notes = "";
  if (!out) {
    const key = Deno.env.get("OPENAI_API_KEY");
    if (!key && !Deno.env.get("OPENROUTER_API_KEY")) {
      out = { route: "code", say: "On it.", prompt: text };
      model = "none";
    } else {
      // The last thing they said comes along, so "and how do I get there?"
      // still finds the place it is about.
      const lastSaid = (Array.isArray(body.history) ? body.history : []).filter((m: { who?: string }) => m.who !== "vibey")
        .slice(-1).map((m: { text?: string }) => String(m.text ?? "").slice(0, 300)).join(" ");
      notes = notesText(pick(await knowledge().catch(() => []), `${text} ${lastSaid}`, here, 14000));
      const user = JSON.stringify({
        they_are_on: here, earlier: history || undefined, message: text, attached_photos: photos || undefined,
        notes: notes || "(the notes could not be loaded this time, so do not guess at details)",
      });
      const content = screen
        ? [
          { type: "text", text: user },
          { type: "image_url", image_url: { url: screen, detail: "low" } },
        ]
        : user;
      // OpenAI first, then the same question through OpenRouter, so one
      // provider's bad day (a spent quota, an outage) does not leave Vibey
      // saying "I lost my train of thought" to everybody.
      const tries: Array<{ url: string; key: string | undefined; model: string; gpt5: boolean }> = [
        ...["gpt-5.4-mini", "gpt-5-mini", "gpt-4.1-mini"].map((m) => ({
          url: "https://api.openai.com/v1/chat/completions", key, model: m, gpt5: m.startsWith("gpt-5"),
        })),
        ...["openai/gpt-5.4-mini", "anthropic/claude-haiku-4.5"].map((m) => ({
          url: "https://openrouter.ai/api/v1/chat/completions", key: Deno.env.get("OPENROUTER_API_KEY"), model: m, gpt5: false,
        })),
      ];
      const why: string[] = [];
      for (const t of tries) {
        if (!t.key) continue;
        try {
          const r = await fetch(t.url, {
            method: "POST",
            headers: { Authorization: `Bearer ${t.key}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              model: t.model,
              messages: [
                { role: "system", content: ROUTER },
                { role: "user", content },
              ],
              response_format: { type: "json_object" },
              ...(t.gpt5 ? { max_completion_tokens: 1200, reasoning_effort: "low" } : { max_tokens: 1200 }),
            }),
            signal: AbortSignal.timeout(25000),
          });
          if (!r.ok) {
            const body = (await r.text()).slice(0, 160).replace(/\s+/g, " ");
            why.push(`${t.model} ${r.status} ${body}`);
            console.error("ask router", t.model, r.status, body);
            continue;
          }
          const j = await r.json();
          const raw = String(j?.choices?.[0]?.message?.content ?? "{}");
          const parsed = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1) || "{}");
          let route = ["thing", "code", "chat", "too_big", "clarify"].includes(parsed.route) ? parsed.route : "chat";
          // A question without at least two options to tap is just a chat.
          const clarify = route === "clarify" ? cleanClarify(parsed.options, parsed.recommended) : null;
          if (route === "clarify" && !clarify) route = "chat";
          const go = route === "chat" ? cleanGo(parsed.go, notes) : undefined;
          out = {
            route,
            say: String(parsed.say ?? "").replace(/\s*[\u2014\u2013]\s*/g, ", ").slice(0, 900),
            ...(go ? { go } : {}),
            prompt: String(parsed.prompt ?? "").slice(0, unlimited ? MAX_PROMPT_UNLIMITED : MAX_PROMPT) || text,
            ...(clarify ? { clarify } : {}),
          };
          model = t.model;
          break;
        } catch (e) {
          why.push(`${t.model} ${(e as Error).message}`.slice(0, 160));
          console.error("ask router", t.model, (e as Error).message);
        }
      }
      if (!out) model = `failed: ${why.join(" ; ")}`.slice(0, 500);
      if (!out) out = { route: "chat", say: "I lost my train of thought. Say that again?", prompt: "" };
    }
  }
  // Only a code build can see photos, so a photo never goes to the sketcher.
  if (photos && out.route === "thing") out = { ...out, route: "code" };
  // A rewritten prompt is checked again: the model can be talked into anything.
  if (!unlimited && out.route === "code" && tooBig(out.prompt)) out = { route: "too_big", say: TOO_BIG_SAY, prompt: "" };
  // In no-limits mode nothing is too big: the router's refusal becomes a build.
  if (unlimited && out.route === "too_big") out = { route: "code", say: "Big one. Building it.", prompt: text };

  await supabase.from("wizard_requests").insert({
    world_id: "ask", device_hash: hash, author: who.name.slice(0, 32), prompt: text, tier: "fast",
    verdict: out.route, reply: out.say, model, ms: Date.now() - started,
  }).then(() => {}, () => {});

  const used = await creditsUsed(supabase, who.id);
  return { ...out, credits: { left: Math.max(0, allowance(who) - used), perDay: allowance(who), cost: COST } };
}

async function sha(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const who = await whoIs(supabase, req);
    const action = String(body.action ?? "list");
    let data: unknown;
    if (action === "status") {
      const credits = who.builder
        ? { left: Math.max(0, allowance(who) - (await creditsUsed(supabase, who.id))), perDay: allowance(who), cost: COST }
        : null;
      return reply({
        ok: true,
        data: { admin: who.admin, plan: PLAN_OWNERS.has(who.id), builder: who.builder, configured: !!ghToken(), repo: REPO, credits, eventUntil: who.event?.until ?? null },
      });
    }
    // Joining is how a guest becomes a builder, so it comes before the check.
    if (action === "join") return reply({ ok: true, data: await join(supabase, who, body) });
    if (!who.builder) throw new Error("Build mode is for builders. Ask Jack to add you.");
    if (["builders", "addBuilder", "removeBuilder", "invite", "guests", "endInvite", "removeGuest"].includes(action) && !who.admin) {
      throw new Error("Only admins can change who builds.");
    }
    if (action === "builders") data = await builders(supabase);
    else if (action === "addBuilder") data = await addBuilder(supabase, who, body);
    else if (action === "removeBuilder") data = await removeBuilder(supabase, body);
    else if (action === "invite") data = await makeInvite(who, body);
    else if (action === "guests") data = await guests(supabase, body);
    else if (action === "endInvite") data = await endInvite(supabase, who, body);
    else if (action === "removeGuest") data = await removeGuest(supabase, body);
    else if (action === "create") data = await create(supabase, who, body);
    else if (action === "list") data = await list(supabase, body);
    else if (action === "ship") data = await ship(supabase, who, body);
    else if (action === "discard") data = await discard(supabase, who, body);
    else if (action === "cancel") data = await cancel(supabase, who, body);
    else if (action === "retry") data = await retry(supabase, who, body);
    else if (action === "undo") data = await undo(supabase, who, body);
    else if (action === "ask") data = await ask(supabase, who, body);
    else if (action === "activity") data = await activity(body);
    else throw new Error(`Unknown action ${action}`);
    return reply({ ok: true, data });
  } catch (e) {
    return reply({ ok: false, error: (e as Error).message }, 400);
  }
});
