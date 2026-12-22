/**
 * /chats: every Ask Vibey request as a conversation, like threads in Claude.
 *
 * The left side lists the chats, newest first, each with where it happened
 * and how its latest build is doing. Open one and the whole back and forth is
 * there: what you asked, what Vibey did step by step (BuildFeed, live while
 * it works), and the buttons to ship, stop, undo or retry. Typing underneath
 * replies to the newest build: its Claude Code conversation is resumed, so
 * Vibey builds on what it did instead of starting from nothing. If it stopped
 * to ask a question, tapping a choice is the reply. The threading itself is
 * `src/vibechats/threads.ts`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";

import {
  LIVE_STATUSES,
  buildStatus,
  cancelBuild,
  createBuild,
  discardBuild,
  listBuilds,
  retryBuild,
  shipBuild,
  undoBuild,
  whereAmI,
  type Build,
  type BuildBilling,
  type BuildMode,
} from "@/build-mode/api";
import { useVibeIdentity } from "@/hooks/use-vibe-identity";
import { WORLDS } from "@/worlds/registry";
import BuildFeed from "@/build-mode/BuildFeed";
import { STATUS_WORDS, foldThreads, parsePrompt, pathOf, type Thread } from "@/vibechats/threads";

const TONE: Record<Build["status"], string> = {
  queued: "bg-white/10 text-white/70",
  running: "bg-amber-400/20 text-amber-200",
  shipped: "bg-emerald-400/20 text-emerald-200",
  ready: "bg-sky-400/20 text-sky-200",
  failed: "bg-rose-400/20 text-rose-200",
  nochange: "bg-white/10 text-white/60",
  discarded: "bg-white/5 text-white/40",
  question: "bg-sky-300/20 text-sky-100",
};

/** The same preferences the Ask Vibey panel keeps, so both agree. */
const MODE_KEY = "vibe.buildMode.mode";
const SHIP_KEY = "vibe.buildMode.ship";
const BILLING_KEY = "vibe.buildMode.billing";
const PAGE = 100;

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

const live = (b: Build) => LIVE_STATUSES.includes(b.status);

