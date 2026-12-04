/**
 * The on-screen half of the Snow War (the war itself is src/city/snowwar):
 * the event chip at the top, the battle bar, the result card, subtitles for
 * the Admiral and the crew, the snowmobile button and the frozen vignette.
 */
import type { SnowWarHud as Hud } from "@/city/snowwar/snowWar";
import { mmss } from "@/city/snowwar/schedule";

const WHO: Record<string, { name: string; color: string }> = {
  ADMIRAL: { name: "The Admiral", color: "#9fe3ff" },
  VIBEY: { name: "Vibey", color: "#ffd166" },
  INSPECTOR: { name: "The Inspector", color: "#c4b5fd" },
  FROSTWING: { name: "Frostwing", color: "#7dd3fc" },
};

const RESULT = {
  victory: { title: "VICTORY", line: "The Ice Fortress fell. Vibe City stays loud.", color: "#ffd166" },
  held: { title: "THE FORTS HELD", line: "The Frostwing pulled back to the ice.", color: "#86efac" },
  frozen: { title: "FROZEN", line: "The Frostwing reached the plaza. Lovely and quiet, says the Admiral.", color: "#9fe3ff" },
} as const;

export function SnowWarHud(props: {
  hud: Hud;
  touch: boolean;
  onGo: () => void;
  onRide: () => void;
  /** "Not now": hide the chip, the captions and the result for this war. */
  onDismiss: () => void;
  /**
   * Nothing but your own snowmobile and the ice. Set after "Not now", and in
   * the first moments after arriving, unless you are standing in the battle.
   */
  muted: boolean;
}) {
  const { hud, touch, muted } = props;
  const k = touch ? "" : " (E)";
  return (
    <>
      {/* The chip: what is happening and how long for. */}
      {!muted && <div
        data-testid="snow-war"
        className="fixed top-[calc(env(safe-area-inset-top)+6.6rem)] md:top-[7.4rem] left-1/2 -translate-x-1/2 z-30 pointer-events-auto"
      >
        <div
          className="rounded-2xl px-3.5 py-2 text-white text-xs shadow-xl border border-sky-200/40 w-[min(21rem,calc(100vw-2rem))]"
          style={{ background: "linear-gradient(180deg, rgba(14,42,72,0.88), rgba(6,18,31,0.88))", backdropFilter: "blur(8px)" }}
        >
          <div className="flex items-center justify-between gap-3">
            <span className="font-heading font-black tracking-[0.18em] text-sky-100 whitespace-nowrap">❄️ SNOW WAR</span>
            <span className="ml-auto tabular-nums font-semibold text-sky-200 whitespace-nowrap">
              {hud.phase === "warning" ? `starts in ${mmss(hud.left)}` : hud.phase === "battle" ? mmss(hud.left) : hud.phase === "wrap" ? `next in ${mmss(hud.untilNext)}` : ""}
            </span>
            {!hud.inField && hud.phase !== "warning" && (
              <button
                data-testid="snow-war-dismiss"
                onClick={props.onDismiss}
                aria-label="Not now"
                title="Not now"
                className="-mr-1.5 shrink-0 grid place-items-center w-6 h-6 rounded-full text-sky-100/70 hover:text-white hover:bg-white/15"
              >
                ✕
              </button>
            )}
          </div>
          {hud.phase === "warning" && (
            <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
              <span className="text-sky-100/90">Frostwing sighted on the parade street</span>
              {!hud.inField && (
                <span className="ml-auto shrink-0 flex items-center gap-1.5">
                  <button
                    data-testid="snow-war-notnow"
                    onClick={props.onDismiss}
                    className="rounded-full border border-sky-200/40 text-sky-100 font-semibold px-2.5 py-0.5 hover:bg-white/15"
                  >
                    Not now
                  </button>
                  <button
                    data-testid="snow-war-go"
                    onClick={props.onGo}
                    className="rounded-full bg-sky-300 text-slate-900 font-bold px-2.5 py-0.5 hover:bg-white"
                  >
                    Go there
                  </button>
                </span>
              )}
            </div>
          )}
          {hud.phase === "battle" && (
            <div className="mt-1.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sky-100/90 truncate">
                  {hud.outcome === "victory" ? "🏆 The Ice Fortress fell!" : hud.outcome === "frozen" ? "🧊 The plaza froze" : hud.waveName}
                </span>
                {!hud.inField && (
                  <button onClick={props.onGo} className="shrink-0 rounded-full bg-sky-300 text-slate-900 font-bold px-2.5 py-0.5 hover:bg-white">
                    Join
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className="w-16 shrink-0 text-sky-100/80">Fortress</span>
                <div className="flex-1 h-2 rounded-full bg-white/15 overflow-hidden">
                  <div className="h-full rounded-full transition-all" style={{ width: `${Math.round(hud.fortress * 100)}%`, background: "linear-gradient(90deg,#7dd3fc,#e0f2fe)" }} />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-16 shrink-0 text-sky-100/80">Our forts</span>
                <div className="flex gap-1.5">
                  {hud.forts.map((f, i) => (
                    <span
                      key={i}
                      title={f >= 1 ? "Frozen" : `${Math.round(f * 100)}% frozen`}
                      className="relative w-6 h-5 rounded-md overflow-hidden border border-white/40"
                      style={{ background: "linear-gradient(90deg,#ff3b5c,#ffe14d,#22c3ee,#8b5cf6)" }}
                    >
                      <span className="absolute inset-x-0 bottom-0 bg-sky-100/90" style={{ height: `${Math.round(f * 100)}%` }} />
                      {f >= 1 && <span className="absolute inset-0 grid place-items-center text-[10px]">🧊</span>}
                    </span>
                  ))}
                </div>
                <span className="ml-auto tabular-nums text-sky-100/80">🐧 {hud.squad} · KOs {hud.kos}</span>
              </div>
            </div>
          )}
        </div>
      </div>}

      {/* The result. */}
      {!muted && hud.outcome && (hud.phase === "wrap" || (hud.endedAgo >= 0 && hud.endedAgo < 10)) && (
        <div className="fixed top-[30%] left-1/2 -translate-x-1/2 z-30 pointer-events-none text-center animate-in fade-in zoom-in duration-500">
          <div
            className="font-heading font-black tracking-[0.2em] text-4xl md:text-6xl"
            style={{ color: RESULT[hud.outcome].color, textShadow: "0 0 24px rgba(125,211,252,0.8), 0 4px 0 rgba(0,0,0,0.45)" }}
          >
            {RESULT[hud.outcome].title}
          </div>
          <div className="mt-2 text-white text-sm md:text-base drop-shadow">{RESULT[hud.outcome].line}</div>
          {(hud.kos > 0 || hud.paid > 0) && (
            <div className="mt-1 text-sky-100 text-xs md:text-sm drop-shadow">
              You knocked down {hud.kos} Frostwing{hud.paid ? ` · +${hud.paid} ✦` : ""}
            </div>
          )}
        </div>
      )}

      {/* Subtitles. */}
      {!muted && hud.caption && (
        <div className="fixed bottom-[calc(env(safe-area-inset-bottom)+9.5rem)] md:bottom-28 left-1/2 -translate-x-1/2 z-30 pointer-events-none w-[min(40rem,calc(100vw-2rem))] text-center">
          <span className="inline-block rounded-xl px-3 py-1.5 bg-black/60 text-white text-sm md:text-base leading-snug">
            <b className="font-heading tracking-wide mr-1.5" style={{ color: WHO[hud.caption.who]?.color }}>
              {WHO[hud.caption.who]?.name ?? hud.caption.who}:
            </b>
            {hud.caption.text}
          </span>
        </div>
      )}

      {/* Snowmobile. */}
      {(hud.nearSled || hud.riding) && (
        <div className="fixed bottom-[calc(env(safe-area-inset-bottom)+6rem)] md:bottom-16 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1">
          <button
            data-testid="snowmobile"
            onClick={props.onRide}
            className="rounded-full px-4 py-2 text-sm font-semibold text-white border border-white/30 shadow-lg"
            style={{ background: hud.riding ? "rgba(15,23,42,0.8)" : "linear-gradient(90deg,#ff3b5c,#8b5cf6)" }}
          >
            {hud.riding ? `🛑 Get off${k}` : `🛷 Ride the snowmobile${k}`}
          </button>
          {hud.riding && !touch && <span className="text-[11px] text-white/80 drop-shadow">W/S throttle · A/D steer · Space hop · Z throws</span>}
        </div>
      )}

      {/* Frozen in a block of ice. */}
      {hud.frozen > 0 && (
        <div
          aria-hidden
          className="fixed inset-0 z-40 pointer-events-none"
          style={{
            opacity: Math.min(1, hud.frozen * 1.5),
            background: "radial-gradient(ellipse at center, rgba(200,236,255,0) 45%, rgba(170,225,255,0.55) 80%, rgba(225,245,255,0.9) 100%)",
            boxShadow: "inset 0 0 80px rgba(160,220,255,0.9)",
          }}
        >
          <div className="absolute top-1/3 w-full text-center font-heading font-black text-2xl text-sky-50 tracking-[0.25em] drop-shadow">FROZEN!</div>
        </div>
      )}
    </>
  );
}
