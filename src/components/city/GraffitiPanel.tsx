/**
 * Pick your tag: the words, the colour and the style, with a live preview
 * drawn by the same painter the wall uses (src/city/graffiti.ts).
 */
import { useEffect, useRef, useState } from "react";
import { GRAFFITI_COLORS, GRAFFITI_STYLES, paintTag, type GraffitiPrefs, type GraffitiStyle } from "@/city/graffiti";

const STYLE_NAMES: Record<GraffitiStyle, string> = { bubble: "Bubble", wild: "Wild", drip: "Drippy", stencil: "Stencil" };

export function GraffitiPanel(props: {
  prefs: GraffitiPrefs;
  canSpray: boolean;
  count: number;
  onSpray: (p: GraffitiPrefs) => void;
  onUndo: () => void;
  onClose: (p: GraffitiPrefs) => void;
}) {
  const [p, setP] = useState(props.prefs);
  const [seed, setSeed] = useState(7);
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (cv.current) paintTag(cv.current, { ...p, seed });
  }, [p, seed]);
  const { onClose } = props;
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose(p);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose, p]);

  return (
    <div className="pointer-events-auto fixed left-1/2 top-1/2 z-[60] w-[min(92vw,400px)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-white/15 bg-slate-900/90 p-4 text-white shadow-2xl backdrop-blur-md">
      <div className="mb-2 flex items-center justify-between">
        <div className="text-lg font-semibold">🎨 Your tag</div>
        <button onClick={() => onClose(p)} className="rounded-full px-2 text-white/70 hover:bg-white/10 hover:text-white" aria-label="Close">
          ✕
        </button>
      </div>
      <div
        className="mb-3 overflow-hidden rounded-xl border border-white/10"
        style={{ background: "repeating-linear-gradient(0deg,#7b7f86 0 22px,#6f737a 22px 24px)" }}
        onClick={() => setSeed((s) => s + 1)}
        title="Tap for another take"
      >
        <canvas ref={cv} width={512} height={256} className="block h-auto w-full" />
      </div>
      <input
        value={p.text}
        maxLength={12}
        onChange={(e) => setP({ ...p, text: e.target.value })}
        onKeyDown={(e) => e.stopPropagation()}
        onKeyUp={(e) => e.stopPropagation()}
        placeholder="Your name"
        className="mb-3 w-full rounded-lg border border-white/15 bg-white/10 px-3 py-2 text-sm outline-none focus:border-amber-300/70"
      />
      <div className="mb-3 flex flex-wrap gap-2">
        {GRAFFITI_COLORS.map((c) => (
          <button
            key={c}
            onClick={() => setP({ ...p, color: c })}
            aria-label={`Colour ${c}`}
            className={`h-8 w-8 rounded-full border-2 ${p.color === c ? "border-amber-300 scale-110" : "border-white/30"}`}
            style={{ background: c }}
          />
        ))}
      </div>
      <div className="mb-4 grid grid-cols-4 gap-2">
        {GRAFFITI_STYLES.map((s) => (
          <button
            key={s}
            onClick={() => setP({ ...p, style: s })}
            className={`rounded-lg border px-2 py-1.5 text-xs ${p.style === s ? "border-amber-300 bg-amber-300/15" : "border-white/15 bg-white/5 hover:bg-white/10"}`}
          >
            {STYLE_NAMES[s]}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <button
          disabled={!props.canSpray || !p.text.trim()}
          onClick={() => props.onSpray({ ...p, text: p.text.trim() })}
          className="flex-1 rounded-xl bg-amber-300 px-4 py-2 text-sm font-semibold text-slate-900 disabled:opacity-40"
        >
          {props.canSpray ? "Spray it" : "Face a wall to spray"}
        </button>
        {props.count > 0 && (
          <button onClick={props.onUndo} className="rounded-xl border border-white/15 px-3 py-2 text-sm hover:bg-white/10">
            Undo last
          </button>
        )}
      </div>
      <div className="mt-2 text-center text-[11px] text-white/50">Only you can see your tags. Tap the preview for another take.</div>
    </div>
  );
}
