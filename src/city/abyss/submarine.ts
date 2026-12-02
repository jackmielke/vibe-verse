/**
 * The Vibe Nautilus: a two-seat submarine, teal and brass, with a glass nose.
 *
 * Arcade, not simulation. It goes where you point it at the speed you ask
 * for, it cannot sink below the floor or rise out of the sea, and it never
 * runs out of anything. What makes it feel like a boat under water rather
 * than a car is three things: it carries its speed (a long ease on throttle,
 * a longer one coming off it), it banks into turns, and it pitches its nose
 * toward where it is climbing or diving.
 *
 * Heading convention matches the rest of Vibe City: forward is
 * (sin yaw, cos yaw), and the chase camera sits behind at yaw + PI.
 */
import * as THREE from "three";
import { seaSurfaceAt } from "@/city/ocean";
import { pushOutOfSolids, seaFloorAt } from "@/city/abyss/layout";
import { softDot } from "@/city/softDot";

export interface SubInput {
  throttle: number; // -1..1
  steer: number; // -1..1, positive turns right
  rise: number; // -1..1
  turbo: boolean;
}

export interface Submarine {
  group: THREE.Group;
  /** The bubble trail, in world space: add it to the scene beside `group`. */
  bubbles: THREE.Points;
  materials: THREE.Material[];
  readonly pos: THREE.Vector3;
  yaw: number;
  speed: number;
  climb: number;
  lights: boolean;
  /** Where a pilot sits, in world space. */
  seat(out: THREE.Vector3): THREE.Vector3;
  /** Drive it (input null = parked: it holds station and bobs if surfaced). */
  update(dt: number, timeSec: number, input: SubInput | null): void;
  place(x: number, y: number, z: number, yaw: number): void;
  /** Metres below the sea surface (0 = surfaced). */
  depth(timeSec: number): number;
  dispose(): void;
}

const MAX_SPEED = 11;
const TURBO = 18;
const REVERSE = 4;
const CLIMB = 5;
const TURN = 0.95;
/** Hull radius: how far the centre stays off the floor. */
const HULL = 1.55;

