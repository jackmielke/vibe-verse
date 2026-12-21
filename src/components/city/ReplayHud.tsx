/**
 * The Replay pill: while Replay is on, the last half minute of play is kept
 * (src/city/replayClip.ts) and "Save clip" (or the \ key) turns it into a
 * video you can watch, download or share. Nothing is uploaded anywhere.
 */
import { useEffect, useRef, useState } from "react";
import { ReplayBuffer, replaySupported, type SavedClip } from "@/city/replayClip";

const KEY = "city.replay";

export function loadReplayOn(): boolean {
  try { return localStorage.getItem(KEY) === "1"; } catch { return false; }
}
export function saveReplayOn(on: boolean): void {
  try { localStorage.setItem(KEY, on ? "1" : "0"); } catch { /* private mode */ }
}

export function ReplayHud({ canvas, on, onOff, isTouch }: {
  canvas: () => HTMLCanvasElement | null;
  on: boolean;
  onOff: () => void;
  isTouch: boolean;
}) {
  const buf = useRef<ReplayBuffer | null>(null);
  const [secs, setSecs] = useState(0);
  const [saving, setSaving] = useState(false);
  const [clip, setClip] = useState<SavedClip | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!on) return;
    const el = canvas();
    if (!replaySupported(el)) { setFailed(true); return; }
    const b = new ReplayBuffer(el!);
    if (!b.arm()) { setFailed(true); return; }
    setFailed(false);
    buf.current = b;
    const t = setInterval(() => setSecs(Math.floor(b.available())), 1000);
    return () => {
      clearInterval(t);
      b.disarm();
      buf.current = null;
      setSecs(0);
    };
  }, [on, canvas]);

  const save = async () => {
    const b = buf.current;
    if (!b || saving) return;
    setSaving(true);
    try {
      const c = await b.save();
      if (c) setClip((old) => { if (old) URL.revokeObjectURL(old.url); return c; });
    } finally {
      setSaving(false);
    }
  };
  const saveRef = useRef(save);
  saveRef.current = save;

  useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Backslash" || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      void saveRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [on]);

  useEffect(() => () => { if (clip) URL.revokeObjectURL(clip.url); }, [clip]);

  const share = async () => {
    if (!clip) return;
    const file = new File([clip.blob], clip.name, { type: clip.type });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.share && nav.canShare?.({ files: [file] })) {
      try { await nav.share({ files: [file], title: "Vibe City clip" }); return; } catch { /* cancelled */ }
    }
    const a = document.createElement("a");
    a.href = clip.url;
    a.download = clip.name;
    a.click();
  };

  if (!on && !clip) return null;

  return (
    <>
      {on && (
        <div
          data-testid="replay-pill"
          className="glass-panel fixed z-[45] flex items-center gap-1 rounded-full px-1.5 py-1 text-xs"
          style={{ left: 12, bottom: isTouch ? 200 : 16 }}
        >
          {failed ? (
            <span className="px-2 text-muted-foreground">Replay is not supported on this browser</span>
          ) : (
            <button
              onClick={(e) => { void save(); e.currentTarget.blur(); }}
              disabled={saving || secs < 2}
              className="flex items-center gap-1.5 rounded-full px-2.5 py-1 hover:bg-muted/50 disabled:opacity-50"
              title="Save the last half minute as a video (\ key)"
              data-testid="replay-save"
            >
              <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-red-500" />
              {saving ? "Saving..." : `Save clip${secs ? ` (${secs}s)` : ""}`}
              {!isTouch && <kbd className="ml-1 rounded bg-muted/40 px-1 text-[10px] text-muted-foreground">\</kbd>}
            </button>
          )}
          <button
            onClick={(e) => { onOff(); e.currentTarget.blur(); }}
            className="rounded-full px-2 py-1 text-muted-foreground hover:bg-muted/50"
            title="Turn Replay off"
            aria-label="Turn Replay off"
          >
            ✕
          </button>
        </div>
      )}
      {clip && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4" onClick={() => setClip(null)}>
          <div
            className="glass-panel flex w-full max-w-xl flex-col gap-3 rounded-2xl p-4"
            onClick={(e) => e.stopPropagation()}
            data-testid="replay-card"
          >
            <div className="text-sm font-semibold">🎬 Your clip ({clip.seconds}s)</div>
            <video src={clip.url} controls autoPlay playsInline className="w-full rounded-xl bg-black" />
            <div className="flex justify-end gap-2">
              <button onClick={() => setClip(null)} className="rounded-full px-4 py-2 text-xs hover:bg-muted/50">Close</button>
              <button onClick={() => void share()} className="rounded-full bg-primary px-4 py-2 text-xs text-primary-foreground" data-testid="replay-download">
                {typeof navigator !== "undefined" && "share" in navigator && isTouch ? "Share" : "Download"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
