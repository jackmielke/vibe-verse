/**
 * "Choose while it loads" (Jack's pick F, Dec 3 2026): the character picker
 * lives on the loading screen, so the wait is spent choosing who you arrive
 * as. Arrows, a click on a face, or the left and right keys move through the
 * cast; the ring round the chosen face is the city's loading progress, and
 * Enter can be pressed at any time (pressed early, it waits for the city).
 *
 * Rendered by CityLoader, which hands it the progress. Once the city has
 * drawn, the loader's picture dissolves into the live flyover behind and this
 * row stays on top of it, so the real city is still what you choose over.
 */
import { useEffect } from "react";

export type LoaderPick = { id: string; name: string; art?: string };

export default function LoaderPicker({
  cast,
  picked,
  progress,
  ready,
  queued,
  onPick,
  onEnter,
  onMore,
}: {
  cast: LoaderPick[];
  picked: string;
  progress: number;
  ready: boolean;
  queued: boolean;
  onPick: (id: string) => void;
  onEnter: () => void;
  onMore: () => void;
}) {
  const n = cast.length;
  const at = Math.max(0, cast.findIndex((c) => c.id === picked));
  const step = (d: number) => {
    if (!n || queued) return;
    onPick(cast[(at + d + n) % n].id);
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") step(-1);
      else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") step(1);
      else if (e.key === "Enter") onEnter();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  if (!n) return null;
  const current = cast[at];
  const window5 = [-2, -1, 0, 1, 2].map((d) => cast[(at + d + n * 2) % n]);
  const ring = ready || queued ? 1 : progress;

  return (
    <div
      className="absolute inset-x-0 flex flex-col items-center gap-3 px-4"
      style={{ bottom: "max(8vh, calc(env(safe-area-inset-bottom, 0px) + 28px))" }}
      data-testid="loader-picker"
      data-picked={current.id}
    >
      <div className="font-body text-white/75" style={{ fontSize: 13, fontWeight: 500, letterSpacing: "0.02em" }}>
        {queued ? "See you in there" : "Choose who you arrive as"}
      </div>
      <div className="flex items-center gap-2 sm:gap-4">
        <button
          type="button"
          aria-label="Previous character"
          onClick={() => step(-1)}
          className="grid h-9 w-9 place-items-center rounded-full border border-white/25 bg-black/25 text-xl text-white backdrop-blur-sm transition hover:bg-white/15 sm:h-10 sm:w-10"
        >
          &#8249;
        </button>
        <div className="flex items-center gap-1.5 sm:gap-3">
          {window5.map((c, j) => {
            const on = j === 2;
            const far = j === 0 || j === 4;
            return (
              <button
                key={`${c.id}-${j}`}
                type="button"
                aria-label={on ? c.name : `Choose ${c.name}`}
                aria-pressed={on}
                onClick={() => !queued && onPick(c.id)}
                className={`shrink-0 overflow-hidden rounded-full transition-all duration-300 ${far ? "hidden sm:block" : ""}`}
                style={
                  on
                    ? {
                        width: "clamp(72px, 9.5vw, 112px)",
                        height: "clamp(72px, 9.5vw, 112px)",
                        padding: 3,
                        background: `conic-gradient(#fff ${ring * 360}deg, rgba(255,255,255,.18) 0)`,
                        transition: "background .35s linear",
                      }
                    : {
                        width: "clamp(38px, 5vw, 58px)",
                        height: "clamp(38px, 5vw, 58px)",
                        opacity: far ? 0.5 : 0.8,
                        background: "rgba(10,12,24,.45)",
                        boxShadow: "inset 0 0 0 1px rgba(255,255,255,.22)",
                        backdropFilter: "blur(6px)",
                      }
                }
              >
                <span
                  className="block h-full w-full overflow-hidden rounded-full"
                  style={{ background: on ? "linear-gradient(#f6f1ff, #cfd8ff)" : "transparent" }}
                >
                  {c.art ? (
                    <img src={c.art} alt="" className="h-full w-full object-cover" style={{ objectPosition: "50% 12%" }} draggable={false} />
                  ) : (
                    <span className="flex h-full items-center justify-center text-[10px] font-semibold text-white/80">{c.name}</span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          aria-label="Next character"
          onClick={() => step(1)}
          className="grid h-9 w-9 place-items-center rounded-full border border-white/25 bg-black/25 text-xl text-white backdrop-blur-sm transition hover:bg-white/15 sm:h-10 sm:w-10"
        >
          &#8250;
        </button>
      </div>
      <div className="font-heading text-white" style={{ fontSize: "clamp(16px, 1.8vw, 20px)", fontWeight: 600 }}>
        {current.name}
      </div>
      <button
        type="button"
        onClick={onEnter}
        disabled={queued}
        data-testid="loader-enter"
        className="rounded-full px-6 py-2.5 font-body text-sm font-semibold transition-all duration-500"
        style={{
          background: ready || queued ? "#fff" : "rgba(255,255,255,.14)",
          color: ready || queued ? "#05060f" : "rgba(255,255,255,.85)",
          border: "1px solid rgba(255,255,255,.35)",
          backdropFilter: "blur(6px)",
        }}
      >
        {queued ? `Arriving as ${current.name}` : `Enter as ${current.name}`}
      </button>
      {!queued && (
        <button type="button" onClick={onMore} className="font-body text-xs text-white/60 underline-offset-4 transition hover:text-white hover:underline">
          All characters and your name
        </button>
      )}
    </div>
  );
}
