/**
 * What the bridge draws with. Like the Owner's Lounge (src/lounge/shaders.ts),
 * the light inside was path traced offline (scripts/bridge), so surfaces read
 * a lightmap and blurred pictures of the room. What is new here is outside:
 * the Earth from 1,600 km, its night side, its thin blue edge, and the Sun
 * coming up over it, all computed per pixel from the station's real geometry.
 *
 * World axes: -x the curved window, +x the back wall and the door, y up.
 */
export { FLAT_VERT, BLEND_FRAG, DOWN_FRAG, UP_FRAG, SETTLE_FRAG, LENS_FRAG, SURFACE_VERT } from "../lounge/shaders";

/** Shared by every surface: the room's reflections. */
const COMMON = /* glsl */ `
precision highp float;
precision highp int;
#define PI 3.14159265
uniform sampler2D tProbes;
uniform vec4 uLevel[7];      // width, height, first texel row, roughness
uniform vec4 uAtlas;         // atlas width, height, pad, scale
uniform vec3 uProbeAt[3];    // front, mid, back
uniform vec3 uSun;           // towards the Sun, now
uniform vec3 uSunE;          // its light on a surface facing it, exposed
uniform float uTime;
uniform vec3 uEye;
uniform float uFrame;
float lum(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
float sq(float x) { return x * x; }
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 level(int l, int probe, vec2 uv) {
  vec4 L = uLevel[l];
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
/** Which of the three pictures to believe: by the window, the middle, or the back. */
vec3 whichProbe(vec3 p) {
  float f = smoothstep(-.9, -2.2, p.x), b = smoothstep(1.3, 2.5, p.x);
  return vec3(f, (1. - f) * (1. - b), b);
}
/** Where a ray from p leaves the room (a box round it, the arc of the window for the front), seen from a probe. */
vec3 toWall(vec3 p, vec3 d, vec3 at) {
  vec3 lo = vec3(-4.75, 0., -4.1), hi = vec3(4.4, 3.25, 4.1);
  vec3 q = clamp(p, lo + .01, hi - .01), t = (mix(lo, hi, step(0., d)) - q) / (d + sign(d) * 1e-5 + 1e-6);
  float s = min(t.x, min(t.y, t.z));
  // the curved front: a circle of radius 6.6 round (2, 0)
  vec2 o = q.xz - vec2(2., 0.); float b = dot(o, d.xz), c = dot(o, o) - 43.56, a = dot(d.xz, d.xz);
  if (a > 1e-5) { float h = b * b - a * c; if (h > 0.) s = min(s, (-b + sqrt(h)) / a); }
  return q + d * max(s, 0.) - at;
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
`;

/** Wood, panels, moss, steel, screens: everything that is not glass. */
export const SURFACE_FRAG = COMMON + /* glsl */ `
varying vec3 vP, vN, vT;
varying vec2 vUv, vLm;
uniform vec3 uColor;
uniform float uRough, uMetal, uCoat, uNs, uRm;
uniform vec4 uGlow;
uniform sampler2D tC, tN, tR, tLm;
uniform vec2 uTile, uNTile;
uniform float uLmSize;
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
  if (s > 0.) { float i = inversesqrt(s); N = normalize(T * m.x * uNs * i + B * m.y * uNs * i + N * m.z); }
#endif
  vec3 base = uColor;
#ifdef TINT
  base *= vT;
#endif
#ifdef COLORMAP
  vec3 pic = texture2D(tC, uv).rgb; base *= pic;
#endif
  float r = uRough;
#ifdef ROUGHMAP
  r = clamp(r * texture2D(tR, uv).g * uRm, .02, 1.);
#endif
  vec3 q = fwidth(N); r = min(1., sqrt(sqrt(sq(r * r) + min(.18, .35 * dot(q, q)))));
  float nv = clamp(dot(N, V), .02, 1.); vec3 w = whichProbe(vP);
  vec3 diffuse = base * (1. - uMetal), f0 = mix(vec3(.04), base, uMetal), c = vec3(0.);
  vec3 all = evenly(N, w); float occ = 1., sunny = 0.;
#ifdef LIGHTMAP
  vec2 tx = vLm * uLmSize; vec2 gx = dFdx(tx), gy = dFdy(tx);
  vec4 L = textureLod(tLm, vLm, clamp(.5 * log2(max(dot(gx, gx), dot(gy, gy))), 0., 1.6));
  vec3 E = max(L.rgb, 0.); float e = lum(E);
  float head = dot(Ng, uSun); if (uSunE.r > .001 && head > .01) sunny = smoothstep(.55, 1.05, L.a * PI / (lum(uSunE) * head));
  occ = clamp(e / max(lum(all), 1e-5), 0., 1.);
#ifdef NORMALMAP
  float k = clamp(lum(all) / max(lum(evenly(Ng, w)), 1e-5), .45, 1.7);
  float ks = (max(dot(N, uSun), 0.) + .06) / (max(dot(Ng, uSun), 0.) + .06);
  E *= mix(k, clamp(ks, .2, 2.6), sunny);
#endif
  c += diffuse * E;
#else
  c += diffuse * all;
#endif
  vec3 R = reflect(-V, N); R = normalize(mix(R, N, sq(r) * .6)); if (dot(R, Ng) < 0.) R = normalize(R - Ng * dot(R, Ng) * 1.02);
  vec2 ab = env(nv, r); float so = mix(clamp(occ * 2.2 + .12, 0., 1.), occ, r);
  c += mirrored(vP, R, r, w) * (f0 * ab.x + ab.y) * so;
  { // the Sun itself, too small and bright for the blurred pictures
    float nl = dot(N, uSun);
    if (nl > 0. && uSunE.r > 0. && sunny > 0.) {
      vec3 H = normalize(V + uSun); float g = ggx(max(dot(N, H), 0.), nv, nl, max(r, .09)); vec3 F = f0 + (1. - f0) * pow(1. - max(dot(V, H), 0.), 5.);
      c += min(g * nl, 60.) * F * uSunE * sunny;
    }
  }
#ifdef COAT
  { float n1 = clamp(dot(Ng, V), .02, 1.), F = (.04 + .96 * pow(1. - n1, 5.)) * uCoat; vec3 r1 = reflect(-V, normalize(mix(Ng, N, .12)));
    c = c * (1. - F) + mirrored(vP, r1, uCoat < .9 ? .16 : .03, w) * F * mix(clamp(occ * 2.5 + .15, 0., 1.), 1., .3); }
#endif
#ifdef SCREEN
  // A screen shows its own picture: a slow scan, and lines a little alive.
  float scan = .93 + .07 * sin(vUv.y * 900. - uTime * 3.) * .5 + .04 * smoothstep(.0, .02, abs(fract(vUv.y * 2. - uTime * .07) - .5) - .48);
  c += pic * uGlow.rgb * scan;
#else
  c += uGlow.rgb;
#endif
#ifdef DEBUG
  vec3 dbg = vec3(0.);
#ifdef LIGHTMAP
  dbg = DEBUG == 1 ? E * 2. : dbg;
#endif
  if (DEBUG == 3) dbg = all * 2.; if (DEBUG == 4) dbg = N * .5 + .5; if (DEBUG == 5) dbg = vec3(sunny); if (DEBUG == 7) dbg = base; c = dbg;
#endif
  gl_FragColor = vec4(min(c, vec3(400.)), 1.);
}
`;

