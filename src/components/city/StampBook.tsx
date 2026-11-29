/** The Vibe World stamp book: every place, collected or still to find. */
import { STAMPS, type StampId } from "@/city/stamps";

export function StampBook(props: { got: StampId[]; onClose: () => void }) {
  const got = new Set(props.got);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={props.onClose} data-testid="stamp-book">
      <div className="glass-panel rounded-3xl p-5 w-full max-w-lg max-h-[85dvh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-1">
          <h2 className="font-heading text-lg font-semibold">🗺️ Vibe World stamps</h2>
          <button onClick={props.onClose} className="rounded-full px-3 py-1 text-sm hover:bg-white/10" aria-label="Close">
            ✕
          </button>
        </div>
        <p className="text-xs text-muted-foreground mb-4">
          {got.size} of {STAMPS.length} collected. Go somewhere new and it stamps itself.
        </p>
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
          {STAMPS.map((s, i) => {
            const have = got.has(s.id);
            return (
              <div
                key={s.id}
                title={have ? s.name : s.hint}
                className={`aspect-square rounded-2xl border-2 border-dashed flex flex-col items-center justify-center text-center p-1.5 ${
                  have ? "border-amber-300/80 bg-amber-200/10" : "border-white/15 bg-white/5"
                }`}
                style={have ? { transform: `rotate(${((i * 37) % 9) - 4}deg)` } : undefined}
              >
                <div className={`text-3xl ${have ? "" : "grayscale opacity-30"}`}>{s.emoji}</div>
                <div className={`mt-1 text-[11px] leading-tight font-semibold ${have ? "text-amber-100" : "text-white/40"}`}>{have ? s.name : "?"}</div>
                {!have && <div className="text-[9px] leading-tight text-white/40 mt-0.5">{s.hint}</div>}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
