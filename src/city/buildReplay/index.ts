/**
 * The Build Replay: watch Vibe City get built, in the order it really was.
 * See layout.ts for the why and the numbers; this file does the drawing.
 *
 * - Nothing is rebuilt and no material is touched (a changed shader key would
 *   recompile the city's ~260 programs). A place "pops" by its own object's
 *   scale, or drops in from the sky by its position when its pivot is far
 *   from what it draws (a merged mesh built at the origin). The downtown
 *   towers are vertex runs in merged meshes, so they rise through the
 *   collapse system (`replayBegin` / `replayPose`), the same code that
 *   raises a fallen building.
 * - Hidden means scaled to almost nothing, never `visible = false`, because
 *   half these worlds toggle their own visibility by distance and a restore
 *   would fight them. Every scale and position is put back exactly at the end.
 * - Sparkles are one Points pool and the shockwaves one small ring pool, both
 *   additive. No real lights.
 * - The camera is a pure function of the replay clock (`cameraShot`), so
 *   `seek(t)` is the same as waiting, which is the only way to see it under
 *   SwiftShader.
 */
import * as THREE from "three";
import type { Collapse } from "@/city/collapse";
import {
  CHAPTERS,
  CITY_CENTER,
  CITY_RADIUS,
  DROP_FOR,
  INTRO,
  KIOSK,
  KIOSK_REACH,
  MAX_PIECES,
  POP_FOR,
  type Slot,
  dropHeight,
  dropLift,
  fmtDate,
  orbitEye,
  pieceStart,
  popScale,
  riseSink,
  slotAt,
  timeline,
} from "./layout";

export interface ReplayUi {
  /** Standing at the kiosk, nothing playing. */
  near: boolean;
  playing: boolean;
  /** The chapter being built, if any. */
  name: string | null;
  date: string | null;
  /** 1-based chapter number and how many there are. */
  index: number;
  count: number;
  /** 0..1 through the whole replay. */
  progress: number;
  /** Over: the last line. */
  finale: boolean;
}

export interface ReplayShot {
  eye: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
  label: string;
  fade: number;
}

interface Piece {
  obj: THREE.Object3D;
  mode: "pop" | "drop";
  start: number;
  pos: THREE.Vector3;
  scale: THREE.Vector3;
  /** Local-space offset for one metre of world "up", for drops. */
  up: THREE.Vector3;
  lift: number;
  /** Where the sparkles go, world space. */
  top: THREE.Vector3;
  size: number;
  /** World bounds at rest, and the world pivot a pop scales about. */
  rest: THREE.Box3;
  pivot: THREE.Vector3;
  burst: boolean;
  done: boolean;
}

interface Tower {
  id: number;
  height: number;
  start: number;
  top: THREE.Vector3;
  burst: boolean;
  done: boolean;
}

interface Built {
  slot: Slot;
  pieces: Piece[];
  towers: Tower[];
  center: THREE.Vector3;
  radius: number;
  ring: boolean;
}

export interface BuildReplay {
  group: THREE.Group;
  /** Start from the top. False if it is already playing. */
  play(): boolean;
  /** Put everything back and give the camera back. */
  stop(): void;
  playing(): boolean;
  /** Jump the replay clock (seconds). */
  seek(t: number): void;
  /**
   * Filming: from now on the replay only moves when this is called, by
   * exactly `dt` on the next frame, sparkles and all (`null` hands it back
   * to the real clock). How a script films it under SwiftShader.
   */
  film(dt: number | null): void;
  update(dt: number, player: THREE.Vector3): void;
  cameraShot(aspect: number): ReplayShot | null;
  /** E at the kiosk. */
  canAct(player: THREE.Vector3): boolean;
  ui(): ReplayUi;
  /** Where to stand to watch, and which way to face the kiosk. */
  spawn: THREE.Vector3;
  spawnYaw: number;
  entrance: THREE.Vector3;
  debug(): { t: number; total: number; chapters: Array<{ key: string; pieces: number; towers: number; start: number; center: number[]; radius: number }> };
  dispose(): void;
}

const SPARKS = 900;
const RINGS = 6;

