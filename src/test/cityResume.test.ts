import { beforeEach, describe, expect, it } from "vitest";
import { clearResume, markResume, readResume, RESUME_LOCAL_WINDOW_MS, RESUME_WINDOW_MS } from "@/city/resume";

describe("city resume after a surprise reload", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it("brings you back to your spot within the window", () => {
    markResume({ x: 10.123, y: 2, z: -5 }, 1_000_000);
    expect(readResume("", 1_000_000 + 60_000)).toEqual({ t: 1_000_000, x: 10.12, y: 2, z: -5 });
  });

  it("keeps the last spot through heartbeats taken in a ride", () => {
    markResume({ x: 1, y: 0, z: 1 }, 1_000);
    markResume(undefined, 5_000);
    expect(readResume("", 6_000)).toEqual({ t: 5_000, x: 1, y: 0, z: 1 });
  });

  it("starts over when the note is old, cleared, or a link says where to go", () => {
    markResume({ x: 1, y: 0, z: 1 }, 0);
    expect(readResume("", RESUME_WINDOW_MS + 1)).toBeNull();
    markResume({ x: 1, y: 0, z: 1 }, 0);
    expect(readResume("?spawn=circus", 1000)).toBeNull();
    expect(readResume("?resume=0", 1000)).toBeNull();
    expect(readResume("", 1000, true)).toBeNull();
    expect(readResume("?resume", 1000, true)).not.toBeNull();
    clearResume();
    expect(readResume("", 1000)).toBeNull();
  });

  it("falls back to the short-lived localStorage copy when the session is gone", () => {
    markResume({ x: 3, y: 0, z: 4 }, 0);
    sessionStorage.clear();
    expect(readResume("", RESUME_LOCAL_WINDOW_MS - 1)).not.toBeNull();
    expect(readResume("", RESUME_LOCAL_WINDOW_MS + 1)).toBeNull();
  });
});
