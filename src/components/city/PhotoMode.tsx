/**
 * Photo Mode for Vibe City.
 *
 * Press P (or 📸 Photo under More) and every button, toast and chip goes away,
 * leaving the world and one thin bar: a filter, a frame, and a shutter. The
 * game keeps running underneath, so you can still walk, dance and drag the
 * camera round to line the shot up; the shutter renders one fresh frame and
 * prints it, with the filter and frame baked in, onto a card you can save or
 * share.
 *
 * Two rules hold it together:
 *
 * - **The preview and the print use the same numbers.** A filter is one 4x5
 *   colour matrix. The live view applies it through an SVG `feColorMatrix`
 *   on the canvas element (CSS, so it costs the GPU nothing and works on
 *   every browser that draws the city), and the print applies the identical
 *   matrix to the pixels in JS. `ctx.filter` would have been shorter and is
 *   missing on older Safari, which is half the phones that would use this.
 * - **Hiding the HUD is a body class, not a prop on forty components.** It is
 *   the same trick the cinema seat uses (`vibe-cinema-seated`): the body goes
 *   `visibility: hidden` and only the canvas and `[data-photo-keep]` come back.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Matrix = number[]; // 20 numbers, rows R G B A, offsets in 0..1

export type PhotoFilter = {
  id: string;
  label: string;
  matrix: Matrix;
  vignette: number; // 0..1
  grain: number; // 0..1
};

const I: Matrix = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];

const gray = (k: number, off: number): Matrix => [
  0.299 * k, 0.587 * k, 0.114 * k, 0, off,
  0.299 * k, 0.587 * k, 0.114 * k, 0, off,
  0.299 * k, 0.587 * k, 0.114 * k, 0, off,
  0, 0, 0, 1, 0,
];

export const PHOTO_FILTERS: PhotoFilter[] = [
  { id: "natural", label: "Natural", matrix: I, vignette: 0.15, grain: 0 },
  {
    id: "golden",
    label: "Golden hour",
    matrix: [1.12, 0.06, 0, 0, 0.03, 0.02, 1.02, 0, 0, 0.01, 0, 0, 0.82, 0, -0.01, 0, 0, 0, 1, 0],
    vignette: 0.35,
    grain: 0.04,
  },
  { id: "noir", label: "Noir", matrix: gray(1.2, -0.05), vignette: 0.5, grain: 0.1 },
  {
    id: "dream",
    label: "Dreamy",
    matrix: [0.82, 0.05, 0.05, 0, 0.14, 0.03, 0.8, 0.05, 0, 0.12, 0.05, 0.05, 0.85, 0, 0.16, 0, 0, 0, 1, 0],
    vignette: 0.1,
    grain: 0.02,
  },
  {
    id: "vapor",
    label: "Vapor",
    matrix: [1.0, 0.05, 0.15, 0, 0.04, 0, 0.82, 0.08, 0, 0, 0.12, 0.05, 1.1, 0, 0.06, 0, 0, 0, 1, 0],
    vignette: 0.3,
    grain: 0.03,
  },
  {
    id: "film",
    label: "Old film",
    matrix: [0.39, 0.72, 0.17, 0, 0.06, 0.33, 0.64, 0.15, 0, 0.04, 0.25, 0.5, 0.12, 0, 0.03, 0, 0, 0, 1, 0],
    vignette: 0.5,
    grain: 0.14,
  },
];

export type PhotoFrame = "none" | "polaroid" | "postcard" | "cinema";
export const PHOTO_FRAMES: { id: PhotoFrame; label: string }[] = [
  { id: "none", label: "No frame" },
  { id: "polaroid", label: "Polaroid" },
  { id: "postcard", label: "Postcard" },
  { id: "cinema", label: "Widescreen" },
];

/** Apply a filter to the pixels of a 2D canvas, in place. Exported for the test. */
export function applyMatrix(data: Uint8ClampedArray, m: Matrix): void {
  if (m === I) return;
  const o0 = m[4] * 255, o1 = m[9] * 255, o2 = m[14] * 255;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    data[i] = m[0] * r + m[1] * g + m[2] * b + o0;
    data[i + 1] = m[5] * r + m[6] * g + m[7] * b + o1;
    data[i + 2] = m[10] * r + m[11] * g + m[12] * b + o2;
  }
}

function vignette(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, k: number) {
  if (k <= 0) return;
  const g = ctx.createRadialGradient(x + w / 2, y + h / 2, Math.min(w, h) * 0.35, x + w / 2, y + h / 2, Math.hypot(w, h) * 0.6);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, `rgba(0,0,0,${k})`);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
}

