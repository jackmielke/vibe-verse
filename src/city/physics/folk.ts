/**
 * The two living exhibits of the Vibe Science Center: Albert Einstein and
 * Richard Feynman, life-size figures you can talk to.
 *
 * The bodies are image-to-3D models (Meshy, through Higgsfield) made from
 * public-domain photographs, rigged with an idle clip; see
 * `src/assets/glb/CREDITS.md`. Each is an ElevenLabs voice agent (press Talk
 * out loud) and also answers typed words through folk-chat, where their
 * museum-exhibit personas live (`supabase/functions/folk-chat/people.ts`).
 * Their voices are library voices in the right register, not clones.
 *
 * They stand on the two daises inside the gate (`EINSTEIN_AT`, `FEYNMAN_AT`
 * in ./index.ts draws the daises) and face the way in.
 */
import type { FolkDef } from "@/city/folk/cast";
import einsteinGlb from "@/assets/glb/science/einstein.glb";
import feynmanGlb from "@/assets/glb/science/feynman.glb";

export const EINSTEIN_AT: [number, number] = [124.5, 75.6];
export const FEYNMAN_AT: [number, number] = [124.5, 84.4];
const EAST = Math.PI / 2;

export const SCIENCE_FOLK: FolkDef[] = [
  {
    id: "einstein",
    name: "Albert Einstein",
    char: "",
    body: "model",
    model: { url: einsteinGlb, height: 1.72 },
    face: EAST,
    tagY: 2.15,
    role: "Science Center exhibit. Talk out loud! 🎙️",
    y: 0.3,
    speed: 0.4,
    voice: { agentId: "agent_5801m8z9yak9fex8hnbkvshg0ys5" },
    typedChat: true,
    lines: [
      "Ah, a visitor. Imagine you could ride on a beam of light. What would you see? I wondered that when I was sixteen.",
      "Press Talk out loud and ask me anything. Time, light, gravity, my violin. I do not bite.",
      "Over there is the gravity well. The marbles are not pulled by a rope, they roll along curved space. That was my big idea in 1915.",
      "The light clock by the wall shows why a moving clock ticks slower. Go and watch it, then come back and tell me why.",
    ],
    routine: [
      { to: EINSTEIN_AT, wait: 38, emote: "💡" },
      { to: EINSTEIN_AT, wait: 30, emote: "🎻" },
      { to: EINSTEIN_AT, wait: 34, emote: "⏳" },
    ],
  },
  {
    id: "feynman",
    name: "Richard Feynman",
    char: "",
    body: "model",
    model: { url: feynmanGlb, height: 1.78 },
    face: EAST,
    tagY: 2.2,
    role: "Science Center exhibit. Talk out loud! 🎙️",
    y: 0.3,
    speed: 0.4,
    voice: { agentId: "agent_3501m8z9ybq0fvj8k4eaqbesrdb5" },
    typedChat: true,
    lines: [
      "Hey! Feynman. Pick anything you are curious about and we will figure out how it works. Press Talk out loud.",
      "Those are my bongos. Go on, give them a whack. Physics is fun, but so are drums.",
      "Everything is made of atoms, little things that jiggle. If you remember one sentence about science, make it that one.",
      "The first principle is that you must not fool yourself, and you are the easiest person to fool.",
    ],
    routine: [
      { to: FEYNMAN_AT, wait: 32, emote: "🥁" },
      { to: FEYNMAN_AT, wait: 36, emote: "⚛️" },
      { to: FEYNMAN_AT, wait: 30, emote: "😄" },
    ],
  },
];
