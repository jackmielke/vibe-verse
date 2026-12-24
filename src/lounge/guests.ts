/**
 * Company for the lounge: anybody from `src/lib/characters.ts`, the very rig
 * the rest of the Vibe Verse uses, standing in this room's light.
 *
 * The room itself cannot be lit again (its light was computed offline), so the
 * guests carry the exchange both ways. What falls on them comes from a baked
 * grid of the light in the air, the sun through a picture of what stands in
 * its way, and the same reflections the furniture uses. What they take from
 * the room is the sun behind them and the soft dark at their feet
 * (`PEOPLE` in shaders.ts).
 */
import * as THREE from "three";
import { loadCharacterRig, refitByRender } from "@/lib/characterRig";
import { findCharacter, type CharSpec } from "@/lib/characters";
import { buildProceduralPilot } from "@/components/city/proceduralPilot";
import { applyDancePose, bindGltfDanceSkeleton, createDancePose, evalDance, evalDanceGrooved, findDance, makeGroove, randomDanceId, setArm, type DanceGroove, type DancePose, type DanceSkeleton } from "@/components/city/dances";
import { DEPTH_FRAG, DEPTH_VERT, GUEST_FRAG, GUEST_VERT, forRoom } from "./shaders";
import type { RoomDef, Shared } from "./def";
import type { GuestSeat } from "./nav";

/** What they say when you go up to them. */
const HELLOS = [
  "Is this real marble? I keep checking.", "Nobody has rendered me this nicely before.", "I have a shadow. Look. It does what I do.", "Eighty two to eighty one. I was the eighty two.",
  "Do I look different in here? I feel different.", "The Purser says the hors d'oeuvres are decorative. I found out the hard way.", "Stand by the window with me a minute. That light.", "I came for the piano and stayed for the sofa.",
];
const TALL: Record<string, number> = { Pug: 0.62, Cow: 1.45, Goblin_Female: 1.4, Goblin_Male: 1.4, alien: 1.45, vibey: 1.55 };
const STROLL = 0.85;

export interface GuestInfo { key: number; id: string; label: string; ready: boolean }
interface Body {
  object: THREE.Object3D; tall: number; hip: number; meshes: THREE.Mesh[];
  /** `pose` is laid over whatever they were doing, by `weight`. */
  move(dt: number, speed: number, pose: DancePose | null, weight: number, lag?: number, seated?: number): void; dispose(): void;
}
interface Guest {
  key: number; spec: CharSpec; group: THREE.Group; body: Body | null; dead: boolean; groove: DanceGroove;
  x: number; z: number; yaw: number; y: number; speed: number; born: { value: number }; floor: { value: number }; leaving: boolean;
  mode: "idle" | "walk" | "sit" | "dance"; wait: number; path: { x: number; z: number }[]; seat: GuestSeat | null; sit: number; dance: string; pose: number; wave: number; hello: number; held: boolean;
}
export interface Guests {
  add(id: string, you: { x: number; z: number; yaw: number }): boolean; remove(key: number): void; clearAll(): void; list(): GuestInfo[]; readonly full: boolean;
  /** Who you are standing in front of. */ near(x: number, z: number, yaw: number): { key: number; label: string } | null; /** Somebody is talking to them: they stop, face you and stay. */ talk(key: number | null): { id: string; label: string; hello: string } | null; where(key: number): { x: number; y: number; z: number } | null;
  update(dt: number, you: { x: number; z: number; seated: boolean }, music: boolean): void;
  /** The sun's picture of them. Call before drawing. */ shade(): void;
  /** Anybody visible at all. */ readonly here: boolean; place(key: number, x: number, z: number, yaw: number): void; seatIn(key: number, seat: string): void; dispose(): void;
}

