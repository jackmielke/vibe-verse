/** Vibe City, part E: riding the Metro, under the sea, more of the bay. */
import { city, view, drift, orbitPlayer, simulate, key, PRE } from "../lib.mjs";

const Y = -160; // the metro's floor
const until = (line, at) => (t) => t.eval(([line, at]) => {
  for (let i = 0; i < 400; i++) { const s = window.__cityMetro.trains()[line]; if (s.at === at && s.boarding && s.leavesIn > 8) return i; window.__cityMetro.seek(0.5); }
  return -1;
}, [line, at]);
const metroRide = (line, platform, ride) => city({
  route: "/city?fresh=1&spawn=metro&holiday=off", seconds: 5, own: true,
  before: async (t) => {
    await t.wait(4000);
    await t.eval((p) => window.__cityWarp(...p), platform);
    await t.wait(2500);
    await until(line, 0)(t);
    await t.wait(1200);
    await t.eval(() => window.__cityMetro.act());
    await t.eval((s) => window.__cityMetro.seek(s), ride);
    await t.wait(2000);
  },
});
const A = { x: 360, z: 700 };

export const CITY_E = [
  ["metro-ride-vibe-line", "Riding the Vibe Line subway", "city", "Vibe Metro", "metro,subway,train,ride,underground", metroRide("vibe", [4, Y + 0.4, 5], 12)],
  ["metro-ride-ghost-line", "Riding the spooky Ghost Line", "city", "Vibe Metro", "metro,ghost train,ride,spooky", metroRide("ghost", [-126, Y + 0.4, 8], 14)],
  ["metro-platform-train", "A train pulls into the plaza platform", "city", "Vibe Metro", "metro,platform,train,station", city({
    route: "/city?fresh=1&spawn=metro&holiday=off", seconds: 5,
    before: async (t) => {
      await t.wait(4000);
      // Back the clock up so the train is a few seconds out, arriving during the take.
      await until("vibe", 0)(t);
      await t.eval(() => window.__cityMetro.seek(-6));
    },
    path: drift([22, Y + 2.2, 10], [-6, Y + 1.4, 1], 62, { push: 0.08, slide: 1.5, secs: 5, player: false }),
  })],
  ["metro-concourse", "The Vibe Metro concourse", "city", "Vibe Metro", "metro,station,concourse,underground", city({
    route: "/city?fresh=1&spawn=metro&holiday=off", seconds: 4, before: async (t) => { await t.wait(4000); },
    path: orbitPlayer(8, 2.5, 0.4, 0.12, 1.4, 62),
  })],
  ["atlantis-temple", "The temple of Atlantis", "city", "Underwater", "atlantis,temple,underwater,ruins", view([A.x + 26, -44, A.z + 20], [A.x, -40, A.z], 60, { route: "/city?fresh=1&spawn=atlantis&holiday=off", slide: 4 })],
  ["atlantis-hall", "Inside the great hall of Atlantis", "city", "Underwater", "atlantis,hall,inside,underwater", city({
    route: "/city?fresh=1&holiday=off", seconds: 5, before: async (t) => { await t.wait(3000); await t.eval(() => window.__cityAbyss.spawn("hall")); await t.wait(6000); },
    path: orbitPlayer(7, 2.4, 0.2, 0.14, 1.6, 64),
  })],
  ["sub-helm-view", "At the submarine's helm", "city", "Underwater", "submarine,helm,cockpit,underwater", city({
    route: "/city?fresh=1&spawn=atlantis&holiday=off", seconds: 5, own: true,
    before: async (t) => { await t.wait(6000); await key("KeyW")(t); await simulate(t, 2000); },
    input: async (t, i) => { if (i === -PRE) await key("KeyW")(t); if (i === 30) await key("KeyD")(t); if (i === 70) await key("KeyD", false)(t); },
  })],
  ["bay-ferry", "The ferry crossing the bay", "city", "Bay", "ferry,boat,bay", city({
    seconds: 5, before: async (t) => { await t.wait(2000); },
    path: `const f = window.__cityBay().ferryAt(); const a = 0.4 + t * 0.1; return { player: false, eye: [f[0] + Math.sin(a) * 40, 12, f[2] + Math.cos(a) * 40], look: [f[0], 2, f[2]], fov: 50, fog: 1 };`,
  })],
  ["bay-penguins", "Penguins on the bay rocks", "city", "Bay", "penguins,animals,bay,rocks", city({
    seconds: 4, before: async (t) => { await t.wait(2000); },
    path: `const p = window.__cityBay().penguins; const a = 0.4 + t * 0.12; return { player: false, eye: [p[0] + Math.sin(a) * 9, p[1] + 3, p[2] + Math.cos(a) * 9], look: [p[0], p[1] + 0.4, p[2]], fov: 50, fog: 1 };`,
  })],
  ["bay-pier", "Out on the pier", "city", "Bay", "pier,bay,sea,walk", city({
    sky: "sunset", seconds: 4, before: async (t) => { await t.wait(2000); },
    path: `const p = window.__cityBay().pier; return { player: false, eye: [p[0] - 18 + t * 1.5, p[1] + 4, p[2] + 12], look: [p[0], p[1] + 1, p[2]], fov: 55, fog: 1 };`,
  })],
  ["the-rock-aerial", "The Rock island prison", "city", "Bay", "the rock,island,prison,bay,aerial", city({
    seconds: 5, before: async (t) => { await t.wait(2000); },
    path: `const p = window.__cityBay().rock; const a = 1 + t * 0.07; return { player: false, eye: [p[0] + Math.sin(a) * 90, 40, p[2] + Math.cos(a) * 90], look: [p[0], 8, p[2]], fov: 50, fog: 1 };`,
  })],
];
