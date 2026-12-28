/**
 * Being in one of the photoreal rooms with a headset on.
 *
 * The rooms draw through their own camera (engine.ts), so this talks to WebXR
 * itself instead of going through three's: it says where each eye is, the
 * engine draws a finished picture for it, and that lands in the headset's
 * layer. Everything here is what a flat screen does not need: a body made of a
 * head and two hands, a way across the floor, and holding the map.
 *
 * With the map open: put a hand in it and close it (a pinch, or the grip) and
 * the city comes along. One hand slides it, or turns it if it has hold of the
 * rim; two hands stretch and turn it. Pointing and pulling picks a place, and so
 * does a quick pinch on it.
 */
import * as THREE from "three";
import type { Desk } from "./def";
import { HOLO_PLACES } from "./holoMap";
import type { Nav, Spot } from "./nav";

export interface VrHost {
  renderer: THREE.WebGLRenderer; scene: THREE.Scene; nav: Nav; eye: number; walk: number; spots: Spot[];
  /** Where you are; the room's own, written every frame. */ at: { x: number; y: number; z: number; yaw: number; pitch: number };
  desk(): Desk | null; openDesk(on: boolean): void; use(s: Spot): void; travel?(spawn: string): void; tick(kind: "tick" | "pick"): void;
  /** Everything that happens once a frame, whatever the number of eyes. */ advance(dt: number): void;
  /** Sizes the picture for one eye, or puts the page's own size back. */ size(eye: { w: number; h: number; samples: number } | null): void;
  /** Draws what `cam` sees into `out`'s viewport. `dark` is 0 for a blink. */ picture(cam: THREE.PerspectiveCamera, out: THREE.WebGLRenderTarget, dark: number, first: boolean): void;
  onChange(on: boolean): void;
}
export interface Vr { readonly on: boolean; enter(): Promise<void>; leave(): void; dispose(): void }

export const vrReady = async (): Promise<boolean> => { try { return !!(await (navigator as Navigator & { xr?: XRSystem }).xr?.isSessionSupported("immersive-vr")); } catch { return false; } };
/** A headset with its own small chip, rather than one plugged into a computer. */
export const isStandalone = (): boolean => typeof navigator !== "undefined" && /OculusBrowser|Quest|Pico/i.test(navigator.userAgent);

const SCALES = [1, 0.82, 0.66, 0.52];
const SKY = new THREE.Vector3(0.3, 0.85, 1.2), WARM = new THREE.Vector3(1.35, 0.8, 0.3);
const AMBER = "#ffd99a";
/** Which joints make each bone of a hand, by their place in the list of 25. */
const BONES = [0, 1, 1, 2, 2, 3, 3, 4, 0, 5, 5, 6, 6, 7, 7, 8, 8, 9, 0, 10, 10, 11, 11, 12, 12, 13, 13, 14, 0, 15, 15, 16, 16, 17, 17, 18, 18, 19, 0, 20, 20, 21, 21, 22, 22, 23, 23, 24];
const UP = new THREE.Vector3(0, 1, 0);
const TURN = Math.PI / 6;

interface Hand {
  src: XRInputSource; seen: number; ray: THREE.Ray; aimed: boolean; /** Where it holds things: the pinch, or the controller. */ at: THREE.Vector3; held: boolean; pull: boolean; wasPull: boolean; squeeze: boolean; back: boolean; turned: boolean; grab: boolean; /** How long it has held on, and how far it has gone. */ since: number; gone: number; before: THREE.Vector3;
  root: THREE.Group; beam: THREE.Mesh; dot: THREE.Mesh; skin: THREE.InstancedMesh[]; grip: THREE.Mesh; over: string | null;
}
interface Tag { mesh: THREE.Mesh; w: number; h: number }

