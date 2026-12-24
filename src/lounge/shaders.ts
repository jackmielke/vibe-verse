/**
 * Everything the lounge draws with. The light itself was computed offline
 * (scripts/lounge), so nothing here is a light source to three: surfaces read
 * what reached them from a lightmap and what they mirror from blurred
 * pictures of the room, and the shaders' job is to put those together
 * the way a real surface would.
 *
 * World axes: +x the back wall, -x the glass and the sea, y up, -z the bar.
 */

/** Shared by every surface: the room's reflections, the sky and the sea. */
export const COMMON = /* glsl */ `
precision highp float;
precision highp int;
#define PI 3.14159265
uniform sampler2D tProbes;
uniform vec4 uLevel[7];      // width, height, first texel row, roughness
uniform vec4 uAtlas;         // atlas width, height, pad, scale of the sizes above
uniform vec3 uProbeAt[3];
uniform sampler2D tSkyA;     // golden hour
uniform sampler2D tSkyB;     // blue hour
uniform sampler2D tWaves;    // slopes of a patch of sea
uniform vec4 uSkyMix;        // golden weight, blue weight, their k
uniform vec3 uSun;           // towards the sun
uniform vec3 uSunE;          // its light on a surface facing it, exposed
uniform float uTime;
uniform vec3 uEye;
uniform float uRoll;
uniform float uFrame;
float lum(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
float sq(float x) { return x * x; }
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 level(int l, int probe, vec2 uv) {
  vec4 L = uLevel[l]; float s = uAtlas.w;
  vec2 px = vec2(uAtlas.z + uv.x * L.x, L.z + clamp(uv.y * L.y, .5, L.y - .5));
  px.x += float(probe) * uAtlas.x / 3.;
  return textureLod(tProbes, vec2(px.x / uAtlas.x, 1. - px.y / uAtlas.y), 0.).rgb;
}
vec2 lonlat(vec3 d) { return vec2(.5 + atan(d.z, d.x) / (2. * PI), acos(clamp(d.y, -1., 1.)) / PI); }
vec3 blurred(int probe, vec3 d, float r) {
  vec2 uv = lonlat(d); int a = 5;
  for (int i = 0; i < 6; i++) if (r < uLevel[i + 1].w) { a = i; break; }
  float t = clamp((r - uLevel[a].w) / (uLevel[a + 1].w - uLevel[a].w), 0., 1.);
  return mix(level(a, probe, uv), level(a + 1, probe, uv), t);
}
vec3 even(int probe, vec3 d) { return level(6, probe, lonlat(d)); }
/** Which of the three pictures to believe, by where you are in the room. */
vec3 whichProbe(vec3 p) {
  float bar = smoothstep(-.7, -1.7, p.z), piano = smoothstep(-1.3, -2.3, p.x) * smoothstep(-.9, .1, p.z);
  return vec3((1. - bar) * (1. - piano), bar, (1. - bar) * piano);
}
/** Where a ray from p leaves the room, seen from a probe. */
vec3 toWall(vec3 p, vec3 d, vec3 at) {
  vec3 lo = vec3(-6.04, 0., -4.5), hi = vec3(6., 3.04, 4.5);
  vec3 q = clamp(p, lo + .01, hi - .01), t = (mix(lo, hi, step(0., d)) - q) / (d + sign(d) * 1e-5 + 1e-6);
  return q + d * min(t.x, min(t.y, t.z)) - at;
}
vec3 mirrored(vec3 p, vec3 d, float r, vec3 w) {
  vec3 c = vec3(0.);
  for (int i = 0; i < 3; i++) if (w[i] > .004) c += w[i] * blurred(i, normalize(toWall(p, d, uProbeAt[i])), r);
  return c;
}
vec3 evenly(vec3 d, vec3 w) {
  vec3 c = vec3(0.);
  for (int i = 0; i < 3; i++) if (w[i] > .004) c += w[i] * even(i, d);
  return c;
}
vec3 undo(vec3 e, float k) { e = min(e * e, vec3(.9965)); return k * e / (1. - e); }
/** The sky, as if you stood on deck. b blurs it (in mips). */
vec3 sky(vec3 d, float b) {
  float a = atan(-d.z, -d.x), el = degrees(asin(clamp(d.y, -1., 1.)));
  vec2 uv = vec2(.5 + degrees(a) / 190., (el + 1.) / 63.);
  uv = clamp(uv, vec2(.002, .0165), vec2(.998));
  vec3 c = vec3(0.);
  if (uSkyMix.x > 0.) c += uSkyMix.x * undo(textureLod(tSkyA, uv, b).rgb, uSkyMix.z);
  if (uSkyMix.y > 0.) c += uSkyMix.y * undo(textureLod(tSkyB, uv, b).rgb, uSkyMix.w);
  return c;
}
`;

