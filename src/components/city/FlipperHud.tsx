import { useEffect, useMemo, useState } from "react";
import { ANIMALS, animalPortraits, type AnimalKey, type FlipperUi } from "@/city/flipper";

/**
 * FlipperHud: the sea-animal picker that opens when you step into the portal
 * on the south beach, and the ride's instruments after. Five cards at a
 * glance (1 to 5 on a keyboard), then speed, boost and the last trick.
 */
export function sameFlipperUi(a: FlipperUi | null, b: FlipperUi | null) {
  if (!a || !b) return a === b;
  return (
    a.near === b.near && a.picking === b.picking && a.phase === b.phase && a.animal === b.animal &&
    a.speed === b.speed && Math.abs(a.meter - b.meter) < 0.02 && a.air === b.air &&
    a.lastAir === b.lastAir && a.bestAir === b.bestAir && a.trick?.id === b.trick?.id
  );
}

const bar = (v: number, max: number) => Math.max(0.08, Math.min(1, v / max));

export function FlipperHud({
  ui,
  touch,
  onOpen,
  onClose,
  onChoose,
  onLeave,
  onBoost,
  onDive,
}: {
  ui: FlipperUi | null;
  touch: boolean;
  onOpen: () => void;
  onClose: () => void;
  onChoose: (k: AnimalKey) => void;
  onLeave: () => void;
  onBoost: (on: boolean) => void;
  onDive: (on: boolean) => void;
}) {
  const picking = !!ui?.picking;
  const [pics, setPics] = useState<Partial<Record<AnimalKey, string>>>({});
  const [hover, setHover] = useState<AnimalKey>("dolphin");
  useEffect(() => {
    if (!picking) return;
    // Next frame, so the overlay paints before the portraits are drawn.
    const id = requestAnimationFrame(() => setPics(animalPortraits()));
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (n >= 1 && n <= ANIMALS.length) {
        e.preventDefault();
        e.stopPropagation();
        onChoose(ANIMALS[n - 1].key);
      } else if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [picking, onChoose, onClose]);
  const fastest = useMemo(() => Math.max(...ANIMALS.map((a) => a.boost)), []);
  const nimblest = useMemo(() => Math.max(...ANIMALS.map((a) => a.turn)), []);
  const highest = useMemo(() => Math.max(...ANIMALS.map((a) => a.hop)), []);
  if (!ui) return null;
  const btn = "pointer-events-auto rounded-full border-2 bg-black/55 px-4 py-2 text-sm font-semibold text-white backdrop-blur-md active:scale-95 select-none";

  if (picking) {
    return (
      <div className="pointer-events-auto fixed inset-0 z-[80] flex flex-col items-center justify-center bg-[radial-gradient(ellipse_at_center,rgba(10,40,70,0.82),rgba(2,6,18,0.92))] px-3" data-flipper-picker>
        <style>{`@keyframes flipperBob{0%,100%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(-8px) rotate(2deg)}}@keyframes flipperIn{from{opacity:0;transform:translateY(24px) scale(.92)}to{opacity:1;transform:none}}`}</style>
        <div className="mb-1 text-xs font-semibold uppercase tracking-[0.3em] text-cyan-200/80">Flipper</div>
        <div className={`mb-4 text-center font-bold text-white ${touch ? "text-2xl" : "text-4xl"}`}>Choose your sea animal</div>
        <div className={`flex w-full max-w-6xl gap-3 ${touch ? "snap-x overflow-x-auto pb-3" : "justify-center"}`}>
          {ANIMALS.map((a, i) => {
            const on = hover === a.key;
            return (
              <button
                key={a.key}
                onMouseEnter={() => setHover(a.key)}
                onFocus={() => setHover(a.key)}
                onClick={() => onChoose(a.key)}
                className="group relative flex shrink-0 snap-center flex-col items-center rounded-2xl border-2 bg-white/5 p-3 text-left text-white transition-all duration-200 hover:bg-white/10"
                style={{
                  width: touch ? 168 : 200,
                  borderColor: on ? a.color : "rgba(255,255,255,0.15)",
                  boxShadow: on ? `0 0 28px ${a.color}66` : "none",
                  animation: `flipperIn .45s ${i * 0.07}s both`,
                }}
                data-flipper-pick={a.key}
              >
                {!touch && <span className="absolute left-2 top-2 rounded-md bg-black/40 px-1.5 text-[11px] font-mono text-white/70">{i + 1}</span>}
                <div className="flex h-28 w-full items-center justify-center" style={{ animation: on ? "flipperBob 1.6s ease-in-out infinite" : undefined }}>
                  {pics[a.key] ? <img src={pics[a.key]} alt={a.name} className="h-full w-full object-contain" draggable={false} /> : <span className="text-6xl">{a.emoji}</span>}
                </div>
                <div className="mt-1 text-lg font-bold">{a.emoji} {a.name}</div>
                <div className="mb-2 min-h-[2.5rem] text-center text-xs leading-snug text-white/75">{a.line}</div>
                {(
                  [
                    ["Speed", bar(a.boost, fastest)],
                    ["Turning", bar(a.turn, nimblest)],
                    ["Air", bar(a.hop + a.length * 0.3, highest + 2.4)],
                  ] as const
                ).map(([label, v]) => (
                  <div key={label} className="mb-1 flex w-full items-center gap-2 text-[11px] text-white/70">
                    <span className="w-12">{label}</span>
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/15">
                      <span className="block h-full rounded-full" style={{ width: `${v * 100}%`, background: a.color }} />
                    </span>
                  </div>
                ))}
              </button>
            );
          })}
        </div>
        <button className={`${btn} mt-4 border-white/40 text-xs`} onClick={onClose}>
          Not now{touch ? "" : " (Esc)"}
        </button>
      </div>
    );
  }

  if (ui.phase === "idle") {
    if (!ui.near) return null;
    return (
      <div className={`pointer-events-none fixed ${touch ? "bottom-[15.5rem]" : "bottom-24"} left-1/2 z-[60] -translate-x-1/2`} data-flipper-near>
        <button className={`${btn} border-cyan-300/80`} onClick={(e) => { onOpen(); e.currentTarget.blur(); }}>
          <span className="whitespace-nowrap">🐬 Step into the portal{touch ? "" : " (E)"}</span>
        </button>
      </div>
    );
  }

  if (ui.phase === "transform") return null;
  const a = ANIMALS.find((x) => x.key === ui.animal) ?? ANIMALS[0];
  return (
    <>
      {ui.trick && (
        <div key={ui.trick.id} className={`pointer-events-none fixed left-1/2 ${touch ? "top-[4.25rem]" : "top-[7.25rem]"} z-[60] -translate-x-1/2 whitespace-nowrap rounded-full border-2 bg-black/60 px-4 py-1.5 text-sm font-bold text-white backdrop-blur-md`} style={{ borderColor: a.color, animation: "flipperIn .3s both" }} data-flipper-trick>
          <style>{`@keyframes flipperIn{from{opacity:0;transform:translate(-50%,10px) scale(.9)}to{opacity:1;transform:translate(-50%,0)}}`}</style>
          {ui.trick.text}
        </div>
      )}
      <div className={`pointer-events-none fixed ${touch ? "bottom-[13.5rem]" : "bottom-6"} left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center gap-2`} data-flipper-ride>
        <div className="flex items-center gap-3 rounded-2xl bg-black/55 px-4 py-2 text-white backdrop-blur-md">
          <span className="text-sm font-bold">{a.emoji} {a.name}</span>
          <span className="font-mono text-lg font-bold tabular-nums">{ui.speed}<span className="ml-0.5 text-[10px] font-normal text-white/60">mph</span></span>
          <span className="flex items-center gap-1 text-[10px] text-white/60">
            BOOST
            <span className="h-1.5 w-20 overflow-hidden rounded-full bg-white/15">
              <span className="block h-full rounded-full" style={{ width: `${Math.round(ui.meter * 100)}%`, background: a.color }} />
            </span>
          </span>
          {ui.bestAir > 0 && <span className="text-[11px] text-white/70">best air {ui.bestAir} m</span>}
        </div>
        {!touch && (
          <div className="rounded-full bg-black/40 px-3 py-1 text-[11px] text-white/75 backdrop-blur-md">
            W or Shift boost · hold S to dive, let go to breach · Space hops · in the air A/D spin, W/S flip · E climbs off
          </div>
        )}
        {touch && (
          <div className="pointer-events-auto flex gap-2">
            <button className={`${btn} border-cyan-300/80`} onPointerDown={() => onBoost(true)} onPointerUp={() => onBoost(false)} onPointerLeave={() => onBoost(false)}>Boost</button>
            <button className={`${btn} border-indigo-300/80`} onPointerDown={() => onDive(true)} onPointerUp={() => onDive(false)} onPointerLeave={() => onDive(false)}>Dive</button>
            <button className={`${btn} border-white/40 text-xs`} onClick={onLeave}>Climb off</button>
          </div>
        )}
      </div>
    </>
  );
}
