import { describe, expect, it } from "vitest";
import { coverTimeAt } from "@/components/city/coverArt";

describe("cover art follows the visitor's clock", () => {
  it("picks sunrise, day, sunset and night by local hour", () => {
    expect(coverTimeAt(4)).toBe("night");
    expect(coverTimeAt(5)).toBe("sunrise");
    expect(coverTimeAt(7)).toBe("sunrise");
    expect(coverTimeAt(8)).toBe("day");
    expect(coverTimeAt(16)).toBe("day");
    expect(coverTimeAt(17)).toBe("sunset");
    expect(coverTimeAt(19)).toBe("sunset");
    expect(coverTimeAt(20)).toBe("night");
    expect(coverTimeAt(0)).toBe("night");
  });
});
