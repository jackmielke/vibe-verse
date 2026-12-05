/** Vibe City, part A: the Circus, the Airport, the Ashram, the Zoo. */
import { city, view, drift, orbitPlayer, orbitExpr, chase, key, tap, simulate, PRE } from "../lib.mjs";

/* ---------------- The Vibe Circus (centre 285, 100) ---------------- */
const CA = [285, 100], CGY = 2.8;
const cat = (x, y, z) => [CA[0] + x, y + CGY - 1.6, CA[1] + z];
const ct = (x, y, z) => cat(12 + x, y, z);
const CR = "/city?fresh=1&spawn=circus&holiday=off";
const trick = (name, eye, look, fov = 55, lead = 0) => city({
  route: CR, warp: ct(-9, 2, 1), seconds: 5,
  before: async (t) => { await t.wait(1500); await t.eval(() => window.__cityCircus.settle(6)); },
  path: drift(eye, look, fov, { push: 0.1, slide: 1.2, secs: 5, player: false }),
  input: async (t, i) => { if (i === -PRE + lead) await t.eval((n) => window.__cityCircus.trick(n), name); },
});
const ride = (beast, steer) => city({
  route: CR, seconds: 5,
  before: async (t) => {
    await t.wait(1500);
    await t.eval(() => window.__cityCircus.settle(6));
    const b = await t.eval((k) => window.__cityCircus.beasts()[k], beast === "lion" ? 0 : 1);
    await t.eval(([x, z, y]) => window.__cityWarp(x + 1.5, y, z), [b.x, b.z, CGY + 0.4]);
    await t.wait(2500);
    await t.eval((k) => window.__cityCircus.mount(k), beast);
    await t.wait(3000);
  },
  path: orbitPlayer(beast === "lion" ? 5 : 7, beast === "lion" ? 1.8 : 3, 0.8, 0.25, 1, 52),
  input: async (t, i) => { if (i % 6 === 0) await t.eval(([s]) => window.__cityCircus.rideSim(0.25, { throttle: 1, steer: s, jump: false, run: true }), [steer]); },
});

