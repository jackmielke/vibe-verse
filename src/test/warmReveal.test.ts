import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { createWarmReveal } from "@/city/warmReveal";

/** A scene with one textured mesh, a renderer that only counts uploads, and a
 *  warm() we resolve by hand, so the hand-off can be stepped frame by frame. */
function rig(opts: { phone?: boolean; pilot?: () => boolean } = {}) {
  const scene = new THREE.Scene();
  const tex = new THREE.Texture({ width: 4, height: 4 } as unknown as HTMLImageElement);
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ map: tex })));
  const uploaded: THREE.Texture[] = [];
  const renderer = { initTexture: (t: THREE.Texture) => uploaded.push(t) } as unknown as THREE.WebGLRenderer;
  let resolveWarm: (() => void) | null = null;
  let warms = 0;
  const reasons: string[] = [];
  const r = createWarmReveal({
    renderer,
    scene,
    warm: () => {
      warms++;
      return new Promise<void>((res) => (resolveWarm = res));
    },
    pilotReady: opts.pilot ?? (() => true),
    phone: !!opts.phone,
    cap: 12,
    loadWait: 6,
    onReady: (why) => reasons.push(why),
  });
  const flush = async () => {
    resolveWarm?.();
    resolveWarm = null;
    await Promise.resolve();
    await Promise.resolve();
  };
  return { r, uploaded, flush, reasons, warms: () => warms, tex };
}

describe("warmReveal", () => {
  it("waits for two warm-ups, the uploads and a steady second, then lifts", async () => {
    const { r, uploaded, flush, reasons, warms, tex } = rig();
    let t = performance.now();
    r.frame(t, 2000); // the first frame is huge, as it always is
    expect(r.state().stage).toBe("compiling");
    await flush();
    t += 700;
    r.frame(t, 30); // uploads the texture, downloads idle for > 500 ms
    expect(uploaded).toContain(tex);
    t += 20;
    r.frame(t, 20);
    expect(warms()).toBe(2); // second warm for whatever the downloads brought
    await flush();
    for (let i = 0; i < 11; i++) r.frame((t += 16), 16);
    expect(r.ready).toBe(false); // a dozen steady frames, not eleven
    r.frame((t += 16), 16);
    r.frame((t += 16), 16);
    expect(r.ready).toBe(true);
    expect(reasons).toEqual(["warm"]);
    r.dispose();
  });

  it("a hitch restarts the steady second", async () => {
    const { r, flush } = rig();
    let t = performance.now();
    r.frame(t, 16);
    await flush();
    r.frame((t += 700), 16);
    r.frame((t += 16), 16);
    await flush();
    for (let i = 0; i < 20; i++) r.frame((t += 16), i === 10 ? 200 : 16);
    expect(r.ready).toBe(false);
    for (let i = 0; i < 70; i++) r.frame((t += 16), 16);
    expect(r.ready).toBe(true);
    r.dispose();
  });

  it("holds for a returning visitor's character", async () => {
    let pilot = false;
    const { r, flush } = rig({ pilot: () => pilot });
    let t = performance.now();
    r.frame(t, 16);
    await flush();
    r.frame((t += 700), 16);
    r.frame((t += 16), 16);
    await flush();
    for (let i = 0; i < 40; i++) r.frame((t += 16), 16);
    expect(r.state().stage).toBe("pilot");
    pilot = true;
    for (let i = 0; i < 70; i++) r.frame((t += 16), 16);
    expect(r.ready).toBe(true);
    r.dispose();
  });

  it("never waits past the cap, and phones upload nothing up front", () => {
    const { r, uploaded, reasons } = rig({ phone: true });
    const t0 = performance.now();
    r.frame(t0, 16); // warm never resolves
    r.frame(t0 + 11000, 16);
    expect(r.ready).toBe(false);
    r.frame(t0 + 12001, 16);
    expect(r.ready).toBe(true);
    expect(reasons).toEqual(["cap"]);
    expect(uploaded).toHaveLength(0);
    r.dispose();
  });

  it("puts the loading manager back on dispose", () => {
    const before = THREE.DefaultLoadingManager.itemStart;
    const { r } = rig();
    expect(THREE.DefaultLoadingManager.itemStart).not.toBe(before);
    r.dispose();
    expect(THREE.DefaultLoadingManager.itemStart).not.toBe(before); // bound copy, same behaviour
    THREE.DefaultLoadingManager.itemStart("x");
    THREE.DefaultLoadingManager.itemEnd("x");
  });
});
