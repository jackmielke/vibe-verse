/**
 * The Bureau Report: a comic page drawn from what really happened in a raid.
 *
 * Nothing here is pre-drawn. Each page is canvas 2D from a `RaidRecord` (the
 * shared ledger's, so everybody reads the same page): the Directive, the
 * buildings the squads went for, the first one stamped, who ripped the tape
 * off what, and how it ended. If the Bureau won, the last panel says which
 * buildings are still taped up in the city, and they are, until somebody
 * frees them.
 *
 * `drawPage` is the whole page at 1024 by 1280 (the comic wall's teaser card
 * is 4:5); the HQ board, the gallery and the reader all show the same canvas.
 */
import {
  DIRECTIVES, TARGETS, issueNumber, targetByKey,
  type Ledger, type RaidRecord,
} from "./layout";

export const PAGE_W = 1024;
export const PAGE_H = 1280;

const INK = "#141414";
const PAPER = "#fff6dc";
const RED = "#e0262b";
const YEL = "#ffd23f";
const GREEN = "#2bbf6a";
const SKY = "#7fd0ff";
const PINK = "#ff5fa8";
const FONT = '"Arial Black", "Arial Bold", Impact, Arial, sans-serif';

type C = CanvasRenderingContext2D;

const nameOf = (k: string) => targetByKey(k)?.name ?? k;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A short list in words: "A, B and C". */
export function listWords(xs: string[]): string {
  if (xs.length <= 1) return xs[0] ?? "";
  return `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

/** What each panel says, pure, so the test can read a page without a canvas. */
export interface PageScript {
  issue: number;
  dateLine: string;
  directive: string;
  stamford: string;
  march: string;
  stamped: { key: string | null; text: string };
  hero: { by: string | null; text: string };
  ending: { bureau: boolean | null; text: string };
}

export function scriptFor(r: RaidRecord | null, ledgerHeld: string[], now = Date.now()): PageScript {
  if (!r) {
    return {
      issue: 0,
      dateLine: "Preview edition",
      directive: "Coming soon",
      stamford: "Half past every hour, we inspect.",
      march: "The Bureau's inspectors are polishing their stamps in the Building Department.",
      stamped: { key: null, text: "Any building in Vibe City could be next." },
      hero: { by: null, text: "Knock the inspectors over. Rip the tape off. Get in the next issue." },
      ending: { bureau: null, text: "The first raid is at half past the hour." },
    };
  }
  const d = DIRECTIVES[r.directive];
  const when = new Date(r.id);
  const dateLine = `${when.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}, ${when.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" })} UTC`;
  const names = r.targets.map(nameOf);
  const march = names.length
    ? `${r.targets.length} squads of inspectors filed out of the Building Department, heading for ${listWords(names)}.`
    : "The inspectors filed out of the Building Department.";
  const first = r.stamped[0] ?? null;
  const stamped = first
    ? { key: first, text: `${cap(nameOf(first))} was stamped ON HOLD${r.stamped.length > 1 ? `, then ${r.stamped.length - 1} more` : ""}.` }
    : { key: null, text: "Not a single stamp landed. The inspectors went home with dry ink." };
  const heroes = [...new Set(r.freed.map((f) => f.by))];
  const hero = r.freed.length
    ? {
        by: heroes[0],
        text: heroes.length > 1
          ? `${listWords(heroes.slice(0, 3))}${heroes.length > 3 ? " and friends" : ""} ripped the tape off ${listWords([...new Set(r.freed.map((f) => nameOf(f.key)))].slice(0, 3))}!`
          : `${heroes[0]} ripped the tape off ${nameOf(r.freed[0].key)}!`,
      }
    : { by: null, text: r.kos > 0 ? `${r.kos} inspectors got knocked flat, but nobody ripped the tape off.` : "Nobody came to stop them." };
  let ending: PageScript["ending"];
  if (!r.outcome) {
    const raidEnds = r.id + 6 * 60 * 1000;
    ending = { bureau: null, text: now < raidEnds ? "Developing story: the raid is on right now!" : "The reporter missed the ending." };
  } else if (r.outcome === "bureau") {
    const still = ledgerHeld.filter((k) => r.heldAtEnd.includes(k));
    ending = {
      bureau: true,
      text: still.length
        ? `The Bureau wins. ${cap(listWords(still.map(nameOf)))} ${still.length === 1 ? "stays" : "stay"} ON HOLD until somebody frees ${still.length === 1 ? "it" : "them"}.`
        : "The Bureau won the raid, but the tape is already off again. Nice.",
    };
  } else {
    ending = {
      bureau: false,
      text: r.heldAtEnd.length
        ? `The city holds! ${cap(listWords(r.heldAtEnd.map(nameOf)))} still ${r.heldAtEnd.length === 1 ? "needs" : "need"} freeing. Stamford files a complaint.`
        : "The city holds! Not one building left on hold. Stamford files a complaint.",
    };
  }
  return {
    issue: issueNumber(r.id),
    dateLine,
    directive: d.title,
    stamford: d.line.length > 90 ? `${d.line.slice(0, d.line.lastIndexOf(" ", 86))}...` : d.line,
    march,
    stamped,
    hero,
    ending,
  };
}

// ---- Drawing --------------------------------------------------------------

function wrap(x: C, text: string, maxW: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (x.measureText(t).width > maxW && cur) {
      lines.push(cur);
      cur = w;
    } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

/** Text in a box, shrinking until it fits `maxH`. Returns the height used. */
function textBlock(x: C, text: string, left: number, top: number, maxW: number, maxH: number, size: number, color = INK, align: CanvasTextAlign = "left"): number {
  let s = size;
  let lines: string[] = [];
  for (; s > 12; s -= 2) {
    x.font = `${s}px ${FONT}`;
    lines = wrap(x, text, maxW);
    if (lines.length * s * 1.18 <= maxH) break;
  }
  x.fillStyle = color;
  x.textAlign = align;
  x.textBaseline = "top";
  const ax = align === "center" ? left + maxW / 2 : left;
  lines.forEach((l, i) => x.fillText(l, ax, top + i * s * 1.18));
  return lines.length * s * 1.18;
}

function halftone(x: C, l: number, t: number, w: number, h: number, color: string, step = 14, r = 2.6) {
  x.save();
  x.beginPath();
  x.rect(l, t, w, h);
  x.clip();
  x.fillStyle = color;
  for (let yy = t; yy < t + h + step; yy += step) {
    const off = (Math.round((yy - t) / step) % 2) * (step / 2);
    for (let xx = l - step; xx < l + w + step; xx += step) {
      x.beginPath();
      x.arc(xx + off, yy, r, 0, Math.PI * 2);
      x.fill();
    }
  }
  x.restore();
}

function panel(x: C, l: number, t: number, w: number, h: number, bg: string, dots = "rgba(0,0,0,0.07)") {
  x.fillStyle = bg;
  x.fillRect(l, t, w, h);
  halftone(x, l, t, w, h, dots);
}

function frame(x: C, l: number, t: number, w: number, h: number) {
  x.lineWidth = 7;
  x.strokeStyle = INK;
  x.strokeRect(l, t, w, h);
}

function caption(x: C, text: string, l: number, t: number, w: number, maxH: number, bg = YEL) {
  x.font = `24px ${FONT}`;
  const lines = wrap(x, text, w - 24);
  let size = 24;
  while (lines.length * size * 1.18 + 18 > maxH && size > 14) {
    size -= 2;
    x.font = `${size}px ${FONT}`;
    lines.splice(0, lines.length, ...wrap(x, text, w - 24));
  }
  const h = lines.length * size * 1.18 + 18;
  x.fillStyle = bg;
  x.fillRect(l, t, w, h);
  x.lineWidth = 4;
  x.strokeStyle = INK;
  x.strokeRect(l, t, w, h);
  x.fillStyle = INK;
  x.textAlign = "left";
  x.textBaseline = "top";
  lines.forEach((ln, i) => x.fillText(ln, l + 12, t + 9 + i * size * 1.18));
  return h;
}

function bubble(x: C, text: string, cx: number, top: number, w: number, tailX: number, tailY: number, size = 24) {
  x.font = `${size}px ${FONT}`;
  const lines = wrap(x, text, w - 40);
  const h = lines.length * size * 1.18 + 28;
  x.fillStyle = "#fff";
  x.strokeStyle = INK;
  x.lineWidth = 4;
  // The tail first, from whichever side faces the speaker, then the balloon over its root.
  const side = tailX >= cx ? 1 : -1;
  const rx = cx + side * (w / 2 - 20);
  x.beginPath();
  x.moveTo(rx - side * 6, top + h / 2 - 22);
  x.lineTo(tailX, tailY);
  x.lineTo(rx - side * 6, top + h / 2 + 18);
  x.closePath();
  x.fill();
  x.stroke();
  x.beginPath();
  x.ellipse(cx, top + h / 2, w / 2 + 10, h / 2 + 8, 0, 0, Math.PI * 2);
  x.fill();
  x.stroke();
  // Paint over the tail's root so it reads as one shape.
  x.beginPath();
  x.moveTo(rx - side * 8, top + h / 2 - 18);
  x.lineTo(rx + side * 16, top + h / 2);
  x.lineTo(rx - side * 8, top + h / 2 + 14);
  x.closePath();
  x.fill();
  x.fillStyle = INK;
  x.textAlign = "center";
  x.textBaseline = "top";
  lines.forEach((ln, i) => x.fillText(ln, cx, top + 14 + i * size * 1.18));
}

function burst(x: C, cx: number, cy: number, r0: number, r1: number, n: number, fill: string) {
  x.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2;
    const r = i % 2 ? r0 : r1;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r * 0.72;
    if (i === 0) x.moveTo(px, py);
    else x.lineTo(px, py);
  }
  x.closePath();
  x.fillStyle = fill;
  x.fill();
  x.lineWidth = 5;
  x.strokeStyle = INK;
  x.stroke();
}

/** A penguin inspector: green visor, clipboard, and the stamp held high. */
function penguin(x: C, cx: number, base: number, s: number, o: { boss?: boolean; flat?: boolean; stamp?: boolean; face?: 1 | -1 } = {}) {
  x.save();
  x.translate(cx, base);
  if (o.flat) x.rotate(Math.PI / 2 * (o.face ?? 1) * 0.95);
  x.scale(s * (o.face ?? 1), s);
  x.lineWidth = 3.5 / s;
  x.strokeStyle = INK;
  // Feet.
  x.fillStyle = "#ff9a1f";
  x.beginPath();
  x.ellipse(-14, -3, 13, 6, 0, 0, Math.PI * 2);
  x.ellipse(14, -3, 13, 6, 0, 0, Math.PI * 2);
  x.fill();
  x.stroke();
  // Body.
  x.fillStyle = "#1d2531";
  x.beginPath();
  x.ellipse(0, -55, 40, 54, 0, 0, Math.PI * 2);
  x.fill();
  x.stroke();
  x.fillStyle = "#fbf8ef";
  x.beginPath();
  x.ellipse(6, -50, 27, 42, 0, 0, Math.PI * 2);
  x.fill();
  // Head.
  x.fillStyle = "#1d2531";
  x.beginPath();
  x.arc(4, -118, 30, 0, Math.PI * 2);
  x.fill();
  x.stroke();
  x.fillStyle = "#fbf8ef";
  x.beginPath();
  x.ellipse(12, -114, 17, 15, 0, 0, Math.PI * 2);
  x.fill();
  // Eye and a cross little brow.
  x.fillStyle = INK;
  x.beginPath();
  x.arc(16, -120, 4.5, 0, Math.PI * 2);
  x.fill();
  x.beginPath();
  x.moveTo(6, -131);
  x.lineTo(24, -126);
  x.stroke();
  // Beak.
  x.fillStyle = "#ff9a1f";
  x.beginPath();
  x.moveTo(26, -116);
  x.lineTo(48, -110);
  x.lineTo(26, -104);
  x.closePath();
  x.fill();
  x.stroke();
  if (o.boss) {
    // Stamford: a tall black hat, a red sash, a monocle.
    x.fillStyle = "#101010";
    x.fillRect(-26, -150, 56, 10);
    x.fillRect(-16, -200, 36, 52);
    x.strokeRect(-16, -200, 36, 52);
    x.fillStyle = RED;
    x.fillRect(-16, -160, 36, 8);
    x.strokeStyle = "#d4a017";
    x.lineWidth = 3 / s;
    x.beginPath();
    x.arc(16, -120, 9, 0, Math.PI * 2);
    x.stroke();
    x.strokeStyle = INK;
    x.fillStyle = RED;
    x.beginPath();
    x.moveTo(-34, -88);
    x.lineTo(36, -20);
    x.lineTo(30, -10);
    x.lineTo(-38, -78);
    x.closePath();
    x.fill();
  } else {
    // The green clerk's visor.
    x.fillStyle = GREEN;
    x.globalAlpha = 0.9;
    x.beginPath();
    x.ellipse(8, -136, 34, 9, -0.08, 0, Math.PI * 2);
    x.fill();
    x.globalAlpha = 1;
    x.stroke();
  }
  // Clipboard in one flipper.
  x.fillStyle = "#c8945a";
  x.fillRect(-58, -84, 30, 40);
  x.strokeRect(-58, -84, 30, 40);
  x.fillStyle = "#fff";
  x.fillRect(-54, -78, 22, 30);
  if (o.stamp !== false) {
    // The stamp, raised.
    x.fillStyle = "#6b3f1f";
    x.fillRect(34, -122, 10, 34);
    x.strokeRect(34, -122, 10, 34);
    x.fillStyle = RED;
    x.fillRect(26, -92, 26, 12);
    x.strokeRect(26, -92, 26, 12);
  }
  x.restore();
}

function building(x: C, l: number, base: number, w: number, h: number, color: string) {
  x.fillStyle = color;
  x.fillRect(l, base - h, w, h);
  x.lineWidth = 4;
  x.strokeStyle = INK;
  x.strokeRect(l, base - h, w, h);
  x.fillStyle = "rgba(255,240,170,0.9)";
  const cols = Math.max(2, Math.floor(w / 34));
  const rows = Math.max(2, Math.floor(h / 44));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const wx = l + 10 + c * ((w - 20) / cols);
      const wy = base - h + 14 + r * ((h - 28) / rows);
      x.fillRect(wx, wy, (w - 20) / cols - 10, (h - 28) / rows - 14);
    }
  }
}

