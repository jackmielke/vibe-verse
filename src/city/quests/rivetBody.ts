/**
 * Everything at Atomic Acres that is drawn in code: Rivet the robot, the
 * saucer parked over the pad, the Replicator booth and the eight things it
 * can make. All primitives, no files to fetch, no real lights (every glow is
 * an emissive surface, see the Glitch Guard notes in CLAUDE.md).
 *
 * Rivet is an original 1950s atomic-age household robot: seafoam enamel
 * and cream, a glass bubble head with spinning gyro rings inside, chest
 * lights that run while he talks, accordion arms and pincer hands. He is our
 * own character, not any film's robot.
 */
import * as THREE from "three";
import { questMarker } from "./npc";

type Mats = THREE.Material[];

function std(color: string | number, opts: Partial<THREE.MeshStandardMaterialParameters> = {}, keep?: Mats) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.55, ...opts });
  keep?.push(m);
  return m;
}

function glow(color: string | number, intensity = 1.4, keep?: Mats) {
  const m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, roughness: 0.4 });
  keep?.push(m);
  return m;
}

function mesh(geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, shadow = true) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.castShadow = shadow;
  return o;
}

export function disposeTree(g: THREE.Object3D) {
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh || (o as THREE.Sprite).isSprite) {
      m.geometry?.dispose();
      const mt = m.material as THREE.Material | THREE.Material[];
      const all = Array.isArray(mt) ? mt : [mt];
      for (const x of all) {
        (x as THREE.MeshStandardMaterial)?.map?.dispose();
        x?.dispose();
      }
    }
  });
}

export interface Rivet {
  group: THREE.Group;
  marker: THREE.Object3D;
  /** `talking` runs the chest lights and the voice bar; `face` is the yaw to turn to. */
  animate(t: number, dt: number, talking: boolean, face: number | null): void;
  /** A little wave of the right arm (a greeting, a job done). */
  wave(): void;
  dispose(): void;
}

