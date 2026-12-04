import { useEffect, useState } from "react";
import { soundtrack, type SoundtrackState } from "./director";

/** The director's state, live. */
export function useSoundtrackState(): SoundtrackState | null {
  const [s, setS] = useState<SoundtrackState | null>(null);
  useEffect(() => soundtrack().subscribe(setS), []);
  return s;
}
