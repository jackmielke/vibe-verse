/**
 * Story Mode's HUD: the 📖 Story menu, the mission tracker, the letterbox
 * and subtitles of a cutscene, the dialog box and the "Talk to" prompt.
 *
 * Polls the story itself (like QuestHud) and portals to <body>.
 */
import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { createPortal } from "react-dom";
import type { Story, StoryUi } from "./index";
import type { Film } from "@/city/cinema/films";
import { FILMS } from "@/city/cinema/films";
import { MISSION_FILM, StoryTheater, StoryWatchList } from "./StoryFilms";

const EMPTY: StoryUi = {
  active: false,
  chapter: "",
  mission: null,
  missionNo: 0,
  objective: null,
  sub: null,
  arrow: null,
  dist: null,
  cut: null,
  dialog: null,
  prompt: null,
  banner: null,
};

export function StoryHud({
  system,
  compact,
  open: openProp,
  onOpenChange,
  onWatching,
}: {
  system: MutableRefObject<Story | null>;
  compact?: boolean;
  /** Controlled by the page when its toolbar owns the 📖 Story button; the floating button is then not drawn. */
  open?: boolean;
  onOpenChange?(open: boolean): void;
  /** A film is on screen (the page can hold its world still), or not. */
  onWatching?(on: boolean): void;
}) {
  const [ui, setUi] = useState<StoryUi>(EMPTY);
  const [openLocal, setOpenLocal] = useState(false);
  const controlled = openProp !== undefined;
  const open = controlled ? openProp : openLocal;
  const setOpen = (v: boolean | ((o: boolean) => boolean)) => {
    const next = typeof v === "function" ? v(open) : v;
    if (controlled) onOpenChange?.(next);
    else setOpenLocal(next);
  };
  const [tab, setTab] = useState<"play" | "watch">("play");
  const [watching, setWatching] = useState<Film | null>(null);
  const watch = (f: Film) => {
    setWatching(f);
    setOpen(false);
  };
  const watchingRef = useRef(onWatching);
  watchingRef.current = onWatching;
  useEffect(() => {
    watchingRef.current?.(!!watching);
  }, [watching]);
  useEffect(() => () => watchingRef.current?.(false), []);
  const last = useRef("");
  useEffect(() => {
    const id = window.setInterval(() => {
      const next = system.current?.ui() ?? EMPTY;
      const key = JSON.stringify({ ...next, arrow: next.arrow != null ? Math.round(next.arrow * 20) : null });
      if (key !== last.current) {
        last.current = key;
        setUi(next);
      }
    }, 80);
    return () => window.clearInterval(id);
  }, [system]);

  const s = system.current;
  const menu = open && s ? s.menu() : null;
  const act = () => system.current?.act();
  const inCut = !!ui.cut;

  return createPortal(
    <>
      {!inCut && !controlled && (
        <button
          onClick={() => setOpen((o) => !o)}
          className={`fixed z-30 rounded-full border border-sky-300/40 bg-black/60 px-3 py-1.5 text-xs font-semibold text-sky-100 shadow-lg backdrop-blur hover:bg-black/75 ${
            compact ? "left-[6.2rem] top-[7.5rem]" : "left-[7.4rem] top-[9.5rem]"
          }`}
          data-testid="story-button"
        >
          📖 Story
        </button>
      )}

      {watching && (
        <StoryTheater
          film={watching}
          onClose={() => {
            // Back to the Watch list you picked it from, not all the way out.
            setWatching(null);
            setTab("watch");
            setOpen(true);
          }}
        />
      )}

      {open && menu && !inCut && !watching && (
        <div
          className={`fixed z-40 max-h-[70vh] w-[22rem] max-w-[calc(100vw-1rem)] overflow-y-auto rounded-2xl border border-sky-200/25 bg-zinc-950/92 p-4 text-sm text-white shadow-2xl backdrop-blur ${
            compact ? "left-2 top-[10rem]" : "left-3 top-[12rem]"
          }`}
          data-testid="story-panel"
        >
          <div className="mb-1 flex items-center justify-between">
            <h3 className="text-base font-bold text-sky-200">{menu.chapter}</h3>
            <button onClick={() => setOpen(false)} className="rounded-full px-2 text-white/60 hover:text-white" aria-label="Close">
              ✕
            </button>
          </div>
          <div className="mb-3 flex gap-1 rounded-full bg-white/5 p-1 text-xs font-semibold" role="tablist">
            {(["play", "watch"] as const).map((t) => (
              <button
                key={t}
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={`flex-1 rounded-full px-3 py-1 ${tab === t ? "bg-sky-400 text-zinc-950" : "text-white/70 hover:text-white"}`}
                data-testid={`story-tab-${t}`}
              >
                {t === "play" ? "🎮 Play" : "🎬 Watch Season 1"}
              </button>
            ))}
          </div>
          {tab === "watch" ? (
            <StoryWatchList onPlay={watch} />
          ) : (
          <>
          <p className="mb-3 text-xs text-white/60">{menu.blurb} A GTA Junior story: paint, water and snowballs, nobody gets hurt.</p>
          <ol className="mb-3 space-y-1.5">
            {menu.missions.map((m, i) => (
              <li key={m.title} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 ${menu.current === i ? "bg-sky-400/15" : "bg-white/5"}`}>
                <span className="w-5 text-center">{m.done ? "✅" : menu.current === i ? "▶️" : `${i + 1}`}</span>
                <span className="flex-1">
                  <span className="font-semibold">{m.title}</span>
                  <span className="block text-[11px] text-white/55">{m.blurb}</span>
                </span>
                {MISSION_FILM[m.id] && (m.done || i < menu.next) && (
                  <button
                    onClick={() => {
                      const f = FILMS.find((x) => x.key === MISSION_FILM[m.id]);
                      if (f) watch(f);
                    }}
                    className="rounded-full bg-white/5 px-1.5 py-0.5 text-[11px] hover:bg-white/20"
                    title="Watch this part as a film"
                    aria-label={`Watch ${m.title} as a film`}
                  >
                    🎬
                  </button>
                )}
                {(m.done || i <= menu.next) && (
                  <button
                    onClick={() => {
                      system.current?.start(i);
                      setOpen(false);
                    }}
                    className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] hover:bg-white/20"
                  >
                    {m.done ? "Replay" : "Play"}
                  </button>
                )}
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap gap-2">
            {menu.current === null ? (
              <button
                onClick={() => {
                  system.current?.start(menu.complete ? 0 : menu.next);
                  setOpen(false);
                }}
                className="rounded-full bg-sky-400 px-4 py-1.5 text-sm font-bold text-zinc-950 hover:bg-sky-300"
                data-testid="story-start"
              >
                {menu.complete ? "Play again" : menu.next === 0 ? "Start the story" : "Continue"}
              </button>
            ) : (
              <button onClick={() => { system.current?.stop(); setOpen(false); }} className="rounded-full bg-white/10 px-4 py-1.5 text-sm hover:bg-white/20">
                Leave the story
              </button>
            )}
            <button
              onClick={() => {
                if (window.confirm(`Start ${menu.chapter} over from the beginning?`)) system.current?.reset();
              }}
              className="rounded-full px-3 py-1.5 text-xs text-white/50 hover:text-white"
            >
              Reset progress
            </button>
          </div>
          <p className="mt-3 text-[11px] text-white/45">
            Want the films? <button onClick={() => setTab("watch")} className="underline hover:text-white">🎬 Watch Season 1</button> plays every episode right here.
          </p>
          </>
          )}
        </div>
      )}

      {/* Mission tracker. */}
      {ui.active && !inCut && ui.objective && (
        <div className="pointer-events-none fixed left-1/2 top-16 z-30 w-[min(26rem,calc(100vw-1rem))] -translate-x-1/2 rounded-2xl border border-sky-200/20 bg-black/55 px-4 py-2 text-center text-white shadow-lg backdrop-blur" data-testid="story-tracker">
          <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-sky-300">
            Mission {ui.missionNo} · {ui.mission}
          </div>
          <div className="flex items-center justify-center gap-2 text-sm font-semibold">
            {ui.arrow !== null && (
              <span className="inline-block text-lg text-amber-300" style={{ transform: `rotate(${ui.arrow}rad)` }}>
                ⬆
              </span>
            )}
            <span>{ui.objective}</span>
            {ui.dist !== null && ui.dist > 4 && <span className="text-xs font-normal text-white/60">{ui.dist} m</span>}
          </div>
          {ui.sub && <div className="text-[11px] text-white/65">{ui.sub}</div>}
        </div>
      )}

      {/* Cutscene: letterbox, title card, subtitles. */}
      {ui.cut && (
        <>
          <div className="pointer-events-none fixed inset-x-0 top-0 z-40 h-[11vh] bg-black" />
          <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex h-[15vh] items-center justify-center bg-black px-6">
            {ui.cut.line && (
              <p className="max-w-3xl text-center text-base text-white sm:text-lg" data-testid="story-line">
                {ui.cut.line.name && (
                  <span className="mr-2 font-bold" style={{ color: ui.cut.line.color }}>
                    {ui.cut.line.name}
                  </span>
                )}
                <span className={ui.cut.line.name ? "" : "italic text-amber-200"}>{ui.cut.line.text}</span>
              </p>
            )}
          </div>
          {ui.cut.card && (
            <div className="pointer-events-none fixed inset-x-0 top-[38vh] z-40 text-center">
              <div className="inline-block rounded-2xl bg-black/50 px-6 py-3 backdrop-blur">
                <div className="text-2xl font-black tracking-wide text-white drop-shadow sm:text-4xl">{ui.cut.card.title}</div>
                {ui.cut.card.sub && <div className="mt-1 text-sm font-semibold uppercase tracking-[0.2em] text-sky-200">{ui.cut.card.sub}</div>}
              </div>
            </div>
          )}
          <button onClick={act} className="fixed bottom-[16vh] right-4 z-50 rounded-full bg-white/15 px-3 py-1 text-xs text-white hover:bg-white/25" data-testid="story-skip">
            Skip{compact ? "" : " (E)"} ⏭
          </button>
        </>
      )}

      {/* Dialog. */}
      {ui.dialog && !inCut && (
        <div
          onClick={act}
          className="fixed bottom-24 left-1/2 z-40 w-[min(34rem,calc(100vw-1rem))] -translate-x-1/2 cursor-pointer rounded-2xl border border-white/15 bg-zinc-950/90 p-4 text-white shadow-2xl backdrop-blur"
          data-testid="story-dialog"
        >
          <div className="mb-1 text-sm font-bold" style={{ color: ui.dialog.color }}>
            {ui.dialog.emoji} {ui.dialog.name}
          </div>
          <p className="text-[15px] leading-snug">{ui.dialog.text}</p>
          <div className="mt-2 text-right text-[11px] text-white/50">
            {ui.dialog.i + 1}/{ui.dialog.n} · {compact ? "tap" : "E or click"} for next
          </div>
        </div>
      )}

      {ui.prompt && !inCut && !ui.dialog && (
        <button
          onClick={act}
          className="fixed bottom-28 left-1/2 z-30 -translate-x-1/2 rounded-full border border-sky-200/40 bg-black/65 px-5 py-2.5 text-sm font-semibold text-sky-100 shadow-lg backdrop-blur hover:bg-black/80"
          data-testid="story-prompt"
        >
          💬 {ui.prompt}
          {compact ? "" : " · E"}
        </button>
      )}

      {ui.banner && !inCut && (
        <div className="pointer-events-none fixed left-1/2 top-[30vh] z-40 -translate-x-1/2 text-center" data-testid="story-banner">
          <div className="rounded-2xl bg-black/60 px-6 py-3 backdrop-blur">
            <div className="text-xl font-black text-amber-300 sm:text-3xl">{ui.banner.title}</div>
            <div className="text-sm text-white/80">{ui.banner.sub}</div>
          </div>
        </div>
      )}
    </>,
    document.body,
  );
}
