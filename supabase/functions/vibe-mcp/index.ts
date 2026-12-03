// vibe-mcp: the Vibe Verse as an MCP server, for building from your own
// Claude Code.
//
//   claude mcp add --transport http vibeverse \
//     https://efdqqnubowgwsnwvlalp.supabase.co/functions/v1/vibe-mcp \
//     --header "Authorization: Bearer vvb_..."
//
// Two kinds of request arrive here:
//
//   1. MCP (JSON-RPC 2.0 over Streamable HTTP, plain JSON responses, no SSE).
//      Authorization is a builder token (`vvb_...`, see token.ts).
//   2. The /connect page, with a Supabase session JWT and { action }:
//      status | mint | revoke. That is how a token is made.
//
// What a connected person can do (ACCESS below picks who that is):
//   - read: worlds, characters, story cast, voices, lore, Vibe Life lines,
//     What's New (public/mcp/catalog.json on main), and any file in the repo.
//   - propose: an idea, a film scene, or code changes. Each one becomes a
//     branch `contrib/<person>/<kind>-<id>` and waits. Nothing reaches main
//     until an admin approves it.
//   - builders also: start an Ask Vibey build (held for Ship it unless an
//     admin asks for it to ship).
//   - admins also: review, approve, reject, and switch somebody off.
//
// The database is never written by a contribution. The only writes here are
// a `vibe_builds` row (the same one Ask Vibey files) and auth app_metadata
// for revocation.
//
// Secrets: BUILD_GITHUB_TOKEN (shared with vibe-build) for branches, merges
// and code search. Without it, reads still work from the public repo.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { mintToken, revoked, TOKEN_PREFIX, verifyToken } from "./token.ts";
import {
  branchFor, cleanScene, commitMessage, filesProblems, type FileIn, type Kind, MAX_OPEN_PER_PERSON,
  parseBranch, personPrefix, readMessage, type SceneIn, slug,
} from "./rules.ts";

const REPO = Deno.env.get("BUILD_GITHUB_REPO") ?? "jackmielke/vibe-verse";
const SITE = "https://myvibeverse.com";
const CONNECT_URL = `${SITE}/connect`;
/** "signed-in": any account reads and proposes, builders build. "builders": builders list only. */
const ACCESS = (Deno.env.get("MCP_ACCESS") ?? "signed-in") as "signed-in" | "builders";
const BUILDER_DAILY_LIMIT = 10;
const ADMIN_DAILY_LIMIT = 30;
const SERVER = { name: "vibe-verse", version: "1.0.0" };
const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, mcp-session-id, mcp-protocol-version",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

type Supa = ReturnType<typeof createClient>;
const supabase: Supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const SIGNING = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// ---------------------------------------------------------------------------
// Who is asking
// ---------------------------------------------------------------------------

interface Who {
  id: string;
  name: string;
  email: string | null;
  admin: boolean;
  builder: boolean;
}

async function describe(userId: string, email: string | null): Promise<Who> {
  const [{ data: admin }, { data: b }, { data: row }] = await Promise.all([
    supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
    supabase.from("vibe_builders").select("user_id").eq("user_id", userId).maybeSingle(),
    supabase.from("users").select("name").eq("auth_user_id", userId).maybeSingle(),
  ]);
  return {
    id: userId,
    email,
    name: (row?.name as string | null) ?? email?.split("@")[0] ?? "builder",
    admin: !!admin,
    builder: !!admin || !!b,
  };
}

/** A connected MCP caller, or the reason they are not one. */
async function fromToken(req: Request): Promise<Who | string> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return `Not connected. Sign in at ${CONNECT_URL}, make a token, and add it to your Claude Code.`;
  if (!token.startsWith(TOKEN_PREFIX)) return `That is not a Vibe Verse builder token. Make one at ${CONNECT_URL}`;
  const claims = await verifyToken(SIGNING, token);
  if (!claims) return `That token is not valid or has expired. Make a new one at ${CONNECT_URL}`;
  const { data } = await supabase.auth.admin.getUserById(claims.u);
  const user = data?.user;
  if (!user) return "That account no longer exists.";
  const why = revoked(claims, user.app_metadata);
  if (why) return why;
  const who = await describe(user.id, user.email ?? null);
  if (ACCESS === "builders" && !who.builder) return "The Vibe Verse MCP is open to builders right now. Ask Jack to add you in the Builders tab.";
  return who;
}

// ---------------------------------------------------------------------------
// GitHub
// ---------------------------------------------------------------------------

const ghToken = () => Deno.env.get("BUILD_GITHUB_TOKEN") ?? null;

async function gh(path: string, init: RequestInit = {}): Promise<Response> {
  const token = ghToken();
  return await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "user-agent": "vibe-mcp",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(init.body ? { "content-type": "application/json" } : {}),
    },
  });
}

