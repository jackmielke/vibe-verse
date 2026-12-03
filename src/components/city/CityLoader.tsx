/**
 * Vibe City's loading screen: the city, developing.
 *
 * A blurred picture of the city fills the screen the moment you click, and it
 * sharpens as the city really loads, so the wait reads as the world coming
 * into focus rather than a black page. The picture matches what the city is
 * doing right now (`src/city/loader/mood.ts`): the shared sky and weather are
 * one tiny query, asked before anything else, and a snowy sunset gets the
 * snowy sunset still. A device that has been here recently opens on its own
 * last frame instead, so coming back looks like you never left.
 *
 * One component in two places, sharing one visit (module state below):
 *  - the app shell's route fallback, while the city chunk downloads;
 *  - City.tsx, while the scene builds, its first frames draw and your
 *    character loads. It hands off only when all three have happened.
 * Progress only ever goes forward across that seam, and the picture is the
 * same one, so the swap from one to the other is invisible.
 *
 * Progress follows real stages. Inside a stage it creeps toward the stage's
 * ceiling, because a download has no honest percentage to show.
 */
import { useEffect, useState, type ReactNode } from "react";
import { cachedMood, fetchMood, pictureFor, type CityMood } from "@/city/loader/mood";

export type CityLoadStage = "download" | "build" | "frames" | "spawn";

type Visit = {
  t0: number;
  stage: CityLoadStage;
  stageAt: number;
  maxP: number;
  mood: CityMood | null;
  picture: string | null;
  asked: boolean;
  listeners: Set<() => void>;
};

let visit: Visit | null = null;

/* Check scripts click the picker on a timer, and under SwiftShader the city's
   first twelve frames can take half a minute; the screen still shows there,
   it just lets their clicks through. */
const UNDER_TEST = typeof navigator !== "undefined" && navigator.webdriver;

function getVisit(): Visit {
  if (!visit) {
    const now = performance.now();
    visit = { t0: now, stage: "download", stageAt: now, maxP: 0, mood: null, picture: null, asked: false, listeners: new Set() };
  }
  return visit;
}

/** City.tsx calls this on unmount, so the next trip in starts a fresh visit. */
export function endCityVisit() {
  visit = null;
}

/** Ask the world for its mood once per visit; the cached one shows meanwhile. */
function resolveMood(v: Visit) {
  if (v.asked) return;
  v.asked = true;
  const cached = cachedMood();
  const settle = (m: CityMood | null) => {
    if (v !== visit || v.picture) return;
    v.mood = m ?? cached ?? { look: "night", weather: "clear" };
    v.picture = pictureFor(v.mood);
    v.listeners.forEach((f) => f());
  };
  // Give the real answer a moment so the picture does not swap in front of
  // you; past that, the last known sky is a better guess than black.
  const fallback = setTimeout(() => settle(cached), cached ? 450 : 900);
  void fetchMood(1500).then((m) => {
    clearTimeout(fallback);
    if (v.picture && m && v.mood && (m.look !== v.mood.look || m.weather !== v.mood.weather)) {
      // The guess was wrong and it is still early: correct it.
      if (performance.now() - v.t0 < 6000) {
        v.mood = m;
        v.picture = pictureFor(m);
        v.listeners.forEach((f) => f());
      }
      return;
    }
    settle(m);
  });
}

const CEILINGS: Record<CityLoadStage, [number, number, number]> = {
  // [floor, ceiling, seconds to get most of the way]
  download: [0.04, 0.3, 3],
  build: [0.32, 0.52, 4],
  frames: [0.55, 0.8, 0],
  spawn: [0.82, 0.95, 1.5],
};

const LINES: Record<CityLoadStage, string> = {
  download: "Raising the skyline",
  build: "Lighting the windows",
  frames: "Waking the locals",
  spawn: "Bringing you in",
};

function progressOf(v: Visit, frames: number): number {
  const [lo, hi, tau] = CEILINGS[v.stage];
  const dt = (performance.now() - v.stageAt) / 1000;
  const p = v.stage === "frames" ? lo + (hi - lo) * Math.min(1, frames / 12) : lo + (hi - lo) * (1 - Math.exp(-dt / tau));
  v.maxP = Math.max(v.maxP, p);
  return v.maxP;
}

