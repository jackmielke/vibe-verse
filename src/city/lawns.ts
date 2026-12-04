/**
 * Lawns: real grass on every lawn in Vibe City, streamed in around you.
 *
 * Vibe Island has had real blades since November (`islandGrass.ts`): one
 * instanced field of sixty thousand tufts, built once, because the island is
 * one disc and the player is usually standing on it. Everywhere else a lawn
 * was still a flat green polygon: the city's park blocks, Placida's hilltop,
 * the Rock, the radio island, the airport's infield, the sky islands, the
 * savanna. From the air that is fine. At ankle height it is a mint sheet.
 *
 * The same trick cannot simply be repeated per lawn. The airport infield alone
 * is 85,000 m² and the savanna another 15,000; at island density that is two
 * million blades held in memory to draw the fifty metres around you. So this
 * does it the other way round:
 *
 *  - **A lawn is a tag, not a module.** Whoever builds a world calls
 *    `markLawn(mesh, {...})` on its grass. `createLawns` finds every tagged
 *    mesh in the scene (now, and again whenever a world is added later), reads
 *    its upward-facing triangles in world space and files them into a 16 m
 *    grid. Nothing is generated yet.
 *  - **Grass exists only near the camera.** Each frame-ish, the cells within
 *    the tier's radius are made (a few per frame, never more than a couple of
 *    milliseconds) and the ones far behind are thrown away. Memory is bounded
 *    by the radius, not by how much lawn the world has.
 *  - **Nothing grows through things.** When a lawn is filed, every other mesh
 *    lying on it contributes its upward faces as "cover": a path, a plaza, a
 *    floor, a pitch, a pond. A tuft whose spot is under cover, from a
 *    centimetre to 35 cm above the grass, is not planted. That is what
 *    lets a tag be one line: no world has to describe its own paths twice.
 *  - **Blades fade by shrinking.** Out at the edge of the radius they are
 *    scaled to nothing in the vertex shader, so the ring where grass begins is
 *    never a line, and stepping a tier down just pulls the ring in.
 *
 * Every cell shares one geometry and one material, so a lawn costs one draw
 * call per visible 16 m cell and no new shader programs after the first. The
 * blade colour is the lawn's own colour with a little drift, so the grass is
 * the ground standing up rather than a second green laid over it.
 */
import * as THREE from "three";

/** What a world says about one of its lawns. Everything is optional. */
export interface LawnTag {
  /** Blade colour. Defaults to the material's colour, or the map's texel. */
  tint?: THREE.ColorRepresentation;
  /** Take the tint from the material's canvas map at each tuft (painted grounds). */
  mapTint?: boolean;
  /**
   * Grow only where the painted map is green (implies `mapTint`): a ground
   * with sandy paths painted on it keeps its paths bare with no extra work.
   */
  mapGrow?: boolean;
  /** Blade height multiplier: 1 is a lawn (10 to 50 cm), 2 is savanna. */
  height?: number;
  /** Tufts per square metre, relative to the tier's density. Default 1. */
  density?: number;
  /** World-space 0..1 for where grass grows on this lawn; 0 is bare ground. */
  grow?: (x: number, z: number) => number;
}

/**
 * Tag a mesh (or every mesh under a group, or every mesh drawn with a
 * material) as a lawn. Tagging the material is the one-liner for worlds that
 * merge their geometry by material: whatever ends up drawn with it is grass.
 */
export function markLawn(obj: THREE.Object3D | THREE.Material, tag: LawnTag = {}) {
  obj.userData.lawn = tag;
}

function lawnTagOf(o: THREE.Object3D): LawnTag | undefined {
  if (o.userData.lawn) return o.userData.lawn as LawnTag;
  const m = (o as THREE.Mesh).material;
  if (!m) return undefined;
  const first = Array.isArray(m) ? m[0] : m;
  return first?.userData?.lawn as LawnTag | undefined;
}

/** How each Glitch Guard tier spends on grass. */
const TIER_GRASS: Record<string, { radius: number; density: number }> = {
  high: { radius: 64, density: 1 },
  balanced: { radius: 50, density: 0.72 },
  low: { radius: 34, density: 0.45 },
  lowest: { radius: 0, density: 0 },
};

