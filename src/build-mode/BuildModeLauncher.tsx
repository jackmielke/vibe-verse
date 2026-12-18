/**
 * Build mode's owner: the panel, the builder check, the build polling and
 * Ctrl/Cmd+Shift+B, for builders (admins, plus anybody an admin added to the
 * builders list). Since Dec 4 the way in is the profile menu in the top
 * right (see `bridge.ts`); only pages with no top bar keep a corner button,
 * a glowing dot that slides open to "Ask Vibey" on hover.
 *
 * The panel itself is so everybody else pays for one function call
 * (and only when signed in) and not one byte of UI. The check here is a
 * courtesy; the lock is in `vibe-build`, which asks again every time.
 *
 * Opening has to feel instant (Jack, Dec 4: "it took forever"). So a
 * builder's browser fetches the panel's code while it is idle, again on
 * hover, and a click draws a shell straight away while anything left
 * arrives (`opening.ts` keeps the two slide-ins in step).
 */
import { Suspense, useCallback, useEffect, useState } from "react";
import { safeLazy } from "@/lib/safeLazy";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";

import { useVibeIdentity } from "@/hooks/use-vibe-identity";

import { LIVE_STATUSES, STATUS_CHANGED, buildStatus, listBuilds, scopeForPath, type Build } from "./api";
import { introStyle, markOpen } from "./opening";
import { onOpenRequest, publishBuildState, type OpenRequest } from "./bridge";
import { CHROMELESS_ROUTES } from "@/worlds/registry";

/**
 * Pages with no top bar, and so no profile menu: the full-screen worlds.
 * Only there does Ask Vibey keep a corner button, a quiet glowing dot.
 */
const NO_NAV = new Set([...CHROMELESS_ROUTES, "/beyond", "/live", "/chats"]);
import "./launcher.css";

let panelCode: Promise<typeof import("./BuildModePanel")> | null = null;
/** Fetch the panel's code once; every caller shares the one request. */
const loadPanel = () => (panelCode ??= import("./BuildModePanel").catch((e) => {
  panelCode = null;
  throw e;
}));
const BuildModePanel = safeLazy(loadPanel);

/**
 * What a click shows in the moment before the panel's code is in: the same
 * frame, title and slide, with the rows still settling. Usually on screen
 * for a frame or two, if at all.
 */
function PanelShell() {
  let mini = false;
  try {
    mini = localStorage.getItem("vibe.buildMode.layout") === "mini";
  } catch {
    /* default to the sidebar */
  }
  const [style] = useState(introStyle);
  const bar = (w: string, h = "h-3") => <div className={`${h} ${w} animate-pulse rounded bg-white/[0.07]`} />;
  if (mini) {
    return createPortal(
      <div
        className="vbm vbm-in fixed bottom-4 right-4 z-[9999] w-[min(320px,calc(100vw-2rem))] space-y-2 rounded-xl border border-white/10 bg-[#0b0d18]/90 p-3 text-white shadow-2xl backdrop-blur"
        style={style}
        aria-busy="true"
      >
        <div className="text-xs font-semibold text-white/80">Ask Vibey</div>
        <div className="h-[60px] rounded-md border border-white/15 bg-black/40" />
        {bar("w-full", "h-7")}
      </div>,
      document.body,
    );
  }
  return createPortal(
    <div
      className="vbp vbp-in fixed right-0 top-0 z-[9999] flex h-full w-full max-w-[380px] flex-col border-l border-white/10 bg-[#0b0d18] text-white"
      style={style}
      aria-busy="true"
    >
      <div className="border-b border-white/10 px-4 py-3">
        <div className="text-sm font-semibold">Ask Vibey</div>
        <div className="mt-1">{bar("w-28", "h-2.5")}</div>
      </div>
      <div className="space-y-3 border-b border-white/10 px-4 py-4">
        <div className="h-[100px] rounded-md border border-white/15 bg-black/40" />
        {bar("w-full", "h-8")}
        {bar("w-32", "h-7")}
        {bar("w-full", "h-9")}
      </div>
    </div>,
    document.body,
  );
}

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

