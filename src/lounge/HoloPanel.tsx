/**
 * The words round the map on the table: where to, what you have picked, and
 * the way there. The map itself is holo.ts; this only asks it for things.
 */
import { useMemo, useRef, useState } from "react";
import type { DeskInfo } from "./def";
import { HOLO_PLACES, findPlaces } from "./holoMap";
import { Btn } from "./ui";

const SERIF = "'Cormorant Garamond', 'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif";
const GLASS = { background: "rgba(7,14,22,.72)", border: "1px solid rgba(160,214,255,.2)", backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)", color: "#e6f3ff" } as const;
const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9fd4ff]";

interface Props { phone: boolean; info: DeskInfo; onPick(id: string): void; onWhole(): void; onClose(): void; onTravel?(spawn: string): void }

export function HoloPanel({ phone, info, onPick, onWhole, onClose, onTravel }: Props) {
  const [q, setQ] = useState(""); const [open, setOpen] = useState(false); const [on, setOn] = useState(0); const field = useRef<HTMLInputElement>(null);
  const found = useMemo(() => findPlaces(q), [q]); const place = info.pick ? HOLO_PLACES.find((p) => p.id === info.pick) : undefined;
  const choose = (id: string) => { onPick(id); setQ(""); setOn(0); setOpen(false); field.current?.blur(); };
  const step = (n: number) => { const i = Math.max(0, Math.min(found.length - 1, on + n)); setOn(i); document.getElementById(`holo-${found[i]?.id}`)?.scrollIntoView({ block: "nearest" }); };
  return (
    <>
      <div className="absolute" style={{ top: "max(14px, env(safe-area-inset-top))", left: phone ? 72 : "50%", right: phone ? 92 : undefined, width: phone ? undefined : 340, transform: phone ? undefined : "translateX(-50%)", zIndex: 3 }}>
        <input ref={field} value={q} placeholder="Where to?" aria-label="Find a place on the map" role="combobox" aria-expanded={open} aria-controls="holo-places" aria-activedescendant={open && found[on] ? `holo-${found[on].id}` : undefined} autoComplete="off" spellCheck={false}
          onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onChange={(e) => { setQ(e.target.value); setOn(0); setOpen(true); }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); step(e.key === "ArrowDown" ? 1 : -1); }
            else if (e.key === "Enter" && found[on]) { e.preventDefault(); choose(found[on].id); }
            else if (e.key === "Escape") { setQ(""); field.current?.blur(); }
          }}
          className={`w-full rounded-full px-5 placeholder:text-[#a9c6dd] ${FOCUS}`} style={{ ...GLASS, height: 42, fontSize: 16 }} />
        {open && (
          <div id="holo-places" role="listbox" aria-label="Places" className="mt-2 overflow-y-auto rounded-2xl p-1.5" style={{ ...GLASS, background: "rgba(7,14,22,.9)", maxHeight: phone ? "38vh" : "min(420px, 54vh)", overscrollBehavior: "contain", ...(phone ? { marginLeft: -58, marginRight: -78 } : {}) }}>
            {found.map((p, i) => (
              // Pointer down would take the field's focus and shut the list before the click lands.
              <button key={p.id} id={`holo-${p.id}`} type="button" role="option" aria-selected={i === on} tabIndex={-1} onPointerDown={(e) => { if (e.pointerType === "mouse") e.preventDefault(); }} onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setOn(i)} onClick={() => choose(p.id)}
                className="block w-full rounded-xl px-3.5 text-left text-[15px]" style={{ minHeight: 40, background: i === on ? "rgba(140,205,255,.18)" : "transparent" }}>{p.name}</button>
            ))}
            {!found.length && <div className="px-3.5 py-3 text-sm" style={{ color: "#a9c6dd" }}>No place by that name on the map.</div>}
          </div>
        )}
      </div>
      <div className="absolute" style={{ top: "max(14px, env(safe-area-inset-top))", right: 14, zIndex: 3 }}><Btn tight={phone} title="Close the map (Esc)" onClick={onClose}>{phone ? "Close" : "Close the map"}</Btn></div>
      {!info.ready && <div role="status" className="absolute inset-x-0 text-center text-sm" style={{ bottom: phone ? 60 : 40, color: "#cfe6f8", textShadow: "0 1px 8px rgba(0,0,0,.8)" }}>Drawing the city</div>}
      {info.ready && place && !(phone && open) && (
        <div key={place.id} className="absolute rounded-2xl" style={{ ...GLASS, left: phone ? 14 : 24, bottom: phone ? "max(14px, env(safe-area-inset-bottom))" : 24, width: phone ? "calc(100vw - 28px)" : 350, padding: phone ? "14px 16px 16px" : "16px 20px 18px" }}>
          <div style={{ fontFamily: SERIF, fontSize: phone ? 26 : 30, lineHeight: 1.05 }}>{place.name}</div>
          <p className="mt-1.5 text-[15px] leading-snug" style={{ color: "#c3d9ea", textWrap: "pretty" }}>{place.line}</p>
          <div className="mt-3.5 flex gap-2">{onTravel && <Btn strong onClick={() => onTravel(place.spawn)}>Go there</Btn>}<Btn onClick={onWhole}>Whole map</Btn></div>
        </div>
      )}
      {info.ready && !place && !open && (
        <div className="pointer-events-none absolute left-1/2 whitespace-nowrap rounded-full px-4 py-2 text-sm" style={{ transform: "translateX(-50%)", bottom: phone ? "max(18px, env(safe-area-inset-bottom))" : 18, color: "#dcedfa", background: "rgba(7,14,22,.62)" }}>
          {phone ? "Drag to spin, pinch to get closer, tap a place" : "Drag to spin, scroll to get closer, click a place"}
        </div>
      )}
      {info.ready && !place && !info.home && !open && <div className="absolute left-1/2" style={{ transform: "translateX(-50%)", bottom: 66 }}><Btn onClick={onWhole}>Whole map</Btn></div>}
    </>
  );
}