const CELL = 16;
/** Clumps per m² at full density; ~6 blades a clump, so ~7 blades per m². */
const CLUMPS_PER_M2 = 1.25;
/** Max cells kept generated at once (the visible ring plus some slack). */
const CELL_CAP = 110;
/** Time budget for making cells, per frame. */
const BUILD_MS = 2.5;
/** A newly built cell fills in over this long. */
const GROW_MS = 700;
/**
 * How far above the grass a surface counts as lying on it: paths, pads,
 * floors, a pitch. Higher things (a bench seat, a car, an animal that happened
 * to be standing there when the lawn was filed) have grass under them, which
 * is what grass does.
 */
const COVER_H = 0.35;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * One blade: a tapered, curved strip one unit tall. Five vertices, three
 * triangles, greyscale from a dark root to a bright tip so the per-instance
 * colour carries the hue. Normals are bent most of the way to straight up, so
 * a field of randomly-yawed blades reads as a lit mass instead of a lawn of
 * black specks (see the note in islandGrass.ts).
 */
function bladeGeometry(): THREE.BufferGeometry {
  const pos = [
    -0.036, 0, 0, 0.036, 0, 0,
    -0.025, 0.5, 0.05, 0.025, 0.5, 0.05,
    0, 1, 0.3,
  ];
  const shade = [0.56, 0.56, 0.86, 0.86, 1.1];
  const col: number[] = [];
  for (const s of shade) col.push(s, s, s);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 4]);
  geo.computeVertexNormals();
  const n = geo.attributes.normal as THREE.BufferAttribute;
  const up = new THREE.Vector3(0, 1, 0);
  const v = new THREE.Vector3();
  for (let i = 0; i < n.count; i++) {
    v.fromBufferAttribute(n, i).lerp(up, 0.75).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return geo;
}

/** A lawn triangle in world space, with what it needs to plant on it. */
interface LawnTri {
  ax: number; ay: number; az: number;
  bx: number; by: number; bz: number;
  cx: number; cy: number; cz: number;
  /** UVs, when the tint comes from a map. */
  uv?: [number, number, number, number, number, number];
  lawn: LawnSource;
}

/** A cover triangle: something standing on a lawn. */
interface CoverTri {
  ax: number; ay: number; az: number;
  bx: number; by: number; bz: number;
  cx: number; cy: number; cz: number;
  x0: number; x1: number; z0: number; z1: number;
}

interface LawnSource {
  mesh: THREE.Mesh;
  tag: LawnTag;
  tint: THREE.Color;
  /** Downsampled map pixels for `mapTint`. */
  texels?: { w: number; h: number; data: Uint8ClampedArray; repeat: THREE.Vector2; offset: THREE.Vector2 };
  box: THREE.Box3;
}

interface Cell {
  key: string;
  ix: number; iy: number; iz: number;
  tris: LawnTri[];
  center: THREE.Vector3;
  mesh: THREE.InstancedMesh | null;
  /** Instances at full density; `mesh.count` is a prefix of these. */
  full: number;
  lastSeen: number;
  /** When it was built (ms), for the grow-in. */
  born: number;
  sources: Set<THREE.Mesh>;
}

export interface Lawns {
  group: THREE.Group;
  /** Call every frame. */
  update(camera: THREE.Camera, now: number): void;
  /** Find lawns added since the last scan (cheap when nothing is new). */
  rescan(): void;
  setQuality(tier: string): void;
  /** Wind strength, 1 is a breeze. */
  setWind(strength: number): void;
  dispose(): void;
  debug(): { lawns: number; cells: number; built: number; visible: number; blades: number; covers: number; radius: number; density: number };
  /** What the planter sees at a point: the lawn's height and whether it is covered. */
  probe(x: number, z: number): { lawn: number | null; covered: boolean; coverY: number[] };
}

