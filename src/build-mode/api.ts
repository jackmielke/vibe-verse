/**
 * Build mode, client side: a thin wrapper round the `vibe-build` function.
 *
 * Nothing here can change the site by itself. The function checks the caller
 * is an admin and holds the GitHub token; the agent runs in GitHub Actions.
 * This file only says what somebody asked for and reads back how it went.
 */
import { supabase } from "@/integrations/supabase/client";
import { worldByRoute } from "@/worlds/registry";

export type BuildMode = "fast" | "smart";

/** Who pays for the agent: console API credits, or the Claude plan. */
export type BuildBilling = "api" | "plan";

export type BuildStatus =
  | "queued"
  | "running"
  | "shipped"
  | "ready"
  | "failed"
  | "nochange"
  | "discarded"
  /** The builder stopped to ask a multiple-choice question; the answer is a follow-up. */
  | "question";

export interface Build {
  id: string;
  scope: string;
  prompt: string;
  route: string | null;
  ship: boolean;
  mode: BuildMode;
  status: BuildStatus;
  branch: string;
  run_id: number | null;
  run_url: string | null;
  summary: string | null;
  head_sha: string | null;
  requester_name: string | null;
  /** The build this one replies to, when it is a follow-up. */
  parent_id?: string | null;
  created_at: string;
  updated_at: string;
  /** What a live build is doing right now ("Claude is coding"). Not stored. */
  step?: string | null;
}

/**
 * The fences build mode works inside. `verse` is everywhere a player can
 * stand: the app's code and static files, never the database, functions, CI
 * or build mode itself (the workflow enforces that). `island` is the old,
 * tighter fence; it stays so retries and undos of its builds still work.
 */
export const BUILD_SCOPES = {
  verse: { name: "the Vibe Verse" },
  island: { name: "Vibe Island" },
} as const;

export type BuildScope = keyof typeof BUILD_SCOPES;

/** Pages where a launcher would only be in the way. */
const NO_BUILD = [/^\/auth\//, /^\/admin/, /^\/beyond/];

export function scopeForPath(pathname: string): BuildScope | null {
  return NO_BUILD.some((r) => r.test(pathname)) ? null : "verse";
}

/**
 * Where somebody is standing, in words for them and in words for the agent.
 * The route is sent as "/kart (Vibe Kart; code: src/kart + ...)": the
 * workflow reads the world's name out of the brackets for What's New. The
 * panel adds the spot and the words on screen after it (look.ts).
 */
export function whereAmI(pathname: string, search = ""): { label: string; route: string } {
  const w = worldByRoute(pathname);
  if (!w) {
    const label = pathname === "/" ? "the front page" : pathname;
    return { label, route: `${pathname}${search} (${label})`.slice(0, 300) };
  }
  return {
    label: w.name,
    route: `${pathname}${search} (${w.name}; code: ${w.source})`.slice(0, 300),
  };
}

export const LIVE_STATUSES: BuildStatus[] = ["queued", "running"];

async function call<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke("vibe-build", {
    body: { ...payload, action },
  });
  if (error) {
    const res = (error as { context?: Response }).context;
    let msg: string | null = null;
    try {
      const body = res && typeof res.json === "function" ? await res.json() : null;
      msg = typeof body?.error === "string" ? body.error : null;
    } catch {
      /* the generic message will do */
    }
    throw new Error(msg ?? error.message);
  }
  if (!data?.ok) throw new Error(data?.error ?? "vibe-build error");
  return data.data as T;
}

/** Build credits: a Fast build costs 1, a Smart build 3, an undo nothing. */
export interface Credits {
  left: number;
  perDay: number;
  cost: { fast: number; smart: number };
}

type StatusReply = {
  admin: boolean;
  /** May bill builds to the Claude plan (only the plan's owner). */
  plan?: boolean;
  builder?: boolean;
  configured: boolean;
  repo: string;
  credits?: Credits | null;
  /** Set when they build only through an event invite: when it runs out (ms). */
  eventUntil?: number | null;
};
/**
 * Who you are does not change while a page is open, so the launcher's answer
 * is the panel's too: opening Ask Vibey used to wait on a second cold call
 * before it knew whether to show the admin rows. Kept five minutes; a failure
 * is never kept.
 */
