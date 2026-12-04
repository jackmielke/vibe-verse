/** Vibe City, part D: jets and cartoon booms, sea life, quests, events, odds and ends. */
import { city, view, drift, orbitPlayer, orbitExpr, chase, key, tap, simulate, PRE } from "../lib.mjs";

const HUB = "/city?fresh=1&spawn=hub&holiday=off";
const J = (fn, ...a) => (t) => t.eval(([fn, a]) => window.__cityJets[fn](...a), [fn, a]);
const jetPos = `(window.__cityJets.state().pos || window.__clip.lastJet || [0, 0, 0])`;

/** Board a jet and put it somewhere at speed; then the game's chase camera flies it. */
const fly = (place, { hold = [], extra, seconds = 5, own = true, path } = {}) => city({
  route: HUB, seconds, own, path,
  before: async (t) => {
    await t.wait(4000);
    await t.eval(() => { const s = window.__cityJets.schedule(); window.__cityJets.showAt(s.length + 30); });
    await J("board", 0)(t);
    await t.wait(1500);
    await t.eval((p) => window.__cityJets.place(...p), place);
    await t.wait(1200);
    for (const k of hold) await t.page.keyboard.down(k);
    if (extra) await extra(t);
  },
});

/** A cartoon boom style, alone over the water east of the carrier. */
const boom = (style, y) => city({
  route: HUB, seconds: 4,
  before: async (t) => { await t.wait(4000); await t.eval(() => { const s = window.__cityJets.schedule(); window.__cityJets.showAt(s.length + 30); }); },
  path: `return { player: false, eye: [${290 - 22}, ${y + 6}, 640], look: [290, ${y + 2}, 660], fov: 55, fog: 1 };`,
  input: async (t, i) => { if (i === 2) await t.eval(([s, y]) => window.__cityJets.boom(s, 290, y, 660), [style, y]); },
});

/** The Diamond's show at a moment in its schedule, watched from an offset. */
const show = (frac, eye) => city({
  route: HUB, seconds: 5,
  before: async (t) => { await t.wait(4000); await t.eval((f) => { const L = window.__cityJets.schedule().length; window.__clip.L = L; window.__cityJets.showAt(typeof f === "number" && f < 1 ? L * f : f); }, frac); await t.wait(1500); },
  path: `const p = window.__cityJets.show(0).pos; return { player: false, eye: [p[0] + ${eye[0]}, p[1] + ${eye[1]}, p[2] + ${eye[2]}], look: p, fov: 50, fog: 1 };`,
});

/** A sea creature encounter, spawned off the marina pier. */
const sea = (kind, r, h, breach) => city({
  route: "/city?fresh=1&spawn=hub&sky=day&holiday=off", seconds: 5,
  before: async (t) => {
    await t.wait(3000);
    await t.eval(() => window.__cityWarp(-222, 1.5, 61));
    await t.wait(1500);
    await t.eval((k) => window.__citySea.spawn(k, { x: -300, y: 0, z: 100 }), kind);
    await t.wait(2500);
    if (breach !== undefined) await t.eval((b) => window.__citySea.breach(b), breach);
  },
  path: `const e = window.__citySea.encounter() || window.__clip.e || [-300, 100]; window.__clip.e = e; const a = 0.6 + t * 0.12;
    return { player: false, eye: [e[0] + Math.sin(a) * ${r}, ${h}, e[1] + Math.cos(a) * ${r}], look: [e[0], 0, e[1]], fov: 52, fog: 1 };`,
});

