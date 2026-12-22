/**
 * The Vibe Ballpark's HUD: the E prompt at the plate, then, while you bat,
 * the count, a banner for each swing, the pitch's name, a load meter, a big
 * Swing button (hold to load, let go to swing; E on a keyboard), and the
 * end-of-round card with what it paid. Around the park it shows the team
 * game's score, and offers a seat in the stands by the front rail.
 *
 * While you bat it also aims the contact ring: the mouse points it (and a
 * held click loads and swings), a drag anywhere moves it on a phone.
 * Keys and the stick are City.tsx's (`nudge`).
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
  take: { text: "Ball, good eye", color: "#c9d6ea" },
  looking: { text: "Strike, caught looking", color: "#ffffff" },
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
      const show = u && (u.near || u.lift || u.riding || u.mode !== "walk" || u.seat || u.seated || (u.inside && u.game)) ? u : null;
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

  // Aiming with the pointer, only while batting.
  const batting = ui?.mode === "bat";
  useEffect(() => {
    if (!batting) return;
    const isUi = (t: EventTarget | null) => t instanceof Element && !!t.closest("button, a, input, textarea, select, [data-noaim]");
    let drag: { id: number; x: number; y: number } | null = null;
    let mouseLoad = false;
    const move = (e: PointerEvent) => {
      const bp = props.ballpark.current;
      if (!bp) return;
      if (e.pointerType === "mouse") {
        bp.aimAtNdc((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1));
      } else if (drag && drag.id === e.pointerId) {
        bp.aimBy(e.clientX - drag.x, e.clientY - drag.y);
        drag.x = e.clientX;
        drag.y = e.clientY;
      }
    };
    const down = (e: PointerEvent) => {
      if (isUi(e.target)) return;
      const bp = props.ballpark.current;
      if (!bp) return;
      if (e.pointerType === "mouse") {
        if (e.button !== 0) return;
        move(e);
        mouseLoad = true;
        bp.press();
      } else {
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      }
    };
    const up = (e: PointerEvent) => {
      if (e.pointerType === "mouse") {
        if (mouseLoad) props.ballpark.current?.release();
        mouseLoad = false;
      } else if (drag && drag.id === e.pointerId) drag = null;
    };
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerdown", down);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    document.body.classList.add("vibe-ballpark-bat");
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      document.body.classList.remove("vibe-ballpark-bat");
    };
  }, [batting, props.ballpark]);

  if (!ui) return null;
  const panel = "glass-panel backdrop-blur-md border text-white";
  const bg = { background: "rgba(13,21,38,0.72)" };
  const k = (key: string) => (props.isTouch ? "" : ` (${key})`);
  const blur = (e: React.MouseEvent<HTMLButtonElement>) => e.currentTarget.blur();

  if (ui.mode === "walk" && (ui.riding || ui.lift)) {
    if (ui.riding) {
      return (
        <div className="pointer-events-none select-none text-sm font-bold text-cyan-100 drop-shadow-[0_2px_6px_rgba(0,0,0,0.7)]" data-ballpark>
          ☁️ Riding the Sky Lift
        </div>
      );
    }
    return (
      <div className="flex flex-col items-center gap-2 pointer-events-auto select-none" data-ballpark>
        <button
          onClick={(e) => {
            props.onAct();
            blur(e);
          }}
          className={`${panel} rounded-full px-5 py-2.5 text-sm border-2 border-cyan-200/80 shadow-[0_0_18px_rgba(159,232,255,0.45)] hover:bg-white/10`}
          style={bg}
        >
          {ui.lift === "up" ? "☁️ Sky Lift up to the Vibe Ballpark" : "☁️ Sky Lift down to Vibe Hill"}
          {k("E")}
        </button>
      </div>
    );
  }

  if (ui.mode === "walk") {
    const g = ui.game;
    const ord = (n: number) => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;
    return (
      <div className="flex flex-col items-center gap-2 pointer-events-auto select-none" data-ballpark>
        {g && (
          <div className={`${panel} rounded-2xl px-4 py-1.5 border-white/25 text-center`} style={bg}>
            <div className="flex gap-3 items-center justify-center text-sm font-bold">
              <span style={{ color: g.awayCss }}>{g.away}</span>
              <b className="text-lg">{g.score[0]}</b>
              <span className="opacity-60">·</span>
              <b className="text-lg">{g.score[1]}</b>
              <span style={{ color: g.homeCss }}>{g.home}</span>
            </div>
            <div className="text-[11px] opacity-80">
              {g.stage === "final" ? "Final" : g.stage === "pregame" ? "Play ball soon" : `${g.half === 0 ? "Top" : "Bottom"} of the ${ord(g.inning)}, ${Math.min(3, g.outs)} out${g.outs === 1 ? "" : "s"}`}
            </div>
            {g.play && <div className="text-xs font-extrabold text-yellow-200">{g.play}</div>}
          </div>
        )}
        {ui.near && (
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
        )}
        {ui.seat && (
          <button
            onClick={(e) => {
              props.onAct();
              blur(e);
            }}
            className={`${panel} rounded-full px-5 py-2.5 text-sm border-2 border-cyan-200/70 hover:bg-white/10`}
            style={bg}
          >
            🪑 Sit in the stands{k("E")}
          </button>
        )}
        {ui.seated && (
          <button
            onClick={(e) => {
              props.onAct();
              blur(e);
            }}
            className={`${panel} rounded-full px-4 py-2 text-xs border-white/30 hover:bg-white/10`}
            style={bg}
          >
            {g ? "Watching the game" : `Next game in ${ui.nextGame} min`} · Stand up{k("E")}
          </button>
        )}
      </div>
    );
  }

  const b = ui.last && ui.bannerAge < 2.4 ? BANNER[ui.last.verdict] : null;
  const big = ui.last && (ui.last.verdict === "homer" || ui.last.verdict === "splash");
  return (
    <div className="flex flex-col items-center gap-2 pointer-events-auto select-none" data-ballpark>
      {ui.pitch && !b && (
        <div className="text-sm font-bold tracking-wide text-orange-100 drop-shadow-[0_2px_6px_rgba(0,0,0,0.7)]">{ui.pitch}</div>
      )}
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
        {ui.mode === "bat" && (
          <div className="text-[10px] opacity-70 mt-0.5">
            {props.isTouch ? "Drag to aim the ring, hold Swing to load, let go to swing" : "Aim the ring with the mouse or WASD, hold E or click to load, let go to swing"}
          </div>
        )}
      </div>
      {ui.mode === "bat" && (
        <div className="w-40 h-2 rounded-full bg-black/40 border border-white/20 overflow-hidden" aria-label="Swing load">
          <div
            className="h-full rounded-full"
            style={{ width: `${Math.round(ui.power * 100)}%`, background: ui.power >= 1 ? "#ffe066" : "#ff8a2a", transition: "width 90ms linear" }}
          />
        </div>
      )}
      {ui.mode === "bat" ? (
        <div className="flex gap-2 items-center">
          <button
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture?.(e.pointerId);
              props.ballpark.current?.press();
            }}
            onPointerUp={() => props.ballpark.current?.release()}
            onPointerCancel={() => props.ballpark.current?.release()}
            className={`${panel} rounded-full ${props.isTouch ? "w-24 h-24 text-lg" : "px-7 py-3 text-base"} font-black border-2 border-orange-300 shadow-[0_0_24px_rgba(255,138,42,0.5)] active:scale-95`}
            style={{ background: ui.windup ? "rgba(255,138,42,0.55)" : "rgba(255,138,42,0.3)" }}
          >
            {ui.loading ? "LOADING" : "SWING"}{k("E")}
          </button>
          <button
            onClick={(e) => {
              props.onLeave();
              blur(e);
            }}
            className={`${panel} rounded-full px-4 py-2 text-xs border-white/30 hover:bg-white/10`}
            style={bg}
          >
            Leave{k("Esc")}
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
              Go again{k("E")}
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
