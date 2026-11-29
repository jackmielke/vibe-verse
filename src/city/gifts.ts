/**
 * A gift under the plaza's Christmas tree, one a day for everybody.
 *
 * A gold-wrapped present with a red bow sits at the front of the pile while
 * the Christmas holiday is on. Walk up and open it (E, or the button) and the
 * lid pops, a burst of sparkles goes up and it pays out a few ✦, or once in a
 * while a lot. It is gone until tomorrow (by the device's own date), so it is
 * a reason to come back each day of December rather than a tap to farm.
 */
import * as THREE from "three";

const KEY = "city.giftDay";

export interface Gift {
  group: THREE.Group;
  /** Within reach and not yet opened today. */
  near(p: THREE.Vector3): boolean;
  /** Open it. Returns the prize, or null if it was not there to open. */
  open(): { coins: number; line: string } | null;
  setOn(on: boolean): void;
  update(dt: number): void;
  dispose(): void;
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

const LINES = [
  "A pair of very fluffy socks. And some ✦.",
  "A snow globe of Vibe City. And some ✦.",
  "A tiny penguin plushie. And some ✦.",
  "A scarf in every colour. And some ✦.",
  "Hot cocoa vouchers. And some ✦.",
];

export function buildGift(o: { x: number; z: number; y?: number }): Gift {
  const group = new THREE.Group();
  group.name = "plaza-gift";
  const baseY = o.y ?? 0;
  group.position.set(o.x, baseY, o.z);
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);
  const wrap = keep(new THREE.MeshStandardMaterial({ color: 0xffc93c, roughness: 0.35, metalness: 0.45, emissive: 0x8a5a00, emissiveIntensity: 0.35 }));
  const ribbon = keep(new THREE.MeshStandardMaterial({ color: 0xd4202f, roughness: 0.5, emissive: 0x4a0008, emissiveIntensity: 0.3 }));
  wrap.userData.noSnow = true;
  ribbon.userData.noSnow = true;
  const S = 1.05;
  const box = new THREE.Mesh(keep(new THREE.BoxGeometry(S, S * 0.8, S)), wrap);
  box.position.y = S * 0.4;
  box.castShadow = true;
  group.add(box);
  const lid = new THREE.Group();
  lid.position.y = S * 0.8;
  group.add(lid);
  const lidMesh = new THREE.Mesh(keep(new THREE.BoxGeometry(S * 1.08, S * 0.18, S * 1.08)), wrap);
  lidMesh.position.y = S * 0.09;
  lid.add(lidMesh);
  for (const r of [0, Math.PI / 2]) {
    const band = new THREE.Mesh(keep(new THREE.BoxGeometry(S * 1.1, S * 1.02, S * 0.16)), ribbon);
    band.rotation.y = r;
    band.position.y = S * 0.48;
    group.add(band);
  }
  for (const s of [-1, 1]) {
    const loop = new THREE.Mesh(keep(new THREE.TorusGeometry(S * 0.2, S * 0.06, 6, 12)), ribbon);
    loop.position.set(s * S * 0.17, S * 0.36, 0);
    loop.rotation.set(0, 0, s * 0.6);
    lid.add(loop);
  }
  // A paper tag.
  const tag = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.34, 0.2)), keep(new THREE.MeshBasicMaterial({ color: 0xfff7e0, side: THREE.DoubleSide })));
  tag.position.set(S * 0.56, S * 0.62, S * 0.2);
  tag.rotation.y = Math.PI / 2;
  group.add(tag);
  // Sparkles: a few additive points that orbit it, and burst on opening.
  const N = 40;
  const pos = new Float32Array(N * 3);
  const sparkGeo = keep(new THREE.BufferGeometry());
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const sparkMat = keep(new THREE.PointsMaterial({ color: 0xfff0a0, size: 0.12, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.frustumCulled = false;
  group.add(sparks);
  const vel = new Float32Array(N * 3);

  let on = false;
  let opened = (() => {
    try {
      return localStorage.getItem(KEY) === today();
    } catch {
      return false;
    }
  })();
  let t = 0;
  let burst = -1;
  const show = () => {
    group.visible = on && (!opened || burst >= 0);
  };
  show();

  return {
    group,
    near: (p) => on && !opened && Math.hypot(p.x - group.position.x, p.z - group.position.z) < 2.6 && Math.abs(p.y - group.position.y) < 2,
    open() {
      if (!on || opened) return null;
      opened = true;
      try {
        localStorage.setItem(KEY, today());
      } catch {
        /* private mode: it comes back on reload, which is fine */
      }
      burst = 0;
      for (let i = 0; i < N; i++) {
        const a = Math.random() * Math.PI * 2;
        const u = Math.random();
        vel[i * 3] = Math.cos(a) * (1 + u * 2);
        vel[i * 3 + 1] = 3 + Math.random() * 4;
        vel[i * 3 + 2] = Math.sin(a) * (1 + u * 2);
        pos[i * 3] = 0;
        pos[i * 3 + 1] = S;
        pos[i * 3 + 2] = 0;
      }
      const big = Math.random() < 0.1;
      const coins = big ? 100 : 15 + Math.floor(Math.random() * 26);
      return { coins, line: big ? "The big one! A golden snowflake. And a pile of ✦." : LINES[Math.floor(Math.random() * LINES.length)] };
    },
    setOn(v) {
      if (v === on) return;
      on = v;
      try {
        opened = localStorage.getItem(KEY) === today();
      } catch {
        /* keep what we had */
      }
      show();
    },
    update(dt) {
      if (!group.visible) return;
      t += dt;
      if (burst >= 0) {
        burst += dt;
        lid.position.y = S * 0.8 + Math.min(1.6, burst * 5);
        lid.rotation.z = Math.min(1.2, burst * 3);
        for (let i = 0; i < N; i++) {
          vel[i * 3 + 1] -= 9 * dt;
          pos[i * 3] += vel[i * 3] * dt;
          pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
          pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        }
        sparkMat.opacity = Math.max(0, 1 - burst / 1.8);
        if (burst > 1.8) {
          burst = -1;
          lid.position.y = S * 0.8;
          lid.rotation.z = 0;
          sparkMat.opacity = 0.9;
          show();
        }
      } else {
        // An idle shimmer, and a little hop now and then so it is noticed.
        for (let i = 0; i < N; i++) {
          const a = t * 0.8 + i * 0.6;
          const r = 0.75 + Math.sin(i * 1.7) * 0.15;
          pos[i * 3] = Math.cos(a) * r;
          pos[i * 3 + 1] = 0.2 + ((i * 0.37 + t * 0.4) % 1.4);
          pos[i * 3 + 2] = Math.sin(a) * r;
        }
        const hop = Math.max(0, Math.sin(t * 2.2)) ** 8;
        group.position.y = baseY + hop * 0.12;
        lid.position.y = S * 0.8 + hop * 0.12;
      }
      sparkGeo.attributes.position.needsUpdate = true;
    },
    dispose() {
      trash.forEach((x) => x.dispose());
      group.removeFromParent();
    },
  };
}
