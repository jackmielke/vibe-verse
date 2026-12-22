/**
 * Jack's Pavilion on Builders' Row: a model of the Vibe Verse as it began.
 * Jack fills this one. See kit.ts for what things are made of.
 */
import type { PavilionDef } from "./kit";

export const jack: PavilionDef = {
  id: "jack",
  owner: "Jack",
  title: "JACK'S PAVILION",
  tagline: "Founder of the Vibe Verse",
  accent: 0xffb347,
  lines: [
    "Jack Mielke started the Vibe Verse: worlds anybody can walk into, and anybody can build.",
    "The model city on the table is Vibe City on its very first day. It had one street and a lot of ambition.",
    "Guestbook: 'Can we have a pavilion too?' Yes. Ask Vibey to claim an open one.",
  ],
  fill(k) {
    // A model city on a table, with a little monorail going round it.
    k.box(5.6, 0.9, 3.6, 0, 0.45, -2.2, 0x6b4f3a);
    k.box(5.4, 0.06, 3.4, 0, 0.93, -2.2, 0x9da95a);
    const hues = [0xf4f1ea, 0xd8e1ea, 0xbfd3e6, 0xf2e3c6, 0xe8edf2];
    for (let i = 0; i < 14; i++) {
      const x = -2.2 + (i % 7) * 0.72;
      const z = -3.2 + Math.floor(i / 7) * 1.2;
      const h = 0.3 + ((i * 37) % 9) / 9;
      k.box(0.42, h, 0.42, x, 0.96 + h / 2, z, hues[i % hues.length]);
    }
    k.cylinder(0.03, 0.08, 1.2, 1.9, 0.96, -1.3, 0xd1495b);
    const car = k.box(0.45, 0.14, 0.18, 0, 1.25, -2.2, 0xffffff, { glow: 0.4 });
    k.label("VIBE CITY, DAY ONE", 0, 1.6, -0.38, { w: 2.8, h: 0.42 });
    k.label("EVERYONE'S A BUILDER", 0, 3.7, -5.4, { w: 4.6, h: 0.9, color: "#ffb347", bg: "#2a1a0c", sub: "Worlds anybody can walk into" });
    k.tick((t) => {
      const a = t * 0.9;
      car.position.set(Math.cos(a) * 2.3, 1.25, -2.2 + Math.sin(a) * 1.4);
      car.rotation.y = -a;
    });
  },
};
