/**
 * Bodies built in code, for the two folk who live on the carrier and are not
 * anybody in the roster: Master Moss, a tiny green sage in a patched robe,
 * and Bloop (BL-00P), his dome-headed droid. Both are original designs.
 *
 * Each one answers the same small part of the Avatar interface the folk
 * runner uses: a group, an emoji pop, update by walking speed, dispose.
 */
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { calmSounds } from "@/lib/worldSound";

export interface FolkBody {
  group: THREE.Group;
  emote(e: string): void;
  /** `dist` is how far the player is, metres. */
  update(dt: number, speed: number, air: boolean, dist?: number): void;
  /** A sound when they speak (the droid beeps). */
  chirp?(): void;
  /** How loudly they are talking right now, 0..1 (voice characters). */
  talk?(level: number): void;
  dispose(): void;
}

export type BodyKind = "sage" | "droid" | "cloud";

function emojiSprite(e: string): THREE.Sprite {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.font = "96px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(e, 64, 70);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false }));
  s.renderOrder = 11;
  s.scale.setScalar(0.7);
  return s;
}

/** Shared bits: emoji pops that rise and fade, and disposal of everything made. */
function base(height: number) {
  const group = new THREE.Group();
  const owned: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(x: T) => {
    owned.push(x);
    return x;
  };
  const pops: Array<{ s: THREE.Sprite; t: number }> = [];
  return {
    group,
    keep,
    emote(e: string) {
      const s = emojiSprite(e);
      s.position.y = height + 0.6;
      group.add(s);
      pops.push({ s, t: 0 });
    },
    tickPops(dt: number) {
      for (let i = pops.length - 1; i >= 0; i--) {
        const p = pops[i];
        p.t += dt;
        p.s.position.y = height + 0.6 + p.t * 0.35;
        p.s.material.opacity = Math.max(0, 1 - Math.max(0, p.t - 1.6) / 0.8);
        if (p.t > 2.4) {
          group.remove(p.s);
          p.s.material.map?.dispose();
          p.s.material.dispose();
          pops.splice(i, 1);
        }
      }
    },
    dispose() {
      for (const p of pops) {
        p.s.material.map?.dispose();
        p.s.material.dispose();
      }
      owned.forEach((o) => o.dispose());
    },
  };
}

const std = (color: number, roughness = 0.8, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });

/**
 * Master Moss: knee high, moss-green skin, long swept-back ears with a droop,
 * wisps of white hair, a lumpy brown robe over a pale tunic, and a crooked
 * walking stick he leans on. He bobs and hobbles; he does not hurry.
 */
