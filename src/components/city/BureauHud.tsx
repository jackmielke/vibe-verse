/**
 * The on-screen half of The Bureau Strikes (the raid itself is
 * src/city/bureau): the event chip with the five buildings, Stamford's and
 * Vibey's subtitles, the Rip the tape button, and the Bureau Report reader.
 */
import { useEffect, useRef, useState } from "react";
import type { BureauHud as Hud } from "@/city/bureau";
import { mmss } from "@/city/bureau/layout";
import { toast } from "@/city/quietToast";

const WHO: Record<string, { name: string; color: string }> = {
  STAMFORD: { name: "Undersecretary Stamford", color: "#fca5a5" },
  VIBEY: { name: "Vibey", color: "#ffd166" },
  INSPECTOR: { name: "Inspector", color: "#86efac" },
};

const RESULT = {
  city: "🏙️ Bureau raid over: the city held!",
  bureau: "📋 Bureau raid over: the Bureau won. The tape stays up.",
} as const;

const DOT: Record<string, string> = { free: "🟢", walking: "🚶", stamping: "🟡", held: "🔴" };

export function BureauHud(props: {
  hud: Hud;
  touch: boolean;
  muted: boolean;
  onGo: () => void;
  onDismiss: () => void;
  onRead: () => void;
  /** Hold to rip, for a touch screen (true down, false up). */
  onRip: (down: boolean) => void;
}) {
  const { hud, touch, muted } = props;
  const toasted = useRef(0);
  useEffect(() => {
    if (!hud.outcome || toasted.current === hud.id) return;
    if (hud.endedAgo < 0 || hud.endedAgo > 10) return;
    if (hud.kos <= 0 && hud.freed <= 0) return;
    toasted.current = hud.id;
    const you = `You knocked over ${hud.kos} inspector${hud.kos === 1 ? "" : "s"}${hud.freed ? ` and freed ${hud.freed} building${hud.freed === 1 ? "" : "s"}` : ""}${hud.paid ? `, +${hud.paid} ✦` : ""}.`;
    toast(`${RESULT[hud.outcome]} ${you}`);
  }, [hud.outcome, hud.id, hud.endedAgo, hud.kos, hud.freed, hud.paid]);
  const live = hud.phase !== "quiet";
  return (
    <>
      {!muted && live && (
        <div data-testid="bureau" className="fixed top-[calc(env(safe-area-inset-top)+6.6rem)] md:top-[7.4rem] left-1/2 -translate-x-1/2 z-30 pointer-events-auto">
          <div
            className="rounded-2xl px-3.5 py-2 text-white text-xs shadow-xl border border-rose-200/40 w-[min(22rem,calc(100vw-2rem))]"
            style={{ background: "linear-gradient(180deg, rgba(92,18,32,0.9), rgba(28,8,14,0.9))", backdropFilter: "blur(8px)" }}
          >
            <div className="flex items-center justify-between gap-3">
              <span className="font-heading font-black tracking-[0.14em] text-rose-100 whitespace-nowrap">📋 THE BUREAU STRIKES</span>
              <span className="ml-auto tabular-nums font-semibold text-rose-200 whitespace-nowrap">
                {hud.phase === "warning" ? `starts in ${mmss(hud.left)}` : hud.phase === "raid" ? mmss(hud.left) : `next in ${mmss(hud.untilNext)}`}
              </span>
              {!hud.inField && (
                <button
                  data-testid="bureau-dismiss"
                  onClick={props.onDismiss}
                  aria-label="Not now"
                  title="Not now"
                  className="-mr-1.5 shrink-0 grid place-items-center w-6 h-6 rounded-full text-rose-100/70 hover:text-white hover:bg-white/15"
                >
                  ✕
                </button>
              )}
            </div>
            {hud.phase !== "wrap" && (
              <div className="mt-1 text-rose-100/90">
                <b className="text-amber-200">{hud.directive.title}.</b> {hud.lunch ? "LUNCH BREAK! Free everything now!" : hud.directive.rule}
              </div>
            )}
            {hud.phase === "wrap" && hud.outcome && (
              <div className="mt-1 flex items-center gap-2">
                <span className="text-rose-100/90 truncate">{RESULT[hud.outcome]}</span>
                <button data-testid="bureau-read" onClick={props.onRead} className="ml-auto shrink-0 rounded-full bg-amber-300 text-slate-900 font-bold px-2.5 py-0.5 hover:bg-white">
                  Read it
                </button>
              </div>
            )}
            {hud.phase === "raid" && hud.targets.length > 0 && (
              <div className="mt-1.5 grid grid-cols-1 gap-0.5">
                {hud.targets.map((t) => (
                  <div key={t.key} className="flex items-center gap-1.5">
                    <span>{DOT[t.state]}</span>
                    <span className="truncate capitalize">{t.name.replace(/^the /, "")}</span>
                    {t.state === "stamping" && (
                      <span className="ml-auto w-16 h-1.5 rounded-full bg-white/15 overflow-hidden">
                        <span className="block h-full bg-amber-300" style={{ width: `${Math.round(t.stamp * 100)}%` }} />
                      </span>
                    )}
                    {t.state === "held" && <span className="ml-auto font-bold text-rose-300">ON HOLD{t.guarded ? " · guarded" : ""}</span>}
                  </div>
                ))}
              </div>
            )}
            {(hud.phase === "warning" || hud.phase === "raid") && !hud.inField && (
              <div className="mt-1.5 flex justify-end gap-1.5">
                <button onClick={props.onDismiss} className="rounded-full border border-rose-200/40 text-rose-100 font-semibold px-2.5 py-0.5 hover:bg-white/15">
                  Not now
                </button>
                <button data-testid="bureau-go" onClick={props.onGo} className="rounded-full bg-rose-300 text-slate-900 font-bold px-2.5 py-0.5 hover:bg-white">
                  Go there
                </button>
              </div>
            )}
          </div>
        </div>
      )}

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

      {/* At a taped-up building: rip it off (hold E, or hold the button). */}
      {hud.near && (
        <div className="fixed bottom-[calc(env(safe-area-inset-bottom)+6rem)] md:bottom-16 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1">
          <button
            data-testid="bureau-rip"
            onPointerDown={(e) => { e.preventDefault(); props.onRip(true); }}
            onPointerUp={() => props.onRip(false)}
            onPointerLeave={() => props.onRip(false)}
            onPointerCancel={() => props.onRip(false)}
            disabled={hud.near.guarded}
            className="relative overflow-hidden rounded-full px-4 py-2 text-sm font-semibold text-white border border-white/30 shadow-lg select-none touch-none disabled:opacity-80"
            style={{ background: hud.near.guarded ? "rgba(60,10,20,0.85)" : "linear-gradient(90deg,#b91c1c,#f59e0b)" }}
          >
            <span className="absolute inset-y-0 left-0 bg-white/30" style={{ width: `${Math.round(hud.rip * 100)}%` }} />
            <span className="relative">
              {hud.near.guarded
                ? `🛡️ An inspector is guarding ${hud.near.name}. Knock them over first!`
                : `✂️ Hold${touch ? "" : " E"} to rip the tape off ${hud.near.name}`}
            </span>
          </button>
        </div>
      )}

      {/* The forecourt board. */}
      {hud.atBoard && !hud.near && (
        <div className="fixed bottom-[calc(env(safe-area-inset-bottom)+6rem)] md:bottom-16 left-1/2 -translate-x-1/2 z-30">
          <button data-testid="bureau-board" onClick={props.onRead} className="rounded-full px-4 py-2 text-sm font-semibold text-slate-900 bg-amber-300 border border-white/40 shadow-lg">
            📰 Read the Bureau Report{touch ? "" : " (E)"}
          </button>
        </div>
      )}
    </>
  );
}

