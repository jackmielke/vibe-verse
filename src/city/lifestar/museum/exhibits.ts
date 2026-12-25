/**
 * The Hall of Firsts, up close: one exhibit card for each plinth in
 * `FIRSTS` (layout.ts). Real history, kept to what is well documented, with
 * the words of the people who did it wherever we may print them.
 *
 * Rights, because this is on a public site:
 * - Quotes from 1843 (Ada Lovelace) are long out of copyright.
 * - Quotes from 1950 and later are one or two sentences, cited, as any
 *   museum label does.
 * - ELIZA runs the real 1966 program and the DOCTOR script found in
 *   Weizenbaum's MIT archive, both CC0 (see eliza1966.js).
 * - Every artifact is drawn or run in the page. No photographs and no
 *   recordings are copied in, because none that we checked was clear to use.
 *   That is said on each card that might be expected to have one.
 */

export type Artifact = "noteg" | "imitation" | "proposal" | "perceptron" | "eliza" | "layers" | "chess" | "none";

export interface Exhibit {
  id: string;
  /** Who, where, one line. */
  who: string;
  /** The story, a few short paragraphs. */
  story: string[];
  quote?: { text: string; source: string };
  artifact: Artifact;
  /** What the artifact is, under its title. */
  caption?: string;
  /** A line about what is (and is not) original here. */
  note?: string;
}

