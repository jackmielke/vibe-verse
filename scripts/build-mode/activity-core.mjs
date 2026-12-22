// Build mode's live activity, the pure half (Jack, Dec 22 2026: "replicate
// all the features Claude Code has in terms of the interface").
//
// The workflow runs Claude Code with `--output-format stream-json`; every
// line it prints goes through `feed` here, which keeps a short, readable log
// of what the agent is doing ("Reading src/city/circus/index.ts", "Running
// npm run typecheck"), what it says between steps, and its to-do list. The
// workflow pushes that log to the build's `build-chat/<id8>` branch every few
// seconds and the panel draws it. Nothing here touches the network or a
// database; scripts/build-mode/activity.mjs does the plumbing.

/** How many lines the log keeps; the newest win. */
export const MAX_EVENTS = 300;
const MAX_TEXT = 600;

/** A fresh, empty log. */
export function emptyLog(now = Date.now()) {
  return { v: 1, started: now, updated: now, done: false, plan: [], events: [], cost: null, turns: null };
}

/**
 * Hide secrets in anything that leaves the runner. `secrets` are the literal
 * values (API key, OAuth token); a value under 8 characters is ignored so a
 * stray empty or short variable cannot blank out ordinary words.
 */
export function scrub(text, secrets = []) {
  let out = String(text ?? "");
  for (const s of secrets) {
    if (typeof s === "string" && s.length >= 8) out = out.split(s).join("***");
  }
  return out.replace(/sk-ant-[A-Za-z0-9_-]{10,}/g, "***");
}