/** The window and the glass floor: the room's own reflection, faint, over the view. */
export const PANE_FRAG = COMMON + /* glsl */ `
varying vec3 vP, vN, vT;
varying vec2 vUv, vLm;
void main() {
  vec3 V = normalize(uEye - vP), N = normalize(vN); if (dot(N, V) < 0.) N = -N;
  float nv = clamp(dot(N, V), 0., 1.), F = .016 + .45 * pow(1. - nv, 5.);   // coated against glare, as a viewing port is
  vec3 c = mirrored(vP + N * .05, reflect(-V, N), .0, whichProbe(uEye));
  // a breath of smudge where hands have been, only where light catches it
  float sm = hash(floor(vP.xz * 9.) + floor(vP.y * 9.)) * .25;
  gl_FragColor = vec4(c * F * (1. + sm), F);
}
`;

/** Space: the Earth from the station's real height, its air, the Sun, the stars. */
export const OUTSIDE_VERT = /* glsl */ `
precision highp float;
varying vec3 vD;
uniform vec3 uEye;
void main() { vD = position; gl_Position = projectionMatrix * viewMatrix * vec4(position * 60. + uEye, 1.); }
`;
export const OUTSIDE_FRAG = COMMON + /* glsl */ `
varying vec3 vD;
uniform sampler2D tDay, tX;    // the Earth by day (sRGB), and R clouds, G water, B lights (square rooted)
uniform vec3 uE;               // towards the Earth's centre
uniform vec3 uUp, uEast, uNorth;
uniform vec4 uGeo;             // lat0, lon0, distance to the centre in Earth radii, the ground's drift
uniform mat3 uSpin;            // the station's progress round its orbit: station frame to the Earth's
uniform float uNight;          // how bright the night side's lights are
#define HS .00126              // the air's scale height in Earth radii (8 km)
const vec3 RAY = vec3(.33, .78, 1.9);   // how much each colour scatters, relative
/** Light that came through the air past a point whose Sun sits mu above its horizon. */
vec3 through(float mu) { return exp(-RAY * .32 / max(mu + .09, .004)) * smoothstep(-.09, -.02, mu); }
vec3 ground(vec3 n, out float water, out float night, out vec3 lights) {
  vec3 e = uSpin * n;   // in the frame of the Earth's own surface, as it was at the bake
  float c0 = cos(uGeo.x), s0 = sin(uGeo.x);
  vec3 axis = uNorth * c0 + uUp * s0, m0 = uUp * c0 - uNorth * s0;
  float lat = asin(clamp(dot(e, axis), -1., 1.)), lon = uGeo.y + uGeo.w + atan(dot(e, uEast), dot(e, m0));
  vec2 uv = vec2(fract(lon / (2. * PI) + .5), .5 + lat / PI);
  vec3 day = texture2D(tDay, uv).rgb; vec4 x = texture2D(tX, uv); vec4 xc = texture2D(tX, uv + vec2(uTime * 1.2e-6, 0.));
  // the lights map is coarse, so keep its cores and break them into towns
  float town = hash(floor(uv * vec2(16384., 8192.))), b = smoothstep(.12, .95, x.b);
  water = x.g; lights = vec3(1., .66, .34) * b * b * b * (.25 + 1.5 * town * town) * (1. - xc.r * .8);
  night = xc.r;   // clouds
  return mix(day, vec3(.9), xc.r * .92);
}
void main() {
  vec3 d = normalize(vD); vec3 E = uE; float D = uGeo.z;
  float b = dot(d, E) * D, h2 = D * D - b * b, cosS = dot(d, uSun);
  float miss = sqrt(max(h2, 0.)) - 1.;   // how high the ray passes over the ground, Earth radii (negative: it hits)
  vec3 c = vec3(0.);
  // the stars, faint and many, and none behind the Earth
  vec3 s = d * 420.; vec3 cell = floor(s); float st = hash(cell.xy + cell.z * 17.13);
  if (st > .996 && miss > .002) { vec3 f = fract(s) - .5; float k = (st - .996) * 250.; c += vec3(.8 + .2 * hash(cell.yz), .85, 1.) * exp(-dot(f, f) * 60.) * k * k * .02; }
  float lit = 0.;
  if (miss < 0. && b > 0.) {
    float t = b - sqrt(1. - h2); vec3 n = normalize(d * t - E * D);
    float water, cloud; vec3 lights; vec3 alb = ground(n, water, cloud, lights);
    float mu = dot(n, uSun), view = max(dot(n, -d), 0.);
    // by day: sunlight that crossed the air twice; at night: the cities, and clouds under a little earthshine
    vec3 sunL = uSunE * through(mu) * max(mu, 0.) / PI;
    c = alb * sunL * .9;
    vec3 hv = normalize(uSun - d); c += uSunE * through(mu) * water * (1. - cloud) * pow(max(dot(n, hv), 0.), 380.) * 9. * max(mu, 0.);
    float dark = smoothstep(.06, -.12, mu);
    c += lights * uNight * dark * .5;
    c += alb * vec3(.0012, .0018, .0032) * dark * (.15 + cloud * 1.5);
    // the air in front, thicker toward the limb, lit where the sun reaches it
    float path = HS / max(view, .04), air = 1. - exp(-path * 260.);
    c = c * exp(-RAY * path * 40.) + air * (uSunE * through(mu) * RAY * .055 * (1. + 2. * pow(max(cosS, 0.), 6.)) + vec3(.002, .003, .007) * dark);
    lit = 1.;
  } else {
    // passing over the edge: the thin shell of air, red where the light grazed the ground on its way, blue above
    vec3 tp = d * b - E * D; vec3 n = normalize(tp); float mu = dot(n, uSun);
    float rho = exp(-max(miss, 0.) / HS), thick = sqrt(2. * HS) * 18.;
    vec3 sc = uSunE * through(mu) * RAY * rho * thick * (.6 + 3.2 * pow(max(cosS, 0.), 12.)) * .05;
    sc += uSunE * vec3(1., .72, .42) * rho * thick * .9 * pow(max(cosS, 0.), 200.) * smoothstep(-.06, .02, mu);   // forward glow around the Sun
    // the twilight arc: the high, thin air still in sunlight long after the ground below has gone dark,
    // so a blue rim runs most of the way round the limb and burns brightest toward the Sun
    float hi = exp(-max(miss, 0.) / (HS * 5.)) * smoothstep(-.004, .0, miss), haze = exp(-max(miss, 0.) / (HS * 26.));
    float reach = smoothstep(-.55, .15, mu) * (.35 + .65 * pow(max(cosS * .5 + .5, 0.), 3.));
    sc += uSunE * vec3(.16, .42, 1.) * (hi * .05 + haze * .006) * reach;
    sc += uSunE * vec3(.9, .55, .3) * hi * smoothstep(-.12, .04, mu) * pow(max(cosS, 0.), 24.) * .08;
    c += sc + vec3(.0012, .0024, .0055) * rho * uNight;   // airglow on the night side
  }
  // the Sun: a disc 0.27 degrees across, dimmed and reddened by however much air its light just crossed
  float sd = acos(clamp(cosS, -1., 1.));
  float sb = dot(uSun, E) * D, sh = sqrt(max(D * D - sb * sb, 0.)) - 1.;
  vec3 tr = sh > 0. || sb < 0. ? exp(-RAY * .9 * exp(-max(sh, 0.) / HS) * 6.) : vec3(0.);
  if (lit < .5) c += uSunE * tr * smoothstep(.0050, .0044, sd) * 2400.;
  c += uSunE * tr * (exp(-sd * 90.) * 4. + exp(-sd * 14.) * .4 + exp(-sd * 3.) * .04);   // glare in the eye
  gl_FragColor = vec4(min(c, vec3(4000.)), 1.);
}
`;
