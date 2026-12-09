/**
 * Story Mode's screening room: the Season 1 films, watched right where you
 * stand. The 📖 Story menu's Watch tab lists them; picking one drops a
 * letterboxed screen over the city (the same black bars as a cutscene) and
 * plays it, then rolls on to the next episode. No trip to the Vibe Cinema.
 *
 * The films are the Cinema's own (`FILMS` in `src/city/cinema/films.ts`), so
 * a re-cut episode shows up here the moment its file changes.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FILMS, type Film } from "@/city/cinema/films";

export interface StoryShelf {
  title: string;
  sub: string;
  films: Film[];
}

const film = (key: string) => FILMS.find((f) => f.key === key) ?? null;
const films = (keys: string[]) => keys.map(film).filter((f): f is Film => !!f);

/** What the Watch tab shows, in order. */
export const STORY_SHELVES: StoryShelf[] = [
  {
    title: "Vibe Life · Season 1",
    sub: "Seven episodes, about nineteen minutes, with Vibey's British robot voice.",
    films: films([
      "vibe-life-ep1-first-light",
      "vibe-life-ep2-everyones-a-builder",
      "vibe-life-ep3-the-big-chill",
      "vibe-life-ep4-rocket-weather",
      "vibe-life-ep5-the-glow",
      "vibe-life-ep6-the-monolith",
      "vibe-life-ep7-the-final-draft",
    ]),
  },
  {
    title: "Chapter 1 · The Big Chill",
    sub: "The missions you play here, filmed as three short episodes.",
    films: films(["story-ep1-lights-out", "story-ep2-cold-shoulder", "story-ep3-morts-big-night"]),
  },
  {
    title: "Extras",
    sub: "",
    films: films(["vibe-life-season-one-movie", "vibe-life-season-one-trailer", "story-big-chill-trailer", "vibe-life-season-two-trailer"]),
  },
].filter((s) => s.films.length > 0);

/** Each mission's episode, for the 🎬 beside it in the mission list. */
export const MISSION_FILM: Record<string, string> = {
  "first-light": "vibe-life-ep1-first-light",
  "lights-out": "story-ep1-lights-out",
  "word-on-the-street": "story-ep1-lights-out",
  "cold-shoulder": "story-ep2-cold-shoulder",
  "snowball-diplomacy": "story-ep2-cold-shoulder",
  "follow-that-car": "story-ep3-morts-big-night",
  "the-big-chill": "story-ep3-morts-big-night",
};

/** The shelf a film sits on, so "next" means the next episode. */
export function shelfOf(f: Film): Film[] {
  return STORY_SHELVES.find((s) => s.films.some((x) => x.key === f.key))?.films ?? [f];
}

export function runtime(s: number): string {
  if (!s) return "";
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : m > 0 ? `${m}:${String(r).padStart(2, "0")}` : `${r} s`;
}

/** Short label: "Episode 3: The Big Chill" out of "Vibe Life, Episode 3: The Big Chill". */
export const shortTitle = (f: Film) => f.title.replace(/^[^,]+,\s*/, "");

