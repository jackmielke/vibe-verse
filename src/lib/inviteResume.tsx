/**
 * An event invite survives a sign-in that leaves the page.
 *
 * /party remembers the invite before the guest signs in. Typing the emailed
 * code keeps them on /party, but tapping the magic link opens the front page
 * instead; this sends a freshly signed-in guest back to finish joining.
 * Mounted once in App. Does nothing unless an invite is waiting.
 */
import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useVibeIdentity } from "@/hooks/use-vibe-identity";

export const PENDING_INVITE = "vv.invite.pending";
/** Long enough to find the email, short enough not to ambush tomorrow's visit. */
const KEEP_MS = 2 * 3600_000;

export function clearPendingInvite() {
  try {
    localStorage.removeItem(PENDING_INVITE);
  } catch {
    /* private mode */
  }
}

function pending(): string | null {
  try {
    const p = JSON.parse(localStorage.getItem(PENDING_INVITE) ?? "null") as { token?: string; at?: number } | null;
    if (!p?.token || !p.at || Date.now() - p.at > KEEP_MS) return null;
    return p.token;
  } catch {
    return null;
  }
}

export default function InviteResume() {
  const { user } = useVibeIdentity();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (!user || pathname === "/party" || pathname === "/auth/callback") return;
    const token = pending();
    if (token) navigate(`/party?i=${encodeURIComponent(token)}`, { replace: true });
  }, [user, pathname, navigate]);
  return null;
}
