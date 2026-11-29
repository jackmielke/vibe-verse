/**
 * The paint studio: draw your own piece, then spray it on the wall in front
 * of you for PAINT_PRICE Vibe coins (src/city/graffiti.ts puts it up).
 *
 * Freehand spray, marker, drips, an eraser, stamps and bubble lettering (the
 * same painter the old name tags used), on a canvas over a brick wall. Every
 * design is kept in My designs (src/city/paintDesigns.ts), so changing it is
 * opening it again.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { GRAFFITI_STYLES, MAX_PIECES, PAINT_PRICE, PAINT_SIZES, paintTag, type GraffitiStyle, type PaintArt } from "@/city/graffiti";
import { deleteDesign, lastDesignId, listDesigns, newDesignId, saveDesign, setLastDesign, type PaintDesign } from "@/city/paintDesigns";

const COLORS = ["#ff3d7f", "#ff8a2a", "#ffd23f", "#3ee07a", "#2fd6c6", "#3fa4ff", "#b36bff", "#ff9ad5", "#8b5a2b", "#ffffff", "#9aa0a6", "#111318"];
const STAMPS = ["⭐", "❤️", "🔥", "👑", "🌈", "😎", "⚡", "🐧", "🌸", "👽", "💎", "✌️"];
const STYLE_NAMES: Record<GraffitiStyle, string> = { bubble: "Bubble", wild: "Wild", drip: "Drippy", stencil: "Stencil" };
type Tool = "spray" | "marker" | "drip" | "erase" | "stamp" | "letters";
const TOOLS: { id: Tool; emoji: string; name: string }[] = [
  { id: "spray", emoji: "💨", name: "Spray" },
  { id: "marker", emoji: "🖊️", name: "Marker" },
  { id: "drip", emoji: "💧", name: "Drips" },
  { id: "erase", emoji: "🧽", name: "Erase" },
  { id: "stamp", emoji: "⭐", name: "Stamp" },
  { id: "letters", emoji: "🔤", name: "Letters" },
];
const SHAPES = [
  { id: "wide", name: "Wide", w: 768, h: 384 },
  { id: "square", name: "Square", w: 512, h: 512 },
  { id: "tall", name: "Tall", w: 384, h: 576 },
] as const;

function encode(c: HTMLCanvasElement) {
  const webp = c.toDataURL("image/webp", 0.85);
  return webp.startsWith("data:image/webp") ? webp : c.toDataURL("image/png");
}

function hasInk(c: HTMLCanvasElement) {
  const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
  for (let i = 3; i < d.length; i += 16) if (d[i] > 8) return true;
  return false;
}

/** A short "pssshht", made fresh and closed again so no audio context lingers. */
export function playSprayHiss(seconds = 0.9) {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ac = new AC();
    const len = Math.floor(ac.sampleRate * seconds);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (i % 9000 < 7000 ? 1 : 0.25);
    const src = ac.createBufferSource();
    src.buffer = buf;
    const hp = ac.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 3200;
    const g = ac.createGain();
    g.gain.setValueAtTime(0, ac.currentTime);
    g.gain.linearRampToValueAtTime(0.09, ac.currentTime + 0.05);
    g.gain.setValueAtTime(0.09, ac.currentTime + seconds - 0.2);
    g.gain.linearRampToValueAtTime(0, ac.currentTime + seconds);
    src.connect(hp).connect(g).connect(ac.destination);
    src.start();
    src.onended = () => void ac.close();
  } catch {
    /* no audio here */
  }
}

