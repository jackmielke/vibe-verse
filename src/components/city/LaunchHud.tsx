import type { LaunchUi } from "@/city/launchSite";

/**
 * LaunchHud — Cape Vibe's flight banner. The console pills (Launch, Ride to
 * Mars) live with the page's other proximity pills; this is the countdown
 * and the running commentary while Big Steel flies, plus the way out of the
 * launch camera.
 */
export function LaunchHud({ ui, onFreeCam }: { ui: LaunchUi | null; onFreeCam: () => void }) {
  if (!ui || !ui.watching || !ui.headline) return null;
  const hot = ui.phase === "countdown" || ui.phase === "ignition";
  return (
    <div className="pointer-events-none fixed left-1/2 top-16 z-[60] -translate-x-1/2 text-center text-white" data-launch-phase={ui.phase}>
      <div className="rounded-2xl border border-cyan-300/50 bg-black/55 px-6 py-2 backdrop-blur-md">
        <div className={`font-mono font-black tracking-wider ${hot ? "text-4xl text-amber-200" : "text-2xl"}`}>{ui.headline}</div>
        {ui.caption && <div className="text-xs text-cyan-100/80">{ui.caption}</div>}
      </div>
      {ui.cine && !ui.riding && (
        <button
          onClick={(e) => {
            onFreeCam();
            e.currentTarget.blur();
          }}
          className="pointer-events-auto mt-2 rounded-full border border-white/25 bg-black/45 px-3 py-1 text-xs text-white/80 hover:bg-white/10"
        >
          Free camera (Esc)
        </button>
      )}
      {ui.riding && <div className="mt-2 text-[11px] text-white/70">You are aboard Big Steel, next stop Mars</div>}
    </div>
  );
}
