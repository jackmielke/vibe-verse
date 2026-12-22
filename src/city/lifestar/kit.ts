/**
 * How the Life Star is drawn.
 *
 * There is not one real light in here (a PointLight would recompile every
 * shader in the city, see Glitch Guard). Instead every room's lamps are baked
 * into vertex colours when it is built: `Kit.add` takes geometry in station
 * coordinates, `finish` works out what each lamp would do to each vertex and
 * merges everything into one mesh per material. The panel lines, the sheen on
 * the floors and the moving screens are arithmetic in the fragment shader, so
 * an intricate room is still four or five draw calls and no downloads.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { V3 } from "./layout";

export interface Lamp {
  at: V3;
  color: number;
  /** Brightness at the lamp. */
  i: number;
  /** Metres at which it has fallen to a quarter. */
  r: number;
}

export type MatKind = "panel" | "plain" | "glow" | "screen" | "sign" | "glass";

export const VERT = /* glsl */ `
  attribute vec3 color;
  varying vec3 vCol; varying vec3 vP; varying vec3 vN; varying vec3 vV; varying vec2 vUv2;
  void main() {
    vCol = color; vUv2 = uv;
    vec4 p = vec4(position, 1.0); vec3 n = normal;
    #ifdef USE_INSTANCING
      p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
    #endif
    #ifdef USE_INSTANCING_COLOR
      vCol *= instanceColor;
    #endif
    vP = p.xyz; vN = normalize(n);
    vec4 w = modelMatrix * p;
    vV = cameraPosition - w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const HEAD = /* glsl */ `
  uniform float uTime; uniform vec3 uSheen; uniform float uParty, uAlert, uDim;
  varying vec3 vCol; varying vec3 vP; varying vec3 vN; varying vec3 vV; varying vec2 vUv2;
  float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  vec3 hue(float h) { return clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); }`;
/** A raid: the room goes red and breathes, or the lights go out. */
const MOOD = /* glsl */ `
    if (uAlert > 0.0) c = mix(c, vec3(dot(c, vec3(0.4, 0.4, 0.2))) * vec3(1.75, 0.26, 0.4), uAlert * (0.55 + 0.25 * sin(uTime * 4.2 + vP.z * 0.05)));
    c *= uDim;`;
export const TAIL = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;

/** Walls and floors: a hull of plates with seams, vents and little lights. */
const PANEL = /* glsl */ `
  ${HEAD}
  float seam(vec2 f, float w, float px) { vec2 e = min(f, 1.0 - f); float d = min(e.x, e.y); return smoothstep(w - px, w + px, d); }
  void main() {
    vec3 n = normalize(vN), v = normalize(vV);
    vec3 a = abs(n);
    vec2 q = a.y > 0.7 ? vP.xz : a.x > a.z ? vP.zy : vP.xy;
    float dist = length(vV);
    float lod = clamp(1.0 - dist / 130.0, 0.0, 1.0);
    vec3 c = vCol;
    // Big plates, staggered row by row.
    vec2 g = q / vec2(4.0, 2.0); float row = floor(g.y); g.x += h1(vec2(row, 3.0)) * 2.0;
    vec2 id = floor(g); float r = h1(id);
    float px = 0.004 + dist * 0.00035;
    float s = seam(fract(g) , 0.012, px);
    c *= 0.9 + 0.2 * r;
    c *= mix(1.0, mix(0.42, 1.0, s), lod);
    // Some plates carry a finer grid, a vent, or a row of lamps.
    vec2 f = fract(g);
    if (r > 0.62 && lod > 0.05) {
      vec2 k = f * vec2(8.0, 4.0); float s2 = seam(fract(k), 0.05, px * 6.0);
      c *= mix(1.0, mix(0.72, 1.0, s2), lod * 0.8);
      float lampR = h1(floor(k) + id * 17.0);
      if (lampR > 0.93 && a.y < 0.7) {
        vec2 kk = abs(fract(k) - 0.5);
        float on = step(max(kk.x, kk.y * 2.0), 0.22) * (0.55 + 0.45 * sin(uTime * (0.6 + lampR * 9.0) + lampR * 90.0));
        c += on * lod * mix(vec3(0.25, 0.9, 1.0), vec3(1.0, 0.75, 0.35), step(0.965, lampR)) * 0.9;
      }
    } else if (r < 0.16 && lod > 0.05) {
      float slot = smoothstep(0.35, 0.5, abs(fract(f.y * 7.0) - 0.5)) ;
      float inn = step(0.12, f.x) * step(f.x, 0.88) * step(0.14, f.y) * step(f.y, 0.86);
      c *= 1.0 - inn * slot * 0.5 * lod;
    }
    // A polished sheen at a grazing look, stronger on floors.
    float fr = pow(1.0 - abs(dot(n, v)), 3.0);
    c += uSheen * fr * (a.y > 0.7 ? 0.5 : 0.22) * (0.75 + 0.25 * r);
    if (uParty > 0.0) c *= mix(vec3(1.0), 0.5 + 1.6 * hue(fract(r + uTime * 0.5 + dot(q, vec2(0.02)))), uParty);
    ${MOOD}
    gl_FragColor = vec4(c, 1.0);
    ${TAIL}
  }`;
const PLAIN = /* glsl */ `
  ${HEAD}
  void main() {
    vec3 n = normalize(vN), v = normalize(vV);
    float fr = pow(1.0 - abs(dot(n, v)), 3.0);
    vec3 c = vCol + uSheen * fr * 0.3;
    if (uParty > 0.0) c *= mix(vec3(1.0), 0.6 + 1.2 * hue(fract(uTime * 0.6 + vP.x * 0.05)), uParty);
    ${MOOD}
    gl_FragColor = vec4(c, 1.0);
    ${TAIL}
  }`;
const GLOW = /* glsl */ `
  ${HEAD}
  void main() {
    float b = 0.88 + 0.12 * sin(uTime * 1.6 + vP.x * 0.11 + vP.z * 0.17 + vP.y * 0.13);
    vec3 c = vCol * b;
    if (uParty > 0.0) c = mix(c, 1.6 * hue(fract(uTime + vP.z * 0.02 + vP.y * 0.05)), uParty);
    ${MOOD}
    gl_FragColor = vec4(c, 1.0);
    ${TAIL}
  }`;
/** A screen, by its uv. The first channel of the colour picks the picture, the rest tint it. */
const SCREEN = /* glsl */ `
  ${HEAD}
  void main() {
    vec2 u = vUv2; float seed = vCol.r * 37.0; float kind = floor(fract(vCol.r * 5.31) * 6.0);
    vec3 tint = hue(vCol.g) * 0.75 + 0.25; float t = uTime + seed * 3.0;
    float v = 0.0; vec2 p = u * 2.0 - 1.0;
    if (kind < 1.0) { // a wave
      float y = 0.35 * sin(p.x * 9.0 + t * 2.0) * sin(p.x * 2.3 - t) + 0.12 * sin(p.x * 31.0 + t * 5.0);
      v = smoothstep(0.09, 0.0, abs(p.y - y)) + 0.25 * step(0.94, fract(u.x * 10.0)) + 0.25 * step(0.92, fract(u.y * 6.0));
    } else if (kind < 2.0) { // bars
      float b = floor(u.x * 14.0); float h = 0.15 + 0.75 * abs(sin(b * 1.7 + t * (0.4 + h1(vec2(b, seed)) )));
      v = step(u.y, h) * step(0.2, fract(u.x * 14.0)) * (0.5 + 0.5 * step(0.25, fract(u.y * 16.0)));
    } else if (kind < 3.0) { // radar
      float r = length(p); float a = atan(p.y, p.x); float sw = fract((a + t) / 6.2832);
      v = step(r, 0.92) * (pow(sw, 6.0) * 0.8 + 0.5 * smoothstep(0.03, 0.0, abs(fract(r * 3.0) - 0.5) * 0.33));
      for (int i = 0; i < 4; i++) { float k = float(i) + seed; vec2 b = vec2(sin(k * 7.1), cos(k * 3.3)) * 0.6; v += smoothstep(0.08, 0.02, length(p - b)) * (0.5 + 0.5 * sin(t * 2.0 + k)); }
    } else if (kind < 4.0) { // lines of text
      float l = floor(u.y * 12.0 + floor(t * 1.5)); float w = 0.25 + 0.65 * h1(vec2(l, seed));
      float ch = floor(u.x * 26.0); v = step(u.x, w) * step(0.05, u.x) * step(0.35, fract(u.y * 12.0)) * step(0.25, h1(vec2(ch, l)));
    } else if (kind < 5.0) { // a small net, thinking
      for (int i = 0; i < 9; i++) { float k = float(i); vec2 b = vec2(floor(k / 3.0) - 1.0, mod(k, 3.0) - 1.0) * vec2(0.62, 0.55);
        v += smoothstep(0.13, 0.08, length(p - b)) * (0.4 + 0.6 * step(0.5, fract(t * 0.4 + h1(vec2(k, seed)))));
      }
      float wy = abs(fract(p.y * 1.8 + p.x * 1.6 + 0.5) - 0.5); v += 0.35 * smoothstep(0.05, 0.0, wy) * step(abs(p.x), 0.62);
    } else { // a slow planet
      float r = length(p) / 0.72; float z = sqrt(max(0.0, 1.0 - r * r)); vec2 s = p / 0.72 / (0.5 + z);
      v = step(r, 1.0) * (0.25 + 0.6 * step(0.5, fract(s.x * 1.6 + t * 0.15)) * step(0.45, h1(floor(vec2(s.x * 6.0 + t * 0.6, s.y * 6.0))))) + smoothstep(0.03, 0.0, abs(length(p * vec2(1.0, 2.6)) - 1.0)) * 0.6;
    }
    v *= 0.82 + 0.18 * sin(u.y * 180.0);
    vec2 e = min(u, 1.0 - u); float edge = smoothstep(0.0, 0.03, min(e.x, e.y));
    vec3 c = (vec3(0.012, 0.03, 0.06) + tint * 0.05 + tint * v * 1.15) * edge * (0.6 + 0.4 * vCol.b * 2.0);
    if (uParty > 0.0) c = mix(c, hue(fract(uTime * 2.0 + seed)) * (0.3 + v), uParty);
    ${MOOD}
    gl_FragColor = vec4(c, 1.0);
    ${TAIL}
  }`;
const GLASS = /* glsl */ `
  ${HEAD}
  void main() {
    float fr = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
    gl_FragColor = vec4(vCol * (0.35 + fr * 1.4), 1.0);
    ${TAIL}
  }`;

export interface Mats {
  panel: THREE.ShaderMaterial;
  plain: THREE.ShaderMaterial;
  glow: THREE.ShaderMaterial;
  screen: THREE.ShaderMaterial;
  glass: THREE.ShaderMaterial;
  uTime: { value: number };
  uParty: { value: number };
  /** 0..1: red alert. */
  uAlert: { value: number };
  /** 1 is lit, 0 is dark. */
  uDim: { value: number };
  dispose(): void;
}

export function buildMats(): Mats {
  const uTime = { value: 0 };
  const uParty = { value: 0 };
  const uAlert = { value: 0 };
  const uDim = { value: 1 };
  const uSheen = { value: new THREE.Color(0.16, 0.34, 0.5) };
  const make = (fragmentShader: string, extra: THREE.ShaderMaterialParameters = {}) =>
    new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms: { uTime, uParty, uSheen, uAlert, uDim }, ...extra });
  const m = {
    panel: make(PANEL),
    plain: make(PLAIN),
    glow: make(GLOW, { side: THREE.DoubleSide }),
    screen: make(SCREEN, { side: THREE.DoubleSide }),
    glass: make(GLASS, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
  };
  return { ...m, uTime, uParty, uAlert, uDim, dispose: () => Object.values(m).forEach((x) => x.dispose()) };
}

const tmpC = new THREE.Color();

export interface AddOpts {
  mat?: MatKind;
  /** Multiplies the colour; over 1 for things that glow. */
  gain?: number;
  /** Do not bake lamps (glow, screens, signs never do). */
  flat?: boolean;
}

/** Ambient light, from below and from above. */
export interface Amb {
  up: number;
  down: number;
  i: number;
}

export class Kit {
  private parts = new Map<MatKind, THREE.BufferGeometry[]>();
  private lamps: Array<{ x: number; y: number; z: number; r: number; g: number; b: number; k: number }>;
  private up = new THREE.Color();
  private down = new THREE.Color();

  constructor(
    readonly group: THREE.Group,
    private mats: Mats,
    lamps: Lamp[],
    amb: Amb,
    private signMat?: THREE.Material,
  ) {
    this.lamps = lamps.map((l) => {
      const c = new THREE.Color(l.color).multiplyScalar(l.i);
      return { x: l.at[0], y: l.at[1], z: l.at[2], r: c.r, g: c.g, b: c.b, k: 1 / (l.r * l.r) };
    });
    this.up.set(amb.up).multiplyScalar(amb.i);
    this.down.set(amb.down).multiplyScalar(amb.i);
  }

  add(g: THREE.BufferGeometry, color: number, o: AddOpts = {}): void {
    const mat = o.mat ?? "plain";
    if (!g.index) {
      const n = g.getAttribute("position").count;
      const idx = new Uint32Array(n);
      for (let i = 0; i < n; i++) idx[i] = i;
      g.setIndex(new THREE.BufferAttribute(idx, 1));
    }
    const pos = g.getAttribute("position");
    const nor = g.getAttribute("normal");
    const n = pos.count;
    const col = new Float32Array(n * 3);
    tmpC.set(color);
    const gain = o.gain ?? 1;
    const br = tmpC.r * gain, bg = tmpC.g * gain, bb = tmpC.b * gain;
    const lit = !o.flat && (mat === "panel" || mat === "plain");
    for (let i = 0; i < n; i++) {
      let r = 1, gg = 1, b = 1;
      if (lit) {
        const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
        const nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i);
        const h = ny * 0.5 + 0.5;
        r = this.down.r + (this.up.r - this.down.r) * h;
        gg = this.down.g + (this.up.g - this.down.g) * h;
        b = this.down.b + (this.up.b - this.down.b) * h;
        for (const l of this.lamps) {
          const dx = l.x - px, dy = l.y - py, dz = l.z - pz;
          const d2 = dx * dx + dy * dy + dz * dz;
          const d = Math.sqrt(d2) + 1e-4;
          const wrap = ((nx * dx + ny * dy + nz * dz) / d) * 0.75 + 0.25;
          if (wrap <= 0) continue;
          const f = 1 + d2 * l.k;
          const e = wrap / (f * f);
          r += l.r * e;
          gg += l.g * e;
          b += l.b * e;
        }
      }
      col[i * 3] = br * r;
      col[i * 3 + 1] = bg * gg;
      col[i * 3 + 2] = bb * b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv", "color"].includes(k)) g.deleteAttribute(k);
    if (!g.getAttribute("uv")) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat)!.push(g);
  }

  /** A box by its centre. Large panel faces are cut up so the lamps read on them. */
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: number, o: AddOpts = {}, ry = 0): void {
    const s = (v: number) => (o.flat ? 1 : Math.max(1, Math.min(24, Math.round(v / 3))));
    const g = new THREE.BoxGeometry(w, h, d, s(w), s(h), s(d));
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    this.add(g, color, o);
  }

  /** Anything, placed and turned. */
  put(g: THREE.BufferGeometry, x: number, y: number, z: number, color: number, o: AddOpts = {}, rot?: [number, number, number]): void {
    if (rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)));
    g.translate(x, y, z);
    this.add(g, color, o);
  }

  /** A flat rectangle facing `yaw` (0 is +z), tilted back by `tilt`. */
  screen(w: number, h: number, x: number, y: number, z: number, yaw: number, seed: number, hue: number, tilt = 0): void {
    const g = new THREE.PlaneGeometry(w, h);
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-tilt, yaw, 0, "YXZ")));
    g.translate(x, y, z);
    // The colour carries the seed and the hue, as they are, not a colour.
    this.add(g, 0xffffff, { mat: "screen" });
    const c = g.getAttribute("color") as THREE.BufferAttribute;
    for (let i = 0; i < c.count; i++) c.setXYZ(i, seed, hue, 0.5);
  }

  /** A sign from the atlas. */
  sign(uv: { u0: number; v0: number; u1: number; v1: number }, w: number, h: number, x: number, y: number, z: number, yaw: number, tilt = 0): void {
    const g = new THREE.PlaneGeometry(w, h);
    const a = g.getAttribute("uv") as THREE.BufferAttribute;
    for (let i = 0; i < a.count; i++) a.setXY(i, uv.u0 + (uv.u1 - uv.u0) * a.getX(i), uv.v0 + (uv.v1 - uv.v0) * a.getY(i));
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-tilt, yaw, 0, "YXZ")));
    g.translate(x, y, z);
    this.add(g, 0xffffff, { mat: "sign" });
  }

  finish(name: string): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const [kind, list] of this.parts) {
      const g = mergeGeometries(list, false);
      list.forEach((x) => x.dispose());
      if (!g) continue;
      const m = new THREE.Mesh(g, kind === "sign" ? this.signMat! : this.mats[kind]);
      m.name = `${name}-${kind}`;
      if (kind === "glass") m.renderOrder = 3;
      this.group.add(m);
      out.push(m);
    }
    this.parts.clear();
    return out;
  }
}

// ---- Signs -------------------------------------------------------------------------------

export interface UvRect {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

/** One painted atlas for every word on the station. */
export class SignAtlas {
  readonly canvas = document.createElement("canvas");
  readonly texture: THREE.CanvasTexture;
  private g: CanvasRenderingContext2D;
  private x = 0;
  private y = 0;
  private row = 0;

  constructor(readonly size: number) {
    this.canvas.width = this.canvas.height = size;
    this.g = this.canvas.getContext("2d")!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
  }

  /** Sizes are in 2048ths of the atlas, whatever its real size. */
  paint(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): UvRect {
    if (this.x + w > 2048) {
      this.x = 0;
      this.y += this.row + 4;
      this.row = 0;
    }
    if (this.y + h > 2048) throw new Error("Life Star sign atlas is full");
    const k = this.size / 2048;
    this.g.save();
    this.g.scale(k, k);
    this.g.translate(this.x, this.y);
    this.g.beginPath();
    this.g.rect(0, 0, w, h);
    this.g.clip();
    draw(this.g, w, h);
    this.g.restore();
    const uv = { u0: this.x / 2048, u1: (this.x + w) / 2048, v0: 1 - (this.y + h) / 2048, v1: 1 - this.y / 2048 };
    this.x += w + 4;
    this.row = Math.max(this.row, h);
    this.texture.needsUpdate = true;
    return uv;
  }
}

/** Glowing letters on dark glass. */
export function signText(atlas: SignAtlas, w: number, h: number, title: string, sub: string | null, css: string): UvRect {
  return atlas.paint(w, h, (g) => {
    g.fillStyle = "#04101f";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = css;
    g.globalAlpha = 0.7;
    g.lineWidth = 3;
    g.strokeRect(5, 5, w - 10, h - 10);
    g.globalAlpha = 1;
    g.textAlign = "center";
    g.textBaseline = "middle";
    const fit = (text: string, weight: string, size: number) => {
      let s = size;
      g.font = `${weight} ${s}px system-ui, sans-serif`;
      while (s > 9 && g.measureText(text).width > w - 36) {
        s -= 1;
        g.font = `${weight} ${s}px system-ui, sans-serif`;
      }
    };
    g.fillStyle = "#ffffff";
    fit(title, "800", h * (sub ? 0.42 : 0.55));
    g.fillText(title, w / 2, sub ? h * 0.4 : h * 0.53);
    if (sub) {
      g.fillStyle = css;
      fit(sub, "600", h * 0.2);
      g.fillText(sub, w / 2, h * 0.76);
    }
  });
}

export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