function tapeX(x: C, l: number, t: number, w: number, h: number) {
  const band = (x0: number, y0: number, x1: number, y1: number) => {
    x.save();
    const ang = Math.atan2(y1 - y0, x1 - x0);
    const len = Math.hypot(x1 - x0, y1 - y0);
    x.translate(x0, y0);
    x.rotate(ang);
    x.fillStyle = YEL;
    x.fillRect(0, -16, len, 32);
    x.fillStyle = INK;
    for (let i = 0; i < len; i += 44) {
      x.beginPath();
      x.moveTo(i, -16);
      x.lineTo(i + 22, -16);
      x.lineTo(i + 6, 16);
      x.lineTo(i - 16, 16);
      x.closePath();
      x.fill();
    }
    x.lineWidth = 3;
    x.strokeRect(0, -16, len, 32);
    x.restore();
  };
  band(l, t, l + w, t + h);
  band(l, t + h, l + w, t);
}

function stampMark(x: C, text: string, cx: number, cy: number, size: number, rot = -0.18, color = RED) {
  x.save();
  x.translate(cx, cy);
  x.rotate(rot);
  x.font = `${size}px ${FONT}`;
  const w = x.measureText(text).width + size * 0.8;
  const h = size * 1.45;
  x.strokeStyle = color;
  x.lineWidth = size * 0.12;
  x.strokeRect(-w / 2, -h / 2, w, h);
  x.lineWidth = size * 0.05;
  x.strokeRect(-w / 2 + size * 0.15, -h / 2 + size * 0.15, w - size * 0.3, h - size * 0.3);
  x.fillStyle = color;
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillText(text, 0, size * 0.06);
  x.restore();
}

