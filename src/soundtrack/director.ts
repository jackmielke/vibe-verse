/**
 * The soundtrack director: one music player for the whole Vibe Verse.
 *
 * Two decks, so a change of place is a crossfade rather than a cut. Each deck
 * is an `<audio>` element streaming one file, routed through WebAudio for its
 * gain: iOS ignores `element.volume`, so a fade done on the element would be a
 * hard cut on every iPhone.
 *
 * Who decides what plays:
 * · `SoundtrackHost` (in App) sets the route's cue on every navigation.
 * · A world may override it (`setWorldCue`). Vibe City does, every frame, from
 *   where the player stands; `undefined` hands control back to the route.
 * · Anything else making music claims the floor and the soundtrack fades out
 *   under it: VIBE FM, the city's dance track, any `<video>` or `<audio>` on
 *   the page that starts playing with sound (the Daily, films, trailers), and
 *   a world's own mute button. `claim(key, on)`.
 *
 * Nothing plays before the visitor's first tap or key press (browsers forbid
 * it), nothing is downloaded until a cue is wanted, and a hidden tab pauses.
 *
 * The context is marked trusted for `audioSafety`: these are mastered
 * recordings, and a held horn note is exactly what its stuck tone detector is
 * built to catch.
 */
import { trustAudioContext } from "@/lib/audioSafety";
import { CUES, cueUrl, type CueId, type StingerId } from "./catalog";

const FADE_S = 2.4;
/** The first cue of a visit eases in slowly, so opening the Vibe Verse never starts with a wall of sound. */
const FIRST_FADE_S = 8;
/** A new place has to hold this long before the music changes (doorways). */
const SETTLE_MS = 1200;
const STORE_KEY = "vv.soundtrack";
const INTRO_KEY = "vv.soundtrack.intro";
/** Jack, Dec 5: "a little loud". Was 0.45; the level is volume squared, so this is about 7 dB quieter. */
export const DEFAULT_VOLUME = 0.3;
/** Bumped when the default drops, so a saved louder level from before is brought down once. */
const SETTINGS_V = 2;

export interface SoundtrackState {
  /** The cue that should be playing, before claims and mute. */
  wanted: CueId | null;
  /** The cue actually on the speakers (null while silent). */
  playing: CueId | null;
  volume: number;
  muted: boolean;
  /** What is holding the music down right now, if anything. */
  claims: string[];
  unlocked: boolean;
}

interface Deck {
  el: HTMLAudioElement;
  gain: GainNode;
  cue: CueId | null;
}

type Listener = (s: SoundtrackState) => void;

function loadSettings(): { volume: number; muted: boolean } {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const v = JSON.parse(raw) as { volume?: number; muted?: boolean; v?: number };
      let volume = typeof v.volume === "number" ? Math.max(0, Math.min(1, v.volume)) : DEFAULT_VOLUME;
      if ((v.v ?? 1) < SETTINGS_V) volume = Math.min(volume, DEFAULT_VOLUME);
      return {
        volume,
        muted: !!v.muted,
      };
    }
  } catch {
    /* private mode */
  }
  return { volume: DEFAULT_VOLUME, muted: false };
}

class Director {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private decks: Deck[] = [];
  private live = 0;
  private routeCue: CueId | null = null;
  private worldCue: CueId | null | undefined = undefined;
  private settled: CueId | null = null;
  private pending: { cue: CueId | null; since: number } | null = null;
  private claims = new Set<string>();
  private media = new Set<HTMLMediaElement>();
  private ours = new WeakSet<HTMLMediaElement>();
  private positions = new Map<CueId, number>();
  private settings = loadSettings();
  private listeners = new Set<Listener>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private introDone = false;
  /** True until the first cue of this visit has started fading in. */
  private firstFade = true;
  private hidden = false;
  private stingerEl: HTMLAudioElement | null = null;

