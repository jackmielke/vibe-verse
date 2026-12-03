/**
 * One day's film with its write-up. Used in the once-a-day popup and above
 * each day in What's New. The video is never fetched until somebody presses
 * play (preload="none"), so a long timeline costs a poster per day.
 */
import { useState } from "react";
import type { DailyEpisode } from "./daily";
import { dayLabel } from "./index";

export default function DailyFilm({
  ep,
  autoPlay = false,
  compact = false,
  collapsed = compact,
  onPlay,
}: {
  ep: DailyEpisode;
  autoPlay?: boolean;
  compact?: boolean;
  /** Show only the first paragraph until asked. */
  collapsed?: boolean;
  onPlay?: () => void;
}) {
  const [more, setMore] = useState(!collapsed);
  const words = more ? ep.writeup : ep.writeup.slice(0, 1);

  return (
    <article className="overflow-hidden rounded-2xl border border-amber-200/15 bg-gradient-to-b from-amber-200/[0.06] to-white/[0.02]">
      <div className="relative aspect-video w-full bg-black">
        <video
          className="h-full w-full object-cover"
          src={ep.video}
          poster={ep.poster}
          controls
          playsInline
          preload={autoPlay ? "auto" : "none"}
          autoPlay={autoPlay}
          onPlay={onPlay}
        />
      </div>
      <div className={compact ? "p-3" : "p-4"}>
        <div className="flex items-baseline gap-2">
          <span className="rounded-full bg-amber-300/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-200 ring-1 ring-amber-200/30">
            The Daily
          </span>
          <span className="text-[11px] text-white/50">
            {dayLabel(ep.date)}
            {ep.seconds ? ` · ${Math.round(ep.seconds)} s` : ""}
            {ep.narrator ? ` · narrated by ${ep.narrator}` : ""}
          </span>
        </div>
        <h4 className={`mt-1.5 font-heading font-bold leading-snug text-white ${compact ? "text-[15px]" : "text-[18px]"}`}>{ep.title}</h4>
        {words.map((p, i) => (
          <p key={i} className={`mt-1.5 leading-relaxed text-white/75 ${compact ? "text-[13px]" : "text-[14px]"}`}>
            {p}
          </p>
        ))}
        {ep.writeup.length > 1 && (
          <button
            type="button"
            onClick={() => setMore((m) => !m)}
            className="mt-2 text-[12px] font-semibold text-amber-200/80 hover:text-amber-100"
          >
            {more ? "Less" : "Read the rest"}
          </button>
        )}
      </div>
    </article>
  );
}
