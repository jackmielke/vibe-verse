/**
 * The door in Vibe City: The World's lounge pavilion opens the real room over
 * the paused city. The room is fetched the first time somebody steps inside,
 * so the city pays nothing for it.
 */
import { Suspense, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { hushWorldAudio } from "@/lib/audioSafety";
import { safeLazy } from "@/lib/safeLazy";
import { clearDaylight } from "./daylight";

const Rooms = safeLazy(() => import("./Rooms"));

interface Props {
  /** The city calls this to open the room; `night` picks blue hour over sunset. */
  openRef: React.MutableRefObject<((night: boolean) => void) | null>;
  /** Hold the city still while the room is open. */
  onPause(paused: boolean): void;
  /** Out through the door: the city walks you onto the deck. */
  onOut(): void;
}

export function LoungeDoor({ openRef, onPause, onOut }: Props) {
  const [blue, setBlue] = useState<number | null>(null);
  const open = blue !== null; const go = useNavigate(); const trips = useRef(0);
  const pause = useRef(onPause);
  pause.current = onPause;

  useEffect(() => {
    openRef.current = (night) => {
      if (document.pointerLockElement) document.exitPointerLock();
      setBlue(night ? 1 : 0);
    };
    return () => {
      openRef.current = null;
    };
  }, [openRef]);

  useEffect(() => {
    if (!open) return;
    pause.current(true);
    hushWorldAudio("lounge", true);
    return () => {
      hushWorldAudio("lounge", false);
      pause.current(false);
    };
  }, [open]);

  // The city lands you wherever its address says; the trip number lets the same place be asked for twice.
  if (blue === null) return null;
  return createPortal(
    <Suspense fallback={<div className="fixed inset-0 z-[80]" style={{ background: "#0b0806" }} />}>
      <Rooms over blue={blue} leaveLabel="Back on deck" onLeave={() => { onOut(); setBlue(null); window.setTimeout(() => clearDaylight(1300), 200); }} onTravel={(spawn) => { setBlue(null); go(`/city?spawn=${spawn}&trip=${++trips.current}`); }} />
    </Suspense>,
    document.body,
  );
}