export function createSubmarine(): Submarine {
  const group = new THREE.Group();
  const body = new THREE.Group(); // takes pitch and roll
  group.add(body);
  const trash: Array<{ dispose(): void }> = [];
  const geo = <T extends THREE.BufferGeometry>(g: T) => (trash.push(g), g);

  const hullMat = new THREE.MeshStandardMaterial({ color: "#1f8f8a", roughness: 0.45, metalness: 0.35 });
  const brassMat = new THREE.MeshStandardMaterial({ color: "#d9a441", roughness: 0.3, metalness: 0.85 });
  const darkMat = new THREE.MeshStandardMaterial({ color: "#163238", roughness: 0.6, metalness: 0.4 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: "#bff6ff", roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.38,
    emissive: "#2ac9d6", emissiveIntensity: 0.25, depthWrite: false,
  });
  const lampMat = new THREE.MeshBasicMaterial({ color: "#fff6c8" });
  const stripeMat = new THREE.MeshStandardMaterial({ color: "#ffd166", emissive: "#ffb703", emissiveIntensity: 0.6, roughness: 0.4 });
  trash.push(hullMat, brassMat, darkMat, glassMat, lampMat, stripeMat);

  // Hull: a stretched sphere, pointed a touch at the tail.
  const hullGeo = geo(new THREE.SphereGeometry(1.5, 28, 18));
  {
    const p = hullGeo.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i);
      // Long along z (forward), slimmer toward the tail.
      const taper = z < 0 ? 1 + z * 0.12 : 1;
      p.setXYZ(i, p.getX(i) * taper, p.getY(i) * taper * 0.92, z * 3.1);
    }
    hullGeo.computeVertexNormals();
  }
  const hull = new THREE.Mesh(hullGeo, hullMat);
  body.add(hull);
  // A brass band and a gold stripe so it reads at a distance in murk.
  const band = new THREE.Mesh(geo(new THREE.TorusGeometry(1.47, 0.09, 8, 36)), brassMat);
  band.position.z = 1.2;
  body.add(band);
  const band2 = band.clone();
  band2.position.z = -1.6;
  band2.scale.setScalar(0.9);
  body.add(band2);
  const stripe = new THREE.Mesh(geo(new THREE.BoxGeometry(0.12, 0.25, 6.4)), stripeMat);
  for (const s of [-1, 1]) {
    const m = stripe.clone();
    m.position.set(s * 1.36, 0.25, -0.1);
    body.add(m);
  }
  // The glass nose: a bubble you can see into.
  const nose = new THREE.Mesh(geo(new THREE.SphereGeometry(1.15, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.62)), glassMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 0.15, 3.55);
  nose.renderOrder = 2;
  body.add(nose);
  const noseRing = new THREE.Mesh(geo(new THREE.TorusGeometry(1.0, 0.1, 8, 30)), brassMat);
  noseRing.position.set(0, 0.15, 3.45);
  body.add(noseRing);
  // Two seats behind the glass.
  for (const s of [-0.42, 0.42]) {
    const seat = new THREE.Mesh(geo(new THREE.BoxGeometry(0.55, 0.7, 0.5)), darkMat);
    seat.position.set(s, -0.15, 3.0);
    body.add(seat);
  }
  // Conning tower with a hatch and a periscope.
  const tower = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.62, 0.8, 1.1, 20)), hullMat);
  tower.position.set(0, 1.55, 0.6);
  body.add(tower);
  const hatch = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.5, 0.5, 0.12, 20)), brassMat);
  hatch.position.set(0, 2.15, 0.6);
  body.add(hatch);
  const scope = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.07, 0.07, 1.4, 8)), brassMat);
  scope.position.set(0.25, 2.6, 0.35);
  body.add(scope);
  const scopeHead = new THREE.Mesh(geo(new THREE.BoxGeometry(0.16, 0.16, 0.4)), brassMat);
  scopeHead.position.set(0.25, 3.3, 0.5);
  body.add(scopeHead);
  // Portholes down each side.
  const portGeo = geo(new THREE.CircleGeometry(0.22, 16));
  const portMat = new THREE.MeshStandardMaterial({ color: "#ffe9a8", emissive: "#ffc94a", emissiveIntensity: 1.1 });
  trash.push(portMat);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const pm = new THREE.Mesh(portGeo, portMat);
      const z = 1.6 - i * 1.1;
      pm.position.set(s * 1.44 * (1 + Math.min(0, z) * 0.11), 0.05, z);
      pm.rotation.y = s * Math.PI / 2;
      body.add(pm);
      const rim = new THREE.Mesh(geo(new THREE.TorusGeometry(0.24, 0.05, 6, 16)), brassMat);
      rim.position.copy(pm.position);
      rim.rotation.y = s * Math.PI / 2;
      body.add(rim);
    }
  }
  // Fins: dive planes forward, a cruciform tail.
  const finGeo = geo(new THREE.BoxGeometry(1.6, 0.08, 0.7));
  for (const s of [-1, 1]) {
    const f = new THREE.Mesh(finGeo, darkMat);
    f.position.set(s * 1.75, -0.1, 1.9);
    body.add(f);
  }
  const tail = new THREE.Group();
  tail.position.z = -4.1;
  body.add(tail);
  const tailFin = geo(new THREE.BoxGeometry(0.08, 2.2, 0.9));
  const vFin = new THREE.Mesh(tailFin, stripeMat);
  tail.add(vFin);
  const hFin = new THREE.Mesh(tailFin, darkMat);
  hFin.rotation.z = Math.PI / 2;
  tail.add(hFin);
  // Propeller in a brass shroud.
  const shroud = new THREE.Mesh(geo(new THREE.TorusGeometry(0.62, 0.1, 8, 24)), brassMat);
  shroud.position.z = -0.6;
  tail.add(shroud);
  const prop = new THREE.Group();
  prop.position.z = -0.6;
  tail.add(prop);
  const bladeGeo = geo(new THREE.BoxGeometry(0.14, 0.55, 0.05));
  for (let i = 0; i < 4; i++) {
    const b = new THREE.Mesh(bladeGeo, brassMat);
    b.position.y = 0.28;
    const pivot = new THREE.Group();
    pivot.rotation.z = (i / 4) * Math.PI * 2;
    b.rotation.y = 0.5;
    pivot.add(b);
    prop.add(pivot);
  }
  // Headlamps and their beams: additive cones, no real lights (a new light
  // changes every material's light count and recompiles the city).
  const beamMat = new THREE.MeshBasicMaterial({
    color: "#fff2b8", transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide,
  });
  trash.push(beamMat);
  const beamGeo = geo(new THREE.ConeGeometry(3.2, 22, 20, 1, true));
  beamGeo.translate(0, -11, 0);
  beamGeo.rotateX(-Math.PI / 2);
  const beams: THREE.Mesh[] = [];
  for (const s of [-0.75, 0.75]) {
    const lamp = new THREE.Mesh(geo(new THREE.SphereGeometry(0.16, 10, 8)), lampMat);
    lamp.position.set(s, -0.55, 3.6);
    body.add(lamp);
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.copy(lamp.position);
    beam.renderOrder = 3;
    beam.frustumCulled = false;
    body.add(beam);
    beams.push(beam);
  }

  // Bubbles out of the propeller.
  const BUB = 90;
  const bubPos = new Float32Array(BUB * 3);
  const bubLife = new Float32Array(BUB);
  const bubGeo = geo(new THREE.BufferGeometry());
  bubGeo.setAttribute("position", new THREE.BufferAttribute(bubPos, 3));
  const dot = softDot();
  if (dot) trash.push(dot);
  const bubMat = new THREE.PointsMaterial({
    color: "#e6fdff", size: 0.32, transparent: true, opacity: 0.8, depthWrite: false,
    ...(dot ? { map: dot } : {}),
  });
  trash.push(bubMat);
  const bubbles = new THREE.Points(bubGeo, bubMat);
  bubbles.frustumCulled = false;
  let bubNext = 0;
  let bubAcc = 0;

  const pos = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  let bank = 0;
  let pitch = 0;
  let propSpin = 0;

  const seatE = new THREE.Euler();
  const sub: Submarine = {
    group,
    bubbles,
    materials: [hullMat, brassMat, darkMat, stripeMat, portMat],
    pos,
    yaw: 0,
    speed: 0,
    climb: 0,
    lights: true,
    seat(out) {
      seatE.set(pitch, sub.yaw, -bank, "YXZ");
      return out.set(0, -0.6, 2.7).applyEuler(seatE).add(group.position);
    },
    place(x, y, z, yaw) {
      pos.set(x, y, z);
      sub.yaw = yaw;
      sub.speed = 0;
      sub.climb = 0;
      group.position.copy(pos);
      group.rotation.y = yaw;
    },
    depth(t) {
      return Math.max(0, seaSurfaceAt(pos.x, pos.z, t) - pos.y);
    },
    update(dt, t, input) {
      const surface = seaSurfaceAt(pos.x, pos.z, t);
      const top = surface - 0.55;
      if (input) {
        const max = input.throttle < 0 ? REVERSE : input.turbo ? TURBO : MAX_SPEED;
        const want = input.throttle * max;
        // Carries its speed: slow to wind up, slower to wind down.
        const k = 1 - Math.pow(Math.abs(want) > Math.abs(sub.speed) ? 0.35 : 0.55, dt);
        sub.speed += (want - sub.speed) * k;
        sub.climb += (input.rise * CLIMB - sub.climb) * (1 - Math.pow(0.08, dt));
        // Turns better with way on, but always a little so you can spin on the spot.
        const authority = 0.45 + 0.55 * Math.min(1, Math.abs(sub.speed) / 6);
        sub.yaw -= input.steer * TURN * authority * dt * (sub.speed < -0.5 ? -1 : 1);
        bank += (input.steer * 0.32 * Math.min(1, Math.abs(sub.speed) / 5) - bank) * (1 - Math.pow(0.1, dt));
      } else {
        sub.speed *= Math.pow(0.4, dt);
        sub.climb *= Math.pow(0.2, dt);
        bank *= Math.pow(0.2, dt);
      }
      pos.x += Math.sin(sub.yaw) * sub.speed * dt;
      pos.z += Math.cos(sub.yaw) * sub.speed * dt;
      pos.y += sub.climb * dt;
      pushOutOfSolids(pos, pos.y - HULL * 0.5, HULL + 0.6);
      const floor = seaFloorAt(pos.x, pos.z, pos.y) + HULL;
      if (pos.y < floor) {
        pos.y = floor;
        if (sub.climb < 0) sub.climb = 0;
      }
      const surfaced = pos.y >= top - 0.05;
      if (pos.y > top) {
        pos.y = top;
        if (sub.climb > 0) sub.climb = 0;
      }
      // Riding the swell when surfaced.
      const bob = surfaced ? Math.sin(t * 1.3) * 0.12 : Math.sin(t * 0.7) * 0.05;
      group.position.set(pos.x, pos.y + bob, pos.z);
      group.rotation.y = sub.yaw;
      // Nose follows the climb, a little extra pitch while accelerating.
      const wantPitch = THREE.MathUtils.clamp(-sub.climb * 0.07, -0.32, 0.32);
      pitch += (wantPitch - pitch) * (1 - Math.pow(0.1, dt));
      body.rotation.set(pitch, 0, -bank, "YXZ");
      propSpin += (sub.speed * 1.6 + (input ? 2 : 0.5)) * dt;
      prop.rotation.z = propSpin;
      for (const b of beams) b.visible = sub.lights;
      beamMat.opacity = 0.13 + Math.sin(t * 9) * 0.01;

      // Bubbles: more of them the harder the screw turns, none when surfaced.
      bubAcc += dt * (surfaced ? 0 : 8 + Math.abs(sub.speed) * 4);
      while (bubAcc > 1) {
        bubAcc -= 1;
        const i = bubNext;
        bubNext = (bubNext + 1) % BUB;
        tmp.set((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6, -4.8).applyEuler(group.rotation).add(group.position);
        bubPos[i * 3] = tmp.x;
        bubPos[i * 3 + 1] = tmp.y;
        bubPos[i * 3 + 2] = tmp.z;
        bubLife[i] = 3;
      }
      for (let i = 0; i < BUB; i++) {
        if (bubLife[i] <= 0) {
          bubPos[i * 3 + 1] = -9999;
          continue;
        }
        bubLife[i] -= dt;
        bubPos[i * 3] += Math.sin(t * 3 + i) * 0.3 * dt;
        bubPos[i * 3 + 1] += (1.2 + (i % 5) * 0.25) * dt;
        if (bubPos[i * 3 + 1] > surface - 0.2) bubLife[i] = 0;
      }
      (bubGeo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    },
    dispose() {
      trash.forEach((d) => d.dispose());
    },
  };
  return sub;
}