export default function BuildModeLauncher() {
  const { pathname } = useLocation();
  const { user } = useVibeIdentity();
  const scope = scopeForPath(pathname);
  const devForce =
    import.meta.env.DEV && new URLSearchParams(window.location.search).has("buildmode");
  const [builder, setBuilder] = useState(false);
  const [admin, setAdmin] = useState(false);
  const [open, setOpen] = useState(false);
  // What the profile menu asked for when it opened the panel.
  const [request, setRequest] = useState<OpenRequest>({});
  // Dev only: `?buildmode=build` or `=live` shows that state for a capture.
  const [state, setState] = useState<LauncherState>(() => {
    const v = devForce ? new URLSearchParams(window.location.search).get("buildmode") : null;
    return v === "build" || v === "live" ? v : "idle";
  });
  const [since] = useState(() => Date.now());
  // Joining an event makes you a builder without signing in again.
  const [statusTick, setStatusTick] = useState(0);
  useEffect(() => {
    const on = () => setStatusTick((n) => n + 1);
    window.addEventListener(STATUS_CHANGED, on);
    return () => window.removeEventListener(STATUS_CHANGED, on);
  }, []);

  useEffect(() => {
    if (!user) {
      setBuilder(false);
      setAdmin(false);
      return;
    }
    let cancelled = false;
    buildStatus()
      .then((s) => {
        if (cancelled) return;
        setBuilder(!!(s.builder ?? s.admin));
        setAdmin(!!s.admin);
      })
      .catch(() => !cancelled && setBuilder(false));
    return () => {
      cancelled = true;
    };
  }, [user, statusTick]);

  const allowed = (builder || devForce) && !!scope;

  // A builder will open it sooner or later: fetch its code while the page is
  // idle, so the first click does not wait on the network.
  useEffect(() => {
    if (!allowed) return;
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    const go = () => void loadPanel().catch(() => {});
    if (w.requestIdleCallback) w.requestIdleCallback(go, { timeout: 4000 });
    else window.setTimeout(go, 2000);
  }, [allowed]);

  const corner = allowed && NO_NAV.has(pathname);
  // HUDs in the same corner step aside while the dot is there (.vbl-clear).
  useEffect(() => {
    if (!corner || open) return;
    const html = document.documentElement;
    html.classList.add("vbl-on");
    return () => html.classList.remove("vbl-on");
  }, [corner, open]);

  // Tell the profile menu whether to show the builder parts and the glow.
  useEffect(() => {
    publishBuildState({ allowed, admin: allowed && (admin || devForce), state });
  }, [allowed, admin, devForce, state]);

  // The profile menu opens the panel (Ask Vibey has no corner button now).
  useEffect(() => {
    if (!allowed) return;
    return onOpenRequest((req) => {
      if (document.pointerLockElement) document.exitPointerLock();
      if (state === "live") setState("idle");
      setRequest(req);
      markOpen();
      void loadPanel().catch(() => {});
      setOpen(true);
    });
  }, [allowed, state]);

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
        setRequest({});
        setOpen((o) => {
          if (!o) markOpen();
          return !o;
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [allowed]);

  if (!allowed || !scope) return null;

  return (
    <>
      {corner &&
        !open &&
        createPortal(
          <div className="vbl" data-s={state}>
            <button
              type="button"
              className="vbl-pill"
              onClick={() => {
                if (document.pointerLockElement) document.exitPointerLock();
                if (state === "live") setState("idle");
                setRequest({});
                markOpen();
                setOpen(true);
              }}
              onPointerEnter={() => void loadPanel().catch(() => {})}
              onFocus={() => void loadPanel().catch(() => {})}
              onPointerDown={(e) => e.stopPropagation()}
              title="Ask Vibey to change this world (Ctrl/Cmd+Shift+B)"
              aria-label={LABEL[state]}
            >
              <span className="vbl-ic vbl-dot" aria-hidden>
                <span className="vbl-dot-core" />
              </span>
              <span className="vbl-label">{LABEL[state]}</span>
            </button>
          </div>,
          document.body,
        )}
      {open && (
        <Suspense fallback={<PanelShell />}>
          <BuildModePanel
            key={`${request.tab ?? ""}|${request.prompt ?? ""}`}
            scope={scope}
            initialTab={request.tab}
            initialPrompt={request.prompt}
            onClose={() => {
              setOpen(false);
              setRequest({});
            }}
          />
        </Suspense>
      )}
    </>
  );
}
