/**
 * The Glass Jungle's HUD: the name of a place as you walk in, the Jungle Log
 * count while you are inside, and a card when you find an animal. Polls
 * `jungle.ui()`; draws nothing when you are elsewhere.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { JungleUi } from "./index";

export function JungleHud(props: { read: () => JungleUi | null }) {
  const [ui, setUi] = useState<JungleUi | null>(null);
  const [title, setTitle] = useState<{ name: string; blurb: string } | null>(null);
  const last = useRef("");
  const lastName = useRef<string | null>(null);
  const { read } = props;
  useEffect(() => {
    const id = window.setInterval(() => {
      const u = read();
      const key = u ? JSON.stringify(u) : "";
      if (key === last.current) return;
      last.current = key;
      setUi(u);
      const n = u?.zone ? u.name : null;
      if (n !== lastName.current) {
        lastName.current = n;
        if (n && u) setTitle({ name: u.name, blurb: u.blurb });
      }
    }, 160);
    return () => window.clearInterval(id);
  }, [read]);
  useEffect(() => {
    if (!title) return;
    const id = window.setTimeout(() => setTitle(null), 3800);
    return () => window.clearTimeout(id);
  }, [title]);

  if (!ui) return null;
  const shade = { textShadow: "0 2px 18px rgba(0,20,8,0.95)" };
  const glass = { background: "rgba(10,34,20,0.82)" };
  return createPortal(
    <>
      {title && !ui.card && (
        <div className="pointer-events-none fixed inset-x-0 top-[22%] z-30 select-none px-6 text-center text-white" style={shade} data-jungle-title>
          <div className="text-2xl font-extrabold tracking-wide sm:text-4xl">{title.name}</div>
          <div className="mt-1 text-sm text-emerald-100/90 sm:text-base">{title.blurb}</div>
        </div>
      )}
      {ui.zone && ui.zone !== "bridge" && (
        <div className="pointer-events-none fixed left-1/2 top-[116px] z-30 -translate-x-1/2 select-none" data-jungle-log>
          <span className="rounded-full px-3 py-1.5 text-xs font-semibold text-emerald-50 tabular-nums sm:text-sm" style={glass}>
            🌿 Jungle Log {ui.seen} of {ui.of}
          </span>
        </div>
      )}
      {ui.card && (
        <div className="pointer-events-none fixed inset-x-0 top-[150px] z-30 flex select-none justify-center px-4" data-jungle-card>
          <div className="max-w-[min(30rem,92vw)] rounded-2xl border border-emerald-300/40 px-4 py-3 text-white shadow-lg" style={glass}>
            <div className="text-base font-bold sm:text-lg">
              <span className="mr-2">{ui.card.emoji}</span>
              {ui.card.title}
            </div>
            <div className="mt-1 text-sm leading-snug text-emerald-50/90">{ui.card.text}</div>
          </div>
        </div>
      )}
    </>,
    document.body,
  );
}