/** Is this object, and everything above it, visible? */
function shown(o: THREE.Object3D | null) {
  for (let p = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}

export function createLawns(opts: {
  scene: THREE.Scene;
  quality: string;
  /** Snow depth 0..1; a deep fall buries the grass. */
  snow?: { value: number };
}): Lawns {
  const { scene } = opts;
  const group = new THREE.Group();
  group.name = "lawns";
  scene.add(group);

  let tier = TIER_GRASS[opts.quality] ?? TIER_GRASS.balanced;

  const geo = bladeGeometry();
  const uniforms = {
    uTime: { value: 0 },
    uWind: { value: 1 },
    uFar: { value: tier.radius },
    uSnow: opts.snow ?? { value: 0 },
  };
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0,
    side: THREE.DoubleSide,
    emissive: new THREE.Color("#0b1f08"),
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uWind = uniforms.uWind;
    shader.uniforms.uFar = uniforms.uFar;
    shader.uniforms.uSnow = uniforms.uSnow;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
         uniform float uTime;
         uniform float uWind;
         uniform float uFar;
         uniform float uSnow;
         varying float vLawnH;`,
      )
      .replace(
        "#include <project_vertex>",
        `vec4 mvPosition = vec4( transformed, 1.0 );
         #ifdef USE_INSTANCING
           // Root of this blade in world space (the group has no transform).
           vec3 root = ( instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
           // Shrink with distance so the edge of the radius is never a line
           // (a wide band, so walking toward a lawn grows it rather than
           // pops it), and a little under snow, never all the way.
           float far = 1.0 - smoothstep( uFar * 0.45, uFar, distance( root, cameraPosition ) );
           float keep = far * ( 1.0 - 0.3 * smoothstep( 0.3, 1.0, uSnow ) );
           mvPosition.xyz *= vec3( 1.0, keep, 1.0 );
           mvPosition = instanceMatrix * mvPosition;
           float h = clamp( position.y, 0.0, 1.0 );
           float phase = root.x * 0.42 + root.z * 0.33;
           float gust = sin( uTime * 0.9 + phase * 0.18 ) * 0.5 + 0.75;
           float s = sin( uTime * 1.7 + phase ) + 0.4 * sin( uTime * 4.1 + phase * 2.3 );
           mvPosition.xz += vec2( 0.86, 0.51 ) * ( s * gust * h * h * 0.1 * uWind * keep );
         #endif
         vLawnH = 0.0;
         #ifdef USE_INSTANCING
           vLawnH = clamp( position.y, 0.0, 1.0 );
         #endif
         mvPosition = modelViewMatrix * mvPosition;
         gl_Position = projectionMatrix * mvPosition;`,
      );
    // Snow frosts the blades from the tips down instead of burying them, so a
    // snowy lawn still reads as a lawn (it used to vanish in a deep fall and
    // show in a light one, which looked like grass popping at random).
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
         uniform float uSnow;
         varying float vLawnH;`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
         diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.9, 0.94, 0.98 ), uSnow * 0.6 * smoothstep( 0.25, 1.0, vLawnH ) );`,
      );
  };
  mat.customProgramCacheKey = () => "vibe-lawns-v2";

  const sources = new Map<THREE.Mesh, LawnSource>();
  const cells = new Map<string, Cell>();
  /** Cover triangles by 2D cell key "ix,iz". */
  const covers = new Map<string, CoverTri[]>();
  let coverCount = 0;
  const queue: Cell[] = [];

  // ---- Scanning ----------------------------------------------------------------------

  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const tmpC = new THREE.Vector3();

  /** Walk a mesh's triangles in world space. Return false from `fn` to stop. */
  function eachTri(
    mesh: THREE.Mesh,
    fn: (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, i0: number, i1: number, i2: number) => void,
  ) {
    const g = mesh.geometry as THREE.BufferGeometry;
    const pos = g.attributes.position as THREE.BufferAttribute | undefined;
    if (!pos) return;
    const idx = g.index;
    const n = idx ? idx.count : pos.count;
    const m = mesh.matrixWorld;
    for (let t = 0; t + 2 < n; t += 3) {
      const i0 = idx ? idx.getX(t) : t;
      const i1 = idx ? idx.getX(t + 1) : t + 1;
      const i2 = idx ? idx.getX(t + 2) : t + 2;
      tmpA.fromBufferAttribute(pos, i0).applyMatrix4(m);
      tmpB.fromBufferAttribute(pos, i1).applyMatrix4(m);
      tmpC.fromBufferAttribute(pos, i2).applyMatrix4(m);
      fn(tmpA, tmpB, tmpC, i0, i1, i2);
    }
  }

  /** Upward facing, and by how much (0 flat-on-its-side, 1 level). */
  function upness(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) {
    const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
    const vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    return len < 1e-9 ? 0 : ny / len;
  }

  function readTexels(map: THREE.Texture | null | undefined) {
    const img = map?.image as CanvasImageSource | undefined;
    if (!img || typeof document === "undefined") return undefined;
    const w0 = (img as HTMLCanvasElement).width;
    const h0 = (img as HTMLCanvasElement).height;
    if (!w0 || !h0) return undefined;
    const w = Math.min(256, w0);
    const h = Math.min(256, h0);
    try {
      const cv = document.createElement("canvas");
      cv.width = w;
      cv.height = h;
      const ctx = cv.getContext("2d", { willReadFrequently: true });
      if (!ctx) return undefined;
      ctx.drawImage(img, 0, 0, w, h);
      return { w, h, data: ctx.getImageData(0, 0, w, h).data, repeat: map!.repeat.clone(), offset: map!.offset.clone() };
    } catch {
      return undefined;
    }
  }

  function addLawn(mesh: THREE.Mesh, tag: LawnTag) {
    const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
    const tint = new THREE.Color(tag.tint ?? material?.color ?? "#5c9a48");
    const src: LawnSource = {
      mesh,
      tag,
      tint,
      texels: tag.mapTint || tag.mapGrow ? readTexels(material?.map) : undefined,
      box: new THREE.Box3().setFromObject(mesh),
    };
    sources.set(mesh, src);
    const uvAttr = (mesh.geometry as THREE.BufferGeometry).attributes.uv as THREE.BufferAttribute | undefined;
    eachTri(mesh, (a, b, c, i0, i1, i2) => {
      if (upness(a, b, c) < 0.85) return;
      const tri: LawnTri = {
        ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z, cx: c.x, cy: c.y, cz: c.z,
        lawn: src,
      };
      if (src.texels && uvAttr) {
        tri.uv = [uvAttr.getX(i0), uvAttr.getY(i0), uvAttr.getX(i1), uvAttr.getY(i1), uvAttr.getX(i2), uvAttr.getY(i2)];
      }
      const iy = Math.floor((a.y + b.y + c.y) / 3 / CELL);
      const ix0 = Math.floor(Math.min(a.x, b.x, c.x) / CELL);
      const ix1 = Math.floor(Math.max(a.x, b.x, c.x) / CELL);
      const iz0 = Math.floor(Math.min(a.z, b.z, c.z) / CELL);
      const iz1 = Math.floor(Math.max(a.z, b.z, c.z) / CELL);
      for (let ix = ix0; ix <= ix1; ix++) {
        for (let iz = iz0; iz <= iz1; iz++) {
          const key = `${ix},${iy},${iz}`;
          let cell = cells.get(key);
          if (!cell) {
            cell = {
              key, ix, iy, iz, tris: [], mesh: null, full: 0, lastSeen: 0, born: 0, sources: new Set(),
              center: new THREE.Vector3((ix + 0.5) * CELL, (a.y + b.y + c.y) / 3, (iz + 0.5) * CELL),
            };
            cells.set(key, cell);
          }
          cell.tris.push(tri);
          cell.sources.add(mesh);
          // A cell already built before this lawn arrived is rebuilt.
          if (cell.mesh || cell.full === -1) dropCell(cell);
        }
      }
    });
  }

  /**
   * File the upward faces of everything standing on a lawn. Only meshes whose
   * bounds overlap a lawn's are read at all, and only their triangles inside
   * a lawn's footprint are kept, so the merged city (a million triangles) is
   * one pass of arithmetic and a handful of kept faces.
   */
  function addCovers(boxes: THREE.Box3[]) {
    if (!boxes.length) return;
    const all = new THREE.Box3();
    for (const b of boxes) all.union(b);
    // A flat lawn's box has no height; what lies on it sits just above.
    all.max.y += COVER_H;
    all.min.y -= 0.1;
    const mb = new THREE.Box3();
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || (m as THREE.SkinnedMesh).isSkinnedMesh) return;
      if (sources.has(m) || lawnTagOf(m) || o === group || m.parent === group) return;
      // People and other things that walk about are not paths (`userData.lawnSkip` on any parent).
      for (let q: THREE.Object3D | null = m; q; q = q.parent) if (q.userData.lawnSkip) return;
      const mm = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material;
      if (!mm || (mm.transparent && (mm as THREE.MeshBasicMaterial).opacity < 0.5)) return;
      const g = m.geometry as THREE.BufferGeometry;
      if (!g.attributes.position) return;
      if (!g.boundingBox) g.computeBoundingBox();
      mb.copy(g.boundingBox!).applyMatrix4(m.matrixWorld);
      if (!mb.intersectsBox(all)) return;
      const hits = boxes.filter((b) => mb.min.x <= b.max.x && mb.max.x >= b.min.x && mb.min.z <= b.max.z && mb.max.z >= b.min.z && mb.max.y >= b.min.y - 0.1 && mb.min.y <= b.max.y + COVER_H);
      if (!hits.length) return;
      eachTri(m, (a, b, c) => {
        if (upness(a, b, c) < 0.3) return;
        const x0 = Math.min(a.x, b.x, c.x), x1 = Math.max(a.x, b.x, c.x);
        const z0 = Math.min(a.z, b.z, c.z), z1 = Math.max(a.z, b.z, c.z);
        const y0 = Math.min(a.y, b.y, c.y), y1 = Math.max(a.y, b.y, c.y);
        let over = false;
        for (const h of hits) {
          if (x0 <= h.max.x && x1 >= h.min.x && z0 <= h.max.z && z1 >= h.min.z && y1 >= h.min.y - 0.05 && y0 <= h.max.y + COVER_H) {
            over = true;
            break;
          }
        }
        if (!over) return;
        const t: CoverTri = { ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z, cx: c.x, cy: c.y, cz: c.z, x0, x1, z0, z1 };
        for (let ix = Math.floor(x0 / CELL); ix <= Math.floor(x1 / CELL); ix++) {
          for (let iz = Math.floor(z0 / CELL); iz <= Math.floor(z1 / CELL); iz++) {
            const k = `${ix},${iz}`;
            let list = covers.get(k);
            if (!list) covers.set(k, (list = []));
            list.push(t);
          }
        }
        coverCount++;
      });
    });
  }

  const scanned = new WeakSet<THREE.Object3D>();
  function rescan() {
    scene.updateMatrixWorld();
    const fresh: THREE.Box3[] = [];
    scene.traverse((o) => {
      if (scanned.has(o) || o === group) return;
      const tag = lawnTagOf(o);
      if (!tag) return;
      scanned.add(o);
      o.traverse((c) => {
        const m = c as THREE.Mesh;
        if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || sources.has(m)) return;
        scanned.add(c);
        addLawn(m, lawnTagOf(c) ?? tag);
        fresh.push(sources.get(m)!.box);
      });
    });
    if (fresh.length) addCovers(fresh);
  }

  // ---- Planting ------------------------------------------------------------------------

  /** Barycentric weights of (x, z) in a triangle's xz shadow, or null. */
  function bary(t: { ax: number; az: number; bx: number; bz: number; cx: number; cz: number }, x: number, z: number) {
    const v0x = t.bx - t.ax, v0z = t.bz - t.az;
    const v1x = t.cx - t.ax, v1z = t.cz - t.az;
    const v2x = x - t.ax, v2z = z - t.az;
    const den = v0x * v1z - v1x * v0z;
    if (Math.abs(den) < 1e-12) return null;
    const v = (v2x * v1z - v1x * v2z) / den;
    const w = (v0x * v2z - v2x * v0z) / den;
    const u = 1 - v - w;
    if (u < -1e-4 || v < -1e-4 || w < -1e-4) return null;
    return [u, v, w] as const;
  }

  /** The highest lawn under (x, z) in this cell, and the height there. */
  function lawnAt(cell: Cell, x: number, z: number) {
    let best: LawnTri | null = null;
    let by = -Infinity;
    let bw: readonly [number, number, number] | null = null;
    for (const t of cell.tris) {
      const w = bary(t, x, z);
      if (!w) continue;
      const y = w[0] * t.ay + w[1] * t.by + w[2] * t.cy;
      if (y > by) {
        by = y;
        best = t;
        bw = w;
      }
    }
    return best ? { tri: best, y: by, w: bw! } : null;
  }

  /** Is something standing on the lawn at (x, y, z)? */
  function covered(x: number, y: number, z: number) {
    const list = covers.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`);
    if (!list) return false;
    for (const t of list) {
      if (x < t.x0 || x > t.x1 || z < t.z0 || z > t.z1) continue;
      const w = bary(t, x, z);
      if (!w) continue;
      const cy = w[0] * t.ay + w[1] * t.by + w[2] * t.cy;
      if (cy > y + 0.008 && cy < y + COVER_H) return true;
    }
    return false;
  }

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const col = new THREE.Color();
  const hsl = { h: 0, s: 0, l: 0 };

  /** The map's texel under a tuft, 0..255 sRGB, or null without a map. */
  const texel: [number, number, number] = [0, 0, 0];
  function texelAt(tri: LawnTri, w: readonly [number, number, number]) {
    const src = tri.lawn;
    if (!src.texels || !tri.uv) return null;
    const u = w[0] * tri.uv[0] + w[1] * tri.uv[2] + w[2] * tri.uv[4];
    const v = w[0] * tri.uv[1] + w[1] * tri.uv[3] + w[2] * tri.uv[5];
    const { w: tw, h: th, data, repeat, offset } = src.texels;
    const fu = u * repeat.x + offset.x;
    const fv = v * repeat.y + offset.y;
    const u1 = fu - Math.floor(fu);
    const v1 = fv - Math.floor(fv);
    const px = Math.min(tw - 1, Math.max(0, Math.floor(u1 * tw)));
    // Canvas rows run top-down; three's flipY puts v = 1 at the top.
    const py = Math.min(th - 1, Math.max(0, Math.floor((1 - v1) * th)));
    const o = (py * tw + px) * 4;
    texel[0] = data[o];
    texel[1] = data[o + 1];
    texel[2] = data[o + 2];
    return texel;
  }

  function tintAt(tri: LawnTri, w: readonly [number, number, number], out: THREE.Color) {
    const t = tri.lawn.tag.mapTint || tri.lawn.tag.mapGrow ? texelAt(tri, w) : null;
    if (t) return out.setRGB(t[0] / 255, t[1] / 255, t[2] / 255, THREE.SRGBColorSpace);
    return out.copy(tri.lawn.tint);
  }

  /** How green the painted map is under a tuft, for `mapGrow`. */
  function mapGreen(tri: LawnTri, w: readonly [number, number, number]) {
    const t = texelAt(tri, w);
    if (!t) return 1;
    return Math.min(1, Math.max(0, (t[1] - Math.max(t[0], t[2] * 1.05)) / 28));
  }

  function build(cell: Cell) {
    const rand = mulberry32(((cell.ix * 73856093) ^ (cell.iy * 19349663) ^ (cell.iz * 83492791)) >>> 0);
    let maxDens = 0;
    for (const t of cell.tris) maxDens = Math.max(maxDens, t.lawn.tag.density ?? 1);
    const clumps = Math.round(CELL * CELL * CLUMPS_PER_M2 * maxDens);
    const mats: number[] = [];
    const cols: number[] = [];
    const x0 = cell.ix * CELL;
    const z0 = cell.iz * CELL;
    let ymin = Infinity, ymax = -Infinity;
    for (let c = 0; c < clumps; c++) {
      const cx = x0 + rand() * CELL;
      const cz = z0 + rand() * CELL;
      const at = lawnAt(cell, cx, cz);
      if (!at) continue;
      const tag = at.tri.lawn.tag;
      const dens = (tag.density ?? 1) / maxDens;
      if (dens < 1 && rand() > dens) continue;
      let grow = tag.grow ? tag.grow(cx, cz) : 1;
      if (tag.mapGrow) grow *= mapGreen(at.tri, at.w);
      if (grow <= 0 || rand() > grow) continue;
      if (covered(cx, at.y, cz)) continue;
      tintAt(at.tri, at.w, col).getHSL(hsl);
      const hm = tag.height ?? 1;
      const clumpH = (0.12 + Math.pow(rand(), 1.7) * 0.4) * (0.55 + grow * 0.45) * hm;
      const hue = hsl.h + (rand() - 0.5) * 0.035;
      const spread = 0.16 + rand() * 0.32;
      const n = 3 + Math.floor(rand() * 5 + grow * 3);
      // The blade's (plane) slope, so tufts on a hillside sit on it.
      const t = at.tri;
      for (let i = 0; i < n; i++) {
        const ba = rand() * Math.PI * 2;
        const br = Math.sqrt(rand()) * spread;
        const bx = cx + Math.cos(ba) * br;
        const bz = cz + Math.sin(ba) * br;
        const w = bary(t, bx, bz);
        const by = w ? w[0] * t.ay + w[1] * t.by + w[2] * t.cy : at.y;
        const h = clumpH * (0.62 + rand() * 0.72);
        const wd = 0.8 + rand() * 0.7;
        euler.set((rand() - 0.5) * 0.36, rand() * Math.PI * 2, (rand() - 0.5) * 0.36);
        q.setFromEuler(euler);
        p.set(bx, by - 0.01, bz);
        s.set(wd, h, wd);
        m4.compose(p, q, s);
        mats.push(...m4.elements);
        // A little lighter than the ground: the ground is the shade between
        // blades, the blades are what the sun lands on.
        col.setHSL(
          hue + (rand() - 0.5) * 0.03,
          THREE.MathUtils.clamp(hsl.s * (0.85 + rand() * 0.3), 0, 1),
          THREE.MathUtils.clamp(hsl.l * (1.02 + rand() * 0.3), 0.04, 0.8),
        );
        cols.push(col.r, col.g, col.b);
        ymin = Math.min(ymin, by);
        ymax = Math.max(ymax, by + h);
      }
    }
    const count = mats.length / 16;
    cell.full = count;
    if (!count) return;
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(mats), 16);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cols), 3);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.matrixAutoUpdate = false;
    mesh.userData.noSnow = true;
    // The Glitch Guard's tiny-mesh cull skips instanced meshes already; this is
    // for anything else that walks the scene.
    mesh.userData.alwaysDraw = true;
    mesh.name = `lawn ${cell.key}`;
    // Bounds by hand: the cell's square, from the lowest root to the tallest tip.
    const box = new THREE.Box3(new THREE.Vector3(x0, ymin, z0), new THREE.Vector3(x0 + CELL, ymax + 0.6, z0 + CELL));
    mesh.boundingBox = box;
    mesh.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    mesh.count = Math.round(count * tier.density);
    cell.mesh = mesh;
    cell.born = nowMs;
    // Starts empty and fills in over GROW_MS (see update), so a cell that
    // arrives right next to you (a warp, the ferry, a fast jetpack) grows in.
    mesh.count = 0;
    growing.add(cell);
    group.add(mesh);
  }

  function dropCell(cell: Cell) {
    cell.full = 0;
    if (!cell.mesh) return;
    group.remove(cell.mesh);
    cell.mesh.dispose();
    cell.mesh = null;
    cell.full = 0;
  }

  // ---- Per frame ----------------------------------------------------------------------

  const camPos = new THREE.Vector3();
  const growing = new Set<Cell>();
  let nowMs = 0;
  let lastNow = 0;
  /** The radius eases toward the tier's, so a Glitch Guard step is a slow pull, not a snap. */
  let farTarget = tier.radius;
  let lastRefresh = 0;
  let lastScan = 0;
  let firstScanAt = 0;
  let frameNo = 0;

  function refresh(now: number) {
    const R = tier.radius;
    queue.length = 0;
    const reach = R + CELL * 0.75;
    for (const cell of cells.values()) {
      const dx = cell.center.x - camPos.x;
      const dy = cell.center.y - camPos.y;
      const dz = cell.center.z - camPos.z;
      const near = R > 0 && dx * dx + dy * dy + dz * dz < reach * reach;
      let ok = near;
      if (ok) {
        // Hidden worlds (an island that is switched off) take their grass with them.
        let any = false;
        for (const m of cell.sources) if (shown(m)) { any = true; break; }
        ok = any;
      }
      if (ok) {
        cell.lastSeen = now;
        if (cell.mesh) cell.mesh.visible = true;
        else if (cell.full === 0) queue.push(cell);
      } else if (cell.mesh) {
        cell.mesh.visible = false;
      }
    }
    // Nearest first.
    queue.sort((a, b) => a.center.distanceToSquared(camPos) - b.center.distanceToSquared(camPos));
    // Over the cap: drop the longest unseen.
    const built = [...cells.values()].filter((c) => c.mesh);
    if (built.length > CELL_CAP) {
      built.sort((a, b) => a.lastSeen - b.lastSeen);
      for (let i = 0; i < built.length - CELL_CAP; i++) {
        const c = built[i];
        dropCell(c);
      }
    }
    // Empty cells that were built and came out empty stay marked by full = -1
    // so they are not retried every refresh.
  }

  return {
    group,
    update(camera, now) {
      frameNo++;
      nowMs = now;
      const dtS = lastNow ? Math.min(0.25, (now - lastNow) / 1000) : 0;
      lastNow = now;
      uniforms.uTime.value = now * 0.001;
      const f = uniforms.uFar.value;
      if (Math.abs(f - farTarget) > 0.01) uniforms.uFar.value = Math.max(1, f + (farTarget - f) * Math.min(1, dtS * 1.2));
      camera.getWorldPosition(camPos);
      if (!firstScanAt) firstScanAt = now;
      // Worlds keep arriving for a while after load (islands, the airport,
      // anything lazy), so look for new lawns now and then.
      if (now - lastScan > (now - firstScanAt < 60000 ? 4000 : 20000)) {
        lastScan = now;
        rescan();
      }
      if (now - lastRefresh > 250) {
        lastRefresh = now;
        refresh(now);
      }
      const t0 = performance.now();
      while (queue.length && performance.now() - t0 < BUILD_MS) {
        const cell = queue.shift()!;
        if (cell.mesh) continue;
        build(cell);
        if (!cell.mesh) cell.full = -1;
      }
      for (const c of growing) {
        if (!c.mesh) {
          growing.delete(c);
          continue;
        }
        const k = Math.min(1, (now - c.born) / GROW_MS);
        c.mesh.count = Math.round(c.full * tier.density * k * k * (3 - 2 * k));
        if (k >= 1) growing.delete(c);
      }
    },
    rescan,
    setQuality(key) {
      tier = TIER_GRASS[key] ?? TIER_GRASS.balanced;
      farTarget = Math.max(1, tier.radius);
      // Coming back from Lowest (radius 0) there is nothing to ease from.
      if (!group.visible) uniforms.uFar.value = farTarget;
      for (const c of cells.values()) if (c.mesh && !growing.has(c)) c.mesh.count = Math.round(c.full * tier.density);
      group.visible = tier.radius > 0;
      lastRefresh = 0;
    },
    setWind(strength) {
      uniforms.uWind.value = strength;
    },
    dispose() {
      for (const c of cells.values()) dropCell(c);
      cells.clear();
      covers.clear();
      scene.remove(group);
      geo.dispose();
      mat.dispose();
    },
    probe(x, z) {
      let at: { y: number } | null = null;
      for (const c of cells.values()) {
        if (Math.floor(x / CELL) !== c.ix || Math.floor(z / CELL) !== c.iz) continue;
        const a = lawnAt(c, x, z);
        if (a && (!at || a.y > at.y)) at = a;
      }
      const coverY: number[] = [];
      for (const t of covers.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []) {
        const w = bary(t, x, z);
        if (w) coverY.push(+(w[0] * t.ay + w[1] * t.by + w[2] * t.cy).toFixed(3));
      }
      return { lawn: at ? at.y : null, covered: at ? covered(x, at.y, z) : false, coverY };
    },
    debug() {
      let built = 0, visible = 0, blades = 0;
      for (const c of cells.values()) {
        if (!c.mesh) continue;
        built++;
        if (c.mesh.visible) {
          visible++;
          blades += c.mesh.count;
        }
      }
      return { lawns: sources.size, cells: cells.size, built, visible, blades, covers: coverCount, radius: tier.radius, density: tier.density };
    },
  };
}
