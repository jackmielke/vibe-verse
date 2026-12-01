import { describe, expect, it } from "vitest";
import { CLASS, CLASS_LOOP, CLASS_REST, FlowTracker, HOLD_TO_COUNT, breathCue, classAt, meditationNote, statsLine } from "@/city/ashram/yoga";
import { DANCES, YOGA_POSES, findDance, isYogaPose } from "@/components/city/dances";

describe("the Vibe Ashram's class", () => {
  it("only uses poses the dance rig knows, and keeps them off the emote wheel", () => {
    for (const p of CLASS) {
      expect(findDance(p.id), p.id).not.toBeNull();
      expect(isYogaPose(p.id)).toBe(true);
    }
    expect(YOGA_POSES.length).toBeGreaterThanOrEqual(CLASS.length);
    for (const d of DANCES) expect(isYogaPose(d.id), d.id).toBe(false);
  });

  it("runs round the same loop for everybody, with a rest between rounds", () => {
    expect(CLASS_LOOP).toBe(CLASS.reduce((s, p) => s + p.secs, 0) + CLASS_REST);
    const t0 = 1_800_000_000 - (1_800_000_000 % CLASS_LOOP);
    expect(classAt(t0).index).toBe(0);
    expect(classAt(t0 + CLASS[0].secs + 0.01).index).toBe(1);
    expect(classAt(t0 + CLASS_LOOP - 1).index).toBe(-1);
    expect(classAt(t0 + CLASS_LOOP).round).toBe(classAt(t0).round + 1);
    for (let t = t0; t < t0 + CLASS_LOOP; t += 0.7) {
      const s = classAt(t);
      expect(s.left).toBeGreaterThan(0);
      expect(s.left).toBeLessThanOrEqual(s.pose.secs + 1e-9);
    }
  });

  it("counts a flow once every pose has been held, wherever you joined", () => {
    const f = new FlowTracker();
    let done = false;
    // Join at Warrior and go round.
    for (let k = 0; k < CLASS.length; k++) {
      const i = (k + 3) % CLASS.length;
      for (let t = 0; t < HOLD_TO_COUNT + 0.5; t += 0.1) if (f.step(i, 0.1)) done = true;
    }
    expect(done).toBe(true);
    expect(f.complete()).toBe(true);
    // Only once.
    expect(f.step(0, 10)).toBe(false);
  });

  it("breathes on a ten second cycle and has words for a long sitting", () => {
    expect(breathCue(0).inhale).toBe(true);
    expect(breathCue(6000).inhale).toBe(false);
    expect(breathCue(5000).v).toBeCloseTo(1, 5);
    expect(meditationNote(0)).not.toBe(meditationNote(65));
    expect(statsLine({ flows: 0, stillness: 0, candles: 0 })).toBe("");
    expect(statsLine({ flows: 2, stillness: 125, candles: 1 })).toBe("2 flows · 2 min of stillness · 1 candle floated");
  });
});
