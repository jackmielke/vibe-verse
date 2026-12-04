/**
 * The Party Bus itself: an open-top double-decker, all primitives and canvas
 * textures, nothing to download but Vibey.
 *
 * Local frame: forward is +z, the road is y = 0, the centre of the bus is the
 * origin. The top deck is open, has a light-up dance floor, a disco ball on a
 * mast at the front, speaker stacks at the back and Vibey on the decks.
 *
 * No PointLights anywhere: the city's light count is part of every shader's
 * key (see `glitchGuard.ts`), so the glow is emissive paint, additive sprites
 * and an underglow decal.
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

export const BUS = {
  length: 11.4,
  width: 2.7,
  /** Floor of the open top deck, above the road. */
  deckY: 3.25,
  /** The walkable part of the top deck, in local x/z. */
  deck: { x0: -1.05, x1: 1.05, z0: -3.9, z1: 3.7 },
  wheelR: 0.55,
};

/** Neon palette the bus cycles through on the beat. */
export const PARTY_COLORS = [0xff3df2, 0x37f3ff, 0xfff23d, 0x7cff5a, 0xff8a1f, 0x9b5cff];

export interface BusModel {
  group: THREE.Group;
  /** Advance the lights, the ball, the speakers, the wheels. `beat` is city beats since the epoch. */
  animate(o: { dt: number; beat: number; speed: number; doors: number; night: boolean; riders: number }): void;
  /** Redraw the destination board. */
  setSign(text: string): void;
  dispose(): void;
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return { c, x: c.getContext("2d")! };
}

function tex(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** The side livery: a deep violet body with the name in big bubble letters. */
function liveryTexture(flip: boolean): THREE.CanvasTexture {
  const { c, x } = canvas(1024, 256);
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "#5b1fd1");
  g.addColorStop(0.55, "#3a0f99");
  g.addColorStop(1, "#22075e");
  x.fillStyle = g;
  x.fillRect(0, 0, 1024, 256);
  // Confetti flecks.
  let seed = flip ? 7 : 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const cols = ["#ff3df2", "#37f3ff", "#fff23d", "#7cff5a", "#ff8a1f"];
  for (let i = 0; i < 260; i++) {
    x.fillStyle = cols[i % cols.length];
    x.globalAlpha = 0.55 + rnd() * 0.45;
    x.save();
    x.translate(rnd() * 1024, rnd() * 256);
    x.rotate(rnd() * Math.PI);
    x.fillRect(-5, -2, 10, 4);
    x.restore();
  }
  x.globalAlpha = 1;
  // Stripes under the window line.
  x.fillStyle = "#ff3df2";
  x.fillRect(0, 92, 1024, 8);
  x.fillStyle = "#37f3ff";
  x.fillRect(0, 104, 1024, 4);
  // The name. Drawn mirrored on one side so it reads front-to-back on both.
  x.save();
  if (flip) {
    x.translate(1024, 0);
    x.scale(-1, 1);
  }
  x.font = "900 100px 'Arial Black', Impact, system-ui, sans-serif";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.lineJoin = "round";
  x.lineWidth = 18;
  x.strokeStyle = "#140533";
  x.strokeText("PARTY BUS", 512, 170);
  const tg = x.createLinearGradient(0, 120, 0, 220);
  tg.addColorStop(0, "#fff7a8");
  tg.addColorStop(0.5, "#ffd23d");
  tg.addColorStop(1, "#ff8a1f");
  x.fillStyle = tg;
  x.fillText("PARTY BUS", 512, 170);
  x.font = "700 26px system-ui, sans-serif";
  x.fillStyle = "#e9ddff";
  x.fillText("VIBE CITY TOURS  ·  HOP ON, HOP OFF, NEVER STOP", 512, 236);
  x.restore();
  return tex(c);
}

/** Radial glow for the underglow and the halos. */
function glowTexture(): THREE.CanvasTexture {
  const { c, x } = canvas(128, 128);
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,255,255,0.55)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  return tex(c);
}

/** Mirror tiles for the disco ball. */
function mirrorTexture(): THREE.CanvasTexture {
  const { c, x } = canvas(256, 128);
  for (let i = 0; i < 32; i++) {
    for (let j = 0; j < 16; j++) {
      const v = 150 + Math.floor(Math.random() * 105);
      x.fillStyle = `rgb(${v},${v},${Math.min(255, v + 10)})`;
      x.fillRect(i * 8 + 0.5, j * 8 + 0.5, 7, 7);
    }
  }
  return tex(c);
}

