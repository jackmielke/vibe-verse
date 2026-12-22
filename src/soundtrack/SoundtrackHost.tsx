/**
 * Mounted once in App. Tells the director what the current page wants, hands
 * VIBE FM the floor while it plays, and draws the small music control on the
 * pages where the soundtrack is the only music (the front door and menus).
 * Worlds that drive the soundtrack themselves (Vibe City) draw the control in
 * their own HUD with `MusicControl`.
 */
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { soundtrack } from "./director";
import { routeCue } from "./scene";
import { MusicControl } from "./MusicControl";
import { onWorldSound, worldSound } from "@/lib/worldSound";

export default function SoundtrackHost() {
  const { pathname } = useLocation();
  const cue = routeCue(pathname);

  useEffect(() => {
    soundtrack().setRouteCue(cue);
  }, [pathname, cue]);

  // VIBE FM is music; while it plays, the soundtrack waits.
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ playing?: boolean }>).detail;
      soundtrack().claim("vibefm", !!d?.playing);
    };
    window.addEventListener("vibefm:state", on);
    return () => window.removeEventListener("vibefm:state", on);
  }, []);

  // The one "all sound off" switch (Vibe City's Sound panel, Settings) holds
  // the music too, without touching its own on/off and volume.
  useEffect(() => {
    soundtrack().claim("sound-off", worldSound().muted);
    return onWorldSound((s) => soundtrack().claim("sound-off", s.muted));
  }, []);

  if (!cue) return null;
  return (
    <div className="fixed left-3 bottom-3 z-40 pointer-events-auto" style={{ marginBottom: "env(safe-area-inset-bottom)" }}>
      <MusicControl compact />
    </div>
  );
}
