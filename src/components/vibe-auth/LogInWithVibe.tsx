/**
 * LogInWithVibe — the single button that goes in the global nav.
 *
 * Signed out: pill button "Log in" → VibeAuthDialog.
 * Signed in:  your character's face → the one menu for everything: you,
 *             Ask Vibey (builders), My Vibe, Shop, What's New, the builder
 *             tools, Settings (where Delete account now lives) and sign out.
 */
import { Suspense, useEffect, useState, type CSSProperties } from "react";
import { safeLazy } from "@/lib/safeLazy";
import { useNavigate } from "react-router-dom";
import { useVibeIdentity } from "@/hooks/use-vibe-identity";
import { useActiveCharacter } from "@/hooks/use-active-character";
import VibeAvatar from "@/components/vibe-auth/VibeAvatar";
import VibeAuthDialog from "@/components/vibe-auth/VibeAuthDialog";
import { preloadAuthArt, preloadAuthArtWhenIdle } from "@/components/vibe-auth/preloadAuthArt";
import SettingsSheet from "@/components/vibe-auth/SettingsSheet";
const QuickVibeSheet = safeLazy(() => import("@/components/vibe-auth/QuickVibeSheet"));
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CalendarDays, History, MessageCircle, QrCode, LogOut, Music, Settings, ShoppingBag, Sparkles, User2, Users, VolumeX } from "lucide-react";
import { soundtrack } from "@/soundtrack/director";
import { useSoundtrackState } from "@/soundtrack/useSoundtrack";
import { characterFace } from "@/lib/characterFaces";
import { guestNumber } from "@/lib/activity";
import { openBuildMode, useBuildBridge } from "@/build-mode/bridge";
import { openChat, useUnreadChats } from "@/chat/api";
import { NewsDot, openWhatsNewInPlace, useUnseenCount, useUnwatchedDaily } from "@/whatsnew";
import { load as loadMystery, openJournal, PIECES } from "@/mystery/firstDrawing";

/**
 * The character you are playing as, at avatar size — their actual face.
 *
 * Falls back to the emoji, which is what this always was and is still right
 * for the GLB roster: those have a model rather than a rig, so there is no
 * head for `character-shots --face` to point a camera at.
 *
 * `eager`, unusually for an image this small: it is the avatar in the corner of
 * every page, so it is above the fold everywhere, and lazily loading a 28px
 * picture only buys a visible pop-in on the thing that says who you are.
 */
function CharacterFace({ id, emoji }: { id: string; emoji: string }) {
  const src = characterFace(id);
  if (!src) return <span aria-hidden>{emoji}</span>;
  return (
    <img
      src={src}
      alt=""
      width={192}
      height={192}
      decoding="async"
      className="h-full w-full scale-[1.18] object-contain"
      aria-hidden
    />
  );
}

export default function LogInWithVibe({
  compact = false,
  faceClass,
  faceStyle,
}: {
  /** Signed in only: size and shape of the face button, for a bar that is
   * not the global nav (the front page's own header). */
  faceClass?: string;
  faceStyle?: CSSProperties;
  /**
   * Icon only, at every width — for a row too dense to spare the word.
   *
   * The default is *not* icon-only. A round chip with a "?" in it was the
   * entire log-in affordance for a while, and it reads as a help button: the
   * one thing a signed-out visitor is looking for was the one thing the nav
   * did not say. So the word is there from `sm:` up, and only a caller that
   * genuinely has no room opts out of it.
   */
  compact?: boolean;
}) {
  const id = useVibeIdentity();
  const { character } = useActiveCharacter();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const signedOut = !id.loading && !id.session;

  /* Signed out means this button is the way in, so get the dialog's 3D arch
     ready in the background rather than on the tap that opens it. */
  useEffect(() => {
    if (!signedOut) return;
    return preloadAuthArtWhenIdle();
  }, [signedOut]);

  // Sized to match the chip height in GlobalNav so the pills align.
  const iconBtn = `${faceClass ?? "h-7 w-7"} rounded-full flex items-center justify-center transition overflow-hidden`;

  if (id.loading) {
    return <div className={`${iconBtn} bg-white/5 animate-pulse`} />;
  }

  // Signed OUT — the face of the character you're playing as (everyone has
  // one, account or not) or a "?" if you've never picked, and the word "Log
  // in" beside it wherever there is room for it.
  if (!id.session) {
    const hasPick =
      typeof window !== "undefined" &&
      (localStorage.getItem("lobby.character") ?? localStorage.getItem("city.character")) !== null;
    const ring = hasPick ? `${character.accent}90` : "hsl(var(--primary) / 0.55)";
    return (
      <>
        <button
          onClick={() => setOpen(true)}
          onPointerEnter={preloadAuthArt}
          onFocus={preloadAuthArt}
          onTouchStart={preloadAuthArt}
          className={`group relative flex h-7 items-center gap-1.5 rounded-full bg-primary/10 pl-0.5 transition hover:bg-primary/20 shadow-[0_0_12px_-2px_hsl(var(--primary)/0.6)] hover:shadow-[0_0_18px_-1px_hsl(var(--primary)/0.85)] ${
            compact ? "w-7 justify-center pl-0" : "pr-2.5"
          }`}
          style={{ boxShadow: `0 0 0 1.5px ${ring}` }}
          title={hasPick ? `Playing as ${character.label} — log in to save your vibe` : "Log in with Vibe"}
          aria-label="Log in"
        >
          <span
            className="relative z-10 flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full text-[15px] leading-none"
            aria-hidden
          >
            {hasPick ? <CharacterFace id={character.id} emoji={character.emoji} /> : (
              <span className="text-primary text-[13px] font-bold">?</span>
            )}
          </span>
          {/* Shown at every width, unlike the Worlds pill's label, which hides
              on a phone. The asymmetry is deliberate: somebody who cannot find
              the worlds has a whole page of them under this bar, and somebody
              who cannot find the log in has nothing. It is about forty pixels
              and it buys the one word this corner has to say. */}
          {!compact && (
            <span className="font-heading text-[10.5px] font-semibold uppercase leading-none tracking-wider text-primary">
              Log in
            </span>
          )}
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-full opacity-50 blur-[6px] bg-primary/25 group-hover:opacity-80 transition-opacity"
          />
        </button>
        <VibeAuthDialog open={open} onOpenChange={setOpen} />
      </>
    );
  }

  // Signed IN: your character's face, which opens the one menu for
  // everything (Jack, Dec 4): you, Ask Vibey, What's New, the builder tools,
  // Settings. A glowing dot sits on the face while a build runs.
  const display = id.profile?.name || id.profile?.username || "You";
  const ringStyle = { boxShadow: `0 0 0 1.5px ${character.accent}80`, ...faceStyle };
  return (
    <ProfileMenu
      display={display}
      character={character}
      ringStyle={ringStyle}
      iconBtn={iconBtn}
      onNavigate={navigate}
      onSignOut={() => void id.signOut()}
    />
  );
}