/** Rivet: about 2.1 m tall, standing on his own origin, facing +z. */
export function buildRivet(): Rivet {
  const g = new THREE.Group();
  g.name = "rivet";
  const body = new THREE.Group();
  g.add(body);
  const enamel = std("#7fd1b9", { roughness: 0.35, metalness: 0.25 });
  const cream = std("#f4ecd6", { roughness: 0.5 });
  const chrome = std("#e6ebf0", { roughness: 0.25, metalness: 0.45 });
  const dark = std("#2a3138", { roughness: 0.6, metalness: 0.4 });

  // Feet: chunky rounded boots.
  const legs: THREE.Group[] = [];
  for (const x of [-0.24, 0.24]) {
    const leg = new THREE.Group();
    leg.position.set(x, 0, 0);
    const foot = mesh(new THREE.SphereGeometry(0.2, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), cream, 0, 0.02, 0.06);
    foot.scale.set(1, 0.7, 1.45);
    leg.add(foot);
    leg.add(mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.05, 18), dark, 0, 0.02, 0.06));
    // Accordion shin.
    for (let i = 0; i < 4; i++) {
      const ring = mesh(new THREE.TorusGeometry(0.1, 0.035, 8, 16), chrome, 0, 0.2 + i * 0.085, 0);
      ring.rotation.x = Math.PI / 2;
      leg.add(ring);
    }
    // A thigh tube up into the hips.
    leg.add(mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.2, 12), dark, 0, 0.6, 0));
    body.add(leg);
    legs.push(leg);
  }

  // Hips and the barrel torso, wider at the bottom like a 1950s icebox.
  body.add(mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.18, 24), dark, 0, 0.6, 0));
  const torso = mesh(new THREE.CylinderGeometry(0.44, 0.52, 0.78, 28), enamel, 0, 1.06, 0);
  torso.scale.z = 0.82;
  body.add(torso);
  const belt = mesh(new THREE.TorusGeometry(0.5, 0.03, 8, 32), chrome, 0, 0.74, 0);
  belt.rotation.x = Math.PI / 2;
  belt.scale.y = 0.82;
  body.add(belt);
  const collarRing = mesh(new THREE.TorusGeometry(0.43, 0.035, 8, 32), chrome, 0, 1.45, 0);
  collarRing.rotation.x = Math.PI / 2;
  collarRing.scale.y = 0.82;
  body.add(collarRing);
  // Shoulders: a cream yoke.
  const yoke = mesh(new THREE.SphereGeometry(0.46, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), cream, 0, 1.44, 0);
  yoke.scale.set(1, 0.38, 0.82);
  body.add(yoke);

  // The chest panel: a cream plate, a grille and two rows of lights.
  const panel = mesh(new THREE.BoxGeometry(0.46, 0.4, 0.05), cream, 0, 1.1, 0.4);
  panel.rotation.x = -0.06;
  body.add(panel);
  const lightColors = ["#ff5a4e", "#ffd34e", "#5ef08a", "#4ec8ff", "#ff9b3d", "#d48cff"];
  const lights: THREE.MeshStandardMaterial[] = [];
  for (let i = 0; i < 6; i++) {
    const m = glow(lightColors[i], 0.4);
    lights.push(m);
    const b = mesh(new THREE.SphereGeometry(0.035, 10, 8), m, -0.15 + (i % 3) * 0.15, 1.2 - Math.floor(i / 3) * 0.1, 0.43, false);
    body.add(b);
  }
  for (let i = 0; i < 5; i++) body.add(mesh(new THREE.BoxGeometry(0.32, 0.015, 0.02), dark, 0, 0.98 - i * 0.03, 0.43, false));
  // Two dials either side of the panel.
  for (const x of [-0.34, 0.34]) {
    const d = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 16), chrome, x, 1.12, 0.33);
    d.rotation.x = Math.PI / 2;
    d.rotation.z = x * 0.6;
    body.add(d);
  }

  // Arms: accordion tubes ending in two-finger pincers.
  const arms: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.52, 1.38, 0);
    arm.add(mesh(new THREE.SphereGeometry(0.11, 14, 10), chrome, 0, 0, 0));
    for (let i = 0; i < 6; i++) {
      const ring = mesh(new THREE.TorusGeometry(0.075, 0.03, 8, 14), i % 2 ? chrome : cream, 0, -0.12 - i * 0.075, 0);
      ring.rotation.x = Math.PI / 2;
      arm.add(ring);
    }
    const wrist = mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.08, 12), dark, 0, -0.6, 0);
    arm.add(wrist);
    for (const f of [-1, 1]) {
      const finger = mesh(new THREE.BoxGeometry(0.035, 0.16, 0.05), chrome, f * 0.04, -0.7, 0);
      finger.rotation.z = f * 0.25;
      arm.add(finger);
    }
    arm.rotation.z = side * 0.12;
    body.add(arm);
    arms.push(arm);
  }

  // The head: a chrome neck ring, a cream base, and the bubble.
  const head = new THREE.Group();
  head.position.y = 1.55;
  body.add(head);
  head.add(mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.12, 22), chrome, 0, 0.02, 0));
  head.add(mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.06, 24), cream, 0, 0.1, 0));
  const bubbleMat = new THREE.MeshStandardMaterial({
    color: "#cfeffd", roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.28, depthWrite: false,
  });
  const bubble = mesh(new THREE.SphereGeometry(0.3, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.58), bubbleMat, 0, 0.12, 0, false);
  bubble.renderOrder = 2;
  head.add(bubble);
  // Inside the bubble: a brass "brain" column and two gyro rings that spin.
  const brass = std("#d8a840", { roughness: 0.3, metalness: 0.45 });
  head.add(mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.26, 10), brass, 0, 0.26, 0, false));
  const brain = glow("#8ff7ff", 1.2);
  head.add(mesh(new THREE.SphereGeometry(0.06, 12, 10), brain, 0, 0.39, 0, false));
  const gyroA = mesh(new THREE.TorusGeometry(0.16, 0.012, 6, 28), brass, 0, 0.27, 0, false);
  const gyroB = mesh(new THREE.TorusGeometry(0.12, 0.012, 6, 24), chrome, 0, 0.27, 0, false);
  head.add(gyroA, gyroB);
  // The voice bar: a row of slats at the front of the base that light when he talks.
  const voice = glow("#ffb347", 0.15);
  for (let i = 0; i < 5; i++) head.add(mesh(new THREE.BoxGeometry(0.03, 0.05, 0.02), voice, -0.1 + i * 0.05, 0.1, 0.3, false));
  // Two eye lamps peering out through the glass.
  const eye = glow("#fff3b0", 1.6);
  for (const x of [-0.08, 0.08]) head.add(mesh(new THREE.SphereGeometry(0.035, 10, 8), eye, x, 0.22, 0.2, false));
  // Antennae with blinking tips, and spinning ear discs.
  const tip = glow("#ff4d6d", 1.4);
  for (const side of [-1, 1]) {
    const ant = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.34, 6), chrome, side * 0.14, 0.52, -0.02, false);
    ant.rotation.z = -side * 0.35;
    head.add(ant);
    head.add(mesh(new THREE.SphereGeometry(0.03, 10, 8), tip, side * 0.2, 0.68, -0.02, false));
  }
  const ears: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(side * 0.33, 0.12, 0);
    const disc = mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.03, 16), chrome, 0, 0, 0);
    disc.rotation.z = Math.PI / 2;
    ear.add(disc);
    for (let i = 0; i < 3; i++) {
      const fin = mesh(new THREE.BoxGeometry(0.02, 0.15, 0.02), cream, side * 0.03, 0, 0);
      fin.rotation.x = (i / 3) * Math.PI;
      ear.add(fin);
    }
    head.add(ear);
    ears.push(ear);
  }

  const marker = questMarker();
  marker.position.y = 2.55;
  g.add(marker);

  let yaw = 0;
  let waveT = -1;
  let talkT = 0;

  return {
    group: g,
    marker,
    wave() {
      waveT = 0;
    },
    animate(t, dt, talking, face) {
      if (face != null) {
        let d = face - yaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        yaw += d * Math.min(1, dt * 3);
        g.rotation.y = yaw;
      }
      talkT = talking ? talkT + dt : 0;
      // A slow servo sway, and the gyros never stop.
      body.rotation.z = Math.sin(t * 0.9) * 0.02;
      body.position.y = Math.abs(Math.sin(t * 1.8)) * 0.01;
      head.rotation.y = Math.sin(t * 0.5) * 0.25;
      gyroA.rotation.set(t * 2.1, t * 1.3, 0);
      gyroB.rotation.set(0, t * 2.6, t * 1.7);
      for (const e of ears) e.rotation.x = t * 5;
      tip.emissiveIntensity = Math.sin(t * 4) > 0.2 ? 1.8 : 0.2;
      brain.emissiveIntensity = 0.9 + Math.sin(t * 3) * 0.4;
      // Chest lights: a slow idle shimmer, a running chase while he talks.
      for (let i = 0; i < lights.length; i++) {
        lights[i].emissiveIntensity = talking
          ? (Math.floor(talkT * 9) + i) % 3 === 0 ? 2.2 : 0.25
          : 0.35 + 0.3 * Math.max(0, Math.sin(t * 1.3 + i * 1.1));
      }
      voice.emissiveIntensity = talking ? 0.4 + Math.abs(Math.sin(talkT * 17)) * 2 : 0.12;
      // Arms hang, swing a touch, and the right one waves on request.
      arms[0].rotation.x = Math.sin(t * 0.9) * 0.05;
      if (waveT >= 0) {
        waveT += dt;
        const k = waveT < 1.8 ? Math.sin((waveT / 1.8) * Math.PI) : 0;
        arms[1].rotation.z = 0.12 + k * 2.3;
        arms[1].rotation.x = Math.sin(waveT * 12) * 0.3 * k;
        if (waveT >= 1.8) waveT = -1;
      } else {
        arms[1].rotation.z = 0.12;
        arms[1].rotation.x = -Math.sin(t * 0.9) * 0.05;
      }
      legs[0].rotation.x = 0;
      marker.position.y = 2.55 + Math.sin(t * 2.4) * 0.08;
      marker.rotation.y = t * 1.5;
    },
    dispose() {
      disposeTree(g);
    },
  };
}

