/**
 * The bridge with its card and its few buttons. Two hosts mount it:
 * /life-star-bridge, and the Life Star's Command Center in Vibe City, which
 * opens it over the paused city when you walk through the bridge door.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Joystick } from "@/magician/ui/Joystick";
import { createBridge, type Bridge, type BridgeHud } from "./engine";

export function isPhone(): boolean {
  try { return window.matchMedia("(max-width: 640px)").matches || (window.matchMedia("(pointer: coarse)").matches && Math.min(window.innerWidth, window.innerHeight) < 900); } catch { return false; }
}
const SERIF = "'Cormorant Garamond', 'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif";
const BODY = "Manrope, system-ui, sans-serif";

export interface BridgeScreenProps { onLeave(): void; leaveLabel: string; over?: boolean; bare?: boolean }

export default function BridgeScreen({ onLeave, leaveLabel, over = false, bare = false }: BridgeScreenProps) {
  const host = useRef<HTMLDivElement>(null); const eng = useRef<Bridge | null>(null); const leave = useRef(onLeave); leave.current = onLeave;
  const [phone] = useState(isPhone); const [f, setF] = useState(0); const [ready, setReady] = useState(false); const [failed, setFailed] = useState(false); const [hud, setHud] = useState<BridgeHud | null>(null); const [hint, setHint] = useState(true); const [run, setRun] = useState(0);

  useEffect(() => {
    if (!host.current) return; setReady(false); setFailed(false); setF(0);
    let e: Bridge | null = null;
    try { e = createBridge({ container: host.current, phone, bare, swallowKeys: over, onProgress: setF, onReady: () => setReady(true), onHud: setHud, onDoor: () => leave.current(), onError: (x) => { console.error("[bridge]", x); setFailed(true); } }); eng.current = e; } catch (x) { console.error("[bridge]", x); setFailed(true); }
    return () => { eng.current = null; e?.dispose(); };
  }, [phone, over, bare, run]);
  useEffect(() => { if (!ready) return; const t = window.setTimeout(() => setHint(false), 9000); return () => clearTimeout(t); }, [ready]);
  useEffect(() => { const h = (ev: KeyboardEvent) => { if (ev.key === "Escape" && !hud?.cinema) leave.current(); }; if (!over) return; document.addEventListener("keydown", h, true); return () => document.removeEventListener("keydown", h, true); }, [over, hud?.cinema]);
  const onStick = useCallback((x: number, y: number) => eng.current?.stick(x, y), []);
  const lamp = hud?.lamp ?? 1; const film = !!hud?.cinema; const rising = !!hud?.rising;

  return (
    <div className="fixed inset-0 overflow-hidden select-none" style={{ zIndex: over ? 80 : 0, background: "#04060a", fontFamily: BODY, WebkitUserSelect: "none" }} data-bridge={ready ? "ready" : "loading"}>
      <div ref={host} className="absolute inset-0" />
      {!bare && !ready && !failed && (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-8" style={{ color: "#e6ecef" }}>
          <div style={{ fontFamily: SERIF, fontSize: phone ? 38 : 56, lineHeight: 1.02, letterSpacing: "-.01em" }}>The Bridge</div>
          <div className="mt-3 text-sm" style={{ color: "#8fa0a8" }}>Aboard the Life Star, 1,600 km up</div>
          <div className="mt-9 h-px overflow-hidden" style={{ width: 180, background: "rgba(230,236,239,.18)" }} role="progressbar" aria-label="Opening the bridge" aria-valuenow={Math.round(f * 100)}><div className="h-full" style={{ width: `${Math.max(3, f * 100)}%`, background: "#e8b46a", transition: "width .35s ease-out" }} /></div>
        </div>
      )}
      {failed && (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-8 gap-5" style={{ color: "#e6ecef" }}>
          <div style={{ fontFamily: SERIF, fontSize: 34 }}>The bridge could not open on this device.</div>
          <div className="flex gap-3"><Btn onClick={() => setRun((n) => n + 1)}>Try again</Btn><Btn onClick={() => leave.current()}>{leaveLabel}</Btn></div>
        </div>
      )}
      {!bare && ready && !failed && (
        <>
          {over && <div className="absolute flex items-center gap-2" style={{ top: "max(14px, env(safe-area-inset-top))", left: 14, opacity: film ? 0 : 1, transition: "opacity .5s", pointerEvents: film ? "none" : "auto" }}><Btn onClick={() => leave.current()}>{leaveLabel}</Btn></div>}
          <div className="absolute flex items-center gap-2" style={{ top: "max(14px, env(safe-area-inset-top))", right: 14, opacity: film ? 0 : 1, transition: "opacity .5s", pointerEvents: film ? "none" : "auto" }}>
            <Btn tight={phone} title="Watch the Sun come up over the Earth (R)" onClick={() => { eng.current?.sunrise(); setHint(false); }}>{rising ? (phone ? "Rising" : "Sunrise...") : phone ? "Sunrise" : "Watch the sunrise"}</Btn>
            <Btn tight={phone} title="Cabin lights (L)" onClick={() => eng.current?.setLamp(lamp > 0.6 ? 0.35 : lamp > 0.2 ? 0.05 : 1)}>{phone ? "Lights" : lamp > 0.6 ? "Dim the lights" : lamp > 0.2 ? "Lights off" : "Lights on"}</Btn>
            <Btn tight={phone} title="A slow look round (C)" onClick={() => eng.current?.cinema(true)}>{phone ? "View" : "Take it in"}</Btn>
          </div>
          {film && <button type="button" aria-label="Back to walking" className="absolute inset-0 cursor-pointer" onClick={() => eng.current?.cinema(false)} style={{ background: "transparent" }} />}
          {hud?.line && <div role="status" className="absolute left-1/2 text-center" style={{ transform: "translateX(-50%)", bottom: phone ? 214 : 118, width: "min(560px, 86vw)", color: "#f1f4f2", fontFamily: SERIF, fontSize: phone ? 20 : 25, lineHeight: 1.25, textShadow: "0 1px 14px rgba(0,0,0,.85), 0 0 3px rgba(0,0,0,.6)", textWrap: "balance" }}>{hud.line}</div>}
          {!film && hud?.spot && <div className="absolute left-1/2" style={{ transform: "translateX(-50%)", bottom: phone ? 158 : 54 }}><Btn strong onClick={() => eng.current?.act()}>{!phone && <kbd className="mr-2 rounded px-1.5 py-0.5 text-xs" style={{ background: "rgba(20,14,8,.16)", fontFamily: BODY }}>E</kbd>}{hud.spot.verb}</Btn></div>}
          {hint && !film && !hud?.spot && <div className="absolute left-1/2 text-center text-sm" style={{ transform: "translateX(-50%)", bottom: phone ? 164 : 30, color: "rgba(241,244,242,.86)", textShadow: "0 1px 8px rgba(0,0,0,.8)", width: "80vw" }}>{phone ? "Drag to look, stick to walk" : "Drag to look. Walk with W A S D, or click the floor. R for the sunrise."}</div>}
          {phone && !film && <div className="absolute" style={{ left: 20, bottom: "max(22px, env(safe-area-inset-bottom))", opacity: 0.72 }}><Joystick onMove={onStick} size={108} /></div>}
        </>
      )}
    </div>
  );
}

function Btn({ children, onClick, strong, tight, title }: { children: React.ReactNode; onClick(): void; strong?: boolean; tight?: boolean; title?: string }) {
  return (
    <button type="button" title={title} onClick={onClick} className="inline-flex items-center rounded-full text-sm font-medium whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8b46a] active:scale-[.98]"
      style={{ minHeight: 40, padding: strong ? "0 20px" : tight ? "0 11px" : "0 15px", color: strong ? "#1c130a" : "#f1f4f2", background: strong ? "#ecd3a2" : "rgba(8,12,16,.5)", border: strong ? "0" : "1px solid rgba(241,244,242,.2)", backdropFilter: strong ? undefined : "blur(10px)", WebkitBackdropFilter: strong ? undefined : "blur(10px)", transition: "transform .12s, background .2s" }}>
      {children}
    </button>
  );
}
