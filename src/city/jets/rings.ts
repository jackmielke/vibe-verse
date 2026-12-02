/**
 * Sky Rings: a time trial for any aircraft from the carrier.
 *
 * Twelve big rings hang over the bay in a loop round the VVS Daybreak, at
 * different heights. Fly through the gold start ring (the one just north of
 * the bow, which is where a take-off points you) and the clock starts; the
 * next ring glows gold, the one after it a softer white. Thread all eleven
 * and come back through the start ring to stop the clock. The best time is
 * kept on this device.
 *
 * Passing is a swept test (the segment flown this frame against each ring's
 * disc), so a fast jet at a low frame rate cannot skip one. Miss rings for
 * 60 s, or get out of the aircraft, and the run is called off.
 */
import * as THREE from "three";

export const RING_R = 15;
export const RING_COUNT = 12;
const GIVE_UP_S = 60;
const KEY = "city.jets.rings.best";

/** The course: centre and the direction you fly through each ring. */
export function ringCourse(): Array<{ pos: THREE.Vector3; dir: THREE.Vector3 }> {
  const out: Array<{ pos: THREE.Vector3; dir: THREE.Vector3 }> = [];
  const H = [40, 52, 68, 88, 72, 48, 32, 46, 66, 86, 62, 44];
  const at = (th: number) => new THREE.Vector3(200 - 330 * Math.sin(th), 0, 705 - 240 * Math.cos(th));
  for (let i = 0; i < RING_COUNT; i++) {
    // A little wobble so it is not a perfect oval.
    const th = (i / RING_COUNT) * Math.PI * 2 + (i % 2 ? 0.05 : -0.05);
    const p = at(th);
    p.y = H[i];
    const ahead = at(th + 0.02);
    const behind = at(th - 0.02);
    const dir = ahead.sub(behind);
    dir.y = (H[(i + 1) % RING_COUNT] - H[(i + RING_COUNT - 1) % RING_COUNT]) * 0.004;
    out.push({ pos: p, dir: dir.normalize() });
  }
  return out;
}

/**
 * Did the segment a -> b pass through the ring (centre `c`, facing `n`,
 * radius `r`)? Either direction counts; a wrong-way pass is still a pass,
 * because nobody enjoys being told they flew through a hoop backwards.
 */
export function throughRing(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, n: THREE.Vector3, r: number): boolean {
  const da = (a.x - c.x) * n.x + (a.y - c.y) * n.y + (a.z - c.z) * n.z;
  const db = (b.x - c.x) * n.x + (b.y - c.y) * n.y + (b.z - c.z) * n.z;
  if ((da > 0 && db > 0) || (da < 0 && db < 0) || da === db) return false;
  const u = da / (da - db);
  const x = a.x + (b.x - a.x) * u - c.x;
  const y = a.y + (b.y - a.y) * u - c.y;
  const z = a.z + (b.z - a.z) * u - c.z;
  return x * x + y * y + z * z <= r * r;
}

export type RingEvent =
  | { type: "rings"; phase: "start" }
  | { type: "rings"; phase: "ring"; n: number; total: number; time: number }
  | { type: "rings"; phase: "done"; time: number; best: number; record: boolean }
  | { type: "rings"; phase: "off" };

export interface RingUi {
  /** Rings passed so far (the start ring counts as 0). */
  passed: number;
  total: number;
  time: number;
  best: number | null;
}