export const EXHIBITS: Record<string, Exhibit> = {
  ada: {
    id: "ada",
    who: "Ada Lovelace, London",
    story: [
      "Charles Babbage designed the Analytical Engine, a steam age machine of brass gears that could follow a list of instructions. It was never finished.",
      "In 1843 Ada Lovelace translated an Italian article about it and added her own notes, three times longer than the article. In Note G she laid out, step by step, how the Engine could work out the Bernoulli numbers.",
      "She also saw further than anyone: the Engine could work on anything that could be written as symbols, not just numbers. Music, for example.",
    ],
    quote: {
      text: "The Analytical Engine weaves algebraical patterns just as the Jacquard-loom weaves flowers and leaves.",
      source: "Ada Lovelace, Note A, Scientific Memoirs, 1843",
    },
    artifact: "noteg",
    caption: "Run Note G: the numbers her program was written to find",
    note: "Ada died in 1852, before anybody could record a voice. Any voice you hear for her anywhere is somebody reading.",
  },
  turing: {
    id: "turing",
    who: "Alan Turing, Manchester",
    story: [
      "Turing had already imagined the universal computer in 1936, and helped break codes in the war. In 1950 he asked the big question out loud.",
      "Rather than argue about what thinking means, he proposed a game. A judge types to two hidden players, one a person and one a machine. If the judge cannot tell which is which, does it matter?",
      "He guessed that by about the year 2000 a machine would fool an average judge for five minutes about three times in ten.",
    ],
    quote: { text: "I propose to consider the question, 'Can machines think?'", source: "A. M. Turing, Computing Machinery and Intelligence, Mind, 1950" },
    artifact: "imitation",
    caption: "Play the imitation game. One answer is a person, one is ELIZA (1966).",
    note: "No recording of Turing's voice is known to survive.",
  },
  dartmouth: {
    id: "dartmouth",
    who: "Dartmouth College, Hanover, New Hampshire",
    story: [
      "In August 1955 John McCarthy, Marvin Minsky, Nathaniel Rochester and Claude Shannon wrote a short proposal asking for money for a summer workshop. It is where the words artificial intelligence first appear.",
      "The workshop ran in the summer of 1956. People came and went for a few weeks at a time. Nothing was solved, but almost everyone who would lead the field for the next twenty years had met.",
    ],
    quote: {
      text: "The study is to proceed on the basis of the conjecture that every aspect of learning or any other feature of intelligence can in principle be so precisely described that a machine can be made to simulate it.",
      source: "McCarthy, Minsky, Rochester and Shannon, A Proposal for the Dartmouth Summer Research Project on Artificial Intelligence, 1955",
    },
    artifact: "proposal",
    caption: "The seven problems the proposal listed",
  },
  perceptron: {
    id: "perceptron",
    who: "Frank Rosenblatt, Cornell Aeronautical Laboratory",
    story: [
      "Rosenblatt's perceptron was a machine that was not told the rule. It was shown examples, guessed, and nudged its own weights a little every time it was wrong.",
      "In a 1958 demonstration it learned to tell cards marked on the left from cards marked on the right. Later the Mark I Perceptron saw through a grid of 400 light sensors, with motors turning its knobs as it learned.",
      "In 1969 a book by Minsky and Papert showed what a single layer could never learn, and interest faded for years. The fix was more layers. See 1986.",
    ],
    artifact: "perceptron",
    caption: "Teach a perceptron left from right, the way Rosenblatt's did",
  },
  eliza: {
    id: "eliza",
    who: "Joseph Weizenbaum, MIT",
    story: [
      "ELIZA looked for key words in what you typed and turned your own sentence back into a question. Its most famous script, DOCTOR, played a therapist who mostly asks you to go on.",
      "People knew it was a program and confided in it anyway. Weizenbaum's own secretary asked him to leave the room so she could talk to it in private. It troubled him for the rest of his life.",
    ],
    quote: { text: "HOW DO YOU DO. I AM THE DOCTOR. PLEASE SIT DOWN AT THE TYPEWRITER AND TELL ME YOUR PROBLEM.", source: "ELIZA, DOCTOR script, printed 6 March 1965" },
    artifact: "eliza",
    caption: "The real ELIZA. Type to it.",
    note: "This is the 1966 program (recreated line for line by Anthony Hay) running the DOCTOR script printed after ELIZA's code in Weizenbaum's MIT archive. Both are public domain (CC0), the script by gift of his estate. No AI model is involved.",
  },
  backprop: {
    id: "backprop",
    who: "David Rumelhart, Geoffrey Hinton and Ronald Williams",
    story: [
      "A network with hidden layers can learn far more than one perceptron, but which hidden weight was to blame for a wrong answer?",
      "Backpropagation answers it with the chain rule from school calculus: send the error backward, layer by layer, and give each weight its share. The idea had been found more than once before; their 1986 paper in Nature showed it teaching networks useful inner ideas, and everybody started using it.",
    ],
    artifact: "layers",
    caption: "Two layers learn XOR, the thing one layer never could",
  },
  deepblue: {
    id: "deepblue",
    who: "IBM's Deep Blue against Garry Kasparov, New York",
    story: [
      "Kasparov beat Deep Blue in 1996. In the May 1997 rematch a faster Deep Blue, searching some 200 million positions a second, won 3.5 to 2.5.",
      "The last game was over in 19 moves. Deep Blue gave up a knight on move 8 to break open Kasparov's king, and Kasparov resigned. Deep Blue did not know it had won anything.",
    ],
    artifact: "chess",
    caption: "Game 6, 11 May 1997. Deep Blue has white. Step through it.",
  },
  alexnet: {
    id: "alexnet",
    who: "Alex Krizhevsky, Ilya Sutskever and Geoffrey Hinton, Toronto",
    story: [
      "ImageNet was a contest to name what is in a photo, out of a thousand kinds of thing. In 2012 a deep network trained on two gaming graphics cards got the right answer in its top five guesses for 85 percent of photos. The next best entry managed about 74.",
      "Within two years nearly every entry was a deep network, and the graphics card became the engine of AI.",
    ],
    artifact: "none",
  },
  alphago: {
    id: "alphago",
    who: "DeepMind's AlphaGo against Lee Sedol, Seoul",
    story: [
      "Go has more possible games than there are atoms in the universe, so nobody expected a computer to beat a top player for another decade.",
      "In March 2016 AlphaGo won four games of five. Its move 37 in game 2 shocked the professionals watching. In game 4 Lee answered with his own once-in-a-lifetime move, 78, and won.",
    ],
    artifact: "none",
  },
  attention: {
    id: "attention",
    who: "Eight researchers at Google",
    story: [
      "Language models used to read one word at a time, in order. The 2017 paper Attention Is All You Need let every word look at every other word at once, and decide which ones matter.",
      "That design, the transformer, trains fast on many chips side by side. It is the T in GPT and is inside almost every chatbot since.",
    ],
    artifact: "none",
  },
  chat: {
    id: "chat",
    who: "OpenAI, San Francisco",
    story: [
      "ChatGPT opened to everybody on 30 November 2022. About a million people tried it in five days.",
      "For the first time most people had a conversation with a machine that answered in full, fluent sentences about almost anything. Fifty six years after ELIZA, the question Weizenbaum worried about came back for everyone at once.",
    ],
    artifact: "none",
  },
  next: {
    id: "next",
    who: "You, here",
    story: [
      "Every first in this hall was an idea somebody had before anyone else, and was usually told would not work.",
      "The next one is not written yet. Through the Cradle, past the Playroom, there is a room for it: the Unknown. Leave your idea there as a star.",
    ],
    artifact: "none",
  },
};

// ---- Ada's Note G: the Bernoulli numbers, as exact fractions -------------------------------

