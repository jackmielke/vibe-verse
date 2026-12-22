/**
 * Vibe Chat: the Lobby everybody shares, and direct messages between two
 * people, built from chosen words only (Jack, Dec 22 2026: "a very kind,
 * cool, little modern chat experience"). Opened over any page by
 * `openChat()` (ChatHost) and as the whole page at /messages.
 *
 * Nobody types. The composer is a word board (supabase/functions/vibe-chat/
 * words.ts): tap words to build a sentence, tap a word in the preview to take
 * it out, Send. The function refuses anything that is not on the board.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, Bell, BellOff, Delete, Flag, MoreHorizontal, PenSquare, Search, Send, Settings2, ShieldOff, X } from "lucide-react";
import { toast } from "sonner";
import { useVibeIdentity } from "@/hooks/use-vibe-identity";
import { useActiveCharacter } from "@/hooks/use-active-character";
import { characterFace } from "@/lib/characterFaces";
import VibeAuthDialog from "@/components/vibe-auth/VibeAuthDialog";
import { block as safetyBlock, report as safetyReport } from "@/safety/safety";
import { BOARDS, MAX_WORDS, render, wordById } from "../../supabase/functions/vibe-chat/words.ts";
import {
  LOBBY,
  ago,
  chatStatus,
  dmOther,
  dmRoom,
  fetchNames,
  findPeople,
  knownName,
  loadInbox,
  loadPrefs,
  loadReads,
  loadRoom,
  markRead,
  rememberName,
  savePrefs,
  sendMessage,
  useNow,
  watchRoom,
  type ChatMessage,
  type ChatPrefs,
  chatDemo,
  DEMO_ME,
} from "./api";

const MINE = "#7c5cff";

/** A small round face: the sender's character, or their initial. */
function Face({ char, name, size = 32 }: { char?: string | null; name: string; size?: number }) {
  const src = characterFace(char ?? undefined);
  const hue = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  return (
    <span
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold text-white"
      style={{ width: size, height: size, background: src ? "rgba(255,255,255,.07)" : `hsl(${hue} 55% 45%)`, fontSize: size * 0.42 }}
      aria-hidden
    >
      {src ? <img src={src} alt="" className="h-full w-full scale-[1.18] object-contain" /> : (name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}

function LobbyFace({ size = 40 }: { size?: number }) {
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full text-white"
      style={{ width: size, height: size, background: "radial-gradient(circle at 30% 30%, #9d86ff, #4b2fd6)", fontSize: size * 0.48 }}
      aria-hidden
    >
      🌐
    </span>
  );
}

interface Convo {
  room: string;
  other: string;
  name: string;
  char: string | null;
  last: ChatMessage | null;
  unread: boolean;
}

export default function ChatSheet({
  onClose,
  startWith,
  startName,
  page = false,
}: {
  onClose: () => void;
  startWith?: string;
  startName?: string;
  /** The whole page at /messages, rather than a sheet over a world. */
  page?: boolean;
}) {
  const id = useVibeIdentity();
  const { charId } = useActiveCharacter();
  const me = id.user?.id ?? (chatDemo ? DEMO_ME : null);
  const now = useNow();

  const [room, setRoom] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [settings, setSettings] = useState(false);
  const [signIn, setSignIn] = useState(false);
  const [convos, setConvos] = useState<Convo[]>([]);
  const [lobbyLast, setLobbyLast] = useState<ChatMessage | null>(null);
  const [prefs, setPrefs] = useState<ChatPrefs>({ email_on: false, blocked: [] });

  // Escape closes, and keys never reach the world underneath.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const refreshList = useCallback(async () => {
    try {
      const lobby = await loadRoom(LOBBY);
      setLobbyLast(lobby[lobby.length - 1] ?? null);
    } catch {
      /* offline */
    }
    if (!me) return;
    try {
      const [inbox, reads] = await Promise.all([loadInbox(), loadReads()]);
      const others = inbox.map((m) => dmOther(m.room, me)).filter(Boolean) as string[];
      const names = await fetchNames(others);
      setConvos(
        inbox
          .map((m) => {
            const other = dmOther(m.room, me)!;
            return {
              room: m.room,
              other,
              name: (m.sender === other ? m.sender_name : names[other]) || names[other] || "Friend",
              char: m.sender === other ? m.sender_char : null,
              last: m,
              unread: m.sender !== me && m.id > (reads[m.room] ?? 0),
            };
          })
          .filter((c) => c.other),
      );
    } catch {
      /* offline */
    }
  }, [me]);

  useEffect(() => {
    void refreshList();
    const t = window.setInterval(() => document.visibilityState === "visible" && void refreshList(), 20_000);
    return () => window.clearInterval(t);
  }, [refreshList]);

  useEffect(() => {
    if (me) void loadPrefs().then(setPrefs, () => {});
  }, [me]);

  // Arriving with somebody to talk to (an email link, "Message" on a name).
  useEffect(() => {
    if (startWith && me && startWith !== me) {
      if (startName) rememberName(startWith, startName);
      setRoom(dmRoom(me, startWith));
    }
  }, [startWith, startName, me]);

  const blocked = useMemo(() => new Set(prefs.blocked), [prefs.blocked]);

  const startDm = (other: string, name: string) => {
    if (!me) return setSignIn(true);
    if (other === me) return;
    rememberName(other, name);
    setPicking(false);
    setRoom(dmRoom(me, other));
  };

  const doBlock = async (other: string, name: string) => {
    if (!me) return;
    const next = { ...prefs, blocked: [...new Set([...prefs.blocked, other])] };
    setPrefs(next);
    safetyBlock({ id: other, name, world: "chat" });
    try {
      await savePrefs(me, next);
      toast(`Blocked ${name}. You won't see their messages.`);
    } catch {
      toast("Could not save that, try again");
    }
    setRoom(null);
  };

  const visibleConvos = convos.filter((c) => !blocked.has(c.other));
  const lobbyText = lobbyLast && !blocked.has(lobbyLast.sender) ? `${lobbyLast.sender_name}: ${render(lobbyLast.words)}` : "Say hi to everybody";

  const list = (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2 px-4 pb-3 pt-4">
        <h2 className="mr-auto font-heading text-[19px] font-bold">Messages</h2>
        {me && (
          <>
            <button
              type="button"
              onClick={() => setSettings(true)}
              className="rounded-full p-2 text-white/60 hover:bg-white/10 hover:text-white"
              aria-label="Chat settings"
              data-testid="chat-settings"
            >
              <Settings2 className="h-[18px] w-[18px]" />
            </button>
            <button
              type="button"
              onClick={() => setPicking(true)}
              className="rounded-full p-2 text-white/60 hover:bg-white/10 hover:text-white"
              aria-label="New message"
              data-testid="chat-new"
            >
              <PenSquare className="h-[18px] w-[18px]" />
            </button>
          </>
        )}
        <button type="button" onClick={onClose} className="rounded-full p-2 text-white/60 hover:bg-white/10 hover:text-white sm:hidden" aria-label="Close">
          <X className="h-5 w-5" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-3">
        <ConvoRow
          active={room === LOBBY}
          onClick={() => setRoom(LOBBY)}
          face={<LobbyFace />}
          title="The Lobby"
          sub={lobbyText}
          time={lobbyLast ? ago(lobbyLast.created_at, now) : ""}
          testid="chat-lobby"
        />
        {me && visibleConvos.length > 0 && <div className="px-3 pb-1 pt-4 text-[10.5px] uppercase tracking-[0.14em] text-white/35">Friends</div>}
        {visibleConvos.map((c) => (
          <ConvoRow
            key={c.room}
            active={room === c.room}
            onClick={() => setRoom(c.room)}
            face={<Face char={c.char} name={c.name} size={40} />}
            title={c.name}
            sub={c.last ? `${c.last.sender === me ? "You: " : ""}${render(c.last.words)}` : ""}
            time={c.last ? ago(c.last.created_at, now) : ""}
            unread={c.unread && room !== c.room}
          />
        ))}
        {me && visibleConvos.length === 0 && (
          <button
            type="button"
            onClick={() => setPicking(true)}
            className="mx-2 mt-4 flex w-[calc(100%-1rem)] items-center gap-3 rounded-2xl border border-dashed border-white/15 px-4 py-4 text-left text-[13px] text-white/60 hover:bg-white/[0.04]"
          >
            <PenSquare className="h-5 w-5 shrink-0 text-white/40" />
            Message a friend. Find them by name.
          </button>
        )}
        {!me && (
          <div className="mx-2 mt-4 rounded-2xl bg-white/[0.05] px-4 py-4 text-[13px] text-white/70">
            Sign in to chat with friends and say hi in the Lobby.
            <button
              type="button"
              onClick={() => setSignIn(true)}
              className="mt-3 block rounded-full bg-white px-4 py-2 text-[13px] font-semibold text-[#0b0d16]"
            >
              Sign in
            </button>
          </div>
        )}
      </div>
    </div>
  );

  const other = room && me ? dmOther(room, me) : null;
  const otherName = other ? convos.find((c) => c.other === other)?.name || knownName(other) || startName || "Friend" : "";

  const roomPane = room ? (
    <Room
      key={room}
      room={room}
      me={me}
      charId={charId}
      title={room === LOBBY ? "The Lobby" : otherName}
      other={other}
      blocked={blocked}
      onBack={() => setRoom(null)}
      onSent={refreshList}
      onSignIn={() => setSignIn(true)}
      onMessage={startDm}
      onBlock={doBlock}
    />
  ) : (
    <div className="hidden h-full flex-col items-center justify-center gap-3 text-center text-white/45 sm:flex">
      <span className="text-5xl" aria-hidden>
        💬
      </span>
      <p className="max-w-[240px] text-[13px]">Pick a chat, or say hi to everybody in the Lobby.</p>
    </div>
  );

  const body = (
    <div
      className={`relative flex w-full overflow-hidden border border-white/10 bg-[#0b0f1f] text-white shadow-2xl ${
        page ? "h-[100dvh] sm:h-[min(760px,92dvh)] sm:max-w-4xl sm:rounded-3xl" : "h-[88dvh] max-w-4xl rounded-t-3xl sm:h-[min(720px,88dvh)] sm:rounded-3xl"
      } duration-200 ease-out animate-in fade-in slide-in-from-bottom-4`}
      onClick={(e) => e.stopPropagation()}
      data-testid="chat-sheet"
    >
      <div className={`h-full w-full shrink-0 border-white/10 sm:block sm:w-[300px] sm:border-r ${room ? "hidden" : "block"}`}>{list}</div>
      <div className={`h-full min-w-0 flex-1 ${room ? "block" : "hidden sm:block"}`}>{roomPane}</div>
      <button
        type="button"
        onClick={onClose}
        className="absolute right-3 top-3 hidden rounded-full p-2 text-white/60 hover:bg-white/10 hover:text-white sm:block"
        aria-label="Close"
      >
        <X className="h-5 w-5" />
      </button>
      {picking && <PeoplePicker onPick={startDm} onClose={() => setPicking(false)} />}
      {settings && me && (
        <ChatSettings
          prefs={prefs}
          onChange={async (p) => {
            setPrefs(p);
            try {
              await savePrefs(me, p);
            } catch {
              toast("Could not save that, try again");
            }
          }}
          onClose={() => setSettings(false)}
        />
      )}
    </div>
  );

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/55 duration-150 animate-in fade-in sm:items-center sm:p-4"
      onClick={onClose}
      onKeyDown={(e) => e.stopPropagation()}
      onKeyUp={(e) => e.stopPropagation()}
      role="dialog"
      aria-modal="true"
      aria-label="Messages"
    >
      {body}
      <VibeAuthDialog open={signIn} onOpenChange={setSignIn} />
    </div>,
    document.body,
  );
}

