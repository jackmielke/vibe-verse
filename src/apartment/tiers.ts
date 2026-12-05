/**
 * The three homes for sale in Vibe Heights, the apartment tower in /city.
 *
 * One engine draws all three; what changes is the size of the room
 * (`TIER_ROOMS` in state.ts), how far down the city is outside the glass,
 * and what is moved in on the first day. The Loft is the same home as
 * `/apartment`: same save, same cloud row, same invite link. The Studio and
 * the Penthouse each keep their own (`store.ts`).
 *
 * Prices are the server's (`home` in `COSMETICS`, supabase/functions/
 * vibe-economy); these are the labels on the board in the lobby, and
 * `src/test/heights.test.ts` checks the two agree.
 */
import { sanitize, starter, sizeRoomFor, type Apartment, type TierId } from "./state";

export interface Tier {
  id: TierId;
  name: string;
  emoji: string;
  /** The floor it is on, for the elevator panel and the door plate. */
  floor: number;
  /** Metres above the street: how far down the city is outside the window. */
  altitude: number;
  price: number;
  /** One line for the board. */
  blurb: string;
  /** Square metres, for the board. */
  area: number;
  accent: string;
  /* ---- the listing ---- */
  /** The door plate: "12C", "30A", "PH". */
  unit: string;
  beds: number;
  baths: number;
  /** Ceiling height, metres. */
  ceiling: number;
  headline: string;
  about: string;
  features: Array<[string, string]>;
}

/** Listing photos (real captures of the show homes: scripts/city-heights.mjs listing). */
export const LISTING_PHOTOS: Array<{ key: string; caption: string }> = [
  { key: "1-living", caption: "Living area" },
  { key: "2-view", caption: "The view" },
  { key: "3-corner", caption: "From the other corner" },
  { key: "4-night", caption: "Looking out over Vibe City" },
  { key: "building", caption: "Vibe Heights from the street" },
  { key: "5-plan", caption: "Floor plan" },
];
export const listingPhoto = (tier: TierId, key: string) =>
  key === "building" ? "/heights/listing/building.jpg" : `/heights/listing/${tier}-${key}.jpg`;

export const TIERS: Tier[] = [
  {
    id: "studio",
    name: "Studio",
    emoji: "🛏️",
    floor: 12,
    altitude: 46,
    price: 150,
    blurb: "A cosy first place on the 12th floor. Bed, sofa and a kitchenette, with the street lights right outside.",
    area: 57,
    accent: "#7cc6ff",
    unit: "12C",
    beds: 1,
    baths: 1,
    ceiling: 3.1,
    headline: "Bright starter studio with city light views",
    about: "Your first place in the city, and it is a good one. An open studio on the 12th floor of Vibe Heights with a full wall of glass, a kitchenette, a queen bed and room for a sofa and a big screen. Low enough to hear the street, high enough to see over it. Comes furnished, cat included.",
    features: [["🪟", "Floor to ceiling windows"], ["🍳", "Kitchenette"], ["🛏️", "Furnished, queen bed"], ["🐈", "Pet friendly"], ["🛗", "Elevator, 24 h concierge"], ["🌇", "Sky Deck access"]],
  },
  {
    id: "loft",
    name: "Loft",
    emoji: "🏙️",
    floor: 30,
    altitude: 92,
    price: 400,
    blurb: "Your Vibe Lofts home, now with a front door in the city. Same loft and same decor as /apartment, 30 floors up.",
    area: 108,
    accent: "#ffcf6e",
    unit: "30A",
    beds: 1,
    baths: 1,
    ceiling: 3.6,
    headline: "Classic Vibe Lofts corner home, 30 floors up",
    about: "The original Vibe Lofts home, now with a real front door in the city. Steel framed glass, beams overhead, a kitchen, a bedroom corner and plenty of floor to make it yours. It is the same home as /apartment, so whatever you build here is waiting there too, and friends can visit by link.",
    features: [["🏙️", "Skyline views"], ["🪵", "Exposed beams"], ["🍳", "Full kitchen"], ["🔗", "Same home as /apartment"], ["👋", "Invite friends by link"], ["🌇", "Sky Deck access"]],
  },
  {
    id: "penthouse",
    name: "Penthouse",
    emoji: "👑",
    floor: 40,
    altitude: 150,
    price: 1200,
    blurb: "The whole top floor. Twice the loft, a 4.4 m ceiling, a grand piano and the skyline below your feet.",
    area: 192,
    accent: "#e9b8ff",
    unit: "PH",
    beds: 2,
    baths: 2,
    ceiling: 4.4,
    headline: "The whole top floor. Grand piano, fireplace, skyline.",
    about: "The crown of Vibe Heights. The entire 40th floor, just under the Sky Deck, with 4.4 m ceilings, glass on the city side, a fireplace lounge, a grand piano by the window, a dining table for four, a bedroom suite and an arcade cabinet for good measure. The best address in Vibe City.",
    features: [["👑", "Entire top floor"], ["🎹", "Grand piano"], ["🔥", "Fireplace lounge"], ["🍽️", "Dining for four"], ["🕹️", "Arcade cabinet"], ["🐠", "Aquarium"], ["🛗", "Private elevator stop"], ["🌇", "Sky Deck upstairs"]],
  },
];

