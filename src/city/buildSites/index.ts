/**
 * Build sites in Vibe City: the stand-in everybody sees while an Ask Vibey
 * build runs (see layout.ts for the why and every number).
 *
 * How a site travels, with no new table and nothing written to a build:
 * - The builder's own page makes it the moment the panel starts a build
 *   while they are in /city (`created`), a few metres in front of them.
 * - It goes to everybody already here as one `play` message
 *   `{ k: "site", s }`, and into the `build_sites` row of `world_settings`
 *   (read, merged, written back) for whoever arrives later.
 * - Any builder's page that polls the build list (the panel, or the profile
 *   menu's glow) sees the status and step change and passes it on the same
 *   way (`seen`). Nobody else needs to ask the server anything.
 * - When this page's own bundle has the build's What's New file, the real
 *   thing is here, and the stand-in fades away.
 *
 * Budget: no real lights. Each site is a textured disc, one line mesh, one
 * instanced mesh of blocks, an additive beam, a sprite and a small Points
 * burst; nothing at all past DRAW_RANGE.
 */
import * as THREE from "three";
import {
  BLOCKS,
  DRAW_RANGE,
  HEIGHT,
  LIVE,
  RADIUS,
  SITES_KEY,
  arrivedIn,
  blockSlot,
  changed,
  cleanSite,
  fromBuild,
  mergeSites,
  placeAhead,
  rand,
  signLines,
  stageOf,
  type BuildSite,
  type Stage,
} from "./layout";

export { SITES_KEY };

/** What build mode's What's New folder holds in this bundle (file names only). */
const AUTO_FILES = Object.keys(import.meta.glob("/src/whatsnew/auto/*.json"));

export interface BuildSitesOpts {
  /** Tell everybody here. */
  send: (ev: { k: "site"; s: BuildSite }) => void;
  /** Save the shared row (the caller reads, merges and writes back). */
  save: () => void;
  /** A little chime when a site you can see finishes. */
  cheer?: () => void;
  lowDetail?: boolean;
}

interface Drawn {
  site: BuildSite;
  group: THREE.Group;
  disc: THREE.Mesh;
  scaffold: THREE.LineSegments;
  blocks: THREE.InstancedMesh;
  beam: THREE.Mesh;
  sign: THREE.Sprite;
  signCanvas: HTMLCanvasElement;
  signKey: string;
  burst: THREE.Points;
  burstAt: number;
  landed: Float64Array;
  lastStage: Stage | null;
  arrivedAt: number | null;
}

const CYAN = new THREE.Color("#7fe8ff");
const GOLD = new THREE.Color("#ffd36b");
const PALETTE = ["#9be7ff", "#b9a6ff", "#ffc8f0", "#a8ffcf", "#fff1a8", "#ffffff"].map((c) => new THREE.Color(c));

function discTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, 256, 256);
  g.translate(128, 128);
  g.strokeStyle = "rgba(127,232,255,0.55)";
  g.lineWidth = 1.2;
  for (let i = -120; i <= 120; i += 16) {
    g.beginPath();
    g.moveTo(i, -124);
    g.lineTo(i, 124);
    g.moveTo(-124, i);
    g.lineTo(124, i);
    g.stroke();
  }
  g.globalCompositeOperation = "destination-in";
  const fade = g.createRadialGradient(0, 0, 40, 0, 0, 126);
  fade.addColorStop(0, "rgba(0,0,0,0.9)");
  fade.addColorStop(0.85, "rgba(0,0,0,0.6)");
  fade.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = fade;
  g.beginPath();
  g.arc(0, 0, 127, 0, Math.PI * 2);
  g.fill();
  g.globalCompositeOperation = "source-over";
  g.strokeStyle = "rgba(160,240,255,0.95)";
  g.lineWidth = 4;
  g.beginPath();
  g.arc(0, 0, 120, 0, Math.PI * 2);
  g.stroke();
  g.setLineDash([10, 8]);
  g.lineWidth = 2;
  g.beginPath();
  g.arc(0, 0, 96, 0, Math.PI * 2);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The scaffold: a frame round the plot, unit tall, scaled up with the build. */
