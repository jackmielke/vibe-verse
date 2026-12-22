/**
 * Settings, opened from the profile menu. Only settings that do something:
 * who you are (the name is editable right here), music on/off and volume, the interface sounds, the Ask Vibey shortcut for builders,
 * and the legal pages.
 *
 * Deleting your account lives here, at the very bottom, as a small link
 * that asks you to type DELETE. It has to exist somewhere in the app (App
 * Store 5.1.1(v)); Jack did not want it in the menu (Dec 4).
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { useVibeIdentity } from "@/hooks/use-vibe-identity";
import { guestNumber } from "@/lib/activity";
import { isMuted, setMuted } from "@/lib/vibey-sounds";
import { soundtrack } from "@/soundtrack/director";
import { useSoundtrackState } from "@/soundtrack/useSoundtrack";
import { setWorldSound, setWorldVolume } from "@/lib/worldSound";
import { useWorldSound } from "@/components/city/SoundControl";

function signedInWith(user: { email?: string | null; app_metadata?: Record<string, unknown> } | null): string {
  const p = String(user?.app_metadata?.provider ?? "");
  if (p === "google") return "Google";
  if (p === "email") return "Email";
  if (user?.email?.endsWith("@wallet.vibeverse") || p.includes("wallet")) return "MetaMask";
  return user?.email ? "Email" : "Vibe account";
}

const row = "flex items-center justify-between gap-3 px-3.5 py-2.5 text-[13px] border-t border-white/[0.06] first:border-t-0";
const group = "rounded-xl border border-white/[0.08] bg-white/[0.04]";
const label = "mb-1.5 ml-0.5 text-[10px] uppercase tracking-[0.14em] text-white/35";

export default function SettingsSheet({
  open,
  onOpenChange,
  builder,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  builder: boolean;
}) {
  const id = useVibeIdentity();
  const [sounds, setSounds] = useState(() => !isMuted());
  const music = useSoundtrackState();
  const world = useWorldSound();
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  const name = id.profile?.name || id.profile?.username || (id.displayName !== "Guest" ? id.displayName : "") || "You";
  const guest = guestNumber();
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [savingName, setSavingName] = useState(false);

  const startName = () => {
    setNameDraft(name === "You" ? "" : name);
    setEditingName(true);
  };

  // The same three places every other name editor writes (My Vibe, Vibe
  // City's name prompt): the identity's guest name, the city's copy, and the
  // account row when signed in.
  const saveName = async () => {
    const next = nameDraft.replace(/\s+/g, " ").trim().slice(0, 32);
    if (!next || savingName) return;
    if (next === name) {
      setEditingName(false);
      return;
    }
    setSavingName(true);
    try {
      id.setGuestName(next);
      try {
        localStorage.setItem("city.displayName", next);
        localStorage.setItem("city.playerName", next);
      } catch {
        /* private mode */
      }
      if (id.user) {
        const { error } = await supabase.from("users").update({ name: next }).eq("auth_user_id", id.user.id);
        if (error) throw error;
        await id.refresh();
      }
      toast.success("Name saved");
      setEditingName(false);
    } catch {
      toast.error("Couldn't save your name. Try again in a moment.");
    } finally {
      setSavingName(false);
    }
  };

  const close = (o: boolean) => {
    if (!o) {
      setConfirming(false);
      setTyped("");
      setEditingName(false);
    }
    onOpenChange(o);
  };

  const deleteAccount = async () => {
    if (typed.trim().toUpperCase() !== "DELETE" || deleting) return;
    setDeleting(true);
    const { data, error } = await supabase.functions.invoke("delete-account", { method: "POST" });
    setDeleting(false);
    if (error) {
      toast.error("Couldn't delete your account. Write to us from the Contact link and it will be done within 24 hours.");
      return;
    }
    toast.success(data?.pending ? "Deletion requested. It will be finished within 24 hours." : "Your account is deleted.");
    close(false);
    await id.signOut();
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-sm gap-0 border-white/12 bg-[#0e0e18]/95 p-5 text-white backdrop-blur-xl sm:rounded-2xl">
        <DialogTitle className="mb-4 text-base font-semibold">Settings</DialogTitle>

        <div className={label}>Account</div>
        <div className={`${group} mb-3`}>
          {editingName ? (
            <div className={row}>
              <input
                autoFocus
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void saveName();
                  if (e.key === "Escape") {
                    e.stopPropagation();
                    setEditingName(false);
                  }
                }}
                maxLength={32}
                placeholder="Your name"
                aria-label="Your name"
                className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-[13px] text-white outline-none focus:border-white/40"
              />
              <button
                type="button"
                disabled={!nameDraft.trim() || savingName}
                onClick={() => void saveName()}
                className="rounded-lg bg-violet-500/80 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-35"
              >
                {savingName ? "Saving…" : "Save"}
              </button>
            </div>
          ) : (
            <button type="button" onClick={startName} className={`${row} w-full text-left hover:bg-white/[0.04]`} data-testid="edit-name">
              Name
              <span className="flex min-w-0 items-center gap-1.5 text-xs text-white/50">
                <span className="truncate">{name}</span>
                <Pencil className="h-3 w-3 shrink-0 text-white/40" aria-hidden />
              </span>
            </button>
          )}
          <div className={row}>Signed in with<span className="text-xs text-white/50">{signedInWith(id.user)}</span></div>
          {guest && <div className={row}>Guest number<span className="text-xs text-white/50">#{guest}</span></div>}
          <Link to="/profile" onClick={() => close(false)} className={`${row} hover:bg-white/[0.04]`}>
            Character and wardrobe<span className="text-white/40">›</span>
          </Link>
        </div>

        <div className={label}>Play</div>
        <div className={`${group} mb-3`}>
          <div className={row}>
            Sound
            <Switch
              checked={!world.muted}
              onCheckedChange={(on) => setWorldSound({ muted: !on })}
              aria-label="Sound"
            />
          </div>
          {!world.muted && (
            <div className={row}>
              Game sounds
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(world.volume * 100)}
                onChange={(e) => setWorldVolume(Number(e.target.value) / 100)}
                className="w-36 accent-violet-400"
                aria-label="Game sounds volume"
              />
            </div>
          )}
          <div className={row}>
            <span>
              Calm sounds
              <span className="block text-[11px] text-white/45">Skip far-off and random sounds</span>
            </span>
            <Switch
              checked={world.calm}
              onCheckedChange={(on) => setWorldSound({ calm: on })}
              aria-label="Calm sounds"
            />
          </div>
          <div className={row}>
            Music
            <Switch
              checked={!!music && !music.muted && music.volume > 0}
              onCheckedChange={(on) => {
                if (on && music && music.volume === 0) soundtrack().setVolume(0.3);
                soundtrack().setMuted(!on);
              }}
              aria-label="Music"
            />
          </div>
          {music && !music.muted && (
            <div className={row}>
              Music volume
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(music.volume * 100)}
                onChange={(e) => soundtrack().setVolume(Number(e.target.value) / 100)}
                className="w-36 accent-violet-400"
                aria-label="Music volume"
              />
            </div>
          )}
          <div className={row}>
            Interface sounds
            <Switch
              checked={sounds}
              onCheckedChange={(on) => {
                setSounds(on);
                setMuted(!on);
              }}
              aria-label="Interface sounds"
            />
          </div>
          {builder && <div className={row}>Ask Vibey shortcut<span className="text-xs text-white/50">Ctrl/⌘ Shift B</span></div>}
        </div>

        <div className={label}>More</div>
        <div className={`${group} mb-4`}>
          <Link to="/privacy" onClick={() => close(false)} className={`${row} hover:bg-white/[0.04]`}>Privacy<span className="text-white/40">›</span></Link>
          <Link to="/terms" onClick={() => close(false)} className={`${row} hover:bg-white/[0.04]`}>Terms<span className="text-white/40">›</span></Link>
          <a href="mailto:jackcmielke@gmail.com" className={`${row} hover:bg-white/[0.04]`}>Contact<span className="text-white/40">›</span></a>
        </div>

        {!confirming ? (
          <p className="px-0.5 text-xs text-white/40">
            Want to leave for good?{" "}
            <button type="button" onClick={() => setConfirming(true)} className="text-rose-300/80 hover:text-rose-200">
              Delete my account
            </button>
          </p>
        ) : (
          <div className="rounded-xl border border-rose-300/25 bg-rose-500/[0.06] p-3 text-xs text-white/70" data-testid="delete-confirm">
            <p className="mb-2">This removes your profile and sign-in for good and can't be undone. Type DELETE to confirm.</p>
            <div className="flex gap-2">
              <input
                autoFocus
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void deleteAccount()}
                placeholder="DELETE"
                className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-[13px] text-white outline-none focus:border-white/40"
              />
              <button
                type="button"
                disabled={typed.trim().toUpperCase() !== "DELETE" || deleting}
                onClick={() => void deleteAccount()}
                className="rounded-lg bg-rose-500/80 px-3 py-1.5 font-semibold text-white disabled:opacity-35"
              >
                {deleting ? "Deleting…" : "Delete"}
              </button>
              <button type="button" onClick={() => { setConfirming(false); setTyped(""); }} className="px-1.5 text-white/50 hover:text-white">
                Cancel
              </button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
