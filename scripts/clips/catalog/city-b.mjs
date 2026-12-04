/** Vibe City, part B: Cape Vibe, Party Bus, Snow War, Cinema, Opera, Radio, Gallery, Arcade, Golf. */
import { city, view, drift, orbitPlayer, orbitExpr, chase, key, tap, simulate, PRE } from "../lib.mjs";

const HUB = "/city?fresh=1&spawn=hub&holiday=off";

/* Cape Vibe: E at the deck, then seek the launch clock; the launch camera owns the shot. */
const launchAt = (ts, ride = false) => city({
  route: HUB, seconds: 5, own: true,
  before: async (t) => {
    await t.wait(4000);
    const ent = await t.eval(() => window.__cityLaunch.entrance());
    await t.eval(([x, y, z]) => window.__cityWarp(x, y + 0.4, z + 4), ent);
    await t.wait(3000);
    await t.eval((r) => window.__cityLaunch.launch(r), ride);
    await t.wait(1500);
    await t.eval((s) => window.__cityLaunch.seek(s), ts);
    await t.wait(2000);
  },
});

/* Snow War helpers (street z = -20, fortress east at x = 138). */
const E = -Math.PI / 2;
const snow = (phase, warp, cam, extra) => city({
  route: HUB, seconds: 5, own: true,
  before: async (t) => {
    await t.wait(3000);
    await t.eval((p) => { window.__citySnowWar.seek(p); window.__citySnowWar.peace(true); }, phase);
    await t.wait(1500);
    if (warp) for (let k = 0; k < 3; k++) { await t.eval(([w, c]) => { window.__cityWarp(...w); window.__cityCam(...c); }, [warp, cam]); await t.wait(500); }
    if (extra) await extra(t);
  },
  input: async (t, i) => { if (i % 12 === 0 && cam) await t.eval((c) => window.__cityCam(...c), cam); },
});

