/**
 * Everything you can put in your apartment. Data only, no three.js.
 *
 * `KIND_ORDER` is part of the share-link format: an item travels as its index
 * in that list, so **append to it, never reorder or remove**. A kind taken
 * out of the shop stays in the list (hide it with `hidden: true`) or every
 * link that mentions anything after it decodes as the wrong furniture.
 */

export type Mount = "floor" | "wall" | "surface" | "ceiling";
export type Category = "seating" | "tables" | "bedroom" | "lights" | "plants" | "fun" | "wall";

export type Interaction =
  | "light"   // on/off, glows and lights the room
  | "tv"      // a screen that plays when on
  | "music"   // a record player: music for everybody in the room
  | "party"   // the disco ball: lights sweep, music plays
  | "fire"    // the fireplace
  | "game"    // the arcade cabinet's attract screen
  | "pet"     // the cat: hearts
  | "sleep"   // the bed: zzz
  | "piano";  // a few notes

export interface Kind {
  id: string;
  name: string;
  emoji: string;
  cat: Category;
  mount: Mount;
  /** Footprint in metres, before rotation (x by z). Wall items: width by depth off the wall. */
  w: number;
  d: number;
  /** How tall it stands. */
  h: number;
  /** A flat top other things can sit on, and how high it is. */
  top?: number;
  /** Walk into it and you stop. Rugs and wall things are not solid. */
  solid: boolean;
  /** Colours to pick from; index 0 is the default. Posters and signs use these as their designs. */
  colors: string[];
  /** Names for the colour swatches when they are designs rather than paint. */
  variants?: string[];
  act?: Interaction;
  /** How high a wall item hangs by default (centre). */
  hang?: number;
  hidden?: boolean;
}

const WOOD = ["#a0703f", "#6b4426", "#d8b88a", "#2f2a28", "#f2efe8"];
const FABRIC = ["#e07a5f", "#3d5a80", "#81b29a", "#f2cc8f", "#6d597a", "#2b2d42", "#f4f1de"];

