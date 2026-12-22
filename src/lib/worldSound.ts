/**
 * World sound: one volume, one mute and one "calm" switch for every game
 * sound in the Vibe Verse, saved on this device.
 *
 * Jack (Dec 22 2026): in Vibe City "there's not really a mute button", and he
 * wanted a way to tune the noise and fewer annoying random sounds. The city
 * alone builds two dozen AudioContexts, and the Verse sixty-odd, so a switch
 * that each of them has to remember to read would never be finished. Instead
 * this is applied where every one of them already passes: the audio safety
 * chain (`audioSafety.ts`) gives each world context a `master` gain right
 * before the limiter, and it follows `worldGain()` here. Plain <audio> and
 * <video> elements that play with sound are muted alongside (see
 * `audioSafety.ts`), and the soundtrack fades under while everything is off
 * (`SoundtrackHost`).
 *
 * · `volume` 0..1 is the slider; the gain is its square, which is how loudness
 *   is heard (half way on the slider is about -12 dB, not -6).
 * · `muted` is the one switch for everything: game sounds, videos and music.
 * · `calm` asks worlds to skip the sounds nobody asked for: far crowds,
 *   passing horns, ambient one-shots. A world reads it with `calmSounds()`;
 *   a sound you made yourself always plays.
 */

export interface WorldSoundSettings {
  volume: number;
  muted: boolean;
  calm: boolean;
}

const KEY = "vv.sound";
export const DEFAULT_WORLD_SOUND: WorldSoundSettings = { volume: 0.8, muted: false, calm: true };

type Listener = (s: WorldSoundSettings) => void;
const listeners = new Set<Listener>();
let settings: WorldSoundSettings | null = null;

function clamp01(v: unknown, d: number): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : d;
}

/** Pure: a saved blob (or nothing) to settings, with defaults for anything odd. */
export function parseWorldSound(raw: string | null): WorldSoundSettings {
  if (!raw) return { ...DEFAULT_WORLD_SOUND };
  try {
    const v = JSON.parse(raw) as Partial<WorldSoundSettings>;
    return {
      volume: clamp01(v.volume, DEFAULT_WORLD_SOUND.volume),
      muted: v.muted === true,
      calm: v.calm === undefined ? DEFAULT_WORLD_SOUND.calm : v.calm === true,
    };
  } catch {
    return { ...DEFAULT_WORLD_SOUND };
  }
}

/** Pure: the gain a world context's master should sit at. */
export function gainFor(s: WorldSoundSettings): number {
  return s.muted ? 0 : s.volume * s.volume;
}

export function worldSound(): WorldSoundSettings {
  if (!settings) {
    let raw: string | null = null;
    try {
      raw = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
    } catch {
      /* private mode */
    }
    settings = parseWorldSound(raw);
  }
  return settings;
}

export function worldGain(): number {
  return gainFor(worldSound());
}

/** True when worlds should leave out the sounds nobody asked for. */
export function calmSounds(): boolean {
  return worldSound().calm;
}

export function setWorldSound(patch: Partial<WorldSoundSettings>): void {
  const next = { ...worldSound(), ...patch };
  next.volume = clamp01(next.volume, DEFAULT_WORLD_SOUND.volume);
  settings = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* still applies for this visit */
  }
  for (const l of listeners) {
    try {
      l(next);
    } catch {
      /* one bad listener cannot stop the others */
    }
  }
}

export function setWorldMuted(muted: boolean): void {
  setWorldSound({ muted });
}

export function setWorldVolume(volume: number): void {
  // Dragging the slider up is a clear "I want sound".
  setWorldSound(volume > 0 ? { volume, muted: false } : { volume });
}

export function onWorldSound(l: Listener): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
