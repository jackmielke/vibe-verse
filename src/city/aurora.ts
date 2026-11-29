/**
 * Vibe City's aurora: a lit volume over the north sky, not a row of planes.
 *
 * The first aurora was four flat ribbons with a scrolling noise stripe on
 * them, and it read like that (Jack, Nov 29: "looks kind of like static and
 * doesn't look very 3D"). Two reasons. Each band was one plane, so there was
 * nothing behind anything, and the stripes were a 1D hash sampled at 120
 * cycles across a 1.9 km plane, which aliases into exactly the TV-snow
 * shimmer he saw.
 *
 * This one is a slab of sky between two heights, and every sky pixel marches
 * a ray up through it:
 *
 *  - **Curtains are sheets in the ground plane.** A curtain is a line of
 *    constant `w = z + warp(x, t)` that runs roughly east to west, so seen from
 *    the city it is an arc low over the north horizon and, nearer, a fold
 *    hanging overhead. Several arcs, each its own brightness, at different
 *    distances: the near ones stand taller and move faster across the view
 *    than the far ones, which is the depth.
 *  - **Rays are a function of ground position only**, so in perspective they
 *    become the vertical streaks converging toward the zenith that make an
 *    aurora look like one. They drift along the curtain, slowly.
 *  - **Each march step integrates the curtain, it does not sample it.** A
 *    step at a low angle crosses a kilometre of ground, far more than a
 *    curtain is thick, so point samples skip it and alias into speckle. The
 *    sheet profile is a smoothstep derivative, so its integral is the
 *    smoothstep itself: `bandInt(w)` is the exact area between two step ends.
 *    That one line is what keeps the edges clean.
 *  - **Colour is height**: a thin magenta hem at the bottom edge, the bright
 *    oxygen green above it, then teal, then a long violet fade to the top.
 *
 * The same march at 256 x 64 renders a panorama each frame, which the sea
 * samples along its reflected ray, so the bay mirrors the curtains above it
 * and the waves break the reflection into streaks. The panorama costs about a
 * hundredth of the sky pass; the sky pass's step count follows the Glitch
 * Guard tier (`setQuality`).
 *
 * Units: one sky unit is 400 m. The camera moves through the sky at that
 * scale, so flying across the city slides the near folds against the far
 * ones, and climbing brings you toward the hem but never into it.
 *
 * No lights, no new programs after the first frame: the step count is a
 * uniform, the loop bound is a constant.
 */
import * as THREE from "three";

/** Sky units per world metre. */
const SKY_SCALE = 1 / 400;
/** Max march steps, the compile-time bound of the loop. */
const MAX_STEPS = 48;
/** The panorama covers elevation 0 to this many radians. Shared with ocean.ts. */
export const AURORA_PANO_ELEV = 0.95;

const STEPS_BY_TIER: Record<string, number> = { high: 40, balanced: 30, low: 20, lowest: 12 };

/**
 * Tileable value-noise fbm, one independent field per channel. Sampled rather
 * than computed in the shader: a texture fetch is a fraction of the cost of a
 * hashed noise, and mipmaps filter it for free where the march would alias.
 */
