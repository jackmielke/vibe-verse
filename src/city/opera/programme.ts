/**
 * What the Vibe Opera House's orchestra plays, and when.
 *
 * Everything here is public domain (Beethoven, Pachelbel, Mozart, Bizet,
 * Brahms, Pierpont and a sixteenth-century carol), written out by hand as melody, bass and chords so
 * the orchestra in `music.ts` can synthesise it: nothing to download.
 *
 * The programme runs on the wall clock, back to back with a round of applause
 * between pieces, so everybody in the hall hears the same bar. `operaAt` is a
 * pure function of the time; the music, the conductor's baton and the HUD all
 * read it.
 */

export type Voice = "lead" | "bass" | "arp";

export interface NoteEvent {
  /** Start, in beats from the top of the piece. */
  at: number;
  /** Length, in beats. */
  len: number;
  midi: number;
  voice: Voice;
}

export interface ChordEvent {
  at: number;
  len: number;
  /** MIDI notes for the string section, around middle C. */
  notes: number[];
}

export interface Piece {
  key: string;
  title: string;
  composer: string;
  bpm: number;
  beats: number;
  notes: NoteEvent[];
  chords: ChordEvent[];
  /** An aria: the lead line is sung, and the soprano walks on. */
  singer?: boolean;
  /** Sleigh bells on every beat. */
  bells?: boolean;
}

const NAMES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "F#4" -> 66. */
export function midiOf(name: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`bad note ${name}`);
  const acc = m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0;
  return 12 * (Number(m[3]) + 1) + NAMES[m[1]] + acc;
}

/** "F#4:1 G4:.5 r:.5" -> notes, from `start`. Returns the beat after the last. */
function line(out: NoteEvent[], voice: Voice, src: string, start = 0, shift = 0): number {
  let t = start;
  for (const tok of src.trim().split(/\s+/)) {
    const [n, l] = tok.split(":");
    const len = Number(l);
    if (n !== "r") out.push({ at: t, len, midi: midiOf(n) + shift, voice });
    t += len;
  }
  return t;
}

const TRIADS: Record<string, number[]> = {
  "": [0, 4, 7],
  m: [0, 3, 7],
  "7": [0, 4, 7, 10],
};

