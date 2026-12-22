#!/usr/bin/env node
// Build mode's live activity, the plumbing half. The workflow pipes Claude
// Code's `--output-format stream-json` into this script:
//
//   claude -p ... --output-format stream-json --verbose | node scripts/build-mode/activity.mjs
//
// It folds every line into a readable log (activity-core.mjs), keeps the
// final `result` message where the workflow used to keep `--output-format
// json` (RESULT_FILE), and every few seconds force-pushes the log to an
// orphan branch, `build-chat/<first 8 of the build id>`, with git plumbing so
// the checkout the agent is working in is never touched. When the stream
// ends it adds the session transcript (chat.jsonl), which is what a
// follow-up build resumes. The vibe-build function reads both back through
// the GitHub API; the runner still holds no Supabase key.
//
// If the agent wrote a multiple-choice question (QUESTION_FILE) instead of
// building, it goes on the branch too, as question.json, and into the log.
//
// Env: BUILD_ID, RESULT_FILE, ACTIVITY_FILE (a copy on disk), SESSION_DIR
// (where Claude Code keeps this checkout's transcripts), SCRUB_1, SCRUB_2
// (secret values to hide), PUSH_EVERY_MS (default 10000), NO_PUSH=1 to test.
import { execFile } from "node:child_process";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { promisify } from "node:util";
import { cleanQuestion, emptyLog, feed, scrub } from "./activity-core.mjs";

const run = promisify(execFile);
const env = process.env;
const BUILD_ID = env.BUILD_ID ?? "local";
const BRANCH = `build-chat/${BUILD_ID.slice(0, 8)}`;
const ROOT = process.cwd();
const secrets = [env.SCRUB_1, env.SCRUB_2].filter(Boolean);
const every = Number(env.PUSH_EVERY_MS) || 10_000;

const log = emptyLog();
let dirty = true;
let pushing = null;
let result = null;

/** Write blobs, a tree and a commit, and force the branch to it. */
async function git(args, input) {
  const p = run("git", args, {
    cwd: ROOT,
    maxBuffer: 64 * 1024 * 1024,
    env: {
      ...env,
      GIT_AUTHOR_NAME: "Vibe Build Mode", GIT_AUTHOR_EMAIL: "build-mode@users.noreply.github.com",
      GIT_COMMITTER_NAME: "Vibe Build Mode", GIT_COMMITTER_EMAIL: "build-mode@users.noreply.github.com",
    },
  });
  if (input !== undefined) p.child.stdin.end(input);
  return (await p).stdout.trim();
}

async function pushNow(files) {
  if (env.NO_PUSH === "1") return;
  const lines = [];
  for (const [name, content] of Object.entries(files)) {
    lines.push(`100644 blob ${await git(["hash-object", "-w", "--stdin"], content)}\t${name}`);
  }
  const tree = await git(["mktree"], `${lines.join("\n")}\n`);
  const commit = await git(["commit-tree", tree, "-m", `build ${BUILD_ID} activity`]);
  await git(["push", "-q", "-f", "origin", `${commit}:refs/heads/${BRANCH}`]);
}

function snapshot() {
  const text = JSON.stringify(log);
  if (env.ACTIVITY_FILE) writeFileSync(env.ACTIVITY_FILE, text);
  return text;
}

async function flush(extra = {}) {
  if (pushing) await pushing.catch(() => {});
  if (!dirty && Object.keys(extra).length === 0) return;
  dirty = false;
  pushing = pushNow({ "activity.json": snapshot(), ...extra }).catch((e) => {
    console.error(`::warning::Could not push the live activity: ${String(e.message ?? e).slice(0, 200)}`);
  });
  await pushing;
}

/** The newest transcript in this checkout's session folder, scrubbed. */
function transcript() {
  const dir = env.SESSION_DIR;
  if (!dir) return null;
  try {
    const newest = readdirSync(dir)
      .filter((f) => f.endsWith(".jsonl"))
      .map((f) => ({ f, t: statSync(join(dir, f)).mtimeMs }))
      .sort((a, b) => b.t - a.t)[0];
    return newest ? scrub(readFileSync(join(dir, newest.f), "utf8"), secrets) : null;
  } catch {
    return null;
  }
}

const timer = setInterval(() => void flush(), every);
const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of lines) {
  if (!line.trim()) continue;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    continue;
  }
  if (msg.type === "result") result = msg;
  if (feed(log, msg, { root: ROOT, secrets })) dirty = true;
}
clearInterval(timer);

if (env.RESULT_FILE) writeFileSync(env.RESULT_FILE, JSON.stringify(result ?? { is_error: true, result: "" }));
if (!log.done) {
  log.done = true;
  dirty = true;
}
let question = null;
if (env.QUESTION_FILE) {
  try {
    question = cleanQuestion(readFileSync(env.QUESTION_FILE, "utf8"), secrets);
  } catch {
    question = null;
  }
}
if (question) {
  log.question = question;
  log.events.push({ t: Date.now(), k: "ask", s: question.question });
  dirty = true;
}
const chat = transcript();
await flush({ ...(chat ? { "chat.jsonl": chat } : {}), ...(question ? { "question.json": JSON.stringify(question) } : {}) });
console.log(`Activity: ${log.events.length} lines${chat ? `, transcript ${Math.round(chat.length / 1024)} KB` : ""}, on ${BRANCH}`);
