/**
 * The buttons over the world while you place a design: turn it, size it,
 * put it down or walk away. Mounted once in App and silent until a world's
 * placer says something is being placed (see placement.ts).
 */
import { usePlacing } from "./placement";

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

export default function PlacementHud() {
  const p = usePlacing();
  if (!p) return null;

  const btn =
    "flex h-10 min-w-10 items-center justify-center rounded-lg bg-white/10 px-2 text-base font-semibold text-white hover:bg-white/20 active:scale-95 disabled:opacity-40";

  return (
    <div
      className="pointer-events-auto fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-[10000] w-[min(440px,calc(100vw-1.5rem))] -translate-x-1/2 rounded-2xl border border-emerald-200/25 bg-[#0b0d18]/90 p-3 text-white shadow-2xl backdrop-blur max-sm:bottom-[9.5rem]"
      onPointerDown={stop}
      onMouseDown={stop}
      onClick={stop}
      onTouchStart={stop}
      onWheel={stop}
      role="dialog"
      aria-label={`Placing ${p.name}`}
      data-placement-hud=""
    >
      {p.done ? (
        <div className="py-2 text-center text-sm">
          <span aria-hidden>✨</span> <b>{p.name}</b> is up. Everybody on the island can see it.
        </div>
      ) : (
        <>
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <div className="truncate text-sm">
              Placing <b>{p.name}</b>
            </div>
            <div className="shrink-0 text-[11px] text-white/45">Turn to aim · look up to push it out</div>
          </div>
          <div className="flex items-center gap-1.5">
            <button type="button" className={btn} onClick={() => p.rotate(-15)} aria-label="Turn left" title="Turn left ( [ )">
              ⟲
            </button>
            <button type="button" className={btn} onClick={() => p.rotate(15)} aria-label="Turn right" title="Turn right ( ] )">
              ⟳
            </button>
            <div className="mx-1 h-6 w-px bg-white/15" />
            <button type="button" className={btn} onClick={() => p.grow(1 / 1.15)} disabled={p.scale <= 0.25} aria-label="Smaller" title="Smaller ( - )">
              −
            </button>
            <div className="w-11 text-center text-xs tabular-nums text-white/70" aria-label="Size">
              {Math.round(p.scale * 100)}%
            </div>
            <button type="button" className={btn} onClick={() => p.grow(1.15)} disabled={p.scale >= 4} aria-label="Bigger" title="Bigger ( + )">
              +
            </button>
            <button
              type="button"
              onClick={p.confirm}
              disabled={p.busy}
              className="ml-auto h-10 rounded-lg bg-emerald-300 px-4 text-sm font-bold text-black hover:bg-emerald-200 disabled:opacity-60"
              title="Place it (Enter)"
            >
              {p.busy ? "Placing…" : "Place it"}
            </button>
          </div>
          {p.error && <div className="mt-2 rounded-md bg-rose-500/15 px-2.5 py-1.5 text-xs text-rose-100">{p.error}</div>}
          <div className="mt-2 flex items-center justify-between text-[11px] text-white/40">
            <span className="max-sm:hidden">Enter places · [ ] turn · − + size</span>
            <button type="button" onClick={p.cancel} className="underline hover:text-white max-sm:ml-auto">
              Cancel (Esc)
            </button>
          </div>
        </>
      )}
    </div>
  );
}
