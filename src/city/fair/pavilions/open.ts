/**
 * An open hall on Builders' Row, waiting for somebody to claim it. To claim
 * one, give it its own file (copy kai.ts) and swap it into `PAVILIONS` in
 * index.ts in place of an open slot.
 */
import type { PavilionDef } from "./kit";

export function openHall(n: number): PavilionDef {
  return {
    id: `open-${n}`,
    owner: "",
    title: "OPEN PAVILION",
    tagline: "Ask Vibey to claim it",
    accent: 0xb98bff,
    lines: [
      "This pavilion is empty, on purpose. Every hall on Builders' Row belongs to a builder, and this one is still up for grabs.",
      "To claim it, open Ask Vibey and say what you would build in here. The best ideas move in first.",
      "A sign in the corner: 'Imagine something. Then imagine it bigger. Then make it this size.'",
    ],
    fill(k) {
      k.box(1.4, 0.9, 1.4, 0, 0.45, -2.4, 0xf4f1ea);
      const q = k.ball(0.42, 0, 1.55, -2.4, 0xb98bff, { glow: 1.4 });
      k.label("YOUR IDEA HERE", 0, 3.6, -5.4, { w: 4.2, h: 0.9, color: "#b98bff", bg: "#1a1030", sub: "Ask Vibey to claim this hall" });
      k.tick((t) => {
        q.position.y = 1.55 + Math.sin(t * 1.6 + n) * 0.15;
        q.rotation.y = t;
      });
    },
  };
}
