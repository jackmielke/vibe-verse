/**
 * Talking to Vibe City's pedestrians.
 *
 * Shows a "Talk to Rosa (T)" pill while somebody is in reach, and a small
 * chat panel once you start. Each line goes to `folk-chat`, which keeps the
 * personalities; when that is unreachable the person answers from their own
 * lines in `cast.ts`, so the conversation never just stops. Replies also
 * appear as a speech bubble over their head, for anyone watching.
 *
 * Folk with a `voice` (Nimbus, on Vibe Island's plaza) also take a spoken
 * call: the panel grows a Talk out loud button, the transcript replaces the
 * typed chat, and once the call is live it follows you as a pill at the top
 * of the screen wherever you go (see `voiceCall.ts`).
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { voiceCall, type CallState } from "./voiceCall";
import { supabase } from "@/integrations/supabase/client";
import type { FolkDef } from "./cast";
import { LOOKALIKE_TOTAL, markFound } from "./found";

export interface FolkChatProps {
  near: FolkDef | null;
  open: FolkDef | null;
  look: string;
  onOpen(def: FolkDef): void;
  onClose(): void;
  /** Show their reply over their head. */
  onSay(id: string, text: string): void;
}

type Line = { role: "user" | "assistant"; content: string };

export function folkFallback(def: FolkDef, turn: number): string {
  return turn < def.lines.length ? def.lines[turn] : def.lines[Math.floor(Math.random() * def.lines.length)];
}

export default function FolkChat({ near, open, look, onOpen, onClose, onSay }: FolkChatProps) {
  const [lines, setLines] = useState<Line[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const turns = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const memory = useRef(new Map<string, Line[]>());
  const call = useSyncExternalStore(voiceCall.subscribe, voiceCall.get);
  const onCall = !!open && call.def?.id === open.id && call.status !== "idle";
  const [found, setFound] = useState<{ count: number; fresh: boolean } | null>(null);

  // Opening somebody restores what you said to them earlier this visit, and
  // a first hello comes from their own lines at once.
  useEffect(() => {
    if (!open) return;
    setFound(open.kind === "lookalike" ? markFound(open.id) : null);
    const prev = memory.current.get(open.id);
    if (prev?.length) {
      setLines(prev);
    } else {
      const hi = folkFallback(open, 0);
      const first: Line[] = [{ role: "assistant", content: hi }];
      setLines(first);
      onSay(open.id, hi);
      turns.current = 1;
    }
    setTimeout(() => inputRef.current?.focus(), 30);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open?.id]);

  useEffect(() => {
    if (open) memory.current.set(open.id, lines);
  }, [lines, open]);

  const send = async () => {
    const text = draft.trim();
    if (!open || !text || busy) return;
    setDraft("");
    // On a live call, typing is just another way of talking.
    if (onCall && voiceCall.send(text.slice(0, 300))) return;
    const next: Line[] = [...lines, { role: "user", content: text.slice(0, 300) }];
    setLines(next);
    setBusy(true);
    let reply = "";
    // A voice character's personality lives in their voice agent, not in
    // folk-chat, so typed words before a call get their own lines.
    if (!open.voice || open.typedChat) try {
      const { data, error } = await supabase.functions.invoke("folk-chat", { body: { id: open.id, messages: next.slice(-10), look } });
      if (!error && data && typeof (data as { reply?: unknown }).reply === "string") reply = (data as { reply: string }).reply;
    } catch {
      /* fall through to their own lines */
    }
    if (!reply) reply = folkFallback(open, turns.current);
    turns.current++;
    setLines((l) => [...l, { role: "assistant", content: reply }]);
    onSay(open.id, reply);
    setBusy(false);
    setTimeout(() => inputRef.current?.focus(), 10);
  };

  const pill = call.status !== "idle" && call.def && call.def.id !== open?.id ? <CallPill call={call} /> : null;

  if (!open) {
    if (!near) return pill;
    return (
      <>
      {pill}
      <div className="pointer-events-none fixed inset-x-0 bottom-36 z-40 flex justify-center md:bottom-24" data-folk-pill>
        <button
          className="pointer-events-auto rounded-full bg-violet-600/90 px-4 py-2 text-sm font-semibold text-white shadow-lg backdrop-blur hover:bg-violet-500"
          onClick={(e) => {
            onOpen(near);
            e.currentTarget.blur();
          }}
        >
          {near.voice ? "🎙️" : "💬"} Talk to {near.name} <span className="ml-1 hidden rounded bg-white/20 px-1.5 text-xs md:inline">T</span>
        </button>
      </div>
      </>
    );
  }

  const shown: Line[] = onCall && call.lines.length ? call.lines.filter((l) => l.who !== "tool").map((l) => ({ role: l.who === "you" ? "user" : "assistant", content: l.text })) : lines;
  const toolNotes = onCall ? call.lines.filter((l) => l.who === "tool").slice(-3) : [];

  return (
    <>
    {pill}
    <div
      className="fixed bottom-4 left-1/2 z-50 w-[min(26rem,calc(100vw-2rem))] -translate-x-1/2 rounded-2xl border border-white/15 bg-slate-950/85 p-3 text-white shadow-2xl backdrop-blur-md"
      onKeyDown={(e) => e.stopPropagation()}
      onKeyUp={(e) => e.stopPropagation()}
    >
      <div className="mb-2 flex items-center justify-between">
        <div>
          <div className="text-sm font-bold">{open.name}</div>
          <div className="text-xs text-white/60">{open.role}</div>
          {found && (
            <div className={`mt-0.5 text-[11px] font-semibold ${found.fresh ? "text-amber-300" : "text-white/50"}`}>
              ⭐ {found.fresh ? "Lookalike found! " : "Lookalike · "}
              {found.count} of {LOOKALIKE_TOTAL}
            </div>
          )}
        </div>
        <button className="rounded-full px-2 py-1 text-xs text-white/70 hover:bg-white/10" onClick={onClose} aria-label="Stop talking">
          Bye ✕
        </button>
      </div>
      {open.voice && <VoiceBar def={open} call={call} onCall={onCall} />}
      <div className="mb-2 max-h-48 space-y-1.5 overflow-y-auto text-sm">
        {shown.map((l, i) => (
          <div key={i} className={l.role === "user" ? "text-right" : ""}>
            <span className={`inline-block rounded-xl px-2.5 py-1.5 ${l.role === "user" ? "bg-violet-600/80" : "bg-white/10"}`}>{l.content}</span>
          </div>
        ))}
        {busy && <div className="text-xs text-white/50">{open.name} is thinking…</div>}
        {toolNotes.map((t, i) => (
          <div key={"t" + i} className="text-center text-xs font-semibold text-sky-300">
            {t.text}
          </div>
        ))}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <input
          ref={inputRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
          }}
          maxLength={300}
          placeholder={onCall ? `Or type to ${open.name}…` : `Say something to ${open.name}…`}
          className="min-w-0 flex-1 rounded-full bg-white/10 px-3 py-2 text-sm outline-none placeholder:text-white/40 focus:bg-white/15"
        />
        <button type="submit" disabled={busy || !draft.trim()} className="rounded-full bg-violet-600 px-3 py-2 text-sm font-semibold disabled:opacity-40">
          Send
        </button>
      </form>
    </div>
    </>
  );
}

