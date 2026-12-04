/**
 * How Vibey looks, chosen from a popup rather than a row of seven tiny
 * circles (Jack, Dec 4): the sidebar shows one face, the one you have, moving
 * the way it moves in the corner, and a click opens everything there is.
 *
 * Two shelves. Vibey's own looks (his face from the Vibe Life show, the
 * show's Wizard, and the glyphs from the design playground), and "Summon a
 * character": every roster character with a photographed face, as round
 * profile pictures. Lives in the panel's lazy chunk; the launcher only needs
 * `looks.tsx` to draw whichever was picked.
 */
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";

import { CHARACTERS } from "@/lib/characters";
import { CHARACTER_FACES } from "@/lib/characterFaces";
import { LOOKS, LookGlyph, charOf, lookPhoto, setLook, type Look } from "./looks";

/** A look's face on its disc, at any size. */
export function LookFace({ look, size = 32 }: { look: Look; size?: number }) {
  return (
    <span
      className="vbl-ic vbl-mini"
      data-look={look}
      data-photo={lookPhoto(look) ? "" : undefined}
      style={{ width: size, height: size }}
      aria-hidden
    >
      <LookGlyph look={look} />
    </span>
  );
}

export function lookName(look: Look): string {
  const id = charOf(look);
  if (id) return CHARACTERS.find((c) => c.id === id)?.label ?? id;
  return LOOKS.find((l) => l.id === look)?.name ?? "Vibey";
}

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

export function LookPicker({ current, onClose }: { current: Look; onClose: () => void }) {
  const [picked, setPicked] = useState<Look>(current);
  const cast = useMemo(
    () => CHARACTERS.filter((c) => CHARACTER_FACES[c.id]).map((c) => ({ look: `char:${c.id}` as Look, name: c.label })),
    [],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const choose = (look: Look) => {
    setPicked(look);
    setLook(look);
    // Long enough to see the new face pop in the preview, then out of the way.
    window.setTimeout(onClose, 260);
  };

  const tile = (look: Look, name: string, size: number) => (
    <button
      key={look}
      type="button"
      role="radio"
      aria-checked={picked === look}
      onClick={() => choose(look)}
      title={name}
      className={`vbl group flex flex-col items-center gap-1 rounded-xl p-1.5 transition-colors ${
        picked === look ? "bg-white/15 ring-2 ring-white/80" : "hover:bg-white/[0.07]"
      }`}
      style={{ position: "static", animation: "none" }}
    >
      <LookFace look={look} size={size} />
      <span className="w-full truncate text-center text-[10.5px] leading-tight text-white/70 group-hover:text-white">{name}</span>
    </button>
  );

  return createPortal(
    <div
      className="fixed inset-0 z-[10000]"
      onClick={onClose}
      onKeyDown={stop}
      onKeyUp={stop}
      onPointerDown={stop}
      onWheel={stop}
    >
      <div
        role="dialog"
        aria-label="How Vibey looks"
        onClick={stop}
        className="vlp-in absolute right-3 top-14 flex max-h-[min(78vh,640px)] w-[min(360px,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#12142a] text-white shadow-2xl"
      >
        <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
          <span className="vbl" style={{ position: "static", animation: "none" }}>
            <LookFace key={picked} look={picked} size={48} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] uppercase tracking-wider text-white/45">Vibey looks like</div>
            <div className="truncate text-sm font-semibold">{lookName(picked)}</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-2 py-1 text-white/60 hover:bg-white/10 hover:text-white"
            aria-label="Close"
          >
            ✕
          </button>
        </div>
        <div className="overflow-y-auto overscroll-contain px-3 pb-4 pt-3">
          <div className="mb-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider text-white/45">Vibey</div>
          <div className="grid grid-cols-4 gap-1" role="radiogroup" aria-label="Vibey's looks">
            {LOOKS.map((l) => tile(l.id, l.name, 44))}
          </div>
          <div className="mb-1.5 mt-4 flex items-baseline justify-between px-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-white/45">Summon a character</span>
            <span className="text-[10.5px] text-white/35">{cast.length}</span>
          </div>
          <div className="grid grid-cols-5 gap-1" role="radiogroup" aria-label="Characters">
            {cast.map((c) => tile(c.look, c.name, 40))}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
