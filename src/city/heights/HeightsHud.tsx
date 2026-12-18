/**
 * Vibe Heights' HUD: the E prompt, the elevator panel (which doubles as the
 * concierge's leasing board), the ride, and your home.
 *
 * Your home is the Vibe Lofts screen (`src/apartment/LoftScreen.tsx`)
 * loaded and mounted over the city only once the elevator doors open on your
 * floor, so the city never carries a home's furniture, textures or second
 * WebGL context until you are in one. While it is open the city is paused
 * (`onPause`), and when you leave it is disposed before the ride down.
 *
 * Homes are bought with Vibey Coins through `buy_cosmetic` (`home:studio`
 * and so on), like a hat or a character, so a home is yours on every device.
 * Anything you have not bought opens as a show home you can walk round.
 */
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { safeLazy } from "@/lib/safeLazy";
import { createPortal } from "react-dom";
import type * as THREE from "three";
import { buyCosmetic, getWardrobeState, owns, refreshWardrobe, subscribeWardrobe } from "@/lib/wardrobe";
import { useVibecoin } from "@/hooks/use-vibecoin";
import { TIERS, tierById, tierStarter, type Tier } from "@/apartment/tiers";
import { sizeRoomFor, type TierId } from "@/apartment/state";
import type { Boot } from "@/apartment/LoftScreen";
import type { Heights, HeightsSpot } from "./index";
import { DECK_Y, SHAFT, STOREY } from "./layout";
import { Listing } from "./Listing";
import { Celebration } from "./Celebration";

/** City.tsx: six renders of the real city from a height in the tower (see heightsCaptureRef). */
export type HeightsCapture = (y: number) => { faces: HTMLCanvasElement[]; look: "day" | "sunset" | "night" } | null;
/** Eye height on a floor of the tower. */
const floorEyeY = (floor: number) => SHAFT.y0 + (floor - 1) * STOREY + 1.6;

const LoftScreen = safeLazy(() => import("@/apartment/LoftScreen").then((m) => ({ default: m.Loft })));

type Dest = "lobby" | "deck" | TierId;

interface Ride { from: number; to: number; dest: Dest; t0: number; dur: number; down: boolean }

/** A tiny elevator chime, synthesised: no file to fetch. */
function ding(ctx: AudioContext | null) {
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    for (const [f, at] of [[1318.5, 0], [987.8, 0.18]] as Array<[number, number]>) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sine"; o.frequency.value = f;
      g.gain.setValueAtTime(0, now + at);
      g.gain.linearRampToValueAtTime(0.12, now + at + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0008, now + at + 1.4);
      o.connect(g).connect(ctx.destination);
      o.start(now + at); o.stop(now + at + 1.5);
    }
  } catch { /* audio is a nicety */ }
}

const floorOf = (d: Dest): number => (d === "lobby" ? 1 : d === "deck" ? 41 : tierById(d)?.floor ?? 1);
const label = (n: number) => (n >= 41 ? "R" : n <= 1 ? "L" : String(n));

