/** Vibe City, part C: landmarks and their elevators, mounts, getting around, weapons, police. */
import { city, view, drift, orbitPlayer, orbitExpr, chase, key, tap, simulate, PRE } from "../lib.mjs";

const HUB = "/city?fresh=1&spawn=hub&holiday=off";
const site = (k) => `window.__cityLandmarks.sites().find((s) => s.key === "${k}")`;

/** Ride a landmark elevator: warp into the car, act, film from outside following the player. */
const lift = (k, which = "car", r = 16, h = 2, extraWarp = [0, 0, 0]) => city({
  route: HUB, seconds: 5,
  before: async (t) => {
    await t.wait(3000);
    const s = await t.eval((src) => eval(src), site(k));
    const p = s[which];
    await t.eval(([x, y, z]) => window.__cityWarp(x, y + 0.3, z), [p[0] + extraWarp[0], p[1] + extraWarp[1], p[2] + extraWarp[2]]);
    await t.wait(2500);
    await t.eval(() => window.__cityLandmarks.act());
    await t.wait(1000);
  },
  path: orbitPlayer(r, h, 0.6, 0.1, 1, 55),
});

/** Walk up to a mount and press F, then fly/ride with held keys on the game camera. */
const mount = (name, hold, cam = [9, 0.2, 0.4], offset = [3, 0.5, 0], route = HUB) => city({
  route, seconds: 5, own: true,
  before: async (t) => {
    await t.wait(3000);
    const m = await t.eval((n) => window.__cityMounts()[n], name);
    await t.eval(([m, o]) => window.__cityWarp(m[0] + o[0], m[1] + o[1], m[2] + o[2]), [m, offset]);
    await t.wait(2500);
    await t.page.keyboard.press("KeyF");
    await t.wait(2000);
    for (const k of hold) await t.page.keyboard.down(k);
    await simulate(t, 2500);
    await t.eval((c) => window.__cityCam(...c), cam);
  },
  input: async (t, i) => { if (i % 24 === 0) await t.eval((c) => window.__cityCam(...c), cam); },
});

/** A gun at the kerb, firing at traffic, third person (as in GTA Junior). */
const gun = (kind, sky = "day", z = -6) => city({
  sky, seconds: 4.5, warp: [-14.3, 1, z],
  before: async (t) => {
    await t.eval((k) => { const M = window.__cityMayhem; M.give(k); M.setHeat(0); window.__cityCam(5, 0.15, Math.PI / 2); }, kind);
    await simulate(t, 2000);
  },
  path: `return { player: true, eye: [-17.2 + t * 0.15, 1.35, ${z} + 6.2 - t * 0.2], look: [-17.6, 1.25, ${z} - 0.4], fov: 50, fog: 1 };`,
  input: async (t, i) => {
    if (i === -PRE) await key("KeyR")(t);
    if (i % 8 === 0) await t.eval(() => { window.__cityCam(5, 0.15, Math.PI / 2); window.__cityMayhem.setHeat(Math.min(1, window.__cityMayhem.debug().heat)); });
  },
});