/** "D:4 A:4 Bm:2" -> chords (strings) and a bass note on each. */
function changes(chords: ChordEvent[], notes: NoteEvent[], src: string, start = 0, bassOctave = 3, withBass = true): number {
  let t = start;
  for (const tok of src.trim().split(/\s+/)) {
    const [c, l] = tok.split(":");
    const len = Number(l);
    const m = /^([A-G][#b]?)(m|7)?$/.exec(c);
    if (!m) throw new Error(`bad chord ${c}`);
    const root = midiOf(`${m[1]}${bassOctave}`);
    const shape = TRIADS[m[2] ?? ""];
    // Voice the strings in the octave above middle C's neighbourhood.
    const triad = shape.map((iv) => {
      let n = root + 12 + iv;
      while (n < 55) n += 12;
      while (n > 70) n -= 12;
      return n;
    });
    chords.push({ at: t, len, notes: triad });
    if (withBass) notes.push({ at: t, len, midi: root < 43 ? root + 12 : root, voice: "bass" });
    t += len;
  }
  return t;
}

/** Beethoven, Symphony No. 9, "Ode to Joy" theme, in D. Twice through. */
function odeToJoy(): Piece {
  const notes: NoteEvent[] = [];
  const chords: ChordEvent[] = [];
  const A = "F#5:1 F#5:1 G5:1 A5:1 A5:1 G5:1 F#5:1 E5:1 D5:1 D5:1 E5:1 F#5:1";
  const end1 = "F#5:1.5 E5:.5 E5:2";
  const end2 = "E5:1.5 D5:.5 D5:2";
  const B = "E5:1 E5:1 F#5:1 D5:1 E5:1 F#5:.5 G5:.5 F#5:1 D5:1 E5:1 F#5:.5 G5:.5 F#5:1 E5:1 D5:1 E5:1 A4:2";
  const melody = `${A} ${end1} ${A} ${end2} ${B} ${A} ${end2}`;
  const harmony = "D:4 A:4 D:4 A:4 D:4 A:4 D:4 A:2 D:2 A:4 D:4 A:4 A:4 D:4 A:4 D:4 A:2 D:2";
  let t = 0;
  for (let rep = 0; rep < 2; rep++) {
    line(notes, "lead", melody, t);
    t = changes(chords, notes, harmony, t);
  }
  return { key: "ode", title: "Ode to Joy", composer: "Beethoven", bpm: 104, beats: t, notes, chords };
}

/** Pachelbel, Canon in D: the ground bass four times, a new line over each. */
function canon(): Piece {
  const notes: NoteEvent[] = [];
  const chords: ChordEvent[] = [];
  const ground = "D:2 A:2 Bm:2 F#m:2 G:2 D:2 G:2 A:2";
  const lines = [
    "F#5:2 E5:2 D5:2 C#5:2 B4:2 A4:2 B4:2 C#5:2",
    "D5:2 C#5:2 B4:2 A4:2 G4:2 F#4:2 G4:2 E4:2",
    "D5:1 F#5:1 A5:1 G5:1 F#5:1 D5:1 F#5:1 E5:1 D5:1 B4:1 D5:1 A5:1 G5:1 B5:1 A5:1 G5:1",
    "F#6:2 E6:2 D6:2 C#6:2 B5:2 A5:2 B5:2 C#6:2",
  ];
  // The broken-chord eighths under it, the thing everybody hums.
  const arp = "D4 F#4 A4 F#4 A3 C#4 E4 C#4 B3 D4 F#4 D4 F#3 A3 C#4 A3 G3 B3 D4 B3 D4 F#4 A4 F#4 G3 B3 D4 B3 A3 C#4 E4 C#4";
  let t = 0;
  for (const l of lines) {
    line(notes, "lead", l, t);
    line(notes, "arp", arp.split(" ").map((n) => `${n}:.5`).join(" "), t, 12);
    t = changes(chords, notes, ground, t, 2);
  }
  return { key: "canon", title: "Canon in D", composer: "Pachelbel", bpm: 72, beats: t, notes, chords };
}

/** Mozart, Eine kleine Nachtmusik, the opening, three times round. */
function nachtmusik(): Piece {
  const notes: NoteEvent[] = [];
  const chords: ChordEvent[] = [];
  const phrase =
    "G5:1 r:.5 D5:.5 G5:1 r:.5 D5:.5 G5:.5 D5:.5 G5:.5 B5:.5 D6:1 r:1 " +
    "C6:1 r:.5 A5:.5 C6:1 r:.5 A5:.5 C6:.5 A5:.5 F#5:.5 A5:.5 D5:1 r:1 " +
    "G5:1 r:.5 D5:.5 G5:1 r:.5 D5:.5 G5:.5 D5:.5 G5:.5 B5:.5 D6:1 r:1 " +
    "C6:.5 A5:.5 F#5:.5 A5:.5 D5:.5 F#5:.5 A5:.5 C6:.5 B5:1 G5:1 G5:1 r:1";
  const harmony = "G:4 G:4 D7:4 D7:4 G:4 G:4 D7:4 G:4";
  let t = 0;
  for (let rep = 0; rep < 3; rep++) {
    line(notes, "lead", phrase, t);
    t = changes(chords, notes, harmony, t);
  }
  return { key: "nachtmusik", title: "Eine kleine Nachtmusik", composer: "Mozart", bpm: 132, beats: t, notes, chords };
}

/** Deck the Halls, the old Welsh carol, for December. Twice through. */
function deckTheHalls(): Piece {
  const notes: NoteEvent[] = [];
  const chords: ChordEvent[] = [];
  const a = "G5:1.5 F5:.5 E5:1 D5:1 C5:1 D5:1 E5:1 C5:1 D5:.5 E5:.5 F5:.5 D5:.5 E5:1.5 D5:.5 C5:1 B4:1 C5:2";
  const b = "D5:1.5 E5:.5 F5:1 D5:1 E5:1.5 F5:.5 G5:1 D5:1 E5:.5 F#5:.5 G5:1 A5:.5 B5:.5 C6:1 B5:1 A5:1 G5:2";
  const c = "G5:1.5 F5:.5 E5:1 D5:1 C5:1 D5:1 E5:1 C5:1 A5:.5 A5:.5 A5:.5 A5:.5 G5:1.5 F5:.5 E5:1 D5:1 C5:2";
  const melody = `${a} ${a} ${b} ${c}`;
  const harmony = "C:4 C:4 F:2 C:2 G:2 C:2 C:4 C:4 F:2 C:2 G:2 C:2 G:4 C:2 G:2 G:2 D:2 G:4 C:4 C:4 F:2 C:2 G:2 C:2";
  let t = 0;
  for (let rep = 0; rep < 2; rep++) {
    line(notes, "lead", melody, t);
    t = changes(chords, notes, harmony, t);
  }
  return { key: "deck", title: "Deck the Halls", composer: "Traditional", bpm: 120, beats: t, notes, chords };
}

/** Bizet, Carmen, the Habanera: a chromatic slide over a dancing bass. Sung. */
function habanera(): Piece {
  const notes: NoteEvent[] = [];
  const chords: ChordEvent[] = [];
  const a = "D5:.75 C#5:.25 C5:.5 C5:.5 B4:.75 Bb4:.25 A4:.5 A4:.5 G4:.5 F4:.5 E4:.5 F4:.5 G4:.5 F4:.5 E4:1";
  const b = "D5:.75 C#5:.25 C5:.5 C5:.5 B4:.75 Bb4:.25 A4:.5 A4:.5 G4:.5 F4:.5 E4:.5 G4:.5 F4:.5 E4:.5 D4:1";
  // The habanera rhythm itself, on D, all the way through.
  const ostinato = "D3:.75 A3:.25 F3:.5 A3:.5";
  let t = 0;
  for (let rep = 0; rep < 2; rep++) {
    line(notes, "lead", `${a} ${b} ${a} ${b}`, t);
    line(notes, "bass", Array(16).fill(ostinato).join(" "), t);
    t = changes(chords, notes, "Dm:4 A7:4 Dm:4 A7:2 Dm:2 Dm:4 A7:4 Dm:4 A7:2 Dm:2", t, 3, false);
  }
  return { key: "habanera", title: "Habanera, from Carmen", composer: "Bizet", bpm: 72, beats: t, notes, chords, singer: true };
}

/** Beethoven, Für Elise, the famous opening, four times round. */
function furElise(): Piece {
  const notes: NoteEvent[] = [];
  const chords: ChordEvent[] = [];
  // Beats are eighth notes here: three to a bar, after a one-beat pickup.
  const right =
    "E5:.5 D#5:.5 E5:.5 D#5:.5 E5:.5 B4:.5 D5:.5 C5:.5 A4:1 r:.5 C4:.5 E4:.5 A4:.5 " +
    "B4:1 r:.5 E4:.5 G#4:.5 B4:.5 C5:1 r:.5 E4:.5 E5:.5 D#5:.5 E5:.5 D#5:.5 E5:.5 B4:.5 D5:.5 C5:.5 " +
    "A4:1 r:.5 C4:.5 E4:.5 A4:.5 B4:1 r:.5 E4:.5 C5:.5 B4:.5 A4:2";
  const left =
    "A2:.5 E3:.5 A3:.5 r:1.5 E2:.5 E3:.5 G#3:.5 r:1.5 A2:.5 E3:.5 A3:.5 r:1.5 r:3 " +
    "A2:.5 E3:.5 A3:.5 r:1.5 E2:.5 E3:.5 G#3:.5 r:1.5 A2:.5 E3:.5 A3:.5";
  let t = 0;
  for (let rep = 0; rep < 4; rep++) {
    line(notes, "lead", right, t);
    line(notes, "arp", left, t + 4, 12);
    t = changes(chords, notes, "Am:4 Am:3 E:3 Am:3 Am:3 Am:3 E:3 Am:2", t, 2);
  }
  return { key: "elise", title: "Für Elise", composer: "Beethoven", bpm: 140, beats: t, notes, chords };
}

/** Brahms, Wiegenlied, the lullaby everybody knows. Sung, in F. */
function lullaby(): Piece {
  const notes: NoteEvent[] = [];
  const chords: ChordEvent[] = [];
  // Written in C and sung a fourth up.
  const melody =
    "E4:.5 E4:.5 G4:2 E4:.5 E4:.5 G4:2 E4:.5 G4:.5 C5:1 B4:1.5 A4:.5 A4:1 G4:1 D4:.5 E4:.5 " +
    "F4:1 D4:1 D4:.5 E4:.5 F4:2 D4:.5 F4:.5 B4:.5 A4:.5 G4:1 B4:1 C5:2";
  let t = 0;
  for (let rep = 0; rep < 3; rep++) {
    line(notes, "lead", melody, t, 5);
    t = changes(chords, notes, "F:1 F:3 F:3 F:3 C7:3 C7:3 C7:3 C7:3 F:2", t, 2);
  }
  return { key: "lullaby", title: "Lullaby", composer: "Brahms", bpm: 76, beats: t, notes, chords, singer: true };
}

/** Jingle Bells (Pierpont, 1857), for December, with sleigh bells. */
function jingleBells(): Piece {
  const notes: NoteEvent[] = [];
  const chords: ChordEvent[] = [];
  const first = "E4:1 E4:1 E4:2 E4:1 E4:1 E4:2 E4:1 G4:1 C4:1.5 D4:.5 E4:4";
  const tail1 = "F4:1 F4:1 F4:1.5 F4:.5 F4:1 E4:1 E4:1 E4:.5 E4:.5 E4:1 D4:1 D4:1 E4:1 D4:2 G4:2";
  const tail2 = "F4:1 F4:1 F4:1.5 F4:.5 F4:1 E4:1 E4:1 E4:.5 E4:.5 G4:1 G4:1 F4:1 D4:1 C4:4";
  const melody = `${first} ${tail1} ${first} ${tail2}`;
  // In G: everything up a fifth.
  const harmony = "G:4 G:4 G:4 G:4 C:4 G:4 A7:4 D:4 G:4 G:4 G:4 G:4 C:4 G:4 D7:4 G:4";
  let t = 0;
  for (let rep = 0; rep < 2; rep++) {
    line(notes, "lead", melody, t, 7 + 12);
    t = changes(chords, notes, harmony, t, 2);
  }
  return { key: "jingle", title: "Jingle Bells", composer: "Pierpont", bpm: 150, beats: t, notes, chords, bells: true };
}

export const PIECES: Piece[] = [odeToJoy(), habanera(), canon(), lullaby(), nachtmusik(), furElise()];
export const CHRISTMAS_PIECES: Piece[] = [deckTheHalls(), odeToJoy(), habanera(), jingleBells(), canon(), lullaby(), nachtmusik(), furElise()];

/** Seconds of applause between pieces. */
export const APPLAUSE = 8;

export const pieceSeconds = (p: Piece) => (p.beats * 60) / p.bpm;

export interface OperaState {
  piece: Piece;
  /** Seconds since the top of the piece; negative during the applause before it. */
  at: number;
  /** Beats since the top of the piece (0 during applause). */
  beat: number;
  applause: boolean;
  /** Wall-clock second the current piece starts (or started). */
  startsAt: number;
  next: Piece;
}

/** Where the programme is at wall-clock second `now`. */
export function operaAt(now: number, christmas = false): OperaState {
  const list = christmas ? CHRISTMAS_PIECES : PIECES;
  const slots = list.map((p) => APPLAUSE + pieceSeconds(p));
  const cycle = slots.reduce((a, b) => a + b, 0);
  let t = ((now % cycle) + cycle) % cycle;
  let i = 0;
  while (t >= slots[i]) {
    t -= slots[i];
    i++;
  }
  const piece = list[i];
  const at = t - APPLAUSE;
  return {
    piece,
    at,
    beat: at > 0 ? (at * piece.bpm) / 60 : 0,
    applause: at < 0,
    startsAt: now - at,
    next: list[(i + 1) % list.length],
  };
}
