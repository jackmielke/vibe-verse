/**
 * The Glass Jungle: a rainforest in a geodesic glass ball, floating on a rock
 * over the north-west sea beside Vibe Airport (Jack, Dec 22 2026: "a
 * see-through floating world jungle ... with some cool animals in here").
 *
 * Somebody asked the Wizard for "a jungle, but floating, and you can see in".
 * The Wizard said that was three wishes. They said please. One cloud lives in
 * the hole at the top (the Rain Well) and the falls come down from it.
 *
 * `layout.ts` is every number and every floor and wall; `build.ts` draws the
 * place; `animals.ts` the animals. This file is what happens: the Jungle Log
 * (find all eight kinds of animal), the glass you cannot fly through, and the
 * hooks City needs. Its floors are computed, not boxed, and reach City
 * through `hollow` (see collision.ts); the rock under it is a round solid.
 */
import * as THREE from "three";
import {
  CENTER,
  GLASS_Y,
  KEEL,
  PAY,
  R,
  RIM,
  SPAWNS,
  SPECIES,
  ZONE_NAMES,
  blockedLocal,
  ceilingLocal,
  glassDist,
  glassGuard,
  inReach,
  speciesSpots,
  parseSave,
  sightLocal,
  supportLocal,
  zoneAt,
  type JungleSpawn,
  type Save,
  type Species,
  type V3,
  type Zone,
} from "./layout";
import { buildLook } from "./build";
import { buildAnimals } from "./animals";
import { createJungleAudio } from "./audio";
import { frustum, type Solid } from "@/city/player/solids";
import type { HollowSolid } from "@/city/player/collision";

const KEY = "city.jungle";

export interface JungleUi {
  zone: Zone | null;
  name: string;
  blurb: string;
  seen: number;
  of: number;
  card: { emoji: string; title: string; text: string } | null;
}

export interface JungleDeps {
  lowDetail: boolean;
  /** Coins, once each per device. */
  pay: (n: number) => void;
}

export type Jungle = ReturnType<typeof buildJungle>;

const [CX, CY, CZ] = CENTER;
const now = () => (Date.now() / 1000) % 86400;

