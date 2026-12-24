/**
 * The door in Vibe City: the Life Star's Command Center opens the real bridge
 * over the paused city. The room is fetched the first time somebody steps
 * through, so the city pays nothing for it.
 */
import { Suspense, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { hushWorldAudio } from "@/lib/audioSafety";
import { safeLazy } from "@/lib/safeLazy";

const BridgeScreen = safeLazy(() => import("./BridgeScreen"));

interface Props {
  /** The city calls this to open the room. */
  openRef: React.MutableRefObject<(() => void) | null>;
  /** Hold the city still while the room is open. */
  onPause(paused: boolean): void;
}

export function BridgeDoor({ openRef, onPause }: Props) {
  const [open, setOpen] = useState(false);
  const pause = useRef(onPause);
  pause.current = onPause;

  useEffect(() => {
    openRef.current = () => {
      if (document.pointerLockElement) document.exitPointerLock();
      setOpen(true);
    };
    return () => {
      openRef.current = null;
    };
  }, [openRef]);

  useEffect(() => {
    if (!open) return;
    pause.current(true);
    hushWorldAudio("bridge", true);
    return () => {
      hushWorldAudio("bridge", false);
      pause.current(false);
    };
  }, [open]);

  if (!open) return null;
  return createPortal(
    <Suspense fallback={<div className="fixed inset-0 z-[80]" style={{ background: "#04060a" }} />}>
      <BridgeScreen over leaveLabel="Back to the Command Center" onLeave={() => setOpen(false)} />
    </Suspense>,
    document.body,
  );
}
