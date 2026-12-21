// Photos for context on a build (Jack, Dec 20 2026). Pure, so the browser's
// tests can import it (src/test/buildPhotos.test.ts) like limits.ts.

/** Photos on one build, and the most one may weigh once decoded. */
export const MAX_PHOTOS = 4;
export const MAX_PHOTO_BYTES = 1_500_000;

export const photosBranch = (buildId: string) => `build-photos/${buildId.slice(0, 8)}`;

export interface PhotoIn {
  ext: "jpg" | "png" | "webp";
  b64: string;
}

/** The panel's data URLs, checked: a real JPEG, PNG or WebP, and not too big. */
export function checkPhotos(raw: unknown): PhotoIn[] {
  if (raw == null) return [];
  if (!Array.isArray(raw)) throw new Error("Photos came in a shape I do not understand.");
  if (raw.length > MAX_PHOTOS) throw new Error(`Up to ${MAX_PHOTOS} photos on one build.`);
  return raw.map((v, i) => {
    const m = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(v ?? ""));
    if (!m) throw new Error(`Photo ${i + 1} is not a JPEG, PNG or WebP picture.`);
    const b64 = m[2];
    if (b64.length * 0.75 > MAX_PHOTO_BYTES) throw new Error(`Photo ${i + 1} is too big.`);
    let head: Uint8Array;
    try {
      head = Uint8Array.from(atob(b64.slice(0, 24)), (c) => c.charCodeAt(0));
    } catch {
      throw new Error(`Photo ${i + 1} is damaged.`);
    }
    const isJpeg = head[0] === 0xff && head[1] === 0xd8;
    const isPng = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
    const isWebp = String.fromCharCode(...head.slice(0, 4)) === "RIFF" && String.fromCharCode(...head.slice(8, 12)) === "WEBP";
    if (!isJpeg && !isPng && !isWebp) throw new Error(`Photo ${i + 1} is not a JPEG, PNG or WebP picture.`);
    return { ext: isJpeg ? "jpg" : isPng ? "png" : "webp", b64 };
  });
}
