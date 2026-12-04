import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { isVideoClip } from "@/worlds/motion";

/* -------------------------------------------------------------------------- */
/* Phones that refuse to play a video inline                                   */
/* -------------------------------------------------------------------------- */

/*
 * A card's clip is decoration, so it must never take over the screen. Some
 * phone browsers ignore `playsinline` (in-app browsers built on a web view
 * that never enabled inline playback, older iOS, some Android skins), and on
 * those every `play()` opens the system's full-screen player. Scrolling the
 * grid then throws one card after another into full screen, which is what
 * Jack hit on Dec 4.
 *
 * Two guards. Known in-app browsers keep the stills from the start. And if a
 * clip ever does go full screen anywhere, it is taken straight back out and
 * every clip on the page turns off for the rest of the visit.
 */
const BLOCK_KEY = "vibe.clips.blocked";
const IN_APP = /FBAN|FBAV|FB_IAB|Instagram|LinkedInApp|Snapchat|TikTok|musical_ly|Bytedance|Line\/|MicroMessenger|GSA\/|Pinterest/i;

let blocked = (() => {
  if (typeof navigator !== "undefined" && IN_APP.test(navigator.userAgent)) return true;
  try {
    return sessionStorage.getItem(BLOCK_KEY) === "1";
  } catch {
    return false;
  }
})();
const listeners = new Set<() => void>();

function blockClips() {
  if (blocked) return;
  blocked = true;
  try {
    sessionStorage.setItem(BLOCK_KEY, "1");
  } catch {
    /* private mode: this page load only */
  }
  listeners.forEach((l) => l());
}

/** False once this browser has shown it cannot keep a clip inline. */
export function useClipsAllowed(): boolean {
  return !useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => blocked,
    () => blocked,
  );
}

/**
 * A world's footage over its still: an MP4 loop for the filmed ones, the
 * older GIFs otherwise.
 *
 * The caller decides *when* to mount this (only after a hover, or once a phone
 * has scrolled the card into the middle of the screen), because mounting is
 * what downloads it. Once mounted a video plays only while `visible`, so a grid
 * that has been hovered across is not decoding twenty loops at once.
 */
export function MotionClip({
  src,
  visible,
  className = "",
  pixelated = false,
}: {
  src: string;
  visible: boolean;
  className?: string;
  pixelated?: boolean;
}) {
  const [ready, setReady] = useState(false);
  const ref = useRef<HTMLVideoElement>(null);
  const video = isVideoClip(src);
  const allowed = useClipsAllowed();

  /* React sets `muted` as a property and never writes the attribute, and iOS
     reads the attribute when it decides whether a video may play inline and
     without a tap. Write both, plus the old prefixed playsinline, before the
     first play(). */
  useLayoutEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.muted = true;
    v.defaultMuted = true;
    v.setAttribute("muted", "");
    v.setAttribute("playsinline", "");
    v.setAttribute("webkit-playsinline", "");
  }, [allowed]);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const bail = () => {
      const wv = v as HTMLVideoElement & { webkitExitFullscreen?: () => void };
      v.pause();
      try {
        wv.webkitExitFullscreen?.();
        if (document.fullscreenElement === v) void document.exitFullscreen?.();
      } catch {
        /* already out */
      }
      blockClips();
    };
    const onFs = () => {
      if (document.fullscreenElement === v) bail();
    };
    v.addEventListener("webkitbeginfullscreen", bail);
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      v.removeEventListener("webkitbeginfullscreen", bail);
      document.removeEventListener("fullscreenchange", onFs);
    };
  }, [allowed]);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (visible) {
      v.play().catch(() => {
        /* autoplay refused (low power mode); the still stays up */
      });
    } else {
      v.pause();
    }
  }, [visible, ready, allowed]);

  if (!allowed) return null;

  const style = {
    opacity: ready && visible ? 1 : 0,
    ...(pixelated && !video ? { imageRendering: "pixelated" as const } : {}),
  };
  const cls = `absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${className}`;

  if (video) {
    return (
      <video
        ref={ref}
        src={src}
        muted
        loop
        playsInline
        preload="auto"
        disablePictureInPicture
        aria-hidden
        onLoadedData={() => setReady(true)}
        className={cls}
        style={style}
      />
    );
  }
  return <img src={src} alt="" onLoad={() => setReady(true)} className={cls} style={style} />;
}

/**
 * On a phone there is no hover, so "show me the clip" means "this card is in
 * the middle of the screen". Returns false everywhere with a mouse, so desktop
 * keeps the hover rule and downloads nothing on scroll.
 */
export function useCentred(ref: RefObject<HTMLElement>): boolean {
  const [centred, setCentred] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    if (!window.matchMedia?.("(hover: none) and (pointer: coarse)").matches) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    // Saver mode on a metered connection: keep the stills.
    const conn = (navigator as unknown as { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData) return;
    const io = new IntersectionObserver(
      ([e]) => setCentred(e.isIntersecting),
      /* A band through the middle third of the screen: one or two cards at a
         time, never the whole column. */
      { rootMargin: "-35% 0px -35% 0px", threshold: 0 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return centred;
}
