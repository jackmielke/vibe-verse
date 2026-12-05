/**
 * Every world that is not Vibe City, plus Vibe City's sky spawns
 * (Vibe Island, Powder Peak, the Moon, Vibe Star) and the extra
 * moments inside worlds the cards already cover.
 */
import { city, view, drift, orbitPlayer, simulate, key, PRE, world } from "../lib.mjs";
import { PLANS as CARDS } from "../../film/plans.mjs";

const cap = (p, s = 5) => ({ ...p, seconds: Math.min(p.seconds ?? 4, s) });

/** Hold keys from the preroll, drag the view slowly so it pans. */
/** Press a start button by its label (a menu before the world draws), then let it load. */
const press = async (t, start) => { if (!start) return; await t.page.getByRole("button", { name: start }).first().click({ timeout: 60000 }); await t.wait(10000); };
const walk = (route, { keys = ["w"], turn = 4, warmup = 15000, click = true, ready, setup, start } = {}) => world({
  route, warmup, ready,
  setup: async (t) => { await press(t, start); if (click) await t.click(); if (setup) await setup(t); },
  input: async (t, i) => { if (i === -24) await t.hold(...keys); if (i >= -24 && turn) await t.look(turn, 0, true); },
});
/** Open a self-playing ?shot route (optionally holding keys). */
const shot = (route, { hold = [], warmup = 12000, click = true, ready, setup, start } = {}) => world({
  route, warmup, ready,
  setup: async (t) => { await press(t, start); if (click) await t.click(); if (setup) await setup(t); },
  input: async (t, i) => { if (i === -24 && hold.length) await t.hold(...hold); },
});

/* The Magician: enter, then cast a spell and let it land. */
const spell = (words, { before = "make it day", hold = [], at = 0 } = {}) => world({
  route: "/magician", warmup: 2000, seconds: 5,
  setup: async (t) => {
    await t.page.getByRole("button", { name: /enter (the valley|hoshimura)/i }).click({ timeout: 90000 });
    await t.page.waitForFunction(() => Boolean(window.__magician), null, { timeout: 90000 });
    await t.wait(6000);
    if (before) { await t.eval((b) => window.__magician.cast(b), before); await t.eval(() => window.__magician.settle(8)); }
  },
  input: async (t, i) => {
    if (i === -24 && hold.length) await t.hold(...hold);
    if (i === at) await t.eval((w) => window.__magician.cast(w), words);
  },
});

/* Vibe Lofts: the apartment. */
const apt = (fn, { route = "/apartment?net=off", seconds = 5, input } = {}) => world({
  route, warmup: 20000, seconds,
  storage: { "apartment.hinted": "1", "vibe.guestName": "Jack" },
  ready: () => !!window.__apt,
  setup: async (t) => { await t.wait(8000); await t.eval(fn); await t.wait(1500); },
  input,
});

const ISLAND = "/city?fresh=1&spawn=island&holiday=off";