export function buildSage(): FolkBody {
  const H = 0.95;
  const b = base(H);
  const { group, keep } = b;
  const skin = keep(std(0x8fae5a, 0.75));
  const skinDark = keep(std(0x6f8f42, 0.8));
  const robe = keep(std(0x6b4a2e, 0.95));
  const tunic = keep(std(0xd9ccb0, 0.95));
  const hair = keep(std(0xf2efe6, 1));
  const eye = keep(std(0x2a2416, 0.3));
  const eyeShine = keep(new THREE.MeshBasicMaterial({ color: 0xfff6d8 }));
  const wood = keep(std(0x5a3d22, 0.9));

  const body = new THREE.Group();
  group.add(body);
  // Robe: a flared cone, and a pale tunic showing at the neck.
  const robeM = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.17, 0.3, 0.52, 10)), robe);
  robeM.position.y = 0.26;
  robeM.castShadow = true;
  body.add(robeM);
  const collar = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.13, 0.17, 0.1, 10)), tunic);
  collar.position.y = 0.55;
  body.add(collar);
  // A rope belt.
  const belt = new THREE.Mesh(keep(new THREE.TorusGeometry(0.235, 0.018, 6, 18)), keep(std(0xb59a68, 1)));
  belt.rotation.x = Math.PI / 2;
  belt.position.y = 0.27;
  belt.scale.set(1, 1.05, 1);
  body.add(belt);
  // Little green feet poking out.
  for (const s of [-1, 1]) {
    const f = new THREE.Mesh(keep(new THREE.SphereGeometry(0.06, 8, 6)), skinDark);
    f.scale.set(1, 0.5, 1.6);
    f.position.set(s * 0.09, 0.03, 0.12);
    body.add(f);
  }

  // Head: wide and a little flattened, wrinkled brow, big eyes.
  const head = new THREE.Group();
  head.position.y = 0.72;
  body.add(head);
  const skull = new THREE.Mesh(keep(new THREE.SphereGeometry(0.17, 16, 12)), skin);
  skull.scale.set(1.15, 0.95, 1.0);
  skull.castShadow = true;
  head.add(skull);
  const brow = new THREE.Mesh(keep(new THREE.TorusGeometry(0.11, 0.025, 6, 14, Math.PI)), skinDark);
  brow.position.set(0, 0.06, 0.14);
  brow.rotation.z = 0;
  head.add(brow);
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(keep(new THREE.SphereGeometry(0.042, 10, 8)), eye);
    e.position.set(s * 0.068, 0.02, 0.15);
    head.add(e);
    const sh = new THREE.Mesh(keep(new THREE.SphereGeometry(0.012, 6, 4)), eyeShine);
    sh.position.set(s * 0.068 + 0.012, 0.035, 0.188);
    head.add(sh);
    // Heavy lids, half closed: he has seen a lot.
    const lid = new THREE.Mesh(keep(new THREE.SphereGeometry(0.047, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2)), skin);
    lid.position.copy(e.position);
    lid.rotation.x = 0.35;
    head.add(lid);
    // Ears: long, swept back and out, drooping at the tips.
    const ear = new THREE.Mesh(keep(new THREE.ConeGeometry(0.07, 0.42, 4)), skin);
    ear.scale.set(1, 1, 0.35);
    ear.rotation.z = s * -(Math.PI / 2 - 0.25);
    ear.rotation.y = s * 0.35;
    ear.position.set(s * 0.33, 0.02, -0.04);
    ear.castShadow = true;
    head.add(ear);
    // Wisps of white hair behind the ears.
    const wisp = new THREE.Mesh(keep(new THREE.SphereGeometry(0.05, 6, 5)), hair);
    wisp.scale.set(1.4, 0.7, 1);
    wisp.position.set(s * 0.15, 0.05, -0.1);
    head.add(wisp);
  }
  const nose = new THREE.Mesh(keep(new THREE.SphereGeometry(0.03, 8, 6)), skinDark);
  nose.position.set(0, -0.03, 0.17);
  head.add(nose);
  const mouth = new THREE.Mesh(keep(new THREE.TorusGeometry(0.04, 0.008, 4, 10, Math.PI)), skinDark);
  mouth.position.set(0, -0.085, 0.145);
  mouth.rotation.z = Math.PI;
  head.add(mouth);
  const tuft = new THREE.Mesh(keep(new THREE.ConeGeometry(0.03, 0.08, 5)), hair);
  tuft.position.set(0.02, 0.17, 0);
  tuft.rotation.z = -0.4;
  head.add(tuft);

  // Arm and a crooked walking stick, held out in front on his right.
  const arm = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.04, 0.05, 0.28, 6)), robe);
  arm.position.set(-0.22, 0.45, 0.07);
  arm.rotation.z = -0.5;
  arm.rotation.x = -0.4;
  body.add(arm);
  const hand = new THREE.Mesh(keep(new THREE.SphereGeometry(0.04, 8, 6)), skin);
  hand.position.set(-0.28, 0.35, 0.16);
  body.add(hand);
  const stick = new THREE.Group();
  stick.position.set(-0.28, 0.0, 0.18);
  body.add(stick);
  const shaft = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.014, 0.02, 0.62, 5)), wood);
  shaft.position.y = 0.31;
  shaft.rotation.z = 0.05;
  stick.add(shaft);
  const crook = new THREE.Mesh(keep(new THREE.TorusGeometry(0.035, 0.014, 5, 8, Math.PI * 1.2)), wood);
  crook.position.set(-0.03, 0.63, 0);
  stick.add(crook);
  const arm2 = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.04, 0.05, 0.22, 6)), robe);
  arm2.position.set(0.2, 0.42, 0.02);
  arm2.rotation.z = 0.35;
  body.add(arm2);

  let t = Math.random() * 10;
  return {
    group,
    emote: b.emote,
    update(dt, speed) {
      t += dt;
      const walk = Math.min(1, speed / 0.6);
      // A slow hobble when walking, a breath and an ear twitch when still.
      body.position.y = Math.abs(Math.sin(t * 6)) * 0.03 * walk;
      body.rotation.z = Math.sin(t * 6) * 0.06 * walk;
      stick.rotation.x = Math.sin(t * 6) * 0.25 * walk;
      head.rotation.x = 0.08 + Math.sin(t * 0.9) * 0.04;
      head.rotation.y = Math.sin(t * 0.37) * 0.25 * (1 - walk);
      head.rotation.z = Math.sin(t * 0.53) * 0.05;
      b.tickPops(dt);
    },
    dispose: b.dispose,
  };
}

