/**
 * What hangs in the Vibe Gallery. Adding a piece is one entry here.
 *
 * `src` is a path under `public/` (drop a JPEG in `public/gallery/`, about
 * 1280 px wide is plenty) or any full https URL that allows cross-origin
 * reads, such as a public Supabase storage link. The frame takes the
 * picture's own shape, so wide, square and tall art all hang correctly.
 *
 * There are 26 frames (`GALLERY_SLOTS`), 15 downstairs and 11 on the
 * balcony. Up to that many hang in list order; past that the hang rotates
 * once a day (UTC), the same for everybody, so a long list is a collection
 * rather than a crowd. See `hangFor`.
 */
export interface Artwork {
  /** Stable id, also the lightbox's key. */
  key: string;
  src: string;
  title: string;
  /**
   * Who made it, and with what: the plaque and the closer look both show
   * it. Give credit where it is due (Jack and Kai each built different
   * things), and leave it general when nobody is sure.
   */
  by: string;
  /** One line for the plaque and the closer look. */
  note?: string;
}

export const ART: Artwork[] = [
  // The Penguin Legion, by Kai Mielke with ChatGPT.
  { key: "penguin-legion-clash", src: "/gallery/penguin-legion-clash.jpg", title: "The Penguin Legion: Clash", by: "Kai Mielke, with ChatGPT", note: "Red shields meet round ones in the dust." },
  { key: "penguin-legion-charge", src: "/gallery/penguin-legion-charge.jpg", title: "The Penguin Legion: Charge", by: "Kai Mielke, with ChatGPT", note: "Spears up, nobody blinks." },
  { key: "penguin-legion-skirmish", src: "/gallery/penguin-legion-skirmish.jpg", title: "The Penguin Legion: Skirmish", by: "Kai Mielke, with ChatGPT", note: "Banners high on both sides." },
  { key: "penguin-legion-scouts", src: "/gallery/penguin-legion-scouts.jpg", title: "The Penguin Legion: Scouts", by: "Kai Mielke, with ChatGPT", note: "The first contact, before the rest arrive." },
  { key: "penguin-legion-guard", src: "/gallery/penguin-legion-guard.jpg", title: "The Penguin Legion: Honour Guard", by: "Kai Mielke, with ChatGPT", note: "Three of the red cohort, standing to attention." },
  // The Vibe Verse itself: every world in these frames was built by AI.
  { key: "sunset-over-vibe-city", src: "/gallery/sunset-over-vibe-city.jpg", title: "Sunset over Vibe City", by: "From the Vibe Verse, built with AI", note: "The floating rock, from the plaza." },
  { key: "vibe-gate-at-dusk", src: "/gallery/vibe-gate-at-dusk.jpg", title: "Vibe Gate at Dusk", by: "From the Vibe Verse, built with AI", note: "The bridge to The Rock as the sun goes." },
  { key: "wet-night-street", src: "/gallery/wet-night-street.jpg", title: "Wet Night Street", by: "From the Vibe Verse, built with AI", note: "Neon on rain, a few blocks from here." },
  { key: "vibe-city-from-above", src: "/gallery/vibe-city-from-above.jpg", title: "Vibe City from Above", by: "From the Vibe Verse, built with AI", note: "The whole island city in one look." },
  { key: "cape-vibe", src: "/gallery/cape-vibe.jpg", title: "Cape Vibe", by: "From the Vibe Verse, built with AI", note: "Big Steel on its pad off Vibe Island." },
  { key: "big-steel-liftoff", src: "/gallery/big-steel-liftoff.jpg", title: "Big Steel, Liftoff", by: "From the Vibe Verse, built with AI", note: "Clear of the tower, on its way to Mars." },
  { key: "the-beyond", src: "/gallery/the-beyond.jpg", title: "The Beyond", by: "From the Vibe Verse, built with AI", note: "Where the Monolith takes you." },
  { key: "the-warp", src: "/gallery/the-warp.jpg", title: "The Warp", by: "From the Vibe Verse, built with AI", note: "The trip in between." },
  { key: "monolith-in-thalassa", src: "/gallery/monolith-in-thalassa.jpg", title: "Monolith in Thalassa", by: "From the Vibe Verse, built with AI", note: "A black slab among the cypresses." },
  { key: "the-marina", src: "/gallery/the-marina.jpg", title: "The Marina", by: "From the Vibe Verse, built with AI", note: "Sailboats and a long pier." },
  { key: "prism-skyway", src: "/gallery/prism-skyway.jpg", title: "Prism Skyway", by: "From the Vibe Verse, built with AI", note: "The rainbow road off Vibe Summit." },
  { key: "aurora-run", src: "/gallery/aurora-run.jpg", title: "Aurora Run", by: "From the Vibe Verse, built with AI", note: "Cannon Chase, under the northern lights." },
  { key: "thalassa", src: "/gallery/thalassa.jpg", title: "Thalassa", by: "From the Vibe Verse, built with AI", note: "An island town on a warm sea." },
  // Four Life Stars that might have been, together on the balcony's west wall.
  { key: "life-star-hanging-gardens", src: "/gallery/life-star-hanging-gardens.jpg", title: "Life Star: Hanging Gardens", by: "From the Vibe Verse, built with AI", note: "A Life Star with a waterfall on every floor." },
  { key: "life-star-supertree-grove", src: "/gallery/life-star-supertree-grove.jpg", title: "Life Star: Supertree Grove", by: "From the Vibe Verse, built with AI", note: "The same planet at dusk, grown instead of built." },
  { key: "life-star-glass-jungle", src: "/gallery/life-star-glass-jungle.jpg", title: "Life Star: Glass Jungle", by: "From the Vibe Verse, built with AI", note: "A rainforest under one enormous window." },
  { key: "life-star-blue-canyons", src: "/gallery/life-star-blue-canyons.jpg", title: "Life Star: Blue Canyons", by: "From the Vibe Verse, built with AI", note: "Terraced villages in the cracks of a blue world." },
];

/**
 * Vibe Life Comics: one issue per entry, in order. They hang on their own
 * wall (the south face of the middle wall) under a comic-book header, the
 * newest three at once, never rotating with the rest. A new issue is a JPEG
 * in `public/gallery/comics/` plus one entry here; the "next issue" card on
 * the wall reads `NEXT_ISSUE`, so change or clear it when the next one lands.
 */
export interface ComicIssue extends Artwork {
  issue: number;
}

export const COMICS: ComicIssue[] = [
  {
    key: "vibe-life-01",
    issue: 1,
    src: "/gallery/comics/vibe-life-01.jpg",
    title: "Vibe Life #1: Build Paused",
    by: "Vibe Life Comics",
    note: "The penguin inspectors put the builders on hold. Vibey is not giving up.",
  },
];

/** The teaser card beside the newest issue, or null for none. */
export const NEXT_ISSUE: { issue: number; title: string; line: string } | null = {
  issue: 2,
  title: "Form 48",
  line: "The builders vs the Bureau",
};

/**
 * Which piece goes in each of `slots` frames on `day` (days since the epoch,
 * UTC). A list that fits hangs in order with the rest of the frames empty;
 * a longer one is a window that moves along by a wall's worth each day.
 */
export function hangFor(art: Artwork[], slots: number, day: number): Array<Artwork | null> {
  if (art.length <= slots) return Array.from({ length: slots }, (_, i) => art[i] ?? null);
  const start = (((day * slots) % art.length) + art.length) % art.length;
  return Array.from({ length: slots }, (_, i) => art[(start + i) % art.length]);
}

export const utcDay = (ms = Date.now()) => Math.floor(ms / 86_400_000);
