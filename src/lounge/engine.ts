/**
 * A photoreal room, running: loads it, mixes its light for the evening,
 * draws it through a camera, and lets you walk about in it.
 *
 * A frame is: the room mirrored in the floor (half size), the room itself
 * (half float, multisampled), the settling pass while you stand still, bloom,
 * and the lens. The light is mixed only when the evening changes.
 */
import { findPiece, type PieceId } from "@/mystery/firstDrawing";
import * as THREE from "three";
import { loadRoom, LOOKS, type Mat, type RoomData } from "./room";
import { BLEND_FRAG, COMMON, DOWN_FRAG, FLAT_VERT, GLASS_FRAG, LENS_FRAG, OUTSIDE_VERT, PANE_FRAG, ROOM_DEPTH_FRAG, SETTLE_FRAG, SURFACE_FRAG, SURFACE_VERT, UP_FRAG, forRoom } from "./shaders";
import { facing, yawTo, type Spot } from "./nav";
import { nextHour, type DeskInfo, type Live, type RoomDef, type Shared, type Weights } from "./def";
import { createLoungeAudio, type LoungeAudio } from "./audio";
import { createDoor, WALK_OUT, wayOutAt, type Door } from "./door";
import { floodDaylight } from "./daylight";
import { BEFORE, INSIDE, roomFov, type Pose } from "./crossing";
import type { RoomFrame, RoomLink } from "./threshold";
import { createVr, isStandalone, vrReady, type Vr } from "./vr";
import { createGuests, sunCamera, type GuestInfo, type Guests } from "./guests";

export interface LoungeHud { spot: { id: string; verb: string } | null; seated: boolean; cinema: boolean; playing: boolean; blue: number; lamp: number; line: string | null; guests: GuestInfo[]; full: boolean; /** Who you are talking to. */ talk: { key: number; id: string; label: string; hello: string } | null; /** The map on the table. */ desk: DeskInfo | null; /** A headset is here, and whether it is on. */ vr: "no" | "can" | "on" }
export interface LoungeOptions {
  /** Which room (lounge.ts is the Owner's Lounge). */
  def: RoomDef;
  container: HTMLElement; phone: boolean;
  /** -1 is noon (where the room has one), 0 golden hour, 1 the blue hour. */
  blue: number;
  onProgress(f: number): void; onReady(): void; onHud(h: LoungeHud): void; /** Through a door, to another room or (nothing given) out. */ onDoor(to?: string): void; /** To a place in Vibe City, from inside a headset. */ onTravel?(spawn: string): void; onError(e: unknown): void;
  /** Opened over another world: take the keyboard before it does. */
  swallowKeys?: boolean;
  /** Built for somebody still outside: draws nothing until it is driven (threshold.ts). */
  wait?: boolean;
  /** Somebody else walks you out through the door, from here. */
  walkOut?(from: Pose): boolean;
  /** Reference stills: no grain, no arriving shot. */
  bare?: boolean;
}
export interface Lounge {
  /** For whoever walks you through the door. */ link: RoomLink;
  dispose(): void; act(): void; /** Open the door and walk out on deck; `onDoor` comes when you are through. `quickly` skips the walk. */ goOut(quickly?: boolean): void; stick(x: number, y: number): void; setBlue(t: number): void; setLamp(k: number): void; cinema(on: boolean): void; stand(): void; pause(on: boolean): void; invite(id: string): boolean; sendHome(key: number): void; allHome(): void; hush(): void;
  /** The map: open or shut it, find a place on it, show all of it, closer or further. */ desk(on: boolean): void; deskGo(id: string): void; deskHome(): void; deskZoom(f: number): void;
  /** Puts the headset on, or takes it off. Must come from a press. */ vr(): void;
}
/** Quality rungs, best first. The first few seconds pick one for the machine. */
const RUNGS = [
  { px: 2, samples: 4, mirror: 0.5, settle: true }, { px: 1.5, samples: 4, mirror: 0.5, settle: true }, { px: 1.15, samples: 4, mirror: 0.35, settle: true },
  { px: 1, samples: 2, mirror: 0.25, settle: false }, { px: 0.8, samples: 0, mirror: 0, settle: false },
];
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => t * t * (3 - 2 * t);
/** Rough average of each roughness picture, so the pictures vary the number and do not replace it. */
const RM: Record<string, number> = { brass_r: 0.27, iron_r: 0.477, leather_r: 0.392, oak_r: 0.437, smudge_r: 0.435, travertine_r: 0.452, walnut_r: 0.417 };

