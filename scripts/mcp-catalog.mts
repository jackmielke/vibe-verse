/**
 * Write public/mcp/catalog.json: the reference data the Vibe Verse MCP serves
 * to builders (worlds, characters, story cast, voices, lore, Vibe Life,
 * What's New). The MCP function reads it from main on GitHub, so pushing a
 * regenerated file is all it takes to update what every builder sees.
 *
 *   npm run mcp:catalog
 *
 * Everything here is a view of an existing list. Do not hand-edit the JSON.
 */
import { writeFileSync } from "node:fs";
import { WORLDS } from "../src/worlds/registry";
import { CHARACTERS } from "../src/lib/characters";
import { CAST } from "../src/city/story/cast";
import { EP1_CUTS, EP1_ORDER } from "../src/city/story/vibelife/ep1";
import { EPISODES } from "../src/city/story/vibelife/season";
import { WHATS_NEW } from "../src/whatsnew";
import { VOICES } from "../src/mcp/voices";
import { LORE } from "../src/mcp/lore";

type AnyCut = (typeof EP1_CUTS)[string];
const cutOut = (c: AnyCut) => ({
  id: c.id,
  dur: c.dur,
  lines: c.lines.map((l) => ({ at: l.at, who: l.who, mood: l.mood ?? "calm", text: l.text })),
});

const catalog = {
  generated: new Date().toISOString(),
  site: "https://myvibeverse.com",
  repo: "jackmielke/vibe-verse",
  worlds: WORLDS.map((w) => ({
    key: w.key,
    route: w.route,
    aliases: w.aliases ?? [],
    name: w.name,
    emoji: w.emoji,
    kind: w.kind,
    blurb: w.blurb,
    status: w.status ?? null,
    source: w.source,
    url: `https://myvibeverse.com${w.route}`,
  })),
  characters: CHARACTERS.map((c) => ({
    id: c.id,
    label: c.label,
    emoji: c.emoji,
    blurb: c.blurb,
    builtInCode: !c.url,
  })),
  cast: Object.entries(CAST).map(([id, m]) => ({ id, name: m.name, emoji: m.emoji, color: m.color })),
  voices: VOICES,
  lore: LORE,
  vibeLife: [
    { n: 1, title: "First Light", source: "src/city/story/vibelife/ep1.ts", cuts: EP1_ORDER.map((id) => cutOut(EP1_CUTS[id])) },
    ...EPISODES.map((e) => ({
      n: e.n,
      title: e.title,
      crawl: e.crawl,
      source: `src/city/story/vibelife/ep${e.n}.ts`,
      cuts: e.order.map((id) => cutOut(e.cuts[id])),
    })),
  ],
  whatsNew: WHATS_NEW.slice(0, 60).map((e) => ({
    date: e.date, emoji: e.emoji, title: e.title, body: e.body, route: e.route ?? null, world: e.world ?? null,
  })),
};

writeFileSync("public/mcp/catalog.json", JSON.stringify(catalog, null, 1) + "\n");
console.log(
  `catalog: ${catalog.worlds.length} worlds, ${catalog.characters.length} characters, ` +
  `${catalog.voices.length} voices, ${catalog.vibeLife.length} episodes, ${catalog.whatsNew.length} updates`,
);
