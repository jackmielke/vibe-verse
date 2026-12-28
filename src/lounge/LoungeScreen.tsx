/**
 * The lounge with its door, its card and its few buttons. Two hosts mount it:
 * /owners-lounge, and The World in Vibe City, which opens it over the paused
 * city when you step through the lounge's doors.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Joystick } from "@/magician/ui/Joystick";
import { GuestList, Talk } from "./Company";
import { createLounge, type Lounge, type LoungeHud } from "./engine";
import { HoloPanel } from "./HoloPanel";
import { LOUNGE } from "./lounge";
import { nextHour, type RoomDef } from "./def";
import { isPhone } from "./phone";
import { Btn } from "./ui";
import type { Pose } from "./crossing";
import type { RoomLink } from "./threshold";

const SERIF = "'Cormorant Garamond', 'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif";
const BODY = "Manrope, system-ui, sans-serif";

const hourName = ({ words: w }: RoomDef, t: number, short: boolean) => (t < -0.5 ? (short ? w.noonShort : w.noon) : t > 0.5 ? (short ? w.nightShort : w.night) : short ? w.dayShort : w.day);

export interface LoungeScreenProps { /** Another room to run with the same doors and buttons. */ def?: RoomDef; onLeave(): void; /** Off to a place in Vibe City, by its `?spawn=`. */ onTravel?(spawn: string): void; /** Through a door to another of the rooms, at this hour. */ onRoom?(to: string, blue: number): void; leaveLabel: string; /** 0 golden hour, 1 blue hour. */ blue?: number; over?: boolean; bare?: boolean; /** Seen only through its door, by somebody still outside: no buttons, no card, no hands. */ quiet?: boolean; /** Do not draw until the walk in (threshold.ts) says so. */ wait?: boolean; /** Take the walk out through the door; false if nobody can. */ onWalkOut?(from: Pose, link: RoomLink): boolean; onLink?(l: RoomLink | null): void; onFail?(): void }

