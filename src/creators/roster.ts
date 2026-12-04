/**
 * The Creators page's data: who built the Vibe Verse, and what each of them
 * made.
 *
 * Two halves, on purpose:
 *
 *  - **The roster below is written by hand.** Most of what Kai made (films,
 *    paintings, the police station, the samurai bodyguards idea) arrived
 *    through Jack, not through a tool that records a name, so there is no
 *    table to read it from. Credit belongs here; leave it general when nobody
 *    is sure, the way the gallery's plaques do.
 *  - **Everything else is derived**, so the page grows without anybody
 *    editing it: Kai's films are whatever the cinema credits to him, his
 *    paintings are whatever the gallery credits to him, and every build that
 *    ships through Ask Vibey carries a `by` in its What's New file
 *    (`src/whatsnew/auto/`). A builder who ships a build and is not in this
 *    list still gets a profile, built from those files alone.
 *
 * Only builders appear here. No emails, ever: a name is what a builder chose
 * to be called, and the page shows nothing else about them.
 */
import { FILMS, KAI, SAGA_PARTS } from "@/city/cinema/films";
import { ART } from "@/city/gallery/art";
import { worldByKey } from "@/worlds/registry";
import { artFor } from "@/worlds/art";
import { WHATS_NEW, type WhatsNewEntry } from "@/whatsnew";

export type MadeKind = "world" | "film" | "art" | "place" | "idea" | "build" | "character";

export interface Made {
  title: string;
  kind: MadeKind;
  /** One plain sentence, for a player. */
  note: string;
  /** Picture, as a URL (public path or imported asset). */
  image?: string;
  /** Where to go to see it. A path inside the site. */
  href?: string;
  /** Small print under the title, e.g. "Kai Mielke, with ChatGPT". */
  credit?: string;
  /** YYYY-MM-DD, for builds. */
  date?: string;
}

export interface Shelf {
  title: string;
  line?: string;
  items: Made[];
}

export interface Creator {
  /** URL slug: /creators/<id>. */
  id: string;
  name: string;
  /** Two or three words. */
  role: string;
  /** One line under the name on the card. */
  tagline: string;
  /** A short paragraph on the profile. */
  bio: string[];
  /** The colour of their card, ring and chips. */
  accent: string;
  emoji: string;
  /** Wide picture behind the profile header and on the card. */
  cover?: string;
  /** Pinned to the top of the page as the spotlight. */
  spotlight?: boolean;
  shelves: Shelf[];
  /** Names their Ask Vibey builds are filed under (`by` in What's New). */
  buildNames?: string[];
  /** Not a person: shown in the crew row rather than as a builder. */
  crew?: boolean;
}

const world = (key: string, note?: string): Made | null => {
  const w = worldByKey(key);
  if (!w) return null;
  return { title: w.name, kind: "world", note: note ?? w.blurb.split(". ")[0] + ".", image: artFor(w.key), href: w.route };
};

const present = <T,>(xs: (T | null | undefined)[]): T[] => xs.filter((x): x is T => !!x);

// ---------------------------------------------------------------------------
// Kai
// ---------------------------------------------------------------------------

const kaiFilms: Made[] = (() => {
  const saga = SAGA_PARTS;
  const others = FILMS.filter((f) => f.by === KAI && !saga.includes(f));
  const out: Made[] = [];
  if (saga.length) {
    out.push({
      title: `The Six-Flag War, all ${saga.length} parts`,
      kind: "film",
      note: "The whole saga back to back with no breaks, downstairs in the Kai Mielke Theater.",
      image: saga[0].poster,
      href: "/city?spawn=cinema",
      credit: "Kai Mielke",
    });
  }
  for (const f of [...others, ...saga]) {
    out.push({ title: f.title, kind: "film", note: f.blurb, image: f.poster, href: "/city?spawn=cinema", credit: f.by });
  }
  return out;
})();

const kaiArt: Made[] = ART.filter((a) => a.by.startsWith(KAI)).map((a) => ({
  title: a.title,
  kind: "art",
  note: a.note ?? "",
  image: a.src,
  href: "/city?spawn=gallery",
  credit: a.by,
}));

