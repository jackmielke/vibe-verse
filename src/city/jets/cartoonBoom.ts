/**
 * Cartoon explosions for the jets: Saturday-morning, not news footage.
 *
 * A boom is a cluster of round toon-shaded puffs that balloon out in yellow
 * and orange and cool to clean white before they shrink away (nothing dark,
 * nothing that lingers), a burst of confetti that tumbles down, and a
 * pop-art word on a starburst ("KABOOM!") that springs up and fades.
 *
 * Styles:
 *  - kaboom: a jet going up over the sea or the carrier
 *  - splash: a jet into the water ("SPLOOSH!"), blue and white puffs
 *  - boing:  a jet into a building or the city. Deliberately harmless: a few
 *            white puffs, confetti and "BOING!", never fire or smoke.
 *  - pow:    a target drone shot down
 *  - zap:    a blaster bolt hitting something, two tiny puffs, no word
 *
 * Everything is pooled: two instanced meshes and a handful of sprites.
 */
import * as THREE from "three";

export type BoomStyle = "kaboom" | "splash" | "boing" | "pow" | "zap";

const PUFFS = 160;
const BITS = 360;
const WORDS = 4;

const WORD: Record<BoomStyle, string[]> = {
  kaboom: ["KABOOM!", "KA-BLAM!", "BOOM!", "KAPOW!"],
  splash: ["SPLOOSH!", "KER-SPLASH!", "SPLASH!"],
  boing: ["BOING!", "BONK!", "BOINK!", "POOF!"],
  pow: ["POW!", "ZAP!", "BLAM!", "WHAM!"],
  zap: [],
};

const WARM = [0xffe14a, 0xffb000, 0xff7a00, 0xff4a1f, 0xff2d55];
const COOL_WATER = [0xffffff, 0xd8f3ff, 0x9fdcff];
const CONFETTI = [0xff3b6b, 0xffd23a, 0x3ad1ff, 0x7dff6a, 0xb57aff, 0xff8a3a, 0xffffff];

