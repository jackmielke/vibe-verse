// What Vibey knows about the Vibe Verse when somebody asks it a question.
//
// The router used to answer "where is the Life Star's big red button?" from
// nothing but the model's imagination, and imagined The Grove (Jack, Dec 23
// 2026: "I want it to answer well, like if I asked you"). So every ask now
// carries a few pages of real notes, picked for the question:
//
//   - the repository's CLAUDE.md, which documents every world, island and
//     game in more detail than anything else (where things are, how they
//     work, what the keys do), split into one chunk per bullet under its
//     section heading;
//   - public/mcp/catalog.json, the registry's view of every world plus the
//     newest What's New entries and the story's lore.
//
// Both are fetched from main and cached, so a ship is known within minutes
// and nothing here needs a table. This half is pure (tested in
// src/test/vibeyKnowledge.test.ts); the fetching lives in index.ts.
//
// Picking is plain keyword scoring, not embeddings: the notes are small (about
// 150 KB), the words players use ("big red button", "Life Star", "pyramid")
// are the words the notes use, and it costs nothing per question.

export interface Chunk {
  /** Where it came from, for the model: "Life Star", "What's New 2026-12-22". */
  title: string;
  text: string;
  /** Section heading words and the world's names count for more. */
  head: string;
  /** Stable order inside a section, so neighbours can come along. */
  section: string;
  kind: "notes" | "world" | "news" | "lore";
  date?: string;
  /** For What's New: the world it belongs to and its route. */
  world?: string;
  route?: string;
}

interface Catalog {
  worlds?: Array<{ key?: string; route?: string; aliases?: string[]; name?: string; blurb?: string; status?: string; kind?: string }>;
  whatsNew?: Array<{ date?: string; title?: string; body?: string; route?: string; world?: string }>;
  lore?: Record<string, unknown>;
}

