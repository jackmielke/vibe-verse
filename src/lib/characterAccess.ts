/**
 * Who you can play as, and what it takes to play as the rest.
 *
 * Three tiers, the same everywhere a character is picked (the /city "Pick your
 * vibe" picker and the Characters tab of My Vibe agree because both read this):
 *
 *   1. **Open** — about a quarter of the roster, playable by anybody, signed in
 *      or not. `OPEN_CHARACTER_IDS` is the whole list. The default is in it.
 *   2. **Members** — the rest of the free roster. Signing in unlocks all of it.
 *   3. **Rare** — the Arcade Originals in `characterShop.ts`: bought with Vibey
 *      Coins, owned on the server (the wardrobe), so ownership already follows
 *      you between devices and no table of its own is needed.
 *
 * The members gate is a nudge, not a lock: it is enforced in the picker, not on
 * the server, because a free character costs nothing to give away. The rare gate
 * is the server's (`vibe-economy` refuses to equip a priced character you do not
 * own), which is why rares are the shop and not a list kept here.
 */
import { useCallback, useMemo } from "react";
import { useVibeIdentity } from "@/hooks/use-vibe-identity";
import { useWardrobe } from "@/hooks/use-wardrobe";
import { CHARACTERS, DEFAULT_CHARACTER_ID } from "@/lib/characters";
import { shopCharacter, TIER_STYLE, type CharacterTier } from "@/lib/characterShop";
import { itemKey } from "@/lib/wardrobe";

/** Playable without an account. Keep it near a quarter of `CHARACTERS`, keep
 *  the default in it, and give guests a fair spread rather than the dull ones:
 *  the point is that they like who they are and want more. */
export const OPEN_CHARACTER_IDS: readonly string[] = [
  DEFAULT_CHARACTER_ID,
  // Built in code
  "bloop", "nimbus", "peppermint", "wisp", "honey", "rook",
  "cosmo", "fuzz", "hoot", "dotty", "pogo", "tabby",
  // Quaternius
  "Pirate_Anne", "Wizard", "Ninja_Female", "Knight_Golden_Male", "BlueSoldier_Female",
  "Cowboy_Female", "Chef_Male", "Kimono_Female", "Pug", "Cow",
  "Casual_Female", "Casual_Male", "Casual2_Female", "Casual2_Male",
  "Soldier_Female", "Soldier_Male", "Worker_Female", "Worker_Male",
  "Suit_Female", "Suit_Male", "Viking_Female", "Pirate_Male", "Elf",
];

const OPEN = new Set(OPEN_CHARACTER_IDS);

export type AccessTier = "open" | "members" | "rare";

export function accessTier(id: string): AccessTier {
  if (shopCharacter(id)) return "rare";
  return OPEN.has(id) ? "open" : "members";
}

export type CharacterLock =
  | { kind: "signin" }
  | { kind: "rare"; price: number; tier: CharacterTier; color: string; label: string };

/** Why `id` is locked for this visitor, or null if they can play as it. */
export function lockFor(id: string, signedIn: boolean, owned: readonly string[]): CharacterLock | null {
  const shop = shopCharacter(id);
  if (shop) {
    if (owned.includes(itemKey("character", id))) return null;
    const t = TIER_STYLE[shop.tier];
    return { kind: "rare", price: shop.price, tier: shop.tier, color: t.color, label: t.label };
  }
  if (OPEN.has(id) || signedIn) return null;
  return { kind: "signin" };
}

/** Where to send somebody to unlock a rare. */
export const shopLink = (id: string) => `/arcade/characters?c=${encodeURIComponent(id)}`;

export interface CharacterAccess {
  signedIn: boolean;
  lockOf: (id: string) => CharacterLock | null;
  canPlay: (id: string) => boolean;
  /** Counts for the "N to play, sign in for N more" line. */
  counts: { playable: number; signin: number; rare: number };
}

export function useCharacterAccess(): CharacterAccess {
  const { isGuest, loading } = useVibeIdentity();
  const { owned } = useWardrobe();
  // While the session is still being read, do not flash locks over a signed-in
  // player's roster; a guest sees the members tier lock a beat later instead.
  const signedIn = !isGuest || loading;
  const lockOf = useCallback((id: string) => lockFor(id, signedIn, owned), [signedIn, owned]);
  const canPlay = useCallback((id: string) => lockOf(id) === null, [lockOf]);
  const counts = useMemo(() => {
    let playable = 0;
    let signin = 0;
    let rare = 0;
    for (const c of CHARACTERS) {
      const l = lockOf(c.id);
      if (!l) playable++;
      else if (l.kind === "signin") signin++;
      else rare++;
    }
    return { playable, signin, rare };
  }, [lockOf]);
  return { signedIn, lockOf, canPlay, counts };
}
