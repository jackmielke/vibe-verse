/**
 * Vibe Chat in the browser: reads straight from `vibe_chat_messages` under
 * RLS (the lobby is public, a DM only to its two people), sends through the
 * `vibe-chat` function (which checks every word), and keeps the unread count
 * the profile menu shows. See supabase/functions/vibe-chat/.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import { LOBBY, dmOther, dmRoom } from "../../supabase/functions/vibe-chat/words.ts";

export { LOBBY, dmOther, dmRoom };

export interface ChatMessage {
  id: number;
  room: string;
  sender: string;
  sender_name: string;
  sender_char: string | null;
  words: string[];
  created_at: string;
}

// The generated types do not know these tables yet.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

const COLS = "id, room, sender, sender_name, sender_char, words, created_at";

/* `?chatdemo` answers from a made-up conversation, so the sheet can be seen
   where Supabase cannot be reached (the sandbox, a screenshot script). */
const DEMO = typeof location !== "undefined" && new URLSearchParams(location.search).has("chatdemo");
export const DEMO_ME = "00000000-0000-4000-8000-000000000001";
const KAI = "00000000-0000-4000-8000-000000000002";
let demoId = 100;
const demoRows: ChatMessage[] = (() => {
  const t = Date.now();
  const m = (room: string, sender: string, name: string, char: string | null, words: string[], minsAgo: number): ChatMessage => ({
    id: ++demoId, room, sender, sender_name: name, sender_char: char, words, created_at: new Date(t - minsAgo * 60_000).toISOString(),
  });
  const dm = dmRoom(DEMO_ME, KAI);
  return [
    m(LOBBY, "00000000-0000-4000-8000-000000000003", "Maya", null, ["q.good_morning", "e.10"], 50),
    m(LOBBY, KAI, "Kai", null, ["q.come_see", "e.17"], 41),
    m(LOBBY, "00000000-0000-4000-8000-000000000004", "Leo", null, ["wow", "comma", "f.so", "f.cool", "ex"], 40),
    m(LOBBY, DEMO_ME, "Jack", null, ["q.meet_city", "t.5min", "e.25"], 12),
    m(dm, KAI, "Kai", null, ["q.hey_friend"], 30),
    m(dm, KAI, "Kai", null, ["want_to", "race", "at", "p.kart", "qm"], 29),
    m(dm, DEMO_ME, "Jack", null, ["yes", "ex", "t.after_dinner"], 20),
    m(dm, KAI, "Kai", null, ["q.so_cool", "e.20"], 2),
  ];
})();

export async function loadRoom(room: string, before?: number): Promise<ChatMessage[]> {
  if (DEMO) return demoRows.filter((m) => m.room === room && (!before || m.id < before));
  let q = db.from("vibe_chat_messages").select(COLS).eq("room", room).order("id", { ascending: false }).limit(60);
  if (before) q = q.lt("id", before);
  const { data, error } = await q;
  if (error) throw error;
  return ((data ?? []) as ChatMessage[]).reverse();
}

/** The latest message of each of my direct conversations (RLS gives only mine). */
export async function loadInbox(): Promise<ChatMessage[]> {
  if (DEMO) {
    const last = new Map<string, ChatMessage>();
    for (const m of demoRows) if (m.room !== LOBBY) last.set(m.room, m);
    return [...last.values()].reverse();
  }
  const { data, error } = await db
    .from("vibe_chat_messages")
    .select(COLS)
    .neq("room", LOBBY)
    .order("id", { ascending: false })
    .limit(300);
  if (error) throw error;
  const seen = new Set<string>();
  const out: ChatMessage[] = [];
  for (const m of (data ?? []) as ChatMessage[]) {
    if (seen.has(m.room)) continue;
    seen.add(m.room);
    out.push(m);
  }
  return out;
}

export async function loadReads(): Promise<Record<string, number>> {
  if (DEMO) return { ...reads };
  const { data } = await db.from("vibe_chat_reads").select("room, last_read");
  const out: Record<string, number> = {};
  for (const r of (data ?? []) as { room: string; last_read: number }[]) out[r.room] = Number(r.last_read);
  return out;
}

export async function markRead(userId: string, room: string, lastId: number): Promise<void> {
  if (!lastId) return;
  reads[room] = Math.max(reads[room] ?? 0, lastId);
  recount();
  if (DEMO) return;
  await db
    .from("vibe_chat_reads")
    .upsert({ user_id: userId, room, last_read: lastId, updated_at: new Date().toISOString() });
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  if (DEMO) return demoCall(body) as T;
  const { data, error } = await supabase.functions.invoke("vibe-chat", { body });
  if (error) {
    // supabase-js hides the body of a non-2xx; dig the friendly error out.
    let msg = "Could not reach chat, try again";
    try {
      const ctx = (error as { context?: Response }).context;
      const j = ctx ? await ctx.json() : null;
      if (j?.error) msg = j.error;
    } catch {
      /* keep the default */
    }
    throw new Error(msg);
  }
  return data as T;
}