/** What living things do to the light: the sun they block, and the dark under and beside them. */
const PEOPLE = /* glsl */ `
uniform sampler2D tPeople;   // the sun's own view of everybody in the room: how far away they are
uniform mat4 uSunM;
uniform vec4 uSunBox;        // one metre in that picture (x, y), its depth in metres, unused
uniform int uBlobs;
uniform vec4 uBlob[30];      // everybody as five soft balls: x, y, z, radius
/** How much of the sun reaches p past whatever is in the picture. Edges soften with distance, as they do. */
float past(sampler2D seen, vec3 p) {
  vec3 h = (uSunM * vec4(p, 1.)).xyz; if (min(h.x, h.y) < 0. || max(h.x, h.y) > 1.) return 1.;
  float a0 = hash(gl_FragCoord.xy + uFrame * 17.) * 6.283, b = .02 / uSunBox.z, near = 0., n = 0.;
  for (int i = 0; i < 6; i++) { float a = a0 + float(i) * 2.4, r = sqrt((float(i) + .5) / 6.) * .035; float z = textureLod(seen, h.xy + vec2(cos(a), sin(a)) * r * uSunBox.xy, 0.).r; if (z < h.z - b) { near += h.z - z; n += 1.; } }
  if (n < .5) return 1.;
  float wide = .0055 * near / n * uSunBox.z + .003, lit = 0.;
  for (int i = 0; i < 10; i++) { float a = a0 + 1. + float(i) * 2.4, r = sqrt((float(i) + .5) / 10.) * wide; lit += step(h.z - b, textureLod(seen, h.xy + vec2(cos(a), sin(a)) * r * uSunBox.xy, 0.).r); }
  return lit / 10.;
}
/** How much of the room's soft light bodies leave for a surface at p. */
float beside(vec3 p, vec3 n) {
  float k = 1.;
  for (int i = 0; i < 30; i++) {
    if (i >= uBlobs) break; vec4 b = uBlob[i]; vec3 d = b.xyz - p; float l2 = dot(d, d), r2 = b.w * b.w; if (l2 > r2 * 60.) continue;
    float l = sqrt(l2), c = dot(n, d) / max(l, 1e-4); k *= 1. - clamp((c * .5 + .5) * max(c + b.w / max(l, b.w), 0.) * .5 * r2 / max(l2, r2 * .8), 0., .9);
  }
  return k;
}
`;

const VERT = /* glsl */ `
attribute vec2 lm;
attribute vec3 tint;
uniform vec3 uP0, uPd;
uniform vec2 uU0, uUd;
uniform float uSway;
#ifdef KEYS
attribute float dip;
uniform float uDip[88];
#endif
varying vec3 vP, vN, vT;
varying vec2 vUv, vLm;
void main() {
  vec3 p = uP0 + position * uPd;
#ifdef SWAY
  float h = clamp((2.9 - p.y) / 2.9, 0., 1.);
  p.x += uSway * h * h * (sin(uTime * .55 + p.z * 1.3) * .012 + sin(uTime * .93 + p.z * 3.1) * .006);
#endif
#ifdef KEYS
  p.y -= dip < 0. ? 0. : uDip[int(dip + .5)] * .009;
#endif
  vP = p; vN = normal; vUv = uU0 + uv * uUd; vLm = lm; vT = tint;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}
`;
export const SURFACE_VERT = "precision highp float;\nuniform float uTime;\n" + VERT;

