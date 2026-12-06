/**
 * Mounted once, in App, outside every route: answers `openWhatsNew()` from
 * anywhere (the ✨ New chip, the front page box) with the sheet, over the page
 * you are on. The sheet's code is fetched on idle, so nobody pays for it up
 * front, and it is in hand before anybody asks.
 *
 * It is deliberately not `lazy()` + `<Suspense>`. A suspended lazy component
 * comes back on React's retry lane, and retry lanes never expire: while Vibe
 * City is loading it re-renders its 13,000-line page every frame, the retry
 * starves, and a tap on ✨ New during the loading screen showed nothing until
 * the city had finished (Jack, Dec 6 2026). Holding the loaded component in
 * state makes the open an ordinary update that lands on the next render.
 */
import { useEffect, useState, type ComponentType } from "react";
import { useLocation } from "react-router-dom";
import { onOpenWhatsNew } from "./index";

type Sheet = ComponentType<{ onClose: () => void }>;

let sheetPromise: Promise<Sheet> | null = null;
function loadSheet(): Promise<Sheet> {
  sheetPromise ??= import("./WhatsNewSheet").then((m) => m.default as Sheet);
  // A failed fetch (offline, a new deploy) may be retried by the next tap.
  sheetPromise.catch(() => {
    sheetPromise = null;
  });
  return sheetPromise;
}

export default function WhatsNewHost() {
  const [open, setOpen] = useState(false);
  const [Sheet, setSheet] = useState<Sheet | null>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    let alive = true;
    const take = () =>
      loadSheet().then(
        (S) => alive && setSheet(() => S),
        () => {},
      );
    // Fetch it while the page is quiet, so the first tap opens it at once.
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    const idle = w.requestIdleCallback
      ? w.requestIdleCallback(take, { timeout: 4000 })
      : window.setTimeout(take, 1500);
    const off = onOpenWhatsNew(() => {
      setOpen(true);
      take();
    });
    return () => {
      alive = false;
      off();
      if (w.requestIdleCallback && "cancelIdleCallback" in window) window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
    };
  }, []);
  // "Try it" takes you somewhere else; the sheet should not follow you there.
  useEffect(() => setOpen(false), [pathname]);

  if (!open || !Sheet || pathname === "/whats-new") return null;
  return <Sheet onClose={() => setOpen(false)} />;
}