/** The voice controls inside a voice character's chat panel. */
function VoiceBar({ def, call, onCall }: { def: FolkDef; call: CallState; onCall: boolean }) {
  const live = onCall && call.status === "live";
  const connecting = onCall && call.status === "connecting";
  const busyElsewhere = call.status !== "idle" && !onCall;
  return (
    <div className="mb-2 rounded-xl bg-sky-500/10 p-2">
      {live ? (
        <div className="flex items-center gap-2">
          <span className={`inline-block h-2.5 w-2.5 rounded-full ${call.speaking ? "animate-ping bg-sky-300" : "bg-emerald-400"}`} />
          <span className="flex-1 text-sm">{call.speaking ? `${def.name} is talking…` : "Listening. Just talk!"}</span>
          <button className="rounded-full bg-rose-600/90 px-3 py-1.5 text-xs font-semibold hover:bg-rose-500" onClick={() => void voiceCall.stop()}>
            Hang up
          </button>
        </div>
      ) : (
        <button
          disabled={connecting || busyElsewhere}
          className="w-full rounded-full bg-sky-500 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-60"
          onClick={() => void voiceCall.start(def)}
        >
          {connecting ? "Calling…" : busyElsewhere ? `On a call with ${call.def?.name}` : "🎙️ Talk out loud"}
        </button>
      )}
      {call.error && call.def?.id === def.id && <div className="mt-1.5 text-xs text-rose-300">{call.error}</div>}
      {!live && !connecting && !(call.error && call.def?.id === def.id) && (
        <div className="mt-1.5 text-center text-[11px] text-white/55">Ask for an aurora, a storm, the airshow, or a trip anywhere.</div>
      )}
    </div>
  );
}

/** A live call you walked away from (or got teleported out of). */
function CallPill({ call }: { call: CallState }) {
  const last = [...call.lines].reverse().find((l) => l.who === "them");
  return (
    <div className="pointer-events-none fixed inset-x-0 top-16 z-50 flex justify-center px-4">
      <div className="pointer-events-auto flex max-w-md items-center gap-2 rounded-full border border-sky-300/30 bg-slate-950/85 py-1.5 pl-3 pr-1.5 text-white shadow-xl backdrop-blur">
        <span className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${call.speaking ? "animate-ping bg-sky-300" : call.status === "live" ? "bg-emerald-400" : "bg-amber-300"}`} />
        <span className="min-w-0 truncate text-xs">
          <b>🎙️ {call.def?.name}</b>
          <span className="text-white/70"> · {call.status === "connecting" ? "calling…" : last ? last.text : "on the line"}</span>
        </span>
        <button className="shrink-0 rounded-full bg-rose-600/90 px-2.5 py-1 text-xs font-semibold hover:bg-rose-500" onClick={() => void voiceCall.stop()}>
          Hang up
        </button>
      </div>
    </div>
  );
}