/** Wood, stone, cloth, leather, metal: everything that is not glass. */
export const SURFACE_FRAG = COMMON + PEOPLE + /* glsl */ `
varying vec3 vP, vN, vT;
varying vec2 vUv, vLm;
uniform vec3 uColor;
uniform float uRough, uMetal, uCoat, uFuzz, uNs, uAlpha, uRm;
uniform vec4 uGlow;
uniform sampler2D tC, tN, tR, tLm;
uniform vec2 uTile, uNTile;
uniform float uLmSize;
#ifdef PLANAR
uniform sampler2D tFloor;
uniform mat4 uFloorM;
uniform vec2 uFloorSize;
#endif
vec2 env(float nv, float r) {
  vec4 x = r * vec4(-1., -.0275, -.572, .022) + vec4(1., .0425, 1.04, -.04);
  float a = min(x.x * x.x, exp2(-9.28 * nv)) * x.x + x.y; return vec2(-1.04, 1.04) * a + x.zw;
}
float ggx(float nh, float nv, float nl, float r) {
  float a = r * r, d = a * a / max(PI * sq(nh * nh * (a * a - 1.) + 1.), 1e-7), k = a * .5;
  return d / (4. * (nv * (1. - k) + k) * (nl * (1. - k) + k));
}
void main() {
  vec3 V = normalize(uEye - vP), Ng = normalize(vN);
  if (dot(Ng, V) < 0. && !gl_FrontFacing) Ng = -Ng;
  vec3 N = Ng; vec2 uv = vUv / uTile;
  vec3 dx = dFdx(vP), dy = dFdy(vP);
#ifdef NORMALMAP
  vec2 nu = vUv / uNTile; vec3 m = texture2D(tN, nu).xyz * 2. - 1.;
  vec2 ux = dFdx(nu), uy = dFdy(nu); vec3 pa = cross(dy, N), pb = cross(N, dx);
  vec3 T = pa * ux.x + pb * uy.x, B = pa * ux.y + pb * uy.y; float s = max(dot(T, T), dot(B, B));
  if (s > 0.) { float i = inversesqrt(s) * (gl_FrontFacing ? 1. : 1.); N = normalize(T * m.x * uNs * i + B * m.y * uNs * i + N * m.z); }
#endif
  vec3 base = uColor;
#ifdef TINT
  base *= vT;
#endif
#ifdef COLORMAP
  base *= texture2D(tC, uv).rgb;
#endif
  float r = uRough;
#ifdef ROUGHMAP
  r = clamp(r * texture2D(tR, uv).g * uRm, .02, 1.);
#endif
  // Bumps too small to see still scatter the light.
  vec3 q = fwidth(N); float r0 = r; r = min(1., sqrt(sqrt(sq(r * r) + min(.18, .35 * dot(q, q)))));
  float nv = clamp(dot(N, V), .02, 1.); vec3 w = whichProbe(vP);
  vec3 diffuse = base * (1. - uMetal), f0 = mix(vec3(.04), base, uMetal), c = vec3(0.);
  vec3 all = evenly(N, w); float occ = 1., sunny = 0.;
#ifdef LIGHTMAP
  vec2 tx = vLm * uLmSize; vec2 gx = dFdx(tx), gy = dFdy(tx);
  vec4 L = textureLod(tLm, vLm, clamp(.5 * log2(max(dot(gx, gx), dot(gy, gy))), 0., 1.6));
  vec3 E = max(L.rgb, 0.); float e = lum(E);
  float head = dot(Ng, uSun); if (uSunE.r > .001 && head > .01) sunny = smoothstep(.55, 1.05, L.a * PI / (lum(uSunE) * head));   // as bright as sunlight would make it?
  occ = clamp(e / max(lum(all), 1e-5), 0., 1.);
  if (uBlobs > 0) {
    float soft = beside(vP, Ng), sh = sunny > .01 ? past(tPeople, vP + Ng * .01) : 1.;
    vec3 beam = min(uSunE * max(head, 0.) / PI * sunny, E * .97); E = (E - beam) * soft + beam * sh; sunny *= sh; occ *= soft;
  }
#ifdef NORMALMAP
  float k = clamp(lum(all) / max(lum(evenly(Ng, w)), 1e-5), .45, 1.7);
  float ks = (max(dot(N, uSun), 0.) + .06) / (max(dot(Ng, uSun), 0.) + .06);
  E *= mix(k, clamp(ks, .2, 2.6), sunny);
#endif
  c += diffuse * E;
#ifdef FUZZ
  c += uFuzz * mix(base, vec3(lum(base)), .3) * E * pow(1. - nv, 3.) * 1.6 + uFuzz * .02 * E * pow(1. - nv, 4.);
#endif
#endif
#ifndef LIGHTMAP
  c += diffuse * all;
#endif
  vec3 R = reflect(-V, N); R = normalize(mix(R, N, sq(r) * .6)); if (dot(R, Ng) < 0.) R = normalize(R - Ng * dot(R, Ng) * 1.02);
  vec2 ab = env(nv, r); float so = mix(clamp(occ * 2.2 + .12, 0., 1.), occ, r);
  vec3 spec = mirrored(vP, R, r, w);
#ifdef PLANAR
  {
    vec4 h = uFloorM * vec4(vP, 1.); vec2 fu = h.xy / h.w; float dist = distance(uEye, vP);
    vec2 off = N.xz * vec2(1.); vec3 rx = normalize(cross(vec3(0., 1., 0.), V)); fu += vec2(dot(off, rx.xz), dot(off, normalize(V.xz)) * 1.6) * .09 / max(dist, .6);
    float hi = max(textureLod(tFloor, fu, 4.).a, .02);
    float cone = r * r * hi / max(nv, .16) / (dist + hi) * uFloorSize.y * .55; float lod = clamp(log2(max(cone, 1.)), 0., 6.);
    vec3 s = vec3(0.); float a0 = hash(gl_FragCoord.xy + uFrame * 17.) * 6.283, rad = exp2(lod) * .7;
    for (int i = 0; i < 6; i++) { float a = a0 + float(i) * 2.4, d = sqrt((float(i) + .5) / 6.) * rad; s += min(textureLod(tFloor, fu + vec2(cos(a), sin(a) * 1.5) * d / uFloorSize, max(lod - .6, 0.)).rgb, vec3(40.)); }
    spec = s / 6.; so = mix(1., so, .25);
  }
#endif
  c += spec * (f0 * ab.x + ab.y) * so;
#ifdef FUZZ
#else
  { // the sun itself, too small and bright for the blurred pictures
    float nl = dot(N, uSun);
    if (nl > 0. && uSunE.r > 0.) {
#ifndef LIGHTMAP
      float t = (-6.04 - vP.x) / min(uSun.x, -1e-3); vec3 o = vP + uSun * t; float bay = abs(fract((o.z + 4.5) / 1.8) - .5) * 1.8;
      sunny = smoothstep(.05, .12, o.y) * smoothstep(2.78, 2.7, o.y) * smoothstep(4.1, 3.9, abs(o.z)) * smoothstep(.87, .84, bay) * .7;
#endif
      vec3 H = normalize(V + uSun); float g = ggx(max(dot(N, H), 0.), nv, nl, max(r, .09)); vec3 F = f0 + (1. - f0) * pow(1. - max(dot(V, H), 0.), 5.);
      c += min(g * nl, 60.) * F * uSunE * sunny;
    }
  }
#endif
#ifdef COAT
  { float n1 = clamp(dot(Ng, V), .02, 1.), F = (.04 + .96 * pow(1. - n1, 5.)) * uCoat; vec3 r1 = reflect(-V, normalize(mix(Ng, N, .12)));
    c = c * (1. - F) + mirrored(vP, r1, uCoat < .9 ? .16 : .03, w) * F * mix(clamp(occ * 2.5 + .15, 0., 1.), 1., .3); }
#endif
  c += uGlow.rgb;
#ifdef SHADEGLOW
  c += uGlow.w * base * vec3(1., .60, .30) * (.55 + .45 * nv);
#endif
#ifdef DEBUG
  vec3 dbg = vec3(0.);
#ifdef LIGHTMAP
  dbg = DEBUG == 1 ? E * 2. : dbg;
#endif
  if (DEBUG == 2) dbg = spec; if (DEBUG == 3) dbg = all * 2.; if (DEBUG == 4) dbg = N * .5 + .5; if (DEBUG == 5) dbg = vec3(sunny); if (DEBUG == 6) dbg = vec3(occ); if (DEBUG == 7) dbg = base; if (DEBUG == 8) dbg = vec3(r); c = dbg;
#endif
#ifdef SHEER
  gl_FragColor = vec4(min(c, vec3(400.)), uAlpha);
#else
  gl_FragColor = vec4(min(c, vec3(400.)), max(vP.y, 0.));   // how high it is, for the floor's reflection
#endif
}
`;

