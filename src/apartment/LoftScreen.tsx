/**
 * The loft screen: the engine, the HUD, the decorate drawer and the sheets.
 *
 * Two hosts mount it. `/apartment` (src/pages/Apartment.tsx) for your Vibe
 * Lofts home and friends' places by link, and Vibe Heights in /city
 * (src/city/heights), which opens it over the paused city when you step out
 * of the elevator on your floor. `heights` is what differs: the way out is
 * the elevator instead of the hub, the front door leads back to it, and a
 * home you have not bought opens as a show home with a Buy button.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Joystick } from "@/magician/ui/Joystick";
import { QrCode } from "@/oni/ui/QrCode";
import { CATEGORIES, FLOORS, KINDS, VIEWS, WALL_PAINTS, kindOf, type Category } from "./catalog";
import { createApartment, type Engine, type FeedLine, type Hud, type Mode } from "./engine";
import { EMOTES, LINES, readNetMode, type NetMode } from "./net";
import { cleanName, currentTier, encodeShare, sanitize, unitLabel, sizeRoomFor, type Apartment as Apt, type TierId } from "./state";
import { readVisited, rememberVisit, saveMine, type Visited } from "./store";
import { tierById } from "./tiers";

export function isPhone(): boolean {
  try {
    return window.matchMedia("(max-width: 640px)").matches || (window.matchMedia("(pointer: coarse)").matches && window.innerWidth < 900);
  } catch { return false; }
}

export function firstName(n: string): string {
  const f = n.trim().split(/\s+/)[0] ?? "";
  return f && f.toLowerCase() !== "guest" ? f : "";
}

export interface Boot { apt: Apt; aptId: string; owner: boolean; stale: boolean; waiting: boolean }

/** Vibe Heights: how the screen behaves inside the tower in /city. */
export interface HeightsMode {
  tier: TierId;
  /** Back down to the lobby (the top-left button, and the front door). */
  onLeave(): void;
  /** A show home: not yours yet. */
  tour?: { price: number; signedIn: boolean; onBuy(): void; busy?: boolean; error?: string | null };
  /** The real Vibe City seen from this floor (six cube faces) and its time of day. */
  outside?: { faces: HTMLCanvasElement[]; look: "day" | "sunset" | "night" } | null;
  /** Show home: open the listing over the home. */
  onListing?(): void;
}

/* ------------------------------------------------------------------ */