function wordTexture(text: string, fill: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d")!;
  // A spiky starburst behind the word.
  g.translate(256, 128);
  g.beginPath();
  const spikes = 18;
  for (let i = 0; i <= spikes * 2; i++) {
    const a = (i / (spikes * 2)) * Math.PI * 2;
    const r = i % 2 ? 0.62 : 1;
    g.lineTo(Math.cos(a) * 240 * r, Math.sin(a) * 120 * r);
  }
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = 8;
  g.strokeStyle = "#1b1d26";
  g.stroke();
  // The word, chunky with a thick outline, tilted a little.
  g.rotate(-0.08);
  const size = text.length > 8 ? 78 : 96;
  g.font = `900 ${size}px Impact, 'Arial Black', system-ui, sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineJoin = "round";
  g.lineWidth = 16;
  g.strokeStyle = "#1b1d26";
  g.strokeText(text, 0, 6);
  g.fillStyle = "#ffffff";
  g.fillText(text, 0, 6);
  g.lineWidth = 4;
  g.strokeStyle = "#e0262b";
  g.strokeText(text, 0, 6);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

interface Puff {
  on: boolean;
  p: THREE.Vector3;
  v: THREE.Vector3;
  t: number;
  life: number;
  size: number;
  hot: THREE.Color;
  cool: THREE.Color;
}

interface Bit {
  on: boolean;
  p: THREE.Vector3;
  v: THREE.Vector3;
  r: THREE.Euler;
  spin: THREE.Vector3;
  t: number;
  life: number;
  size: number;
}

export function createCartoonBoom(parent: THREE.Group) {
  const group = new THREE.Group();
  group.name = "jets/cartoon-boom";
  parent.add(group);
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(t: T) => (trash.push(t), t);

  const puffGeo = keep(new THREE.IcosahedronGeometry(1, 1));
  const puffMat = keep(new THREE.MeshToonMaterial({ color: 0xffffff }));
  const puffMesh = new THREE.InstancedMesh(puffGeo, puffMat, PUFFS);
  puffMesh.frustumCulled = false;
  puffMesh.count = 0;
  puffMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 3), 3);
  group.add(puffMesh);

  const bitGeo = keep(new THREE.PlaneGeometry(1, 0.6));
  const bitMat = keep(new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
  const bitMesh = new THREE.InstancedMesh(bitGeo, bitMat, BITS);
  bitMesh.frustumCulled = false;
  bitMesh.count = 0;
  bitMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(BITS * 3), 3);
  group.add(bitMesh);

  const puffs: Puff[] = Array.from({ length: PUFFS }, () => ({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), t: 0, life: 1, size: 1, hot: new THREE.Color(), cool: new THREE.Color() }));
  const bits: Bit[] = Array.from({ length: BITS }, () => ({ on: false, p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), spin: new THREE.Vector3(), t: 0, life: 1, size: 1 }));
  let nextPuff = 0;
  let nextBit = 0;

  const texCache = new Map<string, THREE.CanvasTexture>();
  const words = Array.from({ length: WORDS }, () => {
    const m = keep(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: false }));
    const s = new THREE.Sprite(m);
    s.renderOrder = 20;
    s.visible = false;
    group.add(s);
    return { s, m, t: 0, size: 1 };
  });
  let nextWord = 0;

  const col = new THREE.Color();
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();

  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

  const addPuff = (x: number, y: number, z: number, size: number, speed: number, hot: number, cool: number, life: number, up = 0) => {
    const p = puffs[nextPuff];
    nextPuff = (nextPuff + 1) % PUFFS;
    p.on = true;
    p.p.set(x, y, z);
    p.v.set(rnd(-1, 1), rnd(-0.4, 1), rnd(-1, 1)).normalize().multiplyScalar(speed * rnd(0.5, 1));
    p.v.y += up;
    p.t = 0;
    p.life = life * rnd(0.8, 1.2);
    p.size = size * rnd(0.7, 1.3);
    p.hot.setHex(hot);
    p.cool.setHex(cool);
  };
  const addBit = (x: number, y: number, z: number, speed: number, size: number) => {
    const bi = nextBit;
    const b = bits[bi];
    nextBit = (nextBit + 1) % BITS;
    b.on = true;
    b.p.set(x, y, z);
    b.v.set(rnd(-1, 1), rnd(0.2, 1.4), rnd(-1, 1)).normalize().multiplyScalar(speed * rnd(0.4, 1));
    b.r.set(rnd(0, 6), rnd(0, 6), rnd(0, 6));
    b.spin.set(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9));
    b.t = 0;
    b.life = rnd(2.2, 3.4);
    b.size = size;
    bitMesh.setColorAt(bi, col.setHex(pick(CONFETTI)));
  };
  const addWord = (style: BoomStyle, x: number, y: number, z: number, size: number) => {
    const list = WORD[style];
    if (!list.length) return;
    const text = pick(list);
    const fill = style === "splash" ? "#7fd8ff" : style === "boing" ? "#b9ff7a" : style === "pow" ? "#ff8ad0" : "#ffd23a";
    const key = text + fill;
    let tex = texCache.get(key);
    if (!tex) {
      tex = keep(wordTexture(text, fill));
      texCache.set(key, tex);
    }
    const w = words[nextWord];
    nextWord = (nextWord + 1) % WORDS;
    w.m.map = tex;
    w.m.opacity = 1;
    w.m.needsUpdate = true;
    w.s.position.set(x, y + size * 0.6, z);
    w.s.visible = true;
    w.t = 0;
    w.size = size;
  };

  return {
    group,
    /** Set one off at (x, y, z). `scale` 1 is a jet. */
    boom(style: BoomStyle, x: number, y: number, z: number, scale = 1) {
      const s = scale;
      if (style === "kaboom") {
        for (let i = 0; i < 16; i++) addPuff(x, y, z, 2.6 * s, 11 * s, pick(WARM), 0xffffff, 1.5, 2);
        for (let i = 0; i < 6; i++) addPuff(x, y, z, 1.5 * s, 18 * s, 0xfff7c0, 0xfff1e0, 0.9, 4);
        for (let i = 0; i < 110; i++) addBit(x, y, z, 26 * s, 0.7 * s);
        addWord(style, x, y, z, 14 * s);
      } else if (style === "splash") {
        for (let i = 0; i < 16; i++) addPuff(x, Math.max(0.5, y), z, 2.2 * s, 9 * s, pick(COOL_WATER), 0xffffff, 1.4, 8);
        for (let i = 0; i < 50; i++) addBit(x, Math.max(0.5, y), z, 20 * s, 0.6 * s);
        addWord(style, x, Math.max(1, y), z, 13 * s);
      } else if (style === "boing") {
        for (let i = 0; i < 9; i++) addPuff(x, y, z, 1.6 * s, 6 * s, 0xffffff, 0xf4f4ff, 1.0, 1);
        for (let i = 0; i < 70; i++) addBit(x, y, z, 16 * s, 0.6 * s);
        addWord(style, x, y, z, 11 * s);
      } else if (style === "pow") {
        for (let i = 0; i < 10; i++) addPuff(x, y, z, 2.0 * s, 10 * s, i % 2 ? 0xff4a4a : 0xffd23a, 0xffffff, 1.1, 1);
        for (let i = 0; i < 60; i++) addBit(x, y, z, 22 * s, 0.6 * s);
        addWord(style, x, y, z, 11 * s);
      } else {
        for (let i = 0; i < 2; i++) addPuff(x, y, z, 0.7 * s, 3 * s, 0xffffff, 0xffffff, 0.35, 1);
      }
      if (bitMesh.instanceColor) bitMesh.instanceColor.needsUpdate = true;
    },
    update(dt: number) {
      // Puffs: balloon out fast, ease to a stop, cool from hot to white, shrink away.
      let n = 0;
      for (const p of puffs) {
        if (!p.on) continue;
        p.t += dt;
        const u = p.t / p.life;
        if (u >= 1) {
          p.on = false;
          continue;
        }
        p.v.multiplyScalar(Math.exp(-dt * 3.2));
        p.v.y += dt * 1.5;
        p.p.addScaledVector(p.v, dt);
        const grow = u < 0.18 ? u / 0.18 : 1;
        const shrink = u > 0.55 ? 1 - (u - 0.55) / 0.45 : 1;
        const r = p.size * (0.35 + 0.85 * Math.pow(grow, 0.5)) * Math.max(0, shrink);
        sc.setScalar(Math.max(0.001, r));
        m4.compose(p.p, q.identity(), sc);
        puffMesh.setMatrixAt(n, m4);
        col.copy(p.hot).lerp(p.cool, Math.max(0, Math.min(1, (u - 0.3) * 1.8)));
        puffMesh.setColorAt(n, col);
        n++;
      }
      puffMesh.count = n;
      puffMesh.instanceMatrix.needsUpdate = true;
      if (puffMesh.instanceColor) puffMesh.instanceColor.needsUpdate = true;

      // Confetti: tumbles, flutters down with lots of drag. Colour set at spawn,
      // so its slot keeps its index (count stays at the pool size while any is on).
      let any = false;
      for (let i = 0; i < BITS; i++) {
        const b = bits[i];
        if (!b.on) {
          m4.makeScale(0, 0, 0);
          bitMesh.setMatrixAt(i, m4);
          continue;
        }
        b.t += dt;
        if (b.t >= b.life) {
          b.on = false;
          m4.makeScale(0, 0, 0);
          bitMesh.setMatrixAt(i, m4);
          continue;
        }
        any = true;
        b.v.multiplyScalar(Math.exp(-dt * 2.4));
        b.v.y -= dt * 6;
        b.v.y = Math.max(b.v.y, -3.5);
        b.p.addScaledVector(b.v, dt);
        b.r.x += b.spin.x * dt;
        b.r.y += b.spin.y * dt;
        b.r.z += b.spin.z * dt;
        const k = b.t > b.life - 0.5 ? (b.life - b.t) / 0.5 : 1;
        sc.setScalar(b.size * k);
        m4.compose(b.p, q.setFromEuler(b.r), sc);
        bitMesh.setMatrixAt(i, m4);
      }
      bitMesh.count = any ? BITS : 0;
      bitMesh.instanceMatrix.needsUpdate = true;

      // Words: spring up with an overshoot, hold, fade.
      for (const w of words) {
        if (!w.s.visible) continue;
        w.t += dt;
        const u = w.t;
        const pop = u < 0.25 ? 1.25 * Math.sin((u / 0.25) * (Math.PI / 2)) : u < 0.4 ? 1.25 - (u - 0.25) / 0.15 * 0.25 : 1;
        w.s.scale.set(w.size * pop, w.size * 0.5 * pop, 1);
        w.s.position.y += dt * 1.2;
        w.m.opacity = u > 1.2 ? Math.max(0, 1 - (u - 1.2) / 0.5) : 1;
        if (u > 1.7) w.s.visible = false;
      }
    },
    /** How many puffs and confetti pieces are live, for checks. */
    live: () => ({ puffs: puffs.filter((p) => p.on).length, bits: bits.filter((b) => b.on).length, words: words.filter((w) => w.s.visible).length }),
    dispose() {
      parent.remove(group);
      puffMesh.dispose();
      bitMesh.dispose();
      trash.forEach((t) => t.dispose());
    },
  };
}
