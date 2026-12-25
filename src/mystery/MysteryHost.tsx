/**
 * The First Drawing's journal, over any page. A place that hands over a piece
 * calls `findPiece`; this answers with the piece, front and back, and keeps the
 * journal: the drawing as far as it goes, and where the rest might be.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Drawing } from "./Drawing";
import { MYSTERY_EVENT, PIECES, WHOLE, complete, findPiece, hints, load, openJournal, piece, resetMystery, type MysteryEventDetail, type MysteryState, type PieceId } from "./firstDrawing";

const HAND = '"Marker Felt","Comic Sans MS","Segoe Print",cursive';
const NEAT = '"Courier New", ui-monospace, monospace';
const quarters = (s: MysteryState) => PIECES.filter((p) => s.found.includes(p.id)).map((p) => p.quarter);

function chime(whole: boolean) {
  try {
    const A = (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext); const c = new A(); const g = c.createGain(); g.gain.value = 0.0001; g.connect(c.destination);
    const notes = whole ? [523.25, 659.25, 783.99, 1046.5] : [659.25, 987.77];
    notes.forEach((f, i) => { const o = c.createOscillator(); o.type = "triangle"; o.frequency.value = f; const e = c.createGain(); const t = c.currentTime + i * 0.13; e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.12, t + 0.02); e.gain.exponentialRampToValueAtTime(0.0001, t + 1.1); o.connect(e).connect(c.destination); o.start(t); o.stop(t + 1.2); });
    window.setTimeout(() => c.close(), 2200);
  } catch { /* no sound is fine */ }
}

export default function MysteryHost() {
  const [state, setState] = useState<MysteryState>(load);
  const [found, setFound] = useState<PieceId | null>(null);
  const [journal, setJournal] = useState(false);
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<MysteryEventDetail>).detail; const s = load(); setState(s);
      if (d?.kind === "found" && d.id) { if (document.pointerLockElement) document.exitPointerLock(); setFound(d.id); setJournal(false); chime(complete(s)); }
      if (d?.kind === "open") { if (document.pointerLockElement) document.exitPointerLock(); setFound(null); setJournal(true); }
    };
    window.addEventListener(MYSTERY_EVENT, on);
    // For scripts (scripts/mystery-check.mjs): read it, find a piece, start again.
    const w = window as unknown as { __mystery?: unknown }; w.__mystery = { state: load, find: findPiece, reset: () => { resetMystery(); setState(load()); setFound(null); setJournal(false); }, journal: openJournal };
    return () => { window.removeEventListener(MYSTERY_EVENT, on); delete w.__mystery; };
  }, []);
  useEffect(() => {
    if (!found && !journal) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" || (found && (e.key === "e" || e.key === "E" || e.key === "Enter"))) { e.preventDefault(); e.stopPropagation(); setFound(null); setJournal(false); } };
    window.addEventListener("keydown", k, true); return () => window.removeEventListener("keydown", k, true);
  }, [found, journal]);
  if (!found && !journal) return null;
  const whole = complete(state); const close = () => { setFound(null); setJournal(false); };
  const p = found ? piece(found) : null;

  return createPortal(
    <div className="fixed inset-0 flex items-center justify-center p-3" style={{ zIndex: 96, background: "rgba(8,6,4,.62)", backdropFilter: "blur(2px)" }} onClick={close} role="dialog" aria-label={WHOLE.title} data-mystery={found ? "found" : "journal"}>
      <div className="relative w-[min(34rem,96vw)] max-h-[94vh] overflow-y-auto rounded-md p-5 shadow-2xl" style={{ background: "#efe6cd", color: "#2a2620", transform: "rotate(-.6deg)" }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-baseline justify-between border-b border-[#b9ab86] pb-1.5" style={{ fontFamily: NEAT }}>
          <span className="text-xs uppercase tracking-[.18em]">{WHOLE.title}</span>
          <span className="text-xs">{state.found.length} of {PIECES.length}</span>
        </div>
        {p && <div className="mt-3 text-[15px] leading-snug" style={{ fontFamily: "Georgia, serif" }}>{p.found}</div>}
        <Drawing have={found && !whole ? [piece(found).quarter, ...quarters(state).filter((q) => q !== piece(found).quarter)] : quarters(state)} className="mt-2 w-full" />
        {p && (
          <div className="mt-1 rounded-sm px-3 py-2 text-[13.5px] leading-snug" style={{ fontFamily: NEAT, background: "#e4d8b8", transform: "rotate(.5deg)" }}>
            <div className="mb-0.5 text-[10.5px] uppercase tracking-[.16em] text-[#7a6c4c]">On the back</div>
            {p.back}
          </div>
        )}
        {whole && (
          <div className="mt-3 text-[19px] leading-snug text-[#1c3f86]" style={{ fontFamily: HAND }}>{WHOLE.reveal}</div>
        )}
        {journal && (
          <ul className="mt-3 space-y-2 text-[13.5px]" style={{ fontFamily: "Georgia, serif" }}>
            {PIECES.map((q) => {
              const got = state.found.includes(q.id); const hinted = hints(state).includes(q);
              return (
                <li key={q.id} className="flex gap-2 leading-snug">
                  <span aria-hidden className="w-5 shrink-0 text-center">{got ? "✓" : "?"}</span>
                  <span>{got ? <><b>{q.place}.</b> <span style={{ fontFamily: NEAT, fontSize: 12.5 }}>{q.back}</span></> : hinted ? <span className="italic">{q.hint}</span> : <span className="italic text-[#8a7d5e]">A piece still missing. Somewhere nobody goes.</span>}</span>
                </li>
              );
            })}
          </ul>
        )}
        {!state.found.length && journal && <div className="mt-3 text-sm italic">Nothing yet. Somebody tore up a drawing and hid the pieces where nobody goes.</div>}
        <div className="mt-4 flex gap-2">
          {found && <button type="button" onClick={() => { setFound(null); setJournal(true); }} className="flex-1 rounded-full border border-[#1c3f86] py-2 text-sm text-[#1c3f86] hover:bg-[#1c3f86]/10">Open the journal</button>}
          <button type="button" onClick={close} className="flex-1 rounded-full bg-[#1c3f86] py-2 text-sm text-white hover:bg-[#274fa3]" autoFocus>{found ? "Keep it" : "Close"}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
