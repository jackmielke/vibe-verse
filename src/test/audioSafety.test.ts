import { describe, expect, it } from "vitest";
import { findTonalPeak } from "@/lib/audioSafety";

const BIN_HZ = 48000 / 2048;
const N = 1024;

function spectrum(floor: number, peaks: Array<[number, number]> = []): Float32Array {
  const db = new Float32Array(N).fill(floor);
  for (const [hz, level] of peaks) db[Math.round(hz / BIN_HZ)] = level;
  return db;
}

describe("audio safety: stuck tone detector", () => {
  it("finds a loud narrow whistle", () => {
    const bin = findTonalPeak(spectrum(-90, [[2800, -20]]), BIN_HZ);
    expect(bin).toBe(Math.round(2800 / BIN_HZ));
  });

  it("ignores a quiet tone", () => {
    expect(findTonalPeak(spectrum(-110, [[2800, -60]]), BIN_HZ)).toBe(-1);
  });

  it("ignores broadband sound, like music or noise", () => {
    const db = new Float32Array(N);
    for (let i = 0; i < N; i++) db[i] = -35 + Math.sin(i * 1.7) * 6;
    expect(findTonalPeak(db, BIN_HZ)).toBe(-1);
  });

  it("ignores a tone below the band (a bass note or engine)", () => {
    expect(findTonalPeak(spectrum(-90, [[300, -10]]), BIN_HZ)).toBe(-1);
  });

  it("treats silence (-Infinity bins) as nothing", () => {
    expect(findTonalPeak(new Float32Array(N).fill(-Infinity), BIN_HZ)).toBe(-1);
  });
});

describe("audio safety: world hush", () => {
  it("stacks keys so one caller cannot release another", async () => {
    const { hushWorldAudio, worldAudioHushed } = await import("@/lib/audioSafety");
    expect(worldAudioHushed()).toBe(false);
    hushWorldAudio("a", true);
    hushWorldAudio("b", true);
    hushWorldAudio("a", false);
    expect(worldAudioHushed()).toBe(true);
    hushWorldAudio("b", false);
    expect(worldAudioHushed()).toBe(false);
  });
});
