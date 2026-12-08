/**
 * Vibe Hill's HUD: hop on a cable car, ring the bell, hop off; the Crooked
 * Street Dash's start button, countdown, clock and result. State lives in
 * `src/city/cableCar`; this only draws it.
 */
import type { CableCarUi } from "./index";

export function CableCarHud(props: { ui: CableCarUi | null; isTouch: boolean; onAct: () => void; onBell: () => void }) {
  const { ui, isTouch, onAct, onBell } = props;
  if (!ui) return null;
  const btn = "glass-panel rounded-full px-4 py-2 text-sm text-white border-2 backdrop-blur-md hover:bg-white/10 pointer-events-auto";
  const key = (k: string) => (isTouch ? "" : ` (${k})`);
  const d = ui.dash;
  const where = ui.at === "bottom" ? "At the beach" : ui.at === "top" ? "At the summit" : ui.up ? "Climbing to the summit" : "Rolling down to the beach";
  const fmt = (s: number) => `${s.toFixed(1)} s`;

  return (
    <div className="flex flex-col items-center gap-2" data-cable-car>
      {d && (
        <div
          className="glass-panel rounded-2xl px-5 py-2.5 text-center text-white border border-rose-200/60 backdrop-blur-md min-w-[14rem]"
          style={{ background: "rgba(70,14,26,0.62)" }}
        >
          <div className="text-[10px] uppercase tracking-[0.2em] text-rose-100/90">🌸 Crooked Street Dash</div>
          {d.phase === "count" && <div className="text-4xl font-black tabular-nums">{d.time}</div>}
          {d.phase === "run" && (
            <>
              <div className="text-3xl font-black tabular-nums">{fmt(d.time)}</div>
              <div className="text-[11px] text-white/80 tabular-nums">
                Hairpins {d.passed}/{d.total}
                {d.penalties ? ` · +${d.penalties * 3} s off the bricks` : ""}
                {d.best !== null ? ` · best ${fmt(d.best)}` : ""}
              </div>
              {d.offRoad && <div className="text-xs font-semibold text-amber-200">Off the bricks! +3 s</div>}
            </>
          )}
          {d.phase === "done" && (
            <>
              <div className="text-2xl font-black tabular-nums">🏁 {fmt(d.time)}</div>
              <div className="text-[11px] text-white/85">
                {d.msg ?? (d.best !== null ? `Your best is ${fmt(d.best)}` : "")}
                {d.pay ? ` · +${d.pay} ✦` : ""}
              </div>
            </>
          )}
          {d.phase === "fail" && <div className="text-sm font-semibold text-amber-100">{d.msg}</div>}
        </div>
      )}
      {ui.riding && (
        <div
          className="glass-panel rounded-2xl px-5 py-2 text-center text-white border border-amber-200/60 backdrop-blur-md"
          style={{ background: "rgba(80,20,30,0.6)" }}
        >
          <div className="text-[10px] uppercase tracking-[0.2em] text-amber-100/90">🚋 Vibe Hill Cable Car · No. {ui.riding}</div>
          <div className="text-base font-semibold leading-tight">{where}</div>
          <div className="text-[11px] text-white/75 tabular-nums">{ui.at ? `leaving in ${ui.secs} s` : `about ${ui.secs} s`}</div>
        </div>
      )}
      <div className="flex flex-wrap justify-center gap-2">
        {ui.riding && (
          <button
            onClick={(e) => {
              onBell();
              e.currentTarget.blur();
            }}
            className={`${btn} border-yellow-200/70`}
            style={{ background: "rgba(70,50,0,0.55)" }}
          >
            🔔 Ring the bell{key("B")}
          </button>
        )}
        {(ui.canBoard || ui.riding) && (
          <button
            onClick={(e) => {
              onAct();
              e.currentTarget.blur();
            }}
            className={`${btn} border-amber-200/80 shadow-[0_0_22px_rgba(255,200,120,0.35)]`}
            style={{ background: "rgba(80,20,30,0.6)" }}
          >
            {ui.riding ? "🚏 Hop off" : "🚋 Hop on the cable car"}
            {key("E")}
          </button>
        )}
        {ui.canDash && !ui.riding && (
          <button
            onClick={(e) => {
              onAct();
              e.currentTarget.blur();
            }}
            className={`${btn} border-rose-200/80 shadow-[0_0_22px_rgba(255,140,170,0.35)]`}
            style={{ background: "rgba(70,14,26,0.6)" }}
          >
            🌸 Start the Crooked Street Dash{key("E")}
          </button>
        )}
      </div>
    </div>
  );
}

export function sameCableUi(a: CableCarUi | null, b: CableCarUi | null) {
  if (a === b) return true;
  if (!a || !b) return false;
  const da = a.dash;
  const db = b.dash;
  const dashSame =
    da === db ||
    (!!da && !!db && da.phase === db.phase && Math.round(da.time * 10) === Math.round(db.time * 10) && da.passed === db.passed &&
      da.penalties === db.penalties && da.offRoad === db.offRoad && da.msg === db.msg && da.pay === db.pay);
  return a.canBoard === b.canBoard && a.riding === b.riding && a.at === b.at && a.up === b.up && a.secs === b.secs && a.canDash === b.canDash && a.near === b.near && dashSame;
}