export const CITY_A = [
  ["circus-aerial", "The Vibe Circus island from the air", "city", "Vibe Circus", "circus,big top,island,aerial", view(cat(-95, 60, 70), cat(4, 2, 0), 50, { route: CR, slide: 8 })],
  ["circus-midway", "Walking the circus midway", "city", "Vibe Circus", "circus,midway,carnival", view(cat(-42, 4, 8), cat(-6, 4, -3), 60, { route: CR, push: 0.25 })],
  ["circus-big-top-inside", "Inside the big top", "city", "Vibe Circus", "circus,big top,inside,ring", view(ct(-17, 6.5, 6), ct(1, 3, -1), 70, { route: CR, slide: 3 })],
  ["circus-night", "The big top lit up at night", "city", "Vibe Circus", "circus,night,lights", view(cat(-60, 14, 40), cat(6, 6, 0), 55, { route: CR, sky: "night", slide: 6 })],
  ["circus-lion-fire-hoop", "Sir Pounce leaps the fire hoop", "city", "Vibe Circus", "circus,lion,fire hoop,trick,animal", trick("hoop", ct(-8, 3.2, 7.5), ct(-4.8, 2.6, 0), 50)],
  ["circus-elephant-drum", "Peanut the elephant stands on the drum", "city", "Vibe Circus", "circus,elephant,drum,trick,animal", trick("drum", ct(-7, 4, -6), ct(0, 3, 0), 55)],
  ["circus-elephant-spray", "Peanut sprays the crowd", "city", "Vibe Circus", "circus,elephant,water,spray,trick", trick("spray", ct(-6, 3.5, 3), ct(1, 3, 9), 60)],
  ["circus-lion-roar", "Sir Pounce roars", "city", "Vibe Circus", "circus,lion,roar,trick,animal", trick("roar", ct(-1, 2.2, -6.5), ct(0, 1.5, 0), 55)],
  ["circus-ovation", "Standing ovation in the big top", "city", "Vibe Circus", "circus,crowd,ovation,cheer", city({
    route: CR, warp: ct(-9, 2, 1), seconds: 4,
    before: async (t) => { await t.wait(1500); await t.eval(() => window.__cityCircus.settle(6)); },
    path: drift(ct(-17, 6.5, 6), ct(1, 4, -1), 70, { slide: 3, player: false }),
    input: async (t, i) => { if (i === -PRE) await t.eval(() => window.__cityCircus.ovation()); },
  })],
  ["circus-ride-lion", "Riding the lion round the ring", "city", "Vibe Circus", "circus,lion,ride,mount,animal", ride("lion", 0.3)],
  ["circus-ride-elephant", "Riding Peanut the elephant", "city", "Vibe Circus", "circus,elephant,ride,mount,animal", ride("elephant", 0.2)],
  ["circus-balloon-blades", "Balloon Blades knife throw", "city", "Vibe Circus", "circus,knife,balloons,minigame,first person", city({
    route: CR, warp: cat(-24, 2, -9.6), seconds: 5, own: true,
    before: async (t) => {
      await t.wait(2500);
      await t.page.keyboard.press("KeyE");
      await t.wait(3500);
    },
    input: async (t, i) => {
      if (i >= -4 && i % 12 === 0) await t.eval((k) => {
        const bl = (window.__cityCircus.balloons() || []).filter((b) => !b.popped);
        const e = window.__cityCircus.eye();
        const b = bl[(k * 5) % Math.max(1, bl.length)];
        if (b && e) { const v = [b.x - e[0], b.y - e[1], b.z - e[2]]; const n = Math.hypot(...v); window.__cityCircus.throwRay(e, [v[0] / n, v[1] / n, v[2] / n]); }
      }, Math.floor(i / 12) + 1);
    },
  })],

  /* ---------------- Vibe Airport (NW shore, sky terminal at GY 42) ---------------- */
  ["airport-aerial", "Vibe Airport from the air", "city", "Vibe Airport", "airport,runway,aerial,sky", view([-10, 150, -240], [-135, 20, -465], 55, { route: "/city?fresh=1&spawn=airport", slide: 10 })],
  ["airport-floating-underside", "Under the floating sky airport", "city", "Vibe Airport", "airport,floating,sky island", view([-20, 14, -330], [-136, 26, -466], 55, { route: "/city?fresh=1&spawn=airport", slide: 6 })],
  ["airport-check-in", "The check-in hall", "city", "Vibe Airport", "airport,check in,terminal,inside", view([-108, 45.2, -423], [-92, 45.8, -438], 66, { route: "/city?fresh=1&spawn=airport", push: 0.2 })],
  ["airport-security", "Airport security", "city", "Vibe Airport", "airport,security,funny,terminal", view([-110, 46.5, -440], [-90, 43.2, -455], 66, { route: "/city?fresh=1&spawn=airport", push: 0.2 })],
  ["airport-duty-free", "Duty free shopping", "city", "Vibe Airport", "airport,shop,duty free", view([-97, 45, -462], [-84, 43.5, -472], 64, { route: "/city?fresh=1&spawn=airport", push: 0.2 })],
  ["airport-gate", "At the gate", "city", "Vibe Airport", "airport,gate,plane", view([-100, 45.2, -497], [-125, 45, -482], 64, { route: "/city?fresh=1&spawn=airport", push: 0.15 })],
  ["airport-runway", "Down the runway", "city", "Vibe Airport", "airport,runway,plane", view([-188, 64, -350], [-188, 42, -520], 58, { route: "/city?fresh=1&spawn=airport", push: 0.3 })],
  ["airport-shuttle-landing", "Space shuttle lands at the airport", "city", "Vibe Airport", "airport,space shuttle,shuttle,landing,flying", city({
    route: "/city?fresh=1&spawn=airport", seconds: 5,
    before: (t) => t.eval(() => window.__cityAirport.shuttle(18)),
    input: (t, i) => t.eval((i) => window.__cityAirport.shuttle(18 + Math.max(0, i) / 24), i),
    path: `const g = window.__cityAirport.state().show || window.__clip.g || [-188, 52, -700]; window.__clip.g = g; const s = t;
      return { player: false, eye: [g[0] + 30 - s * 3, g[1] + 6, g[2] + 26], look: g, fov: 45, fog: 1 };`,
  })],
  ...[
      ["airport-shuttle-carrier", "Shuttle riding the carrier jet", 126, [250, 45, 760], [192, 16, 680]],
      ["airport-shuttle-catapult", "Shuttle catapult launch", 134, [240, 30, 480], [194, 18, 540]],
      ["airport-shuttle-leaving", "The shuttle leaving", 52, [-140, 48, -600], [-188, 52, -560]]]
    .map(([id, title, ts, eye, look]) => [id, title, "city", "Vibe Airport", "airport,space shuttle,shuttle,launch,flying", city({
      route: "/city?fresh=1&spawn=airport", warp: [eye[0], Math.max(2, eye[1] - 5), eye[2]], seconds: 5,
      before: (t) => t.eval((s) => window.__cityAirport.shuttle(s), ts),
      input: (t, i) => t.eval(([s, i]) => window.__cityAirport.shuttle(s + Math.max(0, i) / 24), [ts, i]),
      path: drift(eye, look, 55, { push: 0.08, slide: 3, secs: 5, player: false }),
    })]),
  ...[["airport-flight-boarding", "Boarding a Vibe Air flight", 1.5, "boarding,plane,flight"],
      ["airport-flight-taxi", "Taxiing out to the runway", 12, "plane,taxi,flight"],
      ["airport-flight-takeoff", "Vibe Air takes off", 25.5, "plane,takeoff,flight"],
      ["airport-flight-climb", "Climbing out over the city", 33, "plane,climb,flight,aerial"],
      ["airport-flight-window-seat", "Window seat view", 45, "plane,window,flight,inside"]]
    .map(([id, title, ts, tags]) => [id, title, "city", "Vibe Airport", `airport,${tags}`, city({
      route: "/city?fresh=1&spawn=airport&holiday=off", warp: [-106.5, 42.2, -484], seconds: 5, own: true,
      before: async (t) => {
        await t.wait(2000);
        await t.eval(() => window.__cityAirport.board(0, false));
        await t.wait(1500);
        await t.eval((s) => window.__cityAirport.seek(s), ts);
        await t.wait(1500);
      },
    })]),

  /* ---------------- Vibe Ashram (140, 252) ---------------- */
  ...(() => {
    const A = [140, 252];
    const at = (x, y, z) => [A[0] + x, y, A[1] + z];
    const R = "/city?fresh=1&spawn=ashram&holiday=off";
    const act = (spot, eye, look, extra) => city({
      route: R, warp: at(...spot), seconds: 5,
      before: async (t) => { await t.wait(2500); await t.eval(() => window.__cityAshram.act()); await t.wait(4000); if (extra) await extra(t); },
      path: drift(eye, look, 55, { push: 0.1, slide: 1.5, secs: 5, player: true }),
    });
    return [
      ["ashram-aerial", "The Vibe Ashram yoga island", "city", "Vibe Ashram", "ashram,yoga,island,aerial,calm", view(at(-55, 48, -70), at(0, 2, 2), 50, { route: R, slide: 8 })],
      ["ashram-causeway", "Down the causeway to the ashram", "city", "Vibe Ashram", "ashram,causeway,walk,calm", view(at(0, 3.6, -62), at(0, 4, -30), 58, { route: R, push: 0.3 })],
      ["ashram-pool", "The reflecting pool", "city", "Vibe Ashram", "ashram,pool,water,calm", view(at(0, 3.4, -31), at(0, 3, 14), 60, { route: R })],
      ["ashram-hall", "Inside the yoga hall", "city", "Vibe Ashram", "ashram,hall,inside,yoga", view(at(-10, 4.6, 9), at(2, 3.2, 22), 64, { route: R })],
      ["ashram-bodhi-tree", "The Bodhi tree", "city", "Vibe Ashram", "ashram,tree,bodhi,calm", view(at(9, 3.4, -14), at(21, 5, -4), 60, { route: R })],
      ["ashram-zen-garden", "The zen garden", "city", "Vibe Ashram", "ashram,zen garden,calm", view(at(-12, 4.2, 6), at(-21, 2, -4), 58, { route: R })],
      ["ashram-night", "The ashram at night", "city", "Vibe Ashram", "ashram,night,candles,calm", view(at(-55, 30, -60), at(0, 2, 2), 50, { route: R, sky: "night", slide: 6 })],
      ["ashram-yoga-class", "Joining the yoga class", "city", "Vibe Ashram", "ashram,yoga,class,pose", act([-2.5, 3.2, 12], at(-7, 5, 6), at(-2.5, 3.6, 12))],
      ["ashram-meditate", "Meditating under the Bodhi tree", "city", "Vibe Ashram", "ashram,meditate,sit,calm", act([21 + Math.cos(Math.PI / 2) * 4.4, 3, -4 + Math.sin(Math.PI / 2) * 4.4], at(15, 4.4, -6), at(21, 3.4, 0))],
      ["ashram-singing-bowl", "Ringing the singing bowl", "city", "Vibe Ashram", "ashram,bowl,sound,calm", act([-6.6, 2.6, 2.2], at(-10, 4, 6), at(-6.6, 3, 2.2))],
      ["ashram-float-candle", "Floating a candle on the pool", "city", "Vibe Ashram", "ashram,candle,pool,calm", act([4.6, 2.6, -10], at(0, 4, -16), at(4.6, 2.6, -8))],
    ];
  })(),

  /* ---------------- Vibe Zoo safari (300, -160) ---------------- */
  ...(() => {
    const A = [300, -160];
    const at = (x, y, z) => [A[0] + x, y, A[1] + z];
    const R = "/city?fresh=1&spawn=zoo&golden&holiday=off";
    const herd = (sp, r, h) => city({
      route: R, seconds: 5,
      before: async (t) => { await t.wait(3000); const a = await t.eval((sp) => window.__cityZoo.animals().find((x) => x.species === sp), sp); const c = a.at[0]; await t.eval((c) => window.__cityWarp(c[0] + 12, 3, c[1] + 12), c); await t.wait(2500); },
      path: `const hs = window.__cityZoo.animals().find((x) => x.species === "${sp}"); const n = hs.at.length; let cx = 0, cz = 0; for (const q of hs.at) { cx += q[0] / n; cz += q[1] / n; }
        window.__clip.c = window.__clip.c || [cx, cz]; const c = window.__clip.c; c[0] += (cx - c[0]) * 0.05; c[1] += (cz - c[1]) * 0.05; const a = 0.7 + t * 0.1;
        return { player: false, eye: [c[0] + Math.sin(a) * ${r}, ${h}, c[1] + Math.cos(a) * ${r}], look: [c[0], 1.5, c[1]], fov: 50, fog: 1 };`,
    });
    return [
      ["zoo-aerial", "The safari island from the air", "city", "Vibe Zoo", "zoo,safari,animals,aerial", view(at(-110, 70, 70), at(0, 0, -5), 50, { route: R, slide: 8 })],
      ["zoo-gate", "The safari gate", "city", "Vibe Zoo", "zoo,safari,gate", view(at(-92, 4.5, 20), at(-60, 5, 20), 55, { route: R, push: 0.25 })],
      ["zoo-giraffes", "Giraffes", "city", "Vibe Zoo", "zoo,giraffe,animals", view(at(-46, 5, -16), at(-28, 3.5, -34), 55, { route: R })],
      ["zoo-waterhole", "The waterhole", "city", "Vibe Zoo", "zoo,waterhole,animals,elephant", view(at(-18, 6, -50), at(4, 1.5, -30), 55, { route: R })],
      ["zoo-lions", "The lion pride", "city", "Vibe Zoo", "zoo,lion,animals", herd("lion", 16, 7)],
      ["zoo-zebras", "Zebras on the plains", "city", "Vibe Zoo", "zoo,zebra,animals,plains", herd("zebra", 18, 7)],
      ["zoo-elephants", "Elephants", "city", "Vibe Zoo", "zoo,elephant,animals", herd("elephant", 20, 8)],
      ["zoo-rhinos", "Rhinos", "city", "Vibe Zoo", "zoo,rhino,animals", herd("rhino", 16, 7)],
      ["zoo-hippos", "Hippos", "city", "Vibe Zoo", "zoo,hippo,animals,water", herd("hippo", 16, 7)],
      ["zoo-flamingos", "Flamingos", "city", "Vibe Zoo", "zoo,flamingo,birds,pink", herd("flamingo", 13, 6)],
      ["zoo-ostriches", "Ostriches", "city", "Vibe Zoo", "zoo,ostrich,birds", herd("ostrich", 14, 6)],
      ["zoo-golden-animal", "The rare golden animal", "city", "Vibe Zoo", "zoo,golden,rare,animals", city({
        route: R, seconds: 4,
        before: async (t) => { await t.wait(3000); const g = await t.eval(() => window.__cityZoo.golden()); await t.eval((g) => { window.__clip.g = g; const p = g?.at ?? [300, 2, -160]; window.__cityWarp(p[0] + 8, 3, p[2] + 8); }, g); await t.wait(2500); },
        path: `const g = window.__cityZoo.golden(); const p = (g && g.at) || [300, 2, -160]; const a = 0.8 + t * 0.15;
          return { player: false, eye: [p[0] + Math.sin(a) * 11, p[1] + 5, p[2] + Math.cos(a) * 11], look: [p[0], p[1] + 1.8, p[2]], fov: 50, fog: 1 };`,
      })],
      ["zoo-jeep-safari", "Riding the safari jeep", "city", "Vibe Zoo", "zoo,jeep,safari,ride,animals", city({
        route: R, seconds: 5, own: true,
        before: async (t) => {
          await t.wait(3000);
          const j = await t.eval(() => window.__cityZoo.jeep());
          await t.eval(([x, z]) => window.__cityWarp(x + 300 - 2, 2.2, z - 160), [j.mine.x, j.mine.z]);
          await t.wait(2500);
          await t.page.keyboard.press("KeyE");
          await t.wait(3000);
          await t.eval(() => window.__cityZoo.seekRide(0.2));
          await t.wait(4000);
        },
      })],
    ];
  })(),
];
