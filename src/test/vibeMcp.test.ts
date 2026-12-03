import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { mintToken, revoked, verifyToken } from "../../supabase/functions/vibe-mcp/token";
import {
  branchFor, cleanScene, commitMessage, filesProblems, parseBranch, pathProblem, personPrefix, readMessage,
} from "../../supabase/functions/vibe-mcp/rules";

const SECRET = "test-service-role-key";
const UID = "1b2c3d4e-5f60-4a7b-8c9d-0e1f2a3b4c5d";

describe("vibe-mcp tokens", () => {
  it("round-trips and binds to the user", async () => {
    const { token, expires } = await mintToken(SECRET, UID);
    expect(token.startsWith("vvb_")).toBe(true);
    expect(Date.parse(expires)).toBeGreaterThan(Date.now() + 80 * 86400_000);
    const c = await verifyToken(SECRET, token);
    expect(c?.u).toBe(UID);
  });

  it("rejects a token signed with another key, tampered or expired", async () => {
    const { token } = await mintToken(SECRET, UID);
    expect(await verifyToken("another-key", token)).toBeNull();
    const [p, sig] = token.slice(4).split(".");
    const forged = JSON.parse(atob(p.replace(/-/g, "+").replace(/_/g, "/")));
    forged.u = "someone-else";
    const fp = btoa(JSON.stringify(forged)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    expect(await verifyToken(SECRET, `vvb_${fp}.${sig}`)).toBeNull();
    expect(await verifyToken(SECRET, `${token}.extra`)).toBeNull();
    expect(await verifyToken(SECRET, "eyJhbGciOi.jwt.thing")).toBeNull();
    const old = await mintToken(SECRET, UID, Date.now() - 100 * 86400_000);
    expect(await verifyToken(SECRET, old.token)).toBeNull();
  });

  it("honours revocation and blocks", async () => {
    const { token } = await mintToken(SECRET, UID, Date.now() - 10_000);
    const c = (await verifyToken(SECRET, token))!;
    expect(revoked(c, {})).toBeNull();
    expect(revoked(c, { mcp_not_before: Date.now() })).toMatch(/revoked/);
    expect(revoked(c, { mcp_not_before: c.i })).toBeNull();
    expect(revoked(c, { mcp_blocked: true })).toMatch(/switched off/);
  });
});

describe("vibe-mcp fence", () => {
  it("allows src and public, refuses everything build mode refuses", () => {
    expect(pathProblem("src/kart/track.ts")).toBeNull();
    expect(pathProblem("public/games/x/index.html")).toBeNull();
    for (const bad of [
      "supabase/functions/vibe-mcp/index.ts", ".github/workflows/build-mode.yml", "package.json",
      "src/integrations/supabase/client.ts", "src/build-mode/api.ts", "src/whatsnew/auto/x.json",
      "public/vibeverse.js", "public/mcp/catalog.json", "/src/a.ts", "src/../package.json", "src/./a.ts",
      "src\\a.ts", "src/.env", "src/a\u0000.ts", "",
    ]) expect(pathProblem(bad), bad).not.toBeNull();
  });

  it("checks sizes, duplicates and base64", () => {
    expect(filesProblems([{ path: "src/a.ts", content: "x" }])).toEqual([]);
    expect(filesProblems([])).not.toEqual([]);
    expect(filesProblems([{ path: "src/a.ts", content: "x" }, { path: "src/a.ts", content: "y" }]).join()).toMatch(/twice/);
    expect(filesProblems([{ path: "src/a.png", content: "not base64!", encoding: "base64" }]).join()).toMatch(/base64/);
    expect(filesProblems([{ path: "src/a.ts", content: "x".repeat(700_000) }]).join()).toMatch(/limit/);
    expect(filesProblems(Array.from({ length: 41 }, (_, i) => ({ path: `src/${i}.ts`, content: "" }))).join()).toMatch(/40/);
  });
});

describe("vibe-mcp proposals", () => {
  it("names branches per person and parses them back", () => {
    const b = branchFor(UID, "scene", "abc123xyz");
    expect(b).toBe("contrib/1b2c3d4e/scene-abc123xyz");
    expect(b.startsWith(personPrefix(UID))).toBe(true);
    expect(parseBranch(b)).toEqual({ person: "1b2c3d4e", kind: "scene", id: "abc123xyz" });
    expect(parseBranch("build/abcd1234")).toBeNull();
    expect(parseBranch("contrib/1b2c3d4e/evil-abc123")).toBeNull();
  });

  it("writes trailers the queue can read back, and cannot be spoofed by a newline in the name", () => {
    const msg = commitMessage({ kind: "idea", title: "A  sky\nrace", by: "Kai\nContributor-Id: x", byId: UID }, "Clouds you can drive on.");
    const m = readMessage(msg);
    expect(m.title).toBe("A sky race");
    expect(m.byId).toBe(UID);
    expect(m.by).toBe("Kai Contributor-Id: x");
    expect(m.body).toContain("Clouds you can drive on.");
  });

  it("validates a scene against the cast", () => {
    const cast = new Set(["vibey", "inspector", "narrator"]);
    const good = cleanScene({
      title: "The Paper Storm", logline: "The Inspector buries the plaza in forms and Vibey builds kites from them.",
      lines: [{ who: "vibey", text: "Paper is just a kite that has not met the wind.", mood: "excited" }, { who: "Nib", text: "Unbuild!" }],
      newCharacters: [{ name: "Nib", description: "A hatchling who un-builds things." }],
    }, cast);
    expect(good.problems).toEqual([]);
    expect((good.scene!.lines as unknown[]).length).toBe(2);
    const bad = cleanScene({ title: "x", logline: "short", lines: [{ who: "stranger", text: "Hi — there" }] }, cast);
    expect(bad.scene).toBeUndefined();
    expect(bad.problems.join("\n")).toMatch(/title/);
    expect(bad.problems.join("\n")).toMatch(/not in the cast/);
    expect(bad.problems.join("\n")).toMatch(/em dash/);
  });
});

describe("vibe-mcp catalog", () => {
  it("is generated and has the lists the tools read", () => {
    const path = "public/mcp/catalog.json";
    expect(existsSync(path)).toBe(true);
    const c = JSON.parse(readFileSync(path, "utf8"));
    for (const k of ["worlds", "characters", "cast", "voices", "lore", "vibeLife", "whatsNew"]) expect(c[k], k).toBeTruthy();
    expect(c.worlds.some((w: { key: string }) => w.key === "island")).toBe(true);
    const castIds = new Set(c.cast.map((m: { id: string }) => m.id));
    for (const v of c.voices) expect(castIds.has(v.cast), v.cast).toBe(true);
  });
});
