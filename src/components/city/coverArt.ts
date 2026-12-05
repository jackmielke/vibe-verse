import dayWide from "@/assets/redesign/cover-wide.webp";
import dayTall from "@/assets/redesign/cover-tall.webp";
import sunriseWide from "@/assets/redesign/cover-sunrise-wide.webp";
import sunriseTall from "@/assets/redesign/cover-sunrise-tall.webp";
import sunsetWide from "@/assets/redesign/cover-sunset-wide.webp";
import sunsetTall from "@/assets/redesign/cover-sunset-tall.webp";
import nightWide from "@/assets/redesign/cover-night-wide.webp";
import nightTall from "@/assets/redesign/cover-night-tall.webp";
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
 * Kept tiny: the app shell imports it through BigWorldLoading.
 */
export type CoverTime = "sunrise" | "day" | "sunset" | "night";

export interface CoverArt {
  time: CoverTime;
  url: string;
  /** background-position that keeps the robot and dog in frame */
  position: string;
  /** shown while the picture downloads, close to its average colour */
  color: string;
}

const ART: Record<CoverTime, { wide: string; tall: string; color: string }> = {
  sunrise: { wide: sunriseWide, tall: sunriseTall, color: "#e9b9a4" },
  day: { wide: dayWide, tall: dayTall, color: "#3d8fe0" },
  sunset: { wide: sunsetWide, tall: sunsetTall, color: "#d9734f" },
  night: { wide: nightWide, tall: nightTall, color: "#14224a" },
};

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
  if (typeof window === "undefined") return { time: "day", url: dayWide, position: "40% 60%", color: ART.day.color };
  const time = pinned() ?? clockCover(now.getTime());
  const art = ART[time];
  const portrait = window.matchMedia?.("(max-aspect-ratio: 4/5)").matches;
  return portrait
    ? { time, url: art.tall, position: "40% 100%", color: art.color }
    : { time, url: art.wide, position: "40% 60%", color: art.color };
}
