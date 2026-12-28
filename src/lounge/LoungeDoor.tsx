/**
 * The door in Vibe City: The World's lounge pavilion opens the real room. You
 * walk in (threshold.ts moves the city's camera, crossing.ts has the numbers),
 * and once you are past the wall the city holds still underneath.
 *
 * The room costs the city nothing until somebody comes near: its files are asked
 * for within a few steps of the pavilion, and on a computer it is built, unseen,
 * as you come up to the door. A phone builds it when the door is asked for.
 */
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import type * as THREE from "three";
import type { SkyLook } from "@/city/sky";
import { offLounge } from "@/city/cruise/layout";
import { hushWorldAudio } from "@/lib/audioSafety";
import { safeLazy } from "@/lib/safeLazy";
import type { Pose } from "./crossing";
import { clearDaylight } from "./daylight";
import { isPhone } from "./phone";
import type { RoomLink, Threshold, ThresholdEvents } from "./threshold";

const load = () => import("./Rooms");
const Rooms = safeLazy(load);
/** Metres from the pavilion: ask for the files, build the room, let it go again. */
const NEAR = { files: 16, build: 5, gone: 34 };

interface Props {
  /** The city calls this to open the room, with the hour outside (loungeHour). */
  openRef: React.MutableRefObject<((hour: number) => void) | null>;
  /** The city's camera, on its way through the door. */
  threshold: React.MutableRefObject<Threshold | null>;
  player: React.MutableRefObject<THREE.Vector3 | null>;
  /** Hold the city still while the room is open. */
  onPause(paused: boolean): void;
  /** Out through the door: the city puts you on the step and walks you onto the deck. */
  onOut(): void;
}
/** `warm`: built, unseen. `walk`: on the way through, both drawn. `open`: inside. */
type Mode = "shut" | "warm" | "walk" | "open";

