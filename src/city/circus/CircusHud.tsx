/**
 * The Vibe Circus's HUD: the E prompt, the rider's buttons, the ringmaster's
 * trick board with the crowd meter, and the knife booth's first-person
 * overlay (knives left, score, clock, crosshair, the round's result).
 *
 * It polls `circus.ui()` itself, so City.tsx only has to mount it. While the
 * knife game is on it sets `vibe-circus-knife` on the body, which hides the
 * rest of the city's HUD (the same visibility trick as the cinema seat), and
 * keeps itself visible with `data-circus-keep`.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Circus, CircusUi, Trick } from "./index";

export function CircusHud(props: {
  circus: React.MutableRefObject<Circus | null>;
  isTouch: boolean;
  onAct: () => void;
  onHopOff: () => void;
  onLeap: () => void;
  onCommand: (t: Trick) => void;
  onKnifeAgain: () => void;
  onKnifeLeave: () => void;
}) {
  const [ui, setUi] = useState<CircusUi | null>(null);
  const lastKey = useRef("");
  const modeRef = useRef<CircusUi["mode"]>("walk");
  useEffect(() => {
    let id = 0;
    const tick = () => {
      const u = props.circus.current?.ui() ?? null;
      const show = u && (u.near || u.mode !== "walk") ? u : null;
      const key = show ? JSON.stringify(show) : "";
      if (key !== lastKey.current) {
        lastKey.current = key;
        setUi(show);
      }
      modeRef.current = show?.mode ?? "walk";
      id = window.setTimeout(tick, modeRef.current === "knife" ? 120 : 250);
    };
    tick();
    return () => window.clearTimeout(id);
  }, [props.circus]);

  const knifeOn = ui?.mode === "knife";
  useEffect(() => {
    document.body.classList.toggle("vibe-circus-knife", !!knifeOn);
    return () => document.body.classList.remove("vibe-circus-knife");
  }, [knifeOn]);

  // 1 to 5 call the ringmaster's tricks.
  const tricksRef = useRef<CircusUi["ringmaster"]>(null);
  tricksRef.current = ui?.ringmaster ?? null;
  const cmdRef = useRef(props.onCommand);
  cmdRef.current = props.onCommand;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const rm = tricksRef.current;
      if (!rm || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      const n = Number(e.key);
      if (n >= 1 && n <= rm.tricks.length) {
        e.preventDefault();
        cmdRef.current(rm.tricks[n - 1].id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!ui) return null;
  const panel = "glass-panel backdrop-blur-md border text-white";
  const bg = { background: "rgba(70,14,22,0.62)" };
  const k = (key: string) => (props.isTouch ? "" : ` (${key})`);
  const btn = `${panel} rounded-full px-5 py-2.5 text-sm border-2 border-amber-300/80 hover:bg-white/10 shadow-[0_0_24px_rgba(255,200,90,0.4)]`;
  const blur = (e: React.MouseEvent<HTMLButtonElement>) => e.currentTarget.blur();

  if (ui.knife) {
    const kn = ui.knife;
    // Portalled to the body: a backdrop-filter on any ancestor would make
    // `fixed` mean "fixed to that panel".
    return createPortal(
      <div data-circus-keep className="fixed inset-0 z-[55] pointer-events-none select-none" style={{ visibility: "visible" }}>
        <div className="absolute top-3 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 px-3 w-full max-w-[34rem]">
          <div className={`${panel} rounded-2xl px-4 py-2 border-amber-300/60 flex items-center gap-4 text-sm`} style={bg}>
            <span className="text-[10px] uppercase tracking-[0.2em] text-amber-200">🎈 Balloon Blades</span>
            <span className="font-bold tabular-nums">⭐ {kn.score}</span>
            <span className="tabular-nums">🎈 {kn.popped}/{kn.total}</span>
            <span className={`tabular-nums ${kn.time <= 10 ? "text-red-300" : ""}`}>⏱ {kn.time}s</span>
          </div>
          <div className="flex flex-wrap justify-center gap-0.5 text-base leading-none">
            {Array.from({ length: 15 }, (_, i) => (
              <span key={i} className={i < kn.left ? "" : "opacity-20 grayscale"}>
                🔪
              </span>
            ))}
          </div>
          {ui.toast && !kn.done && (
            <div className={`${panel} rounded-2xl px-4 py-1.5 text-xs text-amber-50 border-amber-200/40 text-center`} style={bg}>
              {ui.toast}
            </div>
          )}
        </div>
        {!kn.done && (
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
            <div className="w-6 h-6 rounded-full border-2 border-white/80 shadow-[0_0_6px_rgba(0,0,0,0.6)]" />
            <div className="absolute left-1/2 top-1/2 w-1 h-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white" />
          </div>
        )}
        {!kn.done && (
          <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 pointer-events-auto">
            <div className="text-[11px] text-white/85 text-center drop-shadow">{props.isTouch ? "Tap a balloon to throw. Drag to look." : "Click a balloon to throw (or Space at the crosshair). Drag to look."}</div>
            <button
              onClick={(e) => {
                props.onKnifeLeave();
                blur(e);
              }}
              className={`${panel} rounded-full px-4 py-2 text-xs border border-white/40 hover:bg-white/10`}
              style={bg}
            >
              Put the knife down{k("E")}
            </button>
          </div>
        )}
        {kn.done && (
          <div className="absolute inset-0 flex items-center justify-center p-4 pointer-events-auto">
            <div className={`${panel} rounded-3xl px-6 py-5 border-2 border-amber-300/80 text-center max-w-[22rem] w-full shadow-[0_0_40px_rgba(255,200,90,0.35)]`} style={{ background: "rgba(60,12,20,0.82)" }}>
              <div className="text-[11px] uppercase tracking-[0.25em] text-amber-200">Balloon Blades</div>
              <div className="text-lg font-bold mt-1">{kn.done.rank}</div>
              <div className="text-4xl font-black mt-2 tabular-nums text-amber-200">{kn.done.score}</div>
              <div className="text-xs text-white/80">
                {kn.done.popped} of {kn.done.total} balloons popped
                {kn.done.record ? " · New best!" : ` · Best ${kn.done.best}`}
              </div>
              {kn.done.prize > 0 && <div className="text-sm text-amber-100 mt-1">+{kn.done.prize} ✦</div>}
              <div className="flex gap-2 justify-center mt-4">
                <button
                  onClick={(e) => {
                    props.onKnifeAgain();
                    blur(e);
                  }}
                  className={btn}
                  style={bg}
                >
                  🔪 Again
                </button>
                <button
                  onClick={(e) => {
                    props.onKnifeLeave();
                    blur(e);
                  }}
                  className={`${panel} rounded-full px-4 py-2.5 text-sm border border-white/40 hover:bg-white/10`}
                  style={bg}
                >
                  Leave
                </button>
              </div>
            </div>
          </div>
        )}
      </div>,
      document.body,
    );
  }

  const meter = (
    <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.18em] text-amber-100/90">
      <span>👏 Crowd</span>
      <div className="w-24 h-1.5 rounded-full bg-white/15 overflow-hidden">
        <div className="h-full bg-gradient-to-r from-amber-300 to-rose-400" style={{ width: `${Math.round(ui.applause * 100)}%`, transition: "width 0.25s linear" }} />
      </div>
      <span className="tracking-normal">
        {Array.from({ length: 4 }, (_, i) => (
          <span key={i} className={i < ui.streak ? "text-amber-300" : "text-white/25"}>
            ●
          </span>
        ))}
      </span>
    </div>
  );

  return (
    <div className="flex flex-col items-center gap-2" data-circus>
      {ui.mode === "ride" && ui.ride ? (
        <div className={`${panel} rounded-2xl px-4 py-2 text-center border-amber-300/50`} style={bg}>
          <div className="text-[10px] uppercase tracking-[0.2em] text-amber-200">
            {ui.ride.kind === "lion" ? "🦁" : "🐘"} Riding {ui.ride.name}
          </div>
          <div className="text-[11px] text-white/80">
            {props.isTouch ? "Stick to steer, push all the way to gallop." : "W/S go, A/D turn, Shift gallop, Space leap."} {ui.ride.kind === "lion" ? "Gallop through a hoop!" : "Hop up on the drum!"}
          </div>
          {ui.inTent && <div className="mt-1 flex justify-center">{meter}</div>}
        </div>
      ) : ui.mode === "ringmaster" && ui.ringmaster ? (
        <div className={`${panel} rounded-2xl px-3 py-2.5 text-center border-amber-300/60 max-w-[26rem]`} style={bg}>
          <div className="text-[10px] uppercase tracking-[0.2em] text-amber-200">🎩 You're the ringmaster</div>
          <div className="mt-1 flex justify-center">{meter}</div>
          <div className="mt-2 flex flex-wrap justify-center gap-1.5">
            {ui.ringmaster.tricks.map((t, i) => (
              <button
                key={t.id}
                disabled={!t.ok}
                onClick={(e) => {
                  props.onCommand(t.id);
                  blur(e);
                }}
                className={`${panel} rounded-xl px-3 py-2 text-xs border ${t.ok ? "border-amber-300/70 hover:bg-white/10" : "border-white/15 opacity-45"}`}
                style={bg}
              >
                <span className="text-base mr-1">{t.emoji}</span>
                {t.label}
                {props.isTouch ? "" : <span className="text-white/50"> {i + 1}</span>}
              </button>
            ))}
          </div>
          <div className="text-[10px] text-white/60 mt-1.5">Four different tricks in a row = standing ovation</div>
        </div>
      ) : (
        <div className={`${panel} rounded-2xl px-4 py-1.5 text-center border-amber-300/40`} style={bg}>
          <div className="text-[10px] uppercase tracking-[0.2em] text-amber-200">🎪 Vibe Circus</div>
          <div className="text-[10px] text-white/70">{ui.stats}</div>
        </div>
      )}
      {ui.toast && (
        <div className={`${panel} rounded-2xl px-4 py-1.5 text-xs text-amber-50 border-amber-200/40 pointer-events-none max-w-[24rem] text-center`} style={bg}>
          {ui.toast}
        </div>
      )}
      <div className="flex gap-2 flex-wrap justify-center">
        {ui.mode === "ride" && ui.ride && (
          <>
            <button
              onClick={(e) => {
                props.onAct();
                blur(e);
              }}
              className={btn}
              style={bg}
            >
              {ui.ride.trick.emoji} {ui.ride.trick.label}
              {k("E")}
            </button>
            {props.isTouch && (
              <button
                onClick={(e) => {
                  props.onLeap();
                  blur(e);
                }}
                className={btn}
                style={bg}
              >
                💫 Leap
              </button>
            )}
            <button
              onClick={(e) => {
                props.onHopOff();
                blur(e);
              }}
              className={`${panel} rounded-full px-4 py-2.5 text-sm border border-white/30 hover:bg-white/10`}
              style={bg}
            >
              Climb off{k("F")}
            </button>
          </>
        )}
        {ui.mode === "ringmaster" && (
          <button
            onClick={(e) => {
              props.onAct();
              blur(e);
            }}
            className={`${panel} rounded-full px-4 py-2 text-xs border border-white/30 hover:bg-white/10`}
            style={bg}
          >
            Step down{k("E")}
          </button>
        )}
        {ui.mode === "walk" && ui.action && (
          <button
            onClick={(e) => {
              props.onAct();
              blur(e);
            }}
            className={btn}
            style={bg}
          >
            {ui.action.emoji} {ui.action.label}
            {k("E")}
          </button>
        )}
      </div>
    </div>
  );
}
