/**
 * Mounted once, in App, outside every route: answers `openWhatsNew()` from
 * anywhere (the ✨ New chip, the front page box) with the sheet, over the page
 * you are on. The sheet itself is lazy, so nobody pays for it until they ask.
 */
import { Suspense, lazy, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { onOpenWhatsNew } from "./index";

const WhatsNewSheet = lazy(() => import("./WhatsNewSheet"));

export default function WhatsNewHost() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => onOpenWhatsNew(() => setOpen(true)), []);
  // "Try it" takes you somewhere else; the sheet should not follow you there.
  useEffect(() => setOpen(false), [pathname]);

  if (!open || pathname === "/whats-new") return null;
  return (
    <Suspense fallback={null}>
      <WhatsNewSheet onClose={() => setOpen(false)} />
    </Suspense>
  );
}
