import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { catalogChunks, cleanGo, notesChunks, notesText, pick } from "../../supabase/functions/vibe-build/knowledge";

// The real notes, as the function reads them from main.
const chunks = [
  ...notesChunks(readFileSync("CLAUDE.md", "utf8")),
  ...catalogChunks(JSON.parse(readFileSync("public/mcp/catalog.json", "utf8"))),
];
const notesFor = (q: string, here = "") => notesText(pick(chunks, q, here, 14000));

describe("what Ask Vibey knows when asked a question", () => {
  it("finds the Life Star's big red button (it answered The Grove from nothing)", () => {
    const n = notesFor("where is the big red button in the life star?", "/city (Vibe City; code: src/city) | at: Vibe Plaza");
    expect(n).toMatch(/big red button on the bridge/);
    expect(n).toMatch(/Command Center up a light tube/);
    expect(n).toMatch(/spawn=lifestar\|lifelift\|commandcenter/);
  });

  it("answers what's new with the newest news for the world you are on", () => {
    const picked = pick(chunks, "What's new about this game?", "/glowtide (Glowtide; code: src/glowtide)", 14000);
    const news = picked.filter((c) => c.kind === "news");
    expect(news.length).toBeGreaterThan(4);
    expect(news[0].world).toBe("Glowtide");
    expect(picked[0].kind).toBe("world");
  });

  it("knows how to play a game in the city", () => {
    expect(notesFor("how do I hit a home run?")).toMatch(/swing is E, not Space/);
    expect(notesFor("how do I solve the pyramid tomb puzzle")).toMatch(/Sun\s+Chamber with four braziers/);
    expect(notesFor("how do I fly the flying car")).toMatch(/Holding Space/);
  });

  it("follows where you are when the question only says here", () => {
    expect(notesFor("what can I do here?", "/city (Vibe City; code: src/city) | at: Vibe Circus")).toMatch(/Sir Pounce/);
  });

  it("leaves out the sections about working on the code", () => {
    expect(chunks.some((c) => /^Working here|^Dependencies|^Adding a world/.test(c.head))).toBe(false);
  });

  it("stays inside its budget", () => {
    for (const q of ["what's new", "tell me everything about vibe city", "x"]) {
      expect(notesFor(q, "/city").length).toBeLessThan(16000);
    }
  });
});

describe("Take me there links", () => {
  const notes = notesFor("where is the big red button in the life star?");
  it("lets through a spawn spot the notes name", () => {
    expect(cleanGo("/city?spawn=commandcenter", notes)).toBe("/city?spawn=commandcenter");
  });
  it("refuses made-up spots, other sites and script", () => {
    expect(cleanGo("/city?spawn=thegrove", notes)).toBeUndefined();
    expect(cleanGo("https://evil.example", notes)).toBeUndefined();
    expect(cleanGo("//evil.example", notes)).toBeUndefined();
    expect(cleanGo("javascript:alert(1)", notes)).toBeUndefined();
    expect(cleanGo("/nowhere-at-all", notes)).toBeUndefined();
    expect(cleanGo(42, notes)).toBeUndefined();
  });
});