function noiseTexture(size = 128): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  // r: big folds, g: small folds, b: hem height, a: rays (fine).
  const chans = [
    { base: 4, oct: 3, seed: 11 },
    { base: 8, oct: 3, seed: 37 },
    { base: 6, oct: 2, seed: 71 },
    { base: 32, oct: 2, seed: 113 },
  ];
  const lattice = (ix: number, iy: number, period: number, seed: number) => {
    const x = ((ix % period) + period) % period;
    const y = ((iy % period) + period) % period;
    let h = (x * 374761393 + y * 668265263 + seed * 982451653) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const vnoise = (u: number, v: number, period: number, seed: number) => {
    const x = u * period;
    const y = v * period;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = lattice(ix, iy, period, seed);
    const b = lattice(ix + 1, iy, period, seed);
    const c = lattice(ix, iy + 1, period, seed);
    const d = lattice(ix + 1, iy + 1, period, seed);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      for (let c = 0; c < 4; c++) {
        const ch = chans[c];
        let sum = 0;
        let amp = 0.5;
        let norm = 0;
        let period = ch.base;
        for (let o = 0; o < ch.oct; o++) {
          sum += vnoise(u, v, period, ch.seed + o * 17) * amp;
          norm += amp;
          amp *= 0.5;
          period *= 2;
        }
        data[(y * size + x) * 4 + c] = Math.round((sum / norm) * 255);
      }
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/** The march, shared by the sky dome and the reflection panorama. */
const AURORA_GLSL = /* glsl */ `
  uniform sampler2D uNoise;
  uniform float uTime;
  uniform vec3 uOrigin;
  uniform float uSteps;
  uniform float uStrength;

  const float H0 = 1.0;       // nominal hem height (400 m)
  const float HLO = 0.72;     // march from a little under it: the hem undulates
  const float H1 = 7.5;       // the violet tops fade out by here (3 km)
  const float SPACING = 6.0;  // ground distance between arcs
  const float ZNEAR = 2.0;    // arcs reach a little south of overhead
  const float ZFAR = -56.0;   // and run out to the north horizon

  float hash1(float n) { return fract(sin(n * 127.1 + 3.7) * 43758.5453); }

  // Curtain coordinate in periods. Folds morph in place (the noise's second
  // axis is time) and drift slowly east.
  vec3 arcField(vec2 q) {
    vec4 n = texture2D(uNoise, vec2(q.x * 0.011 + uTime * 0.0009, uTime * 0.0021 + 0.31));
    float warp = (n.r - 0.5) * 22.0 + (n.g - 0.5) * 5.0;
    float hem = H0 + (n.b - 0.5) * 0.55;
    return vec3((q.y + warp) / SPACING, hem, n.g);
  }
  // Integral of the sheet profile from 0 to w. The profile is the derivative
  // of smoothstep, so this is exact, and it is why a long step still lands
  // the right amount of light instead of skipping the curtain.
  float bandInt(float w, float k) { return floor(w) + smoothstep(0.5 - k, 0.5 + k, fract(w)); }

  vec3 auroraMarch(vec3 ro, vec3 rd, float steps, float jitter) {
    if (rd.y < 0.0005) return vec3(0.0);
    float ta = (HLO - ro.y) / rd.y;
    float tb = (H1 - ro.y) / rd.y;
    float za = ro.z + rd.z * ta;
    float zb = ro.z + rd.z * tb;
    // The slab never crosses an arc for this ray: most of the south sky.
    if (max(za, zb) < ZFAR - 8.0 || min(za, zb) > ZNEAR + 6.0) return vec3(0.0);

    const vec3 HEM = vec3(1.0, 0.28, 0.62);
    const vec3 GREEN = vec3(0.16, 1.0, 0.48);
    const vec3 TEAL = vec3(0.08, 0.78, 0.82);
    const vec3 VIOLET = vec3(0.52, 0.22, 1.0);

    vec3 acc = vec3(0.0);
    float hPrev = HLO;
    vec2 qPrev = ro.xz + rd.xz * ta;
    vec3 fPrev = arcField(qPrev);
    for (int i = 1; i <= ${MAX_STEPS}; i++) {
      if (float(i) > steps) break;
      // Every boundary shifted by the same per-pixel fraction of a step, so
      // the layers do not line up into contour bands across the sky.
      float s = min((float(i) - 1.0 + jitter) / steps, 1.0);
      if (float(i) == steps) s = 1.0;
      // Denser near the bottom, where the hem is sharp.
      float h = HLO + (H1 - HLO) * pow(s, 1.65);
      float t = (h - ro.y) / rd.y;
      vec2 q = ro.xz + rd.xz * t;
      vec3 f = arcField(q);

      // Average sheet density over the step, core and haze.
      float du = f.x - fPrev.x;
      float um = 0.5 * (f.x + fPrev.x);
      float core, haze;
      if (abs(du) > 1e-3) {
        // Mean of the profile over the step, scaled so its peak is 1.
        core = (bandInt(f.x, 0.03) - bandInt(fPrev.x, 0.03)) / du * (0.06 / 1.5);
        haze = (bandInt(f.x, 0.3) - bandInt(fPrev.x, 0.3)) / du * (0.6 / 1.5);
      } else {
        // Running along a sheet: the profile itself (a parabola, peak 1).
        float x = fract(um) - 0.5;
        core = max(0.0, 1.0 - x * x / (0.03 * 0.03));
        haze = max(0.0, 1.0 - x * x / (0.3 * 0.3));
      }

      vec2 qm = 0.5 * (q + qPrev);
      float hm = 0.5 * (h + hPrev);
      float hem = 0.5 * (f.y + fPrev.y);
      float id = floor(um);

      // Where arcs live: the north sky, a wide fan, soft at every edge.
      float fan = smoothstep(2.6, 1.5, abs(qm.x) / (6.0 - qm.y));
      float reach = smoothstep(ZFAR, ZFAR + 12.0, qm.y) * smoothstep(ZNEAR + 3.0, ZNEAR - 2.0, qm.y);
      float bright = (0.22 + 0.95 * hash1(id)) * (0.7 + 0.3 * sin(uTime * 0.13 + id * 2.31));
      // A slow surge travelling along each curtain.
      bright *= 0.72 + 0.38 * sin(qm.x * 0.42 - uTime * 0.27 + id * 1.7 + f.z * 3.0);

      // Rays: fine along the curtain, constant up it, drifting.
      float ray = texture2D(uNoise, vec2(qm.x * 0.16 + uTime * 0.0045 + id * 0.37, id * 0.173 + uTime * 0.0006)).a;
      ray = 0.3 + 1.6 * ray * ray * ray;

      // Height profile above the (undulating) hem.
      float dh = hm - hem;
      float below = exp(min(dh, 0.0) * 22.0);
      float green = exp(-max(dh, 0.0) * 0.6);
      float upper = smoothstep(0.6, 2.6, dh) * exp(-max(dh - 2.6, 0.0) * 0.45);
      vec3 col = mix(GREEN, TEAL, smoothstep(0.8, 2.2, dh));
      col = mix(col, VIOLET, smoothstep(1.8, 4.0, dh));
      col += HEM * smoothstep(0.15, 0.0, abs(dh + 0.02)) * 0.6;
      float prof = below * (green + upper * 0.55);

      float L = min((h - hPrev) / rd.y, 3.0);
      float fade = exp(-t * 0.018);
      acc += col * prof * (core * ray + haze * 0.12) * bright * fan * reach * L * fade;

      hPrev = h;
      qPrev = q;
      fPrev = f;
    }
    // Hide the horizon seam under the sea haze, and roll the top off softly
    // rather than clipping: a curtain's brightest folds go white-green.
    acc *= smoothstep(0.0, 0.035, rd.y) * 3.5;
    return (1.0 - exp(-acc)) * uStrength;
  }
`;

export interface Aurora {
  /** The sky dome. Follows the camera. */
  mesh: THREE.Mesh;
  /** Panorama of the curtains for the sea; elevation 0..AURORA_PANO_ELEV. */
  reflection: THREE.Texture;
  /** Pick a step count from a Glitch Guard tier key. */
  setQuality(tier: string): void;
  update(dt: number, camera: THREE.Vector3, strength: number, renderer?: THREE.WebGLRenderer | null): void;
  dispose(): void;
}

export function createAurora(): Aurora {
  const noise = noiseTexture();
  const shared = {
    uNoise: { value: noise as THREE.Texture },
    uTime: { value: 0 },
    uOrigin: { value: new THREE.Vector3() },
    uStrength: { value: 0 },
  };

  const skyMat = new THREE.ShaderMaterial({
    uniforms: { ...shared, uSteps: { value: STEPS_BY_TIER.high } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    fog: false,
    toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      ${AURORA_GLSL}
      void main() {
        vec3 rd = normalize(vDir);
        if (rd.y <= 0.0) discard;
        // Interleaved gradient noise: a fixed, fine pattern, not a moving one.
        float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        vec3 c = auroraMarch(uOrigin, rd, uSteps, j);
        // A whisper of dither so the dark end of the glow does not band.
        float d = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
        c += (d - 0.5) / 255.0 * step(0.002, c.g);
        gl_FragColor = vec4(max(c, 0.0), 1.0);
      }
    `,
  });
  // Inside the 2600 m sky dome, well inside the 3500 m far plane.
  const domeGeo = new THREE.SphereGeometry(2300, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2);
  const mesh = new THREE.Mesh(domeGeo, skyMat);
  mesh.name = "aurora";
  mesh.frustumCulled = false;
  mesh.renderOrder = -900;
  mesh.userData.alwaysDraw = true;
  mesh.visible = false;

  // ---- Reflection panorama ------------------------------------------------
  const rt = new THREE.WebGLRenderTarget(256, 64, {
    depthBuffer: false,
    stencilBuffer: false,
    magFilter: THREE.LinearFilter,
    minFilter: THREE.LinearFilter,
  });
  rt.texture.wrapS = THREE.RepeatWrapping;
  rt.texture.wrapT = THREE.ClampToEdgeWrapping;
  const panoMat = new THREE.ShaderMaterial({
    uniforms: { ...shared, uSteps: { value: 14 } },
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      ${AURORA_GLSL}
      void main() {
        // Must invert exactly what ocean.ts does with its reflected ray.
        float az = (vUv.x - 0.5) * 6.28318531;
        float el = vUv.y * ${AURORA_PANO_ELEV.toFixed(4)};
        vec3 rd = vec3(cos(el) * cos(az), sin(el), cos(el) * sin(az));
        gl_FragColor = vec4(auroraMarch(uOrigin, rd, uSteps, 0.5), 1.0);
      }
    `,
  });
  const panoGeo = new THREE.PlaneGeometry(2, 2);
  const panoScene = new THREE.Scene();
  const panoQuad = new THREE.Mesh(panoGeo, panoMat);
  panoQuad.frustumCulled = false;
  panoScene.add(panoQuad);
  const panoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  let panoLive = false;

  let time = 0;
  return {
    mesh,
    reflection: rt.texture,
    setQuality(tier) {
      skyMat.uniforms.uSteps.value = STEPS_BY_TIER[tier] ?? STEPS_BY_TIER.balanced;
    },
    update(dt, cam, strength, renderer) {
      time += dt;
      shared.uTime.value = time;
      shared.uStrength.value = strength;
      shared.uOrigin.value.set(cam.x * SKY_SCALE, Math.min(Math.max(cam.y, 0) * SKY_SCALE, 0.5), cam.z * SKY_SCALE);
      mesh.position.copy(cam);
      mesh.visible = strength > 0.002;
      if (renderer && (mesh.visible || panoLive)) {
        // One clear to black on the way out, so the sea is not left holding
        // the last curtain after the look changes.
        panoLive = mesh.visible;
        const prev = renderer.getRenderTarget();
        renderer.setRenderTarget(rt);
        renderer.render(panoScene, panoCam);
        renderer.setRenderTarget(prev);
      }
    },
    dispose() {
      domeGeo.dispose();
      skyMat.dispose();
      panoGeo.dispose();
      panoMat.dispose();
      rt.dispose();
      noise.dispose();
    },
  };
}
