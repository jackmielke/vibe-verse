/**
 * The Life Star's HUD. Outside it is one pill by the Life Lift's pad. Inside:
 * the name of a room as you walk in, six small lights for the sparks, the
 * prompt for whatever is in reach, and a card when somebody (or something)
 * speaks. Polls `star.ui()`; draws nothing at all when you are elsewhere.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { LifeStar, StarUi } from "./index";
import { DREAMS, GIGGLES, SPARKS, type Dream } from "./layout";

export function LifeStarHud(props: { star: React.MutableRefObject<LifeStar | null>; read: () => StarUi | null; isTouch: boolean; onAct: () => void }) {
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
  const card = ui.scope ? { who: ui.scope.name, text: ui.scope.text, css: "#5ce1ff", year: "The Far Eye" } : ui.card;

  // The names and the sparks hang on the page: the dock these pills sit in is
  // transformed, and "fixed" inside it would mean fixed to the dock.
  const overlay = (
    <>
      {title && !got && !ui.film && (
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
      {ui.room && !ui.film && !ui.dream && (
        <div className="pointer-events-auto fixed left-1/2 top-16 z-30 -translate-x-1/2 select-none" data-star-sparks>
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
            {card.who === "Wink" && ui.dream && (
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
        {ui.giggles !== null && ui.giggles < GIGGLES && (
          <div className="rounded-full border border-pink-200/40 px-4 py-2 text-sm text-white" style={glass}>
            Giggles {ui.giggles} of {GIGGLES}
            {ui.floating ? (props.isTouch ? ". Hold jump to rise, let go to sink." : ". Space rises, C sinks.") : ""}
          </div>
        )}
        {ui.near && (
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
