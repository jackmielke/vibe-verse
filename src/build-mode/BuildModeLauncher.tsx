/**
 * The way into Build mode: a sparkle in a small glass circle in the bottom
 * right of every page, for builders (admins, plus anybody an admin added to
 * the builders list). It slides open to "Ask Vibey" on hover, and stays open
 * with a progress ring while a build runs, then says when it is live.
 *
 * The panel itself is lazy, so everybody else pays for one function call
 * (and only when signed in) and not one byte of UI. The check here is a
 * courtesy; the lock is in `vibe-build`, which asks again every time.
 */
import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";

import { useVibeIdentity } from "@/hooks/use-vibe-identity";

import { LIVE_STATUSES, buildStatus, listBuilds, scopeForPath, type Build } from "./api";
import { LookGlyph, useLook, type Look } from "./looks";
import "./launcher.css";

const BuildModePanel = lazy(() => import("./BuildModePanel"));

/**
 * There used to be a × that hid the sparkle for the tab, and nobody who
 * clicked it (by accident, mostly) knew how to get it back. It is gone, and
 * this clears what it left behind.
 */
try {
  sessionStorage.removeItem("vibe.buildMode.launcherHidden");
} catch {
  /* private mode */
}

export type LauncherState = "idle" | "build" | "live";

function launcherState(builds: Build[], since: number): LauncherState {
  if (builds.some((b) => LIVE_STATUSES.includes(b.status))) return "build";
  if (builds.some((b) => b.status === "shipped" && Date.parse(b.updated_at) > since)) return "live";
  return "idle";
}

const LABEL: Record<LauncherState, string> = {
  idle: "Ask Vibey",
  build: "Building your idea",
  live: "It's live! Take a look",
};

/**
 * Vibey's face in the corner, in whichever look this device picked. While a
 * build runs an amber ring travels round it; the pill slides open to say
 * what is going on.
 */
function Face({ look }: { look: Look }) {
  return (
    <span className="vbl-ic" data-look={look} aria-hidden>
      <svg className="vbl-ring" viewBox="0 0 36 36">
        <circle cx="18" cy="18" r="17" fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="2" />
        <circle className="vbl-arc" cx="18" cy="18" r="17" fill="none" stroke="#ffc75e" strokeWidth="2" strokeLinecap="round" strokeDasharray="107" />
      </svg>
      <LookGlyph look={look} />
    </span>
  );
}

export default function BuildModeLauncher() {
  const { pathname } = useLocation();
  const { user } = useVibeIdentity();
  const look = useLook();
  const scope = scopeForPath(pathname);
  const devForce =
    import.meta.env.DEV && new URLSearchParams(window.location.search).has("buildmode");
  const [builder, setBuilder] = useState(false);
  const [open, setOpen] = useState(false);
  // Dev only: `?buildmode=build` or `=live` shows that state for a capture.
  const [state, setState] = useState<LauncherState>(() => {
    const v = devForce ? new URLSearchParams(window.location.search).get("buildmode") : null;
    return v === "build" || v === "live" ? v : "idle";
  });
  const [since] = useState(() => Date.now());

  useEffect(() => {
    if (!user) {
      setBuilder(false);
      return;
    }
    let cancelled = false;
    buildStatus()
      .then((s) => !cancelled && setBuilder(!!(s.builder ?? s.admin)))
      .catch(() => !cancelled && setBuilder(false));
    return () => {
      cancelled = true;
    };
  }, [user]);

  const allowed = (builder || devForce) && !!scope;

  // On arriving at a page the pill shows its words for a few seconds, so
  // nobody has to discover a small circle by hovering it.
  const [peeking, setPeeking] = useState(true);
  useEffect(() => {
    setPeeking(true);
    const t = window.setTimeout(() => setPeeking(false), 4000);
    return () => window.clearTimeout(t);
  }, [pathname]);

  // While the panel is shut, keep an eye on the latest builds (anybody's:
  // the verse changing is worth a glance) so the sparkle
  // can say "building" and "done". Slow when nothing is happening.
  const peek = useCallback(async () => {
    try {
      const { builds } = await listBuilds(3);
      setState(launcherState(builds, since));
    } catch {
      /* the pill just stays idle */
    }
  }, [since]);
  useEffect(() => {
    if (!allowed || open || devForce) return;
    void peek();
    const t = window.setInterval(() => void peek(), state === "build" ? 15000 : 60000);
    return () => window.clearInterval(t);
  }, [allowed, open, devForce, peek, state]);

  // Ctrl/Cmd+Shift+B toggles it, so it can be opened mid-flight.
  useEffect(() => {
    if (!allowed) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "b") {
        e.preventDefault();
        if (document.pointerLockElement) document.exitPointerLock();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [allowed]);

  if (!allowed || !scope) return null;

  return (
    <>
      {!open &&
        createPortal(
          <div className="vbl" data-s={state} data-peek={peeking ? "" : undefined}>
            <button
              type="button"
              className="vbl-pill"
              onClick={() => {
                if (document.pointerLockElement) document.exitPointerLock();
                if (state === "live") setState("idle");
                setOpen(true);
              }}
              onPointerDown={(e) => e.stopPropagation()}
              title="Ask Vibey to change this world (Ctrl/Cmd+Shift+B)"
              aria-label={LABEL[state]}
            >
              <Face look={look} />
              <span className="vbl-label">{LABEL[state]}</span>
            </button>
          </div>,
          document.body,
        )}
      {open && (
        <Suspense fallback={null}>
          <BuildModePanel scope={scope} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}