export function buildJungle(deps: JungleDeps) {
  const look = buildLook(deps.lowDetail);
  const animals = buildAnimals(deps.lowDetail);
  const audio = createJungleAudio();
  look.inner.add(animals.group);
  const root = look.group;
  root.position.set(CX, CY, CZ);
  root.updateMatrixWorld(true);

  let save: Save = parseSave(typeof localStorage === "undefined" ? null : localStorage.getItem(KEY));
  const store = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(save));
    } catch {
      /* private mode */
    }
  };
  let card: { emoji: string; title: string; text: string; until: number } | null = null;
  let zone: Zone | null = null;
  const prev: V3 = [0, -9999, 0];
  let hasPrev = false;

  const local = (p: { x: number; y: number; z: number }): V3 => [p.x - CX, p.y - CY, p.z - CZ];
  /** Far enough that nothing here can matter. */
  const far = (x: number, z: number) => Math.abs(x - CX) > 260 || Math.abs(z - CZ) > 200;

  const hollow: HollowSolid = {
    supportAt(x, z, refY) {
      if (far(x, z)) return null;
      const h = supportLocal(x - CX, z - CZ, refY - CY);
      return h === null ? null : h + CY;
    },
    isBlocked(x, z, y) {
      if (far(x, z)) return false;
      return blockedLocal(x - CX, z - CZ, y - CY);
    },
    ceilingAt(x, z, prevY, y) {
      if (far(x, z)) return null;
      const c = ceilingLocal(x - CX, z - CZ, prevY - CY, y - CY);
      return c === null ? null : c + CY;
    },
    sight(ax, ay, az, bx, by, bz) {
      if (far(ax, az) && far(bx, bz)) return 1;
      return sightLocal(ax - CX, ay - CY, az - CZ, bx - CX, by - CY, bz - CZ);
    },
    near(x, y, z) {
      const lx = x - CX, ly = y - CY, lz = z - CZ;
      return lx > -RIM - 6 && lx < 165 && Math.abs(lz) < RIM + 6 && ly > -50 && ly < R + 20;
    },
    lift(x, y, z) {
      if (far(x, z)) return null;
      const h = supportLocal(x - CX, z - CZ, y - CY + 0.6);
      return h !== null && h + CY > y ? h + CY : null;
    },
    keep: () => false,
  };

  /** The rock under the floor, so a jetpack cannot rise up through it. */
  const solids: Solid[] = [frustum(CX, CZ, CY - 1.6, CY - 1.6 - KEEL * 0.92, RIM - 3, 0, "glass-jungle-rock", "above")];

  const log = (id: Species) => {
    if (save.seen.includes(id)) return;
    save = { ...save, seen: [...save.seen, id] };
    const sp = SPECIES.find((s) => s.id === id)!;
    deps.pay(PAY.each);
    let title = sp.name;
    let text = sp.line;
    if (save.seen.length === SPECIES.length && !save.paidAll) {
      save = { ...save, paidAll: true };
      deps.pay(PAY.all);
      title = "Jungle Log complete";
      text = `All ${SPECIES.length} found, the last was ${sp.name}. ${PAY.all} bonus coins. Mango is not impressed. Mango is never impressed.`;
      audio.all();
    } else {
      audio.spotted(save.seen.length);
    }
    store();
    card = { emoji: sp.emoji, title, text: `${text} (+${PAY.each})`, until: performance.now() + 7000 };
  };

  return {
    group: root,
    solids,
    hollow,
    textures: look.textures,
    /** The balcony outside the door. */
    entrance: new THREE.Vector3(SPAWNS.door.pos[0] + CX, SPAWNS.door.pos[1] + CY + 0.05, CZ),
    /** The Sky Bridge's foot on Vibe Airport. */
    bridgeFoot: new THREE.Vector3(SPAWNS.bridge.pos[0] + CX, SPAWNS.bridge.pos[1] + CY + 0.05, CZ),

    update(_dt: number, p: THREE.Vector3, cam: THREE.Vector3, o: { muted: boolean }) {
      const camD = Math.hypot(cam.x - CX, cam.y - CY, cam.z - CZ);
      look.inner.visible = camD < 330;
      animals.group.visible = camD < 230;
      const t = now();
      if (look.inner.visible) look.tick(t);
      if (animals.group.visible) animals.update(t);
      const L = local(p);
      zone = far(p.x, p.z) ? null : zoneAt(L[0], L[1], L[2]);
      if (zone && zone !== "bridge" && zone !== "balcony") for (const id of inReach(L, t)) log(id);
      if (card && performance.now() > card.until) card = null;
      const fallsNear = Math.max(0, 1 - Math.hypot(L[0], L[2]) / 45) * (glassDist(L[0], L[1], L[2]) < R ? 1 : 0.15);
      audio.set({ falls: fallsNear, inside: zone === "jungle" || zone === "walk" || zone === "falls", muted: o.muted });
    },

    /**
     * Keep a body on its own side of the glass, however fast it moved. Call
     * after the frame's move; pass true when it was a teleport.
     */
    guard(p: THREE.Vector3, v: THREE.Vector3, teleported = false): boolean {
      const L = local(p);
      let hit = false;
      if (hasPrev && !teleported && Math.hypot(L[0] - prev[0], L[1] - prev[1], L[2] - prev[2]) < 40 && Math.hypot(L[0], L[2]) < R + 30) {
        const fix = glassGuard(prev, L);
        if (fix) {
          p.set(fix[0] + CX, fix[1] + CY, fix[2] + CZ);
          // Take away the speed it carried into the glass.
          const n = new THREE.Vector3(fix[0], fix[1] + 0.9 - GLASS_Y, fix[2]).normalize();
          const into = v.dot(n);
          const wasInside = glassDist(prev[0], prev[1] + 0.9, prev[2]) < R;
          if ((wasInside && into > 0) || (!wasInside && into < 0)) v.addScaledVector(n, -into);
          hit = true;
        }
      }
      const N = local(p);
      prev[0] = N[0];
      prev[1] = N[1];
      prev[2] = N[2];
      hasPrev = true;
      return hit;
    },

    ui(): JungleUi | null {
      if (!zone && !card) return null;
      const z = zone ?? "jungle";
      return {
        zone,
        name: ZONE_NAMES[z].name,
        blurb: ZONE_NAMES[z].blurb,
        seen: save.seen.length,
        of: SPECIES.length,
        card: card ? { emoji: card.emoji, title: card.title, text: card.text } : null,
      };
    },

    spawn(where: JungleSpawn = "door"): { pos: THREE.Vector3; yaw: number } {
      const s = SPAWNS[where] ?? SPAWNS.door;
      hasPrev = false;
      return {
        pos: new THREE.Vector3(s.pos[0] + CX, s.pos[1] + CY + 0.05, s.pos[2] + CZ),
        yaw: Math.atan2(-(s.look[0] - s.pos[0]), -(s.look[2] - s.pos[2])),
      };
    },

    dev: {
      local: (p: THREE.Vector3) => local(p),
      state: () => ({ zone, seen: [...save.seen], card }),
      reset: () => {
        save = { seen: [], paidAll: false };
        store();
      },
      reach: (p: THREE.Vector3) => inReach(local(p), now()),
      spots: () => speciesSpots(now()),
      blocked: (x: number, y: number, z: number) => blockedLocal(x, z, y),
      support: (x: number, y: number, z: number) => supportLocal(x, z, y),
    },

    dispose() {
      animals.dispose();
      look.dispose();
      audio.dispose();
    },
  };
}
