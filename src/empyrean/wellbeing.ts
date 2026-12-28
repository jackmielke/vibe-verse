/**
 * Pure numbers for the Empyrean's quiet places.
 *
 * Lantern life, the breath curve, and the short moderation check live here
 * so a test can hold them without booting three.js. The island deck is six
 * hundred metres up, so a lantern's life is how far it has risen from where
 * it was released, never a fixed height above the snow.
 */

/** Metres a lantern climbs before it is gone. */
export const LANTERN_RISE = 120;
/** Metres of full brightness before the fade begins. */
export const LANTERN_FADE = 72;
/** Vertical ribs on the paper shell. Enough to read as a lantern, not a lamp. */
export const LANTERN_RIBS = 8;
/**
 * Half-width of a bamboo rib, in the shell's own metres.
 * Last week's 0.042 read as a cage at a glance; this stays a hairline.
 */
export const LANTERN_RIB_HALF = 0.011;
/**
 * Rib half-width once a lantern is small on screen.
 * Hairlines vanish into the bloom; this is still thinner than a cage.
 */
export const LANTERN_RIB_FAR = 0.024;
/** Tube radius of the warm collar at the mouth. A hoop, not a black band. */
export const LANTERN_COLLAR = 0.016;
/** Metres from the camera where a lantern starts trading glow for silhouette. */
export const LANTERN_LOD_NEAR = 18;
/** Metres from the camera where the far paper, ribs and halo have fully taken over. */
export const LANTERN_LOD_FAR = 42;

/**
 * Paper-lantern profile, in the shell's own metres.
 *
 * `t` is 0 at the lower mouth and 1 at the crown. The belly is several times
 * the mouth, and both ends pinch, which is what separates a lantern from a
 * glowing ball.
 */
export function lanternProfile(t: number): { y: number; r: number } {
  const u = Math.min(1, Math.max(0, t));
  const y = (u - 0.42) * 2.6;
  const belly = Math.sin(Math.PI * u) ** 0.72;
  const gather = (Math.abs(u - 0.5) * 2) ** 2.4;
  const r = Math.max(0.18, 0.2 + belly * 0.92 - gather * 0.1);
  return { y, r };
}

/** 4 seconds in, 6 seconds out. */
export const BREATH_IN = 4;
export const BREATH_OUT = 6;
/**
 * How far the Still Pool's surface climbs on a full inhale, in metres.
 * A rise under a metre disappears from the orbit camera.
 */
export const BREATH_RISE = 1.55;
/**
 * How far mist and light motes climb on a full inhale, in metres.
 * Soft and feathered: a solid column read as a glass dome over the water.
 */
export const BREATH_MIST = 3.4;
/** Mast and lantern of the Quiet Rim, metres above the deck. Taller than a street lamp's glow. */
export const QUIET_RIM_BEACON = 7.6;

const BANNED =
  /\b(fuck|fuk|shit|bitch|asshole|cunt|nigg\w*|fag\w*|slut|whore|dick|piss|cock|bastard)\b/i;

/**
 * 0 close up, 1 once the lantern is a small paper in the sky.
 * Bloom eats hairline ribs and turns a translucent shell into a round glow,
 * so the far look keeps the silhouette and spends less light.
 */
export function lanternLod(distance: number): number {
  if (distance <= LANTERN_LOD_NEAR) return 0;
  if (distance >= LANTERN_LOD_FAR) return 1;
  const u = (distance - LANTERN_LOD_NEAR) / (LANTERN_LOD_FAR - LANTERN_LOD_NEAR);
  return u * u * (3 - 2 * u);
}

/** 0..1. A lantern at or past `LANTERN_RISE` is fully gone. */
export function lanternOpacity(risen: number): number {
  if (risen <= LANTERN_FADE) return 1;
  if (risen >= LANTERN_RISE) return 0;
  return 1 - (risen - LANTERN_FADE) / (LANTERN_RISE - LANTERN_FADE);
}

/**
 * A point `dist` metres in front of a body.
 *
 * Yaw 0 faces -Z, the same convention as `stepFlyer` and the spawn on the Halo.
 */
export function facingOffset(yaw: number, dist: number): { x: number; z: number } {
  return { x: -Math.sin(yaw) * dist, z: -Math.cos(yaw) * dist };
}

/**
 * A gratitude line that is allowed into the sky, or null.
 *
 * Length is capped at 120 characters. A blocked word refuses the whole line
 * rather than printing a row of stars over somebody's thanks.
 */
export function moderateGratitude(raw: string): string | null {
  const text = raw.replace(/\s+/g, " ").trim().slice(0, 120);
  if (text.length < 2) return null;
  if (BANNED.test(text)) return null;
  return text;
}

/** Where the breath is at `time` seconds. `value` is 0 empty, 1 full. */
export function breathAt(time: number): { phase: number; value: number; inhaling: boolean } {
  const total = BREATH_IN + BREATH_OUT;
  const t = ((time % total) + total) % total;
  const inhaling = t < BREATH_IN;
  const u = inhaling ? t / BREATH_IN : (t - BREATH_IN) / BREATH_OUT;
  const s = u * u * (3 - 2 * u);
  return { phase: t / total, value: inhaling ? s : 1 - s, inhaling };
}

/**
 * How high a mist mote sits at breath `value`.
 * Inhale lifts it; exhale lets it settle. `lift` is 0 at the water, 1 at the crown.
 */
export function mistHeight(value: number, lift: number): number {
  const v = Math.min(1, Math.max(0, value));
  const u = Math.min(1, Math.max(0, lift));
  return 0.35 + v * BREATH_MIST * (0.25 + u * 0.75);
}