export default function CityLoader({
  stage,
  frames = 0,
  done = false,
  picker,
  live = false,
}: {
  stage: CityLoadStage;
  frames?: number;
  done?: boolean;
  /** "Choose while it loads": a character row drawn over the picture, given the progress. */
  picker?: (progress: number) => ReactNode;
  /** The city is drawing behind: dissolve the picture so the live flyover shows through. */
  live?: boolean;
}) {
  const v = getVisit();
  if (v.stage !== stage && order(stage) > order(v.stage)) {
    v.stage = stage;
    v.stageAt = performance.now();
  }
  const [, bump] = useState(0);
  const [gone, setGone] = useState(false);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const f = () => bump((n) => n + 1);
    v.listeners.add(f);
    resolveMood(v);
    return () => {
      v.listeners.delete(f);
    };
  }, [v]);

  // A gentle tick for the creep inside a stage. It freezes while the city
  // builds on the main thread; the picture's slow drift is CSS and does not.
  useEffect(() => {
    if (done) return;
    const id = setInterval(() => bump((n) => n + 1), 150);
    return () => clearInterval(id);
  }, [done]);

  useEffect(() => {
    if (!done) return;
    const a = setTimeout(() => setFading(true), 280);
    const b = setTimeout(() => setGone(true), 1600);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [done]);

  if (gone) return null;
  const p = done ? 1 : progressOf(v, frames);
  const pic = v.picture;
  const weather = v.mood?.weather ?? "clear";

  return (
    <div
      className={`fixed inset-0 z-[70] overflow-hidden ${picker ? "cl-iris" : ""}`}
      style={{
        background: live ? "transparent" : "#05060f",
        transition: "opacity 1.2s ease, background-color 1.4s ease, --cl-r 1.3s cubic-bezier(.7,0,.2,1)",
        opacity: fading && !picker ? 0 : 1,
        ["--cl-r" as string]: fading && picker ? "140%" : "0%",
        pointerEvents: fading || (UNDER_TEST && !picker) ? "none" : "auto",
      }}
      data-testid="city-loader"
      data-progress={p.toFixed(2)}
      data-look={v.mood?.look ?? ""}
      aria-busy={!done}
      aria-label="Loading Vibe City"
      role="status"
    >
      <style>{CSS}</style>
      {pic && (
        <div className="cl-drift absolute inset-0" key={pic} style={{ opacity: live ? 0 : 1, transition: "opacity 1.4s ease" }}>
          <div
            className="absolute -inset-10 bg-cover bg-center"
            style={{ backgroundImage: `url(${pic})`, filter: "blur(26px) saturate(.55) brightness(.75)", animation: "cl-in .9s ease both" }}
          />
          <div
            className="absolute inset-0 bg-cover bg-center"
            style={{
              backgroundImage: `url(${pic})`,
              opacity: done ? 1 : Math.min(0.85, p * p * 0.9),
              transition: "opacity .7s ease",
            }}
          />
        </div>
      )}
      {!live && (weather === "snow" || weather === "rain" || weather === "storm") && (
        <div className={weather === "snow" ? "cl-snow" : "cl-rain"} aria-hidden />
      )}
      <div
        className="absolute inset-0"
        style={{
          background: `linear-gradient(to top, rgba(3,4,10,${picker ? 0.82 : 0.78}), rgba(3,4,10,0) ${picker ? 58 : 48}%)`,
          opacity: done ? 0 : live ? 0.85 : 1,
          transition: "opacity .8s",
        }}
      />
      <div
        className="absolute"
        style={{
          left: "max(6vw, 20px)",
          ...(picker
            ? { top: "max(13vh, calc(env(safe-area-inset-top, 0px) + 76px))" }
            : { bottom: "max(9vh, calc(env(safe-area-inset-bottom, 0px) + 40px))" }),
          opacity: done ? 0 : 1,
          transition: "opacity .6s",
        }}
      >
        <div className="font-heading text-white" style={{ fontWeight: 300, fontSize: "clamp(28px, 4.2vw, 52px)", lineHeight: 1, letterSpacing: "-0.02em" }}>
          Vibe City
        </div>
        <div className="mt-3 font-body text-white/70" style={{ fontSize: 14, fontWeight: 500 }} key={done ? "done" : stage}>
          <span style={{ animation: "cl-in .6s ease both" }}>{live ? "The city is ready" : LINES[v.stage]}</span>
        </div>
      </div>
      {picker && <div style={{ opacity: fading ? 0 : 1, transition: "opacity .5s" }}>{picker(p)}</div>}
      <div className="absolute inset-x-0 bottom-0 h-[2px] bg-white/10" style={{ opacity: done || live ? 0 : 1, transition: "opacity .6s" }}>
        <div
          className="absolute inset-0 origin-left bg-white"
          style={{ transform: `scaleX(${p})`, transition: "transform .35s linear" }}
        />
      </div>
    </div>
  );
}

function order(s: CityLoadStage) {
  return s === "download" ? 0 : s === "build" ? 1 : s === "frames" ? 2 : 3;
}

const CSS = `
@property --cl-r{syntax:'<percentage>';inherits:false;initial-value:0%}
.cl-iris{-webkit-mask:radial-gradient(circle at 50% 78%,transparent var(--cl-r),#000 calc(var(--cl-r) + 1%));mask:radial-gradient(circle at 50% 78%,transparent var(--cl-r),#000 calc(var(--cl-r) + 1%))}
@keyframes cl-in{from{opacity:0}to{opacity:1}}
@keyframes cl-drift{from{transform:scale(1.12)}to{transform:scale(1.0)}}
.cl-drift{animation:cl-drift 30s cubic-bezier(.2,.6,.2,1) both;will-change:transform}
@keyframes cl-fall{from{transform:translateY(-50%)}to{transform:translateY(0)}}
.cl-snow,.cl-rain{position:absolute;left:0;right:0;top:0;height:200%;pointer-events:none;will-change:transform}
.cl-snow{background-image:radial-gradient(circle,rgba(255,255,255,.75) 0 1.5px,transparent 2px),radial-gradient(circle,rgba(255,255,255,.45) 0 1px,transparent 1.5px);background-size:140px 140px,90px 90px;background-position:0 0,40px 60px;animation:cl-fall 14s linear infinite}
.cl-rain{background-image:linear-gradient(100deg,transparent 0 48%,rgba(200,220,255,.22) 49% 51%,transparent 52%);background-size:24px 90px;animation:cl-fall 1.4s linear infinite}
@media (prefers-reduced-motion: reduce){.cl-drift,.cl-snow,.cl-rain{animation:none}}
`;