/** Somebody from the Vibe Verse: any rig three can animate, lit by this room and nothing else. */
export const GUEST_VERT = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
#include <morphtarget_pars_vertex>
attribute float ao;
uniform mat3 uMapM;
varying vec3 vP, vN; varying vec2 vUv; varying float vAo;
#if defined(USE_COLOR_ALPHA) || defined(USE_COLOR)
varying vec3 vC;
#endif
void main() {
  #include <beginnormal_vertex>
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  vec4 w = modelMatrix * vec4(transformed, 1.); vP = w.xyz; vN = (vec4(normalMatrix * objectNormal, 0.) * viewMatrix).xyz; vUv = (uMapM * vec3(uv, 1.)).xy; vAo = ao;
#if defined(USE_COLOR_ALPHA) || defined(USE_COLOR)
  vC = color.rgb;
#endif
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;
export const GUEST_FRAG = COMMON + PEOPLE + /* glsl */ `
varying vec3 vP, vN; varying vec2 vUv; varying float vAo;
#if defined(USE_COLOR_ALPHA) || defined(USE_COLOR)
varying vec3 vC;
#endif
uniform sampler2D tAir, tRoom, tMap, tEmit;
uniform vec3 uColor, uEmit; uniform float uEmitK, uRough, uMetal, uOpacity, uCut, uCoat, uFloor, uTall, uBorn;
const vec3 AT0 = vec3(-5.75, .08, -4.25), AT1 = vec3(5.75, 2.28, 4.25), GRID = vec3(30., 6., 22.);
/** The baked light in the air: what arrives at g from one of six sides (scripts/lounge/bake.py, air). */
vec3 side(float s, vec3 g) {
  float y0 = floor(g.y); vec2 a = vec2(s * 30. + g.x + .5, y0 * 22. + g.z + .5), b = a + vec2(0., y0 < GRID.y - 1.5 ? 22. : 0.), k = 1. / vec2(180., 132.);
  a *= k; b *= k; return mix(textureLod(tAir, vec2(a.x, 1. - a.y), 0.).rgb, textureLod(tAir, vec2(b.x, 1. - b.y), 0.).rgb, g.y - y0);
}
vec3 air(vec3 p, vec3 n) {
  vec3 g = clamp((p - AT0) / (AT1 - AT0) * (GRID - 1.), vec3(0.), GRID - 1.), q = n * n;
  return q.x * side(n.x > 0. ? 0. : 1., g) + q.y * side(n.y > 0. ? 2. : 3., g) + q.z * side(n.z > 0. ? 4. : 5., g);
}
float mottle(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec2 o = vec2(0., 1.); vec4 a = vec4(hash(i.xy + i.z * 37.), hash(i.xy + o.yx + i.z * 37.), hash(i.xy + o + i.z * 37.), hash(i.xy + o.yy + i.z * 37.)), b = vec4(hash(i.xy + (i.z + 1.) * 37.), hash(i.xy + o.yx + (i.z + 1.) * 37.), hash(i.xy + o + (i.z + 1.) * 37.), hash(i.xy + o.yy + (i.z + 1.) * 37.)); vec4 m = mix(a, b, f.z); return mix(mix(m.x, m.y, f.x), mix(m.z, m.w, f.x), f.y); }
void main() {
  vec3 V = normalize(uEye - vP), N = normalize(vN); vec3 dx = dFdx(vP), dy = dFdy(vP);
#ifdef FLAT
  N = normalize(cross(dx, dy));
#endif
  if (dot(N, V) < 0. && !gl_FrontFacing) N = -N;
#ifdef FLAT
  if (dot(N, V) < 0.) N = -N;
#endif
  vec4 t = texture2D(tMap, vUv); if (t.a * uOpacity < uCut) discard; vec3 base = uColor * t.rgb;
#if defined(USE_COLOR_ALPHA) || defined(USE_COLOR)
  base *= vC;
#endif
  // Arriving: they settle out of gold dust, feet first.
  float edge = 0.; if (uBorn < 1.) { float h = (vP.y - uFloor) / uTall + (mottle(vP * 38.) - .5) * .22 + (mottle(vP * 9.) - .5) * .16, c = uBorn * 1.5 - .25; if (h > c) discard; edge = smoothstep(.16, 0., c - h) * smoothstep(1., .8, uBorn); }
  vec3 q = fwidth(N); float r = clamp(sqrt(sqrt(sq(uRough * uRough) + min(.18, .35 * dot(q, q)))), .08, 1.), nv = clamp(abs(dot(N, V)), .02, 1.);
  vec3 w = whichProbe(vP), E = air(vP + N * .1, N) * 1.3, all = evenly(N, w); float ao = clamp(vAo, 0., 1.);
  vec3 many = max(vec3(ao), ((ao * (2.0404 * base - .3324) - (4.7951 * base - .6417)) * ao + (2.7552 * base + .6903)) * ao);   // light that bounces inside a crease takes its colour
  float occ = clamp(lum(E) / max(lum(all), 1e-5), 0., 1.2) * ao; vec3 c = base * (1. - uMetal) * E * many, f0 = mix(vec3(.04), base, uMetal);
  float nl = dot(N, uSun), sun = 0.;
  if (uSunE.r > .001) {
    if (nl > -.15) { vec3 o = vP + uSun * ((-6.04 - vP.x) / min(uSun.x, -1e-3)); sun = smoothstep(.05, .12, o.y) * smoothstep(2.78, 2.7, o.y) * smoothstep(4.4, 4.3, abs(o.z)); if (sun > 0.) { vec3 p = vP + N * .014; sun *= past(tRoom, p); if (sun > 0.) sun *= past(tPeople, p); } }
    vec3 wrap = clamp((nl + vec3(.12, .06, .04)) / (1. + vec3(.12, .06, .04)), 0., 1.); c += base * (1. - uMetal) * uSunE / PI * wrap * sun * .9 * mix(ao, 1., .6);
  }
  vec4 x = r * vec4(-1., -.0275, -.572, .022) + vec4(1., .0425, 1.04, -.04); vec2 ab = vec2(-1.04, 1.04) * (min(x.x * x.x, exp2(-9.28 * nv)) * x.x + x.y) + x.zw;
  vec3 R = reflect(-V, N), H = normalize(V + uSun); float so = mix(clamp(occ * 1.8 + .08, 0., 1.), clamp(occ, 0., 1.), r), nh = max(dot(N, H), 0.), a2 = sq(r * r);
  c += mirrored(vP, normalize(mix(R, N, sq(r) * .6)), r, w) * (f0 * ab.x + ab.y) * so;
  if (nl > 0.) { float k = r * r * .5, g = a2 / max(PI * sq(nh * nh * (a2 - 1.) + 1.), 1e-7) / (4. * (nv * (1. - k) + k) * (nl * (1. - k) + k)); c += min(g * nl, 40.) * (f0 + (1. - f0) * pow(1. - max(dot(V, H), 0.), 5.)) * uSunE * sun; }
  if (uCoat > 0.) { float F = (.04 + .96 * pow(1. - nv, 5.)) * uCoat; c = c * (1. - F) + mirrored(vP, R, .12, w) * F * so; }
  c += uEmit * uEmitK * texture2D(tEmit, vUv).rgb + vec3(5., 2.3, .7) * edge;
#ifdef SEETHROUGH
  gl_FragColor = vec4(c * uOpacity, uOpacity);
#else
  gl_FragColor = vec4(min(c, vec3(400.)), max(vP.y, 0.));
#endif
}
`;
/** Only how far away things are: for the sun's picture of the room, and of the guests. */
export const DEPTH_VERT = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
#include <morphtarget_pars_vertex>
varying float vD;
void main() {
  #include <skinbase_vertex>
  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(transformed, 1.); vD = gl_Position.z * .5 + .5;
}
`;
export const DEPTH_FRAG = /* glsl */ `varying float vD; void main() { float d = clamp(vD, 0., .9999); gl_FragColor = vec4(floor(d * 255.) / 255., fract(d * 255.), 0., 1.); }`;
export const ROOM_DEPTH_FRAG = /* glsl */ `precision highp float; void main() { gl_FragColor = vec4(1.); }`;

/** Bottles, tumblers, ice: what is behind bends, the edges go dark and bright. */
export const GLASS_FRAG = COMMON + /* glsl */ `
varying vec3 vP, vN, vT;
varying vec2 vUv, vLm;
uniform vec3 uColor;
uniform float uRough, uIor, uThick, uBack;
void main() {
  vec3 V = normalize(uEye - vP), N = normalize(vN); if (dot(N, V) < 0.) N = -N;
  float nv = clamp(dot(N, V), .0, 1.); vec3 w = whichProbe(vP);
  float F = .04 + .96 * pow(1. - nv, 5.);
  vec3 body = pow(max(uColor, vec3(.001)), vec3(uThick / max(nv, .22)));
  // Thick glass shows the room upside down; thin glass shows what is behind it.
  vec3 T = refract(-V, N, 1. / uIor); T = refract(T, normalize(mix(N, -V, .3)), 1.02 * uIor); if (dot(T, T) < .1) T = reflect(-V, N);
  vec3 through = mirrored(vP, normalize(T), uRough + .06, w) * body;
  vec3 back = mirrored(vP, reflect(-V, N), uRough, w);
  float edge = pow(1. - nv, 2.2), solid = 1. - min(min(body.r, body.g), body.b);
  float a = clamp(max(solid, .06 + edge * .85), 0., 1.);
  float nl = max(dot(N, uSun), 0.); vec3 H = normalize(V + uSun); float d = pow(max(dot(N, H), 0.), 900.);
  float t = (-6.04 - vP.x) / min(uSun.x, -1e-3); vec3 o = vP + uSun * t; float bay = abs(fract((o.z + 4.5) / 1.8) - .5) * 1.8;
  float sun = smoothstep(.05, .12, o.y) * smoothstep(2.78, 2.7, o.y) * smoothstep(4.1, 3.9, abs(o.z)) * smoothstep(.87, .84, bay);
  vec3 c = through * a * (1. - F) * mix(.8, 1., nv) + back * F * mix(1., .6, uBack) + uSunE * d * 5. * sun;
  gl_FragColor = vec4(c, clamp(a * (1. - F) + F, 0., 1.) * mix(1., .8, uBack));
}
`;

/** The big panes: nothing but the room's own reflection, strongest at dusk. */
export const PANE_FRAG = COMMON + /* glsl */ `
varying vec3 vP, vN, vT;
varying vec2 vUv, vLm;
void main() {
  vec3 V = normalize(uEye - vP); float nv = abs(V.x), F = .075 + .92 * pow(1. - nv, 5.); if (uEye.x < vP.x) discard;
  vec3 R = vec3(-V.x, V.yz) * vec3(-1., -1., -1.); R = reflect(-V, vec3(1., 0., 0.));
  vec3 c = mirrored(vP + vec3(.05, 0., 0.), R, .0, whichProbe(uEye));
  gl_FragColor = vec4(c * F, F);
}
`;

/** Sky, sea and horizon, on one big dome. */
export const OUTSIDE_VERT = /* glsl */ `
precision highp float;
varying vec3 vD;
uniform vec3 uEye;
void main() { vD = position; vec4 p = projectionMatrix * viewMatrix * vec4(position * 60. + uEye, 1.); gl_Position = p; }
`;
export const OUTSIDE_FRAG = COMMON + /* glsl */ `
varying vec3 vD;
uniform float uHeight;
uniform float uCity;
vec3 deepC() { return uSkyMix.x * vec3(.10, .16, .17) + uSkyMix.y * vec3(.0010, .0022, .0034); }
vec2 slope(vec2 p, float d) {
  vec2 s = vec2(0.); float t = uTime;
  s += (texture2D(tWaves, p / 97. + vec2(.012, .007) * t * .5).xy - .5) * 1.15;
  s += (texture2D(tWaves, (mat2(.8, .6, -.6, .8) * p) / 41. + vec2(-.017, .021) * t * .6).xy - .5) * 1.;
  s += (texture2D(tWaves, (mat2(.28, -.96, .96, .28) * p) / 13. + vec2(.05, .03) * t).xy - .5) * .9;
  return s * .42;
}
void main() {
  vec3 d = normalize(vD); float c0 = cos(uRoll), s0 = sin(uRoll); d.yz = mat2(c0, s0, -s0, c0) * d.yz;
  float dip = -.0026; vec3 c;
  if (d.y > dip) { c = sky(vec3(d.x, max(d.y, 0.), d.z), 0.); }
  else {
    float t = min(uHeight / (-d.y - .0021), 26000.); vec2 p = d.xz * t; vec2 s = slope(p, t);
    vec3 n = normalize(vec3(-s.x, 1., -s.y)), v = -d;
    // Far off you only see the sides of waves that lean your way.
    float far = smoothstep(60., 1800., t); float lost = .012 + .03 * far;
    n = normalize(n + vec3(v.x, 0., v.z) * (.035 + .09 * far));
    float nv = max(dot(n, v), .015), F = .02 + .98 * pow(1. - nv, 5.) / (1. + 9. * lost);
    vec3 r = reflect(d, n); r.y = abs(r.y); vec3 rs = vec3(0.);
    for (int i = 0; i < 4; i++) { float o = (float(i) - 1.2) * lost * 1.6; rs += sky(normalize(vec3(r.x, max(r.y + o, .004), r.z)), 2. + far * 1.5) * .25; }
    c = mix(deepC() * (1. + 1.4 * max(s.x * 1.5, 0.)), rs, clamp(F, 0., 1.));
    vec3 h = normalize(v + uSun); vec2 hs = -h.xz / h.y, ds = hs - s * .9; float v2 = .0045 + .012 * far;
    float glint = exp(-dot(ds, ds) / (2. * v2)) / (2. * PI * v2); float Fs = .02 + .98 * pow(1. - max(dot(v, h), 0.), 5.);
    c += uSunE * glint * Fs / max(4. * pow(h.y, 4.) * max(nv, .05), .02) * .010;
    float haze = 1. - exp(-t / 15000.); vec3 hz = sky(normalize(vec3(d.x, .006, d.z)), 1.5); c = mix(c, hz, haze * .92);
    c = mix(c, hz, smoothstep(-.0052, dip, d.y) * .75);
  }
  // Vibe City, a string of lights where the shore is.
  if (uCity > 0.) {
    float a = degrees(atan(-d.z, -d.x)); float y = degrees(d.y); float in_ = smoothstep(20., 26., a) * smoothstep(66., 52., a);
    if (in_ > 0. && y > -.35 && y < 1.9) {
      float col = floor(a * 7.), top = .10 + .75 * pow(hash(vec2(col, 3.)), 3.) * (1. - abs(a - 43.) / 26.); top += col == 296. ? 1.1 : 0.;
      if (y > -.15 && y < top) { c *= .55; vec2 cell = floor(vec2(a * 28., y * 24.)); vec2 f = fract(vec2(a * 28., y * 24.)) - .5; float on = step(.62, hash(cell)); c += uCity * on * exp(-dot(f, f) * 9.) * mix(vec3(1., .62, .3), vec3(.7, .85, 1.), step(.8, hash(cell + 7.))) * in_; }
      else if (y <= -.15) c += uCity * .22 * in_ * step(.5, hash(vec2(floor(a * 28.), 1.))) * vec3(1., .6, .3) * exp((y + .15) * 14.) * (.6 + .4 * sin(uTime * 2. + a * 90.));
    }
  }
  gl_FragColor = vec4(min(c, vec3(120.)), 3.);
}
`;

export const FLAT_VERT = /* glsl */ `varying vec2 v; void main() { v = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;

/** Three lights in, one evening out. Also rubs out the 8 bit steps. */
export const BLEND_FRAG = /* glsl */ `
precision highp float;
varying vec2 v;
uniform sampler2D t0, t1, t2;
uniform vec2 r0, r1, r2;
uniform vec3 w;
uniform vec2 px;
uniform float uPlain;
vec3 smoothed(sampler2D t, vec2 r) {
  vec3 c = texture2D(t, v).rgb;
  if (uPlain < .5) { vec3 s = c, n = vec3(1.);
    for (int i = 0; i < 12; i++) { float a = float(i) * 2.39996, d = sqrt(float(i) + .7) * 1.35; vec3 q = texture2D(t, v + vec2(cos(a), sin(a)) * d * px).rgb, k = 1. - smoothstep(vec3(.005), vec3(.0125), abs(q - c)); s += q * k; n += k; }
    c = s / n; }
  return exp2(r.x + c * (r.y - r.x)) * step(.002, c);
}
void main() {
  vec3 a = w.x > 0. ? smoothed(t0, r0) * w.x : vec3(0.), c = a;
  if (w.y > 0.) c += smoothed(t1, r1) * w.y;
  if (w.z > 0.) c += smoothed(t2, r2) * w.z;
  gl_FragColor = vec4(c, dot(a, vec3(.2126, .7152, .0722)) );
}
`;

export const DOWN_FRAG = /* glsl */ `
precision highp float; varying vec2 v; uniform sampler2D t; uniform vec2 px; uniform float first;
vec3 s(vec2 o) { vec3 c = min(texture2D(t, v + o * px).rgb, vec3(90.)); return first > .5 ? c / (1. + .06 * max(c.r, max(c.g, c.b))) : c; }
void main() {
  vec3 c = s(vec2(0.)) * .125; c += (s(vec2(-1., -1.)) + s(vec2(1., -1.)) + s(vec2(-1., 1.)) + s(vec2(1., 1.))) * .125;
  c += (s(vec2(-2., 0.)) + s(vec2(2., 0.)) + s(vec2(0., -2.)) + s(vec2(0., 2.))) * .0625; c += (s(vec2(-2., -2.)) + s(vec2(2., -2.)) + s(vec2(-2., 2.)) + s(vec2(2., 2.))) * .03125;
  gl_FragColor = vec4(c, 1.);
}
`;
export const UP_FRAG = /* glsl */ `
precision highp float; varying vec2 v; uniform sampler2D t, big; uniform vec2 px; uniform float k;
void main() {
  vec3 c = vec3(0.); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) c += texture2D(t, v + vec2(x, y) * px).rgb * (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.) / 16.;
  gl_FragColor = vec4(mix(texture2D(big, v).rgb, c, k), 1.);
}
`;
/** While you stand still the picture keeps settling: each frame is a hair to one side. */
export const SETTLE_FRAG = /* glsl */ `
precision highp float; varying vec2 v; uniform sampler2D now, before; uniform float k, uAlive; uniform vec2 px;
void main() {
  vec4 a = texture2D(now, v); if (k >= 1.) { gl_FragColor = a; return; } vec4 b = texture2D(before, v);
  // With company in the room the old picture may only be believed where it could still be true.
  if (uAlive > .5) { vec4 lo = a, hi = a; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec4 q = texture2D(now, v + vec2(x, y) * px); lo = min(lo, q); hi = max(hi, q); } b = clamp(b, lo, hi); }
  gl_FragColor = mix(b, min(a, vec4(400.)), k);
}
`;

/** The camera: bloom, exposure, AgX, vignette, grain. */
export const LENS_FRAG = /* glsl */ `
precision highp float;
varying vec2 v;
uniform sampler2D t, glow;
uniform vec2 size;
uniform float uExposure, uTime, uGrain, uFade, uBloom;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
uniform sampler2D tFilm;
/** Blender's AgX with a medium high contrast look, asked for 32 x 32 x 32 colours (scripts/lounge/film.py). */
vec3 film(vec3 c) {
  c = clamp((log2(max(c, 1e-6)) + 10.) / 16.5, 0., 1.) * 31.; float b = floor(min(c.b, 30.)); vec2 p = vec2(c.r + .5, c.g + .5) / vec2(1024., 32.);
  return mix(texture2D(tFilm, p + vec2(b / 32., 0.)).rgb, texture2D(tFilm, p + vec2((b + 1.) / 32., 0.)).rgb, c.b - b);
}
void main() {
  vec2 px = 1. / size; vec3 c = texture2D(t, v).rgb;
  vec3 b = texture2D(glow, v).rgb; c = mix(c, b, uBloom);
  vec2 q = (v - .5) * vec2(size.x / size.y, 1.); float vig = 1. / pow(1. + dot(q, q) * .32, 2.); c *= vig * uExposure;
  c = film(c); float g = hash(gl_FragCoord.xy + fract(uTime * 7.13) * 311.) + hash(gl_FragCoord.yx + fract(uTime * 3.7) * 173.) - 1.;
  c += g * uGrain * (1. - .6 * abs(2. * dot(c, vec3(.333)) - 1.)); c += (hash(gl_FragCoord.xy + 5.) - .5) / 255.;
  gl_FragColor = vec4(c * uFade, 1.);
}
`;