export function createLounge(o: LoungeOptions): Lounge {
  const { container, def } = o; const phone = o.phone || isStandalone(); const { eye: EYE, walk: WALK, start: START, shots: SHOTS, spots: SPOTS } = def; const { settleAt, clear, nearSpot } = def.nav; const SURFACE = forRoom(SURFACE_FRAG, def), GLASS = forRoom(GLASS_FRAG, def), PANE = forRoom(PANE_FRAG, def);
  const canvas = document.createElement("canvas"); canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;outline:none"; container.appendChild(canvas); const overlay = document.createElement("div"); overlay.style.cssText = "position:absolute;inset:0;pointer-events:none"; container.appendChild(overlay);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, stencil: false, depth: false, powerPreference: "high-performance" });
  renderer.autoClear = false; renderer.info.autoReset = false; renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const gl = renderer.getContext(); const abort = new AbortController(); let dead = false;
  const trash: { dispose(): void }[] = [renderer];
  const HALF = THREE.HalfFloatType;

  // ---- What every shader shares.
  const blank = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1); blank.needsUpdate = true; trash.push(blank);
  const U: Shared = {
    tProbes: { value: blank as THREE.Texture }, uLevel: { value: Array.from({ length: 7 }, () => new THREE.Vector4()) }, uAtlas: { value: new THREE.Vector4() },
    uProbeAt: { value: def.probes.map((p) => new THREE.Vector3(...p)) },
    uSun: { value: new THREE.Vector3(...def.sun) }, uSunE: { value: new THREE.Vector3() }, uTime: { value: 0 }, uEye: { value: new THREE.Vector3() }, uFrame: { value: 0 },
    tFloor: { value: blank as THREE.Texture }, uFloorM: { value: new THREE.Matrix4() }, uFloorSize: { value: new THREE.Vector2(1, 1) }, uDip: { value: new Float32Array(88) },
    tPeople: { value: blank as THREE.Texture }, uSunM: { value: new THREE.Matrix4() }, uSunBox: { value: new THREE.Vector4(1 / def.sunBox.w, 1 / def.sunBox.h, def.sunBox.d, 0) }, uBlobs: { value: 0 }, uBlob: { value: Array.from({ length: 30 }, () => new THREE.Vector4()) },
    uHolo: { value: new THREE.Vector4() }, uDoor: { value: new THREE.Vector4(0, 0, 0, 1) }, uDoorAt: { value: new THREE.Vector4() }, ...def.uniforms(blank),
  };

  // ---- The camera's own passes.
  const flat = new THREE.Scene(); const flatCam = new THREE.Camera(); const quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))); quad.frustumCulled = false; flat.add(quad); trash.push(quad.geometry);
  const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) => { const m = new THREE.ShaderMaterial({ vertexShader: FLAT_VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending }); trash.push(m); return m; };
  const blit = (m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) => { quad.material = m; renderer.setRenderTarget(to); renderer.render(flat, flatCam); };
  const blend = pass(BLEND_FRAG, { t0: { value: null }, t1: { value: null }, t2: { value: null }, r0: { value: new THREE.Vector2() }, r1: { value: new THREE.Vector2() }, r2: { value: new THREE.Vector2() }, w: { value: new THREE.Vector3() }, tint: { value: new THREE.Vector3(1, 1, 1) }, px: { value: new THREE.Vector2() }, uPlain: { value: 0 } });
  const down = pass(DOWN_FRAG, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
  const up = pass(UP_FRAG, { t: { value: null }, big: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 0.6 } });
  const settle = pass(SETTLE_FRAG, { now: { value: null }, before: { value: null }, k: { value: 1 }, uAlive: { value: 0 }, px: { value: new THREE.Vector2() } });
  const lens = pass(LENS_FRAG, { t: { value: null }, glow: { value: null }, size: { value: new THREE.Vector2() }, uExposure: { value: 1 }, uTime: U.uTime, uGrain: { value: o.bare ? 0 : 0.016 }, uFade: { value: o.bare ? 1 : 0 }, uBloom: { value: 0.055 }, uVig: { value: 1 }, tFilm: { value: null }, uCut: { value: 0 }, uShow: { value: o.wait ? 0 : 1 }, uRay: { value: new THREE.Matrix3() }, uFrom: { value: new THREE.Vector3() }, uDoorAt: U.uDoorAt });

  // ---- Sizes and targets.
  let rung = phone ? 2 : Math.min(window.devicePixelRatio, 2) > 1.4 ? 1 : 2; const fixed = new URLSearchParams(location.search).get("lq"); if (fixed) rung = Math.max(0, Math.min(RUNGS.length - 1, +fixed));
  let W = 1, H = 1; let main: THREE.WebGLRenderTarget | null = null, mirror: THREE.WebGLRenderTarget | null = null; let hist: THREE.WebGLRenderTarget[] = [], blooms: THREE.WebGLRenderTarget[] = [], ups: THREE.WebGLRenderTarget[] = [];
  const rt = (w: number, h: number, x: THREE.RenderTargetOptions = {}) => new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: HALF, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, ...x });
  const freeTargets = () => { for (const t of [main, mirror, ...hist, ...blooms, ...ups]) t?.dispose(); main = mirror = null; hist = []; blooms = []; ups = []; };
  let eyes: { w: number; h: number; samples: number } | null = null;
  const size = () => {
    if (eyes) { W = eyes.w; H = eyes.h; freeTargets(); main = rt(W, H, { depthBuffer: true, samples: eyes.samples }); glowTargets(4); mirrored(false); return; }
    const r = RUNGS[rung]; const w = container.clientWidth || 2, h = container.clientHeight || 2; const px = Math.min(r.px, Math.max(1, window.devicePixelRatio) * (r.px < 1 ? r.px : 1), Math.sqrt(3.9e6 / (w * h)));
    W = Math.max(2, Math.round(w * px)); H = Math.max(2, Math.round(h * px)); renderer.setPixelRatio(1); renderer.setSize(W, H, false); freeTargets();
    main = rt(W, H, { depthBuffer: true, samples: r.samples });
    if (r.mirror) { mirror = rt(W * r.mirror, H * r.mirror, { depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); U.tFloor.value = mirror.texture; U.uFloorSize.value.set(mirror.width, mirror.height); }
    if (r.settle) hist = [rt(W, H), rt(W, H)];
    glowTargets(5); cam.aspect = w / h; still = 0; mirrored(!!r.mirror);
  };
  const glowTargets = (n: number) => { for (let i = 0, a = W >> 1, b = H >> 1; i < n && a > 4 && b > 4; i++, a >>= 1, b >>= 1) { blooms.push(rt(a, b)); ups.push(rt(a, b)); } };
  const mirrored = (p: boolean) => { for (const m of floorMats) { if (!!m.defines.PLANAR !== p) { if (p) m.defines.PLANAR = 1; else delete m.defines.PLANAR; m.needsUpdate = true; } }
  };

  // ---- The room.
  const scene = new THREE.Scene(); scene.matrixAutoUpdate = false; const cam = new THREE.PerspectiveCamera(52, 1, 0.03, 100); const under = new THREE.PerspectiveCamera();
  const floorMats: THREE.ShaderMaterial[] = []; const hideInFloor: THREE.Object3D[] = []; const glows: { u: THREE.Vector4; k: number; p: number }[] = [];
  let data: RoomData | null = null; const maps: Record<string, THREE.WebGLRenderTarget> = {}; let sheer: THREE.IUniform<number> = { value: 1 };
  const outside = new THREE.ShaderMaterial({ vertexShader: OUTSIDE_VERT, fragmentShader: forRoom(COMMON, def) + "varying vec3 vD;\n" + def.outside, side: THREE.BackSide, depthWrite: false, uniforms: { ...U } }); trash.push(outside);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), outside); dome.frustumCulled = false; dome.renderOrder = 1; scene.add(dome); trash.push(dome.geometry);
  const over = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;

  function surface(name: string, m: Mat, atlas: string, tint: boolean): THREE.ShaderMaterial {
    const t = data!.tex; const d: Record<string, number> = {}; const lm = atlas !== "none" && maps[atlas];
    if (m.tex) d.COLORMAP = 1; if (m.nrm) d.NORMALMAP = 1; if (m.rmap) d.ROUGHMAP = 1; if (lm) d.LIGHTMAP = 1; if (tint) d.TINT = 1; if (m.fuzz) d.FUZZ = 1; if (m.coat) d.COAT = 1; if (m.alpha) { d.SHEER = 1; d.SWAY = 1; } if (m.glow === 1) d.SHADEGLOW = 1; if (m.glow === 5) d.SCREEN = 1; if (name.startsWith("key")) d.KEYS = 1; if (def.dapple) d.DAPPLE = 1;
    const nt = m.ntile ? [1 / m.ntile[0], 1 / m.ntile[1]] : m.tile; const glow = new THREE.Vector4(); if (m.glow) glows.push({ u: glow, k: m.glow, p: m.power ?? 1 });
    const mat = new THREE.ShaderMaterial({
      vertexShader: SURFACE_VERT, fragmentShader: SURFACE, defines: d, side: m.thin || def.twoSided.includes(name) ? THREE.DoubleSide : THREE.FrontSide,
      uniforms: {
        ...U, uColor: { value: new THREE.Vector3(...m.color) }, uRough: { value: m.rough }, uMetal: { value: m.metal }, uCoat: { value: m.coat ?? 0 }, uFuzz: { value: m.fuzz ?? 0 }, uNs: { value: m.ns }, uAlpha: { value: m.alpha ?? 1 }, uRm: { value: m.rmap ? 1 / (RM[m.rmap] ?? 0.5) : 1 },
        uGlow: { value: glow }, tC: { value: m.tex ? t[m.tex] : blank }, tN: { value: m.nrm ? t[m.nrm] : blank }, tR: { value: m.rmap ? t[m.rmap] : blank }, tLm: { value: lm ? lm.texture : blank }, uLmSize: { value: lm ? lm.width : 1 }, uTile: { value: new THREE.Vector2(...m.tile) }, uNTile: { value: new THREE.Vector2(nt[0], nt[1]) }, uSway: { value: 1 },
      },
      ...(m.alpha ? { ...over, blendSrc: THREE.SrcAlphaFactor } : { blending: THREE.NoBlending }),
    }); trash.push(mat); return mat;
  }
  const PLACE = (mat: THREE.ShaderMaterial, p: number[], u: number[]) => { mat.uniforms.uP0 = { value: new THREE.Vector3(p[0], p[1], p[2]) }; mat.uniforms.uPd = { value: new THREE.Vector3(p[3], p[4], p[5]) }; mat.uniforms.uU0 = { value: new THREE.Vector2(u[0], u[1]) }; mat.uniforms.uUd = { value: new THREE.Vector2(u[2], u[3]) }; };

  /** Which of the 88 keys each corner belongs to, so the piano can play itself. */
  function findKeys(g: THREE.BufferGeometry, p: number[], black: boolean): void {
    const pos = g.attributes.position, ix = g.index!.array; const par = Int32Array.from({ length: pos.count }, (_, i) => i); const root = (i: number) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
    for (let i = 0; i < ix.length; i += 3) { const a = root(ix[i]); par[root(ix[i + 1])] = a; par[root(ix[i + 2])] = a; }
    const P = (i: number) => [p[0] + pos.getX(i) * p[3], p[2] + pos.getZ(i) * p[5]]; const c = new Map<number, number[]>();
    for (let i = 0; i < pos.count; i++) { const r = root(i); const q = P(i); const e = c.get(r); if (e) { e[0] += q[0]; e[1] += q[1]; e[2]++; } else c.set(r, [q[0], q[1], 1]); }
    // Pieces of one key (a white key can be more than one box) share a place along the keyboard.
    const mid = [...c].map(([r, [x, z, n]]) => ({ r, x: x / n, z: z / n })); const far = mid.reduce((a, b) => (Math.hypot(b.x - mid[0].x, b.z - mid[0].z) > Math.hypot(a.x - mid[0].x, a.z - mid[0].z) ? b : a), mid[0]); const end = mid.reduce((a, b) => (Math.hypot(b.x - far.x, b.z - far.z) > Math.hypot(a.x - far.x, a.z - far.z) ? b : a), far);
    let dx = end.x - far.x, dz = end.z - far.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; if (dz < 0) { dx = -dx; dz = -dz; }   // sitting at it, facing the lid
    const s = mid.map((m) => ({ r: m.r, s: m.x * dx + m.z * dz })).sort((a, b) => a.s - b.s); const n = black ? 36 : 52; const lo = s[0].s, step = (s[s.length - 1].s - lo) / (n - 1); const slot = new Map<number, number>();
    const whites: number[] = [], blacks: number[] = []; for (let k = 0; k < 88; k++) ([1, 4, 6, 9, 11].includes(k % 12) ? blacks : whites).push(k);
    if (black && s.length === 36) s.forEach((e, i) => slot.set(e.r, blacks[i])); else for (const e of s) slot.set(e.r, (black ? blacks : whites)[Math.max(0, Math.min(n - 1, Math.round((e.s - lo) / (step || 1))))]);
    const a = new Float32Array(pos.count); for (let i = 0; i < pos.count; i++) a[i] = slot.get(root(i)) ?? -1; g.setAttribute("dip", new THREE.BufferAttribute(a, 1));
  }

  function build(d: RoomData): void {
    data = d; const n = phone ? 1024 : 2048; const L = d.light;
    for (const a of ["shell", "things"]) { maps[a] = rt(n, n, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); trash.push(maps[a]); }
    const k = phone ? 0.5 : 1; maps.probes = rt(L.probeW * k, L.probeH * k); trash.push(maps.probes); maps.air = rt(def.air.n[0] * 6, def.air.n[1] * def.air.n[2]); trash.push(maps.air); U.tProbes.value = maps.probes.texture; U.uAtlas.value.set(L.probeW, L.probeH, L.pad, 1);
    L.levels.forEach(([w, r, y], i) => U.uLevel.value[i].set(w, w / 2, y, r));
    def.bind?.(U, d); lens.uniforms.tFilm.value = d.tex.film;
    for (const { piece, geo } of d.pieces) {
      trash.push(geo); const m = d.mats[piece.mat]; const add = (mat: THREE.ShaderMaterial, order: number) => { PLACE(mat, piece.p, piece.u); const o3 = new THREE.Mesh(geo, mat); o3.frustumCulled = false; o3.matrixAutoUpdate = false; o3.renderOrder = order; o3.name = piece.name; scene.add(o3); return o3; };
      if (piece.name.startsWith("window")) { const mat = new THREE.ShaderMaterial({ vertexShader: SURFACE_VERT, fragmentShader: PANE, uniforms: { ...U, uSway: { value: 0 } }, side: THREE.DoubleSide, ...over }); trash.push(mat); hideInFloor.push(add(mat, 2)); continue; }
      if (m.kind === "glass") {
        const deep = piece.mat === "glass" ? 0.6 : piece.mat === "ice" ? 0.5 : piece.mat === "amber" ? 1 : piece.mat === "jar" ? 0.25 : 0.8;
        for (const back of phone ? [0] : [1, 0]) { const mat = new THREE.ShaderMaterial({ vertexShader: SURFACE_VERT, fragmentShader: GLASS, side: back ? THREE.BackSide : THREE.FrontSide, uniforms: { ...U, uSway: { value: 0 }, uColor: { value: new THREE.Vector3(...m.color) }, uRough: { value: m.rough }, uIor: { value: m.ior ?? 1.5 }, uThick: { value: deep }, uBack: { value: back } }, ...over }); trash.push(mat); const g3 = add(mat, (piece.mat === "amber" || piece.mat === "ice" ? 4 : 5) + (back ? 0 : 0.5)); if (back) hideInFloor.push(g3); }
        continue;
      }
      if (def.wayOut && (piece.name === "walnut" || piece.name === "brass")) (door ??= createDoor(def.wayOut, def, scene, U)).take(piece, geo, () => surface(piece.name, m, piece.atlas, !!piece.c));
      if (piece.key) findKeys(geo, piece.p, piece.name === "keyblack");
      const mat = surface(piece.name, m, piece.atlas, !!piece.c); const o3 = add(mat, m.alpha ? 3 : 0); if (m.alpha) sheer = mat.uniforms.uSway as THREE.IUniform<number>;
      if (piece.name === "floor") floorMats.push(mat); if (def.notInFloor.includes(piece.name)) hideInFloor.push(o3);
    }
    door?.hang(); live = def.live?.({ scene, U, renderer, data: d, phone, hideInFloor, def, overlay, lines: () => (eyes ? H * 0.42 : H) }) ?? null; guests = createGuests({ def, renderer, scene, U, air: () => maps.air.texture, room: tRoom, max: phone ? 3 : 6, shadow: phone ? [1024, 384] : [2048, 768], onChange: () => { still = 0; hud(); } });
  }

  // ---- Company. The room's own shadow picture is taken once, when somebody first comes in.
  let door: Door | null = null; let live: Live | null = null; let guests: Guests | null = null; const tRoom: THREE.IUniform<THREE.Texture> = { value: blank }; let roomShade: THREE.WebGLRenderTarget | null = null;
  function shadeRoom(): void {
    if (roomShade || !data) return; const [w, h] = phone ? [1536, 576] : [3072, 1152]; const c = sunCamera(def); U.uSunM.value.copy(bias).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    roomShade = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) }); const only = new THREE.Scene(); const mats: THREE.ShaderMaterial[] = [];
    for (const { piece, geo } of data.pieces) { const m = data.mats[piece.mat]; if (piece.name.startsWith("window") || m.kind === "glass" || m.alpha || piece.name === "deck") continue; const mat = new THREE.ShaderMaterial({ vertexShader: SURFACE_VERT, fragmentShader: ROOM_DEPTH_FRAG, side: THREE.DoubleSide, uniforms: { uTime: U.uTime, uSway: { value: 0 } } }); PLACE(mat, piece.p, piece.u); mats.push(mat); const o3 = new THREE.Mesh(geo, mat); o3.frustumCulled = false; only.add(o3); }
    renderer.setRenderTarget(roomShade); renderer.setClearColor(0xffffff, 1); renderer.clear(); renderer.render(only, c); renderer.setClearColor(0, 0); renderer.setRenderTarget(null); for (const m of mats) m.dispose(); tRoom.value = roomShade.depthTexture!;
  }
  const invite = (id: string) => { if (!guests) return false; shadeRoom(); return guests.add(id, at); };

  // ---- The map on the table takes the camera and the hands while it is open, and draws the evening in round it.
  let from: { x: number; z: number; yaw: number; pitch: number; blue: number; lamp: number; back: number } | null = null; let was: { blue: number; lamp: number } | null = null; const deskOpen = () => !!live?.desk?.open;
  function setDesk(on: boolean): void {
    const d = live?.desk; if (!d || d.open === on) return; d.set(on); if (vr?.on) { sound().desk(on ? "open" : "shut"); if (on) { was = { blue: wantBlue, lamp: wantLamp }; wantBlue = 1; wantLamp = Math.min(wantLamp, 0.3); } else if (was) { wantBlue = was.blue; wantLamp = was.lamp; was = null; } hud(); return; } sound().desk(on ? "open" : "shut"); keys.clear(); fingers.clear();
    if (on) { film = null; hush(); if (seat) stand(); walkTo = null; vel.x = vel.z = 0; if (!from) from = { x: at.x, z: at.z, yaw: at.yaw, pitch: Math.max(-0.2, at.pitch), blue: wantBlue, lamp: wantLamp, back: 0 }; from.back = 0; wantBlue = 1; wantLamp = Math.min(wantLamp, 0.3); }
    else if (from) { from.back = 1e-3; if (wantBlue === 1) wantBlue = from.blue; if (wantLamp <= 0.3) wantLamp = from.lamp; } hud();
  }
  // ---- The evening.
  let blue = def.noon ? o.blue : Math.max(0, o.blue), wantBlue = blue, lamp = 1, wantLamp = 1, mixed = "";
  function mixLight(force = false): void {
    if (!data) return; const w = def.mix(blue, lamp); const key = `${w.golden.toFixed(4)} ${w.blue.toFixed(3)} ${w.lamps.toFixed(3)}`; if (key === mixed && !force) return; mixed = key; still = 0;
    const range = (n: string) => data!.light[n] as [number, number]; const b = blend.uniforms;
    for (const [a, out] of [["lm_shell", maps.shell], ["lm_things", maps.things], ["probes", maps.probes], ["air", maps.air]] as const) {
      LOOKS.forEach((l, i) => { const n = `${a}_${l}`; b[`t${i}`].value = data!.tex[n]; b[`r${i}`].value.fromArray(range(n)); }); b.px.value.set(1 / out.width, 1 / out.height); b.uPlain.value = a === "probes" || a === "air" ? 1 : 0;
      const e = 1; b.tint.value.fromArray(w.tint ?? [1, 1, 1]); b.w.value.set(w.golden * e, w.blue * e, w.lamps * e); blit(blend, out);
    }
    U.uSunE.value.fromArray(def.sunE).multiplyScalar(w.golden); def.evening?.(U, w, blue, data);
  }
  function glowNow(t: number): void {
    const all = def.mix(blue, lamp), w = all.lamps, scr = def.screens?.(all) ?? 1; const fl = 0.86 + 0.09 * Math.sin(t * 11.3) + 0.06 * Math.sin(t * 17.9 + 1.3) + 0.05 * Math.sin(t * 5.1);
    for (const { u, k, p } of glows) { if (k === 5) { u.set(0, 0, 0, p * scr); continue; } const e = w * (k === 2 ? 1.1 : k === 3 ? 0.9 : k === 4 ? 4 * fl : 0); u.set(e, e * (k === 4 ? 0.5 : 0.66), e * (k === 4 ? 0.16 : 0.36), k === 1 ? w * 0.16 : 0); }
  }

  // ---- You.
  const at = { x: START.x, y: EYE, z: START.z, yaw: phone ? START.yaw - 0.16 : START.yaw, pitch: START.pitch }; const vel = { x: 0, z: 0 }; const look = { yaw: at.yaw, pitch: at.pitch }; let bob = 0, bobK = 0;
  const keys = new Set<string>(); const stick = { x: 0, y: 0 }; let seat: Spot | null = null, spot: Spot | null = null, walkTo: { x: number; z: number; then?: Spot } | null = null; let friend: { key: number; label: string } | null = null; let talk: LoungeHud["talk"] = null; const hush = () => { if (!talk) return; talk = null; guests?.talk(null); hud(); }; let line: string | null = null, lineUntil = 0; const said: Record<string, number> = {};
  let film: { i: number; t: number } | null = null; let arrive = o.bare ? 1 : 0; let paused = false; let still = 0; let fov = 52;
  let audio: LoungeAudio | null = null; const sound = () => (audio ??= createLoungeAudio(def.music));
  let hudKey = "";
  const hud = () => { const h: LoungeHud = { spot: deskOpen() ? null : friend && !film && !seat ? { id: "guest", verb: `Talk to ${friend.label}` } : spot && !film && !seat ? { id: spot.id, verb: (spot.kind === "piano" && audio?.playing() && spot.shut) || spot.verb } : null, seated: !!seat, cinema: !!film, playing: !!audio?.playing(), blue: wantBlue, lamp: wantLamp, line, guests: guests?.list() ?? [], full: !!guests?.full, talk, desk: live?.desk?.info() ?? null, vr: vr?.on ? "on" : canVr ? "can" : "no" }; const k = JSON.stringify(h); if (k !== hudKey) { hudKey = k; o.onHud(h); } };
  const say = (s: string) => { line = s; lineUntil = performance.now() + 2600 + s.length * 55; };
  const stand = () => { if (!seat) return; const p = settleAt(seat.x, seat.z); at.x = lerp(at.x, p.x, 1); at.z = p.z; seat = null; };
  function act(): void {
    if (out) return; if (deskOpen()) { setDesk(false); return; } if (from) return; if (film) { film = null; return; } if (seat) { stand(); return; } if (talk) return; if (friend) { const t = guests?.talk(friend.key); if (t) { talk = { key: friend.key, ...t }; line = null; hud(); } return; } if (!spot) return; const s = spot;
    if (s.kind === "door") { if (s.to) o.onDoor(s.to); else goOut(); return; }
    if (s.kind === "desk") { setDesk(true); return; }
    if (s.kind === "piano") { sound().toggle(); return; } if (s.sound) sound()[s.sound]();
    if (s.kind === "sit") { seat = s; walkTo = null; if (s.seat) look.yaw = near(at.yaw, s.seat.yaw), look.pitch = -0.02; return; }
    if (s.kind === "bar") { const i = (said.bar = (said.bar ?? -1) + 1); const L = def.barLines ?? s.lines ?? []; if (L.length) say(L[i % L.length]); sound().ice(); return; }
    // A piece of the First Drawing, hidden here (src/mystery): found once, then the spot is itself again.
    if (s.piece && findPiece(s.piece as PieceId)) { if (s.pieceLine) say(s.pieceLine); return; }
    if (s.lines) { const i = (said[s.id] = (said[s.id] ?? -1) + 1); say(s.lines[i % s.lines.length]); }
  }
  // ---- Out on deck: a hand on the lever, the evening comes in, and you walk into it.
  let out: { t: number; x: number; z: number; y: number; yaw: number; pitch: number; fov: number; did: number } | null = null; let glare = 0, dimEyes = 0, gone = false;
  /** Somebody else has the eye: the room draws when it is told to, and `shutting` swings the door to once you are in. */
  let waiting = !!o.wait, shutting = 0, fresh = true, driven: RoomFrame | null = null;
  function goOut(quickly = false): void {
    if (out || gone) return; const quick = quickly || !door || vrOn() || matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (quick) { gone = true; if (vrOn() || o.bare) { o.onDoor(); return; } floodDaylight(380, blue); window.setTimeout(() => { if (!dead) o.onDoor(); }, 400); return; }
    if (o.walkOut && deskOpen()) setDesk(false);
    if (o.walkOut?.({ x: at.x, y: at.y, z: at.z, yaw: at.yaw, pitch: at.pitch, fov })) { gone = true; waiting = true; hush(); film = null; seat = null; walkTo = null; from = null; keys.clear(); line = null; arrive = 1; shutting = 0; hud(); return; }
    if (deskOpen()) setDesk(false); hush(); film = null; seat = null; walkTo = null; from = null; keys.clear(); vel.x = vel.z = 0; line = null; stick.x = stick.y = 0;
    out = { t: 0, x: at.x, z: at.z, y: at.y, yaw: at.yaw, pitch: at.pitch, fov, did: 0 }; sound().door(); hud();
  }
  function leaving(dt: number): void {
    const e = out!, way = def.wayOut!; e.t += dt; const w = wayOutAt(e.t); const k = ease(Math.min(1, e.t / 1.1)); door!.set(w.open, w.lever);
    at.x = lerp(lerp(e.x, way.stand.x, k), way.x + 0.35, w.walk); at.z = lerp(e.z, way.stand.z, k); at.y = lerp(e.y, EYE, k); at.yaw = look.yaw = lerp(e.yaw, near(e.yaw, yawTo(0, 0, 1, 0)), k); at.pitch = look.pitch = lerp(e.pitch, -0.1, k) + 0.1 * w.walk; fov = lerp(e.fov, cam.aspect < 1 ? 70 : 60, k); dimEyes = 0.9 * k * (1 - w.open);
    bob += w.walk > 0 && w.walk < 1 ? dt * 6.2 : 0; bobK = Math.min(1, w.walk * 4) * 0.8; glare = w.glare; const m = def.mix(blue, 0); doorGlow(m);
    if (e.did < 1 && e.t >= WALK_OUT.flood) { e.did = 1; if (!o.bare) floodDaylight((WALK_OUT.end - WALK_OUT.flood) * 1000, blue); }
    if (e.did < 2 && e.t >= WALK_OUT.end) { e.did = 2; o.onDoor(); }
  }
  /** What comes in through the open door at this hour. */
  function doorGlow(m: Weights): void { const k = Math.max(0, -blue) * 5; U.uDoor.value.x = m.golden * 15 + (k ? k * 0.95 : m.blue * 0.32); U.uDoor.value.y = m.golden * 11 + (k || m.blue * 0.46); U.uDoor.value.z = m.golden * 7.5 + (k ? k * 1.05 : m.blue * 0.72); }
  const near = (from: number, to: number) => { let d = (to - from) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return from + d; };
  function dim(dt: number, quick: boolean): void { blue += Math.sign(wantBlue - blue) * Math.min(Math.abs(wantBlue - blue), dt / (quick ? 2.6 : 7)); lamp += Math.sign(wantLamp - lamp) * Math.min(Math.abs(wantLamp - lamp), dt / 0.9); }
  function step(dt: number, t: number): boolean {
    const p0 = [at.x, at.y, at.z, at.yaw, at.pitch, fov]; if (line && performance.now() > lineUntil) line = null;
    dim(dt, !!from); if (shutting > 0) { shutting = Math.max(0, shutting - dt / 1.5); door?.set(ease(shutting), 0); doorGlow(def.mix(blue, 0)); lens.uniforms.uVig.value = 1 - shutting; still = 0; if (!shutting) sound().shut(); }
    if (out) { leaving(dt); still = 0; spot = null; friend = null; return true; }
    if (film) {
      const s = SHOTS[film.i]; film.t += dt / s.s; if (film.t >= 1) { film = { i: (film.i + 1) % SHOTS.length, t: 0 }; return true; }
      const k = lerp(film.t, ease(film.t), 0.5); const e = s.a.map((v, i) => lerp(v, s.b[i], k)), g = s.at.map((v, i) => lerp(v, s.bt[i], k)); at.x = e[0]; at.y = e[1]; at.z = e[2]; at.yaw = look.yaw = yawTo(e[0], e[2], g[0], g[2]); at.pitch = look.pitch = Math.atan2(g[1] - e[1], Math.hypot(g[0] - e[0], g[2] - e[2])); fov = s.fov; still = 0; return true;
    }
    if (from) {
      const d = live!.desk!, a = d.open ? d.aim(cam.aspect) : null; const x = a ? a.eye[0] : from.x, y = a ? a.eye[1] : EYE, z = a ? a.eye[2] : from.z; const s = 1 - Math.exp(-dt * (a ? 3.2 : 4.6)); at.x += (x - at.x) * s; at.y += (y - at.y) * s; at.z += (z - at.z) * s;
      const ty = a ? near(at.yaw, yawTo(at.x, at.z, a.to[0], a.to[2])) : near(at.yaw, from.yaw), tp = a ? Math.atan2(a.to[1] - at.y, Math.hypot(a.to[0] - at.x, a.to[2] - at.z)) : from.pitch; at.yaw += (ty - at.yaw) * s; at.pitch += (tp - at.pitch) * s; look.yaw = at.yaw; look.pitch = at.pitch; if (a) fov += (a.fov - fov) * s; bobK = 0; spot = null; friend = null; if (arrive < 1) arrive = Math.min(1, arrive + dt / 2.4);
      if (a) { const go = dt * 460, turn = (keys.has("KeyQ") ? 1 : 0) - (keys.has("KeyR") ? 1 : 0), sx = (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0) - (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0), sy = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0); if (sx || sy) d.drag(sx * go, sy * go, 900, true); if (turn) d.drag(turn * go * 0.7, 0, 900, false); }
      else if ((from.back += dt) > 0.9) { at.x = from.x; at.z = from.z; from = null; } return true;
    }
    if (arrive < 1) arrive = Math.min(1, arrive + dt / 2.4);
    const turn = (keys.has("ArrowLeft") || keys.has("KeyQ") ? -1 : 0) + (keys.has("ArrowRight") ? 1 : 0); look.yaw += turn * dt * 1.5;
    const s = 1 - Math.exp(-dt * 14); at.yaw += (look.yaw - at.yaw) * s; at.pitch += (look.pitch - at.pitch) * s;
    let mx = (keys.has("KeyD") ? 1 : 0) - (keys.has("KeyA") ? 1 : 0) + stick.x, mz = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) + stick.y; const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
    if (seat && ml > 0.3) stand();
    const f = facing(at.yaw); let vx = (f.x * mz - f.z * mx) * WALK, vz = (f.z * mz + f.x * mx) * WALK;
    if (ml > 0.1) walkTo = null;
    if (walkTo) { const dx = walkTo.x - at.x, dz = walkTo.z - at.z, d = Math.hypot(dx, dz); if (d < 0.12) walkTo = null; else { const v = Math.min(WALK * 0.9, d * 2.5); vx = (dx / d) * v; vz = (dz / d) * v; } }
    const run = keys.has("ShiftLeft") ? 1.7 : 1; const a = 1 - Math.exp(-dt * 9); vel.x += (vx * run - vel.x) * a; vel.z += (vz * run - vel.z) * a; if (Math.abs(vel.x) + Math.abs(vel.z) < 0.004) vel.x = vel.z = 0;
    if (seat?.seat) { const k = 1 - Math.exp(-dt * 3.2), q = seat.seat; at.x += (q.x - at.x) * k; at.z += (q.z - at.z) * k; at.y += (q.y - at.y) * k; bobK = 0; }
    else {
      const p = settleAt(at.x + vel.x * dt, at.z + vel.z * dt); const moved = Math.hypot(p.x - at.x, p.z - at.z); if (walkTo && moved < WALK * dt * 0.15) walkTo = null; at.x = p.x; at.z = p.z;
      bob += moved * 4.1; bobK += ((moved > 1e-4 ? 1 : 0) - bobK) * (1 - Math.exp(-dt * 6)); at.y += (EYE - at.y) * (1 - Math.exp(-dt * 4)); if (Math.abs(at.y - EYE) < 2e-4) at.y = EYE;
    }
    const wantFov = roomFov(cam.aspect); fov += (wantFov - fov) * (1 - Math.exp(-dt * 4)); if (Math.abs(fov - wantFov) < 0.01) fov = wantFov;
    spot = seat ? null : nearSpot(at.x, at.z, at.yaw); if (spot?.kind === "desk") live?.desk?.warm(); friend = seat || spot?.kind === "desk" || spot?.kind === "door" || spot?.kind === "piano" ? null : guests?.near(at.x, at.z, at.yaw) ?? null;
    if (talk) { const g = guests?.where(talk.key); if (!g || Math.hypot(g.x - at.x, g.z - at.z) > 2.7) hush(); else if (!drag) { const k = 1 - Math.exp(-dt * 2.5); let d = yawTo(at.x, at.z, g.x, g.z) - look.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); look.yaw += d * k; look.pitch += (Math.atan2(g.y - 0.12 - at.y, Math.hypot(g.x - at.x, g.z - at.z)) - look.pitch) * k; } } audio?.listen(at.x, at.z, at.yaw); void t;
    return Math.abs(p0[0] - at.x) + Math.abs(p0[1] - at.y) + Math.abs(p0[2] - at.z) + Math.abs(p0[3] - at.yaw) * 2 + Math.abs(p0[4] - at.pitch) * 2 + Math.abs(p0[5] - fov) > 2e-4 || bobK > 0.02;
  }

  // ---- A frame.
  const JX = [0.5, 0.25, 0.75, 0.125, 0.625, 0.375, 0.875, 0.0625, 0.5625, 0.3125, 0.8125, 0.1875], JY = [0.333, 0.667, 0.111, 0.444, 0.778, 0.222, 0.556, 0.889, 0.037, 0.37, 0.704, 0.148];
  const e4 = new THREE.Matrix4(), bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1), tgt = new THREE.Vector3(); let exposure = 1;
  function draw(moving: boolean, dt: number): void {
    if (!main || !data) return; mixLight(); const r = RUNGS[rung]; const company = !!guests?.here; if (company && U.uSunE.value.x > 0.05) guests!.shade();
    const lift = Math.sin(bob) * 0.011 * bobK, side = Math.cos(bob / 2) * 0.008 * bobK; const f = facing(at.yaw); const cp = Math.cos(at.pitch);
    cam.position.set(at.x - f.z * side, at.y + lift, at.z + f.x * side); tgt.set(cam.position.x + f.x * cp, cam.position.y + Math.sin(at.pitch), cam.position.z + f.z * cp); cam.up.set(0, 1, 0); cam.lookAt(tgt); cam.fov = fov; cam.clearViewOffset();
    still = moving ? 0 : still + 1; const j = r.settle && still > 0 ? still % 12 : -1; if (j >= 0) cam.setViewOffset(W, H, JX[j] - 0.5, JY[j] - 0.5, W, H); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); U.uFrame.value = j >= 0 ? j : 0;
    if (mirror) {
      under.copy(cam); under.position.y = -cam.position.y; tgt.y = -tgt.y; under.up.set(0, -1, 0); under.lookAt(tgt); under.projectionMatrix.copy(cam.projectionMatrix); under.updateMatrixWorld(); under.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
      U.uFloorM.value.copy(bias).multiply(under.projectionMatrix).multiply(e4.copy(under.matrixWorld).invert()); U.uEye.value.copy(under.position); for (const h of hideInFloor) h.visible = false;
      renderer.setRenderTarget(mirror); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, under); for (const h of hideInFloor) h.visible = true;
    }
    const want = def.exposure(blue, f, at); exposure += (want - exposure) * (o.bare ? 1 : 1 - Math.exp(-dt * 1.6)); const eye = exposure; exposure *= (1 + dimEyes) * (1 + glare * glare * 5); develop(cam, null, o.bare ? 1 : ease(arrive), r.settle && !driven); exposure = eye; live?.desk?.names(cam, container.clientWidth, container.clientHeight);
  }
  /** What one camera sees, through the lens, into `out` (the page if nothing is given). */
  function develop(cam: THREE.PerspectiveCamera, out: THREE.WebGLRenderTarget | null, fade: number, settles: boolean): void {
    if (!main) return; const company = !!guests?.here; U.uEye.value.copy(cam.position); renderer.setRenderTarget(main); renderer.setClearColor(0, 0); renderer.clear(); if (lens.uniforms.uCut.value > 1.5) door?.mark(true); renderer.render(scene, cam); door?.mark(false);
    let pic = main.texture;
    if (settles && hist.length) { settle.uniforms.now.value = pic; settle.uniforms.before.value = hist[1].texture; settle.uniforms.uAlive.value = company || def.alive ? 1 : 0; settle.uniforms.px.value.set(1 / W, 1 / H); settle.uniforms.k.value = still < 2 ? 1 : Math.max(1 / still, def.alive ? 0.16 : 0.085); blit(settle, hist[0]); pic = hist[0].texture; hist.reverse(); }
    let from: THREE.Texture = pic, fw = W, fh = H; blooms.forEach((b, i) => { down.uniforms.t.value = from; down.uniforms.px.value.set(1 / fw, 1 / fh); down.uniforms.first.value = i ? 0 : 1; blit(down, b); from = b.texture; fw = b.width; fh = b.height; });
    for (let i = blooms.length - 2; i >= 0; i--) { up.uniforms.t.value = from; up.uniforms.big.value = blooms[i].texture; up.uniforms.px.value.set(1 / fw, 1 / fh); blit(up, ups[i]); from = ups[i].texture; fw = ups[i].width; fh = ups[i].height; }
    const l = lens.uniforms; l.t.value = pic; l.glow.value = from; l.size.value.set(W, H); l.uExposure.value = exposure; l.uFade.value = fade;
    if (l.uCut.value) { const m = cam.matrixWorld.elements, h = Math.tan((cam.fov * Math.PI) / 360), w = h * cam.aspect; (l.uRay.value as THREE.Matrix3).set(m[0] * w, m[4] * h, -m[8], m[1] * w, m[5] * h, -m[9], m[2] * w, m[6] * h, -m[10]); (l.uFrom.value as THREE.Vector3).copy(cam.position); }
    blit(lens, out);
  }

  // ---- With a headset on (vr.ts) the same room is drawn once for each eye, on the headset's clock.
  let canVr = false; let vr: Vr | null = null; const vrOn = () => !!vr?.on;
  function headset(): void {
    vr = createVr({
      renderer, scene, nav: def.nav, eye: EYE, walk: WALK, spots: SPOTS, at, desk: () => live?.desk ?? null, openDesk: setDesk, travel: o.onTravel, tick: (k) => sound().desk(k),
      use(s) { spot = s; friend = null; act(); }, onChange(on) { film = null; seat = null; walkTo = null; from = null; hush(); keys.clear(); lens.uniforms.uVig.value = on ? 0 : 1; lens.uniforms.uGrain.value = on || o.bare ? 0 : 0.016; if (!on) { if (was) { wantBlue = was.blue; wantLamp = was.lamp; was = null; } if (deskOpen()) live!.desk!.set(false); look.yaw = at.yaw; look.pitch = at.pitch = 0; } last = performance.now(); hud(); },
      size(e) { eyes = e; size(); },
      advance(dt) { time += dt; if (line && performance.now() > lineUntil) line = null; tickWorld(dt); dim(dt, deskOpen()); mixLight(); if (guests?.here && U.uSunE.value.x > 0.05) guests.shade(); audio?.listen(at.x, at.z, at.yaw); const s = def.nav.nearSpot(at.x, at.z, at.yaw); if (s?.kind === "desk") live?.desk?.warm(); const want = def.exposure(blue, facing(at.yaw), at); exposure += (want - exposure) * (1 - Math.exp(-dt * 1.6)); U.uFrame.value = 0; hud(); },
      picture(c, out, dark) { develop(c, out, dark, false); },
    });
    void vrReady().then((ok) => { if (!dead) { canVr = ok; hud(); } });
  }

  // ---- The clock, and finding a rung this machine can hold.
  let last = 0, raf = 0, slow = 0, seen = 0, acc = 0, time = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame); if (paused || waiting || dead || !data || vrOn()) { last = now; return; } const real = Math.min(0.5, (now - last) / 1000); last = now; const dt = Math.min(real, 0.05); time += dt; tickWorld(dt);
    const moving = step(dt, time); draw(moving, dt); hud();
    if (!fixed && !navigator.webdriver && document.visibilityState === "visible" && ++seen > 40) { acc += real; if (seen % 60 === 0) { const ms = (acc / 60) * 1000; acc = 0; if (ms > 26) { if (++slow >= 2 && rung < RUNGS.length - 1) { rung += ms > 45 && rung < RUNGS.length - 2 ? 2 : 1; slow = 0; seen = 0; size(); } } else slow = 0; } }
  };
  function tickWorld(dt: number): void { guests?.update(dt, { x: at.x, z: at.z, seated: !!seat }, !!audio?.playing()); U.uTime.value = time; def.tick?.(U, time, dt); live?.update(dt, time); glowNow(time); sheer.value = 1; const d = audio?.keys(); const k = U.uDip.value; for (let i = 0; i < 88; i++) { const w = d ? d[i] : 0; k[i] += (w - k[i]) * Math.min(1, dt * (w > k[i] ? 40 : 14)); } }

  // ---- Through the door: the city's camera has the lead, and this one follows it.
  function drive(p: RoomFrame, dt: number): void {
    if (dead || !data || paused) return; const l = lens.uniforms; driven = driven_ = p; time += dt; tickWorld(dt); arrive = 1; bobK = 0; still = 0; const out_ = p.way === "out"; l.uShow.value = p.show; if (!p.show) { canvas.style.visibility = "hidden"; return; }
    at.x = p.x; at.y = p.y; at.z = p.z; at.yaw = look.yaw = p.yaw; at.pitch = look.pitch = p.pitch; fov = p.fov; door?.set(p.open, p.lever, !out_); door?.mark(false); doorGlow(def.mix(blue, 0));
    // Through the doorway the page is the city's too, until the eye is past the wall.
    l.uCut.value = out_ ? 2 : p.x > (def.wayOut?.x ?? 6) ? 1 : 0; l.uVig.value = out_ ? Math.max(0, 1 - p.open * 2) : 0; canvas.style.visibility = "visible"; if (fresh) { fresh = false; exposure = def.exposure(blue, facing(at.yaw), at); } draw(true, dt); driven = null;
  }
  const link: RoomLink = {
    ready: () => !!data && warmed && !dead, stand: def.wayOut?.stand ?? { x: START.x, z: START.z }, drive, latch: () => sound().door(0.45, gone),
    hour(t) { const h = def.noon ? t : Math.max(0, t); if (h === wantBlue && blue === h) return; blue = wantBlue = h; fresh = true; },
    land() { waiting = false; arrive = 1; fresh = false; lens.uniforms.uCut.value = 0; lens.uniforms.uShow.value = 1; door?.mark(false); canvas.style.visibility = "visible"; shutting = 1; at.x = INSIDE.x; at.z = INSIDE.z; at.y = EYE; at.yaw = look.yaw = INSIDE.yaw; at.pitch = look.pitch = INSIDE.pitch; last = performance.now(); canvas.focus({ preventScroll: true }); hud(); },
  };
  let warmed = false, driven_: RoomFrame | null = null;

  // ---- Hands.
  let drag: { id: number; x: number; y: number; sx: number; sy: number; t: number } | null = null;
  const fingers = new Map<number, { x: number; y: number }>(); let slid = false;
  const spotOn = (e: { clientX: number; clientY: number }) => { const b = canvas.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top, w: b.width, h: b.height }; };
  const caster = new THREE.Raycaster(); const deskTap = (e: PointerEvent) => { const p = spotOn(e); caster.setFromCamera(new THREE.Vector2((p.x / p.w) * 2 - 1, 1 - (p.y / p.h) * 2), cam); if (live!.desk!.tap(p.x, p.y, caster.ray)) { sound().desk("pick"); hud(); } };
  let hot = false;
  /** True if the map wanted it. */
  const deskMove = (e: PointerEvent): boolean => {
    const d = live?.desk; if (!d?.open) return false; const f = fingers.get(e.pointerId); const p = spotOn(e);
    if (!f) { if (e.pointerType === "mouse") { const h = d.point(p.x, p.y); if (h !== hot) { hot = h; canvas.style.cursor = h ? "pointer" : "grab"; if (h) sound().desk("tick"); } } return true; }
    const dx = p.x - f.x, dy = p.y - f.y; if (fingers.size > 1) { slid = true; const o = [...fingers].find(([id]) => id !== e.pointerId)![1]; const a = Math.hypot(f.x - o.x, f.y - o.y), b = Math.hypot(p.x - o.x, p.y - o.y); if (a > 8 && b > 8) d.zoom(a / b); d.drag(dx / 2, dy / 2, p.h, true); } else d.drag(dx, dy, p.h, e.shiftKey || (e.buttons & 6) !== 0); f.x = p.x; f.y = p.y; return true;
  };
  const onWheel = (e: WheelEvent) => { if (!deskOpen()) return; e.preventDefault(); live!.desk!.zoom(Math.exp(clampTo(e.deltaY, -120, 120) * 0.0022)); };
  const onMenu = (e: Event) => { if (deskOpen()) e.preventDefault(); };
  const onDown = (e: PointerEvent) => { if (deskOpen()) { const p = spotOn(e); if (!fingers.size) slid = false; fingers.set(e.pointerId, { x: p.x, y: p.y }); } if (drag) return; canvas.setPointerCapture(e.pointerId); drag = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() }; canvas.focus({ preventScroll: true }); };
  // Drag right to look right, drag up to look up (Jack, Dec 24 2026: the other way round read as inverted).
  const onMove = (e: PointerEvent) => { if (out || deskMove(e)) return; if (!drag || e.pointerId !== drag.id) return; const k = (fov / 52) * (e.pointerType === "mouse" ? 0.0026 : 0.0042); if (!film) { look.yaw += (e.clientX - drag.x) * k; look.pitch = Math.max(-1.1, Math.min(1.0, look.pitch - (e.clientY - drag.y) * k)); } drag.x = e.clientX; drag.y = e.clientY; };
  const onUp = (e: PointerEvent) => {
    fingers.delete(e.pointerId);
    if (!drag || e.pointerId !== drag.id) return; const tap = Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 7 && performance.now() - drag.t < 350; drag = null; if (!tap || e.type === "pointercancel") return;
    if (deskOpen()) { if (!slid && e.button === 0) deskTap(e); return; } if (from) return; if (film) { film = null; return; }
    // A tap on the floor walks there.
    const b = canvas.getBoundingClientRect(); const v = new THREE.Vector3(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2, 0.5).unproject(cam).sub(cam.position).normalize(); if (v.y > -0.05 || seat) return; const t = -cam.position.y / v.y; const x = cam.position.x + v.x * t, z = cam.position.z + v.z * t; if (t < 9 && clear(x, z, 0.12)) walkTo = settleAt(x, z);
  };
  const clampTo = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
  const MOVES = ["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "ShiftLeft"];
  const onKey = (e: KeyboardEvent) => {
    if (paused || waiting || out || (e.target as HTMLElement)?.closest?.("input,textarea,[contenteditable]")) return; if (o.swallowKeys) e.stopPropagation(); if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (deskOpen()) {
      const d = live!.desk!; if (e.code === "Escape") { e.preventDefault(); if (!e.repeat) setDesk(false); return; } if (e.code === "Equal" || e.code === "NumpadAdd") { d.zoom(0.84); return; } if (e.code === "Minus" || e.code === "NumpadSubtract") { d.zoom(1.19); return; } if (e.code === "Digit0" || e.code === "Home") { d.home(); return; } if (e.code === "KeyR") { keys.add("KeyR"); return; } if (e.code === "KeyC") return;
    }
    if (MOVES.includes(e.code)) { if (film) film = null; keys.add(e.code); e.preventDefault(); return; }
    if (e.repeat) return; if (e.code === "KeyE" || e.code === "KeyF" || e.code === "Enter" || e.code === "Space") { if ((e.code === "Enter" || e.code === "Space") && (e.target as HTMLElement)?.tagName === "BUTTON") return; e.preventDefault(); act(); }
    if (e.code === "KeyL") wantLamp = wantLamp > 0.6 ? 0.35 : wantLamp > 0.2 ? 0 : 1; if (e.code === "KeyT") wantBlue = nextHour(def, wantBlue); if (e.code === "KeyC") film = film ? null : { i: 0, t: 0 }; if (e.code === "Escape" && film) film = null;
  };
  const onKeyUp = (e: KeyboardEvent) => { keys.delete(e.code); if (o.swallowKeys && !waiting) e.stopPropagation(); }; const onBlur = () => keys.clear();
  canvas.tabIndex = 0; canvas.addEventListener("pointerdown", onDown); canvas.addEventListener("pointermove", onMove); canvas.addEventListener("pointerup", onUp); canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("wheel", onWheel, { passive: false }); canvas.addEventListener("contextmenu", onMenu); document.addEventListener("keydown", onKey, true); document.addEventListener("keyup", onKeyUp, true); window.addEventListener("blur", onBlur);
  const ro = new ResizeObserver(() => { if (!dead && data && !vrOn()) size(); }); ro.observe(container);
  const onLost = (e: Event) => { e.preventDefault(); if (!dead) o.onError(new Error("context lost")); }; canvas.addEventListener("webglcontextlost", onLost);

  if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float")) queueMicrotask(() => o.onError(new Error("no half float targets")));
  void loadRoom(def, phone, Math.min(phone ? 4 : 8, renderer.capabilities.getMaxAnisotropy()), o.onProgress, abort.signal).then(async (d) => {
    if (dead) return; build(d); headset(); size(); mixLight(true); await new Promise((r) => setTimeout(r, 0)); if (dead) return;
    try { await renderer.compileAsync(scene, cam); } catch { /* it compiles on first draw instead */ } if (dead) return;
    if (o.wait) { const a = { ...at }; at.x = BEFORE.x; at.z = BEFORE.z; at.yaw = 0; door?.set(0.6, 0, true); draw(true, 0.016); door?.set(0, 0); Object.assign(at, a); }
    if (!hold) { if (!waiting) draw(true, 0.016); last = performance.now(); raf = requestAnimationFrame(frame); } warmed = true; o.onReady(); hud();
  }).catch((e) => { if (!dead && (e as Error)?.name !== "AbortError") o.onError(e); });

  // ---- For scripts: stand anywhere, wait any time, look at a finished frame.
  const hold = new URLSearchParams(location.search).has("hold");
  const hook = {
    state: () => ({ desk: live?.desk ? { ...live.desk.info(), up: live.desk.up } : null, at: { ...at }, spot: spot?.id ?? null, seat: seat?.id ?? null, blue, lamp, rung, W, H, still, ready: !!data, out: out?.t ?? null, info: { ...renderer.info.render }, memory: { ...renderer.info.memory }, programs: renderer.info.programs?.length, guests: guests?.list() ?? [], playing: !!audio?.playing() }),
    rung(i: number) { rung = i; size(); }, evening(t: number, l = 1) { blue = wantBlue = t; lamp = wantLamp = l; mixLight(true); },
    look(eye: number[], to: number[], f = 50) { film = null; seat = null; at.x = eye[0]; at.y = eye[1]; at.z = eye[2]; at.yaw = look.yaw = yawTo(eye[0], eye[2], to[0], to[2]); at.pitch = look.pitch = Math.atan2(to[1] - eye[1], Math.hypot(to[0] - eye[0], to[2] - eye[2])); fov = f; bobK = 0; },
    /** Steps the world without drawing. */ settle(s: number) { for (let i = 0; i < s * 30; i++) { time += 1 / 30; tickWorld(1 / 30); step(1 / 30, time); } hud(); return hook.state(); },
    /** Draws n settling frames and hands back a JPEG. */ shot(n = 6, q = 0.93) { arrive = 1; glowNow(time); renderer.info.reset(); for (let i = 0; i < n; i++) draw(i === 0, 1); return canvas.toDataURL("image/jpeg", q); },
    again: () => { if (driven_) drive(driven_, 0); return canvas.toDataURL("image/png"); }, invite, place: (key: number, x: number, z: number, yaw: number) => guests?.place(key, x, z, yaw), seatIn: (key: number, s: string) => guests?.seatIn(key, s), home: () => guests?.clearAll(), move(x: number, y: number) { stick.x = x; stick.y = y; }, act, goOut, desk: setDesk, map: () => live?.desk, go(x: number, z: number, yaw = at.yaw) { at.x = x; at.z = z; at.yaw = look.yaw = yaw; }, spots: SPOTS, film(i: number, t: number) { film = { i, t }; step(1e-6, time); }, debug(n: number) { scene.traverse((x) => { const m = (x as THREE.Mesh).material as THREE.ShaderMaterial | undefined; if (m?.fragmentShader === SURFACE) { if (n) m.defines.DEBUG = n; else delete m.defines.DEBUG; m.needsUpdate = true; } }); }, scene, U, blend, maps, renderer, enterVr: () => vr?.enter(), leaveVr: () => vr?.leave(), inVr: () => vrOn(),
  };
  (window as unknown as { __lounge?: typeof hook }).__lounge = hook;

  return {
    link, act, stand, goOut, stick(x, y) { stick.x = x; stick.y = y; }, setBlue(t) { wantBlue = t; }, setLamp(k) { wantLamp = k; }, cinema(on) { if (on && deskOpen()) setDesk(false); if (from) return; film = on ? { i: 0, t: 0 } : null; if (!on) { at.y = EYE; const p = settleAt(at.x, at.z); at.x = p.x; at.z = p.z; } },
    pause(on) { paused = on; keys.clear(); }, invite, sendHome: (key) => guests?.remove(key), allHome: () => guests?.clearAll(), hush, desk: setDesk, deskGo(id) { live?.desk?.go(id); sound().desk("pick"); hud(); }, deskHome() { live?.desk?.home(); hud(); }, deskZoom(f) { live?.desk?.zoom(f); }, vr() { if (vr?.on) vr.leave(); else vr?.enter().catch((e) => { console.error("[lounge] vr", e); say("The headset would not open this room."); hud(); }); },
    dispose() {
      if (dead) return; dead = true; abort.abort(); cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener("keydown", onKey, true); document.removeEventListener("keyup", onKeyUp, true); window.removeEventListener("blur", onBlur); canvas.removeEventListener("webglcontextlost", onLost);
      vr?.dispose(); door?.dispose(); audio?.dispose(); live?.dispose(); guests?.dispose(); roomShade?.depthTexture?.dispose(); roomShade?.dispose(); freeTargets(); if (data) for (const t of Object.values(data.tex)) t.dispose(); for (const t of trash.reverse()) if (t !== renderer) t.dispose(); renderer.dispose(); renderer.forceContextLoss(); canvas.remove(); overlay.remove(); const w = window as unknown as { __lounge?: unknown }; if (w.__lounge === hook) delete w.__lounge;
    },
  };
}
