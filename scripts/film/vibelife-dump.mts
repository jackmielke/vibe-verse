/**
 * Dump the Vibe Life season for the voice renderer and the edit:
 *   npx vite-node scripts/film/vibelife-dump.mts > /tmp/vl/season.json
 */
import { EP1_CUTS, EP1_ORDER } from "../../src/city/story/vibelife/ep1";
import { EPISODES } from "../../src/city/story/vibelife/season";
import { lineDur } from "../../src/city/story/script";

const cutOut = (c: (typeof EP1_CUTS)[string], notes: object = {}) => ({
  id: c.id,
  dur: c.dur,
  notes,
  lines: c.lines.map((l) => ({ at: l.at, who: l.who, mood: l.mood ?? "calm", text: l.text, dur: lineDur(l) })),
});
const ep1Notes: Record<string, object> = {
  "vl1-wake": { look: "night", score: "wonder", sfx: [[0, "surf"], [11.2, "hum"]] },
  "vl1-spark": { look: "night", score: "wonder", sfx: [[10, "pop"], [12.8, "hum"]] },
  "vl1-pip": { look: "night", score: "bright", sfx: [[17, "pop"]] },
  "vl1-dawn": { look: "dawn", score: "home" },
  "vl1-watcher": { look: "cold", score: "dread", sfx: [[0, "surf"]] },
};
const out = [
  {
    n: 1,
    title: "First Light",
    crawl: [
      "Before the city, before the roads and the rockets, there was a beach.",
      "Nobody lived there. Nobody had built anything at all.",
      "Then, one night, something on the sand began to hum.",
    ],
    cuts: EP1_ORDER.map((id) => cutOut(EP1_CUTS[id], ep1Notes[id])),
  },
  ...EPISODES.map((e) => ({ n: e.n, title: e.title, crawl: e.crawl, cuts: e.order.map((id) => cutOut(e.cuts[id], e.notes[id])) })),
];
console.log(JSON.stringify(out, null, 1));
