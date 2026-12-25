import { useEffect, useState } from "react";
import { coverArt, coverLayers, dropBootCover } from "./coverArt";

/**
 * What a phone shows while Vibe City downloads and builds, instead of a black
 * screen (Jack, Dec 4 2026): the Vibe Verse cover art, a loading bar and a few
 * lines that take turns.
 *
 * Everything that moves is a CSS animation on opacity or transform, because
 * the city is built in one long synchronous burst (25 s and more on a phone)
 * and nothing driven from JavaScript gets a frame while that runs. The bar is
 * not a real measurement for the same reason; it eases toward 92 % over a
 * minute and a quarter and fills when the city has drawn its first frame. The app shell's
 * route fallback and the city page both show this, and they share a start
 * time so the bar carries on instead of starting over.
 *
 * It is imported by the app shell, so keep it light: no three, no city code.
 */

const LINES = [
  "This is a big world.",
  "It takes a while to load sometimes.",
  "Trust us, it is well worth it.",
  "Waking up the locals...",
  "Parking the party bus...",
  "Filling up the ocean...",
  "Teaching the whale to swim...",
  "Almost there. Probably.",
];
const STEP = 3.2; // seconds each line is on screen
const FILL = 75; // seconds for the bar to ease to 92 %

declare global {
  interface Window {
    __bigWorldT0?: number;
  }
}

function startedAt(): number {
  if (typeof window === "undefined") return 0;
  window.__bigWorldT0 ??= performance.now();
  return window.__bigWorldT0;
}

const CSS = `
@keyframes bwl-fill { from { transform: scaleX(0.04); } to { transform: scaleX(0.92); } }
@keyframes bwl-line {
  0% { opacity: 0; transform: translateY(6px); }
  ${(1.6).toFixed(1)}% { opacity: 1; transform: translateY(0); }
  ${(100 / LINES.length - 1.6).toFixed(1)}% { opacity: 1; transform: translateY(0); }
  ${(100 / LINES.length).toFixed(1)}% { opacity: 0; transform: translateY(-6px); }
  100% { opacity: 0; }
}
@keyframes bwl-shine { from { transform: translateX(-100%); } to { transform: translateX(300%); } }
@keyframes bwl-drift { from { transform: scale(1.06) translate3d(0,0,0); } to { transform: scale(1.1) translate3d(-1%,-0.5%,0); } }
`;

export default function BigWorldLoading({ done = false, fixed = false }: { done?: boolean; fixed?: boolean }) {
  // Seconds since the first loading screen appeared, as a negative delay, so
  // the city page's copy picks up where the route fallback's left off.
  const [since] = useState(() => Math.max(0, (performance.now() - startedAt()) / 1000));
  const [cover] = useState(coverArt);
  const [gone, setGone] = useState(false);
  // index.html painted the same picture before the app arrived; this copy
  // draws the same layers in the same place, so the hand-over is invisible.
  useEffect(dropBootCover, []);
  useEffect(() => {
    if (!done) return;
    const t = window.setTimeout(() => setGone(true), 900);
    return () => window.clearTimeout(t);
  }, [done]);
  if (gone) return null;

  const cycle = STEP * LINES.length;
  return (
    <div
      data-big-world-loading
      className={`${fixed ? "fixed" : "absolute"} inset-0 z-30 overflow-hidden text-white transition-opacity duration-700`}
      style={{ backgroundColor: cover.color, opacity: done ? 0 : 1, pointerEvents: done ? "none" : "auto" }}
    >
      <style>{CSS}</style>
      <div
        className="absolute inset-0 bg-cover"
        style={{
          backgroundImage: coverLayers(cover),
          backgroundPosition: cover.position,
          transformOrigin: "42% 75%",
          animation: "bwl-drift 40s ease-out both",
          animationDelay: `-${since}s`,
        }}
      />
      <div className="absolute inset-0 bg-gradient-to-b from-sky-900/10 via-transparent to-slate-950/80" />

      <div
        className="absolute inset-x-0 bottom-0 mx-auto w-full max-w-md px-6 landscape:md:mr-[5vw]"
        style={{ paddingBottom: "max(40px, calc(env(safe-area-inset-bottom) + 28px))" }}
      >
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.42em] text-white/85 drop-shadow">
          Vibe City is loading
        </div>
        <div className="relative h-8 text-xl font-medium leading-8 drop-shadow-lg sm:text-2xl">
          {LINES.map((line, i) => (
            <span
              key={line}
              className="absolute inset-0 whitespace-nowrap opacity-0"
              style={{
                animation: `bwl-line ${cycle}s linear infinite`,
                animationDelay: `${i * STEP - (since % cycle)}s`,
              }}
            >
              {line}
            </span>
          ))}
        </div>
        <div className="relative mt-4 h-2.5 overflow-hidden rounded-full bg-white/20 ring-1 ring-white/30 backdrop-blur">
          <div
            className="absolute inset-0 origin-left rounded-full bg-gradient-to-r from-amber-300 via-yellow-200 to-white"
            style={
              done
                ? { transform: "scaleX(1)", transition: "transform 450ms ease-out" }
                : { animation: `bwl-fill ${FILL}s cubic-bezier(0.25, 0.55, 0.35, 1) both`, animationDelay: `-${since}s` }
            }
          />
          <div
            className="absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/60 to-transparent"
            style={{ animation: "bwl-shine 1.8s ease-in-out infinite" }}
          />
        </div>
      </div>
    </div>
  );
}
