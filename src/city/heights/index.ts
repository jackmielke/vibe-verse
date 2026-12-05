/**
 * Vibe Heights: the apartment tower in Vibe City.
 *
 * A 40-storey bronze glass tower on the block between the Arcade and the
 * Eiffel Tower. Walk in through the glass doors into a double-height marble
 * lobby (concierge desk, lounge, two elevators), press E at an elevator and
 * pick a floor: your Studio on 12, your Loft on 30, your Penthouse on 40, or
 * the Sky Deck on the roof, which is open to everybody.
 *
 * The homes are not modelled inside the tower. Stepping out of the elevator
 * opens the Vibe Lofts screen (src/apartment/LoftScreen.tsx) over the paused
 * city, with the same character, so a home has the loft's quality (its own
 * shadows, lights and furniture) and costs the city nothing until you go in.
 * That screen, the elevator panel and the ride are `HeightsHud.tsx`.
 *
 * Like the other landmarks: no real lights apart from two warm bulbs in the
 * lobby (they compete for a slot in the city's light budget like any other),
 * static geometry merged per material, and the player is held in place
 * (`update` returns where their feet go) while a ride is on.
 */
import * as THREE from "three";
import type { WorldBox } from "@/components/city/cardboardIsland";
import { createAvatar, type Avatar } from "@/oni/world/avatars";
import { canvas, flatTop, merge, prismSides, rng, solid, tex } from "../landmarks/common";
import {
  C, CONCIERGE, CROWN, DECK_Y, DESK, DOORWAY, HEADHOUSE, LIFT, LIFTS, LOBBY, REACH, SHAFT, SPIRE_TOP, SPOTS, STOREY,
  floorAt, inLobby, onDeck,
} from "./layout";

export { HEIGHTS_RESERVE } from "./layout";

export type HeightsSpot = "lift" | "desk" | "deck";
export type HeightsStop = "lobby" | "deck";

export interface Heights {
  group: THREE.Group;
  boxes: WorldBox[];
  snowMaterials: THREE.Material[];
  /** At the front doors, outside, facing in: "take me to Vibe Heights". */
  entrance: THREE.Vector3;
  /** `?spawn=heights`: just inside the doors. */
  spawn: THREE.Vector3;
  spawnYaw: number;
  /** In the lobby or on the deck: the chase camera comes in close in the lobby. */
  contains(p: THREE.Vector3): boolean;
  onDeck(p: THREE.Vector3): boolean;
  /** What is in reach, if anything. */
  near(p: THREE.Vector3): { spot: HeightsSpot; label: string; emoji: string } | null;
  /**
   * Step into the nearest elevator and close the doors (the HUD then shows the
   * ride). Returns false if you are not at one.
   */
  /** `anywhere`: from anywhere in the lobby (the concierge walks you over), not just at the doors. */
  board(p: THREE.Vector3, anywhere?: boolean): boolean;
  /** The ride is over: put the player at this stop (the doors open there). */
  arrive(stop: HeightsStop): void;
  /** Riding or at home: hold the player where they are. */
  holding(): boolean;
  /** Where you boarded: the lobby or the deck. */
  boardedAt(): HeightsStop | null;
  /**
   * Advance everything. Returns where the player's feet must be this frame,
   * or null to leave them to physics.
   */
  update(dt: number, player: THREE.Vector3, night: boolean): THREE.Vector3 | null;
  /** The concierge wears whoever you pass (the HUD picks one at random once). */
  dispose(): void;
}

const v3 = (lx: number, y: number, lz: number) => new THREE.Vector3(C.x + lx, y, C.z + lz);

/* ------------------------------------------------------------------ */
/* Textures                                                            */
/* ------------------------------------------------------------------ */

/** Bronze curtain wall: 8 bays of 2 m by 16 storeys, so the lit windows do not visibly repeat. */
function curtainWall(): { map: THREE.CanvasTexture; lit: THREE.CanvasTexture } {
  const W = 512, H = 1024, bays = 8, floors = 16;
  const bw = W / bays, fh = H / floors;
  const r = rng(77);
  const { c, x } = canvas(W, H);
  const { c: c2, x: e } = canvas(W, H);
  e.fillStyle = "#000"; e.fillRect(0, 0, W, H);
  for (let f = 0; f < floors; f++) {
    for (let b = 0; b < bays; b++) {
      const x0 = b * bw, y0 = f * fh;
      // Glass: dark bronze with the sky's reflection running down it.
      const g = x.createLinearGradient(x0, y0, x0 + bw * 0.6, y0 + fh);
      const k = 0.85 + r() * 0.3;
      g.addColorStop(0, `rgb(${Math.round(168 * k)},${Math.round(184 * k)},${Math.round(198 * k)})`);
      g.addColorStop(0.55, `rgb(${Math.round(118 * k)},${Math.round(120 * k)},${Math.round(126 * k)})`);
      g.addColorStop(1, `rgb(${Math.round(96 * k)},${Math.round(86 * k)},${Math.round(78 * k)})`);
      x.fillStyle = g;
      x.fillRect(x0, y0, bw, fh);
      // Curtains and blinds behind some panes, so it reads as homes and not offices.
      if (r() < 0.35) {
        x.fillStyle = `rgba(${200 + r() * 40},${180 + r() * 30},${150 + r() * 30},0.18)`;
        x.fillRect(x0 + 3, y0 + fh * 0.22, bw - 6, fh * (0.3 + r() * 0.45));
      }
      // Lit at night: warm mostly, the odd cool TV glow.
      if (r() < 0.46) {
        const warm = r() < 0.82;
        const a = 0.55 + r() * 0.45;
        e.fillStyle = warm ? `rgba(255,${190 + r() * 40},${120 + r() * 50},${a})` : `rgba(140,${190 + r() * 40},255,${a})`;
        e.fillRect(x0 + 3, y0 + fh * 0.18, bw - 6, fh * 0.7);
        // A lamp is brighter at the bottom of the pane than the top.
        const lg = e.createLinearGradient(0, y0, 0, y0 + fh);
        lg.addColorStop(0, "rgba(0,0,0,0.35)"); lg.addColorStop(1, "rgba(0,0,0,0)");
        e.fillStyle = lg; e.fillRect(x0 + 3, y0 + fh * 0.18, bw - 6, fh * 0.7);
      }
    }
    // The spandrel: the slab edge between storeys, dark bronze with a champagne line.
    x.fillStyle = "#5a4a3c"; x.fillRect(0, f * fh + fh - fh * 0.16, W, fh * 0.16);
    x.fillStyle = "#b89a6a"; x.fillRect(0, f * fh + fh - fh * 0.16, W, 2);
    // Balcony rails on every fourth floor.
    if (f % 4 === 1) { x.fillStyle = "rgba(220,214,200,0.55)"; x.fillRect(0, f * fh + fh * 0.62, W, 2); x.fillRect(0, f * fh + fh * 0.83, W, 1); }
  }
  // Mullions: champagne, a thicker one every two bays.
  for (let b = 0; b <= bays; b++) {
    x.fillStyle = "#c8ad7f";
    const w = b % 2 === 0 ? 5 : 3;
    x.fillRect(b * bw - w / 2, 0, w, H);
    e.fillStyle = "#000"; e.fillRect(b * bw - w / 2, 0, w, H);
  }
  const map = tex(c);
  const lit = tex(c2);
  return { map, lit };
}

