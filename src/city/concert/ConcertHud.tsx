/**
 * What the Vibe Bowl puts on screen while you are at the show: a small
 * "now playing" card (with the way to put your own Spotify on), and, up on
 * the stage, the solo button.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { NowPlaying } from "./index";
import { parseSpotify, saveSpotify, savedSpotify, type SpotifyPick } from "./spotify";
import { shelves } from "./picks";
import { isConnected, loginWithSpotifyPopup, logout, spotifyGet } from "@/lib/spotify";
import { useVibeIdentity } from "@/hooks/use-vibe-identity";
import { buildStatus } from "@/build-mode/api";

interface MyPlaylist {
  id: string;
  name: string;
  images?: { url: string }[] | null;
  owner?: { display_name?: string | null };
}

/**
 * Who sees "Sign in with Spotify". The app is in Spotify's development mode,
 * which lets only a handful of named accounts sign in, so offering it to every
 * visitor would walk nearly all of them through a consent screen to an error.
 * Builders see it, anybody already connected keeps it, `?spotify` forces it.
 */
function useCanSignIn(): boolean {
  const { user } = useVibeIdentity();
  const [builder, setBuilder] = useState(false);
  useEffect(() => {
    if (!user) return setBuilder(false);
    let cancelled = false;
    buildStatus()
      .then((s) => !cancelled && setBuilder(!!(s.builder ?? s.admin)))
      .catch(() => !cancelled && setBuilder(false));
    return () => {
      cancelled = true;
    };
  }, [user]);
  const forced = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("spotify");
  return builder || forced || isConnected();
}