function grain(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, k: number) {
  if (k <= 0) return;
  // A small tile of noise, repeated: per-pixel noise on a 4K canvas is a
  // second of main thread on a phone for something nobody can tell apart.
  const t = document.createElement("canvas");
  t.width = t.height = 128;
  const tc = t.getContext("2d")!;
  const img = tc.createImageData(128, 128);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() * 255;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255 * k;
  }
  tc.putImageData(img, 0, 0);
  ctx.save();
  ctx.globalCompositeOperation = "overlay";
  ctx.fillStyle = ctx.createPattern(t, "repeat")!;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

const dateLine = () =>
  new Date().toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

/** Print a frame of the city with a filter and frame. Returns a new canvas. */
export function printPhoto(src: HTMLCanvasElement, filter: PhotoFilter, frame: PhotoFrame, place: string): HTMLCanvasElement {
  const sw = src.width, sh = src.height;
  // Widescreen crops to 2.39:1; everything else keeps the screen's shape.
  let cx = 0, cy = 0, cw = sw, ch = sh;
  if (frame === "cinema") {
    ch = Math.min(sh, Math.round(sw / 2.39));
    cy = Math.round((sh - ch) / 2);
  }
  const s = Math.max(cw, ch) / 1000; // one unit of frame chrome
  const pad = frame === "polaroid" ? Math.round(34 * s) : frame === "postcard" ? Math.round(22 * s) : 0;
  const bottom = frame === "polaroid" ? Math.round(150 * s) : frame === "cinema" ? Math.round(70 * s) : pad;
  const top = frame === "cinema" ? Math.round(70 * s) : pad;
  const out = document.createElement("canvas");
  out.width = cw + pad * 2;
  out.height = ch + top + bottom;
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = frame === "polaroid" ? "#f7f4ec" : frame === "postcard" ? "#fbf6e9" : "#000";
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(src, cx, cy, cw, ch, pad, top, cw, ch);
  if (filter.matrix !== I) {
    const img = ctx.getImageData(pad, top, cw, ch);
    applyMatrix(img.data, filter.matrix);
    ctx.putImageData(img, pad, top);
  }
  vignette(ctx, pad, top, cw, ch, filter.vignette);
  grain(ctx, pad, top, cw, ch, filter.grain);

  if (frame === "polaroid") {
    ctx.fillStyle = "#2b2622";
    ctx.textBaseline = "middle";
    ctx.font = `${Math.round(46 * s)}px Pacifico, cursive`;
    ctx.fillText(place, pad + 10 * s, top + ch + bottom / 2);
    ctx.font = `${Math.round(22 * s)}px Manrope, sans-serif`;
    ctx.textAlign = "right";
    ctx.fillStyle = "#7a7064";
    ctx.fillText(dateLine(), out.width - pad - 10 * s, top + ch + bottom / 2 + 6 * s);
  } else if (frame === "postcard") {
    // The big retro greeting, in the bottom left.
    const big = Math.round(84 * s);
    const x = pad + 40 * s, y = top + ch - 50 * s;
    ctx.font = `${Math.round(30 * s)}px Pacifico, cursive`;
    ctx.fillStyle = "#fff";
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = 8 * s;
    ctx.fillText("Greetings from", x + 6 * s, y - big - 4 * s);
    ctx.font = `800 ${big}px Sora, sans-serif`;
    ctx.lineJoin = "round";
    ctx.lineWidth = 10 * s;
    ctx.strokeStyle = "#1b1440";
    ctx.strokeText("VIBE CITY", x, y);
    ctx.shadowBlur = 0;
    const g = ctx.createLinearGradient(0, y - big, 0, y);
    g.addColorStop(0, "#ffd36e");
    g.addColorStop(0.5, "#ff7aa8");
    g.addColorStop(1, "#7a6bff");
    ctx.fillStyle = g;
    ctx.fillText("VIBE CITY", x, y);
    // The stamp and its postmark, top right.
    const sz = 120 * s, sx = out.width - pad - sz - 26 * s, sy = top + 26 * s;
    ctx.fillStyle = "#fbf6e9";
    ctx.fillRect(sx, sy, sz, sz * 1.2);
    ctx.strokeStyle = "#c4473a";
    ctx.lineWidth = 3 * s;
    ctx.setLineDash([6 * s, 5 * s]);
    ctx.strokeRect(sx + 6 * s, sy + 6 * s, sz - 12 * s, sz * 1.2 - 12 * s);
    ctx.setLineDash([]);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    // A four-point sparkle, drawn rather than typed: the glyph is missing
    // from half the fonts a phone falls back to.
    const r = 34 * s, mx = sx + sz / 2, my = sy + sz * 0.5;
    const sg = ctx.createLinearGradient(mx, my - r, mx, my + r);
    sg.addColorStop(0, "#ffd36e");
    sg.addColorStop(1, "#ff7aa8");
    ctx.fillStyle = sg;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 - Math.PI / 2;
      const rr = i % 2 ? r * 0.28 : r;
      ctx.lineTo(mx + Math.cos(a) * rr, my + Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
    ctx.font = `700 ${Math.round(14 * s)}px Sora, sans-serif`;
    ctx.fillStyle = "#c4473a";
    ctx.fillText("VIBE POST", sx + sz / 2, sy + sz * 1.02);
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = 4 * s;
    ctx.strokeStyle = "rgba(255,255,255,0.8)";
    ctx.lineWidth = 2.5 * s;
    ctx.beginPath();
    ctx.arc(sx - 62 * s, sy + sz * 0.7, 52 * s, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.font = `700 ${Math.round(13 * s)}px Sora, sans-serif`;
    ctx.fillText(place.toUpperCase().slice(0, 16), sx - 62 * s, sy + sz * 0.7 - 10 * s);
    ctx.fillText(dateLine().toUpperCase(), sx - 62 * s, sy + sz * 0.7 + 12 * s);
    ctx.shadowBlur = 0;
  } else if (frame === "cinema") {
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `600 ${Math.round(20 * s)}px Sora, sans-serif`;
    const line = `VIBE CITY   ·   ${place.toUpperCase()}   ·   ${dateLine().toUpperCase()}`;
    ctx.fillText(line.split("").join(String.fromCharCode(8202)), out.width / 2, top + ch + bottom / 2);
  }
  return out;
}

type Props = {
  /** Render one fresh frame and copy it, or null if the city is not drawing. */
  capture: () => HTMLCanvasElement | null;
  /** Where the player is standing, for the caption. */
  place: () => string;
  onClose: () => void;
  isTouch: boolean;
};

export function PhotoMode({ capture, place, onClose, isTouch }: Props) {
  const [filterIdx, setFilterIdx] = useState(0);
  const [frame, setFrame] = useState<PhotoFrame>("none");
  const [print, setPrint] = useState<{ url: string; blob: Blob; name: string } | null>(null);
  const [flash, setFlash] = useState(false);
  const filter = PHOTO_FILTERS[filterIdx];
  const urlRef = useRef<string | null>(null);

  // Hide everything but the world and this bar.
  useEffect(() => {
    document.body.classList.add("vibe-photo-mode");
    if (document.pointerLockElement) document.exitPointerLock();
    return () => document.body.classList.remove("vibe-photo-mode");
  }, []);

  // The live filter rides on the canvas itself, through the SVG below.
  useEffect(() => {
    const c = document.querySelector<HTMLCanvasElement>("[data-city-canvas]");
    if (!c) return;
    c.style.filter = filter.matrix === I ? "" : `url(#vibe-photo-${filter.id})`;
    return () => {
      c.style.filter = "";
    };
  }, [filter]);

  useEffect(() => () => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
  }, []);

  const shoot = useCallback(() => {
    const frameNow = capture();
    if (!frameNow) return;
    setFlash(true);
    window.setTimeout(() => setFlash(false), 260);
    const out = printPhoto(frameNow, filter, frame, place());
    out.toBlob(
      (blob) => {
        if (!blob) return;
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        const url = URL.createObjectURL(blob);
        urlRef.current = url;
        const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
        setPrint({ url, blob, name: `vibe-city-${stamp}.jpg` });
      },
      "image/jpeg",
      0.92,
    );
  }, [capture, filter, frame, place]);

  // Keys: Space or Enter shoots, left and right walk the filters, F the
  // frames, Escape or P leaves (or closes the print first).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      if (e.code === "Escape" || e.code === "KeyP") {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (print) setPrint(null);
        else onClose();
      } else if (!print && (e.code === "Enter" || e.code === "KeyC")) {
        e.preventDefault();
        e.stopImmediatePropagation();
        shoot();
      } else if (!print && e.code === "BracketRight") {
        setFilterIdx((i) => (i + 1) % PHOTO_FILTERS.length);
      } else if (!print && e.code === "BracketLeft") {
        setFilterIdx((i) => (i + PHOTO_FILTERS.length - 1) % PHOTO_FILTERS.length);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [print, shoot, onClose]);

  const share = async () => {
    if (!print) return;
    const file = new File([print.blob], print.name, { type: "image/jpeg" });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.share && nav.canShare?.({ files: [file] })) {
      try {
        await nav.share({ files: [file], title: "Vibe City", text: "Greetings from Vibe City ✦" });
        return;
      } catch {
        /* cancelled: fall through to nothing */
        return;
      }
    }
    download();
  };
  const download = () => {
    if (!print) return;
    const a = document.createElement("a");
    a.href = print.url;
    a.download = print.name;
    a.click();
  };

  const svg = useMemo(
    () => (
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden>
        {PHOTO_FILTERS.filter((f) => f.matrix !== I).map((f) => (
          <filter key={f.id} id={`vibe-photo-${f.id}`} colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values={f.matrix.join(" ")} />
          </filter>
        ))}
      </svg>
    ),
    [],
  );

  const chip = (on: boolean) =>
    `shrink-0 rounded-full px-3 py-1.5 text-xs border transition-colors ${
      on ? "bg-white text-black border-white" : "border-white/30 text-white hover:bg-white/10"
    }`;

  return (
    <div data-photo-keep className="fixed inset-0 z-[80] pointer-events-none select-none" data-testid="photo-mode">
      {svg}
      {/* The live look: vignette, plus a sketch of the frame so the shot is composed for it. */}
      <div
        className="absolute inset-0"
        style={{ background: `radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(0,0,0,${filter.vignette}) 100%)` }}
      />
      {frame === "cinema" && (
        <>
          <div className="absolute inset-x-0 top-0 bg-black" style={{ height: "calc((100% - 100vw / 2.39) / 2)" }} />
          <div className="absolute inset-x-0 bottom-0 bg-black" style={{ height: "calc((100% - 100vw / 2.39) / 2)" }} />
        </>
      )}
      {frame === "polaroid" && <div className="absolute inset-3 sm:inset-6 border-[10px] border-b-[48px] border-[#f7f4ec]/85 rounded-sm" />}
      {frame === "postcard" && (
        <div className="absolute left-6 sm:left-10 bottom-28 sm:bottom-32 text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.7)]">
          <div style={{ fontFamily: "Pacifico, cursive" }} className="text-xl sm:text-3xl">Greetings from</div>
          <div className="font-heading font-extrabold text-5xl sm:text-7xl tracking-tight bg-gradient-to-b from-amber-200 via-pink-400 to-indigo-400 bg-clip-text text-transparent">
            VIBE CITY
          </div>
        </div>
      )}
      {flash && <div className="absolute inset-0 bg-white vibe-photo-flash" />}

      {!print && (
        <div
          className="absolute inset-x-0 bottom-0 pointer-events-auto flex flex-col items-center gap-2 px-3"
          style={{ paddingBottom: "max(14px, env(safe-area-inset-bottom))" }}
        >
          <div className="max-w-full flex gap-1.5 overflow-x-auto rounded-full bg-black/55 backdrop-blur-md p-1.5 vibe-photo-chips">
            {PHOTO_FILTERS.map((f, i) => (
              <button key={f.id} className={chip(i === filterIdx)} onClick={() => setFilterIdx(i)}>
                {f.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <div className="flex gap-1.5 rounded-full bg-black/55 backdrop-blur-md p-1.5 overflow-x-auto vibe-photo-chips max-w-[60vw]">
              {PHOTO_FRAMES.map((f) => (
                <button key={f.id} className={chip(f.id === frame)} onClick={() => setFrame(f.id)}>
                  {f.label}
                </button>
              ))}
            </div>
            <button
              onClick={shoot}
              aria-label="Take the photo"
              data-testid="photo-shutter"
              className="h-16 w-16 shrink-0 rounded-full border-4 border-white bg-white/25 backdrop-blur-md hover:bg-white/50 active:scale-95 transition"
            />
            <button
              onClick={onClose}
              className="shrink-0 rounded-full bg-black/55 backdrop-blur-md px-4 py-2.5 text-xs text-white border border-white/30 hover:bg-white/10"
            >
              ✕ Done
            </button>
          </div>
          <div className="text-[11px] text-white/80 drop-shadow">
            {isTouch
              ? "Drag to frame the shot, the round button takes it"
              : "Drag or move to frame it · Enter or C takes it · [ ] filters · P or Esc leaves"}
          </div>
        </div>
      )}

      {print && (
        <div className="absolute inset-0 pointer-events-auto flex items-center justify-center bg-black/75 p-4" onClick={() => setPrint(null)}>
          <div className="flex flex-col items-center gap-3 max-w-full" onClick={(e) => e.stopPropagation()}>
            <img
              src={print.url}
              alt="Your photo of Vibe City"
              data-testid="photo-print"
              className="max-h-[70dvh] max-w-[92vw] rounded-md shadow-[0_20px_60px_rgba(0,0,0,0.6)] animate-scale-in"
              style={{ transform: frame === "polaroid" ? "rotate(-2deg)" : undefined }}
            />
            <div className="flex gap-2">
              <button onClick={share} className="rounded-full bg-white text-black px-5 py-2.5 text-sm font-semibold hover:bg-white/90">
                {"share" in navigator ? "📤 Share" : "⬇️ Save"}
              </button>
              {"share" in navigator && (
                <button onClick={download} className="rounded-full border border-white/40 text-white px-4 py-2.5 text-sm hover:bg-white/10">
                  ⬇️ Save
                </button>
              )}
              <button onClick={() => setPrint(null)} className="rounded-full border border-white/40 text-white px-4 py-2.5 text-sm hover:bg-white/10">
                📸 Another
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
