/**
 * /apartment: your own loft in Vibe Lofts, 30 floors over Vibe City.
 *
 * Three ways in:
 *  - `/apartment`: your place. Furnished the first time, so you move in to a
 *    home and not an empty box, then yours to change.
 *  - `/apartment?visit=<id>#s=<snapshot>`: a friend's place, from their
 *    invite link. The fragment carries the whole decor, so it opens instantly
 *    even when they are out; when they are home, their copy takes over live.
 *  - `?net=local`: the BroadcastChannel transport, for two tabs of one browser.
 *
 * The engine is `src/apartment/engine.ts`; the rules are `src/apartment/state.ts`.
 */
import { useEffect, useState } from "react";
import { useVibeIdentity } from "@/hooks/use-vibe-identity";
import { useActiveCharacter } from "@/hooks/use-active-character";
import { Loft, firstName, type Boot } from "@/apartment/LoftScreen";
import { decodeShare, isAptId, sanitize, sizeRoomFor } from "@/apartment/state";
import { isFreshDevice, loadAccountLoft, loadCloudQuick, loadMine, myAptId, saveMine } from "@/apartment/store";

async function boot(defaultName: string): Promise<Boot> {
  const mine = myAptId();
  const q = new URLSearchParams(window.location.search);
  const visit = q.get("visit");
  // `?asguest` opens your own place the way a visitor sees it (and lets two tabs of one browser play owner and guest).
  if (!visit || !isAptId(visit) || (visit === mine && !q.has("asguest"))) {
    // A signed-in player on a new device moves into the loft their account saved elsewhere.
    const carried = isFreshDevice() ? await loadAccountLoft() : null;
    if (carried) saveMine(carried);
    return { apt: carried ?? loadMine(defaultName), aptId: mine, owner: true, stale: false, waiting: false };
  }
  // A Vibe Heights Studio or Penthouse: size the room before anything is decoded into it.
  const t = q.get("tier");
  sizeRoomFor(t === "studio" || t === "penthouse" ? t : "loft");
  const hash = new URLSearchParams(window.location.hash.slice(1));
  const code = hash.get("s");
  const fromLink = code ? await decodeShare(code) : null;
  const fromCloud = await loadCloudQuick(visit);
  const apt = fromCloud?.apt ?? fromLink;
  if (apt) return { apt, aptId: visit, owner: false, stale: !fromCloud, waiting: false };
  return { apt: sanitize({ name: "A friend's loft", view: "night", t: t === "studio" || t === "penthouse" ? t : undefined }), aptId: visit, owner: false, stale: false, waiting: true };
}

export default function ApartmentPage() {
  // No passport stamp: the passport panel is full (see the registry), and a stamp without a row fails the registry test.
  const identity = useVibeIdentity();
  const { charId } = useActiveCharacter();
  const myName = (identity.displayName || "Guest").slice(0, 16);
  const [bootState, setBoot] = useState<Boot | null>(null);

  useEffect(() => {
    let live = true;
    const fn = firstName(identity.displayName || "");
    void boot(fn ? `${fn}'s Loft` : "My Loft").then((b) => { if (live) setBoot(b); });
    return () => { live = false; };
    // Boot once; a name that resolves later is handled by setName.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!bootState) return <div className="fixed inset-0 bg-[#1b1420]" />;
  return <Loft boot={bootState} myName={myName} charId={charId} />;
}

