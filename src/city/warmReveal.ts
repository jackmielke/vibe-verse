import * as THREE from "three";

/**
 * When the loading screen may lift off Vibe City (Jack, Dec 4 2026: "minimize
 * glitch at all costs... it's been sitting in the background for a couple of
 * seconds, everything preloaded, and then it's just hyper smooth").
 *
 * The cover-art screen used to go the moment the city drew its first frame.
 * That first frame is the worst one there is, and the few seconds after it
 * were the rest of the warm-up happening in plain sight: shaders compiling
 * the first time something came into view, textures uploading as the
 * flyover panned, characters and locals arriving and compiling their own
 * materials. So the city now keeps rendering underneath the screen, and the
 * screen goes when all of this is true:
 *
 *   1. Every material has been compiled (`glitchGuard.warm`, which waits for
 *      the GPU to finish linking), and on a desktop every texture in the
 *      scene is already on the GPU (a few per frame, so nothing freezes).
 *   2. Nothing is still downloading through three's default loading manager
 *      (every GLTFLoader and TextureLoader in the city uses it) for half a
 *      second, then one more warm for whatever those loads brought.
 *   3. If you are already in (a returning visitor), your own character has
 *      arrived.
 *   4. The last second of frames was steady: at least a dozen frames and none
 *      of them a hitch.
 *
 * And whatever happens, it goes after `cap` seconds: a slow device that never
 * gets steady would rather see the city than a loading bar forever.
 *
 * Phones skip the texture upload. Every texture on the GPU at once is
 * exactly the memory bill that gets an iPhone tab killed (see canvasDiet.ts);
 * a phone uploads what it sees, as before.
 */

export type WarmRevealStage = "first-frame" | "compiling" | "loading" | "pilot" | "steadying" | "ready";

export interface WarmReveal {
  /** Call after every rendered frame with the frame time in ms. */
  frame(now: number, ms: number): void;
  /** Whether the loading screen may lift. */
  readonly ready: boolean;
  /** For `__cityDebug.reveal()` and the check script. */
  state(): {
    stage: WarmRevealStage;
    since: number;
    pending: number;
    texturesLeft: number;
    capped: boolean;
    revealedAt: number | null;
    worstRecentMs: number;
  };
  dispose(): void;
}

