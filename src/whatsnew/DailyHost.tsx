/**
 * The Daily, once a day. The first time somebody opens the front page on a
 * given day, and there is a fresh film they have not seen, it plays over the
 * page. Never inside a world (nobody wants a film over a race), never under
 * a test browser (it would sit on top of every capture), and `?daily` on the
 * front page forces it for a look.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation } from "react-router-dom";
import { X } from "lucide-react";
import DailyFilm from "./DailyFilm";
import { DAILY, dailyToShow, dayLabel, markDailyShown, type DailyEpisode } from "./daily";

export default function DailyHost() {
  const { pathname, search } = useLocation();
  const [ep, setEp] = useState<DailyEpisode | null>(null);

  useEffect(() => {
    if (pathname !== "/") return;
    const forced = new URLSearchParams(search).has("daily");
    if (!forced && typeof navigator !== "undefined" && navigator.webdriver) return;
    const pick = forced ? DAILY[0] ?? null : dailyToShow();
    if (!pick) return;
    // Let the front page paint first; the film is a greeting, not a gate.
    const t = window.setTimeout(() => {
      setEp(pick);
      markDailyShown(pick);
    }, 900);
    return () => window.clearTimeout(t);
    // Only on arrival at the front page, not on every query change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  useEffect(() => {
    if (pathname !== "/") setEp(null);
  }, [pathname]);

  useEffect(() => {
    if (!ep) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setEp(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ep]);

  if (!ep) return null;
  const close = () => setEp(null);

  return createPortal(
    <div
      className="fixed inset-0 z-[85] flex items-end justify-center bg-black/60 backdrop-blur-sm duration-200 animate-in fade-in sm:items-center"
      onClick={close}
      role="dialog"
      aria-modal="true"
      aria-label={`${dayLabel(ep.date)} in the Vibe Verse`}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-[#0b0f1f]/95 text-white shadow-2xl duration-300 animate-in slide-in-from-bottom-10 sm:rounded-3xl sm:zoom-in-95"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-5 pb-3 pt-4">
          <div className="mr-auto">
            <h2 className="font-heading text-[17px] font-bold leading-tight">{dayLabel(ep.date)} in the Vibe Verse</h2>
            <p className="text-[12px] text-white/55">{dayLabel(ep.date) === "Today" ? "What changed since yesterday, in under a minute" : "The latest film, in under a minute"}</p>
          </div>
          <button type="button" onClick={close} className="rounded-full p-2 text-white/70 hover:bg-white/10 hover:text-white" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto overscroll-contain px-4 pb-4">
          <DailyFilm ep={ep} collapsed />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-1">
            <Link to="/whats-new" onClick={close} className="text-[12.5px] font-semibold text-white/70 hover:text-white">
              Every day so far →
            </Link>
            <button type="button" onClick={close} className="rounded-full bg-white px-4 py-2 text-[13px] font-bold text-[#0b0f1f] hover:bg-white/90">
              Let's go
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