let ac: AudioContext | null = null;
function audio(): AudioContext | null {
  try {
    ac ??= new AudioContext();
    if (ac.state === "suspended") void ac.resume();
    return ac;
  } catch {
    return null;
  }
}

/** A run of little droid beeps and warbles. */
export function droidBeep(muted: boolean, vol = 1) {
  if (muted || vol <= 0.02) return;
  const a = audio();
  if (!a || a.state !== "running") return;
  let at = a.currentTime + 0.02;
  const n = 3 + Math.floor(Math.random() * 4);
  for (let i = 0; i < n; i++) {
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = Math.random() < 0.7 ? "sine" : "square";
    const f0 = 900 + Math.random() * 1800;
    const len = 0.05 + Math.random() * 0.12;
    o.frequency.setValueAtTime(f0, at);
    // Some notes swoop, like a question or a giggle.
    if (Math.random() < 0.5) o.frequency.exponentialRampToValueAtTime(f0 * (Math.random() < 0.5 ? 1.8 : 0.5), at + len);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime((o.type === "square" ? 0.025 : 0.06) * vol, at + 0.01);
    g.gain.linearRampToValueAtTime(0, at + len);
    o.connect(g).connect(a.destination);
    o.start(at);
    o.stop(at + len + 0.02);
    at += len + 0.02 + Math.random() * 0.05;
  }
}

/**
 * Bloop (BL-00P): a squat white barrel with orange bands, a silver dome head
 * with one big teal lens and a little red indicator, two whip antennae, and a
 * pair of tank treads instead of legs. Its head swivels while it rolls, and
 * it rocks forward and back when it beeps.
 */
