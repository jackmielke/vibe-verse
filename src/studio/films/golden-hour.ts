/**
 * Golden Hour: the studio's test film. Vibey and Pip on Colony Beach at
 * sunset, looking out to sea. About forty seconds, two voices, three scenes:
 * an establishing move as they walk in, the conversation in singles, and a
 * crane up and away.
 *
 * Voices: ElevenLabs flow wqkwuRtMXMbqR2tOJus0 (eleven_v4), first take of
 * each line. Line timings are the measured lengths of those takes.
 */
import { dress, g, COLONY } from "@/city/story/vibelife/set";
import { face, mood, P, scene } from "@/city/story/vibelife/kit";
import type { Vec3 } from "@/city/story/script";
import { closeUp, crane, dolly } from "../camera";
import type { Film } from "../film";

/** Where the two of them stand: on the sand past the lamp, clear of the houses. */
const X = 1.6;
const Z = -204;
const V: Vec3 = g(X - 0.7, Z + 0.1);
const PIP: Vec3 = g(X + 0.75, Z - 0.1);
const SEA: Vec3 = g(X, -240, 1);
const MID: Vec3 = g(X, Z);
const up = (p: Vec3, h: number): Vec3 => [p[0], p[1] + h, p[2]];

const set = { lamp: { grow: 1, lit: 1 }, house: { grow: 1 }, buildings: COLONY.buildings };

export const GOLDEN_HOUR: Film = {
  id: "golden-hour",
  show: "vibe-life",
  title: "Golden Hour",
  kicker: "a Vibe Life short",
  stage: g(X, Z + 6, 0.4),
  sky: "sunset",
  music: { src: "synth:home", gain: 0.42 },
  amb: { name: "surf", gain: 0.3 },
  end: ["GOLDEN HOUR"],
  scenes: [
    {
      look: "golden",
      out: 1.0,
      cut: scene(
        {
          id: "gh-open",
          dur: 9,
          player: false,
          shots: [dolly(0, g(X - 1, Z + 15, 7.5), g(X - 1.5, Z + 6.2, 2.0), g(X - 1, Z - 16, 0.5), g(X + 0.4, Z - 12, 0.9), 50)],
          lines: [],
          cues: [
            { at: 0, run: (a) => { a.host.sky("sunset"); mood(a, "vibey", "idle"); mood(a, "pip", "idle"); } },
            { at: 8.2, run: (a) => { face(a, "vibey", SEA); face(a, "pip", SEA); } },
          ],
          tick: (a, t) => dress(a, t, set),
        },
        [P("vibey", 0, g(X - 7.5, Z + 1.5), V, 0.95), P("pip", 0.4, g(X - 6.2, Z + 0.8), PIP, 1.0)],
      ),
    },
    {
      look: "golden",
      out: 1.2,
      // The first take opened on seven frames of the sky still easing to sunset
      // (which is what the recorder's settle now prevents); trimmed rather than refilmed.
      trim: [0.35, 0],
      cut: scene({
        id: "gh-talk",
        dur: 29.5,
        player: false,
        shots: [
          dolly(0, g(X + 0.05, Z - 4.4, 1.15), g(X + 0.05, Z - 3.6, 1.05), up(MID, 0.75), up(MID, 0.75), 42),
          closeUp(4.8, V, g(X + 1.8, Z - 4.5), 2.7, 1.25, 36),
          closeUp(11.1, PIP, g(X - 1.4, Z - 4.5), 2.0, 0.8, 36),
          closeUp(13.8, V, g(X + 1.2, Z - 4.7), 2.5, 1.25, 34, 0.45, -0.2),
          closeUp(20.9, PIP, g(X - 1.0, Z - 4.7), 1.9, 0.8, 34),
          dolly(23.6, g(X + 0.3, Z + 3.9, 1.5), g(X + 0.3, Z + 4.7, 1.7), g(X, Z - 12, 1.4), g(X, Z - 12, 1.6), 46),
        ],
        lines: [
          { at: 0.8, who: "pip", mood: "question", text: "Vibey? What's the best thing you ever built?", dur: 3.4 },
          { at: 5.0, who: "vibey", mood: "calm", text: "Hard to say. The lamp was first. The rocket was the loudest.", dur: 5.65 },
          { at: 11.3, who: "pip", mood: "excited", text: "And the worst?", dur: 2.05 },
          { at: 14.0, who: "vibey", mood: "calm", text: "The penguin vending machine. It vended penguins. Nobody had asked for penguins.", dur: 6.2 },
          { at: 21.1, who: "pip", mood: "excited", text: "Can we build another one?", dur: 1.8 },
          { at: 23.8, who: "vibey", mood: "calm", text: "Absolutely not. ...Tomorrow.", dur: 3.5 },
        ],
        cues: [
          { at: 0, run: (a) => { a.host.sky("sunset"); a.put("vibey", V, SEA, "idle"); a.put("pip", PIP, SEA, "idle"); } },
          { at: 0.8, run: (a) => { face(a, "pip", V); mood(a, "pip", "talk"); } },
          { at: 4.4, run: (a) => { mood(a, "pip", "idle"); } },
          { at: 5.0, run: (a) => { face(a, "vibey", PIP); mood(a, "vibey", "talk"); } },
          { at: 10.7, run: (a) => { mood(a, "vibey", "idle"); face(a, "vibey", SEA); } },
          { at: 11.3, run: (a) => { mood(a, "pip", "talk"); } },
          { at: 13.4, run: (a) => { mood(a, "pip", "idle"); } },
          { at: 14.0, run: (a) => { mood(a, "vibey", "talk"); } },
          { at: 20.3, run: (a) => { mood(a, "vibey", "idle"); } },
          { at: 21.1, run: (a) => { mood(a, "pip", "jump"); } },
          { at: 23.0, run: (a) => { mood(a, "pip", "idle"); face(a, "pip", SEA); } },
          { at: 23.8, run: (a) => { mood(a, "vibey", "no"); } },
          { at: 25.5, run: (a) => { mood(a, "vibey", "idle"); face(a, "vibey", SEA); } },
        ],
        tick: (a, t) => dress(a, t, set),
      }),
    },
    {
      look: "golden",
      // Same story as gh-talk: the first second is the world still arriving.
      trim: [1.05, 0],
      cut: scene({
        id: "gh-close",
        dur: 9,
        player: false,
        shots: [crane(0, g(X + 0.2, Z + 4.7, 1.7), g(X, Z - 12, 1.4), 9, [0, 0, 9], 46, 3)],
        lines: [],
        cues: [{ at: 0, run: (a) => { a.host.sky("sunset"); a.put("vibey", V, SEA, "idle"); a.put("pip", PIP, SEA, "idle"); } }],
        tick: (a, t) => dress(a, t, set),
      }),
    },
  ],
};
