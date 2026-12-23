/**
 * Build mode: type what you want changed about the world you are standing in.
 *
 * A prompt goes to `vibe-build`, which dispatches a Claude Code agent in
 * GitHub Actions. The agent may only touch this world's files, and the change
 * lands on main only after typecheck and build pass. With "Ship to main" off
 * it waits on its branch for a press of Ship it instead.
 *
 * Fast is Sonnet with a short leash; Smart is Opus with room to read around
 * and check its work. Both go through the same fence and the same checks.
 */
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { safeLazy } from "@/lib/safeLazy";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";

import {
  addBuilder,
  listBuilders,
  removeBuilder,
  whereAmI,
  type Builder,
  LIVE_STATUSES,
  buildStatus,
  createBuild,
  discardBuild,
  cancelBuild,
  listBuilds,
  cachedBuilds,
  cachedStatus,
  retryBuild,
  undoBuild,
  shipBuild,
  askVibey,
  type AskTurn,
  type Credits,
  type Build,
  type BuildBilling,
  type BuildMode,
  type BuildScope,
} from "./api";
import { dictationSupported, say, useDictation } from "./voice";
import { imagesIn, MAX_PHOTOS, shrinkPhoto, type Photo } from "./photos";
import { grabScreen, lookAround, routeWithSpot } from "./look";
import { onSpot, readSpot } from "@/lib/vibeSpot";
import { LookFace, LookPicker, lookName } from "./LookPicker";
import { useLook } from "./looks";
import { introStyle, sinceOpen } from "./opening";
import WhatsNewList from "@/whatsnew/WhatsNewList";
import DailyReport from "./DailyReport";
import ThingMaker from "./ThingMaker";
/** The QR encoder is only worth downloading for the admin who opens it. */
const InviteTab = safeLazy(() => import("./InviteTab"));
import BuildFeed, { Choices } from "./BuildFeed";
import { WHATS_NEW, markAllSeen } from "@/whatsnew";

const STATUS_LABEL: Record<Build["status"], string> = {
  queued: "Queued",
  running: "Building",
  shipped: "Live on main",
  ready: "Waiting to ship",
  failed: "Failed",
  nochange: "No change",
  discarded: "Thrown away",
  question: "Has a question",
};

const STATUS_TONE: Record<Build["status"], string> = {
  queued: "bg-white/10 text-white/70",
  running: "bg-amber-400/20 text-amber-200",
  shipped: "bg-emerald-400/20 text-emerald-200",
  ready: "bg-sky-400/20 text-sky-200",
  failed: "bg-rose-400/20 text-rose-200",
  nochange: "bg-white/10 text-white/60",
  discarded: "bg-white/5 text-white/40",
  question: "bg-sky-300/20 text-sky-100",
};

const MODE_KEY = "vibe.buildMode.mode";
const SHIP_KEY = "vibe.buildMode.ship";
const SHOT_KEY = "vibe.buildMode.screenshot";
const BILLING_KEY = "vibe.buildMode.billing";
const UNLIMITED_KEY = "vibe.buildMode.unlimited";
const LAYOUT_KEY = "vibe.buildMode.layout";
const TAB_KEY = "vibe.buildMode.tab";
/** What's New entries already shown inside build mode, by id. */
const NEWS_KEY = "vibe.buildMode.newsSeen";

type PanelTab = "history" | "news" | "builders" | "daily" | "invite";

/**
 * What's New entries this device has not seen in build mode yet. Kept apart
 * from the site-wide badge, so reading the changelog on the front page does
 * not hide what changed from the panel. A first ever open counts the latest
 * day only, not the whole back catalogue.
 */
function freshNews(): Set<string> {
  let seen: Set<string> | null = null;
  try {
    const raw = localStorage.getItem(NEWS_KEY);
    const v = raw ? JSON.parse(raw) : null;
    if (Array.isArray(v)) seen = new Set(v.map(String));
  } catch {
    /* treat as a first visit */
  }
  if (!seen) {
    const latest = WHATS_NEW[0]?.date;
    return new Set(WHATS_NEW.filter((e) => e.date === latest).map((e) => e.id));
  }
  return new Set(WHATS_NEW.filter((e) => !seen!.has(e.id)).map((e) => e.id));
}

/** Width of the docked sidebar; the world shrinks by exactly this. */
const DOCK_W = 380;
/** Matches the exit animations in launcher.css. */
const LEAVE_MS = 320;
/** The sidebar's slide-in (launcher.css, vbp-in); the world narrows after it. */
const SLIDE_MS = 300;
/** Below this the world would be too narrow to play beside a sidebar. */
const DOCK_MIN_VIEWPORT = 820;

export type BuildLayout = "dock" | "mini";

function readPref(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}
function writePref(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* a preference, not state */
  }
}

