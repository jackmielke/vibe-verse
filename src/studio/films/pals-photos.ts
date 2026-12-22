/**
 * Pals: a photo shoot, not a film. Each scene is one held camera on a posed
 * group (Vibey and the crew on Colony Beach, the penguin generals on Penguin
 * Point), shot as stills with `shoot.mjs --stills`.
 */
import { COLONY, dress, g } from "@/city/story/vibelife/set";
import { mood, P, scene } from "@/city/story/vibelife/kit";
import type { CueApi, Cut, Vec3 } from "@/city/story/script";
import type { Mood } from "@/city/story/actors";
import type { SkyLook } from "@/city/sky";
import { still } from "../camera";
import type { Film } from "../film";

const X = 1.6;
const Z = -204;
const set = { lamp: { grow: 0, lit: 0 }, house: { grow: 1 }, buildings: COLONY.buildings };
const SEA: Vec3 = g(X, -240, 1);

/** Penguin Point, on top of The Rock (same spot as Vibe Life ep5). */
const PP = { x: -492, y: 4.2, z: -134 };
const pp = (dx: number, dz: number, dy = 0): Vec3 => [PP.x + dx, PP.y + dy, PP.z + dz];

type Pose = [id: string, at: Vec3, m: Mood];

/** One held frame: everybody put in place at 0 and facing `toward`. */
function pose(id: string, sky: SkyLook, eye: Vec3, look: Vec3, fov: number, who: Pose[], toward: Vec3, beach = true, walkers: ReturnType<typeof P>[] = []): Cut {
  return scene(
    {
      id,
      dur: 4,
      player: false,
      shots: [still(0, eye, look, fov)],
      lines: [],
      cues: [
        {
          at: 0,
          run: (a: CueApi) => {
            a.host.sky(sky);
            for (const [w, p, m] of who) a.put(w, p, toward, m);
          },
        },
        ...who.map(([w, , m]) => ({ at: 0.05, run: (a: CueApi) => mood(a, w, m) })),
      ],
      tick: (a, t) => dress(a, t, beach ? set : {}),
    },
    walkers,
  );
}

// ---- Vibey and the crew on the beach, sea behind, camera on the sand. ----
const CAM: Vec3 = g(X, Z + 6.4, 1.3);
const crew = (m: (id: string) => Mood): Pose[] =>
  (
    [
      ["vibey", 0, 0],
      ["pip", -1.1, 0.4],
      ["toadstool", 1.1, 0.4],
      ["pug", -0.4, 1.2],
      ["scrap", -2.3, -0.2],
      ["cow", 2.4, -0.3],
      ["wizard", -3.5, -0.9],
      ["ovoid", 3.6, -0.9],
      ["bones", -4.7, -1.6],
      ["dusty", 4.8, -1.6],
    ] as const
  ).map(([id, dx, dz]) => [id, g(X + dx, Z + dz), m(id)] as Pose);

const ring = (n: number, r: number, cx: number, cz: number, at = g): Vec3[] =>
  Array.from({ length: n }, (_, i) => {
    const an = (i / n) * Math.PI * 2;
    return at(cx + Math.cos(an) * r, cz + Math.sin(an) * r);
  });

export const PALS_PHOTOS: Film = {
  id: "pals-photos",
  show: "trailer",
  title: "Vibey and Pals",
  stage: g(X, Z + 6, 0.4),
  sky: "sunset",
  scenes: [
    // 1. The whole crew at golden hour.
    { cut: pose("pals-crew-sunset", "sunset", CAM, g(X, Z - 1, 0.95), 54, crew((id) => (id === "vibey" ? "wave" : "idle")), CAM) },
    // 2. Same crew, cheering.
    { cut: pose("pals-crew-cheer", "sunset", g(X + 1.6, Z + 5.4, 0.45), g(X - 0.2, Z - 1, 1.2), 60, crew((id) => (id === "vibey" ? "cheer" : "cheer")), g(X + 1, Z + 7)) },
    // 3. Under the aurora, dancing.
    { cut: pose("pals-crew-aurora", "aurora", g(X - 0.8, Z + 6.2, 0.45), g(X, Z - 2, 2.2), 62, crew(() => "dance"), g(X, Z + 8)) },
    // 4. Vibey and Pip, a two-shot looking out to sea.
    {
      cut: pose("pals-vibey-pip", "sunset", g(X + 1.7, Z - 2.7, 0.95), g(X, Z, 0.75), 40, [
        ["vibey", g(X - 0.45, Z), "idle"],
        ["pip", g(X + 0.45, Z - 0.05), "idle"],
      ], SEA),
    },
    // 5. Vibey's portrait, low and close.
    { cut: pose("pals-vibey-hero", "sunset", g(X + 0.9, Z + 3.0, 0.75), g(X, Z, 1.05), 44, [["vibey", g(X, Z), "thumbs"]], g(X + 0.9, Z + 3.0)) },
    // 6. Vibey out front, a crowd of penguins behind, everybody facing the camera.
    {
      cut: pose(
        "pals-vibey-penguins",
        "sunset",
        g(X + 0.5, Z + 6.4, 1.0),
        g(X, Z - 0.6, 0.8),
        52,
        [
          ["vibey", g(X, Z + 2.2), "wave"],
          ...Array.from({ length: 14 }, (_, i): Pose => {
            const row = i < 6 ? 0 : 1;
            const k = row ? i - 6 : i;
            const n = row ? 8 : 6;
            const dx = (k - (n - 1) / 2) * (row ? 1.0 : 1.15);
            return [`penguin${i}`, g(X + dx, Z - 0.9 - row * 1.3 - Math.abs(dx) * 0.12), i % 4 === 1 ? "cheer" : "idle"];
          }),
        ],
        g(X + 0.6, Z + 5.2),
      ),
    },
    // 7. The three penguin generals on Penguin Point, the crowd behind.
    {
      cut: pose(
        "pals-generals",
        "day",
        pp(0, 7, 1.4),
        pp(0, 0, 1.4),
        46,
        [
          ["frostbeak", pp(0, 0.4), "idle"],
          ["shimmer", pp(-2.2, -0.2), "point"],
          ["cinder", pp(2.2, -0.2), "cheer"],
          ...Array.from({ length: 12 }, (_, i): Pose => [`penguin${i}`, pp(-5 + (i % 6) * 2, -3 - Math.floor(i / 6) * 1.6 + (i % 2) * 0.4), "idle"]),
        ],
        pp(0, 7),
        false,
      ),
    },
    // 8. A waddle of penguins heading up the beach at sunset.
    {
      cut: pose(
        "pals-waddle",
        "sunset",
        g(X + 1.4, Z + 0.5, 0.35),
        g(X, Z - 5.5, 0.55),
        42,
        [],
        g(X, Z + 8),
        true,
        Array.from({ length: 14 }, (_, i) => {
          const dx = (i % 5) * 1.1 - 2.2 + (Math.floor(i / 5) % 2) * 0.5;
          const dz = -Math.floor(i / 5) * 1.4;
          return P(`penguin${i}`, 0, g(X + dx, Z - 9 + dz), g(X + dx, Z + 5 + dz), 1.0);
        }),
      ),
    },
    // 9. Vibey and General Frostbeak, face to face on Penguin Point.
    {
      cut: pose(
        "pals-faceoff",
        "day",
        pp(0.4, 4.2, 1.1),
        pp(0, 0, 1.3),
        46,
        [
          ["vibey", pp(-1.1, 0.3), "point"],
          ["frostbeak", pp(1.1, -0.3), "talk"],
        ],
        pp(0, 0),
        false,
      ),
    },
  ],
};
