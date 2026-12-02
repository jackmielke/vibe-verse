/**
 * The Vibe Ferry: a little double-ended boat that loops the bay.
 *
 * City pier, then The Rock, then Penguin Point, then home, dwelling at each
 * stop. Where it is is a pure function of the wall clock, so every player
 * sees the same boat in the same place without anyone sending anything, and
 * a newcomer finds it mid-crossing exactly where everybody else sees it.
 *
 * It is double-ended like a real bay ferry (a wheelhouse in the middle and
 * no bow), so leaving a dock it simply sails the other way instead of
 * turning round in a space it does not have. The deck is three ordinary
 * collision boxes slid along with it, and `carry` moves whoever is standing
 * on it, turning them with the boat.
 */
import * as THREE from "three";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { canvas, merge, tex } from "../landmarks/common";

const HALF_L = 7.2;
const HALF_W = 3;
const DECK_Y = 1.55;
const SPEED = 8;
const DWELL = 12;

export interface FerryStop {
  name: string;
  /** The dock's outer end at deck height. */
  end: THREE.Vector3;
  /** Out to sea from the dock. */
  out: THREE.Vector3;
}

export interface FerryInfo {
  /** The stop you are standing at (within 18 m of its dock end), or null. */
  at: string | null;
  /** Seconds until the boat is next tied up there; 0 while it is. */
  eta: number;
  /** Where it goes after that stop. */
  next: string;
  /** True while you are standing on the deck. */
  aboard: boolean;
  /** The stop it is heading to (or tied up at). */
  heading: string;
}

export interface Ferry {
  group: THREE.Group;
  update(dt: number): void;
  /** Move `pos` with the boat if it is standing on the deck. True if it was. */
  carry(pos: THREE.Vector3): boolean;
  info(pos: THREE.Vector3): FerryInfo;
  setDay(day: boolean): void;
  /** For scripts: jump the clock so the boat is at `stop`, tied up. */
  seek(stop: number): void;
}

interface Leg {
  p0: THREE.Vector3;
  p1: THREE.Vector3;
  p2: THREE.Vector3;
  p3: THREE.Vector3;
  len: number;
  from: number;
  to: number;
}

