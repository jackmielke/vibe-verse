/**
 * Story Mode's voices: one recorded take per cutscene line, played as the
 * line comes up on screen.
 *
 * The takes are the same ones the Chapter 1 episodes were cut with (the
 * ElevenLabs cast for the narrator, Pip, Pug, Scrap, the penguin generals
 * and Ovoid; Kokoro for the rest), split per line into
 * `public/story/vo/<cutId>-<lineIndex>.mp3`, about 25 KB each. A cut whose
 * id is not in `VOICED` simply plays silent, as every cut did before.
 *
 * One reused <audio> element, unlocked by the click that starts the story,
 * so iOS lets later lines play from the frame loop without a gesture.
 */
import { soundtrack } from "@/soundtrack/director";

/**
 * Cuts with a take for every line: Chapter 1, The Big Chill, and Vibe Life's
 * First Light (the Season 1 takes, Vibey in British R2, plus the mission's
 * own two cuts in the same voice).
 */
export const VOICED = new Set([
  "lightsOut", "clues", "generals", "ambush", "truce", "getaway", "caught", "framed", "finale",
  "vl1-wake", "vl1-spark", "vl1-pip", "vl1-dawn", "vl1-watcher", "m1-hello", "m1-ready",
]);

export const voiceSrc = (cutId: string, i: number) => `/story/vo/${cutId}-${i}.mp3`;

/** A few milliseconds of silence, to unlock the element inside a click. */
const SILENT = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";

export interface StoryVoice {
  /** Call from inside a user gesture (the Start / Play click). */
  unlock(): void;
  /** The line now on screen in a cut (or null between lines / no cut). Plays a take when a new line starts. */
  line(cutId: string | null, i: number | null): void;
  /** Warm the cache for a cut's takes. */
  preload(cutId: string, n: number): void;
  stop(): void;
  dispose(): void;
}

export function createStoryVoice(opts: { muted?(): boolean }): StoryVoice {
  const el = typeof Audio !== "undefined" ? new Audio() : null;
  if (el) {
    el.preload = "auto";
    el.setAttribute("playsinline", "");
  }
  let current: string | null = null;
  let cutNow: string | null = null;
  let claimed = false;
  const warm = new Map<string, HTMLAudioElement>();

  const claim = (on: boolean) => {
    if (on === claimed) return;
    claimed = on;
    try {
      soundtrack().claim("story-voice", on);
    } catch {
      /* no soundtrack on this page */
    }
  };

  const stop = () => {
    current = null;
    if (el && !el.paused) el.pause();
  };

  return {
    unlock() {
      if (!el) return;
      try {
        el.src = SILENT;
        const p = el.play();
        if (p) p.catch(() => {});
      } catch {
        /* ignore */
      }
    },
    preload(cutId, n) {
      if (!VOICED.has(cutId) || typeof Audio === "undefined") return;
      for (let i = 0; i < n; i++) {
        const src = voiceSrc(cutId, i);
        if (warm.has(src)) continue;
        const a = new Audio();
        a.preload = "auto";
        a.src = src;
        warm.set(src, a);
      }
    },
    line(cutId, i) {
      if (el && !el.paused && opts.muted?.()) el.pause();
      if (cutId !== cutNow) {
        cutNow = cutId;
        if (!cutId) {
          stop();
          claim(false);
          return;
        }
        claim(VOICED.has(cutId));
      }
      if (!el || !cutId || i === null || !VOICED.has(cutId)) return;
      const key = `${cutId}-${i}`;
      if (key === current) return;
      current = key;
      if (opts.muted?.()) return;
      try {
        el.src = voiceSrc(cutId, i);
        el.currentTime = 0;
        const p = el.play();
        if (p) p.catch(() => {});
      } catch {
        /* ignore */
      }
    },
    stop() {
      stop();
      cutNow = null;
      claim(false);
    },
    dispose() {
      stop();
      claim(false);
      warm.clear();
      if (el) el.removeAttribute("src");
    },
  };
}