export const WORLDS = [
  /* ---------------- Card plans not yet in the library ---------------- */
  ["agentocracy-island", "Agentocracy cardboard island", "agentocracy", "Agentocracy", "cardboard,island,agents,ai", cap(CARDS.agentocracy)],
  ["beck-road-walk", "Walking Beck Road", "beck-road", "Beck Road", "neighbourhood,island,walk", cap(CARDS["beck-road"])],
  ["dunes-sandboard", "Sandboarding the Dune Sea", "dunes", "The Dune Sea", "sandboard,desert,sunset,dunes", cap(CARDS.dunes)],
  ["splash-royale-soak", "Splash Royale water fight", "splash-royale", "Splash Royale", "water gun,battle royale,island,soaker", cap(CARDS["splash-royale"])],
  ["goggles-swim", "The Half-Blind Triathlon swim", "goggles", "The Half-Blind Triathlon", "swim,lake,triathlon", cap(CARDS.goggles)],

  /* ---------------- The Magician ---------------- */
  ["magician-rain", "Make it rain in the valley", "magician", "The Magician", "magic,spell,rain,weather,japan", spell("make it rain")],
  ["magician-snow", "Make it snow", "magician", "The Magician", "magic,spell,snow,weather", spell("make it snow")],
  ["magician-storm", "Summon a lightning storm", "magician", "The Magician", "magic,spell,storm,lightning", spell("summon a thunderstorm")],
  ["magician-aurora", "Paint an aurora in the sky", "magician", "The Magician", "magic,spell,aurora,night,sky", spell("show me the aurora", { before: "make it night" })],
  ["magician-night-lanterns", "Night and floating lanterns", "magician", "The Magician", "magic,lanterns,night,wish", spell("float some lanterns", { before: "make it night" })],
  ["magician-cherry-blossoms", "Grow a cherry blossom tree", "magician", "The Magician", "magic,cherry blossom,tree,grow", spell("plant a cherry blossom tree")],
  ["magician-ufo", "Summon a UFO", "magician", "The Magician", "magic,ufo,alien,funny", spell("summon a ufo")],
  ["magician-sunset", "Turn the valley to sunset", "magician", "The Magician", "magic,sunset,sky,japan", spell("make it sunset")],
  ["magician-fog", "Roll in the fog", "magician", "The Magician", "magic,fog,weather,spooky", spell("make it foggy")],
  ["magician-flood", "Flood the valley", "magician", "The Magician", "magic,flood,water", spell("flood the valley")],
  ["magician-become-pug", "Vibey turns into a pug", "magician", "The Magician", "magic,vibey,pug,transform,funny", spell("turn into a pug", { hold: [] })],
  ["magician-zombie-tag", "Zombie Tag in the valley", "magician", "The Magician", "tag,zombie,game,village", spell("start zombie tag", { hold: ["w"] })],

  /* ---------------- Vibe Lofts ---------------- */
  ["apartment-hang-out", "Hanging out in your loft at sunset", "apartment", "Vibe Lofts", "apartment,home,loft,sunset,city view", apt(() => { window.__apt.teleport(0.6, 2.4, Math.PI - 0.4); window.__apt.view(0.35, 0.2, 3.8); }, {
    input: async (t, i) => { if (i % 4 === 0) await t.eval((i) => window.__apt.view(0.35 + i * 0.004, 0.2, 3.8), i); },
  })],
  ["apartment-dollhouse", "Decorating in dollhouse view", "apartment", "Vibe Lofts", "apartment,decorate,dollhouse,furniture", apt(() => { window.__apt.mode("decorate"); window.__apt.view(0.35, 0.92, 12.5); }, {
    input: async (t, i) => { if (i % 3 === 0) await t.eval((i) => window.__apt.view(0.35 + i * 0.006, 0.92, 12.5), i); if (i === 20) await t.eval(() => window.__apt.add("arcade")); if (i === 60) await t.eval(() => window.__apt.add("fish_tank")); },
  })],
  ["apartment-walk-in", "Walking into your apartment", "apartment", "Vibe Lofts", "apartment,home,enter,walk", apt(() => { window.__apt.mode("walk"); window.__apt.teleport(1.5, -2.6, 0); window.__apt.view(Math.PI, 0.25, 4.2); }, {
    input: async (t, i) => { if (i === -24) await t.hold("w"); },
  })],
  ["apartment-night-party", "Party lights in the loft at night", "apartment", "Vibe Lofts", "apartment,party,night,lights,dance", apt(() => { const a = window.__apt.state(); a.style = "party"; a.time = "night"; window.__apt.replace(a); window.__apt.teleport(0.4, 2.3, Math.PI - 0.5); window.__apt.view(0.5, 0.25, 4.2); }, {
    input: async (t, i) => { if (i % 4 === 0) await t.eval((i) => window.__apt.view(0.5 + i * 0.004, 0.25, 4.2), i); },
  })],
  ["apartment-snow-view", "Snow over the city from the loft", "apartment", "Vibe Lofts", "apartment,snow,window,view", apt(() => { const a = window.__apt.state(); a.view = "snow"; window.__apt.replace(a); window.__apt.teleport(1.5, -2.6, 0); window.__apt.view(0, 0.05, 2.2); })],

  /* ---------------- Vibe Island (sky spawn in /city) ---------------- */
  ["island-arrival", "Landing on Vibe Island", "island", "Vibe Island", "island,sky island,floating", city({
    route: ISLAND, seconds: 5, before: async (t) => { await t.wait(4000); },
    path: `const p = window.__cityPos().p; const a = 2.0 + t * 0.06; return { player: true, eye: [p[0] + Math.sin(a) * 70, p[1] + 30, p[2] + Math.cos(a) * 70], look: [p[0], p[1] - 4, p[2]], fov: 52, fog: 1 };`,
  })],
  ["island-walk-plaza", "Walking Vibe Island's plaza", "island", "Vibe Island", "island,plaza,walk", city({
    route: ISLAND, seconds: 5, own: true, before: async (t) => { await t.wait(4000); await t.eval(() => window.__cityCam(6, 0.2, 0.3)); },
    input: async (t, i) => { if (i === -PRE) await t.page.keyboard.down("KeyW"); if (i % 12 === 0) await t.eval((i) => window.__cityCam(6, 0.2, 0.3 + i * 0.004), i); },
  })],
  ["island-jump-off", "Jumping off the edge of Vibe Island", "island", "Vibe Island", "island,jump,fall,skydive", city({
    route: ISLAND, seconds: 5, before: async (t) => { await t.wait(4000); await t.eval(() => { const p = window.__cityPos().p; window.__cityWarp(p[0] + 60, p[1] + 10, p[2]); }); await t.wait(800); },
    path: orbitPlayer(6, 2, 1, 0.15, 0, 60),
  })],

  /* ---------------- Powder Peak, the Moon, Vibe Star ---------------- */
  ["ski-powder-peak", "Powder Peak ski slopes", "ski", "Powder Peak", "ski,snow,mountain,slopes", city({
    route: "/city?fresh=1&spawn=ski&holiday=off", sky: "sunset", seconds: 5, before: async (t) => { await t.wait(4000); },
    path: `const p = window.__cityPos().p; const a = 0.5 + t * 0.07; return { player: true, eye: [p[0] + Math.sin(a) * 40, p[1] + 18, p[2] + Math.cos(a) * 40], look: [p[0], p[1], p[2]], fov: 55, fog: 0 };`,
  })],
  ["ski-downhill", "Skiing down Powder Peak", "ski", "Powder Peak", "ski,downhill,snow", city({
    route: "/city?fresh=1&spawn=ski&holiday=off", sky: "sunset", seconds: 5, own: true, before: async (t) => { await t.wait(4000); await t.page.keyboard.down("KeyW"); await simulate(t, 2000); },
    input: async (t, i) => { if (i === -PRE) await t.page.keyboard.down("KeyW"); },
  })],
  ["moon-landing", "On the Moon", "moon", "The Moon", "moon,space,flag,low gravity", city({
    route: "/city?fresh=1&spawn=moon&holiday=off", seconds: 5, before: async (t) => { await t.wait(4000); },
    path: orbitPlayer(28, 10, 0.4, 0.1, -2, 55),
  })],
  ["moon-jump", "Low-gravity moon jump", "moon", "The Moon", "moon,jump,low gravity,space", city({
    route: "/city?fresh=1&spawn=moon&holiday=off", seconds: 5, before: async (t) => { await t.wait(4000); },
    path: orbitPlayer(8, 1.5, 0.4, 0.12, 0.8, 55),
    input: async (t, i) => { if (i === -4) await key("Space")(t); if (i === 0) await key("Space", false)(t); },
  })],
  ["vibe-star", "Up at Vibe Star", "vibestar", "Vibe Star", "star,sky,view,night", city({
    route: "/city?fresh=1&spawn=vibestar&holiday=off", sky: "night", seconds: 5, before: async (t) => { await t.wait(4000); },
    path: orbitPlayer(10, 2, 0.2, 0.1, 0.5, 58),
  })],

  /* ---------------- Other worlds ---------------- */
  ["horizon-garden", "Horizon Garden monuments at dawn", "horizon", "Horizon Garden", "island,dawn,monuments,calm", walk("/horizon", { warmup: 45000 })],
  ["venus-rising", "Venus Rising: off the mass driver", "venus", "Venus Rising", "venus,space,launch,clouds", walk("/venus", { warmup: 20000 })],
  ["conservatory", "The Conservatory glasshouse in the rain", "conservatory", "The Conservatory", "glasshouse,rain,plants,calm", walk("/conservatory", { warmup: 20000, start: /go in/i })],
  ["better-fortnite", "Better Fortnite build fight", "better-fortnite", "Better Fortnite", "battle royale,build,grapple", walk("/better-fortnite", { warmup: 25000 })],
  ["volt-volley", "Volt Volley neon paddle duel", "volley", "Volt Volley", "paddle,neon,two player", shot("/volt-volley?shot")],
  ["solitaire", "Solitaire cards flying home", "solitaire", "Solitaire", "cards,solitaire,classic", shot("/solitaire?shot")],
  ["flag-war", "Flag War: every flag moves at once", "flag-war", "Flag War", "strategy,flags,islands", shot("/flag-war?shot")],
  ["blue-angels", "Blue Angels formation over Seattle", "blue-angels", "Blue Angels", "jets,formation,flying,seattle", walk("/blue-angels", { warmup: 25000, keys: [] })],
  ["thalassa-harbour", "Thalassa harbour town", "thalassa", "Thalassa", "harbour,town,greek,sea", walk("/thalassa", { warmup: 20000, start: /enter the harbour/i })],
  ["vibeverse-orbit", "The Vibeverse from orbit", "vibeverse", "The Vibeverse", "space,stars,orbit,ship", walk("/vibeverse", { warmup: 20000 })],
  ["empyrean-glass-city", "The Empyrean glass city", "empyrean", "The Empyrean", "glass city,sky,frozen lake", shot("/empyrean?shot", { warmup: 20000 })],
  ["airship-pathfinder", "Pathfinder airship over the bay", "airship", "Pathfinder", "airship,zeppelin,sunset,bay", walk("/airship", { warmup: 20000, keys: [], start: /cast off/i })],
  ["duck-on-my-head", "Duck On My Head house party", "duck", "Duck On My Head", "robot,duck,party,funny", walk("/duck", { warmup: 20000, keys: [], start: /wake up/i })],
  ["phangan-scooter", "Flow Phangan scooter ride", "phangan", "Flow Phangan", "scooter,island,thailand", cap(CARDS.phangan)],
  ["coast-road-longboard", "Coast Road longboarding to the sea", "coast-road", "Coast Road", "longboard,downhill,sea", walk("/coast-road", { warmup: 20000, start: /^painted/i })],
  ["seafair-hydros", "Seafair 2117 hydroplanes", "seafair", "Seafair 2117", "hydroplane,lake,future,seattle", walk("/seafair", { warmup: 20000, keys: [] })],
  ["glass-lake-skate", "Skating the Glass Lake under the aurora", "glass-lake", "The Glass Lake", "skate,ice,aurora,night", walk("/glass-lake", { warmup: 20000, start: /step onto the ice/i })],
  ["first-light-lake", "First Light: a lake before sunrise", "first-light", "First Light", "lake,sunrise,calm", walk("/first-light", { warmup: 20000 })],
  ["edm-town", "EDM Town lasers and dancing crowd", "edm-town", "EDM Town", "festival,lasers,dance,neon", walk("/edm-town", { warmup: 20000 })],
  ["island-explorer", "Island Explorer", "island-explorer", "Island Explorer", "island,walk,character", walk("/island-explorer", { warmup: 20000, start: /play as scout/i })],
  ["space-outpost", "Space Outpost asteroid show", "space", "Space Outpost", "space,asteroid,alien,show", walk("/space", { warmup: 20000, keys: [] })],
  ["evolve-creature", "Evolution creature sim", "evolve", "Evolution", "creature,evolve,eat", walk("/evolve", { warmup: 20000 })],
  ["fractal-museum", "Fractal Museum", "museum", "Fractal Museum", "fractals,museum,art", walk("/museum", { warmup: 20000, turn: 12 })],
  ["terminal-front-door", "The Terminal: every world floating around you", "terminal", "The Terminal", "hub,worlds,sky,platform", walk("/terminal", { warmup: 20000, keys: [], turn: 12 })],
  ["orbit-gravity", "Orbit: threading the gates", "orbit", "Orbit", "gravity,gates,arcade", shot("/orbit", { hold: ["Space"] })],
  ["bot-battle", "Bot Battle", "bots", "Bot Battle", "robots,battle,rock paper scissors", shot("/bots", { click: false })],
  ["village-healdsburg", "Healdsburg Village", "village", "Healdsburg Village", "map,village,vibey", walk("/welcome", { warmup: 20000, keys: [] })],
  ["cannon-chase-space", "Cannon Chase in outer space", "cannon-run", "Cannon Chase", "cannon,space,rockets", shot("/cannon-run?shot&space", { warmup: 20000, start: /light the fuse/i })],
  ["rainbow-road-kart-2", "Vibe Kart on the Prism Skyway, second lap", "rainbow-road", "Vibe Kart", "kart,rainbow road,racing", cap(CARDS["rainbow-road"])],
];