  constructor() {
    if (typeof window === "undefined") return;
    try {
      this.introDone = sessionStorage.getItem(INTRO_KEY) === "1";
    } catch {
      /* ignore */
    }
    this.timer = setInterval(() => this.tick(), 250);
    const unlock = () => this.unlock();
    for (const ev of ["pointerdown", "keydown", "touchend"]) window.addEventListener(ev, unlock, { capture: true, passive: true });
    document.addEventListener("visibilitychange", () => {
      this.hidden = document.hidden;
      this.apply();
    });
    // Any other media that starts playing with sound takes the floor.
    document.addEventListener("play", (e) => this.onMedia(e), true);
    for (const ev of ["pause", "ended", "emptied", "volumechange"]) document.addEventListener(ev, (e) => this.onMedia(e), true);
  }

  // ---- public ----------------------------------------------------------

  setRouteCue(cue: CueId | null): void {
    this.routeCue = cue;
    this.worldCue = undefined;
    this.want(cue, true);
  }

  /** A world's own choice; `undefined` gives the route its say back. */
  setWorldCue(cue: CueId | null | undefined): void {
    if (cue === this.worldCue) return;
    const wasNone = this.worldCue === undefined;
    this.worldCue = cue;
    this.want(cue === undefined ? this.routeCue : cue, wasNone || cue === undefined);
  }

  claim(key: string, on: boolean): void {
    const had = this.claims.has(key);
    if (on === had) return;
    if (on) this.claims.add(key);
    else this.claims.delete(key);
    this.apply();
  }

  setVolume(v: number): void {
    this.settings.volume = Math.max(0, Math.min(1, v));
    if (this.settings.volume > 0) this.settings.muted = false;
    this.save();
    this.apply();
  }

  setMuted(m: boolean): void {
    this.settings.muted = m;
    this.save();
    this.apply();
  }

  /** A short one-shot over whatever is playing, which dips under it. */
  playStinger(id: StingerId): void {
    if (!this.ctx || this.settings.muted) return;
    const el = this.stingerEl ?? (this.stingerEl = new Audio());
    this.ours.add(el);
    el.src = cueUrl(id);
    el.volume = Math.min(1, this.settings.volume * 1.6);
    this.claims.add("stinger");
    this.apply(0.4);
    const done = () => {
      this.claims.delete("stinger");
      this.apply();
    };
    el.onended = done;
    el.onerror = done;
    void el.play().catch(done);
  }

  state(): SoundtrackState {
    return {
      wanted: this.settled,
      playing: this.audible() ? this.decks[this.live]?.cue ?? null : null,
      volume: this.settings.volume,
      muted: this.settings.muted,
      claims: [...this.claims, ...(this.media.size ? ["media"] : [])],
      unlocked: !!this.ctx,
    };
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    fn(this.state());
    return () => this.listeners.delete(fn);
  }

  // ---- internals -------------------------------------------------------

