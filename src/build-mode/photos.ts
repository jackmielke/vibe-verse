/**
 * Photos for context on an Ask Vibey build (Jack, Dec 20 2026: "it'd be cool
 * if we could add photos for context").
 *
 * A builder attaches up to MAX_PHOTOS pictures (pick, paste or drop). Each is
 * shrunk here, in the browser, to a JPEG no wider or taller than MAX_EDGE, so
 * the request stays small whatever the phone camera made. They travel with
 * `create` to vibe-build, which commits them to a `build-photos/<id>` branch
 * (no table, no bucket), and the build workflow puts them beside the agent
 * and tells it to look at them. Retrying a build reuses its photos.
 */

/** Same number the function allows; it checks again. */
export const MAX_PHOTOS = 4;
/** Long edge in pixels. Claude reads images up to about 1,568 px without shrinking them again. */
const MAX_EDGE = 1568;
const QUALITY = 0.85;
/** Anything that still comes out bigger than this after shrinking is refused. */
const MAX_BYTES = 1_400_000;

export interface Photo {
  id: string;
  /** data:image/jpeg;base64,... */
  dataUrl: string;
  name: string;
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Could not read ${file.name || "that picture"}.`));
    };
    img.src = url;
  });
}

/** One picked file to a small JPEG data URL. */
export async function shrinkPhoto(file: File): Promise<Photo> {
  if (!file.type.startsWith("image/")) throw new Error(`${file.name || "That file"} is not a picture.`);
  const img = await loadImage(file);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!w || !h) throw new Error(`Could not read ${file.name || "that picture"}.`);
  const scale = Math.min(1, MAX_EDGE / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser cannot resize pictures.");
  // A transparent PNG would otherwise turn black as a JPEG.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const dataUrl = canvas.toDataURL("image/jpeg", QUALITY);
  if (dataUrl.length * 0.75 > MAX_BYTES) throw new Error(`${file.name || "That picture"} is too big, even shrunk.`);
  return { id: Math.random().toString(36).slice(2, 10), dataUrl, name: file.name || "photo" };
}

/** Image files out of a paste or a drop. */
export function imagesIn(list: DataTransferItemList | FileList | null | undefined): File[] {
  if (!list) return [];
  const out: File[] = [];
  for (let i = 0; i < list.length; i++) {
    const it = list[i] as DataTransferItem | File;
    const file = "getAsFile" in it ? (it.kind === "file" ? it.getAsFile() : null) : it;
    if (file && file.type.startsWith("image/")) out.push(file);
  }
  return out;
}
