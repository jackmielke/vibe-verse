/**
 * Burj Vibe's HUD: the prompt by the Sky Elevator, the jump board and the
 * lake's rim; the floor counter while the capsule climbs; and on the Sky Jump
 * an altimeter, the target's distance and bearing, and (on a phone) Pull,
 * Left, Brake and Right. Keys on a keyboard: Space pulls, A/D steer, S or
 * Space held brakes. Polls `burj.ui()`; the jump panel polls every frame.
 */
import { useEffect, useRef, useState } from "react";
import type { Burj, BurjUi } from "./index";

const PROMPT: Record<NonNullable<BurjUi["near"]>, string> = {
  "ride-up": "🛗 Sky Elevator to the deck",
  "ride-down": "🛗 Down to the lobby",
  jump: "🪂 Sky Jump",
  show: "⛲ Start a fountain show",
};

export function BurjHud(props: { burj: React.MutableRefObject<Burj | null>; isTouch: boolean; onAct: () => void }) {
  const [ui, setUi] = useState<BurjUi | null>(null);
  const last = useRef("");
  useEffect(() => {
    let raf = 0;
    let to = 0;
    const tick = () => {
      const u = props.burj.current?.ui() ?? null;
      const show = u && (u.near || u.riding || u.jump) ? u : null;
      const key = show ? JSON.stringify(show.jump ? { ...show, jump: { ...show.jump, alt: Math.round(show.jump.alt), speed: Math.round(show.jump.speed), dist: Math.round(show.jump.dist), bearing: Math.round(show.jump.bearing * 20) } } : { ...show, show: null }) : "";
      if (key !== last.current) {
        last.current = key;
        setUi(show);
      }
      if (show?.jump || show?.riding) raf = requestAnimationFrame(tick);
      else to = window.setTimeout(tick, 200);
    };
    tick();
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(to);
    };
  }, [props.burj]);

  if (!ui) return null;
  const panel = "glass-panel backdrop-blur-md border-2 text-white rounded-full px-5 py-2.5 text-sm border-amber-200/80 shadow-[0_0_20px_rgba(242,193,78,0.35)] hover:bg-white/10";
  const bg = { background: "rgba(12,20,32,0.66)" };
  const blur = (e: React.SyntheticEvent<HTMLButtonElement>) => e.currentTarget.blur();

  if (ui.riding) {
    const r = ui.riding;
    return (
      <div className="pointer-events-none fixed left-1/2 top-16 z-30 -translate-x-1/2 select-none" data-burj-ride>
        <div className="flex flex-col items-center rounded-2xl border border-amber-200/50 px-6 py-3 text-white shadow-lg" style={bg}>
          <div className="text-[10px] uppercase tracking-[0.35em] text-amber-100/70">{r.up ? "Sky Elevator · up" : "Sky Elevator · down"}</div>
          <div className="font-serif text-4xl font-bold tabular-nums text-amber-200">{r.floor}</div>
          <div className="text-xs tabular-nums text-white/70">{Math.round(r.height)} m</div>
        </div>
      </div>
    );
  }

  if (ui.jump) {
    const j = ui.jump;
    const deg = (j.bearing * 180) / Math.PI;
    const hold = (on: boolean) => props.burj.current?.brake(on);
    const steer = (s: number) => props.burj.current?.steer(s);
    const big = "pointer-events-auto rounded-full border-2 border-amber-200/80 px-5 py-4 text-base font-semibold text-white active:bg-white/20";
    return (
      <>
        <div className="pointer-events-none fixed left-1/2 top-16 z-30 -translate-x-1/2 select-none" data-burj-jump>
          <div className="flex items-center gap-5 rounded-2xl border border-amber-200/50 px-5 py-2.5 text-white shadow-lg" style={bg}>
            <div className="text-center">
              <div className="text-[10px] uppercase tracking-[0.3em] text-amber-100/70">Altitude</div>
              <div className="font-mono text-2xl font-bold tabular-nums">{Math.round(j.alt)} m</div>
            </div>
            <div className="text-center">
              <div className="text-[10px] uppercase tracking-[0.3em] text-amber-100/70">Speed</div>
              <div className="font-mono text-2xl tabular-nums">{Math.round(j.speed * 3.6)}</div>
            </div>
            <div className="flex flex-col items-center">
              <div className="text-[10px] uppercase tracking-[0.3em] text-amber-100/70">Target</div>
              <div className="flex items-center gap-2">
                <span className="inline-block text-xl text-amber-200" style={{ transform: `rotate(${deg}deg)` }}>
                  ↑
                </span>
                <span className="font-mono text-xl tabular-nums">{Math.round(j.dist)} m</span>
              </div>
            </div>
          </div>
          <div className="mt-2 text-center text-xs text-white/80 drop-shadow">
            {j.phase === "fall"
              ? j.canPull
                ? props.isTouch
                  ? "Tap Pull to open the canopy"
                  : "Space to pull the canopy"
                : "Freefall!"
              : j.stalled
                ? "Stalled! Let go of the brakes"
                : props.isTouch
                  ? "Steer to the target in the lake. Brake to flare."
                  : "A / D to steer, S to brake. Turns burn height."}
          </div>
        </div>
        {props.isTouch && (
          <div className="fixed bottom-6 left-0 right-0 z-30 flex select-none justify-center gap-3" data-burj-controls>
            {j.phase === "fall" ? (
              <button className={big} style={bg} disabled={!j.canPull} onPointerDown={() => props.burj.current?.pull()}>
                🪂 Pull
              </button>
            ) : (
              <>
                <button className={big} style={bg} onPointerDown={() => steer(-1)} onPointerUp={() => steer(0)} onPointerLeave={() => steer(0)} onPointerCancel={() => steer(0)}>
                  ◀ Left
                </button>
                <button className={big} style={{ ...bg, borderColor: j.brake ? "#fff" : undefined }} onPointerDown={() => hold(true)} onPointerUp={() => hold(false)} onPointerLeave={() => hold(false)} onPointerCancel={() => hold(false)}>
                  Brake
                </button>
                <button className={big} style={bg} onPointerDown={() => steer(1)} onPointerUp={() => steer(0)} onPointerLeave={() => steer(0)} onPointerCancel={() => steer(0)}>
                  Right ▶
                </button>
              </>
            )}
          </div>
        )}
      </>
    );
  }

  if (!ui.near) return null;
  return (
    <div className="flex flex-col items-center gap-2 pointer-events-auto select-none" data-burj>
      <button
        onClick={(e) => {
          props.onAct();
          blur(e);
        }}
        className={panel}
        style={bg}
      >
        {PROMPT[ui.near]}
        {props.isTouch ? "" : " (E)"}
      </button>
    </div>
  );
}