async function ghJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const r = await gh(path, init);
  if (!r.ok) throw new Error(`GitHub ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return (r.status === 204 ? null : await r.json()) as T;
}

function needWrite() {
  if (!ghToken()) throw new Error("Contributions are not switched on yet (the server has no GitHub token). Reading still works.");
}

async function raw(path: string, ref = "main"): Promise<string> {
  const r = await fetch(`https://raw.githubusercontent.com/${REPO}/${encodeURIComponent(ref)}/${path.split("/").map(encodeURIComponent).join("/")}`);
  if (r.status === 404) throw new Error(`No file at ${path} on ${ref}.`);
  if (!r.ok) throw new Error(`Could not read ${path} (${r.status}).`);
  return await r.text();
}

// ---------------------------------------------------------------------------
// The catalog (public/mcp/catalog.json on main), cached for five minutes
// ---------------------------------------------------------------------------

// deno-lint-ignore no-explicit-any
type Catalog = any;
let catalogCache: { at: number; data: Catalog } | null = null;

async function catalog(): Promise<Catalog> {
  if (catalogCache && Date.now() - catalogCache.at < 5 * 60_000) return catalogCache.data;
  let text: string;
  try {
    text = await raw("public/mcp/catalog.json");
  } catch {
    const r = await fetch(`${SITE}/mcp/catalog.json`);
    if (!r.ok) throw new Error("The catalog is unreachable right now.");
    text = await r.text();
  }
  catalogCache = { at: Date.now(), data: JSON.parse(text) };
  return catalogCache.data;
}

const norm = (s: unknown) => String(s ?? "").toLowerCase().trim();
const matches = (q: string, ...fields: unknown[]) => !q || fields.some((f) => norm(f).includes(q));

// ---------------------------------------------------------------------------
// Proposals: one branch each
// ---------------------------------------------------------------------------

function shortId(): string {
  const b = new Uint8Array(6);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(36).padStart(2, "0")).join("").slice(0, 10);
}

async function openBranches(prefix = "contrib/"): Promise<string[]> {
  const refs = await ghJson<{ ref: string }[]>(`/repos/${REPO}/git/matching-refs/heads/${prefix}`);
  return refs.map((r) => r.ref.replace(/^refs\/heads\//, ""));
}

const b64 = (s: string) => {
  const bytes = new TextEncoder().encode(s);
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
};

/** Commit files on top of main as a new contrib branch. Returns the branch and its compare link. */
async function propose(who: Who, kind: Kind, title: string, description: string, files: FileIn[]) {
  needWrite();
  const mine = await openBranches(personPrefix(who.id));
  if (mine.length >= MAX_OPEN_PER_PERSON && !who.admin) {
    throw new Error(`You have ${mine.length} proposals waiting. Once Jack has looked at some, send more.`);
  }
  const id = shortId();
  const branch = branchFor(who.id, kind, id);
  const main = await ghJson<{ object: { sha: string } }>(`/repos/${REPO}/git/ref/heads/main`);
  const base = await ghJson<{ tree: { sha: string } }>(`/repos/${REPO}/git/commits/${main.object.sha}`);
  const tree = [];
  for (const f of files) {
    const blob = await ghJson<{ sha: string }>(`/repos/${REPO}/git/blobs`, {
      method: "POST",
      body: JSON.stringify({ content: f.encoding === "base64" ? f.content : b64(f.content), encoding: "base64" }),
    });
    tree.push({ path: f.path, mode: "100644", type: "blob", sha: blob.sha });
  }
  const newTree = await ghJson<{ sha: string }>(`/repos/${REPO}/git/trees`, {
    method: "POST", body: JSON.stringify({ base_tree: base.tree.sha, tree }),
  });
  const commit = await ghJson<{ sha: string }>(`/repos/${REPO}/git/commits`, {
    method: "POST",
    body: JSON.stringify({
      message: commitMessage({ kind, title, by: who.name, byId: who.id }, description),
      tree: newTree.sha,
      parents: [main.object.sha],
    }),
  });
  await ghJson(`/repos/${REPO}/git/refs`, {
    method: "POST", body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: commit.sha }),
  });
  return {
    id,
    branch,
    status: "waiting for Jack",
    review: `https://github.com/${REPO}/compare/main...${branch}`,
    files: files.map((f) => f.path),
  };
}

interface Proposal {
  id: string;
  kind: Kind;
  branch: string;
  title: string;
  by: string | null;
  byId: string | null;
  date: string | null;
  review: string;
}

async function loadProposal(branch: string): Promise<Proposal | null> {
  const p = parseBranch(branch);
  if (!p) return null;
  const b = await gh(`/repos/${REPO}/branches/${branch.split("/").map(encodeURIComponent).join("/")}`);
  if (!b.ok) return null;
  const data = await b.json() as { commit: { commit: { message: string; author: { date: string } } } };
  const m = readMessage(data.commit.commit.message);
  return {
    id: p.id, kind: p.kind, branch, title: m.title, by: m.by, byId: m.byId,
    date: data.commit.commit.author?.date ?? null,
    review: `https://github.com/${REPO}/compare/main...${branch}`,
  };
}

async function findProposal(id: string): Promise<Proposal> {
  const clean = String(id ?? "").trim().replace(/^.*[-/]/, "");
  const branch = (await openBranches()).find((b) => parseBranch(b)?.id === clean);
  if (!branch) throw new Error(`No open proposal ${clean}. It may already have been approved or rejected.`);
  return (await loadProposal(branch))!;
}