/** Your own playlists, once you are signed in to Spotify. */
function MyPlaylists(props: { onPick: (p: SpotifyPick) => void }) {
  const canSignIn = useCanSignIn();
  const [connected, setConnected] = useState(isConnected);
  const [lists, setLists] = useState<MyPlaylist[] | null>(null);
  const [state, setState] = useState<"idle" | "signing" | "loading" | "denied" | "error">("idle");

  useEffect(() => {
    if (!connected) return;
    let cancelled = false;
    setState("loading");
    spotifyGet<{ items: MyPlaylist[] }>("/me/playlists?limit=50").then((r) => {
      if (cancelled) return;
      if (r.ok === true) {
        setLists(r.data.items.filter((p) => p && p.id));
        setState("idle");
        return;
      }
      const status = "status" in r ? r.status : 0;
      if (status === 403) setState("denied");
      else if (status === 401) {
        setConnected(false);
        setState("idle");
      } else setState("error");
    });
    return () => {
      cancelled = true;
    };
  }, [connected]);

  if (!canSignIn) return null;

  if (!connected) {
    return (
      <button
        onClick={(e) => {
          e.currentTarget.blur();
          setState("signing");
          loginWithSpotifyPopup().then((ok) => {
            setState("idle");
            if (ok) setConnected(true);
          });
        }}
        disabled={state === "signing"}
        className="w-full rounded-xl bg-[#1DB954] px-3 py-2 text-xs font-semibold text-black hover:brightness-110 disabled:opacity-60"
      >
        {state === "signing" ? "Waiting for Spotify..." : "Sign in with Spotify for your playlists"}
      </button>
    );
  }

  const disconnect = (
    <button
      onClick={() => {
        logout();
        setConnected(false);
        setLists(null);
        setState("idle");
      }}
      className="text-[10px] text-white/50 underline hover:text-white/80"
    >
      Disconnect
    </button>
  );

  if (state === "loading") return <div className="text-[11px] text-white/60">Fetching your playlists...</div>;
  if (state === "denied")
    return (
      <div className="text-[11px] text-amber-100/90 space-y-1">
        <div>Spotify only lets a few named accounts sign in to the Vibe Verse for now, and this one is not on the list yet. A station or a pasted link still works.</div>
        {disconnect}
      </div>
    );
  if (state === "error")
    return (
      <div className="text-[11px] text-rose-200 space-y-1">
        <div>Spotify did not answer. Try again in a moment.</div>
        {disconnect}
      </div>
    );
  if (!lists) return null;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <div className="text-[10px] uppercase tracking-[0.16em] text-emerald-200/80">Your playlists</div>
        {disconnect}
      </div>
      {lists.length === 0 ? (
        <div className="text-[11px] text-white/60">No playlists on this account yet.</div>
      ) : (
        <div className="max-h-48 overflow-y-auto space-y-1 pr-1" onWheel={(e) => e.stopPropagation()}>
          {lists.map((p) => {
            const pick = parseSpotify(`spotify:playlist:${p.id}`);
            if (!pick) return null;
            const img = p.images?.[p.images.length - 1]?.url ?? p.images?.[0]?.url;
            return (
              <button
                key={p.id}
                onClick={(e) => {
                  e.currentTarget.blur();
                  props.onPick(pick);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left hover:bg-white/10"
              >
                {img ? (
                  <img src={img} alt="" className="h-8 w-8 shrink-0 rounded object-cover" loading="lazy" />
                ) : (
                  <div className="h-8 w-8 shrink-0 rounded bg-white/10 grid place-items-center text-sm">🎵</div>
                )}
                <span className="min-w-0 truncate text-xs">{p.name}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

const SECTION: Record<string, string> = {
  intro: "Intro",
  verse: "Verse",
  chorus: "Chorus",
  bridge: "Bridge",
  solo: "Guitar solo",
  outro: "Outro",
};

export function ConcertHud(props: {
  now: NowPlaying;
  onStage: boolean;
  isTouch: boolean;
  onSolo: () => void;
  onExternal: (on: boolean) => void;
}) {
  const { now, onStage, isTouch, onSolo, onExternal } = props;
  const [sheet, setSheet] = useState(false);
  const [link, setLink] = useState(savedSpotify);
  const [pick, setPick] = useState<SpotifyPick | null>(null);
  const [error, setError] = useState("");

  const external = useRef(onExternal);
  external.current = onExternal;
  useEffect(() => {
    external.current(!!pick);
  }, [pick]);
  // Walking away from the show stops your music with it.
  useEffect(() => () => external.current(false), []);

  const [pasting, setPasting] = useState(() => !!savedSpotify());
  const canReadClipboard = typeof navigator !== "undefined" && !!navigator.clipboard?.readText;

  const choose = (p: SpotifyPick) => {
    setError("");
    setPick(p);
    setSheet(false);
  };

  const play = (text = link) => {
    const p = parseSpotify(text);
    if (!p) {
      setError("That does not look like a Spotify link. Try Share, then Copy link, on a playlist, album or song.");
      return;
    }
    saveSpotify(text.trim());
    choose(p);
  };

  const pasteFromClipboard = async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      setLink(text);
      if (parseSpotify(text)) play(text);
      else setError("Your clipboard does not have a Spotify link in it yet.");
    } catch {
      setError("The browser would not share the clipboard. Paste into the box instead.");
    }
  };

  const card = (
    <div
      data-concert-now
      className="fixed left-1/2 -translate-x-1/2 top-[4.25rem] md:top-[7.25rem] z-30 pointer-events-auto w-[min(92vw,360px)] rounded-2xl border border-fuchsia-300/40 bg-[rgba(10,6,24,0.72)] backdrop-blur-md text-white shadow-[0_0_28px_rgba(155,92,255,0.45)]"
    >
      <div className="flex items-center gap-3 px-3.5 py-2.5">
        <div className="text-2xl leading-none">{pick ? "🎧" : now.inBreak ? "👏" : "🎤"}</div>
        <div className="min-w-0 flex-1">
          <div className="text-[10px] uppercase tracking-[0.18em] text-fuchsia-200/80">{now.venue} · Live</div>
          {pick ? (
            <div className="text-sm font-semibold truncate">Your Spotify is on</div>
          ) : now.inBreak ? (
            <div className="text-sm font-semibold truncate">
              Next up: {now.next} <span className="text-white/60 font-normal">in {Math.max(1, Math.round(now.nextIn))}s</span>
            </div>
          ) : (
            <div className="text-sm font-semibold truncate">
              {now.title} <span className="text-white/60 font-normal">· {now.band}</span>
            </div>
          )}
          {!pick && !now.inBreak && (
            <div className="text-[11px] text-cyan-200/80">{now.soloing ? "Your solo!" : SECTION[now.section] ?? ""}</div>
          )}
        </div>
        {pick ? (
          <button
            onClick={(e) => {
              setPick(null);
              e.currentTarget.blur();
            }}
            className="shrink-0 rounded-full border border-white/30 px-3 py-1.5 text-xs hover:bg-white/10"
          >
            Back to the band
          </button>
        ) : (
          <button
            onClick={(e) => {
              setSheet((s) => !s);
              e.currentTarget.blur();
            }}
            className="shrink-0 rounded-full border border-emerald-300/60 bg-emerald-500/15 px-3 py-1.5 text-xs text-emerald-100 hover:bg-emerald-500/25"
          >
            Play your Spotify
          </button>
        )}
      </div>
      {sheet && !pick && (
        <div className="border-t border-white/10 px-3.5 py-3 space-y-3">
          {shelves().map((shelf) => (
            <div key={shelf.title} className="space-y-1.5">
              <div className="text-[10px] uppercase tracking-[0.16em] text-fuchsia-200/80">{shelf.title}</div>
              <div className="flex flex-wrap gap-1.5">
                {shelf.items.map((it) => (
                  <button
                    key={it.link}
                    data-concert-shelf
                    onClick={(e) => {
                      e.currentTarget.blur();
                      choose(it.pick);
                    }}
                    className="rounded-full border border-white/20 bg-white/5 px-2.5 py-1 text-xs hover:bg-white/15 hover:border-emerald-300/60"
                  >
                    {it.emoji} {it.title}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <MyPlaylists onPick={choose} />
          {!pasting ? (
            <button onClick={() => setPasting(true)} className="text-[11px] text-white/60 underline hover:text-white/90">
              Or paste any Spotify link
            </button>
          ) : (
            <div className="space-y-1.5">
              <div className="flex gap-2">
                <input
                  autoFocus
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === "Enter") play();
                  }}
                  onKeyUp={(e) => e.stopPropagation()}
                  placeholder="https://open.spotify.com/playlist/..."
                  className="min-w-0 flex-1 rounded-lg bg-black/40 border border-white/20 px-2.5 py-1.5 text-xs outline-none focus:border-emerald-300/70"
                />
                {canReadClipboard && (
                  <button onClick={pasteFromClipboard} title="Paste from clipboard" className="rounded-lg border border-white/20 px-2 py-1.5 text-xs hover:bg-white/10">
                    📋
                  </button>
                )}
                <button onClick={() => play()} className="rounded-lg bg-emerald-500/80 px-3 py-1.5 text-xs font-semibold hover:bg-emerald-500">
                  Play
                </button>
              </div>
              {error && <div className="text-[11px] text-rose-200">{error}</div>}
            </div>
          )}
          <div className="text-[10px] text-white/50">
            The band steps aside and the lights keep dancing. Signed in to Spotify in this browser, you hear whole songs; otherwise Spotify plays 30 second previews.
          </div>
        </div>
      )}
      {pick && (
        <div className="px-2 pb-2">
          <iframe
            title="Spotify"
            src={pick.embed}
            width="100%"
            height={pick.kind === "track" || pick.kind === "episode" ? 80 : 152}
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            loading="lazy"
            className="rounded-xl border-0"
          />
        </div>
      )}
    </div>
  );

  return (
    <>
      {createPortal(card, document.body)}
      {onStage && (
        <button
          data-concert-solo
          onClick={(e) => {
            onSolo();
            e.currentTarget.blur();
          }}
          disabled={now.inBreak || now.soloing || !!pick}
          className="glass-panel rounded-full px-5 py-2.5 text-sm text-white border-2 border-fuchsia-300/80 backdrop-blur-md shadow-[0_0_24px_rgba(255,63,209,0.55)] hover:bg-white/10 disabled:opacity-50"
          style={{ background: "rgba(10,6,24,0.55)" }}
        >
          {now.soloing ? "🔥 Shredding..." : now.inBreak ? "🎸 Wait for the next song" : `🎸 Take a solo${isTouch ? "" : " (E)"}`}
        </button>
      )}
    </>
  );
}
