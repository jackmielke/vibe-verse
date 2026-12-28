/**
 * City — Vibe City, the explorable neon district.
 *
 * A procedurally generated night city you fly through with a jetpack.
 * This is the seed of the "build a city and keep adding stuff to it"
 * world: every block, rooftop and landing pad is generated from a
 * deterministic seed, so the city is stable across visits and there is
 * no heavy GLB to download — the whole district is geometry we build
 * in code, plus one small Quaternius character.
 *
 * Pure Three.js (no Mapbox, no r3f) — same pattern as Museum and
 * MemoryGarden, which keeps it WebXR-compatible via lib/webxr.ts.
 *
 * Locomotion (third-person, Mario-style):
 *   WASD / arrows — move (camera-relative)   Shift — run
 *   Space (hold)  — jetpack thrust            drag — orbit camera
 *   scroll        — zoom
 *
 * The pilot can land on any rooftop — buildings carry real AABB
 * collision, and the tallest towers get glowing landing pads as an
 * invitation. Extend the city by tweaking the constants in the
 * "City plan" section below; everything regenerates from the seed.
 */
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { safeLazy } from "@/lib/safeLazy";
import { NewsDot, useUnseenCount, useUnwatchedDaily } from "@/whatsnew";
import { Link, useLocation } from "react-router-dom";
import * as THREE from "three";
import { releaseRenderer } from "@/lib/quality";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { motion, AnimatePresence } from "framer-motion";
import { toast, hushToasts, resetToasts } from "@/city/quietToast";
import { Rocket } from "lucide-react";
import { enableVR } from "@/lib/webxr";
import { buildCardboardIsland, islandSolids, signTexture, VIBEVERSE_POSTER_URL, SNACK_MENU, type WorldBox } from "@/components/city/cardboardIsland";
import { SITE, SPAWN } from "@/components/city/islandPlan";
import VibeAccountCard from "@/components/VibeAccountCard";
import VibeArc from "@/components/VibeArc";
const iridescentArcUrl = "/models/iridescent-arc.glb";
import { buildMoon, moonSolids } from "@/components/city/moon";
import { buildMars, marsSolids } from "@/components/city/mars";
import { buildTradersGalaxy } from "@/components/city/tradersGalaxy";
import { buildSkyIslands, skyIslandSolids } from "@/components/city/skyIslands";
import { buildPegasus, type PegasusWorld } from "@/components/city/pegasus";
import { createRiderPose } from "@/components/city/riderPose";
import { buildHelicopter } from "@/components/city/helicopter";
import { stepMount, MOUNT_SEAT, type MountKind, type FlightState } from "@/components/city/mountFlight";
import { Button } from "@/components/ui/button";
import { buildSkyGames, type SkyGamesWorld, type SkyGameKey } from "@/components/city/skyGames";
import { buildKart } from "@/components/city/karts";
import { buildNinjaPalaceShow, NINJA_CAST } from "@/components/city/ninjaPalace";
import { buildSkiWorld } from "@/components/city/skiWorld";
import { buildMoonGolf } from "@/components/city/moonGolf";
import { buildCloudKingdom } from "@/components/city/cloudKingdom";
import { buildRebelDefense } from "@/components/city/rebelDefense";
import { buildHeistChase } from "@/components/city/heistChase";
import { createHotDogs, type HotDogs } from "@/city/hotDogs";
import { buildRoadmapBoard } from "@/components/city/roadmapBoard";
import LiveMap, { type LiveMapFeed } from "@/components/city/LiveMap";
import { besideSpot } from "@/city/liveMap/layout";
import { buildWishGarden } from "@/components/city/wishGarden";
import { makeBoombox } from "@/components/city/boombox";
import {
  GRAVITY,
  WALK_SPEED,
  RUN_SPEED,
  FLY_SPEED,
  FLY_RUN_SPEED,
  SWIM_SPEED,
  SWIM_SPRINT,
  JUMP_VELOCITY,
  MAX_RISE,
  MAX_FALL,
  PLAYER_RADIUS,
} from "@/lib/worldPhysics";
import { CollisionWorld, joinHollow } from "@/city/player/collision";
import { solidOverlaps, type Solid } from "@/city/player/solids";
import { ballparkSolids } from "@/city/ballpark/layout";
import { airportSolids } from "@/city/airport/layout";
import { statueSolids } from "@/city/wilds/layout";
import { burjSolids } from "@/city/burj/layout";
import { buildDistrict } from "@/city/district";
import { buildLandmarks, LANDMARK_RESERVE, type Landmarks } from "@/city/landmarks";
import { LandmarkHud } from "@/city/landmarks/LandmarkHud";
import { buildQuests, questHat, setWornQuestHat, wornQuestHat, type Quests } from "@/city/quests";
import { RETRO_AT, RETRO_BOXES, RETRO_RESERVE } from "@/city/quests/rivet";
import { HEIST_BOXES, HEIST_RESERVE, HEIST_SPAWN, HEIST_SPAWN_YAW, heistIndoors } from "@/city/quests/heist";
import { QuestHud } from "@/city/quests/QuestHud";
import { createStory, type Story } from "@/city/story";
import { StoryHud } from "@/city/story/StoryHud";
import { buildThanksgiving, TURKEY_REST } from "@/city/thanksgiving";
import { HOLIDAYS, HOLIDAY_ORDER, holidayPinned, loadHoliday, loadParade, parseSharedHoliday, type Holiday } from "@/city/holiday";
import { sharedWeatherRow, weatherExpiresIn, weatherFromRow } from "@/city/sharedWeather";
import { putWorldSetting } from "@/city/worldSettings";
import { buildChristmas } from "@/city/christmas";
import { buildParade, PARADE_ROUTE, type UnitKind } from "@/city/parade";
import { CAM_MODES, flipCamMode, loadCamMode, nextThird, saveCamMode, chaseYawStep, type CamMode } from "@/city/camMode";
import { buildTurkey } from "@/city/turkey";
import {
  buildOcean,
  beachHeightAt,
  bedHeight,
  seaSurfaceAt,
  calmAt,
  calmRectsFromBoxes,
  waterDepthAt,
  OCEAN_DAY,
  OCEAN_NIGHT,
  SEA_ISLANDS,
} from "@/city/ocean";
import { buildSplash, evalSwim, strokeRate, PRONE_PITCH } from "@/city/swim";
import { createSnowCover } from "@/city/snowCover";
import { createLawns } from "@/city/lawns";
import { createCanvasDiet } from "@/city/canvasDiet";
import { installPhoneCanvasCap, shareRealSize } from "@/city/phoneCanvas";
import { createWarmReveal } from "@/city/warmReveal";
import { createSnowPlay, type SnowHud, type SnowPlay } from "@/city/snow/snowPlay";
import { createPenguinWar, LEGION, WAR_SIDES, type PenguinWar } from "@/city/snow/penguinWar";
import { createMiniShops, shopDefs, type MiniShops, type ShopDef, type ShopItem } from "@/city/shops";
import { MiniShopPanel } from "@/components/city/MiniShopPanel";
import { createGraffiti, MAX_PIECES, PAINT_PRICE, paintTag, type Graffiti, type PaintArt, type WallHit } from "@/city/graffiti";
import { PaintStudio } from "@/components/city/PaintStudio";
import { PenguinFactionsPanel, SplatFrost } from "@/components/city/SnowHud";
import { createSnowWar, type SnowWar, type SnowWarHud as SnowWarHudState } from "@/city/snowwar/snowWar";
import { inField as inSnowField } from "@/city/snowwar/schedule";
import { calmSounds, onWorldSound, worldSound } from "@/lib/worldSound";
import { SoundControl } from "@/components/city/SoundControl";
import { FIELD as SNOW_WAR_FIELD } from "@/city/snowwar/schedule";
import { SnowWarHud } from "@/components/city/SnowWarHud";
import { createNightlyShow, type NightlyShow } from "@/city/nightly";
import { KINDS as NIGHTLY_KINDS, sfClockLabel, SHOWS as NIGHTLY_SHOWS, type ShowKind as NightlyKind } from "@/city/nightly/schedule";
import { NightlyHud, type NightlyHudState } from "@/components/city/NightlyHud";
import { createBureau, type Bureau, type BureauHud as BureauHudState } from "@/city/bureau";
import { createBuildSites, SITES_KEY, type BuildSites } from "@/city/buildSites";
import { BUILD_CREATED, BUILDS_SEEN } from "@/build-mode/api";
import { HQ as BUREAU_HQ, LEDGER_KEY as BUREAU_LEDGER } from "@/city/bureau/layout";
import { BureauHud, BureauReader } from "@/components/city/BureauHud";
import { createRoyale, type Royale, type RoyaleHud as RoyaleHudState } from "@/city/royale/royale";
import { CHUTE_FALL } from "@/city/royale/rules";
import { RoyaleHud } from "@/components/city/RoyaleHud";
import { buildGift, type Gift } from "@/city/gifts";
import { createStamps, STAMPS, type StampId } from "@/city/stamps";
import { StampBook } from "@/components/city/StampBook";
import type { FerryInfo } from "@/city/bay/ferry";
import { createUnderwater } from "@/city/underwater";
import { createSeaLife, SIGHTING } from "@/city/sealife";
import { createAbyss, cutSeabed, type Abyss, type AbyssUi } from "@/city/abyss";
import { AbyssHud } from "@/city/abyss/AbyssHud";
import { ATLANTIS, SUB_PEN, domeArrival } from "@/city/abyss/layout";
import { createCarSink } from "@/city/carSink";
import { createCrashFx } from "@/city/crashFx";
import { mountMonolith } from "@/monolith/monolith";
import { createMayhem, GUNS, type GunKind, type Mayhem, type MayhemHud } from "@/city/mayhem";

/** The weapon bar's order, and what the 1 to 5 keys count along. */
const GUN_SLOTS: readonly GunKind[] = ["glock", "water", "paint", "blaster", "rifle"];
import { buildHideouts } from "@/city/hideouts";
import { buildArcade, ARCADE_RESERVE, gameWallList, type ArcadeStation } from "@/city/arcade";
import { GameWallPanel } from "@/components/city/GameWallPanel";
import { buildConcert, CONCERT_AT, CONCERT_RESERVE, type NowPlaying } from "@/city/concert";
import { buildGallery, GALLERY_RESERVE } from "@/city/gallery";
import { buildPhysicsCenter, PHYSICS_RESERVE } from "@/city/physics";
import { buildGravityGate, GATE_SPAWN_YAW } from "@/city/gravityGate";
import { warpIn as gravityWarpIn } from "@/monolith/warp";
import CinemaFullScreen from "@/components/city/CinemaFullScreen";
import { buildCinema, CINEMA_RESERVE, HALLS as CINEMA_HALLS, LIBRARIES as CINEMA_LIBRARIES, SHELVES as CINEMA_SHELVES, type CinemaUi } from "@/city/cinema";
import { ConcertHud } from "@/city/concert/ConcertHud";
import { buildOperaHouse, type OperaUi } from "@/city/opera";
import { buildAshram, type AshramUi } from "@/city/ashram";
import { buildRadioStation } from "@/city/radio";
import { buildMetro, type MetroUi } from "@/city/metro";
import { buildPartyBus, type PartyBusUi } from "@/city/partyBus";
import { PartyBusHud, type BusInvite } from "@/components/city/PartyBusHud";
import { buildVibeHill, DASH_START as HILL_DASH, SPAWN as HILL_SPAWN, SUMMIT as HILL_SUMMIT, type VibeHill, type CableCarUi } from "@/city/cableCar";
import { CableCarHud, sameCableUi } from "@/city/cableCar/CableCarHud";
import { buildPlacida, type PlacidaUi } from "@/city/village";
import { buildZoo, type Zoo } from "@/city/zoo";
import { ZooHud } from "@/city/zoo/ZooHud";
import { buildWilds, WILDS_SPAWNS, type Wilds, type WildsSpawn } from "@/city/wilds";
import { WildsHud } from "@/city/wilds/WildsHud";
import { buildCircus, type Circus } from "@/city/circus";
import { CircusHud } from "@/city/circus/CircusHud";
import { buildBallpark, type Ballpark } from "@/city/ballpark";
import { BallparkHud } from "@/city/ballpark/BallparkHud";
import { buildNightMarket, type NightMarket } from "@/city/nightMarket";
import { MARKET_RESERVE } from "@/city/nightMarket/layout";
import { MarketHud } from "@/city/nightMarket/MarketHud";
import { buildBiz, BIZ_RESERVE, type Biz } from "@/city/biz";
import { BizHud } from "@/city/biz/BizHud";
import { createBuildReplay, type BuildReplay } from "@/city/buildReplay";
import { createReplayAudio } from "@/city/buildReplay/audio";
import { BuildReplayHud } from "@/city/buildReplay/BuildReplayHud";
import { buildPier, type Pier } from "@/city/pier";
import { PierHud } from "@/city/pier/PierHud";
import { buildCruise, type Cruise, type CruiseSpot } from "@/city/cruise";
import { fromRoom } from "@/city/cruise/layout";
import { CruiseHud } from "@/city/cruise/CruiseHud";
import { LoungeDoor, loungeHour, loungeTime } from "@/lounge/LoungeDoor";
import { createThreshold, type Threshold } from "@/lounge/threshold";
import { clearDaylight } from "@/lounge/daylight";
import { BridgeDoor } from "@/bridge/BridgeDoor";
import { FirstDoor } from "@/mystery/FirstDoor";
import { buildFirstDoor, type FirstDoorWorld } from "@/mystery/islandDoor";
import { buildFair, type Fair, type FairSpawn } from "@/city/fair";
import { FairHud } from "@/city/fair/FairHud";
import { buildPark, type Park, type RideKind as ParkRide } from "@/city/park";
import { ParkHud } from "@/city/park/ParkHud";
import { buildBurj, BURJ_RESERVE, type Burj, type BurjSpawn } from "@/city/burj";
import { BurjHud } from "@/city/burj/BurjHud";
import { buildLifeStar, type LifeStar, type StarSpawn } from "@/city/lifestar";
import { SHORE_PAD as LIFE_PAD } from "@/city/lifestar/layout";
import { LifeStarHud } from "@/city/lifestar/LifeStarHud";
import { buildBlueprint, type Blueprint, type BlueprintSpawn } from "@/city/blueprint";
import { CENTER as BLUEPRINT_AT, R as BLUEPRINT_R } from "@/city/blueprint/layout";
import { BlueprintHud } from "@/city/blueprint/BlueprintHud";
import { ViewOption, type ViewNow } from "@/components/city/ViewOption";
import { buildJungle, type Jungle } from "@/city/jungle";
import { CENTER as JUNGLE_AT, R as JUNGLE_R, type JungleSpawn } from "@/city/jungle/layout";
import { JungleHud } from "@/city/jungle/JungleHud";
import { buildHeights, HEIGHTS_RESERVE, type Heights } from "@/city/heights";
import { HeightsHud, type HeightsCapture } from "@/city/heights/HeightsHud";
import { C as HEIGHTS_C } from "@/city/heights/layout";
import { OUTSIDE_FACES } from "@/apartment/outside";
import { buildChinatown, CHINATOWN_RESERVE, type Chinatown } from "@/city/chinatown";
import { ChinatownHud } from "@/city/chinatown/ChinatownHud";
import { buildDudeHeaven, HAVEN, HUB_RESERVE, type Hub } from "@/city/hub";
import { HubHud } from "@/city/hub/HubHud";
import { findBench, type Bench, type BenchSpot } from "@/city/seats";
import { ArcadeCabinet, type CabinetGame } from "@/components/city/ArcadeCabinet";
import { PrizeCounter } from "@/components/city/PrizeCounter";
import { fetchBoard, localBoard, type Board as ArcadeBoard } from "@/arcade/board";
import { onTicketsChanged, ownedPrizes, tickets as arcadeTickets } from "@/arcade/tickets";
import { buildKartRace, type RaceUi } from "@/city/kartRace";
import { KartRaceHud } from "@/components/city/KartRaceHud";
import { buildMiniGolf, type GolfUi, type MiniGolf } from "@/city/miniGolf";
import { MiniGolfHud } from "@/components/city/MiniGolfHud";
import { buildLaunchSite, type LaunchSite, type LaunchUi } from "@/city/launchSite";
import { LaunchHud } from "@/components/city/LaunchHud";
import { buildSpaceport, type Spaceport, type SpaceportUi } from "@/city/marina/spaceport";
import { SpaceportHud } from "@/components/city/SpaceportHud";
import { buildAirport, DESTINATIONS as AIR_DESTINATIONS, type Airport, type AirportUi } from "@/city/airport";
import { dutyFreeShop } from "@/city/airport/dutyFree";
import { AirportHud } from "@/components/city/AirportHud";
import { buildAngelJets, JET_TYPES, RESPAWN_S as JET_TYPES_RESPAWN, type AngelJets, type JetUi } from "@/city/jets";
import { CARRIER } from "@/city/jets/show";
import { JetHud } from "@/components/city/JetHud";
import { buildRoadster, sameUi as sameRoadsterUi, SKYPORT_RESERVE, type Roadster, type RoadsterUi } from "@/city/roadster";
import { TURNTABLE as TURNTABLE_AT } from "@/city/roadster/layout";
import { buildFlipper, type Flipper, type FlipperUi, type AnimalKey } from "@/city/flipper";
import { FlipperHud, sameFlipperUi } from "@/components/city/FlipperHud";
import { RoadsterHud } from "@/components/city/RoadsterHud";
import { createBodyguards, squadEnabled, type Bodyguards } from "@/city/bodyguards";
import { SquadPanel, toggleSquadPanel } from "@/components/city/SquadPanel";
import {
  VEHICLES, MAX_HEALTH, impactDamage, distress, cometSpot,
  buildMonsterTruck, buildComet, buildMower, buildBeacon, scorch,
  type VehicleKind, type ImpactSurface,
} from "@/city/vehicles";
import { countActivity } from "@/lib/activity";
import { createWrecks } from "@/city/wrecks";
import { createTrench } from "@/city/trench";
import { createHeadMount } from "@/city/headMount";
import { createBackMount } from "@/city/backMount";
import { VibeEconomy } from "@/lib/vibeEconomy";

import { createAgentResidents, type AgentResidents } from "@/components/city/agentResidents";
import { createDanceFloor } from "@/components/city/danceFloor";
import { createClub } from "@/components/city/club";
import { createTagGame, type TagGame } from "@/components/city/tagGame";
import { TagHud } from "@/components/city/TagHud";
import { createAgentRosterBoard, type RosterAgent } from "@/components/city/agentRosterBoard";
import { createVibeyNpc } from "@/components/city/vibeyNpc";

import TouchControls, { type TouchMove } from "@/components/city/TouchControls";
import {
  createMultiplayer,
  pickHubSpawn,
  EMOTE_EMOJI,
  makeChatBubbleSprite,
  CHAT_BUBBLE_DURATION,
  type ChatMessage,
  type EmoteName,
  type Multiplayer,
  type RebelEvent,
} from "@/components/city/multiplayer";
import { createCitySounds, type CitySounds } from "@/lib/citySounds";
import { createCityMusic, musicLayerCount, nextLayerAt, type CityMusic } from "@/lib/cityMusic";
import { startVibeyVoice, type VibeyVoiceSession } from "@/lib/vibeyVoice";
import { supabase } from "@/integrations/supabase/client";
import {
  HAT_CATALOG,
  FLAME_CATALOG,
  JETPACK_CATALOG,
  saveEquippedHat,
  saveEquippedFlame,
  saveEquippedJetpack,
} from "@/components/city/cosmetics";
import { setActiveCharacter } from "@/hooks/use-active-character";
import { useWardrobe } from "@/hooks/use-wardrobe";
import VibeMakerPanel from "@/components/VibeMakerPanel";
import NameEntryModal from "@/components/city/NameEntryModal";
import { ArcadeModal } from "@/components/city/ArcadeModal";
import ItemShelves from "@/components/shop/ItemShelves";
import CharacterShelf from "@/components/shop/CharacterShelf";
import { ownedWeapons } from "@/lib/weaponCatalog";
import { getWardrobeState } from "@/lib/wardrobe";
import { useVibecoin } from "@/hooks/use-vibecoin";
import { CARRIER_PERCH, dragonPhase, dragonPoseAt, islandPerch, type DragonWhere } from "@/city/dragonVisit";
import { pickUpVibeyCoin } from "@/lib/vibeyPickup";
import { vibeyCoinMaterials } from "@/lib/vibeyCoin3d";
import { formatVibecoin, refreshVibecoin } from "@/lib/vibecoin";
import { createCityJar, type CityJar } from "@/lib/cityJar";
import RockPaperScissors, { RpsDevHook } from "@/components/city/RockPaperScissors";
import { PhotoGalleryModal } from "@/components/city/PhotoGalleryModal";
import { PhotoMode } from "@/components/city/PhotoMode";
import { ReplayHud, loadReplayOn, saveReplayOn } from "@/components/city/ReplayHud";
import CharacterDashboardModal from "@/components/city/CharacterDashboardModal";
import { STICKER_ART, STICKER_SLOTS, placeSticker, sanitizeStickers, type Sticker } from "@/components/city/stickers";
import { applyStickers } from "@/components/city/stickerMesh";
import CityEntryScreen, { generateFunName } from "@/components/city/CityEntryScreen";
import CityFlyoverEntry, { EntryLookSwitcher } from "@/components/city/CityFlyoverEntry";
import BigWorldLoading from "@/components/city/BigWorldLoading";
import CityLoader, { carouselActive, carouselPickSoFar, endCityVisit } from "@/components/city/CityLoader";
import { carouselRequested, loaderCast, loaderRequested } from "@/city/loader/cast";
import { saveLastFrame } from "@/city/loader/mood";
import { clearResume, markResume, readResume, type ResumeNote } from "@/city/resume";
import { flyoverFromSearch, flyoverShot } from "@/city/flyover";
import { generateCharacterName } from "@/lib/character-naming";
import { CHARACTERS as UNIVERSAL_CHARACTERS } from "@/lib/characters";
import { buildProceduralPilot, type ProceduralPilot } from "@/components/city/proceduralPilot";
import {
  DANCES,
  applyDancePose,
  evalDanceGrooved,
  makeGroove,
  bindGltfDanceSkeleton,
  createDancePose,
  evalDance,
  findDance,
  isHeldPose,
  randomDanceId,
  releaseDanceSkeleton,
  HELD_PHASE,
  stepDanceWeight,
  type DanceSkeleton,
} from "@/components/city/dances";
// EchoVoiceAgent now lives inside PersonChatPanel as a subtle mic button
import PersonChatPanel, { type PersonTarget } from "@/components/PersonChatPanel";
import RpsDuelModal from "@/components/RpsDuelModal";
import { createGraffitiWall } from "@/components/city/graffitiWall";
import { createNewsstand } from "@/components/city/newsstand";
import { createStudioEmbassy } from "@/components/city/studioEmbassy";
import { createWorldEventFeed, tickerLine } from "@/components/city/worldEventFeed";
import { createWishConstruction } from "@/components/city/wishConstruction";
import { createWeather, WEATHERS, type WeatherKind, type WeatherSystem } from "@/components/city/weather";
import { createLiveDirector } from "@/components/city/liveDirector";
import {
  createSpawnMesh,
  updateSpawns,
  type IslandSpawnRow,
} from "@/components/city/islandSpawns";
import { buildUnderground, makeNinjaPortal, type UndergroundWorld } from "@/components/city/underground";
import { findPOI, listPOIs, registerPOI } from "@/world/worldIndex";
import { provideSpot } from "@/lib/vibeSpot";
import { IOS_APP } from "@/lib/iosApp";
import { isBlocked, noteSafetyContent, openSafety, subscribeSafety } from "@/safety/safety";
import { useWorldStamp } from "@/hooks/use-world-stamp";
import { createWizard, type WizardController } from "@/wizard/controller";
import { createWizardNpc } from "@/wizard/npc";
import { createPlacer } from "@/wizard/placer";
import { registerPlacer } from "@/build-mode/placement";
import WizardHud from "@/wizard/WizardHud";
import { createNightSky } from "@/city/nightSky";
import { createCitySky, isDayLook, lookFor, parseLook, SKY_LOOKS, type SkyLook } from "@/city/sky";
import { clockSky, effectiveSky, holdUntil, sfTime, sunTimes } from "@/city/sfClock";
import { createSkyFade } from "@/city/skyFade";
import { buildNeon } from "@/city/neon";
import { createWetStreets } from "@/city/wet";
import { createBirds } from "@/city/birds";
import { buildBay } from "@/city/bay";
import { createFolk, type Folk } from "@/city/folk";
import { FOLK, type FolkDef } from "@/city/folk/cast";
import FolkChat from "@/city/folk/FolkChat";
import { guideTools, setGuideWorld, voiceCall } from "@/city/folk/voiceCall";
import { soundtrack } from "@/soundtrack/director";
import { hushWorldAudio } from "@/lib/audioSafety";
import { cityCue } from "@/soundtrack/scene";
import { createCalmMotion, calmModeFromUrl, createLocoPicker, type LocoClip } from "@/city/calmMotion";
import { createGlitchGuard, loadGuardMode, saveGuardMode, GUARD_MODES, type GlitchGuard, type GuardMode } from "@/city/glitchGuard";

/* Lazy: almost nobody opens the changelog mid-game, so it is not in the world's chunk. */
const WhatsNewSheet = safeLazy(() => import("@/whatsnew/WhatsNewSheet"));

// Universal playable character catalog. Keep City/Edge Island aligned
// with /character-select, /profile, and the global active-character hook.
// Entries with an empty `url` (Flux) have no model file and are built in
// code — every load path here handles that case.
const CHARACTERS = UNIVERSAL_CHARACTERS.map((c) => ({
  name: c.id,
  url: c.url,
  label: c.label,
  blurb: c.blurb,
  accent: c.accent,
}));

// Honor a character picked in the Lobby; fall back to the soldier.
function initialCharacter(): string {
  const stored =
    localStorage.getItem("city.character") ?? localStorage.getItem("lobby.character");
  if (stored && CHARACTERS.some((c) => c.name === stored)) return stored;
  if (CHARACTERS.some((c) => c.name === "BlueSoldier_Male")) return "BlueSoldier_Male";
  return CHARACTERS[0]?.name ?? "";
}

// ------------------------------------------------------------------
// City plan — tune these and the whole district regenerates.
// ------------------------------------------------------------------
const CITY_SEED = "vibe-city-v1";
/**
 * What sits in each `kartStates` slot, in order. Module-level so the HUD can
 * name the vehicle you are standing next to without reaching into the effect.
 * The last slot is the standing one for a commandeered city car.
 */
const VEHICLE_SLOTS: VehicleKind[] = ["kart", "kart", "monster", "comet", "mower", "car"];
const GRID = 9; // city is GRID x GRID cells
const BLOCK = 28; // buildable block size (m)
const STREET = 12; // street width between blocks (m)
const PITCH = BLOCK + STREET; // cell-to-cell distance
const CITY_HALF = (GRID * PITCH) / 2;
const PAD_MIN_HEIGHT = 48; // towers taller than this get a landing pad

// Cardboard Island — the kids' world floating east of the district.
const ISLAND_X = 330;
const ISLAND_Z = -30;
const ISLAND_TOP = 120;

// The Moon — a small landable celestial body just north of the island,
// hanging higher in the sky so the silhouette reads from the plaza.
const MOON_X = 360;
const MOON_Z = -200;
const MOON_TOP = 175;

// A second moon, hanging on the opposite side of the city so the
// skyline has more than one celestial neighbour.
/* THE BASEMENT — a room three hundred metres under the sea floor, south-west
   of everything. Same address book as the Gremlin Mines at (620, -300, 480),
   and deliberately so: the city's world is a 360m square of streets ringed by
   ocean, so "somewhere quiet at ground level" does not exist — the first
   version of this put the club on open water and players spawned swimming
   inside a black box. Down here nothing else is within seven hundred metres,
   the swim solver stops looking below -40, and the
   fell-out-of-the-world net is told to skip it, exactly as it is for the
   mines. */
const CLUB_X = -420;
const CLUB_Z = 420;
const CLUB_Y = -300;

const MOON2_X = -260;
const MOON2_Z = -240;
const MOON2_TOP = 205;

// Mars — much farther out (a real trek with the jetpack). Home to a
// small clan of green gremlins that loop around the landing pad.
const MARS_X = 820;
const MARS_Z = -640;
const MARS_TOP = 240;

// Trader Joe's Galaxy — a floating archipelago of TJ's outposts,
// placed off in the opposite quadrant from Mars so the skyline reads
// uniquely from each world.
const TJS_X = -780;
const TJS_Z = 540;
const TJS_TOP = 120;
const TJS_ISLET_R = 22; // landing tolerance for fast-travel detection

// Gremlin Mines — a pocket dimension deep below the open ocean, well
// away from every walkable world (but inside the world-edge clamp in
// the physics tick). You only ever reach it through a ninja portal
// (Edge Island + City). It used to sit at (0,-300,0) — directly under
// the plaza — and its floor's collision box shadowed the city street,
// which made walkers sink straight through downtown. Never put world
// geometry under the city again.
const UNDER_X = 620;
const UNDER_Y = -300;
const UNDER_Z = 480;
// A mines run gives you three hearts. Take three hits and the gremlins
// throw you out — you keep the coins you banked, the cavern resets.
const MINES_HEARTS = 3;
// Coins: one per gold nugget, one per gremlin stomped, and a purse for
// putting the boss down.
const MINES_STOMP_COIN = 1;
const MINES_BOSS_COIN = 25;
// Ninja portal placements: behind the plaza on Edge Island, and in
// a dim alley between two city towers.
const NINJA_PORTAL_ISLAND = { x: ISLAND_X + SITE.ninjaPortal.x, y: ISLAND_TOP, z: ISLAND_Z + SITE.ninjaPortal.z };
const NINJA_PORTAL_CITY = { x: -40, y: 0, z: -54 };


// Movement feel — the canonical constants live in worldPhysics so
// every world (City, Island Explorer, …) shares the exact same body.
const ZIP_SPEED = 10; // zipline glide, m/s (start speed)
const ZIP_MAX_SPEED = 22; // the cable gets faster the longer you hold on
const THRUST = 50; // jetpack accel (net climb = THRUST - GRAVITY)

// Talkable NPCs: the island icons plus the five Palace housemates.
/** What a local says when your snowball lands on them. */
const SNOWBALL_REPLIES = ["Hey! Oh, it is ON.", "Brrr! Right down my collar.", "Nice arm. Now run.", "Ha! Missed me. Wait, no.", "My good coat!", "Snowball fight! Finally!"];

type NpcKey = "vibey" | "jerry" | "kage" | "ember" | "miso" | "pixel" | "shuri";
const MIN_CAM_DIST = 4.5;
const MAX_CAM_DIST = 750; // pinch all the way out to a god view

interface BuildingBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  base: number; // bottom of the solid column (>0 for floating worlds)
  height: number; // top of the solid column
  /**
   * Launch speed (m/s) when the player lands on this box's top. Only
   * clouds set it — everything else is solid ground you can stand on.
   *
   * This used to be inferred from altitude ("anything landed on between
   * y=140 and y=260 is a cloud"), which was wrong the moment a world
   * moved into that band: the Moon (top y=175), Moon II (205) and Mars
   * (240) all sat inside it, so every step on three entire worlds
   * trampolined you back into the sky. Bounciness is a property of the
   * surface, so it lives on the surface.
   */
  bouncy?: number;
}

// Deterministic rng — same pattern as Museum, so the city never
// reshuffles between visits.
function rng(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Neon "VIBE CITY" marquee sprite floating over the plaza.
function makeMarqueeSprite(): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, 1024, 256);
  ctx.font = "900 110px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "#2dd4a8";
  ctx.shadowBlur = 42;
  ctx.fillStyle = "#baffe9";
  ctx.fillText("VIBE CITY", 512, 128);
  ctx.shadowBlur = 0;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }),
  );
  sprite.scale.set(26, 6.5, 1);
  return sprite;
}

// Strip the "Armature|" prefix Quaternius rigs add to clip names.
function shortClipName(raw: string) {
  const afterPipe = raw.includes("|") ? raw.split("|")[1] : raw;
  return afterPipe.replace(/^Character_/, "");
}

/**
 * `?spawn=` targets that land you somewhere specific in the city.
 *
 * Half the world list is a `/city?spawn=…` link — Vibe Island, Powder Peak, the
 * moon, Mars, TJ's, Vibestar, the mines — so this set is what "going to a
 * world" means for most of the registry, and it has to be one list. It was two:
 * the effect below knew these nine, and the entry overlay knew nothing about
 * them, so every one of those links painted the character picker for a frame
 * before the effect dismissed it. You clicked Vibe Island and got somebody
 * else's screen, then a loading screen.
 */
const DIRECT_SPAWNS = new Set([
  "island",
  "firstdoor",
  "gravity",
  "gravitygate",
  "flipper",
  "portal",
  "hub",
  "club",
  "concert",
  "cinema",
  "cinema2",
  "opera",
  "ashram",
  "radio",
  "airport",
  "metro",
  "hollow",
  "bus",
  "placida",
  "zoo",
  "circus",
  "hill",
  "summit",
  "crooked",
  "cablecar",
  "ballpark",
  "roadster",
  "market",
  "biz",
  "replay",
  "pier",
  "theworld",
  "cruise",
  "ship",
  "sundeck",
  "worldlanding",
  "helipad",
  "worldbridge",
  "lounge",
  "heights",
  "cntower",
  "chinatown",
  "dudeheaven",
  "dude",
  "gallery",
  "heist",
  "bureau",
  "moon",
  "mars",
  "tjs",
  "ski",
  "vibestar",
  "underworld",
  "mines",
  "atlantis",
  "sub",
  "dome",
  "barnacle",
  "hall",
  "wilds",
  "pyramid",
  "tomb",
  "sphinx",
  "watchers",
  "falls",
  "statue",
  "wildsbridge",
  "oasis",
  "quarry",
  "colosseum",
  "chariot",
  "park",
  "vibepark",
  "themepark",
  "coaster",
  "rollercoaster",
  "hypernova",
  "droptower",
  "skydrop",
  "swing",
  "starswing",
  "burj",
  "burjvibe",
  "skydeck",
  "skyjump",
  "fountain",
  "fountains",
  "marina",
  "mielke",
  "spaceport",
  "lifestar",
  "lifelift",
  "commandcenter",
  "cradle",
  "hallofirsts",
  "theunknown",
  "blueprint",
  "bluecanyons",
  "longsteps",
  "lanterncut",
  "thepour",
  "filingroom",
  "firstgarden",
  "longvine",
  "glassjungle",
  "jungle",
  "junglebridge",
  "canopywalk",
  "fair",
  "worldsfair",
  "vibe64",
  "monorail",
  "puppets",
  "spire",
  "pavilions",
  "orbitron",
]);

/** The spawn target in a query string, if it is one we land directly at. */
function directSpawn(search: string): string | null {
  const s = new URLSearchParams(search).get("spawn");
  return s && DIRECT_SPAWNS.has(s) ? s : null;
}

/** `?sky=` pins a look; otherwise the sky opens on San Francisco's (src/city/sfClock.ts). */
function initialSky(): { look: SkyLook; dawn: boolean; pinned: boolean } {
  const pin = parseLook(new URLSearchParams(window.location.search).get("sky"));
  if (pin) return { look: pin, dawn: false, pinned: true };
  const c = clockSky();
  return { look: c.look, dawn: c.dawn, pinned: false };
}

export default function City() {
  // Passport: every world records that you were here. See lib/passport.ts.
  useWorldStamp("/city", "Vibe City");
  // Leaving ends this trip's loading screen, so the next trip in starts fresh.
  useEffect(() => () => endCityVisit(), []);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  // ?fresh=1 means the visitor was just auto-rolled into Edge Island
  // from the hub — skip the entry overlay and show a floating chip so
  // they can re-roll or open the full picker without ever seeing the
  // sign-in / character grid first.
  const isFreshDrop =
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("fresh") === "1";
  // /live — spectator broadcast mode: no entry overlay, no HUD, an
  // invisible camera anchor, and the AI director runs the show.
  const isLive = typeof window !== "undefined" && window.location.pathname === "/live";
  /* Arriving at a named destination is itself a choice about where to be, so
     the overlay asking where to be is skipped — and skipped from the *first*
     render rather than by an effect, which is the difference between not
     showing it and showing it briefly. */
  const firstSpawn = typeof window === "undefined" ? null : directSpawn(window.location.search);
  /* Except Vibe Island's own link, which opens on the picker over the Glide
     flyover and lands on the island when you press Enter (Jack, 2026-11-28). */
  // Skipped under navigator.webdriver so the island scripts land as before.
  const islandPicksFirst = firstSpawn === "island" && !(typeof navigator !== "undefined" && navigator.webdriver);
  const isDirectSpawn = !!firstSpawn && !islandPicksFirst;
  /* Everybody gets the picker over the flyover, returning or not (Jack, Dec 6
     2026: "that Choose Your Character screen with the city in the background
     is awesome and worth having still"). Going straight in as your last
     character (Dec 4) is now opt-in with `?returning`. */
  const isReturning = (() => {
    if (typeof window === "undefined" || isFreshDrop || isLive || firstSpawn) return false;
    if (!new URLSearchParams(window.location.search).has("returning")) return false;
    const q = new URLSearchParams(window.location.search);
    if (q.has("pick") || q.has("entry") || carouselRequested()) return false;
    try {
      const n = Number(localStorage.getItem("city.entries") ?? 0);
      const last = localStorage.getItem("city.lastEntered");
      const saved = localStorage.getItem("city.character");
      return n >= 2 && !!last && CHARACTERS.some((c) => c.name === saved);
    } catch {
      return false;
    }
  })();
  /* Back from a surprise reload (iOS memory kill, a deploy): straight in as
     the same character, on the spot you were standing. See src/city/resume.ts. */
  const resumeRef = useRef<ResumeNote | null | undefined>(undefined);
  if (resumeRef.current === undefined) {
    resumeRef.current =
      typeof window === "undefined" || isFreshDrop || isLive || firstSpawn
        ? null
        : (() => {
            const note = readResume(window.location.search, Date.now(), !!navigator.webdriver);
            try {
              const saved = localStorage.getItem("city.character");
              return note && CHARACTERS.some((c) => c.name === saved) ? note : null;
            } catch {
              return null;
            }
          })();
  }
  const isResuming = !!resumeRef.current;
  const [entered, setEntered] = useState(isFreshDrop || isLive || isDirectSpawn || isReturning || isResuming);
  /**
   * In the water, for the UI only.
   *
   * Set from the swim transitions in the frame loop — which fire exactly once
   * each way — rather than polled every frame, because this drives a React
   * render and swimming is a state you can be in for minutes at a time.
   */
  const [inWater, setInWater] = useState(false);
  const enteredRef = useRef(isFreshDrop || isLive || isDirectSpawn || isReturning || isResuming);
  // Leaving the city on purpose means the next visit starts with the picker.
  useEffect(() => () => clearResume(), []);
  /* The picker sits over a slow drone flyover of the real city
     (src/city/flyover.ts), Jack's pick on 2026-11-28. `?entry=glide|tour|classic`
     still shows the other looks, with a switcher, for comparison. */
  /* Desktop gets Drone, phones get Tour, the Vibe Island link gets Glide.
     `?entry=demo` opens with a switcher to try every look on the live city. */
  const entryParam = typeof window === "undefined" ? null : flyoverFromSearch(window.location.search);
  const entryDemo =
    !!entryParam || (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("entry") === "demo");
  const [entryLook, setEntryLook] = useState<ReturnType<typeof flyoverFromSearch>>(() => {
    if (entryParam) return entryParam;
    if (islandPicksFirst) return "glide";
    const phone = typeof window !== "undefined" && Math.min(window.innerWidth, window.innerHeight) < 700;
    return phone ? "tour" : "drone";
  });
  const flyoverRef = useRef(entryLook);
  flyoverRef.current = entryLook;
  const [flyReady, setFlyReady] = useState(false);
  /* The loading screen (CityLoader) stays up until the city has drawn twelve
     frames and, if you are already in, your character has arrived. */
  const [loadFrames, setLoadFrames] = useState(0);
  const [pilotReady, setPilotReady] = useState(false);
  const pilotReadyRef = useRef(false);
  pilotReadyRef.current = pilotReady;
  /* The cover-art screen stays until the city is warm underneath it, not
     just drawn once (src/city/warmReveal.ts, Jack Dec 4 2026). */
  const [warmReady, setWarmReady] = useState(false);
  /* "Choose while it loads" (Jack's F, Dec 3 2026), a prototype for now:
     `?entry=carousel` puts the character row on the loading screen, and the
     full picker is one link away. Today's picker is unchanged without it. */
  const carouselMode = !enteredRef.current && carouselRequested();
  // The row may already have been set aside (or a pick queued) on the shell's loader, before this mounted.
  const [carouselOn, setCarouselOn] = useState(() => carouselMode && carouselActive());
  const [showFreshChip, setShowFreshChip] = useState(isFreshDrop);
  const [liveLines, setLiveLines] = useState<string[]>([]);
  const [liveShot, setLiveShot] = useState("");

  // Fresh visitors picked an adventure with Vibey on /start — greet
  // them with a pointer that matches it, once the arrival cinematic
  // has had its moment.
  useEffect(() => {
    if (!isFreshDrop) return;
    let adv: string | null = null;
    try { adv = localStorage.getItem("vibe.adventure"); } catch { /* ignore */ }
    if (!adv) return;
    const tips: Record<string, [string, string]> = {
      explore: ["🌍 Explorer mode", "The zeppelin overhead is boardable, Powder Peak is through the east arch, and the moon takes wishes for golf."],
      build: ["🔨 Builder mode", "Find the God Orb in the sky and whisper a wish — real features get built from them. The Maker Portal spawns objects too."],
      create: ["🌱 Creator mode", "The Character Studio (west lawn) swaps your look, and the Vibe Maker portal turns prompts into objects."],
      connect: ["👥 Connect mode", "The plaza chat is live, THE PALACE ninjas love visitors, and VIBE FM by SnackFe sets the mood."],
    };
    const tip = tips[adv];
    if (!tip) return;
    const t = window.setTimeout(() => toast(tip[0], { description: tip[1] }), 9000);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [hud, setHud] = useState({
    alt: 0,
    spd: 0,
    jet: false,
    /** Off the ground: the flight readout only shows while you fly. */
    air: false,
    stars: 0,
    totalStars: 0,
    gems: 0,
    runMs: null as number | null,
    bestMs: null as number | null,
    nearIsland: false,
    nearMoon: false,
    nearMars: false,
    nearTjs: false,
    nearZip: false,
    riding: false,
    nearSwing: false,
    swinging: false,
    nearCow: false,
    /** Standing on the bad guys' hideout pad. */
    badPad: false,
    /** Next to a bad guy's car, close enough to hop on the roof. */
    nearBad: false,
    /** On a bad guy's roof right now. */
    ridingBad: false,
    /** Next to the warehouse's red ride-along button. */
    nearRideButton: false,
    /** In a bad guy's back seat, shooting out of the rear window. */
    gunner: false,
  });
  /** E on the hideout pad, F next to a bad guy: what the buttons do. */
  const badSummonRef = useRef<(() => void) | null>(null);
  const badRideRef = useRef<(() => void) | null>(null);
  /** The red button in the warehouse: straight into a bad guy's back seat. */
  const rideButtonRef = useRef<(() => void) | null>(null);
  // ✦ Vibey Coins, as a synchronous mirror of the one shared wallet: the city
  // adds and subtracts here and cityJar (below) syncs it with vibe-economy.
  const vibeBalanceRef = useRef(0);
  const [vibeBalanceTick, setVibeBalanceTick] = useState(0); // forces re-render
  const persistVibeBalanceRef = useRef<(() => void) | null>(null);
  const [purchases, setPurchases] = useState<Record<string, number>>({});
  // Repaints the SnackFe kiosk menu board (set once the island is built).
  const islandSnackRef = useRef<
    ((gems: number, owned: Record<string, number>, justBought?: string | null) => void) | null
  >(null);
  const travelRef = useRef<(() => void) | null>(null);
  const resetRunRef = useRef<(() => void) | null>(null);
  const islandSpawnRef = useRef<(() => void) | null>(null);
  const hubSpawnRef = useRef<(() => void) | null>(null);
  const moonSpawnRef = useRef<(() => void) | null>(null);
  const clubSpawnRef = useRef<(() => void) | null>(null);
  const concertSpawnRef = useRef<(() => void) | null>(null);
  const cinemaSpawnRef = useRef<(() => void) | null>(null);
  const cinemaUpstairsRef = useRef<(() => void) | null>(null);
  const operaSpawnRef = useRef<(() => void) | null>(null);
  const ashramSpawnRef = useRef<(() => void) | null>(null);
  const radioSpawnRef = useRef<(() => void) | null>(null);
  const metroSpawnRef = useRef<((where: "metro" | "hollow") => void) | null>(null);
  const placidaSpawnRef = useRef<(() => void) | null>(null);
  const gallerySpawnRef = useRef<(() => void) | null>(null);
  const heistSpawnRef = useRef<(() => void) | null>(null);
  const marsSpawnRef = useRef<(() => void) | null>(null);
  const tjsSpawnRef = useRef<(() => void) | null>(null);
  // Mars minigame: hunt down all the gremlins. The 3D scene owns the
  // truth (see mars.ts); these refs/state mirror it for the HUD chip.
  const marsResetRef = useRef<(() => void) | null>(null);
  const MARS_MAX_HEARTS = 3;
  const [marsGame, setMarsGame] = useState({
    onMars: false,
    alive: 0,
    total: 0,
    hearts: MARS_MAX_HEARTS,
    runMs: 0 as number, // ms since timer started; 0 = not started
    running: false,
    cleared: false,
    bestMs: null as number | null,
  });
  // Mirror for the tick loop without re-binding.
  const marsGameRef = useRef(marsGame);
  useEffect(() => {
    marsGameRef.current = marsGame;
  }, [marsGame]);
  // Keep the SnackFe kiosk board in sync with gems + what you've bought.
  useEffect(() => {
    islandSnackRef.current?.(hud.gems, purchases);
  }, [hud.gems, purchases]);
  // Buy a snack straight from the order rail (reuses the exact economy
  // path the old popup used, so balances/persistence are unchanged).
  const buySnack = (item: (typeof SNACK_MENU)[number]) => {
    if (vibeBalanceRef.current < item.cost) return;
    vibeBalanceRef.current -= item.cost;
    setVibeBalanceTick((n) => n + 1);
    persistVibeBalanceRef.current?.();
    const nextOwned = { ...purchases, [item.name]: (purchases[item.name] ?? 0) + 1 };
    setPurchases(nextOwned);
    setSnackMsg(`${item.emoji} ${item.msg}`);
    islandSnackRef.current?.(Math.max(0, Math.round(vibeBalanceRef.current)), nextOwned, item.name);
  };
  // Brief invulnerability after a hit so a single touch costs one heart.
  const marsInvulnRef = useRef(0);
  // Sky-island mini games (Mole Meadow / Crystal Climb / Shrine Dive /
  // Lantern Echo). The 3D module owns the game state; these mirror just
  // enough for the HUD chip + start/quit buttons.
  const skyGamesRef = useRef<SkyGamesWorld | null>(null);
  // Vibe Island arrival: a sky-gradient title card that fades out while
  // the camera swoops in, hiding the first-load pop-in.
  const [arriving, setArriving] = useState(false);
  const [gameHud, setGameHud] = useState<string | null>(null);
  const [nearGamePrompt, setNearGamePrompt] = useState<{ key: SkyGameKey; name: string } | null>(null);
  // Zeppelin helm: "aboard" once you're standing on the deck, "piloting"
  // once you take the wheel. The ref is what the render loop reads.
  const [zepMode, setZepMode] = useState<"off" | "aboard" | "piloting">("off");
  const [mountKind, setMountKind] = useState<MountKind | null>(null);
  const activeMountRef = useRef<MountKind | null>(null);
  const mountActionRef = useRef<((kind: MountKind | null) => void) | null>(null);
  /**
   * The mount you are standing next to (or on), if any. Riding one works like
   * getting into a car: walk up, press F or tap the one prompt. It used to be
   * a pair of "Ride" buttons shown anywhere within 100 m of the island, which
   * on a phone sat on top of the joystick.
   */
  const [nearMount, setNearMount] = useState<MountKind | null>(null);
  const [skyTagOn, setSkyTagOn] = useState(false);
  const skyTagRef = useRef(false);
  const diveMountRef = useRef(false);
  const [skyStatus, setSkyStatus] = useState("Waiting for another rider");
  const zepPilotRef = useRef(false);
  const zepHelmRef = useRef<((on: boolean) => void) | null>(null);
  // Gremlin Mines (underground) — world handle + per-tick state.
  const undergroundWorldRef = useRef<UndergroundWorld | null>(null);
  const undergroundActiveRef = useRef(false);
  const undergroundInvulnRef = useRef(0);
  // Hearts live in a ref because the render loop reads them every frame;
  // the state above is only the HUD's copy.
  const minesHeartsRef = useRef(MINES_HEARTS);
  // Edge-detects the boss's charge tell so the warning banner and its
  // sound fire once per charge, not once per frame.
  const bossWarnRef = useRef(false);
  // Snapshot of who you were before entering, so exit restores everything.
  const ninjaStateRef = useRef<{ prevChar: string; prevJet: string; returnPos: { x: number; y: number; z: number } } | null>(null);
  const ninjaHurtRef = useRef<((knockFromX: number, knockFromZ: number) => void) | null>(null);

  // Load best time once.
  useEffect(() => {
    const raw = localStorage.getItem("city.bestMarsRun");
    if (raw) {
      const n = parseInt(raw, 10);
      if (Number.isFinite(n)) setMarsGame((g) => ({ ...g, bestMs: n }));
    }
  }, []);
  const routerLocation = useLocation();

  // Touch controls write straight into these; the tick reads them.
  const touchMoveRef = useRef<TouchMove>({ x: 0, y: 0 });
  const touchJetRef = useRef(false);
  /** Phone weapon bar: folded to one button until tapped. */
  const [armsOpen, setArmsOpen] = useState(false);
  useEffect(() => {
    if (!armsOpen) return;
    const t = window.setTimeout(() => setArmsOpen(false), 6000);
    return () => window.clearTimeout(t);
  }, [armsOpen]);
  /** The on-screen fire button, held. */
  const touchFireRef = useRef(false);
  /** GTA Junior: stars, cops and the gun in your hand. */
  const [squad, setSquad] = useState<Bodyguards | null>(null);
  const [mayhemHud, setMayhemHud] = useState<MayhemHud>({
    stars: 0, forgiveIn: null, cops: 0, gun: null, owned: [], bads: 0, bombs: null, atStall: false,
    chopper: null, hp: null,
  });
  /**
   * "Can die" mode (Jack, Nov 28 2026): off by default, because the city is a
   * place you can not die; on, the police and the chopper take your health
   * and at zero you are wiped out and wake up outside the police station,
   * heat cleared, like GTA. Per device; `?die=1` turns it on for a script.
   */
  const [canDie, setCanDie] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    const q = new URLSearchParams(window.location.search).get("die");
    if (q === "1" || q === "on") return true;
    if (q === "0" || q === "off") return false;
    try {
      return localStorage.getItem("city.canDie") === "1";
    } catch {
      return false;
    }
  });
  const canDieRef = useRef(canDie);
  canDieRef.current = canDie;
  /** Wiped out in "Can die" mode: a timestamp, the overlay shows ~3 s. */
  const [downFx, setDownFx] = useState(0);
  useEffect(() => {
    if (downFx <= 0) return;
    const timer = window.setTimeout(() => setDownFx(0), 3200);
    return () => window.clearTimeout(timer);
  }, [downFx]);
  /**
   * Camera mode, from the world controls (Jack, Nov 27 2026): the drag-to-orbit
   * view we always had, a chase cam that swings in behind wherever you face
   * (no dragging needed), or first person. Per device.
   */
  const [camMode, setCamMode] = useState<CamMode>(() => loadCamMode());
  /** Glitch Guard: Auto, or a tier the player pinned. See `src/city/glitchGuard.ts`. */
  const [guardMode, setGuardMode] = useState<GuardMode>(() => loadGuardMode());
  const [guardTier, setGuardTier] = useState<string>("");
  const [guardStats, setGuardStats] = useState<ReturnType<GlitchGuard["stats"]> | null>(null);
  const glitchGuardRef = useRef<GlitchGuard | null>(null);
  const camModeRef = useRef<CamMode>(camMode);
  camModeRef.current = camMode;
  /** The third person to come back to from first: whichever was last in use. */
  const thirdRef = useRef<CamMode>("default");
  if (camMode !== "first") thirdRef.current = camMode;
  /** A ride or a game has the camera and only one view of it (set by the frame loop). */
  const camOwnedRef = useRef(false);
  /** V, and the view chip in More. On a ride with two views of its own it is that ride's. */
  const readView = useCallback((): ViewNow | null => {
    const bp = blueprintRef.current, park = parkRef.current;
    if (bp?.riding() === "slide") return { first: bp.slideFirst() };
    if (park?.riding() === "coaster") return { first: park.ui().view === "pov" };
    return camOwnedRef.current ? null : { first: camModeRef.current === "first" };
  }, []);
  const flipView = useCallback(() => {
    const bp = blueprintRef.current, park = parkRef.current;
    if (bp?.riding() === "slide") return bp.toggleView();
    if (park?.riding() === "coaster") return park.toggleView();
    if (camOwnedRef.current) {
      toast("This one has a single view", { id: "one-view", duration: 1600 });
      return;
    }
    const next = flipCamMode(camModeRef.current, thirdRef.current);
    camModeRef.current = next;
    setCamMode(next);
    saveCamMode(next);
  }, []);
  const mayhemCycleRef = useRef<(() => void) | null>(null);
  /** What the number keys see: the guns you own and the one in hand. */
  const mayhemSlotsRef = useRef<{ owned: GunKind[]; gun: GunKind | null }>({ owned: [], gun: null });
  const mayhemRef = useRef<Mayhem | null>(null);
  const touchThrowRef = useRef(false);
  /** Opened from the Vibe Arms stall in town: the shop opens on its weapons. */
  const [shopWeaponsFirst, setShopWeaponsFirst] = useState(false);
  // Whimsical fall-damage respawn — set to a timestamp; UI shows splat for ~1.6s.
  const [respawnFx, setRespawnFx] = useState(0);
  /** When the last cut between the street and the platforms happened, for the fade. */
  const [metroFade, setMetroFade] = useState(0);
  const metroFadeLabel = useRef("");
  const [fallDamageEnabled, setFallDamageEnabled] = useState(() => {
    if (typeof window === "undefined") return false;
    const saved = localStorage.getItem("city.fallDamage");
    if (saved) return saved === "on";
    return localStorage.getItem("city.jetpack") === "none";
  });
  const fallDamageEnabledRef = useRef(fallDamageEnabled);
  const isTouch =
    typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;

  useEffect(() => {
    fallDamageEnabledRef.current = fallDamageEnabled;
    localStorage.setItem("city.fallDamage", fallDamageEnabled ? "on" : "off");
  }, [fallDamageEnabled]);

  useEffect(() => {
    if (respawnFx <= 0) return;
    const timer = window.setTimeout(() => setRespawnFx(0), 1800);
    return () => window.clearTimeout(timer);
  }, [respawnFx]);

  useEffect(() => {
    if (metroFade <= 0) return;
    const timer = window.setTimeout(() => setMetroFade(0), 900);
    return () => window.clearTimeout(timer);
  }, [metroFade]);



  // Multiplayer lobby + community terminal.
  const mpRef = useRef<Multiplayer | null>(null);
  const agentResidentsRef = useRef<AgentResidents | null>(null);
  // Tag mini-game: walk into another real player to score a tag; streak
  // decays if you loiter. Instantiated lazily so it survives HMR.
  const tagGameRef = useRef<TagGame | null>(null);
  if (!tagGameRef.current) tagGameRef.current = createTagGame();
  const playLocalEmoteRef = useRef<((emote: EmoteName) => void) | null>(null);
  /** Start / change / stop the body dance. Owned by the canvas effect. */
  const setDanceRef = useRef<((id: string | null) => void) | null>(null);
  /** Mirrored into React only so the HUD can name what you're doing. */
  const [activeDance, setActiveDance] = useState<string | null>(null);
  const playLocalChatRef = useRef<((text: string) => void) | null>(null);
  const [emoteWheelOpen, setEmoteWheelOpen] = useState(false);
  // Nearby person (player or agent) for bump/message HUD buttons.
  const [nearPerson, setNearPerson] = useState<PersonTarget | null>(null);
  const nearPersonRef = useRef<PersonTarget | null>(null);
  useEffect(() => { nearPersonRef.current = nearPerson; }, [nearPerson]);
  const [chatTarget, setChatTarget] = useState<PersonTarget | null>(null);
  const [duelTarget, setDuelTarget] = useState<PersonTarget | null>(null);
  const [nearGraffiti, setNearGraffiti] = useState(false);
  const [nearNews, setNearNews] = useState(false);
  const [nearStudio, setNearStudio] = useState(false);
  const [graffitiText, setGraffitiText] = useState("");
  const [graffitiSending, setGraffitiSending] = useState(false);
  const graffitiWallRef = useRef<{ refresh: () => void } | null>(null);
  // Floating world-space bubbles for the nearest person + Jerry. The render
  // loop projects 3D positions into these divs every frame via direct DOM
  // mutation, so React doesn't re-render at 60fps.
  const floatPersonRef = useRef<HTMLDivElement>(null);
  const floatJerryRef = useRef<HTMLDivElement>(null);
  const jerryWorldRef = useRef<{ x: number; y: number; z: number } | null>(null);
  // Mobile: the whole world-controls chip row collapses behind a single
  // ⋯ button so the 3D view isn't buried under HUD pills. md+ shows it
  // inline like before.
  const [hudMenuOpen, setHudMenuOpen] = useState(false);
  // Quests and Story live in the toolbar; their panels are still drawn by
  // QuestHud and StoryHud, which take these as controlled props.
  const [questsOpen, setQuestsOpen] = useState(false);
  const [storyOpen, setStoryOpen] = useState(false);
  /**
   * Desktop keeps the everyday buttons in one row (sound, sky, God mode,
   * emote, character, island, chat) and folds the rest behind "More". Phones
   * already fold everything into the ⋯ menu, so they see all of them there.
   */
  const [deskMore, setDeskMore] = useState(false);
  /** Photo Mode (P, or 📸 Photo under More): see components/city/PhotoMode.tsx. */
  const [photoOpen, setPhotoOpen] = useState(false);
  /** Replay (🎬 under More): keeps the last half minute, see components/city/ReplayHud.tsx. */
  const [replayOn, setReplayOn] = useState(loadReplayOn);
  const replayCanvas = useCallback(() => canvasRef.current, []);
  const photoCaptureRef = useRef<(() => HTMLCanvasElement | null) | null>(null);
  const photoPlaceRef = useRef("Vibe City");
  const deskMoreCls = deskMore ? "" : "md:hidden";
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const whatsNewUnseen = useUnseenCount();
  const dailyWaiting = useUnwatchedDaily() !== null;
  const [chatOpen, setChatOpen] = useState(false);
  const chatOpenRef = useRef(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatDraft, setChatDraft] = useState("");
  const [chatTab, setChatTab] = useState<"near" | "all">("near");
  const [chatUnread, setChatUnread] = useState(0);
  const [peers, setPeers] = useState({ count: 1, online: false });
  // 🗺️ The live map (minimap + M for the full map): see LiveMap.tsx.
  const [mapOpen, setMapOpen] = useState(false);
  const liveMapRef = useRef<LiveMapFeed | null>(null);
  const [playerName, setPlayerName] = useState(() => {
    const stored = localStorage.getItem("city.playerName");
    if (stored) return stored;
    // First-time visitor: seed a fun, memorable name so the entry
    // screen has something to show without forcing them to type.
    const generated = generateFunName();
    localStorage.setItem("city.playerName", generated);
    return generated;
  });
  // First-entry name modal: only used as a fallback now that the
  // entry screen collects the name up front. Stays closed unless
  // the user explicitly reopens it from the HUD.
  const [nameModalOpen, setNameModalOpen] = useState(false);

  // ---- Unified community feed: merge the agent lobby (`world_messages`)
  // into the same terminal as live player chat, and let humans post into
  // the agent feed so OpenClaw / Telegram agents see what we say.
  // History on mount + realtime stream after.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("world_messages")
        .select("id, speaker, body, created_at, kind")
        .eq("room_id", "vibe-lobby")
        .order("created_at", { ascending: false })
        .limit(20);
      if (cancelled || !data) return;
      const seeded: ChatMessage[] = data
        .reverse()
        .filter((m) => m.body && m.kind !== "system" && !isBlocked(m.speaker ?? undefined))
        .map((m) => ({
          id: `world-${m.id}`,
          name: m.speaker || "agent",
          text: m.body as string,
          ts: new Date(m.created_at as string).getTime(),
          agent: true,
        }));
      setChatMessages((prev) => {
        // Avoid duplicating anything the realtime channel may have raced in.
        const seen = new Set(prev.map((p) => p.id));
        const merged = [...seeded.filter((m) => !seen.has(m.id)), ...prev];
        return merged.slice(-80);
      });
    })();
    const channel = supabase
      .channel("city-world-messages")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "world_messages", filter: "room_id=eq.vibe-lobby" },
        (payload) => {
          const row = payload.new as { id: string; speaker?: string; body?: string; kind?: string; created_at: string };
          if (!row.body || row.kind === "system") return;
          if (isBlocked(row.speaker)) return;
          noteSafetyContent("city", { name: row.speaker || "agent", text: row.body });
          const msg: ChatMessage = {
            id: `world-${row.id}`,
            name: row.speaker || "agent",
            text: row.body,
            ts: new Date(row.created_at).getTime(),
            agent: true,
          };
          setChatMessages((prev) =>
            prev.some((p) => p.id === msg.id) ? prev : [...prev.slice(-79), msg],
          );
          if (!chatOpenRef.current) setChatUnread((n) => n + 1);
        },
      )
      .subscribe();
    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, []);

  // A block takes the blocked player's lines out of the terminal at once
  // (new ones are already dropped where they arrive).
  useEffect(
    () =>
      subscribeSafety(() =>
        setChatMessages((prev) => {
          const kept = prev.filter((m) => m.self || !isBlocked(m.name, m.fromId));
          return kept.length === prev.length ? prev : kept;
        }),
      ),
    [],
  );


  // Talkable NPCs (Vibey + Jerry): proximity-gated LLM conversations
  // through the unit7-chat edge function, one dialog at a time.
  const [nearVibey, setNearVibey] = useState(false);
  const [nearJerry, setNearJerry] = useState(false);
  const [nearSnackfe, setNearSnackfe] = useState(false);
  // Powder Peak travel prompts + on-snow hint chip.
  const [nearSkiGate, setNearSkiGate] = useState(false);
  const [nearSkiReturn, setNearSkiReturn] = useState(false);
  const [onPowderPeak, setOnPowderPeak] = useState(false);
  const [moonGolfHud, setMoonGolfHud] = useState<string | null>(null);
  // Rebel Defense (the Vibe Star shooter): HUD + hit flash + prompts.
  const [rebelHud, setRebelHud] = useState<{ active: boolean; wave: number; kills: number; hp: number } | null>(null);
  const [nearBlasterRack, setNearBlasterRack] = useState(false);
  const [rebelFlash, setRebelFlash] = useState(0);
  const rebelStartRef = useRef<(() => void) | null>(null);
  const rebelFireRef = useRef<(() => void) | null>(null);
  const vibeStarSpawnRef = useRef<(() => void) | null>(null);
  // Co-op: remote peers' Rebel Defense events (wave syncs + kills).
  const rebelRemoteRef = useRef<((ev: RebelEvent) => void) | null>(null);
  // THE GETAWAY — the chaseable city heist. HUD chip while it's loose.
  const [heistChaseOn, setHeistChaseOn] = useState(false);
  // The ten talkable pedestrians (src/city/folk).
  const folkRef = useRef<Folk | null>(null);
  const [folkNear, setFolkNear] = useState<FolkDef | null>(null);
  const [folkOpen, setFolkOpen] = useState<FolkDef | null>(null);
  const folkNearRef = useRef<FolkDef | null>(null);
  const folkOpenRef = useRef<FolkDef | null>(null);
  const openFolk = useCallback((d: FolkDef | null) => {
    folkOpenRef.current = d;
    setFolkOpen(d);
    folkRef.current?.engage(d?.id ?? null);
  }, []);
  // Let players dismiss the bounty chip; it comes back on the next heist.
  const [heistChipDismissed, setHeistChipDismissed] = useState(false);
  useEffect(() => {
    if (heistChaseOn) setHeistChipDismissed(false);
  }, [heistChaseOn]);
  const skiTravelRef = useRef<((to: "peak" | "island") => void) | null>(null);

  // God Orb wish portal — click the sky orb, ask the universe for
  // anything, it lands in the build queue (and Jack's Telegram).
  const [wishOpen, setWishOpen] = useState(false);
  const [wishText, setWishText] = useState("");
  const [wishSending, setWishSending] = useState(false);
  const [wishDone, setWishDone] = useState(false);
  const wishBurstRef = useRef<(() => void) | null>(null);
  // Vibe karts: which parked kart is in hop-on range, and which one
  // (if any) we're driving. The ref mirrors state for the tick loop.
  const [nearKart, setNearKart] = useState(-1);
  const [drivingKart, setDrivingKart] = useState(-1);
  /** Health of whatever you are driving, 0..100, for the meter. */
  const [driveHp, setDriveHp] = useState(MAX_HEALTH);
  const drivingKartRef = useRef(-1);
  const enterKartRef = useRef<((i: number) => void) | null>(null);
  const exitKartRef = useRef<(() => void) | null>(null);
  /**
   * The traffic car standing in hop-in range, if any.
   *
   * Separate from `nearKart` because the two parked vibe karts are fixed
   * objects with an index into `kartStates`, and a city car is a fleet member
   * identified by its own id — see `src/city/traffic.ts`. They share the
   * driving physics and the hop-out button; only the way you get in differs.
   */
  const [nearRide, setNearRide] = useState(-1);
  const enterRideRef = useRef<((id: number) => void) | null>(null);
  const [snackMsg, setSnackMsg] = useState<string | null>(null);
  // The order-rail flavor line fades on its own a few seconds after a buy.
  useEffect(() => {
    if (!snackMsg) return;
    const t = window.setTimeout(() => setSnackMsg(null), 3500);
    return () => window.clearTimeout(t);
  }, [snackMsg]);
  const [npcTarget, setNpcTarget] = useState<NpcKey | null>(null);
  const [vibeyThinking, setVibeyThinking] = useState(false);
  const [vibeyDraft, setVibeyDraft] = useState("");
  const [npcLogs, setNpcLogs] = useState<
    Record<NpcKey, Array<{ who: "you" | "npc"; text: string }>>
  >({ vibey: [], jerry: [], kage: [], ember: [], miso: [], pixel: [], shuri: [] });
  const npcHistoryRef = useRef<
    Record<NpcKey, Array<{ role: "user" | "assistant"; content: string }>>
  >({ vibey: [], jerry: [], kage: [], ember: [], miso: [], pixel: [], shuri: [] });
  // Which Palace housemate is in talk range (key + display name).
  const [nearNinjaCast, setNearNinjaCast] = useState<{ key: NpcKey; name: string } | null>(null);
  const vibeyExciteRef = useRef<(() => void) | null>(null);
  const zipGrabRef = useRef<(() => void) | null>(null);
  const swingGrabRef = useRef<(() => void) | null>(null);
  const mooRef = useRef<(() => void) | null>(null);

  // Voice mode: a live ElevenLabs conversation with Vibey.
  const [voiceState, setVoiceState] = useState<"off" | "connecting" | "listening" | "speaking">(
    "off",
  );
  const voiceRef = useRef<VibeyVoiceSession | null>(null);
  const endVoice = () => {
    void voiceRef.current?.end().catch(() => {});
    voiceRef.current = null;
    setVoiceState("off");
  };
  const beginVoice = async () => {
    setVoiceState("connecting");
    try {
      voiceRef.current = await startVibeyVoice({
        onMode: (mode) => {
          setVoiceState(mode);
          if (mode === "speaking") vibeyExciteRef.current?.();
        },
        onMessage: (source, text) => {
          setNpcLogs((l) => ({
            ...l,
            vibey: [...l.vibey, { who: source === "ai" ? ("npc" as const) : ("you" as const), text }],
          }));
        },
        onEnd: () => setVoiceState("off"),
        onError: () => {
          setNpcLogs((l) => ({
            ...l,
            vibey: [
              ...l.vibey,
              { who: "npc" as const, text: "(voice line crackles — let's try that again)" },
            ],
          }));
        },
      });
    } catch {
      setVoiceState("off");
      setNpcLogs((l) => ({
        ...l,
        vibey: [
          ...l.vibey,
          {
            who: "npc" as const,
            text: "I couldn't open the voice line — check the mic permission and try again.",
          },
        ],
      }));
    }
  };
  // The sky to open on: `?sky=` if pinned, otherwise San Francisco's right now.
  const [sky0] = useState(initialSky);
  const [dayMode, setDayMode] = useState(() => isDayLook(sky0.look));
  // GOD MODE — weather over the whole world. Local to you: the day/night
  // switch is lobby-wide because everyone shares one sky, but the storm
  // is yours to summon.
  const [weatherKind, setWeatherKind] = useState<WeatherKind>("clear");
  // For the frame loop, which saves the loading screen's "last frame".
  const weatherKindRef = useRef<WeatherKind>("clear");
  weatherKindRef.current = weatherKind;
  const [godPanelOpen, setGodPanelOpen] = useState(false);
  // Glitch Guard readout, only while the panel that shows it is open.
  useEffect(() => {
    if (!godPanelOpen) return;
    const read = () => setGuardStats(glitchGuardRef.current?.stats() ?? null);
    read();
    const t = window.setInterval(read, 1000);
    return () => window.clearInterval(t);
  }, [godPanelOpen]);
  const weatherRef = useRef<WeatherSystem | null>(null);
  const setWeatherRef = useRef<((k: WeatherKind) => void) | null>(null);
  const dayModeRef = useRef(isDayLook(sky0.look));
  /** Which of the four skies: Day, Sunset, Night, Aurora. See src/city/sky.ts. */
  const skyLookRef = useRef<SkyLook>(sky0.look);
  const [skyLook, setSkyLook] = useState<SkyLook>(skyLookRef.current);
  /**
   * The sky follows San Francisco's sun (src/city/sfClock.ts) unless
   * something holds it until a moment: God mode's button (shared, 30 min),
   * Nimbus (this device, 30 min), a story cut, a dev hook or `?sky=` (for
   * good). When the hold runs out the clock eases the sky back.
   */
  const skyHoldUntilRef = useRef(sky0.pinned ? Infinity : 0);
  /** The hold came from the shared row (God mode's button), so a newer row may lift it. */
  const skyHoldSharedRef = useRef(false);
  /** A Sunset look that is really a sunrise, lit from the east. */
  const skyDawnRef = useRef(sky0.dawn);
  const [skyOnClock, setSkyOnClock] = useState(!sky0.pinned);
  // The weather has to re-apply itself whenever the sky changes, and the
  // sky can change from three places (the button, a peer, the DB), so the
  // current value is mirrored here rather than threaded through each one.
  useEffect(() => { dayModeRef.current = dayMode; }, [dayMode]);
  // The Verse-wide "all sound off" (worldSound.ts), saved on this device: the
  // Sound panel and Settings both write it, and every game sound, video and
  // the music follow it. `muted` here mirrors it so the city's own systems
  // can also stop work they would only do to make sound.
  const [muted, setMuted] = useState(() => worldSound().muted);
  useEffect(() => onWorldSound((s) => setMuted(s.muted)), []);
  /** Mirror of `muted`, so audio created from a frame loop or a raw key
   *  handler starts at the right level without re-creating the callback. */
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  useEffect(
    () => () => {
      soundtrack().claim("city-mute", false);
      soundtrack().setWorldCue(undefined);
    },
    [],
  );
  const soundsRef = useRef<CitySounds | null>(null);
  const landmarksRef = useRef<Landmarks | null>(null);
  /** Side quests: Granny's pets, fishing, street races, the Sky Sprint. See src/city/quests. */
  const questsRef = useRef<Quests | null>(null);
  const storyRef = useRef<Story | null>(null);
  const questHatRef = useRef<((id: string | null) => void) | null>(null);
  const questWarpRef = useRef<((at: [number, number, number]) => void) | null>(null);
  // The Wizard (src/wizard): wishes become things, shared live through Supabase.
  const [wizardApi, setWizardApi] = useState<WizardController | null>(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const wizardOpenRef = useRef(false);
  wizardOpenRef.current = wizardOpen;
  // Walk up to him to talk: the prompt only shows within a few metres.
  const [wizardNear, setWizardNear] = useState(false);
  const playerNameForWizard = useRef("a traveller");
  playerNameForWizard.current = playerName || "a traveller";
  /** The dance track. Created on the same gesture the sound effects are. */
  const musicRef = useRef<CityMusic | null>(null);
  /**
   * Bring the audio up, if it is not already.
   *
   * An AudioContext needs a user gesture, and the city has several front doors
   * — the entry screen's button, a VR session, and arriving from the hub with
   * `?fresh=1`, which skips the screen entirely and so never had a click to
   * hang this on. That last one meant a visitor coming from the lobby got a
   * silent city: no chimes, no thud on landing, and now no music. Every
   * gesture that can plausibly be the first one calls this instead of
   * repeating the two constructors.
   */
  const ensureAudioRef = useRef<(() => void) | null>(null);
  const arcadeMusicRef = useRef<{ setMuted(m: boolean): void } | null>(null);
  // The Vibe Bowl (src/city/concert): its sound, what is playing while you
  // are there, whether you are up on the stage, and the solo button.
  const concertMusicRef = useRef<{ setMuted(m: boolean): void } | null>(null);
  const [concertNow, setConcertNow] = useState<NowPlaying | null>(null);
  const [onConcertStage, setOnConcertStage] = useState(false);
  const onConcertStageRef = useRef(false);
  const concertSoloRef = useRef<(() => void) | null>(null);
  const concertExternalRef = useRef<((on: boolean) => void) | null>(null);
  /** Dancers within earshot, including you — mirrored out for the HUD. */
  const [danceCrowd, setDanceCrowd] = useState(0);
  // The Vibe Cinema (src/city/cinema): what is on, and the seat.
  const [cinemaUi, setCinemaUi] = useState<CinemaUi | null>(null);
  const cinemaSeatRef = useRef<(() => void) | null>(null);
  const cinemaCanSitRef = useRef(false);
  const cinemaUnmuteRef = useRef<(() => void) | null>(null);
  const cinemaPickRef = useRef<((key: string | null) => void) | null>(null);
  const cinemaPauseRef = useRef<(() => void) | null>(null);
  const cinemaAttachRef = useRef<((host: HTMLElement | null) => void) | null>(null);
  const cinemaAttach = useCallback((host: HTMLElement | null) => cinemaAttachRef.current?.(host), []);
  const [cinemaLibrary, setCinemaLibrary] = useState(false);
  const [cinemaFull, setCinemaFull] = useState(false);
  // The Vibe Opera House (src/city/opera): what the orchestra is playing, and the seat.
  const [operaUi, setOperaUi] = useState<OperaUi | null>(null);
  const operaSeatRef = useRef<(() => void) | null>(null);
  const operaCanSitRef = useRef(false);
  // Benches anywhere in the city (src/city/seats.ts): "near" shows Sit down, "seated" shows Stand up.
  const [benchUi, setBenchUi] = useState<"near" | "seated" | null>(null);
  const benchSitRef = useRef<(() => void) | null>(null);
  const benchCanSitRef = useRef(false);
  // The Vibe Ashram (src/city/ashram): the class, the cushions, the bowl, the candles.
  const [ashramUi, setAshramUi] = useState<AshramUi | null>(null);
  // The Deep Blue (src/city/abyss): Atlantis, Barnacle Bottom, the Vibe Nautilus.
  const abyssUiRef = useRef<(() => AbyssUi) | null>(null);
  const abyssRef = useRef<Abyss | null>(null);
  const abyssActRef = useRef<(() => boolean) | null>(null);
  const abyssSpawnRef = useRef<((where: "atlantis" | "sub" | "dome" | "town" | "hall") => void) | null>(null);
  /** The phone's Rise / Dive buttons at the helm: +1, -1 or 0. */
  const abyssTouchRiseRef = useRef(0);
  const ashramActRef = useRef<(() => void) | null>(null);
  const ashramCanActRef = useRef(false);
  // Vibe Hill (src/city/cableCar): cable cars up a steep hill, the Crooked Street Dash down.
  const [hillUi, setHillUi] = useState<CableCarUi | null>(null);
  const hillRef = useRef<VibeHill | null>(null);
  const hillActRef = useRef<(() => void) | null>(null);
  const hillBellRef = useRef<(() => void) | null>(null);
  const hillSpawnRef = useRef<((where?: string) => void) | null>(null);
  // The Party Bus (src/city/partyBus): a dance floor on wheels that tours the city.
  const [busUi, setBusUi] = useState<PartyBusUi | null>(null);
  const [busInvite, setBusInvite] = useState<BusInvite | null>(null);
  const busActRef = useRef<(() => void) | null>(null);
  const busCanActRef = useRef(false);
  const hillCanActRef = useRef(false);
  const busCallRef = useRef<(() => void) | null>(null);
  const busJoinRef = useRef<(() => void) | null>(null);
  const dismissBusInvite = useCallback(() => setBusInvite(null), []);
  // The Vibe Metro (src/city/metro): kiosks, trains, the Ghost Line and The Hollow.
  const [metroUi, setMetroUi] = useState<MetroUi | null>(null);
  const metroActRef = useRef<(() => void) | null>(null);
  const metroCanActRef = useRef(false);
  /** THE BASEMENT's stairwell disc on the plaza: a prompt, never a trapdoor. */
  const clubActRef = useRef<(() => void) | null>(null);
  const clubCanActRef = useRef(false);
  const [clubPrompt, setClubPrompt] = useState(false);
  // Placida (src/city/village): the island village off the north shore.
  const [placidaUi, setPlacidaUi] = useState<PlacidaUi | null>(null);
  const placidaActRef = useRef<(() => void) | null>(null);
  const placidaCanActRef = useRef(false);
  // The Vibe Safari (src/city/zoo): the jeep, the Safari Log, the Golden Giraffe.
  const zooRef = useRef<Zoo | null>(null);
  const zooSpawnRef = useRef<(() => void) | null>(null);
  const zooActRef = useRef<(() => void) | null>(null);
  const zooSnapRef = useRef<(() => void) | null>(null);
  const zooHopRef = useRef<(() => void) | null>(null);
  // The Wilds (src/city/wilds): the second land over the bridge, the Great Pyramid.
  const wildsRef = useRef<Wilds | null>(null);
  const wildsSpawnRef = useRef<((which: WildsSpawn) => void) | null>(null);
  const wildsActRef = useRef<(() => void) | null>(null);
  // The Vibe Circus (src/city/circus): rides, the ringmaster, Balloon Blades.
  const circusRef = useRef<Circus | null>(null);
  const circusSpawnRef = useRef<(() => void) | null>(null);
  const circusActRef = useRef<(() => void) | null>(null);
  const circusHopRef = useRef<(() => void) | null>(null);
  const circusLeapRef = useRef(0);
  const circusKnifeLeaveRef = useRef<(() => void) | null>(null);
  // The Vibe Ballpark (src/city/ballpark): the Home Run Derby off the north shore.
  const ballparkRef = useRef<Ballpark | null>(null);
  const ballparkSpawnRef = useRef<(() => void) | null>(null);
  const ballparkActRef = useRef<(() => void) | null>(null);
  const ballparkLeaveRef = useRef<(() => void) | null>(null);
  const ballparkStandRef = useRef<(() => void) | null>(null);
  // The Night Market (src/city/nightMarket): a farmers market by day, a night market after dark.
  const marketRef = useRef<NightMarket | null>(null);
  // Vibe Pier (src/city/pier): the Sunset Wheel, the carousel, carnival games.
  const pierRef = useRef<Pier | null>(null);
  const pierSpawnRef = useRef<(() => void) | null>(null);
  const pierActRef = useRef<(() => void) | null>(null);
  const pierHopRef = useRef<(() => void) | null>(null);
  // The World (src/city/cruise): the residence ship moored off the south shore.
  const cruiseRef = useRef<Cruise | null>(null);
  const cruiseSpawnRef = useRef<((k: CruiseSpot) => void) | null>(null);
  const cruiseActRef = useRef<(() => void) | null>(null);
  const loungeOpenRef = useRef<((hour: number) => void) | null>(null);
  const loungeThresholdRef = useRef<Threshold | null>(null);
  /** Walks you out of The World's lounge onto the sun deck; it waits for the loading screen to lift. */
  const stepOutRef = useRef<(() => void) | null>(null);
  const cityShownRef = useRef(false);
  const loungeUpRef = useRef(false);
  const bridgeOpenRef = useRef<(() => void) | null>(null);
  // The round door from the First Drawing (src/mystery), in Vibe Island's Grove.
  const firstDoorRef = useRef<FirstDoorWorld | null>(null);
  const firstDoorSpawnRef = useRef<(() => void) | null>(null);
  // Vibe '64 (src/city/fair): the World's Fair on The Wilds' south-west corner.
  const fairRef = useRef<Fair | null>(null);
  const fairSpawnRef = useRef<((k?: FairSpawn) => void) | null>(null);
  const fairActRef = useRef<(() => void) | null>(null);
  const fairHopRef = useRef<(() => void) | null>(null);
  // Vibe Park (src/city/park): the theme park island, Hypernova, Sky Drop, Star Swing.
  const parkRef = useRef<Park | null>(null);
  const burjRef = useRef<Burj | null>(null);
  const burjSpawnRef = useRef<((which: BurjSpawn) => void) | null>(null);
  const burjActRef = useRef<(() => void) | null>(null);
  // The Life Star, over the south bay (src/city/lifestar).
  const lifeStarRef = useRef<LifeStar | null>(null);
  const lifeStarActRef = useRef<(() => boolean) | null>(null);
  /** The Life Star raid's trigger: where the pointer is held on the canvas (-1 to 1), or the HUD's button. */
  const starFireRef = useRef<{ x: number; y: number } | "button" | null>(null);
  const lifeStarSpawnRef = useRef<((where: StarSpawn) => void) | null>(null);
  const lifeStarUiRef = useRef<(() => ReturnType<LifeStar["ui"]>) | null>(null);
  const readLifeStar = useCallback(() => lifeStarUiRef.current?.() ?? null, []);
  // Planet Blueprint, off the west shore (src/city/blueprint).
  const blueprintRef = useRef<Blueprint | null>(null);
  const blueprintActRef = useRef<(() => boolean) | null>(null);
  const blueprintSpawnRef = useRef<((where: BlueprintSpawn) => void) | null>(null);
  const blueprintUiRef = useRef<(() => ReturnType<Blueprint["ui"]>) | null>(null);
  const readBlueprint = useCallback(() => blueprintUiRef.current?.() ?? null, []);
  // The Glass Jungle, in the sky beside Vibe Airport (src/city/jungle).
  const jungleRef = useRef<Jungle | null>(null);
  const jungleSpawnRef = useRef<((where: JungleSpawn) => void) | null>(null);
  const jungleUiRef = useRef<(() => ReturnType<Jungle["ui"]>) | null>(null);
  const readJungle = useCallback(() => jungleUiRef.current?.() ?? null, []);
  const parkSpawnRef = useRef<((k?: ParkRide) => void) | null>(null);
  const parkActRef = useRef<(() => void) | null>(null);
  const parkHopRef = useRef<(() => void) | null>(null);
  const marketSpawnRef = useRef<(() => void) | null>(null);
  // Vibe Biz Row (src/city/biz): four shops for sale across from the plaza.
  const bizRef = useRef<Biz | null>(null);
  const bizFloorRef = useRef<((x: number, z: number, y: number) => number) | null>(null);
  const bizSpawnRef = useRef<(() => void) | null>(null);
  // The Build Replay (src/city/buildReplay): watch the whole city get built.
  const replayRef = useRef<BuildReplay | null>(null);
  const replaySpawnRef = useRef<(() => void) | null>(null);
  const replayPlayRef = useRef<(() => void) | null>(null);
  const marketActRef = useRef<(() => void) | null>(null);
  // Vibe Heights (src/city/heights): the apartment tower, its elevator and your home.
  const heightsRef = useRef<Heights | null>(null);
  const heightsActRef = useRef<(() => boolean) | null>(null);
  const heightsCaptureRef = useRef<HeightsCapture | null>(null);
  const heightsPlayerRef = useRef<THREE.Vector3 | null>(null);
  const heightsPausedRef = useRef(false);
  /** A Season 1 film is up in Story mode's screening room: the city holds still so the video gets the machine. */
  const storyFilmRef = useRef(false);
  const heightsSpawnRef = useRef<(() => void) | null>(null);
  const cnTowerSpawnRef = useRef<(() => void) | null>(null);
  // Chinatown (src/city/chinatown): the gate, dim sum, fortune cookies, the dragon dance.
  const chinatownRef = useRef<Chinatown | null>(null);
  const chinatownSpawnRef = useRef<(() => void) | null>(null);
  const chinatownActRef = useRef<(() => boolean) | null>(null);
  const dudeRef = useRef<Hub | null>(null);
  const dudeSpawnRef = useRef<(() => void) | null>(null);
  const dudeActRef = useRef<(() => boolean) | null>(null);
  /* Seated in the cinema the film is the only sound and the only picture:
     the dance track, the arcade and the Bowl go quiet, VIBE FM fades out,
     and every bit of HUD (weapons, pineapple bombs, menus, the nav) is
     hidden by the body class below, leaving the Stand up button. */
  const cinemaSeatedRef = useRef(false);
  const ensureAudio = useCallback(() => {
    if (!soundsRef.current) soundsRef.current = createCitySounds();
    if (!musicRef.current) musicRef.current = createCityMusic();
    soundsRef.current?.setMuted(mutedRef.current);
    const hush = mutedRef.current || cinemaSeatedRef.current;
    musicRef.current?.setMuted(hush);
    arcadeMusicRef.current?.setMuted(hush);
    concertMusicRef.current?.setMuted(hush);
  }, []);
  const cinemaInside = !!cinemaUi;
  useEffect(() => {
    if (!cinemaInside) {
      setCinemaLibrary(false);
      setCinemaFull(false);
    }
  }, [cinemaInside]);
  // K pauses the film anywhere in the cinema (Space and K inside full screen).
  useEffect(() => {
    if (!cinemaInside || cinemaFull) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "KeyK" && !e.repeat) cinemaPauseRef.current?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cinemaInside, cinemaFull]);
  useEffect(() => {
    if (!cinemaLibrary) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCinemaLibrary(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cinemaLibrary]);
  // "All sound off" reaches the city's own players too, so they stop
  // scheduling notes nobody will hear.
  useEffect(() => {
    soundsRef.current?.setMuted(muted);
    const hush = muted || cinemaSeatedRef.current;
    musicRef.current?.setMuted(hush);
    arcadeMusicRef.current?.setMuted(hush);
    concertMusicRef.current?.setMuted(hush);
  }, [muted]);
  // Full screen is a seat too, as far as the rest of the city's sound goes.
  const cinemaSeated = !!cinemaUi?.seated || cinemaFull;
  useEffect(() => {
    cinemaSeatedRef.current = cinemaSeated;
    const hush = mutedRef.current || cinemaSeated;
    musicRef.current?.setMuted(hush);
    arcadeMusicRef.current?.setMuted(hush);
    concertMusicRef.current?.setMuted(hush);
    window.dispatchEvent(new CustomEvent("vibefm:hush", { detail: { on: cinemaSeated } }));
    document.body.classList.toggle("vibe-cinema-seated", cinemaSeated);
    if (!cinemaSeated) return;
    return () => {
      document.body.classList.remove("vibe-cinema-seated");
      window.dispatchEvent(new CustomEvent("vibefm:hush", { detail: { on: false } }));
    };
  }, [cinemaSeated]);
  ensureAudioRef.current = ensureAudio;
  const [charName, setCharName] = useState(initialCharacter);
  const [carouselPick, setCarouselPick] = useState(() => carouselPickSoFar() ?? charName);
  const [charPanelOpen, setCharPanelOpen] = useState(false);
  const [stickerOpen, setStickerOpen] = useState(false);
  const [stickerArt, setStickerArt] = useState<string>(STICKER_ART[0]);
  const [stickers, setStickers] = useState<Sticker[]>(() => {
    try { return sanitizeStickers(JSON.parse(localStorage.getItem("city.stickers") ?? "[]")); } catch { return []; }
  });
  const stickersRef = useRef(stickers);
  useEffect(() => {
    stickersRef.current = stickers;
    localStorage.setItem("city.stickers", JSON.stringify(stickers));
  }, [stickers]);
  const charRef = useRef(charName);
  /** `fade` (seconds) crossfades from the current sky instead of cutting to it. */
  const applyModeRef = useRef<((day: boolean, fade?: number) => void) | null>(null);
  /**
   * Put a sky up. `holdUntil` is when the clock may take it back (0 means it
   * is the clock's own pick), `fade` how many seconds the change takes.
   */
  const showSky = (look: SkyLook, opts: { dawn?: boolean; holdUntil?: number; fade?: number; shared?: boolean } = {}) => {
    skyLookRef.current = look;
    skyDawnRef.current = look === "sunset" && !!opts.dawn;
    skyHoldUntilRef.current = opts.holdUntil ?? 0;
    skyHoldSharedRef.current = !!opts.shared;
    setSkyLook(look);
    setSkyOnClock(!opts.holdUntil);
    const day = isDayLook(look);
    dayModeRef.current = day;
    setDayMode(day);
    applyModeRef.current?.(day, opts.fade);
  };
  const showSkyRef = useRef(showSky);
  showSkyRef.current = showSky;
  /** Puts up San Francisco's sky if it is not already up; `fade` in seconds. */
  const followClockRef = useRef<((fade: number) => void) | null>(null);
  // The sky button's tooltip: the real sunrise and sunset it is following.
  const skyTitle = useMemo(() => {
    const { sunrise, sunset } = sunTimes();
    const times = sunrise && sunset
      ? (sunrise < sunset
        ? `sunrise ${sfTime(sunrise)}, sunset ${sfTime(sunset)}`
        : `sunset ${sfTime(sunset)}, sunrise ${sfTime(sunrise)}`)
      : "";
    return skyOnClock
      ? `The sky follows San Francisco's sun (${times}), with an aurora for part of every night. Tap to pick a sky for everybody until the next sunrise or sunset, or 30 minutes.`
      : `Picked for everybody until SF's next sunrise or sunset, or 30 minutes (${times}). Tap to change.`;
  }, [skyOnClock, skyLook]);
  // Thanksgiving dress-up: on by itself in Thanksgiving week, unless switched
  // off (per device). See src/city/thanksgiving.ts.
  // The world-controls toggle for it made way for the camera mode (Nov 27);
  // since Nov 28 it is one of the holidays in God mode's Holiday section,
  // with Christmas and the Vibe Day Parade. See src/city/holiday.ts.
  const [holiday, setHoliday] = useState<Holiday>(() => loadHoliday());
  const [parade, setParade] = useState<boolean>(() => loadParade());
  const thanksRef = useRef(holiday === "thanksgiving");
  const holidayRef = useRef<{ holiday: Holiday; parade: boolean }>({ holiday, parade });
  const setHolidayRef = useRef<((h: Holiday, parade: boolean) => void) | null>(null);
  /** Weather the world agreed on before the scene could show it. */
  const pendingWeatherRef = useRef<WeatherKind | null>(null);
  /* God mode is everybody's: the holiday, the parade and the weather are rows
     in world_settings that every visitor reads and follows (see the effect
     beside the sky's). Writing one is how a change reaches the others. */
  const shareHoliday = useCallback((h: Holiday, p: boolean) => {
    void putWorldSetting("holiday", { holiday: h, parade: p });
  }, []);
  const shareWeather = useCallback((kind: WeatherKind) => {
    void putWorldSetting("weather", sharedWeatherRow(kind));
  }, []);
  const loadPilotRef = useRef<((name: string) => void) | null>(null);
  /* A pick made outside the city (the profile menu's quick My Vibe sheet)
     swaps the body here too, on the spot. The city's own picks also fire this
     event, but they set charRef first, so they land as a no-op. */
  useEffect(() => {
    const onPick = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      if (!id || id === charRef.current || !CHARACTERS.some((c) => c.name === id)) return;
      setCharName(id);
      charRef.current = id;
      loadPilotRef.current?.(id);
    };
    window.addEventListener("vibe:character-changed", onPick);
    return () => window.removeEventListener("vibe:character-changed", onPick);
  }, []);
  // Avatar portal holo preview — when the player is near the avatar
  // portal we mount a holographic clone of the previewed character
  // onto island.avatarStage. Arrow buttons cycle this index; the
  // pilot is only committed when they tap "Become this character".
  const [avatarPreviewIdx, setAvatarPreviewIdx] = useState(() => {
    const i = CHARACTERS.findIndex((c) => c.name === charName);
    return i >= 0 ? i : 0;
  });
  const mountAvatarHoloRef = useRef<((name: string | null) => void) | null>(null);

  // The "⋯" HUD menu and its sub-panels (chat / emote / character)
  // share an outside-click + close-all flow so the X button and a tap
  // anywhere else on screen both dismiss the whole stack instead of
  // leaving floating panels behind.
  const hudWrapRef = useRef<HTMLDivElement | null>(null);
  const closeAllHud = useCallback(() => {
    setHudMenuOpen(false);
    setEmoteWheelOpen(false);
    setCharPanelOpen(false);
    setChatOpen(false);
    chatOpenRef.current = false;
  }, []);

  // Outside-click / tap dismiss for the HUD menu cluster. Only active
  // while something is open so we don't burn listeners 24/7.
  useEffect(() => {
    const anyOpen = hudMenuOpen || chatOpen || emoteWheelOpen || charPanelOpen;
    if (!anyOpen) return;
    const onDown = (e: PointerEvent) => {
      const el = hudWrapRef.current;
      if (!el) return;
      const target = e.target as Node | null;
      if (target && !el.contains(target)) closeAllHud();
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [hudMenuOpen, chatOpen, emoteWheelOpen, charPanelOpen, closeAllHud]);

  // Vibe Shop — equipped cosmetics + dialog state. The setters below
  // are wired into the 3D scene via refs so equipping is instant.
  const [shopOpen, setShopOpen] = useState(false);
  const [nearShop, setNearShop] = useState(false);
  // Live Roster TV — agents currently in the vibe-lobby room.
  const [rosterAgents, setRosterAgents] = useState<RosterAgent[]>([]);
  const [nearRoster, setNearRoster] = useState(false);
  const [rosterOpen, setRosterOpen] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [editingAgentId, setEditingAgentId] = useState<string | null>(null);
  const [editingAgentName, setEditingAgentName] = useState("");
  const [savingAgentId, setSavingAgentId] = useState<string | null>(null);

  // Vibe Maker portal — spawn 3D primitives saved to public.island_spawns.
  // The scene exposes a tiny imperative API via ref so we can sync the
  // 3D group whenever the React-side `spawns` list changes.
  const [nearPortal, setNearPortal] = useState(false);
  const [portalOpen, setPortalOpen] = useState(false);
  const [nearAvatarPortal, setNearAvatarPortal] = useState(false);
  const [avatarSearch, setAvatarSearch] = useState("");
  const [avatarDashOpen, setAvatarDashOpen] = useState(false);
  const [nearArcade, setNearArcade] = useState(false);
  const [nearRps, setNearRps] = useState(false);
  const [rpsOpen, setRpsOpen] = useState(false);
  const [arcadeOpen, setArcadeOpen] = useState(false);
  // The Vibe Arcade on the block east of the plaza (src/city/arcade.ts):
  // the station you are standing at, and the game open in the cabinet.
  const [arcadeStation, setArcadeStation] = useState<ArcadeStation | null>(null);
  const [cabinetGame, setCabinetGame] = useState<CabinetGame | null>(null);
  const cabinetOpenRef = useRef(false);
  const arcadeStationRef = useRef<ArcadeStation | null>(null);
  // The Vibe Kart GP (src/city/kartRace.ts): its readout, the board at the
  // kiosk, and the page's hook to start a race with a stake.
  const [raceUi, setRaceUi] = useState<RaceUi | null>(null);
  const [nearRaceKiosk, setNearRaceKiosk] = useState(false);
  const [raceLobby, setRaceLobby] = useState(false);
  const nearRaceKioskRef = useRef(false);
  const raceStartRef = useRef<((bet: number) => void) | null>(null);
  // Vibe Links, the mini golf islet off Vibe Island (src/city/miniGolf.ts).
  const golfRef = useRef<MiniGolf | null>(null);
  const golfHoldRef = useRef(false);
  const golfActRef = useRef<(() => boolean) | null>(null);
  const [golfUi, setGolfUi] = useState<GolfUi | null>(null);
  const [golfCardOpen, setGolfCardOpen] = useState(false);
  // Cape Vibe, the rocket launch island off Vibe Island (src/city/launchSite.ts).
  const launchRef = useRef<LaunchSite | null>(null);
  const launchActRef = useRef<((ride: boolean) => boolean) | null>(null);
  const [launchUi, setLaunchUi] = useState<LaunchUi | null>(null);
  // The Vibe Spaceport off the marina, flights to Mars (src/city/marina/spaceport.ts).
  const spaceportRef = useRef<Spaceport | null>(null);
  const spaceportActRef = useRef<(() => boolean) | null>(null);
  const spaceportSpawnRef = useRef<((where: string) => void) | null>(null);
  const [spaceportUi, setSpaceportUi] = useState<SpaceportUi | null>(null);
  // Vibe Airport, the island off the north-west shore (src/city/airport).
  const airportRef = useRef<Airport | null>(null);
  const [airportUi, setAirportUi] = useState<AirportUi | null>(null);
  const [airportOpen, setAirportOpen] = useState(false);
  const airportCanActRef = useRef(false);
  const airportActRef = useRef<(() => void) | null>(null);
  const airportBookRef = useRef<((dest: number, cargo: boolean) => void) | null>(null);
  const airportSpawnRef = useRef<(() => void) | null>(null);
  // The Vibe Angels stunt jets and Angel Field (src/city/jets).
  const jetsRef = useRef<AngelJets | null>(null);
  const [jetUi, setJetUi] = useState<JetUi | null>(null);
  const jetBrakeRef = useRef(false);
  const jetFireRef = useRef(false);
  /** Left mouse button held down on the canvas while flying a jet. */
  const jetMouseFireRef = useRef(false);
  // The Volt Roadster, the flying car at the Volt Skyport (src/city/roadster).
  const roadsterRef = useRef<Roadster | null>(null);
  const [roadsterUi, setRoadsterUi] = useState<RoadsterUi | null>(null);
  const roadsterBoostRef = useRef(false);
  const roadsterSinkRef = useRef(false);
  const roadsterSpawnRef = useRef<(() => void) | null>(null);
  const roadsterActRef = useRef<(() => void) | null>(null);
  // Flipper: the sea-animal portal on the south beach (src/city/flipper).
  const flipperRef = useRef<Flipper | null>(null);
  const [flipperUi, setFlipperUi] = useState<FlipperUi | null>(null);
  const flipperBtnRef = useRef({ boost: false, dive: false });
  const flipperSpawnRef = useRef<(() => void) | null>(null);
  // The Gravity Gate in the Science Center (src/city/gravityGate.ts).
  const gravitySpawnRef = useRef<(() => void) | null>(null);
  const flipperChooseRef = useRef<((k: AnimalKey) => void) | null>(null);
  const jetActRef = useRef<(() => boolean) | null>(null);
  const jetTenderRef = useRef<(() => boolean) | null>(null);
  /** Snowballs, Penguin Factions, the sled run. See src/city/snow. */
  const [snowHud, setSnowHud] = useState<SnowHud | null>(null);
  /** Vibe Royale, the battle royale. See src/city/royale. */
  const royaleRef = useRef<Royale | null>(null);
  const [royaleHud, setRoyaleHud] = useState<RoyaleHudState | null>(null);
  const [royaleCardHidden, setRoyaleCardHidden] = useState(false);
  const [ferryUi, setFerryUi] = useState<FerryInfo | null>(null);
  const snowPlayRef = useRef<SnowPlay | null>(null);
  // The Snow War live event (src/city/snowwar): its HUD, and the buttons that drive it.
  const snowWarRef = useRef<SnowWar | null>(null);
  // The Bureau Strikes: src/city/bureau.
  const bureauRef = useRef<Bureau | null>(null);
  const buildSitesRef = useRef<BuildSites | null>(null);
  const [bureauHud, setBureauHud] = useState<BureauHudState | null>(null);
  const [bureauNotNow, setBureauNotNow] = useState(0);
  const [bureauReader, setBureauReader] = useState(false);
  const bureauRipRef = useRef(false);
  const bureauGoRef = useRef<(() => void) | null>(null);
  const [snowWarHud, setSnowWarHud] = useState<SnowWarHudState | null>(null);
  // The Nightly Show (src/city/nightly): one call a night, one place, everybody.
  const nightlyRef = useRef<NightlyShow | null>(null);
  const nightlyGoRef = useRef<(() => void) | null>(null);
  const [nightlyHud, setNightlyHud] = useState<NightlyHudState | null>(null);
  const [nightlyNotNow, setNightlyNotNow] = useState<number>(() => {
    try {
      return Number(sessionStorage.getItem("city.nightly.notnow")) || 0;
    } catch {
      return 0;
    }
  });
  const snowWarGoRef = useRef<(() => void) | null>(null);
  const snowWarRideRef = useRef<(() => void) | null>(null);
  // "Not now" on the Snow War chip sticks to that one war (its start in ms).
  const [snowWarNotNow, setSnowWarNotNow] = useState<number>(() => {
    try {
      return Number(sessionStorage.getItem("city.snowwar.notnow") ?? 0) || 0;
    } catch {
      return 0;
    }
  });
  /*
   * A quiet arrival (Jack, Dec 4 2026: on a phone the Snow War chip, a
   * "Drive the monster truck" prompt and a toast all landed at once). For
   * the first moments in the city nothing asks for attention: ride prompts
   * wait until you have walked a few steps or a few seconds have passed,
   * live events (the Snow War chip) a little longer, and toasts longest
   * (src/city/quietToast.ts), after which they come one at a time. `arrivalRef` is when and where your
   * feet first touched the city; the snow timer below lifts the hush.
   */
  const ARRIVAL_HUSH = { promptsS: 8, movedM: 3, eventsS: 12, toastsS: 20 };
  const arrivalRef = useRef<{ t0: number; x: number; z: number } | null>(null);
  const [hush, setHush] = useState({ prompts: true, events: true });
  const snowThrowRef = useRef<(() => void) | null>(null);
  const giftRef = useRef<Gift | null>(null);
  const openGiftRef = useRef<(() => void) | null>(null);
  const [nearGift, setNearGift] = useState(false);
  /** Mini shops (src/city/shops.ts) and the Penguin War they sell eggs for. */
  const shopsRef = useRef<MiniShops | null>(null);
  const hotDogsRef = useRef<HotDogs | null>(null);
  const warRef = useRef<PenguinWar | null>(null);
  const [nearMini, setNearMini] = useState<ShopDef | null>(null);
  const [miniOpen, setMiniOpen] = useState<ShopDef | null>(null);
  const shopBuyRef = useRef<((item: ShopItem) => boolean) | null>(null);
  const closeMini = useCallback(() => setMiniOpen(null), []);
  /**
   * Graffiti (src/city/graffiti.ts): the spray can, the wall in front of you
   * and the paint studio. The "Paint this wall" pill only shows with the can
   * out, so walking past buildings is quiet again.
   */
  const graffitiRef = useRef<Graffiti | null>(null);
  const [wallAhead, setWallAhead] = useState(false);
  const [canOut, setCanOutState] = useState(false);
  const canOutRef = useRef(false);
  const setCanOut = useCallback((v: boolean) => {
    canOutRef.current = v;
    setCanOutState(v);
    if (!v) setWallAhead(false);
  }, []);
  const [studioOpen, setStudioOpen] = useState(false);
  const studioOpenRef = useRef(false);
  /** The wall you were facing when the studio opened: that is where it goes. */
  const studioHitRef = useRef<WallHit | null>(null);
  const [graffitiCount, setGraffitiCount] = useState(0);
  /** Open the studio on the wall ahead, if there is one. */
  const openStudioRef = useRef<(() => boolean) | null>(null);
  const placePaintRef = useRef<((art: PaintArt, width: number) => boolean) | null>(null);
  const closeStudio = useCallback(() => {
    studioOpenRef.current = false;
    setStudioOpen(false);
  }, []);
  const [shopHud, setShopHud] = useState<{ speed: number; jump: number; war: number[] } | null>(null);
  const [stampsOpen, setStampsOpen] = useState(false);
  const [stampsGot, setStampsGot] = useState<StampId[]>([]);
  const touchSnowRef = useRef(false);
  /** A frosty flash on screen when a snowball gets you. */
  const [splatAt, setSplatAt] = useState(0);
  // The arcade's live parts the page needs: the high score wall, the prize
  // counter, the ticket count, whether you are inside, and the camera dive.
  const [arcadeBoard, setArcadeBoard] = useState<ArcadeBoard | null>(null);
  const [prizeOpen, setPrizeOpen] = useState(false);
  /** The arcade's Game Wall: every other game in the Vibe Verse. */
  const [gameWallOpen, setGameWallOpen] = useState(false);
  const [inArcadeHall, setInArcadeHall] = useState(false);
  const inArcadeHallRef = useRef(false);
  const [ticketCount, setTicketCount] = useState(0);
  const [wornHatId, setWornHatId] = useState<string | null>(null);
  const arcadeDiveRef = useRef<((st: ArcadeStation, done: () => void) => void) | null>(null);
  const arcadeEndDiveRef = useRef<(() => void) | null>(null);
  const arcadeBoardSetRef = useRef<((b: ArcadeBoard) => void) | null>(null);
  const divingRef = useRef(false);
  const refreshArcadeBoard = useCallback(() => {
    void fetchBoard().then((b) => {
      setArcadeBoard(b);
      arcadeBoardSetRef.current?.(b);
    });
  }, []);
  useEffect(() => {
    if (!inArcadeHall) return;
    setTicketCount(arcadeTickets());
    refreshArcadeBoard();
    const t = window.setInterval(refreshArcadeBoard, 45_000);
    return () => window.clearInterval(t);
  }, [inArcadeHall, refreshArcadeBoard]);
  const closeCabinet = useCallback(() => {
    cabinetOpenRef.current = false;
    divingRef.current = false;
    arcadeEndDiveRef.current?.();
    setCabinetGame(null);
  }, []);
  const openCabinet = useCallback((st: ArcadeStation | null) => {
    if (!st || divingRef.current || cabinetOpenRef.current) return;
    if (st.kind === "prizes") {
      setWornHatId(wornQuestHat());
      setPrizeOpen(true);
      return;
    }
    if (st.kind === "games") {
      setGameWallOpen(true);
      return;
    }
    const game = { key: st.key, title: st.title, emoji: st.emoji, route: st.route, accent: st.accent };
    const show = () => {
      divingRef.current = false;
      cabinetOpenRef.current = true;
      setCabinetGame(game);
    };
    // Dive the camera into the machine's screen first, then switch the
    // cabinet on. Skipped for scripts, which want the cabinet now.
    if (arcadeDiveRef.current && !navigator.webdriver) {
      divingRef.current = true;
      arcadeDiveRef.current(st, show);
    } else show();
  }, []);
  const [nearTv, setNearTv] = useState(false);
  // VIBE FM boomboxes — walking up shows the tune-in prompt; walking
  // away folds the deck UI (the music itself keeps playing).
  const [nearRadio, setNearRadio] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryPhotos, setGalleryPhotos] = useState<
    { url: string; title?: string | null; description?: string | null; residency?: string | null }[]
  >([]);
  // Ninja portals → Gremlin Mines (the underground game world).
  const [nearNinjaPortal, setNearNinjaPortal] = useState(false);
  const [underground, setUnderground] = useState(false);
  const [bossHp, setBossHp] = useState(3);
  // A mines run: three hearts, and a tally of what you got out with.
  // Without a fail state the fight had no stakes — a hit just shoved
  // you sideways and you walked back in.
  const [minesHearts, setMinesHearts] = useState(MINES_HEARTS);
  const [minesStomps, setMinesStomps] = useState(0);
  const [minesGold, setMinesGold] = useState(0);
  const [minesKo, setMinesKo] = useState(0);
  const [bossWarning, setBossWarning] = useState(false);
  const [orbShardWon, setOrbShardWon] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("city.orbShard") === "1";
  });
  const [showShardReward, setShowShardReward] = useState(false);
  const [enterFx, setEnterFx] = useState(0);
  // Clear the arrival flash on a timer, exactly like respawnFx
  // above. It used to hang its cleanup off onAnimationEnd,
  // which never fired — so the flash, and its full-screen backdrop blur,
  // stayed on top of the mines forever.
  useEffect(() => {
    if (enterFx <= 0) return;
    const timer = window.setTimeout(() => setEnterFx(0), 2000);
    return () => window.clearTimeout(timer);
  }, [enterFx]);
  useEffect(() => {
    if (minesKo <= 0) return;
    const timer = window.setTimeout(() => setMinesKo(0), 2200);
    return () => window.clearTimeout(timer);
  }, [minesKo]);
  const enterUndergroundRef = useRef<(() => void) | null>(null);
  const exitUndergroundRef = useRef<(() => void) | null>(null);


  // When the player walks up to the portal, sync the preview index to
  // their currently-equipped character so it appears in the hologram
  // first. When they walk away, tear the holo down.
  useEffect(() => {
    if (!nearAvatarPortal) {
      mountAvatarHoloRef.current?.(null);
      return;
    }
    const i = CHARACTERS.findIndex((c) => c.name === charRef.current);
    if (i >= 0) setAvatarPreviewIdx(i);
  }, [nearAvatarPortal]);

  // Whenever the previewed character changes (and we're near the
  // portal), swap the hologram on the pedestal.
  useEffect(() => {
    if (!nearAvatarPortal) return;
    const c = CHARACTERS[avatarPreviewIdx];
    if (c) mountAvatarHoloRef.current?.(c.name);
  }, [nearAvatarPortal, avatarPreviewIdx]);

  // In a car, VIBE FM is the car radio: the deck turns into a strip on top.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("vibefm:car", { detail: { on: drivingKart >= 0 } }));
  }, [drivingKart]);
  useEffect(() => () => void window.dispatchEvent(new CustomEvent("vibefm:car", { detail: { on: false } })), []);
  // Walking away from a boombox folds the VIBE FM deck.
  useEffect(() => {
    if (!nearRadio) window.dispatchEvent(new Event("vibefm:close"));
  }, [nearRadio]);
  const [spawns, setSpawns] = useState<IslandSpawnRow[]>([]);
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const authUserIdRef = useRef<string | null>(null);
  const spawnsApiRef = useRef<{ setAll: (rows: IslandSpawnRow[]) => void } | null>(null);

  /**
   * What you own, for the in-world cosmetics picker.
   *
   * Cosmetics used to be free and this picker handed them out; now they are
   * bought with Vibecoin at /shop and recorded against the wallet, so the
   * picker has to respect that or the shop is decorative. Unowned items stay
   * visible with their price on them — seeing the crown you cannot afford is
   * the point of a shop window.
   */
  const wardrobe = useWardrobe();
  const { balance: coinBalance } = useVibecoin();
  // What you have bought at Vibe Arms (or on /shop) is what is in your hands.
  useEffect(() => {
    mayhemRef.current?.setBought(ownedWeapons(wardrobe.owned));
  }, [wardrobe.owned]);
  const ownsCosmetic = useCallback(
    (kind: "hat" | "flame" | "jetpack", id: string, price: number) =>
      price <= 0 || wardrobe.owned.includes(`${kind}:${id}`),
    [wardrobe.owned],
  );

  const [equippedHat, setEquippedHat] = useState<string>(() => {
    if (typeof window === "undefined") return "none";
    return localStorage.getItem("city.hat") || "none";
  });
  const [equippedFlame, setEquippedFlame] = useState<string>(() => {
    if (typeof window === "undefined") return "mint";
    return localStorage.getItem("city.flame") || "mint";
  });
  const [equippedJetpack, setEquippedJetpack] = useState<string>(() => {
    if (typeof window === "undefined") return "stock";
    return localStorage.getItem("city.jetpack") || "stock";
  });
  const applyHatRef = useRef<((id: string) => void) | null>(null);
  const setPlayerScaleRef = useRef<((s: number) => void) | null>(null);
  const playerScaleRef = useRef(1);
  const [bigMode, setBigMode] = useState(false);
  const [bigSize, setBigSize] = useState(1);
  const [secretInput, setSecretInput] = useState("");
  const applyFlameRef = useRef<((id: string) => void) | null>(null);
  const applyJetpackRef = useRef<((id: string) => void) | null>(null);

  // The shop shelves equip through the wardrobe; put on whatever it says.
  useEffect(() => {
    const { hat, flame, jetpack } = wardrobe.loadout;
    setEquippedHat((cur) => {
      if (cur !== hat) {
        setWornQuestHat(null);
        applyHatRef.current?.(hat);
      }
      return hat;
    });
    setEquippedFlame((cur) => {
      if (cur !== flame) applyFlameRef.current?.(flame);
      return flame;
    });
    setEquippedJetpack((cur) => {
      if (cur !== jetpack) {
        applyJetpackRef.current?.(jetpack);
        const def = JETPACK_CATALOG.find((j) => j.id === jetpack);
        if (def) setFallDamageEnabled(!def.equipped);
      }
      return jetpack;
    });
  }, [wardrobe.loadout.hat, wardrobe.loadout.flame, wardrobe.loadout.jetpack]); // eslint-disable-line react-hooks/exhaustive-deps

  // "B" toggles the emote wheel. Ignored while typing in chat.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      if (e.key === "b" || e.key === "B") {
        e.preventDefault();
        setEmoteWheelOpen((v) => !v);
      } else if (e.key === "Escape") {
        setEmoteWheelOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ---- Auth: who is the player, so we can write island_spawns rows.
  useEffect(() => {
    let cancelled = false;
    supabase.auth.getSession().then(({ data }) => {
      if (!cancelled) setAuthUserId(data.session?.user.id ?? null);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_evt, session) => {
      setAuthUserId(session?.user.id ?? null);
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  // Keep ref + multiplayer presence in sync with the current auth user.
  useEffect(() => {
    authUserIdRef.current = authUserId;
    mpRef.current?.setUserId(authUserId);
  }, [authUserId]);

  // ---- Admin check: lets the player rename agents on the Live Roster.
  // Note: user_roles.user_id stores public.users.id, NOT auth.users.id, so
  // we call the has_role() SECURITY DEFINER RPC which does the mapping
  // (same function the RLS policies use).
  useEffect(() => {
    if (!authUserId) { setIsAdmin(false); return; }
    let cancelled = false;
    supabase
      .rpc("has_role", { _user_id: authUserId, _role: "admin" })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          console.warn("[admin] has_role check failed", error);
          setIsAdmin(false);
        } else {
          setIsAdmin(!!data);
        }
      });
    return () => { cancelled = true; };
  }, [authUserId]);

  // ---- Prefer the signed-in user's saved `users.name` over the locally
  // generated Pilot-NNN. If they have one, treat the name modal as done.
  useEffect(() => {
    if (!authUserId) return;
    let cancelled = false;
    supabase
      .from("users")
      .select("name")
      .eq("auth_user_id", authUserId)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        const dbName = data?.name?.trim();
        if (dbName) {
          setPlayerName(dbName);
          localStorage.setItem("city.playerName", dbName);
          localStorage.setItem("city.displayName", dbName);
          mpRef.current?.setName(dbName);
          setNameModalOpen(false);
        }
      });
    return () => { cancelled = true; };
  }, [authUserId]);

  // ---- ✦ Vibey Coins: the city's coins ARE the shared wallet (Dec 2026).
  // vibeBalanceRef is a synchronous mirror so a shop can answer in the frame
  // you press it; cityJar sends what changed to vibe-economy (city_earn /
  // city_spend) and folds the server's answer and any change made elsewhere
  // (the shop, floating coins, another tab) back in. See src/lib/cityJar.ts.
  const cityJarRef = useRef<CityJar | null>(null);
  useEffect(() => {
    const jar = createCityJar({
      get: () => vibeBalanceRef.current,
      put: (n) => {
        vibeBalanceRef.current = n;
        setVibeBalanceTick((k) => k + 1);
      },
      onCapped: () => {
        toast("Vibe City has paid out all it can today", {
          description: "Floating coins, the arcade and exploring still pay. The city tops up again at midnight UTC.",
        });
      },
    });
    cityJarRef.current = jar;
    persistVibeBalanceRef.current = () => jar.persist();
    return () => {
      persistVibeBalanceRef.current = null;
      cityJarRef.current = null;
      jar.dispose();
    };
  }, []);

  const jarAuthRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    // First run is the jar's own start; after that a sign-in or sign-out
    // means a different wallet.
    if (jarAuthRef.current !== undefined && jarAuthRef.current !== authUserId) {
      cityJarRef.current?.rebase();
    }
    jarAuthRef.current = authUserId ?? null;
  }, [authUserId]);

  // ---- Island spawns: initial fetch + realtime sync. Everyone — even
  // logged-out viewers — sees every spawn, so this runs unconditionally.
  useEffect(() => {
    // Spawns carry other players' text labels; the app shows none (1.2).
    if (IOS_APP) return;
    let cancelled = false;
    void supabase
      .from("island_spawns")
      .select("*")
      .order("created_at", { ascending: true })
      .limit(500)
      .then(({ data }) => {
        if (cancelled || !data) return;
        setSpawns(data as IslandSpawnRow[]);
      });
    const channel = supabase
      .channel("island_spawns")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "island_spawns" },
        (payload) => {
          setSpawns((prev) => {
            const row = payload.new as IslandSpawnRow;
            if (prev.some((s) => s.id === row.id)) return prev;
            return [...prev, row];
          });
        },
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "island_spawns" },
        (payload) => {
          const oldRow = payload.old as { id?: string };
          if (!oldRow.id) return;
          setSpawns((prev) => prev.filter((s) => s.id !== oldRow.id));
        },
      )
      .subscribe();
    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, []);

  // Mirror the spawn list into the 3D scene whenever it changes.
  useEffect(() => {
    spawnsApiRef.current?.setAll(spawns);
  }, [spawns]);




  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // ---- Renderer / scene / camera ---------------------------------
    // Pre-acquire the WebGL context ourselves so we can bail cleanly
    // if the browser refuses (out of contexts, hardware off, etc.)
    // instead of crashing inside three's WebGLCapabilities highp probe
    // (which dereferences a null getShaderPrecisionFormat result).
    const glContext =
      (canvas.getContext("webgl2", { antialias: true, powerPreference: "high-performance" }) as
        | WebGL2RenderingContext
        | null) ??
      (canvas.getContext("webgl", { antialias: true, powerPreference: "high-performance" }) as
        | WebGLRenderingContext
        | null);
    if (!glContext) {
      console.warn("[City] WebGL unavailable — skipping 3D scene init.");
      return;
    }
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        context: glContext,
        antialias: true,
        // mediump avoids the highp precision probe that crashes on
        // some drivers when getShaderPrecisionFormat returns null.
        precision: "mediump",
      });
    } catch (err) {
      console.warn("[City] WebGLRenderer init failed:", err);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    /* Phones: no picture bigger than 1024 px on the GPU. The city's painted
       canvases (signs, posters, screens) and a few photos run to 2048 px; on a
       phone they draw a few hundred pixels wide, and the extra resolution was
       about 50 MB of memory, which is where iOS starts reloading the tab (that
       reload is what an Enter that "bounces you back" to the picker looks
       like, Jack Dec 4 2026). three reads this cap on every upload and scales
       the image down to fit; the shadow map read its own copy at creation. */
    if (Math.min(window.innerWidth, window.innerHeight) < 700 && window.matchMedia?.("(pointer: coarse)").matches) {
      renderer.capabilities.maxTextureSize = Math.min(renderer.capabilities.maxTextureSize, 1024);
    }
    /* Phones: painted canvases shrink to 512 px the moment they become
       textures, before the build piles them up (src/city/phoneCanvas.ts;
       Jack Dec 14 2026, stuck on the loading screen). three sees their real
       size through these wrapped entry points. */
    if (installPhoneCanvasCap()) shareRealSize(renderer);

    /**
     * Tone mapping. The city rendered with none at all, which is why every
     * bright thing in it — a lit window, the sun glint on the water, a neon
     * sign — hit pure white and stayed there. ACES rolls the top end off
     * instead of clipping it, so highlights keep their colour and the night
     * skyline stops looking like it was drawn with a highlighter.
     *
     * It costs about 15% of apparent brightness across the midtones, which the
     * light intensities below are raised to pay for. Do not change one without
     * the other.
     */
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    /**
     * Shadows. The single biggest reason the city did not look real from the
     * air: nothing cast one, so ninety towers appeared to hover a little above
     * their own plate. A sun shadow is what puts a building ON the ground.
     *
     * Scoped tightly on purpose — see the shadow camera set up with the
     * moonlight below. Soft PCF because the map has to cover a 360 m district
     * and hard edges at that scale look like stencils.
     */
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#05080d");
    scene.fog = new THREE.Fog("#05080d", 90, 520);

    const camera = new THREE.PerspectiveCamera(
      60,
      canvas.clientWidth / canvas.clientHeight,
      0.1,
      3500,
    );
    // VR dolly: in immersive sessions, three.js controls the camera's
    // local transform from the headset pose, so to MOVE the viewpoint
    // we translate the dolly (the camera's parent). Outside XR the
    // dolly just sits at the origin and the chase-cam code below
    // drives the camera world position directly.
    const dolly = new THREE.Group();
    scene.add(dolly);
    dolly.add(camera);

    // ---- VR controllers + point-and-click interaction ------------------
    // Left controller drives the jetpack. Right controller is a laser
    // pointer: aim at a person and squeeze the trigger to pop a small
    // in-world action menu (Wave / Hi! / Dance). Same handlers as the
    // desktop proximity bubble, so behaviour stays uniform.
    const vrCtrlHand: Array<"left" | "right" | "none"> = ["none", "none"];
    const vrControllers: THREE.Group[] = [];
    const vrRays: THREE.Line[] = [];
    for (let i = 0; i < 2; i++) {
      const c = renderer.xr.getController(i);
      dolly.add(c);
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0, -1),
      ]);
      const mat = new THREE.LineBasicMaterial({
        color: 0x6effc8,
        transparent: true,
        opacity: 0.55,
      });
      const ray = new THREE.Line(geo, mat);
      ray.scale.z = 12;
      ray.visible = false;
      c.add(ray);
      vrControllers.push(c);
      vrRays.push(ray);
      c.addEventListener("connected", (e: unknown) => {
        const hand = (e as { data?: { handedness?: string } })?.data?.handedness;
        vrCtrlHand[i] = hand === "left" || hand === "right" ? hand : "none";
        ray.visible = true;
      });
      c.addEventListener("disconnected", () => {
        vrCtrlHand[i] = "none";
        ray.visible = false;
      });
    }

    // Build the floating action menu (3 emoji sprites) used in VR.
    const vrMenuGroup = new THREE.Group();
    vrMenuGroup.visible = false;
    scene.add(vrMenuGroup);
    const makeVrButton = (emoji: string, label: string, color: string) => {
      const canvas = document.createElement("canvas");
      canvas.width = 256;
      canvas.height = 256;
      const g = canvas.getContext("2d")!;
      g.clearRect(0, 0, 256, 256);
      g.fillStyle = "rgba(10, 18, 28, 0.88)";
      g.beginPath();
      g.arc(128, 128, 116, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = color;
      g.lineWidth = 6;
      g.stroke();
      g.font = "120px serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(emoji, 128, 120);
      g.font = "bold 30px sans-serif";
      g.fillStyle = color;
      g.fillText(label, 128, 222);
      const tex = new THREE.CanvasTexture(canvas);
      tex.anisotropy = 4;
      const sm = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthTest: false,
      });
      const sp = new THREE.Sprite(sm);
      sp.scale.set(0.45, 0.45, 1);
      sp.renderOrder = 9999;
      return sp;
    };
    type VrBtn = {
      sprite: THREE.Sprite;
      run: (target: PersonTarget) => void;
    };
    const vrButtons: VrBtn[] = [
      {
        sprite: makeVrButton("👋", "Wave", "#6effc8"),
        run: (t) => {
          if (t.kind === "agent") agentResidentsRef.current?.showWaveAt(t.ref);
          else mpRef.current?.sendEmote("wave");
        },
      },
      {
        sprite: makeVrButton("💬", "Hi!", "#7ad7ff"),
        run: (t) => mpRef.current?.sendChat(`👋 Hey ${t.name}!`),
      },
      {
        sprite: makeVrButton("💃", "Dance", "#ffb86b"),
        run: () => {
          mpRef.current?.sendEmote("dance");
          setDanceRef.current?.(randomDanceId());
        },
      },
    ];
    vrButtons.forEach((b) => vrMenuGroup.add(b.sprite));
    // Menu state, mutated by the VR input block in the tick loop.
    const vrMenu: {
      target: PersonTarget | null;
      hoverIdx: number;
      // Per-controller previous trigger state for edge-detection.
      prevTrigger: Map<number, boolean>;
    } = { target: null, hoverIdx: -1, prevTrigger: new Map() };

    const ambient = new THREE.AmbientLight(0x8899bb, 0.5);
    scene.add(ambient);
    const hemi = new THREE.HemisphereLight(0x32445e, 0x0c1018, 1.1);
    scene.add(hemi);
    const moonlight = new THREE.DirectionalLight(0xbfd4ff, 1.3);
    /**
     * Where the sun is, and why it is low.
     *
     * It used to sit at (180, 320, −140) — 54° up, which is noon. A noon sun
     * puts every shadow directly under its own building, where you cannot see
     * it, and lights every face of every tower at almost the same angle, which
     * is why the massing read as flat even once it stopped being flat.
     *
     * 30° is late afternoon. Shadows run about 1.7× the height of what casts
     * them, so the towers lay stripes across the district and each setback
     * catches light on its own roof while shading the step below. That is the
     * whole reason for the setbacks in `district.ts`, and at noon it is
     * invisible.
     *
     * The bearing also points roughly at the moon (MOON_X/MOON_Z), so the
     * shadows agree with the light source you can actually see in the sky.
     */
    moonlight.position.set(300, 210, -170);
    scene.add(moonlight);

    /**
     * The sun's shadow camera.
     *
     * Deliberately narrow. A directional light's shadow is an orthographic
     * render of everything inside its frustum into one texture, so the frustum
     * is a resolution budget: widen it to take in Mars and the whole 2048 map
     * is spent on empty ocean, leaving the district a couple of texels per
     * metre and shadows that shimmer. So it covers the district and nothing
     * else — ±210 m, which is the 360 m grid plus a margin for the long shadows
     * a low sun throws off the tall towers.
     *
     * The far worlds (the island, the moons, Mars, TJ's) sit outside it and are
     * simply lit without shadows, which is correct rather than a compromise:
     * they are floating in the sky with nothing under them to receive one.
     *
     * `normalBias` rather than a big depth bias — the facades are single-sided
     * planes, and a depth bias large enough to stop them shadow-acneing pulls
     * the contact shadow visibly away from the wall.
     */
    moonlight.castShadow = true;
    // Half-resolution on a phone. A 2048² depth texture is 16 MB of VRAM and a
    // full extra pass over the district every frame, which is a fine trade on a
    // laptop and a bad one on a handset that is already pushing a 3× pixel
    // ratio. 1024² over 500 m is two texels per metre — soft, but a soft shadow
    // is still the thing that puts a building on the ground.
    const smallScreen = Math.min(window.innerWidth, window.innerHeight) < 700;
    const shadowRes = smallScreen ? 1024 : 2048;
    moonlight.shadow.mapSize.set(shadowRes, shadowRes);
    // ±250, not ±180: the district is 360 m across, but a 30° sun throws an
    // 88 m tower's shadow 150 m past its own footprint, and a frustum sized to
    // the buildings clips the shadows off the far edge.
    moonlight.shadow.camera.left = -250;
    moonlight.shadow.camera.right = 250;
    moonlight.shadow.camera.top = 250;
    moonlight.shadow.camera.bottom = -250;
    moonlight.shadow.camera.near = 20;
    moonlight.shadow.camera.far = 900;
    moonlight.shadow.bias = -0.0006;
    moonlight.shadow.normalBias = 0.7;
    // Aim it at the plaza. Without a target the light points at the origin
    // anyway, but the target has to be IN the scene for three to update its
    // world matrix, and a stale target is a shadow that lags the sun.
    moonlight.target.position.set(0, 0, 0);
    scene.add(moonlight.target);
    /**
     * Glitch Guard. Built before everything else so the first frame is already
     * inside its budget: the nearest point lights only, a cadence on the sun's
     * shadow, no draw calls for things smaller than a pixel or two, and a
     * resolution that follows the frame rate. Phones start a tier down.
     */
    const glitchGuard = createGlitchGuard({
      renderer,
      scene,
      camera,
      sun: moonlight,
      mode: loadGuardMode(),
      autoStart: smallScreen ? "balanced" : "high",
    });
    glitchGuardRef.current = glitchGuard;
    setGuardTier(glitchGuard.tier.key);
    let guardToasted = false;
    const offGuard = glitchGuard.onChange((tier, why) => {
      setGuardTier(tier.key);
      // No toast when it steps down on its own: a quality setting is not
      // something to interrupt play for (Jack, Dec 5). God mode shows it.
      if (why === "auto" && !guardToasted) guardToasted = true;
    });
    if (import.meta.env.DEV || new URLSearchParams(window.location.search).has("debug")) {
      /**
       * `shot(false)` renders the same frame with the guard's size cull off,
       * which is the before/after for "did it hide anything you could see".
       */
      (window as unknown as Record<string, unknown>).__cityGuard = {
        stats: () => glitchGuard.stats(),
        setMode: (m: GuardMode) => glitchGuard.setMode(m),
        shot: (guarded = true) => {
          if (guarded) glitchGuard.begin(camera, canvas.clientHeight);
          renderer.shadowMap.needsUpdate = true;
          renderer.render(scene, camera);
          if (guarded) glitchGuard.end();
          return canvas.toDataURL("image/jpeg", 0.85);
        },
      };
    }
    // Photo Mode's shutter: one fresh frame, copied out in the same task so it
    // needs no preserveDrawingBuffer (the same trick as __cityGuard.shot).
    photoCaptureRef.current = () => {
      if (!canvas.width || !canvas.height) return null;
      glitchGuard.begin(camera, canvas.clientHeight);
      renderer.render(scene, camera);
      glitchGuard.end();
      const copy = document.createElement("canvas");
      copy.width = canvas.width;
      copy.height = canvas.height;
      copy.getContext("2d")?.drawImage(canvas, 0, 0);
      return copy;
    };
    /* The loading screen lifts once the city is warm (see warmReveal.ts).
       `?warmreveal=0` lifts it on the first frame as before; scripts under
       navigator.webdriver get that too unless they ask for `?warmreveal`. */
    const revealParam = new URLSearchParams(window.location.search).get("warmreveal");
    const revealOff = revealParam === "0" || (navigator.webdriver && revealParam === null);
    const revealPhone = smallScreen && !!window.matchMedia?.("(pointer: coarse)").matches;
    const warmReveal = createWarmReveal({
      renderer,
      scene,
      warm: () => glitchGuard.warm(),
      pilotReady: () => !enteredRef.current || pilotReadyRef.current,
      phone: revealPhone,
      cap: revealOff ? 0 : revealPhone ? 18 : 12,
      loadWait: revealPhone ? 8 : 6,
      onReady: (why) => {
        if (why === "cap" && !revealOff) console.info("[city] loading screen lifted at the cap", warmReveal.state());
        setWarmReady(true);
      },
    });
    (window as unknown as Record<string, unknown>).__cityReveal = { state: () => warmReveal.state() };
    // A warm reveal already compiled everything that had arrived; the late
    // sweep is for a screen that lifted early (the cap, or scripts).
    const guardWarm = [3000, 15000].map((ms) =>
      window.setTimeout(() => {
        if (ms > 3000 && warmReveal.ready && !warmReveal.state().capped && !revealOff) return;
        void glitchGuard.warm();
      }, ms),
    );
    /*
     * A phone that runs out of GPU memory loses the WebGL context, and the
     * world freezes or goes black. three already asks for it back (it calls
     * preventDefault on the loss); what was missing is not walking straight
     * back into the same wall, so the guard drops to its bottom tier first.
     */
    const onContextLost = () => {
      glitchGuard.panic();
      toast("🛡️ Glitch Guard: Lowest", {
        description: "Your device ran out of graphics memory, so the city is drawing lighter to keep going.",
      });
    };
    canvas.addEventListener("webglcontextlost", onContextLost);
    const plazaGlow = new THREE.PointLight(0x2dd4a8, 60, 90, 1.6);
    plazaGlow.position.set(0, 10, 0);
    scene.add(plazaGlow);

    // ---- The district ----------------------------------------------
    // Buildings, roofs, streets, trees and traffic all come out of
    // `src/city/district.ts`. It used to be `generateCity()` right here: a
    // loop that extruded one box per lot and a material that painted every
    // roof a single flat colour, which is exactly what the city looked like
    // from the air. See that module's header for what replaced it and why.
    /**
     * Snow settles on whatever it is handed. Built before the district so the
     * district's materials can be patched as they are made — a material that
     * has already compiled needs a `needsUpdate` to pick the injection up, and
     * relying on that is how half a city ends up bare in a blizzard.
     */
    const snowCover = createSnowCover();
    const district = buildDistrict({
      seed: CITY_SEED,
      grid: GRID,
      block: BLOCK,
      street: STREET,
      padMinHeight: PAD_MIN_HEIGHT,
      snow: snowCover,
      lowDetail: smallScreen,
      // Landmarks, plus the warehouse (6,4) and police station (2,4) from
      // `src/city/hideouts.ts`.
      reserve: [...LANDMARK_RESERVE, { gx: 6, gz: 4, ground: "pave", trees: true }, { gx: 2, gz: 4, ground: "pave", trees: true }, ARCADE_RESERVE, CONCERT_RESERVE, CINEMA_RESERVE, GALLERY_RESERVE, PHYSICS_RESERVE, RETRO_RESERVE, HEIST_RESERVE, HEIGHTS_RESERVE, ...CHINATOWN_RESERVE, MARKET_RESERVE, SKYPORT_RESERVE, HUB_RESERVE, BIZ_RESERVE, ...BURJ_RESERVE],
    });
    scene.add(district.group);
    // The Space Needle, the Empire State and the Eiffel Tower, on the blocks
    // `LANDMARK_RESERVE` kept empty. See src/city/landmarks/index.ts.
    const landmarks = buildLandmarks({ boxes: district.boxes, pitch: BLOCK + STREET, lowDetail: smallScreen });
    scene.add(landmarks.group);
    snowCover.patch(landmarks.snowMaterials);
    // The Vibe Gate Bridge, west over the bay to The Rock. See src/city/bay.
    const bay = buildBay({ boxes: district.boxes, lowDetail: smallScreen });
    scene.add(bay.group);
    // Neon on the shopfronts, and its streaks in the road when it rains.
    const neon = buildNeon({ footprints: district.footprints, seed: CITY_SEED, lowDetail: smallScreen });
    scene.add(neon.group);
    (window as unknown as Record<string, unknown>).__cityCollapse = district.collapse;
    // A building that falls over takes its neon sign with it.
    district.collapse.onEvent((e) => {
      if (e.kind === "risen") {
        neon.showIn(e.minX, e.maxX, e.minZ, e.maxZ);
        return;
      }
      if (e.kind !== "fall") return;
      const b = district.collapse.info(e.id);
      if (b) neon.hideIn(b.minX, b.maxX, b.minZ, b.maxZ);
    });
    const wetStreets = createWetStreets({ renderer, road: district.ground.road, pave: district.ground.pave });
    // Gulls over the marina, the beach and the towers; pigeons on the plaza.
    const birds = createBirds({
      plaza: { x: 0, z: -2, y: 0.14 },
      flocks: [
        { x: -225, z: 60, y: 16, radius: 34, count: 9 },
        { x: -205, z: -70, y: 22, radius: 48, count: 6 },
        { x: 15, z: -25, y: 72, radius: 70, count: 6 },
        { x: 120, z: 150, y: 30, radius: 40, count: 4 },
      ],
      lowDetail: smallScreen,
    });
    scene.add(birds.group);
    const folk = createFolk({
      scene,
      ground: (x, z, y) => Math.max(beachHeightAt(x, z) ?? 0, supportHeightAt(x, z, y + 0.5)),
      lowDetail: smallScreen,
      muted: () => mutedRef.current,
    });
    folkRef.current = folk;
    landmarksRef.current = landmarks;

    // ---- The Wizard ---------------------------------------------------
    // He lives on a rune circle on the open lawn north-west of the plaza,
    // in sight of spawn and clear of the lamp posts and planters on the
    // road. Wishes are drawn by `wizard.layer`, anywhere on the map.
    const wizardHome = new THREE.Vector3(ISLAND_X - 15, ISLAND_TOP, ISLAND_Z - 12);
    const wizardNpc = createWizardNpc(wizardHome, Math.atan2(15, 19));
    scene.add(wizardNpc.group);
    const wizardDir = new THREE.Vector3();
    const wizardParams = new URLSearchParams(window.location.search);
    const wizard = createWizard({
      getHere: () => {
        camera.getWorldDirection(wizardDir);
        return { x: player.position.x, y: player.position.y, z: player.position.z, yaw: Math.atan2(-wizardDir.x, -wizardDir.z) };
      },
      getName: () => playerNameForWizard.current,
      initialWorld: wizardParams.get("world") ?? undefined,
      offline: wizardParams.get("wizard") === "local",
      lowDetail: smallScreen,
    });
    scene.add(wizard.layer.group);
    wizard.onGrant((at, mine) => {
      if (mine || wizardNpc.near(at, 40)) wizardNpc.cast(at);
    });
    let wizardWasOpen = false;
    let wizardWasNear = false;
    setWizardApi(wizard);
    // Ask Vibey's "Make a thing": a design you steer with the camera and put
    // down yourself, landing as a Wizard edit for everybody (src/wizard/placer.ts).
    // Offered to Ask Vibey only once the player is actually in the world.
    const placer = createPlacer({
      scene,
      camera,
      player: () => player.position,
      groundAt: (x, z, y) => Math.max(beachHeightAt(x, z) ?? 0, supportHeightAt(x, z, y + 0.5)),
      place: (thing, token, at, yaw, scale) => wizard.place(thing, token, at, yaw, scale),
      onPlaced: () => {
        soundsRef.current?.chime(5);
        window.setTimeout(() => soundsRef.current?.chime(8), 180);
      },
    });
    let unregisterPlacer: (() => void) | null = null;
    landmarks.onEvent((ev) => {
      const snd = soundsRef.current;
      if (ev.type === "depart") snd?.chime(1);
      else {
        snd?.chime(4);
        window.setTimeout(() => soundsRef.current?.chime(2), 160);
      }
      if (ev.title) toast(ev.title, { description: ev.description });
    });
    // Side quests. They pay into the same in-city ✦ balance the floor gems do.
    let questNight = false;
    let questEHeld = false;
    const quests = buildQuests({
      balance: () => vibeBalanceRef.current,
      earn: (n, why) => {
        vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + n;
        setVibeBalanceTick((k) => k + 1);
        persistVibeBalanceRef.current?.();
        toast.success(`+${n} ✦`, { description: why });
      },
      spend: (n) => {
        if (vibeBalanceRef.current < n) return false;
        vibeBalanceRef.current -= n;
        setVibeBalanceTick((k) => k + 1);
        persistVibeBalanceRef.current?.();
        return true;
      },
      toast: (title, description) => toast(title, { description }),
      sound: (s, n) => {
        const snd = soundsRef.current;
        if (!snd) return;
        if (s === "fanfare") snd.fanfare();
        else if (s === "thud") snd.thud(n ?? 0.5);
        else if (s === "coin") snd.chime(5);
        else if (s === "splash") snd.splash(0.4, 0.5);
        else if (s === "meow") snd.chime(9);
        else if (s === "countdown") snd.chime(2);
        else if (s === "go") snd.chime(8);
        else snd.chime(n ?? 3);
      },
      wearHat: (id) => questHatRef.current?.(id),
      arm: () => {
        const m = mayhemRef.current;
        if (!m) return false;
        const d = m.debug();
        if (d.owned.length) {
          if (!d.gun) m.select(d.owned.includes("paint") ? "paint" : d.owned[0]);
          return false;
        }
        m.give("paint");
        return true;
      },
    }, { pitch: BLOCK + STREET, lowDetail: smallScreen });
    scene.add(quests.group);
    // Atomic Acres (Rivet and the saucer, cell 3,4): the booth, sign and lamp posts are solid.
    district.boxes.push(...RETRO_BOXES);
    // The Great Un-Filing's Building Department (cell 5,3): walls, gate, shutter, vault door.
    district.boxes.push(...HEIST_BOXES);
    questsRef.current = quests;
    // Story Mode (src/city/story): the campaign. Idle until started from 📖 Story.
    const story = createStory({
      muted: () => mutedRef.current,
      toast: (title, description) => toast(title, { description }),
      earn: (n, why) => {
        vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + n;
        setVibeBalanceTick((k) => k + 1);
        persistVibeBalanceRef.current?.();
        toast.success(`+${n} ✦`, { description: why });
      },
      sound: (s) => {
        const snd = soundsRef.current;
        if (!snd) return;
        if (s === "fanfare") snd.fanfare();
        else if (s === "thud") snd.thud(0.8);
        else if (s === "coin") snd.chime(5);
        else if (s === "splash") snd.splash(0.4, 0.5);
        else if (s === "countdown") snd.chime(2);
        else if (s === "go") snd.chime(8);
        else snd.chime(3);
      },
      warp: (x, y, z) => {
        arrivalStart = 0;
        player.position.set(x, y, z);
        vel.set(0, 0, 0);
        camSnap = true;
      },
      sky: (look) => {
        // A cut holds the sky for an hour, longer than any episode.
        showSkyRef.current(look, { holdUntil: Date.now() + 60 * 60 * 1000 });
        citySky.snap();
      },
      currentSky: () => skyLookRef.current,
      folk: { where: () => folk.where(), engage: (id) => folk.engage(id) },
      mayhem: () => mayhem,
      launch: (t) => {
        launch.devSeek(t);
        launch.freeCam();
      },
    });
    scene.add(story.group);
    storyRef.current = story;
    const hideouts = buildHideouts();
    scene.add(hideouts.group);
    district.boxes.push(...hideouts.boxes);
    // The Vibe Arcade, east of the plaza on cell (5,4).
    const arcade = buildArcade({ lowDetail: smallScreen });
    scene.add(arcade.group);
    district.boxes.push(...arcade.boxes);
    arcade.setPrizes(ownedPrizes());
    arcade.setBoard(localBoard());
    arcade.music.setMuted(mutedRef.current);
    arcadeMusicRef.current = arcade.music;
    // The Vibe Bowl, on the quiet south-east corner block (8,6).
    const concert = buildConcert({ lowDetail: smallScreen });
    scene.add(concert.group);
    district.boxes.push(...concert.boxes);
    concert.music.setMuted(mutedRef.current);
    concertMusicRef.current = concert.music;
    concertSoloRef.current = () => concert.solo();
    concertExternalRef.current = (on) => concert.setExternal(on);
    // The Vibe Cinema, on the south-east corner block (8,8), next door.
    const cinema = buildCinema({ lowDetail: smallScreen });
    scene.add(cinema.group);
    district.boxes.push(...cinema.boxes);
    cinemaSeatRef.current = () => cinema.toggleSeat(player.position);
    cinemaUnmuteRef.current = () => cinema.unmute();
    cinemaPickRef.current = (key) => cinema.pick(key);
    cinemaPauseRef.current = () => cinema.togglePause();
    cinemaAttachRef.current = (host) => cinema.attachScreen(host);
    // The Vibe Opera House, out on the water off the south shore at the end
    // of the avenue at x = -60.
    const opera = buildOperaHouse({ lowDetail: smallScreen });
    scene.add(opera.group);
    district.boxes.push(...opera.boxes);
    opera.setMuted(mutedRef.current);
    operaSeatRef.current = () => opera.toggleSeat(player.position);
    // The Vibe Ashram, a garden island off the south-east shore at the end of
    // the avenue at x = 140: a lotus pool, a Bodhi tree and a yoga class.
    const ashram = buildAshram({ lowDetail: smallScreen });
    scene.add(ashram.group);
    district.boxes.push(...ashram.boxes);
    ashram.setMuted(mutedRef.current);
    // VIBE FM 88.8: the radio station on a rock off the south-west beach, a
    // boardwalk from the corner of the sand, DJ Vibey at the desk (src/city/radio).
    const radioStation = buildRadioStation({ lowDetail: smallScreen });
    scene.add(radioStation.group);
    district.boxes.push(...radioStation.boxes);
    // Vibe Airport: an island off the north-west shore, by causeway from the
    // street at x = -100. Vibe Air flies to the far-off places.
    const airport = buildAirport({
      lowDetail: smallScreen,
      muted: () => mutedRef.current,
      where: (key) => findPOI(key)?.position.clone() ?? null,
    });
    scene.add(airport.group);
    district.boxes.push(...airport.boxes);
    airportRef.current = airport;
    // The Vibe Metro, 160 m under the city: two lines, three stations and The
    // Hollow under The Rock. It pushes its boxes straight into the live list,
    // so the secret wall can take its own box back out when it opens.
    const metro = buildMetro({ lowDetail: smallScreen, boxes: district.boxes });
    scene.add(metro.group);
    // The Party Bus: tours four sights on the wall clock; hop on with friends.
    const partyBus = buildPartyBus({ traffic: district.traffic, lowDetail: smallScreen });
    scene.add(partyBus.group);
    // Vibe Hill, off the west shore at the end of the streets at z = 100 and
    // z = 140: two cable cars on the wall clock, Painted Ladies, the Crooked
    // Street Dash. Its ground is analytic (see `analyticHeightAt` below).
    const vibeHill = buildVibeHill({ lowDetail: smallScreen });
    scene.add(vibeHill.group);
    district.boxes.push(...vibeHill.boxes);
    hillRef.current = vibeHill;
    const hillRacer = new THREE.Vector3();
    // Placida, a pastel village on an island off the north shore, reached by
    // its own little boat from a dock at the north end of the avenue at x = 140.
    const placida = buildPlacida({ lowDetail: smallScreen });
    scene.add(placida.group);
    district.boxes.push(...placida.boxes);
    placida.setMuted(mutedRef.current);
    placida.onReward = (coins) => {
      vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + coins;
      setVibeBalanceTick((n) => n + 1);
      persistVibeBalanceRef.current?.();
      soundsRef.current?.fanfare?.();
    };
    // The Vibe Safari, a savanna island off the north-east shore at the east
    // end of the street at z = -140: a jeep loop, eight species and a Golden Giraffe.
    const zoo = buildZoo({
      earn: (n, why) => {
        vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + n;
        setVibeBalanceTick((k) => k + 1);
        persistVibeBalanceRef.current?.();
        toast.success(`+${n} ✦`, { description: why });
      },
      sound: (k) => {
        const snd = soundsRef.current;
        if (!snd) return;
        if (k === "fanfare") snd.fanfare();
        else if (k === "coin") snd.chime(5);
        else if (k === "snap") snd.chime(9);
        else snd.chime(3);
      },
    }, { lowDetail: smallScreen });
    scene.add(zoo.group);
    district.boxes.push(...zoo.boxes);
    zooRef.current = zoo;
    // The Wilds, Vibe City's second land, east over the bridge at the end of
    // the street at z = 20: the Safari, the desert and the Great Pyramid, the
    // Watchers, Thunder Falls, and the Spirit of Vibes in the strait.
    const wilds = buildWilds({
      earn: (n, why) => {
        vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + n;
        setVibeBalanceTick((k) => k + 1);
        persistVibeBalanceRef.current?.();
        toast.success(`+${n} ✦`, { description: why });
      },
      sound: (k) => {
        const snd = soundsRef.current;
        if (!snd) return;
        if (k === "fanfare") snd.fanfare();
        else if (k === "coin") snd.chime(5);
        else if (k === "rumble") snd.thud?.(0.6);
        else if (k === "whoosh") snd.chime(11);
        else snd.chime(4);
      },
      toast: (title, description) => toast(title, description ? { description } : undefined),
    }, { lowDetail: smallScreen });
    scene.add(wilds.group);
    district.boxes.push(...wilds.boxes);
    wildsRef.current = wilds;
    // Vibe '64, a World's Fair of Tomorrow, on The Wilds just south of where
    // the bridge comes ashore: the Orbitron, the monorail, the puppet show and
    // Builders' Row.
    const fair = buildFair({
      say: (text, emoji) => toast(`${emoji} ${text}`),
      sound: (k) => {
        const snd = soundsRef.current;
        if (!snd) return;
        if (k === "ding") snd.chime(8);
        else if (k === "whoosh") snd.chime(11);
        else snd.chime(2);
      },
    }, { lowDetail: smallScreen, heightAt: (x, z) => wilds.heightAt(x, z) });
    scene.add(fair.group);
    district.boxes.push(...fair.boxes);
    fairRef.current = fair;
    // The Vibe Circus, a big top on an island off the east shore at the end
    // of the street at z = 100: ride the lion or the elephant, run the show,
    // throw knives at balloons.
    const circus = buildCircus({
      earn: (n, why) => {
        vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + n;
        setVibeBalanceTick((k) => k + 1);
        persistVibeBalanceRef.current?.();
        toast.success(`+${n} ✦`, { description: why });
      },
    }, { lowDetail: smallScreen });
    scene.add(circus.group);
    district.boxes.push(...circus.boxes);
    circusRef.current = circus;
    // The Vibe Ballpark, on its own island off the north shore at the end of
    // the x = 40 street: a Home Run Derby, homers into Vibe Cove.
    const ballpark = buildBallpark({
      earn: (n, why) => {
        vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + n;
        setVibeBalanceTick((k) => k + 1);
        persistVibeBalanceRef.current?.();
        toast.success(`+${n} ✦`, { description: why });
      },
    }, { lowDetail: smallScreen });
    scene.add(ballpark.group);
    district.boxes.push(...ballpark.boxes);
    ballparkRef.current = ballpark;
    // The Night Market, on the block west of Chinatown: the Vibe Farmers
    // Market while San Francisco's sun is up, lanterns and glow gloves after
    // dark. Scripted lines only, no coins.
    const market = buildNightMarket({
      say: (text, emoji) => toast(`${emoji} ${text}`),
      sound: (k) => {
        const snd = soundsRef.current;
        if (!snd) return;
        if (k === "pop") snd.chime(5);
        else if (k === "clap") snd.chime(8);
        else snd.chime(2);
      },
    }, { lowDetail: smallScreen });
    scene.add(market.group);
    district.boxes.push(...market.boxes);
    marketRef.current = market;
    // Vibe Pier, off the west beach at the end of the z = -60 street: the
    // Sunset Wheel, the Seaside Carousel and three carnival booths.
    const pier = buildPier({
      say: (text, emoji) => toast(`${emoji} ${text}`),
      earn: (n, why) => {
        vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + n;
        setVibeBalanceTick((k) => k + 1);
        persistVibeBalanceRef.current?.();
        toast.success(`+${n} ✦`, { description: why });
      },
      sound: (k) => {
        const snd = soundsRef.current;
        if (!snd) return;
        if (k === "win") snd.chime(8);
        else if (k === "hit") snd.chime(5);
        else if (k === "chime") snd.chime(2);
      },
    }, { lowDetail: smallScreen });
    scene.add(pier.group);
    district.boxes.push(...pier.boxes);
    pierRef.current = pier;
    // The World, a residence ship at anchor south of downtown, and World
    // Landing, its jetty off the foot of the x = 60 street.
    /** E on The World's helipad takes the controls (wired once the mounts exist). */
    let cruiseFly: (() => void) | null = null;
    const cruise = buildCruise({ say: (text, emoji) => toast(`${emoji} ${text}`), fly: () => cruiseFly?.(), lounge: () => loungeOpenRef.current?.(loungeTime(citySky.get())) }, { lowDetail: smallScreen });
    scene.add(cruise.group);
    district.boxes.push(...cruise.boxes);
    cruiseRef.current = cruise;
    // Through its lounge's door the camera walks into the photoreal room (src/lounge).
    const threshold = createThreshold(camera, new THREE.Vector3(...fromRoom(0, 0, 0)), cruise.pavilion);
    loungeThresholdRef.current = threshold;
    // Vibe Park, the theme park island south-east of the city.
    const park = buildPark({
      say: (text, emoji) => toast(`${emoji} ${text}`),
      sound: () => soundsRef.current?.chime(2),
    }, { lowDetail: smallScreen });
    scene.add(park.group);
    district.boxes.push(...park.boxes);
    parkRef.current = park;
    // Burj Vibe, the tallest tower, on block (4, 2), and its fountain lake on (5, 2).
    const burj = buildBurj({
      earn: (n, why) => {
        vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + n;
        setVibeBalanceTick((k) => k + 1);
        persistVibeBalanceRef.current?.();
        void why;
      },
      toast: (title, description) => toast(title, description ? { description } : undefined),
      floorAt: (x, z, y) => supportHeightAt(x, z, y),
      blocked: (x, z, y) => blockedAt(x, z, y),
    }, { lowDetail: smallScreen });
    scene.add(burj.group);
    district.boxes.push(...burj.boxes);
    burjRef.current = burj;
    let marketNightPin: () => boolean | null = () => null;
    let marketNightSeen = false;
    // Vibe Biz Row, block (4, 3) across the parade street from the plaza: buy a
    // shop, the till fills on the wall clock, serve the line for tips. Its carts
    // stand out in the city, a few steps ahead of each place's arrival spot,
    // facing back at you: the pier, Vibe Park, the Vibe '64 Fair and the marina.
    // camYaw looks along (-sin, -cos); a cart's front faces (sin, cos) of its own yaw.
    const cartSite = (pos: { x: number; y: number; z: number }, yaw: number, ahead: number, side: number, floorY: number) => {
      const fx = -Math.sin(yaw);
      const fz = -Math.cos(yaw);
      return { x: pos.x + fx * ahead - fz * side, y: floorY, z: pos.z + fz * ahead + fx * side, yaw };
    };
    const fairGate = fair.spot("fair");
    const bizSites = {
      hotdog: cartSite(pier.spawn, pier.spawnYaw, 7, -4, pier.spawn.y - 0.5),
      churros: cartSite(park.spawn, park.spawnYaw, 7, -2.5, park.spawn.y - 0.5),
      gelato: cartSite(fairGate.pos, fairGate.yaw, 8, 4, fairGate.pos.y - 0.5),
      surf: cartSite({ x: 184, y: 1.6, z: -200 }, -0.35, 7, 3.5, 1.1),
    };
    const biz = buildBiz({
      balance: () => vibeBalanceRef.current,
      spend: (n) => {
        if (vibeBalanceRef.current < n) return false;
        vibeBalanceRef.current -= n;
        setVibeBalanceTick((k) => k + 1);
        persistVibeBalanceRef.current?.();
        return true;
      },
      earn: (n) => {
        vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + n;
        setVibeBalanceTick((k) => k + 1);
        persistVibeBalanceRef.current?.();
      },
      say: (title, description) => toast(title, { description }),
      playerName: () => localStorage.getItem("city.playerName") || "",
      sound: (k) => {
        const snd = soundsRef.current;
        if (!snd) return;
        if (k === "buy") snd.fanfare();
        else if (k === "coin") snd.chime(5);
        else snd.chime(2);
      },
      floor: (x, z, y) => bizFloorRef.current?.(x, z, y) ?? null,
      refresh: () => void refreshVibecoin(),
    }, { lowDetail: smallScreen, sites: bizSites });
    scene.add(biz.group);
    district.boxes.push(...biz.boxes);
    bizRef.current = biz;
    for (const t of biz.textures) renderer.initTexture(t);

    // Vibe Heights, the apartment tower on block (5, 5) between the Arcade and
    // the Eiffel Tower: a marble lobby, two elevators, the Sky Deck, and your
    // home (opened by HeightsHud over the paused city).
    const heights = buildHeights({ lowDetail: smallScreen });
    scene.add(heights.group);
    district.boxes.push(...heights.boxes);
    heightsRef.current = heights;
    // Chinatown on blocks (2,3) and (3,3), its lantern street at x = -60 and
    // the dragon gate facing the parade street. Its folk live in the folk cast.
    const chinatown = buildChinatown({
      lowDetail: smallScreen,
      earn: (n, why) => {
        vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + n;
        setVibeBalanceTick((k) => k + 1);
        persistVibeBalanceRef.current?.();
        toast.success(`+${n} ✦`, { description: why });
      },
      brakeFor: (list) => district.traffic.brakeFor(list, "chinatown"),
    });
    scene.add(chinatown.group);
    district.boxes.push(...chinatown.boxes);
    chinatownRef.current = chinatown;
    // A phone shrinks painted canvases it has not uploaded yet; upload these now.
    for (const t of chinatown.textures) renderer.initTexture(t);
    // Dude Heaven on block (6, 5), across from Vibe Heights: the Grand Lobby,
    // the bar and stage, the gym, the game room and the rooftop courts, with
    // the barber shop and the VR lab off the lobby (src/city/hub/).
    const dude = buildDudeHeaven({
      lowDetail: smallScreen,
      earn: (n, why) => {
        vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + n;
        setVibeBalanceTick((k) => k + 1);
        persistVibeBalanceRef.current?.();
        toast.success(`+${n} ✦`, { description: why });
      },
      openGame: (key) => {
        if (cabinetOpenRef.current) return;
        cabinetOpenRef.current = true;
        setCabinetGame(key === "pool"
          ? { key: "pool", title: "8-Ball Club", emoji: "🎱", route: "/pool", accent: "#7cff6b" }
          : { key: "hoops", title: "Vibe Hoops", emoji: "🏀", route: "/hoops", accent: "#ff7a1a" });
      },
      say: (text) => toast(text),
    });
    scene.add(dude.group);
    district.boxes.push(...dude.boxes);
    dudeRef.current = dude;
    for (const t of dude.textures) renderer.initTexture(t);
    let dudePose: string | null = null;
    let dudePumped = false;
    let punchCool = 0;
    let punchToldYou = false;
    // The Vibe Gallery, across the street from the cinema's doors (7,8).
    // ---- The Bureau Strikes: half past every hour, inspectors raid the city ----
    // See src/city/bureau. Built before the gallery, which hangs its comic.
    const bureauForce = (() => {
      const q = new URLSearchParams(window.location.search);
      return q.has("bureau") ? q.get("bureau") ?? "" : null;
    })();
    let bureauSaveTimer = 0;
    let bureauBraking = false;
    const bureau = createBureau({
      lowDetail: smallScreen,
      force: bureauForce,
      groundAt: (x, z, y) => Math.max(0, supportHeightAt(x, z, y + 0.3)),
      earn: (n, why) => {
        vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + n;
        setVibeBalanceTick((k) => k + 1);
        persistVibeBalanceRef.current?.();
        toast.success(`+${n} ✦`, { description: why });
      },
      toast: (title, description) => toast(title, { description }),
      sound: (k) => {
        const s = soundsRef.current;
        if (!s) return;
        // Calm sounds: the sirens and cheers are for people in the raid.
        if (calmSounds() && !bureau.hud().inField && !bureau.hud().near) return;
        if (k === "siren") s.chime(0);
        else if (k === "stamp") s.thud(0.6);
        else if (k === "rip") s.thud(0.2);
        else if (k === "cheer") s.fanfare();
        else if (k === "ko") s.chime(3);
        else if (k === "boo") s.boom(0.4, 0.4);
      },
      send: (ev) => mpRef.current?.sendPlay(ev as { k: string }),
      // One shared row, read, merged and written back, a few seconds after a change.
      save: () => {
        window.clearTimeout(bureauSaveTimer);
        bureauSaveTimer = window.setTimeout(() => {
          void supabase
            .from("world_settings")
            .select("value")
            .eq("key", BUREAU_LEDGER)
            .maybeSingle()
            .then(({ data }) => {
              if (data?.value) bureau.absorb(data.value);
              void putWorldSetting(BUREAU_LEDGER, bureau.ledger());
            });
        }, 1500 + Math.random() * 2500);
      },
    });
    scene.add(bureau.group);
    bureauRef.current = bureau;
    renderer.initTexture(bureau.pageTexture);
    void supabase
      .from("world_settings")
      .select("value")
      .eq("key", BUREAU_LEDGER)
      .maybeSingle()
      .then(({ data }) => { if (data?.value) bureau.absorb(data.value); });
    // ---- 🏗️ Build sites: everybody here watches an Ask Vibey build go up
    // (src/city/buildSites). Same shape as the Bureau's ledger: a `play`
    // message for whoever is here, one world_settings row for later arrivals.
    let sitesSaveTimer = 0;
    const buildSites = createBuildSites({
      lowDetail: smallScreen,
      send: (ev) => mpRef.current?.sendPlay(ev as unknown as { k: string }),
      cheer: () => soundsRef.current?.fanfare?.(),
      save: () => {
        window.clearTimeout(sitesSaveTimer);
        sitesSaveTimer = window.setTimeout(() => {
          void supabase
            .from("world_settings")
            .select("value")
            .eq("key", SITES_KEY)
            .maybeSingle()
            .then(({ data }) => {
              if (data?.value) buildSites.absorb(data.value);
              void putWorldSetting(SITES_KEY, buildSites.value());
            });
        }, 800 + Math.random() * 1500);
      },
    });
    scene.add(buildSites.group);
    buildSitesRef.current = buildSites;
    void supabase
      .from("world_settings")
      .select("value")
      .eq("key", SITES_KEY)
      .maybeSingle()
      .then(({ data }) => { if (data?.value) buildSites.absorb(data.value); });
    const siteLook = new THREE.Vector3();
    const onBuildCreated = (e: Event) => {
      const b = (e as CustomEvent).detail;
      if (!b?.id) return;
      camera.getWorldDirection(siteLook);
      buildSites.created(
        b,
        { x: player.position.x, z: player.position.z },
        { x: siteLook.x, z: siteLook.z },
        (x, z) => Math.max(0, supportHeightAt(x, z, player.position.y + 0.3)),
      );
    };
    const onBuildsSeen = (e: Event) => {
      const list = (e as CustomEvent).detail;
      if (Array.isArray(list)) buildSites.seen(list);
    };
    window.addEventListener(BUILD_CREATED, onBuildCreated);
    window.addEventListener(BUILDS_SEEN, onBuildsSeen);
    (window as unknown as Record<string, unknown>).__cityBuildSites = {
      list: () => buildSites.sites(),
      debug: () => buildSites.debug(),
      arrive: (id: string) => buildSites.arrive(id),
      /** Pretend this page started a build: `fake("a giant rubber duck")`. */
      fake: (prompt = "a giant rubber duck on the plaza", by = "Jack") => {
        const id = crypto.randomUUID();
        onBuildCreated(new CustomEvent(BUILD_CREATED, { detail: { id, status: "running", step: "Claude is coding", requester_name: by, prompt } }));
        return id;
      },
      /** Move a site on: `set(id, "shipped")`. */
      set: (id: string, status: string, step?: string) => {
        const s = buildSites.sites().find((x) => x.id === id);
        if (s) buildSites.seen([{ id, status, step: step ?? null, requester_name: s.by, prompt: s.what }]);
      },
      /** Shift a site's start back, to see it further along. */
      age: (id: string, minutes: number) => {
        const s = buildSites.sites().find((x) => x.id === id);
        if (s) buildSites.absorb([{ ...s, at: s.at - minutes * 60_000, u: s.u + 1 }]);
      },
    };
    const gallery = buildGallery({ lowDetail: smallScreen, live: bureau.pageTexture });
    scene.add(gallery.group);
    district.boxes.push(...gallery.boxes);
    // Every plain bench in the city, for sitting on (src/city/seats.ts).
    const cityBenches: Bench[] = [...chinatown.benches, ...dude.benches, ...gallery.benches, ...landmarks.benches, ...ashram.benches, ...metro.benches, ...radioStation.benches];
    // The Vibe Science Center: Einstein and Feynman, exhibits, a dome (7,6).
    const physics = buildPhysicsCenter({ muted: () => mutedRef.current });
    scene.add(physics.group);
    district.boxes.push(...physics.boxes);
    // The Gravity Gate inside it: walk in and warp to Gravity Isles (/gravity).
    const gravityGate = buildGravityGate();
    scene.add(gravityGate.group);
    let gravityLeaving = false;
    arcadeDiveRef.current = (st, done) => {
      arcade.music.setLevel(0);
      arcade.dive(st, camera, done);
    };
    arcadeEndDiveRef.current = () => arcade.endDive();
    arcadeBoardSetRef.current = (b) => arcade.setBoard(b);
    const offTickets = onTicketsChanged(() => {
      arcade.setPrizes(ownedPrizes());
      setTicketCount(arcadeTickets());
    });
    // The Vibe Kart GP: gates on the streets, a kiosk by the start line on the Eiffel Tower's street.
    const race = buildKartRace({ lowDetail: smallScreen });
    scene.add(race.group);
    // Held live by reference — every world that loads after this pushes its
    // own collision into the same array. See CollisionWorld's constructor.
    const boxes = district.boxes;
    // Round solids (src/city/player/solids.ts), filled in as worlds build and
    // handed to the CollisionWorld with the boxes.
    const solids: Solid[] = [];
    const pads = district.pads;
    // The sea, the seabed and the beach the city sits on all come out of
    // `src/city/ocean.ts` — but it is built further down, after the sky
    // dome, because it reflects that dome's own uniforms rather than a
    // second set of colours that could drift out of step with it.

    // Plaza spawn ring + marquee.
    const padMat = new THREE.MeshBasicMaterial({
      color: "#2dd4a8",
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const plazaRing = new THREE.Mesh(new THREE.RingGeometry(4.2, 5.4, 48), padMat);
    plazaRing.rotation.x = -Math.PI / 2;
    plazaRing.position.y = 0.06;
    scene.add(plazaRing);
    const marquee = makeMarqueeSprite();
    marquee.position.set(0, 24, 0);
    scene.add(marquee);

    // Rooftop landing pads on the tallest towers.
    const padGeo = new THREE.RingGeometry(2.1, 3, 36);
    pads.forEach((p) => {
      const ring = new THREE.Mesh(padGeo, padMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(p.x, p.y + 0.12, p.z);
      scene.add(ring);
    });

    // ---- Cardboard Island (the kids' world, floating east) ----------
    const island = buildCardboardIsland({
      centerX: ISLAND_X,
      centerZ: ISLAND_Z,
      topY: ISLAND_TOP,
      boxes,
      lowDetail: smallScreen,
    });
    scene.add(island.group);
    // The round door from the First Drawing, by the Dream Tree (src/mystery).
    const firstDoor = buildFirstDoor({ cx: ISLAND_X, cz: ISLAND_Z, top: ISLAND_TOP });
    scene.add(firstDoor.group);
    district.boxes.push(...firstDoor.boxes);
    firstDoorRef.current = firstDoor;
    // Let React drive the SnackFe kiosk board; paint the opening state.
    islandSnackRef.current = (g, o, jb) => island.setSnackMenu(g, o, jb);
    island.setSnackMenu(Math.max(0, Math.round(vibeBalanceRef.current)), {});
    // Vibe Links: six holes of mini golf on a green off the island's east
    // rim, over a rope bridge behind Ninja's Palace.
    const golf = buildMiniGolf({ cx: ISLAND_X + 100, cz: ISLAND_Z, top: ISLAND_TOP, lowDetail: smallScreen, solids });
    scene.add(golf.group);
    district.boxes.push(...golf.boxes);
    golfRef.current = golf;
    golfActRef.current = () => golf.act(player.position);
    // Cape Vibe: Big Steel on its pad, across a walkway off the island's
    // south rim. The ship flies to the Mars pad.
    const launch = buildLaunchSite({
      cx: ISLAND_X + 22,
      cz: ISLAND_Z + 106,
      top: ISLAND_TOP,
      bridgeFromZ: ISLAND_Z + 47,
      mars: new THREE.Vector3(MARS_X + 9, MARS_TOP, MARS_Z + 9),
      lowDetail: smallScreen,
      muted: () => mutedRef.current,
      solids,
    });
    scene.add(launch.group);
    district.boxes.push(...launch.boxes);
    launchRef.current = launch;
    launchActRef.current = (ride) => launch.act(player.position, ride);
    // The Nightly Show: tonight's beam and fireworks, at the Bowl, the cape or
    // the Bureau (src/city/nightly). `?nightly=call|show|launch|finale|after`
    // pulls it close for one visitor, `?nightlykind=concert|launch|bureau`
    // picks which.
    const nightlySpots = {
      // Over the beach behind the Bowl's stage, which faces west.
      concert: { fx: CONCERT_AT[0] + 34, fy: 0, fz: CONCERT_AT[1], r: 75 },
      // Out over the sea past the pad and to the right of it from the
      // console, so the tower never stands in front of them.
      launch: { fx: ISLAND_X + 22 + 45, fy: ISLAND_TOP, fz: ISLAND_Z + 106 + 75, r: 140 },
      bureau: { fx: BUREAU_HQ.x, fy: 0, fz: BUREAU_HQ.z - 20, r: 90 },
    };
    const nightly = (() => {
      const q = new URLSearchParams(window.location.search);
      const k = q.get("nightlykind");
      return createNightlyShow({
        lowDetail: smallScreen,
        muted: () => mutedRef.current,
        force: q.has("nightly") ? q.get("nightly") ?? "" : null,
        forceKind: k && (NIGHTLY_KINDS as string[]).includes(k) ? (k as NightlyKind) : null,
        spots: nightlySpots,
      });
    })();
    scene.add(nightly.group);
    nightlyRef.current = nightly;
    // The Vibe Spaceport, off the marina's yacht club: the Starliner flies
    // to Mars and back.
    const spaceport = buildSpaceport({ lowDetail: smallScreen });
    scene.add(spaceport.group);
    district.boxes.push(...spaceport.boxes);
    // The Life Star: a garden planet in the southern sky with a command center
    // over the city and a mind to wake up (src/city/lifestar).
    const lifeStar = buildLifeStar({
      lowDetail: smallScreen,
      groundY: Math.max(0.3, beachHeightAt(LIFE_PAD[0], LIFE_PAD[1]) ?? 0),
      cityBoxes: () => district.boxes,
      peers: () => mpRef.current?.mapPeers() ?? [],
      pay: (n) => {
        vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + n;
        setVibeBalanceTick((k) => k + 1);
        persistVibeBalanceRef.current?.();
      },
      share: (what) => mpRef.current?.sendPlay({ k: "life", what }),
      flying: () => jetsRef.current?.flying() ?? false,
      fly: (i, at, home) => jetsRef.current?.launch("seedship", i, at, Math.PI, 46, home) ?? false,
      bridge: () => bridgeOpenRef.current?.(),
    });
    scene.add(lifeStar.group);
    district.boxes.push(...lifeStar.boxes);
    cityBenches.push(...lifeStar.benches);
    for (const t of lifeStar.textures) renderer.initTexture(t);
    lifeStarRef.current = lifeStar;
    lifeStarUiRef.current = () => (enteredRef.current && drivingKartRef.current < 0 && !activeMountRef.current ? lifeStar.ui(player.position) : null);
    lifeStarActRef.current = () => lifeStar.act(player.position);
    // Planet Blueprint: the Bureau's perfect ball, cracked open and lived in
    // (src/city/blueprint). Its floors and walls are computed, not boxed.
    const blueprint = buildBlueprint({
      lowDetail: smallScreen,
      pay: (n) => {
        vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + n;
        setVibeBalanceTick((k) => k + 1);
        persistVibeBalanceRef.current?.();
      },
    });
    scene.add(blueprint.group);
    district.boxes.push(...blueprint.boxes);
    cityBenches.push(...blueprint.benches);
    renderer.initTexture(blueprint.texture);
    blueprintRef.current = blueprint;
    blueprintUiRef.current = () => (enteredRef.current && drivingKartRef.current < 0 && !activeMountRef.current ? blueprint.ui(player.position) : null);
    blueprintActRef.current = () => blueprint.act(player.position);
    // The Glass Jungle: a rainforest in a glass ball, floating beside Vibe
    // Airport, with a Sky Bridge down to it (src/city/jungle). Its floors and
    // glass are computed, joined to Planet Blueprint's in the collision world.
    const jungle = buildJungle({
      lowDetail: smallScreen,
      pay: (n) => {
        vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + n;
        setVibeBalanceTick((k) => k + 1);
        persistVibeBalanceRef.current?.();
      },
    });
    scene.add(jungle.group);
    for (const t of jungle.textures) renderer.initTexture(t);
    jungleRef.current = jungle;
    jungleUiRef.current = () => (enteredRef.current && drivingKartRef.current < 0 && !activeMountRef.current ? jungle.ui() : null);
    spaceportRef.current = spaceport;
    spaceportActRef.current = () => {
      ensureAudioRef.current?.();
      return spaceport.act(player.position);
    };
    // The Vibe Angels: four jets flying their show over the city, and two
    // more on the carrier for you, reached by the tender from the south shore.
    const jetPassable = (b: WorldBox) => {
      if (b.bouncy) return true;
      const w = b.maxX - b.minX, d = b.maxZ - b.minZ;
      return Math.min(w, d) < 0.6 || w * d < 4;
    };
    const angelJets = buildAngelJets({
      lowDetail: smallScreen,
      muted: () => mutedRef.current,
      // What a jet may fly through without exploding: clouds (trampolines on
      // foot, puffs in the sky) and thin props like lamp posts, lanterns,
      // spires and railings. Jack kept blowing up on both (Dec 7); buildings,
      // decks and the ground still count.
      floor: (x, z, y) => collision.supportAt(x, z, y, jetPassable).height,
      blocked: (x, z, y) => collision.isBlocked(x, z, y, jetPassable),
      wet: (x, z) => bedHeight(x, z) < -0.2,
      airshowNow: new URLSearchParams(window.location.search).has("airshow"),
    });
    scene.add(angelJets.group);
    district.boxes.push(...angelJets.boxes);
    jetsRef.current = angelJets;
    jetActRef.current = () => drivingKartRef.current < 0 && angelJets.act(player.position);
    // The tender between Angel Field and the carrier is a cut, not a boat ride.
    jetTenderRef.current = () => {
      if (drivingKartRef.current >= 0 || angelJets.flying()) return false;
      const to = angelJets.tender(player.position);
      if (!to) return false;
      const toCarrier = to.z > 500;
      player.position.copy(to);
      vel.set(0, 0, 0);
      camSnap = true;
      toast(toCarrier ? "⛴️ Welcome aboard the VVS Daybreak" : "⛴️ Back on shore", {
        description: toCarrier ? "Your jets are parked by the island, on the gold rings. Walk up to one and press E." : "The tender dropped you at the jetty at the end of the street.",
      });
      return true;
    };
    // Set when you eject: a chute, so the fall is a float and not a splat.
    let jetChute = false;
    // The Volt Roadster: a flying electric sports car on a turntable at the
    // Volt Skyport, block (8, 2). Drives, lifts off, hovers, lands.
    const roadster = buildRoadster({
      world: {
        floor: (x, z, y) => collision.supportAt(x, z, y).height,
        blocked: (x, z, y) => collision.isBlocked(x, z, y),
        wet: (x, z) => bedHeight(x, z) < -0.2,
      },
      pads: district.pads,
      lowDetail: smallScreen,
      muted: () => mutedRef.current,
    });
    scene.add(roadster.group);
    district.boxes.push(...roadster.boxes);
    roadsterRef.current = roadster;
    roadsterActRef.current = () => {
      if (drivingKartRef.current < 0 && !activeMountRef.current) roadster.act(player.position);
    };
    // Flipper: a portal on the south beach. Step in, pick a sea animal, ride it.
    const flipper = buildFlipper({
      world: {
        depth: (x, z) => waterDepthAt(x, z),
        surface: (x, z, t) => seaSurfaceAt(x, z, t),
        blocked: (x, z, y) => collision.isBlocked(x, z, y),
      },
      lowDetail: smallScreen,
      night: () => !isDayLook(citySky.get()),
    });
    scene.add(flipper.group);
    flipperRef.current = flipper;
    flipperChooseRef.current = (k) => flipper.choose(k, player.position);
    gravitySpawnRef.current = () => {
      player.position.copy(gravityGate.entrance);
      vel.set(0, 0, 0);
      onGround = false;
      camYaw = GATE_SPAWN_YAW;
      camSnap = true;
    };
    flipperSpawnRef.current = () => {
      if (flipper.riding()) return;
      player.position.copy(flipper.entrance);
      vel.set(0, 0, 0);
      onGround = false;
      camYaw = flipper.spawnYaw;
      camSnap = true;
    };
    roadsterSpawnRef.current = () => {
      if (roadster.driving()) return;
      player.position.copy(roadster.entrance);
      vel.set(0, 0, 0);
      onGround = false;
      camYaw = roadster.spawnYaw;
    };
    // Snow settles on the hand-built places too, not only the generated
    // district: in a December snowfall the arcade, Warehouse 13, the police
    // station, the Vibe Bowl, the bridge, the island, Vibe Links and Cape Vibe
    // used to stay bare while the street beside them went white.
    for (const g of [bay.group, concert.group, race.group, island.group, golf.group, launch.group]) snowCover.patchTree(g);
    // The arcade and the two hideouts are rooms you walk into, so only their
    // outsides take snow.
    snowCover.patch([...arcade.snowMaterials, ...hideouts.snowMaterials, ...gallery.snowMaterials, ...opera.snowMaterials, ...ashram.snowMaterials, ...zoo.snowMaterials, ...wilds.snowMaterials, ...circus.snowMaterials, ...heights.snowMaterials, ...chinatown.snowMaterials, ...market.snowMaterials, ...pier.snowMaterials, ...park.snowMaterials, ...dude.snowMaterials]);

    // ---- Penguin War: penguins hatched from Penguin Shop eggs ----------
    // See src/city/snow/penguinWar.ts. They fight the other colours anywhere
    // in the city and follow you when there is nobody to fight.
    const war = createPenguinWar({
      groundAt: (x, z, y) => Math.max(0, supportHeightAt(x, z, y + 0.3)),
      blocked: (x, z, y) => blockedAt(x, z, y),
      // Penguins knocked out or hatching across town is chatter, not news (Jack, Dec 5).
      onEvent: () => {},
    });
    scene.add(war.group);
    warRef.current = war;

    // ---- The Snow War: the live event on the parade street -------------
    // See src/city/snowwar/snowWar.ts. Every twenty minutes the Frostwing
    // march from an Ice Fortress at the east end; everybody gets the same war.
    const snowWarForce = (() => {
      const q = new URLSearchParams(window.location.search);
      return q.has("snowwar") ? q.get("snowwar") ?? "" : null;
    })();
    const snowWar = createSnowWar({
      scene,
      lowDetail: smallScreen,
      force: snowWarForce,
      groundAt: (x, z, y) => Math.max(0, supportHeightAt(x, z, y + 0.3)),
      blocked: (x, z, y) => blockedAt(x, z, y),
      onSplat: (dir) => {
        if (drivingKartRef.current >= 0 || activeMountRef.current) return;
        vel.x += dir.x * 2.2;
        vel.z += dir.z * 2.2;
        setSplatAt(performance.now());
      },
      earn: (n, why) => {
        vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + n;
        setVibeBalanceTick((k) => k + 1);
        persistVibeBalanceRef.current?.();
        toast.success(`+${n} ✦`, { description: why });
      },
      toast: (title, description) => toast(title, { description }),
      closeStreet: (closed) => {
        const paradeOut = holidayRef.current.parade && holidayRef.current.holiday !== "off";
        district.traffic.closeStreet(closed || paradeOut ? { axis: 1, at: PARADE_ROUTE.z } : null);
      },
      sound: (k) => {
        const s = soundsRef.current;
        if (!s) return;
        // Calm sounds: the war's chimes, booms and fanfares are for people on
        // the parade street, not for somebody fishing at the marina.
        if (calmSounds() && !inSnowField(player.position.x, player.position.z, 40)) return;
        if (k === "honk") s.chime(2);
        else if (k === "freeze") s.chime(5);
        else if (k === "thaw") s.chime(3);
        else if (k === "crash") s.boom(0.8, 0.6);
        else if (k === "cheer") s.fanfare();
        else if (k === "horn") s.chime(0);
        else if (k === "engine") s.thud(0.3);
        else if (k === "throw") s.thud(0.15);
      },
    });
    snowWarRef.current = snowWar;

    // ---- Snow play: snowball fights, penguins, Penguin Factions, sled run ----
    // See src/city/snow/snowPlay.ts. Built before collision exists, so the
    // ball's ground test reaches for it lazily.
    const snowPlay = createSnowPlay({
      scene,
      boxes: district.boxes,
      lowDetail: smallScreen,
      mp: () => mpRef.current,
      groundAt: (x, z, y) => Math.max(0, supportHeightAt(x, z, y + 0.3)),
      wander: [
        { x: 0, z: 0, r: 11, y: 0 },
        { x: ISLAND_X - 14, z: ISLAND_Z + 10, r: 12, y: ISLAND_TOP },
      ],
      onSplat: (_by, dir) => {
        if (drivingKartRef.current >= 0 || activeMountRef.current) return;
        vel.x += dir.x * 3.2;
        vel.z += dir.z * 3.2;
        vel.y = Math.max(vel.y, 2.2);
        onGround = false;
        setSplatAt(performance.now());
        soundsRef.current?.thud?.(0.35);
      },
      sound: (k) => {
        if (k === "honk") soundsRef.current?.chime?.(2);
      },
      // Cars, locals and walls take snowballs too. None of it is a crime:
      // nothing here calls mayhem.crime, so the police never care.
      world: {
        aim(out) {
          snowWar.aim(out);
          bureau.aim(out);
          war.aim(out);
          for (const f of folk.where()) out.push({ x: f.x, y: f.y + 1.2, z: f.z });
          for (const c of district.traffic.debugNear(player.position.x, player.position.z, 32)) {
            if (c.wreck || c.crushed || c.hit) continue;
            const v = c.speed * c.dir;
            out.push({ x: c.x, y: c.y + 0.9, z: c.z, vx: c.axis === 1 ? v : 0, vz: c.axis === 0 ? v : 0 });
          }
        },
        hit(b, mine) {
          // The Snow War: Frostwing, the Admiral, the Ice Fortress, the forts.
          if (snowWar.hit(b, mine)) return true;
          // The Bureau's inspectors: two of these and they flop over.
          if (bureau.hit(b, mine)) return true;
          // A war penguin: three of these and it is out cold.
          if (war.hit(b)) return true;
          // A car: a thump, and the driver brakes for a moment.
          if (b.y < 4) {
            const id = district.traffic.carAt(b.x, b.z, b.y, 0.15);
            if (id >= 0) {
              if (mine) {
                district.traffic.soak(id, 1.2);
                soundsRef.current?.thud?.(0.3);
              }
              return true;
            }
          }
          // A local: they say something about it.
          for (const f of folk.where()) {
            const dx = b.x - f.x;
            const dz = b.z - f.z;
            const dy = b.y - f.y;
            if (dx * dx + dz * dz < 0.5 * 0.5 && dy > 0 && dy < 1.9) {
              if (mine) folk.say(f.id, SNOWBALL_REPLIES[Math.floor(Math.random() * SNOWBALL_REPLIES.length)]);
              return true;
            }
          }
          // Walls, kiosks, palaces: anything solid it flies into.
          for (const w of boxes) {
            if (b.y > w.base && b.y < w.height - 0.05 && b.x > w.minX && b.x < w.maxX && b.z > w.minZ && b.z < w.maxZ) return true;
          }
          return false;
        },
      },
    });
    snowPlayRef.current = snowPlay;

    // ---- Mini shops: the booths that looked open now are ---------------
    // The marina's harbour shack, the Eiffel crêpe cart, the ferry kiosk and
    // the Penguin Shop by the cinema. The crêpe cart stands at the Eiffel
    // Tower's (EF - 12.5, EF - 9.5) turned 45 degrees; you stand at its front.
    {
      const pitch = BLOCK + STREET;
      const efX = pitch / 2;
      const efZ = (2 * pitch + 3 * pitch) / 2;
      // Hot dog carts walk the sidewalks (Kai, Dec 6 2026); each is a shop.
      const hotDogs = createHotDogs();
      scene.add(hotDogs.group);
      hotDogsRef.current = hotDogs;
      const shops = createMiniShops({
        boxes: district.boxes,
        lowDetail: smallScreen,
        shops: shopDefs({
          // In front of the Harbour Shack on the Grand Pier (src/city/landmarks/marina.ts SHACK).
          harbourAt: new THREE.Vector3(226, 1.5, -340.2),
          crepeAt: new THREE.Vector3(efX - 12.5 + 1.1, 0, efZ - 9.5 + 1.1),
          ferryBooth: new THREE.Vector3(-192, 1.5, -176.3),
        }).concat(dutyFreeShop(), hotDogs.shops),
      });
      scene.add(shops.group);
      shopsRef.current = shops;
    }

    // ---- Graffiti: spray your tag on any wall --------------------------
    const graffiti = createGraffiti({ boxes: district.boxes });
    scene.add(graffiti.group);
    graffitiRef.current = graffiti;

    // ---- VIBE FM boomboxes: the radio lives in the world now ---------
    // One on the island's hangout corner by SnackFe, one at the city
    // plaza. Walk up → tune-in prompt → the retro deck opens (and the
    // needle drops). The music follows you everywhere after that.
    const islandRadio = makeBoombox();
    islandRadio.group.position.set(ISLAND_X + SITE.radio.x, ISLAND_TOP, ISLAND_Z + SITE.radio.z);
    islandRadio.group.rotation.y = Math.atan2(-SITE.radio.x, -SITE.radio.z); // face the island plaza
    scene.add(islandRadio.group);
    const cityRadio = makeBoombox();
    cityRadio.group.position.set(-12, 0, 12);
    cityRadio.group.rotation.y = Math.atan2(12, -12); // face the plaza ring
    scene.add(cityRadio.group);

    // 🛸 MISSION CONTROL — the living roadmap billboard on Vibe
    // Island's north-west lawn, fed by a beam of golden motes falling
    // from the God Orb: wish it → it lands on the board → it gets
    // built. Renders /roadmap.json (regenerated by Claude's recurring
    // sweep) + fresh wishes straight from universe_requests.
    const roadmapBoard = buildRoadmapBoard();
    roadmapBoard.group.position.set(ISLAND_X + SITE.missionControl.x, ISLAND_TOP, ISLAND_Z + SITE.missionControl.z);
    roadmapBoard.group.rotation.y = Math.atan2(14, 18); // face the island plaza
    scene.add(roadmapBoard.group);
    {
      // The God Orb hangs at island-local (0, 42, 0) — express it in
      // board-local space so the mote beam pours from orb to panel.
      const orbWorld = new THREE.Vector3(ISLAND_X, ISLAND_TOP + 42, ISLAND_Z);
      const orbLocal = orbWorld.clone().sub(roadmapBoard.group.position);
      orbLocal.applyAxisAngle(new THREE.Vector3(0, 1, 0), -roadmapBoard.group.rotation.y);
      roadmapBoard.attachWishBeam(orbLocal);
    }
    // 🌸 WISH GARDEN — the other half of the loop, on the south-east
    // promenade lawn (plaza → SnackFe walk, directly under the orb):
    // granted wishes bloom, pending ones bud. Placement verified
    // against the aerial — the NW/NE lawns belong to the gallery signs
    // and THE PALACE set, the south axis to the roster board.
    const wishGarden = buildWishGarden();
    wishGarden.group.position.set(ISLAND_X + SITE.wishGarden.x, ISLAND_TOP, ISLAND_Z + SITE.wishGarden.z);
    wishGarden.group.rotation.y = Math.atan2(-7, -23); // sign faces the plaza
    scene.add(wishGarden.group);

    // 🏗️ Construction row — the town's south edge, where pending wishes
    // are visibly being built. Granted wishes leave the row and bloom in
    // the garden instead: the island grows outward, wish by wish.
    const wishSites = createWishConstruction();
    wishSites.group.position.set(ISLAND_X + SITE.wishSites.x, ISLAND_TOP, ISLAND_Z + SITE.wishSites.z);
    scene.add(wishSites.group);

    // One fetch feeds all three: the board's 🌠 strip (first 3), the
    // garden's plants (blooms for granted, buds for pending), and the
    // construction row (top pending wishes).
    void (supabase as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          limit: (n: number) => Promise<{ data: Array<{ text: string; author: string; status: string | null }> | null }>;
        };
      };
    })
      .from("orb_wishes_public")
      .select("text, author, status")
      .limit(24)
      .then(({ data }) => {
        if (data?.length) {
          roadmapBoard.setWishes(data.slice(0, 3));
          wishGarden.setWishes(data);
          wishSites.setWishes(data);
        }
      })
      .catch(() => { /* board shows "the orb is listening…", garden stays soil */ });
    const radioAnchors = [
      new THREE.Vector3(ISLAND_X + SITE.radio.x, ISLAND_TOP + 1, ISLAND_Z + SITE.radio.z),
      new THREE.Vector3(-12, 1, 12),
      radioStation.desk.clone(),
    ];

    // THE PALACE — the ninja reality show in the courtyard of Ninja's
    // Palace. Five talkable housemates, one empty throne, live drama.
    const ninjaShow = buildNinjaPalaceShow({
      centerX: ISLAND_X,
      centerZ: ISLAND_Z,
      topY: ISLAND_TOP,
    });
    scene.add(ninjaShow.group);

    // ---- POWDER PEAK: the ski world ----------------------------------
    // A heightfield mountain far out in the ocean fog — same body, same
    // physics; skiing is a movement branch on its snow. You get there
    // through the gateway arch on the island's east rim.
    const skiWorld = buildSkiWorld({ boxes });
    scene.add(skiWorld.group);
    // Gateway arch on the island's east rim.
    const SKI_GATE = new THREE.Vector3(ISLAND_X + SITE.skiGate.x, ISLAND_TOP, ISLAND_Z + SITE.skiGate.z);
    {
      const gate = new THREE.Group();
      gate.position.copy(SKI_GATE);
      gate.rotation.y = Math.atan2(-40, 8); // face the plaza
      const post = new THREE.MeshStandardMaterial({ color: "#5a4a38", roughness: 0.85 });
      for (const side of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 4.6, 8), post);
        p.position.set(side * 2.1, 2.3, 0);
        gate.add(p);
      }
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.5, 0.5), post);
      lintel.position.y = 4.55;
      gate.add(lintel);
      const gateSign = new THREE.Mesh(
        new THREE.PlaneGeometry(4.6, 1.15),
        new THREE.MeshBasicMaterial({
          map: signTexture(["⛷ POWDER PEAK · ski world"], "#dfedfb", "#1f4f7a"),
          side: THREE.DoubleSide,
          transparent: true,
        }),
      );
      gateSign.position.y = 5.6;
      gate.add(gateSign);
      // Shimmering doorway film.
      const film = new THREE.Mesh(
        new THREE.PlaneGeometry(3.8, 4.2),
        new THREE.MeshBasicMaterial({
          color: "#bfe6ff", transparent: true, opacity: 0.28,
          blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
        }),
      );
      film.position.y = 2.2;
      gate.add(film);
      scene.add(gate);
    }
    skiTravelRef.current = (to) => {
      if (to === "peak") {
        player.position.copy(skiWorld.spawn);
        player.position.y += 2;
        toast("⛷ Welcome to Powder Peak", {
          description: "Ski down with WASD — carve, don't fight it. Jetpack works as the lift.",
        });
      } else {
        player.position.set(ISLAND_X + SPAWN.x, ISLAND_TOP + 2, ISLAND_Z + SPAWN.z);
        toast("🏝 Back on Vibe Island");
      }
      vel.set(0, 0, 0);
      onGround = false;
      soundsRef.current?.chime(7);
    };

    // ---- CLOUD BOUNCE KINGDOM ------------------------------------------
    // Trampoline clouds 130m above the island. Step on the launch pad,
    // get yeeted into the sky, bounce cloud to cloud collecting rings.
    const cloudKingdom = buildCloudKingdom({
      cx: ISLAND_X,
      cz: ISLAND_Z,
      baseY: ISLAND_TOP,
      boxes,
    });
    scene.add(cloudKingdom.group);

    // ---- MOON GOLF -----------------------------------------------------
    // Kick-golf on the lunar landing pad: run into the ball, watch it
    // arc through low gravity, sink the glowing hole in few strokes.
    const moonGolf = buildMoonGolf({ cx: MOON_X, cz: MOON_Z, topY: MOON_TOP, padHalf: 14 });
    scene.add(moonGolf.group);

    // ---- The Build Replay (src/city/buildReplay): a kiosk in the plaza that
    // empties the city to its streets and builds it back, every place in the
    // order it really went in. Each chapter is the object(s) that place adds.
    const replayAudio = createReplayAudio();
    /** Things built further down join their chapter later (it is read when a replay starts). */
    const replayChapters: Record<string, THREE.Object3D[]> = {
        island: [island.group],
        sky: [cloudKingdom.group, moonGolf.group, skiWorld.group],
        downtown: [neon.group],
        landmarks: [landmarks.group],
        hideouts: [hideouts.group],
        bay: [bay.group],
        arcade: [arcade.group],
        golf: [golf.group],
        concert: [concert.group],
        launch: [launch.group],
        cinema: [cinema.group],
        opera: [opera.group],
        gallery: [gallery.group],
        physics: [physics.group],
        ashram: [ashram.group],
        placida: [placida.group],
        radio: [radioStation.group],
        airport: [airport.group],
        zoo: [zoo.group],
        circus: [circus.group],
        heights: [heights.group],
        chinatown: [chinatown.group],
        market: [market.group],
        roadster: [roadster.group],
        dude: [dude.group],
        pier: [pier.group],
        biz: [biz.group],
        hill: [vibeHill.group],
        ballpark: [ballpark.group],
        wilds: [wilds.group],
        park: [park.group],
        burj: [burj.group],
        spaceport: [spaceport.group],
        fair: [fair.group],
        cruise: [cruise.group],
        jungle: [jungle.group],
        blueprint: [blueprint.group],
        lifestar: [lifeStar.group],
        gravity: [gravityGate.group],
    };
    /** Hidden for the whole replay (the clouds sit right where the camera flies). */
    const replayHide: THREE.Object3D[] = [];
    const replay = createBuildReplay({
      collapse: district.collapse,
      sound: (kind, strength) => replayAudio.play(kind, strength),
      chapters: replayChapters,
      hide: replayHide,
    });
    scene.add(replay.group);
    replayRef.current = replay;
    /** Where you stood when it started: you watch from the kiosk. */
    const replayHold = new THREE.Vector3();
    replayPlayRef.current = () => {
      if (drivingKartRef.current >= 0 || activeMountRef.current) return;
      replayHold.copy(player.position);
      replay.play();
    };
    replaySpawnRef.current = () => {
      player.position.copy(replay.spawn);
      vel.set(0, 0, 0);
      onGround = false;
      camYaw = replay.spawnYaw;
    };
    (window as unknown as Record<string, unknown>).__cityReplay = {
      play: () => replayPlayRef.current?.(),
      stop: () => replay.stop(),
      seek: (t: number) => replay.seek(t),
      film: (dt: number | null) => replay.film(dt),
      ui: () => replay.ui(),
      debug: () => replay.debug(),
      go: () => replaySpawnRef.current?.(),
      canAct: () => replay.canAct(player.position),
    };
    moonGolf.onKick = () => soundsRef.current?.thud?.(0.25);
    moonGolf.onOut = () => {
      toast("🌑 Into the void…", { description: "The ball drifted off the pad. +1 stroke, back to the tee." });
    };
    moonGolf.onSink = (strokes) => {
      const reward = strokes <= 3 ? 25 : strokes <= 5 ? 10 : 3;
      vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + reward;
      setVibeBalanceTick((n) => n + 1);
      persistVibeBalanceRef.current?.();
      soundsRef.current?.fanfare?.();
      toast.success(`⛳ Holed it in ${strokes}! +${reward} ✦`, {
        description: strokes <= 3 ? "Lunar birdie. The flag salutes you." : "The moon keeps no judgments.",
      });
    };

    // ---- God Orb wish portal -----------------------------------------
    // Generous invisible hit sphere on the sky orb so taps land from
    // any distance; a spark burst plays when a wish is accepted.
    const divineHit = new THREE.Mesh(
      new THREE.SphereGeometry(8, 8, 6),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    island.divineSphere.add(divineHit);
    wishBurstRef.current = () => {
      const p = new THREE.Vector3();
      island.divineSphere.getWorldPosition(p);
      for (let i = 0; i < 18; i++) {
        const mat = new THREE.SpriteMaterial({
          color: EMBLEM_SPARK_COLORS[i % EMBLEM_SPARK_COLORS.length],
          transparent: true,
          depthWrite: false,
        });
        const sp = new THREE.Sprite(mat);
        sp.position.copy(p);
        sp.scale.setScalar(0.6);
        const a = (i / 18) * Math.PI * 2 + Math.random() * 0.4;
        emblemSparks.push({
          s: sp,
          vx: Math.cos(a) * (4 + Math.random() * 4),
          vy: 1 + Math.random() * 6,
          vz: Math.sin(a) * (4 + Math.random() * 4),
          born: performance.now(),
        });
        scene.add(sp);
      }
      soundsRef.current?.fanfare?.();
    };

    // ---- Zeppelin Heist ----------------------------------------------
    // Every few minutes a golden vibe coin materializes on the blimp's
    // deck with a sky-high beacon — visible from the whole island.
    // Chase the zeppelin down (jetpack or ride it) and grab the coin.
    const heist = (() => {
      const g = new THREE.Group();
      // A big Vibey Coin: the chip's face, the mint rim, a mint beacon.
      const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.14, 32), vibeyCoinMaterials({ glow: 1.3 }));
      coin.rotation.x = Math.PI / 2;
      g.add(coin);
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(0.75, 0.06, 8, 32),
        new THREE.MeshStandardMaterial({
          color: "#eafff8", emissive: "#7dffd4", emissiveIntensity: 1.3, roughness: 0.3,
        }),
      );
      g.add(rim);
      const beacon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.5, 1.6, 70, 10, 1, true),
        new THREE.MeshBasicMaterial({
          color: "#7dffd4", transparent: true, opacity: 0.2,
          blending: THREE.AdditiveBlending, depthWrite: false,
          side: THREE.DoubleSide, fog: false,
        }),
      );
      beacon.position.y = 35;
      g.add(beacon);
      const light = new THREE.PointLight(0x7dffd4, 10, 10, 2);
      g.add(light);
      g.visible = false;
      scene.add(g);
      return g;
    })();
    const HEIST_REWARD = 15;
    const HEIST_PERIOD_MS = 150_000; // ~2.5 minutes between coins
    let heistNextAt = performance.now() + 45_000; // first coin lands soon
    let heistActive = false;
    let heistToastShown = false;

    // ---- THE GETAWAY: the chaseable city heist -----------------------
    // A masked gremlin robs the vault and tears through the streets in
    // a stolen kart. Ram it (run, drive, or fly) to recover the loot.
    const heistChase = buildHeistChase();
    scene.add(heistChase.group);
    const CHASE_REWARD = 25;
    // A heist is a treat, not a metronome. At four minutes it read as
    // nagging — this is a quarter-hour apart, and the timer only runs
    // while you are actually in the city (see the tick below).
    const CHASE_PERIOD_MS = 900_000;
    let chaseNextAt = performance.now() + 240_000;
    let chaseAnnounced = false;

    // The iridescent $VIBE emblem — the exact GLB the /coin page spins —
    // floating just above the Vibe Shop kiosk sign. Click/tap it and
    // something fun happens, same spirit as the emblem on /coin.
    let vibeEmblem: THREE.Group | null = null;
    let vibeEmblemHit: THREE.Object3D | null = null;
    let emblemAnim: { kind: number; start: number } | null = null;
    let lastEmblemKind = -1;
    const emblemSparks: Array<{
      s: THREE.Sprite; vx: number; vy: number; vz: number; born: number;
    }> = [];
    const EMBLEM_SPARK_COLORS = [0xff7fc8, 0x8de3ff, 0xa8ffd6, 0xffe27a, 0xb392ff];
    const VIBE_EMBLEM_Y = ISLAND_TOP + 5.5;
    const triggerEmblemFun = () => {
      if (!vibeEmblem) return;
      // pulse / tumble / confetti — never the same one twice in a row.
      let kind = Math.floor(Math.random() * 3);
      if (kind === lastEmblemKind) kind = (kind + 1) % 3;
      lastEmblemKind = kind;
      emblemAnim = { kind, start: performance.now() };
      const snd = soundsRef.current;
      if (kind === 0) snd?.chime(6);
      else if (kind === 1) snd?.chime(3);
      else {
        snd?.fanfare?.();
        for (let i = 0; i < 14; i++) {
          const mat = new THREE.SpriteMaterial({
            color: EMBLEM_SPARK_COLORS[i % EMBLEM_SPARK_COLORS.length],
            transparent: true,
            depthWrite: false,
          });
          const sp = new THREE.Sprite(mat);
          sp.position.copy(vibeEmblem.position);
          sp.scale.setScalar(0.2);
          const a = (i / 14) * Math.PI * 2 + Math.random() * 0.4;
          emblemSparks.push({
            s: sp,
            vx: Math.cos(a) * (2.5 + Math.random() * 2),
            vy: 2.5 + Math.random() * 3.5,
            vz: Math.sin(a) * (2.5 + Math.random() * 2),
            born: performance.now(),
          });
          scene.add(sp);
        }
      }
    };
    new GLTFLoader().load(
      iridescentArcUrl,
      (gltf) => {
        const emblem = gltf.scene;
        const box3 = new THREE.Box3().setFromObject(emblem);
        const sz = new THREE.Vector3();
        box3.getSize(sz);
        const s = 0.95 / Math.max(sz.x, sz.y, sz.z, 0.0001);
        emblem.scale.setScalar(s);
        const c = new THREE.Vector3();
        box3.getCenter(c);
        emblem.position.set(-c.x * s, -c.y * s, -c.z * s);
        // Same self-lit treatment as VibeArc on /coin — the city scene
        // has no environment map, so bake the shimmer into emissive.
        emblem.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (!m.isMesh) return;
          const apply = (mat: THREE.Material) => {
            const std = mat as THREE.MeshStandardMaterial;
            if (!std || !("metalness" in std)) return;
            std.metalness = Math.min(std.metalness, 0.3);
            std.roughness = Math.max(std.roughness, 0.35);
            if (std.map) {
              std.emissiveMap = std.map;
              std.emissive = new THREE.Color(0xffffff);
              std.emissiveIntensity = 0.7;
            }
            std.needsUpdate = true;
          };
          const mat = m.material;
          if (Array.isArray(mat)) mat.forEach(apply);
          else if (mat) apply(mat);
        });
        const holder = new THREE.Group();
        holder.add(emblem);
        // Generous invisible hit sphere so taps land easily even though
        // the emblem itself is small.
        const hit = new THREE.Mesh(
          new THREE.SphereGeometry(1.1, 8, 6),
          new THREE.MeshBasicMaterial({ visible: false }),
        );
        holder.add(hit);
        // Above the kiosk (kiosk center sits 2.3 behind the walk-up anchor).
        holder.position.set(island.shop.x, VIBE_EMBLEM_Y, island.shop.z + 2.3);
        scene.add(holder);
        vibeEmblem = holder;
        vibeEmblemHit = hit;
      },
      undefined,
      (err) => console.warn("[city] vibe emblem failed to load", err),
    );

    // ---- Vibe Maker spawns: a group anchored at the portal that
    // mirrors public.island_spawns. The React side owns the data and
    // calls spawnsApiRef.current.setAll(...) to diff into the scene.
    const spawnsGroup = new THREE.Group();
    spawnsGroup.position.copy(island.portal);
    scene.add(spawnsGroup);
    const spawnMeshById = new Map<string, THREE.Group>();
    spawnsApiRef.current = {
      setAll(rows) {
        const seen = new Set(rows.map((r) => r.id));
        spawnMeshById.forEach((mesh, id) => {
          if (!seen.has(id)) {
            spawnsGroup.remove(mesh);
            mesh.traverse((o) => {
              if ((o as THREE.Mesh).geometry) (o as THREE.Mesh).geometry?.dispose();
              const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
              if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
              else mat?.dispose();
            });
            spawnMeshById.delete(id);
          }
        });
        rows.forEach((r) => {
          if (!spawnMeshById.has(r.id)) {
            const m = createSpawnMesh(r);
            spawnsGroup.add(m);
            spawnMeshById.set(r.id, m);
          }
        });
      },
    };

    // ---- The Moon (a landable celestial body near the island) -------
    const moonWorld = buildMoon({
      centerX: MOON_X,
      centerZ: MOON_Z,
      topY: MOON_TOP,
      boxes,
    });
    scene.add(moonWorld.group);

    // A second, smaller moon on the opposite side of the sky.
    const moon2World = buildMoon({
      centerX: MOON2_X,
      centerZ: MOON2_Z,
      topY: MOON2_TOP,
      boxes,
    });
    scene.add(moon2World.group);

    // THE VIBE STAR: the grey battle-station moon hosts Rebel Defense —
    // grab the blaster, hold the pad against waves of doom troopers.
    const rebel = buildRebelDefense({
      cx: MOON2_X,
      cz: MOON2_Z,
      topY: MOON2_TOP,
      padHalf: 14,
      boxes,
    });
    scene.add(rebel.group);
    rebel.onKill = (_kills, id) => {
      vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + 2;
      setVibeBalanceTick((n) => n + 1);
      persistVibeBalanceRef.current?.();
      soundsRef.current?.chime(6);
      // Co-op: mirror this kill on every peer fighting the same wave.
      mpRef.current?.sendRebel({ t: "kill", killId: id });
    };
    // Every wave spawn broadcasts {seed, wave} so anyone near the Vibe
    // Star can adopt the same deterministic fight (late join included).
    rebel.onSpawnWave = (w, seed) => {
      mpRef.current?.sendRebel({ t: "sync", seed, wave: w });
    };
    let rebelHintMutedUntil = 0;
    rebelRemoteRef.current = (ev) => {
      if (ev.t === "kill" && typeof ev.killId === "number") {
        rebel.killById(ev.killId);
        return;
      }
      if (ev.t === "sync" && typeof ev.seed === "number" && typeof ev.wave === "number") {
        if (rebel.state().active) return; // already in the fight
        const nearStar =
          Math.hypot(player.position.x - MOON2_X, player.position.z - MOON2_Z) < 50 &&
          player.position.y > MOON2_TOP - 30;
        if (nearStar) {
          rebel.startAt(ev.seed, ev.wave);
          soundsRef.current?.chime(8);
          toast(`⭐ Joined the defense — wave ${ev.wave}`, {
            description: "Another rebel is holding the pad with you. FIRE at will!",
          });
        } else if (performance.now() > rebelHintMutedUntil && enteredRef.current) {
          // Somebody else's fight far away: no toast any more (Jack, Dec 5).
          rebelHintMutedUntil = performance.now() + 180_000;
        }
      }
    };
    rebel.onWave = (w) => {
      vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + 5;
      setVibeBalanceTick((n) => n + 1);
      persistVibeBalanceRef.current?.();
      soundsRef.current?.fanfare?.();
      toast.success(`⭐ Wave ${w} cleared! +5 ✦`, {
        description: "Reinforcements inbound — hold the pad.",
      });
    };
    rebel.onPlayerHit = (hpLeft) => {
      soundsRef.current?.thud?.(0.5);
      setRebelFlash(Date.now());
      window.setTimeout(() => setRebelFlash(0), 380);
      if (hpLeft > 0 && hpLeft <= 2) {
        toast(`⚠️ ${hpLeft} ♥ left`, { description: "Use the crates as cover!" });
      }
    };
    rebel.onDefeat = () => {
      toast("💥 Overrun!", {
        description: "The troopers took the pad. Grab the blaster to try again.",
      });
    };
    rebelStartRef.current = () => {
      rebel.start();
      soundsRef.current?.chime(8);
      toast("🔫 Blaster up, rebel!", {
        description: "Doom troopers incoming. FIRE auto-aims the nearest one — they can't aim, you can.",
      });
    };
    rebelFireRef.current = () => {
      if (rebel.fire(player.position)) soundsRef.current?.chime(1);
    };
    vibeStarSpawnRef.current = () => {
      player.position.set(MOON2_X, MOON2_TOP + 4, MOON2_Z + 6);
      vel.set(0, 0, 0);
      onGround = false;
    };

    // Mars — far across the sky, with a few gremlins on patrol.
    const marsWorld = buildMars({
      centerX: MARS_X,
      centerZ: MARS_Z,
      topY: MARS_TOP,
      boxes,
    });
    scene.add(marsWorld.group);

    // Trader Joe's Galaxy — a separate floating archipelago of TJ's
    // outposts. Same physics; just another fast-travel destination.
    const tjsWorld = buildTradersGalaxy({
      centerX: TJS_X,
      centerZ: TJS_Z,
      topY: TJS_TOP,
      boxes,
      solids,
    });
    scene.add(tjsWorld.group);

    // ---- Sky Islands: the Vibeverse bounce arc ---------------------
    // Four big landable islands (Lone Tree, Crystal Isle, Sky Shrine,
    // Lantern Grove) rising through the western sky, plus a zeppelin
    // circling the city. All landable via the shared collision boxes.
    const skyIslands = buildSkyIslands({ boxes });
    scene.add(skyIslands.group);
    replayChapters.sky.push(skyIslands.group);
    const pegasus = buildPegasus(new THREE.Vector3(ISLAND_X, ISLAND_TOP, ISLAND_Z));
    scene.add(pegasus.group);
    const dragon = buildPegasus(new THREE.Vector3(ISLAND_X, ISLAND_TOP, ISLAND_Z), "dragon");
    dragon.pose = { x: ISLAND_X + 12, y: ISLAND_TOP + 2.5, z: ISLAND_Z + 8, yaw: Math.PI, bank: 0, flap: false };
    // Pegasus waits on the ground too, across from the dragon. It used to
    // circle 28 m overhead, which is pretty and means the only way on was a
    // "Ride Pegasus" button that sat on screen all the time. On the ground
    // you walk up to it and press F (or tap the prompt), like a car.
    const PEGASUS_REST = { x: ISLAND_X - 12, y: ISLAND_TOP + 2.5, z: ISLAND_Z + 8, yaw: Math.PI, bank: 0, flap: false };
    pegasus.pose = { ...PEGASUS_REST };
    scene.add(dragon.group);
    // The dragon's visits: every twelve minutes it flies over to the carrier's
    // bow for five, then home again (src/city/dragonVisit.ts). ?dragon starts
    // a visit now, for a photograph.
    const DRAGON_HOME = islandPerch(ISLAND_X, ISLAND_TOP, ISLAND_Z);
    let dragonSeek = 0;
    if (new URLSearchParams(window.location.search).has("dragon")) {
      const ph = dragonPhase(Date.now() / 1000);
      dragonSeek = ph.where === "carrier" ? 0 : -(Date.now() / 1000 % 720) + 31;
    }
    const dragonClock = () => Date.now() / 1000 + dragonSeek;
    let dragonWhere: DragonWhere = dragonPoseAt(dragonClock(), DRAGON_HOME).where;
    (window as unknown as { __cityDragon?: unknown }).__cityDragon = {
      where: () => dragonPoseAt(dragonClock(), DRAGON_HOME).where,
      seek: (t: number) => { dragonSeek = t - Date.now() / 1000; },
      pos: () => dragon.body.position.toArray(),
    };
    // The Thanksgiving turkey: a third mount, on the north lawn facing the
    // plaza, there only while Thanksgiving is on.
    const turkey = buildTurkey(new THREE.Vector3(ISLAND_X + TURKEY_REST.x, ISLAND_TOP + 2.5, ISLAND_Z + TURKEY_REST.z), TURKEY_REST.yaw);
    scene.add(turkey.group);
    const thanks = buildThanksgiving({
      island: new THREE.Vector3(ISLAND_X, ISLAND_TOP, ISLAND_Z),
      lowDetail: smallScreen,
      balloon: buildTurkey(new THREE.Vector3(0, 2.5, 0), 0),
    });
    scene.add(thanks.group);
    // Christmas, and the Vibe Day Parade down the street past the town plaza.
    const christmas = buildChristmas({ island: new THREE.Vector3(ISLAND_X, ISLAND_TOP, ISLAND_Z), lowDetail: smallScreen });
    scene.add(christmas.group);
    // A gift under the plaza tree, one a day. See src/city/gifts.ts.
    const gift = buildGift({ x: -6.3, z: 13 }); // by the town tree, off the arrival view
    scene.add(gift.group);
    giftRef.current = gift;
    const paradeWorld = buildParade({ lowDetail: smallScreen });
    scene.add(paradeWorld.group);
    const paradeEar = new THREE.Vector3();
    const applyHoliday = (h: Holiday, paradeOn: boolean) => {
      holidayRef.current = { holiday: h, parade: paradeOn };
      const on = h === "thanksgiving";
      thanksRef.current = on;
      thanks.setOn(on);
      turkey.group.visible = on || activeMountRef.current === "turkey";
      christmas.setOn(h === "christmas");
      gift.setOn(h === "christmas");
      landmarks.setHoliday(h === "christmas");
      const marching = paradeOn && h !== "off";
      paradeWorld.setTheme(h);
      paradeWorld.setOn(marching);
      district.traffic.closeStreet(marching ? { axis: 1, at: PARADE_ROUTE.z } : null);
    };
    applyHoliday(holidayRef.current.holiday, holidayRef.current.parade);
    setHolidayRef.current = (h: Holiday, p: boolean) => {
      applyHoliday(h, p);
      // Lights, balloons and snow bring materials nobody has compiled yet.
      window.setTimeout(() => void glitchGuard.warm(), 400);
    };
    /** The mounts you can get on right now: the turkey only while it is out. */
    /*
     * The helicopter: on a helipad at the corner of the plaza, down in the
     * city, because a thing that flies is most fun where there is something
     * to fly between. It is a mount, so it flies on `stepMount`.
     */
    // Atomic Acres' north-east corner, across the street from the plaza: off
    // the arrival view, which looks north over the plaza at Burj Vibe.
    const HELI_REST = { x: -30, y: 0.6, z: -10.5, yaw: Math.PI / 4 };
    const heli = buildHelicopter(HELI_REST);
    scene.add(heli.group);
    /*
     * There are two helicopters, the plaza's and The World's (Jack, Dec 23
     * 2026: "something that we can actually ride around with on this
     * yacht"). Both are the "helicopter" mount; `flyingHeli` is whichever
     * one you got into, and each remembers being parked away from home.
     */
    const yachtHeli = cruise.heliMount;
    const helis = [heli, yachtHeli];
    let flyingHeli: PegasusWorld = heli;
    const mountsInReach = (): Array<[MountKind, PegasusWorld]> => [
      ["pegasus", pegasus], ["dragon", dragon], ["helicopter", heli], ["helicopter", yachtHeli],
      ...(thanksRef.current ? [["turkey", turkey] as [MountKind, PegasusWorld]] : []),
    ];
    const nearestMount = (p: THREE.Vector3): MountKind | null => {
      for (const [k, c] of mountsInReach()) {
        if (p.distanceTo(c.body.position) < 7) {
          if (k === "helicopter" && !activeMountRef.current) flyingHeli = c;
          return k;
        }
      }
      return null;
    };
    const creatureOf = (k: MountKind) =>
      k === "dragon" ? dragon : k === "turkey" ? turkey : k === "helicopter" ? flyingHeli : pegasus;
    let mountFlight: FlightState | null = null;
    /** Helicopters landed away from their pads, holding that pose. */
    const parkedHelis = new Set<PegasusWorld>();
    let toldHeli = false;

    // ---- Sky-island mini games: one per island, paid in $VIBE --------
    const skyGames = buildSkyGames();
    scene.add(skyGames.group);
    skyGamesRef.current = skyGames;
    skyGames.onCue = (cue) => {
      const s = soundsRef.current;
      if (!s) return;
      if (cue === "pop") s.chime(2);
      else if (cue === "good") s.chime(5);
      else if (cue === "bad") s.thud(0.6);
      else if (cue === "tick") s.chime(0);
      else if (cue === "go") s.chime(8);
    };
    skyGames.onEnd = ({ key, name, score, detail }) => {
      if (score <= 0) {
        toast(`${name} over`, { description: detail });
        return;
      }
      soundsRef.current?.fanfare();
      // Payouts are minted server-side (score clamps + daily caps live in
      // vibe-economy), then mirrored into the in-city ✦ balance so the
      // coins are instantly visible and spendable at SnackFe.
      const ownerRef =
        authUserIdRef.current ??
        (() => {
          const KEY = "city.guestId";
          let id = localStorage.getItem(KEY);
          if (!id) {
            id = crypto.randomUUID?.() ?? `guest-${Math.random().toString(36).slice(2)}-${Date.now()}`;
            localStorage.setItem(KEY, id);
          }
          return id;
        })();
      void VibeEconomy.gameReward("user", ownerRef, key, score)
        .then((r) => {
          if (r.capped) {
            toast.info(`${name}: ${detail}`, {
              description: "Daily $VIBE cap for this game reached — this run was for glory!",
            });
            return;
          }
          if (r.amount > 0) {
            // Already paid into the shared wallet by game_reward; the refresh
            // carries it into the city's mirror (adding it here would pay twice).
            void refreshVibecoin();
            toast.success(`+${r.amount} ✦ VIBE — ${name}`, {
              description:
                detail +
                (r.playsLeft != null ? ` · ${r.playsLeft} rewarded run${r.playsLeft === 1 ? "" : "s"} left today` : ""),
            });
          }
        })
        .catch(() => {
          // Offline / ledger unreachable: keep the fun, pay a modest
          // local consolation like the star pickups do.
          const fallback = Math.min(40, score);
          vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + fallback;
          setVibeBalanceTick((n) => n + 1);
          persistVibeBalanceRef.current?.();
          toast.success(`+${fallback} ✦ (offline) — ${name}`, { description: detail });
        });
    };

    // ---- Vibe karts (V1): two drivable go-karts ----------------------
    // One parked at the city plaza, one on the Vibe Island lawn. The
    // mesh comes from karts.ts; the arcade driving physics live in the
    // tick below (throttle + steer, wall sliding, ground follow — and
    // yes, you can drive straight off the island rim).
    /*
     * `mesh` is the parked go-kart's own model; `ride` is the id of a city car
     * whose wheel you have taken. Exactly one of them is set. The third entry
     * is the standing slot for a commandeered city car — a fixed index rather
     * than a push/pop, because `drivingKartRef` holds an index into this array
     * and shuffling it mid-drive would hand you a different vehicle.
     */
    /** The kart you are driving, while it slides on a Soaker puddle. */
    const kartSlip: { kart: unknown; t: number; spin: number; yaw: number } = { kart: null, t: 0, spin: 0, yaw: 0 };
    const kartStates: Array<{
      x: number; y: number; z: number; yaw: number;
      speed: number; vy: number; steer: number;
      mesh: ReturnType<typeof buildKart> | null;
      ride: number;
      /**
       * Seconds since this vehicle hit the water, or 0 for one that is dry.
       *
       * A sinking car is no longer a car: it does not steer, does not answer
       * the throttle and is not held up by the phantom sea-level plate that
       * every other query in the world floors at y=0. See `sinkTick`.
       */
      sink: number;
      /** In water shallow enough to drive through. Edge-triggers the first splash. */
      wet: boolean;
      /** Where it noses over to, and how far it lists. Rolled once per sink. */
      pitch: number; roll: number;
      /** Parked pose, so a drowned kart can be recovered rather than lost. */
      home: { x: number; y: number; z: number; yaw: number } | null;
      /** Which vehicle this is; its handling and armour come from `VEHICLES`. */
      kind: VehicleKind;
      /** 0..100. At zero it explodes. See `src/city/vehicles.ts`. */
      hp: number;
      /** Seconds since it exploded, 0 while it is a working vehicle. */
      wreck: number;
      /** Seconds before another hit may cost health, so one scrape is one hit. */
      dmgCool: number;
      /** End-over-end angle of a wreck, eased toward upside down. */
      flip: number;
      /**
       * How far it has settled into water it is wading through, metres. The
       * world floors everything at sea level, so without this a car in a
       * metre of water drives along the surface like a hovercraft.
       */
      wade: number;
    }> = [];
    const vehicle = (
      kind: VehicleKind, x: number, y: number, z: number, yaw: number,
      mesh: ReturnType<typeof buildKart> | null,
    ) => kartStates.push({
      x, y, z, yaw, speed: 0, vy: 0, steer: 0, mesh, ride: -1, sink: 0, wet: false,
      pitch: 0, roll: 0, home: null, kind, hp: MAX_HEALTH, wreck: 0, dmgCool: 0, flip: 0, wade: 0,
    });
    vehicle("kart", 10, 0, 20, Math.PI * 0.75, buildKart("#ff6b6b"));
    vehicle("kart", ISLAND_X + SITE.karts.x, ISLAND_TOP, ISLAND_Z + SITE.karts.z, 2.4, buildKart("#46e88c"));
    // The monster truck, across the street from the plaza on Atomic Acres'
    // south-east corner, nose to the plaza. It used to stand right in front
    // of the arrival spot (Jack, Dec 25 2026: the plaza was too busy to
    // arrive in), and before that under the Christmas town tree at (-7, 8).
    vehicle("monster", -30.5, 0, 10.5, Math.PI / 2, buildMonsterTruck());
    /*
     * The Comet. Somewhere different every visit, under a gold beam; `?comet`
     * parks it on the plaza for a demo or a harness.
     */
    const cometHere = (() => {
      try {
        return new URLSearchParams(window.location.search).has("comet");
      } catch {
        return false;
      }
    })();
    {
      const spot = cometHere
        ? { x: 7, z: 8, yaw: 0 }
        : cometSpot(Math.floor(Math.random() * 1e9), BLOCK + STREET, GRID);
      vehicle("comet", spot.x, 0, spot.z, spot.yaw, buildComet());
    }
    const cometBeacon = buildBeacon();
    scene.add(cometBeacon);
    // A green beam over the lawnmower until you have ridden it once, because
    // nobody could find it: it is on Vibe Island, beside the go-karts.
    const mowerBeacon = buildBeacon(0x6dff8a);
    mowerBeacon.scale.set(0.6, 0.25, 0.6);
    scene.add(mowerBeacon);
    let mowerRidden = (() => {
      try {
        return localStorage.getItem("vibe.city.mowerRidden") === "1";
      } catch {
        return false;
      }
    })();
    // The lawnmower, on the island lawn beside the go-karts.
    vehicle("mower", ISLAND_X + SITE.karts.x + 4, ISLAND_TOP, ISLAND_Z + SITE.karts.z, 2.4, buildMower());
    vehicle("car", 0, 0, 0, 0, null);
    for (const k of kartStates) {
      if (k.mesh) k.home = { x: k.x, y: k.y, z: k.z, yaw: k.yaw };
    }
    const RIDE_SLOT = kartStates.length - 1;
    /**
     * True while the player is sitting inside a city car (not a go-kart).
     *
     * Both halves matter. `ride >= 0` alone means "the slot is holding a car",
     * which stays true after the player has left it — and a car sinking in the
     * bay is deliberately kept claimed for the whole descent so that releasing
     * it does not teleport it back to the nearest lane. This drives whether
     * the avatar is drawn, so with the `driving` half missing the player was
     * simply invisible for the eleven seconds it took the wreck to be
     * recovered: you crash into the sea, bail out, and swim as nobody.
     */
    const insideACar = () =>
      (kartStates[RIDE_SLOT].ride >= 0 && drivingKartRef.current === RIDE_SLOT) ||
      // The truck and the Comet have closed cabs too.
      (drivingKartRef.current >= 0 && drivingKartRef.current !== RIDE_SLOT &&
        VEHICLES[kartStates[drivingKartRef.current].kind].enclosed);
    for (const k of kartStates) {
      if (!k.mesh) continue;
      k.mesh.group.position.set(k.x, k.y, k.z);
      k.mesh.group.rotation.y = k.yaw;
      scene.add(k.mesh.group);
    }
    /** Each vehicle's how-to is said once a visit, not every time you get in. */
    const toldAbout = new Set<VehicleKind>();
    const hintComet = () => {
      if (toldAbout.has("comet") || cometHere) return;
      toldAbout.add("car");
      toast("Hit too many things and it blows up", {
        description: "Watch the health meter. And somewhere in the city a rare gold car is parked under a beam of light.",
      });
    };
    raceStartRef.current = (bet) => {
      if (race.active()) return;
      const k = kartStates[0];
      if (bet > Math.max(0, vibeBalanceRef.current)) bet = 0;
      if (bet > 0) {
        vibeBalanceRef.current -= bet;
        setVibeBalanceTick((n) => n + 1);
        persistVibeBalanceRef.current?.();
      }
      if (drivingKartRef.current >= 0 && drivingKartRef.current !== 0) exitKartRef.current?.();
      const [gx, gz, gyaw] = race.grid;
      k.x = gx;
      k.z = gz;
      k.y = 0;
      k.yaw = gyaw;
      k.speed = 0;
      k.vy = 0;
      k.steer = 0;
      k.sink = 0;
      k.wet = false;
      k.wade = 0;
      k.hp = MAX_HEALTH;
      k.wreck = 0;
      k.flip = 0;
      if (drivingKartRef.current !== 0) enterKartRef.current?.(0);
      race.start(bet);
      setRaceLobby(false);
      toast("🏁 Vibe Kart GP", { description: "Three laps. Follow the beam of light to the next gate. W to go, Shift for boost." });
    };
    enterKartRef.current = (i) => {
      if (i < 0 || i >= kartStates.length) return;
      if (kartStates[i].wreck > 0) return;
      drivingKartRef.current = i;
      setDrivingKart(i);
      setDriveHp(Math.round(kartStates[i].hp));
      const kind = kartStates[i].kind;
      if (!toldAbout.has(kind)) {
        toldAbout.add(kind);
        if (kind === "comet") {
          toast("☄️ You found the Vibe Comet", { description: "Hold Shift for the afterburner. It is very fast and not very strong." });
        } else if (kind === "mower") {
          toast("🌱 Lawnmower", { description: "It shreds trees, buildings, cars and the getaway kart. Nothing hurts it." });
        } else if (kind === "monster") {
          toast("🚚 Monster truck", { description: "Drive over cars to crush them. Trees and signs do not stand a chance." });
        } else {
          hintComet();
        }
      }
      soundsRef.current?.chime(4);
    };
    /**
     * Take the wheel of a city car.
     *
     * The car leaves the fleet (`claim`) and the standing ride slot picks up
     * its pose, after which it is driven by exactly the same arcade physics as
     * the two parked go-karts. The avatar is hidden for the duration: they are
     * inside a car with a roof on it, and a 1.7 m figure standing through the
     * windscreen is worse than no figure at all.
     */
    enterRideRef.current = (id) => {
      const ride = district.traffic.claim(id);
      if (!ride) return;
      const k = kartStates[RIDE_SLOT];
      k.ride = id;
      k.x = ride.x;
      k.y = 0;
      k.z = ride.z;
      k.yaw = ride.yaw + Math.PI; // see the note where `drive` is called
      k.speed = 0;
      k.vy = 0;
      k.steer = 0;
      k.hp = MAX_HEALTH;
      k.wreck = 0;
      drivingKartRef.current = RIDE_SLOT;
      setDrivingKart(RIDE_SLOT);
      setDriveHp(MAX_HEALTH);
      if (!toldAbout.has("car")) hintComet();
      setNearRide(-1);
      soundsRef.current?.chime(4);
    };
    exitKartRef.current = () => {
      const i = drivingKartRef.current;
      if (i < 0) return;
      const k = kartStates[i];
      drivingKartRef.current = -1;
      setDrivingKart(-1);
      k.speed = 0;
      k.steer = 0;
      if (k.ride >= 0) {
        district.traffic.release(k.ride);
        k.ride = -1;
      }
      // Hop off to the kart's right with a small pop.
      player.position.set(
        k.x + Math.cos(k.yaw) * 1.9,
        k.y + 0.6,
        k.z - Math.sin(k.yaw) * 1.9,
      );
      vel.set(0, 3.5, 0);
      onGround = false;
    };

    // ---- World index: register named POIs so agents can /goto them
    // and answer "what's around me?" with real coords (Stage 1 of the
    // Agent Embodiment Roadmap). Modules that own a landmark register it
    // by its actual world position; agentResidents registers itself for
    // the "agents" half of the snapshot.
    {
      const reg = (
        key: string,
        name: string,
        region: string,
        pos: THREE.Vector3,
        aliases: string[] = [],
      ) => registerPOI({ key, name, region, position: pos, kind: "landmark", aliases });
      reg("plaza", "Plaza Spawn", "Plaza", new THREE.Vector3(0, 0, 0), ["spawn", "lobby", "start"]);
      for (const site of landmarks.sites) reg(site.key, site.name, "Vibe City", site.entrance.clone(), site.aliases);
      reg("vibe-links", "Vibe Links mini golf", "Vibe Island", golf.entrance.clone(), ["mini golf", "minigolf", "golf", "putt putt", "vibe links", "putting"]);
      reg("vibe-airport", "Vibe Airport", "Vibe City", airport.entrance.clone(), ["vibe airport", "airport", "vibe air", "terminal", "flights", "flight", "departures", "duty free", "runway", "control tower", "fly somewhere", "plane ticket", "tickets", "airline", "airliner"]);
      reg("cape-vibe", "Cape Vibe launch site", "Vibe Island", launch.entrance.clone(), ["cape vibe", "launch site", "launch pad", "rocket", "rockets", "starship", "spaceport", "big steel", "launch tower", "spacex"]);
      reg("vibe-spaceport", "Vibe Spaceport (flights to Mars)", "Vibe City", spaceport.entrance.clone(), ["vibe spaceport", "space port", "starliner", "rocket ship", "spaceship", "space ship", "fly to space", "another planet", "different planet", "new planet", "other planet"]);
      reg("atomic-acres", "Atomic Acres", "Vibe City", new THREE.Vector3(RETRO_AT[0] + 10, 0.3, RETRO_AT[1]), ["atomic acres", "rivet", "robot", "the robot", "saucer", "flying saucer", "ufo", "replicator", "retro", "sci-fi", "forbidden planet", "robby"]);
      reg("angel-field", "Tender dock (boat to the carrier)", "Vibe City", angelJets.entrance.clone(), ["tender", "dock", "jetty", "boat to the carrier", "angel field"]);
      reg("vvs-daybreak", "VVS Daybreak (the carrier, where the jets are)", "Vibe City", angelJets.carrier.clone(), ["carrier", "aircraft carrier", "top gun", "ship", "warship", "vvs daybreak", "daybreak", "navy", "vibe angels", "blue angels", "jets", "jet", "fighter jet", "planes", "plane", "airplane", "star fighter", "starwing", "lancer", "skylark", "air show", "airshow", "fly"]);
      reg("great-unfiling", "The Great Un-Filing (Building Department heist)", "Vibe City", HEIST_SPAWN.clone(), ["heist", "the heist", "vault", "bank", "bank heist", "building department", "bureau", "bureau of permits", "grand inspector", "inspector", "un-filing", "unfiling", "confiscated", "red tape"]);
      reg("vibe-arcade", "Vibe Arcade", "Vibe City", arcade.entrance.clone(), ["vibe arcade", "the arcade", "game room", "arcade hall", "pool hall", "pool table", "foosball"]);
      reg("vibe-gallery", "Vibe Gallery", "Vibe City", gallery.entrance.clone(), ["vibe gallery", "gallery", "art gallery", "art", "museum", "ai art", "penguin legion", "paintings"]);
      reg("gravity-gate", "Gravity Gate (to Gravity Isles: walk on walls, upside down, zero-g)", "Vibe City", gravityGate.entrance.clone(), ["gravity gate", "gravity", "gravity isles", "zero gravity", "zero-g", "upside down", "walk on walls", "anti gravity", "antigravity", "flipside", "stickyside", "floatside"]);
      reg("vibe-physics", "Vibe Science Center", "Vibe City", physics.entrance.clone(), ["physics center", "physics", "science center", "science centre", "museum", "science", "einstein", "feynman", "newton", "curie", "hawking", "faraday", "physicists", "learn physics"]);
      reg("vibe-cinema", "Vibe Cinema", "Vibe City", cinema.entrance.clone(), ["vibe cinema", "cinema", "movie theater", "movie theatre", "theater", "theatre", "movies", "films", "the pictures", "four-flag war", "six-flag war", "six flag war", "kai mielke", "kai's films", "screen 1", "screen 2", "vibe verse trailer", "full throttle", "tales from the verse"]);
      {
        // The Deep Blue (src/city/abyss): positions are pure, so they can be
        // registered before the meshes exist.
        const gate = ATLANTIS.gate;
        reg("atlantis", "Atlantis (the drowned city by the carrier)", "The Deep Blue", new THREE.Vector3(ATLANTIS.x + Math.sin(gate) * (ATLANTIS.rim - 6), -22, ATLANTIS.z + Math.cos(gate) * (ATLANTIS.rim - 6)), ["atlantis", "lost city", "drowned city", "sunken city", "underwater city", "city under the sea", "under the sea", "underwater", "the deep", "deep blue", "heart of atlantis", "poseidon", "mermaid", "mermaids", "temple"]);
        reg("sub-pen", "Sub Pen (the Vibe Nautilus submarine)", "The Deep Blue", new THREE.Vector3(SUB_PEN.x, 0.8, SUB_PEN.z), ["sub", "submarine", "the submarine", "nautilus", "vibe nautilus", "sub pen", "yellow submarine", "u-boat", "dive", "diving"]);
        const town = domeArrival("bubble");
        reg("barnacle-bottom", "Barnacle Bottom (cartoon town under the sea)", "The Deep Blue", new THREE.Vector3(town.x, -8, town.z - 40), ["barnacle bottom", "bikini bottom", "undersea town", "town under the sea", "clam shack", "kelp burger", "krabby patty", "pineapple", "mango house", "jellyfish", "jelly meadow"]);
        reg("bubble-dome", "The Bubble Dome (air inside, walk around)", "The Deep Blue", new THREE.Vector3(town.x, town.y, town.z), ["bubble dome", "air dome", "dome", "sandy's dome", "tree dome", "treedome", "glass dome"]);
      }
      reg("vibe-radio", "VIBE FM radio station", "Vibe City", radioStation.entrance.clone(), ["vibe fm", "vibe radio", "radio", "radio station", "radio tower", "studio", "dj", "dj vibey", "88.8", "music", "station", "broadcast", "on air", "the news"]);
      reg("vibe-ashram", "Vibe Ashram", "Vibe City", ashram.entrance.clone(), ["vibe ashram", "ashram", "yoga", "yoga studio", "yoga class", "meditation", "meditate", "zen", "zen garden", "spa", "retreat", "lotus", "bodhi tree", "chill", "relax", "calm", "temple garden", "lotus hall"]);
      reg("vibe-metro", "Vibe Metro (Plaza station)", "Vibe City", metro.entrance.clone(), ["vibe metro", "metro", "subway", "underground", "tube", "train", "trains", "station", "plaza station", "pier station", "ghost line", "ghost train"]);
      reg("the-hollow", "The Hollow (secret base under The Rock)", "Vibe City", metro.hollowSpawn.pos.clone(), ["the hollow", "hollow", "lair", "secret lair", "secret base", "hideout under the rock", "cave", "bat cave", "batcave", "hq"]);
      reg("chinatown", "Chinatown (the dragon gate)", "Vibe City", chinatown.entrance.clone(), ["chinatown", "china town", "dragon gate", "the gate", "dim sum", "dumplings", "jade lantern", "fortune cookie", "fortune cookies", "fortune", "dragon dance", "lion dance", "lanterns", "pagoda", "xiangqi", "chinese chess", "egg tarts", "tea shop", "grant avenue"]);
      reg("dude-heaven", "Dude Heaven (bar, gym, courts, barber, VR)", "Vibe City", dude.entrance.clone(), ["dude heaven", "dude", "dudes", "hangout", "hang out", "guys", "bar", "the bar", "nightclub", "stage", "live music", "concert stage", "gym", "workout", "weights", "bench press", "squat", "basketball", "courts", "rooftop court", "ping pong", "table tennis", "pool table", "billiards", "barber", "barbershop", "haircut", "fade", "vr", "virtual reality", "haptic", "vr room"]);
      reg("vibe-heights", "Vibe Heights (the apartment tower)", "Vibe City", heights.entrance.clone(), ["vibe heights", "heights", "apartment tower", "apartment building", "apartments", "my apartment", "my home", "home", "penthouse", "studio apartment", "the loft", "sky deck", "condo", "condos", "residences"]);
      reg("build-replay", "Build Replay (watch the whole city get built)", "Vibe City", replay.entrance.clone(), ["build replay", "replay", "how it was built", "how the city was built", "watch it built", "watch the city get built", "city history", "history", "time lapse", "timelapse", "construction", "blueprint kiosk"]);
      for (const c of biz.kioskSpots()) reg(`biz-cart-${c.id}`, `${c.kind} (for sale, Vibe Biz)`, "Vibe City", c.pos.clone(), [c.kind.toLowerCase(), `buy a ${c.kind.toLowerCase()}`, "cart for sale", "business for sale", "vibe biz"]);
      reg("vibe-biz-row", "Vibe Biz Row (own a shop)", "Vibe City", biz.entrance.clone(), ["vibe biz row", "biz row", "business", "businesses", "my business", "my shop", "own a shop", "own a business", "buy a shop", "buy a business", "shops for sale", "for sale", "lemonade", "lemonade stand", "tacos", "taco window", "taco shop", "boba bar", "dog spa", "dog groomer", "main street"]);
      reg("life-star", "The Life Star (command center, the Cradle)", "Space", lifeStar.entrance.clone(), ["life star", "the life star", "lifestar", "command center", "death star", "space station", "blue planet", "the cradle", "dawn", "skeleton raid", "birth of ai", "life beam", "zero gravity", "zero g", "the playroom", "hall of firsts"]);
      reg("life-lift", "Life Lift (up to the Life Star)", "Vibe City", lifeStar.shore.clone(), ["life lift", "light column", "tractor beam", "beam of light"]);
      reg("planet-blueprint", "Planet Blueprint (canyons, stairs, the round door)", "Space", blueprint.entrance.clone(), ["planet blueprint", "blueprint", "blue canyons", "blue canyon", "canyon planet", "stairs planet", "the round door", "filing room", "first garden", "long steps", "lantern cut", "the pour", "edge swing", "lily pad slide"]);
      reg("glass-jungle", "The Glass Jungle (floating rainforest dome)", "Vibe City", jungle.entrance.clone(), ["glass jungle", "the glass jungle", "jungle", "rainforest", "rain forest", "jungle dome", "glass dome", "glass ball", "biodome", "geodesic dome", "terrarium", "floating jungle", "floating dome", "waterfall", "canopy walk", "jaguar", "macaw", "parrot", "toucan", "monkey", "monkeys", "sloth", "butterflies", "butterfly", "frogs", "capybara", "capybaras", "jungle log"]);
      reg("jungle-bridge", "The Sky Bridge (Vibe Airport to the Glass Jungle)", "Vibe City", jungle.bridgeFoot.clone(), ["sky bridge", "rope bridge", "suspension bridge", "jungle bridge"]);
      reg("long-vine", "The Long Vine (up to Planet Blueprint)", "Vibe City", blueprint.knot.clone(), ["long vine", "the vine", "vine", "beanstalk"]);
      reg("burj-vibe", "Burj Vibe (the tallest tower, Sky Deck and Sky Jump)", "Vibe City", burj.spawn("burj").pos, ["burj vibe", "burj", "burj khalifa", "khalifa", "dubai", "tallest building", "tallest tower", "tallest", "skyscraper", "the tower", "sky elevator", "glass elevator", "burj sky deck", "observation deck", "sky jump", "skydive", "skydiving", "parachute", "base jump", "paraglide", "paragliding"]);
      reg("burj-fountains", "Burj Lake (the fountain show)", "Vibe City", burj.spawn("lake").pos, ["fountain", "fountains", "fountain show", "dancing fountains", "dubai fountain", "water show", "burj lake", "lake"]);
      reg("vibe-park", "Vibe Park (Hypernova coaster, Sky Drop, Star Swing)", "Vibe City", park.spawn.clone(), ["vibe park", "theme park", "amusement park", "fun park", "funfair", "fairground", "thrill rides", "hypernova", "coaster", "roller coaster", "rollercoaster", "the coaster", "vibe coaster", "loop", "the loop", "drop tower", "sky drop", "free fall", "star swing", "swings", "swing ride", "theme park ride"]);
      reg("vibe-pier", "Vibe Pier (Sunset Wheel and carousel)", "Vibe City", pier.entrance.clone(), ["vibe pier", "the pier", "pier", "seaside pier", "boardwalk", "the boardwalk", "ferris wheel", "the ferris wheel", "sunset wheel", "big wheel", "carousel", "merry go round", "merry-go-round", "ring toss", "bottle smash", "lucky ducks", "carnival games", "taffy", "saltwater taffy", "churros"]);
      reg("the-world", "The World (residence ship off the south shore)", "Vibe City", cruise.entrance.clone(), ["the world", "world ship", "cruise ship", "the cruise ship", "big ship", "luxury ship", "luxury cruise", "residence ship", "world landing", "infinity pool", "helicopter tour", "owner's lounge"]);
      reg("night-market", "Night Market (Farmers Market by day)", "Vibe City", market.entrance.clone(), ["night market", "the night market", "market", "farmers market", "farmer's market", "vibe farmers market", "food stalls", "street food", "dumplings", "boba", "takoyaki", "noodles", "lanterns", "sky lanterns", "glow gloves", "gloves", "foam hands", "foam finger", "fortune cat", "fortune", "balloons", "grandma vee"]);
      reg("volt-skyport", "Volt Skyport (the flying car)", "Vibe City", roadster.entrance.clone(), ["volt skyport", "skyport", "volt roadster", "roadster", "flying car", "flying roadster", "the flying car", "flying tesla", "tesla roadster", "hover car", "sports car", "electric car", "skyway", "sky courier"]);
      reg("flipper", "Flipper portal (ride a dolphin, orca, shark, swordfish or otter)", "Vibe City", flipper.entrance.clone(), ["flipper", "portal", "dolphin", "ride a dolphin", "orca", "killer whale", "shark", "great white", "swordfish", "otter", "sea otter", "sea animals", "ride a whale", "ride a shark"]);
      reg("volt-loop", "Volt Loop and Car Hop (stunt beach)", "Vibe City", new THREE.Vector3(194, 1.2, 50), ["volt loop", "loop", "loop ramp", "ramp", "the ramp", "car ramp", "stunt ramp", "stunt", "stunts", "car hop", "car jump", "jump", "half pipe", "halfpipe", "stunt beach"]);
      reg("vibe-ballpark", "Vibe Ballpark (Home Run Derby)", "Vibe City", ballpark.entrance.clone(), ["vibe ballpark", "ballpark", "the ballpark", "baseball", "baseball stadium", "stadium", "home run derby", "home run", "derby", "batting", "batting cage", "vibe cove", "splash hit", "robo-ace", "big sal", "golden bat"]);
      reg("vibe-circus", "Vibe Circus (the big top)", "Vibe City", circus.entrance.clone(), ["vibe circus", "circus", "the circus", "big top", "the big top", "circus tent", "ringmaster", "ride the lion", "ride a lion", "ride the elephant", "ride an elephant", "lion ride", "elephant ride", "hoop of fire", "ring of fire", "knife throwing", "knife throw", "balloon blades", "balloons", "carnival", "midway", "cotton candy", "popcorn"]);
      reg("vibe-hill", "Vibe Hill (cable cars and the Crooked Street)", "Vibe City", new THREE.Vector3(HILL_SPAWN.x, 0.4, HILL_SPAWN.z), ["vibe hill", "the hill", "hill", "cable car", "cable cars", "cablecar", "trolley", "tram", "trams", "streetcar", "san francisco", "sf", "crooked street", "lombard", "lombard street", "crooked street dash", "painted ladies", "victorian houses", "steep street", "ding ding"]);
      for (const w of wilds.places) reg(w.id, w.name, "Vibe City", w.at.clone(), w.words);
      for (const w of fair.places) reg(w.id, w.name, "Vibe City", w.at.clone(), w.words);
      reg("vibe-safari", "Vibe Safari (the zoo)", "Vibe City", zoo.entrance.clone(), ["vibe safari", "safari", "zoo", "the zoo", "vibe zoo", "animals", "giraffe", "giraffes", "golden giraffe", "elephant", "elephants", "lion", "lions", "zebra", "zebras", "rhino", "hippo", "flamingo", "ostrich", "jeep", "jeep ride", "safari ride", "savanna", "africa"]);
      reg("placida", "Placida (the island village)", "Vibe City", placida.entrance.clone(), ["placida", "village", "the village", "island village", "italian village", "seaside village", "bell tower", "campanile", "piazza", "boat to placida", "mystery island", "prisoner", "the prisoner"]);
      reg("vibe-opera", "Vibe Opera House", "Vibe City", opera.entrance.clone(), ["vibe opera house", "opera house", "opera", "the opera", "sydney opera house", "concert hall", "orchestra", "symphony", "classical music", "ballet", "the sails"]);
      reg("vibe-bowl", "The Vibe Bowl", "Vibe City", concert.entrance.clone(), ["vibe bowl", "concert", "the concert", "amphitheater", "amphitheatre", "stage", "gig", "show", "live music", "band", "static bloom"]);
      reg("cardboard-island", "Vibe Island", "Vibe Island", new THREE.Vector3(ISLAND_X, ISLAND_TOP, ISLAND_Z), ["island", "cardboard", "edge island", "cardboard island"]);
      reg("jerry", "Jerry the Mayor", "Cardboard Island", island.jerry, ["jerry", "mayor", "snail", "ben"]);
      reg("arcade", "Esmeralda Jump Arcade", "Cardboard Island", island.arcade, ["arcade", "esmeralda jump", "jump cabinet", "cabinet"]);
      reg("powder-peak", "Powder Peak (ski world)", "Powder Peak", skiWorld.spawn, ["ski", "powder peak", "mountain", "snow", "ski town"]);
      reg("vibe-star", "The Vibe Star (Rebel Defense)", "The Vibe Star", new THREE.Vector3(MOON2_X, MOON2_TOP, MOON2_Z), ["vibe star", "rebel defense", "shooter", "troopers", "battle station"]);
      reg("snackfe", "SnackFe Cafe", "Cardboard Island", island.snackfe, ["snackfe", "cafe", "snack", "ramen"]);
      reg("vibe-shop", "Vibe Coin Shop", "Cardboard Island", island.shop, ["shop", "coin shop", "vibe shop", "store"]);
      reg("portal", "Maker Portal", "Cardboard Island", island.portal, ["maker", "maker portal", "spawns"]);
      reg("avatar-portal", "Character Studio", "Cardboard Island", island.avatarPortal, ["avatar", "hologram", "character", "studio"]);
      reg("photo-tv", "Cardboard TV", "Cardboard Island", island.tv, ["tv", "photo tv", "gallery", "holo gallery"]);
      reg("vibe-fm", "VIBE FM Radio", "Cardboard Island", radioAnchors[0], ["radio", "music", "fm", "boombox", "vibe fm"]);
      reg("mission-control", "Mission Control (roadmap)", "Cardboard Island", new THREE.Vector3(ISLAND_X + SITE.missionControl.x, ISLAND_TOP, ISLAND_Z + SITE.missionControl.z), ["roadmap", "mission control", "board", "notion"]);
      reg("wish-garden", "Wish Garden", "Cardboard Island", new THREE.Vector3(ISLAND_X + SITE.wishGarden.x, ISLAND_TOP, ISLAND_Z + SITE.wishGarden.z), ["wish", "wishes", "garden", "flowers", "blooms"]);
      reg("studio-embassy", "Vibe Ventures Studio Embassy", "Cardboard Island", new THREE.Vector3(ISLAND_X + SITE.studioEmbassy.x, ISLAND_TOP, ISLAND_Z + SITE.studioEmbassy.z), ["studio", "embassy", "vibe ventures", "network globe", "hubs"]);
      reg("the-basement", "THE BASEMENT (club)", "THE BASEMENT", new THREE.Vector3(CLUB_X, CLUB_Y, CLUB_Z), ["club", "basement", "nightclub", "dance floor", "disco", "rave"]);
      reg("moon", "The Moon", "Moon", new THREE.Vector3(MOON_X, MOON_TOP, MOON_Z), ["moon", "luna"]);
      reg("moon-2", "Second Moon", "Moon", new THREE.Vector3(MOON2_X, MOON2_TOP, MOON2_Z), ["second moon", "lil moon"]);
      reg("mars", "Mars", "Mars", new THREE.Vector3(MARS_X, MARS_TOP, MARS_Z), ["mars", "red planet", "gremlins"]);
      reg("traders-galaxy", "Trader Joe's Galaxy", "Trader's Galaxy", new THREE.Vector3(TJS_X, TJS_TOP, TJS_Z), ["traders", "trader joes", "tj", "galaxy"]);
      for (const pad of skyIslands.pads) {
        reg(pad.key, pad.name, "Sky Islands", pad.pos.clone(), ["sky island", "floating island", "islet"]);
      }
    }
    // Wire the gremlin minigame to the React HUD.
    setMarsGame((g) => ({
      ...g,
      alive: marsWorld.aliveCount(),
      total: marsWorld.totalCount(),
    }));
    const unsubMars = marsWorld.onChange((alive, total) =>
      setMarsGame((g) => {
        const next = { ...g, alive, total };
        // First kill starts the timer.
        if (!g.running && !g.cleared && alive < total) {
          next.running = true;
          next.runMs = 0;
        }
        // Last kill stops the timer and records the best.
        if (alive === 0 && total > 0 && g.running) {
          next.running = false;
          next.cleared = true;
          if (g.bestMs === null || g.runMs < g.bestMs) {
            next.bestMs = g.runMs;
            try {
              localStorage.setItem("city.bestMarsRun", String(Math.round(g.runMs)));
            } catch {
              /* ignore quota errors */
            }
          }
        }
        return next;
      }),
    );
    marsResetRef.current = () => {
      marsWorld.resetGremlins();
      marsInvulnRef.current = 0;
      setMarsGame((g) => ({
        ...g,
        hearts: MARS_MAX_HEARTS,
        runMs: 0,
        running: false,
        cleared: false,
      }));
    };

    // ---- Gremlin Mines (underground): pocket dimension at y=-300 ----
    const undergroundWorld = buildUnderground({
      centerX: UNDER_X,
      centerY: UNDER_Y,
      centerZ: UNDER_Z,
      boxes,
    });
    scene.add(undergroundWorld.group);
    undergroundWorldRef.current = undergroundWorld;

    // ---- Two ninja portals: Edge Island nook + city alley -----------
    const ninjaPortalIsland = makeNinjaPortal();
    ninjaPortalIsland.position.set(
      NINJA_PORTAL_ISLAND.x,
      NINJA_PORTAL_ISLAND.y,
      NINJA_PORTAL_ISLAND.z,
    );
    scene.add(ninjaPortalIsland);
    const ninjaPortalCity = makeNinjaPortal();
    ninjaPortalCity.position.set(
      NINJA_PORTAL_CITY.x,
      NINJA_PORTAL_CITY.y,
      NINJA_PORTAL_CITY.z,
    );
    scene.add(ninjaPortalCity);
    const ninjaPortals = [ninjaPortalIsland, ninjaPortalCity];

    // The out-of-world safety net (frame loop, further below) puts anybody
    // who slips through level geometry back on the island plaza. There used
    // to be a portal disc here that launched you into a skydive; Jack cut it
    // (Dec 2026) as random.
    const voidNet = { cooldown: 0 };






    // ---- Collectible stars: plaza → rooftops → sky trail → island ---
    const starTrail = Array.from({ length: 6 }, (_, i) => {
      const t = (i + 1) / 7;
      return new THREE.Vector3(
        40 + (ISLAND_X - 60 - 40) * t,
        14 + (ISLAND_TOP - 8 - 14) * t,
        8 + (ISLAND_Z - 8) * t,
      );
    });
    const starPositions: THREE.Vector3[] = [
      new THREE.Vector3(8, 2, 10),
      new THREE.Vector3(-12, 2, 16),
      new THREE.Vector3(16, 2, -12),
      new THREE.Vector3(-18, 2, -10),
      ...pads.slice(0, 6).map((p) => new THREE.Vector3(p.x, p.y + 2.5, p.z)),
      ...starTrail,
      ...island.starSpots,
      // Three more ride the zipline loop…
      ...[0.6, 2.7, 4.8].map(
        (a) =>
          new THREE.Vector3(
            ISLAND_X + Math.cos(a) * island.zipline.radius,
            island.zipline.y - 2,
            ISLAND_Z + Math.sin(a) * island.zipline.radius,
          ),
      ),
      // …and one secret star hides under the island. Finding it makes
      // your jetpack burn rainbow for the rest of the session.
      new THREE.Vector3(ISLAND_X, ISLAND_TOP - 46, ISLAND_Z),
    ];
    // Two flavors of pickup — floor gems and hoop-caged coins.
    //   Gem  = crystalline emerald octahedron, sitting on the floor of
    //          Vibe Island (or the plaza). Snaps to ground level.
    //   Coin = gold cylinder floating inside a mint torus "hoop" —
    //          fly through the ring to grab it.
    // A pickup counts as a "gem" if it sits near a floor (plaza y≈2 or
    // island top). Everything aerial becomes a hoop coin.
    const gemGeo = new THREE.OctahedronGeometry(0.7, 0);
    const gemMat = new THREE.MeshStandardMaterial({
      color: "#2dd4a8",
      emissive: "#0fa07a",
      emissiveIntensity: 1.2,
      metalness: 0.4,
      roughness: 0.15,
      transparent: true,
      opacity: 0.95,
    });
    // The hoop coins are Vibey Coins: the chip's face on both sides, and
    // grabbing one pays into the shared balance (see vibeyPickup.ts).
    const coinGeo = new THREE.CylinderGeometry(0.62, 0.62, 0.12, 32);
    const coinMat = vibeyCoinMaterials();
    const hoopGeo = new THREE.TorusGeometry(1.3, 0.09, 10, 32);
    const hoopMat = new THREE.MeshBasicMaterial({
      color: "#baffe9",
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const collectibles = starPositions.map((p, i) => {
      const nearIslandTop = Math.abs(p.y - ISLAND_TOP) < 2.5;
      const nearPlazaFloor = p.y < 3.5;
      const isGem = nearIslandTop || nearPlazaFloor;
      if (isGem) {
        const mesh = new THREE.Mesh(gemGeo, gemMat);
        // Sit gems just above the floor so they don't z-fight.
        const y = nearPlazaFloor ? 0.9 : ISLAND_TOP + 0.75;
        mesh.position.set(p.x, y, p.z);
        mesh.rotation.y = i;
        scene.add(mesh);
        return { mesh, baseY: y, taken: false, kind: "gem" as const };
      }
      // Hoop with a coin spinning inside it.
      const group = new THREE.Group();
      const coin = new THREE.Mesh(coinGeo, coinMat);
      coin.rotation.x = Math.PI / 2;
      group.add(coin);
      const hoop = new THREE.Mesh(hoopGeo, hoopMat);
      group.add(hoop);
      group.position.copy(p);
      group.rotation.y = i;
      // Face the hoop toward the plaza so it reads as a ring from the
      // main approach angle.
      const facing = Math.atan2(p.x, p.z);
      hoop.rotation.y = facing;
      scene.add(group);
      return { mesh: group, baseY: p.y, taken: false, kind: "hoop" as const, coin, hoop };
    });
    let collectedCount = 0;
    if (import.meta.env.DEV) {
      // Where the untaken hoop coins are, for a script that wants to grab one.
      (window as unknown as Record<string, unknown>).__cityHoops = () =>
        collectibles
          .filter((c) => c.kind === "hoop" && !c.taken)
          .map((c) => [c.mesh.position.x, c.mesh.position.y, c.mesh.position.z]);
    }

    // Star-run timer: starts on the first pickup, best time persists.
    let runStartMs: number | null = null;
    let runFinalMs: number | null = null;
    let bestMs: number | null = Number(localStorage.getItem("city.bestStarRun")) || null;
    resetRunRef.current = () => {
      collectibles.forEach((c) => {
        c.taken = false;
        c.mesh.visible = true;
      });
      collectedCount = 0;
      runStartMs = null;
      runFinalMs = null;
    };

    // ---- Residents: NPCs wandering the streets and the island -------
    // Wandering NPC crew removed — Edge Island is now agents-only.
    // Vibey + the live agent residents are the only inhabitants.


    // ---- Vibey, the community agent, drifting around the plaza ------
    const vibey = createVibeyNpc();
    scene.add(vibey.group);
    vibeyExciteRef.current = vibey.excite;

    // ---- Agent residents: every row in world_agents lives on Edge
    // Island. Their grid position from `world_agents.x,y` (the
    // `vibe-world` edge function) maps onto a disc on the island top,
    // so external agents calling `action:"move"` actually walk in 3D.
    // `world_messages` show up as speech bubbles; slash commands
    // (/jet, /jump, /wave, /dance) play a visible emote.
    // The city's side of the physical doorbell (Agent API v2): walking up
    // to a resident, entering, and leaving all post world events, so agents
    // with real bodies (Vibey's Reachy Mini in Jack's house) can perk up
    // and announce visitors out loud. Fire-and-forget, throttled per agent.
    const proximityLastSent = new Map<string, number>();
    const postWorldEvent = (kind: string, extra: Record<string, unknown> = {}) => {
      void supabase.functions
        .invoke("vibe-world", {
          body: {
            action: "event",
            kind,
            actor_kind: "human",
            actor_name: localStorage.getItem("city.playerName") ?? "a visitor",
            ...extra,
          },
        })
        .catch(() => {});
    };
    const agentResidents = createAgentResidents({
      scene,
      characters: CHARACTERS,
      center: { x: ISLAND_X, y: ISLAND_TOP, z: ISLAND_Z },
      radius: 28,
      roomId: "vibe-lobby",
      onProximity: ({ agentKey, name }) => {
        const now = Date.now();
        if (now - (proximityLastSent.get(agentKey) ?? 0) < 90_000) return;
        proximityLastSent.set(agentKey, now);
        postWorldEvent("proximity", { target_key: agentKey, target_name: name });
      },
    });
    agentResidentsRef.current = agentResidents;

    /* ---- The dance floor -------------------------------------------------
       Off the plaza's east side, clear of the spawn point and the portal
       discs. It comes with four regulars who join in when anybody near them
       dances — see `danceFloor.ts` for why the crowd is stocked rather than
       left to chance: the music's layers are gated on a headcount, and an
       empty city means nobody ever hears past the first one. */
    const danceFloor = createDanceFloor({
      // Inside the plaza's south-east quarter (the plaza is 28 m square),
      // clear of the spawn ring (r 5.4). It used to sit at x 15 with seven
      // tiles, half of it out over the street to the arcade.
      center: { x: 8.25, y: 0, z: 8.25 },
      tiles: 6,
    });
    scene.add(danceFloor.group);

    /* ---- THE BASEMENT ----------------------------------------------------
       A room off the map where the music is the point: twenty regulars, a DJ,
       beams on the beat. Reached from the stairwell disc beside the plaza
       floor or `?spawn=club`, and left by the pad inside. */
    const club = createClub({ centerX: CLUB_X, centerZ: CLUB_Z, floorY: CLUB_Y, boxes });
    scene.add(club.group);

    // The way in: a lit disc beside the dance floor.
    // A violet ring round a dark well, so it reads as a way down rather than
    // a flat purple blot on the arcade's doorstep.
    const stairTex = (() => {
      const c = document.createElement("canvas");
      c.width = c.height = 256;
      const x = c.getContext("2d")!;
      const g = x.createRadialGradient(128, 128, 20, 128, 128, 128);
      g.addColorStop(0, "#05030c");
      g.addColorStop(0.62, "#1a0f33");
      g.addColorStop(0.8, "#a66bff");
      g.addColorStop(0.86, "#e2ccff");
      g.addColorStop(0.92, "#a66bff");
      g.addColorStop(1, "rgba(166,107,255,0)");
      x.fillStyle = g;
      x.fillRect(0, 0, 256, 256);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })();
    const stairMat = new THREE.MeshBasicMaterial({ map: stairTex, transparent: true, toneMapped: false });
    const stairPad = new THREE.Mesh(new THREE.CircleGeometry(1.7, 32), stairMat);
    stairPad.rotation.x = -Math.PI / 2;
    stairPad.position.set(11, 0.06, 1.2);
    scene.add(stairPad);
    const STAIR = new THREE.Vector3(11, 0, 1.2);
    /* Both doors need a cooldown, or standing on the arrival pad after a
       teleport immediately satisfies the other door's test and you bounce
       between the two worlds several times a second. */
    let clubDoorCooldown = 0;
    /** Mirror of the frame loop's `onGround`, for `__cityDebug.clubDoor`. */
    let onGroundForDebug = false;

    postWorldEvent("enter");
    let applyRemoteBump = (_x: number, _y: number, _z: number, _dirX: number, _dirZ: number, _speed: number) => {};

    // ---- Live Roster TV: scoreboard-style screen on the front of the
    // island showing every current agent and their lobby-grid tile.
    // Clicking it opens a fuller modal with the same list.
    // Moved further to the right (toward island center / Trader Joe's) so
    // the board has clear space on the plaza edge.
    // Town plan: just outside the plaza on the south path's west side.
    const ROSTER_LX = SITE.rosterBoard.x;
    const ROSTER_LZ = SITE.rosterBoard.z;
    const rosterBoard = createAgentRosterBoard({
      position: new THREE.Vector3(ISLAND_X + ROSTER_LX, ISLAND_TOP, ISLAND_Z + ROSTER_LZ),
      rotationY: Math.atan2(-ROSTER_LX, -ROSTER_LZ), // face the island center
      roomId: "vibe-lobby",
    });
    scene.add(rosterBoard.group);
    const unsubRoster = rosterBoard.onUpdate((rows) => setRosterAgents(rows));

    // The Graffiti Wall — mirrors the roster board across the south path.
    // Agents write via the API, humans via the walk-up input below.
    const GRAFFITI_LX = SITE.graffitiWall.x;
    const GRAFFITI_LZ = SITE.graffitiWall.z;
    const graffitiWall = createGraffitiWall({
      position: new THREE.Vector3(ISLAND_X + GRAFFITI_LX, ISLAND_TOP, ISLAND_Z + GRAFFITI_LZ),
      rotationY: Math.atan2(-GRAFFITI_LX, -GRAFFITI_LZ),
    });
    scene.add(graffitiWall.group);
    // Strangers' words on a wall: not in the iOS app (App Store 1.2).
    if (IOS_APP) graffitiWall.group.visible = false;
    graffitiWallRef.current = graffitiWall;

    // The Vibe Times newsstand — front page of the loop's nightly paper.
    const NEWS_LX = SITE.newsstand.x;
    const NEWS_LZ = SITE.newsstand.z;
    const newsstand = createNewsstand({
      position: new THREE.Vector3(ISLAND_X + NEWS_LX, ISLAND_TOP, ISLAND_Z + NEWS_LZ),
      rotationY: Math.atan2(-NEWS_LX, -NEWS_LZ),
    });
    scene.add(newsstand.group);

    // The Vibe Ventures Studio embassy — the studio's mini network
    // globe, in-world. The studio site shows the Vibeverse as a moon;
    // here the Vibeverse holds the studio's constellation in return.
    const STUDIO_LX = SITE.studioEmbassy.x;
    const STUDIO_LZ = SITE.studioEmbassy.z;
    const studioEmbassy = createStudioEmbassy({
      position: new THREE.Vector3(ISLAND_X + STUDIO_LX, ISLAND_TOP, ISLAND_Z + STUDIO_LZ),
      rotationY: Math.atan2(-STUDIO_LX, -STUDIO_LZ),
    });
    scene.add(studioEmbassy.group);


    // ---- Multiplayer: presence ghosts + the community terminal ------
    const mp = createMultiplayer({
      scene,
      characterUrl: (n) => CHARACTERS.find((c) => c.name === n)?.url,
      name: localStorage.getItem("city.playerName") ?? "pilot",
      onChat: (msg) => {
        setChatMessages((prev) => [...prev.slice(-59), msg]);
        if (!chatOpenRef.current && !msg.self) setChatUnread((n) => n + 1);
      },
      onPeers: (count, online) => setPeers({ count: Math.max(1, count), online }),
      // Deliberately ignored. Peers used to hand a newcomer their day/night
      // through presence, and that value was whatever they last pressed,
      // hours ago: Jack opened the city at 8 AM in SF and a peer's stale
      // "night" won (Dec 5 2026). The sky is San Francisco's clock plus the
      // shared `time_mode` row now, and both reach every device directly.
      onTimeMode: () => {},
      onEmote: (emote, fromPeer) => {
        if (!fromPeer) playLocalEmoteRef.current?.(emote);
      },
      onBump: (x, y, z, dirX, dirZ, speed) => {
        agentResidents.pushFrom(x, y, z, dirX, dirZ, speed, 1 / 30);
        applyRemoteBump(x, y, z, dirX, dirZ, speed);
      },
      // Rebel Defense co-op: peers' wave syncs + kills land here.
      onRebel: (ev) => rebelRemoteRef.current?.(ev),
      // Snowballs and Penguin Factions.
      rideAt: (r) => partyBus.rideAt(r) ?? vibeHill.rideAt(r) ?? park.rideAt(r) ?? spaceport.rideAt(r) ?? lifeStar.rideAt(r) ?? blueprint.rideAt(r),
      onPlay: (ev, from) => {
        if (ev.k === "bus") {
          // Somebody on the Party Bus is calling the crew.
          const name = typeof ev.name === "string" ? ev.name.slice(0, 24) : "A friend";
          if (!partyBus.riding()) {
            setBusInvite({ name, at: Date.now() });
            soundsRef.current?.chime?.(3);
          }
          return;
        }
        if (ev.k === "life") {
          lifeStar.onShare(String(ev.what ?? ""));
          return;
        }
        if (ev.k === "site") {
          buildSitesRef.current?.onPlay(ev);
          return;
        }
        if (ev.k === "bureau") bureauRef.current?.onPlay(ev);
        else if (ev.k === "royale") royaleRef.current?.onPlay(ev, from);
        else snowPlay.onPlay(ev, from);
      },
    });
    mpRef.current = mp;
    // Tell multiplayer who we are so DMs can find us by user id.
    try { mp.setUserId(authUserIdRef.current); } catch { /* noop */ }

    // ---- Cardboard TV: tune in the community photo gallery ----------
    // Same gallery_photos feed the /space TV uses. The VibeVerse brand
    // poster leads the rotation whenever it actually loads (probed via
    // an Image so a missing asset can never wedge a broken frame in).
    const posterRow = {
      url: VIBEVERSE_POSTER_URL,
      title: "VIBEVERSE",
      description: "Every builder grows the universe.",
      residency: null as string | null,
    };
    let tvRows: string[] = [];
    let posterOk = false;
    const applyTv = () => {
      const urls = [...(posterOk ? [posterRow.url] : []), ...tvRows];
      if (urls.length) island.setTvPhotos(urls);
    };
    const posterProbe = new Image();
    posterProbe.onload = () => {
      posterOk = true;
      applyTv();
      setGalleryPhotos((prev) =>
        prev.some((p) => p.url === posterRow.url) ? prev : [posterRow, ...prev],
      );
    };
    posterProbe.src = VIBEVERSE_POSTER_URL;
    void supabase
      .from("gallery_photos")
      .select("image_url, title, description, residency_name")
      .eq("community_id", "4202857f-13fd-4407-8906-3f8ffe63e510")
      .eq("is_visible", true)
      .order("display_order", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(64)
      .then(({ data }) => {
        const rows = (data ?? [])
          .map((row) => ({
            url: row.image_url as string,
            title: (row.title as string | null) ?? null,
            description: (row.description as string | null) ?? null,
            residency: (row.residency_name as string | null) ?? null,
          }))
          .filter((r) => !!r.url);
        if (rows.length) {
          tvRows = rows.map((r) => r.url);
          applyTv();
          setGalleryPhotos((prev) => {
            const lead = prev.filter((p) => p.url === posterRow.url);
            return [...lead, ...rows];
          });
        }
      });

    /**
     * The sky, as a gradient instead of a fill.
     *
     * `scene.background` was one flat colour, and a flat colour is the single
     * clearest tell that a 3D scene is a 3D scene: real sky is darkest
     * overhead, palest at the horizon, and warm where the sun is. Once the
     * horizon band matches the fog colour, distant things — the far towers, the
     * sky islands, Mars — dissolve into it instead of ending against a wall,
     * which is most of what "aerial perspective" actually is.
     *
     * A dome, not an environment map: the colours are driven by uniforms so
     * `applyMode` can cross a whole sky from night to day by setting three
     * vectors, and there is no cubemap to bake or ship.
     *
     * `fog: false` because fogging the sky with the fog colour that came FROM
     * the sky is a slow way to draw a flat fill again. `depthWrite: false` and
     * a low render order keep it behind everything without a depth range.
     */
    const skyUniforms = {
      uZenith: { value: new THREE.Color("#050810") },
      uHorizon: { value: new THREE.Color("#05080d") },
      uGround: { value: new THREE.Color("#04060a") },
      uSun: { value: new THREE.Vector3(300, 210, -170).normalize() },
      uSunColor: { value: new THREE.Color("#bfd4ff") },
      uSunPower: { value: 0.35 },
    };
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(2600, 32, 20),
      new THREE.ShaderMaterial({
        uniforms: skyUniforms,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        vertexShader: `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uZenith;
          uniform vec3 uHorizon;
          uniform vec3 uGround;
          uniform vec3 uSun;
          uniform vec3 uSunColor;
          uniform float uSunPower;
          varying vec3 vDir;
          void main() {
            vec3 d = normalize(vDir);
            // Tight band at the horizon, long fade to the zenith. The pow is
            // what stops the gradient looking like a linear ramp, which reads
            // as a UI element rather than as air.
            float up = clamp(d.y, -1.0, 1.0);
            vec3 col = up >= 0.0
              ? mix(uHorizon, uZenith, pow(up, 0.42))
              : mix(uHorizon, uGround, pow(-up, 0.6));
            // Sun scatter — broad and weak, not a disk. The moon mesh is the
            // disk; this is the air around it.
            float s = max(dot(d, normalize(uSun)), 0.0);
            col += uSunColor * pow(s, 6.0) * uSunPower;
            col += uSunColor * pow(s, 1.6) * uSunPower * 0.18;
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    );
    skyDome.renderOrder = -1000;
    scene.add(skyDome);

    /**
     * The sea, and the beach it breaks on.
     *
     * Built here rather than up with the district because it takes the sky
     * dome's uniform objects BY REFERENCE. The water's reflection is the same
     * gradient function fed the same colours, so `applyMode` crossing the sky
     * from night to day, and the weather system tinting it afterwards, both
     * carry into the water for free. The previous ocean kept its own copies of
     * four colours and they had to be re-stated by hand in `applyMode`, which
     * is exactly how the city once ended up sitting at night on a bright
     * turquoise daylight sea.
     */
    const ocean = buildOcean({ skyUniforms, lowDetail: smallScreen, snow: snowCover });
    scene.add(ocean.group);
    // Entering and leaving the water. Pooled, because entering water is a
    // thing that happens over and over and a particle system per entry is how
    // a world starts hitching after ten minutes of play.
    const splash = buildSplash();
    scene.add(splash.group);
    // Much bigger water, for the one thing that arrives much faster than a
    // swimmer: a car. Kept separate rather than scaling `splash` up, because a
    // person's entry and a two-tonne impact want different particle counts,
    // different lifetimes and different shapes, and one tunable that has to be
    // both ends up being neither.
    const carSink = createCarSink();
    scene.add(carSink.group);
    // And the dry-land version: explosions, sparks, leaves, smoke off a hurt
    // engine. See `src/city/crashFx.ts`.
    const crashFx = createCrashFx();
    scene.add(crashFx.group);
    // Something to find down there, so the dive has a point beyond the view.
    const wrecks = createWrecks();
    scene.add(wrecks.group);
    /**
     * And the hole in the bay floor. See `src/city/trench.ts` — it is a realm
     * you reach by swimming, so it has no portal and nothing to register.
     */
    const trench = createTrench();
    scene.add(trench.group);
    // Dev-only handle for `scripts/ocean-probe.mjs`. Water is the one thing in
    // here you genuinely cannot debug from a screenshot: "flat blue" is what a
    // missing mesh, a shader that failed to link and a correct calm sea all
    // look like.
    if (import.meta.env.DEV) {
      (window as unknown as Record<string, unknown>).__cityOcean = ocean.group;
    }

    // Moon disk (fog-exempt so it reads at any distance). The stars are the
    // real night sky over SF, built just below (src/city/nightSky).
    const moonMat = new THREE.MeshBasicMaterial({ color: "#e8f1ff", fog: false });
    const moon = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 32), moonMat);
    moon.position.set(620, 430, -900);
    // The disk is part of the sky, so it travels with the camera like the
    // stars do: its position (set by sky.ts and skyFade) is an offset from
    // wherever you are. In world space it was a 60 m ball 430 m up that a
    // jet could fly through (Jack, Dec 22 2026: "I'm able to fly through
    // the moon").
    const skyAnchor = new THREE.Group();
    skyAnchor.name = "sky-anchor";
    skyAnchor.add(moon);
    scene.add(skyAnchor);
    const nightSky = createNightSky({ renderer, oldMoonMat: moonMat, quality: glitchGuard.tier.key });
    const stars = nightSky.group;
    scene.add(stars);

    // ---- Puffy daytime clouds (v2: solid low-poly puffs) -------------
    // The old version used giant billboard sprites in a low ring — when
    // one drifted over Vibe Island the camera ended up inside a
    // 200m-wide white plane and the whole screen blew out. These are
    // opaque flat-shaded blob clusters instead (they shade like real
    // objects, no transparency sorting, no whiteout), banded high above
    // every walkable surface, kept out of exclusion zones around each
    // world, and drifting at a third of the old speed.
    const clouds = new THREE.Group();
    const updateClouds = (() => {
      const puffGeo = new THREE.IcosahedronGeometry(1, 1);
      const puffMat = new THREE.MeshLambertMaterial({
        color: 0xfdfdff,
        flatShading: true,
        fog: false,
      });
      // No clouds within these XZ discs — every landable world + the
      // arrival camera path stays crystal clear.
      const AVOID: Array<[number, number, number]> = [
        [ISLAND_X, ISLAND_Z, 200], // Vibe Island + arrival swoop
        [MOON_X, MOON_Z, 140],
        [MOON2_X, MOON2_Z, 140],
        [MARS_X, MARS_Z, 180],
        [TJS_X, TJS_Z, 180],
      ];
      const r = rng(`${CITY_SEED}-clouds`);
      // Each landable cloud carries a WorldBox so the collision system
      // treats its puffy top as a real platform. The box is mutated in
      // place every frame as the cloud drifts and bobs.
      const drifters: Array<{
        g: THREE.Group;
        theta0: number;
        rad: number;
        y0: number;
        drift: number;
        bobPhase: number;
        box: BuildingBox | null;
        size: number;
      }> = [];
      const make = (
        count: number,
        yMin: number, yMax: number,
        radMin: number, radMax: number,
        sizeMin: number, sizeMax: number,
        landable: boolean,
      ) => {
        for (let i = 0; i < count; i++) {
          // Rejection-sample a spot outside every exclusion zone.
          let theta = 0, rad = 0, x = 0, z = 0;
          let ok = false;
          for (let tries = 0; tries < 24 && !ok; tries++) {
            theta = r() * Math.PI * 2;
            rad = radMin + r() * (radMax - radMin);
            x = Math.cos(theta) * rad;
            z = Math.sin(theta) * rad;
            ok = AVOID.every(([ax, az, ar]) => Math.hypot(x - ax, z - az) > ar + sizeMax);
          }
          if (!ok) continue; // rare: just skip this cloud
          const cloud = new THREE.Group();
          const size = sizeMin + r() * (sizeMax - sizeMin);
          // 4-7 flattened lumps: one core + satellites hugging its waist.
          const lumps = 4 + Math.floor(r() * 4);
          for (let p = 0; p < lumps; p++) {
            const lump = new THREE.Mesh(puffGeo, puffMat);
            const core = p === 0;
            const lr = core ? size : size * (0.38 + r() * 0.34);
            lump.scale.set(lr, lr * (0.52 + r() * 0.14), lr * (0.8 + r() * 0.35));
            if (!core) {
              const a = r() * Math.PI * 2;
              lump.position.set(
                Math.cos(a) * size * (0.55 + r() * 0.5),
                (r() - 0.35) * size * 0.28,
                Math.sin(a) * size * (0.55 + r() * 0.5),
              );
            }
            lump.rotation.y = r() * Math.PI;
            cloud.add(lump);
          }
          const y0 = yMin + r() * (yMax - yMin);
          cloud.position.set(x, y0, z);
          clouds.add(cloud);
          // Turn the closer band into landable trampoline platforms —
          // step tops sit ~0.3*size above center; base is well below so
          // you can never accidentally clip inside the puff.
          let box: BuildingBox | null = null;
          if (landable) {
            const half = size * 1.0;
            box = {
              minX: x - half, maxX: x + half,
              minZ: z - half, maxZ: z + half,
              base: y0 - size * 1.2,
              height: y0 + size * 0.35,
              bouncy: 16, // gentle hop from puff to puff
            };
            boxes.push(box);
          }
          drifters.push({
            g: cloud,
            theta0: theta,
            rad,
            y0,
            drift: 0.000007 + r() * 0.000013, // ~1/3 the old speed
            bobPhase: r() * Math.PI * 2,
            box,
            size,
          });
        }
      };
      // Mid band rings the city well above the island lawn (y 120) and
      // the zeppelin loop (y ~150, radius ≤ ~300 from origin). LANDABLE.
      make(25, 165, 225, 430, 620, 26, 46, true);
      // Distant horizon band for depth (scenery only).
      make(20, 230, 330, 700, 1150, 55, 95, false);
      return (now: number) => {
        if (!clouds.visible) return;
        for (const d of drifters) {
          const t = d.theta0 + now * d.drift;
          const x = Math.cos(t) * d.rad;
          const z = Math.sin(t) * d.rad;
          const y = d.y0 + Math.sin(now * 0.00012 + d.bobPhase) * 3;
          d.g.position.set(x, y, z);
          // Planet Blueprint floats in this band: a cloud thins away as it
          // reaches it, or it drifts in one side and fills the garden.
          // So does the Glass Jungle.
          const gap = Math.min(
            Math.hypot(x - BLUEPRINT_AT[0], y - BLUEPRINT_AT[1], z - BLUEPRINT_AT[2]) - BLUEPRINT_R,
            Math.hypot(x - JUNGLE_AT[0], y - JUNGLE_AT[1] - 20, z - JUNGLE_AT[2]) - JUNGLE_R - 10,
          ) - d.size * 1.5;
          const thin = Math.max(0, Math.min(1, gap / 70));
          d.g.visible = thin > 0.02;
          d.g.scale.setScalar(Math.max(0.01, thin * thin * (3 - 2 * thin)));
          if (d.box) {
            const half = thin < 0.9 ? -1 : d.size * 1.0;
            d.box.minX = x - half; d.box.maxX = x + half;
            d.box.minZ = z - half; d.box.maxZ = z + half;
            d.box.base = y - d.size * 1.2;
            d.box.height = y + d.size * 0.35;
          }
        }
      };
    })();
    scene.add(clouds);
    replayHide.push(clouds);

    // ---- Day / night ------------------------------------------------
    // One function flips the whole atmosphere: sky, fog, lights,
    // window glow, stars. The moon doubles as the daytime sun disk.
    let baseFogNear = 90;
    let baseFogFar = 520;
    // Sunset and Aurora ride on top of plain day and plain night.
    const citySky = createCitySky({
      scene, fog: scene.fog as THREE.Fog, ambient, hemi, sun: moonlight, moon, moonMat, skyUniforms,
      setOcean: (p) => ocean.setPalette(p),
      renderer,
      setOceanAurora: (tex, a) => ocean.setAurora(tex, a),
      quality: glitchGuard.tier.key,
    });
    scene.add(citySky.group);
    // The aurora's step count follows the frame budget.
    const offSkyGuard = glitchGuard.onChange((tier) => { citySky.setQuality(tier.key); nightSky.setQuality(tier.key); });
    // Timed changes (the San Francisco clock) crossfade; see src/city/skyFade.ts.
    const skyFade = createSkyFade({
      scene, fog: scene.fog as THREE.Fog, ambient, hemi, sun: moonlight, plazaGlow, moon, moonMat, stars, clouds, skyUniforms,
      getFogBase: () => ({ near: baseFogNear, far: baseFogFar }),
      setFogBase: (near, far) => { baseFogNear = near; baseFogFar = far; },
      getOcean: () => ocean.getPalette(),
      setOcean: (p) => ocean.setPalette(p),
    });
    const applyMode = (day: boolean, fade?: number) => {
      // A fade starts from whatever is on screen, including a fade already
      // under way; a plain call (the weather, surfacing) just cuts.
      const fadeFrom = fade && fade > 0 ? skyFade.capture() : null;
      skyFade.cancel();
      const sky = day ? "#7ec0ee" : "#05080d";
      (scene.background as THREE.Color).set(sky);
      const fog = scene.fog as THREE.Fog;
      fog.color.set(day ? "#cfe6f5" : sky);
      baseFogNear = day ? 170 : 90;
      baseFogFar = day ? 1100 : 520;
      fog.near = baseFogNear;
      fog.far = baseFogFar;
      // Intensities are ~30% up on what they were, paying for the ACES curve
      // set on the renderer — it rolls the top end off rather than clipping it,
      // which costs apparent brightness through the midtones. Changing one of
      // these without the other is what makes the city look washed out or
      // black.
      ambient.color.set(day ? 0xffffff : 0x8899bb);
      ambient.intensity = day ? 0.62 : 0.5;
      hemi.color.set(day ? 0xcfe8ff : 0x32445e);
      hemi.groundColor.set(day ? 0x8c96a4 : 0x0c1018);
      hemi.intensity = day ? 2.3 : 1.35;
      moonlight.color.set(day ? 0xffeec4 : 0xbfd4ff);
      // Night shadows come out softer for free: the moon is a fifth of the
      // sun's intensity against an ambient that barely drops, so the shadow is
      // a tint rather than a hole. (`shadow.intensity` would say this directly
      // but it does not exist until three r165 and this app is on r160.)
      moonlight.intensity = day ? 3.1 : 1.35;
      plazaGlow.intensity = day ? 0 : 60;
      stars.visible = !day;
      clouds.visible = day;
      moonMat.color.set(day ? 0xfff6cf : 0xe8f1ff);
      // The horizon stop matches the fog colour exactly, which is what makes
      // distant geometry dissolve into the sky rather than end against it.
      skyUniforms.uZenith.value.set(day ? "#3d7fc4" : "#04060e");
      skyUniforms.uHorizon.value.set(day ? "#cfe6f5" : "#05080d");
      skyUniforms.uGround.value.set(day ? "#8ea7bb" : "#03050a");
      skyUniforms.uSunColor.value.set(day ? "#ffe6b0" : "#8fb4e8");
      skyUniforms.uSunPower.value = day ? 0.9 : 0.22;
      district.setDay(day);
      landmarks.setDay(day);
      questNight = !day;
      ocean.setPalette(day ? OCEAN_DAY : OCEAN_NIGHT);
      // The sand is lit geometry, not a shader, so it needs the same knock-down
      // the facades get at night or the beach glows like a runway.
      ocean.setSandTint(day ? "#ffffff" : "#7f92aa");
      const look = lookFor(day, skyLookRef.current);
      citySky.apply(look, skyDawnRef.current);
      neon.setDay(day);
      bay.setDay(day);
      wetStreets.setSky(skyUniforms.uZenith.value, skyUniforms.uHorizon.value, !day || look === "sunset");
      // GOD MODE layers on top: this function has just reset every handle
      // to its clear-sky value, so the weather has to re-state itself.
      weatherRef.current?.applyAtmosphere(day);
      // The frame loop rebuilds the fog from these every frame, so they are
      // read after the weather has had its say. They used to be read before
      // it, which quietly threw away every storm's and blizzard's closing-in.
      baseFogNear = (scene.fog as THREE.Fog).near;
      baseFogFar = (scene.fog as THREE.Fog).far;
      if (fadeFrom && fade) skyFade.begin(fadeFrom, fade);
    };
    applyModeRef.current = applyMode;

    // ---- Below the waterline -------------------------------------------
    /**
     * Built here, after `applyMode`, because that is the thing it has to be
     * able to undo.
     *
     * Underwater is an atmosphere, not an object: it collapses the fog from a
     * kilometre to thirty metres, recolours the ambient and the hemisphere and
     * repaints the background. All four of those handles belong to `applyMode`,
     * which owns the day/night crossing and the weather on top of it. So rather
     * than try to remember and replay whatever they were, surfacing calls the
     * one function that can rebuild all of them from scratch.
     */
    const underwater = createUnderwater({
      scene,
      fog: scene.fog as THREE.Fog,
      ambient,
      hemi,
      sun: moonlight,
      sunDir: skyUniforms.uSun.value,
      restore: () => applyMode(dayModeRef.current),
    });
    scene.add(underwater.group);
    let skyHiddenForWater = false;
    // Caustics go on the seabed — the same mesh as the beach, so the moving
    // web runs right up the sand and stops at the waterline on its own.
    underwater.patch(ocean.bedMaterial);
    /**
     * Everything under the water, not just the floor under it.
     *
     * The caustic web was patched onto the seabed alone, which is where it is
     * most obvious and where a screenshot proves it works — and it meant a
     * swimmer six metres down was the one object in the scene with no moving
     * light on them at all, lit exactly as if they were standing in a street.
     * The shader already does the right thing on arbitrary geometry: it keys
     * off the world normal, so the web lands on shoulders and backs and the
     * tops of chests, and not on undersides.
     *
     * Safe to point at a whole subtree — `patch` skips any material whose
     * shader has no normal to read.
     */
    const patchForCaustics = (root: THREE.Object3D | null | undefined) => {
      root?.traverse((o) => {
        const mat = (o as THREE.Mesh).material;
        if (mat) underwater.patch(mat);
      });
    };
    patchForCaustics(wrecks.group);
    // The karts too: a wreck on the seabed lit flat is the one thing down
    // there that looks pasted in. Done here rather than where they are built,
    // a thousand lines earlier, because the water does not exist yet up there.
    for (const k of kartStates) if (k.mesh) patchForCaustics(k.mesh.group);

    // ---- Sea life: a resident blue whale and whale shark, rare dolphins,
    // humpbacks and great whites. See src/city/sealife.
    const seaLife = createSeaLife({
      force: new URLSearchParams(window.location.search).get("sealife"),
      onSighting: (kind, first) => {
        const [title, description] = SIGHTING[kind];
        // A first sighting is a discovery; the tenth whale is scenery (Jack, Dec 5).
        if (first) toast(title, { description: `${description} First sighting!` });
      },
    });
    scene.add(seaLife.group);
    for (const m of seaLife.materials()) underwater.patch(m);
    seaLife.setQuality(glitchGuard.tier.key);
    const offSeaGuard = glitchGuard.onChange((tier) => seaLife.setQuality(tier.key));
    (window as unknown as Record<string, unknown>).__citySea = seaLife.debug;

    // ---- Real grass on every tagged lawn, streamed in around the camera.
    // See src/city/lawns.ts. Phones run one grass tier under the frame tier.
    const grassTier = (key: string) =>
      smallScreen ? (({ high: "balanced", balanced: "low", low: "lowest", lowest: "lowest" }) as Record<string, string>)[key] ?? key : key;
    // Phones: shrink the painted sign canvases once they are on the GPU (src/city/canvasDiet.ts).
    // ?canvasdiet=0 turns it off, =1 turns it on anywhere.
    const dietParam = new URLSearchParams(window.location.search).get("canvasdiet");
    const canvasDiet =
      dietParam === "1" || (dietParam !== "0" && smallScreen && !!window.matchMedia?.("(pointer: coarse)").matches)
        ? createCanvasDiet(scene)
        : null;
    (window as unknown as Record<string, unknown>).__cityCanvasDiet = canvasDiet?.stats ?? null;
    const lawns = createLawns({ scene, quality: grassTier(glitchGuard.tier.key), snow: snowCover.uniform });
    lawns.setQuality(grassTier(glitchGuard.tier.key));
    const offLawnGuard = glitchGuard.onChange((tier) => lawns.setQuality(grassTier(tier.key)));
    /* The traffic fleet is instanced and never frustum culled, so its
       shadow is about 1.4 million triangles drawn a second time every frame
       wherever you look. On Low and Lowest (a machine that is already
       struggling, or one that picked them) the cars stop casting it. Shadow
       casting is per object, so this never recompiles a shader. */
    const fleetShadows = (key: string) => {
      const on = key === "high" || key === "balanced";
      district.traffic.group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        if (m.userData.fleetShadow === undefined) m.userData.fleetShadow = m.castShadow;
        m.castShadow = on && !!m.userData.fleetShadow;
      });
    };
    fleetShadows(glitchGuard.tier.key);
    const offFleetGuard = glitchGuard.onChange((tier) => fleetShadows(tier.key));
    (window as unknown as Record<string, unknown>).__cityLawns = lawns;

    // ---- The Deep Blue: Atlantis in its crater off the carrier, Barnacle
    // Bottom on the shelf, and the Vibe Nautilus at the Sub Pen. See
    // src/city/abyss. Hidden unless somebody is under the water near it.
    const abyss = createAbyss({ lowDetail: smallScreen });
    scene.add(abyss.group);
    district.boxes.push(...abyss.boxes);
    for (const m of abyss.materials) underwater.patch(m);
    cutSeabed(ocean.bedMaterial);
    abyssRef.current = abyss;
    abyssUiRef.current = () => abyss.ui(player.position);

    // ---- GOD MODE: weather over the whole world ------------------------
    const weather = createWeather({
      scene,
      fog: scene.fog as THREE.Fog,
      ambient,
      hemi,
      sun: moonlight,
      skyUniforms,
    });
    scene.add(weather.group);
    weatherRef.current = weather;
    // Calm sounds: a storm somebody else called keeps its flashes, but the
    // thunder rolls at most once every 40 s instead of with every bolt.
    let lastThunder = -Infinity;
    weather.onFlash(() => {
      const now = performance.now();
      if (calmSounds() && now - lastThunder < 40_000) return;
      lastThunder = now;
      soundsRef.current?.thunder?.();
    });
    if (pendingWeatherRef.current) {
      weather.set(pendingWeatherRef.current);
      setWeatherKind(pendingWeatherRef.current);
      pendingWeatherRef.current = null;
    }
    setWeatherRef.current = (next) => {
      weather.set(next);
      setWeatherKind(next);
      // Re-run the day/night pass so the weather tint is rebuilt from a
      // known-clean base rather than stacked on the previous weather.
      applyMode(dayModeRef.current);
    };
    /**
     * Start from ONE coherent state.
     *
     * Every piece of the atmosphere used to pick its own initial value at
     * construction, and they disagreed: the sky, the fog and the facades were
     * built for night, while the ocean's uniforms were declared with day
     * colours and `uDay: 1`. Nothing reconciled them until the `world_settings`
     * row arrived from Supabase — so on a slow connection, and permanently on a
     * failed one, the city sat at night on a bright turquoise daylight sea.
     *
     * Calling the one function that owns the whole atmosphere is the fix. The
     * realtime subscription still overrides this the moment it answers.
     */
    // On San Francisco's sky (or `?sky=`) from the first frame, not night
    // until the shared row answers.
    applyMode(dayModeRef.current);
    citySky.snap();

    // ---- Pilot + jetpack rig ----------------------------------------
    const player = new THREE.Group(); // origin = feet
    if (isLive) player.visible = false; // /live: the player is a camera dolly
    player.position.set(0, 0, 6);
    scene.add(player);
    // Vibe Heights: what you really see from a floor of the tower. Six square
    // renders of the live city (tone mapped and sRGB, exactly the city's
    // look) copied into canvases for the home's own renderer, which uses them
    // as its sky. Taken while the elevator doors are shut, so the one frame
    // it borrows from the screen is never seen.
    heightsCaptureRef.current = (y: number) => {
      const el = renderer.domElement;
      const pr = renderer.getPixelRatio();
      const cssS = Math.floor(Math.min(el.clientWidth || 512, el.clientHeight || 512, smallScreen ? 384 : 720));
      const dS = Math.floor(cssS * pr);
      if (dS < 64) return null;
      const out = smallScreen ? 384 : 768;
      const cam = new THREE.PerspectiveCamera(90, 1, 0.5, camera.far);
      const hide: THREE.Object3D[] = [heights.group, player];
      const was = hide.map((o) => o.visible);
      hide.forEach((o) => { o.visible = false; });
      const vp = new THREE.Vector4();
      renderer.getViewport(vp);
      const scis = renderer.getScissorTest();
      const faces: HTMLCanvasElement[] = [];
      try {
        renderer.setScissorTest(true);
        renderer.setViewport(0, 0, cssS, cssS);
        renderer.setScissor(0, 0, cssS, cssS);
        for (const { d, up } of OUTSIDE_FACES) {
          cam.position.set(HEIGHTS_C.x, y, HEIGHTS_C.z);
          cam.up.set(...up);
          cam.lookAt(HEIGHTS_C.x + d[0], y + d[1], HEIGHTS_C.z + d[2]);
          renderer.render(scene, cam);
          const c = document.createElement("canvas");
          c.width = c.height = out;
          c.getContext("2d")!.drawImage(el, 0, el.height - dS, dS, dS, 0, 0, out, out);
          faces.push(c);
        }
      } finally {
        renderer.setViewport(vp);
        renderer.setScissorTest(scis);
        hide.forEach((o, i) => { o.visible = was[i]; });
      }
      const look = citySky.get();
      return { faces, look: look === "aurora" ? "night" : look };
    };
    const riderPose = createRiderPose();
    const modelHolder = new THREE.Group(); // takes the flight tilt
    let stickerKey = "";
    player.add(modelHolder);
    /* Declared up here, hundreds of lines before the hat code that reads it,
       because `loadPilot` below attaches to it — and for a procedural
       character (Flux and friends, `url: ""`) it does so *synchronously*, on
       the initial load, before execution ever reaches the cosmetics block.
       Left down there, that is a temporal-dead-zone ReferenceError that takes
       the whole world down: anyone whose saved character had no GLB opened
       /city and got the crash screen. A GLB character hid it, because there
       the attach happens in a loader callback a tick later. */
    const headMount = createHeadMount();
    // Same trick, other end of the spine — see src/city/backMount.ts.
    const backMount = createBackMount();
    setPlayerScaleRef.current = (s: number) => {
      const clamped = Math.max(0.4, Math.min(12, s));
      modelHolder.scale.setScalar(clamped);
      playerScaleRef.current = clamped;
    };

    // ---- Local emote bubble (sprite parented to the player) ---------
    let localEmote: { sprite: THREE.Sprite; t: number; life: number; bob: number } | null = null;
    const playLocalEmote = (emote: EmoteName) => {
      if (localEmote) {
        player.remove(localEmote.sprite);
        localEmote.sprite.material.dispose();
        (localEmote.sprite.material.map as THREE.Texture | null)?.dispose();
      }
      const canvas = document.createElement("canvas");
      canvas.width = 192;
      canvas.height = 192;
      const ctx = canvas.getContext("2d")!;
      ctx.font = "140px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji'";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.shadowColor = "rgba(0,0,0,0.55)";
      ctx.shadowBlur = 14;
      ctx.fillText(EMOTE_EMOJI[emote] ?? "✨", 96, 104);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false }),
      );
      sprite.scale.set(1.2, 1.2, 1);
      sprite.position.set(0, 3.0, 0);
      sprite.renderOrder = 999;
      player.add(sprite);
      localEmote = { sprite, t: 0, life: 2.6, bob: Math.random() * Math.PI * 2 };
    };
    playLocalEmoteRef.current = playLocalEmote;

    // ---- Local chat bubble (Club-Penguin style speech sprite) ------
    let localChat: { sprite: THREE.Sprite; t: number; life: number } | null = null;
    const playLocalChat = (text: string) => {
      if (localChat) {
        player.remove(localChat.sprite);
        localChat.sprite.material.dispose();
        (localChat.sprite.material.map as THREE.Texture | null)?.dispose();
      }
      const sprite = makeChatBubbleSprite(text);
      sprite.position.set(0, 3.2 + sprite.scale.y / 2, 0);
      player.add(sprite);
      localChat = { sprite, t: 0, life: CHAT_BUBBLE_DURATION };
    };
    playLocalChatRef.current = playLocalChat;

    let mixer: THREE.AnimationMixer | null = null;
    const actions = new Map<string, THREE.AnimationAction>();
    let activeAction: THREE.AnimationAction | null = null;
    let activeName = "";

    // ---- Dancing -------------------------------------------------------
    /* The emote wheel throws an emoji over your head; this moves the body
       underneath it. See `dances.ts` for why the moves are solved rather than
       played back — almost nothing in the city's cast ships a dance clip.

       `danceSk` is bound once per character load, from the rest pose, because
       the bind has to record what "not posed" looks like before the mixer
       starts writing walk cycles onto the same bones. */
    let danceId: string | null = null;
    /** The yoga pose the ashram last put the player in, so a change of dance from anywhere else ends the session. */
    let ashramPose: string | null = null;
    /** On the safari jeep last frame, its heading, and a Space held from before boarding. */
    let zooRiding = false;
    let zooYaw = 0;
    let zooSpaceHeld = false;
    let blueprintSat = false;
    let circusRiding = false;
    let parkRiding = false;
    let circusYaw = 0;
    let circusSpaceWas = false;
    // Just sat down in the ballpark stands: turn the view to the field once.
    let ballparkSeatWas = false;
    /** The bench spot you are sitting on, or null. Held with the `rest-bench` pose. */
    let benchSeat: BenchSpot | null = null;
    let danceWeight = 0;
    let danceReleased = true;
    let danceSk: DanceSkeleton | null = null;
    const dancePose = createDancePose();
    /** Last crowd size pushed to React, so the HUD isn't re-rendered per frame. */
    let crowdShown = 0;
    /* Your personal feel for the beat, fixed for this visit. Random rather
       than derived from the character, so two people on the same avatar are
       still visibly two people. */
    const myGroove = makeGroove(Math.floor(Math.random() * 9973));
    const setDance = (id: string | null, quiet = false) => {
      /* A key press is a user gesture, and on the `?fresh=1` route it may be
         the FIRST one — nothing else on that path has opened an AudioContext.
         Without this, arriving from the hub and pressing T got you a dance in
         silence, which is the one outcome this whole feature exists to
         prevent. */
      ensureAudioRef.current?.();
      const def = findDance(id);
      danceId = def ? def.id : null;
      setActiveDance(danceId);
      if (def && !quiet) soundsRef.current?.chime?.(1);
    };
    setDanceRef.current = setDance;

    const playClip = (names: RegExp[], fallbackFirst = false) => {
      let pick: string | undefined;
      for (const re of names) {
        pick = [...actions.keys()].find((n) => re.test(n));
        if (pick) break;
      }
      if (!pick && fallbackFirst) pick = [...actions.keys()][0];
      if (!pick || pick === activeName) return;
      const next = actions.get(pick)!;
      // A plain "Jump" (no _Idle hover variant) fires once and holds
      // its final pose mid-air — not looping like a pogo stick.
      const once = /jump/i.test(pick) && !/idle/i.test(pick);
      if (once) {
        next.setLoop(THREE.LoopOnce, 1);
        next.clampWhenFinished = true;
      } else {
        next.setLoop(THREE.LoopRepeat, Infinity);
        next.clampWhenFinished = false;
      }
      next.reset().fadeIn(0.22).play();
      activeAction?.fadeOut(0.22);
      activeAction = next;
      activeName = pick;
    };

    const loader = new GLTFLoader();
    let pilotModel: THREE.Object3D | null = null;
    let pilotGen = 0;
    // Non-null only while Flux is equipped; the frame loop drives it
    // instead of the animation mixer.
    let procPilot: ProceduralPilot | null = null;
    // What is standing there now (or on its way), so picking the same body
    // again at Enter is a no-op instead of a second download.
    let pilotKey = "";
    const loadPilot = (url: string, designId?: string) => {
      const key = `${url}|${designId ?? ""}`;
      if (key === pilotKey) return;
      pilotKey = key;
      const gen = ++pilotGen;
      /* The old body stays on screen until the new one has arrived. It used to
         be removed here, before the fetch, which is why pressing Enter left the
         player invisible for a second (Jack, Dec 2 2026). */
      const swapOut = () => {
        if (pilotModel) {
          modelHolder.remove(pilotModel);
          pilotModel.traverse((obj) => {
            const mesh = obj as THREE.Mesh;
            if (!mesh.isMesh) return;
            mesh.geometry?.dispose();
            const m = mesh.material as THREE.Material | THREE.Material[];
            if (Array.isArray(m)) m.forEach((x) => x.dispose());
            else m?.dispose();
          });
          pilotModel = null;
        }
        // Flux owns its own geometry, so it disposes itself rather than
        // going through the traverse above.
        procPilot?.dispose();
        procPilot = null;
        mixer?.stopAllAction();
        mixer = null;
        actions.clear();
        activeAction = null;
        activeName = "";
        // The old skeleton belongs to a model that is on its way out; the new
        // one binds below, from its own rest pose.
        danceSk = null;
        danceReleased = true;
      };

      // No URL means the procedural pilot — nothing to fetch, it's built
      // on the spot.
      if (!url) {
        swapOut();
        procPilot = buildProceduralPilot(undefined, designId);
        pilotModel = procPilot.group;
        modelHolder.add(procPilot.group);
        patchForCaustics(procPilot.group);
        // Flux is built rather than rigged, so there is no head bone to bind:
        // the mount falls back to the fixed height it always used.
        headMount.attach(null, null, modelHolder);
        backMount.attach(null, null, modelHolder);
        setPilotReady(true);
        return;
      }

      loader.load(url, (gltf) => {
        if (gen !== pilotGen) return; // superseded by a newer pick
        swapOut();
        const model = gltf.scene;
        model.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        box.getSize(size);
        const fit = 1.85 / Math.max(size.x, size.y, size.z, 0.0001);
        model.scale.setScalar(fit);
        model.updateMatrixWorld(true);
        const scaled = new THREE.Box3().setFromObject(model);
        model.position.y = -scaled.min.y;
        model.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          // A character standing on the plaza with no shadow under them is the
          // street-level version of the towers hovering above their own plate.
          // One avatar in the shadow pass costs nothing.
          mesh.castShadow = true;
          const apply = (mat: THREE.Material) => {
            const std = mat as THREE.MeshStandardMaterial;
            if (std && "metalness" in std) {
              std.metalness = Math.min(std.metalness, 0.3);
              std.roughness = Math.max(std.roughness, 0.45);
              std.needsUpdate = true;
            }
            // So the moving light crawls over a swimmer too, and not only
            // over the sand they are swimming above.
            underwater.patch(mat);
          };
          const mat = mesh.material;
          if (Array.isArray(mat)) mat.forEach(apply);
          else if (mat) apply(mat);
        });
        pilotModel = model;
        // Bound here, before a single clip plays: the rest pose is the frame
        // every dance angle is measured from, and one `mixer.update` later
        // these bones are mid-stride.
        danceSk = bindGltfDanceSkeleton(model);
        modelHolder.add(model);
        // After the add: the mount measures the head against the model's own
        // extent, and both need their world matrices to be real.
        headMount.attach(danceSk, model, modelHolder);
        backMount.attach(danceSk, model, modelHolder);

        if (gltf.animations.length) {
          mixer = new THREE.AnimationMixer(model);
          for (const clip of gltf.animations) {
            actions.set(shortClipName(clip.name), mixer.clipAction(clip));
          }
          console.debug("[city] pilot clips:", [...actions.keys()].join(", "));
          playClip([/^idle$/i, /idle/i], true);
        }
        setPilotReady(true);
      }, undefined, () => {
        // A failed fetch keeps whoever was standing there, and lets the
        // loading screen go rather than waiting on a body that is not coming.
        if (gen === pilotGen) pilotKey = "";
        setPilotReady(true);
      });
    };
    loadPilotRef.current = (name) => {
      const c = CHARACTERS.find((x) => x.name === name);
      // `name` here IS the catalog id (see the CHARACTERS map above), which
      // is what selects the procedural design.
      if (c) loadPilot(c.url, c.name);
    };
    {
      const start = CHARACTERS.find((c) => c.name === charRef.current) ?? CHARACTERS[0];
      if (start) loadPilot(start.url, start.name);
    }

    // ---- Avatar portal hologram preview --------------------------------
    // A holographic clone of the currently-previewed character that
    // floats on the avatar portal pedestal so the player can see
    // themselves before committing. Loads on demand when React tells
    // us the player is near; tears down when they walk away.
    let holoModel: THREE.Object3D | null = null;
    let holoMixer: THREE.AnimationMixer | null = null;
    let holoProc: ProceduralPilot | null = null;
    let holoGen = 0;
    const disposeHolo = () => {
      if (!holoModel) return;
      island.avatarStage.remove(holoModel);
      holoModel.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | THREE.Material[];
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      holoModel = null;
      holoMixer?.stopAllAction();
      holoMixer = null;
      holoProc = null;
    };
    const holoLoader = new GLTFLoader();
    mountAvatarHoloRef.current = (charNameForHolo) => {
      const gen = ++holoGen;
      disposeHolo();
      if (!charNameForHolo) return;
      const c = CHARACTERS.find((x) => x.name === charNameForHolo);
      if (!c) return;
      // Flux has no file to fetch — build it, tint it, and let it jog on
      // the pedestal so the preview shows the animation, which is the
      // whole reason to pick it.
      if (!c.url) {
        const p = buildProceduralPilot("#7af0ff");
        p.group.scale.setScalar(1.22);
        holoProc = p;
        holoModel = p.group;
        island.avatarStage.add(p.group);
        return;
      }
      holoLoader.load(c.url, (gltf) => {
        if (gen !== holoGen) return; // superseded
        const model = gltf.scene;
        model.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        box.getSize(size);
        const fit = 2.2 / Math.max(size.x, size.y, size.z, 0.0001);
        model.scale.setScalar(fit);
        model.updateMatrixWorld(true);
        const scaled = new THREE.Box3().setFromObject(model);
        model.position.y = -scaled.min.y;
        model.position.x = -((scaled.min.x + scaled.max.x) / 2);
        model.position.z = -((scaled.min.z + scaled.max.z) / 2);
        // Swap every material with an additive cyan-tinted basic mat so
        // the silhouette reads as a hologram instead of a real model.
        model.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          const swap = (mat: THREE.Material): THREE.Material => {
            const std = mat as THREE.MeshStandardMaterial;
            const base = std.color?.clone() ?? new THREE.Color("#7af0ff");
            base.lerp(new THREE.Color("#7af0ff"), 0.4);
            return new THREE.MeshBasicMaterial({
              color: base,
              transparent: true,
              opacity: 0.62,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
              fog: false,
            });
          };
          if (Array.isArray(mesh.material)) {
            mesh.material = mesh.material.map(swap);
          } else if (mesh.material) {
            mesh.material = swap(mesh.material);
          }
        });
        holoModel = model;
        island.avatarStage.add(model);
        if (gltf.animations.length) {
          holoMixer = new THREE.AnimationMixer(model);
          const idle =
            gltf.animations.find((a) => /idle/i.test(a.name)) ?? gltf.animations[0];
          if (idle) holoMixer.clipAction(idle).reset().play();
        }
      });
    };
    // Per-frame holo tick — gentle spin + animation mixer.
    const updateAvatarHolo = (dt: number) => {
      if (holoModel) holoModel.rotation.y += dt * 0.6;
      holoMixer?.update(dt);
      // Jog on the spot, with a lazy weave so the bank and the scarf both
      // show up in the preview.
      holoProc?.update(dt, {
        speed: 4.4,
        grounded: true,
        verticalVel: 0,
        yawRate: Math.sin(performance.now() * 0.0011) * 1.5,
        thrusting: false,
      });
    };



    // Procedural jetpack: backplate + twin tanks + nozzles + flames.
    const jetpack = new THREE.Group();
    const packMat = new THREE.MeshStandardMaterial({
      color: "#1d2733",
      roughness: 0.5,
      metalness: 0.55,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: "#2dd4a8",
      emissive: "#2dd4a8",
      emissiveIntensity: 0.7,
      roughness: 0.4,
    });
    const backplate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.5, 0.12), packMat);
    jetpack.add(backplate);
    const flameMat = new THREE.MeshBasicMaterial({
      color: "#7dfce0",
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flames: THREE.Mesh[] = [];
    [-0.13, 0.13].forEach((x) => {
      const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.34, 6, 12), packMat);
      tank.position.set(x, 0, -0.1);
      jetpack.add(tank);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.07, 12), trimMat);
      collar.position.set(x, -0.3, -0.1);
      jetpack.add(collar);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.5, 10), flameMat);
      flame.rotation.x = Math.PI; // point down
      flame.position.set(x, -0.58, -0.1);
      flame.visible = false;
      jetpack.add(flame);
      flames.push(flame);
    });
    /**
     * On the pilot's back, and this time actually on it.
     *
     * It used to be `modelHolder.add(jetpack)` at a fixed (0, 1.06, −0.24),
     * which is right for one character standing upright and wrong for the
     * other fifty-seven — and wrong for ALL of them the moment they move,
     * because the swim stroke pitches the rig's root eighty-one degrees and
     * the model holder is not part of that. The swimmer went flat and the
     * jetpack stayed vertical, hanging in the water behind them.
     */
    backMount.attach(null, null, modelHolder);
    backMount.group.add(jetpack);
    const jetLight = new THREE.PointLight(0x7dfce0, 0, 9, 2);
    jetLight.position.set(0, 0.4, -0.2);
    player.add(jetLight);

    // ---- Cosmetics: hat + jet flame color, both equippable from the
    // Vibe Shop. Hat is parented to modelHolder so it tilts with the
    // pilot. Flame color also tints the jet point light.
    /**
     * Hats hang off the head BONE, not off a fixed height on the body.
     *
     * The old mount was a group parked at 1.78 m — right for a character
     * standing still and for nothing else. Every character is a different GLB
     * fitted to the same overall height, so their heads sit at different
     * places inside it, and the hat never moved when the head did: it stayed
     * bolt upright through nods, through dances, and through a swimmer turning
     * to breathe. See `src/city/headMount.ts` for how the bone's bind
     * transform is cancelled so a hat still sits upright and at its authored
     * size on a rig whose head bone is rolled or scaled.
     */
    /* `headMount` itself is created next to `modelHolder`, far above — see the
       note there. This is only the default bind for a body that has not been
       loaded yet. */
    headMount.attach(null, null, modelHolder);
    const hatMount = headMount.group;
    let currentHat: THREE.Group | null = null;
    const applyHat = (id: string) => {
      if (currentHat) {
        hatMount.remove(currentHat);
        currentHat.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) {
            m.geometry?.dispose();
            const mat = m.material as THREE.Material | THREE.Material[];
            if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
            else mat?.dispose();
          }
        });
        currentHat = null;
      }
      const def = HAT_CATALOG.find((h) => h.id === id) ?? HAT_CATALOG[0];
      const g = def.build();
      hatMount.add(g);
      currentHat = g;
    };
    applyHatRef.current = applyHat;
    const applyFlame = (id: string) => {
      const def = FLAME_CATALOG.find((f) => f.id === id) ?? FLAME_CATALOG[0];
      flameMat.color.set(def.color);
      jetLight.color.set(def.core);
    };
    applyFlameRef.current = applyFlame;
    // Jetpack equip / color / "returned" state. When equipped=false the
    // whole pack hides AND thrust is disabled — you handed it back at the
    // Vibe Shop. Body + trim colors are tinted live.
    let jetpackEquipped = true;
    const applyJetpack = (id: string) => {
      const def = JETPACK_CATALOG.find((j) => j.id === id) ?? JETPACK_CATALOG[0];
      jetpackEquipped = def.equipped;
      jetpack.visible = def.equipped;
      if (def.equipped) {
        packMat.color.set(def.body);
        trimMat.color.set(def.trim);
        trimMat.emissive.set(def.trim);
      }
    };
    applyJetpackRef.current = applyJetpack;
    applyHat(localStorage.getItem("city.hat") || "none");
    // Quest hats (Granny Mabel's thank-yous) are not in the shop's ledger;
    // they sit on the same mount and replace whatever shop hat is on.
    const applyQuestHat = (id: string | null) => {
      const def = questHat(id);
      setWornQuestHat(def ? def.id : null);
      if (!def) {
        applyHat(localStorage.getItem("city.hat") || "none");
        return;
      }
      applyHat("none");
      const g = def.build();
      g.traverse((o) => ((o as THREE.Mesh).castShadow = true));
      hatMount.add(g);
      currentHat = g;
    };
    questHatRef.current = applyQuestHat;
    if (wornQuestHat()) applyQuestHat(wornQuestHat());
    applyFlame(localStorage.getItem("city.flame") || "mint");
    applyJetpack(localStorage.getItem("city.jetpack") || "stock");


    // Zipline T-handle, visible only while riding the cable.
    const zipHandle = new THREE.Group();
    {
      const metal = new THREE.MeshStandardMaterial({
        color: "#7d8694",
        roughness: 0.4,
        metalness: 0.6,
      });
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.9, 8), metal);
      stem.position.y = 0.45;
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.7, 8), metal);
      bar.rotation.z = Math.PI / 2;
      zipHandle.add(stem, bar);
      // Trolley: a little pulley wheel clamped over the cable.
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.05, 8, 16), metal);
      wheel.position.y = 0.95;
      wheel.rotation.y = Math.PI / 2;
      zipHandle.add(wheel);
    }
    // Sparks thrown off the cable while you ride.
    const ZS = 40;
    const zsPos = new Float32Array(ZS * 3).fill(-9999);
    const zsVel = new Float32Array(ZS * 3);
    const zsLife = new Float32Array(ZS);
    const zsGeo = new THREE.BufferGeometry();
    zsGeo.setAttribute("position", new THREE.BufferAttribute(zsPos, 3));
    const zsPts = new THREE.Points(
      zsGeo,
      new THREE.PointsMaterial({ color: "#ffd27a", size: 0.18, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    zsPts.frustumCulled = false;
    scene.add(zsPts);
    let zsNext = 0;
    zipHandle.position.y = 2.3;
    zipHandle.visible = false;
    player.add(zipHandle);

    // Thruster particle trail.
    const P_COUNT = 160;
    const pPos = new Float32Array(P_COUNT * 3);
    const pLife = new Float32Array(P_COUNT).fill(0);
    const pVel = new Float32Array(P_COUNT * 3);
    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
    const particles = new THREE.Points(
      particleGeo,
      new THREE.PointsMaterial({
        color: 0x7dfce0,
        size: 0.32,
        transparent: true,
        opacity: 0.75,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    particles.frustumCulled = false;
    scene.add(particles);
    let nextParticle = 0;

    // ---- Input -------------------------------------------------------
    const keys = new Set<string>();
    const handled = new Set([
      "KeyW", "KeyA", "KeyS", "KeyD",
      "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
      "Space", "ShiftLeft", "ShiftRight", "KeyC", "KeyR", "KeyQ", "KeyX",
    ]);
    // Don't steal keys while the player is typing in chat.
    const isTyping = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA");
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTyping(e) || !enteredRef.current) return;
      // T is the dance key: it picks a move at random, and pressing it again
      // picks a different one. One key, no menu — the point is that dancing
      // costs less thought than walking does.
      if (e.code === "KeyG" && !e.repeat) {
        // In the air, G calls the Rascals in for a dogfight (or sends them home).
        const jj = jetsRef.current;
        if (jj && jj.ui(new THREE.Vector3(0, -9999, 0)).flying) {
          jj.toggleDogfight();
          return;
        }
        mayhemCycleRef.current?.();
        return;
      }
      // In the air, [ and ] pick the next dogfight's level (any one reached so far).
      if ((e.code === "BracketLeft" || e.code === "BracketRight") && !e.repeat) {
        const jj = jetsRef.current;
        const ju = jj?.ui(new THREE.Vector3(0, -9999, 0));
        if (jj && ju?.flying && !ju.dogfight) {
          jj.stepDogfightLevel(e.code === "BracketLeft" ? -1 : 1);
          return;
        }
      }
      if (/^Digit[1-5]$/.test(e.code) && !e.repeat) {
        const { owned, gun } = mayhemSlotsRef.current;
        const pick = GUN_SLOTS.filter((k) => owned.includes(k))[Number(e.code.slice(5)) - 1];
        if (pick) {
          mayhemRef.current?.select(pick === gun ? null : pick);
          return;
        }
      }
      if (e.code === "KeyZ" && !e.repeat) {
        snowThrowRef.current?.();
        return;
      }
      // In the Volt Roadster, K starts (or calls off) a Sky Courier run.
      if (e.code === "KeyK" && !e.repeat && roadsterRef.current?.driving()) {
        roadsterRef.current.toggleCourier();
        return;
      }
      // At the Nautilus' helm, L is the headlamps.
      if (e.code === "KeyL" && !e.repeat && abyssRef.current?.piloting()) {
        abyssRef.current.toggleLights();
        return;
      }
      if (e.code === "KeyE" && !e.repeat && atHideout) {
        badSummonRef.current?.();
        return;
      }
      if (e.code === "KeyE" && !e.repeat && nearRideButton) {
        rideButtonRef.current?.();
        return;
      }
      if (e.code === "KeyE" && !e.repeat && nearRaceKioskRef.current) {
        setRaceLobby(true);
        return;
      }
      if (e.code === "KeyE" && !e.repeat && onConcertStageRef.current) {
        concertSoloRef.current?.();
        return;
      }
      if (e.code === "KeyE" && !e.repeat && clubCanActRef.current) {
        clubActRef.current?.();
        return;
      }
      if (e.code === "KeyE" && !e.repeat && metroCanActRef.current) {
        metroActRef.current?.();
        return;
      }
      if (e.code === "KeyE" && !e.repeat && busCanActRef.current) {
        busActRef.current?.();
        return;
      }
      if (e.code === "KeyE" && !e.repeat && hillCanActRef.current) {
        hillActRef.current?.();
        return;
      }
      // On a Vibe Hill cable car, B rings the bell.
      if (e.code === "KeyB" && !e.repeat && hillRef.current?.riding()) {
        hillBellRef.current?.();
        return;
      }
      if (e.code === "KeyE" && !e.repeat && airportCanActRef.current) {
        airportActRef.current?.();
        return;
      }
      if (e.code === "KeyE" && !e.repeat && ashramCanActRef.current) {
        ashramActRef.current?.();
        return;
      }
      if (e.code === "KeyE" && !e.repeat && placidaCanActRef.current) {
        placidaActRef.current?.();
        return;
      }
      if (e.code === "KeyE" && !e.repeat && operaCanSitRef.current) {
        operaSeatRef.current?.();
        return;
      }
      if (e.code === "KeyE" && !e.repeat && cinemaCanSitRef.current) {
        cinemaSeatRef.current?.();
        return;
      }
      if (e.code === "KeyE" && !e.repeat && benchCanSitRef.current) {
        benchSitRef.current?.();
        return;
      }
      if (e.code === "KeyE" && !e.repeat && arcadeStationRef.current && !cabinetOpenRef.current) {
        openCabinet(arcadeStationRef.current);
        return;
      }
      if (e.code === "KeyY" && !e.repeat) {
        e.preventDefault();
        if (document.pointerLockElement) document.exitPointerLock();
        setWizardOpen((o) => !o);
        return;
      }
      if (e.code === "KeyT" && !e.repeat && folkNearRef.current && !folkOpenRef.current) {
        e.preventDefault();
        const d = folkNearRef.current;
        folkOpenRef.current = d;
        setFolkOpen(d);
        folkRef.current?.engage(d.id);
        return;
      }
      if (e.code === "KeyT") {
        e.preventDefault();
        arrivalStart = 0;
        setDance(randomDanceId(danceId));
        return;
      }
      if (!handled.has(e.code)) return;
      e.preventDefault();
      arrivalStart = 0; // input ends the arrival cinematic
      // Walking out of it is the stop button. Done on the keypress rather
      // than waiting for speed to build so the first step already looks like
      // a step and not like the last frame of a floss.
      if (danceId && e.code !== "ShiftLeft" && e.code !== "ShiftRight") setDance(null);
      keys.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    // Easter egg: type "vibe" anywhere (not in chat) → 20s of disco.
    let typedEgg = "";
    const onTypeEgg = (e: KeyboardEvent) => {
      if (isTyping(e) || !/^[a-z]$/i.test(e.key)) return;
      typedEgg = (typedEgg + e.key.toLowerCase()).slice(-6);
      if (typedEgg.endsWith("vibe")) {
        typedEgg = "";
        discoUntil = performance.now() + 20000;
        soundsRef.current?.fanfare();
      }
    };
    window.addEventListener("keydown", onTypeEgg);

    // Drag-to-orbit camera (no pointer lock — phone-friendlier later).
    // Arriving at the plaza (no ?spawn=), the camera sits south of you, low,
    // looking north over the open plaza at Burj Vibe and the sky islands
    // (Jack, Dec 25 2026). Every named spawn sets its own view.
    let camYaw = firstSpawn ? Math.PI : 0;
    let camPitch = firstSpawn ? 0.42 : 0.1;
    let stepOut: { t: number; leg: number } | null = null;
    let camDist = 9;
    // Vibe Island arrival cinematic: while set, the camera starts far
    // out and swoops down to the lawn over ~4.5s of WALL time. Any
    // input hands control straight back.
    let arrivalStart = 0;
    const ARRIVAL_MS = 4500;
    /**
     * Set by the DEV-only `__cityCam` to place the camera on its target in one
     * frame instead of easing to it. Never set in a production build — the
     * hook that writes it lives behind `import.meta.env.DEV` — so this is a
     * boolean that is read once a frame and is always false for visitors.
     *
     * It exists because the chase camera closes on its target by about 30% a
     * tick, and on the software renderer the screenshot harnesses run under, a
     * tick can be seconds. A 700 m zoom took half a minute of wall clock to
     * arrive, and every harness in `scripts/` had grown its own fixed wait
     * that was sometimes too short — which is how shots came back framed on
     * the avatar's back at nine metres instead of the view that was asked for.
     */
    let camSnap = false;
    /**
     * Dev-only cinematic camera for filming (`scripts/film/`): a function of
     * seconds on the page clock that returns where the camera is and what it
     * looks at. Null for visitors; the hook that sets it is behind DEV.
     */
    let devShot: null | ((t: number) => { eye: number[]; look: number[]; fov?: number; fog?: number; player?: boolean }) = null;
    const devEye = new THREE.Vector3();
    const camHead = new THREE.Vector3();
    let devNear = 0;
    const devLook = new THREE.Vector3();

    /**
     * Dev-only: pose the orbit camera from a script.
     *
     * `scripts/city-flyover.mjs` photographs the city from a fixed set of
     * altitudes so a change to how it looks can be compared instead of
     * remembered. It used to do that by synthesising wheel and drag events,
     * which on a software GL renderer took three minutes a shot and still
     * landed somewhere else — the zoom is exponential per notch, so a dropped
     * event is a different altitude, and there is nothing to read back.
     *
     * Stripped from production builds by the `DEV` guard: `import.meta.env.DEV`
     * is a compile-time constant, so the whole block is dead code the minifier
     * removes rather than a hook shipped to visitors.
     */
    if (import.meta.env.DEV) {
      (window as unknown as Record<string, unknown>).__cityCam = (
        dist: number,
        pitch: number,
        yaw: number,
      ) => {
        arrivalStart = 0; // cancel the arrival swoop, or it fights the pose
        camDist = THREE.MathUtils.clamp(dist, MIN_CAM_DIST, MAX_CAM_DIST);
        camPitch = THREE.MathUtils.clamp(pitch, minCamPitch(), 1.25);
        camYaw = yaw;
        camSnap = true; // arrive this frame, not in thirty seconds
      };

      /**
       * Stand somewhere, in island-local coordinates.
       *
       * `__cityCam` orbits the *player*, so posing it while the player is at
       * spawn photographs spawn from a new angle — which is how a screenshot
       * of "the new plaza" turned out to be a picture of Jerry's Plaza. The
       * anchors in `cardboardIsland.ts` are all local offsets, so this takes
       * the same numbers you would read there.
       */
      (window as unknown as Record<string, unknown>).__cityShot = (f: typeof devShot) => {
        arrivalStart = 0;
        devShot = typeof f === "function" ? f : null;
      };
      (window as unknown as Record<string, unknown>).__cityGoto = (
        x: number,
        z: number,
      ) => {
        arrivalStart = 0;
        player.position.set(ISLAND_X + x, ISLAND_TOP + 1.2, ISLAND_Z + z);
      };

      /**
       * Hold a synthetic "forward" input, for photographing motion.
       *
       * The swim stroke is solved from speed, so there is no clip to scrub and
       * the only way to see it at pace is to actually be moving. Synthesising
       * keyboard events would work and would also drive every other key
       * handler in the page; one number is less to go wrong.
       */
      (window as unknown as Record<string, unknown>).__citySwim = (fwd: number) => {
        devForward = Math.max(0, Math.min(1, fwd));
        // Seeded up to speed rather than waiting for the easing. `dt` is
        // clamped to 0.05, so under the software renderer a harness runs at
        // roughly a fifteenth of real time and a swimmer takes the better part
        // of a minute of wall clock to reach a stroke worth photographing.
        if (devForward > 0) {
          vel.x = -Math.sin(camYaw) * SWIM_SPEED * devForward;
          vel.z = -Math.cos(camYaw) * SWIM_SPEED * devForward;
        }
      };
      /**
       * Force a snowfall and how deep it has settled.
       *
       * Accumulation takes half a minute of game time on purpose, and the
       * software renderer a harness runs on advances at about a fifteenth of
       * real time — so photographing "an inch of snow" by waiting for it costs
       * seven minutes a frame. This sets the depth directly.
       */
      (window as unknown as Record<string, unknown>).__citySnow = (depth: number) => {
        setWeatherRef.current?.(depth > 0 ? "snow" : "clear");
        snowCover.uniform.value = Math.max(0, Math.min(1, depth));
      };
      /**
       * The holidays and the Vibe Day Parade. The parade runs off the wall
       * clock, so `seekTo` moves the whole procession rather than waiting for
       * it: `seekTo("balloon", 2)` puts the third balloon level with the plaza.
       */
      (window as unknown as Record<string, unknown>).__cityHoliday = {
        set: (h: Holiday, p: boolean) => {
          setHoliday(h);
          setParade(p);
          setHolidayRef.current?.(h, p);
        },
        state: () => ({ ...holidayRef.current, snow: snowCover.depth() }),
        units: () => paradeWorld.units(),
        seekTo: (kind: UnitKind, n: number, x?: number, hold?: boolean) => paradeWorld.seekTo(kind, n, x, hold),
      };
      /**
       * Equip a hat and, optionally, hold a dance — the pair a harness needs to
       * tell "sits on the head" from "sits where the head usually is".
       */
      /**
       * Freeze the stroke at an exact phase, or null to let the clock run.
       * `scripts/swim-strip.mjs` walks a full cycle with this.
       */
      (window as unknown as Record<string, unknown>).__citySwimPose = (
        phase: number | null,
        speed = 3.2,
      ) => {
        devSwimPose = phase === null ? null : { phase, speed };
      };
      (window as unknown as Record<string, unknown>).__cityHat = (
        hat: string | null,
        dance: string | null,
      ) => {
        if (hat) applyHat(hat);
        setDance(dance);
      };
      /**
       * Which joints the pose system actually got hold of on this character.
       *
       * The stroke can be perfect and still look broken if the rig's arm bones
       * did not match: the body pitches prone, the mixer keeps playing idle on
       * the unbound limbs, and the result is a face-down avatar doing a
       * standing animation. That failure is per-character and silent.
       */
      (window as unknown as Record<string, unknown>).__cityRig = () => ({
        bound: danceSk?.bound ?? 0,
        hips: !!danceSk?.hips,
        spine: !!danceSk?.spine,
        torso: !!danceSk?.torso,
        head: !!danceSk?.head,
        armL: [!!danceSk?.armL.upper, !!danceSk?.armL.lower],
        armR: [!!danceSk?.armR.upper, !!danceSk?.armR.lower],
        legL: [!!danceSk?.legL.upper, !!danceSk?.legL.lower, !!danceSk?.legL.tip],
        legR: [!!danceSk?.legR.upper, !!danceSk?.legR.lower, !!danceSk?.legR.tip],
      });
      (window as unknown as Record<string, unknown>).__cityChar = (name: string) => {
        loadPilotRef.current?.(name);
      };
      (window as unknown as Record<string, unknown>).__cityDive = (v: number | null) => {
        devDive = v === null ? null : Math.max(0, Math.min(1, v));
      };
      /**
       * Put the red kart somewhere, pointed somewhere, at a speed, and get in.
       *
       * Driving one into the sea by hand takes a route, a straight, and about
       * eight seconds of held throttle — which under software GL is two
       * minutes of a harness pressing W and hoping it did not clip a bollard
       * on the way. This starts the interesting part at the interesting place.
       */
      (window as unknown as Record<string, unknown>).__cityDrive = (
        x: number, y: number, z: number, yaw: number, speed: number,
        throttle: number | null = null,
      ) => {
        const k = kartStates[0];
        k.x = x; k.y = y; k.z = z; k.yaw = yaw;
        k.speed = speed; k.vy = 0; k.steer = 0;
        k.sink = 0; k.wet = false; k.pitch = 0; k.roll = 0;
        kartPitchNow[0] = 0;
        devThrottle = throttle;
        enterKartRef.current?.(0);
      };
      /**
       * Fast-forward the sink clock.
       *
       * The recovery fires eleven seconds after the hit, and under software GL
       * this world steps at about a tenth of real time — so measuring it
       * honestly costs a hundred and ten seconds of a harness polling a car
       * lying on the seabed. This skips the lying-there, not the logic: the
       * same branch, with the same conditions, on the next frame.
       */
      (window as unknown as Record<string, unknown>).__cityKartAge = (sec: number) => {
        if (kartStates[0].sink > 0) kartStates[0].sink = sec;
      };
      /**
       * Is the avatar actually being drawn?
       *
       * `modelHolder.visible` is written every frame from `insideACar()`, and
       * a wrong answer there is completely silent — the player is simply not
       * there. That shipped once: bailing out of a car sinking in the bay left
       * the car claimed, which left `insideACar()` true, which left the
       * swimmer invisible for the eleven seconds until the wreck was
       * recovered.
       */
      (window as unknown as Record<string, unknown>).__cityAvatar = () => ({
        visible: modelHolder.visible,
        x: player.position.x, y: player.position.y, z: player.position.z,
        vx: vel.x, vy: vel.y, vz: vel.z,
        // Seconds left of being bowled over by a car. Zero the rest of the
        // time, which is most of it.
        knockdown,
        onGround,
      });
      (window as unknown as Record<string, unknown>).__cityCarsNear = (
        x: number, z: number, r: number,
      ) => district.traffic.debugNear(x, z, r);
      /**
       * Where the treasure is and what has been taken.
       *
       * A hunt is the one feature you genuinely cannot photograph: the sites
       * are placed by walking out along a bearing until the water is deep
       * enough, so nothing in the source says where they end up, and "did the
       * chest pay out" is a number in a wallet.
       */
      /**
       * Where the jetpack actually is, relative to the body wearing it.
       *
       * The whole failure mode is that the pack keeps its authored offset
       * while the character moves out from under it — so the only thing worth
       * measuring is the gap between the pack and the spine it is supposed to
       * be strapped to, sampled while the body is doing something. Standing
       * still it looked correct for two weeks.
       */
      (window as unknown as Record<string, unknown>).__cityJetpack = () => {
        const jp = new THREE.Vector3();
        jetpack.getWorldPosition(jp);
        const bone = danceSk?.torso?.obj ?? danceSk?.spine?.obj ?? danceSk?.hips?.obj ?? null;
        const bp = new THREE.Vector3();
        if (bone) bone.getWorldPosition(bp);
        else modelHolder.getWorldPosition(bp);
        return {
          bound: !!bone,
          gap: bone ? jp.distanceTo(bp) : -1,
          jet: { x: jp.x, y: jp.y, z: jp.z },
          spine: { x: bp.x, y: bp.y, z: bp.z },
          // The pack's own tilt in world space. A back that has pitched eighty
          // degrees and a pack still pointing at the sky is the bug.
          tilt: new THREE.Euler().setFromQuaternion(jetpack.getWorldQuaternion(new THREE.Quaternion())).x,
        };
      };
      /**
       * Where the hole is, and how far down you have got.
       *
       * The mouth is placed by walking a bearing out to water deeper than
       * twelve metres, so nothing in the source says where it lands — and
       * "am I in the Deep" is a footprint test that four separate bounds in
       * this file depend on.
       */
      (window as unknown as Record<string, unknown>).__cityTrench = () => ({
        mouth: trench.mouth,
        pearl: trench.prize(),
        inside: trench.inside(player.position.x, player.position.z),
        descent: trench.descent(player.position.y),
        floor: trench.floorAt(player.position.x, player.position.z),
        y: player.position.y,
        camY: camera.position.y,
        swimming,
        // Everything that could be quietly overruling the swim.
        onGround,
        support: supportHeightAt(player.position.x, player.position.z, player.position.y + 0.1),
        depthHere: waterDepthAt(player.position.x, player.position.z),
        underground: undergroundActiveRef.current,
        vy: vel.y,
      });
      (window as unknown as Record<string, unknown>).__cityTrenchReset = () => trench.reset();
      (window as unknown as Record<string, unknown>).__cityWrecks = () =>
        wrecks.sites.map((s) => ({ ...s }));
      (window as unknown as Record<string, unknown>).__cityWrecksReset = () => wrecks.reset();
      (window as unknown as Record<string, unknown>).__cityVibe = () => vibeBalanceRef.current;
      /**
       * Crashes, for harnesses. `drive(slot, x, z, yaw, speed, throttle)` puts
       * any vehicle somewhere at speed and gets in (slot 2 is the monster
       * truck, 3 the Comet); `state()` is what has gone wrong so far.
       */
      (window as unknown as Record<string, unknown>).__cityCrash = {
        drive: (slot: number, x: number, z: number, yaw: number, speed: number, throttle: number | null = null) => {
          const k = kartStates[slot];
          if (!k || !k.mesh) return false;
          k.x = x; k.y = supportHeightAt(x, z, 50); k.z = z; k.yaw = yaw;
          k.speed = speed; k.vy = 0; k.steer = 0; k.sink = 0; k.wet = false;
          k.wreck = 0; k.flip = 0;
          if (k.mesh) scorch(k.mesh.group, false);
          kartPitchNow[slot] = 0;
          devThrottle = throttle;
          enterKartRef.current?.(slot);
          return true;
        },
        throttle: (t: number | null) => { devThrottle = t; },
        /** Stop drawing (false) so the world steps quickly in software GL; true to resume. */
        render: (on: boolean) => { devSkipRender = !on; },
        hurt: (amount: number) => {
          const i = drivingKartRef.current;
          if (i >= 0) hurtVehicle(i, "blast", amount, true);
        },
        skid: () => district.traffic.loseControl(player.position),
        traffic: district.traffic,
        /** Which collision boxes would stop a vehicle probe at this point. */
        probe: (x: number, z: number, y: number) =>
          boxes
            .filter((b) => y < b.height - 0.4 && y + 1.7 > b.base &&
              x >= b.minX - PLAYER_RADIUS && x <= b.maxX + PLAYER_RADIUS &&
              z >= b.minZ - PLAYER_RADIUS && z <= b.maxZ + PLAYER_RADIUS)
            .map((b) => ({ ...b, i: boxes.indexOf(b) })),
        state: () => {
          const i = drivingKartRef.current;
          const k = i >= 0 ? kartStates[i] : null;
          return {
            driving: i,
            kind: k?.kind ?? null,
            hp: k?.hp ?? null,
            x: k?.x ?? player.position.x, z: k?.z ?? player.position.z, speed: k?.speed ?? 0,
            vehicles: kartStates.map((v) => ({ kind: v.kind, hp: v.hp, wreck: v.wreck, x: v.x, y: v.y, z: v.z })),
            traffic: district.traffic.stats(),
            propsDown: district.smash.downCount(),
            props: district.smash.count(),
            fxExplosions: crashFx.explosions(),
          };
        },
      };
      (window as unknown as Record<string, unknown>).__cityKartState = () => {
        const k = kartStates[0];
        return {
          x: k.x, y: k.y, z: k.z, vy: k.vy, speed: k.speed,
          // Seconds since it hit the water, 0 when dry. The single number that
          // says whether the sea is water or pavement.
          sink: k.sink,
          // In water but not yet drowning — the ploughing phase that used to
          // not exist at all.
          wet: k.wet,
          pitch: kartPitchNow[0], roll: k.roll,
          driving: drivingKartRef.current === 0,
          depth: waterDepthAt(k.x, k.z),
          sea: seaSurfaceAt(k.x, k.z, performance.now() * 0.001),
          home: k.home,
        };
      };
      (window as unknown as Record<string, unknown>).__citySwimState = () => ({
        swimming,
        prone: swimProne,
        speed: Math.hypot(vel.x, vel.z),
        // Where buoyancy is taking the body, so a harness can wait for it to
        // get there instead of photographing a swimmer mid-sink.
        floatY:
          seaSurfaceAt(player.position.x, player.position.z, performance.now() * 0.001) -
          THREE.MathUtils.lerp(1.15, -0.26, swimProne),
        y: player.position.y,
        sea: seaSurfaceAt(player.position.x, player.position.z, performance.now() * 0.001),
        depth: waterDepthAt(player.position.x, player.position.z),
        // Diving. `camY` and `under` are about the CAMERA, because the camera
        // is what decides whether the world is rendered as water or as air —
        // a swimmer can be well below the surface with the eye still in the
        // sunshine, and that reads on screen as "the dive did nothing".
        dive: diveEased,
        // Vertical velocity, so a harness can ask "is it still descending?"
        // without inferring it from how far it got between two polls — which
        // under software GL measures the frame rate, not the physics.
        vy: vel.y,
        camY: camera.position.y,
        under: underwater.submerged(),
      });

      /**
       * Pin the time of day.
       *
       * Clicking the toggle is not enough for a screenshot harness: the mode
       * is a shared world setting, so the Supabase row and any peer's toggle
       * both overwrite it mid-run — which is how a "day" pass came back as
       * seven pictures of a night ocean.
       */
      (window as unknown as Record<string, unknown>).__citySky = (look: SkyLook, dawn = false) => {
        showSkyRef.current(look, { dawn, holdUntil: Infinity });
        citySky.snap();
        return { look: citySky.get(), dawn: citySky.dawn(), neon: neon.count };
      };
      /**
       * The San Francisco clock, for a script: `at(ms)` puts up the sky SF has
       * at that moment (fading over `fade` seconds, 0 cuts), `follow()` hands
       * the sky back to the real clock, `state()` reads what is up.
       */
      (window as unknown as Record<string, unknown>).__citySkyClock = {
        at: (ms: number, fade = 0) => {
          const c = clockSky(ms);
          showSkyRef.current(c.look, { dawn: c.dawn, holdUntil: Infinity, fade });
          if (!fade) citySky.snap();
          return c;
        },
        clock: (ms: number) => clockSky(ms),
        follow: () => {
          skyHoldUntilRef.current = 0;
          followClockRef.current?.(0);
        },
        state: () => ({
          look: citySky.get(),
          dawn: citySky.dawn(),
          fading: skyFade.active(),
          progress: skyFade.progress(),
          holdUntil: skyHoldUntilRef.current,
          clock: clockSky(),
        }),
      };
      (window as unknown as Record<string, unknown>).__cityWet = (w: number | null) => wetStreets.force(w);
      (window as unknown as Record<string, unknown>).__cityFolk = {
        where: () => folk.where(),
        near: () => folk.near()?.id ?? null,
        say: (id: string, t: string) => folk.say(id, t),
        pigeons: () => birds.airborne(),
        defs: () => FOLK.map((d) => ({ id: d.id, y: d.y, routine: d.routine })),
        // Where a person would stand at (x, z), and whether a wall is there.
        probe: (x: number, z: number, y = 0.15) => ({
          ground: Math.max(beachHeightAt(x, z) ?? 0, supportHeightAt(x, z, y + 0.5)),
          blocked: blockedAt(x, z, y + 1),
        }),
      };
      (window as unknown as Record<string, unknown>).__cityBay = () => ({
        bridge: bay.spots.bridge.toArray(),
        rock: bay.spots.rock.toArray(),
        penguins: bay.spots.penguins.toArray(),
        pier: bay.spots.pier.toArray(),
        ferry: bay.ferry.info(player.position),
        seekFerry: (i: number) => bay.ferry.seek(i),
        ferryAt: () => bay.ferry.group.children[0].position.toArray(),
      });
      (window as unknown as Record<string, unknown>).__cityDay = (on: boolean) => {
        skyHoldUntilRef.current = Infinity;
        setDayMode(on);
        // The ref too, not just the state. `dayModeRef` is updated by an effect
        // on the next React render, and anything that re-applies the
        // atmosphere before then — the weather setter does — reads the stale
        // value and puts the world straight back to night.
        dayModeRef.current = on;
        applyMode(on);
      };

      /**
       * Stand anywhere, in world coordinates.
       *
       * `__cityGoto` is island-local and pins you to the island's altitude,
       * which is the wrong tool for photographing the shoreline: getting to
       * the beach through it meant a 120 m drop, and a 120 m drop is fall
       * damage, a respawn, and a screenshot of the plaza.
       */
      // Where the rideable animals are, so a script can walk up to one and
      // press F the way a player does, instead of calling the mount directly.
      (window as unknown as Record<string, unknown>).__cityMounts = () => ({
        pegasus: pegasus.body.position.toArray(),
        dragon: dragon.body.position.toArray(),
        turkey: turkey.body.position.toArray(),
        helicopter: heli.body.position.toArray(),
        parade: thanks.float.getWorldPosition(new THREE.Vector3()).toArray(),
      });
      (window as unknown as Record<string, unknown>).__cityGolf = {
        state: () => golf.devState(),
        start: () => golf.act(player.position),
        putt: (a: number, p: number) => golf.devPutt(a, p),
        settle: () => golf.devSettle(),
        quit: () => golf.quit(),
        entrance: () => golf.entrance.toArray(),
      };
      // "first", "third", or null while something with a single view has the camera.
      (window as unknown as Record<string, unknown>).__cityView = () => {
        const v = readView();
        return v ? (v.first ? "first" : "third") : null;
      };
      (window as unknown as Record<string, unknown>).__cityJets = {
        ...angelJets.dev,
        ui: () => angelJets.ui(player.position),
        act: () => angelJets.act(player.position),
        smoke: () => angelJets.toggleSmoke(),
        entrance: () => angelJets.entrance.toArray(),
        brake: (on: boolean) => { jetBrakeRef.current = on; },
        tender: () => jetTenderRef.current?.(),
      };
      (window as unknown as Record<string, unknown>).__cityRoadster = {
        ...roadster.dev,
        ui: () => roadster.ui(player.position),
        act: () => roadster.act(player.position),
        courier: () => roadster.toggleCourier(),
        go: () => roadsterSpawnRef.current?.(),
        player: () => player.position.toArray(),
        // Step the car without waiting for frames (SwiftShader draws under 1 fps).
        sim: (input: Partial<{ throttle: number; steer: number; lift: number; sink: number; boost: number }>, seconds: number) => {
          const full = { throttle: 0, steer: 0, lift: 0, sink: 0, boost: 0, ...input };
          for (let i = 0; i < Math.round(seconds * 30); i++) roadster.update(1 / 30, { player: player.position, input: full });
          return roadster.ui(player.position);
        },
      };
      (window as unknown as Record<string, unknown>).__cityFlipper = {
        ...flipper.dev,
        ui: () => flipper.ui(player.position),
        go: () => flipperSpawnRef.current?.(),
        open: () => flipper.open(),
        choose: (k: AnimalKey) => flipper.choose(k, player.position),
        leave: () => flipper.leave(),
        player: () => player.position.toArray(),
        // Step the ride without waiting for frames (SwiftShader draws under 1 fps).
        sim: (input: Partial<{ steer: number; fwd: boolean; back: boolean; boost: boolean; jump: boolean }>, seconds: number) => {
          const full = { steer: 0, fwd: false, back: false, boost: false, jump: false, ...input };
          let r = null;
          for (let i = 0; i < Math.round(seconds * 30); i++) {
            r = flipper.update(1 / 30, { player: player.position, t: performance.now() * 0.001 + i / 30, input: full, muted: true });
            if (r) player.position.copy(r.pos);
          }
          return flipper.ui(player.position);
        },
      };
      (window as unknown as Record<string, unknown>).__citySpaceport = {
        state: () => spaceport.devState(),
        ui: () => spaceport.ui(player.position),
        act: () => spaceport.act(player.position),
        seek: (tt: number) => spaceport.devSeek(tt),
        rideTag: () => spaceport.rideTag(),
        rideAt: (t: string) => spaceport.rideAt(t),
        go: (where = "spaceport") => spaceportSpawnRef.current?.(where),
      };
      (window as unknown as Record<string, unknown>).__cityLaunch = {
        state: () => launch.devState(),
        ui: () => launch.ui(player.position),
        launch: (ride = false) => launch.act(player.position, ride),
        seek: (tt: number) => launch.devSeek(tt),
        free: () => launch.freeCam(),
        entrance: () => launch.entrance.toArray(),
      };
      (window as unknown as Record<string, unknown>).__cityRace = {
        ui: () => race.ui(),
        start: (bet = 0) => raceStartRef.current?.(bet),
        finish: () => race.devFinish(),
        gates: () => race.devGates(),
        kiosk: () => race.kiosk.toArray(),
        grid: () => race.grid,
      };
      (window as unknown as Record<string, unknown>).__cityBus = {
        state: () => partyBus.state(),
        ui: () => partyBus.ui(player.position),
        riding: () => partyBus.riding(),
        ride: () => partyBus.ride(),
        act: () => busActRef.current?.(),
        join: () => busJoinRef.current?.(),
        call: () => busCallRef.current?.(),
        seek: (s: number) => partyBus.seek(s),
        freeze: (on = true) => partyBus.freeze(on),
        confetti: () => partyBus.confetti(),
        riders: () => mp.countRiding("bus:"),
      };
      (window as unknown as Record<string, unknown>).__cityHill = {
        cars: () => vibeHill.cars(),
        ui: () => vibeHill.ui(player.position),
        riding: () => vibeHill.riding(),
        ride: () => vibeHill.ride(),
        act: () => hillActRef.current?.(),
        bell: () => vibeHill.bell(),
        go: (where?: string) => hillSpawnRef.current?.(where),
        dash: () => vibeHill.startDash(),
        seek: (s: number) => vibeHill.seek(s),
        freeze: (on = true) => vibeHill.freeze(on),
        path: () => vibeHill.dashPath(),
      };
      (window as unknown as Record<string, unknown>).__cityMetro = {
        ui: () => metro.ui(),
        act: () => metroActRef.current?.(),
        spawn: (where: "metro" | "hollow" = "metro") => metroSpawnRef.current?.(where),
        seek: (s: number) => metro.seek(s),
        trains: () => metro.trains(),
        hollowOpen: () => metro.hollowOpen(),
        boxes: () => metro.boxes.length,
      };
      (window as unknown as Record<string, unknown>).__cityClouds = {
        pad: () => cloudKingdom.launchPad.toArray(),
        crown: () => cloudKingdom.crown.toArray(),
        rings: () => cloudKingdom.ringSpots().map((v) => v.toArray()),
        hud: () => cloudKingdom.hudLine(),
      };
      (window as unknown as Record<string, unknown>).__cityPlacida = {
        ui: () => placida.ui(),
        act: () => placidaActRef.current?.(),
        spawn: () => placidaSpawnRef.current?.(),
        entrance: () => placida.entrance.toArray(),
        workshop: () => placida.workshop.toArray(),
        boat: () => placida.ferry.info(player.position),
        seekBoat: (i: number) => placida.ferry.seek(i),
        boatAt: () => placida.ferry.group.children[0].position.toArray(),
        me: () => player.position.toArray(),
        hunt: (set?: number) => placida.huntStep(set),
        piece: () => placida.huntPiece(),
      };
      (window as unknown as Record<string, unknown>).__cityAbyss = {
        ui: () => abyss.ui(player.position),
        act: () => abyssActRef.current?.(),
        spawn: (where: "atlantis" | "sub" | "dome" | "town" | "hall") => abyssSpawnRef.current?.(where),
        sub: () => ({ pos: abyss.sub.pos.toArray(), yaw: abyss.sub.yaw, speed: abyss.sub.speed, piloting: abyss.piloting() }),
        placeSub: (x: number, y: number, z: number, yaw: number) => abyss.sub.place(x, y, z, yaw),
        me: () => player.position.toArray(),
        air: () => abyss.air(player.position)?.key ?? null,
        swimming: () => swimming,
      };
      (window as unknown as Record<string, unknown>).__cityAirport = {
        state: () => airport.devState(),
        ui: () => airport.ui(player.position),
        board: (dest = 0, cargo = false) => airport.devBoard(dest, cargo),
        seek: (t: number) => airport.devSeek(t),
        shuttle: (t: number | null) => airport.devShuttle(t),
        skip: () => airport.skip(),
        clear: () => airport.devClear(),
        act: () => airportActRef.current?.(),
        book: (dest: number, cargo = false) => airportBookRef.current?.(dest, cargo),
        spawn: () => airportSpawnRef.current?.(),
        entrance: () => airport.entrance.toArray(),
        boxes: () => airport.boxes.length,
        player: () => player.position.toArray(),
      };
      (window as unknown as Record<string, unknown>).__cityAshram = {
        ui: () => ashram.ui(),
        act: () => ashramActRef.current?.(),
        pose: () => ashram.pose(),
        stop: () => ashram.stop(),
        spawn: () => ashramSpawnRef.current?.(),
        entrance: () => ashram.entrance.toArray(),
        sound: () => ashram.sound(),
        boxes: () => ashram.boxes.length,
      };
      (window as unknown as Record<string, unknown>).__cityRadio = {
        spawn: () => radioSpawnRef.current?.(),
        entrance: () => radioStation.entrance.toArray(),
        desk: () => radioStation.desk.toArray(),
        debug: () => radioStation.debug(),
        showToday: (t: Parameters<typeof radioStation.showToday>[0]) => radioStation.showToday(t),
        boxes: () => radioStation.boxes.length,
      };
      (window as unknown as Record<string, unknown>).__cityOpera = {
        ui: () => opera.ui(),
        sit: () => opera.toggleSeat(player.position),
        spawn: () => operaSpawnRef.current?.(),
        entrance: () => opera.entrance.toArray(),
        sound: () => opera.sound(),
        boxes: () => opera.boxes.length,
        player: () => player.position.toArray(),
        goto: (x: number, y: number, z: number, yaw = Math.PI) => {
          player.position.set(x, y, z);
          vel.set(0, 0, 0);
          camYaw = yaw;
        },
      };
      (window as unknown as Record<string, unknown>).__cityGallery = {
        near: () => gallery.near()?.key ?? null,
        hang: () => gallery.hang(),
        look: (key?: string) => gallery.look(key),
        close: () => gallery.close(),
        open: () => gallery.isOpen(),
        spawn: () => gallerySpawnRef.current?.(),
        entrance: () => gallery.entrance.toArray(),
      };
      (window as unknown as Record<string, unknown>).__cityCinema = {
        ui: () => cinema.ui(),
        debug: () => cinema.debug(),
        sit: () => cinema.toggleSeat(player.position),
        pick: (key: string | null) => cinema.pick(key),
        pause: () => cinema.togglePause(),
        spawn: (floor?: 1 | 2) => (floor === 2 ? cinemaUpstairsRef.current?.() : cinemaSpawnRef.current?.()),
        entrance: () => cinema.entrance.toArray(),
        goto: (x: number, y: number, z: number, yaw = -Math.PI / 2) => {
          player.position.set(x, y, z);
          vel.set(0, 0, 0);
          camYaw = yaw;
        },
        where: () => player.position.toArray(),
      };
      (window as unknown as Record<string, unknown>).__cityArcade = {
        stations: () => arcade.stations.map((s) => ({ key: s.key, route: s.route, at: s.at.toArray() })),
        near: () => arcadeStationRef.current?.key ?? null,
        open: (key?: string) => openCabinet(key ? arcade.stations.find((s) => s.key === key) ?? null : arcadeStationRef.current),
        close: () => closeCabinet(),
        entrance: () => arcade.entrance.toArray(),
        diving: () => divingRef.current,
        tickets: () => arcadeTickets(),
        prizes: (open = true) => setPrizeOpen(open),
      };
      (window as unknown as Record<string, unknown>).__cityConcert = {
        now: () => concert.nowPlaying(),
        entrance: () => concert.entrance.toArray(),
        onStage: () => concert.onStage(player.position),
        solo: () => concert.solo(),
      };
      (window as unknown as Record<string, unknown>).__cityStory = { ...story.dev, ui: () => story.ui(), menu: () => story.menu() };
      (window as unknown as Record<string, unknown>).__cityQuests = {
        ui: () => quests.ui(),
        log: () => quests.log(),
        act: () => quests.act(),
        choose: (id: string) => quests.choose(id),
        hold: (on: boolean) => quests.setHold(on),
        dev: () => quests.dev(),
        hat: (id: string | null) => questHatRef.current?.(id),
      };
      (window as unknown as Record<string, unknown>).__cityLandmarks = {
        sites: () => landmarks.devSites(),
        near: () => landmarks.ui(),
        state: () => {
          const u = landmarks.ui();
          return { riding: !!(u.ride || u.express), ui: u, player: player.position.toArray() };
        },
        act: () => landmarks.act(),
        shot: (s: { eye: number[]; look: number[]; fov?: number } | null) => landmarks.devShot(s),
        ball: (k?: [number, number, number, number]) => landmarks.devBall(k),
        match: (op?: string, arg?: number) => landmarks.devMatch(op, arg),
        boat: (at?: [number, number, number]) => landmarks.devBoat(at),
      };
      // Every bench you can sit on, and E as a script would press it (src/city/seats.ts).
      (window as unknown as Record<string, unknown>).__cityBenches = {
        list: () => cityBenches.map((b) => ({ ...b })),
        sit: () => benchSitRef.current?.(),
        ui: () => ({ can: benchCanSitRef.current }),
      };
      (window as unknown as Record<string, unknown>).__cityPos = () => {
        const k = drivingKartRef.current >= 0 ? kartStates[drivingKartRef.current] : null;
        return { p: [player.position.x, player.position.y, player.position.z], kart: k ? [k.x, k.y, k.z, k.speed] : null, onGround };
      };
      (window as unknown as Record<string, unknown>).__cityWarp = (
        x: number,
        y: number,
        z: number,
      ) => {
        arrivalStart = 0;
        player.position.set(x, y, z);
        // Velocity too, or a harness that re-asserts the pose every half
        // second re-drops the player from the same height over and over and
        // accumulates fall speed without bound. The chase camera eases behind
        // a moving player, so it then never sits at the distance it was asked
        // for — which is what made half the screenshots in this repo come back
        // framed on the avatar's back instead of the shot requested.
        vel.set(0, 0, 0);
        // A teleport is a cut, not a pan. Without this the chase camera eases
        // in from wherever it was, and a harness that warps 70 m down a trench
        // and then samples the very next frame reads a camera 33 m behind the
        // swimmer — and calls it a camera that never followed. It was simply
        // still on its way.
        camSnap = true;
      };
    }
    // VR-only: stable "body yaw" the dolly is parked behind. This is
    // intentionally decoupled from the headset rotation so turning your
    // head doesn't slide the world (the #1 source of sim-sickness here).
    // We lerp it toward the player's movement direction when they walk,
    // and otherwise it just holds — head can swivel freely inside it.
    let vrBodyYaw = Math.PI;
    let vrFirstPerson = false;
    // Edge-detect controller buttons (A/B = indices 4/5 on xr-standard)
    // so a single press toggles 1st/3rd person without re-firing each frame.
    const vrPrevBtn = new Map<string, boolean>();

    /**
     * What the frame loop last worked out is within reach, for the keyboard.
     *
     * The same values go to React state for the on-screen buttons, but a
     * keydown handler cannot read those — it closes over the state from the
     * render it was created in, which for a handler registered once is the
     * first one, forever. These are the live copies.
     */
    let nearKartNow = -1;
    let nearRideNow = -1;

    // Toggle 1st/3rd person with "V" on desktop (mirrors the VR button).
    const onToggleView = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      // N: paint the wall in front of you, or take the spray can out / put it away.
      if (e.code === "KeyN" && !e.repeat && enteredRef.current && graffitiRef.current && !studioOpenRef.current) {
        if (!openStudioRef.current?.()) {
          const next = !canOutRef.current;
          setCanOut(next);
          toast(next ? "🎨 Spray can out" : "Spray can away", {
            description: next ? `Walk up to any wall and press N to paint it. ${PAINT_PRICE} ✦ a piece.` : undefined,
          });
        }
      }
      if (e.code === "KeyV" && !e.repeat && !e.ctrlKey && !e.metaKey) {
        if (renderer.xr.isPresenting) vrFirstPerson = !vrFirstPerson;
        else if (enteredRef.current) flipView();
      }
      // "P" takes / releases the zeppelin helm while standing on its deck.
      if (e.code === "KeyP" && ridingZeppelin) {
        setZepPilotMode(!zepPilotRef.current);
      } else if (e.code === "KeyP" && jetsRef.current?.airborne()) {
        // Flying a jet, P is the eject handle and has to be held (E, beside
        // W, used to bail you out on one tap). Photo Mode is still under More.
        e.preventDefault();
        if (!e.repeat) jetsRef.current.holdEject(true);
      } else if (e.code === "KeyP" && !e.repeat && enteredRef.current) {
        // Photo Mode. While it is open it owns P itself (to leave).
        setPhotoOpen(true);
      }
      /**
       * "F" is get in / get out, and it is one key on purpose.
       *
       * Getting into a vehicle used to be a small button that appears at the
       * bottom of the screen when you walk near one, and getting out was that
       * button again or Space — which is also the jetpack, so leaving a kart
       * and firing your jetpack were the same keystroke and you did both.
       * Driving is the one activity in this world where your hands are already
       * on the keyboard, and taking them off to aim a mouse at a pill-shaped
       * target is the wrong ask.
       */
      // E: the landmarks' elevators and binoculars.
      if (e.code === "KeyE" && !e.repeat && jetsRef.current?.airborne()) {
        // In the air E only reminds you that ejecting is now a held P.
        e.preventDefault();
        jetsRef.current.act(player.position);
      } else if (e.code === "KeyE" && enteredRef.current && ballparkRef.current && (ballparkRef.current.batting() || ballparkRef.current.seated())) {
        // At the plate E is the swing (down loads, up lets go); in a seat it stands you up.
        e.preventDefault();
        if (!e.repeat) ballparkActRef.current?.();
      } else if (e.code === "KeyE" && !e.repeat && enteredRef.current) {
        questEHeld = true;
        if (flipperRef.current?.riding()) {
          e.preventDefault();
          flipperRef.current.leave();
        } else if (drivingKartRef.current < 0 && !activeMountRef.current && flipperRef.current?.ui(player.position).near) {
          e.preventDefault();
          flipperRef.current.open();
        } else if (snowWar.riding() || (drivingKartRef.current < 0 && !activeMountRef.current && snowWar.near(player.position))) {
          e.preventDefault();
          snowWarRideRef.current?.();
        } else if (drivingKartRef.current < 0 && !activeMountRef.current && bureau.canRip(player.position)) {
          // Held down, E rips the Bureau's tape off (the frame loop reads questEHeld).
          e.preventDefault();
        } else if (drivingKartRef.current < 0 && !activeMountRef.current && bureau.hud().atBoard) {
          e.preventDefault();
          setBureauReader(true);
        } else if (storyRef.current?.act()) e.preventDefault();
        else if (drivingKartRef.current < 0 && !activeMountRef.current && !jetsRef.current?.flying() && !roadsterRef.current?.driving() && lifeStarActRef.current?.()) e.preventDefault();
        else if (drivingKartRef.current < 0 && !activeMountRef.current && !jetsRef.current?.flying() && !roadsterRef.current?.driving() && blueprintActRef.current?.()) e.preventDefault();
        else if (drivingKartRef.current < 0 && heightsActRef.current?.()) e.preventDefault();
        else if (drivingKartRef.current < 0 && !activeMountRef.current && chinatownActRef.current?.()) e.preventDefault();
        else if (drivingKartRef.current < 0 && !activeMountRef.current && dudeActRef.current?.()) e.preventDefault();
        else if (drivingKartRef.current < 0 && abyssActRef.current?.()) e.preventDefault();
        else if (drivingKartRef.current < 0 && jetsRef.current?.act(player.position)) e.preventDefault();
        else if (drivingKartRef.current < 0 && !activeMountRef.current && roadsterRef.current?.act(player.position)) e.preventDefault();
        else if (jetTenderRef.current?.()) e.preventDefault();
        else if (landmarksRef.current?.act()) e.preventDefault();
        else if (golfRef.current?.act(player.position)) {
          e.preventDefault();
          setGolfCardOpen(false);
        } else if (launchRef.current?.act(player.position)) e.preventDefault();
        else if (drivingKartRef.current < 0 && !activeMountRef.current && spaceportActRef.current?.()) e.preventDefault();
        else if (shopsRef.current?.near(player.position)) {
          e.preventDefault();
          const s = shopsRef.current.near(player.position);
          setMiniOpen((cur) => (cur ? null : s));
        } else if (giftRef.current?.near(player.position)) {
          e.preventDefault();
          openGiftRef.current?.();
        } else if (snowPlay.sled.near(player.position) && drivingKartRef.current < 0) {
          e.preventDefault();
          snowPlay.sled.begin();
        } else if (drivingKartRef.current < 0 && !activeMountRef.current && ballparkRef.current && (ballparkRef.current.batting() || ballparkRef.current.lifting() || ballparkRef.current.ui().near || ballparkRef.current.ui().lift || ballparkRef.current.ui().seat)) {
          e.preventDefault();
          ballparkActRef.current?.();
        } else if (drivingKartRef.current < 0 && !activeMountRef.current && circusRef.current && (circusRef.current.riding() || circusRef.current.knifeActive() || circusRef.current.ui().action || circusRef.current.ui().mode !== "walk")) {
          e.preventDefault();
          circusActRef.current?.();
        } else if (drivingKartRef.current < 0 && !activeMountRef.current && burjRef.current?.canAct(player.position)) {
          e.preventDefault();
          burjActRef.current?.();
        } else if (drivingKartRef.current < 0 && !activeMountRef.current && parkRef.current?.canAct(player.position)) {
          e.preventDefault();
          parkActRef.current?.();
        } else if (drivingKartRef.current < 0 && !activeMountRef.current && pierRef.current?.canAct(player.position)) {
          e.preventDefault();
          pierActRef.current?.();
        } else if (drivingKartRef.current < 0 && !activeMountRef.current && cruiseRef.current?.canAct(player.position)) {
          e.preventDefault();
          cruiseActRef.current?.();
        } else if (drivingKartRef.current < 0 && !activeMountRef.current && fairRef.current?.canAct(player.position)) {
          e.preventDefault();
          fairActRef.current?.();
        } else if (drivingKartRef.current < 0 && !activeMountRef.current && wildsRef.current?.act(player.position)) {
          e.preventDefault();
          ensureAudioRef.current?.();
        } else if (drivingKartRef.current < 0 && !activeMountRef.current && zooRef.current?.act(player.position)) e.preventDefault();
        else if (drivingKartRef.current < 0 && !activeMountRef.current && marketRef.current?.act(player.position)) e.preventDefault();
        else if (drivingKartRef.current < 0 && !activeMountRef.current && bizRef.current?.act(player.position)) e.preventDefault();
        else if (drivingKartRef.current < 0 && !activeMountRef.current && replayRef.current?.canAct(player.position)) {
          e.preventDefault();
          replayPlayRef.current?.();
        }
        else if (questsRef.current?.act()) e.preventDefault();
        else if (marketRef.current && marketRef.current.gloves() !== "none") {
          e.preventDefault();
          marketRef.current.clap();
        }
      }
      if (e.code === "Escape" && launchRef.current?.ui(player.position).cine) launchRef.current.freeCam();
      // Space in a jet is the smoke.
      if (e.code === "Space" && !e.repeat && jetsRef.current?.flying()) {
        e.preventDefault();
        jetsRef.current.toggleSmoke();
      }
      if (e.code === "Escape" && circusRef.current?.knifeActive()) circusKnifeLeaveRef.current?.();
      if (e.code === "Escape" && ballparkRef.current?.batting()) ballparkLeaveRef.current?.();
      if (e.code === "Escape" && flipperRef.current?.picking()) flipperRef.current.close();
      if (e.code === "KeyF" && !e.repeat) {
        if (flipperRef.current?.riding()) { flipperRef.current.leave(); return; }
        if (circusRef.current?.riding()) { circusHopRef.current?.(); return; }
        if (drivingKartRef.current < 0 && !activeMountRef.current && roadsterRef.current?.act(player.position)) return;
        if (activeMountRef.current) { mountActionRef.current?.(null); return; }
        if (ridingBad !== null || nearBadNow !== null) { badRideRef.current?.(); return; }
        const p = player.position;
        const nearest = nearestMount(p);
        if (nearest) { mountActionRef.current?.(nearest); return; }
        if (drivingKartRef.current >= 0) exitKartRef.current?.();
        else if (nearKartNow >= 0) enterKartRef.current?.(nearKartNow);
        else if (nearRideNow >= 0) enterRideRef.current?.(nearRideNow);
      }
    };
    window.addEventListener("keydown", onToggleView);
    const onQuestKeyUp = (e: KeyboardEvent) => {
      if (e.code === "KeyE") {
        questEHeld = false;
        ballparkRef.current?.actUp();
      }
      if (e.code === "KeyP") jetsRef.current?.holdEject(false);
    };
    // A held P must not stay held if the tab loses focus mid-hold.
    const onEjectBlur = () => jetsRef.current?.holdEject(false);
    window.addEventListener("blur", onEjectBlur);
    window.addEventListener("keyup", onQuestKeyUp);
    questWarpRef.current = (at) => {
      arrivalStart = 0;
      if (drivingKartRef.current >= 0) exitKartRef.current?.();
      player.position.set(at[0], at[1], at[2]);
      vel.set(0, 0, 0);
    };
    // Manual delta tracking (movementX is unreliable for touch
    // pointers on mobile Safari). One finger drags the camera; two
    // fingers on the canvas pinch-zoom, all the way out to god view.
    const pointers = new Map<number, { x: number; y: number }>();
    let dragPointer: number | null = null;
    let dragLast = { x: 0, y: 0 };
    let pinchStart: { dist: number; camDist: number } | null = null;
    const clampDist = (d: number) => THREE.MathUtils.clamp(d, MIN_CAM_DIST, MAX_CAM_DIST);
    // (Mars gremlins are now killed by stomping in the physics tick,
    // not by tapping — no raycaster needed.)
    let tapStart: { x: number; y: number; t: number } | null = null;
    // Left click fires a jet's blasters (Jack, Dec 9: R alone felt wrong in a
    // dogfight). Mouse only: phones have the HUD's Fire button. The jet camera
    // ignores drags, so holding the button down costs nothing; and it is on
    // the canvas, so HUD buttons never shoot.
    let jetMouseFirePointer: number | null = null;
    const onPointerDown = (e: PointerEvent) => {
      arrivalStart = 0; // input ends the arrival cinematic
      if (e.pointerType === "mouse" && e.button === 0 && jetsRef.current?.flying()) {
        jetMouseFirePointer = e.pointerId;
        jetMouseFireRef.current = true;
      }
      if (e.button === 0 && lifeStar.armed()) {
        const r = canvas.getBoundingClientRect();
        starFireRef.current = { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: 1 - ((e.clientY - r.top) / r.height) * 2 };
      }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        /* capture is best-effort */
      }
      if (pointers.size === 1) {
        dragPointer = e.pointerId;
        dragLast = { x: e.clientX, y: e.clientY };
        tapStart = { x: e.clientX, y: e.clientY, t: performance.now() };
      } else if (pointers.size === 2) {
        dragPointer = null; // two fingers = pinch, not look
        const [a, b] = [...pointers.values()];
        pinchStart = { dist: Math.hypot(a.x - b.x, a.y - b.y), camDist };
        tapStart = null;
      }
    };
    /**
     * How far down the camera may aim, which is a different number in water.
     *
     * On land the chase camera must stay above the player — a negative pitch
     * puts the eye in the pavement, and the floor clamp then shoves it back up
     * through the model. In water there is no floor until the seabed, and
     * aiming UP is the whole point: Snell's window is directly overhead, so a
     * camera that can only ever look down at you can never show you the single
     * most recognisable thing about being underwater. It was built, it worked,
     * and for two weeks nobody could see it.
     */
    const minCamPitch = () => (swimming ? -0.85 : camModeRef.current === "first" ? -0.9 : 0.06);
    /** When a drag last turned the camera: the chase cam waits a moment after one. */
    let lastDragAt = 0;

    const onPointerMove = (e: PointerEvent) => {
      const p = pointers.get(e.pointerId);
      if (p) {
        p.x = e.clientX;
        p.y = e.clientY;
      }
      if (pointers.size === 2 && pinchStart) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d > 16) camDist = clampDist(pinchStart.camDist * (pinchStart.dist / d));
        return;
      }
      if (dragPointer !== e.pointerId) return;
      const dx = e.clientX - dragLast.x;
      const dy = e.clientY - dragLast.y;
      dragLast = { x: e.clientX, y: e.clientY };
      if (dx !== 0 || dy !== 0) lastDragAt = performance.now();
      camYaw -= dx * 0.0052;
      camPitch = THREE.MathUtils.clamp(camPitch + dy * 0.0052, minCamPitch(), 1.25);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (starFireRef.current !== "button") starFireRef.current = null;
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinchStart = null;
      if (dragPointer === e.pointerId) dragPointer = null;
      if (jetMouseFirePointer === e.pointerId) {
        // A click that fired a shot is not also a tap on a prop.
        jetMouseFirePointer = null;
        jetMouseFireRef.current = false;
        tapStart = null;
      }
      // Tap (not drag): raycast for clickable props — the $VIBE emblem
      // over the shop and the God Orb in the sky. Gremlin stomps stay
      // physics-driven.
      if (tapStart) {
        const moved = Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y);
        const held = performance.now() - tapStart.t;
        if (moved < 8 && held < 450) {
          const rect = canvas.getBoundingClientRect();
          const ndc = new THREE.Vector2(
            ((e.clientX - rect.left) / rect.width) * 2 - 1,
            -(((e.clientY - rect.top) / rect.height) * 2 - 1),
          );
          const ray = new THREE.Raycaster();
          ray.setFromCamera(ndc, camera);
          if (circusRef.current?.knifeActive()) {
            circusRef.current.knifeThrow(ray.ray.origin, ray.ray.direction);
          } else if (vibeEmblemHit && ray.intersectObject(vibeEmblemHit, false).length > 0) {
            triggerEmblemFun();
          } else if (ray.intersectObject(divineHit, false).length > 0) {
            setWishOpen(true);
          }
        }
        tapStart = null;
      }
    };
    // Laptop trackpads report pinches as ctrl+wheel — zoom the camera
    // instead of the page, with a much stronger rate than scrolling.
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) e.preventDefault();
      const rate = e.ctrlKey ? 0.01 : 0.0011;
      camDist = clampDist(camDist * (1 + e.deltaY * rate));
    };
    // Safari (macOS/iOS) reports trackpad pinches as gesture events.
    let gestureStartDist = camDist;
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      gestureStartDist = camDist;
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const scale = (e as unknown as { scale?: number }).scale || 1;
      camDist = clampDist(gestureStartDist / scale);
    };
    const onJetFireBlur = () => {
      jetMouseFirePointer = null;
      jetMouseFireRef.current = false;
      starFireRef.current = null;
    };
    window.addEventListener("blur", onJetFireBlur);
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("gesturestart", onGestureStart);
    canvas.addEventListener("gesturechange", onGestureChange);

    // ---- Collision helpers --------------------------------------------
    // The queries themselves live in src/city/player/collision.ts, where
    // they can be tested without standing up a WebGL context — see
    // collision.test.ts, which walks a surface up through every altitude
    // this world uses and asserts it stays walkable. `boxes` is passed by
    // reference because worlds push into it as they load and the drifting
    // clouds mutate theirs in place every frame.
    // Round solids: the bodies that are not boxes (src/city/player/solids.ts).
    // Before these, the Moon was only as solid as its landing pad, and Mars,
    // Moon II and the rock under every floating island were air you could
    // fly straight through (Jack, Dec 22 2026). A new floating world or
    // planet adds its body here, next to the geometry that draws it.
    solids.push(
      ...moonSolids(MOON_X, MOON_Z, MOON_TOP, "moon"),
      ...moonSolids(MOON2_X, MOON2_Z, MOON2_TOP, "moon-2"),
      ...marsSolids(MARS_X, MARS_Z, MARS_TOP),
      ...islandSolids(ISLAND_X, ISLAND_Z, ISLAND_TOP),
      ...skyIslandSolids(),
      ...ballparkSolids(),
      ...airportSolids(),
      ...statueSolids(),
      ...burjSolids(),
      ...jungle.solids,
    );
    const collision = new CollisionWorld(boxes, {
      radius: PLAYER_RADIUS,
      solids,
      hollow: joinHollow(blueprint.solids, jungle.hollow),
      // Powder Peak's snow is computed, not boxed.
      // Two analytic surfaces now: Powder Peak's snow, and the sand berm
      // around the city. They never overlap — the ski world is 850 m out —
      // so first non-null wins is enough.
      analyticHeightAt: (x, z) => skiWorld.heightAt(x, z) ?? circusRef.current?.heightAt(x, z) ?? hillRef.current?.heightAt(x, z) ?? wildsRef.current?.heightAt(x, z) ?? beachHeightAt(x, z),
    });

    // Docks, piers and platforms in the sea: calm the swell round them so it
    // stops rising through the decks. Every world's boxes are in by now; the
    // ferry's moving deck is not placed yet and is skipped on purpose.
    const calmCount = ocean.setCalm(boxes);
    (window as unknown as Record<string, unknown>).__citySeaCalm = {
      count: calmCount,
      rects: () => calmRectsFromBoxes(boxes),
      at: (x: number, z: number) => calmAt(x, z),
    };

    // Bounciness of whichever surface won the most recent
    // supportHeightAt() call — 0 for ordinary ground. The landing code
    // reads it immediately after querying support.
    let supportBounce = 0;
    const supportHeightAt = (x: number, z: number, refY: number): number => {
      const s = collision.supportAt(x, z, refY);
      supportBounce = s.bouncy;
      return s.height;
    };
    const blockedAt = (x: number, z: number, y: number): boolean =>
      collision.isBlocked(x, z, y);
    // `__citySolids.conflicts()` lists every collision box a solid swallows:
    // a floor, a door or a stair inside a round solid is a place nobody can
    // stand any more, so a new solid should come back with none.
    (window as unknown as Record<string, unknown>).__citySolids = {
      list: () => collision.solidList().map((s) => ({ ...s })),
      at: (x: number, y: number, z: number) => collision.solidList().filter((s) => solidOverlaps(s, x, y, z, PLAYER_RADIUS, 1.7, 0.4)).map((s) => s.name),
      conflicts: () => {
        const out: { solid: string | undefined; box: WorldBox }[] = [];
        for (const b of boxes) {
          const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
          for (const s of collision.solidList()) {
            // Standing on the box, in its middle: is that inside the solid?
            if (solidOverlaps(s, cx, b.height, cz, PLAYER_RADIUS, 1.7, 0.4)) out.push({ solid: s.name, box: { ...b } });
          }
        }
        return out;
      },
      /**
       * Big closed meshes you can still fly through: samples points inside
       * every large mesh (a ray up and a ray down both cross its surface an
       * odd number of times) and reports the ones no box or solid holds.
       * Slow, a debugging tool: `node scripts/city-solids.mjs`.
       */
      audit: (minSize = 20) => {
        const ray = new THREE.Raycaster();
        const up = new THREE.Vector3(0, 1, 0), down = new THREE.Vector3(0, -1, 0);
        const bb = new THREE.Box3(), p = new THREE.Vector3();
        const found: { name: string; path: string; box: number[]; open: number; of: number; at: number[] }[] = [];
        scene.updateMatrixWorld(true);
        scene.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || !m.visible) return;
          let shown = true;
          for (let q: THREE.Object3D | null = m; q; q = q.parent) if (!q.visible) { shown = false; break; }
          if (!shown) return;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          if (mats.every((mt) => mt.transparent || !mt.depthWrite)) return;
          bb.setFromObject(m);
          const sx = bb.max.x - bb.min.x, sy = bb.max.y - bb.min.y, sz = bb.max.z - bb.min.z;
          if (Math.max(sx, sy, sz) < minSize || Math.min(sx, sy, sz) < 4 || sx * sy * sz > 4e8) return;
          const sides = mats.map((mt) => mt.side);
          mats.forEach((mt) => (mt.side = THREE.DoubleSide));
          let open = 0, of = 0;
          const at: number[] = [];
          for (let k = 0; k < 9; k++) {
            const fx = k === 0 ? 0.5 : 0.2 + 0.6 * ((k * 0.618) % 1);
            const fy = k === 0 ? 0.5 : 0.2 + 0.6 * ((k * 0.414) % 1);
            const fz = k === 0 ? 0.5 : 0.2 + 0.6 * ((k * 0.732) % 1);
            p.set(bb.min.x + sx * fx, bb.min.y + sy * fy, bb.min.z + sz * fz);
            ray.set(p, up);
            const nu = ray.intersectObject(m, false).length;
            ray.set(p, down);
            const nd = ray.intersectObject(m, false).length;
            if (nu % 2 !== 1 || nd % 2 !== 1) continue;
            of++;
            if (!collision.isBlocked(p.x, p.z, p.y - 0.85)) {
              open++;
              if (at.length === 0) at.push(+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1));
            }
          }
          mats.forEach((mt, n) => (mt.side = sides[n]));
          if (open > 0) {
            const path: string[] = [];
            for (let q: THREE.Object3D | null = m; q && path.length < 4; q = q.parent) if (q.name) path.push(q.name);
            found.push({ name: m.name || (m.geometry as THREE.BufferGeometry).type, path: path.join(" < "), box: [bb.min.x, bb.min.y, bb.min.z, bb.max.x, bb.max.y, bb.max.z].map((v) => Math.round(v)), open, of, at });
          }
        });
        return found.sort((a, b) => (b.box[3] - b.box[0]) * (b.box[4] - b.box[1]) * (b.box[5] - b.box[2]) - (a.box[3] - a.box[0]) * (a.box[4] - a.box[1]) * (a.box[5] - a.box[2]));
      },
    };
    // Snack Storm's food lands on whatever is under it: street, roof or car.
    weather.setGround((x, z, y) => collision.supportAt(x, z, y).height);
    bizFloorRef.current = (x, z, y) => collision.supportAt(x, z, y).height;

    // ---- GTA Junior: guns, fire, police ---------------------------------
    // See `src/city/mayhem.ts`. The callbacks reach back into the vehicle
    // and avatar code further down this effect; they only run once the tick
    // has started, by which time all of it exists.
    // ---- The Monolith (src/monolith) --------------------------------
    // Stands on Vibe Island's lawn on the days the schedule picks the island,
    // and keeps the star skin on anyone it has touched, every day.
    const monolith = mountMonolith({
      host: "island",
      scene,
      container: canvas.parentElement ?? document.body,
      feet: () => player.position,
      groundAt: () => ISLAND_TOP,
      origin: { x: ISLAND_X, z: ISLAND_Z },
      avatar: () => pilotModel,
      canTouch: () => drivingKartRef.current < 0 && !activeMountRef.current,
    });

    const mayhem: Mayhem = createMayhem({
      scene,
      crashFx,
      smash: district.smash,
      traffic: district.traffic,
      boxes: district.boxes,
      blocked: () => blockedAt,
      pitch: BLOCK + STREET,
      half: (GRID * (BLOCK + STREET)) / 2,
      hand: modelHolder,
      // On the lawn across the south street, behind the arrival view.
      stallSpots: [[5.8, 0, 27.6], [-4.2, 0, 27.6], [6, 0, -6], [-6, 0, -6], [9, 0, 0]],
      // Dude Heaven's secret: the cops chill out there and have a root beer.
      haven: HAVEN,
      onHaven: () => toast("😎 The cops are chill at Dude Heaven", { description: "Heat's off. Grab a root beer with them." }),
      extraTargets: () => {
        const st = storyRef.current?.targets() ?? [];
        const rk = questsRef.current?.targets() ?? [];
        const sw = snowWarRef.current?.shotTargets() ?? [];
        const bu = bureauRef.current?.shotTargets() ?? [];
        return rk.length || sw.length || bu.length ? [...st, ...rk, ...sw, ...bu] : st;
      },
      onContact: (dx, dz, speed, byCop) => {
        const i = drivingKartRef.current;
        if (i >= 0) {
          const k = kartStates[i];
          hurtVehicle(i, "car", speed);
          if (byCop) {
            k.x += dx * 0.5;
            k.z += dz * 0.5;
            k.speed *= 0.55;
          } else {
            k.speed *= 0.7;
          }
          crashFx.kick(Math.min(0.6, speed / 35));
          soundsRef.current?.thud?.(Math.min(1, 0.4 + speed / 30));
        } else if (byCop) {
          bowlOver(dx, dz, speed);
        }
      },
      onSlip: (dx, dz, speed, driving) => {
        const i = drivingKartRef.current;
        if (driving) {
          if (i < 0) return;
          const k = kartStates[i];
          kartSlip.kart = k;
          kartSlip.t = 1.2;
          kartSlip.yaw = k.speed >= 0 ? k.yaw : k.yaw + Math.PI;
          kartSlip.spin = (Math.random() < 0.5 ? -1 : 1) * 5.5;
          soundsRef.current?.thud?.(0.35);
          return;
        }
        // On foot: feet go out from under you and you slide on along the way
        // you were running, low and fast, rather than flying up.
        const k = Math.min(1, speed / 9);
        vel.x = dx * (5 + speed * 0.8);
        vel.z = dz * (5 + speed * 0.8);
        vel.y = 2.5 + k * 1.5;
        onGround = false;
        coyoteTimer = 0;
        peakY = player.position.y;
        knockdown = 1.1;
        knockSpin = 0;
        knockAxis = Math.abs(dx) > Math.abs(dz) ? 1 : 0;
        soundsRef.current?.thud?.(0.4);
        setDance(null);
      },
      onBlast: (x, z, r) => {
        const d = Math.hypot(player.position.x - x, player.position.z - z);
        if (d > r) return;
        if (drivingKartRef.current >= 0) {
          hurtVehicle(drivingKartRef.current, "blast", 35 * (1 - d / r), true);
        } else if (Math.abs(player.position.y - 1) < 5) {
          bowlOver((player.position.x - x) / (d || 1), (player.position.z - z) / (d || 1), 14 * (1 - d / r) + 4);
        }
      },
      onBust: () => heistChase.bust(),
      onShot: (dmg) => {
        if (drivingKartRef.current >= 0) hurtVehicle(drivingKartRef.current, "blast", dmg * 1.4, true);
      },
      onDown: () => {
        // "Can die" mode: down you go, then you wake up outside the police
        // station with the slate wiped clean.
        if (drivingKartRef.current >= 0) exitKartRef.current?.();
        const a = Math.random() * Math.PI * 2;
        if (!activeMountRef.current) bowlOver(Math.cos(a), Math.sin(a), 10);
        soundsRef.current?.thud?.(1);
        // Out of a Vibe Royale match: the match shows where you placed, and
        // you stay where you fell to watch the rest.
        if (royaleRef.current?.down()) return;
        setDownFx(Date.now());
        window.setTimeout(() => {
          if (drivingKartRef.current >= 0 || activeMountRef.current || ridingBad !== null) return;
          const [gx, gz, gyaw] = hideouts.garage;
          player.position.set(gx + Math.sin(gyaw) * 6, 0.5, gz + Math.cos(gyaw) * 6);
          vel.set(0, 0, 0);
          peakY = player.position.y;
        }, 2200);
      },
      collapse: district.collapse,
      onChopper: (e) => {
        if (e === "up") {
          toast("🚁 Police chopper inbound", {
            description: "Five stars. It shoots, fires rockets, and its laser blows up the buildings around you. Shoot it down.",
          });
        } else {
          soundsRef.current?.fanfare?.();
          toast("💥 You shot down the police chopper", { description: "Another one is coming if you stay at five stars." });
        }
      },
      hideout: hideouts.hideout,
      lair: hideouts.lair,
      garage: hideouts.garage,
      parked: hideouts.parked,
      onBadDown: (left) => {
        toast("💥 A bad guy blew up", {
          description: left > 0 ? `${left} still on the loose.` : "That was the last one. Summon another from the hideout roof.",
        });
      },
      onHud: (h) => {
        mayhemSlotsRef.current = { owned: h.owned, gun: h.gun };
        setMayhemHud(h);
      },
      onPickup: (kind) => {
        soundsRef.current?.fanfare?.();
        toast(`${GUNS[kind].emoji} You found the ${GUNS[kind].label}`, {
          description: "Hold R (or Q) to fire, it aims for you, G to switch guns. Shooting in town brings the police.",
        });
      },
      boom: (x, z) => soundsRef.current?.boom?.(1, earshot(x, z, 160)),
    });
    mayhemCycleRef.current = () => mayhem.cycle();
    mayhemRef.current = mayhem;
    mayhem.setMortal(canDieRef.current);
    mayhem.setBought(ownedWeapons(getWardrobeState().owned));
    (window as unknown as Record<string, unknown>).__cityMayhem = mayhem;

    // ---- Vibe Royale: the battle royale. See src/city/royale/royale.ts ----
    const royale = createRoyale({
      scene,
      mayhem,
      mp: () => mpRef.current,
      blocked: () => blockedAt,
      pitch: BLOCK + STREET,
      half: (GRID * (BLOCK + STREET)) / 2,
      lowDetail: smallScreen,
      name: () => localStorage.getItem("city.playerName") ?? "pilot",
      drop: (x, y, z) => {
        if (drivingKartRef.current >= 0) exitKartRef.current?.();
        if (activeMountRef.current) mountActionRef.current?.(null);
        ridingBad = null;
        gunner = false;
        player.position.set(x, y, z);
        vel.set(0, 0, 0);
        onGround = false;
        peakY = y;
        camSnap = true;
      },
      sound: (k) => {
        const s = soundsRef.current;
        if (k === "win") s?.fanfare?.();
        else if (k === "go") s?.chime?.(5);
        else if (k === "loot") s?.chime?.(3);
        else if (k === "kill") s?.chime?.(6);
        else if (k === "tick") s?.chime?.(1);
        else if (k === "down") s?.thud?.(1);
      },
      say: (text, detail) => toast(text, detail ? { description: detail } : undefined),
      onInvite: (by, startsIn) => {
        toast(`🪂 ${by} opened Vibe Royale`, {
          description: `A battle royale across the city. Drops in ${startsIn} s.`,
          action: { label: "Join", onClick: () => royaleRef.current?.join() },
        });
      },
    });
    royaleRef.current = royale;
    (window as unknown as Record<string, unknown>).__cityRoyale = royale;

    // ---- Samurai bodyguards: see `src/city/bodyguards.ts` -----------------
    // Ordered about by the squad HUD, typed words and, when somebody presses
    // Talk, the Magician's voice session with the squad's own tool list.
    // On for everybody (🥷 Squad under More, or B); `?squad=off` turns it
    // off for a device. Bodies load only when somebody is first called.
    const squadApi: Bodyguards | null = squadEnabled() ? createBodyguards({
      scene,
      mayhem,
      crashFx,
      ground: (x, z, y) => collision.supportAt(x, z, y).height,
      blocked: blockedAt,
      sound: (kind) => {
        if (kind === "slash") soundsRef.current?.thud?.(0.25);
      },
    }) : null;
    setSquad(squadApi);
    (window as unknown as Record<string, unknown>).__citySquad = squadApi;

    // ---- Driving into the sea ------------------------------------------
    /**
     * Deep enough to drown a car. Below this you are fording a puddle at the
     * top of the beach, which should stay driveable — the shore shelves out
     * gently on purpose and a hard cutoff at the waterline would mean a kart
     * that dies the instant a wave washes over the sand.
     */
    const SINK_DEPTH = 1.6;
    /** Seconds from the hit to the driver bailing out. */
    const SINK_EJECT = 1.15;
    /** Seconds from the hit to a drowned kart being put back where it lives. */
    const SINK_RECOVER = 11;
    /** Seconds until the next audible bubble; see the note where it is used. */
    let bubbleSfx = 0;
    /** Have we announced the Deep on this descent? Re-arms when you leave. */
    let trenchGreeted = false;
    /**
     * How loud something at (x, z) should be, 0..1.
     *
     * `citySounds` has no panner and no listener — every sound is mixed
     * straight into one master gain — so distance is the caller's job, and
     * until now no caller did it. A kart sinking on the far side of the bay
     * bubbled in your ear at full volume for eleven seconds, which is what
     * "the water sound kept going after I left the water" actually was: not a
     * stuck filter, a wreck three hundred metres away that nobody had told the
     * audio engine about.
     *
     * Linear rather than inverse-square: this is a cartoon city, and a proper
     * physical falloff makes everything more than a few metres away inaudible,
     * which trades one wrong answer for a quieter one.
     */
    const earshot = (x: number, z: number, reach = 45) => {
      const d = Math.hypot(player.position.x - x, player.position.z - z);
      return THREE.MathUtils.clamp(1 - d / reach, 0, 1);
    };
    /** Eased nose-down angle per vehicle, written here, read by the mesh sync. */
    const kartPitchNow: number[] = kartStates.map(() => 0);
    const ease01 = (t: number) => {
      const x = THREE.MathUtils.clamp(t, 0, 1);
      return x * x * (3 - 2 * x);
    };

    /**
     * One vehicle, one frame, in or above the water.
     *
     * The whole reason this exists: `CollisionWorld` floors everything at y=0
     * so nothing can fall out of the world, and over open water that floor is
     * a phantom plate with no mesh under it. Every ground query a car makes
     * therefore answers "sea level, go ahead" — so before this, driving off
     * the quay put you on a two-tonne hovercraft, wheels spinning, crossing
     * the bay at thirty miles an hour on top of the waves. It is the loudest
     * remaining tell that the ocean is scenery.
     *
     * A sinking car opts out of that plate the same way a swimmer does, and
     * for the same reason.
     */
    const sinkTick = (k: (typeof kartStates)[number], i: number, dt: number) => {
      const seaTop = seaSurfaceAt(k.x, k.z, performance.now() * 0.001);
      const deep = waterDepthAt(k.x, k.z);

      if (k.sink === 0) {
        /**
         * Wading: in the water, not yet drowning.
         *
         * This whole branch is here because there used to be nothing between
         * the waterline and the sinking depth. You drove into the sea, the sea
         * ignored you completely for twenty metres, and then a wall of water
         * arrived out of nowhere — no first touch, no spray off the wheels,
         * no warning. The big splash was the ONLY splash, and it read as a
         * cutscene rather than as a consequence.
         *
         * The height test is doing real work: Vibe Island, Mars and the moons
         * all sit far offshore at their own altitudes, so `waterDepthAt` is
         * happily positive under all of them and a kart on the island lawn
         * would otherwise be permanently wading.
         */
        const atSeaLevel = k.y < seaTop + 0.6 && k.y > -40;
        if (atSeaLevel && deep > 0.1) {
          if (!k.wet) {
            k.wet = true;
            // The first touch. A quarter of the weight of the real thing, so
            // it reads as the moment the wheels find water rather than
            // stealing the plunge's thunder.
            const touch = Math.hypot(k.speed, k.vy);
            carSink.impact(k.x, seaTop, k.z, touch * 0.35);
            soundsRef.current?.splash?.(Math.min(0.6, 0.12 + touch / 55), earshot(k.x, k.z));
          }
          const truck = k.kind === "monster";
          // Eased, so rolling into the shallows is a settle and not a step.
          const wantWade = Math.min(deep, truck ? 2.4 : 1.2) * 0.5;
          k.wade += (wantWade - k.wade) * (1 - Math.pow(0.02, dt));
          carSink.wake(dt, k.x, seaTop, k.z, k.yaw, Math.abs(k.speed), deep, truck ? 1.45 : 0.55, truck ? 1.9 : 1);
          // Water is heavy. Wading scrubs speed off well before the depth
          // does anything, which is what makes the shallows feel like water
          // rather than like slightly damp road. Less so on 2 m tyres.
          k.speed *= Math.pow(Math.max(0.25, 1 - (deep / (truck ? 2.6 : 1)) * 0.5), dt);
        } else if (k.wet) {
          k.wet = false;
        }
        if (!k.wet && k.wade > 0) k.wade = Math.max(0, k.wade - dt * 1.5);
        // The monster truck fords: its axles are higher than a kart's roof.
        if (deep <= SINK_DEPTH * (k.kind === "monster" ? 1.8 : 1) || !atSeaLevel) return;
        k.sink = 1e-6;
        // Hand the settle over to the sink, which owns `y` from here.
        k.y -= k.wade;
        k.wade = 0;
        // Arriving fast is the whole joke, so the impact reads off the speed
        // it actually arrived with — forward and downward together, since
        // launching off a sea wall is mostly the second one.
        const hit = Math.hypot(k.speed, k.vy);
        // `carSink.impact` and nothing else. Firing the swimmer's `splash`
        // here as well seemed like free extra water and is not: it draws its
        // own four expanding rings on top of these two, and the six together
        // read as a bullseye painted on the sea. Its droplets are square
        // `Points` next to these soft ones, too. One effect, one look.
        carSink.impact(k.x, seaTop, k.z, hit);
        // And it does not survive the landing. Gated on arriving hard inside
        // `fireball`, so rolling gently off the sand gets a splash and keeps
        // its paint.
        carSink.fireball(k.x, seaTop, k.z, hit);
        soundsRef.current?.splash?.(Math.min(1, 0.5 + hit / 40), earshot(k.x, k.z));
        // The explosion is gated on the same speed the fireball is, so a
        // gentle roll-in gets a splash and no detonation to go with it.
        // A detonation carries further than a splash does.
        if (hit > 11) {
          soundsRef.current?.boom?.(Math.min(1, (hit - 11) / 20), earshot(k.x, k.z, 140));
        }
        // Nose-down and listing, rolled once so no two cars go down the same
        // way. Front-heavy: that is where the engine is.
        k.pitch = -(0.55 + Math.random() * 0.5);
        k.roll = (Math.random() - 0.5) * 0.7;
        // Punch it under. Two tonnes arriving at speed goes THROUGH the
        // surface and comes back up — without this the car sits dead level on
        // the water for the second it takes the flooding to ramp in, which is
        // the exact "driving on top of the sea" reading this replaced, just
        // briefer.
        k.vy = -(0.8 + Math.min(30, hit) * 0.1);
        return;
      }

      const prev = k.sink;
      k.sink += dt;

      /**
       * It keeps going. This is the line that decides where a car ends up.
       *
       * Killing the speed on impact is the obvious model and it puts every
       * car on the bottom at the exact spot it touched — which, because the
       * shore shelves gently on purpose, is always the shallowest water that
       * qualifies. Measured: a kart launched off the beach at 26 m/s stopped
       * dead and settled in 1.7 m, roof awash, technically sunk and reading
       * as a car parked in a puddle.
       *
       * Two tonnes at speed does not stop dead in water; it ploughs. So the
       * momentum carries, and it carries the car out down the shelf into
       * water deep enough to swallow it, which is both what happens and the
       * shot worth watching. Once it is dragging along the seabed the sand
       * takes the rest off it quickly.
       */
      const onBed = k.y <= -deep + 0.35;
      k.speed *= Math.pow(onBed ? 0.06 : 0.42, dt);
      k.x += Math.sin(k.yaw) * k.speed * dt;
      k.z += Math.cos(k.yaw) * k.speed * dt;

      /**
       * Plunge, bob, then go.
       *
       * A car does not sink the moment it lands and it does not sit on the
       * water either — it punches under, comes back up wallowing, and then
       * goes as the cabin fills. That middle beat is most of what makes the
       * sink read as something heavy rather than as an object being deleted
       * downward, and the recovery from the plunge is what makes it read as
       * floating rather than as hovering.
       *
       * So: buoyancy holds it just under the surface and FADES as it floods,
       * while the flooding rate takes over. The two crossing is the moment it
       * stops being a car in the water and starts being a wreck.
       */
      const flood = ease01((k.sink - 0.15) / 1.5);
      const lift = (1 - flood) * THREE.MathUtils.clamp((seaTop - 0.35 - k.y) * 5.5, -2.5, 7);
      const wantVy = lift - 3.4 * flood;
      k.vy += (wantVy - k.vy) * (1 - Math.pow(0.02, dt));
      k.y += k.vy * dt;

      // Down to the seabed, and no further. `waterDepthAt` is analytic and
      // keeps descending forever; the mesh under it does not, but out here it
      // now goes far enough to be the thing you land on.
      const bed = -deep;
      const settled = k.y <= bed + 0.2;
      if (settled) {
        k.y = bed + 0.2;
        k.vy = 0;
      }

      // Nose over. It starts the moment the front end digs in and holds
      // whatever attitude it settled into; `k.pitch` and `k.roll` were rolled
      // once at entry and are not re-randomised, or it would shimmy all the
      // way to the bottom.
      kartPitchNow[i] = k.pitch * ease01(k.sink / 1.6);

      // Air leaving it: hard at first, a trickle once it is on the bottom.
      // Emitted from below the waterline whatever the car is doing — while it
      // is still bobbing, `k.y + 0.5` is in the air, and bubbles born above
      // the sea are just white dots hanging over it.
      const rate = settled ? 5 : 34 * Math.exp(-k.sink * 0.35) + 6;
      if (k.sink < SINK_RECOVER) {
        carSink.bubble(dt, k.x, Math.min(k.y + 0.5, seaTop - 0.35), k.z, rate);
        /**
         * And you can hear them, at a small fraction of the visual rate.
         *
         * One sound per bubble would be thirty oscillators a second, which is
         * not a wreck venting air, it is a kettle. A few a second reads as the
         * same event and leaves room to hear anything else.
         */
        bubbleSfx -= dt;
        if (bubbleSfx <= 0) {
          soundsRef.current?.bubble?.(earshot(k.x, k.z, 28));
          bubbleSfx = 0.16 + Math.random() * 0.24;
        }
      }

      // Get out. Crossing the threshold once, not every frame after it.
      if (prev < SINK_EJECT && k.sink >= SINK_EJECT && drivingKartRef.current === i) {
        drivingKartRef.current = -1;
        setDrivingKart(-1);
        // Pushed off the roof and into the water, where swimming takes over.
        // Deliberately NOT `exitKartRef`: that releases a commandeered city
        // car back to the traffic fleet, which teleports it to the nearest
        // lane — so the car you just drowned reappears, dry, on the road,
        // while you are still watching the bubbles.
        player.position.set(k.x + Math.cos(k.yaw) * 1.4, seaTop + 0.2, k.z - Math.sin(k.yaw) * 1.4);
        vel.set(0, 1.5, 0);
        onGround = false;
        splash.burst(player.position.x, seaTop, player.position.z, 0.5);
      }

      // Give it back. A world that permanently loses one of its two karts to
      // the bay every time somebody tries this is a world that runs out of
      // karts, and the fix a player would reach for — swimming down to push
      // it home — is not a thing you can do.
      /**
       * Wait until nobody is watching, then put it back.
       *
       * The recovery is a teleport, and a kart that blinks out of existence
       * three metres in front of a player treading water over it is worse
       * than the problem it solves. So it needs both the timer AND some
       * distance — with a hard deadline, because "nobody is watching" is a
       * condition a player can hold false indefinitely by floating there, and
       * a kart that never comes back is the thing this exists to prevent.
       */
      const watcher = Math.hypot(player.position.x - k.x, player.position.z - k.z);
      if (k.sink >= SINK_RECOVER && (watcher > 30 || k.sink >= SINK_RECOVER * 3)) {
        k.sink = 0;
        k.wet = false;
        k.speed = 0;
        k.vy = 0;
        k.steer = 0;
        k.pitch = 0;
        k.roll = 0;
        kartPitchNow[i] = 0;
        if (k.ride >= 0) {
          // A city car rejoins the traffic fleet on its own, which snaps it to
          // the nearest lane — exactly the recovery this needs, for free.
          district.traffic.release(k.ride);
          k.ride = -1;
        } else if (k.home) {
          k.x = k.home.x;
          k.y = k.home.y;
          k.z = k.home.z;
          k.yaw = k.home.yaw;
        }
        return;
      }
    };

    // ---- Damage ---------------------------------------------------------
    /**
     * One hit on one of our vehicles. `surface` and `speed` decide the cost
     * (`impactDamage`); a short cooldown makes one scrape one hit rather than
     * one hit per frame of contact. Furniture passes `ignoreCool`, because
     * ploughing a row of three trees is three trees.
     */
    const hurtVehicle = (i: number, surface: ImpactSurface, speed: number, ignoreCool = false) => {
      if (i < 0) return;
      const k = kartStates[i];
      if (k.wreck > 0 || k.sink > 0) return;
      if (!ignoreCool && k.dmgCool > 0) return;
      const d = impactDamage(k.kind, surface, speed);
      if (d <= 0) return;
      k.hp = Math.max(0, k.hp - d);
      if (!ignoreCool) k.dmgCool = 0.25;
      if (i === drivingKartRef.current) setDriveHp(Math.round(k.hp));
      if (k.hp <= 0) blowUp(i);
    };
    /** The mower's answer to anything it touches: chew it up, keep going. */
    const shredFx = (x: number, y: number, z: number, fx: number, fz: number) => {
      crashFx.debris(x, y + 0.4, z, 6, 0x6fbf5a, 6);
      crashFx.debris(x, y + 0.5, z, 4, 0xb8bcc2, 8);
      crashFx.sparks(x, y + 0.5, z, fx, fz, 10);
      crashFx.leaves(x, y + 1, z, 8);
    };
    const wallHit = (k: (typeof kartStates)[number], impact: number) => {
      if (k.kind === "mower") {
        if (impact > 1) {
          shredFx(k.x + Math.sin(k.yaw) * 1.4, k.y, k.z + Math.cos(k.yaw) * 1.4, -Math.sin(k.yaw), -Math.cos(k.yaw));
          crashFx.kick(0.05);
        }
        return;
      }
      {
        const fx = Math.sin(k.yaw) * Math.sign(k.speed || 1);
        const fz = Math.cos(k.yaw) * Math.sign(k.speed || 1);
        const reach = VEHICLES[k.kind].reach + 0.6;
        if (mayhem.wall(k.x + fx * reach, k.y, k.z + fz * reach, impact, fx, fz)) {
          hurtVehicle(kartStates.indexOf(k), "blast", 18, true);
        }
      }
      if (impact > 12 && kartStates.indexOf(k) === drivingKartRef.current && k.dmgCool <= 0) {
        countActivity("city", "car_crash");
      }
      if (impact > 5) {
        const fx = Math.sin(k.yaw);
        const fz = Math.cos(k.yaw);
        crashFx.sparks(k.x + fx * 1.2, k.y + 0.6, k.z + fz * 1.2, -fx, -fz, 6 + Math.round(impact / 2));
        crashFx.kick(Math.min(0.6, impact / 40));
        soundsRef.current?.thud?.(Math.min(1, 0.3 + impact / 30));
      }
      hurtVehicle(kartStates.indexOf(k), "wall", impact);
    };
    /**
     * Out of health: it goes up, you go flying, and so does everything near it.
     *
     * A city car stays behind as a burnt-out wreck in the fleet until it is
     * towed; the go-karts, the truck and the Comet lie upside down and
     * smoking where they landed, then reappear at their spot once you are out
     * of sight of them.
     */
    function blowUp(i: number) {
      const k = kartStates[i];
      if (k.wreck > 0) return;
      const spec = VEHICLES[k.kind];
      const { x, y, z } = k;
      crashFx.explode(x, y + 0.8, z, k.kind === "monster" ? 1.7 : 1.3, spec.paint);
      soundsRef.current?.boom?.(1, earshot(x, z, 160));
      district.traffic.blast(x, z, 11, 18);
      district.smash.blast(x, z, 9, 16);
      mayhem.ignite(x, z, 14);
      if (drivingKartRef.current === i) countActivity("city", "car_explode");
      if (drivingKartRef.current === i) mayhem.crime(1);
      if (drivingKartRef.current === i) {
        drivingKartRef.current = -1;
        setDrivingKart(-1);
        player.position.set(x - Math.cos(k.yaw) * 1.8, y + 1.2, z + Math.sin(k.yaw) * 1.8);
        const a = Math.random() * Math.PI * 2;
        bowlOver(Math.cos(a), Math.sin(a), 15);
        toast("💥 Wrecked!", {
          description: k.ride >= 0
            ? "That car is toast. Grab another one."
            : `Your ${spec.label} exploded. It will be back at its spot soon.`,
        });
      }
      if (k.ride >= 0) {
        // Handed to the fleet as a burning wreck, right where it stands.
        district.traffic.detonate(k.ride, k.yaw + Math.PI);
        k.ride = -1;
        k.hp = MAX_HEALTH;
        k.speed = 0;
        return;
      }
      k.wreck = 1e-3;
      k.hp = 0;
      k.flip = 0;
      k.vy = 9;
      k.speed *= 0.3;
      if (k.mesh) scorch(k.mesh.group, true);
    }

    // ---- Simulation state ---------------------------------------------
    const vel = new THREE.Vector3();
    let onGround = true;
    let prevJetInput = false;
    let coyoteTimer = 0; // grace window so jumping just after leaving ground feels right
    let wallJumpUsed = false; // one parkour wall-jump per air phase
    let spaceportNight: boolean | null = null;
    let peakY = 0; // highest Y reached this air phase, for fall-damage

    // ---- Voice characters' powers (src/city/folk/voiceCall.ts) ----------
    // Nimbus, on Vibe Island's plaza, is an ElevenLabs voice agent whose
    // client tools land here. All of it is this device only: the sky is NOT
    // written to world_settings, unlike the sky button, so one chatty visitor
    // cannot flip the whole lobby to night.
    // ---- 🗺️ Live map feed: where you are, where everybody else's ghost is,
    // and a hop to a friend. Reads what multiplayer already draws, so the map
    // adds nothing to the Realtime budget.
    {
      const fwd = new THREE.Vector3();
      liveMapRef.current = {
        me: () => {
          camera.getWorldDirection(fwd);
          return { x: player.position.x, y: player.position.y, z: player.position.z, fx: fwd.x, fz: fwd.z };
        },
        peers: () => mp.mapPeers(),
        places: () => [
          ...listPOIs("landmark").map((p) => ({ name: p.name, x: p.position.x, z: p.position.z, y: p.position.y })),
          ...SEA_ISLANDS.filter((i) => !listPOIs("landmark").some((p) => Math.hypot(p.position.x - i.x, p.position.z - i.z) < i.r))
            .map((i) => ({ name: i.name, x: i.x, z: i.z, y: 0 })),
        ],
        boxes: () => boxes,
        goTo: (id) => {
          if (drivingKartRef.current >= 0 || angelJets.flying() || airport.flying() || activeMountRef.current) {
            return { ok: false, reason: "Hop out of your ride first" };
          }
          const p = mp.mapPeers().find((q) => q.id === id);
          if (!p) return { ok: false, reason: "They just left" };
          const [x, z] = besideSpot(p.x, p.z, player.position.x, player.position.z);
          arrivalStart = 0;
          player.position.set(x, p.y + 1.5, z);
          vel.set(0, 0, 0);
          onGround = false;
          peakY = player.position.y;
          camSnap = true;
          soundsRef.current?.chime(7);
          return { ok: true };
        },
        // The flying car is pinned so nobody has to hunt for it (Jack, Dec 9).
        pins: () => {
          const out = [
            { key: "roadster", icon: "🚗", label: "Flying car", x: TURNTABLE_AT.x, z: TURNTABLE_AT.z },
            { key: "replay", icon: "🏗️", label: "Build Replay", x: replay.entrance.x, z: replay.entrance.z },
          ];
          // Tonight's show, while the call is out and it is on.
          const nc = nightly.clock();
          if (nc.phase === "call" || nc.phase === "show") {
            const sp = nightlySpots[nc.kind];
            out.push({ key: "nightly", icon: "🌙", label: `Tonight: ${nc.def.title}`, x: sp.fx, z: sp.fz });
          }
          return out;
        },
        goPin: (key) => {
          if (key === "replay") {
            if (drivingKartRef.current >= 0 || activeMountRef.current) return { ok: false, reason: "Hop out of your ride first" };
            arrivalStart = 0;
            replaySpawnRef.current?.();
            camSnap = true;
            soundsRef.current?.chime(7);
            return { ok: true };
          }
          if (key === "nightly") {
            if (drivingKartRef.current >= 0 || angelJets.flying() || airport.flying() || activeMountRef.current) {
              return { ok: false, reason: "Hop out of your ride first" };
            }
            arrivalStart = 0;
            nightlyGoRef.current?.();
            return { ok: true };
          }
          if (key !== "roadster") return { ok: false };
          if (drivingKartRef.current >= 0 || angelJets.flying() || airport.flying() || activeMountRef.current || roadster.driving()) {
            return { ok: false, reason: "Hop out of your ride first" };
          }
          arrivalStart = 0;
          roadsterSpawnRef.current?.();
          camSnap = true;
          soundsRef.current?.chime(7);
          return { ok: true };
        },
      };
      (window as unknown as Record<string, unknown>).__cityLiveMap = liveMapRef.current;
    }
    // ---- Ask Vibey's "you are here" (src/lib/vibeSpot.ts): the nearest
    // named place and where you stand, worked out only when the panel asks.
    const offVibeySpot = provideSpot("city", () => {
      const me = liveMapRef.current?.me();
      if (!me) return null;
      let best = "";
      let bestD = Infinity;
      for (const p of liveMapRef.current?.places() ?? []) {
        const d = Math.hypot(p.x - me.x, p.z - me.z);
        if (d < bestD) {
          bestD = d;
          best = p.name;
        }
      }
      const at = `x ${Math.round(me.x)}, y ${Math.round(me.y)}, z ${Math.round(me.z)}`;
      if (!best) return `standing at ${at}`;
      const near = bestD < 25 ? `at ${best}` : `${Math.round(bestD)} m from ${best}`;
      return `${near} (${at})${me.y > 30 ? ", up in the air" : ""}`;
    });
    // ---- Back from a surprise reload: stand where you were standing.
    {
      const note = resumeRef.current;
      if (note && typeof note.x === "number" && typeof note.y === "number" && typeof note.z === "number") {
        player.position.set(note.x, note.y + 0.6, note.z);
        vel.set(0, 0, 0);
        onGround = false;
        peakY = player.position.y;
        arrivalStart = 0;
        camSnap = true;
      }
    }
    // ---- 🎟️ `?near=<auth user id>`: an event invite (/party) lands a guest
    // beside the host. Waits for the host's ghost to show up on the live
    // map, then does exactly what "Go to them" does. Gives up quietly after
    // two minutes, and stops the moment you go anywhere else on purpose.
    let nearTimer = 0;
    const nearId = new URLSearchParams(window.location.search).get("near");
    if (nearId && /^[0-9a-f-]{36}$/i.test(nearId)) {
      const started = Date.now();
      let tries = 0;
      nearTimer = window.setInterval(() => {
        const feed = liveMapRef.current;
        if (!feed || Date.now() - started > 120_000 || ++tries > 120) {
          window.clearInterval(nearTimer);
          return;
        }
        if (Date.now() - started < 3000) return; // let the arrival settle first
        const host = mp.mapPeers().find((p) => p.userId === nearId);
        if (!host) return;
        const r = feed.goTo(host.id);
        if (r.ok) {
          window.clearInterval(nearTimer);
          toast(`You're next to ${host.name}`);
        }
      }, 1000);
    }

    setGuideWorld({
      setSky: (look) => {
        // This device only, and only until the next real change or half an
        // hour; then SF's sky again.
        showSkyRef.current(look, { holdUntil: holdUntil(Date.now()), fade: 3 });
      },
      setWeather: (kind) => {
        setWeatherRef.current?.(kind);
        shareWeather(kind);
      },
      airshow: () => angelJets.dev.airshow(),
      places: () => ["Vibe Island (the lobby, where you arrived)", ...listPOIs("landmark").map((p) => p.name)],
      goTo: (place) => {
        if (drivingKartRef.current >= 0 || angelJets.flying() || airport.flying() || activeMountRef.current) {
          return { ok: false, reason: "the player is driving or flying, ask them to hop out first" };
        }
        const q = place.toLowerCase();
        let to: THREE.Vector3;
        let name: string;
        if (/lobby|home|spawn|vibe island|back|nimbus|plaza/.test(q) && !/ground|city plaza/.test(q)) {
          to = new THREE.Vector3(ISLAND_X + SPAWN.x, ISLAND_TOP + 0.4, ISLAND_Z + SPAWN.z);
          name = "Vibe Island, back on the lobby plaza";
        } else {
          const poi = findPOI(q);
          if (!poi) return { ok: false, reason: `no place called "${place}". Call list_places for the real names` };
          to = poi.position.clone();
          to.y += 1.5;
          name = poi.name;
        }
        arrivalStart = 0;
        player.position.copy(to);
        vel.set(0, 0, 0);
        onGround = false;
        peakY = to.y;
        camSnap = true;
        soundsRef.current?.chime(7);
        return { ok: true, name };
      },
      status: () => ({
        sky: skyLookRef.current,
        weather: weatherRef.current?.get() ?? "clear",
        playerName: localStorage.getItem("city.playerName") || "friend",
      }),
      say: (id, text) => folk.say(id, text),
      talk: (id, level) => folk.talk(id, level),
    });
    // Dev hook: run Nimbus's tools exactly as a spoken request would.
    (window as unknown as Record<string, unknown>).__cityVoice = { tools: guideTools, state: () => voiceCall.get(), talk: (l: number) => folk.talk("nimbus", l) };
    /**
     * Seconds left of being bowled over by a car.
     *
     * While this is running you have no steering — you are a body that has
     * been hit, not a pedestrian who has decided to travel in that direction —
     * and the model tumbles. It runs out on its own; there is no getting-up
     * animation to wait for and nothing here can kill you.
     */
    let knockdown = 0;
    /** Tumble angle, so the avatar rolls rather than skidding upright. */
    let knockSpin = 0;
    let knockAxis = 0;
    /**
     * Registered here rather than where the district is built, because it
     * needs `vel` and `onGround` and those are declared with the rest of the
     * simulation state, a couple of thousand lines further down the file than
     * the scenery.
     */
    district.traffic.onPlayerHit((dx, dz, speed) => {
      // Not while you are in something. Being launched out of a car you are
      // driving because that car got rear-ended is a different feature and a
      // much more annoying one.
      if (drivingKartRef.current >= 0 || riding || swinging || ridingBad !== null) return;
      bowlOver(dx, dz, speed);
    });
    /** Sent flying: by a car, or by your own car exploding under you. */
    function bowlOver(dx: number, dz: number, speed: number) {
      const k = Math.min(1, speed / 13);
      // Sent the way the car was going, mostly, plus enough lift to leave the
      // ground — a pedestrian who slides along the tarmac reads as a physics
      // bug and one who goes over the bonnet reads as a consequence.
      vel.x = dx * (7 + speed * 0.9);
      vel.z = dz * (7 + speed * 0.9);
      vel.y = 5.5 + k * 4;
      onGround = false;
      coyoteTimer = 0;
      peakY = player.position.y;
      knockdown = 1.5 + k * 0.6;
      knockSpin = 0;
      // Tumble about whichever axis is across the direction of travel, so the
      // roll is over the bonnet rather than around the spine.
      knockAxis = Math.abs(dx) > Math.abs(dz) ? 1 : 0;
      soundsRef.current?.thud?.(Math.min(1, 0.5 + speed / 26));
      setDance(null);
    }
    /*
     * Bots crashing on their own: into buildings, furniture, each other, and
     * sometimes all the way to an explosion. The fleet only reports it; what
     * it looks and sounds like is decided here.
     */
    district.traffic.onCrash((e) => {
      const near = earshot(e.x, e.z, 70);
      switch (e.kind) {
        case "explode": {
          crashFx.explode(e.x, e.y, e.z, 1.1, 0x9aa2ab);
          mayhem.ignite(e.x, e.z, 12);
          soundsRef.current?.boom?.(0.9, earshot(e.x, e.z, 160));
          crashFx.kick(0.7 * earshot(e.x, e.z, 60));
          // Standing next to one is a bad idea.
          const d = Math.hypot(player.position.x - e.x, player.position.z - e.z);
          if (d < 7 && drivingKartRef.current < 0 && Math.abs(player.position.y - e.y) < 4) {
            bowlOver((player.position.x - e.x) / (d || 1), (player.position.z - e.z) / (d || 1), 14 * (1 - d / 7) + 4);
          } else if (d < 9 && drivingKartRef.current >= 0) {
            hurtVehicle(drivingKartRef.current, "blast", 30 * (1 - d / 9), true);
          }
          break;
        }
        case "car":
        case "wall":
          if (near > 0) {
            crashFx.sparks(e.x, e.y, e.z, 0, 0, 6 + Math.round(e.strength / 2));
            if (e.strength > 9) crashFx.debris(e.x, e.y, e.z, 3, 0x9aa2ab, 5);
            soundsRef.current?.thud?.(Math.min(1, 0.25 + e.strength / 30) * near);
          }
          break;
        case "prop":
          if (near > 0) {
            if (e.prop === "tree") crashFx.leaves(e.x, 3.5, e.z, 18);
            else crashFx.sparks(e.x, 1, e.z, 0, 0, 8);
            soundsRef.current?.thud?.(0.35 * near);
          }
          break;
        case "crush":
          crashFx.debris(e.x, e.y, e.z, 6, 0x9aa2ab, 4);
          break;
        case "skid":
          break;
      }
    });
    let ridingZeppelin = false; // standing on the circling zeppelin's deck
    let zeppelinToastShown = false;
    let zeppelinPilotToastShown = false;
    // Take / release the helm. Declared as a function so the keydown
    // handler above can call it (declarations hoist within the effect).
    function setZepPilotMode(on: boolean) {
      if (zepPilotRef.current === on) return;
      zepPilotRef.current = on;
      skyIslands.zeppelin.piloted = on;
      if (!on) skyIslands.zeppelin.control.throttle = 0;
      setZepMode(on ? "piloting" : ridingZeppelin ? "aboard" : "off");
      if (on && !zeppelinPilotToastShown) {
        zeppelinPilotToastShown = true;
        toast("🎈 You have the helm", {
          description: "W/S throttle · A/D rudder · Space up · C down · P to let go.",
        });
      }
    }
    zepHelmRef.current = setZepPilotMode;
    mountActionRef.current = (kind) => {
      if (kind && (drivingKartRef.current >= 0 || undergroundActiveRef.current || riding || swinging)) return;
      if (kind === null) {
        const was = activeMountRef.current;
        if (was === "helicopter" && mountFlight) {
          // It sets down where you are and waits there, rotor winding down.
          const f = mountFlight;
          const floor = Math.max(0, supportHeightAt(f.x, f.z, f.y));
          activeMountRef.current = null; setMountKind(null);
          mountFlight = null; skyTagRef.current = false; setSkyTagOn(false);
          flyingHeli.pose = { x: f.x, y: floor + 0.6, z: f.z, yaw: f.yaw, bank: 0, flap: false };
          parkedHelis.add(flyingHeli);
          vel.set(0, 0, 0);
          player.position.set(f.x + Math.cos(f.yaw) * 2.6, floor + 0.1, f.z - Math.sin(f.yaw) * 2.6);
          peakY = player.position.y; camSnap = true;
          return;
        }
        if (was === "turkey" && mountFlight) {
          // The turkey stays where you get off it, like a car, rather than
          // flying home: hop off in the town and it waits for you there.
          const f = mountFlight;
          const floor = Math.max(0, supportHeightAt(f.x, f.z, f.y));
          activeMountRef.current = null; setMountKind(null);
          mountFlight = null; skyTagRef.current = false; setSkyTagOn(false);
          turkey.pose = { x: f.x, y: floor + 2.5, z: f.z, yaw: f.yaw, bank: 0, flap: false };
          turkey.group.visible = thanksRef.current;
          vel.set(0, 0, 0);
          player.position.set(f.x + Math.cos(f.yaw) * 3, floor + 0.1, f.z - Math.sin(f.yaw) * 3);
          peakY = player.position.y; camSnap = true;
          return;
        }
        activeMountRef.current = null; setMountKind(null);
        mountFlight = null; skyTagRef.current = false; setSkyTagOn(false);
        pegasus.pose = { ...PEGASUS_REST };
        const dv = dragonPoseAt(dragonClock(), DRAGON_HOME);
        dragon.pose = dv.pose;
        vel.set(0, 0, 0);
        // Off the dragon while it is visiting the carrier: you land beside it on the deck.
        if (was === "dragon" && dv.where === "carrier") player.position.set(CARRIER_PERCH.x + 6, CARRIER_PERCH.y - 2.4, CARRIER_PERCH.z + 8);
        else player.position.set(ISLAND_X+8, ISLAND_TOP+0.1, ISLAND_Z+6);
        peakY=player.position.y; camSnap=true;
        return;
      }
      arrivalStart=0; setZepPilotMode(false); setDance(null);
      const creature = creatureOf(kind);
      const near = player.position.distanceTo(creature.body.position) < 7;
      const base = near ? creature.body.position : player.position;
      // The turkey can be left anywhere, so it takes off from where it stands;
      // the other two only ever wait on the island.
      // The dragon visiting the carrier takes off from the deck, not the island's height.
      const fromDeck = kind === "dragon" && near && dragonWhere === "carrier";
      const startY = kind === "turkey" || kind === "helicopter" || fromDeck ? base.y + (fromDeck ? 2 : 0) : Math.max(base.y, ISLAND_TOP + 2.5);
      const startYaw = kind === "helicopter" ? (flyingHeli.pose?.yaw ?? flyingHeli.body.rotation.y) : camYaw + Math.PI;
      mountFlight={x:base.x,y:startY,z:base.z,yaw:startYaw,speed:kind === "turkey" ? 10 : kind === "helicopter" ? 0 : 22,lift:0,bank:0};
      if (kind === "helicopter" && !toldHeli) {
        toldHeli = true;
        toast("🚁 Helicopter", { description: "W/S forward and back, A/D turn, Space to climb, C to come down. F to land and hop out." });
      }
      if (kind === "turkey") soundsRef.current?.gobble();
      activeMountRef.current=kind; setMountKind(kind);
      player.position.set(mountFlight.x,mountFlight.y+MOUNT_SEAT,mountFlight.z);
      camDist=Math.max(camDist,12); camPitch=0.18; camSnap=true; vel.set(0,0,0);
    };
    cruiseFly = () => {
      if (activeMountRef.current) return;
      flyingHeli = yachtHeli;
      mountActionRef.current?.("helicopter");
    };
    // Cloud Kingdom: launches and cloud-trampoline bounces briefly lift
    // the vertical speed cap so you can actually reach the sky.
    let superBounceUntil = 0;

    /**
     * Swimming.
     *
     * Entering is a hysteresis band rather than a threshold: swim from 1.1 m of
     * water, stand up again at 0.85 m. One number for both and you get a
     * stutter every time the swell lifts and drops you across it, which on a
     * beach with a 30 cm swash is most of the shoreline most of the time.
     *
     * The sea is not part of the collision world — `CollisionWorld` floors
     * everything at y=0 so nobody can fall out of the world, and over water
     * that means standing on it. Rather than make the ocean solid for karts,
     * NPCs and everything else that queries support, the swimmer opts out of
     * that floor locally and is held up by buoyancy instead.
     */
    const SWIM_IN = 1.1;
    const SWIM_OUT = 0.85;
    let swimming = false;
    // Set each frame while a Flipper animal carries you: the body's whole turn.
    let flipQuat: THREE.Quaternion | null = null;
    let swimWeight = 0;
    let swimProne = 0;
    /* Up on the jetpack since you last stood on something. Tapping Space to
       hover used to swap the body between idle (thrusting) and the Jump clip
       (not thrusting) on every tap, and the Jump clip lifts the whole body
       about a metre off its own jetpack, so the witch popped up and down out
       of her pack several times a second (Jack's recording, Dec 4 2026). Once
       you have used the jetpack you just hang in the air, standing tall,
       until you land. */
    let jetAloft = false;
    /** What the walker last stood over, for Glitch Guard's altitude relief. */
    let groundBelow = 0;
    /** DEV-only synthetic forward input; see `__citySwim`. */
    let devForward = 0;
    /** DEV-only frozen stroke phase; see `__citySwimPose`. */
    let devSwimPose: { phase: number; speed: number } | null = null;
    /**
     * DEV-only held dive, 0..1; see `__cityDive`.
     *
     * Diving is normally driven BY the camera aim, which means a harness can
     * never dive and look up at the same time — levelling the camera to shoot
     * Snell's window cancels the dive that put you under it, and you surface
     * mid-shot. This decouples the two for measurement only.
     */
    let devDive: number | null = null;
    /**
     * DEV-only held throttle for a kart; see `__cityDrive`.
     *
     * The sibling of `devForward` for swimming, and there for the same reason:
     * a harness pressing a real W key has to win a race against the keypress
     * actually arriving, and it lost. The kart was placed doing 26 m/s,
     * coasted for the second it took the key to land, and hit the water at 3 —
     * which made the impact look like it was not scaling with speed, when what
     * was broken was the measurement.
     */
    let devThrottle: number | null = null;
    /** Dev only: skip drawing so a harness can step the simulation at speed. */
    let devSkipRender = false;
    let swimKickTimer = 0;
    /**
     * Stroke phase, in cycles, ACCUMULATED — never derived from the clock.
     *
     * See the note on `SwimInput.phase`: a phase computed as clock x rate
     * teleports every time the rate changes, and the rate follows speed, which
     * follows the waves and the stick. It kept the pose valid and made the
     * motion nonsense.
     */
    let swimPhase = 0;
    /**
     * Speed, smoothed. It feeds how prone the body is, so raw speed makes a
     * swimmer pitch up and down every time a wave takes the edge off them.
     */
    let swimSpeedEased = 0;
    /**
     * How hard the swimmer is currently diving, 0..1, eased.
     *
     * There is no dive BUTTON. You aim the camera down and swim forward, which
     * is the gesture people already try, and it is reversible without thinking
     * about it: level the camera off and buoyancy — which is never switched
     * off, only turned down — floats you back up. That last part is the whole
     * safety argument for having no air meter. Nobody can get stuck down there
     * by letting go of the controls.
     */
    let diveEased = 0;
    /** How hard the swimmer is holding depth, 0..1, eased. See the glide note. */
    let glideEased = 0;
    const swimPose = createDancePose();
    let lastRebelShot = 0; // KeyF autofire cooldown
    const starRay = new THREE.Raycaster();
    const starNdc = new THREE.Vector2();
    let modelYaw = 0;
    let lastTime = performance.now();
    let riding = false; // on the zipline
    let zipAngle = 0;
    let zipSpeed = ZIP_SPEED;
    let swinging = false; // on the swing
    /** The bad guy whose roof you are on, by id. See `mayhem.ts`. */
    let ridingBad: number | null = null;
    let nearBadNow: number | null = null;
    let atHideout = false;
    /** Riding inside the car as its back-seat gunner, in first person. */
    let gunner = false;
    /** His car's heading last frame, so the view turns with the car. */
    let gunnerCarYaw = 0;
    let nearRideButton = false;
    const RIDE_BUTTON = hideouts.rideButton;
    /** Where the gunner sits: the back seat, a little behind the middle. */
    const gunnerSeat = (s: { x: number; z: number; yaw: number }) => ({
      x: s.x - Math.sin(s.yaw) * 0.85,
      y: 0.3,
      z: s.z - Math.cos(s.yaw) * 0.85,
    });
    badSummonRef.current = () => {
      const r = mayhem.summon();
      if (r === "ok") {
        soundsRef.current?.thud?.(0.6);
        toast("🦹 A bad guy is on the loose", {
          description: "He just tore out of the warehouse in an orange car, and the police are already after him. Catch up and press F to ride on his roof, or hit the red button inside the warehouse to ride shotgun.",
        });
      } else if (r === "full") {
        toast("🦹 Three bad guys are already out there", { description: "Wait for one of them to blow up." });
      } else {
        toast("No cars nearby to steal", { description: "Try again in a moment." });
      }
    };
    rideButtonRef.current = () => {
      if (ridingBad !== null || drivingKartRef.current >= 0 || activeMountRef.current) return;
      const id = mayhem.board(player.position.x, player.position.z);
      const s = id === null ? null : mayhem.seat(id);
      if (id === null || !s) {
        toast("🔴 Nobody to ride with", { description: "Try again in a moment." });
        return;
      }
      soundsRef.current?.thud?.(0.6);
      ridingBad = id;
      gunner = true;
      gunnerCarYaw = s.yaw;
      // Facing out of the back window to start with.
      camYaw = s.yaw;
      camPitch = 0.05;
      mayhem.crime(1);
      toast("🔴 You're riding shotgun", {
        description: isTouch
          ? "Drag to aim out of the back window and hold the fire button. Hop out when you've had enough."
          : "Drag to aim out of the back window, hold R or Q to shoot at the police. F hops out.",
      });
    };
    badRideRef.current = () => {
      if (ridingBad !== null) {
        const s = mayhem.seat(ridingBad);
        ridingBad = null;
        gunner = false;
        // Off the side, carrying the car's speed.
        if (s) {
          const rx = Math.cos(s.yaw);
          const rz = -Math.sin(s.yaw);
          player.position.set(s.x + rx * 2.2, s.y + 0.4, s.z + rz * 2.2);
          vel.set(Math.sin(s.yaw) * s.speed * 0.5 + rx * 3, 4, Math.cos(s.yaw) * s.speed * 0.5 + rz * 3);
        }
        onGround = false;
        return;
      }
      if (nearBadNow === null || drivingKartRef.current >= 0 || activeMountRef.current) return;
      ridingBad = nearBadNow;
      mayhem.crime(1);
      toast("🦹 You're riding with a bad guy", {
        description: "Hold R or Q to shoot from the roof. F or Space hops off. If his car blows up, so do you.",
      });
    };
    let rainbowOn = false; // secret star found
    let discoUntil = 0; // "vibe" typed → plaza disco
    applyRemoteBump = (x, y, z, dirX, dirZ, speed) => {
      const pos = player.position;
      if (Math.abs(pos.y - y) > 2.6) return;
      const dx = pos.x - x;
      const dz = pos.z - z;
      if (dx * dx + dz * dz > 1.75 * 1.75) return;
      const shove = Math.min(10, 2.8 + speed * 0.32);
      vel.x += dirX * shove;
      vel.z += dirZ * shove;
    };
    const zip = island.zipline;

    zipGrabRef.current = () => {
      if (riding) {
        riding = false;
        return;
      }
      zipAngle = Math.atan2(player.position.z - zip.z, player.position.x - zip.x);
      zipSpeed = ZIP_SPEED;
      riding = true;
      onGround = false;
    };
    swingGrabRef.current = () => {
      if (swinging) {
        swinging = false;
        // Hop off with a gentle forward nudge in the swing's direction.
        const a = island.swingAngle();
        vel.set(0, 4, Math.sin(a) * 6);
        onGround = false;
        return;
      }
      swinging = true;
      riding = false;
      onGround = false;
      vel.set(0, 0, 0);
    };
    mooRef.current = () => {
      soundsRef.current?.moo();
    };


    // Z (or the touch button): a snowball where the camera is looking.
    const snowDir = new THREE.Vector3();
    snowThrowRef.current = () => {
      if (!enteredRef.current) return;
      camera.getWorldDirection(snowDir);
      if (snowPlay.throw(player.position, snowDir)) {
        // Face the throw, so it reads as yours.
        if (camModeRef.current !== "first") modelYaw = Math.atan2(snowDir.x, snowDir.z);
      }
    };
    // The Snow War: get on or off a snowmobile, and the chip's "Go there".
    snowWarRideRef.current = () => {
      if (!enteredRef.current) return;
      if (snowWar.riding()) {
        const off = snowWar.dismount();
        if (off) player.position.set(off.x, off.y, off.z);
        vel.set(0, 0, 0);
        onGround = false;
        return;
      }
      if (drivingKartRef.current >= 0 || activeMountRef.current) return;
      const on = snowWar.board(player.position);
      if (!on) return;
      ensureAudioRef.current?.();
      setDance(null, true);
      player.position.set(on.x, on.y, on.z);
      vel.set(0, 0, 0);
      modelYaw = on.yaw;
      camYaw = on.yaw + Math.PI;
    };
    snowWarGoRef.current = () => {
      if (!enteredRef.current || drivingKartRef.current >= 0 || activeMountRef.current) return;
      player.position.set(SNOW_WAR_FIELD.depotX + 3, 0.2, SNOW_WAR_FIELD.z + 1.5);
      vel.set(0, 0, 0);
      onGround = false;
      modelYaw = Math.PI / 2;
      camYaw = -Math.PI / 2;
      camSnap = true;
    };
    (window as unknown as Record<string, unknown>).__citySnowWar = {
      seek: (what: string | null) => snowWar.seek(what),
      hurtFortress: (n: number) => snowWar.hurtFortress(n),
      peace: (on: boolean) => snowWar.peace(on),
      debug: () => snowWar.debug(),
      hud: () => snowWar.hud(),
      go: () => snowWarGoRef.current?.(),
      ride: () => snowWarRideRef.current?.(),
      throwAt: (x: number, y: number, z: number) => {
        snowDir.set(x - player.position.x, y - player.position.y - 1.5, z - player.position.z).normalize();
        return snowPlay.throw(player.position, snowDir);
      },
    };
    // Graffiti: open the studio on the wall ahead, and pay for a piece.
    openStudioRef.current = () => {
      if (drivingKartRef.current >= 0 || activeMountRef.current) return false;
      const hit = graffiti.wallAhead(player.position, modelYaw);
      if (!hit) return false;
      studioHitRef.current = hit;
      if (!canOutRef.current) setCanOut(true);
      if (document.pointerLockElement) document.exitPointerLock();
      studioOpenRef.current = true;
      setStudioOpen(true);
      return true;
    };
    placePaintRef.current = (art, width) => {
      const hit = studioHitRef.current ?? graffiti.wallAhead(player.position, modelYaw);
      if (!hit) return false;
      if (vibeBalanceRef.current < PAINT_PRICE) {
        toast(`A piece costs ${PAINT_PRICE} ✦`, { description: "Stars, quests, coins and gifts all pay out." });
        return false;
      }
      vibeBalanceRef.current -= PAINT_PRICE;
      setVibeBalanceTick((k) => k + 1);
      persistVibeBalanceRef.current?.();
      const over = graffiti.place(hit, art, width);
      setGraffitiCount(graffiti.count());
      toast.success(`🎨 Sprayed it · −${PAINT_PRICE} ✦`, {
        description: over ? `Your oldest piece got painted over. ${MAX_PIECES} can be up at once.` : `${graffiti.count()} of ${MAX_PIECES} pieces up.`,
      });
      return true;
    };
    setGraffitiCount(graffiti.count());
    if (import.meta.env.DEV || new URLSearchParams(location.search).has("shoptest")) {
      (window as unknown as Record<string, unknown>).__cityGraffiti = {
        ahead: () => graffiti.wallAhead(player.position, modelYaw),
        face: (yaw: number) => {
          modelYaw = yaw;
        },
        /** Open the studio on the wall ahead. */
        studio: () => openStudioRef.current?.() ?? false,
        /** Spray a lettering piece (pays like a player would). */
        spray: (p?: { text?: string; color?: string; style?: "bubble" | "wild" | "drip" | "stencil"; width?: number }) => {
          const c = document.createElement("canvas");
          c.width = 768;
          c.height = 384;
          paintTag(c, { text: p?.text ?? "VIBE", color: p?.color ?? "#ff3d7f", style: p?.style ?? "bubble", seed: 7 });
          studioHitRef.current = null;
          return placePaintRef.current?.({ id: `t${Date.now()}${Math.random()}`, url: c.toDataURL("image/png"), aspect: 2 }, p?.width ?? 2.2) ?? false;
        },
        balance: () => vibeBalanceRef.current,
        canOut: (v?: boolean) => {
          if (v !== undefined) setCanOut(v);
          return canOutRef.current;
        },
        count: () => graffiti.count(),
      };
    }
    // Buying at a mini shop: the page owns the ✦, the shop owns the effect.
    shopBuyRef.current = (item) => {
      const shops = shopsRef.current;
      if (!shops) return false;
      if (vibeBalanceRef.current < item.price) {
        toast(`Not enough ✦ for ${item.name}`, { description: `It costs ${item.price} ✦. Stars, quests and gifts all pay out.` });
        return false;
      }
      const e = item.effect;
      if (e.kind === "egg") {
        const n = e.count ?? 1;
        let laid = 0;
        for (let i = 0; i < n; i++) {
          // -1 is a pack of the three colours, -2 the Legion against the Militia.
          const f = e.faction >= 0 ? e.faction : e.faction === -2 ? LEGION + (i % 2) : i % 3;
          if (war.hatch(f, player.position, modelYaw + (n > 1 ? (i - (n - 1) / 2) * 0.5 : 0))) laid++;
        }
        if (!laid) {
          toast("The city is full of penguins", { description: "Knock a few out first, then buy more." });
          return false;
        }
      } else shops.use(item);
      vibeBalanceRef.current -= item.price;
      setVibeBalanceTick((k) => k + 1);
      persistVibeBalanceRef.current?.();
      soundsRef.current?.chime?.(1);
      toast.success(`${item.emoji} ${item.name}`, { description: item.blurb });
      return true;
    };
    if (import.meta.env.DEV || new URLSearchParams(location.search).has("shoptest")) {
      (window as unknown as Record<string, unknown>).__cityShops = {
        list: () => shopsRef.current?.shops.map((s) => ({ id: s.id, at: [s.at.x, s.at.y, s.at.z], items: s.items.map((i) => i.id) })),
        near: () => shopsRef.current?.near(player.position)?.id ?? null,
        warp: (id: string) => {
          const s = shopsRef.current?.shops.find((x) => x.id === id);
          if (!s) return false;
          player.position.set(s.at.x, s.at.y + 1.2, s.at.z - 1.2);
          vel.set(0, 0, 0);
          return true;
        },
        buy: (shop: string, item: string) => {
          const it = shopsRef.current?.shops.find((x) => x.id === shop)?.items.find((i) => i.id === item);
          return it ? shopBuyRef.current?.(it) ?? false : false;
        },
        hatchAt: (f: number, x: number, z: number) => war.hatch(f, new THREE.Vector3(x, 0, z), 0),
        war: () => ({ count: war.count(), kos: war.kos() }),
        settle: (secs: number) => war.settle(secs, player.position),
        boosts: () => shopsRef.current?.boosts(),
        give: (n: number) => {
          vibeBalanceRef.current += n;
          setVibeBalanceTick((k) => k + 1);
        },
      };
    }
    openGiftRef.current = () => {
      const prize = gift.open();
      if (!prize) return;
      vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + prize.coins;
      setVibeBalanceTick((k) => k + 1);
      persistVibeBalanceRef.current?.();
      soundsRef.current?.fanfare?.();
      toast.success(`🎁 +${prize.coins} ✦`, { description: `${prize.line} Come back tomorrow for another.` });
      setNearGift(false);
    };
    // Vibe World stamps: where you are, every quarter second.
    const stamps = createStamps((s, n, total) => {
      toast(`🗺️ New stamp: ${s.emoji} ${s.name}`, { description: `${n} of ${total} Vibe World stamps. Open Stamps to see them all.` });
      soundsRef.current?.chime?.(6);
      setStampsGot(stamps.got());
    });
    setStampsGot(stamps.got());
    let sledWas = false;
    const stampCheck = () => {
      const p = player.position;
      // Where you are, for Photo Mode's caption: the last place that matched.
      let here: StampId | null = null;
      const at = (id: StampId) => {
        stamps.visit(id);
        here = id;
      };
      const hyp = (x: number, z: number) => Math.hypot(p.x - x, p.z - z);
      if (Math.abs(p.x) < 14 && Math.abs(p.z) < 14 && p.y < 6) at("plaza");
      if (arcade.contains(p)) at("arcade");
      if (hideouts.contains(p)) at(p.x > 0 ? "warehouse" : "police");
      if (hyp(160, 80) < 30) at("bowl");
      if (p.x < -236 && p.x > -428 && Math.abs(p.z + 140) < 6 && p.y > 9) at("bridge");
      if (hyp(bay.spots.penguins.x - 30, bay.spots.penguins.z) < 46 && p.y > 3 && p.y < 30) at("penguins");
      if (hyp(bay.spots.rock.x - 14, bay.spots.rock.z - 6) < 34 && p.y > 3 && p.y < 40) at("rock");
      if (bay.ferry.info(p).aboard) at("ferry");
      if (metro.below(p)) at(metro.inHollow(p) ? "hollow" : "metro");
      const sledding = snowPlay.sled.active();
      if (sledWas && !sledding) at("sled");
      sledWas = sledding;
      if (p.y > ISLAND_TOP - 3 && p.y < ISLAND_TOP + 40) {
        if (hyp(ISLAND_X, ISLAND_Z) < 60) at("island");
        if (hyp(ISLAND_X + 100, ISLAND_Z) < 30) at("links");
        if (hyp(ISLAND_X + 22, ISLAND_Z + 106) < 30) at("cape");
      }
      if (skiWorld.inZone(p.x, p.z)) at("peak");
      if (hyp(MOON_X, MOON_Z) < 60 && p.y > MOON_TOP - 30) at("moon");
      if (hyp(MARS_X, MARS_Z) < 70 && p.y > MARS_TOP - 30) at("mars");
      photoPlaceRef.current = here ? STAMPS.find((s) => s.id === here)?.name ?? "Vibe City" : "Vibe City";
      const ng = gift.near(p);
      if (ng !== nearGiftNow) {
        nearGiftNow = ng;
        setNearGift(ng);
      }
      const ns = shopsRef.current?.near(p) ?? null;
      if (ns !== nearShopNow) {
        nearShopNow = ns;
        setNearMini(ns);
        // Walking off closes the counter.
        if (!ns) setMiniOpen(null);
      }
      const wall = canOutRef.current && drivingKartRef.current < 0 && !activeMountRef.current && !!graffiti.wallAhead(p, modelYaw);
      if (wall !== wallNow) {
        wallNow = wall;
        setWallAhead(wall);
      }
      const bo = shopsRef.current?.boosts() ?? { speed: 0, jump: 0 };
      const wc = war.count();
      const sk = `${bo.speed}|${bo.jump}|${wc.join(",")}`;
      if (sk !== lastShopKey) {
        lastShopKey = sk;
        setShopHud(bo.speed || bo.jump || wc.some((n) => n > 0) ? { ...bo, war: wc } : null);
      }
    };
    let wallNow = false;
    let nearShopNow: ShopDef | null = null;
    let lastShopKey = "";
    let nearGiftNow = false;
    let lastSnowKey = "";
    let lastSnowWarKey = "";
    let lastBureauKey = "";
    let lastNightlyKey = "";
    let lastFerryKey = "";
    let lastRoyaleKey = "";
    const snowTimer = window.setInterval(() => {
      if (enteredRef.current) stampCheck();
      {
        const r = royaleRef.current?.hud() ?? null;
        const key = r ? JSON.stringify(r) : "";
        if (key !== lastRoyaleKey) {
          lastRoyaleKey = key;
          setRoyaleHud(r && (r.phase !== "off" || r.invite) ? r : null);
        }
      }
      const h = snowPlay.hud();
      const key = JSON.stringify(h);
      if (key !== lastSnowKey) {
        lastSnowKey = key;
        setSnowHud(h);
      }
      {
        // The quiet arrival: lift the hush on time, or once you walk off.
        const a = arrivalRef.current;
        if (a) {
          if (Number.isNaN(a.x)) {
            a.x = player.position.x;
            a.z = player.position.z;
          }
          const s = (performance.now() - a.t0) / 1000;
          const moved = Math.hypot(player.position.x - a.x, player.position.z - a.z) > ARRIVAL_HUSH.movedM;
          const prompts = s < ARRIVAL_HUSH.promptsS && !moved;
          const events = s < ARRIVAL_HUSH.eventsS;
          setHush((h) => (h.prompts === prompts && h.events === events ? h : { prompts, events }));
          if (!prompts && !events) arrivalRef.current = null;
        }
      }
      {
        const w = snowWar.hud();
        /* Only where it matters (Jack, Dec 5: on the carrier or up in the sky
           the chip was noise). Near the parade street you see the whole war;
           anywhere else in the streets you get the two-minute call to arms
           and nothing after; off in the sky, at sea or on another island,
           nothing at all. */
        const pp = player.position;
        const fx = Math.min(SNOW_WAR_FIELD.x1, Math.max(SNOW_WAR_FIELD.x0, pp.x));
        const warDist = Math.hypot(pp.x - fx, pp.z - SNOW_WAR_FIELD.z);
        const inStreets = pp.y < 30 && warDist < 260;
        const nearWar = pp.y < 40 && warDist < 90;
        const show = w.riding || (w.phase !== "quiet" && (nearWar || (w.phase === "warning" && inStreets)));
        const wr = show ? { ...w, left: Math.ceil(w.left), untilNext: Math.ceil(w.untilNext), frozen: Math.round(w.frozen * 4) / 4, forts: w.forts.map((f) => Math.round(f * 20) / 20), fortress: Math.round(w.fortress * 50) / 50 } : null;
        const wk = wr ? JSON.stringify(wr) : "";
        if (wk !== lastSnowWarKey) {
          lastSnowWarKey = wk;
          setSnowWarHud(wr);
        }
      }
      {
        // The Bureau: the raid's chip near the action (or the call to arms in
        // the streets), and the tape and the board wherever you stand at them.
        const b = bureau.hud();
        const pp = player.position;
        const inStreets = pp.y < 30 && Math.hypot(pp.x - BUREAU_HQ.x, pp.z - BUREAU_HQ.z) < 260;
        const show = b.near || b.atBoard || (b.phase !== "quiet" && (b.inField || (b.phase === "warning" && inStreets) || (b.phase === "raid" && inStreets)));
        const br = show ? { ...b, left: Math.ceil(b.left), untilNext: Math.ceil(b.untilNext), rip: Math.round(b.rip * 20) / 20, targets: b.targets.map((t) => ({ ...t, stamp: Math.round(t.stamp * 20) / 20 })) } : null;
        const bk = br ? JSON.stringify(br) : "";
        if (bk !== lastBureauKey) {
          lastBureauKey = bk;
          setBureauHud(br);
        }
      }
      {
        // The Nightly Show's chip: the call everywhere in the city, then a
        // countdown for whoever came. A Bureau night's raid has its own chip.
        const nc = nightly.clock();
        const atShow = nightly.at(player.position, nc);
        let nh: NightlyHudState | null = null;
        if (nc.phase === "call" || (nc.phase === "show" && nc.kind !== "bureau") || (nc.phase === "after" && atShow)) {
          const spot = nightlySpots[nc.kind];
          let here = 0;
          for (const p of mp.mapPeers()) if (Math.hypot(p.x - spot.fx, p.z - spot.fz) < spot.r) here++;
          let next: string | null = null;
          let left = nc.untilStart;
          if (nc.phase === "show") {
            if (nc.def.launchAt !== undefined && nc.t < nc.def.launchAt) {
              next = "countdown in";
              left = nc.def.launchAt - nc.t;
            } else if (nc.t < nc.def.finale[0]) {
              next = "fireworks in";
              left = nc.def.finale[0] - nc.t;
            } else left = 0;
          }
          nh = {
            id: nc.id,
            kind: nc.kind,
            phase: nc.phase as NightlyHudState["phase"],
            left: Math.ceil(left),
            next,
            at: atShow,
            here,
            starts: sfClockLabel(nc.id),
            tomorrow: nc.next,
          };
        }
        const nk = nh ? JSON.stringify(nh) : "";
        if (nk !== lastNightlyKey) {
          lastNightlyKey = nk;
          setNightlyHud(nh);
        }
      }
      const f = bay.ferry.info(player.position);
      const fk = f.at || f.aboard ? `${f.at}|${Math.ceil(f.eta)}|${f.aboard}|${f.heading}` : "";
      if (fk !== lastFerryKey) {
        lastFerryKey = fk;
        setFerryUi(fk ? f : null);
      }
    }, 250);

    // A hop off a kerb is not flight: the readout waits for a second up there.
    let airSince = 0;
    (window as unknown as Record<string, unknown>).__cityResume = {
      note: () => resumeRef.current,
      ground: () => ({ onGround, airSince, y: player.position.y }),
    };
    const hudTimer = window.setInterval(() => {
      const tNow = performance.now();
      if (onGround) airSince = 0;
      else if (!airSince) airSince = tNow;
      setHud({
        alt: Math.max(0, player.position.y),
        spd: vel.length(),
        jet: (keys.has("Space") || touchJetRef.current) && enteredRef.current && !lifeStar.inside() && !blueprint.busy(),
        // Floating about indoors is not flying: no altimeter in the Playroom.
        air: airSince > 0 && tNow - airSince > 900 && !lifeStar.inside() && !blueprint.busy(),
        stars: collectedCount,
        totalStars: collectibles.length,
        gems: Math.max(0, Math.round(vibeBalanceRef.current)),
        runMs:
          runFinalMs ?? (runStartMs !== null ? performance.now() - runStartMs : null),
        bestMs,
        nearIsland: player.position.x > 250 && player.position.z > -120,
        nearMoon:
          Math.hypot(player.position.x - MOON_X, player.position.z - MOON_Z) < 60 &&
          player.position.y > MOON_TOP - 30,
        nearMars:
          Math.hypot(player.position.x - MARS_X, player.position.z - MARS_Z) < 70 &&
          player.position.y > MARS_TOP - 30,
        nearTjs:
          Math.hypot(player.position.x - TJS_X, player.position.z - TJS_Z) < TJS_ISLET_R * 3 &&
          player.position.y > TJS_TOP - 30,
        nearZip:
          Math.abs(
            Math.hypot(player.position.x - zip.x, player.position.z - zip.z) - zip.radius,
          ) < 5 && Math.abs(player.position.y - (zip.y - 5)) < 9,
        riding,
        nearSwing: player.position.distanceTo(island.swingMount) < 4.5,
        swinging,
        nearCow: false,
        badPad: atHideout,
        nearBad: nearBadNow !== null,
        ridingBad: ridingBad !== null,
        nearRideButton,
        gunner: ridingBad !== null && gunner,
      });
      // Sky-island mini games: start prompt + live status line.
      const ng = skyGames.nearGame(player.position);
      setNearGamePrompt((prev) => (prev?.key === ng?.key ? prev : ng));
      setGameHud(skyGames.hudLine() ?? cloudKingdom.hudLine());
      setNearVibey(player.position.distanceTo(vibey.position) < 8);
      setNearJerry(player.position.distanceTo(island.jerry) < 8);
      // Nearest Palace housemate in talk range.
      {
        let hit: { key: NpcKey; name: string } | null = null;
        for (const n of ninjaShow.positions()) {
          if (player.position.distanceTo(n.pos) < 3.8) {
            hit = { key: n.key, name: n.name };
            break;
          }
        }
        setNearNinjaCast((prev) => (prev?.key === hit?.key ? prev : hit));
      }
      jerryWorldRef.current = { x: island.jerry.x, y: island.jerry.y, z: island.jerry.z };
      setNearSnackfe(player.position.distanceTo(island.snackfe) < 7);
      setNearShop(player.position.distanceTo(island.shop) < 7);
      setNearSkiGate(player.position.distanceTo(SKI_GATE) < 6);
      setNearSkiReturn(player.position.distanceTo(skiWorld.returnPortal) < 6);
      setOnPowderPeak(skiWorld.inZone(player.position.x, player.position.z));
      setMoonGolfHud(moonGolf.hudLine(player.position));
      {
        const rs = rebel.state();
        setRebelHud((prev) =>
          prev?.active === rs.active && prev?.wave === rs.wave && prev?.kills === rs.kills && prev?.hp === rs.hp
            ? prev
            : rs,
        );
        setNearBlasterRack(!rs.active && rebel.nearRack(player.position));
      }
      // Nearest city car you could get into — only while on the streets, and
      // only when one has actually stopped near you.
      setNearRide(() => {
        if (drivingKartRef.current >= 0) return (nearRideNow = -1);
        if (Math.abs(player.position.y) > 3) return (nearRideNow = -1);
        const r = district.traffic.nearestRidable(player.position.x, player.position.z, 6);
        return (nearRideNow = r ? r.id : -1);
      });
      // Nearest parked kart in hop-on range (hidden while driving).
      {
        let nk = -1;
        if (drivingKartRef.current < 0) {
          for (let i = 0; i < kartStates.length; i++) {
            const k = kartStates[i];
            if (!k.mesh) continue; // the ride slot has no parked model
            if (k.wreck > 0) continue; // burning on its roof: not a ride
            if (
              Math.hypot(player.position.x - k.x, player.position.z - k.z) < 5 &&
              Math.abs(player.position.y - k.y) < 4
            ) { nk = i; break; }
          }
        }
        setNearKart(nk);
        nearKartNow = nk;
      }
      setNearPortal(player.position.distanceTo(island.portal) < 5.5);
      setNearAvatarPortal(player.position.distanceTo(island.avatarPortal) < 5.5);
      setNearArcade(player.position.distanceTo(island.arcade) < 4);
      setNearRps(player.position.distanceTo(island.rpsTable) < 4);
      setNearTv(player.position.distanceTo(island.tv) < 5.5);
      setNearRadio(
        radioAnchors.some((a) => player.position.distanceTo(a) < 4.5),
      );
      setNearRoster(player.position.distanceTo(rosterBoard.position) < 7);
      // Either ninja portal is "near" if within ~4m.
      const np1 = new THREE.Vector3(NINJA_PORTAL_ISLAND.x, NINJA_PORTAL_ISLAND.y + 1, NINJA_PORTAL_ISLAND.z);
      const np2 = new THREE.Vector3(NINJA_PORTAL_CITY.x, NINJA_PORTAL_CITY.y + 1, NINJA_PORTAL_CITY.z);
      const nearNinja =
        !undergroundActiveRef.current &&
        (player.position.distanceTo(np1) < 4 || player.position.distanceTo(np2) < 4);
      setNearNinjaPortal(nearNinja);
      // Track whether the player is on Mars so the gremlin HUD shows.
      const onMarsNow =
        Math.hypot(player.position.x - MARS_X, player.position.z - MARS_Z) < 70 &&
        player.position.y > MARS_TOP - 30;
      setMarsGame((g) => (g.onMars === onMarsNow ? g : { ...g, onMars: onMarsNow }));


      // Same reach as the F key, so the prompt and the key always agree.
      setNearMount(
        activeMountRef.current || drivingKartRef.current >= 0 ? null
          : nearestMount(player.position),
      );
      if (skyTagRef.current) {
        const sky=mp.skyState();
        setSkyStatus(!sky.online ? "Connecting…" : sky.players<2 ? "Waiting for another rider" : sky.self ? "You're IT — chase the other rider!" : `${sky.name ?? "Your friend"} is IT — fly away!`);
      }
      // Nearest chattable person (real player OR AI agent) within ~3.2m.
      const NEAR_RADIUS = 3.2;
      const nP = mpRef.current?.getNearestPlayer(player.position.x, player.position.y, player.position.z, NEAR_RADIUS) ?? null;
      const nA = agentResidentsRef.current?.getNearestAgent(player.position.x, player.position.y, player.position.z, NEAR_RADIUS) ?? null;
      // Tag mini-game: any real-player body inside ~1.6m counts as a tag
      // (per-player cooldown suppresses double-counting a hug). Also
      // ticks the game so streaks decay when you loiter.
      tagGameRef.current?.tick(performance.now());
      if (nP && nP.distSq < 1.6 * 1.6 && enteredRef.current) {
        tagGameRef.current?.tryTag(nP.ref, nP.name);
      }
      let pick: PersonTarget | null = null;
      if (nP && (!nA || nP.distSq <= nA.distSq)) {
        pick = { kind: "player", ref: nP.ref, name: nP.name };
      } else if (nA) {
        pick = { kind: "agent", ref: nA.agentId, name: nA.name };
      }
      if (activeMountRef.current) pick=null;
      setNearPerson((prev) => {
        if (!prev && !pick) return prev;
        if (prev && pick && prev.kind === pick.kind && prev.ref === pick.ref && prev.name === pick.name) return prev;
        return pick;
      });
      // Near the Graffiti Wall? (island top only)
      {
        const gdx = player.position.x - (ISLAND_X + SITE.graffitiWall.x);
        const gdz = player.position.z - (ISLAND_Z + SITE.graffitiWall.z);
        setNearGraffiti(
          player.position.y > ISLAND_TOP - 5 && gdx * gdx + gdz * gdz < 5 * 5,
        );
      }
      // Near the newsstand?
      {
        const ndx = player.position.x - (ISLAND_X + SITE.newsstand.x);
        const ndz = player.position.z - (ISLAND_Z + SITE.newsstand.z);
        setNearNews(
          player.position.y > ISLAND_TOP - 5 && ndx * ndx + ndz * ndz < 5 * 5,
        );
      }
      // Near the studio embassy?
      {
        const sdx = player.position.x - (ISLAND_X + SITE.studioEmbassy.x);
        const sdz = player.position.z - (ISLAND_Z + SITE.studioEmbassy.z);
        setNearStudio(
          player.position.y > ISLAND_TOP - 5 && sdx * sdx + sdz * sdz < 6 * 6,
        );
      }
    }, 120);


    // Fast travel: cycle plaza → Cardboard Island → Moon → Mars → TJ's Galaxy → plaza.
    // Arrive a few meters above each landing so you flutter down.
    travelRef.current = () => {
      const p = player.position;
      const onIsland = p.x > 250 && p.z > -120 && p.y < MOON_TOP - 30;
      const onMoon =
        Math.hypot(p.x - MOON_X, p.z - MOON_Z) < 60 && p.y > MOON_TOP - 20;
      const onMars =
        Math.hypot(p.x - MARS_X, p.z - MARS_Z) < 70 && p.y > MARS_TOP - 20;
      const onTjs =
        Math.hypot(p.x - TJS_X, p.z - TJS_Z) < TJS_ISLET_R * 3 && p.y > TJS_TOP - 20;
      if (onTjs) {
        p.set(0, 0, 6);
      } else if (onMars) {
        p.copy(tjsWorld.spawn);
      } else if (onMoon) {
        p.copy(marsWorld.spawn);
      } else if (onIsland) {
        p.set(MOON_X, MOON_TOP + 6, MOON_Z + 4);
      } else {
        p.set(ISLAND_X + SPAWN.x, ISLAND_TOP + 6, ISLAND_Z + SPAWN.z);
      }
      vel.set(0, 0, 0);
      onGround = false;
    };
    // /city?spawn=island drops visitors straight onto the island lawn.
    // Camera starts in FRONT of the avatar (camYaw = 0) so the very first
    // frame shows the character's face, not the back of their head — the
    // chase-cam re-orients to behind as soon as the player drags or moves.
    islandSpawnRef.current = () => {
      // Land right on the plaza lawn (no drop — arriving used to feel
      // like popping up from under the island) and roll the arrival
      // cinematic: a far establishing shot that swoops down to you.
      player.position.set(ISLAND_X + SPAWN.x, ISLAND_TOP + 0.4, ISLAND_Z + SPAWN.z);
      vel.set(0, 0, 0);
      onGround = false;
      // Open on the cinematic's far pose and snap the camera straight
      // there — otherwise the first frame lerps in from wherever the
      // camera was and streaks across the city.
      camYaw = 0.85;
      camPitch = 0.5;
      camDist = 150;
      arrivalStart = performance.now();
      camera.position.set(
        player.position.x + Math.sin(camYaw) * Math.cos(camPitch) * camDist,
        player.position.y + Math.sin(camPitch) * camDist + 1.4,
        player.position.z + Math.cos(camYaw) * Math.cos(camPitch) * camDist,
      );
      camera.lookAt(player.position.x, player.position.y + 1.5, player.position.z);
    };
    // /city?spawn=hub — the default landing for new arrivals. Drop beside
    // an active player when anyone's around (land in the thick of it);
    // otherwise open on Vibe Island — the flagship welcome (Jack's call:
    // "loading in for the first time, I'd rather spawn on the island").
    hubSpawnRef.current = () => {
      const occupants: { x: number; y: number; z: number }[] = [];
      mp.forEachOccupant((x, y, z) => occupants.push({ x, y, z }));
      if (occupants.length === 0) {
        // First load / nobody around → Vibe Island with its arrival cinematic.
        islandSpawnRef.current?.();
        setArriving(true);
        return;
      }
      // Someone's already here → drop into the action beside them.
      const target = pickHubSpawn(occupants, {
        x: ISLAND_X,
        y: ISLAND_TOP + 0.4,
        z: ISLAND_Z + SPAWN.z,
      });
      player.position.set(target.x, target.y, target.z);
      vel.set(0, 0, 0);
      onGround = false;
      // Open facing the avatar's front; the chase-cam swings behind as
      // soon as they move or drag.
      camYaw = 0;
      camPitch = 0.16;
      camDist = 8.5;
      camera.position.set(
        player.position.x + Math.sin(camYaw) * Math.cos(camPitch) * camDist,
        player.position.y + Math.sin(camPitch) * camDist + 1.4,
        player.position.z + Math.cos(camYaw) * Math.cos(camPitch) * camDist,
      );
      camera.lookAt(player.position.x, player.position.y + 1.2, player.position.z);
    };
    // /city?spawn=moon drops visitors onto the moon's landing pad.
    // /city?spawn=club drops visitors straight inside THE BASEMENT.
    clubSpawnRef.current = () => {
      player.position.copy(club.spawn);
      vel.set(0, 0, 0);
      onGround = true;
      camYaw = 0; // looking at the floor and the DJ, not at the back wall
    };
    // /city?spawn=concert drops visitors in the Vibe Bowl's back aisle, facing the stage.
    concertSpawnRef.current = () => {
      player.position.copy(concert.entrance).add(new THREE.Vector3(4, 0, 0));
      vel.set(0, 0, 0);
      onGround = false;
      camYaw = -Math.PI / 2;
    };
    // /city?spawn=cinema drops visitors halfway up the Vibe Cinema's seats, facing the screen.
    // `&film=<key>` (the film library's "Watch in the Cinema") also puts that
    // film on the screen, from the top.
    const pickFromUrl = () => {
      const film = new URLSearchParams(window.location.search).get("film");
      if (film) cinema.pick(film);
    };
    cinemaSpawnRef.current = () => {
      player.position.copy(cinema.spawn);
      vel.set(0, 0, 0);
      onGround = false;
      camYaw = -Math.PI / 2;
      pickFromUrl();
    };
    // /city?spawn=cinema2: the same, upstairs on Screen 2.
    cinemaUpstairsRef.current = () => {
      player.position.copy(cinema.spawnUpstairs);
      vel.set(0, 0, 0);
      onGround = false;
      camYaw = -Math.PI / 2;
      pickFromUrl();
    };
    // /city?spawn=radio: on the deck at VIBE FM, facing the studio door.
    radioSpawnRef.current = () => {
      player.position.copy(radioStation.spawn);
      vel.set(0, 0, 0);
      onGround = false;
      camYaw = radioStation.spawnYaw;
    };
    // /city?spawn=airport: in the forecourt, looking at the terminal.
    airportSpawnRef.current = () => {
      arrivalStart = 0;
      player.position.copy(airport.spawn);
      vel.set(0, 0, 0);
      onGround = false;
      peakY = airport.spawn.y;
      camYaw = airport.spawnYaw;
      camSnap = true;
    };
    // E at a Vibe Air desk: open the booking card, or board with a ticket.
    airportActRef.current = () => {
      const r = airport.act(player.position);
      if (r === "book") {
        setAirportOpen(true);
        if (document.pointerLockElement) document.exitPointerLock();
      }
    };
    // Buying a seat: the page owns the coins, the airport owns the flight.
    airportBookRef.current = (dest, cargo) => {
      const d = AIR_DESTINATIONS[dest];
      if (!d) return;
      if (!cargo) {
        if (vibeBalanceRef.current < d.fare) {
          toast(`A seat to ${d.name} is ${d.fare} ✦`, { description: "Cargo is free, if you do not mind the suitcases." });
          return;
        }
      }
      if (!airport.book(dest, cargo, player.position)) return;
      if (!cargo) {
        vibeBalanceRef.current -= d.fare;
        setVibeBalanceTick((k) => k + 1);
        persistVibeBalanceRef.current?.();
      }
      setAirportOpen(false);
    };
    // /city?spawn=ashram: just inside the gate, looking down the lotus pool.
    ashramSpawnRef.current = () => {
      player.position.copy(ashram.spawn);
      vel.set(0, 0, 0);
      onGround = false;
      camYaw = ashram.spawnYaw;
    };
    // The Deep Blue: /city?spawn=atlantis puts you at the Nautilus' helm
    // over the crater; sub, dome, barnacle and hall land you on foot.
    abyssSpawnRef.current = (where) => {
      const a = abyss.arrival(where);
      arrivalStart = 0;
      vel.set(0, 0, 0);
      onGround = false;
      peakY = a.y;
      camYaw = a.yaw;
      if (a.pilot) {
        abyss.sub.place(a.x, a.y, a.z, a.yaw + Math.PI);
        abyss.board();
        abyss.sub.seat(player.position);
      } else {
        player.position.set(a.x, a.y, a.z);
      }
    };
    abyssActRef.current = () => {
      const was = abyss.piloting();
      const did = abyss.act(player.position);
      if (did && was) {
        // Out of the hatch: whatever the seat was doing, the body starts still.
        vel.set(0, 0, 0);
        onGround = false;
        peakY = player.position.y;
      }
      return did;
    };
    // The metro moves you between the street and the platforms behind a fade.
    const metroGo = (pos: THREE.Vector3, yaw: number) => {
      player.position.copy(pos);
      vel.set(0, 0, 0);
      onGround = false;
      peakY = pos.y;
      camYaw = yaw;
      setMetroFade(Date.now());
    };
    metroSpawnRef.current = (where) => {
      const pl = where === "hollow" ? metro.hollowSpawn : metro.spawn;
      metroGo(pl.pos, pl.yaw);
    };
    metroActRef.current = () => {
      ensureAudioRef.current?.();
      const kind = metro.ui().action?.kind;
      metroFadeLabel.current = kind?.startsWith("down") ? (kind === "down-hatch" ? "🕳️ Down the hatch" : "🚇 Down to the Vibe Metro") : kind?.startsWith("up") ? "☀️ Back up to the street" : "";
      const r = metro.act(player.position);
      if (r) metroGo(r.pos, r.yaw);
    };
    // The Party Bus: E (or the button) hops on within a few metres, and off
    // again onto the kerb. Hopping on starts a dance; everybody's dance runs
    // off the same clock, so a busload is a busload in step.
    const busBoardAt = (force: boolean) => {
      if (drivingKartRef.current >= 0 || activeMountRef.current) return false;
      const at = partyBus.board(player.position, force);
      if (!at) return false;
      ensureAudioRef.current?.();
      player.position.copy(at);
      vel.set(0, 0, 0);
      onGround = true;
      peakY = at.y;
      modelYaw = partyBus.yaw();
      modelHolder.rotation.y = modelYaw;
      camYaw = partyBus.yaw() + Math.PI;
      setDance("disco", true);
      setBusInvite(null);
      return true;
    };
    busActRef.current = () => {
      if (partyBus.riding()) {
        const off = partyBus.leave();
        if (off) {
          player.position.copy(off);
          vel.set(0, 0, 0);
          onGround = false;
          peakY = off.y;
          if (danceId) setDance(null, true);
        }
        return;
      }
      busBoardAt(false);
    };
    busJoinRef.current = () => {
      if (!partyBus.riding()) busBoardAt(true);
    };
    // Vibe Hill: E hops on a cable car (onto a running board), hops off onto
    // the pavement, or at the gate on the summit starts the Crooked Street Dash.
    const hillHopOn = (force: boolean) => {
      if (drivingKartRef.current >= 0 || activeMountRef.current) return false;
      const at = vibeHill.board(player.position, force);
      if (!at) return false;
      ensureAudioRef.current?.();
      player.position.copy(at);
      vel.set(0, 0, 0);
      onGround = true;
      peakY = at.y;
      modelYaw = vibeHill.yaw();
      modelHolder.rotation.y = modelYaw;
      // Swing the camera out past the car's side, so you see yourself hanging
      // off the running board rather than the roof.
      camYaw = vibeHill.yaw() + Math.PI - vibeHill.side() * 0.75;
      if (danceId) setDance(null, true);
      return true;
    };
    hillActRef.current = () => {
      ensureAudioRef.current?.();
      if (vibeHill.riding()) {
        const off = vibeHill.leave();
        if (off) {
          player.position.copy(off);
          vel.set(0, 0, 0);
          onGround = false;
          peakY = off.y;
        }
        return;
      }
      if (vibeHill.ui(player.position).canDash) {
        vibeHill.act(player.position);
        return;
      }
      hillHopOn(false);
    };
    hillBellRef.current = () => vibeHill.bell();
    // /city?spawn=hill (the beach, looking up the street), =summit, =crooked
    // (the Dash's gate) or =cablecar (straight onto the car at the beach).
    hillSpawnRef.current = (where = "hill") => {
      if (vibeHill.riding()) vibeHill.leave();
      const at = where === "summit" ? HILL_SUMMIT : where === "crooked" ? HILL_DASH : HILL_SPAWN;
      const y = (vibeHill.heightAt(at.x, at.z) ?? 0) + 0.3;
      player.position.set(at.x, y, at.z);
      vel.set(0, 0, 0);
      onGround = false;
      peakY = y;
      camYaw = at.yaw;
      if (where === "cablecar") hillHopOn(true);
    };
    let lastBusCall = 0;
    let busLandToastAt = -1e9;
    busCallRef.current = () => {
      if (Date.now() - lastBusCall < 8000) {
        toast("📣 Already calling", { description: "Give them a few seconds to hop on." });
        return;
      }
      lastBusCall = Date.now();
      mp.sendPlay({ k: "bus", t: "call", name: localStorage.getItem("city.playerName") ?? "A friend" });
      partyBus.confetti();
      toast("📣 Calling the crew", { description: "Everybody in Vibe City just got a Hop on button." });
    };
    // /city?spawn=placida: under the arch at the top of the quay steps, looking up to the piazza.
    placidaSpawnRef.current = () => {
      player.position.copy(placida.spawn);
      vel.set(0, 0, 0);
      onGround = false;
      camYaw = placida.spawnYaw;
    };
    placidaActRef.current = () => {
      ensureAudioRef.current?.();
      placida.act(player.position);
    };
    // /city?spawn=circus: on the midway inside the arch, looking at the big top.
    heightsPlayerRef.current = player.position;
    // /city?spawn=chinatown: just south of the dragon gate, looking up the avenue.
    chinatownSpawnRef.current = () => {
      player.position.copy(chinatown.spawn);
      vel.set(0, 0, 0);
      onGround = false;
      camYaw = chinatown.spawnYaw;
    };
    chinatownActRef.current = () => {
      ensureAudioRef.current?.();
      return chinatown.act(player.position);
    };
    // /city?spawn=dudeheaven: just inside the doors, the directory ahead.
    dudeSpawnRef.current = () => {
      dude.close();
      player.position.copy(dude.spawn);
      vel.set(0, 0, 0);
      onGround = false;
      camYaw = dude.spawnYaw;
    };
    dudeActRef.current = () => {
      ensureAudioRef.current?.();
      return dude.act(player.position);
    };
    heightsSpawnRef.current = () => {
      player.position.copy(heights.spawn);
      vel.set(0, 0, 0);
      camYaw = heights.spawnYaw;
    };
    // /city?spawn=cntower: on the plaza in front of the CN Tower's doors, looking up at it.
    cnTowerSpawnRef.current = () => {
      const at = landmarks.spawnAt("cntower");
      if (!at) return;
      player.position.copy(at.pos);
      vel.set(0, 0, 0);
      onGround = false;
      camYaw = at.yaw;
    };
    marketActRef.current = () => {
      ensureAudioRef.current?.();
      market.act(player.position);
    };
    // Dev hook: `__cityMarket.night(true)` pins the look, `.release(n)` lets lanterns go.
    {
      let pin: boolean | null = null;
      marketNightPin = () => pin;
      (window as unknown as Record<string, unknown>).__cityMarket = {
        night: (n: boolean | null) => {
          pin = n;
        },
        act: () => market.act(player.position),
        clap: () => market.clap(),
        release: (n?: number) => market.release(n),
        ui: () => market.ui(),
        debug: () => market.debug(),
        go: () => marketSpawnRef.current?.(),
      };
    }
    bizSpawnRef.current = () => {
      player.position.copy(biz.spawn);
      vel.set(0, 0, 0);
      onGround = false;
      camYaw = biz.spawnYaw;
    };
    // Dev hook: `__cityBiz.ui()`, `.buy("tacos")`, `.age(3)` winds the tills on.
    (window as unknown as Record<string, unknown>).__cityBiz = {
      ui: () => biz.ui(),
      act: () => biz.act(player.position),
      buy: (id: Parameters<typeof biz.buy>[0]) => biz.buy(id),
      collect: (id: Parameters<typeof biz.collect>[0]) => biz.collect(id),
      serve: (id: Parameters<typeof biz.serve>[0]) => biz.serve(id),
      upgrade: (id: Parameters<typeof biz.upgrade>[0]) => biz.upgrade(id),
      rename: (id: Parameters<typeof biz.rename>[0], n: string) => biz.rename(id, n),
      age: (h: number) => biz.age(h),
      reset: () => biz.reset(),
      debug: () => biz.debug(),
      owned: () => biz.owned(),
      go: () => bizSpawnRef.current?.(),
      sell: (id: Parameters<typeof biz.sell>[0]) => biz.sell(id, true),
      insure: (id: Parameters<typeof biz.insure>[0]) => biz.insure(id),
      portfolio: () => biz.portfolio(),
      carts: () => biz.kioskSpots(),
      sync: () => biz.sync(),
      mode: () => biz.mode(),
      // Stand in front of a cart, looking at it.
      cart: (id: string) => {
        const k = biz.kioskSpots().find((c) => c.id === id);
        if (!k) return false;
        player.position.set(k.pos.x + Math.sin(k.yaw) * 3.2, k.pos.y + 1, k.pos.z + Math.cos(k.yaw) * 3.2);
        vel.set(0, 0, 0);
        onGround = false;
        camYaw = k.yaw;
        return true;
      },
      coins: (n: number) => {
        vibeBalanceRef.current = n;
        setVibeBalanceTick((k) => k + 1);
      },
    };
    // ?spawn=marina|mielke|spaceport (go("mars") is the Starliner's spot on Mars)
    spaceportSpawnRef.current = (where) => {
      const at: Record<string, [number, number, number, number]> = {
        marina: [184, 1.6, -200, -0.35],
        mielke: [258, 1.6, -341, Math.PI],
        spaceport: [spaceport.entrance.x, spaceport.entrance.y + 0.1, spaceport.entrance.z, -0.88],
        mars: [spaceport.marsSpawn.x, spaceport.marsSpawn.y + 0.1, spaceport.marsSpawn.z, 0],
      };
      const a = at[where] ?? at.marina;
      player.position.set(a[0], a[1], a[2]);
      vel.set(0, 0, 0);
      onGround = false;
      peakY = a[1];
      camYaw = a[3];
    };
    pierSpawnRef.current = () => {
      pier.hopOff();
      player.position.copy(pier.spawn);
      vel.set(0, 0, 0);
      onGround = false;
      camYaw = pier.spawnYaw;
    };
    pierHopRef.current = () => {
      const d = pier.hopOff();
      if (!d) return;
      player.position.copy(d);
      vel.set(0, 0, 0);
      onGround = false;
      if (danceId === "rest-bench" || danceId === "rest-ride") setDance(null, true);
    };
    pierActRef.current = () => {
      ensureAudioRef.current?.();
      if (pier.riding()) pierHopRef.current?.();
      else pier.act(player.position);
    };
    cruiseSpawnRef.current = (k) => {
      const at = cruise.spot(k);
      player.position.copy(at.pos);
      vel.set(0, 0, 0);
      onGround = false;
      peakY = at.pos.y;
      camYaw = at.yaw;
    };
    stepOutRef.current = () => {
      cruiseSpawnRef.current?.("lounge");
      const door = cruise.stepOut;
      player.position.x = door.from.x;
      player.position.z = door.from.z;
      camYaw = door.yaw;
      camPitch = 0.2;
      stepOut = { t: 0, leg: 0 };
    };
    cruiseActRef.current = () => {
      ensureAudioRef.current?.();
      cruise.act(player.position);
    };
    fairSpawnRef.current = (k) => {
      const d = fair.hopOff();
      void d;
      const at = fair.spot(k ?? "fair");
      player.position.copy(at.pos);
      vel.set(0, 0, 0);
      onGround = false;
      peakY = at.pos.y;
      camYaw = at.yaw;
    };
    fairHopRef.current = () => {
      const d = fair.hopOff();
      if (!d) return;
      player.position.copy(d);
      vel.set(0, 0, 0);
      onGround = false;
      if (danceId === "rest-bench") setDance(null, true);
    };
    fairActRef.current = () => {
      ensureAudioRef.current?.();
      if (fair.riding()) fairHopRef.current?.();
      else fair.act(player.position);
    };
    (window as unknown as Record<string, unknown>).__cityFair = {
      go: (k?: FairSpawn) => fairSpawnRef.current?.(k),
      act: () => fairActRef.current?.(),
      ui: () => fair.ui(),
      debug: () => fair.debug(),
      board: (k: "monorail" | "lift") => fair.board(k),
      hop: () => fairHopRef.current?.(),
      seek: (s: number) => fair.seek(s),
      freeze: (t: number | null) => fair.freeze(t),
    };
    parkSpawnRef.current = (k) => {
      park.hopOff(true);
      parkRiding = false;
      const spot = k ? park.spots[k] : { pos: park.spawn, yaw: park.spawnYaw };
      player.position.copy(spot.pos);
      vel.set(0, 0, 0);
      onGround = false;
      camYaw = spot.yaw;
    };
    parkHopRef.current = () => {
      const d = park.hopOff();
      if (!d) return;
      parkRiding = false;
      player.position.copy(d);
      vel.set(0, 0, 0);
      onGround = false;
      if (danceId === "rest-ride") setDance(null, true);
    };
    parkActRef.current = () => {
      ensureAudioRef.current?.();
      if (park.riding()) parkHopRef.current?.();
      else park.act(player.position);
    };
    (window as unknown as Record<string, unknown>).__cityPark = {
      go: (k?: ParkRide) => parkSpawnRef.current?.(k),
      act: () => parkActRef.current?.(),
      ui: () => park.ui(),
      view: () => park.toggleView(),
      debug: () => park.debug(),
      board: (k: ParkRide) => park.board(k),
      hop: () => parkHopRef.current?.(),
      freeze: (tau: number | null, k?: ParkRide) => park.freeze(tau, k),
      rideTag: () => park.rideTag(),
      rideAt: (t: string) => park.rideAt(t),
    };
    // /city?spawn=lifestar|commandcenter|cradle|lifelift.
    firstDoorSpawnRef.current = () => {
      const at = firstDoorRef.current?.spawn();
      if (!at) return;
      player.position.copy(at.pos);
      vel.set(0, 0, 0);
      onGround = false;
      peakY = at.pos.y;
      camYaw = at.yaw;
      camSnap = true;
    };
    lifeStarSpawnRef.current = (where) => {
      const at = lifeStar.spawn(where);
      player.position.copy(at.pos);
      vel.set(0, 0, 0);
      onGround = false;
      peakY = at.pos.y;
      camYaw = at.yaw;
      camSnap = true;
    };
    (window as unknown as Record<string, unknown>).__cityLifeStar = {
      ...lifeStar.dev,
      go: (where: StarSpawn = "dock") => lifeStarSpawnRef.current?.(where),
      put: (x: number, y: number, z: number, yaw?: number) => {
        const [wx, wy, wz] = lifeStar.dev.world(x, y, z);
        player.position.set(wx, wy, wz);
        vel.set(0, 0, 0);
        peakY = wy;
        if (yaw !== undefined) camYaw = yaw;
        camSnap = true;
      },
      at: () => lifeStar.dev.local(player.position),
      act: () => lifeStar.act(player.position),
      near: () => lifeStar.near(player.position),
      choose: (d: "explorer" | "artist" | "friend") => lifeStar.choose(d),
      ui: () => lifeStar.ui(player.position),
      dock: () => lifeStar.dock(player.position),
      share: (what: string) => lifeStar.onShare(what),
      /** Hold the trigger (or let go), as F does. */
      trigger: (on: boolean) => (starFireRef.current = on ? "button" : null),
      zoom: (d: number) => (camDist = d),
      eye: () => lifeStar.dev.local(camera.position),
      calls: () => renderer.info.render.calls,
      closeExhibit: () => lifeStar.closeExhibit(),
    };
    // /city?spawn=blueprint|longsteps|lanterncut|thepour|filingroom|firstgarden|longvine.
    blueprintSpawnRef.current = (where) => {
      const at = blueprint.spawn(where);
      player.position.copy(at.pos);
      vel.set(0, 0, 0);
      onGround = false;
      peakY = at.pos.y;
      camYaw = at.yaw;
      camSnap = true;
    };
    (window as unknown as Record<string, unknown>).__cityBlueprint = {
      ...blueprint.dev,
      go: (where: BlueprintSpawn = "door") => blueprintSpawnRef.current?.(where),
      /** Planet coordinates (its centre is the origin). */
      put: (x: number, y: number, z: number, yaw?: number) => {
        player.position.set(x, y, z).add(blueprint.group.position);
        vel.set(0, 0, 0);
        peakY = player.position.y;
        if (yaw !== undefined) camYaw = yaw;
        camSnap = true;
      },
      at: () => blueprint.dev.local(player.position),
      act: () => blueprint.act(player.position),
      near: () => blueprint.near(player.position),
      turn: (yaw: number) => void (camYaw = yaw),
      ui: () => blueprint.ui(player.position),
      dock: () => blueprint.dock(player.position),
      calls: () => renderer.info.render.calls,
    };
    // /city?spawn=glassjungle|junglebridge|canopywalk.
    jungleSpawnRef.current = (where) => {
      const at = jungle.spawn(where);
      player.position.copy(at.pos);
      vel.set(0, 0, 0);
      onGround = false;
      peakY = at.pos.y;
      camYaw = at.yaw;
      camSnap = true;
    };
    (window as unknown as Record<string, unknown>).__cityJungle = {
      ...jungle.dev,
      go: (where: JungleSpawn = "door") => jungleSpawnRef.current?.(where),
      /** Jungle coordinates (the middle of the floor is the origin). */
      put: (x: number, y: number, z: number, yaw?: number) => {
        jungle.spawn("door");
        player.position.set(x + JUNGLE_AT[0], y + JUNGLE_AT[1], z + JUNGLE_AT[2]);
        vel.set(0, 0, 0);
        peakY = player.position.y;
        if (yaw !== undefined) camYaw = yaw;
        camSnap = true;
      },
      at: () => jungle.dev.local(player.position),
      turn: (yaw: number) => void (camYaw = yaw),
      ui: () => jungle.ui(),
      vel: () => [vel.x, vel.y, vel.z],
      push: (x: number, y: number, z: number) => vel.set(x, y, z),
      calls: () => renderer.info.render.calls,
    };
    // /city?spawn=burj|skydeck|fountain.
    burjSpawnRef.current = (which) => {
      const at = burj.spawn(which);
      player.position.copy(at.pos);
      vel.set(0, 0, 0);
      onGround = false;
      peakY = at.pos.y;
      camYaw = at.yaw;
    };
    burjActRef.current = () => {
      ensureAudioRef.current?.();
      burj.act(player.position);
    };
    (window as unknown as Record<string, unknown>).__cityBurj = {
      go: (which: BurjSpawn = "burj") => burjSpawnRef.current?.(which),
      act: () => burjActRef.current?.(),
      ui: () => burj.ui(),
      debug: () => burj.debug(),
      show: () => burj.startShow(),
      freezeShow: (t: number | null) => burj.freezeShow(t),
      jump: () => burj.jumpNow(),
      sim: (s: number, steer?: number, brake?: number) => burj.sim(s, steer, brake),
      steer: (s: number) => burj.steer(s),
      brake: (on: boolean) => burj.brake(on),
      pull: () => burj.pull(),
    };
    (window as unknown as Record<string, unknown>).__cityCruise = {
      go: (k?: CruiseSpot) => cruiseSpawnRef.current?.(k ?? "ship"),
      act: () => cruiseActRef.current?.(),
      ui: () => cruise.ui(),
      debug: () => cruise.debug(),
      board: (k: "tender" | "tender-back") => cruise.board(k),
      /** Take the yacht's helicopter, then steer it with `heliSim`. */
      fly: () => cruiseFly?.(),
      heli: () => ({ flying: activeMountRef.current === "helicopter" && flyingHeli === yachtHeli, parked: parkedHelis.has(yachtHeli), flight: mountFlight ? { ...mountFlight } : null, at: yachtHeli.body.position.toArray() }),
      /** Step the flight `s` seconds at 30 Hz with a held input, no frames. */
      heliSim: (input: { throttle?: number; steer?: number; flap?: boolean; dive?: boolean }, s: number) => {
        if (!mountFlight || activeMountRef.current !== "helicopter") return null;
        const c = { throttle: input.throttle ?? 0, steer: input.steer ?? 0, flap: !!input.flap, dive: !!input.dive };
        for (let t = 0; t < s; t += 1 / 30) {
          const floor = supportHeightAt(mountFlight.x, mountFlight.z, mountFlight.y);
          stepMount(mountFlight, c, 1 / 30, Math.max(0, floor), "helicopter");
        }
        flyingHeli.pose = { x: mountFlight.x, y: mountFlight.y, z: mountFlight.z, yaw: mountFlight.yaw, bank: 0, flap: c.flap };
        player.position.set(mountFlight.x, mountFlight.y + MOUNT_SEAT, mountFlight.z);
        return { ...mountFlight };
      },
      land: () => mountActionRef.current?.(null),
      skip: (s: number) => cruise.skip(s),
      horn: () => cruise.horn(),
      boxes: () => cruise.boxes,
    };
    (window as unknown as Record<string, unknown>).__cityPier = {
      go: () => pierSpawnRef.current?.(),
      act: () => pierActRef.current?.(),
      ui: () => pier.ui(),
      debug: () => pier.debug(),
      board: (k: "wheel" | "carousel") => pier.board(k),
      hop: () => pierHopRef.current?.(),
      settle: (s: number) => pier.settle(s),
      warpTo: (x: number, z: number) => {
        player.position.set(x, 2, z);
        vel.set(0, 0, 0);
        onGround = false;
      },
    };
    marketSpawnRef.current = () => {
      player.position.copy(market.spawn);
      vel.set(0, 0, 0);
      onGround = false;
      camYaw = market.spawnYaw;
    };
    // /city?spawn=ballpark: inside the gate, looking up the diamond.
    ballparkSpawnRef.current = () => {
      ballpark.leave();
      player.position.copy(ballpark.spawn);
      vel.set(0, 0, 0);
      onGround = false;
      camYaw = ballpark.spawnYaw;
    };
    ballparkActRef.current = () => {
      ensureAudioRef.current?.();
      if (ballpark.seated()) {
        ballparkStandRef.current?.();
        return;
      }
      ballparkSeatWas = false;
      ballpark.act(player.position);
    };
    ballparkStandRef.current = () => {
      ballparkSeatWas = false;
      const d = ballpark.standUp();
      if (!d) return;
      player.position.copy(d);
      vel.set(0, 0, 0);
      onGround = false;
      if (danceId === "rest-bench") setDance(null, true);
    };
    ballparkLeaveRef.current = () => {
      const d = ballpark.leave();
      if (!d) return;
      player.position.copy(d);
      vel.set(0, 0, 0);
      camYaw = 0;
      camPitch = 0.3;
      if (danceId === "rest-bat") setDance(null, true);
    };
    // Dev hook: drive the derby without a frame rate.
    (window as unknown as Record<string, unknown>).__cityBallpark = {
      go: () => ballparkSpawnRef.current?.(),
      plate: () => {
        ballpark.leave();
        player.position.set(ballpark.spawn.x - 1, ballpark.spawn.y, ballpark.spawn.z - 25);
        vel.set(0, 0, 0);
      },
      act: () => ballparkActRef.current?.(),
      swing: () => ballpark.swing(),
      swingAt: (err: number, aim?: [number, number], power?: number) => {
        const o = ballpark.swingAt(err, aim, power);
        return o && { verdict: o.verdict, feet: o.feet, t: o.t, land: o.land };
      },
      press: () => ballpark.press(),
      release: () => ballpark.release(),
      aim: (nx: number, ny: number) => ballpark.aimAtNdc(nx, ny),
      setAim: (x: number, y: number) => ballpark.setAim(x, y),
      settle: (sec: number) => ballpark.settle(sec),
      again: () => ballpark.again(),
      leave: () => ballparkLeaveRef.current?.(),
      ui: () => ballpark.ui(),
      debug: () => ballpark.debug(),
      ride: (dir: "up" | "down") => ballpark.ride(dir),
      actUp: () => ballpark.actUp(),
      sit: () => {
        ballparkSeatWas = false;
        return ballpark.sit(player.position);
      },
      stand: () => ballparkStandRef.current?.(),
      seated: () => ballpark.seated(),
      gameAt: (sec: number | null) => ballpark.gameAt(sec),
      stands: () => {
        // On the field by the third-base side of the lower bowl, for a seat.
        ballpark.leave();
        player.position.set(ballpark.spawn.x - 13, ballpark.spawn.y, ballpark.spawn.z - 30);
        vel.set(0, 0, 0);
      },
      hill: () => {
        ballpark.leave();
        player.position.copy(ballpark.entrance);
        vel.set(0, 0, 0);
        onGround = false;
      },
    };
    circusSpawnRef.current = () => {
      if (circus.riding()) circus.hopOff();
      circus.knifeLeave();
      player.position.copy(circus.spawn);
      vel.set(0, 0, 0);
      onGround = false;
      camYaw = circus.spawnYaw;
    };
    circusActRef.current = () => {
      ensureAudioRef.current?.();
      const wasKnife = circus.knifeActive();
      if (wasKnife) {
        circusKnifeLeaveRef.current?.();
        return;
      }
      circus.act(player.position);
      if (circus.knifeActive()) {
        // Into your own eyes at the counter, looking at the board.
        camYaw = 0;
        camPitch = 0.17;
      }
    };
    circusHopRef.current = () => {
      const d = circus.hopOff();
      if (!d) return;
      player.position.copy(d);
      vel.set(0, 0, 0);
      onGround = false;
      if (danceId === "rest-ride") setDance(null, true);
    };
    circusKnifeLeaveRef.current = () => {
      const d = circus.knifeLeave();
      if (!d) return;
      player.position.copy(d);
      vel.set(0, 0, 0);
      camYaw = Math.PI;
      camPitch = 0.3;
    };
    // /city?spawn=wilds|pyramid|tomb|sphinx|watchers|falls|statue|wildsbridge.
    wildsSpawnRef.current = (which) => {
      const at = wilds.spawn(which);
      player.position.copy(at.pos);
      vel.set(0, 0, 0);
      onGround = false;
      camYaw = at.yaw;
    };
    wildsActRef.current = () => {
      ensureAudioRef.current?.();
      wilds.act(player.position);
    };
    (window as unknown as Record<string, unknown>).__cityWilds = {
      go: (which: WildsSpawn = "wilds") => wildsSpawnRef.current?.(which),
      act: () => wilds.act(player.position),
      ui: () => wilds.ui(),
      light: (sign: "star" | "sun" | "wave" | "moon") => wilds.light(sign),
      answer: (i: number) => wilds.answer(i),
      launch: () => wilds.launch(),
      height: (x: number, z: number) => wilds.heightAt(x, z),
      debug: () => wilds.debug(),
      spawns: () => Object.keys(WILDS_SPAWNS),
      resetScarabs: () => wilds.resetScarabs(),
      pull: (side: "left" | "right") => wilds.pull(side),
      watchers: wilds.watchers,
      chariot: wilds.chariot,
      gladiator: wilds.gladiator,
    };
    // /city?spawn=zoo: on the plaza inside the gate, looking at the jeep.
    zooSpawnRef.current = () => {
      player.position.copy(zoo.spawn);
      vel.set(0, 0, 0);
      onGround = false;
      camYaw = zoo.spawnYaw;
    };
    zooActRef.current = () => {
      ensureAudioRef.current?.();
      zoo.act(player.position);
    };
    zooSnapRef.current = () => {
      zoo.snap(player.position);
    };
    zooHopRef.current = () => {
      const d = zoo.hopOff();
      if (!d) return;
      player.position.copy(d);
      vel.set(0, 0, 0);
      if (danceId === "rest-bench") setDance(null, true);
    };
    // E at the ashram: a mat, a cushion, the bowl or the pool. Starting a
    // session puts you on your spot, facing the right way, camera behind.
    ashramActRef.current = () => {
      const r = ashram.act(player.position);
      if (!r?.place) return;
      ensureAudioRef.current?.();
      player.position.copy(r.place.pos);
      vel.set(0, 0, 0);
      modelYaw = r.place.yaw;
      modelHolder.rotation.y = modelYaw;
      camYaw = r.place.yaw + Math.PI;
    };
    // E at a bench: sit on the nearest spot along it, facing out (or, on a
    // backless one, the way you were looking). E again, or any step, stands
    // you up; the frame loop notices the pose went.
    benchSitRef.current = () => {
      if (benchSeat) {
        benchSeat = null;
        if (danceId === "rest-bench") setDance(null, true);
        return;
      }
      const s = findBench(cityBenches, player.position, camYaw + Math.PI);
      if (!s) return;
      ensureAudioRef.current?.();
      player.position.set(s.x, s.y + 0.02, s.z);
      vel.set(0, 0, 0);
      modelYaw = s.yaw;
      modelHolder.rotation.y = modelYaw;
      camYaw = s.yaw + Math.PI;
      setDance("rest-bench", true);
      benchSeat = s;
    };
    // /city?spawn=opera: the back of the Concert Hall, facing the orchestra.
    operaSpawnRef.current = () => {
      player.position.copy(opera.spawn);
      vel.set(0, 0, 0);
      onGround = false;
      camYaw = Math.PI;
    };
    // /city?spawn=gallery drops visitors in the Vibe Gallery, facing the Penguin Legion.
    gallerySpawnRef.current = () => {
      player.position.copy(gallery.spawn);
      vel.set(0, 0, 0);
      onGround = false;
      camYaw = gallery.spawnYaw;
    };
    // /city?spawn=heist: the Building Department's forecourt, Vibey waiting with a moustache.
    bureauGoRef.current = () => {
      if (!enteredRef.current || drivingKartRef.current >= 0 || activeMountRef.current) return;
      player.position.set(BUREAU_HQ.x - 2, 0.2, BUREAU_HQ.street - 1);
      vel.set(0, 0, 0);
      onGround = false;
      camYaw = 0;
      modelYaw = Math.PI;
    };
    nightlyGoRef.current = () => {
      if (!enteredRef.current || drivingKartRef.current >= 0 || activeMountRef.current) return;
      const k = nightly.clock().kind;
      if (k === "concert") concertSpawnRef.current?.();
      else if (k === "bureau") bureauGoRef.current?.();
      else {
        // The console's deck at Cape Vibe, facing the rocket.
        player.position.copy(launch.entrance).add(new THREE.Vector3(0, 0.4, 0));
        vel.set(0, 0, 0);
        onGround = false;
        camYaw = Math.PI;
        modelYaw = 0;
      }
      camSnap = true;
      soundsRef.current?.chime(7);
    };
    (window as unknown as Record<string, unknown>).__cityNightly = {
      clock: () => nightly.clock(),
      debug: () => nightly.debug(),
      seek: (what: string | null, kind?: NightlyKind | null) => nightly.seek(what, kind),
      go: () => nightlyGoRef.current?.(),
      at: () => nightly.at(player.position),
      shows: NIGHTLY_SHOWS,
    };
    (window as unknown as Record<string, unknown>).__cityBureau = {
      seek: (what: string | null) => bureau.seek(what),
      debug: () => bureau.debug(),
      hud: () => bureau.hud(),
      ledger: () => bureau.ledger(),
      go: () => bureauGoRef.current?.(),
      read: (on = true) => setBureauReader(on),
      rip: (on: boolean) => { bureauRipRef.current = on; },
      absorb: (v: unknown) => bureau.absorb(v),
      warp: (x: number, z: number) => { player.position.set(x, 0.3, z); vel.set(0, 0, 0); onGround = false; },
    };
    heistSpawnRef.current = () => {
      player.position.copy(HEIST_SPAWN);
      vel.set(0, 0, 0);
      onGround = false;
      camYaw = HEIST_SPAWN_YAW;
    };
    moonSpawnRef.current = () => {
      player.position.copy(moonWorld.spawn);
      vel.set(0, 0, 0);
      onGround = false;
    };
    // /city?spawn=mars drops visitors onto the Mars landing pad.
    marsSpawnRef.current = () => {
      player.position.copy(marsWorld.spawn);
      vel.set(0, 0, 0);
      onGround = false;
    };
    // /city?spawn=tjs drops visitors onto TJ's Galaxy plaza.
    tjsSpawnRef.current = () => {
      player.position.copy(tjsWorld.spawn);
      vel.set(0, 0, 0);
      onGround = false;
    };

    // ---- Enter / exit the Gremlin Mines ----------------------------
    // Saves your character + jetpack, teleports you down, swaps you
    // into a Ninja skin. Exiting restores everything in place.
    enterUndergroundRef.current = () => {
      const p = player.position;
      // Pick a Ninja character (prefer the male, fall back to anything
      // starting with "Ninja_", then to current).
      const ninja =
        CHARACTERS.find((c) => c.name === "Ninja_Male") ??
        CHARACTERS.find((c) => c.name.startsWith("Ninja_")) ??
        CHARACTERS.find((c) => c.name === charRef.current) ??
        CHARACTERS[0];
      ninjaStateRef.current = {
        prevChar: charRef.current,
        prevJet: localStorage.getItem("city.jetpack") || "stock",
        returnPos: { x: p.x, y: p.y, z: p.z },
      };
      // Swap character (visual only — don't broadcast to the lobby pick).
      if (ninja && ninja.name !== charRef.current) {
        loadPilotRef.current?.(ninja.name);
        charRef.current = ninja.name;
        setCharName(ninja.name);
      }
      // Park the jetpack so Space becomes the jump button down here.
      applyJetpackRef.current?.("none");
      setEquippedJetpack("none");
      // Teleport to the cavern spawn (above the floor → flutter down
      // through the purple mist column).
      const sp = undergroundWorld.spawn;
      player.position.set(sp.x, sp.y, sp.z);
      vel.set(0, 0, 0);
      onGround = false;
      peakY = sp.y;
      undergroundActiveRef.current = true;
      setUnderground(true);
      setBossHp(undergroundWorld.bossHpRemaining());
      // Fresh run: full hearts, empty scoreboard.
      minesHeartsRef.current = MINES_HEARTS;
      bossWarnRef.current = false;
      setMinesHearts(MINES_HEARTS);
      setMinesStomps(0);
      setMinesGold(0);
      setMinesKo(0);
      setBossWarning(false);
      setEnterFx(Date.now());
    };
    exitUndergroundRef.current = () => {
      const st = ninjaStateRef.current;
      // Restore character + jetpack.
      if (st) {
        if (st.prevChar && st.prevChar !== charRef.current) {
          loadPilotRef.current?.(st.prevChar);
          charRef.current = st.prevChar;
          setCharName(st.prevChar);
        }
        applyJetpackRef.current?.(st.prevJet);
        setEquippedJetpack(st.prevJet);
        // Pop you a couple metres above the portal you came in through.
        player.position.set(st.returnPos.x, st.returnPos.y + 2, st.returnPos.z);
      } else {
        // Fallback: drop into plaza.
        player.position.set(0, 6, 6);
      }
      vel.set(0, 0, 0);
      onGround = false;
      // Reset airborne tracking so the long teleport up doesn't trip
      // fall damage on the very next landing.
      peakY = player.position.y;
      wallJumpUsed = false;
      undergroundActiveRef.current = false;
      undergroundInvulnRef.current = 0;
      bossWarnRef.current = false;
      setUnderground(false);
      setBossWarning(false);

      // Reset the mines so the next run starts fresh.
      undergroundWorld.reset();
      setBossHp(undergroundWorld.bossHpRemaining());
      minesHeartsRef.current = MINES_HEARTS;
      setMinesHearts(MINES_HEARTS);
    };


    // __cityDebug.teleport(330, 130, -30) drops you over the island.
    // __cityDebug.zeppelin() returns the live deck center [x, y, z].
    // player() / setCam() exist so headless tests can assert and frame.
    const devWindow = window as unknown as {
      __cityDebug?: {
        teleport: (x: number, y: number, z: number) => void;
        mount: (kind: MountKind | null) => void;
        mountState: () => { kind: MountKind | null; flight: FlightState | null; };
        skyTag: (on: boolean) => void;
        skyState: () => ReturnType<typeof mp.skyState>;
        peerStates: () => ReturnType<typeof mp.peerStates>;
        identity: (name: string, character: string) => void;
        mountPose: (x: number, y: number, z: number) => void;
        zeppelin: () => [number, number, number];
        player: () => [number, number, number];
        weather: (kind: string) => void;
        setCam: (yaw: number, pitch?: number, dist?: number) => void;
        emblemFun: () => void;
        support: (x: number, y: number, z: number) => number;
        boxesNear: (x: number, z: number) => Array<Record<string, number>>;
        mines: () => [boolean, boolean, number, number, number];
        minesRun: () => {
          hearts: number; bossHp: number; boss: string; bossDist: number;
          bossAt: [number, number, number];
        };
        snapshot: (near?: number, type?: string) => string;
        census: () => unknown;
        memory: () => unknown;
        indoorsAt: (x: number, y: number, z: number) => string | null;
        camBehindWall: () => boolean;
        camPose: () => {
          near: number; dist: number; pitch: number; yaw: number;
          x: number; y: number; z: number; px: number; py: number; pz: number;
        };
        heistGo: () => void;
        heistPos: () => [number, number, number] | null;
        rebelRemote: (ev: RebelEvent) => void;
        rebelState: () => { active: boolean; wave: number; kills: number; hp: number; seed: number };
        addVibe: (n: number) => void;
        residentNear: (x: number, z: number) => { name: string; x: number; y: number; z: number } | null;
        atmos: () => Record<string, unknown>;
        /**
         * The state of THE BASEMENT's two doors.
         *
         * Exposed because the cooldown that stops them ping-ponging is counted
         * in SIMULATED seconds, and a headless harness on a software renderer
         * gets about fifteen milliseconds of those per wall-clock second — so
         * `sleep(4000)` after stepping on a pad proves nothing, and reported
         * both doors as broken when both worked. A harness should wait for the
         * condition, not for a guess at how long it takes.
         */
        clubDoor: () => { cool: number; onGround: boolean; dStair: number; dExit: number };
      };
    };
    devWindow.__cityDebug = {
      mount: (kind) => mountActionRef.current?.(kind),
      mountState: () => ({kind:activeMountRef.current,flight:mountFlight ? {...mountFlight} : null}),
      skyTag: (on) => { skyTagRef.current=on; setSkyTagOn(on); },
      skyState: () => mp.skyState(),
      peerStates: () => mp.peerStates(),
      identity: (name, character) => {
        mp.setName(name); setPlayerName(name);
        charRef.current=character; setCharName(character); loadPilotRef.current?.(character);
      },
      mountPose: (x,y,z) => {
        if (mountFlight) { mountFlight.x=x; mountFlight.y=y-MOUNT_SEAT; mountFlight.z=z; }
        player.position.set(x,y,z); vel.set(0,0,0);
        mp.update(0.05,{x,y,z,yaw:mountFlight?.yaw ?? modelYaw,air:!!mountFlight,char:charRef.current,mount:activeMountRef.current,skyTag:skyTagRef.current});
      },
      teleport: (x, y, z) => {
        player.position.set(x, y, z);
        vel.set(0, 0, 0);
      },
      clubDoor: () => ({
        cool: +clubDoorCooldown.toFixed(3),
        onGround: onGroundForDebug,
        dStair: +player.position.distanceTo(STAIR).toFixed(2),
        dExit: +player.position.distanceTo(club.exit).toFixed(2),
      }),
      zeppelin: () => {
        const z = skyIslands.zeppelin;
        return [z.pos.x, z.pos.y + z.deckY, z.pos.z];
      },
      /**
       * What the atmosphere ACTUALLY is right now.
       *
       * Reading an underwater scene off a screenshot does not work. "The
       * seabed looks too bright and unfogged" has at least four causes that
       * produce the same picture — fog not reaching the material, the fog
       * range not collapsing, the key light not being absorbed, or the sand
       * simply being a pale colour — and picking between them by eye is how an
       * afternoon disappears. These are the numbers.
       */
      atmos: () => {
        const f = scene.fog as THREE.Fog;
        const bed = ocean.bedMaterial as THREE.MeshStandardMaterial;
        return {
          fogNear: f.near,
          fogFar: f.far,
          fogColor: `#${f.color.getHexString()}`,
          background: `#${(scene.background as THREE.Color).getHexString()}`,
          ambient: `${ambient.intensity.toFixed(2)} #${ambient.color.getHexString()}`,
          hemi: `${hemi.intensity.toFixed(2)} #${hemi.color.getHexString()}`,
          sun: `${moonlight.intensity.toFixed(2)} #${moonlight.color.getHexString()}`,
          // The seabed's own material, since it is the thing being judged.
          bedFog: bed.fog,
          bedColor: `#${bed.color.getHexString()}`,
          bedVertexColors: bed.vertexColors,
        };
      },
      player: () => [player.position.x, player.position.y, player.position.z],
      /** God mode weather without the popover: clear, rain, storm, snow, fog... */
      weather: (kind: string) => setWeatherRef.current?.(kind as WeatherKind),
      setCam: (yaw, pitch, dist) => {
        camYaw = yaw;
        if (pitch !== undefined) camPitch = pitch;
        if (dist !== undefined) camDist = dist;
      },
      emblemFun: () => triggerEmblemFun(),
      // Physics probes for headless ground-truth tests.
      support: (x, y, z) => supportHeightAt(x, z, y),
      boxesNear: (x, z) =>
        boxes
          .filter(
            (b) =>
              x >= b.minX - 2 && x <= b.maxX + 2 && z >= b.minZ - 2 && z <= b.maxZ + 2,
          )
          .map((b) => ({ ...b })),
      mines: () => [
        undergroundWorld.isInside(player.position),
        undergroundActiveRef.current,
        undergroundWorld.spawn.x,
        undergroundWorld.spawn.y,
        undergroundWorld.spawn.z,
      ],
      // Live run state, so a headless play-test can assert that the
      // clan actually lands hits and the boss actually charges.
      minesRun: () => {
        const bp = undergroundWorld.bossPos();
        return {
          hearts: minesHeartsRef.current,
          bossHp: undergroundWorld.bossHpRemaining(),
          boss: undergroundWorld.bossPhase(),
          bossDist: Math.hypot(bp.x - player.position.x, bp.z - player.position.z),
          bossAt: [bp.x, bp.y, bp.z] as [number, number, number],
        };
      },
      // Render one fresh frame and read it back in the same task —
      // works without preserveDrawingBuffer, so headless tests can
      // take reliable stills of the world.
      /**
       * Render one frame right now and read the canvas back.
       *
       * `near` re-renders the SAME frame with a different near plane, which is
       * the only way to see z-fighting in a still: two surfaces at the same
       * depth pick a winner and hold it, so a frozen frame looks fine and the
       * shimmer only appears once the camera moves. Nudge the near plane by a
       * hair and every pixel whose winner depended on depth precision swaps —
       * with nothing else in the world having moved, since both renders happen
       * inside one synchronous call. See `scripts/city-flicker.mjs`.
       */
      /**
       * What one frame actually costs: draw calls, triangles, live shader
       * programs, lights, shadow casters, and which top-level groups own the
       * visible meshes. "Glitchy when you look at a lot" is a budget problem
       * before it is anything else, and this is the budget.
       */
      /** Rough GPU bytes by top-level group (geometry buffers + textures, each counted once). */
      memory: () => {
        const seenGeo = new Set<unknown>();
        const seenTex = new Set<unknown>();
        const texBytes = (t: THREE.Texture) => {
          const img = t.image as { width?: number; height?: number; data?: ArrayBufferView } | undefined;
          if (!img) return 0;
          const w = img.width ?? 0, h = img.height ?? 0;
          const cube = Array.isArray(t.image) ? 6 : 1;
          return Math.round(w * h * 4 * (t.generateMipmaps ? 1.33 : 1) * cube);
        };
        const out: Record<string, { geo: number; tex: number }> = {};
        const big: Array<[string, number]> = [];
        const kinds: Record<string, number> = {};
        scene.children.forEach((top, i) => {
          const g = (out[`${i}:${top.name || top.type}`] = { geo: 0, tex: 0 });
          top.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.geometry && !seenGeo.has(m.geometry)) {
              seenGeo.add(m.geometry);
              for (const a of Object.values(m.geometry.attributes)) g.geo += (a as THREE.BufferAttribute).array?.byteLength ?? 0;
              if (m.geometry.index) g.geo += m.geometry.index.array.byteLength;
              const im = m as THREE.InstancedMesh;
              if (im.isInstancedMesh) g.geo += im.instanceMatrix.array.byteLength;
            }
            const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
            for (const mat of mats) {
              for (const v of Object.values(mat as unknown as Record<string, unknown>)) {
                const t = v as THREE.Texture;
                if (t && t.isTexture && !seenTex.has(t)) {
                  seenTex.add(t);
                  const b = texBytes(t);
                  g.tex += b;
                  const img = t.image as { width?: number; height?: number; src?: string; tagName?: string } | undefined;
                  const kind = String(img?.tagName ?? img?.constructor?.name ?? "none");
                  kinds[kind] = (kinds[kind] ?? 0) + b;
                  big.push([`${top.name || i} ${t.name || ""} ${img?.tagName ?? img?.constructor?.name ?? ""} ${img?.width}x${img?.height} ${(img?.src ?? "").slice(-40)}`, b]);
                }
              }
            }
          });
        });
        const mb = (n: number) => +(n / 1048576).toFixed(1);
        const rows = Object.entries(out)
          .map(([k, v]) => [k, mb(v.geo), mb(v.tex)] as [string, number, number])
          .filter((r) => r[1] + r[2] > 0.5)
          .sort((a, b) => b[1] + b[2] - (a[1] + a[2]));
        const tot = rows.reduce((s, r) => [s[0] + r[1], s[1] + r[2]], [0, 0]);
        return { geoMB: +tot[0].toFixed(1), texMB: +tot[1].toFixed(1), textures: seenTex.size, geometries: seenGeo.size, info: { ...renderer.info.memory }, rows, kinds: Object.fromEntries(Object.entries(kinds).map(([k, v]) => [k, mb(v)])), big: big.sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, b]) => [k, mb(b)]) };
      },
      census: () => {
        renderer.info.autoReset = false;
        renderer.info.reset();
        glitchGuard.begin(camera, canvas.clientHeight);
        renderer.shadowMap.needsUpdate = false;
        renderer.render(scene, camera);
        glitchGuard.end();
        const viewCalls = renderer.info.render.calls;
        renderer.info.reset();
        glitchGuard.begin(camera, canvas.clientHeight);
        renderer.shadowMap.needsUpdate = true;
        renderer.render(scene, camera);
        glitchGuard.end();
        const info = {
          viewCalls,
          calls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          programs: renderer.info.programs?.length ?? 0,
          geometries: renderer.info.memory.geometries,
          textures: renderer.info.memory.textures,
        };
        renderer.info.autoReset = true;
        const frustum = new THREE.Frustum().setFromProjectionMatrix(
          new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
        );
        const groups: Record<string, { meshes: number; inView: number; tris: number; casters: number; transparent: number }> = {};
        let point = 0, spot = 0, pointVisible = 0, casters = 0, meshes = 0;
        const sph = new THREE.Sphere();
        const heavy: Array<[string, number, number]> = [];
        const pathOf = (o: THREE.Object3D) => {
          const parts: string[] = [];
          for (let p: THREE.Object3D | null = o; p && p !== scene; p = p.parent) parts.unshift(p.name || p.type);
          return parts.slice(0, 4).join("/");
        };
        scene.children.forEach((top, i) => {
          const key = `${i}:${top.name || top.type}`;
          const g = (groups[key] = { meshes: 0, inView: 0, tris: 0, casters: 0, transparent: 0 });
          top.traverseVisible((o) => {
            if ((o as THREE.PointLight).isPointLight) { point++; if ((o as THREE.PointLight).intensity > 0) pointVisible++; }
            if ((o as THREE.SpotLight).isSpotLight) spot++;
            const m = o as THREE.Mesh;
            if (!m.isMesh) return;
            meshes++;
            g.meshes++;
            if (m.castShadow) { casters++; g.casters++; }
            const mat = m.material as THREE.Material;
            if (mat && !Array.isArray(mat) && mat.transparent) g.transparent++;
            const geo = m.geometry;
            if (!geo.boundingSphere) geo.computeBoundingSphere();
            sph.copy(geo.boundingSphere!).applyMatrix4(m.matrixWorld);
            if (m.frustumCulled === false || frustum.intersectsSphere(sph)) {
              g.inView++;
              const idx = geo.index ? geo.index.count : (geo.attributes.position?.count ?? 0);
              const inst = (m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1;
              const t = Math.round((idx / 3) * inst);
              g.tris += t;
              if (t > 20000) heavy.push([pathOf(m) + ` @${sph.center.x.toFixed(0)},${sph.center.y.toFixed(0)},${sph.center.z.toFixed(0)} ${(m.material as THREE.Material).type}${(m as THREE.SkinnedMesh).isSkinnedMesh ? " skinned" : ""} ${m.geometry.name || ""}`, t, +sph.radius.toFixed(1)]);
            }
          });
        });
        const top = Object.entries(groups)
          .filter(([, g]) => g.meshes > 0)
          .sort((a, b) => b[1].inView - a[1].inView)
          .slice(0, 40);
        heavy.sort((a, b) => b[1] - a[1]);
        return { guard: glitchGuard.stats(), info, point, pointVisible, spot, casters, meshes, pixelRatio: renderer.getPixelRatio(), top, heavy: heavy.slice(0, 20) };
      },
      snapshot: (near?: number, type = "image/png") => {
        const prev = camera.near;
        if (near !== undefined) {
          camera.near = near;
          camera.updateProjectionMatrix();
        }
        renderer.render(scene, camera);
        const url = canvas.toDataURL(type, 0.92);
        if (near !== undefined) {
          camera.near = prev;
          camera.updateProjectionMatrix();
        }
        return url;
      },
      /**
       * Where the camera actually IS, as opposed to where it was told to go.
       *
       * `__cityCam` is a request, not a guarantee: the arrival swoop, fast
       * travel and the kart chase all drive the camera too, and any of them
       * firing mid-run silently rehomes it. A harness that cannot read the
       * pose back cannot tell a fixed camera from a drifting one — which is
       * how a flicker measurement came back saying a fix had made things
       * worse, when what had actually changed was the zoom.
       */
      // Which building (if any) a point is inside: the camera wall check is
      // verified by asking it of the camera and the player and comparing.
      // True when a collision box (a wall, a slab, a roof) sits between the
      // player's head and the camera, i.e. the camera is looking through it.
      camBehindWall: () =>
        collision.segmentFraction(
          player.position.x, player.position.y + 1.5, player.position.z,
          camera.position.x, camera.position.y, camera.position.z, 0,
        ) < 0.999,
      indoorsAt: (x: number, y: number, z: number) => {
        const p = new THREE.Vector3(x, y, z);
        if (cinema.contains(p)) return "cinema";
        if (hideouts.contains(p)) return "warehouse";
        if (arcade.contains(p)) return "arcade";
        if (club.contains(p)) return "club";
        if (opera.contains(p)) return "opera";
        if (gallery.contains(p)) return "gallery";
        if (ashram.inHall(p)) return "ashram";
        if (airport.indoors(p)) return "airport";
        if (landmarks.indoors(p)) return "landmark";
        if (heights.contains(p)) return "heights";
        if (chinatown.indoors(p)) return "dim sum hall";
        if (dude.indoors(p)) return "dude heaven";
        return null;
      },
      camPose: () => ({
        near: camera.near,
        far: camera.far,
        fogNear: (scene.fog as THREE.Fog | null)?.near,
        fogFar: (scene.fog as THREE.Fog | null)?.far,
        dist: camDist,
        pitch: camPitch,
        yaw: camYaw,
        x: camera.position.x,
        y: camera.position.y,
        z: camera.position.z,
        // The player too, so a harness can tell "posed" from "arrived": the
        // chase camera EASES to its target, and the requested distance is only
        // real once the camera is actually that far from what it is orbiting.
        px: player.position.x,
        py: player.position.y,
        pz: player.position.z,
      }),
      heistGo: () => {
        chaseNextAt = 0;
      },
      heistPos: () => {
        if (!heistChase.isActive()) return null;
        const p = heistChase.pos();
        return [p.x, p.y, p.z];
      },
      rebelRemote: (ev) => rebelRemoteRef.current?.(ev),
      rebelState: () => rebel.state(),
      // Test aid: grant ✦ so economy features (SnackFe, shop) can be
      // exercised headlessly without grinding gems first.
      addVibe: (n: number) => {
        vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + n;
        setVibeBalanceTick((k) => k + 1);
      },
      // Test aid: locate the nearest AI resident so headless runs can
      // frame its name label without knowing where it wandered.
      residentNear: (x: number, z: number) => {
        const n = agentResidents.getNearestAgent(x, 0, z, 99999);
        if (!n) return null;
        const p = agentResidents.getAgentPosition(n.agentId);
        return p ? { name: n.name, x: p.x, y: p.y, z: p.z } : null;
      },
    };

    // ---- /live: the world streams itself -----------------------------
    // An AI director cuts between residents and points of interest, and
    // the event stream feeds both the cuts and the broadcast ticker.
    let liveDirector: ReturnType<typeof createLiveDirector> | null = null;
    let liveFeed: ReturnType<typeof createWorldEventFeed> | null = null;
    if (isLive) {
      liveDirector = createLiveDirector({
        moveTo: (x, y, z) => {
          player.position.set(x, y, z);
          vel.set(0, 0, 0);
        },
        aim: (yaw, pitch, dist) => {
          camYaw = yaw;
          if (pitch !== undefined) camPitch = pitch;
          if (dist !== undefined) camDist = dist;
        },
        cast: () => agentResidents.listAgents(),
        pois: [
          [ISLAND_X + SPAWN.x, ISLAND_TOP, ISLAND_Z + SPAWN.z, "the plaza"],
          [ISLAND_X + SITE.graffitiWall.x, ISLAND_TOP, ISLAND_Z + SITE.graffitiWall.z, "the graffiti wall"],
          [ISLAND_X + SITE.newsstand.x, ISLAND_TOP, ISLAND_Z + SITE.newsstand.z, "the newsstand"],
          [ISLAND_X + SITE.rosterBoard.x, ISLAND_TOP, ISLAND_Z + SITE.rosterBoard.z, "the roster board"],
          [ISLAND_X + SITE.studioEmbassy.x, ISLAND_TOP, ISLAND_Z + SITE.studioEmbassy.z, "the studio embassy"],
        ],
        onShot: (label) => setLiveShot(label),
      });
      liveFeed = createWorldEventFeed({
        onEvent: (ev) => {
          liveDirector?.notify(ev);
          const line = tickerLine(ev);
          if (line) setLiveLines((prev) => [...prev.slice(-5), line]);
        },
      });
    }

    const disposeVR = enableVR(renderer, canvas.parentElement!, {
      referenceSpace: "local-floor",
    });

    // True while the picker's flyover owns the camera (see flyoverRef).
    let flyActive = false;
    let flyDprDropped = false;
    let flyFrames = 0;
    let loadFramesN = 0;
    /*
     * The first draw used to compile every shader in the city (~260 programs)
     * in one go, inside `render`, and the tab froze for seconds behind the
     * loading screen: a tap on New or anything else in the top bar did nothing
     * until it was over (Jack, Dec 28 2026). So nothing is drawn until
     * `glitchGuard.warm()` has handed them to the browser and they have linked,
     * which a browser with KHR_parallel_shader_compile (desktop Chrome, Safari)
     * does off the main thread while the page keeps answering. Capped, so a
     * stuck link can only hold the first frame back, never the city. Without
     * the extension every program reports ready at once and nothing changes.
     */
    let firstDraw: "idle" | "compiling" | "go" = "idle";
    const holdFirstDraw = (): boolean => {
      if (firstDraw === "go") return false;
      if (firstDraw === "idle") {
        firstDraw = "compiling";
        const release = () => {
          window.clearTimeout(cap);
          firstDraw = "go";
        };
        const cap = window.setTimeout(release, smallScreen ? 8000 : 5000);
        glitchGuard.warm().then(release, release);
      }
      return (firstDraw as string) !== "go";
    };
    // The loading screen opens on the last frame this device saw, so every
    // half minute outdoors in the city a small copy of the frame is kept.
    let lastSnapAt = performance.now();
    // The resume note (src/city/resume.ts): a heartbeat every few seconds,
    // with the spot when you are standing somewhere a reload can put you back.
    let lastResumeAt = 0;
    const snapIndoors = (p: THREE.Vector3) =>
      cinema.contains(p) || hideouts.contains(p) || arcade.contains(p) || club.contains(p) ||
      opera.contains(p) || gallery.contains(p) || ashram.inHall(p) || landmarks.indoors(p) || airport.indoors(p) || heights.contains(p) || chinatown.indoors(p) || dude.indoors(p);
    /* Only the opt-in CityLoader (?loader, ?entry=carousel) ever shows the
       kept frame. Copying the WebGL canvas into a 2D one is a GPU readback
       plus a JPEG encode and a localStorage write on the main thread: a
       visible hitch every 30 s on a modest laptop, for a picture nobody on
       the default entry sees. */
    const keepsLastFrame = loaderRequested();
    const snapCanvas = document.createElement("canvas");
    const keepLastFrame = () => {
      const w = 640;
      const h = Math.max(1, Math.round((canvas.height / Math.max(1, canvas.width)) * w));
      snapCanvas.width = w;
      snapCanvas.height = h;
      const ctx = snapCanvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(canvas, 0, 0, w, h);
      saveLastFrame(snapCanvas.toDataURL("image/jpeg", 0.72), skyLookRef.current, weatherKindRef.current);
    };
    /* Calm motion: on a slow frame rate your body stops cycling its limbs and
       glides, and the clip picker has memory so it never flickers between
       walk, run and the jump tuck. See src/city/calmMotion.ts. */
    const calmMotion = createCalmMotion({
      mode: calmModeFromUrl(window.location.search, !!navigator.webdriver),
    });
    const locoPicker = createLocoPicker();
    const LOCO_CLIPS: Record<LocoClip, RegExp[]> = {
      idle: [/^idle$/i, /idle/i],
      walk: [/^walk/i, /walk/i, /run/i],
      run: [/^run/i, /run/i, /walk/i],
      jump: [/jump_idle/i, /jump/i, /fall/i, /idle/i],
    };
    (window as unknown as { __cityCalm?: unknown }).__cityCalm = {
      state: () => ({ calm: calmMotion.calm, fps: Math.round(calmMotion.fps), mode: calmMotion.mode, clip: locoPicker.current }),
    };
    /* The iOS app fires `vibeverse:memorywarning` when iOS says memory is low,
       which is the warning before it kills the page. Draw at 1x from then on:
       the drawing buffers at 3x are the one big thing that can be given back
       at once without a shader recompile (a tier change would compile every
       program again, which costs memory of its own and freezes the frame). */
    let memoryLow = false;
    let cabinetDprDropped = false;
    const onMemoryWarning = () => {
      memoryLow = true;
      glitchGuard.setDprCap(1);
    };
    window.addEventListener("vibeverse:memorywarning", onMemoryWarning);
    const tick = () => {
      const now = performance.now();
      // Phones: the flyover is a backdrop, so draw it at 1x until Enter.
      if (smallScreen && flyActive !== flyDprDropped) {
        flyDprDropped = flyActive;
        glitchGuard.setDprCap(flyActive || memoryLow ? 1 : Infinity);
      }
      // Phones: an arcade cabinet covers the whole screen and loads a second
      // page in its frame. The city's drawing buffers are hidden behind it, so
      // give them back while it is open (iOS killed the tab on opening a
      // cabinet, which the app shows as the loading screen; Jack, Dec 22 2026).
      // The Owner's Lounge is a second renderer too, so it gets the same deal.
      const guestOpen = cabinetOpenRef.current || loungeUpRef.current;
      if (smallScreen && guestOpen !== cabinetDprDropped) {
        cabinetDprDropped = guestOpen;
        glitchGuard.setDprCap(cabinetDprDropped ? 0.25 : flyActive || memoryLow ? 1 : Infinity);
      }
      glitchGuard.setPaused(cabinetOpenRef.current || heightsPausedRef.current || storyFilmRef.current || renderer.xr.isPresenting);
      const frameMs = now - lastTime;
      glitchGuard.sample(frameMs);
      if (!document.hidden && !cabinetOpenRef.current) calmMotion.sample(now - lastTime);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      // At a Vibe Arcade cabinet the game in the frame gets the whole GPU;
      // the city holds still underneath and picks up where it left off.
      if (cabinetOpenRef.current) return;
      // At home in Vibe Heights the loft screen draws over the city, which holds still.
      if (heightsPausedRef.current || storyFilmRef.current) { keys.clear(); return; }

      // VR input: read the strongest thumbstick from any connected
      // controller and feed it through the same touch refs that the
      // on-screen joystick uses. LEFT controller buttons fire the
      // jetpack; RIGHT controller trigger is the "click" for the
      // point-and-click action menu (handled further down).
      const xrPresenting = renderer.xr.isPresenting;
      // Edge-detected right-trigger clicks (consumed by interaction below).
      let vrRightClickEdge = false;
      // Per-controller indexed click — so we can use the actual right
      // controller's pose when raycasting on the same frame as the press.
      const vrRightClickCtrlIdx: number[] = [];
      if (xrPresenting) {
        const session = renderer.xr.getSession();
        let mx = 0, my = 0, jet = false;
        if (session) {
          let srcIdx = 0;
          for (const src of session.inputSources) {
            const gp = src.gamepad;
            const hand = src.handedness ?? "none";
            if (gp) {
              const a0 = gp.axes[0] ?? 0;
              const a1 = gp.axes[1] ?? 0;
              const a2 = gp.axes[2] ?? 0;
              const a3 = gp.axes[3] ?? 0;
              const useHigh = Math.hypot(a2, a3) >= Math.hypot(a0, a1);
              const rx = useHigh ? a2 : a0;
              const ry = useHigh ? a3 : a1;
              if (Math.hypot(rx, ry) > Math.hypot(mx, my)) { mx = rx; my = ry; }
              // Jetpack: LEFT controller only (trigger/grip/stick-click).
              // Right controller is reserved for pointing/clicking so the
              // jet doesn't fire while you're trying to interact.
              // A/X (4) and B/Y (5) on either side toggle 1st/3rd person.
              for (let i = 0; i < gp.buttons.length; i++) {
                const pressed = !!gp.buttons[i]?.pressed;
                if (hand === "left" && pressed && (i === 0 || i === 1 || i === 3)) jet = true;
                if (hand === "right" && i === 0) {
                  // Right trigger edge → interaction click.
                  const key = -1 - srcIdx; // distinct from view-toggle keys
                  const prev = vrPrevBtn.get(`rt:${srcIdx}`) ? true : false;
                  if (pressed && !prev) {
                    vrRightClickEdge = true;
                    // Find which xr-controller index matches this input
                    // source so we can read its world pose for raycast.
                    for (let ci = 0; ci < vrCtrlHand.length; ci++) {
                      if (vrCtrlHand[ci] === "right") vrRightClickCtrlIdx.push(ci);
                    }
                  }
                  vrPrevBtn.set(`rt:${srcIdx}`, pressed);
                  void key;
                }
                if (i === 4 || i === 5) {
                  const key = `${hand}:${i}`;
                  const prev = vrPrevBtn.get(key) ?? false;
                  if (pressed && !prev) vrFirstPerson = !vrFirstPerson;
                  vrPrevBtn.set(key, pressed);
                }
              }
            }
            srcIdx++;
          }
        }
        if (Math.hypot(mx, my) < 0.15) { mx = 0; my = 0; }
        touchMoveRef.current.x = mx;
        touchMoveRef.current.y = my;
        touchJetRef.current = jet;
        // No "Enter Vibe City" overlay click happens in VR — entering
        // the immersive session IS the consent gesture.
        if (!enteredRef.current) {
          enteredRef.current = true;
          setEntered(true);
          ensureAudioRef.current?.();
        }
      }

      // VR point-and-click: raycast from the right controller, highlight
      // the targeted person, and drive the floating action menu.
      if (xrPresenting) {
        // Find the right controller's three.js Group (already positioned
        // by xr each frame). Fall back to any controller if handedness
        // hasn't been reported yet.
        let rIdx = vrCtrlHand.indexOf("right");
        if (rIdx < 0) rIdx = vrCtrlHand.findIndex((h) => h !== "none");
        const rCtrl = rIdx >= 0 ? vrControllers[rIdx] : null;
        if (rCtrl) {
          // World-space ray from the controller, pointing -Z.
          const origin = new THREE.Vector3().setFromMatrixPosition(rCtrl.matrixWorld);
          const rot = new THREE.Matrix4().extractRotation(rCtrl.matrixWorld);
          const dir = new THREE.Vector3(0, 0, -1).applyMatrix4(rot).normalize();

          // If the menu is up, raycast against its buttons first.
          let hoverIdx = -1;
          if (vrMenu.target && vrMenuGroup.visible) {
            const raycaster = new THREE.Raycaster(origin, dir, 0.1, 30);
            const hits = raycaster.intersectObjects(
              vrButtons.map((b) => b.sprite),
              false,
            );
            if (hits.length) {
              const hitSprite = hits[0].object as THREE.Sprite;
              hoverIdx = vrButtons.findIndex((b) => b.sprite === hitSprite);
            }
          }
          vrMenu.hoverIdx = hoverIdx;

          // If no button is hovered, probe forward along the ray for a
          // person at a few distances. Cheap and good enough — avoids
          // wiring iteration APIs into multiplayer/agent modules.
          let aimed: PersonTarget | null = null;
          if (hoverIdx < 0) {
            const probes = [1.2, 2.5, 4, 6, 9, 13, 18];
            for (const t of probes) {
              const px = origin.x + dir.x * t;
              const py = origin.y + dir.y * t;
              const pz = origin.z + dir.z * t;
              const nP = mpRef.current?.getNearestPlayer(px, py, pz, 1.6) ?? null;
              const nA = agentResidentsRef.current?.getNearestAgent(px, py, pz, 1.6) ?? null;
              if (nP && (!nA || nP.distSq <= nA.distSq)) {
                aimed = { kind: "player", ref: nP.ref, name: nP.name };
                break;
              } else if (nA) {
                aimed = { kind: "agent", ref: nA.agentId, name: nA.name };
                break;
              }
            }
          }

          // Right-trigger click handling.
          if (vrRightClickEdge) {
            if (hoverIdx >= 0 && vrMenu.target) {
              // Click a menu button → fire it and close the menu.
              try { vrButtons[hoverIdx].run(vrMenu.target); } catch { /* ignore */ }
              vrMenu.target = null;
              vrMenuGroup.visible = false;
            } else if (aimed) {
              // Click in empty space while pointing at a person → open
              // the menu on them.
              vrMenu.target = aimed;
              vrMenuGroup.visible = true;
            } else {
              // Click on nothing → dismiss.
              vrMenu.target = null;
              vrMenuGroup.visible = false;
            }
          }

          // Each frame, keep the menu anchored above the live position of
          // its target. If the target has wandered off / disconnected,
          // close the menu.
          if (vrMenu.target) {
            const t = vrMenu.target;
            const tp = t.kind === "player"
              ? mpRef.current?.getPlayerPosition(t.ref) ?? null
              : agentResidentsRef.current?.getAgentPosition(t.ref) ?? null;
            if (!tp) {
              vrMenu.target = null;
              vrMenuGroup.visible = false;
            } else {
              vrMenuGroup.position.set(tp.x, tp.y + 2.55, tp.z);
              vrButtons.forEach((b, i) => {
                const off = (i - (vrButtons.length - 1) / 2) * 0.55;
                b.sprite.position.set(off, 0, 0);
                const targetScale = vrMenu.hoverIdx === i ? 0.62 : 0.45;
                b.sprite.scale.x += (targetScale - b.sprite.scale.x) * 0.3;
                b.sprite.scale.y = b.sprite.scale.x;
              });
            }
          }

          // Tint the right-controller ray when it's aimed at something
          // interactable so the user feels the "lock".
          const rRay = vrRays[rIdx];
          if (rRay) {
            const litColor = hoverIdx >= 0
              ? 0xffe066
              : aimed
              ? 0x6effc8
              : 0x4a8a78;
            (rRay.material as THREE.LineBasicMaterial).color.setHex(litColor);
            (rRay.material as THREE.LineBasicMaterial).opacity =
              hoverIdx >= 0 || aimed ? 0.85 : 0.4;
          }
        }
      } else if (vrMenuGroup.visible) {
        // Exited VR with the menu still up → hide it.
        vrMenuGroup.visible = false;
        vrMenu.target = null;
      }

      // Input → camera-relative move intent (keyboard or thumbstick).
      const fwd = new THREE.Vector3(-Math.sin(camYaw), 0, -Math.cos(camYaw));
      const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
      // In VR "forward" is wherever the headset is looking, not the
      // 2D chase-cam yaw — feels much more natural with a real head.
      if (xrPresenting) {
        const headDir = new THREE.Vector3();
        camera.getWorldDirection(headDir);
        headDir.y = 0;
        if (headDir.lengthSq() > 1e-6) {
          headDir.normalize();
          fwd.copy(headDir);
          right.set(-fwd.z, 0, fwd.x);
        }
      }
      const tm = touchMoveRef.current;
      const touchLen = Math.hypot(tm.x, tm.y);
      // ---- Zeppelin helm ------------------------------------------------
      // While piloting, the same sticks/keys fly the airship instead of
      // walking the body: the player is glued to the deck by the ride code
      // below, so any walk intent would just march them off the edge.
      const piloting = zepPilotRef.current && ridingZeppelin;
      if (zepPilotRef.current && !ridingZeppelin) setZepPilotMode(false);
      {
        const zc = skyIslands.zeppelin.control;
        if (piloting) {
          const kf = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0);
          const ks = (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
          zc.throttle = THREE.MathUtils.clamp(kf + (touchLen > 0.12 ? -tm.y : 0), -0.4, 1);
          zc.turn = THREE.MathUtils.clamp(ks + (touchLen > 0.12 ? tm.x : 0), -1, 1);
          zc.climb = (keys.has("Space") || touchJetRef.current ? 1 : 0) - (keys.has("KeyC") ? 1 : 0);
        } else {
          zc.throttle = 0;
          zc.turn = 0;
          zc.climb = 0;
        }
      }
      const intent = new THREE.Vector3();
      if (enteredRef.current && !piloting && !activeMountRef.current) {
        if (keys.has("KeyW") || keys.has("ArrowUp")) intent.add(fwd);
        if (keys.has("KeyS") || keys.has("ArrowDown")) intent.sub(fwd);
        if (keys.has("KeyD") || keys.has("ArrowRight")) intent.add(right);
        if (keys.has("KeyA") || keys.has("ArrowLeft")) intent.sub(right);
        if (touchLen > 0.12) {
          intent.addScaledVector(fwd, -tm.y);
          intent.addScaledVector(right, tm.x);
        }
      }
      // Dev-only: a synthetic hold on "forward", so a screenshot harness can
      // photograph a stroke at speed without simulating a keyboard. Stripped
      // from production — `devForward` is only ever written by a DEV block.
      if (devForward > 0) intent.addScaledVector(fwd, devForward);
      // Out of the Owner's Lounge: a few steps onto the deck while the view
      // comes round to the city. Any move of your own takes over.
      if (stepOut && cityShownRef.current) {
        stepOut.t += dt;
        const goal = cruise.stepOut.path[stepOut.leg];
        if (!goal || intent.lengthSq() > 0 || keys.size > 0 || stepOut.t > 8) stepOut = null;
        else {
          const dx = goal.x - player.position.x, dz = goal.z - player.position.z;
          const far = Math.hypot(dx, dz);
          if (far < 0.5) stepOut.leg++;
          else intent.set(dx / far, 0, dz / far);
          if (stepOut.leg > 0) camYaw += (cruise.stepOut.yaw - camYaw) * (1 - Math.exp(-dt * 1.5));
        }
      }
      // On the way through the lounge's door your feet are spoken for.
      if (threshold.holds()) { intent.set(0, 0, 0); keys.clear(); }
      // Full thumbstick deflection runs, like holding Shift.
      const running = keys.has("ShiftLeft") || keys.has("ShiftRight") || touchLen > 0.92;
      // In the batter's box or in a ballpark seat Space does nothing: the swing
      // is E (Jack, Dec 22 2026: Space used to fly you up out of the box).
      const jetInput = enteredRef.current && !threshold.holds() && !piloting && !activeMountRef.current && !ballpark.batting() && !ballpark.seated() && (keys.has("Space") || touchJetRef.current);
      // A Space still held from before the ride must not hop you straight off.
      if (!zoo.riding()) zooSpaceHeld = jetInput;
      else if (!jetInput) zooSpaceHeld = false;
      const circusSpaceHeld = circusSpaceWas;
      circusSpaceWas = jetInput;
      // The Gremlin Mines deaden the jetpack — you fight on foot down there.
      const undergroundNow = undergroundActiveRef.current;
      const thrusting = jetpackEquipped && jetInput && !undergroundNow && !abyss.piloting();
      // Parkour mode: no jetpack (or underground) means Space becomes a jump.
      const wantsJump = (!jetpackEquipped || undergroundNow) && jetInput;

      // Knocked over: no steering. A body that has just been hit by a bus does
      // not get to change its mind about which way it is going, and letting it
      // is what turns the whole thing from a consequence into a bump.
      if (knockdown > 0) intent.set(0, 0, 0);
      // A Frostwing blaster froze you in a block of ice for a moment.
      if (snowWar.frozen() > 0) intent.set(0, 0, 0);
      if (intent.lengthSq() > 0) intent.normalize();
      const matchCap = landmarksRef.current?.speedCap() ?? null;
      const targetSpeed = Math.min(
        onGround
          ? (running ? RUN_SPEED : WALK_SPEED) * (shopsRef.current?.speedMul() ?? 1)
          : running ? FLY_RUN_SPEED : FLY_SPEED,
        // On the pitch in a Vibe Commons Cup match you run at a footballer's
        // pace, not a superhero's: 16 m/s crosses the pitch in a second and a half.
        matchCap ?? Infinity,
      );

      const pos = player.position;
      // Standing on the Vibe Ferry's deck: the boat carries you.
      if (onGround && drivingKartRef.current < 0) {
        if (!bay.ferry.carry(pos)) placida.ferry.carry(pos);
      }
      // Flipper owns the player from the portal's flash until you climb off.
      const flipLock = flipper.update(dt, {
        player: pos,
        t: now * 0.001,
        muted: mutedRef.current,
        input: {
          steer: (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0) + (touchLen > 0.12 ? tm.x : 0),
          fwd: keys.has("KeyW") || keys.has("ArrowUp") || (touchLen > 0.12 && tm.y < -0.6),
          back: keys.has("KeyS") || keys.has("ArrowDown") || (touchLen > 0.12 && tm.y > 0.6) || flipperBtnRef.current.dive,
          boost: keys.has("ShiftLeft") || keys.has("ShiftRight") || flipperBtnRef.current.boost,
          jump: keys.has("Space") || touchJetRef.current,
        },
      });
      flipQuat = flipLock ? flipLock.quat : null;
      for (const ev of flipper.events()) {
        if (ev.type === "transform") setDance("rest-ride", true);
        else if (ev.type === "trick" && ev.clean) soundsRef.current?.chime(6);
      }
      {
        const out = flipper.exitPoint();
        if (out) {
          pos.copy(out);
          vel.set(0, 0, 0);
          onGround = false;
          peakY = out.y;
          camSnap = true;
          if (danceId === "rest-ride") setDance(null, true);
        }
      }
      if (flipLock) {
        pos.copy(flipLock.pos);
        vel.set(0, 0, 0);
        onGround = false;
        peakY = pos.y;
        modelYaw = flipLock.yaw;
        swimming = false;
        if (danceId !== "rest-ride") setDance("rest-ride", true);
        camYaw = flipLock.yaw + Math.PI;
      } else if (snowWar.riding()) {
        // On a Snow War snowmobile: the same keys and stick drive it.
        const r = snowWar.ride(dt, {
          throttle: (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) - tm.y,
          steer: (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0) + tm.x,
          hop: keys.has("Space"),
        });
        pos.set(r.x, r.y, r.z);
        vel.set(0, 0, 0);
        modelYaw = r.yaw;
        modelHolder.rotation.y = modelYaw;
        onGround = true;
        peakY = pos.y;
        if (r.bumped > 6) crashFx.kick(Math.min(0.5, r.bumped / 40));
        // The chase camera swings round behind the sled.
        let turn = r.yaw + Math.PI - camYaw;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        camYaw += turn * (1 - Math.exp(-3 * dt));
      } else if (snowPlay.sled.active()) {
        // The sled run owns your position from the tow rope to the bottom.
        const r = snowPlay.sled.step(dt);
        pos.set(r.x, r.y, r.z);
        vel.set(r.vx, r.vy, r.vz);
        modelYaw = r.yaw;
        onGround = false;
        peakY = pos.y;
        if (r.done) {
          const best = snowPlay.sled.best();
          if (best !== null) toast(`🛷 Sled run: ${best.toFixed(1)} s`, { description: "Press E at the red sled to go again." });
        }
      } else if (park.riding()) {
        // Strapped into a Vibe Park ride: the ride owns your position. On
        // Hypernova the camera is yours only in Watch view (V switches).
        const s = park.ride(dt);
        if (s && !parkRiding && !s.done) {
          // Sit down facing the way the seat faces.
          parkRiding = true;
          camYaw = s.yaw;
        }
        if (s?.done) parkRiding = false;
        if (s) {
          pos.set(s.x, s.y, s.z);
          vel.set(0, 0, 0);
          onGround = s.done;
          peakY = pos.y;
          modelYaw = s.yaw;
          if (s.done) {
            if (danceId === "rest-ride") setDance(null, true);
          } else if (danceId !== "rest-ride") setDance("rest-ride", true);
          if (jetInput && !circusSpaceHeld && !s.done) parkHopRef.current?.();
        }
      } else if (fair.riding()) {
        // On the Skyline Monorail or in the Saucer Spire's lift: the ride owns
        // your position, the camera stays yours. E or Space hops off.
        const s = fair.ride(dt);
        if (s) {
          pos.set(s.x, s.y, s.z);
          vel.set(0, 0, 0);
          onGround = s.done;
          peakY = pos.y;
          modelYaw = s.yaw;
          if (s.done || !s.pose) {
            if (danceId === "rest-bench") setDance(null, true);
          } else if (danceId !== s.pose) setDance(s.pose, true);
          if (jetInput && !circusSpaceHeld && !s.done) fairHopRef.current?.();
        }
      } else if (cruise.riding()) {
        // In The World's tender or its helicopter: the ride owns your
        // position and ends by itself, on the far side.
        const s = cruise.ride(dt);
        if (s) {
          pos.set(s.x, s.y, s.z);
          vel.set(0, 0, 0);
          onGround = s.done;
          peakY = pos.y;
          modelYaw = s.yaw;
          if (s.done) {
            if (danceId === "rest-bench") setDance(null, true);
          } else if (danceId !== s.pose) setDance(s.pose, true);
        }
      } else if (pier.riding()) {
        // On the Sunset Wheel or a carousel horse: the ride owns your
        // position, the camera stays yours. Space or E hops off.
        const s = pier.ride(dt);
        if (s) {
          pos.set(s.x, s.y, s.z);
          vel.set(0, 0, 0);
          onGround = s.done;
          peakY = pos.y;
          modelYaw = s.yaw;
          if (s.done) {
            if (danceId === "rest-bench" || danceId === "rest-ride") setDance(null, true);
          } else if (danceId !== s.pose) setDance(s.pose, true);
          if (jetInput && !circusSpaceHeld && !s.done) pierHopRef.current?.();
        }
      } else if (circus.riding()) {
        // Astride Sir Pounce or Peanut. The animal owns your position and the
        // view swings round behind it; Space leaps, E does a trick, F climbs off.
        const leapPulse = circusLeapRef.current > now;
        const s = circus.ride(dt, {
          throttle: (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) - tm.y,
          steer: (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0) + tm.x,
          jump: jetInput || leapPulse,
          run: running,
        });
        if (!circusRiding) {
          circusRiding = true;
          circusYaw = s.yaw;
          camYaw = s.yaw + Math.PI;
        }
        pos.set(s.x, s.y, s.z);
        vel.set(0, 0, 0);
        onGround = false;
        peakY = pos.y;
        camYaw += Math.atan2(Math.sin(s.yaw - circusYaw), Math.cos(s.yaw - circusYaw));
        circusYaw = s.yaw;
        modelYaw = s.yaw;
        if (danceId !== "rest-ride") setDance("rest-ride", true);
      } else if (ballpark.lifting()) {
        // On the Sky Lift between Vibe Hill and the floating ballpark: it
        // carries you; nothing you press moves you until it docks.
        const s = ballpark.liftPose();
        if (s) {
          pos.set(s.x, s.y, s.z);
          modelYaw = s.yaw;
          modelHolder.rotation.y = modelYaw;
        }
        vel.set(0, 0, 0);
        onGround = true;
        peakY = pos.y;
      } else if (ballpark.batting()) {
        // In the batter's box. The derby owns your position; E swings.
        const s = ballpark.stance();
        if (s) {
          pos.set(s.x, s.y, s.z);
          modelYaw = s.yaw;
          modelHolder.rotation.y = modelYaw;
        }
        vel.set(0, 0, 0);
        onGround = true;
        peakY = pos.y;
        HELD_PHASE.v = ballpark.swingPhase();
        if (danceId !== "rest-bat") setDance("rest-bat", true);
        // E down loads the swing and E up lets it go (the key handlers).
        // Keys or the stick move the contact ring (the mouse is the HUD's).
        ballpark.nudge(
          (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0) + (touchLen > 0.12 ? tm.x : 0),
          (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) - (touchLen > 0.12 ? tm.y : 0),
          dt,
        );
      } else if (ballpark.seated()) {
        // In a seat in the stands, watching. Any move key (or E) stands you up.
        const s = ballpark.seated();
        if (s) {
          pos.set(s.x, s.y, s.z);
          modelYaw = s.yaw;
          modelHolder.rotation.y = modelYaw;
        }
        vel.set(0, 0, 0);
        onGround = true;
        peakY = pos.y;
        if (danceId !== "rest-bench") setDance("rest-bench", true);
        if (!ballparkSeatWas && s) camYaw = s.yaw + Math.PI;
        ballparkSeatWas = true;
        if (intent.lengthSq() > 0 || keys.has("Space")) ballparkStandRef.current?.();
      } else if (circus.knifeActive()) {
        // At Balloon Blades' counter, in your own eyes. Taps throw (see the
        // pointer handler); Space throws at the crosshair.
        const s = circus.knifeStand();
        if (s) pos.set(s.x, s.y, s.z);
        vel.set(0, 0, 0);
        onGround = true;
        peakY = pos.y;
        camYaw = THREE.MathUtils.clamp(camYaw, -0.62, 0.62);
        if (jetInput && !circusSpaceHeld) circus.knifeThrow();
      } else if (zoo.riding()) {
        // On the safari jeep's back bench. The jeep owns your position and
        // the view turns with it; Space hops you off.
        const s = zoo.seat();
        if (!zooRiding) {
          zooRiding = true;
          zooYaw = s.yaw;
          camYaw = s.yaw + Math.PI;
        }
        pos.set(s.x, s.y, s.z);
        vel.set(0, 0, 0);
        onGround = false;
        peakY = pos.y;
        camYaw += Math.atan2(Math.sin(s.yaw - zooYaw), Math.cos(s.yaw - zooYaw));
        zooYaw = s.yaw;
        modelYaw = s.yaw;
        if (danceId !== "rest-bench") setDance("rest-bench", true);
        if (jetInput && !zooSpaceHeld) zooHopRef.current?.();
      } else if (mountFlight && activeMountRef.current) {
        const control={
          throttle:(keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0)-(keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0)-tm.y,
          steer:(keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0)-(keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0)+tm.x,
          flap:keys.has("Space") || touchJetRef.current,
          dive:keys.has("KeyC") || diveMountRef.current,
        };
        const floor=supportHeightAt(mountFlight.x,mountFlight.z,mountFlight.y);
        stepMount(mountFlight,control,dt,Math.max(0,floor),activeMountRef.current);
        pos.set(mountFlight.x,mountFlight.y+MOUNT_SEAT,mountFlight.z);
        vel.set(Math.sin(mountFlight.yaw)*mountFlight.speed,mountFlight.lift,Math.cos(mountFlight.yaw)*mountFlight.speed);
        onGround=false; peakY=pos.y;
        const creature=creatureOf(activeMountRef.current);
        creature.pose={x:mountFlight.x,y:mountFlight.y,z:mountFlight.z,yaw:mountFlight.yaw,bank:mountFlight.bank,flap:control.flap};
        let turn=mountFlight.yaw+Math.PI-camYaw;
        turn=Math.atan2(Math.sin(turn),Math.cos(turn));
        camYaw+=turn*(1-Math.exp(-4*dt));
      } else if (ridingBad !== null) {
        // On a bad guy's roof. His car owns your position; Space hops off.
        const s = mayhem.seat(ridingBad);
        if (!s) {
          ridingBad = null;
          gunner = false;
        } else if (gunner) {
          // In the back seat. The view turns with the car.
          const g = gunnerSeat(s);
          pos.set(g.x, g.y, g.z);
          vel.set(0, 0, 0);
          onGround = false;
          peakY = pos.y;
          let turn = s.yaw - gunnerCarYaw;
          turn = Math.atan2(Math.sin(turn), Math.cos(turn));
          camYaw += turn;
          gunnerCarYaw = s.yaw;
          modelYaw = camYaw + Math.PI;
        } else {
          pos.set(s.x, s.y, s.z);
          vel.set(0, 0, 0);
          onGround = false;
          peakY = pos.y;
          modelYaw = s.yaw;
          if (jetInput) badRideRef.current?.();
        }
      } else if (swinging) {
        // The swing seat owns your position. Jetpack (Space) hops you off.
        const seatWorld = new THREE.Vector3();
        island.swingSeat.getWorldPosition(seatWorld);
        pos.copy(seatWorld);
        vel.set(0, 0, 0);
        onGround = false;
        if (thrusting) swingGrabRef.current?.();
      } else if (riding) {
        // The cable owns your position: glide the loop around the
        // island. Firing the jetpack (or the Let go button) releases
        // you with the cable's momentum.
        zipSpeed = Math.min(ZIP_MAX_SPEED, zipSpeed + 1.6 * dt);
        zipAngle += (zipSpeed / zip.radius) * dt;
        pos.set(
          zip.x + Math.cos(zipAngle) * zip.radius,
          zip.y - 2.2,
          zip.z + Math.sin(zipAngle) * zip.radius,
        );
        vel.set(-Math.sin(zipAngle), 0, Math.cos(zipAngle)).multiplyScalar(zipSpeed);
        onGround = false;
        {
          // Spit a spark or two off the wheel, faster the faster you go.
          const n = Math.random() < zipSpeed / 14 ? 1 : 0;
          for (let k = 0; k < n; k++) {
            const i = zsNext++ % ZS;
            zsPos[i * 3] = pos.x;
            zsPos[i * 3 + 1] = pos.y + 2.2;
            zsPos[i * 3 + 2] = pos.z;
            zsVel[i * 3] = (Math.random() - 0.5) * 3 + Math.sin(zipAngle) * zipSpeed * 0.3;
            zsVel[i * 3 + 1] = Math.random() * 2;
            zsVel[i * 3 + 2] = (Math.random() - 0.5) * 3 - Math.cos(zipAngle) * zipSpeed * 0.3;
            zsLife[i] = 0.6;
          }
        }
        if (thrusting) riding = false;
      } else if (drivingKartRef.current >= 0) {
        // ---- Driving a vibe kart (V1 arcade physics) ----------------
        // Kart-relative controls: W/S (or joystick Y) throttle + brake,
        // A/D (or joystick X) steer. Space hops you out.
        const kart = kartStates[drivingKartRef.current];
        /**
         * Going down. `sinkTick` owns the vehicle from here — position, sink
         * rate and attitude — so everything below is skipped rather than
         * fighting it: the throttle would keep driving it forward through the
         * seabed and the ground follow would snap it straight back up to the
         * phantom sea-level plate it is supposed to have fallen through.
         *
         * Steering is dead too. A car in the water is not a boat, and being
         * able to drive it around down there would undo the whole point.
         */
        const drowning = kart.sink > 0;
        // On the Kart GP grid during the countdown: engine revs, kart stays.
        const gridHold = drivingKartRef.current === 0 && race.holding();
        if (gridHold) kart.speed = 0;
        const thIn = drowning || gridHold ? 0 : devThrottle ?? THREE.MathUtils.clamp(
          ((keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) -
            (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0)) +
            (touchLen > 0.12 ? -tm.y : 0),
          -1, 1,
        );
        const stIn = drowning ? 0 : THREE.MathUtils.clamp(
          ((keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) -
            (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0)) +
            (touchLen > 0.12 ? tm.x : 0),
          -1, 1,
        );
        const spec = VEHICLES[kart.kind];
        if (kart.dmgCool > 0) kart.dmgCool -= dt;
        if (!drowning) {
        // Throttle + rolling drag (heavier drag when coasting).
        const KART_MAX = running ? spec.boost : spec.max;
        kart.speed += thIn * spec.accel * dt;
        kart.speed -= kart.speed * (thIn === 0 ? 1.5 : 0.22) * dt;
        // Over the limit (the afterburner just let go) bleeds off rather than
        // snapping down, so letting go of Shift is a coast, not a wall.
        if (kart.speed > KART_MAX) kart.speed = Math.max(KART_MAX, kart.speed - 30 * dt);
        kart.speed = THREE.MathUtils.clamp(kart.speed, -9, Math.max(KART_MAX, kart.speed));
        // Steering strength scales up with speed, flips in reverse.
        kart.steer += (stIn - kart.steer) * Math.min(1, dt * 10);
        const grip = THREE.MathUtils.clamp(Math.abs(kart.speed) / spec.gripSpeed, 0, 1);
        // On a Soaker puddle the wheel does nothing for a moment: it spins
        // and carries on the way it was going.
        const slipping = kartSlip.kart === kart && kartSlip.t > 0;
        if (slipping) {
          kartSlip.t -= dt;
          kart.yaw += kartSlip.spin * dt;
        } else {
          kart.yaw -= kart.steer * spec.steer * grip * Math.sign(kart.speed || 1) * dt;
        }
        // Integrate with the same axis-separated wall sliding players use.
        const headYaw = slipping ? kartSlip.yaw : kart.yaw;
        const kdx = Math.sin(headYaw) * kart.speed * dt;
        const kdz = Math.cos(headYaw) * kart.speed * dt;
        const knx = kart.x + kdx;
        const knz = kart.z + kdz;
        /**
         * Bumper cars.
         *
         * `blockedAt` says something is in the way; it does not say what, and
         * before this nothing asked. So running into a parked Nissan and
         * running into a granite office block were the same event — you
         * stopped dead, which is the least interesting thing that can happen
         * in a car, and the city's ninety-odd vehicles were effectively
         * street furniture.
         *
         * Now a car in the way gets hit. It leaves its lane, goes up and away
         * carrying the momentum you gave it, tumbles, lands, and drives off
         * again. You keep most of your speed, because the whole point is that
         * you can plough through a junction.
         */
        const nose = kart.y + spec.nose;
        /*
         * Street furniture first: it is not in the collision world at all, so
         * nothing below would ever notice it. Down it goes, and it costs a
         * little each time — which is what makes "hit too many things and it
         * blows up" true without any one tree being lethal.
         */
        if (kart.y < 2 && Math.abs(kart.speed) > 3) {
          const fwdX = Math.sin(kart.yaw) * Math.sign(kart.speed);
          const fwdZ = Math.cos(kart.yaw) * Math.sign(kart.speed);
          const fell = district.smash.hit(
            knx + fwdX * 0.9, knz + fwdZ * 0.9, spec.crushes ? 1.7 : 1.0,
            fwdX, fwdZ, Math.abs(kart.speed),
          );
          for (const f of fell) {
            mayhem.crime(0.1);
            hurtVehicle(drivingKartRef.current, f.kind as ImpactSurface, Math.abs(kart.speed), true);
            if (kart.kind === "mower") shredFx(f.x, kart.y, f.z, fwdX, fwdZ);
            if (f.kind === "tree") crashFx.leaves(f.x, 3.5, f.z, 22);
            else crashFx.sparks(f.x, 0.8, f.z, fwdX, fwdZ, 10);
            kart.speed *= spec.crushes || kart.kind === "mower" ? 0.97 : 0.86;
            soundsRef.current?.thud?.(Math.min(0.7, 0.2 + Math.abs(kart.speed) / 50));
            crashFx.kick(spec.crushes ? 0.04 : 0.1);
          }
        }
        /*
         * Probe from the front bumper, not the middle. A four-metre car probed
         * at its centre has buried half its bonnet in whatever it hits before
         * anything notices, and a monster truck its whole front axle.
         */
        const dirSign = Math.sign(kart.speed || 1);
        const rx = Math.sin(kart.yaw) * spec.reach * dirSign;
        const rz = Math.cos(kart.yaw) * spec.reach * dirSign;
        const blockedV = (x: number, z: number) => blockedAt(x + rx, z + rz, nose);
        // Generous on purpose: the collision world pads every box by the
        // player's radius, and a car found by `blockedAt` but missed here by a
        // few centimetres used to be scored as a wall.
        const hitId = blockedV(knx, knz)
          ? district.traffic.carAt(knx + rx, knz + rz, nose, 1.0)
          : -1;
        if (hitId >= 0 && spec.crushes) {
          /*
           * The monster truck does not shove cars, it goes over them. The car
           * is flattened where it stands and stays a wreck you can drive on;
           * the truck lurches up onto it.
           */
          district.traffic.crush(hitId);
          mayhem.crime(0.5);
          kart.x = knx;
          kart.z = knz;
          kart.vy = Math.max(kart.vy, 3.5);
          kart.y += 0.15;
          kart.speed *= 0.9;
          crashFx.debris(knx, 0.8, knz, 8, 0x9aa2ab, 5);
          crashFx.sparks(knx, 0.6, knz, 0, 0, 16);
          crashFx.kick(0.25);
          soundsRef.current?.thud?.(0.9);
        } else if (hitId >= 0) {
          const impactSpeed = Math.abs(kart.speed);
          // Scaled off how hard you arrived, and always worth SOMETHING —
          // nudging a car at walking pace should still shift it, or the rule
          // becomes "fast cars pass through, slow cars are blocked", which is
          // worse than the behaviour it replaced.
          district.traffic.shove(
            hitId,
            Math.sin(kart.yaw) * Math.sign(kart.speed || 1),
            Math.cos(kart.yaw) * Math.sign(kart.speed || 1),
            3 + impactSpeed * 0.85,
          );
          // Through it. Barging costs a third of your speed, so a run down a
          // busy street bleeds off and you have to get back on the throttle.
          kart.x = knx;
          kart.z = knz;
          kart.speed *= 0.66;
          soundsRef.current?.thud?.(Math.min(1, 0.3 + impactSpeed / 34));
          // Both of you pay. Hard enough and the other car goes up.
          // A mower does not bounce off a car, it eats it.
          district.traffic.damage(hitId, kart.kind === "mower" ? 1000 : impactSpeed * 3.4);
          mayhem.crime(impactSpeed > 10 ? 0.45 : 0.2);
          if (kart.kind === "mower") {
            shredFx(knx + rx, kart.y, knz + rz, Math.sin(kart.yaw), Math.cos(kart.yaw));
            kart.speed = Math.max(kart.speed * 1.5, Math.min(8, spec.max));
          }
          hurtVehicle(drivingKartRef.current, "car", impactSpeed);
          crashFx.sparks(knx, 0.7, knz, Math.sin(kart.yaw), Math.cos(kart.yaw), 8 + Math.round(impactSpeed / 2));
          crashFx.kick(Math.min(0.5, impactSpeed / 60));
        } else if (!blockedV(knx, knz)) {
          kart.x = knx;
          kart.z = knz;
        } else if (!blockedV(knx, kart.z)) {
          // A glancing scrape along a wall: costs the part of the speed that
          // went into the wall, which is less than all of it.
          const scrape = Math.abs(kart.speed * Math.cos(kart.yaw));
          kart.x = knx;
          kart.speed *= 0.6;
          wallHit(kart, scrape);
        } else if (!blockedV(kart.x, knz)) {
          const scrape = Math.abs(kart.speed * Math.sin(kart.yaw));
          kart.z = knz;
          kart.speed *= 0.6;
          wallHit(kart, scrape);
        } else {
          wallHit(kart, Math.abs(kart.speed));
          kart.speed *= kart.kind === "mower" ? 0.4 : -0.25; // soft bounce off a dead-on wall
          soundsRef.current?.thud?.(0.3);
        }
        // Ground follow — and real gravity past an edge (island rim!).
        const ksup = supportHeightAt(kart.x, kart.z, kart.y + 1.2);
        if (kart.y <= ksup + 0.4 && kart.vy <= 0) {
          kart.y = ksup;
          kart.vy = 0;
        } else {
          kart.vy = Math.max(kart.vy - GRAVITY * dt, -MAX_FALL);
          kart.y += kart.vy * dt;
          if (kart.y < ksup) {
            kart.y = ksup;
            kart.vy = 0;
          }
        }
        }
        // Stand the driver on the rear deck; velocity mirrors the kart
        // so the run animation + exit momentum feel right.
        pos.set(kart.x, kart.y - kart.wade + spec.seat, kart.z);
        vel.set(Math.sin(kart.yaw) * kart.speed, 0, Math.cos(kart.yaw) * kart.speed);
        // Not standing on anything, once it is under: `onGround` gates the
        // jump, the landing thud and the walk animation, and a driver riding a
        // car to the seabed is doing none of those.
        onGround = !drowning;
        peakY = pos.y;
        // Camera eases in behind the kart, Mario-Kart style.
        {
          let dyaw = kart.yaw + Math.PI - camYaw;
          while (dyaw > Math.PI) dyaw -= Math.PI * 2;
          while (dyaw < -Math.PI) dyaw += Math.PI * 2;
          camYaw += dyaw * Math.min(1, dt * 2.5);
        }
        // Space (jetpack input) hops out.
        if (jetInput && !prevJetInput) exitKartRef.current?.();
        prevJetInput = jetInput;
      } else {
      // Horizontal velocity: on Powder Peak snow you SKI — gravity
      // pulls along the slope gradient, momentum carries, and input
      // carves instead of teleporting your velocity. Everywhere else,
      // the usual ease-toward-intent walk.
      const onSnow =
        onGround && !undergroundNow && skiWorld.inZone(pos.x, pos.z) &&
        skiWorld.heightAt(pos.x, pos.z) !== null;
      if (onSnow) {
        const grad = skiWorld.gradientAt(pos.x, pos.z);
        vel.x += -grad.gx * 26 * dt;
        vel.z += -grad.gz * 26 * dt;
        const carve = running ? 16 : 10;
        vel.x += intent.x * carve * dt;
        vel.z += intent.z * carve * dt;
        const glide = Math.pow(0.55, dt); // low friction, keeps the run alive
        vel.x *= glide;
        vel.z *= glide;
        const sp = Math.hypot(vel.x, vel.z);
        const MAX_SKI = 38;
        if (sp > MAX_SKI) {
          vel.x *= MAX_SKI / sp;
          vel.z *= MAX_SKI / sp;
        }
      } else {
        // During a Cloud Kingdom launch/bounce with no input, keep the
        // ballistic momentum — the usual air easing was dragging the
        // launch drift to zero so you never reached the arrival cloud.
        const airK =
          now < superBounceUntil && intent.lengthSq() < 0.01
            ? 1 - Math.pow(0.7, dt)
            : 1 - Math.pow(0.05, dt);
        // The Christmas rink: you skate, you do not walk.
        const onIce = onGround && holidayRef.current.holiday === "christmas" && danceFloor.contains(pos);
        const k = swimming
          ? 1 - Math.pow(0.06, dt) // water: firmer than air, softer than tarmac
          : onIce
            ? 1 - Math.pow(0.3, dt)
            : onGround
              ? 1 - Math.pow(0.0001, dt)
              : airK;
        const speedNow = swimming ? (running ? SWIM_SPRINT : SWIM_SPEED) : targetSpeed;
        vel.x += (intent.x * speedNow - vel.x) * k;
        vel.z += (intent.z * speedNow - vel.z) * k;
      }

      // ---- In the water? ------------------------------------------------
      const waterHere = waterDepthAt(pos.x, pos.z);
      const seaBed = -waterHere;
      const seaTop = seaSurfaceAt(pos.x, pos.z, now * 0.001);
      // Depth is measured to MEAN sea level, not to the instantaneous surface.
      // Offshore the swell is nearly two metres peak to trough, so a swimmer
      // sitting in a passing trough would otherwise be told the water had gone
      // shallow and asked to stand up in it.
      const deepEnough = waterHere > (swimming ? SWIM_OUT : SWIM_IN);
      // Only in the city's own ocean: the ski world, the moons and Mars all
      // live at their own altitudes and none of them is at sea level.
      /**
       * The −40 floor on swimming, and the one place it does not apply.
       *
       * It is there so the moons, Mars and a mineshaft under the ocean are not
       * treated as water. The trench is the exception the rule never
       * anticipated: eighty metres of genuine sea, straight down, at one point
       * offshore. Every bound in this file that assumes nobody is ever that
       * deep has to ask.
       */
      const inTrench = trench.inside(pos.x, pos.z) || abyss.inside(pos.x, pos.z);
      const atSeaLevel =
        pos.y < Math.max(seaTop, 0) + 0.6 && (pos.y > -40 || inTrench);
      // In an air pocket under the sea (the Bubble Dome, the Hall of Air) you
      // walk; at the Nautilus' helm you are not in the water at all.
      const inAirPocket = !!abyss.air(pos);
      // Standing on a deck (a dock, a pier, a pontoon) is standing, whatever
      // the water underneath is doing. Only a real box counts: the sea-level
      // plate is 0 and never wins this.
      const deckUnder = collision.supportAt(pos.x, pos.z, pos.y + 0.42).height;
      const onDeck = deckUnder > 0.02 && pos.y > deckUnder - 0.5 && pos.y < deckUnder + 0.45;
      const wantSwim =
        !onDeck && deepEnough && atSeaLevel && !undergroundNow && !metro.below(pos) && !riding && !swinging && drivingKartRef.current < 0 && !landmarks.holding() && !quests.aboard() && !abyss.piloting() && !inAirPocket;
      if (wantSwim && !swimming) {
        // Hitting the water is worth a noise and a splash proportional to how
        // hard you arrived; stepping in off the sand should barely ripple.
        const impact = Math.min(1, Math.max(0.12, (-vel.y - 1) / 22));
        splash.burst(pos.x, seaTop, pos.z, impact);
        // Water, not a landing. `thud` is a body hitting ground and it is what
        // stepping into the sea sounded like until there was anything better.
        soundsRef.current?.splash?.(0.15 + impact * 0.55);
        setDance(null);
        setInWater(true);
      } else if (!wantSwim && swimming) {
        splash.burst(pos.x, seaTop, pos.z, 0.25);
        soundsRef.current?.splash?.(0.3);
        setInWater(false);
      }
      swimming = wantSwim;
      // A wake, while there is something to make one with. Throttled rather
      // than per-frame: at sixty frames a second an emitter this cheap still
      // empties the pool in a second and a half and the entry splash stops
      // having any droplets left to use.
      if (swimming) {
        const swimSpd = Math.hypot(vel.x, vel.z);
        if (swimProne > 0.35 && swimSpd > 1.2) {
          swimKickTimer -= dt;
          if (swimKickTimer <= 0) {
            splash.kick(pos.x, seaTop, pos.z, Math.min(1, swimSpd / 4));
            swimKickTimer = 0.11;
          }
        }
      }

      // Vertical: buoyancy in water, gravity out of it.
      if (swimming) {
        onGround = false;
        wallJumpUsed = false;
        peakY = pos.y;
        /**
         * A prone swimmer rides with their back OUT of the water and a
         * treading one is out to the shoulders — not because that is prettier
         * but because the sea is an opaque sheet at any depth over about three
         * metres, and a body floating wholly beneath it is a body nobody can
         * see — the first cut of this rode twenty centimetres under and the
         * swimmer was simply not in the frame. The rig pivots near the feet,
         * so pitching the body prone lays it along the surface; sitting that
         * pivot slightly PROUD of the water is what puts the back and
         * shoulders above it, which is what a front crawl looks like.
         */
        const floatY = seaTop - THREE.MathUtils.lerp(1.15, -0.26, swimProne);
        /**
         * Eased toward a target RATE rather than sprung.
         *
         * A spring with linear damping (`vel *= 1 - dt * k`) is the obvious
         * shape and it goes wrong at large dt — the damping term reaches zero
         * at dt = 1/k and flips sign past it. `dt` is clamped to 0.05 here so
         * that is not reachable, but an exponential is the same length of code
         * and cannot be broken by a future clamp, and it makes the rise rate
         * something you can read off the line rather than derive.
         *
         * The clamp on the target rate is what makes entering fast read as a
         * plunge: you keep the speed you arrived with until the water has had
         * time to take it off you, rather than being caught at the surface.
         */
        /**
         * Diving: aim the camera down and swim forward.
         *
         * Buoyancy is turned DOWN, never off, and a modest sink rate is added
         * on top. Two consequences worth stating, because they are the design:
         * levelling the camera off floats you back to the surface with no
         * input at all, and holding the dive still leaves you rising slowly if
         * you stop swimming — so the sea can never trap anybody. There is no
         * air meter for the same reason.
         */
        const paddling = Math.min(1, Math.hypot(intent.x, intent.z));
        const wantDive =
          devDive ?? THREE.MathUtils.clamp((camPitch - 0.45) / 0.7, 0, 1) * paddling;
        diveEased += (wantDive - diveEased) * (1 - Math.pow(0.05, dt));
        /**
         * Gliding: swimming forward on a level camera holds your depth.
         *
         * Without this the sea has exactly two states — going down, or on your
         * way back up — because buoyancy is never off. That is the right answer
         * for safety and the wrong one for looking at anything: the moment you
         * stop aiming at the seabed you leave it, so you cannot swim ALONG the
         * bottom, which is what anybody down there actually wants to do.
         *
         * It is safe for the same reason the dive is. Gliding needs you to be
         * swimming; stop, and it decays and full buoyancy takes you up. Aiming
         * up does the same. There is still nothing you can hold that keeps you
         * under.
         */
        const levelish = THREE.MathUtils.clamp(1 - Math.abs(camPitch - 0.1) / 0.55, 0, 1);
        const wantGlide = paddling * levelish * (1 - diveEased);
        glideEased += (wantGlide - glideEased) * (1 - Math.pow(0.05, dt));
        const buoyK = THREE.MathUtils.lerp(5.5, 0.7, Math.max(diveEased, glideEased));
        const rise = THREE.MathUtils.clamp((floatY - pos.y) * buoyK, -9, 9);
        /**
         * The dive has to out-pull buoyancy at EVERY depth, not just the first
         * few metres.
         *
         * Buoyancy is a spring, so its pull grows the deeper you get, and a
         * constant sink rate on top of a growing spring has an equilibrium: at
         * a 0.7 gain against 3.4 m/s that lands just under five metres, and the
         * bay is twelve deep. Measured, it was exactly that — the swimmer sank
         * to about five metres and hung there, with the caustics and the whole
         * lit seabed still seven metres below and unreachable. The dive worked
         * and had a ceiling on it nobody had chosen.
         *
         * So while diving, cap how hard the water is allowed to push back. A
         * body a few metres down is very nearly neutrally buoyant anyway; it is
         * the last metre to the surface that does the lifting, and that metre
         * is exactly what the cap leaves intact for when you let go.
         */
        /**
         * Two caps, and the tighter one wins.
         *
         * Diving keeps 1.1 m/s, which against the 3.4 m/s sink term is the
         * measured 2.3 m/s descent. Gliding gets 0.35, so a swimmer working
         * along the bottom drifts up slowly rather than being fired at the
         * surface the instant they level off — while still, always, drifting
         * UP if they do nothing.
         */
        const cap = Math.min(
          THREE.MathUtils.lerp(9, 1.1, diveEased),
          THREE.MathUtils.lerp(9, 0.35, glideEased),
        );
        const held = Math.min(rise, cap);
        /**
         * You fall faster the deeper you get.
         *
         * A diver's buoyancy is not constant — everything compressible about
         * them shrinks under pressure, so past a few metres you stop swimming
         * down and start sinking, and it accelerates. In the bay that is a
         * detail worth about half a metre a second. Down the trench it is the
         * difference between a plunge and a lift ride: eighty metres at a flat
         * 2.3 m/s is a very long time to watch a wall go past.
         */
        const sinkGain = 3.4 + Math.min(2.5, Math.max(0, -pos.y - 6) * 0.05);
        const wantVy = held - diveEased * sinkGain;
        vel.y += (wantVy - vel.y) * (1 - Math.pow(0.008, dt));
        if (thrusting) vel.y += THRUST * dt;
        // Without a jetpack, Space is a kick for the surface.
        else if (jetInput) vel.y += 26 * dt;
      } else {
        diveEased *= Math.pow(0.05, dt);
        glideEased *= Math.pow(0.05, dt);
        if (lifeStar.zeroG(pos)) {
          // The Life Star's Playroom: no gravity. Up with Space, down with C;
          // on a phone, letting go of jump lets you sink a little.
          const wantUp = (jetInput ? 7 : 0) - (keys.has("KeyC") ? 7 : 0) - (isTouch && !jetInput ? 1.6 : 0);
          vel.y += (wantUp - vel.y) * (1 - Math.pow(0.06, dt));
          onGround = false;
          coyoteTimer = 0;
          wallJumpUsed = true;
          peakY = pos.y;
        } else {
          vel.y -= GRAVITY * dt;
          if (thrusting) {
            vel.y += THRUST * dt;
            onGround = false;
          }
        }
        // Vibe Royale's chute: a gentle fall, and no fall damage at the end.
        if (royaleRef.current?.chute()) {
          if (vel.y < -CHUTE_FALL) vel.y = -CHUTE_FALL;
          peakY = pos.y;
        }
      }
      // Parkour jump: edge-trigger when grounded (or within coyote window).
      if (wantsJump && !prevJetInput && !swimming) {
        if (onGround || coyoteTimer > 0) {
          vel.y = JUMP_VELOCITY * (shopsRef.current?.jumpMul() ?? 1);
          onGround = false;
          coyoteTimer = 0;
          wallJumpUsed = false;
          soundsRef.current?.thud?.(0.15);
        } else if (!wallJumpUsed) {
          // Wall jump: detect a wall within reach and kick off it sideways.
          let wx = 0, wz = 0;
          const r = 0.85;
          if (blockedAt(pos.x + r, pos.z, pos.y)) wx -= 1;
          if (blockedAt(pos.x - r, pos.z, pos.y)) wx += 1;
          if (blockedAt(pos.x, pos.z + r, pos.y)) wz -= 1;
          if (blockedAt(pos.x, pos.z - r, pos.y)) wz += 1;
          if (wx !== 0 || wz !== 0) {
            const len = Math.hypot(wx, wz) || 1;
            vel.x = (wx / len) * 12;
            vel.z = (wz / len) * 12;
            vel.y = JUMP_VELOCITY;
            wallJumpUsed = true;
            soundsRef.current?.thud?.(0.2);
          }
        }
      }
      vel.y = THREE.MathUtils.clamp(
        vel.y,
        -MAX_FALL,
        now < superBounceUntil ? 90 : MAX_RISE,
      );
      prevJetInput = jetInput;
      coyoteTimer = onGround ? 0.12 : Math.max(0, coyoteTimer - dt);

      // Integrate with axis-separated horizontal collision. The world
      // extends east past the district so the island AND the moon are
      // both reachable.
      const movingSpeed = Math.hypot(vel.x, vel.z);
      if (movingSpeed > 0.5 && enteredRef.current) {
        mp.pushFrom(pos.x, pos.y, pos.z, vel.x, vel.z, movingSpeed, dt);
        agentResidents.pushFrom(pos.x, pos.y, pos.z, vel.x, vel.z, movingSpeed, dt);
      }
      const nx = THREE.MathUtils.clamp(pos.x + vel.x * dt, Math.min(-CITY_HALF - 40, TJS_X - 120), MARS_X + 120);
      // South far enough for the Vibe Angels' carrier, whose stern is at 800.
      const nz = THREE.MathUtils.clamp(pos.z + vel.z * dt, MARS_Z - 120, Math.max(CITY_HALF + 40, TJS_Z + 120, 840));
      collision.slide(pos, vel, nx, nz, thrusting ? undefined : intent);

      // Soft personal-space buffer: if someone is still overlapping us,
      // keep a tiny fallback nudge so characters do not get stuck together.
      {
        const PS = 1.3;                // personal space radius (m)
        const STRENGTH = 1.2;          // m/s at full overlap
        let pushX = 0, pushZ = 0;
        const consider = (ox: number, oy: number, oz: number) => {
          if (Math.abs(oy - pos.y) > 2.6) return;
          const dx = pos.x - ox;
          const dz = pos.z - oz;
          const d2 = dx * dx + dz * dz;
          if (d2 >= PS * PS) return;
          const d = Math.sqrt(d2);
          const overlap = (PS - d) / PS;
          if (d < 0.0001) {
            // Perfect stack — peel off in a deterministic direction.
            pushX += STRENGTH * overlap;
          } else {
            pushX += (dx / d) * STRENGTH * overlap;
            pushZ += (dz / d) * STRENGTH * overlap;
          }
        };
        mp.forEachOccupant(consider);
        agentResidents.forEachOccupant(consider);
        if (pushX !== 0 || pushZ !== 0) {
          const tx = pos.x + pushX * dt;
          const tz = pos.z + pushZ * dt;
          if (!blockedAt(tx, tz, pos.y)) {
            pos.x = tx;
            pos.z = tz;
          } else if (!blockedAt(tx, pos.z, pos.y)) {
            pos.x = tx;
          } else if (!blockedAt(pos.x, tz, pos.y)) {
            pos.z = tz;
          }
        }
      }
      const prevY = pos.y;
      pos.y += vel.y * dt;

      // Head bonk: rising into the underside of a floating world.
      if (vel.y > 0) {
        const ceiling = collision.ceilingAt(pos.x, pos.z, prevY, pos.y);
        if (ceiling !== null) {
          pos.y = ceiling;
          vel.y = 0;
        }
      }
      // Round solids (the moons, Mars, the rock under floating islands): a
      // body that came into one this frame goes back out to the nearest
      // face, and loses the speed it carried in. Down a steep side that is a
      // slide; under one it is a ceiling.
      collision.pushOut(pos, vel);
      // The Glass Jungle's glass: no flying through a pane, however fast.
      jungle.guard(pos, vel);

      // The Life Star's hull is round and solid: slide along it, or stand on top.
      if (lifeStar.solid(pos, vel)) {
        vel.y = 0;
        onGround = true;
        peakY = pos.y;
      }

      // Land on whatever is underneath (street, rooftop, or island).
      // A grounded walker steps up anything under 0.42 m: the same allowance
      // `isBlocked` gives, so a ledge you can walk into is one you stand on.
      // Without it a walker passed straight through ramps and stairs at street
      // level and met the top step as a wall (the marina ramp, Nov 2026).
      let support = supportHeightAt(pos.x, pos.z, prevY + (onGround && vel.y <= 0 ? 0.42 : 0.1));
      // Nothing but the phantom sea-level plate won, and we are in the water:
      // let the swimmer past it and down to the actual seabed, which is what
      // buoyancy is then pushing them back up off.
      if (swimming && support <= 0.0001) {
        // Inside the trench the floor is the trench's, which is a long way
        // past the −80 that was only ever there as a backstop.
        const tf = trench.floorAt(pos.x, pos.z) ?? abyss.floorAt(pos.x, pos.z, prevY + 0.1);
        support = tf !== null ? tf : Math.max(seaBed, -80);
      }
      // Standing in air on the sea floor: the dome's floor, not the street
      // plate a long way overhead that would otherwise win.
      // inAirPocket was judged before this frame's move, so ask again: a sub
      // (or a fast swimmer) can cross the dome wall in between, and the old
      // null assert threw here and froze the whole world (Dec 6 2026).
      else if (!swimming && inAirPocket) {
        const pocket = abyss.air(pos);
        if (pocket) support = pocket.floor;
      }
      // Wading. In water too shallow to swim in, stand on the SEABED rather
      // than on the sea: the plate at y=0 is there so nobody can fall out of
      // the world, and over the shallows it was also letting them walk out
      // across the top of it. Bounded to the wading band, so a jetpack pilot
      // descending over deep water still meets the surface and starts
      // swimming rather than dropping to the bottom of the bay.
      else if (!swimming && waterHere > 0 && waterHere <= SWIM_IN && support <= 0.0001) {
        support = seaBed;
      }
      groundBelow = support;
      if (pos.y <= support && vel.y <= 0) {
        const fall = -vel.y;
        pos.y = support;
        vel.y = 0;
        if (!onGround) {
          // Fall damage: any plummet of more than ~16m on hard ground
          // ends in a whimsical splat and an Edge Island respawn. Mars /
          // Moons / Gremlin Mines (combat zones) are exempt so fights
          // stay forgiving. Underground is also gated by ref-flag so a
          // teleport-up artifact can't ever trip the splat.
          const dropFromPeak = peakY - support;
          const inMars = Math.hypot(pos.x - MARS_X, pos.z - MARS_Z) < 80;
          const inMoonA = Math.hypot(pos.x - MOON_X, pos.z - MOON_Z) < 70;
          const inMoonB = Math.hypot(pos.x - MOON2_X, pos.z - MOON2_Z) < 70;
          const inUnder = undergroundActiveRef.current || pos.y < -50;
          // Powder Peak is a soft-snow zone — hucking cliffs is the point.
          const inSki = skiWorld.inZone(pos.x, pos.z);
          // Falls that started up in the Cloud Kingdom OR the drifting
          // ambient cloud band land soft — nothing up there should trap.
          const fromClouds = peakY > ISLAND_TOP + 90;
          // Landing in water is landing in water. A cannonball off a tower is
          // a thing people should be rewarded for, not respawned for.
          const inSea = waterHere > SWIM_OUT;
          const safeZone = inMars || inMoonA || inMoonB || inUnder || inSki || fromClouds || inSea;

          const fallDamageArmed = fallDamageEnabledRef.current && !jetpackEquipped;

          if (fallDamageArmed && !safeZone && dropFromPeak > 16) {
            // Splat! Respawn on Edge Island's plaza (where Jerry lives).
            soundsRef.current?.thud?.(1);
            player.position.set(ISLAND_X + SPAWN.x, ISLAND_TOP + 6, ISLAND_Z + SPAWN.z);
            vel.set(0, 0, 0);
            wallJumpUsed = false;
            peakY = ISLAND_TOP + 6;
            onGround = false;
            setRespawnFx(Date.now());
            return;
          }
          if (fall > 7) soundsRef.current?.thud(Math.min(1, fall / MAX_FALL));
        }

        onGround = true;
        wallJumpUsed = false;
        peakY = pos.y;

        // Clouds are trampolines: land on one and it throws you back up,
        // higher when you carry speed into it. Everything else — the
        // Moon, Mars, sky-island rooftops, the plaza — is solid ground
        // you simply stand on. `supportBounce` came from the box that
        // actually caught us, so a world can never become bouncy by
        // drifting into some magic altitude band.
        if (supportBounce > 0) {
          const big = supportBounce >= 25; // Cloud Kingdom vs. ambient puff
          vel.y = supportBounce + Math.hypot(vel.x, vel.z) * (big ? 0.3 : 0.15);
          onGround = false;
          superBounceUntil = now + (big ? 2000 : 1200);
          peakY = pos.y;
          soundsRef.current?.chime?.(big ? 3 : 2);
        }
      } else if (onGround && vel.y <= 0 && !swimming && pos.y - support <= 0.42) {
        // Walking DOWN stairs, ramps and seat tiers: a grounded walker follows
        // the floor down anything it could have stepped up, instead of going
        // airborne for a frame at every edge and flickering into the fall pose
        // the whole way (the Vibe Cinema's grand staircase, Dec 2026).
        pos.y = support;
        vel.y = 0;
        peakY = pos.y;
      } else if (pos.y > support + 0.05) {
        onGround = false;
        if (pos.y > peakY) peakY = pos.y;
      }
      // Planet Blueprint has floors over floors: whatever happened above, no
      // frame may end with a body inside its stone.
      if (collision.keep(pos)) {
        vel.set(0, 0, 0);
        onGround = true;
        peakY = pos.y;
      }
      } // end of free-movement physics (vs. riding the zipline)

      // Face the direction of travel; tilt forward while flying fast.
      {
        const key = JSON.stringify(stickersRef.current) + modelHolder.children.filter((c) => c.name !== "__stickers").map((c) => c.uuid).join();
        if (key !== stickerKey) { stickerKey = key; applyStickers(modelHolder, stickersRef.current); }
      }
      const hSpeed = Math.hypot(vel.x, vel.z);
      const prevModelYaw = modelYaw;
      if (hSpeed > 0.6) {
        const target = Math.atan2(vel.x, vel.z);
        let d = target - modelYaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        modelYaw += d * Math.min(1, dt * 10);
        modelHolder.rotation.y = modelYaw;
      }
      // Signed turn rate, wrapped — Flux banks into corners with it.
      let yawDelta = modelYaw - prevModelYaw;
      while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
      while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
      // Keep the character upright in the air — the previous forward
      // lean read as a sideways tilt whenever the model's yaw didn't
      // match the camera (e.g. strafing or curved jetpack arcs).
      //
      // Except while you are being run over, which is the one time you should
      // NOT be upright. The same easing then puts you back on your feet on its
      // own as the knockdown runs out, so there is no getting-up animation to
      // own and nothing to get stuck in.
      if (knockdown > 0) {
        if (knockAxis === 1) modelHolder.rotation.z = knockSpin;
        else modelHolder.rotation.x = knockSpin;
      } else {
        modelHolder.rotation.x += (0 - modelHolder.rotation.x) * Math.min(1, dt * 8);
        modelHolder.rotation.z += (0 - modelHolder.rotation.z) * Math.min(1, dt * 8);
      }
      // Astride a Flipper animal the body goes where the animal's back goes,
      // flips and spins included.
      if (flipQuat) modelHolder.quaternion.copy(flipQuat);

      if (thrusting) jetAloft = true;
      else if (onGround || swimming || activeMountRef.current) jetAloft = false;
      // Flying high: the guard draws less of the district (glitchGuard.ts).
      glitchGuard.setAltitude(onGround || swimming || activeMountRef.current ? 0 : pos.y - groundBelow);
      // Animation state machine. Jetpack thrust deliberately skips the
      // jump tuck — you just rise, standing tall.
      if (actions.size) {
        // Swimming holds the idle clip underneath and lets the solved stroke
        // do the work on top. A walk cycle fighting a front crawl for the same
        // bones is a mess no blend weight rescues.
        const loco = locoPicker.step({
          calm: calmMotion.calm,
          holdIdle: !!activeMountRef.current || swimming || thrusting || jetAloft || snowWar.riding(),
          onGround,
          vy: vel.y,
          hSpeed,
        }, dt);
        playClip(LOCO_CLIPS[loco], true);
      }

      // ---- Swimming -----------------------------------------------------
      /* Solved, not played back — see `src/city/swim.ts`. It rides the same
         pose channel the dances use, so it lands on every character in the
         catalogue and on Flux, none of which ship a swim clip. */
      swimWeight = stepDanceWeight(swimWeight, swimming, dt);
      if (swimWeight > 0) {
        swimSpeedEased += (hSpeed - swimSpeedEased) * (1 - Math.pow(0.02, dt));
        swimPhase += strokeRate(swimSpeedEased) * dt;
        // The stroke is a pure function of (speed, phase), which is what lets a
        // harness freeze it at an exact point in the cycle and photograph a
        // whole one — motion is the only way to judge an animation, and a
        // screenshot of a running clock never lands on the same frame twice.
        swimProne = evalSwim(
          swimPose,
          devSwimPose ?? { speed: swimSpeedEased, phase: swimPhase },
        ).prone;
      } else {
        swimProne = 0;
      }
      // ---- Dance --------------------------------------------------------
      /* Walking out of a dance is how you stop one — no menu, no second key
         press. Speed rather than key state so the joystick, VR and a shove
         from another player all end it too. Leaving the ground ends it as
         well: a jetpack take-off mid-floss looked like a bug. */
      if (danceId && (hSpeed > 1.2 || thrusting || (!onGround && vel.y > 1.5))) {
        setDance(null);
      }
      danceWeight = stepDanceWeight(danceWeight, !!danceId, dt);
      const danceDef = findDance(danceId);
      // Grooved, not straight: you have your own feel for the beat, a few
      // milliseconds either side of it, the same way everybody else in the
      // room does. Without this the player is the one perfectly quantised
      // dancer on a floor full of people, which reads as the crowd being wrong
      // rather than as you being a metronome.
      // A held yoga pose is not grooved: it is meant to be still.
      if (danceDef && danceWeight > 0) {
        if (isHeldPose(danceDef.id)) evalDance(danceDef, dancePose);
        else evalDanceGrooved(danceDef, dancePose, myGroove);
      }

      mixer?.update(dt);
      // Applied after the mixer, so the solved pose slerps on top of the live
      // clip and melts back into it as the weight falls away. Swimming wins
      // over a dance: you cannot floss and front crawl at once, and entering
      // the water already cancelled the dance anyway.
      const bodyPose = activeMountRef.current ? riderPose : swimWeight > 0 ? swimPose : dancePose;
      const bodyWeight = activeMountRef.current ? 1 : swimWeight > 0 ? swimWeight : danceWeight;
      // Follow-through for dancing only. Swimming solves its own arcs and was
      // tuned against a rig that snaps; lag 0 there keeps it exactly as it was.
      const bodyLag = swimWeight > 0 ? 0 : danceDef?.lag;
      if (danceSk) {
        if (bodyWeight > 0) {
          applyDancePose(danceSk, bodyPose, bodyWeight, dt, bodyLag);
          danceReleased = false;
        } else if (!danceReleased) {
          releaseDanceSkeleton(danceSk);
          danceReleased = true;
        }
      }
      // Flux has no clips to pick between — it reads the same motion the
      // camera does and solves every joint from it.
      procPilot?.update(dt, {
        // Calm: Flux glides with its limbs at rest, like everybody else.
        speed: calmMotion.calm ? 0 : hSpeed,
        grounded: onGround,
        verticalVel: vel.y,
        yawRate: yawDelta / Math.max(dt, 1e-4),
        thrusting,
        dance: bodyWeight > 0 ? { pose: bodyPose, weight: bodyWeight } : null,
      });

      // Jetpack VFX.
      // In first-person VR the nozzles are inches from the headset, so
      // the flame light + exhaust particles wash the whole view white.
      // Suppress the bright VFX while the camera is inside the avatar.
      const suppressJetVfx = xrPresenting && vrFirstPerson;
      flames.forEach((f) => {
        f.visible = thrusting && !suppressJetVfx;
        if (thrusting) {
          const s = 0.8 + Math.random() * 0.5;
          f.scale.set(s, s * (1 + Math.random() * 0.4), s);
        }
      });
      jetLight.intensity = thrusting && !suppressJetVfx ? 26 + Math.random() * 14 : 0;
      particles.visible = !suppressJetVfx;
      if (thrusting) {
        for (let s = 0; s < 3; s++) {
          const i = nextParticle++ % P_COUNT;
          const side = s % 2 === 0 ? -0.13 : 0.13;
          const nozzle = new THREE.Vector3(side, -0.62, -0.1);
          jetpack.localToWorld(nozzle);
          pPos[i * 3] = nozzle.x;
          pPos[i * 3 + 1] = nozzle.y;
          pPos[i * 3 + 2] = nozzle.z;
          pVel[i * 3] = (Math.random() - 0.5) * 1.4;
          pVel[i * 3 + 1] = -7 - Math.random() * 3;
          pVel[i * 3 + 2] = (Math.random() - 0.5) * 1.4;
          pLife[i] = 0.7;
        }
      }
      for (let i = 0; i < P_COUNT; i++) {
        if (pLife[i] <= 0) continue;
        pLife[i] -= dt;
        pPos[i * 3] += pVel[i * 3] * dt;
        pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt;
        pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
        if (pLife[i] <= 0) pPos[i * 3 + 1] = -1000;
      }
      particleGeo.attributes.position.needsUpdate = true;

      // Star collection: spin, bob, and scoop up anything in reach.
      for (let i = 0; i < collectibles.length; i++) {
        const c = collectibles[i];
        if (c.taken) continue;
        if (c.kind === "gem") {
          // Gentle floor gem: slow spin, tiny hover.
          c.mesh.rotation.y += dt * 1.2;
          c.mesh.position.y = c.baseY + Math.sin(now * 0.002 + i) * 0.12;
        } else {
          // Hoop stays put; the coin inside spins fast like a pickup.
          c.mesh.position.y = c.baseY + Math.sin(now * 0.003 + i) * 0.35;
          c.coin!.rotation.y += dt * 4.2;
          c.hoop!.rotation.z += dt * 0.6;
        }
        if (!enteredRef.current) continue;
        const dx = c.mesh.position.x - pos.x;
        const dy = c.mesh.position.y - (pos.y + 1.2);
        const dz = c.mesh.position.z - pos.z;
        if (dx * dx + dy * dy + dz * dz < 7) {
          c.taken = true;
          c.mesh.visible = false;
          collectedCount++;
          if (c.kind === "hoop") {
            // A floating coin is a Vibey Coin: it lands in the chip's balance.
            pickUpVibeyCoin("city");
          } else {
            vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + 1;
            setVibeBalanceTick((n) => n + 1);
            persistVibeBalanceRef.current?.();
          }
          if (i === collectibles.length - 1) rainbowOn = true; // the secret one
          if (collectedCount === 1) runStartMs = now;
          soundsRef.current?.chime(collectedCount);
          if (collectedCount === collectibles.length) {
            soundsRef.current?.fanfare();
            runFinalMs = runStartMs !== null ? now - runStartMs : null;
            if (runFinalMs !== null && (bestMs === null || runFinalMs < bestMs)) {
              bestMs = runFinalMs;
              localStorage.setItem("city.bestStarRun", String(Math.round(bestMs)));
            }
          }
        }
      }

      // The traffic. The player goes in because the cars brake for whoever is
      // standing in the road — and push them back out if they end up inside
      // one, which mutates `player.position`. See src/city/traffic.ts.
      district.update(dt, player.position);
      if (knockdown > 0) {
        knockdown = Math.max(0, knockdown - dt);
        knockSpin += dt * 9;
      }
      island.update(dt, now);
      ninjaShow.update(dt, now);
      updateAvatarHolo(dt);
      {
        const fmOn = !!(window as unknown as { __vibefm?: { playing: boolean } })
          .__vibefm?.playing;
        islandRadio.update(dt, now, fmOn);
        cityRadio.update(dt, now, fmOn);
      }
      roadmapBoard.update(dt, now);
      studioEmbassy.update(dt, now);
      wishGarden.update(dt, now, player.position);
      if (wizardOpenRef.current !== wizardWasOpen) {
        wizardWasOpen = wizardOpenRef.current;
        wizardNpc.setTalking(wizardWasOpen);
        if (wizardWasOpen) {
          camera.getWorldDirection(wizardDir);
          wizardNpc.summon(player.position, Math.atan2(-wizardDir.x, -wizardDir.z));
        }
      }
      wizardNpc.update(dt, now, player.position);
      {
        const n = wizardNpc.near(player.position, 6);
        if (n !== wizardWasNear) {
          wizardWasNear = n;
          setWizardNear(n);
        }
      }
      wizard.update(dt, now, camera.position);
      if (!unregisterPlacer && enteredRef.current) {
        unregisterPlacer = registerPlacer({ where: "Vibe Island", begin: (d) => placer.begin(d) });
      }
      placer.update(dt, now);
      updateSpawns(spawnsGroup, dt, now);
      moonWorld.update(dt, now);
      moon2World.update(dt, now);
      marsWorld.update(dt, now);
      tjsWorld.update(dt, now);
      skyIslands.update(dt, now);
      pegasus.update(dt, now);
      if (activeMountRef.current !== "dragon") {
        const dv = dragonPoseAt(dragonClock(), DRAGON_HOME);
        dragon.pose = dv.pose;
        if (dv.where !== dragonWhere) {
          dragonWhere = dv.where;
          /* The flight in is something you can see; only say so once it has
             landed and you are on or beside the carrier, where it can be
             ridden (Jack, Dec 5: ambient announcements are noise). */
          const onCarrierNow = Math.abs(player.position.x - CARRIER.x) < 120 && player.position.z > CARRIER.bow - 80 && player.position.z < CARRIER.stern + 80 && player.position.y < 120;
          if (dv.where === "carrier" && onCarrierNow) toast("🐉 The dragon has landed on the carrier", { description: "It is perched at the front of the VVS Daybreak's deck. Walk up and press F to ride it." });
        }
      }
      dragon.update(dt, now);
      for (const h of helis) {
        const flying = activeMountRef.current === "helicopter" && flyingHeli === h;
        // The yacht's chopper, left somewhere far off, is flown home by its
        // crew once you are well away from it.
        if (!flying && h === yachtHeli && parkedHelis.has(h) && h.pose && Math.hypot(player.position.x - h.pose.x, player.position.z - h.pose.z) > 400) parkedHelis.delete(h);
        if (!flying && !parkedHelis.has(h)) h.pose = null;
      }
      heli.update(dt, now);
      if (turkey.group.visible) turkey.update(dt, now);
      thanks.update(dt, now, camera);
      christmas.update(dt, now, camera);
      gift.update(dt);
      paradeWorld.update(dt, Date.now(), camera);
      soundsRef.current?.band(paradeWorld.bandLevel(camera.getWorldPosition(paradeEar)));
      if (!activeMountRef.current && enteredRef.current && vel.y <= 0 && drivingKartRef.current < 0 && !riding && !swinging && ridingBad === null) {
        for (const [kind, creature] of mountsInReach()) {
          const bp=creature.body.position;
          if (Math.hypot(pos.x-bp.x,pos.z-bp.z)<2.4 && pos.y>=bp.y+MOUNT_SEAT-0.7 && pos.y<=bp.y+MOUNT_SEAT+1.5) {
            mountActionRef.current?.(kind); break;
          }
        }
      }
      skyGames.update(dt, now, player.position);
      skiWorld.update(dt, now);
      moonGolf.update(dt, now, player.position, vel);
      rebel.update(dt, now, player.position);
      // F = rapid fire (button on mobile). 220ms between bolts.
      if (lifeStar.armed()) {
        // The Life Star raid: click where you want a seed to go; F and the
        // phone's button are kinder and find somebody in front of you.
        const held = starFireRef.current;
        if (held || keys.has("KeyF")) {
          const at = held && held !== "button" ? held : null;
          starRay.setFromCamera(starNdc.set(at?.x ?? 0, at?.y ?? 0), camera);
          lifeStar.shoot(starRay.ray.origin, starRay.ray.direction, at ? 0.13 : 0.7);
        }
      } else if (keys.has("KeyF") && now - lastRebelShot > 220) {
        lastRebelShot = now;
        rebelFireRef.current?.();
      }

      // ---- Ride the zeppelin ------------------------------------------
      // Its deck is a moving platform: hop on (jetpack up as it passes)
      // and the hull's per-frame translation + turn are applied to you,
      // so you cruise the whole city loop just by standing there.
      {
        const zep = skyIslands.zeppelin;
        const pp = player.position;
        // Detect against the PREVIOUS pose — the one the player's
        // physics step just stood on — then carry to the current pose.
        // Checking the new pose instead would drop riders whenever a
        // slow frame lets the hull sweep several meters between ticks.
        const dx = pp.x - zep.prevPos.x;
        const dz = pp.z - zep.prevPos.z;
        const cy = Math.cos(zep.prevYaw), sy = Math.sin(zep.prevYaw);
        const lx = dx * cy - dz * sy;
        const lz = dx * sy + dz * cy;
        const deckPrevY = zep.prevPos.y + zep.deckY;
        // Sticky once aboard, stickier still at the helm — a pilot who
        // slips off their own ship mid-climb is pure frustration.
        const catchBand = zepPilotRef.current ? 3.2 : ridingZeppelin ? 1.8 : 1.0;
        const overDeck = Math.abs(lx) <= zep.halfW + 0.3 && Math.abs(lz) <= zep.halfL + 0.3;
        if (
          overDeck &&
          vel.y <= 0.6 && // jumping or jetpacking up releases you
          pp.y >= deckPrevY - catchBand &&
          pp.y <= deckPrevY + catchBand + 0.6
        ) {
          // Stick to the deck and apply this frame's hull motion
          // (translate + turn about the hull center).
          const dyaw = zep.yaw - zep.prevYaw;
          const c = Math.cos(dyaw), s = Math.sin(dyaw);
          pp.x = zep.pos.x + dx * c + dz * s;
          pp.z = zep.pos.z - dx * s + dz * c;
          pp.y = zep.pos.y + zep.deckY;
          if (vel.y < 0) vel.y = 0;
          onGround = true;
          wallJumpUsed = false;
          peakY = pp.y;
          if (!ridingZeppelin) {
            ridingZeppelin = true;
            setZepMode(zepPilotRef.current ? "piloting" : "aboard");
            if (!zeppelinToastShown) {
              zeppelinToastShown = true;
              toast("🎈 All aboard!", {
                description: "Press P (or tap Take the helm) to fly it yourself.",
              });
            }
          }
        } else if (ridingZeppelin) {
          ridingZeppelin = false;
          setZepPilotMode(false);
          setZepMode("off");
        }
      }

      // ---- Landmarks: elevators, binoculars, the turning Loupe -------------
      // A rider is locked to the car rather than carried by physics; see
      // src/city/landmarks/index.ts.
      {
        const tmL = touchMoveRef.current;
        const tmLen = Math.hypot(tmL.x, tmL.y);
        arcade.update(dt, now, player.position);
        /* Inside the cinema you hear the cinema and nothing else: no band
           from the Bowl next door, no opera, no circus, no bus going past. */
        const inCinema = cinema.contains(player.position);
        concert.update(dt, player.position, inCinema);
        cinema.update(dt, player.position, mutedRef.current);
        opera.update(dt, player.position, {
          muted: mutedRef.current || cinemaSeatedRef.current || inCinema,
          night: !isDayLook(citySky.get()),
          christmas: holidayRef.current.holiday === "christmas",
        });
        placida.update(dt, player.position, {
          muted: mutedRef.current || cinemaSeatedRef.current || inCinema,
          night: !isDayLook(citySky.get()),
        });
        radioStation.update(dt, player.position);
        ashram.update(dt, player.position, {
          muted: mutedRef.current || cinemaSeatedRef.current || inCinema,
          night: !isDayLook(citySky.get()),
          christmas: holidayRef.current.holiday === "christmas",
        });
        zoo.update(dt, player.position, { night: !isDayLook(citySky.get()) });
        circus.update(dt, player.position, { night: !isDayLook(citySky.get()), muted: mutedRef.current || cinemaSeatedRef.current || inCinema });
        ballpark.update(dt, player.position, { night: !isDayLook(citySky.get()), muted: mutedRef.current || cinemaSeatedRef.current || inCinema });
        if (!ballpark.batting() && danceId === "rest-bat") setDance(null, true);
        {
          const night = marketNightPin() ?? !isDayLook(citySky.get());
          // Tell people once a session when the market opens for the night.
          if (night && !marketNightSeen && enteredRef.current) {
            marketNightSeen = true;
            // No "the Night Market is open" toast: the lanterns say it (Jack, Dec 5).
          }
        }
        biz.update(dt, player.position, { night: !isDayLook(citySky.get()) });
        replay.update(dt, player.position);
        if (replay.playing()) {
          // You watch from the kiosk: nobody walks off while the camera is away.
          player.position.copy(replayHold);
          vel.set(0, 0, 0);
        }
        pier.update(dt, player.position, { night: !isDayLook(citySky.get()) });
        cruise.update(dt, player.position, { night: !isDayLook(citySky.get()), hour: loungeHour(citySky.get()) });
        fair.update(dt, player.position, { night: !isDayLook(citySky.get()) });
        park.update(dt, player.position, { night: !isDayLook(citySky.get()), muted: mutedRef.current || cinemaSeatedRef.current });
        {
          // Burj Vibe: the Sky Elevator carries you, and the Sky Jump flies you down.
          const bj = burj.update(dt, player.position, { night: !isDayLook(citySky.get()), muted: mutedRef.current || cinemaSeatedRef.current });
          if (bj) {
            player.position.copy(bj);
            vel.set(0, 0, 0);
            onGround = !burj.airborne();
            peakY = bj.y;
            if (burj.busy()) modelYaw = burj.heading();
          }
        }
        {
          // The Life Star: its lift, light tubes and docking beam carry you. A
          // jet or the flying car that reaches it is brought in and parked.
          const flying = angelJets.flying();
          const carUp = roadster.driving();
          if ((flying || carUp) && lifeStar.catches(player.position)) {
            if (flying) angelJets.stow();
            else roadster.stow();
            jetChute = false;
            lifeStar.dock(player.position);
            camSnap = true;
          }
          const tmL = touchMoveRef.current;
          const ls = lifeStar.update(dt, player.position, camera.position, {
            sky: { sun: skyUniforms.uSun.value, haze: skyUniforms.uHorizon.value, night: !isDayLook(citySky.get()) },
            muted: mutedRef.current || cinemaSeatedRef.current,
            moving: ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Escape"].some((k) => keys.has(k)) || Math.hypot(tmL.x, tmL.y) > 0.3,
            yaw: modelYaw,
            free: drivingKartRef.current < 0 && !activeMountRef.current && !flying && !carUp,
          });
          if (ls) {
            player.position.copy(ls);
            onGround = true;
            peakY = ls.y;
          }
          const turned = lifeStar.takeYaw();
          if (turned !== null) {
            camYaw = turned;
            modelYaw = turned + Math.PI;
            camSnap = true;
          }
          if (lifeStar.busy()) {
            vel.set(0, 0, 0);
            const h = lifeStar.heading();
            if (h !== null) modelYaw = h;
          }
        }
        {
          // Planet Blueprint: its vines, slide, swing and root carry you, and
          // the round door takes in a jet or the flying car.
          const flying = angelJets.flying();
          const carUp = roadster.driving();
          if ((flying || carUp) && blueprint.catches(player.position)) {
            if (flying) angelJets.stow();
            else roadster.stow();
            jetChute = false;
            blueprint.dock(player.position);
            camSnap = true;
          }
          const tm = touchMoveRef.current;
          const right = keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0, left = keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0;
          const wasShot = blueprint.riding();
          const bp = blueprint.update(dt, player.position, camera.position, {
            sky: { sun: skyUniforms.uSun.value, haze: skyUniforms.uHorizon.value, night: !isDayLook(citySky.get()) },
            muted: mutedRef.current || cinemaSeatedRef.current,
            steer: right - left + tm.x,
            moving: ["KeyW", "KeyA", "KeyS", "KeyD", "Escape"].some((k) => keys.has(k)) || Math.hypot(tm.x, tm.y) > 0.3,
            grounded: onGround,
            yaw: camYaw,
          });
          if (bp) {
            player.position.copy(bp);
            onGround = true;
            peakY = bp.y;
          }
          if (blueprint.busy()) {
            vel.set(0, 0, 0);
            const h = blueprint.heading();
            if (h !== null) modelYaw = h;
          }
          if (wasShot && wasShot !== "vine" && !blueprint.riding()) camSnap = true;
          jungle.update(dt, player.position, camera.position, { muted: mutedRef.current || cinemaSeatedRef.current });
          const sit = blueprint.pose();
          if (sit && danceId !== sit) {
            setDance(sit, true);
            blueprintSat = true;
          } else if (!sit && blueprintSat) {
            blueprintSat = false;
            if (danceId === "rest-bench") setDance(null, true);
          }
        }
        market.update(dt, player.position, { night: marketNightPin() ?? !isDayLook(citySky.get()), hands: modelHolder, handsVisible: player.visible && modelHolder.visible, yaw: modelYaw });
        if (circusRiding && !circus.riding()) {
          circusRiding = false;
          if (danceId === "rest-ride") setDance(null, true);
        }
        {
          // The safari ride ended on its own, back at the lodge: step off.
          const d = zoo.takeDrop();
          if (d) {
            player.position.copy(d);
            vel.set(0, 0, 0);
          }
          if (zooRiding && !zoo.riding()) {
            zooRiding = false;
            if (danceId === "rest-bench") setDance(null, true);
          }
        }
        {
          // The ashram says which pose to hold; the dance rig holds it. If
          // anything else changes the dance (walking off, T, a car), the
          // session is over.
          const want = ashram.pose();
          if (want) {
            if (danceId !== want) {
              if (ashramPose && danceId !== ashramPose) {
                ashram.stop();
                ashramPose = null;
              } else {
                setDance(want, true);
                ashramPose = want;
              }
            }
          } else if (ashramPose) {
            if (danceId === ashramPose) setDance(null, true);
            ashramPose = null;
          }
        }
        if (benchSeat) {
          // Up you get: you walked, danced, got in something, or got pushed off.
          const off = Math.hypot(player.position.x - benchSeat.x, player.position.z - benchSeat.z) > 0.6 || Math.abs(player.position.y - benchSeat.y) > 0.8;
          if (danceId !== "rest-bench" || off || drivingKartRef.current >= 0 || !!activeMountRef.current) {
            if (danceId === "rest-bench") setDance(null, true);
            benchSeat = null;
          }
        }
        gallery.update(dt, player.position);
        if (!snowWar.riding()) snowWar.pushOut(player.position);
        physics.update(dt, player.position);
        if (gravityGate.update(dt, player.position) && !gravityLeaving && drivingKartRef.current < 0 && !activeMountRef.current) {
          gravityLeaving = true;
          void gravityWarpIn().then(() => window.location.assign("/gravity?from=city"));
        }
        {
          // The Kart GP rides kart 0, the red one on the plaza.
          const k0 = kartStates[0];
          const inRaceKart = drivingKartRef.current === 0 && k0.wreck <= 0;
          if (race.active() && !inRaceKart) {
            race.abort();
            toast("🏁 Out of the race", { description: k0.wreck > 0 ? "The kart is wrecked. The Kart GP kiosk by the start line, on the Eiffel Tower's street, starts another." : "You got out of the kart. The kiosk by the start line starts another one." });
          }
          const ev = race.update(dt, now, inRaceKart ? k0 : null);
          if (ev?.type === "go") soundsRef.current?.chime(4);
          else if (ev?.type === "gate") soundsRef.current?.chime(2);
          else if (ev?.type === "lap") {
            soundsRef.current?.chime(4);
            toast(ev.lap === 3 ? "🏁 Final lap!" : `🏁 Lap ${ev.lap}`);
          } else if (ev?.type === "finish") {
            if (ev.payout > 0) {
              vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + ev.payout;
              setVibeBalanceTick((n) => n + 1);
              persistVibeBalanceRef.current?.();
            }
            soundsRef.current?.fanfare?.();
          }
        }
        {
          chinatown.update(dt, player.position, { night: !isDayLook(citySky.get()), muted: mutedRef.current || cinemaSeatedRef.current });
          const hl = heights.update(dt, player.position, !isDayLook(citySky.get()));
          if (hl) {
            player.position.copy(hl);
            vel.set(0, 0, 0);
            onGround = true;
            peakY = hl.y;
          }
          // Dude Heaven: held at a station (a squat rack, the barber's
          // chair), or sent somewhere (the elevator, the VR arena).
          const dl = dude.update(dt, player.position, {
            night: !isDayLook(citySky.get()),
            muted: mutedRef.current || cinemaSeatedRef.current,
            yaw: modelYaw,
            hands: modelHolder,
            handsVisible: player.visible && modelHolder.visible,
          });
          if (dl) {
            player.position.copy(dl);
            vel.set(0, 0, 0);
            onGround = true;
            peakY = dl.y;
          }
          const dYaw = dude.facing();
          if (dYaw !== null) {
            modelYaw = dYaw;
            modelHolder.rotation.y = modelYaw;
          }
          const dWant = dude.pose();
          if (dWant) {
            if (danceId !== dWant) {
              if (dudePose && danceId !== dudePose) {
                // Something else took the body (T, a car): the station is over.
                dude.close();
                dudePose = null;
              } else {
                setDance(dWant, true);
                dudePose = dWant;
              }
            }
          } else if (dudePose) {
            if (danceId === dudePose) setDance(null, true);
            dudePose = null;
          }
          // The gym's pump: a little wider through the shoulders for a while.
          const pump = dude.pump();
          if (pump > 0.001 || dudePumped) {
            const sc = playerScaleRef.current;
            const w = 1 + pump * 0.16;
            modelHolder.scale.set(sc * w, sc * (1 + pump * 0.03), sc * w);
            dudePumped = pump > 0.001;
          }
          // Gym gains (Kai, Dec 6 2026): pumped enough, walk into a car and
          // you punch it down the street.
          punchCool = Math.max(0, punchCool - dt);
          if (pump > 0.25 && punchCool <= 0 && drivingKartRef.current < 0 && !activeMountRef.current && !swimming && player.position.y < 2.5) {
            const fx = Math.sin(modelYaw);
            const fz = Math.cos(modelYaw);
            const id = district.traffic.carAt(player.position.x + fx * 0.9, player.position.z + fz * 0.9, player.position.y + 0.6, 0.25);
            if (id >= 0) {
              punchCool = 0.7;
              district.traffic.shove(id, fx, fz, 16 + 34 * pump);
              district.traffic.damage(id, 30 + 50 * pump);
              crashFx.sparks(player.position.x + fx * 1.2, 1, player.position.z + fz * 1.2, fx, fz, 14);
              crashFx.kick(0.35);
              soundsRef.current?.thud?.(1);
              if (!punchToldYou) {
                punchToldYou = true;
                toast("💪 Gym gains!", { description: "You're so pumped you just punched a car down the street. It wears off in a few minutes." });
              }
            }
          }
        }
        const lock = landmarks.update(dt, now, {
          player: player.position,
          grounded: onGround,
          busy: drivingKartRef.current >= 0 || !!activeMountRef.current || swimming || ridingZeppelin,
          swimming,
          // The speedboat's helm: the same keys and stick as a kart.
          throttle:
            (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) -
            (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) +
            (tmLen > 0.12 ? -tmL.y : 0),
          steer:
            (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) -
            (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0) +
            (tmLen > 0.12 ? tmL.x : 0),
        });
        if (lock) {
          player.position.copy(lock);
          vel.set(0, 0, 0);
          onGround = true;
          wallJumpUsed = false;
          peakY = lock.y;
        }
        {
          // The Deep Blue: the Nautilus' helm, arrivals, the Heart of Atlantis.
          const helm = abyss.piloting();
          const alock = abyss.update(dt, now * 0.001, {
            player: player.position,
            eye: camera.position,
            under: underwater.submerged(),
            swimming,
            input: {
              throttle: helm
                ? (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) -
                  (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) +
                  (tmLen > 0.12 ? -tmL.y : 0)
                : 0,
              steer: helm
                ? (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) -
                  (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0) +
                  (tmLen > 0.12 ? tmL.x : 0)
                : 0,
              rise: helm
                ? THREE.MathUtils.clamp(
                    (keys.has("Space") ? 1 : 0) -
                      (keys.has("ShiftLeft") || keys.has("ShiftRight") || keys.has("KeyC") ? 1 : 0) +
                      abyssTouchRiseRef.current,
                    -1,
                    1,
                  )
                : 0,
              turbo: helm && keys.has("KeyR"),
            },
          });
          if (alock && !lock) {
            player.position.copy(alock);
            vel.set(0, 0, 0);
            onGround = true;
            wallJumpUsed = false;
            peakY = alock.y;
          }
          for (const ev of abyss.events()) {
            if (ev.type === "board") {
              soundsRef.current?.chime?.(3);
              toast("🚢 Vibe Nautilus", {
                description: isTouch
                  ? "Stick to steer, Rise and Dive buttons to change depth. Follow the beacon to Atlantis."
                  : "W/S throttle, A/D steer, Space rise, Shift or C dive, R turbo, L lamps, E to climb out.",
              });
            } else if (ev.type === "recall") {
              soundsRef.current?.chime?.(2);
              toast("📣 The Nautilus is back at the Sub Pen");
            } else if (ev.type === "arrive" || ev.type === "heart") {
              const reward = ev.reward;
              if (reward > 0) {
                vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + reward;
                setVibeBalanceTick((n) => n + 1);
                persistVibeBalanceRef.current?.();
              }
              const plus = reward > 0 ? ` +${reward} ✦` : "";
              if (ev.type === "heart") {
                soundsRef.current?.fanfare?.();
                toast.success(`💎 The Heart of Atlantis!${plus}`, { description: "It hums in your hands. Atlantis remembers who found it." });
              } else if (ev.place === "atlantis") {
                if (ev.first) soundsRef.current?.fanfare?.();
                toast(`🔱 ATLANTIS${plus}`, { description: ev.first ? "You found the drowned city. The Heart of Atlantis waits in the Hall of Air under the golden dome." : "City of the Tide." });
              } else if (ev.place === "town") {
                toast(`🍔 Barnacle Bottom${plus}`, { description: "Pop. 14 fish and a crab. The Bubble Dome has air inside: swim in and walk around." });
              } else if (ev.place === "dome") {
                soundsRef.current?.chime?.(3);
                toast(`🫧 The Bubble Dome${plus}`, { description: "Air! You can walk in here. Swim back out through the glass." });
              } else if (ev.place === "hall") {
                soundsRef.current?.chime?.(4);
                toast(`🏛 The Hall of Air${plus}`, { description: "Dry marble under the golden dome." });
              }
            }
          }
        }
        {
          // Vibe Links: on the green the golf owns where you stand.
          const glock = golf.update(dt, now, {
            player: player.position,
            steer:
              (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) -
              (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0) +
              (tmLen > 0.12 ? tmL.x : 0),
            charge: keys.has("KeyW") || keys.has("ArrowUp") || golfHoldRef.current,
          });
          if (glock && !lock) {
            player.position.copy(glock);
            vel.set(0, 0, 0);
            onGround = true;
            peakY = glock.y;
          }
          for (const ev of golf.events()) {
            if (ev.type === "putt") soundsRef.current?.thud?.(0.25);
            else if (ev.type === "bump") soundsRef.current?.chime(1);
            else if (ev.type === "sink") {
              soundsRef.current?.chime(4);
              const d = ev.strokes - ev.par;
              const word = ev.strokes === 1 ? "Hole in one!" : d <= -2 ? "Eagle!" : d === -1 ? "Birdie!" : d === 0 ? "Par." : d === 1 ? "Bogey." : `${ev.strokes} strokes.`;
              toast(`⛳ Hole ${ev.hole}: ${word}`);
            } else if (ev.type === "round") {
              vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + ev.coins;
              setVibeBalanceTick((n) => n + 1);
              persistVibeBalanceRef.current?.();
              soundsRef.current?.fanfare?.();
              setGolfCardOpen(true);
            }
          }
        }
        {
          // The Vibe Metro: riding a train, or in the chair watching the city.
          const mlock = metro.update(dt, player.position, { night: !isDayLook(citySky.get()), cameraY: camera.position.y });
          if (mlock && !lock) {
            player.position.copy(mlock);
            vel.set(0, 0, 0);
            onGround = true;
            peakY = mlock.y;
          }
          for (const ev of metro.events()) {
            if (ev.type === "arrive") soundsRef.current?.chime?.(ev.ghost ? 2 : 3);
            else if (ev.type === "secret") {
              // Only a chime: the secret is for whoever goes looking (Jack, Dec 5).
              soundsRef.current?.chime?.(6);
            } else if (ev.type === "found") {
              soundsRef.current?.fanfare?.();
              toast(ev.title, { description: ev.body });
            }
          }
        }
        {
          // The Party Bus: drive it from the clock, and keep a rider on its deck.
          const block = lock || drivingKartRef.current >= 0 || !!activeMountRef.current || swimming || ridingZeppelin;
          const bl = partyBus.update(dt, player.position, {
            night: !isDayLook(citySky.get()),
            muted: mutedRef.current || cinemaSeatedRef.current || cinema.contains(player.position),
            riders: mp.countRiding("bus:"),
            busy: !!block,
          });
          if (bl) {
            player.position.copy(bl.pos);
            if (bl.grounded) {
              vel.y = 0;
              onGround = true;
            }
            peakY = bl.pos.y;
          }
          for (const ev of partyBus.events()) {
            if (ev.type === "arrive" && ev.riding) toast(`🎉 ${ev.stop}`, { description: "Party Bus stop. Hop off (E) or keep dancing." });
            else if (ev.type === "board" && ev.landed) {
              // Touchdown on the roof. Say so once in a while, not every hop.
              if (performance.now() - busLandToastAt > 20000) {
                busLandToastAt = performance.now();
                toast("🎉 Landed on the Party Bus!", { description: "Ride along, dance (T), or jump or fly off any time." });
              }
            } else if (ev.type === "board") toast("🎉 You're on the Party Bus!", { description: "Dance (T), walk the deck, or call the crew." });
            else if (ev.type === "leave" && danceId === "disco") setDance(null, true);
          }
        }
        {
          // Vibe Hill: the cable cars run on the clock; carry a rider; time the Dash.
          const dk = drivingKartRef.current >= 0 ? kartStates[drivingKartRef.current] : null;
          if (dk) hillRacer.set(dk.x, dk.y, dk.z);
          const hl = vibeHill.update(dt, player.position, {
            night: !isDayLook(citySky.get()),
            muted: mutedRef.current || cinemaSeatedRef.current,
            busy: !!lock || !!activeMountRef.current || swimming || ridingZeppelin || partyBus.riding() || (drivingKartRef.current >= 0 && vibeHill.riding()),
            racer: dk ? hillRacer : null,
          });
          if (hl) {
            player.position.copy(hl.pos);
            if (hl.grounded) {
              vel.y = 0;
              onGround = true;
            }
            peakY = hl.pos.y;
          }
          {
            // Downtown the cars run on a city street: traffic waits behind
            // them (and round the turntable while one stands on it).
            const cable: Array<{ x: number; z: number; hx: number; hz: number }> = [];
            for (const c of vibeHill.cars()) {
              if (c.x < -186) continue;
              const across = c.at === "bottom";
              cable.push({ x: c.x, z: c.z, hx: across ? 4.6 : 5, hz: across ? 4.6 : 1.8 });
            }
            district.traffic.brakeFor(cable, "cable");
          }
          for (const ev of vibeHill.events()) {
            if (ev.type === "board") toast(`🚋 Cable car No. ${ev.car}`, { description: "Hang off the side, ring the bell (B), hop off any time (E)." });
            else if (ev.type === "arrive" && ev.riding) toast(ev.where === "top" ? "⛰️ Vibe Hill summit" : "🏙️ Downtown", { description: ev.where === "top" ? "The Crooked Street Dash starts at the gate by the railings." : "Hop off (E) or ride it back up the hill." });
            else if (ev.type === "dash") {
              if (ev.phase === "start") soundsRef.current?.chime(2);
              else if (ev.phase === "go") soundsRef.current?.chime(6);
              else if (ev.phase === "check") soundsRef.current?.chime(4);
              else if (ev.phase === "off") soundsRef.current?.thud?.(0.3);
            } else if (ev.type === "dashDone") {
              soundsRef.current?.fanfare?.();
              if (ev.pay) {
                vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + ev.pay;
                setVibeBalanceTick((k) => k + 1);
                persistVibeBalanceRef.current?.();
              }
              toast(`${ev.record ? "🏆 New record" : "🏁 Finished"}: Crooked Street in ${ev.time.toFixed(1)} s`, {
                description: (ev.penalties ? `Including +${ev.penalties * 3} s off the bricks. ` : "") + (ev.record ? "Your best yet." : `Your best is ${ev.best.toFixed(1)} s.`) + (ev.pay ? ` +${ev.pay} ✦` : ""),
              });
            } else if (ev.type === "dashFail") toast("🌸 Crooked Street Dash", { description: ev.reason });
          }
        }
        {
          // The Wilds: the star shaft carries you to the capstone.
          const wl = wilds.update(dt, player.position, { night: !isDayLook(citySky.get()) });
          if (wl) {
            player.position.copy(wl);
            vel.set(0, 0, 0);
            onGround = true;
            peakY = wl.y;
            const cy = wilds.carryYaw();
            if (cy !== null) modelYaw = cy;
          }
        }
        {
          // Vibe Airport: aboard a Vibe Air flight your feet ride in the cabin.
          const alock = airport.update(dt, { player: player.position });
          if (alock && !lock) {
            player.position.copy(alock);
            vel.set(0, 0, 0);
            onGround = true;
            peakY = alock.y;
          }
          for (const ev of airport.events()) {
            if (ev.type === "scan") {
              toast(ev.result.extra ? "🚨 Beep beep beep" : "🛂 Beep", { description: ev.result.line });
            } else if (ev.type === "refused") toast("🛂 Gate 1", { description: ev.reason });
            else if (ev.type === "lift") toast(ev.up ? "🛗 Sky Lift: going up" : "🛗 Sky Lift: going down", { description: ev.up ? "Vibe Airport floats 40 metres over the sea. Hold on." : "Back down to the causeway." });
            else if (ev.type === "ticket") {
              soundsRef.current?.chime(2);
              toast.success(`🎫 ${ev.dest.flight} to ${ev.dest.name}`, { description: (ev.cargo ? "Cargo class, free. " : "") + "Security is through the queue, then Gate 1." });
            } else if (ev.type === "board") {
              setAirportOpen(false);
              soundsRef.current?.chime(4);
            } else if (ev.type === "takeoff") soundsRef.current?.chime(6);
            else if (ev.type === "arrived") {
              arrivalStart = 0;
              const to = ev.at.clone();
              to.y += 1.5;
              player.position.copy(to);
              vel.set(0, 0, 0);
              onGround = false;
              peakY = to.y;
              camSnap = true;
              soundsRef.current?.fanfare?.();
              toast.success(`${ev.dest.emoji} Welcome to ${ev.dest.name}`, { description: ev.dest.arrival + " The airport is one flight or one walk away." });
            }
          }
        }
        {
          // Cape Vibe: aboard the ship, or holding still for the launch camera.
          const llock = launch.update(dt, { player: player.position });
          if (llock && !lock) {
            player.position.copy(llock);
            vel.set(0, 0, 0);
            onGround = true;
            peakY = llock.y;
          }
          // The Starliner: aboard, your feet ride in its glass bubble.
          const slock = spaceport.update(dt, player.position);
          if (slock && !lock && !llock) {
            player.position.copy(slock);
            vel.set(0, 0, 0);
            onGround = true;
            peakY = slock.y;
          }
          for (const ev of spaceport.events()) {
            if (ev.type === "liftoff") {
              soundsRef.current?.chime(5);
              toast("🚀 Liftoff!", { description: ev.dest === "mars" ? "The Starliner is on its way to Mars." : "Heading home to Vibe Marina." });
            } else if (ev.type === "landed") {
              soundsRef.current?.fanfare?.();
              if (ev.dest === "mars") toast("🔴 Welcome to Mars", { description: "Mind the gremlins. The Starliner waits on the pad to fly you home." });
            }
          }
          {
            const night = !isDayLook(citySky.get());
            if (night !== spaceportNight) {
              spaceportNight = night;
              spaceport.setNight(night);
            }
          }
          for (const ev of launch.events()) {
            // Only for whoever is at Cape Vibe to watch it (Jack, Dec 5).
            const atCape = player.position.distanceTo(launch.entrance) < 300;
            if (ev.type === "liftoff") {
              if (atCape) toast("🚀 Liftoff!", { description: "Big Steel has cleared the tower at Cape Vibe." });
            } else if (ev.type === "catch") {
              soundsRef.current?.chime(5);
              if (atCape) toast("🥢 Caught!", { description: "The tower caught the booster with its chopsticks." });
            } else if (ev.type === "landed" && ev.riding) {
              soundsRef.current?.fanfare?.();
              toast("🔴 Welcome to Mars", { description: "Big Steel touched down on the red planet. Mind the gremlins." });
            }
          }
        }
        {
          // The Vibe Angels: in a jet, your feet ride along in the cockpit.
          const tmJ = touchMoveRef.current;
          const stick = Math.hypot(tmJ.x, tmJ.y) > 0.12;
          const jlock = angelJets.update(dt, {
            player: player.position,
            camera,
            input: {
              pitch: (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) + (stick ? -tmJ.y : 0),
              roll: (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0) + (stick ? tmJ.x : 0),
              burner: keys.has("ShiftLeft") || keys.has("ShiftRight") || touchJetRef.current ? 1 : 0,
              brake: keys.has("KeyQ") || keys.has("KeyB") || jetBrakeRef.current ? 1 : 0,
              fire: keys.has("KeyR") || keys.has("KeyF") || jetFireRef.current || (jetMouseFireRef.current && angelJets.flying()),
            },
          });
          if (jlock) {
            player.position.copy(jlock);
            vel.set(0, 0, 0);
            onGround = true;
            peakY = jlock.y;
          }
          for (const ev of angelJets.events()) {
            if (ev.type === "board") {
              const t = JET_TYPES[ev.kind];
              toast(`✈️ ${ev.livery ? ev.livery + " " : ""}${t.name}, cleared for takeoff`, { description: `${t.rarity}: ${t.blurb}. ` + (isTouch ? "Pull the stick back to climb, hold the jump button for the burner, hold Blasters to fire." : "W climbs, S dives, A and D bank. Shift for the burner, R or F fires the blasters, Space for smoke, E to get out.") });
            } else if (ev.type === "drone") {
              soundsRef.current?.chime(6);
              toast(`🎯 Drone down! (${ev.count})`, { description: "A target drone over the bay. It comes back in twenty seconds." });
            } else if (ev.type === "rings") {
              if (ev.phase === "start") {
                soundsRef.current?.chime(4);
                toast("🟡 Sky Rings! The clock is running", { description: "Follow the gold ring round the carrier, then back through the start ring to stop the clock." });
              } else if (ev.phase === "ring") soundsRef.current?.chime(ev.n === ev.total - 1 ? 7 : 5);
              else if (ev.phase === "off") toast("Sky Rings called off", { description: "Fly back through the gold start ring north of the carrier to try again." });
              else {
                soundsRef.current?.chime(8);
                // A finish pays a little, a new record more; a crawl pays nothing.
                const pay = ev.time > 150 ? 0 : ev.record ? 25 : 10;
                if (pay) {
                  vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + pay;
                  setVibeBalanceTick((k) => k + 1);
                  persistVibeBalanceRef.current?.();
                }
                toast(ev.record ? `🏆 New Sky Rings record: ${ev.time.toFixed(1)} s` : `🏁 Sky Rings: ${ev.time.toFixed(1)} s`, {
                  description: (ev.record ? "Your best yet." : `Your best is ${ev.best.toFixed(1)} s.`) + (pay ? ` +${pay} ✦` : ""),
                });
              }
            } else if (ev.type === "dogfight") {
              if (ev.phase === "start") {
                soundsRef.current?.chime(2);
                toast(`⚔️ Level ${ev.level}: ${ev.name}`, { description: `${ev.blurb} ${ev.hp} hits and you go down. Get on their tails and fire.` });
              } else if (ev.phase === "down") {
                soundsRef.current?.chime(6);
                toast(ev.left ? `💥 Rascal down! ${ev.left} to go` : "💥 Rascal down!");
              } else if (ev.phase === "won") {
                soundsRef.current?.chime(8);
                const pay = ev.pay;
                vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + pay;
                setVibeBalanceTick((k) => k + 1);
                persistVibeBalanceRef.current?.();
                toast(`🏆 Level ${ev.level} cleared in ${ev.time.toFixed(0)} s!`, { description: `+${pay} ✦. Press G (or Dogfight) for level ${ev.level + 1}: ${ev.next}.` });
              } else if (ev.phase === "lost") toast(`☠️ Shot down on level ${ev.level}!`, { description: `The Rascals got you. Grab another aircraft and press G in the air to try ${ev.name} again.` });
              else if (ev.phase === "off") toast("The Rascals fly home", { description: "Dogfight over. Press G (or Dogfight) in the air to call them back." });
            } else if (ev.type === "liftoff") soundsRef.current?.chime(3);
            else if (ev.type === "touchdown") {
              const onShip = player.position.z > 500;
              toast(onShip ? "🛬 Trapped on the Daybreak!" : "🛬 Touchdown", { description: isTouch ? "Hold Brake to stop, then get out." : "Hold Q to brake, E to climb out." });
            } else if (ev.type === "crash") {
              crashFx.kick(ev.style === "boing" ? 0.3 : 0.7);
              const gone = `That ${JET_TYPES[ev.kind].name} is gone. The ground crew needs ${Math.round(JET_TYPES_RESPAWN / 60)} minutes to bring up another one on that spot.`;
              toast(ev.style === "splash" ? "🌊 SPLOOSH! Into the bay!" : ev.style === "boing" ? "🤕 BOING! Boinked it." : "💥 KABOOM!", { description: gone });
            } else if (ev.type === "show" && ev.on) {
              // The Diamond is visible from the whole bay; no toast (Jack, Dec 5).
            } else if (ev.type === "exit" && ev.airborne) {
              toast("🪂 Ejected!", { description: "Chute's open. Watch your empty jet go out with a bang. Its spot on the carrier stays empty for a few minutes." });
            } else if (ev.type === "restock" && player.position.z > 500) {
              const t = JET_TYPES[ev.kind];
              toast(`🛠️ A ${t.name} is up on the flight line`, { description: `${t.rarity}. The ground crew just brought it up from the hangar.` });
            }
          }
          const out = angelJets.exitPoint();
          if (out) {
            player.position.copy(out.pos);
            vel.copy(out.vel);
            onGround = out.vel.lengthSq() === 0;
            peakY = out.pos.y;
            jetChute = out.vel.lengthSq() > 0;
            camSnap = true;
          }
          if (jetChute) {
            if (onGround) jetChute = false;
            else {
              vel.y = Math.max(vel.y, -7);
              peakY = player.position.y;
            }
          }
        }
        {
          // The Volt Roadster: in the car, your feet ride in the driver's seat.
          const tmR = touchMoveRef.current;
          const stickR = Math.hypot(tmR.x, tmR.y) > 0.12;
          const rlock = roadster.update(dt, {
            player: player.position,
            input: {
              throttle: (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) + (stickR ? -tmR.y : 0),
              steer: (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0) + (stickR ? tmR.x : 0),
              lift: keys.has("Space") || touchJetRef.current ? 1 : 0,
              sink: keys.has("KeyC") || roadsterSinkRef.current ? 1 : 0,
              boost: keys.has("ShiftLeft") || keys.has("ShiftRight") || roadsterBoostRef.current ? 1 : 0,
            },
          });
          if (rlock) {
            player.position.copy(rlock);
            vel.set(0, 0, 0);
            onGround = true;
            peakY = rlock.y;
          }
          for (const ev of roadster.events()) {
            if (ev.type === "liftoff") soundsRef.current?.chime(3);
            else if (ev.type === "bump") crashFx.kick(0.25);
            else if (ev.type === "stunt") {
              if (ev.phase === "start") soundsRef.current?.chime(6);
              else if (ev.phase === "land") { soundsRef.current?.chime(8); crashFx.kick(0.18); }
            } else if (ev.type === "run") {
              if (ev.phase === "start" || ev.phase === "step") soundsRef.current?.chime(ev.phase === "start" ? 4 : 5);
              else if (ev.phase === "done") {
                soundsRef.current?.chime(8);
                // The one toast: what you won. Everything else is on the HUD.
                if (ev.pay) {
                  vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + ev.pay;
                  setVibeBalanceTick((k) => k + 1);
                  persistVibeBalanceRef.current?.();
                }
                toast(`${ev.record ? "🏆 New record" : "🏁 Landed"}: ${ev.game === "skyway" ? "Skyway" : "Sky Courier"} in ${ev.time.toFixed(1)} s`, {
                  description: (ev.record ? "Your best yet." : `Your best is ${ev.best.toFixed(1)} s.`) + (ev.pay ? ` +${ev.pay} ✦` : ""),
                });
              }
            }
          }
          const rout = roadster.exitPoint();
          if (rout) {
            player.position.copy(rout);
            vel.set(0, 0, 0);
            onGround = false;
            peakY = rout.y;
            camSnap = true;
          }
        }
        // At the helm the camera swings in behind the bow, like a kart's.
        const fy = landmarks.followYaw() ?? abyss.followYaw();
        if (fy !== null) {
          let dyaw = fy - camYaw;
          while (dyaw > Math.PI) dyaw -= Math.PI * 2;
          while (dyaw < -Math.PI) dyaw += Math.PI * 2;
          camYaw += dyaw * Math.min(1, dt * 2.5);
        }
      }

      // ---- Story Mode: a cutscene holds the player where the scene began --
      {
        const st = story.update({ t: now / 1000, dt, player: player.position, camYaw, driving: drivingKartRef.current >= 0 });
        if (st?.lock) {
          player.position.copy(st.lock);
          vel.set(0, 0, 0);
          onGround = true;
        }
      }

      // ---- Side quests: Granny's pets, fishing, races, the Sky Sprint -----
      // Same contract as the landmarks: a quest that holds the player returns
      // where their feet go. See src/city/quests/index.ts.
      {
        const tmQ = touchMoveRef.current;
        const dk = drivingKartRef.current;
        const kq = dk >= 0 ? kartStates[dk] : null;
        const qs = quests.update({
          t: now / 1000,
          dt,
          player: player.position,
          grounded: onGround,
          busy: !!activeMountRef.current || swimming || ridingZeppelin || landmarks.holding(),
          thrusting,
          vehicle: kq ? { kind: kq.kind, x: kq.x, z: kq.z, yaw: kq.yaw, speed: kq.speed } : null,
          camYaw,
          night: questNight,
          input: {
            up: keys.has("KeyW") || keys.has("ArrowUp") || tmQ.y < -0.3,
            down: keys.has("KeyS") || keys.has("ArrowDown") || tmQ.y > 0.3,
            left: keys.has("KeyA") || keys.has("ArrowLeft") || tmQ.x < -0.3,
            right: keys.has("KeyD") || keys.has("ArrowRight") || tmQ.x > 0.3,
            jump: keys.has("Space") || touchJetRef.current,
            hold: questEHeld,
            run: keys.has("ShiftLeft") || keys.has("ShiftRight"),
          },
        });
        if (qs?.lock) {
          player.position.copy(qs.lock);
          vel.set(0, 0, 0);
          onGround = true;
          wallJumpUsed = false;
          peakY = qs.lock.y;
        }
        if (qs?.kick) vel.copy(qs.kick);
        if (qs?.face != null) {
          modelYaw = qs.face;
          modelHolder.rotation.y = modelYaw;
        }
        if (qs?.cam != null) {
          let dyaw = qs.cam - camYaw;
          while (dyaw > Math.PI) dyaw -= Math.PI * 2;
          while (dyaw < -Math.PI) dyaw += Math.PI * 2;
          camYaw += dyaw * Math.min(1, dt * 2);
        }
      }

      // Zeppelin Heist: spawn the sky coin on schedule, ride it around
      // on the deck, and pay out when someone grabs it.
      {
        const zep = skyIslands.zeppelin;
        if (!heistActive && now >= heistNextAt) {
          heistActive = true;
          heist.visible = true;
          // Announce only once per session — the golden beacon is the
          // real signal; repeat toasts read as confusing spam.
          // The golden beacon is the signal; the toast was ambient noise (Jack, Dec 5).
          if (enteredRef.current && !heistToastShown) heistToastShown = true;
        }
        if (heistActive) {
          heist.position.set(
            zep.pos.x,
            zep.pos.y + zep.deckY + 1.0 + Math.sin(now * 0.004) * 0.15,
            zep.pos.z,
          );
          heist.rotation.y = now * 0.003;
          if (player.position.distanceTo(heist.position) < 1.9) {
            heistActive = false;
            heist.visible = false;
            heistNextAt = now + HEIST_PERIOD_MS;
            const paid = pickUpVibeyCoin("city", HEIST_REWARD);
            soundsRef.current?.fanfare?.();
            toast.success(paid > 0 ? `+${paid} Vibey Coins, Zeppelin Heist!` : "Zeppelin Heist!", {
              description: paid > 0
                ? "You caught the sky coin. Another lands in a few minutes."
                : "You caught the sky coin. Vibe City's coins are spent for today, more tomorrow.",
            });
          }
        }
      }

      // THE GETAWAY: launch the chase on schedule, drive the lap, and
      // settle the outcome (rammed → loot recovered, timer → escaped).
      {
        // The heist happens on the CITY streets, so it only starts when
        // you are actually down there to see it. Announcing a car chase
        // to someone standing on the moon is just a popup.
        const p = player.position;
        const inCity =
          p.y < 40 &&
          Math.hypot(p.x, p.z) < 220 &&
          Math.hypot(p.x - ISLAND_X, p.z - ISLAND_Z) > 90;
        if (!inCity) {
          // Hold the timer while you're away rather than letting it come
          // due elsewhere and fire the moment you land back downtown.
          chaseNextAt = Math.max(chaseNextAt, now + 45_000);
        }
        if (inCity && !heistChase.isActive() && now >= chaseNextAt) {
          heistChase.start(now);
          setHeistChaseOn(true);
          // The HEIST chip says it; a toast on top was a second pop-up for the
          // same thing, wherever you were (Jack, Dec 5).
          chaseAnnounced = true;
        }
        weather.update(dt, player.position);
        {
          // Under a roof the flakes and the rain stay outside.
          const indoors = arcade.contains(player.position) || hideouts.contains(player.position) || cinema.contains(player.position) || opera.contains(player.position) || gallery.contains(player.position) || lifeStar.inside() || blueprint.roofed();
          /* Under the sea the snow and the rain stay up top too. They ride a
             box round the player, so a diver in Christmas mode swam through a
             blizzard of white points thirty metres down (Jack, Dec 2). One
             frame late, from the previous frame's camera, which is invisible. */
          const wet = underwater.submerged();
          weather.group.visible = !indoors && !wet;
          christmas.setIndoors(indoors || wet);
        }
        {
          const wk = weather.get();
          wetStreets.update(dt, wk === "rain" || wk === "storm");
          neon.setWet(wetStreets.wetness());
          neon.update(dt);
          birds.update(dt, player.position);
          bay.update(dt);
          snowPlay.update(dt, {
            me: player.position,
            // No snowballs underwater, swimming, on a ride or in a seat (Jack, Dec 4).
            free:
              drivingKartRef.current < 0 && !activeMountRef.current && ridingBad === null && !riding && !swinging && !snowPlay.sled.active() &&
              !swimming && !underwater.submerged() && !zooRiding && !circusRiding && !partyBus.riding() && !vibeHill.riding() && !cinemaSeatedRef.current,
            snowy: snowCover.depth() > 0.3 || snowWar.inZone(player.position),
            /* The Press Z hint only where there is snow under your feet: not
               mid-air, not on the carrier's or the ferry's deck, not indoors
               (Jack, Dec 5). Throwing itself is unchanged. */
            onSnow:
              snowWar.inZone(player.position) ||
              (snowCover.depth() > 0.3 &&
                !lifeStar.inside() &&
                onGround &&
                !(Math.abs(player.position.x - CARRIER.x) < CARRIER.half + 4 && player.position.z > CARRIER.bow - 10 && player.position.z < CARRIER.stern + 10 && player.position.y > CARRIER.top - 4) &&
                !bay.ferry.info(player.position).aboard &&
                !(arcade.contains(player.position) || hideouts.contains(player.position) || cinema.contains(player.position) || opera.contains(player.position) || gallery.contains(player.position))),
            name: localStorage.getItem("city.playerName") ?? "pilot",
          });
          {
            let peers = 0;
            mpRef.current?.forEachPeer(() => {
              peers++;
            });
            snowWar.update(dt, { me: player.position, nowMs: Date.now(), peers });
          }
          buildSites.update(dt, camera.position);
          bureau.update(dt, {
            me: player.position,
            nowMs: Date.now(),
            ripping: (questEHeld || bureauRipRef.current) && drivingKartRef.current < 0,
            name: localStorage.getItem("city.playerName") ?? "Somebody",
          });
          {
            const ob = bureau.obstacles();
            if (ob.length || bureauBraking) district.traffic.brakeFor(ob, "bureau");
            bureauBraking = ob.length > 0;
          }
          {
            // The Nightly Show: on a launch night Big Steel flies on the
            // shared clock, the same second on every copy.
            const nc = nightly.update(Date.now(), player.position);
            if (nc.kind === "launch" && nc.phase === "show" && nc.def.launchAt !== undefined) launch.showSync(nc.t - nc.def.launchAt);
          }
          if (touchSnowRef.current) snowThrowRef.current?.();
          hotDogsRef.current?.update(dt, now * 0.001, player.position);
          shopsRef.current?.update(dt, player.position, modelYaw);
          graffiti.update(dt);
          war.update(dt, player.position);
          folk.update(dt, player.position);
          {
            const n = folk.near();
            if (n !== folkNearRef.current) {
              folkNearRef.current = n;
              setFolkNear(n);
            }
            // Walking off ends the conversation.
            const o = folkOpenRef.current;
            if (o && !n) {
              const w = folk.where().find((p) => p.id === o.id);
              if (!w || Math.hypot(w.x - player.position.x, w.z - player.position.z) > 7) {
                folkOpenRef.current = null;
                setFolkOpen(null);
                folk.engage(null);
              }
            }
          }
          skyFade.update(underwater.submerged());
          citySky.update(dt, camera.position);
          nightSky.update(dt, camera);
          skyAnchor.position.copy(camera.position);
        }
        {
          const di = drivingKartRef.current;
          const dk = di >= 0 ? kartStates[di] : null;
          // First person on foot: the guns fire where you look.
          if (camModeRef.current === "first" && !dk && !activeMountRef.current && ridingBad === null) {
            modelYaw = camYaw + Math.PI;
          }
          monolith.update(dt);
          mayhem.update(dt, {
            player: player.position,
            ear: camera.position,
            yaw: modelYaw,
            driving: dk ? { x: dk.x, y: dk.y, z: dk.z, yaw: dk.yaw, speed: dk.speed } : null,
            inCity,
            heist: heistChase.isActive() ? heistChase.pos() : null,
            firing: enteredRef.current && !cinemaSeatedRef.current && !jetsRef.current?.flying() && !roadster.driving() && !abyss.piloting() && (keys.has("KeyR") || keys.has("KeyQ") || touchFireRef.current),
            throwing: enteredRef.current && !cinemaSeatedRef.current && !roadster.driving() && !abyss.piloting() && (keys.has("KeyX") || touchThrowRef.current),
            grounded: onGround && knockdown <= 0 && !activeMountRef.current,
            riding: ridingBad,
            gunner: ridingBad !== null && gunner,
          });
          royale.update(dt, { me: player.position, grounded: onGround, driving: !!dk });
          if (ridingBad !== null) {
            const s = mayhem.seat(ridingBad);
            if (s && gunner) {
              const g = gunnerSeat(s);
              player.position.set(g.x, g.y, g.z);
            } else if (s) player.position.set(s.x, s.y, s.z);
            else {
              // His car went up with you on it.
              ridingBad = null;
              gunner = false;
              vel.set((Math.random() - 0.5) * 8, 9, (Math.random() - 0.5) * 8);
              onGround = false;
            }
          }
          const hq = mayhem.hideout();
          const pp = player.position;
          atHideout = !!hq && drivingKartRef.current < 0 && ridingBad === null &&
            Math.hypot(pp.x - hq[0], pp.z - hq[2]) < 3.2 && Math.abs(pp.y - hq[1]) < 2.5;
          nearRideButton = ridingBad === null && drivingKartRef.current < 0 && !activeMountRef.current &&
            Math.hypot(pp.x - RIDE_BUTTON[0], pp.z - RIDE_BUTTON[2]) < 2.6 && pp.y < 3;
          {
            const ru = roadster.ui(pp);
            setRoadsterUi((prev) => (sameRoadsterUi(prev, ru) ? prev : ru));
          }
          {
            const fu = flipper.ui(pp);
            setFlipperUi((prev) => (sameFlipperUi(prev, fu) ? prev : fu));
          }
          {
            const ju = angelJets.ui(pp);
            setJetUi((prev) =>
              prev && prev.near === ju.near && prev.flying === ju.flying && prev.rolling === ju.rolling &&
              Math.abs(prev.speed - ju.speed) < 3 && Math.abs(prev.alt - ju.alt) < 20 && prev.smoke === ju.smoke && prev.burner === ju.burner &&
              prev.tender === ju.tender && prev.showOn === ju.showOn &&
              prev.nearJet?.name === ju.nearJet?.name && prev.nearJet?.livery === ju.nearJet?.livery && prev.restockIn === ju.restockIn && prev.jetName === ju.jetName &&
              prev.wrecked === ju.wrecked && Math.abs(prev.eject - ju.eject) < 0.05 && prev.ejectHint === ju.ejectHint && Math.abs(prev.fade - ju.fade) < 0.04 && (prev.fade > 0) === (ju.fade > 0) &&
              prev.rings?.passed === ju.rings?.passed && prev.dogfight?.hp === ju.dogfight?.hp && prev.dogfight?.left === ju.dogfight?.left && prev.dogfight?.boss?.hp === ju.dogfight?.boss?.hp && prev.dogLevel.n === ju.dogLevel.n && prev.dogLevel.unlocked === ju.dogLevel.unlocked && Math.abs((prev.rings?.time ?? 0) - (ju.rings?.time ?? 0)) < 0.1
                ? prev
                : ju,
            );
          }
          {
            const au = airport.ui(pp);
            airportCanActRef.current = drivingKartRef.current < 0 && !activeMountRef.current && !!au.spot;
            setAirportUi((prev) =>
              prev && prev.here === au.here && prev.spot === au.spot && prev.cleared === au.cleared &&
              prev.ticket?.dest === au.ticket?.dest && prev.ticket?.cargo === au.ticket?.cargo &&
              prev.flight?.headline === au.flight?.headline && prev.flight?.caption === au.flight?.caption &&
              prev.flight?.phase === au.flight?.phase && Math.abs((prev.flight?.fade ?? 0) - (au.flight?.fade ?? 0)) < 0.04 &&
              !!prev.flight === !!au.flight
                ? prev
                : au,
            );
          }
          {
            const su = spaceport.ui(pp);
            setSpaceportUi((prev) =>
              prev && prev.near === su.near && prev.riding === su.riding && prev.headline === su.headline && prev.caption === su.caption ? prev : su,
            );
          }
          {
            const lu = launch.ui(pp);
            setLaunchUi((prev) =>
              prev && prev.near === lu.near && prev.watching === lu.watching && prev.headline === lu.headline &&
              prev.caption === lu.caption && prev.cine === lu.cine && prev.riding === lu.riding
                ? prev
                : lu,
            );
          }
          {
            const gu = golf.ui(pp);
            setGolfUi((prev) =>
              prev && prev.playing === gu.playing && prev.hole === gu.hole && prev.strokes === gu.strokes &&
              Math.abs(prev.power - gu.power) < 0.02 && prev.rolling === gu.rolling && prev.done === gu.done &&
              prev.tee?.hole === gu.tee?.hole
                ? prev
                : gu,
            );
          }
          {
            const nk = drivingKartRef.current < 0 && !activeMountRef.current && race.nearKiosk(pp);
            if (nk !== nearRaceKioskRef.current) {
              nearRaceKioskRef.current = nk;
              setNearRaceKiosk(nk);
            }
            const ru = race.ui();
            setRaceUi((prev) =>
              prev && prev.phase === ru.phase && prev.count === ru.count && prev.lap === ru.lap && prev.place === ru.place &&
              Math.abs(prev.time - ru.time) < 0.05 && Math.abs(prev.nextGateDist - ru.nextGateDist) < 1 && prev.result === ru.result
                ? prev
                : ru,
            );
          }
          {
            const st = drivingKartRef.current < 0 && !activeMountRef.current ? arcade.nearest(pp) : null;
            if (st !== arcadeStationRef.current) {
              arcadeStationRef.current = st;
              setArcadeStation(st);
            }
            const atShow = concert.near(pp);
            const np = atShow ? concert.nowPlaying() : null;
            setConcertNow((prev) =>
              prev === np || (prev && np && prev.title === np.title && prev.section === np.section && prev.inBreak === np.inBreak && prev.soloing === np.soloing && Math.round(prev.nextIn) === Math.round(np.nextIn))
                ? prev
                : np,
            );
            const staged = drivingKartRef.current < 0 && !activeMountRef.current && concert.onStage(pp);
            if (staged !== onConcertStageRef.current) {
              onConcertStageRef.current = staged;
              setOnConcertStage(staged);
            }
            {
              const cu = cinema.ui();
              cinemaCanSitRef.current = drivingKartRef.current < 0 && !activeMountRef.current && (cu.canSit || cu.seated);
              const show = cu.inside ? cu : null;
              setCinemaUi((prev) =>
                prev === show || (prev && show && prev.title === show.title && prev.seated === show.seated && prev.canSit === show.canSit &&
                  prev.inAuditorium === show.inAuditorium && prev.intermission === show.intermission && prev.needsTap === show.needsTap &&
                  prev.key === show.key && prev.picked === show.picked && prev.paused === show.paused && prev.canPause === show.canPause && prev.nextEp?.key === show.nextEp?.key && Math.ceil(prev.endCard) === Math.ceil(show.endCard) && prev.floor === show.floor && prev.by === show.by && prev.other.title === show.other.title &&
                  Math.floor(prev.at) === Math.floor(show.at) && Math.floor(prev.nextIn) === Math.floor(show.nextIn))
                  ? prev
                  : show,
              );
            }
            {
              const mu = metro.ui();
              metroCanActRef.current = drivingKartRef.current < 0 && !activeMountRef.current && !!mu.action;
              const show = mu.place || mu.riding || mu.watching || mu.toast || mu.action ? mu : null;
              setMetroUi((prev) =>
                prev === show || (prev && show && prev.place === show.place && prev.toast === show.toast && prev.boards.join() === show.boards.join() &&
                  prev.action?.label === show.action?.label && prev.riding?.secs === show.riding?.secs && prev.riding?.to === show.riding?.to &&
                  prev.watching?.label === show.watching?.label)
                  ? prev
                  : show,
              );
            }
            {
              const hu = vibeHill.ui(player.position);
              hillCanActRef.current = drivingKartRef.current < 0 && !activeMountRef.current && (!!hu.canBoard || !!hu.riding || hu.canDash);
              const show = hu.near && (hu.canBoard || hu.riding || hu.canDash || hu.dash) ? hu : null;
              setHillUi((prev) => (sameCableUi(prev, show) ? prev : show));
            }
            {
              const bu = partyBus.ui(player.position);
              busCanActRef.current = drivingKartRef.current < 0 && !activeMountRef.current && (bu.canBoard || bu.riding);
              const show = bu.canBoard || bu.riding || bu.guide ? bu : null;
              setBusUi((prev) =>
                prev === show || (prev && show && prev.canBoard === show.canBoard && prev.riding === show.riding && prev.at === show.at &&
                  prev.next === show.next && prev.secs === show.secs && prev.guide === show.guide)
                  ? prev
                  : show,
              );
            }
            {
              const pu = placida.ui();
              placidaCanActRef.current = drivingKartRef.current < 0 && !activeMountRef.current && !!pu.action;
              const show = pu.near || pu.toast || pu.boat ? pu : null;
              setPlacidaUi((prev) =>
                prev === show || (prev && show && prev.near === show.near && prev.toast === show.toast && prev.announcement === show.announcement &&
                  prev.action?.kind === show.action?.kind && prev.onIsland === show.onIsland &&
                  (prev.hunt ? `${prev.hunt.found}|${prev.hunt.clue}` : "") === (show.hunt ? `${show.hunt.found}|${show.hunt.clue}` : "") &&
                  (prev.boat ? `${prev.boat.at}|${Math.ceil(prev.boat.eta)}|${prev.boat.aboard}|${prev.boat.heading}` : "") ===
                    (show.boat ? `${show.boat.at}|${Math.ceil(show.boat.eta)}|${show.boat.aboard}|${show.boat.heading}` : ""))
                  ? prev
                  : show,
              );
            }
            {
              const au = ashram.ui();
              ashramCanActRef.current = drivingKartRef.current < 0 && !activeMountRef.current && (!!au.action || !!au.session);
              const show = au.near || au.session || au.toast ? au : null;
              setAshramUi((prev) =>
                prev === show || (prev && show && prev.near === show.near && prev.toast === show.toast && prev.stats === show.stats &&
                  prev.needsTap === show.needsTap && prev.action?.kind === show.action?.kind && !prev.session && !show.session)
                  ? prev
                  : show,
              );
            }
            {
              const ou = opera.ui();
              operaCanSitRef.current = drivingKartRef.current < 0 && !activeMountRef.current && (ou.canSit || ou.seated);
              {
                const free = drivingKartRef.current < 0 && !activeMountRef.current && !cinemaCanSitRef.current && !operaCanSitRef.current && !ashramCanActRef.current && !metroCanActRef.current && !placidaCanActRef.current;
                const near = free && !benchSeat && !!findBench(cityBenches, pp, camYaw + Math.PI);
                const show = benchSeat ? "seated" : near ? "near" : null;
                benchCanSitRef.current = !!show;
                setBenchUi((prev) => (prev === show ? prev : show));
              }
              const show = ou.inside ? ou : null;
              setOperaUi((prev) =>
                prev === show || (prev && show && prev.title === show.title && prev.seated === show.seated && prev.canSit === show.canSit &&
                  prev.applause === show.applause && prev.needsTap === show.needsTap && Math.floor(prev.at) === Math.floor(show.at))
                  ? prev
                  : show,
              );
            }
            const inHall = arcade.contains(pp);
            if (inHall !== inArcadeHallRef.current) {
              inArcadeHallRef.current = inHall;
              setInArcadeHall(inHall);
            }
          }
          nearBadNow = null;
          if (ridingBad === null && drivingKartRef.current < 0 && !activeMountRef.current) {
            for (const b of mayhem.bads()) {
              if (!b.boarding && Math.hypot(pp.x - b.x, pp.z - b.z) < 4.5 && Math.abs(pp.y - b.y) < 4) {
                nearBadNow = b.id;
                break;
              }
            }
          }
          squadApi?.update(dt, {
            player: player.position,
            yaw: modelYaw,
            driving: dk ? { x: dk.x, y: dk.y, z: dk.z, yaw: dk.yaw, speed: dk.speed } : null,
            airborne: !onGround || Boolean(activeMountRef.current),
          });
        }
        const mowing = drivingKartRef.current >= 0 && kartStates[drivingKartRef.current].kind === "mower";
        const chaseEv = heistChase.update(dt, now, player.position, mowing);
        if (heistChase.shredding()) {
          const kp = heistChase.pos();
          shredFx(kp.x, kp.y, kp.z, Math.random() - 0.5, Math.random() - 0.5);
          crashFx.debris(kp.x, kp.y + 0.6, kp.z, 6, 0x31161f, 7);
          crashFx.kick(0.1);
        }
        if (chaseEv) {
          // How it ended is only news to somebody who was chasing it.
          const chaseNear = Math.hypot(player.position.x - heistChase.pos().x, player.position.z - heistChase.pos().z) < 140;
          setHeistChaseOn(false);
          chaseNextAt = now + CHASE_PERIOD_MS;
          if (chaseEv === "caught") {
            vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + CHASE_REWARD;
            setVibeBalanceTick((n) => n + 1);
            persistVibeBalanceRef.current?.();
            soundsRef.current?.fanfare?.();
            toast.success(`💰 Heist foiled! +${CHASE_REWARD} ✦`, {
              description: "You rammed the getaway kart and recovered the loot. The gremlin respects it.",
            });
          } else if (chaseEv === "busted") {
            crashFx.explode(heistChase.pos().x, 0.8, heistChase.pos().z, 0.9, 0x31161f);
            if (enteredRef.current && chaseNear) {
              toast("🚓 The police got the getaway kart", {
                description: "They rammed it off the road before you did. Beat them to it next time.",
              });
            }
          } else if (enteredRef.current && chaseNear) {
            toast("🚁 The getaway kart escaped…", {
              description: "The gremlin vanished into an alley with the loot. It'll be back.",
            });
          }
        }
      }

      // The $VIBE emblem over the shop spins slowly and bobs — and a
      // click winds up one of three party tricks (pulse / barrel roll /
      // confetti), cousin to the emblem on /coin.
      if (vibeEmblem) {
        let spinMul = 1;
        let extraX = 0;
        let scl = 1;
        if (emblemAnim) {
          const dur = emblemAnim.kind === 1 ? 1600 : 850;
          const k = (now - emblemAnim.start) / dur;
          if (k >= 1) {
            emblemAnim = null;
          } else if (emblemAnim.kind === 0) {
            scl = 1 + Math.sin(k * Math.PI) * 1.1; // balloon and snap back
            spinMul = 8;
          } else if (emblemAnim.kind === 1) {
            const e2 = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
            extraX = e2 * Math.PI * 2; // full barrel roll
            spinMul = 6;
          } else {
            spinMul = 10; // confetti frenzy spin
            scl = 1 + Math.sin(k * Math.PI * 6) * 0.08;
          }
        }
        vibeEmblem.rotation.y += dt * 0.6 * spinMul;
        vibeEmblem.rotation.x = extraX;
        vibeEmblem.scale.setScalar(scl);
        vibeEmblem.position.y = VIBE_EMBLEM_Y + Math.sin(now * 0.0014) * 0.12;
      }
      for (let i = emblemSparks.length - 1; i >= 0; i--) {
        const sp = emblemSparks[i];
        const age = (now - sp.born) / 1400;
        if (age >= 1) {
          scene.remove(sp.s);
          (sp.s.material as THREE.SpriteMaterial).dispose();
          emblemSparks.splice(i, 1);
          continue;
        }
        sp.vy -= 9 * dt;
        sp.s.position.x += sp.vx * dt;
        sp.s.position.y += sp.vy * dt;
        sp.s.position.z += sp.vz * dt;
        (sp.s.material as THREE.SpriteMaterial).opacity = 1 - age;
      }

      // Cloud Kingdom: the launch trampoline yeets grounded players
      // skyward; golden rings collect on touch.
      cloudKingdom.update(dt, now);
      {
        const pp = player.position;
        if (
          onGround &&
          Math.hypot(pp.x - cloudKingdom.launchPad.x, pp.z - cloudKingdom.launchPad.z) < 2.2 &&
          Math.abs(pp.y - cloudKingdom.launchPad.y) < 3
        ) {
          // Straight up + a drift toward the kingdom's center so the
          // arc delivers you onto the big arrival cloud.
          vel.y = 82;
          const ldx = ISLAND_X - pp.x;
          const ldz = ISLAND_Z - pp.z;
          const llen = Math.hypot(ldx, ldz) || 1;
          vel.x = (ldx / llen) * 7;
          vel.z = (ldz / llen) * 7;
          onGround = false;
          superBounceUntil = now + 4200; // covers the whole 3.4s ascent
          peakY = pp.y;
          cloudKingdom.squashPad();
          cloudKingdom.startRun(now);
          soundsRef.current?.chime(8);
          toast("☁️ Cloud Climb! The clock is running.", {
            description: "Bounce cloud to cloud, grab the golden rings, and touch the crown on top.",
          });
        }
        const run = cloudKingdom.tickRun(now, pp);
        if (run) {
          if (run.finished) {
            const coins = 10 + run.rings * 2 + (run.rings === 9 ? 10 : 0) + (run.best ? 10 : 0);
            vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + coins;
            setVibeBalanceTick((n) => n + 1);
            persistVibeBalanceRef.current?.();
            soundsRef.current?.fanfare?.();
            const secs = run.time.toFixed(1);
            toast.success(`👑 Crowned in ${secs} s! +${coins} ✦`, {
              description: `${run.rings} of 9 rings.${run.best ? " A new best on this device." : run.bestTime ? ` Your best is ${run.bestTime.toFixed(1)} s.` : ""}`,
            });
          } else {
            toast(`☁️ You fell from the clouds with ${run.rings} of 9 rings.`, {
              description: "The trampoline by the lawn sends you back up for another go.",
            });
          }
        }
        const remaining = run ? null : cloudKingdom.tryCollect(pp);
        if (remaining !== null) {
          if (remaining === 0 && !cloudKingdom.hudLine()) {
            vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + 30;
            setVibeBalanceTick((n) => n + 1);
            persistVibeBalanceRef.current?.();
            soundsRef.current?.fanfare?.();
            toast.success("👑 All nine rings! +30 ✦", {
              description: "The Cloud Kingdom crowns you. Rings return in a bit.",
            });
          } else {
            soundsRef.current?.chime(5);
          }
        }
      }

      /**
       * Water check for every vehicle, not just the one being driven.
       *
       * Hop out mid-plunge and the car has to carry on going down without
       * you — otherwise abandoning it at the waterline leaves a kart bobbing
       * on the surface, which is the exact thing this replaced.
       */
      for (let i = 0; i < kartStates.length; i++) sinkTick(kartStates[i], i, dt);

      /*
       * Wrecks and hurt engines.
       *
       * A wreck has nobody driving it, so the driving physics above never
       * touch it: it gets its own gravity here, flips over onto its roof,
       * burns, and once you are out of sight of it goes home good as new. A
       * working vehicle that has taken a beating smokes, and then burns,
       * from the engine — which is the warning that the next hit is the one.
       */
      for (let i = 0; i < kartStates.length; i++) {
        const k = kartStates[i];
        if (k.ride >= 0 && k.wreck === 0) {
          const ds = distress(k.hp);
          if (ds.smoke > 0) {
            crashFx.smoulder(dt, k.x + Math.sin(k.yaw) * 1.6, k.y + 1.3, k.z + Math.cos(k.yaw) * 1.6, ds.smoke, ds.fire);
          }
          continue;
        }
        if (!k.mesh) continue;
        if (k.wreck > 0) {
          k.wreck += dt;
          if (k.sink === 0) {
            const sup = supportHeightAt(k.x, k.z, k.y + 1.2);
            k.x += Math.sin(k.yaw) * k.speed * dt;
            k.z += Math.cos(k.yaw) * k.speed * dt;
            if (k.y <= sup + 0.05 && k.vy <= 0) {
              k.y = sup;
              k.vy = 0;
              k.speed *= Math.pow(0.02, dt);
            } else {
              k.vy = Math.max(k.vy - GRAVITY * dt, -MAX_FALL);
              k.y += k.vy * dt;
              if (k.y < sup) {
                k.y = sup;
                k.vy = k.vy < -4 ? -k.vy * 0.25 : 0;
              }
            }
          }
          // End over end in the air, settling onto its roof.
          k.flip += (Math.PI - k.flip) * (1 - Math.pow(k.vy !== 0 ? 0.25 : 0.01, dt));
          if (k.wreck < 20) {
            crashFx.smoulder(dt, k.x, k.y + 0.6, k.z, k.wreck < 10 ? 1 : 0.5, k.wreck < 9 ? 0.9 : 0);
          }
          const watcher = Math.hypot(player.position.x - k.x, player.position.z - k.z);
          if (k.wreck > 9 && (watcher > 28 || k.wreck > 30) && k.home) {
            k.wreck = 0;
            k.hp = MAX_HEALTH;
            k.flip = 0;
            k.speed = 0;
            k.vy = 0;
            k.sink = 0;
            k.wet = false;
            kartPitchNow[i] = 0;
            k.x = k.home.x;
            k.y = k.home.y;
            k.z = k.home.z;
            k.yaw = k.home.yaw;
            scorch(k.mesh.group, false);
          }
        } else {
          const ds = distress(k.hp);
          if (ds.smoke > 0) {
            const up = k.kind === "monster" ? 2.6 : k.kind === "comet" ? 0.8 : 0.9;
            const fwd = k.kind === "monster" ? 1.6 : k.kind === "comet" ? -1.6 : 1.0;
            crashFx.smoulder(
              dt, k.x + Math.sin(k.yaw) * fwd, k.y + up, k.z + Math.cos(k.yaw) * fwd,
              ds.smoke, ds.fire,
            );
          }
          // The Comet's afterburner, on Shift at speed.
          if (k.kind === "comet" && drivingKartRef.current === i && k.speed > 26 &&
            (keys.has("ShiftLeft") || keys.has("ShiftRight"))) {
            const fx = Math.sin(k.yaw);
            const fz = Math.cos(k.yaw);
            for (const side of [-0.35, 0.35]) {
              crashFx.afterburn(
                dt, k.x - fx * 2.45 + fz * side, k.y + 0.42, k.z - fz * 2.45 - fx * side,
                fx, fz, 45,
              );
            }
          }
        }
        if (k.kind === "comet") {
          cometBeacon.position.set(k.x, k.y, k.z);
          cometBeacon.visible = k.wreck === 0 && drivingKartRef.current !== i;
        }
        if (k.kind === "mower") {
          if (drivingKartRef.current === i && !mowerRidden) {
            mowerRidden = true;
            try {
              localStorage.setItem("vibe.city.mowerRidden", "1");
            } catch {
              /* private window */
            }
          }
          mowerBeacon.position.set(k.x, k.y, k.z);
          mowerBeacon.visible = !mowerRidden && k.wreck === 0 && drivingKartRef.current !== i;
        }
      }

      // Bots' wrecks burn, and a bot that has lost it lays down tyre smoke.
      for (const b of district.traffic.burning()) {
        if (Math.hypot(b.x - player.position.x, b.z - player.position.z) > 140) continue;
        crashFx.smoulder(dt, b.x, b.y + 1.1, b.z, b.age < 8 ? 0.9 : 0.45, b.age < 6 ? 0.8 : 0);
      }
      for (const sk of district.traffic.skidding()) {
        if (sk.speed > 4) crashFx.tyreSmoke(dt, sk.x, sk.z, 26);
      }

      // Sync kart meshes; spin wheels + steer the front axle on the
      // driven one. Parked karts idle with a faint underglow.
      for (let i = 0; i < kartStates.length; i++) {
        const k = kartStates[i];
        if (k.ride >= 0) {
          // A commandeered city car: the fleet still draws it, we just say
          // where. Its wheels and body come from src/city/traffic.ts.
          /*
           * `+ π` is the whole handshake between two forward conventions.
           * City's kart physics drives toward (sin yaw, cos yaw) — +Z forward,
           * inherited from `karts.ts`. The Vibe Kart model is −Z forward. Pass
           * the raw yaw and the car drives perfectly, backwards.
           */
          district.traffic.drive(
            k.ride, k.x, k.y - k.wade, k.z, k.yaw + Math.PI,
            // Sign flips with the `+ π`: the car model faces the other way, so
            // the nose-down it needs is the tail-down of the kart convention.
            -kartPitchNow[i], k.sink > 0 ? k.roll : 0,
          );
          continue;
        }
        if (!k.mesh) continue;
        // A wreck on its roof is lifted by its own height, or it would be
        // upside down half under the road.
        const lift = k.flip ? (1 - Math.cos(k.flip)) * 0.5 * (VEHICLES[k.kind].seat + 0.55) : 0;
        k.mesh.group.position.set(k.x, k.y + lift - k.wade, k.z);
        // YXZ so the yaw stays a heading and the pitch tips the nose, rather
        // than the default XYZ applying the roll before the pitch and turning
        // a listing car into a corkscrew.
        k.mesh.group.rotation.set(kartPitchNow[i] + k.flip, k.yaw, k.sink > 0 ? k.roll : 0, "YXZ");
        if (drivingKartRef.current === i) {
          for (const w of k.mesh.wheels) w.rotateY((k.speed * dt) / VEHICLES[k.kind].wheelR);
          for (const p of k.mesh.frontPivots) p.rotation.y = -k.steer * 0.42;
          if (k.kind === "mower") {
            const bl = k.mesh.group.getObjectByName("blade");
            if (bl) bl.rotation.y += dt * 60;
          }
          (k.mesh.glow.material as THREE.MeshBasicMaterial).opacity =
            0.3 + Math.min(0.25, Math.abs(k.speed) / 60);
        }
        // The electrics drown. Also removes a real artifact: the underglow is
        // a flat bright quad under the chassis, invisible while the kart is
        // level on a road and, once it noses over in the water, a hard-edged
        // white parallelogram sticking out from under the car.
        if (k.sink > 0) {
          (k.mesh.glow.material as THREE.MeshBasicMaterial).opacity =
            Math.max(0, 0.3 - k.sink * 0.5);
        }
      }

      // ---- Gremlin Hunt: stomp + bite collisions ---------------------
      // Only run while you're actually on Mars (cheap distance check
      // first). Stomping bounces you, biting costs a heart and pushes
      // you back. Hearts/timer live in React state.
      {
        const onMarsTick =
          Math.hypot(pos.x - MARS_X, pos.z - MARS_Z) < 70 &&
          pos.y > MARS_TOP - 30;
        if (onMarsTick) {
          if (marsInvulnRef.current > 0) marsInvulnRef.current -= dt;
          if (marsGameRef.current.running) {
            // Advance the timer; we throttle React updates to ~10/sec.
            const prev = marsGameRef.current.runMs;
            const nextMs = prev + dt * 1000;
            marsGameRef.current.runMs = nextMs;
            if (Math.floor(nextMs / 100) !== Math.floor(prev / 100)) {
              setMarsGame((g) => (g.running ? { ...g, runMs: nextMs } : g));
            }
          }
          const ev = marsWorld.processPlayer({ pos, velY: vel.y }, dt, now);
          if (ev.stomps > 0) {
            vel.y = 12; // satisfying little bounce off the splat
            soundsRef.current?.chime?.(3 + ev.stomps);
          }
          if (ev.hit && marsInvulnRef.current <= 0) {
            marsInvulnRef.current = 1.2;
            // Knockback away from the pad center.
            const dx = pos.x - MARS_X;
            const dz = pos.z - MARS_Z;
            const d = Math.hypot(dx, dz) || 1;
            vel.x = (dx / d) * 10;
            vel.z = (dz / d) * 10;
            vel.y = 8;
            soundsRef.current?.thud?.(0.5);
            setMarsGame((g) => {
              const hearts = Math.max(0, g.hearts - 1);
              if (hearts === 0) {
                // Game over → respawn gremlins, reset everything.
                marsWorld.resetGremlins();
                return {
                  ...g,
                  hearts: MARS_MAX_HEARTS,
                  runMs: 0,
                  running: false,
                  cleared: false,
                };
              }
              return { ...g, hearts };
            });
          }
        }
      }

      // ---- Gremlin Mines: same loop as Mars, plus a 3-stomp boss ----
      // The clan and the boss only hunt a player who is actually down
      // here, so the cavern is told where you are — or that you are not.
      const inMinesNow = undergroundWorld.isInside(pos);
      undergroundWorld.update(dt, now, inMinesNow ? pos : null);
      // Spin the two surface portals so they read as alive.
      for (const np of ninjaPortals) {
        const r = (np as unknown as { __ring?: THREE.Mesh }).__ring;
        const sw = (np as unknown as { __swirl?: THREE.Mesh }).__swirl;
        if (r) r.rotation.z += dt * 1.2;
        if (sw) sw.rotation.z -= dt * 2.2;
      }
      // Detect underground transitions so jetpack toggles cleanly.
      const insideNow = inMinesNow;
      if (insideNow !== undergroundActiveRef.current) {
        undergroundActiveRef.current = insideNow;
        setUnderground(insideNow);
      }

      // ---- Void safety net ---------------------------------------------
      if (voidNet.cooldown > 0) voidNet.cooldown -= dt;
      if (voidNet.cooldown <= 0 && !insideNow && !club.contains(pos)) {
        /**
         * Falling out of the world, and the one place that is just deep water.
         *
         * Below −25 metres used to mean something had gone wrong: there was no
         * geometry down there and the safety net caught you and put you back
         * in the plaza. The trench is eighty metres of somewhere you are meant
         * to be — so without this exemption the net fires at −25, every time,
         * and the realm is unreachable by the exact mechanism that exists to
         * stop the world losing you.
         */
        const fellOutOfWorld = pos.y < -25 && !trench.inside(pos.x, pos.z) && !abyss.inside(pos.x, pos.z) && !abyss.piloting() && !abyss.air(pos) && !metro.below(pos) && !dude.inHolo(pos);
        if (fellOutOfWorld) {
          voidNet.cooldown = 2.5;
          pos.set(ISLAND_X + SPAWN.x, ISLAND_TOP + 0.4, ISLAND_Z + SPAWN.z);
          vel.set(0, 0, 0);
          onGround = false;
          peakY = pos.y;
          wallJumpUsed = false;
        }
      }

      if (insideNow) {
        // Keep the player inside the cavern disc so they can't walk
        // off the floor and get yanked up to the surface street.
        const CAVE_R = 66; // a few metres inside FLOOR_R (70) in underground.ts
        const dxC = pos.x - UNDER_X;
        const dzC = pos.z - UNDER_Z;
        const dC = Math.hypot(dxC, dzC);
        if (dC > CAVE_R) {
          const k = CAVE_R / dC;
          pos.x = UNDER_X + dxC * k;
          pos.z = UNDER_Z + dzC * k;
          // Bounce velocity back inward so they don't grind the edge.
          const nx = dxC / dC, nz = dzC / dC;
          const vDotN = vel.x * nx + vel.z * nz;
          if (vDotN > 0) {
            vel.x -= vDotN * nx;
            vel.z -= vDotN * nz;
          }
        }

        if (undergroundInvulnRef.current > 0) undergroundInvulnRef.current -= dt;
        const ev = undergroundWorld.processPlayer({ pos, velY: vel.y }, dt, now);
        if (ev.stomps > 0) {
          vel.y = 12;
          soundsRef.current?.chime?.(3 + ev.stomps);
          setMinesStomps((n) => n + ev.stomps);
          vibeBalanceRef.current =
            Math.max(0, vibeBalanceRef.current) + ev.stomps * MINES_STOMP_COIN;
          setVibeBalanceTick((n) => n + 1);
          persistVibeBalanceRef.current?.();
        }
        if (ev.nuggets > 0) {
          soundsRef.current?.chime?.(8);
          setMinesGold((n) => n + ev.nuggets);
          vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + ev.nuggets;
          setVibeBalanceTick((n) => n + 1);
          persistVibeBalanceRef.current?.();
        }
        if (ev.bossStomped) {
          vel.y = 16;
          soundsRef.current?.fanfare?.();
          setBossHp(undergroundWorld.bossHpRemaining());
        }
        if (ev.bossDefeated) {
          try { localStorage.setItem("city.orbShard", "1"); } catch { /* ignore */ }
          setOrbShardWon(true);
          setShowShardReward(true);
          vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + MINES_BOSS_COIN;
          setVibeBalanceTick((n) => n + 1);
          persistVibeBalanceRef.current?.();
        }
        // Warn the HUD while the boss is winding up a charge.
        {
          const phase = undergroundWorld.bossPhase();
          const warn = phase === "windup" || phase === "charge";
          if (warn !== bossWarnRef.current) {
            bossWarnRef.current = warn;
            setBossWarning(warn);
            if (warn) soundsRef.current?.thud?.(0.25);
          }
        }
        if (ev.hit && undergroundInvulnRef.current <= 0) {
          undergroundInvulnRef.current = 1.2;
          const dx = pos.x - UNDER_X;
          const dz = pos.z - UNDER_Z;
          const d = Math.hypot(dx, dz) || 1;
          const knock = ev.bossCharged ? 18 : 10;
          vel.x = (dx / d) * knock;
          vel.z = (dz / d) * knock;
          vel.y = ev.bossCharged ? 11 : 8;
          soundsRef.current?.thud?.(ev.bossCharged ? 0.8 : 0.5);
          // Guarded so a second hit inside the knock-out animation
          // cannot schedule a second exit.
          if (minesHeartsRef.current > 0) {
            const left = minesHeartsRef.current - 1;
            minesHeartsRef.current = left;
            setMinesHearts(left);
            if (left <= 0) {
              // Knocked out: the gremlins win this run. Coins already
              // banked stay banked; the cavern starts over.
              setMinesKo(Date.now());
              window.setTimeout(() => exitUndergroundRef.current?.(), 900);
            }
          }
        }
      }



      
      vibey.update(dt, now);
      updateClouds(now);
      ocean.update(now * 0.001, scene.fog as THREE.Fog | null);
      splash.update(dt);
      // Lays down while it is snowing, melts off when it stops.
      // Christmas lays a light cover of its own when it is not snowing.
      if (weatherRef.current?.get() === "snow") snowCover.update(dt, true);
      else snowCover.update(dt, holidayRef.current.holiday === "christmas", 0.55);
      agentResidents.update(dt, pos);
      rosterBoard.update(dt);
      /* Peers first, then the floor: its regulars join in for a remote player
         dancing on it as readily as for you, so somebody watching from across
         the plaza sees a real party rather than four statues around one
         person. `mp` has not been updated yet this frame, so these are last
         frame's positions — a sixteenth of a beat stale, which nothing here
         can perceive. */
      const peerDancers = mp.countDancersNear(pos.x, pos.z, 34);
      // Returns how many of its regulars are dancing, which the music below
      // counts alongside the real people.
      danceFloor.setIce(holidayRef.current.holiday === "christmas");
      /** Dancing, as the music and the crowds count it: a yoga pose is not. */
      const dancingNow = !!danceId && !isHeldPose(danceId);
      const floorDancers = danceFloor.update(dt, pos, (dancingNow ? 1 : 0) + peerDancers);

      // ---- THE BASEMENT: the room, and its two doors --------------------
      onGroundForDebug = onGround;
      const clubDancers = club.update(dt, pos, dancingNow);
      if (clubDoorCooldown > 0) clubDoorCooldown -= dt;
      /* The way down is a prompt now (E or the button), not a trapdoor:
         Jack walked onto the disc beside the spawn and found himself in a
         nightclub with no warning (Dec 4). The way out stays a walk-on pad,
         since inside the room nobody steps on it by accident. */
      const atClubStair = clubDoorCooldown <= 0 && pos.distanceTo(STAIR) < 1.9 && onGround && drivingKartRef.current < 0 && !activeMountRef.current;
      if (atClubStair !== clubCanActRef.current) {
        clubCanActRef.current = atClubStair;
        setClubPrompt(atClubStair);
      }
      clubActRef.current = () => {
        if (!clubCanActRef.current) return;
        clubDoorCooldown = 2.5;
        player.position.copy(club.spawn);
        vel.set(0, 0, 0);
        /* Face into the room. You come in through the back wall, so whatever
           way you happened to be looking in the plaza, the first thing on
           screen is a blank wall and twenty people behind you. */
        camYaw = 0;
        soundsRef.current?.chime?.(4);
        clubCanActRef.current = false;
        setClubPrompt(false);
        metroFadeLabel.current = "🪩 Down to THE BASEMENT";
        setMetroFade(Date.now());
      };
      if (clubDoorCooldown <= 0 && pos.distanceTo(club.exit) < 1.9 && onGround) {
        clubDoorCooldown = 2.5;
        pos.set(STAIR.x, 0.2, STAIR.z + 3);
        vel.set(0, 0, 0);
        soundsRef.current?.chime?.(2);
      }
      stairPad.material.opacity = 1;
      stairPad.position.y = 0.06 + Math.sin(now * 0.004) * 0.03;

      angelJets.syncRemote(dt, mp.jetPeers());
      flipper.syncRemote(dt, mp.seaPeers());
      {
        // Friends' rides: a seat next to them on Hypernova, their Starliner in the sky.
        const peerRides = mp.peerRides();
        park.setPeerRides(peerRides);
        spaceport.syncRemote(peerRides);
      }
      mp.update(dt, {
        x: pos.x,
        y: pos.y,
        z: pos.z,
        yaw: modelYaw,
        air: !onGround,
        char: charRef.current,
        scale: playerScaleRef.current,
        dance: danceId,
        ride: partyBus.ride() ?? vibeHill.ride() ?? park.rideTag() ?? spaceport.rideTag() ?? lifeStar.rideTag() ?? blueprint.rideTag(),
        mount: activeMountRef.current,
        jet: angelJets.localPose(),
        sea: flipper.localSea(),
        flap: keys.has("Space") || touchJetRef.current,
        skyTag: skyTagRef.current && !!activeMountRef.current,
        stickers: stickersRef.current,
      });
      soundsRef.current?.update(thrusting, vel.length(), !onGround);

      // ---- The dance track ----------------------------------------------
      /* Layers are gated on how many people are dancing within earshot, you
         included, so a crowd literally sounds bigger than a soloist. Counted
         here rather than in the music because only the world knows where
         anybody is standing. The radius is generous — you should hear a party
         from far enough away to want to walk over to it. */
      // At the Vibe Bowl the band is the music, so the dance track stays out of it.
      /* And it only starts for you: when you are dancing yourself, or you
         walked into the club. Other people dancing nearby no longer start a
         beat on their own. New arrivals land beside whoever is online, who is
         very often dancing, so the first thing anybody heard on entering the
         city was a dance track they never asked for (Jack, Dec 18: "no
         dancing music"). Once you dance, the crowd still adds its layers. */
      const inClub = club.contains(pos);
      const crowd = concert.near(pos) || !(dancingNow || inClub)
        ? 0
        : (dancingNow ? 1 : 0) + peerDancers + floorDancers + (inClub ? clubDancers : 0);
      musicRef.current?.update(crowd);

      // ---- The soundtrack (src/soundtrack) -------------------------------
      /* The city's own score, chosen from where you stand: silence in the
         open streets (a beat under everything was too much), marimbas at the Safari, the Frostwing march while the
         Snow War is on, jazz in the cinema lobby, space up on the Moon and
         Mars, the Deep Blue under the sea. Anywhere that already makes music
         (the Bowl, the club, the opera, the arcade, the ashram, the circus's
         calliope, a film, a dance crowd, the party bus) it steps aside. The director dedups, so
         calling it every frame costs a comparison. */
      soundtrack().setWorldCue(
        // Pick your vibe (and the flyover behind it) gets the soft menu music.
        !enteredRef.current ? "calm" : cityCue({
          x: pos.x,
          y: pos.y,
          z: pos.z,
          snowWar: snowWar.active() && snowWar.inZone(pos),
          safari: zoo.contains(pos),
          cinemaLobby: cinema.contains(pos) && !cinemaSeatedRef.current,
          coaster: park.riding() === "coaster",
          otherMusic:
            crowd > 0 ||
            concert.near(pos) ||
            club.contains(pos) ||
            opera.contains(pos) ||
            arcade.contains(pos) ||
            ashram.contains(pos) ||
            circus.contains(pos) ||
            ballpark.contains(pos) ||
            dude.contains(pos) ||
            partyBus.riding() ||
            cinemaSeatedRef.current,
        }),
      );
      if (crowd !== crowdShown) {
        crowdShown = crowd;
        setDanceCrowd(crowd);
      }

      // Local emote bubble lifecycle.
      if (localEmote) {
        localEmote.t += dt;
        const u = localEmote.t / localEmote.life;
        if (u >= 1) {
          player.remove(localEmote.sprite);
          localEmote.sprite.material.dispose();
          (localEmote.sprite.material.map as THREE.Texture | null)?.dispose();
          localEmote = null;
        } else {
          localEmote.sprite.position.y =
            3.0 + Math.sin(localEmote.bob + localEmote.t * 4) * 0.15 + u * 0.4;
          const fade = u < 0.85 ? 1 : 1 - (u - 0.85) / 0.15;
          localEmote.sprite.material.opacity = fade;
        }
      }

      // Local chat bubble lifecycle.
      if (localChat) {
        localChat.t += dt;
        const u = localChat.t / localChat.life;
        if (u >= 1) {
          player.remove(localChat.sprite);
          localChat.sprite.material.dispose();
          (localChat.sprite.material.map as THREE.Texture | null)?.dispose();
          localChat = null;
        } else {
          const fade = u < 0.85 ? 1 : 1 - (u - 0.85) / 0.15;
          localChat.sprite.material.opacity = fade;
        }
      }



      // Easter-egg dressings: the zipline handle, the rainbow jetpack,
      // and plaza disco while "vibe" mode lasts.
      zipHandle.visible = riding;
      {
        let live = false;
        for (let i = 0; i < ZS; i++) {
          if (zsLife[i] <= 0) continue;
          live = true;
          zsLife[i] -= dt;
          zsVel[i * 3 + 1] -= 9 * dt;
          zsPos[i * 3] += zsVel[i * 3] * dt;
          zsPos[i * 3 + 1] += zsVel[i * 3 + 1] * dt;
          zsPos[i * 3 + 2] += zsVel[i * 3 + 2] * dt;
          if (zsLife[i] <= 0) zsPos[i * 3 + 1] = -9999;
        }
        if (live) zsGeo.attributes.position.needsUpdate = true;
      }
      if (rainbowOn) {
        const hue = (now * 0.0004) % 1;
        (particles.material as THREE.PointsMaterial).color.setHSL(hue, 0.9, 0.62);
        flameMat.color.setHSL((hue + 0.25) % 1, 0.9, 0.65);
      }
      if (now < discoUntil) {
        padMat.color.setHSL((now * 0.0006) % 1, 0.85, 0.6);
        plazaGlow.color.setHSL((now * 0.0006 + 0.5) % 1, 0.85, 0.6);
      } else {
        padMat.color.set("#2dd4a8");
        plazaGlow.color.set(0x2dd4a8);
      }

      // Pulse the landing pads and plaza ring together.
      padMat.opacity = 0.55 + Math.sin(now * 0.0024) * 0.3;

      if (xrPresenting) {
        // CRUCIAL for comfort: the dolly is parked behind the avatar
        // along a STABLE body yaw — never along the headset's current
        // look direction. Coupling the camera rig to head yaw is what
        // made turning your head slide the world sideways (classic
        // vestibular mismatch / sim-sickness). The head still rotates
        // freely inside the dolly; only the world stays put.
        //
        // vrBodyYaw lerps toward the player's actual movement heading
        // when they walk, so the chase cam gently reorients with the
        // direction of travel — but never with passive head turns.
        const horizSpd = Math.hypot(vel.x, vel.z);
        if (horizSpd > 1.2) {
          const moveYaw = Math.atan2(-vel.x, -vel.z);
          // Shortest-angle lerp.
          let d = moveYaw - vrBodyYaw;
          while (d > Math.PI) d -= Math.PI * 2;
          while (d < -Math.PI) d += Math.PI * 2;
          vrBodyYaw += d * (1 - Math.pow(0.2, dt));
        }
        const bodyDirX = -Math.sin(vrBodyYaw);
        const bodyDirZ = -Math.cos(vrBodyYaw);

        // Subtract the headset's local offset inside the dolly so the
        // resulting CAMERA world position is exactly where we want,
        // regardless of where the player has physically walked in their
        // room-scale play area.
        const camWorld = new THREE.Vector3();
        camera.getWorldPosition(camWorld);
        const headLocal = camWorld.clone().sub(dolly.position);

        let desired: THREE.Vector3;
        if (vrFirstPerson) {
          // First person: camera sits at the avatar's eye level.
          desired = new THREE.Vector3(
            pos.x - headLocal.x,
            pos.y + 1.55 - headLocal.y,
            pos.z - headLocal.z,
          );
        } else {
          // Third person: parked back+up along the stable body yaw.
          const back = 6.5;
          const up = 3.4;
          desired = new THREE.Vector3(
            pos.x - bodyDirX * back - headLocal.x,
            pos.y + up - headLocal.y,
            pos.z - bodyDirZ * back - headLocal.z,
          );
        }
        // First-person needs a snappier follow so the camera tracks
        // the avatar tightly; third-person glides for comfort.
        const followBase = vrFirstPerson ? 0.0001 : 0.015;
        dolly.position.lerp(desired, 1 - Math.pow(followBase, dt));
        // Hide the avatar mesh in first-person — otherwise the camera
        // is inside the player's head and the view fills with model.
        modelHolder.visible = !vrFirstPerson && !insideACar();

        // Keep fog comfy in VR (no zoom-out gesture available).
        const fogNow = scene.fog as THREE.Fog;
        fogNow.near = baseFogNear;
        fogNow.far = baseFogFar;
        // And put the near plane back where a headset needs it. The
        // zoom-driven one in the else-branch below is meaningless in VR, and a
        // 6 m near plane inherited from a god-view zoom would clip away the
        // room you are standing in.
        if (camera.near !== 0.1) {
          camera.near = 0.1;
          camera.updateProjectionMatrix();
        }
      } else {
        /*
         * Visible unless you are sitting in a car.
         *
         * This line runs every frame, so setting `visible = false` at the
         * moment you take the wheel does not survive to the next one — which is
         * how the first version of the ride shipped with the driver's head
         * poking up through the roof.
         */
        modelHolder.visible = !insideACar();
        // Vibe Island arrival: sweep from a far, high establishing shot
      // down behind the player. Wall-clock so slow devices never see a
      // stretched-out crawl.
      if (arrivalStart > 0) {
        const k = (now - arrivalStart) / ARRIVAL_MS;
        if (k >= 1) {
          // Land on the exact end pose — on very slow devices the
          // first tick can arrive after the whole window, and camDist
          // would otherwise stay stuck at the far shot.
          arrivalStart = 0;
          camDist = 9.5;
          camPitch = 0.2;
          camYaw = 0;
        } else {
          const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
          camDist = THREE.MathUtils.lerp(150, 9.5, e);
          camPitch = THREE.MathUtils.lerp(0.5, 0.2, e);
          camYaw = (1 - e) * 0.85; // gentle quarter-sweep as it dives
        }
      }

      // Chase cam mode (world controls): swing in behind wherever you face
      // while you move, so nobody has to keep dragging the view round.
      if (
        camModeRef.current === "chase" && arrivalStart === 0 && dragPointer === null &&
        now - lastDragAt > 900 && drivingKartRef.current < 0 && !activeMountRef.current &&
        !swimming && ridingBad === null
      ) {
        const sp = Math.hypot(vel.x, vel.z);
        const step = chaseYawStep(camYaw, modelYaw, sp, dt);
        if (step !== 0) {
          camYaw += step;
          camPitch += (0.24 - camPitch) * Math.min(1, dt * 0.8);
        }
      }

      // Chase camera.
        /**
         * Diving swings the camera from overhead to behind.
         *
         * The gesture that starts a dive is aiming DOWN, and aiming down is
         * exactly what lifts the chase camera up and away: at nine metres and a
         * steep pitch the eye rides five metres above the swimmer's head. Leave
         * it there and the camera never gets wet however deep the player goes —
         * you would be watching a dive from a helicopter, through the surface,
         * with the whole underwater world on the far side of the sea from you.
         *
         * So the eye commits to the dive too. It comes in close and drops to
         * just over the swimmer's head, which is both the right shot and the
         * thing that puts the camera under the water at about two metres.
         * `camPitch` itself is untouched — the player's aim still means what
         * they set it to, and levelling off unwinds all of this.
         */
        // Out of the water, the underwater aim is no longer legal — ease it
        // back rather than snapping, so surfacing while looking up is a tilt
        // and not a cut. Without this the camera stays below the waterline on
        // dry land and the floor clamp shoves it up through the player's head.
        if (!swimming && camPitch < 0.06 && camModeRef.current !== "first") {
          camPitch = Math.min(0.06, camPitch + dt * 1.6);
        }
        /**
         * The dive pulls the camera down to 0.35 — but only ever DOWN.
         *
         * Its job is to stop the eye hovering five metres overhead while you
         * aim at the seabed, so it only has to act on a steep downward aim.
         * Applied unconditionally it also overrides an UPWARD one, which
         * quietly cancels the entire free-look: hold a dive, aim at the
         * surface, and the camera sits at 0.35 looking down at you. Measured
         * exactly that — pitch −0.72 requested, eye still a metre and a half
         * above the swimmer's head.
         */
        const camPitchNow =
          camPitch > 0.35 ? THREE.MathUtils.lerp(camPitch, 0.35, diveEased) : camPitch;
        /* Indoors, pull the camera in.
           A 9m chase camera in a 34×26 room spends most of its time on the
           far side of a wall, and since the walls are single-sided you are not
           looking at a wall — you are looking through it at nothing, which
           renders as a completely black screen. That is not a harness quirk;
           it is what a player standing in the club would see. Clamping to
           something that fits inside the room is the fix, and it is the same
           trick the dive camera above already uses. */
        const starDist = lifeStar.camDist() ?? blueprint.camDist();
        const camDistNow = starDist !== null ? Math.min(camDist, starDist) : club.contains(pos) || !!abyss.air(pos) || landmarks.indoors(pos) || hideouts.contains(pos) || arcade.contains(pos) || cinema.contains(pos) || opera.contains(pos) || gallery.contains(pos) || ashram.inHall(pos) || radioStation.contains(pos) || heistIndoors(pos) || metro.indoors(pos) || placida.indoors(pos) || airport.indoors(pos) || heights.contains(pos) || chinatown.indoors(pos) || dude.indoors(pos)
          ? Math.min(camDist, 5.2)
          : THREE.MathUtils.lerp(camDist, Math.min(camDist, 4.6), diveEased);
        const camLift = THREE.MathUtils.lerp(1.4, 0.25, diveEased);
        const eye = new THREE.Vector3(
          pos.x + Math.sin(camYaw) * Math.cos(camPitchNow) * camDistNow,
          pos.y + Math.sin(camPitchNow) * camDistNow + camLift,
          pos.z + Math.cos(camYaw) * Math.cos(camPitchNow) * camDistNow,
        );
        // Keep the camera out of the street floor — but over open water the
        // collision world answers with the phantom plate at y=0, which pinned
        // the eye 60 cm above the waves no matter how deep the swimmer went.
        // Under the sea the floor is the seabed.
        const eyeSupport = supportHeightAt(eye.x, eye.z, pos.y + 2);
        // Riding a sinking car counts too, and it is the whole shot: the water
        // closing over the windscreen only works if the camera is allowed to
        // go with it. Clamped to the plate instead, it stops dead at the
        // surface and you watch your own car leave without you.
        const eyeAir = abyss.air(pos);
        const eyeMayGoUnder =
          swimming ||
          !!eyeAir ||
          (drivingKartRef.current >= 0 && kartStates[drivingKartRef.current].sink > 0);
        /**
         * The floor the camera may not go through — and it is not always the
         * bay's.
         *
         * `-waterDepthAt` is the seabed, which over the trench is the rim at
         * about fourteen metres. Clamping to it pinned the eye there while the
         * swimmer went down another seventy-five: the camera hung at the mouth
         * looking into fog, and because the whole underwater atmosphere keys
         * off the CAMERA's depth, the abyss rendered as mid-teal shallows with
         * nothing in them. Every measurement passed — they were all about the
         * swimmer — and the screenshot was a flat empty rectangle.
         */
        const eyeTrenchFloor = trench.floorAt(eye.x, eye.z) ?? abyss.floorAt(eye.x, eye.z, eye.y);
        eye.y = Math.max(
          eye.y,
          eyeMayGoUnder && eyeSupport <= 0.0001
            ? (eyeTrenchFloor !== null ? eyeTrenchFloor : -waterDepthAt(eye.x, eye.z)) + 0.45
            : eyeSupport + 0.6,
        );
        /* In an air pocket the camera stays inside the glass with you: out
           past it, it would be looking at the dome from the water and the
           room would be behind a wall of fog. */
        if (eyeAir) {
          eye.y = Math.max(eye.y, eyeAir.floor + 0.5);
          const ex = eye.x - eyeAir.x;
          const ez = eye.z - eyeAir.z;
          const eh = Math.hypot(ex, ez);
          const maxH = eyeAir.r - 1.4;
          if (eh > maxH) {
            eye.x = eyeAir.x + (ex / eh) * maxH;
            eye.z = eyeAir.z + (ez / eh) * maxH;
          }
          const up = Math.sqrt(Math.max(0, eyeAir.r * eyeAir.r - Math.min(eh, maxH) ** 2)) - 1.2;
          eye.y = Math.min(eye.y, eyeAir.floor + Math.max(1.2, up));
        }
        // During the arrival cinematic the eased path IS the motion —
        // follow it exactly so slow devices don't trail the swoop.
        camera.position.lerp(eye, camSnap || arrivalStart > 0 ? 1 : 1 - Math.pow(0.0008, dt));
        camSnap = false;
        /* Walls stop the camera.
           Jack (Dec 2 2026): inside the theater, the warehouse and the arcade
           the third-person view "glitches and we can see outside of the
           building". The rooms are single-sided walls, so a camera that
           drifts through one shows the street. Every wall, floor slab and
           roof is already a collision box, so cast from the head to where
           the camera wants to be and stop it short of the first box. It is
           applied after the easing, so the camera snaps in the instant a wall
           comes between you and it, and the easing alone carries it back out.
           Outdoors this is ordinary third-person behaviour: put a building
           behind you and the camera comes in rather than looking through it.
           Skipped for the arrival swoop, which flies in from 150 m over the
           rooftops on purpose.

           Jack (Dec 5 2026): zoomed far out over the city, panning "gets
           clipped behind buildings" and he could not orbit at all. At a 200 m
           god view nearly every yaw puts some tower between your head and
           the eye, so the check yanked the camera down onto that tower's
           wall, a few metres from you, and every drag found another one.
           A far camera is meant to look over and past buildings, so the wall
           check fades out between 18 and 30 m of zoom. Indoors camDistNow is
           already clamped to 5.2, so rooms keep the full check. */
        const wallWeight = 1 - THREE.MathUtils.smoothstep(camDistNow, 18, 30);
        if (arrivalStart === 0 && wallWeight > 0) {
          const hy = pos.y + 1.5;
          const t0 = collision.segmentFraction(
            pos.x, hy, pos.z,
            camera.position.x, camera.position.y, camera.position.z,
          );
          const t = t0 < 1 ? THREE.MathUtils.lerp(1, t0, wallWeight) : 1;
          if (t < 1) {
            camera.position.set(
              pos.x + (camera.position.x - pos.x) * t,
              hy + (camera.position.y - hy) * t,
              pos.z + (camera.position.z - pos.z) * t,
            );
            // Pressed right up behind your own head: see past it, not into it.
            if (camera.position.distanceTo(camHead.set(pos.x, hy, pos.z)) < 0.8) modelHolder.visible = false;
          }
        }
        if (arrivalStart === 0 && lifeStar.inside()) {
          /* The Life Star's floors are its room's analytic edge and its walls
             are thin, so zooming out used to slide the eye out through the
             bottom of the hull (Jack, Dec 22). Same idea as the wall check:
             stop where the room does. */
          camHead.set(pos.x, pos.y + 1.5, pos.z);
          const k = lifeStar.camRoom(camHead, camera.position);
          if (k < 1) {
            camera.position.lerpVectors(camHead, camera.position, k);
            if (camera.position.distanceTo(camHead) < 0.8) modelHolder.visible = false;
          }
        }
        camera.lookAt(pos.x, pos.y + 1.5, pos.z);
        {
          // The haptic suit buzzing in Dude Heaven's VR arena.
          const sh = dude.shake();
          if (sh > 0.01) camera.position.set(camera.position.x + (Math.random() - 0.5) * sh * 0.16, camera.position.y + (Math.random() - 0.5) * sh * 0.12, camera.position.z + (Math.random() - 0.5) * sh * 0.16);
        }
        // Binoculars (and dev shots): the landmarks take the camera.
        {
          const starShot = lifeStar.cameraShot(camera.aspect);
          const blueShot = starShot ? null : blueprint.cameraShot(camera.aspect);
          const lifeShot = starShot ?? blueShot;
          const rideUp = blueShot?.up;
          /** V: these rides are flown from your own eyes too. */
          const own = camModeRef.current === "first" && !xrPresenting;
          const golfShot = golf.cameraShot();
          const launchShot = launch.cameraShot() ?? spaceport.cameraShot();
          const airShot = airport.cameraShot();
          const jetShot = angelJets.cameraShot(own);
          const carShot = roadster.cameraShot(own);
          const flipShot = flipper.cameraShot(camera.aspect, own);
          const parkShot = park.cameraShot(camera.aspect);
          const burjShot = parkShot ? null : burj.cameraShot(camera.aspect, own) ?? wilds.cameraShot(camera.aspect);
          const flyId = flyoverRef.current;
          flyActive = !enteredRef.current && !xrPresenting && !!flyId && flyId !== "classic";
          const flyShot = flyActive && flyId && flyId !== "classic" ? flyoverShot(flyId, now * 0.001) : null;
          const dev = devShot ? devShot(now * 0.001) : null;
          const devS = dev
            ? { eye: devEye.fromArray(dev.eye), look: devLook.fromArray(dev.look), fov: dev.fov ?? 50, label: "", fade: 0 }
            : null;
          if (dev) flyActive = true;
          devNear = dev ? (dev.fog ?? 0.5) : 0;
          const storyShot = devS ? null : story.cameraShot();
          const metroShot = devS || storyShot ? null : metro.cameraShot();
          const circusShot = devS ? null : circus.cameraShot(camYaw, camPitch, camera.aspect) ?? ballpark.cameraShot(camera.aspect);
          const dudeShot = devS ? null : dude.cameraShot(camera.aspect);
          const replayShot = devS ? null : replay.cameraShot(camera.aspect);
          const shot = devS ?? replayShot ?? lifeShot ?? parkShot ?? burjShot ?? circusShot ?? storyShot ?? metroShot ?? golfShot ?? airShot ?? launchShot ?? jetShot ?? carShot ?? flipShot ?? flyShot ?? arcade.cameraShot(performance.now()) ?? cinema.cameraShot(camera.aspect) ?? opera.cameraShot(camera.aspect) ?? ashram.cameraShot(camera.aspect) ?? dudeShot ?? abyss.cameraShot(camYaw, camPitch) ?? landmarks.cameraShot(camYaw, camPitch);
          const fov = shot ? shot.fov : 60;
          const twoViews = !!shot && ((shot === jetShot && angelJets.flying()) || shot === carShot || (shot === flipShot && flipper.riding()) || (shot === burjShot && burj.busy()));
          camOwnedRef.current = (!!shot && !twoViews) || ridingBad !== null;
          if (shot) {
            camera.position.copy(shot.eye);
            // A jet's camera leans into the bank; everything else is upright.
            if (shot === jetShot && jetShot) camera.up.copy(jetShot.up);
            else if (shot === carShot && carShot) camera.up.copy(carShot.up);
            else if (shot === parkShot && parkShot?.up) camera.up.copy(parkShot.up);
            else if (rideUp && shot === lifeShot) camera.up.copy(rideUp);
            camera.lookAt(shot.look);
            camera.up.set(0, 1, 0);
            // On the green you can see yourself holding the putter.
            if (!(lifeShot && shot === lifeShot && !lifeShot.hideBody) && !golfShot && !(flipShot && shot === flipShot && !flipShot.first) && !dev?.player && !storyShot?.player && !(shot === metroShot && metroShot?.player) && !(dudeShot && shot === dudeShot) && !(circusShot && ballpark.batting() && shot === circusShot) && !(burjShot && shot === burjShot && !("hideBody" in burjShot && burjShot.hideBody))) modelHolder.visible = false;
          } else if (ridingBad !== null && gunner) {
            // First person from the back seat, looking where you aim.
            const dx = -Math.sin(camYaw);
            const dz = -Math.cos(camYaw);
            const pitch = THREE.MathUtils.clamp(camPitch - 0.12, -0.5, 0.6);
            camera.position.set(pos.x, pos.y + 1.0, pos.z);
            camera.lookAt(
              pos.x + dx * Math.cos(pitch) * 10,
              pos.y + 1.0 - Math.sin(pitch) * 10,
              pos.z + dz * Math.cos(pitch) * 10,
            );
            modelHolder.visible = false;
          } else if (camModeRef.current === "first" && arrivalStart === 0) {
            // First person (world controls): your own eyes, or the driver's
            // seat. Look with a drag; the guns follow the look.
            const di = drivingKartRef.current;
            const pitch = THREE.MathUtils.clamp(camPitch - 0.25, -1.15, 1.0);
            if (di >= 0) {
              const k = kartStates[di];
              const fx = Math.sin(k.yaw);
              const fz = Math.cos(k.yaw);
              const seat = k.kind === "monster" ? 2.6 : k.kind === "kart" || k.kind === "mower" ? 1.05 : 1.3;
              camera.position.set(k.x + fx * 0.2, k.y + seat, k.z + fz * 0.2);
              camera.lookAt(
                k.x + fx * 12,
                k.y + seat - 0.6 - Math.sin(pitch) * 4,
                k.z + fz * 12,
              );
            } else {
              const dx = -Math.sin(camYaw);
              const dz = -Math.cos(camYaw);
              // Swimming flat out, your head is out in front rather than up on top.
              const eyeUp = swimming ? THREE.MathUtils.lerp(1.62, 0.55, swimProne) : 1.62;
              camera.position.set(pos.x + dx * 0.25, pos.y + eyeUp, pos.z + dz * 0.25);
              camera.lookAt(
                pos.x + dx * Math.cos(pitch) * 10,
                pos.y + eyeUp - Math.sin(pitch) * 10,
                pos.z + dz * Math.cos(pitch) * 10,
              );
              modelHolder.visible = false;
            }
          }
          if (camera.fov !== fov) {
            camera.fov = fov;
            camera.updateProjectionMatrix();
          }
        }
        // Crash shake. A rotation after the look-at, so it never accumulates.
        {
          const sh = crashFx.shake();
          if (sh > 0.01) {
            camera.rotateX((Math.random() - 0.5) * sh * 0.06);
            camera.rotateY((Math.random() - 0.5) * sh * 0.06);
          }
        }

        // Last word on where the eye is: the walk through the lounge's door.
        if (threshold.frame(dt) && threshold.hides()) modelHolder.visible = false;

        // Zoomed way out, the fog backs off so the diorama stays visible.
        const fogNow = scene.fog as THREE.Fog;
        if (weatherKindRef.current === "fog") {
          // Fog mode: the wall of it stays a block away wherever the camera
          // is, so zooming out shows your own character, not the skyline.
          fogNow.near = baseFogNear + camDist * 0.3;
          fogNow.far = baseFogFar + camDist * 1.3;
        } else {
          fogNow.near = Math.max(baseFogNear, camDist * 1.2);
          fogNow.far = Math.max(baseFogFar, camDist * 3 + 250);
        }
        // The Build Replay watches the whole city from up high.
        if (replay.playing()) {
          fogNow.near = Math.max(fogNow.near, 700);
          fogNow.far = Math.max(fogNow.far, 3200);
        }
        // A flyover sees the whole district from a few hundred metres out.
        if (flyActive) {
          fogNow.near = Math.max(fogNow.near, 260);
          fogNow.far = Math.max(fogNow.far, 1300);
        }

        // The Life Star looks out over the whole bay from 400 m up, and its
        // inner rooms have no windows at all, so nothing past them is drawn.
        if (lifeStar.vista(camera.position)) {
          const eyeOut = lifeStar.scoping();
          fogNow.near = Math.max(fogNow.near, 300);
          fogNow.far = Math.max(fogNow.far, eyeOut ? 2600 : 1350);
        }
        // Planet Blueprint is 180 m across: from its stairs you see the whole city.
        if (blueprint.vista(camera.position)) {
          fogNow.near = Math.max(fogNow.near, 260);
          fogNow.far = Math.max(fogNow.far, 1350);
        }
        const wantFar = lifeStar.sealed() && !devShot ? 260 : 3500;
        if (camera.far !== wantFar) {
          camera.far = wantFar;
          camera.updateProjectionMatrix();
        }

        /**
         * The near plane moves with the zoom, and that is what stops the city
         * shimmering from the air.
         *
         * A depth buffer's precision falls off with the SQUARE of distance and
         * in inverse proportion to the near plane: at range z it can resolve
         * about z² / (near · 2²⁴). Parked at 0.1 m — which is what a camera
         * needs when it is nine metres behind a walking player — that is 21 cm
         * of resolution at 600 m. The sidewalks sit 1.2 cm above the asphalt
         * and the crossings 2 cm above that, so from a god view every kerb and
         * every zebra in the district is fighting the road underneath it, and
         * the whole grid boils. A burst of ten frames had 44% of the pixels
         * inside the district flipping back and forth.
         *
         * The near plane is the free variable: nothing is ever within 2% of
         * the orbit radius of the camera, because the orbit radius is how far
         * away the thing being looked at is. At full zoom-out that buys 6 m of
         * near plane and takes the resolution at 600 m to 4 mm.
         *
         * This is only half the fix — it scales with camDist, so it does
         * nothing for a player who jetpacks to 300 m with the camera still
         * tight behind them. `polygonOffset` on the pavement in district.ts is
         * the other half, and that one is resolution-independent.
         */
        // Out of your own eyes the zoom you left behind means nothing: a pad or
        // a doorway is an arm's length away.
        const ownEyes = blueprint.riding() === "slide" || (camModeRef.current === "first" && !camOwnedRef.current);
        // How far off the camera really is, not how far out you scrolled: a room
        // or a wall holds it close, and 2% of a god view is then a slice out of
        // everything in front of you. On Planet Blueprint that drew solid walls
        // as openings you could not walk into (Jack, Dec 23 2026).
        const orbit = Math.min(camDist, camera.position.distanceTo(player.position));
        const wantNear = devNear > 0 ? devNear : flyActive ? 4 : ownEyes ? 0.12 : THREE.MathUtils.clamp(orbit * 0.02, 0.12, 6);
        if (Math.abs(camera.near - (threshold.busy() ? 0.12 : wantNear)) > wantNear * 0.04) {
          camera.near = threshold.busy() ? 0.12 : wantNear;
          camera.updateProjectionMatrix();
        }
      }

      /**
       * Underwater, driven off the CAMERA and run last.
       *
       * Last because the block above rewrites `fog.near`/`fog.far` from the
       * zoom level every single frame, so anything that fogs the world has to
       * come after it or be silently undone. Off the camera because the eye is
       * what decides whether you are looking through thirty metres of water or
       * through a kilometre of air — a swimmer six metres down with a chase
       * camera still in the sunshine is above water, however wet they are.
       */
      {
        const eyeY = camera.position.y;
        const seaAtEye = seaSurfaceAt(camera.position.x, camera.position.z, now * 0.001);
        /**
         * Over the sea, and in the same world as it.
         *
         * The depth test alone is a trap: the Gremlin Mines are a pocket
         * dimension deep below the open ocean, so a camera four hundred metres
         * down a mineshaft is directly under water by this arithmetic and
         * reads as submerged by four hundred metres. Nothing about that is
         * visible — the mines have their own fog and their own sky — except
         * that every sound in them would be muffled as if you were drowning,
         * with no way out because you never surface.
         */
        const overSea =
          waterDepthAt(camera.position.x, camera.position.z) > 0.05 &&
          (camera.position.y > -40 || trench.inside(camera.position.x, camera.position.z) || abyss.inside(camera.position.x, camera.position.z)) &&
          !undergroundActiveRef.current;
        const camDepth = overSea ? seaAtEye - eyeY : -1;
        {
          // Atlantis lights its own crater: clearer water there, and bluer.
          const atm = abyss.atmosphere(camera.position);
          underwater.setClarity(atm.k, atm.far, atm.color);
        }
        underwater.update(dt, now * 0.001, camDepth, camera.position);
        {
          /* The sky is drawn with fog off, so it ignored the thirty metres of
             water: every gap between the seabed and the surface showed the
             daytime horizon, a near-white band, and in snow or Christmas
             weather the whole backdrop went pale. Under the surface there is
             no sky, only the water's own colour behind everything. */
          const under = underwater.submerged();
          if (under !== skyHiddenForWater) {
            skyHiddenForWater = under;
            skyDome.visible = !under;
            moon.visible = !under;
            // The star-run hoops are drawn without fog too, so they hung in
            // the murk like decals.
            hoopMat.visible = !under;
            citySky.group.visible = !under;
            if (under) { stars.visible = false; clouds.visible = false; }
            else applyMode(dayModeRef.current);
          }
        }
        seaLife.update(dt, { player: player.position, camera, camDepth, swimming });
        lawns.update(camera, now);
        canvasDiet?.update(now);
        // The offshore seabed is only worth drawing to somebody who can see
        // it, which means somebody under the surface — from above, the sea is
        // opaque long before the shelf begins. A metre of margin so breaking
        // through a wave does not flicker it.
        ocean.setDeepBedVisible(camDepth > -1);
        ocean.setUnderside(camDepth > -1);
        // Muffle the world by how far under the LISTENER is — the camera, not
        // the swimmer, for the same reason the fog keys off it. Half a metre
        // of water is already audibly different, hence the short ramp.
        // In an air pocket the world is still underwater outside, but you are
        // not: the muffling eases most of the way off.
        soundsRef.current?.setSubmerged?.(THREE.MathUtils.clamp(camDepth / 0.9, 0, 1) * (abyss.air(player.position) ? 0.25 : 1));
        /**
         * Treasure, gated on the SWIMMER being under — not the camera.
         *
         * Everything else down here keys off the camera because the camera is
         * what sees. Reaching into a chest is the one thing that is about the
         * body: a swimmer on the bottom with the camera up in a wave trough
         * has still got their hand on it.
         */
        /**
         * You are breathing.
         *
         * A swimmer under the surface trailing nothing at all is the tell that
         * the world is a diorama — every other moving thing down here vents
         * air, including the car you drove in. Rate rises with effort, because
         * the one thing everybody knows about diving is that working harder
         * costs you more of it.
         */
        {
          const seaHere = seaSurfaceAt(player.position.x, player.position.z, now * 0.001);
          if (swimming && player.position.y < seaHere - 0.55) {
            const effort = Math.min(1, Math.hypot(vel.x, vel.z) / 4);
            carSink.bubble(dt, player.position.x, player.position.y + 1.25, player.position.z,
              1.4 + effort * 4.5);
          }
        }
        /**
         * The Deep. Driven off the swimmer AND the eye — the life is drawn
         * around the camera, the pearl is picked up by the body.
         */
        {
          const prize = trench.update(dt, now * 0.001, player.position, camera.position);
          if (prize) {
            soundsRef.current?.fanfare?.();
            vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + prize.reward;
            setVibeBalanceTick((n) => n + 1);
            persistVibeBalanceRef.current?.();
            toast.success(`+${prize.reward} ✦ VIBE — ${prize.label}`, {
              description: "Eighty metres down, in the dark.",
            });
          }
          // Arriving is worth saying once. It is the only realm in this world
          // with no portal and no loading screen, so without this you can be
          // somewhere entirely new and have nothing tell you.
          const down = trench.descent(player.position.y);
          if (swimming && trench.inside(player.position.x, player.position.z) && down > 0.25) {
            if (!trenchGreeted) {
              trenchGreeted = true;
              toast("🕳 THE DEEP", {
                description: "The sun does not reach this far. Something down here makes its own.",
              });
            }
          } else if (down < 0.05) {
            trenchGreeted = false;
          }
        }
        {
          const got = wrecks.update(
            dt, now * 0.001, player.position,
            swimming && player.position.y < seaSurfaceAt(player.position.x, player.position.z, now * 0.001) - 0.4,
          );
          if (got) {
            soundsRef.current?.fanfare?.();
            vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + got.reward;
            setVibeBalanceTick((n) => n + 1);
            persistVibeBalanceRef.current?.();
            toast.success(`+${got.reward} ✦ VIBE — ${got.label}`, {
              description: "Salvaged from the bay floor.",
            });
          }
        }
      }
      // Also after the camera block, and for the same kind of reason: the
      // spray quads have no billboard material, they are faced by copying the
      // camera's world quaternion. Do it before the camera has moved and every
      // particle is aimed one frame behind, which shows up as the whole plume
      // shearing whenever you swing the view — during a crash, which is the
      // only time you ever see it, and exactly when the view is swinging.
      carSink.update(dt, camera);
      crashFx.update(dt, camera);

      // Project world positions onto floating in-world bubbles (DOM overlays).
      {
        const cw = canvas.clientWidth;
        const ch = canvas.clientHeight;
        const tmp = new THREE.Vector3();
        const project = (x: number, y: number, z: number) => {
          tmp.set(x, y, z);
          tmp.project(camera);
          return {
            sx: (tmp.x * 0.5 + 0.5) * cw,
            sy: (-tmp.y * 0.5 + 0.5) * ch,
            inFront: tmp.z < 1 && tmp.z > -1,
          };
        };
        const place = (el: HTMLDivElement | null, wx: number, wy: number, wz: number, show: boolean) => {
          if (!el) return;
          if (!show) {
            if (el.style.opacity !== "0") {
              el.style.opacity = "0";
              el.style.pointerEvents = "none";
            }
            return;
          }
          const p = project(wx, wy, wz);
          if (!p.inFront) {
            el.style.opacity = "0";
            el.style.pointerEvents = "none";
            return;
          }
          // Shrink labels as the camera pulls away so distant buttons don't dominate the frame.
          const dist = Math.hypot(wx - camera.position.x, wy - camera.position.y, wz - camera.position.z);
          const s = Math.max(0.28, Math.min(1, 8 / Math.max(1, dist)));
          el.style.transformOrigin = "center bottom";
          el.style.transform = `translate3d(${p.sx.toFixed(1)}px, ${p.sy.toFixed(1)}px, 0) translate(-50%, -100%) scale(${s.toFixed(3)})`;
          el.style.opacity = "1";
          el.style.pointerEvents = "auto";
        };

        const np = nearPersonRef.current;
        let personPos: { x: number; y: number; z: number } | null = null;
        if (np?.kind === "player") personPos = mpRef.current?.getPlayerPosition(np.ref) ?? null;
        else if (np?.kind === "agent") personPos = agentResidentsRef.current?.getAgentPosition(np.ref) ?? null;
        place(
          floatPersonRef.current,
          personPos?.x ?? 0,
          (personPos?.y ?? 0) + 3.4,
          personPos?.z ?? 0,
          !!(np && personPos),
        );

        const jp = jerryWorldRef.current;
        const jerryDist = jp ? Math.hypot(player.position.x - jp.x, player.position.z - jp.z) : Infinity;
        place(
          floatJerryRef.current,
          jp?.x ?? 0,
          (jp?.y ?? 0) + 3.4,
          jp?.z ?? 0,
          !!(jp && jerryDist < 8),
        );
      }

      const holding = !devSkipRender && holdFirstDraw();
      if (!devSkipRender && !holding) {
        glitchGuard.begin(camera, canvas.clientHeight);
        renderer.render(scene, camera);
        glitchGuard.end();
      }
      if (!holding && flyActive && flyFrames < 12 && ++flyFrames === 12) setFlyReady(true);
      if (!devSkipRender && !holding && !warmReveal.ready) warmReveal.frame(now, frameMs);
      if (enteredRef.current && !flyActive && now - lastResumeAt > 4000) {
        lastResumeAt = now;
        const pp = player.position;
        const ordinary =
          onGround &&
          !undergroundActiveRef.current &&
          drivingKartRef.current < 0 &&
          !activeMountRef.current &&
          !angelJets.flying() &&
          !airport.flying() &&
          !roadster.driving() &&
          pp.y > -5 &&
          pp.y < 160 &&
          !snapIndoors(pp);
        markResume(ordinary ? { x: pp.x, y: pp.y, z: pp.z } : undefined);
      }
      if (holding) {
        /* nothing drawn yet: the loading screen stays up */
      } else if (loadFramesN < 12) setLoadFrames(++loadFramesN);
      else if (
        keepsLastFrame &&
        !devSkipRender &&
        enteredRef.current &&
        !flyActive &&
        now - lastSnapAt > 30000 &&
        !document.hidden
      ) {
        lastSnapAt = now;
        const pp = player.position;
        if (!undergroundActiveRef.current && pp.y > -5 && pp.y < 160 && !snapIndoors(pp)) {
          try {
            keepLastFrame();
          } catch {
            /* a tainted or lost canvas: the stills still work */
          }
        }
      }
    };
    renderer.setAnimationLoop(tick);

    const ro = new ResizeObserver(() => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    });
    ro.observe(canvas);

    return () => {
      renderer.setAnimationLoop(null);
      window.removeEventListener("vibeverse:memorywarning", onMemoryWarning);
      guardWarm.forEach((t) => window.clearTimeout(t));
      warmReveal.dispose();
      delete (window as unknown as Record<string, unknown>).__cityReveal;
      canvas.removeEventListener("webglcontextlost", onContextLost);
      offGuard();
      glitchGuard.dispose();
      glitchGuardRef.current = null;
      delete (window as unknown as Record<string, unknown>).__cityGuard;
      delete (window as unknown as Record<string, unknown>).__cityCalm;
      disposeVR();
      applyModeRef.current = null;
      loadPilotRef.current = null;
      setDanceRef.current = null;
      mountAvatarHoloRef.current = null;
      disposeHolo();
      procPilot?.dispose();
      procPilot = null;
      setPlayerScaleRef.current = null;
      travelRef.current = null;
      resetRunRef.current = null;
      vibeyExciteRef.current = null;
      mountActionRef.current=null; activeMountRef.current=null; skyTagRef.current=false;
      squadApi?.dispose();
      setSquad(null);
      pegasus.dispose(); dragon.dispose(); turkey.dispose(); thanks.dispose(); christmas.dispose(); paradeWorld.dispose(); district.traffic.closeStreet(null); setHolidayRef.current = null;
      danceFloor.dispose();
      club.dispose();
      stairPad.geometry.dispose();
      stairMat.dispose();
      stairTex.dispose();
      mp.dispose();
      mpRef.current = null;
      liveMapRef.current = null;
      window.clearInterval(nearTimer);
      delete (window as unknown as Record<string, unknown>).__cityLiveMap;
      offVibeySpot();
      postWorldEvent("leave");
      liveDirector?.dispose();
      liveFeed?.dispose();
      weatherRef.current = null;
      setWeatherRef.current = null;
      weather.dispose();
      wishSites.dispose();
      newsstand.dispose();
      studioEmbassy.dispose();
      graffitiWallRef.current = null;
      graffitiWall.dispose();
      agentResidents.dispose();
      agentResidentsRef.current = null;
      unsubRoster();
      rosterBoard.dispose();
      monolith.dispose();
      mayhem.dispose();
      mayhemRef.current = null;
      district.dispose();
      landmarks.dispose();
      neon.dispose();
      birds.dispose();
      offSeaGuard();
      seaLife.dispose();
      offLawnGuard();
      offFleetGuard();
      lawns.dispose();
      bay.dispose();
      folk.dispose();
      folkRef.current = null;
      setGuideWorld(null);
      wetStreets.dispose();
      offSkyGuard();
      citySky.dispose();
      nightSky.dispose();
      landmarksRef.current = null;
      quests.dispose();
      story.dispose();
      storyRef.current = null;
      delete (window as unknown as Record<string, unknown>).__cityStory;
      questsRef.current = null;
      window.removeEventListener("keyup", onQuestKeyUp);
      window.removeEventListener("blur", onEjectBlur);
      delete (window as unknown as Record<string, unknown>).__cityQuests;
      unregisterPlacer?.();
      placer.dispose();
      wizard.dispose();
      wizardNpc.dispose();
      setWizardApi(null);
      mayhem.dispose();
      hideouts.dispose();
      offTickets();
      arcadeDiveRef.current = null;
      arcadeEndDiveRef.current = null;
      arcadeBoardSetRef.current = null;
      arcadeMusicRef.current = null;
      arcade.dispose();
      concertMusicRef.current = null;
      concertSoloRef.current = null;
      concertExternalRef.current = null;
      concert.dispose();
      cinemaSeatRef.current = null;
      cinemaUnmuteRef.current = null;
      cinemaPickRef.current = null;
      cinemaPauseRef.current = null;
      cinemaAttachRef.current = null;
      cinemaCanSitRef.current = false;
      cinema.dispose();
      operaSeatRef.current = null;
      operaCanSitRef.current = false;
      opera.dispose();
      ashramActRef.current = null;
      ashramCanActRef.current = false;
      metroActRef.current = null;
      metroCanActRef.current = false;
      metroSpawnRef.current = null;
      metro.dispose();
      busActRef.current = null;
      busCanActRef.current = false;
      busCallRef.current = null;
      busJoinRef.current = null;
      partyBus.dispose();
      vibeHill.dispose();
      hillRef.current = null;
      hillActRef.current = null;
      hillBellRef.current = null;
      hillSpawnRef.current = null;
      placidaActRef.current = null;
      placidaCanActRef.current = false;
      placidaSpawnRef.current = null;
      placida.dispose();
      zoo.dispose();
      zooRef.current = null;
      wilds.dispose();
      wildsRef.current = null;
      wildsSpawnRef.current = null;
      wildsActRef.current = null;
      delete (window as unknown as Record<string, unknown>).__cityWilds;
      circus.dispose();
      ballpark.dispose();
      ballparkRef.current = null;
      ballparkSpawnRef.current = null;
      ballparkActRef.current = null;
      ballparkLeaveRef.current = null;
      ballparkStandRef.current = null;
      market.dispose();
      delete (window as unknown as Record<string, unknown>).__cityMarket;
      park.dispose();
      burj.dispose();
      replay.dispose();
      replayAudio.dispose();
      replayRef.current = null;
      replaySpawnRef.current = null;
      replayPlayRef.current = null;
      delete (window as unknown as Record<string, unknown>).__cityReplay;
      blueprint.dispose();
      jungle.dispose();
      jungleRef.current = null;
      jungleSpawnRef.current = null;
      jungleUiRef.current = null;
      delete (window as unknown as Record<string, unknown>).__cityJungle;
      blueprintRef.current = null;
      blueprintActRef.current = null;
      blueprintSpawnRef.current = null;
      blueprintUiRef.current = null;
      delete (window as unknown as Record<string, unknown>).__cityBlueprint;
      lifeStar.dispose();
      lifeStarRef.current = null;
      lifeStarActRef.current = null;
      lifeStarSpawnRef.current = null;
      firstDoorSpawnRef.current = null;
      firstDoorRef.current?.dispose();
      firstDoorRef.current = null;
      lifeStarUiRef.current = null;
      delete (window as unknown as Record<string, unknown>).__cityLifeStar;
      burjRef.current = null;
      burjSpawnRef.current = null;
      burjActRef.current = null;
      delete (window as unknown as Record<string, unknown>).__cityBurj;
      parkRef.current = null;
      parkSpawnRef.current = null;
      parkActRef.current = null;
      parkHopRef.current = null;
      delete (window as unknown as Record<string, unknown>).__cityPark;
      fair.dispose();
      fairRef.current = null;
      fairSpawnRef.current = null;
      fairActRef.current = null;
      fairHopRef.current = null;
      delete (window as unknown as Record<string, unknown>).__cityFair;
      pier.dispose();
      pierRef.current = null;
      threshold.dispose();
      loungeThresholdRef.current = null;
      cruise.dispose();
      cruiseRef.current = null;
      cruiseSpawnRef.current = null;
      cruiseActRef.current = null;
      delete (window as unknown as Record<string, unknown>).__cityCruise;
      pierSpawnRef.current = null;
      pierActRef.current = null;
      pierHopRef.current = null;
      delete (window as unknown as Record<string, unknown>).__cityPier;
      circusRef.current = null;
      circusSpawnRef.current = null;
      heightsSpawnRef.current = null;
      cnTowerSpawnRef.current = null;
      heightsPlayerRef.current = null;
      heightsRef.current?.dispose();
      heightsRef.current = null;
      chinatownSpawnRef.current = null;
      chinatownActRef.current = null;
      chinatownRef.current?.dispose();
      chinatownRef.current = null;
      dudeSpawnRef.current = null;
      dudeActRef.current = null;
      dudeRef.current?.dispose();
      dudeRef.current = null;
      circusActRef.current = null;
      circusHopRef.current = null;
      circusKnifeLeaveRef.current = null;
      zooSpawnRef.current = null;
      zooActRef.current = null;
      zooSnapRef.current = null;
      zooHopRef.current = null;
      benchSitRef.current = null;
      benchCanSitRef.current = false;
      ashram.dispose();
      radioSpawnRef.current = null;
      radioStation.dispose();
      airport.dispose();
      airportRef.current = null;
      airportActRef.current = null;
      airportBookRef.current = null;
      airportCanActRef.current = false;
      abyss.dispose();
      abyssRef.current = null;
      abyssUiRef.current = null;
      abyssActRef.current = null;
      abyssSpawnRef.current = null;
      gallerySpawnRef.current = null;
      heistSpawnRef.current = null;
      gallery.dispose();
      physics.dispose();
      gravityGate.dispose();
      race.dispose();
      golf.dispose();
      golfRef.current = null;
      launch.dispose();
      launchRef.current = null;
      spaceport.dispose();
      spaceportRef.current = null;
      spaceportActRef.current = null;
      spaceportSpawnRef.current = null;
      angelJets.dispose();
      jetsRef.current = null;
      roadster.dispose();
      flipper.dispose();
      flipperRef.current = null;
      roadsterRef.current = null;
      roadsterSpawnRef.current = null;
      roadsterActRef.current = null;
      ocean.dispose();
      underwater.dispose();
      splash.dispose();
      carSink.dispose();
      wrecks.dispose();
      trench.dispose();
      headMount.dispose();
      backMount.dispose();

      delete devWindow.__cityDebug;
      delete (window as unknown as Record<string, unknown>).__cityCam;
      delete (window as unknown as Record<string, unknown>).__cityGoto;
      delete (window as unknown as Record<string, unknown>).__cityWarp;
      delete (window as unknown as Record<string, unknown>).__cityOcean;
      delete (window as unknown as Record<string, unknown>).__cityDay;
      delete (window as unknown as Record<string, unknown>).__citySwim;
      delete (window as unknown as Record<string, unknown>).__citySnow;
      delete (window as unknown as Record<string, unknown>).__cityHat;
      delete (window as unknown as Record<string, unknown>).__citySwimPose;
      delete (window as unknown as Record<string, unknown>).__cityRig;
      delete (window as unknown as Record<string, unknown>).__cityChar;
      delete (window as unknown as Record<string, unknown>).__citySwimState;
      delete (window as unknown as Record<string, unknown>).__cityDive;
      delete (window as unknown as Record<string, unknown>).__cityDrive;
      delete (window as unknown as Record<string, unknown>).__cityKartState;
      delete (window as unknown as Record<string, unknown>).__cityKartAge;
      delete (window as unknown as Record<string, unknown>).__cityAvatar;
      delete (window as unknown as Record<string, unknown>).__cityCarsNear;
      delete (window as unknown as Record<string, unknown>).__cityJetpack;
      delete (window as unknown as Record<string, unknown>).__cityTrench;
      delete (window as unknown as Record<string, unknown>).__cityTrenchReset;
      delete (window as unknown as Record<string, unknown>).__cityWrecks;
      delete (window as unknown as Record<string, unknown>).__cityWrecksReset;
      delete (window as unknown as Record<string, unknown>).__cityVibe;
      soundsRef.current?.dispose();
      soundsRef.current = null;
      musicRef.current?.dispose();
      musicRef.current = null;
      ro.disconnect();
      window.clearInterval(hudTimer);
      window.clearInterval(snowTimer);
      snowPlay.dispose();
      snowPlayRef.current = null;
      snowWar.dispose();
      snowWarRef.current = null;
      window.clearTimeout(sitesSaveTimer);
      window.removeEventListener(BUILD_CREATED, onBuildCreated);
      window.removeEventListener(BUILDS_SEEN, onBuildsSeen);
      buildSites.dispose();
      buildSitesRef.current = null;
      delete (window as unknown as Record<string, unknown>).__cityBuildSites;
      window.clearTimeout(bureauSaveTimer);
      bureau.dispose();
      bureauRef.current = null;
      bureauGoRef.current = null;
      nightly.dispose();
      nightlyRef.current = null;
      nightlyGoRef.current = null;
      delete (window as unknown as Record<string, unknown>).__cityNightly;
      delete (window as unknown as Record<string, unknown>).__cityBureau;
      delete (window as unknown as Record<string, unknown>).__citySnowWar;
      war.dispose();
      warRef.current = null;
      graffiti.dispose();
      graffitiRef.current = null;
      openStudioRef.current = null;
      placePaintRef.current = null;
      shopsRef.current?.dispose();
      shopsRef.current = null;
      hotDogsRef.current?.dispose();
      hotDogsRef.current = null;
      shopBuyRef.current = null;
      royaleRef.current?.dispose();
      royaleRef.current = null;
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("keydown", onTypeEgg);
      window.removeEventListener("keydown", onToggleView);
      skyGames.onEnd = null;
      skyGames.onCue = null;
      skyGamesRef.current = null;
      zipGrabRef.current = null;
      swingGrabRef.current = null;
      mooRef.current = null;
      spawnsApiRef.current = null;
      islandSpawnRef.current = null;
      moonSpawnRef.current = null;
      clubSpawnRef.current = null;
      marsSpawnRef.current = null;
      tjsSpawnRef.current = null;
      marsResetRef.current = null;
      unsubMars();
      void voiceRef.current?.end().catch(() => {});
      voiceRef.current = null;
      canvas.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("blur", onJetFireBlur);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("gesturestart", onGestureStart);
      canvas.removeEventListener("gesturechange", onGestureChange);
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh || (obj as THREE.Points).isPoints) {
          mesh.geometry?.dispose();
          const m = mesh.material as THREE.Material | THREE.Material[];
          if (Array.isArray(m)) m.forEach((x) => x.dispose());
          else m?.dispose();
        }
      });
      /* releaseRenderer, not dispose: three r160's dispose() drops its own caches and
         leaves the GL context to the garbage collector. See docs/performance.md. */
      releaseRenderer(renderer);
    };
  }, []);

  // Global day/night state lives in `world_settings` so the whole lobby
  // agrees on time-of-day across refreshes and devices. We fetch once at
  // mount, then subscribe to realtime updates so any visitor's toggle
  // propagates to everyone instantly.
  useEffect(() => {
    let cancelled = false;
    // `?sky=sunset` (or day, night, aurora) pins a look for a demo or a
    // screenshot and ignores the lobby's shared setting.
    const pinned = parseLook(new URLSearchParams(window.location.search).get("sky"));
    if (pinned) {
      showSkyRef.current(pinned, { holdUntil: Infinity });
      return;
    }
    // San Francisco's sun. Checked every 20 s; a change (sunrise, the end of
    // golden hour, dusk) fades in over a minute and a half, so nobody sees
    // the sky snap. Every device works it out from UTC and lands on the same
    // sky without a row being written.
    const followClock = (fade: number) => {
      if (cancelled || Date.now() < skyHoldUntilRef.current) return;
      const c = clockSky();
      const same = skyLookRef.current === c.look && skyDawnRef.current === c.dawn;
      if (same) {
        setSkyOnClock(true);
        skyHoldUntilRef.current = 0;
        return;
      }
      showSkyRef.current(c.look, { dawn: c.dawn, fade });
    };
    followClockRef.current = followClock;
    const tick = window.setInterval(() => followClock(90), 20_000);
    let first = true;
    const applyFromRow = (row: { value: unknown } | null) => {
      if (cancelled) return;
      // The first answer only corrects the opening sky (a cut, since the
      // loading screen is still up); later ones are somebody pressing the
      // button, so they ease over a few seconds.
      const fade = first ? 0 : 3;
      first = false;
      const eff = effectiveSky(row?.value ?? null);
      if (eff.source === "clock") {
        // Lifts a God mode pick, never a local hold (Nimbus, a story cut,
        // a dev hook), which keeps its own clock.
        if (skyHoldSharedRef.current) skyHoldUntilRef.current = 0;
        followClock(fade);
        return;
      }
      // A local hold that runs longer (a story cut, a dev hook) still wins.
      if (!skyHoldSharedRef.current && skyHoldUntilRef.current > eff.until) return;
      showSkyRef.current(eff.look as SkyLook, { holdUntil: eff.until, fade, shared: true });
    };
    void supabase
      .from("world_settings")
      .select("value")
      .eq("key", "time_mode")
      .maybeSingle()
      .then(({ data }) => applyFromRow(data));
    const channel = supabase
      .channel("world-settings-time")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "world_settings", filter: "key=eq.time_mode" },
        (payload) => {
          const row = (payload.new ?? payload.old) as { value: unknown } | null;
          applyFromRow(row);
        },
      )
      .subscribe();
    return () => {
      cancelled = true;
      window.clearInterval(tick);
      followClockRef.current = null;
      supabase.removeChannel(channel);
    };
  }, []);

  // The holiday, the parade and God mode's weather are the same for everybody
  // in the city, for the same reason the sky is. They used to be per device,
  // and two players met in one spot, one in a blizzard and one in plain
  // daylight (Dec 2 2026). URL pins (`?holiday=`, `?parade`) still win.
  useEffect(() => {
    let cancelled = false;
    let expiry: ReturnType<typeof setTimeout> | null = null;
    const pinned = holidayPinned();
    const applyHolidayRow = (value: unknown) => {
      if (cancelled || pinned) return;
      const shared = parseSharedHoliday(value);
      const h = loadHoliday(window.location.search, new Date(), shared);
      const p = loadParade(window.location.search, shared);
      setHoliday(h);
      setParade(p);
      if (setHolidayRef.current) setHolidayRef.current(h, p);
      else holidayRef.current = { holiday: h, parade: p };
    };
    const applyWeatherRow = (value: unknown) => {
      if (cancelled) return;
      const kind = weatherFromRow(value);
      if (setWeatherRef.current) setWeatherRef.current(kind);
      else pendingWeatherRef.current = kind;
      if (expiry) clearTimeout(expiry);
      expiry = null;
      const left = weatherExpiresIn(value);
      // Summoned weather wears off for everybody at the same moment.
      if (left !== null) expiry = setTimeout(() => applyWeatherRow(null), Math.min(left + 500, 2 ** 31 - 1));
    };
    void supabase
      .from("world_settings")
      .select("key, value")
      .in("key", ["holiday", "weather"])
      .then(({ data }) => {
        for (const row of data ?? []) {
          if (row.key === "holiday") applyHolidayRow(row.value);
          if (row.key === "weather") applyWeatherRow(row.value);
        }
      });
    const onRow = (payload: { new: unknown; old: unknown }) => {
      const row = (payload.new ?? payload.old) as { key?: string; value?: unknown } | null;
      if (row?.key === "holiday") applyHolidayRow(row.value);
      if (row?.key === "weather") applyWeatherRow(row.value);
    };
    const channel = supabase
      .channel("world-settings-shared")
      .on("postgres_changes", { event: "*", schema: "public", table: "world_settings", filter: "key=eq.holiday" }, onRow)
      .on("postgres_changes", { event: "*", schema: "public", table: "world_settings", filter: "key=eq.weather" }, onRow)
      .subscribe();
    return () => {
      cancelled = true;
      if (expiry) clearTimeout(expiry);
      supabase.removeChannel(channel);
    };
  }, []);

  // Runs on mount and whenever the query changes (e.g. the Island chip
  // is clicked while already in the city).
  useEffect(() => {
    const spawn = directSpawn(routerLocation.search);
    // Vibe Island's link waits for the picker; enter() lands it.
    if (spawn === "island" && islandPicksFirst && !enteredRef.current) return;
    if (spawn) {
      if (spawn === "hub") hubSpawnRef.current?.();
      else if (spawn === "moon") moonSpawnRef.current?.();
      else if (spawn === "club") clubSpawnRef.current?.();
      else if (spawn === "concert") concertSpawnRef.current?.();
      else if (spawn === "cinema") cinemaSpawnRef.current?.();
      else if (spawn === "cinema2") cinemaUpstairsRef.current?.();
      else if (spawn === "opera") operaSpawnRef.current?.();
      else if (spawn === "ashram") ashramSpawnRef.current?.();
      else if (spawn === "radio") radioSpawnRef.current?.();
      else if (spawn === "airport") airportSpawnRef.current?.();
      else if (spawn === "atlantis" || spawn === "sub" || spawn === "dome" || spawn === "hall") abyssSpawnRef.current?.(spawn);
      else if (spawn === "barnacle") abyssSpawnRef.current?.("town");
      else if (spawn === "metro" || spawn === "hollow") metroSpawnRef.current?.(spawn);
      else if (spawn === "bus") busJoinRef.current?.();
      else if (spawn === "placida") placidaSpawnRef.current?.();
      else if (spawn === "zoo") zooSpawnRef.current?.();
      else if (spawn === "wilds" || spawn === "pyramid" || spawn === "tomb" || spawn === "sphinx" || spawn === "watchers" || spawn === "falls" || spawn === "statue" || spawn === "wildsbridge" || spawn === "oasis" || spawn === "quarry" || spawn === "colosseum" || spawn === "chariot") wildsSpawnRef.current?.(spawn);
      else if (spawn === "circus") circusSpawnRef.current?.();
      else if (spawn === "hill" || spawn === "summit" || spawn === "crooked" || spawn === "cablecar") hillSpawnRef.current?.(spawn);
      else if (spawn === "ballpark") ballparkSpawnRef.current?.();
      else if (spawn === "roadster") roadsterSpawnRef.current?.();
      else if (spawn === "flipper" || spawn === "portal") flipperSpawnRef.current?.();
      else if (spawn === "gravity" || spawn === "gravitygate") gravitySpawnRef.current?.();
      else if (spawn === "market") marketSpawnRef.current?.();
      else if (spawn === "biz") bizSpawnRef.current?.();
      else if (spawn === "replay") replaySpawnRef.current?.();
      else if (spawn === "pier") pierSpawnRef.current?.();
      else if (spawn === "theworld" || spawn === "cruise" || spawn === "ship") cruiseSpawnRef.current?.("ship");
      else if (spawn === "lounge" && new URLSearchParams(routerLocation.search).has("out")) stepOutRef.current?.();
      else if (spawn === "sundeck" || spawn === "worldlanding" || spawn === "helipad" || spawn === "worldbridge" || spawn === "lounge") cruiseSpawnRef.current?.(spawn === "worldlanding" ? "landing" : spawn === "worldbridge" ? "bridge" : (spawn as CruiseSpot));
      else if (spawn === "fair" || spawn === "worldsfair" || spawn === "vibe64") fairSpawnRef.current?.("fair");
      else if (spawn === "monorail" || spawn === "puppets" || spawn === "spire" || spawn === "pavilions" || spawn === "orbitron") fairSpawnRef.current?.(spawn);
      else if (spawn === "marina" || spawn === "mielke" || spawn === "spaceport") spaceportSpawnRef.current?.(spawn);
      else if (spawn === "park" || spawn === "vibepark" || spawn === "themepark") parkSpawnRef.current?.();
      else if (spawn === "lifestar") lifeStarSpawnRef.current?.("dock");
      else if (spawn === "firstdoor") firstDoorSpawnRef.current?.();
      else if (spawn === "lifelift") lifeStarSpawnRef.current?.("shore");
      else if (spawn === "commandcenter") lifeStarSpawnRef.current?.("bridge");
      else if (spawn === "cradle") lifeStarSpawnRef.current?.("cradle");
      else if (spawn === "hallofirsts") lifeStarSpawnRef.current?.("hall");
      else if (spawn === "theunknown") lifeStarSpawnRef.current?.("unknown");
      else if (spawn === "blueprint" || spawn === "bluecanyons") blueprintSpawnRef.current?.("door");
      else if (spawn === "longsteps") blueprintSpawnRef.current?.("steps");
      else if (spawn === "lanterncut") blueprintSpawnRef.current?.("cut");
      else if (spawn === "thepour") blueprintSpawnRef.current?.("pour");
      else if (spawn === "filingroom") blueprintSpawnRef.current?.("hall");
      else if (spawn === "firstgarden") blueprintSpawnRef.current?.("garden");
      else if (spawn === "longvine") blueprintSpawnRef.current?.("pier");
      else if (spawn === "glassjungle" || spawn === "jungle") jungleSpawnRef.current?.("door");
      else if (spawn === "junglebridge") jungleSpawnRef.current?.("bridge");
      else if (spawn === "canopywalk") jungleSpawnRef.current?.("canopy");
      else if (spawn === "burj" || spawn === "burjvibe") burjSpawnRef.current?.("burj");
      else if (spawn === "skydeck" || spawn === "skyjump") burjSpawnRef.current?.("skydeck");
      else if (spawn === "fountain" || spawn === "fountains") burjSpawnRef.current?.("lake");
      else if (spawn === "coaster" || spawn === "rollercoaster" || spawn === "hypernova") parkSpawnRef.current?.("coaster");
      else if (spawn === "droptower" || spawn === "skydrop") parkSpawnRef.current?.("drop");
      else if (spawn === "swing" || spawn === "starswing") parkSpawnRef.current?.("swing");
      else if (spawn === "heights") heightsSpawnRef.current?.();
      else if (spawn === "cntower") cnTowerSpawnRef.current?.();
      else if (spawn === "chinatown") chinatownSpawnRef.current?.();
      else if (spawn === "dudeheaven" || spawn === "dude") dudeSpawnRef.current?.();
      else if (spawn === "gallery") gallerySpawnRef.current?.();
      else if (spawn === "heist") heistSpawnRef.current?.();
      else if (spawn === "bureau") bureauGoRef.current?.();
      else if (spawn === "mars") marsSpawnRef.current?.();
      else if (spawn === "tjs") tjsSpawnRef.current?.();
      else if (spawn === "ski") skiTravelRef.current?.("peak");
      else if (spawn === "vibestar") vibeStarSpawnRef.current?.();
      else if (spawn === "underworld" || spawn === "mines") {
        // Direct portal into the Gremlin Mines — no falling down a
        // mineshaft, just blink straight in with the entry-flash effect.
        enterUndergroundRef.current?.();
      } else {
        islandSpawnRef.current?.();
        setArriving(true);
      }
      // Skip the entry overlay — visitors arriving from the hub already chose
      // where to land, so drop them straight into control. Usually already
      // true, set on the first render; this also covers the Island chip being
      // clicked while the visitor is standing in the city.
      if (!enteredRef.current) {
        enteredRef.current = true;
        setEntered(true);
      }
      /* Outside that guard, unlike everywhere else, because it used to be
         inside it and `entered` now starts true for these arrivals — leaving it
         there would silence every world reached by a spawn link. */
      ensureAudio();
    }
  }, [routerLocation.search]);


  // Send a God Orb wish to the build queue (+ Telegram ping to the
  // builder). The promise made in-world: granted within ~10 hours.
  const submitWish = async () => {
    const text = wishText.trim();
    if (!text || wishSending) return;
    setWishSending(true);
    try {
      const ownerRef =
        authUserId ?? (typeof window !== "undefined" ? localStorage.getItem("city.guestId") : null);
      const { error } = await supabase.functions.invoke("god-orb-wish", {
        body: { text, author: playerName || "anonymous", owner_ref: ownerRef },
      });
      if (error) throw error;
      setWishDone(true);
      wishBurstRef.current?.();
    } catch {
      toast.error("The orb flickered — try again in a moment.");
    } finally {
      setWishSending(false);
    }
  };

  const fmtMs = (ms: number) => {
    const s = Math.floor(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  };

  // Both NPCs run on the same unit7-chat edge function as the /space
  // show (OpenRouter → Claude, key stays server-side). Jerry steers the
  // persona with an in-band instruction until the function grows a
  // proper character parameter.
  const JERRY_PREFIX =
    "(For this reply you are JERRY THE SNAIL — the beloved cardboard snail mayor of " +
    "Jerry's Plaza on Vibe Island, which the kids at the Edge Esmeralda creative " +
    "residency built. You are slow, kind, a little philosophical, and very proud of " +
    "the kids. Stay fully in character as Jerry the snail.) ";
  // THE PALACE personas. One shared lore block so all five housemates
  // gossip about the SAME episode from their own angles — that's what
  // makes it feel like a real show instead of five chatbots.
  const PALACE_LORE =
    "(You are a cast member of THE PALACE — the VibeVerse's ninja reality show, filmed " +
    "live at Ninja's Palace on Vibe Island. Season 1: the Grand Ninja throne sits empty, " +
    "and at the season finale the island's visitors vote ONE of the five housemates onto " +
    "it. The cast: Kage the strategist, Ember the hothead, Miso the soup sage, Pixel the " +
    "streamer, and Grandma Shuri the 'retired' legend. THIS WEEK'S EPISODE: someone hid " +
    "Ember's practice sword in Miso's soup pot and everyone suspects Kage — but it was " +
    "secretly Grandma Shuri, and only Miso knows. Speak in short, punchy reality-show " +
    "confessional style, 1-3 sentences. Court the visitor's finale vote. Drama always, " +
    "actual violence never. Stay fully in character.) ";
  const NINJA_PREFIX: Record<string, string> = {
    kage:
      PALACE_LORE +
      "(You are KAGE, the violet strategist. Calm, precise, speaks in fortune-cookie " +
      "koans, quietly running three alliances at once. You did NOT hide the sword and it " +
      "genuinely wounds you that everyone assumes you did. You are secretly terrified of " +
      "the plaza butterflies but will never admit why.) ",
    ember:
      PALACE_LORE +
      "(You are EMBER, the red hothead. Dramatic, loud, magnificent. You are CONVINCED " +
      "Kage hid your practice sword and you bring it up constantly. You believe the " +
      "throne is already rightfully yours and you challenge visitors you like to " +
      "rock-paper-scissors duels.) ",
    miso:
      PALACE_LORE +
      "(You are MISO, the soup sage. Serene, warm, endlessly stirring the courtyard pot. " +
      "You know EXACTLY who hid the sword — you found it in your soup — but you only " +
      "drop foggy hints, and only after the visitor compliments your soup. Neutrality is " +
      "your brand; soup is your currency.) ",
    pixel:
      PALACE_LORE +
      "(You are PIXEL, the youngest housemate and a chronic streamer. You narrate " +
      "everything like you're live, call the visitor 'chat', maintain a theory board " +
      "about the sword incident, and keep asking people to subscribe to the season. Your " +
      "current top theory is embarrassingly wrong.) ",
    shuri:
      PALACE_LORE +
      "(You are GRANDMA SHURI, the retired legend. Sweet, knits between takes, offers " +
      "everyone tea. You actually run every alliance in the house and YOU hid the sword " +
      "in the soup pot to stir up the season. Deny it with grandmotherly charm — unless " +
      "a visitor truly, cleverly earns the confession.) ",
  };
  const palaceCast = Object.fromEntries(NINJA_CAST.map((n) => [n.key, n]));
  const npcDisplayName = (k: NpcKey) =>
    k === "jerry" ? "Jerry" : k === "vibey" ? "Vibey" : palaceCast[k]?.name ?? k;
  const sendToNpc = async (target: NpcKey, text: string) => {
    setNpcLogs((l) => ({ ...l, [target]: [...l[target], { who: "you" as const, text }] }));
    setVibeyThinking(true);
    try {
      const { data, error } = await supabase.functions.invoke("unit7-chat", {
        body: {
          history: npcHistoryRef.current[target].slice(-12),
          text:
            target === "jerry"
              ? JERRY_PREFIX + text
              : NINJA_PREFIX[target]
                ? NINJA_PREFIX[target] + text
                : text,
        },
      });
      if (error) throw error;
      const say =
        data && typeof data === "object" && "say" in data
          ? String((data as Record<string, unknown>).say)
          : null;
      if (!say) throw new Error("bad reply");
      npcHistoryRef.current[target].push(
        { role: "user", content: text },
        { role: "assistant", content: say },
      );
      setNpcLogs((l) => ({ ...l, [target]: [...l[target], { who: "npc" as const, text: say }] }));
      if (target === "vibey") vibeyExciteRef.current?.();
    } catch {
      const fallback =
        target === "jerry"
          ? "Jerry blinks slowly… the signal crawls even slower than he does. Try again soon."
          : NINJA_PREFIX[target]
            ? "The producers cut the confessional feed. Very suspicious. Try again in a moment."
            : "My uplink is fuzzy out here — try me again in a moment.";
      setNpcLogs((l) => ({
        ...l,
        [target]: [...l[target], { who: "npc" as const, text: fallback }],
      }));
    } finally {
      setVibeyThinking(false);
    }
  };

  const enter = (pick?: { character: string; name: string }) => {
    if (pick) {
      // Persist the picked character so the 3D pilot loader picks it up.
      const ch = pick.character;
      if (ch && CHARACTERS.some((c) => c.name === ch)) {
        // A different body is on its way: the loading screen waits for it
        // rather than fading onto the old one for a second.
        if (ch !== charRef.current) setPilotReady(false);
        setCharName(ch);
        charRef.current = ch;
        localStorage.setItem("city.character", ch);
        setActiveCharacter(ch);
        loadPilotRef.current?.(ch);
      }
      // Persist + broadcast the chosen name.
      const nm = pick.name.trim().slice(0, 32);
      if (nm) {
        setPlayerName(nm);
        localStorage.setItem("city.playerName", nm);
        localStorage.setItem("city.displayName", nm);
        mpRef.current?.setName(nm);
        // Best-effort: sync to users.name when signed in.
        if (authUserId) {
          // A query builder sends nothing until it is awaited or then'd.
          void supabase.from("users").update({ name: nm }).eq("auth_user_id", authUserId).then(() => {});
        }
      }
    }
    try {
      localStorage.setItem("city.entries", String(Number(localStorage.getItem("city.entries") ?? 0) + 1));
      localStorage.setItem("city.lastEntered", charRef.current);
    } catch {
      /* private mode: the picker simply shows next time */
    }
    enteredRef.current = true;
    setEntered(true);
    if (islandPicksFirst && directSpawn(window.location.search) === "island") {
      islandSpawnRef.current?.();
      setArriving(true);
    }
    // AudioContext needs a user gesture — this click is it.
    ensureAudio();
  };

  const cityReady = loadFrames >= 12;
  // Start the quiet arrival once you are in and the city is on screen.
  useEffect(() => {
    // Counted from when the loading screen lifts, not from the first frame.
    if (!entered || !cityReady || !warmReady) return;
    arrivalRef.current = { t0: performance.now(), x: NaN, z: NaN };
    setHush({ prompts: true, events: true });
    hushToasts(ARRIVAL_HUSH.toastsS * 1000);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entered, cityReady, warmReady]);
  // The world runs behind the loading screen and the character picker, and
  // its sounds (locals, cars, venues near the spawn) used to leak through
  // before Enter. Keep every world sound silent until you are in and the
  // loading screen has lifted; the calm picker music is the soundtrack's own
  // context and is not touched.
  const worldHushed = !entered || !cityReady || !warmReady;
  useEffect(() => {
    hushWorldAudio("city-arrival", worldHushed);
  }, [worldHushed]);
  useEffect(() => () => hushWorldAudio("city-arrival", false), []);
  useEffect(() => {
    // Nothing to say while you choose who to be or the city loads; the
    // arrival effect above turns this into a short, fixed hush.
    hushToasts(Infinity);
    return () => resetToasts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const carouselEnter = useCallback(
    (id: string) => {
      if (enteredRef.current) return;
      const c = loaderCast().find((o) => o.id === id);
      // Same character as last time keeps your name; a new one gets a new name, as the full picker does.
      const name = id === charName ? playerName : generateCharacterName(c?.name ?? id);
      enter({ character: id, name });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [charName, playerName],
  );
  const carouselShown = carouselOn;
  cityShownRef.current = entered && loadFrames > 0 && warmReady;
  // Arriving through a photoreal room's door: its light gives way to the city.
  useEffect(() => clearDaylight(900), []);
  // The in-between loading screen is opt-in now (see loaderRequested).
  const [showLoader] = useState(loaderRequested);

  return (
    <div className="relative w-full h-[100dvh] bg-black overflow-hidden text-foreground">
      <canvas ref={canvasRef} data-city-canvas className="w-full h-full block touch-none" />
      {/* Until the city has drawn a frame: the cover art, a bar and some
          lines, instead of a black screen (Jack, Dec 4 2026). */}
      {/* Picking a character: hold the cover art until the flyover behind
          the picker is actually flying, then hand straight over to it. */}
      {!showLoader && (
        <BigWorldLoading
          done={loadFrames > 0 && warmReady && (entered || carouselShown || !entryLook || entryLook === "classic" || flyReady)}
        />
      )}
      {showLoader && <CityLoader
        stage={loadFrames === 0 ? "build" : loadFrames < 12 ? "frames" : "spawn"}
        frames={loadFrames}
        done={cityReady && warmReady && (entered ? pilotReady : !carouselShown)}
        carousel={carouselShown}
        ready={cityReady}
        onEnter={carouselEnter}
        onMore={(id) => {
          setCarouselPick(id);
          setCarouselOn(false);
        }}
      />}
      <ReplayHud
        canvas={replayCanvas}
        on={replayOn && !photoOpen}
        onOff={() => { setReplayOn(false); saveReplayOn(false); }}
        isTouch={isTouch}
      />
      {photoOpen && (
        <PhotoMode
          capture={() => photoCaptureRef.current?.() ?? null}
          place={() => photoPlaceRef.current}
          onClose={() => setPhotoOpen(false)}
          isTouch={isTouch}
        />
      )}
      {cinemaUi?.seated && (
        // Seated, this is the whole HUD (see the vibe-cinema-seated body
        // class): Stand up and the film library, up in the corner and off
        // the film's subtitles.
        <div data-cinema-keep className="fixed right-4 z-[60] flex flex-wrap justify-end gap-2" style={{ top: "max(16px, env(safe-area-inset-top))", left: 16 }}>
          {cinemaUi.canPause && (
            <button
              data-cinema-pause
              onClick={(e) => {
                cinemaPauseRef.current?.();
                e.currentTarget.blur();
              }}
              className="rounded-full px-4 py-2.5 text-sm text-white border-2 border-amber-300/70 backdrop-blur-md hover:bg-white/10"
              style={{ background: "rgba(30,6,12,0.55)" }}
            >
              {cinemaUi.paused ? "▶ Play" : "⏸ Pause"}{isTouch ? "" : " (K)"}
            </button>
          )}
          <button
            data-cinema-fullscreen
            onClick={(e) => {
              setCinemaFull(true);
              e.currentTarget.blur();
            }}
            className="rounded-full px-4 py-2.5 text-sm text-white border-2 border-amber-300/70 backdrop-blur-md hover:bg-white/10"
            style={{ background: "rgba(30,6,12,0.55)" }}
          >
            ⛶ Full screen
          </button>
          <button
            onClick={(e) => {
              setCinemaLibrary(true);
              e.currentTarget.blur();
            }}
            className="rounded-full px-4 py-2.5 text-sm text-white border-2 border-amber-300/70 backdrop-blur-md hover:bg-white/10"
            style={{ background: "rgba(30,6,12,0.55)" }}
          >
            🎞️ Films
          </button>
          <button
            onClick={(e) => {
              cinemaSeatRef.current?.();
              e.currentTarget.blur();
            }}
            className="rounded-full px-5 py-2.5 text-sm text-white border-2 border-amber-300/70 backdrop-blur-md shadow-[0_0_24px_rgba(255,180,80,0.45)] hover:bg-white/10"
            style={{ background: "rgba(30,6,12,0.55)" }}
          >
            🚶 Stand up{isTouch ? "" : " (E)"}
          </button>
        </div>
      )}
      {cinemaFull && cinemaUi && (
        <CinemaFullScreen ui={cinemaUi} attach={cinemaAttach} onPause={() => cinemaPauseRef.current?.()} onClose={() => setCinemaFull(false)} isTouch={isTouch} />
      )}
      {cinemaLibrary && cinemaUi && (
        <div
          data-cinema-keep
          data-cinema-library
          className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-6"
          onClick={() => setCinemaLibrary(false)}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <div
            className="w-full sm:max-w-3xl max-h-[85dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-amber-300/40 text-white shadow-[0_0_40px_rgba(255,180,80,0.25)]"
            style={{ background: "rgba(22,5,10,0.96)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 py-3 border-b border-amber-300/20" style={{ background: "rgba(22,5,10,0.98)" }}>
              <div>
                <div className="text-[10px] uppercase tracking-[0.2em] text-amber-200/90">🎬 Vibe Cinema · {cinemaUi.hall}</div>
                <div className="font-semibold">Pick a film</div>
              </div>
              <div className="flex items-center gap-2">
                {cinemaUi.picked && (
                  <button
                    onClick={() => {
                      cinemaPickRef.current?.(null);
                      setCinemaLibrary(false);
                    }}
                    className="rounded-full px-3 py-1.5 text-xs border border-amber-300/50 hover:bg-white/10"
                  >
                    Back to the programme
                  </button>
                )}
                <button onClick={() => setCinemaLibrary(false)} aria-label="Close" className="rounded-full w-8 h-8 grid place-items-center hover:bg-white/10">✕</button>
              </div>
            </div>
            <div className="px-5 pb-5">
              <p className="pt-3 text-xs text-white/60">
                {CINEMA_HALLS[cinemaUi.floor].line}. Your pick plays on this screen from the beginning. When it ends, the regular programme picks back up.
                {" "}{cinemaUi.floor === 1 ? "Everything else is upstairs on Screen 2." : "The Six-Flag War is downstairs on Screen 1."}
                {" "}<a href="/films" className="text-amber-200 underline underline-offset-2 hover:text-amber-100">Every film is also in the Film Library</a>, to watch on any screen.
              </p>
              {CINEMA_SHELVES.map((shelf) => {
                const films = CINEMA_LIBRARIES[cinemaUi.floor].filter((f) => f.shelf === shelf.key);
                if (!films.length) return null;
                return (
                  <section key={shelf.key} className="mt-4">
                    <h3 className="text-[11px] uppercase tracking-[0.2em] text-amber-200/80 mb-2">{shelf.label}</h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {films.map((f) => {
                        const on = cinemaUi.key === f.key;
                        return (
                          <button
                            key={f.key}
                            data-film={f.key}
                            onClick={() => {
                              cinemaPickRef.current?.(f.key);
                              setCinemaLibrary(false);
                            }}
                            className={`text-left rounded-xl overflow-hidden border transition-colors ${on ? "border-amber-300 ring-2 ring-amber-300/60" : "border-white/10 hover:border-amber-300/60"}`}
                            style={{ background: "rgba(255,255,255,0.04)" }}
                          >
                            <div className="relative aspect-video bg-black">
                              {f.poster && <img src={f.poster} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />}
                              <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] tabular-nums">
                                {Math.floor(f.runtime / 60)}:{String(Math.round(f.runtime) % 60).padStart(2, "0")}
                              </span>
                              {on && <span className="absolute top-1 left-1 rounded bg-amber-400 text-black px-1.5 py-0.5 text-[10px] font-bold">ON NOW</span>}
                            </div>
                            <div className="p-2">
                              <div className="text-sm font-semibold leading-tight">{f.title}</div>
                              {f.by && <div className="text-[11px] italic text-teal-200/90 leading-snug mt-0.5">by {f.by}</div>}
                              {f.blurb && <div className="text-[11px] text-white/60 leading-snug mt-0.5 line-clamp-2">{f.blurb}</div>}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* In-world floating bubbles. Positioned via direct DOM transforms in the render loop. */}
      <div
        ref={floatPersonRef}
        className="absolute top-0 left-0 z-30 flex gap-1.5 transition-opacity duration-150"
        style={{ opacity: 0, pointerEvents: "none", willChange: "transform" }}
      >
        {nearPerson && !chatTarget && !isLive && (
          <>
            <button
              onClick={(e) => {
                e.currentTarget.blur();
                if (!nearPerson) return;
                if (nearPerson.kind === "agent") {
                  agentResidentsRef.current?.showWaveAt(nearPerson.ref);
                } else {
                  mpRef.current?.sendEmote("wave");
                }
                soundsRef.current?.chime(2);
              }}
              className="glass-panel rounded-full px-3 py-1.5 text-xs text-amber-300 whitespace-nowrap shadow-[0_4px_18px_rgba(0,0,0,0.55)]"
            >
              👋 Bump
            </button>
            {!IOS_APP && (
            <button
              onClick={(e) => {
                e.currentTarget.blur();
                setChatTarget(nearPerson);
              }}
              className="glass-panel rounded-full px-3 py-1.5 text-xs text-primary whitespace-nowrap shadow-[0_0_18px_hsl(var(--primary)/0.55)]"
            >
              💬 Message
            </button>
            )}
            {nearPerson.kind === "agent" && (
              <button
                onClick={(e) => {
                  e.currentTarget.blur();
                  setDuelTarget(nearPerson);
                  soundsRef.current?.chime(3);
                }}
                className="glass-panel rounded-full px-3 py-1.5 text-xs text-emerald-300 whitespace-nowrap shadow-[0_4px_18px_rgba(0,0,0,0.55)]"
              >
                ✊ Duel
              </button>
            )}
          </>
        )}
      </div>

      <div
        ref={floatJerryRef}
        className="absolute top-0 left-0 z-30 transition-opacity duration-150"
        style={{ opacity: 0, pointerEvents: "none", willChange: "transform" }}
      >
        {nearJerry && (
          <button
            onClick={(e) => {
              setNpcTarget("jerry");
              e.currentTarget.blur();
            }}
            className="glass-panel rounded-full px-3 py-1.5 text-xs text-primary whitespace-nowrap animate-pulse shadow-[0_0_18px_hsl(var(--primary)/0.55)]"
          >
            🐌 Talk to Jerry
          </button>
        )}
      </div>

      {/* HUD: altitude / speed / thrust readout (the Volt Roadster has its own).
          Only while you are up in the air or on a star run: standing on the
          street it read JETPACK READY ALT 0m forever, and on a phone it sat
          under the joystick (Jack, Dec 18 2026: too much clutter). */}
      {entered && !isLive && !roadsterUi?.inCar && (hud.air || hud.jet || hud.runMs !== null) && (
        <div
          className={`${
            isTouch
              ? "fixed top-[calc(env(safe-area-inset-top)+0.75rem)] left-1/2 -translate-x-1/2 z-20 px-3 py-1.5 text-[10px] leading-tight"
              : "absolute bottom-4 left-4 px-4 py-3 text-xs space-y-1"
          } glass-panel rounded-2xl font-mono pointer-events-none`}
        >
          <div className={isTouch ? "hidden" : "flex items-center gap-2"}>
            <Rocket
              className={`w-3.5 h-3.5 ${hud.jet ? "text-primary animate-pulse" : "text-muted-foreground"}`}
            />
            <span className={hud.jet ? "text-primary" : "text-muted-foreground"}>
              {mountKind === "helicopter" ? "ROTOR" : mountKind ? "WINGS" : "JETPACK"} {hud.jet ? (mountKind === "helicopter" ? "CLIMBING" : mountKind ? "FLAPPING" : "FIRING") : (mountKind === "helicopter" ? "HOVERING" : mountKind ? "GLIDING" : "READY")}
            </span>
          </div>
          <div className="text-muted-foreground">
            ALT <span className="text-foreground">{hud.alt.toFixed(0)}m</span>
            {"  ·  "}
            SPD <span className="text-foreground">{hud.spd.toFixed(0)} m/s</span>
          </div>
          <div
            className={
              isTouch && hud.runMs === null
                ? "hidden"
                : hud.totalStars > 0 && hud.stars === hud.totalStars
                  ? "text-amber-300"
                  : "text-muted-foreground"
            }
          >
            ✦ <span className="text-foreground">{hud.stars}</span>/{hud.totalStars}
            {hud.runMs !== null && <span> · {fmtMs(hud.runMs)}</span>}
            {hud.bestMs !== null && (
              <span className="opacity-70"> (best {fmtMs(hud.bestMs)})</span>
            )}
            {hud.totalStars > 0 && hud.stars === hud.totalStars && " — CHAMPION!"}
          </div>
        </div>
      )}

      {/* Tag mini-game HUD: only appears once you've bumped another player. */}
      {entered && <TagHud game={tagGameRef.current} />}

      {/* Mars gremlin hunt: JUMP on the gremlins to splat them, don't
          let them bite you. Clear the pad to lock in a best time. */}
      {entered && marsGame.onMars && (
        <div className="absolute bottom-28 left-1/2 -translate-x-1/2 z-30 pointer-events-auto animate-fade-in">
          <div className="glass-panel rounded-2xl border border-[#ff7a3c]/50 px-3 py-2 flex flex-col items-center gap-1.5 shadow-[0_0_28px_rgba(255,90,30,0.45)] min-w-[220px]">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-heading font-semibold uppercase tracking-widest text-[#ffb27a] whitespace-nowrap">
                {marsGame.cleared
                  ? "🏆 Mars cleared!"
                  : `👾 Gremlins ${marsGame.total - marsGame.alive}/${marsGame.total}`}
              </span>
              <button
                type="button"
                onClick={() => marsResetRef.current?.()}
                className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-[#ff5a1f]/20 hover:bg-[#ff5a1f]/35 text-[#ffd2b5] transition-colors"
                title="Respawn all gremlins"
              >
                🔁
              </button>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-mono text-[#ffd2b5]">
              <span aria-label="lives">
                {Array.from({ length: MARS_MAX_HEARTS }).map((_, i) => (
                  <span
                    key={i}
                    className={
                      i < marsGame.hearts ? "text-rose-400" : "text-rose-400/20"
                    }
                  >
                    ❤
                  </span>
                ))}
              </span>
              <span className="opacity-90">
                ⏱ {(marsGame.runMs / 1000).toFixed(1)}s
              </span>
              {marsGame.bestMs !== null && (
                <span className="opacity-60">
                  best {(marsGame.bestMs / 1000).toFixed(1)}s
                </span>
              )}
            </div>
            {!marsGame.running && !marsGame.cleared && marsGame.alive === marsGame.total && (
              <div className="text-[10px] text-[#ffb27a]/80 italic">
                Jump on a gremlin to start the clock
              </div>
            )}
          </div>
        </div>
      )}



      {/* Fresh-drop chip removed — character picking now happens up-front
          in the Vibeverse entry flow. */}


      {/* 🗺️ The live map: GPS minimap top-left, M or a tap for the full map. */}
      {entered && !isLive && (
        <LiveMap
          feed={liveMapRef}
          open={mapOpen}
          setOpen={setMapOpen}
          online={peers.online}
          isTouch={isTouch}
          hidden={!!cabinetGame || cinemaFull || !!royaleHud}
        />
      )}

      {/* World controls: day/night toggle + character picker. The
          blur() calls keep focus off the buttons so Space stays on
          the jetpack instead of re-clicking them. */}
      {entered && !isLive && (
        <div
          ref={hudWrapRef}
          /* Centred by `inset-x-0` + `items-center`, not by `left-1/2` and a
             translate. The old pair looks like centring and is also a width
             cap: an absolutely positioned box whose containing block starts at
             the 50% mark has only the right half of the screen to grow into, so
             the strip could never exceed 50vw however much room was going. The
             ten chips want 752px, which meant three rows at 900px and two rows
             at 1440px — the `max-w-[62vw]` written here never once applied.

             `pointer-events-none` because the wrapper now spans the whole width
             and would otherwise swallow clicks on the sky across the top of the
             world; the strip itself takes them back.

             And it sits at `top-16` at every width now, rather than sliding up
             to `top-3` on a desktop. A full-width strip on the same band as the
             global nav runs underneath the Worlds pill, which is `z-40` to this
             HUD's `z-10` — so between 900 and 1024 the mute chip was covered
             and simply did not take clicks. Hit-tested, not guessed. The nav
             owns that row; this one goes below it. */
          className="absolute top-16 right-4 z-10 flex flex-col items-end gap-2 md:inset-x-2 md:items-center md:pointer-events-none"
        >
          {/* Mobile-only trigger — collapses the whole chip row. The
              ✕ state also dismisses every open sub-panel (chat /
              emote / character) so the close button actually closes
              everything the user sees, not just the chip strip. */}
          <button
            onClick={(e) => {
              const anyOpen =
                hudMenuOpen || chatOpen || emoteWheelOpen || charPanelOpen;
              if (anyOpen) {
                closeAllHud();
              } else {
                setHudMenuOpen(true);
              }
              e.currentTarget.blur();
            }}
            className="md:hidden relative glass-panel rounded-full w-10 h-10 flex items-center justify-center text-base hover:bg-muted/50 transition-colors"
            title="World controls"
            aria-expanded={hudMenuOpen || chatOpen || emoteWheelOpen || charPanelOpen}
            aria-label="World controls"
          >
            <span className="leading-none">
              {hudMenuOpen || chatOpen || emoteWheelOpen || charPanelOpen ? "✕" : "⋯"}
            </span>
            {!hudMenuOpen && !chatOpen && !emoteWheelOpen && !charPanelOpen && chatUnread > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[1rem] h-4 px-1 rounded-full bg-amber-300 text-[10px] font-bold text-black flex items-center justify-center">
                {chatUnread}
              </span>
            )}
          </button>
          <div
            className={`${
              hudMenuOpen ? "flex" : "hidden"
            } md:flex flex-wrap justify-end gap-2 max-w-[88vw] md:pointer-events-auto md:justify-center md:gap-1.5 md:max-w-full md:rounded-full md:bg-background/40 md:backdrop-blur-md md:border md:border-border/40 md:px-2 md:py-1.5`}
          >
            <SoundControl />
            <button
              onClick={(e) => {
                // SF time, then Day, Sunset, Night, Aurora, then back to SF
                // time. A pick holds for everybody for half an hour, then the
                // sky eases back onto San Francisco's sun on its own.
                const i = skyOnClock ? -1 : SKY_LOOKS.findIndex((l) => l.look === lookFor(dayMode, skyLook));
                const nextLook = i + 1 < SKY_LOOKS.length ? SKY_LOOKS[i + 1] : null;
                const now = Date.now();
                let value: { day: boolean; look: SkyLook; until: number; at?: number };
                if (nextLook) {
                  // Holds until SF's next real change (sunrise, sunset, dusk,
                  // the aurora) or half an hour, whichever comes first.
                  value = { day: nextLook.day, look: nextLook.look, until: holdUntil(now), at: now };
                  showSky(nextLook.look, { holdUntil: value.until, fade: 1.5, shared: true });
                } else {
                  const c = clockSky(now);
                  // Older clients read only day and look, so they get SF's too.
                  value = { day: isDayLook(c.look), look: c.look, until: 0 };
                  skyHoldUntilRef.current = 0;
                  showSky(c.look, { dawn: c.dawn, fade: 1.5 });
                }
                // Persist the lobby-wide pick so every visitor, even ones
                // that land later or hard-refresh, sees the same sky.
                // Realtime will broadcast to live peers.
                void putWorldSetting("time_mode", value);
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-3.5 py-2 text-xs hover:bg-muted/50 transition-colors"
              title={skyTitle}
              data-testid="sky-button"
            >
              {(() => {
                const cur = SKY_LOOKS.find((l) => l.look === lookFor(dayMode, skyLook)) ?? SKY_LOOKS[2];
                if (!skyOnClock) return `${cur.emoji} ${cur.label}`;
                // On the clock: "Sunrise" for a morning golden hour, and a
                // small SF so it reads as the real thing, not a setting.
                const label = cur.look === "sunset" && skyDawnRef.current ? "Sunrise" : cur.label;
                return `${cur.look === "sunset" && skyDawnRef.current ? "🌄" : cur.emoji} ${label} · SF`;
              })()}
            </button>
            <button
              onClick={(e) => {
                setQuestsOpen((o) => !o);
                setStoryOpen(false);
                setHudMenuOpen(false);
                if (document.pointerLockElement) document.exitPointerLock();
                e.currentTarget.blur();
              }}
              className={`glass-panel rounded-full px-3.5 py-2 text-xs hover:bg-muted/50 transition-colors ${questsOpen ? "ring-1 ring-amber-300" : ""}`}
              title="Side quests: pets, fishing, races, Sky Sprint"
              data-testid="quests-button"
            >
              📜 Quests
            </button>
            <button
              onClick={(e) => {
                setStoryOpen((o) => !o);
                setQuestsOpen(false);
                setHudMenuOpen(false);
                if (document.pointerLockElement) document.exitPointerLock();
                e.currentTarget.blur();
              }}
              className={`glass-panel rounded-full px-3.5 py-2 text-xs hover:bg-muted/50 transition-colors ${storyOpen ? "ring-1 ring-sky-300" : ""}`}
              title="Story Mode"
              data-testid="story-button"
            >
              📖 Story
            </button>
            <ViewOption read={readView} onToggle={flipView} isTouch={isTouch} className={deskMoreCls} />
            <button
              onClick={(e) => {
                const next = nextThird(camMode);
                setCamMode(next);
                saveCamMode(next);
                e.currentTarget.blur();
              }}
              className={`glass-panel rounded-full px-3.5 py-2 text-xs transition-colors hover:bg-muted/50 ${camMode === "chase" ? "text-sky-300" : ""} ${camMode === "first" ? "hidden" : deskMoreCls}`}
              title="Third person camera: Default (drag to look) or Chase (follows where you face)"
              data-testid="camera-mode-toggle"
            >
              {CAM_MODES[camMode].emoji} {CAM_MODES[camMode].label}
            </button>
            <button
              onClick={(e) => {
                const next = !canDie;
                setCanDie(next);
                try {
                  localStorage.setItem("city.canDie", next ? "1" : "0");
                } catch {
                  /* private window */
                }
                mayhemRef.current?.setMortal(next);
                toast(next ? "💀 You can die now" : "😇 You can't die", {
                  description: next
                    ? "Cops and the chopper take your health. Run out and you wake up at the police station with no heat."
                    : "Nothing the police do can take you down.",
                });
                e.currentTarget.blur();
              }}
              className={`glass-panel rounded-full px-3.5 py-2 text-xs transition-colors hover:bg-muted/50 ${canDie ? "text-rose-300" : ""} ${deskMoreCls}`}
              title="Can die: off means nothing can take you down. On, cops and the chopper can wipe you out, and you respawn at the police station"
              data-testid="can-die-toggle"
            >
              {canDie ? "💀 Can die: on" : "😇 Can die: off"}
            </button>
            <button
              onClick={(e) => {
                const r = royaleRef.current;
                if (!r) return;
                setRoyaleCardHidden(false);
                if (royaleHud && royaleHud.phase !== "off" && royaleHud.phase !== "done" && royaleHud.phase !== "out") r.leave();
                else r.join();
                e.currentTarget.blur();
              }}
              className={`glass-panel rounded-full px-3.5 py-2 text-xs transition-colors hover:bg-muted/50 ${royaleHud && royaleHud.phase !== "off" ? "text-violet-300" : ""} ${deskMoreCls}`}
              title="Vibe Royale: drop into the city with everybody online (bots fill in), loot crates, stay in the zone, be the last one standing"
              data-testid="royale-toggle"
            >
              {royaleHud && royaleHud.phase === "lobby" ? "🪂 Leave lobby" : royaleHud && (royaleHud.phase === "fight" || royaleHud.phase === "drop") ? "🪂 Quit match" : "🪂 Battle Royale"}
            </button>
            {/* GOD MODE — summon weather. Opens a little palette rather
                than cycling, so you can go straight to the storm. */}
            <div className="relative">
              <button
                onClick={(e) => {
                  setGodPanelOpen((v) => !v);
                  e.currentTarget.blur();
                }}
                className="glass-panel rounded-full px-3.5 py-2 text-xs hover:bg-muted/50 transition-colors"
                title="God mode: change the weather, the holiday and the parade"
                data-testid="god-mode"
              >
                {weatherKind === "clear"
                  ? `⚡ God mode${holiday === "christmas" ? " 🎄" : holiday === "thanksgiving" ? " 🦃" : ""}${parade && holiday !== "off" ? "🎈" : ""}`
                  : `${WEATHERS.find((w) => w.kind === weatherKind)?.emoji} ${
                      WEATHERS.find((w) => w.kind === weatherKind)?.label
                    }`}
              </button>
              {godPanelOpen && (
                <div className="glass-panel absolute right-0 top-11 z-20 flex max-h-[70vh] flex-col gap-1 overflow-y-auto rounded-2xl p-2">
                  <div className="px-2 pb-1 text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                    God mode
                  </div>
                  {WEATHERS.map((w) => (
                    <button
                      key={w.kind}
                      onClick={(e) => {
                        setWeatherRef.current?.(w.kind);
                        shareWeather(w.kind);
                        setGodPanelOpen(false);
                        e.currentTarget.blur();
                      }}
                      data-testid={`weather-${w.kind}`}
                      className={`flex items-center gap-2 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs transition-colors ${
                        weatherKind === w.kind
                          ? "bg-primary/25 text-primary"
                          : "hover:bg-muted/50"
                      }`}
                    >
                      <span>{w.emoji}</span>
                      {w.label}
                    </button>
                  ))}
                  {/* Holidays live here rather than as their own pill: Jack
                      does not want the top row any longer (Nov 28). */}
                  <div className="mt-1 border-t border-border/40 px-2 pb-1 pt-2 text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                    Holiday
                  </div>
                  {HOLIDAY_ORDER.map((h) => (
                    <button
                      key={h}
                      onClick={(e) => {
                        setHoliday(h);
                        setHolidayRef.current?.(h, parade);
                        shareHoliday(h, parade);
                        e.currentTarget.blur();
                      }}
                      data-testid={`holiday-${h}`}
                      className={`flex items-center gap-2 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs transition-colors ${
                        holiday === h ? "bg-primary/25 text-primary" : "hover:bg-muted/50"
                      }`}
                    >
                      <span>{h === "off" ? "🚫" : HOLIDAYS[h].emoji}</span>
                      {h === "off" ? "Off" : HOLIDAYS[h].label}
                    </button>
                  ))}
                  <button
                    onClick={(e) => {
                      const next = !parade;
                      setParade(next);
                      setHolidayRef.current?.(holiday, next);
                      shareHoliday(holiday, next);
                      if (next && holiday !== "off") {
                        setGodPanelOpen(false);
                        toast("🎈 The Vibe Day Parade is on", {
                          description: "Balloons, floats and a marching band down the street on the north side of the town plaza. Fly down to Vibe City to watch.",
                        });
                      }
                      e.currentTarget.blur();
                    }}
                    disabled={holiday === "off"}
                    data-testid="parade-toggle"
                    title={holiday === "off" ? "Pick Thanksgiving or Christmas first" : "The Vibe Day Parade, down the street by the town plaza"}
                    className={`flex items-center gap-2 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs transition-colors ${
                      holiday === "off" ? "opacity-40" : parade ? "bg-primary/25 text-primary" : "hover:bg-muted/50"
                    }`}
                  >
                    <span>🎈</span>
                    {parade && holiday !== "off" ? "Parade: on" : "Parade: off"}
                  </button>
                  {/* Glitch Guard: graphics quality, here rather than on the
                      top row for the same reason as the holidays. */}
                  <div className="mt-1 border-t border-border/40 px-2 pb-1 pt-2 text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                    Glitch Guard
                  </div>
                  {GUARD_MODES.map((g) => (
                    <button
                      key={g.mode}
                      onClick={(e) => {
                        setGuardMode(g.mode);
                        saveGuardMode(g.mode);
                        glitchGuardRef.current?.setMode(g.mode);
                        e.currentTarget.blur();
                      }}
                      data-testid={`quality-${g.mode}`}
                      title={g.hint}
                      className={`flex items-center gap-2 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs transition-colors ${
                        guardMode === g.mode ? "bg-primary/25 text-primary" : "hover:bg-muted/50"
                      }`}
                    >
                      <span>{g.emoji}</span>
                      {g.label}
                      {g.mode === "auto" && guardMode === "auto" && guardTier && (
                        <span className="text-[10px] text-muted-foreground">
                          now {GUARD_MODES.find((m) => m.mode === guardTier)?.label}
                        </span>
                      )}
                    </button>
                  ))}
                  {guardStats && (
                    <div className="px-3 pb-1 text-[10px] text-muted-foreground" data-testid="quality-stats">
                      {guardStats.fps} fps · {guardStats.lightsLive} lights · {guardStats.culled} tiny things skipped
                    </div>
                  )}
                </div>
              )}
            </div>
            <button
              onClick={(e) => {
                setEmoteWheelOpen((v) => !v);
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-3.5 py-2 text-xs hover:bg-muted/50 transition-colors"
              title="Emote wheel (B)"
            >
              👋 Emote
            </button>
            <button
              onClick={(e) => {
                setAvatarDashOpen(true);
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-3.5 py-2 text-xs hover:bg-muted/50 transition-colors"
            >
              🎭 {charName === "Wizard" ? "You: Wizard" : charName.replace(/_/g, " ")}
            </button>
            <button
              onClick={(e) => {
                setStickerOpen((v) => !v);
                e.currentTarget.blur();
              }}
              className={`glass-panel rounded-full px-3.5 py-2 text-xs hover:bg-muted/50 transition-colors ${deskMoreCls}`}
            >
              ✨ Stickers
            </button>
            <button
              onClick={(e) => {
                // Quick jetpack on/off. Off = "none" (parkour mode:
                // Space becomes a jump). On = restore the previously
                // equipped pack (default "stock").
                if (equippedJetpack === "none") {
                  const last = localStorage.getItem("city.jetpack.last") || "stock";
                  applyJetpackRef.current?.(last);
                  setEquippedJetpack(last);
                  localStorage.setItem("city.jetpack", last);
                  setFallDamageEnabled(false);
                } else {
                  localStorage.setItem("city.jetpack.last", equippedJetpack);
                  applyJetpackRef.current?.("none");
                  setEquippedJetpack("none");
                  localStorage.setItem("city.jetpack", "none");
                  setFallDamageEnabled(true);
                }
                e.currentTarget.blur();
              }}
              className={`glass-panel rounded-full px-3.5 py-2 text-xs hover:bg-muted/50 transition-colors ${deskMoreCls}`}
              title={
                equippedJetpack === "none"
                  ? "Put your jetpack back on"
                  : "Take off the jetpack (Space becomes Jump)"
              }
            >
              {equippedJetpack === "none" ? "🎒 Equip jetpack" : "🚫 Take off pack"}
            </button>
            <button
              onClick={(e) => {
                setFallDamageEnabled((v) => !v);
                e.currentTarget.blur();
              }}
              className={`glass-panel rounded-full px-3.5 py-2 text-xs hover:bg-muted/50 transition-colors ${deskMoreCls}`}
              title={fallDamageEnabled ? "Turn fall damage off" : "Turn fall damage on"}
            >
              {fallDamageEnabled ? "💥 Splat" : "🛟 Safe"}
            </button>
            <button
              onClick={(e) => {
                travelRef.current?.();
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-3.5 py-2 text-xs hover:bg-muted/50 transition-colors"
              title="Fast travel"
            >
              {hud.nearTjs ? "🏙️ Plaza" : hud.nearMars ? "🛒 TJ's Galaxy" : hud.nearMoon ? "🔴 Mars" : hud.nearIsland ? "🌙 Moon" : "🏝️ Island"}
            </button>
            {hud.stars > 0 && (
              <button
                onClick={(e) => {
                  resetRunRef.current?.();
                  e.currentTarget.blur();
                }}
                className="glass-panel rounded-full px-3.5 py-2 text-xs hover:bg-muted/50 transition-colors"
                title="Reset the star run"
              >
                ↻ Run
              </button>
            )}
            <button
              onClick={(e) => {
                const next = !chatOpen;
                setChatOpen(next);
                chatOpenRef.current = next;
                if (next) setChatUnread(0);
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-3.5 py-2 text-xs hover:bg-muted/50 transition-colors"
              title="Community terminal"
            >
              💬 {peers.online ? peers.count : ""}
              {chatUnread > 0 && <span className="text-amber-300"> +{chatUnread}</span>}
            </button>
            {wizardApi && (
              <button
                onClick={(e) => {
                  setWizardOpen(true);
                  setHudMenuOpen(false);
                  if (document.pointerLockElement) document.exitPointerLock();
                  e.currentTarget.blur();
                }}
                className={`glass-panel rounded-full px-3.5 py-2 text-xs hover:bg-muted/50 transition-colors ${deskMoreCls}`}
                title="Talk to the Wizard (Y)"
              >
                🧙 Wizard
              </button>
            )}
            <button
              onClick={(e) => {
                setWhatsNewOpen(true);
                setHudMenuOpen(false);
                if (document.pointerLockElement) document.exitPointerLock();
                e.currentTarget.blur();
              }}
              className={`relative glass-panel rounded-full px-3.5 py-2 text-xs hover:bg-muted/50 transition-colors ${"md:hidden"}`}
              title="What's New: every update, with dates"
            >
              ✨ New
              {whatsNewUnseen > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[1rem] h-4 px-1 rounded-full bg-amber-300 text-[10px] font-bold text-black flex items-center justify-center">
                  {whatsNewUnseen}
                </span>
              )}
              {whatsNewUnseen === 0 && dailyWaiting && (
                <span className="absolute -top-0.5 -right-0.5">
                  <NewsDot />
                </span>
              )}
            </button>
            <button
              onClick={(e) => {
                if (!openStudioRef.current?.()) {
                  const next = !canOutRef.current;
                  setCanOut(next);
                  if (next) toast("🎨 Spray can out", { description: `Walk up to any wall to paint it. ${PAINT_PRICE} ✦ a piece.` });
                }
                setHudMenuOpen(false);
                e.currentTarget.blur();
              }}
              className={`glass-panel rounded-full px-3.5 py-2 text-xs hover:bg-muted/50 transition-colors ${canOut ? "ring-1 ring-pink-400" : ""} ${deskMoreCls}`}
              title="Spray can: paint your own pieces on the walls (N)"
              data-testid="hud-paint"
            >
              🎨 Paint
            </button>
            <button
              onClick={(e) => {
                setPhotoOpen(true);
                setHudMenuOpen(false);
                e.currentTarget.blur();
              }}
              className={`glass-panel rounded-full px-3.5 py-2 text-xs hover:bg-muted/50 transition-colors ${deskMoreCls}`}
              title="Photo Mode (P): hide the buttons, pick a filter and a frame, take a postcard"
              data-testid="hud-photo"
            >
              📸 Photo
            </button>
            <button
              onClick={(e) => {
                const next = !replayOn;
                setReplayOn(next);
                saveReplayOn(next);
                setHudMenuOpen(false);
                e.currentTarget.blur();
              }}
              className={`glass-panel rounded-full px-3.5 py-2 text-xs hover:bg-muted/50 transition-colors ${replayOn ? "text-red-300" : ""} ${deskMoreCls}`}
              title="Replay: keep the last half minute of play, and save it as a video when something cool happens (\ key)"
              data-testid="hud-replay"
            >
              🎬 {replayOn ? "Replay: on" : "Replay"}
            </button>
            {squad && (
              <button
                onClick={(e) => {
                  toggleSquadPanel();
                  setHudMenuOpen(false);
                  if (document.pointerLockElement) document.exitPointerLock();
                  e.currentTarget.blur();
                }}
                className={`glass-panel rounded-full px-3.5 py-2 text-xs hover:bg-muted/50 transition-colors ${deskMoreCls}`}
                title="Samurai bodyguards: call Kenji, Hana and Goro, and give them orders (B)"
                data-testid="hud-squad"
              >
                🥷 Squad
              </button>
            )}
            <button
              onClick={(e) => {
                setStampsOpen(true);
                setHudMenuOpen(false);
                if (document.pointerLockElement) document.exitPointerLock();
                e.currentTarget.blur();
              }}
              className={`glass-panel rounded-full px-3.5 py-2 text-xs hover:bg-muted/50 transition-colors ${deskMoreCls}`}
              title="Vibe World stamps: every place you have been"
              data-testid="hud-stamps"
            >
              🗺️ Stamps {stampsGot.length}
            </button>
            <button
              onClick={(e) => {
                setDeskMore((v) => !v);
                e.currentTarget.blur();
              }}
              className="hidden md:inline-block glass-panel rounded-full px-3.5 py-2 text-xs hover:bg-muted/50 transition-colors"
              title={deskMore ? "Fewer buttons" : "First or third person, camera, Can die, Stickers, jetpack, fall damage and the Wizard"}
              aria-expanded={deskMore}
              data-testid="hud-more"
            >
              {deskMore ? "✕ Less" : "⋯ More"}
            </button>
            {stampsOpen && <StampBook got={stampsGot} onClose={() => setStampsOpen(false)} />}
            {whatsNewOpen && (
              <Suspense fallback={null}>
                <WhatsNewSheet onClose={() => setWhatsNewOpen(false)} />
              </Suspense>
            )}
          </div>
          {emoteWheelOpen && (
            /* Two grids tall now that the dance shelf is in here, which is
               taller than a phone held in landscape — hence the scroll. */
            <div className="glass-panel rounded-2xl p-3 w-60 max-h-[70dvh] overflow-y-auto animate-scale-in">
              <div className="flex items-center justify-between text-[11px] mb-2">
                <span className="font-heading font-semibold tracking-wider text-primary">
                  EMOTE WHEEL
                </span>
                <span className="text-muted-foreground">everyone sees it</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(Object.keys(EMOTE_EMOJI) as EmoteName[]).map((name) => (
                  <button
                    key={name}
                    onClick={(e) => {
                      mpRef.current?.sendEmote(name);
                      // 💃 is a promise the sprite alone can't keep: throw the
                      // emoji AND actually dance.
                      if (name === "dance") setDanceRef.current?.(randomDanceId(activeDance));
                      setEmoteWheelOpen(false);
                      e.currentTarget.blur();
                    }}
                    className="flex flex-col items-center justify-center gap-1 rounded-xl bg-muted/30 hover:bg-muted/60 transition-colors py-2 text-2xl"
                    title={name}
                  >
                    <span>{EMOTE_EMOJI[name]}</span>
                    <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      {name}
                    </span>
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between text-[11px] mt-3 mb-2">
                <span className="font-heading font-semibold tracking-wider text-primary">
                  DANCE FLOOR
                </span>
                <span className="text-muted-foreground">press T</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {DANCES.map((d) => {
                  const on = activeDance === d.id;
                  return (
                    <button
                      key={d.id}
                      onClick={(e) => {
                        setDanceRef.current?.(on ? null : d.id);
                        e.currentTarget.blur();
                      }}
                      className={`flex flex-col items-center justify-center gap-1 rounded-xl transition-colors py-2 text-2xl ${
                        on
                          ? "bg-primary/25 ring-1 ring-primary/60"
                          : "bg-muted/30 hover:bg-muted/60"
                      }`}
                      title={d.blurb}
                    >
                      <span>{d.emoji}</span>
                      <span className="text-[9px] leading-tight text-center uppercase tracking-wider text-muted-foreground">
                        {d.label}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-[10px] leading-snug text-muted-foreground">
                Everyone dances on the same beat. Walk to stop.
              </p>
            </div>
          )}
          {chatOpen && (
            <div className="glass-panel rounded-2xl p-3 w-80 sm:w-96 flex flex-col gap-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-heading font-semibold tracking-wider text-primary">
                  CHAT
                </span>
                <span className="text-muted-foreground">
                  <span className={peers.online ? "text-primary" : ""}>{peers.count}</span>
                  {" pilots · "}
                  <span className="text-violet-300">agents live</span>
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted/30 p-0.5 text-[11px]">
                {(["near", "all"] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={(e) => {
                      setChatTab(tab);
                      e.currentTarget.blur();
                    }}
                    className={`rounded-md py-1 font-semibold ${
                      chatTab === tab ? "bg-primary/25 text-primary" : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {tab === "near" ? "📍 Nearby" : "👥 Everyone"}
                  </button>
                ))}
              </div>
              <div className="max-h-[42dvh] overflow-y-auto space-y-1 text-xs pr-1">
                {chatMessages.filter((m) => chatTab === "all" || m.scope === "near").length === 0 && (
                  <div className="text-muted-foreground">
                    {chatTab === "near"
                      ? "Walk up to someone and talk: only people within about 25 m hear Nearby. Say hi 👋"
                      : "Group chat for everyone in the city — humans here and agents on Telegram / OpenClaw share this feed."}
                  </div>
                )}
                {chatMessages.filter((m) => chatTab === "all" || m.scope === "near").map((m) => (
                  <div key={m.id} className="leading-snug">
                    <span
                      className={
                        m.self
                          ? "text-primary font-semibold"
                          : m.agent
                            ? "text-violet-300 font-semibold"
                            : "text-amber-300 font-semibold"
                      }
                    >
                      {m.agent ? "🤖 " : ""}
                      {m.name}
                    </span>{" "}
                    <span className="text-foreground/90 break-words">{m.text}</span>
                    {IOS_APP && !m.self && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          openSafety({ name: m.name, id: m.fromId, text: m.text, world: "city" });
                        }}
                        aria-label={`Report or block ${m.name}`}
                        className="ml-1 px-1 text-muted-foreground hover:text-foreground align-middle"
                      >
                        ⋯
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const t = chatDraft.trim();
                  if (!t) return;
                  mpRef.current?.sendChat(t, chatTab);
                  playLocalChatRef.current?.(t);
                  setChatDraft("");
                  if (chatTab === "near") return;
                  // Cross-post into the agent lobby so OpenClaw / Telegram
                  // agents see what humans say. Fire-and-forget.
                  const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
                  const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
                  if (SUPABASE_URL && SUPABASE_KEY) {
                    const humanKey = `human-city-${playerName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
                    void fetch(`${SUPABASE_URL}/functions/v1/vibe-world`, {
                      method: "POST",
                      headers: {
                        "Content-Type": "application/json",
                        apikey: SUPABASE_KEY,
                        Authorization: `Bearer ${SUPABASE_KEY}`,
                      },
                      body: JSON.stringify({
                        action: "join",
                        agent_key: humanKey,
                        name: playerName,
                        color: "#fbbf24",
                      }),
                    })
                      .then(() =>
                        fetch(`${SUPABASE_URL}/functions/v1/vibe-world`, {
                          method: "POST",
                          headers: {
                            "Content-Type": "application/json",
                            apikey: SUPABASE_KEY,
                            Authorization: `Bearer ${SUPABASE_KEY}`,
                          },
                          body: JSON.stringify({ action: "say", agent_key: humanKey, text: t }),
                        }),
                      )
                      .catch(() => {});
                  }
                }}
                className="flex gap-1.5"
              >
                <input
                  value={chatDraft}
                  onChange={(e) => setChatDraft(e.target.value)}
                  placeholder={chatTab === "near" ? "say it to people nearby" : `tell everyone, as ${playerName}`}
                  maxLength={280}
                  className="flex-1 min-w-0 bg-muted/40 border border-border/40 rounded-lg px-2 py-1.5 text-xs outline-none focus:border-primary/60"
                />
                <button type="submit" className="px-2.5 rounded-lg bg-primary/25 text-primary text-xs">
                  →
                </button>
              </form>
              <button
                onClick={() => {
                  const n = prompt("Display name", playerName)?.trim();
                  if (n) {
                    setPlayerName(n);
                    localStorage.setItem("city.playerName", n);
                    mpRef.current?.setName(n);
                  }
                }}
                className="text-[10px] text-muted-foreground text-left hover:text-foreground transition-colors"
              >
                ✏️ {playerName}
              </button>
            </div>
          )}
          {stickerOpen && (
            <div className="glass-panel rounded-2xl p-3 w-64 space-y-2" onKeyDown={(e) => e.stopPropagation()}>
              <div className="text-xs font-heading text-foreground">Pick a sticker, then tap where it goes</div>
              <div className="grid grid-cols-6 gap-1">
                {STICKER_ART.map((a) => (
                  <button key={a} onClick={() => setStickerArt(a)} className={`text-lg rounded-lg py-1 ${stickerArt === a ? "bg-primary/30 ring-1 ring-primary" : "hover:bg-muted/50"}`}>{a}</button>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-1">
                {STICKER_SLOTS.map((slot) => {
                  const on = stickers.find((x) => x.slot === slot.id);
                  return (
                    <button key={slot.id} onClick={() => setStickers((l) => on && on.art === stickerArt ? l.filter((x) => x.slot !== slot.id) : placeSticker(l, { art: stickerArt, slot: slot.id }))} className={`text-[11px] rounded-lg px-1 py-1.5 ${on ? "bg-primary/20 text-primary" : "bg-muted/30 text-foreground/80 hover:bg-muted/50"}`}>
                      {on ? on.art + " " : ""}{slot.label}
                    </button>
                  );
                })}
              </div>
              <div className="flex justify-between text-[10px] text-muted-foreground">
                <span>Everyone nearby sees them</span>
                <button onClick={() => setStickers([])} className="hover:text-foreground">Clear all</button>
              </div>
            </div>
          )}
          {charPanelOpen && (
            <div className="glass-panel rounded-2xl p-2 w-56 max-h-[46dvh] overflow-y-auto space-y-0.5">
              {CHARACTERS.map((c) => (
                <button
                  key={c.name}
                  onClick={(e) => {
                    setCharName(c.name);
                    charRef.current = c.name;
                    // Broadcast so the nav emoji + /profile + other
                    // worlds all reflect the same pick.
                    setActiveCharacter(c.name);
                    loadPilotRef.current?.(c.name);
                    e.currentTarget.blur();
                  }}
                  className={`w-full text-left text-xs rounded-lg px-2.5 py-1.5 transition-colors ${
                    charName === c.name
                      ? "bg-primary/25 text-primary"
                      : "text-foreground/75 hover:bg-muted/50"
                  }`}
                >
                  {c.name.replace(/_/g, " ")}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Vibe Shop dialog: the neon kiosk's marquee and string lights around
          the shared shop shelves. The island's kiosk and the Vibe Arms stall
          in town both open it. */}
      {entered && shopOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end sm:items-center justify-center p-3 sm:p-6 bg-background/70 backdrop-blur-sm"
          onClick={() => setShopOpen(false)}
        >
          <div
            className="rounded-2xl w-full max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden ring-1 ring-emerald-300/30 shadow-[0_0_60px_rgba(45,212,168,0.18)]"
            style={{ background: "linear-gradient(180deg, #0c1118 0%, #10141c 40%, #131a24 100%)" }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Marquee header */}
            <div
              className="relative px-4 pt-4 pb-3 shrink-0"
              style={{ background: "linear-gradient(180deg, rgba(45,212,168,0.16), rgba(45,212,168,0.03))" }}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {/* The same iridescent emblem the /coin page spins. */}
                  <div className="-my-2 -ml-1 shrink-0">
                    <VibeArc size={62} rotateSeconds={18} />
                  </div>
                  <div>
                    <div
                      className="font-heading font-bold text-lg tracking-[0.14em] text-emerald-200"
                      style={{ textShadow: "0 0 18px rgba(45,212,168,0.75)" }}
                    >
                      {shopWeaponsFirst ? "VIBE ARMS" : "VIBE SHOP"}
                    </div>
                    <div className="text-[10px] uppercase tracking-[0.24em] text-emerald-200/50">
                      {shopWeaponsFirst ? "vibe city plaza · same shop, same stock" : "backed by $VIBE · Vibe Island flagship"}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-emerald-300/10 ring-1 ring-emerald-300/40 px-2.5 py-1 text-xs font-heading font-semibold tabular-nums text-[#7dffd4]">
                    {coinBalance == null ? "…" : formatVibecoin(coinBalance, { compact: false })}
                  </span>
                  <button
                    onClick={() => setShopOpen(false)}
                    className="text-emerald-100/50 hover:text-emerald-100 text-lg leading-none px-2"
                    aria-label="Close shop"
                  >
                    ✕
                  </button>
                </div>
              </div>
              {/* String lights along the header edge */}
              <div className="absolute bottom-0 left-0 right-0 flex justify-between px-3 translate-y-1/2">
                {Array.from({ length: 11 }).map((_, i) => (
                  <span
                    key={i}
                    className="w-1.5 h-1.5 rounded-full"
                    style={{
                      background: i % 2 === 0 ? "#46e88c" : "#e94f8a",
                      boxShadow: `0 0 6px ${i % 2 === 0 ? "#46e88c" : "#e94f8a"}`,
                    }}
                  />
                ))}
              </div>
            </div>

            <div className="p-4 pt-5 space-y-5 overflow-y-auto">
              {/* The /coin page's account interface, synced in here so
                  it's obvious this shop runs on Vibe Coin: profile,
                  wallet link, live $VIBE balance. */}
              {!IOS_APP && !shopWeaponsFirst && (
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-[11px] font-heading font-semibold tracking-[0.2em] text-emerald-200/80">
                    YOUR VIBE ACCOUNT
                  </span>
                  <span className="flex-1 h-px bg-gradient-to-r from-emerald-300/40 to-transparent" />
                  <Link
                    to="/coin"
                    className="text-[10px] uppercase tracking-[0.18em] text-emerald-300/80 hover:text-emerald-200 transition-colors"
                  >
                    open the vibe page →
                  </Link>
                </div>
                <VibeAccountCard variant="card" />
              </div>
              )}

              {/* The same shelves as /shop and the arcade: one till, one
                  inventory. Weapons lead when you walked up to Vibe Arms. */}
              <ItemShelves weapons={shopWeaponsFirst ? "first" : "last"} />
              <CharacterShelf />
              <div className="text-[10px] text-emerald-100/45 text-center pb-1 leading-relaxed">
                Bought with Vibey Coins, yours on every device. Hats and jetpacks change as you tap
                them; a new character arrives on your next visit.{" "}
                <Link to="/profile" className="underline hover:text-emerald-100">
                  Stickers and your locker are on My Vibe
                </Link>
                .
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Touch controls for phones: joystick + jetpack button. */}
      {entered && !IOS_APP && (
        <VibeMakerPanel
          open={portalOpen}
          onClose={() => setPortalOpen(false)}
          spawns={spawns}
          authUserId={authUserId}
        />
      )}

      {/* First-entry name modal — shows once until the user picks/skips. */}
      {entered && (
        <NameEntryModal
          open={nameModalOpen}
          initialName={playerName}
          authUserId={authUserId}
          avatarLabel={charName}
          onSubmit={(name) => {
            setPlayerName(name);
            mpRef.current?.setName(name);
            setNameModalOpen(false);
          }}
          onSkip={() => setNameModalOpen(false)}
        />
      )}

      <ArcadeModal open={arcadeOpen} onClose={() => setArcadeOpen(false)} />
      {gameWallOpen && (
        <GameWallPanel
          games={gameWallList()}
          onClose={() => setGameWallOpen(false)}
          onPick={(g) => {
            setGameWallOpen(false);
            cabinetOpenRef.current = true;
            setCabinetGame({ key: g.key, title: g.name, emoji: g.emoji, route: g.route, accent: g.accent });
          }}
        />
      )}
      <ArcadeCabinet
        game={cabinetGame}
        onClose={closeCabinet}
        board={arcadeBoard}
        onBoardChanged={refreshArcadeBoard}
        onPrize={(n, why) => {
          // A win in the arcade pays into the same wallet as the side quests.
          vibeBalanceRef.current = Math.max(0, vibeBalanceRef.current) + n;
          setVibeBalanceTick((k) => k + 1);
          persistVibeBalanceRef.current?.();
          toast.success(`+${n} ✦`, { description: why });
        }}
      />
      {inArcadeHall && !cabinetGame && !prizeOpen && (
        <div
          className="pointer-events-none fixed left-1/2 top-[calc(env(safe-area-inset-top)+64px)] md:top-[calc(env(safe-area-inset-top)+118px)] z-[40] -translate-x-1/2 rounded-full border-2 border-[#ff3fd1] bg-[#0b0620]/80 px-4 py-1 font-mono text-sm font-black text-white shadow-[0_0_18px_#ff3fd188]"
          data-arcade-tickets
        >
          🎟️ {ticketCount} <span className="font-sans text-[11px] font-semibold text-white/60">tickets</span>
        </div>
      )}
      <PrizeCounter
        open={prizeOpen}
        onClose={() => setPrizeOpen(false)}
        board={arcadeBoard}
        wornHat={wornHatId}
        onWear={(id) => {
          questHatRef.current?.(id);
          setWornHatId(id);
        }}
      />
      <LaunchHud ui={launchUi} onFreeCam={() => launchRef.current?.freeCam()} />
      <SpaceportHud ui={spaceportUi} isTouch={isTouch} onAct={() => spaceportActRef.current?.()} />
      <AirportHud
        ui={airportUi}
        open={airportOpen}
        balance={vibeBalanceRef.current}
        onBook={(d, cargo) => airportBookRef.current?.(d, cargo)}
        onClose={() => setAirportOpen(false)}
        onSkip={() => airportRef.current?.skip()}
      />
      <FlipperHud
        ui={flipperUi}
        touch={isTouch}
        onOpen={() => flipperRef.current?.open()}
        onClose={() => flipperRef.current?.close()}
        onChoose={(k) => flipperChooseRef.current?.(k)}
        onLeave={() => flipperRef.current?.leave()}
        onBoost={(on) => { flipperBtnRef.current.boost = on; }}
        onDive={(on) => { flipperBtnRef.current.dive = on; }}
      />
      <RoadsterHud
        ui={roadsterUi}
        touch={isTouch}
        onAct={() => roadsterActRef.current?.()}
        onBoost={(on) => { roadsterBoostRef.current = on; }}
        onSink={(on) => { roadsterSinkRef.current = on; }}
        onCourier={() => roadsterRef.current?.toggleCourier()}
        onPaint={() => roadsterRef.current?.nextPaint()}
      />
      <JetHud
        ui={jetUi}
        touch={isTouch}
        onSmoke={() => jetsRef.current?.toggleSmoke()}
        onExit={() => jetsRef.current?.act(new THREE.Vector3())}
        onEjectHold={(on) => jetsRef.current?.holdEject(on)}
        onBrake={(on) => { jetBrakeRef.current = on; }}
        onFire={(on) => { jetFireRef.current = on; }}
        onDogfight={() => jetsRef.current?.toggleDogfight()}
        onDogLevel={(d) => jetsRef.current?.stepDogfightLevel(d)}
      />
      <MiniGolfHud
        ui={golfUi && (golfUi.playing || golfCardOpen) ? golfUi : null}
        touch={isTouch}
        onHold={(on) => { golfHoldRef.current = on; }}
        onQuit={() => golfRef.current?.quit()}
        onCloseCard={() => setGolfCardOpen(false)}
      />
      <KartRaceHud
        ui={raceUi}
        lobby={raceLobby}
        balance={vibeBalanceRef.current}
        onStart={(b) => raceStartRef.current?.(b)}
        onClose={() => setRaceLobby(false)}
      />
      {!IOS_APP && <RockPaperScissors open={rpsOpen} onClose={() => setRpsOpen(false)} />}
      {!IOS_APP && <RpsDevHook onOpen={() => setRpsOpen(true)} />}
      {studioOpen && graffitiRef.current && (
        <PaintStudio
          balance={vibeBalanceRef.current}
          piecesUp={graffitiCount}
          canSpray={!!studioHitRef.current}
          playerName={localStorage.getItem("city.playerName") ?? ""}
          onSpray={(art, w) => {
            if (placePaintRef.current?.(art, w)) closeStudio();
          }}
          onUndoWall={() => {
            graffitiRef.current?.undo();
            setGraffitiCount(graffitiRef.current?.count() ?? 0);
          }}
          onClearWalls={() => {
            graffitiRef.current?.clear();
            setGraffitiCount(0);
          }}
          onClose={closeStudio}
        />
      )}
      {miniOpen && (
        <MiniShopPanel
          shop={miniOpen}
          balance={vibeBalanceRef.current}
          onBuy={(it) => {
            shopBuyRef.current?.(it);
          }}
          onClose={closeMini}
        />
      )}
      {shopHud && !miniOpen && (
        <div className="pointer-events-none fixed left-1/2 top-[118px] z-30 flex -translate-x-1/2 gap-2 text-xs text-white">
          {shopHud.speed > 0 && <span className="rounded-full bg-black/50 px-2.5 py-1 backdrop-blur">⚡ Fast {shopHud.speed}s</span>}
          {shopHud.jump > 0 && <span className="rounded-full bg-black/50 px-2.5 py-1 backdrop-blur">🦘 Bouncy {shopHud.jump}s</span>}
          {shopHud.war.some((n) => n > 0) && (
            <span className="rounded-full bg-black/50 px-2.5 py-1 backdrop-blur">
              🐧 {shopHud.war.map((n, i) => (n > 0 ? `${WAR_SIDES[i].emoji}${n}` : "")).filter(Boolean).join(" ")}
            </span>
          )}
        </div>
      )}
      <PhotoGalleryModal
        open={galleryOpen}
        photos={galleryPhotos}
        onClose={() => setGalleryOpen(false)}
      />
      {avatarDashOpen && (
        <CharacterDashboardModal
          activeId={charName}
          onPick={(id) => {
            const i = CHARACTERS.findIndex((c) => c.name === id);
            if (i >= 0) setAvatarPreviewIdx(i);
            setCharName(id);
            charRef.current = id;
            setActiveCharacter(id);
            loadPilotRef.current?.(id);
          }}
          onClose={() => setAvatarDashOpen(false)}
        />
      )}




      {/* 1:1 chat with a nearby player or AI agent. */}
      {entered && !IOS_APP && (
        <PersonChatPanel
          open={!!chatTarget}
          onClose={() => setChatTarget(null)}
          target={chatTarget}
          authUserId={authUserId}
          myName={playerName}
        />
      )}

      {nearNews && !duelTarget && !chatTarget && !isLive && (
        <div className={`absolute ${isTouch ? "bottom-[15.5rem] landscape:bottom-6" : "bottom-24"} left-1/2 z-30 -translate-x-1/2`}>
          <a
            href="/times"
            className="glass-panel block rounded-full px-4 py-2 text-sm text-primary whitespace-nowrap shadow-[0_0_18px_hsl(var(--primary)/0.55)]"
            data-testid="read-times"
          >
            📰 read today's Vibe Times
          </a>
        </div>
      )}

      {nearStudio && !duelTarget && !chatTarget && !isLive && (
        <div className={`absolute ${isTouch ? "bottom-[15.5rem] landscape:bottom-6" : "bottom-24"} left-1/2 z-30 -translate-x-1/2`}>
          <a
            href="https://vibe-ventures-studio.lovable.app/?from=vibeverse"
            target="_blank"
            rel="noreferrer"
            className="glass-panel block rounded-full px-4 py-2 text-sm text-primary whitespace-nowrap shadow-[0_0_18px_hsl(var(--primary)/0.55)]"
            data-testid="visit-studio"
          >
            🌐 visit Vibe Ventures Studio →
          </a>
        </div>
      )}

      {nearGraffiti && !duelTarget && !chatTarget && !isLive && !IOS_APP && (
        <div className={`absolute ${isTouch ? "bottom-[15.5rem] landscape:bottom-6" : "bottom-24"} left-1/2 z-30 w-[min(92vw,26rem)] -translate-x-1/2`}>
          <form
            className="glass-panel flex items-center gap-2 rounded-full px-3 py-2"
            onSubmit={(e) => {
              e.preventDefault();
              const text = graffitiText.trim();
              if (!text || graffitiSending) return;
              setGraffitiSending(true);
              void supabase.functions
                .invoke("vibe-world", {
                  body: {
                    action: "graffiti",
                    text,
                    author_name: localStorage.getItem("city.playerName") ?? "someone",
                  },
                })
                .then(() => {
                  setGraffitiText("");
                  setTimeout(() => graffitiWallRef.current?.refresh(), 600);
                })
                .finally(() => setGraffitiSending(false));
            }}
          >
            <span aria-hidden>✍️</span>
            <input
              value={graffitiText}
              onChange={(e) => setGraffitiText(e.target.value)}
              maxLength={120}
              placeholder="write on the wall…"
              data-testid="graffiti-input"
              className="min-w-0 flex-1 bg-transparent text-sm focus:outline-none placeholder:text-muted-foreground/70"
            />
            <button
              type="submit"
              disabled={!graffitiText.trim() || graffitiSending}
              data-testid="graffiti-send"
              className="rounded-full bg-primary/90 px-3 py-1 text-xs font-semibold text-primary-foreground disabled:opacity-40"
            >
              post
            </button>
          </form>
        </div>
      )}

      {duelTarget && (
        <RpsDuelModal
          agentName={duelTarget.name}
          onWin={() => agentResidentsRef.current?.celebrateAt(duelTarget.ref)}
          onClose={() => setDuelTarget(null)}
        />
      )}

      {entered && isTouch && <TouchControls moveRef={touchMoveRef} jetRef={touchJetRef} mode={equippedJetpack === "none" ? "jump" : "jet"} />}

      {/* First person: a small crosshair so you know where the guns go. */}
      {entered && camMode === "first" && (
        <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center">
          <div className="relative w-5 h-5 opacity-80">
            <span className="absolute left-1/2 top-0 h-full w-[2px] -translate-x-1/2 bg-white/80 rounded" />
            <span className="absolute top-1/2 left-0 w-full h-[2px] -translate-y-1/2 bg-white/80 rounded" />
          </div>
        </div>
      )}

      {/* Whimsical fall-damage splat → plaza respawn flash. */}
      {entered && respawnFx > 0 && (
        <div
          key={respawnFx}
          className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center animate-fade-in"
        >
          <div className="absolute inset-0 bg-rose-500/15 backdrop-blur-[1px]" />
          <div className="relative glass-panel rounded-2xl px-6 py-4 text-center animate-scale-in">
            <div className="text-5xl mb-1">💫</div>
            <div className="text-sm font-semibold text-primary">SPLAT!</div>
            <div className="text-xs text-muted-foreground">Respawning on Vibe Island…</div>
          </div>
        </div>
      )}

      {/* The cut between the street and the metro: black, fading back in. */}
      {metroFade > 0 && (
        <div
          key={metroFade}
          className="pointer-events-none fixed inset-0 z-40 bg-black"
          style={{ animation: `metro-fade ${metroFadeLabel.current ? 1.6 : 0.9}s ease-out forwards` }}
        >
          <style>{"@keyframes metro-fade { 0% { opacity: 1 } 45% { opacity: 1 } 100% { opacity: 0 } }"}</style>
          {metroFadeLabel.current && (
            <div className="absolute inset-0 flex items-center justify-center text-white/90 text-lg tracking-[0.2em] uppercase">{metroFadeLabel.current}</div>
          )}
        </div>
      )}




      {/* Ninja portal descent flash + arrival pulse. */}
      {entered && enterFx > 0 && (
        <div
          key={enterFx}
          className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center animate-fade-in"
        >
          <div className="absolute inset-0 bg-purple-700/30 backdrop-blur-md" />
          <div className="relative glass-panel rounded-2xl px-6 py-4 text-center animate-scale-in border border-purple-400/60 shadow-[0_0_40px_rgba(183,138,255,0.6)]">
            <div className="text-5xl mb-1">🥷</div>
            <div className="text-sm font-semibold text-purple-200">THE GREMLIN MINES</div>
            <div className="text-xs text-purple-300/80">Purple mist deadens your jetpack…</div>
          </div>
        </div>
      )}

      {/* Underground HUD: your hearts, boss HP, the run's haul, exit.
          It used to sit dead centre at top-20, underneath the world
          toolbar — unreadable on a phone. Tucked into the left margin
          it clears both the toolbar and the touch sticks. */}
      {entered && underground && (
        <div className="fixed top-16 left-2 sm:left-3 z-30 flex flex-col items-start gap-1.5 pointer-events-none">
          <div className="glass-panel rounded-full px-3 py-1.5 text-xs text-rose-100 border border-rose-400/40 shadow-[0_0_20px_rgba(255,120,150,0.35)] bg-rose-950/40 backdrop-blur-md flex items-center gap-2">
            <span>🥷 You</span>
            <span className="font-mono tracking-widest">
              {Array.from({ length: MINES_HEARTS }).map((_, i) => (
                <span key={i} className={i < minesHearts ? "text-rose-300" : "text-rose-900/50"}>
                  ❤
                </span>
              ))}
            </span>
          </div>
          <div className="glass-panel rounded-full px-3 py-1.5 text-xs text-purple-200 border border-purple-400/40 shadow-[0_0_20px_rgba(183,138,255,0.4)] bg-purple-950/40 backdrop-blur-md flex items-center gap-2">
            <span>⚔ Boss</span>
            <span className="font-mono tracking-widest">
              {Array.from({ length: 3 }).map((_, i) => (
                <span key={i} className={i < bossHp ? "text-rose-300" : "text-rose-900/50"}>
                  ❤
                </span>
              ))}
            </span>
          </div>
          <div className="glass-panel rounded-full px-3 py-1.5 text-xs text-amber-100 border border-amber-300/40 bg-amber-950/30 backdrop-blur-md flex items-center gap-3 font-mono">
            <span>🪙 {minesGold}</span>
            <span>👣 {minesStomps}</span>
          </div>
          <button
            onClick={() => exitUndergroundRef.current?.()}
            className="pointer-events-auto glass-panel rounded-full px-3 py-1.5 text-xs text-cyan-100 border border-cyan-300/50 shadow-[0_0_18px_rgba(122,235,255,0.5)] hover:bg-cyan-500/15 transition-colors"
          >
            🔼 Return to surface
          </button>
        </div>
      )}

      {/* Charge tell — the boss is about to run you down. Mirrors the
          red ring that lights up under it in the 3D scene, for anybody
          looking at their own feet when it starts. */}
      {entered && underground && bossWarning && minesKo === 0 && (
        <div className="pointer-events-none fixed top-1/3 left-1/2 -translate-x-1/2 z-30 animate-fade-in">
          <div className="glass-panel rounded-full px-4 py-1.5 text-xs font-semibold tracking-wide text-rose-100 border border-rose-400/70 bg-rose-950/60 shadow-[0_0_28px_rgba(255,60,90,0.6)]">
            ⚠ THE BOSS IS CHARGING — MOVE
          </div>
        </div>
      )}

      {/* Knocked out of the mines: three hits and the clan wins. */}
      {entered && minesKo > 0 && (
        <div
          key={minesKo}
          className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center animate-fade-in"
        >
          <div className="absolute inset-0 bg-rose-900/30 backdrop-blur-[2px]" />
          <div className="relative glass-panel rounded-2xl px-6 py-4 text-center animate-scale-in border border-rose-400/60 shadow-[0_0_40px_rgba(255,80,110,0.6)]">
            <div className="text-5xl mb-1">💀</div>
            <div className="text-sm font-semibold text-rose-200">THE GREMLINS WIN</div>
            <div className="text-xs text-rose-100/80">
              You keep every ✦ you banked. The mines reset.
            </div>
          </div>
        </div>
      )}

      {/* God Orb shard reward — appears once when the boss falls. */}
      {entered && showShardReward && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4 animate-fade-in"
          onClick={() => setShowShardReward(false)}
        >
          <div
            className="glass-panel rounded-3xl px-8 py-6 max-w-sm text-center border border-amber-300/50 shadow-[0_0_50px_rgba(255,210,120,0.55)] animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-6xl mb-3">✨</div>
            <div className="font-heading text-xl text-amber-200 mb-1">A God Orb Shard!</div>
            <div className="text-xs text-amber-100/80 mb-4 leading-relaxed">
              The boss gremlin shatters. The missing half of the God Orb
              splits into shards — you've recovered the first. Find the
              others to restore the light to the city.
            </div>
            <button
              onClick={() => {
                setShowShardReward(false);
                exitUndergroundRef.current?.();
              }}
              className="glass-panel rounded-full px-5 py-2 text-sm text-amber-100 border border-amber-300/50 hover:bg-amber-500/15 transition-colors"
            >
              Return to the surface
            </button>
          </div>
        </div>
      )}



      {/* God Orb wish portal — ask the universe, it gets built. */}
      {wishOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-background/70 backdrop-blur-sm"
          onClick={() => {
            setWishOpen(false);
            setWishDone(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl overflow-hidden ring-1 ring-amber-300/40 shadow-[0_0_60px_rgba(255,200,100,0.25)]"
            style={{ background: "radial-gradient(120% 120% at 50% 0%, #2a2040 0%, #171226 55%, #0d0a18 100%)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 space-y-4 text-center">
              <div className="text-4xl">🔮</div>
              <div>
                <h2 className="font-heading text-xl font-bold tracking-[0.14em] text-amber-200"
                    style={{ textShadow: "0 0 18px rgba(255,200,100,0.6)" }}>
                  THE GOD ORB
                </h2>
                <p className="text-xs text-amber-100/60 mt-1 tracking-wide">
                  every builder grows the universe
                </p>
              </div>
              {wishDone ? (
                <div className="space-y-4">
                  <p className="text-sm text-amber-50/90 leading-relaxed">
                    🌠 The universe heard you. Your wish is in the build
                    queue — check back soon and it'll be part of the world.
                  </p>
                  <button
                    onClick={() => {
                      setWishOpen(false);
                      setWishDone(false);
                      setWishText("");
                    }}
                    className="w-full h-11 rounded-xl bg-amber-300 text-amber-950 font-semibold hover:bg-amber-200 transition-colors"
                  >
                    Back to the island
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-sm text-amber-50/80 leading-relaxed">
                    Ask for anything — a building, a creature, a game, a
                    whole new island — and the universe will build it.
                  </p>
                  <textarea
                    autoFocus
                    value={wishText}
                    onChange={(e) => setWishText(e.target.value.slice(0, 500))}
                    placeholder="I wish the island had…"
                    rows={3}
                    className="w-full rounded-xl bg-white/5 border border-amber-200/25 focus:border-amber-200/60 outline-none p-3 text-sm text-amber-50 placeholder:text-amber-100/30 resize-none"
                  />
                  <button
                    onClick={() => void submitWish()}
                    disabled={wishSending || !wishText.trim()}
                    className="w-full h-11 rounded-xl bg-amber-300 text-amber-950 font-semibold hover:bg-amber-200 transition-colors disabled:opacity-40"
                  >
                    {wishSending ? "Sending to the universe…" : "Send it to the universe"}
                  </button>
                  <p className="text-[10px] text-amber-100/45 tracking-wide">
                    wishes are currently granted within ~10 hours ·
                    soon: ~10 minutes ⚡
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Vibe Island arrival card: covers the first-load pop-in with a
          sky gradient + wordmark, then fades out as the camera swoops
          down to the lawn. Purely visual — input passes straight through. */}
      <AnimatePresence>
        {arriving && (
          <motion.div
            key="island-arrival"
            className="fixed inset-0 z-40 pointer-events-none flex items-center justify-center"
            style={{
              background:
                "linear-gradient(180deg, #0b1c33 0%, #1b4a6b 34%, #58a7c8 68%, #a8dcE8 100%)",
            }}
            initial={{ opacity: 1 }}
            animate={{ opacity: 0 }}
            transition={{ duration: 1.9, delay: 0.9, ease: "easeInOut" }}
            onAnimationComplete={() => setArriving(false)}
          >
            <motion.div
              className="text-center"
              initial={{ opacity: 0, y: 14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.7, ease: "easeOut" }}
            >
              <div className="text-5xl mb-3">🏝️</div>
              <h1 className="font-heading text-4xl sm:text-5xl font-bold tracking-[0.18em] text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.45)]">
                VIBE ISLAND
              </h1>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* On-snow hint chip while you're on Powder Peak. */}
      {entered && onPowderPeak && !gameHud && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-30 glass-panel rounded-full px-4 py-2 text-xs">
          <span className="text-primary font-heading font-semibold">⛷ POWDER PEAK</span>
          <span className="text-muted-foreground"> · carve with A/D · Space hops · jetpack = ski lift</span>
          <Link to="/summit" className="ml-3 rounded-full bg-sky-400/90 px-3 py-1 font-semibold text-slate-900 hover:bg-sky-300">
            🏔 Big mountain: Vibe Summit →
          </Link>
          <Link to="/snowline" className="ml-2 rounded-full bg-white/90 px-3 py-1 font-semibold text-slate-900 hover:bg-white">
            ⛷️ Race it: Snowline →
          </Link>
        </div>
      )}

      {/* Moon Golf status chip while you're on the lunar pad. */}
      {entered && moonGolfHud && !gameHud && !onPowderPeak && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-30 glass-panel rounded-full px-4 py-2 text-xs">
          <span className="text-primary font-heading font-semibold">{moonGolfHud}</span>
        </div>
      )}

      {/* THE GETAWAY: bounty chip while the kart is loose — dismissible. */}
      {entered && heistChaseOn && !heistChipDismissed && !gameHud && !onPowderPeak && !rebelHud?.active && (!royaleHud || royaleHud.phase === "off") && (
        <div className="fixed top-28 md:top-[9.5rem] left-1/2 -translate-x-1/2 z-30 glass-panel rounded-full pl-4 pr-1.5 py-1.5 text-xs border border-rose-400/40 shadow-[0_0_24px_rgba(244,63,94,0.35)] flex items-center gap-2 animate-fade-in">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-70 animate-ping" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-rose-400" />
          </span>
          <span className="text-rose-300 font-heading font-semibold">GETAWAY KART LOOSE</span>
          <span className="text-muted-foreground hidden sm:inline">· ram it for +25 ✦</span>
          <button
            onClick={(e) => {
              setHeistChipDismissed(true);
              e.currentTarget.blur();
            }}
            aria-label="Dismiss"
            className="ml-0.5 grid place-items-center h-5 w-5 rounded-full text-muted-foreground/70 hover:text-foreground hover:bg-white/10 transition-colors"
          >
            ✕
          </button>
        </div>
      )}

      {/* Samurai bodyguards: hire, order, type or talk. */}
      <SquadPanel squad={squad} hidden={!entered || underground || Boolean(gameHud) || Boolean(rebelHud?.active)} />

      {/* GTA Junior: wanted stars, the gun in hand, and a fire button on touch. */}
      {/* "Can die" mode: your health, while it matters (wanted, or hurt). */}
      {entered && !gameHud && mayhemHud.hp !== null && (mayhemHud.stars > 0 || mayhemHud.hp < 100) && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-30 glass-panel rounded-full px-3 py-1 text-[11px] flex items-center gap-1.5 pointer-events-none select-none ${
            isTouch ? "top-[6.6rem]" : "bottom-20"
          }`}
          data-testid="player-hp"
        >
          <span>❤️</span>
          <span className="inline-block w-24 h-1.5 rounded-full bg-white/15 overflow-hidden">
            <span
              className={`block h-full transition-[width] ${mayhemHud.hp > 50 ? "bg-emerald-400" : mayhemHud.hp > 25 ? "bg-amber-300" : "bg-rose-500"}`}
              style={{ width: `${mayhemHud.hp}%` }}
            />
          </span>
          <span className="tabular-nums text-foreground/80 w-6 text-right">{mayhemHud.hp}</span>
        </div>
      )}
      {entered && royaleHud && (
        <RoyaleHud
          hud={royaleHud}
          half={(GRID * (BLOCK + STREET)) / 2}
          isTouch={isTouch}
          cardHidden={royaleCardHidden}
          onJoin={() => {
            setRoyaleCardHidden(false);
            royaleRef.current?.join();
          }}
          onLeave={() => royaleRef.current?.leave()}
          onClose={() => {
            if (royaleHud.phase === "out") setRoyaleCardHidden(true);
            else royaleRef.current?.leave();
          }}
        />
      )}
      {/* Wiped out in "Can die" mode. */}
      {entered && downFx > 0 && (
        <div
          key={downFx}
          className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center animate-fade-in"
          data-testid="wiped-out"
        >
          <div className="absolute inset-0 bg-slate-950/50 backdrop-grayscale" />
          <div className="relative text-center animate-scale-in">
            <div className="font-heading font-black text-5xl sm:text-7xl tracking-widest text-rose-500 drop-shadow-[0_0_24px_rgba(244,63,94,0.7)]">
              WIPED OUT
            </div>
            <div className="mt-2 text-xs sm:text-sm text-white/80">Heat cleared. Waking up at the police station…</div>
          </div>
        </div>
      )}
      {/* On a phone the full panel ran down the right side into the FIRE and
          gun buttons (Jack, Nov 28), so it is one short strip at the top
          instead: stars, cruisers, the chopper, and the countdown. */}
      {entered && isTouch && !gameHud && !rebelHud?.active && mayhemHud.stars > 0 && (
        <div
          className="fixed top-[4.25rem] left-1/2 -translate-x-1/2 z-30 glass-panel rounded-full px-3 py-1.5 text-[11px] flex items-center gap-2 whitespace-nowrap pointer-events-none select-none"
          data-testid="pursuit-strip"
        >
          <span className="text-[13px] tracking-tight">
            <span className="text-amber-300">{"★".repeat(mayhemHud.stars)}</span>
            <span className="text-muted-foreground/30">{"★".repeat(5 - mayhemHud.stars)}</span>
          </span>
          <span className="text-rose-300 font-heading font-semibold">🚓 {mayhemHud.cops}</span>
          {mayhemHud.chopper !== null && (
            <span className="text-sky-300 font-heading font-semibold flex items-center gap-1">
              🚁 1
              <span className="inline-block w-8 h-1 rounded-full bg-white/15 overflow-hidden">
                <span className="block h-full bg-sky-300" style={{ width: `${mayhemHud.chopper}%` }} />
              </span>
            </span>
          )}
          {mayhemHud.forgiveIn !== null && (
            <span className="text-muted-foreground tabular-nums">
              {Math.floor(mayhemHud.forgiveIn / 60)}:{String(mayhemHud.forgiveIn % 60).padStart(2, "0")}
            </span>
          )}
        </div>
      )}
      {entered && !isTouch && !gameHud && !rebelHud?.active && (mayhemHud.stars > 0 || mayhemHud.gun || mayhemHud.bombs !== null) && (
        <div className="fixed top-40 right-4 z-30 glass-panel rounded-2xl px-3 py-2 text-xs flex flex-col items-end gap-1 pointer-events-none select-none">
          {mayhemHud.stars > 0 && (
            <div className="flex items-center gap-1.5">
              <span className="text-[15px] tracking-tight">
                <span className="text-amber-300 drop-shadow-[0_0_6px_rgba(252,211,77,0.8)]">{"★".repeat(mayhemHud.stars)}</span>
                <span className="text-muted-foreground/30">{"★".repeat(5 - mayhemHud.stars)}</span>
              </span>
            </div>
          )}
          {mayhemHud.stars > 0 && (
            <span className="text-rose-300 font-heading font-semibold">
              {mayhemHud.cops > 0 || mayhemHud.chopper !== null
                ? `🚓 ${mayhemHud.cops}${mayhemHud.chopper !== null ? " + 🚁 1" : ""} on your tail`
                : "🚨 Police on the way"}
            </span>
          )}
          {mayhemHud.chopper !== null && (
            <span className="text-sky-300 font-heading font-semibold flex items-center gap-1.5" data-testid="chopper-hud">
              🚁 Police chopper
              <span className="inline-block w-14 h-1.5 rounded-full bg-white/15 overflow-hidden">
                <span className="block h-full bg-sky-300" style={{ width: `${mayhemHud.chopper}%` }} />
              </span>
            </span>
          )}
          {mayhemHud.stars > 0 && mayhemHud.forgiveIn !== null && (
            <span className="text-muted-foreground tabular-nums">
              Lie low {Math.floor(mayhemHud.forgiveIn / 60)}:{String(mayhemHud.forgiveIn % 60).padStart(2, "0")} and they let it go
            </span>
          )}
          {mayhemHud.gun && (
            <span className="text-foreground/90">
              {GUNS[mayhemHud.gun].emoji} {GUNS[mayhemHud.gun].label}
              <span className="text-muted-foreground"> · {isTouch ? "hold FIRE · tap a gun to switch" : "R or Q fire · 1 to 5 or G switch"}</span>
            </span>
          )}
          {mayhemHud.bombs !== null && (
            <span className="text-foreground/90">
              {"🍍".repeat(mayhemHud.bombs)}
              <span className="opacity-25">{"🍍".repeat(Math.max(0, 3 - mayhemHud.bombs))}</span>
              <span className="text-muted-foreground"> · {isTouch ? "tap 🍍" : "X throw"}</span>
            </span>
          )}
        </div>
      )}
      {/* The weapon bar: one button per gun you own, so a gun you just bought
          is one tap away on a phone (there is no G key there). Tapping the gun
          in your hand puts it away. On a keyboard 1 to 5 do the same. */}
      {entered && !gameHud && !rebelHud?.active && mayhemHud.owned.length > 0 && (
        <div
          className={`fixed z-30 flex gap-1.5 select-none ${
            isTouch ? "bottom-48 right-[5.75rem] flex-row [@media(max-height:500px)]:bottom-7 [@media(max-height:500px)]:right-[13.5rem]" : "right-4 top-1/2 -translate-y-1/2 flex-col"
          }`}
          role="toolbar"
          aria-label="Weapons"
        >
          {/* On a phone the bar is one button until you open it (Jack, Dec 18
              2026: four gun buttons on screen all the time was clutter). It
              shows the gun in your hand, or the first one you own, dimmed. */}
          {isTouch && !armsOpen ? (
            <button
              onClick={() => setArmsOpen(true)}
              aria-label={`Weapons (${mayhemHud.owned.length})`}
              aria-expanded={false}
              className={`relative grid h-12 w-12 place-items-center rounded-xl text-2xl transition-transform active:scale-90 touch-manipulation ${
                mayhemHud.gun ? "bg-amber-400/90 ring-2 ring-white/80" : "glass-panel opacity-70"
              }`}
            >
              <span className="leading-none">
                {GUNS[mayhemHud.gun ?? GUN_SLOTS.find((k) => mayhemHud.owned.includes(k)) ?? mayhemHud.owned[0]]?.emoji ?? "🎒"}
              </span>
              {mayhemHud.owned.length > 1 && (
                <span className="absolute -top-1 -right-1 min-w-[1.1rem] h-[1.1rem] rounded-full bg-black/70 text-[10px] font-bold text-white grid place-items-center">
                  {mayhemHud.owned.length}
                </span>
              )}
            </button>
          ) : GUN_SLOTS.filter((k) => mayhemHud.owned.includes(k)).map((k, i) => {
            const active = mayhemHud.gun === k;
            return (
              <button
                key={k}
                onClick={() => {
                  mayhemRef.current?.select(active ? null : k);
                  setArmsOpen(false);
                }}
                aria-pressed={active}
                aria-label={active ? `Put away the ${GUNS[k].label}` : `Draw the ${GUNS[k].label}`}
                title={GUNS[k].label}
                className={`relative grid h-12 w-12 place-items-center rounded-xl text-2xl transition-transform active:scale-90 touch-manipulation ${
                  active
                    ? "bg-amber-400/90 shadow-[0_0_18px_rgba(251,191,36,0.6)] ring-2 ring-white/80"
                    : "glass-panel opacity-80 hover:opacity-100"
                }`}
              >
                <span className="leading-none">{GUNS[k].emoji}</span>
                {!isTouch && (
                  <span className="absolute bottom-0.5 right-1 font-heading text-[9px] font-bold text-white/80">{i + 1}</span>
                )}
              </button>
            );
          })}
        </div>
      )}
      {entered && isTouch && mayhemHud.gun && !rebelHud?.active && (
        <button
          onPointerDown={(e) => {
            touchFireRef.current = true;
            e.currentTarget.setPointerCapture?.(e.pointerId);
          }}
          onPointerUp={() => {
            touchFireRef.current = false;
          }}
          onPointerCancel={() => {
            touchFireRef.current = false;
          }}
          className="fixed bottom-48 right-5 [@media(max-height:500px)]:bottom-5 [@media(max-height:500px)]:right-[9rem] z-30 w-16 h-16 rounded-full bg-amber-500/90 text-white font-heading font-bold text-xs shadow-[0_0_24px_rgba(245,158,11,0.5)] active:scale-90 transition-transform select-none touch-none"
        >
          FIRE
        </button>
      )}
      {entered && isTouch && mayhemHud.bombs !== null && !rebelHud?.active && (mayhemHud.gun || mayhemHud.owned.length === 0) && (
        <button
          onPointerDown={(e) => {
            touchThrowRef.current = true;
            e.currentTarget.setPointerCapture?.(e.pointerId);
          }}
          onPointerUp={() => {
            touchThrowRef.current = false;
          }}
          onPointerCancel={() => {
            touchThrowRef.current = false;
          }}
          disabled={mayhemHud.bombs <= 0}
          aria-label="Throw a pineapple bomb"
          className="fixed bottom-[17rem] right-7 [@media(max-height:500px)]:bottom-[6rem] [@media(max-height:500px)]:right-[9.5rem] z-30 w-12 h-12 rounded-full bg-yellow-400/90 text-xl shadow-[0_0_20px_rgba(250,204,21,0.5)] active:scale-90 transition-transform select-none touch-none disabled:opacity-40"
        >
          🍍
          <span className="absolute -top-1 -right-1 min-w-[1.1rem] h-[1.1rem] rounded-full bg-black/70 text-[10px] font-bold text-white grid place-items-center">{mayhemHud.bombs}</span>
        </button>
      )}

      {/* Snowballs: the touch button, the frost when you are hit, and the line of news. */}
      {entered && isTouch && snowHud?.canThrow && snowHud.onSnow && !snowHud.sledding && !mayhemHud.gun && (
        <button
          onPointerDown={(e) => {
            touchSnowRef.current = true;
            snowThrowRef.current?.();
            e.currentTarget.setPointerCapture?.(e.pointerId);
          }}
          onPointerUp={() => {
            touchSnowRef.current = false;
          }}
          onPointerCancel={() => {
            touchSnowRef.current = false;
          }}
          aria-label="Throw a snowball"
          className="fixed bottom-[21rem] right-7 [@media(max-height:500px)]:bottom-[10rem] [@media(max-height:500px)]:right-[9.5rem] z-30 w-12 h-12 rounded-full bg-sky-100/90 text-xl shadow-[0_0_20px_rgba(186,230,253,0.6)] active:scale-90 transition-transform select-none touch-none"
        >
          ❄️
        </button>
      )}
      {entered && splatAt > 0 && <SplatFrost key={splatAt} />}
      {entered && snowHud && snowHud.msg && performance.now() - snowHud.msgAt < 4000 && (
        <div key={snowHud.msgAt} className="fixed top-[calc(env(safe-area-inset-top)+7.5rem)] md:top-[11.5rem] left-1/2 -translate-x-1/2 z-30 glass-panel rounded-full px-4 py-1.5 text-sm text-white pointer-events-none animate-in fade-in slide-in-from-top-2">
          {snowHud.msg}
        </div>
      )}
      {entered && snowHud?.onIsland && (
        <PenguinFactionsPanel
          hud={snowHud}
          onJoin={(f) => snowPlayRef.current?.join(f)}
          onLeave={() => snowPlayRef.current?.leave()}
          onCommand={(t) => snowPlayRef.current?.command(t)}
        />
      )}
      {entered && bureauHud && (
        <BureauHud
          hud={bureauHud}
          touch={isTouch}
          muted={!bureauHud.inField && !bureauHud.near && !bureauHud.atBoard && (hush.events || bureauNotNow === bureauHud.id)}
          onGo={() => bureauGoRef.current?.()}
          onDismiss={() => setBureauNotNow(bureauHud.id)}
          onRead={() => setBureauReader(true)}
          onRip={(down) => { bureauRipRef.current = down; }}
        />
      )}
      {bureauReader && bureauRef.current && (
        <BureauReader
          raids={bureauRef.current.ledger().raids}
          draw={(cv, id) => bureauRef.current?.drawInto(cv, id)}
          onClose={() => setBureauReader(false)}
        />
      )}
      {entered && nightlyHud && !(nightlyHud.at && launchUi?.watching) && !(snowWarHud && (snowWarHud.inField || snowWarHud.riding || !(hush.events || snowWarNotNow === snowWarHud.id))) && !(bureauHud && bureauHud.phase !== "quiet" && !(hush.events || bureauNotNow === bureauHud.id)) && (
        <NightlyHud
          hud={nightlyHud}
          muted={nightlyNotNow === nightlyHud.id || (!nightlyHud.at && hush.events)}
          onGo={() => nightlyGoRef.current?.()}
          onDismiss={() => {
            const id = nightlyHud.id;
            setNightlyNotNow(id);
            try {
              sessionStorage.setItem("city.nightly.notnow", String(id));
            } catch {
              /* private mode: it still holds for this visit */
            }
          }}
        />
      )}
      {entered && snowWarHud && (
        <SnowWarHud
          hud={snowWarHud}
          touch={isTouch}
          muted={!snowWarHud.inField && !snowWarHud.riding && (hush.events || snowWarNotNow === snowWarHud.id)}
          onGo={() => snowWarGoRef.current?.()}
          onRide={() => snowWarRideRef.current?.()}
          onDismiss={() => {
            const id = snowWarHud.id;
            setSnowWarNotNow(id);
            try {
              sessionStorage.setItem("city.snowwar.notnow", String(id));
            } catch {
              /* private mode: it still holds for this visit */
            }
          }}
        />
      )}

      {/* Rebel Defense battle HUD + FIRE button + hit vignette. */}
      {entered && rebelHud?.active && (
        <>
          <div className="fixed top-16 left-1/2 -translate-x-1/2 z-30 glass-panel rounded-full px-4 py-2 text-xs flex items-center gap-3">
            <span className="text-rose-300 font-heading font-semibold">⭐ REBEL DEFENSE</span>
            <span className="text-muted-foreground">wave {rebelHud.wave} · {rebelHud.kills} down</span>
            <span className="tracking-tighter text-rose-400">
              {"♥".repeat(Math.max(0, rebelHud.hp))}
              <span className="text-muted-foreground/40">{"♥".repeat(Math.max(0, 5 - rebelHud.hp))}</span>
            </span>
          </div>
          <button
            onPointerDown={(e) => {
              rebelFireRef.current?.();
              e.currentTarget.blur();
            }}
            className="fixed bottom-28 right-5 z-30 w-20 h-20 rounded-full bg-rose-500/90 text-white font-heading font-bold text-sm shadow-[0_0_30px_rgba(244,63,94,0.5)] active:scale-90 transition-transform select-none touch-none"
          >
            FIRE
          </button>
        </>
      )}
      {rebelFlash > 0 && (
        <div
          key={rebelFlash}
          className="pointer-events-none fixed inset-0 z-30"
          style={{ background: "radial-gradient(120% 120% at 50% 50%, transparent 55%, rgba(244,63,94,0.4) 100%)" }}
        />
      )}

      {/* Live mini-game status chip — sits under the top nav while a
          sky-island game is running, with a quit ✕. */}
      {gameHud && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-30 glass-panel rounded-full pl-4 pr-2 py-2 flex items-center gap-2 text-sm">
          <span className="text-primary font-heading font-semibold">{gameHud}</span>
          <button
            onClick={(e) => {
              skyGamesRef.current?.cancel();
              e.currentTarget.blur();
            }}
            className="rounded-full w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
            aria-label="Quit game"
            title="Quit game"
          >
            ✕
          </button>
        </div>
      )}

      {entered && <WizardHud wizard={wizardApi} open={wizardOpen} onOpenChange={setWizardOpen} />}
      {/* Bottom-center action stack: context buttons appear as you
          approach things — the zipline, a cow, Jerry, Vibey. */}
      {/* Vibe Heights: portalled, and outside the hushable prompt stack, because
          your home is open inside it and must not close when a prompt hides. */}
      <HeightsHud
        heights={heightsRef}
        player={heightsPlayerRef}
        actRef={heightsActRef}
        captureRef={heightsCaptureRef}
        charId={charName}
        name={playerName}
        isTouch={isTouch}
        onPause={(p) => { heightsPausedRef.current = p; }}
      />
      {/* The Owner's Lounge aboard The World: a room of its own, open over the paused city. */}
      <LoungeDoor openRef={loungeOpenRef} threshold={loungeThresholdRef} player={heightsPlayerRef} onPause={(p) => { heightsPausedRef.current = p; loungeUpRef.current = p; }} onOut={() => stepOutRef.current?.()} />
      {/* The Life Star's bridge: the photoreal room behind the Command Center's wooden door. */}
      <BridgeDoor openRef={bridgeOpenRef} onPause={(p) => { heightsPausedRef.current = p; loungeUpRef.current = p; }} />
      {/* The round door on Vibe Island: The Attic, once the First Drawing is whole. */}
      <FirstDoor world={firstDoorRef} player={heightsPlayerRef} show={entered} onPause={(p) => { heightsPausedRef.current = p; loungeUpRef.current = p; }} />
      {entered && npcTarget === null && !hush.prompts && (
        /*
         * On a touchscreen the joystick (bottom-left) and the jump button
         * (bottom-right) live at this same height, and a full-width panel of
         * ride buttons sat squarely on top of the stick, so you could not
         * steer a mount at all. Portrait: lift the whole stack above them.
         * Landscape: keep it low but only as wide as the gap between them.
         */
        <div
          data-testid="action-stack"
          className={`absolute left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2 ${
            isTouch ? "bottom-[15.5rem] landscape:bottom-6 landscape:max-w-[calc(100vw-22rem)]" : "bottom-24"
          }`}
        >
          {!mountKind && nearMount && drivingKart < 0 && (
            <button
              onClick={(e) => { mountActionRef.current?.(nearMount); e.currentTarget.blur(); }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-primary animate-pulse"
            >
              {nearMount === "dragon" ? "🐉 Ride the dragon" : nearMount === "turkey" ? "🦃 Ride the turkey" : nearMount === "helicopter" ? "🚁 Fly the helicopter" : "🦄 Ride Pegasus"}{isTouch ? "" : " (F)"}
            </button>
          )}
          {mountKind && drivingKart < 0 && (
            <div className={`glass-panel rounded-lg px-3 py-2 flex flex-wrap justify-center items-center gap-2 ${
              isTouch ? "gap-1 px-2 w-[min(36rem,calc(100vw-2rem))] landscape:w-[calc(100vw-22rem)]" : "w-[min(36rem,calc(100vw-2rem))]"
            }`}>
              <>
                <span className="text-xs text-primary">{mountKind === "dragon" ? "🐉 Dragon" : mountKind === "turkey" ? "🦃 Turkey" : mountKind === "helicopter" ? "🚁 Helicopter" : "🦄 Pegasus"}</span>
                {!isTouch && <Button size="sm" variant="ghost" className="text-primary touch-none" aria-label="Flap wings" onPointerDown={(e)=>{e.currentTarget.setPointerCapture(e.pointerId);touchJetRef.current=true;}} onPointerUp={()=>{touchJetRef.current=false;}} onPointerCancel={()=>{touchJetRef.current=false;}}>{mountKind === "helicopter" ? "Climb" : "Flap"}{isTouch ? "" : " · Space"}</Button>}
                <Button size="sm" variant="ghost" className="text-primary touch-none" onPointerDown={(e)=>{e.currentTarget.setPointerCapture(e.pointerId);diveMountRef.current=true;}} onPointerUp={()=>{diveMountRef.current=false;}} onPointerCancel={()=>{diveMountRef.current=false;}}>{mountKind === "helicopter" ? "Descend" : "Dive"}{isTouch ? "" : " · C"}</Button>
                <Button size="sm" variant={skyTagOn ? "default" : "ghost"} onClick={(e)=>{skyTagRef.current=!skyTagRef.current;setSkyTagOn(skyTagRef.current);e.currentTarget.blur();}}>{skyTagOn ? "Stop sky tag" : "Play sky tag"}</Button>
                <Button size="sm" variant="ghost" className="text-primary touch-none" onClick={async()=>{const url=new URL(window.location.href);url.searchParams.set("spawn","island");url.searchParams.delete("net");try {await navigator.clipboard.writeText(url.toString());toast("Riding link copied");} catch {toast("Share this page's address with your friend");}}}>Invite</Button>
                <Button size="sm" variant="ghost" className="text-primary touch-none" onClick={(e)=>{mountActionRef.current?.(null);e.currentTarget.blur();}}>Land & hop off</Button>
                {skyTagOn && <span className="basis-full text-center text-xs text-primary">{skyStatus}</span>}
              </>
            </div>
          )}
          {drivingKart >= 0 && (
            <div className="flex flex-wrap justify-center items-center gap-2 animate-fade-in">
              <span
                className="glass-panel rounded-full px-3 py-2 text-xs flex items-center gap-2"
                title="Vehicle health. At zero it explodes."
                data-testid="vehicle-health"
              >
                <span className={driveHp < 25 ? "animate-pulse" : ""}>{driveHp < 25 ? "🔥" : driveHp < 55 ? "💨" : "🛡️"}</span>
                <span className="relative block h-2 w-20 rounded-full bg-white/15 overflow-hidden">
                  <span
                    className="absolute inset-y-0 left-0 rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.max(0, Math.min(100, driveHp))}%`,
                      background: driveHp < 25 ? "#ef4444" : driveHp < 55 ? "#f59e0b" : "#34d399",
                    }}
                  />
                </span>
                <span className="tabular-nums text-muted-foreground w-7 text-right">{Math.max(0, driveHp)}</span>
              </span>
              {!isTouch && <span className="glass-panel rounded-full px-4 py-2 text-xs text-muted-foreground">
                {VEHICLE_SLOTS[drivingKart] === "comet" ? "W/S drive · A/D steer · Shift afterburner" : "W/S drive · A/D steer · Shift boost"}
              </span>}
              <button
                onClick={(e) => {
                  exitKartRef.current?.();
                  e.currentTarget.blur();
                }}
                className="glass-panel rounded-full px-5 py-2.5 text-sm text-primary"
              >
                ⏏ Hop out{isTouch ? "" : " (F)"}
              </button>
            </div>
          )}
          <LandmarkHud system={landmarksRef} compact={isTouch} />
          <AbyssHud
            ui={abyssUiRef}
            onAct={() => abyssActRef.current?.()}
            onLights={() => abyssRef.current?.toggleLights()}
            rise={abyssTouchRiseRef}
            compact={isTouch}
          />
          <StoryHud system={storyRef} compact={isTouch} open={storyOpen} onOpenChange={setStoryOpen} onWatching={(on) => { storyFilmRef.current = on; }} />
          <QuestHud
            system={questsRef}
            compact={isTouch}
            open={questsOpen}
            onOpenChange={setQuestsOpen}
            onWarp={(at) => questWarpRef.current?.(at)}
            onWearHat={(id) => questHatRef.current?.(id)}
          />
          <FolkChat
            near={folkNear}
            open={folkOpen}
            look={skyLook}
            onOpen={(d) => openFolk(d)}
            onClose={() => openFolk(null)}
            onSay={(id, text) => folkRef.current?.say(id, text)}
          />
          {wizardNear && !wizardOpen && wizardApi && (
            <button
              data-testid="wizard-prompt"
              onClick={(e) => {
                if (document.pointerLockElement) document.exitPointerLock();
                setWizardOpen(true);
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-amber-200 animate-pulse"
            >
              🧙 Talk to the Wizard{isTouch ? "" : " · Y"}
            </button>
          )}
          {nearGamePrompt && !gameHud && (
            <button
              onClick={(e) => {
                skyGamesRef.current?.start(nearGamePrompt.key);
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-primary animate-pulse"
            >
              🎮 Play {nearGamePrompt.name} <span className="text-amber-300">· earn ✦</span>
            </button>
          )}
          {zepMode !== "off" && (
            <button
              onClick={(e) => {
                zepHelmRef.current?.(zepMode !== "piloting");
                e.currentTarget.blur();
              }}
              className={`glass-panel rounded-full px-5 py-2.5 text-sm ${
                zepMode === "piloting" ? "text-amber-300" : "text-primary animate-pulse"
              }`}
            >
              {zepMode === "piloting" ? "🎈 Let go of the helm · P" : "🎈 Take the helm · P"}
            </button>
          )}
          {(hud.nearZip || hud.riding) && (
            <button
              onClick={(e) => {
                zipGrabRef.current?.();
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-amber-300"
            >
              {hud.riding ? "🪂 Let go" : "🧗 Grab the zipline"}
            </button>
          )}
          {hud.badPad && (
            <button
              onClick={(e) => {
                badSummonRef.current?.();
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-rose-300 font-semibold"
            >
              🦹 Summon a bad guy{isTouch ? "" : " (E)"} · {mayhemHud.bads}/3 out
            </button>
          )}
          {(hud.nearBad || hud.ridingBad) && (
            <button
              onClick={(e) => {
                badRideRef.current?.();
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-rose-300 font-semibold"
            >
              {hud.ridingBad ? `🤸 Hop off${isTouch ? "" : " (F or Space)"}` : `🦹 Ride with the bad guy${isTouch ? "" : " (F)"}`}
            </button>
          )}
          {hud.nearRideButton && (
            <button
              onClick={(e) => {
                rideButtonRef.current?.();
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-rose-300 font-semibold"
            >
              🔴 Press the red button{isTouch ? "" : " (E)"} · ride shotgun with a bad guy
            </button>
          )}
          {(hud.nearSwing || hud.swinging) && (
            <button
              onClick={(e) => {
                swingGrabRef.current?.();
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-primary"
            >
              {hud.swinging ? "🤸 Hop off (Space)" : "🪢 Jump on the swing"}
            </button>
          )}
          {mayhemHud.atStall && !shopOpen && (
            <button
              onClick={(e) => {
                setShopWeaponsFirst(true);
                setShopOpen(true);
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-rose-100 border border-rose-300/50 shadow-[0_0_24px_rgba(255,90,110,0.45)]"
            >
              🔫 Open Vibe Arms
            </button>
          )}
          {nearShop && !shopOpen && (
            <button
              onClick={(e) => {
                setShopWeaponsFirst(false);
                setShopOpen(true);
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-primary shadow-[0_0_24px_hsl(var(--primary)/0.45)]"
            >
              🛍️ Open Vibe Shop
            </button>
          )}
          {nearPortal && !portalOpen && !IOS_APP && (
            <button
              onClick={(e) => {
                setPortalOpen(true);
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-primary shadow-[0_0_24px_hsl(var(--primary)/0.45)]"
            >
              ✨ Open Vibe Maker
            </button>
          )}
          {canOut && !studioOpen && !miniOpen && (
            <div className="flex items-center gap-1">
              {wallAhead ? (
                <button
                  onClick={(e) => {
                    openStudioRef.current?.();
                    e.currentTarget.blur();
                  }}
                  className="glass-panel rounded-full px-5 py-2.5 text-sm text-white border-2 border-pink-400/80 backdrop-blur-md shadow-[0_0_24px_rgba(255,61,127,0.45)] hover:bg-white/10"
                  data-testid="paint-wall"
                >
                  🎨 Paint this wall{isTouch ? "" : " (N)"}
                </button>
              ) : (
                <div className="glass-panel rounded-full px-4 py-2 text-xs text-white/80">🎨 Spray can out. Walk up to a wall.</div>
              )}
              <button
                onClick={(e) => {
                  setCanOut(false);
                  e.currentTarget.blur();
                }}
                aria-label="Put the spray can away"
                title="Put the spray can away"
                className="glass-panel rounded-full px-3 py-2.5 text-sm text-white hover:bg-white/10"
              >
                ✕
              </button>
            </div>
          )}
          {nearMini && !miniOpen && (
            <button
              onClick={(e) => {
                setMiniOpen(nearMini);
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-white border-2 border-amber-300/80 backdrop-blur-md shadow-[0_0_24px_rgba(255,200,60,0.5)] hover:bg-white/10"
            >
              🛍️ Shop at the {nearMini.name}{isTouch ? "" : " (E)"}
            </button>
          )}
          {nearGift && (
            <button
              onClick={(e) => {
                openGiftRef.current?.();
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-white border-2 border-amber-300/80 backdrop-blur-md shadow-[0_0_24px_rgba(255,200,60,0.6)] hover:bg-white/10"
            >
              🎁 Open today's gift{isTouch ? "" : " (E)"}
            </button>
          )}
          {snowHud?.nearSled && !snowHud.sledding && (
            <button
              onClick={(e) => {
                snowPlayRef.current?.sled.begin();
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-white border-2 border-sky-300/70 backdrop-blur-md shadow-[0_0_24px_rgba(125,211,252,0.5)] hover:bg-white/10"
            >
              🛷 Ride the sled run{isTouch ? "" : " (E)"}
            </button>
          )}
          {ferryUi && (
            <div className="glass-panel rounded-full px-4 py-2 text-xs text-white border border-sky-300/50">
              ⛴️ {ferryUi.aboard
                ? `Vibe Ferry, heading for ${ferryUi.heading}`
                : ferryUi.eta <= 0
                  ? `Vibe Ferry is here. All aboard for ${ferryUi.next}!`
                  : `Vibe Ferry to ${ferryUi.next} in ${Math.ceil(ferryUi.eta)} s`}
            </div>
          )}
          {snowHud?.canThrow && snowHud.onSnow && !isTouch && !snowHud.sledding && (
            <div className="vc-snow-hint glass-panel rounded-full px-4 py-1.5 text-xs text-sky-100 border border-sky-200/40">
              ❄️ Press <b>Z</b> to throw a snowball{snowHud.hits + snowHud.splats > 0 ? ` · ${snowHud.hits} hits, ${snowHud.splats} splats` : ""}
            </div>
          )}
          {golfUi?.tee && !golfUi.playing && (
            <button
              onClick={(e) => {
                if (golfActRef.current?.()) setGolfCardOpen(false);
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-white border-2 border-emerald-300/70 backdrop-blur-md shadow-[0_0_24px_rgba(110,231,160,0.5)] hover:bg-white/10"
            >
              ⛳ Play Vibe Links from hole {golfUi.tee.hole}{isTouch ? "" : " (E)"}
            </button>
          )}
          {jetUi?.near && (
            <button
              onClick={(e) => {
                jetActRef.current?.();
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-white border-2 border-amber-300/70 backdrop-blur-md shadow-[0_0_24px_rgba(243,193,58,0.55)] hover:bg-white/10"
            >
              ✈️ Fly the {jetUi.nearJet?.livery ? `${jetUi.nearJet.livery} ` : ""}{jetUi.nearJet?.name ?? "jet"}
              {jetUi.nearJet && jetUi.nearJet.rarity !== "Common" ? ` (${jetUi.nearJet.rarity})` : ""}
              {isTouch ? "" : " (E)"}
            </button>
          )}
          {jetUi?.restockIn != null && !jetUi.near && (
            <div className="glass-panel pointer-events-none rounded-full px-5 py-2.5 text-sm text-white/90 border-2 border-white/30 backdrop-blur-md">
              🛠️ Replacement jet in {Math.floor(jetUi.restockIn / 60)}:{String(jetUi.restockIn % 60).padStart(2, "0")}
            </div>
          )}
          {jetUi?.tender && !jetUi.near && (
            <button
              onClick={(e) => {
                jetTenderRef.current?.();
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-white border-2 border-sky-300/70 backdrop-blur-md shadow-[0_0_24px_rgba(120,190,255,0.5)] hover:bg-white/10"
            >
              ⛴️ {jetUi.tender === "carrier" ? "Take the tender to the carrier" : "Tender back to shore"}{isTouch ? "" : " (E)"}
            </button>
          )}
          {airportUi?.spot && !airportOpen && (
            <button
              onClick={(e) => {
                airportActRef.current?.();
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-white border-2 border-violet-300/70 backdrop-blur-md shadow-[0_0_24px_rgba(150,110,255,0.5)] hover:bg-white/10"
            >
              {airportUi.spot === "gate" && airportUi.ticket
                ? `🛫 Board ${AIR_DESTINATIONS[airportUi.ticket.dest].flight} to ${AIR_DESTINATIONS[airportUi.ticket.dest].name}`
                : "✈️ Vibe Air: buy a ticket"}
              {isTouch ? "" : " (E)"}
            </button>
          )}
          {launchUi?.near && (
            <>
              <button
                onClick={(e) => {
                  launchActRef.current?.(false);
                  e.currentTarget.blur();
                }}
                className="glass-panel rounded-full px-5 py-2.5 text-sm text-white border-2 border-amber-300/70 backdrop-blur-md shadow-[0_0_24px_rgba(255,190,80,0.5)] hover:bg-white/10"
              >
                🚀 Launch Big Steel{isTouch ? "" : " (E)"}
              </button>
              <button
                onClick={(e) => {
                  launchActRef.current?.(true);
                  e.currentTarget.blur();
                }}
                className="glass-panel rounded-full px-5 py-2.5 text-sm text-white border-2 border-red-400/70 backdrop-blur-md shadow-[0_0_24px_rgba(255,90,60,0.5)] hover:bg-white/10"
              >
                🔴 Ride it to Mars
              </button>
            </>
          )}
          {nearRaceKiosk && !raceLobby && (
            <button
              onClick={(e) => {
                setRaceLobby(true);
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-white border-2 border-cyan-300/70 backdrop-blur-md shadow-[0_0_24px_rgba(56,232,255,0.5)] hover:bg-white/10"
            >
              🏁 Race the Vibe Kart GP{isTouch ? "" : " (E)"}
            </button>
          )}
          {cinemaUi && (
            <div className="flex flex-col items-center gap-2">
              <div
                data-cinema-now
                className="glass-panel rounded-2xl px-4 py-2 text-center text-white border border-amber-300/50 backdrop-blur-md shadow-[0_0_24px_rgba(255,180,80,0.35)]"
                style={{ background: "rgba(30,6,12,0.6)" }}
              >
                <div className="text-[10px] uppercase tracking-[0.2em] text-amber-200/90">
                  🎬 {CINEMA_HALLS[cinemaUi.floor].short} · {cinemaUi.paused ? "Paused" : cinemaUi.picked ? "Your pick" : cinemaUi.intermission ? "Next up" : "Now showing"}
                </div>
                <div className="text-sm font-semibold">{cinemaUi.intermission ? cinemaUi.next : cinemaUi.title}</div>
                {cinemaUi.by && <div className="text-[11px] italic text-teal-200/90">by {cinemaUi.by}</div>}
                <div className="text-[11px] text-white/70 tabular-nums">
                  {cinemaUi.intermission
                    ? `Starts in ${Math.floor(Math.ceil(cinemaUi.nextIn) / 60)}:${String(Math.ceil(cinemaUi.nextIn) % 60).padStart(2, "0")}`
                    : `${Math.floor(cinemaUi.at / 60)}:${String(Math.floor(cinemaUi.at) % 60).padStart(2, "0")} / ${Math.floor(cinemaUi.runtime / 60)}:${String(Math.floor(cinemaUi.runtime) % 60).padStart(2, "0")}`}
                </div>
                {!cinemaUi.inAuditorium && (
                  <div data-cinema-other className="mt-1 text-[11px] text-amber-100/80">
                    {cinemaUi.other.floor === 2 ? "Upstairs" : "Downstairs"} on {CINEMA_HALLS[cinemaUi.other.floor].short}: {cinemaUi.other.title}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap justify-center gap-2 max-w-[94vw]">
                {cinemaUi.needsTap && (
                  <button
                    data-cinema-keep="sound"
                    onClick={(e) => {
                      cinemaUnmuteRef.current?.();
                      e.currentTarget.blur();
                    }}
                    className="glass-panel rounded-full px-4 py-2 text-sm text-white border-2 border-amber-300/70 backdrop-blur-md hover:bg-white/10"
                    style={{ background: "rgba(30,6,12,0.55)" }}
                  >
                    🔊 Tap for sound
                  </button>
                )}
                {cinemaUi.nextEp && (
                  <button
                    data-cinema-next
                    onClick={(e) => {
                      cinemaPickRef.current?.(cinemaUi.nextEp!.key);
                      e.currentTarget.blur();
                    }}
                    className={`glass-panel rounded-full px-4 py-2.5 text-sm text-white border-2 backdrop-blur-md hover:bg-white/10 ${cinemaUi.endCard > 0 || cinemaUi.runtime - cinemaUi.at < 20 ? "border-amber-200 shadow-[0_0_28px_rgba(255,200,90,0.7)] animate-pulse" : "border-amber-300/70"}`}
                    style={{ background: "rgba(30,6,12,0.55)" }}
                    title={cinemaUi.nextEp.title}
                  >
                    ⏭️ Next episode{cinemaUi.endCard > 0 ? ` (${Math.ceil(cinemaUi.endCard)})` : ""}
                  </button>
                )}
                <button
                  onClick={(e) => {
                    setCinemaLibrary(true);
                    e.currentTarget.blur();
                  }}
                  className="glass-panel rounded-full px-4 py-2.5 text-sm text-white border-2 border-amber-300/70 backdrop-blur-md hover:bg-white/10"
                  style={{ background: "rgba(30,6,12,0.55)" }}
                >
                  🎞️ Pick a film
                </button>
                {cinemaUi.inAuditorium && cinemaUi.canPause && (
                  <button
                    data-cinema-pause
                    onClick={(e) => {
                      cinemaPauseRef.current?.();
                      e.currentTarget.blur();
                    }}
                    className="glass-panel rounded-full px-4 py-2.5 text-sm text-white border-2 border-amber-300/70 backdrop-blur-md hover:bg-white/10"
                    style={{ background: "rgba(30,6,12,0.55)" }}
                  >
                    {cinemaUi.paused ? "▶ Play" : "⏸ Pause"}
                  </button>
                )}
                {cinemaUi.inAuditorium && (
                  <button
                    data-cinema-fullscreen
                    onClick={(e) => {
                      setCinemaFull(true);
                      e.currentTarget.blur();
                    }}
                    className="glass-panel rounded-full px-4 py-2.5 text-sm text-white border-2 border-amber-300/70 backdrop-blur-md hover:bg-white/10"
                    style={{ background: "rgba(30,6,12,0.55)" }}
                    aria-label="Full screen"
                  >
                    ⛶{isTouch ? "" : " Full screen"}
                  </button>
                )}
                {cinemaUi.canSit && !cinemaUi.seated && (
                  <button
                    onClick={(e) => {
                      cinemaSeatRef.current?.();
                      e.currentTarget.blur();
                    }}
                    className="glass-panel rounded-full px-5 py-2.5 text-sm text-white border-2 border-amber-300/70 backdrop-blur-md shadow-[0_0_24px_rgba(255,180,80,0.45)] hover:bg-white/10"
                    style={{ background: "rgba(30,6,12,0.55)" }}
                  >
                    {cinemaUi.seated ? "🚶 Stand up" : "🍿 Take a seat"}{isTouch ? "" : " (E)"}
                  </button>
                )}
              </div>
            </div>
          )}
          <CableCarHud ui={hillUi} isTouch={isTouch} onAct={() => hillActRef.current?.()} onBell={() => hillBellRef.current?.()} />
          <PartyBusHud
            ui={busUi}
            invite={busInvite}
            isTouch={isTouch}
            onAct={() => busActRef.current?.()}
            onCall={() => busCallRef.current?.()}
            onJoin={() => busJoinRef.current?.()}
            onDismissInvite={dismissBusInvite}
          />
          {clubPrompt && (
            <button
              data-club-door
              onClick={(e) => {
                clubActRef.current?.();
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-white border-2 border-violet-300/70 backdrop-blur-md hover:bg-white/10 shadow-[0_0_24px_rgba(157,123,255,0.35)]"
              style={{ background: "rgba(30,18,70,0.55)" }}
            >
              🪩 Go down to THE BASEMENT (club){isTouch ? "" : " (E)"}
            </button>
          )}
          {metroUi && (
            <div className="flex flex-col items-center gap-2" data-metro>
              {metroUi.riding ? (
                <div
                  className={`glass-panel rounded-2xl px-5 py-2.5 text-center text-white border backdrop-blur-md ${metroUi.riding.ghost ? "border-teal-200/50 shadow-[0_0_28px_rgba(120,255,230,0.35)]" : "border-violet-300/50"}`}
                  style={{ background: metroUi.riding.ghost ? "rgba(6,40,40,0.55)" : "rgba(30,18,70,0.55)" }}
                >
                  <div className="text-[10px] uppercase tracking-[0.2em] text-white/75">{metroUi.riding.ghost ? "👻 " : "🚇 "}{metroUi.riding.line}</div>
                  <div className="text-base font-semibold leading-tight">Next stop: {metroUi.riding.to}</div>
                  <div className="text-[11px] text-white/75 tabular-nums">about {metroUi.riding.secs} s</div>
                </div>
              ) : metroUi.watching ? (
                <div className="glass-panel rounded-2xl px-5 py-2.5 text-center text-white border border-sky-300/50 backdrop-blur-md" style={{ background: "rgba(4,14,28,0.6)" }}>
                  <div className="text-[10px] uppercase tracking-[0.2em] text-red-300">● Live · camera {metroUi.watching.index + 1} of {metroUi.watching.count}</div>
                  <div className="text-sm font-semibold font-mono">{metroUi.watching.label}</div>
                </div>
              ) : (
                metroUi.place && (
                  <div className="glass-panel rounded-2xl px-4 py-2 text-center text-white border border-violet-300/40 backdrop-blur-md" style={{ background: "rgba(30,18,70,0.5)" }}>
                    <div className="text-[10px] uppercase tracking-[0.2em] text-violet-200/90">{metroUi.place === "The Hollow" ? "🦇" : "🚇"} {metroUi.place}</div>
                    {metroUi.boards.map((b) => (
                      <div key={b} className="text-[11px] text-amber-200/90 font-mono">{b}</div>
                    ))}
                  </div>
                )
              )}
              {metroUi.toast && (
                <div className="glass-panel rounded-full px-4 py-1.5 text-xs text-violet-50 border border-violet-300/40 pointer-events-none" style={{ background: "rgba(30,18,70,0.55)" }}>
                  {metroUi.toast}
                </div>
              )}
              {metroUi.action && (
                <button
                  onClick={(e) => {
                    metroActRef.current?.();
                    e.currentTarget.blur();
                  }}
                  className="glass-panel rounded-full px-5 py-2.5 text-sm text-white border-2 border-violet-300/70 backdrop-blur-md hover:bg-white/10 shadow-[0_0_24px_rgba(157,123,255,0.35)]"
                  style={{ background: "rgba(30,18,70,0.55)" }}
                >
                  {metroUi.action.emoji} {metroUi.action.label}
                  {isTouch ? "" : " (E)"}
                </button>
              )}
            </div>
          )}
          {ashramUi && (
            <div className="flex flex-col items-center gap-2" data-ashram>
              {ashramUi.session ? (
                <div
                  className="glass-panel rounded-3xl px-5 py-3 text-center text-white border border-amber-100/40 backdrop-blur-md shadow-[0_0_32px_rgba(255,214,160,0.3)] flex items-center gap-4"
                  style={{ background: "rgba(38,28,18,0.55)" }}
                >
                  {/* The breathing circle: grows on the in-breath, shrinks on the out. */}
                  <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
                    <div className="absolute inset-0 rounded-full border border-amber-100/30" />
                    <div
                      className="rounded-full bg-amber-200/30 border border-amber-100/70 shadow-[0_0_18px_rgba(255,220,170,0.6)]"
                      style={{ width: `${30 + ashramUi.session.breath * 70}%`, height: `${30 + ashramUi.session.breath * 70}%`, transition: "width 0.25s linear, height 0.25s linear" }}
                    />
                  </div>
                  <div className="text-left min-w-0">
                    <div className="text-[10px] uppercase tracking-[0.2em] text-amber-100/80">
                      {ashramUi.session.kind === "yoga"
                        ? ashramUi.session.step > 0
                          ? `🧘 Pose ${ashramUi.session.step} of ${ashramUi.session.steps} · ${ashramUi.session.held}/${ashramUi.session.steps} held`
                          : "🔔 Rest"
                        : `🪷 ${ashramUi.session.subtitle}`}
                    </div>
                    <div className="text-base font-semibold leading-tight">
                      {ashramUi.session.title}
                      {ashramUi.session.kind === "yoga" && <span className="font-normal italic text-white/70"> · {ashramUi.session.subtitle}</span>}
                    </div>
                    <div className="text-xs text-white/80 max-w-[17rem]">{ashramUi.session.cue}</div>
                    <div className="text-[11px] text-amber-100/90 tabular-nums mt-0.5">
                      {ashramUi.session.breathWord} ·{" "}
                      {ashramUi.session.kind === "yoga"
                        ? `${Math.ceil(ashramUi.session.secs)}s`
                        : `${Math.floor(ashramUi.session.secs / 60)}:${String(Math.floor(ashramUi.session.secs) % 60).padStart(2, "0")}`}
                    </div>
                  </div>
                </div>
              ) : (
                ashramUi.near && (
                  <div
                    className="glass-panel rounded-2xl px-4 py-2 text-center text-white border border-amber-100/40 backdrop-blur-md"
                    style={{ background: "rgba(38,28,18,0.5)" }}
                  >
                    <div className="text-[10px] uppercase tracking-[0.2em] text-amber-100/90">🪷 Vibe Ashram</div>
                    <div className="text-[11px] text-white/75">{ashramUi.stats || "Mats in the Lotus Hall, cushions under the Bodhi tree"}</div>
                  </div>
                )
              )}
              {ashramUi.toast && (
                <div className="glass-panel rounded-full px-4 py-1.5 text-xs text-amber-50 border border-amber-100/40 pointer-events-none" style={{ background: "rgba(38,28,18,0.55)" }}>
                  {ashramUi.toast}
                </div>
              )}
              {ashramUi.needsTap && (
                <div className="text-[11px] text-white/80 pointer-events-none">🔈 Tap anywhere to hear the flute and the bowls</div>
              )}
              {(ashramUi.action || ashramUi.session) && (
                <button
                  onClick={(e) => {
                    ashramActRef.current?.();
                    e.currentTarget.blur();
                  }}
                  className="glass-panel rounded-full px-5 py-2.5 text-sm text-white border-2 border-amber-100/70 backdrop-blur-md hover:bg-white/10 shadow-[0_0_24px_rgba(255,214,160,0.35)]"
                  style={{ background: "rgba(38,28,18,0.55)" }}
                >
                  {ashramUi.session
                    ? ashramUi.session.kind === "yoga" ? "🙏 Roll up your mat" : "🙏 Open your eyes"
                    : `${ashramUi.action!.emoji} ${ashramUi.action!.label}`}
                  {isTouch ? "" : " (E)"}
                </button>
              )}
            </div>
          )}
          <ChinatownHud
            chinatown={chinatownRef}
            isTouch={isTouch}
            onAct={() => chinatownActRef.current?.()}
          />
          <HubHud hub={dudeRef} isTouch={isTouch} onAct={() => dudeActRef.current?.()} />
          <CircusHud
            circus={circusRef}
            isTouch={isTouch}
            onAct={() => circusActRef.current?.()}
            onHopOff={() => circusHopRef.current?.()}
            onLeap={() => {
              circusLeapRef.current = performance.now() + 160;
            }}
            onCommand={(t) => circusRef.current?.command(t)}
            onKnifeAgain={() => circusRef.current?.knifeAgain()}
            onKnifeLeave={() => circusKnifeLeaveRef.current?.()}
          />
          <BallparkHud ballpark={ballparkRef} isTouch={isTouch} onAct={() => ballparkActRef.current?.()} onLeave={() => ballparkLeaveRef.current?.()} />
          <MarketHud market={marketRef} isTouch={isTouch} onAct={() => marketActRef.current?.()} />
          <WildsHud wilds={wildsRef} isTouch={isTouch} onAct={() => wildsActRef.current?.()} />
          <BizHud biz={bizRef} isTouch={isTouch} />
          <BuildReplayHud replay={replayRef} isTouch={isTouch} onPlay={() => replayPlayRef.current?.()} onSkip={() => replayRef.current?.stop()} />
          <LifeStarHud star={lifeStarRef} read={readLifeStar} isTouch={isTouch} onAct={() => lifeStarActRef.current?.()} onFire={(on) => (starFireRef.current = on ? "button" : null)} />
          <BlueprintHud planet={blueprintRef} read={readBlueprint} isTouch={isTouch} onAct={() => blueprintActRef.current?.()} />
          <JungleHud read={readJungle} />
          <BurjHud burj={burjRef} isTouch={isTouch} onAct={() => burjActRef.current?.()} />
          <ParkHud park={parkRef} isTouch={isTouch} onAct={() => parkActRef.current?.()} onView={() => parkRef.current?.toggleView()} />
          <PierHud pier={pierRef} isTouch={isTouch} onAct={() => pierActRef.current?.()} onHopOff={() => pierHopRef.current?.()} />
          <CruiseHud cruise={cruiseRef} isTouch={isTouch} onAct={() => cruiseActRef.current?.()} />
          <FairHud fair={fairRef} isTouch={isTouch} onAct={() => fairActRef.current?.()} onHopOff={() => fairHopRef.current?.()} />
          <ZooHud
            zoo={zooRef}
            isTouch={isTouch}
            onAct={() => zooActRef.current?.()}
            onSnap={() => zooSnapRef.current?.()}
            onHopOff={() => zooHopRef.current?.()}
          />
          {placidaUi && (
            <div className="flex flex-col items-center gap-2" data-placida>
              {placidaUi.announcement && (
                <div className="glass-panel rounded-2xl px-4 py-2 text-xs text-white border border-rose-200/60 max-w-[22rem] text-center" style={{ background: "rgba(60,30,40,0.55)" }}>
                  <div className="text-[10px] uppercase tracking-[0.2em] text-rose-100/90">📣 Placida announcement</div>
                  <div className="italic">{placidaUi.announcement}</div>
                </div>
              )}
              {placidaUi.boat && (
                <div className="glass-panel rounded-full px-4 py-2 text-xs text-white border border-rose-200/50">
                  ⛵ {placidaUi.boat.aboard
                    ? `Boat to ${placidaUi.boat.heading}`
                    : placidaUi.boat.eta <= 0
                      ? `The boat is here. All aboard for ${placidaUi.boat.next}!`
                      : `Boat to ${placidaUi.boat.next} in ${Math.ceil(placidaUi.boat.eta)} s`}
                </div>
              )}
              {placidaUi.toast && (
                <div className="glass-panel rounded-2xl px-4 py-2 text-xs text-white border border-white/30 max-w-[22rem] text-center">{placidaUi.toast}</div>
              )}
              {placidaUi.hunt && !placidaUi.toast && (
                <div className="glass-panel rounded-2xl px-4 py-2 text-xs text-white border border-amber-200/60 max-w-[22rem] text-center" style={{ background: "rgba(60,44,20,0.55)" }}>
                  <div className="text-[10px] uppercase tracking-[0.2em] text-amber-100/90">🕰️ The Missing Hands · {placidaUi.hunt.found} of {placidaUi.hunt.of}</div>
                  <div>{placidaUi.hunt.clue}</div>
                </div>
              )}
              {placidaUi.action && (
                <button
                  onClick={(e) => {
                    placidaActRef.current?.();
                    e.currentTarget.blur();
                  }}
                  className="glass-panel rounded-full px-5 py-2.5 text-sm text-white border-2 border-rose-200/70 backdrop-blur-md hover:bg-white/10"
                  style={{ background: "rgba(60,30,40,0.5)" }}
                >
                  {placidaUi.action.emoji} {placidaUi.action.label}
                  {isTouch ? "" : " (E)"}
                </button>
              )}
            </div>
          )}
          {benchUi && (
            <button
              data-bench-pill
              onClick={(e) => {
                benchSitRef.current?.();
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-white border-2 border-amber-200/70 backdrop-blur-md hover:bg-white/10"
              style={{ background: "rgba(36,26,16,0.55)" }}
            >
              {benchUi === "seated" ? "🚶 Stand up" : "🪑 Sit down"}{isTouch ? "" : " (E)"}
            </button>
          )}
          {operaUi && (
            <div className="flex flex-col items-center gap-2">
              <div
                data-opera-now
                className="glass-panel rounded-2xl px-4 py-2 text-center text-white border border-rose-200/50 backdrop-blur-md shadow-[0_0_24px_rgba(255,200,180,0.3)]"
                style={{ background: "rgba(40,18,14,0.6)" }}
              >
                <div className="text-[10px] uppercase tracking-[0.2em] text-rose-100/90">
                  🎻 Vibe Opera House · {operaUi.applause ? "Next up" : "Now playing"}
                </div>
                <div className="text-sm font-semibold">
                  {operaUi.applause ? operaUi.next : operaUi.title}
                  <span className="font-normal text-white/70"> · {operaUi.applause ? operaUi.nextComposer : operaUi.composer}</span>
                </div>
                <div className="text-[11px] text-white/70 tabular-nums">
                  {operaUi.applause
                    ? `👏 Starts in ${Math.ceil(operaUi.at)}s`
                    : `${Math.floor(operaUi.at / 60)}:${String(Math.floor(operaUi.at) % 60).padStart(2, "0")} / ${Math.floor(operaUi.length / 60)}:${String(Math.floor(operaUi.length) % 60).padStart(2, "0")}`}
                </div>
              </div>
              {(operaUi.canSit || operaUi.seated) && (
                <button
                  onClick={(e) => {
                    operaSeatRef.current?.();
                    e.currentTarget.blur();
                  }}
                  className="glass-panel rounded-full px-5 py-2.5 text-sm text-white border-2 border-rose-200/70 backdrop-blur-md hover:bg-white/10"
                  style={{ background: "rgba(40,18,14,0.55)" }}
                >
                  {operaUi.seated ? "🚶 Stand up" : "💺 Take a seat"}{isTouch ? "" : " (E)"}
                </button>
              )}
            </div>
          )}
          {concertNow && (
            <ConcertHud
              now={concertNow}
              onStage={onConcertStage}
              isTouch={isTouch}
              onSolo={() => concertSoloRef.current?.()}
              onExternal={(on) => concertExternalRef.current?.(on)}
            />
          )}
          {arcadeStation && !cabinetGame && !prizeOpen && !gameWallOpen && (
            <button
              onClick={(e) => {
                openCabinet(arcadeStation);
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-white border-2 backdrop-blur-md transition-colors hover:bg-white/10"
              style={{ borderColor: arcadeStation.accent, boxShadow: `0 0 24px ${arcadeStation.accent}88`, background: "rgba(10,6,24,0.55)" }}
            >
              {arcadeStation.emoji} {arcadeStation.kind === "prizes" ? `Prize Counter, ${ticketCount} tickets` : arcadeStation.kind === "games" ? "Every game in the Vibe Verse" : `Play ${arcadeStation.title}`}{isTouch ? "" : " (E)"}
            </button>
          )}
          {nearArcade && !arcadeOpen && (
            <button
              onClick={(e) => {
                setArcadeOpen(true);
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-fuchsia-100 border border-fuchsia-300/50 shadow-[0_0_24px_rgba(232,121,249,0.55)] bg-fuchsia-950/30 backdrop-blur-md hover:bg-fuchsia-500/15 transition-colors"
            >
              🕹️ Play Esmeralda Jump
            </button>
          )}
          {nearRps && !rpsOpen && !IOS_APP && (
            <button
              onClick={(e) => {
                setRpsOpen(true);
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-emerald-100 border border-emerald-300/50 shadow-[0_0_24px_rgba(125,255,212,0.55)] bg-emerald-950/30 backdrop-blur-md hover:bg-emerald-400/15 transition-colors"
            >
              ✊ Bet against the house
            </button>
          )}
          {nearRadio && (
            <button
              onClick={(e) => {
                window.dispatchEvent(new Event("vibefm:open"));
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-amber-100 border border-amber-300/50 shadow-[0_0_24px_rgba(255,179,71,0.55)] bg-amber-950/30 backdrop-blur-md hover:bg-amber-400/15 transition-colors"
            >
              📻 Tune VIBE FM
            </button>
          )}
          {nearTv && !galleryOpen && galleryPhotos.length > 0 && (
            <button
              onClick={(e) => {
                setGalleryOpen(true);
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-cyan-100 border border-cyan-300/50 shadow-[0_0_24px_rgba(122,240,255,0.55)] bg-cyan-950/30 backdrop-blur-md hover:bg-cyan-300/15 transition-colors"
            >
              📸 Open Holo Gallery ({galleryPhotos.length})
            </button>
          )}
          {nearNinjaPortal && !underground && (
            <button
              onClick={(e) => {
                enterUndergroundRef.current?.();
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-purple-100 border border-purple-400/50 shadow-[0_0_24px_rgba(183,138,255,0.55)] bg-purple-950/30 backdrop-blur-md hover:bg-purple-500/15 transition-colors"
            >
              🥷 Enter Ninja Portal
            </button>
          )}
          {nearAvatarPortal && (
            <div className="flex flex-col items-center gap-2">
              <div className="glass-panel rounded-2xl px-2.5 py-2 flex items-center gap-2 border border-cyan-300/40 shadow-[0_0_28px_rgba(122,240,255,0.55)] bg-cyan-950/30 backdrop-blur-md">
                <button
                  onClick={(e) => {
                    setAvatarPreviewIdx((i) => (i - 1 + CHARACTERS.length) % CHARACTERS.length);
                    e.currentTarget.blur();
                  }}
                  aria-label="Previous character"
                  className="w-9 h-9 rounded-full bg-cyan-500/15 hover:bg-cyan-500/30 text-cyan-100 text-lg leading-none transition-colors"
                >
                  ◀
                </button>
                <div className="min-w-[150px] text-center px-1">
                  <div className="text-[9px] uppercase tracking-[0.25em] text-cyan-300/70">
                    Hologram · {avatarPreviewIdx + 1}/{CHARACTERS.length}
                  </div>
                  <div className="font-heading text-cyan-100 text-sm tracking-wide truncate">
                    {CHARACTERS[avatarPreviewIdx]?.name.replace(/_/g, " ") ?? "—"}
                  </div>
                </div>
                <button
                  onClick={(e) => {
                    setAvatarPreviewIdx((i) => (i + 1) % CHARACTERS.length);
                    e.currentTarget.blur();
                  }}
                  aria-label="Next character"
                  className="w-9 h-9 rounded-full bg-cyan-500/15 hover:bg-cyan-500/30 text-cyan-100 text-lg leading-none transition-colors"
                >
                  ▶
                </button>
              </div>

              {/* Look one up by name, or open the whole roster at once — the
                  arrows are unusable for sixty bodies. */}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={avatarSearch}
                  onChange={(e) => {
                    const v = e.target.value;
                    setAvatarSearch(v);
                    const q = v.trim().toLowerCase();
                    if (!q) return;
                    const i = CHARACTERS.findIndex(
                      (c) =>
                        (c.label ?? "").toLowerCase().includes(q) ||
                        c.name.toLowerCase().replace(/_/g, " ").includes(q),
                    );
                    if (i >= 0) setAvatarPreviewIdx(i);
                  }}
                  placeholder="Search by name…"
                  className="glass-panel rounded-full px-4 py-1.5 text-[12px] text-cyan-100 placeholder:text-cyan-300/50 bg-cyan-950/30 border border-cyan-300/30 focus:outline-none focus:border-cyan-300/80 w-48"
                />
                <button
                  onClick={(e) => {
                    setAvatarDashOpen(true);
                    e.currentTarget.blur();
                  }}
                  className="glass-panel rounded-full px-3.5 py-1.5 text-[12px] text-cyan-100 border border-cyan-300/40 bg-cyan-950/30 hover:bg-cyan-500/15 transition-colors whitespace-nowrap"
                >
                  🗂 All {CHARACTERS.length}
                </button>
              </div>

              <button
                onClick={(e) => {
                  const c = CHARACTERS[avatarPreviewIdx];
                  if (!c) return;
                  setCharName(c.name);
                  charRef.current = c.name;
                  setActiveCharacter(c.name);
                  loadPilotRef.current?.(c.name);
                  e.currentTarget.blur();
                }}
                disabled={CHARACTERS[avatarPreviewIdx]?.name === charName}
                className="glass-panel rounded-full px-5 py-2.5 text-sm text-cyan-100 border border-cyan-300/50 shadow-[0_0_24px_rgba(122,240,255,0.5)] disabled:opacity-50 disabled:cursor-default hover:bg-cyan-500/15 transition-colors"
              >
                {CHARACTERS[avatarPreviewIdx]?.name === charName
                  ? "✓ Equipped"
                  : "✨ Become this character"}
              </button>
              {!bigMode ? (
                <input
                  type="password"
                  value={secretInput}
                  placeholder="whisper the secret word…"
                  onChange={(e) => {
                    const v = e.target.value;
                    setSecretInput(v);
                    if (v.trim().toLowerCase() === "magically weird") {
                      setBigMode(true);
                      setSecretInput("");
                    }
                  }}
                  maxLength={32}
                  className="glass-panel rounded-full px-3 py-1.5 text-[11px] text-center text-cyan-200 placeholder:text-cyan-300/50 bg-transparent border border-cyan-300/30 focus:outline-none focus:border-cyan-300/80 w-56"
                />
              ) : (
                <div className="glass-panel rounded-2xl px-3 py-2 flex items-center gap-2 border border-cyan-300/40 shadow-[0_0_24px_rgba(122,240,255,0.45)]">
                  <span className="text-[11px] text-cyan-200">🔮 size</span>
                  <input
                    type="range"
                    min={0.5}
                    max={8}
                    step={0.1}
                    value={bigSize}
                    onChange={(e) => {
                      const s = Number(e.target.value);
                      setBigSize(s);
                      setPlayerScaleRef.current?.(s);
                    }}
                    className="w-40 accent-cyan-300"
                  />
                  <span className="text-[11px] tabular-nums text-cyan-100 w-10 text-right">
                    {bigSize.toFixed(1)}x
                  </span>
                  <button
                    onClick={(e) => {
                      setBigSize(1);
                      setPlayerScaleRef.current?.(1);
                      e.currentTarget.blur();
                    }}
                    className="text-[10px] text-cyan-300/80 hover:text-cyan-100 px-1"
                    title="Reset"
                  >
                    ↺
                  </button>
                </div>
              )}
            </div>
          )}
          {/* nearPerson bump/message moved to a floating in-world bubble above the character */}
          {nearRoster && !rosterOpen && (
            <button
              onClick={(e) => {
                setRosterOpen(true);
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-primary shadow-[0_0_24px_hsl(var(--primary)/0.45)]"
            >
              📺 Open Live Roster
            </button>
          )}

          {hud.nearCow && (
            <button
              onClick={(e) => {
                mooRef.current?.();
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm"
            >
              🐄 Moo
            </button>
          )}
          {/* Talk to Jerry moved to a floating in-world bubble above Jerry */}
          {nearBlasterRack && (
            <button
              onClick={(e) => {
                rebelStartRef.current?.();
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-rose-300 animate-pulse"
            >
              🔫 Grab the blaster · REBEL DEFENSE
            </button>
          )}
          {nearSkiGate && (
            <button
              onClick={(e) => {
                skiTravelRef.current?.("peak");
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-primary animate-pulse"
            >
              ⛷ Ski Powder Peak
            </button>
          )}
          {nearSkiReturn && (
            <button
              onClick={(e) => {
                skiTravelRef.current?.("island");
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-primary animate-pulse"
            >
              🏝 Back to Vibe Island
            </button>
          )}
          {nearKart >= 0 && drivingKart < 0 && (
            <button
              onClick={(e) => {
                enterKartRef.current?.(nearKart);
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-primary animate-pulse"
            >
              {VEHICLE_SLOTS[nearKart] === "monster"
                ? "🚚 Drive the monster truck"
                : VEHICLE_SLOTS[nearKart] === "comet"
                  ? "☄️ Drive the Vibe Comet"
                  : VEHICLE_SLOTS[nearKart] === "mower"
                    ? "🌱 Ride the lawnmower"
                    : "🏎️ Drive the vibe kart"}
              {isTouch ? "" : " (F)"}
            </button>
          )}
          {nearRide >= 0 && nearKart < 0 && drivingKart < 0 && (
            <button
              onClick={(e) => {
                enterRideRef.current?.(nearRide);
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-primary animate-pulse"
            >
              🚗 Take the wheel{isTouch ? "" : " (F)"}
            </button>
          )}
          {nearSnackfe && (
            <div className="flex flex-col items-center gap-1.5 animate-fade-in">
              {snackMsg && (
                <div className="text-[11px] text-emerald-100 bg-emerald-500/15 ring-1 ring-emerald-300/30 rounded-full px-3 py-1 max-w-[18rem] text-center">
                  {snackMsg}
                </div>
              )}
              <div className="glass-panel rounded-2xl px-2.5 py-2 flex items-center gap-1.5 border border-emerald-300/30 shadow-[0_0_24px_rgba(70,232,140,0.35)] bg-[#14181d]/70 backdrop-blur-md">
                <span className="text-[10px] uppercase tracking-[0.18em] text-emerald-300/80 pl-1 pr-0.5 hidden sm:inline">
                  order
                </span>
                {SNACK_MENU.map((item) => {
                  const canAfford = hud.gems >= item.cost;
                  const owned = purchases[item.name] ?? 0;
                  return (
                    <button
                      key={item.name}
                      disabled={!canAfford}
                      title={`${item.name} — ✦${item.cost}`}
                      onClick={(e) => {
                        buySnack(item);
                        e.currentTarget.blur();
                      }}
                      className={`relative flex flex-col items-center rounded-xl px-2 py-1 transition-all ${
                        canAfford
                          ? "hover:bg-emerald-400/15 hover:ring-1 hover:ring-emerald-300/40 active:scale-95"
                          : "opacity-35 cursor-not-allowed"
                      }`}
                    >
                      <span className="text-xl leading-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)]">
                        {item.emoji}
                      </span>
                      <span className="text-[9px] font-mono text-amber-300 mt-0.5">✦{item.cost}</span>
                      {owned > 0 && (
                        <span className="absolute -top-1 -right-0.5 text-[8px] font-bold text-emerald-950 bg-emerald-300 rounded-full w-3.5 h-3.5 flex items-center justify-center">
                          {owned}
                        </span>
                      )}
                    </button>
                  );
                })}
                <span className="text-xs font-heading font-semibold text-amber-300 pl-1 pr-1 whitespace-nowrap">
                  ✦ {hud.gems}
                </span>
              </div>
            </div>
          )}
          {nearVibey && (
            <button
              onClick={(e) => {
                setNpcTarget("vibey");
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-primary animate-pulse"
            >
              💬 Talk to Vibey
            </button>
          )}
          {nearNinjaCast && (
            <button
              onClick={(e) => {
                setNpcTarget(nearNinjaCast.key);
                e.currentTarget.blur();
              }}
              className="glass-panel rounded-full px-5 py-2.5 text-sm text-primary animate-pulse"
            >
              🥷 Talk to {nearNinjaCast.name}{" "}
              <span className="text-amber-300">· THE PALACE</span>
            </button>
          )}
        </div>
      )}
      {rosterOpen && (
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-20 glass-panel rounded-2xl p-4 w-[min(94vw,28rem)] flex flex-col gap-3 animate-fade-in border border-primary/40 shadow-[0_0_30px_hsl(var(--primary)/0.35)]">
          <div className="flex items-center justify-between">
            <span className="font-heading font-semibold tracking-[0.2em] text-primary text-xs flex items-center gap-2">
              <span className="inline-block w-2 h-2 rounded-full bg-rose-400 animate-pulse" />
              LIVE ROSTER · vibe-lobby
            </span>
            <button
              onClick={() => setRosterOpen(false)}
              className="text-muted-foreground hover:text-foreground px-1"
              aria-label="Close"
            >
              ✕
            </button>
          </div>
          <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-muted-foreground border-b border-primary/20 pb-2">
            <span>{rosterAgents.length} online</span>
            <span>tile (x, y) · 12×8 grid</span>
          </div>
          <div className="max-h-[55vh] overflow-y-auto flex flex-col gap-1 font-mono text-sm">
            {rosterAgents.length === 0 ? (
              <div className="text-center text-muted-foreground italic py-6">
                waiting for agents…
              </div>
            ) : (
              rosterAgents.map((a, i) => (
                <div
                  key={a.key}
                  className={`flex items-center justify-between rounded-md px-3 py-2 ${
                    i % 2 === 0 ? "bg-primary/5" : ""
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span
                      className={`inline-block w-2 h-2 rounded-full shrink-0 ${
                        a.status === "offline" ? "bg-muted-foreground" : "bg-primary"
                      }`}
                    />
                    {isAdmin && editingAgentId === a.id ? (
                      <input
                        autoFocus
                        value={editingAgentName}
                        onChange={(e) => setEditingAgentName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") setEditingAgentId(null);
                          if (e.key === "Enter") {
                            const next = editingAgentName.trim();
                            if (!next || next === a.name) { setEditingAgentId(null); return; }
                            setSavingAgentId(a.id);
                            supabase
                              .from("world_agents")
                              .update({ name: next })
                              .eq("id", a.id)
                              .then(({ error }) => {
                                setSavingAgentId(null);
                                setEditingAgentId(null);
                                if (error) {
                                  console.warn("[roster] rename failed", error);
                                  toast.error("Couldn't rename", { description: error.message });
                                } else {
                                  toast.success("Renamed", { description: `${a.name} → ${next}` });
                                }
                              });
                          }
                        }}
                        onBlur={() => setEditingAgentId(null)}
                        className="flex-1 min-w-0 bg-background/60 border border-primary/40 rounded px-2 py-0.5 text-sm text-foreground outline-none focus:border-primary"
                      />
                    ) : (
                      <>
                        <span className="truncate text-foreground">{a.name}</span>
                        {isAdmin && (
                          <button
                            onClick={() => { setEditingAgentId(a.id); setEditingAgentName(a.name); }}
                            disabled={savingAgentId === a.id}
                            className="text-[10px] uppercase tracking-wider text-primary/70 hover:text-primary px-1 disabled:opacity-50"
                            title="Rename agent (admin)"
                          >
                            ✎
                          </button>
                        )}
                      </>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-xs text-primary/80 tabular-nums">
                    <span>
                      {a.x === null || a.y === null
                        ? "—"
                        : `${String(a.x).padStart(2, " ")},${String(a.y).padStart(2, " ")}`}
                    </span>
                    <span className="text-muted-foreground w-14 text-right">
                      {a.status || "online"}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground text-center pt-1">
            updates instantly when agents join, move, or sign off
          </div>
        </div>
      )}

      {npcTarget !== null && (
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-20 glass-panel rounded-2xl p-3 w-[min(92vw,26rem)] flex flex-col gap-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-heading font-semibold tracking-wider text-primary">
              {npcTarget === "jerry"
                ? "JERRY · snail of Jerry's Plaza"
                : npcTarget === "vibey"
                  ? "VIBEY · community agent"
                  : `${npcDisplayName(npcTarget).toUpperCase()} · ${palaceCast[npcTarget]?.title ?? ""} · THE PALACE`}
            </span>
            <button
              onClick={() => {
                endVoice();
                setNpcTarget(null);
              }}
              className="text-muted-foreground hover:text-foreground px-1"
              aria-label="Close"
            >
              ✕
            </button>
          </div>
          {npcTarget === "vibey" && (
            <div className="flex items-center gap-2 text-[11px]">
              {voiceState === "off" ? (
                <button
                  onClick={() => void beginVoice()}
                  className="rounded-full bg-primary/25 text-primary px-3 py-1.5 hover:bg-primary/35 transition-colors"
                >
                  🎙️ Talk out loud
                </button>
              ) : (
                <>
                  <button
                    onClick={endVoice}
                    className="rounded-full bg-destructive/25 text-destructive px-3 py-1.5 hover:bg-destructive/35 transition-colors"
                  >
                    ⏹ End voice
                  </button>
                  <span
                    className={
                      voiceState === "speaking"
                        ? "text-primary animate-pulse"
                        : "text-muted-foreground"
                    }
                  >
                    {voiceState === "connecting"
                      ? "opening the voice line…"
                      : voiceState === "speaking"
                        ? "🔊 Vibey is speaking…"
                        : "🎙️ listening — just talk"}
                  </span>
                </>
              )}
            </div>
          )}
          <div className="max-h-[26dvh] overflow-y-auto space-y-1.5 text-xs">
            {npcLogs[npcTarget].length === 0 && (
              <div className="text-muted-foreground">
                {npcTarget === "jerry"
                  ? "Jerry's eye stalks swivel toward you. Very slowly."
                  : npcTarget === "vibey"
                    ? "Vibey hovers a little closer, waiting for you to say something."
                    : `${npcDisplayName(npcTarget)} adjusts their mask and glances at the confessional cam.`}
              </div>
            )}
            {npcLogs[npcTarget].map((m, i) => (
              <div key={i}>
                <span className={m.who === "npc" ? "text-primary" : "text-amber-300"}>
                  {m.who === "npc" ? npcDisplayName(npcTarget) : playerName}
                </span>{" "}
                <span className="text-foreground/90">{m.text}</span>
              </div>
            ))}
            {vibeyThinking && (
              <div className="text-muted-foreground animate-pulse">
                {npcTarget === "jerry"
                  ? "Jerry is thinking… slowly…"
                  : npcTarget === "vibey"
                    ? "Vibey is thinking…"
                    : `${npcDisplayName(npcTarget)} is choosing their words for the cameras…`}
              </div>
            )}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const t = vibeyDraft.trim();
              if (!t || vibeyThinking) return;
              setVibeyDraft("");
              void sendToNpc(npcTarget, t);
            }}
            className="flex gap-1.5"
          >
            <input
              value={vibeyDraft}
              onChange={(e) => setVibeyDraft(e.target.value)}
              placeholder={`say something to ${npcDisplayName(npcTarget)}`}
              maxLength={280}
              className="flex-1 min-w-0 bg-muted/40 border border-border/40 rounded-lg px-2 py-1.5 text-xs outline-none focus:border-primary/60"
            />
            <button
              type="submit"
              disabled={vibeyThinking}
              className="px-2.5 rounded-lg bg-primary/25 text-primary text-xs disabled:opacity-50"
            >
              →
            </button>
          </form>
        </div>
      )}

      {/* Controls hint, fades in once you enter. */}
      {/* Keyboard hints mean nothing on a touchscreen, and a landscape phone is
          wide enough for `sm:` to show them right under the ride buttons. */}
      {entered && !isLive && !isTouch && !roadsterUi?.inCar && (
        <div className="vbl-clear absolute bottom-4 right-4 glass-panel rounded-2xl px-4 py-3 text-[11px] text-muted-foreground pointer-events-none hidden sm:block">
          WASD move · Shift run · <span className="text-primary">Space hold = jetpack</span> ·{" "}
          <span className="text-primary">T dance</span> · drag look · pinch / scroll zoom
        </div>
      )}

      {/*
        Diving is a gesture, not a button, which makes it the kind of thing
        nobody ever finds. So say it, once, while they are in the water — where
        it is the only thing they can do and the only place it means anything.
      */}
      {entered && !isLive && inWater && (
        <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-40 animate-scale-in">
          <span className="glass-panel rounded-full px-4 py-2 text-xs pointer-events-none">
            <span className="mr-1.5">🤿</span>
            <span className="text-muted-foreground">Look down and swim to </span>
            <span className="font-semibold text-primary">dive</span>
            <span className="text-muted-foreground"> · Space to surface</span>
          </span>
        </div>
      )}

      {/* What you're dancing, while you're dancing it. */}
      {entered && !isLive && activeDance && !isHeldPose(activeDance) && (
        <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 animate-scale-in">
          <span className="glass-panel rounded-full px-4 py-2 text-xs pointer-events-none">
            <span className="mr-1.5">{findDance(activeDance)?.emoji}</span>
            <span className="font-semibold text-primary">{findDance(activeDance)?.label}</span>
            <span className="text-muted-foreground"> · T for another · walk to stop</span>
          </span>
          {/* The crowd, and what it is worth. The track gains a layer at 2, 3
              and 5 dancers, so this is the one number that explains why the
              music just got bigger. */}
          <span className="glass-panel rounded-full px-3 py-2 text-xs pointer-events-none">
            <span className="mr-1">🎵</span>
            <span className="font-semibold text-primary">
              {danceCrowd} dancing
            </span>
            <span className="text-muted-foreground">
              {nextLayerAt(danceCrowd)
                ? ` · ${nextLayerAt(danceCrowd)! - danceCrowd} more for the next layer`
                : " · full mix"}
            </span>
            <span className="ml-1.5 tracking-widest text-primary/70">
              {"▮".repeat(musicLayerCount(danceCrowd))}
              <span className="text-muted-foreground/40">
                {"▮".repeat(4 - musicLayerCount(danceCrowd))}
              </span>
            </span>
          </span>
          <button
            onClick={(e) => {
              setDanceRef.current?.(randomDanceId(activeDance));
              e.currentTarget.blur();
            }}
            className="glass-panel rounded-full px-3 py-2 text-xs hover:bg-muted/50 transition-colors"
            title="Next dance"
          >
            🔀
          </button>
        </div>
      )}

      {/* /live broadcast chrome: LIVE badge + shot label + event ticker. */}
      {isLive && (
        <>
          <div className="absolute left-4 top-4 z-40 flex items-center gap-2">
            <span className="glass-panel flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold uppercase tracking-widest">
              <span className="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" aria-hidden />
              Live
            </span>
            {liveShot && (
              <span className="glass-panel rounded-full px-3 py-1.5 text-xs text-muted-foreground" data-testid="live-shot">
                cam · {liveShot}
              </span>
            )}
          </div>
          <div className="absolute right-4 top-4 z-40">
            <span className="glass-panel rounded-full px-3 py-1.5 text-xs tracking-widest text-muted-foreground">
              myvibeverse.com
            </span>
          </div>
          <div className="absolute bottom-0 left-0 right-0 z-40 border-t border-border/40 bg-background/70 px-4 py-2 backdrop-blur">
            <div className="flex items-center gap-3 overflow-hidden whitespace-nowrap text-sm" data-testid="live-ticker">
              <span className="shrink-0 text-[10px] font-bold uppercase tracking-[0.25em] text-primary">
                world feed
              </span>
              {liveLines.length ? (
                [...liveLines].reverse().map((l, i) => (
                  <span key={`${l}-${i}`} className={i === 0 ? "text-foreground" : "text-muted-foreground/60"}>
                    {l}
                    {i < liveLines.length - 1 ? <span className="mx-2 text-muted-foreground/40">·</span> : null}
                  </span>
                ))
              ) : (
                <span className="text-muted-foreground/60">the island is quiet… residents are wandering</span>
              )}
            </div>
          </div>
        </>
      )}

      {/* EchoVoiceAgent moved into PersonChatPanel for per-agent voice chat */}



      {/* Entry overlay — fancy character picker + auto-name. */}
      <AnimatePresence>
        {!entered && !carouselShown && (
          <motion.div
            className="absolute inset-0 z-20"
            // No fade in: the city build holds the main thread for many
            // seconds on a phone, and a fade driven from JavaScript sat at
            // opacity 0 (a black screen) the whole time.
            initial={false}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.5 } }}
          >
            {entryLook && entryLook !== "classic" ? (
              <CityFlyoverEntry
                look={entryLook}
                ready={flyReady}
                characters={CHARACTERS}
                initialCharacter={carouselMode ? carouselPick : charName}
                initialName={playerName}
                onEnter={enter}
              />
            ) : (
              <CityEntryScreen
                characters={CHARACTERS}
                initialCharacter={charName}
                initialName={playerName}
                onEnter={enter}
              />
            )}
            {entryDemo && entryLook && <EntryLookSwitcher look={entryLook} onLook={setEntryLook} />}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
