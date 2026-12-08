/**
 * The Vibe Ballpark's HUD: the E prompt at the plate, then, while you bat,
 * the count, a banner for each swing, a big Swing button (Space on a
 * keyboard), and the end-of-round card with what it paid.
 *
 * It polls `ballpark.ui()` itself, so City.tsx only has to mount it.
 */
import { useEffect, useRef, useState } from "react";
import type { Ballpark, BallparkUi } from "./index";
import { OUTS } from "./layout";

const BANNER: Record<string, { text: string; color: string }> = {
  homer: { text: "HOME RUN!", color: "#ffd43b" },
  splash: { text: "SPLASH HIT! Into Vibe Cove!", color: "#5ff0ff" },
  out: { text: "Out", color: "#ffffff" },
  foul: { text: "Foul ball, that's an out", color: "#ffffff" },
  whiff: { text: "Swing and a miss", color: "#ffffff" },
  take: { text: "Taken, no out", color: "#c9d6ea" },
};

export function BallparkHud(props: {
  ballpark: React.MutableRefObject<Ballpark | null>;
  isTouch: boolean;
  onAct: () => void;
  onLeave: () => void;
}) {
  const [ui, setUi] = useState<BallparkUi | null>(null);
  const lastKey = useRef("");
  useEffect(() => {
    let id = 0;
    const tick = () => {
      const u = props.ballpark.current?.ui() ?? null;
      const show = u && (u.near || u.mode !== "walk") ? u : null;
      const key = show ? JSON.stringify({ ...show, bannerAge: show.bannerAge < 2.4 ? 1 : 0 }) : "";
      if (key !== lastKey.current) {
        lastKey.current = key;
        setUi(show);
      }
      id = window.setTimeout(tick, 100);
    };
    tick();
    return () => window.clearTimeout(id);
  }, [props.ballpark]);

  if (!ui) return null;
  const panel = "glass-panel backdrop-blur-md border text-white";
  const bg = { background: "rgba(13,21,38,0.72)" };
  const k = (key: string) => (props.isTouch ? "" : ` (${key})`);
  const blur = (e: React.MouseEvent<HTMLButtonElement>) => e.currentTarget.blur();

  if (ui.mode === "walk") {
    return (
      <div className="flex flex-col items-center gap-2 pointer-events-auto select-none" data-ballpark>
        <button
          onClick={(e) => {
            props.onAct();
            blur(e);
          }}
          className={`${panel} rounded-full px-5 py-2.5 text-sm border-2 border-orange-300/80 shadow-[0_0_18px_rgba(255,138,42,0.4)] hover:bg-white/10`}
          style={bg}
        >
          ⚾ Step in for the Home Run Derby{k("E")}
        </button>
      </div>
    );
  }

  const b = ui.last && ui.bannerAge < 2.4 ? BANNER[ui.last.verdict] : null;
  const big = ui.last && (ui.last.verdict === "homer" || ui.last.verdict === "splash");
  return (
    <div className="flex flex-col items-center gap-2 pointer-events-auto select-none" data-ballpark>
      {b && (
        <div className="text-center drop-shadow-[0_2px_6px_rgba(0,0,0,0.7)]" style={{ color: b.color }}>
          <div className={big ? "text-3xl font-black tracking-wide" : "text-lg font-bold"}>{b.text}</div>
          {big && ui.last && <div className="text-xl font-extrabold text-white">{ui.last.feet} ft</div>}
        </div>
      )}
      <div className={`${panel} rounded-2xl px-4 py-2 border-orange-300/60 text-center`} style={bg}>
        <div className="text-[10px] uppercase tracking-[0.2em] text-orange-200/90">Home Run Derby</div>
        <div className="flex gap-5 justify-center text-sm mt-0.5">
          <span>
            <b className="text-xl">{ui.homers}</b> HR
          </span>
          <span>
            <b className="text-xl">{ui.outs}</b>/{OUTS} outs
          </span>
        </div>
        <div className="text-[11px] opacity-80">
          Beat {ui.champName}'s {ui.champ} for the Golden Bat · your best {ui.best}
        </div>
      </div>
      {ui.mode === "bat" ? (
        <div className="flex gap-2 items-center">
          <button
            onPointerDown={(e) => {
              e.preventDefault();
              props.ballpark.current?.swing();
            }}
            className={`${panel} rounded-full ${props.isTouch ? "w-24 h-24 text-lg" : "px-7 py-3 text-base"} font-black border-2 border-orange-300 shadow-[0_0_24px_rgba(255,138,42,0.5)] active:scale-95`}
            style={{ background: ui.windup ? "rgba(255,138,42,0.55)" : "rgba(255,138,42,0.3)" }}
          >
            SWING{k("Space")}
          </button>
          <button
            onClick={(e) => {
              props.onLeave();
              blur(e);
            }}
            className={`${panel} rounded-full px-4 py-2 text-xs border-white/30 hover:bg-white/10`}
            style={bg}
          >
            Leave{k("E")}
          </button>
        </div>
      ) : (
        <div className={`${panel} rounded-2xl px-5 py-3 border-orange-300/70 text-center`} style={bg}>
          <div className="text-lg font-black">{ui.rank}!</div>
          <div className="text-sm opacity-90">
            {ui.homers} home run{ui.homers === 1 ? "" : "s"}
            {ui.homers > ui.champ ? ", you beat the park record and win the Golden Bat" : ""}
          </div>
          <div className="text-sm mt-1">{ui.paid > 0 ? `+${ui.paid} ✦ Vibey Coins` : ui.capped ? "Daily coin limit reached, come back tomorrow" : "No coins this time"}</div>
          <div className="flex gap-2 justify-center mt-2">
            <button
              onClick={(e) => {
                props.ballpark.current?.again();
                blur(e);
              }}
              className="rounded-full px-4 py-1.5 text-sm font-bold bg-orange-400 text-black hover:bg-orange-300"
            >
              Go again
            </button>
            <button
              onClick={(e) => {
                props.onLeave();
                blur(e);
              }}
              className="rounded-full px-4 py-1.5 text-sm border border-white/40 hover:bg-white/10"
            >
              Leave
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