function demoCall(body: Record<string, unknown>): unknown {
  if (body.action === "send") {
    const row: ChatMessage = {
      id: ++demoId, room: String(body.room), sender: DEMO_ME, sender_name: "Jack",
      sender_char: (body.char as string) ?? null, words: body.words as string[], created_at: new Date().toISOString(),
    };
    demoRows.push(row);
    return { ok: true, message: row };
  }
  if (body.action === "people") return { people: [{ id: KAI, name: "Kai" }, { id: "00000000-0000-4000-8000-000000000003", name: "Maya" }] };
  if (body.action === "names") return { names: { [KAI]: "Kai" } };
  return { emailReady: false, email: false, hasEmail: true };
}

export const sendMessage = (room: string, words: string[], char?: string) =>
  call<{ ok: boolean; message: ChatMessage | null }>({ action: "send", room, words, char });

export const findPeople = (q: string) => call<{ people: { id: string; name: string }[] }>({ action: "people", q });

export const chatStatus = () => call<{ emailReady: boolean; email: boolean; hasEmail: boolean }>({ action: "status" });

const NAMES_KEY = "chat.names";
function readNames(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(NAMES_KEY) ?? "{}");
  } catch {
    return {};
  }
}
/** Names of people I talk to, kept on this device so the list draws at once. */
export function rememberName(id: string, name: string) {
  const all = readNames();
  if (all[id] === name) return;
  all[id] = name;
  try {
    localStorage.setItem(NAMES_KEY, JSON.stringify(all));
  } catch {
    /* full */
  }
}
export const knownName = (id: string): string | undefined => readNames()[id];

export async function fetchNames(ids: string[]): Promise<Record<string, string>> {
  const missing = ids.filter((id) => !knownName(id));
  if (missing.length) {
    try {
      const { names } = await call<{ names: Record<string, string> }>({ action: "names", ids: missing });
      for (const [id, n] of Object.entries(names)) rememberName(id, n);
    } catch {
      /* fall back to "Friend" */
    }
  }
  return readNames();
}

export interface ChatPrefs {
  email_on: boolean;
  blocked: string[];
}
let demoPrefs: ChatPrefs = { email_on: false, blocked: [] };
export async function loadPrefs(): Promise<ChatPrefs> {
  if (DEMO) return demoPrefs;
  const { data } = await db.from("vibe_chat_prefs").select("email_on, blocked").maybeSingle();
  return { email_on: !!data?.email_on, blocked: (data?.blocked as string[]) ?? [] };
}
export async function savePrefs(userId: string, p: ChatPrefs): Promise<void> {
  if (DEMO) {
    demoPrefs = p;
    return;
  }
  const { error } = await db
    .from("vibe_chat_prefs")
    .upsert({ user_id: userId, email_on: p.email_on, blocked: p.blocked, updated_at: new Date().toISOString() });
  if (error) throw error;
}

/** New messages in one room, live. Returns the unsubscribe. */
export function watchRoom(room: string, onMessage: (m: ChatMessage) => void): () => void {
  if (DEMO) return () => {};
  const ch = supabase
    .channel(`chat-${room}-${Math.random().toString(36).slice(2, 8)}`)
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "vibe_chat_messages", filter: `room=eq.${room}` },
      (p: { new: ChatMessage }) => onMessage(p.new),
    )
    .subscribe();
  return () => {
    void supabase.removeChannel(ch);
  };
}

/* ---------- the unread count, for the profile menu ---------- */

let reads: Record<string, number> = {};
let inbox: ChatMessage[] = [];
let me: string | null = null;
let unread = 0;
const listeners = new Set<() => void>();

function recount() {
  const n = inbox.filter((m) => m.sender !== me && m.id > (reads[m.room] ?? 0)).length;
  if (n !== unread) {
    unread = n;
    listeners.forEach((l) => l());
  }
}

export async function refreshUnread(userId: string | null): Promise<void> {
  me = userId;
  if (!userId) {
    inbox = [];
    recount();
    return;
  }
  try {
    [inbox, reads] = await Promise.all([loadInbox(), loadReads()]);
  } catch {
    return;
  }
  recount();
}

export function unreadIn(room: string, latest: ChatMessage): boolean {
  return latest.sender !== me && latest.id > (reads[room] ?? 0);
}

/** Conversations with something I have not read. Polls once a minute while visible. */
export const chatDemo = DEMO;

export function useUnreadChats(userId: string | null | undefined): number {
  const n = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => unread,
  );
  useEffect(() => {
    if (!userId) {
      void refreshUnread(null);
      return;
    }
    // Not under a test browser: every script would wait on a network that is not there.
    if (typeof navigator !== "undefined" && navigator.webdriver && !location.search.includes("chat")) return;
    const tick = () => document.visibilityState === "visible" && void refreshUnread(userId);
    const first = window.setTimeout(tick, 3000);
    const every = window.setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(every);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [userId]);
  return n;
}

/* ---------- opening the chat sheet from anywhere ---------- */

type OpenArgs = { with?: string; name?: string };
const openers = new Set<(a: OpenArgs) => void>();
export function openChat(a: OpenArgs = {}) {
  openers.forEach((o) => o(a));
}
export function onOpenChat(fn: (a: OpenArgs) => void): () => void {
  openers.add(fn);
  return () => openers.delete(fn);
}

/** A tiny "now" that ticks every 30 s, for "2m ago". */
export function useNow(): number {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => {
    const i = window.setInterval(() => setT(Date.now()), 30_000);
    return () => window.clearInterval(i);
  }, []);
  return t;
}

export function ago(iso: string, now: number): string {
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
