/**
 * Vibey chats: Ask Vibey's builds, folded into threads.
 *
 * Nothing new is stored anywhere. A follow-up is an ordinary build whose
 * prompt carries the chat it belongs to and a short recap of what came
 * before, so the agent reads the whole conversation and every device sees
 * the same threads from the same `vibe_builds` rows:
 *
 *   Make the boats faster too.
 *
 *   (Follow-up in chat #1a2b3c4d. Earlier in this chat, oldest first:
 *   1. "Add boats to the bay" -> Live on main. Added three sailboats...)
 *
 * A build with no marker starts its own chat, which is what every prompt
 * typed into the Ask Vibey panel does. Retries and undos copy the prompt, so
 * they stay in the chat they came from.
 *
 * Since Dec 22 2026 a follow-up is a real reply instead: the build row keeps
 * `parent_id` and the workflow resumes the earlier build's Claude Code
 * conversation, so the prompt is just the new words. The marker is still
 * read, so chats from before then fold the same way.
 */
import type { Build, BuildStatus } from "@/build-mode/api";

export const MAX_PROMPT = 4000;
/** Room kept for the person's own words; the recap gets the rest. */
export const MAX_MESSAGE = 1800;

const MARKER = /\n\n\(Follow-up in chat #([0-9a-z]{8})\. Earlier in this chat, oldest first:\n[\s\S]*\)\s*$/i;

export const STATUS_WORDS: Record<BuildStatus, string> = {
  queued: "Queued",
  running: "Building",
  shipped: "Live on main",
  ready: "Waiting to ship",
  failed: "Failed",
  nochange: "No change",
  discarded: "Thrown away",
  question: "Has a question",
};

export interface Thread {
  /** The first eight characters of the chat's first build. */
  key: string;
  /** Oldest first. */
  builds: Build[];
  title: string;
  /** Where it happened, as the world's name. */
  where: string;
  /** Route of the newest build, as stored, so a follow-up lands there too. */
  route: string | null;
  updated: string;
  latest: Build;
}

export const threadKeyOf = (id: string) => id.replace(/-/g, "").slice(0, 8).toLowerCase();

/** The person's own words, without the recap, and the chat it continues. */
export function parsePrompt(prompt: string): { message: string; thread: string | null } {
  let text = prompt;
  let undo = false;
  if (text.startsWith("Undo: ")) {
    undo = true;
    text = text.slice(6);
  }
  const m = MARKER.exec(text);
  const message = m ? text.slice(0, m.index) : text;
  return { message: undo ? `Undo: ${message}` : message, thread: m ? m[1].toLowerCase() : null };
}

/** "/city (Vibe City; code: ...)" -> "Vibe City". */
export function whereOf(route: string | null): string {
  if (!route) return "the Vibe Verse";
  const m = /\(([^;)]+)/.exec(route);
  if (m) return m[1].trim();
  return route.split(" ")[0] || "the Vibe Verse";
}

/** The path a build was asked from, for a "go there" link. */
export function pathOf(route: string | null): string | null {
  const p = route?.split(" ")[0];
  return p && p.startsWith("/") ? p : null;
}

/** Newest chat first; builds inside a chat oldest first. */
export function foldThreads(builds: Build[]): Thread[] {
  const sorted = [...builds].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  const map = new Map<string, Build[]>();
  const keyOf = new Map<string, string>();
  for (const b of sorted) {
    const { thread } = parsePrompt(b.prompt);
    const key = (b.parent_id ? keyOf.get(b.parent_id) : undefined) ?? thread ?? threadKeyOf(b.id);
    keyOf.set(b.id, key);
    const list = map.get(key);
    if (list) list.push(b);
    else map.set(key, [b]);
  }
  const threads: Thread[] = [];
  for (const [key, list] of map) {
    const latest = list[list.length - 1];
    const first = parsePrompt(list[0].prompt).message;
    const updated = list.reduce((t, b) => (Date.parse(b.updated_at) > Date.parse(t) ? b.updated_at : t), latest.updated_at);
    threads.push({
      key,
      builds: list,
      title: first.length > 80 ? `${first.slice(0, 77)}...` : first,
      where: whereOf(latest.route),
      route: latest.route,
      updated,
      latest,
    });
  }
  return threads.sort((a, b) => Date.parse(b.latest.created_at) - Date.parse(a.latest.created_at));
}

/**
 * A follow-up's whole prompt: the new words, then as much of the chat so far
 * as fits under the function's 4,000 characters, dropping the oldest turns
 * first and never the newest.
 */
export function followUpPrompt(message: string, thread: Thread): string {
  const words = message.trim().slice(0, MAX_MESSAGE);
  const head = `${words}\n\n(Follow-up in chat #${thread.key}. Earlier in this chat, oldest first:\n`;
  const tail = ")";
  const lines = thread.builds.map((b, i) => {
    const said = parsePrompt(b.prompt).message.replace(/\s+/g, " ").slice(0, 400);
    const result = (b.summary ?? "").replace(/\s+/g, " ").slice(0, 300);
    return `${i + 1}. "${said}" -> ${STATUS_WORDS[b.status] ?? b.status}.${result ? ` ${result}` : ""}`;
  });
  let budget = MAX_PROMPT - head.length - tail.length - 30;
  const kept: string[] = [];
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].length > budget - 1 ? lines[i].slice(0, Math.max(0, budget - 4)) + "..." : lines[i];
    if (budget - line.length - 1 < 0 || line.length < 10) break;
    kept.unshift(line);
    budget -= line.length + 1;
  }
  if (kept.length < lines.length) kept.unshift("(older turns left out)");
  return (head + kept.join("\n") + tail).slice(0, MAX_PROMPT);
}
