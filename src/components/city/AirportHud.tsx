/**
 * Vibe Airport's screens: the Vibe Air booking card (at the check-in desk or
 * Gate 1), the captain's banner while you fly, the white-out on arrival and
 * the ticket in your pocket. The proximity pills live with the page's others.
 * Paying is the page's job; this only asks.
 */
import { useEffect } from "react";
import { CARGO_LINE, DESTINATIONS, type AirportUi } from "@/city/airport";

export function AirportHud(props: {
  ui: AirportUi | null;
  open: boolean;
  balance: number;
  onBook: (dest: number, cargo: boolean) => void;
  onClose: () => void;
  onSkip: () => void;
}) {
  const { ui, open, balance, onBook, onClose, onSkip } = props;
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);

  const fl = ui?.flight ?? null;
  const atGate = ui?.spot === "gate";
  return (
    <>
      {fl && (
        <>
          <div className="pointer-events-none fixed inset-0 z-[58] bg-white" style={{ opacity: fl.fade }} />
          <div className="pointer-events-none fixed left-1/2 top-16 z-[60] w-[min(92vw,560px)] -translate-x-1/2 text-center text-white" data-airport-phase={fl.phase}>
            <div className="rounded-2xl border border-violet-300/50 bg-black/55 px-5 py-2 backdrop-blur-md">
              <div className="text-[10px] font-semibold uppercase tracking-[0.25em] text-teal-200/90">
                ✦ Vibe Air · {DESTINATIONS[fl.dest].flight}
                {fl.cargo ? " · cargo hold" : ""}
              </div>
              <div className="font-black tracking-wide text-2xl">{fl.headline}</div>
              <div className="text-xs text-violet-100/85">{fl.caption}</div>
            </div>
            {fl.phase !== "arriving" && (
              <button
                onClick={(e) => {
                  onSkip();
                  e.currentTarget.blur();
                }}
                className="pointer-events-auto mt-2 rounded-full border border-white/25 bg-black/45 px-3 py-1 text-xs text-white/85 hover:bg-white/10"
              >
                Skip to {DESTINATIONS[fl.dest].name} ⏭
              </button>
            )}
          </div>
        </>
      )}
      {!fl && ui?.here && ui.ticket && !open && (
        <div className="pointer-events-none fixed left-1/2 top-[118px] z-30 -translate-x-1/2 rounded-full border border-violet-300/40 bg-black/55 px-3 py-1 text-xs text-white backdrop-blur">
          🎫 {DESTINATIONS[ui.ticket.dest].flight} to {DESTINATIONS[ui.ticket.dest].name}
          {ui.ticket.cargo ? " (cargo)" : ""} · {ui.cleared ? "boarding at Gate 1" : "security next, then Gate 1"}
        </div>
      )}
      {open && (
        <div className="pointer-events-auto fixed left-1/2 top-1/2 z-[60] flex max-h-[86vh] w-[min(94vw,460px)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl border border-violet-300/30 bg-slate-950/90 text-white shadow-2xl backdrop-blur-md" data-airport-booking>
          <div className="flex items-start justify-between gap-2 border-b border-white/10 px-4 pb-2 pt-3">
            <div>
              <div className="text-lg font-bold">✦ Vibe Air · where to?</div>
              <div className="text-xs text-white/65">
                {atGate ? "Gate 1. Pick a seat and we push back right away." : "Buy here, then security, then Gate 1."} {CARGO_LINE}
              </div>
            </div>
            <button onClick={onClose} className="rounded-full px-2 text-white/70 hover:bg-white/10 hover:text-white" aria-label="Close">
              ✕
            </button>
          </div>
          <div className="flex flex-col gap-2 overflow-y-auto p-3">
            {DESTINATIONS.map((d, i) => {
              const can = balance >= d.fare;
              return (
                <div key={d.key} className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2">
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">{d.emoji}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold">
                        {d.name} <span className="font-mono text-[11px] font-normal text-teal-200/80">{d.flight}</span>
                      </span>
                      <span className="block text-xs text-white/65">{d.blurb}</span>
                    </span>
                  </div>
                  <div className="mt-2 flex gap-2">
                    <button
                      disabled={!can}
                      onClick={(e) => {
                        onBook(i, false);
                        e.currentTarget.blur();
                      }}
                      className={`flex-1 rounded-full px-3 py-1 text-xs font-semibold transition ${can ? "bg-amber-300 text-slate-900 hover:bg-amber-200" : "cursor-not-allowed bg-white/10 text-white/40"}`}
                    >
                      Economy · {d.fare} ✦
                    </button>
                    <button
                      onClick={(e) => {
                        onBook(i, true);
                        e.currentTarget.blur();
                      }}
                      className="flex-1 rounded-full border border-white/20 px-3 py-1 text-xs text-white/85 hover:bg-white/10"
                    >
                      🧳 Cargo · free
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="border-t border-white/10 px-4 py-2 text-right text-xs text-white/60">You have {Math.max(0, Math.round(balance))} ✦</div>
        </div>
      )}
    </>
  );
}