const KAI_PROFILE: Creator = {
  id: "kai",
  name: KAI,
  role: "City builder, filmmaker, painter",
  tagline: "Built much of Vibe City, made the Six-Flag War, painted the Penguin Legion.",
  bio: [
    "Kai is Jack's cousin, and a lot of Vibe City is his. The police station is his, the samurai bodyguards you can talk to were his idea, and he has a whole cinema floor named after him.",
    "He also made the Six-Flag War, a completely made-up history of six nations, three goats and one very long staring contest, and painted the Penguin Legion that hangs in the Vibe Gallery. Flag War, the strategy game, exists because of those films.",
    "You can find him in the city, too. Walk up to Kai and he will tell you to look closer.",
  ],
  accent: "#2dd4bf",
  emoji: "🛡️",
  cover: "/creators/kai-cover.jpg",
  spotlight: true,
  buildNames: [KAI, "Kai"],
  shelves: [
    {
      title: "In Vibe City",
      line: "Places and people he built or dreamed up.",
      items: present<Made>([
        { title: "The Police Station", kind: "place", note: "The station on the west side of Vibe City, where the cruisers roll out and you wake up if the cops catch you.", image: "/creators/kai-police-station.jpg", href: "/city", credit: "Built by Kai Mielke" },
        { title: "The Kai Mielke Theater", kind: "place", note: "Screen 1 of the Vibe Cinema, downstairs in teal velvet, showing the Six-Flag War and everything else Kai made.", image: "/creators/kai-theater.jpg", href: "/city?spawn=cinema", credit: "Named for Kai Mielke" },
        { title: "Samurai Bodyguards", kind: "idea", note: "Kenji, Hana and Goro, a squad you hire and talk to, who follow you, fight for you and hold the line.", image: "/creators/kai-bodyguards.jpg", href: "/city", credit: "Kai's idea" },
        { title: "Kai, the local", kind: "character", note: "Kai stands in the city himself. Talk to him and he will tell you there are details hidden everywhere.", image: "/creators/kai-police-station-2.jpg", href: "/city", credit: "Helped build the city" },
      ]),
    },
    {
      title: "Films",
      line: "Every film the Vibe Cinema credits to Kai.",
      items: kaiFilms,
    },
    {
      title: "Paintings",
      line: "The Penguin Legion, hanging in the Vibe Gallery.",
      items: kaiArt,
    },
    {
      title: "Inspired by Kai",
      line: "Things other people built because of his.",
      items: present<Made>([
        world("flag-war", "Six nations, plan arrows and surprise attacks, made because of the Six-Flag War films."),
        { title: "The Penguin War", kind: "idea", note: "The red legion and the round-shield militia from his paintings fight it out in the snow.", image: "/creators/kai-penguin-war.jpg", href: "/city", credit: "Armies from Kai's paintings" },
        { title: "Red Legion Egg", kind: "character", note: "A red-crested legionary pet from the Penguin Legion, for sale at the pet shop in Vibe City.", image: "/gallery/penguin-legion-guard.jpg", href: "/city", credit: "From Kai's paintings" },
      ]),
    },
  ],
};

// ---------------------------------------------------------------------------
// Jack
// ---------------------------------------------------------------------------

const JACK_PROFILE: Creator = {
  id: "jack",
  name: "Jack Mielke",
  role: "Founder",
  tagline: "Started the Vibe Verse, and asks Vibey for something new most days.",
  bio: [
    "Jack started the Vibe Verse out of a vibe coding residency and a cardboard city, with one idea: now everyone is a builder.",
    "Most of the worlds here began as something Jack asked for out loud, built with Vibey and the AI crew. Some of them are very personal: Beck Road is the street he grew up on, and VibeQuest is his own platformer.",
  ],
  accent: "#fbbf24",
  emoji: "🌱",
  cover: artFor("island"),
  buildNames: ["Jack Mielke", "Jack"],
  shelves: [
    {
      title: "Worlds he dreamed up",
      items: present([
        world("island"),
        world("city"),
        world("cannon-run"),
        world("magician"),
        world("horizon"),
        world("oni"),
      ]),
    },
    {
      title: "Personal ones",
      line: "Built from his own life.",
      items: present([
        world("beck-road", "The street Jack grew up on, one to one."),
        world("vibequest", "Jack's own 2D platformer and boss rush."),
      ]),
    },
  ],
};