export function HeightsHud(props: {
  heights: React.MutableRefObject<Heights | null>;
  player: React.MutableRefObject<THREE.Vector3 | null>;
  /** City.tsx calls this on E. Returns true if Vibe Heights took the key. */
  actRef: React.MutableRefObject<(() => boolean) | null>;
  captureRef?: React.MutableRefObject<HeightsCapture | null>;
  charId: string;
  name: string;
  isTouch: boolean;
  onPause(paused: boolean): void;
}) {
  const [near, setNear] = useState<{ spot: HeightsSpot; label: string; emoji: string } | null>(null);
  const [panel, setPanel] = useState<null | "lift" | "desk" | "deck">(null);
  const [ride, setRide] = useState<Ride | null>(null);
  const [home, setHome] = useState<{ tier: TierId; boot: Boot; tour: boolean; key: number; outside: ReturnType<HeightsCapture> } | null>(null);
  const [listing, setListing] = useState<TierId | null>(null);
  const [celebrate, setCelebrate] = useState<TierId | null>(null);
  const [busy, setBusy] = useState<TierId | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [, setOwnedTick] = useState(0);
  const coin = useVibecoin();
  const audio = useRef<AudioContext | null>(null);
  const homeRef = useRef(home);
  homeRef.current = home;

  // Who owns what: the wardrobe is the authority, refreshed when we first need it.
  useEffect(() => subscribeWardrobe(() => setOwnedTick((n) => n + 1)), []);
  const owned = (t: Tier) => owns("home", t.id, t.price);

  // Poll what is in reach (cheap: a few distance checks).
  useEffect(() => {
    let id = 0;
    let last = "";
    const tick = () => {
      const h = props.heights.current, p = props.player.current;
      const n = h && p && !ride && !homeRef.current ? h.near(p) : null;
      const k = n ? n.spot : "";
      if (k !== last) { last = k; setNear(n); if (!n) setPanel(null); }
      id = window.setTimeout(tick, 200);
    };
    tick();
    return () => window.clearTimeout(id);
  }, [props.heights, props.player, ride]);

  const open = useCallback((spot: HeightsSpot) => {
    setErr(null);
    if (spot === "desk") setListing("penthouse");
    else setPanel(spot);
    if (getWardrobeState().stale || !getWardrobeState().owned.length) void refreshWardrobe();
    try {
      audio.current ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      void audio.current.resume();
    } catch { /* no audio */ }
  }, []);

  // E: open the panel at the elevator or the desk, or close it.
  useEffect(() => {
    props.actRef.current = () => {
      if (ride || homeRef.current) return false;
      if (listing) { setListing(null); return true; }
      if (panel) { setPanel(null); return true; }
      if (!near) return false;
      open(near.spot);
      return true;
    };
    return () => { props.actRef.current = null; };
  }, [props.actRef, near, panel, ride, open, listing]);

  // Escape closes the panel.
  useEffect(() => {
    if (!panel) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setPanel(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panel]);

  /* ---------------- the ride ---------------- */
  const startRide = (dest: Dest, from: number) => {
    const to = floorOf(dest);
    const dur = Math.min(4.2, 2.2 + Math.abs(to - from) * 0.045);
    setRide({ from, to, dest, t0: performance.now(), dur, down: to < from });
  };

  const go = (dest: Dest, anywhere = false) => {
    const h = props.heights.current, p = props.player.current;
    if (!h || !p) return;
    setPanel(null);
    setListing(null);
    setErr(null);
    if (!h.board(p, anywhere)) return;
    const from = p.y > DECK_Y - 2 ? 41 : 1;
    if (from === floorOf(dest)) { h.arrive(dest === "deck" ? "deck" : "lobby"); return; }
    startRide(dest, from);
  };

  // The ride's end: open a home, or let you out at the lobby or the deck.
  useEffect(() => {
    if (!ride) return;
    const id = window.setTimeout(() => {
      ding(audio.current);
      const dest = ride.dest;
      if (dest === "lobby" || dest === "deck") {
        props.heights.current?.arrive(dest);
        props.onPause(false);
        setRide(null);
        return;
      }
      const tier = tierById(dest)!;
      void enterHome(tier, !owned(tier)).then(() => setRide(null));
    }, ride.dur * 1000);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ride]);

  async function enterHome(tier: Tier, tour: boolean) {
    const store = await import("@/apartment/store");
    const first = (props.name || "").trim().split(/\s+/)[0];
    const defaultName = first && first.toLowerCase() !== "guest" ? `${first}'s ${tier.name}` : `My ${tier.name}`;
    // The real city outside the window, from this floor (taken before the city pauses).
    let outside: ReturnType<HeightsCapture> = null;
    try { outside = props.captureRef?.current?.(floorEyeY(tier.floor)) ?? null; } catch { outside = null; }
    let boot: Boot;
    if (tour) {
      boot = { apt: tierStarter(tier.id, `${tier.name} show home`), aptId: `show${tier.id}`, owner: false, stale: false, waiting: false };
    } else {
      let apt = store.loadMineOrNull(tier.id);
      if (!apt) {
        apt = await store.loadAccountLoft(tier.id);
        if (apt) store.saveMine(apt, tier.id);
      }
      apt ??= tierStarter(tier.id, defaultName);
      sizeRoomFor(tier.id);
      boot = { apt, aptId: store.myAptId(tier.id), owner: true, stale: false, waiting: false };
    }
    props.onPause(true);
    setHome({ tier: tier.id, boot, tour, key: Date.now(), outside });
  }

  const leaveHome = useCallback(() => {
    const h = homeRef.current;
    if (!h) return;
    setHome(null);
    sizeRoomFor("loft");
    startRide("lobby", tierById(h.tier)?.floor ?? 30);
  }, []);

  /* ---------------- buying ---------------- */
  const buy = async (t: Tier) => {
    setBusy(t.id);
    setErr(null);
    try {
      await buyCosmetic("home", t.id);
      setBusy(null);
      setListing(null);
      setPanel(null);
      setCelebrate(t.id);
    } catch (e) {
      setBusy(null);
      const m = (e as Error).message || "";
      const poor = /not enough vibe \(have (\d+), need (\d+)\)/i.exec(m);
      setErr(poor ? `You have ${poor[1]} coins and the ${t.name} is ${poor[2]}. Coins come from coin pickups, quests and games all over the city.` : /already own/i.test(m) ? "It's already yours." : m || "Something went wrong. Try again in a moment.");
      if (/already own/i.test(m)) void refreshWardrobe();
    }
  };

  // Scripts: scripts/city-heights.mjs drives the elevator through this.
  const goRef = useRef(go);
  goRef.current = go;
  useEffect(() => {
    (window as unknown as { __cityHeights: unknown }).__cityHeights = {
      near: () => { const h = props.heights.current, p = props.player.current; return h && p ? h.near(p) : null; },
      open: (s: HeightsSpot) => open(s),
      go: (d: Dest) => goRef.current(d),
      leave: () => leaveHome(),
      listing: (id: TierId | null) => setListing(id),
      celebrate: (id: TierId | null) => setCelebrate(id),
      state: () => ({ panel, listing, celebrate, outside: !!home?.outside, ride: ride?.dest ?? null, home: home ? { tier: home.tier, tour: home.tour } : null, holding: props.heights.current?.holding() ?? false }),
    };
  });

  // At home, hide the city's HUD underneath (the loft screen has its own).
  useEffect(() => {
    document.body.classList.toggle("vibe-heights-home", !!home);
    return () => document.body.classList.remove("vibe-heights-home");
  }, [home]);

  /* ---------------- render ---------------- */
  const prompt = near && !panel && !ride && !home;
  const balance = coin.balance;

  return createPortal(
    <>
      {prompt && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[150px] z-[45] flex justify-center sm:bottom-[120px]" data-circus-keep>
          <button onClick={() => open(near.spot)} className="pointer-events-auto flex items-center gap-2 rounded-full bg-[#15120e]/85 px-4 py-2 text-sm font-semibold text-[#f3e4c2] shadow-2xl ring-1 ring-[#c9a45c]/50 backdrop-blur-md">
            {props.isTouch ? <span>👆</span> : <kbd className="rounded bg-[#c9a45c] px-1.5 py-0.5 text-[11px] text-[#15120e]">E</kbd>}
            <span>{near.emoji} {near.label}</span>
          </button>
        </div>
      )}

      {panel && !ride && !home && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/35 p-3 sm:items-center" onPointerDown={(e) => { if (e.target === e.currentTarget) setPanel(null); }} style={{ fontFamily: "'DM Sans', system-ui, sans-serif" }}>
          <div className="w-full max-w-[520px] overflow-hidden rounded-[28px] bg-[#16130f]/95 text-[#f3e9d6] shadow-2xl ring-1 ring-[#c9a45c]/40 backdrop-blur-xl">
            <div className="flex items-center justify-between border-b border-[#c9a45c]/25 px-5 py-3.5">
              <div>
                <div className="text-[11px] uppercase tracking-[0.25em] text-[#c9a45c]">Vibe Heights</div>
                <div className="text-lg font-semibold" style={{ fontFamily: "Georgia, serif" }}>{panel === "desk" ? "Concierge · homes for sale" : "Where to?"}</div>
              </div>
              <div className="flex items-center gap-2">
                {balance != null && <span className="rounded-full bg-white/10 px-2.5 py-1 text-[12px]">🪙 {balance.toLocaleString()}</span>}
                <button onClick={() => setPanel(null)} className="grid h-8 w-8 place-items-center rounded-full bg-white/10 hover:bg-white/20" aria-label="Close">✕</button>
              </div>
            </div>
            <div className="flex flex-col gap-2 p-3">
              {panel !== "desk" && (
                <FloorRow n="R" title="Sky Deck" sub="Hot tub, loungers and the whole city. Open to everybody." accent="#9fe3ff" onGo={() => go("deck")} here={panel === "deck"} />
              )}
              {TIERS.slice().reverse().map((t) => {
                const mine = owned(t);
                return (
                  <div key={t.id} className="flex items-center gap-3 rounded-2xl bg-white/[0.05] p-3 ring-1 ring-white/5">
                    <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-[13px] font-bold text-[#16130f]" style={{ background: t.accent }}>{t.floor}</div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        <span className="text-[15px] font-semibold">{t.emoji} {t.name}</span>
                        <span className="text-[11px] text-white/45">{t.area} m²</span>
                        {mine && <span className="rounded-full bg-[#7cf3a0]/20 px-2 py-0.5 text-[10px] font-semibold text-[#9ff7bb]">YOURS</span>}
                      </div>
                      <div className="text-[12px] leading-snug text-white/60">{t.blurb}</div>
                    </div>
                    <div className="flex shrink-0 flex-col items-stretch gap-1.5">
                      {mine ? (
                        <button onClick={() => go(t.id)} className="rounded-full px-3.5 py-1.5 text-[13px] font-semibold text-[#16130f]" style={{ background: t.accent }}>Go home</button>
                      ) : (
                        <>
                          <button onClick={() => { setPanel(null); setListing(t.id); }} className="rounded-full px-3.5 py-1.5 text-[13px] font-semibold text-[#16130f]" style={{ background: t.accent }}>
                            {t.price.toLocaleString()} 🪙
                          </button>
                          <button onClick={() => go(t.id)} className="rounded-full bg-white/10 px-3 py-1 text-[12px] hover:bg-white/20">Tour</button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
              {panel === "deck" && <FloorRow n="L" title="Lobby" sub="Back down to the street." accent="#e9d5a6" onGo={() => go("lobby")} />}
              {err && <div className="rounded-xl bg-red-500/15 px-3 py-2 text-[12.5px] text-red-200">{err}</div>}
              {panel === "desk" && (
                <div className="px-1 pt-1 text-[12px] text-white/50">Buy a home once and it's yours on every device. Decorate it, invite friends by link, and come back any time by the elevator. Your Loft is the same home as /apartment.</div>
              )}
            </div>
          </div>
        </div>
      )}

      {ride && <RideScreen ride={ride} />}

      {listing && !ride && (
        <Listing
          tier={tierById(listing)!}
          owned={owned}
          balance={balance}
          busy={busy === listing}
          error={err}
          onPick={(id) => { setErr(null); setListing(id); }}
          onBuy={() => void buy(tierById(listing)!)}
          onTour={() => { if (homeRef.current?.tier === listing) setListing(null); else go(listing, true); }}
          onGoHome={() => go(listing, true)}
          onClose={() => { setListing(null); setErr(null); }}
        />
      )}

      {celebrate && (
        <Celebration
          tier={tierById(celebrate)!}
          name={props.name}
          balance={balance}
          onLater={() => setCelebrate(null)}
          onMoveIn={() => {
            const t = tierById(celebrate)!;
            setCelebrate(null);
            if (homeRef.current) {
              // Bought from inside the show home: the decor becomes yours on the spot.
              setHome(null);
              void enterHome(t, false);
            } else go(t.id, true);
          }}
        />
      )}

      {home && (
        <div className="fixed inset-0 z-[80]" data-heights-keep>
          <Suspense fallback={<div className="absolute inset-0 bg-[#120f0c]" />}>
            <LoftScreen
              key={home.key}
              boot={home.boot}
              myName={(props.name || "Guest").slice(0, 16)}
              charId={props.charId}
              heights={{
                tier: home.tier,
                onLeave: leaveHome,
                tour: home.tour ? { price: tierById(home.tier)!.price, signedIn: true, busy: busy === home.tier, error: err, onBuy: () => void buy(tierById(home.tier)!) } : undefined,
                outside: home.outside,
                onListing: () => setListing(home.tier),
              }}
            />
          </Suspense>
        </div>
      )}
    </>,
    document.body,
  );
}

function FloorRow({ n, title, sub, accent, onGo, here }: { n: string; title: string; sub: string; accent: string; onGo(): void; here?: boolean }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-white/[0.05] p-3 ring-1 ring-white/5">
      <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-[15px] font-bold text-[#16130f]" style={{ background: accent }}>{n}</div>
      <div className="min-w-0 flex-1">
        <div className="text-[15px] font-semibold">{title}</div>
        <div className="text-[12px] leading-snug text-white/60">{sub}</div>
      </div>
      {!here && <button onClick={onGo} className="shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-semibold text-[#16130f]" style={{ background: accent }}>Go</button>}
    </div>
  );
}

/** Inside the car: the doors close, the counter runs, the doors open. */
function RideScreen({ ride }: { ride: Ride }) {
  const [now, setNow] = useState(performance.now());
  useEffect(() => {
    let id = 0;
    const f = () => { setNow(performance.now()); id = requestAnimationFrame(f); };
    id = requestAnimationFrame(f);
    return () => cancelAnimationFrame(id);
  }, []);
  const t = Math.min(1, (now - ride.t0) / (ride.dur * 1000));
  // Doors: shut over the first 18%, open over the last 12%.
  const shut = t < 0.18 ? t / 0.18 : t > 0.88 ? 1 - (t - 0.88) / 0.12 : 1;
  const ease = (x: number) => x * x * (3 - 2 * x);
  const travel = ease(Math.min(1, Math.max(0, (t - 0.16) / 0.7)));
  const floor = Math.round(ride.from + (ride.to - ride.from) * travel);
  const leaf = 50 * ease(shut);
  return (
    <div className="fixed inset-0 z-[85] overflow-hidden" style={{ fontFamily: "Georgia, serif" }} data-circus-keep data-heights-keep>
      {/* The car beyond the doors fades as they close and comes back as they open. */}
      <div className="absolute inset-0" style={{ background: "radial-gradient(ellipse at 50% 30%, #3a2a1c 0%, #120d09 70%)", opacity: Math.min(1, shut * 1.4) }} />
      <div className="absolute inset-y-0 left-0" style={{ width: `${leaf}%`, background: "linear-gradient(90deg, #8e6f3e, #d9b878 55%, #a9874b)", boxShadow: "inset -6px 0 12px rgba(0,0,0,0.35)" }} />
      <div className="absolute inset-y-0 right-0" style={{ width: `${leaf}%`, background: "linear-gradient(270deg, #8e6f3e, #d9b878 55%, #a9874b)", boxShadow: "inset 6px 0 12px rgba(0,0,0,0.35)" }} />
      <div className="absolute inset-x-0 top-[12%] flex justify-center" style={{ opacity: shut }}>
        <div className="flex items-center gap-4 rounded-2xl bg-[#0b0907] px-6 py-3 shadow-2xl ring-2 ring-[#c9a45c]/60">
          <span className="text-2xl text-[#ffb347]" style={{ opacity: ride.down ? 0.25 : 1 }}>▲</span>
          <span className="min-w-[3ch] text-center font-mono text-5xl font-bold text-[#ffb347]" style={{ textShadow: "0 0 18px rgba(255,179,71,0.6)" }}>{label(floor)}</span>
          <span className="text-2xl text-[#ffb347]" style={{ opacity: ride.down ? 1 : 0.25 }}>▼</span>
        </div>
      </div>
      <div className="absolute inset-x-0 bottom-[14%] text-center text-[13px] uppercase tracking-[0.3em] text-[#3a2a14]" style={{ opacity: shut > 0.9 ? 0.8 : 0 }}>Vibe Heights</div>
    </div>
  );
}