export function buildDroid(muted: () => boolean): FolkBody {
  const H = 1.0;
  const b = base(H);
  const { group, keep } = b;
  const white = keep(std(0xeef0f2, 0.45, 0.1));
  const orange = keep(std(0xf08a24, 0.5, 0.1));
  const silver = keep(std(0xc4ccd6, 0.3, 0.8));
  const dark = keep(std(0x2b2f36, 0.7));
  const lensMat = keep(new THREE.MeshBasicMaterial({ color: 0x29e0d0 }));
  const red = keep(new THREE.MeshBasicMaterial({ color: 0xff3b3b }));
  const green = keep(new THREE.MeshBasicMaterial({ color: 0x7dff6a }));

  const body = new THREE.Group();
  group.add(body);
  // Treads, either side.
  for (const s of [-1, 1]) {
    const tr = new THREE.Mesh(keep(new THREE.CapsuleGeometry(0.1, 0.34, 4, 8)), dark);
    tr.rotation.x = Math.PI / 2;
    tr.position.set(s * 0.25, 0.1, 0);
    tr.castShadow = true;
    group.add(tr);
  }
  // Barrel body with two orange bands and a vent panel.
  const barrel = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.27, 0.25, 0.5, 18)), white);
  barrel.position.y = 0.45;
  barrel.castShadow = true;
  body.add(barrel);
  for (const y of [0.32, 0.6]) {
    const band = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.275, 0.275, 0.06, 18)), orange);
    band.position.y = y;
    body.add(band);
  }
  const panel = new THREE.Mesh(keep(new THREE.BoxGeometry(0.2, 0.14, 0.04)), dark);
  panel.position.set(0, 0.46, 0.25);
  body.add(panel);
  for (let i = 0; i < 3; i++) {
    const slot = new THREE.Mesh(keep(new THREE.BoxGeometry(0.16, 0.018, 0.02)), silver);
    slot.position.set(0, 0.42 + i * 0.04, 0.275);
    body.add(slot);
  }
  const status = new THREE.Mesh(keep(new THREE.SphereGeometry(0.022, 8, 6)), green);
  status.position.set(0.16, 0.5, 0.23);
  body.add(status);
  // Stubby arms with orange clamps.
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(keep(new THREE.BoxGeometry(0.06, 0.06, 0.2)), silver);
    arm.position.set(s * 0.3, 0.47, 0.06);
    body.add(arm);
    const clamp = new THREE.Mesh(keep(new THREE.BoxGeometry(0.08, 0.05, 0.05)), orange);
    clamp.position.set(s * 0.3, 0.47, 0.17);
    body.add(clamp);
  }
  // Dome head, which turns on its own.
  const head = new THREE.Group();
  head.position.y = 0.7;
  body.add(head);
  const dome = new THREE.Mesh(keep(new THREE.SphereGeometry(0.26, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2)), silver);
  dome.castShadow = true;
  head.add(dome);
  const rim = new THREE.Mesh(keep(new THREE.TorusGeometry(0.26, 0.022, 6, 24)), orange);
  rim.rotation.x = Math.PI / 2;
  head.add(rim);
  const lensRing = new THREE.Mesh(keep(new THREE.TorusGeometry(0.075, 0.018, 6, 18)), dark);
  lensRing.position.set(0, 0.11, 0.24);
  lensRing.rotation.x = -0.45;
  head.add(lensRing);
  const lens = new THREE.Mesh(keep(new THREE.CircleGeometry(0.07, 18)), lensMat);
  lens.position.set(0, 0.11, 0.252);
  lens.rotation.x = -0.45;
  head.add(lens);
  const light = new THREE.Mesh(keep(new THREE.SphereGeometry(0.028, 8, 6)), red);
  light.position.set(0.12, 0.15, 0.185);
  head.add(light);
  for (const [x, h] of [[-0.08, 0.28], [-0.13, 0.2]] as const) {
    const ant = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.006, 0.008, h, 4)), dark);
    ant.position.set(x, 0.22 + h / 2, -0.08);
    head.add(ant);
    const tip = new THREE.Mesh(keep(new THREE.SphereGeometry(0.015, 6, 4)), orange);
    tip.position.set(x, 0.22 + h, -0.08);
    head.add(tip);
  }

  let t = Math.random() * 10;
  let look = 0;
  let lookWant = 0;
  let lookT = 0;
  let rock = 0;
  let beepT = 4 + Math.random() * 6;
  return {
    group,
    emote: b.emote,
    chirp() {
      rock = 1;
      droidBeep(muted());
    },
    update(dt, speed, _air, dist = 0) {
      t += dt;
      const moving = Math.min(1, speed / 0.8);
      // The head looks about on its own schedule.
      lookT -= dt;
      if (lookT <= 0) {
        lookT = 1.5 + Math.random() * 3;
        lookWant = (Math.random() - 0.5) * 2.6;
      }
      look += (lookWant - look) * Math.min(1, dt * 4);
      head.rotation.y = look;
      // Rolling wobble, and a rock when it talks.
      rock = Math.max(0, rock - dt * 1.5);
      body.rotation.x = Math.sin(t * 9) * 0.03 * moving + Math.sin(t * 18) * 0.12 * rock;
      body.position.y = Math.abs(Math.sin(t * 14)) * 0.012 * moving;
      light.visible = Math.sin(t * 5) > -0.3;
      status.visible = Math.sin(t * 2.3 + 1) > 0;
      // Every so often, a beep to itself, fading out over 25 m.
      beepT -= dt;
      if (beepT <= 0) {
        beepT = 7 + Math.random() * 9;
        rock = 0.6;
        // Calm sounds (the default): it still rocks, it just keeps it to itself.
        if (!calmSounds()) droidBeep(muted(), 1 - dist / 25);
      }
      b.tickPops(dt);
    },
    dispose: b.dispose,
  };
}

/**
 * Nimbus: a living storm cloud the size of a person, floating a metre off the
 * plaza. Low-poly puffs (white on top, rain-grey underneath), big friendly
 * eyes, a mouth that opens with the loudness of the voice, and a lightning
 * bolt in the chest that flickers brighter as it talks. An original design.
 */
