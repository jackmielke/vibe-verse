import type { JetUi } from "@/city/jets";

/**
 * JetHud: the instruments while you fly a Vibe Angel. Airspeed, altitude,
 * smoke and burner at the bottom centre, between the stick and the jump
 * button (which is the afterburner while you fly); on a phone, Smoke, Brake
 * and Get out as a row of buttons above them.
 */
export function JetHud({
  ui,
  touch,
  onSmoke,
  onExit,
  onEjectHold,
  onBrake,
  onFire,
  onDogfight,
  onDogLevel,
}: {
  ui: JetUi | null;
  touch: boolean;
  onSmoke: () => void;
  onExit: () => void;
  /** The phone's Eject button is held, not tapped: true on press, false on release. */
  onEjectHold?: (on: boolean) => void;
  onBrake: (on: boolean) => void;
  onFire?: (on: boolean) => void;
  onDogfight?: () => void;
  /** Step the next dogfight's level by -1 or +1. */
  onDogLevel?: (delta: number) => void;
}) {
  if (!ui) return null;
  // The crash cut: black that rises over the last moment of the wreck and
  // lifts once you are back on the carrier deck.
  const fade =
    ui.fade > 0.01 ? (
      <div className="pointer-events-none fixed inset-0 z-[70] bg-black" style={{ opacity: ui.fade }} data-jet-fade />
    ) : null;
  const skip =
    ui.wrecked && ui.fade < 0.2 ? (
      <button
        className={`${touch ? "pointer-events-auto" : "pointer-events-none"} fixed bottom-24 left-1/2 z-[60] -translate-x-1/2 rounded-full bg-black/50 px-4 py-1.5 text-xs font-semibold text-white/90 backdrop-blur-md`}
        onClick={onExit}
      >
        {touch ? "Watching the wreck. Tap to skip" : "Watching the wreck. E to skip"}
      </button>
    ) : null;
  if (!ui.flying || ui.wrecked) return <>{fade}{skip}</>;
  const r = ui.rings;
  const ringsPill = r ? (
    <div className="pointer-events-none fixed left-1/2 top-[4.25rem] z-[60] -translate-x-1/2 rounded-full border-2 border-amber-300/80 bg-black/55 px-4 py-1.5 text-sm font-semibold text-white backdrop-blur-md" data-sky-rings>
      🟡 Sky Rings {Math.min(r.passed, r.total - 1)}/{r.total - 1}
      {r.passed >= r.total - 1 ? " · back to the start!" : ""} · {r.time.toFixed(1)} s{r.best ? ` · best ${r.best.toFixed(1)} s` : ""}
    </div>
  ) : null;
  const df = ui.dogfight;
  const dogPill = df ? (
    <div className="pointer-events-none fixed left-1/2 top-[7rem] z-[60] -translate-x-1/2 rounded-full border-2 border-orange-400/80 bg-black/55 px-4 py-1.5 text-sm font-semibold text-white backdrop-blur-md" data-dogfight>
      ⚔️ L{df.level} {df.name} · Rascals left: {df.left}
      {df.boss ? ` · Boss ${"▮".repeat(df.boss.hp)}${"▯".repeat(Math.max(0, df.boss.max - df.boss.hp))}` : ""} · Hull {"❤️".repeat(df.hp)}{"🖤".repeat(Math.max(0, df.max - df.hp))}
    </div>
  ) : null;
  const ejectPill =
    !ui.rolling && (ui.eject > 0 || ui.ejectHint) ? (
      <div className="pointer-events-none fixed left-1/2 top-[40%] z-[60] -translate-x-1/2 overflow-hidden rounded-full border-2 border-red-400/80 bg-black/60 px-5 py-2 text-sm font-semibold text-white backdrop-blur-md" data-jet-eject-pill>
        <span className="absolute inset-y-0 left-0 bg-red-500/50" style={{ width: `${Math.round(ui.eject * 100)}%` }} />
        <span className="relative">
          {ui.eject > 0 ? "🪂 Ejecting… keep holding" : touch ? "🪂 Hold the Eject button to bail out" : "🪂 Hold P to eject"}
        </span>
      </div>
    ) : null;
  const btn =
    "pointer-events-auto rounded-full border-2 bg-black/50 px-4 py-2 text-sm font-semibold text-white backdrop-blur-md active:scale-95";
  return (
    <>
      {ringsPill}
      {dogPill}
      {ejectPill}
      <div className="pointer-events-none fixed bottom-3 left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center text-white" data-jet-hud>
        {touch && (
          <div className="mb-2 flex gap-2">
            <button className={`${btn} border-white/60`} onClick={(e) => { onSmoke(); e.currentTarget.blur(); }}>
              💨 Smoke
            </button>
            <button
              className={`${btn} border-sky-300/70`}
              onPointerDown={() => onBrake(true)}
              onPointerUp={() => onBrake(false)}
              onPointerCancel={() => onBrake(false)}
              onPointerLeave={() => onBrake(false)}
            >
              🛑 Brake
            </button>
            <button
              className={`${btn} border-rose-400/80`}
              onPointerDown={(e) => { onFire?.(true); e.currentTarget.setPointerCapture?.(e.pointerId); }}
              onPointerUp={() => onFire?.(false)}
              onPointerCancel={() => onFire?.(false)}
            >
              🔴 Blasters
            </button>
            {!ui.rolling && onDogfight && (
              <button className={`${btn} border-orange-400/80`} onClick={(e) => { onDogfight(); e.currentTarget.blur(); }}>
                {df ? "🏳️ Stop fight" : `⚔️ Dogfight L${ui.dogLevel.n}`}
              </button>
            )}
            {ui.rolling ? (
              <button className={`${btn} border-red-400/70`} onClick={(e) => { onExit(); e.currentTarget.blur(); }}>
                🚶 Get out
              </button>
            ) : (
              <button
                className={`${btn} relative overflow-hidden border-red-400/70`}
                onPointerDown={(e) => { onEjectHold?.(true); e.currentTarget.setPointerCapture?.(e.pointerId); }}
                onPointerUp={() => onEjectHold?.(false)}
                onPointerCancel={() => onEjectHold?.(false)}
                onContextMenu={(e) => e.preventDefault()}
                data-jet-eject
              >
                <span className="absolute inset-y-0 left-0 bg-red-500/60" style={{ width: `${Math.round(ui.eject * 100)}%` }} />
                <span className="relative">🪂 Hold to eject</span>
              </button>
            )}
          </div>
        )}
        {ui.jetName && (
          <div className="mb-1 rounded-full bg-[#0d1f52]/70 px-3 py-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-amber-200 backdrop-blur-md">{ui.jetName}</div>
        )}
        <div className="flex items-center gap-4 rounded-2xl border border-amber-300/60 bg-[#0d1f52]/70 px-5 py-2 font-mono backdrop-blur-md">
          <div className="text-center">
            <div className="text-2xl font-black leading-none text-amber-200">{ui.speed}</div>
            <div className="text-[10px] tracking-widest text-white/70">KNOTS</div>
          </div>
          <div className="h-8 w-px bg-white/25" />
          <div className="text-center">
            <div className="text-2xl font-black leading-none">{Math.max(0, ui.alt)}</div>
            <div className="text-[10px] tracking-widest text-white/70">FEET</div>
          </div>
          <div className="h-8 w-px bg-white/25" />
          <div className="text-[11px] leading-tight">
            <div className={ui.smoke ? "text-white" : "text-white/40"}>{ui.smoke ? "● SMOKE ON" : "○ SMOKE OFF"}</div>
            <div className={ui.burner ? "text-orange-300" : "text-white/40"}>{ui.burner ? "● BURNER" : ui.rolling ? "○ ON THE DECK" : "○ CRUISE"}</div>
          </div>
        </div>
        {!touch && !df && !ui.rolling && ui.dogLevel.unlocked > 1 && onDogLevel && (
          <div className="pointer-events-auto order-first mb-1.5 flex items-center gap-1 rounded-full border border-orange-400/70 bg-black/55 px-2 py-0.5 text-[11px] text-white/90 backdrop-blur-md" data-dog-level>
            <button className="rounded-full px-1.5 hover:bg-white/15 disabled:opacity-30" disabled={ui.dogLevel.n <= 1} onClick={(e) => { onDogLevel(-1); e.currentTarget.blur(); }}>◀</button>
            <span>⚔️ Next dogfight: level {ui.dogLevel.n}, {ui.dogLevel.name}</span>
            <button className="rounded-full px-1.5 hover:bg-white/15 disabled:opacity-30" disabled={ui.dogLevel.n >= ui.dogLevel.unlocked} onClick={(e) => { onDogLevel(1); e.currentTarget.blur(); }}>▶</button>
          </div>
        )}
        {!touch && (
          <div className="order-first mb-1.5 rounded-full bg-black/55 px-3 py-1 text-center text-[11px] text-white/90 backdrop-blur-md">
            W climb · S dive · A/D bank · Shift burner · R or click fire · G {df ? "stop the dogfight" : `dogfight (level ${ui.dogLevel.n})`}{!df && ui.dogLevel.unlocked > 1 ? " · [ ] level" : ""} · Space smoke · Q brake · {ui.rolling ? "E climb out" : "hold P to eject"}
          </div>
        )}
      </div>
    </>
  );
}
