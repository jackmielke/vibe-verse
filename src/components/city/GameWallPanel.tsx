/**
 * The Vibe Arcade's Game Wall: every other game in the Vibe Verse, one tap
 * from the arcade floor. The list is the registry's (`gameWallList`), so a
 * new game shows up here by itself.
 */
import { useEffect, useMemo, useState } from "react";
import type { WorldEntry } from "@/worlds/registry";
import { artFor } from "@/worlds/art";

export function GameWallPanel(props: { games: WorldEntry[]; onPick: (g: WorldEntry) => void; onClose: () => void }) {
  const { games, onPick, onClose } = props;
  const [q, setQ] = useState("");
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? games.filter((g) => g.name.toLowerCase().includes(s) || g.blurb.toLowerCase().includes(s)) : games;
  }, [games, q]);

  return (
    <div className="pointer-events-auto fixed inset-x-3 top-[8vh] bottom-[8vh] z-[60] mx-auto flex max-w-3xl flex-col rounded-2xl border border-cyan-300/30 bg-[#0a0618]/95 p-4 text-white shadow-[0_0_40px_rgba(56,232,255,0.25)] backdrop-blur-md">
      <div className="mb-3 flex items-center gap-3">
        <div className="text-lg font-bold tracking-wide">🕹️ Game Wall</div>
        <div className="text-xs text-white/60">{games.length} games, all playable right here</div>
        <button onClick={onClose} className="ml-auto rounded-full px-2 text-white/70 hover:bg-white/10 hover:text-white" aria-label="Close">
          ✕
        </button>
      </div>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => e.stopPropagation()}
        onKeyUp={(e) => e.stopPropagation()}
        placeholder="Find a game"
        className="mb-3 w-full rounded-lg border border-white/15 bg-white/10 px-3 py-2 text-sm outline-none focus:border-cyan-300/70"
      />
      <div className="grid flex-1 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
        {shown.map((g) => {
          const art = artFor(g.key);
          return (
            <button
              key={g.key}
              onClick={() => onPick(g)}
              className="group relative flex h-28 flex-col justify-end overflow-hidden rounded-xl border text-left transition hover:scale-[1.02]"
              style={{ borderColor: `${g.accent}88`, background: `linear-gradient(160deg, ${g.accent}33, #0a0618)` }}
            >
              {art && <img src={art} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-60 transition group-hover:opacity-80" />}
              <div className="relative bg-gradient-to-t from-black/85 to-transparent p-2">
                <div className="text-sm font-semibold leading-tight">
                  {g.emoji} {g.name}
                </div>
                <div className="line-clamp-1 text-[11px] text-white/70">{g.blurb}</div>
              </div>
            </button>
          );
        })}
        {!shown.length && <div className="col-span-full py-8 text-center text-sm text-white/60">No game called that yet. Ask Vibey to build it.</div>}
      </div>
    </div>
  );
}
