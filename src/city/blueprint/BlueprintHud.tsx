/**
 * Planet Blueprint's HUD: the name of a place as you walk in, the box in your
 * hands and where it goes, the prompt for whatever is in reach, a card when
 * somebody speaks, and the first form ever filed. Polls `planet.ui()`; draws
 * nothing when you are elsewhere.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Blueprint, BlueprintUi } from "./index";
import { BUILDS } from "./layout";

export function BlueprintHud(props: { planet: React.MutableRefObject<Blueprint | null>; read: () => BlueprintUi | null; isTouch: boolean; onAct: () => void }) {
  const [ui, setUi] = useState<BlueprintUi | null>(null);
  const [title, setTitle] = useState<{ name: string; blurb: string } | null>(null);
  const last = useRef("");
  const lastZone = useRef<string | null>(null);
  const { read } = props;
  useEffect(() => {
    const id = window.setInterval(() => {
      const u = read();
      const key = u ? JSON.stringify(u) : "";
      if (key === last.current) return;
      last.current = key;
      setUi(u);
      const z = u?.zone ?? null;
      if (z !== lastZone.current) {
        lastZone.current = z;
        if (z && u) setTitle({ name: u.name, blurb: u.blurb });
      }
    }, 140);
    return () => window.clearInterval(id);
  }, [read]);
  useEffect(() => {
    if (!title) return;
    const id = window.setTimeout(() => setTitle(null), 3600);
    return () => window.clearTimeout(id);
  }, [title]);

  const prompt = !!(ui?.near || ui?.card);
  useEffect(() => {
    document.body.classList.toggle("vibe-bp-prompt", prompt);
    return () => document.body.classList.remove("vibe-bp-prompt");
  }, [prompt]);

  if (!ui) return null;
  const glass = { background: "rgba(8,16,44,0.8)" };
  const blur = (e: React.SyntheticEvent<HTMLButtonElement>) => e.currentTarget.blur();
  const shade = { textShadow: "0 2px 18px rgba(0,8,30,0.95)" };
  const overlay = (
    <>
      {title && !ui.got && !ui.form && !ui.slide && (
        <div className="pointer-events-none fixed inset-x-0 top-[22%] z-30 select-none px-6 text-center text-white" style={shade} data-bp-title>
          <div className="text-2xl font-extrabold tracking-wide sm:text-4xl">{title.name}</div>
          <div className="mt-1 text-sm text-blue-100/90 sm:text-base">{title.blurb}</div>
        </div>
      )}
      {ui.got && !ui.form && (
        <div className="pointer-events-none fixed inset-x-0 top-[18%] z-30 select-none px-6 text-center" style={shade} data-bp-got>
          <div className="text-3xl font-extrabold sm:text-5xl" style={{ color: ui.got.css }}>
            {ui.got.title}
          </div>
        </div>
      )}
      {ui.slide && (
        <div className={`pointer-events-none fixed inset-x-0 z-30 select-none text-center text-white ${props.isTouch ? "top-[15.5rem]" : "top-16"}`} style={shade} data-bp-slide>
          <span className="rounded-full px-4 py-2 text-sm font-semibold tabular-nums" style={glass}>
            🪷 {ui.slide.lotus} of {ui.slide.of}
            <span className="mx-2 opacity-40">|</span>
            {ui.slide.mph} mph
            <span className="mx-2 opacity-40">|</span>
            {ui.slide.air ? "Airborne!" : props.isTouch ? "Lean with the stick" : "A and D to lean"}
          </span>
        </div>
      )}
      {ui.form && <FirstForm onClose={() => props.planet.current?.closeForm()} />}
    </>
  );
  return (
    <>
      {createPortal(overlay, document.body)}
      <div className="pointer-events-auto flex select-none flex-col items-center gap-2" data-bp>
        {ui.card && !ui.form && (
          <div className="max-w-[min(34rem,92vw)] rounded-2xl border px-4 py-3 text-white shadow-lg" style={{ ...glass, borderColor: `${ui.card.css}88` }} data-bp-card>
            <div className="text-sm font-extrabold" style={{ color: ui.card.css }}>
              {ui.card.who}
            </div>
            <div className="mt-0.5 text-sm leading-snug sm:text-[15px]">{ui.card.text}</div>
          </div>
        )}
        {ui.zone && !ui.form && !ui.slide && !ui.last && (ui.carrying || (ui.zone === "hall" && !ui.card)) && (
          <div className="flex items-center gap-2 rounded-full px-4 py-2 text-xs text-white/90" style={glass} data-bp-load>
            {ui.carrying && !ui.card ? (
              <span>
                {ui.carrying.emoji} For {ui.carrying.owner}, in {ui.carrying.where}
              </span>
            ) : (
              BUILDS.map((b) => <span key={b.id} className="h-2.5 w-2.5 rounded-full" title={b.name} style={{ background: ui.home.includes(b.id) ? b.css : "transparent", border: `1.5px solid ${b.css}`, opacity: ui.home.includes(b.id) ? 1 : 0.55 }} />)
            )}
          </div>
        )}
        {ui.near && !ui.form && (
          <button
            type="button"
            onClick={(e) => {
              props.onAct();
              blur(e);
            }}
            className="glass-panel rounded-full border-2 border-blue-200/80 px-5 py-2.5 text-sm text-white shadow-[0_0_20px_rgba(90,130,255,0.4)] backdrop-blur-md hover:bg-white/10"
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

/** Form 0: a small chick, a cardboard city, a crayon. */
function FirstForm({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4" onClick={onClose} role="dialog" aria-label="The first form ever filed" data-bp-form>
      <div className="w-[min(30rem,94vw)] -rotate-1 rounded-sm p-5 text-[#2a2822] shadow-2xl" style={{ background: "#f4ecd4", fontFamily: '"Marker Felt","Comic Sans MS","Segoe Print",cursive' }} onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between border-b-2 border-[#8a7f62] pb-1 text-xs" style={{ fontFamily: '"Courier New",monospace' }}>
          <span>FORM 0</span>
          <span>FILED: BEFORE THERE WERE FORMS</span>
        </div>
        <div className="mt-3 text-lg leading-snug">What do you want to build?</div>
        <svg viewBox="0 0 400 210" className="mt-1 w-full" aria-hidden="true">
          <g fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="5">
            <path d="M10 180q95-12 190-3t190-4" stroke="#e0a64a" />
            <path d="M14 192q80-10 150-2" stroke="#e0a64a" strokeWidth="3" />
            <path d="M60 178v-62l24-3 2 64M92 176l-2-96 30-2 3 97M132 174v-48h34l1 49M250 173l-2-70 28-1 2 71M286 172l1-108 32 1v107M328 172l-1-46 30 2 1 44" stroke="#b9793a" />
            <path d="M67 128h9M67 146h9M98 94h9M98 114h9M99 134h9M140 140h9M256 118h9M257 138h9M296 80h10M296 100h10M296 122h10M336 140h9" stroke="#3a66c9" strokeWidth="4" />
            <circle cx="352" cy="36" r="17" stroke="#f0b429" />
            <path d="M352 8v-6M378 36h8M331 17l-6-6M372 55l6 6M326 38h-8" stroke="#f0b429" strokeWidth="4" />
            <ellipse cx="205" cy="146" rx="21" ry="24" stroke="#55606e" />
            <path d="M197 139v1M213 139v1" stroke="#22272e" strokeWidth="6" />
            <path d="M201 148l4 5 5-5M186 142l-14-9M224 142l14-10M198 171v7M212 171v7" stroke="#e8892b" />
            <path d="M200 120l5-9 5 9" stroke="#55606e" strokeWidth="4" />
            <path d="M176 178v-22h17M181 164h2" stroke="#d3a86e" />
          </g>
          <text x="126" y="30" fontSize="17" fill="#c0392b">
            me and Vibey
          </text>
        </svg>
        <div className="text-2xl leading-tight text-[#1c3f86]">A city. With room for everybody.</div>
        <div className="mt-3 flex items-end justify-between">
          <div className="text-xs leading-snug" style={{ fontFamily: '"Courier New",monospace' }}>
            Signed, a very small chick.
            <br />
            They grew up to be the Grand Inspector.
          </div>
          <div className="-rotate-6 rounded border-4 border-[#2b7a43] px-3 py-1 text-3xl font-black text-[#2b7a43]" style={{ fontFamily: "system-ui,sans-serif" }}>
            YES
          </div>
        </div>
        <button type="button" onClick={onClose} className="mt-4 w-full rounded-full bg-[#1c3f86] py-2.5 text-base text-white hover:bg-[#274fa3]">
          Put it back
        </button>
      </div>
    </div>
  );
}