/** The camera the sun would hold: the whole room in one picture. */
export function sunCamera({ sun, sunBox: b }: Pick<RoomDef, "sun" | "sunBox">): THREE.OrthographicCamera {
  const c = new THREE.OrthographicCamera(-b.w / 2, b.w / 2, b.h / 2, -b.h / 2, 0, b.d);
  c.position.set(b.at[0] + sun[0] * b.back, b.at[1] + sun[1] * b.back, b.at[2] + sun[2] * b.back); c.up.set(0, Math.abs(sun[1]) > 0.95 ? 0 : 1, Math.abs(sun[1]) > 0.95 ? 1 : 0); c.lookAt(b.at[0], b.at[1], b.at[2]); c.updateMatrixWorld(true); return c;
}
export const GUEST_LAYER = 3;

/** Some rigs keep the feet beside the legs instead of on them (an animator's handle, exported as is). Seated, the shin has to bring its foot along. */
function looseFeet(root: THREE.Object3D): (k: number) => void {
  root.updateMatrixWorld(true); const bones = new Map<string, THREE.Object3D>(); root.traverse((x) => { if ((x as THREE.Bone).isBone) bones.set(x.name.toLowerCase().replace(/[^a-z]/g, ""), x); }); const pairs: { shin: THREE.Object3D; foot: THREE.Object3D; rel: THREE.Matrix4 }[] = [];
  for (const s of ["l", "r"]) { const shin = bones.get(`lowerleg${s}`), foot = bones.get(`foot${s}`); if (!shin || !foot || !foot.parent) continue; let on = false; for (let p: THREE.Object3D | null = foot.parent; p; p = p.parent) if (p === shin) on = true; if (!on) pairs.push({ shin, foot, rel: shin.matrixWorld.clone().invert().multiply(foot.matrixWorld) }); }
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  return (k) => { for (const { shin, foot, rel } of pairs) { shin.updateWorldMatrix(true, false); foot.parent!.updateWorldMatrix(true, false); m.copy(foot.parent!.matrixWorld).invert().multiply(shin.matrixWorld).multiply(rel).decompose(p, q, s); foot.position.lerp(p, k); foot.quaternion.slerp(q, k); } };
}