export interface Saucer {
  group: THREE.Group;
  /** The tractor beam's cone, faded in and out by the quest. */
  setBeam(k: number): void;
  animate(t: number): void;
  dispose(): void;
}

/** A silver saucer, 11 m across, hovering with its rim lights chasing. */
export function buildSaucer(): Saucer {
  const g = new THREE.Group();
  g.name = "saucer";
  const hull = new THREE.Group();
  g.add(hull);
  const silver = std("#c9d1da", { roughness: 0.22, metalness: 0.45 });
  const under = std("#a7b0bb", { roughness: 0.45, metalness: 0.35 });
  const top = mesh(new THREE.SphereGeometry(5.5, 48, 12, 0, Math.PI * 2, 0, Math.PI / 2), silver, 0, 0, 0);
  top.scale.y = 0.2;
  const bottom = mesh(new THREE.SphereGeometry(5.5, 48, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), under, 0, 0, 0);
  bottom.scale.y = 0.16;
  hull.add(top, bottom);
  const rim = mesh(new THREE.TorusGeometry(5.5, 0.16, 10, 64), std("#eef2f6", { roughness: 0.1, metalness: 0.45 }), 0, 0, 0);
  rim.rotation.x = Math.PI / 2;
  hull.add(rim);
  // The cockpit dome, tinted.
  const domeMat = new THREE.MeshStandardMaterial({ color: "#7be3ff", emissive: "#1d6c86", emissiveIntensity: 0.6, roughness: 0.05, transparent: true, opacity: 0.55, depthWrite: false });
  const dome = mesh(new THREE.SphereGeometry(1.9, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), domeMat, 0, 0.9, 0, false);
  dome.scale.y = 0.75;
  hull.add(dome);
  hull.add(mesh(new THREE.CylinderGeometry(2.05, 2.15, 0.25, 32), silver, 0, 0.85, 0));
  // Rim lights: emissive studs that chase round.
  const rimMats = ["#ff4d6d", "#ffd34e", "#5ef08a", "#4ec8ff"].map((c) => glow(c, 0.3));
  const N = 24;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    hull.add(mesh(new THREE.SphereGeometry(0.18, 10, 8), rimMats[i % 4], Math.cos(a) * 5.0, -0.05, Math.sin(a) * 5.0, false));
  }
  // The belly lamp.
  const belly = glow("#9dfcff", 1.4);
  hull.add(mesh(new THREE.CylinderGeometry(1.2, 1.4, 0.2, 24), belly, 0, -0.85, 0, false));
  // Three landing struts, folded up.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    const strut = mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.4, 8), under, Math.cos(a) * 3.2, -1.0, Math.sin(a) * 3.2);
    strut.rotation.z = Math.cos(a) * 0.3;
    strut.rotation.x = -Math.sin(a) * 0.3;
    hull.add(strut);
    hull.add(mesh(new THREE.SphereGeometry(0.22, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), under, Math.cos(a) * 3.4, -1.7, Math.sin(a) * 3.4));
  }
  // The tractor beam: an additive open cone down to the pad.
  const beamMat = new THREE.MeshBasicMaterial({
    color: "#9dfcff", transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  });
  const beamH = 6.2;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 2.6, beamH, 32, 1, true), beamMat);
  beam.position.y = -0.95 - beamH / 2;
  beam.userData.alwaysDraw = true;
  g.add(beam);
  // Rings that drift up the beam while it is on.
  const ringMat = new THREE.MeshBasicMaterial({ color: "#d9feff", transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const rings: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const r = new THREE.Mesh(new THREE.RingGeometry(1, 1.12, 32), ringMat);
    r.rotation.x = -Math.PI / 2;
    rings.push(r);
    g.add(r);
  }
  let beamK = 0.25;

  return {
    group: g,
    setBeam(k) {
      beamK = k;
    },
    animate(t) {
      hull.rotation.y = t * 0.25;
      g.position.y = g.userData.baseY + Math.sin(t * 0.8) * 0.25;
      hull.rotation.z = Math.sin(t * 0.6) * 0.03;
      for (let i = 0; i < 4; i++) rimMats[i].emissiveIntensity = Math.floor(t * 6) % 4 === i ? 2.4 : 0.35;
      belly.emissiveIntensity = 1 + Math.sin(t * 2) * 0.4;
      beamMat.opacity = 0.05 + beamK * 0.2 + Math.sin(t * 7) * 0.015 * beamK;
      ringMat.opacity = beamK * 0.55;
      for (let i = 0; i < rings.length; i++) {
        const f = (t * 0.35 + i / rings.length) % 1;
        const r = rings[i];
        r.position.y = -0.95 - beamH + f * beamH;
        const s = 2.6 - f * 1.3;
        r.scale.setScalar(s);
      }
    },
    dispose() {
      disposeTree(g);
    },
  };
}

