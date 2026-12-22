/**
 * Every word painted, stamped or chalked on Planet Blueprint, in one atlas.
 * The Bureau's own notices are cream paper with a red stamp; what the people
 * who live here wrote is in chalk or on a plank; the numbers on the ceramic
 * are what is left of the drawing it was made from.
 */
import { SignAtlas, type UvRect } from "@/city/lifestar/kit";
import { BUILDS } from "./layout";

const HAND = '"Marker Felt", "Comic Sans MS", "Segoe Print", cursive';
const TYPE = '"Courier New", Courier, monospace';
const PLAIN = "system-ui, sans-serif";

export interface Signs {
  atlas: SignAtlas;
  white: UvRect;
  /** White on nothing, for the ceramic. */
  form1: UvRect;
  dia: UvRect;
  rad: UvRect;
  finished: UvRect;
  /** Paper. */
  notices: UvRect[];
  /** Planks. */
  names: Record<"steps" | "cut" | "pour" | "filing" | "door" | "garden", UvRect>;
  planks: UvRect[];
  tape: UvRect;
  /** One card per stopped build, in order, then the seventh. */
  drawers: UvRect[];
  last: UvRect;
}

type G = CanvasRenderingContext2D;
const fit = (g: G, text: string, font: string, weight: string, size: number, max: number) => {
  let s = size;
  do g.font = `${weight} ${s}px ${font}`;
  while (g.measureText(text).width > max && (s -= 1) > 8);
  return s;
};