export const CITY_C = [
  /* ---------------- Landmarks ---------------- */
  ["space-needle-day", "The Space Needle", "city", "Landmarks", "space needle,landmark,tower,seattle", city({
    seconds: 5, path: `const s = (${site("needle")}); const c = s.look; const a = -0.9 + t * 0.07; return { player: false, eye: [c[0] + Math.sin(a) * 150, 70 + t * 2, c[2] + Math.cos(a) * 150], look: [c[0], 55, c[2]], fov: 50, fog: 1 };`,
  })],
  ["space-needle-elevator", "Riding the Space Needle elevator", "city", "Landmarks", "space needle,elevator,ride,tower,view", lift("needle", "car", 14, 1)],
  ["space-needle-binoculars", "Binoculars on the Space Needle deck", "city", "Landmarks", "space needle,binoculars,view,deck", city({
    route: HUB, seconds: 5, own: true,
    before: async (t) => { await t.wait(3000); const s = await t.eval((src) => eval(src), site("needle")); await t.eval(([x, y, z]) => window.__cityWarp(x, y + 0.3, z), s.binoculars); await t.wait(2500); await t.eval(() => window.__cityLandmarks.act()); await t.wait(2000); },
    input: async (t, i) => { if (i === 0) await t.page.keyboard.down("KeyD"); },
  })],
  ["empire-state-day", "The Empire State Building", "city", "Landmarks", "empire state,landmark,skyscraper,new york", city({
    seconds: 5, before: async (t) => { await t.wait(2000); },
    path: `const s = (${site("empire")}); const a = 0.4 + t * 0.06; const c = s.look; return { player: false, eye: [c[0] + Math.sin(a) * 160, 40 + t * 3, c[2] + Math.cos(a) * 160], look: [c[0], 80, c[2]], fov: 50, fog: 1 };`,
  })],
  ["empire-state-express", "Empire State express elevator", "city", "Landmarks", "empire state,elevator,ride,skyscraper", city({
    route: HUB, seconds: 5, 
    before: async (t) => { await t.wait(3000); const s = await t.eval((src) => eval(src), site("empire")); await t.eval(([x, y, z]) => window.__cityWarp(x, y + 0.3, z), s.car); await t.wait(2500); await t.eval(() => window.__cityLandmarks.act()); await t.wait(800); },
    path: `const q = window.__cityPos().p; return { player: false, eye: [q[0] + 46, q[1] + 6, q[2] + 52], look: [q[0], q[1] + 2, q[2]], fov: 50, fog: 1 };`,
  })],
  ["empire-state-observation-deck", "View from the Empire State observation deck", "city", "Landmarks", "empire state,deck,view,skyline", city({
    route: HUB, seconds: 5,
    before: async (t) => { await t.wait(3000); const s = await t.eval((src) => eval(src), site("empire")); await t.eval(([x, y, z]) => window.__cityWarp(x, y + 0.3, z), s.binoculars); await t.wait(3000); },
    path: `const c = (${site("empire")}).look; const q = window.__cityPos().p; let dx = q[0] - c[0], dz = q[2] - c[2]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; const sw = Math.sin(t * 0.15) * 0.3;
      const ex = dx * Math.cos(sw) - dz * Math.sin(sw), ez = dx * Math.sin(sw) + dz * Math.cos(sw);
      return { player: false, eye: [q[0] + dx * 0.8, q[1] + 1.6, q[2] + dz * 0.8], look: [q[0] + ex * 40, q[1] - 8, q[2] + ez * 40], fov: 62, fog: 1 };`,
  })],
  ["eiffel-tower-day", "The Eiffel Tower", "city", "Landmarks", "eiffel tower,landmark,paris", city({
    seconds: 5, before: async (t) => { await t.wait(2000); },
    path: `const s = (${site("eiffel")}); const c = s.look; const a = 2.4 + t * 0.07; return { player: false, eye: [c[0] + Math.sin(a) * 130, 18 + t * 2, c[2] + Math.cos(a) * 130], look: [c[0], 50, c[2]], fov: 52, fog: 1 };`,
  })],
  ["eiffel-tower-elevator", "Riding up the Eiffel Tower", "city", "Landmarks", "eiffel tower,elevator,ride,paris", lift("eiffel", "car", 16, 2)],
  ["eiffel-tower-summit", "Up to the Eiffel Tower summit", "city", "Landmarks", "eiffel tower,summit,elevator,view", lift("eiffel", "central", 12, 1, [3.4, 0, 0])],
  ["eiffel-tower-night", "The Eiffel Tower sparkling at night", "city", "Landmarks", "eiffel tower,night,lights,paris", city({
    sky: "night", seconds: 5, before: async (t) => { await t.wait(2000); },
    path: `const s = (${site("eiffel")}); const c = s.look; const a = 2.0 + t * 0.06; return { player: false, eye: [c[0] + Math.sin(a) * 140, 48, c[2] + Math.cos(a) * 140], look: [c[0], 40, c[2]], fov: 50, fog: 1 };`,
  })],
  ["park-aerial", "Vibe Commons park from above", "city", "Vibe Commons", "park,soccer,garden,aerial", city({
    seconds: 5, path: `const s = (${site("park")}); return { player: false, eye: [s.eye[0] + t * 3, s.eye[1] - t * 2, s.eye[2]], look: s.look, fov: 52, fog: 1 };`,
  })],
  ["park-soccer-match", "The Vibe Commons Cup 3v3 soccer", "city", "Vibe Commons", "soccer,football,match,park,sport", city({
    seconds: 5,
    before: async (t) => {
      await t.wait(2000);
      const s = await t.eval((src) => eval(src), site("park"));
      await t.eval(([x, y, z]) => window.__cityWarp(x, y + 0.5, z), s.pitch);
      await t.wait(2500);
      await t.eval(() => window.__cityLandmarks.match("start"));
      await simulate(t, 4000);
    },
    path: `const b = window.__cityLandmarks.ball().ball; const a = 0.5 + t * 0.08; return { player: true, eye: [b[0] + Math.sin(a) * 18, 9, b[2] + Math.cos(a) * 18], look: [b[0], 0.6, b[2]], fov: 52, fog: 1 };`,
  })],
  ["marina-aerial", "Vibe Marina", "city", "Vibe Marina", "marina,boats,harbour,aerial", city({
    seconds: 5, path: `const s = (${site("marina")}); const k = t / 5; return { player: false, eye: [s.eye[0] + k * 8, s.eye[1], s.eye[2] - k * 6], look: s.look, fov: 55, fog: 1 };`,
  })],
  ["marina-hydroplane", "Hydroplane racing at the marina", "city", "Vibe Marina", "hydroplane,boat,race,water", city({
    seconds: 5,
    before: async (t) => {
      await t.wait(2000);
      const s = await t.eval((src) => eval(src), site("marina"));
      await t.eval(([x, y, z]) => window.__cityWarp(x, y + 0.3, z), s.finger);
      await t.wait(3000);
      await t.eval(() => window.__cityLandmarks.act());
      await key("KeyW")(t);
      await simulate(t, 4000);
    },
    path: `const b = window.__cityLandmarks.boat().boat || [0, 0, 0]; const fx = Math.sin(b[2]), fz = Math.cos(b[2]);
      return { player: true, eye: [b[0] - fx * 8 - fz * 4, 2.6, b[1] - fz * 8 + fx * 4], look: [b[0] + fx * 6, 0.6, b[1] + fz * 6], fov: 58, fog: 1 };`,
    input: async (t, i) => { if (i === -PRE) await key("KeyW")(t); },
  })],

  /* ---------------- Mounts ---------------- */
  ["ride-pegasus", "Flying the pegasus", "city", "Mounts", "pegasus,flying,mount,horse,wings", mount("pegasus", ["KeyW", "Space"])],
  ["ride-dragon", "Riding the dragon", "city", "Mounts", "dragon,flying,mount,ride", mount("dragon", ["KeyW", "Space"], [12, 0.2, 0.4], [4, 0, 5])],
  ["ride-turkey", "Riding the giant turkey", "city", "Mounts", "turkey,thanksgiving,mount,funny", mount("turkey", ["Space"], [9, 0.2, 0.4], [3, 0.5, 0], "/city?fresh=1&spawn=hub&holiday=thanksgiving")],
  ["ride-helicopter", "Flying the helicopter", "city", "Mounts", "helicopter,flying,vehicle", mount("helicopter", ["KeyW", "Space"], [12, 0.25, 0.4])],

  /* ---------------- Getting around ---------------- */
  ["jetpack-skyline", "Jetpacking between skyscrapers", "city", "Getting Around", "jetpack,flying,skyline", city({
    sky: "sunset", seconds: 5, warp: [0, 40, 40],
    before: async (t) => { await t.page.keyboard.down("Space"); await t.page.keyboard.down("KeyW"); await simulate(t, 1500); },
    path: orbitPlayer(7, 1.2, 2.6, 0.2, 0.6, 56),
    input: async (t, i) => { if (i === -PRE) { await t.page.keyboard.down("Space"); await t.page.keyboard.down("KeyW"); } },
  })],
  ["jetpack-first-person", "Jetpack, first person", "city", "Getting Around", "jetpack,flying,first person", city({
    route: "/city?fresh=1&cam=first", sky: "day", seconds: 5, warp: [0, 30, 60], own: true,
    before: async (t) => { await t.eval(() => window.__cityCam(5, 0.4, Math.PI)); await t.page.keyboard.down("Space"); await t.page.keyboard.down("KeyW"); await simulate(t, 1000); },
    input: async (t, i) => { if (i === -PRE) { await t.page.keyboard.down("Space"); await t.page.keyboard.down("KeyW"); } },
  })],
  ["run-through-plaza", "Running through the plaza", "city", "Getting Around", "run,walk,plaza,character", city({
    seconds: 4, warp: [0, 1, 10], own: true,
    before: async (t) => { await t.eval(() => window.__cityCam(6, 0.2, 0)); },
    input: async (t, i) => { if (i === -PRE) { await t.page.keyboard.down("KeyW"); await t.page.keyboard.down("ShiftLeft"); } if (i % 12 === 0) await t.eval(() => window.__cityCam(6, 0.2, 0)); },
  })],
  ["drive-kart-city", "Driving the red kart through the city", "city", "Driving", "kart,driving,car", city({
    seconds: 5,
    before: async (t) => { await t.eval(() => window.__cityDrive(-22.64, 1, -100, 0, 14, 1)); await simulate(t, 1500); },
    path: `const k = window.__cityKartState(); return { player: true, eye: [k.x + 3, k.y + 2.4, k.z - 8], look: [k.x, k.y + 0.8, k.z + 5], fov: 58, fog: 1 };`,
  })],
  ["drive-kart-into-sea", "Driving a kart off the pier into the sea", "city", "Driving", "kart,sea,splash,funny,crash", city({
    seconds: 5,
    before: async (t) => { await t.eval(() => window.__cityDrive(-205, 1, 60, -Math.PI / 2, 18, 1)); await t.wait(300); },
    path: `const k = window.__cityKartState(); return { player: true, eye: [k.x + 6, 3.5, k.z + 9], look: [k.x, k.y, k.z], fov: 56, fog: 1 };`,
  })],
  ["swim-bay", "Swimming in the bay", "city", "Swimming", "swim,sea,water,character", city({
    seconds: 5, warp: [-210, 1, 100],
    before: async (t) => { await t.wait(2500); await t.eval(() => window.__citySwim(1)); await simulate(t, 1500); },
    path: orbitPlayer(5, 1.4, 1, 0.15, 0.2, 55),
    input: async (t, i) => { if (i % 12 === 0) await t.eval(() => window.__citySwim(1)); },
  })],
  ["dive-shipwreck", "Diving down to a shipwreck", "city", "Underwater", "dive,shipwreck,wreck,underwater", city({
    seconds: 5,
    before: async (t) => { await t.wait(2000); const w = await t.eval(() => window.__cityWrecks()[0]); await t.eval((w) => { const p = [w.x, w.y, w.z]; window.__clip.w = p; window.__cityWarp(p[0] + 4, (w.y ?? -12) + 2, p[2] + 4); window.__cityDive(1); }, w); await simulate(t, 2500); },
    path: `const w = window.__clip.w; const a = 0.8 + t * 0.1; return { player: true, eye: [w[0] + Math.sin(a) * 9, (w[1] ?? -12) + 2.5, w[2] + Math.cos(a) * 9], look: [w[0], (w[1] ?? -12) + 0.6, w[2]], fov: 58, fog: 1 };`,
  })],

  /* ---------------- Weapons (kid-friendly: paint, water, blaster) ---------------- */
  ["weapon-blaster-traffic", "Laser blaster at the kerb", "city", "Weapons", "blaster,laser,gun,weapon,sci-fi", gun("blaster", "sunset")],
  ["weapon-paint-night", "Paintball gun at sunset", "city", "Weapons", "paintball,gun,weapon,night", gun("paint", "sunset")],
  ["weapon-pineapple-throw", "Throwing a pineapple bomb", "city", "Weapons", "pineapple,throw,explosion,funny", city({
    seconds: 4.5, warp: [-14.3, 1, -6],
    before: async (t) => { await t.eval(() => { window.__cityMayhem.loot(null, 6); window.__cityCam(5, 0.15, Math.PI / 2); }); await simulate(t, 1500); },
    path: `return { player: true, eye: [-10.5, 3.4, -1.5], look: [-19, 1, -8], fov: 52, fog: 1 };`,
    input: async (t, i) => { if (i === 0 || i === 50) await t.eval(() => { const p = window.__cityPos().p; window.__cityMayhem.throwFrom(p[0], p[1] + 1.4, p[2], -Math.PI / 2 - 0.5, 12); }); },
  })],

  /* ---------------- Police ---------------- */
  ["police-heat-three", "Three stars: police cars give chase", "city", "Police", "police,chase,heat,cars,sirens", city({
    sky: "day", seconds: 5, warp: [-22.64, 1, -60],
    before: async (t) => { await t.eval(() => { window.__cityMayhem.setHeat(3); window.__cityCrash.drive(3, -22.64, -60, 0, 16, 1); }); await simulate(t, 5000); },
    path: `const s = window.__cityCrash.state(); return { eye: [s.x - 4, 6, s.z - 18], look: [s.x, 1.2, s.z - 4], fov: 58, fog: 1 };`,
  })],
  ["police-chopper-laser", "The police chopper's laser", "city", "Police", "police,chopper,laser,heat", city({
    sky: "sunset", seconds: 5, warp: [-20, 1, -30],
    before: async (t) => { await t.eval(() => { const M = window.__cityMayhem; M.setHeat(5); M.spawnChopper(-14, -20); }); await simulate(t, 2500); },
    path: `const c = window.__cityMayhem.debug().chopper; const p = c && c.x !== undefined ? c : { x: -10, y: 60, z: -30 };
      return { player: true, eye: [p.x + 18, p.y - 2, p.z + 18], look: [p.x, p.y - 8, p.z], fov: 55, fog: 1 };`,
    input: async (t, i) => { if (i === 10 || i === 60) await t.eval(() => window.__cityMayhem.chopperLaser()); },
  })],
  ["police-shoot-down-chopper", "Bringing down the police chopper", "city", "Police", "police,chopper,crash,explosion", city({
    sky: "sunset", seconds: 5, warp: [-20, 1, -30],
    before: async (t) => { await t.eval(() => { const M = window.__cityMayhem; M.setHeat(5); M.spawnChopper(-14, -20); }); await simulate(t, 2500); },
    path: `const c = window.__cityMayhem.debug().chopper; const p = c && c.x !== undefined ? c : (window.__clip.lastC || { x: -10, y: 40, z: -30 }); window.__clip.lastC = p;
      return { player: false, eye: [p.x + 30, Math.max(4, p.y - 6), p.z + 30], look: [p.x, Math.max(2, p.y - 4), p.z], fov: 55, fog: 1 };`,
    input: async (t, i) => { if (i === 12) await t.eval(() => window.__cityMayhem.hurtChopper(999)); },
  })],
];
