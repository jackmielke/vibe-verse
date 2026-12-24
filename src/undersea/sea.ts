/**
 * The water, as shader code. Every shader in this room starts with it, so the
 * reef, the whale and the empty blue behind them all fade by the same rule and
 * the light on the planks moves with the light on the coral.
 */
import { GLASS, SURFACE, VAULT } from "./layout";
const f = (x: number) => x.toFixed(4);

export const SEA_GLSL = /* glsl */ `
uniform sampler2D tCaustics;   // light bunched up by waves at two depths, as sqrt(c / 9), and the waves
uniform vec4 uWater;           // how much of day, of night, of the lamps outside, and how many steps a shaft gets
const vec3 GONE = vec3(.105, .031, .022);   // what a metre of water takes
float glassAhead(vec3 o, vec3 d) { float y = o.y - ${f(VAULT.y)}, a = dot(d.yz, d.yz), b = y * d.y + o.z * d.z, c = y * y + o.z * o.z - ${f(VAULT.r ** 2)}; return (-b + sqrt(max(b * b - a * c, 0.))) / max(a, 1e-4); }
float throughGlass(vec3 p, float bars) {
  vec3 q = p + uSun * glassAhead(p, uSun); float th = degrees(atan(q.y - ${f(VAULT.y)}, -q.z)); float k = smoothstep(${f(GLASS.from)}, ${f(GLASS.from + 2)}, th) * smoothstep(${f(GLASS.to)}, ${f(GLASS.to - 2)}, th) * smoothstep(${f(VAULT.half)}, ${f(VAULT.half - 0.1)}, abs(q.x));
  if (bars > .5) { float r = abs(fract((q.x + ${f(VAULT.half)}) / ${f(VAULT.bay)} + .5) - .5) * ${f(VAULT.bay)}; k *= smoothstep(.07, .15, r) * smoothstep(.8, 2., abs(th - ${f(GLASS.bars[0])})) * smoothstep(.8, 2., abs(th - ${f(GLASS.bars[1])})); }
  return k;
}
float sunIn(vec3 p) { return throughGlass(p, 1.); }
float sunInWide(vec3 p) { return throughGlass(p, 0.); }
vec3 paneNormal(vec3 n) { return -n; }
vec3 whichProbe(vec3 p) { float bar = smoothstep(-.6, 1.6, p.x), gate = smoothstep(-3.6, -4.8, p.x); return vec3((1. - bar) * (1. - gate), bar, gate * (1. - bar)); }
/** The net of light under waves. Two layers sliding over each other; only where both are bright is it bright. */
float net(vec2 p, float b) {
  vec2 a = p + vec2(.31, .17) * uTime * .4, c = mat2(.80, .60, -.60, .80) * p * 1.13 - vec2(.21, -.26) * uTime * .4;
  float x = textureLod(tCaustics, a / 5.6, b).r, y = textureLod(tCaustics, c / 5.6, b).r; return min(x * x, y * y) * 14.5;
}
vec2 onSurface(vec3 p) { return p.xz + uSun.xz / uSun.y * (${f(SURFACE)} - p.y); }
/** What the moving water does to the sunlight that lands at p. */
float dapple(vec3 p) { float n = net(onSurface(p) * .55, 1.2); return .20 + .50 * n; }
/** The colour of water with nothing in it, looking along d. scripts/lounge/undersea/sea.py lit the room with the same. */
vec3 blueness(vec3 d) {
  float s = smoothstep(-.9, .05, d.y), u = smoothstep(0., .8, d.y), c = dot(d, uSun);
  vec3 day = mix(mix(vec3(.005, .060, .105), vec3(.015, .20, .325), s), vec3(.06, .53, .74), u) + vec3(1.5, 3.9, 4.2) * exp((c - 1.) * 9.) * .16;
  vec3 night = mix(mix(vec3(.0003, .0020, .0045), vec3(.0006, .0046, .0105), s), vec3(.0017, .0105, .021), u) + vec3(.02, .07, .10) * exp((c - 1.) * 9.) * .2;
  return day * uWater.x + night * uWater.y;
}
/** The floodlights along the outside of the hull: warm, close, soon gone. */
vec3 floods(vec3 p, out vec3 l) { l = vec3(clamp(p.x, -6.5, 6.5), .1, -3.5) - p; float r = length(l); l /= max(r, .01); return vec3(5.2, 4.3, 3.1) * uWater.z / (.7 + r * r * .16 + r * .35) * exp(-GONE * r); }
/** Sunbeams: light the water itself scatters, from t0 to t1 along the way you look. */
vec3 beams(vec3 o, vec3 d, float t0, float t1) {
  float n = uWater.w; if (t1 <= t0 || n < 1.) return vec3(0.); float j = fract(52.9829 * fract(dot(gl_FragCoord.xy + uFrame * 5.588, vec2(.06711056, .00583715)))), c = dot(d, uSun), w = (t1 - t0) / n; vec3 s = vec3(0.), g = vec3(0.);
  for (int i = 0; i < 16; i++) {
    if (float(i) >= n) break; float x = (float(i) + .35 + .3 * j) / n, dx = 1.7 * pow(x, .7), t = t0 + (t1 - t0) * pow(x, 1.7); vec3 q = o + d * t; if (q.y > ${f(SURFACE)}) break; vec3 k = exp(-GONE * (t - t0) * 1.15);
    vec2 u = onSurface(q); float a = textureLod(tCaustics, (u + vec2(.21, .1) * uTime) / 19., 5.).r, b = textureLod(tCaustics, (mat2(.6, .8, -.8, .6) * u - vec2(.16, .2) * uTime) / 12.5, 4.6).r; float m = min(a * a * b * b * 81., 3.);
    s += k * dx * (m - .75) * smoothstep(-6., 5., q.y); vec3 l; g += k * dx * floods(q, l) * vec3(.0004, .0007, .0008);
  }
  return s * w * (vec3(.012, .048, .056) * (.30 + 1.9 * exp((c - 1.) * 3.5))) * uWater.x + s * w * vec3(.0003, .0011, .0017) * uWater.y + g * w;
}
/** Something out there, as it looks from in here. */
vec3 inWater(vec3 c, vec3 p) {
  vec3 d = p - uEye; float t = length(d); d /= t; float t0 = min(glassAhead(uEye, d), t); vec3 k = exp(-GONE * (t - t0)); return max(c * k + blueness(d) * (1. - k) + beams(uEye, d, t0, t), 0.);
}
`;

