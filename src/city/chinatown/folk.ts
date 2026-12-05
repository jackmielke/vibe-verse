/**
 * The people of Chinatown, for the city's folk runner (src/city/folk).
 *
 * Press T to talk. Their personalities for typed chat live in folk-chat's
 * people list (`supabase/functions/folk-chat/people.ts`); the lines here are
 * what they say first and whenever that is out of reach. Written as
 * neighbours, not characters from a film: people
 * who run the shops, make the cookies and play xiangqi in the square.
 */
import type { FolkDef } from "@/city/folk/cast";
import { COOKIE_COUNTER, DRUM, ORDER_SPOT, WALK_Y, XIANGQI } from "./layout";

const W = -Math.PI / 2;
const E = Math.PI / 2;

export const CHINATOWN_FOLK: FolkDef[] = [
  {
    id: "ct-mei",
    name: "Auntie Mei",
    char: "Chef_Female",
    role: "Runs Jade Lantern Dim Sum",
    y: WALK_Y,
    speed: 0.9,
    face: W,
    kind: "local",
    lines: [
      "Come in, come in! Sit anywhere. Press E at my counter and I will bring you something good.",
      "My grandmother opened this place. Same recipes, new lanterns.",
      "Har gow should have at least seven pleats. I do ten on a good day.",
      "Three dishes and the bill comes with a fortune cookie. Mr. Chan makes them fresh in the alley.",
      "You look hungry. Everybody who walks under the gate looks hungry.",
    ],
    routine: [
      { to: [ORDER_SPOT.x + 0.4, ORDER_SPOT.z], wait: 14, emote: "🥟" },
      { to: [-50.6, -40], wait: 8, emote: "👋" },
      { to: [ORDER_SPOT.x + 0.4, ORDER_SPOT.z - 1.2], wait: 12, emote: "🍵" },
    ],
  },
  {
    id: "ct-chan",
    name: "Mr. Chan",
    char: "OldClassy_Male",
    role: "Folds fortune cookies in the alley",
    y: WALK_Y,
    speed: 0.6,
    face: W,
    kind: "local",
    lines: [
      "Each cookie folded by hand while it is warm. Thirty seconds, then it sets forever.",
      "Press E at the counter for a fresh one. I write half the fortunes myself.",
      "The trick is to fold the paper in before the cookie cools. Too slow and it cracks.",
      "Forty years in this alley. The cookies stayed the same, the jetpacks are new.",
    ],
    routine: [
      { to: [COOKIE_COUNTER.x - 2.3, COOKIE_COUNTER.z], wait: 20, emote: "🥠" },
      { to: [COOKIE_COUNTER.x - 2.3, COOKIE_COUNTER.z + 1.5], wait: 10, emote: "📜" },
    ],
  },
  {
    id: "ct-bo",
    name: "Uncle Bo",
    char: "OldClassy_Male",
    role: "Undefeated at xiangqi, he says",
    y: WALK_Y,
    speed: 0.5,
    face: 0,
    kind: "local",
    lines: [
      "Xiangqi. Chinese chess. The river in the middle stops the elephants, not the soldiers.",
      "Undefeated since Tuesday. Before that we do not talk about.",
      "The general cannot leave his palace. A bit like me and this bench.",
      "When the drum starts, the dragon comes up the street. Best seat in the city, right here.",
    ],
    routine: [
      { to: [XIANGQI[0].x, XIANGQI[0].z - 1.1], wait: 30, emote: "♟️" },
      { to: [XIANGQI[1].x - 0.2, XIANGQI[1].z - 1.1], wait: 20, emote: "🤔" },
    ],
  },
  {
    id: "ct-lin",
    name: "Grandma Lin",
    char: "Doctor_Female_Old",
    role: "Tai chi in the square every morning",
    y: WALK_Y,
    speed: 0.7,
    face: Math.PI,
    kind: "local",
    lines: [
      "Slow is smooth, smooth is strong. My tai chi teacher said that. He was ninety.",
      "Bo says he is undefeated. I have beaten him four times this week.",
      "The egg tarts at the Golden Bakery come out at ten. Be there at five to ten.",
      "Breathe. You walk like somebody with somewhere to be.",
    ],
    routine: [
      { to: [XIANGQI[0].x, XIANGQI[0].z + 1.1], wait: 26, emote: "😌" },
      { to: [-36, -36.4], wait: 14, emote: "🌿" },
    ],
  },
  {
    id: "ct-danny",
    name: "Danny",
    char: "Casual_Male",
    role: "Captain of the dragon dance team",
    y: WALK_Y,
    speed: 1.2,
    face: Math.PI,
    kind: "local",
    lines: [
      "Hit the drum and the dragon wakes up. Go on, press E at the drum. Loud!",
      "Eleven of us under the dragon. Head is the heaviest. I carry the head.",
      "The pearl leads, the dragon chases. It never catches it. That is the point.",
      "We dance every ten minutes. Or whenever somebody bangs that drum.",
    ],
    routine: [
      { to: [DRUM.x - 1.5, DRUM.z - 0.6], wait: 18, emote: "🥁" },
      { to: [DRUM.x - 1.5, -27.4] },
      { to: [-52.6, -27.4], wait: 6, emote: "🐉" },
      { to: [-52.6, -50], wait: 6, emote: "🏮" },
      { to: [-52.6, -27.4] },
      { to: [DRUM.x - 1.5, -27.4] },
    ],
  },
  {
    id: "ct-jenny",
    name: "Jenny",
    char: "Casual_Female",
    role: "Works at Silk Road Tea after class",
    y: WALK_Y,
    speed: 1.15,
    face: E,
    kind: "local",
    lines: [
      "Oolong, jasmine, pu-erh, chrysanthemum. Ask me which one fits your mood.",
      "Studying architecture. The pagoda roofs on the corners are my favourite thing in the city.",
      "Night is the best time here. Every lantern on the street lights up.",
      "The kite shop sells dragons too. Small ones. They do not dance, sadly.",
    ],
    routine: [
      { to: [-67.4, -37.2], wait: 14, emote: "🍵" },
      { to: [-67.4, -48.5], wait: 8, emote: "🪁" },
      { to: [-67.4, -31.5], wait: 8, emote: "🏮" },
    ],
  },
];