export function createWarmReveal(opts: {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  /** glitchGuard.warm */
  warm: () => Promise<void>;
  /** Whether the pilot is needed and has arrived. */
  pilotReady: () => boolean;
  phone: boolean;
  /** Seconds after the first frame before the screen lifts regardless. */
  cap: number;
  /** Seconds the loading stage waits on downloads before moving on. */
  loadWait: number;
  onReady: (why: "warm" | "cap") => void;
}): WarmReveal {
  const { renderer, scene } = opts;

  // ---- downloads in flight ------------------------------------------------
  const mgr = THREE.DefaultLoadingManager;
  let pending = 0;
  let lastLoadEvent = performance.now();
  const origStart = mgr.itemStart.bind(mgr);
  const origEnd = mgr.itemEnd.bind(mgr);
  const origError = mgr.itemError.bind(mgr);
  mgr.itemStart = (url: string) => {
    pending++;
    lastLoadEvent = performance.now();
    origStart(url);
  };
  mgr.itemEnd = (url: string) => {
    pending = Math.max(0, pending - 1);
    lastLoadEvent = performance.now();
    origEnd(url);
  };
  mgr.itemError = (url: string) => {
    lastLoadEvent = performance.now();
    origError(url);
  };

  // ---- texture upload, a few per frame -------------------------------------
  let textures: THREE.Texture[] | null = null;
  const seen = new Set<THREE.Texture>();
  const collect = () => {
    const out: THREE.Texture[] = [];
    scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!m) return;
      const list = Array.isArray(m) ? m : [m];
      for (const mat of list) {
        for (const v of Object.values(mat as unknown as Record<string, unknown>)) {
          const t = v as THREE.Texture | null;
          if (t && t.isTexture && !seen.has(t) && !(t as THREE.VideoTexture & { isVideoTexture?: boolean }).isVideoTexture) {
            seen.add(t);
            out.push(t);
          }
        }
      }
    });
    return out;
  };
  const uploadSome = (budgetMs: number) => {
    if (!textures) return;
    const t0 = performance.now();
    while (textures.length && performance.now() - t0 < budgetMs) {
      const t = textures.pop()!;
      const img = t.image as { width?: number; complete?: boolean } | undefined;
      // An image that has not arrived yet would upload as nothing.
      if (!img || (img as HTMLImageElement).complete === false) continue;
      try {
        renderer.initTexture(t);
      } catch {
        /* a texture disposed in between, or an odd format: it uploads on sight instead */
      }
    }
  };

  // ---- the sequence -------------------------------------------------------
  let stage: WarmRevealStage = "first-frame";
  let firstAt = 0;
  let ready = false;
  let capped = false;
  let revealedAt: number | null = null;
  let warmingNow = false;
  let loadingSince = 0;
  let secondWarmDone = false;
  const recent: Array<[number, number]> = []; // [time, ms]
  const hitchMs = opts.phone ? 110 : 75;

  const runWarm = (then: () => void) => {
    warmingNow = true;
    opts.warm().then(
      () => {
        warmingNow = false;
        then();
      },
      () => {
        warmingNow = false;
        then();
      },
    );
  };

  const finish = (why: "warm" | "cap") => {
    if (ready) return;
    ready = true;
    stage = "ready";
    capped = why === "cap";
    revealedAt = performance.now();
    opts.onReady(why);
  };

  return {
    get ready() {
      return ready;
    },
    frame(now, ms) {
      if (ready) return;
      recent.push([now, ms]);
      while (recent.length && now - recent[0][0] > 1000) recent.shift();

      if (stage === "first-frame") {
        firstAt = now;
        stage = "compiling";
        runWarm(() => {
          if (ready) return;
          if (!opts.phone) textures = collect();
          stage = "loading";
          loadingSince = performance.now();
        });
      }
      if (now - firstAt > opts.cap * 1000) return finish("cap");

      // Textures go up between frames, a few milliseconds' worth each time.
      if (textures && textures.length) uploadSome(opts.phone ? 0 : 6);

      if (stage === "loading") {
        // A download that never reports back (or a world that streams
        // forever) must not hold everybody at the cap, so the wait for
        // downloads has its own, shorter limit.
        const idle = (pending === 0 && now - lastLoadEvent > 500) || now - loadingSince > opts.loadWait * 1000;
        if (!idle || (textures && textures.length)) return;
        if (!secondWarmDone) {
          // What the downloads brought (locals, cars, your character) has
          // materials nobody compiled yet.
          if (warmingNow) return;
          secondWarmDone = true;
          stage = "compiling";
          runWarm(() => {
            if (ready) return;
            if (!opts.phone) textures = (textures ?? []).concat(collect());
            stage = "loading";
          });
          return;
        }
        stage = "pilot";
      }
      if (stage === "pilot") {
        if (!opts.pilotReady()) return;
        stage = "steadying";
        recent.length = 0;
        return;
      }
      if (stage === "steadying") {
        if (recent.length < 12) return;
        if (recent.some(([, m]) => m > hitchMs)) return;
        finish("warm");
      }
    },
    state() {
      return {
        stage,
        since: firstAt ? (performance.now() - firstAt) / 1000 : 0,
        pending,
        texturesLeft: textures?.length ?? 0,
        capped,
        revealedAt,
        worstRecentMs: recent.reduce((a, [, m]) => Math.max(a, m), 0),
      };
    },
    dispose() {
      mgr.itemStart = origStart;
      mgr.itemEnd = origEnd;
      mgr.itemError = origError;
      textures = null;
    },
  };
}
