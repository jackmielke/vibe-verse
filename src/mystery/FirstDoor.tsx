/**
 * The round door on Vibe Island, as something you can use: a button and E when
 * you stand at it. Before the drawing is whole it is only crayon; after, it
 * opens The Attic over the paused city (src/attic, run by the lounge's engine).
 */
import { Suspense, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { hushWorldAudio } from "@/lib/audioSafety";
import { safeLazy } from "@/lib/safeLazy";
import { MYSTERY_EVENT, WHOLE, complete, load, markVisited, openJournal } from "./firstDrawing";
import type { FirstDoorWorld } from "./islandDoor";

const Rooms = safeLazy(() => import("@/lounge/Rooms"));

interface Props {
  world: React.MutableRefObject<FirstDoorWorld | null>;
  player: React.MutableRefObject<{ x: number; y: number; z: number } | null>;
  /** Hold the city still while the room is open. */ onPause(paused: boolean): void;
  /** Nothing else is on screen that this would sit on top of. */ show: boolean;
}

export function FirstDoor({ world, player, onPause, show }: Props) {
  const [near, setNear] = useState(false); const [whole, setWhole] = useState(complete); const [inside, setInside] = useState(false); const [line, setLine] = useState<string | null>(null);
  const go = useNavigate(); const pause = useRef(onPause); pause.current = onPause; const lineT = useRef(0);

  useEffect(() => {
    const sync = () => { const w = complete(load()); setWhole(w); world.current?.setOpen(w); };
    sync(); window.addEventListener(MYSTERY_EVENT, sync); window.addEventListener("storage", sync);
    const t0 = performance.now(); let shown: FirstDoorWorld | null = null;
    const id = window.setInterval(() => { const w = world.current, p = player.current; if (!w) return; if (w !== shown) { shown = w; w.setOpen(complete(load())); } w.update((performance.now() - t0) / 1000); const n = !!p && w.near(p); setNear((v) => (v === n ? v : n)); }, 100);
    return () => { window.removeEventListener(MYSTERY_EVENT, sync); window.removeEventListener("storage", sync); clearInterval(id); };
  }, [world, player]);
  useEffect(() => { world.current?.setOpen(whole); }, [whole, world]);

  const use = useRef<() => void>(() => {});
  use.current = () => {
    if (whole) { if (document.pointerLockElement) document.exitPointerLock(); markVisited(); setInside(true); return; }
    const found = load().found.length; setLine(found ? `${WHOLE.painted} The drawing has ${found} of 4 pieces.` : WHOLE.painted); clearTimeout(lineT.current); lineT.current = window.setTimeout(() => setLine(null), 4200);
  };
  useEffect(() => {
    if (!near || inside || !show) return;
    const onKey = (e: KeyboardEvent) => { if (e.repeat || (e.key !== "e" && e.key !== "E") || e.metaKey || e.ctrlKey) return; const t = e.target as HTMLElement | null; if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return; e.preventDefault(); e.stopImmediatePropagation(); use.current(); };
    window.addEventListener("keydown", onKey, true); return () => window.removeEventListener("keydown", onKey, true);
  }, [near, inside, show]);
  useEffect(() => () => clearTimeout(lineT.current), []);

  useEffect(() => {
    if (!inside) return; pause.current(true); hushWorldAudio("attic", true);
    return () => { hushWorldAudio("attic", false); pause.current(false); };
  }, [inside]);

  if (inside) return createPortal(
    <Suspense fallback={<div className="fixed inset-0 z-[80]" style={{ background: "#0b0806" }} />}>
      <Rooms first="attic" over leaveLabel="Back to Vibe Island" onLeave={() => setInside(false)} onTravel={(spawn) => { setInside(false); go(`/city?spawn=${spawn}`); }} />
    </Suspense>,
    document.body,
  );
  if (!show) return null;
  return (
    <>
      {near && (
        <div className="fixed left-1/2 -translate-x-1/2 z-[60] flex flex-col items-center gap-2" style={{ bottom: "max(150px, calc(env(safe-area-inset-bottom) + 150px))" }}>
          <button data-testid="first-door" onClick={() => use.current()} className="rounded-full px-5 py-2.5 text-sm font-semibold shadow-lg" style={{ background: whole ? "#2f5fb8" : "rgba(20,16,12,.78)", color: "#fff", border: "1px solid rgba(255,255,255,.25)" }}>
            {whole ? `🚪 ${WHOLE.door}` : "🖍️ Look at the round door"} <span className="opacity-60 ml-1">E</span>
          </button>
          {!whole && load().found.length > 0 && <button onClick={() => openJournal()} className="text-xs underline opacity-80" style={{ color: "#fff", textShadow: "0 1px 3px #000" }}>Open the journal</button>}
        </div>
      )}
      {line && <div className="fixed left-1/2 -translate-x-1/2 z-[61] max-w-md rounded-xl px-4 py-3 text-sm text-center" style={{ bottom: 210, background: "rgba(20,16,12,.85)", color: "#f4ead8" }}>{line}</div>}
    </>
  );
}
