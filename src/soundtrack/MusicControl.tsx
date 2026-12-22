/**
 * The music button: tap to open a little panel with what is playing, a mute
 * toggle and a volume slider. One component, used by the menus (bottom left)
 * and inside Vibe City's chip row, so the control is the same everywhere.
 */
import { useEffect, useRef, useState } from "react";
import { CUES } from "./catalog";
import { soundtrack } from "./director";
import { useSoundtrackState } from "./useSoundtrack";

export function MusicControl({ compact = false, className = "" }: { compact?: boolean; className?: string }) {
  const s = useSoundtrackState();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", away, true);
    return () => window.removeEventListener("pointerdown", away, true);
  }, [open]);

  if (!s) return null;
  const silent = s.muted || s.volume === 0;
  const cue = s.playing ?? s.wanted;
  const title = cue ? CUES[cue].title : null;
  let status: string;
  if (silent) status = "Music is off";
  else if (!s.unlocked) status = "Tap anywhere to start the music";
  else if (s.claims.includes("sound-off")) status = "All sound is off";
  else if (s.claims.includes("vibefm")) status = "Paused while VIBE FM plays";
  else if (s.claims.length) status = "Paused for other sound";
  else if (s.playing && title) status = `Now playing: ${title}`;
  else status = "Quiet here";

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        onClick={(e) => {
          setOpen((o) => !o);
          e.currentTarget.blur();
        }}
        className={`${compact ? "w-10 h-10 bg-black/60 text-white border border-white/25 backdrop-blur-md shadow-lg hover:bg-black/75" : "glass-panel px-3 py-2 hover:bg-muted/50"} rounded-full text-xs transition-colors flex items-center justify-center gap-1`}
        title="Music"
        aria-label="Music"
        aria-expanded={open}
      >
        <span className={silent ? "opacity-50" : ""}>{silent ? "🎵" : "🎶"}</span>
        {!compact && <span>Music</span>}
      </button>
      {open && (
        <div
          className={`absolute ${compact ? "left-0 bottom-12" : "right-0 top-11"} z-50 w-64 rounded-2xl border border-white/15 bg-black/80 backdrop-blur-md p-3 text-white shadow-xl`}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <div className="text-[11px] uppercase tracking-wider text-white/50">Vibe Verse soundtrack</div>
          <div className="mt-1 text-sm leading-snug">{status}</div>
          <div className="mt-3 flex items-center gap-2">
            <button
              onClick={() => soundtrack().setMuted(!s.muted)}
              className="rounded-full bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs"
            >
              {s.muted ? "Turn on" : "Turn off"}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round((s.muted ? 0 : s.volume) * 100)}
              onChange={(e) => soundtrack().setVolume(Number(e.target.value) / 100)}
              className="flex-1 accent-violet-400"
              aria-label="Music volume"
            />
          </div>
          {cue && <div className="mt-2 text-[11px] text-white/50">Plays: {CUES[cue].where}</div>}
        </div>
      )}
    </div>
  );
}