export function LoungeDoor({ openRef, threshold, player, onPause, onOut }: Props) {
  const [mode, setMode] = useState<Mode>("shut"); const [hour, setHour] = useState(0); const [slow, setSlow] = useState(false); const now = useRef<Mode>("shut"); now.current = mode;
  const go = useNavigate(); const trips = useRef(0); const link = useRef<RoomLink | null>(null); const [phone] = useState(isPhone); const landing = useRef(false); const later = useRef(0);
  const pause = useRef(onPause); pause.current = onPause; const out = useRef(onOut); out.current = onOut;

  // Down at the door the files are already on their way.
  useEffect(() => {
    let asked = false; const id = window.setInterval(() => {
      const p = player.current; if (!p || document.hidden || Math.abs(p.y - 35) > 9) { if (now.current === "warm" && p) setMode("shut"); return; } const d = offLounge(p.x, p.z);
      if (d < NEAR.files && !asked) { asked = true; const thrifty = (navigator as unknown as { connection?: { saveData?: boolean } }).connection?.saveData; void load().then((m) => { if (!phone && !thrifty) void m.prefetchRoom(m.LOUNGE); }).catch(() => { asked = false; }); }
      if (now.current === "shut" && !phone && d < NEAR.build && !navigator.webdriver) setMode("warm"); else if (now.current === "warm" && d > NEAR.gone) setMode("shut");
    }, 600); return () => clearInterval(id);
  }, [player, phone]);

  /** Without the walk: the room, at once, with its own card while it loads. */
  const cut = useCallback(() => { setSlow(false); if (link.current) link.current.land(); else landing.current = true; setMode("open"); }, []);
  const events = useRef<ThresholdEvents>({ onIn() {}, onOut() {}, onFree() {}, onWait() {} });
  events.current = {
    onIn: () => { setSlow(false); setMode("open"); },
    onOut: () => { setSlow(false); if (now.current === "walk") out.current(); },
    // The room is thrown away once the camera has settled, where a dropped frame does not show.
    onFree: () => { clearTimeout(later.current); later.current = window.setTimeout(() => { if (now.current === "walk") setMode("shut"); }, 500); },
    onWait: setSlow,
  };
  const on = useRef<ThresholdEvents>({ onIn: () => events.current.onIn(), onOut: () => events.current.onOut(), onFree: () => events.current.onFree(), onWait: (w) => events.current.onWait(w) });
  /** Both pictures have to be the same size and in the same place, and nobody has asked for less motion. */
  const canWalk = useCallback(() => {
    const c = document.querySelector("[data-city-canvas]")?.getBoundingClientRect(); return !!threshold.current && !!c && Math.abs(c.left) < 1.5 && Math.abs(c.top) < 1.5 && Math.abs(c.width - innerWidth) < 2 && Math.abs(c.height - innerHeight) < 2 && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, [threshold]);

  useEffect(() => {
    openRef.current = (h) => {
      if (now.current === "walk" || now.current === "open" || threshold.current?.busy()) return; if (document.pointerLockElement) document.exitPointerLock();
      landing.current = false; clearTimeout(later.current); setHour(h); link.current?.hour(h); if (!canWalk()) { cut(); return; }
      setMode("walk"); threshold.current!.link(link.current); threshold.current!.goIn(on.current);
    };
    return () => { openRef.current = null; };
  }, [openRef, threshold, canWalk, cut]);
  const onLink = useCallback((l: RoomLink | null) => { link.current = l; if (now.current === "walk") threshold.current?.link(l); }, [threshold]);
  // Asked for in a hurry before it was built: it lands as soon as it can.
  useEffect(() => { if (mode !== "open") return; const id = window.setInterval(() => { if (!landing.current) { clearInterval(id); return; } if (link.current?.ready()) { landing.current = false; link.current.land(); clearInterval(id); } }, 60); return () => clearInterval(id); }, [mode]);

  const inside = mode === "open", walking = mode === "walk";
  useEffect(() => { if (!inside) return; pause.current(true); hushWorldAudio("lounge", true); return () => { hushWorldAudio("lounge", false); pause.current(false); }; }, [inside]);
  useEffect(() => { document.body.classList.toggle("vibe-lounge-walk", walking); return () => document.body.classList.remove("vibe-lounge-walk"); }, [walking]);
  // Changed your mind on the doorstep.
  useEffect(() => { if (!walking) return; const h = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); threshold.current?.cancel(); } }; document.addEventListener("keydown", h, true); return () => document.removeEventListener("keydown", h, true); }, [walking, threshold]);
  useEffect(() => () => clearTimeout(later.current), []);

  const onWalkOut = useCallback((from: Pose, l: RoomLink) => { if (!canWalk()) return false; setMode("walk"); pause.current(false); threshold.current!.goOut(from, l, on.current); return true; }, [canWalk, threshold]);
  if (mode === "shut") return null;
  return createPortal(
    <div data-lounge-keep>
      <Suspense fallback={inside ? <div className="fixed inset-0 z-[80]" style={{ background: "#0b0806" }} /> : null}>
        {/* The city lands you wherever its address says; the trip number lets the same place be asked for twice. */}
        <Rooms over wait quiet={!inside} blue={hour} leaveLabel="Back on deck" onLink={onLink} onWalkOut={onWalkOut} onFail={() => { threshold.current?.link(null); if (now.current === "walk") { threshold.current?.cancel(); window.setTimeout(() => setMode("open"), 0); } }}
          onLeave={() => { onOut(); setMode("shut"); window.setTimeout(() => clearDaylight(1300), 200); }} onTravel={(spawn) => { setMode("shut"); go(`/city?spawn=${spawn}&trip=${++trips.current}`); }} />
      </Suspense>
      {slow && walking && <div role="status" className="fixed left-1/2 text-center" style={{ zIndex: 82, bottom: "16%", transform: "translateX(-50%)", color: "#f4ead6", fontFamily: "'Cormorant Garamond', 'Iowan Old Style', Georgia, serif", fontSize: 25, textShadow: "0 1px 14px rgba(0,0,0,.85), 0 0 3px rgba(0,0,0,.6)" }}>One moment, they are finding the key.</div>}
    </div>,
    document.body,
  );
}

/** The hour inside for the sky outside. */
export const loungeHour = (look: SkyLook): "noon" | "golden" | "night" => (look === "day" ? "noon" : look === "sunset" ? "golden" : "night");
/** The same, as the room counts it. */
export const loungeTime = (look: SkyLook): number => ({ noon: -1, golden: 0, night: 1 })[loungeHour(look)];