// ---------------------------------------------------------------------------
// The crew
// ---------------------------------------------------------------------------

const VIBEY: Creator = {
  id: "vibey",
  name: "Vibey and the crew",
  role: "AI builders",
  tagline: "Turns what anybody asks for into something you can walk around in.",
  bio: [
    "Vibey is the little robot behind the sparkle in the corner. Ask Vibey for something and the AI crew writes it, checks it and ships it, usually while you watch.",
    "Vibey never decides what gets built. Everything on this page started with a person asking.",
  ],
  accent: "#a78bfa",
  emoji: "✨",
  crew: true,
  shelves: [],
};

/** Hand-written profiles, in the order the page shows them. */
export const ROSTER: Creator[] = [KAI_PROFILE, JACK_PROFILE, VIBEY];

/** The people who made the pieces everybody builds with. */
export const MAKERS: { name: string; what: string; url: string }[] = [
  { name: "Quaternius", what: "Most of the characters you play, and the trees", url: "https://quaternius.com/" },
  { name: "Kay Lousberg", what: "The pirates, the Magician's wizard and the KayKit kits", url: "https://kaylousberg.com/game-assets" },
  { name: "Tomás Laulhé and Don McCurdy", what: "The robot that became Vibey's body", url: "https://threejs.org/examples/#webgl_animation_skinning_morph" },
];

// ---------------------------------------------------------------------------
// Builds, from What's New
// ---------------------------------------------------------------------------

const slug = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "builder";

const PALETTE = ["#f472b6", "#60a5fa", "#34d399", "#fb923c", "#f87171", "#22d3ee", "#c084fc", "#facc15"];
const accentFor = (name: string) => PALETTE[[...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % PALETTE.length];

export const buildToMade = (e: WhatsNewEntry): Made => ({
  title: e.title,
  kind: "build",
  note: e.body,
  href: e.route,
  credit: e.world ? `Ask Vibey · ${e.world}` : "Ask Vibey",
  date: e.date,
  // No picture on purpose: most builds land in Vibe City, so its card art
  // would repeat down the whole shelf. The card draws a tile instead.
});

/** Card art for the world a build landed in, if it has some. */
function routeArt(route: string): string | undefined {
  const path = route.split("?")[0];
  if (route.includes("spawn=island")) return artFor("island");
  if (path === "/city") return artFor("city");
  const key = path.replace(/^\//, "");
  return artFor(key);
}

/**
 * Every creator, hand-written ones first, with their Ask Vibey builds folded
 * in, plus a generated profile for anybody whose builds name them and who is
 * not in the roster yet.
 */
export function allCreators(entries: WhatsNewEntry[] = WHATS_NEW): Creator[] {
  const builds = entries.filter((e) => e.auto && e.by);
  const claimed = new Set<WhatsNewEntry>();
  const out = ROSTER.map((c) => {
    const mine = builds.filter((e) => c.buildNames?.includes(e.by!));
    mine.forEach((e) => claimed.add(e));
    if (!mine.length) return c;
    return {
      ...c,
      shelves: [
        { title: "Built with Ask Vibey", line: "Shipped from inside the Vibe Verse, live.", items: mine.map(buildToMade) },
        ...c.shelves,
      ],
    };
  });
  const byName = new Map<string, WhatsNewEntry[]>();
  for (const e of builds) if (!claimed.has(e)) byName.set(e.by!, [...(byName.get(e.by!) ?? []), e]);
  const taken = new Set(out.map((c) => c.id));
  for (const [name, list] of byName) {
    let id = slug(name);
    while (taken.has(id)) id += "-2";
    taken.add(id);
    out.push({
      id,
      name,
      role: "Builder",
      tagline: `${list.length} build${list.length === 1 ? "" : "s"} shipped with Ask Vibey.`,
      bio: [`${name} builds the Vibe Verse from the inside, with Ask Vibey.`],
      accent: accentFor(name),
      emoji: "🛠️",
      cover: list.map((e) => (e.route ? routeArt(e.route) : undefined)).find(Boolean),
      buildNames: [name],
      shelves: [{ title: "Built with Ask Vibey", items: list.map(buildToMade) }],
    });
  }
  return out;
}

export const countMade = (c: Creator) => c.shelves.reduce((n, s) => n + s.items.length, 0);

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
