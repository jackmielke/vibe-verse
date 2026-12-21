/**
 * Ask Vibey's "Make a thing": describe it, see it, change it, then place it.
 *
 * A design is one thing made of the Wizard's primitives (see
 * supabase/functions/vibe-wizard/design.ts). It costs seconds, not a build,
 * and nothing about it reaches anybody else until you put it down in the
 * world yourself, where it lands for everybody on the island.
 */
import { Suspense, useEffect, useRef, useState } from "react";
import { safeLazy } from "@/lib/safeLazy";
import { useNavigate } from "react-router-dom";

import { askDesign, offlineDesigns, recentDesigns, rememberDesign } from "./design";
import { PLACE_ROUTE, currentPlacer, stashPending, usePlacer, type Design } from "./placement";

const ThingPreview = safeLazy(() => import("./ThingPreview"));

const IDEAS = [
  ["🗼", "A red and white lighthouse"],
  ["🌳", "A treehouse with a rope ladder"],
  ["⛲", "A fountain with a gold fish on top"],
  ["🐉", "A friendly dragon statue"],
  ["🏪", "A tiny ice cream shop"],
  ["🛸", "A crashed flying saucer"],
] as const;

type Busy = null | "fast" | "smart";

export default function ThingMaker({
  speed,
  onPlace,
  compact = false,
  initial,
}: {
  speed: "fast" | "smart";
  /** Called once the design is handed over, so the panel can get out of the way. */
  onPlace: () => void;
  compact?: boolean;
  /**
   * What Ask Vibey's one box was asked. When set, the sketch starts at once
   * and this component's own prompt box stays hidden: the panel's box is
   * where you type.
   */
  initial?: string;
}) {
  const navigate = useNavigate();
  const placer = usePlacer();
  const [prompt, setPrompt] = useState("");
  const [change, setChange] = useState("");
  const [busy, setBusy] = useState<Busy>(null);
  const [design, setDesign] = useState<Design | null>(null);
  const [line, setLine] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recent, setRecent] = useState<Design[]>(recentDesigns);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!initial) box.current?.focus();
  }, [initial]);

  const run = async (text: string, base: Design | null, tier: "fast" | "smart" = speed): Promise<void> => {
    const t = text.trim();
    if (t.length < 2 || busy) return;
    setBusy(tier);
    setError(null);
    try {
      const r = await askDesign(t, tier, base);
      if (r.kind === "escalate") {
        setLine(r.say || "That is a big one. Getting out the big book…");
        setBusy(null);
        return run(text, base, "smart");
      }
      if (r.kind === "no") {
        setLine(r.say);
        return;
      }
      const d = base ? { ...r.design, prompt: `${base.prompt}, then ${t}` } : r.design;
      setDesign(d);
      setLine(r.design.say);
      setRecent(rememberDesign(d));
      setChange("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  // A new ask from the one box starts a fresh sketch.
  useEffect(() => {
    if (!initial) return;
    setDesign(null);
    setPrompt(initial);
    void run(initial, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  const place = () => {
    if (!design) return;
    const p = currentPlacer();
    if (p) {
      onPlace();
      // Let the sidebar slide off before the ghost appears in front of you.
      window.setTimeout(() => p.begin(design), 260);
      return;
    }
    stashPending(design);
    onPlace();
    navigate(offlineDesigns() ? `${PLACE_ROUTE}?wizard=local` : PLACE_ROUTE);
  };

  const sketching = (
    <div
      className="flex w-full flex-col items-center justify-center gap-2 rounded-lg bg-[radial-gradient(ellipse_at_50%_35%,#2b2f55_0%,#121427_70%)] text-xs text-white/70"
      style={{ height: compact ? 150 : 210 }}
      aria-busy="true"
    >
      <span className="text-2xl vtm-spin" aria-hidden>✏️</span>
      {busy === "smart" ? "Vibey is drawing it properly, about a minute…" : "Vibey is sketching it…"}
    </div>
  );

  return (
    <div className="space-y-2.5">
      {!design && !busy && !initial && (
        <>
          <textarea
            ref={box}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void run(prompt, null);
              }
            }}
            rows={compact ? 2 : 3}
            maxLength={600}
            placeholder="A cosy lighthouse with a red roof"
            className="w-full resize-none rounded-md border border-white/15 bg-black/40 px-3 py-2 text-sm text-white placeholder:text-white/30 focus:border-white/40 focus:outline-none"
          />
          {!prompt && (
            <div className="flex flex-wrap gap-1.5">
              {IDEAS.slice(0, compact ? 3 : 6).map(([icon, idea]) => (
                <button
                  key={idea}
                  type="button"
                  onClick={() => {
                    setPrompt(idea);
                    void run(idea, null);
                  }}
                  className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-white/75 hover:bg-white/[0.1] hover:text-white"
                >
                  <span aria-hidden>{icon}</span> {idea.replace(/^An? /, "")}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            onClick={() => void run(prompt, null)}
            disabled={prompt.trim().length < 2}
            className="w-full rounded-md bg-white py-2 text-sm font-semibold text-black disabled:opacity-40"
          >
            ✨ Show me
          </button>
        </>
      )}

      {busy && sketching}

      {design && !busy && (
        <div className="space-y-2.5">
          <Suspense fallback={sketching}>
            <ThingPreview thing={design.thing} height={compact ? 150 : 210} />
          </Suspense>
          <div className="flex items-baseline justify-between gap-2">
            <div className="truncate text-sm font-semibold">{design.thing.name}</div>
            <div className="shrink-0 text-[10px] text-white/40">
              {design.thing.parts.length} pieces · drag to turn
            </div>
          </div>
          {line && <div className="rounded-md bg-white/[0.05] px-3 py-2 text-[11px] leading-snug text-white/70">“{line}”</div>}
          <button
            type="button"
            onClick={place}
            className="w-full rounded-md bg-emerald-300 py-2 text-sm font-semibold text-black hover:bg-emerald-200"
          >
            {placer ? "📍 Place it here" : `📍 Place it on Vibe Island`}
          </button>
          <form
            className="flex gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              void run(change, design);
            }}
          >
            <input
              value={change}
              onChange={(e) => setChange(e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
              maxLength={300}
              placeholder="Change it: taller, blue roof, add a flag…"
              className="min-w-0 flex-1 rounded-md border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 focus:border-white/40 focus:outline-none"
            />
            <button
              type="submit"
              disabled={change.trim().length < 2}
              className="shrink-0 rounded-md bg-white/10 px-3 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-40"
            >
              Change
            </button>
          </form>
          <div className="flex justify-between text-[11px]">
            <button type="button" onClick={() => void run(design.prompt, null)} className="text-white/50 underline hover:text-white">
              Draw another
            </button>
            <button
              type="button"
              onClick={() => {
                setDesign(null);
                setLine(null);
                setPrompt("");
              }}
              className="text-white/50 underline hover:text-white"
            >
              Start over
            </button>
          </div>
        </div>
      )}

      {!design && !busy && line && <div className="rounded-md bg-white/[0.05] px-3 py-2 text-[11px] text-white/70">“{line}”</div>}
      {error && <div className="rounded-md bg-rose-500/15 px-3 py-2 text-xs text-rose-100">{error}</div>}

      {!compact && !initial && recent.length > 0 && !busy && (
        <div>
          <div className="mb-1 text-[10px] uppercase tracking-wide text-white/35">Your designs</div>
          <div className="flex flex-wrap gap-1.5">
            {recent.map((d) => (
              <button
                key={d.at}
                type="button"
                onClick={() => {
                  setDesign(d);
                  setLine(null);
                }}
                className={`max-w-[48%] truncate rounded-md border px-2 py-1 text-[11px] ${
                  design?.at === d.at ? "border-emerald-300/60 bg-emerald-300/10 text-white" : "border-white/10 bg-white/[0.03] text-white/65 hover:bg-white/[0.08]"
                }`}
                title={d.prompt}
              >
                {d.thing.name}
              </button>
            ))}
          </div>
        </div>
      )}
      {!compact && !initial && (
        <p className="text-[11px] leading-snug text-white/40">
          Ready in seconds, and only you see it until you place it. Once it is down, everybody on Vibe Island sees it too.
        </p>
      )}
    </div>
  );
}
