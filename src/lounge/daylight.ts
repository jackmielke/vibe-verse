/**
 * The light you walk through between a photoreal room and the city: one warm
 * sheet over the whole page. It belongs to no component, because the room is
 * gone and the city has not drawn yet while it is at its brightest.
 */
let sheet: HTMLDivElement | null = null, timer = 0;

/** Fills the page with light, over `ms`. */
export function floodDaylight(ms: number, blue = 0): void {
  clearTimeout(timer); sheet?.remove();
  const el = document.createElement("div"); sheet = el; el.setAttribute("aria-hidden", "true"); el.dataset.daylight = "";
  el.style.cssText = `position:fixed;inset:0;z-index:2147483000;pointer-events:none;opacity:0;transition:opacity ${ms}ms cubic-bezier(.5,0,.9,.6);background:${blue > 0.5 ? "radial-gradient(circle at 50% 46%,#e9f1ff,#a9c2ea)" : "radial-gradient(circle at 50% 46%,#fffaf0,#ffe2b4)"}`;
  document.body.appendChild(el); void el.offsetWidth; el.style.opacity = "1";
  // Whatever happens on the other side, nobody is left staring at a blank page.
  timer = window.setTimeout(() => clearDaylight(600), ms + 6000);
}

/** Lets the eyes get used to it again. Does nothing if there is no light up. */
export function clearDaylight(ms: number): void {
  const el = sheet; if (!el) return; sheet = null; clearTimeout(timer);
  el.style.transition = `opacity ${ms}ms cubic-bezier(.2,.5,.4,1)`; el.style.opacity = "0"; window.setTimeout(() => el.remove(), ms + 60);
}
