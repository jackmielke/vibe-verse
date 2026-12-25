/**
 * The on-screen half of the Nightly Show (the show is src/city/nightly):
 * one chip. Ten minutes out it calls everybody, with Go there; at the show it
 * is a small countdown to the next thing; afterwards, one goodbye line.
 * The ✕ closes it in every state, at the venue too (Jack, Dec 25 2026), for
 * the rest of that night's show.
 */
import type { ShowKind } from "@/city/nightly/schedule";
import { mmss, SHOWS } from "@/city/nightly/schedule";

export interface NightlyHudState {
  id: number;
  kind: ShowKind;
  phase: "call" | "show" | "after";
  /** Seconds to the start (call) or to the next beat of the show. */
  left: number;
  /** What `left` counts down to, at the show. */
  next: string | null;
  at: boolean;
  /** Other players at the show right now. */
  here: number;
  starts: string;
  tomorrow: ShowKind;
}

export function NightlyHud(props: { hud: NightlyHudState; muted: boolean; onGo: () => void; onDismiss: () => void }) {
  const { hud, muted } = props;
  if (muted) return null;
  const def = SHOWS[hud.kind];
  const crowd = hud.here > 0 ? `${hud.here} ${hud.here === 1 ? "person" : "people"} there now` : null;
  return (
    <div data-testid="nightly" className="fixed top-[calc(env(safe-area-inset-top)+6.6rem)] md:top-[7.4rem] left-1/2 -translate-x-1/2 z-30 pointer-events-auto">
      <div
        className="rounded-2xl px-3.5 py-2 text-white text-xs shadow-xl border border-violet-200/40 w-[min(22rem,calc(100vw-2rem))]"
        style={{ background: "linear-gradient(180deg, rgba(40,22,92,0.9), rgba(10,8,30,0.9))", backdropFilter: "blur(8px)" }}
      >
        <div className="flex items-center justify-between gap-3">
          <span className="font-heading font-black tracking-[0.14em] text-violet-100 whitespace-nowrap">🌙 TONIGHT&apos;S SHOW</span>
          <span className="ml-auto tabular-nums font-semibold text-violet-200 whitespace-nowrap">
            {hud.phase === "call" ? `starts in ${mmss(hud.left)}` : hud.phase === "show" ? (hud.next ? `${hud.next} ${mmss(hud.left)}` : "on now") : ""}
          </span>
          <button
            data-testid="nightly-dismiss"
            onClick={props.onDismiss}
            aria-label="Close"
            title="Close"
            className="-mr-1.5 shrink-0 grid place-items-center w-6 h-6 rounded-full text-violet-100/70 hover:text-white hover:bg-white/15"
          >
            ✕
          </button>
        </div>
        {hud.phase !== "after" ? (
          <div className="mt-1 text-violet-100/90">
            <b className="text-amber-200">
              {def.emoji} {def.title}
            </b>{" "}
            at {def.place}, {hud.starts}. {hud.at ? (crowd ? `${crowd}.` : hud.phase === "call" ? "You're here early." : "Enjoy the show.") : def.blurb}
          </div>
        ) : (
          <div className="mt-1 text-violet-100/90">
            Thanks for coming. Tomorrow night: <b className="text-amber-200">{SHOWS[hud.tomorrow].emoji} {SHOWS[hud.tomorrow].title}</b>.
          </div>
        )}
        {!hud.at && hud.phase !== "after" && (
          <div className="mt-1.5 flex items-center justify-end gap-1.5">
            {crowd && <span className="mr-auto text-violet-200/80">{crowd}</span>}
            <button onClick={props.onDismiss} className="rounded-full border border-violet-200/40 text-violet-100 font-semibold px-2.5 py-0.5 hover:bg-white/15">
              Not now
            </button>
            <button data-testid="nightly-go" onClick={props.onGo} className="rounded-full bg-violet-300 text-slate-900 font-bold px-2.5 py-0.5 hover:bg-white">
              Go there
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
