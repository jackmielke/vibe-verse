/**
 * /films: the Film Library. Every film the Vibe Cinema shows, in rows, to
 * watch right here on any screen, or to walk into the Cinema and watch on
 * the big screen with everybody else.
 *
 * Built to open fast on a phone: no three.js, no video until you press play
 * (`preload="none"` and small posters, lazy below the fold). The data is
 * `src/films/library.ts`, which reads the Cinema's own list.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Clapperboard, Link2, Maximize, Minimize, Play, SkipBack, SkipForward, X } from "lucide-react";
import { FILMS, type Film } from "@/city/cinema/films";
import { HERO, VISIBLE_ROWS, cinemaLink, findFilm, isSlot, nextInRow, prevInRow, runtimeLabel, type Item } from "@/films/library";

const AMBER = "#ffcf7a";

/** Two parts cut from one file (Six-Flag War 1 and 2, 3 and 4). */
const sharedFile = (f: Film) => FILMS.filter((x) => x.src === f.src).length > 1;

function Poster({ src, eager }: { src: string; eager?: boolean }) {
  return src ? (
    <img src={src} alt="" loading={eager ? "eager" : "lazy"} decoding="async" className="absolute inset-0 h-full w-full object-cover" />
  ) : (
    <div className="absolute inset-0 bg-gradient-to-br from-[#2a1420] to-[#0c0a12]" />
  );
}

function Card({ item, onPlay }: { item: Item; onPlay: (f: Film) => void }) {
  if (isSlot(item)) {
    return (
      <div className="w-[68vw] max-w-[300px] shrink-0 snap-start sm:w-[280px]" data-slot={item.key}>
        <div className="relative grid aspect-video place-items-center overflow-hidden rounded-xl border border-dashed border-white/20 bg-white/[0.03]">
          <div className="text-center">
            <Clapperboard className="mx-auto h-6 w-6 text-white/40" />
            <div className="mt-1 text-[10px] font-bold uppercase tracking-[0.2em]" style={{ color: AMBER }}>
              Coming soon
            </div>
          </div>
        </div>
        <div className="mt-2 px-0.5">
          <div className="text-sm font-semibold leading-tight text-white/80">{item.title}</div>
          <div className="mt-0.5 line-clamp-2 text-xs leading-snug text-white/45">{item.blurb}</div>
        </div>
      </div>
    );
  }
  return (
    <button
      type="button"
      data-film={item.key}
      onClick={() => onPlay(item)}
      className="group w-[68vw] max-w-[300px] shrink-0 snap-start text-left sm:w-[280px]"
    >
      <div className="relative aspect-video overflow-hidden rounded-xl bg-black ring-1 ring-white/10 transition group-hover:ring-2 group-hover:ring-[#ffcf7a]/70">
        <Poster src={item.poster} />
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
        <span className="absolute bottom-1.5 right-1.5 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white/90">
          {runtimeLabel(item.runtime)}
        </span>
        {item.playlist && (
          <span className="absolute left-1.5 top-1.5 rounded-md px-1.5 py-0.5 text-[10px] font-bold text-black" style={{ background: AMBER }}>
            {item.playlist.length} PARTS, NO BREAKS
          </span>
        )}
        <span className="absolute inset-0 grid place-items-center opacity-0 transition group-hover:opacity-100">
          <span className="grid h-11 w-11 place-items-center rounded-full bg-white/90 text-black shadow-lg">
            <Play className="ml-0.5 h-5 w-5 fill-current" />
          </span>
        </span>
      </div>
      <div className="mt-2 px-0.5">
        <div className="text-sm font-semibold leading-tight text-white">{item.title}</div>
        {item.by && <div className="mt-0.5 text-[11px] italic text-teal-200/90">by {item.by}</div>}
        <div className="mt-0.5 line-clamp-2 text-xs leading-snug text-white/55">{item.blurb}</div>
      </div>
    </button>
  );
}