export const CITY_D = [
  /* ---------------- Vibe Angels jets and the cartoon booms ---------------- */
  ["jets-diamond-launch", "The Diamond launches off the carrier", "city", "Vibe Angels", "jets,carrier,launch,airshow", show(5.2, [-22, 7, -26])],
  ["jets-diamond-airshow", "Vibe Angels airshow with smoke", "city", "Vibe Angels", "jets,airshow,smoke,formation", show(0.45, [26, -4, 34])],
  ["jets-diamond-close", "Flying with the Diamond formation", "city", "Vibe Angels", "jets,formation,airshow,close", show(0.3, [-14, 3, -18])],
  ["jets-fly-over-city", "Flying a Vibe Angel over the towers", "city", "Vibe Angels", "jet,flying,skyline,pilot", fly([0, 140, 160, Math.PI, 55], { hold: ["KeyD"] })],
  ["jets-fly-smoke", "Barrel roll with smoke on", "city", "Vibe Angels", "jet,barrel roll,smoke,flying", fly([200, 120, 700, 0, 60], { hold: ["KeyA"] })],
  ["jets-carrier-takeoff", "Jet takeoff from the carrier deck", "city", "Vibe Angels", "jet,carrier,takeoff", city({
    route: HUB, seconds: 5, own: true,
    before: async (t) => { await t.wait(4000); await t.eval(() => window.__cityWarp(212, 16.5, 784)); await t.wait(5000); await J("act")(t); await t.wait(2500); await t.page.keyboard.down("KeyW"); await simulate(t, 2500); },
    input: async (t, i) => { if (i === -PRE) await t.page.keyboard.down("KeyW"); },
  })],
  ["jets-crash-kaboom", "Jet crash: cartoon KABOOM on the carrier deck", "city", "Vibe Angels", "jet,crash,explosion,kaboom,funny,airplane", fly([200, 26, 640, 0, 40], { hold: ["KeyS"], seconds: 5 })],
  ["jets-crash-splash", "Jet nosedives into the sea: SPLASH", "city", "Vibe Angels", "jet,crash,splash,sea,funny,airplane", fly([300, 6, 760, 0, 60], { hold: ["KeyS"], seconds: 5 })],
  ["jets-crash-boing", "Jet bounces off the street: BOING", "city", "Vibe Angels", "jet,crash,boing,funny,airplane", fly([40, 22, 120, Math.PI, 50], { hold: ["KeyS"], seconds: 5 })],
  ["jets-eject", "Ejecting: the empty jet flies on and pops", "city", "Vibe Angels", "jet,eject,parachute,explosion,airplane", fly([320, 80, 700, 0, 70], { seconds: 5, own: false,
    path: `const g = ${jetPos}; window.__clip.lastJet = g; const p = window.__cityPos().p; return { player: true, eye: [g[0] - 14, g[1] + 5, g[2] - 12], look: [g[0], g[1], g[2] + 6], fov: 55, fog: 1 };`,
    extra: async (t) => { await J("act")(t); await t.wait(500); } })],
  ["jets-dogfight", "Dogfight with the Rascals", "city", "Vibe Angels", "jet,dogfight,rascals,lasers", fly([250, 120, 950, Math.PI, 55], { extra: async (t) => { await t.page.keyboard.press("KeyG"); await t.wait(1500); } })],
  ["boom-kaboom", "Cartoon KABOOM", "city", "Cartoon Booms", "explosion,kaboom,cartoon,boom", boom("kaboom", 40)],
  ["boom-splash", "Cartoon SPLASH", "city", "Cartoon Booms", "splash,cartoon,water,boom", boom("splash", 0.5)],
  ["boom-boing", "Cartoon BOING", "city", "Cartoon Booms", "boing,cartoon,funny,boom", boom("boing", 40)],
  ["boom-pow", "Cartoon POW", "city", "Cartoon Booms", "pow,cartoon,comic,boom", boom("pow", 40)],

  /* ---------------- Sea life ---------------- */
  ["sea-dolphins", "Dolphins leaping by the marina", "city", "Sea Life", "dolphins,sea life,ocean,jump", sea("dolphins", 9, 2.2)],
  ["sea-humpback-breach", "A humpback whale breaches", "city", "Sea Life", "whale,humpback,breach,sea life,splash", sea("humpback", 26, 3, 0.3)],
  ["sea-great-white", "A great white shark circles", "city", "Sea Life", "shark,great white,sea life", sea("greatWhite", 10, 2)],

  /* ---------------- Quests ---------------- */
  ["quest-fishing-golden", "Fishing off the pier: a golden fish", "city", "Side Quests", "fishing,pier,golden fish,quest", city({
    route: HUB, seconds: 5, warp: [-222, 1.8, 60.9],
    before: async (t) => { await t.wait(1500); await t.eval(() => window.__cityQuests.act()); await t.wait(1500); await t.eval(() => window.__cityQuests.dev().fishing("force:golden")); await t.wait(2500); await t.eval(() => window.__cityQuests.dev().fishing("bite")); },
    path: orbitPlayer(5, 1.6, 2.2, 0.08, 0.9, 52),
    input: async (t, i) => { if (i === 48) await t.eval(() => window.__cityQuests.dev().fishing("win")); },
  })],
  ["quest-find-the-pet", "Finding Granny's lost pet", "city", "Side Quests", "pet,granny,quest,dog,cat", city({
    route: HUB, seconds: 4,
    before: async (t) => { await t.wait(3000); const p = await t.eval(() => window.__cityQuests.dev().granny.petPos); await t.eval((p) => { window.__clip.pet = p; window.__cityWarp(p[0] + 2, p[1] + 0.5, p[2] + 2); }, p); await t.wait(2500); },
    path: `const p = window.__clip.pet; const a = 0.7 + t * 0.12; return { player: true, eye: [p[0] + Math.sin(a) * 5, p[1] + 2, p[2] + Math.cos(a) * 5], look: [p[0], p[1] + 0.5, p[2]], fov: 50, fog: 1 };`,
  })],
  ["quest-street-race", "Vibe Kart GP street race", "city", "Side Quests", "race,kart,street race,grand prix", city({
    route: HUB, seconds: 5, own: true,
    before: async (t) => {
      await t.wait(3000);
      const k = await t.eval(() => window.__cityRace.kiosk());
      await t.eval(([x, z]) => window.__cityWarp(x - 1.5, 0.3, z), [k[0], k[2]]);
      await t.wait(2500);
      await t.eval(() => window.__cityRace.start(0));
      await t.eval(() => window.__cityCrash.throttle(1));
      await simulate(t, 9000);
    },
  })],
  ["quest-sky-sprint", "Sky Sprint jetpack race", "city", "Side Quests", "sky sprint,jetpack,race,rings", city({
    route: HUB, seconds: 5, own: true,
    before: async (t) => { await t.wait(3000); await t.eval(() => window.__cityQuests.choose("sprint")); await t.wait(2000); await t.page.keyboard.down("Space"); await t.page.keyboard.down("KeyW"); await simulate(t, 2000); },
  })],
  ["quest-rock-break", "Rock Break: bust Lucky Lou out of The Rock", "city", "Side Quests", "rock break,quest,prison,escape,guards", city({
    route: HUB, seconds: 5, own: true,
    before: async (t) => { await t.wait(3000); const d = await t.eval(() => window.__cityQuests.dev().rock()); const c = d.cage; await t.eval((c) => window.__cityWarp(c[0], c[1] + 1, c[2] + 5), c); await t.wait(3000); await t.eval(() => window.__cityQuests.dev().rock("escape")); await t.wait(1500); },
  })],
  ["quest-rock-getaway", "Rock Break: the getaway boat with a guard boat behind", "city", "Side Quests", "rock break,quest,boat,chase,escape", city({
    route: HUB, seconds: 5, own: true,
    before: async (t) => { await t.wait(3000); const d = await t.eval(() => window.__cityQuests.dev().rock()); const r = d.raft; await t.eval((r) => window.__cityWarp(r[0], r[1] + 1, r[2]), r); await t.wait(3000); await t.eval(() => window.__cityQuests.dev().rock("boat")); await t.wait(1000); await t.eval(() => window.__cityQuests.dev().rock("seek", 0.35)); await t.wait(1000); },
  })],
  ["cloud-climb", "Cloud Climb from the trampoline", "island", "Vibe Island", "cloud climb,rings,jump,sky", city({
    route: "/city?fresh=1&spawn=island&holiday=off", seconds: 5,
    before: async (t) => { await t.wait(4000); const p = await t.eval(() => window.__cityClouds.pad()); await t.eval((p) => window.__cityWarp(p[0], p[1] + 0.6, p[2]), p); await t.wait(1500); },
    path: orbitPlayer(7, -1, 0.5, 0.15, 1, 60),
  })],
  ["cloud-crown", "Touching the crown above the clouds", "island", "Vibe Island", "cloud climb,crown,sky,clouds", city({
    route: "/city?fresh=1&spawn=island&holiday=off", seconds: 5,
    before: async (t) => { await t.wait(4000); const c = await t.eval(() => window.__cityClouds.crown()); await t.eval((c) => window.__cityWarp(c[0] + 3, c[1] - 1, c[2] + 3), c); await t.wait(1000); },
    path: orbitPlayer(9, 2, 0.5, 0.12, 0, 58),
  })],

  /* ---------------- Events and odds and ends ---------------- */
  ["vibe-royale-drop", "Vibe Royale: the drop", "city", "Vibe Royale", "battle royale,parachute,drop,skydive", city({
    route: HUB, seconds: 5, own: true,
    before: async (t) => {
      await t.wait(3000);
      await t.page.getByTestId("royale-toggle").click({ timeout: 20000 }).catch(() => t.eval(() => window.__cityRoyale.join()));
      await t.wait(2000);
      await t.eval(() => window.__cityRoyale.seek(Math.max(0, window.__cityRoyale.hud().startsIn - 2)));
      await t.wait(5000);
    },
  })],
  ["vibe-royale-crate", "Vibe Royale: landing and looting a crate", "city", "Vibe Royale", "battle royale,crate,loot", city({
    route: HUB, seconds: 5, own: true,
    before: async (t) => {
      await t.wait(3000);
      await t.page.getByTestId("royale-toggle").click({ timeout: 20000 }).catch(() => t.eval(() => window.__cityRoyale.join()));
      await t.wait(2000);
      await t.eval(() => window.__cityRoyale.seek(Math.max(0, window.__cityRoyale.hud().startsIn - 2)));
      await t.wait(4000);
      await t.eval(() => window.__cityRoyale.seek(14));
      await simulate(t, 14000);
    },
    input: async (t, i) => { if (i === 10) await t.eval(() => window.__cityRoyale.take(0)); if (i === 60) await t.eval(() => window.__cityRoyale.take(1)); },
  })],
  ["penguin-legion-war", "Penguin Legion: Red Legion versus the Brown Militia", "city", "Penguin Shop", "penguins,legion,battle,kai mielke,funny", city({
    route: HUB, seconds: 5,
    before: async (t) => {
      await t.wait(3000);
      await t.eval(() => window.__cityShops.warp("penguins"));
      await t.wait(2500);
      await t.eval(() => { for (let i = 0; i < 6; i++) { window.__cityShops.hatchAt(3, 132 + i * 1.6, 186); window.__cityShops.hatchAt(4, 132 + i * 1.6, 180); } window.__cityShops.settle(1.5); });
    },
    path: `const a = 0.5 + t * 0.1; return { player: false, eye: [136 + Math.sin(a) * 14, 7, 183 + Math.cos(a) * 14], look: [136, 0.8, 183], fov: 52, fog: 1 };`,
  })],
  ["graffiti-spray", "Spray painting graffiti on a wall", "city", "Graffiti", "graffiti,paint,spray,art", city({
    route: HUB, seconds: 5,
    before: async (t) => {
      await t.eval(() => { window.__cityShops.give(400); window.__cityGraffiti.canOut(true); });
      await t.wait(1500);
      const hit = await t.eval(() => {
        for (let r = 6; r < 80; r += 3) for (let a = 0; a < 24; a++) {
          const x = Math.sin(a / 24 * 6.283) * r, z = 20 + Math.cos(a / 24 * 6.283) * r;
          window.__cityWarp(x, 0.2, z);
          for (let k = 0; k < 4; k++) { const yaw = k * Math.PI / 2; const h = window.__cityGraffiti.ahead(yaw); window.__cityGraffiti.face(yaw);
            const w = window.__cityGraffiti.ahead(); if (w && w.span > 3 && w.room > 2) return { x, z, yaw, w }; }
        }
        return null;
      });
      await t.eval((h) => { window.__clip.g = h; }, hit);
      await t.wait(1500);
    },
    input: async (t, i) => {
      if (i === 4) await t.eval(() => window.__cityGraffiti.spray({ text: "VIBES", color: "#ff3d7f", style: "bubble" }));
      if (i === 40) await t.eval(() => { const g = window.__clip.g; if (g) window.__cityGraffiti.face(g.yaw); });
    },
    path: `const g = window.__clip.g; if (!g) return { player: true, eye: [0, 4, 30], look: [0, 1, 0], fov: 55 };
      const w = g.w, s = t * 0.35; const ax = -w.nz, az = w.nx;
      return { player: true, eye: [w.x + w.nx * 6 + ax * (2 - s * 3), 2.4, w.z + w.nz * 6 + az * (2 - s * 3)], look: [w.x, 1.6, w.z], fov: 55, fog: 1 };`,
  })],
  ["bodyguard-squad", "Your bodyguard squad arrives", "city", "Police", "bodyguards,squad,police,heat", city({
    route: HUB, seconds: 5, warp: [0, 1, 20],
    before: async (t) => { await t.eval(() => window.__cityMayhem.setHeat(3.5)); await simulate(t, 6000); },
    path: orbitPlayer(13, 7, 0.5, 0.12, 1, 55),
  })],
  ["parade-balloons", "Giant parade balloons on the street", "city", "Holidays", "parade,balloons,holiday,festival", city({
    route: "/city?fresh=1&spawn=hub&holiday=thanksgiving", seconds: 5,
    before: async (t) => { await t.wait(3000); await t.eval(() => { window.__cityHoliday.set("thanksgiving", true); }); await t.wait(1500); await t.eval(() => window.__cityHoliday.seekTo("balloon", 1, -50, true)); await t.wait(1500); },
    path: `return { player: false, eye: [-62 + t * 1.2, 4, -6], look: [-50 + t * 1.2, 14, -20], fov: 60, fog: 1 };`,
  })],
  ["parade-marching-band", "The marching band", "city", "Holidays", "parade,band,music,holiday", city({
    route: "/city?fresh=1&spawn=hub&holiday=thanksgiving", seconds: 5,
    before: async (t) => { await t.wait(3000); await t.eval(() => window.__cityHoliday.set("thanksgiving", true)); await t.wait(1500); await t.eval(() => window.__cityHoliday.seekTo("band", 0, -50, true)); await t.wait(1500); },
    path: `return { player: false, eye: [-58 + t * 1.2, 2.2, -12], look: [-50 + t * 1.2, 1.6, -20], fov: 55, fog: 1 };`,
  })],
  ["christmas-city", "Vibe City at Christmas", "city", "Holidays", "christmas,snow,lights,holiday,night", city({
    route: "/city?fresh=1&spawn=hub&holiday=christmas", sky: "night", seconds: 5,
    before: async (t) => { await t.wait(3000); await t.eval(() => { window.__cityHoliday.set("christmas", false); window.__citySnow(0.8); }); await t.wait(2000); },
    path: `const a = 2.6 + t * 0.06; return { player: false, eye: [Math.sin(a) * 60, 22, Math.cos(a) * 60], look: [0, 6, 0], fov: 55, fog: 1 };`,
  })],
  ["snowfall-plaza", "Snow falling on the plaza", "city", "Weather", "snow,weather,winter,plaza", city({
    seconds: 5, before: async (t) => { await t.wait(2000); await t.eval(() => window.__citySnow(0.7)); await t.wait(1500); },
    path: `return { player: false, eye: [-20 + t * 1.5, 3, 30], look: [0, 4, 0], fov: 55, fog: 1 };`,
  })],
  ["wet-streets-night", "Rain-wet neon streets at night", "city", "Weather", "rain,wet,neon,night,reflections", city({
    sky: "night", seconds: 5, before: async (t) => { await t.wait(2000); await t.eval(() => window.__cityWet(1)); await t.wait(1500); },
    path: `return { player: false, eye: [-18, 1.6, -40 + t * 2], look: [-20, 2, 0], fov: 55, fog: 1 };`,
  })],
  ["sky-sunset-plaza", "Golden hour on the plaza", "city", "Skies", "sunset,golden hour,plaza,sky", city({
    sky: "sunset", seconds: 5, path: `const a = 1.2 + t * 0.05; return { player: false, eye: [Math.sin(a) * 60, 28, Math.cos(a) * 60], look: [0, 8, 0], fov: 55, fog: 1 };`,
  })],
  ["sky-night-neon", "Neon downtown at night", "city", "Skies", "night,neon,lights,downtown", city({
    sky: "night", seconds: 5, path: `const a = 4.0 + t * 0.05; return { player: false, eye: [Math.sin(a) * 70, 30, Math.cos(a) * 70], look: [0, 12, 0], fov: 55, fog: 1 };`,
  })],
  ["dance-plaza", "Dancing on the plaza", "city", "Characters", "dance,emote,character,plaza", city({
    seconds: 5, warp: [3, 1, -6],
    before: async (t) => { await t.wait(1500); await t.eval(() => window.__cityHat(null, "hiphop")); await t.wait(1500); },
    path: orbitPlayer(4.5, 1.4, 0.4, 0.3, 1, 50),
  })],
  ["hat-wizard", "Wearing a wizard hat", "city", "Characters", "hat,wizard,character,fashion", city({
    seconds: 4, warp: [3, 1, -6],
    before: async (t) => { await t.wait(1500); await t.eval(() => window.__cityHat("wizard", "wave")); await t.wait(2000); },
    path: orbitPlayer(3.2, 1.2, 0.2, 0.3, 1.5, 45),
  })],
  ["talk-to-locals", "Chatting with a Vibe City local", "city", "Characters", "npc,locals,talk,chat", city({
    seconds: 4,
    before: async (t) => { await t.wait(2000); const w = await t.eval(() => window.__cityFolk.where()); const f = (Array.isArray(w) ? w : Object.values(w))[0]; const p = f.pos || [f.x, f.y, f.z]; await t.eval((p) => { window.__clip.f = p; window.__cityWarp(p[0] + 2, (p[1] ?? 0) + 1, p[2] + 2); }, p); await t.wait(2500); await t.page.keyboard.press("KeyT"); await t.wait(1500); },
    path: `const p = window.__clip.f; return { player: true, eye: [p[0] + 6, (p[1] ?? 0) + 3.5, p[2] + 6], look: [p[0] + 1, (p[1] ?? 0) + 1.1, p[2] + 1], fov: 40, fog: 1 };`,
  })],
  ["pigeons-flock", "Pigeons take off from the plaza", "city", "Characters", "pigeons,birds,plaza", city({
    seconds: 4, warp: [0, 1, -18],
    input: async (t, i) => { if (i === 14) await t.eval(() => window.__cityWarp(0, 1, -3)); },
    path: `return { player: true, eye: [7, 1.3, -9], look: [0, 1.6, -2], fov: 55, fog: 1 };`,
  })],
  ["monolith-touch", "The Monolith and the light-streak warp", "island", "The Monolith", "monolith,warp,mystery,secret", city({
    route: "/city?fresh=1&spawn=island&monolith&holiday=off", seconds: 5,
    before: async (t) => { await t.wait(5000); const m = await t.eval(() => window.__monolith?.placement()); await t.eval((m) => { window.__clip.m = m; }, m); },
    path: `const m = window.__clip.m || { x: 0, y: 0, z: 0 }; const a = 0.3 + t * 0.12; return { player: false, eye: [m.x + Math.sin(a) * 11, (m.y || 0) + 1.6, m.z + Math.cos(a) * 11], look: [m.x, (m.y || 0) + 3.2, m.z], fov: 50, fog: 1 };`,
  })],
  ["bench-sit-park", "Sitting on a park bench", "city", "Characters", "bench,sit,park,relax", city({
    route: "/city?fresh=1&spawn=gallery&holiday=off", seconds: 4,
    before: async (t) => { await t.wait(3000); const b = await t.eval(() => window.__cityBenches.list()[0]); await t.eval((b) => { const p = b.pos || b.at || [b.x, b.y, b.z]; window.__cityWarp(p[0], (p[1] ?? 0) + 0.5, p[2]); }, b); await t.wait(2000); await t.eval(() => window.__cityBenches.sit()); await t.wait(2000); },
    path: orbitPlayer(4, 0.8, 0.3, 0.15, 0.6, 48),
  })],
];