/** Limestone for the podium: big honed blocks. */
function limestone(): THREE.CanvasTexture {
  const { c, x } = canvas(512, 512);
  const r = rng(9);
  x.fillStyle = "#d9cfbd"; x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 6000; i++) { x.fillStyle = `rgba(${r() < 0.5 ? "90,80,60" : "255,250,240"},${r() * 0.06})`; x.fillRect(r() * 512, r() * 512, 2, 2); }
  x.strokeStyle = "rgba(90,78,60,0.35)"; x.lineWidth = 2;
  for (let row = 0; row < 4; row++) {
    x.beginPath(); x.moveTo(0, row * 128); x.lineTo(512, row * 128); x.stroke();
    for (let col = 0; col < 2; col++) { const xx = col * 256 + (row % 2) * 128; x.beginPath(); x.moveTo(xx, row * 128); x.lineTo(xx, row * 128 + 128); x.stroke(); }
  }
  return tex(c);
}

/** Polished Calacatta marble, 1.5 m tiles. */
function marble(): THREE.CanvasTexture {
  const S = 1024;
  const { c, x } = canvas(S, S);
  const r = rng(31);
  x.fillStyle = "#f2efe9"; x.fillRect(0, 0, S, S);
  // Clouds of grey.
  for (let i = 0; i < 40; i++) {
    const g = x.createRadialGradient(r() * S, r() * S, 0, r() * S, r() * S, 80 + r() * 200);
    g.addColorStop(0, "rgba(180,176,170,0.12)"); g.addColorStop(1, "rgba(180,176,170,0)");
    x.fillStyle = g; x.fillRect(0, 0, S, S);
  }
  // Veins: grey with the odd gold one.
  for (let i = 0; i < 26; i++) {
    const gold = r() < 0.25;
    x.strokeStyle = gold ? `rgba(184,148,84,${0.35 + r() * 0.3})` : `rgba(110,106,104,${0.18 + r() * 0.35})`;
    x.lineWidth = 0.6 + r() * (gold ? 2.2 : 2.8);
    x.beginPath();
    let px = r() * S, py = r() * S;
    x.moveTo(px, py);
    for (let k = 0; k < 6; k++) {
      const nx = px + (r() - 0.3) * 260, ny = py + (r() - 0.5) * 260;
      x.quadraticCurveTo(px + (r() - 0.5) * 140, py + (r() - 0.5) * 140, nx, ny);
      px = nx; py = ny;
    }
    x.stroke();
  }
  // Tile joints.
  x.strokeStyle = "rgba(120,110,95,0.35)"; x.lineWidth = 2;
  for (let i = 0; i <= 4; i++) { x.beginPath(); x.moveTo(i * S / 4, 0); x.lineTo(i * S / 4, S); x.stroke(); x.beginPath(); x.moveTo(0, i * S / 4); x.lineTo(S, i * S / 4); x.stroke(); }
  return tex(c);
}

/** The brass and black marble star at the centre of the lobby floor. */
function medallion(): THREE.CanvasTexture {
  const S = 512;
  const { c, x } = canvas(S, S);
  x.clearRect(0, 0, S, S);
  const cx = S / 2;
  x.fillStyle = "#1b1a1d"; x.beginPath(); x.arc(cx, cx, 250, 0, Math.PI * 2); x.fill();
  x.strokeStyle = "#c9a45c"; x.lineWidth = 8; x.beginPath(); x.arc(cx, cx, 238, 0, Math.PI * 2); x.stroke();
  x.lineWidth = 3; x.beginPath(); x.arc(cx, cx, 222, 0, Math.PI * 2); x.stroke();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, long = i % 2 === 0;
    x.fillStyle = long ? "#d8b46a" : "#a88850";
    x.beginPath();
    x.moveTo(cx + Math.cos(a) * (long ? 205 : 150), cx + Math.sin(a) * (long ? 205 : 150));
    x.lineTo(cx + Math.cos(a + 0.18) * 40, cx + Math.sin(a + 0.18) * 40);
    x.lineTo(cx + Math.cos(a - 0.18) * 40, cx + Math.sin(a - 0.18) * 40);
    x.fill();
  }
  x.fillStyle = "#f3eee4"; x.beginPath(); x.arc(cx, cx, 34, 0, Math.PI * 2); x.fill();
  x.fillStyle = "#c9a45c"; x.font = "bold 40px Georgia, serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("V", cx, cx + 2);
  const t = tex(c, false);
  return t;
}

/** Walnut slats for the elevator wall. */
function walnut(): THREE.CanvasTexture {
  const { c, x } = canvas(256, 512);
  const r = rng(5);
  for (let i = 0; i < 8; i++) {
    const k = 0.85 + r() * 0.3;
    x.fillStyle = `rgb(${Math.round(96 * k)},${Math.round(62 * k)},${Math.round(40 * k)})`;
    x.fillRect(i * 32, 0, 30, 512);
    x.strokeStyle = "rgba(40,22,12,0.25)"; x.lineWidth = 1;
    for (let g = 0; g < 9; g++) { x.beginPath(); const gx = i * 32 + 3 + r() * 24; x.moveTo(gx, 0); x.bezierCurveTo(gx + r() * 6 - 3, 170, gx + r() * 6 - 3, 340, gx + r() * 4 - 2, 512); x.stroke(); }
    x.fillStyle = "#1c120c"; x.fillRect(i * 32 + 30, 0, 2, 512);
  }
  return tex(c);
}

function textPlate(lines: Array<{ t: string; size: number; color: string; font?: string; y: number }>, w: number, h: number, bg: string | null, spacing = 0): THREE.CanvasTexture {
  const { c, x } = canvas(w, h);
  if (bg) { x.fillStyle = bg; x.fillRect(0, 0, w, h); } else x.clearRect(0, 0, w, h);
  x.textAlign = "center"; x.textBaseline = "middle";
  for (const l of lines) {
    x.fillStyle = l.color;
    x.font = l.font ?? `600 ${l.size}px Georgia, "Times New Roman", serif`;
    if (spacing) (x as unknown as { letterSpacing: string }).letterSpacing = `${spacing}px`;
    x.fillText(l.t, w / 2, l.y);
  }
  return tex(c, false);
}

/** The floor directory between the elevators. */
function directory(): THREE.CanvasTexture {
  const { c, x } = canvas(512, 768);
  x.fillStyle = "#15130f"; x.fillRect(0, 0, 512, 768);
  x.strokeStyle = "#c9a45c"; x.lineWidth = 6; x.strokeRect(14, 14, 484, 740);
  x.fillStyle = "#e9d5a6"; x.textAlign = "center"; x.font = "600 46px Georgia, serif"; x.fillText("VIBE HEIGHTS", 256, 84);
  x.font = "italic 24px Georgia, serif"; x.fillStyle = "#b9a37a"; x.fillText("Residences", 256, 122);
  const rows: Array<[string, string]> = [["R", "Sky Deck · open to all"], ["40", "Penthouses"], ["30", "Lofts"], ["12", "Studios"], ["1", "Lobby · Concierge"]];
  x.textAlign = "left";
  rows.forEach(([n, label], i) => {
    const y = 210 + i * 108;
    x.fillStyle = "#c9a45c"; x.font = "700 44px Georgia, serif"; x.fillText(n, 60, y);
    x.fillStyle = "#efe6d2"; x.font = "30px Georgia, serif"; x.fillText(label, 160, y);
    x.fillStyle = "rgba(201,164,92,0.35)"; x.fillRect(60, y + 34, 392, 2);
  });
  return tex(c, false);
}