/**
 * The player. A plain <video> with the browser's own controls, so scrubbing,
 * AirPlay and picture in picture work as people expect on every phone. A
 * marathon plays its parts one after another; a part that shares a file with
 * another (`offset`) is clipped to its own span.
 *
 * Previous and Next sit on the edges of the picture and stay there in full
 * screen, which is why full screen is the player's own (the whole player goes
 * full screen, not the bare <video>, whose browser chrome would hide them).
 * iPhone Safari has no element full screen, so there a phone turned sideways
 * gets the same thing from the layout: the bars fold away and the picture
 * fills the screen with Previous and Next on top.
 */
type FsDoc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => void };
const canFullscreen = () => {
  const el = document.documentElement as FsEl;
  return !!(el.requestFullscreen || el.webkitRequestFullscreen);
};
const fullscreenEl = () => document.fullscreenElement ?? (document as FsDoc).webkitFullscreenElement ?? null;

function EdgeButton({ side, label, title, onClick, shown }: { side: "left" | "right"; label: string; title: string; onClick: () => void; shown: boolean }) {
  const Icon = side === "left" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-label={`${label}: ${title}`}
      title={`${label}: ${title}`}
      data-step={side === "left" ? "prev" : "next"}
      className={`absolute top-1/2 z-10 -translate-y-1/2 ${side === "left" ? "left-2 sm:left-4" : "right-2 sm:right-4"} grid h-12 w-12 place-items-center rounded-full bg-black/55 text-white ring-1 ring-white/20 backdrop-blur transition-opacity duration-300 hover:bg-black/75 sm:h-14 sm:w-14 ${shown ? "opacity-100" : "pointer-events-none opacity-0"}`}
    >
      <Icon className="h-7 w-7" />
    </button>
  );
}