// Sections of CLAUDE.md that are about working on the repository, not about
// the game. A player never needs them, and they would crowd out real answers.
const DEV_ONLY = /^(working here|dependencies|models|playing together|adding a world|getting in|somebody else's game|the vibe verse mcp|the studio|glitch guard|the terraces|the weather is the real weather)/i;

const STOP = new Set(
  ("a an and are as at be but by can could did do does for from get got has have how i if in into is it its " +
    "me my of on or so that the their them then there these they this to up was we what when where which " +
    "who why will with you your about just like any some all one out more than very please tell know vibey " +
    "game games thing things here now really much way go get").split(" "),
);

export function words(s: string): string[] {
  return (s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").match(/[a-z0-9]+/g) ?? [])
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map(stem);
}

/** Crude plurals and endings, so "buttons" finds "button" and "riding" "ride". */
function stem(w: string): string {
  if (w.length > 4 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 5 && w.endsWith("ing")) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith("es") && /(sh|ch|x|ss)es$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

/** CLAUDE.md as chunks: one per bullet (or paragraph), under its `##` heading. */
export function notesChunks(md: string): Chunk[] {
  const out: Chunk[] = [];
  const sections = md.split(/^## /m).slice(1);
  for (const sec of sections) {
    const nl = sec.indexOf("\n");
    const heading = sec.slice(0, nl).trim();
    if (DEV_ONLY.test(heading)) continue;
    const body = sec.slice(nl + 1);
    // Top-level bullets and blank-line paragraphs; a nested bullet stays with
    // its parent.
    const parts = body.split(/\n(?=- )|\n\s*\n/).map((p) => p.trim()).filter((p) => p.length > 30);
    parts.forEach((p, i) => {
      out.push({
        title: heading,
        text: p.replace(/\s+\n\s*/g, " ").replace(/\s{2,}/g, " "),
        head: heading,
        section: `${heading}#${String(i).padStart(3, "0")}`,
        kind: "notes",
      });
    });
  }
  return out;
}

export function catalogChunks(c: Catalog): Chunk[] {
  const out: Chunk[] = [];
  for (const w of c.worlds ?? []) {
    if (!w.name || !w.route) continue;
    out.push({
      title: `${w.name} (${w.route})`,
      text: `${w.name}, at ${w.route}${w.aliases?.length ? ` (also ${w.aliases.join(", ")})` : ""}: ${w.blurb ?? ""}${w.status ? ` Status: ${w.status}.` : ""}`,
      head: `${w.name} ${w.key ?? ""} ${w.route}`,
      section: `world:${w.key}`,
      kind: "world",
      route: w.route,
      world: w.name,
    });
  }
  for (const n of c.whatsNew ?? []) {
    if (!n.title) continue;
    out.push({
      title: `What's New ${n.date ?? ""}`.trim(),
      text: `${n.date ?? ""}${n.world ? ` [${n.world}]` : ""} ${n.title}: ${n.body ?? ""}${n.route ? ` (go: ${n.route})` : ""}`,
      head: `${n.title} ${n.world ?? ""}`,
      section: `news:${n.date}:${n.title}`,
      kind: "news",
      date: n.date,
      world: n.world,
      route: n.route,
    });
  }
  if (c.lore) {
    out.push({
      title: "The story (Vibe Life)",
      text: Object.entries(c.lore).map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`).join(" "),
      head: "story lore vibe life grand inspector bureau vibey",
      section: "lore",
      kind: "lore",
    });
  }
  return out;
}

/** A question about what changed lately, which wants the newest news first. */
export const asksWhatsNew = (q: string) =>
  /\b(new|newest|latest|recent(ly)?|update[sd]?|changed?|changes|added|shipped|lately|today|yesterday|this week)\b/i.test(q);

/** The world the player is on, from the route line ("/city?x (Vibe City; code: ...) | at: ..."). */
export function worldOf(here: string, chunks: Chunk[]): Chunk | null {
  const path = (here.match(/^\s*(\/[^\s?(|#]*)/)?.[1] ?? "").toLowerCase();
  if (!path || path === "/") return null;
  return chunks.find((c) => c.kind === "world" && c.route?.toLowerCase() === path) ?? null;
}

/**
 * The notes for one question, best first, until `budget` characters.
 * `here` is the route line the panel sends; its world and spot count too, a
 * little less than the question itself.
 */
export function pick(chunks: Chunk[], question: string, here = "", budget = 14000): Chunk[] {
  const q = words(question);
  const spot = here.split("| on screen:")[0];
  const hereWords = words(spot.replace(/code:[^;)|]*/g, ""));
  const world = worldOf(here, chunks);

  // Rarer words matter more (a crude idf over the chunks themselves).
  const df = new Map<string, number>();
  const bag = chunks.map((c) => {
    const body = new Set(words(c.text));
    const head = new Set(words(c.head));
    for (const w of new Set([...body, ...head])) df.set(w, (df.get(w) ?? 0) + 1);
    return { body, head };
  });
  const idf = (w: string) => Math.log(1 + chunks.length / (1 + (df.get(w) ?? 0)));

  // Pairs of question words next to each other ("red button", "life star")
  // are worth a lot when the chunk has them side by side too.
  const qPairs: string[] = [];
  for (let i = 0; i + 1 < q.length; i++) qPairs.push(`${q[i]} ${q[i + 1]}`);

  const news = asksWhatsNew(question);
  const scored = chunks.map((c, i) => {
    const { body, head } = bag[i];
    let s = 0;
    for (const w of new Set(q)) {
      if (head.has(w)) s += 2.5 * idf(w);
      if (body.has(w)) s += idf(w);
    }
    if (qPairs.length) {
      const flat = ` ${words(c.text).join(" ")} `;
      for (const p of qPairs) if (flat.includes(` ${p} `)) s += 3;
    }
    // "What can I do here?" has nothing to go on but where they are.
    const lean = q.length < 2 ? 4 : 1;
    for (const w of new Set(hereWords)) {
      if (head.has(w)) s += 0.6 * lean * idf(w);
      else if (body.has(w)) s += 0.25 * lean * idf(w);
    }
    if (world && (c.world === world.world || c.head.toLowerCase().includes((world.world ?? "~").toLowerCase()))) s += 2;
    if (news && c.kind === "news") {
      // Newest first, and this world's news before the rest.
      const age = Math.max(0, (Date.now() - Date.parse(c.date ?? "2000-01-01")) / 86400_000);
      s += 8 / (1 + age / 3) + (world && c.world === world.world ? 6 : 0);
    }
    return { c, s };
  }).filter((x) => x.s > 0.5);
  scored.sort((a, b) => b.s - a.s);

  const out: Chunk[] = [];
  const seen = new Set<string>();
  let used = 0;
  const take = (c: Chunk) => {
    if (seen.has(c.section) || used + c.text.length > budget) return;
    seen.add(c.section);
    out.push(c);
    used += c.text.length;
  };
  if (world) take(world);
  for (const { c } of scored) {
    if (used >= budget) break;
    // The paragraph that opens a section usually says where the place is,
    // which is the half of most answers a matching bullet leaves out.
    if (c.kind === "notes") {
      const lead = chunks.find((x) => x.kind === "notes" && x.head === c.head);
      if (lead) take(lead);
    }
    take(c);
  }
  return out;
}

/** The picked notes as one block of text for the model. */
export const notesText = (cs: Chunk[]) => cs.map((c) => `[${c.title}] ${c.text}`).join("\n\n");

/** A link Vibey offers must be a path into the site that the notes actually name. */
export function cleanGo(go: unknown, notes: string): string | undefined {
  if (typeof go !== "string") return undefined;
  const g = go.trim();
  if (!/^\/[a-z0-9\-/]*(\?[a-z0-9=&_\-]*)?$/i.test(g) || g.startsWith("//") || g.length > 80) return undefined;
  const [path, query = ""] = g.split("?");
  const spawn = query.match(/(?:^|&)spawn=([a-z0-9\-]+)/i)?.[1];
  if (spawn) return path === "/city" && new RegExp(`spawn=[a-z0-9|\\-]*\\b${spawn}\\b`, "i").test(notes) ? g : undefined;
  return notes.includes(path) ? g : undefined;
}