/** A big abstract painting for the lounge. */
function artwork(seed: number): THREE.CanvasTexture {
  const { c, x } = canvas(768, 512);
  const r = rng(seed);
  const g = x.createLinearGradient(0, 0, 768, 512);
  g.addColorStop(0, "#f3e3c3"); g.addColorStop(1, "#e8c9a8");
  x.fillStyle = g; x.fillRect(0, 0, 768, 512);
  const pal = ["#1f3b57", "#c4563a", "#e0a43b", "#2d6a64", "#efe4cf", "#141414"];
  for (let i = 0; i < 9; i++) {
    x.fillStyle = pal[i % pal.length];
    x.globalAlpha = 0.75 + r() * 0.25;
    x.beginPath();
    const cx = 80 + r() * 600, cy = 60 + r() * 380, rad = 40 + r() * 150;
    if (r() < 0.5) x.arc(cx, cy, rad, r() * 6, r() * 6 + Math.PI * (0.8 + r()));
    else x.rect(cx - rad / 2, cy - rad / 3, rad, rad * (0.4 + r()));
    x.fill();
  }
  x.globalAlpha = 1;
  x.strokeStyle = "#141414"; x.lineWidth = 5;
  x.beginPath(); x.moveTo(60, 420); x.bezierCurveTo(260, 120, 480, 520, 720, 160); x.stroke();
  return tex(c, false);
}

/** The amber floor counter over an elevator door. */
function indicator(): { tex: THREE.CanvasTexture; set(n: string, up: number): void } {
  const { c, x } = canvas(256, 96);
  const t = tex(c, false);
  let last = "";
  return {
    tex: t,
    set(n, up) {
      const key = n + up;
      if (key === last) return;
      last = key;
      x.fillStyle = "#0b0907"; x.fillRect(0, 0, 256, 96);
      x.fillStyle = "#ffb347"; x.font = "700 60px 'Courier New', monospace"; x.textAlign = "center"; x.textBaseline = "middle";
      x.fillText(n, 150, 50);
      x.fillStyle = up ? "#ffd27a" : "rgba(255,179,71,0.25)";
      x.beginPath(); x.moveTo(52, 30); x.lineTo(70, 52); x.lineTo(34, 52); x.fill();
      x.fillStyle = up < 0 ? "#ffd27a" : "rgba(255,179,71,0.25)";
      x.beginPath(); x.moveTo(52, 78); x.lineTo(70, 58); x.lineTo(34, 58); x.fill();
      t.needsUpdate = true;
    },
  };
}

/* ------------------------------------------------------------------ */
/* The build                                                           */
/* ------------------------------------------------------------------ */