export function buildFerry(o: {
  boxes: WorldBox[];
  stops: FerryStop[];
  keep: <T extends { dispose(): void }>(t: T) => T;
  /** Painted on both sides of the wheelhouse. */
  name?: string;
  /** Stripe, nameboard and roof colour. */
  stripe?: number;
  hull?: number;
}): Ferry {
  const { boxes, stops, keep } = o;
  const group = new THREE.Group();
  group.name = "vibe-ferry";
  const stripeHex = o.stripe ?? 0x1f6fb5;

  // ---- The boat -----------------------------------------------------------------
  const boat = new THREE.Group();
  group.add(boat);
  const hullMat = keep(new THREE.MeshStandardMaterial({ color: o.hull ?? 0xf4f1ea, roughness: 0.6 }));
  const stripeMat = keep(new THREE.MeshStandardMaterial({ color: stripeHex, roughness: 0.5 }));
  const deckMat = keep(new THREE.MeshStandardMaterial({ color: 0x9b7a55, roughness: 0.9 }));
  const darkMat = keep(new THREE.MeshStandardMaterial({ color: 0x23303d, roughness: 0.5, metalness: 0.3 }));
  const lampMat = keep(new THREE.MeshStandardMaterial({ color: 0xfff1c9, emissive: 0xffc77a, emissiveIntensity: 0 }));
  {
    // Hull: a box with rounded ends, both ends alike.
    const shape = new THREE.Shape();
    const r = HALF_W;
    shape.moveTo(-HALF_W, -(HALF_L - r));
    shape.lineTo(-HALF_W, HALF_L - r);
    shape.absarc(0, HALF_L - r, r, Math.PI, 0, true);
    shape.lineTo(HALF_W, -(HALF_L - r));
    shape.absarc(0, -(HALF_L - r), r, 0, Math.PI, true);
    const hull = new THREE.ExtrudeGeometry(shape, { depth: 2.2, bevelEnabled: false, curveSegments: 10 });
    hull.rotateX(Math.PI / 2);
    hull.translate(0, DECK_Y - 0.05, 0);
    const hm = new THREE.Mesh(keep(hull), hullMat);
    hm.castShadow = true;
    boat.add(hm);
    const stripe = new THREE.ExtrudeGeometry(shape, { depth: 0.35, bevelEnabled: false, curveSegments: 10 });
    stripe.rotateX(Math.PI / 2);
    stripe.scale(1.01, 1, 1.01);
    stripe.translate(0, DECK_Y - 0.55, 0);
    boat.add(new THREE.Mesh(keep(stripe), stripeMat));
    const deck = new THREE.ShapeGeometry(shape, 10);
    deck.rotateX(-Math.PI / 2);
    deck.translate(0, DECK_Y + 0.01, 0);
    boat.add(new THREE.Mesh(keep(deck), deckMat));
    // Rails along both sides, open at the ends for boarding.
    const rails: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) {
      rails.push(new THREE.BoxGeometry(0.08, 0.08, 2 * (HALF_L - r)).translate(s * (HALF_W - 0.1), DECK_Y + 1, 0));
      for (let z = -(HALF_L - r); z <= HALF_L - r + 0.01; z += 1.4) rails.push(new THREE.BoxGeometry(0.06, 1, 0.06).translate(s * (HALF_W - 0.1), DECK_Y + 0.5, z));
    }
    // Wheelhouse on posts in the middle, so you can walk under it.
    for (const [x, z] of [[-1.6, -1.8], [1.6, -1.8], [1.6, 1.8], [-1.6, 1.8]]) rails.push(new THREE.BoxGeometry(0.16, 2.6, 0.16).translate(x, DECK_Y + 1.3, z));
    const rm = new THREE.Mesh(keep(merge(rails)), darkMat);
    boat.add(rm);
    const cabin = new THREE.Mesh(keep(new THREE.BoxGeometry(3.6, 1.3, 4.2).translate(0, DECK_Y + 3.25, 0)), hullMat);
    cabin.castShadow = true;
    boat.add(cabin);
    // Windows band and the name on both sides.
    const { c, x } = canvas(512, 128);
    x.fillStyle = `#${stripeHex.toString(16).padStart(6, "0")}`;
    x.fillRect(0, 0, 512, 128);
    x.fillStyle = "#ffffff";
    x.font = "bold 64px system-ui, sans-serif";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText(o.name ?? "VIBE FERRY", 256, 66);
    const nameTex = keep(tex(c));
    const nameMat = keep(new THREE.MeshStandardMaterial({ map: nameTex, roughness: 0.6 }));
    for (const s of [-1, 1]) {
      const n = new THREE.Mesh(keep(new THREE.PlaneGeometry(4.2, 1.05)), nameMat);
      n.position.set(s * 1.81, DECK_Y + 3.25, 0);
      n.rotation.y = s * Math.PI / 2;
      boat.add(n);
    }
    const roof = new THREE.Mesh(keep(new THREE.BoxGeometry(4, 0.2, 4.6).translate(0, DECK_Y + 4, 0)), stripeMat);
    boat.add(roof);
    const funnel = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.4, 0.5, 1.2, 10).translate(0, DECK_Y + 4.7, 0)), darkMat);
    boat.add(funnel);
    for (const z of [-HALF_L + 0.4, HALF_L - 0.4]) {
      const l = new THREE.Mesh(keep(new THREE.SphereGeometry(0.18, 8, 6)), lampMat);
      l.position.set(0, DECK_Y + 1.1, z);
      boat.add(l);
    }
  }

  // ---- Route ---------------------------------------------------------------------
  const center = (s: FerryStop) => s.end.clone().addScaledVector(s.out, HALF_L + 0.2).setY(0);
  const legs: Leg[] = [];
  const bez = (l: Leg, t: number, out: THREE.Vector3) => {
    const u = 1 - t;
    return out
      .set(0, 0, 0)
      .addScaledVector(l.p0, u * u * u)
      .addScaledVector(l.p1, 3 * u * u * t)
      .addScaledVector(l.p2, 3 * u * t * t)
      .addScaledVector(l.p3, t * t * t);
  };
  for (let i = 0; i < stops.length; i++) {
    const a = stops[i];
    const b = stops[(i + 1) % stops.length];
    const p0 = center(a);
    const p3 = center(b);
    const reach = Math.min(60, p0.distanceTo(p3) * 0.35);
    const leg: Leg = { p0, p1: p0.clone().addScaledVector(a.out, reach), p2: p3.clone().addScaledVector(b.out, reach), p3, len: 0, from: i, to: (i + 1) % stops.length };
    const tmp = new THREE.Vector3();
    const prev = p0.clone();
    for (let k = 1; k <= 64; k++) {
      bez(leg, k / 64, tmp);
      leg.len += tmp.distanceTo(prev);
      prev.copy(tmp);
    }
    legs.push(leg);
  }
  const legTime = legs.map((l) => l.len / SPEED);
  const period = legTime.reduce((s, t) => s + t + DWELL, 0);
  /** Seconds into the loop at which the boat is tied up at stop i. */
  const arriveAt: number[] = [];
  {
    let t = 0;
    for (let i = 0; i < stops.length; i++) {
      arriveAt.push(t); // dwell at stop i begins
      t += DWELL + legTime[i];
    }
  }
  let offset = 0;
  const clock = () => ((Date.now() / 1000 + offset) % period + period) % period;

  // Position + yaw (mod pi) at loop time t.
  const here = new THREE.Vector3();
  const ahead = new THREE.Vector3();
  const pose = (t: number) => {
    let acc = 0;
    for (let i = 0; i < legs.length; i++) {
      if (t < acc + DWELL) {
        here.copy(legs[i].p0);
        return { stop: i, moving: false, yaw: Math.atan2(stops[i].out.x, stops[i].out.z) };
      }
      acc += DWELL;
      if (t < acc + legTime[i]) {
        // Ease in and out of each crossing.
        const raw = (t - acc) / legTime[i];
        const e = raw < 0.5 ? 2 * raw * raw : 1 - Math.pow(-2 * raw + 2, 2) / 2;
        const k = THREE.MathUtils.lerp(raw, e, 0.6);
        bez(legs[i], k, here);
        bez(legs[i], Math.min(1, k + 0.01), ahead);
        if (k > 0.99) bez(legs[i], k - 0.01, ahead).sub(here).negate().add(here);
        return { stop: -1, moving: true, yaw: Math.atan2(ahead.x - here.x, ahead.z - here.z), leg: i };
      }
      acc += legTime[i];
    }
    here.copy(legs[0].p0);
    return { stop: 0, moving: false, yaw: Math.atan2(stops[0].out.x, stops[0].out.z) };
  };

  const deckBoxes: WorldBox[] = [-1, 0, 1].map(() => ({ minX: 0, maxX: 0, minZ: 0, maxZ: 0, base: DECK_Y - 1, height: DECK_Y }));
  boxes.push(...deckBoxes);

  let x = 0;
  let z = 0;
  let yaw = 0;
  let px = 0;
  let pz = 0;
  let pyaw = 0;
  let first = true;
  let bob = 0;
  const place = () => {
    const t = clock();
    const p = pose(t);
    px = x;
    pz = z;
    pyaw = yaw;
    x = here.x;
    z = here.z;
    // Double-ended: keep the heading within a quarter turn of the last one.
    let y = p.yaw;
    if (!first) {
      while (y - yaw > Math.PI / 2) y -= Math.PI;
      while (y - yaw < -Math.PI / 2) y += Math.PI;
    }
    yaw = y;
    if (first) {
      px = x;
      pz = z;
      pyaw = yaw;
      first = false;
    }
    boat.position.set(x, Math.sin(bob) * 0.06, z);
    boat.rotation.set(Math.sin(bob * 0.7) * 0.012, yaw, Math.sin(bob * 0.9) * 0.02);
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    deckBoxes.forEach((b, i) => {
      const off = (i - 1) * 4.6;
      const cx = x + fx * off;
      const cz = z + fz * off;
      const h = 2.6;
      b.minX = cx - h;
      b.maxX = cx + h;
      b.minZ = cz - h;
      b.maxZ = cz + h;
    });
  };
  place();

  return {
    group,
    update(dt) {
      bob += dt * 1.6;
      place();
    },
    carry(pos) {
      // In last frame's boat frame?
      const dx = pos.x - px;
      const dz = pos.z - pz;
      const c = Math.cos(-pyaw);
      const s = Math.sin(-pyaw);
      const lx = dx * c + dz * s;
      const lz = -dx * s + dz * c;
      if (Math.abs(lx) > HALF_W + 0.2 || Math.abs(lz) > HALF_L + 0.2 || Math.abs(pos.y - DECK_Y) > 0.45) return false;
      const d = yaw - pyaw;
      const cd = Math.cos(d);
      const sd = Math.sin(d);
      pos.x = x + dx * cd + dz * sd;
      pos.z = z - dx * sd + dz * cd;
      return true;
    },
    info(pos) {
      const t = clock();
      let at: number | null = null;
      for (let i = 0; i < stops.length; i++) {
        if (Math.hypot(pos.x - stops[i].end.x, pos.z - stops[i].end.z) < 18) at = i;
      }
      const dx = pos.x - x;
      const dz = pos.z - z;
      const aboard = Math.hypot(dx, dz) < HALF_L + 0.5 && Math.abs(pos.y - DECK_Y) < 0.6;
      const p = pose(t);
      const target = p.stop >= 0 ? p.stop : (p as { leg: number }).leg + 1;
      const heading = stops[target % stops.length].name;
      if (at === null) return { at: null, eta: 0, next: "", aboard, heading };
      let eta = arriveAt[at] - t;
      if (p.stop === at) eta = 0;
      else while (eta < 0) eta += period;
      return { at: stops[at].name, eta, next: stops[(at + 1) % stops.length].name, aboard, heading };
    },
    setDay(d) {
      lampMat.emissiveIntensity = d ? 0 : 2.5;
    },
    seek(stop) {
      offset = 0;
      offset = arriveAt[stop] + 1 - clock();
      first = true;
      place();
    },
  };
}