export function createGuests(o: { def: RoomDef; renderer: THREE.WebGLRenderer; scene: THREE.Scene; U: Shared; air: () => THREE.Texture; room: THREE.IUniform; max: number; shadow: [number, number]; onChange(): void }): Guests {
  const { renderer, scene, U, def } = o; const { settleAt, route, placeFor, strollTo } = def.nav, hellos = def.hellos ?? HELLOS; const guests: Guest[] = []; let keys = 0, talk = Math.floor(Math.random() * hellos.length), gone = false;
  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.needsUpdate = true;
  const sun = sunCamera(def); const guestFrag = forRoom(GUEST_FRAG, def); sun.layers.set(GUEST_LAYER);
  const depth = new THREE.ShaderMaterial({ vertexShader: DEPTH_VERT, fragmentShader: DEPTH_FRAG, side: THREE.DoubleSide, blending: THREE.NoBlending });
  const seen = new THREE.WebGLRenderTarget(o.shadow[0], o.shadow[1], { depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: new THREE.DepthTexture(o.shadow[0], o.shadow[1], THREE.UnsignedIntType) });
  U.tPeople.value = seen.depthTexture;

  // ---- Making somebody.
  function dress(meshes: THREE.Mesh[], g: Guest, tall: number): { mats: THREE.ShaderMaterial[]; tick(): void } {
    const done = new Map<THREE.Material, THREE.ShaderMaterial>(); const pairs: [THREE.MeshStandardMaterial, THREE.ShaderMaterial][] = []; const tallU = { value: tall };
    const one = (m0: THREE.Material): THREE.ShaderMaterial => {
      const had = done.get(m0); if (had) return had; const m = m0 as THREE.MeshStandardMaterial; const flat = (m0 as THREE.Material & { isMeshBasicMaterial?: boolean }).isMeshBasicMaterial === true; const thru = m.transparent && (m.opacity < 1 || m.blending === THREE.AdditiveBlending);
      if (m.map && !m.map.matrixAutoUpdate) m.map.updateMatrix(); else m.map?.updateMatrix();
      const defines: Record<string, number> = {}; if (def.dapple) defines.DAPPLE = 1; if (m.flatShading) defines.FLAT = 1; if (thru) defines.SEETHROUGH = 1;
      const x = new THREE.ShaderMaterial({
        vertexShader: GUEST_VERT, fragmentShader: guestFrag, defines, vertexColors: m.vertexColors, side: m.side, transparent: thru, depthWrite: thru ? false : true,
        ...(thru ? { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: m.blending === THREE.AdditiveBlending ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const : { blending: THREE.NoBlending }),
        uniforms: {
          ...U, tAir: { value: o.air() }, tRoom: o.room, tMap: { value: m.map ?? white }, tEmit: { value: m.emissiveMap ?? white }, uMapM: { value: m.map?.matrix ?? new THREE.Matrix3() },
          uColor: { value: flat ? new THREE.Color(0) : m.color }, uEmit: { value: flat ? m.color : m.emissive ?? new THREE.Color(0) }, uEmitK: { value: 1 }, uRough: { value: 0.5 }, uMetal: { value: 0 }, uOpacity: { value: 1 }, uCut: { value: m.alphaTest || (thru ? 0 : -1) }, uCoat: { value: 0 }, uFloor: g.floor, uTall: tallU, uBorn: g.born,
        },
      });
      done.set(m0, x); pairs.push([m, x]); return x;
    };
    for (const mesh of meshes) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(one) : one(mesh.material);
    return {
      mats: [...done.values()],
      // The rigs keep changing their own materials (a blink, a glow that breathes), so theirs stay the truth.
      tick() {
        for (const [m, x] of pairs) {
          const u = x.uniforms; const r = m.roughness ?? 0.6; u.uEmitK.value = (m.emissiveIntensity ?? 1) * 0.55; u.uOpacity.value = m.opacity; u.uMetal.value = (m.metalness ?? 0) > 0.42 ? 0.85 : 0;
          // Between vinyl and cloth: the glossier half gets a clear coat, as a good figure has.
          u.uRough.value = Math.max(0.2, Math.min(0.85, u.uMetal.value ? 0.24 : r)); u.uCoat.value = u.uMetal.value ? 0 : Math.max(0, Math.min(0.7, (0.75 - r) * 1.6));
        }
      },
    };
  }
  /** How open each corner is to the light around it, from 40 sides, once, in the pose they stand in. */
  function creases(object: THREE.Object3D, meshes: THREE.Mesh[]): void {
    const S = 160, N = 40; const box = new THREE.Box3(); object.updateMatrixWorld(true); type P = { mesh: THREE.Mesh; p: Float32Array; n: Float32Array; sum: Float32Array; all: Float32Array }; const parts: P[] = [];
    const v = new THREE.Vector3(), w = new THREE.Vector3();
    for (const mesh of meshes) {
      const g = mesh.geometry, pos = g.attributes.position, nor = g.attributes.normal, n = pos.count; const p = new Float32Array(n * 3), q = new Float32Array(n * 3); const skin = (mesh as THREE.SkinnedMesh).isSkinnedMesh ? (mesh as THREE.SkinnedMesh) : null;
      for (let i = 0; i < n; i++) {
        mesh.getVertexPosition(i, v); w.fromBufferAttribute(pos, i); if (nor) w.x += nor.getX(i) * 0.01, w.y += nor.getY(i) * 0.01, w.z += nor.getZ(i) * 0.01; if (skin) skin.applyBoneTransform(i, w);
        v.applyMatrix4(mesh.matrixWorld); w.applyMatrix4(mesh.matrixWorld).sub(v).normalize(); p.set([v.x, v.y, v.z], i * 3); q.set([w.x, w.y, w.z], i * 3); box.expandByPoint(v);
      }
      parts.push({ mesh, p, n: q, sum: new Float32Array(n), all: new Float32Array(n) });
    }
    const c = box.getCenter(new THREE.Vector3()), R = box.getSize(new THREE.Vector3()).length() / 2 + 0.02; const cam = new THREE.OrthographicCamera(-R, R, R, -R, 0, R * 2); cam.layers.set(GUEST_LAYER);
    const rt = new THREE.WebGLRenderTarget(S, S, { depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); const px = new Uint8Array(S * S * 4); const only = new THREE.Scene(); const home = object.parent; only.add(object); only.overrideMaterial = depth; const m = new THREE.Matrix4();
    for (let k = 0; k < N; k++) {
      const y = 1 - (2 * (k + 0.5)) / N, s = Math.sqrt(1 - y * y), a = k * 2.39996; const d = new THREE.Vector3(Math.cos(a) * s, y, Math.sin(a) * s); if (y < -0.75) continue;
      cam.position.copy(c).addScaledVector(d, R); cam.up.set(Math.abs(y) > 0.9 ? 1 : 0, Math.abs(y) > 0.9 ? 0 : 1, 0); cam.lookAt(c); cam.updateMatrixWorld(true); cam.updateProjectionMatrix();
      renderer.setRenderTarget(rt); renderer.setClearColor(0xffffff, 1); renderer.clear(); renderer.render(only, cam); renderer.readRenderTargetPixels(rt, 0, 0, S, S, px); m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      for (const t of parts) for (let i = 0; i < t.sum.length; i++) {
        const f = t.n[i * 3] * d.x + t.n[i * 3 + 1] * d.y + t.n[i * 3 + 2] * d.z; if (f <= 0.02) continue; t.all[i] += f;
        v.set(t.p[i * 3] + t.n[i * 3] * 0.012, t.p[i * 3 + 1] + t.n[i * 3 + 1] * 0.012, t.p[i * 3 + 2] + t.n[i * 3 + 2] * 0.012).applyMatrix4(m); const ix = Math.min(S - 1, Math.max(0, ((v.x * 0.5 + 0.5) * S) | 0)), iy = Math.min(S - 1, Math.max(0, ((v.y * 0.5 + 0.5) * S) | 0)), at = (iy * S + ix) * 4;
        if (v.z * 0.5 + 0.5 < px[at] / 255 + px[at + 1] / 65025 + 0.008) t.sum[i] += f;
      }
    }
    for (const t of parts) { const a = new Float32Array(t.sum.length); for (let i = 0; i < a.length; i++) a[i] = t.all[i] > 0 ? 0.12 + 0.88 * (t.sum[i] / t.all[i]) : 1; t.mesh.geometry.setAttribute("ao", new THREE.BufferAttribute(a, 1)); }
    renderer.setRenderTarget(null); renderer.setClearColor(0, 0); rt.dispose(); only.remove(object); home?.add(object);
  }
  async function make(g: Guest): Promise<Body> {
    const { spec } = g; const tall = TALL[spec.id] ?? 1.66; let object: THREE.Object3D, hip = tall * 0.46, move: Body["move"]; let end: () => void;
    if (!spec.url) {
      const pilot = buildProceduralPilot(undefined, spec.id); const k = tall / 1.8; object = new THREE.Group(); object.add(pilot.group); object.scale.setScalar(k); hip = 0.82 * k;
      move = (dt, speed, pose, weight, lag) => pilot.update(dt, { speed: speed / k * 1.25, grounded: true, verticalVel: 0, yawRate: 0, thrusting: false, dance: pose && weight > 0 ? { pose, weight, lag } : null }); end = () => pilot.dispose();
    } else {
      const rig = await loadCharacterRig(spec, { height: tall, castShadow: false }); object = rig.object; if (gone || g.dead) { rig.dispose(); throw new Error("left"); }
      refitByRender(renderer, rig, tall); const sk: DanceSkeleton = bindGltfDanceSkeleton(object); const feet = looseFeet(object); const hipBone = sk.legL.upper?.obj ?? sk.hips?.obj; if (hipBone) { object.updateMatrixWorld(true); hip = hipBone.getWorldPosition(new THREE.Vector3()).y; }
      const find = (...res: RegExp[]) => { for (const r of res) { const c = rig.clips.find((q) => r.test(q.name) && !/gun|sword|shoot|carry|attack|hold|back|left|right/i.test(q.name)); if (c) return c; } return null; };
      const idleC = find(/(^|[|_])idle$/i, /idle/i) ?? rig.clips[0], walkC = find(/(^|[|_])walk(ing)?$/i, /walk/i, /run/i); rig.mixer?.stopAllAction();
      const idle = idleC && rig.mixer ? rig.mixer.clipAction(idleC) : null, walk = walkC && rig.mixer ? rig.mixer.clipAction(walkC) : null; for (const a of [idle, walk]) if (a) { a.reset(); a.setLoop(THREE.LoopRepeat, Infinity); a.play(); a.time = Math.random() * a.getClip().duration; } let mix = 0;
      move = (dt, speed, pose, weight, lag, seated = 0) => { mix += (Math.min(1, speed / (STROLL * 0.6)) - mix) * (1 - Math.exp(-dt * 9)); if (walk) { walk.weight = mix; walk.timeScale = 0.95; } if (idle) idle.weight = walk ? 1 - mix : 1; rig.mixer?.update(dt); applyDancePose(sk, pose ?? still0, pose ? weight : 0, dt, lag); if (seated > 0) feet(seated); };
      end = () => rig.dispose();
    }
    const meshes: THREE.Mesh[] = []; const drop: THREE.Object3D[] = []; object.traverse((x) => { const q = x as THREE.Mesh; if (q.isMesh) { meshes.push(q); q.frustumCulled = false; q.castShadow = false; } else if ((x as THREE.Light).isLight || (x as THREE.Points).isPoints || (x as THREE.Sprite).isSprite || (x as THREE.Line).isLine) drop.push(x); }); for (const d of drop) d.removeFromParent();
    const own: THREE.BufferGeometry[] = []; const used = new Set<THREE.BufferGeometry>(); for (const q of meshes) { if (used.has(q.geometry)) { q.geometry = q.geometry.clone(); own.push(q.geometry); } used.add(q.geometry); }
    const old = new Set(meshes.flatMap((q) => (Array.isArray(q.material) ? q.material : [q.material])));
    move(0.02, 0, null, 0); const d = dress(meshes, g, tall); for (const q of meshes) { q.layers.enable(GUEST_LAYER); const m = q.material; q.renderOrder = (Array.isArray(m) ? m[0] : m).transparent ? 6 : 0; if ((Array.isArray(m) ? m[0] : m).transparent) q.layers.disable(GUEST_LAYER); }
    creases(object, meshes); d.tick();
    return { object, tall, hip, meshes, move(dt, speed, pose, weight, lag, seated) { move(dt, speed, pose, weight, lag, seated); d.tick(); }, dispose() { end(); for (const m of d.mats) m.dispose(); for (const m of old) { const s = m as THREE.MeshStandardMaterial; if (spec.url) s.map?.dispose(); m.dispose(); } for (const q of own) q.dispose(); } };
  }
  const still0 = createDancePose(), poseA = createDancePose();

  // ---- What they do with themselves.
  const taken = (s: GuestSeat) => guests.some((g) => g.seat === s);
  const goTo = (g: Guest, x: number, z: number) => { g.path = route(g.x, g.z, x, z); g.mode = "walk"; };
  function rise(g: Guest): void { if (!g.seat) return; const s = g.seat; g.seat = null; g.x = s.from[0]; g.z = s.from[1]; }
  function choose(g: Guest, music: boolean): void {
    const free = def.seats.filter((s) => !taken(s) && (!s.keys || !music)); const r = Math.random();
    if (g.body && g.body.hip > 0.5 && free.length && r < 0.4) { const s = free[Math.floor(Math.random() * free.length)]; g.seat = s; goTo(g, s.from[0], s.from[1]); return; }
    if (r < 0.85) { const p = strollTo(Math.random(), Math.random()); goTo(g, p.x, p.z); return; } g.wait = 3 + Math.random() * 5;
  }
  const turn = (g: Guest, to: number, k: number) => { let d = (to - g.yaw) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; g.yaw += d * Math.min(1, k); };
  function live(g: Guest, dt: number, you: { x: number; z: number; seated: boolean }, music: boolean): void {
    const b = g.body!; g.born.value = g.leaving ? Math.max(0, g.born.value - dt * 1.1) : Math.min(1, g.born.value + dt / 1.7); if (g.wave > 0) g.wave = Math.max(0, g.wave - dt);
    const mx = you.x - g.x, mz = you.z - g.z, dy = Math.hypot(mx, mz); let speed = 0;
    if (g.mode === "walk") {
      const p = g.path[0];
      if (!p) { if (g.seat) g.mode = "sit"; else { g.mode = music ? "dance" : "idle"; g.dance = randomDanceId(g.dance); g.wait = 5 + Math.random() * 9; } }
      else {
        const dx = p.x - g.x, dz = p.z - g.z, d = Math.hypot(dx, dz); if (d < 0.09) g.path.shift();
        else { turn(g, Math.atan2(dx, dz), dt * 6); let vx = Math.sin(g.yaw) * 0.35 + (dx / d) * 0.65, vz = Math.cos(g.yaw) * 0.35 + (dz / d) * 0.65; if (dy < 0.75) { vx -= (mx / dy) * 0.9; vz -= (mz / dy) * 0.9; } speed = STROLL; const n = g.path.length > 1 ? { x: g.x + vx * speed * dt, z: g.z + vz * speed * dt } : { x: g.x + vx * Math.min(speed, d * 4) * dt, z: g.z + vz * Math.min(speed, d * 4) * dt }; const q = settleAt(n.x, n.z); const went = Math.hypot(q.x - g.x, q.z - g.z); g.x = q.x; g.z = q.z; g.hello -= dt; if (went < speed * dt * 0.2) { g.wait -= dt; if (g.wait < 0) { g.path = []; g.seat = null; g.wait = 3; } } }
      }
    } else if (g.mode === "sit") {
      if (!g.seat) g.mode = "idle"; else { g.wait -= dt * 0.4; if (g.wait < 0) { if (g.sit > 0 || !music) { g.wait = 0; } } }
      if (g.seat && g.wait <= 0 && !g.seat.keys && !g.held) { const s = g.seat; if (Math.random() < dt * 0.05) { rise(g); g.x = s.from[0]; g.z = s.from[1]; g.mode = "idle"; g.wait = 3 + Math.random() * 4; } }
      if (g.seat?.keys && music && !g.held) { const s = g.seat; rise(g); g.x = s.from[0]; g.z = s.from[1]; g.mode = "dance"; }   // the piano plays itself: everybody up
    } else {
      if (g.held) g.mode = "idle"; else if (music !== (g.mode === "dance")) { g.wait -= dt * 3; if (g.wait < 0 || music) { g.mode = music ? "dance" : "idle"; g.dance = randomDanceId(g.dance); g.wait = 5 + Math.random() * 9; } }
      else { g.wait -= dt; if (g.wait < 0 && g.born.value >= 1) { if (music) { g.dance = randomDanceId(g.dance); g.wait = 7 + Math.random() * 9; } else choose(g, music); } }
      if (dy < 4) turn(g, Math.atan2(mx, mz), dt * 2.4);
      let px = 0, pz = 0; if (dy < 0.8 && !you.seated) { px -= (mx / (dy || 1)) * (0.8 - dy); pz -= (mz / (dy || 1)) * (0.8 - dy); } for (const h of guests) if (h !== g && !(h.seat && h.sit > 0.5)) { const ax = g.x - h.x, az = g.z - h.z, a = Math.hypot(ax, az) || 1; if (a < 0.8) { px += (ax / a) * (0.8 - a) * 0.5; pz += (az / a) * (0.8 - a) * 0.5; } }
      if (px || pz) { const q = settleAt(g.x + px * dt * 3, g.z + pz * dt * 3); speed = Math.hypot(q.x - g.x, q.z - g.z) / Math.max(dt, 1e-4); g.x = q.x; g.z = q.z; }
    }
    const down = g.mode === "sit" && g.seat ? 1 : 0; g.sit += Math.sign(down - g.sit) * Math.min(Math.abs(down - g.sit), dt / 0.9); const e = g.sit * g.sit * (3 - 2 * g.sit); g.speed += (speed - g.speed) * (1 - Math.exp(-dt * 10));
    let x = g.x, z = g.z, y = 0; if (g.seat && g.mode === "sit") { const s = g.seat; turn(g, Math.atan2(s.to[0], s.to[1]), dt * 5); const long = b.hip > 0.68 ? 1 : 0; /* long legs perch further out, so the knees clear the edge */ const f = long * (s.top < 0.6 ? 0.15 : 0.05); x += (s.x + s.to[0] * f - x) * e; z += (s.z + s.to[1] * f - z) * e; y = (s.top + 0.085 * b.tall / 1.66 + long * 0.05 - b.hip) * e; g.x = x; g.z = z; }
    // One pose at a time: seated, waving, or dancing.
    let pose: DancePose | null = null, lag: number | undefined; const want = g.sit > 0 || g.wave > 0 || g.mode === "dance" ? 1 : 0; g.pose += Math.sign(want - g.pose) * Math.min(Math.abs(want - g.pose), dt / 0.35);
    if (g.pose > 0) {
      const now = performance.now(); const d = findDance(g.sit > 0 ? "rest-bench" : g.dance); if (g.sit > 0 || g.mode !== "dance") evalDance(findDance("rest-bench")!, poseA, now); else if (d) { evalDanceGrooved(d, poseA, g.groove, now); lag = d.lag; }
      if (g.sit > 0) { poseA.rootY = 0; if (g.sit < 1) for (const l of [poseA.legL, poseA.legR]) for (const q of [l.upper, l.lower, l.tip]) { q.x *= e; q.y *= e; q.z *= e; } } else if (g.mode !== "dance") { poseA.rootY = 0; for (const l of [poseA.legL, poseA.legR]) for (const q of [l.upper, l.lower, l.tip]) q.x = q.y = q.z = 0; setArm(poseA.armL, 1, 0, 0.12, 0.15); if (!g.wave) setArm(poseA.armR, -1, 0, 0.12, 0.15); }
      if (g.wave > 0) { setArm(poseA.armR, -1, 0.35, 2.3 + Math.sin(g.wave * 11) * 0.22, 0.7); poseA.head.z = 0.1; } pose = poseA;
    }
    b.move(dt, g.speed, pose, g.sit > 0 ? 1 : g.pose, lag, e); g.group.position.set(x, y, z); g.group.rotation.y = g.yaw; g.floor.value = y + (g.sit > 0.5 ? b.hip * 0.35 : 0);
  }
  /** Five soft balls stand in for each body, for the dark it leaves around it. */
  function balls(): void {
    const a = U.uBlob.value as THREE.Vector4[]; let n = 0;
    for (const g of guests) {
      if (!g.body || n + 5 > a.length) continue; const { tall: t } = g.body, k = Math.min(1, g.born.value * 1.3), p = g.group.position, s = Math.sin(g.yaw), c = Math.cos(g.yaw), r = t / 1.66; const at = (side: number, y: number, fwd: number, rad: number) => a[n++].set(p.x + c * side + s * fwd, p.y + y, p.z - s * side + c * fwd, Math.max(rad * k * r, 1e-3));
      if (g.sit > 0.5) { const h = g.body.hip; at(0.09 * r, h - 0.02, 0.22 * r, 0.1); at(-0.09 * r, h - 0.02, 0.22 * r, 0.1); at(0, h, 0, 0.17); at(0, h + 0.3 * r, 0, 0.18); at(0, h + 0.65 * r, 0, 0.16); }
      else { at(0.1 * r, 0.05 * r, 0.03, 0.095); at(-0.1 * r, 0.05 * r, 0.03, 0.095); at(0, t * 0.27, 0, 0.13); at(0, t * 0.5, 0, 0.18); at(0, t * 0.82, 0, 0.17); }
    }
    U.uBlobs.value = n;
  }
  const drop = (g: Guest) => { g.dead = true; const i = guests.indexOf(g); if (i >= 0) guests.splice(i, 1); scene.remove(g.group); g.body?.dispose(); g.body = null; o.onChange(); };

  return {
    get full() { return guests.filter((g) => !g.leaving).length >= o.max; }, get here() { return guests.some((g) => g.body); },
    add(id, you) {
      if (guests.filter((g) => !g.leaving).length >= o.max || gone) return false; const spec = findCharacter(id); const p = placeFor(you.x, you.z, you.yaw, guests); const key = ++keys;
      const g: Guest = { key, spec, group: new THREE.Group(), body: null, dead: false, groove: makeGroove(key + 3), x: p.x, z: p.z, y: 0, yaw: Math.atan2(you.x - p.x, you.z - p.z), speed: 0, born: { value: 0 }, floor: { value: 0 }, leaving: false, mode: "idle", wait: 7 + Math.random() * 6, path: [], seat: null, sit: 0, dance: "", pose: 0, wave: 0, hello: 0, held: false };
      g.group.name = `guest-${spec.id}`; guests.push(g); o.onChange();
      void make(g).then((b) => { if (gone || g.dead) { b.dispose(); return; } g.body = b; g.group.add(b.object); scene.add(g.group); g.wave = 2.6; o.onChange(); }).catch((e) => { if (!g.dead) { console.error("[lounge] guest", id, e); drop(g); } }); return true;
    },
    remove(key) { const g = guests.find((q) => q.key === key); if (!g) return; if (!g.body) drop(g); else { g.leaving = true; o.onChange(); } }, clearAll() { for (const g of [...guests]) if (g.body) g.leaving = true; else drop(g); o.onChange(); },
    list: () => guests.filter((g) => !g.leaving).map((g) => ({ key: g.key, id: g.spec.id, label: g.spec.label, ready: !!g.body })),
    near(x, z, yaw) { let best: Guest | null = null, top = 0.6; for (const g of guests) { if (!g.body || g.leaving) continue; const dx = g.x - x, dz = g.z - z, d = Math.hypot(dx, dz); if (d > 1.9) continue; const c = (dx * -Math.cos(yaw) + dz * -Math.sin(yaw)) / (d || 1); if (c - d * 0.1 > top) { top = c - d * 0.1; best = g; } } return best && { key: best.key, label: best.spec.label }; },
    talk(key) {
      for (const g of guests) g.held = g.key === key; const g = guests.find((q) => q.key === key); if (!g?.body) return null; g.wave = 2.2;
      if (g.mode === "walk") { g.path = []; g.seat = null; } if (g.mode !== "sit") { g.mode = "idle"; g.wait = 6; } return { id: g.spec.id, label: g.spec.label, hello: hellos[talk++ % hellos.length] };
    },
    where(key) { const g = guests.find((q) => q.key === key); return g?.body && !g.leaving ? { x: g.group.position.x, y: g.group.position.y + g.body.tall * 0.86, z: g.group.position.z } : null; },
    update(dt, you, music) { for (const g of [...guests]) { if (!g.body) continue; live(g, dt, you, music); if (g.leaving && g.born.value <= 0) drop(g); } balls(); },
    shade() { const mask = renderer.getRenderTarget(); scene.overrideMaterial = depth; renderer.setRenderTarget(seen); renderer.setClearColor(0xffffff, 1); renderer.clear(); renderer.render(scene, sun); scene.overrideMaterial = null; renderer.setClearColor(0, 0); renderer.setRenderTarget(mask); },
    place(key, x, z, yaw) { const g = guests.find((q) => q.key === key); if (g) { g.x = x; g.z = z; g.yaw = yaw; g.seat = null; g.sit = 0; g.mode = "idle"; g.wait = 1e6; g.path = []; } },
    seatIn(key, seat) { const g = guests.find((q) => q.key === key), s = def.seats.find((q) => q.id === seat); if (g && s) { g.seat = s; g.x = s.from[0]; g.z = s.from[1]; g.mode = "sit"; g.path = []; g.wait = 1e6; } },
    dispose() { gone = true; for (const g of [...guests]) drop(g); depth.dispose(); seen.depthTexture?.dispose(); seen.dispose(); white.dispose(); },
  };
}
