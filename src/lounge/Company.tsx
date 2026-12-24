/**
 * Who is here: the guest list (everybody in the Vibe Verse, any of them can
 * come up) and the conversation once you walk over to one of them.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { characterArt } from "@/lib/characterArt";
import { characterFace } from "@/lib/characterFaces";
import { CHARACTERS } from "@/lib/characters";
import type { GuestInfo } from "./guests";

const SERIF = "'Cormorant Garamond', 'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif";
const GLASS = { background: "rgba(18,12,8,.78)", border: "1px solid rgba(244,234,214,.16)", backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)", color: "#f4ead6" } as const;
const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d9b26a]";
const portrait = (id: string) => characterArt(id) ?? characterFace(id);
function Face({ id, emoji, size }: { id: string; emoji: string; size: number }) {
  const src = portrait(id);
  return src ? <img src={src} alt="" loading="lazy" draggable={false} style={{ width: size, height: size, objectFit: "contain" }} /> : <span aria-hidden style={{ fontSize: size * 0.55, lineHeight: `${size}px` }}>{emoji}</span>;
}

export function GuestList({ phone, guests, full, onInvite, onHome, onEverybodyHome, onClose }: { phone: boolean; guests: GuestInfo[]; full: boolean; onInvite(id: string): void; onHome(key: number): void; onEverybodyHome(): void; onClose(): void }) {
  const [q, setQ] = useState(""); const here = useMemo(() => new Map(guests.map((g) => [g.id, g])), [guests]);
  const list = useMemo(() => { const s = q.trim().toLowerCase(); return s ? CHARACTERS.filter((c) => c.label.toLowerCase().includes(s)) : CHARACTERS; }, [q]);
  // Whoever was here when the list opened leads it; tiles never jump under a finger.
  const [first] = useState(() => new Set(guests.map((g) => g.id))); const shown = useMemo(() => [...list.filter((c) => first.has(c.id)), ...list.filter((c) => !first.has(c.id))], [list, first]);
  return (
    <div role="dialog" aria-label="Guests" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }} className="absolute flex flex-col overflow-hidden rounded-2xl"
      style={{ ...GLASS, zIndex: 3, ...(phone ? { left: 8, right: 8, bottom: "max(8px, env(safe-area-inset-bottom))", height: "56vh" } : { right: 14, top: 66, bottom: 24, width: 348 }) }}>
      <div className="flex items-center justify-between gap-3 px-4 pt-3 pb-2">
        <div style={{ fontFamily: SERIF, fontSize: 25, lineHeight: 1.1 }}>Guests</div>
        <div className="flex items-center gap-1">
          {guests.length > 0 && <button type="button" onClick={onEverybodyHome} className={`rounded-full px-3 text-sm ${FOCUS}`} style={{ minHeight: 40, color: "#d9c6a2" }}>Send everybody home</button>}
          <button type="button" aria-label="Close" onClick={onClose} className={`rounded-full text-lg ${FOCUS}`} style={{ width: 40, height: 40 }}>✕</button>
        </div>
      </div>
      <div className="px-4 pb-3"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find somebody" aria-label="Find somebody" className={`w-full rounded-full px-4 ${FOCUS}`} style={{ height: 40, fontSize: 16, background: "rgba(244,234,214,.09)", color: "#f4ead6" }} /></div>
      {full && <div className="px-4 pb-2 text-sm" style={{ color: "#d9c6a2" }}>The room is full. Send somebody home to invite another.</div>}
      <div className="grid flex-1 gap-1 overflow-y-auto px-3 pb-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(92px, 1fr))", alignContent: "start", overscrollBehavior: "contain" }}>
        {shown.map((c) => {
          const g = here.get(c.id); const off = !g && full;
          return (
            <button key={c.id} type="button" aria-pressed={!!g} disabled={off} title={c.blurb} onClick={() => (g ? onHome(g.key) : onInvite(c.id))} className={`flex flex-col items-center rounded-xl px-1 py-2 ${FOCUS}`}
              style={{ background: g ? "rgba(234,210,160,.2)" : "transparent", boxShadow: g ? "inset 0 0 0 1px rgba(234,210,160,.7)" : undefined, opacity: off ? 0.4 : 1, contentVisibility: "auto", containIntrinsicSize: "92px 116px" }}>
              <Face id={c.id} emoji={c.emoji} size={68} />
              <span className="mt-1 text-center text-xs leading-tight">{c.label}</span>
              {g && <span className="mt-0.5 text-[11px]" style={{ color: "#ead2a0" }}>{g.ready ? "Here" : "On the way"}</span>}
            </button>
          );
        })}
        {!list.length && <div className="col-span-full px-2 py-6 text-center text-sm" style={{ color: "#d9c6a2" }}>Nobody by that name.</div>}
      </div>
    </div>
  );
}

type Line = { role: "user" | "assistant"; content: string };
/** What was said earlier this visit, so going back to somebody picks it up. */
const said = new Map<string, Line[]>();
const SHY = ["Ask me again in a minute. I am watching the light.", "I had a very good answer to that and the sea took it.", "Let us just listen to the room for a bit."];

