/**
 * Vibe Biz Row's card: shown while you stand at one of the four shops.
 * For sale: the price and Buy. Yours: the till, Collect, Serve (behind the
 * counter, with somebody in line), the next upgrade and a rename.
 *
 * It polls `biz.ui()` itself, so City.tsx only has to mount it.
 */
import { useEffect, useRef, useState } from "react";
import type { Biz, BizUi } from "./index";
import { NAME_MAX, fmtWait } from "./layout";

export function BizHud(props: { biz: React.MutableRefObject<Biz | null>; isTouch: boolean }) {
  const [ui, setUi] = useState<BizUi | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const lastKey = useRef("");
  useEffect(() => {
    let id = 0;
    const tick = () => {
      const u = props.biz.current?.ui() ?? null;
      const key = u ? JSON.stringify(u) : "";
      if (key !== lastKey.current) {
        lastKey.current = key;
        setUi(u);
      }
      id = window.setTimeout(tick, 250);
    };
    tick();
    return () => window.clearTimeout(id);
  }, [props.biz]);
  useEffect(() => {
    if (!ui) setNaming(null);
  }, [ui]);

  if (!ui) return null;
  const biz = props.biz.current;
  const k = (key: string) => (props.isTouch ? "" : ` (${key})`);
  const blur = (e: React.MouseEvent<HTMLButtonElement>) => e.currentTarget.blur();
  const btn = "rounded-full px-4 py-2 text-sm font-semibold border transition hover:brightness-110 disabled:opacity-40";
  const pct = ui.tillCap ? Math.min(100, Math.round((ui.till / ui.tillCap) * 100)) : 0;
  const stop = (e: React.KeyboardEvent) => e.stopPropagation();

  return (
    <div className="pointer-events-auto select-none flex flex-col items-center gap-2" data-biz>
      <div
        className="glass-panel backdrop-blur-md border-2 border-amber-200/70 text-white rounded-2xl px-4 py-3 w-[min(92vw,360px)] shadow-[0_0_22px_rgba(255,216,74,0.3)]"
        style={{ background: "rgba(20,22,28,0.72)" }}
      >
        <div className="flex items-center gap-2">
          <span className="text-2xl leading-none">{ui.emoji}</span>
          <div className="flex-1 min-w-0">
            <div className="font-bold truncate">{ui.name}</div>
            <div className="text-[10px] uppercase tracking-[0.18em] opacity-70">
              {ui.owned ? `${ui.kind} · ${ui.level}` : `For sale · Vibe Biz Row`}
            </div>
          </div>
          <div className="text-xs opacity-80 whitespace-nowrap">{ui.balance} ✦</div>
        </div>

        {!ui.owned ? (
          <div className="mt-2 text-xs opacity-90">
            Earns <b>{ui.rate} ✦ an hour</b> while you're away (the till holds 4 hours). Serve the line yourself for tips.
          </div>
        ) : (
          <div className="mt-2">
            <div className="flex justify-between text-xs opacity-90">
              <span>Till: <b>{ui.till} ✦</b> of {ui.tillCap}</span>
              <span>{ui.rate} ✦/hr · {ui.fullIn ? `full in ${fmtWait(ui.fullIn)}` : "full!"}</span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-white/15 overflow-hidden">
              <div className="h-full bg-amber-300" style={{ width: `${pct}%` }} />
            </div>
            <div className="mt-1 flex justify-between text-[11px] opacity-70">
              <span>{ui.queue} in line · {ui.served} served</span>
              <span>{ui.earned} ✦ earned · {ui.roomToday} ✦ left today</span>
            </div>
          </div>
        )}

        {ui.flash && <div className="mt-2 text-center text-sm text-amber-200 font-semibold">{ui.flash}</div>}

        {naming !== null ? (
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              biz?.rename(ui.id, naming);
              setNaming(null);
            }}
          >
            <input
              autoFocus
              value={naming}
              maxLength={NAME_MAX}
              onChange={(e) => setNaming(e.target.value)}
              onKeyDown={stop}
              onKeyUp={stop}
              className="flex-1 min-w-0 rounded-full bg-white/10 border border-white/30 px-3 py-1.5 text-sm outline-none"
            />
            <button type="submit" className={`${btn} bg-amber-300 text-black border-amber-200`}>Save</button>
          </form>
        ) : (
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {!ui.owned && (
              <button
                className={`${btn} bg-amber-300 text-black border-amber-200`}
                onClick={(e) => {
                  biz?.buy(ui.id);
                  blur(e);
                }}
              >
                Buy for {ui.price} ✦{k("E")}
              </button>
            )}
            {ui.owned && ui.canServe && (
              <button
                className={`${btn} bg-emerald-400 text-black border-emerald-200`}
                onClick={(e) => {
                  biz?.serve(ui.id);
                  blur(e);
                }}
              >
                🛎️ Serve{k("E")}
              </button>
            )}
            {ui.owned && (
              <button
                className={`${btn} ${ui.canServe ? "bg-white/10 border-white/30" : "bg-amber-300 text-black border-amber-200"}`}
                disabled={ui.till < 1}
                onClick={(e) => {
                  biz?.collect(ui.id);
                  blur(e);
                }}
              >
                💰 Collect {ui.till} ✦{ui.canServe ? "" : k("E")}
              </button>
            )}
            {ui.owned && ui.upgrade && (
              <button
                className={`${btn} bg-white/10 border-white/30`}
                onClick={(e) => {
                  biz?.upgrade(ui.id);
                  blur(e);
                }}
              >
                ⬆️ {ui.upgrade.verb} · {ui.upgrade.cost} ✦
              </button>
            )}
            {ui.owned && (
              <button className={`${btn} bg-white/10 border-white/30`} onClick={() => setNaming(ui.name)}>
                ✏️ Rename
              </button>
            )}
          </div>
        )}
        {ui.owned && !ui.behind && ui.queue > 0 && (
          <div className="mt-2 text-center text-[11px] opacity-70">Walk round the east end of the counter to serve the line yourself.</div>
        )}
      </div>
    </div>
  );
}
