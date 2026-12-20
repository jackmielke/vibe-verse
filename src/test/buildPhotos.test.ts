import { describe, expect, it } from "vitest";

import { checkPhotos, MAX_PHOTOS, photosBranch } from "../../supabase/functions/vibe-build/photos";

const b64 = (bytes: number[]) => btoa(String.fromCharCode(...bytes));
const JPEG = `data:image/jpeg;base64,${b64([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1])}`;
const PNG = `data:image/png;base64,${b64([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0])}`;
const WEBP = `data:image/webp;base64,${b64([82, 73, 70, 70, 36, 0, 0, 0, 87, 69, 66, 80, 86, 80, 56, 32, 0, 0])}`;

describe("Ask Vibey photos for context", () => {
  it("takes nothing when nothing is sent", () => {
    expect(checkPhotos(undefined)).toEqual([]);
    expect(checkPhotos(null)).toEqual([]);
  });

  it("takes real JPEG, PNG and WebP pictures and names them by what they are", () => {
    expect(checkPhotos([JPEG, PNG, WEBP]).map((p) => p.ext)).toEqual(["jpg", "png", "webp"]);
  });

  it("goes by the bytes, not the label", () => {
    expect(checkPhotos([JPEG.replace("image/jpeg", "image/png")])[0].ext).toBe("jpg");
  });

  it("refuses anything that is not a picture", () => {
    expect(() => checkPhotos([`data:image/jpeg;base64,${btoa("<script>alert(1)</script>")}`])).toThrow();
    expect(() => checkPhotos(["data:image/svg+xml;base64,PHN2Zz4="])).toThrow();
    expect(() => checkPhotos(["https://example.com/a.jpg"])).toThrow();
    expect(() => checkPhotos("not a list")).toThrow();
  });

  it("refuses too many or too big", () => {
    expect(() => checkPhotos(Array(MAX_PHOTOS + 1).fill(JPEG))).toThrow(/Up to/);
    expect(() => checkPhotos([JPEG + "A".repeat(2_100_000)])).toThrow(/too big/);
  });

  it("names the branch after the build", () => {
    expect(photosBranch("0123abcd-ffff-4444-8888-000000000000")).toBe("build-photos/0123abcd");
  });
});
