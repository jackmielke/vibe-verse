/**
 * Chinatown's HUD: the E prompt (order, fortune cookie, drum), Auntie Mei's
 * dim sum menu, the fortune cookie card, and a small banner while the dragon
 * dances. It polls `chinatown.ui()` itself, so City.tsx only mounts it.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Chinatown, ChinatownUi } from "./index";

export function ChinatownHud(props: {
  chinatown: React.MutableRefObject<Chinatown | null>;
  isTouch: boolean;
  onAct: () => void;
}) {
  const [ui, setUi] = useState<ChinatownUi | null>(null);
  const [cracked, setCracked] = useState(false);
  const lastKey = useRef("");
  useEffect(() => {
    let id = 0;
    const tick = () => {
      const ct = props.chinatown.current;
      const u = ct?.ui() ?? null;
      // The banner only shows on the avenue, near enough to see the dragon.
      const show = u && (u.near || u.mode !== "walk" || u.dance.on) ? u : null;
      const key = show ? JSON.stringify({ ...show, dance: { on: show.dance.on } }) : "";
      if (key !== lastKey.current) {
        lastKey.current = key;
        setUi(show);
      }
      id = window.setTimeout(tick, 250);
    };
    tick();
    return () => window.clearTimeout(id);
  }, [props.chinatown]);

  // The cookie cracks open a moment after the card appears.
  const fortuneText = ui?.fortune?.text ?? "";
  useEffect(() => {
    setCracked(false);
    if (!fortuneText) return;
    const t = window.setTimeout(() => setCracked(true), 650);
    return () => window.clearTimeout(t);
  }, [fortuneText]);

  // Number keys order from the menu; Escape closes a card.
  const uiRef = useRef(ui);
  uiRef.current = ui;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const u = uiRef.current;
      if (!u || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (u.mode === "menu" && u.menu) {
        const n = Number(e.key);
        if (n >= 1 && n <= u.menu.length) {
          e.preventDefault();
          props.chinatown.current?.order(u.menu[n - 1].id);
        }
      }
      if (e.key === "Escape" && u.mode !== "walk") props.chinatown.current?.closeUi();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [props.chinatown]);

  const near = ui?.near ?? null;
  const prompt = (
    <div className="flex flex-col items-center gap-2" data-chinatown>
      {ui?.dance.on && ui.mode === "walk" && (
        <div className="glass-panel backdrop-blur-md rounded-2xl px-4 py-1.5 text-center border border-amber-300/50 text-white pointer-events-none" style={{ background: "rgba(120,16,14,0.62)" }}>
          <div className="text-[10px] uppercase tracking-[0.2em] text-amber-200">🐉 The dragon is dancing on the avenue</div>
        </div>
      )}
      {near && ui?.mode === "walk" && (
        <button
          onClick={(e) => {
            props.onAct();
            e.currentTarget.blur();
          }}
          className="glass-panel backdrop-blur-md rounded-full px-5 py-2.5 text-sm text-white border-2 border-amber-300/80 hover:bg-white/10 shadow-[0_0_24px_rgba(255,180,80,0.4)]"
          style={{ background: "rgba(120,16,14,0.62)" }}
        >
          {near.emoji} {near.label}
          {props.isTouch ? "" : " (E)"}
        </button>
      )}
    </div>
  );

  if (!ui) return null;
  if (ui.mode === "walk") return prompt;

  const close = () => props.chinatown.current?.closeUi();
  const card = "glass-panel backdrop-blur-md rounded-3xl border-2 border-amber-300/80 text-white shadow-[0_0_40px_rgba(255,180,80,0.35)] w-full";
  const cardBg = { background: "rgba(92,14,12,0.86)" };

  return createPortal(
    <div className="fixed inset-0 z-[55] flex items-center justify-center p-4 pointer-events-none select-none">
      {ui.mode === "menu" && ui.menu && (
        <div className={`${card} max-w-[24rem] px-5 py-4 pointer-events-auto`} style={cardBg}>
          <div className="text-center">
            <div className="text-[11px] uppercase tracking-[0.25em] text-amber-200">翠燈點心</div>
            <div className="text-lg font-bold">Jade Lantern Dim Sum</div>
            <div className="text-xs text-white/70">Pick something and Auntie Mei brings it to your table.</div>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-1.5">
            {ui.menu.map((d, i) => (
              <button
                key={d.id}
                onClick={(e) => {
                  props.chinatown.current?.order(d.id);
                  e.currentTarget.blur();
                }}
                className="flex items-center gap-3 rounded-xl px-3 py-2 text-left border border-amber-200/30 hover:bg-white/10"
              >
                <span className="text-xl">{d.emoji}</span>
                <span className="flex-1">
                  <span className="text-sm font-semibold">{d.name}</span>
                  <span className="text-xs text-amber-200/90 ml-2">{d.zh}</span>
                </span>
                {!props.isTouch && <span className="text-[11px] text-white/45">{i + 1}</span>}
              </button>
            ))}
          </div>
          {ui.served && (
            <div className="mt-3 rounded-xl bg-black/25 px-3 py-2 text-xs text-amber-50">
              <span className="font-semibold text-amber-200">Auntie Mei: </span>
              {ui.served.line}
            </div>
          )}
          <div className="mt-3 flex items-center justify-between text-[11px] text-white/60">
            <span>Dishes so far: {ui.eaten}</span>
            <button onClick={close} className="rounded-full px-4 py-1.5 text-xs border border-white/40 hover:bg-white/10 text-white">
              Done{props.isTouch ? "" : " (E)"}
            </button>
          </div>
        </div>
      )}
      {ui.mode === "fortune" && ui.fortune && (
        <div className={`${card} max-w-[22rem] px-6 py-5 text-center pointer-events-auto`} style={cardBg}>
          <div className="text-[11px] uppercase tracking-[0.25em] text-amber-200">{ui.fortune.from === "bill" ? "With the bill" : "Fresh from Mr. Chan's alley"}</div>
          <div className="text-5xl mt-2 transition-transform duration-500" style={{ transform: cracked ? "rotate(-18deg) scale(0.9)" : "rotate(0deg) scale(1.1)" }}>
            🥠
          </div>
          <div
            className="mx-auto mt-3 rounded-md bg-[#fbf6ea] text-[#3a2418] px-4 py-3 text-sm leading-snug shadow-inner transition-all duration-500"
            style={{ opacity: cracked ? 1 : 0, transform: cracked ? "translateY(0)" : "translateY(-8px)", fontFamily: "Georgia, 'Times New Roman', serif" }}
          >
            {ui.fortune.text}
            <div className="mt-2 text-[11px] tracking-wider text-[#a3241b]">Lucky numbers {ui.fortune.numbers.join("  ")}</div>
          </div>
          <div className="mt-2 text-xs text-amber-100 h-4">{cracked ? (ui.fortune.coins > 0 ? `+${ui.fortune.coins} ✦` : "No more coins from cookies today, the fortunes are still free.") : ""}</div>
          <button
            onClick={(e) => {
              close();
              e.currentTarget.blur();
            }}
            className="mt-3 rounded-full px-5 py-2 text-xs border border-white/40 hover:bg-white/10"
          >
            Keep it{props.isTouch ? "" : " (E)"}
          </button>
        </div>
      )}
    </div>,
    document.body,
  );
}
