/**
 * Vibe City's night sky: the real one over San Francisco.
 *
 * Jack, Dec 22 2026: "take the stars to the next level": the navigational
 * stars sailors use, the constellations, the Moon, Jupiter and Saturn, the
 * space station going over, a comet, shooting stars.
 *
 *  - Stars: the 2,300 brightest (to magnitude 5.3) from the Yale Bright Star
 *    Catalogue (`catalog.ts`), coloured by temperature, twinkling more near
 *    the horizon, turning with the real sidereal time over SF (`astro.ts`).
 *    Polaris sits 38 degrees over the north (-z) horizon, where it belongs.
 *  - Constellation stick figures, faint. Look up (the camera pitched well
 *    above the horizon) and they brighten and the 57 navigational stars,
 *    Polaris, the constellations, planets, the ISS and the comet are named.
 *  - The Milky Way, baked once into a small texture in galactic coordinates.
 *  - The Moon where it really is, at its real phase, lit from where the Sun
 *    really is. While the real Moon is below the horizon the city's old moon
 *    disk stands in, so a night is never moonless.
 *  - Venus, Mars, Jupiter and Saturn where they really are (Saturn with its
 *    ring, drawn into its point).
 *  - The ISS: a pass every 15 minutes on the UTC clock (`issAt`), the same
 *    for everybody; some fade out partway as it enters the Earth's shadow.
 *  - Comet Vibey, low in the west-north-west over the Pacific, tail streaming
 *    up away from the set Sun: a dust tail that curves and a straight blue
 *    ion tail.
 *  - Shooting stars every half minute or so, more during a real shower (the
 *    Ursids, Geminids, Perseids...), streaking away from that shower's
 *    radiant. One in ten is a fireball.
 *
 * Budget: no lights, about seven draw calls, all additive and fog-free,
 * following the camera at 1,900 to 2,050 m (the camera's far plane is
 * 3,500). The whole group is City's `stars` object, so day, the sky fade and
 * going underwater show and hide it exactly as they did the old dots.
 */
import * as THREE from "three";
import { CONSTELLATIONS, LINES, NAV_STARS, STARS } from "./catalog";
import {
  altAz, apply3, eqToWorld, eqVec, fromAltAz, issAt, moonEq, moonIllumination,
  planetEq, PLANET_NAMES, showerAt, sunEq, type PlanetName, type Vec3,
} from "./astro";

const R_STARS = 2000;
const R_MW = 2050;
const R_MOON = 1850;
const MOON_SIZE = 32;
const COMET_AT = { alt: 21, az: 292 };

export interface NightSkyOptions {
  renderer: THREE.WebGLRenderer;
  /** The city's old moon disk, which doubles as the daytime sun. */
  oldMoonMat: THREE.Material;
  quality?: string;
}

export interface NightSky {
  group: THREE.Group;
  update(dt: number, camera: THREE.Camera): void;
  setQuality(tier: string): void;
  dispose(): void;
}

// ---- Shader snippets ---------------------------------------------------------

const HORIZON = /* glsl */ `
  float horizonFade(float y) { return smoothstep(-0.015, 0.06, y); }
`;

function bvColor(bv: number): [number, number, number] {
  const stops: Array<[number, [number, number, number]]> = [
    [-0.3, [0.62, 0.72, 1.0]],
    [0.0, [0.8, 0.87, 1.0]],
    [0.4, [1.0, 0.98, 0.95]],
    [0.8, [1.0, 0.9, 0.76]],
    [1.2, [1.0, 0.81, 0.62]],
    [1.8, [1.0, 0.68, 0.48]],
  ];
  if (bv <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    const [b, c] = stops[i];
    if (bv <= b) {
      const [a, ca] = stops[i - 1];
      const k = (bv - a) / (b - a);
      return [ca[0] + (c[0] - ca[0]) * k, ca[1] + (c[1] - ca[1]) * k, ca[2] + (c[2] - ca[2]) * k];
    }
  }
  return stops[stops.length - 1][1];
}

