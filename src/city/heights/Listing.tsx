/**
 * The Vibe Heights leasing board, as a real estate listing: a photo gallery
 * of the show home (real captures, `public/heights/listing/`), the price, the
 * facts, the features, the floor plan and the agent. Jack, Dec 5: buying a
 * place "should look like actual rental properties, a true listing".
 */
import { useEffect, useState } from "react";
import { LISTING_PHOTOS, TIERS, listingPhoto, type Tier } from "@/apartment/tiers";
import type { TierId } from "@/apartment/state";

export function Listing(props: {
  tier: Tier;
  owned(t: Tier): boolean;
  balance: number | null;
  busy: boolean;
  error: string | null;
  onPick(id: TierId): void;
  onBuy(): void;
  onTour(): void;
  onGoHome(): void;
  onClose(): void;
}) {
  const t = props.tier;
  const mine = props.owned(t);
  const [i, setI] = useState(0);
  const photos = LISTING_PHOTOS;
  useEffect(() => setI(0), [t.id]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setI((n) => (n + 1) % photos.length);
      else if (e.key === "ArrowLeft") setI((n) => (n + photos.length - 1) % photos.length);
      else if (e.key === "Escape") props.onClose();
      else return;
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [photos.length, props]);
  const short = props.balance != null && props.balance < t.price ? t.price - props.balance : 0;
  const ink = "#1d1a16";

  return (
    <div className="fixed inset-0 z-[88] flex items-stretch justify-center bg-black/55 sm:items-center sm:p-4" onPointerDown={(e) => { if (e.target === e.currentTarget) props.onClose(); }} style={{ fontFamily: "'DM Sans', system-ui, sans-serif" }} data-heights-keep>
      <div className="flex h-full w-full max-w-[1040px] flex-col overflow-hidden bg-[#fbf8f2] shadow-2xl sm:h-auto sm:max-h-[92vh] sm:rounded-[22px]" style={{ color: ink }}>
        {/* Brokerage bar */}
        <div className="flex items-center gap-3 border-b border-black/10 bg-white px-4 py-2.5">
          <div className="grid h-8 w-8 place-items-center rounded-md bg-[#1d1a16] text-[15px] font-bold text-[#d9b878]" style={{ fontFamily: "Georgia, serif" }}>V</div>
          <div className="hidden leading-tight sm:block">
            <div className="text-[13px] font-bold tracking-wide">VIBE HEIGHTS REALTY</div>
            <div className="text-[11px] text-black/50">Homes for sale in Vibe City</div>
          </div>
          <div className="ml-auto flex min-w-0 items-center gap-1 overflow-x-auto">
            {TIERS.map((x) => (
              <button key={x.id} onClick={() => props.onPick(x.id)} className={`whitespace-nowrap rounded-full px-3 py-1.5 text-[12px] font-semibold ${x.id === t.id ? "bg-[#1d1a16] text-white" : "bg-black/5 hover:bg-black/10"}`}>
                {x.name}
              </button>
            ))}
            <button onClick={props.onClose} className="ml-1 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-black/5 hover:bg-black/10" aria-label="Close">✕</button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          <div className="grid grid-cols-1 gap-0 md:grid-cols-[1.55fr_1fr]">
            {/* Gallery */}
            <div className="min-w-0 bg-black">
              <div className="relative aspect-[5/3] w-full overflow-hidden">
                <img key={`${t.id}-${i}`} src={listingPhoto(t.id, photos[i].key)} alt={photos[i].caption} className="h-full w-full object-cover" style={{ animation: "vh-fade .35s ease" }} />
                <div className="absolute left-3 top-3 flex gap-1.5">
                  <span className="rounded-md px-2 py-1 text-[11px] font-bold tracking-wider text-white" style={{ background: mine ? "#2f8f5b" : "#c23b2e" }}>{mine ? "OWNED" : "FOR SALE"}</span>
                  {!mine && <span className="rounded-md bg-white/90 px-2 py-1 text-[11px] font-bold tracking-wider">JUST LISTED</span>}
                </div>
                <button onClick={() => setI((n) => (n + photos.length - 1) % photos.length)} className="absolute left-2 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-lg shadow hover:bg-white" aria-label="Previous photo">‹</button>
                <button onClick={() => setI((n) => (n + 1) % photos.length)} className="absolute right-2 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-lg shadow hover:bg-white" aria-label="Next photo">›</button>
                <div className="absolute bottom-2 left-3 rounded-md bg-black/60 px-2 py-0.5 text-[12px] text-white">{photos[i].caption}</div>
                <div className="absolute bottom-2 right-3 rounded-md bg-black/60 px-2 py-0.5 text-[12px] text-white">{i + 1} / {photos.length}</div>
              </div>
              <div className="flex gap-1.5 overflow-x-auto bg-[#141210] p-2">
                {photos.map((p, n) => (
                  <button key={p.key} onClick={() => setI(n)} className={`h-14 w-[86px] shrink-0 overflow-hidden rounded-md ring-2 ${n === i ? "ring-[#d9b878]" : "ring-transparent opacity-70 hover:opacity-100"}`}>
                    <img src={listingPhoto(t.id, p.key)} alt="" className="h-full w-full object-cover" loading="lazy" />
                  </button>
                ))}
              </div>
            </div>

            {/* Facts and the buy box */}
            <div className="flex min-w-0 flex-col gap-3 p-5">
              <div>
                <div className="flex items-baseline gap-2">
                  <span className="text-[34px] font-bold leading-none tracking-tight">{t.price.toLocaleString()}</span>
                  <span className="text-[15px] font-semibold text-black/60">Vibey Coins 🪙</span>
                </div>
                <div className="mt-1 text-[13px] text-black/55">One payment, yours forever. No rent, no fees.</div>
              </div>
              <div className="grid grid-cols-4 overflow-hidden rounded-xl border border-black/10 bg-white text-center">
                <Fact n={String(t.beds)} l={t.beds === 1 ? "bed" : "beds"} />
                <Fact n={String(t.baths)} l={t.baths === 1 ? "bath" : "baths"} />
                <Fact n={String(t.area)} l="m²" />
                <Fact n={ordinal(t.floor)} l="floor" />
              </div>
              <div>
                <div className="text-[16px] font-semibold leading-snug" style={{ fontFamily: "Georgia, serif" }}>{t.headline}</div>
                <div className="mt-0.5 text-[12.5px] text-black/55">Unit {t.unit} · Vibe Heights · Block 5, Vibe City</div>
              </div>

              {mine ? (
                <button onClick={props.onGoHome} className="rounded-xl py-3 text-[15px] font-bold text-[#1d1a16] shadow" style={{ background: t.accent }}>🔑 Go home</button>
              ) : (
                <>
                  <button onClick={props.onBuy} disabled={props.busy} className="rounded-xl bg-[#1d1a16] py-3 text-[15px] font-bold text-white shadow-lg transition hover:bg-black disabled:opacity-60">
                    {props.busy ? "Signing the papers…" : `Buy now · ${t.price.toLocaleString()} 🪙`}
                  </button>
                  <button onClick={props.onTour} className="rounded-xl border border-black/15 bg-white py-2.5 text-[14px] font-semibold hover:bg-black/[0.03]">🚪 Tour the show home</button>
                  <div className="text-center text-[12px] text-black/55">
                    {props.balance == null ? " " : short > 0 ? `You have ${props.balance.toLocaleString()} 🪙, ${short.toLocaleString()} short. Coins come from pickups, quests and games all over the city.` : `You have ${props.balance.toLocaleString()} 🪙`}
                  </div>
                </>
              )}
              {props.error && <div className="rounded-lg bg-red-50 px-3 py-2 text-[12.5px] text-red-700 ring-1 ring-red-200">{props.error}</div>}

              {/* The agent */}
              <div className="mt-auto flex items-center gap-3 rounded-xl border border-black/10 bg-white p-3">
                <div className="grid h-11 w-11 place-items-center rounded-full bg-[#1d1a16] text-2xl">🐧</div>
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="text-[13px] font-semibold">Listed by Tux, Concierge</div>
                  <div className="text-[11.5px] text-black/50">Vibe Heights Realty · in the lobby, day and night</div>
                </div>
                <div className="text-right text-[11px] text-[#2f8f5b]">● Online</div>
              </div>
            </div>
          </div>

          {/* About, features, the plan */}
          <div className="grid grid-cols-1 gap-6 border-t border-black/10 p-5 md:grid-cols-[1.55fr_1fr]">
            <div className="min-w-0">
              <h3 className="mb-1.5 text-[15px] font-bold">About this home</h3>
              <p className="text-[13.5px] leading-relaxed text-black/75">{t.about}</p>
              <h3 className="mb-2 mt-5 text-[15px] font-bold">Features</h3>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {t.features.map(([e, f]) => (
                  <div key={f} className="flex items-center gap-2 rounded-lg bg-white px-2.5 py-2 text-[12.5px] ring-1 ring-black/5"><span className="text-base">{e}</span>{f}</div>
                ))}
              </div>
            </div>
            <div>
              <h3 className="mb-1.5 text-[15px] font-bold">Floor plan</h3>
              <button onClick={() => setI(photos.findIndex((p) => p.key === "5-plan"))} className="block w-full overflow-hidden rounded-xl ring-1 ring-black/10">
                <img src={listingPhoto(t.id, "5-plan")} alt={`${t.name} floor plan`} className="w-full" loading="lazy" />
              </button>
              <table className="mt-3 w-full text-[12.5px]">
                <tbody className="[&_td]:py-1 [&_td:first-child]:text-black/50">
                  <tr><td>Size</td><td className="text-right">{t.area} m² ({Math.round(t.area * 10.764).toLocaleString()} ft²)</td></tr>
                  <tr><td>Ceilings</td><td className="text-right">{t.ceiling} m</td></tr>
                  <tr><td>Floor</td><td className="text-right">{ordinal(t.floor)} of 40</td></tr>
                  <tr><td>Building</td><td className="text-right">Vibe Heights, 2026</td></tr>
                  <tr><td>Amenities</td><td className="text-right">Concierge, Sky Deck, hot tub</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
      <style>{"@keyframes vh-fade{from{opacity:.25}to{opacity:1}}"}</style>
    </div>
  );
}

function Fact({ n, l }: { n: string; l: string }) {
  return (
    <div className="border-r border-black/10 py-2 last:border-r-0">
      <div className="text-[17px] font-bold leading-tight">{n}</div>
      <div className="text-[11px] text-black/50">{l}</div>
    </div>
  );
}

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