function ago(iso: string): string {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

/** Keys typed into the panel must not walk, jump or fire in the world. */
const swallow = (e: React.SyntheticEvent) => e.stopPropagation();

export default function BuildModePanel({
  scope,
  onClose,
  initialTab,
  initialPrompt,
}: {
  scope: BuildScope;
  onClose: () => void;
  /** Which tab to open on, when the profile menu asked for one. */
  initialTab?: PanelTab;
  /** What the visitor already typed into the menu's Ask Vibey box. */
  initialPrompt?: string;
}) {
  const location = useLocation();
  const look = useLook();
  /**
   * Leaving plays the exit (the sidebar glides out, the world widens back)
   * before the panel unmounts, so closing is as smooth as opening.
   */
  const [leaving, setLeaving] = useState(false);
  const leave = useCallback(() => {
    if (leaving) return;
    setLeaving(true);
    // The world widens back in one step and the sidebar slides off over it.
    const html = document.documentElement;
    if (html.classList.contains("vb-docked")) {
      html.classList.remove("vb-docked");
      html.style.removeProperty("--vb-dock");
      window.dispatchEvent(new Event("resize"));
    }
    window.setTimeout(onClose, LEAVE_MS);
  }, [leaving, onClose]);
  const [prompt, setPrompt] = useState(initialPrompt ?? "");
  const [mode, setMode] = useState<BuildMode>(() =>
    readPref(MODE_KEY, "fast") === "smart" ? "smart" : "fast",
  );
  const [ship, setShip] = useState(() => readPref(SHIP_KEY, "true") !== "false");
  const [billing, setBilling] = useState<BuildBilling>(() =>
    readPref(BILLING_KEY, "api") === "plan" ? "plan" : "api",
  );
  const [layout, setLayoutState] = useState<BuildLayout>(() =>
    readPref(LAYOUT_KEY, "dock") === "mini" ? "mini" : "dock",
  );
  const setLayout = (l: BuildLayout) => {
    setLayoutState(l);
    writePref(LAYOUT_KEY, l);
  };
  /**
   * The lower half of the sidebar: your builds, or What's New. It opens on
   * What's New whenever something has shipped since you were last in here,
   * and on whichever you left it on otherwise.
   */
  const [news] = useState(freshNews);
  const [tab, setTabState] = useState<PanelTab>(() =>
    initialTab ?? (news.size > 0 ? "news" : readPref(TAB_KEY, "history") === "news" ? "news" : "history"),
  );
  const setTab = (t: PanelTab) => {
    setTabState(t);
    writePref(TAB_KEY, t);
  };
  const [newsRead, setNewsRead] = useState(false);
  useEffect(() => {
    if (tab !== "news" || layout !== "dock") return;
    writePref(NEWS_KEY, JSON.stringify(WHATS_NEW.map((e) => e.id)));
    markAllSeen();
    setNewsRead(true);
  }, [tab, layout]);
  const unreadNews = newsRead ? 0 : news.size;
  const [wide, setWide] = useState(() => window.innerWidth >= DOCK_MIN_VIEWPORT);
  useEffect(() => {
    const onResize = () => setWide(window.innerWidth >= DOCK_MIN_VIEWPORT);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  /**
   * Docked, the page itself gets narrower instead of being covered. The class
   * on <html> pins #root to the left of the sidebar, and its transform makes
   * #root the containing block for every `position: fixed` inside it, so a
   * world's HUD and canvas all land in the narrower box without any world
   * knowing build mode exists. Canvases resize through their own observers.
   * On a phone there is no room for both, so the sidebar overlays as before.
   */
  const docked = layout === "dock" && wide;
  useEffect(() => {
    if (!docked) return;
    // The sidebar slides in over the world, and only once it has landed does
    // the world narrow, in a single step. Easing the world's width instead
    // resized Vibe City's canvas and every render target behind it on each
    // frame of the slide, which is what made opening feel like it hung.
    const html = document.documentElement;
    const t = window.setTimeout(() => {
      html.style.setProperty("--vb-dock", `${DOCK_W}px`);
      html.classList.add("vb-docked");
      window.dispatchEvent(new Event("resize"));
    }, Math.max(0, SLIDE_MS - sinceOpen()));
    return () => {
      window.clearTimeout(t);
      if (!html.classList.contains("vb-docked")) return;
      html.classList.remove("vb-docked");
      html.style.removeProperty("--vb-dock");
      window.dispatchEvent(new Event("resize"));
    };
  }, [docked]);
  /** The slide-in, picked up from wherever the shell had got to. */
  const [intro] = useState(introStyle);
  /**
   * Everything under the prompt (history, What's New, Daily) waits until the
   * slide has landed and the browser has a moment, so the part you came for,
   * the box you type in, is there at once.
   */
  const [lowerReady, setLowerReady] = useState(false);
  useEffect(() => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    const t = window.setTimeout(() => {
      if (w.requestIdleCallback) w.requestIdleCallback(() => setLowerReady(true), { timeout: 300 });
      else setLowerReady(true);
    }, Math.max(0, SLIDE_MS + 40 - sinceOpen()));
    return () => window.clearTimeout(t);
  }, []);
  const [picking, setPicking] = useState(false);
  /**
   * One box (Jack, Dec 4): you just say it, and Vibey decides whether it is a
   * thing to sketch and place, a code change to build, or a chat. The turns
   * of that conversation, and the sketch it started if it picked "thing".
   */
  const [turns, setTurns] = useState<AskTurn[]>([]);
  const [thingAsk, setThingAsk] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [credits, setCredits] = useState<Credits | null>(() => cachedStatus()?.credits ?? null);
  const turnsEnd = useRef<HTMLDivElement>(null);
  useEffect(() => {
    turnsEnd.current?.scrollIntoView({ block: "nearest" });
  }, [turns, asking]);
  const [builds, setBuilds] = useState<Build[]>(() => cachedBuilds()?.builds ?? []);
  const [configured, setConfigured] = useState<boolean | null>(() => cachedStatus()?.configured ?? null);
  const [admin, setAdmin] = useState(() => cachedStatus()?.admin ?? false);
  const [planOwner, setPlanOwner] = useState(() => cachedStatus()?.plan ?? false);
  /** No-limits mode (admins): no daily credits, no size caps. Fences stay. */
  const [unlimitedPref, setUnlimited] = useState(() => readPref(UNLIMITED_KEY, "false") === "true");
  const unlimited = admin && unlimitedPref;
  const here = whereAmI(location.pathname, location.search);
  /**
   * Where you are inside the world, in its own words (src/lib/vibeSpot.ts),
   * and a picture of what you were looking at when you opened the panel.
   * Both go with every ask and every build (Jack, Dec 22 2026).
   */
  const [spot, setSpot] = useState(() => readSpot());
  useEffect(() => {
    const read = () => setSpot(readSpot());
    const off = onSpot(read);
    const t = window.setInterval(read, 2000);
    return () => {
      off();
      window.clearInterval(t);
    };
  }, []);
  const [shot, setShot] = useState<string | null>(null);
  const [shotOn, setShotOn] = useState(() => readPref(SHOT_KEY, "true") !== "false");
  const [shooting, setShooting] = useState(false);
  const takeShot = useCallback(async () => {
    setShooting(true);
    setShot(await grabScreen());
    setShooting(false);
  }, []);
  useEffect(() => {
    void takeShot();
  }, [takeShot, location.pathname]);
  const whereLabel = spot ? `${here.label} · ${spot}` : here.label;
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  /** The build a reply is being typed to, and what has been typed. */
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [shippedSinceOpen, setShippedSinceOpen] = useState(false);
  const seenShipped = useRef<Set<string> | null>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  /** Photos for context; they go with the next build and are cleared once it starts. */
  const [photos, setPhotos] = useState<Photo[]>([]);
  const photoInput = useRef<HTMLInputElement>(null);
  const addPhotos = async (files: File[]) => {
    if (!files.length) return;
    const room = MAX_PHOTOS - photos.length;
    if (room <= 0) {
      setError(`Up to ${MAX_PHOTOS} photos at a time.`);
      return;
    }
    if (files.length > room) setError(`Up to ${MAX_PHOTOS} photos at a time, so I kept the first ${room}.`);
    else setError(null);
    for (const f of files.slice(0, room)) {
      try {
        const p = await shrinkPhoto(f);
        setPhotos((ps) => (ps.length >= MAX_PHOTOS ? ps : [...ps, p]));
      } catch (e) {
        setError((e as Error).message);
      }
    }
  };
  /** Seconds left before a spoken request sends itself; null when idle. */
  const [countdown, setCountdown] = useState<number | null>(null);
  const spoken = useRef<string | null>(null);
  const usedVoice = useRef(false);
  const canListen = dictationSupported();

  /** How much history is on screen; Show more raises it. */
  const [shown, setShown] = useState(20);
  const [total, setTotal] = useState(() => cachedBuilds()?.total ?? 0);

  const refresh = useCallback(async () => {
    try {
      const { builds, total } = await listBuilds(shown);
      setBuilds(builds);
      setTotal(total);
      const shipped = new Set(builds.filter((b) => b.status === "shipped").map((b) => b.id));
      if (seenShipped.current === null) seenShipped.current = shipped;
      else if ([...shipped].some((id) => !seenShipped.current!.has(id))) {
        setShippedSinceOpen(true);
        if (usedVoice.current) say("Your change is live. Reload to see it.");
      }
      seenShipped.current = new Set([...(seenShipped.current ?? []), ...shipped]);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [shown]);

  useEffect(() => {
    buildStatus()
      .then((s) => {
        setConfigured(s.configured);
        setAdmin(s.admin);
        setPlanOwner(!!s.plan);
        if (s.credits) setCredits(s.credits);
      })
      .catch((e) => setError((e as Error).message));
    void refresh();
    textRef.current?.focus();
  }, [refresh]);

  const anyLive = builds.some((b) => LIVE_STATUSES.includes(b.status));
  useEffect(() => {
    const t = window.setInterval(() => void refresh(), anyLive ? 8000 : 30000);
    return () => window.clearInterval(t);
  }, [anyLive, refresh]);

  /** Start a code build. Vibey's router calls this when it picks "code". */
  const build = async (text: string, withPhotos: Photo[] = [], parent?: string) => {
    if (text.length < 3 || sending) return;
    setSending(true);
    setError(null);
    try {
      const { build } = await createBuild({
        prompt: text,
        mode,
        ship,
        billing: planOwner ? billing : "api",
        ...(unlimited ? { unlimited: true } : {}),
        scope,
        // A reply stays where its conversation started; the server uses the
        // earlier build's place and picture, so neither is sent again.
        route: parent ? "" : routeWithSpot(here.route, lookAround()),
        ...(withPhotos.length ? { photos: withPhotos.map((p) => p.dataUrl) } : {}),
        ...(shotOn && shot && !parent ? { screen: shot } : {}),
        ...(parent ? { parent } : {}),
      });
      if (withPhotos.length) {
        const sent = new Set(withPhotos.map((p) => p.id));
        setPhotos((ps) => ps.filter((p) => !sent.has(p.id)));
      }
      setBuilds((bs) => [build, ...bs]);
      if (parent) setReplyTo(null);
      if (!unlimited) setCredits((c) => (c ? { ...c, left: Math.max(0, c.left - c.cost[mode]) } : c));
      setTab("history");
    } catch (e) {
      // The server's no (out of credits, too big) reads best as Vibey talking.
      if (parent) setError((e as Error).message);
      else setTurns((t) => [...t, { who: "vibey", text: (e as Error).message }]);
    } finally {
      setSending(false);
    }
  };

  /** The one box: Vibey decides what to do with whatever you typed. */
  const send = async (override?: string) => {
    const text = (override ?? prompt).trim();
    if (text.length < 2 || asking || sending) return;
    setAsking(true);
    setError(null);
    const history = turns;
    const withPhotos = photos;
    const label = withPhotos.length ? `${text}  (🖼️ ${withPhotos.length} photo${withPhotos.length > 1 ? "s" : ""})` : text;
    // Answering (or ignoring) a question puts its buttons away.
    setTurns((t) => [...t.map((x) => (x.clarify ? { who: x.who, text: x.text, ...(x.go ? { go: x.go } : {}) } : x)), { who: "you", text: label }]);
    setPrompt("");
    try {
      const r = await askVibey(text, history, routeWithSpot(here.route, lookAround()), withPhotos.length, shotOn ? shot : null, unlimited);
      if (r.credits) setCredits(r.credits);
      if (r.say) {
        setTurns((t) => [...t, {
          who: "vibey", text: r.say,
          ...(r.route === "clarify" && r.clarify ? { clarify: r.clarify } : {}),
          ...(r.route === "chat" && r.go ? { go: r.go } : {}),
        }]);
      }
      // A question keeps the photos for the answer that follows it.
      if (r.route === "clarify") {
        setPhotos(withPhotos);
        return;
      }
      if (usedVoice.current && r.say) say(r.say);
      if (r.route === "thing") setThingAsk(r.prompt || text);
      else if (r.route === "code") {
        setThingAsk(null);
        await build(r.prompt || text, withPhotos);
      }
    } catch (e) {
      setError((e as Error).message);
      setPrompt(text);
    } finally {
      setAsking(false);
    }
  };

  const dictation = useDictation((text) => {
    usedVoice.current = true;
    spoken.current = text;
    setPrompt(text);
    say("Got it.");
    setCountdown(4);
  });

  // While you talk, the box shows what it has heard so far.
  useEffect(() => {
    if (dictation.listening && dictation.interim) setPrompt(dictation.interim);
  }, [dictation.listening, dictation.interim]);

  // A spoken request sends itself after a short beat, so you can still say no.
  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      setCountdown(null);
      const text = spoken.current;
      spoken.current = null;
      if (text) void send(text);
      return;
    }
    const t = window.setTimeout(() => setCountdown((c) => (c === null ? null : c - 1)), 1000);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countdown]);

  const cancelSpoken = () => {
    setCountdown(null);
    spoken.current = null;
    say("Okay, never mind.");
  };

  const act = async (b: Build, what: "ship" | "discard" | "cancel" | "retry" | "undo") => {
    if (what === "undo" && !window.confirm(`Undo "${b.prompt.slice(0, 80)}"? This ships a revert to main.`)) return;
    if (what === "cancel" && !window.confirm("Stop this build?")) return;
    setBusyId(b.id);
    setError(null);
    try {
      if (what === "retry" || what === "undo") {
        const { build } = what === "retry" ? await retryBuild(b.id, planOwner ? billing : "api", unlimited) : await undoBuild(b.id);
        setBuilds((bs) => [build, ...bs]);
        return;
      }
      const run = { ship: shipBuild, discard: discardBuild, cancel: cancelBuild }[what];
      const { build } = await run(b.id);
      setBuilds((bs) => bs.map((x) => (x.id === build.id ? build : x)));
      if (what === "ship") setShippedSinceOpen(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const swallowAll = {
    onKeyDown: swallow,
    onKeyUp: swallow,
    onKeyPress: swallow,
    onPointerDown: swallow,
    onMouseDown: swallow,
    onClick: swallow,
    onWheel: swallow,
  };

  /** What Vibey will be told about where you are: the spot and the picture. */
  const seesStrip = (
    <div className="flex items-center gap-2 rounded-md border border-emerald-300/20 bg-emerald-300/5 px-2 py-1.5" aria-label="What Vibey can see">
      {shotOn && shot ? (
        <img src={shot} alt="What Vibey sees" className="h-9 w-14 flex-none rounded border border-white/15 object-cover" />
      ) : (
        <div className="flex h-9 w-14 flex-none items-center justify-center rounded border border-white/10 text-sm text-white/40" aria-hidden>
          📍
        </div>
      )}
      <div className="min-w-0 flex-1 text-[11px] leading-snug">
        <div className="truncate text-emerald-100/90">Vibey sees: {whereLabel}</div>
        <div className="text-white/45">
          {!shotOn ? "Screenshot off" : shooting ? "Taking a screenshot…" : shot ? "plus this screenshot" : "No screenshot of this page"}
        </div>
      </div>
      {shotOn && (
        <button
          type="button"
          onClick={() => void takeShot()}
          title="Take the screenshot again"
          aria-label="Take the screenshot again"
          className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-white/10 text-[11px] text-white/80 hover:bg-white/20"
        >
          ↻
        </button>
      )}
      <button
        type="button"
        onClick={() => {
          const on = !shotOn;
          setShotOn(on);
          writePref(SHOT_KEY, on ? "true" : "false");
          if (on && !shot) void takeShot();
        }}
        title={shotOn ? "Stop sending a screenshot" : "Send a screenshot with each ask"}
        aria-label={shotOn ? "Stop sending a screenshot" : "Send a screenshot with each ask"}
        className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-white/10 text-[11px] text-white/80 hover:bg-white/20"
      >
        {shotOn ? "×" : "📷"}
      </button>
    </div>
  );

  const promptBox = (rows: number) => (
    <>
      <div
        className="relative"
        onDragOver={(e) => {
          if (Array.from(e.dataTransfer.types).includes("Files")) e.preventDefault();
        }}
        onDrop={(e) => {
          const files = imagesIn(e.dataTransfer.files);
          if (!files.length) return;
          e.preventDefault();
          void addPhotos(files);
        }}
      >
        <textarea
          ref={textRef}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onPaste={(e) => {
            const files = imagesIn(e.clipboardData?.items);
            if (!files.length) return;
            e.preventDefault();
            void addPhotos(files);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey || layout === "mini") && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
            if (e.key === "Escape") leave();
          }}
          rows={rows}
          maxLength={4000}
          placeholder={
            layout === "mini"
              ? "Ask Vibey anything…"
              : "Make a lighthouse, make the zipline twice as fast, or just ask me something."
          }
          className={`w-full resize-none rounded-md border border-white/15 bg-black/40 px-3 py-2 ${
            canListen ? "pr-20" : "pr-11"
          } text-sm text-white placeholder:text-white/30 focus:border-white/40 focus:outline-none`}
        />
        <input
          ref={photoInput}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            const files = imagesIn(e.target.files);
            e.target.value = "";
            void addPhotos(files);
          }}
        />
        <button
          type="button"
          onClick={() => photoInput.current?.click()}
          disabled={photos.length >= MAX_PHOTOS}
          aria-label="Add a photo for context"
          title={`Add a photo for context (up to ${MAX_PHOTOS}). You can also paste or drop one.`}
          className={`absolute bottom-2 ${canListen ? "right-11" : "right-2"} flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-sm text-white/80 hover:bg-white/20 disabled:opacity-40`}
        >
          🖼️
        </button>
        {canListen && (
          <button
            type="button"
            onClick={() => (dictation.listening ? dictation.stop() : dictation.start())}
            aria-label={dictation.listening ? "Stop listening" : "Say what to build"}
            title={dictation.listening ? "Stop listening" : "Say what to build"}
            className={`absolute bottom-2 right-2 flex h-8 w-8 items-center justify-center rounded-full text-sm ${
              dictation.listening ? "animate-pulse bg-rose-500 text-white" : "bg-white/10 text-white/80 hover:bg-white/20"
            }`}
          >
            🎙️
          </button>
        )}
      </div>
      {seesStrip}
      {photos.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Photos for context">
          {photos.map((p) => (
            <div key={p.id} className="relative h-12 w-12 overflow-hidden rounded-md border border-white/15">
              <img src={p.dataUrl} alt={p.name} className="h-full w-full object-cover" />
              <button
                type="button"
                onClick={() => setPhotos((ps) => ps.filter((x) => x.id !== p.id))}
                aria-label={`Remove ${p.name}`}
                title="Remove"
                className="absolute right-0 top-0 flex h-4 w-4 items-center justify-center rounded-bl bg-black/70 text-[10px] leading-none text-white hover:bg-rose-500"
              >
                ×
              </button>
            </div>
          ))}
          <span className="text-[11px] text-white/45">Vibey's build will look at {photos.length > 1 ? "these" : "this"}.</span>
        </div>
      )}
      {dictation.listening && <div className="text-[11px] text-rose-200">Listening. Just say it.</div>}
      {dictation.error && <div className="text-[11px] text-amber-200">{dictation.error}</div>}
      {countdown !== null && (
        <div className="flex items-center justify-between rounded-md bg-white/10 px-3 py-2 text-xs">
          <span>Sending in {countdown}…</span>
          <button type="button" onClick={cancelSpoken} className="font-semibold underline">
            Cancel
          </button>
        </div>
      )}
    </>
  );

  const speed = (
    <div className="flex rounded-md border border-white/15 p-0.5 text-xs" role="radiogroup" aria-label="Speed">
      {(["fast", "smart"] as const).map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={mode === m}
          onClick={() => {
            setMode(m);
            writePref(MODE_KEY, m);
          }}
          title={m === "fast" ? "Sonnet: quick and cheap, a few minutes" : "Opus: reads more, checks more, slower"}
          className={`rounded ${layout === "mini" ? "px-2" : "px-3"} py-1 ${mode === m ? "bg-white text-black" : "text-white/70 hover:text-white"}`}
        >
          {m === "fast" ? "⚡ Fast" : "🧠 Smart"}
        </button>
      ))}
    </div>
  );

  const notes = (
    <>
      {error && <div className="rounded-md bg-rose-500/15 px-3 py-2 text-xs text-rose-100">{error}</div>}
      {shippedSinceOpen && (
        <div className="flex items-center justify-between rounded-md bg-emerald-400/15 px-3 py-2 text-xs text-emerald-100">
          <span>A change landed. The deploy takes a minute or two.</span>
          <button type="button" onClick={() => window.location.reload()} className="font-semibold underline">
            Reload
          </button>
        </div>
      )}
    </>
  );

  const chip = (b: Build) => (
    <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${STATUS_TONE[b.status]}`}>
      {b.status === "running" ? "● " : ""}
      {STATUS_LABEL[b.status] ?? b.status}
    </span>
  );

  /**
   * Who sees it. Everyone ships to main once the checks pass. Just me builds
   * on its own branch and waits there until you press Ship it, so nobody
   * else sees it unless you decide they should.
   */
  const setAudience = (everyone: boolean) => {
    setShip(everyone);
    writePref(SHIP_KEY, String(everyone));
  };
  const audience = (
    <div className="grid grid-cols-2 rounded-md bg-white/[0.06] p-0.5 text-xs" role="radiogroup" aria-label="Who sees it">
      {([false, true] as const).map((everyone) => (
        <button
          key={String(everyone)}
          type="button"
          role="radio"
          aria-checked={ship === everyone}
          onClick={() => setAudience(everyone)}
          className={`rounded py-1.5 font-semibold ${
            ship === everyone
              ? everyone
                ? "bg-emerald-300 text-black"
                : "bg-white text-black"
              : "text-white/60 hover:text-white"
          }`}
        >
          {everyone ? "Everyone" : "Just me"}
        </button>
      ))}
    </div>
  );

  const IDEAS = [
    "🗼 A red and white lighthouse",
    "🐉 A friendly dragon statue",
    "⚡ Make the zipline twice as fast",
    "💬 What can you build?",
  ];

  /** The conversation: what you said, what Vibey said, and any sketch it started. */
  const conversation = (compact: boolean) => (
    <>
      {turns.length === 0 && !thingAsk && (
        <div className="flex flex-wrap gap-1.5">
          {IDEAS.slice(0, compact ? 3 : 4).map((idea) => (
            <button
              key={idea}
              type="button"
              onClick={() => void send(idea.replace(/^\S+\s/, ""))}
              className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-white/75 hover:bg-white/[0.1] hover:text-white"
            >
              {idea}
            </button>
          ))}
        </div>
      )}
      {turns.length > 0 && (
        <div className={`space-y-1.5 overflow-y-auto ${turns[turns.length - 1]?.clarify ? "max-h-72" : compact ? "max-h-28" : "max-h-56"}`}>
          {turns.slice(compact ? -4 : -12).map((t, i) => (
            <div
              key={i}
              className={`max-w-[88%] rounded-lg px-2.5 py-1.5 text-[12px] leading-snug ${
                t.who === "you" ? "ml-auto bg-white/90 text-black" : "bg-white/[0.07] text-white/85"
              }`}
            >
              {t.text}
              {t.go && (
                <a
                  href={t.go}
                  className="mt-1.5 block w-fit rounded-md bg-white/10 px-2 py-1 text-[11px] font-semibold text-white hover:bg-white/20"
                >
                  Take me there →
                </a>
              )}
              {t.clarify && (
                <Choices
                  options={t.clarify.options}
                  recommended={t.clarify.recommended}
                  disabled={asking || sending}
                  onPick={(o) => void send(o.label)}
                />
              )}
            </div>
          ))}
          {asking && <div className="w-fit rounded-lg bg-white/[0.07] px-2.5 py-1.5 text-[12px] text-white/50">Vibey is thinking…</div>}
          <div ref={turnsEnd} />
        </div>
      )}
    </>
  );

  /** The sketch Vibey started, under the box so the box stays in reach. */
  const sketch = (compact: boolean) => (
    <>
      {thingAsk && (
        <div className="space-y-1">
          <ThingMaker speed={mode} onPlace={leave} compact={compact} initial={thingAsk} />
          <button type="button" onClick={() => setThingAsk(null)} className="text-[11px] text-white/45 underline hover:text-white">
            Put the sketch away
          </button>
        </div>
      )}
    </>
  );

  const creditLine = unlimited ? (
    <span className="text-[11px] text-white/45">⚡ No limits</span>
  ) : credits && (
    <span className="text-[11px] text-white/45" title={`A Fast build costs ${credits.cost.fast}, a Smart build ${credits.cost.smart}. Sketching a thing and chatting are free.`}>
      {credits.left} of {credits.perDay} build credits left today
    </span>
  );

  const layoutButtons = (
    <div className="flex items-center gap-0.5">
      <button
        type="button"
        onClick={() => setLayout(layout === "dock" ? "mini" : "dock")}
        className="rounded-md px-2 py-1 text-xs text-white/60 hover:bg-white/10 hover:text-white"
        title={layout === "dock" ? "Shrink to a small widget" : "Open as a sidebar beside the world"}
        aria-label={layout === "dock" ? "Shrink to a small widget" : "Open as a sidebar"}
      >
        {layout === "dock" ? "▭ Mini" : "◧ Sidebar"}
      </button>
      <button
        type="button"
        onClick={leave}
        className="rounded-md px-2 py-1 text-white/60 hover:bg-white/10 hover:text-white"
        aria-label="Close the sidebar (Vibey stays in the corner)"
        title="Close (Esc). Vibey stays in the corner."
      >
        ⇥
      </button>
    </div>
  );

  if (layout === "mini") {
    // The widget: one line of prompt, the speed, a send button, and how the
    // latest build is doing. Everything else is one tap away in the sidebar.
    const latest = builds.find((b) => LIVE_STATUSES.includes(b.status)) ?? builds[0];
    return createPortal(
      <div
        style={leaving ? undefined : intro}
        className={`vbm ${leaving ? "vbm-out" : "vbm-in"} fixed bottom-4 right-4 z-[9999] w-[min(320px,calc(100vw-2rem))] space-y-2 rounded-xl border border-white/10 bg-[#0b0d18]/90 p-3 text-white shadow-2xl backdrop-blur`}
        {...swallowAll}
        role="dialog"
        aria-label="Build mode"
      >
        <div className="flex items-center justify-between">
          <div className="text-xs font-semibold text-white/80">
            Ask Vibey <span className="font-normal text-emerald-200/80">· 📍 {whereLabel}</span>
          </div>
          {layoutButtons}
        </div>
        {configured === false && (
          <div className="rounded-md bg-amber-400/15 px-2 py-1.5 text-[11px] text-amber-100">Not switched on yet.</div>
        )}
        {conversation(true)}
        {promptBox(2)}
        <div className="flex items-center gap-2">
          {speed}
          <button
            type="button"
            onClick={() => void send()}
            disabled={asking || sending || prompt.trim().length < 2}
            className="flex-1 rounded-md bg-white py-1.5 text-xs font-semibold text-black disabled:opacity-40"
          >
            {asking ? "Thinking…" : sending ? "Starting…" : "Ask Vibey"}
          </button>
        </div>
        {sketch(true)}
        {notes}
        {unreadNews > 0 && (
          <button
            type="button"
            onClick={() => {
              setTab("news");
              setLayout("dock");
            }}
            className="flex w-full items-center gap-2 rounded-md bg-amber-300/10 px-2 py-1.5 text-left text-[11px] text-amber-100 hover:bg-amber-300/15"
          >
            <span aria-hidden>✨</span>
            <span className="flex-1">{unreadNews} new since you were last here</span>
            <span className="text-amber-100/60">See</span>
          </button>
        )}
        {latest && (
          <button
            type="button"
            onClick={() => {
              setTab("history");
              setLayout("dock");
            }}
            className="flex w-full items-center gap-2 rounded-md bg-white/[0.04] px-2 py-1.5 text-left hover:bg-white/[0.08]"
            title="Open the full history"
          >
            {chip(latest)}
            <span className="min-w-0 flex-1 truncate text-[11px] text-white/70">
              {latest.status === "running" || latest.status === "queued"
                ? `${latest.step ?? (latest.status === "queued" ? "Waiting its turn" : "Starting")}…`
                : latest.prompt}
            </span>
            {total > 1 && <span className="shrink-0 text-[10px] text-white/35">{total}</span>}
          </button>
        )}
      </div>,
      document.body,
    );
  }

  return createPortal(
    <div
      className={`vbp ${leaving ? "vbp-out" : "vbp-in"} fixed right-0 top-0 z-[9999] flex h-full w-full flex-col border-l border-white/10 bg-[#0b0d18] text-white ${
        docked ? "" : "max-w-[380px] bg-[#0b0d18]/95 shadow-2xl backdrop-blur"
      }`}
      style={{ ...(docked ? { width: DOCK_W } : null), ...(leaving ? null : intro) }}
      {...swallowAll}
      role={docked ? "complementary" : "dialog"}
      aria-label="Build mode"
    >
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <div>
          <div className="text-sm font-semibold">Ask Vibey</div>
          <div className="flex items-center gap-1 text-xs text-emerald-200/90" title="Vibey knows you are here">
            <span aria-hidden>📍</span>
            <span className="line-clamp-2 [overflow-wrap:anywhere]">{whereLabel}</span>
          </div>
        </div>
        {layoutButtons}
      </div>

      {/* One scroller for the whole panel below the header (Jack, Dec 15: the
          history list was a short box under a tall composer and its bottom
          could not be reached). The tabs stick to the top as it scrolls. */}
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain">
      <div className="space-y-3 border-b border-white/10 px-4 py-4">
        {configured === false && (
          <div className="rounded-md bg-amber-400/15 px-3 py-2 text-xs text-amber-100">
            Not switched on yet: the GitHub token for build mode has not been added.
          </div>
        )}
        {conversation(false)}
        {promptBox(3)}
        <button
          type="button"
          onClick={() => void send()}
          disabled={asking || sending || prompt.trim().length < 2}
          className="w-full rounded-md bg-white py-2 text-sm font-semibold text-black disabled:opacity-40"
        >
          {asking ? "Vibey is thinking…" : sending ? "Starting the build…" : "Ask Vibey"}
        </button>
        {sketch(false)}
        <div className="space-y-2 rounded-lg border border-white/10 bg-white/[0.03] p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-white/45">If it changes the code</span>
            {creditLine}
          </div>
          {audience}
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-white/50">Speed</span>
            {speed}
          </div>
          {admin && (
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-white/50" title="No daily credits and no size limit on a build. It still never touches the database or deletes what is here.">No limits</span>
            <button
              type="button"
              role="switch"
              aria-checked={unlimited}
              onClick={() => {
                setUnlimited(!unlimited);
                writePref(UNLIMITED_KEY, String(!unlimited));
              }}
              title="Admins only. Big builds can cost a lot more."
              className={`rounded-md border px-3 py-1 ${unlimited ? "border-white bg-white text-black" : "border-white/15 text-white/70 hover:text-white"}`}
            >
              {unlimited ? "⚡ On" : "Off"}
            </button>
          </div>
          )}
          {planOwner && (
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-white/50">Pays with</span>
            <div className="flex rounded-md border border-white/15 p-0.5" role="radiogroup" aria-label="Pays with">
              {(["api", "plan"] as const).map((b) => (
                <button
                  key={b}
                  type="button"
                  role="radio"
                  aria-checked={billing === b}
                  onClick={() => {
                    setBilling(b);
                    writePref(BILLING_KEY, b);
                  }}
                  title={b === "api" ? "Anthropic console credits (ANTHROPIC_API_KEY)" : "Your Claude plan (CLAUDE_CODE_OAUTH_TOKEN)"}
                  className={`rounded px-3 py-1 ${billing === b ? "bg-white text-black" : "text-white/70 hover:text-white"}`}
                >
                  {b === "api" ? "💳 API credits" : "✳️ Claude plan"}
                </button>
              ))}
            </div>
          </div>
          )}

        </div>
        <p className="text-[11px] leading-snug text-white/40">
          Ask for one thing (a lighthouse) and Vibey sketches it for you to place. Ask for a change to how something
          works and Vibey builds it, which uses credits. Or just chat. {ship
            ? "Code changes go live for everybody once the checks pass."
            : "Code changes wait on their own branch until you press Ship it."}{" "}
          Add a photo (🖼️, paste or drop) and the build looks at it for context.{" "}
          Vibey never touches the database or deletes what is already here, and every change can be undone.{" "}
          {canListen ? "Tap the mic and just say it, or Ctrl/Cmd+Enter to send." : "Ctrl/Cmd+Enter sends."}
        </p>
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-white/50">Vibey looks like</span>
          <button
            type="button"
            onClick={() => setPicking(true)}
            className="vbl group flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] py-0.5 pl-0.5 pr-3 hover:bg-white/[0.09]"
            style={{ position: "static", animation: "none" }}
            title="Change how Vibey looks"
            aria-haspopup="dialog"
          >
            <LookFace look={look} size={30} />
            <span className="font-medium text-white/85">{lookName(look)}</span>
            <span className="text-white/35 group-hover:text-white/70" aria-hidden>
              ▾
            </span>
          </button>
        </div>
        {picking && <LookPicker current={look} onClose={() => setPicking(false)} />}
        {notes}
      </div>

      <div className="sticky top-0 z-10 flex gap-1 overflow-x-auto border-b border-white/10 bg-[#0b0d18] px-4 pt-2" role="tablist" aria-label="Build mode views">
        {(
          [
            ["history", "History", total > 0 ? String(total) : ""],
            ["news", "✨ What's New", ""],
            ...(admin
              ? ([
                  ["invite", "Invite", ""],
                  ["builders", "Builders", ""],
                  ["daily", "Daily", ""],
                ] as const)
              : []),
          ] as const
        ).map(([t, label, count]) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`-mb-px flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2 pb-2 pt-1 text-xs ${
              tab === t ? "border-white font-semibold text-white" : "border-transparent text-white/50 hover:text-white/80"
            }`}
          >
            {label}
            {count && <span className="text-[10px] font-normal text-white/35">{count}</span>}
            {t === "history" && anyLive && (
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-300" aria-label="A build is running" />
            )}
            {t === "news" && unreadNews > 0 && (
              <span className="rounded-full bg-amber-300 px-1.5 text-[10px] font-bold leading-4 text-black">{unreadNews}</span>
            )}
          </button>
        ))}
      </div>

      {!lowerReady ? (
        <div className="space-y-2 px-4 py-3" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-md border border-white/5 bg-white/[0.03]" />
          ))}
        </div>
      ) : tab === "daily" && admin ? (
        <div className="vbn-fade px-4 pb-6 pt-3" role="tabpanel">
          <DailyReport />
        </div>
      ) : tab === "invite" && admin ? (
        <div className="vbn-fade px-4 pb-6 pt-3" role="tabpanel">
          <Suspense fallback={<div className="text-xs text-white/40">Loading…</div>}>
            <InviteTab />
          </Suspense>
        </div>
      ) : tab === "builders" && admin ? (
        <div className="vbn-fade px-4 pb-6 pt-3" role="tabpanel">
          <BuildersTab />
        </div>
      ) : tab === "news" ? (
        <div className="vbn-fade px-4 pb-6 pt-3" role="tabpanel">
          <WhatsNewList compact days={2} fresh={news} onNavigate={leave} />
        </div>
      ) : (
      <div className="vbn-fade space-y-2 px-4 pb-6 pt-3" role="tabpanel">
        {builds.length === 0 && <div className="text-xs text-white/40">Nothing built yet.</div>}
        {builds.map((b) => (
          <div key={b.id} className="min-w-0 rounded-md border border-white/10 bg-white/[0.03] p-3">
            <div className="mb-1 flex items-center justify-between gap-2">
              {chip(b)}
              <span className="text-[10px] text-white/40">
                {b.parent_id ? "↩ follow-up · " : ""}
                {b.mode === "smart" ? "🧠" : "⚡"} {ago(b.created_at)}
                {b.requester_name ? ` · ${b.requester_name}` : ""}
              </span>
            </div>
            <div className="whitespace-pre-line break-words text-xs text-white/85 [overflow-wrap:anywhere]">{b.prompt}</div>
            {(b.status === "running" || b.status === "queued") && (
              <div className="mt-1 text-[11px] text-amber-200/80">
                {b.step ?? (b.status === "queued" ? "Waiting its turn" : "Starting")}…
              </div>
            )}
            {b.summary && b.status !== "queued" && b.status !== "running" && b.status !== "question" && (
              <div className="mt-1.5 whitespace-pre-line break-words text-[11px] leading-snug text-white/55 [overflow-wrap:anywhere]">{b.summary}</div>
            )}
            <BuildFeed build={b} compact busy={sending} onAnswer={(text) => void build(text, [], b.id)} />
            <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px]">
              {b.run_url && (
                <a href={b.run_url} target="_blank" rel="noreferrer" className="text-white/50 underline hover:text-white">
                  Run log
                </a>
              )}
              {b.head_sha && (
                <a
                  href={`https://github.com/jackmielke/vibe-verse/commit/${b.head_sha}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-white/50 underline hover:text-white"
                >
                  The change
                </a>
              )}
              {b.status === "ready" && (
                <>
                  <button
                    type="button"
                    disabled={busyId === b.id}
                    onClick={() => void act(b, "ship")}
                    className="rounded bg-emerald-400 px-2 py-0.5 font-semibold text-black disabled:opacity-40"
                  >
                    Ship it
                  </button>
                  <button
                    type="button"
                    disabled={busyId === b.id}
                    onClick={() => void act(b, "discard")}
                    className="text-white/50 underline hover:text-white disabled:opacity-40"
                  >
                    Throw away
                  </button>
                </>
              )}
              {(b.status === "running" || b.status === "queued") && (
                <button
                  type="button"
                  disabled={busyId === b.id}
                  onClick={() => void act(b, "cancel")}
                  className="text-rose-200/80 underline hover:text-rose-100 disabled:opacity-40"
                >
                  Stop
                </button>
              )}
              {b.status === "shipped" && b.head_sha && !b.prompt.startsWith("Undo:") && (
                <button
                  type="button"
                  disabled={busyId === b.id}
                  onClick={() => void act(b, "undo")}
                  className="text-white/50 underline hover:text-white disabled:opacity-40"
                >
                  Undo
                </button>
              )}
              {b.status !== "running" && b.status !== "queued" && !b.prompt.startsWith("Undo:") && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setReplyTo(replyTo === b.id ? null : b.id);
                      setReplyText("");
                    }}
                    className="font-semibold text-white/80 underline hover:text-white"
                  >
                    {b.status === "question" ? "Answer" : "Reply"}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === b.id}
                    onClick={() => void act(b, "retry")}
                    className="text-white/50 underline hover:text-white disabled:opacity-40"
                  >
                    Retry
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPrompt(b.prompt);
                      textRef.current?.focus();
                    }}
                    className="text-white/50 underline hover:text-white"
                  >
                    Edit
                  </button>
                </>
              )}
            </div>
            {replyTo === b.id && (
              <form
                className="mt-2 flex items-end gap-1.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (replyText.trim().length >= 3) void build(replyText.trim(), [], b.id);
                }}
              >
                <textarea
                  autoFocus
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      if (replyText.trim().length >= 3) void build(replyText.trim(), [], b.id);
                    }
                    if (e.key === "Escape") setReplyTo(null);
                  }}
                  rows={2}
                  maxLength={1800}
                  placeholder={b.status === "question" ? "Your answer…" : "Keep going: what next?"}
                  className="min-w-0 flex-1 resize-none rounded-md border border-white/15 bg-black/40 px-2 py-1.5 text-[12px] text-white placeholder:text-white/30 focus:border-white/40 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sending || replyText.trim().length < 3}
                  className="rounded-md bg-white px-2.5 py-1.5 text-[11px] font-semibold text-black disabled:opacity-40"
                >
                  {sending ? "…" : "Send"}
                </button>
              </form>
            )}
          </div>
        ))}
        {total > builds.length && (
          <button
            type="button"
            onClick={() => setShown((n) => n + 20)}
            className="w-full rounded-md border border-white/10 py-2 text-xs text-white/60 hover:bg-white/5"
          >
            Show more ({total - builds.length} older)
          </button>
        )}
      </div>
      )}
      </div>
    </div>,
    document.body,
  );
}

/**
 * Admins only: who else may ask Vibey to build. A builder can build anywhere
 * in the verse and steer their own builds; only admins change this list, and
 * the function checks that again.
 */
function BuildersTab() {
  const [list, setList] = useState<Builder[] | null>(null);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(() => {
    listBuilders()
      .then((r) => setList(r.builders))
      .catch((e) => setErr((e as Error).message));
  }, []);
  useEffect(load, [load]);

  const add = async () => {
    if (!email.trim() || busy) return;
    setBusy(true);
    setErr(null);
    try {
      await addBuilder(email.trim());
      setEmail("");
      load();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-[11px] leading-snug text-white/50">
        Builders can ask Vibey for changes in any world, up to ten a day, paid from the console key. They can never
        touch the database or delete what is already here. They need to have signed in once first.
      </p>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <input
          id="vb-builder-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
          placeholder="cousin@example.com"
          className="min-w-0 flex-1 rounded-md border border-white/15 bg-black/40 px-2.5 py-1.5 text-sm text-white placeholder:text-white/30 focus:border-white/40 focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy || !email.trim()}
          className="rounded-md bg-white px-3 text-xs font-semibold text-black disabled:opacity-40"
        >
          {busy ? "Adding…" : "Add"}
        </button>
      </form>
      {err && <div className="rounded-md bg-rose-500/15 px-3 py-2 text-xs text-rose-100">{err}</div>}
      {list === null && !err && <div className="text-xs text-white/40">Loading…</div>}
      {list?.length === 0 && <div className="text-xs text-white/40">Only admins can build so far.</div>}
      {list?.map((b) => (
        <div key={b.user_id} className="flex items-center gap-2 rounded-md border border-white/10 bg-white/[0.03] px-3 py-2">
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm">{b.name ?? b.email}</div>
            {b.name && <div className="truncate text-[11px] text-white/40">{b.email}</div>}
          </div>
          <button
            type="button"
            onClick={async () => {
              if (!window.confirm(`Stop ${b.name ?? b.email} from building?`)) return;
              try {
                await removeBuilder(b.user_id);
                load();
              } catch (e) {
                setErr((e as Error).message);
              }
            }}
            className="rounded px-2 py-1 text-[11px] text-white/50 hover:bg-white/10 hover:text-white"
          >
            Remove
          </button>
        </div>
      ))}
    </div>
  );
}
