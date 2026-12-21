import type { SpaceportUi } from "@/city/marina/spaceport";

/**
 * SpaceportHud: the Vibe Spaceport's gate pill (fly to Planet Nova, or home
 * from Nova) and the flight banner while the Starliner flies. The page polls
 * `spaceport.ui()` and hands it here; nothing in this file moves anything.
 */
export function SpaceportHud({ ui, isTouch, onAct }: { ui: SpaceportUi | null; isTouch: boolean; onAct: () => void }) {
  if (!ui) return null;
  if (ui.riding && ui.headline) {
    const hot = ui.phase === "countdown";
    return (
      <div className="pointer-events-none fixed left-1/2 top-16 z-[60] -translate-x-1/2 text-center text-white" data-spaceport-phase={ui.phase}>
        <div className="rounded-2xl border border-rose-300/50 bg-black/55 px-6 py-2 backdrop-blur-md">
          <div className={`font-mono font-black tracking-wider ${hot ? "text-4xl text-amber-200" : "text-2xl"}`}>{ui.headline}</div>
          {ui.caption && <div className="text-xs text-rose-100/85">{ui.caption}</div>}
        </div>
      </div>
    );
  }
  if (!ui.near) return null;
  return (
    <div className="fixed bottom-28 left-1/2 z-[55] -translate-x-1/2">
      <button
        onClick={(e) => {
          onAct();
          e.currentTarget.blur();
        }}
        className="glass-panel rounded-full border-2 border-rose-300/70 px-5 py-2.5 text-sm text-white shadow-[0_0_24px_rgba(255,120,140,0.5)] backdrop-blur-md hover:bg-white/10"
      >
        {ui.near === "port" ? "🚀 Fly to Planet Nova" : ui.near === "beam-up" ? "✨ Ride the Nova Beam up" : ui.near === "beam-down" ? "✨ Ride the Nova Beam down" : "🏠 Fly home to Vibe Marina"}
        {isTouch ? "" : " (E)"}
      </button>
    </div>
  );
}