export function createVr(h: VrHost): Vr {
  const { renderer, at } = h; const gl = renderer.getContext() as WebGL2RenderingContext; const trash: { dispose(): void }[] = [];
  let session: XRSession | null = null, space: XRReferenceSpace | null = null, layer: XRWebGLLayer | null = null, out: THREE.WebGLRenderTarget | null = null, starting = false;
  const rig = { x: 0, y: 0, z: 0, turn: 0 }; const M = new THREE.Matrix4(), head = new THREE.Vector3(), m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), v3 = new THREE.Vector3(), e3 = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
  const eye = new THREE.PerspectiveCamera(), brow = new THREE.PerspectiveCamera(70, 1, 0.03, 100); let last = 0, placed = false, blink = 0, jump: { x: number; z: number } | null = null, scale = 0, sized = "", slow = 0, n = 0, acc = 0;
  const all = new THREE.Group(); all.name = "vr"; all.visible = false; h.scene.add(all);

  // ---- Things made of light, drawn into the room's own picture.
  const glow = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;
  const over = { ...glow, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
  const VERT = "varying vec2 vU; varying vec3 vL; void main() { vU = uv; vL = position; vec4 v = viewMatrix * modelMatrix * vec4(position, 1.); gl_Position = projectionMatrix * v; }";
  const lit = (body: string, x: Record<string, THREE.IUniform> = {}, blend: object = glow) => { const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: `precision highp float; varying vec2 vU; varying vec3 vL; uniform vec3 uC; uniform float uK; ${body}`, uniforms: { uC: { value: SKY.clone() }, uK: { value: 1 }, ...x }, side: THREE.DoubleSide, ...blend }); trash.push(m); return m; };
  const keep = <T extends THREE.BufferGeometry>(g: T): T => { trash.push(g); return g; };
  const put = <T extends THREE.Object3D>(o: T, order: number, to: THREE.Object3D = all): T => { o.frustumCulled = false; o.renderOrder = order; to.add(o); return o; };
  const plane = keep(new THREE.PlaneGeometry(1, 1)), ball = keep(new THREE.SphereGeometry(1, 16, 12)), rod = keep(new THREE.CylinderGeometry(1, 1, 1, 8, 1, true)); rod.rotateX(-Math.PI / 2); rod.translate(0, 0, -0.5);
  const ring = put(new THREE.Mesh(plane, lit("void main() { float d = length(vL.xy) * 2.; float k = exp(-pow((d - .72) / .05, 2.)) + .35 * exp(-pow((d - .5) / .03, 2.)) + .12 * smoothstep(.72, .0, d); gl_FragColor = vec4(uC * k * uK, 1.); }")), 8); ring.rotation.x = -Math.PI / 2; ring.scale.setScalar(0.62); ring.visible = false;

  /** Words on a small dark plate. */
  function picture(w: number, hgt: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture { const c = document.createElement("canvas"); c.width = w; c.height = hgt; draw(c.getContext("2d")!); const t = new THREE.CanvasTexture(c); t.premultiplyAlpha = true; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; trash.push(t); return t; }
  const WORDS = "uniform sampler2D tP; void main() { vec4 t = texture2D(tP, vU); gl_FragColor = vec4(t.rgb * t.rgb * 2.4 * uK, t.a * min(uK, 1.)); }";
  function tag(text: string, order = 11): Tag {
    const probe = document.createElement("canvas").getContext("2d")!; const font = "600 44px Manrope, system-ui, sans-serif"; probe.font = font; const w = Math.ceil(probe.measureText(text).width) + 44, hgt = 76;
    const t = picture(w, hgt, (g) => { g.fillStyle = "rgba(4,14,28,.72)"; g.beginPath(); g.roundRect(0, 0, w, hgt, 22); g.fill(); g.font = font; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#fff"; g.fillText(text, w / 2, hgt / 2 + 2); });
    const mat = lit(WORDS, { tP: { value: t } }, over); const mesh = put(new THREE.Mesh(plane, mat), order); mesh.visible = false; return { mesh, w: w / hgt, h: 1 };
  }
  const uni = (o: THREE.Object3D) => ((o as THREE.Mesh).material as THREE.ShaderMaterial).uniforms;
  const names = new Map<string, Tag>(); const prompts = new Map<string, Tag>();
  const face = (o: THREE.Object3D, p: THREE.Vector3) => { o.position.copy(p); m4.lookAt(head, p, v3.set(0, 1, 0)); o.quaternion.setFromRotationMatrix(m4); };

  // ---- The card beside the map.
  const CW = 860, CH = 420, card = document.createElement("canvas"); card.width = CW; card.height = CH; const cardT = new THREE.CanvasTexture(card); cardT.premultiplyAlpha = true; cardT.anisotropy = 4; trash.push(cardT);
  const cardM = put(new THREE.Mesh(plane, lit(WORDS, { tP: { value: cardT } }, over)), 12); cardM.scale.set(0.62, (0.62 * CH) / CW, 1); cardM.visible = false; const cardAt = new THREE.Vector3(); let cardSays = "", cardUp = false;
  type Button = { id: "go" | "whole" | "close"; label: string; x: number; w: number }; let buttons: Button[] = [];
  function write(pick: string | null, hot: string | null): void {
    const key = `${pick} ${hot} ${buttons.length}`; if (key === cardSays) return; cardSays = key; const p = HOLO_PLACES.find((q) => q.id === pick); const g = card.getContext("2d")!; g.clearRect(0, 0, CW, CH); g.fillStyle = "rgba(5,14,26,.86)"; g.beginPath(); g.roundRect(4, 4, CW - 8, CH - 8, 44); g.fill(); g.strokeStyle = "rgba(150,215,255,.5)"; g.lineWidth = 3; g.stroke();
    g.fillStyle = "#fff"; g.textAlign = "left"; g.textBaseline = "alphabetic"; g.font = "600 66px 'Cormorant Garamond', Georgia, serif"; g.fillText(p ? p.name : "Vibe City", 48, 100, CW - 96); g.font = "500 36px Manrope, system-ui, sans-serif"; g.fillStyle = "#cfe6f8";
    let y = 160, line = ""; for (const w of (p ? p.line : "Take hold of it to move it. Both hands to stretch it. Point at a place to go in close.").split(" ")) { if (g.measureText(`${line} ${w}`).width > CW - 100) { g.fillText(line, 50, y); y += 46; line = w; } else line = line ? `${line} ${w}` : w; } g.fillText(line, 50, y);
    buttons = []; let x = 48; g.font = "600 38px Manrope, system-ui, sans-serif"; const add = (id: Button["id"], label: string, strong = false) => { const w = g.measureText(label).width + 64; buttons.push({ id, label, x, w }); g.fillStyle = hot === id ? AMBER : strong ? "#ead2a0" : "rgba(150,215,255,.2)"; g.beginPath(); g.roundRect(x, CH - 116, w, 76, 38); g.fill(); g.fillStyle = hot === id || strong ? "#1c130a" : "#eef8ff"; g.fillText(label, x + 32, CH - 64); x += w + 20; };
    if (p && h.travel) add("go", "Go there", true); if (p) add("whole", "Whole map"); add("close", "Close"); cardT.needsUpdate = true;
  }
  const flat = new THREE.Plane(), hit = new THREE.Vector3();
  function onCard(r: THREE.Ray): { id: string | null; d: number } | null {
    if (!cardM.visible) return null; flat.setFromNormalAndCoplanarPoint(v3.set(0, 0, 1).applyQuaternion(cardM.quaternion), cardM.position); if (!r.intersectPlane(flat, hit)) return null; const d = hit.distanceTo(r.origin); cardM.updateMatrixWorld(); const l = cardM.worldToLocal(v3.copy(hit)); if (Math.abs(l.x) > 0.5 || Math.abs(l.y) > 0.5) return null;
    const x = (l.x + 0.5) * CW, y = (0.5 - l.y) * CH; return { id: y > CH - 130 ? buttons.find((b) => x > b.x - 8 && x < b.x + b.w + 8)?.id ?? null : null, d };
  }

  // ---- Hands.
  const hands = new Map<XRInputSource, Hand>();
  const HAND = "varying vec3 vN; varying vec3 vV; void main() { vec4 v = viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.); vV = -v.xyz; vN = mat3(viewMatrix * modelMatrix * instanceMatrix) * normal; gl_Position = projectionMatrix * v; }";
  const limb = keep(new THREE.CylinderGeometry(1, 1, 1, 14, 1, true)); limb.rotateX(Math.PI / 2);
  const hollow = new THREE.ShaderMaterial({ vertexShader: HAND, fragmentShader: "void main() { gl_FragColor = vec4(0.); }", transparent: true, colorWrite: false }); trash.push(hollow);
  const glass = () => { const m = new THREE.ShaderMaterial({ vertexShader: HAND, fragmentShader: "varying vec3 vN; varying vec3 vV; uniform vec3 uC; uniform float uK; void main() { float f = 1. - abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(uC * uK * (.035 + .8 * f * f * f), 1.); }", uniforms: { uC: { value: SKY.clone() }, uK: { value: 1 } }, ...glow }); trash.push(m); return m; };
  /** How thick a hand is at each joint: the wrist, the thumb's four, then five for each finger. */
  const THICK = [0.019, 0.017, 0.0145, 0.0115, 0.0085, ...[0, 1, 2, 3].flatMap((f) => [0.0155, 0.0125, 0.0098, 0.0086, 0.0068].map((t) => t * (f === 3 ? 0.86 : 1)))];
  const J = Array.from({ length: 25 }, () => new THREE.Vector3()), dir = new THREE.Vector3();
  function dress(q: Hand): void {
    for (const m of q.skin) { const joints = m.geometry === ball; for (let i = 0; i < m.count; i++) { if (joints) m4.compose(J[i], q4.identity(), v3.setScalar(THICK[i])); else { const a = BONES[i * 2], b = BONES[i * 2 + 1], t = (THICK[a] + THICK[b]) / 2; dir.subVectors(J[b], J[a]); const l = dir.length() || 1e-4; q4.setFromUnitVectors(v3.set(0, 0, 1), dir.divideScalar(l)); hit.addVectors(J[a], J[b]).multiplyScalar(0.5); m4.compose(hit, q4, v3.set(t, t, l)); } m.setMatrixAt(i, m4); } m.instanceMatrix.needsUpdate = true; m.visible = true; }
  }
  function newHand(src: XRInputSource): Hand {
    const root = put(new THREE.Group(), 0); const beam = put(new THREE.Mesh(rod, lit("void main() { gl_FragColor = vec4(uC * uK * smoothstep(1., .0, -vL.z) * .5, 1.); }")), 10, root), dot = put(new THREE.Mesh(ball, lit("void main() { gl_FragColor = vec4(uC * uK * 1.4, 1.); }")), 10, root); dot.scale.setScalar(0.007);
    // A glass hand: first only its depth, so the map goes behind it, then its edges, lit once each.
    const skin = [0, 1].flatMap((pass) => [[limb, 24], [ball, 25]].map(([geo, n]) => { const m = put(new THREE.InstancedMesh(geo as THREE.BufferGeometry, pass ? glass() : hollow, n as number), pass ? 10 : 3.5, root); m.visible = false; return m; }));
    const grip = put(new THREE.Mesh(ball, lit("void main() { float along = smoothstep(-1., -.2, -vL.z), rings = .5 + .5 * cos(vL.z * 28.); gl_FragColor = vec4(uC * uK * (.1 + .35 * rings * along + 1.2 * smoothstep(-.8, -1., vL.z)), 1.); }")), 10, root); grip.scale.set(0.011, 0.011, 0.07);
    const q: Hand = { src, seen: 0, ray: new THREE.Ray(), aimed: false, at: new THREE.Vector3(), held: false, pull: false, wasPull: true, squeeze: false, back: true, turned: false, grab: false, since: 0, gone: 0, before: new THREE.Vector3(), root, beam, dot, skin, grip, over: null }; hands.set(src, q); return q;
  }
  const from = (t: XRRigidTransform, o: THREE.Vector3) => o.set(t.position.x, t.position.y, t.position.z).applyMatrix4(M);
  const poses = new Float32Array(400);

  function read(frame: XRFrame, dt: number): void {
    for (const q of hands.values()) q.seen = 0; let mx = 0, mz = 0, zoom = 0; const open = !!h.desk()?.open;
    for (const src of session!.inputSources) {
      if (src.targetRayMode === "screen" || src.targetRayMode === "gaze") continue; const q = hands.get(src) ?? newHand(src); q.seen = 1; const aim = frame.getPose(src.targetRaySpace, space!); q.aimed = !!aim;
      if (aim) { from(aim.transform, q.ray.origin); const o = aim.transform.orientation; q.ray.direction.set(0, 0, -1).applyQuaternion(q4.set(o.x, o.y, o.z, o.w)).transformDirection(M); }
      const pad = src.gamepad, b = (i: number) => !!pad?.buttons[i]?.pressed; q.wasPull = q.pull; const hand = src.hand; for (const m of q.skin) m.visible = false; q.grip.visible = !hand && q.aimed; q.held = false;
      if (hand) {
        const list = [...hand.values()]; const f = frame as XRFrame & { fillPoses?(s: Iterable<XRSpace>, b: XRSpace, t: Float32Array): boolean };
        if (list.length >= 25 && f.fillPoses?.(list, space!, poses)) {
          for (let i = 0; i < 25; i++) J[i].set(poses[i * 16 + 12], poses[i * 16 + 13], poses[i * 16 + 14]).applyMatrix4(M); dress(q);
          // The pinch: thumb tip and first finger tip. Read here as well, so it lets go a little later than it took hold.
          const gap = J[4].distanceTo(J[9]); q.pull = gap < (q.pull ? 0.034 : 0.021) || b(0); q.at.addVectors(J[4], J[9]).multiplyScalar(0.5); q.held = true;
        } else q.pull = b(0); q.squeeze = q.pull;
      } else {
        const g = src.gripSpace && frame.getPose(src.gripSpace, space!); if (g) { from(g.transform, q.at); q.held = true; q.grip.position.copy(q.at); const o = g.transform.orientation; q.grip.quaternion.setFromRotationMatrix(M).multiply(q4.set(o.x, o.y, o.z, o.w)); } else q.at.copy(q.ray.origin);
        q.pull = b(0); q.squeeze = b(1); const x = pad?.axes[2] ?? pad?.axes[0] ?? 0, y = pad?.axes[3] ?? pad?.axes[1] ?? 0; const back = b(4) || b(5); if (back && !q.back) { if (open) h.openDesk(false); else useNear(); } q.back = back;
        if (src.handedness === "right") { if (Math.abs(x) > 0.6) { if (!q.turned) { q.turned = true; swing(-Math.sign(x) * TURN); } } else if (Math.abs(x) < 0.3) q.turned = false; if (open && Math.abs(y) > 0.2) zoom += y; } else { mx += Math.abs(x) > 0.15 ? x : 0; mz += Math.abs(y) > 0.15 ? -y : 0; }
      }
      q.root.visible = true; for (const o of [q.skin[2], q.skin[3], q.grip]) uni(o).uC.value.lerp(q.grab ? WARM : SKY, 0.3);
    }
    for (const q of [...hands.values()]) if (!q.seen) { q.root.visible = false; q.grab = false; q.pull = q.wasPull = false; hands.delete(q.src); all.remove(q.root); }
    if (zoom) h.desk()?.zoom(Math.exp(zoom * dt * 1.4)); if (mx || mz) { const l = Math.max(1, Math.hypot(mx, mz)), s = Math.sin(at.yaw), c = Math.cos(at.yaw), k = (h.walk * dt) / l; const p = h.nav.settleAt(head.x + (-c * mz + s * mx) * k, head.z + (-s * mz - c * mx) * k); rig.x += p.x - head.x; rig.z += p.z - head.z; }
  }
  /** Turns you on the spot, about your own head. */
  function swing(a: number): void { const dx = rig.x - head.x, dz = rig.z - head.z, c = Math.cos(a), s = Math.sin(a); rig.x = head.x + dx * c + dz * s; rig.z = head.z - dx * s + dz * c; rig.turn += a; }

  // ---- What the hands do.
  const NEAR_BY = new Set(["piano", "bar", "read", "desk"]); const canUse = (s: Spot) => NEAR_BY.has(s.kind) && (s.kind !== "desk" || !h.desk()?.open);
  function useNear(): void { const s = h.nav.nearSpot(head.x, head.z, at.yaw); if (s && canUse(s)) h.use(s); }
  function aimedSpot(r: THREE.Ray): Spot | null { let best: Spot | null = null, d = 0.34; for (const s of h.spots) { if (!canUse(s)) continue; const l = s.look ?? [s.x, 1, s.z]; v3.set(l[0], l[1], l[2]); if (v3.distanceTo(r.origin) > (s.kind === "desk" ? 5 : 2.6)) continue; const e = r.distanceToPoint(v3); if (e < d) { d = e; best = s; } } return best; }
  function floorAt(r: THREE.Ray): { x: number; z: number } | null { if (r.direction.y > -0.08) return null; const t = -r.origin.y / r.direction.y, x = r.origin.x + r.direction.x * t, z = r.origin.z + r.direction.z * t; return t < 8 && h.nav.clear(x, z, 0.1) ? h.nav.settleAt(x, z) : null; }

  /** A ray that lands on the open map stops there, or a pinch that missed a place would walk you through the table. */
  function acrossMap(r: THREE.Ray, d: Desk): boolean { const m = d.middle(); flat.normal.set(0, 1, 0); flat.constant = -m[1]; return !!r.intersectPlane(flat, hit) && Math.hypot(hit.x - m[0], hit.z - m[2]) < m[3]; }

  function work(dt: number): void {
    const desk = h.desk(), open = !!desk?.open && desk.up > 0.5; ring.visible = false; let hot: string | null = null, look: string | null = null; const shown = new Set<Spot>(); const near = h.nav.nearSpot(head.x, head.z, at.yaw); if (near && canUse(near)) shown.add(near); const holding: Hand[] = [];
    for (const q of hands.values()) {
      const press = q.pull && !q.wasPull, let_go = !q.pull && q.wasPull; const inside = open && q.held && desk!.within([q.at.x, q.at.y, q.at.z]); const wants = q.src.hand ? q.pull : q.squeeze;
      if (q.grab && (!wants || !open)) { q.grab = false; if (open && q.since < 0.4 && q.gone < 0.035) { const p = desk!.closest(q.at.toArray() as [number, number, number]); if (p) { desk!.go(p); h.tick("pick"); } } } else if (!q.grab && wants && inside && (press || !q.src.hand)) { q.grab = true; q.since = q.gone = 0; q.before.copy(q.at); h.tick("tick"); for (const o of holding) o.before.copy(o.at); }
      if (q.grab) { q.since += dt; q.gone += q.at.distanceTo(q.before); holding.push(q); q.beam.visible = q.dot.visible = false; continue; }
      let far = 0, warm = false; if (inside) look = desk!.closest(q.at.toArray() as [number, number, number]) ?? look; q.beam.visible = q.dot.visible = q.aimed && !(q.src.hand && inside); if (!q.beam.visible) continue; const c = onCard(q.ray); let floor: { x: number; z: number } | null = null;
      if (c) { far = c.d; if (c.id) { hot = c.id; warm = true; if (press) { h.tick("pick"); if (c.id === "close") h.openDesk(false); else if (c.id === "whole") desk?.home(); else { const p = HOLO_PLACES.find((e) => e.id === desk?.info().pick); if (p) { const go = h.travel; leave(); go?.(p.spawn); return; } } } } }
      else {
        const p = open ? desk!.aimed(q.ray) : null; const s = p ? null : aimedSpot(q.ray); if (p) { far = p.d; warm = true; look = p.id; if (q.over !== p.id) h.tick("tick"); if (press) { desk!.go(p.id); h.tick("pick"); } }
        else if (s) { const l = s.look ?? [s.x, 1, s.z]; far = v3.set(l[0], l[1], l[2]).distanceTo(q.ray.origin); warm = true; shown.add(s); if (press) h.use(s); }
        else if (open && acrossMap(q.ray, desk!)) far = hit.distanceTo(q.ray.origin);
        else { floor = floorAt(q.ray); if (floor) { far = -q.ray.origin.y / q.ray.direction.y; ring.visible = true; ring.position.set(floor.x, 0.012, floor.z); uni(ring).uK.value = q.pull ? 1.2 : 0.5; if (let_go && !blink) { jump = floor; blink = 1e-3; } } }
        q.over = p?.id ?? null;
      }
      q.beam.position.copy(q.ray.origin); q.beam.quaternion.setFromUnitVectors(v3.set(0, 0, -1), q.ray.direction); q.beam.scale.set(0.0014, 0.0014, Math.max(0.12, far ? far : 0.7)); q.ray.at(far || 0.7, q.dot.position); q.dot.visible = far > 0; const t = warm ? WARM : SKY; uni(q.beam).uC.value.copy(t); uni(q.dot).uC.value.copy(t);
    }
    if (holding.length && desk) { desk.hold(holding.map((q) => q.before.toArray() as [number, number, number]), holding.map((q) => q.at.toArray() as [number, number, number])); for (const q of holding) q.before.copy(q.at); }
    desk?.hover(look);
    // Names over the map, as big wherever they stand; a few words over anything else in reach.
    for (const t of names.values()) t.mesh.visible = false; for (const t of prompts.values()) t.mesh.visible = false;
    if (open) { brow.position.copy(head); brow.updateMatrixWorld(); desk!.names(brow, 1100, 1100); for (const l of desk!.labels()) { let t = names.get(l.id); if (!t) names.set(l.id, (t = tag(l.name))); v3.set(...l.at); const d = v3.distanceTo(head), k = d * (l.strong ? 0.044 : 0.033); hit.set(l.at[0], l.at[1] + k * 0.95, l.at[2]); t.mesh.visible = true; face(t.mesh, hit); t.mesh.scale.set(k * t.w, k, 1); uni(t.mesh).uK.value = l.strong ? 1.5 : 1; } }
    for (const s of shown) { let t = prompts.get(s.id); if (!t) prompts.set(s.id, (t = tag(s.verb))); const l = s.look ?? [s.x, 1, s.z]; hit.set(l[0], Math.max(l[1] + 0.28, 0.8), l[2]); const k = hit.distanceTo(head) * 0.045; t.mesh.visible = true; face(t.mesh, hit); t.mesh.scale.set(k * t.w, k, 1); }
    // The card stands past the rim, on your right.
    cardM.visible = open; if (open) { const mid = desk!.middle(); let dx = mid[0] - head.x, dz = mid[2] - head.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; hit.set(mid[0] - dz * mid[3] * 0.86 + dx * 0.32, mid[1] + 0.4, mid[2] + dx * mid[3] * 0.86 + dz * 0.32); if (!cardUp) cardAt.copy(hit); else cardAt.lerp(hit, 0.05); face(cardM, cardAt); write(desk!.info().pick, hot); } cardUp = open;
  }

  // ---- A frame, once for each eye.
  function loop(now: number, frame: XRFrame): void {
    if (!session || !layer || !space || !out) return; session.requestAnimationFrame(loop); const pose = frame.getViewerPose(space); const real = Math.min(0.25, (now - last) / 1000 || 0.011); last = now; const dt = Math.min(real, 0.05); if (!pose) return;
    const o = pose.transform.orientation, p = pose.transform.position; e3.setFromQuaternion(q4.set(o.x, o.y, o.z, o.w), "YXZ");
    if (!placed) { placed = true; rig.turn = Math.PI / 2 - at.yaw - e3.y; const c = Math.cos(rig.turn), s = Math.sin(rig.turn); rig.x = at.x - (p.x * c + p.z * s); rig.z = at.z - (-p.x * s + p.z * c); }
    if (blink) { blink += dt / 0.2; if (blink > 0.5 && jump) { rig.x += jump.x - head.x; rig.z += jump.z - head.z; jump = null; } if (blink >= 1) blink = 0; }
    const pin = () => { M.compose(v3.set(rig.x, rig.y, rig.z), q4.setFromAxisAngle(UP, rig.turn), one); head.set(p.x, p.y, p.z).applyMatrix4(M); };
    const yaw = e3.y, pitch = e3.x; pin(); at.x = head.x; at.y = head.y; at.z = head.z; at.yaw = Math.PI / 2 - (yaw + rig.turn); at.pitch = pitch; read(frame, dt); pin(); brow.quaternion.setFromRotationMatrix(M).multiply(q4.set(o.x, o.y, o.z, o.w)); work(dt); if (!session) return; h.advance(dt);
    const dark = blink ? Math.abs(blink * 2 - 1) : 1;
    pose.views.forEach((view, i) => {
      const vp = layer!.getViewport(view); if (!vp?.width) return; const w = Math.max(2, Math.round(vp.width * SCALES[scale])), hgt = Math.max(2, Math.round(vp.height * SCALES[scale])); const key = `${w} ${hgt}`; if (key !== sized) { sized = key; h.size({ w, h: hgt, samples: isStandalone() ? 2 : 4 }); }
      m4.fromArray(view.transform.matrix).premultiply(M).decompose(eye.position, eye.quaternion, v3); eye.updateMatrix(); eye.updateMatrixWorld(true); eye.projectionMatrix.fromArray(view.projectionMatrix); eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
      out!.viewport.set(vp.x, vp.y, vp.width, vp.height); h.picture(eye, out!, dark, i === 0);
    });
    if (++n > 90) { acc += real; if (n % 72 === 0) { const ms = (acc / 72) * 1000; acc = 0; if (ms > 15.5) { if (++slow >= 2 && scale < SCALES.length - 1) { scale++; slow = 0; } } else slow = 0; } }
  }

  function over_(): void { if (!session) return; session = null; space = null; layer = null; out?.dispose(); out = null; for (const q of hands.values()) all.remove(q.root); hands.clear(); all.visible = false; cardUp = false; h.desk()?.lift(false); h.size(null); const p = h.nav.settleAt(at.x, at.z); at.x = p.x; at.z = p.z; at.y = h.eye; h.onChange(false); }
  function leave(): void { const s = session; if (!s) return; over_(); void s.end().catch(() => undefined); }
  return {
    get on() { return !!session; },
    async enter() {
      const xr = (navigator as Navigator & { xr?: XRSystem }).xr; if (!xr || session || starting) return; starting = true;
      try {
        const s = await xr.requestSession("immersive-vr", { optionalFeatures: ["local-floor", "hand-tracking"] });
        try {
          if (!gl.getContextAttributes()?.xrCompatible) await gl.makeXRCompatible(); const l = new XRWebGLLayer(s, gl, { antialias: false, depth: false, stencil: false, alpha: false }); await s.updateRenderState({ baseLayer: l, depthNear: 0.03, depthFar: 100 });
          rig.y = 0; let ref: XRReferenceSpace; try { ref = await s.requestReferenceSpace("local-floor"); } catch { ref = await s.requestReferenceSpace("local"); rig.y = h.eye; }
          session = s; space = ref; layer = l; out = new THREE.WebGLRenderTarget(l.framebufferWidth, l.framebufferHeight, { depthBuffer: false }); (renderer as unknown as { setRenderTargetFramebuffer(t: THREE.WebGLRenderTarget, f: WebGLFramebuffer | null): void }).setRenderTargetFramebuffer(out, l.framebuffer ?? null);
        } catch (e) { void s.end().catch(() => undefined); throw e; }
        s.addEventListener("end", over_); placed = false; blink = 0; jump = null; sized = ""; n = acc = slow = 0; scale = isStandalone() ? 2 : 0; last = 0; all.visible = true; h.desk()?.lift(true); h.onChange(true); s.requestAnimationFrame(loop);
      } finally { starting = false; }
    },
    leave, dispose() { leave(); h.scene.remove(all); for (const t of trash) t.dispose(); },
  };
}