/** The poster grid inside the Story menu's Watch tab. */
export function StoryWatchList({ onPlay }: { onPlay(f: Film): void }) {
  return (
    <div className="space-y-4" data-testid="story-watch">
      {STORY_SHELVES.map((s) => (
        <section key={s.title}>
          <h4 className="text-xs font-bold uppercase tracking-[0.16em] text-amber-200">{s.title}</h4>
          {s.sub && <p className="mb-2 text-[11px] text-white/50">{s.sub}</p>}
          <div className="grid grid-cols-2 gap-2">
            {s.films.map((f) => (
              <button
                key={f.key}
                onClick={() => onPlay(f)}
                className="group text-left"
                data-story-film={f.key}
              >
                <div className="relative aspect-video overflow-hidden rounded-lg bg-black ring-1 ring-white/10 transition group-hover:ring-2 group-hover:ring-amber-200/70">
                  {f.poster && <img src={f.poster} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />}
                  <span className="absolute inset-0 grid place-items-center opacity-0 transition group-hover:opacity-100">
                    <span className="rounded-full bg-black/60 px-2 py-1 text-xs">▶</span>
                  </span>
                  {f.runtime > 0 && (
                    <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 text-[10px] tabular-nums text-white/90">{runtime(f.runtime)}</span>
                  )}
                </div>
                <div className="mt-1 line-clamp-2 text-[11px] font-semibold leading-tight text-white/85">{shortTitle(f)}</div>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/**
 * The screen itself: full-viewport black, the film letterboxed in the
 * middle, title and controls in the bars. Plays a marathon's parts back to
 * back and then the next film on its shelf.
 */
export function StoryTheater({ film: start, onClose }: { film: Film; onClose(): void }) {
  const [film, setFilm] = useState(start);
  const [part, setPart] = useState(0);
  const [upNext, setUpNext] = useState<Film | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const parts = film.playlist?.length ? film.playlist : [film];
  const reel = parts[Math.min(part, parts.length - 1)];
  const shelf = shelfOf(film);
  const idx = shelf.findIndex((f) => f.key === film.key);
  const next = idx >= 0 && idx < shelf.length - 1 ? shelf[idx + 1] : null;
  const prev = idx > 0 ? shelf[idx - 1] : null;

  const go = useCallback((f: Film) => {
    setUpNext(null);
    setPart(0);
    setFilm(f);
  }, []);

  // Start each reel from its offset, with sound (the click that opened us is the gesture).
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const off = reel.offset ?? 0;
    const begin = () => {
      if (off) v.currentTime = off;
      v.play().catch(() => {
        /* the controls are there to press play */
      });
    };
    if (v.readyState >= 1) begin();
    else v.addEventListener("loadedmetadata", begin, { once: true });
    return () => v.removeEventListener("loadedmetadata", begin);
  }, [reel.src, reel.offset, reel.key]);

  const ended = () => {
    if (part < parts.length - 1) setPart(part + 1);
    else if (next) setUpNext(next);
  };

  /** Jump by `d` seconds, kept inside this reel, and keep playing. */
  const nudge = useCallback(
    (d: number) => {
      const v = video.current;
      if (!v) return;
      const lo = reel.offset ?? 0;
      const hi = reel.offset !== undefined && reel.runtime ? reel.offset + reel.runtime : Number.isFinite(v.duration) ? v.duration : Infinity;
      v.currentTime = Math.max(lo, Math.min(hi - 0.25, v.currentTime + d));
    },
    [reel.offset, reel.runtime],
  );

  // Two parts sharing one file: stop at this part's end.
  const onTime = () => {
    const v = video.current;
    if (!v || reel.offset === undefined || !reel.runtime) return;
    if (v.currentTime >= reel.offset + reel.runtime) ended();
  };

  // Roll on to the next episode after a short card.
  useEffect(() => {
    if (!upNext) return;
    const id = window.setTimeout(() => go(upNext), 6000);
    return () => window.clearTimeout(id);
  }, [upNext, go]);

  // The city listens for keys on window; keep them here while the screen is up.
  // Window capture runs before anything else on the page, so the arrows
  // always seek the film and never walk the player behind it.
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyRef.current = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    e.stopImmediatePropagation();
    const ours = [" ", "k", "K", "ArrowRight", "ArrowLeft", "l", "L", "j", "J", "f", "F", "Escape", "n", "N", "p", "P"].includes(e.key);
    if (ours) e.preventDefault();
    if (e.type !== "keydown") return;
    const v = video.current;
    if (e.key === "Escape") onClose();
    else if (e.key === " " || e.key === "k" || e.key === "K") {
      if (v) v.paused ? v.play().catch(() => {}) : v.pause();
    } else if (e.key === "ArrowRight" || e.key === "l" || e.key === "L") nudge(e.shiftKey ? 30 : 10);
    else if (e.key === "ArrowLeft" || e.key === "j" || e.key === "J") nudge(e.shiftKey ? -30 : -10);
    else if ((e.key === "n" || e.key === "N") && next) go(next);
    else if ((e.key === "p" || e.key === "P") && prev) go(prev);
    else if ((e.key === "f" || e.key === "F") && v) {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else v.requestFullscreen?.().catch(() => {});
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", onKey, true);
    };
  }, []);

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex flex-col bg-black text-white outline-none"
      data-testid="story-theater"
      role="dialog"
      aria-label={film.title}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      tabIndex={-1}
      ref={rootRef}
      onTouchStart={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className="flex h-[11vh] min-h-[3.25rem] shrink-0 items-center gap-3 px-4">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-bold sm:text-base">{film.title}</div>
          {parts.length > 1 && <div className="text-[11px] text-white/50">Part {part + 1} of {parts.length}</div>}
        </div>
        {prev && (
          <button onClick={() => go(prev)} className="rounded-full bg-white/10 px-3 py-1 text-xs hover:bg-white/20" data-testid="story-theater-prev">
            ⏮<span className="hidden sm:inline"> Previous</span>
          </button>
        )}
        {next && (
          <button onClick={() => go(next)} className="rounded-full bg-white/10 px-3 py-1 text-xs hover:bg-white/20" data-testid="story-theater-next">
            <span className="hidden sm:inline">Next </span>⏭
          </button>
        )}
        <button onClick={onClose} className="rounded-full bg-white/15 px-3 py-1 text-sm font-semibold hover:bg-white/25" aria-label="Back to the list" data-testid="story-theater-close">
          ← Back
        </button>
      </div>
      <div className="relative min-h-0 flex-1">
        <video
          ref={video}
          key={reel.src}
          src={reel.src}
          poster={reel.poster || film.poster}
          controls
          playsInline
          autoPlay
          preload="auto"
          onEnded={ended}
          // Chrome's own controls keep focus after a scrub and swallow Escape;
          // hand focus back to the screen so every key still works.
          onFocus={() => window.setTimeout(() => rootRef.current?.focus({ preventScroll: true }), 0)}
          onTimeUpdate={onTime}
          className="absolute inset-0 h-full w-full bg-black object-contain"
        />
        {upNext && (
          <div className="absolute inset-0 grid place-items-center bg-black/75">
            <div className="max-w-sm px-6 text-center">
              <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-200">Up next</div>
              <div className="mt-1 text-lg font-bold">{upNext.title}</div>
              <div className="mt-1 text-xs text-white/60">{upNext.blurb}</div>
              <div className="mt-4 flex justify-center gap-2">
                <button onClick={() => go(upNext)} className="rounded-full bg-amber-200 px-4 py-1.5 text-sm font-bold text-zinc-950 hover:bg-amber-100">
                  ▶ Play now
                </button>
                <button onClick={onClose} className="rounded-full bg-white/10 px-4 py-1.5 text-sm hover:bg-white/20">
                  Back to the city
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
      <div className="flex h-[15vh] min-h-[3rem] shrink-0 flex-col items-center justify-center gap-1.5 px-6 text-center">
        <div className="flex items-center gap-2">
          <button onClick={() => nudge(-10)} className="rounded-full bg-white/10 px-3 py-1 text-xs hover:bg-white/20" data-testid="story-theater-back10" aria-label="Back 10 seconds">
            ⟲ 10s
          </button>
          <button
            onClick={() => {
              const v = video.current;
              if (v) v.paused ? v.play().catch(() => {}) : v.pause();
            }}
            className="rounded-full bg-white/15 px-4 py-1 text-xs font-semibold hover:bg-white/25"
            aria-label="Play or pause"
          >
            ⏯
          </button>
          <button onClick={() => nudge(10)} className="rounded-full bg-white/10 px-3 py-1 text-xs hover:bg-white/20" data-testid="story-theater-fwd10" aria-label="Forward 10 seconds">
            10s ⟳
          </button>
        </div>
        <span className="hidden text-[11px] text-white/40 sm:block">← → skip 10 s · Space pause · N next · Esc back to the list</span>
      </div>
    </div>,
    document.body,
  );
}