export function buildSigns(size: number): Signs {
  const atlas = new SignAtlas(size);
  const stencil = (w: number, h: number, lines: string[]) =>
    atlas.paint(w, h, (g) => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = "#ffffff";
      g.textBaseline = "middle";
      g.textAlign = "left";
      const lh = h / lines.length;
      lines.forEach((t, i) => {
        fit(g, t, TYPE, "700", lh * (i ? 0.62 : 0.9), w - 16);
        g.fillText(t, 8, lh * (i + 0.5));
      });
    });
  const paper = (title: string, body: string[], stamp: string, scrawl?: string) =>
    atlas.paint(248, 320, (g, w, h) => {
      g.fillStyle = "#efe7cf";
      g.fillRect(0, 0, w, h);
      g.strokeStyle = "#8a7f62";
      g.lineWidth = 2;
      g.strokeRect(9, 9, w - 18, h - 18);
      g.fillStyle = "#2a2822";
      g.textAlign = "center";
      g.textBaseline = "middle";
      fit(g, title, TYPE, "700", 30, w - 36);
      g.fillText(title, w / 2, 38);
      g.fillRect(24, 58, w - 48, 2);
      body.forEach((t, i) => {
        fit(g, t, TYPE, "600", 18, w - 34);
        g.fillText(t, w / 2, 84 + i * 27);
      });
      g.save();
      g.translate(w / 2, h - 58);
      g.rotate(-0.13);
      g.strokeStyle = g.fillStyle = "#b3301f";
      g.lineWidth = 5;
      g.strokeRect(-92, -26, 184, 52);
      fit(g, stamp, PLAIN, "900", 34, 168);
      g.fillText(stamp, 0, 2);
      g.restore();
      if (scrawl) {
        g.fillStyle = "#2b6b3a";
        fit(g, scrawl, HAND, "700", 27, w - 24);
        g.save();
        g.translate(w / 2, h - 108);
        g.rotate(-0.05);
        g.fillText(scrawl, 0, 0);
        g.restore();
      }
    });
  const plank = (title: string, subtitle?: string) =>
    atlas.paint(420, subtitle ? 132 : 92, (g, w, h) => {
      g.fillStyle = "#6b4a2c";
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 26; i++) {
        g.fillStyle = i % 2 ? "rgba(0,0,0,0.10)" : "rgba(255,220,160,0.08)";
        g.fillRect(0, (i * 37) % h, w, 1 + (i % 3));
      }
      g.fillStyle = "#f7edd2";
      g.textAlign = "center";
      g.textBaseline = "middle";
      fit(g, title, HAND, "700", 58, w - 36);
      g.fillText(title, w / 2, subtitle ? 48 : h / 2 + 2);
      if (subtitle) {
        g.fillStyle = "#ffd98a";
        fit(g, subtitle, HAND, "400", 28, w - 40);
        g.fillText(subtitle, w / 2, 100);
      }
    });
  const card = (n: string, name: string, why: string, css: string) =>
    atlas.paint(330, 190, (g, w, h) => {
      g.fillStyle = "#e9dfc3";
      g.fillRect(0, 0, w, h);
      g.fillStyle = css;
      g.fillRect(0, 0, w, 14);
      g.fillStyle = "#29261f";
      g.textAlign = "left";
      g.textBaseline = "middle";
      g.font = `700 20px ${TYPE}`;
      g.fillText(n, 14, 36);
      fit(g, name, PLAIN, "800", 38, w - 28);
      g.fillText(name, 14, 78);
      const words = why.split(" ");
      let line = "", y = 118;
      g.font = `600 18px ${TYPE}`;
      for (const word of words) {
        if (g.measureText(`${line} ${word}`).width > w - 28) {
          g.fillText(line, 14, y);
          y += 24;
          line = word;
        } else line = line ? `${line} ${word}` : word;
      }
      g.fillText(line, 14, y);
    });

  const white = atlas.paint(16, 16, (g, w, h) => {
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, w, h);
  });
  const inset = (r: UvRect): UvRect => ({ u0: r.u0 + (r.u1 - r.u0) * 0.4, u1: r.u0 + (r.u1 - r.u0) * 0.6, v0: r.v0 + (r.v1 - r.v0) * 0.4, v1: r.v0 + (r.v1 - r.v0) * 0.6 });
  return {
    atlas,
    white: inset(white),
    form1: stencil(900, 250, ["FORM 1", "ONE (1) BALL. BLUE.", "SMOOTH ALL ROUND."]),
    dia: stencil(330, 70, ["Ø 30.0"]),
    rad: stencil(330, 70, ["R 90.0"]),
    finished: stencil(620, 150, ["THIS SIDE UP", "DO NOT ADD ANYTHING"]),
    notices: [
      paper("NOTICE", ["This ball is", "FINISHED.", "Nothing further", "is to be built."], "FINAL", "oops"),
      paper("FORM 48-S", ["Stairs: 0", "Lawns: 0", "Houses: 0", "Slides: 0"], "APPROVED", "count again"),
      paper("FORM 1", ["One (1) ball.", "Colour: blue.", "Finish: smooth.", "Purpose: filing."], "FILED"),
      paper("WATERING", ["Watering is a kind", "of building.", "Please stop", "watering."], "DENIED", "no"),
      paper("LOST", ["One seed.", "Last seen stuck to", "a roll of our tape.", "Do not plant."], "URGENT", "found it"),
    ],
    names: {
      steps: plank("The Long Steps", "up to the First Garden"),
      cut: plank("Lantern Cut", "mind your head, mind the cats"),
      pour: plank("The Pour", "lily pads at the top"),
      filing: plank("Filing Room", "please wake the drawers gently"),
      door: plank("The Round Door", "it was on the drawing. nobody knows why"),
      garden: plank("The First Garden", "keep on the grass"),
    },
    planks: [plank("Box 114", "was going to be a bus stop"), plank("Box 9", "a very small castle, denied"), plank("Box 230", "treehouse. no tree listed"), plank("Everything needs a slide", "Pip was here")],
    tape: atlas.paint(512, 40, (g, w, h) => {
      g.fillStyle = "#ffc928";
      g.fillRect(0, 0, w, h);
      g.fillStyle = "#1d1a14";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = `900 26px ${PLAIN}`;
      g.fillText("BUILD PAUSED   ★   BUILD PAUSED", w / 2, h / 2 + 2);
    }),
    drawers: BUILDS.map((b, i) => card(`STOPPED BUILD ${[114, 9, 230, 48, 61, 17][i]}`, b.name, b.stamp, b.css)),
    last: card("FORM 0", "The first one", "Do not open.", "#b3301f"),
  };
}
