/**
 * The loft itself: floor, three walls and a wall of glass, the beams, the
 * front door, and Vibe City outside the window.
 *
 * The style (paint, floor, the view) is applied in place by `setStyle`, so
 * changing your paint never rebuilds a mesh. In decorate mode the walls
 * between the camera and the room fade away (`cutaway`), the way a dollhouse
 * opens, and the ceiling goes; walking around, they are all there.
 */
import * as THREE from "three";
import { FLOORS, WALL_PAINTS, type View } from "./catalog";
import { DOOR, ROOM } from "./state";

export interface Room {
  group: THREE.Group;
  /** Floor plane for raycasting placements. */
  floor: THREE.Mesh;
  /** Walls for raycasting wall items: index 1 east, 2 south, 3 west. */
  walls: THREE.Mesh[];
  setStyle(wall: number, floor: number, view: View): void;
  /** Hide walls between the camera and the room (decorate mode), or show everything. */
  cutaway(cam: THREE.Vector3 | null): void;
  /** The real city is the scene's background (Vibe Heights): hide the painted sky and skyline. */
  setOutside(real: boolean): void;
  tick(t: number, dt: number): void;
  /** The lights the room owns, tuned per view. */
  lights: { hemi: THREE.HemisphereLight; sun: THREE.DirectionalLight; fill: THREE.AmbientLight };
  /** 0 for broad day, 1 for deep night: how much lamps matter. */
  darkness(): number;
  dispose(): void;
}

// Read from ROOM when a room is built: Vibe Heights homes come in three sizes.
let { hx, hz, h } = ROOM;
const WALL_T = 0.2;

