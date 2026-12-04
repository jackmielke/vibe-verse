/**
 * VibeRadio — VIBE FM 88.8, the station behind every boombox, the car
 * radios and the studio on the rock off Vibe City's south-west beach.
 *
 * Mounted once in App (outside the routes) so the music never stops when
 * you hop worlds. It draws no floating chip: the deck opens when the player
 * tunes a physical VIBE FM radio (City dispatches "vibefm:open", walking
 * away dispatches "vibefm:close"), and a slim car radio shows while driving
 * ("vibefm:car", { on }).
 *
 * Since Dec 2026 it is a radio show, not a playlist. Between songs there is a
 * break (see `src/radio/show.ts`): the jingle, then Vibey, the station's
 * robot DJ, talking over the start of the next song while the music ducks
 * under him. He reads today's anonymous numbers from `vibe_daily_counts`,
 * what just shipped, station idents and promos. Walking into the studio
 * ("vibefm:studio") or getting into a car makes him say hello right away.
 *
 * State the world can read: window.__vibefm = { playing, talking, caption,
 * track } — the 3D boomboxes pump their speakers with it and the studio's
 * ON AIR sign and LED strip read it. Every change also fires "vibefm:state".
 *
 * Tracks come from /audio/playlist.json; Vibey's lines are /radio/vo/*.mp3.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { caption, planBreak } from "@/radio/show";
import { lineUrl, type LineId } from "@/radio/lines";
import { fetchToday } from "@/radio/today";

interface Track {
  file: string;
  title: string;
  artist: string;
  original?: boolean;
}

export interface VibeFmState {
  playing: boolean;
  talking: boolean;
  caption: string | null;
  track: { title: string; artist: string } | null;
}

const JINGLES = ["/radio/jingle-a.mp3", "/radio/jingle-b.mp3"];
/** How far the music drops while Vibey talks. */
const DUCK = 0.2;

function publish(s: VibeFmState) {
  (window as unknown as { __vibefm?: VibeFmState }).__vibefm = s;
  window.dispatchEvent(new CustomEvent("vibefm:state", { detail: s }));
}

/** Recent What's New ids (three days), newest first, loaded only when a break needs them. */
let recentCache: string[] | null = null;
async function recentIds(): Promise<string[]> {
  if (recentCache) return recentCache;
  try {
    const { ENTRIES } = await import("@/whatsnew/entries");
    const cutoff = new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10);
    recentCache = ENTRIES.filter((e) => e.date >= cutoff).map((e) => e.id);
  } catch {
    recentCache = [];
  }
  return recentCache;
}