const clip = (s, n = MAX_TEXT) => {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

/** A path the way a person reads it: relative to the repo, no temp dirs. */
export function shortPath(p, root = "") {
  let s = String(p ?? "");
  if (root && s.startsWith(root)) s = s.slice(root.length).replace(/^\/+/, "");
  s = s.replace(/^.*\/_temp\/photos\//, "photo ");
  return s || ".";
}

/** One tool call, in plain words. Unknown tools fall back to their name. */
export function describeTool(name, input = {}, root = "") {
  const i = input && typeof input === "object" ? input : {};
  const path = shortPath(i.file_path ?? i.path ?? i.notebook_path ?? "", root);
  switch (name) {
    case "Read":
      return /^photo /.test(path) ? `Looking at the ${path}` : `Reading ${path}`;
    case "Edit":
    case "MultiEdit":
    case "NotebookEdit":
      return `Editing ${path}`;
    case "Write":
      return `Writing ${path}`;
    case "Grep":
      return `Searching for “${clip(i.pattern, 80)}”${i.path ? ` in ${shortPath(i.path, root)}` : ""}`;
    case "Glob":
      return `Looking for ${clip(i.pattern, 80)}`;
    case "LS":
      return `Looking in ${path}`;
    case "Bash": {
      const cmd = clip(i.command, 160);
      if (/npm run typecheck|tsc\b/.test(cmd)) return "Typechecking";
      if (/npm run build|vite build/.test(cmd)) return "Building the site";
      if (/vitest|npm (run )?test/.test(cmd)) return "Running the tests";
      return `Running ${cmd}`;
    }
    case "Task":
    case "Agent":
      return `Asking a helper: ${clip(i.description ?? i.prompt, 120)}`;
    case "WebFetch":
      return `Reading ${clip(i.url, 120)}`;
    case "WebSearch":
      return `Searching the web for “${clip(i.query, 100)}”`;
    case "TodoWrite":
    case "TaskCreate":
    case "TaskUpdate":
      return "Updating the plan";
    default:
      return clip(name, 60);
  }
}

const PLAN_STATUS = new Set(["pending", "in_progress", "completed"]);
const planStatus = (s) => (PLAN_STATUS.has(s) ? s : s === "done" ? "completed" : "pending");

/** The to-do list, from TodoWrite (the whole list) or TaskCreate/TaskUpdate (one item). */
function updatePlan(log, name, input) {
  const i = input && typeof input === "object" ? input : {};
  if (name === "TodoWrite" && Array.isArray(i.todos)) {
    log.plan = i.todos.slice(0, 30).map((t, n) => ({
      id: String(t.id ?? n + 1),
      text: clip(t.content ?? t.activeForm ?? "", 160),
      status: planStatus(t.status),
    }));
    return true;
  }
  if (name === "TaskCreate") {
    const text = clip(i.subject ?? i.title ?? i.content ?? i.description ?? "", 160);
    if (!text) return false;
    log.plan.push({ id: String(log.plan.length + 1), text, status: planStatus(i.status) });
    log.plan = log.plan.slice(-30);
    return true;
  }
  if (name === "TaskUpdate") {
    const id = String(i.taskId ?? i.id ?? "");
    const item = log.plan.find((t) => t.id === id);
    if (!item) return false;
    if (i.status) item.status = planStatus(i.status);
    if (i.subject) item.text = clip(i.subject, 160);
    return true;
  }
  return false;
}

function push(log, k, s, now) {
  if (!s) return;
  const last = log.events[log.events.length - 1];
  // A burst of the same step (three Reads of one file) reads as one line.
  if (last && last.k === k && last.s === s) return;
  log.events.push({ t: now, k, s });
  if (log.events.length > MAX_EVENTS) log.events.splice(0, log.events.length - MAX_EVENTS);
}

/**
 * Fold one stream-json message into the log. Returns true when something a
 * person would see changed. `opts.root` is the checkout path to strip from
 * file paths, `opts.secrets` the values `scrub` hides.
 */
export function feed(log, msg, opts = {}, now = Date.now()) {
  if (!msg || typeof msg !== "object") return false;
  const root = opts.root ?? "";
  const secrets = opts.secrets ?? [];
  const before = JSON.stringify([log.events.length, log.events[log.events.length - 1], log.plan, log.done]);

  if (msg.type === "assistant" && Array.isArray(msg.message?.content)) {
    // Text from a helper (a subagent) is noise in the main log.
    if (msg.parent_tool_use_id) return false;
    for (const block of msg.message.content) {
      if (block?.type === "text") push(log, "say", scrub(clip(block.text), secrets), now);
      else if (block?.type === "tool_use") {
        updatePlan(log, block.name, block.input);
        push(log, "tool", scrub(describeTool(block.name, block.input, root), secrets), now);
      }
    }
  } else if (msg.type === "result") {
    log.done = true;
    if (typeof msg.total_cost_usd === "number") log.cost = Math.round(msg.total_cost_usd * 100) / 100;
    if (typeof msg.num_turns === "number") log.turns = msg.num_turns;
    if (msg.is_error || (msg.subtype && msg.subtype !== "success")) {
      push(log, "note", msg.subtype === "error_max_budget_usd" ? "Stopped at this build's spending limit."
        : msg.subtype === "error_max_turns" ? "Stopped at this build's step limit." : "The agent stopped with an error.", now);
    }
  }
  const after = JSON.stringify([log.events.length, log.events[log.events.length - 1], log.plan, log.done]);
  if (before === after) return false;
  log.updated = now;
  return true;
}

/**
 * The agent's multiple-choice question (it writes question.json and stops),
 * cleaned: a question, two to four options with a short label and a line of
 * detail, and the index it recommends. Anything else is null.
 */
export function cleanQuestion(raw, secrets = []) {
  let q = raw;
  if (typeof q === "string") {
    try {
      q = JSON.parse(q);
    } catch {
      return null;
    }
  }
  if (!q || typeof q !== "object") return null;
  const question = scrub(clip(q.question, 300), secrets);
  const options = (Array.isArray(q.options) ? q.options : [])
    .map((o) => (typeof o === "string" ? { label: o } : o))
    .filter((o) => o && typeof o === "object" && String(o.label ?? "").trim())
    .slice(0, 4)
    .map((o) => ({ label: scrub(clip(o.label, 60), secrets), detail: scrub(clip(o.detail ?? "", 240), secrets) }));
  if (!question || options.length < 2) return null;
  const r = Number(q.recommended);
  return { question, options, recommended: Number.isInteger(r) && r >= 0 && r < options.length ? r : 0 };
}