export interface ReplicatorItem {
  id: string;
  name: string;
  emoji: string;
  /** What Rivet says as it comes out. */
  line: string;
  build(): THREE.Group;
}

function itemGroup(...parts: THREE.Object3D[]) {
  const g = new THREE.Group();
  g.add(...parts);
  return g;
}

export const REPLICATOR_ITEMS: ReplicatorItem[] = [
  {
    id: "jellybeans", name: "A jar of jelly beans", emoji: "🫙",
    line: "Jelly beans. Four thousand and eleven of them. I counted. I always count.",
    build() {
      const jar = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.42, 18), new THREE.MeshStandardMaterial({ color: "#dff6ff", transparent: true, opacity: 0.35, roughness: 0.05 }), 0, 0.21, 0, false);
      const lid = mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.06, 18), std("#e04848"), 0, 0.45, 0);
      const g = itemGroup(jar, lid);
      const cols = ["#ff5a4e", "#ffd34e", "#5ef08a", "#4ec8ff", "#d48cff", "#ff9bd2"];
      for (let i = 0; i < 26; i++) {
        const b = mesh(new THREE.SphereGeometry(0.035, 6, 5), std(cols[i % cols.length], { roughness: 0.3 }), (Math.random() - 0.5) * 0.26, 0.05 + Math.random() * 0.3, (Math.random() - 0.5) * 0.26, false);
        b.scale.set(1, 0.7, 1.4);
        g.add(b);
      }
      return g;
    },
  },
  {
    id: "lavalamp", name: "A lava lamp", emoji: "🪔",
    line: "One lava lamp. It contains no lava. I checked that twice, because of the insurance.",
    build() {
      const base = mesh(new THREE.CylinderGeometry(0.1, 0.18, 0.2, 16), std("#c0c6cc", { metalness: 0.45, roughness: 0.25 }), 0, 0.1, 0);
      const glass = mesh(new THREE.CylinderGeometry(0.06, 0.13, 0.5, 16), new THREE.MeshStandardMaterial({ color: "#ff6aa8", emissive: "#ff2d7a", emissiveIntensity: 0.8, transparent: true, opacity: 0.7 }), 0, 0.45, 0, false);
      const cap = mesh(new THREE.CylinderGeometry(0.04, 0.07, 0.1, 16), std("#c0c6cc", { metalness: 0.45, roughness: 0.25 }), 0, 0.75, 0);
      const blob = mesh(new THREE.SphereGeometry(0.06, 10, 8), glow("#ffd34e", 1.6), 0, 0.4, 0, false);
      blob.name = "blob";
      return itemGroup(base, glass, cap, blob);
    },
  },
  {
    id: "zapper", name: "A toy ring zapper", emoji: "💫",
    line: "A ring zapper. It fires harmless rings of light. I have removed the harm. You are welcome.",
    build() {
      const red = std("#e04848", { roughness: 0.3 });
      const chrome = std("#e6ebf0", { metalness: 0.45, roughness: 0.25 });
      const barrel = mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.42, 14), red, 0, 0.32, 0.06);
      barrel.rotation.x = Math.PI / 2;
      const grip = mesh(new THREE.BoxGeometry(0.08, 0.24, 0.1), chrome, 0, 0.17, -0.1);
      grip.rotation.x = 0.25;
      const g = itemGroup(barrel, grip);
      for (let i = 0; i < 3; i++) {
        const fin = mesh(new THREE.TorusGeometry(0.1 - i * 0.015, 0.012, 6, 18), chrome, 0, 0.32, 0.12 + i * 0.07);
        g.add(fin);
      }
      g.add(mesh(new THREE.SphereGeometry(0.04, 10, 8), glow("#5ef08a", 2), 0, 0.32, 0.29, false));
      return g;
    },
  },
  {
    id: "chicken", name: "A rubber chicken", emoji: "🐔",
    line: "A rubber chicken. You asked for nothing specific, and this is the most nothing-specific object in my catalogue.",
    build() {
      const yel = std("#ffd34e", { roughness: 0.6 });
      const bodyM = mesh(new THREE.CapsuleGeometry(0.07, 0.34, 4, 10), yel, 0, 0.12, 0);
      bodyM.rotation.z = Math.PI / 2;
      const headM = mesh(new THREE.SphereGeometry(0.07, 10, 8), yel, 0.27, 0.2, 0);
      const comb = mesh(new THREE.BoxGeometry(0.06, 0.06, 0.02), std("#e04848"), 0.27, 0.28, 0);
      const beak = mesh(new THREE.ConeGeometry(0.03, 0.08, 8), std("#ff9b3d"), 0.35, 0.2, 0);
      beak.rotation.z = -Math.PI / 2;
      return itemGroup(bodyM, headM, comb, beak);
    },
  },
  {
    id: "minisaucer", name: "A pocket flying saucer", emoji: "🛸",
    line: "A saucer, one fiftieth scale. It will not fly. Neither, I note, can you.",
    build() {
      const s = mesh(new THREE.SphereGeometry(0.22, 24, 8), std("#c9d1da", { metalness: 0.4, roughness: 0.3 }), 0, 0.35, 0);
      s.scale.y = 0.25;
      const d = mesh(new THREE.SphereGeometry(0.08, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), glow("#7be3ff", 0.8), 0, 0.38, 0, false);
      return itemGroup(s, d);
    },
  },
  {
    id: "phone", name: "A rotary telephone", emoji: "☎️",
    line: "A telephone. It is not connected to anything. It is very relaxing.",
    build() {
      const red = std("#d63a3a", { roughness: 0.25 });
      const base = mesh(new THREE.BoxGeometry(0.3, 0.12, 0.26), red, 0, 0.06, 0);
      const dial = mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.02, 16), std("#f4ecd6"), 0, 0.13, 0.04);
      const hand = mesh(new THREE.CapsuleGeometry(0.035, 0.3, 4, 8), red, 0, 0.19, -0.06);
      hand.rotation.z = Math.PI / 2;
      return itemGroup(base, dial, hand);
    },
  },
  {
    id: "gnome", name: "A garden gnome in a space suit", emoji: "🧑‍🚀",
    line: "A garden gnome, pressurised for the vacuum of space. Gardens on the Moon are presently scarce.",
    build() {
      const suit = mesh(new THREE.CapsuleGeometry(0.1, 0.16, 4, 10), std("#f4f6f8"), 0, 0.18, 0);
      const face = mesh(new THREE.SphereGeometry(0.07, 10, 8), std("#f1c9a8"), 0, 0.38, 0);
      const beard = mesh(new THREE.ConeGeometry(0.06, 0.12, 10), std("#ffffff"), 0, 0.32, 0.04);
      beard.rotation.x = Math.PI;
      const helm = mesh(new THREE.SphereGeometry(0.11, 14, 10), new THREE.MeshStandardMaterial({ color: "#cfeffd", transparent: true, opacity: 0.35, depthWrite: false }), 0, 0.4, 0, false);
      const hat = mesh(new THREE.ConeGeometry(0.06, 0.12, 10), std("#e04848"), 0, 0.5, 0);
      return itemGroup(suit, face, beard, hat, helm);
    },
  },
  {
    id: "milkshake", name: "A motor oil milkshake", emoji: "🥤",
    line: "A milkshake. Strawberry for you. I have taken the liberty of having the motor oil one myself.",
    build() {
      const glass = mesh(new THREE.CylinderGeometry(0.11, 0.07, 0.34, 16), new THREE.MeshStandardMaterial({ color: "#ffb6cf", roughness: 0.2 }), 0, 0.17, 0);
      const cream = mesh(new THREE.SphereGeometry(0.11, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), std("#fff8ee"), 0, 0.34, 0);
      const cherry = mesh(new THREE.SphereGeometry(0.035, 10, 8), std("#d4142b", { roughness: 0.2 }), 0, 0.45, 0);
      const straw = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 6), std("#ff5a4e"), 0.05, 0.45, 0);
      straw.rotation.z = -0.3;
      return itemGroup(glass, cream, cherry, straw);
    },
  },
];

