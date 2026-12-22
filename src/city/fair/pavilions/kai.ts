/**
 * Kai's Pavilion on Builders' Row. Kai fills this one: anything here is his.
 * Ask Vibey "put a ___ in my pavilion at the World's Fair" and the build
 * edits this file. See kit.ts for what you can make things out of.
 */
import type { PavilionDef } from "./kit";

export const kai: PavilionDef = {
  id: "kai",
  owner: "Kai",
  title: "KAI'S PAVILION",
  tagline: "Builder of Vibe City",
  accent: 0x3fb7ff,
  lines: [
    "Kai Mielke built a lot of Vibe City: the police station, the Colosseum's gladiators, the Nova Beam. This hall is his to fill next.",
    "Guestbook: 'Kai, can the next thing have dragons?' signed, a visitor.",
    "A note on the plinth: 'Under construction. Something big is coming. K.'",
  ],
  fill(k) {
    // Three plinths, three things Kai made, in miniature.
    const plinth = (x: number) => k.box(1.3, 1.0, 1.3, x, 0.5, -2.6, 0xf4f1ea);
    plinth(-2.8);
    plinth(0);
    plinth(2.8);
    // The Nova Beam: a glowing cone from a pad.
    const beam = k.cylinder(0.05, 0.42, 1.6, -2.8, 1.0, -2.6, 0x8fe8ff, { glow: 2.2 });
    const beamMat = beam.material as { opacity: number; transparent: boolean };
    beamMat.transparent = true;
    beamMat.opacity = 0.7;
    // A gladiator's round shield.
    const shield = k.cylinder(0.5, 0.5, 0.08, 0, 1.6, -2.6, 0xd9a441);
    shield.rotation.x = Math.PI / 2;
    k.ball(0.12, 0, 1.6, -2.54, 0xb03a2e);
    // A police star.
    const star = k.box(0.6, 0.6, 0.1, 2.8, 1.55, -2.6, 0xffd36e, { glow: 0.6, yaw: 0 });
    star.rotation.z = Math.PI / 4;
    const star2 = k.box(0.6, 0.6, 0.1, 2.8, 1.55, -2.6, 0xffd36e, { glow: 0.6 });
    k.label("NOVA BEAM", -2.8, 1.12, -1.93, { w: 1.2, h: 0.3 });
    k.label("GLADIATORS", 0, 1.12, -1.93, { w: 1.2, h: 0.3 });
    k.label("THE STATION", 2.8, 1.12, -1.93, { w: 1.2, h: 0.3 });
    k.label("COMING SOON", 0, 3.6, -5.4, { w: 4.2, h: 0.9, color: "#3fb7ff", bg: "#0e1a2b", sub: "Kai is building something here" });
    k.tick((t) => {
      beam.rotation.y = t * 1.5;
      shield.rotation.z = t * 0.8;
      star.rotation.y = t;
      star2.rotation.y = t;
      beamMat.opacity = 0.55 + 0.25 * Math.sin(t * 3);
    });
  },
};
