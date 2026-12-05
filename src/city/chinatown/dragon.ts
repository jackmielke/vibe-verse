/**
 * The dance dragon: a head, eleven body pieces and a tail on poles, the
 * dancers who carry them, and the dancer with the pearl the dragon chases.
 *
 * Everything is a handful of instanced meshes, posed every frame from the
 * pole positions `layout.dragonPose` gives (or laid on its rack in the square
 * between dances). No lights; the eyes and pearl glow by emissive alone.
 */
import * as THREE from "three";
import { canvas, merge, tex } from "../landmarks/common";

export interface Pole {
  x: number;
  z: number;
  /** Height the piece is held at. */
  y: number;
  yaw: number;
}

export interface Dragon {
  group: THREE.Group;
  /** Pose it: `dancing` shows the dancers and the pearl's carrier. */
  pose(poles: Pole[], pearl: Pole | null, dancing: boolean, t: number): void;
  setVisible(v: boolean): void;
  setNight(k: number): void;
  dispose(): void;
}

const RED = new THREE.Color("#c8231d");
const GOLD = new THREE.Color("#f0b429");
const WHITE = new THREE.Color("#fff6e6");
const GREEN = new THREE.Color("#2f9e62");

function paint(g: THREE.BufferGeometry, c: THREE.Color): THREE.BufferGeometry {
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** Merge parts that carry a colour attribute (common.merge drops it). */
function mergeColoured(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const clean = parts.map((p) => {
    const q = p.index ? p.toNonIndexed() : p;
    if (!q.attributes.normal) q.computeVertexNormals();
    for (const k of Object.keys(q.attributes)) if (!["position", "normal", "color"].includes(k)) q.deleteAttribute(k);
    return q;
  });
  const pos: number[] = [], nrm: number[] = [], col: number[] = [];
  for (const g of clean) {
    pos.push(...(g.attributes.position.array as Float32Array));
    nrm.push(...(g.attributes.normal.array as Float32Array));
    col.push(...(g.attributes.color.array as Float32Array));
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  out.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  parts.forEach((p) => p.dispose());
  return out;
}

function at<T extends THREE.BufferGeometry>(g: T, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): T {
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

/** The head, facing +z, about 1.7 m long, origin where the pole meets it. */
function headGeometry(): THREE.BufferGeometry {
  const p: THREE.BufferGeometry[] = [];
  // Skull and snout.
  p.push(paint(at(new THREE.BoxGeometry(1.0, 0.75, 0.9), 0, 0.1, 0), RED));
  p.push(paint(at(new THREE.BoxGeometry(0.82, 0.5, 0.8), 0, 0.02, 0.8), RED));
  p.push(paint(at(new THREE.BoxGeometry(0.86, 0.12, 0.84), 0, 0.3, 0.82), GOLD)); // brow ridge on the snout
  // Open jaw with teeth.
  p.push(paint(at(new THREE.BoxGeometry(0.76, 0.16, 0.86), 0, -0.36, 0.72, 0.28), RED));
  for (const s of [-1, 1]) {
    p.push(paint(at(new THREE.ConeGeometry(0.06, 0.18, 4), s * 0.3, -0.18, 1.12, Math.PI), WHITE));
    p.push(paint(at(new THREE.ConeGeometry(0.06, 0.18, 4), s * 0.3, -0.26, 1.06), WHITE));
  }
  // Nose pearls and nostrils.
  p.push(paint(at(new THREE.SphereGeometry(0.11, 8, 6), -0.18, 0.28, 1.2), GOLD));
  p.push(paint(at(new THREE.SphereGeometry(0.11, 8, 6), 0.18, 0.28, 1.2), GOLD));
  // Horns, swept back, and a green crest.
  for (const s of [-1, 1]) {
    p.push(paint(at(new THREE.ConeGeometry(0.08, 0.8, 6), s * 0.3, 0.75, -0.25, -0.75, 0, s * 0.25), GOLD));
    // Ears.
    p.push(paint(at(new THREE.ConeGeometry(0.16, 0.42, 4), s * 0.55, 0.42, -0.05, 0, 0, s * 1.1), GREEN));
    // Cheek fans.
    p.push(paint(at(new THREE.ConeGeometry(0.22, 0.5, 5), s * 0.58, -0.05, 0.25, 0, 0, s * 1.6), GOLD));
  }
  p.push(paint(at(new THREE.ConeGeometry(0.2, 0.7, 4), 0, 0.72, -0.05, -0.4), GREEN));
  // White mane and beard.
  for (let i = 0; i < 9; i++) {
    const a = (i / 8) * Math.PI - Math.PI / 2;
    p.push(paint(at(new THREE.ConeGeometry(0.1, 0.55, 4), Math.sin(a) * 0.55, 0.1 + Math.cos(a) * 0.45, -0.45, -1.4, 0, -a * 0.8), WHITE));
  }
  for (let i = 0; i < 5; i++) p.push(paint(at(new THREE.ConeGeometry(0.06, 0.5, 4), (i - 2) * 0.12, -0.62, 0.95, Math.PI + 0.3), WHITE));
  return mergeColoured(p);
}

/** Eyes: separate so they can glow at night. Facing +z. */
function eyeGeometry(): THREE.BufferGeometry {
  const p: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) p.push(at(new THREE.SphereGeometry(0.15, 10, 8), s * 0.3, 0.42, 0.42));
  return merge(p);
}

/** A dancer: trousers, tunic, sash, head, arms up to the pole. About 1.75 m. */
function dancerGeometry(): THREE.BufferGeometry {
  const BLACK = new THREE.Color("#1d1b22");
  const SHIRT = new THREE.Color("#f2c230");
  const SASH = new THREE.Color("#c8231d");
  const SKIN = new THREE.Color("#c99a72");
  const p: THREE.BufferGeometry[] = [];
  p.push(paint(at(new THREE.BoxGeometry(0.42, 0.62, 0.26), 0, 1.15, 0), SHIRT));
  p.push(paint(at(new THREE.BoxGeometry(0.44, 0.12, 0.28), 0, 0.88, 0), SASH));
  p.push(paint(at(new THREE.BoxGeometry(0.4, 0.12, 0.24), 0, 0.78, 0), BLACK));
  p.push(paint(at(new THREE.SphereGeometry(0.15, 10, 8), 0, 1.62, 0), SKIN));
  p.push(paint(at(new THREE.SphereGeometry(0.155, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0, 1.65, -0.01), BLACK));
  // Arms raised forward to the pole.
  for (const s of [-1, 1]) p.push(paint(at(new THREE.BoxGeometry(0.1, 0.55, 0.1), s * 0.17, 1.5, 0.18, -0.9), SHIRT));
  return mergeColoured(p);
}

/** One leg, hinged at the hip (origin), hanging down. */
function legGeometry(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(0.15, 0.78, 0.17);
  g.translate(0, -0.39, 0);
  const s = new THREE.BoxGeometry(0.16, 0.08, 0.26);
  s.translate(0, -0.78, 0.04);
  return merge([g, s]);
}

function scaleTexture(): THREE.CanvasTexture {
  const { c, x } = canvas(256, 256);
  x.fillStyle = "#c8231d";
  x.fillRect(0, 0, 256, 256);
  const r = 22;
  for (let row = 0; row < 14; row++) {
    for (let col = 0; col < 8; col++) {
      const cx = col * 32 + (row % 2) * 16;
      const cy = row * 20;
      x.fillStyle = row % 2 ? "#b81c18" : "#d4302a";
      x.beginPath();
      x.arc(cx, cy, r, 0, Math.PI);
      x.fill();
      x.strokeStyle = "#f0b429";
      x.lineWidth = 3;
      x.beginPath();
      x.arc(cx, cy, r - 2, 0.15, Math.PI - 0.15);
      x.stroke();
    }
  }
  // A gold stripe along the spine and a pale belly band.
  x.fillStyle = "#f0b429";
  x.fillRect(0, 0, 256, 14);
  x.fillStyle = "#f6dd8c";
  x.fillRect(0, 118, 256, 20);
  return tex(c);
}

export function buildDragon(lowDetail = false): Dragon {
  const group = new THREE.Group();
  group.name = "chinatown-dragon";
  const owned: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(x: T) => (owned.push(x), x);

  const N = 12; // head + 11 pieces; the last piece is the tail
  const vc = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.08 }));

  const head = new THREE.Mesh(keep(headGeometry()), vc);
  head.castShadow = !lowDetail;
  group.add(head);
  const eyeMat = keep(new THREE.MeshStandardMaterial({ color: "#fff3b0", emissive: "#ffd34d", emissiveIntensity: 0.4, roughness: 0.3 }));
  const eyes = new THREE.Mesh(keep(eyeGeometry()), eyeMat);
  head.add(eyes);

  // Body pieces: a barrel along +z of length 1, scaled to the gap between poles.
  const scales = keep(scaleTexture());
  scales.repeat.set(2, 1);
  const bodyGeo = keep(new THREE.CylinderGeometry(0.46, 0.46, 1, 12, 1, true));
  bodyGeo.rotateZ(Math.PI / 2); // axis along x, so u runs round...
  bodyGeo.rotateY(Math.PI / 2); // ...and then along z.
  bodyGeo.translate(0, 0, 0.5);
  const bodyMat = keep(new THREE.MeshStandardMaterial({ map: scales, roughness: 0.5, side: THREE.DoubleSide }));
  const body = new THREE.InstancedMesh(bodyGeo, bodyMat, N - 1);
  body.castShadow = !lowDetail;
  body.frustumCulled = false;
  group.add(body);

  // The white fringe and gold fin along the spine of each piece.
  const finParts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 3; k++) finParts.push(paint(at(new THREE.ConeGeometry(0.12, 0.42, 4), 0, 0.58, 0.2 + k * 0.3, -0.5), GOLD));
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) finParts.push(paint(at(new THREE.ConeGeometry(0.06, 0.32, 3), s * 0.42, -0.32, 0.2 + k * 0.3, 0, 0, s * 2.6), WHITE));
  const finGeo = keep(mergeColoured(finParts));
  const fins = new THREE.InstancedMesh(finGeo, vc, N - 1);
  fins.frustumCulled = false;
  group.add(fins);

  // The tail tuft on the last pole.
  const tailParts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 7; k++) {
    const a = (k / 6 - 0.5) * 1.6;
    tailParts.push(paint(at(new THREE.ConeGeometry(0.12, 0.9, 4), Math.sin(a) * 0.25, Math.cos(a) * 0.1, -0.45, -1.57 + a * 0.3, a, 0), k % 2 ? GOLD : WHITE));
  }
  const tail = new THREE.Mesh(keep(mergeColoured(tailParts)), vc);
  group.add(tail);

  // Dancers, one per pole plus the pearl's, and their poles.
  const D = N + 1;
  const dancers = new THREE.InstancedMesh(keep(dancerGeometry()), vc, D);
  dancers.castShadow = !lowDetail;
  dancers.frustumCulled = false;
  group.add(dancers);
  const legMat = keep(new THREE.MeshStandardMaterial({ color: "#1d1b22", roughness: 0.8 }));
  const legs = new THREE.InstancedMesh(keep(legGeometry()), legMat, D * 2);
  legs.frustumCulled = false;
  group.add(legs);
  const poleGeo = keep(new THREE.CylinderGeometry(0.03, 0.03, 1, 5));
  poleGeo.translate(0, 0.5, 0);
  const poleMat = keep(new THREE.MeshStandardMaterial({ color: "#7a4a22", roughness: 0.7 }));
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, D);
  poles.frustumCulled = false;
  group.add(poles);

  // The pearl.
  const pearlMat = keep(new THREE.MeshStandardMaterial({ color: "#ffd56b", emissive: "#ff7a2a", emissiveIntensity: 0.5, roughness: 0.25, metalness: 0.4 }));
  const pearl = new THREE.Mesh(keep(new THREE.IcosahedronGeometry(0.32, 2)), pearlMat);
  group.add(pearl);
  const flameMat = keep(new THREE.MeshBasicMaterial({ color: "#ff5a1f", transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
  const flame = new THREE.Mesh(keep(new THREE.ConeGeometry(0.22, 0.6, 8)), flameMat);
  flame.position.y = 0.4;
  pearl.add(flame);

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const v = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const Z = new THREE.Vector3(0, 0, 1);
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);

  const placeDancer = (i: number, x: number, z: number, yaw: number, t: number, holdY: number, on: boolean) => {
    if (!on) {
      dancers.setMatrixAt(i, hidden);
      poles.setMatrixAt(i, hidden);
      legs.setMatrixAt(i * 2, hidden);
      legs.setMatrixAt(i * 2 + 1, hidden);
      return;
    }
    const phase = t * 7 + i * 0.9;
    const bob = Math.abs(Math.sin(phase)) * 0.08;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    m.compose(v.set(x, bob, z), q, s.set(1, 1, 1));
    dancers.setMatrixAt(i, m);
    for (const side of [0, 1]) {
      const swing = Math.sin(phase + side * Math.PI) * 0.55;
      const lq = new THREE.Quaternion().setFromEuler(new THREE.Euler(swing, yaw, 0, "YXZ"));
      const off = (side ? 0.1 : -0.1);
      m.compose(v.set(x + Math.cos(yaw) * off, 0.82 + bob, z - Math.sin(yaw) * off), lq, s.set(1, 1, 1));
      legs.setMatrixAt(i * 2 + side, m);
    }
    // Pole from the hands (about 1.6 m) up to the piece.
    const top = Math.max(0.2, holdY - 1.55);
    q.identity();
    m.compose(v.set(x + Math.sin(yaw) * 0.32, 1.55 + bob, z + Math.cos(yaw) * 0.32), q, s.set(1, top, 1));
    poles.setMatrixAt(i, m);
  };

  return {
    group,
    pose(P, pearlPole, dancing, t) {
      // Head, looking back along the line from its neck.
      const h = P[0];
      const n = P[1];
      a.set(n.x, n.y, n.z);
      b.set(h.x, h.y, h.z);
      v.subVectors(b, a).normalize();
      head.position.set(h.x, h.y + 0.15, h.z);
      head.quaternion.setFromUnitVectors(Z, v);
      // A playful shake of the head.
      head.rotateZ(Math.sin(t * 2.3) * 0.18);
      for (let i = 0; i < N - 1; i++) {
        const p0 = P[i];
        const p1 = P[i + 1];
        a.set(p1.x, p1.y, p1.z);
        b.set(p0.x, p0.y, p0.z);
        const len = a.distanceTo(b);
        v.subVectors(b, a).normalize();
        q.setFromUnitVectors(Z, v);
        // A touch longer than the gap so the joints overlap.
        m.compose(a, q, s.set(1, 1, len * 1.12 + 0.05));
        body.setMatrixAt(i, m);
        fins.setMatrixAt(i, m);
      }
      body.instanceMatrix.needsUpdate = true;
      fins.instanceMatrix.needsUpdate = true;
      const tp = P[N - 1];
      const tq = P[N - 2];
      tail.position.set(tp.x, tp.y, tp.z);
      v.set(tq.x - tp.x, tq.y - tp.y, tq.z - tp.z).normalize();
      tail.quaternion.setFromUnitVectors(Z, v);
      tail.rotateZ(Math.sin(t * 3.4) * 0.3);

      for (let i = 0; i < N; i++) placeDancer(i, P[i].x, P[i].z, P[i].yaw, t, P[i].y, dancing);
      if (pearlPole) {
        pearl.visible = true;
        pearl.position.set(pearlPole.x, pearlPole.y, pearlPole.z);
        pearl.rotation.y = t * 2.2;
        placeDancer(N, pearlPole.x - Math.sin(pearlPole.yaw) * 0.32, pearlPole.z - Math.cos(pearlPole.yaw) * 0.32, pearlPole.yaw, t, pearlPole.y, dancing);
      } else {
        pearl.visible = false;
        placeDancer(N, 0, 0, 0, t, 0, false);
      }
      dancers.instanceMatrix.needsUpdate = true;
      legs.instanceMatrix.needsUpdate = true;
      poles.instanceMatrix.needsUpdate = true;
      flame.scale.y = 0.8 + Math.sin(t * 13) * 0.25;
    },
    setVisible(vis) {
      group.visible = vis;
    },
    setNight(k) {
      eyeMat.emissiveIntensity = 0.4 + k * 1.4;
      pearlMat.emissiveIntensity = 0.5 + k * 1.6;
    },
    dispose() {
      owned.forEach((o) => o.dispose());
    },
  };
}