export interface Replicator {
  group: THREE.Group;
  /** Run the zap and leave this item spinning in the tube. */
  make(item: ReplicatorItem): void;
  animate(t: number, dt: number): void;
  dispose(): void;
}

/** A chrome booth with a glass tube, about 2.6 m tall, facing +z. */
export function buildReplicator(): Replicator {
  const g = new THREE.Group();
  g.name = "replicator";
  const chrome = std("#e6ebf0", { metalness: 0.45, roughness: 0.25 });
  const enamel = std("#7fd1b9", { roughness: 0.35, metalness: 0.25 });
  const cream = std("#f4ecd6");
  g.add(mesh(new THREE.CylinderGeometry(0.8, 0.9, 0.3, 28), enamel, 0, 0.15, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 28), chrome, 0, 0.33, 0));
  const padGlow = glow("#9dfcff", 0.4);
  g.add(mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.02, 24), padGlow, 0, 0.37, 0, false));
  const tubeMat = new THREE.MeshStandardMaterial({ color: "#dff6ff", emissive: "#3bd6ff", emissiveIntensity: 0.05, roughness: 0.05, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
  const tube = mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.7, 28, 1, true), tubeMat, 0, 1.2, 0, false);
  tube.renderOrder = 2;
  g.add(tube);
  for (const y of [0.4, 2.05]) {
    const r = mesh(new THREE.TorusGeometry(0.62, 0.05, 8, 32), chrome, 0, y, 0);
    r.rotation.x = Math.PI / 2;
    g.add(r);
  }
  // Cap and the spark coil on top.
  g.add(mesh(new THREE.CylinderGeometry(0.45, 0.8, 0.35, 28), enamel, 0, 2.25, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.4, 8), chrome, 0, 2.6, 0));
  const coil = glow("#ffd34e", 0.6);
  g.add(mesh(new THREE.SphereGeometry(0.12, 14, 10), coil, 0, 2.85, 0, false));
  // A sign on the front: REPLICATOR.
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 96;
  const x = c.getContext("2d")!;
  x.fillStyle = "#f4ecd6";
  x.fillRect(0, 0, 512, 96);
  x.fillStyle = "#c0392b";
  x.font = "italic 900 60px Georgia, serif";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillText("Replicator", 256, 50);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sign = mesh(new THREE.PlaneGeometry(1.1, 0.2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }), 0, 0.2, 0.88, false);
  sign.rotation.x = -0.3;
  g.add(sign);
  // A side console with a lever.
  const con = mesh(new THREE.BoxGeometry(0.4, 0.9, 0.35), cream, 0.95, 0.45, 0.2);
  g.add(con);
  for (let i = 0; i < 3; i++) g.add(mesh(new THREE.SphereGeometry(0.03, 8, 6), glow(["#ff5a4e", "#ffd34e", "#5ef08a"][i], 1.2), 0.85 + i * 0.1, 0.8, 0.38, false));

  // Sparkles for the zap: a ring of small additive sprites.
  const sparkMat = new THREE.SpriteMaterial({ color: "#c6fbff", transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const sparks: THREE.Sprite[] = [];
  for (let i = 0; i < 14; i++) {
    const s = new THREE.Sprite(sparkMat);
    s.scale.setScalar(0.14);
    sparks.push(s);
    g.add(s);
  }

  const holder = new THREE.Group();
  holder.position.y = 0.55;
  g.add(holder);
  let current: THREE.Group | null = null;
  let zap = -1;
  let pendingItem: ReplicatorItem | null = null;

  return {
    group: g,
    make(item) {
      zap = 0;
      pendingItem = item;
    },
    animate(t, dt) {
      coil.emissiveIntensity = 0.5 + Math.max(0, Math.sin(t * 2.2)) * 0.6;
      if (zap >= 0) {
        zap += dt;
        const k = zap < 1.6 ? zap / 1.6 : 1;
        tubeMat.emissiveIntensity = zap < 1.6 ? 0.2 + Math.abs(Math.sin(zap * 22)) * 1.4 : Math.max(0.05, 1.4 - (zap - 1.6) * 2);
        padGlow.emissiveIntensity = 0.4 + (zap < 1.9 ? 2.5 : 0);
        coil.emissiveIntensity = zap < 1.9 ? 2.5 + Math.sin(zap * 40) : coil.emissiveIntensity;
        sparkMat.opacity = zap < 1.9 ? 0.9 : Math.max(0, 0.9 - (zap - 1.9) * 2);
        for (let i = 0; i < sparks.length; i++) {
          const a = (i / sparks.length) * Math.PI * 2 + zap * 6;
          sparks[i].position.set(Math.cos(a) * 0.45, 0.5 + ((i * 0.37 + zap * 1.3) % 1.6), Math.sin(a) * 0.45);
        }
        // Halfway through the zap the old thing goes and the new one fades in.
        if (pendingItem && zap > 1.2) {
          if (current) {
            holder.remove(current);
            disposeTree(current);
          }
          current = pendingItem.build();
          holder.add(current);
          pendingItem = null;
        }
        if (current) current.scale.setScalar(Math.min(1, Math.max(0.01, (zap - 1.2) * 2.5)) * 1.5);
        if (zap > 2.5) zap = -1;
        void k;
      } else {
        tubeMat.emissiveIntensity = 0.05;
        padGlow.emissiveIntensity = 0.4;
        sparkMat.opacity = 0;
      }
      if (current) {
        holder.rotation.y = t * 0.8;
        holder.position.y = 0.55 + Math.sin(t * 1.6) * 0.06;
        const blob = current.getObjectByName("blob");
        if (blob) blob.position.y = 0.3 + (Math.sin(t * 0.9) * 0.5 + 0.5) * 0.25;
      }
    },
    dispose() {
      if (current) disposeTree(current);
      disposeTree(g);
    },
  };
}

/** A glowing power cell: a cream canister with a green core, bobbing. */
export function buildPowerCell(): THREE.Group {
  const g = new THREE.Group();
  const cell = new THREE.Group();
  cell.name = "cell";
  g.add(cell);
  cell.add(mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.12, 16), std("#e6ebf0", { metalness: 0.45, roughness: 0.25 }), 0, 0.06, 0));
  cell.add(mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.5, 16), glow("#5ef08a", 1.6), 0, 0.37, 0, false));
  cell.add(mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.12, 16), std("#e6ebf0", { metalness: 0.45, roughness: 0.25 }), 0, 0.68, 0));
  cell.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.1, 8), std("#d8a840", { metalness: 0.5, roughness: 0.3 }), 0, 0.79, 0));
  // A tall faint column so it can be spotted from down the street.
  const col = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.35, 14, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: "#5ef08a", transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
  );
  col.position.y = 7;
  col.userData.alwaysDraw = true;
  g.add(col);
  return g;
}