export const KINDS: Kind[] = [
  // Seating
  { id: "sofa", name: "Sofa", emoji: "🛋️", cat: "seating", mount: "floor", w: 2.2, d: 0.95, h: 0.85, solid: true, colors: FABRIC },
  { id: "armchair", name: "Armchair", emoji: "💺", cat: "seating", mount: "floor", w: 0.95, d: 0.9, h: 0.85, solid: true, colors: FABRIC },
  { id: "beanbag", name: "Beanbag", emoji: "🫘", cat: "seating", mount: "floor", w: 0.9, d: 0.9, h: 0.6, solid: true, colors: ["#ff6b6b", "#ffd93d", "#6bcB77", "#4d96ff", "#c77dff", "#222831"] },
  { id: "chair", name: "Chair", emoji: "🪑", cat: "seating", mount: "floor", w: 0.5, d: 0.5, h: 0.9, solid: true, colors: WOOD },
  { id: "gaming_chair", name: "Gaming chair", emoji: "🎮", cat: "seating", mount: "floor", w: 0.7, d: 0.7, h: 1.3, solid: true, colors: ["#e63946", "#00b4d8", "#80ed99", "#f72585", "#222222"] },
  { id: "stool", name: "Bar stool", emoji: "🍸", cat: "seating", mount: "floor", w: 0.42, d: 0.42, h: 0.75, solid: true, colors: ["#222222", "#c0c0c0", "#d4a373", "#e76f51"] },

  // Tables and storage
  { id: "coffee_table", name: "Coffee table", emoji: "☕", cat: "tables", mount: "floor", w: 1.2, d: 0.6, h: 0.42, top: 0.42, solid: true, colors: WOOD },
  { id: "dining_table", name: "Dining table", emoji: "🍽️", cat: "tables", mount: "floor", w: 1.8, d: 0.9, h: 0.76, top: 0.76, solid: true, colors: WOOD },
  { id: "desk", name: "Desk", emoji: "🖥️", cat: "tables", mount: "floor", w: 1.4, d: 0.7, h: 0.75, top: 0.75, solid: true, colors: WOOD },
  { id: "side_table", name: "Side table", emoji: "🔲", cat: "tables", mount: "floor", w: 0.5, d: 0.5, h: 0.55, top: 0.55, solid: true, colors: WOOD },
  { id: "bookshelf", name: "Bookshelf", emoji: "📚", cat: "tables", mount: "floor", w: 1.0, d: 0.35, h: 1.9, top: 1.9, solid: true, colors: WOOD },
  { id: "dresser", name: "Dresser", emoji: "🗄️", cat: "tables", mount: "floor", w: 1.2, d: 0.5, h: 0.85, top: 0.85, solid: true, colors: WOOD },
  { id: "tv_stand", name: "TV", emoji: "📺", cat: "fun", mount: "floor", w: 1.6, d: 0.45, h: 1.35, solid: true, colors: WOOD, act: "tv" },
  { id: "kitchen", name: "Kitchen counter", emoji: "🍳", cat: "tables", mount: "floor", w: 2.4, d: 0.65, h: 0.92, top: 0.92, solid: true, colors: ["#f1faee", "#264653", "#2a9d8f", "#e9c46a", "#1d1d1d"] },
  { id: "fridge", name: "Fridge", emoji: "🧊", cat: "tables", mount: "floor", w: 0.75, d: 0.7, h: 1.85, solid: true, colors: ["#f1faee", "#9ad1d4", "#ff9f9f", "#c0c0c0", "#1d1d1d"] },

  // Bedroom
  { id: "bed", name: "Bed", emoji: "🛏️", cat: "bedroom", mount: "floor", w: 1.6, d: 2.1, h: 1.0, solid: true, colors: ["#8ecae6", "#ffb4a2", "#b5e48c", "#cdb4db", "#f8f9fa", "#2b2d42"], act: "sleep" },
  { id: "rug_rect", name: "Rug", emoji: "🟫", cat: "bedroom", mount: "floor", w: 2.6, d: 1.8, h: 0.02, solid: false, colors: ["#d4a373", "#264653", "#e76f51", "#b8c0ff", "#f4f1de", "#3a3a3a"] },
  { id: "rug_round", name: "Round rug", emoji: "⭕", cat: "bedroom", mount: "floor", w: 2.0, d: 2.0, h: 0.02, solid: false, colors: ["#ffcad4", "#a8dadc", "#ffd166", "#cdb4db", "#2b2d42"] },
  { id: "wardrobe", name: "Wardrobe", emoji: "🚪", cat: "bedroom", mount: "floor", w: 1.2, d: 0.6, h: 2.1, solid: true, colors: WOOD },

  // Lights
  { id: "floor_lamp", name: "Floor lamp", emoji: "🛋", cat: "lights", mount: "floor", w: 0.45, d: 0.45, h: 1.7, solid: true, colors: ["#fff1d6", "#ffd6e0", "#d6f0ff", "#e2ffd6"], act: "light" },
  { id: "table_lamp", name: "Table lamp", emoji: "💡", cat: "lights", mount: "surface", w: 0.3, d: 0.3, h: 0.5, solid: false, colors: ["#fff1d6", "#ffd6e0", "#d6f0ff", "#e2ffd6"], act: "light" },
  { id: "lava_lamp", name: "Lava lamp", emoji: "🌋", cat: "lights", mount: "surface", w: 0.18, d: 0.18, h: 0.45, solid: false, colors: ["#ff4d6d", "#7b2cbf", "#06d6a0", "#ffd60a"], act: "light" },
  { id: "neon", name: "Neon sign", emoji: "🌈", cat: "lights", mount: "wall", w: 1.3, d: 0.06, h: 0.6, hang: 2.2, solid: false, colors: ["#ff4fd8", "#38f9ff", "#ffe066", "#7dff6b", "#ff6b4f"], variants: ["VIBE", "♥", "☾ ✦", "GG", "HOME"], act: "light" },
  { id: "string_lights", name: "String lights", emoji: "✨", cat: "lights", mount: "wall", w: 2.4, d: 0.05, h: 0.4, hang: 2.9, solid: false, colors: ["#ffe6a7", "#ff8fab", "#9bf6ff", "#caffbf"], act: "light" },
  { id: "disco", name: "Disco ball", emoji: "🪩", cat: "lights", mount: "ceiling", w: 0.5, d: 0.5, h: 0.5, solid: false, colors: ["#e0e0e0"], act: "party" },

  // Plants
  { id: "monstera", name: "Monstera", emoji: "🪴", cat: "plants", mount: "floor", w: 0.8, d: 0.8, h: 1.2, solid: true, colors: ["#e9e2d0", "#c9643b", "#2b2d42", "#ffffff"] },
  { id: "fiddle", name: "Tall plant", emoji: "🌳", cat: "plants", mount: "floor", w: 0.6, d: 0.6, h: 1.9, solid: true, colors: ["#e9e2d0", "#c9643b", "#2b2d42", "#ffffff"] },
  { id: "cactus", name: "Cactus", emoji: "🌵", cat: "plants", mount: "surface", w: 0.2, d: 0.2, h: 0.35, solid: false, colors: ["#c9643b", "#e9e2d0", "#7fb7be"] },
  { id: "flowers", name: "Flowers", emoji: "💐", cat: "plants", mount: "surface", w: 0.22, d: 0.22, h: 0.45, solid: false, colors: ["#ff5d8f", "#ffd23f", "#9d4edd", "#ff7f11", "#f8f9fa"] },

  // Fun
  { id: "record_player", name: "Record player", emoji: "🎶", cat: "fun", mount: "surface", w: 0.45, d: 0.38, h: 0.16, solid: false, colors: ["#6b4426", "#2f2a28", "#e63946", "#f1faee"], act: "music" },
  { id: "arcade", name: "Arcade machine", emoji: "🕹️", cat: "fun", mount: "floor", w: 0.7, d: 0.75, h: 1.75, solid: true, colors: ["#7b2cbf", "#e63946", "#118ab2", "#1d1d1d"], act: "game" },
  { id: "fish_tank", name: "Fish tank", emoji: "🐠", cat: "fun", mount: "floor", w: 1.1, d: 0.45, h: 1.25, solid: true, colors: WOOD },
  { id: "fireplace", name: "Fireplace", emoji: "🔥", cat: "fun", mount: "floor", w: 1.5, d: 0.5, h: 1.15, top: 1.15, solid: true, colors: ["#e9e2d0", "#7d6b5d", "#3a3a3a", "#b5651d"], act: "fire" },
  { id: "piano", name: "Piano", emoji: "🎹", cat: "fun", mount: "floor", w: 1.5, d: 0.6, h: 1.25, top: 1.25, solid: true, colors: ["#151515", "#f1f1f1", "#6b4426"], act: "piano" },
  { id: "cat", name: "Cat", emoji: "🐈", cat: "fun", mount: "floor", w: 0.6, d: 0.6, h: 0.35, solid: false, colors: ["#f4a261", "#2b2b2b", "#f1f1f1", "#8d99ae"], variants: ["Ginger", "Midnight", "Snow", "Smoky"], act: "pet" },
  { id: "trophy", name: "Trophy", emoji: "🏆", cat: "fun", mount: "surface", w: 0.2, d: 0.2, h: 0.35, solid: false, colors: ["#ffd166", "#c0c0c0", "#cd7f32"] },
  { id: "guitar", name: "Guitar", emoji: "🎸", cat: "fun", mount: "floor", w: 0.45, d: 0.4, h: 1.05, solid: false, colors: ["#d62828", "#f77f00", "#1d1d1d", "#4cc9f0"] },

  // Wall
  { id: "poster", name: "Poster", emoji: "🖼️", cat: "wall", mount: "wall", w: 0.8, d: 0.04, h: 1.1, hang: 1.75, solid: false, colors: ["#ff6b6b", "#4d96ff", "#ffd93d", "#6bcb77", "#c77dff"], variants: ["Sunset", "Vibe Island", "Rocket", "Mountains", "Kart GP"] },
  { id: "painting", name: "Painting", emoji: "🎨", cat: "wall", mount: "wall", w: 1.4, d: 0.05, h: 0.95, hang: 1.75, solid: false, colors: ["#264653", "#e76f51", "#2a9d8f", "#f4a261"], variants: ["Waves", "Blocks", "Hills", "Sun"] },
  { id: "clock", name: "Clock", emoji: "🕰️", cat: "wall", mount: "wall", w: 0.5, d: 0.05, h: 0.5, hang: 2.3, solid: false, colors: ["#f1faee", "#1d1d1d", "#e9c46a"] },
  { id: "shelf", name: "Wall shelf", emoji: "🪵", cat: "wall", mount: "wall", w: 1.2, d: 0.25, h: 0.5, hang: 1.6, top: 0, solid: false, colors: WOOD },
  { id: "mirror", name: "Mirror", emoji: "🪞", cat: "wall", mount: "wall", w: 0.7, d: 0.04, h: 1.4, hang: 1.5, solid: false, colors: ["#d4af37", "#1d1d1d", "#f1faee"] },
];