const item = "cursor-pointer gap-2.5 rounded-lg px-3 py-2 text-[13px] text-white/90 focus:bg-white/[0.07] focus:text-white";
const ico = "h-4 w-4 shrink-0 text-white/55";
const aside = "ml-auto text-[11px] text-white/40";

function GlowDot({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block h-4 w-4 shrink-0 rounded-full ${className}`}
      style={{ background: "radial-gradient(circle, #fff 0 32%, rgba(255,255,255,.35) 33%, rgba(255,255,255,0) 70%)" }}
    />
  );
}

function ProfileMenu({
  display,
  character,
  ringStyle,
  iconBtn,
  onNavigate,
  onSignOut,
}: {
  display: string;
  character: { id: string; emoji: string; label: string };
  ringStyle: CSSProperties;
  iconBtn: string;
  onNavigate(to: string): void;
  onSignOut(): void;
}) {
  const build = useBuildBridge();
  const unseen = useUnseenCount();
  const ident = useVibeIdentity();
  const chats = useUnreadChats(ident.user?.id);
  const dailyWaiting = useUnwatchedDaily() !== null;
  const [settings, setSettings] = useState(false);
  const [myVibe, setMyVibe] = useState(false);
  const music = useSoundtrackState();
  const musicOn = !!music && !music.muted && music.volume > 0;
  const guest = guestNumber();
  const building = build.allowed && build.state === "build";
  const live = build.allowed && build.state === "live";
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            className={`${iconBtn} relative overflow-visible bg-white/5 hover:bg-white/10 text-[15px] leading-none`}
            style={ringStyle}
            title={`${display} · ${character.label}`}
            aria-label="Vibe Profile"
            data-testid="profile-menu"
          >
            <span className="h-full w-full overflow-hidden rounded-full">
              <CharacterFace id={character.id} emoji={character.emoji} />
            </span>
            {(building || live) && (
              <span
                aria-hidden
                data-testid="profile-build-dot"
                className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ${building ? "animate-pulse bg-white" : "bg-[#5ef2c2]"}`}
                style={{ boxShadow: `0 0 0 2px rgba(10,10,20,.9), 0 0 10px 2px ${building ? "rgba(255,255,255,.8)" : "rgba(94,242,194,.8)"}` }}
              />
            )}
            {!building && !live && chats > 0 && (
              <span aria-hidden data-testid="profile-chat-dot" className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-[#7c5cff]" style={{ boxShadow: "0 0 0 2px rgba(10,10,20,.9), 0 0 8px #7c5cff" }} />
            )}
            {!building && !live && chats === 0 && unseen > 0 && (
              <span aria-hidden className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-amber-300" style={{ boxShadow: "0 0 0 2px rgba(10,10,20,.9)" }} />
            )}
            {!building && !live && chats === 0 && unseen === 0 && dailyWaiting && (
              <span className="absolute -right-0.5 -top-0.5">
                <NewsDot />
              </span>
            )}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          sideOffset={10}
          className="w-[300px] rounded-2xl border-white/12 bg-[#0e0e18]/95 p-1.5 text-white shadow-[0_24px_60px_rgba(0,0,0,.45)] backdrop-blur-xl"
          data-testid="profile-menu-content"
        >
          <div className="flex items-center gap-3 px-2.5 pb-2.5 pt-2">
            <span className="h-10 w-10 shrink-0 overflow-hidden rounded-full bg-white/5 text-xl leading-none" style={ringStyle} aria-hidden>
              <CharacterFace id={character.id} emoji={character.emoji} />
            </span>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">{display}</div>
              <div className="truncate text-[11.5px] text-white/50">
                Playing as {character.label}
                {guest ? ` · Guest #${guest}` : ""}
              </div>
            </div>
          </div>

          {build.allowed && (
            <DropdownMenuItem
              onSelect={() => openBuildMode()}
              className="mx-1 mb-1.5 cursor-pointer gap-2.5 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2.5 text-[13px] text-white/60 focus:bg-white/[0.09] focus:text-white"
              data-testid="menu-ask-vibey"
            >
              <GlowDot className={building ? "animate-pulse" : ""} />
              {building ? <span className="text-white">Building your idea…</span> : live ? <span className="text-white">It's live! Take a look</span> : "Ask Vibey to build something…"}
              <span className="ml-auto rounded border border-white/15 px-1 text-[10px] text-white/40">⌘⇧B</span>
            </DropdownMenuItem>
          )}

          <DropdownMenuSeparator className="bg-white/[0.07]" />
          <DropdownMenuItem onSelect={() => openChat()} className={item} data-testid="menu-messages">
            <MessageCircle className={ico} /> Messages
            {chats > 0 ? (
              <span className="ml-auto rounded-full bg-[#7c5cff] px-1.5 text-[10.5px] font-bold text-white">{chats}</span>
            ) : (
              <span className={aside}>Lobby and friends</span>
            )}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setMyVibe(true)} className={item}>
            <User2 className={ico} /> My Vibe<span className={aside}>switch character</span>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onNavigate("/arcade/characters")} className={item}>
            <ShoppingBag className={ico} /> Shop
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => {
              if (build.allowed) openBuildMode({ tab: "news" });
              else openWhatsNewInPlace({ metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, button: 0, preventDefault() {} });
            }}
            className={item}
            data-testid="menu-whats-new"
          >
            <Sparkles className={ico} /> What's New
            {unseen > 0 && <span className="ml-auto rounded-full bg-white px-1.5 text-[10.5px] font-bold text-[#0b0d16]">{unseen}</span>}
            {unseen === 0 && dailyWaiting && (
              <span className="ml-auto">
                <NewsDot />
              </span>
            )}
          </DropdownMenuItem>

          {loadMystery().found.length > 0 && (
            <DropdownMenuItem onSelect={() => openJournal()} className={item} data-testid="menu-first-drawing">
              <span className={ico} aria-hidden style={{ display: "inline-flex", justifyContent: "center" }}>🖍️</span> The First Drawing<span className={aside}>{loadMystery().found.length} of {PIECES.length}</span>
            </DropdownMenuItem>
          )}

          {build.allowed && (
            <>
              <DropdownMenuSeparator className="bg-white/[0.07]" />
              <div className="px-3 pb-1 pt-1.5 text-[10px] uppercase tracking-[0.14em] text-white/35">Building</div>
              <DropdownMenuItem onSelect={() => openBuildMode({ tab: "history" })} className={item} data-testid="menu-build-history">
                <History className={ico} /> Build history{building && <span className={aside}>1 running</span>}
              </DropdownMenuItem>
              {build.admin && (
                <>
                  <DropdownMenuItem onSelect={() => openBuildMode({ tab: "invite" })} className={item}>
                    <QrCode className={ico} /> Event invite<span className={aside}>admin</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => openBuildMode({ tab: "builders" })} className={item}>
                    <Users className={ico} /> Builders<span className={aside}>admin</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => openBuildMode({ tab: "daily" })} className={item}>
                    <CalendarDays className={ico} /> Daily report<span className={aside}>admin</span>
                  </DropdownMenuItem>
                </>
              )}
            </>
          )}

          <DropdownMenuSeparator className="bg-white/[0.07]" />
          <DropdownMenuItem
            onSelect={(e) => {
              // Stay open, so the switch reads as a switch.
              e.preventDefault();
              if (!musicOn && music && music.volume === 0) soundtrack().setVolume(0.3);
              soundtrack().setMuted(musicOn);
            }}
            className={item}
            data-testid="menu-music"
          >
            {musicOn ? <Music className={ico} /> : <VolumeX className={ico} />} Music<span className={aside}>{musicOn ? "on" : "off"}</span>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setSettings(true)} className={item} data-testid="menu-settings">
            <Settings className={ico} /> Settings
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onSignOut} className={`${item} text-white/60`}>
            <LogOut className={ico} /> Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <SettingsSheet open={settings} onOpenChange={setSettings} builder={build.allowed} />
      {myVibe && (
        <Suspense fallback={null}>
          <QuickVibeSheet open={myVibe} onOpenChange={setMyVibe} />
        </Suspense>
      )}
    </>
  );
}
