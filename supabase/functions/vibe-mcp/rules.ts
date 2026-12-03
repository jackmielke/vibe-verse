// The decisions the Vibe Verse MCP makes about what a contribution may be.
// Pure functions, no Deno, no network: tested in src/test/vibeMcp.test.ts.
// The byte-moving half lives in index.ts and should stay boring.

/** Same fence as build mode's `verse` scope. */
export const ALLOW = /^(src|public)\//;
export const DENY = /^(src\/integrations\/|src\/build-mode\/|src\/whatsnew\/auto\/|public\/vibeverse\.js$|public\/mcp\/)/;

export const MAX_FILES = 40;
export const MAX_FILE_BYTES = 600_000;
export const MAX_TOTAL_BYTES = 3_000_000;
/** Open proposals one person may have waiting at once. */
export const MAX_OPEN_PER_PERSON = 10;

export type Kind = "idea" | "scene" | "code";
export const KINDS: Kind[] = ["idea", "scene", "code"];

export interface FileIn {
  path: string;
  content: string;
  encoding?: "utf-8" | "base64";
}

/** Why a path may not be written, or null if it may. */
export function pathProblem(path: string): string | null {
  if (typeof path !== "string" || !path) return "empty path";
  if (path.length > 300) return "path too long";
  if (path.startsWith("/") || path.includes("\\")) return "paths are relative to the repo root, with forward slashes";
  if (/(^|\/)\.\.?(\/|$)/.test(path)) return "no . or .. segments";
  if (/[\u0000-\u001f\u007f]/.test(path)) return "control characters in the path";
  if (/(^|\/)\./.test(path)) return "no hidden files";
  if (!ALLOW.test(path)) return "only files under src/ and public/ can be proposed (database, functions, CI and dependencies are outside every fence)";
  if (DENY.test(path)) return "that folder is off limits to contributions (auth, build mode, generated files, the public SDK)";
  return null;
}

export function byteLength(f: FileIn): number {
  if (f.encoding === "base64") return Math.floor((f.content.replace(/=+$/, "").length * 3) / 4);
  return new TextEncoder().encode(f.content).length;
}

/** Every problem with a set of files, or [] if it can go to a branch. */
export function filesProblems(files: unknown): string[] {
  if (!Array.isArray(files) || files.length === 0) return ["send at least one file"];
  if (files.length > MAX_FILES) return [`at most ${MAX_FILES} files per proposal`];
  const out: string[] = [];
  const seen = new Set<string>();
  let total = 0;
  for (const raw of files as FileIn[]) {
    const p = raw?.path;
    const why = pathProblem(p);
    if (why) { out.push(`${p}: ${why}`); continue; }
    if (seen.has(p)) out.push(`${p}: listed twice`);
    seen.add(p);
    if (typeof raw.content !== "string") { out.push(`${p}: content must be a string (send the whole file)`); continue; }
    if (raw.encoding && raw.encoding !== "utf-8" && raw.encoding !== "base64") out.push(`${p}: encoding is utf-8 or base64`);
    if (raw.encoding === "base64" && !/^[A-Za-z0-9+/]*={0,2}$/.test(raw.content)) out.push(`${p}: not valid base64`);
    const n = byteLength(raw);
    if (n > MAX_FILE_BYTES) out.push(`${p}: ${n} bytes, over the ${MAX_FILE_BYTES} limit`);
    total += n;
  }
  if (total > MAX_TOTAL_BYTES) out.push(`${total} bytes in all, over the ${MAX_TOTAL_BYTES} limit`);
  return out;
}

export function slug(s: string, max = 40): string {
  return s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, max) || "untitled";
}

/** contrib/<first 8 of user id>/<kind>-<id>: one person's proposals share a prefix, so counting them is one call. */
export function branchFor(userId: string, kind: Kind, id: string): string {
  return `contrib/${userId.replace(/-/g, "").slice(0, 8)}/${kind}-${id}`;
}

export function personPrefix(userId: string): string {
  return `contrib/${userId.replace(/-/g, "").slice(0, 8)}/`;
}