export type Frac = [bigint, bigint];
const gcd = (a: bigint, b: bigint): bigint => (b === 0n ? (a < 0n ? -a : a) : gcd(b, a % b));
const norm = ([n, d]: Frac): Frac => {
  if (d < 0n) (n = -n), (d = -d);
  const g = gcd(n, d) || 1n;
  return [n / g, d / g];
};
const add = (a: Frac, b: Frac): Frac => norm([a[0] * b[1] + b[0] * a[1], a[1] * b[1]]);
const mul = (a: Frac, b: Frac): Frac => norm([a[0] * b[0], a[1] * b[1]]);

/** Modern B0..Bn (B1 = -1/2). Ada's B7 is the modern B8, which Note G works out: -1/30. */
export function bernoulli(n: number): Frac[] {
  const B: Frac[] = [[1n, 1n]];
  const C = (m: number, k: number) => {
    let r = 1n;
    for (let i = 0; i < k; i++) r = (r * BigInt(m - i)) / BigInt(i + 1);
    return r;
  };
  for (let m = 1; m <= n; m++) {
    let s: Frac = [0n, 1n];
    for (let k = 0; k < m; k++) s = add(s, mul([C(m + 1, k), 1n], B[k]));
    B.push(norm(mul(s, [-1n, BigInt(m + 1)])));
  }
  return B;
}
export const fracText = ([n, d]: Frac) => (d === 1n ? `${n}` : `${n}/${d}`);

// ---- Rosenblatt's cards ------------------------------------------------------------------

export const CARD = 5;
/** A 5 by 5 card with a mark somewhere in its left or right two columns. */
export function makeCard(rand: () => number): { px: number[]; right: boolean } {
  const right = rand() < 0.5;
  const px = new Array(CARD * CARD).fill(0);
  const col = right ? CARD - 1 - Math.floor(rand() * 2) : Math.floor(rand() * 2);
  const row = Math.floor(rand() * (CARD - 1));
  const tall = rand() < 0.5;
  px[row * CARD + col] = 1;
  px[(row + 1) * CARD + col] = 1;
  if (tall && row + 2 < CARD) px[(row + 2) * CARD + col] = 1;
  return { px, right };
}
/** One look at a card: the guess, and the weights after learning from it (bias last). */
export function perceive(w: number[], px: number[], right: boolean, rate = 1): { guess: boolean; w: number[] } {
  let s = w[px.length];
  for (let i = 0; i < px.length; i++) s += w[i] * px[i];
  const guess = s > 0;
  if (guess === right) return { guess, w };
  const t = right ? 1 : -1;
  return { guess, w: w.map((v, i) => v + rate * t * (i < px.length ? px[i] : 1)) };
}

// ---- XOR in two layers -------------------------------------------------------------------

export const XOR: Array<[number, number, number]> = [[0, 0, 0], [0, 1, 1], [1, 0, 1], [1, 1, 0]];
export interface Net {
  w1: number[][];
  b1: number[];
  w2: number[];
  b2: number;
}
const sig = (x: number) => 1 / (1 + Math.exp(-x));
export function newNet(rand: () => number, hidden = 3): Net {
  const r = () => rand() * 2 - 1;
  return { w1: Array.from({ length: hidden }, () => [r(), r()]), b1: Array.from({ length: hidden }, r), w2: Array.from({ length: hidden }, r), b2: r() };
}
export function forward(n: Net, a: number, b: number): { h: number[]; y: number } {
  const h = n.w1.map((w, j) => sig(w[0] * a + w[1] * b + n.b1[j]));
  return { h, y: sig(h.reduce((s, v, j) => s + v * n.w2[j], n.b2)) };
}
/** One pass of backpropagation over all four cases. Returns the new net and the mean squared error. */
export function trainXor(n: Net, rate = 2): { net: Net; err: number } {
  const net: Net = { w1: n.w1.map((r) => [...r]), b1: [...n.b1], w2: [...n.w2], b2: n.b2 };
  let err = 0;
  for (const [a, b, t] of XOR) {
    const { h, y } = forward(net, a, b);
    const dy = (y - t) * y * (1 - y);
    err += (y - t) * (y - t);
    for (let j = 0; j < h.length; j++) {
      const dh = dy * net.w2[j] * h[j] * (1 - h[j]);
      net.w2[j] -= rate * dy * h[j];
      net.w1[j][0] -= rate * dh * a;
      net.w1[j][1] -= rate * dh * b;
      net.b1[j] -= rate * dh;
    }
    net.b2 -= rate * dy;
  }
  return { net, err: err / XOR.length };
}

// ---- Deep Blue against Kasparov, game 6, 11 May 1997 ----------------------------------------