function canvas(w: number, hgt: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w; c.height = hgt;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function floorTexture(i: number): THREE.CanvasTexture {
  const f = FLOORS[i];
  const t = canvas(512, 512, (g) => {
    g.fillStyle = f.a; g.fillRect(0, 0, 512, 512);
    let s = 11 + i;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    if (f.kind === "planks") {
      for (let row = 0; row < 8; row++) {
        let x = -rnd() * 200;
        while (x < 512) {
          const len = 140 + rnd() * 160;
          const shadeK = 0.9 + rnd() * 0.2;
          g.fillStyle = "#" + new THREE.Color(rnd() < 0.5 ? f.a : f.b).multiplyScalar(shadeK).getHexString();
          g.fillRect(x, row * 64, len, 64);
          g.strokeStyle = "rgba(0,0,0,0.07)"; g.lineWidth = 1.5;
          for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo(x, row * 64 + 8 + k * 9 + rnd() * 3); g.bezierCurveTo(x + len * 0.3, row * 64 + 8 + k * 9 + rnd() * 6, x + len * 0.6, row * 64 + 8 + k * 9 - rnd() * 6, x + len, row * 64 + 8 + k * 9); g.stroke(); }
          g.fillStyle = "rgba(0,0,0,0.28)"; g.fillRect(x, row * 64, 2, 64);
          x += len;
        }
        g.fillStyle = "rgba(0,0,0,0.3)"; g.fillRect(0, row * 64, 512, 2);
      }
    } else if (f.kind === "checker") {
      for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) { g.fillStyle = (a + b) % 2 ? f.b : f.a; g.fillRect(a * 64, b * 64, 64, 64); }
    } else if (f.kind === "terrazzo") {
      const chips = [f.b, "#6c8ead", "#e9c46a", "#8a8a8a", "#2a9d8f"];
      for (let k = 0; k < 900; k++) { g.fillStyle = chips[k % chips.length]; g.beginPath(); g.ellipse(rnd() * 512, rnd() * 512, 2 + rnd() * 6, 2 + rnd() * 4, rnd() * 3, 0, Math.PI * 2); g.fill(); }
    } else if (f.kind === "concrete") {
      for (let k = 0; k < 4000; k++) { g.fillStyle = `rgba(${rnd() < 0.5 ? "0,0,0" : "255,255,255"},${rnd() * 0.06})`; g.fillRect(rnd() * 512, rnd() * 512, 3, 3); }
      g.strokeStyle = "rgba(0,0,0,0.12)"; g.lineWidth = 2;
      g.strokeRect(1, 1, 510, 510);
    } else {
      for (let k = 0; k < 9000; k++) { g.fillStyle = rnd() < 0.5 ? f.b : "#" + new THREE.Color(f.a).multiplyScalar(1.08).getHexString(); g.fillRect(rnd() * 512, rnd() * 512, 2, 2); }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  const scale = f.kind === "checker" ? 1.6 : f.kind === "carpet" ? 3 : 2.2;
  t.repeat.set((hx * 2) / scale, (hz * 2) / scale);
  return t;
}

function wallTexture(color: string, brick: boolean): THREE.CanvasTexture {
  const t = canvas(256, 256, (g) => {
    g.fillStyle = color; g.fillRect(0, 0, 256, 256);
    let s = 5;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    if (brick) {
      for (let r = 0; r < 8; r++) for (let c = -1; c < 4; c++) {
        const x = c * 64 + (r % 2) * 32;
        g.fillStyle = "#" + new THREE.Color(color).multiplyScalar(0.85 + rnd() * 0.3).getHexString();
        g.fillRect(x + 2, r * 32 + 2, 60, 28);
      }
    } else {
      for (let k = 0; k < 2500; k++) { g.fillStyle = `rgba(${rnd() < 0.5 ? "0,0,0" : "255,255,255"},${rnd() * 0.035})`; g.fillRect(rnd() * 256, rnd() * 256, 2, 2); }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(brick ? 6 : 3, brick ? 3 : 1.5);
  return t;
}

/* ------------------------------------------------------------------ */
/* The view                                                           */
/* ------------------------------------------------------------------ */

interface Palette { top: string; mid: string; low: string; sun: string; sunY: number; sunAmt: number; hemiSky: string; hemiGround: string; hemi: number; sunCol: string; sunI: number; amb: number; windows: number; stars: number; dark: number; snow: boolean; water: string }
const PALETTES: Record<View, Palette> = {
  day: { top: "#5fa8e8", mid: "#a9d4f5", low: "#e6f2fb", sun: "#fff6d8", sunY: 0.55, sunAmt: 0.5, hemiSky: "#dbeeff", hemiGround: "#b29a7c", hemi: 1.0, sunCol: "#fff3dc", sunI: 2.4, amb: 0.35, windows: 0.05, stars: 0, dark: 0, snow: false, water: "#3f86b8" },
  sunset: { top: "#2a2a6e", mid: "#d96c8b", low: "#ffbe7a", sun: "#ffd18a", sunY: 0.06, sunAmt: 1, hemiSky: "#ffc7a8", hemiGround: "#6d4c5c", hemi: 0.75, sunCol: "#ffae6b", sunI: 2.2, amb: 0.25, windows: 0.55, stars: 0.15, dark: 0.45, snow: false, water: "#7a4f78" },
  night: { top: "#03051a", mid: "#0c1640", low: "#1d2b5e", sun: "#e8f0ff", sunY: 0.5, sunAmt: 0.25, hemiSky: "#2b3b7a", hemiGround: "#141018", hemi: 0.32, sunCol: "#9db4ff", sunI: 0.45, amb: 0.12, windows: 1, stars: 1, dark: 1, snow: false, water: "#0b1636" },
  snow: { top: "#8b9bb0", mid: "#c3ccd8", low: "#e9edf2", sun: "#ffffff", sunY: 0.4, sunAmt: 0.15, hemiSky: "#e6ecf5", hemiGround: "#9aa4b2", hemi: 0.95, sunCol: "#eef4ff", sunI: 1.2, amb: 0.4, windows: 0.3, stars: 0, dark: 0.2, snow: true, water: "#6f8193" },
};

function buildSky(): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, low: { value: new THREE.Color() },
      sun: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0.2, 0.1, -1).normalize() }, sunAmt: { value: 1 },
      stars: { value: 0 }, time: { value: 0 },
    },
    vertexShader: "varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: [
      "uniform vec3 top; uniform vec3 mid; uniform vec3 low; uniform vec3 sun; uniform vec3 sunDir; uniform float sunAmt; uniform float stars; uniform float time;",
      "varying vec3 vDir;",
      "float hash(vec3 p){ p = fract(p*0.3183099+0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }",
      "void main(){",
      "  float y = vDir.y;",
      "  vec3 c = y > 0.12 ? mix(mid, top, smoothstep(0.12, 0.7, y)) : mix(low, mid, smoothstep(-0.05, 0.12, y));",
      "  float d = max(dot(vDir, sunDir), 0.0);",
      "  c += sun * (pow(d, 400.0) * 2.5 + pow(d, 12.0) * 0.35 * sunAmt);",
      "  vec3 q = floor(vDir * 300.0);",
      "  float s = step(0.9975, hash(q)) * smoothstep(0.05, 0.3, y);",
      "  c += vec3(s) * stars * (0.6 + 0.4 * sin(time * 2.0 + hash(q + 3.0) * 30.0));",
      "  gl_FragColor = vec4(c, 1.0);",
      "}",
    ].join("\n"),
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), mat);
  mesh.renderOrder = -10;
  return { mesh, mat };
}