export function Loft({ boot: b, myName, charId, heights }: { boot: Boot; myName: string; charId: string; heights?: HeightsMode }) {
  // The room is sized for this home before anything reads it (one room is open at a time).
  const tier: TierId = heights?.tier ?? currentTier();
  const tierInfo = tierById(tier);
  const tour = heights?.tour;
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const [phone] = useState(isPhone);
  const [apt, setApt] = useState<Apt>(b.apt);
  const [hud, setHud] = useState<Hud | null>(null);
  const [feed, setFeed] = useState<FeedLine[]>([]);
  const [panel, setPanel] = useState<null | "shop" | "style" | "invite" | "places" | "chat">(null);
  const [cat, setCat] = useState<Category>("seating");
  const [muted, setMuted] = useState(false);
  const [waiting, setWaiting] = useState(b.waiting);
  const owner = b.owner;

  // Engine lifecycle.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    sizeRoomFor(tier);
    const net: NetMode = tour ? "off" : readNetMode();
    const engine = createApartment({
      container: host,
      apt: b.apt,
      aptId: b.aptId,
      owner,
      name: myName,
      char: charId,
      phone,
      net,
      altitude: tierInfo?.altitude,
      outside: heights?.outside ?? undefined,
      atDoor: !!heights,
      swallowKeys: !!heights,
      door: heights ? { label: "🛗 Back to the elevator", go: () => heightsRef.current?.onLeave() } : undefined,
      onApt: (a) => {
        setApt(a);
        setWaiting(false);
        if (owner) saveMine(a, tier);
      },
      onHud: setHud,
      onFeed: (f) => setFeed((x) => [...x.slice(-4), f]),
    });
    engineRef.current = engine;
    (window as unknown as { __apt: unknown }).__apt = {
      engine,
      state: () => JSON.parse(JSON.stringify(engine.apt())),
      mode: (m: Mode) => engine.setMode(m),
      add: (k: string) => engine.add(k),
      replace: (a: unknown) => engine.replace(sanitize(a)),
      view: (y: number, p: number, d: number) => engine.view(y, p, d),
      teleport: (x: number, z: number, yaw?: number) => engine.teleport(x, z, yaw),
      snapshot: (w?: number, h?: number) => engine.snapshot(w, h),
      photo: (eye: [number, number, number], look: [number, number, number], o?: { w?: number; h?: number; fov?: number; plan?: boolean }) => engine.photo(eye, look, o),
      interact: () => engine.interact(),
      hud: () => hudRef.current,
    };
    if (!owner) rememberVisit({ id: b.aptId, name: b.apt.name, at: Date.now(), share: window.location.hash.slice(1) || undefined });
    return () => { engine.dispose(); engineRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const hudRef = useRef<Hud | null>(null);
  hudRef.current = hud;
  const heightsRef = useRef(heights);
  heightsRef.current = heights;

  useEffect(() => { engineRef.current?.setChar(charId); }, [charId]);
  useEffect(() => { engineRef.current?.setName(myName); }, [myName]);
  useEffect(() => { engineRef.current?.setMuted(muted); }, [muted]);

  // Feed lines fade after a while.
  useEffect(() => {
    if (!feed.length) return;
    const id = window.setTimeout(() => setFeed((x) => x.filter((f) => Date.now() - f.at < 6000)), 6500);
    return () => window.clearTimeout(id);
  }, [feed]);

  const e = engineRef.current;
  const mode = hud?.mode ?? "walk";
  const canEdit = hud?.canEdit ?? owner;
  const sel = hud?.selected ?? null;
  const selKind = sel ? kindOf(sel.k) : undefined;
  const others = (hud?.people.length ?? 1) - 1;

  const setMode = (m: Mode) => { e?.setMode(m); if (m === "walk") setPanel(null); else setPanel("shop"); };

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#1b1420] text-white select-none" style={{ fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      <div ref={hostRef} className="absolute inset-0" />

      {/* Top bar */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3 sm:p-4">
        <div className="pointer-events-auto flex min-w-0 items-center gap-2">
          {heights ? (
            <button data-ui="1" onClick={() => heights.onLeave()} className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-black/45 px-3 text-sm font-semibold backdrop-blur-md hover:bg-black/60" aria-label="Back to the elevator">🛗 <span className="hidden sm:inline">Elevator</span></button>
          ) : (
            <Link to="/" data-ui="1" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-black/45 text-lg backdrop-blur-md hover:bg-black/60" aria-label="Back to the hub">←</Link>
          )}
          <div className="min-w-0 rounded-2xl bg-black/45 px-3.5 py-1.5 backdrop-blur-md">
            <div className="truncate text-[15px] font-semibold leading-tight">{tierInfo?.emoji ?? "🏠"} {tour ? `${tierInfo?.name} show home` : apt.name}</div>
            <div className="truncate text-[11px] text-white/65">
              {heights || tier !== "loft" ? `Vibe Heights · Floor ${tierInfo?.floor} · ${tierInfo?.name} ${unitLabel(b.aptId)}` : `Vibe Lofts · Loft ${unitLabel(b.aptId)}`}
              {!owner && !tour ? (hud?.ownerHome ? " · they're home" : " · they're out") : ""}
            </div>
          </div>
        </div>
        <div className="pointer-events-auto flex shrink-0 items-center gap-2">
          {!tour && <button data-ui="1" onClick={() => setPanel(panel === "places" ? null : "places")} className="h-10 rounded-full bg-black/45 px-3 text-sm backdrop-blur-md hover:bg-black/60" title="Who's here">
            👥 {others + 1}
          </button>}
          <button data-ui="1" onClick={() => setMuted((m) => !m)} className="grid h-10 w-10 place-items-center rounded-full bg-black/45 backdrop-blur-md hover:bg-black/60" aria-label={muted ? "Sound on" : "Sound off"}>{muted ? "🔇" : "🔊"}</button>
          {!tour && <button data-ui="1" onClick={() => setPanel(panel === "invite" ? null : "invite")} className="h-10 rounded-full bg-[#ffcf6e] px-4 text-sm font-semibold text-[#2a1a08] shadow-lg hover:bg-[#ffd98a]">
            {owner ? "Invite" : "Share"}
          </button>}
        </div>
      </div>

      {/* The show home's sales card */}
      {tour && tierInfo && (
        <div className="pointer-events-none absolute inset-x-0 top-[66px] flex justify-center px-3">
          <div data-ui="1" className="pointer-events-auto flex max-w-[560px] flex-wrap items-center justify-center gap-x-3 gap-y-1.5 rounded-2xl bg-black/60 px-4 py-2.5 text-center backdrop-blur-md ring-1 ring-white/10">
            <span className="text-[13px] text-white/85">This is the show home. Buy it and it's yours to decorate, save and invite friends to.</span>
            {tour.signedIn ? (
              <button onClick={() => tour.onBuy()} disabled={tour.busy} className="rounded-full px-4 py-1.5 text-sm font-semibold text-[#21152b] shadow disabled:opacity-60" style={{ background: tierInfo.accent }}>
                {tour.busy ? "Buying…" : `Buy for ${tour.price.toLocaleString()} 🪙`}
              </button>
            ) : (
              <a href="/auth" className="rounded-full bg-white px-4 py-1.5 text-sm font-semibold text-[#21152b]">Sign in to buy</a>
            )}
            {heights?.onListing && <button onClick={() => heights.onListing?.()} className="rounded-full bg-white/15 px-3 py-1.5 text-sm font-semibold hover:bg-white/25">📋 Listing</button>}
            {tour.error && <span className="w-full text-[12px] text-red-300">{tour.error}</span>}
          </div>
        </div>
      )}

      {/* Banners */}
      {!owner && !tour && (waiting || b.stale) && !hud?.ownerHome && (
        <div className="pointer-events-none absolute inset-x-0 top-[68px] flex justify-center px-3">
          <div className="rounded-full bg-black/55 px-4 py-1.5 text-center text-[12px] text-white/85 backdrop-blur-md">
            {waiting ? "Nobody's home yet. When they open the door, their place appears." : "They're out right now, so this is the place as it was when they sent the link."}
          </div>
        </div>
      )}

      {/* Feed */}
      <div className="pointer-events-none absolute left-3 top-[72px] flex max-w-[70vw] flex-col gap-1.5 sm:left-4">
        {feed.map((f) => (
          <div key={f.at + f.text} className="w-fit rounded-xl bg-black/55 px-3 py-1.5 text-[13px] backdrop-blur-md animate-in fade-in slide-in-from-left-2">{f.text}</div>
        ))}
      </div>

      {/* Interaction prompt */}
      {mode === "walk" && hud?.prompt && (
        <div className="pointer-events-none absolute inset-x-0 bottom-[200px] flex justify-center sm:bottom-[128px]">
          <button data-ui="1" onClick={() => e?.interact()} className="pointer-events-auto rounded-full bg-white/90 px-4 py-2 text-sm font-semibold text-[#21152b] shadow-xl">
            {phone ? "👆" : <kbd className="mr-1.5 rounded bg-[#21152b] px-1.5 py-0.5 text-[11px] text-white">E</kbd>} {hud.prompt}
          </button>
        </div>
      )}

      {/* Bottom: mode switch and the hang-out bar */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 p-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        {mode === "walk" && (
          <div className="pointer-events-auto flex items-center gap-1 rounded-full bg-black/45 p-1 backdrop-blur-md">
            {EMOTES.slice(0, phone ? 5 : 8).map((em) => (
              <button key={em} data-ui="1" onClick={() => e?.emote(em)} className="grid h-9 w-9 place-items-center rounded-full text-lg hover:bg-white/15">{em}</button>
            ))}
            <button data-ui="1" onClick={() => setPanel(panel === "chat" ? null : "chat")} className="grid h-9 w-9 place-items-center rounded-full text-lg hover:bg-white/15" aria-label="Say something">💬</button>
          </div>
        )}
        <div className="pointer-events-auto flex items-center gap-1 rounded-full bg-black/55 p-1 shadow-2xl backdrop-blur-md">
          <ModeButton on={mode === "walk"} onClick={() => setMode("walk")}>🚶 Hang out</ModeButton>
          <ModeButton on={mode === "decorate"} onClick={() => setMode("decorate")} disabled={!canEdit} title={canEdit ? "" : "The owner can let friends decorate from Invite"}>🛋️ Decorate</ModeButton>
        </div>
      </div>

      {phone && mode === "walk" && (
        <div className="absolute bottom-[86px] left-4">
          <Joystick onMove={(x, y) => e?.setStick(x, y)} size={104} />
        </div>
      )}

      {/* Decorate: selected item toolbar */}
      {mode === "decorate" && sel && selKind && (
        <div className="absolute inset-x-0 top-[70px] flex justify-center px-3">
          <div data-ui="1" className="flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-2xl bg-black/60 p-2 backdrop-blur-md">
            <span className="px-1.5 text-sm font-semibold">{selKind.emoji} {selKind.name}</span>
            {sel.clash && <span className="rounded-full bg-red-500/80 px-2 py-0.5 text-[11px]">bumping into something</span>}
            <div className="flex items-center gap-1">
              {selKind.colors.map((c, i) => (
                <button key={c + i} onClick={() => e?.setColor(i)} title={selKind.variants?.[i]} className={`h-7 rounded-full border-2 ${selKind.variants ? "px-2 text-[11px] font-semibold" : "w-7"} ${sel.c === i ? "border-white" : "border-white/20"}`} style={{ background: c, color: "#111" }}>
                  {selKind.variants?.[i] ?? ""}
                </button>
              ))}
            </div>
            {selKind.mount !== "wall" && selKind.mount !== "ceiling" && <ToolButton onClick={() => e?.rotate()} label="Turn (R)">⟳</ToolButton>}
            <ToolButton onClick={() => e?.duplicate()} label="Copy">⧉</ToolButton>
            <ToolButton onClick={() => e?.remove()} label="Remove (Delete)">🗑</ToolButton>
            <ToolButton onClick={() => e?.deselect()} label="Done">✓</ToolButton>
          </div>
        </div>
      )}

      {/* Decorate: the shop drawer */}
      {mode === "decorate" && (
        <div className="absolute inset-x-0 bottom-[68px] flex justify-center px-2">
          <div data-ui="1" className="w-full max-w-[880px] rounded-3xl bg-[#1d1626]/85 p-2.5 shadow-2xl ring-1 ring-white/10 backdrop-blur-xl">
            <div className="flex items-center gap-1 overflow-x-auto pb-2" style={{ scrollbarWidth: "none" }}>
              <TabButton on={panel === "style"} onClick={() => setPanel(panel === "style" ? "shop" : "style")}>🎨 Room</TabButton>
              {CATEGORIES.map((c) => (
                <TabButton key={c.id} on={panel !== "style" && cat === c.id} onClick={() => { setCat(c.id); setPanel("shop"); }}>{c.emoji} {c.name}</TabButton>
              ))}
              <div className="flex-1" />
              <button onClick={() => e?.undo()} disabled={!hud?.canUndo} className="shrink-0 rounded-full px-3 py-1.5 text-[13px] text-white/80 hover:bg-white/10 disabled:opacity-30">↶ Undo</button>
            </div>
            {panel === "style" ? (
              <StylePanel apt={apt} owner={owner} realView={!!heights?.outside} onPatch={(p) => e?.patch(p)} />
            ) : (
              <div className="flex gap-2 overflow-x-auto pb-1" style={{ scrollbarWidth: "thin" }}>
                {KINDS.filter((k) => k.cat === cat && !k.hidden).map((k) => (
                  <button key={k.id} onClick={() => e?.add(k.id)} className="group flex w-[86px] shrink-0 flex-col items-center gap-1 rounded-2xl bg-white/[0.06] p-2 text-center ring-1 ring-white/10 transition hover:-translate-y-0.5 hover:bg-white/[0.12]">
                    <span className="grid h-11 w-11 place-items-center rounded-xl text-[26px]" style={{ background: `${k.colors[0]}33` }}>{k.emoji}</span>
                    <span className="text-[11.5px] leading-tight text-white/90">{k.name}</span>
                  </button>
                ))}
              </div>
            )}
            {!phone && <div className="px-1 pt-1.5 text-[11px] text-white/45">Tap to add · drag to move · drag empty space to look around · R turns · Delete removes</div>}
          </div>
        </div>
      )}

      {/* Sheets */}
      {panel === "invite" && <InviteSheet aptId={b.aptId} tier={tier} apt={apt} owner={owner} onCoop={(on) => e?.patch({ coop: on ? 1 : undefined })} onClose={() => setPanel(null)} onCopyLook={() => { if (window.confirm("Make your own loft look exactly like this one? Your current decor will be replaced.")) { sizeRoomFor("loft"); saveMine(sanitize({ ...apt, t: undefined, name: cleanName(`${firstName(myName) || "My"}'s Loft`), coop: undefined }), "loft"); window.location.href = "/apartment"; } }} />}
      {panel === "places" && <PlacesSheet people={hud?.people ?? []} owner={owner} onClose={() => setPanel(null)} />}
      {panel === "chat" && (
        <Sheet onClose={() => setPanel(null)} title="Say something">
          <div className="grid grid-cols-2 gap-2">
            {LINES.map((l, i) => (
              <button key={l} onClick={() => { e?.say(i); setPanel(null); }} className="rounded-xl bg-white/[0.07] px-3 py-2.5 text-left text-sm hover:bg-white/[0.14]">{l}</button>
            ))}
          </div>
        </Sheet>
      )}

      {/* First visit hint */}
      {!heights && <FirstHint owner={owner} phone={phone} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function ModeButton({ on, children, ...rest }: { on: boolean; children: React.ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button data-ui="1" {...rest} className={`rounded-full px-4 py-2 text-sm font-semibold transition disabled:opacity-35 ${on ? "bg-white text-[#21152b] shadow" : "text-white/85 hover:bg-white/10"}`}>
      {children}
    </button>
  );
}
function TabButton({ on, children, onClick }: { on: boolean; children: React.ReactNode; onClick(): void }) {
  return (
    <button onClick={onClick} className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] transition ${on ? "bg-white text-[#21152b] font-semibold" : "text-white/80 hover:bg-white/10"}`}>{children}</button>
  );
}
function ToolButton({ children, onClick, label }: { children: React.ReactNode; onClick(): void; label: string }) {
  return <button onClick={onClick} title={label} aria-label={label} className="grid h-8 min-w-8 place-items-center rounded-full bg-white/10 px-2 text-sm hover:bg-white/20">{children}</button>;
}

function Sheet({ title, children, onClose }: { title: string; children: React.ReactNode; onClose(): void }) {
  return (
    <div className="absolute inset-0 z-20 flex items-end justify-center bg-black/30 p-3 sm:items-center" onPointerDown={(ev) => { if (ev.target === ev.currentTarget) onClose(); }}>
      <div data-ui="1" className="w-full max-w-[460px] rounded-3xl bg-[#1d1626]/95 p-4 shadow-2xl ring-1 ring-white/10 backdrop-blur-xl">
        <div className="mb-3 flex items-center justify-between">
          <div className="text-base font-semibold">{title}</div>
          <button onClick={onClose} className="grid h-8 w-8 place-items-center rounded-full bg-white/10 hover:bg-white/20" aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function StylePanel({ apt, owner, realView, onPatch }: { apt: Apt; owner: boolean; realView?: boolean; onPatch(p: Partial<Apt>): void }) {
  const [name, setName] = useState(apt.name);
  useEffect(() => setName(apt.name), [apt.name]);
  return (
    <div className="flex flex-col gap-2.5 px-1 pb-1 sm:flex-row sm:flex-wrap sm:items-start sm:gap-5">
      <Group label="Walls">
        {WALL_PAINTS.map((w, i) => (
          <button key={w.name} title={w.name} onClick={() => onPatch({ wall: i })} className={`h-8 w-8 rounded-full border-2 ${apt.wall === i ? "border-white" : "border-white/15"}`} style={{ background: w.color }} />
        ))}
      </Group>
      <Group label="Floor">
        {FLOORS.map((f, i) => (
          <button key={f.name} title={f.name} onClick={() => onPatch({ floor: i })} className={`h-8 rounded-full border-2 px-2.5 text-[11px] font-semibold ${apt.floor === i ? "border-white" : "border-white/15"}`} style={{ background: `linear-gradient(135deg, ${f.a} 50%, ${f.b} 50%)`, color: f.kind === "checker" || f.kind === "terrazzo" || f.name === "Oak" ? "#222" : "#fff" }}>{f.name}</button>
        ))}
      </Group>
      {!realView && <Group label="Outside">
        {VIEWS.map((v) => (
          <button key={v.id} onClick={() => onPatch({ view: v.id })} className={`h-8 rounded-full px-3 text-[12px] ${apt.view === v.id ? "bg-white font-semibold text-[#21152b]" : "bg-white/10 hover:bg-white/20"}`}>{v.emoji} {v.name}</button>
        ))}
      </Group>}
      {owner && (
        <Group label="Name">
          <input value={name} maxLength={32} onChange={(ev) => setName(ev.target.value)} onBlur={() => onPatch({ name: cleanName(name, apt.name) })} onKeyDown={(ev) => { if (ev.key === "Enter") (ev.target as HTMLInputElement).blur(); }} className="h-8 w-48 rounded-full bg-white/10 px-3 text-sm outline-none ring-1 ring-white/15 focus:ring-white/50" />
        </Group>
      )}
    </div>
  );
}
function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1 text-[11px] uppercase tracking-wide text-white/50">{label}</div>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

function InviteSheet({ aptId, tier, apt, owner, onCoop, onClose, onCopyLook }: { aptId: string; tier: TierId; apt: Apt; owner: boolean; onCoop(on: boolean): void; onClose(): void; onCopyLook(): void }) {
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => { void encodeShare(apt).then(setCode); }, [apt]);
  const origin = typeof window !== "undefined" ? window.location.origin : "https://myvibeverse.com";
  const short = `${origin}/apartment?visit=${aptId}${tier !== "loft" ? `&tier=${tier}` : ""}`;
  const full = code ? `${short}#s=${code}` : short;
  const copy = async () => {
    try { await navigator.clipboard.writeText(full); setCopied(true); window.setTimeout(() => setCopied(false), 1800); } catch { window.prompt("Copy this link", full); }
  };
  const share = async () => {
    try { await navigator.share({ title: apt.name, text: `Come hang out at ${apt.name} in the Vibe Verse 🏠`, url: full }); } catch { void copy(); }
  };
  return (
    <Sheet title={owner ? "Invite friends over" : "Share this place"} onClose={onClose}>
      <div className="flex gap-4">
        <div className="shrink-0"><QrCode text={short} size={124} /></div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="text-[13px] leading-snug text-white/75">
            {owner
              ? "Anyone with this link can come over. When you're home you'll hear the doorbell and see them walk in. When you're out, they still see your place."
              : "Send this to anybody and they'll come to this loft too."}
          </p>
          <div className="truncate rounded-xl bg-black/40 px-3 py-2 font-mono text-[11px] text-white/70">{short}</div>
          <div className="flex gap-2">
            <button onClick={copy} className="flex-1 rounded-full bg-[#ffcf6e] px-3 py-2 text-sm font-semibold text-[#2a1a08]">{copied ? "Copied ✓" : "Copy link"}</button>
            {typeof navigator !== "undefined" && "share" in navigator && <button onClick={share} className="rounded-full bg-white/12 px-3 py-2 text-sm ring-1 ring-white/15">Share…</button>}
          </div>
        </div>
      </div>
      {owner ? (
        <label className="mt-4 flex cursor-pointer items-center justify-between gap-3 rounded-2xl bg-white/[0.06] px-3.5 py-3">
          <span>
            <span className="block text-sm font-semibold">Friends can decorate</span>
            <span className="block text-[12px] text-white/60">While you're home, visitors can move things and add furniture too.</span>
          </span>
          <input type="checkbox" checked={!!apt.coop} onChange={(ev) => onCoop(ev.target.checked)} className="h-5 w-5 accent-[#ffcf6e]" />
        </label>
      ) : (
        <div className="mt-4 flex flex-col gap-2">
          <button onClick={onCopyLook} className="rounded-2xl bg-white/[0.08] px-3.5 py-3 text-left text-sm hover:bg-white/[0.14]">🪄 Copy this look to my loft</button>
          <a href="/apartment" className="rounded-2xl bg-white/[0.08] px-3.5 py-3 text-left text-sm hover:bg-white/[0.14]">🏠 Go to my own loft</a>
        </div>
      )}
    </Sheet>
  );
}

function PlacesSheet({ people, owner, onClose }: { people: Hud["people"]; owner: boolean; onClose(): void }) {
  const visited: Visited[] = useMemo(readVisited, []);
  return (
    <Sheet title="Who's here" onClose={onClose}>
      <div className="flex flex-col gap-1.5">
        {people.map((p) => (
          <div key={p.id} className="flex items-center gap-2 rounded-xl bg-white/[0.06] px-3 py-2 text-sm">
            <span>{p.owner ? "🏠" : "🚪"}</span>
            <span className="font-semibold">{p.name}</span>
            <span className="text-white/50">{p.me ? "(you)" : ""}{p.owner ? " · lives here" : ""}</span>
          </div>
        ))}
        {people.length <= 1 && <div className="px-1 text-[13px] text-white/60">{owner ? "Just you. Tap Invite to send friends a link." : "Just you for now."}</div>}
      </div>
      {visited.length > 0 && (
        <>
          <div className="mb-1.5 mt-4 text-[11px] uppercase tracking-wide text-white/50">Friends' places you've been to</div>
          <div className="flex flex-col gap-1.5">
            {visited.map((v) => (
              <a key={v.id} href={`/apartment?visit=${v.id}${v.share ? `#${v.share}` : ""}`} className="rounded-xl bg-white/[0.06] px-3 py-2 text-sm hover:bg-white/[0.12]">🏠 {v.name}</a>
            ))}
          </div>
        </>
      )}
      {!owner && <a href="/apartment" className="mt-4 block rounded-xl bg-white/[0.08] px-3 py-2 text-sm hover:bg-white/[0.14]">← Back to my loft</a>}
    </Sheet>
  );
}

function FirstHint({ owner, phone }: { owner: boolean; phone: boolean }) {
  const KEY = "apartment.hinted";
  const [show, setShow] = useState(() => {
    try { return !localStorage.getItem(KEY) && !navigator.webdriver; } catch { return false; }
  });
  const close = useCallback(() => { setShow(false); try { localStorage.setItem(KEY, "1"); } catch { /* private */ } }, []);
  if (!show) return null;
  return (
    <Sheet title={owner ? "Welcome home 🏠" : "Welcome over 🏠"} onClose={close}>
      <div className="flex flex-col gap-2 text-[14px] leading-snug text-white/85">
        {owner ? (
          <>
            <p>This loft on the 30th floor of Vibe Lofts is yours. We moved some furniture in to get you started.</p>
            <p>🛋️ <b>Decorate</b> to drag things around, add from 40+ pieces, and change the walls, floor and view.</p>
            <p>🚶 <b>Hang out</b> to walk around ({phone ? "stick or tap the floor" : "WASD or tap the floor"}). Walk up to the TV, the lamps, the record player or the cat to use them.</p>
            <p>💌 <b>Invite</b> gives you a link. Friends who open it walk in through your front door.</p>
          </>
        ) : (
          <>
            <p>You're visiting a friend's loft. Walk around, flick on the record player, pet the cat, and wave.</p>
            <p>Want one of your own? Everybody gets one: tap <b>Share</b> and then <b>Go to my own loft</b>.</p>
          </>
        )}
        <button onClick={close} className="mt-2 rounded-full bg-[#ffcf6e] px-4 py-2 font-semibold text-[#2a1a08]">Let's go</button>
      </div>
    </Sheet>
  );
}

