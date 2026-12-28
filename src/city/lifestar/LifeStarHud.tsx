/**
 * The Life Star's HUD. Outside it is one pill by the Life Lift's pad. Inside:
 * the name of a room as you walk in, six small lights for the sparks, the
 * prompt for whatever is in reach, and a card when somebody (or something)
 * speaks. In a raid, one bar with Life at one end and Death at the other, and
 * how it ended. Polls `star.ui()`; draws nothing at all when you are elsewhere.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { LifeStar, RaidUi, StarUi } from "./index";
import { DREAMS, GIGGLES, SPARKS, type Dream } from "./layout";
import { ExhibitPanel } from "./museum/ExhibitPanel";
import { IdeaPanel } from "./museum/IdeaPanel";

export function LifeStarHud(props: { star: React.MutableRefObject<LifeStar | null>; read: () => StarUi | null; isTouch: boolean; onAct: () => void; onFire: (on: boolean) => void }) {
  const [ui, setUi] = useState<StarUi | null>(null);
  const [title, setTitle] = useState<{ name: string; blurb: string } | null>(null);
  const [open, setOpen] = useState(false);
  const last = useRef("");
  const lastRoom = useRef<string | null>(null);
  const { read } = props;
  useEffect(() => {
    const id = window.setInterval(() => {
      const u = read();
      const key = u ? JSON.stringify(u) : "";
      if (key === last.current) return;
      last.current = key;
      setUi(u);
      const room = u?.room ?? null;
      if (room !== lastRoom.current) {
        lastRoom.current = room;
        setTitle(room && u ? { name: u.name, blurb: u.blurb } : null);
      }
    }, 140);
    return () => window.clearInterval(id);
  }, [read]);
  useEffect(() => {
    if (!title) return;
    const id = window.setTimeout(() => setTitle(null), 3800);
    return () => window.clearTimeout(id);
  }, [title]);

  if (!ui) return null;
  const glass = { background: "rgba(6,18,34,0.78)" };
  const blur = (e: React.SyntheticEvent<HTMLButtonElement>) => e.currentTarget.blur();
  const got = ui.got ? SPARKS.find((s) => s.id === ui.got) : null;
  const card = ui.exhibit ? null : ui.scope ? { who: ui.scope.name, text: ui.scope.text, css: "#5ce1ff", year: "The Far Eye" } : ui.card;

  // The names and the sparks hang on the page: the dock these pills sit in is
  // transformed, and "fixed" inside it would mean fixed to the dock.
  const overlay = (
    <>
      {title && !got && !ui.film && !ui.raid && (
        <div className="pointer-events-none fixed inset-x-0 top-[22%] z-30 select-none px-6 text-center text-white" style={{ textShadow: "0 2px 18px rgba(0,10,30,0.9)" }} data-star-title>
          <div className="text-2xl font-extrabold tracking-wide sm:text-4xl">{title.name}</div>
          <div className="mt-1 text-sm text-cyan-100/90 sm:text-base">{title.blurb}</div>
        </div>
      )}
      {got && (
        <div className="pointer-events-none fixed inset-x-0 top-[20%] z-30 select-none px-6 text-center text-white" style={{ textShadow: "0 2px 18px rgba(0,10,30,0.9)" }} data-star-got>
          <div className="text-xs font-bold uppercase tracking-[0.35em]" style={{ color: got.css }}>
            Spark found
          </div>
          <div className="text-3xl font-extrabold sm:text-5xl" style={{ color: got.css }}>
            {got.name}
          </div>
          <div className="mt-1 text-sm sm:text-base">{ui.sparks.length === 6 && !ui.dream ? "That is all six. Go to the Cradle." : got.got}</div>
        </div>
      )}
      {ui.room && !ui.film && !ui.dream && !ui.raid && (
        <div className="pointer-events-auto fixed left-1/2 top-48 z-30 sm:top-32 -translate-x-1/2 select-none" data-star-sparks>
          <button
            type="button"
            onClick={(e) => {
              setOpen((v) => !v);
              blur(e);
            }}
            aria-expanded={open}
            aria-label={`${ui.sparks.length} of 6 sparks. Show hints`}
            className="mx-auto flex items-center gap-2 rounded-full border border-cyan-200/30 px-3 py-2"
            style={glass}
          >
            {SPARKS.map((s) => {
              const on = ui.sparks.includes(s.id);
              return <span key={s.id} className="h-2.5 w-2.5 rounded-full" style={{ background: on ? s.css : "transparent", border: `1.5px solid ${s.css}`, opacity: on ? 1 : 0.55, boxShadow: on ? `0 0 10px ${s.css}` : "none" }} />;
            })}
          </button>
          {open && (
            <ul className="mt-2 w-[min(20rem,88vw)] space-y-1.5 rounded-2xl border border-cyan-200/30 p-3 text-left text-xs text-white" style={glass}>
              {SPARKS.map((s) => (
                <li key={s.id} className="flex gap-2">
                  <span className="w-20 shrink-0 font-bold" style={{ color: s.css }}>
                    {s.name}
                  </span>
                  <span className="text-white/85">{ui.sparks.includes(s.id) ? "Found." : s.hint}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {ui.raid && !ui.film && <RaidHud raid={ui.raid} isTouch={props.isTouch} onFire={props.onFire} />}
      {ui.exhibit && !ui.film && <ExhibitPanel key={ui.exhibit} id={ui.exhibit} onClose={() => props.star.current?.closeExhibit()} />}
      {ui.ideaDesk && !ui.film && <IdeaPanel onLeave={(idea) => props.star.current?.leaveIdea(idea)} onClose={() => props.star.current?.closeDesk()} />}
    </>
  );
  return (
    <>
      {createPortal(overlay, document.body)}
      <div className="pointer-events-auto flex select-none flex-col items-center gap-2" data-star>
        {card && (
          <div className="max-w-[min(34rem,92vw)] rounded-2xl border px-4 py-3 text-white shadow-lg" style={{ ...glass, borderColor: `${card.css}88` }} data-star-card>
            <div className="flex items-baseline gap-2">
              <span className="text-sm font-extrabold" style={{ color: card.css }}>
                {card.who}
              </span>
              {card.year && <span className="text-xs tabular-nums text-white/60">{card.year}</span>}
            </div>
            <div className="mt-0.5 text-sm leading-snug sm:text-[15px]">{card.text}</div>
            {card.who === "Dawn" && ui.dream && (
              <button
                type="button"
                className="mt-2 text-xs text-white/60 underline underline-offset-2 hover:text-white"
                onClick={(e) => {
                  props.star.current?.redream();
                  blur(e);
                }}
              >
                Let it dream of something else
              </button>
            )}
          </div>
        )}
        {ui.choose && (
          <div className="flex flex-wrap justify-center gap-2" data-star-choose>
            {(Object.keys(DREAMS) as Dream[]).map((d) => (
              <button
                key={d}
                type="button"
                onClick={(e) => {
                  props.star.current?.choose(d);
                  blur(e);
                }}
                className="rounded-full border-2 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/10"
                style={{ ...glass, borderColor: DREAMS[d].css }}
              >
                {DREAMS[d].emoji} {DREAMS[d].label}
              </button>
            ))}
          </div>
        )}
        {ui.song && (
          <div className="rounded-full border border-violet-200/40 px-4 py-2 text-sm text-white" style={glass}>
            {ui.song.phase === "show" ? `Round ${ui.song.round} of 3. Watch the lights.` : `Your turn: walk the same steps. ${ui.song.step} of ${ui.song.len}`}
          </div>
        )}
        {ui.stars !== null && !ui.ideaDesk && (
          <div className="rounded-full border border-violet-200/40 px-4 py-2 text-sm text-white" style={glass} data-star-count>
            {ui.stars} ideas in the sky
            {ui.floating ? (props.isTouch ? ". Hold jump to rise, let go to sink." : ". Space rises, C sinks.") : ""}
          </div>
        )}
        {ui.giggles !== null && ui.giggles < GIGGLES && (
          <div className="rounded-full border border-pink-200/40 px-4 py-2 text-sm text-white" style={glass}>
            Giggles {ui.giggles} of {GIGGLES}
            {ui.floating ? (props.isTouch ? ". Hold jump to rise, let go to sink." : ". Space rises, C sinks.") : ""}
          </div>
        )}
        {ui.near && !ui.exhibit && !ui.ideaDesk && (
          <button
            type="button"
            onClick={(e) => {
              props.onAct();
              blur(e);
            }}
            className="glass-panel rounded-full border-2 border-cyan-200/80 px-5 py-2.5 text-sm text-white shadow-[0_0_20px_rgba(92,225,255,0.35)] backdrop-blur-md hover:bg-white/10"
            style={glass}
          >
            {ui.near}
            {props.isTouch ? "" : " (E)"}
          </button>
        )}
      </div>
    </>
  );
}

const fade = (el: HTMLDivElement | null) => void el?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 600, fill: "forwards" });

/** Life versus Death: the bar, the wave, the trigger on a phone, and how it went. */
function RaidHud({ raid, isTouch, onFire }: { raid: RaidUi; isTouch: boolean; onFire: (on: boolean) => void }) {
  const [ouch, setOuch] = useState(0);
  const hits = useRef(raid.hits);
  useEffect(() => {
    if (raid.hits > hits.current) setOuch((n) => n + 1);
    hits.current = raid.hits;
  }, [raid.hits]);
  useEffect(() => () => onFire(false), []); // eslint-disable-line react-hooks/exhaustive-deps
  const { end } = raid;
  const glass = { background: "rgba(6,18,34,0.8)" };
  if (end)
    return (
      <div className="pointer-events-none fixed inset-x-0 top-[24%] z-30 flex select-none justify-center px-4 text-center text-white sm:top-[max(20%,8.5rem)]" data-star-ending>
        <div className="max-w-md rounded-3xl border px-6 py-5" style={{ ...glass, borderColor: `${end.css}99` }}>
          <div className="text-sm font-semibold" style={{ color: end.css }}>
            {end.won ? "Life wins" : "Death wins"}
            {end.fresh ? ", and a new ending" : ""}
          </div>
          <div className="mt-1 text-3xl font-extrabold sm:text-4xl" style={{ color: end.css }}>
            {end.name}
          </div>
          <div className="mt-2 text-sm leading-snug sm:text-base">{end.text}</div>
          <div className="mt-3 text-sm text-white/80">
            They fired {end.shots} shots. {end.hits === 0 ? "None" : end.hits} hit you. You grew {end.mine} {end.mine === 1 ? "flower bed" : "flower beds"}.
          </div>
          <div className="mt-1 text-sm text-white/80">
            Endings seen: {end.found} of {end.of}
          </div>
        </div>
      </div>
    );
  const line =
    raid.phase === "coming"
      ? "Skeletons inbound"
      : raid.dancing
        ? "Dance break. Hold your fire"
        : raid.boss
          ? "The Captain is here"
          : `Wave ${raid.wave} of ${raid.waves}, ${raid.left} to go`;
  const shown = raid.hard ? `Hard mode. ${line}` : line;
  return (
    <>
      {ouch > 0 && <div key={ouch} ref={fade} className="pointer-events-none fixed inset-0 z-20" style={{ background: "radial-gradient(circle, transparent 45%, rgba(170,80,255,0.55))" }} />}
      <div className="pointer-events-none fixed inset-x-0 top-48 z-30 flex select-none flex-col items-center gap-1.5 px-4 text-white sm:top-32" data-star-raid>
        <div className="flex w-[min(30rem,92vw)] items-center gap-3 rounded-full px-4 py-2 text-sm font-bold" style={glass}>
          <span className="text-[#7dffa0]">Life</span>
          <span className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-[#7a3fd0]">
            <span className="absolute inset-y-0 left-0 bg-[#5fe08a] transition-[width] duration-300" style={{ width: `${Math.round(raid.life * 100)}%` }} />
          </span>
          <span className="text-[#c9a2ff]">Death</span>
        </div>
        <div className="rounded-full px-3 py-1 text-sm" style={glass}>
          {shown}
          {raid.crew > 0 && raid.awake < raid.crew ? `. ${raid.crew - raid.awake} Green Hat${raid.crew - raid.awake === 1 ? "" : "s"} napping` : ""}
        </div>
        {raid.armed && !isTouch && raid.wave === 1 && (
          <div className="rounded-full px-3 py-1 text-sm" style={glass}>
            Click a skeleton to spit a seed at it, or hold F
          </div>
        )}
      </div>
      {isTouch && raid.armed && (
        <button
          type="button"
          aria-label="Spit seeds"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            onFire(true);
          }}
          onPointerUp={() => onFire(false)}
          onPointerCancel={() => onFire(false)}
          onContextMenu={(e) => e.preventDefault()}
          className="pointer-events-auto fixed bottom-44 right-5 z-30 h-20 w-20 touch-none select-none rounded-full border-2 border-[#7dffa0] text-sm font-bold text-white active:scale-95"
          style={{ ...glass, WebkitTouchCallout: "none" }}
        >
          Seeds
        </button>
      )}
    </>
  );
}
