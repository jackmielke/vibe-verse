/**
 * Vibe Airport's duty-free counter, as one more mini shop (see city/shops):
 * the page owns the ✦, the shop system owns what an item does.
 */
import * as THREE from "three";
import type { ShopDef } from "@/city/shops";
import { DUTY_FREE_AT, GY } from "./layout";

export function dutyFreeShop(): ShopDef {
  return {
    id: "duty-free",
    name: "Vibe Duty Free",
    emoji: "🛍️",
    hello: "Tax free, vibe full. The chocolate bar is bigger than it looks, and it looks huge.",
    at: new THREE.Vector3(DUTY_FREE_AT.x - 1.4, GY, DUTY_FREE_AT.z),
    reach: 3.2,
    items: [
      { id: "df-choco", name: "Mega Choco Bar", emoji: "🍫", price: 9, blurb: "Triangular, enormous, legally a carry-on. Run faster for 45 seconds.", effect: { kind: "speed", secs: 45 } },
      { id: "df-perfume", name: "Eau de Vibe", emoji: "🧴", price: 14, blurb: "Notes of jet fuel and victory. Jump higher for 45 seconds.", effect: { kind: "jump", secs: 45 } },
      { id: "df-pretzel", name: "Airport Pretzel", emoji: "🥨", price: 5, blurb: "Costs more than a pretzel should. Run faster for 30 seconds.", effect: { kind: "speed", secs: 30 } },
      { id: "df-balloon-plane", name: "Vibe Air Balloon", emoji: "🎈", price: 12, blurb: "Purple, like the planes. Floats over your head everywhere you go.", effect: { kind: "balloon", color: 0x6a3fd8 } },
      { id: "df-balloon-teal", name: "Window Seat Balloon", emoji: "🎈", price: 12, blurb: "Teal, for people who always want the window.", effect: { kind: "balloon", color: 0x19c3c8 } },
      { id: "df-gold", name: "First Class Balloon", emoji: "✨", price: 25, blurb: "Solid gold, or at least gold coloured. Everybody will know.", effect: { kind: "balloon", color: 0xffc93c } },
    ],
  };
}