/** A small deterministic random, so every device draws the same Milky Way. */
function mulberry(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The Milky Way in galactic coordinates: u is longitude (0 at the centre), v latitude. */
function bakeMilkyWay(): THREE.Texture {
  const W = 512, H = 256;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const img = g.createImageData(W, H);
  // Value noise on a lattice that wraps in longitude.
  const rnd = mulberry(7031);
  const GX = 64, GY = 32;
  const lattice = new Float32Array(GX * GY);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rnd();
  const lat = (x: number, y: number) => lattice[((y % GY) + GY) % GY * GX + (((x % GX) + GX) % GX)];
  const noise = (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = lat(xi, yi), b = lat(xi + 1, yi), cc = lat(xi, yi + 1), d = lat(xi + 1, yi + 1);
    return a + (b - a) * sx + (cc - a) * sy + (a - b - cc + d) * sx * sy;
  };
  const fbm = (x: number, y: number) => {
    let s = 0, amp = 0.5, f = 1;
    for (let o = 0; o < 4; o++) { s += amp * noise(x * f, y * f); amp *= 0.5; f *= 2; }
    return s;
  };
  for (let py = 0; py < H; py++) {
    const b = (0.5 - (py + 0.5) / H) * 180;
    for (let px = 0; px < W; px++) {
      const l = ((px + 0.5) / W - 0.5) * 360;
      const width = 5 + 7 * Math.exp(-((l / 45) ** 2));
      const band = Math.exp(-((b / width) ** 2));
      const bulge = Math.exp(-((l / 22) ** 2) - (b / 11) ** 2);
      const along = 0.3 + 0.7 * Math.exp(-((Math.abs(l) / 120) ** 2));
      const n = fbm((px / W) * GX * 0.5, (py / H) * GY * 0.5 * 2);
      let v = band * along * (0.45 + 1.1 * n) + bulge * 1.1 * (0.7 + 0.6 * n);
      // The Great Rift: dust lanes splitting the band from Cygnus to Sagittarius.
      if (l > -15 && l < 75) {
        const win = Math.min(1, (l + 15) / 10, (75 - l) / 15);
        const rift = Math.exp(-(((b - 1.2 + 0.015 * l) / 1.8) ** 2)) * win;
        v *= 1 - 0.75 * rift * (0.6 + 0.6 * fbm(px / 9, py / 9));
      }
      v = Math.min(1, Math.max(0, v * 0.85));
      const warm = Math.min(1, bulge * 1.5);
      const i = (py * W + px) * 4;
      img.data[i] = 255 * v * (0.78 + 0.22 * warm);
      img.data[i + 1] = 255 * v * (0.83 + 0.07 * warm);
      img.data[i + 2] = 255 * v * (1.0 - 0.22 * warm);
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  return tex;
}

/** The near side of a moon: grey highlands, dark maria, a few rayed craters. */
function bakeMoon(): THREE.Texture {
  const W = 512, H = 256;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = "#d8d5cf";
  g.fillRect(0, 0, W, H);
  const rnd = mulberry(1969);
  // Near side is centred on u = 0.25 (SphereGeometry's +z), v = 0.5.
  const maria: Array<[number, number, number, number]> = [
    [0.2, 0.36, 0.07, 0.11], [0.26, 0.42, 0.05, 0.07], [0.3, 0.47, 0.045, 0.06], [0.33, 0.56, 0.05, 0.06],
    [0.17, 0.52, 0.06, 0.09], [0.13, 0.42, 0.04, 0.1], [0.28, 0.62, 0.035, 0.05], [0.22, 0.6, 0.03, 0.05],
  ];
  for (const [u, v, rx, ry] of maria) {
    const grad = g.createRadialGradient(u * W, v * H, 0, u * W, v * H, rx * W);
    grad.addColorStop(0, "rgba(120,122,128,0.5)");
    grad.addColorStop(0.7, "rgba(130,132,138,0.3)");
    grad.addColorStop(1, "rgba(140,140,145,0)");
    g.fillStyle = grad;
    g.save();
    g.translate(u * W, v * H);
    g.scale(1, ry / rx);
    g.translate(-u * W, -v * H);
    g.beginPath();
    g.arc(u * W, v * H, rx * W, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  for (let i = 0; i < 260; i++) {
    const x = rnd() * W, y = H * (0.1 + 0.8 * rnd()), r = 1 + rnd() ** 3 * 9;
    g.fillStyle = `rgba(110,110,114,${0.1 + rnd() * 0.15})`;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = `rgba(235,235,230,${0.12 + rnd() * 0.2})`;
    g.beginPath();
    g.arc(x - r * 0.25, y - r * 0.25, r * 0.6, 0, Math.PI * 2);
    g.fill();
  }
  // Tycho's rays, low on the near side.
  const tx = 0.24 * W, ty = 0.74 * H;
  g.strokeStyle = "rgba(240,240,236,0.1)";
  for (let i = 0; i < 18; i++) {
    const a = rnd() * Math.PI * 2, len = 10 + rnd() * 30;
    g.lineWidth = 0.8 + rnd();
    g.beginPath();
    g.moveTo(tx, ty);
    g.lineTo(tx + Math.cos(a) * len * 2, ty + Math.sin(a) * len);
    g.stroke();
  }
  g.fillStyle = "rgba(250,250,245,0.9)";
  g.beginPath();
  g.arc(tx, ty, 2, 0, Math.PI * 2);
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---- Labels ------------------------------------------------------------------

type LabelStyle = "nav" | "const" | "planet" | "iss" | "comet";
interface LabelSpec { text: string; style: LabelStyle; eq?: Vec3 }
const LABEL_COLOR: Record<LabelStyle, [number, number, number]> = {
  nav: [1.0, 0.95, 0.86],
  const: [0.55, 0.68, 0.98],
  planet: [1.0, 0.84, 0.5],
  iss: [0.55, 0.95, 1.0],
  comet: [0.8, 0.95, 1.0],
};

function buildLabels(specs: LabelSpec[], uniforms: Record<string, THREE.IUniform>) {
  const COLS = 3, CW = 340, CH = 32;
  const rows = Math.ceil(specs.length / COLS);
  const c = document.createElement("canvas");
  c.width = COLS * CW;
  c.height = rows * CH;
  const g = c.getContext("2d")!;
  g.textBaseline = "middle";
  g.fillStyle = "#fff";
  g.shadowColor = "rgba(0,0,0,0.9)";
  g.shadowBlur = 4;
  const n = specs.length;
  const pos = new Float32Array(n * 4 * 3);
  const frame = new Float32Array(n * 4);
  const corner = new Float32Array(n * 4 * 2);
  const uv = new Float32Array(n * 4 * 2);
  const size = new Float32Array(n * 4 * 2);
  const color = new Float32Array(n * 4 * 3);
  const alpha = new Float32Array(n * 4).fill(1);
  const index: number[] = [];
  specs.forEach((s, i) => {
    const col = i % COLS, row = Math.floor(i / COLS);
    const caps = s.style === "const";
    g.font = caps ? "600 17px system-ui, sans-serif" : "600 21px system-ui, sans-serif";
    const text = caps ? s.text.toUpperCase().split("").join("\u200a") : s.text;
    const w = Math.min(CW - 8, Math.ceil(g.measureText(text).width) + 8);
    g.fillText(text, col * CW + 4, row * CH + CH / 2, CW - 8);
    const u0 = (col * CW) / c.width, u1 = (col * CW + w) / c.width;
    const v1 = 1 - (row * CH) / c.height, v0 = 1 - ((row + 1) * CH) / c.height;
    const hPx = caps ? 11 : 12.5;
    const wPx = (w / CH) * hPx;
    const cs: Array<[number, number, number, number]> = [[0, 0, u0, v0], [1, 0, u1, v0], [1, 1, u1, v1], [0, 1, u0, v1]];
    cs.forEach(([cx, cy, uu, vv], k) => {
      const j = i * 4 + k;
      const e = s.eq ?? [0, 1, 0];
      pos.set(e, j * 3);
      frame[j] = s.eq ? 0 : 1;
      corner.set([cx, cy], j * 2);
      uv.set([uu, vv], j * 2);
      size.set([wPx, hPx], j * 2);
      color.set(LABEL_COLOR[s.style], j * 3);
    });
    const b = i * 4;
    index.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aFrame", new THREE.BufferAttribute(frame, 1));
  geo.setAttribute("aCorner", new THREE.BufferAttribute(corner, 2));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setAttribute("aSize", new THREE.BufferAttribute(size, 2));
  geo.setAttribute("aColor", new THREE.BufferAttribute(color, 3));
  geo.setAttribute("aAlpha", new THREE.BufferAttribute(alpha, 1));
  geo.setIndex(index);
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uMap: { value: tex } },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform mat3 uEqToWorld;
      uniform vec2 uViewport;
      uniform float uReveal;
      attribute float aFrame;
      attribute vec2 aCorner;
      attribute vec2 aSize;
      attribute vec3 aColor;
      attribute float aAlpha;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vAlpha;
      ${HORIZON}
      void main() {
        vec3 dir = aFrame < 0.5 ? uEqToWorld * position : position;
        vec4 clip = projectionMatrix * modelViewMatrix * vec4(dir * ${R_STARS.toFixed(1)}, 1.0);
        vec2 off = vec2(9.0, -aSize.y * 0.5) + aCorner * aSize;
        clip.xy += off * 2.0 / uViewport * clip.w;
        gl_Position = clip;
        vUv = uv;
        vColor = aColor;
        vAlpha = aAlpha * uReveal * horizonFade(dir.y - 0.01);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec4 t = texture2D(uMap, vUv);
        float a = t.a * vAlpha;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vColor * t.r, a * 0.9);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -880;
  return { mesh, tex, mat, geo };
}

// ---- The sky -----------------------------------------------------------------

export function createNightSky(opts: NightSkyOptions): NightSky {
  const { renderer } = opts;
  const group = new THREE.Group();
  group.name = "night-sky";
  const uEqToWorld = { value: new THREE.Matrix3() };
  const shared = {
    uEqToWorld,
    uTime: { value: 0 },
    uPixelRatio: { value: renderer.getPixelRatio() },
    uViewport: { value: new THREE.Vector2(1, 1) },
    uReveal: { value: 0 },
  };
  const disposables: Array<{ dispose(): void }> = [];

  // ---- Stars -------------------------------------------------------------------
  {
    const n = STARS.length / 4;
    const pos = new Float32Array(n * 3), mag = new Float32Array(n), col = new Float32Array(n * 3), seed = new Float32Array(n);
    const rnd = mulberry(42);
    for (let i = 0; i < n; i++) {
      pos.set(eqVec(STARS[i * 4] / 100, STARS[i * 4 + 1] / 100), i * 3);
      mag[i] = STARS[i * 4 + 2] / 100;
      col.set(bvColor(STARS[i * 4 + 3] / 100), i * 3);
      seed[i] = rnd();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aMag", new THREE.BufferAttribute(mag, 1));
    geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: shared,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        uniform mat3 uEqToWorld;
        uniform float uTime;
        uniform float uPixelRatio;
        attribute float aMag;
        attribute vec3 aColor;
        attribute float aSeed;
        varying vec3 vColor;
        varying float vAlpha;
        ${HORIZON}
        void main() {
          vec3 dir = uEqToWorld * position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(dir * ${R_STARS.toFixed(1)}, 1.0);
          // Scintillation: the low stars twinkle hard, the high ones barely.
          float low = 1.0 - smoothstep(0.05, 0.6, dir.y);
          float tw = 1.0 + (0.08 + 0.4 * low) * sin(uTime * (2.5 + aSeed * 6.0) + aSeed * 61.0)
                         * sin(uTime * (1.3 + aSeed * 2.0) + aSeed * 17.0);
          float size = clamp(5.0 - 0.9 * aMag, 1.4, 8.5);
          gl_PointSize = size * uPixelRatio * (0.85 + 0.15 * tw);
          vAlpha = clamp(1.15 - 0.17 * aMag, 0.22, 1.0) * tw * horizonFade(dir.y);
          vColor = aColor;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float d2 = dot(p, p) * 4.0;
          float a = exp(-d2 * 5.0) + 0.25 * exp(-d2 * 1.6);
          gl_FragColor = vec4(vColor, a * vAlpha);
        }
      `,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = -900;
    group.add(pts);
    disposables.push(geo, mat);
  }

  // ---- Constellation lines -------------------------------------------------------
  const lineAlpha = { value: 0.08 };
  {
    const n = LINES.length / 2;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) pos.set(eqVec(LINES[i * 2] / 100, LINES[i * 2 + 1] / 100), i * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uEqToWorld, uAlpha: lineAlpha },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        uniform mat3 uEqToWorld;
        varying float vY;
        void main() {
          vec3 dir = uEqToWorld * position;
          vY = dir.y;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(dir * ${(R_STARS + 5).toFixed(1)}, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uAlpha;
        varying float vY;
        ${HORIZON}
        void main() { gl_FragColor = vec4(0.5, 0.66, 1.0, uAlpha * horizonFade(vY)); }
      `,
    });
    const lines = new THREE.LineSegments(geo, mat);
    lines.frustumCulled = false;
    lines.renderOrder = -905;
    group.add(lines);
    disposables.push(geo, mat);
  }

  // ---- Milky Way -----------------------------------------------------------------
  const mwTex = bakeMilkyWay();
  const mwMat = new THREE.ShaderMaterial({
    uniforms: { uEqToWorld, uMap: { value: mwTex } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position * ${R_MW.toFixed(1)}, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform mat3 uEqToWorld;
      uniform sampler2D uMap;
      varying vec3 vDir;
      ${HORIZON}
      void main() {
        vec3 d = normalize(vDir);
        vec3 eq = transpose(uEqToWorld) * d;
        // Equatorial (J2000) to galactic.
        mat3 G = mat3(
          -0.0548755604, 0.4941094279, -0.8676661490,
          -0.8734370902, -0.4448296300, -0.1980763734,
          -0.4838350155, 0.7469822445, 0.4559837762);
        vec3 gal = G * eq;
        float l = atan(gal.y, gal.x);
        float b = asin(clamp(gal.z, -1.0, 1.0));
        vec2 uv = vec2(l / 6.2831853 + 0.5, b / 3.1415927 + 0.5);
        vec3 c = texture2D(uMap, uv).rgb;
        // The city's glow eats the low sky.
        float k = smoothstep(0.02, 0.45, d.y) * 0.32;
        gl_FragColor = vec4(c, k);
      }
    `,
  });
  const mwGeo = new THREE.SphereGeometry(1, 48, 24);
  const milkyWay = new THREE.Mesh(mwGeo, mwMat);
  milkyWay.frustumCulled = false;
  milkyWay.renderOrder = -920;
  group.add(milkyWay);
  disposables.push(mwGeo, mwMat, mwTex);

  // ---- Moon ----------------------------------------------------------------------
  const moonTex = bakeMoon();
  const moonSun = { value: new THREE.Vector3(1, 0, 0) };
  const moonMat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: moonTex }, uSun: moonSun },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec2 vUv;
      varying vec3 vView;
      void main() {
        vN = normalize(mat3(modelMatrix) * normal);
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vView = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uSun;
      varying vec3 vN;
      varying vec2 vUv;
      varying vec3 vView;
      void main() {
        vec3 n = normalize(vN);
        float lit = smoothstep(-0.04, 0.1, dot(n, uSun));
        vec3 albedo = texture2D(uMap, vUv).rgb;
        float limb = 0.75 + 0.25 * clamp(dot(n, normalize(vView)), 0.0, 1.0);
        vec3 col = albedo * (lit * 1.5 * limb + 0.06) * vec3(1.0, 0.98, 0.94);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const moonGeo = new THREE.SphereGeometry(1, 48, 32);
  const moon = new THREE.Mesh(moonGeo, moonMat);
  moon.scale.setScalar(MOON_SIZE);
  moon.renderOrder = -890;
  moon.frustumCulled = false;
  moon.userData.alwaysDraw = true;
  group.add(moon);
  disposables.push(moonGeo, moonMat, moonTex);

  // ---- Planets, the ISS and the Moon's glow: one points draw ----------------------
  // Slots: 0..3 planets, 4 ISS, 5 moon halo.
  const GLINTS = 6;
  const glintPos = new Float32Array(GLINTS * 3);
  const glintSize = new Float32Array(GLINTS);
  const glintColor = new Float32Array(GLINTS * 3);
  const glintKind = new Float32Array(GLINTS);
  const glintAlpha = new Float32Array(GLINTS);
  const PLANET_LOOK: Record<PlanetName, { size: number; color: [number, number, number]; kind: number }> = {
    Venus: { size: 11, color: [1.0, 0.98, 0.9], kind: 0 },
    Mars: { size: 8, color: [1.0, 0.55, 0.35], kind: 0 },
    Jupiter: { size: 10, color: [1.0, 0.93, 0.8], kind: 0 },
    Saturn: { size: 15, color: [1.0, 0.86, 0.6], kind: 1 },
  };
  PLANET_NAMES.forEach((p, i) => {
    glintSize[i] = PLANET_LOOK[p].size;
    glintColor.set(PLANET_LOOK[p].color, i * 3);
    glintKind[i] = PLANET_LOOK[p].kind;
  });
  glintSize[4] = 7;
  glintColor.set([1, 1, 0.97], 12);
  glintSize[5] = 220;
  glintColor.set([0.75, 0.82, 1.0], 15);
  glintKind[5] = 2;
  const glintGeo = new THREE.BufferGeometry();
  glintGeo.setAttribute("position", new THREE.BufferAttribute(glintPos, 3));
  glintGeo.setAttribute("aSize", new THREE.BufferAttribute(glintSize, 1));
  glintGeo.setAttribute("aColor", new THREE.BufferAttribute(glintColor, 3));
  glintGeo.setAttribute("aKind", new THREE.BufferAttribute(glintKind, 1));
  glintGeo.setAttribute("aAlpha", new THREE.BufferAttribute(glintAlpha, 1));
  const glintMat = new THREE.ShaderMaterial({
    uniforms: shared,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uPixelRatio;
      attribute float aSize;
      attribute vec3 aColor;
      attribute float aKind;
      attribute float aAlpha;
      varying vec3 vColor;
      varying float vKind;
      varying float vAlpha;
      ${HORIZON}
      void main() {
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position * ${(R_STARS - 10).toFixed(1)}, 1.0);
        gl_PointSize = aSize * uPixelRatio;
        vColor = aColor;
        vKind = aKind;
        vAlpha = aAlpha * horizonFade(position.y);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vKind;
      varying float vAlpha;
      void main() {
        vec2 p = (gl_PointCoord - 0.5) * 2.0;
        float r = length(p);
        float a;
        if (vKind > 1.5) {
          a = exp(-r * r * 9.0) * 0.55 + exp(-r * 4.0) * 0.12;
        } else if (vKind > 0.5) {
          // Saturn: a ball and a tilted ring.
          float ball = smoothstep(0.3, 0.2, r);
          vec2 q = vec2(p.x, p.y * 3.2 + p.x * 0.5);
          float rr = length(q);
          float ring = smoothstep(0.1, 0.0, abs(rr - 0.75)) * (p.y * 3.2 + p.x * 0.5 > 0.0 || r > 0.3 ? 1.0 : 0.0);
          a = max(ball, ring * 0.8) + exp(-r * r * 6.0) * 0.25;
        } else {
          a = exp(-r * r * 10.0) + 0.3 * exp(-r * r * 2.5);
        }
        gl_FragColor = vec4(vColor, a * vAlpha);
      }
    `,
  });
  const glints = new THREE.Points(glintGeo, glintMat);
  glints.frustumCulled = false;
  glints.renderOrder = -885;
  group.add(glints);
  disposables.push(glintGeo, glintMat);

  // ---- Comet Vibey -----------------------------------------------------------------
  const cometMat = new THREE.ShaderMaterial({
    uniforms: shared,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vY;
      void main() {
        vUv = uv;
        vY = normalize(position).y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying float vY;
      ${HORIZON}
      void main() {
        // u runs from just behind the head (0.0 at the nucleus) up the tail; v across.
        float u = vUv.x;
        float v = vUv.y;
        float uu = max(u, 0.0);
        // Coma and nucleus.
        float coma = exp(-(u * u * 2500.0 + v * v * 400.0)) * 1.2 + exp(-(u * u * 260.0 + v * v * 40.0)) * 0.4;
        // Dust tail: broad, warm, curving to one side, fading up its length.
        float w = 0.05 + 0.5 * uu;
        float v0 = 0.35 * uu * uu;
        float dust = exp(-pow((v - v0) / w, 2.0) * 2.0) * exp(-uu * 1.7) * smoothstep(-0.01, 0.03, u);
        // Ion tail: narrow, straight, blue, streaky.
        float wi = 0.025 + 0.09 * uu;
        float streak = 0.75 + 0.25 * sin(v * 70.0 + uu * 9.0 - uTime * 0.6) * sin(v * 23.0 - uTime * 0.25);
        float ion = exp(-pow((v + 0.04 * uu) / wi, 2.0) * 2.0) * exp(-uu * 1.5) * smoothstep(-0.01, 0.05, u) * streak;
        float dA = dust * 0.65, iA = ion * 0.7;
        vec3 col = (vec3(1.0, 0.92, 0.78) * (dA + coma) + vec3(0.5, 0.75, 1.0) * iA) / max(dA + coma + iA, 0.001);
        float hw = 0.25 + 1.3 * uu;
        float edge = (1.0 - smoothstep(0.65 * hw, hw, abs(v))) * (1.0 - smoothstep(0.55, 1.0, u)) * smoothstep(-0.14, -0.06, u);
        float a = clamp(dA + coma + iA, 0.0, 1.0) * edge * horizonFade(vY);
        gl_FragColor = vec4(col, a);
      }
    `,
  });
  const cometGeo = new THREE.BufferGeometry();
  {
    // Built once in world (horizon) space: the comet keeps its spot over the sea.
    const head = fromAltAz(COMET_AT.alt, COMET_AT.az);
    const h = new THREE.Vector3(...head);
    const up = new THREE.Vector3(0, 1, 0.45).normalize();
    const T = up.clone().sub(h.clone().multiplyScalar(up.dot(h))).normalize();
    const B = new THREE.Vector3().crossVectors(h, T).normalize();
    const L = 0.42;
    const us = [-0.14, 1];
    const vs = [-1, 1];
    const pos: number[] = [];
    const uv: number[] = [];
    const segs = 8;
    for (let i = 0; i <= segs; i++) {
      const u = us[0] + (us[1] - us[0]) * (i / segs);
      for (const v of vs) {
        // Points on the sphere so a long tail follows the sky's curve.
        const hw = 0.25 + 1.3 * Math.max(0, u);
        const p = h.clone().addScaledVector(T, u * L).addScaledVector(B, v * hw * L).normalize().multiplyScalar(R_STARS - 20);
        pos.push(p.x, p.y, p.z);
        uv.push(u, v * hw);
      }
    }
    const index: number[] = [];
    for (let i = 0; i < segs; i++) {
      const a = i * 2;
      index.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
    cometGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    cometGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    cometGeo.setIndex(index);
  }
  const comet = new THREE.Mesh(cometGeo, cometMat);
  comet.frustumCulled = false;
  comet.renderOrder = -895;
  group.add(comet);
  disposables.push(cometGeo, cometMat);

  // ---- Shooting stars -----------------------------------------------------------------
  const POOL = 4, SEG = 10, VPM = (SEG + 1) * 2;
  const mPos = new Float32Array(POOL * VPM * 3);
  const mCol = new Float32Array(POOL * VPM * 4);
  const mIdx: number[] = [];
  for (let m = 0; m < POOL; m++) {
    for (let i = 0; i < SEG; i++) {
      const a = m * VPM + i * 2;
      mIdx.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }
  const mGeo = new THREE.BufferGeometry();
  const mPosAttr = new THREE.BufferAttribute(mPos, 3);
  const mColAttr = new THREE.BufferAttribute(mCol, 4);
  mPosAttr.setUsage(THREE.DynamicDrawUsage);
  mColAttr.setUsage(THREE.DynamicDrawUsage);
  mGeo.setAttribute("position", mPosAttr);
  mGeo.setAttribute("color", mColAttr);
  mGeo.setIndex(mIdx);
  const mMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec4 color;
      varying vec4 vC;
      void main() { vC = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      varying vec4 vC;
      void main() { gl_FragColor = vC; }
    `,
  });
  const meteorMesh = new THREE.Mesh(mGeo, mMat);
  meteorMesh.frustumCulled = false;
  meteorMesh.renderOrder = -886;
  group.add(meteorMesh);
  disposables.push(mGeo, mMat);
  interface Meteor { live: boolean; t: number; dur: number; start: THREE.Vector3; dir: THREE.Vector3; len: number; width: number; fire: boolean }
  const meteors: Meteor[] = Array.from({ length: POOL }, () => ({
    live: false, t: 0, dur: 1, start: new THREE.Vector3(), dir: new THREE.Vector3(), len: 0.2, width: 1, fire: false,
  }));
  let nextMeteor = 4 + Math.random() * 10;
  let meteorPinned = false;
  const spawnMeteor = (now: number, m: number[], force?: { fire?: boolean }) => {
    const slot = meteors.find((x) => !x.live);
    if (!slot) return;
    const shower = showerAt(now);
    const alt = 25 + Math.random() * 50, az = Math.random() * 360;
    const P = new THREE.Vector3(...fromAltAz(alt, az));
    let T: THREE.Vector3 | null = null;
    if (shower && Math.random() < 0.7) {
      const R = new THREE.Vector3(...apply3(m, eqVec(shower.shower.ra, shower.shower.dec)));
      if (R.y > 0) T = P.clone().multiplyScalar(R.dot(P)).sub(R).normalize();
    }
    if (!T || !Number.isFinite(T.x)) {
      // Sporadic: any heading, a little more often downward.
      const a = Math.random() * Math.PI * 2;
      const east = new THREE.Vector3(0, 1, 0).cross(P).normalize();
      const north = P.clone().cross(east).normalize();
      T = east.multiplyScalar(Math.cos(a)).addScaledVector(north, Math.sin(a) - 0.5).normalize();
    }
    const fire = force?.fire ?? Math.random() < 0.1;
    slot.live = true;
    slot.t = 0;
    slot.fire = fire;
    slot.dur = fire ? 1.5 + Math.random() * 0.6 : 0.45 + Math.random() * 0.6;
    slot.len = (fire ? 0.3 : 0.12 + Math.random() * 0.16);
    slot.width = fire ? 3.2 : 1.1 + Math.random() * 0.6;
    slot.start.copy(P);
    slot.dir.copy(T);
  };
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
  const updateMeteors = (dt: number) => {
    let any = false;
    meteors.forEach((mt, k) => {
      const base = k * VPM;
      if (mt.live && !meteorPinned) {
        mt.t += dt / mt.dur;
        if (mt.t >= 1) mt.live = false;
      }
      if (!mt.live) {
        for (let i = 0; i < VPM; i++) mCol[(base + i) * 4 + 3] = 0;
        return;
      }
      any = true;
      const life = mt.t;
      const head = Math.min(1, life * 1.15);
      const tail = Math.max(0, head - 0.55);
      const fade = life < 0.85 ? 1 : (1 - life) / 0.15;
      for (let i = 0; i <= SEG; i++) {
        const k2 = i / SEG; // 0 tail .. 1 head
        const s = (tail + (head - tail) * k2) * mt.len;
        tmpA.copy(mt.start).addScaledVector(mt.dir, s).normalize();
        tmpB.crossVectors(tmpA, mt.dir).normalize().multiplyScalar(mt.width * (0.3 + 0.7 * k2));
        const p = tmpA.multiplyScalar(R_STARS - 30);
        mPos.set([p.x + tmpB.x, p.y + tmpB.y, p.z + tmpB.z], (base + i * 2) * 3);
        mPos.set([p.x - tmpB.x, p.y - tmpB.y, p.z - tmpB.z], (base + i * 2 + 1) * 3);
        const a = k2 * k2 * fade * (mt.fire ? 1 : 0.85);
        const c = mt.fire ? (k2 > 0.85 ? [0.75, 1.0, 0.7] : [1.0, 0.8, 0.55]) : [0.85, 0.92, 1.0];
        mCol.set([c[0], c[1], c[2], a], (base + i * 2) * 4);
        mCol.set([c[0], c[1], c[2], a], (base + i * 2 + 1) * 4);
      }
    });
    mPosAttr.needsUpdate = true;
    mColAttr.needsUpdate = true;
    meteorMesh.visible = any;
  };

  // ---- Labels (built the first time somebody looks up) ---------------------------------
  const DYN = ["Moon", ...PLANET_NAMES, "ISS", "Comet Vibey"] as const;
  let labels: ReturnType<typeof buildLabels> | null = null;
  const ensureLabels = () => {
    if (labels) return labels;
    const specs: LabelSpec[] = [
      ...DYN.map((t) => ({ text: t === "ISS" ? "ISS" : t, style: (t === "ISS" ? "iss" : t === "Comet Vibey" ? "comet" : "planet") as LabelStyle })),
      ...NAV_STARS.map(([name, ra, dec]) => ({ text: name, style: "nav" as LabelStyle, eq: eqVec(ra / 100, dec / 100) })),
      ...CONSTELLATIONS.map(([name, ra, dec]) => ({ text: name, style: "const" as LabelStyle, eq: eqVec(ra / 100, dec / 100) })),
    ];
    labels = buildLabels(specs, shared);
    group.add(labels.mesh);
    return labels;
  };
  const setDynLabel = (i: number, dir: Vec3 | THREE.Vector3, alpha: number) => {
    if (!labels) return;
    const pos = labels.geo.getAttribute("position") as THREE.BufferAttribute;
    const al = labels.geo.getAttribute("aAlpha") as THREE.BufferAttribute;
    const d = Array.isArray(dir) ? dir : [dir.x, dir.y, dir.z];
    for (let k = 0; k < 4; k++) {
      pos.setXYZ(i * 4 + k, d[0], d[1], d[2]);
      al.setX(i * 4 + k, alpha);
    }
    pos.needsUpdate = true;
    al.needsUpdate = true;
  };

  // ---- Clock and state --------------------------------------------------------------
  let offsetMs = 0;
  let forcedReveal: number | null = null;
  let reveal = 0;
  let ephemAt = -Infinity;
  let moonUp = false;
  const moonDirEq: { v: Vec3 } = { v: [1, 0, 0] };
  const sunDirEq: { v: Vec3 } = { v: [1, 0, 0] };
  const planetEqs: Vec3[] = PLANET_NAMES.map(() => [1, 0, 0]);
  let illum = 0.5;
  let mw = true;
  const camDir = new THREE.Vector3();
  const camPos = new THREE.Vector3();
  const vp = new THREE.Vector2();
  const cometHead = fromAltAz(COMET_AT.alt, COMET_AT.az);

  const state = () => {
    const now = Date.now() + offsetMs;
    const m = eqToWorld(now);
    const moonW = apply3(m, moonDirEq.v);
    const iss = issAt(now);
    return {
      time: new Date(now).toISOString(),
      moon: { ...altAz(moonW), illumination: illum, shown: moonUp },
      planets: Object.fromEntries(PLANET_NAMES.map((p, i) => [p, altAz(apply3(m, planetEqs[i]))])),
      iss: iss ? { t: iss.t, ...altAz(iss.dir), brightness: iss.brightness } : null,
      shower: showerAt(now)?.shower.name ?? null,
      meteors: meteors.filter((x) => x.live).length,
      reveal,
      debug: { sun: altAz(apply3(m, sunDirEq.v)), moonSun: moonSun.value.toArray(), moonPos: moon.position.toArray(), moonVisible: moon.visible },
    };
  };
  if (typeof window !== "undefined") {
    (window as unknown as Record<string, unknown>).__cityNightSky = {
      state,
      /** Show the sky at a moment (ms since epoch), or null for now. */
      at: (ms: number | null) => { offsetMs = ms == null ? 0 : ms - Date.now(); ephemAt = -Infinity; },
      /** Pin the labels' fade (0..1), or null to follow the camera's pitch. */
      reveal: (k: number | null) => { forcedReveal = k; },
      /** A shooting star now; with `pin` (0..1) it holds at that point of its flight for a photo. */
      meteor: (fire = false, pin?: number) => {
        spawnMeteor(Date.now() + offsetMs, eqToWorld(Date.now() + offsetMs), { fire });
        meteorPinned = pin != null;
        if (pin != null) meteors.forEach((x) => { if (x.live) x.t = pin; });
      },
      /** Jump to the middle of the next ISS pass. */
      iss: () => { const now = Date.now() + offsetMs; const P = 15 * 60 * 1000; offsetMs += (Math.floor(now / P) * P + 150000) - now; },
    };
  }

  return {
    group,
    update(dt, camera) {
      // The old moon disk is the sun by day; at night it stands in only
      // while the real Moon is below the horizon.
      opts.oldMoonMat.visible = !(group.visible && moonUp);
      if (!group.visible) return;
      const now = Date.now() + offsetMs;
      shared.uTime.value += dt;
      camera.getWorldPosition(camPos);
      group.position.copy(camPos);
      renderer.getSize(vp);
      shared.uViewport.value.copy(vp);
      shared.uPixelRatio.value = renderer.getPixelRatio();

      const m = eqToWorld(now);
      uEqToWorld.value.fromArray(m);

      if (Math.abs(now - ephemAt) > 5000) {
        ephemAt = now;
        moonDirEq.v = moonEq(now);
        sunDirEq.v = sunEq(now);
        PLANET_NAMES.forEach((p, i) => { planetEqs[i] = planetEq(p, now); });
        illum = moonIllumination(now);
      }

      // Moon.
      const moonW = apply3(m, moonDirEq.v);
      moonUp = moonW[1] > -0.01;
      moon.visible = moonUp;
      moon.position.set(moonW[0] * R_MOON, moonW[1] * R_MOON, moonW[2] * R_MOON);
      moon.lookAt(camPos);
      const sunW = apply3(m, sunDirEq.v);
      moonSun.value.set(sunW[0], sunW[1], sunW[2]);
      glintPos.set(moonW, 15);
      glintAlpha[5] = moonUp ? 0.25 + 0.75 * illum : 0;

      // Planets.
      PLANET_NAMES.forEach((_, i) => {
        const w = apply3(m, planetEqs[i]);
        glintPos.set(w, i * 3);
        glintAlpha[i] = 1;
      });
      // The space station.
      const iss = issAt(now);
      if (iss) {
        glintPos.set(iss.dir, 12);
        glintAlpha[4] = iss.brightness;
      } else glintAlpha[4] = 0;
      (glintGeo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
      (glintGeo.getAttribute("aAlpha") as THREE.BufferAttribute).needsUpdate = true;

      // Shooting stars.
      nextMeteor -= dt;
      if (nextMeteor <= 0) {
        spawnMeteor(now, m);
        const rate = showerAt(now)?.rate ?? 1;
        nextMeteor = (8 + Math.random() * 45) / rate;
      }
      updateMeteors(dt);

      // Look up and the sky is named.
      camera.getWorldDirection(camDir);
      const want = forcedReveal ?? THREE.MathUtils.smoothstep(camDir.y, 0.3, 0.6);
      reveal += (want - reveal) * Math.min(1, dt * 3);
      shared.uReveal.value = reveal;
      lineAlpha.value = 0.07 + 0.3 * reveal;
      if (reveal > 0.01) {
        ensureLabels();
        labels!.mesh.visible = true;
        setDynLabel(0, moonW, moonUp ? 1 : 0);
        PLANET_NAMES.forEach((_, i) => setDynLabel(1 + i, apply3(m, planetEqs[i]), 1));
        setDynLabel(5, iss ? iss.dir : [0, -1, 0], iss ? Math.min(1, iss.brightness * 2) : 0);
        setDynLabel(6, cometHead, 1);
      } else if (labels) labels.mesh.visible = false;
      milkyWay.visible = mw;
    },
    setQuality(tier) {
      mw = tier !== "lowest";
    },
    dispose() {
      opts.oldMoonMat.visible = true;
      disposables.forEach((d) => d.dispose());
      if (labels) {
        labels.geo.dispose();
        labels.mat.dispose();
        labels.tex.dispose();
      }
      if (typeof window !== "undefined") delete (window as unknown as Record<string, unknown>).__cityNightSky;
    },
  };
}