/** Each move as written, and as from-to squares (castling moves the rook too). */
export const GAME6: Array<{ san: string; from: string; to: string; also?: [string, string] }> = [
  { san: "e4", from: "e2", to: "e4" }, { san: "c6", from: "c7", to: "c6" },
  { san: "d4", from: "d2", to: "d4" }, { san: "d5", from: "d7", to: "d5" },
  { san: "Nc3", from: "b1", to: "c3" }, { san: "dxe4", from: "d5", to: "e4" },
  { san: "Nxe4", from: "c3", to: "e4" }, { san: "Nd7", from: "b8", to: "d7" },
  { san: "Ng5", from: "e4", to: "g5" }, { san: "Ngf6", from: "g8", to: "f6" },
  { san: "Bd3", from: "f1", to: "d3" }, { san: "e6", from: "e7", to: "e6" },
  { san: "N1f3", from: "g1", to: "f3" }, { san: "h6", from: "h7", to: "h6" },
  { san: "Nxe6", from: "g5", to: "e6" }, { san: "Qe7", from: "d8", to: "e7" },
  { san: "O-O", from: "e1", to: "g1", also: ["h1", "f1"] }, { san: "fxe6", from: "f7", to: "e6" },
  { san: "Bg6+", from: "d3", to: "g6" }, { san: "Kd8", from: "e8", to: "d8" },
  { san: "Bf4", from: "c1", to: "f4" }, { san: "b5", from: "b7", to: "b5" },
  { san: "a4", from: "a2", to: "a4" }, { san: "Bb7", from: "c8", to: "b7" },
  { san: "Re1", from: "f1", to: "e1" }, { san: "Nd5", from: "f6", to: "d5" },
  { san: "Bg3", from: "f4", to: "g3" }, { san: "Kc8", from: "d8", to: "c8" },
  { san: "axb5", from: "a4", to: "b5" }, { san: "cxb5", from: "c6", to: "b5" },
  { san: "Qd3", from: "d1", to: "d3" }, { san: "Bc6", from: "b7", to: "c6" },
  { san: "Bf5", from: "g6", to: "f5" }, { san: "exf5", from: "e6", to: "f5" },
  { san: "Rxe7", from: "e1", to: "e7" }, { san: "Bxe7", from: "f8", to: "e7" },
  { san: "c4", from: "c2", to: "c4" },
];
/** Notes on the moves people still talk about, by ply (0 is white's first move). */
export const GAME6_NOTES: Record<number, string> = {
  14: "8. Nxe6! Deep Blue gives up a knight for two pawns and a king that can no longer castle.",
  18: "10. Bg6+ The black king has to walk.",
  32: "17. Bf5 Another piece offered. Taking it opens the e-file.",
  34: "18. Rxe7 The rook takes the queen.",
  36: "19. c4 Kasparov resigns. The match is Deep Blue's, 3.5 to 2.5.",
};
const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";
/** The board after `ply` moves, as 64 characters from a8 to h1 ("." for empty). */
export function boardAfter(ply: number): string[] {
  const sq: string[] = [];
  for (const row of START.split("/")) for (const c of row) c >= "1" && c <= "8" ? sq.push(...".".repeat(+c)) : sq.push(c);
  const at = (s: string) => (8 - +s[1]) * 8 + (s.charCodeAt(0) - 97);
  for (let i = 0; i < Math.min(ply, GAME6.length); i++) {
    const m = GAME6[i];
    sq[at(m.to)] = sq[at(m.from)];
    sq[at(m.from)] = ".";
    if (m.also) {
      sq[at(m.also[1])] = sq[at(m.also[0])];
      sq[at(m.also[0])] = ".";
    }
  }
  return sq;
}

// ---- The imitation game ------------------------------------------------------------------

/** Questions for the judge, and what a person wrote back. ELIZA answers live. */
export const IMITATION: Array<{ q: string; person: string }> = [
  { q: "What did you have for breakfast?", person: "Toast, and too much coffee. Why, do I look tired?" },
  { q: "I am worried about my exam tomorrow.", person: "Oh no. Which subject? You'll do better than you think." },
  { q: "Write me a line about the sea.", person: "It keeps coming back, like it forgot to say something." },
  { q: "My mother says I never listen.", person: "Ha, mine too. Do you, though?" },
];

// ---- Dartmouth: the topics in the 1955 proposal -------------------------------------------

export const PROPOSAL_TOPICS = [
  "Automatic computers",
  "How can a computer be programmed to use a language",
  "Neuron nets",
  "Theory of the size of a calculation",
  "Self-improvement",
  "Abstractions",
  "Randomness and creativity",
];
