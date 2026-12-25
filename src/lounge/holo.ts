/**
 * The map over the lounge table: all of Vibe City as light, thrown up by a
 * puck on the travertine. The lines and points were taken off the real city
 * (scripts/lounge/holo-scan.mjs), so what turns over the table is the place
 * itself, and the bus going round it is where the bus is.
 *
 * Everything is additive and drawn into the room's own picture before the
 * lens, so it blooms, shows in the floor and hides behind a glass like
 * anything else here. The room gets its light back through `uHolo`.
 */
import * as THREE from "three";
import type { Desk, DeskInfo, Live, LiveContext } from "./def";
import { CARS, buildTrack, carIndex, headIndex, lapClock } from "@/city/park/track";
import { FAR, HOLO_PLACES, HOME, NEAR, heldTo, placeAt, toCity, toTable, viewOf, type HoloPlace, type V3, type View } from "./holoMap";

const FILE = "holo.bin";
const LO: V3 = [-1200, -64, -1000], HI: V3 = [1200, 704, 1000];
const TABLE = { x: 0.55, y: 0.42, z: 0.95 };
const BED = { x0: -700, z0: -780, step: 3 };

/** City to table, and what the edge of the light and the scan do to it. Shared by lines, points and pips. */
const PLACE = /* glsl */ `
precision highp float;
uniform vec4 uMap;      // the city point in the middle, lounge metres a city metre
uniform vec2 uTurn;     // cos, sin
uniform vec4 uDisc;     // middle of the disc, its radius
uniform float uUp;      // 0 shut, 1 open
uniform float uCap;     // how tall it may stand
uniform float uTime;
uniform vec4 uPick;     // the place somebody is looking at, how strongly
varying float vLit; varying float vHot; varying float vHigh;
vec3 onTable(vec3 w, float seed) {
  vec3 q = (w - uMap.xyz) * uMap.w; q.xz = vec2(q.x * uTurn.x + q.z * uTurn.y, -q.x * uTurn.y + q.z * uTurn.x);
  float d = length(q.xz) / uDisc.w, front = uUp * 1.35 - .12, t = clamp((front - d) / .22 + seed * .25, 0., 1.);
  vHigh = q.y / uDisc.w; vLit = smoothstep(1., .9, d) * smoothstep(-.27, -.2, q.y) * smoothstep(uCap + .03, uCap, vHigh) * t;
  vHot = exp(-sq((front - d) / .035)) * step(uUp, .999);
  q.y *= t * t * (3. - 2. * t); q.y += (1. - t) * .05 * (seed - .3);
  return uDisc.xyz + q;
}
`.replace("vec3 onTable", "float sq(float x) { return x * x; }\nvec3 onTable");
const DRAW_VERT = PLACE + /* glsl */ `
uniform vec3 uLo, uSpan; uniform float uPx, uGain;
attribute float seed;
varying vec3 vC;
void main() {
  vec3 w = uLo + position * uSpan; vec3 p = onTable(w, seed); vec4 v = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v;
  float near = uPick.w * smoothstep(1., .55, length((w.xz - uPick.xy)) / uPick.z);
  vec3 cool = mix(vec3(.02, .33, 1.), vec3(.2, .8, 1.15), clamp(vHigh * 1.5 + .1, 0., 1.)); vC = mix(cool, vec3(1.25, .74, .28), near * .8);
  float k = uGain * vLit * (1. + near * .7) + vHot * .9; k *= mix(1.25, .55, clamp((-v.z - .7) / 1.9, 0., 1.));
#ifdef POINT
  float tw = .75 + .25 * sin(uTime * (1. + seed * 3.) + seed * 60.); k *= tw; float s = uPx / max(-v.z, .1); gl_PointSize = clamp(s * (.7 + seed * .6), 1., 7.); k *= min(1., s * s) ; 
#endif
  vC *= k; if (vLit + vHot < .004) gl_Position = vec4(9., 9., 9., 1.);
}
`;
const DRAW_FRAG = /* glsl */ `
precision highp float; varying vec3 vC;
void main() {
#ifdef POINT
  vec2 q = gl_PointCoord * 2. - 1.; float a = max(0., 1. - dot(q, q)); gl_FragColor = vec4(vC * a * a * 1.6, 1.);
#else
  gl_FragColor = vec4(vC, 1.);
#endif
}
`;
const FLAT_VERT = /* glsl */ `varying vec2 vQ; varying vec3 vP; void main() { vQ = position.xz; vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
/** The sea, by depth: contours, a hundred metre grid, and the coast alight. */
const SEA_FRAG = /* glsl */ `
precision highp float; varying vec2 vQ; varying vec3 vP;
uniform sampler2D tBed; uniform vec4 uMap, uDisc, uBed; uniform vec2 uTurn; uniform float uUp, uTime, uGain; uniform vec3 uEye;
float line(float v, float w) { float f = abs(fract(v - .5) - .5) / max(fwidth(v), 1e-5); return 1. - smoothstep(w, w + 1., f); }
void main() {
  float d = length(vQ); if (d > 1.) discard; vec2 q = vQ * uDisc.w / uMap.w; vec2 w = uMap.xz + vec2(q.x * uTurn.x - q.y * uTurn.y, q.x * uTurn.y + q.y * uTurn.x);
  vec2 uv = (w - uBed.xy) / uBed.zw; float inside = step(0., min(uv.x, uv.y)) * step(max(uv.x, uv.y), 1.); float bed = mix(-24., texture2D(tBed, uv).r * 255. / 9. - 24., inside);
  float front = uUp * 1.35 - .12, on = smoothstep(front, front - .1, d), edge = smoothstep(1., .82, d); vec3 c = vec3(0.);
  float land = smoothstep(-.3, .3, bed); c += vec3(.01, .13, .34) * (1. - land) * (.05 + .12 * smoothstep(-22., 0., bed));
  float cg = line(bed / 4., .1) * (1. - land) * inside; c += vec3(.04, .42, .9) * cg * .20;
  float coast = 1. - smoothstep(.3, 1.5, abs(bed) / max(fwidth(bed), 1e-4)); c += vec3(.05, .62, 1.) * coast * .62 * inside;
  vec2 g = w / 100.; float gr = max(line(g.x, .0), line(g.y, .0)); c += vec3(.03, .3, .7) * gr * .10;
  c += vec3(.01, .09, .22) * land * .35;
  float ping = fract(uTime * .11) * 1.25; c += vec3(.05, .45, .9) * exp(-pow((d - ping) / .018, 2.)) * .22 * (1. - ping / 1.25);
  c += vec3(.5, .95, 1.) * exp(-pow((d - front) / .02, 2.)) * step(uUp, .999) * 1.2;
  float nv = abs(normalize(uEye - vP).y); gl_FragColor = vec4(c * on * edge * uGain * mix(.6, 1., nv), 1.);
}
`;
/** The rings round it: a compass rose that turns with the city, and a slower one that does not. */
const RING_FRAG = /* glsl */ `
precision highp float; varying vec2 vQ; varying vec3 vP;
uniform vec2 uTurn; uniform float uUp, uTime, uGain, uZoom;
float band(float d, float a, float b) { float f = fwidth(d); return smoothstep(a - f, a + f, d) * smoothstep(b + f, b - f, d); }
void main() {
  float d = length(vQ); if (d < .97 || d > 1.2) discard; float a = atan(vQ.y, vQ.x), t = atan(uTurn.y, uTurn.x), deg = 57.29578;
  float open = smoothstep(0., .5, uUp); vec3 c = vec3(0.); vec3 cy = vec3(.12, .62, 1.);
  c += cy * band(d, 1.012, 1.016) * 1.1;
  float x = (a + t) * deg, m5 = abs(fract(x / 5. + .5) - .5) * 5., m30 = abs(fract(x / 30. + .5) - .5) * 30.; float w = fwidth(x) ; if (w > 90.) w = .3;
  c += cy * (smoothstep(.16 + w, .16, m5) * band(d, 1.022, 1.034) * .55 + smoothstep(.3 + w, .3, m30) * band(d, 1.022, 1.052) * 1.3);
  float n = abs(mod(x + 90. + 180., 360.) - 180.); c += vec3(1.2, .72, .26) * smoothstep(1.7, 1.2, n + (d - 1.022) * 40.) * band(d, 1.022, 1.06) * 1.6;
  float s = fract((a + uTime * .06) / 6.2831853 * 3.); c += cy * band(d, 1.085, 1.092) * smoothstep(0., .02, s) * smoothstep(.62, .6, s) * .6;
  float s2 = fract((a - uTime * .035) / 6.2831853 * 2.); c += cy * band(d, 1.105, 1.13) * smoothstep(.0, .3, s2) * smoothstep(.31, .3, s2) * .16;
  float z = fract((a + 1.5708) / 6.2831853); c += vec3(.35, .9, 1.) * band(d, 1.142, 1.150) * step(abs(z - .5), .11) * .25; c += vec3(.5, .95, 1.) * band(d, 1.139, 1.153) * step(abs(z - .39 - uZoom * .22), .0022) * 2.;
  gl_FragColor = vec4(c * uGain * open, 1.);
}
`;
/** The cone of light from the puck, thickest where you look through the most of it. */
const BEAM_FRAG = /* glsl */ `
precision highp float; varying vec2 vQ; varying vec3 vP; varying vec3 vN; uniform float uUp, uTime, uGain; uniform vec3 uEye; uniform vec2 uSpanY;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  float h = clamp((vP.y - uSpanY.x) / (uSpanY.y - uSpanY.x), 0., 1.), a = atan(vQ.y, vQ.x); float nv = abs(dot(normalize(vN), normalize(uEye - vP)));
  float ray = .55 + .45 * sin(a * 23. + uTime * .3) * sin(a * 9. - uTime * .21); vec3 c = vec3(.05, .36, .85) * pow(1. - h, 1.6) * smoothstep(0., .5, nv) * ray * .22;
  gl_FragColor = vec4(c * uGain * smoothstep(0., .25, uUp), 1.);
}
`;
const BEAM_VERT = /* glsl */ `varying vec2 vQ; varying vec3 vP, vN; void main() { vQ = position.xz; vN = normal; vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const PIP_VERT = PLACE + /* glsl */ `attribute vec4 col; varying vec3 vC; uniform float uPx; void main() { vec3 p = onTable(position, 1.); vec4 v = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v; gl_PointSize = clamp(uPx * col.w / max(-v.z, .1), 2., 60.); vC = col.rgb * vLit; if (vLit < .01) gl_Position = vec4(9., 9., 9., 1.); }`;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clampTo = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

export function createHolo(c: LiveContext): Live {
  const { scene, U, phone } = c; const group = new THREE.Group(); group.visible = false; scene.add(group); const trash: { dispose(): void }[] = [];
  let reach = 0.84; const mid: V3 = [TABLE.x, 0.7, TABLE.z];
  const view: View = { x: HOME.x, y: HOME.y, z: HOME.z, r: HOME.r, turn: 0.55 }, want: View = { ...view };
  let open = false, up = 0, cap = 0.56, spin = 0, touched = false, tilt = 0.32, wantTilt = 0.32, hover: string | null = null, pick: HoloPlace | null = null, pickK = 0, loaded = false, loading: Promise<void> | null = null, dead = false, lifted = false;
  const coaster = buildTrack();
  const S = { uMap: { value: new THREE.Vector4() }, uTurn: { value: new THREE.Vector2(1, 0) }, uDisc: { value: new THREE.Vector4(mid[0], mid[1], mid[2], reach) }, uUp: { value: 0 }, uCap: { value: 0.56 }, uTime: U.uTime, uPick: { value: new THREE.Vector4(0, 0, 1, 0) }, uEye: U.uEye };
  const add = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;
  const make = (vertexShader: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>, x: Partial<THREE.ShaderMaterialParameters> = {}) => { const m = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...S, ...uniforms }, ...add, ...x }); trash.push(m); return m; };
  const put = <T extends THREE.Object3D>(o: T, order: number, name: string, mirror = false): T => { o.frustumCulled = false; o.renderOrder = order; o.name = name; group.add(o); if (!mirror || phone) c.hideInFloor.push(o); return o; };
  const gain = { lines: { value: 0.3 }, points: { value: 0.3 }, rail: { value: 0.3 }, flat: { value: 1 } }, px = { value: 2 }, zoom = { value: 0.5 };
  // The puck on the table, the cone and the rings.
  const disc = new THREE.CircleGeometry(1.2, 128); disc.rotateX(-Math.PI / 2); trash.push(disc);
  const ring = put(new THREE.Mesh(disc, make(FLAT_VERT, RING_FRAG, { uGain: gain.flat, uZoom: zoom }, { side: THREE.DoubleSide })), 8, "holo-ring", true);
  const cone = new THREE.CylinderGeometry(1, 0.075, 1, 96, 1, true); trash.push(cone); const beam = put(new THREE.Mesh(cone, make(BEAM_VERT, BEAM_FRAG, { uGain: gain.flat, uSpanY: { value: new THREE.Vector2(TABLE.y + 0.02, mid[1]) } }, { side: THREE.DoubleSide })), 7, "holo-beam", true);
  const puck = new THREE.Mesh(disc, make(FLAT_VERT, `precision highp float; varying vec2 vQ; varying vec3 vP; uniform float uUp, uTime; void main() { float d = length(vQ); vec3 c = vec3(.25, .8, 1.) * (exp(-pow((d - .8) / .05, 2.)) * 3. + exp(-pow((d - .45) / .04, 2.)) * 1.6 * (.8 + .2 * sin(uTime * 3.)) + exp(-d * d * 6.) * .9); gl_FragColor = vec4(c * uUp, 1.); }`, {})); put(puck, 7, "holo-puck", true); puck.position.set(TABLE.x, TABLE.y + 0.012, TABLE.z); puck.scale.setScalar(0.085);
  const seaMat = make(FLAT_VERT, SEA_FRAG, { tBed: { value: null }, uBed: { value: new THREE.Vector4() }, uGain: gain.flat }, { side: THREE.DoubleSide }); const sea = put(new THREE.Mesh(disc, seaMat), 8, "holo-sea");
  // What moves: the pips, and a string from each place up to its name.
  const N = 260, pipAt = new THREE.BufferAttribute(new Float32Array(N * 3), 3), pipC = new THREE.BufferAttribute(new Float32Array(N * 4), 4); const pipG = new THREE.BufferGeometry(); pipG.setAttribute("position", pipAt); pipG.setAttribute("col", pipC); trash.push(pipG);
  put(new THREE.Points(pipG, make(PIP_VERT, `precision highp float; varying vec3 vC; void main() { vec2 q = gl_PointCoord * 2. - 1.; float d = dot(q, q); gl_FragColor = vec4(vC * (exp(-d * 9.) * 2.2 + exp(-d * 2.5) * .35 * max(0., 1. - d)), 1.); }`, { uPx: px })), 9, "holo-pips");

  async function load(): Promise<void> {
    const buf = await fetch(`${c.def.base}${FILE}?v=${c.def.version}`).then((r) => { if (!r.ok) throw new Error(`${FILE}: ${r.status}`); return r.arrayBuffer(); }); if (dead) return;
    const [ne, np, w, h] = new Uint32Array(buf, 0, 4); const lo = { value: new THREE.Vector3(...LO) }, span = { value: new THREE.Vector3(HI[0] - LO[0], HI[1] - LO[1], HI[2] - LO[2]) };
    const cut = (from: number, n: number, pair: boolean) => { const src = new Uint16Array(buf.slice(20 + from * 6, 20 + (from + n) * 6)), a = new Uint16Array(n * 4), s = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { a[i * 4] = src[i * 3]; a[i * 4 + 1] = src[i * 3 + 1]; a[i * 4 + 2] = src[i * 3 + 2]; s[i * 4] = pair && i & 1 ? s[i * 4 - 4] : Math.random() * 255; } const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(a, 4), 3, 0, true)); g.setAttribute("seed", new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(s, 4), 1, 0, true)); trash.push(g); return g; };
    const half = phone ? 0.5 : 1, le = Math.floor((ne * half) / 2) * 2, lp = Math.floor(np * half);
    put(new THREE.LineSegments(cut(0, le, true), make(DRAW_VERT, DRAW_FRAG, { uLo: lo, uSpan: span, uGain: gain.lines, uPx: px })), 9, "holo-lines");
    put(new THREE.Points(cut(ne, lp, false), make(DRAW_VERT, DRAW_FRAG, { uLo: lo, uSpan: span, uGain: gain.points, uPx: px }, { defines: { POINT: 1 } })), 9, "holo-points", true);
    // The coaster's rails are thinner than the scan could see, so they come from the ride's own track.
    const at: number[] = []; for (let k = 0; k < 2; k++) for (let i = 0; i + 4 < coaster.n; i += 4) for (const j of [i, i + 4]) at.push(coaster.heart[j * 3] - coaster.up[j * 3] * (k ? 1.6 : 0.8), coaster.heart[j * 3 + 1] - coaster.up[j * 3 + 1] * (k ? 1.6 : 0.8), coaster.heart[j * 3 + 2] - coaster.up[j * 3 + 2] * (k ? 1.6 : 0.8)); const rail = new THREE.BufferGeometry(); rail.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); rail.setAttribute("seed", new THREE.Float32BufferAttribute(new Float32Array(at.length / 3).fill(0.4), 1)); trash.push(rail);
    put(new THREE.LineSegments(rail, make(DRAW_VERT, DRAW_FRAG, { uLo: { value: new THREE.Vector3() }, uSpan: { value: new THREE.Vector3(1, 1, 1) }, uGain: gain.rail, uPx: px })), 9, "holo-rails");
    const bed = new THREE.DataTexture(new Uint8Array(buf.slice(20 + (ne + np) * 6)), w, h, THREE.RedFormat); bed.minFilter = bed.magFilter = THREE.LinearFilter; bed.unpackAlignment = 1; bed.needsUpdate = true; trash.push(bed); seaMat.uniforms.tBed.value = bed; seaMat.uniforms.uBed.value.set(BED.x0, BED.z0, w * BED.step, h * BED.step); loaded = true;
  }
  const ready = () => (loading ??= load().catch((e) => { console.error("[lounge] map", e); loading = null; }));

  // ---- Where you are looking on it.
  const home = () => { pick = null; Object.assign(want, { x: HOME.x, y: HOME.y, z: HOME.z, r: HOME.r }); };
  const goto = (p: HoloPlace) => { pick = p; touched = true; Object.assign(want, viewOf(p, Date.now() / 1000)); };
  const now = () => Date.now() / 1000; const v3 = new THREE.Vector3();
  const screen = (p: V3, cam: THREE.Camera, w: number, h: number): { x: number; y: number; d: number } | null => { v3.set(...p).project(cam); return v3.z > 1 ? null : { x: (v3.x * 0.5 + 0.5) * w, y: (0.5 - v3.y * 0.5) * h, d: v3.z }; };
  const nearest = (x: number, y: number, r: number): HoloPlace | null => { let best: HoloPlace | null = null, d = r; for (const l of tags) { if (!l.on) continue; const e = Math.hypot(l.sx - x, l.sy - y); if (e < d) { d = e; best = l.p; } } return best; };

  // ---- Names, in the page over the picture.
  const layer = document.createElement("div"); layer.style.cssText = "position:absolute;inset:0;overflow:hidden;pointer-events:none;font:600 12.5px/1 Manrope,system-ui,sans-serif;letter-spacing:.01em"; c.overlay.appendChild(layer);
  const order = [...HOLO_PLACES].sort((a, b) => (b.big ? 1 : 0) - (a.big ? 1 : 0));
  const tags = order.map((p) => {
    const e = document.createElement("div"); e.style.cssText = "position:absolute;left:0;top:0;white-space:nowrap;opacity:0;transition:opacity .22s,color .2s;will-change:transform;color:#c9f1ff;text-shadow:0 0 3px rgba(0,14,32,.95),0 0 6px rgba(0,20,44,.9),0 0 14px rgba(20,130,220,.9)"; const s = document.createElement("span"); s.textContent = p.name; s.style.cssText = "position:absolute;left:0;bottom:7px;transform:translateX(-50%);padding:3px 6px;border-radius:6px;background:rgba(3,12,24,.5)"; const l = document.createElement("i"); l.style.cssText = "position:absolute;left:0;bottom:0;width:1px;height:6px;background:currentColor;opacity:.7"; e.append(s, l); layer.appendChild(e); return { p, e, on: false, shown: false, sx: 0, sy: 0, w: p.name.length * 6.9 + 20 };
  });
  function names(cam: THREE.Camera, w: number, h: number): void {
    const t = now(); const boxes: [number, number, number, number][] = []; const show = open && up > 0.8 && loaded; const wide = view.r > 260;
    const list = [...tags].sort((a, b) => rank(b) - rank(a));
    for (const l of list) {
      const a = placeAt(l.p, t), q = toTable(a, view, reach, mid), d = Math.hypot(q[0] - mid[0], q[2] - mid[2]) / reach; l.on = false; const s = show && d < 0.93 && q[1] > TABLE.y + 0.05 && q[1] - mid[1] < reach * (cap + 0.06) ? screen(q, cam, w, h) : null; const strong = l.p === pick || l.p.id === hover;
      if (s && s.x > 4 && s.x < w - 4 && s.y > 60 && s.y < h - 40) {
        l.on = true; l.sx = s.x; l.sy = s.y; l.e.style.transform = `translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px)`; const b: [number, number, number, number] = [s.x - l.w / 2, s.y - 26, s.x + l.w / 2, s.y]; const free = boxes.every((o) => b[2] < o[0] || b[0] > o[2] || b[3] < o[1] || b[1] > o[3]);
        const ok = strong || (free && (!wide || l.p.big || !!l.p.now || (view.r < 400 && !phone))); if (ok) boxes.push(b); l.shown = ok;
      } else l.shown = false;
      l.e.style.opacity = l.shown ? (strong ? "1" : d > 0.8 ? "0.7" : "1") : "0"; l.e.style.color = strong ? "#ffd99a" : l.p.now ? "#b4ffe9" : "#e2f6ff";
    }
  }
  const rank = (l: { p: HoloPlace; shown: boolean }) => (l.p === pick ? 100 : l.p.id === hover ? 50 : 0) + (l.p.big ? 4 : 0) + (l.p.now ? 2 : 0) + (l.shown ? 1.5 : 0);

  function pips(): void {
    let n = 0; const t = now(); const one = (p: V3, r: number, g: number, b: number, s: number) => { if (n >= N) return; pipAt.setXYZ(n, ...p); pipC.setXYZW(n, r, g, b, s); n++; };
    for (const p of HOLO_PLACES) { const a = placeAt(p, t), hot = p === pick || p.id === hover ? 1 : 0; if (p.now) { for (let i = 0; i < 9; i++) { const q = p.now(t - i * 0.9), k = 1 - i / 9; one([q[0], q[1] - 4, q[2]], 0.25 * k * k, 1.0 * k * k, 0.75 * k * k, i ? 5 : 13); } } else one(a, hot ? 1.5 : 0.35, hot ? 0.9 : 0.85, hot ? 0.35 : 1.1, hot ? 16 : p.big ? 9 : 6); }
    if (view.r < 700) { const head = headIndex(coaster, lapClock(coaster, t).tau); for (let k = 0; k < CARS; k++) { const i = ((Math.round(carIndex(coaster, head, k)) % coaster.n) + coaster.n) % coaster.n; one([coaster.heart[i * 3], coaster.heart[i * 3 + 1], coaster.heart[i * 3 + 2]], 1.5, 0.75, 0.25, 9); } }
    for (let i = n; i < N; i++) pipC.setXYZW(i, 0, 0, 0, 0); pipAt.needsUpdate = pipC.needsUpdate = true; pipG.setDrawRange(0, n);
  }

  /** Where a hand can touch a place: all the way up a tower, not only the top its name hangs from. */
  function body(p: HoloPlace, t: number): V3[] {
    const a = placeAt(p, t), n = p.sky || p.now ? 1 : 5; const out: V3[] = []; for (let i = 0; i < n; i++) { const q = toTable([a[0], a[1] * (1 - i / 5), a[2]], view, reach, mid); if (Math.hypot(q[0] - mid[0], q[2] - mid[2]) < reach * 0.93 && q[1] < mid[1] + reach * (cap + 0.06)) out.push(q); } return out;
  }

  const desk: Desk = {
    get up() { return up; }, get open() { return open; }, get ready() { return loaded; },
    warm() { void ready(); },
    set(on) { if (on === open) return; open = on; if (on) { void ready(); touched = false; home(); Object.assign(view, want, { r: HOME.r * 1.25 }); } else { pick = null; hover = null; } },
    aim(aspect) {
      // A tall screen gets a smaller disc and stands closer.
      const thin = aspect < 0.8; reach = thin ? 0.56 : aspect < 1.25 ? 0.72 : 0.84; const el = lerp(0.2, 1.1, tilt), d = thin ? 1.62 : 1.78, m = thin ? 0.84 : 0.86;
      return { eye: [TABLE.x + Math.cos(el) * d, m + Math.sin(el) * d, TABLE.z], to: [TABLE.x - 0.06, m, TABLE.z], fov: thin ? 60 : aspect < 1.25 ? 56 : 49 };
    },
    drag(dx, dy, h, slide) {
      touched = true; const k = 1 / Math.max(300, h);
      if (slide) { const s = view.r * 2.1 * k, a = Math.cos(view.turn), b = Math.sin(view.turn), u = -dy * s, w = dx * s; pick = null; want.x = clampTo(want.x + u * a - w * b, -760, 1050); want.z = clampTo(want.z + u * b + w * a, -760, 640); return; }
      spin = dx * k * 60 * 2.6; view.turn += dx * k * 2.6; want.turn = view.turn; wantTilt = clampTo(wantTilt + dy * k * 1.5, 0, 1);
    },
    zoom(f) { touched = true; want.r = clampTo(want.r * f, NEAR, FAR); },
    point(x, y) { const p = nearest(x, y, 26); hover = p?.id ?? null; return !!p; },
    tap(x, y, ray) {
      const p = nearest(x, y, phone ? 40 : 30); if (p) { goto(p); return true; }
      // Anywhere else on the disc: bring that spot to the middle.
      const h = mid[1] + (0 - view.y) * (reach / view.r); const k = (h - ray.origin.y) / ray.direction.y; if (!(k > 0)) return false; const qx = ray.origin.x + ray.direction.x * k, qz = ray.origin.z + ray.direction.z * k; if (Math.hypot(qx - mid[0], qz - mid[2]) > reach) return false; const w = toCity(qx, qz, view, reach, mid); pick = null; touched = true; want.x = w.x; want.z = w.z; want.y = 8; want.r = clampTo(want.r * 0.72, NEAR, FAR); return true;
    },
    go(id) { const p = HOLO_PLACES.find((q) => q.id === id); if (p) goto(p); }, home() { home(); wantTilt = 0.32; },
    info(): DeskInfo { return { open, ready: loaded, pick: pick?.id ?? null, home: !pick && Math.abs(want.r - HOME.r) < 2 && Math.abs(want.x - HOME.x) < 2 }; },
    names,
    lift(on) { lifted = on; reach = 0.84; }, middle: () => [mid[0], mid[1], mid[2], reach],
    within: (p) => Math.hypot(p[0] - mid[0], p[2] - mid[2]) < reach * 1.12 && p[1] > mid[1] - 0.22 && p[1] < mid[1] + reach * 0.75,
    hold(a, b) {
      touched = true; spin = 0; pick = null; heldTo(view, a, b, reach, mid); view.x = clampTo(view.x, -760, 1050); view.z = clampTo(view.z, -760, 640); view.r = clampTo(view.r, NEAR, FAR); Object.assign(want, { x: view.x, z: view.z, r: view.r, y: view.y, turn: view.turn });
    },
    aimed(ray) {
      let best: { id: string; d: number } | null = null, k = 0.05; const t = now(); for (const p of HOLO_PLACES) for (const q of body(p, t)) { v3.set(...q); const d = v3.distanceTo(ray.origin); if (d < 0.05) continue; const a = ray.distanceToPoint(v3) / d; if (a < k) { k = a; best = { id: p.id, d }; } } return best;
    },
    closest(p) { let best: string | null = null, k = 0.13; const t = now(); for (const e of HOLO_PLACES) for (const q of body(e, t)) { const d = Math.hypot(q[0] - p[0], (q[1] - p[1]) * 0.6, q[2] - p[2]); if (d < k) { k = d; best = e.id; } } return best; },
    hover(id) { hover = id; }, labels: () => tags.filter((l) => l.shown).map((l) => ({ id: l.p.id, name: l.p.name, at: toTable(placeAt(l.p, now()), view, reach, mid), strong: l.p === pick || l.p.id === hover })),
  };
  return {
    desk,
    update(dt) {
      mid[1] += ((lifted ? 0.98 : 0.7) - mid[1]) * (1 - Math.exp(-dt * 5)); (beam.material as THREE.ShaderMaterial).uniforms.uSpanY.value.y = mid[1]; const goal = open && loaded ? 1 : 0; up += Math.sign(goal - up) * Math.min(Math.abs(goal - up), dt / (goal ? 2.1 : 0.55)); group.visible = up > 0 || open; U.uHolo.value.w = 0; if (!group.visible) { if (layer.style.display !== "none") layer.style.display = "none"; return; } layer.style.display = "";
      if (pick?.now) { const a = placeAt(pick, now()); want.x = a[0]; want.z = a[2]; }
      const s = 1 - Math.exp(-dt * 3.4); for (const k of ["x", "y", "z"] as const) view[k] += (want[k] - view[k]) * s; view.r *= Math.pow(want.r / view.r, s); spin *= Math.exp(-dt * 3); view.turn += (spin + (touched && !pick ? 0 : 0.055)) * dt; tilt += (wantTilt - tilt) * (1 - Math.exp(-dt * 7));
      const k = reach / view.r; S.uMap.value.set(view.x, view.y, view.z, k); S.uTurn.value.set(Math.cos(view.turn), Math.sin(view.turn)); S.uDisc.value.set(mid[0], mid[1], mid[2], reach); S.uUp.value = up; cap = view.r > 330 ? 0.56 : Math.min(1.5, 0.56 + (330 - view.r) * 0.02); S.uCap.value = cap; zoom.value = 1 - Math.log(view.r / NEAR) / Math.log(FAR / NEAR);
      pickK += ((pick || hover ? 1 : 0) - pickK) * (1 - Math.exp(-dt * 6)); const f = pick ?? HOLO_PLACES.find((q) => q.id === hover); if (f) { const a = placeAt(f, now()); S.uPick.value.set(a[0], a[2], f.now ? 24 : f.r * 0.62, pickK); } else S.uPick.value.w = pickK;
      const thick = clampTo(k / (0.84 / 430), 0.3, 3.4); gain.rail.value = 0.6 * Math.pow(thick, 0.3); gain.lines.value = 0.3 * Math.pow(thick, 0.62); gain.points.value = 0.55 * Math.pow(thick, 0.35); px.value = c.lines() * 0.0021 * Math.pow(thick, 0.42);
      ring.position.set(mid[0], mid[1], mid[2]); ring.scale.setScalar(reach); const sy = mid[1] - view.y * k; sea.position.set(mid[0], sy, mid[2]); sea.scale.setScalar(reach); sea.visible = sy > TABLE.y + 0.02; beam.position.set(mid[0], (TABLE.y + 0.02 + mid[1]) / 2, mid[2]); beam.scale.set(reach, mid[1] - TABLE.y - 0.02, reach);
      const fl = 0.97 + 0.03 * Math.sin(performance.now() * 0.013); U.uHolo.value.set(mid[0], mid[1] + 0.1, mid[2], up * fl); pips();
    },
    dispose() { dead = true; layer.remove(); scene.remove(group); for (const t of trash) t.dispose(); },
  };
}
