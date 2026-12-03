/**
 * The Vibe Verse voice cast: which ElevenLabs voice speaks for whom.
 *
 * Data only, read by `scripts/mcp-catalog.mts` so builders connected through
 * the Vibe Verse MCP voice a new scene with the same people everybody else
 * uses. Voice ids are public library ids, not secrets.
 *
 * `status: "proposed"` means Jack has not locked the pick yet (Dec 2026
 * casting round). When he does, change it to "cast" and the id if it moved.
 */
export interface VoiceCasting {
  /** Story Mode cast id (src/city/story/cast.ts) where there is one. */
  cast: string;
  role: string;
  voiceId: string;
  /** Alternates still in the running. */
  alternates?: string[];
  model: string;
  status: "cast" | "proposed";
  notes?: string;
}

const V4 = "eleven_v4";

export const VOICES: VoiceCasting[] = [
  { cast: "vibey", role: "Vibey, the hero robot", voiceId: "5nKWJuFC6bX0w7HcS5KI", alternates: ["55AvudlJMfCwL9pocDVh"], model: V4, status: "proposed", notes: "British robot, warm and curious. Jack's direction: R2-D2 but British." },
  { cast: "inspector", role: "The Grand Inspector, antagonist", voiceId: "erjfZbWOeOlXoejyglLN", alternates: ["qkG6pQFWpZTnYnoQZGFs"], model: V4, status: "proposed", notes: "Wants to leash creativity. Cold, precise, never shouts." },
  { cast: "narrator", role: "Narrator", voiceId: "jhBzyKbsdeM6F66SZCaK", alternates: ["BNgbHR0DNeZixGQVzloa"], model: V4, status: "proposed" },
  { cast: "wizard", role: "The Wizard", voiceId: "LvmvHEBEmMJBJw9UuhwO", model: V4, status: "proposed" },
  { cast: "pip", role: "Pip, Vibey's first friend", voiceId: "XJ2fW4ybq7HouelYYGcL", model: V4, status: "proposed" },
  { cast: "scrap", role: "Scrap", voiceId: "wo6udizrrtpIxWGp2qJk", model: V4, status: "proposed" },
  { cast: "pug", role: "Pug", voiceId: "yZ3w1DL4ZAxIdOscv2t8", model: V4, status: "proposed" },
  { cast: "toadstool", role: "Toadstool", voiceId: "3bMMFnv44fDwVPsFtKwZ", model: V4, status: "proposed" },
  { cast: "frostbeak", role: "General Frostbeak (penguins)", voiceId: "5hwrYfkFdtVsiDRs66iv", model: V4, status: "proposed" },
  { cast: "shimmer", role: "Admiral Shimmer", voiceId: "NXaTw4ifg0LAguvKuIwZ", model: V4, status: "proposed" },
  { cast: "legion", role: "Penguin Inspector (the Legion)", voiceId: "0m71kiyu84bdUcKDzG0L", alternates: ["gJ4a5qWqzRc6NDQT0dIz"], model: V4, status: "proposed" },
  { cast: "cow", role: "Cow", voiceId: "fGIZlgPQ75MMlvQ6WxgY", model: V4, status: "proposed" },
  { cast: "cinder", role: "Captain Cinder", voiceId: "wXZKk4EhEzHawTjXbicB", model: V4, status: "proposed" },
];