/** Vibe City from the 30th floor: towers with lit windows, the bay, the red bridge, the needle. */
function buildCity(altitude: number): { group: THREE.Group; windowMat: THREE.MeshStandardMaterial; towerMat: THREE.MeshStandardMaterial; water: THREE.MeshStandardMaterial; snowCaps: THREE.InstancedMesh; tick(t: number): void } {
  const group = new THREE.Group();
  const winTex = canvas(64, 128, (g) => {
    g.fillStyle = "#000"; g.fillRect(0, 0, 64, 128);
    let s = 3;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let r = 0; r < 16; r++) for (let c = 0; c < 8; c++) {
      if (rnd() < 0.42) continue;
      const k = 0.55 + rnd() * 0.45;
      g.fillStyle = `rgb(${Math.floor(255 * k)},${Math.floor(214 * k)},${Math.floor(150 * k)})`;
      g.fillRect(c * 8 + 2, r * 8 + 2, 5, 5);
    }
  });
  winTex.wrapS = winTex.wrapT = THREE.RepeatWrapping;
  const towerMat = new THREE.MeshStandardMaterial({ color: "#58607a", roughness: 0.8, emissive: new THREE.Color("#ffd9a0"), emissiveMap: winTex, emissiveIntensity: 0.5 });
  const windowMat = towerMat;
  const towers: Array<[number, number, number, number, number]> = [];
  let s = 42;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  // Fan out in front of the window wall (negative z), from near and low to far and tall.
  for (let i = 0; i < 140; i++) {
    const dist = 60 + rnd() * 220;
    const ang = (rnd() - 0.5) * 1.9;
    const x = Math.sin(ang) * dist;
    const z = -hz - Math.cos(ang) * dist;
    const w = 8 + rnd() * 14, d = 8 + rnd() * 14;
    // Mostly below us, with a few towers that rise past the window.
    const tall = rnd() < 0.14;
    const hgt = tall ? 100 + rnd() * 70 : 25 + rnd() * 62;
    towers.push([x, z, w, d, Math.max(14, hgt)]);
  }
  const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), towerMat, towers.length);
  // The city sits below us: 92 m down from the 30th floor, more or less from the others.
  const BASE = -altitude;
  const caps = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: "#f4f7fb", roughness: 1 }), towers.length);
  const m4 = new THREE.Matrix4();
  towers.forEach(([x, z, w, d, hgt], i) => {
    m4.compose(new THREE.Vector3(x, BASE + hgt / 2, z), new THREE.Quaternion(), new THREE.Vector3(w, hgt, d));
    inst.setMatrixAt(i, m4);
    m4.compose(new THREE.Vector3(x, BASE + hgt + 0.3, z), new THREE.Quaternion(), new THREE.Vector3(w + 0.2, 0.6, d + 0.2));
    caps.setMatrixAt(i, m4);
  });
  // Stretch the window texture by tower height so floors look the same size everywhere.
  inst.geometry.setAttribute("uv", inst.geometry.getAttribute("uv"));
  winTex.repeat.set(2, 6);
  group.add(inst, caps);
  caps.visible = false;

  const water = new THREE.MeshStandardMaterial({ color: "#3f86b8", roughness: 0.25, metalness: 0.2 });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1400, 700), water);
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, BASE - 0.5, -hz - 420);
  group.add(sea);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 300), new THREE.MeshStandardMaterial({ color: "#3a3f4f", roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, BASE, -hz - 110);
  group.add(ground);

  // The red bridge across the bay, off to the left.
  const red = new THREE.MeshStandardMaterial({ color: "#c0392b", roughness: 0.6, emissive: new THREE.Color("#ff6b4a"), emissiveIntensity: 0 });
  const bridge = new THREE.Group();
  bridge.position.set(-150, BASE, -340);
  bridge.rotation.y = 0.35;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(260, 2, 8), red);
  deck.position.y = 22;
  bridge.add(deck);
  for (const bx of [-70, 70]) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(5, 80, 6), red);
    tower.position.set(bx, 40, 0);
    bridge.add(tower);
  }
  const cablePts: THREE.Vector3[] = [];
  for (let i = 0; i <= 40; i++) { const x = -130 + i * 6.5; const k = Math.abs(x) <= 70 ? 1 - (x / 70) ** 2 : 0; cablePts.push(new THREE.Vector3(x, Math.abs(x) <= 70 ? 78 - k * 50 : 78 - (Math.abs(x) - 70) * 0.9, 0)); }
  bridge.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cablePts), 60, 0.6, 4), red));
  group.add(bridge);

  // A needle tower on the right, with a blinking light on top.
  const needle = new THREE.Group();
  needle.position.set(110, BASE, -180);
  const white = new THREE.MeshStandardMaterial({ color: "#e6e2d8", roughness: 0.6 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 3.2, 150, 10), white);
  shaft.position.y = 75;
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(14, 9, 6, 24), white);
  disc.position.y = 150;
  const blinkMat = new THREE.MeshBasicMaterial({ color: "#ff3030" });
  const blink = new THREE.Mesh(new THREE.SphereGeometry(1.4, 8, 6), blinkMat);
  blink.position.y = 170;
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.8, 16, 6), white);
  spire.position.y = 161;
  needle.add(shaft, disc, spire, blink);
  group.add(needle);

  return {
    group, windowMat, towerMat, water, snowCaps: caps,
    tick(t) { blink.visible = Math.sin(t * 3) > 0.2; red.emissiveIntensity = towerMat.emissiveIntensity * 0.25; },
  };
}

