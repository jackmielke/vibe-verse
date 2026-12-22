/**
 * Mounted once in App, outside AppChrome so the full-screen worlds count too.
 * Keeps this tab's line on the who's-online channel (src/lib/whoOnline.ts)
 * current: the name you go by, the character you play as, the world you are in.
 */
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useVibeIdentity } from "@/hooks/use-vibe-identity";
import { useActiveCharacter } from "@/hooks/use-active-character";
import { worldByRoute } from "@/worlds/registry";
import { guestNumber } from "@/lib/activity";
import { setOnlineSelf } from "@/lib/whoOnline";

export function onlineName(displayName: string): string {
  if (displayName && displayName !== "Guest") return displayName;
  try {
    const city = localStorage.getItem("city.displayName")?.trim();
    if (city) return city;
  } catch {
    /* private mode */
  }
  const g = guestNumber();
  return g ? `Guest #${g}` : "Guest";
}

export default function OnlineHost() {
  const { pathname } = useLocation();
  const id = useVibeIdentity();
  const { charId } = useActiveCharacter();
  const where = pathname === "/" ? "" : worldByRoute(pathname)?.name ?? "";
  const name = onlineName(id.displayName);

  useEffect(() => {
    if (id.loading) return;
    setOnlineSelf({ name, c: charId, w: where });
  }, [id.loading, name, charId, where]);

  return null;
}