export function buildHeights(opts: { lowDetail: boolean; concierge?: string }): Heights {
  const group = new THREE.Group();
  group.name = "vibe-heights";
  const boxes: WorldBox[] = [];
  const trash: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(x: T) => { trash.push(x); return x; };

  /** Parts merged per material at the end. */
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const add = (m: THREE.Material, g: THREE.BufferGeometry) => {
    let l = parts.get(m);
    if (!l) parts.set(m, (l = []));
    l.push(g);
  };
  const box = (m: THREE.Material, lx: number, y0: number, lz: number, w: number, h: number, d: number) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(C.x + lx, y0 + h / 2, C.z + lz);
    add(m, g);
  };
  const solidL = (lx: number, lz: number, w: number, d: number, y0: number, y1: number) => solid(boxes, C.x + lx, C.z + lz, w, d, y0, y1);

  /* ---------------- materials ---------------- */
  const cw = curtainWall();
  keep(cw.map); keep(cw.lit);
  const glassFacade = keep(new THREE.MeshStandardMaterial({ map: cw.map, emissiveMap: cw.lit, emissive: new THREE.Color("#ffffff"), emissiveIntensity: 0.05, roughness: 0.3, metalness: 0.15 }));
  const crownLit = curtainWall();
  keep(crownLit.map); keep(crownLit.lit);
  const glassCrown = keep(new THREE.MeshStandardMaterial({ map: crownLit.map, emissiveMap: crownLit.lit, emissive: new THREE.Color("#ffe0b0"), emissiveIntensity: 0.15, roughness: 0.28, metalness: 0.15 }));
  const champagne = keep(new THREE.MeshStandardMaterial({ color: "#dcc193", roughness: 0.38, metalness: 0.35 }));
  const bronze = keep(new THREE.MeshStandardMaterial({ color: "#5b4a3b", roughness: 0.5, metalness: 0.3 }));
  const stoneTex = keep(limestone());
  const stone = keep(new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.85 }));
  const roofMat = keep(new THREE.MeshStandardMaterial({ color: "#5d5a55", roughness: 0.95 }));
  const marbleTex = keep(marble());
  marbleTex.repeat.set(1, 1);
  const marbleMat = keep(new THREE.MeshStandardMaterial({ map: marbleTex, roughness: 0.18, metalness: 0.05 }));
  const blackMarble = keep(new THREE.MeshStandardMaterial({ color: "#1c1b1f", roughness: 0.2, metalness: 0.1 }));
  const walnutTex = keep(walnut());
  const walnutMat = keep(new THREE.MeshStandardMaterial({ map: walnutTex, roughness: 0.55 }));
  const plaster = keep(new THREE.MeshStandardMaterial({ color: "#efe9df", roughness: 0.9 }));
  const brass = keep(new THREE.MeshStandardMaterial({ color: "#e2bd72", roughness: 0.3, metalness: 0.45 }));
  const glassClear = keep(new THREE.MeshStandardMaterial({ color: "#bfd6e0", transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.5, depthWrite: false }));
  const lightPanel = keep(new THREE.MeshStandardMaterial({ color: "#fff4dd", emissive: new THREE.Color("#ffe4b5"), emissiveIntensity: 1.1, roughness: 1 }));
  const velvet = keep(new THREE.MeshStandardMaterial({ color: "#1f4a46", roughness: 0.95 }));
  const velvet2 = keep(new THREE.MeshStandardMaterial({ color: "#7a2f3a", roughness: 0.95 }));
  const leaf = keep(new THREE.MeshStandardMaterial({ color: "#2f6b3a", roughness: 0.8, flatShading: true }));
  const pot = keep(new THREE.MeshStandardMaterial({ color: "#1d1c1f", roughness: 0.4, metalness: 0.3 }));
  const deckWood = keep(new THREE.MeshStandardMaterial({ color: "#9b7350", roughness: 0.8 }));
  const water = keep(new THREE.MeshStandardMaterial({ color: "#3fd0e0", emissive: new THREE.Color("#1aa6c0"), emissiveIntensity: 0.6, roughness: 0.1, metalness: 0.2 }));
  const ledRing = keep(new THREE.MeshBasicMaterial({ color: "#ffd59a" }));
  const cushion = keep(new THREE.MeshStandardMaterial({ color: "#f4efe6", roughness: 0.95 }));
  const rug = keep(new THREE.MeshStandardMaterial({ color: "#6d5a48", roughness: 1 }));

  /* ---------------- the podium and lobby shell ---------------- */
  const L = LOBBY;
  const lobbyW = L.x1 - L.x0, lobbyD = L.z1 - L.z0, lobbyCz = (L.z0 + L.z1) / 2;
  // Floor: marble, a little proud of the street so it never fights it.
  {
    const g = flatTop(lobbyW, lobbyD + LIFT.depth, 0.03, C.x, C.z + lobbyCz + LIFT.depth / 2, 6);
    add(marbleMat, g);
    // Black marble border.
    box(blackMarble, 0, 0.0, L.z0 + 0.35, lobbyW, 0.035, 0.7);
  }
  // Ceiling with coffers of light.
  {
    const g = new THREE.PlaneGeometry(lobbyW, lobbyD);
    g.rotateX(Math.PI / 2);
    g.translate(C.x, L.h - 0.02, C.z + lobbyCz);
    add(plaster, g);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
      const lx = -8.4 + i * 5.6, lz = -5.5 + j * 6.5;
      box(lightPanel, lx, L.h - 0.06, lz, 3.6, 0.04, 3.2);
      box(champagne, lx, L.h - 0.1, lz - 1.66, 3.8, 0.08, 0.12);
      box(champagne, lx, L.h - 0.1, lz + 1.66, 3.8, 0.08, 0.12);
    }
  }
  // Outside of the podium: limestone, with the front left to the glass.
  add(stone, (() => {
    // Only the three solid sides, so the glass front stays open.
    const g: THREE.BufferGeometry[] = [];
    const t = 0.3;
    const mk = (w: number, h: number, d: number, x: number, y: number, z: number) => { const b = new THREE.BoxGeometry(w, h, d); b.translate(x, y, z); return b; };
    g.push(mk(t, L.h + 0.6, lobbyD + 0.6, C.x + L.x0 - t / 2, (L.h + 0.6) / 2, C.z + lobbyCz));
    g.push(mk(t, L.h + 0.6, lobbyD + 0.6, C.x + L.x1 + t / 2, (L.h + 0.6) / 2, C.z + lobbyCz));
    g.push(mk(lobbyW + 0.6, L.h + 0.6, t, C.x, (L.h + 0.6) / 2, C.z + L.z1 + LIFT.depth + t / 2));
    // The fascia over the glass front.
    g.push(mk(lobbyW + 0.6, 1.4, 0.5, C.x, L.h - 0.1, C.z + L.z0 - 0.25));
    return merge(g);
  })());
  // Inside faces: walnut behind the elevators, plaster elsewhere (a thin skin inside the stone).
  box(plaster, L.x0 + 0.05, 0, lobbyCz, 0.1, L.h, lobbyD);
  box(plaster, L.x1 - 0.05, 0, lobbyCz, 0.1, L.h, lobbyD);
  // The elevator wall, with two openings.
  {
    const z = L.z1;
    const openings = LIFTS.map((x) => [x - LIFT.w / 2 - 0.15, x + LIFT.w / 2 + 0.15]);
    let xa: number = L.x0;
    for (const [o0, o1] of [...openings, [L.x1, L.x1]]) {
      if (o0 > xa) box(walnutMat, (xa + o0) / 2, 0, z + 0.15, o0 - xa, L.h, 0.3);
      xa = o1;
    }
    for (const [o0, o1] of openings) {
      box(walnutMat, (o0 + o1) / 2, LIFT.h + 0.15, z + 0.15, o1 - o0, L.h - LIFT.h - 0.15, 0.3);
      // Brass frame.
      box(brass, o0 + 0.06, 0, z - 0.02, 0.12, LIFT.h + 0.15, 0.08);
      box(brass, o1 - 0.06, 0, z - 0.02, 0.12, LIFT.h + 0.15, 0.08);
      box(brass, (o0 + o1) / 2, LIFT.h + 0.05, z - 0.02, o1 - o0, 0.12, 0.08);
    }
    // Collision: the wall either side of the openings, and the cab walls.
    let ca: number = L.x0;
    for (const [o0, o1] of [...openings, [L.x1, L.x1]]) { if (o0 > ca) solidL((ca + o0) / 2, z + 0.15, o0 - ca, 0.3, 0, L.h); ca = o1; }
    for (const x of LIFTS) {
      // The cab: mirror at the back, brass rail, a light in the ceiling.
      const back = z + 0.3 + LIFT.depth;
      box(walnutMat, x - LIFT.w / 2 - 0.05, 0, z + 0.3 + LIFT.depth / 2, 0.1, LIFT.h, LIFT.depth);
      box(walnutMat, x + LIFT.w / 2 + 0.05, 0, z + 0.3 + LIFT.depth / 2, 0.1, LIFT.h, LIFT.depth);
      box(bronze, x, 0, back - 0.05, LIFT.w, LIFT.h, 0.1);
      box(champagne, x, 1.0, back - 0.12, LIFT.w - 0.3, 1.5, 0.02);
      box(brass, x, 0.95, back - 0.16, LIFT.w - 0.3, 0.05, 0.05);
      box(lightPanel, x, LIFT.h - 0.04, z + 0.3 + LIFT.depth / 2, LIFT.w - 0.3, 0.03, LIFT.depth - 0.4);
      box(plaster, x, LIFT.h, z + 0.3 + LIFT.depth / 2, LIFT.w + 0.2, 0.08, LIFT.depth);
      solidL(x - LIFT.w / 2 - 0.05, z + 0.3 + LIFT.depth / 2, 0.1, LIFT.depth, 0, LIFT.h);
      solidL(x + LIFT.w / 2 + 0.05, z + 0.3 + LIFT.depth / 2, 0.1, LIFT.depth, 0, LIFT.h);
      solidL(x, back, LIFT.w, 0.2, 0, LIFT.h);
    }
  }
  // Collision for the shell.
  solidL(L.x0 - 0.15, lobbyCz + LIFT.depth / 2, 0.3, lobbyD + LIFT.depth, 0, L.h + 0.6);
  solidL(L.x1 + 0.15, lobbyCz + LIFT.depth / 2, 0.3, lobbyD + LIFT.depth, 0, L.h + 0.6);
  // The glass front: full-height glass in champagne frames, open at the doors.
  {
    const z = L.z0;
    const sideW = (lobbyW - DOORWAY.half * 2) / 2;
    for (const sx of [-1, 1]) {
      const cx = sx * (DOORWAY.half + sideW / 2);
      const g = new THREE.PlaneGeometry(sideW, L.h);
      g.translate(C.x + cx, L.h / 2, C.z + z);
      add(glassClear, g);
      solidL(cx, z, sideW, 0.3, 0, L.h);
      for (let i = 0; i <= 4; i++) box(champagne, sx * DOORWAY.half + sx * (i / 4) * sideW, 0, z, 0.12, L.h, 0.16);
    }
    // Over the doors: glass transom and a brass header.
    const tg = new THREE.PlaneGeometry(DOORWAY.half * 2, L.h - DOORWAY.h);
    tg.translate(C.x, DOORWAY.h + (L.h - DOORWAY.h) / 2, C.z + z);
    add(glassClear, tg);
    box(brass, 0, DOORWAY.h, z, DOORWAY.half * 2 + 0.2, 0.18, 0.22);
    box(champagne, 0, 0, z, lobbyW, 0.12, 0.18);
    box(champagne, 0, L.h * 0.62, z, lobbyW, 0.08, 0.14);
  }
  // Podium roof and the street canopy.
  box(roofMat, 0, L.h + 0.4, lobbyCz + LIFT.depth / 2, lobbyW + 0.6, 0.2, lobbyD + LIFT.depth + 0.6);
  solidL(0, lobbyCz + LIFT.depth / 2, lobbyW + 0.6, lobbyD + LIFT.depth + 0.6, L.h, L.h + 0.6);
  {
    // A cantilevered bronze canopy over the doors, lit underneath.
    box(bronze, 0, DOORWAY.h + 0.9, L.z0 - 2.0, 8.4, 0.3, 4.0);
    box(lightPanel, 0, DOORWAY.h + 0.86, L.z0 - 2.0, 7.6, 0.04, 3.4);
    box(champagne, 0, DOORWAY.h + 1.2, L.z0 - 4.0, 8.6, 0.25, 0.1);
    // The carpet and the planters either side.
    box(velvet2, 0, 0.0, L.z0 - 2.4, 3.2, 0.04, 4.8);
    for (const sx of [-1, 1]) {
      box(pot, sx * 3.6, 0, L.z0 - 1.4, 1.2, 0.9, 1.2);
      solidL(sx * 3.6, L.z0 - 1.4, 1.2, 1.2, 0, 0.9);
      add(leaf, new THREE.IcosahedronGeometry(0.75, 1).translate(C.x + sx * 3.6, 1.45, C.z + L.z0 - 1.4));
    }
  }

  /* ---------------- the tower ---------------- */
  const S = SHAFT;
  const sw = S.x1 - S.x0, sd = S.z1 - S.z0, scz = (S.z0 + S.z1) / 2;
  add(glassFacade, prismSides(sw, sd, S.y0, S.y1, 16, 56, C.x, C.z + scz));
  solidL(0, scz, sw, sd, S.y0, S.y1);
  // Champagne corner fins full height, and a fin every 4 m: they catch the sun.
  for (const [fx, fz] of [[S.x0, S.z0], [S.x1, S.z0], [S.x0, S.z1], [S.x1, S.z1]]) box(champagne, fx, S.y0, fz, 0.7, S.y1 - S.y0, 0.7);
  for (let x = S.x0 + 4; x < S.x1 - 1; x += 4) { box(champagne, x, S.y0, S.z0 - 0.18, 0.22, S.y1 - S.y0, 0.36); box(champagne, x, S.y0, S.z1 + 0.18, 0.22, S.y1 - S.y0, 0.36); }
  for (let z = S.z0 + 4; z < S.z1 - 1; z += 4) { box(champagne, S.x0 - 0.18, S.y0, z, 0.36, S.y1 - S.y0, 0.22); box(champagne, S.x1 + 0.18, S.y0, z, 0.36, S.y1 - S.y0, 0.22); }
  // Sky gardens: a recessed, planted floor every ten storeys.
  for (const fl of [11, 21, 31]) {
    const y = L.h + fl * STOREY;
    box(bronze, 0, y - 0.15, scz, sw + 0.6, 0.3, sd + 0.6);
    for (let i = 0; i < 9; i++) {
      add(leaf, new THREE.IcosahedronGeometry(0.55, 0).translate(C.x + S.x0 + 1.2 + i * 2.2, y + 0.55, C.z + S.z0 - 0.15));
    }
  }
  // The ledge at the setback, with a parapet.
  box(roofMat, 0, S.y1, scz, sw, 0.3, sd);
  box(champagne, 0, S.y1 + 0.3, S.z0 + 0.15, sw, 0.9, 0.3);
  // The crown: the penthouse floor, double-height warm glass.
  const K = CROWN;
  const kw = K.x1 - K.x0, kd = K.z1 - K.z0, kcz = (K.z0 + K.z1) / 2;
  add(glassCrown, prismSides(kw, kd, K.y0, K.y1, 16, 56, C.x, C.z + kcz));
  solidL(0, kcz, kw, kd, K.y0, K.y1);
  for (const [fx, fz] of [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]]) box(champagne, fx, K.y0, fz, 0.6, K.y1 - K.y0 + 1.2, 0.6);
  // LED rings that glow at the top of the shaft and the crown.
  const ringAt = (y: number, x0: number, x1: number, z0: number, z1: number) => {
    const w = x1 - x0, d = z1 - z0, cz = (z0 + z1) / 2;
    box(ledRing, 0, y, z0 - 0.08, w + 0.2, 0.18, 0.1);
    box(ledRing, 0, y, z1 + 0.08, w + 0.2, 0.18, 0.1);
    box(ledRing, x0 - 0.08, y, cz, 0.1, 0.18, d + 0.2);
    box(ledRing, x1 + 0.08, y, cz, 0.1, 0.18, d + 0.2);
  };
  ringAt(S.y1 - 0.6, S.x0, S.x1, S.z0, S.z1);
  ringAt(K.y1 - 0.4, K.x0, K.x1, K.z0, K.z1);
  ringAt(L.h + 0.25, L.x0 - 0.3, L.x1 + 0.3, L.z0 - 0.3, L.z1 + LIFT.depth + 0.3);

  /* ---------------- the Sky Deck ---------------- */
  {
    const y = DECK_Y;
    add(deckWood, flatTop(kw - 0.2, kd - 0.2, y + 0.02, C.x, C.z + kcz, 1.2));
    // Glass balustrade on brass posts, and collision so nobody walks off by accident.
    const railH = 1.15;
    for (const [w, d, cx, cz] of [[kw, 0.08, 0, K.z0], [kw, 0.08, 0, K.z1], [0.08, kd, K.x0, kcz], [0.08, kd, K.x1, kcz]] as Array<[number, number, number, number]>) {
      const g = new THREE.BoxGeometry(Math.max(w, 0.02), railH, Math.max(d, 0.02));
      g.translate(C.x + cx, y + railH / 2, C.z + cz);
      add(glassClear, g);
      box(brass, cx, y + railH, cz, w + (w > 1 ? 0 : 0.1), 0.06, d + (d > 1 ? 0 : 0.1));
      solidL(cx, cz, w + 0.1, d + 0.1, y, y + railH);
    }
    // The headhouse: the elevator's little house on the roof, bronze and glass.
    const H = HEADHOUSE;
    box(bronze, H.x, y, H.z + 0.2, H.w, H.h, H.d - 0.4);
    box(champagne, H.x, y + H.h, H.z, H.w + 0.4, 0.2, H.d + 0.4);
    box(lightPanel, H.x, y, H.z - H.d / 2 + 0.18, LIFT.w, LIFT.h, 0.04);
    box(brass, H.x, y + LIFT.h, H.z - H.d / 2 + 0.16, LIFT.w + 0.3, 0.12, 0.08);
    solidL(H.x, H.z + 0.2, H.w, H.d - 0.4, y, y + H.h + 0.2);
    // The hot tub: round, raised, glowing.
    const tub = new THREE.CylinderGeometry(1.5, 1.6, 0.8, 28);
    tub.translate(C.x - 4.2, y + 0.4, C.z + 3.8);
    add(stone, tub);
    const wtr = new THREE.CircleGeometry(1.32, 28);
    wtr.rotateX(-Math.PI / 2);
    wtr.translate(C.x - 4.2, y + 0.74, C.z + 3.8);
    add(water, wtr);
    solidL(-4.2, 3.8, 3.0, 3.0, y, y + 0.8);
    // Loungers in a row facing the view north.
    for (let i = 0; i < 4; i++) {
      const lx = -5.6 + i * 2.6, lz = -3.6;
      box(deckWood, lx, y, lz, 0.8, 0.32, 2.0);
      box(cushion, lx, y + 0.32, lz + 0.15, 0.72, 0.1, 1.6);
      const back = new THREE.BoxGeometry(0.72, 0.1, 0.8);
      back.rotateX(-0.9);
      back.translate(C.x + lx, y + 0.65, C.z + lz + 0.95);
      add(cushion, back);
      solidL(lx, lz, 0.8, 2.0, y, y + 0.4);
    }
    // A fire table and a ring of stools, east side.
    box(stone, 4.6, y, 2.6, 1.6, 0.5, 1.6);
    solidL(4.6, 2.6, 1.6, 1.6, y, y + 0.5);
    // Planters along the east rail.
    for (let i = 0; i < 4; i++) {
      box(pot, K.x1 - 0.7, y, K.z0 + 1.5 + i * 3.4, 0.9, 0.7, 0.9);
      add(leaf, new THREE.IcosahedronGeometry(0.55, 1).translate(C.x + K.x1 - 0.7, y + 1.15, C.z + K.z0 + 1.5 + i * 3.4));
    }
    // The spire.
    const sp = new THREE.CylinderGeometry(0.08, 0.6, SPIRE_TOP - y - H.h, 8);
    sp.translate(C.x + H.x, y + H.h + (SPIRE_TOP - y - H.h) / 2, C.z + H.z);
    add(champagne, sp);
  }

  /* ---------------- lobby furniture ---------------- */
  // The concierge desk: black marble on a fluted brass front, lit from below.
  {
    const D = DESK;
    box(brass, D.x, 0.05, D.z, D.w, D.h - 0.1, D.d);
    box(blackMarble, D.x, D.h - 0.06, D.z, D.w + 0.2, 0.08, D.d + 0.2);
    for (let i = 0; i < 14; i++) box(bronze, D.x - D.w / 2 - 0.01, 0.1, D.z - D.d / 2 + 0.2 + i * ((D.d - 0.4) / 13), 0.04, D.h - 0.25, 0.06);
    box(lightPanel, D.x - D.w / 2 + 0.05, 0.02, D.z, 0.02, 0.06, D.d - 0.2);
    solidL(D.x, D.z, D.w + 0.2, D.d + 0.2, 0, D.h);
    // A brass bell and a vase of flowers on top.
    add(brass, new THREE.SphereGeometry(0.09, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(C.x + D.x - 0.2, D.h - 0.02, C.z + D.z - 1.4));
    add(cushion, new THREE.CylinderGeometry(0.1, 0.07, 0.35, 12).translate(C.x + D.x, D.h + 0.15, C.z + D.z + 1.6));
    add(velvet2, new THREE.IcosahedronGeometry(0.22, 1).translate(C.x + D.x, D.h + 0.45, C.z + D.z + 1.6));
  }
  // The lounge, west: two velvet sofas facing over a coffee table on a rug.
  {
    const cx = -7.6, cz = 0.5;
    box(rug, cx, 0.03, cz, 4.6, 0.02, 6.0);
    for (const sx of [-1, 1]) {
      const x = cx + sx * 1.7;
      const m = sx < 0 ? velvet : velvet2;
      box(m, x, 0.03, cz, 0.95, 0.45, 2.6);
      box(m, x + sx * 0.38, 0.45, cz, 0.22, 0.5, 2.6);
      box(m, x, 0.45, cz - 1.2, 0.95, 0.25, 0.2);
      box(m, x, 0.45, cz + 1.2, 0.95, 0.25, 0.2);
      box(brass, x, 0, cz, 0.9, 0.05, 2.5);
      solidL(x, cz, 0.95, 2.6, 0, 0.8);
    }
    box(blackMarble, cx, 0.03, cz, 1.1, 0.42, 1.8);
    box(brass, cx, 0.45, cz, 1.16, 0.03, 1.86);
    solidL(cx, cz, 1.1, 1.8, 0, 0.45);
    add(brass, new THREE.TorusKnotGeometry(0.12, 0.035, 48, 6).translate(C.x + cx, 0.65, C.z + cz));
    // The painting over the lounge, on the west wall.
    const art = keep(artwork(4));
    const artMat = keep(new THREE.MeshStandardMaterial({ map: art, roughness: 0.8 }));
    const ag = new THREE.PlaneGeometry(5.4, 3.6);
    ag.rotateY(Math.PI / 2);
    ag.translate(C.x + L.x0 + 0.13, 3.9, C.z + cz);
    add(artMat, ag);
    box(brass, L.x0 + 0.1, 3.9 - 1.85, cz, 0.06, 0.1, 5.6);
    box(brass, L.x0 + 0.1, 3.9 + 1.8, cz, 0.06, 0.1, 5.6);
  }
  // Columns: black marble with brass collars.
  for (const [cx, cz] of [[-4.6, -4.4], [4.6, -4.4], [-4.6, 5.4], [4.6, 5.4]]) {
    add(blackMarble, new THREE.CylinderGeometry(0.42, 0.42, L.h, 20).translate(C.x + cx, L.h / 2, C.z + cz));
    box(brass, cx, 0, cz, 1.0, 0.25, 1.0);
    box(brass, cx, L.h - 0.3, cz, 1.0, 0.3, 1.0);
    solidL(cx, cz, 0.9, 0.9, 0, L.h);
  }
  // Big plants in black pots.
  for (const [px, pz] of [[-10.6, -8.4], [10.6, -8.4], [-10.6, 8.6], [10.6, 8.6], [-1.2, 8.6], [1.2, 8.6]]) {
    const small = Math.abs(px) < 2;
    add(pot, new THREE.CylinderGeometry(small ? 0.32 : 0.5, small ? 0.26 : 0.4, small ? 0.6 : 0.9, 16).translate(C.x + px, small ? 0.3 : 0.45, C.z + pz));
    add(leaf, new THREE.IcosahedronGeometry(small ? 0.45 : 0.9, 1).translate(C.x + px, small ? 1.0 : 1.9, C.z + pz));
    if (!small) add(leaf, new THREE.IcosahedronGeometry(0.6, 1).translate(C.x + px + 0.3, 2.7, C.z + pz - 0.2));
    solidL(px, pz, small ? 0.7 : 1.0, small ? 0.7 : 1.0, 0, 1.2);
  }
  // The medallion in the floor.
  const medTex = keep(medallion());
  const medMat = keep(new THREE.MeshStandardMaterial({ map: medTex, transparent: true, roughness: 0.2, metalness: 0.3, polygonOffset: true, polygonOffsetFactor: -2 }));
  {
    const g = new THREE.PlaneGeometry(4.2, 4.2);
    g.rotateX(-Math.PI / 2);
    g.translate(C.x, 0.04, C.z + 1.0);
    add(medMat, g);
  }
  // The chandelier: three brass rings of glowing glass rods, over the medallion.
  {
    const cy = L.h - 2.4;
    for (const [r, y] of [[2.2, cy], [1.5, cy - 0.5], [0.8, cy - 0.9]] as Array<[number, number]>) {
      add(brass, new THREE.TorusGeometry(r, 0.04, 6, 48).rotateX(Math.PI / 2).translate(C.x, y, C.z + 1.0));
      const n = Math.round(r * 14);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        add(lightPanel, new THREE.CylinderGeometry(0.025, 0.025, 0.7, 5).translate(C.x + Math.cos(a) * r, y - 0.35, C.z + 1.0 + Math.sin(a) * r));
      }
    }
    add(brass, new THREE.CylinderGeometry(0.02, 0.02, L.h - cy, 4).translate(C.x, cy + (L.h - cy) / 2, C.z + 1.0));
  }
  // Mailboxes on the east wall by the elevators.
  {
    const mb = keep(textPlate([], 8, 8, "#000"));
    void mb;
    for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
      box(brass, L.x1 - 0.12, 0.9 + j * 0.42, 5.4 + i * 0.5, 0.06, 0.36, 0.44);
      box(bronze, L.x1 - 0.1, 0.9 + j * 0.42 + 0.14, 5.4 + i * 0.5, 0.05, 0.04, 0.2);
    }
  }

  /* ---------------- signs ---------------- */
  const signs: THREE.Mesh[] = [];
  const sign = (t: THREE.Texture, w: number, h: number, pos: THREE.Vector3, ry: number, glow = 1) => {
    keep(t);
    const m = keep(new THREE.MeshStandardMaterial({ map: t, transparent: true, emissive: new THREE.Color("#ffffff"), emissiveMap: t, emissiveIntensity: glow, roughness: 0.4, depthWrite: false }));
    const mesh = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, h)), m);
    mesh.position.copy(pos);
    mesh.rotation.y = ry;
    mesh.renderOrder = 2;
    group.add(mesh);
    signs.push(mesh);
    return m;
  };
  const wordmark = (main: string, sub: string, color: string) =>
    textPlate([{ t: main, size: 150, color, y: 120, font: `600 150px Georgia, "Times New Roman", serif` }, { t: sub, size: 46, color, y: 228, font: `italic 46px Georgia, serif` }], 1400, 280, null, 18);
  // Over the canopy, facing the street.
  const frontSign = sign(wordmark("VIBE HEIGHTS", "residences", "#f1d9a6"), 8, 1.6, v3(0, DOORWAY.h + 2.2, L.z0 - 4.07), Math.PI, 0.4);
  // Near the top of the shaft, on all four faces.
  const topSigns: THREE.MeshStandardMaterial[] = [];
  for (const [lx, lz, ry] of [[0, S.z0 - 0.25, Math.PI], [0, S.z1 + 0.25, 0], [S.x0 - 0.25, scz, -Math.PI / 2], [S.x1 + 0.25, scz, Math.PI / 2]] as Array<[number, number, number]>) {
    topSigns.push(sign(wordmark("VIBE HEIGHTS", "", "#ffe2a8"), 16, 3.2, v3(lx, S.y1 - 4, lz), ry, 0.3));
  }
  // The directory between the elevators, and the logo behind the desk.
  sign(directory(), 1.6, 2.4, v3(0, 1.75, L.z1 - 0.02), Math.PI, 0.25);
  sign(textPlate([{ t: "V", size: 300, color: "#d8b46a", y: 190, font: "600 300px Georgia, serif" }, { t: "VIBE HEIGHTS", size: 64, color: "#d8b46a", y: 400 }], 560, 480, null, 10), 3.4, 2.9, v3(L.x1 - 0.12, 4.6, DESK.z), -Math.PI / 2, 0.6);
  // Floor counters over the doors (lobby) and over the headhouse door.
  const counters = LIFTS.map((x) => {
    const ind = indicator();
    keep(ind.tex);
    const m = keep(new THREE.MeshBasicMaterial({ map: ind.tex }));
    const mesh = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.9, 0.34)), m);
    mesh.position.copy(v3(x, LIFT.h + 0.55, L.z1 - 0.03));
    mesh.rotation.y = Math.PI;
    group.add(mesh);
    ind.set("1", 0);
    return ind;
  });

  /* ---------------- moving parts ---------------- */
  // Elevator doors: two brass leaves each, sliding apart when somebody is near.
  const doorGeo = keep(new THREE.BoxGeometry(LIFT.w / 2, LIFT.h, 0.06));
  const doorMat = keep(new THREE.MeshStandardMaterial({ color: "#d8b46a", roughness: 0.3, metalness: 0.45 }));
  interface Doors { l: THREE.Mesh; r: THREE.Mesh; x: number; z: number; y: number; open: number; want: number; facing: number }
  const doors: Doors[] = [];
  const makeDoors = (x: number, z: number, y: number, facing: number) => {
    const l = new THREE.Mesh(doorGeo, doorMat), r = new THREE.Mesh(doorGeo, doorMat);
    l.castShadow = r.castShadow = false;
    group.add(l, r);
    const d: Doors = { l, r, x, z, y, open: 0, want: 0, facing };
    doors.push(d);
    return d;
  };
  const liftDoors = LIFTS.map((x) => makeDoors(x, L.z1 + 0.05, 0, 1));
  const H = HEADHOUSE;
  const deckDoors = makeDoors(H.x, H.z - H.d / 2 + 0.12, DECK_Y, 1);
  const placeDoors = (d: Doors) => {
    const slide = d.open * (LIFT.w / 2 - 0.05);
    d.l.position.copy(v3(d.x - LIFT.w / 4 - slide, d.y + LIFT.h / 2, d.z));
    d.r.position.copy(v3(d.x + LIFT.w / 4 + slide, d.y + LIFT.h / 2, d.z));
  };
  doors.forEach(placeDoors);

  // Hot tub ripples and the LED rings' slow colour drift.
  const tubGlow = keep(new THREE.MeshBasicMaterial({ color: "#7ff6ff", transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }));
  const tubRing = new THREE.Mesh(keep(new THREE.RingGeometry(0.4, 1.3, 28)), tubGlow);
  tubRing.rotation.x = -Math.PI / 2;
  tubRing.position.copy(v3(-4.2, DECK_Y + 0.76, 3.8));
  group.add(tubRing);
  const fireMat = keep(new THREE.MeshBasicMaterial({ color: "#ff9a3c", transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
  const flames: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    const f = new THREE.Mesh(keep(new THREE.ConeGeometry(0.16, 0.6, 6)), fireMat);
    f.position.copy(v3(4.6 + (i - 2) * 0.22, DECK_Y + 0.75, 2.6 + ((i % 2) - 0.5) * 0.3));
    group.add(f);
    flames.push(f);
  }

  // Two warm bulbs in the lobby. Lights compete for slots in the city's light budget.
  const bulbs = [new THREE.PointLight("#ffd7a0", 14, 18, 1.6), new THREE.PointLight("#ffd7a0", 10, 16, 1.6)];
  bulbs[0].position.copy(v3(0, L.h - 2.8, 1.0));
  bulbs[1].position.copy(v3(-7.6, L.h - 2.4, 0.5));
  group.add(...bulbs);

  // The concierge: a roster character behind the desk, who waves when you come over.
  let concierge: Avatar | null = null;
  try {
    concierge = createAvatar({ id: "vibe-heights-concierge", name: "Concierge", char: opts.concierge ?? "tuxedo", noTag: false });
    concierge.group.position.copy(v3(CONCIERGE.x, 0.03, CONCIERGE.z));
    concierge.group.rotation.y = -Math.PI / 2;
    group.add(concierge.group);
  } catch { concierge = null; }

  /* ---------------- merge ---------------- */
  for (const [m, list] of parts) {
    const g = merge(list);
    keep(g);
    const mesh = new THREE.Mesh(g, m);
    const isGlass = m === glassClear;
    mesh.castShadow = !isGlass && m !== lightPanel && m !== ledRing && m !== water && m !== medMat;
    mesh.receiveShadow = !isGlass && m !== ledRing;
    if (m === glassFacade || m === glassCrown) mesh.userData.alwaysDraw = true;
    if (isGlass) mesh.renderOrder = 1;
    group.add(mesh);
  }

  /* ---------------- state ---------------- */
  let night = 0;
  let t = 0;
  let ride: { at: HeightsStop; hold: THREE.Vector3; doors: Doors } | null = null;
  let release: THREE.Vector3 | null = null;
  let waved = 0;

  const spot = (lx: number, y: number, lz: number) => v3(lx, y, lz);
  const nearestLift = (p: THREE.Vector3) => {
    let best = -1, bd = Infinity;
    SPOTS.lift.forEach((s, i) => { const d = Math.hypot(p.x - (C.x + s.x), p.z - (C.z + s.z)); if (d < bd) { bd = d; best = i; } });
    return { i: best, d: bd };
  };

  return {
    group,
    boxes,
    snowMaterials: [roofMat, deckWood],
    entrance: v3(0, 0, L.z0 - 5.5),
    spawn: spot(SPOTS.arrive.x, 0.05, SPOTS.arrive.z),
    // The chase camera's yaw: it sits behind you, so looking +z (at the elevators) is yaw π.
    spawnYaw: Math.PI,
    contains: (p) => inLobby(p.x, p.y, p.z),
    onDeck: (p) => onDeck(p.x, p.y, p.z),
    near(p) {
      if (ride) return null;
      if (inLobby(p.x, p.y, p.z)) {
        const n = nearestLift(p);
        if (n.d < REACH) return { spot: "lift", label: "Take the elevator", emoji: "🛗" };
        if (Math.hypot(p.x - (C.x + SPOTS.desk.x), p.z - (C.z + SPOTS.desk.z)) < REACH + 0.6) return { spot: "desk", label: "Talk to the concierge", emoji: "🛎️" };
      } else if (onDeck(p.x, p.y, p.z) && Math.hypot(p.x - (C.x + SPOTS.deckLift.x), p.z - (C.z + SPOTS.deckLift.z)) < REACH + 0.3) {
        return { spot: "deck", label: "Take the elevator down", emoji: "🛗" };
      }
      return null;
    },
    board(p, anywhere = false) {
      if (ride) return false;
      if (inLobby(p.x, p.y, p.z)) {
        const n = nearestLift(p);
        if (!anywhere && n.d > REACH + 1.2) return false;
        const c = SPOTS.cab[n.i];
        ride = { at: "lobby", hold: spot(c.x, 0.05, c.z), doors: liftDoors[n.i] };
        return true;
      }
      if (onDeck(p.x, p.y, p.z)) {
        ride = { at: "deck", hold: spot(SPOTS.deckCab.x, DECK_Y + 0.05, SPOTS.deckCab.z - 0.4), doors: deckDoors };
        return true;
      }
      return false;
    },
    arrive(stop) {
      ride = null;
      release = stop === "deck"
        ? spot(SPOTS.deckLift.x, DECK_Y + 0.1, SPOTS.deckLift.z)
        : spot(SPOTS.lift[0].x, 0.08, SPOTS.lift[0].z - 0.6);
      // The doors you come out of stand open.
      const d = stop === "deck" ? deckDoors : liftDoors[0];
      d.open = 1;
    },
    holding: () => !!ride,
    boardedAt: () => ride?.at ?? null,
    update(dt, p, isNight) {
      t += dt;
      night += ((isNight ? 1 : 0) - night) * Math.min(1, dt * 0.8);
      glassFacade.emissiveIntensity = 0.04 + night * 0.95;
      glassCrown.emissiveIntensity = 0.2 + night * 1.2;
      for (const m of topSigns) m.emissiveIntensity = 0.25 + night * 1.6;
      frontSign.emissiveIntensity = 0.35 + night * 1.2;
      lightPanel.emissiveIntensity = 0.9 + night * 0.5;
      // The LED rings drift between champagne and a soft violet.
      const k = 0.5 + 0.5 * Math.sin(t * 0.25);
      ledRing.color.setRGB(1, 0.84 - k * 0.2, 0.6 + k * 0.4).multiplyScalar(0.5 + night * 0.6);
      tubGlow.opacity = 0.18 + 0.1 * Math.sin(t * 3);
      tubRing.scale.setScalar(0.9 + 0.1 * Math.sin(t * 2));
      flames.forEach((f, i) => { const s = 0.75 + 0.35 * Math.abs(Math.sin(t * 7 + i * 1.7)); f.scale.set(1, s, 1); });
      fireMat.opacity = 0.4 + night * 0.5;

      // Doors: open for anybody standing in front of them, shut while a ride is on.
      const inL = inLobby(p.x, p.y, p.z);
      const onD = onDeck(p.x, p.y, p.z);
      liftDoors.forEach((d, i) => {
        const s = SPOTS.lift[i];
        d.want = ride ? 0 : inL && Math.hypot(p.x - (C.x + s.x), p.z - (C.z + s.z)) < 3.2 ? 1 : 0;
      });
      deckDoors.want = ride ? 0 : onD && Math.hypot(p.x - (C.x + SPOTS.deckLift.x), p.z - (C.z + SPOTS.deckLift.z)) < 3.4 ? 1 : 0;
      for (const d of doors) {
        const step = dt * 1.4;
        d.open = d.want > d.open ? Math.min(d.want, d.open + step) : Math.max(d.want, d.open - step);
        placeDoors(d);
      }
      // The counters idle at 1 in the lobby; the HUD drives the ride itself.
      counters.forEach((c, i) => c.set(ride && ride.at === "lobby" && ride.doors === liftDoors[i] ? String(floorAt(p.y)) : "1", 0));

      // The concierge breathes, and waves once when you come up to the desk.
      if (concierge) {
        concierge.update(dt, 0, false);
        const dDesk = Math.hypot(p.x - (C.x + SPOTS.desk.x), p.z - (C.z + SPOTS.desk.z));
        if (inL && dDesk < 4 && t - waved > 20) { waved = t; concierge.emote("👋"); }
      }
      // (The bulbs are left alone: Glitch Guard parks far lights itself, and
      // toggling `visible` would change the light count and recompile everything.)

      if (release) { const r = release; release = null; return r; }
      if (ride) return ride.hold;
      return null;
    },
    dispose() {
      concierge?.dispose();
      for (const x of trash) x.dispose();
      group.removeFromParent();
    },
  };
}
