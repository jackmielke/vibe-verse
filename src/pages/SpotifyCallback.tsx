import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { exchangeCodeForToken, POPUP_FLAG, SPOTIFY_POPUP_MESSAGE } from "@/lib/spotify";

/** True when this page is the small sign-in window a world opened. */
function inPopup(): boolean {
  try {
    return !!window.opener && window.opener.location.origin === window.location.origin && !!localStorage.getItem(POPUP_FLAG);
  } catch {
    return false;
  }
}

function tellOpener(ok: boolean) {
  try {
    window.opener.postMessage({ type: SPOTIFY_POPUP_MESSAGE, ok }, window.location.origin);
  } catch {
    /* opener gone; it also watches localStorage and the window closing */
  }
  window.close();
}

export default function SpotifyCallback() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const code = params.get("code");
    const err = params.get("error");
    const popup = inPopup();
    if (err) {
      if (popup) return tellOpener(false);
      setError(err);
      return;
    }
    if (!code) {
      setError("No authorization code returned from Spotify.");
      return;
    }
    (async () => {
      try {
        await exchangeCodeForToken(code);
        if (popup) return tellOpener(true);
        const back = localStorage.getItem("spotify.return_to") || "/space";
        localStorage.removeItem("spotify.return_to");
        navigate(back, { replace: true });
      } catch (e) {
        if (popup) {
          try {
            window.opener.postMessage({ type: SPOTIFY_POPUP_MESSAGE, ok: false }, window.location.origin);
          } catch {
            /* ignore */
          }
        }
        setError((e as Error).message);
      }
    })();
  }, [params, navigate]);

  return (
    <div className="min-h-[100dvh] flex items-center justify-center bg-black text-foreground p-6">
      <div className="glass-panel rounded-2xl border border-primary/30 px-6 py-5 max-w-md text-center">
        {error ? (
          <>
            <p className="text-[10px] font-heading font-semibold tracking-widest uppercase text-destructive mb-2">
              Spotify · Error
            </p>
            <p className="text-sm text-foreground">{error}</p>
          </>
        ) : (
          <>
            <p className="text-[10px] font-heading font-semibold tracking-widest uppercase text-primary mb-2">
              Spotify · Connecting
            </p>
            <p className="text-sm text-foreground">
              Talking to Spotify… you'll be back in a sec.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