export function createBuildReplay(opts: {
  /** Each chapter key's objects (layout.ts CHAPTERS). */
  chapters: Record<string, THREE.Object3D[]>;
  /** Raises the downtown towers. */
  collapse: Collapse;
  /** Hidden for the whole replay and put back at the end (the clouds). */
  hide?: THREE.Object3D[];
  sound?: (kind: "pop" | "chapter" | "start" | "end", strength: number) => void;
}): BuildReplay {
  const group = new THREE.Group();
  group.name = "build-replay";

  // ---- The kiosk: a blueprint plinth with a little wireframe city turning on it.
  const kiosk = new THREE.Group();
  kiosk.position.set(KIOSK[0], KIOSK[1], KIOSK[2]);
  group.add(kiosk);
  const plinthMat = new THREE.MeshStandardMaterial({ color: "#1b2a4a", roughness: 0.55, metalness: 0.2 });
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.8, 1.0, 28), plinthMat);
  plinth.position.y = 0.5;
  kiosk.add(plinth);
  const topMat = new THREE.MeshBasicMaterial({ map: gridTexture(), transparent: true, opacity: 0.95 });
  const top = new THREE.Mesh(new THREE.CircleGeometry(1.42, 28), topMat);
  top.rotation.x = -Math.PI / 2;
  top.position.y = 1.012;
  kiosk.add(top);
  const holoMat = new THREE.LineBasicMaterial({ color: "#7ee8ff", transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  const holo = new THREE.Group();
  holo.position.y = 1.05;
  kiosk.add(holo);
  const holoBoxes: THREE.LineSegments[] = [];
  {
    const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
    edges.translate(0, 0.5, 0);
    const spots: Array<[number, number, number, number]> = [
      [0, 0, 0.32, 1.5], [-0.42, 0.1, 0.24, 0.8], [0.4, -0.25, 0.26, 1.1], [0.12, 0.5, 0.2, 0.6],
      [-0.3, -0.5, 0.22, 0.95], [0.55, 0.35, 0.18, 0.5], [-0.65, -0.1, 0.16, 0.45], [0.05, -0.68, 0.2, 0.7],
    ];
    for (const [x, z, w, h] of spots) {
      const l = new THREE.LineSegments(edges, holoMat);
      l.position.set(x, 0, z);
      l.scale.set(w, h, w);
      l.userData.h = h;
      holo.add(l);
      holoBoxes.push(l);
    }
  }
  const beamMat = new THREE.MeshBasicMaterial({ color: "#7ee8ff", transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.3, 18, 20, 1, true), beamMat);
  beam.position.y = 10;
  kiosk.add(beam);
  const sign = makeSign();
  sign.position.set(0, 4.3, 0);
  kiosk.add(sign);

  // ---- Sparkles and shockwaves.
  const sparkPos = new Float32Array(SPARKS * 3);
  const sparkCol = new Float32Array(SPARKS * 3);
  const sparkVel = new Float32Array(SPARKS * 3);
  const sparkLife = new Float32Array(SPARKS);
  const sparkBase = new Float32Array(SPARKS * 3);
  let sparkNext = 0;
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
  sparkGeo.setAttribute("color", new THREE.BufferAttribute(sparkCol, 3));
  sparkGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const sparkMat = new THREE.PointsMaterial({
    size: 14,
    map: dotTexture(),
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.frustumCulled = false;
  sparks.visible = false;
  group.add(sparks);
  const palette = [new THREE.Color("#ffd84a"), new THREE.Color("#7ee8ff"), new THREE.Color("#ffffff"), new THREE.Color("#ff8ad8")];

  const ringGeo = new THREE.RingGeometry(0.86, 1, 64);
  const rings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; t: number; r: number }> = [];
  for (let i = 0; i < RINGS; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: "#7ee8ff", transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    mesh.frustumCulled = false;
    group.add(mesh);
    rings.push({ mesh, mat, t: 99, r: 1 });
  }
  let ringNext = 0;

  const burst = (at: THREE.Vector3, size: number, n: number) => {
    const speed = 4 + Math.min(30, size * 0.25);
    for (let i = 0; i < n; i++) {
      const k = sparkNext;
      sparkNext = (sparkNext + 1) % SPARKS;
      sparkPos[k * 3] = at.x + (Math.random() - 0.5) * size * 0.4;
      sparkPos[k * 3 + 1] = at.y + Math.random() * size * 0.15;
      sparkPos[k * 3 + 2] = at.z + (Math.random() - 0.5) * size * 0.4;
      const a = Math.random() * Math.PI * 2;
      const up = 0.4 + Math.random() * 0.9;
      sparkVel[k * 3] = Math.cos(a) * speed * (0.4 + Math.random());
      sparkVel[k * 3 + 1] = up * speed;
      sparkVel[k * 3 + 2] = Math.sin(a) * speed * (0.4 + Math.random());
      sparkLife[k] = 1;
      const c = palette[(Math.random() * palette.length) | 0];
      sparkBase[k * 3] = c.r;
      sparkBase[k * 3 + 1] = c.g;
      sparkBase[k * 3 + 2] = c.b;
    }
  };
  const shock = (at: THREE.Vector3, r: number) => {
    const ring = rings[ringNext];
    ringNext = (ringNext + 1) % RINGS;
    ring.t = 0;
    ring.r = r;
    ring.mesh.position.set(at.x, Math.max(0.3, at.y) + 0.2, at.z);
    ring.mesh.visible = true;
  };

  // ---- The replay itself.
  let built: Built[] = [];
  let total = 0;
  let t = 0;
  let active = false;
  let lastSlot = -1;
  let finaleCued = false;
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const sz = new THREE.Vector3();
  const moving = new THREE.Box3();
  const nv = new THREE.Vector3();

  /** The pieces a chapter's roots split into: groups too big to pop as one are opened up. */
  const splitPieces = (roots: THREE.Object3D[]): THREE.Object3D[] => {
    let queue = roots.filter((o) => o.visible);
    for (let pass = 0; pass < 3; pass++) {
      const next: THREE.Object3D[] = [];
      let opened = false;
      for (const o of queue) {
        const kids = o.children.filter((c) => c.visible && !(c as THREE.Light).isLight && !(c as THREE.Camera).isCamera);
        const isMesh = (o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine;
        if (!isMesh && kids.length > 0 && next.length + kids.length + (queue.length - next.length) <= MAX_PIECES * 1.5) {
          box.setFromObject(o);
          box.getSize(sz);
          if (Math.max(sz.x, sz.z) > 30 || pass === 0) {
            next.push(...kids);
            opened = true;
            continue;
          }
        }
        next.push(o);
      }
      queue = next;
      if (!opened) break;
    }
    if (queue.length > MAX_PIECES) {
      // Too many: keep the biggest, the rest just appear with their chapter.
      const sized = queue.map((o) => {
        box.setFromObject(o);
        box.getSize(sz);
        return { o, s: sz.length() };
      });
      sized.sort((a, b) => b.s - a.s);
      queue = sized.slice(0, MAX_PIECES).map((x) => x.o);
    }
    return queue;
  };

  const begin = () => {
    const { slots, total: tt } = timeline((k) => (k === "downtown" ? true : (opts.chapters[k]?.length ?? 0) > 0));
    total = tt;
    built = [];
    for (const slot of slots) {
      const roots = opts.chapters[slot.key] ?? [];
      const b: Built = { slot, pieces: [], towers: [], center: new THREE.Vector3(), radius: 60, ring: false };
      const all = new THREE.Box3();
      if (slot.key === "downtown") {
        const towers = opts.collapse.replayBegin();
        // Out from the plaza, the way a city grows.
        towers.sort((a, c) => Math.hypot(a.cx, a.cz) - Math.hypot(c.cx, c.cz));
        towers.forEach((tw, rank) => {
          all.expandByPoint(v.set(tw.cx, tw.height, tw.cz));
          all.expandByPoint(v.set(tw.cx, 0, tw.cz));
          b.towers.push({
            id: tw.id,
            height: tw.height,
            start: pieceStart({ ...slot, dur: slot.dur * 0.82 }, rank, towers.length, tw.id),
            top: new THREE.Vector3(tw.cx, tw.height, tw.cz),
            burst: false,
            done: false,
          });
        });
      }
      const objs = splitPieces(roots);
      const raw: Array<{ o: THREE.Object3D; c: THREE.Vector3; size: number; top: THREE.Vector3; box: THREE.Box3 }> = [];
      for (const o of objs) {
        o.updateWorldMatrix(true, true);
        box.setFromObject(o);
        if (box.isEmpty()) continue;
        // Something parked far off (a backdrop, a sky prop kilometres out)
        // still animates, but must not drag the camera after it: the World's
        // Spaceport once sent the shot 5 km out to sea, and something the Circus
        // keeps 5 km underground took the camera under the water.
        box.getSize(sz);
        const far = Math.hypot(box.getCenter(v2).x - CITY_CENTER[0], v2.z - CITY_CENTER[2]) > 1600 || Math.abs(v2.y) > 900 || Math.max(sz.x, sz.z) > 1600;
        if (!far) all.union(box);
        const c = box.getCenter(new THREE.Vector3());
        box.getSize(sz);
        raw.push({ o, c, size: Math.max(sz.x, sz.y, sz.z), top: new THREE.Vector3(c.x, box.max.y, c.z), box: box.clone() });
      }
      if (all.isEmpty()) all.setFromCenterAndSize(new THREE.Vector3(...CITY_CENTER), new THREE.Vector3(100, 40, 100));
      all.getCenter(b.center);
      all.getSize(sz);
      b.radius = Math.max(40, Math.min(420, Math.hypot(sz.x, sz.z) / 2));
      // Inside out from the chapter's middle; downtown's extras (the neon)
      // land after the towers.
      raw.sort((a, c) => a.c.distanceToSquared(b.center) - c.c.distanceToSquared(b.center));
      raw.forEach((r, rank) => {
        const o = r.o;
        o.getWorldPosition(v);
        const horiz = Math.hypot(v.x - r.c.x, v.z - r.c.z);
        const pivotOk = horiz < Math.max(3, r.size * 0.45) && v.y < r.top.y + 2;
        const lift = dropHeight(r.size);
        const up = new THREE.Vector3();
        if (o.parent) {
          const a = o.parent.worldToLocal(v.clone());
          const c = o.parent.worldToLocal(v.clone().setY(v.y + 1));
          up.subVectors(c, a);
        } else up.set(0, 1, 0);
        const slotFor = slot.key === "downtown" ? { ...slot, start: slot.start + slot.dur * 0.7, dur: slot.dur * 0.3 } : slot;
        b.pieces.push({
          obj: o,
          mode: pivotOk ? "pop" : "drop",
          start: pieceStart(slotFor, rank, raw.length, rank * 7 + slot.start * 13),
          pos: o.position.clone(),
          scale: o.scale.clone(),
          up,
          lift,
          top: r.top,
          size: r.size,
          rest: r.box,
          pivot: v.clone(),
          burst: false,
          done: false,
        });
      });
      built.push(b);
    }
    // Everything hidden at once: the city down to its streets.
    for (const b of built) for (const p of b.pieces) hide(p);
    hidden = (opts.hide ?? []).map((o) => {
      const sc = o.scale.clone();
      o.scale.setScalar(1e-4);
      touch(o);
      return { o, sc };
    });
  };
  let hidden: Array<{ o: THREE.Object3D; sc: THREE.Vector3 }> = [];

  const touch = (o: THREE.Object3D) => {
    if (!o.matrixAutoUpdate) o.updateMatrix();
  };
  const hide = (p: Piece) => {
    p.obj.scale.copy(p.scale).multiplyScalar(1e-4);
    p.obj.position.copy(p.pos);
    touch(p.obj);
  };
  const restore = (p: Piece) => {
    p.obj.scale.copy(p.scale);
    p.obj.position.copy(p.pos);
    touch(p.obj);
  };

  const finish = () => {
    for (const b of built) for (const p of b.pieces) restore(p);
    for (const h of hidden) {
      h.o.scale.copy(h.sc);
      touch(h.o);
    }
    hidden = [];
    opts.collapse.replayEnd();
    built = [];
    active = false;
    sparks.visible = false;
    for (const r of rings) r.mesh.visible = false;
  };

  /** Put every piece where the clock says (bursts only when `live`). */
  const apply = (live: boolean) => {
    for (const b of built) {
      for (const tw of b.towers) {
        if (tw.done) continue;
        const k = (t - tw.start) / POP_FOR;
        if (k >= 1) {
          opts.collapse.replayPose(tw.id, 0);
          tw.done = true;
        } else opts.collapse.replayPose(tw.id, riseSink(Math.max(0, k), tw.height));
        if (live && !tw.burst && k >= 0.55) {
          tw.burst = true;
          burst(tw.top, Math.max(12, tw.height * 0.4), 9);
        }
      }
      for (const p of b.pieces) {
        if (p.done) continue;
        const span = p.mode === "pop" ? POP_FOR : DROP_FOR;
        const k = (t - p.start) / span;
        if (k <= 0) {
          hide(p);
          continue;
        }
        if (k >= 1) {
          restore(p);
          p.done = true;
        } else if (p.mode === "pop") {
          const sc = Math.max(1e-4, popScale(k));
          // A piece on its way in that would swallow the camera fills the
          // whole frame with the inside of a wall: it waits off screen.
          moving.copy(p.rest).translate(nv.copy(p.pivot).negate());
          moving.min.multiplyScalar(sc);
          moving.max.multiplyScalar(sc);
          moving.translate(p.pivot).expandByScalar(3);
          if (camInit && moving.containsPoint(camEye)) hide(p);
          else {
            p.obj.scale.copy(p.scale).multiplyScalar(sc);
            p.obj.position.copy(p.pos);
            touch(p.obj);
          }
        } else {
          const lift = dropLift(k, p.lift);
          moving.copy(p.rest).translate(nv.set(0, lift, 0)).expandByScalar(3);
          if (camInit && moving.containsPoint(camEye)) hide(p);
          else {
            p.obj.scale.copy(p.scale);
            p.obj.position.copy(p.pos).addScaledVector(p.up, lift);
            touch(p.obj);
          }
        }
        if (live && !p.burst && k >= (p.mode === "pop" ? 0.35 : 0.72)) {
          p.burst = true;
          burst(p.top, p.size, Math.max(4, Math.min(26, Math.round(p.size / 4))));
        }
      }
    }
  };

  const shot: ReplayShot = { eye: new THREE.Vector3(), look: new THREE.Vector3(), fov: 52, label: "", fade: 0 };
  const focus = new THREE.Vector3(...CITY_CENTER);
  let focusR = CITY_RADIUS;
  const camLook = new THREE.Vector3();
  const camEye = new THREE.Vector3();
  let camInit = false;
  const holoT = { t: 0 };
  let atKiosk = false;
  let filming = false;
  let filmDt = 0;
  // The replay time the last update moved, so the camera eases by time and
  // not by frame (a slow or uneven frame rate used to make it lurch).
  let shotDt = 1 / 60;

  return {
    group,
    spawn: new THREE.Vector3(KIOSK[0] - 2.6, 0.4, KIOSK[2] + 2.6),
    spawnYaw: Math.atan2(2.6, -2.6) + Math.PI,
    entrance: new THREE.Vector3(KIOSK[0], 0.3, KIOSK[2]),
    play() {
      if (active) return false;
      active = true;
      t = 0;
      lastSlot = -1;
      finaleCued = false;
      camInit = false;
      begin();
      sparks.visible = true;
      opts.sound?.("start", 1);
      return true;
    },
    stop() {
      if (!active) return;
      finish();
    },
    playing: () => active,
    seek(nt) {
      if (!active) return;
      const back = nt < t;
      t = Math.max(0, Math.min(total, nt));
      if (back) for (const b of built) {
        for (const p of b.pieces) { p.done = false; p.burst = false; }
        for (const tw of b.towers) { tw.done = false; tw.burst = false; }
      }
      apply(false);
      camInit = false;
    },
    film(fdt) {
      filming = fdt !== null;
      filmDt = fdt ?? 0;
    },
    update(realDt, player) {
      const dt = filming ? filmDt : realDt;
      filmDt = 0;
      shotDt = dt;
      holoT.t += dt;
      // The little city on the plinth builds itself over and over.
      const cyc = (holoT.t % 6) / 6;
      holoBoxes.forEach((l, i) => {
        const k = Math.max(0, Math.min(1, (cyc * 1.6 - i * 0.12) / 0.25));
        const s = cyc > 0.9 ? 1 - (cyc - 0.9) / 0.1 : popScale(k);
        l.scale.y = Math.max(0.001, (l.userData.h as number) * s);
      });
      holo.rotation.y += dt * 0.35;
      beamMat.opacity = 0.1 + 0.04 * Math.sin(holoT.t * 2);
      atKiosk = !active && Math.hypot(player.x - KIOSK[0], player.z - KIOSK[2]) < KIOSK_REACH && player.y < 6;
      const near = player.distanceTo(kiosk.position) < 60;
      sign.visible = near;
      beam.visible = !active;

      if (active) {
        t += Math.min(dt, 0.1);
        apply(true);
        const si = slotAt(built.map((b) => b.slot), t);
        if (si !== lastSlot && si >= 0) {
          lastSlot = si;
          const b = built[si];
          opts.sound?.("chapter", si / Math.max(1, built.length - 1));
          shock(new THREE.Vector3(b.center.x, 0.4, b.center.z), b.radius);
          b.ring = true;
        }
        if (!finaleCued && built.length && t > built[built.length - 1].slot.start + built[built.length - 1].slot.dur + POP_FOR) {
          finaleCued = true;
          opts.sound?.("end", 1);
        }
        if (t >= total) finish();
      }
      // Sparkles fall and fade even after the last pop.
      if (sparks.visible || active) {
        for (let k = 0; k < SPARKS; k++) {
          if (sparkLife[k] <= 0) continue;
          sparkLife[k] -= dt * 0.8;
          sparkVel[k * 3 + 1] -= 14 * dt;
          sparkPos[k * 3] += sparkVel[k * 3] * dt;
          sparkPos[k * 3 + 1] += sparkVel[k * 3 + 1] * dt;
          sparkPos[k * 3 + 2] += sparkVel[k * 3 + 2] * dt;
          const f = Math.max(0, sparkLife[k]);
          sparkCol[k * 3] = sparkBase[k * 3] * f;
          sparkCol[k * 3 + 1] = sparkBase[k * 3 + 1] * f;
          sparkCol[k * 3 + 2] = sparkBase[k * 3 + 2] * f;
          if (sparkLife[k] <= 0) sparkCol[k * 3] = sparkCol[k * 3 + 1] = sparkCol[k * 3 + 2] = 0;
        }
        (sparkGeo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
        (sparkGeo.getAttribute("color") as THREE.BufferAttribute).needsUpdate = true;
      }
      for (const r of rings) {
        if (!r.mesh.visible) continue;
        r.t += dt;
        const k = r.t / 1.4;
        if (k >= 1) {
          r.mesh.visible = false;
          continue;
        }
        const s = r.r * (0.2 + 1.1 * (1 - Math.pow(1 - k, 3)));
        r.mesh.scale.set(s, s, s);
        r.mat.opacity = 0.75 * (1 - k);
      }
    },
    cameraShot() {
      if (!active) return null;
      // Lean toward what is being built, but keep the city in the frame.
      const si = slotAt(built.map((b) => b.slot), t);
      const last = built.length ? built[built.length - 1].slot : null;
      const inFinale = !!last && t > last.start + last.dur + POP_FOR;
      let tx = CITY_CENTER[0];
      let ty = 0;
      let tz = CITY_CENTER[2];
      let tr = CITY_RADIUS * 0.55;
      if (t < INTRO) tr = CITY_RADIUS * 0.45;
      else if (inFinale) {
        const k = Math.min(1, (t - (last.start + last.dur + POP_FOR)) / 4);
        tr = THREE.MathUtils.lerp(CITY_RADIUS * 0.6, CITY_RADIUS * 0.95, k * k * (3 - 2 * k));
      } else if (si >= 0) {
        const b = built[si];
        const w = b.slot.key === "downtown" ? 1 : 0.5;
        tx = THREE.MathUtils.lerp(CITY_CENTER[0], b.center.x, w);
        ty = THREE.MathUtils.clamp(THREE.MathUtils.lerp(0, b.center.y * 0.5, w), 0, 300);
        tz = THREE.MathUtils.lerp(CITY_CENTER[2], b.center.z, w);
        const reach = Math.hypot(b.center.x - tx, b.center.z - tz) + b.radius;
        tr = b.slot.key === "downtown" ? Math.max(170, b.radius * 0.9) : Math.max(CITY_RADIUS * 0.4, reach * 1.05);
      }
      if (!camInit) {
        focus.set(tx, ty, tz);
        focusR = tr;
        camInit = true;
      }
      // Smoothed on the clock the shot is a function of, so seek lands smooth.
      // About a second to settle on each new place: quicker whips the camera
      // across the bay every time a chapter opens far away.
      const ease = 1 - Math.pow(1 - 0.016, Math.min(shotDt, 0.25) * 60);
      shotDt = 0;
      focus.x += (tx - focus.x) * ease;
      focus.y += (ty - focus.y) * ease;
      focus.z += (tz - focus.z) * ease;
      focusR += (tr - focusR) * ease;
      const e = orbitEye(t, [focus.x, focus.y, focus.z], focusR);
      camEye.set(e[0], e[1], e[2]);
      camLook.copy(focus);
      shot.eye.copy(camEye);
      shot.look.copy(camLook);
      shot.fov = 52;
      return shot;
    },
    canAct(player) {
      return !active && v2.set(player.x, 0, player.z).distanceTo(v.set(KIOSK[0], 0, KIOSK[2])) < KIOSK_REACH;
    },
    ui() {
      const slots = built.map((b) => b.slot);
      const si = active ? slotAt(slots, t) : -1;
      const last = slots.length ? slots[slots.length - 1] : null;
      return {
        near: atKiosk,
        playing: active,
        name: si >= 0 ? slots[si].name : null,
        date: si >= 0 ? fmtDate(slots[si].date) : null,
        index: si + 1,
        count: slots.length,
        progress: active && total > 0 ? t / total : 0,
        finale: active && !!last && t > last.start + last.dur + POP_FOR,
      };
    },
    debug() {
      return {
        t,
        total,
        chapters: built.map((b) => ({ key: b.slot.key, pieces: b.pieces.length, towers: b.towers.length, start: b.slot.start, center: [Math.round(b.center.x), Math.round(b.center.y), Math.round(b.center.z)], radius: Math.round(b.radius) })),
      };
    },
    dispose() {
      if (active) finish();
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      topMat.map?.dispose();
      sparkMat.map?.dispose();
    },
  };
}

/** All the chapter keys, for City.tsx to check it supplied what it meant to. */
export const REPLAY_KEYS = CHAPTERS.map((c) => c.key);

function gridTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#123a7a";
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = "rgba(160,220,255,0.45)";
  g.lineWidth = 1;
  for (let i = 0; i <= 256; i += 16) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke();
  }
  g.strokeStyle = "rgba(200,240,255,0.9)";
  g.lineWidth = 3;
  g.beginPath(); g.arc(128, 128, 118, 0, Math.PI * 2); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function dotTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(0.25, "rgba(255,255,255,0.8)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function makeSign(): THREE.Sprite {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 160;
  const g = c.getContext("2d")!;
  g.fillStyle = "rgba(10,20,40,0.78)";
  roundRect(g, 6, 6, 500, 148, 28);
  g.fill();
  g.strokeStyle = "#7ee8ff";
  g.lineWidth = 5;
  roundRect(g, 6, 6, 500, 148, 28);
  g.stroke();
  g.fillStyle = "#ffffff";
  g.textAlign = "center";
  g.font = "bold 54px system-ui, sans-serif";
  g.fillText("BUILD REPLAY", 256, 76);
  g.fillStyle = "#9fe9ff";
  g.font = "30px system-ui, sans-serif";
  g.fillText("watch the city get built", 256, 122);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set(4.2, 1.31, 1);
  return s;
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
