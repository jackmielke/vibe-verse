import type { RoadsterUi } from "@/city/roadster";

/**
 * RoadsterHud: the Volt Roadster's instruments. Speed, height and battery
 * at the bottom centre; a pill at the top for a run in progress with an
 * arrow to the next ring, rooftop or the pad; on a phone, Boost, Down,
 * Courier and Get out above the instruments (the jump button is the lift).
 * Standing by the parked car it is one small prompt, nothing more.
 */
export function RoadsterHud({
  ui,
  touch,
  onAct,
  onBoost,
  onSink,
  onCourier,
  onPaint,
}: {
  ui: RoadsterUi | null;
  touch: boolean;
  onAct: () => void;
  onBoost: (on: boolean) => void;
  onSink: (on: boolean) => void;
  onCourier: () => void;
  onPaint: () => void;
}) {
  if (!ui) return null;
  const btn = "pointer-events-auto rounded-full border-2 bg-black/55 px-4 py-2 text-sm font-semibold text-white backdrop-blur-md active:scale-95 select-none";
  const result = ui.result ? (
    <div className={`pointer-events-none fixed left-1/2 ${touch ? "top-[4.25rem]" : "top-[7.25rem]"} z-[60] -translate-x-1/2 whitespace-nowrap rounded-full border-2 border-cyan-300/80 bg-black/60 px-4 py-1.5 text-sm font-semibold text-white backdrop-blur-md`} data-roadster-result>
      {ui.result.record ? "🏆 New record" : "🏁 Done"} · {ui.result.game === "skyway" ? "Skyway" : "Sky Courier"} {ui.result.time.toFixed(1)} s
      {ui.result.pay ? ` · +${ui.result.pay} ✦` : ""}
    </div>
  ) : null;

  if (!ui.inCar) {
    if (!ui.near) return result;
    return (
      <>
        {result}
        <div className={`pointer-events-none fixed ${touch ? "bottom-[15.5rem]" : "bottom-24"} left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center gap-2`} data-roadster-near>
          <div className="flex gap-2">
            <button className={`${btn} border-cyan-300/80`} onClick={(e) => { onAct(); e.currentTarget.blur(); }}>
              <span className="whitespace-nowrap">🚗 Get in the Volt Roadster{touch ? "" : " (E)"}</span>
            </button>
            <button className={`${btn} border-white/50 text-xs`} onClick={(e) => { onPaint(); e.currentTarget.blur(); }} title="Change the paint">
              <span className="whitespace-nowrap">🎨 {ui.paint}</span>
            </button>
          </div>
        </div>
      </>
    );
  }

  const r = ui.run;
  const arrow = ui.target ? (
    <div className="flex items-center gap-2">
      <span className="inline-block text-lg leading-none text-cyan-200" style={{ transform: `rotate(${ui.target.rel}rad)` }}>
        ⬆
      </span>
      <span className="whitespace-nowrap font-mono text-xs text-white/85">
        {ui.target.dist} m{Math.abs(ui.target.up) > 4 ? (ui.target.up > 0 ? ` · ↑${ui.target.up}` : ` · ↓${-ui.target.up}`) : ""}
      </span>
    </div>
  ) : null;
  const runPill = r ? (
    <div className={`pointer-events-none fixed left-1/2 ${touch ? "top-[4.25rem]" : "top-[7.25rem]"} z-[60] flex -translate-x-1/2 items-center gap-3 whitespace-nowrap rounded-full border-2 border-cyan-300/80 bg-black/60 px-4 py-1.5 font-semibold text-white backdrop-blur-md ${touch ? "text-xs" : "text-sm"}`} data-roadster-run>
      <span>
        {r.game === "skyway" ? "🌀 Skyway" : touch ? "📦 Courier" : "📦 Sky Courier"} {r.landing ? "· land on the pad!" : `${Math.min(r.step, r.total)}/${r.total}`} · {r.time.toFixed(1)} s
        {r.best && !touch ? ` · best ${r.best.toFixed(1)}` : ""}
      </span>
      {arrow}
    </div>
  ) : ui.target && (ui.mode !== "drive" || ui.target.label) ? (
    <div className={`pointer-events-none fixed left-1/2 ${touch ? "top-[4.25rem]" : "top-[7.25rem]"} z-[60] flex -translate-x-1/2 items-center gap-3 whitespace-nowrap rounded-full bg-black/45 px-3 py-1 text-xs text-white/90 backdrop-blur-md`} data-roadster-start>
      <span>{ui.target.label ? `🔄 ${ui.target.label}` : "🌀 Skyway start ring"}</span>
      {arrow}
    </div>
  ) : null;

  const air = ui.mode !== "drive";
  const batt = ui.battery;
  const battColor = batt < 15 ? "bg-rose-400" : batt < 40 ? "bg-amber-300" : "bg-cyan-300";
  return (
    <>
      {runPill ?? result}
      <div className="pointer-events-none fixed bottom-3 left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center text-white" data-roadster-hud>
        {touch && (
          <div className="pointer-events-none fixed bottom-[15.5rem] left-1/2 flex -translate-x-1/2 flex-wrap justify-center gap-2" style={{ width: "min(94vw, 26rem)" }}>
            <button
              className={`${btn} border-sky-300/80`}
              onPointerDown={(e) => { onBoost(true); e.currentTarget.setPointerCapture?.(e.pointerId); }}
              onPointerUp={() => onBoost(false)}
              onPointerCancel={() => onBoost(false)}
            >
              ⚡ Boost
            </button>
            {air && (
              <button
                className={`${btn} border-white/60`}
                onPointerDown={(e) => { onSink(true); e.currentTarget.setPointerCapture?.(e.pointerId); }}
                onPointerUp={() => onSink(false)}
                onPointerCancel={() => onSink(false)}
              >
                ⬇ Down
              </button>
            )}
            <button className={`${btn} border-amber-300/80`} onClick={(e) => { onCourier(); e.currentTarget.blur(); }}>
              {r?.game === "courier" ? "✖ Stop run" : "📦 Courier"}
            </button>
            <button className={`${btn} border-red-400/70`} onClick={(e) => { onAct(); e.currentTarget.blur(); }}>
              {air ? "🛬 Land" : "🚪 Get out"}
            </button>
          </div>
        )}
        {ui.note && (
          <div className="mb-1 rounded-full bg-black/60 px-3 py-0.5 text-[11px] font-semibold text-amber-200 backdrop-blur-md">{ui.note}</div>
        )}
        <div className="flex items-center gap-4 rounded-2xl border border-cyan-300/50 bg-[#0b1220]/75 px-5 py-2 font-mono backdrop-blur-md">
          <div className="text-center">
            <div className="text-2xl font-black leading-none text-cyan-200">{ui.mph}</div>
            <div className="text-[10px] tracking-widest text-white/70">MPH</div>
          </div>
          <div className="h-8 w-px bg-white/25" />
          <div className="text-center">
            <div className="text-2xl font-black leading-none">{air ? ui.ft : "0"}</div>
            <div className="text-[10px] tracking-widest text-white/70">FT UP</div>
          </div>
          <div className="h-8 w-px bg-white/25" />
          <div className="w-24 text-[11px] leading-tight">
            <div className="mb-1 flex justify-between">
              <span className="text-white/70">{ui.charging ? "⚡ CHARGING" : "BATTERY"}</span>
              <span>{batt}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
              <div className={`h-full ${battColor}`} style={{ width: `${batt}%` }} />
            </div>
            <div className={`mt-1 ${ui.boosting ? "text-sky-300" : "text-white/45"}`}>
              {ui.boosting ? "● BOOST" : air ? (ui.mode === "takeoff" ? "○ WHEELS FOLDING" : "○ THRUSTERS") : "○ ROAD"}
            </div>
          </div>
        </div>
        {!touch && (
          <div className="order-first mb-1.5 rounded-full bg-black/55 px-3 py-1 text-center text-[11px] text-white/90 backdrop-blur-md">
            {air
              ? "W/S push and brake · A/D turn · Space climb · C sink · let go to hover · Shift boost · K courier · E land"
              : "W/S drive · A/D steer · Shift boost · hold Space to take off · K courier run · E get out · the Volt Loop is on the beach"}
          </div>
        )}
      </div>
    </>
  );
}
