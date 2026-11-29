import { describe, expect, it } from "vitest";
import { APPLAUSE, CHRISTMAS_PIECES, PIECES, midiOf, operaAt, pieceSeconds } from "@/city/opera/programme";

describe("the Vibe Opera House programme", () => {
  it("writes every part out to whole bars that line up with the harmony", () => {
    for (const p of [...PIECES, ...CHRISTMAS_PIECES]) {
      expect(p.beats % 4, p.key).toBe(0);
      const chordEnd = Math.max(...p.chords.map((c) => c.at + c.len));
      expect(chordEnd, p.key).toBe(p.beats);
      for (const n of p.notes) {
        expect(n.at + n.len, `${p.key} note at ${n.at}`).toBeLessThanOrEqual(p.beats + 1e-9);
        expect(n.midi).toBeGreaterThan(30);
        expect(n.midi).toBeLessThan(100);
      }
      // A piece is a minute or so, not a jingle and not a symphony.
      expect(pieceSeconds(p)).toBeGreaterThan(30);
      expect(pieceSeconds(p)).toBeLessThan(120);
    }
  });

  it("reads note names", () => {
    expect(midiOf("A4")).toBe(69);
    expect(midiOf("C4")).toBe(60);
    expect(midiOf("F#5")).toBe(78);
    expect(midiOf("Bb3")).toBe(58);
  });

  it("runs back to back with applause between, the same for everybody", () => {
    const cycle = PIECES.reduce((a, p) => a + APPLAUSE + pieceSeconds(p), 0);
    const t0 = 1_800_000_000;
    const a = operaAt(t0);
    const b = operaAt(t0 + cycle);
    expect(b.piece.key).toBe(a.piece.key);
    expect(b.at).toBeCloseTo(a.at, 6);
    // Walk one cycle and see every piece, each preceded by applause.
    const seen: string[] = [];
    for (let t = 0; t < cycle; t += 0.5) {
      const st = operaAt(t0 + t);
      if (!st.applause && seen[seen.length - 1] !== st.piece.key) seen.push(st.piece.key);
      if (st.applause) expect(st.beat).toBe(0);
      else expect(st.beat).toBeGreaterThanOrEqual(0);
    }
    expect(new Set(seen).size).toBe(PIECES.length);
  });

  it("plays a carol in December", () => {
    expect(CHRISTMAS_PIECES.some((p) => p.key === "deck")).toBe(true);
    expect(PIECES.some((p) => p.key === "deck")).toBe(false);
  });
});
