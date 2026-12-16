/**
 * The Watchers' Coast: the stone heads on The Wilds' north coast, the quarry
 * hill they were carved from, and Walk the Stone.
 *
 *  - Fourteen carved heads on a long fitted-stone platform (`moai.ts`), five
 *    with red topknots. Seven are awake: coral eyes that glow at night, a
 *    line each (E), and they turn their heads, slowly, to watch you.
 *  - The quarry hill east of them, grassy with a crater lake and reeds, the
 *    Dreamers buried to the chin on its west slope, and one still lying in
 *    the rock, half carved.
 *  - The Last Watcher waits at the quarry's foot. E starts Walk the Stone:
 *    she rocks side to side, and a pull on the rope she is leaning toward
 *    (A or Left, D or Right, or the two buttons) walks her a step. The path
 *    ends up the platform's steps into the one empty place in the row, where
 *    she turns round and opens her eyes. Once a UTC day per device; she has
 *    wandered back to the quarry by the next day.
 *
 * Numbers and rules are in layout.ts (pure, tested). The walk runs on the
 * wall clock (performance.now), so the HUD's swaying needle and the judge
 * agree exactly however the frames fall.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { Kit } from "@/city/cableCar/kit";
import {
  AHU,
  AHU_TOP,
  AWAKE_SLOTS,
  DREAMERS,
  EMPTY_SLOT,
  LAST_WATCHER_H,
  QUARRY,
  SLOT_COUNT,
  TOPKNOTS,
  WALK,
  WALK_LEN,
  WALK_PATH,
  WATCHERS,
  alongPath,
  dreamerAt,
  groundAt,
  heightAt,
  judgePull,
  slotHeight,
  slotX,
  smooth,
  swayAt,
  utcDay,
  type Pull,
} from "./layout";
import { moaiEyeSpots, moaiGeometry, topknotGeometry } from "./moai";

export interface WatchersCtx {
  group: THREE.Group;
  low: boolean;
  mat: <T extends THREE.Material>(m: T) => T;
  geo: <T extends THREE.BufferGeometry>(g: T) => T;
  addKit: (k: Kit, m: THREE.Material, name: string, shadow?: boolean) => THREE.Mesh | null;
  vcMat: THREE.Material;
  solid: (minX: number, maxX: number, minZ: number, maxZ: number, base: number, height: number) => WorldBox;
  sound(kind: "chime" | "fanfare" | "coin" | "rumble" | "whoosh"): void;
  toast(title: string, description?: string): void;
  /** Pays the day's Walk the Stone coins (inside the Wilds' daily cap). */
  payWalk(): void;
}

export interface WalkUi {
  /** Metres walked and the whole way. */
  s: number;
  len: number;
  /** performance.now() when the walk began, and the sway's period (s): the HUD draws the lean from these. */
  t0: number;
  period: number;
  /** The good and perfect thresholds of the lean. */
  good: number;
  perfect: number;
  /** The last pull's verdict and when (performance.now()). */
  last: { pull: Pull; at: number } | null;
  /** Seconds so far, and this device's best. */
  secs: number;
  best: number | null;
  /** She is home and turning round. */
  home: boolean;
}

export interface Watchers {
  update(dt: number, player: THREE.Vector3, night: boolean): THREE.Vector3 | null;
  /** E near the Last Watcher (start, or let go), or near her once she is home. */
  spot(p: THREE.Vector3): { key: string; emoji: string; verb: string; name: string; run: () => { title: string; text: string } | null } | null;
  pull(side: "left" | "right"): Pull | null;
  walk(): WalkUi | null;
  debug(): Record<string, unknown>;
  /** For scripts: forget today's walk. */
  reset(): void;
  /** For scripts: skip to a distance along the path. */
  skipTo(s: number): void;
}

const STORE = "city.wilds.walk";
interface WalkSave {
  day: number;
  home: boolean;
  best: number | null;
}
function loadWalk(): WalkSave {
  const day = utcDay(Date.now());
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || "null") as WalkSave | null;
    if (s) return { day, home: s.day === day && !!s.home, best: typeof s.best === "number" ? s.best : null };
  } catch {
    /* fresh */
  }
  return { day, home: false, best: null };
}
function saveWalk(s: WalkSave) {
  try {
    localStorage.setItem(STORE, JSON.stringify(s));
  } catch {
    /* private mode */
  }
}