function Player({ film, onClose, onPlay }: { film: Film; onClose: () => void; onPlay: (f: Film) => void }) {
  const parts = film.playlist?.length ? film.playlist : [film];
  const [index, setIndex] = useState(0);
  const [copied, setCopied] = useState(false);
  const [ended, setEnded] = useState(false);
  const [full, setFull] = useState(false);
  const [awake, setAwake] = useState(true);
  const video = useRef<HTMLVideoElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const sleep = useRef<number>();
  const part = parts[Math.min(index, parts.length - 1)];
  const marathon = parts.length > 1;

  // In a marathon, Previous and Next walk its parts; otherwise the row's episodes.
  const nextFilm = nextInRow(film.key);
  const prevFilm = prevInRow(film.key);
  const next = marathon ? (index < parts.length - 1 ? { title: parts[index + 1].title, go: () => setIndex(index + 1) } : null) : nextFilm ? { title: nextFilm.title, go: () => onPlay(nextFilm) } : null;
  const prev = marathon ? (index > 0 ? { title: parts[index - 1].title, go: () => setIndex(index - 1) } : null) : prevFilm ? { title: prevFilm.title, go: () => onPlay(prevFilm) } : null;

  useEffect(() => {
    setIndex(0);
    setEnded(false);
  }, [film.key]);
  useEffect(() => setEnded(false), [index]);

  // Previous / Next fade out while the film plays untouched, and come back on any touch or move.
  const wake = useCallback(() => {
    setAwake(true);
    window.clearTimeout(sleep.current);
    sleep.current = window.setTimeout(() => {
      if (video.current && !video.current.paused) setAwake(false);
    }, 3000);
  }, []);
  useEffect(() => {
    wake();
    return () => window.clearTimeout(sleep.current);
  }, [wake, film.key, index]);

  const finishPart = useCallback(() => {
    if (index < parts.length - 1) setIndex((i) => i + 1);
    else {
      setEnded(true);
      setAwake(true);
    }
  }, [index, parts.length]);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const start = part.offset ?? 0;
    const end = start + part.runtime;
    const onMeta = () => {
      // A new part always starts at its own beginning, unless the file is already there (a marathon rolling on).
      if (Math.abs(v.currentTime - start) > 1) v.currentTime = start;
    };
    const onTime = () => {
      // A shared file runs on into the next part: stop at this one's end.
      if (sharedFile(part) && v.currentTime >= end) finishPart();
    };
    const onPause = () => setAwake(true);
    v.addEventListener("loadedmetadata", onMeta);
    v.addEventListener("timeupdate", onTime);
    v.addEventListener("ended", finishPart);
    v.addEventListener("pause", onPause);
    if (v.readyState >= 1) onMeta();
    v.play().catch(() => {});
    return () => {
      v.removeEventListener("loadedmetadata", onMeta);
      v.removeEventListener("timeupdate", onTime);
      v.removeEventListener("ended", finishPart);
      v.removeEventListener("pause", onPause);
    };
  }, [part, finishPart]);

  useEffect(() => {
    const onFs = () => setFull(!!fullscreenEl());
    document.addEventListener("fullscreenchange", onFs);
    document.addEventListener("webkitfullscreenchange", onFs);
    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      document.removeEventListener("webkitfullscreenchange", onFs);
    };
  }, []);

  const toggleFull = useCallback(() => {
    const d = document as FsDoc;
    if (fullscreenEl()) {
      Promise.resolve(document.exitFullscreen ? document.exitFullscreen() : d.webkitExitFullscreen?.()).catch(() => {});
      return;
    }
    const el = root.current as FsEl | null;
    if (!el) return;
    const p = el.requestFullscreen ? el.requestFullscreen() : (el.webkitRequestFullscreen?.(), undefined);
    // A phone going full screen would rather be sideways.
    Promise.resolve(p)
      .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })?.lock?.("landscape"))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !fullscreenEl()) onClose();
      else if (e.key === "n" || e.key === "N" || (e.shiftKey && e.key === "ArrowRight")) next?.go();
      else if (e.key === "p" || e.key === "P" || (e.shiftKey && e.key === "ArrowLeft")) prev?.go();
      else if (e.key === "f" || e.key === "F") toggleFull();
      else return;
      wake();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, next, prev, toggleFull, wake]);

  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
      if (fullscreenEl()) document.exitFullscreen?.().catch(() => {});
    };
  }, []);

  const share = async () => {
    const url = `${window.location.origin}/films?watch=${encodeURIComponent(film.key)}`;
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) await navigator.share({ title: film.title, url });
      else await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* the share sheet was dismissed */
    }
  };

  const short = (t: string) => t.replace(/^.*?:\s*/, "");
  const fsOk = canFullscreen();
  // Full screen, or a phone on its side: the picture gets the whole screen.
  const bare = full ? "hidden" : "[@media(max-height:500px)]:hidden";

  return (
    <div
      ref={root}
      className="fixed inset-0 z-[90] flex flex-col bg-black/95 backdrop-blur-sm"
      role="dialog"
      aria-label={film.title}
      data-player={film.key}
      onPointerMove={wake}
      onPointerDown={wake}
    >
      <div className={`flex items-center justify-between gap-3 px-4 py-3 sm:px-6 ${bare}`}>
        <div className="min-w-0">
          <div className="truncate text-[10px] font-semibold uppercase tracking-[0.22em]" style={{ color: AMBER }}>
            {marathon ? `Part ${index + 1} of ${parts.length}` : "Now playing"}
          </div>
          <div className="truncate font-heading text-base font-semibold text-white sm:text-lg">{marathon ? part.title : film.title}</div>
        </div>
        <button onClick={onClose} aria-label="Close" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20">
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className={`relative flex min-h-0 flex-1 items-center justify-center ${full ? "" : "px-0 sm:px-6 [@media(max-height:500px)]:px-0"}`}>
        <video
          key={part.src}
          ref={video}
          src={part.src}
          poster={part.poster || undefined}
          controls
          // Our own full screen keeps Previous / Next on screen; where we have one, hide the browser's.
          {...(fsOk ? { controlsList: "nofullscreen" } : {})}
          playsInline
          autoPlay
          preload="metadata"
          className={`max-h-full w-full bg-black ${full ? "h-full" : "max-w-6xl sm:rounded-xl [@media(max-height:500px)]:h-full [@media(max-height:500px)]:max-w-none [@media(max-height:500px)]:rounded-none"}`}
        />
        {/* What is on, and the way out, over the picture when the bars are folded away. */}
        <div
          className={`pointer-events-none absolute inset-x-0 top-0 z-10 items-start justify-between gap-3 bg-gradient-to-b from-black/70 to-transparent px-4 pb-8 pt-3 transition-opacity duration-300 ${full ? "flex" : "hidden [@media(max-height:500px)]:flex"} ${awake ? "opacity-100" : "opacity-0"}`}
        >
          <div className="min-w-0 truncate font-heading text-sm font-semibold text-white">
            {marathon ? `${index + 1}/${parts.length} · ${part.title}` : film.title}
          </div>
          <div className="pointer-events-auto flex shrink-0 gap-2">
            {fsOk && (
              <button onClick={toggleFull} aria-label={full ? "Leave full screen" : "Full screen"} className="grid h-9 w-9 place-items-center rounded-full bg-black/55 text-white ring-1 ring-white/20 hover:bg-black/75">
                {full ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
              </button>
            )}
            <button onClick={full ? toggleFull : onClose} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-full bg-black/55 text-white ring-1 ring-white/20 hover:bg-black/75">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        {prev && <EdgeButton side="left" label={marathon ? "Previous part" : "Previous"} title={prev.title} onClick={prev.go} shown={awake} />}
        {next && <EdgeButton side="right" label={marathon ? "Next part" : "Next"} title={next.title} onClick={next.go} shown={awake} />}
        {ended && next && (
          <button
            onClick={next.go}
            className="absolute bottom-16 right-6 z-10 flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-bold text-black shadow-xl"
            style={{ background: AMBER }}
          >
            <SkipForward className="h-4 w-4" /> Up next: {short(next.title)}
          </button>
        )}
      </div>
      <div className={`mx-auto w-full max-w-6xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:px-6 ${bare}`}>
        <p className="line-clamp-2 text-sm text-white/65">{film.blurb}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {prev && (
            <button onClick={prev.go} title={prev.title} className="flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20">
              <SkipBack className="h-3.5 w-3.5" /> Previous
            </button>
          )}
          {next && (
            <button onClick={next.go} title={next.title} className="flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20">
              Next <SkipForward className="h-3.5 w-3.5" />
            </button>
          )}
          {fsOk && (
            <button onClick={toggleFull} className="flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20">
              <Maximize className="h-3.5 w-3.5" /> Full screen
            </button>
          )}
          <a href={cinemaLink(film)} className="flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20">
            <Clapperboard className="h-3.5 w-3.5" /> Watch in the Vibe Cinema
          </a>
          <button onClick={share} className="flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20">
            {copied ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />} {copied ? "Link copied" : "Share link"}
          </button>
        </div>
      </div>
    </div>
  );
}


