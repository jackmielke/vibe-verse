// Ask Vibey's follow-ups, live activity and questions (Jack, Dec 22 2026).
import { describe, expect, it } from "vitest";

import type { Build } from "@/build-mode/api";
import { foldThreads } from "@/vibechats/threads";
import { cleanQuestion, describeTool, emptyLog, feed, MAX_EVENTS, scrub } from "../../scripts/build-mode/activity-core.mjs";
import { cleanClarify } from "../../supabase/functions/vibe-build/clarify";

const ROOT = "/home/runner/work/vibe-verse/vibe-verse";
const say = (text: string) => ({ type: "assistant", message: { content: [{ type: "text", text }] } });
const tool = (name: string, input: Record<string, unknown>) => ({
  type: "assistant",
  message: { content: [{ type: "tool_use", id: "t", name, input }] },
});

describe("live activity", () => {
  it("turns the agent's stream into steps a person can read", () => {
    const log = emptyLog(0);
    feed(log, { type: "system", subtype: "init" }, { root: ROOT }, 1);
    feed(log, say("Let me find the circus."), { root: ROOT }, 2);
    feed(log, tool("Read", { file_path: `${ROOT}/src/city/circus/index.ts` }), { root: ROOT }, 3);
    feed(log, tool("Grep", { pattern: "balloon", path: `${ROOT}/src/city` }), { root: ROOT }, 4);
    feed(log, tool("Edit", { file_path: `${ROOT}/src/city/circus/layout.ts` }), { root: ROOT }, 5);
    feed(log, tool("Bash", { command: "npm run typecheck 2>&1 | tail" }), { root: ROOT }, 6);
    feed(log, { type: "result", subtype: "success", total_cost_usd: 0.4249, num_turns: 9 }, { root: ROOT }, 7);
    expect(log.events.map((e: { s: string }) => e.s)).toEqual([
      "Let me find the circus.",
      "Reading src/city/circus/index.ts",
      "Searching for “balloon” in src/city",
      "Editing src/city/circus/layout.ts",
      "Typechecking",
    ]);
    expect(log.done).toBe(true);
    expect(log.cost).toBe(0.42);
    expect(log.turns).toBe(9);
  });

  it("keeps the to-do list from TodoWrite and from TaskCreate/TaskUpdate", () => {
    const log = emptyLog(0);
    feed(log, tool("TodoWrite", { todos: [{ content: "Find it", status: "completed" }, { content: "Fix it", status: "in_progress" }] }));
    expect(log.plan.map((p: { text: string; status: string }) => `${p.status}:${p.text}`)).toEqual(["completed:Find it", "in_progress:Fix it"]);
    const tasks = emptyLog(0);
    feed(tasks, tool("TaskCreate", { subject: "Add the slide" }));
    feed(tasks, tool("TaskCreate", { subject: "Typecheck" }));
    feed(tasks, tool("TaskUpdate", { taskId: "1", status: "completed" }));
    expect(tasks.plan.map((p: { status: string }) => p.status)).toEqual(["completed", "pending"]);
  });

  it("never lets a secret out, and stays short", () => {
    const log = emptyLog(0);
    feed(log, tool("Bash", { command: "echo abcdefgh-secret-1234 sk-ant-oat01-ABCDEFGHIJKLMNOP" }), { secrets: ["abcdefgh-secret-1234", "short"] });
    expect(log.events[0].s).not.toContain("abcdefgh-secret-1234");
    expect(log.events[0].s).not.toContain("sk-ant-oat01");
    expect(scrub("short words", ["short"])).toBe("short words");
    for (let i = 0; i < MAX_EVENTS + 50; i++) feed(log, say(`line ${i}`));
    expect(log.events.length).toBe(MAX_EVENTS);
    expect(log.events[log.events.length - 1].s).toBe(`line ${MAX_EVENTS + 49}`);
  });

  it("folds repeats and ignores a helper's chatter", () => {
    const log = emptyLog(0);
    feed(log, tool("Read", { file_path: `${ROOT}/a.ts` }), { root: ROOT });
    feed(log, tool("Read", { file_path: `${ROOT}/a.ts` }), { root: ROOT });
    expect(feed(log, { ...say("inside a subagent"), parent_tool_use_id: "x" })).toBe(false);
    expect(log.events).toHaveLength(1);
    expect(describeTool("Read", { file_path: "/home/runner/work/_temp/photos/screen.jpg" })).toBe("Looking at the photo screen.jpg");
  });

  it("says why an agent stopped early", () => {
    const log = emptyLog(0);
    feed(log, { type: "result", subtype: "error_max_budget_usd", is_error: true });
    expect(log.events[0]).toMatchObject({ k: "note", s: "Stopped at this build's spending limit." });
  });
});

describe("questions", () => {
  it("cleans the builder's question.json", () => {
    expect(cleanQuestion('{"question":"Where?","options":[{"label":"Plaza","detail":"Middle"},"Pier",{"label":""}],"recommended":7}')).toEqual({
      question: "Where?",
      options: [{ label: "Plaza", detail: "Middle" }, { label: "Pier", detail: "" }],
      recommended: 0,
    });
    expect(cleanQuestion('{"question":"Where?","options":["only one"]}')).toBeNull();
    expect(cleanQuestion("not json")).toBeNull();
  });

  it("cleans Vibey's clarify options", () => {
    expect(cleanClarify(["A", { label: "B", detail: "the — second" }, "C", "D", "E"], 1)).toEqual({
      options: [{ label: "A", detail: "" }, { label: "B", detail: "the, second" }, { label: "C", detail: "" }, { label: "D", detail: "" }],
      recommended: 1,
    });
    expect(cleanClarify(["A"], 0)).toBeNull();
    expect(cleanClarify("nope", 0)).toBeNull();
  });
});

describe("threads by parent", () => {
  let n = 0;
  const build = (prompt: string, extra: Partial<Build> = {}): Build => {
    n++;
    const t = new Date(Date.UTC(2026, 11, 22, 10, n)).toISOString();
    return {
      id: `${String(n).padStart(8, "b")}-0000-0000-0000-000000000000`,
      scope: "verse", prompt, route: "/city (Vibe City; code: src/city)", ship: true, mode: "fast",
      status: "shipped", branch: "b", run_id: null, run_url: null, summary: null, head_sha: null,
      requester_name: null, created_at: t, updated_at: t, ...extra,
    };
  };

  it("a reply joins the chat of the build it answers, however deep", () => {
    const first = build("Add a slide");
    const q = build("Make it bigger", { parent_id: first.id, status: "question" });
    const answer = build("The plaza", { parent_id: q.id });
    const other = build("Paint the tower");
    const threads = foldThreads([answer, other, q, first]);
    expect(threads).toHaveLength(2);
    expect(threads.find((t) => t.builds.length === 3)!.builds.map((b) => b.prompt)).toEqual(["Add a slide", "Make it bigger", "The plaza"]);
  });
});
