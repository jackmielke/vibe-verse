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
import { ArrowLeft, Check, ChevronRight, Clapperboard, Link2, Play, SkipForward, X } from "lucide-react";
import { FILMS, type Film } from "@/city/cinema/films";
import { HERO, VISIBLE_ROWS, cinemaLink, findFilm, isSlot, nextInRow, runtimeLabel, type Item } from "@/films/library";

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
 * The player. A plain <video> with the browser's own controls, so full
 * screen, AirPlay, picture in picture and scrubbing all work as people
 * expect on every phone. A marathon plays its parts one after another; a
 * part that shares a file with another (`offset`) is clipped to its own span.
 */
function Player({ film, onClose, onPlay }: { film: Film; onClose: () => void; onPlay: (f: Film) => void }) {
  const parts = film.playlist?.length ? film.playlist : [film];
  const [index, setIndex] = useState(0);
  const [copied, setCopied] = useState(false);
  const [ended, setEnded] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const part = parts[Math.min(index, parts.length - 1)];
  const next = nextInRow(film.key);

  useEffect(() => {
    setIndex(0);
    setEnded(false);
  }, [film.key]);

  const finishPart = useCallback(() => {
    if (index < parts.length - 1) setIndex((i) => i + 1);
    else setEnded(true);
  }, [index, parts.length]);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const start = part.offset ?? 0;
    const end = start + part.runtime;
    const onMeta = () => {
      if (start > 0 && v.currentTime < start - 0.5) v.currentTime = start;
    };
    const onTime = () => {
      // A shared file runs on into the next part: stop at this one's end.
      if (sharedFile(part) && v.currentTime >= end) finishPart();
    };
    v.addEventListener("loadedmetadata", onMeta);
    v.addEventListener("timeupdate", onTime);
    v.addEventListener("ended", finishPart);
    if (v.readyState >= 1) onMeta();
    v.play().catch(() => {});
    return () => {
      v.removeEventListener("loadedmetadata", onMeta);
      v.removeEventListener("timeupdate", onTime);
      v.removeEventListener("ended", finishPart);
    };
  }, [part, finishPart]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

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

  return (
    <div className="fixed inset-0 z-[90] flex flex-col bg-black/95 backdrop-blur-sm" role="dialog" aria-label={film.title} data-player={film.key}>
      <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <div className="truncate text-[10px] font-semibold uppercase tracking-[0.22em]" style={{ color: AMBER }}>
            {parts.length > 1 ? `Part ${index + 1} of ${parts.length}` : "Now playing"}
          </div>
          <div className="truncate font-heading text-base font-semibold text-white sm:text-lg">{parts.length > 1 ? part.title : film.title}</div>
        </div>
        <button onClick={onClose} aria-label="Close" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20">
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-0 sm:px-6">
        <video
          key={part.src}
          ref={video}
          src={part.src}
          poster={part.poster || undefined}
          controls
          playsInline
          autoPlay
          preload="metadata"
          className="max-h-full w-full max-w-6xl bg-black sm:rounded-xl"
        />
        {ended && next && (
          <button
            onClick={() => onPlay(next)}
            className="absolute bottom-6 right-6 flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-bold text-black shadow-xl"
            style={{ background: AMBER }}
          >
            <SkipForward className="h-4 w-4" /> Up next: {next.title.replace(/^.*?:\s*/, "")}
          </button>
        )}
      </div>
      <div className="mx-auto w-full max-w-6xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:px-6">
        <p className="line-clamp-2 text-sm text-white/65">{film.blurb}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {next && !ended && (
            <button onClick={() => onPlay(next)} className="flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20">
              <SkipForward className="h-3.5 w-3.5" /> Next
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