// ---------------------------------------------------------------------------
// Builds (the same rows and workflow as Ask Vibey)
// ---------------------------------------------------------------------------

async function startBuild(who: Who, a: Record<string, unknown>) {
  if (!who.builder) throw new Error("Builds spend real credits, so they are for people on Jack's builders list. Propose it instead (propose_idea or submit_changes).");
  needWrite();
  const prompt = String(a.prompt ?? "").trim();
  if (prompt.length < 3) throw new Error("Say what to change.");
  if (prompt.length > 4000) throw new Error("Keep it under 4,000 characters.");
  const mode = a.mode === "smart" ? "smart" : "fast";
  const ship = who.admin && a.ship === true;
  const routeIn = typeof a.route === "string" ? a.route.trim() : "";
  let route = routeIn || null;
  if (routeIn) {
    const w = (await catalog()).worlds.find((x: Catalog) => x.route === routeIn || x.key === routeIn || x.aliases?.includes(routeIn));
    if (w) route = `${w.route} (${w.name}; code: ${w.source})`;
  }
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { count } = await supabase.from("vibe_builds").select("id", { count: "exact", head: true })
    .eq("requested_by", who.id).gte("created_at", since);
  const cap = who.admin ? ADMIN_DAILY_LIMIT : BUILDER_DAILY_LIMIT;
  if ((count ?? 0) >= cap) throw new Error(`That is ${cap} builds today. Tomorrow.`);

  const id = crypto.randomUUID();
  const branch = `build/${id.slice(0, 8)}`;
  const { error } = await supabase.from("vibe_builds").insert({
    id, scope: "verse", prompt, route, ship, mode, branch, requested_by: who.id, requester_name: who.name,
  });
  if (error) throw new Error(error.message);
  const r = await gh(`/repos/${REPO}/actions/workflows/build-mode.yml/dispatches`, {
    method: "POST",
    body: JSON.stringify({
      ref: "main",
      inputs: {
        build_id: id, prompt, scope: "verse", mode, ship: ship ? "true" : "false",
        route: route ?? "", requested_by: who.name, billing: "api", revert_sha: "",
      },
    }),
  });
  if (!r.ok) {
    const why = (await r.text()).slice(0, 300);
    await supabase.from("vibe_builds").update({ status: "failed", summary: `GitHub refused the dispatch: ${why}` }).eq("id", id);
    throw new Error(`GitHub refused the build (${r.status}).`);
  }
  return {
    id, branch, mode, ship,
    next: ship
      ? "Running now. It ships to main once typecheck and build pass, usually 4 to 10 minutes. Check with build_status."
      : "Running now, then it waits on its branch for Ship it in the Ask Vibey panel. Check with build_status.",
  };
}