function scaffoldGeometry(): THREE.BufferGeometry {
  const w = RADIUS * 0.78;
  const pts: number[] = [];
  const seg = (a: number[], b: number[]) => pts.push(...a, ...b);
  const corners = [[-w, -w], [w, -w], [w, w], [-w, w]];
  for (let i = 0; i < 4; i++) {
    const [ax, az] = corners[i];
    const [bx, bz] = corners[(i + 1) % 4];
    seg([ax, 0, az], [ax, 1, az]);
    for (const y of [0, 0.25, 0.5, 0.75, 1]) seg([ax, y, az], [bx, y, bz]);
    // A diagonal brace per bay, the way scaffolding is tied.
    for (const y of [0, 0.5]) seg([ax, y, az], [bx, y + 0.25, bz]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  return g;
}

function drawSign(c: HTMLCanvasElement, lines: { title: string; what: string; foot: string }, stage: Stage) {
  const g = c.getContext("2d")!;
  const W = c.width, H = c.height;
  g.clearRect(0, 0, W, H);
  const r = 34;
  g.fillStyle = "rgba(10,18,32,0.82)";
  g.beginPath();
  g.moveTo(r, 0);
  g.arcTo(W, 0, W, H, r);
  g.arcTo(W, H, 0, H, r);
  g.arcTo(0, H, 0, 0, r);
  g.arcTo(0, 0, W, 0, r);
  g.fill();
  const accent = stage === "built" || stage === "arrived" ? "#ffd36b" : stage === "fizzled" ? "#9aa4b4" : "#7fe8ff";
  g.strokeStyle = accent;
  g.lineWidth = 6;
  g.stroke();
  g.textAlign = "center";
  g.fillStyle = accent;
  g.font = "700 46px system-ui, -apple-system, Segoe UI, sans-serif";
  g.fillText(lines.title, W / 2, 70, W - 60);
  g.fillStyle = "#ffffff";
  g.font = "600 40px system-ui, -apple-system, Segoe UI, sans-serif";
  // Up to two lines for what they asked for.
  const words = lines.what.split(" ");
  const rows: string[] = [];
  let row = "";
  for (const w of words) {
    const t = row ? `${row} ${w}` : w;
    if (g.measureText(t).width > W - 80 && row) {
      rows.push(row);
      row = w;
    } else row = t;
  }
  if (row) rows.push(row);
  if (rows.length > 2) rows.splice(2, rows.length - 2, `${rows[1].replace(/\W*$/, "")}..."`);
  rows.forEach((t, i) => g.fillText(t, W / 2, 134 + i * 48, W - 60));
  g.fillStyle = "rgba(255,255,255,0.75)";
  g.font = "500 32px system-ui, -apple-system, Segoe UI, sans-serif";
  g.fillText(lines.foot, W / 2, H - 34, W - 60);
}

export function createBuildSites(opts: BuildSitesOpts) {
  const group = new THREE.Group();
  group.name = "build-sites";
  let sites: BuildSite[] = [];
  const drawn = new Map<string, Drawn>();

  const discTex = discTexture();
  const discGeo = new THREE.CircleGeometry(RADIUS, 48);
  discGeo.rotateX(-Math.PI / 2);
  const scaffoldGeo = scaffoldGeometry();
  const blockGeo = new THREE.BoxGeometry(1, 1, 1);
  const beamGeo = new THREE.CylinderGeometry(0.35, RADIUS * 0.7, 40, 24, 1, true);
  beamGeo.translate(0, 20, 0);
  const tmp = new THREE.Object3D();
  const BURST = opts.lowDetail ? 50 : 110;

  function make(site: BuildSite): Drawn {
    const g = new THREE.Group();
    g.position.set(site.x, site.y, site.z);
    const disc = new THREE.Mesh(
      discGeo,
      new THREE.MeshBasicMaterial({ map: discTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: CYAN }),
    );
    disc.position.y = 0.06;
    disc.renderOrder = 2;
    g.add(disc);
    const scaffold = new THREE.LineSegments(
      scaffoldGeo,
      new THREE.LineBasicMaterial({ color: CYAN, transparent: true, opacity: 0.8, depthWrite: false }),
    );
    g.add(scaffold);
    const blocks = new THREE.InstancedMesh(
      blockGeo,
      new THREE.MeshLambertMaterial({ color: "#ffffff", emissive: new THREE.Color("#3a6f88"), transparent: true }),
      BLOCKS,
    );
    for (let i = 0; i < BLOCKS; i++) blocks.setColorAt(i, PALETTE[Math.floor(rand(site.id, i + 999) * PALETTE.length)]);
    blocks.count = 0;
    // The blocks fly in from above, so their bounds keep changing.
    blocks.frustumCulled = false;
    g.add(blocks);
    const beam = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
    );
    g.add(beam);
    const signCanvas = document.createElement("canvas");
    signCanvas.width = 1024;
    signCanvas.height = 300;
    const signTex = new THREE.CanvasTexture(signCanvas);
    signTex.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: signTex, transparent: true, depthWrite: false }));
    sign.scale.set(7.2, 7.2 * (300 / 1024), 1);
    sign.position.y = HEIGHT + 2.6;
    sign.renderOrder = 3;
    g.add(sign);
    const bp = new Float32Array(BURST * 3);
    const bg = new THREE.BufferGeometry();
    bg.setAttribute("position", new THREE.BufferAttribute(bp, 3));
    const burst = new THREE.Points(
      bg,
      new THREE.PointsMaterial({ color: GOLD, size: 0.35, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    burst.frustumCulled = false;
    burst.visible = false;
    g.add(burst);
    group.add(g);
    return {
      site, group: g, disc, scaffold, blocks, beam, sign, signCanvas, signKey: "", burst, burstAt: -1,
      landed: new Float64Array(BLOCKS).fill(-1), lastStage: null,
      arrivedAt: arrivedIn(site.id, AUTO_FILES) ? -1 : null,
    };
  }

  function drop(d: Drawn) {
    group.remove(d.group);
    for (const m of [d.disc, d.scaffold, d.blocks, d.beam, d.sign, d.burst]) {
      const mat = (m as THREE.Mesh).material as THREE.Material & { map?: THREE.Texture | null };
      if (mat.map && mat.map !== discTex) mat.map.dispose();
      mat.dispose();
    }
    d.burst.geometry.dispose();
    d.blocks.dispose();
  }

  function sync() {
    const ids = new Set(sites.map((s) => s.id));
    for (const [id, d] of drawn) {
      if (!ids.has(id)) {
        drop(d);
        drawn.delete(id);
      }
    }
    for (const s of sites) {
      const d = drawn.get(s.id);
      if (d) d.site = s;
      else drawn.set(s.id, make(s));
    }
  }

  function absorb(incoming: unknown) {
    const list = Array.isArray(incoming) ? incoming : incoming && typeof incoming === "object" ? [incoming] : [];
    sites = mergeSites(sites, list);
    sync();
  }

  function tell(s: BuildSite) {
    opts.send({ k: "site", s });
    opts.save();
  }

  return {
    group,
    sites: () => sites,
    /** What the shared row holds. */
    value: () => sites,
    absorb,
    /** A `play` message from somebody here. */
    onPlay(ev: Record<string, unknown>) {
      if (ev.k !== "site") return;
      absorb(ev.s);
    },
    /**
     * This page just started a build while standing in the city.
     * `look` is the camera's flat forward direction.
     */
    created(
      build: { id: string; status: string; step?: string | null; requester_name?: string | null; prompt: string },
      at: { x: number; z: number },
      look: { x: number; z: number },
      groundAt: (x: number, z: number) => number,
      name?: string | null,
    ) {
      const f = fromBuild(build);
      if (!f) return;
      const p = placeAhead(at.x, at.z, look.x, look.z);
      const now = Date.now();
      const site = cleanSite({ ...f, by: name || f.by, ...p, y: groundAt(p.x, p.z), at: now, u: now });
      if (!site) return;
      absorb([site]);
      tell(site);
    },
    /** The build list as some builder's page just read it. */
    seen(builds: Array<{ id: string; status: string; step?: string | null; requester_name?: string | null; prompt: string }>) {
      for (const b of builds) {
        const s = sites.find((x) => x.id === b.id);
        if (!s) continue;
        const f = fromBuild(b);
        if (!f || !changed(s, f)) continue;
        const now = Date.now();
        const next: BuildSite = {
          ...s,
          status: f.status,
          step: LIVE.includes(f.status) ? f.step : undefined,
          u: now,
          ...(f.status === "shipped" && !s.done ? { done: now } : {}),
        };
        absorb([next]);
        tell(next);
      }
    },
    update(dt: number, cam: THREE.Vector3, now = Date.now()) {
      const t = now / 1000;
      for (const d of drawn.values()) {
        const s = d.site;
        const far = Math.hypot(cam.x - s.x, cam.z - s.z) > DRAW_RANGE;
        d.group.visible = !far;
        if (far) continue;
        if (d.arrivedAt === -1) d.arrivedAt = now;
        const { stage, progress, fade } = stageOf(s, now, d.arrivedAt);
        if (fade <= 0.001) {
          d.group.visible = false;
          continue;
        }
        // The sign, redrawn when its words change (at most once a minute while building).
        const lines = signLines(s, stage, now);
        const key = `${stage}|${lines.title}|${lines.what}|${lines.foot}`;
        if (key !== d.signKey) {
          drawSign(d.signCanvas, lines, stage);
          (d.sign.material as THREE.SpriteMaterial).map!.needsUpdate = true;
          d.signKey = key;
        }
        (d.sign.material as THREE.SpriteMaterial).opacity = fade;
        d.sign.position.y = HEIGHT * Math.max(0.35, progress) + 2.6 + Math.sin(t * 1.3) * 0.12;

        const live = stage === "waiting" || stage === "building" || stage === "asking";
        const gold = stage === "built" || stage === "arrived" || stage === "held";
        const tint = gold ? GOLD : CYAN;
        const discMat = d.disc.material as THREE.MeshBasicMaterial;
        discMat.color.copy(tint);
        discMat.opacity = fade * (0.75 + 0.25 * Math.sin(t * 2));
        d.disc.rotation.y = t * 0.15;
        const sm = d.scaffold.material as THREE.LineBasicMaterial;
        sm.color.copy(tint);
        // Scaffolding comes down once the thing is built.
        sm.opacity = fade * (gold ? 0.25 : 0.85);
        d.scaffold.scale.y += (Math.max(0.15, progress) * HEIGHT - d.scaffold.scale.y) * Math.min(1, dt * 2);
        const bm = d.beam.material as THREE.MeshBasicMaterial;
        bm.color.copy(tint);
        bm.opacity = fade * (live ? 0.1 + 0.05 * Math.sin(t * 3) : gold ? 0.06 : 0);

        // Blocks: one lands every time progress passes its share, flying in from above.
        const want = Math.round(progress * BLOCKS);
        let n = 0;
        for (let i = 0; i < BLOCKS; i++) {
          const on = i < want;
          if (on && d.landed[i] < 0) d.landed[i] = d.lastStage === null ? now - 5000 : now + (i % 4) * 120;
          if (!on && stage !== "fizzled") d.landed[i] = -1;
          if (d.landed[i] < 0 && stage !== "fizzled") continue;
          const slot = blockSlot(s.id, i);
          const k = Math.min(1, Math.max(0, (now - d.landed[i]) / 900));
          const e = 1 - Math.pow(1 - k, 3);
          let y = slot.y + (1 - e) * 16;
          let sc = slot.s * (0.3 + 0.7 * e);
          if (stage === "fizzled") {
            // It didn't make it: the blocks tumble and shrink away.
            const f = 1 - fade;
            y = Math.max(slot.s / 2, slot.y - f * 6);
            sc = slot.s * fade;
          }
          if (k <= 0 && stage !== "fizzled") continue;
          tmp.position.set(slot.x, y, slot.z);
          tmp.rotation.set(0, rand(s.id, i) * 3 + (1 - e) * 4, 0);
          tmp.scale.setScalar(Math.max(0.001, sc));
          tmp.updateMatrix();
          d.blocks.setMatrixAt(n++, tmp.matrix);
        }
        d.blocks.count = n;
        d.blocks.instanceMatrix.needsUpdate = true;
        const blockMat = d.blocks.material as THREE.MeshLambertMaterial;
        blockMat.opacity = fade;
        blockMat.emissive.copy(gold ? GOLD : CYAN).multiplyScalar(gold ? 0.35 : 0.22);

        // Built: one burst of gold, the first time this page sees it happen.
        if (stage === "built" && d.lastStage !== null && d.lastStage !== "built") {
          d.burstAt = now;
          opts.cheer?.();
        }
        if (d.burstAt > 0) {
          const k = (now - d.burstAt) / 2400;
          if (k >= 1) {
            d.burst.visible = false;
            d.burstAt = -1;
          } else {
            d.burst.visible = true;
            const pos = d.burst.geometry.getAttribute("position") as THREE.BufferAttribute;
            for (let i = 0; i < BURST; i++) {
              const a = rand(s.id, i + 5000) * Math.PI * 2;
              const up = 0.3 + rand(s.id, i + 6000);
              const sp = 6 + rand(s.id, i + 7000) * 8;
              const r = sp * k;
              pos.setXYZ(i, Math.cos(a) * r * (1 - up * 0.4), HEIGHT * 0.6 + up * sp * k - 6 * k * k, Math.sin(a) * r * (1 - up * 0.4));
            }
            pos.needsUpdate = true;
            (d.burst.material as THREE.PointsMaterial).opacity = 1 - k;
          }
        }
        d.lastStage = stage;
      }
    },
    /** For scripts and checks. */
    debug: () => [...drawn.values()].map((d) => ({ id: d.site.id, status: d.site.status, stage: d.lastStage, blocks: d.blocks.count, x: d.site.x, z: d.site.z, visible: d.group.visible })),
    /** For a check: make the real thing arrive now. */
    arrive(id: string) {
      const d = drawn.get(id);
      if (d) d.arrivedAt = Date.now();
    },
    dispose() {
      for (const d of drawn.values()) drop(d);
      drawn.clear();
      discTex.dispose();
      discGeo.dispose();
      scaffoldGeo.dispose();
      blockGeo.dispose();
      beamGeo.dispose();
    },
  };
}

export type BuildSites = ReturnType<typeof createBuildSites>;
