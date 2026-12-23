import { describe, expect, it } from "vitest";
import { BOARDS, MAX_WORDS, cleanWords, dmOther, dmRoom, render } from "../../supabase/functions/vibe-chat/words";

describe("vibe chat word board", () => {
  it("has unique ids and no empty words", () => {
    const ids = BOARDS.flatMap((b) => b.words.map((w) => w.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const b of BOARDS) for (const w of b.words) expect(w.text.trim().length).toBeGreaterThan(0);
  });

  it("only accepts words on the board", () => {
    expect(cleanWords(["q.hi"])).toEqual(["q.hi"]);
    expect(cleanWords(["hi", "you", "qm"])).toEqual(["hi", "you", "qm"]);
    expect(cleanWords(["hi", "a bad word"])).toBeNull();
    expect(cleanWords("hi")).toBeNull();
    expect(cleanWords([])).toBeNull();
    expect(cleanWords(["qm", "ex"])).toBeNull();
    expect(cleanWords(Array(MAX_WORDS + 1).fill("hi"))).toBeNull();
    expect(cleanWords(Array(MAX_WORDS).fill("hi"))).toHaveLength(MAX_WORDS);
  });

  it("reads like a sentence", () => {
    expect(render(["want_to", "race", "at", "p.kart", "qm"])).toBe("Want to race at Vibe Kart?");
    expect(render(["wow", "comma", "f.so", "f.cool", "ex"])).toBe("Wow, so cool!");
    expect(render(["q.hi", "unknown.word"])).toBe("Hi!");
  });

  it("names a DM the same from both sides", () => {
    const a = "11111111-1111-4111-8111-111111111111";
    const b = "22222222-2222-4222-8222-222222222222";
    expect(dmRoom(a, b)).toBe(dmRoom(b, a));
    expect(dmOther(dmRoom(a, b), a)).toBe(b);
    expect(dmOther(dmRoom(a, b), b)).toBe(a);
    expect(dmOther(dmRoom(a, b), "33333333-3333-4333-8333-333333333333")).toBeNull();
    expect(dmOther("lobby", a)).toBeNull();
  });
});

describe("vibe chat capitals", () => {
  it("starts each sentence with a capital", () => {
    expect(render(["yes", "ex", "t.after_dinner"])).toBe("Yes! After dinner");
    expect(render(["q.wanna_play", "p.ballpark"])).toBe("Want to play? The Ballpark");
  });
});
