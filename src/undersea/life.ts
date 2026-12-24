/**
 * Everybody outside: the reef, the fish, a turtle, and a humpback with her calf
 * who come past the glass every minute and a half. The shapes were grown offline
 * (scripts/lounge/undersea/life.py); the swimming is done here, mostly on the GPU.
 */
import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { Live, LiveContext } from "@/lounge/def";
import { COMMON, forRoom } from "@/lounge/shaders";

interface Ix { at: [number, number]; n: number }
interface Shape { n: number; p: number[]; v: [number, number]; i: Ix; l: Ix | null }
interface LifeFile { shapes: Record<string, Shape>; kinds: string[]; reef: { at: [number, number]; n: number; k: number } }

const VERT = /* glsl */ `
precision highp float;
uniform float uTime;
uniform vec3 uP0, uPd;
attribute float give, ao;
varying vec3 vP, vN, vC, vL; varying float vAo, vSeed;
#ifdef REEF
attribute vec4 at, turn; attribute float seed;
vec3 spin(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
#endif
#ifdef FISH
attribute vec4 home, rnd;
uniform vec3 uSpan; uniform vec4 uSwim;   // rate, wander, length, beat
vec3 where(float t) {
  vec3 s = uSpan * vec3(sin(t * uSwim.x), sin(t * uSwim.x * 1.7 + 1.) * .5 + sin(t * uSwim.x * 3.1) * .2, sin(t * uSwim.x * 2. + .6));
  float a = t * (.32 + .22 * rnd.x) + rnd.y * 6.283; return home.xyz + s + uSwim.y * vec3(sin(a) + .4 * sin(a * 2.3 + rnd.z * 6.), .32 * sin(a * 1.3 + rnd.w * 6.), cos(a * .9 + rnd.z * 3.));
}
#endif
#ifdef SWIMMER
uniform vec4 uBeat;   // phase, how strong, half its length, flippers
#endif
void main() {
  vec3 p = uP0 + position * uPd, n = normal; float w = give * 2.; vL = p; vC = color * color; vAo = ao; vSeed = 0.;
#ifdef REEF
  float r = sin(uTime * .85 + at.x * .32 + at.z * .21) + .35 * sin(uTime * 2.1 + at.x * 1.3 + seed * 6.); vec3 q = at.xyz + spin(turn, p) * at.w;
  q += (vec3(.105, -.02, .045) * r + .03 * vec3(sin(uTime * 1.7 + p.x * 21. + seed * 40.), 0., cos(uTime * 1.5 + p.z * 23.))) * w * at.w; n = spin(turn, n); vSeed = seed; p = q; vL = vL * at.w + seed * 9.;
#endif
#ifdef FISH
  vec3 c = where(uTime), f = normalize(where(uTime + .12) - c + 1e-5); f.y *= .6; f = normalize(f); vec3 s = normalize(cross(f, vec3(0., 1., 0.))), u = cross(s, f); float l = uSwim.z * (.8 + .4 * rnd.w); float back = .5 - p.x;
  float b = sin(uTime * uSwim.w * (.85 + .3 * rnd.x) - back * 4.6 + rnd.y * 40.) * (.015 + .10 * back * back); p.z += b; n.x += n.z * b * 1.5; p = c + (f * p.x + u * p.y + s * p.z) * l; n = f * n.x + u * n.y + s * n.z; vSeed = rnd.z;
#endif
#ifdef SWIMMER
  float back = clamp((uBeat.z - p.x) / (2. * uBeat.z), 0., 1.1), a = (.018 + .125 * back * back) * uBeat.y * uBeat.z, ph = uBeat.x - back * 2.7; float dy = a * sin(ph) * .8; float sl = a * cos(ph) * 2.7 * .4 / uBeat.z;
  if (w > 0.) { float g = sin(uBeat.x * uBeat.w + .4) ; p.y += w * g * uBeat.z * .26; p.x -= w * cos(uBeat.x * uBeat.w + .4) * uBeat.z * .07; }
  p.y += dy; n.x += n.y * sl; vec4 W = modelMatrix * vec4(p, 1.); p = W.xyz; n = mat3(modelMatrix) * n;
#endif
  vP = p; vN = n; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}
`;
const FRAG = /* glsl */ `
varying vec3 vP, vN, vC, vL; varying float vAo, vSeed;
uniform sampler2D tPolyp; uniform vec4 uSkin;   // size of the skin's pattern, how deep, shine, light through it
void main() {
  vec3 V = normalize(uEye - vP), N = normalize(vN), base = vC; if (!gl_FrontFacing) N = -N; float ao = vAo, gloss = uSkin.z, thin = uSkin.w; vec3 mirror = vec3(0.);
#ifdef SKIN
  { vec3 q = vL / uSkin.x, a = pow(abs(N), vec3(4.)); a /= a.x + a.y + a.z; float patch_ = smoothstep(.28, .62, texture2D(tPolyp, q.xz * .137 + q.y * .06).z) * smoothstep(.75, .4, texture2D(tPolyp, q.zy * .061 + .3).z * a.x + texture2D(tPolyp, q.xy * .071).z * (1. - a.x)); float deep_ = uSkin.y * mix(.35, 1.1, patch_); vec3 x = texture2D(tPolyp, q.zy).xyz, y = texture2D(tPolyp, q.xz).xyz, z = texture2D(tPolyp, q.xy).xyz; float h = x.z * a.x + y.z * a.y + z.z * a.z; vec2 xx = x.xy * 2. - 1., yy = y.xy * 2. - 1., zz = z.xy * 2. - 1.;
    N = normalize(N + deep_ * (vec3(0., xx.y, xx.x) * a.x + vec3(yy.x, 0., yy.y) * a.y + vec3(zz.x, zz.y, 0.) * a.z)); base *= mix(1., .45 + h * .95, clamp(deep_ * 1.1, 0., .8)); ao *= mix(1., .6 + .6 * h, clamp(deep_, 0., .7)); }
#endif
#ifdef REEF
  base *= mix(vec3(1.22, .96, .82), vec3(.84, 1.02, 1.2), vSeed);
#endif
#ifdef FISH
  float u = .5 - vL.x, v = vL.y; vec3 K = vec3(0.);
#if FISH == 1       // silver, a blue back, a yellow line
  base = mix(vec3(.50, .56, .58), vec3(.05, .17, .26), smoothstep(-.01, .06, v)); base = mix(base, vec3(.75, .55, .08), smoothstep(.016, .008, abs(v - .028)) * step(u, .8)); base = mix(base, vec3(.6, .45, .08), step(.78, u)); mirror = vec3(.75) * smoothstep(.07, .0, v) * step(u, .78);
#elif FISH == 2     // butterflyfish
  base = mix(vec3(.95, .72, .06), vec3(.93, .92, .82), smoothstep(.05, -.10, v + .2 * (u - .4))); K = vec3(smoothstep(.030, .018, abs(u - .13 - v * .10)) + smoothstep(.028, .012, abs(u - .70 + v * .12))); base *= 1. - .93 * clamp(K.x, 0., 1.); base = mix(base, vec3(.95, .70, .05), step(.80, u));
#elif FISH == 3     // anthias
  base = mix(vec3(1., .30, .06), vec3(1., .46, .32), smoothstep(.0, -.10, v)); base = mix(base, vec3(.75, .16, .42), smoothstep(.55, 1., u) * vSeed);
#else               // chromis
  base = mix(vec3(.05, .30, .85), vec3(.22, .62, .95), smoothstep(.04, -.08, v)); base = mix(base, vec3(.85, .62, .05), step(.82, u) * step(.6, vSeed));
#endif
  vec2 e = vec2(u - .10, v - .022); float r = length(e); if (r < .030 && u < .3) base = r < .017 ? vec3(.01) : vec3(.75, .72, .6);
#endif
  // Sunlight, bunched and moving; the blue from everywhere; the hull's own lamps.
  vec3 deep = exp(-vec3(.060, .026, .022) * max(2. - vP.y, -6.) / uSun.y); float nl = dot(N, uSun), sun = max(nl, 0.) * (1. - thin) + thin * (.45 + .55 * nl * nl); vec2 os = onSurface(vP); float w = .16 + .84 * net(os, clamp(log2(length(uEye - vP) * .12), 0., 3.)); w *= smoothstep(.25, .7, ao + .15);
  vec3 S = uSunE * deep * w, E = S * sun / PI; float up = N.y * .5 + .5;
  vec3 day = mix(vec3(.085, .26, .30), vec3(.30, 1.0, 1.15), up * up) * deep, night = mix(vec3(.002, .008, .014), vec3(.013, .045, .075), up * up); E += (day * uWater.x + night * uWater.y) * ao; vec3 fl; vec3 F = floods(vP, fl); float fd = dot(N, fl); E += F * mix(max(fd, 0.), .5 + .5 * fd, .25 + thin * .5) / PI * 1.6 * mix(ao, 1., .4);
  vec3 c = base * E; vec3 H = normalize(V + uSun); float nv = max(dot(N, V), 0.), fr = .02 + .98 * pow(1. - nv, 5.); vec3 R = reflect(-V, N);
  c += S * gloss * pow(max(dot(N, H), 0.), 38.) * step(0., nl) * .55; c += blueness(R) * (fr * gloss * ao + mirror * .75); c += F * mirror * pow(max(dot(R, fl), 0.), 6.) * .5 + mirror * S * pow(max(dot(N, H), 0.), 14.) * .5; c += vC * thin * E * .5;
  gl_FragColor = vec4(inWater(c, vP), 3.);
}
`;
/** Specks drifting in the light. */
const SNOW_VERT = /* glsl */ `
precision highp float; uniform float uTime, uPx; uniform vec3 uEye; attribute float seed; varying float vK; varying vec3 vP;
void main() {
  vec3 b = vec3(20., 8., 9.), p = position * b + vec3(.05, -.045, .02) * uTime * (.6 + seed) + vec3(sin(uTime * .3 + seed * 40.), sin(uTime * .23 + seed * 70.), cos(uTime * .27 + seed * 50.)) * .16;
  p = mod(p, b) + vec3(-10., -1.5, -12.6); float y = p.y - .6; if (p.z * p.z + y * y < 11.4) p.z -= 4.; vP = p; vec4 v = viewMatrix * vec4(p, 1.); float d = -v.z, s = (.004 + .009 * seed * seed * seed) * uPx / max(d, .4); vK = min(1., s * s) * smoothstep(13., 4., d); gl_PointSize = clamp(s, 1.4, 9.); gl_Position = projectionMatrix * v;
}
`;
const SNOW_FRAG = /* glsl */ `
varying float vK; varying vec3 vP;
void main() { vec2 q = gl_PointCoord * 2. - 1.; float a = max(0., 1. - dot(q, q)); vec3 l; vec3 c = uSunE * .10 * (.3 + .9 * net(onSurface(vP), 1.)) + floods(vP, l) * .22 + blueness(vec3(0., .5, -.86)) * .3; gl_FragColor = vec4(c * a * a * vK * .6, 1.); }
`;