  private save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ ...this.settings, v: SETTINGS_V }));
    } catch {
      /* ignore */
    }
  }

  private emit() {
    const s = this.state();
    for (const fn of this.listeners) fn(s);
    (window as unknown as { __soundtrackState?: SoundtrackState }).__soundtrackState = s;
  }

  private onMedia(e: Event) {
    const el = e.target;
    if (!(el instanceof HTMLMediaElement) || this.ours.has(el)) return;
    const sounding = !el.paused && !el.ended && !el.muted && el.volume > 0.01;
    if (sounding) this.media.add(el);
    else this.media.delete(el);
    this.apply();
  }

  private unlock() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    try {
      const ctx = new AC();
      trustAudioContext(ctx, { ownVolume: true });
      const master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);
      this.ctx = ctx;
      this.master = master;
      for (let i = 0; i < 2; i++) {
        const el = new Audio();
        el.preload = "none";
        el.crossOrigin = "anonymous";
        this.ours.add(el);
        const src = ctx.createMediaElementSource(el);
        const gain = ctx.createGain();
        gain.gain.value = 0;
        src.connect(gain).connect(master);
        el.addEventListener("ended", () => this.onEnded(i));
        this.decks.push({ el, gain, cue: null });
      }
      this.load(this.settled);
      this.apply();
    } catch {
      this.ctx = null;
    }
  }

  private want(cue: CueId | null, now: boolean) {
    if (now || this.settled === null) {
      this.pending = null;
      this.settle(cue);
      return;
    }
    if (cue === this.settled) {
      this.pending = null;
      return;
    }
    if (!this.pending || this.pending.cue !== cue) this.pending = { cue, since: Date.now() };
  }

  private tick() {
    if (this.pending && Date.now() - this.pending.since >= SETTLE_MS) {
      const c = this.pending.cue;
      this.pending = null;
      this.settle(c);
    }
  }

  private settle(cue: CueId | null) {
    if (cue === this.settled) return;
    this.settled = cue;
    this.load(cue);
    this.emit();
  }

  /** Put a cue on a deck and crossfade to it. */
  private load(cue: CueId | null) {
    if (!this.ctx) return;
    let play = cue;
    if (play === "menu-hub" && !this.introDone) {
      play = "main-theme";
      this.introDone = true;
      try {
        sessionStorage.setItem(INTRO_KEY, "1");
      } catch {
        /* ignore */
      }
    }
    const cur = this.decks[this.live];
    if (cur.cue === play && play !== null) {
      this.apply();
      return;
    }
    this.fadeDeck(cur, 0, true);
    if (!play) {
      this.apply();
      return;
    }
    this.live = 1 - this.live;
    const next = this.decks[this.live];
    this.remember(next);
    next.cue = play;
    next.el.loop = CUES[play].loop;
    next.el.src = cueUrl(play);
    next.el.preload = "auto";
    const at = this.positions.get(play);
    if (at) {
      const seek = () => {
        try {
          next.el.currentTime = at;
        } catch {
          /* not seekable yet */
        }
      };
      next.el.addEventListener("loadedmetadata", seek, { once: true });
    }
    this.fadeDeck(next, CUES[play].gain, false, this.firstFade ? FIRST_FADE_S : FADE_S);
    this.firstFade = false;
    this.apply();
  }

  private remember(d: Deck) {
    if (d.cue && CUES[d.cue].loop && d.el.currentTime > 0) this.positions.set(d.cue, d.el.currentTime);
  }

  private fadeDeck(d: Deck, to: number, stopAfter: boolean, secs = FADE_S) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const g = d.gain.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(to, t + secs);
    if (stopAfter) {
      const el = d.el;
      const cue = d.cue;
      setTimeout(() => {
        // Still that cue and still faded out (nobody brought it back up).
        if (d.cue === cue && d.gain.gain.value < 0.01) {
          this.remember(d);
          el.pause();
          d.cue = null;
        }
      }, FADE_S * 1000 + 100);
    }
  }

  private onEnded(i: number) {
    const d = this.decks[i];
    const then = d.cue ? CUES[d.cue].then : undefined;
    if (i !== this.live || !then) return;
    // The intro is over: carry on with what the place wants, if it still wants music.
    d.cue = null;
    if (this.settled) {
      const want = this.settled === "menu-hub" ? then : this.settled;
      this.decks[this.live].cue = null;
      this.loadExact(want);
    }
  }

  private loadExact(cue: CueId) {
    this.introDone = true;
    this.load(cue);
  }

  private audible(): boolean {
    return !!this.ctx && !this.settings.muted && this.settings.volume > 0 && !this.hidden && this.claims.size === 0 && this.media.size === 0;
  }

  /** Bring the master level and the live deck's play state in line with everything. */
  private apply(dip = 1) {
    if (this.ctx && this.master) {
      const on = this.audible() || (this.claims.size === 1 && this.claims.has("stinger") && !this.settings.muted);
      const level = on ? this.settings.volume * this.settings.volume * dip : 0;
      const t = this.ctx.currentTime;
      const g = this.master.gain;
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(level, t + (on ? 1.2 : 0.8));
      const d = this.decks[this.live];
      if (on && d.cue) {
        if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => {});
        if (d.el.paused) void d.el.play().catch(() => {});
      } else if (!on) {
        setTimeout(() => {
          if (!this.audible() && !this.claims.has("stinger")) {
            for (const x of this.decks) if (!x.el.paused) x.el.pause();
          }
        }, 900);
      }
    }
    this.emit();
  }
}

let director: Director | null = null;

/** The one director. Created on first use; safe to call anywhere in the browser. */
export function soundtrack(): Director {
  if (!director) {
    director = new Director();
    if (typeof window !== "undefined") (window as unknown as { __soundtrack?: Director }).__soundtrack = director;
  }
  return director;
}

export type { Director };