export const CITY_B = [
  /* ---------------- Cape Vibe ---------------- */
  ["cape-vibe-countdown", "Big Steel countdown on the pad", "city", "Cape Vibe", "rocket,countdown,launch,space", launchAt(6)],
  ["cape-vibe-ignition", "Rocket engines ignite", "city", "Cape Vibe", "rocket,ignition,fire,launch", launchAt(11.4)],
  ["cape-vibe-liftoff-close", "Liftoff from the tower", "city", "Cape Vibe", "rocket,liftoff,launch,space", launchAt(15.5)],
  ["cape-vibe-hot-staging", "Hot staging high above the sea", "city", "Cape Vibe", "rocket,staging,space,explosion", launchAt(25)],
  ["cape-vibe-boostback", "The booster flies back", "city", "Cape Vibe", "rocket,booster,boostback", launchAt(36)],
  ["cape-vibe-chopstick-catch", "Chopstick arms catch the booster", "city", "Cape Vibe", "rocket,catch,chopsticks,tower", launchAt(47)],
  ["cape-vibe-ride-ascent", "Riding the rocket to Mars", "city", "Cape Vibe", "rocket,ride,mars,space", launchAt(18, true)],
  ["cape-vibe-ride-cruise", "Cruising through space to Mars", "city", "Cape Vibe", "rocket,space,mars,stars", launchAt(38, true)],
  ["cape-vibe-mars-landing", "Landing on the Mars pad", "city", "Cape Vibe", "rocket,mars,landing", launchAt(54, true)],

  /* ---------------- The Party Bus ---------------- */
  ["party-bus-dance-floor", "Dancing on the Party Bus roof", "city", "Party Bus", "party bus,dance,ride,roof,day", city({
    route: "/city?fresh=1&spawn=bus&holiday=off", sky: "day", seconds: 5,
    before: async (t) => { await t.wait(8000); await t.eval(() => { if (!window.__cityBus.riding()) window.__cityBus.join(); }); await t.wait(3000); },
    path: `const s = window.__cityBus.state(); const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
      return { player: true, eye: [s.x + fx * 7 + fz * 3, 6.4, s.z + fz * 7 - fx * 3], look: [s.x, 4, s.z], fov: 55, fog: 1 };`,
  })],
  ["party-bus-tour-wide", "The Party Bus touring downtown", "city", "Party Bus", "party bus,tour,drive,aerial", city({
    route: "/city?fresh=1&spawn=bus&holiday=off", sky: "sunset", seconds: 5,
    before: async (t) => { await t.wait(8000); },
    path: `const s = window.__cityBus.state(); const a = s.yaw + 1.2 + t * 0.12;
      return { player: true, eye: [s.x + Math.sin(a) * 26, 14, s.z + Math.cos(a) * 26], look: [s.x, 3, s.z], fov: 50, fog: 1 };`,
  })],
  ["party-bus-confetti", "Confetti cannon on the Party Bus", "city", "Party Bus", "party bus,confetti,celebrate", city({
    route: "/city?fresh=1&spawn=bus&holiday=off", sky: "day", seconds: 4,
    before: async (t) => { await t.wait(8000); await t.eval(() => { if (!window.__cityBus.riding()) window.__cityBus.join(); }); await t.wait(2000); },
    path: `const s = window.__cityBus.state(); const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
      return { player: true, eye: [s.x - fx * 9 + fz * 5, 9, s.z - fz * 9 - fx * 5], look: [s.x, 4.5, s.z], fov: 55, fog: 1 };`,
    input: async (t, i) => { if (i === -2 || i === 40) await t.eval(() => window.__cityBus.confetti()); },
  })],

  /* ---------------- The Snow War ---------------- */
  ["snow-war-overview", "Snow War: the battle from above", "city", "Snow War", "snow war,snow,battle,event,aerial", snow("wave2", [95, 0.2, -20], [38, 0.5, E - 0.35])],
  ["snow-war-frostwing-march", "The Frostwing march down the street", "city", "Snow War", "snow war,frostwing,march,army", city({
    route: HUB, seconds: 5,
    before: async (t) => {
      await t.wait(3000);
      await t.eval(() => { window.__citySnowWar.seek("wave2"); window.__citySnowWar.peace(true); });
      await t.wait(1500);
      await t.eval(() => { const u = window.__citySnowWar.debug().units.sort((a, b) => a.x - b.x)[0] ?? { x: 110 }; window.__clip.lead = u; window.__cityWarp(u.x - 12, 0.2, -16); });
      await t.wait(2000);
    },
    path: `const l = window.__clip.lead; return { player: false, eye: [l.x - 11 - t * 0.6, 1.2, -15.5], look: [l.x + 2, 1.6, -20], fov: 55, fog: 1 };`,
  })],
  ["snow-war-ice-fortress", "The Ice Fortress and the Admiral", "city", "Snow War", "snow war,fortress,ice,admiral", snow("wave3", [128, 0.2, -17], [5, 0.02, E - 0.5])],
  ["snow-war-snowmobile", "Riding a snowmobile", "city", "Snow War", "snow war,snowmobile,ride,vehicle", snow("battle", [-12, 0.2, -23.2], [5, 0.2, Math.PI / 2], async (t) => {
    await t.eval(() => window.__citySnowWar.ride()); await t.wait(1500); await t.page.keyboard.down("KeyW"); await simulate(t, 3000);
  })],
  ["snow-war-throw", "Throwing snowballs at the Frostwing", "city", "Snow War", "snow war,snowball,throw", city({
    route: HUB, seconds: 5,
    before: async (t) => {
      await t.wait(3000);
      await t.eval(() => { window.__citySnowWar.seek("wave2"); window.__citySnowWar.peace(true); });
      await t.wait(1500);
      await t.eval(() => { const u = window.__citySnowWar.debug().units.filter((u) => !u.down).sort((a, b) => a.x - b.x)[0] ?? { x: 110 }; window.__clip.lead = u; window.__cityWarp(u.x - 10, 0.2, -20); window.__cityCam(4, 0.1, -Math.PI / 2); });
      await t.wait(2500);
    },
    path: `const l = window.__clip.lead; return { player: true, eye: [l.x - 14, 2.0, -17.2], look: [l.x - 3, 1.2, -20], fov: 52, fog: 1 };`,
    input: async (t, i) => {
      if (i >= -6 && i % 8 === 0) await t.eval(() => { const u = window.__citySnowWar.debug().units.filter((u) => !u.down).sort((a, b) => a.x - b.x)[0]; if (u) window.__citySnowWar.throwAt(u.x, 1.1, u.z); });
    },
  })],

  /* ---------------- Vibe Cinema (two floors) ---------------- */
  ["cinema-exterior", "The Vibe Cinema", "city", "Vibe Cinema", "cinema,movies,building", view([112, 8, 186], [147, 9, 158], 55, { route: "/city?fresh=1&spawn=cinema" })],
  ["cinema-lobby", "The cinema lobby with popcorn", "city", "Vibe Cinema", "cinema,lobby,popcorn,inside", view([148.0, 1.7, 160], [156, 3.6, 158], 75, { route: "/city?fresh=1&spawn=cinema", push: 0.2 })],
  ["cinema-kai-theater", "Kai Mielke Theater, a film on the big screen", "city", "Vibe Cinema", "cinema,theater,screen,film,kai", view([157.5, 4.2, 151.5], [172, 3.6, 162], 72, { route: "/city?fresh=1&spawn=cinema" })],
  ["cinema-upstairs", "Screen 2 upstairs", "city", "Vibe Cinema", "cinema,theater,screen", view([148.2, 11.2, 156.0], [155.5, 11, 149], 75, { route: "/city?fresh=1&spawn=cinema2" })],
  ["cinema-sit-watch", "Taking a seat to watch a film", "city", "Vibe Cinema", "cinema,sit,watch,film", city({
    route: "/city?fresh=1&spawn=cinema", seconds: 5, own: true,
    before: async (t) => { await t.wait(4000); await t.eval(() => window.__cityCinema.sit()); await t.wait(3000); },
  })],

  /* ---------------- Opera House ---------------- */
  ["opera-harbour", "The Opera House over the harbour", "city", "Opera House", "opera,building,harbour,landmark", view([30, 34, 345], [-60, 10, 258], 50, { route: "/city?fresh=1&spawn=opera&holiday=off", slide: 8 })],
  ["opera-causeway", "Walking up to the Opera House", "city", "Opera House", "opera,causeway,walk", view([-60, 4.5, 196], [-60, 16, 262], 60, { route: "/city?fresh=1&spawn=opera&holiday=off", push: 0.25 })],
  ["opera-performance", "A night at the opera", "city", "Opera House", "opera,performance,music,stage,inside", city({
    route: "/city?fresh=1&spawn=opera&holiday=off", seconds: 5, own: true,
    before: async (t) => { await t.wait(4000); await t.eval(() => window.__cityOpera.sit()); await t.wait(3000); },
  })],

  /* ---------------- Vibe Radio (-240, 240) ---------------- */
  ...(() => {
    const C = [-240, 240]; const at = (x, y, z) => [C[0] + x, y, C[1] + z]; const R = "/city?fresh=1&spawn=radio&holiday=off";
    return [
      ["radio-station-aerial", "VIBE FM radio station", "city", "Vibe Radio", "radio,station,building,aerial", view(at(45, 38, -45), at(-4, 4, 2), 52, { route: R, slide: 6 })],
      ["radio-boardwalk", "Boardwalk to the radio station", "city", "Vibe Radio", "radio,boardwalk,walk", view([-178, 3.4, 178], at(4, 4, -4), 58, { route: R, push: 0.25 })],
      ["radio-studio", "Inside the radio studio", "city", "Vibe Radio", "radio,studio,inside,dj", view(at(3, 3.9, 3.5), at(-6, 3.6, -0.5), 66, { route: R })],
      ["radio-mast", "The radio mast", "city", "Vibe Radio", "radio,mast,tower", view(at(10, 3, 20), at(-15, 30, 9), 62, { route: R })],
    ];
  })(),

  /* ---------------- Vibe Gallery ---------------- */
  ["gallery-front", "The Vibe Gallery", "city", "Vibe Gallery", "gallery,art,building", view([150, 4, 176], [133, 4, 160], 60, { route: "/city?fresh=1&spawn=gallery" })],
  ["gallery-walls", "Paintings on the gallery walls", "city", "Vibe Gallery", "gallery,art,paintings,inside,kai", view([126, 2.4, 153], [107, 3, 158], 70, { route: "/city?fresh=1&spawn=gallery", push: 0.2 })],
  ["gallery-north-wall", "Gallery north wall", "city", "Vibe Gallery", "gallery,art,paintings,inside", view([120, 2.4, 158.8], [120, 3, 147], 70, { route: "/city?fresh=1&spawn=gallery", slide: 4 })],

  /* ---------------- Vibe Arcade ---------------- */
  ["arcade-front", "The Vibe Arcade", "city", "Vibe Arcade", "arcade,neon,building", view([-2, 9, 14], [27, 4, 0], 55, { route: HUB })],
  ["arcade-hall", "Inside the neon arcade hall", "city", "Vibe Arcade", "arcade,neon,games,inside", view([29.5, 5.5, -10], [46, 0.5, 4], 70, { route: HUB, slide: 3 })],
  ["arcade-hall-2", "Arcade cabinets glowing", "city", "Vibe Arcade", "arcade,cabinets,neon,inside", view([29.5, 5.5, 10], [48, 0.5, -3], 70, { route: HUB, slide: 3 })],

  /* ---------------- Mini golf ---------------- */
  ["golf-mini-putt", "Mini golf putt", "city", "Mini Golf", "golf,mini golf,putt,sport", city({
    route: HUB, seconds: 5, own: true,
    before: async (t) => {
      await t.wait(4000);
      const ent = await t.eval(() => window.__cityGolf.entrance());
      await t.eval(([x, y, z]) => window.__cityWarp(x, y + 0.4, z), ent);
      await t.wait(2500);
      await t.eval(() => window.__cityGolf.start());
      await t.wait(3000);
    },
    input: async (t, i) => { if (i === 0) await t.eval(() => { const s = window.__cityGolf.state(); const b = s.ball, h = s.cup || s.hole_at || null; const a = h ? Math.atan2(h[0] - b[0], h[2] - b[2]) : 0; window.__cityGolf.putt(a, 0.55); }); },
  })],
];