const SKIN: Record<string, [number, number, number, number]> = {   // pattern size, depth, shine, light through it
  brain: [0.5, 0.22, 0.05, 0], table: [0.3, 0.45, 0.05, 0.05], stag: [0.22, 0.4, 0.06, 0.1], stagblue: [0.22, 0.4, 0.06, 0.15], fan: [0.2, 0.3, 0.03, 0.4], fanred: [0.2, 0.3, 0.03, 0.4], anemone: [0.5, 0.08, 0.25, 0.65], tubes: [0.35, 0.5, 0.03, 0.12], tubesviolet: [0.35, 0.5, 0.03, 0.12],
  fingers: [0.24, 0.5, 0.05, 0.1], soft: [0.2, 0.35, 0.08, 0.5], cabbage: [0.4, 0.35, 0.05, 0.22], barrel: [0.45, 0.55, 0.03, 0.05], whips: [0.2, 0.3, 0.03, 0.2], star: [0.2, 0, 0.05, 0.4], rock: [0.8, 0.8, 0.03, 0], rock2: [0.8, 0.8, 0.03, 0], floor: [0.95, 0.6, 0.02, 0],
};
/** Seconds from one visit of the whale to the next, and when into a visit she is in the middle of the glass. */
export const WHALE = { every: 92, mid: 27 };