/** Looking out where nothing is: the blue, and the sky squeezed into a bright window overhead by the ripples. */
export const OUTSIDE = /* glsl */ `
void main() {
  vec3 d = normalize(vD); float t0 = glassAhead(uEye, d); vec3 c = blueness(d); float far = 26.;
  if (d.y > .02) {
    float t = (${f(SURFACE)} - uEye.y) / d.y; vec2 p = uEye.xz + d.xz * t; float e = .06; vec2 s = vec2(0.);
    for (int i = 0; i < 3; i++) { float z = i == 0 ? 31. : i == 1 ? 13. : 5.5; float a = i == 0 ? 1.2 : i == 1 ? .8 : .22; mat2 m = i == 1 ? mat2(.6, .8, -.8, .6) : mat2(1., 0., 0., 1.); vec2 u = m * p / z + vec2(.031, .023) * uTime * (i == 0 ? 1. : i == 1 ? -1.5 : 2.4); float b = clamp(log2(t * .09) + float(i), 1.5, 6.); float h = textureLod(tCaustics, u, b).b; s += transpose(m) * vec2(textureLod(tCaustics, u + vec2(e / z * 3., 0.), b).b - h, textureLod(tCaustics, u + vec2(0., e / z * 3.), b).b - h) * a * 2.6; }
    vec3 n = normalize(vec3(s.x, -1., s.y)); float ci = -dot(d, n), si2 = 1.777 * (1. - ci * ci); float open = smoothstep(1.16, .72, si2); vec3 up = refract(d, n, 1.333); float g = max(dot(normalize(up + 1e-4), normalize(vec3(.52, .62, -.58))), 0.);
    vec3 sky = vec3(.62, 2.0, 2.6) * uWater.x + vec3(.006, .017, .028) * uWater.y; sky *= .75 + .5 * smoothstep(.2, 1., up.y); sky += (vec3(30., 36., 34.) * uWater.x + vec3(.6, .75, .85) * uWater.y) * (pow(g, 90.) + .06 * pow(g, 8.));
    vec3 under = blueness(vec3(d.x, -abs(d.y) * .6, d.z) + vec3(s.x, 0., s.y) * .5) * 1.25; vec3 k = exp(-GONE * max(t - t0, 0.)); c = mix(under, min(sky, vec3(14.) * (uWater.x + .1)), open) * k + c * (1. - k); far = min(far, t);
  }
  c += beams(uEye, d, t0, far); gl_FragColor = vec4(clamp(c, vec3(0.), vec3(60.)), 3.);
}
`;
