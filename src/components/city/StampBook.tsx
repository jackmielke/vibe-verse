/** The Vibe World stamp book: every place, collected or still to find.
 *
 *  Portalled to document.body: it is opened from /city's chip row, and a
 *  `fixed` overlay rendered inside that row is positioned against the row
 *  (backdrop-filter makes it a containing block), so the panel's top ended up
 *  above the window, under the chips. On the body it is a real full-window
 *  overlay above everything, and the card scrolls inside whatever height
 *  the window has. */
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { STAMPS, type StampId } from "@/city/stamps";

export function StampBook(props: { got: StampId[]; onClose: () => void }) {
  const got = new Set(props.got);
  const { onClose } = props;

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

  const book = (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/60 p-3 sm:p-4"
      style={{
        paddingTop: "max(0.75rem, env(safe-area-inset-top))",
        paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))",
      }}
      onClick={onClose}
      data-testid="stamp-book"
    >
      <div
        className="glass-panel rounded-3xl w-full max-w-lg max-h-full flex flex-col overflow-hidden shadow-2xl"
        style={{ background: "hsl(216 40% 12% / 0.96)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pt-4 pb-3 border-b border-white/10 shrink-0">
          <div className="flex items-center justify-between">
            <h2 className="font-heading text-lg font-semibold">🗺️ Vibe World stamps</h2>
            <button onClick={onClose} className="rounded-full px-3 py-1 text-sm hover:bg-white/10" aria-label="Close">
              ✕
            </button>
          </div>
          <p className="text-xs text-white/70 mt-0.5">
            {got.size} of {STAMPS.length} collected. Go somewhere new and it stamps itself.
          </p>
        </div>
        <div className="overflow-y-auto overscroll-contain px-4 sm:px-5 py-4 min-h-0">
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
            {STAMPS.map((s, i) => {
              const have = got.has(s.id);
              return (
                <div
                  key={s.id}
                  title={have ? s.name : s.hint}
                  className={`aspect-square rounded-2xl border-2 border-dashed flex flex-col items-center justify-center text-center p-1.5 ${
                    have ? "border-amber-300/80 bg-amber-200/10" : "border-white/25 bg-white/[0.06]"
                  }`}
                  style={have ? { transform: `rotate(${((i * 37) % 9) - 4}deg)` } : undefined}
                >
                  <div className={`text-3xl ${have ? "" : "grayscale opacity-50"}`}>{s.emoji}</div>
                  <div className={`mt-1 text-[11px] leading-tight font-semibold ${have ? "text-amber-100" : "text-white/70"}`}>
                    {have ? s.name : "?"}
                  </div>
                  {!have && <div className="text-[10px] leading-snug text-white/75 mt-0.5">{s.hint}</div>}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
  return typeof document === "undefined" ? book : createPortal(book, document.body);
}
