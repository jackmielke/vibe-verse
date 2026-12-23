/**
 * Mounted once in App: answers `openChat()` from anywhere (the profile menu,
 * a name in a world) with the Messages sheet over the page you are on. Same
 * shape as WhatsNewHost: the sheet is fetched on demand and held in state,
 * not lazy() + Suspense, so opening it mid-load in Vibe City is an ordinary
 * update.
 */
import { useEffect, useState, type ComponentType } from "react";
import { useLocation } from "react-router-dom";
import { onOpenChat } from "./api";

type Sheet = ComponentType<{ onClose: () => void; startWith?: string; startName?: string }>;

let sheetPromise: Promise<Sheet> | null = null;
function loadSheet(): Promise<Sheet> {
  sheetPromise ??= import("./ChatSheet").then((m) => m.default as Sheet);
  sheetPromise.catch(() => {
    sheetPromise = null;
  });
  return sheetPromise;
}

export default function ChatHost() {
  const [open, setOpen] = useState<{ with?: string; name?: string } | null>(null);
  const [Sheet, setSheet] = useState<Sheet | null>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    let alive = true;
    const off = onOpenChat((a) => {
      setOpen(a);
      loadSheet().then(
        (S) => alive && setSheet(() => S),
        () => {},
      );
    });
    return () => {
      alive = false;
      off();
    };
  }, []);
  useEffect(() => setOpen(null), [pathname]);

  if (!open || !Sheet || pathname === "/messages") return null;
  return <Sheet onClose={() => setOpen(null)} startWith={open.with} startName={open.name} />;
}
