/**
 * The counter of a Vibe City mini shop (src/city/shops.ts): what is for
 * sale, what it does, and your ✦. Buying is the page's job; this only asks.
 */
import { useEffect } from "react";
import type { ShopDef, ShopItem } from "@/city/shops";

export function MiniShopPanel(props: {
  shop: ShopDef;
  balance: number;
  onBuy: (item: ShopItem) => void;
  onClose: () => void;
}) {
  const { shop, balance, onBuy, onClose } = props;
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  return (
    <div className="pointer-events-auto fixed left-1/2 top-1/2 z-[60] w-[min(92vw,380px)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-white/15 bg-slate-900/90 p-4 text-white shadow-2xl backdrop-blur-md">
      <div className="mb-1 flex items-center justify-between">
        <div className="text-lg font-semibold">
          {shop.emoji} {shop.name}
        </div>
        <button onClick={onClose} className="rounded-full px-2 text-white/70 hover:bg-white/10 hover:text-white" aria-label="Close shop">
          ✕
        </button>
      </div>
      <div className="mb-3 text-sm italic text-white/70">"{shop.hello}"</div>
      <div className="flex flex-col gap-2">
        {shop.items.map((it) => {
          const can = balance >= it.price;
          return (
            <button
              key={it.id}
              onClick={(e) => {
                onBuy(it);
                e.currentTarget.blur();
              }}
              className={`flex items-center gap-3 rounded-xl border px-3 py-2 text-left transition ${
                can ? "border-white/15 bg-white/5 hover:bg-white/15" : "border-white/5 bg-white/[0.02] opacity-60"
              }`}
            >
              <span className="text-2xl">{it.emoji}</span>
              <span className="flex-1">
                <span className="block text-sm font-medium">{it.name}</span>
                <span className="block text-xs text-white/65">{it.blurb}</span>
              </span>
              <span className="whitespace-nowrap rounded-full bg-amber-300/90 px-2 py-0.5 text-xs font-semibold text-slate-900">
                {it.price} ✦
              </span>
            </button>
          );
        })}
      </div>
      <div className="mt-3 text-right text-xs text-white/60">You have {Math.max(0, Math.round(balance))} ✦</div>
    </div>
  );
}