/** A proposal's id is the last path segment of its branch. */
export function parseBranch(branch: string): { person: string; kind: Kind; id: string } | null {
  const m = /^contrib\/([0-9a-f]{8})\/(idea|scene|code)-([a-z0-9]{6,16})$/.exec(branch);
  return m ? { person: m[1], kind: m[2] as Kind, id: m[3] } : null;
}

export interface Meta {
  kind: Kind;
  title: string;
  by: string;
  byId: string;
}

/** Commit message: a title line, the description, then trailers the review queue reads back. */
export function commitMessage(meta: Meta, description: string): string {
  const title = meta.title.replace(/\s+/g, " ").trim().slice(0, 100);
  return [
    `Proposal (${meta.kind}): ${title}`,
    "",
    description.trim().slice(0, 6000),
    "",
    `Contributor: ${meta.by.replace(/[\r\n]/g, " ").slice(0, 80)}`,
    `Contributor-Id: ${meta.byId}`,
    `Contribution: ${meta.kind}`,
    "Via: Vibe Verse MCP",
  ].join("\n");
}

export function readMessage(message: string): { title: string; by: string | null; byId: string | null; kind: string | null; body: string } {
  const lines = message.split("\n");
  const head = lines[0] ?? "";
  const title = head.replace(/^Proposal \((idea|scene|code)\):\s*/, "");
  const trailer = (k: string) => lines.find((l) => l.startsWith(`${k}: `))?.slice(k.length + 2).trim() ?? null;
  const body = lines.slice(1).filter((l) => !/^(Contributor|Contributor-Id|Contribution|Via): /.test(l)).join("\n").trim();
  return { title, by: trailer("Contributor"), byId: trailer("Contributor-Id"), kind: trailer("Contribution"), body };
}

export const MOODS = ["calm", "excited", "shout", "question", "scared", "sad", "whisper"] as const;

export interface SceneIn {
  title: string;
  logline: string;
  episode?: number | string;
  setting?: string;
  beats?: string[];
  lines?: { who: string; text: string; mood?: string }[];
  newCharacters?: { name: string; description: string; voice?: string }[];
  music?: string;
  notes?: string;
}

/** Tidy a scene proposal into the JSON that lands in contrib/scenes/, or say what is wrong with it. */
export function cleanScene(raw: SceneIn, castIds: Set<string>): { scene?: Record<string, unknown>; problems: string[] } {
  const problems: string[] = [];
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const title = str(raw?.title, 120);
  const logline = str(raw?.logline, 600);
  if (title.length < 3) problems.push("give the scene a title");
  if (logline.length < 10) problems.push("give it a one or two sentence logline");
  const beats = Array.isArray(raw?.beats) ? raw.beats.map((b) => str(b, 400)).filter(Boolean).slice(0, 40) : [];
  const newNames = new Set<string>();
  const newCharacters = Array.isArray(raw?.newCharacters)
    ? raw.newCharacters.slice(0, 12).map((c) => {
      const name = str(c?.name, 60);
      newNames.add(slug(name, 60));
      return { name, description: str(c?.description, 500), voice: str(c?.voice, 200) || null };
    }).filter((c) => c.name)
    : [];
  const lines = Array.isArray(raw?.lines)
    ? raw.lines.slice(0, 200).map((l, i) => {
      const who = str(l?.who, 60);
      const text = str(l?.text, 400);
      const mood = MOODS.includes(l?.mood as typeof MOODS[number]) ? l.mood : "calm";
      const known = castIds.has(who) || newNames.has(slug(who, 60));
      if (!who || !text) problems.push(`line ${i + 1} needs who and text`);
      else if (!known) problems.push(`line ${i + 1}: "${who}" is not in the cast; use a cast id from get_cast_and_voices or add them under newCharacters`);
      if (/—/.test(text)) problems.push(`line ${i + 1}: no em dashes, use commas`);
      return { who, text, mood };
    })
    : [];
  if (beats.length === 0 && lines.length === 0) problems.push("add some beats or some lines");
  if (problems.length) return { problems };
  return {
    problems,
    scene: {
      title, logline,
      episode: raw.episode ?? null,
      setting: str(raw.setting, 200) || null,
      beats, lines, newCharacters,
      music: str(raw.music, 300) || null,
      notes: str(raw.notes, 2000) || null,
    },
  };
}
