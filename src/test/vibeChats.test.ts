import { describe, expect, it } from "vitest";
import type { Build } from "@/build-mode/api";
import { MAX_PROMPT, foldThreads, followUpPrompt, parsePrompt, whereOf } from "@/vibechats/threads";

let n = 0;
function build(prompt: string, extra: Partial<Build> = {}): Build {
  n++;
  const t = new Date(Date.UTC(2026, 10, 29, 10, n)).toISOString();
  return {
    id: `${String(n).padStart(8, "a")}-0000-0000-0000-000000000000`,
    scope: "verse", prompt, route: "/city (Vibe City; code: src/city)", ship: true, mode: "fast",
    status: "shipped", branch: "b", run_id: null, run_url: null, summary: "Did it.", head_sha: null,
    requester_name: null, created_at: t, updated_at: t, ...extra,
  };
}

describe("vibey chats", () => {
  it("threads follow-ups, undos and retries under their first message", () => {
    const first = build("Add boats to the bay");
    const [t0] = foldThreads([first]);
    const reply = build(followUpPrompt("Make them faster", t0));
    const undo = build(`Undo: ${reply.prompt}`);
    const other = build("Paint the tower red");
    const threads = foldThreads([other, undo, reply, first]);
    expect(threads).toHaveLength(2);
    const chat = threads.find((t) => t.key === t0.key)!;
    expect(chat.builds.map((b) => parsePrompt(b.prompt).message)).toEqual([
      "Add boats to the bay",
      "Make them faster",
      "Undo: Make them faster",
    ]);
    expect(chat.where).toBe("Vibe City");
    expect(whereOf(null)).toBe("the Vibe Verse");
  });

  it("keeps a long chat under the function's limit and still parses", () => {
    let builds = [build("x".repeat(1500), { summary: "y".repeat(900) })];
    for (let i = 0; i < 30; i++) {
      const [t] = foldThreads(builds);
      builds = [...builds, build(followUpPrompt(`step ${i} ` + "z".repeat(1700), t), { summary: "s".repeat(900) })];
    }
    const [t] = foldThreads(builds);
    expect(t.builds).toHaveLength(31);
    const p = followUpPrompt("one more", t);
    expect(p.length).toBeLessThanOrEqual(MAX_PROMPT);
    expect(parsePrompt(p)).toEqual({ message: "one more", thread: t.key });
  });
});
