/**
 * Vibe City's Sound button: one chip that opens a small panel with
 *
 *   · Sound on / off: everything, game sounds, videos and music (saved);
 *   · Game sounds: a volume for every sound effect in the Verse;
 *   · Music: the soundtrack's own volume, as `MusicControl` has it;
 *   · Calm sounds: leave out the sounds nobody asked for (droids beeping to
 *     themselves, a war across town, a bus horn you are not on, every
 *     roll of somebody else's thunder). On by default.
 *
 * It replaced the old 🔊 toggle (which forgot itself on reload and only
 * reached some of the city) and the separate Music chip (Jack, Dec 22 2026).
 */
import { useEffect, useRef, useState } from "react";
import { onWorldSound, setWorldSound, setWorldVolume, worldSound, type WorldSoundSettings } from "@/lib/worldSound";
import { soundtrack } from "@/soundtrack/director";
import { useSoundtrackState } from "@/soundtrack/useSoundtrack";
import { CUES } from "@/soundtrack/catalog";

export function useWorldSound(): WorldSoundSettings {
  const [s, setS] = useState(() => worldSound());
  useEffect(() => onWorldSound(setS), []);
  return s;
}

export function SoundControl() {
  const ws = useWorldSound();
  const music = useSoundtrackState();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);

  const off = ws.muted;
  const quiet = off || ws.volume === 0;
  const musicOn = !!music && !music.muted && music.volume > 0;
  const cue = music ? music.playing ?? music.wanted : null;

  return (
    <div ref={ref} className="relative" data-testid="sound-control">
      <button
        onClick={(e) => {
          setOpen((o) => !o);
          e.currentTarget.blur();
        }}
        className="glass-panel rounded-full px-3 py-2 text-xs hover:bg-muted/50 transition-colors flex items-center gap-1"
        title="Sound"
        aria-label="Sound"
        aria-expanded={open}
      >
        <span>{quiet ? "🔇" : "🔊"}</span>
        <span className="hidden md:inline">Sound</span>
      </button>
      {open && (
        <div
          className="absolute right-0 md:right-auto md:left-1/2 md:-translate-x-1/2 top-11 z-50 w-72 rounded-2xl border border-white/15 bg-black/85 backdrop-blur-md p-3 text-white shadow-xl text-left"
          onKeyDown={(e) => e.stopPropagation()}
          onKeyUp={(e) => e.stopPropagation()}
        >
          <button
            onClick={() => setWorldSound({ muted: !off })}
            className={`w-full rounded-xl px-3 py-2.5 text-sm font-medium flex items-center justify-between transition-colors ${off ? "bg-white text-black hover:bg-white/90" : "bg-white/10 hover:bg-white/20"}`}
            data-testid="sound-all"
          >
            <span>{off ? "🔇 All sound is off" : "🔊 Sound is on"}</span>
            <span className="text-xs opacity-70">{off ? "Turn on" : "Mute all"}</span>
          </button>

          <div className={off ? "opacity-40 pointer-events-none" : ""}>
            <label className="mt-3 flex items-center gap-3 text-xs">
              <span className="w-20 shrink-0 text-white/80">Game sounds</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(ws.volume * 100)}
                onChange={(e) => setWorldVolume(Number(e.target.value) / 100)}
                className="flex-1 accent-violet-400"
                aria-label="Game sounds volume"
                data-testid="sound-volume"
              />
            </label>
            <label className="mt-2 flex items-center gap-3 text-xs">
              <span className="w-20 shrink-0 text-white/80">Music</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round((musicOn && music ? music.volume : 0) * 100)}
                onChange={(e) => {
                  const v = Number(e.target.value) / 100;
                  soundtrack().setVolume(v);
                  if (v > 0 && music?.muted) soundtrack().setMuted(false);
                }}
                className="flex-1 accent-violet-400"
                aria-label="Music volume"
              />
            </label>
            {musicOn && cue && music?.playing && (
              <div className="mt-1 pl-[5.75rem] text-[11px] text-white/45 truncate">Now playing: {CUES[cue].title}</div>
            )}

            <button
              onClick={() => setWorldSound({ calm: !ws.calm })}
              className="mt-3 w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2 bg-white/5 hover:bg-white/10 text-left"
              role="switch"
              aria-checked={ws.calm}
              data-testid="sound-calm"
            >
              <span>
                <span className="block text-xs font-medium">Calm sounds</span>
                <span className="block text-[11px] text-white/50 leading-snug">
                  Skip far-off and random sounds you did not start
                </span>
              </span>
              <span
                className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${ws.calm ? "bg-violet-400" : "bg-white/20"}`}
              >
                <span
                  className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${ws.calm ? "left-[1.125rem]" : "left-0.5"}`}
                />
              </span>
            </button>
          </div>
          <div className="mt-2 text-[10px] text-white/35">Saved on this device. Also in Settings.</div>
        </div>
      )}
    </div>
  );
}
