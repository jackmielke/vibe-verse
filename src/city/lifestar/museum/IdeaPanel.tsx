/**
 * The Star Desk in the Unknown: build an idea from chosen words and let it
 * go as a star. No typing, on purpose (see vibe-stars/ideas.ts).
 */
import { useEffect, useState } from "react";
import { LISTS, ideaText, type Idea } from "../../../../supabase/functions/vibe-stars/ideas.ts";

const glass = { background: "rgba(10,8,30,0.9)" };
const HEAD = ["Start", "Who", "Could", "What"];

export function IdeaPanel(props: { onLeave: (idea: Idea) => void; onClose: () => void }) {
  const [idea, setIdea] = useState<Idea>(["what_if", "robots", "paint", "the_sky"]);
  const [tab, setTab] = useState(1);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") props.onClose();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [props]);
  const set = (i: number, id: string) => {
    const n = [...idea] as Idea;
    n[i] = id;
    setIdea(n);
    if (i < 3) setTab(i + 1);
  };
  const surprise = () => setIdea(LISTS.map((l) => l[Math.floor(Math.random() * l.length)].id) as Idea);
  return (
    <div className="pointer-events-auto fixed inset-x-2 bottom-24 z-40 mx-auto max-w-xl rounded-3xl border border-violet-200/30 p-4 text-white shadow-2xl sm:bottom-28" style={glass} data-star-ideas>
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-bold uppercase tracking-[0.3em] text-violet-200">The Star Desk</div>
        <button type="button" onClick={props.onClose} className="rounded-full border border-white/20 px-3 py-1 text-xs">
          Close
        </button>
      </div>
      <div className="my-3 text-center font-serif text-xl text-amber-50 sm:text-2xl" data-idea-text>
        {ideaText(idea)}
      </div>
      <div className="mb-2 flex justify-center gap-1">
        {HEAD.map((h, i) => (
          <button key={h} type="button" onClick={() => setTab(i)} className={`rounded-full px-3 py-1 text-xs font-bold ${tab === i ? "bg-violet-300/25 text-violet-50" : "text-white/60"}`}>
            {h}
          </button>
        ))}
      </div>
      <div className="flex max-h-40 flex-wrap justify-center gap-1.5 overflow-y-auto">
        {LISTS[tab].map((w) => (
          <button key={w.id} type="button" onClick={() => set(tab, w.id)} className={`rounded-full border px-2.5 py-1 text-sm ${idea[tab] === w.id ? "border-amber-200 bg-amber-200/20" : "border-white/15 hover:bg-white/5"}`}>
            {w.text}
          </button>
        ))}
      </div>
      <div className="mt-3 flex justify-center gap-2">
        <button type="button" onClick={surprise} className="rounded-full border border-white/20 px-4 py-2 text-sm">
          Surprise me
        </button>
        <button type="button" onClick={() => props.onLeave(idea)} className="rounded-full bg-amber-200 px-5 py-2 text-sm font-extrabold text-[#1a1030]" data-idea-leave>
          Let it go as a star
        </button>
      </div>
      <div className="mt-2 text-center text-[11px] text-white/50">Ideas are made only of these words, so the sky stays kind. Everyone who visits can read the stars.</div>
    </div>
  );
}