let statusMemo: { at: number; p: Promise<StatusReply> } | null = null;
export const buildStatus = (): Promise<StatusReply> => {
  if (statusMemo && Date.now() - statusMemo.at < 5 * 60_000) return statusMemo.p;
  const p = call<StatusReply>("status");
  p.then((s) => (statusLast = s)).catch(() => {});
  statusMemo = { at: Date.now(), p };
  p.catch(() => {
    if (statusMemo?.p === p) statusMemo = null;
  });
  return p;
};
/** The last status answer, if one has arrived, for drawing before asking. */
let statusLast: StatusReply | null = null;
export const cachedStatus = () => statusLast;
/** Forget who you are (you just joined an event), and tell the launcher to ask again. */
export const forgetStatus = () => {
  statusMemo = null;
  statusLast = null;
  window.dispatchEvent(new Event(STATUS_CHANGED));
};
export const STATUS_CHANGED = "vibe-build-status-changed";

// ---- Event invites (supabase/functions/vibe-build/invite.ts) ---------------

export interface InviteClaims {
  i: string;
  h: string;
  hn: string;
  e: number;
  c: number;
  s: string;
  l: string;
  m: number;
}
export interface InviteGuest {
  invite: string;
  name: string | null;
  user_id: string;
  email: string | null;
  label: string | null;
  joined_at: string;
  closed: boolean;
}
export interface JoinReply {
  until: number;
  credits: number;
  spawn: string;
  host: string;
  hostName: string;
  label: string;
  already: boolean;
}
export const makeInvite = (input: { hours: number; credits: number; spawn: string; label: string; guests: number }) =>
  call<{ token: string; claims: InviteClaims }>("invite", input);
export const joinInvite = (token: string) => call<JoinReply>("join", { token });
export const listGuests = (invite?: string) => call<{ guests: InviteGuest[] }>("guests", invite ? { invite } : {});
export const endInvite = (invite: string) => call<Record<string, never>>("endInvite", { invite });
export const removeGuest = (user_id: string) => call<Record<string, never>>("removeGuest", { user_id });

export interface Builder {
  user_id: string;
  email: string | null;
  name: string | null;
  created_at: string;
}

export const listBuilders = () => call<{ builders: Builder[] }>("builders");
export const addBuilder = (email: string) => call<{ builder: Builder }>("addBuilder", { email });
export const removeBuilder = (user_id: string) => call<Record<string, never>>("removeBuilder", { user_id });

export const createBuild = (input: {
  prompt: string;
  mode: BuildMode;
  ship: boolean;
  billing: BuildBilling;
  scope: BuildScope;
  route: string;
  /** Up to four JPEG data URLs (photos.ts), for the agent to look at. */
  photos?: string[];
  /** A screenshot of the page they were on (look.ts), taken for them. */
  screen?: string;
  /** Reply to this build: its conversation is resumed and built on. */
  parent?: string;
  unlimited?: boolean;
}) => call<{ build: Build }>("create", input).then((r) => {
  // A follow-up carries on an earlier build where it was asked; no new site.
  if (!input.parent) window.dispatchEvent(new CustomEvent(BUILD_CREATED, { detail: r.build }));
  return r;
});

/** One choice in a multiple-choice question, from Vibey or from a build. */
export interface Choice {
  label: string;
  detail: string;
}
export interface BuildQuestion {
  question: string;
  options: Choice[];
  recommended: number;
}

/**
 * What a build is doing, as its runner pushed it (scripts/build-mode/
 * activity-core.mjs): what it said, each step in plain words, its to-do list,
 * and at the end what it cost and any question it stopped to ask.
 */
export interface BuildActivity {
  v: number;
  started: number;
  updated: number;
  done: boolean;
  plan: { id: string; text: string; status: "pending" | "in_progress" | "completed" }[];
  events: { t: number; k: "say" | "tool" | "note" | "ask"; s: string }[];
  cost: number | null;
  turns: number | null;
  question?: BuildQuestion;
}