export function createLife({ scene, U, data, phone, hideInFloor, def, lines }: LiveContext): Live {
  const file = JSON.parse(new TextDecoder().decode(data.files["life.json"])) as LifeFile, buf = data.files["life.bin"]; const trash: { dispose(): void }[] = []; const src = (r: [number, number]) => new Uint8Array(buf, r[0], r[1]); const frag = forRoom(COMMON, def) + FRAG;
  let alive = true;

  function shape(name: string, light: boolean): THREE.BufferGeometry {
    const s = file.shapes[name], S = 16, v = new Uint8Array(s.n * S); MeshoptDecoder.decodeGltfBuffer(v, s.n, S, src(s.v), "ATTRIBUTES", "NONE"); const ix = light && s.l ? s.l : s.i, raw = new Uint8Array(ix.n * 2); MeshoptDecoder.decodeGltfBuffer(raw, ix.n, 2, src(ix.at), "TRIANGLES", "NONE");
    const g = new THREE.BufferGeometry(), a16 = new THREE.InterleavedBuffer(new Uint16Array(v.buffer), 8), a8 = new THREE.InterleavedBuffer(new Int8Array(v.buffer), 16), u8 = new THREE.InterleavedBuffer(v, 16);
    g.setAttribute("position", new THREE.InterleavedBufferAttribute(a16, 3, 0, true)); g.setAttribute("give", new THREE.InterleavedBufferAttribute(a16, 1, 3, true)); g.setAttribute("normal", new THREE.InterleavedBufferAttribute(a8, 3, 8, true)); g.setAttribute("color", new THREE.InterleavedBufferAttribute(u8, 3, 12, true)); g.setAttribute("ao", new THREE.InterleavedBufferAttribute(u8, 1, 15, true));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(raw.buffer), 1)); trash.push(g); return g;
  }
  function body(name: string, defines: Record<string, number>, skin: [number, number, number, number], extra: Record<string, THREE.IUniform> = {}): THREE.ShaderMaterial {
    const p = file.shapes[name].p; const m = new THREE.ShaderMaterial({ vertexShader: "attribute vec3 color;\n" + VERT, fragmentShader: frag, defines, side: THREE.DoubleSide, blending: THREE.NoBlending, uniforms: { ...U, uP0: { value: new THREE.Vector3(p[0], p[1], p[2]) }, uPd: { value: new THREE.Vector3(p[3], p[4], p[5]) }, uSkin: { value: new THREE.Vector4(...skin) }, ...extra } }); trash.push(m); return m;
  }
  const put = (g: THREE.BufferGeometry, m: THREE.Material, hide: boolean) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.matrixAutoUpdate = false; o.matrixWorldAutoUpdate = false; scene.add(o); if (hide) hideInFloor.push(o); return o; };
  const inst = (g: THREE.BufferGeometry, n: number, attrs: Record<string, [Float32Array, number]>) => { const i = new THREE.InstancedBufferGeometry(); i.index = g.index; for (const k in g.attributes) i.setAttribute(k, g.attributes[k]); for (const k in attrs) i.setAttribute(k, new THREE.InstancedBufferAttribute(attrs[k][0], attrs[k][1])); i.instanceCount = n; trash.push(i); return i; };

  // ---- The reef. What is close gets every triangle; the rest gets the light set, and the floor does not mirror any of it.
  const R = new Float32Array(buf.slice(file.reef.at[0], file.reef.at[0] + file.reef.at[1])), K = file.reef.k; const heads: [number, number, number][] = [];
  put(shape("floor", phone), body("floor", { SKIN: 1 }, SKIN.floor), true);
  file.kinds.forEach((name, k) => {
    const close: number[] = [], far: number[] = []; for (let i = 0; i < file.reef.n; i++) if (R[i * K] === k) { const x = R[i * K + 1], z = R[i * K + 3]; const near = z > -7.6 && Math.abs(x) < 10; if (phone && !near && i % 2) continue; (near && !phone ? close : far).push(i); if (z > -12 && Math.abs(x) < 11 && R[i * K + 2] > -0.4) heads.push([x, R[i * K + 2] + 0.55, z]); }
    const mat = body(name, SKIN[name][1] ? { REEF: 1, SKIN: 1 } : { REEF: 1 }, SKIN[name]);
    for (const [list, light] of [[close, false], [far, true]] as const) {
      if (!list.length) continue; const at = new Float32Array(list.length * 4), turn = new Float32Array(list.length * 4), seed = new Float32Array(list.length); list.forEach((i, j) => { at.set(R.subarray(i * K + 1, i * K + 5), j * 4); turn.set(R.subarray(i * K + 5, i * K + 9), j * 4); seed[j] = R[i * K + 9]; });
      put(inst(shape(name, light), list.length, { at: [at, 4], turn: [turn, 4], seed: [seed, 1] }), mat, true);
    }
  });

  // ---- Fish. Each knows where it belongs; the shader has it wander about that, and carries the whole school along.
  let r0 = 7; const rnd = () => ((r0 = (r0 * 16807) % 2147483647) - 1) / 2147483646;
  const school = (name: string, look: number, n: number, home: (i: number) => [number, number, number], span: [number, number, number], swim: [number, number, number, number], shine: number) => {
    n = phone ? Math.ceil(n * 0.45) : n; const h = new Float32Array(n * 4), q = new Float32Array(n * 4); for (let i = 0; i < n; i++) { h.set(home(i), i * 4); for (let k = 0; k < 4; k++) q[i * 4 + k] = rnd(); }
    return put(inst(shape(name, phone), n, { home: [h, 4], rnd: [q, 4] }), body(name, { FISH: look }, [1, 0, shine, 0.1], { uSpan: { value: new THREE.Vector3(...span) }, uSwim: { value: new THREE.Vector4(...swim) } }), false);
  };
  const g3 = () => (rnd() + rnd() + rnd()) / 1.5 - 1; const coral = (y: number, s: number) => (): [number, number, number] => { const c = heads.length ? heads[Math.floor(rnd() * heads.length)] : [0, 1, -7]; return [c[0] + g3() * s, c[1] + y + rnd() * s * 0.7, Math.min(-4.3, c[2] + g3() * s)]; };
  school("swift", 1, 460, () => [-1 + g3() * 4.6, 3.9 + g3() * 1.5, -10 + g3() * 2.4], [12, 1.1, 2.6], [0.085, 0.45, 0.30, 11], 0.9);
  school("dart", 3, 260, coral(0.1, 0.8), [0.12, 0.05, 0.1], [0.5, 0.38, 0.085, 17], 0.3);
  school("dart", 4, 190, coral(0.5, 1.2), [0.2, 0.1, 0.15], [0.4, 0.5, 0.075, 16], 0.35);
  school("disc", 2, 34, coral(0.25, 0.9), [0.5, 0.12, 0.3], [0.13, 0.7, 0.17, 8], 0.25);

  // ---- The big ones.
  const beat = (l: number, fl: number): THREE.IUniform<THREE.Vector4> => ({ value: new THREE.Vector4(0, 1, l, fl) }); const wb = beat(6.2, 0.5), cb = beat(6.2, 0.5), tb = beat(0.6, 1);
  const wg = shape("whale", phone), skin: [number, number, number, number] = [2.6, 0.10, 0.35, 0]; const whale = put(wg, body("whale", { SWIMMER: 1, SKIN: 1 }, skin, { uBeat: wb }), false), calf = put(phone ? wg : shape("whale", true), body("whale", { SWIMMER: 1, SKIN: 1 }, skin, { uBeat: cb }), false); const turtle = put(shape("turtle", phone), body("turtle", { SWIMMER: 1, SKIN: 1 }, [0.5, 0.12, 0.3, 0], { uBeat: tb }), false);
  const m = new THREE.Matrix4(), e = new THREE.Euler(0, 0, 0, "YZX"), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), one = new THREE.Vector3(), q4 = new THREE.Quaternion();
  const stand = (o: THREE.Mesh, path: (t: number, to: THREE.Vector3) => void, t: number, s: number, roll: number) => { path(t, v1); path(t + 0.4, v2); const dx = v2.x - v1.x, dy = v2.y - v1.y, dz = v2.z - v1.z; e.set(roll, Math.atan2(-dz, dx), Math.atan2(dy, Math.hypot(dx, dz))); m.compose(v1, q4.setFromEuler(e), one.setScalar(s)); o.matrix.copy(m); o.matrixWorld.copy(m); };
  /** In from the left, along the glass, a slow lean in to look, and away up the reef. */
  const cow = (t: number, to: THREE.Vector3) => { const k = t - WHALE.mid, x = k * 1.35 - 0.6; to.set(x, 3.9 + 0.45 * Math.sin(k * 0.13 + 0.6) + 0.0016 * k * k, -9.6 - 0.0085 * k * k + 0.9 * Math.sin(k * 0.11)); };
  const young = (t: number, to: THREE.Vector3) => { cow(t - 1.1, to); to.y += 1.55 + 0.35 * Math.sin(t * 0.42); to.z += 2.3 + 0.4 * Math.sin(t * 0.31 + 1); to.x -= 1.6 + 0.9 * Math.sin(t * 0.17); };
  const old = (t: number, to: THREE.Vector3) => { const a = t * 0.052 + 2.3; to.set(8.2 * Math.sin(a), 2.65 + 0.8 * Math.sin(a * 2.3 + 1), -6.7 + 1.7 * Math.cos(a)); };

  // ---- Specks.
  const n = phone ? 260 : 900, pos = new Float32Array(n * 3), sd = new Float32Array(n); for (let i = 0; i < n; i++) { pos[i * 3] = rnd(); pos[i * 3 + 1] = rnd(); pos[i * 3 + 2] = rnd(); sd[i] = rnd(); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.BufferAttribute(pos, 3)); sg.setAttribute("seed", new THREE.BufferAttribute(sd, 1)); const px = { value: 1000 }; const sm = new THREE.ShaderMaterial({ vertexShader: SNOW_VERT, fragmentShader: forRoom(COMMON, def) + SNOW_FRAG, uniforms: { ...U, uPx: px }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  trash.push(sg, sm); const snow = new THREE.Points(sg, sm); snow.frustumCulled = false; snow.renderOrder = 1.5; scene.add(snow); hideInFloor.push(snow);

  return {
    update(_dt, time) {
      if (!alive) return; const t = time % WHALE.every; wb.value.x = time * 0.95; cb.value.x = time * 1.75 + 1; tb.value.x = time * 1.5; tb.value.y = 0.15; px.value = lines() * 1.05;
      whale.visible = calf.visible = t < 62; if (whale.visible) { stand(whale, cow, t, 1, 0.16 * Math.exp(-(((t - WHALE.mid) / 7) ** 2))); stand(calf, young, t, 0.4, 0.1 * Math.sin(t * 0.3)); } stand(turtle, old, time, 1.05, -0.22);
    },
    dispose() { alive = false; for (const x of trash) x.dispose(); },
  };
}
