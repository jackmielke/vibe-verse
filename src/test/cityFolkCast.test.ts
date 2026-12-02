import { describe, expect, it } from "vitest";
import { FOLK } from "@/city/folk/cast";
import { CHARACTERS } from "@/lib/characters";
import { ALL_PEOPLE } from "../../supabase/functions/folk-chat/people";

// Everybody on Vibe City's streets you can talk to. A person the chat
// function does not know answers 400 and falls back to three canned lines
// forever, which looks like working and is not.
describe("Vibe City folk", () => {
  it("has unique ids", () => {
    expect(new Set(FOLK.map((d) => d.id)).size).toBe(FOLK.length);
  });
  it("gives every typed-chat person a personality in folk-chat", () => {
    const missing = FOLK.filter((d) => !d.voice && !ALL_PEOPLE[d.id]).map((d) => d.id);
    expect(missing).toEqual([]);
  });
  it("agrees with folk-chat on who is a lookalike and who is a local", () => {
    for (const d of FOLK) if (d.kind) expect(ALL_PEOPLE[d.id]?.kind, d.id).toBe(d.kind);
  });
  it("uses bodies that exist", () => {
    const ids = new Set(CHARACTERS.map((c) => c.id));
    const bad = FOLK.filter((d) => !d.body && !ids.has(d.char)).map((d) => `${d.id}:${d.char}`);
    expect(bad).toEqual([]);
  });
  it("has fallback lines and a route for everybody, and no em dashes", () => {
    for (const d of FOLK) {
      expect(d.lines.length, d.id).toBeGreaterThan(0);
      expect(d.routine.length, d.id).toBeGreaterThan(0);
      for (const l of [...d.lines, d.name, d.role]) expect(l, d.id).not.toMatch(/[—–]/);
    }
    for (const p of Object.values(ALL_PEOPLE)) expect(p.persona).not.toMatch(/[—–]/);
  });
  it("hides a real crowd of lookalikes and fills the pavement", () => {
    expect(FOLK.filter((d) => d.kind === "lookalike").length).toBeGreaterThanOrEqual(30);
    expect(FOLK.filter((d) => d.kind === "local").length).toBeGreaterThanOrEqual(20);
  });
});