function person(x: C, cx: number, base: number, s: number, color: string, pull = 0) {
  x.save();
  x.translate(cx, base);
  x.scale(s, s);
  x.strokeStyle = INK;
  x.lineWidth = 4 / s;
  x.fillStyle = color;
  // Legs, braced.
  x.beginPath();
  x.moveTo(-12, -60);
  x.lineTo(-30, 0);
  x.moveTo(12, -60);
  x.lineTo(24, 0);
  x.lineWidth = 12;
  x.stroke();
  x.lineWidth = 4 / s;
  x.fillRect(-24, -130, 48, 74);
  x.strokeRect(-24, -130, 48, 74);
  x.fillStyle = "#f2c48d";
  x.beginPath();
  x.arc(0, -156, 24, 0, Math.PI * 2);
  x.fill();
  x.stroke();
  // Arms out to the tape.
  x.beginPath();
  x.moveTo(20, -118);
  x.lineTo(70 + pull, -112);
  x.moveTo(20, -100);
  x.lineTo(70 + pull, -96);
  x.lineWidth = 10;
  x.stroke();
  x.restore();
}

/** Draw the page for `r` (or the preview cover) onto `cv`. */
export function drawPage(cv: HTMLCanvasElement, r: RaidRecord | null, ledgerHeld: string[], now = Date.now()) {
  cv.width = PAGE_W;
  cv.height = PAGE_H;
  const x = cv.getContext("2d");
  if (!x) return;
  const s = scriptFor(r, ledgerHeld, now);
  const M = 22;
  x.fillStyle = PAPER;
  x.fillRect(0, 0, PAGE_W, PAGE_H);

  // ---- Masthead ----
  x.fillStyle = INK;
  x.fillRect(M, M, PAGE_W - M * 2, 128);
  x.fillStyle = RED;
  x.fillRect(M + 8, M + 8, PAGE_W - M * 2 - 16, 112);
  halftone(x, M + 8, M + 8, PAGE_W - M * 2 - 16, 112, "rgba(0,0,0,0.12)", 12, 2.4);
  x.font = `76px ${FONT}`;
  x.textAlign = "left";
  x.textBaseline = "middle";
  x.lineWidth = 10;
  x.strokeStyle = INK;
  x.strokeText("THE BUREAU REPORT", M + 30, M + 58);
  x.fillStyle = "#fff";
  x.fillText("THE BUREAU REPORT", M + 30, M + 58);
  x.font = `22px ${FONT}`;
  x.fillStyle = YEL;
  x.fillText(`${s.issue ? `ISSUE #${s.issue}` : "PREVIEW"}  ·  ${s.dateLine.toUpperCase()}  ·  VIBE CITY  ·  FREE`, M + 32, M + 108);

  // ---- Splash: the Directive ----
  const t1 = M + 146;
  const h1 = 400;
  panel(x, M, t1, PAGE_W - M * 2, h1, SKY);
  // The Building Department behind him.
  building(x, M + 560, t1 + h1, 400, 300, "#b9b1a3");
  x.fillStyle = "#fff";
  x.fillRect(M + 772, t1 + 112, 180, 40);
  x.lineWidth = 3;
  x.strokeStyle = INK;
  x.strokeRect(M + 772, t1 + 112, 180, 40);
  x.fillStyle = INK;
  x.font = `20px ${FONT}`;
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillText("BUILDING DEPT.", M + 862, t1 + 133);
  burst(x, M + 250, t1 + 130, 120, 210, 14, YEL);
  x.save();
  x.translate(M + 250, t1 + 130);
  x.rotate(-0.08);
  x.font = `54px ${FONT}`;
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.lineWidth = 8;
  x.strokeStyle = INK;
  x.fillStyle = RED;
  x.strokeText("THE BUREAU", 0, -26);
  x.fillText("THE BUREAU", 0, -26);
  x.strokeText("STRIKES!", 0, 32);
  x.fillText("STRIKES!", 0, 32);
  x.restore();
  penguin(x, M + 700, t1 + h1 - 18, 1.5, { boss: true, face: -1 });
  penguin(x, M + 880, t1 + h1 - 14, 1.0, { face: -1 });
  bubble(x, s.stamford, M + 290, t1 + 250, 440, M + 636, t1 + 220, 21);
  caption(x, `${s.directive}`, M + 12, t1 + 12, 330, 90, "#fff");
  frame(x, M, t1, PAGE_W - M * 2, h1);

  // ---- Row 2 ----
  const t2 = t1 + h1 + 14;
  const h2 = 330;
  const w2 = (PAGE_W - M * 2 - 14) / 2;
  // Left: the squads march.
  panel(x, M, t2, w2, h2, "#ffe9b0");
  building(x, M + 20, t2 + h2 - 30, 120, 190, "#9db7d8");
  building(x, M + 150, t2 + h2 - 30, 90, 240, "#d8a59d");
  building(x, M + 250, t2 + h2 - 30, 200, 150, "#b5d89d");
  x.fillStyle = "#8a8a8a";
  x.fillRect(M, t2 + h2 - 30, w2, 30);
  for (let i = 0; i < 5; i++) penguin(x, M + 60 + i * 84, t2 + h2 - 16, 0.62 + (i % 2) * 0.04, {});
  caption(x, s.march, M + 10, t2 + 10, w2 - 20, 110);
  frame(x, M, t2, w2, h2);
  // Right: the first stamp.
  const l2 = M + w2 + 14;
  panel(x, l2, t2, w2, h2, s.stamped.key ? "#ffd0d0" : "#d9f5d9");
  building(x, l2 + 90, t2 + h2 - 10, 280, 230, "#c9c2b6");
  if (s.stamped.key) {
    tapeX(x, l2 + 90, t2 + h2 - 230, 280, 210);
    stampMark(x, "ON HOLD", l2 + 230, t2 + h2 - 120, 46);
    penguin(x, l2 + 420, t2 + h2 - 8, 0.85, { face: -1 });
  } else {
    stampMark(x, "APPROVED", l2 + 230, t2 + h2 - 120, 40, -0.1, "#1d8a4a");
    penguin(x, l2 + 420, t2 + h2 - 8, 0.85, { flat: true, stamp: false });
  }
  caption(x, s.stamped.text, l2 + 10, t2 + 10, w2 - 20, 100);
  frame(x, l2, t2, w2, h2);

  // ---- Row 3 ----
  const t3 = t2 + h2 + 14;
  const h3 = PAGE_H - t3 - M - 48;
  // Left: the hero.
  panel(x, M, t3, w2, h3, s.hero.by ? "#ffe3f1" : "#e6e6e6");
  if (s.hero.by) {
    burst(x, M + w2 / 2, t3 + h3 / 2 + 20, 90, 150, 12, "#fff");
    tapeX(x, M + 250, t3 + h3 - 200, 160, 140);
    person(x, M + 170, t3 + h3 - 12, 1.05, PINK, 10);
    x.save();
    x.translate(M + 330, t3 + 160);
    x.rotate(0.12);
    x.font = `56px ${FONT}`;
    x.textAlign = "center";
    x.lineWidth = 8;
    x.strokeStyle = INK;
    x.fillStyle = YEL;
    x.strokeText("RRRIP!", 0, 0);
    x.fillText("RRRIP!", 0, 0);
    x.restore();
  } else {
    penguin(x, M + 160, t3 + h3 - 12, 0.9, {});
    penguin(x, M + 330, t3 + h3 - 12, 0.9, { face: -1 });
  }
  caption(x, s.hero.text, M + 10, t3 + 10, w2 - 20, 110, s.hero.by ? YEL : "#fff");
  frame(x, M, t3, w2, h3);
  // Right: the ending.
  const bureauWon = s.ending.bureau === true;
  panel(x, l2, t3, w2, h3, bureauWon ? "#3a3f4a" : s.ending.bureau === false ? "#bff0c8" : "#ffe9b0", bureauWon ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.07)");
  if (bureauWon) {
    building(x, l2 + 60, t3 + h3 - 10, 170, 210, "#7a7f8a");
    tapeX(x, l2 + 60, t3 + h3 - 210, 170, 190);
    building(x, l2 + 250, t3 + h3 - 10, 170, 170, "#7a7f8a");
    tapeX(x, l2 + 250, t3 + h3 - 170, 170, 150);
    penguin(x, l2 + 420, t3 + h3 - 10, 0.9, { boss: true, face: -1 });
  } else if (s.ending.bureau === false) {
    building(x, l2 + 60, t3 + h3 - 10, 170, 210, "#ffd23f");
    building(x, l2 + 250, t3 + h3 - 10, 170, 170, "#7fd0ff");
    person(x, l2 + 140, t3 + h3 - 10, 0.8, PINK, -40);
    person(x, l2 + 330, t3 + h3 - 10, 0.8, "#4f7bff", -40);
    penguin(x, l2 + 440, t3 + h3 - 10, 0.75, { flat: true, stamp: false, face: -1 });
  } else {
    burst(x, l2 + w2 / 2, t3 + h3 / 2 + 40, 80, 130, 12, YEL);
    x.font = `44px ${FONT}`;
    x.textAlign = "center";
    x.fillStyle = INK;
    x.fillText("TO BE", l2 + w2 / 2, t3 + h3 / 2 + 18);
    x.fillText("CONTINUED", l2 + w2 / 2, t3 + h3 / 2 + 62);
  }
  caption(x, s.ending.text, l2 + 10, t3 + 10, w2 - 20, 130, bureauWon ? "#fff" : YEL);
  frame(x, l2, t3, w2, h3);

  // ---- Footer ----
  textBlock(x, "Every raid is real. Free a building in Vibe City to get in the next issue.", M, PAGE_H - M - 38, PAGE_W - M * 2, 34, 22, INK, "center");
}

/** The list of buildings for the reader's index line. */
export const TARGET_NAMES = TARGETS.map((t) => t.name);

/** Newest raid first, for the reader's paging. */
export function raidsNewestFirst(l: Ledger): RaidRecord[] {
  return [...l.raids].sort((a, b) => b.id - a.id);
}
