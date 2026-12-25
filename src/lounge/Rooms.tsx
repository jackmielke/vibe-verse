/**
 * The photoreal rooms that open into each other. A door with a `to` lands here:
 * the room you leave goes dark, the one behind the door is fetched and opened,
 * and the hour and the way out come along.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RoomDef } from "./def";
import { LOUNGE } from "./lounge";
import LoungeScreen, { type LoungeScreenProps } from "./LoungeScreen";

export { prefetchRoom } from "./room";
export { LOUNGE };

export type RoomId = "lounge" | "undersea" | "attic";
const ROOMS: Record<RoomId, () => Promise<RoomDef>> = { lounge: () => Promise.resolve(LOUNGE), undersea: () => import("@/undersea/undersea").then((m) => m.UNDERSEA), attic: () => import("@/attic/attic").then((m) => m.ATTIC) };

export default function Rooms({ first = "lounge", blue = 0, wait = false, ...rest }: Omit<LoungeScreenProps, "def" | "onRoom"> & { first?: RoomId }) {
  const [at, setAt] = useState<{ id: RoomId; from: string | null; blue: number }>({ id: first, from: null, blue }); const [def, setDef] = useState<RoomDef | null>(first === "lounge" ? LOUNGE : null); const [dark, setDark] = useState(false); const timer = useRef(0);
  useEffect(() => { let off = false; ROOMS[at.id]().then((d) => { if (!off) { setDef(d); setDark(false); } }).catch((e) => { console.error("[lounge]", e); if (!off) { setDark(false); setAt((a) => (a.id === "lounge" ? a : { ...a, id: "lounge" })); } }); return () => { off = true; }; }, [at]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const onRoom = useCallback((to: string, hour: number) => { if (!(to in ROOMS)) return; setDark(true); clearTimeout(timer.current); timer.current = window.setTimeout(() => setAt((a) => ({ id: to as RoomId, from: a.id, blue: hour })), 650); }, []);
  const here = useMemo(() => (def ? { ...def, start: (at.from && def.arrive?.[at.from]) || def.start } : null), [def, at.from]);
  return (
    <>
      {here && here.id === at.id ? <LoungeScreen key={at.id} {...rest} def={here} wait={wait && at.from === null} blue={at.blue} onRoom={onRoom} /> : <div className="fixed inset-0" style={{ background: rest.quiet ? "transparent" : "#0b0806", pointerEvents: rest.quiet ? "none" : undefined, zIndex: rest.over ? 80 : 0 }} />}
      <div aria-hidden className="fixed inset-0" style={{ background: "#0b0806", zIndex: 81, opacity: dark ? 1 : 0, transition: "opacity .6s", pointerEvents: "none" }} />
    </>
  );
}