function ConvoRow({
  active,
  onClick,
  face,
  title,
  sub,
  time,
  unread,
  testid,
}: {
  active: boolean;
  onClick: () => void;
  face: React.ReactNode;
  title: string;
  sub: string;
  time: string;
  unread?: boolean;
  testid?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testid}
      className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition ${active ? "bg-white/[0.09]" : "hover:bg-white/[0.05]"}`}
    >
      {face}
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className={`truncate text-[14px] ${unread ? "font-bold text-white" : "font-semibold text-white/90"}`}>{title}</span>
          <span className="ml-auto shrink-0 text-[11px] text-white/35">{time}</span>
        </span>
        <span className={`block truncate text-[12.5px] ${unread ? "text-white/85" : "text-white/45"}`}>{sub}</span>
      </span>
      {unread && <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: MINE, boxShadow: `0 0 10px ${MINE}` }} />}
    </button>
  );
}

function Room({
  room,
  me,
  charId,
  title,
  other,
  blocked,
  onBack,
  onSent,
  onSignIn,
  onMessage,
  onBlock,
}: {
  room: string;
  me: string | null;
  charId: string;
  title: string;
  other: string | null;
  blocked: Set<string>;
  onBack: () => void;
  onSent: () => void;
  onSignIn: () => void;
  onMessage: (id: string, name: string) => void;
  onBlock: (id: string, name: string) => void;
}) {
  const [msgs, setMsgs] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(true);
  const [menu, setMenu] = useState(false);
  const [who, setWho] = useState<ChatMessage | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const now = useNow();

  const add = useCallback((m: ChatMessage) => {
    setMsgs((prev) => (prev.some((p) => p.id === m.id) ? prev : [...prev, m].sort((a, b) => a.id - b.id)));
  }, []);

  useEffect(() => {
    let alive = true;
    loadRoom(room).then(
      (m) => {
        if (!alive) return;
        setMsgs(m);
        setMore(m.length >= 60);
        setLoading(false);
      },
      () => alive && setLoading(false),
    );
    const off = watchRoom(room, add);
    // Realtime can miss a beat; a slow poll catches anything it dropped.
    const poll = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      loadRoom(room).then((m) => m.forEach(add), () => {});
    }, 15_000);
    return () => {
      alive = false;
      off();
      window.clearInterval(poll);
    };
  }, [room, add]);

  const lastId = msgs.length ? msgs[msgs.length - 1].id : 0;
  useEffect(() => {
    if (me && lastId) void markRead(me, room, lastId);
  }, [me, room, lastId]);

  useEffect(() => {
    const el = scroller.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [msgs.length, loading]);

  const earlier = async () => {
    const first = msgs[0];
    if (!first) return;
    const el = scroller.current;
    const h = el?.scrollHeight ?? 0;
    const older = await loadRoom(room, first.id).catch(() => []);
    setMore(older.length >= 60);
    stick.current = false;
    setMsgs((prev) => [...older, ...prev]);
    requestAnimationFrame(() => {
      if (el) el.scrollTop = el.scrollHeight - h;
    });
  };

  const shown = msgs.filter((m) => !blocked.has(m.sender));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2.5 border-b border-white/10 px-3 py-3 sm:pr-14">
        <button type="button" onClick={onBack} className="rounded-full p-2 text-white/70 hover:bg-white/10 sm:hidden" aria-label="Back">
          <ArrowLeft className="h-5 w-5" />
        </button>
        {room === LOBBY ? <LobbyFace size={34} /> : <Face name={title} size={34} char={msgs.find((m) => m.sender === other)?.sender_char} />}
        <div className="mr-auto min-w-0">
          <div className="truncate text-[15px] font-semibold">{title}</div>
          <div className="text-[11.5px] text-white/45">{room === LOBBY ? "Everybody in the Vibe Verse" : "Direct message"}</div>
        </div>
        {other && (
          <div className="relative">
            <button type="button" onClick={() => setMenu((v) => !v)} className="rounded-full p-2 text-white/60 hover:bg-white/10" aria-label="More">
              <MoreHorizontal className="h-5 w-5" />
            </button>
            {menu && (
              <div className="absolute right-0 top-10 z-20 w-48 rounded-2xl border border-white/10 bg-[#14182c] p-1.5 shadow-xl">
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[13px] text-white/85 hover:bg-white/[0.07]"
                  onClick={() => {
                    setMenu(false);
                    void safetyReport({ id: other, name: title, world: "chat", text: shown.slice(-5).map((m) => render(m.words)).join(" / ") }, "chat").then(
                      () => toast("Thanks. Jack will take a look."),
                    );
                  }}
                >
                  <Flag className="h-4 w-4 text-white/50" /> Report
                </button>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[13px] text-rose-300 hover:bg-white/[0.07]"
                  onClick={() => {
                    setMenu(false);
                    onBlock(other, title);
                  }}
                >
                  <ShieldOff className="h-4 w-4" /> Block {title}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <div
        ref={scroller}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3"
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        data-testid="chat-messages"
      >
        {more && shown.length > 0 && (
          <button type="button" onClick={earlier} className="mx-auto mb-3 block rounded-full bg-white/[0.06] px-3 py-1 text-[12px] text-white/55 hover:bg-white/10">
            Earlier messages
          </button>
        )}
        {!loading && shown.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-white/45">
            <span className="text-4xl" aria-hidden>
              {room === LOBBY ? "🌐" : "👋"}
            </span>
            <p className="text-[13px]">{room === LOBBY ? "It's quiet in here. Say hi!" : `Say hi to ${title}!`}</p>
          </div>
        )}
        {shown.map((m, i) => {
          const prev = shown[i - 1];
          const mine = m.sender === me;
          const grouped = !!prev && prev.sender === m.sender && new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() < 180_000;
          const gap = !prev || new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() > 3_600_000;
          return (
            <div key={m.id}>
              {gap && (
                <div className="my-3 text-center text-[11px] text-white/30">
                  {new Date(m.created_at).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}
                </div>
              )}
              <div className={`flex items-end gap-2 ${mine ? "justify-end" : ""} ${grouped ? "mt-0.5" : "mt-2.5"}`}>
                {!mine && (
                  <span className="w-7 shrink-0">
                    {!grouped && room === LOBBY ? (
                      <button type="button" onClick={() => setWho(m)} aria-label={`About ${m.sender_name}`}>
                        <Face char={m.sender_char} name={m.sender_name} size={28} />
                      </button>
                    ) : !grouped ? (
                      <Face char={m.sender_char} name={m.sender_name} size={28} />
                    ) : null}
                  </span>
                )}
                <div className={`max-w-[78%] ${mine ? "items-end" : "items-start"} flex flex-col`}>
                  {!mine && !grouped && room === LOBBY && (
                    <button type="button" onClick={() => setWho(m)} className="mb-0.5 ml-1 text-[11.5px] font-semibold text-white/55 hover:text-white">
                      {m.sender_name}
                    </button>
                  )}
                  <div
                    className={`px-3.5 py-2 text-[14.5px] leading-snug duration-200 animate-in fade-in zoom-in-95 ${
                      mine ? "rounded-[18px] rounded-br-md text-white" : "rounded-[18px] rounded-bl-md bg-white/[0.09] text-white/95"
                    }`}
                    style={mine ? { background: MINE } : undefined}
                    title={ago(m.created_at, now)}
                  >
                    {render(m.words)}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {who && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/50" onClick={() => setWho(null)}>
          <div className="w-64 rounded-3xl border border-white/10 bg-[#14182c] p-5 text-center" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-center">
              <Face char={who.sender_char} name={who.sender_name} size={64} />
            </div>
            <div className="mt-3 text-[16px] font-semibold">{who.sender_name}</div>
            {who.sender !== me && (
              <button
                type="button"
                onClick={() => {
                  const w = who;
                  setWho(null);
                  onMessage(w.sender, w.sender_name);
                }}
                className="mt-4 w-full rounded-full px-4 py-2.5 text-[13.5px] font-semibold text-white"
                style={{ background: MINE }}
              >
                Message {who.sender_name}
              </button>
            )}
            {who.sender !== me && me && (
              <button
                type="button"
                onClick={() => {
                  const w = who;
                  setWho(null);
                  onBlock(w.sender, w.sender_name);
                }}
                className="mt-2 w-full rounded-full px-4 py-2 text-[12.5px] text-white/50 hover:text-rose-300"
              >
                Block
              </button>
            )}
          </div>
        </div>
      )}

      {me ? (
        <Composer
          onSend={async (words) => {
            stick.current = true;
            const res = await sendMessage(room, words, charId);
            if (res.message) add(res.message);
            onSent();
          }}
        />
      ) : (
        <div className="border-t border-white/10 p-3">
          <button type="button" onClick={onSignIn} className="w-full rounded-full bg-white py-2.5 text-[13.5px] font-semibold text-[#0b0d16]">
            Sign in to chat
          </button>
        </div>
      )}
    </div>
  );
}

function Composer({ onSend }: { onSend: (words: string[]) => Promise<void> }) {
  const [words, setWords] = useState<string[]>([]);
  const [board, setBoard] = useState(BOARDS[0].key);
  const [sending, setSending] = useState(false);
  const current = BOARDS.find((b) => b.key === board) ?? BOARDS[0];
  const full = words.length >= MAX_WORDS;
  const canSend = words.some((w) => !wordById(w)?.glue) && !sending;

  const send = async () => {
    if (!canSend) return;
    setSending(true);
    try {
      await onSend(words);
      setWords([]);
      setBoard(BOARDS[0].key);
    } catch (e) {
      toast((e as Error).message || "Could not send, try again");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="border-t border-white/10 bg-black/20" data-testid="chat-composer">
      <div className="flex min-h-[52px] items-center gap-2 px-3 pt-2.5">
        <div className="flex min-h-[38px] min-w-0 flex-1 flex-wrap items-center gap-1 rounded-[20px] border border-white/10 bg-white/[0.04] px-2 py-1.5">
          {words.length === 0 && <span className="px-1.5 text-[13.5px] text-white/35">Tap words below to make a message</span>}
          {words.map((w, i) => (
            <button
              key={`${w}-${i}`}
              type="button"
              onClick={() => setWords((ws) => ws.filter((_, j) => j !== i))}
              className="rounded-full bg-white/[0.1] px-2.5 py-0.5 text-[13.5px] text-white duration-150 animate-in zoom-in-90 hover:bg-rose-400/30"
              title="Tap to take it out"
            >
              {wordById(w)?.text}
            </button>
          ))}
        </div>
        {words.length > 0 && (
          <button type="button" onClick={() => setWords((ws) => ws.slice(0, -1))} className="rounded-full p-2 text-white/50 hover:bg-white/10 hover:text-white" aria-label="Take out the last word">
            <Delete className="h-5 w-5" />
          </button>
        )}
        <button
          type="button"
          onClick={send}
          disabled={!canSend}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white transition disabled:opacity-30"
          style={{ background: MINE }}
          aria-label="Send"
          data-testid="chat-send"
        >
          <Send className="h-[18px] w-[18px]" />
        </button>
      </div>
      <div className="flex gap-1 overflow-x-auto px-3 pb-1 pt-2 [scrollbar-width:none]">
        {BOARDS.map((b) => (
          <button
            key={b.key}
            type="button"
            onClick={() => setBoard(b.key)}
            className={`shrink-0 rounded-full px-3 py-1 text-[12.5px] transition ${b.key === board ? "bg-white text-[#0b0d16]" : "bg-white/[0.06] text-white/65 hover:bg-white/10"}`}
          >
            <span aria-hidden>{b.emoji}</span> {b.label}
          </button>
        ))}
      </div>
      <div className="flex max-h-[150px] flex-wrap gap-1.5 overflow-y-auto overscroll-contain px-3 pb-3 pt-1.5 sm:max-h-[170px]" data-testid="chat-board">
        {current.words.map((w) => (
          <button
            key={w.id}
            type="button"
            disabled={full}
            onClick={() => setWords((ws) => (ws.length >= MAX_WORDS ? ws : [...ws, w.id]))}
            className={`rounded-full border border-white/10 px-3 py-1.5 text-[13px] text-white/90 transition hover:border-white/25 hover:bg-white/[0.08] active:scale-95 disabled:opacity-40 ${
              current.key === "emoji" ? "px-2 text-[19px] leading-none" : ""
            }`}
          >
            {w.text}
          </button>
        ))}
      </div>
    </div>
  );
}

function PeoplePicker({ onPick, onClose }: { onPick: (id: string, name: string) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (q.trim().length < 2) {
      setPeople([]);
      return;
    }
    setBusy(true);
    const t = window.setTimeout(() => {
      findPeople(q.trim()).then(
        (r) => {
          setPeople(r.people);
          setBusy(false);
        },
        () => setBusy(false),
      );
    }, 300);
    return () => window.clearTimeout(t);
  }, [q]);
  return (
    <div className="absolute inset-0 z-40 flex flex-col bg-[#0b0f1f]">
      <div className="flex items-center gap-2 border-b border-white/10 px-3 py-3">
        <button type="button" onClick={onClose} className="rounded-full p-2 text-white/70 hover:bg-white/10" aria-label="Back">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="text-[15px] font-semibold">New message</div>
      </div>
      <div className="px-4 pt-4">
        <label className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.05] px-3 py-2.5">
          <Search className="h-4 w-4 text-white/40" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Find a friend by name"
            className="w-full bg-transparent text-[14px] text-white outline-none placeholder:text-white/35"
            data-testid="chat-search"
          />
        </label>
        <p className="px-1 pt-2 text-[11.5px] text-white/35">Names are the only thing you type. Messages are made of chosen words, so chat stays kind.</p>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {busy && <div className="px-3 py-3 text-[13px] text-white/40">Looking…</div>}
        {!busy && q.trim().length >= 2 && people.length === 0 && <div className="px-3 py-3 text-[13px] text-white/40">Nobody by that name yet.</div>}
        {people.map((p) => (
          <button key={p.id} type="button" onClick={() => onPick(p.id, p.name)} className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left hover:bg-white/[0.05]">
            <Face name={p.name} size={38} />
            <span className="text-[14px] font-medium">{p.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function ChatSettings({ prefs, onChange, onClose }: { prefs: ChatPrefs; onChange: (p: ChatPrefs) => void; onClose: () => void }) {
  const [status, setStatus] = useState<{ emailReady: boolean; hasEmail: boolean } | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    chatStatus().then(setStatus, () => setStatus({ emailReady: false, hasEmail: true }));
    if (prefs.blocked.length) void fetchNames(prefs.blocked).then(setNames);
  }, [prefs.blocked]);
  return (
    <div className="absolute inset-0 z-40 flex flex-col bg-[#0b0f1f]">
      <div className="flex items-center gap-2 border-b border-white/10 px-3 py-3">
        <button type="button" onClick={onClose} className="rounded-full p-2 text-white/70 hover:bg-white/10" aria-label="Back">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="text-[15px] font-semibold">Chat settings</div>
      </div>
      <div className="mx-auto w-full max-w-md space-y-3 px-4 py-4">
        <button
          type="button"
          onClick={() => onChange({ ...prefs, email_on: !prefs.email_on })}
          className="flex w-full items-center gap-3 rounded-2xl bg-white/[0.05] px-4 py-3.5 text-left"
          data-testid="chat-email-toggle"
          role="switch"
          aria-checked={prefs.email_on}
        >
          {prefs.email_on ? <Bell className="h-5 w-5 text-white" /> : <BellOff className="h-5 w-5 text-white/45" />}
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-semibold">Email me about new messages</span>
            <span className="block text-[12px] text-white/45">When a friend messages you. At most one email per chat every 15 minutes.</span>
          </span>
          <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${prefs.email_on ? "" : "bg-white/15"}`} style={prefs.email_on ? { background: MINE } : undefined}>
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${prefs.email_on ? "left-[22px]" : "left-0.5"}`} />
          </span>
        </button>
        {status && !status.hasEmail && <p className="px-1 text-[12px] text-amber-200/80">Your account has no email address, so there is nowhere to send these.</p>}
        {status && status.hasEmail && !status.emailReady && prefs.email_on && (
          <p className="px-1 text-[12px] text-white/45">Saved. Emails start going out very soon, once the mail service is switched on.</p>
        )}
        <div className="pt-3 text-[10.5px] uppercase tracking-[0.14em] text-white/35">Blocked</div>
        {prefs.blocked.length === 0 && <p className="text-[13px] text-white/40">Nobody. If someone bothers you, tap ··· in your chat with them, then Block.</p>}
        {prefs.blocked.map((b) => (
          <div key={b} className="flex items-center gap-3 rounded-2xl bg-white/[0.04] px-3 py-2.5">
            <Face name={names[b] ?? "?"} size={30} />
            <span className="flex-1 text-[13.5px]">{names[b] ?? "Someone"}</span>
            <button type="button" onClick={() => onChange({ ...prefs, blocked: prefs.blocked.filter((x) => x !== b) })} className="rounded-full px-3 py-1 text-[12px] text-white/60 hover:bg-white/10">
              Unblock
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