function Chip({ b }: { b: Build }) {
  return (
    <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${TONE[b.status]}`}>
      {b.status === "running" ? "● " : ""}
      {STATUS_WORDS[b.status] ?? b.status}
    </span>
  );
}

export default function VibeChats() {
  const { user } = useVibeIdentity();
  const [builds, setBuilds] = useState<Build[]>([]);
  const [total, setTotal] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [admin, setAdmin] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  /** "new" is a fresh chat; otherwise the open thread. */
  const [composing, setComposing] = useState(false);
  const [listOnPhone, setListOnPhone] = useState(true);
  const [query, setQuery] = useState("");
  const [text, setText] = useState("");
  const [where, setWhere] = useState("/city");
  const [mode, setMode] = useState<BuildMode>(() => (readPref(MODE_KEY, "fast") === "smart" ? "smart" : "fast"));
  const [ship, setShip] = useState(() => readPref(SHIP_KEY, "true") !== "false");
  const billing: BuildBilling = admin && readPref(BILLING_KEY, "api") === "plan" ? "plan" : "api";
  const [sending, setSending] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const shown = useRef(PAGE);

  useEffect(() => {
    document.title = "Vibey chats · Vibe Verse";
  }, []);

  const refresh = useCallback(async () => {
    try {
      // The function hands back at most a hundred at a time.
      const all: Build[] = [];
      let count = 0;
      for (let off = 0; off < shown.current; off += PAGE) {
        const r = await listBuilds(PAGE, off);
        all.push(...r.builds);
        count = r.total;
        if (r.builds.length < PAGE) break;
      }
      setBuilds(all);
      setTotal(count);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!user) {
      setLoaded(true);
      return;
    }
    buildStatus()
      .then((s) => setAdmin(s.admin))
      .catch(() => {});
    void refresh();
  }, [user, refresh]);

  const anyLive = builds.some(live);
  useEffect(() => {
    if (!user) return;
    const t = window.setInterval(() => void refresh(), anyLive ? 8000 : 30000);
    return () => window.clearInterval(t);
  }, [anyLive, refresh, user]);

  const threads = useMemo(() => foldThreads(builds), [builds]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter(
      (t) => t.where.toLowerCase().includes(q) || t.builds.some((b) => b.prompt.toLowerCase().includes(q)),
    );
  }, [threads, query]);

  // Open the newest chat once there is one, unless a new one is being typed.
  useEffect(() => {
    if (!open && !composing && threads[0]) setOpen(threads[0].key);
  }, [threads, open, composing]);

  const thread: Thread | null = composing ? null : threads.find((t) => t.key === open) ?? null;

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [thread?.key, thread?.builds.length]);

  const worlds = useMemo(() => [...WORLDS].sort((a, b) => a.name.localeCompare(b.name)), []);

  const send = async (override?: string) => {
    const words = (override ?? text).trim();
    if (words.length < 3 || sending) return;
    setSending(true);
    setError(null);
    try {
      const route = thread?.route ?? whereAmI(where).route;
      // A reply goes to the newest build in the chat that has finished.
      const parent = thread ? [...thread.builds].reverse().find((b) => !live(b)) : undefined;
      if (thread && !parent) throw new Error("Vibey is still on it. Reply once this build has finished.");
      const { build } = await createBuild({ prompt: words, mode, ship, billing, scope: "verse", route, ...(parent ? { parent: parent.id } : {}) });
      setBuilds((bs) => [build, ...bs]);
      if (override === undefined) setText("");
      if (!thread) {
        setComposing(false);
        setOpen(build.id.replace(/-/g, "").slice(0, 8).toLowerCase());
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  const act = async (b: Build, what: "ship" | "discard" | "cancel" | "retry" | "undo") => {
    if (what === "undo" && !window.confirm("Undo this change? It ships a revert to main.")) return;
    if (what === "cancel" && !window.confirm("Stop this build?")) return;
    setBusyId(b.id);
    setError(null);
    try {
      if (what === "retry" || what === "undo") {
        const { build } = what === "retry" ? await retryBuild(b.id, billing) : await undoBuild(b.id);
        setBuilds((bs) => [build, ...bs]);
        return;
      }
      const run = { ship: shipBuild, discard: discardBuild, cancel: cancelBuild }[what];
      const { build } = await run(b.id);
      setBuilds((bs) => bs.map((x) => (x.id === build.id ? build : x)));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const startNew = () => {
    setComposing(true);
    setOpen(null);
    setText("");
    setListOnPhone(false);
  };

  if (!user || (loaded && error && builds.length === 0)) {
    return (
      <main className="flex min-h-[100dvh] w-full items-center justify-center bg-[#0b0d18] px-6 text-white">
        <div className="max-w-sm text-center">
          <div className="text-4xl">💬</div>
          <h1 className="mt-3 text-xl font-semibold">Vibey chats</h1>
          <p className="mt-2 text-sm text-white/60">
            {!user
              ? "Sign in as a builder to see your chats with Vibey."
              : `Chats are for builders. ${error ?? ""}`}
          </p>
          <Link to="/" className="mt-5 inline-block text-sm text-white/60 underline hover:text-white">
            Back to the Vibe Verse
          </Link>
        </div>
      </main>
    );
  }

  const list = (
    <aside
      className={`${listOnPhone ? "flex" : "hidden"} w-full shrink-0 flex-col border-r border-white/10 bg-[#090b14] md:flex md:w-72`}
    >
      <div className="space-y-2 border-b border-white/10 p-3">
        <div className="flex items-center justify-between">
          <Link to="/" className="text-xs text-white/50 hover:text-white">
            ← Vibe Verse
          </Link>
          <span className="text-[10px] text-white/35">{threads.length} chats</span>
        </div>
        <button
          type="button"
          onClick={startNew}
          className="w-full rounded-md bg-white py-2 text-sm font-semibold text-black hover:bg-white/90"
        >
          ✨ New chat
        </button>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.stopPropagation()}
          placeholder="Search chats"
          className="w-full rounded-md border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:border-white/30 focus:outline-none"
        />
      </div>
      <nav className="flex-1 overflow-y-auto p-2" aria-label="Chats">
        {!loaded && <div className="p-2 text-xs text-white/40">Loading…</div>}
        {loaded && filtered.length === 0 && <div className="p-2 text-xs text-white/40">No chats yet.</div>}
        {filtered.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => {
              setComposing(false);
              setOpen(t.key);
              setListOnPhone(false);
            }}
            className={`mb-1 w-full rounded-md px-2.5 py-2 text-left ${
              t.key === open && !composing ? "bg-white/10" : "hover:bg-white/[0.05]"
            }`}
          >
            <div className="line-clamp-2 text-[13px] leading-snug text-white/90">{t.title}</div>
            <div className="mt-1 flex items-center gap-1.5 text-[10px] text-white/40">
              <Chip b={t.latest} />
              <span className="truncate">{t.where}</span>
              <span className="ml-auto shrink-0">
                {t.builds.length > 1 ? `${t.builds.length} · ` : ""}
                {ago(t.updated)}
              </span>
            </div>
          </button>
        ))}
        {total > builds.length && (
          <button
            type="button"
            onClick={() => {
              shown.current += PAGE;
              void refresh();
            }}
            className="mt-2 w-full rounded-md border border-white/10 py-2 text-xs text-white/60 hover:bg-white/5"
          >
            Load older ({total - builds.length})
          </button>
        )}
      </nav>
    </aside>
  );

  const turn = (b: Build) => {
    const { message } = parsePrompt(b.prompt);
    const go = pathOf(b.route);
    return (
      <div key={b.id} className="space-y-2">
        <div className="flex justify-end">
          <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-[#8b7bff]/25 px-3.5 py-2 text-sm text-white">
            {message}
            <div className="mt-1 text-right text-[10px] text-white/40">
              {b.mode === "smart" ? "🧠 Smart" : "⚡ Fast"} · {ago(b.created_at)}
              {b.requester_name ? ` · ${b.requester_name}` : ""}
            </div>
          </div>
        </div>
        <div className="flex justify-start gap-2">
          <div className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/10 text-sm">✨</div>
          <div className="max-w-[85%] rounded-2xl rounded-bl-sm border border-white/10 bg-white/[0.04] px-3.5 py-2 text-sm">
            <div className="mb-1">
              <Chip b={b} />
            </div>
            {live(b) ? (
              <div className="text-[13px] text-amber-200/90">
                {b.step ?? (b.status === "queued" ? "Waiting its turn" : "Starting")}…
              </div>
            ) : b.status === "question" ? null : (
              <div className="whitespace-pre-line text-[13px] leading-snug text-white/75">
                {b.summary ??
                  (b.status === "shipped"
                    ? "Done. It is live for everybody."
                    : b.status === "nochange"
                      ? "I looked, and nothing needed changing."
                      : b.status === "failed"
                        ? "That one did not make it. Retry, or tell me more."
                        : "")}
              </div>
            )}
            <BuildFeed build={b} busy={sending} onAnswer={(answer) => void send(answer)} />
            <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px]">
              {go && (
                <Link to={go} className="text-white/50 underline hover:text-white">
                  Go there
                </Link>
              )}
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
              {live(b) && (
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
              {!live(b) && !b.prompt.startsWith("Undo:") && (
                <button
                  type="button"
                  disabled={busyId === b.id}
                  onClick={() => void act(b, "retry")}
                  className="text-white/50 underline hover:text-white disabled:opacity-40"
                >
                  Retry
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <main className="flex h-[100dvh] w-full bg-[#0b0d18] text-white">
      {list}
      <section className={`${listOnPhone ? "hidden" : "flex"} min-w-0 flex-1 flex-col md:flex`}>
        <header className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
          <button
            type="button"
            onClick={() => setListOnPhone(true)}
            className="rounded-md px-2 py-1 text-sm text-white/60 hover:bg-white/10 md:hidden"
            aria-label="All chats"
          >
            ☰
          </button>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{thread ? thread.title : "New chat"}</div>
            <div className="text-xs text-white/45">
              {thread ? `${thread.where} · ${thread.builds.length} ${thread.builds.length === 1 ? "message" : "messages"}` : "Ask Vibey to build something"}
            </div>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-4 py-5">
          <div className="mx-auto max-w-2xl space-y-5">
            {thread ? (
              thread.builds.map(turn)
            ) : (
              <div className="py-10 text-center text-sm text-white/50">
                <div className="text-3xl">✨</div>
                <p className="mt-2">Pick a world and say what you would like changed.</p>
                <p className="mt-1 text-xs text-white/35">Every reply carries on the same conversation, so Vibey builds on what it already did, and you can watch each step as it works.</p>
              </div>
            )}
            <div ref={endRef} />
          </div>
        </div>

        <div className="border-t border-white/10 px-4 py-3 pr-16 sm:pr-20">
          <div className="mx-auto max-w-2xl space-y-2">
            {error && <div className="rounded-md bg-rose-500/15 px-3 py-2 text-xs text-rose-100">{error}</div>}
            {!thread && (
              <label className="flex items-center gap-2 text-xs text-white/50">
                Where
                <select
                  value={where}
                  onChange={(e) => setWhere(e.target.value)}
                  className="min-w-0 flex-1 rounded-md border border-white/15 bg-black/40 px-2 py-1 text-xs text-white"
                >
                  <option value="/">The front page</option>
                  {worlds.map((w) => (
                    <option key={w.key} value={w.route}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
              rows={3}
              maxLength={1800}
              placeholder={thread ? "Reply to keep building on this…" : "Put a lighthouse on the east edge of the island."}
              className="w-full resize-none rounded-md border border-white/15 bg-black/40 px-3 py-2 text-sm text-white placeholder:text-white/30 focus:border-white/40 focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-2">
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
                    className={`rounded px-2.5 py-1 ${mode === m ? "bg-white text-black" : "text-white/70 hover:text-white"}`}
                  >
                    {m === "fast" ? "⚡ Fast" : "🧠 Smart"}
                  </button>
                ))}
              </div>
              <div className="flex rounded-md border border-white/15 p-0.5 text-xs" role="radiogroup" aria-label="Who sees it">
                {([false, true] as const).map((everyone) => (
                  <button
                    key={String(everyone)}
                    type="button"
                    role="radio"
                    aria-checked={ship === everyone}
                    onClick={() => {
                      setShip(everyone);
                      writePref(SHIP_KEY, String(everyone));
                    }}
                    className={`rounded px-2.5 py-1 ${
                      ship === everyone ? (everyone ? "bg-emerald-300 text-black" : "bg-white text-black") : "text-white/70 hover:text-white"
                    }`}
                  >
                    {everyone ? "Everyone" : "Just me"}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => void send()}
                disabled={sending || text.trim().length < 3}
                className="ml-auto rounded-md bg-white px-4 py-1.5 text-xs font-semibold text-black disabled:opacity-40"
              >
                {sending ? "Sending…" : thread ? "Send" : "Start chat"}
              </button>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