export default function VibeRadio() {
  const location = useLocation();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const voiceRef = useRef<HTMLAudioElement | null>(null);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [idx, setIdx] = useState(() => {
    try {
      return Number(localStorage.getItem("vibefm.idx") ?? "0") || 0;
    } catch {
      return 0;
    }
  });
  const [playing, setPlaying] = useState(false);
  const [open, setOpen] = useState(false);
  const [inCar, setInCar] = useState(false);
  const [talking, setTalking] = useState(false);
  const [onAir, setOnAir] = useState<string | null>(null);
  const [volume, setVolume] = useState(() => {
    try {
      const v = Number(localStorage.getItem("vibefm.vol") ?? "0.7");
      return Number.isFinite(v) ? v : 0.7;
    } catch {
      return 0.7;
    }
  });

  // Load the playlist manifest.
  useEffect(() => {
    fetch("/audio/playlist.json")
      .then((r) => r.json())
      .then((j) => {
        if (Array.isArray(j?.tracks) && j.tracks.length) setTracks(j.tracks);
      })
      .catch(() => { /* no playlist — the deck just stays quiet */ });
  }, []);

  const track = tracks[idx % Math.max(1, tracks.length)] ?? null;

  // Somewhere that wants quiet (a seat in the Vibe Cinema) can hush the deck
  // with a "vibefm:hush" event, { on: boolean }. It fades rather than pauses,
  // so standing up brings the same song back where it would have been.
  const [hushed, setHushed] = useState(false);
  useEffect(() => {
    const onHush = (e: Event) => setHushed(!!(e as CustomEvent<{ on?: boolean }>).detail?.on);
    window.addEventListener("vibefm:hush", onHush);
    return () => window.removeEventListener("vibefm:hush", onHush);
  }, []);

  // Music level: volume, ducked under Vibey, silent when hushed. Faded.
  const lastTarget = useRef<number | null>(null);
  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    const target = hushed ? 0 : volume * (talking ? DUCK : 1);
    const fade = lastTarget.current === null ? 0 : talking ? 350 : 900;
    lastTarget.current = target;
    const from = a.volume;
    const t0 = performance.now();
    let raf = 0;
    const step = () => {
      const u = fade ? Math.min(1, (performance.now() - t0) / fade) : 1;
      a.volume = Math.max(0, Math.min(1, from + (target - from) * u));
      if (u < 1) raf = requestAnimationFrame(step);
    };
    step();
    return () => cancelAnimationFrame(raf);
  }, [hushed, volume, talking]);
  useEffect(() => {
    if (voiceRef.current) voiceRef.current.volume = hushed ? 0 : Math.min(1, volume * 1.15);
  }, [hushed, volume]);
  useEffect(() => {
    try { localStorage.setItem("vibefm.vol", String(volume)); } catch { /* ignore */ }
  }, [volume]);
  useEffect(() => {
    try { localStorage.setItem("vibefm.idx", String(idx)); } catch { /* ignore */ }
  }, [idx]);

  // Publish state for the 3D boomboxes and the studio.
  useEffect(() => {
    publish({ playing, talking, caption: onAir, track: track ? { title: track.title, artist: track.artist } : null });
  }, [playing, talking, onAir, track]);

  // ---- The show ------------------------------------------------------
  /** Bumped by anything that should stop a break mid-sentence (pause, skip). */
  const breakToken = useRef(0);
  const breakNo = useRef(0);
  const heard = useRef(new Set<string>());
  const pendingStudio = useRef(false);
  const pendingCar = useRef(false);
  const busy = useRef(false);
  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;
  const idxRef = useRef(idx);
  idxRef.current = idx;
  const hushedRef = useRef(hushed);
  hushedRef.current = hushed;

  /** Play one clip on the voice deck and resolve when it ends (or fails, or stalls). */
  const say = useCallback((src: string, token: number, text: string | null): Promise<void> => {
    const v = voiceRef.current;
    if (!v || token !== breakToken.current) return Promise.resolve();
    return new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        v.removeEventListener("ended", finish);
        v.removeEventListener("error", finish);
        resolve();
      };
      const timer = setTimeout(finish, 25_000);
      v.addEventListener("ended", finish);
      v.addEventListener("error", finish);
      v.src = src;
      setOnAir(text);
      void v.play().catch(finish);
    });
  }, []);

  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  /** Read a list of lines with the music ducked under them. */
  const talk = useCallback(
    async (lines: LineId[], token: number) => {
      if (!lines.length) return;
      setTalking(true);
      await wait(380);
      for (const id of lines) {
        if (token !== breakToken.current) break;
        heard.current.add(id);
        await say(lineUrl(id), token, caption(id));
        await wait(260);
      }
      if (token === breakToken.current) {
        setOnAir(null);
        setTalking(false);
      }
    },
    [say],
  );

  const startTrack = useCallback((i: number) => {
    const list = tracksRef.current;
    const t = list[i % Math.max(1, list.length)];
    const a = audioRef.current;
    if (!t || !a) return;
    setIdx(i % list.length);
    const src = `/audio/${t.file}`;
    if (!a.src.endsWith(encodeURI(t.file))) a.src = src;
    a.currentTime = 0;
    void a.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
  }, []);

  /**
   * A break, then song `i`: the jingle (sometimes) in the gap, then the song
   * starts under Vibey and comes up when he stops.
   */
  const breakInto = useCallback(
    async (i: number, afterSong: boolean) => {
      const list = tracksRef.current;
      if (!list.length) return;
      const token = ++breakToken.current;
      busy.current = true;
      const n = breakNo.current++;
      const [today, recent] = await Promise.all([fetchToday().catch(() => null), recentIds()]);
      if (token !== breakToken.current) return;
      const next = list[i % list.length];
      const plan = planBreak({
        n,
        hour: new Date().getHours(),
        today,
        nextFile: next?.file ?? null,
        afterSong,
        recent,
        heard: heard.current,
        studio: pendingStudio.current,
        car: pendingCar.current,
      });
      pendingStudio.current = false;
      pendingCar.current = false;
      setPlaying(true);
      if (plan.jingle) {
        setTalking(true);
        await say(JINGLES[n % JINGLES.length], token, "♪ VIBE FM, eighty-eight point eight ♪");
        if (token !== breakToken.current) return;
      }
      startTrack(i);
      await talk(plan.lines, token);
      if (token === breakToken.current) busy.current = false;
    },
    [say, startTrack, talk],
  );

  /** Something happened worth a word right now (studio visit, got in a car). */
  const interject = useCallback(
    (lines: LineId[]) => {
      if (busy.current || hushedRef.current) return false;
      const a = audioRef.current;
      if (!a || a.paused) return false;
      const token = ++breakToken.current;
      busy.current = true;
      void talk(lines, token).then(() => {
        if (token === breakToken.current) busy.current = false;
      });
      return true;
    },
    [talk],
  );

  const tuneIn = useCallback(() => {
    if (!tracksRef.current.length) return;
    breakNo.current = 0;
    void breakInto(idxRef.current, false);
  }, [breakInto]);

  const play = (i = idx) => {
    if (!tracks.length) return;
    breakToken.current++;
    voiceRef.current?.pause();
    setTalking(false);
    setOnAir(null);
    busy.current = false;
    startTrack(i);
  };
  const pause = () => {
    breakToken.current++;
    busy.current = false;
    audioRef.current?.pause();
    voiceRef.current?.pause();
    setTalking(false);
    setOnAir(null);
    setPlaying(false);
  };
  const next = (dir: 1 | -1 = 1) => {
    if (!tracks.length) return;
    play((idx + dir + tracks.length) % tracks.length);
  };
  const onEnded = () => {
    if (!tracks.length) return;
    void breakInto((idx + 1) % tracks.length, true);
  };

  // The in-world radios open the deck. Tuning in while the deck is silent
  // starts the show, from the top.
  const playingRef = useRef(playing);
  playingRef.current = playing;
  useEffect(() => {
    const onOpen = () => {
      setOpen(true);
      if (!playingRef.current && tracksRef.current.length) tuneIn();
    };
    const onClose = () => setOpen(false);
    window.addEventListener("vibefm:open", onOpen);
    window.addEventListener("vibefm:close", onClose);
    return () => {
      window.removeEventListener("vibefm:open", onOpen);
      window.removeEventListener("vibefm:close", onClose);
    };
  }, [tuneIn]);

  // Walking into the studio: Vibey notices. If the radio is off, the visit
  // tunes it in and the hello is the first thing he says.
  useEffect(() => {
    const onStudio = () => {
      if (playingRef.current) {
        if (!interject(["studio-hello", heard.current.has("studio-board") ? "studio-request" : "studio-board"])) pendingStudio.current = true;
      } else {
        pendingStudio.current = true;
        if (tracksRef.current.length) tuneIn();
      }
    };
    window.addEventListener("vibefm:studio", onStudio);
    return () => window.removeEventListener("vibefm:studio", onStudio);
  }, [interject, tuneIn]);

  // Car radio: shows while driving. Getting in with the radio on gets a
  // hello once per session.
  useEffect(() => {
    const onCar = (e: Event) => {
      const on = !!(e as CustomEvent<{ on?: boolean }>).detail?.on;
      setInCar(on);
      if (on && playingRef.current && !heard.current.has("car-in")) {
        if (!interject(["car-in"])) pendingCar.current = true;
      }
    };
    window.addEventListener("vibefm:car", onCar);
    return () => window.removeEventListener("vibefm:car", onCar);
  }, [interject]);
  // Leaving a world that set the car flag must not leave the strip up.
  useEffect(() => {
    if (!location.pathname.startsWith("/city")) setInCar(false);
  }, [location.pathname]);

  // Test and studio hook.
  useEffect(() => {
    (window as unknown as Record<string, unknown>).__vibefmDebug = {
      tuneIn,
      breakNow: () => void breakInto((idxRef.current + 1) % Math.max(1, tracksRef.current.length), true),
      heard: () => [...heard.current],
      breaks: () => breakNo.current,
    };
  }, [tuneIn, breakInto]);

  // The audio elements must stay mounted everywhere so music keeps
  // playing across world hops; only the UI comes and goes.
  const hideUi = location.pathname === "/start";
  const showDeck = open && tracks.length > 0 && !hideUi;
  const showCar = inCar && !open && tracks.length > 0 && !hideUi;
  const lcd = onAir ?? (track ? `♪ ${track.title} · ${track.artist}` : "insert cassette");

  return (
    <>
      <audio ref={audioRef} onEnded={onEnded} />
      <audio ref={voiceRef} />
      {(showDeck || showCar) && (
        <style>{`
          @keyframes vibefm-spin { from { transform: rotate(0deg);} to { transform: rotate(360deg);} }
          @keyframes vibefm-marquee { 0% { transform: translateX(100%);} 100% { transform: translateX(-100%);} }
          @keyframes vibefm-pulse { 0%,100% { opacity: 1 } 50% { opacity: 0.35 } }
          .vibefm-reel { animation: vibefm-spin 1.6s linear infinite; }
          .vibefm-onair { animation: vibefm-pulse 1.2s ease-in-out infinite; }
        `}</style>
      )}
      {showCar && (
        <div
          data-vibefm-car
          className="fixed left-1/2 -translate-x-1/2 top-16 z-40 flex items-center gap-2 rounded-full pl-3 pr-1.5 py-1.5 max-w-[min(92vw,30rem)] shadow-[0_8px_30px_rgba(0,0,0,0.5)]"
          style={{ background: "linear-gradient(180deg,#2c2622,#181411)", border: "1px solid rgba(255,205,130,0.3)" }}
        >
          <span className="font-heading font-bold tracking-[0.2em] text-amber-300 text-[10px] whitespace-nowrap">📻 88.8</span>
          {talking && playing && <span className="vibefm-onair text-[9px] font-bold text-red-400 tracking-widest whitespace-nowrap">ON AIR</span>}
          <div className="min-w-0 flex-1 overflow-hidden rounded bg-[#101a10] border border-lime-400/20 px-2 py-0.5">
            <div
              className="whitespace-nowrap font-mono text-[10px] text-lime-300"
              style={playing ? { animation: `vibefm-marquee ${Math.max(9, lcd.length / 6)}s linear infinite` } : undefined}
            >
              {playing ? lcd : "radio off · tap play for Vibe FM"}
            </div>
          </div>
          <button
            onClick={(e) => {
              if (playing) pause();
              else tuneIn();
              e.currentTarget.blur();
            }}
            className="w-8 h-7 rounded-full bg-amber-400 text-zinc-900 text-xs font-bold"
            aria-label={playing ? "Turn the radio off" : "Turn the radio on"}
          >
            {playing ? "⏸" : "▶"}
          </button>
          {playing && (
            <button
              onClick={(e) => {
                next(1);
                e.currentTarget.blur();
              }}
              className="w-8 h-7 rounded-full bg-zinc-800 border border-zinc-600 text-amber-200 text-xs"
              aria-label="Next song"
            >
              ⏭
            </button>
          )}
        </div>
      )}
      {showDeck && (
        <div
          data-vibefm-deck
          className="fixed bottom-24 left-3 z-40 w-72 rounded-2xl overflow-hidden shadow-[0_12px_50px_rgba(0,0,0,0.6)]"
          style={{
            background: "linear-gradient(180deg, #3d3630 0%, #2a2521 55%, #1c1815 100%)",
            border: "1px solid rgba(255,205,130,0.25)",
          }}
        >
          {/* Faceplate header */}
          <div className="flex items-center justify-between px-4 pt-3">
            <div className="font-heading font-bold tracking-[0.28em] text-amber-300 text-xs">📻 VIBE FM 88.8</div>
            <div className="flex items-center gap-2">
              <span
                className={`text-[9px] font-bold tracking-widest px-1.5 py-0.5 rounded border ${
                  talking && playing ? "vibefm-onair text-red-300 border-red-400/60 bg-red-500/20" : "text-zinc-500 border-zinc-600"
                }`}
              >
                ON AIR
              </span>
              <button onClick={() => setOpen(false)} className="text-amber-100/50 hover:text-amber-100 px-1" aria-label="Close">
                ✕
              </button>
            </div>
          </div>

          {/* LCD: what is playing, or what Vibey is saying */}
          <div className="mx-4 mt-2 rounded-md bg-[#101a10] border border-lime-400/25 px-2 py-1.5 overflow-hidden min-h-[2.1rem]">
            {onAir ? (
              <div className="font-mono text-[11px] leading-snug text-lime-200">
                <span className="text-amber-300">VIBEY:</span> {onAir}
              </div>
            ) : (
              <div
                className="whitespace-nowrap font-mono text-[11px] text-lime-300"
                style={playing ? { animation: "vibefm-marquee 9s linear infinite" } : undefined}
              >
                {track ? `♪ ${track.title} · ${track.artist}   ·   every builder grows the universe   ` : "insert cassette"}
              </div>
            )}
          </div>

          {/* Cassette window */}
          <div className="relative mx-4 mt-3 rounded-lg bg-zinc-900/90 border border-zinc-700 p-2.5 flex items-center justify-between">
            {[0, 1].map((r) => (
              <div key={r} className="flex items-center gap-2">
                <div
                  className={`w-9 h-9 rounded-full border-4 border-zinc-600 bg-zinc-800 flex items-center justify-center ${playing ? "vibefm-reel" : ""}`}
                  style={{ animationDuration: r ? "2.2s" : "1.6s" }}
                >
                  <div className="w-2.5 h-2.5 rounded-full bg-zinc-500" />
                </div>
              </div>
            ))}
            <div className="absolute left-1/2 -translate-x-1/2 text-[9px] uppercase tracking-widest text-zinc-500">
              {talking ? "dj vibey" : "stereo"}
            </div>
          </div>

          {/* Transport */}
          <div className="flex items-center justify-center gap-3 mt-3">
            <button
              onClick={() => next(-1)}
              className="w-10 h-9 rounded-md bg-zinc-800 border border-zinc-600 text-amber-200 active:translate-y-px"
              aria-label="Previous song"
            >
              ⏮
            </button>
            <button
              onClick={() => (playing ? pause() : tuneIn())}
              className="w-14 h-11 rounded-md bg-amber-400 text-zinc-900 font-bold text-lg border border-amber-300 active:translate-y-px"
              aria-label={playing ? "Pause" : "Play"}
            >
              {playing ? "⏸" : "▶"}
            </button>
            <button
              onClick={() => next(1)}
              className="w-10 h-9 rounded-md bg-zinc-800 border border-zinc-600 text-amber-200 active:translate-y-px"
              aria-label="Next song"
            >
              ⏭
            </button>
          </div>

          {/* Volume fader */}
          <div className="flex items-center gap-2 px-4 mt-3">
            <span className="text-[10px] text-amber-100/60">vol</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              className="flex-1 accent-amber-400"
            />
          </div>

          {/* Track list: the request line */}
          <div className="mt-3 px-4 text-[9px] uppercase tracking-[0.2em] text-amber-100/50">Request line</div>
          <div className="mt-1 max-h-40 overflow-y-auto border-t border-zinc-700/60">
            {tracks.map((t, i) => (
              <button
                key={t.file}
                onClick={() => play(i)}
                className={`w-full text-left px-4 py-2 text-[11px] flex items-center gap-2 transition-colors ${
                  i === idx ? "bg-amber-400/15 text-amber-200" : "text-zinc-300 hover:bg-white/5"
                }`}
              >
                <span className="w-4">{i === idx && playing ? "♪" : `${i + 1}.`}</span>
                <span className="truncate">{t.title}</span>
                <span className="ml-auto text-zinc-500 truncate max-w-[40%]">{t.original ? "Vibe FM Original" : t.artist}</span>
              </button>
            ))}
          </div>
          <div className="px-4 py-2 text-[9px] text-zinc-500">DJ Vibey reads today's news between songs. Studio: the rock off the south-west beach.</div>
        </div>
      )}
    </>
  );
}
