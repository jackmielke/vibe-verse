/**
 * The real city outside a Vibe Heights home.
 *
 * City.tsx renders the live city six times from the right floor of the tower
 * (one square, 90 degree view per direction in `OUTSIDE_FACES`) and copies
 * each frame into a canvas. Here those six pictures become a box around the
 * camera, always centred on whichever camera is drawing (the room's, or a
 * mirror's), so the city sits at infinity behind the glass exactly as it
 * looked from the tower. The pictures are already tone mapped, so the box
 * is drawn as plain colour.
 *
 * A box of planes rather than a CubeTexture on purpose: each plane shows its
 * picture the way it was taken, with no cube map handedness to get wrong.
 */
import * as THREE from "three";

/** Where each picture looks, and which way is up in it. City.tsx and this file must agree. */
export const OUTSIDE_FACES: Array<{ d: [number, number, number]; up: [number, number, number] }> = [
  { d: [0, 0, -1], up: [0, 1, 0] },
  { d: [1, 0, 0], up: [0, 1, 0] },
  { d: [-1, 0, 0], up: [0, 1, 0] },
  { d: [0, 0, 1], up: [0, 1, 0] },
  { d: [0, 1, 0], up: [0, 0, 1] },
  { d: [0, -1, 0], up: [0, 0, -1] },
];

export interface Outside {
  group: THREE.Group;
  dispose(): void;
}

export function buildOutside(faces: HTMLCanvasElement[]): Outside {
  const group = new THREE.Group();
  const D = 40;
  const geo = new THREE.PlaneGeometry(2 * D * 1.002, 2 * D * 1.002);
  const own: Array<{ dispose(): void }> = [geo];
  const T = new THREE.Matrix4();
  OUTSIDE_FACES.forEach((f, i) => {
    const c = faces[i];
    if (!c) return;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: tex, depthWrite: false, depthTest: false, fog: false, toneMapped: false });
    own.push(tex, mat);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(f.d[0] * D, f.d[1] * D, f.d[2] * D);
    m.up.set(...f.up);
    m.lookAt(0, 0, 0);
    m.updateMatrix();
    const local = m.matrix.clone();
    m.matrixAutoUpdate = false;
    m.frustumCulled = false;
    m.renderOrder = -1000;
    // Follow whichever camera is drawing, so the city never gets nearer.
    m.onBeforeRender = (_r, _s, cam) => {
      T.makeTranslation(cam.matrixWorld.elements[12], cam.matrixWorld.elements[13], cam.matrixWorld.elements[14]);
      m.matrixWorld.multiplyMatrices(T, local);
    };
    group.add(m);
  });
  return { group, dispose: () => own.forEach((o) => o.dispose()) };
}
