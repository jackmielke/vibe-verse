import { clockCover } from "@/city/sfClock";

/**
 * The Vibe Verse cover art (robot and dog over the floating islands, no
 * wordmark) behind the Vibe City loading screen and picker.
 *
 * Jack, Dec 4 2026: sharper, full screen, and it follows the clock: sunrise
 * in the morning, the classic daytime cover through the day, sunset in the
 * evening, aurora and stars at night. Since Dec 5 the clock is San
 * Francisco's sun (src/city/sfClock.ts), the same one the city's sky follows,
 * so the cover matches the sky you arrive in wherever you are. Every picture comes in
 * `wide` (2400 px, an AI upscale and relight of the original 1200x630 art)
 * and `tall` (the same scene outpainted to 9:16, so an upright phone is not a
 * blurry crop of the robot).
 *
 * `?cover=sunrise|day|sunset|night` pins one for a capture.
 *
 * The pictures live in `public/cover/` under fixed names, not as hashed
 * imports, so index.html can start downloading the right one before the app
 * script has even arrived (Jack, Dec 25 2026: a slow cover and a dark blue
 * wait). index.html also carries a 32 px copy of each (`__vvCoverTiny`),
 * drawn under the real one so the screen is never a flat colour. Bump `V`
 * when a picture changes.
 *
 * Kept tiny: the app shell imports it through BigWorldLoading.
 */
export type CoverTime = "sunrise" | "day" | "sunset" | "night";

export interface CoverArt {
  time: CoverTime;
  url: string;
  /** a blurred 32 px copy (data URL) to draw under `url`, when index.html supplied one */
  tiny?: string;
  /** background-position that keeps the robot and dog in frame */
  position: string;
  /** shown while the picture downloads, close to its average colour */
  color: string;
}

const V = 1;
const file = (time: CoverTime, shape: "wide" | "tall") => `/cover/${time}-${shape}.webp?v=${V}`;

const ART: Record<CoverTime, { color: string }> = {
  sunrise: { color: "#e9b9a4" },
  day: { color: "#3d8fe0" },
  sunset: { color: "#d9734f" },
  night: { color: "#14224a" },
};

declare global {
  interface Window {
    /** 32 px copies of every cover, keyed `<time>-<wide|tall>`, set by index.html */
    __vvCoverTiny?: Record<string, string>;
  }
}

/** Which picture fits a local hour (0 to 23). Kept for callers without a date; the cover itself uses the sun. */
export function coverTimeAt(hour: number): CoverTime {
  if (hour >= 5 && hour < 8) return "sunrise";
  if (hour >= 8 && hour < 17) return "day";
  if (hour >= 17 && hour < 20) return "sunset";
  return "night";
}

function pinned(): CoverTime | null {
  try {
    const v = new URLSearchParams(window.location.search).get("cover");
    return v && v in ART ? (v as CoverTime) : null;
  } catch {
    return null;
  }
}

export function coverArt(now: Date = new Date()): CoverArt {
  if (typeof window === "undefined") return { time: "day", url: file("day", "wide"), position: "40% 60%", color: ART.day.color };
  const time = pinned() ?? clockCover(now.getTime());
  const shape = window.matchMedia?.("(max-aspect-ratio: 4/5)").matches ? "tall" : "wide";
  return {
    time,
    url: file(time, shape),
    tiny: window.__vvCoverTiny?.[`${time}-${shape}`],
    position: shape === "tall" ? "40% 100%" : "40% 60%",
    color: ART[time].color,
  };
}

/** CSS `background-image` for a cover: the real picture over its blurred copy. */
export function coverLayers(c: CoverArt): string {
  return c.tiny ? `url(${c.url}), url(${c.tiny})` : `url(${c.url})`;
}

/**
 * Resolves once the cover is downloaded, decoded and has had a frame to
 * paint, or after `maxMs`, whichever is first. Vibe City's page waits on it
 * before it starts building: the build holds the main thread for tens of
 * seconds, and a picture that lands during it cannot be drawn until it ends,
 * which is how a visitor sat on a flat dark blue screen for the whole wait.
 */
export function coverShown(maxMs = 3000): Promise<void> {
  if (typeof window === "undefined" || typeof Image === "undefined") return Promise.resolve();
  const { url } = coverArt();
  const shown = new Promise<void>((resolve) => {
    const img = new Image();
    const painted = () => requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    img.onload = () => (img.decode ? img.decode().then(painted, painted) : painted());
    img.onerror = () => resolve();
    img.src = url;
  });
  return Promise.race([shown, new Promise<void>((r) => window.setTimeout(r, maxMs))]);
}

/** Takes away index.html's first-paint copy of the cover once a page draws its own. */
export function dropBootCover(): void {
  if (typeof document !== "undefined") document.getElementById("vv-boot")?.remove();
}