/* ------------------------------------------------------------------ */

export function buildRoom(opts: { light?: boolean; altitude?: number } = {}): Room {
  ({ hx, hz, h } = ROOM);
  const group = new THREE.Group();
  const disposables: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(x: T) => { disposables.push(x); return x; };

  // Floor
  const floorMat = keep(new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0 }));
  const floor = new THREE.Mesh(keep(new THREE.PlaneGeometry(hx * 2, hz * 2)), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.name = "floor";
  group.add(floor);

  // Skirting and walls
  const wallMat = keep(new THREE.MeshStandardMaterial({ roughness: 0.92 }));
  const trimMat = keep(new THREE.MeshStandardMaterial({ color: "#f5f2ec", roughness: 0.6 }));
  const walls: THREE.Mesh[] = [];
  const wallGroups: THREE.Group[] = []; // index 0..3 like nearestWall
  for (let i = 0; i < 4; i++) { const g = new THREE.Group(); wallGroups.push(g); group.add(g); }

  const solid = (w: number, hgt: number, x: number, y: number, z: number, ry: number, g: THREE.Group, m: THREE.Material = wallMat) => {
    const mesh = new THREE.Mesh(keep(new THREE.BoxGeometry(w, hgt, WALL_T)), m);
    mesh.position.set(x, y, z);
    mesh.rotation.y = ry;
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    g.add(mesh);
    return mesh;
  };
  // East (1) and west (3): full.
  walls[1] = solid(hz * 2 + WALL_T * 2, h, hx + WALL_T / 2, h / 2, 0, Math.PI / 2, wallGroups[1]);
  walls[3] = solid(hz * 2 + WALL_T * 2, h, -hx - WALL_T / 2, h / 2, 0, Math.PI / 2, wallGroups[3]);
  // South (2): with a doorway.
  const leftW = DOOR.x - DOOR.w / 2 + hx;
  const rightW = hx - (DOOR.x + DOOR.w / 2);
  walls[2] = solid(leftW, h, -hx + leftW / 2, h / 2, hz + WALL_T / 2, 0, wallGroups[2]);
  solid(rightW, h, hx - rightW / 2, h / 2, hz + WALL_T / 2, 0, wallGroups[2]);
  solid(DOOR.w, h - DOOR.h, DOOR.x, DOOR.h + (h - DOOR.h) / 2, hz + WALL_T / 2, 0, wallGroups[2]);
  // The door: closed, with a number plate and a little window of hallway light.
  const doorMat = keep(new THREE.MeshStandardMaterial({ color: "#3d5a80", roughness: 0.5 }));
  const door = new THREE.Mesh(keep(new THREE.BoxGeometry(DOOR.w - 0.04, DOOR.h - 0.02, 0.06)), doorMat);
  door.position.set(DOOR.x, DOOR.h / 2, hz + 0.04);
  door.castShadow = true;
  wallGroups[2].add(door);
  const knob = new THREE.Mesh(keep(new THREE.SphereGeometry(0.035, 10, 8)), keep(new THREE.MeshStandardMaterial({ color: "#d4af37", metalness: 0.9, roughness: 0.3 })));
  knob.position.set(DOOR.x - DOOR.w / 2 + 0.14, 1.0, hz);
  wallGroups[2].add(knob);
  const frameMat = trimMat;
  for (const sx of [-1, 1]) {
    const jamb = new THREE.Mesh(keep(new THREE.BoxGeometry(0.08, DOOR.h + 0.06, 0.26)), frameMat);
    jamb.position.set(DOOR.x + sx * (DOOR.w / 2 + 0.02), DOOR.h / 2, hz + WALL_T / 2);
    wallGroups[2].add(jamb);
  }
  const lintel = new THREE.Mesh(keep(new THREE.BoxGeometry(DOOR.w + 0.12, 0.08, 0.26)), frameMat);
  lintel.position.set(DOOR.x, DOOR.h + 0.04, hz + WALL_T / 2);
  wallGroups[2].add(lintel);
  const mat = keep(new THREE.MeshStandardMaterial({ color: "#f2e8cf", roughness: 1 }));
  const mat2 = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.9, 0.55)), mat);
  mat2.rotation.x = -Math.PI / 2;
  mat2.position.set(DOOR.x, 0.006, hz - 0.4);
  mat2.receiveShadow = true;
  group.add(mat2);
  const welcome = canvas(256, 160, (g) => {
    g.fillStyle = "#b5835a"; g.fillRect(0, 0, 256, 160);
    g.strokeStyle = "#7f5539"; g.lineWidth = 8; g.strokeRect(10, 10, 236, 140);
    g.fillStyle = "#4a2c1a"; g.font = "bold 44px system-ui"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("HELLO", 128, 82);
  });
  keep(welcome);
  mat.map = welcome;
  mat.needsUpdate = true;

  // Skirting boards on the solid walls.
  const skirt = (len: number, x: number, z: number, ry: number) => {
    const s = new THREE.Mesh(keep(new THREE.BoxGeometry(len, 0.12, 0.03)), trimMat);
    s.position.set(x, 0.06, z);
    s.rotation.y = ry;
    s.receiveShadow = true;
    return s;
  };
  wallGroups[1].add(skirt(hz * 2, hx - 0.015, 0, Math.PI / 2));
  wallGroups[3].add(skirt(hz * 2, -hx + 0.015, 0, Math.PI / 2));
  wallGroups[2].add(skirt(leftW, -hx + leftW / 2, hz - 0.015, 0));
  wallGroups[2].add(skirt(rightW, hx - rightW / 2, hz - 0.015, 0));

  // North (0): floor-to-ceiling glass in black steel frames, and a low sill.
  const steel = keep(new THREE.MeshStandardMaterial({ color: "#1e1f24", roughness: 0.45, metalness: 0.6 }));
  const north = wallGroups[0];
  const sill = new THREE.Mesh(keep(new THREE.BoxGeometry(hx * 2 + WALL_T * 2, 0.3, WALL_T + 0.1)), steel);
  sill.position.set(0, 0.15, -hz - WALL_T / 2);
  north.add(sill);
  const head = new THREE.Mesh(keep(new THREE.BoxGeometry(hx * 2 + WALL_T * 2, 0.2, WALL_T)), steel);
  head.position.set(0, h - 0.1, -hz - WALL_T / 2);
  north.add(head);
  const panes = Math.max(3, Math.round(hx));
  for (let i = 0; i <= panes; i++) {
    const m = new THREE.Mesh(keep(new THREE.BoxGeometry(0.08, h, 0.14)), steel);
    m.position.set(-hx + (i / panes) * hx * 2, h / 2, -hz - 0.04);
    m.castShadow = true;
    north.add(m);
  }
  const transom = new THREE.Mesh(keep(new THREE.BoxGeometry(hx * 2, 0.06, 0.12)), steel);
  transom.position.set(0, h * 0.72, -hz - 0.04);
  transom.castShadow = true;
  north.add(transom);
  const glass = new THREE.Mesh(keep(new THREE.PlaneGeometry(hx * 2, h)), keep(new THREE.MeshStandardMaterial({ color: "#bcd7e6", transparent: true, opacity: 0.08, roughness: 0.05, metalness: 0.4, depthWrite: false })));
  glass.position.set(0, h / 2, -hz - 0.05);
  north.add(glass);

  // Ceiling and beams.
  const ceilMat = keep(new THREE.MeshStandardMaterial({ color: "#f4f1ea", roughness: 0.95 }));
  const ceiling = new THREE.Group();
  const ceil = new THREE.Mesh(keep(new THREE.PlaneGeometry(hx * 2 + 0.4, hz * 2 + 0.4)), ceilMat);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = h;
  ceiling.add(ceil);
  const beamMat = keep(new THREE.MeshStandardMaterial({ color: "#5b4636", roughness: 0.8 }));
  const beams = Math.max(3, Math.round(hx * 0.8));
  for (let i = 0; i < beams; i++) {
    const b = new THREE.Mesh(keep(new THREE.BoxGeometry(0.22, 0.28, hz * 2)), beamMat);
    b.position.set(-hx + 1.2 + i * ((hx * 2 - 2.4) / (beams - 1)), h - 0.14, 0);
    b.castShadow = true;
    ceiling.add(b);
  }
  // A couple of pendant bulbs, purely decorative.
  const bulbMat = keep(new THREE.MeshStandardMaterial({ color: "#fff2cf", emissive: new THREE.Color("#ffcf7a"), emissiveIntensity: 0.6 }));
  for (const [bx, bz] of [[-hx * 0.25, 0.2], [hx * 0.4, Math.min(1.2, hz - 1)]]) {
    const cord = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.006, 0.006, 0.9, 4)), steel);
    cord.position.set(bx, h - 0.45, bz);
    const bulb = new THREE.Mesh(keep(new THREE.SphereGeometry(0.07, 12, 10)), bulbMat);
    bulb.position.set(bx, h - 0.95, bz);
    ceiling.add(cord, bulb);
  }
  group.add(ceiling);

  // Outside.
  const sky = buildSky();
  keep(sky.mat); keep(sky.mesh.geometry);
  group.add(sky.mesh);
  const city = buildCity(opts.altitude ?? 92);
  group.add(city.group);
  // Falling snow outside the glass, for the snow view.
  const flakeCount = opts.light ? 300 : 900;
  const flakeGeo = keep(new THREE.BufferGeometry());
  const fpos = new Float32Array(flakeCount * 3);
  for (let i = 0; i < flakeCount; i++) { fpos[i * 3] = (Math.random() - 0.5) * 40; fpos[i * 3 + 1] = Math.random() * 30 - 12; fpos[i * 3 + 2] = -hz - 1 - Math.random() * 25; }
  flakeGeo.setAttribute("position", new THREE.BufferAttribute(fpos, 3));
  const flakes = new THREE.Points(flakeGeo, keep(new THREE.PointsMaterial({ color: "#ffffff", size: 0.09, transparent: true, opacity: 0.9, depthWrite: false })));
  flakes.visible = false;
  group.add(flakes);

  // Lights
  const hemi = new THREE.HemisphereLight("#ffffff", "#444444", 1);
  const sun = new THREE.DirectionalLight("#ffffff", 2);
  sun.position.set(4, 9, -14);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(opts.light ? 1024 : 2048, opts.light ? 1024 : 2048);
  const sc = sun.shadow.camera;
  const reach = Math.max(9, hx + 3);
  sc.left = -reach; sc.right = reach; sc.top = reach; sc.bottom = -reach; sc.near = 1; sc.far = 40 + hx;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  const fill = new THREE.AmbientLight("#ffffff", 0.3);
  group.add(hemi, sun, sun.target, fill);

  let dark = 0;
  let curFloor = -1, curWall = -1;
  let floorTex: THREE.Texture | null = null, wallTex: THREE.Texture | null = null;

  return {
    group, floor, walls,
    lights: { hemi, sun, fill },
    darkness: () => dark,
    setStyle(wi, fi, view) {
      if (fi !== curFloor) {
        floorTex?.dispose();
        floorTex = floorTexture(fi);
        floorMat.map = floorTex;
        floorMat.roughness = FLOORS[fi].kind === "carpet" ? 1 : FLOORS[fi].kind === "planks" ? 0.55 : 0.4;
        floorMat.needsUpdate = true;
        curFloor = fi;
      }
      if (wi !== curWall) {
        wallTex?.dispose();
        const w = WALL_PAINTS[wi];
        wallTex = wallTexture(w.color, w.name === "Brick");
        wallMat.map = wallTex;
        wallMat.color.set("#ffffff");
        wallMat.needsUpdate = true;
        curWall = wi;
      }
      const p = PALETTES[view];
      const u = sky.mat.uniforms;
      (u.top.value as THREE.Color).set(p.top);
      (u.mid.value as THREE.Color).set(p.mid);
      (u.low.value as THREE.Color).set(p.low);
      (u.sun.value as THREE.Color).set(p.sun);
      (u.sunDir.value as THREE.Vector3).set(0.35, p.sunY, -1).normalize();
      u.sunAmt.value = p.sunAmt;
      u.stars.value = p.stars;
      hemi.color.set(p.hemiSky);
      hemi.groundColor.set(p.hemiGround);
      hemi.intensity = p.hemi;
      sun.color.set(p.sunCol);
      sun.intensity = p.sunI;
      // A low sun pours in sideways; a high one makes a crisp patch near the glass.
      sun.position.set(view === "sunset" ? 9 : 4, view === "sunset" ? 4 : 10, -14);
      fill.intensity = p.amb;
      city.towerMat.emissiveIntensity = p.windows;
      city.towerMat.color.set(view === "night" ? "#1f2433" : view === "snow" ? "#8a93a6" : "#5d667f");
      city.water.color.set(p.water);
      city.snowCaps.visible = p.snow;
      flakes.visible = p.snow;
      bulbMat.emissiveIntensity = 0.3 + p.dark * 1.6;
      dark = p.dark;
    },
    setOutside(real) {
      sky.mesh.visible = !real;
      city.group.visible = !real;
    },
    cutaway(cam) {
      const hide = (i: number, v: boolean) => { wallGroups[i].visible = v; };
      if (!cam) { for (let i = 0; i < 4; i++) hide(i, true); ceiling.visible = true; return; }
      ceiling.visible = false;
      // A wall is hidden when the camera is on its outside.
      hide(0, true); // the glass stays: it is the whole point of the room
      hide(1, cam.x < hx - 0.5);
      hide(2, cam.z < hz - 0.5);
      hide(3, cam.x > -hx + 0.5);
    },
    tick(t, dt) {
      sky.mat.uniforms.time.value = t;
      city.tick(t);
      if (flakes.visible) {
        const a = flakeGeo.getAttribute("position") as THREE.BufferAttribute;
        for (let i = 0; i < flakeCount; i++) {
          let y = a.getY(i) - dt * (0.8 + (i % 5) * 0.15);
          if (y < -12) y = 18;
          a.setY(i, y);
          a.setX(i, a.getX(i) + Math.sin(t + i) * dt * 0.2);
        }
        a.needsUpdate = true;
      }
    },
    dispose() {
      floorTex?.dispose(); wallTex?.dispose();
      for (const d of disposables) d.dispose();
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh || (o as THREE.Points).isPoints) {
          m.geometry?.dispose();
          const mm = m.material as THREE.Material | THREE.Material[];
          (Array.isArray(mm) ? mm : [mm]).forEach((x) => {
            const anyM = x as THREE.MeshStandardMaterial;
            anyM.map?.dispose(); anyM.emissiveMap?.dispose();
            x.dispose();
          });
        }
      });
    },
  };
}