/** The share-link order. APPEND ONLY. See the header. */
export const KIND_ORDER: string[] = [
  "sofa", "armchair", "beanbag", "chair", "gaming_chair", "stool",
  "coffee_table", "dining_table", "desk", "side_table", "bookshelf", "dresser", "tv_stand", "kitchen", "fridge",
  "bed", "rug_rect", "rug_round", "wardrobe",
  "floor_lamp", "table_lamp", "lava_lamp", "neon", "string_lights", "disco",
  "monstera", "fiddle", "cactus", "flowers",
  "record_player", "arcade", "fish_tank", "fireplace", "piano", "cat", "trophy", "guitar",
  "poster", "painting", "clock", "shelf", "mirror",
];

const BY_ID = new Map(KINDS.map((k) => [k.id, k]));
export function kindOf(id: string): Kind | undefined {
  return BY_ID.get(id);
}

export const CATEGORIES: Array<{ id: Category; name: string; emoji: string }> = [
  { id: "seating", name: "Seating", emoji: "🛋️" },
  { id: "tables", name: "Tables", emoji: "🍽️" },
  { id: "bedroom", name: "Bedroom", emoji: "🛏️" },
  { id: "lights", name: "Lights", emoji: "💡" },
  { id: "plants", name: "Plants", emoji: "🪴" },
  { id: "fun", name: "Fun", emoji: "🕹️" },
  { id: "wall", name: "Walls", emoji: "🖼️" },
];