export const tierById = (id: string): Tier | undefined => TIERS.find((t) => t.id === id);

/** The first-day furniture for a tier. The Loft's is `starter()` in state.ts. */
export function tierStarter(id: TierId, name: string): Apartment {
  sizeRoomFor(id);
  if (id === "studio") {
    return sanitize({
      name, t: "studio", wall: 1, floor: 3, view: "night",
      items: [
        { k: "bed", x: 2.9, z: -2.25, r: 0, c: 2 },
        { k: "side_table", x: 1.75, z: -3.05, c: 0 },
        { k: "table_lamp", x: 1.75, z: -3.05, y: 0.55, c: 0, o: 1 },
        { k: "rug_round", x: -1.6, z: 0.2, c: 1 },
        { k: "sofa", x: -1.6, z: 1.3, r: 4, c: 2 },
        { k: "coffee_table", x: -1.6, z: 0.15, c: 1 },
        { k: "tv_stand", x: -1.6, z: -1.2, r: 0, c: 0 },
        { k: "kitchen", x: -2.9, z: -3.0, r: 0, c: 0 },
        { k: "fridge", x: -3.75, z: -1.6, r: 2, c: 0 },
        { k: "monstera", x: 0.4, z: 2.6, c: 0 },
        { k: "string_lights", x: -1.6, z: 3.4, y: 2.6, c: 0, o: 1 },
        { k: "poster", x: 4.1, z: 0.6, y: 1.7, c: 2 },
        { k: "cat", x: -0.2, z: 0.4, r: 5, c: 1 },
        { k: "lava_lamp", x: -1.3, z: 0.15, y: 0.42, c: 0, o: 1 },
      ],
    });
  }
  if (id === "penthouse") {
    return sanitize({
      name, t: "penthouse", wall: 0, floor: 2, view: "sunset",
      items: [
        // The lounge, facing the glass.
        { k: "rug_rect", x: -3.0, z: -0.4, c: 1 },
        { k: "sofa", x: -3.0, z: 0.9, r: 4, c: 3 },
        { k: "armchair", x: -5.0, z: -0.5, r: 2, c: 3 },
        { k: "armchair", x: -1.0, z: -0.5, r: 6, c: 3 },
        { k: "coffee_table", x: -3.0, z: -0.5, c: 2 },
        { k: "flowers", x: -3.3, z: -0.5, y: 0.42, c: 2 },
        { k: "fireplace", x: -7.7, z: -0.5, r: 2, c: 0, o: 1 },
        { k: "painting", x: -7.95, z: -3.4, y: 1.9, c: 1 },
        { k: "floor_lamp", x: -5.0, z: 0.9, c: 0, o: 1 },
        // The grand piano by the window.
        { k: "piano", x: 2.0, z: -5.4, r: 0, c: 0 },
        { k: "stool", x: 2.0, z: -4.6, c: 0 },
        { k: "fiddle", x: -0.2, z: -5.5, c: 1 },
        // Dining.
        { k: "dining_table", x: 3.6, z: 0.4, r: 0, c: 2 },
        { k: "chair", x: 2.95, z: 1.15, r: 4, c: 2 },
        { k: "chair", x: 4.25, z: 1.15, r: 4, c: 2 },
        { k: "chair", x: 2.95, z: -0.35, r: 0, c: 2 },
        { k: "chair", x: 4.25, z: -0.35, r: 0, c: 2 },
        { k: "kitchen", x: 3.6, z: 5.6, r: 4, c: 1 },
        { k: "fridge", x: 1.7, z: 5.6, r: 4, c: 1 },
        // The bedroom corner.
        { k: "bed", x: 6.6, z: -4.85, r: 0, c: 3 },
        { k: "side_table", x: 5.45, z: -5.6, c: 2 },
        { k: "table_lamp", x: 5.45, z: -5.6, y: 0.55, c: 0, o: 1 },
        { k: "wardrobe", x: 7.65, z: -1.6, r: 6, c: 2 },
        { k: "dresser", x: 7.7, z: 1.0, r: 6, c: 2 },
        { k: "mirror", x: 7.95, z: 2.6, y: 1.5, c: 0 },
        // Fun.
        { k: "fish_tank", x: -7.7, z: 3.6, r: 2, c: 2 },
        { k: "arcade", x: -4.8, z: 5.55, r: 4, c: 0 },
        { k: "record_player", x: 3.3, z: 5.6, y: 0.92, c: 0 },
        { k: "disco", x: -3.0, z: 2.6, c: 0 },
        { k: "monstera", x: -7.4, z: -5.4, c: 1 },
        { k: "neon", x: -1.5, z: 6.0, y: 2.6, c: 2, o: 1 },
        { k: "clock", x: 7.95, z: -3.6, y: 2.6, c: 1 },
        { k: "cat", x: -2.2, z: -1.6, r: 2, c: 2 },
        { k: "trophy", x: 7.7, z: 1.0, y: 0.85, c: 0 },
      ],
    });
  }
  sizeRoomFor("loft");
  return starter(name);
}