export const buildActivity = (id: string) => call<{ activity: BuildActivity | null }>("activity", { id });

/** The latest list anybody on this page fetched, so history draws at once. */
let buildsLast: { builds: Build[]; total: number } | null = null;
export const cachedBuilds = () => buildsLast;

/**
 * Window events Vibe City listens to, so everybody there can watch a build go
 * up (src/city/buildSites): one when this page starts a build, and one every
 * time any part of this page reads the build list.
 */
export const BUILD_CREATED = "vibe-build-created";
export const BUILDS_SEEN = "vibe-builds-seen";

export const listBuilds = async (limit = 20, offset = 0) => {
  const r = await call<{ builds: Build[]; total: number }>("list", { limit, offset });
  window.dispatchEvent(new CustomEvent(BUILDS_SEEN, { detail: r.builds }));
  if (offset === 0 && (!buildsLast || r.builds.length >= buildsLast.builds.length || limit >= 20)) buildsLast = r;
  return r;
};

export const shipBuild = (id: string) => call<{ build: Build }>("ship", { id });

export const discardBuild = (id: string) => call<{ build: Build }>("discard", { id });

export const cancelBuild = (id: string) => call<{ build: Build }>("cancel", { id });

export const retryBuild = (id: string, billing: BuildBilling, unlimited = false) =>
  call<{ build: Build }>("retry", { id, billing, ...(unlimited ? { unlimited } : {}) });

export const undoBuild = (id: string) => call<{ build: Build }>("undo", { id });

/**
 * Ask Vibey's one box: Vibey reads the message and decides whether it is one
 * thing to sketch and place, a code change to build, or just a chat (or too
 * big for any single build, in which case it says so).
 */
export type AskRoute = "thing" | "code" | "chat" | "too_big" | "clarify";
export interface AskReply {
  route: AskRoute;
  say: string;
  prompt: string;
  /** With `clarify`: the choices to tap and the one Vibey would pick. */
  clarify?: { options: Choice[]; recommended: number };
  /** With `chat`: a path into the site the answer is about ("/city?spawn=commandcenter"). */
  go?: string;
  credits?: Credits;
}
export interface AskTurn {
  who: "you" | "vibey";
  text: string;
  /** A question Vibey asked, with buttons, until one is tapped. */
  clarify?: { options: Choice[]; recommended: number };
  /** A place the answer is about, offered as "Take me there". */
  go?: string;
}

export const askVibey = (text: string, history: AskTurn[], route: string, photos = 0, screen: string | null = null, unlimited = false) => {
  if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("wizard") === "local") {
    return Promise.resolve(localAsk(text, photos));
  }
  // The router only hears how many photos there are; the build sees them.
  // It does see the screenshot of where they are, small.
  return call<AskReply>("ask", {
    text, history: history.slice(-8).map(({ who, text }) => ({ who, text })), route, ...(photos ? { photos } : {}), ...(screen ? { screen } : {}), ...(unlimited ? { unlimited } : {}),
  });
};

/** `?wizard=local`: a keyword stand-in for the router, so the box runs offline. */
function localAsk(text: string, photos = 0): AskReply {
  const t = text.toLowerCase();
  if (/^(put|add) (a|an) \w+$/.test(t) && !/\b(here|there)\b/.test(t)) {
    return {
      route: "clarify",
      say: "Where should it go?",
      prompt: "",
      clarify: {
        options: [
          { label: "Right here", detail: "Where you are standing now." },
          { label: "The plaza", detail: "In the middle of Vibe City, where everybody passes." },
        ],
        recommended: 0,
      },
    };
  }
  if (/\?$|^(hi|hey|hello|what|how|why|who|can you)\b/.test(t)) {
    return { route: "chat", say: "Hello! Ask me to make a thing, or to change how something works.", prompt: "" };
  }
  if (photos > 0 || /\b(fast|faster|slower|ride|play|game|score|when|make it (move|spin|jump)|fix|button)\b/.test(t)) {
    return { route: "code", say: "That needs a real change to the code. Building it now.", prompt: text };
  }
  return { route: "thing", say: "Sketching that for you.", prompt: text };
}
