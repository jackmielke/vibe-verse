/**
 * The pop-up you get when you tap a locked character: what they look like,
 * what it takes, and the one button that does it, right where you are.
 *
 * Rares are bought in place (the same `buyCosmetic` call the shop uses, so the
 * server still decides), and signing in opens the sign-in box over the top.
 * Nobody is sent off to another page to finish a thought they had here.
 *
 * The portrait is the still render, not a second 3D preview: the picker
 * already holds one WebGL context and a phone does not need two.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, Lock, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import VibeCoinMark from "@/components/VibeCoinMark";
import { useVibecoin } from "@/hooks/use-vibecoin";
import type { CharacterLock } from "@/lib/characterAccess";
import { characterArt } from "@/lib/characterArt";
import { shopCharacter } from "@/lib/characterShop";
import { buyCosmetic, refreshWardrobe } from "@/lib/wardrobe";
import { formatVibecoin } from "@/lib/vibecoin";

export interface UnlockTarget {
  id: string;
  name: string;
  description?: string;
  lock: CharacterLock;
}

interface Props {
  target: UnlockTarget | null;
  onClose: () => void;
  /** Bought: the caller usually selects them straight away. */
  onUnlocked: (id: string) => void;
  onSignIn: () => void;
}

export default function CharacterUnlockDialog({ target, onClose, onUnlocked, onSignIn }: Props) {
  const { balance, refresh } = useVibecoin();
  const [buying, setBuying] = useState(false);
  const lock = target?.lock;
  const shop = target ? shopCharacter(target.id) : undefined;
  const art = target ? characterArt(target.id) : undefined;
  const accent = lock?.kind === "rare" ? lock.color : "#ffffff";
  const price = lock?.kind === "rare" ? lock.price : 0;
  const short = balance != null && price > balance ? price - balance : 0;

  const buy = async () => {
    if (!target || lock?.kind !== "rare") return;
    setBuying(true);
    try {
      await buyCosmetic("character", target.id);
      toast.success(`${target.name} is yours`, { description: "Hit Enter to play as them." });
      onUnlocked(target.id);
    } catch (e) {
      const msg = String((e as Error)?.message ?? e);
      toast.error("That did not go through", {
        description: /not enough/i.test(msg) ? `${target.name} costs ${price} coins. Win some in the arcade and come back.` : msg,
      });
    } finally {
      setBuying(false);
      void refreshWardrobe();
      void refresh();
    }
  };

  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && !buying && onClose()}>
      <DialogContent className="max-w-sm overflow-hidden border-white/15 bg-slate-950/95 p-0 text-white backdrop-blur-xl">
        {target && lock && (
          <>
            <div
              className="relative flex h-56 items-end justify-center"
              style={{ background: `radial-gradient(90% 80% at 50% 100%, ${accent}55, transparent 70%), #0a0f1a` }}
            >
              {art ? (
                <img src={art} alt="" className="h-full w-auto object-contain pt-4 drop-shadow-[0_12px_30px_rgba(0,0,0,0.6)]" />
              ) : (
                <div className="mb-16 text-5xl font-light">{target.name}</div>
              )}
              <span
                className="absolute left-4 top-4 inline-flex items-center gap-1 rounded-full bg-slate-950/80 px-2 py-1 text-[10px] font-black uppercase tracking-[0.18em]"
                style={{ color: lock.kind === "rare" ? lock.color : "#fff" }}
              >
                {lock.kind === "rare" ? (
                  <>
                    <Sparkles className="h-3 w-3" /> {lock.label}
                  </>
                ) : (
                  <>
                    <Lock className="h-3 w-3" /> Members
                  </>
                )}
              </span>
            </div>
            <div className="space-y-4 p-5 pt-4">
              <div>
                <DialogTitle className="text-3xl font-light tracking-[-0.04em]">{target.name}</DialogTitle>
                <DialogDescription className="mt-1 text-sm text-white/75">
                  {shop?.pitch ?? target.description}
                </DialogDescription>
              </div>

              {lock.kind === "rare" ? (
                <>
                  <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm">
                    <span className="text-white/70">You have</span>
                    <span className="inline-flex items-center gap-1.5 font-bold tabular-nums">
                      <VibeCoinMark size={16} /> {balance == null ? "…" : formatVibecoin(balance)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void buy()}
                    disabled={buying || short > 0}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-white px-5 py-4 text-sm font-extrabold uppercase tracking-[0.18em] text-slate-900 transition enabled:hover:-translate-y-0.5 disabled:opacity-60"
                  >
                    {buying ? <Loader2 className="h-4 w-4 animate-spin" /> : <VibeCoinMark size={18} />}
                    {short > 0 ? `${short} more coins needed` : `Unlock for ${price}`}
                  </button>
                  {short > 0 && (
                    <p className="text-center text-xs text-white/70">
                      Coins come from playing.{" "}
                      <Link to="/arcade" className="font-semibold text-white underline underline-offset-4">
                        Win some in the arcade
                      </Link>
                    </p>
                  )}
                </>
              ) : (
                <>
                  <p className="text-sm text-white/75">
                    Signing in is free and unlocks every free character, and your coins follow you to any device.
                  </p>
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-white px-5 py-4 text-sm font-extrabold uppercase tracking-[0.18em] text-slate-900 transition hover:-translate-y-0.5"
                  >
                    <Lock className="h-4 w-4" /> Sign in to unlock
                  </button>
                </>
              )}
              <button type="button" onClick={onClose} disabled={buying} className="w-full text-center text-xs font-semibold text-white/60 hover:text-white">
                Not now
              </button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