export default function Films() {
  const [params, setParams] = useSearchParams();
  const playing = findFilm(params.get("watch"));

  const play = useCallback(
    (f: Film) => {
      const p = new URLSearchParams(params);
      p.set("watch", f.key);
      setParams(p, { replace: !!playing });
    },
    [params, playing, setParams],
  );
  const close = useCallback(() => {
    const p = new URLSearchParams(params);
    p.delete("watch");
    setParams(p, { replace: true });
  }, [params, setParams]);

  useEffect(() => {
    const t = document.title;
    document.title = "Film Library · Vibe Verse";
    return () => {
      document.title = t;
    };
  }, []);

  const total = VISIBLE_ROWS.reduce((n, r) => n + r.items.filter((i) => !isSlot(i)).length, 0);
  const vibeLife = VISIBLE_ROWS.find((r) => r.key === "vibe-life")?.items.find((i): i is Film => !isSlot(i) && i.key !== HERO.key);

  return (
    <div className="min-h-dvh bg-[#0b0910] font-body text-white" data-films-page>
      {/* Hero */}
      <header className="relative overflow-hidden">
        <div className="absolute inset-0">
          <Poster src={HERO.poster} eager />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0b0910] via-[#0b0910]/70 to-[#0b0910]/20" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0b0910]/90 via-[#0b0910]/30 to-transparent" />
        </div>
        <div className="relative mx-auto max-w-6xl px-4 pb-8 pt-20 sm:px-6 sm:pb-14 sm:pt-32">
          <Link to="/" className="inline-flex items-center gap-1 text-xs text-white/60 hover:text-white">
            <ArrowLeft className="h-3.5 w-3.5" /> Vibe Verse
          </Link>
          <div className="mt-4 text-[11px] font-semibold uppercase tracking-[0.28em]" style={{ color: AMBER }}>
            🎬 The Film Library · {total} films
          </div>
          <h1 className="mt-2 max-w-xl font-heading text-3xl font-bold leading-tight sm:text-5xl">{HERO.title}</h1>
          <p className="mt-3 max-w-lg text-sm leading-relaxed text-white/75 sm:text-base">{HERO.blurb}</p>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <button
              onClick={() => play(HERO)}
              data-hero-play
              className="flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold text-black shadow-[0_8px_30px_-6px_rgba(255,207,122,0.6)]"
              style={{ background: AMBER }}
            >
              <Play className="h-4 w-4 fill-current" /> Play
            </button>
            {vibeLife && (
              <button onClick={() => play(vibeLife)} className="flex items-center gap-2 rounded-full bg-white/15 px-5 py-2.5 text-sm font-semibold text-white backdrop-blur hover:bg-white/25">
                Watch Season One <ChevronRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Rows */}
      <main className="mx-auto max-w-6xl pb-24">
        {VISIBLE_ROWS.map((row) => (
          <section key={row.key} className="mt-6 sm:mt-10" data-row={row.key}>
            <div className="px-4 sm:px-6">
              <h2 className="font-heading text-lg font-semibold sm:text-xl">{row.title}</h2>
              <p className="mt-0.5 text-xs text-white/50 sm:text-sm">{row.line}</p>
            </div>
            <div className="mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pb-2 [scrollbar-width:none] sm:scroll-px-6 sm:gap-4 sm:px-6 [&::-webkit-scrollbar]:hidden">
              {row.items.map((item) => (
                <Card key={item.key} item={item} onPlay={play} />
              ))}
            </div>
          </section>
        ))}

        <section className="mx-4 mt-12 overflow-hidden rounded-2xl border border-[#ffcf7a]/25 bg-gradient-to-br from-[#2a0f18] to-[#120a12] p-5 sm:mx-6 sm:p-7">
          <div className="text-[11px] font-semibold uppercase tracking-[0.24em]" style={{ color: AMBER }}>
            On the big screen
          </div>
          <h2 className="mt-1 font-heading text-xl font-semibold">The Vibe Cinema, in Vibe City</h2>
          <p className="mt-1 max-w-xl text-sm text-white/60">
            The same films on two screens, with seats, popcorn and whoever else is in the room. Kai Mielke's films run downstairs; everything else is up the grand staircase.
          </p>
          <div className="mt-4 flex flex-wrap gap-2.5">
            <a href="/city?spawn=cinema2" className="rounded-full px-4 py-2 text-sm font-bold text-black" style={{ background: AMBER }}>
              Go to the Cinema
            </a>
            <a href="/city?spawn=cinema" className="rounded-full bg-white/10 px-4 py-2 text-sm font-semibold text-white hover:bg-white/20">
              The Kai Mielke Theater
            </a>
          </div>
        </section>
      </main>

      {playing && <Player film={playing} onClose={close} onPlay={play} />}
    </div>
  );
}