/** Eyes: white coral round a dark stone pupil, vertex coloured so the pupil stays dark when they glow. */
function eyesGeometry(h: number) {
  const parts: THREE.BufferGeometry[] = [];
  const paint = (g: THREE.BufferGeometry, hex: number) => {
    const ng = g.toNonIndexed();
    g.dispose();
    const c = new THREE.Color(hex);
    const n = ng.getAttribute("position").count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    ng.setAttribute("color", new THREE.BufferAttribute(col, 3));
    ng.deleteAttribute("uv");
    parts.push(ng);
  };
  const r = h * 0.03;
  for (const at of moaiEyeSpots(h)) {
    paint(new THREE.SphereGeometry(r, 16, 10).scale(1.5, 0.6, 0.38).translate(at.x, at.y, at.z - r * 0.15), 0xeae3d4);
    paint(new THREE.SphereGeometry(r * 0.56, 12, 8).scale(1, 1, 0.45).translate(at.x, at.y - r * 0.04, at.z + r * 0.12), 0x1a1612);
  }
  const g = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  return g;
}

export function buildWatchers(ctx: WatchersCtx): Watchers {
  const { group, mat, geo, solid } = ctx;
  const stoneMat = mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  const eyeMat = mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, emissive: 0xffffff, emissiveIntensity: 0.08 }));
  eyeMat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace("vec3 totalEmissiveRadiance = emissive;", "vec3 totalEmissiveRadiance = emissive * vColor.rgb;");
  };

  // ---- The platform: fitted blocks, a paved apron inland, boulders to the sea ----
  {
    const k = new Kit();
    const x0 = AHU.x - AHU.hx;
    const x1 = AHU.x + AHU.hx;
    const zf = AHU.z + AHU.hz; // inland face
    const zb = AHU.z - AHU.hz; // seaward face
    const y0 = AHU.y - 1.2;
    k.box(x0, y0, zb, x1, AHU_TOP - 0.25, zf, 0x6f685f);
    // Fitted facing blocks on the inland face, each a slightly different stone.
    const courses = 3;
    const ch = (AHU_TOP - 0.25 - y0) / courses;
    for (let r = 0; r < courses; r++) {
      let x = x0 + (r % 2) * 1.3;
      let n = r * 17;
      while (x < x1 - 0.2) {
        const w = Math.min(2.2 + ((n * 7) % 5) * 0.35, x1 - x);
        const shade = [0x857d72, 0x7a7268, 0x8d857a, 0x746c62, 0x908779][n % 5];
        k.box(x + 0.04, y0 + r * ch + 0.04, zf - 0.02, x + w - 0.04, y0 + (r + 1) * ch - 0.04, zf + 0.12, shade);
        x += w;
        n++;
      }
    }
    // The top slab, a little proud of the walls.
    k.box(x0 - 0.3, AHU_TOP - 0.3, zb - 0.3, x1 + 0.3, AHU_TOP, zf + 0.3, 0x958d81);
    // The ends, sloping down to the ground.
    for (const s of [-1, 1]) {
      const xe = s < 0 ? x0 : x1;
      for (let i = 0; i < 4; i++) k.box(xe + s * i * 1.6, y0, zb + 0.4, xe + s * (i + 1) * 1.6, AHU_TOP - 0.5 - i * 0.55, zf - 0.4, 0x7d766c);
    }
    // Steps up the inland side, where you stand to listen, and a paved apron.
    for (let i = 0; i < 3; i++) {
      const top = AHU_TOP - (i + 1) * 0.45;
      k.box(x0 - 1, y0, zf + 0.3 + i * 1.4, x1 + 1, top, zf + 1.7 + i * 1.4, i % 2 ? 0x8a8378 : 0x837c71);
      solid(x0 - 1, x1 + 1, zf + 0.3 + i * 1.4, zf + 1.7 + i * 1.4, y0 - 1, top);
    }
    for (let i = 0; i < 26; i++) {
      const px = x0 + 4 + ((i * 37) % 24) * ((x1 - x0 - 8) / 24);
      const pz = zf + 6 + ((i * 13) % 7) * 1.6;
      const py = groundAt(px, pz);
      k.add(new THREE.CylinderGeometry(0.9 + (i % 3) * 0.3, 1.1 + (i % 3) * 0.3, 0.16, 7).translate(px, py + 0.04, pz), 0x9a9185);
    }
    // Round beach boulders heaped against the seaward face.
    for (let i = 0; i < 70; i++) {
      const bx = x0 + 1 + ((i * 53) % 97) / 97 * (x1 - x0 - 2);
      const bz = zb - 0.6 - ((i * 29) % 11) * 0.35;
      const r = 0.45 + ((i * 17) % 7) * 0.09;
      const by = Math.max(groundAt(bx, bz), AHU.y - 1.2) + r * 0.55;
      k.add(new THREE.IcosahedronGeometry(r, 1).scale(1.2, 0.8, 1).translate(bx, by, bz), [0x5b5650, 0x66605a, 0x4f4b46][i % 3]);
    }
    solid(x0, x1, zb, zf, AHU.y - 2, AHU_TOP);
    ctx.addKit(k, ctx.vcMat, "the-wilds/watchers-ahu");
  }

  // ---- The heads -------------------------------------------------------------------
  const awake = new Set<number>(AWAKE_SLOTS);
  const sleepers: THREE.BufferGeometry[] = [];
  const heads: Array<{ slot: number; pivot: THREE.Group; yaw: number; want: number; turning: boolean }> = [];
  const place = (g: THREE.BufferGeometry, x: number, y: number, z: number, yaw = 0, tiltX = 0, tiltZ = 0) => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(tiltX, yaw, tiltZ, "YXZ")), new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(m);
    return g;
  };
  for (let i = 0; i < SLOT_COUNT; i++) {
    if (i === EMPTY_SLOT) continue;
    const h = slotHeight(i);
    const x = slotX(i);
    const body = moaiGeometry(h, { seed: i * 1.37 + 0.5 });
    const g = TOPKNOTS.has(i) ? mergeGeometries([body, topknotGeometry(h)], false)! : body;
    const top = TOPKNOTS.has(i) ? h * 1.13 : h;
    solid(x - 1.9, x + 1.9, AHU.z - 1.7, AHU.z + 1.9, AHU_TOP - 1, AHU_TOP + top);
    if (!awake.has(i)) {
      sleepers.push(place(g, x, AHU_TOP, AHU.z));
      continue;
    }
    const pivot = new THREE.Group();
    pivot.position.set(x, AHU_TOP, AHU.z);
    pivot.name = "the-wilds/watcher-" + i;
    const head = new THREE.Mesh(geo(g), stoneMat);
    head.castShadow = true;
    head.receiveShadow = true;
    pivot.add(head);
    const eyes = new THREE.Mesh(geo(eyesGeometry(h)), eyeMat);
    pivot.add(eyes);
    group.add(pivot);
    heads.push({ slot: i, pivot, yaw: 0, want: 0, turning: false });
  }

  // ---- The quarry: Dreamers, the unfinished one, tools, the crater lake, reeds ----
  {
    for (let i = 0; i < DREAMERS.length; i++) {
      const d = DREAMERS[i];
      const at = dreamerAt(d);
      const g = moaiGeometry(d.h, { headOnly: true, seed: 20 + i });
      const gy = groundAt(at.x, at.z);
      // Buried to the chin, leaning back into the slope, facing out from the hill.
      const yaw = Math.atan2(Math.cos(d.a), Math.sin(d.a));
      sleepers.push(place(g, at.x, gy - d.h * 0.24, at.z, yaw, -0.12 - Math.abs(d.tilt) * 0.3, d.tilt));
      solid(at.x - 1.8, at.x + 1.8, at.z - 1.8, at.z + 1.8, gy - 1, gy + d.h * 0.45);
    }
    // The unfinished one, still lying in the rock, face up.
    {
      const a = 1.72;
      const ux = QUARRY.x + Math.cos(a) * 27;
      const uz = QUARRY.z + Math.sin(a) * 27;
      const uy = groundAt(ux, uz);
      const g = moaiGeometry(11, { finish: 0.35, seed: 77, stone: 0x77705f });
      // Lying down the slope: base uphill, crown downhill, face to the sky.
      const yawDown = Math.atan2(Math.cos(a), Math.sin(a));
      const m = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
      g.applyMatrix4(m);
      g.translate(0, 0, 5.5);
      sleepers.push(place(g, ux, uy - 0.9, uz, yawDown + Math.PI, 0, 0));
      solid(ux - 3, ux + 3, uz - 3, uz + 3, uy - 1, uy + 1.2);
      // Basalt picks and a carver's rope round it.
      const k = new Kit();
      for (let t = 0; t < 7; t++) {
        const tx = ux + Math.cos(t * 1.9) * 4.2;
        const tz = uz + Math.sin(t * 1.9) * 4.2;
        k.add(new THREE.ConeGeometry(0.16, 0.6, 5).rotateZ(Math.PI / 2 + t).translate(tx, groundAt(tx, tz) + 0.12, tz), 0x2c2b2a);
      }
      ctx.addKit(k, ctx.vcMat, "the-wilds/quarry-tools", false);
    }
    // The crater lake and its reeds.
    const ly = groundAt(QUARRY.x, QUARRY.z) + 1.15;
    const lake = new THREE.Mesh(
      geo(new THREE.CircleGeometry(QUARRY.crater - 1.5, 40).rotateX(-Math.PI / 2)),
      mat(new THREE.MeshStandardMaterial({ color: 0x3d7f74, roughness: 0.12, metalness: 0.2, transparent: true, opacity: 0.9 })),
    );
    lake.position.set(QUARRY.x, ly, QUARRY.z);
    lake.name = "the-wilds/quarry-lake";
    group.add(lake);
    const reeds = new Kit();
    for (let i = 0; i < (ctx.low ? 40 : 90); i++) {
      const a = (i / 90) * Math.PI * 2 * 3.1;
      const r = QUARRY.crater - 2.4 + ((i * 7) % 5) * 0.4;
      const rx = QUARRY.x + Math.cos(a) * r;
      const rz = QUARRY.z + Math.sin(a) * r;
      reeds.add(new THREE.ConeGeometry(0.09, 1.6 + (i % 4) * 0.35, 4).translate(rx, ly + 0.6, rz), i % 3 ? 0x7c8b3c : 0x9a8f45);
    }
    ctx.addKit(reeds, ctx.vcMat, "the-wilds/quarry-reeds", false);
  }
  if (sleepers.length) {
    const m = new THREE.Mesh(geo(mergeGeometries(sleepers, false)!), stoneMat);
    for (const s of sleepers) s.dispose();
    m.name = "the-wilds/watchers-stone";
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  }

  // ---- The Last Watcher -------------------------------------------------------------
  const last = new THREE.Group();
  last.name = "the-wilds/last-watcher";
  const lastHead = new THREE.Mesh(geo(moaiGeometry(LAST_WATCHER_H, { seed: 99 })), stoneMat);
  lastHead.castShadow = true;
  lastHead.receiveShadow = true;
  last.add(lastHead);
  const lastEyes = new THREE.Mesh(geo(eyesGeometry(LAST_WATCHER_H)), eyeMat);
  last.add(lastEyes);
  group.add(last);
  // Two ropes from her shoulders to the ground ahead, one each side: lines, cheap.
  const ropeGeo = geo(new THREE.BufferGeometry());
  ropeGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(12), 3));
  const ropes = new THREE.LineSegments(ropeGeo, mat(new THREE.LineBasicMaterial({ color: 0xc9a66b })));
  ropes.frustumCulled = false;
  ropes.name = "the-wilds/last-watcher-ropes";
  group.add(ropes);
  const lastBox = solid(0, 0, 0, 0, 0, 0);

  let saved = loadWalk();
  type Walk = { start: number; s: number; side: "left" | "right" | null; last: { pull: Pull; at: number } | null; home: number | null; idle: number };
  let walk: Walk | null = null;
  const tmp = new THREE.Vector3();
  const carry = new THREE.Vector3();
  const lastPlayer = new THREE.Vector3(1e6, 0, 1e6);
  let rumbleAt = -1e9;
  let clock = 0;

  /** Pose her: at s along the path, leaning `lean`, `home` 0..1 through the turn at the end. */
  function poseLast(s: number, lean: number, home: number) {
    const p = alongPath(WALK_PATH, s);
    const climb = smooth(WALK_LEN - WALK.climb + 1, WALK_LEN - 5.5, s);
    const y = THREE.MathUtils.lerp(groundAt(p.x, p.z), AHU_TOP, climb);
    let yaw = Math.atan2(p.dx, p.dz);
    // At the end she turns round to face inland, like the others.
    if (home > 0) yaw = THREE.MathUtils.lerp(yaw, yaw - Math.PI, smooth(0, 1, home));
    last.position.set(p.x, y, p.z);
    last.rotation.set(0, yaw + lean * 0.16, lean * 0.13, "YXZ");
    last.updateMatrixWorld();
    lastBox.minX = p.x - 1.9;
    lastBox.maxX = p.x + 1.9;
    lastBox.minZ = p.z - 1.9;
    lastBox.maxZ = p.z + 1.9;
    lastBox.base = y - 1;
    lastBox.height = y + LAST_WATCHER_H;
    // Ropes from her shoulders to stakes ahead and to either side.
    const pos = ropeGeo.getAttribute("position") as THREE.BufferAttribute;
    const fx = p.dx;
    const fz = p.dz;
    const showRopes = walk !== null && walk.home === null;
    for (let k = 0; k < 2; k++) {
      const sd = k === 0 ? -1 : 1;
      tmp.set(sd * 1.8, LAST_WATCHER_H * 0.55, 0.2).applyMatrix4(last.matrixWorld);
      const ax = p.x + fx * 7 + -fz * sd * 4;
      const az = p.z + fz * 7 + fx * sd * 4;
      pos.setXYZ(k * 2, tmp.x, tmp.y, tmp.z);
      pos.setXYZ(k * 2 + 1, ax, (heightAt(ax, az) ?? y) + 1.1, az);
    }
    pos.needsUpdate = true;
    ropes.visible = showRopes;
    return p;
  }
  const restAtHome = () => {
    poseLast(WALK_LEN, 0, 1);
    lastEyes.visible = true;
  };
  const restAtQuarry = () => {
    poseLast(0, 0, 0);
    lastEyes.visible = false;
  };
  if (saved.home) restAtHome();
  else restAtQuarry();

  const secsNow = () => (walk ? (performance.now() - walk.start) / 1000 : 0);

  function finish() {
    if (!walk) return;
    const secs = secsNow();
    walk.home = 0;
    const record = saved.best === null || secs < saved.best;
    saved = { day: utcDay(Date.now()), home: true, best: record ? secs : saved.best };
    saveWalk(saved);
    ctx.sound("fanfare");
    ctx.toast(`🗿 The Last Watcher is home in ${secs.toFixed(1)} s`, record ? "Your best walk yet. The row is whole again." : `Your best is ${saved.best!.toFixed(1)} s. The row is whole again.`);
    ctx.payWalk();
  }

  return {
    update(dt, player, night) {
      clock += dt;
      lastPlayer.copy(player);
      eyeMat.emissiveIntensity += ((night ? 0.95 : 0.1) - eyeMat.emissiveIntensity) * Math.min(1, dt * 2);
      // The awake ones turn their heads to watch you, slowly, within 45 m.
      const near = Math.abs(player.x - AHU.x) < AHU.hx + 45 && Math.abs(player.z - AHU.z) < 55;
      for (const hd of heads) {
        const dx = player.x - hd.pivot.position.x;
        const dz = player.z - hd.pivot.position.z;
        const d = Math.hypot(dx, dz);
        hd.want = near && d < 45 && dz > -2 ? THREE.MathUtils.clamp(Math.atan2(dx, dz), -0.65, 0.65) : 0;
        const step = 0.22 * dt;
        const diff = hd.want - hd.yaw;
        const moving = Math.abs(diff) > 0.02;
        if (moving && !hd.turning && d < 30 && clock - rumbleAt > 4) {
          rumbleAt = clock;
          ctx.sound("rumble");
        }
        hd.turning = moving;
        hd.yaw += THREE.MathUtils.clamp(diff, -step, step);
        hd.pivot.rotation.y = hd.yaw;
      }
      if (saved.home && !walk) {
        // At home she watches you too.
        const dx = player.x - last.position.x;
        const dz = player.z - last.position.z;
        const want = Math.hypot(dx, dz) < 45 && dz > -2 ? THREE.MathUtils.clamp(Math.atan2(dx, dz), -0.65, 0.65) : 0;
        const cur = last.rotation.y;
        last.rotation.y = cur + THREE.MathUtils.clamp(want - cur, -0.22 * dt, 0.22 * dt);
      }
      if (!walk) {
        // A new day: she has wandered back to the quarry.
        if (saved.home && saved.day !== utcDay(Date.now())) {
          saved = loadWalk();
          if (!saved.home) restAtQuarry();
        }
        return null;
      }
      const t = (performance.now() - walk.start) / 1000;
      if (walk.home !== null) {
        walk.home += dt / 2.4;
        const k = Math.min(1, walk.home);
        poseLast(WALK_LEN, 0, k);
        if (k > 0.55) lastEyes.visible = true;
        if (walk.home >= 1.25) {
          walk = null;
          return null;
        }
      } else {
        walk.idle += dt;
        if (walk.idle > 25) {
          walk = null;
          restAtQuarry();
          ctx.toast("🗿 Walk the Stone", "You let go of the ropes. She settles back at the quarry's foot.");
          return null;
        }
        poseLast(walk.s, swayAt(t), 0);
      }
      // Carry the walker: behind her and a little to one side, on the ground.
      const p = alongPath(WALK_PATH, Math.min(walk?.s ?? WALK_LEN, WALK_LEN - 13));
      const cx = p.x - p.dx * 8.5 + p.dz * 2.6;
      const cz = p.z - p.dz * 8.5 - p.dx * 2.6;
      carry.set(cx, (heightAt(cx, cz) ?? AHU_TOP) + 0.05, cz);
      return carry;
    },
    spot(p) {
      const d = Math.hypot(p.x - last.position.x, p.z - last.position.z);
      if (walk && walk.home === null) {
        return {
          key: "walk", emoji: "🪢", verb: "Let go of the ropes", name: "Walk the Stone",
          run: () => {
            walk = null;
            restAtQuarry();
            return null;
          },
        };
      }
      if (walk || d > 9) return null;
      if (saved.home) {
        return {
          key: "last-home", emoji: "🗿", verb: "Listen", name: "The Last Watcher",
          run: () => {
            ctx.sound("chime");
            return { title: "The Last Watcher", text: "Home at last. The view is much better than the quarry. Do not tell the quarry I said that." };
          },
        };
      }
      return {
        key: "last-start", emoji: "🪢", verb: "Walk the Stone", name: "The Last Watcher",
        run: () => {
          walk = { start: performance.now(), s: 0, side: null, last: null, home: null, idle: 0 };
          ctx.sound("whoosh");
          return {
            title: "Walk the Stone",
            text: "Everyone else made it to the platform. I got distracted by a butterfly, six hundred years ago. Help me walk? Pull the rope on the side I lean toward: A or Left, D or Right. One pull each lean.",
          };
        },
      };
    },
    pull(side) {
      if (!walk || walk.home !== null) return null;
      const t = (performance.now() - walk.start) / 1000;
      const r = judgePull(t, side, walk.side);
      walk.last = { pull: r.pull, at: performance.now() };
      walk.idle = 0;
      if (r.step > 0) {
        walk.side = side;
        walk.s = Math.min(WALK_LEN, walk.s + r.step);
        ctx.sound(r.pull === "perfect" ? "coin" : "chime");
        if (walk.s >= WALK_LEN) finish();
      } else if (r.pull === "wrong") ctx.sound("rumble");
      return r.pull;
    },
    walk() {
      if (!walk) return null;
      return {
        s: walk.s,
        len: WALK_LEN,
        t0: walk.start,
        period: WALK.period,
        good: WALK.good,
        perfect: WALK.perfect,
        last: walk.last,
        secs: secsNow(),
        best: saved.best,
        home: walk.home !== null,
      };
    },
    debug: () => ({
      home: saved.home,
      best: saved.best,
      walking: !!walk,
      s: walk ? Math.round(walk.s * 10) / 10 : null,
      last: last.position.toArray().map((v) => Math.round(v * 10) / 10),
      heads: heads.map((h) => ({ slot: h.slot, yaw: Math.round(h.yaw * 100) / 100 })),
      watchers: WATCHERS.length,
      player: lastPlayer.toArray().map((v) => Math.round(v)),
    }),
    reset() {
      walk = null;
      saved = { day: utcDay(Date.now()), home: false, best: saved.best };
      saveWalk(saved);
      restAtQuarry();
    },
    skipTo(s) {
      if (!walk) walk = { start: performance.now(), s: 0, side: null, last: null, home: null, idle: 0 };
      walk.s = Math.max(0, Math.min(WALK_LEN - 0.01, s));
    },
  };
}