export function createRings(parent: THREE.Object3D) {
  const course = ringCourse();
  const group = new THREE.Group();
  group.name = "jets/rings";
  parent.add(group);
  const geo = new THREE.TorusGeometry(RING_R, 1.0, 8, 48);
  const gold = new THREE.MeshBasicMaterial({ color: 0xffc83a, toneMapped: false });
  const soon = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, toneMapped: false });
  const idle = new THREE.MeshBasicMaterial({ color: 0x9fe3ff, transparent: true, opacity: 0.35, depthWrite: false });
  const done = new THREE.MeshBasicMaterial({ color: 0x5cff8a, transparent: true, opacity: 0.25, depthWrite: false });
  const rings = course.map((c) => {
    const m = new THREE.Mesh(geo, idle);
    m.position.copy(c.pos);
    m.lookAt(c.pos.clone().add(c.dir));
    m.userData.alwaysDraw = true;
    group.add(m);
    return m;
  });

  // A sign over the start ring.
  const cv = document.createElement("canvas");
  cv.width = 512;
  cv.height = 128;
  const g2 = cv.getContext("2d");
  if (g2) {
    g2.fillStyle = "rgba(10,20,45,0.85)";
    g2.fillRect(0, 0, 512, 128);
    g2.strokeStyle = "#ffc83a";
    g2.lineWidth = 6;
    g2.strokeRect(3, 3, 506, 122);
    g2.fillStyle = "#ffc83a";
    g2.font = "bold 54px system-ui, sans-serif";
    g2.textAlign = "center";
    g2.fillText("SKY RINGS", 256, 62);
    g2.fillStyle = "#ffffff";
    g2.font = "26px system-ui, sans-serif";
    g2.fillText("fly through to start the clock", 256, 104);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const signMat = new THREE.SpriteMaterial({ map: tex, toneMapped: false });
  const sign = new THREE.Sprite(signMat);
  sign.scale.set(28, 7, 1);
  sign.position.copy(course[0].pos).add(new THREE.Vector3(0, RING_R + 6, 0));
  group.add(sign);

  let best: number | null = null;
  try {
    const v = Number(localStorage.getItem(KEY));
    if (v > 0) best = v;
  } catch {
    /* storage blocked */
  }
  // -1: not running. Otherwise the index of the ring to fly through next;
  // RING_COUNT means "back through the start ring to finish".
  let next = -1;
  let time = 0;
  let sinceRing = 0;
  const events: RingEvent[] = [];

  const paint = () => {
    rings.forEach((m, i) => {
      if (next < 0) m.material = i === 0 ? gold : idle;
      else {
        const want = next % RING_COUNT;
        m.material = i === want ? gold : i === (want + 1) % RING_COUNT && next < RING_COUNT ? soon : i < next && i > 0 ? done : idle;
      }
    });
    sign.visible = next < 0;
  };
  paint();

  const stop = () => {
    if (next >= 0) events.push({ type: "rings", phase: "off" });
    next = -1;
    paint();
  };

  return {
    group,
    /**
     * Advance with the flown aircraft's move this frame (`from` -> `to`), or
     * nulls when nobody is flying.
     */
    update(dt: number, from: THREE.Vector3 | null, to: THREE.Vector3 | null) {
      const t = performance.now() / 1000;
      (sign.material as THREE.SpriteMaterial).opacity = 0.85 + Math.sin(t * 3) * 0.15;
      if (!from || !to) {
        if (next >= 0) stop();
        return;
      }
      if (next >= 0) {
        time += dt;
        sinceRing += dt;
        if (sinceRing > GIVE_UP_S) return stop();
      }
      const want = next < 0 ? 0 : next % RING_COUNT;
      const c = course[want];
      if (!throughRing(from, to, c.pos, c.dir, RING_R)) return;
      if (next < 0) {
        next = 1;
        time = 0;
        sinceRing = 0;
        events.push({ type: "rings", phase: "start" });
      } else if (next < RING_COUNT) {
        events.push({ type: "rings", phase: "ring", n: next, total: RING_COUNT, time });
        next++;
        sinceRing = 0;
      } else {
        const record = best === null || time < best;
        if (record) {
          best = Math.round(time * 10) / 10;
          try {
            localStorage.setItem(KEY, String(best));
          } catch {
            /* storage blocked */
          }
        }
        events.push({ type: "rings", phase: "done", time, best: best!, record });
        next = -1;
      }
      paint();
    },
    events(): RingEvent[] {
      return events.splice(0);
    },
    ui(): RingUi | null {
      return next < 0 ? null : { passed: next - 1, total: RING_COUNT, time, best };
    },
    best: () => best,
    /** Where ring `i` is, for tests and photographs. */
    course: () => course.map((c) => ({ pos: c.pos.toArray(), dir: c.dir.toArray() })),
    dispose() {
      parent.remove(group);
      geo.dispose();
      [gold, soon, idle, done, signMat].forEach((m) => m.dispose());
      tex.dispose();
    },
  };
}