/* ------------------------------------------------------------------ */
/* The room itself                                                    */
/* ------------------------------------------------------------------ */

export const WALL_PAINTS: Array<{ name: string; color: string }> = [
  { name: "Cream", color: "#efe6d6" },
  { name: "Sage", color: "#b7c4a6" },
  { name: "Terracotta", color: "#d08c6c" },
  { name: "Dusty blue", color: "#9fb4c7" },
  { name: "Lavender", color: "#c3b3d9" },
  { name: "Blush", color: "#e8b4b0" },
  { name: "Charcoal", color: "#3d4047" },
  { name: "Brick", color: "#a65a44" },
];

export const FLOORS: Array<{ name: string; kind: "planks" | "concrete" | "checker" | "terrazzo" | "carpet"; a: string; b: string }> = [
  { name: "Oak", kind: "planks", a: "#c4955f", b: "#a97a47" },
  { name: "Walnut", kind: "planks", a: "#6e4a2f", b: "#59391f" },
  { name: "Concrete", kind: "concrete", a: "#a5a5a2", b: "#8f8f8b" },
  { name: "Checker", kind: "checker", a: "#f1ede4", b: "#2d2d2d" },
  { name: "Terrazzo", kind: "terrazzo", a: "#ebe4d8", b: "#c97b63" },
  { name: "Carpet", kind: "carpet", a: "#3f7f86", b: "#376f75" },
];

export type View = "day" | "sunset" | "night" | "snow";
export const VIEWS: Array<{ id: View; name: string; emoji: string }> = [
  { id: "day", name: "Day", emoji: "☀️" },
  { id: "sunset", name: "Sunset", emoji: "🌅" },
  { id: "night", name: "Night", emoji: "🌙" },
  { id: "snow", name: "Snow", emoji: "❄️" },
];