export default function LoungeScreen({ onLeave, onTravel, onRoom, leaveLabel, blue = 0, over = false, bare = false, def = LOUNGE, quiet = false, wait = false, onWalkOut, onLink, onFail }: LoungeScreenProps) {
  const host = useRef<HTMLDivElement>(null); const eng = useRef<Lounge | null>(null); const leave = useRef(onLeave); leave.current = onLeave; const travel = useRef(onTravel); travel.current = onTravel; const room = useRef(onRoom); room.current = onRoom; const hour = useRef(blue); const walk = useRef(onWalkOut); walk.current = onWalkOut; const linked = useRef(onLink); linked.current = onLink; const fail = useRef(onFail); fail.current = onFail;
  const [phone] = useState(isPhone); const [f, setF] = useState(0); const [ready, setReady] = useState(false); const [failed, setFailed] = useState(false); const [hud, setHud] = useState<LoungeHud | null>(null); const [hint, setHint] = useState(true); const [run, setRun] = useState(0); const [list, setList] = useState(false);

  useEffect(() => {
    if (!host.current) return; setReady(false); setFailed(false); setF(0);
    let e: Lounge | null = null;
    try { e = createLounge({ def, container: host.current, phone, blue, bare, swallowKeys: over, wait, walkOut: (from) => (eng.current && walk.current ? walk.current(from, eng.current.link) : false), onProgress: setF, onReady: () => setReady(true), onHud: (h) => { hour.current = h.blue; setHud(h); }, onTravel: travel.current ? (s) => travel.current?.(s) : undefined, onDoor: (to) => (to && room.current ? room.current(to, hour.current) : leave.current()), onError: (x) => { console.error("[lounge]", x); setFailed(true); fail.current?.(); } }); eng.current = e; linked.current?.(e.link); } catch (x) { console.error("[lounge]", x); setFailed(true); fail.current?.(); }
    return () => { eng.current = null; linked.current?.(null); e?.dispose(); };
    // The evening you arrive in is the one you came through the door with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phone, over, bare, run, def]);
  useEffect(() => { if (!ready || quiet) return; const t = window.setTimeout(() => setHint(false), 9000); return () => clearTimeout(t); }, [ready, quiet]);
  /** Out without the walk to the door: the light, then the deck. */
  const out = () => (eng.current ? eng.current.goOut(true) : leave.current());
  useEffect(() => { const h = (ev: KeyboardEvent) => { if (ev.key === "Escape" && !quiet && !hud?.cinema && !hud?.talk && !hud?.desk?.open && !list) out(); }; if (!over) return; document.addEventListener("keydown", h, true); return () => document.removeEventListener("keydown", h, true); }, [over, quiet, hud?.cinema, hud?.talk, hud?.desk?.open, list]);
  // Two familiar faces are already up here, so the room is never empty the first time.
  useEffect(() => { if (!ready || quiet || bare || navigator.webdriver) return; const t = window.setTimeout(() => { eng.current?.invite("vibey"); if (!phone) eng.current?.invite("Pug"); }, 2600); return () => clearTimeout(t); }, [ready, quiet, bare, phone, run]);
  const onStick = useCallback((x: number, y: number) => eng.current?.stick(x, y), []);
  const late = (hud?.blue ?? blue) > 0.5; const next = nextHour(def, hud?.blue ?? blue); const lamp = hud?.lamp ?? 1; const film = !!hud?.cinema; const talk = hud?.talk ?? null; const map = !!hud?.desk?.open;
  useEffect(() => { if (map) { setList(false); setHint(false); } }, [map]);

  return (
    <div className="fixed inset-0 overflow-hidden select-none" style={{ zIndex: over ? 80 : 0, background: quiet ? "transparent" : "#0b0806", pointerEvents: quiet ? "none" : undefined, fontFamily: BODY, WebkitUserSelect: "none" }} data-lounge={quiet ? "door" : ready ? "ready" : "loading"} aria-hidden={quiet || undefined}>
      <div ref={host} className="absolute inset-0" />
      {!bare && !quiet && !ready && !failed && (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-8" style={{ color: "#e9dcc3" }}>
          <div style={{ fontFamily: SERIF, fontSize: phone ? 38 : 56, lineHeight: 1.02, letterSpacing: "-.01em" }}>{def.words.title}</div>
          <div className="mt-3 text-sm" style={{ color: "#a08f76" }}>{def.words.place}</div>
          <div className="mt-9 h-px overflow-hidden" style={{ width: 180, background: "rgba(233,220,195,.18)" }} role="progressbar" aria-label={def.words.opening} aria-valuenow={Math.round(f * 100)}><div className="h-full" style={{ width: `${Math.max(3, f * 100)}%`, background: "#d9b26a", transition: "width .35s ease-out" }} /></div>
        </div>
      )}
      {failed && !quiet && (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-8 gap-5" style={{ color: "#e9dcc3" }}>
          <div style={{ fontFamily: SERIF, fontSize: 34 }}>This room could not open on this device.</div>
          <div className="flex gap-3"><Btn onClick={() => setRun((n) => n + 1)}>Try again</Btn><Btn onClick={() => leave.current()}>{leaveLabel}</Btn></div>
        </div>
      )}
      {!bare && !quiet && ready && !failed && (
        <>
          {/* On its own page the site's Home pill is the way out. */}
          {over && !map && <div className="absolute flex items-center gap-2" style={{ top: "max(14px, env(safe-area-inset-top))", left: 14, opacity: film ? 0 : 1, transition: "opacity .5s", pointerEvents: film ? "none" : "auto" }}><Btn onClick={out}>{leaveLabel}</Btn></div>}
          {map && <HoloPanel phone={phone} info={hud!.desk!} onPick={(id) => eng.current?.deskGo(id)} onWhole={() => eng.current?.deskHome()} onClose={() => eng.current?.desk(false)} onTravel={onTravel} />}
          {!map && <div className="absolute flex items-center gap-2" style={{ top: "max(14px, env(safe-area-inset-top))", right: 14, opacity: film ? 0 : 1, transition: "opacity .5s", pointerEvents: film ? "none" : "auto" }}>
            <Btn tight={phone} title={def.words.dayWhat} onClick={() => eng.current?.setBlue(next)}>{hourName(def, next, phone)}</Btn>
            <Btn tight={phone} title="Lamps (L)" onClick={() => eng.current?.setLamp(lamp > 0.6 ? 0.35 : lamp > 0.2 ? 0 : 1)}>{phone ? "Lamps" : lamp > 0.6 ? "Dim the lamps" : lamp > 0.2 ? "Lamps off" : "Lamps on"}</Btn>
            {def.guests !== false && <Btn tight={phone} title="Who is here" onClick={() => setList((v) => !v)}>Guests</Btn>}
            {hud?.vr !== "no" && hud?.vr && <Btn tight={phone} strong title="Step in with your headset" onClick={() => eng.current?.vr()}>{hud.vr === "on" ? "Leave VR" : "Enter VR"}</Btn>}
            <Btn tight={phone} title="A slow look round (C)" onClick={() => eng.current?.cinema(true)}>{phone ? "View" : "Take it in"}</Btn>
          </div>}
          {list && !film && <GuestList phone={phone} guests={hud?.guests ?? []} full={!!hud?.full} onInvite={(id) => { eng.current?.invite(id); setHint(false); }} onHome={(k) => eng.current?.sendHome(k)} onEverybodyHome={() => eng.current?.allHome()} onClose={() => setList(false)} />}
          {talk && !film && <Talk key={talk.key} room={def.words.chat} phone={phone} who={talk} look={late ? def.words.nightLook : def.words.dayLook} onClose={() => eng.current?.hush()} />}
          {film && <button type="button" aria-label="Back to walking" className="absolute inset-0 cursor-pointer" onClick={() => eng.current?.cinema(false)} style={{ background: "transparent" }} />}
          {hud?.line && !map && <div role="status" className="absolute left-1/2 text-center" style={{ transform: "translateX(-50%)", bottom: phone ? 214 : 118, width: "min(560px, 86vw)", color: "#f4ead6", fontFamily: SERIF, fontSize: phone ? 20 : 25, lineHeight: 1.25, textShadow: "0 1px 14px rgba(0,0,0,.85), 0 0 3px rgba(0,0,0,.6)", textWrap: "balance" }}>{hud.line}</div>}
          {!film && !talk && !(phone && list) && (hud?.spot || hud?.seated) && <div className="absolute left-1/2" style={{ transform: "translateX(-50%)", bottom: phone ? 158 : 54 }}><Btn strong onClick={() => eng.current?.act()}>{!phone && <kbd className="mr-2 rounded px-1.5 py-0.5 text-xs" style={{ background: "rgba(20,14,8,.16)", fontFamily: BODY }}>E</kbd>}{hud.seated ? "Get up" : hud.spot!.verb}</Btn></div>}
          {hint && !film && !talk && !list && !hud?.spot && !hud?.seated && <div className="absolute left-1/2 text-center text-sm" style={{ transform: "translateX(-50%)", bottom: phone ? 164 : 30, color: "rgba(244,234,214,.86)", textShadow: "0 1px 8px rgba(0,0,0,.8)", width: "80vw" }}>{phone ? "Drag to look, stick to walk" : "Drag to look. Walk with W A S D, or click the floor."}</div>}
          {phone && !film && !talk && !list && !map && <div className="absolute" style={{ left: 20, bottom: "max(22px, env(safe-area-inset-bottom))", opacity: 0.72 }}><Joystick onMove={onStick} size={108} /></div>}
        </>
      )}
    </div>
  );
}