export function PaintStudio(props: {
  balance: number;
  piecesUp: number;
  /** A wall was in front of you when the studio opened. */
  canSpray: boolean;
  playerName: string;
  onSpray: (art: PaintArt, width: number) => void;
  onUndoWall: () => void;
  onClearWalls: () => void;
  onClose: () => void;
}) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [designs, setDesigns] = useState<PaintDesign[]>(() => listDesigns());
  const [currentId, setCurrentId] = useState<string>(() => newDesignId());
  const [shape, setShape] = useState<(typeof SHAPES)[number]>(SHAPES[0]);
  const [tool, setTool] = useState<Tool>("spray");
  const [color, setColor] = useState(COLORS[0]);
  const [size, setSize] = useState(18);
  const [stamp, setStamp] = useState(STAMPS[0]);
  const [text, setText] = useState(() => (props.playerName || "VIBE").replace(/[^\p{L}\p{N} !?&*+]/gu, "").slice(0, 12) || "VIBE");
  const [style, setStyle] = useState<GraffitiStyle>("bubble");
  const [wallSize, setWallSize] = useState<string>("m");
  const [empty, setEmpty] = useState(true);
  const [confirmScrub, setConfirmScrub] = useState(false);
  const undo = useRef<ImageData[]>([]);
  const [undoN, setUndoN] = useState(0);
  const dirty = useRef(false);
  const stroke = useRef<{ x: number; y: number; drips: { x: number; y: number }[] } | null>(null);

  const ctx = () => cv.current!.getContext("2d")!;

  const pushUndo = () => {
    const c = cv.current!;
    undo.current.push(ctx().getImageData(0, 0, c.width, c.height));
    if (undo.current.length > 25) undo.current.shift();
    setUndoN(undo.current.length);
  };

  const loadInto = useCallback((d: PaintDesign | null, sh?: (typeof SHAPES)[number]) => {
    const c = cv.current;
    if (!c) return;
    const s = d ? SHAPES.reduce((best, x) => (Math.abs(x.w / x.h - d.aspect) < Math.abs(best.w / best.h - d.aspect) ? x : best), SHAPES[0]) : (sh ?? SHAPES[0]);
    setShape(s);
    c.width = s.w;
    c.height = s.h;
    undo.current = [];
    setUndoN(0);
    dirty.current = false;
    setCurrentId(d?.id ?? newDesignId());
    if (!d) return setEmpty(true);
    const img = new Image();
    img.onload = () => {
      ctx().clearRect(0, 0, c.width, c.height);
      ctx().drawImage(img, 0, 0, c.width, c.height);
      setEmpty(false);
    };
    img.src = d.url;
    setEmpty(false);
  }, []);

  // Open on the design you used last, so spraying it again is one tap.
  useEffect(() => {
    const id = lastDesignId();
    loadInto(designs.find((d) => d.id === id) ?? designs[0] ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Keep what is on the canvas in My designs. */
  const keep = useCallback((): PaintDesign | null => {
    const c = cv.current;
    if (!c || !hasInk(c)) return null;
    if (!dirty.current) {
      const have = listDesigns().find((d) => d.id === currentId);
      if (have) return have;
    }
    const d = saveDesign({ id: currentId, url: encode(c), aspect: c.width / c.height });
    dirty.current = false;
    setDesigns(listDesigns());
    return d;
  }, [currentId]);

  const { onClose } = props;
  const close = useCallback(() => {
    keep();
    onClose();
  }, [keep, onClose]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [close]);

  // ---- Drawing ------------------------------------------------------------
  const at = (e: React.PointerEvent) => {
    const c = cv.current!;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height };
  };

  const sprayDot = (x: number, y: number) => {
    const g = ctx();
    g.globalCompositeOperation = "source-over";
    const r = size;
    const core = g.createRadialGradient(x, y, 0, x, y, r);
    core.addColorStop(0, color);
    core.addColorStop(1, "transparent");
    g.globalAlpha = 0.12;
    g.fillStyle = core;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = color;
    const n = 10 + Math.round(r * 1.4);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = r * Math.sqrt(Math.random()) * (Math.random() < 0.85 ? 1 : 1.5);
      g.globalAlpha = 0.25 + Math.random() * 0.45;
      g.beginPath();
      g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, 0.6 + Math.random() * Math.max(1, r * 0.06), 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  };

  const line = (x0: number, y0: number, x1: number, y1: number, erase: boolean) => {
    const g = ctx();
    g.globalCompositeOperation = erase ? "destination-out" : "source-over";
    g.strokeStyle = color;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.lineWidth = erase ? size * 1.6 : size * 0.6;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
    g.globalCompositeOperation = "source-over";
  };

  const drips = (pts: { x: number; y: number }[]) => {
    const g = ctx();
    const c = cv.current!;
    g.fillStyle = color;
    const n = Math.min(7, Math.max(2, Math.round(pts.length / 6)));
    for (let i = 0; i < n; i++) {
      const p = pts[Math.floor(Math.random() * pts.length)];
      const w = Math.max(2, size * (0.18 + Math.random() * 0.2));
      const len = Math.min(c.height - p.y - 4, size * (1.2 + Math.random() * 3.5));
      if (len <= 2) continue;
      g.fillRect(p.x - w / 2, p.y, w, len);
      g.beginPath();
      g.arc(p.x, p.y + len, w * 0.8, 0, Math.PI * 2);
      g.fill();
    }
  };

  const down = (e: React.PointerEvent) => {
    if (tool === "letters") return;
    e.preventDefault();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const p = at(e);
    pushUndo();
    dirty.current = true;
    if (tool === "stamp") {
      const g = ctx();
      g.globalAlpha = 1;
      g.font = `${Math.round(size * 3.2)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(stamp, p.x, p.y);
      setEmpty(false);
      return;
    }
    stroke.current = { ...p, drips: [p] };
    if (tool === "spray") sprayDot(p.x, p.y);
    else line(p.x, p.y, p.x + 0.01, p.y, tool === "erase");
    if (tool !== "erase") setEmpty(false);
  };

  const move = (e: React.PointerEvent) => {
    const s = stroke.current;
    if (!s) return;
    const p = at(e);
    const d = Math.hypot(p.x - s.x, p.y - s.y);
    if (tool === "spray") {
      const step = Math.max(2, size * 0.3);
      for (let t = step; t <= d; t += step) sprayDot(s.x + ((p.x - s.x) * t) / d, s.y + ((p.y - s.y) * t) / d);
      if (d < step) return;
    } else line(s.x, s.y, p.x, p.y, tool === "erase");
    if (tool === "drip" && Math.random() < 0.35) s.drips.push(p);
    s.x = p.x;
    s.y = p.y;
  };

  const up = () => {
    const s = stroke.current;
    stroke.current = null;
    if (!s) return;
    if (tool === "drip") drips(s.drips);
    if (tool === "erase") setEmpty(!hasInk(cv.current!));
  };

  const addLetters = () => {
    const c = cv.current!;
    const off = document.createElement("canvas");
    off.width = c.width;
    off.height = c.height;
    paintTag(off, { text: text.trim() || "VIBE", color, style, seed: (Math.random() * 1e9) | 0 });
    pushUndo();
    dirty.current = true;
    ctx().globalCompositeOperation = "source-over";
    ctx().drawImage(off, 0, 0);
    setEmpty(false);
  };

  const stepBack = () => {
    const img = undo.current.pop();
    setUndoN(undo.current.length);
    if (!img) return;
    ctx().putImageData(img, 0, 0);
    dirty.current = true;
    setEmpty(!hasInk(cv.current!));
  };

  const wipe = () => {
    const c = cv.current!;
    pushUndo();
    ctx().clearRect(0, 0, c.width, c.height);
    dirty.current = true;
    setEmpty(true);
  };

  const fresh = () => {
    keep();
    loadInto(null, shape);
  };

  const open = (d: PaintDesign) => {
    if (d.id === currentId) return;
    keep();
    loadInto(d);
    setLastDesign(d.id);
  };

  const remove = () => {
    deleteDesign(currentId);
    const rest = listDesigns();
    setDesigns(rest);
    loadInto(rest[0] ?? null);
  };

  const reshape = (s: (typeof SHAPES)[number]) => {
    if (!empty) return;
    loadInto(null, s);
  };

  const spray = () => {
    const d = keep();
    if (!d) return;
    setLastDesign(d.id);
    const w = PAINT_SIZES.find((s) => s.id === wallSize)?.w ?? 2.2;
    playSprayHiss();
    props.onSpray({ id: d.id, url: d.url, aspect: d.aspect }, w);
  };

  const broke = props.balance < PAINT_PRICE;
  const saved = designs.some((d) => d.id === currentId);
  const btn = (on: boolean) => `rounded-lg border px-2 py-1.5 text-xs ${on ? "border-amber-300 bg-amber-300/15" : "border-white/15 bg-white/5 hover:bg-white/10"}`;

  return (
    <div
      className="pointer-events-auto fixed left-1/2 top-1/2 z-[60] max-h-[94vh] w-[min(96vw,620px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-white/15 bg-slate-900/95 p-3 text-white shadow-2xl backdrop-blur-md sm:p-4"
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      onKeyUp={(e) => e.stopPropagation()}
      data-testid="paint-studio"
    >
      <div className="mb-2 flex items-center justify-between">
        <div className="text-lg font-semibold">🎨 Paint studio</div>
        <div className="flex items-center gap-2 text-xs text-white/70">
          <span>{Math.floor(props.balance)} ✦</span>
          <button onClick={close} className="rounded-full px-2 text-base text-white/70 hover:bg-white/10 hover:text-white" aria-label="Close">
            ✕
          </button>
        </div>
      </div>

      {/* The canvas, over a brick wall. */}
      <div
        className="relative mx-auto mb-2 overflow-hidden rounded-xl border border-white/10"
        style={{
          aspectRatio: `${shape.w} / ${shape.h}`,
          maxHeight: "44vh",
          background:
            "repeating-linear-gradient(0deg, transparent 0 30px, #5e5a57 30px 33px), repeating-linear-gradient(90deg, transparent 0 62px, #5e5a57 62px 65px), linear-gradient(#8a7d74, #7a6e66)",
        }}
      >
        <canvas
          ref={cv}
          className={`block h-full w-full touch-none ${tool === "letters" ? "" : "cursor-crosshair"}`}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onPointerLeave={up}
        />
        {empty && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-center text-sm text-white/80 drop-shadow">
            Draw anything here.
            <br />
            Spray, drips, stamps, or add letters.
          </div>
        )}
      </div>

      {/* Tools */}
      <div className="mb-2 grid grid-cols-6 gap-1.5">
        {TOOLS.map((t) => (
          <button key={t.id} onClick={() => setTool(t.id)} className={btn(tool === t.id)} title={t.name}>
            <div className="text-base leading-none">{t.emoji}</div>
            <div className="mt-0.5 text-[10px]">{t.name}</div>
          </button>
        ))}
      </div>

      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        {COLORS.map((c) => (
          <button
            key={c}
            onClick={() => setColor(c)}
            aria-label={`Colour ${c}`}
            className={`h-7 w-7 rounded-full border-2 ${color === c ? "scale-110 border-amber-300" : "border-white/30"}`}
            style={{ background: c }}
          />
        ))}
        <label className="relative h-7 w-7 cursor-pointer overflow-hidden rounded-full border-2 border-white/30" title="Any colour" style={{ background: "conic-gradient(red, yellow, lime, cyan, blue, magenta, red)" }}>
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
        </label>
      </div>

      {tool === "letters" ? (
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          <input
            value={text}
            maxLength={12}
            onChange={(e) => setText(e.target.value)}
            placeholder="Your words"
            className="min-w-0 flex-1 rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-sm outline-none focus:border-amber-300/70"
          />
          {GRAFFITI_STYLES.map((s) => (
            <button key={s} onClick={() => setStyle(s)} className={btn(style === s)}>
              {STYLE_NAMES[s]}
            </button>
          ))}
          <button onClick={addLetters} disabled={!text.trim()} className="rounded-lg bg-white/90 px-3 py-1.5 text-xs font-semibold text-slate-900 disabled:opacity-40">
            Add
          </button>
        </div>
      ) : tool === "stamp" ? (
        <div className="mb-2 flex flex-wrap items-center gap-1">
          {STAMPS.map((s) => (
            <button key={s} onClick={() => setStamp(s)} className={`rounded-lg px-1.5 py-1 text-lg ${stamp === s ? "bg-amber-300/25 ring-1 ring-amber-300" : "hover:bg-white/10"}`}>
              {s}
            </button>
          ))}
        </div>
      ) : null}

      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-white/60">Size</span>
        <input type="range" min={4} max={48} value={size} onChange={(e) => setSize(Number(e.target.value))} className="w-28 accent-amber-300" />
        <button onClick={stepBack} disabled={!undoN} className="rounded-lg border border-white/15 px-2 py-1 hover:bg-white/10 disabled:opacity-40">
          ↶ Undo
        </button>
        <button onClick={wipe} disabled={empty} className="rounded-lg border border-white/15 px-2 py-1 hover:bg-white/10 disabled:opacity-40">
          Clear
        </button>
        {empty && (
          <span className="ml-auto flex gap-1">
            {SHAPES.map((s) => (
              <button key={s.id} onClick={() => reshape(s)} className={btn(shape.id === s.id)}>
                {s.name}
              </button>
            ))}
          </span>
        )}
      </div>

      {/* My designs */}
      <div className="mb-3">
        <div className="mb-1 flex items-center justify-between text-xs text-white/60">
          <span>My designs</span>
          <span className="flex gap-2">
            <button onClick={fresh} className="hover:text-white">
              ＋ New
            </button>
            {saved && (
              <button onClick={remove} className="hover:text-white">
                Delete this one
              </button>
            )}
          </span>
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {designs.length === 0 && <div className="text-[11px] text-white/40">Everything you paint is kept here, so you can change it or spray it again.</div>}
          {designs.map((d) => (
            <button
              key={d.id}
              onClick={() => open(d)}
              className={`h-12 shrink-0 overflow-hidden rounded-md border ${d.id === currentId ? "border-amber-300" : "border-white/15"}`}
              style={{ aspectRatio: String(d.aspect), background: "#7a6e66" }}
              title="Open this design"
            >
              <img src={d.url} alt="" className="h-full w-full object-contain" />
            </button>
          ))}
        </div>
      </div>

      {/* Spray it */}
      <div className="mb-2 flex items-center gap-1.5 text-xs">
        <span className="text-white/60">On the wall</span>
        {PAINT_SIZES.map((s) => (
          <button key={s.id} onClick={() => setWallSize(s.id)} className={btn(wallSize === s.id)}>
            {s.name}
          </button>
        ))}
      </div>
      <button
        disabled={!props.canSpray || empty || broke}
        onClick={spray}
        className="w-full rounded-xl bg-amber-300 px-4 py-2.5 text-sm font-semibold text-slate-900 disabled:opacity-40"
      >
        {!props.canSpray ? "Walk up to a wall to spray" : broke ? `You need ${PAINT_PRICE} ✦ to spray` : empty ? "Draw something first" : `Spray it on the wall · ${PAINT_PRICE} ✦`}
      </button>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/50">
        <span>
          {props.piecesUp}/{MAX_PIECES} pieces up{props.piecesUp >= MAX_PIECES ? ", your oldest gets painted over" : ""}. Only you can see them.
        </span>
        {props.piecesUp > 0 && (
          <span className="flex gap-2">
            <button onClick={props.onUndoWall} className="underline hover:text-white">
              Take down the last one
            </button>
            {confirmScrub ? (
              <button
                onClick={() => {
                  props.onClearWalls();
                  setConfirmScrub(false);
                }}
                className="font-semibold text-pink-300 underline"
              >
                Yes, scrub them all
              </button>
            ) : (
              <button onClick={() => setConfirmScrub(true)} className="underline hover:text-white">
                Scrub all my paint
              </button>
            )}
          </span>
        )}
      </div>
      {broke && <div className="mt-1 text-center text-[11px] text-amber-200/80">Stars, quests, coins and gifts all pay out ✦.</div>}
    </div>
  );
}
