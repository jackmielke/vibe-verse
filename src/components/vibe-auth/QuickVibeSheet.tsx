/**
 * My Vibe, in place. The profile menu's "My Vibe" opens this over whatever
 * page you are on, so switching who you play as is one tap on a face rather
 * than a trip to /profile and its Characters tab (Jack, Dec 7). The full
 * locker is still a button away for the wardrobe, stickers and worlds.
 *
 * Same tiers and locks as the full page (`lockFor`), and the same unlock
 * dialog for a locked tile. A pick goes through `setCharId`, which /city
 * listens for, so the body swaps live there too.
 */
import { Suspense, useMemo, useState } from "react";
import { safeLazy } from "@/lib/safeLazy";
import { useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useActiveCharacter } from "@/hooks/use-active-character";
import { useVibeIdentity } from "@/hooks/use-vibe-identity";
import { useWardrobe } from "@/hooks/use-wardrobe";
import { CHARACTERS, type CharSpec } from "@/lib/characters";
import { characterFace } from "@/lib/characterFaces";
import { accessTier, lockFor } from "@/lib/characterAccess";
import LockTag from "@/components/city/CharacterLockTag";
import type { UnlockTarget } from "@/components/city/CharacterUnlockDialog";

const CharacterUnlockDialog = safeLazy(() => import("@/components/city/CharacterUnlockDialog"));
const VibeAuthDialog = safeLazy(() => import("@/components/vibe-auth/VibeAuthDialog"));

const TIER_ORDER = { open: 0, members: 1, rare: 2 } as const;

export default function QuickVibeSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
}) {
  const id = useVibeIdentity();
  const { owned } = useWardrobe();
  const { character, setCharId } = useActiveCharacter();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [unlocking, setUnlocking] = useState<UnlockTarget | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const signedIn = !id.isGuest || id.loading;

  /* Playable first, then sign-in, then the rares; the roster's own order
     inside each, so the featured faces lead. */
  const roster = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? CHARACTERS.filter((c) => c.label.toLowerCase().includes(q) || c.id.toLowerCase().includes(q))
      : CHARACTERS;
    return list
      .map((c, i) => ({ c, i, lock: lockFor(c.id, signedIn, owned) }))
      .sort((a, b) => {
        const la = a.lock ? 1 : 0;
        const lb = b.lock ? 1 : 0;
        if (la !== lb) return la - lb;
        const ta = TIER_ORDER[accessTier(a.c.id)];
        const tb = TIER_ORDER[accessTier(b.c.id)];
        return ta !== tb ? ta - tb : a.i - b.i;
      });
  }, [query, signedIn, owned]);

  const pick = (c: CharSpec) => {
    const lock = lockFor(c.id, signedIn, owned);
    if (lock) {
      setUnlocking({ id: c.id, name: c.label, description: c.blurb, lock });
      return;
    }
    setCharId(c.id);
  };

  const face = characterFace(character.id);

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="flex max-h-[86dvh] max-w-2xl flex-col gap-0 overflow-hidden border-white/12 bg-[#0e0e18]/95 p-0 text-white backdrop-blur-xl sm:rounded-2xl">
          <div className="flex items-center gap-3 border-b border-white/[0.07] px-5 pb-4 pt-5 pr-12">
            <span
              className="h-14 w-14 shrink-0 overflow-hidden rounded-full bg-white/5 text-3xl leading-none"
              style={{ boxShadow: `0 0 0 2px ${character.accent ?? "#73ffb8"}` }}
              aria-hidden
            >
              {face ? (
                <img src={face} alt="" className="h-full w-full scale-[1.18] object-contain" />
              ) : (
                <span className="grid h-full w-full place-items-center">{character.emoji}</span>
              )}
            </span>
            <div className="min-w-0 flex-1">
              <DialogTitle className="text-base font-semibold">My Vibe</DialogTitle>
              <div className="truncate text-[12.5px] text-white/55">Playing as {character.label}. Tap a face to switch.</div>
            </div>
          </div>

          <div className="px-5 pt-3">
            <label className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2">
              <Search className="h-4 w-4 text-white/40" aria-hidden />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.stopPropagation()}
                placeholder="Find a character"
                className="w-full bg-transparent text-sm text-white placeholder:text-white/35 focus:outline-none"
              />
            </label>
          </div>

          <div className="grid flex-1 grid-cols-4 gap-2 overflow-y-auto px-5 py-3 sm:grid-cols-6">
            {roster.map(({ c, lock }) => {
              const src = characterFace(c.id);
              const on = c.id === character.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => pick(c)}
                  className={`group flex flex-col items-center gap-1 rounded-xl p-1.5 transition ${on ? "bg-white/[0.12]" : "hover:bg-white/[0.07]"}`}
                  title={c.blurb ? `${c.label}: ${c.blurb}` : c.label}
                >
                  <span
                    className="relative aspect-square w-full overflow-hidden rounded-full bg-white/[0.06]"
                    style={{ boxShadow: on ? `0 0 0 2.5px ${c.accent ?? "#73ffb8"}` : "inset 0 0 0 1px rgba(255,255,255,.08)" }}
                  >
                    {src ? (
                      <img
                        src={src}
                        alt=""
                        loading="lazy"
                        className={`h-full w-full scale-[1.18] object-contain transition group-hover:scale-[1.26] ${lock ? "opacity-45 grayscale-[.6]" : ""}`}
                      />
                    ) : (
                      <span className="grid h-full w-full place-items-center text-2xl">{c.emoji}</span>
                    )}
                    {lock && <LockTag lock={lock} className="absolute bottom-0.5 left-1/2 -translate-x-1/2" />}
                  </span>
                  <span className={`w-full truncate text-center text-[11px] ${on ? "font-semibold text-white" : "text-white/65"}`}>{c.label}</span>
                </button>
              );
            })}
            {roster.length === 0 && <p className="col-span-full py-6 text-center text-sm text-white/50">Nobody by that name.</p>}
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-white/[0.07] px-5 py-3">
            <span className="text-[11.5px] text-white/45">{id.user ? "Saved to your account" : "Saved on this device"}</span>
            <button
              type="button"
              onClick={() => {
                onOpenChange(false);
                navigate("/profile");
              }}
              className="rounded-full bg-white/10 px-3.5 py-1.5 text-[12px] font-semibold text-white hover:bg-white/15"
            >
              Wardrobe and more
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {unlocking && (
        <Suspense fallback={null}>
          <CharacterUnlockDialog
            target={unlocking}
            onClose={() => setUnlocking(null)}
            onSignIn={() => {
              setUnlocking(null);
              setAuthOpen(true);
            }}
            onUnlocked={(cid) => {
              setUnlocking(null);
              setCharId(cid);
            }}
          />
        </Suspense>
      )}
      {authOpen && (
        <Suspense fallback={null}>
          <VibeAuthDialog open={authOpen} onOpenChange={setAuthOpen} />
        </Suspense>
      )}
    </>
  );
}