export function buildBusModel(o: { lowDetail?: boolean } = {}): BusModel {
  const group = new THREE.Group();
  group.name = "city/party-bus";
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => {
    trash.push(t);
    return t;
  };
  const { length: L, width: W, deckY } = BUS;
  const halfL = L / 2;
  const halfW = W / 2;

  // ---- Materials ---------------------------------------------------------
  const bodyMat = keep(new THREE.MeshStandardMaterial({ color: 0x4a17b8, roughness: 0.35, metalness: 0.25 }));
  const liveryR = keep(liveryTexture(false));
  // A box face's UVs already read left-to-right from outside, on both sides.
  const sideR = keep(new THREE.MeshStandardMaterial({ map: liveryR, roughness: 0.4, metalness: 0.15 }));
  const sideL = sideR;
  // Plain dark glass with a warm party glow behind it. Metallic glass picked up the sky and read as a flat green card.
  const glassMat = keep(new THREE.MeshStandardMaterial({ color: 0x100822, roughness: 0.2, metalness: 0.1, emissive: 0x3a1066, emissiveIntensity: 0.5 }));
  const darkMat = keep(new THREE.MeshStandardMaterial({ color: 0x15121c, roughness: 0.8 }));
  const chromeMat = keep(new THREE.MeshStandardMaterial({ color: 0xdedce8, roughness: 0.2, metalness: 1 }));
  const tyreMat = keep(new THREE.MeshStandardMaterial({ color: 0x121212, roughness: 0.9 }));
  const hubMat = keep(new THREE.MeshStandardMaterial({ color: 0xffd23d, roughness: 0.3, metalness: 0.8, emissive: 0x664400, emissiveIntensity: 0.3 }));
  const headMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6d8, emissiveIntensity: 1.6 }));
  const tailMat = keep(new THREE.MeshStandardMaterial({ color: 0xff2040, emissive: 0xff1030, emissiveIntensity: 1.4 }));
  /** Neon tubes: one material each so the colours can chase. */
  const neonA = keep(new THREE.MeshBasicMaterial({ color: PARTY_COLORS[0], toneMapped: false }));
  const neonB = keep(new THREE.MeshBasicMaterial({ color: PARTY_COLORS[1], toneMapped: false }));

  const box = (w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, shadow = false) => {
    const m = new THREE.Mesh(keep(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    if (shadow) m.castShadow = true;
    group.add(m);
    return m;
  };

  // ---- Body --------------------------------------------------------------
  // Box faces: +x, -x, +y, -y, +z, -z. Livery on both sides.
  const lowerH = 2.55;
  const floorY = 0.62;
  box(W, lowerH, L, [sideL, sideR, bodyMat, darkMat, bodyMat, bodyMat], 0, floorY + lowerH / 2, 0, true);
  // Top deck floor slab and its lip.
  box(W + 0.04, 0.12, L + 0.04, bodyMat, 0, deckY - 0.06, 0);
  // Skirt.
  box(W - 0.1, 0.3, L - 0.4, darkMat, 0, 0.5, 0);
  // Windows, lower deck: a band each side plus the windscreen.
  for (const sx of [-1, 1]) {
    const band = new THREE.Mesh(keep(new THREE.PlaneGeometry(L - 3.2, 0.72)), glassMat);
    band.position.set(sx * (halfW + 0.012), floorY + lowerH - 0.48, -0.7);
    band.rotation.y = sx * Math.PI / 2;
    group.add(band);
  }
  const screen = new THREE.Mesh(keep(new THREE.PlaneGeometry(W - 0.3, 1.25)), glassMat);
  screen.position.set(0, floorY + 1.6, halfL + 0.012);
  group.add(screen);
  // Door on the kerb (right, -x when facing +z) side, front: two leaves.
  const doorMat = keep(new THREE.MeshStandardMaterial({ color: 0x241050, roughness: 0.2, metalness: 0.5, emissive: 0x37f3ff, emissiveIntensity: 0.25 }));
  const doors: THREE.Mesh[] = [];
  for (const k of [0, 1]) {
    const d = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.6, 2.0)), doorMat);
    d.position.set(-halfW - 0.015, floorY + 1.05, halfL - 1.6 + (k ? 0.6 : 0));
    d.rotation.y = -Math.PI / 2;
    group.add(d);
    doors.push(d);
  }
  // Bumpers, grille, lights.
  box(W + 0.08, 0.32, 0.22, chromeMat, 0, 0.62, halfL + 0.06);
  box(W + 0.08, 0.32, 0.22, chromeMat, 0, 0.62, -halfL - 0.06);
  box(W - 0.9, 0.4, 0.05, darkMat, 0, 1.0, halfL + 0.02);
  for (const sx of [-1, 1]) {
    box(0.36, 0.22, 0.06, headMat, sx * (halfW - 0.35), 1.02, halfL + 0.03);
    box(0.3, 0.3, 0.06, tailMat, sx * (halfW - 0.3), 1.1, -halfL - 0.03);
  }
  // Destination board above the windscreen.
  const sign = canvas(512, 96);
  const signTex = keep(tex(sign.c));
  const signMat = keep(new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false }));
  const signMesh = new THREE.Mesh(keep(new THREE.PlaneGeometry(W - 0.4, 0.42)), signMat);
  signMesh.position.set(0, floorY + lowerH - 0.3, halfL + 0.015);
  group.add(signMesh);
  const setSign = (text: string) => {
    const x = sign.x;
    x.fillStyle = "#07040f";
    x.fillRect(0, 0, 512, 96);
    x.font = "bold 46px 'Courier New', monospace";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.shadowColor = "#ffb000";
    x.shadowBlur = 12;
    x.fillStyle = "#ffc23d";
    x.fillText(text.toUpperCase().slice(0, 18), 256, 50);
    x.shadowBlur = 0;
    signTex.needsUpdate = true;
  };
  setSign("PARTY BUS");

  // Wheels.
  const wheels: THREE.Group[] = [];
  const tyreGeo = keep(new THREE.CylinderGeometry(BUS.wheelR, BUS.wheelR, 0.42, o.lowDetail ? 14 : 22));
  const hubGeo = keep(new THREE.CylinderGeometry(BUS.wheelR * 0.55, BUS.wheelR * 0.55, 0.44, 10));
  for (const wz of [halfL - 2.0, -halfL + 2.3]) {
    for (const sx of [-1, 1]) {
      const wg = new THREE.Group();
      wg.position.set(sx * (halfW - 0.18), BUS.wheelR, wz);
      const tyre = new THREE.Mesh(tyreGeo, tyreMat);
      tyre.rotation.z = Math.PI / 2;
      tyre.castShadow = true;
      const hub = new THREE.Mesh(hubGeo, hubMat);
      hub.rotation.z = Math.PI / 2;
      const spin = new THREE.Group();
      spin.add(tyre, hub);
      // A spoke so the turning reads.
      const spoke = new THREE.Mesh(keep(new THREE.BoxGeometry(0.46, 0.08, BUS.wheelR * 1.5)), hubMat);
      spin.add(spoke);
      wg.add(spin);
      group.add(wg);
      wheels.push(spin as unknown as THREE.Group);
    }
  }

  // ---- Neon ------------------------------------------------------------------
  const tube = (len: number, mat: THREE.Material, x: number, y: number, z: number, along: "x" | "z") => {
    const m = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.045, 0.045, len, 6)), mat);
    m.position.set(x, y, z);
    if (along === "z") m.rotation.x = Math.PI / 2;
    else m.rotation.z = Math.PI / 2;
    group.add(m);
    return m;
  };
  for (const sx of [-1, 1]) {
    tube(L, neonA, sx * (halfW + 0.03), floorY + 0.12, 0, "z");
    tube(L, neonB, sx * (halfW + 0.03), deckY - 0.12, 0, "z");
  }
  tube(W, neonA, 0, floorY + 0.12, halfL + 0.05, "x");
  tube(W, neonA, 0, floorY + 0.12, -halfL - 0.05, "x");

  // Underglow: an additive decal on the road.
  const glow = keep(glowTexture());
  const underMat = keep(new THREE.MeshBasicMaterial({ map: glow, color: PARTY_COLORS[0], transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  const under = new THREE.Mesh(keep(new THREE.PlaneGeometry(W + 3.2, L + 3.6)), underMat);
  under.rotation.x = -Math.PI / 2;
  under.position.y = 0.05;
  under.renderOrder = 2;
  group.add(under);

  // ---- Top deck ------------------------------------------------------------
  // Railings.
  const railMat = chromeMat;
  const postGeo = keep(new THREE.CylinderGeometry(0.035, 0.035, 1.0, 6));
  const railTop = deckY + 1.0;
  for (const sx of [-1, 1]) {
    tube(L - 0.2, railMat, sx * (halfW - 0.05), railTop, 0, "z");
    for (let z = -halfL + 0.2; z <= halfL - 0.1; z += 1.4) {
      const p = new THREE.Mesh(postGeo, railMat);
      p.position.set(sx * (halfW - 0.05), deckY + 0.5, z);
      group.add(p);
    }
  }
  tube(W - 0.1, railMat, 0, railTop, halfL - 0.1, "x");
  tube(W - 0.1, railMat, 0, railTop, -halfL + 0.1, "x");
  // String lights along the top rails.
  const bulbGeo = keep(new THREE.SphereGeometry(0.06, 6, 4));
  const bulbMats = PARTY_COLORS.map((c) => keep(new THREE.MeshBasicMaterial({ color: c, toneMapped: false })));
  const bulbs: Array<{ m: THREE.Mesh; i: number }> = [];
  let bi = 0;
  for (const sx of [-1, 1]) {
    for (let z = -halfL + 0.4; z < halfL - 0.2; z += 0.55) {
      const m = new THREE.Mesh(bulbGeo, bulbMats[bi % bulbMats.length]);
      m.position.set(sx * (halfW - 0.05), railTop + 0.1 + Math.sin(z * 2.2) * 0.05, z);
      group.add(m);
      bulbs.push({ m, i: bi++ });
    }
  }

  // Dance floor: tiles that light up on the beat.
  const cols = 3;
  const rows = 10;
  const tileW = (W - 0.3) / cols;
  const tileD = (L - 0.6) / rows;
  const tileGeo = keep(new THREE.BoxGeometry(tileW * 0.94, 0.04, tileD * 0.94));
  const tileMat = keep(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
  const tiles = new THREE.InstancedMesh(tileGeo, tileMat, cols * rows);
  tiles.userData.alwaysDraw = true;
  const tm = new THREE.Matrix4();
  for (let r = 0; r < rows; r++) {
    for (let cI = 0; cI < cols; cI++) {
      tm.makeTranslation(-((cols - 1) / 2) * tileW + cI * tileW, deckY + 0.02, -((rows - 1) / 2) * tileD + r * tileD);
      tiles.setMatrixAt(r * cols + cI, tm);
    }
  }
  tiles.instanceMatrix.needsUpdate = true;
  const tileColor = new THREE.Color();
  for (let i = 0; i < cols * rows; i++) tiles.setColorAt(i, tileColor.set(0x222222));
  keep({ dispose: () => tiles.dispose() });
  group.add(tiles);

  // Disco ball on a mast at the front of the deck.
  const mast = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 8)), chromeMat);
  mast.position.set(0, deckY + 1.1, halfL - 0.9);
  group.add(mast);
  const arm = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.035, 0.035, 0.8, 6)), chromeMat);
  arm.rotation.x = Math.PI / 2;
  arm.position.set(0, deckY + 2.2, halfL - 1.25);
  group.add(arm);
  const mirror = keep(mirrorTexture());
  const ballMat = keep(new THREE.MeshStandardMaterial({ map: mirror, color: 0xffffff, metalness: 0.9, roughness: 0.15, emissive: 0xffffff, emissiveMap: mirror, emissiveIntensity: 0.45, flatShading: true }));
  const ball = new THREE.Mesh(keep(new THREE.SphereGeometry(0.42, 18, 12)), ballMat);
  ball.position.set(0, deckY + 1.85, halfL - 1.6);
  ball.userData.alwaysDraw = true;
  group.add(ball);
  // Sparkle sprites round the ball, and a big halo.
  const sparkleMats = PARTY_COLORS.slice(0, 4).map((c) => keep(new THREE.SpriteMaterial({ map: glow, color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })));
  const sparkles: THREE.Sprite[] = [];
  for (let i = 0; i < 10; i++) {
    const s = new THREE.Sprite(sparkleMats[i % sparkleMats.length]);
    s.scale.setScalar(0.35);
    group.add(s);
    sparkles.push(s);
  }
  const haloMat = keep(new THREE.SpriteMaterial({ map: glow, color: 0xffffff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  const halo = new THREE.Sprite(haloMat);
  halo.scale.setScalar(2.4);
  halo.position.copy(ball.position);
  group.add(halo);
  // Light beams from the ball: thin additive cones that sweep.
  const beamMats = PARTY_COLORS.slice(0, 3).map((c) => keep(new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })));
  const beamGeo = keep(new THREE.ConeGeometry(0.45, 5, 10, 1, true));
  beamGeo.translate(0, -2.5, 0);
  const beams = new THREE.Group();
  beams.position.copy(ball.position);
  for (let i = 0; i < 3; i++) {
    const b = new THREE.Mesh(beamGeo, beamMats[i]);
    // Tip at the ball, sweeping down across the floor and the street.
    b.rotation.z = Math.PI * 0.32;
    const holder = new THREE.Group();
    holder.rotation.y = (i / 3) * Math.PI * 2;
    holder.add(b);
    beams.add(holder);
  }
  group.add(beams);

  // Speaker stacks and the DJ booth at the back of the deck.
  const speakerMat = keep(new THREE.MeshStandardMaterial({ color: 0x1b1626, roughness: 0.7 }));
  const coneMat = keep(new THREE.MeshStandardMaterial({ color: 0x3a3448, roughness: 0.5, metalness: 0.3 }));
  const cones: THREE.Mesh[] = [];
  for (const sx of [-1, 1]) {
    box(0.62, 1.15, 0.55, speakerMat, sx * (halfW - 0.45), deckY + 0.58, -halfL + 0.5, true);
    for (const cy of [0.35, 0.85]) {
      const cone = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 14)), coneMat);
      cone.rotation.x = Math.PI / 2;
      cone.position.set(sx * (halfW - 0.45), deckY + cy, -halfL + 0.8);
      group.add(cone);
      cones.push(cone);
    }
  }
  const boothMat = keep(new THREE.MeshStandardMaterial({ color: 0x0c0a12, roughness: 0.4, metalness: 0.4, emissive: 0x37f3ff, emissiveIntensity: 0.15 }));
  box(1.1, 0.95, 0.5, boothMat, 0, deckY + 0.48, -halfL + 0.55, true);
  const deckTop = box(1.1, 0.04, 0.5, neonB, 0, deckY + 0.97, -halfL + 0.55);
  deckTop.userData.alwaysDraw = true;
  // Platters.
  const platters: THREE.Mesh[] = [];
  for (const sx of [-1, 1]) {
    const p = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.17, 0.17, 0.03, 16)), darkMat);
    p.position.set(sx * 0.27, deckY + 1.0, -halfL + 0.55);
    group.add(p);
    platters.push(p);
  }

  // Vibey on the decks, nodding along.
  const dj = new THREE.Group();
  dj.position.set(0, deckY + 0.05, -halfL + 0.15);
  group.add(dj);
  let djModel: THREE.Object3D | null = null;
  let disposed = false;
  new GLTFLoader().load(
    "/models/vibey.glb",
    (gltf) => {
      if (disposed) return;
      const m = gltf.scene;
      m.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(m);
      const size = bb.getSize(new THREE.Vector3());
      const fit = 1.45 / Math.max(size.x, size.y, size.z, 0.0001);
      m.scale.setScalar(fit);
      m.updateMatrixWorld(true);
      const bb2 = new THREE.Box3().setFromObject(m);
      m.position.y -= bb2.min.y;
      m.rotation.y = 0; // the glb faces +z: towards the dance floor
      m.traverse((n) => {
        if ((n as THREE.Mesh).isMesh) (n as THREE.Mesh).castShadow = true;
      });
      dj.add(m);
      djModel = m;
    },
    undefined,
    () => {
      /* Vibey missing is a bus without a DJ, not a broken bus. */
    },
  );

  // Balloons tied to the front corners.
  const balloons: Array<{ g: THREE.Group; phase: number }> = [];
  const stringMat = keep(new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 }));
  const balloonGeo = keep(new THREE.SphereGeometry(0.28, 12, 10));
  balloonGeo.scale(1, 1.2, 1);
  [[-1, 0xff3df2], [-1, 0xfff23d], [1, 0x37f3ff], [1, 0x7cff5a]].forEach(([sx, col], i) => {
    const g = new THREE.Group();
    g.position.set((sx as number) * (halfW - 0.05), railTop, halfL - 0.3 - (i % 2) * 0.45);
    const mat = keep(new THREE.MeshStandardMaterial({ color: col as number, roughness: 0.25, metalness: 0.1, emissive: col as number, emissiveIntensity: 0.25 }));
    const b = new THREE.Mesh(balloonGeo, mat);
    b.position.y = 1.15 + (i % 2) * 0.3;
    const sg = keep(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, b.position.y - 0.32, 0)]));
    g.add(new THREE.Line(sg, stringMat), b);
    group.add(g);
    balloons.push({ g, phase: i * 1.7 });
  });

  // ---- Animation -------------------------------------------------------------
  const col = new THREE.Color();
  let wheelAngle = 0;
  let ballSpin = 0;
  let lastBeatI = -1;
  const animate: BusModel["animate"] = ({ dt, beat, speed, doors: doorOpen, night, riders }) => {
    const bI = Math.floor(beat);
    const frac = beat - bI;
    const pulse = Math.pow(1 - frac, 2.2); // a kick on every beat
    // Neon chases, a colour per bar.
    const bar = Math.floor(beat / 4);
    neonA.color.setHex(PARTY_COLORS[bar % PARTY_COLORS.length]);
    neonB.color.setHex(PARTY_COLORS[(bar + 2) % PARTY_COLORS.length]);
    underMat.color.setHex(PARTY_COLORS[(bar + 1) % PARTY_COLORS.length]);
    underMat.opacity = (night ? 0.75 : 0.45) + pulse * 0.35;
    glassMat.emissiveIntensity = 0.4 + pulse * 0.3;
    // Bulbs blink in a running pattern.
    for (const b of bulbs) b.m.visible = (b.i + bI) % 3 !== 0;
    // The floor: a new pattern every beat, brighter with more dancers.
    if (bI !== lastBeatI) {
      lastBeatI = bI;
      const mode = Math.floor(beat / 8) % 3;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c;
          let on: boolean;
          if (mode === 0) on = (r + c + bI) % 2 === 0;
          else if (mode === 1) on = (r + bI) % 4 === 0 || (r + bI) % 4 === 1;
          else on = ((i * 7919 + bI * 104729) % 5) < 2;
          const hex = PARTY_COLORS[(r + c + bar) % PARTY_COLORS.length];
          tiles.setColorAt(i, on ? col.setHex(hex) : col.setHex(0x1a1426));
        }
      }
      if (tiles.instanceColor) tiles.instanceColor.needsUpdate = true;
    }
    tileMat.color.setScalar(0.7 + pulse * 0.3 + Math.min(0.2, riders * 0.03));
    // Ball, sparkles, beams.
    ballSpin += dt * 0.9;
    ball.rotation.y = ballSpin;
    beams.rotation.y = ballSpin * 1.6;
    sparkles.forEach((s, i) => {
      const a = ballSpin * (1.4 + (i % 3) * 0.3) + i * 2.39;
      const r = 0.55 + 0.25 * Math.sin(beat * Math.PI + i);
      s.position.set(ball.position.x + Math.cos(a) * r, ball.position.y + Math.sin(a * 1.3) * 0.35, ball.position.z + Math.sin(a) * r);
      s.scale.setScalar(0.18 + 0.35 * Math.max(0, Math.sin(beat * Math.PI * 2 + i * 1.3)));
    });
    haloMat.opacity = (night ? 0.55 : 0.3) + pulse * 0.25;
    // Speakers thump.
    for (const c of cones) c.scale.set(1 + pulse * 0.25, 1, 1 + pulse * 0.25);
    for (const p of platters) p.rotation.y += dt * 3.5;
    // Vibey nods on the beat and sways on the bar.
    if (djModel) {
      djModel.position.y = Math.max(0, Math.sin(frac * Math.PI)) * 0.08;
      djModel.rotation.z = Math.sin((beat / 2) * Math.PI) * 0.08;
      djModel.rotation.y = Math.sin((beat / 4) * Math.PI) * 0.35;
    }
    // Wheels and balloons.
    wheelAngle += (speed * dt) / BUS.wheelR;
    for (const w of wheels) w.rotation.x = wheelAngle;
    for (const b of balloons) {
      b.g.rotation.x = -Math.min(0.5, speed * 0.05) + Math.sin(beat * 0.5 + b.phase) * 0.08;
      b.g.rotation.z = Math.sin(beat * 0.37 + b.phase) * 0.12;
    }
    // Doors fold in.
    doors[0].position.z = halfL - 1.6 - doorOpen * 0.5;
    doors[1].position.z = halfL - 1.0 + doorOpen * 0.5;
  };

  return {
    group,
    animate,
    setSign,
    dispose() {
      disposed = true;
      group.removeFromParent();
      for (const t of trash) t.dispose();
      djModel?.traverse((n) => {
        const m = n as THREE.Mesh;
        if (m.isMesh) {
          m.geometry.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mm) => mm.dispose());
        }
      });
    },
  };
}
