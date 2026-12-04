/**
 * Shots that already had a working plan in another plan book (the cards, the
 * trailer, GTA Junior, the flight films), filed into the library with tags.
 * Takes are capped at 5 s: the library wants moments, the edit picks.
 */
import { PLANS as CARDS } from "../../film/plans.mjs";
import { PLANS as TRAILER } from "../../film/trailer.mjs";
import { PLANS as GTA } from "../../film/gtajr.mjs";
import { PLANS as FLIGHT } from "../../film/flight.mjs";

const cap = (p, s = 5) => ({ ...p, seconds: Math.min(p.seconds ?? 4, s) });
// City takes get the holidays switched off: candy canes in front of an explosion read as clutter.
const quiet = (p) => (p.route && p.route.startsWith("/city") && !p.route.includes("holiday") ? { ...p, route: p.route + (p.route.includes("?") ? "&" : "?") + "holiday=off" } : p);
const from = (book, key, s) => quiet(cap(book[key], s));

/** [id, title, world, area, tags, plan] */
export const IMPORTED = [
  // ---- Vibe City: mayhem (GTA Junior book) ----
  ["city-skyline-sunset", "Skyline orbit at sunset", "city", "Skyline", "aerial,sunset,cinematic,establishing", from(GTA, "gta-01-skyline")],
  ["city-car-explodes", "A traffic car blows up", "city", "Mayhem", "explosion,car,traffic,boom", from(GTA, "gta-02-boom")],
  ["city-chain-explosions", "A whole street of cars going boom", "city", "Mayhem", "explosion,car,traffic,chain,boom", from(GTA, "gta-03-chain")],
  ["city-paintball-vs-police", "Paintball gun versus the police", "city", "Weapons", "paintball,gun,police,heat,weapon", from(GTA, "gta-04-paint")],
  ["city-paintball-traffic", "Paintballing traffic from the kerb", "city", "Weapons", "paintball,gun,traffic,weapon", from(GTA, "gta-04b-paint")],
  ["city-paintball-first-person", "Paintball gun, first person", "city", "Weapons", "paintball,gun,first person,weapon", from(GTA, "gta-04c-paint")],
  ["city-water-gun", "Super Soaker water gun", "city", "Weapons", "water gun,soaker,weapon,police", from(GTA, "gta-05-soak")],
  ["city-water-gun-traffic", "Soaking traffic from the kerb", "city", "Weapons", "water gun,soaker,traffic,weapon", from(GTA, "gta-05b-soak")],
  ["city-water-gun-first-person", "Water gun, first person", "city", "Weapons", "water gun,first person,weapon", from(GTA, "gta-05c-soak")],
  ["city-police-chopper", "Five stars: the police chopper searchlight", "city", "Police", "police,chopper,helicopter,heat,five stars,sunset", from(GTA, "gta-06-chopper")],
  ["city-building-topples", "A skyscraper topples across the avenue", "city", "Mayhem", "building,collapse,topple,destruction", from(GTA, "gta-07-topple", 6)],
  ["city-bad-guy-takedown", "Bad guy, cops, and his car's last day", "city", "Police", "bad guy,police,explosion,car", from(GTA, "gta-08-badguy")],
  ["city-comet-chase", "The Comet sports car with the law behind", "city", "Driving", "car,driving,sports car,police,chase,sunset", from(GTA, "gta-09-drive")],
  ["city-speedboat", "Speedboat out of the marina", "city", "Boats", "boat,speedboat,marina,water", from(GTA, "gta-10-boat")],
  ["city-submarine", "Driving the submarine", "city", "Underwater", "submarine,sub,underwater,atlantis", from(GTA, "gta-11-sub")],
  ["city-snow-war-bowling", "Snow War: Frostwing go over like pins", "city", "Snow War", "snow war,snowball,event,frostwing", from(GTA, "gta-12-snowwar")],
  ["city-party-bus-night", "The Party Bus after dark", "city", "Party Bus", "party bus,dance,ride,night", from(GTA, "gta-13-bus")],
  ["city-monster-truck", "Monster truck meets the traffic", "city", "Driving", "monster truck,car,crash,driving", from(GTA, "gta-14-monster")],

  // ---- Vibe City: trailer book ----
  ["city-drone-sunset", "Drone orbit over downtown at sunset", "city", "Skyline", "aerial,drone,sunset,establishing", from(TRAILER, "t-drone")],
  ["city-aurora", "Aurora over the city", "city", "Skies", "aurora,night,sky,aerial", from(TRAILER, "t-aurora")],
  ["city-sea-flyover", "Low over the sea at sunset", "city", "Bay", "sea,ocean,sunset,aerial", from(TRAILER, "t-sea")],
  ["city-space-needle-night", "Space Needle at night", "city", "Landmarks", "space needle,landmark,night", from(TRAILER, "t-needle")],
  ["city-vibe-gate-bridge", "Along the Vibe Gate Bridge", "city", "Bay", "bridge,vibe gate,bay,sunset", from(TRAILER, "t-bridge")],
  ["island-snowy", "Vibe Island under snow", "island", "Vibe Island", "snow,island,winter,aerial", from(TRAILER, "t-island-snow")],
  ["cape-vibe-orbit", "Cape Vibe launch site", "city", "Cape Vibe", "rocket,launch site,island,sunset", from(TRAILER, "t-cape")],
  ["cape-vibe-liftoff", "Big Steel lifts off", "city", "Cape Vibe", "rocket,launch,liftoff,space", from(TRAILER, "t-launch")],
  ["city-parade", "The Vibe Day Parade", "city", "Holidays", "parade,balloons,holiday,festival", from(TRAILER, "t-parade")],
  ["island-wizard-wish", "The Wizard's rune circle", "island", "The Wizard", "wizard,magic,island", from(TRAILER, "t-wish")],

  // ---- Deep Blue (flight book) ----
  ["city-carrier-dive", "Down the aircraft carrier into the sea", "city", "Underwater", "carrier,underwater,dive,ocean", from(FLIGHT, "deep-01-carrier")],
  ["city-sub-pen", "The Vibe Nautilus at its pen", "city", "Underwater", "submarine,underwater,pen", from(FLIGHT, "deep-02-pen")],
  ["city-blue-whale", "Swimming alongside the blue whale", "city", "Sea Life", "whale,blue whale,sea life,underwater", from(FLIGHT, "deep-03-whale")],
  ["city-atlantis-gate", "In through the Grand Gate of Atlantis", "city", "Underwater", "atlantis,gate,underwater", from(FLIGHT, "deep-04-gate")],
  ["city-atlantis-rings", "Over the rings of Atlantis", "city", "Underwater", "atlantis,temple,underwater,aerial", from(FLIGHT, "deep-05-atlantis")],
  ["city-barnacle-bottom", "Barnacle Bottom, the town under the sea", "city", "Underwater", "underwater,town,barnacle bottom", from(FLIGHT, "deep-06-town")],
  ["city-bubble-dome", "Inside the Bubble Dome", "city", "Underwater", "underwater,dome,inside", from(FLIGHT, "deep-07-dome")],
  ["city-whale-shark", "Whale shark into the light", "city", "Sea Life", "whale shark,shark,sea life,underwater", from(FLIGHT, "deep-08-shark")],
  // ---- Ghost Line ----
  ["metro-kiosk", "Down into the Vibe Metro", "city", "Vibe Metro", "metro,subway,station,underground", from(FLIGHT, "ghost-01-kiosk")],
  ["metro-vibe-train", "The Vibe Line train pulls in", "city", "Vibe Metro", "metro,train,subway,underground", from(FLIGHT, "ghost-02-vibe-train")],
  ["metro-ghost-train", "The Ghost Line arrives", "city", "Vibe Metro", "metro,ghost train,spooky,underground", from(FLIGHT, "ghost-03-ghost-arrives")],
  ["metro-boards", "Station departure boards", "city", "Vibe Metro", "metro,station,signs", from(FLIGHT, "ghost-04-boards")],
  ["metro-the-rock", "The Rock from the water", "city", "Bay", "the rock,island,bay", from(FLIGHT, "ghost-05-rock")],
  ["metro-hollow", "The Hollow, secret base under The Rock", "city", "Vibe Metro", "hollow,secret base,underground", from(FLIGHT, "ghost-06-hollow")],
  ["metro-hollow-waterfall", "The Hollow's waterfall", "city", "Vibe Metro", "hollow,waterfall,cave", from(FLIGHT, "ghost-07-waterfall")],
  ["metro-hollow-cruiser", "The Hollow's cruiser", "city", "Vibe Metro", "hollow,ship,secret base", from(FLIGHT, "ghost-08-cruiser")],
  ["metro-hollow-deck", "On the Hollow's deck", "city", "Vibe Metro", "hollow,secret base", from(FLIGHT, "ghost-09-deck")],
  ["metro-hollow-suits", "The Hollow's suit rack", "city", "Vibe Metro", "hollow,suits,secret base", from(FLIGHT, "ghost-10-suits")],
  ["metro-hollow-hatch", "Out through the Hollow's hatch", "city", "Vibe Metro", "hollow,hatch,secret base", from(FLIGHT, "ghost-11-hatch")],
  // ---- Here Be Dragons ----
  ["dragon-perch", "The dragon on its perch", "city", "Dragon", "dragon,creature,perch", from(FLIGHT, "dragon-01-perch")],
  ["dragon-flight", "The dragon takes flight", "city", "Dragon", "dragon,flying,creature", from(FLIGHT, "dragon-02-flight")],
  ["dragon-over-city", "Dragon over the city", "city", "Dragon", "dragon,flying,skyline,aerial", from(FLIGHT, "dragon-03-over-city")],
  ["dragon-landing", "The dragon lands", "city", "Dragon", "dragon,landing,creature", from(FLIGHT, "dragon-04-landing")],
  ["dragon-jets", "Dragon and the jets", "city", "Dragon", "dragon,jets,flying,aerial", from(FLIGHT, "dragon-05-jets")],
  ["dragon-deck", "Dragon on the carrier deck", "city", "Dragon", "dragon,carrier,deck", from(FLIGHT, "dragon-06-deck")],
  ["dragon-wide", "Dragon, wide over the bay", "city", "Dragon", "dragon,bay,wide,aerial", from(FLIGHT, "dragon-07-wide")],
  // ---- Placida ----
  ["placida-boat", "The boat to Placida", "city", "Placida", "placida,boat,village,sea", from(FLIGHT, "placida-01-boat")],
  ["placida-aerial", "Placida from the air", "city", "Placida", "placida,village,aerial", from(FLIGHT, "placida-02-aerial")],
  ["placida-arch", "Through Placida's arch", "city", "Placida", "placida,village,arch", from(FLIGHT, "placida-03-arch")],
  ["placida-piazza", "Placida's piazza", "city", "Placida", "placida,piazza,village", from(FLIGHT, "placida-04-piazza")],
  ["placida-camera", "The village camera", "city", "Placida", "placida,camera,village", from(FLIGHT, "placida-05-camera")],
  ["placida-cafe", "Placida's cafe", "city", "Placida", "placida,cafe,village", from(FLIGHT, "placida-06-cafe")],
  ["placida-workshop", "The Placida workshop", "city", "Placida", "placida,workshop,village", from(FLIGHT, "placida-07-workshop")],
  ["placida-leave", "Sailing away from Placida", "city", "Placida", "placida,boat,sunset", from(FLIGHT, "placida-08-leave")],

  // ---- Other worlds (card plans, trailer length) ----
  ["city-jetpack-plaza", "Jetpack up off the plaza", "city", "Getting Around", "jetpack,flying,plaza,sunset", from(CARDS, "city", 5)],
  ["magician-spells", "Casting spells in the Magician's valley", "magician", "The Magician", "magic,spell,village,japan", from(TRAILER, "t-magician")],
  ["summit-ski", "Skiing down Vibe Summit", "summit", "Vibe Summit", "ski,snow,mountain", from(TRAILER, "t-summit")],
  ["san-palmas-wingsuit", "Wingsuit over San Palmas", "san-palmas", "San Palmas", "wingsuit,flying,tropical", from(TRAILER, "t-palmas")],
  ["rainbow-road-kart", "Prism Skyway rainbow road", "rainbow-road", "Vibe Kart", "kart,rainbow road,racing", from(TRAILER, "t-rainbow")],
  ["kart-race", "Vibe Kart race", "kart", "Vibe Kart", "kart,racing,drift", from(TRAILER, "t-kart")],
  ["cannon-chase", "Cannon Chase night highway", "cannon-run", "Cannon Chase", "cannon,truck,chase,night", from(TRAILER, "t-cannon")],
  ["hoops-game", "Vibe Hoops 3v3", "hoops", "Vibe Hoops", "basketball,sports,arena", from(TRAILER, "t-hoops")],
  ["vibe-cup-match", "Vibe Cup soccer", "vibe-cup", "Vibe Cup", "soccer,football,sports", from(TRAILER, "t-cup")],
  ["zombie-tag", "Zombie Tag at the festival", "oni", "Zombie Tag", "tag,zombie,festival,multiplayer", from(TRAILER, "t-oni")],
  ["drop-zero-royale", "Drop Zero battle royale", "drop-zero", "Drop Zero", "battle royale,shooter,island", from(TRAILER, "t-dropzero")],
  ["fogcity-drive", "Fog City driving", "fogcity", "Fog City", "san francisco,driving,car", from(TRAILER, "t-fogcity")],
  ["mars-college", "Mars College unicycle", "mars", "Mars College", "unicycle,desert,mars", from(TRAILER, "t-mars")],
  ["trek-bridge", "The Final Frontier bridge", "trek", "The Final Frontier", "space,starship,bridge", from(TRAILER, "t-trek")],
  ["vibequest-run", "VibeQuest platforming", "vibequest", "VibeQuest", "platformer,robot,sky islands", from(CARDS, "vibequest", 5)],
  ["mort-maze-chase", "Mort's Maze chase", "mort-maze", "Mort's Maze", "maze,chase,arcade", { ...from(CARDS, "mort-maze", 5), crop: "1024:640:331:221" }],
  ["pool-break", "8-Ball Club shot", "pool", "8-Ball Club", "pool,billiards,8 ball", { ...from(CARDS, "pool", 5), crop: "853:533:427:224" }],
  ["coil-arena", "COIL arena", "coil", "COIL", "snake,arena,neon", from(CARDS, "coil", 5)],
  ["blob-dish", "BLOB in the petri dish", "blob", "BLOB", "blob,eat,arena", from(CARDS, "blob", 5)],
  ["run-vibey-run", "Run, Vibey, Run", "run", "Run, Vibey, Run", "runner,life,story", from(CARDS, "run", 5)],
  ["house-rules-traps", "House Rules traps", "home-alone", "House Rules", "house,traps,kid", from(CARDS, "home-alone", 5)],
  ["dipsea-trail", "The Dipsea trail", "dipsea", "The Dipsea", "running,trail,forest,stairs", from(CARDS, "dipsea", 5)],
  ["i-spy-jumps", "I Spy one-button jumps", "i-spy", "I Spy", "rhythm,jump,2d", from(CARDS, "i-spy", 5)],
  ["strange-new-worlds-warp", "Strange New Worlds warp", "strange-new-worlds", "Strange New Worlds", "space,warp,starship", from(CARDS, "strange-new-worlds", 5)],
  ["ninja-slice", "Fruit Ninja slicing", "ninja", "Fruit Ninja", "fruit,slice,vr", from(CARDS, "ninja", 5)],
  ["deep-midnight-zone", "The Midnight Zone descent", "deep", "The Midnight Zone", "deep sea,submersible,dark", from(CARDS, "deep", 5)],
  ["golf-hole", "Vibe Golf", "golf", "Vibe Golf", "golf,physics", from(CARDS, "golf", 5)],
  ["island-2-lagoon", "Vibe Island II", "island-2", "Vibe Island II", "island,lagoon,sky", from(CARDS, "island-2", 5)],
  ["fnaf-cameras", "Five Nights at Vibey's", "fnaf", "Five Nights at Vibey's", "horror,pizzeria,cameras", from(CARDS, "fnaf", 5)],
  ["sf-real-city", "San Francisco, the real city", "sf", "San Francisco", "san francisco,city,driving", from(CARDS, "sf", 5)],
  ["frisco-toy-city", "Vibe Francisco toy city", "frisco", "Vibe Francisco", "san francisco,toy,flying", from(CARDS, "frisco", 5)],
  ["airplane-cockpit", "Airplane! flight 209", "airplane", "Airplane!", "airplane,cockpit,flying", from(CARDS, "airplane", 5)],
];
