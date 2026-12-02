/**
 * The Deep Blue's HUD: the E prompt, where you are, and the Nautilus' gauges
 * (depth, speed, heading, and a bearing strip to Atlantis, Barnacle Bottom
 * and the Sub Pen). On a phone the helm adds Rise and Dive buttons; the stick
 * already steers and throttles.
 *
 * Polls for itself eight times a second, like the landmarks' HUD, so the page
 * does not re-render while the submarine moves. Portalled to <body> for the
 * same reason that one is: a transformed ancestor would capture `fixed`.
 */
import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { createPortal } from "react-dom";
import type { AbyssUi } from "./index";

const EMPTY: AbyssUi = { prompt: null, sub: null, place: null, air: false };

export function AbyssHud({
  ui: getUi,
  onAct,
  onLights,
  rise,
  compact,
}: {
  ui: MutableRefObject<(() => AbyssUi) | null>;
  onAct: () => void;
  onLights: () => void;
  rise: MutableRefObject<number>;
  compact?: boolean;
}) {
  const [ui, setUi] = useState<AbyssUi>(EMPTY);
  const last = useRef("");
  useEffect(() => {
    const id = window.setInterval(() => {
      const next = getUi.current?.() ?? EMPTY;
      const key = JSON.stringify({
        ...next,
        sub: next.sub
          ? {
              ...next.sub,
              depth: Math.round(next.sub.depth),
              speed: Math.round(next.sub.speed),
              heading: Math.round(next.sub.heading / 2),
              targets: next.sub.targets.map((t) => [Math.round(t.bearing / 2), Math.round(t.dist / 5)]),
            }
          : null,
      });
      if (key !== last.current) {
        last.current = key;
        setUi(next);
      }
    }, 125);
    return () => window.clearInterval(id);
  }, [getUi]);

  const hold = (v: number) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      rise.current = v;
    },
    onPointerUp: () => (rise.current = 0),
    onPointerLeave: () => (rise.current = 0),
    onPointerCancel: () => (rise.current = 0),
  });

  if (!ui.prompt && !ui.sub && !ui.place) return null;

  return createPortal(
    <>
      {ui.place && !ui.sub && (
        <div
          className="pointer-events-none fixed left-1/2 top-20 z-30 -translate-x-1/2 rounded-full border border-cyan-200/25 bg-[#03202c]/70 px-4 py-1.5 text-sm text-cyan-50 backdrop-blur"
          data-testid="abyss-place"
        >
          {ui.place === "Atlantis" ? "🔱" : ui.air ? "🫧" : "🐚"} {ui.place}
          {ui.air && <span className="ml-2 text-xs text-cyan-200/80">air pocket · walk around</span>}
        </div>
      )}
      {ui.sub && (
        <div
          className="pointer-events-none fixed left-1/2 top-16 z-30 w-[min(92vw,30rem)] -translate-x-1/2 rounded-2xl border border-amber-300/30 bg-[#03202c]/75 px-4 py-2 text-cyan-50 shadow-xl backdrop-blur"
          data-testid="abyss-sub"
        >
          <div className="flex items-center justify-between gap-3 text-xs uppercase tracking-[0.18em] text-amber-200/90">
            <span>🚢 Vibe Nautilus</span>
            <span className="font-mono normal-case tracking-normal text-cyan-100/80">{ui.sub.lights ? "lamps on" : "lamps off"}</span>
          </div>
          <div className="mt-1 grid grid-cols-3 gap-2 text-center font-mono tabular-nums">
            <div>
              <div className="text-[10px] uppercase tracking-widest text-cyan-200/70">Depth</div>
              <div className="text-lg font-bold text-cyan-50">{ui.sub.surfaced ? "SURF" : `${ui.sub.depth.toFixed(0)} m`}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-widest text-cyan-200/70">Speed</div>
              <div className="text-lg font-bold text-cyan-50">{ui.sub.speed.toFixed(0)} kn</div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-widest text-cyan-200/70">Heading</div>
              <div className="text-lg font-bold text-cyan-50">{String(Math.round(ui.sub.heading)).padStart(3, "0")}°</div>
            </div>
          </div>
          {/* Bearing strip: each place sits where it is relative to the nose. */}
          <div className="relative mt-1.5 h-7 overflow-hidden rounded-full bg-black/35">
            <div className="absolute left-1/2 top-0 h-full w-px bg-amber-300/70" />
            {ui.sub.targets.map((t) => {
              const x = Math.max(-1, Math.min(1, t.bearing / 90));
              const off = Math.abs(t.bearing) > 90;
              return (
                <div
                  key={t.name}
                  className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full px-1.5 text-[11px] ${off ? "text-cyan-100/50" : "text-cyan-50"}`}
                  style={{ left: `${50 + x * 46}%` }}
                >
                  {off ? (t.bearing < 0 ? "◀ " : "") : ""}
                  {t.emoji} {compact ? "" : t.name} {Math.round(t.dist)} m{off ? (t.bearing > 0 ? " ▶" : "") : ""}
                </div>
              );
            })}
          </div>
          {!compact && (
            <div className="mt-1 text-center text-[11px] text-cyan-100/70">
              W/S throttle · A/D steer · Space rise · Shift/C dive · R turbo · L lamps · E out
            </div>
          )}
        </div>
      )}
      {ui.sub && compact && (
        <div className="fixed bottom-[13rem] right-4 z-40 flex flex-col gap-3" data-testid="abyss-helm">
          <button {...hold(1)} className="h-14 w-14 rounded-full border border-cyan-200/40 bg-[#03202c]/75 text-lg text-white shadow-lg backdrop-blur active:bg-cyan-700/70">
            ▲
          </button>
          <button {...hold(-1)} className="h-14 w-14 rounded-full border border-cyan-200/40 bg-[#03202c]/75 text-lg text-white shadow-lg backdrop-blur active:bg-cyan-700/70">
            ▼
          </button>
          <button onClick={onLights} className="h-11 w-14 rounded-full border border-amber-200/40 bg-[#03202c]/75 text-base text-white shadow-lg backdrop-blur">
            💡
          </button>
        </div>
      )}
      {ui.prompt && (
        <button
          onClick={(e) => {
            onAct();
            e.currentTarget.blur();
          }}
          className={`fixed left-1/2 z-40 -translate-x-1/2 rounded-full border border-cyan-300/40 bg-[#03202c]/75 px-5 py-2.5 text-sm font-medium text-white shadow-lg backdrop-blur transition hover:bg-[#03202c]/90 ${
            compact ? "bottom-[19rem]" : "bottom-28"
          }`}
          data-testid="abyss-prompt"
        >
          {ui.prompt.emoji} {ui.prompt.label}
          {!compact && <span className="ml-2 rounded bg-white/15 px-1.5 py-0.5 font-mono text-xs text-cyan-200">E</span>}
        </button>
      )}
    </>,
    document.body,
  );
}
