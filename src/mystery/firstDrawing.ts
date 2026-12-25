/**
 * The First Drawing: one mystery across four worlds. Pure: no three, no React.
 *
 * Before there were forms, a small chick drew "me and Vibey" beside a cardboard
 * house with a round door. Grown up into the Grand Inspector, they stamped it
 * DENIED and tore it in four, then could not bring themselves to throw it away,
 * so they hid the pieces where nobody goes. Each piece carries a quarter of the
 * picture and, on the back, the way to the next, so a player can start
 * anywhere. With all four, the round door on Cardboard Island is real, and it
 * opens on The Attic (src/attic/).
 *
 * Progress is this device's (localStorage `vv.firstDrawing`). A find goes out
 * as a window event, so the place that finds it (Vibe City, a photoreal room)
 * needs to know nothing about the journal that shows it (`MysteryHost`).
 */
export type PieceId = "pyramid" | "ghost" | "lifestar" | "undersea";

export interface Piece {
  id: PieceId;
  /** Which quarter of the drawing it is. */
  quarter: "tl" | "tr" | "bl" | "br";
  place: string;
  /** What you see when you find it. */
  found: string;
  /** In the Grand Inspector's neat hand, on the back. */
  back: string;
  /** The journal's hint while it is still missing, once its clue has been read. */
  hint: string;
}

export const PIECES: readonly Piece[] = [
  {
    id: "pyramid", quarter: "tl", place: "The Great Pyramid",
    found: "Under the gold mirror, folded small, a scrap of drawing paper. Crayon on one side. Neat little capitals on the other.",
    back: "Filed with a king nobody visits. The next piece rides a train that is not in service. Look under the seat.",
    hint: "With the king nobody visits: the sarcophagus in the King's Chamber, deep in the Great Pyramid.",
  },
  {
    id: "ghost", quarter: "tr", place: "The Ghost Line",
    found: "Taped under the seat, where nobody sits, because nobody rides. A scrap of drawing paper, soft from the damp.",
    back: "The next piece hangs where they keep the firsts, up in a station in the sky. It was the first of everything, after all.",
    hint: "Under a seat on the train that is not in service: the Ghost Line, from the far side of Pier station.",
  },
  {
    id: "lifestar", quarter: "bl", place: "The Life Star",
    found: "The frame is empty, but something is tucked behind it. A scrap of drawing paper, the colours still bright.",
    back: "The next piece is under the big ship, behind a card that says Back Soon. I never did come back.",
    hint: "Where they keep the firsts: the Hall of Firsts on the Life Star, by the dock door.",
  },
  {
    id: "undersea", quarter: "br", place: "The Undersea Lounge",
    found: "Behind the Back Soon card, a scrap of drawing paper, dry as the day it went in. Somebody wanted it kept safe.",
    back: "The first piece is in the pyramid, with the king nobody visits. Four pieces, and then you will know where the door is. I am sorry. G.I.",
    hint: "Under the big ship, behind a card that says Back Soon: the hatch at the end of the Undersea Lounge.",
  },
];

/** What the whole drawing tells you, once it is whole. */
export const WHOLE = {
  title: "The First Drawing",
  caption: "me and Vibey",
  reveal: "The round door in the drawing is on Vibe Island, the cardboard one, in the Grove under the Dream Tree. It is not only drawn on any more.",
  door: "Open the round door",
  painted: "A round door, drawn on in crayon. Just a drawing. For now.",
};

const KEY = "vv.firstDrawing";
export const MYSTERY_EVENT = "vv:first-drawing";
export interface MysteryEventDetail { kind: "found" | "open"; id?: PieceId }

export interface MysteryState { found: PieceId[]; /** Opened the door at least once. */ visited: boolean }
const ids = new Set(PIECES.map((p) => p.id));

export function clean(v: unknown): MysteryState {
  const o = (v && typeof v === "object" ? v : {}) as Partial<MysteryState>;
  const found = Array.isArray(o.found) ? [...new Set(o.found.filter((x): x is PieceId => ids.has(x as PieceId)))] : [];
  return { found, visited: !!o.visited };
}
export function load(): MysteryState {
  try { return clean(JSON.parse(localStorage.getItem(KEY) || "null")); } catch { return clean(null); }
}
function save(s: MysteryState) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ } }

export const hasPiece = (id: PieceId): boolean => load().found.includes(id);
export const complete = (s: MysteryState = load()): boolean => PIECES.every((p) => s.found.includes(p.id));
export const piece = (id: PieceId): Piece => PIECES.find((p) => p.id === id)!;

/** Pick a piece up. Returns false if it was already in the journal. Tells whoever is listening. */
export function findPiece(id: PieceId): boolean {
  const s = load(); if (s.found.includes(id)) return false;
  save({ ...s, found: [...s.found, id] });
  try { window.dispatchEvent(new CustomEvent<MysteryEventDetail>(MYSTERY_EVENT, { detail: { kind: "found", id } })); } catch { /* no window */ }
  return true;
}
export function markVisited() { const s = load(); if (!s.visited) save({ ...s, visited: true }); }
/** Open the journal from anywhere. */
export function openJournal() { try { window.dispatchEvent(new CustomEvent<MysteryEventDetail>(MYSTERY_EVENT, { detail: { kind: "open" } })); } catch { /* fine */ } }
/** Scripts: start again. */
export function resetMystery() { try { localStorage.removeItem(KEY); } catch { /* fine */ } }

/** The hints the journal can show: the place a found piece's back points to, while that piece is missing. */
export function hints(s: MysteryState = load()): Piece[] {
  const order = PIECES.map((p) => p.id); const out: Piece[] = [];
  for (const id of s.found) { const next = PIECES[(order.indexOf(id) + 1) % PIECES.length]; if (!s.found.includes(next.id) && !out.includes(next)) out.push(next); }
  return out;
}