/** The comic, full screen, with every raid the ledger remembers. */
export function BureauReader(props: {
  raids: Array<{ id: number }>;
  draw: (cv: HTMLCanvasElement, raidId?: number) => void;
  onClose: () => void;
}) {
  const ids = [...props.raids].map((r) => r.id).sort((a, b) => b - a);
  const [i, setI] = useState(0);
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    const cv = document.createElement("canvas");
    props.draw(cv, ids[i]);
    setSrc(cv.toDataURL("image/jpeg", 0.9));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i, ids.length]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") props.onClose();
      if (e.key === "ArrowRight") setI((v) => Math.min(ids.length - 1, v + 1));
      if (e.key === "ArrowLeft") setI((v) => Math.max(0, v - 1));
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [ids.length, props]);
  return (
    <div data-testid="bureau-reader" className="fixed inset-0 z-[60] bg-black/80 grid place-items-center p-3" onClick={props.onClose}>
      <div className="relative max-h-full flex flex-col items-center gap-2" onClick={(e) => e.stopPropagation()}>
        {src && <img src={src} alt="The Bureau Report" className="max-h-[calc(100dvh-5rem)] w-auto rounded-lg shadow-2xl border-4 border-black" />}
        <div className="flex items-center gap-2 text-white text-sm">
          <button disabled={i >= ids.length - 1} onClick={() => setI(i + 1)} className="rounded-full bg-white/15 px-3 py-1 disabled:opacity-30">‹ Older</button>
          <span className="tabular-nums text-white/80">{ids.length ? `${i + 1} of ${ids.length}` : "Preview"}</span>
          <button disabled={i <= 0} onClick={() => setI(i - 1)} className="rounded-full bg-white/15 px-3 py-1 disabled:opacity-30">Newer ›</button>
          <button onClick={props.onClose} className="rounded-full bg-amber-300 text-slate-900 font-bold px-3 py-1 ml-2">Close</button>
        </div>
      </div>
    </div>
  );
}