async function buildStatus(who: Who, a: Record<string, unknown>) {
  let q = supabase.from("vibe_builds").select("id, prompt, status, branch, run_url, summary, mode, ship, created_at, requester_name, requested_by")
    .order("created_at", { ascending: false }).limit(Math.min(Number(a.limit) || 10, 30));
  if (a.id) q = q.like("id", `${String(a.id).slice(0, 36)}%`);
  else if (!who.admin || a.everyone !== true) q = q.eq("requested_by", who.id);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const rows = (data ?? []).filter((b) => who.admin || b.requested_by === who.id);
  const out = [];
  for (const b of rows) {
    let live: string | null = null;
    if (b.status === "queued" || b.status === "running") {
      // Rows refresh when somebody opens the panel; peek at GitHub for a fresher word.
      try {
        const runs = await ghJson<{ workflow_runs: { display_title: string; status: string; conclusion: string | null; html_url: string }[] }>(
          `/repos/${REPO}/actions/workflows/build-mode.yml/runs?event=workflow_dispatch&per_page=40`,
        );
        const run = runs.workflow_runs.find((x) => x.display_title === `build ${b.id}`);
        if (run) live = run.status === "completed" ? `finished: ${run.conclusion}` : run.status;
      } catch { /* the stored status will do */ }
    }
    const { requested_by: _r, ...rest } = b;
    out.push({ ...rest, live });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------

type Args = Record<string, unknown>;
interface Tool {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  who?: "any" | "builder" | "admin";
  readOnly?: boolean;
  run: (who: Who, a: Args) => Promise<unknown>;
}

const obj = (properties: Record<string, unknown> = {}, required: string[] = []) => ({ type: "object", properties, required });
const s = (description: string, extra: Record<string, unknown> = {}) => ({ type: "string", description, ...extra });

const GUIDE = `# Building in the Vibe Verse

The Vibe Verse (${SITE}) is a hub of worlds you can walk, fly, drive and shoot your way through. Code: https://github.com/${REPO} (public; React + three.js 0.160 + Supabase, hosted on Lovable).

## How to contribute
1. Look around: list_worlds, get_world, list_characters, get_cast_and_voices, get_lore, get_episode, whats_new, read_file, search_code.
2. Pick a door:
   - propose_idea: a world, feature, character or story idea in words.
   - propose_scene: a Vibe Life film scene (beats, cast lines with moods, setting, music). Lines must use cast ids or characters you introduce.
   - submit_changes: real code. Clone the repo, make the change in your own Claude Code, run \`npm ci && npm run typecheck && npm run build\`, then send every changed file whole. Only src/ and public/ (not src/integrations, src/build-mode, src/whatsnew/auto, public/vibeverse.js). No deletes.
   - start_build (builders only): ask the Vibe Verse's own build agent to make a change for you, like Ask Vibey in the browser.
3. Everything waits for Jack. Check with my_proposals and build_status.

## House rules
- No em dashes in anything a player reads; use commas. Plain words a kid can read.
- Original characters and worlds only. No real brands, no real guns or gore (Vibe City is paintball and water guns).
- A new world is a lazy-loaded page in src/pages/, its engine in its own folder under src/, and ONE entry in src/worlds/registry.ts. Dispose the renderer on unmount.
- three is pinned at 0.160. Do not add dependencies; they are outside every fence.
- Shipping something a player would notice? Add a line to the top of src/whatsnew/entries.ts.
- Read CLAUDE.md in the repo (read_file CLAUDE.md) before a big change. It is long because it is all true.
`;

const TOOLS: Tool[] = [
  {
    name: "whoami", title: "Who am I", readOnly: true,
    description: "Who this connection belongs to and what it may do (read, propose, build, review).",
    inputSchema: obj(),
    run: async (who) => ({
      name: who.name, admin: who.admin, builder: who.builder,
      can: ["read", "propose", ...(who.builder ? ["build"] : []), ...(who.admin ? ["review"] : [])],
      access: ACCESS,
      contributionsOn: !!ghToken(),
    }),
  },
  {
    name: "guide", title: "How to build here", readOnly: true,
    description: "Start here. How the Vibe Verse is put together, the house rules, and how a contribution gets in.",
    inputSchema: obj(),
    run: async () => GUIDE,
  },
  {
    name: "list_worlds", title: "List worlds", readOnly: true,
    description: "Every world, game and hangout in the Vibe Verse with its route, blurb and where its code lives. Filter by kind or a search word.",
    inputSchema: obj({ kind: s("game, world, hangout or tool"), query: s("search word") }),
    run: async (_w, a) => {
      const q = norm(a.query);
      return (await catalog()).worlds
        .filter((w: Catalog) => (!a.kind || w.kind === a.kind) && matches(q, w.name, w.key, w.blurb, w.route))
        .map((w: Catalog) => ({ key: w.key, name: `${w.emoji} ${w.name}`, route: w.route, kind: w.kind, blurb: w.blurb, code: w.source }));
    },
  },
  {
    name: "get_world", title: "Get a world", readOnly: true,
    description: "One world in full: registry entry, live URL, and the files in its code folder.",
    inputSchema: obj({ world: s("key, route or name, e.g. kart, /city, Vibe Summit") }, ["world"]),
    run: async (_w, a) => {
      const q = norm(a.world);
      const w = (await catalog()).worlds.find((x: Catalog) =>
        norm(x.key) === q || norm(x.route) === q || norm(x.name) === q || x.aliases?.map(norm).includes(q)
      ) ?? (await catalog()).worlds.find((x: Catalog) => matches(q, x.name, x.key));
      if (!w) throw new Error(`No world matches "${a.world}". Try list_worlds.`);
      const dirs = String(w.source).split(/\s*\+\s*|,\s*/).map((d) => d.trim()).filter(Boolean);
      const files: Record<string, string[] | string> = {};
      for (const d of dirs.slice(0, 4)) {
        try {
          const list = await ghJson<{ name: string; type: string }[] | { name: string }>(`/repos/${REPO}/contents/${d.split("/").map(encodeURIComponent).join("/")}`);
          files[d] = Array.isArray(list) ? list.map((f) => f.type === "dir" ? `${f.name}/` : f.name) : [list.name];
        } catch (e) {
          files[d] = (e as Error).message;
        }
      }
      return { ...w, files };
    },
  },
  {
    name: "list_characters", title: "List characters", readOnly: true,
    description: "The playable character roster shared by every world (the same picker everywhere). builtInCode means it is built in code rather than loaded from a .glb.",
    inputSchema: obj({ query: s("search word") }),
    run: async (_w, a) => {
      const q = norm(a.query);
      return (await catalog()).characters.filter((c: Catalog) => matches(q, c.id, c.label, c.blurb));
    },
  },
  {
    name: "get_cast_and_voices", title: "Story cast and voices", readOnly: true,
    description: "Who speaks in Vibe Life and Story Mode (cast ids to use in scene lines) and the ElevenLabs voice cast for each, with model and whether the pick is locked.",
    inputSchema: obj(),
    run: async () => {
      const c = await catalog();
      return { cast: c.cast, voices: c.voices };
    },
  },
  {
    name: "get_lore", title: "Lore and tone", readOnly: true,
    description: "The canon in brief: theme, hero, antagonist, the series, tone, credits and style rules. Read before writing story.",
    inputSchema: obj(),
    run: async () => (await catalog()).lore,
  },
  {
    name: "list_episodes", title: "List Vibe Life episodes", readOnly: true,
    description: "Vibe Life season one, episode by episode: title, crawl, cuts and line counts.",
    inputSchema: obj(),
    run: async () => (await catalog()).vibeLife.map((e: Catalog) => ({
      n: e.n, title: e.title, crawl: e.crawl ?? null, source: e.source,
      cuts: e.cuts.map((c: Catalog) => `${c.id} (${c.dur}s, ${c.lines.length} lines)`),
    })),
  },
  {
    name: "get_episode", title: "Get an episode", readOnly: true,
    description: "Every cut and line of one Vibe Life episode: who says what, when, and how.",
    inputSchema: obj({ n: { type: "number", description: "episode number, 1 to 7" } }, ["n"]),
    run: async (_w, a) => {
      const e = (await catalog()).vibeLife.find((x: Catalog) => x.n === Number(a.n));
      if (!e) throw new Error("Season one has episodes 1 to 7.");
      return e;
    },
  },
  {
    name: "whats_new", title: "What's new", readOnly: true,
    description: "The latest player-facing updates, newest first.",
    inputSchema: obj({ limit: { type: "number", description: "how many, default 15" } }),
    run: async (_w, a) => (await catalog()).whatsNew.slice(0, Math.min(Number(a.limit) || 15, 60)),
  },
  {
    name: "read_file", title: "Read a file", readOnly: true,
    description: "Read any text file in the Vibe Verse repo (main, or a proposal or build branch). Big files can be read in parts.",
    inputSchema: obj({
      path: s("path from the repo root, e.g. src/worlds/registry.ts or CLAUDE.md"),
      ref: s("branch or commit, default main"),
      offset: { type: "number", description: "first line, from 1" },
      limit: { type: "number", description: "lines to return, default 400" },
    }, ["path"]),
    run: async (_w, a) => {
      const path = String(a.path ?? "").replace(/^\/+/, "");
      const text = await raw(path, String(a.ref ?? "main"));
      const lines = text.split("\n");
      const from = Math.max(1, Number(a.offset) || 1);
      const n = Math.min(Number(a.limit) || 400, 2000);
      const part = lines.slice(from - 1, from - 1 + n);
      return `${path} lines ${from}-${from - 1 + part.length} of ${lines.length}\n\n${part.join("\n")}`;
    },
  },
  {
    name: "list_files", title: "List files", readOnly: true,
    description: "List a folder in the repo.",
    inputSchema: obj({ path: s("folder, e.g. src/kart; empty for the root"), ref: s("branch, default main") }),
    run: async (_w, a) => {
      const path = String(a.path ?? "").replace(/^\/+|\/+$/g, "");
      const list = await ghJson<{ name: string; type: string; size: number }[]>(
        `/repos/${REPO}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(String(a.ref ?? "main"))}`,
      );
      if (!Array.isArray(list)) throw new Error(`${path} is a file. Use read_file.`);
      return list.map((f) => f.type === "dir" ? `${f.name}/` : `${f.name} (${f.size} B)`);
    },
  },
  {
    name: "search_code", title: "Search the code", readOnly: true,
    description: "Search the repo's code on main (GitHub code search, about ten searches a minute).",
    inputSchema: obj({ query: s("words or an identifier"), path: s("optional folder to search within") }, ["query"]),
    run: async (_w, a) => {
      if (!ghToken()) throw new Error("Code search needs the server's GitHub token. Clone the repo and grep instead.");
      const q = `${String(a.query)} repo:${REPO}${a.path ? ` path:${String(a.path)}` : ""}`;
      const r = await ghJson<{ total_count: number; items: { path: string; text_matches?: { fragment: string }[] }[] }>(
        `/search/code?per_page=30&q=${encodeURIComponent(q)}`,
        { headers: { accept: "application/vnd.github.text-match+json" } },
      );
      return {
        total: r.total_count,
        results: r.items.map((i) => ({ path: i.path, match: i.text_matches?.[0]?.fragment?.slice(0, 300) ?? null })),
      };
    },
  },
  {
    name: "propose_idea", title: "Propose an idea", readOnly: false,
    description: "Send Jack an idea in words: a new world, a feature, a character, some lore, a fix. It waits for his approval; approved ideas are kept in contrib/ideas/ on main.",
    inputSchema: obj({
      kind: s("world, feature, character, lore, fix or other"),
      title: s("short title"),
      pitch: s("one or two sentences: what it is and why it is fun"),
      details: s("as much as you like: how it plays, where it lives, references"),
      world: s("which world it belongs to, if any (key or route)"),
    }, ["title", "pitch"]),
    run: async (who, a) => {
      const title = String(a.title ?? "").trim().slice(0, 120);
      const pitch = String(a.pitch ?? "").trim().slice(0, 1000);
      if (title.length < 3 || pitch.length < 10) throw new Error("Give it a title and a sentence or two of pitch.");
      const idea = {
        kind: String(a.kind ?? "other").slice(0, 30), title, pitch,
        details: String(a.details ?? "").slice(0, 8000) || null,
        world: String(a.world ?? "").slice(0, 80) || null,
        by: who.name, date: new Date().toISOString().slice(0, 10),
      };
      const path = `contrib/ideas/${idea.date}-${slug(title)}.json`;
      return await propose(who, "idea", title, pitch, [{ path, content: JSON.stringify(idea, null, 2) + "\n" }]);
    },
  },
  {
    name: "propose_scene", title: "Propose a film scene", readOnly: false,
    description: "Pitch a Vibe Life scene: logline, setting (a world route), beats, and lines with cast ids and moods. Check get_lore and get_cast_and_voices first. It waits for Jack; approved scenes are kept in contrib/scenes/ for the film pipeline.",
    inputSchema: obj({
      title: s("scene title"),
      logline: s("one or two sentences"),
      episode: s("which episode it belongs in or follows, e.g. 3, or 'season 2'"),
      setting: s("where it happens, ideally a world route like /city or /summit"),
      beats: { type: "array", items: { type: "string" }, description: "what happens, in order" },
      lines: {
        type: "array",
        description: "dialogue in order",
        items: obj({ who: s("cast id, e.g. vibey, inspector, pip, narrator"), text: s("the line"), mood: s("calm, excited, shout, question, scared, sad or whisper") }, ["who", "text"]),
      },
      newCharacters: { type: "array", items: obj({ name: s("name"), description: s("who they are"), voice: s("voice idea or ElevenLabs voice id") }, ["name", "description"]) },
      music: s("what the score does"),
      notes: s("camera, look, anything else"),
    }, ["title", "logline"]),
    run: async (who, a) => {
      const c = await catalog();
      const castIds = new Set<string>(c.cast.map((m: Catalog) => m.id));
      const { scene, problems } = cleanScene(a as unknown as SceneIn, castIds);
      if (!scene) throw new Error(`Fix these and send it again:\n- ${problems.join("\n- ")}`);
      const date = new Date().toISOString().slice(0, 10);
      const path = `contrib/scenes/${date}-${slug(String(scene.title))}.json`;
      return await propose(who, "scene", String(scene.title), String(scene.logline),
        [{ path, content: JSON.stringify({ ...scene, by: who.name, date }, null, 2) + "\n" }]);
    },
  },
  {
    name: "submit_changes", title: "Submit code changes", readOnly: false,
    description: "Send real code for Jack to review: every changed or new file, whole (not a diff). Only under src/ and public/, never src/integrations, src/build-mode, src/whatsnew/auto or public/vibeverse.js; up to 40 files, 3 MB. Run npm run typecheck and npm run build first. Binary files (images, .glb) go as base64.",
    inputSchema: obj({
      title: s("what the change does, in a line"),
      description: s("what changed, why, how you checked it, and where a player sees it"),
      files: {
        type: "array",
        items: obj({ path: s("path from the repo root"), content: s("the whole file"), encoding: s("utf-8 (default) or base64") }, ["path", "content"]),
      },
    }, ["title", "description", "files"]),
    run: async (who, a) => {
      const problems = filesProblems(a.files);
      if (problems.length) throw new Error(`Nothing was sent. Fix these:\n- ${problems.join("\n- ")}`);
      const title = String(a.title ?? "").trim();
      if (title.length < 3) throw new Error("Give the change a title.");
      return await propose(who, "code", title, String(a.description ?? ""), a.files as FileIn[]);
    },
  },
  {
    name: "my_proposals", title: "My proposals", readOnly: true,
    description: "Your proposals still waiting for Jack. (Approved ones are on main; rejected ones are gone.)",
    inputSchema: obj(),
    run: async (who) => {
      if (!ghToken()) return [];
      const branches = await openBranches(personPrefix(who.id));
      return (await Promise.all(branches.map(loadProposal))).filter(Boolean);
    },
  },
  {
    name: "start_build", title: "Start a build", who: "builder", readOnly: false,
    description: "Builders only. Ask the Vibe Verse's own build agent (Claude Code in GitHub Actions) to make a change, exactly like Ask Vibey in the browser. It typechecks and builds, then waits on its branch for Ship it. Ten a day.",
    inputSchema: obj({
      prompt: s("what to change, in plain words"),
      route: s("the world it is about, e.g. /kart (helps the agent find the code)"),
      mode: s("fast (Sonnet, default) or smart (Opus)"),
      ship: { type: "boolean", description: "admins only: ship straight to main once checks pass" },
    }, ["prompt"]),
    run: startBuild,
  },
  {
    name: "build_status", title: "Build status", who: "builder", readOnly: true,
    description: "Your recent builds and how they are doing. Pass id for one.",
    inputSchema: obj({ id: s("build id (or its first characters)"), limit: { type: "number" }, everyone: { type: "boolean", description: "admins: everybody's builds" } }),
    run: buildStatus,
  },
  {
    name: "review_queue", title: "Review queue", who: "admin", readOnly: true,
    description: "Admins. Every proposal waiting, oldest first, with who sent it and a review link.",
    inputSchema: obj(),
    run: async () => {
      needWrite();
      const all = (await Promise.all((await openBranches()).map(loadProposal))).filter(Boolean) as Proposal[];
      return all.sort((x, y) => String(x.date).localeCompare(String(y.date)));
    },
  },
  {
    name: "review", title: "Review a proposal", who: "admin", readOnly: true,
    description: "Admins. One proposal in full: description, files changed, and the diff (trimmed).",
    inputSchema: obj({ id: s("proposal id") }, ["id"]),
    run: async (_w, a) => {
      needWrite();
      const p = await findProposal(String(a.id));
      const cmp = await ghJson<{ commits: { commit: { message: string } }[]; files: { filename: string; status: string; additions: number; deletions: number; patch?: string }[] }>(
        `/repos/${REPO}/compare/main...${p.branch.split("/").map(encodeURIComponent).join("/")}`,
      );
      const msg = readMessage(cmp.commits.at(-1)?.commit.message ?? "");
      return {
        ...p,
        description: msg.body,
        files: cmp.files.map((f) => ({ path: f.filename, status: f.status, plus: f.additions, minus: f.deletions, patch: f.patch?.slice(0, 6000) ?? null })),
      };
    },
  },
  {
    name: "approve", title: "Approve a proposal", who: "admin", readOnly: false,
    description: "Admins. Approve a proposal. how=merge (default for ideas and scenes) merges its branch into main as is. how=build (default for code) hands it to the build agent, which merges it, fixes anything so typecheck and build pass, and ships it.",
    inputSchema: obj({ id: s("proposal id"), how: s("merge or build"), note: s("anything to tell the build agent") }, ["id"]),
    run: async (who, a) => {
      needWrite();
      const p = await findProposal(String(a.id));
      const how = a.how === "merge" || a.how === "build" ? a.how : p.kind === "code" ? "build" : "merge";
      if (how === "build") {
        const build = await startBuild(who, {
          prompt: [
            `Bring in the approved contribution "${p.title}" by ${p.by ?? "a builder"}.`,
            "This is the one exception to the no-git rule, and only these commands: bring the contribution in as uncommitted changes with",
            `  git fetch origin ${p.branch} && git diff --binary HEAD...FETCH_HEAD > "$RUNNER_TEMP/contrib.patch" && git apply --3way "$RUNNER_TEMP/contrib.patch"`,
            "Do not commit. If a hunk conflicts, resolve it by hand in favour of today's code plus the contributor's intent.",
            "Then make sure typecheck passes, fixing only what is needed. Keep the contributor's intent, and credit them by name in the commit message.",
            a.note ? `Jack's note: ${String(a.note)}` : "",
          ].filter(Boolean).join("\n"),
          mode: "smart", ship: true,
        });
        return { approved: p.id, how, build, branch: `${p.branch} (left in place until the build ships; reject it afterwards to tidy up)` };
      }
      const r = await gh(`/repos/${REPO}/merges`, {
        method: "POST",
        body: JSON.stringify({ base: "main", head: p.branch, commit_message: `Approve ${p.kind} proposal: ${p.title} (by ${p.by ?? "a builder"})` }),
      });
      if (r.status === 409) throw new Error("It conflicts with main now. Use how=build so the agent can merge it.");
      if (!r.ok && r.status !== 204) throw new Error(`GitHub refused the merge (${r.status}).`);
      await gh(`/repos/${REPO}/git/refs/heads/${p.branch.split("/").map(encodeURIComponent).join("/")}`, { method: "DELETE" });
      return { approved: p.id, how, onMain: true };
    },
  },
  {
    name: "reject", title: "Reject a proposal", who: "admin", readOnly: false,
    description: "Admins. Turn a proposal down and delete its branch.",
    inputSchema: obj({ id: s("proposal id") }, ["id"]),
    run: async (_w, a) => {
      needWrite();
      const p = await findProposal(String(a.id));
      const r = await gh(`/repos/${REPO}/git/refs/heads/${p.branch.split("/").map(encodeURIComponent).join("/")}`, { method: "DELETE" });
      if (!r.ok && r.status !== 204) throw new Error(`GitHub refused (${r.status}).`);
      return { rejected: p.id, title: p.title, by: p.by };
    },
  },
  {
    name: "set_access", title: "Switch someone's access", who: "admin", readOnly: false,
    description: "Admins. Switch a person's MCP access off (blocked) or back on, by the email they sign in with.",
    inputSchema: obj({ email: s("their sign-in email"), on: { type: "boolean", description: "true to let them back in" } }, ["email", "on"]),
    run: async (_w, a) => {
      const email = norm(a.email);
      const { data: u } = await supabase.from("users").select("auth_user_id").ilike("email", email).not("auth_user_id", "is", null).limit(1).maybeSingle();
      if (!u?.auth_user_id) throw new Error("Nobody has signed in with that email.");
      const { data } = await supabase.auth.admin.getUserById(u.auth_user_id as string);
      const meta = { ...(data?.user?.app_metadata ?? {}), mcp_blocked: a.on !== true };
      const { error } = await supabase.auth.admin.updateUserById(u.auth_user_id as string, { app_metadata: meta });
      if (error) throw new Error(error.message);
      return { email, access: a.on === true ? "on" : "off" };
    },
  },
];

const allowed = (who: Who, t: Tool) => !t.who || t.who === "any" || (t.who === "builder" ? who.builder : who.admin);

const INSTRUCTIONS =
  "The Vibe Verse: a hub of worlds at myvibeverse.com, open source at github.com/" + REPO + ". " +
  "Call `guide` first. Read with list_worlds, get_world, list_characters, get_cast_and_voices, get_lore, get_episode, read_file, search_code. " +
  "Contribute with propose_idea, propose_scene or submit_changes; everything waits for Jack's approval. Builders can also start_build.";

// ---------------------------------------------------------------------------
// JSON-RPC
// ---------------------------------------------------------------------------

interface Rpc { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: Record<string, unknown> }

async function handle(msg: Rpc, req: Request, who: () => Promise<Who | string>): Promise<unknown | null> {
  const ok = (result: unknown) => ({ jsonrpc: "2.0", id: msg.id ?? null, result });
  const err = (code: number, message: string) => ({ jsonrpc: "2.0", id: msg.id ?? null, error: { code, message } });
  if (msg.id === undefined) return null; // a notification: nothing to say back

  switch (msg.method) {
    case "initialize": {
      const asked = String(msg.params?.protocolVersion ?? "");
      return ok({
        protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[1],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER,
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return ok({});
    case "tools/list": {
      const w = await who();
      const list = typeof w === "string" ? TOOLS.filter((t) => !t.who || t.who === "any") : TOOLS.filter((t) => allowed(w, t));
      return ok({
        tools: list.map((t) => ({
          name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema,
          annotations: { readOnlyHint: !!t.readOnly, destructiveHint: false, openWorldHint: false },
        })),
      });
    }
    case "tools/call": {
      const name = String(msg.params?.name ?? "");
      const tool = TOOLS.find((t) => t.name === name);
      if (!tool) return err(-32602, `Unknown tool ${name}`);
      const w = await who();
      const text = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v, null, 2));
      if (typeof w === "string") return ok({ content: [{ type: "text", text: w }], isError: true });
      if (!allowed(w, tool)) {
        return ok({ content: [{ type: "text", text: tool.who === "admin" ? "That is for admins." : "That is for people on Jack's builders list." }], isError: true });
      }
      try {
        const out = await tool.run(w, (msg.params?.arguments ?? {}) as Args);
        return ok({ content: [{ type: "text", text: text(out) }] });
      } catch (e) {
        return ok({ content: [{ type: "text", text: (e as Error).message }], isError: true });
      }
    }
    case "resources/list":
      return ok({ resources: [] });
    case "prompts/list":
      return ok({ prompts: [] });
    default:
      return err(-32601, `Method not found: ${msg.method}`);
  }
}

// ---------------------------------------------------------------------------
// The /connect page: mint, revoke, status (Supabase session JWT)
// ---------------------------------------------------------------------------

async function connectPage(req: Request, body: Record<string, unknown>): Promise<Response> {
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data } = await supabase.auth.getUser(jwt);
  const user = data?.user;
  if (!user) return json({ ok: false, error: "Sign in first." }, 401);
  const who = await describe(user.id, user.email ?? null);
  const blocked = user.app_metadata?.mcp_blocked === true;
  const allowedIn = !blocked && (ACCESS === "signed-in" || who.builder);
  const action = String(body.action ?? "status");
  const endpoint = `${Deno.env.get("SUPABASE_URL")}/functions/v1/vibe-mcp`;
  if (action === "status") {
    return json({ ok: true, data: { name: who.name, builder: who.builder, admin: who.admin, allowed: allowedIn, blocked, access: ACCESS, endpoint } });
  }
  if (!allowedIn) {
    return json({ ok: false, error: blocked ? "Your MCP access is switched off." : "The Vibe Verse MCP is for builders right now. Ask Jack to add you." }, 403);
  }
  if (action === "mint") {
    const { token, expires } = await mintToken(SIGNING, user.id);
    return json({ ok: true, data: { token, expires, endpoint } });
  }
  if (action === "revoke") {
    const meta = { ...(user.app_metadata ?? {}), mcp_not_before: Date.now() };
    const { error } = await supabase.auth.admin.updateUserById(user.id, { app_metadata: meta });
    if (error) return json({ ok: false, error: error.message }, 500);
    return json({ ok: true, data: { revoked: true } });
  }
  return json({ ok: false, error: `Unknown action ${action}` }, 400);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method === "GET") {
    // No server-to-client stream: everything is request and response.
    return new Response(`Vibe Verse MCP. Add it to Claude Code with a token from ${CONNECT_URL}`, {
      status: 405, headers: { ...cors, allow: "POST", "content-type": "text/plain" },
    });
  }
  if (req.method === "DELETE") return new Response(null, { status: 405, headers: { ...cors, allow: "POST" } });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
  }

  const isRpc = (m: unknown) => !!m && typeof m === "object" && (m as Rpc).jsonrpc === "2.0";
  if (!Array.isArray(body) && !isRpc(body)) return await connectPage(req, (body ?? {}) as Record<string, unknown>);

  let cached: Promise<Who | string> | null = null;
  const who = () => (cached ??= fromToken(req));
  const batch = Array.isArray(body) ? body : [body];
  const replies = [];
  for (const m of batch) {
    if (!isRpc(m)) { replies.push({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid request" } }); continue; }
    const r = await handle(m as Rpc, req, who);
    if (r) replies.push(r);
  }
  if (replies.length === 0) return new Response(null, { status: 202, headers: cors });
  return json(Array.isArray(body) ? replies : replies[0]);
});