export function buildCloud(): FolkBody {
  const H = 2.1;
  const b = base(H);
  const { group, keep } = b;
  const top = keep(new THREE.MeshStandardMaterial({ color: 0xf4f8ff, roughness: 0.9, flatShading: true, emissive: 0x6f8fb8, emissiveIntensity: 0.12 }));
  const under = keep(new THREE.MeshStandardMaterial({ color: 0x8f9db8, roughness: 0.95, flatShading: true }));
  const eyeWhite = keep(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const pupil = keep(new THREE.MeshBasicMaterial({ color: 0x1b2238 }));
  const mouthMat = keep(new THREE.MeshBasicMaterial({ color: 0x2a2f4a }));
  const bolt = keep(new THREE.MeshBasicMaterial({ color: 0xffe14a }));
  const cheek = keep(new THREE.MeshBasicMaterial({ color: 0xff9ec4, transparent: true, opacity: 0.55 }));

  const body = new THREE.Group();
  body.position.y = 1.25;
  group.add(body);
  const puff = keep(new THREE.IcosahedronGeometry(1, 1));
  const puffs: Array<[number, number, number, number, THREE.Material]> = [
    [0, 0.12, 0, 0.62, top],
    [-0.5, 0, 0.04, 0.46, top],
    [0.5, 0.02, 0.02, 0.48, top],
    [-0.24, 0.42, -0.04, 0.42, top],
    [0.26, 0.4, -0.02, 0.44, top],
    [0, 0.2, -0.32, 0.5, top],
    [-0.82, -0.12, -0.04, 0.3, top],
    [0.84, -0.1, -0.06, 0.32, top],
    [-0.3, -0.3, 0.02, 0.4, under],
    [0.3, -0.3, 0, 0.42, under],
    [0, -0.36, -0.2, 0.44, under],
  ];
  for (const [x, y, z, r, m] of puffs) {
    const mesh = new THREE.Mesh(puff, m);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(r);
    mesh.rotation.set(x * 3, y * 5, z * 7);
    mesh.castShadow = true;
    body.add(mesh);
  }
  // Face, on the front (+z) of the big puff.
  const face = new THREE.Group();
  face.position.set(0, 0.16, 0.6);
  body.add(face);
  const eyeGeo = keep(new THREE.SphereGeometry(0.11, 14, 10));
  const pupilGeo = keep(new THREE.SphereGeometry(0.06, 10, 8));
  const pupils: THREE.Mesh[] = [];
  const eyes: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(eyeGeo, eyeWhite);
    e.position.set(s * 0.17, 0.08, 0);
    e.scale.set(1, 1.25, 0.6);
    face.add(e);
    eyes.push(e);
    const p = new THREE.Mesh(pupilGeo, pupil);
    p.position.set(s * 0.17, 0.08, 0.06);
    face.add(p);
    pupils.push(p);
    const c = new THREE.Mesh(keep(new THREE.CircleGeometry(0.06, 12)), cheek);
    c.position.set(s * 0.3, -0.06, 0.02);
    face.add(c);
  }
  const mouth = new THREE.Mesh(keep(new THREE.CircleGeometry(0.07, 16)), mouthMat);
  mouth.position.set(0, -0.11, 0.05);
  mouth.scale.set(1.3, 0.25, 1);
  face.add(mouth);
  // A lightning bolt in the chest, under the face.
  const shape = new THREE.Shape();
  shape.moveTo(0.04, 0.2);
  shape.lineTo(-0.1, -0.02);
  shape.lineTo(-0.01, -0.02);
  shape.lineTo(-0.06, -0.2);
  shape.lineTo(0.1, 0.04);
  shape.lineTo(0.01, 0.04);
  shape.closePath();
  const boltMesh = new THREE.Mesh(keep(new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: false })), bolt);
  boltMesh.position.set(0.02, -0.3, 0.42);
  boltMesh.rotation.x = -0.25;
  body.add(boltMesh);

  let t = Math.random() * 10;
  let level = 0;
  let blinkT = 2 + Math.random() * 3;
  let blink = 0;
  return {
    group,
    emote: b.emote,
    talk(l) {
      level = l;
    },
    update(dt, speed) {
      t += dt;
      // Float and drift; lean into the direction of travel.
      body.position.y = 1.25 + Math.sin(t * 1.6) * 0.08;
      body.rotation.z = Math.sin(t * 0.9) * 0.05;
      body.rotation.x = Math.min(0.2, speed * 0.12);
      // Blink now and then.
      blinkT -= dt;
      if (blinkT <= 0) {
        blinkT = 2.5 + Math.random() * 3.5;
        blink = 1;
      }
      blink = Math.max(0, blink - dt * 7);
      const lid = 1.25 * (1 - Math.sin(blink * Math.PI) * 0.9);
      for (const e of eyes) e.scale.y = lid;
      for (const p of pupils) p.scale.y = lid / 1.25;
      // Talking: the mouth opens, the bolt flickers, the cloud puffs up a little.
      const chatter = level > 0.05 ? 0.6 + 0.4 * Math.sin(t * 28) : 0;
      mouth.scale.set(1.3 - level * 0.3, 0.25 + level * 1.4 * chatter, 1);
      bolt.color.setHSL(0.14, 1, 0.55 + 0.25 * Math.max(level * chatter, Math.sin(t * 3) > 0.96 ? 1 : 0));
      body.scale.setScalar(1 + level * 0.05);
      b.tickPops(dt);
    },
    dispose: b.dispose,
  };
}

