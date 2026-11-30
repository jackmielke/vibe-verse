/**
 * Who speaks in Story Mode, and how their name looks on a line.
 *
 * The lore behind every one of them is in the lore bible (project doc
 * "Vibe City: The Lore Bible"). Locals who already walk the streets (Juno,
 * Lou, Benny, Old Gus, Rosa) are the city's own folk: the story finds them
 * where their routine has taken them and talks through them.
 */
export type CastId =
  | "vibey"
  | "you"
  | "chief"
  | "mort"
  | "linda"
  | "hank"
  | "ray"
  | "frostbeak"
  | "shimmer"
  | "cinder"
  | "juno"
  | "lou"
  | "benny"
  | "gus"
  | "rosa"
  | "pip"
  | "scrap"
  | "ovoid"
  | "toadstool"
  | "cow"
  | "pug"
  | "wizard"
  | "bones"
  | "dusty"
  | "legion"
  | "inspector"
  | "narrator";

export interface CastMember {
  name: string;
  emoji: string;
  /** Name colour on a line. */
  color: string;
}

export const CAST: Record<CastId, CastMember> = {
  vibey: { name: "Vibey", emoji: "🤖", color: "#2dd4a8" },
  you: { name: "You", emoji: "🙂", color: "#ffffff" },
  chief: { name: "Chief Brightwater", emoji: "🚓", color: "#7aa7ff" },
  mort: { name: "Mad Mort", emoji: "🧢", color: "#ff9a3c" },
  linda: { name: "Lunatic Linda", emoji: "💜", color: "#ff6fd0" },
  hank: { name: "Hubcap Hank", emoji: "🛞", color: "#ff7a1a" },
  ray: { name: "Rusty Ray", emoji: "🕶️", color: "#ff7a1a" },
  frostbeak: { name: "General Frostbeak", emoji: "🧊", color: "#3fa4ff" },
  shimmer: { name: "Admiral Shimmer", emoji: "🌌", color: "#b36bff" },
  cinder: { name: "Captain Cinder", emoji: "🔥", color: "#ff7a2e" },
  juno: { name: "Juno", emoji: "🔭", color: "#9fd3ff" },
  lou: { name: "Lou", emoji: "🐦", color: "#d9c79a" },
  benny: { name: "Benny", emoji: "📰", color: "#e8e8e8" },
  gus: { name: "Old Gus", emoji: "⚓", color: "#8fc1d4" },
  rosa: { name: "Rosa", emoji: "🌭", color: "#ffb37a" },
  pip: { name: "Pip", emoji: "🟠", color: "#ffa64d" },
  scrap: { name: "Scrap", emoji: "🔭", color: "#c9b48a" },
  ovoid: { name: "Ovoid", emoji: "🥚", color: "#e9e4ff" },
  toadstool: { name: "Toadstool", emoji: "🍄", color: "#ff6b6b" },
  cow: { name: "Cow", emoji: "🐄", color: "#f2f2f2" },
  pug: { name: "Pug", emoji: "🐶", color: "#ffd9b3" },
  wizard: { name: "The Wizard", emoji: "🧙", color: "#a78bfa" },
  bones: { name: "Bones", emoji: "🦴", color: "#eaeaf0" },
  dusty: { name: "Dusty", emoji: "🤠", color: "#ff9f7a" },
  legion: { name: "Penguin Inspector", emoji: "🐧", color: "#9ec9ff" },
  inspector: { name: "The Grand Inspector", emoji: "📋", color: "#c7ced9" },
  narrator: { name: "", emoji: "", color: "#ffd23f" },
};
