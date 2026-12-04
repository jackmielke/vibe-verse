import { Lock } from "lucide-react";
import type { CharacterLock } from "@/lib/characterAccess";

/** The little tag on a locked tile: a padlock and "Sign in", or the coin price
 *  in the rarity's colour, the same marks as the Characters tab of My Vibe. */
export default function LockTag({ lock, className = "" }: { lock: CharacterLock; className?: string }) {
  if (lock.kind === "signin") {
    return (
      <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-slate-950/80 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-white ${className}`}>
        <Lock className="h-2.5 w-2.5" /> Sign in
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-slate-950/80 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-[0.12em] tabular-nums ${className}`}
      style={{ color: lock.color }}
    >
      <Lock className="h-2.5 w-2.5" /> {lock.price}
    </span>
  );
}