/**
 * A body that is a model file: the Science Center's Einstein and Feynman,
 * image-to-3D figures with a rig and an idle clip. The file loads once and
 * is cloned per body (SkeletonUtils, so the skin follows its own bones).
 * Until it arrives the holder is empty, which is fine: they stand still.
 *
 * `height` scales the model so its bounding box is that tall, whatever size
 * the generator exported it at, with its feet on the holder's floor.
 */
const modelCache = new Map<string, Promise<GLTF>>();
function loadModel(url: string): Promise<GLTF> {
  let p = modelCache.get(url);
  if (!p) {
    p = new GLTFLoader().loadAsync(url);
    p.catch(() => modelCache.delete(url));
    modelCache.set(url, p);
  }
  return p;
}

export function buildModelBody(url: string, height: number): FolkBody {
  // Emoji pops float clear of the name tag.
  const b = base(height + 0.55);
  const { group } = b;
  let root: THREE.Object3D | null = null;
  // The generated idle clip retargets badly onto these bodies (knees splay,
  // trousers balloon), so they keep their bind pose, which is the reference
  // photo's natural stance, and get a little life in code instead: breath in
  // the chest, a slow shift of weight, a drifting gaze, a nod when talking.
  const bones: { spine?: THREE.Bone; chest?: THREE.Bone; neck?: THREE.Bone; head?: THREE.Bone; hips?: THREE.Bone } = {};
  const rest = new Map<THREE.Bone, THREE.Euler>();
  let level = 0;
  let t = Math.random() * 10;
  let dead = false;
  loadModel(url)
    .then((gltf) => {
      if (dead) return;
      root = cloneSkinned(gltf.scene);
      root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root);
      const h = Math.max(0.01, box.max.y - box.min.y);
      const s = height / h;
      root.scale.setScalar(s);
      root.position.y = -box.min.y * s;
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.castShadow = true;
          m.receiveShadow = false;
          // A skinned mesh's bounds are its bind pose; never cull it on them.
          m.frustumCulled = false;
          m.userData.alwaysDraw = true;
        }
        const bone = o as THREE.Bone;
        if (!bone.isBone) return;
        const n = bone.name.toLowerCase();
        if (!bones.hips && /hips|pelvis/.test(n)) bones.hips = bone;
        else if (!bones.head && /head/.test(n) && !/top|end/.test(n)) bones.head = bone;
        else if (!bones.neck && /neck/.test(n)) bones.neck = bone;
        else if (/spine|chest/.test(n)) {
          if (!bones.spine) bones.spine = bone;
          else bones.chest = bone;
        }
      });
      for (const bone of Object.values(bones)) if (bone) rest.set(bone, bone.rotation.clone());
      group.add(root);
    })
    .catch(() => {
      /* no figure: the name tag and the chat still work */
    });
  const pose = (bone: THREE.Bone | undefined, x: number, y: number, z: number) => {
    const r = bone && rest.get(bone);
    if (!bone || !r) return;
    bone.rotation.set(r.x + x, r.y + y, r.z + z);
  };
  return {
    group,
    emote: b.emote,
    talk(l) {
      level = l;
    },
    update(dt, _speed, _air, dist = 0) {
      t += dt;
      b.tickPops(dt);
      if (!root || dist > 40) return;
      const breath = Math.sin(t * 1.5);
      const sway = Math.sin(t * 0.37);
      const talkNod = level > 0.05 ? Math.sin(t * 8.5) * 0.05 * level : 0;
      pose(bones.hips, 0, sway * 0.025, sway * 0.012);
      pose(bones.spine, breath * 0.012, -sway * 0.015, -sway * 0.01);
      pose(bones.chest, breath * 0.018, 0, 0);
      pose(bones.neck, 0, Math.sin(t * 0.23) * 0.08, 0);
      pose(bones.head, Math.sin(t * 0.31) * 0.04 + talkNod, Math.sin(t * 0.17 + 1) * 0.1, Math.sin(t * 0.29) * 0.025);
    },
    dispose() {
      dead = true;
      // Geometry and textures are shared with the cached file; leave them.
      if (root) group.remove(root);
      b.dispose();
    },
  };
}
