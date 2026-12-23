/**
 * The people of Planet Blueprint, for the city's folk runner (src/city/folk).
 * T to talk. Each of them had something they were building stopped by the
 * Bureau of Finished Things, and moved in when the ball cracked open.
 */
import type { FolkDef } from "@/city/folk/cast";
import { BUILDS, CENTER, DOOR_THETA, QUILL, Y1, outYaw, ownerSpot, polar, spot, thetaAt, YARDS } from "./layout";

const xz = (p: [number, number, number]): [number, number] => [p[0] + CENTER[0], p[2] + CENTER[2]];
const ROLE: Record<string, string> = {
  "bp-gust": "Builds things for the wind",
  "bp-crease": "Folds forms into birds",
  "bp-wick": "Lights the lanterns in Lantern Cut",
  "bp-chirrup": "Tuned the stairs, once",
  "bp-hop": "Swing builder, edges a speciality",
  "bp-ripple": "Keeps fish that are not on the list",
};

export const BLUEPRINT_FOLK: FolkDef[] = [
  ...BUILDS.map((b): FolkDef => {
    const p = ownerSpot(b), s = YARDS[b.yard];
    return {
      id: b.who,
      name: b.owner,
      char: b.char,
      role: ROLE[b.who],
      y: p[1] + CENTER[1],
      speed: 0.8,
      face: outYaw(thetaAt(b.canyon, s)),
      kind: "local",
      lines: b.lines,
      routine: [
        { to: xz(p), wait: 22, emote: b.emoji },
        { to: xz(spot(b.canyon, s + 0.006, 5.2)), wait: 9 },
      ],
    };
  }),
  {
    id: "bp-quill",
    name: "Quill",
    char: "tuxedo",
    role: "Used to stamp things. Files them back now",
    y: QUILL[1] + CENTER[1],
    speed: 0.5,
    face: outYaw(DOOR_THETA),
    kind: "local",
    lines: [
      "Forty years I filed in here. Every drawer is something somebody was told to stop building.",
      "I still have my stamp. I took the rubber off. Now it just goes thunk.",
      "When the root came up through the floor I wrote it a ticket. It grew through the ticket.",
      "The Grand Inspector came to see it, after. Stood there a long time. Said: leave the root.",
    ],
    routine: [{ to: xz(QUILL), wait: 40, emote: "🗂️" }],
  },
  {
    id: "bp-moss",
    name: "Moss",
    char: "sprout",
    role: "Gardener of the First Garden",
    y: Y1 + CENTER[1],
    speed: 0.7,
    kind: "local",
    lines: [
      "One seed, stuck to a bit of their own tape. That is all it was.",
      "The little cardboard city over there is the real one. The first one. Somebody flattened it. Somebody else stood it back up.",
      "They sent a form to say the tree was not allowed. I planted the form. It came up daisies.",
      "Lie on the grass and look up through the roof. That is what the hole is for.",
    ],
    routine: [
      { to: xz(polar(DOOR_THETA + Math.PI + 0.42, 18.5, Y1)), wait: 18, emote: "🌱" },
      { to: xz(polar(DOOR_THETA + Math.PI + 0.1, 17, Y1)), wait: 12, emote: "💧" },
    ],
  },
];