export function Talk({ phone, who, look, room, onClose }: { phone: boolean; room: string; who: { id: string; label: string; hello: string }; look: "sunset" | "night"; onClose(): void }) {
  const [lines, setLines] = useState<Line[]>(() => said.get(who.id) ?? [{ role: "assistant", content: who.hello }]); const [draft, setDraft] = useState(""); const [busy, setBusy] = useState(false); const input = useRef<HTMLInputElement>(null); const alive = useRef(true);
  useEffect(() => { alive.current = true; if (!phone) input.current?.focus(); return () => { alive.current = false; }; }, [phone]);
  useEffect(() => { said.set(who.id, lines); }, [who.id, lines]);
  const send = async () => {
    const text = draft.trim().slice(0, 300); if (!text || busy) return; setDraft(""); setBusy(true); const next: Line[] = [...lines, { role: "user", content: text }]; setLines(next); let reply = "";
    try { const { data, error } = await supabase.functions.invoke("folk-chat", { body: { id: `${room}:${who.id}`, messages: next.slice(-10), look } }); if (!error && typeof (data as { reply?: unknown } | null)?.reply === "string") reply = (data as { reply: string }).reply; } catch { /* they go quiet instead */ }
    if (!alive.current) { said.set(who.id, [...next, { role: "assistant", content: reply || SHY[0] }]); return; }
    setLines([...next, { role: "assistant", content: reply || SHY[next.length % SHY.length] }]); setBusy(false);
  };
  const last = lines[lines.length - 1]; const theirs = [...lines].reverse().find((l) => l.role === "assistant"); const mine = busy && last.role === "user" ? last.content : null;
  return (
    <div className="absolute left-1/2 flex flex-col items-center gap-3" style={{ transform: "translateX(-50%)", bottom: phone ? "max(16px, env(safe-area-inset-bottom))" : 34, width: "min(620px, calc(100vw - 24px))", zIndex: 2 }} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}>
      <div aria-live="polite" className="text-center" style={{ textShadow: "0 1px 14px rgba(0,0,0,.9), 0 0 3px rgba(0,0,0,.7)", color: "#f4ead6" }}>
        <div className="text-sm" style={{ color: "#ead2a0" }}>{who.label}</div>
        <div style={{ fontFamily: SERIF, fontSize: phone ? 21 : 27, lineHeight: 1.22, textWrap: "balance", opacity: busy ? 0.45 : 1, transition: "opacity .25s" }}>{theirs?.content}</div>
        {mine && <div className="mt-1 text-sm" style={{ opacity: 0.85 }}>You: {mine}</div>}
      </div>
      <form className="flex w-full items-center gap-2 rounded-full p-1" style={GLASS} onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <input ref={input} value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={300} placeholder={`Say something to ${who.label}`} aria-label={`Say something to ${who.label}`} className="min-w-0 flex-1 bg-transparent px-4 outline-none" style={{ height: 40, fontSize: 16, color: "#f4ead6" }} />
        <button type="submit" disabled={busy || !draft.trim()} className={`rounded-full px-4 text-sm font-medium ${FOCUS}`} style={{ minHeight: 40, background: "#ead2a0", color: "#1c130a", opacity: busy || !draft.trim() ? 0.45 : 1 }}>Say it</button>
        <button type="button" onClick={onClose} className={`rounded-full px-3 text-sm ${FOCUS}`} style={{ minHeight: 40 }}>Bye</button>
      </form>
    </div>
  );
}
